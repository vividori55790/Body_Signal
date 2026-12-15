import React, { useState, useEffect, useMemo } from 'react';
import { Zap, Check, Plus, ChevronDown, ChevronUp } from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { useSettings } from '../context/SettingsContext';
import { triggerHaptic } from '../utils/native';
import {
  formatMedicationPreset,
  isMedicationLinkedToCondition,
  localizeMedicationName,
  prioritizeConditionMedications,
} from '../utils/medication';
import { MedicationPreset, UNASSIGNED_CONDITION_ID } from '../types/health';
import { AddMedicationInline } from './AddMedicationInline';
import { PainLevelSelector } from './PainLevelSelector';
import { SurfaceCard } from './ui';

const QUICK_BODY_PARTS = [
  '허리/요통',
  '머리/두통',
  '목/경추',
  '어깨/등',
  '무릎/관절',
  '복부/위장',
  '손목/손',
  '발목/발',
];

const BODY_PART_EN_MAP: Record<string, string> = {
  '허리/요통': 'Lower Back',
  '머리/두통': 'Head / Headache',
  '목/경추': 'Neck',
  '어깨/등': 'Shoulder / Back',
  '무릎/관절': 'Knee / Joint',
  '복부/위장': 'Abdomen / GI',
  '손목/손': 'Wrist / Hand',
  '발목/발': 'Ankle / Foot',
};

const QUICK_MEDS = ['아세트아미노펜', '소염진통제', '처방약', '근이완제'];
const QUICK_MED_EN_MAP: Record<string, string> = {
  아세트아미노펜: 'Acetaminophen',
  타이레놀: 'Tylenol',
  소염진통제: 'NSAID',
  처방약: 'Rx Med',
  근이완제: 'Muscle Relaxant',
};

