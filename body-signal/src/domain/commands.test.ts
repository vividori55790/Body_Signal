import { describe, expect, it } from 'vitest';
import { verifyAuditChain, verifyDiagnosticSignature, verifyRecordSignature } from '../utils/crypto';
import {
  addDiagnosticRecordCommand,
  archiveConditionCommand,
  assignLogsToConditionCommand,
  createEntryCommand,
  deleteDiagnosticRecordCommand,
  deleteLogCommand,
  saveDiaryEntryCommand,
  updateDiagnosticRecordCommand,
  updateLogCommand,
} from './commands';
import { HealthDomainState } from './commandTypes';

function makeDeterministicClock(initialIso = '2026-12-10T09:00:00.000Z') {
  let seq = 1;
  let currentIso = initialIso;
  return {
    now: () => new Date(currentIso),
    uuid: () => `uuid-${seq++}`,
    setIso: (nextIso: string) => {
      currentIso = nextIso;
    },
  };
}

function emptyState(): HealthDomainState {
  return {
    conditions: [],
    logs: [],
    diaryEntries: [],
    diagnosticRecords: [],
    medicationPresets: [],
  };
}

describe('Headless Domain Commands (src/domain/commands.ts)', () => {
  it('rejects invalid intensity and blank new-condition fields with VALIDATION_FAILED', async () => {
    const clock = makeDeterministicClock();

    const blankCond = await createEntryCommand(
      emptyState(),
      {
        isNewCondition: true,
        conditionData: { label: '   ', bodyPart: '' },
        logData: { date: '2026-12-10T09:00:00.000Z', intensity: 5 },
      },
      clock
    );
    expect(blankCond.ok).toBe(false);
    if (!blankCond.ok) expect(blankCond.code).toBe('VALIDATION_FAILED');

    const badIntensity = await createEntryCommand(
      emptyState(),
      {
        isNewCondition: false,
        isUnassigned: true,
        conditionData: {},
        logData: { date: '2026-12-10T09:00:00.000Z', intensity: 11 },
      },
      clock
    );
    expect(badIntensity.ok).toBe(false);
    if (!badIntensity.ok) expect(badIntensity.code).toBe('VALIDATION_FAILED');
  });

  it('creates signed entry, deducts medication stock, emits low-stock warning, and keeps input immutable', async () => {
    const initial: HealthDomainState = {
      ...emptyState(),
      medicationPresets: [
        {
          id: 'med-1',
          name: 'Acetaminophen',
          dosage: '500mg',
          isActive: true,
          remainingCount: 4,
          totalCount: 10,
          lowStockThreshold: 3,
        },
      ],
    };
    const snapshotBefore = JSON.stringify(initial);
    const clock = makeDeterministicClock();

    const res = await createEntryCommand(
      initial,
      {
        isNewCondition: true,
        inputSource: 'manual',
        conditionData: { label: 'Lumbar strain', bodyPart: '허리/요통', onsetDate: '2026-12-01' },
        logData: {
          date: '2026-12-10T08:30:00.000Z',
          intensity: 7,
          medication: 'Acetaminophen 500mg',
          medicationIds: ['med-1'],
          painQuality: ['쑤심'],
        },
      },
      clock
    );

    expect(JSON.stringify(initial)).toBe(snapshotBefore);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.data.createdCondition?.id).toBe('uuid-1');
    expect(res.data.createdLog?.chainIndex).toBe(0);
    expect(res.data.createdLog?.signature).toBeTruthy();
    expect(await verifyRecordSignature(res.data.createdLog!)).toBe(true);
    expect(res.data.deductedMedicationIds).toEqual(['med-1']);
    expect(res.data.nextState.medicationPresets?.[0].remainingCount).toBe(3);
    expect(res.warnings).toContain('LOW_STOCK:med-1');
  });

  it('preserves SHA-256 audit chain across backdate, update, reassignment, and soft-delete, and blocks double-delete', async () => {
    const clock = makeDeterministicClock('2026-12-10T09:00:00.000Z');
    const first = await createEntryCommand(
      emptyState(),
      {
        isNewCondition: false,
        isUnassigned: true,
        conditionData: {},
        logData: { date: '2026-12-10T09:00:00.000Z', intensity: 6 },
      },
      clock
    );
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    // Backdated second entry chains onto first entry
    clock.setIso('2026-12-10T09:05:00.000Z');
    const second = await createEntryCommand(
      first.data.nextState,
      {
        isNewCondition: false,
        isUnassigned: true,
        conditionData: {},
        logData: { date: '2026-12-05T08:00:00.000Z', intensity: 4 },
      },
      clock
    );
    expect(second.ok).toBe(true);
    if (!second.ok) return;

    const firstId = first.data.createdLog!.id;

    // Update first log with post-med evaluation
    clock.setIso('2026-12-10T10:00:00.000Z');
    const updated = await updateLogCommand(
      second.data.nextState,
      { id: firstId, updates: { postMedIntensity: 3 } },
      clock
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.data.log.revisions?.[0].reason).toBe('post_med_eval');

    // Reassign first log to a new condition
    clock.setIso('2026-12-10T10:15:00.000Z');
    const reassigned = await assignLogsToConditionCommand(
      updated.data.nextState,
      {
        logIds: [firstId],
        target: { newCondition: { label: 'Migraine', bodyPart: '머리/두통', onsetDate: '2026-12-01' } },
      },
      clock
    );
    expect(reassigned.ok).toBe(true);
    if (!reassigned.ok) return;

    // Soft-delete first log
    clock.setIso('2026-12-10T10:30:00.000Z');
    const deleted = await deleteLogCommand(
      reassigned.data.nextState,
      { id: firstId },
      clock
    );
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;

    // Full audit chain remains valid after edits + reassignment + soft delete
    const audit = await verifyAuditChain(deleted.data.nextState.logs);
    expect(audit.valid).toBe(true);
    expect(audit.checkedCount).toBe(2);
    expect(audit.brokenIds).toEqual([]);

    // Double delete and editing a deleted log both fail with ALREADY_DELETED
    const doubleDelete = await deleteLogCommand(deleted.data.nextState, { id: firstId }, clock);
    expect(doubleDelete.ok).toBe(false);
    if (!doubleDelete.ok) expect(doubleDelete.code).toBe('ALREADY_DELETED');

    const editDeleted = await updateLogCommand(
      deleted.data.nextState,
      { id: firstId, updates: { intensity: 9 } },
      clock
    );
    expect(editDeleted.ok).toBe(false);
    if (!editDeleted.ok) expect(editDeleted.code).toBe('ALREADY_DELETED');
  });

  it('archives condition with smart multi-condition medication deactivation', () => {
    const state: HealthDomainState = {
      ...emptyState(),
      conditions: [
        { id: 'c-a', label: 'Back', bodyPart: '허리', onsetDate: '2026-11-01', isArchived: false },
        { id: 'c-b', label: 'Knee', bodyPart: '무릎', onsetDate: '2026-11-05', isArchived: false },
      ],
      medicationPresets: [
        { id: 'm-only-a', name: 'Muscle Relaxant', conditionId: 'c-a', conditionIds: ['c-a'], isActive: true },
        { id: 'm-shared', name: 'Ibuprofen', conditionId: 'c-a', conditionIds: ['c-a', 'c-b'], isActive: true },
      ],
    };

    const resA = archiveConditionCommand(
      state,
      { id: 'c-a', isArchived: true, endedAt: '2026-12-10' },
      makeDeterministicClock()
    );
    expect(resA.ok).toBe(true);
    if (!resA.ok) return;
    expect(resA.data.deactivatedMedicationIds).toEqual(['m-only-a']);
    expect(resA.data.nextState.medicationPresets?.find((m) => m.id === 'm-shared')?.isActive).toBe(true);

    // Now archive c-b too: shared med has no remaining active condition -> deactivates
    const resB = archiveConditionCommand(
      resA.data.nextState,
      { id: 'c-b', isArchived: true, endedAt: '2026-12-10' },
      makeDeterministicClock()
    );
    expect(resB.ok).toBe(true);
    if (!resB.ok) return;
    expect(resB.data.deactivatedMedicationIds).toEqual(['m-shared']);
    expect(resB.data.nextState.medicationPresets?.find((m) => m.id === 'm-shared')?.isActive).toBe(false);
  });

  it('handles diagnostic add/update/soft-delete with photo cleanup list and diary save/delete', async () => {
    const clock = makeDeterministicClock();
    const added = await addDiagnosticRecordCommand(
      emptyState(),
      {
        diagnosisDate: '2026-12-10',
        diagnosisName: 'Lumbar Disc Herniation',
        hospitalName: 'Seoul Ortho',
        department: '정형외과',
        notes: 'MRI scheduled',
        photoIds: ['diag_photo_1', 'diag_photo_2'],
        claimStatus: 'pending',
        claimDeadlineYears: 3,
      },
      clock
    );
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(await verifyDiagnosticSignature(added.data.record)).toBe(true);

    const updated = await updateDiagnosticRecordCommand(
      added.data.nextState,
      { id: added.data.record.id, updates: { claimStatus: 'claimed' } },
      makeDeterministicClock('2026-12-10T11:00:00.000Z')
    );
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.data.record.revisions?.length).toBe(1);

    const deleted = await deleteDiagnosticRecordCommand(
      updated.data.nextState,
      { id: added.data.record.id },
      makeDeterministicClock('2026-12-10T12:00:00.000Z')
    );
    expect(deleted.ok).toBe(true);
    if (!deleted.ok) return;
    expect(deleted.data.photoIdsToDelete).toEqual(['diag_photo_1', 'diag_photo_2']);
    expect(deleted.data.record.deletedAt).toBeTruthy();

    // Diary create then blank-delete
    const diaryCreated = saveDiaryEntryCommand(
      deleted.data.nextState,
      { date: '2026-12-10', text: 'Slept well' },
      clock
    );
    expect(diaryCreated.ok).toBe(true);
    if (!diaryCreated.ok) return;
    expect(diaryCreated.data.nextState.diaryEntries).toHaveLength(1);

    const diaryDeleted = saveDiaryEntryCommand(
      diaryCreated.data.nextState,
      { date: '2026-12-10', text: '   ' },
      clock
    );
    expect(diaryDeleted.ok).toBe(true);
    if (!diaryDeleted.ok) return;
    expect(diaryDeleted.data.nextState.diaryEntries).toHaveLength(0);
  });
});
