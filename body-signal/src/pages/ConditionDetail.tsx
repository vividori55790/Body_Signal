import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Activity,
  Archive,
  ArchiveRestore,
  Calendar,
  Edit3,
  PlusCircle,
  X,
  Save,
  Pill,
  FileCheck2,
  Stethoscope,
  Copy,
  Check,
  AlertTriangle,
  GitMerge,
  History,
  FileText,
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import { format } from 'date-fns';
import { useHealth } from '../context/HealthContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { DiagnosticRevision, PainLogRevision } from '../types/health';
import { triggerHaptic } from '../utils/native';
import { copySensitiveText } from '../utils/clipboard';
import { calculateInsuranceClaimStatus } from '../utils/insurance';
import { parseLocalDate } from '../utils/dateUtils';
import ConditionMedList from '../components/ConditionMedList';
import RevisionTimelineModal from '../components/RevisionTimelineModal';
import MergeConditionModal from '../components/MergeConditionModal';
import { EmptyState, PageShell, SectionHeader, SurfaceCard } from '../components/ui';

const CLIPBOARD_CLEAR_MS = 60_000;

export const ConditionDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    conditions,
    logs,
    diagnosticRecords,
    updateCondition,
    archiveCondition,
    mergeCondition,
  } = useHealth();
  const {
    resolvedLanguage,
    t,
    deactivateMedicationsForCondition,
    migrateMedicationCondition,
  } = useSettings();
  const { showToast } = useToast();
  const isEn = resolvedLanguage === 'en';

  const condition = conditions.find((c) => c.id === id);

  const conditionDiagnostics = useMemo(() => {
    return diagnosticRecords
      .filter((d) => d.conditionId === id)
      .sort((a, b) => b.diagnosisDate.localeCompare(a.diagnosisDate));
  }, [diagnosticRecords, id]);

  const mergeTargets = useMemo(
    () => conditions.filter((c) => c.id !== id && !c.isArchived && !c.mergedIntoConditionId),
    [conditions, id]
  );

  const [isEditing, setIsEditing] = useState(false);
  const [editLabel, setEditLabel] = useState('');
  const [editBodyPart, setEditBodyPart] = useState('');
  const [editOnsetDate, setEditOnsetDate] = useState('');
  const [editError, setEditError] = useState('');
  const [showDoctorSummary, setShowDoctorSummary] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [isMergeOpen, setIsMergeOpen] = useState(false);
  const [consultNoteDraft, setConsultNoteDraft] = useState(() => condition?.consultNotes || '');
  const [isSavingConsultNote, setIsSavingConsultNote] = useState(false);
  const [revisionModalState, setRevisionModalState] = useState<{
    title: string;
    currentSummary: string;
    revisions: Array<PainLogRevision | DiagnosticRevision>;
  } | null>(null);

  const clipboardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setConsultNoteDraft(condition?.consultNotes || '');
  }, [condition?.id, condition?.consultNotes]);

  useEffect(() => {
    return () => {
      if (clipboardTimerRef.current) {
        clearTimeout(clipboardTimerRef.current);
      }
    };
  }, []);

  const conditionLogs = useMemo(() => {
    return logs
      .filter((l) => l.conditionId === id)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [logs, id]);

  const chartData = useMemo(() => {
    return [...conditionLogs].reverse().map((l) => {
      const dt = new Date(l.date);
      return {
        timestamp: dt.getTime(),
        dateKey: format(dt, 'yyyy-MM-dd'),
        date: format(dt, 'M/d'),
        fullDate: format(dt, isEn ? 'yyyy-MM-dd h:mm a' : 'yyyy-MM-dd a h:mm'),
        intensity: l.intensity,
        medication: l.medication || '',
        note: l.notes || '',
      };
    });
  }, [conditionLogs, isEn]);

  const diagnosticMilestones = useMemo(() => {
    const grouped = new Map<string, typeof conditionDiagnostics>();
    for (const rec of [...conditionDiagnostics].reverse()) {
      const existing = grouped.get(rec.diagnosisDate) || [];
      existing.push(rec);
      grouped.set(rec.diagnosisDate, existing);
    }
    return Array.from(grouped.entries()).map(([dateStr, records]) => {
      const dt = parseLocalDate(dateStr, 12) || new Date(dateStr);
      return {
        dateStr,
        shortLabel: format(dt, 'M/d'),
        timestamp: dt.getTime(),
        records,
      };
    });
  }, [conditionDiagnostics]);

  const chartDomain = useMemo<[number, number] | ['auto', 'auto']>(() => {
    const timestamps = [
      ...chartData.map((d) => d.timestamp),
      ...diagnosticMilestones.map((m) => m.timestamp),
    ].filter((n) => Number.isFinite(n));
    if (timestamps.length === 0) return ['auto', 'auto'];
    const minTs = Math.min(...timestamps);
    const maxTs = Math.max(...timestamps);
    const pad = Math.max(21_600_000, Math.round((maxTs - minTs) * 0.06));
    return [minTs - pad, maxTs + pad];
  }, [chartData, diagnosticMilestones]);

  const doctorSummary = useMemo(() => {
    if (!condition) return null;
    const chrono = [...conditionLogs].reverse();
    const first = chrono[0] || null;
    const latest = chrono[chrono.length - 1] || null;
    const painDelta =
      first && latest && chrono.length >= 2 ? first.intensity - latest.intensity : null;
    const avgVal = conditionLogs.length
      ? Number(
          (conditionLogs.reduce((sum, l) => sum + l.intensity, 0) / conditionLogs.length).toFixed(1)
        )
      : 0;
    const maxVal = conditionLogs.length ? Math.max(...conditionLogs.map((l) => l.intensity)) : 0;
    const minVal = conditionLogs.length ? Math.min(...conditionLogs.map((l) => l.intensity)) : 0;

    const collectUnique = (pick: (l: (typeof conditionLogs)[number]) => string[] | undefined) =>
      Array.from(new Set(conditionLogs.flatMap((l) => pick(l) || []).filter(Boolean)));

    const qualities = collectUnique((l) => l.painQuality);
    const triggers = collectUnique((l) => l.triggers);
    const reliefFactors = collectUnique((l) => l.reliefFactors);
    const redFlags = collectUnique((l) => l.redFlags);
    const medications = Array.from(
      new Set(conditionLogs.map((l) => l.medication?.trim()).filter((m): m is string => Boolean(m)))
    );

    const medEvaluated = conditionLogs.filter(
      (l) => typeof l.postMedIntensity === 'number' && Boolean(l.medication?.trim())
    );
    const avgMedRelief =
      medEvaluated.length > 0
        ? Number(
            (
              medEvaluated.reduce(
                (sum, l) => sum + (l.intensity - (l.postMedIntensity ?? l.intensity)),
                0
              ) / medEvaluated.length
            ).toFixed(1)
          )
        : null;

    const lines = [
      isEn
        ? `[Self-Log Visit Summary] ${condition.label} (${condition.bodyPart})`
        : `[자가 기록 요약] ${condition.label} (${condition.bodyPart})`,
      isEn
        ? `- Status: ${condition.isArchived ? 'Archived (Logging Ended)' : 'Active Tracking'} · Onset: ${condition.onsetDate}`
        : `- 상태: ${condition.isArchived ? '기록 종료(보관)' : '추적 기록 중'} · 시작일: ${condition.onsetDate}`,
      conditionLogs.length > 0
        ? isEn
          ? `- ${conditionLogs.length} logs | Mean NRS ${avgVal} (Min ${minVal} / Max ${maxVal})`
          : `- 총 ${conditionLogs.length}회 기록 | 평균 점수 ${avgVal} (최저 ${minVal} / 최고 ${maxVal})`
        : isEn
        ? '- No symptom logs recorded yet.'
        : '- 아직 증상 기록이 없습니다.',
      first && latest
        ? isEn
          ? `- Score Trend: First ${first.intensity}/10 (${format(new Date(first.date), 'yyyy-MM-dd')}) → Latest ${latest.intensity}/10 (${format(new Date(latest.date), 'yyyy-MM-dd')})${
              painDelta !== null
                ? painDelta > 0
                  ? ` (-${painDelta} lower)`
                  : painDelta < 0
                  ? ` (+${Math.abs(painDelta)} higher)`
                  : ' (no change)'
                : ''
            }`
          : `- 자가 기록 추이: 최초 ${first.intensity}/10 (${format(new Date(first.date), 'yyyy.M.d')}) → 최근 ${latest.intensity}/10 (${format(new Date(latest.date), 'yyyy.M.d')})${
              painDelta !== null
                ? painDelta > 0
                  ? ` (-${painDelta}점 하락)`
                  : painDelta < 0
                  ? ` (+${Math.abs(painDelta)}점 상승)`
                  : ' (변동 없음)'
                : ''
            }`
        : '',
      qualities.length
        ? isEn
          ? `- Symptom Quality: ${qualities.join(', ')}`
          : `- 증상 양상: ${qualities.join(', ')}`
        : '',
      triggers.length
        ? isEn
          ? `- Triggers: ${triggers.join(', ')}`
          : `- 악화/유발 요인: ${triggers.join(', ')}`
        : '',
      reliefFactors.length
        ? isEn
          ? `- Relief Factors: ${reliefFactors.join(', ')}`
          : `- 완화 요인: ${reliefFactors.join(', ')}`
        : '',
      redFlags.length
        ? isEn
          ? `- Noted Warning Signs: ${redFlags.join(', ')}`
          : `- 체크한 주의 증상: ${redFlags.join(', ')}`
        : '',
      medications.length
        ? isEn
          ? `- Recorded Medications: ${medications.join(', ')}${
              avgMedRelief !== null
                ? ` (Mean post-med score delta ${avgMedRelief > 0 ? `-${avgMedRelief}` : avgMedRelief})`
                : ''
            }`
          : `- 기록된 복용 약물: ${medications.join(', ')}${
              avgMedRelief !== null
                ? ` (복약 후 평균 점수 변화 ${avgMedRelief > 0 ? `-${avgMedRelief}` : avgMedRelief})`
                : ''
            }`
        : '',
      condition.consultNotes?.trim()
        ? isEn
          ? `- Consultation Notes: ${condition.consultNotes.trim()}`
          : `- 진료 중 메모: ${condition.consultNotes.trim()}`
        : '',
      conditionDiagnostics.length
        ? isEn
          ? `- Linked Visit/Exam Records: ${conditionDiagnostics
              .map((d) => `${d.diagnosisDate} ${d.hospitalName} (${d.diagnosisName})`)
              .join(' / ')}`
          : `- 관련 진료·진단 기록: ${conditionDiagnostics
              .map((d) => `${d.diagnosisDate} ${d.hospitalName} (${d.diagnosisName})`)
              .join(' / ')}`
        : '',
    ].filter(Boolean);

    return {
      first,
      latest,
      painDelta,
      avgVal,
      maxVal,
      minVal,
      qualities,
      triggers,
      reliefFactors,
      redFlags,
      medications,
      avgMedRelief,
      plainText: lines.join('\n'),
    };
  }, [condition, conditionLogs, conditionDiagnostics, isEn]);

  if (!condition) {
    return (
      <PageShell title={t('conditionNotFound')} backTo={() => navigate('/')} backLabel={t('goHome')}>
        <EmptyState
          title={t('conditionNotFound')}
          action={
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-4 py-2 rounded-xl bg-semantic-accent text-xs font-bold"
            >
              {t('goHome')}
            </button>
          }
        />
      </PageShell>
    );
  }

  const lastLog = conditionLogs[0];
  const avgIntensity = conditionLogs.length
    ? (conditionLogs.reduce((a, b) => a + b.intensity, 0) / conditionLogs.length).toFixed(1)
    : '0';

  const handleSaveEdit = async () => {
    if (!editLabel.trim() || !editBodyPart.trim() || !editOnsetDate) {
      setEditError(t('fillAllConditionFields'));
      return;
    }
    triggerHaptic();
    const success = await updateCondition(condition.id, {
      label: editLabel.trim(),
      bodyPart: editBodyPart.trim(),
      onsetDate: editOnsetDate,
    });
    if (success) {
      setIsEditing(false);
      setEditError('');
      showToast(isEn ? 'Condition details updated.' : '질병 정보가 수정되었습니다.', {
        variant: 'success',
      });
    }
  };

  const handleToggleArchive = async () => {
    triggerHaptic();
    const nextArchived = !condition.isArchived;
    const ok = await archiveCondition(condition.id, nextArchived);
    if (!ok) return;
    if (nextArchived) {
      const remainingActiveIds = conditions
        .filter((c) => !c.isArchived && c.id !== condition.id)
        .map((c) => c.id);
      await deactivateMedicationsForCondition(condition.id, undefined, remainingActiveIds);
      showToast(
        isEn
          ? 'Condition archived (logging ended). Past logs remain preserved.'
          : '기록 종료(보관)로 전환했습니다. 과거 기록은 영구 보존됩니다.',
        { variant: 'info' }
      );
    } else {
      showToast(isEn ? 'Condition tracking resumed.' : '질병 추적을 다시 시작했습니다.', {
        variant: 'success',
      });
    }
  };

  const handleCopySummaryProtected = async () => {
    if (!doctorSummary) return;
    triggerHaptic();
    try {
      const res = await copySensitiveText(doctorSummary.plainText, {
        ttlMs: CLIPBOARD_CLEAR_MS,
        label: 'Bignal Doctor Summary',
      });
      if (!res.success) {
        throw new Error('Clipboard unavailable');
      }
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2500);
      showToast(
        res.sensitiveMarked
          ? isEn
            ? 'Summary copied privately (hidden from clipboard history, clears in 60s).'
            : '요약이 보안 복사되었습니다 (클립보드 히스토리 제외, 60초 후 자동 비움).'
          : isEn
          ? 'Summary copied. Plaintext may stay in OS clipboard history (auto-clears in 60s).'
          : '요약이 복사되었습니다. OS 클립보드 평문 잔류에 주의하세요 (60초 후 자동 비움).',
        { variant: 'warning', durationMs: 4500 }
      );
      if (!res.sensitiveMarked) {
        if (clipboardTimerRef.current) clearTimeout(clipboardTimerRef.current);
        clipboardTimerRef.current = setTimeout(() => {
          clipboardTimerRef.current = null;
          navigator.clipboard?.writeText('').catch(() => {});
        }, CLIPBOARD_CLEAR_MS);
      }
    } catch {
      setCopiedSummary(false);
      showToast(
        isEn ? 'Could not copy to clipboard.' : '클립보드 복사에 실패했습니다.',
        { variant: 'error' }
      );
    }
  };

  const handleSaveConsultNote = async () => {
    if (isSavingConsultNote) return;
    setIsSavingConsultNote(true);
    triggerHaptic();
    try {
      const ok = await updateCondition(condition.id, {
        consultNotes: consultNoteDraft.trim() || undefined,
      });
      if (ok) {
        showToast(isEn ? 'Consultation note saved.' : '진료 중 메모가 저장되었습니다.', {
          variant: 'success',
        });
      }
    } finally {
      setIsSavingConsultNote(false);
    }
  };

  const handleConfirmMerge = async (targetConditionId: string) => {
    const ok = await mergeCondition(condition.id, targetConditionId);
    if (!ok) return;
    await migrateMedicationCondition(condition.id, targetConditionId);
    showToast(
      isEn
        ? 'Condition records and medications merged cleanly.'
        : '질병 기록과 연결 약물을 병합했습니다.',
      { variant: 'success' }
    );
    navigate(`/condition/${targetConditionId}`, { replace: true });
  };

  return (
    <PageShell
      title={condition.label}
      subtitle={`${condition.bodyPart} · ${
        condition.isArchived
          ? isEn
            ? 'Archived (Logging Ended)'
            : '기록 종료(보관)'
          : isEn
          ? 'Active Tracking'
          : '추적 기록 중'
      }`}
      backTo={() => navigate('/')}
      backLabel={t('back')}
      headerActions={
        <>
          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              setShowDoctorSummary((prev) => !prev);
            }}
            className={showDoctorSummary ? 'ui-btn-primary min-h-[2.25rem] py-1.5 px-3' : 'ui-btn-secondary min-h-[2.25rem] py-1.5 px-3 text-semantic-accent'}
          >
            <Stethoscope size={14} />
            {isEn ? 'Visit View' : '진료 보기'}
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              setEditLabel(condition.label);
              setEditBodyPart(condition.bodyPart);
              setEditOnsetDate(condition.onsetDate || '');
              setEditError('');
              setIsEditing(true);
            }}
            className="p-2 rounded-xl text-slate-500 hover:text-semantic-accent"
            aria-label={isEn ? 'Edit condition info' : '질병 정보 수정'}
          >
            <Edit3 size={17} />
          </button>
        </>
      }
    >
      {/* Edit Modal */}
      {isEditing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <SurfaceCard variant="elevated" padding="lg" className="w-full max-w-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">{t('editConditionInfo')}</h3>
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 font-bold mb-1 uppercase">
                  {t('conditionLabel')}
                </label>
                <input
                  type="text"
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 font-bold"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-bold mb-1 uppercase">
                  {t('bodyPart')}
                </label>
                <input
                  type="text"
                  value={editBodyPart}
                  onChange={(e) => setEditBodyPart(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 font-bold"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-bold mb-1 uppercase">
                  {t('onsetDate')}
                </label>
                <input
                  type="date"
                  value={editOnsetDate}
                  onChange={(e) => setEditOnsetDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2.5 font-bold"
                />
              </div>
              {editError && <p className="text-rose-500 font-bold">{editError}</p>}
            </div>

            <button
              type="button"
              onClick={handleSaveEdit}
              className="w-full py-2.5 rounded-xl bg-semantic-accent font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm"
            >
              <Save size={14} /> {t('save')}
            </button>
          </SurfaceCard>
        </div>
      )}

      {/* Condition Management Action Bar (Archive/Resume + Merge) */}
      <div className="auto-grid-2">
        <button
          type="button"
          onClick={handleToggleArchive}
          className="ui-btn-secondary"
        >
          {condition.isArchived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
          <span>
            {condition.isArchived
              ? isEn
                ? 'Resume Tracking'
                : '기록 다시 시작'
              : isEn
              ? 'End Logging (Archive)'
              : '기록 종료 (보관)'}
          </span>
        </button>

        {!condition.mergedIntoConditionId && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              setIsMergeOpen(true);
            }}
            className="ui-btn-secondary !bg-[var(--accent-soft)] !border-[var(--accent-ring)] text-semantic-accent"
          >
            <GitMerge size={14} />
            <span>{isEn ? 'Merge Condition' : '다른 질병으로 병합'}</span>
          </button>
        )}
      </div>

      {showDoctorSummary && doctorSummary && (
        <section
          aria-label="진료 시 참고용 자가 기록 요약"
          className="rounded-3xl bg-slate-900 text-white p-5 shadow-lg border border-slate-700 space-y-4"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-700/80 pb-3">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-teal-300">
                <Stethoscope size={14} />
                {isEn ? 'Self-Log Visit Summary' : '진료 시 빠른 보기 · 자가 기록 요약'}
              </div>
              <h2 className="text-xl font-extrabold mt-1">
                {condition.label}{' '}
                <span className="text-sm font-semibold text-slate-300">· {condition.bodyPart}</span>
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                {isEn
                  ? `Onset ${condition.onsetDate} · ${
                      condition.isArchived ? 'Archived (Logging Ended)' : 'Active'
                    } · ${conditionLogs.length} logs`
                  : `시작일 ${condition.onsetDate} · ${
                      condition.isArchived ? '기록 종료(보관)' : '추적 기록 중'
                    } · 총 ${conditionLogs.length}회 기록`}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopySummaryProtected}
              className="shrink-0 flex items-center gap-1 rounded-xl bg-teal-600 hover:bg-teal-500 px-3 py-1.5 text-xs font-bold text-white transition-colors"
            >
              {copiedSummary ? <Check size={14} /> : <Copy size={14} />}
              {copiedSummary ? (isEn ? 'Copied (60s)' : '복사됨(60초)') : isEn ? 'Copy' : '요약 복사'}
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-2xl bg-slate-800/90 p-3">
              <div className="text-[11px] text-slate-400">
                {isEn ? 'First → Latest' : '최초 → 최근'}
              </div>
              <div className="text-base font-extrabold mt-0.5 tabular-nums">
                {doctorSummary.first && doctorSummary.latest
                  ? `${doctorSummary.first.intensity} → ${doctorSummary.latest.intensity}`
                  : '-'}
              </div>
            </div>
            <div className="rounded-2xl bg-slate-800/90 p-3">
              <div className="text-[11px] text-slate-400">
                {isEn ? 'Score Delta' : '점수 변화'}
              </div>
              <div
                className={`text-base font-extrabold mt-0.5 tabular-nums ${
                  doctorSummary.painDelta === null
                    ? 'text-slate-300'
                    : doctorSummary.painDelta > 0
                    ? 'text-emerald-400'
                    : doctorSummary.painDelta < 0
                    ? 'text-rose-400'
                    : 'text-slate-200'
                }`}
              >
                {doctorSummary.painDelta === null
                  ? isEn
                    ? 'Single Log'
                    : '단일 기록'
                  : doctorSummary.painDelta > 0
                  ? isEn
                    ? `-${doctorSummary.painDelta} lower`
                    : `-${doctorSummary.painDelta} 하락`
                  : doctorSummary.painDelta < 0
                  ? isEn
                    ? `+${Math.abs(doctorSummary.painDelta)} higher`
                    : `+${Math.abs(doctorSummary.painDelta)} 상승`
                  : isEn
                  ? 'Stable'
                  : '변동 없음'}
              </div>
            </div>
            <div className="rounded-2xl bg-slate-800/90 p-3">
              <div className="text-[11px] text-slate-400">
                {isEn ? 'Mean / Peak' : '평균 / 최고'}
              </div>
              <div className="text-base font-extrabold mt-0.5 tabular-nums">
                {doctorSummary.avgVal} / {doctorSummary.maxVal}
              </div>
            </div>
          </div>

          <div className="space-y-2 text-xs text-slate-200">
            {doctorSummary.redFlags.length > 0 && (
              <div className="flex items-start gap-2 rounded-2xl bg-rose-950/70 border border-rose-700/60 p-3 text-rose-100">
                <AlertTriangle size={15} className="shrink-0 mt-0.5 text-rose-400" />
                <div>
                  <span className="font-bold">
                    {isEn ? 'Noted Warning Signs: ' : '체크한 주의 증상: '}
                  </span>
                  {doctorSummary.redFlags.join(', ')}
                </div>
              </div>
            )}
            {doctorSummary.qualities.length > 0 && (
              <div>
                <span className="font-bold text-slate-400">{isEn ? 'Quality: ' : '증상 양상: '}</span>
                {doctorSummary.qualities.join(', ')}
              </div>
            )}
            {doctorSummary.triggers.length > 0 && (
              <div>
                <span className="font-bold text-slate-400">
                  {isEn ? 'Triggers: ' : '유발/악화 요인: '}
                </span>
                {doctorSummary.triggers.join(', ')}
              </div>
            )}
            {doctorSummary.reliefFactors.length > 0 && (
              <div>
                <span className="font-bold text-slate-400">
                  {isEn ? 'Relief Factors: ' : '완화 요인: '}
                </span>
                {doctorSummary.reliefFactors.join(', ')}
              </div>
            )}
            {doctorSummary.medications.length > 0 && (
              <div>
                <span className="font-bold text-slate-400">
                  {isEn ? 'Recorded Medications: ' : '기록된 복용 약물: '}
                </span>
                {doctorSummary.medications.join(', ')}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Condition Timeline & Diagnosis Overview */}
      <SurfaceCard padding="sm" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-[11px] font-extrabold text-slate-600 dark:text-slate-300 uppercase">
            <Calendar size={13} className="text-semantic-accent" />
            {isEn ? 'Onset & Diagnosis Dates' : '발병일 · 진단 이력'}
          </span>
          <span className="text-[11px] font-semibold text-slate-400">
            {isEn ? `Onset ${condition.onsetDate}` : `시작일 ${condition.onsetDate}`}
          </span>
        </div>

        {conditionDiagnostics.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {conditionDiagnostics.map((rec) => (
              <button
                key={rec.id}
                type="button"
                onClick={() => {
                  triggerHaptic();
                  navigate('/diagnostics');
                }}
                className="w-full flex flex-wrap items-center gap-x-1.5 gap-y-0.5 px-3 py-2 rounded-xl bg-semantic-accent-soft border border-[var(--accent-ring)] text-fluid-meta font-bold text-left transition-colors"
              >
                <FileCheck2 size={13} className="shrink-0" />
                <span className="whitespace-nowrap tabular-nums">{rec.diagnosisDate}</span>
                <span className="opacity-70">·</span>
                <span>{rec.diagnosisName}</span>
                {rec.hospitalName && (
                  <span className="font-semibold opacity-80">({rec.hospitalName})</span>
                )}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>
              {isEn
                ? 'No visit or diagnosis date recorded for this condition yet.'
                : '아직 이 질병에 연결된 진료·진단일이 없습니다.'}
            </span>
            <button
              type="button"
              onClick={() => {
                triggerHaptic();
                navigate('/entry', {
                  state: { selectedConditionId: condition.id, includeDiagnostic: true },
                });
              }}
              className="font-bold text-semantic-accent shrink-0 ml-2"
            >
              {isEn ? '+ Add Record' : '+ 진료 등록'}
            </button>
          </div>
        )}
      </SurfaceCard>

      {/* Key Stats Grid */}
      <div className="grid grid-cols-2 gap-3">
        <SurfaceCard className="text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase">
            {t('currentPainLevel')}
          </span>
          <div
            className={`mt-1 text-3xl font-black ${
              (lastLog?.intensity ?? 0) >= 8
                ? 'text-rose-500'
                : (lastLog?.intensity ?? 0) >= 5
                ? 'text-amber-500'
                : 'text-emerald-500'
            }`}
          >
            {lastLog ? lastLog.intensity : '-'}
            <span className="text-xs font-normal text-slate-400">/10</span>
          </div>
        </SurfaceCard>

        <SurfaceCard className="text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase">
            {t('cumulativeAvgPain')}
          </span>
          <div className="mt-1 text-3xl font-black text-slate-700 dark:text-slate-200">
            {avgIntensity}
          </div>
        </SurfaceCard>
      </div>

      {/* Chronological Self-Log & Diagnosis Timeline Chart */}
      {chartData.length > 0 ? (
        <SurfaceCard className="space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-300">
              <Activity size={16} className="text-semantic-accent" />
              {isEn ? 'Self-Log Trend Chart' : '자가 기록 추이 차트'}
            </span>
            <div className="flex items-center gap-1.5">
              {diagnosticMilestones.length > 0 && (
                <span className="inline-flex items-center gap-1 text-[10px] bg-semantic-accent-soft border border-[var(--accent-ring)] px-2 py-0.5 rounded-full font-bold">
                  <span className="w-2.5 border-t-2 border-dashed border-current inline-block" />
                  {isEn ? 'Visit / Dx' : '진료·진단일'}
                </span>
              )}
              <span className="text-[10px] text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full font-bold">
                {isEn ? `${chartData.length} logs` : `총 ${chartData.length}건`}
              </span>
            </div>
          </div>

          <div className="h-48 w-full select-none">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={chartData}
                accessibilityLayer={false}
                margin={{ top: 18, right: 10, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} opacity={0.5} />
                <XAxis
                  dataKey="timestamp"
                  type="number"
                  scale="time"
                  domain={chartDomain}
                  axisLine={false}
                  tickLine={false}
                  tickCount={5}
                  tickFormatter={(ts) => format(new Date(Number(ts)), 'M/d')}
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                />
                <YAxis
                  domain={[0, 10]}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                  width={24}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const pt = payload[0]?.payload as (typeof chartData)[number] | undefined;
                    if (!pt) return null;
                    const dayDiags =
                      diagnosticMilestones.find((m) => m.dateStr === pt.dateKey)?.records || [];
                    return (
                      <div className="rounded-xl bg-slate-900 text-white px-3 py-2 shadow-lg border border-slate-700 text-[11px] space-y-1 max-w-[220px]">
                        <div className="font-bold text-slate-300">{pt.fullDate}</div>
                        <div className="font-extrabold text-emerald-400">
                          {isEn
                            ? `Pain Intensity: NRS ${pt.intensity}/10`
                            : `통증 강도: NRS ${pt.intensity} / 10`}
                        </div>
                        {pt.medication && (
                          <div className="text-blue-300 font-semibold truncate">
                            💊 {pt.medication}
                          </div>
                        )}
                        {pt.note && (
                          <div className="text-slate-300 italic truncate">&ldquo;{pt.note}&rdquo;</div>
                        )}
                        {dayDiags.length > 0 && (
                          <div className="pt-1 border-t border-slate-700 text-teal-300 font-bold">
                            {dayDiags
                              .map((d) => `📋 ${d.diagnosisName}${d.hospitalName ? ` (${d.hospitalName})` : ''}`)
                              .join(' / ')}
                          </div>
                        )}
                      </div>
                    );
                  }}
                />
                {diagnosticMilestones.map((m) => (
                  <ReferenceLine
                    key={m.dateStr}
                    x={m.timestamp}
                    stroke="#0d9488"
                    strokeDasharray="4 3"
                    strokeWidth={1.75}
                    label={{
                      value: `${isEn ? 'Dx' : '진단'} ${m.shortLabel}`,
                      position: 'top',
                      fill: '#0d9488',
                      fontSize: 10,
                      fontWeight: 700,
                    }}
                  />
                ))}
                <Line
                  type="monotone"
                  dataKey="intensity"
                  name={isEn ? 'Score (NRS)' : '자가 점수 (NRS)'}
                  stroke="var(--accent)"
                  strokeWidth={3}
                  dot={{ fill: 'var(--accent)', r: 3 }}
                  activeDot={{ r: 5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </SurfaceCard>
      ) : (
        <EmptyState
          icon={<Activity size={18} />}
          title={isEn ? 'No symptom logs yet' : '표시할 증상 기록이 없습니다'}
          description={
            isEn
              ? 'Record your first observation to start tracking self-log trends.'
              : '첫 증상 기록을 남기면 시간순 자가 기록 추이 차트가 자동으로 표시됩니다.'
          }
        />
      )}

      {/* Condition-Linked Medications Hub (ConditionMedList) */}
      <ConditionMedList conditionId={condition.id} allConditions={conditions} />

      {/* Consultation Notes (진료 중 빠른 메모) */}
      <SurfaceCard className="space-y-2.5">
        <SectionHeader
          title={isEn ? 'Consultation Notes' : '진료 중 빠른 메모'}
          icon={<FileText size={15} />}
          action={
            <button
              type="button"
              disabled={isSavingConsultNote}
              onClick={handleSaveConsultNote}
              className="px-3 py-1 rounded-full bg-semantic-accent text-[11px] font-bold disabled:opacity-50"
            >
              {isEn ? 'Save Note' : '메모 저장'}
            </button>
          }
        />
        <textarea
          rows={3}
          value={consultNoteDraft}
          onChange={(e) => setConsultNoteDraft(e.target.value)}
          placeholder={
            isEn
              ? 'Questions for your next clinic visit, doctor instructions, exam schedules...'
              : '다음 진료 때 물어볼 질문, 의사 안내 사항, 검사 일정 등을 메모하세요...'
          }
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-xs resize-none focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]"
        />
      </SurfaceCard>

      {/* Permanent Logs Archive + Revision Inspection */}
      <div className="space-y-3">
        <SectionHeader
          title={t('logHistoryTitle')}
          count={conditionLogs.length}
          action={
            <button
              type="button"
              onClick={() => {
                triggerHaptic();
                navigate('/entry', { state: { selectedConditionId: condition.id } });
              }}
              className="flex items-center gap-1 rounded-full bg-semantic-accent px-3 py-1.5 text-xs font-bold shadow-sm active:scale-95"
            >
              <PlusCircle size={14} /> {t('quickLog')}
            </button>
          }
        />

        <div className="space-y-2">
          {conditionLogs.slice(0, 15).map((log) => {
            const revCount = log.revisions?.length || 0;
            return (
              <SurfaceCard key={log.id} padding="sm" className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="text-xs font-bold text-slate-600 dark:text-slate-300">
                      {format(new Date(log.date), isEn ? 'yyyy-MM-dd h:mm a' : 'yyyy-MM-dd a h:mm')}
                    </div>
                    {log.medication && (
                      <div className="flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400">
                        <Pill size={12} /> {log.medication}
                      </div>
                    )}
                    {log.reliefFactors && log.reliefFactors.length > 0 && (
                      <div className="text-[11px] font-semibold text-teal-600 dark:text-teal-400">
                        {isEn ? 'Relief: ' : '완화 요인: '}
                        {log.reliefFactors.join(', ')}
                      </div>
                    )}
                    {log.notes && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                        &ldquo;{log.notes}&rdquo;
                      </p>
                    )}
                  </div>

                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-xl font-black text-lg shrink-0 ${
                      log.intensity >= 8
                        ? 'bg-rose-100 dark:bg-rose-950 text-rose-600'
                        : log.intensity >= 5
                        ? 'bg-amber-100 dark:bg-amber-950 text-amber-600'
                        : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-600'
                    }`}
                  >
                    {log.intensity}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-3 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 text-[11px]">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic();
                      setRevisionModalState({
                        title: isEn ? 'Symptom Log Revisions' : '증상 기록 수정 이력',
                        currentSummary: `${format(new Date(log.date), 'yyyy-MM-dd HH:mm')} · ${
                          log.intensity
                        }/10${log.medication ? ` · ${log.medication}` : ''}`,
                        revisions: log.revisions || [],
                      });
                    }}
                    className="inline-flex items-center gap-1 font-bold text-slate-500 hover:text-semantic-accent"
                  >
                    <History size={12} />
                    {isEn ? `History (${revCount})` : `수정 이력 (${revCount})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic();
                      navigate('/entry', { state: { editLogId: log.id } });
                    }}
                    className="inline-flex items-center gap-1 font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white"
                  >
                    <Edit3 size={12} /> {t('editRecord')}
                  </button>
                </div>
              </SurfaceCard>
            );
          })}
        </div>
      </div>

      {/* Linked Diagnostic & Insurance Records */}
      <div className="space-y-3">
        <SectionHeader
          title={isEn ? 'Linked Visit & Diagnostic Records' : '연결된 진료 · 진단서'}
          count={conditionDiagnostics.length}
          icon={<FileCheck2 size={15} />}
          action={
            <button
              type="button"
              onClick={() => {
                triggerHaptic();
                navigate('/entry', {
                  state: { selectedConditionId: condition.id, includeDiagnostic: true },
                });
              }}
              className="text-xs font-bold text-semantic-accent"
            >
              {isEn ? '+ Add Record' : '+ 진료·진단서 추가'}
            </button>
          }
        />

        {conditionDiagnostics.length === 0 ? (
          <EmptyState
            icon={<FileCheck2 size={18} />}
            title={isEn ? 'No linked visit or claim records' : '연결된 진료·진단서 기록이 없습니다'}
          />
        ) : (
          <div className="space-y-2">
            {conditionDiagnostics.map((rec) => {
              const info = calculateInsuranceClaimStatus(
                rec.diagnosisDate,
                rec.claimStatus,
                rec.claimDeadlineYears || 3,
                new Date(),
                resolvedLanguage
              );
              const revCount = rec.revisions?.length || 0;
              return (
                <SurfaceCard key={rec.id} padding="sm" className="space-y-2">
                  <div
                    onClick={() => navigate('/diagnostics')}
                    className="cursor-pointer flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-xs truncate">{rec.diagnosisName}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {rec.diagnosisDate} {rec.hospitalName ? `· ${rec.hospitalName}` : ''}
                      </p>
                      {rec.consultNotes && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                          {rec.consultNotes}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                      {info.badgeText}
                    </span>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-1.5 border-t border-slate-100 dark:border-slate-800/80 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic();
                        setRevisionModalState({
                          title: isEn ? 'Visit Record Revisions' : '진료·진단서 수정 이력',
                          currentSummary: `${rec.diagnosisDate} · ${rec.diagnosisName}${
                            rec.hospitalName ? ` (${rec.hospitalName})` : ''
                          }`,
                          revisions: rec.revisions || [],
                        });
                      }}
                      className="inline-flex items-center gap-1 font-bold text-slate-500 hover:text-semantic-accent"
                    >
                      <History size={12} />
                      {isEn ? `History (${revCount})` : `수정 이력 (${revCount})`}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic();
                        navigate('/entry', { state: { editDiagnosticId: rec.id } });
                      }}
                      className="inline-flex items-center gap-1 font-bold text-slate-500 hover:text-slate-800 dark:hover:text-white"
                    >
                      <Edit3 size={12} /> {t('editRecord')}
                    </button>
                  </div>
                </SurfaceCard>
              );
            })}
          </div>
        )}
      </div>

      {/* Revision Timeline Modal */}
      <RevisionTimelineModal
        isOpen={Boolean(revisionModalState)}
        onClose={() => setRevisionModalState(null)}
        title={revisionModalState?.title || ''}
        currentSummary={revisionModalState?.currentSummary || ''}
        revisions={revisionModalState?.revisions || []}
        isEn={isEn}
      />

      {/* Merge Condition Modal */}
      <MergeConditionModal
        isOpen={isMergeOpen}
        onClose={() => setIsMergeOpen(false)}
        sourceCondition={condition}
        candidateTargets={mergeTargets}
        logCount={conditionLogs.length}
        diagnosticCount={conditionDiagnostics.length}
        onConfirmMerge={handleConfirmMerge}
        isEn={isEn}
      />
    </PageShell>
  );
};

export default ConditionDetailPage;
