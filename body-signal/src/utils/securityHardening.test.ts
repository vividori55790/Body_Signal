import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearSessionCryptoKey,
  computeRecordSignature,
  computeSaltedPinHash,
  computeSha256Checksum,
  decryptBackupWithPassphrase,
  decryptWithActiveSessionKey,
  decryptWithPin,
  DEFAULT_PBKDF2_ITERATIONS,
  encryptBackupWithPassphrase,
  encryptWithActiveSessionKey,
  encryptWithPin,
  generateDeviceMasterKeyHex,
  generateSaltHex,
  getActiveHardwarePepper,
  getActiveSessionHardwareMode,
  importKeyFromHex,
  initSessionCryptoKeyFromPin,
  isSafeImageDataUrl,
  isSafeMediaPhotoId,
  LEGACY_PIN_HASH_ITERATIONS,
  SESSION_KEY_TOKEN,
  setActiveHardwareHmacProvider,
  setActiveHardwarePepper,
  verifyAuditChain,
  verifyRecordSignature,
} from './crypto';
import { isWeakNumericPin, setAppPin, validateVaultSecret, verifyAppPin } from './pin';
import {
  getDB,
  getPinMeta,
  loadUserSettings,
  reEncryptHealthData,
  resetAllData,
  saveHealthData,
  savePinMeta,
  saveUserSettings,
} from './storage';
import {
  importDecryptedMediaMap,
  loadEncryptedPhoto,
  saveEncryptedPhoto,
} from './mediaStorage';
import {
  enableTotp2FA,
  generateRecoveryCodes,
  generateTotpSecret,
  getTotpMeta,
  verifyStoredTotpOrRecovery,
} from './totp';
import {
  GOLDEN_V2_3_0_MEDIA,
  GOLDEN_V2_3_0_PAYLOAD,
  GOLDEN_V2_3_0_SETTINGS,
} from '../test/fixtures/golden-v2.3.0-backup';

