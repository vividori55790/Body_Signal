import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { format } from 'date-fns';
import { History, X } from 'lucide-react';
import { DiagnosticRevision, PainLogRevision, RevisionReason } from '../types/health';
import { useModalBackHandler } from '../utils/modalBackStack';

export interface RevisionTimelineModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  currentSummary: string;
  revisions: Array<PainLogRevision | DiagnosticRevision>;
  isEn?: boolean;
}

function getReasonLabel(reason: RevisionReason | undefined, isEn: boolean): string {
  switch (reason) {
    case 'reassign_condition':
      return isEn ? 'Condition Reassigned' : '질병 귀속 변경';
    case 'post_med_eval':
      return isEn ? 'Post-Medication Log' : '복약 후 경과 기록';
    case 'soft_delete':
      return isEn ? 'Archived / Deleted' : '소프트 삭제';
    case 'restore':
      return isEn ? 'Restored' : '복원';
    default:
      return isEn ? 'Edited' : '내용 수정';
  }
}

function formatRevisionPrevious(
  rev: PainLogRevision | DiagnosticRevision,
  isEn: boolean
): string[] {
  const prev = rev.previous;
  const lines: string[] = [];
  if ('intensity' in prev) {
    lines.push(isEn ? `Score: ${prev.intensity}/10` : `강도: ${prev.intensity}/10`);
    if (prev.medication) {
      lines.push(isEn ? `Med: ${prev.medication}` : `약물: ${prev.medication}`);
    }
    if (prev.notes) {
      lines.push(isEn ? `Note: "${prev.notes}"` : `메모: "${prev.notes}"`);
    }
  } else if ('diagnosisName' in prev) {
    lines.push(isEn ? `Title: ${prev.diagnosisName}` : `항목: ${prev.diagnosisName}`);
    if (prev.hospitalName) {
      lines.push(isEn ? `Clinic: ${prev.hospitalName}` : `병원: ${prev.hospitalName}`);
    }
    if (prev.claimStatus) {
      lines.push(isEn ? `Claim: ${prev.claimStatus}` : `실손 상태: ${prev.claimStatus}`);
    }
  }
  return lines;
}

/**
 * Transparent append-only revision audit modal for PainLog and DiagnosticRecord (v3.0.0 [10-4]).
 */
export const RevisionTimelineModal: React.FC<RevisionTimelineModalProps> = ({
  isOpen,
  onClose,
  title,
  currentSummary,
  revisions,
  isEn = false,
}) => {
  useModalBackHandler(isOpen, onClose);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const sorted = [...revisions].reverse();

  const modal = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[9990] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[82vh] overflow-y-auto rounded-2xl surface-card-elevated p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="p-1.5 rounded-lg bg-semantic-accent-soft shrink-0">
              <History size={16} />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 truncate">
                {title}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isEn
                  ? `${revisions.length} recorded revision(s)`
                  : `총 ${revisions.length}건의 수정 이력 보존`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : '닫기'}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X size={18} />
          </button>
        </div>

        <div className="rounded-xl bg-semantic-accent-soft border border-[var(--accent-ring)] p-3 text-xs space-y-0.5">
          <span className="text-[10px] font-extrabold uppercase tracking-wider opacity-80 block">
            {isEn ? 'Current Snapshot' : '현재 상태'}
          </span>
          <p className="font-bold text-slate-800 dark:text-slate-100">{currentSummary}</p>
        </div>

        {sorted.length === 0 ? (
          <p className="text-xs text-center text-slate-400 py-4">
            {isEn ? 'No edits recorded yet (original entry).' : '아직 수정 이력이 없는 원본 기록입니다.'}
          </p>
        ) : (
          <ol className="space-y-2.5 border-l-2 border-slate-200 dark:border-slate-700 pl-3.5 ml-1">
            {sorted.map((rev, idx) => {
              const details = formatRevisionPrevious(rev, isEn);
              let formattedDate = rev.editedAt;
              try {
                formattedDate = format(new Date(rev.editedAt), 'yyyy-MM-dd HH:mm');
              } catch {
                // keep raw ISO string
              }
              return (
                <li
                  key={`${rev.editedAt}-${idx}`}
                  className="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/70 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                      {getReasonLabel(rev.reason, isEn)}
                    </span>
                    <span className="text-[10px] text-slate-400 font-medium">{formattedDate}</span>
                  </div>
                  <p className="text-[10px] font-bold text-slate-400 pt-0.5">
                    {isEn ? 'Previous values:' : '변경 직전 스냅샷:'}
                  </p>
                  <ul className="space-y-0.5 text-[11px] text-slate-700 dark:text-slate-300">
                    {details.map((line, i) => (
                      <li key={i}>• {line}</li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
};

export default RevisionTimelineModal;
