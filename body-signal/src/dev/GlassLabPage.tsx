import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  FileText,
  FlaskConical,
  Grid2x2,
  Home,
  Layers,
  Lightbulb,
  Lock,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings as SettingsIcon,
  Shield,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { AmbientBackdrop } from '../components/AmbientBackdrop';
import { BrandLogo } from '../components/BrandLogo';
import {
  applyGlassTokensToDocument,
  DEFAULT_GLASS_TOKENS,
  GLASS_PRESETS,
  resolvePrimaryLightVector,
  sampleColorCaustic2D,
  sampleMaterial2D,
  sanitizeGlassTokenConfig,
  type GlassBackdropStyle,
  type GlassLightKind,
  type GlassLightMotion,
  type GlassLightSource,
  type GlassModeTokens,
  type GlassTokenConfig,
} from '../utils/glassTokens';
import type { ResolvedVisualQuality as VisualQualityTier } from '../utils/visualQuality';

type AccentColor = 'emerald' | 'teal' | 'blue' | 'indigo' | 'rose' | 'amber';

type PreviewWidgetId =
  | 'opticsBench'
  | 'chromePanels'
  | 'coloredCards'
  | 'controls'
  | 'dashboardCard'
  | 'painScale'
  | 'lockScreen'
  | 'onboarding'
  | 'liveIframe';

type ControlTab = 'palette2d' | 'lighting' | 'advanced';
type RefractionOverlayMode = 'none' | 'grid' | 'color-bars' | 'editorial';

const ACCENT_OPTIONS: { id: AccentColor; label: string; hex: string }[] = [
  { id: 'emerald', label: '에메랄드', hex: '#10b981' },
  { id: 'teal', label: '틸', hex: '#14b8a6' },
  { id: 'blue', label: '블루', hex: '#3b82f6' },
  { id: 'indigo', label: '인디고', hex: '#6366f1' },
  { id: 'rose', label: '로즈', hex: '#f43f5e' },
  { id: 'amber', label: '앰버', hex: '#f59e0b' },
];

const LIGHT_COLOR_SWATCHES = [
  { label: '액센트 연동', value: 'accent', preview: 'var(--accent)' },
  { label: '쿨 화이트', value: '#e6f4ff', preview: '#e6f4ff' },
  { label: '순백', value: '#ffffff', preview: '#ffffff' },
  { label: '웜 선라이트', value: '#fef3c7', preview: '#fef3c7' },
  { label: '시안', value: '#38bdf8', preview: '#38bdf8' },
  { label: '인디고', value: '#818cf8', preview: '#818cf8' },
  { label: '로즈', value: '#f43f5e', preview: '#f43f5e' },
  { label: '앰버', value: '#f59e0b', preview: '#f59e0b' },
];

const BACKDROP_STYLE_OPTIONS: { id: GlassBackdropStyle; label: string }[] = [
  { id: 'studio', label: '스튜디오' },
  { id: 'mesh', label: '메쉬 라이트' },
  { id: 'prism-waves', label: '프리즘 웨이브' },
  { id: 'architectural-grid', label: '건축 격자' },
];

const LIGHT_BASE_SWATCHES = ['#edf2f7', '#e2ebf5', '#f5f0ea', '#dce7f3', '#ffffff'];
const DARK_BASE_SWATCHES = ['#040812', '#070b18', '#090910', '#031116', '#000000'];

const WIDGET_META: { id: PreviewWidgetId; label: string }[] = [
  { id: 'opticsBench', label: '3D 굴절·투영 벤치' },
  { id: 'chromePanels', label: '상·하단 패널 + 캡슐' },
  { id: 'coloredCards', label: '컬러드 글래스 카드' },
  { id: 'controls', label: '버튼 · 토글 · 세그먼트' },
  { id: 'dashboardCard', label: '대시보드 질병 카드' },
  { id: 'painScale', label: '통증 NRS 컬러 로거' },
  { id: 'lockScreen', label: '잠금화면 엠블럼/키패드' },
  { id: 'onboarding', label: '초기 온보딩' },
  { id: 'liveIframe', label: '실제 앱 라이브(iframe)' },
];

// ============================================================================
// Reusable Tactile 2D XY Material Palette Pad (Color-Picker Style)
// ============================================================================

interface XYPadProps {
  title: string;
  subtitle: string;
  x: number;
  y: number;
  onChange: (x: number, y: number) => void;
  corners: { tl: string; tr: string; bl: string; br: string };
  xAxisLabel: string;
  yAxisLabel: string;
  gradientCss: string;
  readout: string;
  testId: string;
}

const XYMaterialPad: React.FC<XYPadProps> = ({
  title,
  subtitle,
  x,
  y,
  onChange,
  corners,
  xAxisLabel,
  yAxisLabel,
  gradientCss,
  readout,
  testId,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const emitFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const el = padRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const ny = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
      onChange(Number(nx.toFixed(3)), Number(ny.toFixed(3)));
    },
    [onChange]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    emitFromClient(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    emitFromClient(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-extrabold text-slate-900 dark:text-slate-100">{title}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">{subtitle}</p>
        </div>
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 shrink-0">
          {Math.round(x * 100)}, {Math.round((1 - y) * 100)}
        </span>
      </div>

      <div
        ref={padRef}
        data-testid={testId}
        role="slider"
        tabIndex={0}
        aria-label={title}
        aria-valuetext={readout}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative h-44 w-full rounded-2xl overflow-hidden cursor-crosshair select-none touch-none border border-slate-300/80 dark:border-slate-700 shadow-inner"
        style={{ background: gradientCss }}
      >
        {/* Fine optical coordinate grid */}
        <div
          className="absolute inset-0 pointer-events-none opacity-35"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.45) 1px, transparent 1px)',
            backgroundSize: '25% 25%',
          }}
        />

        {/* Corner anchors */}
        <span className="pointer-events-none absolute top-2 left-2.5 text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-slate-950/55 text-white backdrop-blur-sm">
          {corners.tl}
        </span>
        <span className="pointer-events-none absolute top-2 right-2.5 text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-slate-950/55 text-white backdrop-blur-sm">
          {corners.tr}
        </span>
        <span className="pointer-events-none absolute bottom-2 left-2.5 text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-slate-950/55 text-white backdrop-blur-sm">
          {corners.bl}
        </span>
        <span className="pointer-events-none absolute bottom-2 right-2.5 text-[10px] font-extrabold px-1.5 py-0.5 rounded-md bg-slate-950/55 text-white backdrop-blur-sm">
          {corners.br}
        </span>

        {/* Live crosshair lines */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 w-px bg-white/60"
          style={{ left: `${x * 100}%` }}
        />
        <div
          className="pointer-events-none absolute left-0 right-0 h-px bg-white/60"
          style={{ top: `${y * 100}%` }}
        />

        {/* Draggable crystal puck */}
        <div
          className="pointer-events-none absolute z-20 w-6 h-6 -ml-3 -mt-3 rounded-full border-2 border-white shadow-[0_0_0_2px_rgba(15,23,42,0.55),0_4px_14px_rgba(0,0,0,0.45)] flex items-center justify-center"
          style={{
            left: `${x * 100}%`,
            top: `${y * 100}%`,
            background: 'radial-gradient(circle at 35% 30%, rgba(255,255,255,0.95), rgba(255,255,255,0.2))',
          }}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-slate-900" />
        </div>
      </div>

      <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
        <span>↔ {xAxisLabel}</span>
        <span>↕ {yAxisLabel}</span>
      </div>
      <div className="text-[11px] font-mono text-slate-700 dark:text-slate-300 bg-slate-100/90 dark:bg-slate-800/70 rounded-lg px-2.5 py-1.5 border border-slate-200/70 dark:border-slate-700/70">
        {readout}
      </div>
    </div>
  );
};

