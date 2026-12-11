import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart3,
  CheckCircle2,
  TrendingDown,
  TrendingUp,
  Minus,
  Flame,
  CalendarDays,
  Pill,
  FolderPlus,
  Activity,
  FileCheck2,
  BookOpen,
} from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { useSettings } from '../context/SettingsContext';
import { computeTreatmentMetrics } from '../utils/treatmentMetrics';
import { triggerHaptic } from '../utils/native';

export const StatsPage: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const navigate = useNavigate();
  const { conditions, logs, diaryEntries, diagnosticRecords } = useHealth();
  const { resolvedLanguage } = useSettings();
  const isEn = resolvedLanguage === 'en';

  const metrics = useMemo(
    () => computeTreatmentMetrics(conditions, logs, diaryEntries, diagnosticRecords),
    [conditions, logs, diaryEntries, diagnosticRecords]
  );

  const slotLabel = (id: string, koLabel: string) => {
    if (!isEn) return koLabel;
    if (id === 'morning') return 'Morning (06–12h)';
    if (id === 'afternoon') return 'Afternoon (12–18h)';
    if (id === 'evening') return 'Evening (18–24h)';
    return 'Night (00–06h)';
  };

  const deltaLabel =
    metrics.overallPainDelta === null
      ? '-'
      : metrics.overallPainDelta < 0
      ? isEn
        ? `${metrics.overallPainDelta} pts (${metrics.overallImprovementPct}% lower)`
        : `${metrics.overallPainDelta}점 (${metrics.overallImprovementPct}% 하락)`
      : metrics.overallPainDelta > 0
      ? isEn
        ? `+${metrics.overallPainDelta} pts`
        : `+${metrics.overallPainDelta}점`
      : isEn
      ? 'Stable (0)'
      : '유지 (0점)';

  return (
    <div
      className={
        embedded
          ? 'space-y-4'
          : 'min-h-screen bg-slate-50 dark:bg-slate-950 p-4 pb-28 text-slate-800 dark:text-slate-100 space-y-4'
      }
    >
      {!embedded && (
        <header className="flex items-center gap-2">
          <BarChart3 size={20} className="text-teal-600 dark:text-teal-400" />
          <h1 className="text-xl font-bold">
            {isEn ? 'Usage & Self-Log Stats' : '앱 사용 · 기록·경과 통계'}
          </h1>
        </header>
      )}

      {/* Unassigned Warning Signal inside Stats */}
      {metrics.unassignedCount > 0 && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-3.5 flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
              {isEn
                ? `${metrics.unassignedCount} unassigned logs are excluded from per-condition trends`
                : `미분류 증상 ${metrics.unassignedCount}건이 통계에서 개별 질병으로 묶이지 않았습니다`}
            </p>
            <p className="text-[11px] text-amber-700 dark:text-amber-400">
              {isEn
                ? 'Group logs under a condition for clearer per-condition self-log trends'
                : '질병으로 분류하면 자가 기록 추이가 더 정확하게 집계됩니다'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              navigate('/history?group=unassigned');
            }}
            className="shrink-0 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold flex items-center gap-1"
          >
            <FolderPlus size={13} /> {isEn ? 'Group' : '분류하기'}
          </button>
        </div>
      )}

      {/* 1. Quantitative Self-Log Trend Overview */}
      <section className="rounded-2xl surface-card-default p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 size={14} className="text-semantic-accent" />{' '}
            {isEn ? 'Self-Log & Trend Summary' : '기록·경과 요약 지표'}
          </h2>
          <span className="text-[10px] font-bold text-slate-400">
            {isEn ? `${metrics.totalConditions} conditions` : `전체 질병 ${metrics.totalConditions}개`}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 p-3 text-center">
            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 block">
              {isEn ? 'Archived' : '기록 종료(보관)'}
            </span>
            <strong className="mt-0.5 block text-xl font-black text-emerald-700 dark:text-emerald-300">
              {metrics.archivedConditionsCount}
              {isEn ? '' : '개'}
            </strong>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-800 p-3 text-center">
            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 block">
              {isEn ? 'Lowered Trend' : '점수 하락 추이'}
            </span>
            <strong className="mt-0.5 block text-xl font-black text-slate-800 dark:text-slate-100">
              {metrics.improvedConditionsCount}
              <span className="text-xs font-normal text-slate-400">
                /{metrics.comparableConditionsCount}
              </span>
            </strong>
          </div>

          <div className="rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-900/50 p-3 text-center">
            <span className="text-[10px] font-bold text-teal-700 dark:text-teal-300 block">
              {isEn ? 'Mean NRS' : '평균 NRS'}
            </span>
            <strong className="mt-0.5 block text-xl font-black text-teal-700 dark:text-teal-300">
              {metrics.avgNrs || '-'}
            </strong>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2.5 flex items-center justify-between text-xs">
          <span className="font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
            {metrics.overallPainDelta !== null && metrics.overallPainDelta < 0 ? (
              <TrendingDown size={15} className="text-emerald-500" />
            ) : metrics.overallPainDelta !== null && metrics.overallPainDelta > 0 ? (
              <TrendingUp size={15} className="text-rose-500" />
            ) : (
              <Minus size={15} className="text-slate-400" />
            )}
            {isEn ? 'First vs Latest Pain Change' : '초기 대비 최근 통증 변화'}
          </span>
          <span
            className={`font-extrabold ${
              metrics.overallPainDelta !== null && metrics.overallPainDelta < 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : metrics.overallPainDelta !== null && metrics.overallPainDelta > 0
                ? 'text-rose-500'
                : 'text-slate-500'
            }`}
          >
            {deltaLabel}
          </span>
        </div>
      </section>

      {/* 2. App Usage Statistics */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
          <Activity size={14} className="text-cyan-600" /> {isEn ? 'App Usage' : '앱 사용 통계'}
        </h2>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 flex items-center gap-2.5">
            <CalendarDays size={18} className="text-teal-600 shrink-0" />
            <div>
              <span className="text-[10px] text-slate-400 font-bold block">
                {isEn ? 'Active Days · Logs' : '기록 일수 · 총 건수'}
              </span>
              <strong className="text-sm font-black">
                {isEn
                  ? `${metrics.activeDaysCount}d · ${metrics.totalLogs} logs`
                  : `${metrics.activeDaysCount}일 · ${metrics.totalLogs}건`}
              </strong>
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 flex items-center gap-2.5">
            <Flame size={18} className="text-amber-500 shrink-0" />
            <div>
              <span className="text-[10px] text-slate-400 font-bold block">
                {isEn ? 'Streak (Now / Best)' : '연속 기록 (현재/최장)'}
              </span>
              <strong className="text-sm font-black">
                {isEn
                  ? `${metrics.currentStreakDays}d / ${metrics.longestStreakDays}d`
                  : `${metrics.currentStreakDays}일 / ${metrics.longestStreakDays}일`}
              </strong>
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 flex items-center gap-2.5">
            <BookOpen size={18} className="text-emerald-500 shrink-0" />
            <div>
              <span className="text-[10px] text-slate-400 font-bold block">
                {isEn ? 'Journal Entries' : '건강 일기 작성'}
              </span>
              <strong className="text-sm font-black">
                {isEn ? `${metrics.diaryDaysCount} days` : `${metrics.diaryDaysCount}일`}
              </strong>
            </div>
          </div>

          <div className="rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 flex items-center gap-2.5">
            <FileCheck2 size={18} className="text-indigo-500 shrink-0" />
            <div>
              <span className="text-[10px] text-slate-400 font-bold block">
                {isEn ? 'Vault Docs · Post-Med Logs' : '보관 진단서 · 복약 후 기록'}
              </span>
              <strong className="text-sm font-black">
                {isEn
                  ? `${metrics.diagnosticsCount} · ${metrics.medEvaluatedCount}`
                  : `${metrics.diagnosticsCount}건 · ${metrics.medEvaluatedCount}회`}
              </strong>
            </div>
          </div>
        </div>

        {metrics.avgMedReliefDelta !== null && (
          <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/50 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
              <Pill size={14} className="text-blue-500" />{' '}
              {isEn ? 'Mean Post-Med Score Change' : '복약 후 평균 점수 변화'}
            </span>
            <strong className="text-blue-700 dark:text-blue-300 font-black">
              {metrics.avgMedReliefDelta > 0
                ? isEn
                  ? `-${metrics.avgMedReliefDelta} pts`
                  : `-${metrics.avgMedReliefDelta}점 감소`
                : isEn
                ? `${metrics.avgMedReliefDelta} pts`
                : `${metrics.avgMedReliefDelta}점`}
            </strong>
          </div>
        )}
      </section>

      {/* 3. Per-Condition Outcome Breakdown */}
      {metrics.conditionOutcomes.length > 0 && (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
            {isEn ? 'Per-Condition Self-Log Trend (First → Latest)' : '질병별 자가 기록 추이 (최초 → 최근)'}
          </h2>
          <div className="space-y-2">
            {metrics.conditionOutcomes.map((item) => {
              const latestDiag = diagnosticRecords
                .filter((d) => d.conditionId === item.id)
                .sort((a, b) => b.diagnosisDate.localeCompare(a.diagnosisDate))[0];
              return (
              <div
                key={item.id}
                onClick={() => {
                  triggerHaptic();
                  navigate(`/condition/${item.id}`);
                }}
                className="cursor-pointer rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 px-3 py-2.5 flex items-center justify-between text-xs hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <div className="min-w-0 pr-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold truncate">{item.label}</span>
                    {item.isArchived && (
                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold">
                        {isEn ? 'Archived' : '기록 종료(보관)'}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400 block truncate">
                    {item.bodyPart} · {isEn ? `${item.count} logs` : `${item.count}건`}
                    {latestDiag
                      ? isEn
                        ? ` · Dx ${latestDiag.diagnosisDate}`
                        : ` · 진단 ${latestDiag.diagnosisDate}`
                      : ''}
                  </span>
                </div>
                <div className="text-right shrink-0">
                  <span className="font-black text-slate-700 dark:text-slate-200">
                    {item.firstNrs} → {item.latestNrs}
                  </span>
                  <span
                    className={`block text-[10px] font-bold ${
                      item.delta < 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : item.delta > 0
                        ? 'text-rose-500'
                        : 'text-slate-400'
                    }`}
                  >
                    {item.delta < 0
                      ? isEn
                        ? `${item.delta} pts`
                        : `${item.delta}점 하락`
                      : item.delta > 0
                      ? isEn
                        ? `+${item.delta} pts`
                        : `+${item.delta}점`
                      : isEn
                      ? 'No change'
                      : '변화 없음'}
                  </span>
                </div>
              </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Top Body Parts & Time-of-Day Distribution */}
      {metrics.totalLogs > 0 && (
        <div className="grid grid-cols-1 gap-4">
          {metrics.topBodyParts.length > 0 && (
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                {isEn
                  ? `Top ${metrics.topBodyParts.length} Affected Body Parts`
                  : `가장 자주 기록한 부위 Top ${metrics.topBodyParts.length}`}
              </h2>
              <div className="space-y-2">
                {metrics.topBodyParts.map((item) => {
                  const pct = Math.round((item.count / metrics.totalLogs) * 100);
                  return (
                    <div key={item.part} className="space-y-1 text-xs">
                      <div className="flex justify-between font-bold">
                        <span>{item.part}</span>
                        <span className="text-slate-500">
                          {isEn
                            ? `${item.count}x · Avg NRS ${item.avgNrs}`
                            : `${item.count}회 · 평균 NRS ${item.avgNrs}`}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-teal-600 dark:bg-teal-500"
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-2.5">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              {isEn ? 'Time-of-Day Symptom Distribution' : '시간대별 증상 기록 분포'}
            </h2>
            <div className="space-y-2">
              {metrics.timeOfDayDist.map((slot) => (
                <div key={slot.id} className="space-y-1 text-xs">
                  <div className="flex justify-between font-semibold">
                    <span>{slotLabel(slot.id, slot.label)}</span>
                    <span className="text-slate-500">
                      {isEn ? `${slot.count} (${slot.pct}%)` : `${slot.count}건 (${slot.pct}%)`}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-cyan-600 dark:bg-cyan-500"
                      style={{ width: `${slot.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

export default StatsPage;
