import { LocaleId } from '../i18n/translations';
import { MedicationPreset, isUnassignedConditionId } from '../types/health';

const DOSAGE_SUFFIX_PATTERN =
  /^(.+?)\s+(\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|%|정|알|포|캡슐|방울|tablet|tabs?|capsule|caps?))$/i;

/**
 * Splits combined medication strings (e.g., "타이레놀 500mg" -> { name: "타이레놀", dosage: "500mg" })
 * when dosage was not explicitly provided in a separate field.
 */
export function normalizeMedicationNameDosage(
  rawName: string,
  rawDosage?: string
): { name: string; dosage?: string } {
  const cleanName = (rawName || '').trim();
  const explicitDosage = rawDosage ? rawDosage.trim().slice(0, 40) : '';
  if (explicitDosage || !cleanName) {
    return {
      name: cleanName,
      dosage: explicitDosage || undefined,
    };
  }
  const match = cleanName.match(DOSAGE_SUFFIX_PATTERN);
  if (match && match[1].trim()) {
    return {
      name: match[1].trim(),
      dosage: match[2].trim().slice(0, 40),
    };
  }
  return { name: cleanName, dosage: undefined };
}

/**
 * Collects normalized, deduplicated condition IDs linked to a medication preset.
 * Reconciles both multi-condition `conditionIds` and legacy single `conditionId`.
 */
export function getMedicationConditionIds(
  preset: Pick<MedicationPreset, 'conditionId' | 'conditionIds'>
): string[] {
  const seen = new Set<string>();
  const rawList: Array<string | undefined | null> = [
    ...(Array.isArray(preset.conditionIds) ? preset.conditionIds : []),
    preset.conditionId,
  ];
  for (const raw of rawList) {
    if (!raw || isUnassignedConditionId(raw)) continue;
    seen.add(raw.trim());
  }
  return Array.from(seen);
}

export function isMedicationLinkedToCondition(
  preset: Pick<MedicationPreset, 'conditionId' | 'conditionIds'>,
  conditionId?: string | null
): boolean {
  if (isUnassignedConditionId(conditionId)) return false;
  return getMedicationConditionIds(preset).includes(conditionId!.trim());
}

/**
 * Synchronizes `conditionIds` and legacy `conditionId` (`conditionIds[0]`) on a MedicationPreset.
 */
export function normalizeMedicationConditionLinks(preset: MedicationPreset): MedicationPreset {
  const linkedIds = getMedicationConditionIds(preset);
  if (linkedIds.length === 0) {
    if (preset.conditionId === undefined && preset.conditionIds === undefined) {
      return preset;
    }
    const { conditionId: _cId, conditionIds: _cIds, ...rest } = preset;
    void _cId;
    void _cIds;
    return rest;
  }
  const primaryId = linkedIds[0];
  const alreadySynced =
    preset.conditionId === primaryId &&
    Array.isArray(preset.conditionIds) &&
    preset.conditionIds.length === linkedIds.length &&
    preset.conditionIds.every((id, idx) => id === linkedIds[idx]);
  if (alreadySynced) return preset;
  return {
    ...preset,
    conditionId: primaryId,
    conditionIds: linkedIds,
  };
}

/**
 * Prioritizes active medications linked to the given conditionId first,
 * followed by global presets (no linked condition), then other condition meds.
 */
export function prioritizeConditionMedications(
  presets: MedicationPreset[],
  conditionId?: string | null,
  includeInactive = false
): MedicationPreset[] {
  const visible = includeInactive ? [...presets] : presets.filter((p) => p.isActive !== false);
  const targetCondId = isUnassignedConditionId(conditionId) ? null : conditionId!.trim();

  const score = (p: MedicationPreset): number => {
    const linked = getMedicationConditionIds(p);
    if (targetCondId && linked.includes(targetCondId)) return 0;
    if (linked.length === 0) return 1;
    return 2;
  };

  return visible.sort((a, b) => score(a) - score(b));
}

export function isMedicationLowStock(preset: MedicationPreset): boolean {
  if (typeof preset.remainingCount !== 'number') return false;
  const threshold = typeof preset.lowStockThreshold === 'number' ? preset.lowStockThreshold : 3;
  return preset.remainingCount <= threshold;
}

export function deductMedicationStock(preset: MedicationPreset, count = 1): MedicationPreset {
  if (typeof preset.remainingCount !== 'number' || count <= 0) return preset;
  return {
    ...preset,
    remainingCount: Math.max(0, Number((preset.remainingCount - count).toFixed(2))),
  };
}

export function refillMedicationStock(
  preset: MedicationPreset,
  addedCount: number,
  nextTotalCount?: number
): MedicationPreset {
  if (addedCount <= 0 && nextTotalCount === undefined) return preset;
  const base = typeof preset.remainingCount === 'number' ? preset.remainingCount : 0;
  const updatedRemaining = Math.max(0, Number((base + Math.max(0, addedCount)).toFixed(2)));
  const resolvedTotal =
    typeof nextTotalCount === 'number'
      ? Math.max(updatedRemaining, nextTotalCount)
      : typeof preset.totalCount === 'number'
      ? Math.max(preset.totalCount, updatedRemaining)
      : undefined;
  return {
    ...preset,
    remainingCount: updatedRemaining,
    ...(resolvedTotal !== undefined ? { totalCount: resolvedTotal } : {}),
  };
}

/**
 * Smart condition archival medication deactivation:
 * Deactivates active medications linked to `conditionId` ONLY when no other
 * active condition still shares the same medication.
 */
