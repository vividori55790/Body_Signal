import {
  Condition,
  DiagnosticRecord,
  DiagnosticRevision,
  DiaryEntry,
  PainLog,
  PainLogRevision,
  UNASSIGNED_CONDITION_ID,
} from '../types/health';
import { resolveDiagnosticDepartmentId } from '../utils/clinicalDepartments';
import { resolveBodyPartIds, resolvePqrstCodes } from '../utils/clinicalTaxonomy';
import {
  computeDiagnosticSignature,
  computeRecordSignature,
  getGenesisSignature,
} from '../utils/crypto';
import { normalizeIsoTimestamp, normalizeLocalYmd, toLocalYmd } from '../utils/dateUtils';
import {
  deactivateConditionMedications,
  deductMedicationStock,
  isMedicationLowStock,
  migrateConditionMedicationLinks,
} from '../utils/medication';
import {
  AddDiagnosticCommandData,
  AddDiagnosticCommandInput,
  ArchiveConditionCommandInput,
  AssignLogsCommandData,
  AssignLogsCommandInput,
  CommandClock,
  CommandResult,
  DeleteDiagnosticCommandData,
  DeleteDiagnosticCommandInput,
  DeleteLogCommandData,
  DeleteLogCommandInput,
  HealthDomainState,
  MergeConditionCommandData,
  MergeConditionCommandInput,
  SaveDiaryEntryCommandData,
  SaveDiaryEntryCommandInput,
  SaveEntryCommandData,
  SaveEntryCommandInput,
  UpdateConditionCommandData,
  UpdateConditionCommandInput,
  UpdateDiagnosticCommandData,
  UpdateDiagnosticCommandInput,
  UpdateLogCommandData,
  UpdateLogCommandInput,
  errCommand,
  okCommand,
} from './commandTypes';
import {
  buildDiagnosticSnapshot,
  buildPainLogSnapshot,
  getLatestAuditChainTip,
} from './helpers';

function getClockNow(clock?: CommandClock): Date {
  return clock?.now ? clock.now() : new Date();
}

function getClockUuid(clock?: CommandClock): string {
  return clock?.uuid ? clock.uuid() : crypto.randomUUID();
}

function isValidIntensity(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 10;
}

/**
 * Pure headless command: creates a condition (optional), signed PainLog (optional),
 * signed DiagnosticRecord (optional), and computes medication stock deductions.
 */
