import { describe, expect, it } from 'vitest';
import {
  joinMedicationTokens,
  resolveDiagnosticsDraft,
  resolveEntryFormDraft,
  splitMedicationString,
} from './draft';

describe('AI-Ready initialDraft contracts (src/types/draft.ts)', () => {
  it('resolves legacy flat navigation state keys cleanly', () => {
    const resolved = resolveEntryFormDraft({
      selectedConditionId: 'cond-1',
      includeDiagnostic: true,
      editLogId: 'log-9',
    });
    expect(resolved.selectedConditionId).toBe('cond-1');
    expect(resolved.includeDiagnostic).toBe(true);
    expect(resolved.editLogId).toBe('log-9');
  });

  it('prefers standardized initialDraft fields while keeping fallbacks', () => {
    const resolved = resolveEntryFormDraft({
      selectedConditionId: 'legacy-cond',
      initialDraft: {
        mode: 'existing',
        selectedConditionId: 'draft-cond',
        inputSource: 'ai_text',
        log: {
          intensity: 7,
          medicationTokens: ['Acetaminophen 500mg', 'Ibuprofen 400mg'],
          symptomCategory: 'skin_lesion',
          followUpSymptomCodes: ['itching'],
        },
        diagnostic: {
          recordType: 'visit',
          diagnosisName: 'Dermatology follow-up',
          consultNotes: 'Ask about topical ointment frequency',
        },
      },
    });

    expect(resolved.selectedConditionId).toBe('draft-cond');
    expect(resolved.inputSource).toBe('ai_text');
    expect(resolved.includeDiagnostic).toBe(true);
    expect(resolved.log?.symptomCategory).toBe('skin_lesion');
    expect(resolved.diagnostic?.consultNotes).toBe('Ask about topical ointment frequency');
  });

  it('resolves DiagnosticsPage initialDraft and legacy conditionId', () => {
    expect(resolveDiagnosticsDraft({ conditionId: 'cond-2' })).toEqual({
      openForm: true,
      conditionId: 'cond-2',
    });

    const structured = resolveDiagnosticsDraft({
      initialDraft: {
        diagnostic: {
          conditionId: 'cond-3',
          recordType: 'exam',
          diagnosisName: 'Blood Panel',
          consultNotes: 'Fasting 8h',
        },
      },
    });
    expect(structured.openForm).toBe(true);
    expect(structured.conditionId).toBe('cond-3');
    expect(structured.diagnostic?.recordType).toBe('exam');
  });

  it('round-trips comma-separated medication strings and deduplicates tokens', () => {
    expect(splitMedicationString('Acetaminophen 500mg, acetaminophen 500mg, Ibuprofen 400mg')).toEqual([
      'Acetaminophen 500mg',
      'Ibuprofen 400mg',
    ]);
    expect(joinMedicationTokens(['NSAID', ' nsaid ', 'GI Protectant'])).toBe('NSAID, GI Protectant');
  });
});
