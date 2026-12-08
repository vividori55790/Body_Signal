import { beforeEach, describe, expect, it } from 'vitest';
import {
  GOLDEN_V2_3_0_MEDIA,
  GOLDEN_V2_3_0_PAYLOAD,
  GOLDEN_V2_3_0_SETTINGS,
} from '../test/fixtures/golden-v2.3.0-backup';
import {
  decryptBackupWithPassphrase,
  encryptBackupWithPassphrase,
  inspectBackupEnvelope,
} from './crypto';
import {
  loadHealthData,
  loadUserSettings,
  recoverAndNormalizeHealthPayload,
  resetAllData,
  saveHealthData,
  saveUserSettings,
} from './storage';

describe('storage & Golden v2.3.0 compatibility', () => {
  beforeEach(async () => {
    await resetAllData();
  });

  it('normalizes the Golden v2.3.0 payload without dropping clinical/medication fields', () => {
    const { payload, recoveredWarnings } = recoverAndNormalizeHealthPayload(GOLDEN_V2_3_0_PAYLOAD);

    expect(recoveredWarnings).toEqual([]);
    expect(payload.conditions).toHaveLength(2);
    expect(payload.conditions[0].consultNotes).toBe('오래 앉아 있을 때 통증 악화');
    expect(payload.conditions[1].trackingMode).toBe('symptom_burden');
    expect(payload.logs[0].medicationIds).toEqual(['med-golden-1']);
    expect(payload.diagnosticRecords?.[0].departmentId).toBe('orthopedics');
    expect(payload.diagnosticRecords?.[0].photoIds).toEqual(['diag_photo_golden_1']);
  });

  it('recovers valid records individually even when another record is malformed', () => {
    const partialCorrupt = {
      schemaVersion: 2,
      conditions: [
        GOLDEN_V2_3_0_PAYLOAD.conditions[0],
        null,
        { id: '', label: '   ' },
      ],
      logs: [
        { ...GOLDEN_V2_3_0_PAYLOAD.logs[0], intensity: 99 },
        'corrupt-log-entry',
      ],
      diaryEntries: GOLDEN_V2_3_0_PAYLOAD.diaryEntries,
      diagnosticRecords: [
        GOLDEN_V2_3_0_PAYLOAD.diagnosticRecords?.[0],
        { id: 'bad-diag', diagnosisName: '' },
      ],
    };

    const { payload, recoveredWarnings } = recoverAndNormalizeHealthPayload(partialCorrupt);

    expect(recoveredWarnings.length).toBeGreaterThan(0);
    expect(payload.conditions.length).toBeGreaterThanOrEqual(1);
    expect(payload.logs).toHaveLength(1);
    expect(payload.logs[0].intensity).toBe(10);
    expect(payload.diagnosticRecords).toHaveLength(1);
  });

  it('persists and decrypts health data and settings in IndexedDB round-trip', async () => {
    await saveUserSettings(GOLDEN_V2_3_0_SETTINGS);
    await saveHealthData(GOLDEN_V2_3_0_PAYLOAD);

    const loadedSettings = await loadUserSettings();
    const { data, isEncrypted } = await loadHealthData();

    expect(isEncrypted).toBe(true);
    expect(loadedSettings.themeAccent).toBe('teal');
    expect(loadedSettings.medicationPresets[0].remainingCount).toBe(14);
    expect(loadedSettings.filterPresets?.[0].name).toBe('Ortho Severe Only');
    expect(data.conditions[0].id).toBe('cond-golden-1');
    expect(data.logs[0].intensity).toBe(6);
  });

  it('round-trips a v2 encrypted backup bundle including chunked encrypted_media', async () => {
    const encrypted = await encryptBackupWithPassphrase(
      JSON.stringify(GOLDEN_V2_3_0_PAYLOAD),
      'golden-pass-2026!',
      {
        format: 'v2',
        schemaVersion: 2,
        settings: GOLDEN_V2_3_0_SETTINGS,
        media: GOLDEN_V2_3_0_MEDIA,
      }
    );

    const inspection = inspectBackupEnvelope(encrypted);
    expect(inspection.isEncrypted).toBe(true);
    expect(inspection.format).toBe('bignal-encrypted-backup-v2');

    const decryptedJson = await decryptBackupWithPassphrase(encrypted, 'golden-pass-2026!');
    const parsed = JSON.parse(decryptedJson);

    expect(parsed.schemaVersion).toBe(2);
    expect(parsed.settings.themeAccent).toBe('teal');
    expect(parsed.encryptedMedia).toEqual(GOLDEN_V2_3_0_MEDIA);

    const { payload } = recoverAndNormalizeHealthPayload(parsed);
    expect(payload.diagnosticRecords?.[0].consultNotes).toBe('2주간 무리한 허리 굴곡 피할 것');
  });
});