export async function createEntryCommand(
  state: HealthDomainState,
  input: SaveEntryCommandInput,
  clock?: CommandClock
): Promise<CommandResult<SaveEntryCommandData>> {
  const now = getClockNow(clock);
  const nowIso = now.toISOString();

  let conditionId = input.isUnassigned ? UNASSIGNED_CONDITION_ID : input.conditionData.id?.trim();
  let nextConditions = state.conditions;
  let createdCondition: Condition | undefined;

  if (input.isNewCondition && !input.isUnassigned) {
    const label = input.conditionData.label?.trim();
    const bodyPartText = input.conditionData.bodyPart?.trim();
    if (!label || !bodyPartText) {
      return errCommand(
        'VALIDATION_FAILED',
        'Condition label and bodyPart are required when creating a new condition.'
      );
    }
    conditionId = getClockUuid(clock);
    createdCondition = {
      id: conditionId,
      label,
      bodyPart: bodyPartText,
      bodyPartIds: resolveBodyPartIds(bodyPartText),
      onsetDate: normalizeLocalYmd(input.conditionData.onsetDate, now),
      isArchived: false,
      domain: input.conditionData.domain ?? 'physical',
      trackingMode: input.conditionData.trackingMode ?? 'pain',
    };
    nextConditions = [...state.conditions, createdCondition];
  }

  if (!conditionId) {
    return errCommand('VALIDATION_FAILED', 'A valid conditionId is required to save an entry.');
  }

  if (!input.skipPainLog) {
    const intensity = Number(input.logData.intensity);
    if (!isValidIntensity(intensity)) {
      return errCommand(
        'VALIDATION_FAILED',
        'Pain intensity must be an integer between 1 and 10.'
      );
    }
  }

  if (
    input.diagnosticData?.amountKrw !== undefined &&
    (!Number.isFinite(input.diagnosticData.amountKrw) || input.diagnosticData.amountKrw < 0)
  ) {
    return errCommand(
      'VALIDATION_FAILED',
      'Diagnostic amountKrw must be a non-negative finite number.'
    );
  }

  const affectedIds: string[] = [];
  const warnings: string[] = [];
  if (createdCondition) {
    affectedIds.push(createdCondition.id);
  }

  let nextLogs = state.logs;
  let createdLog: PainLog | undefined;
  let nextMedicationPresets = state.medicationPresets;
  const deductedMedicationIds: string[] = [];

  if (!input.skipPainLog) {
    const tip = getLatestAuditChainTip(state.logs);
    const prevSignature = tip ? getGenesisSignature(tip) : '';
    const chainIndex =
      typeof tip?.chainIndex === 'number' ? tip.chainIndex + 1 : state.logs.length;
    const painQualities = input.logData.painQuality || [];
    const radiationText = input.logData.radiation?.trim() || '';
    const triggers = input.logData.triggers || [];
    const reliefFactors = input.logData.reliefFactors || [];
    const redFlags = input.logData.redFlags || [];
    const medIds = input.logData.medicationIds || [];

    const newLog: PainLog = {
      id: getClockUuid(clock),
      conditionId,
      date: normalizeIsoTimestamp(input.logData.date, nowIso),
      intensity: Number(input.logData.intensity),
      medication: input.logData.medication?.trim() || '',
      medicationIds: medIds,
      medTakenAt: input.logData.medTakenAt,
      notes: input.logData.notes?.trim() || '',
      bodyPartOverride: input.logData.bodyPartOverride,
      bodyPartOverrideIds: resolveBodyPartIds(input.logData.bodyPartOverride),
      painQuality: painQualities,
      painQualityCodes: resolvePqrstCodes('quality', painQualities),
      radiation: radiationText,
      radiationCodes: radiationText ? resolvePqrstCodes('radiation', [radiationText]) : [],
      painTiming: input.logData.painTiming,
      triggers,
      triggerCodes: resolvePqrstCodes('triggers', triggers),
      reliefFactors,
      reliefFactorCodes: resolvePqrstCodes('reliefFactors', reliefFactors),
      redFlags,
      redFlagCodes: resolvePqrstCodes('redFlags', redFlags),
      symptomCategory: input.logData.symptomCategory,
      severityScore: input.logData.severityScore,
      followUpSymptomCodes: input.logData.followUpSymptomCodes || [],
      postMedIntensity: input.logData.postMedIntensity,
      prevSignature,
      signedAt: nowIso,
      chainIndex,
      inputSource: input.inputSource,
    };
    newLog.signature = await computeRecordSignature(newLog, prevSignature);
    createdLog = newLog;
    nextLogs = [newLog, ...state.logs];
    affectedIds.push(newLog.id);

    if (state.medicationPresets && medIds.length > 0) {
      const medIdSet = new Set(medIds);
      nextMedicationPresets = state.medicationPresets.map((preset) => {
        if (!medIdSet.has(preset.id)) return preset;
        const updated = deductMedicationStock(preset, 1);
        if (updated !== preset) {
          deductedMedicationIds.push(preset.id);
          if (isMedicationLowStock(updated)) {
            warnings.push(`LOW_STOCK:${updated.id}`);
          }
        }
        return updated;
      });
    }
  }

  let nextDiagnostics = state.diagnosticRecords;
  let createdDiagnostic: DiagnosticRecord | undefined;
  const diagName = input.diagnosticData?.diagnosisName?.trim();
  if (diagName) {
    const prevDiagSig = state.diagnosticRecords.find((d) => Boolean(d.signature))?.signature || '';
    const diagDeptText = input.diagnosticData?.department?.trim() || '';
    const linkedCondition = nextConditions.find((c) => c.id === conditionId);
    const newDiag: DiagnosticRecord = {
      id: getClockUuid(clock),
      conditionId: input.isUnassigned ? undefined : conditionId,
      recordType: input.diagnosticData?.recordType ?? 'diagnosis',
      diagnosisDate: normalizeLocalYmd(input.diagnosticData?.diagnosisDate, now),
      diagnosisName: diagName,
      hospitalName: input.diagnosticData?.hospitalName?.trim() || '',
      department: diagDeptText,
      departmentId: resolveDiagnosticDepartmentId(diagDeptText, linkedCondition?.bodyPartIds),
      amountKrw: input.diagnosticData?.amountKrw,
      notes: input.diagnosticData?.notes?.trim() || '',
      consultNotes: input.diagnosticData?.consultNotes?.trim() || undefined,
      photoIds: input.diagnosticData?.photoIds || [],
      claimStatus: 'pending',
      claimDeadlineYears: input.diagnosticData?.claimDeadlineYears || 3,
      createdAt: nowIso,
      updatedAt: nowIso,
      prevSignature: prevDiagSig,
      signedAt: nowIso,
      inputSource: input.inputSource,
    };
    newDiag.signature = await computeDiagnosticSignature(newDiag, prevDiagSig);
    createdDiagnostic = newDiag;
    nextDiagnostics = [newDiag, ...state.diagnosticRecords];
    affectedIds.push(newDiag.id);
  }

  const nextState: HealthDomainState = {
    conditions: nextConditions,
    logs: nextLogs,
    diaryEntries: state.diaryEntries,
    diagnosticRecords: nextDiagnostics,
    ...(nextMedicationPresets !== undefined ? { medicationPresets: nextMedicationPresets } : {}),
  };

  return okCommand(
    {
      nextState,
      conditionId,
      createdCondition,
      createdLog,
      createdDiagnostic,
      deductedMedicationIds,
    },
    { affectedIds, warnings }
  );
}

