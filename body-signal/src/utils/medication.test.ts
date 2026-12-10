import { describe, expect, it } from 'vitest';
import { MedicationPreset, MedicationSchema } from '../types/health';
import {
  deactivateConditionMedications,
  getMedicationConditionIds,
  isMedicationLinkedToCondition,
  normalizeMedicationConditionLinks,
  prioritizeConditionMedications,
} from './medication';

describe('Multi-condition medication linking & smart deactivation', () => {
  it('parses both legacy conditionId and multi-condition conditionIds cleanly', () => {
    const legacy = MedicationSchema.parse({
      id: 'm-legacy',
      name: 'Acetaminophen',
      dosage: '500mg',
      conditionId: 'cond-a',
    });
    expect(getMedicationConditionIds(legacy)).toEqual(['cond-a']);

    const multi = MedicationSchema.parse({
      id: 'm-multi',
      name: 'Ibuprofen',
      dosage: '400mg',
      conditionIds: ['cond-a', 'cond-b', 'cond-a', 'unassigned', '  '],
    });
    expect(getMedicationConditionIds(multi)).toEqual(['cond-a', 'cond-b']);
    expect(isMedicationLinkedToCondition(multi, 'cond-b')).toBe(true);
    expect(isMedicationLinkedToCondition(multi, 'cond-c')).toBe(false);
    expect(isMedicationLinkedToCondition(multi, 'unassigned')).toBe(false);
  });

  it('synchronizes conditionId and conditionIds via normalizeMedicationConditionLinks', () => {
    const synced = normalizeMedicationConditionLinks({
      id: 'm-1',
      name: 'NSAID',
      conditionIds: ['cond-knee', 'cond-back'],
      isActive: true,
    });
    expect(synced.conditionId).toBe('cond-knee');
    expect(synced.conditionIds).toEqual(['cond-knee', 'cond-back']);

    const fromLegacy = normalizeMedicationConditionLinks({
      id: 'm-2',
      name: 'Muscle Relaxant',
      conditionId: 'cond-neck',
      isActive: true,
    });
    expect(fromLegacy.conditionId).toBe('cond-neck');
    expect(fromLegacy.conditionIds).toEqual(['cond-neck']);
  });

  it('prioritizes medications linked via conditionIds ahead of global and unrelated presets', () => {
    const presets: MedicationPreset[] = [
      { id: 'global', name: 'Acetaminophen', isActive: true },
      { id: 'other', name: 'Other Med', conditionId: 'cond-c', isActive: true },
      { id: 'shared', name: 'Ibuprofen', conditionIds: ['cond-a', 'cond-b'], isActive: true },
    ];
    const rankedForB = prioritizeConditionMedications(presets, 'cond-b');
    expect(rankedForB.map((m) => m.id)).toEqual(['shared', 'global', 'other']);
  });

  it('keeps shared medication active when another linked condition is still active, and deactivates when none remain active', () => {
    const presets: MedicationPreset[] = [
      { id: 'global', name: 'Global Med', isActive: true },
      { id: 'only-a', name: 'Only A', conditionId: 'cond-a', isActive: true },
      { id: 'shared-ab', name: 'Shared AB', conditionIds: ['cond-a', 'cond-b'], isActive: true },
    ];

    // Archiving cond-a while cond-b is still active
    const whileBActive = deactivateConditionMedications(presets, 'cond-a', '2026-12-10', ['cond-b']);
    expect(whileBActive.find((m) => m.id === 'global')?.isActive).toBe(true);
    expect(whileBActive.find((m) => m.id === 'only-a')?.isActive).toBe(false);
    expect(whileBActive.find((m) => m.id === 'only-a')?.endedAt).toBe('2026-12-10');
    expect(whileBActive.find((m) => m.id === 'shared-ab')?.isActive).toBe(true);
    expect(whileBActive.find((m) => m.id === 'shared-ab')?.endedAt).toBeUndefined();

    // Archiving cond-a when cond-b is ALREADY archived (no other active conditions)
    const whenNoneActive = deactivateConditionMedications(presets, 'cond-a', '2026-12-10', []);
    expect(whenNoneActive.find((m) => m.id === 'shared-ab')?.isActive).toBe(false);
    expect(whenNoneActive.find((m) => m.id === 'shared-ab')?.endedAt).toBe('2026-12-10');
  });
});