export function deactivateConditionMedications(
  presets: MedicationPreset[],
  conditionId: string,
  endedAt: string,
  otherActiveConditionIds?: Iterable<string>
): MedicationPreset[] {
  if (isUnassignedConditionId(conditionId)) return presets;
  const targetCondId = conditionId.trim();
  const activeSet =
    otherActiveConditionIds !== undefined
      ? new Set(
          Array.from(otherActiveConditionIds)
            .map((id) => id.trim())
            .filter((id) => id && !isUnassignedConditionId(id) && id !== targetCondId)
        )
      : null;

  return presets.map((p) => {
    if (p.isActive === false) return p;
    const linkedIds = getMedicationConditionIds(p);
    if (!linkedIds.includes(targetCondId)) return p;

    const otherLinkedIds = linkedIds.filter((id) => id !== targetCondId);
    const sharedWithOtherActive =
      activeSet !== null
        ? otherLinkedIds.some((id) => activeSet.has(id))
        : otherLinkedIds.length > 0;

    if (sharedWithOtherActive) {
      return p;
    }
    return { ...p, isActive: false, endedAt: p.endedAt || endedAt };
  });
}

/**
 * Migrates medication condition links from `sourceConditionId` to `targetConditionId`
 * during a condition merge, deduplicating and syncing `conditionId`/`conditionIds`.
 */
export function migrateConditionMedicationLinks(
  presets: MedicationPreset[],
  sourceConditionId: string,
  targetConditionId: string
): MedicationPreset[] {
  if (
    isUnassignedConditionId(sourceConditionId) ||
    isUnassignedConditionId(targetConditionId) ||
    sourceConditionId.trim() === targetConditionId.trim()
  ) {
    return presets;
  }
  const src = sourceConditionId.trim();
  const dst = targetConditionId.trim();
  return presets.map((p) => {
    const linked = getMedicationConditionIds(p);
    if (!linked.includes(src)) return p;
    const nextIds = Array.from(new Set(linked.map((id) => (id === src ? dst : id))));
    return normalizeMedicationConditionLinks({
      ...p,
      conditionId: nextIds[0],
      conditionIds: nextIds,
    });
  });
}

const MEDICATION_KO_TO_EN: Record<string, string> = {
  '아세트아미노펜 500mg': 'Acetaminophen 500mg',
  아세트아미노펜: 'Acetaminophen',
  '타이레놀 500mg': 'Tylenol 500mg',
  타이레놀: 'Tylenol',
  '이부프로펜 400mg': 'Ibuprofen 400mg',
  이부프로펜: 'Ibuprofen',
  소염진통제: 'NSAID',
  근이완제: 'Muscle Relaxant',
  근육이완제: 'Muscle Relaxant',
  위장약: 'GI Protectant',
  위장보호제: 'GI Protectant',
  처방약: 'Rx Med',
  '병원 처방약': 'Rx Medication',
};

const MEDICATION_EN_TO_KO: Record<string, string> = {
  'acetaminophen 500mg': '아세트아미노펜 500mg',
  acetaminophen: '아세트아미노펜',
  'tylenol 500mg': '타이레놀 500mg',
  tylenol: '타이레놀',
  'ibuprofen 400mg': '이부프로펜 400mg',
  ibuprofen: '이부프로펜',
  nsaid: '소염진통제',
  'muscle relaxant': '근이완제',
  'gi protectant': '위장보호제',
  'rx med': '처방약',
  'rx medication': '병원 처방약',
};

/**
 * Localizes built-in medication preset names between Korean and English
 * while preserving custom user-entered medication names verbatim.
 */
export function localizeMedicationName(name: string, language?: LocaleId): string {
  const trimmed = (name || '').trim();
  if (!trimmed || !language) return trimmed;
  if (!language.toLowerCase().startsWith('ko')) {
    return MEDICATION_KO_TO_EN[trimmed] || trimmed;
  }
  return MEDICATION_EN_TO_KO[trimmed.toLowerCase()] || trimmed;
}

/**
 * Standardized formatter for medication presets.
 * Returns `${name} ${dosage}` if dosage is provided and not already included in name.
 */
export function formatMedicationPreset(
  preset: { name: string; dosage?: string },
  language?: LocaleId
): string {
  const name = localizeMedicationName(preset.name || '', language);
  const dosage = preset.dosage ? preset.dosage.trim() : '';

  if (!dosage || name.toLowerCase().includes(dosage.toLowerCase())) {
    return name;
  }
  return `${name} ${dosage}`;
}

/**
 * Validates medication input.
 * Ensures non-empty, trims whitespace, and caps length at 80 characters.
 */
export function validateMedicationInput(
  name: string,
  dosage?: string,
  language?: LocaleId
): {
  valid: boolean;
  error?: string;
  cleanName?: string;
  cleanDosage?: string;
} {
  const isEn = Boolean(language && !language.toLowerCase().startsWith('ko'));
  const cleanName = (name || '').trim();
  if (!cleanName) {
    return {
      valid: false,
      error: isEn ? 'Please enter a medication name.' : '약 이름을 입력해 주세요.',
    };
  }
  if (cleanName.length > 80) {
    return {
      valid: false,
      error: isEn
        ? 'Medication name can be up to 80 characters.'
        : '약 이름은 최대 80자까지 입력 가능합니다.',
    };
  }
  const cleanDosage = dosage ? dosage.trim().slice(0, 40) : undefined;
  return { valid: true, cleanName, cleanDosage };
}