/**
 * Pure headless command: reassigns non-deleted logs to an existing or newly created condition,
 * recording an append-only `reassign_condition` revision and updating each log signature.
 */
export async function assignLogsToConditionCommand(
  state: HealthDomainState,
  input: AssignLogsCommandInput,
  clock?: CommandClock
): Promise<CommandResult<AssignLogsCommandData>> {
  if (!input.logIds.length) {
    return errCommand('VALIDATION_FAILED', 'At least one logId is required to reassign logs.');
  }

  const now = getClockNow(clock);
  const nowIso = now.toISOString();
  let targetConditionId = input.target.existingConditionId?.trim();
  let nextConditions = state.conditions;
  let createdCondition: Condition | undefined;

  if (!targetConditionId && input.target.newCondition) {
    const label = input.target.newCondition.label.trim();
    const bodyPart = input.target.newCondition.bodyPart.trim();
    if (!label || !bodyPart) {
      return errCommand(
        'VALIDATION_FAILED',
        'Condition label and bodyPart are required to create a target condition.'
      );
    }
    targetConditionId = getClockUuid(clock);
    createdCondition = {
      id: targetConditionId,
      label,
      bodyPart,
      bodyPartIds: resolveBodyPartIds(bodyPart),
      onsetDate: normalizeLocalYmd(input.target.newCondition.onsetDate, now),
      isArchived: false,
    };
    nextConditions = [...state.conditions, createdCondition];
  }

  if (!targetConditionId) {
    return errCommand('VALIDATION_FAILED', 'Target conditionId or newCondition is required.');
  }

  const idSet = new Set(input.logIds);
  const reassignedLogIds: string[] = [];

  const nextLogs = await Promise.all(
    state.logs.map(async (log) => {
      if (!idSet.has(log.id) || log.deletedAt) return log;
      reassignedLogIds.push(log.id);
      const revision: PainLogRevision = {
        editedAt: nowIso,
        reason: 'reassign_condition',
        previous: buildPainLogSnapshot(log),
      };
      const updated: PainLog = {
        ...log,
        conditionId: targetConditionId!,
        signedAt: nowIso,
        revisions: [...(log.revisions || []), revision],
      };
      updated.signature = await computeRecordSignature(updated, updated.prevSignature || '');
      return updated;
    })
  );

  if (reassignedLogIds.length === 0) {
    return errCommand('NOT_FOUND', 'No active matching logs were found to reassign.');
  }

  const nextState: HealthDomainState = {
    ...state,
    conditions: nextConditions,
    logs: nextLogs,
  };

  return okCommand(
    {
      nextState,
      targetConditionId,
      createdCondition,
      reassignedLogIds,
    },
    {
      affectedIds: [
        ...(createdCondition ? [createdCondition.id] : []),
        ...reassignedLogIds,
      ],
    }
  );
}