// ============================================================================
// Interactive 2D Light Stage Map (Drag Lights & See Floor Caustic Direction)
// ============================================================================

interface LightStageMapProps {
  lights: GlassLightSource[];
  selectedLightId: string | null;
  onSelectLight: (id: string) => void;
  onMoveLight: (id: string, x: number, y: number) => void;
  isDark: boolean;
}

const LightStageMap: React.FC<LightStageMapProps> = ({
  lights,
  selectedLightId,
  onSelectLight,
  onMoveLight,
  isDark,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingIdRef = useRef<string | null>(null);
  const vec = useMemo(() => resolvePrimaryLightVector(lights, 160, isDark), [lights, isDark]);

  const updateFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const id = draggingIdRef.current;
      const el = stageRef.current;
      if (!id || !el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.round(Math.min(108, Math.max(-8, ((clientX - rect.left) / rect.width) * 100)));
      const ny = Math.round(Math.min(114, Math.max(-14, ((clientY - rect.top) / rect.height) * 100)));
      onMoveLight(id, nx, ny);
    },
    [onMoveLight]
  );

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
          2D 조명 무대 (광원 핀을 드래그해 각도·투영 이동)
        </span>
        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
          투영 ({vec.causticDx}px, {vec.causticDy}px)
        </span>
      </div>

      <div
        ref={stageRef}
        data-testid="light-stage-map"
        onPointerDown={(e) => {
          if (!selectedLightId) return;
          draggingIdRef.current = selectedLightId;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (draggingIdRef.current) updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={() => {
          draggingIdRef.current = null;
        }}
        onPointerLeave={() => {
          draggingIdRef.current = null;
        }}
        className="relative h-44 w-full rounded-2xl overflow-hidden select-none touch-none border border-slate-300 dark:border-slate-700"
        style={{
          background: isDark
            ? 'radial-gradient(circle at 50% 50%, #111c33 0%, #050914 100%)'
            : 'radial-gradient(circle at 50% 50%, #f8fafc 0%, #dbe5f0 100%)',
        }}
      >
        {/* Center virtual glass card + projected caustic vector preview */}
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 w-24 h-12 -ml-12 -mt-6 rounded-xl border border-white/60 dark:border-white/30 bg-white/30 dark:bg-white/10 backdrop-blur-sm flex items-center justify-center text-[10px] font-bold text-slate-700 dark:text-slate-200"
          style={{
            boxShadow: `${Math.round(vec.causticDx * 0.7)}px ${Math.round(
              vec.causticDy * 0.7
            )}px 18px -2px color-mix(in srgb, var(--accent) 72%, transparent)`,
          }}
        >
          GLASS
        </div>

        {/* Light direction ray SVG */}
        <svg className="pointer-events-none absolute inset-0 w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
          <line
            x1={Math.min(98, Math.max(2, vec.x))}
            y1={Math.min(98, Math.max(2, vec.y))}
            x2={50 + vec.causticDx * 1.15}
            y2={50 + vec.causticDy * 1.15}
            stroke="var(--accent)"
            strokeWidth="0.9"
            strokeDasharray="2.5 2"
            opacity="0.7"
          />
          <circle
            cx={50 + vec.causticDx * 1.15}
            cy={50 + vec.causticDy * 1.15}
            r="2.4"
            fill="var(--accent)"
            opacity="0.85"
          />
        </svg>

        {/* Draggable light pins */}
        {lights.map((light) => {
          const isSelected = light.id === selectedLightId;
          const pinColor = light.color === 'accent' ? 'var(--accent)' : light.color;
          const clampedX = Math.min(96, Math.max(4, light.x));
          const clampedY = Math.min(94, Math.max(6, light.y));
          return (
            <button
              key={light.id}
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelectLight(light.id);
                draggingIdRef.current = light.id;
                stageRef.current?.setPointerCapture?.(e.pointerId);
              }}
              style={{
                left: `${clampedX}%`,
                top: `${clampedY}%`,
                backgroundColor: pinColor,
                opacity: light.enabled ? 1 : 0.35,
                boxShadow: light.enabled
                  ? `0 0 ${Math.round(10 + light.intensity * 14)}px ${pinColor}`
                  : 'none',
              }}
              title={`${light.name} (${light.x}%, ${light.y}%)`}
              className={`absolute -ml-3.5 -mt-3.5 w-7 h-7 rounded-full border-2 flex items-center justify-center text-[9px] font-black cursor-grab active:cursor-grabbing transition-transform ${
                isSelected
                  ? 'border-white scale-115 ring-2 ring-slate-900 dark:ring-white z-20'
                  : 'border-white/80 z-10'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-slate-950/70" />
            </button>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// Compact Advanced Slider Row
// ============================================================================

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({ label, value, min, max, step, unit = '', onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="font-semibold text-slate-700 dark:text-slate-200">{label}</span>
      <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-800 dark:text-slate-100">
        {Number.isInteger(step) ? Math.round(value) : value.toFixed(2)}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-emerald-500 bg-slate-300/80 dark:bg-slate-700"
    />
  </div>
);

// ============================================================================
// Main Glass Lab Page (DEV-Only Optical Glass, 2D Palette & Light Studio)
// ============================================================================

export const GlassLabPage: React.FC = () => {
  const [config, setConfig] = useState<GlassTokenConfig>(() =>
    sanitizeGlassTokenConfig(DEFAULT_GLASS_TOKENS)
  );
  const [mode, setMode] = useState<'light' | 'dark'>('dark');
  const [accent, setAccent] = useState<AccentColor>('emerald');
  const [quality, setQuality] = useState<VisualQualityTier>('high');
  const [frameWidth, setFrameWidth] = useState<'mobile' | 'tablet' | 'wide'>('mobile');
  const [controlTab, setControlTab] = useState<ControlTab>('palette2d');
  const [refractOverlay, setRefractOverlay] = useState<RefractionOverlayMode>('editorial');
  const [selectedLightId, setSelectedLightId] = useState<string>(
    DEFAULT_GLASS_TOKENS.lights[0]?.id || 'light-overhead-key'
  );
  const [enabledWidgets, setEnabledWidgets] = useState<Record<PreviewWidgetId, boolean>>({
    opticsBench: true,
    chromePanels: true,
    coloredCards: true,
    controls: true,
    dashboardCard: true,
    painScale: true,
    lockScreen: false,
    onboarding: false,
    liveIframe: false,
  });

  // Interactive preview widget states
  const [demoNrs, setDemoNrs] = useState(6);
  const [demoSegment, setDemoSegment] = useState<'list' | 'calendar' | 'stats'>('list');
  const [demoToggle, setDemoToggle] = useState(true);
  const [demoCapsuleScrub, setDemoCapsuleScrub] = useState(false);

  // Save / Import feedback (persists banner across Vite's automatic JSON reload)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(() => {
    try {
      return sessionStorage.getItem('bignal_glass_lab_just_saved') ? 'saved' : 'idle';
    } catch {
      return 'idle';
    }
  });
  const [saveMessage, setSaveMessage] = useState(() => {
    try {
      const ts = sessionStorage.getItem('bignal_glass_lab_just_saved');
      if (ts) {
        sessionStorage.removeItem('bignal_glass_lab_just_saved');
        return `src/styles/glassTokens.json 저장 & 적용 완료 (${ts})! 실제 앱 및 다음 빌드에 즉시 반영됩니다.`;
      }
    } catch {
      // ignore
    }
    return '';
  });
  const [copiedJson, setCopiedJson] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [iframeKey, setIframeKey] = useState(0);

  // Apply live CSS tokens + SVG optical refraction filters + DOM attributes
  useEffect(() => {
    applyGlassTokensToDocument(config);
  }, [config]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', mode === 'dark');
    root.dataset.accent = accent;
    root.dataset.visualQuality = quality;
  }, [mode, accent, quality]);

  const activeTokens = config[mode];
  const activePad = activeTokens.padCoords || {
    materialX: 0.52,
    materialY: 0.25,
    colorX: 0.5,
    colorY: 0.32,
  };
  const primaryVec = useMemo(
    () => resolvePrimaryLightVector(config.lights, config.geometry.lightAngleDeg, mode === 'dark'),
    [config.lights, config.geometry.lightAngleDeg, mode]
  );

  const selectedLight = useMemo(
    () => config.lights.find((l) => l.id === selectedLightId) || config.lights[0] || null,
    [config.lights, selectedLightId]
  );

  const updateModeToken = <K extends keyof GlassModeTokens>(key: K, val: GlassModeTokens[K]) => {
    setConfig((prev) => ({
      ...prev,
      presetName: 'Custom Optical Glass',
      [mode]: { ...prev[mode], [key]: val },
    }));
    setSaveState('idle');
  };

  const handleMaterialPadChange = useCallback(
    (nx: number, ny: number) => {
      const isDark = mode === 'dark';
      const patch = sampleMaterial2D(nx, ny, isDark);
      setConfig((prev) => ({
        ...prev,
        presetName: 'Custom 2D Optical Glass',
        [mode]: {
          ...prev[mode],
          ...patch,
          padCoords: {
            ...(prev[mode].padCoords || { materialX: 0.5, materialY: 0.3, colorX: 0.5, colorY: 0.35 }),
            materialX: nx,
            materialY: ny,
          },
        },
      }));
      setSaveState('idle');
    },
    [mode]
  );

  const handleColorPadChange = useCallback(
    (nx: number, ny: number) => {
      const isDark = mode === 'dark';
      const patch = sampleColorCaustic2D(nx, ny, isDark);
      setConfig((prev) => ({
        ...prev,
        presetName: 'Custom 2D Optical Glass',
        [mode]: {
          ...prev[mode],
          ...patch,
          padCoords: {
            ...(prev[mode].padCoords || { materialX: 0.5, materialY: 0.3, colorX: 0.5, colorY: 0.35 }),
            colorX: nx,
            colorY: ny,
          },
        },
      }));
      setSaveState('idle');
    },
    [mode]
  );

  const updateLight = useCallback((id: string, patch: Partial<GlassLightSource>) => {
    setConfig((prev) => ({
      ...prev,
      presetName: 'Custom Light Rig',
      lights: prev.lights.map((l) => (l.id === id ? { ...l, ...patch } : l)),
    }));
    setSaveState('idle');
  }, []);

  const addLight = (kind: GlassLightKind) => {
    setConfig((prev) => {
      if (prev.lights.length >= 8) return prev;
      const newId = `light-${kind}-${Date.now().toString(36).slice(-4)}`;
      const defaults: Record<GlassLightKind, Omit<GlassLightSource, 'id'>> = {
        overhead: {
          name: '추가 상단 키라이트',
          enabled: true,
          kind: 'overhead',
          color: '#ffffff',
          x: 62,
          y: -4,
          size: 74,
          intensity: 1.05,
          motion: 'breathe',
        },
        spot: {
          name: '집중 스팟 라이트',
          enabled: true,
          kind: 'spot',
          color: '#38bdf8',
          x: 72,
          y: 26,
          size: 54,
          intensity: 1.15,
          motion: 'static',
        },
        ambient: {
          name: '추가 앰비언트 오브',
          enabled: true,
          kind: 'ambient',
          color: '#a855f7',
          x: 28,
          y: 66,
          size: 68,
          intensity: 0.9,
          motion: 'drift',
        },
        rim: {
          name: '추가 하단 업라이트',
          enabled: true,
          kind: 'rim',
          color: 'accent',
          x: 50,
          y: 108,
          size: 76,
          intensity: 0.85,
          motion: 'breathe',
        },
      };
      setSelectedLightId(newId);
      return {
        ...prev,
        presetName: 'Custom Light Rig',
        lights: [...prev.lights, { id: newId, ...defaults[kind] }],
      };
    });
    setSaveState('idle');
  };

  const removeLight = (id: string) => {
    setConfig((prev) => {
      if (prev.lights.length <= 1) return prev;
      const next = prev.lights.filter((l) => l.id !== id);
      if (selectedLightId === id && next[0]) {
        setSelectedLightId(next[0].id);
      }
      return { ...prev, presetName: 'Custom Light Rig', lights: next };
    });
    setSaveState('idle');
  };

  const handleSaveToProject = async () => {
    setSaveState('saving');
    setSaveMessage('');
    try {
      const payload = sanitizeGlassTokenConfig(config);
      const res = await fetch('/__dev/save-glass-tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `HTTP ${res.status}`);
      }
      const ts = new Date().toLocaleTimeString();
      try {
        sessionStorage.setItem('bignal_glass_lab_just_saved', ts);
      } catch {
        // ignore
      }
      setSaveState('saved');
      setSaveMessage(`src/styles/glassTokens.json 저장 & 적용 완료 (${ts})! 실제 앱 및 다음 빌드에 즉시 반영됩니다.`);
      setIframeKey((k) => k + 1);
    } catch (err) {
      setSaveState('error');
      setSaveMessage(err instanceof Error ? err.message : '저장 실패');
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(sanitizeGlassTokenConfig(config), null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleImportJson = () => {
    try {
      const parsed = JSON.parse(importText);
      const next = sanitizeGlassTokenConfig(parsed);
      setConfig(next);
      if (next.lights[0]) setSelectedLightId(next.lights[0].id);
      setImportOpen(false);
      setImportText('');
      setSaveState('idle');
    } catch {
      setSaveState('error');
      setSaveMessage('유효한 JSON 형식이 아닙니다.');
    }
  };

  const toggleWidget = (id: PreviewWidgetId) => {
    setEnabledWidgets((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const previewFrameClass = useMemo(() => {
    if (frameWidth === 'mobile') return 'w-full max-w-[396px]';
    if (frameWidth === 'tablet') return 'w-full max-w-[768px]';
    return 'w-full max-w-none';
  }, [frameWidth]);

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Studio Toolbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md px-4 py-2.5">
        <div className="max-w-[1620px] mx-auto flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <FlaskConical className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-extrabold tracking-tight">
                  Bignal 3D Optical Glass &amp; Light Lab
                </h1>
                <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                  DEV ONLY · v2 Optics
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                2D 팔레트 일괄 튜닝 · 실제 배경 광학 굴절 · 조명 커스텀 · 바닥 코우스틱 투영 → 프로젝트 직접 저장
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <a
              href="/"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              실제 앱 열기
            </a>
            <button
              type="button"
              onClick={() => {
                const reset = sanitizeGlassTokenConfig(DEFAULT_GLASS_TOKENS);
                setConfig(reset);
                if (reset.lights[0]) setSelectedLightId(reset.lights[0].id);
                setSaveState('idle');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              기본값
            </button>
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
            >
              {copiedJson ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedJson ? '복사됨' : 'JSON'}
            </button>
            <button
              type="button"
              onClick={() => setImportOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              불러오기
            </button>
            <button
              type="button"
              onClick={handleSaveToProject}
              disabled={saveState === 'saving'}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-extrabold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm disabled:opacity-60 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              {saveState === 'saving'
                ? '저장 중...'
                : saveState === 'saved'
                ? '프로젝트에 저장됨 ✓'
                : '프로젝트에 저장 & 적용'}
            </button>
          </div>
        </div>

        {saveMessage && (
          <div
            className={`max-w-[1620px] mx-auto mt-2 px-3 py-1.5 rounded-lg text-xs font-semibold ${
              saveState === 'error'
                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30'
            }`}
          >
            {saveMessage}
          </div>
        )}

        {importOpen && (
          <div className="max-w-[1620px] mx-auto mt-2 p-3 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 space-y-2">
            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              rows={4}
              placeholder="glassTokens.json 내용을 붙여넣으세요..."
              className="w-full rounded-lg p-2 text-xs font-mono bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="px-2.5 py-1 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700"
              >
                취소
              </button>
              <button
                type="button"
                onClick={handleImportJson}
                className="px-3 py-1 rounded-lg text-xs font-bold bg-emerald-600 text-white"
              >
                적용
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Main Split Studio */}
      <div className="flex-1 max-w-[1620px] w-full mx-auto grid grid-cols-1 lg:grid-cols-[420px_1fr] gap-4 p-4">
        {/* LEFT CONTROL DOCK */}
        <aside className="space-y-3 lg:max-h-[calc(100vh-88px)] lg:overflow-y-auto pr-1">
          {/* Quick Environment Bar: Mode + Accent + Quality */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 flex-1">
                <button
                  type="button"
                  onClick={() => setMode('light')}
                  className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    mode === 'light'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" /> 라이트
                </button>
                <button
                  type="button"
                  onClick={() => setMode('dark')}
                  className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    mode === 'dark'
                      ? 'bg-slate-950 text-white shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" /> 다크
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                {(['high', 'balanced', 'low'] as VisualQualityTier[]).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setQuality(tier)}
                    className={`px-2 py-1.5 rounded-lg text-[10px] font-bold ${
                      quality === tier
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {tier === 'high' ? '최고' : tier === 'balanced' ? '균형' : '절전'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">컬러드 글래스 색</span>
              <div className="flex items-center gap-1.5">
                {ACCENT_OPTIONS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setAccent(a.id)}
                    title={a.label}
                    className={`w-6 h-6 rounded-full border-2 transition-transform ${
                      accent === a.id
                        ? 'scale-110 border-slate-900 dark:border-white'
                        : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: a.hex }}
                  />
                ))}
              </div>
            </div>
          </section>

          {/* 3 Primary Studio Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setControlTab('palette2d')}
              className={`flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-extrabold transition-colors ${
                controlTab === 'palette2d'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Palette className="w-3.5 h-3.5" /> 2D 팔레트
            </button>
            <button
              type="button"
              onClick={() => setControlTab('lighting')}
              className={`flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-extrabold transition-colors ${
                controlTab === 'lighting'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5" /> 조명·배경
            </button>
            <button
              type="button"
              onClick={() => setControlTab('advanced')}
              className={`flex items-center justify-center gap-1 py-2 rounded-xl text-xs font-extrabold transition-colors ${
                controlTab === 'advanced'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" /> 고급 광학
            </button>
          </div>

          {/* TAB 1: 2D XY MATERIAL & COLOR-CAUSTIC PALETTES */}
          {controlTab === 'palette2d' && (
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-3.5 space-y-4">
              {/* 1-Click Optical Presets */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  원클릭 실험 프리셋
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {GLASS_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        const next = sanitizeGlassTokenConfig(p.config);
                        setConfig(next);
                        if (next.lights[0]) setSelectedLightId(next.lights[0].id);
                        setSaveState('idle');
                      }}
                      className={`text-left px-2.5 py-2 rounded-xl border text-xs transition-colors ${
                        config.presetName === p.config.presetName
                          ? 'border-emerald-500 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600'
                      }`}
                    >
                      <div className="font-extrabold leading-tight">{p.labelKo}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                        {p.descriptionKo}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* 2D XY Pad #1: Glass Physical Optics Space */}
              <XYMaterialPad
                testId="material-xy-pad"
                title="1. 유리 물성 2D 팔레트"
                subtitle="한 점만 드래그해 굴절·블러·두께·입체 돔 반사를 조화롭게 일괄 배분"
                x={activePad.materialX}
                y={activePad.materialY}
                onChange={handleMaterialPadChange}
                corners={{
                  tl: '초투명 프리즘 렌즈',
                  tr: '조각 리퀴드 글래스',
                  bl: '맑은 미니멀 유리',
                  br: '고밀도 서리 유리',
                }}
                xAxisLabel="투명 크리스탈 ↔ 서리 프로스트"
                yAxisLabel="과감한 3D 입체굴절 ↔ 차분한 유리"
                gradientCss="linear-gradient(180deg, rgba(56,189,248,0.0) 0%, rgba(15,23,42,0.58) 100%), linear-gradient(90deg, #06b6d4 0%, #6366f1 48%, #cbd5e1 100%)"
                readout={`굴절 ${activeTokens.refractionPx}px · 블러 ${activeTokens.blurPx}px · 두께 ${activeTokens.thicknessPx}px · 채도 ${activeTokens.saturate.toFixed(
                  2
                )}x`}
              />

              {/* 2D XY Pad #2: Colored Glass & Floor Caustic Projection Space */}
              <XYMaterialPad
                testId="color-caustic-xy-pad"
                title="2. 컬러드 글래스 · 바닥 투영 2D 팔레트"
                subtitle="유색 유리 농도와 바닥으로 쏟아지는 굴절 빛(코우스틱)·RGB 분산을 일괄 제어"
                x={activePad.colorX}
                y={activePad.colorY}
                onChange={handleColorPadChange}
                corners={{
                  tl: '크리스탈 프리즘 투영',
                  tr: '스테인드 바닥 코우스틱',
                  bl: '은은한 틴트',
                  br: '매트 컬러드 글래스',
                }}
                xAxisLabel="연한 틴트 ↔ 진한 스테인드"
                yAxisLabel="강렬한 바닥 빛투영 ↔ 차분한 반사"
                gradientCss="linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(15,23,42,0.72) 100%), linear-gradient(90deg, #38bdf8 0%, #10b981 45%, #f43f5e 100%)"
                readout={`바닥투영 ${Math.round(activeTokens.causticStrength * 100)}% · 분산 ${Math.round(
                  activeTokens.dispersion * 100
                )}% · 컬러농도 ${activeTokens.coloredTintPct}%`}
              />
            </section>
          )}

          {/* TAB 2: CUSTOM LIGHT RIG & BACKDROP STUDIO */}
          {controlTab === 'lighting' && (
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-3.5 space-y-4">
              {/* Draggable 2D Stage */}
              <LightStageMap
                lights={config.lights}
                selectedLightId={selectedLight?.id || null}
                onSelectLight={setSelectedLightId}
                onMoveLight={(id, x, y) => updateLight(id, { x, y })}
                isDark={mode === 'dark'}
              />

              {/* Add Light Buttons */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    광원 추가 ({config.lights.length}/8)
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => addLight('overhead')}
                    disabled={config.lights.length >= 8}
                    className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-700 hover:border-emerald-500 disabled:opacity-40"
                  >
                    <Plus className="w-3 h-3" /> 상단 키라이트
                  </button>
                  <button
                    type="button"
                    onClick={() => addLight('spot')}
                    disabled={config.lights.length >= 8}
                    className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-700 hover:border-emerald-500 disabled:opacity-40"
                  >
                    <Plus className="w-3 h-3" /> 집중 스팟
                  </button>
                  <button
                    type="button"
                    onClick={() => addLight('ambient')}
                    disabled={config.lights.length >= 8}
                    className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-700 hover:border-emerald-500 disabled:opacity-40"
                  >
                    <Plus className="w-3 h-3" /> 앰비언트 오브
                  </button>
                  <button
                    type="button"
                    onClick={() => addLight('rim')}
                    disabled={config.lights.length >= 8}
                    className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-bold border border-slate-200 dark:border-slate-700 hover:border-emerald-500 disabled:opacity-40"
                  >
                    <Plus className="w-3 h-3" /> 하단 업라이트
                  </button>
                </div>
              </div>

              {/* Light List (Toggle / Select / Remove) */}
              <div className="space-y-1.5">
                {config.lights.map((light) => {
                  const isSel = selectedLight?.id === light.id;
                  const swatchColor = light.color === 'accent' ? 'var(--accent)' : light.color;
                  return (
                    <div
                      key={light.id}
                      onClick={() => setSelectedLightId(light.id)}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border cursor-pointer transition-colors ${
                        isSel
                          ? 'border-emerald-500 bg-emerald-500/10'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-400'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/70 shrink-0"
                          style={{ backgroundColor: swatchColor }}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">{light.name}</p>
                          <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                            {light.kind} · 세기 {Math.round(light.intensity * 100)}% · ({light.x}%, {light.y}%)
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            updateLight(light.id, { enabled: !light.enabled });
                          }}
                          title={light.enabled ? '광원 끄기' : '광원 켜기'}
                          className={`p-1.5 rounded-lg border text-xs ${
                            light.enabled
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              : 'border-slate-300 dark:border-slate-700 text-slate-400'
                          }`}
                        >
                          {light.enabled ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          disabled={config.lights.length <= 1}
                          onClick={(e) => {
                            e.stopPropagation();
                            removeLight(light.id);
                          }}
                          title="광원 삭제"
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-500 disabled:opacity-30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Selected Light Inspector */}
              {selectedLight && (
                <div className="rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 p-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold">선택 광원 설정: {selectedLight.name}</span>
                    <div className="flex gap-1">
                      {(['static', 'drift', 'breathe'] as GlassLightMotion[]).map((mot) => (
                        <button
                          key={mot}
                          type="button"
                          onClick={() => updateLight(selectedLight.id, { motion: mot })}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            selectedLight.motion === mot
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {mot === 'static' ? '고정' : mot === 'drift' ? '유영' : '호흡'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Color Swatches + Native Picker */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {LIGHT_COLOR_SWATCHES.map((sw) => (
                      <button
                        key={sw.value}
                        type="button"
                        title={sw.label}
                        onClick={() => updateLight(selectedLight.id, { color: sw.value })}
                        className={`w-6 h-6 rounded-full border-2 ${
                          selectedLight.color === sw.value
                            ? 'border-emerald-500 scale-110'
                            : 'border-slate-300 dark:border-slate-700'
                        }`}
                        style={{ background: sw.preview }}
                      />
                    ))}
                    <label className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-slate-300 dark:border-slate-700 text-[10px] font-bold cursor-pointer">
                      직접색
                      <input
                        type="color"
                        value={selectedLight.color === 'accent' ? '#10b981' : selectedLight.color}
                        onChange={(e) => updateLight(selectedLight.id, { color: e.target.value })}
                        className="w-4 h-4 bg-transparent border-0 p-0 cursor-pointer"
                      />
                    </label>
                  </div>

                  <SliderRow
                    label="광원 세기 (Intensity)"
                    value={selectedLight.intensity}
                    min={0}
                    max={1.6}
                    step={0.05}
                    onChange={(v) => updateLight(selectedLight.id, { intensity: v })}
                  />
                  <SliderRow
                    label="확산 반경 (Size)"
                    value={selectedLight.size}
                    min={18}
                    max={140}
                    step={2}
                    unit="%"
                    onChange={(v) => updateLight(selectedLight.id, { size: v })}
                  />
                </div>
              )}

              {/* Backdrop Canvas Controls */}
              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  앱 배경 캔버스 (저장 시 실제 앱 반영)
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {BACKDROP_STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          backdrop: { ...prev.backdrop, style: opt.id },
                        }))
                      }
                      className={`py-1.5 px-2 rounded-lg text-xs font-bold border ${
                        config.backdrop.style === opt.id
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Base Canvas Color */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {mode === 'dark' ? '다크 베이스 색' : '라이트 베이스 색'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {(mode === 'dark' ? DARK_BASE_SWATCHES : LIGHT_BASE_SWATCHES).map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          setConfig((prev) => ({
                            ...prev,
                            backdrop: {
                              ...prev.backdrop,
                              ...(mode === 'dark' ? { baseColorDark: hex } : { baseColorLight: hex }),
                            },
                          }))
                        }
                        className="w-5 h-5 rounded-full border border-slate-400/60"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      value={mode === 'dark' ? config.backdrop.baseColorDark : config.backdrop.baseColorLight}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          backdrop: {
                            ...prev.backdrop,
                            ...(mode === 'dark'
                              ? { baseColorDark: e.target.value }
                              : { baseColorLight: e.target.value }),
                          },
                        }))
                      }
                      className="w-6 h-6 rounded border-0 bg-transparent cursor-pointer"
                    />
                  </div>
                </div>

                <SliderRow
                  label="배경 텍스처 / 패턴 강도"
                  value={config.backdrop.patternOpacity}
                  min={0}
                  max={0.75}
                  step={0.02}
                  onChange={(v) =>
                    setConfig((prev) => ({
                      ...prev,
                      backdrop: { ...prev.backdrop, patternOpacity: v },
                    }))
                  }
                />
                <SliderRow
                  label="전체 조명 명암 대비"
                  value={config.backdrop.ambientContrast}
                  min={0.35}
                  max={1.9}
                  step={0.05}
                  unit="x"
                  onChange={(v) =>
                    setConfig((prev) => ({
                      ...prev,
                      backdrop: { ...prev.backdrop, ambientContrast: v },
                    }))
                  }
                />
              </div>
            </section>
          )}

          {/* TAB 3: BOLD ADVANCED OPTICAL SLIDERS */}
          {controlTab === 'advanced' && (
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-3.5 space-y-3">
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                2D 팔레트로 큰 방향을 잡은 뒤, 과감한 실험 수치만 미세 보정할 때 사용하세요.
              </p>
              <SliderRow
                label="실제 배경 광학 굴절 강도 (feDisplacement)"
                value={activeTokens.refractionPx}
                min={0}
                max={48}
                step={1}
                unit="px"
                onChange={(v) => updateModeToken('refractionPx', v)}
              />
              <SliderRow
                label="유리 곡면 베벨 굴절 영역 폭"
                value={activeTokens.refractionBevelPct}
                min={8}
                max={46}
                step={1}
                unit="%"
                onChange={(v) => updateModeToken('refractionBevelPct', v)}
              />
              <SliderRow
                label="RGB 프리즘 색분산 (Dispersion)"
                value={activeTokens.dispersion}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => updateModeToken('dispersion', v)}
              />
              <SliderRow
                label="입체 유리 슬랩 두께 (3D Bevel)"
                value={activeTokens.thicknessPx}
                min={0}
                max={16}
                step={1}
                unit="px"
                onChange={(v) => updateModeToken('thicknessPx', v)}
              />
              <SliderRow
                label="바닥 굴절 빛 투영 세기 (Caustics)"
                value={activeTokens.causticStrength}
                min={0}
                max={1.5}
                step={0.04}
                onChange={(v) => updateModeToken('causticStrength', v)}
              />
              <SliderRow
                label="바닥 코우스틱 투영 확산 폭"
                value={activeTokens.causticSpreadPx}
                min={10}
                max={68}
                step={2}
                unit="px"
                onChange={(v) => updateModeToken('causticSpreadPx', v)}
              />
              <SliderRow
                label="곡면 렌즈 돔 하이라이트"
                value={activeTokens.specularDomeAlpha}
                min={0}
                max={0.95}
                step={0.02}
                onChange={(v) => updateModeToken('specularDomeAlpha', v)}
              />
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
                <SliderRow
                  label="서리 블러 (0px = 완전 투명 크리스탈)"
                  value={activeTokens.blurPx}
                  min={0}
                  max={40}
                  step={1}
                  unit="px"
                  onChange={(v) => updateModeToken('blurPx', v)}
                />
                <SliderRow
                  label="투과 채도 증폭 (Saturate)"
                  value={activeTokens.saturate}
                  min={0.8}
                  max={2.6}
                  step={0.04}
                  unit="x"
                  onChange={(v) => updateModeToken('saturate', v)}
                />
                <SliderRow
                  label="표면 상단 불투명도"
                  value={activeTokens.surfaceTopAlpha}
                  min={0.02}
                  max={0.92}
                  step={0.02}
                  onChange={(v) => updateModeToken('surfaceTopAlpha', v)}
                />
                <SliderRow
                  label="표면 하단 불투명도"
                  value={activeTokens.surfaceBottomAlpha}
                  min={0.01}
                  max={0.88}
                  step={0.02}
                  onChange={(v) => updateModeToken('surfaceBottomAlpha', v)}
                />
                <SliderRow
                  label="컬러드 글래스 색 농도"
                  value={activeTokens.coloredTintPct}
                  min={14}
                  max={94}
                  step={2}
                  unit="%"
                  onChange={(v) => updateModeToken('coloredTintPct', v)}
                />
                <SliderRow
                  label="모서리 라운드 (Radius)"
                  value={config.geometry.cardRadiusPx}
                  min={8}
                  max={34}
                  step={1}
                  unit="px"
                  onChange={(v) =>
                    setConfig((prev) => ({
                      ...prev,
                      geometry: { ...prev.geometry, cardRadiusPx: v },
                    }))
                  }
                />
              </div>
            </section>
          )}

          {/* Widget Picker */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                미리보기 위젯 선택
              </span>
              <button
                type="button"
                onClick={() =>
                  setEnabledWidgets({
                    opticsBench: true,
                    chromePanels: true,
                    coloredCards: true,
                    controls: true,
                    dashboardCard: true,
                    painScale: true,
                    lockScreen: true,
                    onboarding: true,
                    liveIframe: false,
                  })
                }
                className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                전체 켜기
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {WIDGET_META.map((w) => {
                const active = enabledWidgets[w.id];
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => toggleWidget(w.id)}
                    className={`px-2 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                      active
                        ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-800 text-slate-500'
                    }`}
                  >
                    {active ? '✓ ' : '+ '}
                    {w.label}
                  </button>
                );
              })}
            </div>
          </section>
        </aside>

        {/* RIGHT LIVE OPTICAL STAGE */}
        <main className="flex flex-col items-center space-y-3">
          {/* Stage Top Bar: Viewport Width + Refraction Verification Background */}
          <div className="w-full flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 dark:text-slate-400 mr-1">
                <Grid2x2 className="w-3.5 h-3.5" /> 굴절 검증 배경:
              </span>
              {(
                [
                  { id: 'none', label: '앱 실제 배경' },
                  { id: 'editorial', label: '링·스펙트럼' },
                  { id: 'grid', label: '광학 격자' },
                  { id: 'color-bars', label: '컬러 스트라이프' },
                ] as { id: RefractionOverlayMode; label: string }[]
              ).map((ov) => (
                <button
                  key={ov.id}
                  type="button"
                  onClick={() => setRefractOverlay(ov.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                    refractOverlay === ov.id
                      ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  {ov.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              {(
                [
                  { id: 'mobile', label: '모바일 390' },
                  { id: 'tablet', label: '태블릿 768' },
                  { id: 'wide', label: '와이드' },
                ] as const
              ).map((fw) => (
                <button
                  key={fw.id}
                  type="button"
                  onClick={() => setFrameWidth(fw.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                    frameWidth === fw.id
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                      : 'text-slate-500'
                  }`}
                >
                  {fw.label}
                </button>
              ))}
            </div>
          </div>

          {/* Live Optical Glass Sandbox Frame */}
          <div
            data-testid="glass-lab-preview-stage"
            className={`${previewFrameClass} relative min-h-[760px] rounded-[28px] overflow-hidden border border-slate-300/80 dark:border-slate-800 shadow-2xl bg-semantic-canvas transition-all duration-300`}
          >
            <AmbientBackdrop
              positioning="contained"
              tokensOverride={config}
              refractionTestOverlay={refractOverlay}
            />

            <div className="relative z-10 p-4 space-y-6">
              {/* 0. DEDICATED 3D OPTICAL REFRACTION & FLOOR CAUSTIC BENCH */}
              {enabledWidgets.opticsBench && (
                <section className="space-y-4">
                  <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                    <span>3D 광학 굴절 · 바닥 코우스틱 투영 벤치</span>
                    <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-white/50 dark:bg-slate-900/60 border border-white/40 dark:border-white/10">
                      광원 ({primaryVec.x}%, {primaryVec.y}%) → 투영 ({primaryVec.causticDx},{' '}
                      {primaryVec.causticDy})
                    </span>
                  </div>

                  {/* Sculpted Clear Optical Glass Block floating above a contrasting floor band */}
                  <div className="surface-card-elevated p-5 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-semantic-accent">
                          PHYSICAL OPTICAL SLAB
                        </span>
                        <h3 className="text-base font-extrabold text-slate-900 dark:text-white mt-0.5">
                          가장자리 굴절 + 3D 베벨 두께 + 바닥 빛 투영
                        </h3>
                      </div>
                      <span className="ui-badge px-2.5 py-1 text-[11px] shrink-0">
                        굴절 {activeTokens.refractionPx}px
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                      카드 테두리를 통과하는 뒤쪽 배경선과 컬러 링이 <strong>실제로 휘어져 굴절</strong>되고,
                      조명 반대쪽 바닥으로 <strong>집광된 빛(코우스틱)</strong>이 투영됩니다. 상단{' '}
                      <strong>광학 격자 / 링·스펙트럼</strong>과 <strong>2D 팔레트</strong>를 드래그해 보세요.
                    </p>
                  </div>

                  {/* Suspended Colored Glass Prisms casting colored light onto floor */}
                  <div className="grid grid-cols-3 gap-3 pb-2">
                    <div className="ui-glass-accent rounded-[var(--glass-card-radius)] p-3.5 text-center space-y-1">
                      <Sparkles className="w-4 h-4 mx-auto text-semantic-accent" />
                      <p className="text-xs font-extrabold text-slate-900 dark:text-white">액센트 프리즘</p>
                      <p className="text-[10px] text-slate-700 dark:text-slate-200">바닥 색광 투영</p>
                    </div>
                    <div className="ui-glass-warn rounded-[var(--glass-card-radius)] p-3.5 text-center space-y-1">
                      <Sun className="w-4 h-4 mx-auto text-amber-600 dark:text-amber-300" />
                      <p className="text-xs font-extrabold text-amber-950 dark:text-amber-100">앰버 글래스</p>
                      <p className="text-[10px] text-amber-900/80 dark:text-amber-200/85">황금빛 코우스틱</p>
                    </div>
                    <div className="ui-glass-danger rounded-[var(--glass-card-radius)] p-3.5 text-center space-y-1">
                      <AlertTriangle className="w-4 h-4 mx-auto text-rose-600 dark:text-rose-300" />
                      <p className="text-xs font-extrabold text-rose-950 dark:text-rose-100">루비 글래스</p>
                      <p className="text-[10px] text-rose-900/80 dark:text-rose-200/85">루비빛 바닥 투영</p>
                    </div>
                  </div>
                </section>
              )}

              {/* 1. Reference Top Header + Bottom Floating Capsule Nav */}
              {enabledWidgets.chromePanels && (
                <section className="space-y-3">
                  <div className="surface-card-glass px-4 py-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl ui-glass-accent flex items-center justify-center shrink-0">
                        <Activity className="w-4 h-4 text-semantic-accent" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                          증상 현황
                        </h2>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                          추적 질병 4개 · 누적 8건 · 7일 평균 4.8
                        </p>
                      </div>
                    </div>
                    <button type="button" className="ui-btn-primary text-xs px-3 py-1.5 min-h-0">
                      + 기록
                    </button>
                  </div>

                  {/* Bottom Nav Preview with Capsule Toggle */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        하단 플로팅 내비게이션
                      </span>
                      <button
                        type="button"
                        onClick={() => setDemoCapsuleScrub((v) => !v)}
                        className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                      >
                        {demoCapsuleScrub ? '기본 패널로 복귀' : '드래그 캡슐 변형 미리보기'}
                      </button>
                    </div>
                    <div
                      className={`surface-card-glass mx-auto px-2 py-1.5 grid grid-cols-4 gap-1 transition-all duration-300 ${
                        demoCapsuleScrub ? 'max-w-[290px] !rounded-full scale-[1.03]' : 'w-full'
                      }`}
                    >
                      {[
                        { icon: Home, label: '홈', active: true },
                        { icon: Activity, label: '기록', active: false },
                        { icon: FileText, label: '진단서', active: false },
                        { icon: SettingsIcon, label: '설정', active: false },
                      ].map((tab) => {
                        const Icon = tab.icon;
                        return (
                          <div
                            key={tab.label}
                            className={`flex flex-col items-center justify-center py-1.5 rounded-xl text-[11px] font-bold ${
                              tab.active
                                ? 'bg-semantic-accent-soft text-semantic-accent'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                            <span>{tab.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </section>
              )}

              {/* 2. Colored Glass & Clear Glass Card Matrix */}
              {enabledWidgets.coloredCards && (
                <section className="space-y-2.5">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    글래스 카드 · 컬러드 글래스 변형
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="surface-card-default p-4 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold">Default Glass</span>
                        <span className="ui-badge px-2 py-0.5 text-[10px]">표준 카드</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        실제 배경 굴절과 입체 베벨, 방향성 바닥 투영이 결합된 기본 카드.
                      </p>
                    </div>
                    <div className="surface-card-elevated p-4 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold">Elevated Glass</span>
                        <span className="ui-badge px-2 py-0.5 text-[10px]">모달 · 시트</span>
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        더 깊은 부유감과 선명한 곡면 돔 하이라이트가 살아있는 상승 유리.
                      </p>
                    </div>
                    <div className="ui-glass-accent rounded-[var(--glass-card-radius)] p-4 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                        <Sparkles className="w-3.5 h-3.5 text-semantic-accent" /> Accent Colored Glass
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-200">
                        액센트 유색 유리 + 동일 색상의 바닥 코우스틱 투영.
                      </p>
                    </div>
                    <div className="ui-glass-success rounded-[var(--glass-card-radius)] p-4 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-950 dark:text-emerald-100">
                        <Shield className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-300" /> Success Colored Glass
                      </div>
                      <p className="text-xs text-emerald-900/85 dark:text-emerald-100/85">
                        AES-256-GCM 암호화 완료 및 보안 무결성 확인 배너.
                      </p>
                    </div>
                    <div className="ui-glass-warn rounded-[var(--glass-card-radius)] p-4 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-950 dark:text-amber-100">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300" /> Warning Colored Glass
                      </div>
                      <p className="text-xs text-amber-900/85 dark:text-amber-100/85">
                        미분류 기록 정리 또는 백업 암호 주의 안내 배너.
                      </p>
                    </div>
                    <div className="ui-glass-danger rounded-[var(--glass-card-radius)] p-4 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-xs font-extrabold text-rose-950 dark:text-rose-100">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-300" /> Danger Colored Glass
                      </div>
                      <p className="text-xs text-rose-900/85 dark:text-rose-100/85">
                        데이터 초기화 경고 및 고위험 삭제 확인 유리 패널.
                      </p>
                    </div>
                  </div>
                </section>
              )}

              {/* 3. Buttons, Pills, Segmented, Toggles */}
              {enabledWidgets.controls && (
                <section className="surface-card-default p-4 space-y-3">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    컬러드 글래스 버튼 · 컨트롤
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    <button type="button" className="ui-btn-primary">
                      주요 컬러드 버튼
                    </button>
                    <button type="button" className="ui-btn-secondary">
                      투명 유리 보조 버튼
                    </button>
                    <button type="button" className="ui-btn-warn">
                      주의 컬러드
                    </button>
                    <button type="button" className="ui-btn-danger">
                      삭제 위험
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className="ui-pill ui-pill-active">
                      활성 필터 칩
                    </button>
                    <button type="button" className="ui-pill">
                      허리 / 요추
                    </button>
                    <button type="button" className="ui-pill">
                      두통
                    </button>
                    <button
                      type="button"
                      onClick={() => setDemoToggle((v) => !v)}
                      className={`relative ml-auto w-12 h-7 rounded-full transition-colors ${
                        demoToggle ? 'ui-toggle-on' : 'ui-toggle-off'
                      }`}
                      aria-label="토글 테스트"
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow transition-transform ${
                          demoToggle ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                  <div className="ui-segmented grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'list', label: '리스트' },
                        { id: 'calendar', label: '캘린더' },
                        { id: 'stats', label: '통계' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setDemoSegment(s.id)}
                        className={`ui-segmented-btn ${demoSegment === s.id ? 'ui-segmented-btn-active' : ''}`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* 4. Realistic Dashboard Condition Card */}
              {enabledWidgets.dashboardCard && (
                <section className="space-y-3">
                  <div className="surface-card-default p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                            요추 디스크 경증 통증
                          </h3>
                          <span className="ui-badge px-2 py-0.5 text-[10px]">추적 중</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          허리 중앙 · 최근 7일 기록 4건 · 약물 복용 2회
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl p-2.5 bg-[image:var(--morph-bg-nested)] border border-[var(--morph-border-subtle)]">
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">최근 NRS</div>
                        <div className="text-base font-extrabold text-amber-600 dark:text-amber-400">5 / 10</div>
                      </div>
                      <div className="rounded-xl p-2.5 bg-[image:var(--morph-bg-nested)] border border-[var(--morph-border-subtle)]">
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">7일 평균</div>
                        <div className="text-base font-extrabold text-slate-900 dark:text-white">4.3</div>
                      </div>
                      <div className="rounded-xl p-2.5 bg-[image:var(--morph-bg-nested)] border border-[var(--morph-border-subtle)]">
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">진단서</div>
                        <div className="text-base font-extrabold text-semantic-accent">2건</div>
                      </div>
                    </div>
                  </div>
                </section>
              )}

              {/* 5. Interactive NRS 1-10 Colored Glass Logger */}
              {enabledWidgets.painScale && (
                <section className="surface-card-default p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold">통증 강도 컬러드 글래스 스케일</span>
                    <span className="text-xs font-extrabold text-semantic-accent">NRS {demoNrs} / 10</span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
                      const active = demoNrs === n;
                      const toneClass =
                        n <= 3 ? 'ui-glass-success' : n <= 6 ? 'ui-glass-warn' : 'ui-glass-danger';
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setDemoNrs(n)}
                          className={`py-2 rounded-xl text-xs font-extrabold transition-transform active:scale-95 ${
                            active
                              ? `${toneClass} scale-[1.05] text-slate-900 dark:text-white`
                              : 'surface-card-muted text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* 6. Lock Screen Preview */}
              {enabledWidgets.lockScreen && (
                <section className="rounded-2xl overflow-hidden lock-ambient-shell p-5 text-white text-center space-y-4 border border-white/10">
                  <div className="w-16 h-16 mx-auto rounded-3xl lock-emblem-glass flex items-center justify-center">
                    <BrandLogo size={38} />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold">Body Signal Vault</h3>
                    <p className="text-xs text-slate-300 mt-0.5">PIN 또는 생체인증으로 금고 잠금 해제</p>
                  </div>
                  <div className="grid grid-cols-3 gap-2 max-w-[220px] mx-auto">
                    {['1', '2', '3', '4', '5', '6'].map((d) => (
                      <button
                        key={d}
                        type="button"
                        className="h-11 rounded-2xl lock-key-glass text-base font-bold"
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* 7. Onboarding Preview */}
              {enabledWidgets.onboarding && (
                <section className="surface-card-elevated p-5 space-y-3 text-center">
                  <div className="w-14 h-14 mx-auto rounded-2xl ui-glass-accent flex items-center justify-center">
                    <Lock className="w-6 h-6 text-semantic-accent" />
                  </div>
                  <h3 className="text-base font-extrabold">오직 당신의 기기에만 암호화되는 기록</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    PBKDF2 600,000회 키 파생과 하드웨어 보안 키스토어로 건강 기록을 보호합니다.
                  </p>
                  <button type="button" className="ui-btn-primary w-full">
                    시작하기
                  </button>
                </section>
              )}

              {/* 8. Live Real App Iframe */}
              {enabledWidgets.liveIframe && (
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-emerald-500" />
                      실제 앱 라이브 프리뷰 (저장 후 자동 갱신)
                    </span>
                    <button
                      type="button"
                      onClick={() => setIframeKey((k) => k + 1)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400"
                    >
                      <RefreshCw className="w-3 h-3" /> 새로고침
                    </button>
                  </div>
                  <iframe
                    key={iframeKey}
                    title="Body Signal Live App Preview"
                    src="/"
                    className="w-full h-[640px] rounded-2xl border border-slate-300 dark:border-slate-700 bg-transparent"
                  />
                </section>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};

export default GlassLabPage;
