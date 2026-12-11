import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  CheckCircle,
  Pill,
  Calendar,
  // Zap,
  FolderPlus,
  BarChart3,
  TrendingDown,
  TrendingUp,
  AlertTriangle,
  Activity,
  Sparkles,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useHealth } from '../context/HealthContext';
import { useSettings } from '../context/SettingsContext';
import { Condition, DiagnosticRecord, PainLog, UNASSIGNED_CONDITION_ID } from '../types/health';
import { triggerHaptic } from '../utils/native';
import { computeTreatmentMetrics } from '../utils/treatmentMetrics';
import { isMedicationLinkedToCondition, isMedicationLowStock } from '../utils/medication';
import { format } from 'date-fns';
import { LineChart, Line, ResponsiveContainer, YAxis } from 'recharts';
import CalendarHeatmap from '../components/CalendarHeatmap';
import QuickPainLogger from '../components/QuickPainLogger';
import DefaultClosedSuggestion from '../components/DefaultClosedSuggestion';
import TrustBadge from '../components/TrustBadge';
import { EmptyState, PageShell, SectionHeader, SurfaceCard } from '../components/ui';
// 1초 급성 통증 입력은 사용자 요청으로 일시 주석 처리함
// import { useAcutePain } from '../context/AcutePainContext';

