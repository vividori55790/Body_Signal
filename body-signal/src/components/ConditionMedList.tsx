import React, { useMemo, useState } from 'react';
import { AlertTriangle, Minus, PauseCircle, Pill, PlayCircle, Plus, RefreshCw } from 'lucide-react';
import { Condition, MedicationPreset } from '../types/health';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import {
  formatMedicationPreset,
  getMedicationConditionIds,
  isMedicationLinkedToCondition,
  isMedicationLowStock,
} from '../utils/medication';
import { toLocalYmd } from '../utils/dateUtils';
import { triggerHaptic } from '../utils/native';
import AddMedicationInline from './AddMedicationInline';
import { EmptyState, SectionHeader, SurfaceCard } from './ui';

export interface ConditionMedListProps {
  conditionId: string;
  allConditions: Condition[];
}

/**
 * Per-condition medication list manager (v3.0.0 [10-4]):
 * Displays linked active & archived medications, multi-condition share badges,
 * stock counter / low-stock alerts, quick deduct/refill, and pause/resume controls.
 */
export const ConditionMedList: React.FC<ConditionMedListProps> = ({
  conditionId,
  allConditions,
}) => {
  const {
    settings,
    resolvedLanguage,
    adjustMedicationStock,
    updateMedicationPreset,
  } = useSettings();
  const { showToast } = useToast();
  const isEn = resolvedLanguage === 'en';
  const [showAddModal, setShowAddModal] = useState(false);
  const [refillTargetId, setRefillTargetId] = useState<string | null>(null);
  const [refillAmount, setRefillAmount] = useState('10');

  const conditionMeds = useMemo(() => {
    const linked = settings.medicationPresets.filter((p) =>
      isMedicationLinkedToCondition(p, conditionId)
    );
    return [...linked].sort((a, b) => {
      const aActive = a.isActive !== false ? 0 : 1;
      const bActive = b.isActive !== false ? 0 : 1;
      return aActive - bActive;
    });
  }, [settings.medicationPresets, conditionId]);

  const conditionNameMap = useMemo(() => {
    const map = new Map<string, string>();
    allConditions.forEach((c) => map.set(c.id, c.label));
    return map;
  }, [allConditions]);

  const handleToggleActive = async (med: MedicationPreset) => {
    triggerHaptic();
    const nextActive = med.isActive === false;
    await updateMedicationPreset(med.id, {
      isActive: nextActive,
      endedAt: nextActive ? undefined : toLocalYmd(new Date()),
    });
    showToast(
      nextActive
        ? isEn
          ? 'Medication marked active.'
          : '약물 추적을 다시 시작했습니다.'
        : isEn
        ? 'Medication marked paused.'
        : '약물 추적을 종료(보관)했습니다.',
      { variant: 'info' }
    );
  };

  const handleRefillSubmit = async (med: MedicationPreset) => {
    const parsed = Number(refillAmount);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    triggerHaptic();
    await adjustMedicationStock([med.id], parsed);
    setRefillTargetId(null);
    setRefillAmount('10');
    showToast(
      isEn
        ? `Added ${parsed} to remaining stock.`
        : `잔여량에 +${parsed}${med.unit || ''} 반영했습니다.`,
      { variant: 'success' }
    );
  };

  return (
    <div className="space-y-3">
      <SectionHeader
        title={isEn ? 'Linked Medications' : '질병 귀속 약물 관리'}
        count={conditionMeds.filter((m) => m.isActive !== false).length}
        icon={<Pill size={16} />}
        action={
          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              setShowAddModal(true);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold bg-semantic-accent shadow-sm active:scale-95"
          >
            <Plus size={13} />
            <span>{isEn ? 'Add Med' : '약 추가'}</span>
          </button>
        }
      />

      {conditionMeds.length === 0 ? (
        <EmptyState
          icon={<Pill size={18} />}
          title={isEn ? 'No medications linked yet' : '연결된 약물이 없습니다'}
          description={
            isEn
              ? 'Add medications taken for this condition to track remaining stock and quick-select them in logs.'
              : '이 질병과 함께 복용하는 약물을 등록하면 기록 시 상단 노출 및 잔여량 관리를 할 수 있습니다.'
          }
        />
      ) : (
        <div className="space-y-2">
          {conditionMeds.map((med) => {
            const isActive = med.isActive !== false;
            const lowStock = isActive && isMedicationLowStock(med);
            const otherSharedLabels = getMedicationConditionIds(med)
              .filter((cid) => cid !== conditionId)
              .map((cid) => conditionNameMap.get(cid))
              .filter((label): label is string => Boolean(label));
            const hasStock = typeof med.remainingCount === 'number';

            return (
              <SurfaceCard
                key={med.id}
                variant={isActive ? 'default' : 'muted'}
                padding="sm"
                className={`space-y-2.5 ${!isActive ? 'opacity-70' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-sm text-slate-800 dark:text-slate-100">
                        {formatMedicationPreset(med, resolvedLanguage)}
                      </span>
                      {!isActive && (
                        <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                          {isEn ? 'Archived' : '보관됨'}
                        </span>
                      )}
                      {lowStock && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                          <AlertTriangle size={10} />
                          {isEn ? 'Low Stock' : '잔여 부족'}
                        </span>
                      )}
                    </div>

                    {otherSharedLabels.length > 0 && (
                      <p className="text-[11px] font-semibold text-semantic-accent">
                        {isEn
                          ? `Shared with: ${otherSharedLabels.join(', ')}`
                          : `함께 귀속됨: ${otherSharedLabels.join(', ')}`}
                      </p>
                    )}

                    <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-500 dark:text-slate-400">
                      {hasStock ? (
                        <span className="font-bold text-slate-700 dark:text-slate-200">
                          {isEn ? 'Remaining:' : '잔여량:'} {med.remainingCount}
                          {med.totalCount ? ` / ${med.totalCount}` : ''}
                          {med.unit ? ` ${med.unit}` : ''}
                        </span>
                      ) : (
                        <span>{isEn ? 'Stock not tracked' : '잔여량 미설정'}</span>
                      )}
                      {med.startedAt && (
                        <span>
                          · {isEn ? 'Started' : '시작'} {med.startedAt}
                        </span>
                      )}
                      {med.endedAt && !isActive && (
                        <span>
                          · {isEn ? 'Ended' : '종료'} {med.endedAt}
                        </span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleActive(med)}
                    aria-label={
                      isActive
                        ? isEn
                          ? 'Archive medication'
                          : '약물 추적 종료'
                        : isEn
                        ? 'Resume medication'
                        : '약물 추적 재개'
                    }
                    className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  >
                    {isActive ? <PauseCircle size={18} /> : <PlayCircle size={18} />}
                  </button>
                </div>

                {isActive && (
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      {hasStock && (
                        <button
                          type="button"
                          onClick={async () => {
                            triggerHaptic();
                            await adjustMedicationStock([med.id], -1);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-bold"
                        >
                          <Minus size={11} /> 1
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic();
                          setRefillTargetId((prev) => (prev === med.id ? null : med.id));
                          setRefillAmount('10');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-semantic-accent-soft text-[11px] font-bold"
                      >
                        <RefreshCw size={11} /> {isEn ? 'Refill / Set Stock' : '리필 · 잔여 보충'}
                      </button>
                    </div>
                  </div>
                )}

                {refillTargetId === med.id && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="number"
                      min={1}
                      value={refillAmount}
                      onChange={(e) => setRefillAmount(e.target.value)}
                      aria-label={isEn ? 'Refill quantity' : '보충 수량'}
                      className="w-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => handleRefillSubmit(med)}
                      className="px-3 py-1.5 rounded-lg bg-semantic-accent text-xs font-bold"
                    >
                      {isEn ? 'Apply' : '적용'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setRefillTargetId(null)}
                      className="px-2 py-1.5 rounded-lg text-xs font-bold text-slate-500"
                    >
                      {isEn ? 'Cancel' : '취소'}
                    </button>
                  </div>
                )}
              </SurfaceCard>
            );
          })}
        </div>
      )}

      <AddMedicationInline
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        conditionId={conditionId}
        onAdded={() => {
          setShowAddModal(false);
          showToast(isEn ? 'Medication linked to condition.' : '질병에 약물이 등록되었습니다.', {
            variant: 'success',
          });
        }}
      />
    </div>
  );
};

export default ConditionMedList;
