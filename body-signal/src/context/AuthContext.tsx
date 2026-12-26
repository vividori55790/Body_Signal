import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { App as CapApp } from '@capacitor/app';
import {
  isPinConfigured,
  getPinRequirements,
  ensurePinSessionSalt,
  verifyAppPin,
  preparePinMeta,
  checkLockout,
  configureVaultHardwareBinding,
  purgeLegacyHardwarePepper,
  FIXED_PIN_LENGTH,
} from '../utils/pin';
import {
  DEFAULT_PBKDF2_ITERATIONS,
  SESSION_KEY_TOKEN,
  initSessionCryptoKeyFromPin,
  clearSessionCryptoKey,
  isSessionHardwareBound,
} from '../utils/crypto';
import {
  clearCachedDeviceMasterKey,
  reEncryptHealthData,
  migratePinRecordsToSessionKey,
  VaultSecretMode,
} from '../utils/storage';
import SecureAuth, { isNativeAndroidSecureAuth } from '../utils/secureAuthBridge';
import { computeEndedExternalPickerGraceUntil } from '../utils/fileExport';
import {
  checkBiometricAvailability,
  getBiometricMeta,
  enrollBiometrics,
  disableBiometrics,
  authenticateWithBiometrics,
  updateBiometricPinToken,
} from '../utils/biometrics';
import {
  getTotpMeta,
  enableTotp2FA,
  disableTotp2FA,
  verifyStoredTotpOrRecovery,
} from '../utils/totp';

