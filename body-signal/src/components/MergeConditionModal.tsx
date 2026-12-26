import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, GitMerge, X } from 'lucide-react';
import { Condition } from '../types/health';
import { useModalBackHandler } from '../utils/modalBackStack';

export interface MergeConditionModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceCondition: Condition;
  candidateTargets: Condition[];
  logCount: number;
  diagnosticCount: number;
  onConfirmMerge: (targetConditionId: string) => Promise<void>;
  isEn?: boolean;
}

/**
 * Condition Merge Modal (v3.0.0 [10-4]):
 * Merges an initial/tentative condition into a confirmed target condition,
 * migrating all logs, diagnostics, diary links, and medication links with full revision audit.
 */
export const MergeConditionModal: React.FC<MergeConditionModalProps> = ({
  isOpen,
  onClose,
  sourceCondition,
  candidateTargets,
  logCount,
  diagnosticCount,
  onConfirmMerge,
  isEn = false,
}) => {
  const [selectedTargetId, setSelectedTargetId] = useState<string>(
    () => candidateTargets[0]?.id || ''
  );
  const [isMerging, setIsMerging] = useState(false);

  useModalBackHandler(isOpen, () => {
    if (!isMerging) onClose();
  });

  useEffect(() => {
    if (!isOpen) return;
    setSelectedTargetId(candidateTargets[0]?.id || '');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isMerging) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, candidateTargets, isMerging, onClose]);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    if (!selectedTargetId || isMerging) return;
    setIsMerging(true);
    try {
      await onConfirmMerge(selectedTargetId);
      onClose();
    } finally {
      setIsMerging(false);
    }
  };

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Merge Condition' : '질병 기록 병합'}
      className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={() => !isMerging && onClose()}
    >
      <div
        className="w-full max-w-md rounded-2xl surface-card-elevated p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-semantic-accent-soft">
              <GitMerge size={16} />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                {isEn ? 'Merge into Another Condition' : '다른 질병으로 기록 병합'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {sourceCondition.label} ({sourceCondition.bodyPart})
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isMerging}
            onClick={onClose}
            aria-label={isEn ? 'Close' : '닫기'}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X size={18} />
          </button>
        </div>

        {candidateTargets.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            {isEn
              ? 'Create or keep another active condition first to merge these records into it.'
              : '병합할 대상이 될 다른 추적 중인 질병이 없습니다. 먼저 대상 질병을 등록해 주세요.'}
          </p>
        ) : (
          <>
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-600 dark:text-slate-300">
                {isEn ? 'Destination Condition' : '병합 대상 질병 선택'}
              </label>
              <select
                aria-label={isEn ? 'Destination Condition' : '병합 대상 질병 선택'}
                value={selectedTargetId}
                onChange={(e) => setSelectedTargetId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-xs font-bold"
              >
                {candidateTargets.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} ({c.bodyPart})
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <div className="space-y-1">
                <p className="font-bold">
                  {isEn
                    ? `${logCount} symptom log(s), ${diagnosticCount} diagnostic record(s), and linked medications will move to the destination condition.`
                    : `증상 기록 ${logCount}건, 진료·진단서 ${diagnosticCount}건 및 연결 약물이 선택한 질병으로 이동합니다.`}
                </p>
                <p className="opacity-85">
                  {isEn
                    ? 'The original condition is archived as merged, and all modification revisions & hashes remain preserved.'
                    : '원본 질병은 병합 보관 처리되며, 모든 변경 이력(Revision)과 로컬 무결성 해시는 그대로 보존됩니다.'}
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isMerging}
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-500"
              >
                {isEn ? 'Cancel' : '취소'}
              </button>
              <button
                type="button"
                disabled={!selectedTargetId || isMerging}
                onClick={handleConfirm}
                className="px-4 py-2 rounded-xl bg-semantic-accent text-xs font-bold shadow-sm disabled:opacity-50"
              >
                {isMerging
                  ? isEn
                    ? 'Merging...'
                    : '병합 중...'
                  : isEn
                  ? 'Confirm Merge'
                  : '병합 실행'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};

export default MergeConditionModal;
