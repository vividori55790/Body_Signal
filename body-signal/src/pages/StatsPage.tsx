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
import { PageShell, SectionHeader, SurfaceCard } from '../components/ui';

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

  const content = (
    <div className="space-y-4">
      {/* Unassigned Warning Signal inside Stats */}
      {metrics.unassignedCount > 0 && (
        <SurfaceCard
          variant="elevated"
          padding="sm"
          className="border-amber-300 dark:border-amber-800 flex flex-wrap items-center justify-between gap-2.5"
        >
          <div className="min-w-0 flex-1">
            <p className="text-fluid-body font-extrabold text-amber-900 dark:text-amber-200">
              {isEn
                ? `${metrics.unassignedCount} unassigned logs are excluded from per-condition trends`
                : `미분류 증상 ${metrics.unassignedCount}건이 통계에서 개별 질병으로 묶이지 않았습니다`}
            </p>
            <p className="text-fluid-meta text-amber-700 dark:text-amber-400 mt-0.5">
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
            className="shrink-0 min-h-[2.25rem] px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-fluid-meta font-bold inline-flex items-center gap-1 shadow-sm"
          >
            <FolderPlus size={13} /> {isEn ? 'Group' : '분류하기'}
          </button>
        </SurfaceCard>
      )}

      {/* 1. Quantitative Self-Log Trend Overview */}
      <SurfaceCard as="section" variant="default" className="space-y-3">
        <SectionHeader
          title={isEn ? 'Self-Log & Trend Summary' : '기록·경과 요약 지표'}
          icon={<CheckCircle2 size={15} />}
          action={
            <span className="ui-badge bg-[var(--surface-muted)] text-slate-600 dark:text-slate-300">
              {isEn ? `${metrics.totalConditions} conditions` : `전체 질병 ${metrics.totalConditions}개`}
            </span>
          }
        />

        <div className="auto-grid-3">
          <div className="rounded-xl bg-semantic-accent-soft border border-semantic-accent p-3 text-center">
            <span className="text-fluid-meta font-bold block">
              {isEn ? 'Archived' : '기록 종료(보관)'}
            </span>
            <strong className="mt-1 block text-fluid-metric font-black tabular-nums">
              {metrics.archivedConditionsCount}
              {isEn ? '' : '개'}
            </strong>
          </div>

          <div className="rounded-xl surface-card-muted p-3 text-center">
            <span className="text-fluid-meta font-bold text-slate-500 dark:text-slate-400 block">
              {isEn ? 'Lowered Trend' : '점수 하락 추이'}
            </span>
            <strong className="mt-1 block text-fluid-metric font-black text-slate-800 dark:text-slate-100 tabular-nums">
              {metrics.improvedConditionsCount}
              <span className="text-fluid-meta font-normal text-slate-400">
                /{metrics.comparableConditionsCount}
              </span>
            </strong>
          </div>

          <div className="rounded-xl surface-card-muted p-3 text-center">
            <span className="text-fluid-meta font-bold text-slate-500 dark:text-slate-400 block">
              {isEn ? 'Mean NRS' : '평균 NRS'}
            </span>
            <strong className="mt-1 block text-fluid-metric font-black text-semantic-accent tabular-nums">
              {metrics.avgNrs || '-'}
            </strong>
          </div>
        </div>

        <div className="rounded-xl surface-card-muted px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-fluid-meta">
          <span className="font-bold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5">
            {metrics.overallPainDelta !== null && metrics.overallPainDelta < 0 ? (
              <TrendingDown size={15} className="text-emerald-500 shrink-0" />
            ) : metrics.overallPainDelta !== null && metrics.overallPainDelta > 0 ? (
              <TrendingUp size={15} className="text-rose-500 shrink-0" />
            ) : (
              <Minus size={15} className="text-slate-400 shrink-0" />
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
      </SurfaceCard>

      {/* 2. App Usage Statistics */}
      <SurfaceCard as="section" variant="default" className="space-y-3">
        <SectionHeader
          title={isEn ? 'App Usage' : '앱 사용 통계'}
          icon={<Activity size={15} />}
        />

        <div className="auto-grid-2">
          <div className="rounded-xl surface-card-muted p-3 flex items-center gap-2.5 min-w-0">
            <CalendarDays size={18} className="text-semantic-accent shrink-0" />
            <div className="min-w-0 flex-1">
              <span className="text-fluid-meta text-slate-500 dark:text-slate-400 font-bold block">
                {isEn ? 'Active Days · Logs' : '기록 일수 · 총 건수'}
              </span>
              <strong className="text-fluid-body font-black block mt-0.5">
                {isEn
                  ? `${metrics.activeDaysCount}d · ${metrics.totalLogs} logs`
                  : `${metrics.activeDaysCount}일 · ${metrics.totalLogs}건`}
              </strong>
            </div>
          </div>

          <div className="rounded-xl surface-card-muted p-3 flex items-center gap-2.5 min-w-0">
            <Flame size={18} className="text-amber-500 shrink-0" />
            <div className="min-w-0 flex-1">
              <span className="text-fluid-meta text-slate-500 dark:text-slate-400 font-bold block">
                {isEn ? 'Streak (Now / Best)' : '연속 기록 (현재/최장)'}
              </span>
              <strong className="text-fluid-body font-black block mt-0.5">
                {isEn
                  ? `${metrics.currentStreakDays}d / ${metrics.longestStreakDays}d`
                  : `${metrics.currentStreakDays}일 / ${metrics.longestStreakDays}일`}
              </strong>
            </div>
          </div>

          <div className="rounded-xl surface-card-muted p-3 flex items-center gap-2.5 min-w-0">
            <BookOpen size={18} className="text-emerald-500 shrink-0" />
            <div className="min-w-0 flex-1">
              <span className="text-fluid-meta text-slate-500 dark:text-slate-400 font-bold block">
                {isEn ? 'Journal Entries' : '건강 일기 작성'}
              </span>
              <strong className="text-fluid-body font-black block mt-0.5">
                {isEn ? `${metrics.diaryDaysCount} days` : `${metrics.diaryDaysCount}일`}
              </strong>
            </div>
          </div>

          <div className="rounded-xl surface-card-muted p-3 flex items-center gap-2.5 min-w-0">
            <FileCheck2 size={18} className="text-indigo-500 shrink-0" />
            <div className="min-w-0 flex-1">
              <span className="text-fluid-meta text-slate-500 dark:text-slate-400 font-bold block">
                {isEn ? 'Vault Docs · Post-Med Logs' : '보관 진단서 · 복약 후 기록'}
              </span>
              <strong className="text-fluid-body font-black block mt-0.5">
                {isEn
                  ? `${metrics.diagnosticsCount} · ${metrics.medEvaluatedCount}`
                  : `${metrics.diagnosticsCount}건 · ${metrics.medEvaluatedCount}회`}
              </strong>
            </div>
          </div>
        </div>

        {metrics.avgMedReliefDelta !== null && (
          <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-900/50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-fluid-meta">
            <span className="font-bold text-blue-900 dark:text-blue-200 inline-flex items-center gap-1.5">
              <Pill size={14} className="text-blue-500 shrink-0" />{' '}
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
      </SurfaceCard>

      {/* 3. Per-Condition Outcome Breakdown */}
      {metrics.conditionOutcomes.length > 0 && (
        <SurfaceCard as="section" variant="default" className="space-y-3">
          <SectionHeader
            title={
              isEn
                ? 'Per-Condition Self-Log Trend (First → Latest)'
                : '질병별 자가 기록 추이 (최초 → 최근)'
            }
          />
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
                  className="cursor-pointer rounded-xl surface-card-muted surface-card-interactive px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-fluid-meta"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-fluid-body text-slate-800 dark:text-slate-100">
                        {item.label}
                      </span>
                      {item.isArchived && (
                        <span className="ui-badge bg-semantic-accent-soft">
                          {isEn ? 'Archived' : '기록 종료(보관)'}
                        </span>
                      )}
                    </div>
                    <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                      {item.bodyPart} · {isEn ? `${item.count} logs` : `${item.count}건`}
                      {latestDiag
                        ? isEn
                          ? ` · Dx ${latestDiag.diagnosisDate}`
                          : ` · 진단 ${latestDiag.diagnosisDate}`
                        : ''}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-black text-fluid-body text-slate-800 dark:text-slate-100 tabular-nums">
                      {item.firstNrs} → {item.latestNrs}
                    </span>
                    <span
                      className={`block text-fluid-meta font-bold ${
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
        </SurfaceCard>
      )}

      {/* 4. Top Body Parts & Time-of-Day Distribution */}
      {metrics.totalLogs > 0 && (
        <div className="grid grid-cols-1 gap-4">
          {metrics.topBodyParts.length > 0 && (
            <SurfaceCard as="section" variant="default" className="space-y-3">
              <SectionHeader
                title={
                  isEn
                    ? `Top ${metrics.topBodyParts.length} Affected Body Parts`
                    : `가장 자주 기록한 부위 Top ${metrics.topBodyParts.length}`
                }
              />
              <div className="space-y-2.5">
                {metrics.topBodyParts.map((item) => {
                  const pct = Math.round((item.count / metrics.totalLogs) * 100);
                  return (
                    <div key={item.part} className="space-y-1 text-fluid-meta">
                      <div className="flex flex-wrap justify-between gap-1 font-bold">
                        <span>{item.part}</span>
                        <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                          {isEn
                            ? `${item.count}x · Avg NRS ${item.avgNrs}`
                            : `${item.count}회 · 평균 NRS ${item.avgNrs}`}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--surface-muted)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-semantic-accent"
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </SurfaceCard>
          )}

          <SurfaceCard as="section" variant="default" className="space-y-3">
            <SectionHeader
              title={isEn ? 'Time-of-Day Symptom Distribution' : '시간대별 증상 기록 분포'}
            />
            <div className="space-y-2.5">
              {metrics.timeOfDayDist.map((slot) => (
                <div key={slot.id} className="space-y-1 text-fluid-meta">
                  <div className="flex flex-wrap justify-between gap-1 font-semibold">
                    <span>{slotLabel(slot.id, slot.label)}</span>
                    <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                      {isEn ? `${slot.count} (${slot.pct}%)` : `${slot.count}건 (${slot.pct}%)`}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--surface-muted)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-semantic-accent opacity-80"
                      style={{ width: `${slot.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </SurfaceCard>
        </div>
      )}
    </div>
  );

  if (embedded) return content;

  return (
    <PageShell
      title={
        <span className="inline-flex items-center gap-2">
          <BarChart3 size={20} className="text-semantic-accent shrink-0" />
          <span>{isEn ? 'Usage & Self-Log Stats' : '앱 사용 · 기록·경과 통계'}</span>
        </span>
      }
    >
      {content}
    </PageShell>
  );
};

export default StatsPage;
