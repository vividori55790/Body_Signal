import React, { useState, useMemo, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameDay,
  getDay,
  addMonths,
  subMonths,
  addWeeks,
  subWeeks,
} from 'date-fns';
import {
  ChevronLeft,
  ChevronRight,
  BookOpen,
  Clock,
  Pill,
  Stethoscope,
  Building2,
  FileCheck2,
  ArrowRight,
} from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { useSettings } from '../context/SettingsContext';
import { triggerHaptic } from '../utils/native';
import { parseLocalDate, toLocalYmd } from '../utils/dateUtils';

import { UNASSIGNED_CONDITION_ID } from '../types/health';
import CalendarHeatmap from '../components/CalendarHeatmap';
import { EmptyState, PageShell, SurfaceCard } from '../components/ui';

export const CalendarPage: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { logs, conditions, diagnosticRecords, diaryEntries, saveDiaryEntry } = useHealth();
  const { resolvedLanguage, t } = useSettings();
  const isEn = resolvedLanguage === 'en';

  const initialNavDate = parseLocalDate(
    (location.state as { selectedDate?: string } | null)?.selectedDate
  );

  const [viewMode, setViewMode] = useState<'month' | 'week'>('month');
  const [anchorDate, setAnchorDate] = useState<Date>(() => initialNavDate || new Date());
  const [selectedDate, setSelectedDate] = useState<Date>(() => initialNavDate || new Date());

  useEffect(() => {
    const targetDate = parseLocalDate(
      (location.state as { selectedDate?: string } | null)?.selectedDate
    );
    if (targetDate) {
      setAnchorDate(targetDate);
      setSelectedDate(targetDate);
    }
  }, [location.state]);

  const selectedDateStr = format(selectedDate, 'yyyy-MM-dd');

  // Diary entry text state
  const storedEntry = diaryEntries.find((e) => e.date === selectedDateStr);
  const [diaryText, setDiaryText] = useState(storedEntry?.text || '');

  useEffect(() => {
    setDiaryText(storedEntry?.text || '');
  }, [selectedDateStr, storedEntry?.text]);

  const handleDiaryChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = e.target.value;
    setDiaryText(next);
    saveDiaryEntry(selectedDateStr, next);
  };

  // Calendar Grid Days (Month or Week)
  const { days, startPad, headerLabel } = useMemo(() => {
    if (viewMode === 'week') {
      const start = startOfWeek(anchorDate);
      const end = endOfWeek(anchorDate);
      return {
        days: eachDayOfInterval({ start, end }),
        startPad: [] as null[],
        headerLabel: isEn
          ? `${format(start, 'MMM d')} – ${format(end, 'MMM d, yyyy')}`
          : `${format(start, 'yyyy.M.d')} – ${format(end, 'M.d')}`,
      };
    }

    const start = startOfMonth(anchorDate);
    const end = endOfMonth(anchorDate);
    return {
      days: eachDayOfInterval({ start, end }),
      startPad: Array(getDay(start)).fill(null),
      headerLabel: format(anchorDate, isEn ? 'MMM yyyy' : 'yyyy년 M월'),
    };
  }, [anchorDate, viewMode, isEn]);

  // Get logs for a given date
  const getLogsForDate = (date: Date) => {
    const targetStr = format(date, 'yyyy-MM-dd');
    return logs
      .filter((l) => toLocalYmd(l.date) === targetStr)
      .map((l) => {
        const cond = conditions.find((c) => c.id === l.conditionId);
        return {
          ...l,
          conditionLabel:
            l.conditionId === UNASSIGNED_CONDITION_ID
              ? isEn
                ? 'Unassigned'
                : '원인 미상'
              : cond?.label || (isEn ? 'Unspecified' : '미지정'),
          bodyPart: l.bodyPartOverride || cond?.bodyPart || '',
        };
      });
  };

  // Get clinic / diagnostic records for a given date
  const getDiagnosticsForDate = (date: Date) => {
    const targetStr = format(date, 'yyyy-MM-dd');
    return diagnosticRecords
      .filter((d) => toLocalYmd(d.diagnosisDate) === targetStr)
      .map((d) => {
        const cond = conditions.find((c) => c.id === d.conditionId);
        return {
          ...d,
          conditionLabel: cond?.label || '',
        };
      });
  };

  const getDayColor = (date: Date) => {
    const dayLogs = getLogsForDate(date);
    const dayDiagnostics = getDiagnosticsForDate(date);
    if (dayLogs.length === 0) {
      return dayDiagnostics.length > 0
        ? 'bg-[var(--accent-soft)] text-semantic-accent font-bold'
        : 'bg-white/25 dark:bg-white/[0.03] text-slate-700 dark:text-slate-200 hover:bg-white/45 dark:hover:bg-white/[0.07]';
    }

    const maxInt = Math.max(...dayLogs.map((l) => l.intensity));
    if (maxInt >= 8) return 'bg-rose-500/20 dark:bg-rose-500/25 text-rose-700 dark:text-rose-200 font-bold';
    if (maxInt >= 5) return 'bg-amber-400/25 dark:bg-amber-500/25 text-amber-800 dark:text-amber-200 font-bold';
    return 'bg-emerald-400/24 dark:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 font-bold';
  };

  const selectedDateLogs = getLogsForDate(selectedDate);
  const selectedDateDiagnostics = getDiagnosticsForDate(selectedDate);

  const handleNavigateRange = (direction: -1 | 1) => {
    triggerHaptic();
    if (viewMode === 'week') {
      setAnchorDate((prev) => (direction < 0 ? subWeeks(prev, 1) : addWeeks(prev, 1)));
    } else {
      setAnchorDate((prev) => (direction < 0 ? subMonths(prev, 1) : addMonths(prev, 1)));
    }
  };

  const handleSwitchViewMode = (mode: 'month' | 'week') => {
    triggerHaptic();
    setViewMode(mode);
    setAnchorDate(selectedDate);
  };

  const content = (
    <div className="space-y-4">
      {/* Calendar Navigator & Month/Week Toggle Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 surface-card-default rounded-xl p-1">
          <button
            type="button"
            aria-label={isEn ? 'Previous range' : '이전 기간'}
            onClick={() => handleNavigateRange(-1)}
            className="min-w-[2.25rem] min-h-[2.25rem] flex items-center justify-center rounded-lg hover:bg-slate-100/80 dark:hover:bg-slate-800/80"
          >
            <ChevronLeft size={18} />
          </button>
          <span className="font-bold text-fluid-meta min-w-[6.5rem] px-1.5 text-center">
            {headerLabel}
          </span>
          <button
            type="button"
            aria-label={isEn ? 'Next range' : '다음 기간'}
            onClick={() => handleNavigateRange(1)}
            className="min-w-[2.25rem] min-h-[2.25rem] flex items-center justify-center rounded-lg hover:bg-slate-100/80 dark:hover:bg-slate-800/80"
          >
            <ChevronRight size={18} />
          </button>
        </div>

        <div className="ui-segmented flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => handleSwitchViewMode('month')}
            className={`ui-segmented-btn min-h-[2rem] px-3 ${
              viewMode === 'month' ? 'ui-segmented-btn-active' : ''
            }`}
          >
            {isEn ? 'Month' : '월간'}
          </button>
          <button
            type="button"
            onClick={() => handleSwitchViewMode('week')}
            className={`ui-segmented-btn min-h-[2rem] px-3 ${
              viewMode === 'week' ? 'ui-segmented-btn-active' : ''
            }`}
          >
            {isEn ? 'Week' : '주간'}
          </button>
        </div>
      </div>

      {/* Calendar Grid */}
      <SurfaceCard variant="default" padding="none" className="overflow-hidden">
        <div className="grid grid-cols-7 border-b border-semantic-subtle bg-[var(--surface-muted)]/60">
          {(isEn ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['일', '월', '화', '수', '목', '금', '토']).map((d, idx) => (
            <div
              key={d}
              className={`py-2 text-center text-fluid-meta font-bold uppercase ${
                idx === 0 ? 'text-rose-500' : idx === 6 ? 'text-blue-500' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {startPad.map((_, i) => (
            <div key={`pad-${i}`} className="aspect-square bg-white/10 dark:bg-white/[0.015] border border-white/30 dark:border-white/[0.06]" />
          ))}

          {days.map((day) => {
            const isSelected = isSameDay(day, selectedDate);
            const dayLogs = getLogsForDate(day);
            const dayDiagnostics = getDiagnosticsForDate(day);
            const maxIntensity = dayLogs.length > 0 ? Math.max(...dayLogs.map((l) => l.intensity)) : null;

            return (
              <div
                key={day.toISOString()}
                onClick={() => {
                  triggerHaptic();
                  setSelectedDate(day);
                }}
                className={`${
                  viewMode === 'week' ? 'min-h-[5.5rem] p-1.5' : 'min-h-[3rem] aspect-square p-1'
                } border border-white/35 dark:border-white/[0.07] relative cursor-pointer transition-all flex flex-col justify-between ${getDayColor(
                  day
                )} ${isSelected ? 'ring-2 ring-[var(--accent)] z-10 scale-[0.97] shadow-sm rounded-lg' : ''}`}
              >
                <div className="flex items-start justify-between gap-0.5">
                  <span className="text-[11px] font-bold leading-none">{format(day, 'd')}</span>
                  {dayDiagnostics.length > 0 && (
                    <span
                      title={dayDiagnostics.map((d) => d.diagnosisName).join(', ')}
                      className="inline-flex items-center justify-center rounded-full bg-semantic-accent px-1 py-0.5 leading-none"
                    >
                      <Stethoscope size={8} />
                    </span>
                  )}
                </div>

                {viewMode === 'week' ? (
                  <div className="space-y-1 mt-1">
                    {maxIntensity !== null && (
                      <div className="text-[10px] font-black leading-tight break-words">
                        NRS {maxIntensity}
                        <span className="font-semibold opacity-70 ml-0.5">({dayLogs.length})</span>
                      </div>
                    )}
                    {dayDiagnostics.length > 0 && (
                      <div className="rounded px-1 py-0.5 bg-semantic-accent text-[9px] font-bold line-clamp-2 leading-tight break-words">
                        {dayDiagnostics[0].diagnosisName}
                      </div>
                    )}
                  </div>
                ) : (
                  dayLogs.length > 0 && (
                    <div className="flex gap-0.5 justify-end">
                      {dayLogs.slice(0, 3).map((_, i) => (
                        <div key={i} className="w-1.5 h-1.5 rounded-full bg-current opacity-60" />
                      ))}
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>
      </SurfaceCard>

      {/* Selected Date Details */}
      <div className="space-y-4 animate-in fade-in">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-extrabold text-fluid-section text-slate-800 dark:text-slate-100">
            {format(selectedDate, isEn ? 'MMM d, yyyy (EEE)' : 'yyyy년 M월 d일 (EEEE)')}
          </h2>
          <span className="ui-badge bg-[var(--surface-muted)] text-slate-600 dark:text-slate-300">
            {isEn
              ? `${selectedDateLogs.length} logs${selectedDateDiagnostics.length ? ` · ${selectedDateDiagnostics.length} dx` : ''}`
              : `증상 ${selectedDateLogs.length}건${selectedDateDiagnostics.length ? ` · 진단 ${selectedDateDiagnostics.length}건` : ''}`}
          </span>
        </div>

        {/* Linked Clinic / Diagnosis Records on Selected Day */}
        {selectedDateDiagnostics.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-fluid-meta font-extrabold text-semantic-accent">
                <FileCheck2 size={14} />
                {isEn ? 'Diagnoses & Clinic Visits' : '이 날의 진료 · 진단 기록'}
              </span>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic();
                  navigate('/history?tab=diagnostics');
                }}
                className="text-fluid-meta font-bold text-semantic-accent inline-flex items-center gap-0.5 hover:underline"
              >
                {isEn ? 'Vault' : '진단·실손함'} <ArrowRight size={11} />
              </button>
            </div>
            {selectedDateDiagnostics.map((rec) => (
              <SurfaceCard
                key={rec.id}
                variant="elevated"
                padding="sm"
                accentBorder
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-fluid-body text-slate-900 dark:text-slate-100">
                      {rec.diagnosisName}
                    </span>
                    {rec.conditionId && rec.conditionLabel && (
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic();
                          navigate(`/condition/${rec.conditionId}`);
                        }}
                        className="ui-badge bg-semantic-accent-soft border border-semantic-accent"
                      >
                        {rec.conditionLabel}
                      </button>
                    )}
                  </div>
                  {(rec.hospitalName || rec.department) && (
                    <p className="flex items-center gap-1 text-fluid-meta text-slate-500 dark:text-slate-400 font-medium">
                      <Building2 size={11} className="shrink-0" />
                      <span>
                        {rec.hospitalName}
                        {rec.department ? ` (${rec.department})` : ''}
                      </span>
                    </p>
                  )}
                  {rec.notes && (
                    <p className="text-fluid-meta text-slate-600 dark:text-slate-300 italic">&ldquo;{rec.notes}&rdquo;</p>
                  )}
                </div>
                {rec.amountKrw !== undefined && (
                  <span className="shrink-0 text-fluid-meta font-extrabold text-semantic-accent tabular-nums">
                    {rec.amountKrw.toLocaleString()}
                    {isEn ? ' KRW' : '원'}
                  </span>
                )}
              </SurfaceCard>
            ))}
          </div>
        )}

        {/* Daily Journal Card (Debounced) */}
        <SurfaceCard variant="default" className="relative space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="flex items-center gap-1.5 text-fluid-meta font-extrabold text-slate-700 dark:text-slate-200">
              <BookOpen size={14} className="text-semantic-accent" />
              {t('dailyJournal')}
            </span>
            <span className="text-fluid-meta text-slate-400">{t('journalSavedNotice')}</span>
          </div>
          <textarea
            rows={3}
            value={diaryText}
            onChange={handleDiaryChange}
            placeholder={t('dailyJournalPlaceholder')}
            className="ui-input resize-y"
          />
        </SurfaceCard>

        {/* Symptoms on selected day */}
        <div className="space-y-2.5">
          {selectedDateLogs.length === 0 ? (
            <EmptyState title={t('noSymptomsForDay')} />
          ) : (
            selectedDateLogs.map((log) => (
              <SurfaceCard
                key={log.id}
                variant="default"
                padding="sm"
                className="flex items-stretch justify-between gap-3"
              >
                <div className="flex items-stretch gap-3 min-w-0 flex-1">
                  <div
                    className={`w-1.5 self-stretch min-h-[2.5rem] rounded-full shrink-0 ${
                      log.intensity >= 8
                        ? 'bg-rose-500'
                        : log.intensity >= 5
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-fluid-body">{log.conditionLabel}</span>
                      {log.bodyPart && (
                        <span className="ui-badge bg-[var(--surface-muted)] text-slate-500 dark:text-slate-300">
                          {log.bodyPart}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-fluid-meta text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Clock size={12} /> {format(new Date(log.date), 'a h:mm')}
                      </span>
                      {log.medication && (
                        <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-bold">
                          <Pill size={11} /> {log.medication}
                        </span>
                      )}
                    </div>
                    {log.notes && (
                      <p className="text-fluid-meta text-slate-500 dark:text-slate-400 italic">
                        "{log.notes}"
                      </p>
                    )}
                  </div>
                </div>

                <div className="text-right shrink-0 flex flex-col justify-center">
                  <span
                    className={`text-fluid-metric font-black tabular-nums ${
                      log.intensity >= 8
                        ? 'text-rose-500'
                        : log.intensity >= 5
                        ? 'text-amber-500'
                        : 'text-emerald-500'
                    }`}
                  >
                    {log.intensity}
                  </span>
                  <span className="text-[10px] text-slate-400 block font-bold">NRS</span>
                </div>
              </SurfaceCard>
            ))
          )}
        </div>
      </div>

      {/* Overall Pain Heatmap (Secondary Overview at Bottom) */}
      <SurfaceCard variant="default" padding="sm" className="space-y-2">
        <h3 className="text-fluid-meta font-bold text-slate-500 dark:text-slate-400 uppercase">
          {t('overallPainHeatmap')}
        </h3>
        <CalendarHeatmap
          logs={logs}
          diagnosticRecords={diagnosticRecords}
          onDateClick={({ date }) => {
            triggerHaptic();
            setAnchorDate(date);
            setSelectedDate(date);
          }}
        />
      </SurfaceCard>
    </div>
  );

  if (embedded) return content;

  return <PageShell title={t('calendarTitle')}>{content}</PageShell>;
};

export default CalendarPage;
