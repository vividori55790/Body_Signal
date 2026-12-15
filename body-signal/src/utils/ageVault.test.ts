import { describe, expect, it } from 'vitest';
import { armor, Encrypter } from 'age-encryption';
import {
  buildPlaintextVaultJson,
  decryptVaultFromAge,
  encryptVaultToAge,
  isAgeArmoredText,
  isAgeBinaryHeader,
  isAgeEncryptedBytes,
} from './ageVault';

const SAMPLE_PAYLOAD = JSON.stringify({
  schemaVersion: 3,
  conditions: [{ id: 'c1', label: '요추 염좌', bodyPart: '허리/요통', onsetDate: '2026-12-01', isArchived: false }],
  logs: [{ id: 'l1', conditionId: 'c1', date: '2026-12-10T09:00:00.000Z', intensity: 5, notes: '오전 통증' }],
  diaryEntries: [],
  diagnosticRecords: [],
});

const SAMPLE_MEDIA = {
  'photo-1': 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/',
};

describe('[L3] Standard age-encryption.org/v1 Vault Delegation', () => {
  it('emits spec-compliant age-encryption.org/v1 binary & armored files and round-trips cleanly', async () => {
    const plainBundle = buildPlaintextVaultJson(SAMPLE_PAYLOAD, {
      schemaVersion: 3,
      media: SAMPLE_MEDIA,
    });
    const pass = 'correct-horse-battery-99!';

    // Use workFactor=10 in unit test for speed (production default is 18 matching official `age` CLI)
    const binaryAge = await encryptVaultToAge(plainBundle, pass, { workFactor: 10 });
    expect(isAgeBinaryHeader(binaryAge)).toBe(true);
    expect(isAgeEncryptedBytes(binaryAge)).toBe(true);

    const headerPreview = new TextDecoder().decode(binaryAge.subarray(0, 40));
    expect(headerPreview).toContain('age-encryption.org/v1\n-> scrypt ');

    const decryptedJson = await decryptVaultFromAge(binaryAge, pass);
    const parsed = JSON.parse(decryptedJson);
    expect(parsed.vaultStandard).toBe('age-encryption.org/v1');
    expect(parsed.conditions).toHaveLength(1);
    expect(parsed.logs[0].intensity).toBe(5);
    expect(parsed.encryptedMedia['photo-1']).toBe(SAMPLE_MEDIA['photo-1']);

    // ASCII armor round-trip (PEM-style text format for clipboard/notes)
    const armoredBytes = await encryptVaultToAge(plainBundle, pass, { armored: true, workFactor: 10 });
    const armoredStr = new TextDecoder().decode(armoredBytes);
    expect(isAgeArmoredText(armoredStr)).toBe(true);
    expect(isAgeEncryptedBytes(armoredBytes)).toBe(true);
    const decryptedFromArmor = await decryptVaultFromAge(armoredBytes, pass);
    expect(JSON.parse(decryptedFromArmor).conditions[0].label).toBe('요추 염좌');
  });

  it('fails closed on wrong passphrase and detects 1-byte ciphertext tampering', async () => {
    const plainBundle = buildPlaintextVaultJson(SAMPLE_PAYLOAD);
    const pass = 'Strong-Passphrase-2026!';
    const binaryAge = await encryptVaultToAge(plainBundle, pass, { workFactor: 10 });

    await expect(decryptVaultFromAge(binaryAge, 'Wrong-Passphrase-2026!')).rejects.toThrow();

    // Flip 1 bit in the authenticated STREAM payload
    const tampered = new Uint8Array(binaryAge);
    tampered[tampered.length - 5] ^= 0x01;
    await expect(decryptVaultFromAge(tampered, pass)).rejects.toThrow();
  });

  it('enforces glue-boundary hygiene against prototype pollution and unsafe media URIs inside valid age files', async () => {
    const pass = 'Glue-Boundary-Check-2026!';
    const maliciousJson =
      '{"conditions":[],"logs":[],"__proto__":{"polluted":true},"encryptedMedia":{"bad":"data:text/html;base64,PHNjcmlwdD4="}}';

    // Encrypt externally via raw age Encrypter (simulating a tampered external file)
    const enc = new Encrypter();
    enc.setScryptWorkFactor(10);
    enc.setPassphrase(pass);
    const rawArmored = armor.encode(await enc.encrypt(maliciousJson));

    await expect(decryptVaultFromAge(rawArmored, pass)).rejects.toThrow(/허용되지 않은 첨부 미디어/);

    // Valid media + __proto__ key -> __proto__ must be stripped cleanly
    const protoOnlyJson = '{"conditions":[],"logs":[],"__proto__":{"polluted":true}}';
    const rawProto = await enc.encrypt(protoOnlyJson);
    const cleanText = await decryptVaultFromAge(rawProto, pass);
    expect(cleanText).not.toContain('"__proto__"');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
