import {
  DiagnosticRecord,
  DiagnosticSnapshot,
  PainLog,
  PainLogSnapshot,
} from '../types/health';

/**
 * Pure, React-independent domain snapshot & audit-chain helpers shared by
 * headless domain commands (`src/domain/commands.ts`) and context adapters.
 */
export function buildPainLogSnapshot(log: PainLog): PainLogSnapshot {
  return {
    conditionId: log.conditionId,
    date: log.date,
    intensity: log.intensity,
    medication: log.medication,
    medicationIds: log.medicationIds,
    medTakenAt: log.medTakenAt,
    notes: log.notes,
    bodyPartOverride: log.bodyPartOverride,
    painQuality: log.painQuality,
    radiation: log.radiation,
    painTiming: log.painTiming,
    triggers: log.triggers,
    reliefFactors: log.reliefFactors,
    redFlags: log.redFlags,
    postMedIntensity: log.postMedIntensity,
    postMedSideEffects: log.postMedSideEffects,
    postMedEvaluatedAt: log.postMedEvaluatedAt,
    deletedAt: log.deletedAt,
    inputSource: log.inputSource,
    chainIndex: log.chainIndex,
    signature: log.signature,
    prevSignature: log.prevSignature,
    signedAt: log.signedAt,
  };
}

export function buildDiagnosticSnapshot(diag: DiagnosticRecord): DiagnosticSnapshot {
  return {
    conditionId: diag.conditionId,
    recordType: diag.recordType || 'diagnosis',
    diagnosisDate: diag.diagnosisDate,
    diagnosisName: diag.diagnosisName,
    hospitalName: diag.hospitalName,
    department: diag.department,
    departmentId: diag.departmentId,
    amountKrw: diag.amountKrw,
    notes: diag.notes,
    consultNotes: diag.consultNotes,
    photoIds: diag.photoIds,
    claimStatus: diag.claimStatus,
    claimDeadlineYears: diag.claimDeadlineYears,
    claimedAt: diag.claimedAt,
    deletedAt: diag.deletedAt,
    inputSource: diag.inputSource,
    signature: diag.signature,
    prevSignature: diag.prevSignature,
    signedAt: diag.signedAt,
  };
}

export function getLatestAuditChainTip(allLogs: PainLog[]): PainLog | undefined {
  const signed = allLogs.filter((l) => Boolean(l.signature));
  if (signed.length === 0) return allLogs[0];
  return [...signed].sort((a, b) => {
    const aHasIdx = typeof a.chainIndex === 'number';
    const bHasIdx = typeof b.chainIndex === 'number';
    if (aHasIdx && bHasIdx && a.chainIndex !== b.chainIndex) {
      return (b.chainIndex as number) - (a.chainIndex as number);
    }
    if (aHasIdx !== bHasIdx) return aHasIdx ? -1 : 1;
    const aOrig = a.revisions?.[0]?.previous?.signedAt || a.signedAt;
    const bOrig = b.revisions?.[0]?.previous?.signedAt || b.signedAt;
    const aTime = aOrig ? new Date(aOrig).getTime() : 0;
    const bTime = bOrig ? new Date(bOrig).getTime() : 0;
    return bTime - aTime;
  })[0];
}

export function getActiveLogsSorted(allLogs: PainLog[]): PainLog[] {
  return allLogs
    .filter((l) => !l.deletedAt)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export function getActiveDiagnostics(allDiagnostics: DiagnosticRecord[]): DiagnosticRecord[] {
  return allDiagnostics.filter((d) => !d.deletedAt);
}
