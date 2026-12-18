/**
 * Biometric / Passkey Authentication Engine
 * - Native Android: Hardware-backed AndroidKeyStore + BiometricPrompt.CryptoObject (per-use auth).
 * - Web/PWA: Requires WebAuthn PRF extension (unstored authenticator-derived wrapping key).
 *   Never wraps a PIN with a plaintext IndexedDB device key and never mirrors metadata to localStorage.
 */
import { openDB } from 'idb';
import { getOrCreateDeviceMasterKey } from './storage';
import {
  encryptWithDeviceKey,
  decryptWithDeviceKey,
  encryptWithKey,
  decryptWithKey,
  generateSaltHex,
  EncryptedPackage,
} from './crypto';
import { verifyAppPin } from './pin';
import SecureAuth, { isNativeAndroidSecureAuth } from './secureAuthBridge';
import { getErrorMessage } from './errors';

export interface BiometricMeta {
  enabled: boolean;
  credentialId?: string; // Base64 credential id
  wrappedPin?: EncryptedPackage;
  prfSaltHex?: string;
  authenticatorType: 'native-keystore' | 'webauthn' | 'mock';
  enrolledAt: string;
}

const DB_NAME = 'bignal_mobile_db';
const DB_VERSION = 3;
const WEB_BIO_AAD = 'bignal:v2|app_state|biometric_meta_prf';

let memoryMeta: BiometricMeta | null = null;
let mockModeOverride: boolean | null = null;

export function setBiometricMockMode(enabled: boolean | null): void {
  if (typeof import.meta !== 'undefined' && import.meta.env?.PROD && !import.meta.env?.TEST) {
    return;
  }
  mockModeOverride = enabled;
}

function purgeLegacyLocalStorageBiometricMeta(): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('bs-biometric-meta-v1');
    }
  } catch {}
}

// Convert Buffer to Base64 and vice-versa
function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function hexToUint8(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function deriveAesKeyFromPrfOutput(prfOutput: ArrayBuffer, saltHex: string): Promise<CryptoKey> {
  const saltBytes = hexToUint8(saltHex);
  try {
    const hkdfKey = await crypto.subtle.importKey('raw', prfOutput, 'HKDF', false, ['deriveKey']);
    return await crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: saltBytes as BufferSource,
        info: new TextEncoder().encode('bignal-webauthn-prf-pin-wrap-v3'),
      },
      hkdfKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  } finally {
    saltBytes.fill(0);
  }
}

async function isWebAuthnPrfSupported(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
  try {
    const pkc = window.PublicKeyCredential as typeof PublicKeyCredential & {
      getClientCapabilities?: () => Promise<Record<string, boolean>>;
    };
    if (typeof pkc.getClientCapabilities === 'function') {
      const caps = await pkc.getClientCapabilities();
      return Boolean(caps?.['extension:prf']);
    }
  } catch {
    // Capability probing unsupported
  }
  return false;
}

/**
 * Storage helpers (IndexedDB + in-memory only; never mirrors secrets to localStorage)
 */
