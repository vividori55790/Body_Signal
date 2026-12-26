import { describe, it, expect, beforeEach } from 'vitest';
import { bytesToBase64, computeEndedExternalPickerGraceUntil } from '../fileExport';
import {
  pushModalBackHandler,
  consumeTopModalBackHandler,
  getActiveModalBackHandlerCount,
} from '../modalBackStack';
import {
  saveEncryptedEntryDraft,
  loadEncryptedEntryDraft,
  clearEncryptedEntryDraft,
  EncryptedEntryDraftPayload,
} from '../entryDraftVault';
import { compressAndStripExif } from '../mediaStorage';
import { initSessionCryptoKeyFromPin, clearSessionCryptoKey } from '../crypto';

describe('v3.0.8 F-Droid Review Fixes', () => {
  beforeEach(() => {
    clearSessionCryptoKey();
    clearEncryptedEntryDraft();
  });

  it('bytesToBase64 encodes binary payloads in chunks accurately without stack overflow', () => {
    const sample = new Uint8Array(100_000);
    for (let i = 0; i < sample.length; i += 1) {
      sample[i] = i & 0xff;
    }
    const b64 = bytesToBase64(sample);
    const decoded = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    expect(decoded.length).toBe(sample.length);
    expect(decoded[0]).toBe(0);
    expect(decoded[255]).toBe(255);
    expect(decoded[99_999]).toBe(99_999 & 0xff);
  });

  it('modalBackStack consumes handlers in LIFO order and cleans up cleanly', () => {
    const order: string[] = [];
    const unregA = pushModalBackHandler(() => order.push('A'));
    const unregB = pushModalBackHandler(() => order.push('B'));
    expect(getActiveModalBackHandlerCount()).toBe(2);

    expect(consumeTopModalBackHandler()).toBe(true);
    expect(order).toEqual(['B']);

    unregB();
    expect(consumeTopModalBackHandler()).toBe(true);
    expect(order).toEqual(['B', 'A']);

    unregA();
    expect(consumeTopModalBackHandler()).toBe(false);
    expect(getActiveModalBackHandlerCount()).toBe(0);
  });

  it('entryDraftVault encrypts unsaved form drafts with AES-GCM-256 and never stores plaintext', async () => {
    const saltHex = '07'.repeat(16);
    await initSessionCryptoKeyFromPin('135790', saltHex, 100_000, null, 'none');

    const secretNote = 'Confidential lumbar MRI follow-up draft';
    const draft: EncryptedEntryDraftPayload = {
      savedAt: Date.now(),
      mode: 'unassigned',
      selectedConditionId: '',
      unassignedBodyPart: 'Lower Back',
      newLabel: '',
      newBodyPart: '',
      newOnsetDate: '2026-12-26',
      newDomain: 'physical',
      newTrackingMode: 'pain',
      date: '2026-12-26T16:00',
      intensity: 7,
      medicationTokens: ['Acetaminophen'],
      selectedMedIds: [],
      notes: secretNote,
      symptomCategory: '',
      followUpSymptomCodes: [],
      selectedQualities: [],
      selectedRadiation: '',
      selectedTriggers: [],
      selectedReliefs: [],
      selectedRedFlags: [],
      includeDiagnostic: false,
      diagnosticOnly: false,
      recordType: 'diagnosis',
      diagnosisDate: '2026-12-26',
      diagnosisName: '',
      hospitalName: '',
      department: '',
      amountKrw: '',
      consultNotes: '',
      claimDeadlineYears: 3,
    };

    const saved = await saveEncryptedEntryDraft(draft);
    expect(saved).toBe(true);

    const rawStored = sessionStorage.getItem('bignal_enc_entry_draft_v1') || '';
    expect(rawStored.length).toBeGreaterThan(40);
    expect(rawStored).not.toContain(secretNote);
    expect(rawStored).not.toContain('Lower Back');

    // Locked state (session key purged) must fail-closed and return null
    clearSessionCryptoKey();
    expect(await loadEncryptedEntryDraft()).toBeNull();

    // Re-unlock with same session key restores draft cleanly
    await initSessionCryptoKeyFromPin('135790', saltHex, 100_000, null, 'none');
    const restored = await loadEncryptedEntryDraft();
    expect(restored?.notes).toBe(secretNote);
    expect(restored?.intensity).toBe(7);

    clearEncryptedEntryDraft();
    expect(await loadEncryptedEntryDraft()).toBeNull();
  });

  it('compressAndStripExif emits localized English error messages when locale is en', async () => {
    const svgFile = new File(['<svg></svg>'], 'bad.svg', { type: 'image/svg+xml' });
    await expect(compressAndStripExif(svgFile, 1600, 0.82, 'en')).rejects.toThrow(
      /Unsupported image format|SVG/i
    );

    const hugeBytes = new Uint8Array(20 * 1024 * 1024 + 10);
    const hugeFile = new File([hugeBytes], 'huge.jpg', { type: 'image/jpeg' });
    await expect(compressAndStripExif(hugeFile, 1600, 0.82, 'en')).rejects.toThrow(/20 MB limit/i);
  });

  it('computeEndedExternalPickerGraceUntil preserves short handoff when Android ActivityResult beats visibilitychange', () => {
    const start = 1_700_000_000_000;
    const graceUntil = start + 90_000;
    const nowAfterSave = start + 5_000;

    // 1. ActivityResult returns while still awaiting visibilitychange/onAppForeground:
    //    clamps remaining 85s grace down to a brief 2.5s handoff so onAppForeground stays unlocked.
    const handoff = computeEndedExternalPickerGraceUntil(graceUntil, nowAfterSave, true);
    expect(handoff).toBe(nowAfterSave + 2_500);
    expect(handoff! > nowAfterSave + 200).toBe(true);

    // 2. If user stayed in picker beyond 90s cap, handoff MUST NOT extend the expired deadline.
    const nowAfterTimeout = start + 95_000;
    const expired = computeEndedExternalPickerGraceUntil(graceUntil, nowAfterTimeout, true);
    expect(expired).toBe(graceUntil);
    expect(expired! < nowAfterTimeout).toBe(true);

    // 3. If app never backgrounded (e.g. validation error before picker launch), clear immediately.
    expect(computeEndedExternalPickerGraceUntil(graceUntil, nowAfterSave, false)).toBeNull();

    // 4. Already consumed by onAppForeground -> remains null.
    expect(computeEndedExternalPickerGraceUntil(null, nowAfterSave, true)).toBeNull();
  });
});
