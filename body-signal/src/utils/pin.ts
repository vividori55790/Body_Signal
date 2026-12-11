import {
  computeSaltedPinHash,
  constantTimeEqual,
  DEFAULT_PBKDF2_ITERATIONS,
  generateSaltHex,
  LEGACY_PIN_HASH_ITERATIONS,
  setActiveHardwarePepper,
} from './crypto';
import { getPinMeta, savePinMeta, PinMeta, VaultSecretMode } from './storage';
import SecureAuth, { isNativeAndroidSecureAuth } from './secureAuthBridge';

const MAX_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 30 * 1000; // 30 seconds base lockout
const MAX_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes exponential cap
export const FIXED_PIN_LENGTH = 6;
export const MIN_PASSPHRASE_LENGTH = 8;
export const MAX_PASSPHRASE_LENGTH = 64;

const COMMON_WEAK_6_DIGIT_PINS = new Set([
  '000000', '111111', '222222', '333333', '444444', '555555', '666666', '777777', '888888', '999999',
  '012345', '123456', '234567', '345678', '456789', '567890',
  '987654', '876543', '765432', '654321', '543210', '098765',
  '112233', '001122', '121212', '123123', '123321', '100400',
  '102030', '131313', '696969', '000001', '159753', '147258', '258369',
]);

let pinVerifyQueue: Promise<unknown> = Promise.resolve();

function serializePinOp<T>(fn: () => Promise<T>): Promise<T> {
  const next = pinVerifyQueue.then(fn, fn);
  pinVerifyQueue = next.catch(() => {});
  return next;
}

/**
 * Returns true if a 6-digit numeric PIN is trivially guessable (all-same, sequential, repeating blocks).
 */
export function isWeakNumericPin(pin: string): boolean {
  if (!/^\d{6}$/.test(pin)) return false;
  if (COMMON_WEAK_6_DIGIT_PINS.has(pin)) return true;
  if (/^(\d)\1{5}$/.test(pin)) return true; // aaaaaa
  if (/^(\d\d)\1{2}$/.test(pin)) return true; // ababab
  if (/^(\d\d\d)\1$/.test(pin)) return true; // abcabc
  if (/^(\d)\1(\d)\2(\d)\3$/.test(pin)) return true; // aabbcc

  let isAsc = true;
  let isDesc = true;
  for (let i = 1; i < pin.length; i++) {
    const diff = pin.charCodeAt(i) - pin.charCodeAt(i - 1);
    if (diff !== 1) isAsc = false;
    if (diff !== -1) isDesc = false;
  }
  return isAsc || isDesc;
}

export function validateVaultSecret(
  secret: string,
  mode: VaultSecretMode = 'pin6'
): { valid: boolean; reasonKo?: string; reasonEn?: string } {
  if (mode === 'passphrase') {
    if (typeof secret !== 'string' || secret.length < MIN_PASSPHRASE_LENGTH) {
      return {
        valid: false,
        reasonKo: `암호문은 최소 ${MIN_PASSPHRASE_LENGTH}자 이상이어야 합니다.`,
        reasonEn: `Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`,
      };
    }
    if (secret.length > MAX_PASSPHRASE_LENGTH) {
      return {
        valid: false,
        reasonKo: `암호문은 최대 ${MAX_PASSPHRASE_LENGTH}자까지 설정할 수 있습니다.`,
        reasonEn: `Passphrase can be at most ${MAX_PASSPHRASE_LENGTH} characters.`,
      };
    }
    if (
      Array.from(secret).some((ch) => {
        const code = ch.charCodeAt(0);
        return code < 0x20 || code === 0x7f;
      })
    ) {
      return {
        valid: false,
        reasonKo: '제어 문자는 암호문에 사용할 수 없습니다.',
        reasonEn: 'Control characters are not allowed in a passphrase.',
      };
    }
    const classes =
      Number(/[a-zA-Z]/.test(secret)) +
      Number(/\d/.test(secret)) +
      Number(/[^a-zA-Z0-9\s]/.test(secret));
    if (classes < 2) {
      return {
        valid: false,
        reasonKo: '영문, 숫자, 특수문자 중 2가지 이상을 조합해 주세요.',
        reasonEn: 'Combine at least 2 of letters, numbers, and symbols.',
      };
    }
    return { valid: true };
  }

  if (!/^\d+$/.test(secret) || secret.length !== FIXED_PIN_LENGTH) {
    return {
      valid: false,
      reasonKo: '보안 정책상 PIN은 6자리 숫자여야 합니다.',
      reasonEn: 'Security policy requires a 6-digit numeric PIN.',
    };
  }
  if (isWeakNumericPin(secret)) {
    return {
      valid: false,
      reasonKo: '123456·000000·반복 패턴 등 추측하기 쉬운 PIN은 사용할 수 없습니다.',
      reasonEn: 'Easily guessed PINs (e.g., 123456, 000000, repeated digits) are not allowed.',
    };
  }
  return { valid: true };
}