export const QuickPainLogger: React.FC<{
  onSaved?: () => void;
  isExpanded?: boolean;
  onToggleCollapse?: () => void;
}> = ({ onSaved, isExpanded = true, onToggleCollapse }) => {
  const { conditions, saveEntry } = useHealth();
  const { settings, resolvedLanguage, t, adjustMedicationStock } = useSettings();
  const isEn = resolvedLanguage === 'en';
  const [selectedIntensity, setSelectedIntensity] = useState<number>(5);
  const [selectedPart, setSelectedPart] = useState<string>('허리/요통');
  const [selectedConditionId, setSelectedConditionId] = useState<string>('unassigned');
  const [hasManualCondition, setHasManualCondition] = useState<boolean>(false);
  const [selectedMed, setSelectedMed] = useState<string>('');
  const [selectedMedIds, setSelectedMedIds] = useState<string[]>([]);
  const [showAddMed, setShowAddMed] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const prioritizedPresets = useMemo(
    () => prioritizeConditionMedications(settings?.medicationPresets || [], selectedConditionId),
    [settings?.medicationPresets, selectedConditionId]
  );

  const availableMedItems =
    prioritizedPresets.length > 0
      ? prioritizedPresets.map((p) => ({
          id: p.id,
          label: formatMedicationPreset(p, resolvedLanguage),
          isConditionLinked:
            selectedConditionId !== UNASSIGNED_CONDITION_ID &&
            isMedicationLinkedToCondition(p, selectedConditionId),
        }))
      : (isEn ? QUICK_MEDS.map((m) => QUICK_MED_EN_MAP[m] || m) : QUICK_MEDS).map((label) => ({
          id: undefined as string | undefined,
          label,
          isConditionLinked: false,
        }));

  const activeConditions = conditions.filter((c) => !c.isArchived);

  // Auto-sync with patient's primary condition unless user explicitly picks a condition
  useEffect(() => {
    if (activeConditions.length > 0) {
      const primary = activeConditions[0];
      const match = QUICK_BODY_PARTS.find(
        (p) =>
          primary.bodyPart.includes(p.split('/')[0]) ||
          p.includes(primary.bodyPart) ||
          primary.label.includes(p.split('/')[0])
      );
      if (match) {
        setSelectedPart(match);
      }
      if (!hasManualCondition) {
        setSelectedConditionId(primary.id);
      }
    } else {
      setSelectedConditionId('unassigned');
    }
  }, [activeConditions.length]);

  const handleSelectPart = (part: string) => {
    triggerHaptic();
    setSelectedPart(part);
    if (!hasManualCondition) {
      const match = activeConditions.find(
        (c) =>
          c.bodyPart.includes(part.split('/')[0]) ||
          part.includes(c.bodyPart) ||
          c.label.includes(part.split('/')[0])
      );
      setSelectedConditionId(match ? match.id : 'unassigned');
    }
  };

  const handleSelectCondition = (condId: string) => {
    triggerHaptic();
    setHasManualCondition(true);
    setSelectedConditionId(condId);
    const chosen = activeConditions.find((c) => c.id === condId);
    if (chosen) {
      const match = QUICK_BODY_PARTS.find(
        (p) =>
          chosen.bodyPart.includes(p.split('/')[0]) ||
          p.includes(chosen.bodyPart) ||
          chosen.label.includes(p.split('/')[0])
      );
      if (match) {
        setSelectedPart(match);
      }
    }
  };

  const handleToggleMed = (med: string, presetId?: string) => {
    triggerHaptic();
    const isDeselecting = selectedMed === med;
    setSelectedMed(isDeselecting ? '' : med);
    setSelectedMedIds(isDeselecting || !presetId ? [] : [presetId]);
  };

  const handleQuickSave = async () => {
    if (isSubmitting) return;
    triggerHaptic();
    setIsSubmitting(true);

    // Honor explicit condition choice; fall back to matching body-part condition only if auto-synced
    const matchingCond =
      selectedConditionId && selectedConditionId !== 'unassigned'
        ? activeConditions.find((c) => c.id === selectedConditionId)
        : undefined;

    const localizedPart = isEn ? BODY_PART_EN_MAP[selectedPart] || selectedPart : selectedPart;
    const nowIso = new Date().toISOString();

    const payload = {
      isNewCondition: false,
      isUnassigned: !matchingCond,
      conditionData: matchingCond ? { id: matchingCond.id } : {},
      logData: {
        date: nowIso,
        intensity: selectedIntensity,
        medication: selectedMed,
        medicationIds: selectedMedIds,
        medTakenAt: selectedMed.trim() ? nowIso : undefined,
        notes: isEn ? '⚡ 3s Quick Log (Home)' : '⚡ 3초 퀵 기록 (홈 화면)',
        bodyPartOverride: localizedPart,
      },
    };

    const success = await saveEntry(payload);
    setIsSubmitting(false);

    if (success) {
      if (selectedMedIds.length > 0) {
        void adjustMedicationStock(selectedMedIds, -1);
      }
      triggerHaptic();
      setJustSaved(true);
      setTimeout(() => {
        setJustSaved(false);
        onSaved?.();
      }, 1400);
    }
  };

  return (
    <SurfaceCard variant="default" className={isExpanded ? 'space-y-3.5' : ''}>
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-500 dark:text-amber-400">
            <Zap size={16} className="fill-amber-400 text-amber-500" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="font-bold text-fluid-body text-slate-800 dark:text-slate-100">
              {isEn ? '3-Second Quick Pain Log' : '3초 퀵 통증 기록 (간편 모드)'}
            </h3>
            <p className="text-fluid-meta text-[var(--on-surface-muted)]">
              {isEn ? 'Save immediately in 3 taps without leaving Home' : '화면 이동 없이 3번의 탭으로 즉시 저장'}
            </p>
          </div>
        </div>
        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-expanded={isExpanded}
            aria-label={
              isExpanded
                ? isEn
                  ? 'Collapse quick logger'
                  : '3초 빠른 기록 접기'
                : isEn
                ? 'Expand quick logger'
                : '3초 빠른 기록 펼치기'
            }
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--on-surface-muted)] hover:bg-[var(--inner-bg)] transition-colors"
          >
            {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>
        )}
      </div>

      {isExpanded && (
        <>
          {/* Step 0 (Optional): Target Condition Selection */}
          {activeConditions.length > 0 && (
            <div className="space-y-1">
              <label className="block text-fluid-meta font-bold text-[var(--on-surface-muted)] uppercase">
                {t('quickConditionStep')}
              </label>
              <select
                aria-label={t('quickConditionStep')}
                value={selectedConditionId}
                onChange={(e) => handleSelectCondition(e.target.value)}
                className="ui-input font-bold"
              >
                {activeConditions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} ({c.bodyPart})
                  </option>
                ))}
                <option value="unassigned">{t('quickConditionUnassigned')}</option>
              </select>
            </div>
          )}

          {/* Step 1: Unified 1-Row NRS Touch Grid & Continuous Slider */}
          <div className="space-y-1.5">
            <PainLevelSelector
              value={selectedIntensity}
              onChange={setSelectedIntensity}
              variant="auto"
              showDescription={false}
            />
          </div>

          {/* Step 2: Body Part Quick Chips */}
          <div className="space-y-1.5">
            <span className="block text-fluid-meta font-bold text-[var(--on-surface-muted)] uppercase">
              {isEn ? '2. Affected Area (1-Tap)' : '2. 아픈 부위 선택 (1-탭)'}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_BODY_PARTS.map((part) => {
                const isSelected = selectedPart === part;
                return (
                  <button
                    key={part}
                    type="button"
                    onClick={() => handleSelectPart(part)}
                    className={`ui-pill min-h-[2.25rem] ${isSelected ? 'ui-pill-active' : ''}`}
                  >
                    {isEn ? BODY_PART_EN_MAP[part] || part : part}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Quick Medication Chip (Optional) */}
          <div className="space-y-1.5">
            <span className="block text-fluid-meta font-bold text-[var(--on-surface-muted)] uppercase">
              {isEn ? '3. Medication Taken (Optional)' : '3. 복약 여부 (선택)'}
            </span>
            <div className="flex flex-wrap gap-1.5">
              {availableMedItems.map((item) => {
                const isSelected = selectedMed === item.label;
                const displayMed = isEn
                  ? QUICK_MED_EN_MAP[item.label] || localizeMedicationName(item.label, 'en')
                  : localizeMedicationName(item.label, 'ko');
                return (
                  <button
                    key={item.id || item.label}
                    type="button"
                    onClick={() => handleToggleMed(item.label, item.id)}
                    className={`ui-pill min-h-[2rem] ${
                      isSelected
                        ? 'ui-pill-active'
                        : item.isConditionLinked
                        ? 'bg-semantic-accent-soft text-semantic-accent'
                        : ''
                    }`}
                  >
                    {displayMed} {isSelected && '✓'}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  triggerHaptic();
                  setShowAddMed(true);
                }}
                className="ui-pill min-h-[2rem] text-semantic-accent"
              >
                <Plus size={12} /> {isEn ? 'Add Med' : '+ 약 추가'}
              </button>
            </div>
          </div>

          <AddMedicationInline
            isOpen={showAddMed}
            onClose={() => setShowAddMed(false)}
            conditionId={selectedConditionId}
            onAdded={(newMed: string, preset?: MedicationPreset) => {
              setSelectedMed(newMed);
              setSelectedMedIds(preset?.id ? [preset.id] : []);
              setShowAddMed(false);
            }}
          />

          {/* Instant Submit Button */}
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleQuickSave}
            className="ui-btn-primary w-full min-h-[3rem] py-3 select-none"
          >
            {justSaved ? (
              <>
                <Check size={18} />
                {isEn ? 'Saved in 3 seconds!' : '기록되었습니다! (3초 저장 완료)'}
              </>
            ) : (
              <>
                <Zap size={16} className="fill-current shrink-0" />
                <span>
                  {isEn
                    ? `[NRS ${selectedIntensity} • ${BODY_PART_EN_MAP[selectedPart] || selectedPart}] Save Quickly`
                    : `[NRS ${selectedIntensity} • ${selectedPart}] 3초 바로 기록하기`}
                </span>
              </>
            )}
          </button>
        </>
      )}
    </SurfaceCard>
  );
};

export default QuickPainLogger;