/**
 * Pure headless command: updates a condition and, when archived, smartly deactivates
 * linked medications only if no other active condition shares them.
 */
export function updateConditionCommand(
  state: HealthDomainState,
  input: UpdateConditionCommandInput,
  clock?: CommandClock
): CommandResult<UpdateConditionCommandData> {
  const existing = state.conditions.find((c) => c.id === input.id);
  if (!existing) {
    return errCommand('NOT_FOUND', `Condition "${input.id}" was not found.`);
  }

  const now = getClockNow(clock);
  const resolvedUpdates: Partial<Condition> = { ...input.updates };

  if (input.updates.bodyPart !== undefined && input.updates.bodyPartIds === undefined) {
    resolvedUpdates.bodyPartIds = resolveBodyPartIds(input.updates.bodyPart);
  }
  if (input.updates.isArchived !== undefined && input.updates.resolvedAt === undefined) {
    resolvedUpdates.resolvedAt = input.updates.isArchived ? toLocalYmd(now) : undefined;
  }

  const updatedCondition: Condition = { ...existing, ...resolvedUpdates };
  const nextConditions = state.conditions.map((c) => (c.id === input.id ? updatedCondition : c));

  let nextMedicationPresets = state.medicationPresets;
  const deactivatedMedicationIds: string[] = [];

  if (updatedCondition.isArchived && state.medicationPresets) {
    const otherActiveIds = nextConditions
      .filter((c) => !c.isArchived && c.id !== updatedCondition.id)
      .map((c) => c.id);
    const closeDate = updatedCondition.resolvedAt || toLocalYmd(now);
    const evaluated = deactivateConditionMedications(
      state.medicationPresets,
      updatedCondition.id,
      closeDate,
      otherActiveIds
    );
    evaluated.forEach((med, idx) => {
      const prev = state.medicationPresets![idx];
      if (prev.isActive !== false && med.isActive === false) {
        deactivatedMedicationIds.push(med.id);
      }
    });
    nextMedicationPresets = evaluated;
  }

  const nextState: HealthDomainState = {
    ...state,
    conditions: nextConditions,
    ...(nextMedicationPresets !== undefined ? { medicationPresets: nextMedicationPresets } : {}),
  };

  return okCommand(
    {
      nextState,
      condition: updatedCondition,
      deactivatedMedicationIds,
    },
    { affectedIds: [updatedCondition.id, ...deactivatedMedicationIds] }
  );
}

export function archiveConditionCommand(
  state: HealthDomainState,
  input: ArchiveConditionCommandInput,
  clock?: CommandClock
): CommandResult<UpdateConditionCommandData> {
  const now = getClockNow(clock);
  return updateConditionCommand(
    state,
    {
      id: input.id,
      updates: {
        isArchived: input.isArchived,
        resolvedAt: input.isArchived ? input.endedAt || toLocalYmd(now) : undefined,
      },
    },
    clock
  );
}

/**
 * Pure headless command: merges a source condition into a target condition,
 * migrating active PainLogs, DiagnosticRecords, DiaryEntries, and optional MedicationPresets
 * while preserving append-only revisions, SHA-256 signatures, and `mergedIntoConditionId`.
 */