export async function getBiometricMeta(): Promise<BiometricMeta | null> {
  purgeLegacyLocalStorageBiometricMeta();

  if (mockModeOverride === null && isNativeAndroidSecureAuth()) {
    try {
      const res = await SecureAuth.isBiometricEnrolled();
      if (res.enrolled) {
        return {
          enabled: true,
          authenticatorType: 'native-keystore',
          enrolledAt: res.enrolledAt || new Date().toISOString(),
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  if (memoryMeta) return memoryMeta;

  try {
    if (typeof indexedDB !== 'undefined') {
      const db = await openDB(DB_NAME, DB_VERSION);
      if (db.objectStoreNames.contains('app_state')) {
        const val = (await db.get('app_state', 'biometric_meta')) as BiometricMeta | undefined;
        if (val) {
          // Reject insecure legacy Web biometric entries that wrapped PIN with plaintext deviceKey (no prfSaltHex)
          if (mockModeOverride !== true && val.authenticatorType === 'webauthn' && !val.prfSaltHex) {
            await db.delete('app_state', 'biometric_meta').catch(() => {});
            memoryMeta = null;
            return null;
          }
          memoryMeta = val;
          return val;
        }
      }
    }
  } catch {
    // Fall back to memory
  }

  return memoryMeta;
}

export async function saveBiometricMeta(meta: BiometricMeta | null): Promise<void> {
  memoryMeta = meta;
  purgeLegacyLocalStorageBiometricMeta();

  try {
    if (typeof indexedDB !== 'undefined') {
      const db = await openDB(DB_NAME, DB_VERSION);
      if (db.objectStoreNames.contains('app_state')) {
        if (meta === null) {
          await db.delete('app_state', 'biometric_meta');
        } else {
          await db.put('app_state', meta, 'biometric_meta');
        }
      }
    }
  } catch {}
}

/**
 * Checks if cryptographically-bound biometric authentication is available on device.
 * On Web/PWA, requires BOTH platform authenticator AND WebAuthn PRF support so PINs are never
 * wrapped with an unauthenticated IndexedDB device key.
 */
export async function checkBiometricAvailability(options?: {
  allowDeviceCredential?: boolean;
}): Promise<boolean> {
  if (mockModeOverride !== null) return mockModeOverride;
  if (typeof window === 'undefined') return false;

  if (isNativeAndroidSecureAuth()) {
    try {
      const res = await SecureAuth.isBiometricAvailable();
      if (options?.allowDeviceCredential) {
        return Boolean(res.available);
      }
      if (typeof res.strongBiometric === 'boolean') {
        return res.strongBiometric;
      }
      return Boolean(res.available);
    } catch (err) {
      console.warn('Native biometric availability check failed:', err);
      return false;
    }
  }

  try {
    if (
      window.PublicKeyCredential &&
      typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === 'function'
    ) {
      const hasPlatformAuth =
        await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      if (!hasPlatformAuth) return false;
      return await isWebAuthnPrfSupported();
    }
  } catch (err) {
    console.warn('Biometric availability check failed:', err);
  }
  return false;
}

/**
 * Enrolls biometrics with user's validated PIN.
 * - Android: seals PIN in hardware-backed AndroidKeyStore via BiometricPrompt.CryptoObject.
 * - Web/PWA: derives an unstored AES-256-GCM wrapping key via WebAuthn PRF extension (fails closed if unsupported).
 */
export async function enrollBiometrics(
  pin: string,
  options?: { allowDeviceCredential?: boolean }
): Promise<boolean> {
  try {
    // 1. Verify PIN before enrollment
    const pinCheck = await verifyAppPin(pin);
    if (!pinCheck.success) {
      return false;
    }

    // Native Android path: Hardware-backed AndroidKeyStore + BiometricPrompt
    if (mockModeOverride === null && isNativeAndroidSecureAuth()) {
      const isEn = typeof document !== 'undefined' && document.documentElement?.dataset?.lang === 'en';
      const allowDeviceCredential = Boolean(options?.allowDeviceCredential);
      const res = await SecureAuth.enrollBiometricPin({
        pin,
        title: isEn ? 'Enable Biometric Unlock' : '생체인증 등록',
        subtitle: isEn
          ? 'Protect app unlock with your device fingerprint or biometrics.'
          : '지문 또는 생체정보로 앱 잠금을 안전하게 보호합니다.',
        negativeButtonText: isEn ? 'Cancel' : '취소',
        allowDeviceCredential,
      });
      if (res.success) {
        await saveBiometricMeta(null);
      }
      return Boolean(res.success);
    }

    let credentialId: string | undefined = undefined;
    let authType: 'webauthn' | 'mock' = 'webauthn';
    let wrappedPin: EncryptedPackage;
    let prfSaltHex: string | undefined = undefined;

    // 2. Enforce real WebAuthn PRF platform verification unless explicitly running in test mock mode
    if (mockModeOverride === true) {
      authType = 'mock';
      const deviceKey = await getOrCreateDeviceMasterKey();
      wrappedPin = await encryptWithDeviceKey(pin, deviceKey, WEB_BIO_AAD);
    } else {
      if (
        typeof window === 'undefined' ||
        !window.PublicKeyCredential ||
        !navigator.credentials
      ) {
        return false;
      }

      try {
        const challenge = crypto.getRandomValues(new Uint8Array(32));
        const userId = crypto.getRandomValues(new Uint8Array(16));
        const rpId = window.location.hostname || undefined;
        prfSaltHex = generateSaltHex();
        const prfEvalInput = hexToUint8(prfSaltHex);

        const credential = (await navigator.credentials.create({
          publicKey: {
            challenge,
            rp: {
              name: 'Bignal Medical',
              id: rpId,
            },
            user: {
              id: userId,
              name: 'bignal-user',
              displayName: 'Bignal Patient',
            },
            pubKeyCredParams: [
              { alg: -7, type: 'public-key' },
              { alg: -257, type: 'public-key' },
            ],
            authenticatorSelection: {
              authenticatorAttachment: 'platform',
              userVerification: 'required',
            },
            extensions: {
              prf: { eval: { first: prfEvalInput } },
            } as AuthenticationExtensionsClientInputs,
            timeout: 60000,
          },
        })) as PublicKeyCredential | null;

        if (!credential) {
          return false;
        }

        const extResults = credential.getClientExtensionResults?.() as
          | { prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } } }
          | undefined;
        let prfFirst = extResults?.prf?.results?.first;

        // Some authenticators only return PRF results on get(), not create()
        if (!prfFirst && extResults?.prf?.enabled) {
          const evalChallenge = crypto.getRandomValues(new Uint8Array(32));
          const assertion = (await navigator.credentials.get({
            publicKey: {
              challenge: evalChallenge,
              allowCredentials: [{ id: credential.rawId, type: 'public-key' }],
              userVerification: 'required',
              extensions: {
                prf: { eval: { first: prfEvalInput } },
              } as AuthenticationExtensionsClientInputs,
              timeout: 60000,
            },
          })) as PublicKeyCredential | null;
          const getExt = assertion?.getClientExtensionResults?.() as
            | { prf?: { results?: { first?: ArrayBuffer } } }
            | undefined;
          prfFirst = getExt?.prf?.results?.first;
        }

        prfEvalInput.fill(0);
        if (!prfFirst || prfFirst.byteLength < 16) {
          // Fail-closed: never fall back to storing wrappedPin encrypted under plaintext deviceKey
          console.warn('WebAuthn PRF output unavailable; refusing insecure device-key PIN wrap.');
          return false;
        }

        const prfKey = await deriveAesKeyFromPrfOutput(prfFirst, prfSaltHex);
        wrappedPin = await encryptWithKey(pin, prfKey, 'pin', WEB_BIO_AAD);
        credentialId = bufferToBase64(credential.rawId);
        authType = 'webauthn';
      } catch (authErr: unknown) {
        // Fail-closed: never fall back to mock authentication in production
        console.warn(
          'WebAuthn biometric enrollment unavailable or cancelled:',
          authErr instanceof Error ? authErr.name : getErrorMessage(authErr, 'Unknown error')
        );
        return false;
      }
    }

    // 3. Save metadata (no unencrypted key stored anywhere for WebAuthn PRF)
    await saveBiometricMeta({
      enabled: true,
      credentialId,
      wrappedPin,
      ...(prfSaltHex ? { prfSaltHex } : {}),
      authenticatorType: authType,
      enrolledAt: new Date().toISOString(),
    });

    return true;
  } catch (err) {
    console.error('Failed to enroll biometrics:', err);
    return false;
  }
}

/**
 * Re-wraps existing biometric PIN when user changes their PIN.
 * Returns true if biometric token was successfully updated (or wasn't enabled),
 * or false if the user cancelled / failed re-enrollment.
 */
export async function updateBiometricPinToken(newPin: string): Promise<boolean> {
  if (mockModeOverride === null && isNativeAndroidSecureAuth()) {
    const res = await SecureAuth.isBiometricEnrolled();
    if (!res.enrolled) return true;
    return await enrollBiometrics(newPin);
  }

  const meta = await getBiometricMeta();
  if (!meta || !meta.enabled) return true;

  if (mockModeOverride === true) {
    const deviceKey = await getOrCreateDeviceMasterKey();
    const wrappedPin = await encryptWithDeviceKey(newPin, deviceKey, WEB_BIO_AAD);
    await saveBiometricMeta({ ...meta, wrappedPin });
    return true;
  }

  // On Web PRF, re-enroll with user verification so PRF key is freshly derived
  return await enrollBiometrics(newPin);
}

/**
 * Disables and deletes biometric credentials
 */
export async function disableBiometrics(): Promise<void> {
  if (isNativeAndroidSecureAuth()) {
    try {
      await SecureAuth.clearBiometricPin();
    } catch {}
  }
  await saveBiometricMeta(null);
}

/**
 * Prompts user for biometric verification and unwraps active session PIN.
 * Resolves { success: false } smoothly without throwing on cancel or failure.
 */
export async function authenticateWithBiometrics(options?: {
  allowDeviceCredential?: boolean;
  expectedPinLength?: number;
}): Promise<{ success: boolean; pin?: string }> {
  try {
    // Native Android path: Hardware-backed AndroidKeyStore + BiometricPrompt CryptoObject
    if (mockModeOverride === null && isNativeAndroidSecureAuth()) {
      const isEn = typeof document !== 'undefined' && document.documentElement?.dataset?.lang === 'en';
      const allowDeviceCredential = Boolean(options?.allowDeviceCredential);
      const pinLen = options?.expectedPinLength || 6;
      const res = await SecureAuth.authenticateBiometricPin({
        title: isEn ? 'Biometric Unlock' : '생체인증 잠금 해제',
        subtitle: isEn
          ? 'Verify your biometrics to unlock health records.'
          : '건강 데이터 접근을 위해 본인 인증이 필요합니다.',
        negativeButtonText: allowDeviceCredential
          ? isEn
            ? 'Cancel'
            : '취소'
          : isEn
          ? `Enter ${pinLen}-digit PIN`
          : `${pinLen}자리 PIN 입력`,
        allowDeviceCredential,
      });
      if (!res.success || !res.pin) {
        return { success: false };
      }
      const pinResult = await verifyAppPin(res.pin);
      if (!pinResult.success) {
        return { success: false };
      }
      return { success: true, pin: res.pin };
    }

    const meta = await getBiometricMeta();
    if (!meta || !meta.enabled || !meta.wrappedPin) {
      return { success: false };
    }

    let pin: string;

    // 1. Require WebAuthn platform assertion + PRF unwrap unless explicitly running in test mock mode
    if (mockModeOverride !== true) {
      if (
        meta.authenticatorType !== 'webauthn' ||
        !meta.credentialId ||
        !meta.prfSaltHex ||
        typeof window === 'undefined' ||
        !navigator.credentials
      ) {
        return { success: false };
      }

      const prfEvalInput = hexToUint8(meta.prfSaltHex);
      try {
        const challenge = crypto.getRandomValues(new Uint8Array(32));
        const credentialIdBuffer = base64ToBuffer(meta.credentialId);

        const assertion = (await navigator.credentials.get({
          publicKey: {
            challenge,
            allowCredentials: [
              {
                id: credentialIdBuffer,
                type: 'public-key',
              },
            ],
            userVerification: 'required',
            extensions: {
              prf: { eval: { first: prfEvalInput } },
            } as AuthenticationExtensionsClientInputs,
            timeout: 60000,
          },
        })) as PublicKeyCredential | null;

        if (!assertion) {
          return { success: false };
        }

        const extResults = assertion.getClientExtensionResults?.() as
          | { prf?: { results?: { first?: ArrayBuffer } } }
          | undefined;
        const prfFirst = extResults?.prf?.results?.first;
        if (!prfFirst || prfFirst.byteLength < 16) {
          return { success: false };
        }

        const prfKey = await deriveAesKeyFromPrfOutput(prfFirst, meta.prfSaltHex);
        pin = await decryptWithKey(meta.wrappedPin, prfKey, WEB_BIO_AAD);
      } catch (promptErr: unknown) {
        console.info(
          'Biometric prompt cancelled or failed:',
          promptErr instanceof Error ? promptErr.name : getErrorMessage(promptErr, 'Cancelled')
        );
        return { success: false };
      } finally {
        prfEvalInput.fill(0);
      }
    } else {
      const deviceKey = await getOrCreateDeviceMasterKey();
      pin = await decryptWithDeviceKey(meta.wrappedPin, deviceKey, WEB_BIO_AAD);
    }

    // 2. Verify PIN validity
    const pinResult = await verifyAppPin(pin);
    if (!pinResult.success) {
      return { success: false };
    }

    return { success: true, pin };
  } catch (err) {
    console.warn('Biometric authentication failed smoothly:', err);
    return { success: false };
  }
}
