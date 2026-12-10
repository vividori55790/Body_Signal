import { describe, expect, it } from 'vitest';
import { DiagnosticRecord, PainLog } from '../types/health';
import {
  buildDiagnosticSnapshot,
  buildPainLogSnapshot,
  getActiveDiagnostics,
  getActiveLogsSorted,
  getLatestAuditChainTip,
} from './helpers';

const makeLog = (overrides: Partial<PainLog>): PainLog => ({
  id: 'log-1',
  conditionId: 'cond-1',
  date: '2026-12-10T09:00:00.000Z',
  intensity: 5,
  medication: '',
  notes: '',
  painQuality: [],
  radiation: '',
  triggers: [],
  reliefFactors: [],
  redFlags: [],
  ...overrides,
});

describe('Headless domain helpers', () => {
  it('picks the highest chainIndex as audit chain tip even when backdated', () => {
    const olderCreatedButNewerDate = makeLog({
      id: 'log-0',
      date: '2026-12-10T10:00:00.000Z',
      chainIndex: 0,
      signature: 'sig-0',
      signedAt: '2026-12-10T10:00:00.000Z',
    });
    const backdatedLatestTip = makeLog({
      id: 'log-1',
      date: '2026-12-01T08:00:00.000Z',
      chainIndex: 1,
      signature: 'sig-1',
      prevSignature: 'sig-0',
      signedAt: '2026-12-10T11:00:00.000Z',
    });

    expect(getLatestAuditChainTip([olderCreatedButNewerDate, backdatedLatestTip])?.id).toBe('log-1');
  });

  it('filters out soft-deleted records and sorts active logs newest-first by symptom date', () => {
    const logs = [
      makeLog({ id: 'old', date: '2026-12-01T08:00:00.000Z' }),
      makeLog({ id: 'deleted', date: '2026-12-10T12:00:00.000Z', deletedAt: '2026-12-10T13:00:00.000Z' }),
      makeLog({ id: 'new', date: '2026-12-09T08:00:00.000Z' }),
    ];
    expect(getActiveLogsSorted(logs).map((l) => l.id)).toEqual(['new', 'old']);
  });

  it('captures pain log and diagnostic snapshots preserving audit metadata', () => {
    const log = makeLog({
      id: 'log-snap',
      medication: 'Acetaminophen 500mg',
      medicationIds: ['med-1'],
      signature: 'sig-abc',
      chainIndex: 2,
    });
    const snap = buildPainLogSnapshot(log);
    expect(snap.medicationIds).toEqual(['med-1']);
    expect(snap.signature).toBe('sig-abc');
    expect(snap.chainIndex).toBe(2);

    const diag: DiagnosticRecord = {
      id: 'diag-1',
      conditionId: 'cond-1',
      diagnosisDate: '2026-12-10',
      diagnosisName: 'Lumbar strain',
      hospitalName: 'Seoul Clinic',
      department: 'Orthopedics',
      notes: '',
      photoIds: ['photo-1'],
      claimStatus: 'pending',
      claimDeadlineYears: 3,
      createdAt: '2026-12-10T09:00:00.000Z',
      updatedAt: '2026-12-10T09:00:00.000Z',
      signature: 'diag-sig-1',
    };
    const diagSnap = buildDiagnosticSnapshot(diag);
    expect(diagSnap.recordType).toBe('diagnosis');
    expect(diagSnap.signature).toBe('diag-sig-1');
    expect(getActiveDiagnostics([diag, { ...diag, id: 'diag-del', deletedAt: '2026-12-10T10:00:00.000Z' }]).map((d) => d.id)).toEqual(['diag-1']);
  });
});