export async function mergeConditionCommand(
  state: HealthDomainState,
  input: MergeConditionCommandInput,
  clock?: CommandClock
): Promise<CommandResult<MergeConditionCommandData>> {
  const srcId = input.sourceConditionId.trim();
  const dstId = input.targetConditionId.trim();
  if (!srcId || !dstId || srcId === dstId) {
    return errCommand(
      'VALIDATION_FAILED',
      'Distinct sourceConditionId and targetConditionId are required to merge conditions.'
    );
  }

  const source = state.conditions.find((c) => c.id === srcId);
  const target = state.conditions.find((c) => c.id === dstId);
  if (!source || !target) {
    return errCommand('NOT_FOUND', 'Source or target condition was not found.');
  }
  if (target.mergedIntoConditionId) {
    return errCommand(
      'INVALID_STATE',
      'Cannot merge into a condition that has already been merged into another condition.'
    );
  }

  const now = getClockNow(clock);
  const nowIso = now.toISOString();
  const resolvedDate = source.resolvedAt || toLocalYmd(now);

  let movedLogCount = 0;
  const affectedIds: string[] = [srcId, dstId];

  const nextLogs = await Promise.all(
    state.logs.map(async (log) => {
      if (log.conditionId !== srcId || log.deletedAt) return log;
      movedLogCount += 1;
      affectedIds.push(log.id);
      const revision: PainLogRevision = {
        editedAt: nowIso,
        reason: 'reassign_condition',
        previous: buildPainLogSnapshot(log),
      };
      const updated: PainLog = {
        ...log,
        conditionId: dstId,
        signedAt: nowIso,
        revisions: [...(log.revisions || []), revision],
      };
      updated.signature = await computeRecordSignature(updated, updated.prevSignature || '');
      return updated;
    })
  );

  let movedDiagnosticCount = 0;
  const nextDiagnostics = await Promise.all(
    state.diagnosticRecords.map(async (diag) => {
      if (diag.conditionId !== srcId || diag.deletedAt) return diag;
      movedDiagnosticCount += 1;
      affectedIds.push(diag.id);
      const revision: DiagnosticRevision = {
        editedAt: nowIso,
        reason: 'reassign_condition',
        previous: buildDiagnosticSnapshot(diag),
      };
      const updated: DiagnosticRecord = {
        ...diag,
        conditionId: dstId,
        updatedAt: nowIso,
        signedAt: nowIso,
        prevSignature: diag.prevSignature || '',
        revisions: [...(diag.revisions || []), revision],
      };
      updated.signature = await computeDiagnosticSignature(updated, updated.prevSignature || '');
      return updated;
    })
  );

  let movedDiaryCount = 0;
  const nextDiary = state.diaryEntries.map((entry) => {
    const hasPrimary = entry.conditionId === srcId;
    const hasList = Boolean(entry.conditionIds?.includes(srcId));
    if (!hasPrimary && !hasList) return entry;
    movedDiaryCount += 1;
    const nextIds = entry.conditionIds
      ? Array.from(new Set(entry.conditionIds.map((cid) => (cid === srcId ? dstId : cid))))
      : undefined;
    return {
      ...entry,
      ...(hasPrimary ? { conditionId: dstId } : {}),
      ...(nextIds ? { conditionIds: nextIds } : {}),
      updatedAt: nowIso,
    };
  });

  const mergedSource: Condition = {
    ...source,
    isArchived: true,
    resolvedAt: resolvedDate,
    mergedIntoConditionId: dstId,
  };
  const nextConditions = state.conditions.map((c) => (c.id === srcId ? mergedSource : c));

  let nextMedicationPresets = state.medicationPresets;
  let migratedMedicationCount = 0;
  if (state.medicationPresets) {
    const migrated = migrateConditionMedicationLinks(state.medicationPresets, srcId, dstId);
    migrated.forEach((m, idx) => {
      if (m !== state.medicationPresets![idx]) {
        migratedMedicationCount += 1;
        affectedIds.push(m.id);
      }
    });
    nextMedicationPresets = migrated;
  }

  const nextState: HealthDomainState = {
    conditions: nextConditions,
    logs: nextLogs,
    diaryEntries: nextDiary,
    diagnosticRecords: nextDiagnostics,
    ...(nextMedicationPresets !== undefined ? { medicationPresets: nextMedicationPresets } : {}),
  };

  return okCommand(
    {
      nextState,
      sourceCondition: mergedSource,
      targetCondition: target,
      movedLogCount,
      movedDiagnosticCount,
      movedDiaryCount,
      migratedMedicationCount,
    },
    { affectedIds }
  );
}