/**
 * Retrieves hardware-backed 256-bit vault pepper on Android native (StrongBox/TEE).
 * Fail-closed on Android KeyStore error; returns null on Web/PWA.
 */
export async function resolveVaultHardwarePepper(): Promise<string | null> {
  if (!isNativeAndroidSecureAuth()) {
    setActiveHardwarePepper(null);
    return null;
  }
  const res = await SecureAuth.getOrCreateVaultPepperHex();
  if (!res?.hexPepper || !/^[0-9a-fA-F]{64}$/.test(res.hexPepper)) {
    throw new Error('AndroidKeyStore 하드웨어 보안 페퍼를 초기화할 수 없습니다.');
  }
  setActiveHardwarePepper(res.hexPepper);
  return res.hexPepper;
}

export async function isPinConfigured(): Promise<boolean> {
  const meta = await getPinMeta();
  return Boolean(meta && meta.hash && meta.salt);
}

export async function getPinRequirements(): Promise<{
  pinLength: number;
  isOsCredentialOnly: boolean;
  secretMode: VaultSecretMode;
  kdfIterations: number;
  hwBound: boolean;
}> {
  const meta = await getPinMeta();
  if (!meta) {
    return {
      pinLength: FIXED_PIN_LENGTH,
      isOsCredentialOnly: false,
      secretMode: 'pin6',
      kdfIterations: DEFAULT_PBKDF2_ITERATIONS,
      hwBound: false,
    };
  }
  const secretMode: VaultSecretMode =
    meta.secretMode || (meta.isOsCredentialOnly ? 'os_credential' : 'pin6');
  return {
    pinLength: meta.pinLength && meta.pinLength >= 4 ? meta.pinLength : FIXED_PIN_LENGTH,
    isOsCredentialOnly: Boolean(meta.isOsCredentialOnly),
    secretMode,
    kdfIterations: meta.kdfIterations || LEGACY_PIN_HASH_ITERATIONS,
    hwBound: Boolean(meta.hwBound),
  };
}

export async function ensurePinSessionSalt(): Promise<string> {
  const meta = await getPinMeta();
  if (!meta) return generateSaltHex();
  if (meta.sessionSalt) return meta.sessionSalt;
  const sessionSalt = generateSaltHex();
  await savePinMeta({ ...meta, sessionSalt });
  return sessionSalt;
}

export async function setAppPin(
  pin: string,
  options?: {
    isOsCredentialOnly?: boolean;
    allowLegacyLength?: boolean;
    secretMode?: VaultSecretMode;
  }
): Promise<string> {
  const mode: VaultSecretMode =
    options?.secretMode || (options?.isOsCredentialOnly ? 'os_credential' : 'pin6');

  if (mode === 'passphrase') {
    const check = validateVaultSecret(pin, 'passphrase');
    if (!check.valid) {
      throw new Error(check.reasonKo || '유효하지 않은 암호문입니다.');
    }
  } else {
    if (pin.length < 4 || isNaN(Number(pin))) {
      throw new Error('PIN은 최소 4자리 숫자여야 합니다.');
    }
    if (!/^\d+$/.test(pin)) {
      throw new Error('PIN은 최소 4자리 숫자여야 합니다.');
    }
    if (!options?.isOsCredentialOnly && !options?.allowLegacyLength && pin.length !== FIXED_PIN_LENGTH) {
      throw new Error('보안 정책상 PIN은 6자리 숫자여야 합니다.');
    }
    if (!options?.isOsCredentialOnly && !options?.allowLegacyLength && isWeakNumericPin(pin)) {
      throw new Error('123456·000000·반복 패턴 등 추측하기 쉬운 PIN은 사용할 수 없습니다.');
    }
  }

  const pepper = await resolveVaultHardwarePepper();
  const { hash, salt, iterations } = await computeSaltedPinHash(
    pin,
    undefined,
    DEFAULT_PBKDF2_ITERATIONS,
    pepper
  );
  const sessionSalt = generateSaltHex();
  const meta: PinMeta = {
    salt,
    hash,
    failedAttempts: 0,
    lockoutUntil: 0,
    consecutiveLockouts: 0,
    pinLength: pin.length,
    isOsCredentialOnly: Boolean(options?.isOsCredentialOnly),
    secretMode: mode,
    kdfIterations: iterations,
    hwBound: Boolean(pepper),
    sessionSalt,
  };
  await savePinMeta(meta);
  if (isNativeAndroidSecureAuth()) {
    await SecureAuth.resetPinLockout().catch(() => {});
  }
  return sessionSalt;
}

