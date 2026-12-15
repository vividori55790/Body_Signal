import React, { useMemo, useState } from 'react';
import { Check, Copy, Layers, Moon, RotateCcw, Save, Sun } from 'lucide-react';
import {
  buildBignalCssTokenBlock,
  DEFAULT_CSS_GLASS_TOKENS,
  estimateMutedTextContrast,
  type CssGlassTokenSet,
  type GlassModeCssConfig,
} from './engine/cssGlassTokens';

type PreviewMode = 'light' | 'dark';
type PreviewQuality = 'high' | 'balanced' | 'low';

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({ label, value, min, max, step, unit = '', onChange }) => (
  <label className="block space-y-1">
    <div className="flex items-center justify-between text-xs font-semibold">
      <span className="text-slate-700 dark:text-slate-200">{label}</span>
      <span className="font-mono text-emerald-700 dark:text-emerald-300">
        {value}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-emerald-600 cursor-pointer"
    />
  </label>
);

export const GlassLabApp: React.FC = () => {
  const [tokens, setTokens] = useState<CssGlassTokenSet>(DEFAULT_CSS_GLASS_TOKENS);
  const [mode, setMode] = useState<PreviewMode>('light');
  const [quality, setQuality] = useState<PreviewQuality>('high');
  const [copied, setCopied] = useState(false);
  const [saveStatus, setSaveStatus] = useState<string>('');

  const active = tokens[mode];
  const cssBlock = useMemo(() => buildBignalCssTokenBlock(tokens), [tokens]);
  const estimatedContrast = useMemo(() => estimateMutedTextContrast(mode, active), [mode, active]);
  const contrastPass = estimatedContrast >= 4.5;

  const updateField = <K extends keyof GlassModeCssConfig>(key: K, val: number) => {
    setTokens((prev) => ({
      ...prev,
      [mode]: { ...prev[mode], [key]: val },
    }));
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(cssBlock);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleApplyToBignal = async () => {
    setSaveStatus('저장 중...');
    try {
      const res = await fetch('/__lab/apply-css', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cssBlock }),
      });
      const json = (await res.json()) as { ok: boolean; error?: string; targetPath?: string };
      if (json.ok) {
        setSaveStatus(`적용 완료: ${json.targetPath}`);
      } else {
        setSaveStatus(`실패: ${json.error || res.status}`);
      }
    } catch (err) {
      setSaveStatus(`오류: ${String(err)}`);
    }
  };

  return (
    <div className={mode === 'dark' ? 'dark' : ''}>
      <style>{cssBlock}</style>
      <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-4 md:p-6">
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Lightweight 4-Property Pure-CSS Controls */}
          <aside className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-5 h-5 text-emerald-600" />
                <h1 className="text-base font-extrabold tracking-tight">Bignal CSS Glass Tuner</h1>
              </div>
              <button
                type="button"
                onClick={() => setTokens(DEFAULT_CSS_GLASS_TOKENS)}
                className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <RotateCcw className="w-3.5 h-3.5" /> 초기화
              </button>
            </div>

            {/* Mode & Tier Selectors */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('light')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold border ${
                  mode === 'light'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                }`}
              >
                <Sun className="w-3.5 h-3.5" /> Light
              </button>
              <button
                type="button"
                onClick={() => setMode('dark')}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold border ${
                  mode === 'dark'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                }`}
              >
                <Moon className="w-3.5 h-3.5" /> Dark
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(['high', 'balanced', 'low'] as PreviewQuality[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setQuality(q)}
                  className={`py-1.5 rounded-lg text-xs font-bold uppercase ${
                    quality === q
                      ? 'bg-slate-900 text-white dark:bg-emerald-500 dark:text-slate-950'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>

            {/* Real-time WCAG Contrast Indicator */}
            <div
              className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold border ${
                contrastPass
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
                  : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 border-rose-300 dark:border-rose-800'
              }`}
            >
              <span>보조 텍스트 예상 명암비 (WCAG AA ≥ 4.5:1)</span>
              <span className="font-mono">
                {estimatedContrast}:1 {contrastPass ? 'PASS' : 'LOW'}
              </span>
            </div>

            {/* 4 Core Pure-CSS Groups */}
            <div className="space-y-4">
              <section className="space-y-2.5">
                <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  1. Blur &amp; Saturation (유리 흐림)
                </h2>
                <SliderRow label="backdrop blur" value={active.blurPx} min={0} max={32} step={1} unit="px" onChange={(v) => updateField('blurPx', v)} />
                <SliderRow label="backdrop saturate" value={active.saturate} min={1} max={2} step={0.02} onChange={(v) => updateField('saturate', v)} />
              </section>

              <section className="space-y-2.5">
                <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  2. Surface Opacity (카드 불투명도)
                </h2>
                <SliderRow label="상단 알파 (Top)" value={active.cardTopAlpha} min={0.35} max={0.92} step={0.02} onChange={(v) => updateField('cardTopAlpha', v)} />
                <SliderRow label="하단 알파 (Bottom)" value={active.cardBottomAlpha} min={0.3} max={0.88} step={0.02} onChange={(v) => updateField('cardBottomAlpha', v)} />
                <SliderRow label="Elevated 가산 (+)" value={active.elevatedBoost} min={0.04} max={0.25} step={0.01} onChange={(v) => updateField('elevatedBoost', v)} />
              </section>

              <section className="space-y-2.5">
                <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  3. 3D Rim Thickness (테두리 두께감 · 상단 비침 없음)
                </h2>
                <SliderRow label="외곽 테두리 알파" value={active.borderAlpha} min={0.08} max={0.96} step={0.02} onChange={(v) => updateField('borderAlpha', v)} />
                <SliderRow label="상단 1px 엣지 라인" value={active.topRimAlpha} min={0.05} max={0.98} step={0.02} onChange={(v) => updateField('topRimAlpha', v)} />
                <SliderRow label="하단 두께 음영" value={active.bottomEdgeAlpha} min={0.02} max={0.8} step={0.02} onChange={(v) => updateField('bottomEdgeAlpha', v)} />
              </section>

              <section className="space-y-2.5">
                <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  4. Elevation Shadow &amp; Orbs (입체 그림자 · 배경 오브)
                </h2>
                <SliderRow label="z-축 그림자 깊이" value={active.shadowDepth} min={0.4} max={1.8} step={0.05} unit="x" onChange={(v) => updateField('shadowDepth', v)} />
                <SliderRow label="배경 오브 강도" value={active.orbOpacity} min={0.15} max={1.0} step={0.02} onChange={(v) => updateField('orbOpacity', v)} />
              </section>
            </div>

            {/* Actions */}
            <div className="pt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleApplyToBignal}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Save className="w-4 h-4" /> Bignal index.css 적용
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                {copied ? '복사됨' : 'CSS 복사'}
              </button>
            </div>
            {saveStatus && <p className="text-xs font-mono text-emerald-700 dark:text-emerald-300">{saveStatus}</p>}
          </aside>

          {/* Right: Live 3-Tier Z-Elevation Preview */}
          <main className="lg:col-span-7 space-y-4">
            <div
              data-visual-quality={quality}
              className={`lab-stage relative overflow-hidden rounded-3xl border border-slate-300/60 dark:border-slate-700/60 p-6 min-h-[540px] flex flex-col justify-between gap-5 ${
                mode === 'dark' ? 'dark' : ''
              }`}
            >
              {/* Slow Ambient Orbs (Matches e41d402 Bignal, zero overhead skylight glare) */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden z-0">
                <div className="lab-orb lab-orb-1" />
                <div className="lab-orb lab-orb-2" />
                <div className="lab-orb lab-orb-3" />
              </div>

              <div className="relative z-10 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    3-Tier Elevation Stack ({mode} · {quality})
                  </span>
                  <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-white/60 dark:bg-slate-900/60">
                    Pure CSS · 0 SVG Filters
                  </span>
                </div>

                {/* Layer 0: Recessed Input */}
                <div className="space-y-1">
                  <div className="text-[11px] font-bold opacity-75">Layer 0 · Recessed Input (음각)</div>
                  <input
                    readOnly
                    value="요추 염좌 · 통증 강도 6/10 · 오후 3:20"
                    className="lab-input w-full rounded-xl px-3.5 py-2.5 text-sm font-medium"
                  />
                </div>

                {/* Layer 1: Default Glass Card */}
                <div className="space-y-1">
                  <div className="text-[11px] font-bold opacity-75">Layer 1 · Default Glass Card (기본 카드)</div>
                  <div className="lab-card-default rounded-2xl p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-extrabold">요추 염좌 (허리 통증)</h3>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/20 text-amber-800 dark:text-amber-200">
                        중등도 6
                      </span>
                    </div>
                    <p className="text-xs font-medium lab-muted-text">허리/요통 · 3건 · 평균 6.0 · 최근 기록 오늘</p>
                    <div className="flex gap-2 pt-1">
                      <button type="button" className="lab-btn-primary px-3.5 py-2 rounded-xl text-xs font-extrabold">
                        증상 기록
                      </button>
                      <button type="button" className="lab-btn-secondary px-3.5 py-2 rounded-xl text-xs font-bold">
                        진료 브리핑
                      </button>
                    </div>
                  </div>
                </div>

                {/* Layer 2: Elevated Floating Card / Nav */}
                <div className="space-y-1">
                  <div className="text-[11px] font-bold opacity-75">Layer 2 · Elevated Surface (부유 모달 · 내비게이션)</div>
                  <div className="lab-card-elevated rounded-2xl p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-extrabold">복약 알림 · 이부프로펜 400mg</div>
                      <div className="text-xs lab-muted-text">식후 30분 · 3D 계층 높이 차로 기본 카드 위에 부유</div>
                    </div>
                    <button type="button" className="lab-btn-primary px-3 py-1.5 rounded-xl text-xs font-extrabold shrink-0">
                      복용 완료
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <details className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4">
              <summary className="text-xs font-bold cursor-pointer select-none">생성된 CSS 토큰 코드 보기</summary>
              <pre className="mt-3 text-[11px] font-mono overflow-x-auto p-3 rounded-xl bg-slate-950 text-emerald-300">
                {cssBlock}
              </pre>
            </details>
          </main>
        </div>
      </div>
    </div>
  );
};

export default GlassLabApp;