/**
 * Pure headless command: updates a non-deleted PainLog while preserving append-only
 * revision history, canonical PQRST/body-part codes, and SHA-256 signature linkage.
 */
export async function updateLogCommand(
  state: HealthDomainState,
  input: UpdateLogCommandInput,
  clock?: CommandClock
): Promise<CommandResult<UpdateLogCommandData>> {
  const target = state.logs.find((l) => l.id === input.id);
  if (!target) {
    return errCommand('NOT_FOUND', `PainLog "${input.id}" was not found.`);
  }
  if (target.deletedAt) {
    return errCommand('ALREADY_DELETED', `PainLog "${input.id}" is already soft-deleted.`);
  }

  if (input.updates.intensity !== undefined && !isValidIntensity(Number(input.updates.intensity))) {
    return errCommand('VALIDATION_FAILED', 'Pain intensity must be an integer between 1 and 10.');
  }
  if (
    input.updates.postMedIntensity !== undefined &&
    (!Number.isInteger(input.updates.postMedIntensity) ||
      input.updates.postMedIntensity < 0 ||
      input.updates.postMedIntensity > 10)
  ) {
    return errCommand(
      'VALIDATION_FAILED',
      'postMedIntensity must be an integer between 0 and 10.'
    );
  }

  const nowIso = getClockNow(clock).toISOString();
  const baseReason = input.reason ?? 'edit';
  const resolvedReason =
    input.updates.postMedIntensity !== undefined && baseReason === 'edit'
      ? 'post_med_eval'
      : baseReason;

  const revision: PainLogRevision = {
    editedAt: nowIso,
    reason: resolvedReason,
    previous: buildPainLogSnapshot(target),
  };

  const nextPainQuality = input.updates.painQuality ?? target.painQuality;
  const nextRadiation =
    input.updates.radiation !== undefined ? input.updates.radiation : target.radiation;
  const nextTriggers = input.updates.triggers ?? target.triggers;
  const nextReliefFactors = input.updates.reliefFactors ?? target.reliefFactors;
  const nextRedFlags = input.updates.redFlags ?? target.redFlags;
  const nextBodyPartOverride =
    input.updates.bodyPartOverride !== undefined
      ? input.updates.bodyPartOverride
      : target.bodyPartOverride;

  const updatedLog: PainLog = {
    ...target,
    ...input.updates,
    bodyPartOverrideIds:
      input.updates.bodyPartOverride !== undefined && input.updates.bodyPartOverrideIds === undefined
        ? resolveBodyPartIds(nextBodyPartOverride)
        : input.updates.bodyPartOverrideIds ?? target.bodyPartOverrideIds,
    painQualityCodes:
      input.updates.painQuality !== undefined && input.updates.painQualityCodes === undefined
        ? resolvePqrstCodes('quality', nextPainQuality || [])
        : input.updates.painQualityCodes ?? target.painQualityCodes,
    radiationCodes:
      input.updates.radiation !== undefined && input.updates.radiationCodes === undefined
        ? nextRadiation?.trim()
          ? resolvePqrstCodes('radiation', [nextRadiation.trim()])
          : []
        : input.updates.radiationCodes ?? target.radiationCodes,
    triggerCodes:
      input.updates.triggers !== undefined && input.updates.triggerCodes === undefined
        ? resolvePqrstCodes('triggers', nextTriggers || [])
        : input.updates.triggerCodes ?? target.triggerCodes,
    reliefFactorCodes:
      input.updates.reliefFactors !== undefined && input.updates.reliefFactorCodes === undefined
        ? resolvePqrstCodes('reliefFactors', nextReliefFactors || [])
        : input.updates.reliefFactorCodes ?? target.reliefFactorCodes,
    redFlagCodes:
      input.updates.redFlags !== undefined && input.updates.redFlagCodes === undefined
        ? resolvePqrstCodes('redFlags', nextRedFlags || [])
        : input.updates.redFlagCodes ?? target.redFlagCodes,
    prevSignature: target.prevSignature || '',
    chainIndex: target.chainIndex,
    signedAt: nowIso,
    revisions: [...(target.revisions || []), revision],
  };
  updatedLog.signature = await computeRecordSignature(updatedLog, updatedLog.prevSignature || '');

  const nextLogs = state.logs.map((l) => (l.id === input.id ? updatedLog : l));
  return okCommand(
    {
      nextState: { ...state, logs: nextLogs },
      log: updatedLog,
    },
    { affectedIds: [updatedLog.id] }
  );
}