const DetailedConditionCard: React.FC<{
  condition: Condition;
  logs: PainLog[];
  diagnostics?: DiagnosticRecord[];
  isArchived?: boolean;
}> = ({ condition, logs, diagnostics = [], isArchived = false }) => {
  const navigate = useNavigate();
  const { conditions, updateCondition } = useHealth();
  const { settings, resolvedLanguage, deactivateMedicationsForCondition } = useSettings();
  const isEn = resolvedLanguage === 'en';
  const [isExpanded, setIsExpanded] = useState(false);

  const conditionLogs = logs
    .filter((l) => l.conditionId === condition.id)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const linkedActiveMeds = settings.medicationPresets.filter(
    (p) => p.isActive !== false && isMedicationLinkedToCondition(p, condition.id)
  );
  const lowStockMedCount = linkedActiveMeds.filter(isMedicationLowStock).length;

  const latestDiagnosis = [...diagnostics].sort((a, b) =>
    b.diagnosisDate.localeCompare(a.diagnosisDate)
  )[0];

  const lastLog = conditionLogs[conditionLogs.length - 1];
  const recentThreeLogs = [...conditionLogs].reverse().slice(0, 3);

  const avgIntensity = conditionLogs.length
    ? (conditionLogs.reduce((a, b) => a + b.intensity, 0) / conditionLogs.length).toFixed(1)
    : '0';

  const chartData = conditionLogs
    .map((l) => ({
      date: l.date,
      value: l.intensity,
    }))
    .slice(-10);

  const handleToggleArchive = async (e: React.MouseEvent) => {
    e.stopPropagation();
    triggerHaptic();
    const nextArchived = !isArchived;
    await updateCondition(condition.id, { isArchived: nextArchived });
    if (nextArchived) {
      const remainingActiveIds = conditions
        .filter((c) => !c.isArchived && c.id !== condition.id)
        .map((c) => c.id);
      await deactivateMedicationsForCondition(condition.id, undefined, remainingActiveIds);
    }
  };

  return (
    <SurfaceCard
      variant={isArchived ? 'muted' : 'default'}
      padding="none"
      accentBorder={isExpanded}
      className="overflow-hidden transition-all"
    >
      <div className="p-3.5 flex justify-between items-center gap-2">
        <div
          className="flex-1 min-w-0 pr-1 cursor-pointer hover:opacity-85 transition-opacity"
          onClick={() => {
            triggerHaptic();
            navigate(`/condition/${condition.id}`);
          }}
        >
          <div className="flex items-center gap-1.5 flex-wrap">
            <h3 className="font-extrabold text-sm text-slate-900 dark:text-slate-100 truncate underline-offset-2 hover:underline">
              {condition.label}
            </h3>
            {isArchived && (
              <span className="text-[10px] bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-0.5 rounded-full font-bold shrink-0">
                {condition.mergedIntoConditionId
                  ? isEn
                    ? 'Merged'
                    : '병합됨'
                  : isEn
                  ? 'Archived'
                  : '보관'}
              </span>
            )}
            {!isArchived && linkedActiveMeds.length > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[10px] bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/70 px-1.5 py-0.5 rounded-full font-bold shrink-0">
                <Pill size={10} /> {linkedActiveMeds.length}
              </span>
            )}
            {!isArchived && lowStockMedCount > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[10px] bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 px-1.5 py-0.5 rounded-full font-bold shrink-0">
                <AlertTriangle size={10} />
                {isEn ? 'Low stock' : '약 부족'}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            {condition.bodyPart} ·{' '}
            {isEn
              ? `${conditionLogs.length} logs · Avg ${avgIntensity}`
              : `${conditionLogs.length}건 · 평균 ${avgIntensity}`}
          </p>
          {latestDiagnosis && (
            <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-semantic-accent-soft border border-[var(--accent-ring)] text-[10px] font-bold max-w-full truncate">
              <Calendar size={10} className="shrink-0" />
              <span className="truncate">
                {isEn
                  ? `Dx ${latestDiagnosis.diagnosisDate} · ${latestDiagnosis.diagnosisName}`
                  : `진료 ${latestDiagnosis.diagnosisDate} · ${latestDiagnosis.diagnosisName}`}
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          aria-label={
            isExpanded
              ? isEn
                ? 'Collapse recent logs'
                : '최근 기록 접기'
              : isEn
              ? 'Expand recent logs'
              : '최근 기록 펼치기'
          }
          onClick={() => {
            triggerHaptic();
            setIsExpanded(!isExpanded);
          }}
          className="flex items-center gap-2 text-right shrink-0 p-1.5 -mr-1 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
        >
          {lastLog && (
            <span
              className={`px-2 py-0.5 rounded-lg text-sm font-black tabular-nums ${
                lastLog.intensity >= 8
                  ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                  : lastLog.intensity >= 5
                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {lastLog.intensity}
            </span>
          )}
          <div className="text-slate-400">
            {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </div>
        </button>
      </div>

      {chartData.length > 1 && (
        <div
          onClick={() => {
            triggerHaptic();
            navigate(`/condition/${condition.id}`);
          }}
          className={`px-3.5 opacity-85 cursor-pointer select-none ${
            isExpanded ? 'h-14 py-1' : 'h-8'
          }`}
        >
          <div className="w-full h-full pointer-events-none">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} accessibilityLayer={false}>
                <YAxis domain={[0, 10]} hide />
                <Line
                  type="monotone"
                  dataKey="value"
                  stroke="var(--accent)"
                  strokeWidth={2}
                  dot={isExpanded}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {isExpanded && (
        <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3.5 space-y-3">
          <div className="flex justify-between items-center text-xs">
            <span className="text-slate-500 font-semibold">
              {isEn ? 'Recent Logs' : '최근 기록'}
            </span>
            <button
              type="button"
              onClick={handleToggleArchive}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
            >
              <CheckCircle size={12} />
              {isArchived
                ? isEn
                  ? 'Resume'
                  : '기록 재개'
                : isEn
                ? 'Archive'
                : '기록 종료(보관)'}
            </button>
          </div>

          {recentThreeLogs.length > 0 && (
            <div className="space-y-1">
              {recentThreeLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-black text-[11px] text-slate-700 dark:text-slate-200">
                      NRS {log.intensity}
                    </span>
                    <span className="text-slate-400 text-[11px] shrink-0">
                      {new Date(log.date).toLocaleDateString(isEn ? 'en-US' : 'ko-KR', {
                        month: 'numeric',
                        day: 'numeric',
                      })}
                    </span>
                    {log.medication && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300 font-bold truncate">
                        {log.medication}
                      </span>
                    )}
                  </div>
                  {log.notes && (
                    <span className="text-[11px] text-slate-400 truncate max-w-[110px]">
                      {log.notes}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-label="이 질환 상세 기록"
              onClick={() => {
                triggerHaptic();
                navigate('/entry', { state: { selectedConditionId: condition.id } });
              }}
              className="py-2 px-3 rounded-xl bg-semantic-accent font-bold text-xs flex items-center justify-center gap-1 shadow-sm"
            >
              <Plus size={14} /> {isEn ? 'Add Symptom' : '증상 추가'}
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic();
                navigate(`/condition/${condition.id}`);
              }}
              className="py-2 px-3 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1"
            >
              {isEn ? 'Condition Hub' : '질병 허브'} <ArrowRight size={13} />
            </button>
          </div>
        </div>
      )}
    </SurfaceCard>
  );
};

export const DashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { conditions, logs, diaryEntries, diagnosticRecords, updateLog } = useHealth();
  // const { openAcute } = useAcutePain();
  const {
    settings,
    resolvedLanguage,
    t,
    setDefaultQuickLoggerOpen,
    recordCollapsibleDismissal,
  } = useSettings();

  const [filter, setFilter] = useState<'All' | 'Critical' | 'Improved'>('All');
  const [showArchived, setShowArchived] = useState(false);
  const [showQuickLogger, setShowQuickLogger] = useState(
    settings.defaultQuickLoggerOpen ?? false
  );
  const [usedQuickLogger, setUsedQuickLogger] = useState(false);
  const [showQuickLoggerPrompt, setShowQuickLoggerPrompt] = useState(false);

  useEffect(() => {
    setShowQuickLogger(settings.defaultQuickLoggerOpen ?? false);
  }, [settings.defaultQuickLoggerOpen]);

  const handleToggleQuickLogger = async () => {
    triggerHaptic();
    if (showQuickLogger) {
      setShowQuickLogger(false);
      const shouldAsk = await recordCollapsibleDismissal('quickLogger', usedQuickLogger);
      if (shouldAsk) {
        setShowQuickLoggerPrompt(true);
      }
    } else {
      setUsedQuickLogger(false);
      setShowQuickLoggerPrompt(false);
      setShowQuickLogger(true);
    }
  };

  const [dismissedMedId, setDismissedMedId] = useState<string | null>(null);
  const [medRatingSaved, setMedRatingSaved] = useState<boolean>(false);
  const [selectedSideEffects, setSelectedSideEffects] = useState<string[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const activeConditions = conditions.filter((c) => !c.isArchived);
  const archivedConditions = conditions.filter((c) => c.isArchived);
  const unassignedLogs = logs.filter((l) => l.conditionId === UNASSIGNED_CONDITION_ID);
  const metrics = useMemo(
    () => computeTreatmentMetrics(conditions, logs, diaryEntries, diagnosticRecords),
    [conditions, logs, diaryEntries, diagnosticRecords]
  );
  const unassignedPreviewParts = useMemo(
    () =>
      Array.from(new Set(unassignedLogs.map((l) => l.bodyPartOverride).filter(Boolean))).slice(0, 3),
    [unassignedLogs]
  );

  const recentLogs = logs.filter(
    (l) => nowMs - new Date(l.date).getTime() <= 7 * 24 * 60 * 60 * 1000
  );
  const weeklyAvg = recentLogs.length
    ? (recentLogs.reduce((a, b) => a + b.intensity, 0) / recentLogs.length).toFixed(1)
    : '0';

  const recentMedLog = logs.find((l) => {
    if (!l.medication || l.medication.trim().length === 0) return false;
    if (l.postMedIntensity !== undefined && l.postMedIntensity !== null) return false;
    if (dismissedMedId === l.id) return false;
    const diffHours = (nowMs - new Date(l.date).getTime()) / (1000 * 60 * 60);
    return diffHours >= 0 && diffHours <= 24;
  });

  const recentMedCondition = recentMedLog
    ? conditions.find((c) => c.id === recentMedLog.conditionId)
    : null;

  const elapsedMinutes = recentMedLog
    ? Math.max(0, Math.floor((nowMs - new Date(recentMedLog.date).getTime()) / (1000 * 60)))
    : 0;
  const isEn = resolvedLanguage === 'en';
  const elapsedBadge =
    elapsedMinutes < 60
      ? isEn
        ? `${elapsedMinutes}m ago`
        : `${elapsedMinutes}분 경과`
      : isEn
      ? `${Math.floor(elapsedMinutes / 60)}h ${elapsedMinutes % 60}m ago`
      : `${Math.floor(elapsedMinutes / 60)}시간 ${elapsedMinutes % 60}분 경과`;

  const QUICK_SIDE_EFFECTS = isEn
    ? ['Heartburn', 'Dizziness', 'Nausea', 'Drowsiness', 'Rash']
    : ['속쓰림', '어지러움', '구역감', '졸림', '두드러기'];

  const handleSelectMedResponse = async (targetIntensity: number) => {
    if (!recentMedLog) return;
    triggerHaptic();
    await updateLog(recentMedLog.id, {
      postMedIntensity: targetIntensity,
      postMedSideEffects: selectedSideEffects,
      postMedEvaluatedAt: new Date().toISOString(),
    });
    setMedRatingSaved(true);
    setTimeout(() => {
      setMedRatingSaved(false);
      setSelectedSideEffects([]);
    }, 2000);
  };

  const filteredConditions = activeConditions.filter((c) => {
    if (filter === 'All') return true;
    const cLogs = logs
      .filter((l) => l.conditionId === c.id)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    if (!cLogs.length) return false;
    const last = cLogs[cLogs.length - 1];
    const prev = cLogs[cLogs.length - 2];
    if (filter === 'Critical') return last.intensity >= 7;
    if (filter === 'Improved') return prev && last.intensity < prev.intensity;
    return false;
  });

  const openGroupModal = () => {
    triggerHaptic();
    navigate('/history?group=unassigned');
  };

  return (
    <PageShell
      title={t('dashTitle')}
      subtitle={
        isEn
          ? `${activeConditions.length} tracked · ${logs.length} logs · 7d avg ${weeklyAvg}`
          : `추적 질병 ${activeConditions.length}개 · 누적 ${logs.length}건 · 7일 평균 ${weeklyAvg}`
      }
      headerActions={
        <>
          <TrustBadge compact />
          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              navigate('/entry');
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-semantic-accent font-bold text-xs shadow-sm active:scale-95 transition-all"
          >
            <Plus size={14} /> {isEn ? 'Record' : '기록'}
          </button>
        </>
      }
    >
      {/* 1초 급성 입력 일시 주석 처리 (Layout 플로팅 SOS 위젯으로 대체 유지)
      <button
        type="button"
        onClick={() => {
          triggerHaptic();
          openAcute();
        }}
        aria-label="🚨 지금 너무 아파요 (1초 급성 통증 기록)"
      />
      */}

      {/* 1. HERO: Condition-Centric Hub (Active Tracked Conditions First) */}
      <section className="space-y-3">
        <SectionHeader
          title={isEn ? 'Tracked Conditions' : '추적 중인 질병'}
          count={activeConditions.length}
          icon={<Activity size={16} />}
          action={
            <div className="flex gap-1">
              {(['All', 'Critical', 'Improved'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => {
                    triggerHaptic();
                    setFilter(f);
                  }}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all ${
                    filter === f
                      ? 'bg-semantic-accent shadow-sm'
                      : 'bg-white dark:bg-slate-900 text-slate-500 border border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {f === 'All'
                    ? t('filterAll')
                    : f === 'Critical'
                    ? t('filterCritical')
                    : t('filterImproved')}
                </button>
              ))}
            </div>
          }
        />

        {unassignedLogs.length > 0 && (
          <div className="rounded-2xl border-2 border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/25 p-3.5 flex items-center justify-between gap-2 shadow-sm">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
                <p className="text-xs font-extrabold text-amber-950 dark:text-amber-200">
                  {isEn
                    ? `${unassignedLogs.length} unassigned logs need grouping`
                    : `질병 미분류 증상 ${unassignedLogs.length}건 · 분류가 필요해요`}
                </p>
              </div>
              <p className="text-[11px] text-amber-800 dark:text-amber-400 truncate mt-0.5">
                {unassignedPreviewParts.length > 0
                  ? isEn
                    ? `Group ${unassignedPreviewParts.join(', ')} logs under a condition to track trends`
                    : `${unassignedPreviewParts.join(', ')} 기록을 질병으로 묶어 추이를 추적하세요`
                  : isEn
                  ? 'Group logs under a condition to view unified self-log trends'
                  : '질병으로 묶어 자가 기록 추이와 약물을 함께 관리하세요'}
              </p>
            </div>
            <button
              type="button"
              onClick={openGroupModal}
              className="shrink-0 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold flex items-center gap-1 shadow-sm"
            >
              <FolderPlus size={14} /> {isEn ? 'Group' : '분류하기'}
            </button>
          </div>
        )}

        {activeConditions.length === 0 && unassignedLogs.length === 0 ? (
          <EmptyState
            icon={<Sparkles size={18} />}
            title={t('startFirstRecord')}
            description={
              isEn
                ? 'Start by adding a condition you are tracking or logging a symptom.'
                : '추적 중인 질병을 등록하거나 첫 증상을 기록해 관리 허브를 시작하세요.'
            }
            action={
              <button
                type="button"
                onClick={() => {
                  triggerHaptic();
                  navigate('/entry', { state: { initialDraft: { mode: 'new' } } });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-semantic-accent text-xs font-bold shadow-sm"
              >
                <Plus size={14} /> {isEn ? 'Add First Condition' : '첫 질병 · 증상 기록'}
              </button>
            }
          />
        ) : filteredConditions.length === 0 && activeConditions.length > 0 ? (
          <EmptyState
            title={isEn ? 'No conditions match this filter' : '선택한 조건에 해당하는 질병이 없습니다'}
            action={
              <button
                type="button"
                onClick={() => setFilter('All')}
                className="text-xs font-bold text-semantic-accent underline"
              >
                {t('filterAll')}
              </button>
            }
          />
        ) : (
          <div className="space-y-2.5">
            {filteredConditions.map((c) => (
              <DetailedConditionCard
                key={c.id}
                condition={c}
                logs={logs}
                diagnostics={diagnosticRecords.filter((d) => d.conditionId === c.id)}
              />
            ))}
          </div>
        )}

        {archivedConditions.length > 0 && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowArchived(!showArchived)}
              className="text-xs font-bold text-slate-400 underline"
            >
              {showArchived ? t('hideArchived') : t('showArchived')} ({archivedConditions.length})
            </button>
            {showArchived && (
              <div className="mt-2 space-y-2">
                {archivedConditions.map((c) => (
                  <DetailedConditionCard
                    key={c.id}
                    condition={c}
                    logs={logs}
                    diagnostics={diagnosticRecords.filter((d) => d.conditionId === c.id)}
                    isArchived
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. Medication Follow-up Card (Only when pending within 24h) */}
      {recentMedLog && (
        <SurfaceCard variant="elevated" accentBorder className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Pill size={16} className="text-semantic-accent" />
              <div>
                <span className="text-[10px] font-bold text-semantic-accent uppercase block">
                  {isEn ? 'Post-Med Check' : '약효 확인 및 재평가'} · {elapsedBadge}
                </span>
                <h3 className="font-bold text-xs">
                  {isEn
                    ? 'How did your symptoms change after taking medication?'
                    : '방금 드신 약의 효과가 나타났나요?'}
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDismissedMedId(recentMedLog.id)}
              className="text-[11px] text-slate-400"
            >
              {t('close')}
            </button>
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex justify-between bg-slate-50 dark:bg-slate-800/60 px-2.5 py-1.5 rounded-lg">
            <span>
              {recentMedLog.medication}
              {recentMedCondition ? ` (${recentMedCondition.label})` : ''}
            </span>
            <span>
              {isEn
                ? `Initial NRS ${recentMedLog.intensity}`
                : `복용 시 NRS ${recentMedLog.intensity}`}
            </span>
          </div>

          {medRatingSaved ? (
            <div className="p-2.5 rounded-xl bg-semantic-accent font-bold text-xs text-center">
              {isEn ? 'Post-medication log saved' : '복약 후 경과가 저장되었습니다'}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-1">
                {QUICK_SIDE_EFFECTS.map((se) => {
                  const isSelected = selectedSideEffects.includes(se);
                  return (
                    <button
                      key={se}
                      type="button"
                      onClick={() => {
                        triggerHaptic();
                        setSelectedSideEffects((prev) =>
                          prev.includes(se) ? prev.filter((s) => s !== se) : [...prev, se]
                        );
                      }}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                        isSelected
                          ? 'bg-amber-500 border-amber-500 text-white'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500'
                      }`}
                    >
                      {se}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  {
                    label: isEn ? 'Much Lower' : '훨씬 편해요',
                    val: Math.max(0, recentMedLog.intensity - 3),
                    cls: 'bg-emerald-600 text-white',
                  },
                  {
                    label: isEn ? 'Lower' : '덜 아파요',
                    val: Math.max(0, recentMedLog.intensity - 1),
                    cls: 'bg-teal-600 text-white',
                  },
                  {
                    label: isEn ? 'Same' : '비슷해요',
                    val: recentMedLog.intensity,
                    cls: 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200',
                  },
                  {
                    label: isEn ? 'Higher' : '더 아파요',
                    val: Math.min(10, recentMedLog.intensity + 1),
                    cls: 'bg-rose-700 text-white',
                  },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => handleSelectMedResponse(opt.val)}
                    className={`py-2 px-1 rounded-xl font-bold text-[11px] ${opt.cls}`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </SurfaceCard>
      )}

      {/* 3. Collapsible 3-Second Quick Logger Drawer (Secondary to Condition Hub) */}
      <SurfaceCard padding="sm" className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleToggleQuickLogger}
            className="flex-1 text-left flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200"
          >
            <span>
              {isEn ? '3-Second Quick Symptom Log' : '3초 빠른 증상 기록'}
            </span>
            <span className="text-[11px] text-semantic-accent inline-flex items-center gap-0.5">
              {showQuickLogger
                ? isEn
                  ? 'Collapse'
                  : '접기'
                : isEn
                ? 'Expand'
                : '펼치기'}
              {showQuickLogger ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            </span>
          </button>
        </div>

        {showQuickLoggerPrompt && (
          <DefaultClosedSuggestion
            featureName={isEn ? 'Quick Logger' : '홈 3초 기록'}
            onConfirmDefaultClosed={async () => {
              triggerHaptic();
              await setDefaultQuickLoggerOpen(false);
              setShowQuickLoggerPrompt(false);
            }}
            onKeepOpen={async () => {
              triggerHaptic();
              await recordCollapsibleDismissal('quickLogger', true);
              setShowQuickLoggerPrompt(false);
            }}
          />
        )}

        {showQuickLogger && (
          <QuickPainLogger
            onSaved={async () => {
              setUsedQuickLogger(true);
              setShowQuickLoggerPrompt(false);
              await recordCollapsibleDismissal('quickLogger', true);
            }}
          />
        )}
      </SurfaceCard>

      {/* 4. Self-Log Trend Summary (Non-Medical Terminology C-01) */}
      {metrics.hasEnoughUsage && (
        <SurfaceCard className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[11px] font-extrabold text-semantic-accent uppercase flex items-center gap-1.5">
              <BarChart3 size={14} />
              {isEn ? 'Self-Log & Trend Overview' : '기록·경과 요약'}
            </h3>
            <button
              type="button"
              onClick={() => {
                triggerHaptic();
                navigate('/history?tab=stats');
              }}
              className="text-[11px] font-bold text-semantic-accent flex items-center gap-0.5 hover:underline"
            >
              {isEn ? 'Full Stats' : '상세 통계'} <ArrowRight size={11} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 py-2 px-1">
              <span className="text-[10px] font-bold text-slate-400 block">
                {isEn ? 'Archived' : '기록 종료(보관)'}
              </span>
              <strong className="text-sm font-black text-semantic-accent">
                {metrics.archivedConditionsCount}
                <span className="text-[10px] font-normal text-slate-400">
                  /{metrics.totalConditions}
                  {isEn ? '' : '개'}
                </span>
              </strong>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 py-2 px-1">
              <span className="text-[10px] font-bold text-slate-400 block">
                {isEn ? 'Lowered Trend' : '점수 하락 추이'}
              </span>
              <strong className="text-sm font-black text-slate-800 dark:text-slate-100">
                {metrics.improvedConditionsCount}
                <span className="text-[10px] font-normal text-slate-400">
                  /{metrics.comparableConditionsCount}
                  {isEn ? '' : '개'}
                </span>
              </strong>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 py-2 px-1">
              <span className="text-[10px] font-bold text-slate-400 block">
                {isEn ? 'Score Delta' : '자가 점수 변화'}
              </span>
              <strong
                className={`text-sm font-black inline-flex items-center justify-center gap-0.5 ${
                  metrics.overallPainDelta !== null && metrics.overallPainDelta < 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : metrics.overallPainDelta !== null && metrics.overallPainDelta > 0
                    ? 'text-rose-500'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {metrics.overallPainDelta !== null && metrics.overallPainDelta < 0 ? (
                  <>
                    <TrendingDown size={13} />
                    {metrics.overallImprovementPct !== null
                      ? `${metrics.overallImprovementPct}%`
                      : `${metrics.overallPainDelta}`}
                  </>
                ) : metrics.overallPainDelta !== null && metrics.overallPainDelta > 0 ? (
                  <>
                    <TrendingUp size={13} />+{metrics.overallPainDelta}
                  </>
                ) : isEn ? (
                  'Stable'
                ) : (
                  '유지'
                )}
              </strong>
            </div>
          </div>
        </SurfaceCard>
      )}

      {/* 5. Overall Symptom Heatmap */}
      <SurfaceCard padding="sm" className="space-y-2">
        <h3 className="text-[11px] font-bold text-slate-400 uppercase">
          {t('overallPainHeatmap')}
        </h3>
        <CalendarHeatmap
          logs={logs}
          diagnosticRecords={diagnosticRecords}
          onDateClick={({ date }) => {
            triggerHaptic();
            navigate('/history?tab=calendar', {
              state: { selectedDate: format(date, 'yyyy-MM-dd') },
            });
          }}
        />
      </SurfaceCard>
    </PageShell>
  );
};

export default DashboardPage;
