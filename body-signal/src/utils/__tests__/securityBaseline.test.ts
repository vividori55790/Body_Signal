import { describe, it, expect } from 'vitest';
import {
  matchesAadContext,
  sanitizeDangerousJsonKeys,
  encryptWithKey,
  decryptWithKey,
  decryptBackupWithPassphrase,
  MAX_BACKUP_FILE_BYTES,
} from '../crypto';
import {
  assertSafeAgeScryptWorkFactor,
  decryptVaultFromAge,
  encryptVaultToAge,
  buildPlaintextVaultJson,
  MAX_AGE_SCRYPT_WORK_FACTOR,
} from '../ageVault';
import { compressAndStripExif } from '../mediaStorage';
import { generateTotpSecret, generateTotpCode, verifyTotpCodeWithStep } from '../totp';

describe('v3.0.3 Baseline Security Regression & Malformed-Input Guard', () => {
  it('[M-1] matchesAadContext blocks prefix collisions across stores and photo IDs', () => {
    expect(
      matchesAadContext(
        'bignal:v2|app_state|user_settings_private',
        'bignal:v2|app_state|user_settings'
      )
    ).toBe(false);
    expect(
      matchesAadContext(
        'bignal:v2|encrypted_media|diag_photo_10',
        'bignal:v2|encrypted_media|diag_photo_1'
      )
    ).toBe(false);
    expect(
      matchesAadContext(
        'bignal:v2|app_state|user_settings',
        'bignal:v2|app_state|user_settings'
      )
    ).toBe(true);
    expect(
      matchesAadContext(
        'bignal:v2|app_state|user_settings|device|0|hw=0',
        'bignal:v2|app_state|user_settings'
      )
    ).toBe(true);
    expect(
      matchesAadContext('bignal-backup-v2:dek:abc123', 'bignal-backup-v2:dek:abc123')
    ).toBe(true);
    expect(
      matchesAadContext('bignal-backup-v2:dek:abc1234', 'bignal-backup-v2:dek:abc123')
    ).toBe(false);
  });

  it('[M-1] decryptWithKey rejects cross-context AAD ciphertext substitution', async () => {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    const privPkg = await encryptWithKey(
      JSON.stringify({ apiKey: 'secret-key' }),
      key,
      'device',
      'bignal:v2|app_state|user_settings_private'
    );
    await expect(
      decryptWithKey(privPkg, key, 'bignal:v2|app_state|user_settings')
    ).rejects.toThrow(/AAD/);

    const photo10Pkg = await encryptWithKey(
      'data:image/jpeg;base64,AAAA',
      key,
      'device',
      'bignal:v2|encrypted_media|diag_photo_10'
    );
    await expect(
      decryptWithKey(photo10Pkg, key, 'bignal:v2|encrypted_media|diag_photo_1')
    ).rejects.toThrow(/AAD/);
  });

  it('[M-4] assertSafeAgeScryptWorkFactor rejects excessive logN (>18) before scrypt runs', async () => {
    const enc = new TextEncoder();
    const validHeader = enc.encode(
      'age-encryption.org/v1\n-> scrypt AAAAAAAAAAAAAAAAAAAAAA 18\nbody\n--- mac\n'
    );
    expect(() => assertSafeAgeScryptWorkFactor(validHeader)).not.toThrow();

    for (const badLogN of ['19', '20', '30', '0', '-1', 'NaN']) {
      const badHeader = enc.encode(
        `age-encryption.org/v1\n-> scrypt AAAAAAAAAAAAAAAAAAAAAA ${badLogN}\nbody\n--- mac\n`
      );
      expect(() => assertSafeAgeScryptWorkFactor(badHeader)).toThrow(/scrypt/);
    }

    // Must fail immediately inside decryptVaultFromAge without allocating 1 GiB RAM
    const dosHeader = enc.encode(
      `age-encryption.org/v1\n-> scrypt AAAAAAAAAAAAAAAAAAAAAA ${MAX_AGE_SCRYPT_WORK_FACTOR + 2}\nbody\n--- mac\n`
    );
    const start = Date.now();
    await expect(decryptVaultFromAge(dosHeader, 'StrongPassphrase123!')).rejects.toThrow(/scrypt/);
    expect(Date.now() - start).toBeLessThan(500);
  });

  it('[M-4] sanitizeDangerousJsonKeys strips nested prototype-pollution keys and ageVault enforces hygiene', async () => {
    const hostile = JSON.parse(
      '{"conditions":[{"id":"c1","__proto__":{"polluted":true},"constructor":{"bad":1}}],"prototype":{"x":1},"logs":[]}'
    );
    const clean = sanitizeDangerousJsonKeys(hostile) as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(clean, 'prototype')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    const cond0 = (clean.conditions as Record<string, unknown>[])[0];
    expect(Object.prototype.hasOwnProperty.call(cond0, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(cond0, 'constructor')).toBe(false);

    // Reject SVG media URI in age vault packaging
    expect(() =>
      buildPlaintextVaultJson('{"conditions":[],"logs":[]}', {
        media: { diag_photo_1: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=' },
      })
    ).toThrow(/허용되지 않은 첨부 미디어/);

    // Roundtrip valid age vault with low work factor (10) for fast deterministic test
    const plain = buildPlaintextVaultJson('{"conditions":[],"logs":[]}');
    const ageBytes = await encryptVaultToAge(plain, 'StrongPassphrase123!', { workFactor: 10 });
    const decrypted = await decryptVaultFromAge(ageBytes, 'StrongPassphrase123!');
    expect(JSON.parse(decrypted).vaultStandard).toBe('age-encryption.org/v1');
  });

  it('[M-4] decryptBackupWithPassphrase rejects oversized payloads and malformed JSON', async () => {
    const huge = 'a'.repeat(MAX_BACKUP_FILE_BYTES + 1);
    await expect(decryptBackupWithPassphrase(huge, 'passphrase123')).rejects.toThrow(/50MB/);
    await expect(decryptBackupWithPassphrase('{not-valid-json', 'passphrase123')).rejects.toThrow(
      /올바른 백업 파일 형식/
    );
  });

  it('[M-4] compressAndStripExif rejects SVG files, empty files, and oversized images (>20MB)', async () => {
    const svgFile = new File(['<svg xmlns="http://www.w3.org/2000/svg"/>'], 'evil.svg', {
      type: 'image/svg+xml',
    });
    await expect(compressAndStripExif(svgFile)).rejects.toThrow(/허용되지 않은 이미지 형식|SVG/);

    const emptyFile = new File([], 'empty.jpg', { type: 'image/jpeg' });
    await expect(compressAndStripExif(emptyFile)).rejects.toThrow(/유효한 이미지/);

    const fakeHugeFile = {
      size: 21 * 1024 * 1024,
      type: 'image/jpeg',
      name: 'huge.jpg',
    } as unknown as File;
    await expect(compressAndStripExif(fakeHugeFile)).rejects.toThrow(/20MB/);
  });

  it('[L-5] verifyTotpCodeWithStep returns matchedStep to prevent enrollment code replay', async () => {
    const secret = generateTotpSecret();
    const now = Date.now();
    const code = await generateTotpCode(secret, now);
    const res = await verifyTotpCodeWithStep(secret, code, now);
    expect(res.matched).toBe(true);
    expect(typeof res.matchedStep).toBe('number');
    expect(res.matchedStep).toBe(Math.floor(now / 1000 / 30));
  });
});