/**
 * Pure headless command: soft-deletes a PainLog without breaking downstream SHA-256 audit links.
 */
export async function deleteLogCommand(
  state: HealthDomainState,
  input: DeleteLogCommandInput,
  clock?: CommandClock
): Promise<CommandResult<DeleteLogCommandData>> {
  const target = state.logs.find((l) => l.id === input.id);
  if (!target) {
    return errCommand('NOT_FOUND', `PainLog "${input.id}" was not found.`);
  }
  if (target.deletedAt) {
    return errCommand('ALREADY_DELETED', `PainLog "${input.id}" is already soft-deleted.`);
  }

  const nowIso = getClockNow(clock).toISOString();
  const revision: PainLogRevision = {
    editedAt: nowIso,
    reason: 'soft_delete',
    previous: buildPainLogSnapshot(target),
  };
  const softDeleted: PainLog = {
    ...target,
    deletedAt: nowIso,
    signedAt: nowIso,
    revisions: [...(target.revisions || []), revision],
  };
  softDeleted.signature = await computeRecordSignature(
    softDeleted,
    softDeleted.prevSignature || ''
  );

  const nextLogs = state.logs.map((l) => (l.id === input.id ? softDeleted : l));
  return okCommand(
    {
      nextState: { ...state, logs: nextLogs },
      log: softDeleted,
    },
    { affectedIds: [softDeleted.id] }
  );
}

/**
 * Pure headless command: creates, updates, or deletes (when blank) a daily diary entry.
 */
export function saveDiaryEntryCommand(
  state: HealthDomainState,
  input: SaveDiaryEntryCommandInput,
  clock?: CommandClock
): CommandResult<SaveDiaryEntryCommandData> {
  const now = getClockNow(clock);
  const dateKey = toLocalYmd(input.date);
  const existingIndex = state.diaryEntries.findIndex((e) => e.date === dateKey);
  const nextEntries = [...state.diaryEntries];
  let resultEntry: DiaryEntry | null = null;

  if (existingIndex >= 0) {
    if (!input.text.trim()) {
      nextEntries.splice(existingIndex, 1);
    } else {
      resultEntry = {
        ...nextEntries[existingIndex],
        date: dateKey,
        text: input.text,
        updatedAt: now.toISOString(),
      };
      nextEntries[existingIndex] = resultEntry;
    }
  } else if (input.text.trim()) {
    resultEntry = {
      date: dateKey,
      text: input.text,
      updatedAt: now.toISOString(),
    };
    nextEntries.push(resultEntry);
  }

  return okCommand(
    {
      nextState: { ...state, diaryEntries: nextEntries },
      entry: resultEntry,
    },
    { affectedIds: [dateKey] }
  );
}

/**
 * Pure headless command: creates and signs a new DiagnosticRecord.
 */
export async function addDiagnosticRecordCommand(
  state: HealthDomainState,
  input: AddDiagnosticCommandInput,
  clock?: CommandClock
): Promise<CommandResult<AddDiagnosticCommandData>> {
  const cleanName = (input.diagnosisName || '').trim();
  if (!cleanName) {
    return errCommand('VALIDATION_FAILED', 'diagnosisName is required.');
  }

  const now = getClockNow(clock);
  const nowIso = now.toISOString();
  const prevDiagSig = state.diagnosticRecords.find((d) => Boolean(d.signature))?.signature || '';
  const linkedCond = state.conditions.find((c) => c.id === input.conditionId);

  const created: DiagnosticRecord = {
    ...input,
    diagnosisName: cleanName,
    departmentId:
      input.departmentId || resolveDiagnosticDepartmentId(input.department, linkedCond?.bodyPartIds),
    diagnosisDate: normalizeLocalYmd(input.diagnosisDate, now),
    id: getClockUuid(clock),
    createdAt: nowIso,
    updatedAt: nowIso,
    prevSignature: prevDiagSig,
    signedAt: nowIso,
  };
  created.signature = await computeDiagnosticSignature(created, prevDiagSig);

  return okCommand(
    {
      nextState: {
        ...state,
        diagnosticRecords: [created, ...state.diagnosticRecords],
      },
      record: created,
    },
    { affectedIds: [created.id] }
  );
}