const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('[L3] Pre-v3.0.0 Adversarial Security Hardening Suite', () => {
  beforeEach(async () => {
    clearSessionCryptoKey();
    setActiveHardwarePepper(null);
    setActiveHardwareHmacProvider(null);
    await resetAllData();
  });

  it('rejects weak 6-digit PIN patterns and enforces 600k PBKDF2 + passphrase policy', async () => {
    for (const weak of ['000000', '111111', '123456', '654321', '121212', '123123', '112233']) {
      expect(isWeakNumericPin(weak)).toBe(true);
      await expect(setAppPin(weak)).rejects.toThrow();
    }

    expect(isWeakNumericPin('258049')).toBe(false);
    await setAppPin('258049');
    const meta = await getPinMeta();
    expect(meta?.kdfIterations).toBe(DEFAULT_PBKDF2_ITERATIONS);
    expect(meta?.kdfIterations).toBe(600_000);

    // Alphanumeric passphrase validation & verification
    expect(validateVaultSecret('short1', 'passphrase').valid).toBe(false);
    expect(validateVaultSecret('onlylettersonly', 'passphrase').valid).toBe(false);
    expect(validateVaultSecret('Bignal#2026Safe', 'passphrase').valid).toBe(true);

    await setAppPin('Bignal#2026Safe', { secretMode: 'passphrase' });
    const passCheck = await verifyAppPin('Bignal#2026Safe');
    expect(passCheck.success).toBe(true);
    const updatedMeta = await getPinMeta();
    expect(updatedMeta?.secretMode).toBe('passphrase');
  }, 20_000);

  it('transparently upgrades legacy 50k PinMeta to 600k on verified login', async () => {
    const legacy = await computeSaltedPinHash('258049', undefined, LEGACY_PIN_HASH_ITERATIONS, null);
    await savePinMeta({
      salt: legacy.salt,
      hash: legacy.hash,
      failedAttempts: 0,
      lockoutUntil: 0,
      consecutiveLockouts: 0,
      pinLength: 6,
      kdfIterations: LEGACY_PIN_HASH_ITERATIONS,
      sessionSalt: generateSaltHex(),
    });

    const verified = await verifyAppPin('258049');
    expect(verified.success).toBe(true);
    const upgradedMeta = await getPinMeta();
    expect(upgradedMeta?.kdfIterations).toBe(DEFAULT_PBKDF2_ITERATIONS);
  }, 15_000);

  it('binds hardware-peppered ciphertexts strictly to the matching 256-bit hardware pepper', async () => {
    const pepperA = generateDeviceMasterKeyHex();
    const pepperB = generateDeviceMasterKeyHex();
    const pkg = await encryptWithPin('sensitive-diagnosis', '258049', 100_000, 'bignal:v2|test', pepperA);
    expect(pkg.hwBound).toBe(true);

    // Missing or wrong pepper MUST fail even with the exact right 6-digit PIN
    await expect(decryptWithPin(pkg, '258049', 'bignal:v2|test', null)).rejects.toThrow();
    await expect(decryptWithPin(pkg, '258049', 'bignal:v2|test', pepperB)).rejects.toThrow();

    // Matching PIN + pepper + AAD succeeds
    expect(await decryptWithPin(pkg, '258049', 'bignal:v2|test', pepperA)).toBe('sensitive-diagnosis');
  }, 15_000);

  it('blocks cross-photo ciphertext swapping via per-photo AES-GCM AAD and keeps imported keys non-extractable', async () => {
    const imported = await importKeyFromHex(generateDeviceMasterKeyHex());
    expect(imported.extractable).toBe(false);

    const sessionSalt = generateSaltHex();
    await initSessionCryptoKeyFromPin('258049', sessionSalt, 100_000, null);
    await saveEncryptedPhoto('diag_photo_alpha', VALID_PNG_DATA_URL, SESSION_KEY_TOKEN);
    await saveEncryptedPhoto('diag_photo_beta', VALID_PNG_DATA_URL, SESSION_KEY_TOKEN);

    // Simulate attacker swapping encrypted blobs in IndexedDB between two photo IDs
    const db = await getDB();
    const alphaPkg = await db.get('encrypted_media', 'diag_photo_alpha');
    expect(alphaPkg?.aad).toContain('diag_photo_alpha');
    await db.put('encrypted_media', alphaPkg!, 'diag_photo_beta');

    await expect(loadEncryptedPhoto('diag_photo_beta', SESSION_KEY_TOKEN)).rejects.toThrow();
  }, 15_000);

  it('detects Backup v2 silent media stripping, cross-backup chunk splicing, and unsafe media payloads', async () => {
    const backupA = await encryptBackupWithPassphrase(
      JSON.stringify(GOLDEN_V2_3_0_PAYLOAD),
      'BackupPass#2026!',
      {
        format: 'v2',
        schemaVersion: 2,
        settings: GOLDEN_V2_3_0_SETTINGS,
        media: GOLDEN_V2_3_0_MEDIA,
      }
    );

    // Attack 1: Strip mediaChunks silently
    const stripped = JSON.parse(backupA);
    stripped.mediaChunks = [];
    await expect(
      decryptBackupWithPassphrase(JSON.stringify(stripped), 'BackupPass#2026!')
    ).rejects.toThrow();

    // Attack 2: Splice chunk from another backup encrypted with the EXACT same passphrase
    const backupB = await encryptBackupWithPassphrase(
      JSON.stringify(GOLDEN_V2_3_0_PAYLOAD),
      'BackupPass#2026!',
      {
        format: 'v2',
        schemaVersion: 2,
        settings: GOLDEN_V2_3_0_SETTINGS,
        media: GOLDEN_V2_3_0_MEDIA,
      }
    );
    const spliced = JSON.parse(backupA);
    spliced.mediaChunks[0] = JSON.parse(backupB).mediaChunks[0];
    await expect(
      decryptBackupWithPassphrase(JSON.stringify(spliced), 'BackupPass#2026!')
    ).rejects.toThrow();

    // Attack 3: Reject SVG/HTML data URLs & prototype keys
    expect(isSafeMediaPhotoId('__proto__')).toBe(false);
    expect(isSafeMediaPhotoId('arbitrary_key')).toBe(false);
    expect(isSafeImageDataUrl('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=')).toBe(false);
    expect(isSafeImageDataUrl('data:text/html;base64,PHNjcmlwdD48L3NjcmlwdD4=')).toBe(false);
    const imported = await importDecryptedMediaMap({
      ['__proto__']: VALID_PNG_DATA_URL,
      bad_key: VALID_PNG_DATA_URL,
      diag_photo_xss: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    });
    expect(imported).toEqual([]);
  }, 25_000);

  it('isolates sensitive clinical settings under PIN key and scrubs them when locked', async () => {
    const sessionSalt = await setAppPin('258049');
    await initSessionCryptoKeyFromPin('258049', sessionSalt, 100_000, null);

    await saveUserSettings({
      ...GOLDEN_V2_3_0_SETTINGS,
      localLlm: { ...GOLDEN_V2_3_0_SETTINGS.localLlm, apiKey: 'sk-local-secret-999' },
    });

    // Unlocked session reads full clinical presets
    const unlockedSettings = await loadUserSettings();
    expect(unlockedSettings.medicationPresets).toHaveLength(1);
    expect(unlockedSettings.localLlm.apiKey).toBe('sk-local-secret-999');

    // Lock vault -> clinical presets & API key MUST NOT be exposed while UI theme remains readable
    clearSessionCryptoKey();
    const lockedSettings = await loadUserSettings();
    expect(lockedSettings.theme).toBe('dark');
    expect(lockedSettings.themeAccent).toBe('teal');
    expect(lockedSettings.medicationPresets).toEqual([]);
    expect(lockedSettings.symptomPresets).toEqual([]);
    expect(lockedSettings.filterPresets).toEqual([]);
    expect(lockedSettings.localLlm.apiKey).toBe('');
  }, 20_000);

  it('prevents PainLog deletedAt tampering, delimiter collisions, unsigned injection, and prefix truncation', async () => {
    const log1 = {
      id: 'log-sec-1',
      conditionId: 'cond-1',
      date: '2026-12-01T10:00:00.000Z',
      intensity: 6,
      medication: 'MedA',
      notes: 'Note|With|Pipes',
      prevSignature: '',
      signedAt: '2026-12-01T10:00:00.000Z',
      chainIndex: 0,
    };
    const sig1 = await computeRecordSignature(log1, '');
    expect(await verifyRecordSignature({ ...log1, signature: sig1 })).toBe(true);

    // Toggling deletedAt MUST break signature verification
    expect(
      await verifyRecordSignature({
        ...log1,
        deletedAt: '2026-12-02T00:00:00.000Z',
        signature: sig1,
      })
    ).toBe(false);

    // Delimiter collision check: shifting pipe from notes to medication cannot match
    const sigA = await computeRecordSignature({ ...log1, medication: 'A|B', notes: 'C' }, '');
    const sigB = await computeRecordSignature({ ...log1, medication: 'A', notes: 'B|C' }, '');
    expect(sigA).not.toBe(sigB);

    // Audit chain catches unsigned record injection
    const injectedAudit = await verifyAuditChain([
      { ...log1, signature: sig1 },
      { ...log1, id: 'unsigned-rogue', signature: undefined },
    ]);
    expect(injectedAudit.valid).toBe(false);
    expect(injectedAudit.brokenIds).toContain('unsigned-rogue');

    // Audit chain catches prefix truncation (genesis node with non-empty prevSignature)
    const truncatedLog = { ...log1, id: 'log-sec-2', prevSignature: sig1 };
    const truncatedSig = await computeRecordSignature(truncatedLog, sig1);
    const truncatedAudit = await verifyAuditChain([{ ...truncatedLog, signature: truncatedSig }]);
    expect(truncatedAudit.valid).toBe(false);
    expect(truncatedAudit.brokenIds).toContain('log-sec-2');
  });

  it('salts TOTP recovery codes with PBKDF2 and enforces one-time use', async () => {
    const sessionSalt = generateSaltHex();
    await initSessionCryptoKeyFromPin('258049', sessionSalt, 100_000, null);
    const secret = generateTotpSecret();
    const codes = generateRecoveryCodes(4);
    await enableTotp2FA(secret, codes, SESSION_KEY_TOKEN);

    const meta = await getTotpMeta();
    expect(meta?.recoverySalt).toBeTruthy();
    expect(meta?.recoveryIterations).toBe(100_000);

    const firstUse = await verifyStoredTotpOrRecovery(codes[0], SESSION_KEY_TOKEN);
    expect(firstUse.valid).toBe(true);
    expect(firstUse.usedRecovery).toBe(true);

    // Replay of the same recovery code MUST fail
    const secondUse = await verifyStoredTotpOrRecovery(codes[0], SESSION_KEY_TOKEN);
    expect(secondUse.valid).toBe(false);
  }, 15_000);

  it('fails closed in reEncryptHealthData when old key cannot decrypt existing vault', async () => {
    await saveHealthData(GOLDEN_V2_3_0_PAYLOAD, '258049');
    await expect(reEncryptHealthData('849203', '999888')).rejects.toThrow();
  }, 15_000);

  it('delegates hardware key binding to TEE HmacSHA256 without exposing plaintext pepper to JS memory', async () => {
    const makeMockTeeHmac = (hwSecret: string) => async (inputHex: string) => {
      // Simulate non-extractable AndroidKeyStore HmacSHA256 tag computation
      expect(inputHex).toMatch(/^[0-9a-f]{64}$/);
      const tagHex = await computeSha256Checksum(`tee-hmac:${hwSecret}:${inputHex}`);
      return { hmacHex: tagHex, hardwareBacked: true, strongBox: false };
    };

    const teeA = makeMockTeeHmac('strongbox-key-alpha');
    const teeB = makeMockTeeHmac('strongbox-key-beta');
    setActiveHardwareHmacProvider(teeA);

    const sessionSalt = await setAppPin('258049');
    const meta = await getPinMeta();
    expect(meta?.hwBound).toBe(true);
    expect(meta?.hwMode).toBe('hmac');
    // Plaintext hardware pepper MUST remain null in JS heap under v3.0.1 HMAC delegation
    expect(getActiveHardwarePepper()).toBeNull();

    const verified = await verifyAppPin('258049');
    expect(verified.success).toBe(true);

    await initSessionCryptoKeyFromPin('258049', sessionSalt, 100_000, null, 'hmac');
    expect(getActiveSessionHardwareMode()).toBe('hmac');
    expect(getActiveHardwarePepper()).toBeNull();

    const pkg = await encryptWithActiveSessionKey('private-clinical-note', 'bignal:v2|test');
    expect(pkg.hwBound).toBe(true);
    expect(pkg.hwMode).toBe('hmac');
    expect(pkg.aad).toContain('hw=hmac');
    expect(await decryptWithActiveSessionKey(pkg, 'bignal:v2|test')).toBe('private-clinical-note');

    // Different hardware HMAC key or missing provider MUST fail closed even with correct PIN
    setActiveHardwareHmacProvider(teeB);
    await expect(decryptWithPin(pkg, '258049', 'bignal:v2|test')).rejects.toThrow();
    setActiveHardwareHmacProvider(null);
    await expect(decryptWithPin(pkg, '258049', 'bignal:v2|test')).rejects.toThrow();

    // Restoring matching TEE HMAC provider succeeds
    setActiveHardwareHmacProvider(teeA);
    expect(await decryptWithPin(pkg, '258049', 'bignal:v2|test')).toBe('private-clinical-note');
  }, 20_000);
});
