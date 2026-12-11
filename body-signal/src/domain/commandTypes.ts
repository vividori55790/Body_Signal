import {
  Condition,
  ConditionDomain,
  DiagnosticRecord,
  DiagnosticRecordType,
  DiaryEntry,
  InputSource,
  MedicationPreset,
  PainLog,
  RevisionReason,
  TrackingMode,
} from '../types/health';

/**
 * Canonical error codes returned by headless domain commands (`src/domain/commands.ts`).
 * Shared contract across manual UI adapters (`HealthContext`) and future AI batch commits.
 */
export type CommandErrorCode =
  | 'VALIDATION_FAILED'
  | 'NOT_FOUND'
  | 'ALREADY_DELETED'
  | 'LOCKED'
  | 'INVALID_STATE'
  | 'STORAGE_ERROR';

export type CommandResult<T> =
  | {
      ok: true;
      data: T;
      affectedIds?: string[];
      warnings?: string[];
    }
  | {
      ok: false;
      code: CommandErrorCode;
      message: string;
    };

export interface HealthDomainState {
  conditions: Condition[];
  logs: PainLog[];
  diaryEntries: DiaryEntry[];
  diagnosticRecords: DiagnosticRecord[];
  medicationPresets?: MedicationPreset[];
}

export interface CommandClock {
  now?: () => Date;
  uuid?: () => string;
}

export interface SaveEntryCommandInput {
  isNewCondition: boolean;
  isUnassigned?: boolean;
  skipPainLog?: boolean;
  inputSource?: InputSource;
  conditionData: {
    id?: string;
    label?: string;
    bodyPart?: string;
    onsetDate?: string;
    domain?: ConditionDomain;
    trackingMode?: TrackingMode;
  };
  logData: {
    date: string;
    intensity: number;
    medication?: string;
    medicationIds?: string[];
    medTakenAt?: string;
    notes?: string;
    bodyPartOverride?: string;
    painQuality?: string[];
    radiation?: string;
    painTiming?: 'morning' | 'afternoon' | 'evening' | 'night' | 'constant' | 'intermittent';
    triggers?: string[];
    reliefFactors?: string[];
    redFlags?: string[];
    symptomCategory?: string;
    severityScore?: number;
    followUpSymptomCodes?: string[];
    postMedIntensity?: number;
  };
  diagnosticData?: {
    recordType?: DiagnosticRecordType;
    diagnosisDate: string;
    diagnosisName: string;
    hospitalName?: string;
    department?: string;
    amountKrw?: number;
    notes?: string;
    consultNotes?: string;
    photoIds?: string[];
    claimDeadlineYears?: number;
  };
}

export interface SaveEntryCommandData {
  nextState: HealthDomainState;
  conditionId: string;
  createdCondition?: Condition;
  createdLog?: PainLog;
  createdDiagnostic?: DiagnosticRecord;
  deductedMedicationIds: string[];
}

export interface AssignLogsCommandInput {
  logIds: string[];
  target: {
    existingConditionId?: string;
    newCondition?: {
      label: string;
      bodyPart: string;
      onsetDate?: string;
    };
  };
}

export interface AssignLogsCommandData {
  nextState: HealthDomainState;
  targetConditionId: string;
  createdCondition?: Condition;
  reassignedLogIds: string[];
}

export interface UpdateConditionCommandInput {
  id: string;
  updates: Partial<Condition>;
}

export interface UpdateConditionCommandData {
  nextState: HealthDomainState;
  condition: Condition;
  deactivatedMedicationIds: string[];
}

export interface ArchiveConditionCommandInput {
  id: string;
  isArchived: boolean;
  endedAt?: string;
}

export interface MergeConditionCommandInput {
  sourceConditionId: string;
  targetConditionId: string;
}

export interface MergeConditionCommandData {
  nextState: HealthDomainState;
  sourceCondition: Condition;
  targetCondition: Condition;
  movedLogCount: number;
  movedDiagnosticCount: number;
  movedDiaryCount: number;
  migratedMedicationCount: number;
}

export interface UpdateLogCommandInput {
  id: string;
  updates: Partial<PainLog>;
  reason?: RevisionReason;
}

export interface UpdateLogCommandData {
  nextState: HealthDomainState;
  log: PainLog;
}

export interface DeleteLogCommandInput {
  id: string;
}

export interface DeleteLogCommandData {
  nextState: HealthDomainState;
  log: PainLog;
}

export interface SaveDiaryEntryCommandInput {
  date: string;
  text: string;
}

export interface SaveDiaryEntryCommandData {
  nextState: HealthDomainState;
  entry: DiaryEntry | null;
}

export type AddDiagnosticCommandInput = Omit<DiagnosticRecord, 'id' | 'createdAt' | 'updatedAt'>;

export interface AddDiagnosticCommandData {
  nextState: HealthDomainState;
  record: DiagnosticRecord;
}

export interface UpdateDiagnosticCommandInput {
  id: string;
  updates: Partial<DiagnosticRecord>;
}

export interface UpdateDiagnosticCommandData {
  nextState: HealthDomainState;
  record: DiagnosticRecord;
}

export interface DeleteDiagnosticCommandInput {
  id: string;
}

export interface DeleteDiagnosticCommandData {
  nextState: HealthDomainState;
  record: DiagnosticRecord;
  photoIdsToDelete: string[];
}

export function okCommand<T>(
  data: T,
  meta?: { affectedIds?: string[]; warnings?: string[] }
): CommandResult<T> {
  return {
    ok: true,
    data,
    ...(meta?.affectedIds ? { affectedIds: meta.affectedIds } : {}),
    ...(meta?.warnings?.length ? { warnings: meta.warnings } : {}),
  };
}

export function errCommand<T = never>(
  code: CommandErrorCode,
  message: string
): CommandResult<T> {
  return {
    ok: false,
    code,
    message,
  };
}