/**
 * Pure headless command: updates an active DiagnosticRecord with append-only revision snapshot.
 */
export async function updateDiagnosticRecordCommand(
  state: HealthDomainState,
  input: UpdateDiagnosticCommandInput,
  clock?: CommandClock
): Promise<CommandResult<UpdateDiagnosticCommandData>> {
  const target = state.diagnosticRecords.find((d) => d.id === input.id);
  if (!target) {
    return errCommand('NOT_FOUND', `DiagnosticRecord "${input.id}" was not found.`);
  }
  if (target.deletedAt) {
    return errCommand('ALREADY_DELETED', `DiagnosticRecord "${input.id}" is already soft-deleted.`);
  }

  const now = getClockNow(clock);
  const nowIso = now.toISOString();
  const revision: DiagnosticRevision = {
    editedAt: nowIso,
    reason: 'edit',
    previous: buildDiagnosticSnapshot(target),
  };

  const updated: DiagnosticRecord = {
    ...target,
    ...input.updates,
    diagnosisDate: normalizeLocalYmd(input.updates.diagnosisDate ?? target.diagnosisDate, now),
    updatedAt: nowIso,
    signedAt: nowIso,
    prevSignature: target.prevSignature || '',
    revisions: [...(target.revisions || []), revision],
  };
  updated.signature = await computeDiagnosticSignature(updated, updated.prevSignature || '');

  const nextDiagnostics = state.diagnosticRecords.map((d) => (d.id === input.id ? updated : d));
  return okCommand(
    {
      nextState: { ...state, diagnosticRecords: nextDiagnostics },
      record: updated,
    },
    { affectedIds: [updated.id] }
  );
}

/**
 * Pure headless command: soft-deletes an active DiagnosticRecord and returns orphaned photoIds
 * for the persistence adapter to purge after encrypted state commit succeeds.
 */
export async function deleteDiagnosticRecordCommand(
  state: HealthDomainState,
  input: DeleteDiagnosticCommandInput,
  clock?: CommandClock
): Promise<CommandResult<DeleteDiagnosticCommandData>> {
  const target = state.diagnosticRecords.find((d) => d.id === input.id);
  if (!target) {
    return errCommand('NOT_FOUND', `DiagnosticRecord "${input.id}" was not found.`);
  }
  if (target.deletedAt) {
    return errCommand('ALREADY_DELETED', `DiagnosticRecord "${input.id}" is already soft-deleted.`);
  }

  const nowIso = getClockNow(clock).toISOString();
  const revision: DiagnosticRevision = {
    editedAt: nowIso,
    reason: 'soft_delete',
    previous: buildDiagnosticSnapshot(target),
  };

  const softDeleted: DiagnosticRecord = {
    ...target,
    deletedAt: nowIso,
    updatedAt: nowIso,
    signedAt: nowIso,
    prevSignature: target.prevSignature || '',
    revisions: [...(target.revisions || []), revision],
  };
  softDeleted.signature = await computeDiagnosticSignature(
    softDeleted,
    softDeleted.prevSignature || ''
  );

  const nextDiagnostics = state.diagnosticRecords.map((d) => (d.id === input.id ? softDeleted : d));
  return okCommand(
    {
      nextState: { ...state, diagnosticRecords: nextDiagnostics },
      record: softDeleted,
      photoIdsToDelete: target.photoIds ? [...target.photoIds] : [],
    },
    { affectedIds: [softDeleted.id] }
  );
}
