import { Capacitor, registerPlugin } from '@capacitor/core';

export type KeySecurityLevel =
  | 'strongbox'
  | 'tee'
  | 'hardware_unknown'
  | 'software'
  | 'none'
  | 'unknown';

export interface SecureAuthPlugin {
  isBiometricAvailable(): Promise<{
    available: boolean;
    strongBiometric?: boolean;
    deviceCredential?: boolean;
    status?: number;
  }>;
  isBiometricEnrolled(): Promise<{ enrolled: boolean; enrolledAt?: string; mode?: string }>;
  enrollBiometricPin(options: {
    pin: string;
    title?: string;
    subtitle?: string;
    negativeButtonText?: string;
    allowDeviceCredential?: boolean;
  }): Promise<{ success: boolean; errorCode?: number }>;
  authenticateBiometricPin(options?: {
    title?: string;
    subtitle?: string;
    negativeButtonText?: string;
    allowDeviceCredential?: boolean;
  }): Promise<{ success: boolean; pin?: string; invalidated?: boolean; errorCode?: number }>;
  clearBiometricPin(): Promise<{ success: boolean }>;
  getOrCreateDeviceMasterKeyHex(options?: {
    migrateHexKey?: string;
  }): Promise<{ hexKey: string }>;
  deriveVaultHmacHex(options: { inputHex: string }): Promise<{
    hmacHex: string;
    hardwareBacked?: boolean;
    strongBox?: boolean;
    securityLevel?: KeySecurityLevel;
  }>;
  getKeySecurityInfo(): Promise<{
    exists: boolean;
    alias?: string;
    securityLevel: KeySecurityLevel;
    hardwareBacked: boolean;
  }>;
  saveDocument(options: {
    fileName: string;
    mimeType: string;
    dataBase64: string;
  }): Promise<{
    saved: boolean;
    cancelled: boolean;
    bytesWritten: number;
    uri?: string;
  }>;
  getLegacyVaultPepperHexIfPresent(): Promise<{
    present: boolean;
    hexPepper?: string;
  }>;
  clearLegacyVaultPepper(): Promise<{ success: boolean }>;
  checkPinLockout(): Promise<{
    isLocked: boolean;
    remainingMs: number;
    failedAttempts: number;
    consecutiveLockouts: number;
  }>;
  recordPinFailure(): Promise<{
    isLocked: boolean;
    lockoutMs: number;
    remainingAttempts: number;
  }>;
  resetPinLockout(): Promise<{ success: boolean }>;
  checkTotpLockout(): Promise<{
    isLocked: boolean;
    remainingMs: number;
    failedAttempts: number;
    consecutiveLockouts: number;
  }>;
  recordTotpFailure(): Promise<{
    isLocked: boolean;
    lockoutMs: number;
    remainingAttempts: number;
  }>;
  resetTotpLockout(): Promise<{ success: boolean }>;
  copySensitiveToClipboard(options: {
    text: string;
    ttlMs?: number;
    label?: string;
  }): Promise<{ success: boolean; sensitiveMarked: boolean }>;
  clearAllHardwareSecrets(): Promise<{ success: boolean }>;
  checkDeviceIntegrity(): Promise<{
    secure: boolean;
    rooted: boolean;
    hooked: boolean;
    debuggerAttached: boolean;
    reason: string;
  }>;
  clearWebViewMemory(): Promise<{ success: boolean }>;
}

const SecureAuth = registerPlugin<SecureAuthPlugin>('SecureAuth');

export function isNativeAndroidSecureAuth(): boolean {
  try {
    return typeof window !== 'undefined' && Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export default SecureAuth;
