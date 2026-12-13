import React, { useEffect, useState, useMemo } from 'react';
import {
  Sparkles,
  Sun,
  Moon,
  Save,
  RotateCcw,
  Copy,
  Upload,
  Check,
  Smartphone,
  Tablet,
  Monitor,
  Sliders,
  Palette,
  Layers,
  AlertTriangle,
  Activity,
  Pill,
  Calendar,
  Lock,
  ShieldCheck,
  Plus,
  Home,
  History as HistoryIcon,
  FileText,
  Settings as SettingsIcon,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import AmbientBackdrop from '../components/AmbientBackdrop';
import BrandLogo from '../components/BrandLogo';
import { SurfaceCard } from '../components/ui';
import {
  applyGlassTokensToDocument,
  DEFAULT_GLASS_TOKENS,
  GLASS_PRESETS,
  GlassModeTokens,
  GlassTokenConfig,
  sanitizeGlassTokenConfig,
} from '../utils/glassTokens';
import { ThemeAccentId } from '../types/health';
import { ResolvedVisualQuality } from '../utils/visualQuality';

type PreviewFrame = 'mobile' | 'tablet' | 'wide';
type ControlGroup = 'surface' | 'colored' | 'lighting';
type WidgetId =
  | 'chrome'
  | 'coloredCards'
  | 'controls'
  | 'dashboard'
  | 'quickLogger'
  | 'lockScreen'
  | 'onboarding'
  | 'liveApp';

const ACCENT_OPTIONS: ReadonlyArray<{ id: ThemeAccentId; label: string; swatch: string }> = [
  { id: 'emerald', label: '에메랄드', swatch: '#059669' },
  { id: 'teal', label: '틸', swatch: '#0d9488' },
  { id: 'blue', label: '블루', swatch: '#2563eb' },
  { id: 'indigo', label: '인디고', swatch: '#4f46e5' },
  { id: 'rose', label: '로즈', swatch: '#e11d48' },
  { id: 'amber', label: '앰버', swatch: '#d97706' },
];

const WIDGET_CATALOG: ReadonlyArray<{ id: WidgetId; label: string }> = [
  { id: 'chrome', label: '상·하단 글래스 패널' },
  { id: 'coloredCards', label: '컬러드 글래스 카드' },
  { id: 'controls', label: '버튼·필·컨트롤' },
  { id: 'dashboard', label: '대시보드 질병 카드' },
  { id: 'quickLogger', label: '3초 NRS 통증 기록' },
  { id: 'lockScreen', label: '잠금화면 엠블럼·키패드' },
  { id: 'onboarding', label: '초기 진입·면책 카드' },
  { id: 'liveApp', label: '라이브 앱 미니뷰 (/)' },
];

interface SliderSpec {
  key: keyof GlassModeTokens;
  label: string;
  min: number;
  max: number;
  step: number;
  unit?: string;
}

const SURFACE_SLIDERS: SliderSpec[] = [
  { key: 'blurPx', label: '블러 강도 (모바일 기준)', min: 4, max: 36, step: 1, unit: 'px' },
  { key: 'saturate', label: '유리 채도 (saturate)', min: 1.0, max: 2.2, step: 0.04, unit: 'x' },
  { key: 'surfaceTopAlpha', label: '유리 상단 불투명도', min: 0.08, max: 0.9, step: 0.02 },
  { key: 'surfaceBottomAlpha', label: '유리 하단 불투명도', min: 0.06, max: 0.86, step: 0.02 },
  { key: 'elevatedBoost', label: '강조 패널(헤더/모달) 추가 농도', min: 0, max: 0.24, step: 0.02 },
  { key: 'nestedAlpha', label: '카드 내부 칩 불투명도', min: 0.04, max: 0.68, step: 0.02 },
  { key: 'borderAlpha', label: '유리 테두리 선명도', min: 0.06, max: 0.95, step: 0.02 },
  { key: 'topRimSpecularAlpha', label: '상단 엣지 스페큘러 (위 광원 반사)', min: 0, max: 1.0, step: 0.02 },
  { key: 'bottomRimReflectAlpha', label: '하단 엣지 림 반사 (아래 광원)', min: 0, max: 0.65, step: 0.02 },
  { key: 'sheenAlpha', label: '대각선 유리 광택 (Sheen)', min: 0, max: 0.68, step: 0.02 },
  { key: 'shadowAlpha', label: '그림자 깊이', min: 0, max: 0.92, step: 0.02 },
  { key: 'shadowSpreadPx', label: '그림자 퍼짐 반경', min: 8, max: 52, step: 2, unit: 'px' },
];

const COLORED_SLIDERS: SliderSpec[] = [
  { key: 'coloredTintPct', label: '컬러드 글래스 색 농도', min: 24, max: 90, step: 2, unit: '%' },
  { key: 'coloredSheenAlpha', label: '컬러드 글래스 상단 반사광', min: 0, max: 0.78, step: 0.02 },
  { key: 'coloredBorderAlpha', label: '컬러드 글래스 테두리 발광', min: 0.1, max: 0.9, step: 0.02 },
  { key: 'coloredGlowAlpha', label: '컬러드 글래스 하단 글로우(Caustic)', min: 0, max: 0.88, step: 0.02 },
];

const LIGHTING_SLIDERS: SliderSpec[] = [
  { key: 'topLightOpacity', label: '상단 광원 세기 (위에서 비쳐들어옴)', min: 0, max: 1.0, step: 0.02 },
  { key: 'topLightSpreadPct', label: '상단 광원 확산 범위', min: 24, max: 90, step: 2, unit: '%' },
  { key: 'topLightWarmth', label: '상단 광원 색온도 (쿨 0 ↔ 웜 100)', min: 0, max: 100, step: 2 },
  { key: 'bottomLightOpacity', label: '하단 광원 세기 (아래에서 올라옴)', min: 0, max: 1.0, step: 0.02 },
  { key: 'ambientOrbOpacity', label: '배경 앰비언트 오브 세기', min: 0, max: 1.0, step: 0.02 },
  { key: 'ditherOpacity', label: 'HiDPI 안티밴딩 그레인', min: 0, max: 0.05, step: 0.002 },
];

export const GlassLabPage: React.FC = () => {
  const [config, setConfig] = useState<GlassTokenConfig>(() =>
    sanitizeGlassTokenConfig(DEFAULT_GLASS_TOKENS)
  );
  const [mode, setMode] = useState<'dark' | 'light'>('dark');
  const [accent, setAccent] = useState<ThemeAccentId>('indigo');
  const [quality, setQuality] = useState<ResolvedVisualQuality>('high');
  const [frame, setFrame] = useState<PreviewFrame>('mobile');
  const [controlGroup, setControlGroup] = useState<ControlGroup>('lighting');
  const [activeWidgets, setActiveWidgets] = useState<WidgetId[]>([
    'chrome',
    'coloredCards',
    'controls',
    'dashboard',
    'quickLogger',
    'lockScreen',
    'onboarding',
  ]);

  // Interactive demo widget states
  const [segTab, setSegTab] = useState<'all' | 'warn' | 'good'>('all');
  const [demoNrs, setDemoNrs] = useState<number>(6);
  const [demoToggle, setDemoToggle] = useState<boolean>(true);
  const [capsuleDragging, setCapsuleDragging] = useState<boolean>(false);
  const [iframeKey, setIframeKey] = useState<number>(0);

  // Save / Import feedback
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importDraft, setImportDraft] = useState('');

  const activeModeTokens = config[mode];

  // Apply live tokens + theme/accent/quality attributes to documentElement immediately
  useEffect(() => {
    const root = document.documentElement;
    if (mode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.dataset.accent = accent;
    root.dataset.visualQuality = quality;
    applyGlassTokensToDocument(config);
  }, [config, mode, accent, quality]);

  const updateModeToken = <K extends keyof GlassModeTokens>(key: K, value: GlassModeTokens[K]) => {
    setConfig((prev) => ({
      ...prev,
      presetName: 'Custom Tuned Glass',
      [mode]: {
        ...prev[mode],
        [key]: value,
      },
    }));
  };

  const updateGeometry = (key: keyof GlassTokenConfig['geometry'], value: number) => {
    setConfig((prev) => ({
      ...prev,
      presetName: 'Custom Tuned Glass',
      geometry: {
        ...prev.geometry,
        [key]: value,
      },
    }));
  };

  const toggleWidget = (id: WidgetId) => {
    setActiveWidgets((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSaveToProject = async () => {
    setIsSaving(true);
    setStatusMsg(null);
    try {
      const sanitized = sanitizeGlassTokenConfig(config);
      const res = await fetch('/__dev/save-glass-tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sanitized),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; path?: string };
      if (!res.ok || !json.ok) {
        throw new Error(json.error || '저장 실패');
      }
      setStatusMsg({
        type: 'ok',
        text: `저장 완료 (${json.path}) — 실제 앱과 다음 빌드에 그대로 반영됩니다.`,
      });
      setIframeKey((k) => k + 1);
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: err instanceof Error ? err.message : '프로젝트 파일 저장 중 오류가 발생했습니다.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(sanitizeGlassTokenConfig(config), null, 2));
      setStatusMsg({ type: 'ok', text: '현재 유리·광원 파라미터 JSON을 클립보드에 복사했습니다.' });
    } catch {
      setStatusMsg({ type: 'err', text: '클립보드 복사에 실패했습니다.' });
    }
  };

  const handleApplyImport = () => {
    try {
      const parsed = JSON.parse(importDraft);
      const sanitized = sanitizeGlassTokenConfig(parsed);
      setConfig(sanitized);
      setImportOpen(false);
      setImportDraft('');
      setStatusMsg({ type: 'ok', text: 'JSON 파라미터를 불러와 실시간 미리보기에 적용했습니다.' });
    } catch {
      setStatusMsg({ type: 'err', text: '올바른 JSON 형식이 아닙니다.' });
    }
  };

  const slidersForTab = useMemo(() => {
    if (controlGroup === 'surface') return SURFACE_SLIDERS;
    if (controlGroup === 'colored') return COLORED_SLIDERS;
    return LIGHTING_SLIDERS;
  }, [controlGroup]);

  const previewWidthClass =
    frame === 'mobile' ? 'max-w-[390px]' : frame === 'tablet' ? 'max-w-[768px]' : 'max-w-full';

  return (
    <div className="min-h-screen relative text-slate-900 dark:text-slate-100">
      <AmbientBackdrop />

      {/* Top Lab Command Bar */}
      <header
        className="sticky top-0 z-40 border-b px-4 py-3"
        style={{
          background: 'var(--morph-sheen), var(--morph-bg-elevated)',
          borderColor: 'var(--morph-border)',
          boxShadow: 'var(--morph-highlight)',
          backdropFilter: 'var(--morph-blur)',
          WebkitBackdropFilter: 'var(--morph-blur)',
        }}
      >
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-semantic-accent-soft text-semantic-accent">
              <Sparkles size={18} />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-black tracking-tight flex items-center gap-2">
                <span>Bignal Glassmorphism &amp; Dual-Light Lab</span>
                <span className="ui-badge bg-semantic-accent-soft text-semantic-accent text-[10px]">
                  DEV ONLY
                </span>
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                상·하단 광원 · 컬러드 글래스 · 모피즘 파라미터를 실시간 조정하고 프로젝트에 즉시 저장합니다
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSaveToProject}
              disabled={isSaving}
              data-testid="glass-lab-save"
              className="ui-btn-primary min-h-[2.25rem] px-3.5 text-xs"
            >
              <Save size={14} />
              <span>{isSaving ? '저장 중...' : '프로젝트에 저장 & 적용'}</span>
            </button>
            <button
              type="button"
              onClick={handleCopyJson}
              className="ui-btn-secondary min-h-[2.25rem] px-3 text-xs"
            >
              <Copy size={13} />
              <span>JSON 복사</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setImportDraft(JSON.stringify(config, null, 2));
                setImportOpen(true);
              }}
              className="ui-btn-secondary min-h-[2.25rem] px-3 text-xs"
            >
              <Upload size={13} />
              <span>불러오기</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setConfig(sanitizeGlassTokenConfig(DEFAULT_GLASS_TOKENS));
                setStatusMsg({ type: 'ok', text: '현재 프로젝트에 저장된 기본값으로 복원했습니다.' });
              }}
              className="ui-btn-secondary min-h-[2.25rem] px-2.5 text-xs"
              title="저장된 값으로 되돌리기"
            >
              <RotateCcw size={13} />
            </button>
            <a
              href="/"
              className="ui-pill min-h-[2.25rem] text-xs font-extrabold text-semantic-accent"
            >
              <span>실제 앱 열기</span>
              <ExternalLink size={12} />
            </a>
          </div>
        </div>

        {statusMsg && (
          <div className="max-w-[1440px] mx-auto mt-2.5">
            <div
              className={`rounded-xl px-3 py-2 text-xs font-bold flex items-center gap-2 ${
                statusMsg.type === 'ok'
                  ? 'ui-glass-success text-emerald-800 dark:text-emerald-200'
                  : 'ui-glass-danger text-rose-800 dark:text-rose-200'
              }`}
            >
              {statusMsg.type === 'ok' ? <Check size={14} /> : <AlertTriangle size={14} />}
              <span>{statusMsg.text}</span>
            </div>
          </div>
        )}
      </header>

      {/* Main Two-Column Studio */}
      <div className="relative z-10 max-w-[1440px] mx-auto px-4 py-5 grid grid-cols-1 lg:grid-cols-[380px_minmax(0,1fr)] gap-5 items-start">
        {/* LEFT COLUMN: Parameter Tuning Console */}
        <aside className="space-y-4 lg:sticky lg:top-[5.25rem] lg:max-h-[calc(100vh-6.25rem)] lg:overflow-y-auto pr-0.5">
          {/* Theme, Accent, Quality & Frame */}
          <SurfaceCard variant="elevated" padding="md" className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold flex items-center gap-1.5">
                {mode === 'dark' ? <Moon size={14} className="text-semantic-accent" /> : <Sun size={14} className="text-semantic-accent" />}
                편집 중인 테마 (독립 저장)
              </span>
              <div className="ui-segmented flex gap-0.5">
                <button
                  type="button"
                  onClick={() => setMode('light')}
                  className={`ui-segmented-btn min-h-[1.85rem] px-2.5 ${mode === 'light' ? 'ui-segmented-btn-active' : ''}`}
                >
                  라이트
                </button>
                <button
                  type="button"
                  onClick={() => setMode('dark')}
                  className={`ui-segmented-btn min-h-[1.85rem] px-2.5 ${mode === 'dark' ? 'ui-segmented-btn-active' : ''}`}
                >
                  다크
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Palette size={13} /> 컬러드 글래스 강조색 테스트
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {ACCENT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAccent(opt.id)}
                    className={`ui-glass-chip min-h-[2rem] py-1 px-2 text-[11px] ${
                      accent === opt.id ? '!bg-[var(--morph-bg-accent-soft)] !border-[var(--morph-border-accent)] text-semantic-accent' : ''
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: opt.swatch }} />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="space-y-1">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">성능 티어</span>
                <div className="ui-segmented grid grid-cols-3 gap-0.5">
                  {(['high', 'balanced', 'low'] as const).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setQuality(q)}
                      className={`ui-segmented-btn min-h-[1.75rem] px-1 text-[10px] ${
                        quality === q ? 'ui-segmented-btn-active' : ''
                      }`}
                    >
                      {q === 'high' ? '최고' : q === 'balanced' ? '균형' : '절전'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 block">뷰포트 프레임</span>
                <div className="ui-segmented grid grid-cols-3 gap-0.5">
                  <button
                    type="button"
                    onClick={() => setFrame('mobile')}
                    className={`ui-segmented-btn min-h-[1.75rem] px-1 ${frame === 'mobile' ? 'ui-segmented-btn-active' : ''}`}
                    title="모바일 390px"
                  >
                    <Smartphone size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFrame('tablet')}
                    className={`ui-segmented-btn min-h-[1.75rem] px-1 ${frame === 'tablet' ? 'ui-segmented-btn-active' : ''}`}
                    title="태블릿 768px"
                  >
                    <Tablet size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFrame('wide')}
                    className={`ui-segmented-btn min-h-[1.75rem] px-1 ${frame === 'wide' ? 'ui-segmented-btn-active' : ''}`}
                    title="데스크탑 풀와이드"
                  >
                    <Monitor size={13} />
                  </button>
                </div>
              </div>
            </div>
          </SurfaceCard>

          {/* 1-Click Curated Presets */}
          <SurfaceCard variant="default" padding="md" className="space-y-2.5">
            <span className="text-xs font-extrabold flex items-center gap-1.5">
              <Layers size={14} className="text-semantic-accent" /> 1-클릭 프리셋 비교
            </span>
            <div className="grid grid-cols-2 gap-2">
              {GLASS_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setConfig(sanitizeGlassTokenConfig(preset.config));
                    setStatusMsg({ type: 'ok', text: `프리셋 '${preset.labelKo}' 적용됨 (저장 전 미리보기)` });
                  }}
                  className="ui-glass-chip flex-col items-start text-left py-2 px-2.5 min-h-[3.5rem] hover:border-[var(--accent-ring)]"
                >
                  <span className="text-[11px] font-extrabold text-slate-800 dark:text-slate-100">
                    {preset.labelKo}
                  </span>
                  <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400 leading-snug">
                    {preset.descriptionKo}
                  </span>
                </button>
              ))}
            </div>
          </SurfaceCard>

          {/* Parameter Sliders */}
          <SurfaceCard variant="default" padding="md" className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold flex items-center gap-1.5">
                <Sliders size={14} className="text-semantic-accent" />
                세부 파라미터 ({mode === 'dark' ? '다크' : '라이트'})
              </span>
            </div>

            <div className="ui-segmented grid grid-cols-3 gap-0.5">
              <button
                type="button"
                onClick={() => setControlGroup('lighting')}
                className={`ui-segmented-btn min-h-[2rem] ${controlGroup === 'lighting' ? 'ui-segmented-btn-active' : ''}`}
              >
                상·하단 광원
              </button>
              <button
                type="button"
                onClick={() => setControlGroup('colored')}
                className={`ui-segmented-btn min-h-[2rem] ${controlGroup === 'colored' ? 'ui-segmented-btn-active' : ''}`}
              >
                컬러드 글래스
              </button>
              <button
                type="button"
                onClick={() => setControlGroup('surface')}
                className={`ui-segmented-btn min-h-[2rem] ${controlGroup === 'surface' ? 'ui-segmented-btn-active' : ''}`}
              >
                유리 질감
              </button>
            </div>

            <div className="space-y-3">
              {slidersForTab.map((s) => {
                const val = activeModeTokens[s.key];
                return (
                  <label key={s.key} className="block space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-slate-700 dark:text-slate-200">{s.label}</span>
                      <span className="font-mono font-extrabold text-semantic-accent">
                        {val}
                        {s.unit || ''}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={val}
                      onChange={(e) => updateModeToken(s.key, Number(e.target.value))}
                      className="w-full accent-[var(--accent)] cursor-pointer"
                    />
                  </label>
                );
              })}

              {/* Geometry controls (shared across Light & Dark) */}
              <div className="pt-2.5 border-t border-semantic-subtle space-y-3">
                <span className="text-[11px] font-extrabold text-slate-500 dark:text-slate-400 block">
                  공통 기하·모션 파라미터
                </span>
                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-700 dark:text-slate-200">광원 입사 각도 (위→아래)</span>
                    <span className="font-mono font-extrabold text-semantic-accent">{config.geometry.lightAngleDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={120}
                    max={240}
                    step={2}
                    value={config.geometry.lightAngleDeg}
                    onChange={(e) => updateGeometry('lightAngleDeg', Number(e.target.value))}
                    className="w-full accent-[var(--accent)] cursor-pointer"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-700 dark:text-slate-200">카드 모서리 둥글기</span>
                    <span className="font-mono font-extrabold text-semantic-accent">{config.geometry.cardRadiusPx}px</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={28}
                    step={1}
                    value={config.geometry.cardRadiusPx}
                    onChange={(e) => updateGeometry('cardRadiusPx', Number(e.target.value))}
                    className="w-full accent-[var(--accent)] cursor-pointer"
                  />
                </label>
                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-700 dark:text-slate-200">배경 광원 유영 속도</span>
                    <span className="font-mono font-extrabold text-semantic-accent">{config.geometry.orbSpeedScale}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={2.4}
                    step={0.1}
                    value={config.geometry.orbSpeedScale}
                    onChange={(e) => updateGeometry('orbSpeedScale', Number(e.target.value))}
                    className="w-full accent-[var(--accent)] cursor-pointer"
                  />
                </label>
              </div>
            </div>
          </SurfaceCard>

          {/* Tool / Widget Loader */}
          <SurfaceCard variant="default" padding="md" className="space-y-2.5">
            <span className="text-xs font-extrabold block">시험할 도구·위젯 불러오기</span>
            <div className="flex flex-wrap gap-1.5">
              {WIDGET_CATALOG.map((w) => {
                const on = activeWidgets.includes(w.id);
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => toggleWidget(w.id)}
                    className={`ui-pill min-h-[1.9rem] px-2.5 text-[11px] ${on ? 'ui-pill-active' : ''}`}
                  >
                    {w.label}
                  </button>
                );
              })}
            </div>
          </SurfaceCard>
        </aside>

        {/* RIGHT COLUMN: Live Component & Widget Stage */}
        <main className="min-w-0">
          <div className={`mx-auto w-full transition-all duration-300 space-y-5 ${previewWidthClass}`}>
            {/* 1. Sticky Top Glass Panel + Bottom Floating Capsule Nav */}
            {activeWidgets.includes('chrome') && (
              <section className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    1. 상·하단 글래스 패널 &amp; 캡슐 내비게이션
                  </h2>
                  <button
                    type="button"
                    onClick={() => setCapsuleDragging((v) => !v)}
                    className="ui-pill min-h-[1.75rem] px-2.5 text-[11px]"
                  >
                    {capsuleDragging ? '캡슐 드래그 상태 ON' : '캡슐 드래그 미리보기'}
                  </button>
                </div>

                {/* Top Glass Panel Preview */}
                <div
                  className="rounded-2xl border px-4 py-3.5 flex items-center justify-between gap-2"
                  style={{
                    background: 'var(--morph-sheen), var(--morph-bg-elevated)',
                    borderColor: 'var(--morph-border)',
                    boxShadow: 'var(--morph-highlight), var(--morph-shadow)',
                    backdropFilter: 'var(--morph-blur)',
                    WebkitBackdropFilter: 'var(--morph-blur)',
                  }}
                >
                  <div>
                    <div className="text-fluid-title font-black tracking-tight">증상 현황</div>
                    <div className="text-fluid-meta text-slate-500 dark:text-slate-400">
                      추적 질병 4개 · 누적 8건 · 7일 평균 4.8
                    </div>
                  </div>
                  <button type="button" className="ui-btn-primary">
                    <Plus size={15} />
                    <span>기록</span>
                  </button>
                </div>

                {/* Bottom Capsule Nav Preview */}
                <div
                  className={`mx-auto transition-all duration-200 border grid grid-cols-4 gap-1 p-1.5 ${
                    capsuleDragging ? 'max-w-[92%] rounded-full scale-[1.02]' : 'rounded-2xl'
                  }`}
                  style={{
                    background: 'var(--morph-sheen), var(--morph-bg-elevated)',
                    borderColor: 'var(--morph-border)',
                    boxShadow: 'var(--morph-highlight), var(--morph-shadow-elevated)',
                    backdropFilter: 'var(--morph-blur)',
                    WebkitBackdropFilter: 'var(--morph-blur)',
                  }}
                >
                  {[
                    { icon: Home, label: '대시보드', active: true },
                    { icon: HistoryIcon, label: '기록내역', active: false },
                    { icon: FileText, label: '진단·실손', active: false },
                    { icon: SettingsIcon, label: '설정', active: false },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    return (
                      <div
                        key={tab.label}
                        className={`flex flex-col items-center justify-center py-2 rounded-full text-[11px] font-bold gap-0.5 ${
                          tab.active ? 'ui-pill-active' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        <Icon size={16} />
                        <span>{tab.label}</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 2. Colored Glass Surfaces */}
            {activeWidgets.includes('coloredCards') && (
              <section className="space-y-3">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                  2. 글래스 · 컬러드 글래스 카드 6종
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <SurfaceCard variant="default" className="space-y-1">
                    <span className="text-xs font-extrabold">Default Frosted Glass</span>
                    <p className="text-fluid-meta text-slate-600 dark:text-slate-300">
                      상단 스페큘러 + 하단 림 반사가 얹힌 기본 서리 유리 카드
                    </p>
                  </SurfaceCard>
                  <SurfaceCard variant="elevated" className="space-y-1">
                    <span className="text-xs font-extrabold">Elevated Studio Glass</span>
                    <p className="text-fluid-meta text-slate-600 dark:text-slate-300">
                      모달·강조 패널에 쓰는 더 깊은 그림자와 고밀도 유리
                    </p>
                  </SurfaceCard>
                  <div className="ui-glass-accent rounded-[var(--glass-card-radius)] p-4 space-y-1">
                    <span className="text-xs font-extrabold text-semantic-accent">Accent Colored Glass</span>
                    <p className="text-fluid-meta text-slate-700 dark:text-slate-200">
                      선택된 강조색이 스며든 반투명 컬러드 글래스 표면
                    </p>
                  </div>
                  <div className="ui-glass-warn rounded-[var(--glass-card-radius)] p-4 space-y-1">
                    <span className="text-xs font-extrabold text-amber-800 dark:text-amber-300">Warn Amber Glass</span>
                    <p className="text-fluid-meta text-slate-700 dark:text-slate-200">
                      미분류 알림·약 부족·면책 안내용 앰버 컬러드 글래스
                    </p>
                  </div>
                  <div className="ui-glass-danger rounded-[var(--glass-card-radius)] p-4 space-y-1">
                    <span className="text-xs font-extrabold text-rose-700 dark:text-rose-300">Danger Rose Glass</span>
                    <p className="text-fluid-meta text-slate-700 dark:text-slate-200">
                      응급 경고·위험 징후·삭제 확인용 로즈 컬러드 글래스
                    </p>
                  </div>
                  <div className="ui-glass-success rounded-[var(--glass-card-radius)] p-4 space-y-1">
                    <span className="text-xs font-extrabold text-emerald-700 dark:text-emerald-300">Success Emerald Glass</span>
                    <p className="text-fluid-meta text-slate-700 dark:text-slate-200">
                      암호화 검증 완료·호전 추세용 에메랄드 컬러드 글래스
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* 3. Colored Glass Buttons & Interactive Controls */}
            {activeWidgets.includes('controls') && (
              <section className="space-y-3">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                  3. 컬러드 글래스 버튼 · 컨트롤 풀세트
                </h2>
                <SurfaceCard variant="default" className="space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="ui-btn-primary">강조 컬러드 버튼</button>
                    <button type="button" className="ui-btn-warn">주의 앰버 글래스</button>
                    <button type="button" className="ui-btn-danger">위험 로즈 글래스</button>
                    <button type="button" className="ui-btn-secondary">보조 서리 글래스</button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="ui-pill ui-pill-active">활성 컬러드 필</span>
                    <span className="ui-pill">기본 글래스 필</span>
                    <span className="ui-badge ui-glass-warn text-amber-800 dark:text-amber-300">⚠ 약 부족</span>
                    <span className="ui-badge ui-glass-danger text-rose-700 dark:text-rose-300">NRS 8 극심</span>
                    <span className="ui-badge ui-glass-success text-emerald-700 dark:text-emerald-300">✓ AES-256</span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="ui-segmented flex gap-1">
                      {(
                        [
                          { id: 'all', label: '전체' },
                          { id: 'warn', label: '주의(7+)' },
                          { id: 'good', label: '호전됨' },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setSegTab(t.id)}
                          className={`ui-segmented-btn px-3 ${segTab === t.id ? 'ui-segmented-btn-active' : ''}`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={demoToggle}
                      onClick={() => setDemoToggle((v) => !v)}
                      className={`w-12 h-6 rounded-full transition-all ${
                        demoToggle ? 'ui-toggle-on' : 'bg-slate-400/30 dark:bg-slate-700/70'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                          demoToggle ? 'translate-x-7' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  <input
                    type="text"
                    readOnly
                    value="오래 앉아 있을 때 허리 묵직함 (글래스 입력창 테스트)"
                    className="ui-input"
                  />
                </SurfaceCard>
              </section>
            )}

            {/* 4. Real Dashboard Condition Card & Unassigned Banner */}
            {activeWidgets.includes('dashboard') && (
              <section className="space-y-3">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                  4. 실제 대시보드 위젯 (미분류 배너 + 질병 카드)
                </h2>

                <div className="ui-glass-warn rounded-[var(--glass-card-radius)] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-[11rem] flex-1 space-y-0.5">
                    <div className="text-fluid-body font-extrabold text-amber-900 dark:text-amber-200">
                      질병 미분류 증상 1건 · 분류가 필요해요
                    </div>
                    <p className="text-fluid-meta text-amber-800/85 dark:text-amber-300/85">
                      머리/두통 기록을 질병으로 묶어 추이를 추적하세요
                    </p>
                  </div>
                  <button type="button" className="ui-btn-warn shrink-0">분류하기</button>
                </div>

                <SurfaceCard variant="default" className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h3 className="text-fluid-section font-extrabold">요추 염좌</h3>
                        <span className="ui-badge bg-semantic-accent-soft text-semantic-accent">
                          <Pill size={11} /> 2
                        </span>
                        <span className="ui-badge ui-glass-warn text-amber-800 dark:text-amber-300">
                          ⚠ 약 부족
                        </span>
                      </div>
                      <p className="text-fluid-meta text-slate-500 dark:text-slate-400">
                        허리/요통 · 3건 · 평균 6.0
                      </p>
                      <div className="ui-glass-accent rounded-xl px-3 py-2 text-fluid-meta font-semibold text-semantic-accent flex items-center gap-2">
                        <Calendar size={13} className="shrink-0" />
                        <span>진료 2026-11-30 · 요추 X-ray 검사 및 염좌 소견</span>
                      </div>
                    </div>
                    <div className="ui-glass-success w-10 h-10 rounded-xl flex items-center justify-center font-black text-base text-emerald-700 dark:text-emerald-300 shrink-0">
                      4
                    </div>
                  </div>
                </SurfaceCard>
              </section>
            )}

            {/* 5. Interactive Quick Pain Logger (Colored Glass NRS 1..10) */}
            {activeWidgets.includes('quickLogger') && (
              <section className="space-y-3">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                  5. 3초 빠른 통증 기록 (클릭 가능 NRS 컬러드 글래스)
                </h2>
                <SurfaceCard variant="default" className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-fluid-body font-extrabold flex items-center gap-1.5">
                      <Activity size={16} className="text-semantic-accent" /> 통증 강도 선택
                    </span>
                    <span
                      className={`ui-badge ${
                        demoNrs >= 7
                          ? 'ui-glass-danger text-rose-700 dark:text-rose-300'
                          : demoNrs >= 4
                          ? 'ui-glass-warn text-amber-800 dark:text-amber-300'
                          : 'ui-glass-success text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      NRS {demoNrs} / 10
                    </span>
                  </div>
                  <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
                      const active = demoNrs === n;
                      const activeClass =
                        n >= 7
                          ? 'ui-btn-danger'
                          : n >= 4
                          ? 'ui-btn-warn'
                          : 'ui-btn-primary';
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setDemoNrs(n)}
                          className={`min-h-[2.6rem] rounded-xl font-black text-sm transition-all ${
                            active ? activeClass : 'ui-glass-chip justify-center'
                          }`}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </SurfaceCard>
              </section>
            )}

            {/* 6. Lock Screen Emblem & Glass Keypad Preview */}
            {activeWidgets.includes('lockScreen') && (
              <section className="space-y-3">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                  6. 잠금화면 글래스 엠블럼 &amp; 키패드
                </h2>
                <div className="relative overflow-hidden rounded-3xl lock-ambient-shell p-6 text-white border border-white/15">
                  <AmbientBackdrop variant="lock" positioning="contained" />
                  <div className="relative z-10 flex flex-col items-center gap-4">
                    <div className="relative flex h-20 w-20 items-center justify-center rounded-[1.6rem] lock-emblem-glass">
                      <BrandLogo size={54} showFrame={false} />
                      <span className="absolute -bottom-1.5 -right-1.5 flex h-6 w-6 items-center justify-center rounded-full border border-white/25 bg-slate-900/90 text-semantic-accent">
                        <Lock size={12} />
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      {['1', '2', '3', '4', '5', '6'].map((digit) => (
                        <button
                          key={digit}
                          type="button"
                          className="h-14 w-14 rounded-full lock-key-glass text-lg font-bold text-slate-100 active:scale-90 transition-transform"
                        >
                          {digit}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* 7. Onboarding Hero & Security Card */}
            {activeWidgets.includes('onboarding') && (
              <section className="space-y-3">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                  7. 초기 진입 · 보안 고지 컬러드 글래스
                </h2>
                <SurfaceCard variant="elevated" className="flex items-center gap-3.5">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl surface-card-default shrink-0">
                    <BrandLogo size={40} showFrame={false} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-fluid-section font-black tracking-wide">BIGNAL VAULT</div>
                    <p className="text-fluid-meta text-slate-600 dark:text-slate-300">
                      PBKDF2 600k + AES-256-GCM + 상·하단 듀얼 광원 글래스모피즘
                    </p>
                  </div>
                  <span className="ui-badge ui-glass-success text-emerald-700 dark:text-emerald-300 shrink-0">
                    <ShieldCheck size={12} /> 격리됨
                  </span>
                </SurfaceCard>
              </section>
            )}

            {/* 8. Live App Mini Preview (iframe /) */}
            {activeWidgets.includes('liveApp') && (
              <section className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    8. 실제 앱 라이브 미리보기 (저장 버튼 누르면 자동 반영)
                  </h2>
                  <button
                    type="button"
                    onClick={() => setIframeKey((k) => k + 1)}
                    className="ui-pill min-h-[1.75rem] px-2.5 text-[11px]"
                  >
                    <RefreshCw size={11} /> 새로고침
                  </button>
                </div>
                <div className="surface-card-elevated rounded-3xl overflow-hidden border">
                  <iframe
                    key={iframeKey}
                    src="/"
                    title="Body Signal Live Preview"
                    className="w-full h-[680px] border-0 bg-transparent"
                  />
                </div>
              </section>
            )}
          </div>
        </main>
      </div>

      {/* Import JSON Modal */}
      {importOpen && (
        <div
          onClick={() => setImportOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg surface-card-elevated rounded-2xl p-5 space-y-3"
          >
            <h3 className="text-sm font-black">Glass Tokens JSON 불러오기</h3>
            <textarea
              rows={12}
              value={importDraft}
              onChange={(e) => setImportDraft(e.target.value)}
              className="ui-input font-mono text-[11px]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="ui-btn-secondary"
              >
                취소
              </button>
              <button type="button" onClick={handleApplyImport} className="ui-btn-primary">
                적용하기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GlassLabPage;
