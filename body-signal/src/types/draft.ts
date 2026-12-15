import {
  ConditionDomain,
  DiagnosticRecordType,
  InputSource,
  TrackingMode,
} from './health';
import { isRecord } from '../utils/errors';

/**
 * Standardized AI-Ready form prefill contracts (v3.0.0 [10-3]).
 * Shared by quick-log promotion, record editing, and future v4 on-device AI draft review.
 */
export interface ConditionDraft {
  id?: string;
  label?: string;
  bodyPart?: string;
  onsetDate?: string;
  domain?: ConditionDomain;
  trackingMode?: TrackingMode;
}

export interface PainLogDraft {
  date?: string;
  intensity?: number;
  medication?: string;
  medicationTokens?: string[];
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
  inputSource?: InputSource;
}

export interface DiagnosticDraft {
  conditionId?: string;
  recordType?: DiagnosticRecordType;
  diagnosisDate?: string;
  diagnosisName?: string;
  hospitalName?: string;
  department?: string;
  amountKrw?: number;
  notes?: string;
  consultNotes?: string;
  claimDeadlineYears?: number;
  photoDrafts?: string[];
}

export interface EntryFormInitialDraft {
  mode?: 'existing' | 'unassigned' | 'new';
  selectedConditionId?: string;
  editLogId?: string;
  editDiagnosticId?: string;
  includeDiagnostic?: boolean;
  diagnosticOnly?: boolean;
  inputSource?: InputSource;
  condition?: ConditionDraft;
  log?: PainLogDraft;
  diagnostic?: DiagnosticDraft;
}

export interface DiagnosticsPageInitialDraft {
  openForm?: boolean;
  conditionId?: string;
  diagnostic?: DiagnosticDraft;
}

export interface NonPainSymptomCategory {
  code: string;
  ko: string;
  en: string;
  followUps: Array<{ code: string; ko: string; en: string }>;
}

/**
 * Staged symptom taxonomy for non-pain / systemic / mental conditions
 * (e.g., vitiligo, alopecia, autoimmune, diabetes, sleep/mood tracking).
 */
export const NON_PAIN_SYMPTOM_CATEGORIES: NonPainSymptomCategory[] = [
  {
    code: 'skin_lesion',
    ko: '피부 · 색소 · 병변',
    en: 'Skin / Pigment / Lesion',
    followUps: [
      { code: 'spreading', ko: '범위 확대', en: 'Spreading area' },
      { code: 'itching', ko: '가려움', en: 'Itching' },
      { code: 'redness', ko: '발적 · 염증', en: 'Redness / Inflammation' },
      { code: 'dryness_flaking', ko: '건조 · 각질', en: 'Dryness / Flaking' },
    ],
  },
  {
    code: 'scalp_hair',
    ko: '두피 · 탈모',
    en: 'Scalp / Hair Loss',
    followUps: [
      { code: 'increased_shedding', ko: '모발 탈락 증가', en: 'Increased shedding' },
      { code: 'thinning_area', ko: '모발 가늘어짐', en: 'Thinning area' },
      { code: 'scalp_irritation', ko: '두피 열감 · 따가움', en: 'Scalp irritation' },
      { code: 'sebum_dandruff', ko: '유분 · 비듬', en: 'Oiliness / Dandruff' },
    ],
  },
  {
    code: 'systemic_fatigue',
    ko: '피로 · 면역 · 전신',
    en: 'Fatigue / Immune / Systemic',
    followUps: [
      { code: 'morning_stiffness', ko: '조조 강직', en: 'Morning stiffness' },
      { code: 'low_energy', ko: '무기력 · 극심한 피로', en: 'Low energy / Exhaustion' },
      { code: 'fever_chills', ko: '미열 · 오한', en: 'Low-grade fever / Chills' },
      { code: 'swelling', ko: '부종 · 붓기', en: 'Swelling' },
    ],
  },
  {
    code: 'metabolic_gi',
    ko: '대사 · 혈당 · 소화',
    en: 'Metabolic / Glucose / GI',
    followUps: [
      { code: 'post_meal_spike', ko: '식후 불편감 · 변동', en: 'Post-meal fluctuation' },
      { code: 'dizziness_shaky', ko: '어지러움 · 떨림', en: 'Dizziness / Shakiness' },
      { code: 'bloating_nausea', ko: '더부룩함 · 메스꺼움', en: 'Bloating / Nausea' },
      { code: 'thirst_urination', ko: '갈증 · 잦은 배뇨', en: 'Thirst / Frequent urination' },
    ],
  },
  {
    code: 'mood_sleep',
    ko: '기분 · 불안 · 수면',
    en: 'Mood / Anxiety / Sleep',
    followUps: [
      { code: 'insomnia', ko: '입면 곤란 · 잦은 각성', en: 'Difficulty sleeping' },
      { code: 'anxiety_tension', ko: '불안 · 긴장감', en: 'Anxiety / Tension' },
      { code: 'low_mood', ko: '우울감 · 의욕 저하', en: 'Low mood' },
      { code: 'brain_fog', ko: '집중력 저하', en: 'Difficulty concentrating' },
    ],
  },
];

function asOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function asOptionalBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

/**
 * Splits a legacy comma-separated medication string into unique clean tokens.
 */
export function splitMedicationString(raw?: string | null): string[] {
  if (!raw || !raw.trim()) return [];
  const seen = new Set<string>();
  const tokens: string[] = [];
  for (const part of raw.split(',')) {
    const clean = part.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tokens.push(clean);
  }
  return tokens;
}

/**
 * Joins token chip entries back into the canonical comma-separated medication snapshot string.
 */
export function joinMedicationTokens(tokens: string[]): string {
  const seen = new Set<string>();
  const cleanList: string[] = [];
  for (const token of tokens) {
    const clean = token.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleanList.push(clean);
  }
  return cleanList.join(', ');
}

/**
 * Reconciles standardized `location.state.initialDraft` with legacy flat navigation state keys
 * (`selectedConditionId`, `includeDiagnostic`, `editDiagnosticId`, `editLogId`).
 */
export function resolveEntryFormDraft(locationState: unknown): EntryFormInitialDraft {
  if (!isRecord(locationState)) return {};

  const nested = isRecord(locationState.initialDraft)
    ? (locationState.initialDraft as EntryFormInitialDraft)
    : undefined;

  const selectedConditionId =
    asOptionalString(nested?.selectedConditionId) ??
    asOptionalString(nested?.condition?.id) ??
    asOptionalString(locationState.selectedConditionId);

  const editDiagnosticId =
    asOptionalString(nested?.editDiagnosticId) ?? asOptionalString(locationState.editDiagnosticId);

  const editLogId =
    asOptionalString(nested?.editLogId) ?? asOptionalString(locationState.editLogId);

  const includeDiagnostic =
    asOptionalBoolean(nested?.includeDiagnostic) ??
    asOptionalBoolean(locationState.includeDiagnostic) ??
    Boolean(nested?.diagnostic);

  const diagnosticOnly =
    asOptionalBoolean(nested?.diagnosticOnly) ?? asOptionalBoolean(locationState.diagnosticOnly);

  return {
    ...nested,
    ...(selectedConditionId ? { selectedConditionId } : {}),
    ...(editDiagnosticId ? { editDiagnosticId } : {}),
    ...(editLogId ? { editLogId } : {}),
    ...(includeDiagnostic !== undefined ? { includeDiagnostic } : {}),
    ...(diagnosticOnly !== undefined ? { diagnosticOnly } : {}),
  };
}

/**
 * Reconciles standardized `location.state.initialDraft` with legacy `{ conditionId }` on DiagnosticsPage.
 */
export function resolveDiagnosticsDraft(locationState: unknown): DiagnosticsPageInitialDraft {
  if (!isRecord(locationState)) return {};

  const nested = isRecord(locationState.initialDraft)
    ? (locationState.initialDraft as DiagnosticsPageInitialDraft)
    : undefined;

  const conditionId =
    asOptionalString(nested?.conditionId) ??
    asOptionalString(nested?.diagnostic?.conditionId) ??
    asOptionalString(locationState.conditionId);

  const openForm =
    asOptionalBoolean(nested?.openForm) ?? Boolean(conditionId || nested?.diagnostic);

  return {
    openForm,
    ...(conditionId ? { conditionId } : {}),
    ...(nested?.diagnostic ? { diagnostic: nested.diagnostic } : {}),
  };
}