export async function removeAppPin(): Promise<void> {
  await savePinMeta(null);
  if (isNativeAndroidSecureAuth()) {
    await SecureAuth.resetPinLockout().catch(() => {});
  }
}

export async function checkLockout(): Promise<{ isLocked: boolean; remainingMs: number }> {
  let nativeRemaining = 0;
  if (isNativeAndroidSecureAuth()) {
    try {
      const nativeLock = await SecureAuth.checkPinLockout();
      if (nativeLock?.isLocked && nativeLock.remainingMs > 0) {
        nativeRemaining = nativeLock.remainingMs;
      }
    } catch {
      // Fall back to IndexedDB lockout check
    }
  }

  const meta = await getPinMeta();
  let idbRemaining = 0;
  if (meta && meta.lockoutUntil) {
    const now = Date.now();
    if (now < meta.lockoutUntil) {
      idbRemaining = meta.lockoutUntil - now;
    }
  }

  const remainingMs = Math.max(nativeRemaining, idbRemaining);
  return { isLocked: remainingMs > 0, remainingMs };
}

export async function verifyAppPin(
  enteredPin: string
): Promise<{ success: boolean; lockoutMs?: number; remainingAttempts?: number }> {
  return serializePinOp(async () => {
    const meta = await getPinMeta();
    if (!meta) return { success: true };

    const lockout = await checkLockout();
    if (lockout.isLocked) {
      return { success: false, lockoutMs: lockout.remainingMs };
    }

    const pepper = await resolveVaultHardwarePepper();
    const storedIterations = meta.kdfIterations || LEGACY_PIN_HASH_ITERATIONS;
    const verificationPepper = meta.hwBound ? pepper : null;
    const { hash } = await computeSaltedPinHash(
      enteredPin,
      meta.salt,
      storedIterations,
      verificationPepper
    );

    if (constantTimeEqual(hash, meta.hash)) {
      // Transparently upgrade legacy 50k or non-hwBound PinMeta to 600k + hardware pepper on verified login
      const needsUpgrade =
        storedIterations < DEFAULT_PBKDF2_ITERATIONS || (Boolean(pepper) && !meta.hwBound);
      if (needsUpgrade) {
        const upgraded = await computeSaltedPinHash(
          enteredPin,
          undefined,
          DEFAULT_PBKDF2_ITERATIONS,
          pepper
        );
        meta.salt = upgraded.salt;
        meta.hash = upgraded.hash;
        meta.kdfIterations = upgraded.iterations;
        meta.hwBound = Boolean(pepper);
      }
      meta.failedAttempts = 0;
      meta.lockoutUntil = 0;
      meta.consecutiveLockouts = 0;
      await savePinMeta(meta);
      if (isNativeAndroidSecureAuth()) {
        await SecureAuth.resetPinLockout().catch(() => {});
      }
      return { success: true };
    }

    // Record failure in Android native monotonic lockout store when available
    if (isNativeAndroidSecureAuth()) {
      try {
        const nativeRes = await SecureAuth.recordPinFailure();
        if (nativeRes?.isLocked && nativeRes.lockoutMs > 0) {
          meta.failedAttempts = 0;
          meta.consecutiveLockouts = (meta.consecutiveLockouts || 0) + 1;
          meta.lockoutUntil = Date.now() + nativeRes.lockoutMs;
          await savePinMeta(meta);
          return { success: false, lockoutMs: nativeRes.lockoutMs };
        }
      } catch {
        // Continue with IndexedDB lockout accounting
      }
    }

    // Increment failure count with exponential backoff on consecutive lockouts
    meta.failedAttempts = (meta.failedAttempts || 0) + 1;
    if (meta.failedAttempts >= MAX_ATTEMPTS) {
      const consecutive = (meta.consecutiveLockouts || 0) + 1;
      meta.consecutiveLockouts = consecutive;
      const durationMs =
        consecutive === 1
          ? LOCKOUT_DURATION_MS
          : Math.min(LOCKOUT_DURATION_MS * Math.pow(2, consecutive - 1), MAX_LOCKOUT_MS);
      meta.lockoutUntil = Date.now() + LOCKOUT_DURATION_MS;
      if (consecutive > 1) {
        meta.lockoutUntil = Date.now() + durationMs;
      }
      meta.failedAttempts = 0;
      await savePinMeta(meta);
      return { success: false, lockoutMs: durationMs };
    }

    await savePinMeta(meta);
    return {
      success: false,
      remainingAttempts: MAX_ATTEMPTS - meta.failedAttempts,
    };
  });
}