interface AuthContextValue {
  isAuthReady: boolean;
  isUnlocked: boolean;
  isPinSet: boolean;
  isDeviceCompromised: boolean;
  isIntegrityHardBlocked: boolean;
  deviceIntegrityReason: string;
  acknowledgeIntegrityRisk: () => void;
  pinLengthHint: number;
  secretMode: VaultSecretMode;
  isHardwareBound: boolean;
  kdfIterations: number;
  isOsCredentialOnly: boolean;
  activeSessionPin: string | null;
  lockoutRemainingMs: number;
  isPrivacyMasked: boolean;
  isBiometricAvailable: boolean;
  isBiometricEnabled: boolean;
  isTotpEnabled: boolean;
  pendingTwoFactor: boolean;
  unlockApp: (pin: string) => Promise<{ success: boolean; message?: string; requiresTwoFactor?: boolean }>;
  unlockWithPin: (pin: string) => Promise<boolean>;
  unlockWithBiometric: () => Promise<boolean>;
  verifyTwoFactorAndUnlock: (code: string) => Promise<{ success: boolean; usedRecovery?: boolean; message?: string }>;
  cancelTwoFactor: () => void;
  toggleBiometric: (enable: boolean, verifiedPin?: string) => Promise<boolean>;
  setupOsCredentialLock: () => Promise<boolean>;
  setupOsCredentialLockWithRecovery: () => Promise<{ success: boolean; recoveryPin?: string }>;
  enableTotp: (secret: string, recoveryCodes: string[], initialMatchedStep?: number) => Promise<void>;
  disableTotp: (verificationCode: string) => Promise<{ success: boolean; message?: string }>;
  setupNewPin: (
    pin: string,
    options?: { secretMode?: VaultSecretMode }
  ) => Promise<{ biometricSynced: boolean }>;
  disablePin: () => Promise<void>;
  lockApp: () => void;
  beginExternalPickerGrace: (durationMs?: number) => void;
  endExternalPickerGrace: () => void;
  verifySensitiveActionPin: (pin: string) => Promise<{ success: boolean; message?: string }>;
  verifySensitiveActionBiometric: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Background immediate lock grace (1.5s), max auto-lock timeout (60s), idle lock (3m), and 2FA pending-PIN wipe (60s)
const BACKGROUND_LOCK_DELAY_MS = 1500;
const AUTO_LOCK_TIMEOUT_MS = 60_000;
const IDLE_LOCK_TIMEOUT_MS = 3 * 60_000;
const TWO_FACTOR_PENDING_TIMEOUT_MS = 60_000;

function emitAuthSessionChanged(unlocked: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent('bignal:auth-session-changed', { detail: { unlocked } }));
  } catch {}
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [isPinSet, setIsPinSet] = useState(false);
  const [isDeviceCompromised, setIsDeviceCompromised] = useState(false);
  const [isIntegrityHardBlocked, setIsIntegrityHardBlocked] = useState(false);
  const [deviceIntegrityReason, setDeviceIntegrityReason] = useState('');
  const [pinLengthHint, setPinLengthHint] = useState(FIXED_PIN_LENGTH);
  const [secretMode, setSecretMode] = useState<VaultSecretMode>('pin6');
  const [isHardwareBound, setIsHardwareBound] = useState(false);
  const [kdfIterations, setKdfIterations] = useState(DEFAULT_PBKDF2_ITERATIONS);
  const [isOsCredentialOnly, setIsOsCredentialOnly] = useState(false);
  const [activeSessionPin, setActiveSessionPin] = useState<string | null>(null);
  const [lockoutRemainingMs, setLockoutRemainingMs] = useState(0);
  const [isPrivacyMasked, setIsPrivacyMasked] = useState(false);
  const [isBiometricAvailable, setIsBiometricAvailable] = useState(false);
  const [isBiometricEnabled, setIsBiometricEnabled] = useState(false);
  const [isTotpEnabled, setIsTotpEnabled] = useState(false);
  const [pendingTwoFactor, setPendingTwoFactor] = useState(false);

  const backgroundTimeRef = useRef<number | null>(null);
  const backgroundLockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const externalPickerGraceUntilRef = useRef<number | null>(null);
  const isPinSetRef = useRef<boolean>(false);
  const isTotpEnabledRef = useRef<boolean>(false);
  const isOsCredentialOnlyRef = useRef<boolean>(false);
  const pinLengthHintRef = useRef<number>(FIXED_PIN_LENGTH);
  const pendingPinRef = useRef<string | null>(null);
  const integrityRiskAcceptedRef = useRef<boolean>(false);
  const sessionEpochRef = useRef<number>(0);

  const purgeLockedSessionMemory = useCallback(() => {
    sessionEpochRef.current += 1;
    clearSessionCryptoKey();
    clearCachedDeviceMasterKey();
    pendingPinRef.current = null;
    setPendingTwoFactor(false);
    setActiveSessionPin(null);
    setIsUnlocked(false);
    emitAuthSessionChanged(false);
    if (isNativeAndroidSecureAuth()) {
      SecureAuth.clearWebViewMemory().catch(() => {});
    }
  }, []);

  const beginExternalPickerGrace = useCallback((durationMs = 45_000) => {
    externalPickerGraceUntilRef.current = Date.now() + Math.min(durationMs, 90_000);
  }, []);

  const endExternalPickerGrace = useCallback(() => {
    externalPickerGraceUntilRef.current = computeEndedExternalPickerGraceUntil(
      externalPickerGraceUntilRef.current,
      Date.now(),
      document.hidden || backgroundTimeRef.current !== null
    );
  }, []);

  useEffect(() => {
    isPinSetRef.current = isPinSet;
  }, [isPinSet]);

  useEffect(() => {
    isTotpEnabledRef.current = isTotpEnabled;
  }, [isTotpEnabled]);

  useEffect(() => {
    isOsCredentialOnlyRef.current = isOsCredentialOnly;
  }, [isOsCredentialOnly]);

  useEffect(() => {
    pinLengthHintRef.current = pinLengthHint;
  }, [pinLengthHint]);

  const verifyNativeDeviceIntegrity = useCallback(async (): Promise<boolean> => {
    if (!isNativeAndroidSecureAuth()) return true;
    try {
      const res = await SecureAuth.checkDeviceIntegrity();
      if (!res || res.secure !== true) {
        const hardBlock = Boolean(!res || res.hooked || res.debuggerAttached);
        if (hardBlock) {
          purgeLockedSessionMemory();
          setIsIntegrityHardBlocked(true);
          setIsDeviceCompromised(true);
          setDeviceIntegrityReason(
            res?.reason || '런타임 후킹 또는 디버거 변조가 감지되어 앱 실행이 차단되었습니다.'
          );
          return false;
        }
        // Rooted / custom ROM (test-keys) without active hooking/debugger:
        // allow explicit in-session user risk acknowledgment (D-01) so users can access/export backups.
        if (integrityRiskAcceptedRef.current) {
          return true;
        }
        setIsIntegrityHardBlocked(false);
        setIsDeviceCompromised(true);
        setDeviceIntegrityReason(
          res.reason || '루팅 또는 커스텀 ROM(test-keys) 환경이 감지되었습니다.'
        );
        return false;
      }
      return true;
    } catch {
      // Strictly Fail-Closed if native integrity bridge throws or is tampered with on Android
      purgeLockedSessionMemory();
      setIsIntegrityHardBlocked(true);
      setIsDeviceCompromised(true);
      setDeviceIntegrityReason(
        '보안 무결성 검증 브리지 오류가 발생하여 앱 실행을 차단했습니다.'
      );
      return false;
    }
  }, [purgeLockedSessionMemory]);

  const acknowledgeIntegrityRisk = useCallback(() => {
    if (isIntegrityHardBlocked) return;
    integrityRiskAcceptedRef.current = true;
    setIsDeviceCompromised(false);
    setDeviceIntegrityReason('');
    if (!isPinSetRef.current) {
      setIsUnlocked(true);
      emitAuthSessionChanged(true);
    }
  }, [isIntegrityHardBlocked]);

  useEffect(() => {
    let mounted = true;

    Promise.all([
      verifyNativeDeviceIntegrity(),
      isPinConfigured(),
      getPinRequirements(),
      checkLockout(),
      checkBiometricAvailability({ allowDeviceCredential: false }),
      checkBiometricAvailability({ allowDeviceCredential: true }),
      getBiometricMeta(),
      getTotpMeta(),
    ])
      .then(([deviceOk, configured, pinReq, lockout, strongBioAvail, anyBioAvail, bioMeta, totpMeta]) => {
        if (!mounted) return;
        isPinSetRef.current = configured;
        isOsCredentialOnlyRef.current = pinReq.isOsCredentialOnly;
        pinLengthHintRef.current = pinReq.pinLength;
        setIsPinSet(configured);
        setPinLengthHint(pinReq.pinLength);
        setSecretMode(pinReq.secretMode);
        setIsHardwareBound(pinReq.hwBound);
        setKdfIterations(pinReq.kdfIterations);
        setIsOsCredentialOnly(pinReq.isOsCredentialOnly);
        // Gate unlocked state behind both device integrity and configured PIN
        const initialUnlocked = deviceOk && !configured;
        setIsUnlocked(initialUnlocked);
        if (lockout.isLocked) {
          setLockoutRemainingMs(lockout.remainingMs);
        }
        setIsBiometricAvailable(pinReq.isOsCredentialOnly ? anyBioAvail : strongBioAvail);
        setIsBiometricEnabled(Boolean(bioMeta && bioMeta.enabled));
        const totpOn = Boolean(totpMeta && totpMeta.enabled);
        isTotpEnabledRef.current = totpOn;
        setIsTotpEnabled(totpOn);
      })
      .catch(() => {
        if (!mounted) return;
        // Fail-closed on storage/initialization error
        setIsUnlocked(false);
      })
      .finally(() => {
        if (mounted) {
          setIsAuthReady(true);
        }
      });

    // Background Privacy Shield & Synchronous Background RAM Purge (H-5)
    const onAppBackground = () => {
      backgroundTimeRef.current = Date.now();
      setIsPrivacyMasked(true);
      if (backgroundLockTimerRef.current) {
        clearTimeout(backgroundLockTimerRef.current);
        backgroundLockTimerRef.current = null;
      }
      const graceUntil = externalPickerGraceUntilRef.current;
      const inExternalPickerGrace = Boolean(graceUntil && Date.now() <= graceUntil);
      if (isPinSetRef.current && !inExternalPickerGrace) {
        // Purge immediately so Android WebView timer throttling cannot leave plaintext PHI in background RAM
        purgeLockedSessionMemory();
      }
    };

    const onAppForeground = () => {
      setIsPrivacyMasked(false);
      if (backgroundLockTimerRef.current) {
        clearTimeout(backgroundLockTimerRef.current);
        backgroundLockTimerRef.current = null;
      }
      verifyNativeDeviceIntegrity();
      const graceUntil = externalPickerGraceUntilRef.current;
      externalPickerGraceUntilRef.current = null;
      const inExternalPickerGrace = Boolean(graceUntil && Date.now() <= graceUntil);
      if (backgroundTimeRef.current && isPinSetRef.current) {
        const elapsed = Date.now() - backgroundTimeRef.current;
        if (!inExternalPickerGrace && (elapsed >= BACKGROUND_LOCK_DELAY_MS || elapsed >= AUTO_LOCK_TIMEOUT_MS)) {
          purgeLockedSessionMemory();
        }
      }
      backgroundTimeRef.current = null;
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        onAppBackground();
      } else {
        onAppForeground();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    let appStateHandle: { remove: () => Promise<void> } | null = null;
    CapApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) {
        onAppBackground();
      } else {
        onAppForeground();
      }
    })
      .then((handle) => {
        appStateHandle = handle;
      })
      .catch((err) => {
        console.debug('CapApp appStateChange listener skipped:', err);
      });

    return () => {
      mounted = false;
      if (backgroundLockTimerRef.current) {
        clearTimeout(backgroundLockTimerRef.current);
        backgroundLockTimerRef.current = null;
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (appStateHandle) {
        appStateHandle.remove().catch(() => {});
      }
    };
  }, [verifyNativeDeviceIntegrity, purgeLockedSessionMemory]);

  // Wipe pending 2FA plaintext PIN automatically after 60s inactivity
  useEffect(() => {
    if (!pendingTwoFactor) return;
    const timer = setTimeout(() => {
      pendingPinRef.current = null;
      setPendingTwoFactor(false);
    }, TWO_FACTOR_PENDING_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [pendingTwoFactor]);

  // Lockout countdown timer
  useEffect(() => {
    if (lockoutRemainingMs <= 0) return;
    const timer = setInterval(() => {
      setLockoutRemainingMs((prev) => {
        if (prev <= 1000) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1000;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutRemainingMs]);

  // Idle inactivity auto-lock to shrink runtime memory exposure window
  useEffect(() => {
    if (!isUnlocked || !isPinSet || typeof window === 'undefined') return;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        purgeLockedSessionMemory();
      }, IDLE_LOCK_TIMEOUT_MS);
    };

    resetIdleTimer();
    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetIdleTimer, { passive: true }));
    return () => {
      if (idleTimer) clearTimeout(idleTimer);
      events.forEach((ev) => window.removeEventListener(ev, resetIdleTimer));
    };
  }, [isUnlocked, isPinSet, purgeLockedSessionMemory]);

  const establishNonExtractableSession = async (pin: string, expectedEpoch?: number): Promise<boolean> => {
    const epoch = expectedEpoch ?? sessionEpochRef.current;
    const binding = await configureVaultHardwareBinding({
      loadLegacyPepperForMigration: true,
    });
    if (sessionEpochRef.current !== epoch || isDeviceCompromised) {
      clearSessionCryptoKey();
      return false;
    }
    const sessionSalt = await ensurePinSessionSalt();
    await initSessionCryptoKeyFromPin(
      pin,
      sessionSalt,
      DEFAULT_PBKDF2_ITERATIONS,
      null,
      binding.hwMode
    );
    if (sessionEpochRef.current !== epoch || isDeviceCompromised) {
      clearSessionCryptoKey();
      return false;
    }
    const migration = await migratePinRecordsToSessionKey(pin);
    if (binding.hwMode === 'hmac' && binding.legacyPepperHex && migration.allMigrated) {
      await purgeLegacyHardwarePepper();
    }
    if (sessionEpochRef.current !== epoch || isDeviceCompromised) {
      clearSessionCryptoKey();
      return false;
    }
    setIsHardwareBound(isSessionHardwareBound());
    setKdfIterations(DEFAULT_PBKDF2_ITERATIONS);
    setActiveSessionPin(SESSION_KEY_TOKEN);
    setIsUnlocked(true);
    emitAuthSessionChanged(true);
    return true;
  };

  const completePrimaryFactor = async (
    pin: string,
    bypassSecondFactor = false,
    expectedEpoch?: number
  ): Promise<boolean> => {
    const epoch = expectedEpoch ?? sessionEpochRef.current;
    if (sessionEpochRef.current !== epoch || isDeviceCompromised) {
      return false;
    }
    if (isTotpEnabledRef.current && !bypassSecondFactor) {
      pendingPinRef.current = pin;
      setPendingTwoFactor(true);
      return false;
    }
    pendingPinRef.current = null;
    setPendingTwoFactor(false);
    return establishNonExtractableSession(pin, epoch);
  };

  const isEnUi = () =>
    typeof document !== 'undefined' && document.documentElement?.dataset?.lang === 'en';

  const buildPinFailureResult = (result: { lockoutMs?: number; remainingAttempts?: number }) => {
    if (result.lockoutMs) {
      setLockoutRemainingMs(result.lockoutMs);
      const secs = Math.ceil(result.lockoutMs / 1000);
      return {
        success: false,
        message: isEnUi()
          ? `Too many failed attempts. Try again in ${secs}s.`
          : `입력 횟수를 초과했습니다. ${secs}초 후 다시 시도해 주세요.`,
      };
    }
    const left = result.remainingAttempts ?? 0;
    return {
      success: false,
      message: isEnUi()
        ? `Incorrect PIN. (${left} attempts remaining)`
        : `PIN/암호가 일치하지 않습니다. (남은 기회: ${left}회)`,
    };
  };

  const unlockApp = async (
    pin: string
  ): Promise<{ success: boolean; message?: string; requiresTwoFactor?: boolean }> => {
    if (isDeviceCompromised) {
      return { success: false, message: deviceIntegrityReason };
    }
    const epoch = sessionEpochRef.current;
    const result = await verifyAppPin(pin);
    if (result.success) {
      if (sessionEpochRef.current !== epoch || isDeviceCompromised) {
        return { success: false };
      }
      const fullyUnlocked = await completePrimaryFactor(pin, isUnlocked, epoch);
      if (!fullyUnlocked && sessionEpochRef.current !== epoch) {
        return { success: false };
      }
      return { success: true, requiresTwoFactor: !fullyUnlocked };
    }
    return buildPinFailureResult(result);
  };

  const unlockWithPin = async (pin: string): Promise<boolean> => {
    const res = await unlockApp(pin);
    return res.success;
  };

  const unlockWithBiometric = useCallback(async (): Promise<boolean> => {
    if (isDeviceCompromised || !isBiometricEnabled || lockoutRemainingMs > 0) {
      return false;
    }

    const epoch = sessionEpochRef.current;
    beginExternalPickerGrace(60_000);
    let result: Awaited<ReturnType<typeof authenticateWithBiometrics>>;
    try {
      result = await authenticateWithBiometrics({
        allowDeviceCredential: isOsCredentialOnlyRef.current,
        expectedPinLength: pinLengthHintRef.current,
      });
    } finally {
      externalPickerGraceUntilRef.current = null;
    }
    if (result.success && result.pin) {
      if (sessionEpochRef.current !== epoch || isDeviceCompromised) {
        return false;
      }
      await completePrimaryFactor(result.pin, isUnlocked, epoch);
      return sessionEpochRef.current === epoch;
    }

    return false;
  }, [isDeviceCompromised, isBiometricEnabled, lockoutRemainingMs, isUnlocked, beginExternalPickerGrace]);

  const verifyTwoFactorAndUnlock = async (
    code: string
  ): Promise<{ success: boolean; usedRecovery?: boolean; message?: string }> => {
    if (isDeviceCompromised) {
      pendingPinRef.current = null;
      setPendingTwoFactor(false);
      return { success: false, message: deviceIntegrityReason };
    }
    const epoch = sessionEpochRef.current;
    const pendingPin = pendingPinRef.current;
    if (!pendingPin) {
      setPendingTwoFactor(false);
      return {
        success: false,
        message: isEnUi()
          ? 'Verification session expired. Please enter your PIN again.'
          : '인증 세션이 만료되었습니다. PIN을 다시 입력해 주세요.',
      };
    }
    const res = await verifyStoredTotpOrRecovery(code, pendingPin);
    if (!res.valid) {
      if (res.lockoutMs) {
        const secs = Math.ceil(res.lockoutMs / 1000);
        return {
          success: false,
          message: isEnUi()
            ? `Too many verification attempts. Try again in ${secs}s.`
            : `인증 시도 횟수를 초과했습니다. ${secs}초 후 다시 시도해 주세요.`,
        };
      }
      const attemptHint =
        typeof res.remainingAttempts === 'number'
          ? isEnUi()
            ? ` (${res.remainingAttempts} left)`
            : ` (남은 기회: ${res.remainingAttempts}회)`
          : '';
      return {
        success: false,
        message: isEnUi()
          ? `Invalid 2FA code or recovery code.${attemptHint}`
          : `2단계 인증 코드 또는 복구 코드가 일치하지 않습니다.${attemptHint}`,
      };
    }
    pendingPinRef.current = null;
    setPendingTwoFactor(false);
    const established = await establishNonExtractableSession(pendingPin, epoch);
    if (!established) {
      return {
        success: false,
        message: isEnUi()
          ? 'Session was locked during verification. Please try again.'
          : '인증 중 앱이 잠겼습니다. 다시 시도해 주세요.',
      };
    }
    return { success: true, usedRecovery: res.usedRecovery };
  };

  const cancelTwoFactor = () => {
    pendingPinRef.current = null;
    setPendingTwoFactor(false);
  };

  const generateUnbiasedRandomDigits = (length: number): string => {
    const digits: string[] = [];
    while (digits.length < length) {
      const buf = crypto.getRandomValues(new Uint8Array(length * 2));
      for (let i = 0; i < buf.length && digits.length < length; i++) {
        // Rejection sampling (< 250) eliminates modulo bias for base-10 digits
        if (buf[i] < 250) {
          digits.push(String(buf[i] % 10));
        }
      }
      buf.fill(0);
    }
    return digits.join('');
  };

  const setupOsCredentialLockWithRecovery = async (): Promise<{ success: boolean; recoveryPin?: string }> => {
    if (isPinSet && !isUnlocked) {
      throw new Error('잠금 해제된 상태에서만 보안 잠금을 변경할 수 있습니다.');
    }
    if (!isBiometricAvailable) return { success: false };
    const binding = await configureVaultHardwareBinding({
      loadLegacyPepperForMigration: true,
    });
    // Generate a strong 16-digit unbiased random internal PIN sealed by AndroidKeyStore
    const randomPin = generateUnbiasedRandomDigits(16);

    // 1. Enroll OS biometric/credential FIRST before mutating any vault data or pin_meta (H-4)
    beginExternalPickerGrace(60_000);
    let enrolled = false;
    try {
      enrolled = await enrollBiometrics(randomPin, { allowDeviceCredential: true });
    } finally {
      externalPickerGraceUntilRef.current = null;
    }
    if (!enrolled) {
      return { success: false };
    }

    // 2. Prepare PinMeta and commit ALL encrypted stores + pin_meta atomically in one IndexedDB tx
    const { meta, sessionSalt } = await preparePinMeta(randomPin, {
      isOsCredentialOnly: true,
      secretMode: 'os_credential',
    });
    try {
      await reEncryptHealthData(randomPin, activeSessionPin || undefined, {
        pinMetaToCommit: meta,
      });
    } catch (err) {
      if (!isBiometricEnabled) {
        await disableBiometrics().catch(() => {});
      }
      throw err;
    }
    if (isNativeAndroidSecureAuth()) {
      await SecureAuth.resetPinLockout().catch(() => {});
    }

    await initSessionCryptoKeyFromPin(
      randomPin,
      sessionSalt,
      DEFAULT_PBKDF2_ITERATIONS,
      null,
      binding.hwMode
    );
    const migration = await migratePinRecordsToSessionKey(randomPin);
    if (binding.hwMode === 'hmac' && binding.legacyPepperHex && migration.allMigrated) {
      await purgeLegacyHardwarePepper();
    }
    setIsPinSet(true);
    setPinLengthHint(16);
    setSecretMode('os_credential');
    setIsHardwareBound(isSessionHardwareBound());
    setKdfIterations(DEFAULT_PBKDF2_ITERATIONS);
    setIsOsCredentialOnly(true);
    setIsBiometricEnabled(true);
    setActiveSessionPin(SESSION_KEY_TOKEN);
    setIsUnlocked(true);
    emitAuthSessionChanged(true);
    return { success: true, recoveryPin: randomPin };
  };

  const setupOsCredentialLock = async (): Promise<boolean> => {
    const res = await setupOsCredentialLockWithRecovery();
    return res.success;
  };

  const enableTotp = async (secret: string, recoveryCodes: string[], initialMatchedStep?: number) => {
    await enableTotp2FA(secret, recoveryCodes, activeSessionPin || undefined, initialMatchedStep);
    isTotpEnabledRef.current = true;
    setIsTotpEnabled(true);
  };

  const disableTotp = async (
    verificationCode: string
  ): Promise<{ success: boolean; message?: string }> => {
    const res = await verifyStoredTotpOrRecovery(verificationCode, activeSessionPin || undefined);
    if (!res.valid) {
      if (res.lockoutMs) {
        const secs = Math.ceil(res.lockoutMs / 1000);
        return {
          success: false,
          message: isEnUi()
            ? `Too many attempts. Try again in ${secs}s.`
            : `시도 횟수를 초과했습니다. ${secs}초 후 다시 시도해 주세요.`,
        };
      }
      return {
        success: false,
        message: isEnUi()
          ? 'Invalid 2FA code or recovery code.'
          : '2단계 인증 코드 또는 복구 코드가 일치하지 않습니다.',
      };
    }
    await disableTotp2FA();
    isTotpEnabledRef.current = false;
    setIsTotpEnabled(false);
    pendingPinRef.current = null;
    setPendingTwoFactor(false);
    return { success: true };
  };

  const toggleBiometric = async (enable: boolean, verifiedPin?: string): Promise<boolean> => {
    if (enable) {
      if (!isPinSet || !verifiedPin) {
        return false;
      }
      const ok = await enrollBiometrics(verifiedPin, {
        allowDeviceCredential: isOsCredentialOnlyRef.current,
      });
      if (ok) {
        setIsBiometricEnabled(true);
        return true;
      }
      return false;
    } else {
      await disableBiometrics();
      setIsBiometricEnabled(false);
      return true;
    }
  };

  const setupNewPin = async (
    pin: string,
    options?: { secretMode?: VaultSecretMode }
  ): Promise<{ biometricSynced: boolean }> => {
    if (isPinSet && !isUnlocked) {
      throw new Error('잠금 해제된 상태에서만 PIN을 변경할 수 있습니다.');
    }
    const nextMode: VaultSecretMode = options?.secretMode || 'pin6';
    const binding = await configureVaultHardwareBinding({
      loadLegacyPepperForMigration: true,
    });

    // 1. Validate & prepare new PinMeta in memory before mutating storage
    const { meta, sessionSalt } = await preparePinMeta(pin, {
      isOsCredentialOnly: false,
      secretMode: nextMode,
    });
    // 2. Atomically re-encrypt all stores AND commit updated pin_meta in one multi-store transaction (H-4)
    await reEncryptHealthData(pin, activeSessionPin || undefined, {
      pinMetaToCommit: meta,
    });
    if (isNativeAndroidSecureAuth()) {
      await SecureAuth.resetPinLockout().catch(() => {});
    }
    isOsCredentialOnlyRef.current = false;
    pinLengthHintRef.current = pin.length;
    await initSessionCryptoKeyFromPin(
      pin,
      sessionSalt,
      DEFAULT_PBKDF2_ITERATIONS,
      null,
      binding.hwMode
    );
    const migration = await migratePinRecordsToSessionKey(pin);
    if (binding.hwMode === 'hmac' && binding.legacyPepperHex && migration.allMigrated) {
      await purgeLegacyHardwarePepper();
    }
    let biometricSynced = true;
    if (isBiometricEnabled) {
      biometricSynced = await updateBiometricPinToken(pin);
      if (!biometricSynced) {
        await disableBiometrics();
        setIsBiometricEnabled(false);
      }
    }
    setIsPinSet(true);
    setPinLengthHint(pin.length);
    setSecretMode(nextMode);
    setIsHardwareBound(isSessionHardwareBound());
    setKdfIterations(DEFAULT_PBKDF2_ITERATIONS);
    setIsOsCredentialOnly(false);
    setIsBiometricAvailable(await checkBiometricAvailability({ allowDeviceCredential: false }));
    setActiveSessionPin(SESSION_KEY_TOKEN);
    setIsUnlocked(true);
    emitAuthSessionChanged(true);
    return { biometricSynced };
  };

  const disablePin = async () => {
    // Guard against unauthenticated invocation
    if (isPinSet && !isUnlocked) {
      throw new Error('잠금 해제된 상태에서만 PIN을 변경하거나 해제할 수 있습니다.');
    }
    await reEncryptHealthData(undefined, activeSessionPin || undefined, {
      pinMetaToCommit: null,
    });
    if (isNativeAndroidSecureAuth()) {
      await SecureAuth.resetPinLockout().catch(() => {});
    }
    await disableBiometrics();
    await disableTotp2FA();
    clearSessionCryptoKey();
    setIsBiometricEnabled(false);
    isTotpEnabledRef.current = false;
    setIsTotpEnabled(false);
    pendingPinRef.current = null;
    setPendingTwoFactor(false);
    setIsPinSet(false);
    setPinLengthHint(FIXED_PIN_LENGTH);
    setSecretMode('pin6');
    setIsHardwareBound(false);
    setIsOsCredentialOnly(false);
    setActiveSessionPin(null);
    setIsUnlocked(true);
    emitAuthSessionChanged(true);
  };

  const verifySensitiveActionPin = async (
    pin: string
  ): Promise<{ success: boolean; message?: string }> => {
    if (isDeviceCompromised) {
      return { success: false, message: deviceIntegrityReason };
    }
    const result = await verifyAppPin(pin);
    if (result.success) {
      return { success: true };
    }
    return buildPinFailureResult(result);
  };

  const verifySensitiveActionBiometric = async (): Promise<boolean> => {
    if (isDeviceCompromised || !isBiometricEnabled || lockoutRemainingMs > 0) {
      return false;
    }
    beginExternalPickerGrace(60_000);
    try {
      const result = await authenticateWithBiometrics({
        allowDeviceCredential: isOsCredentialOnlyRef.current,
        expectedPinLength: pinLengthHintRef.current,
      });
      return Boolean(result.success && result.pin);
    } finally {
      externalPickerGraceUntilRef.current = null;
    }
  };

  const lockApp = () => {
    if (isPinSet) {
      purgeLockedSessionMemory();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        isAuthReady,
        isUnlocked,
        isPinSet,
        isDeviceCompromised,
        isIntegrityHardBlocked,
        deviceIntegrityReason,
        acknowledgeIntegrityRisk,
        pinLengthHint,
        secretMode,
        isHardwareBound,
        kdfIterations,
        isOsCredentialOnly,
        activeSessionPin,
        lockoutRemainingMs,
        isPrivacyMasked,
        isBiometricAvailable,
        isBiometricEnabled,
        isTotpEnabled,
        pendingTwoFactor,
        unlockApp,
        unlockWithPin,
        unlockWithBiometric,
        verifyTwoFactorAndUnlock,
        cancelTwoFactor,
        toggleBiometric,
        setupOsCredentialLock,
        setupOsCredentialLockWithRecovery,
        enableTotp,
        disableTotp,
        setupNewPin,
        disablePin,
        lockApp,
        beginExternalPickerGrace,
        endExternalPickerGrace,
        verifySensitiveActionPin,
        verifySensitiveActionBiometric,
      }}
    >
      {/* Privacy Mask for App Switcher */}
      {isPrivacyMasked && isPinSet && (
        <div className="fixed inset-0 z-[100] bg-slate-950/95 backdrop-blur-xl flex items-center justify-center text-white p-6">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 mx-auto flex items-center justify-center font-black">
              🔒
            </div>
            <p className="font-bold text-sm">
              {typeof window !== 'undefined' && document.documentElement.dataset.lang === 'en'
                ? 'Privacy Shield Active'
                : '보안 모드 실행 중'}
            </p>
            <p className="text-xs text-slate-400">
              {typeof window !== 'undefined' && document.documentElement.dataset.lang === 'en'
                ? 'Screen hidden to protect medical data.'
                : '의료 데이터 보호를 위해 화면을 가립니다.'}
            </p>
          </div>
        </div>
      )}
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};
