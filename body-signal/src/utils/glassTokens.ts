/**
 * Single-Source Glassmorphism, Colored Glass & Dual-Hemisphere Lighting Token Engine.
 * Reads `src/styles/glassTokens.json` and emits CSS custom properties into a managed
 * <style id="bignal-glass-tokens-runtime"> tag so Light/Dark, Colored Glass, Top Key Light,
 * Bottom Rim Glow, HiDPI scaling, and data-visual-quality tiers compose cleanly with zero
 * inline-style specificity conflicts.
 */
import defaultGlassTokensJson from '../styles/glassTokens.json';

export interface GlassModeTokens {
  // Base Frosted Glass Surface
  blurPx: number;
  saturate: number;
  surfaceTopAlpha: number;
  surfaceBottomAlpha: number;
  elevatedBoost: number;
  nestedAlpha: number;
  borderAlpha: number;
  topRimSpecularAlpha: number;
  bottomRimReflectAlpha: number;
  sheenAlpha: number;
  shadowAlpha: number;
  shadowSpreadPx: number;

  // Colored Glass (Accent, Warn, Danger, Success)
  coloredTintPct: number;
  coloredSheenAlpha: number;
  coloredBorderAlpha: number;
  coloredGlowAlpha: number;

  // Dual-Hemisphere Lighting (Top Overhead Key Light + Bottom Rim Glow + Living Orbs)
  topLightOpacity: number;
  topLightSpreadPct: number;
  topLightWarmth: number;
  bottomLightOpacity: number;
  ambientOrbOpacity: number;
  ditherOpacity: number;
}

export interface GlassGeometryTokens {
  cardRadiusPx: number;
  lightAngleDeg: number;
  orbSpeedScale: number;
}

export interface GlassTokenConfig {
  version: 1;
  presetName?: string;
  geometry: GlassGeometryTokens;
  light: GlassModeTokens;
  dark: GlassModeTokens;
}

export interface GlassPreset {
  id: string;
  labelKo: string;
  labelEn: string;
  descriptionKo: string;
  config: GlassTokenConfig;
}

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Number(v.toFixed(3))));
}

export const DEFAULT_GLASS_TOKENS: GlassTokenConfig = defaultGlassTokensJson as GlassTokenConfig;

export function sanitizeGlassModeTokens(
  raw: Partial<GlassModeTokens> | undefined,
  fallback: GlassModeTokens
): GlassModeTokens {
  const r = raw || {};
  return {
    blurPx: clamp(r.blurPx, 4, 36, fallback.blurPx),
    saturate: clamp(r.saturate, 1.0, 2.2, fallback.saturate),
    surfaceTopAlpha: clamp(r.surfaceTopAlpha, 0.06, 0.92, fallback.surfaceTopAlpha),
    surfaceBottomAlpha: clamp(r.surfaceBottomAlpha, 0.04, 0.88, fallback.surfaceBottomAlpha),
    elevatedBoost: clamp(r.elevatedBoost, 0.0, 0.24, fallback.elevatedBoost),
    nestedAlpha: clamp(r.nestedAlpha, 0.03, 0.72, fallback.nestedAlpha),
    borderAlpha: clamp(r.borderAlpha, 0.05, 0.96, fallback.borderAlpha),
    topRimSpecularAlpha: clamp(r.topRimSpecularAlpha, 0.0, 1.0, fallback.topRimSpecularAlpha),
    bottomRimReflectAlpha: clamp(r.bottomRimReflectAlpha, 0.0, 0.65, fallback.bottomRimReflectAlpha),
    sheenAlpha: clamp(r.sheenAlpha, 0.0, 0.7, fallback.sheenAlpha),
    shadowAlpha: clamp(r.shadowAlpha, 0.0, 0.95, fallback.shadowAlpha),
    shadowSpreadPx: clamp(r.shadowSpreadPx, 8, 56, fallback.shadowSpreadPx),
    coloredTintPct: clamp(r.coloredTintPct, 22, 92, fallback.coloredTintPct),
    coloredSheenAlpha: clamp(r.coloredSheenAlpha, 0.0, 0.8, fallback.coloredSheenAlpha),
    coloredBorderAlpha: clamp(r.coloredBorderAlpha, 0.08, 0.92, fallback.coloredBorderAlpha),
    coloredGlowAlpha: clamp(r.coloredGlowAlpha, 0.0, 0.9, fallback.coloredGlowAlpha),
    topLightOpacity: clamp(r.topLightOpacity, 0.0, 1.0, fallback.topLightOpacity),
    topLightSpreadPct: clamp(r.topLightSpreadPct, 24, 92, fallback.topLightSpreadPct),
    topLightWarmth: clamp(r.topLightWarmth, 0, 100, fallback.topLightWarmth),
    bottomLightOpacity: clamp(r.bottomLightOpacity, 0.0, 1.0, fallback.bottomLightOpacity),
    ambientOrbOpacity: clamp(r.ambientOrbOpacity, 0.0, 1.0, fallback.ambientOrbOpacity),
    ditherOpacity: clamp(r.ditherOpacity, 0.0, 0.06, fallback.ditherOpacity),
  };
}

export function sanitizeGlassTokenConfig(raw: unknown): GlassTokenConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<GlassTokenConfig>;
  const geom = (obj.geometry && typeof obj.geometry === 'object' ? obj.geometry : {}) as Partial<GlassGeometryTokens>;
  return {
    version: 1,
    presetName: typeof obj.presetName === 'string' ? obj.presetName.slice(0, 80) : 'Custom Glass',
    geometry: {
      cardRadiusPx: clamp(geom.cardRadiusPx, 10, 28, DEFAULT_GLASS_TOKENS.geometry.cardRadiusPx),
      lightAngleDeg: clamp(geom.lightAngleDeg, 120, 240, DEFAULT_GLASS_TOKENS.geometry.lightAngleDeg),
      orbSpeedScale: clamp(geom.orbSpeedScale, 0.3, 2.5, DEFAULT_GLASS_TOKENS.geometry.orbSpeedScale),
    },
    light: sanitizeGlassModeTokens(obj.light, DEFAULT_GLASS_TOKENS.light),
    dark: sanitizeGlassModeTokens(obj.dark, DEFAULT_GLASS_TOKENS.dark),
  };
}

function resolveTopLightRgb(warmth: number, isDark: boolean): string {
  // 0 = cool crisp skylight (210, 236, 255), 50 = pure studio white (255, 255, 255), 100 = warm sunlit (255, 236, 202)
  const w = Math.min(100, Math.max(0, warmth));
  if (w <= 50) {
    const t = w / 50;
    const r = Math.round((isDark ? 196 : 218) + (255 - (isDark ? 196 : 218)) * t);
    const g = Math.round((isDark ? 228 : 240) + (255 - (isDark ? 228 : 240)) * t);
    const b = 255;
    return `${r}, ${g}, ${b}`;
  }
  const t = (w - 50) / 50;
  const r = 255;
  const g = Math.round(255 - (isDark ? 24 : 18) * t);
  const b = Math.round(255 - (isDark ? 64 : 52) * t);
  return `${r}, ${g}, ${b}`;
}

function buildModeDeclarations(
  m: GlassModeTokens,
  geom: GlassGeometryTokens,
  isDark: boolean
): string {
  const baseTopRgb = isDark ? '26, 38, 60' : '255, 255, 255';
  const baseBotRgb = isDark ? '11, 18, 34' : '255, 255, 255';
  const elevTopRgb = isDark ? '35, 50, 78' : '255, 255, 255';
  const elevBotRgb = isDark ? '15, 24, 44' : '255, 255, 255';
  const shadowRgb = isDark ? '2, 6, 23' : '15, 23, 42';
  const topLightRgb = resolveTopLightRgb(m.topLightWarmth, isDark);

  const elevTopAlpha = Math.min(0.96, Number((m.surfaceTopAlpha + m.elevatedBoost).toFixed(3)));
  const elevBotAlpha = Math.min(0.92, Number((m.surfaceBottomAlpha + m.elevatedBoost).toFixed(3)));
  const mutedAlpha = isDark
    ? Math.max(0.04, Number((m.nestedAlpha * 0.55).toFixed(3)))
    : Math.max(0.18, Number((m.nestedAlpha * 0.72).toFixed(3)));
  const nestedBotAlpha = Number((m.nestedAlpha * 0.62).toFixed(3));
  const subtleBorderAlpha = Number((m.borderAlpha * 0.68).toFixed(3));
  const shadowNearAlpha = Number((m.shadowAlpha * 0.42).toFixed(3));
  const shadowElevAlpha = Math.min(0.96, Number((m.shadowAlpha * 1.18).toFixed(3)));
  const sheenMidAlpha = Number((m.sheenAlpha * 0.14).toFixed(3));
  const coloredSheenMid = Number((m.coloredSheenAlpha * 0.14).toFixed(3));
  const coloredBorderPct = Math.round(m.coloredBorderAlpha * 100);
  const coloredGlowPct = Math.round(m.coloredGlowAlpha * 100);
  const coloredTintSoftPct = Math.max(14, Math.round(m.coloredTintPct * 0.34));
  const bottomBounceColor = isDark
    ? `color-mix(in srgb, var(--accent) ${Math.round(m.bottomRimReflectAlpha * 100)}%, transparent)`
    : `rgba(255, 255, 255, ${m.bottomRimReflectAlpha})`;

  const speedScale = geom.orbSpeedScale;
  const dur1 = Math.round(24 / speedScale);
  const dur2 = Math.round(31 / speedScale);
  const dur3 = Math.round(37 / speedScale);
  const dur4 = Math.round(41 / speedScale);

  return `
    --glass-card-radius: ${geom.cardRadiusPx}px;
    --glass-light-angle: ${geom.lightAngleDeg}deg;
    --morph-blur: blur(${m.blurPx}px) saturate(${m.saturate});
    --morph-bg: linear-gradient(${geom.lightAngleDeg}deg, rgba(${baseTopRgb}, ${m.surfaceTopAlpha}) 0%, rgba(${baseBotRgb}, ${m.surfaceBottomAlpha}) 100%);
    --morph-bg-elevated: linear-gradient(${geom.lightAngleDeg}deg, rgba(${elevTopRgb}, ${elevTopAlpha}) 0%, rgba(${elevBotRgb}, ${elevBotAlpha}) 100%);
    --morph-bg-muted: rgba(255, 255, 255, ${mutedAlpha});
    --morph-bg-nested: linear-gradient(${geom.lightAngleDeg}deg, rgba(255, 255, 255, ${m.nestedAlpha}) 0%, rgba(255, 255, 255, ${nestedBotAlpha}) 100%);
    --morph-sheen: linear-gradient(${geom.lightAngleDeg}deg, rgba(${topLightRgb}, ${m.sheenAlpha}) 0%, rgba(${topLightRgb}, ${sheenMidAlpha}) 44%, rgba(0, 0, 0, ${isDark ? 0.12 : 0.05}) 100%);
    --morph-border: rgba(255, 255, 255, ${m.borderAlpha});
    --morph-border-subtle: rgba(255, 255, 255, ${subtleBorderAlpha});
    --morph-highlight: inset 0 1px 0 rgba(${topLightRgb}, ${m.topRimSpecularAlpha}), inset 0 -1px 0 ${bottomBounceColor};
    --morph-highlight-accent: inset 0 1px 0 rgba(${topLightRgb}, ${Math.min(1, Number((m.coloredSheenAlpha + 0.22).toFixed(3)))}), inset 0 -1px 0 rgba(255, 255, 255, ${Number((m.bottomRimReflectAlpha * 0.7).toFixed(3))});
    --morph-shadow: 0 2px 8px rgba(${shadowRgb}, ${shadowNearAlpha}), 0 12px ${m.shadowSpreadPx}px -10px rgba(${shadowRgb}, ${m.shadowAlpha});
    --morph-shadow-elevated: 0 6px 16px -2px rgba(${shadowRgb}, ${Number((m.shadowAlpha * 0.62).toFixed(3))}), 0 20px ${m.shadowSpreadPx + 10}px -12px rgba(${shadowRgb}, ${shadowElevAlpha});

    /* Colored Glass (Accent, Warn, Danger, Success) */
    --glass-colored-tint-pct: ${m.coloredTintPct}%;
    --glass-colored-soft-pct: ${coloredTintSoftPct}%;
    --glass-colored-sheen: linear-gradient(${geom.lightAngleDeg}deg, rgba(${topLightRgb}, ${m.coloredSheenAlpha}) 0%, rgba(${topLightRgb}, ${coloredSheenMid}) 46%, rgba(0, 0, 0, ${isDark ? 0.14 : 0.06}) 100%);
    --morph-bg-accent: color-mix(in srgb, var(--accent) ${m.coloredTintPct}%, transparent);
    --morph-bg-accent-soft: color-mix(in srgb, var(--accent) ${coloredTintSoftPct}%, transparent);
    --morph-border-accent: color-mix(in srgb, rgba(${topLightRgb}, 1) ${coloredBorderPct}%, var(--accent));
    --morph-glow-accent: color-mix(in srgb, var(--accent) ${coloredGlowPct}%, transparent);

    --morph-bg-warn: color-mix(in srgb, #d97706 ${m.coloredTintPct}%, transparent);
    --morph-bg-warn-soft: color-mix(in srgb, #f59e0b ${coloredTintSoftPct}%, transparent);
    --morph-border-warn: color-mix(in srgb, rgba(${topLightRgb}, 1) ${coloredBorderPct}%, #f59e0b);
    --morph-glow-warn: color-mix(in srgb, #d97706 ${coloredGlowPct}%, transparent);

    --morph-bg-danger: color-mix(in srgb, #e11d48 ${m.coloredTintPct}%, transparent);
    --morph-bg-danger-soft: color-mix(in srgb, #f43f5e ${coloredTintSoftPct}%, transparent);
    --morph-border-danger: color-mix(in srgb, rgba(${topLightRgb}, 1) ${coloredBorderPct}%, #f43f5e);
    --morph-glow-danger: color-mix(in srgb, #e11d48 ${coloredGlowPct}%, transparent);

    --morph-bg-success: color-mix(in srgb, #059669 ${m.coloredTintPct}%, transparent);
    --morph-bg-success-soft: color-mix(in srgb, #10b981 ${coloredTintSoftPct}%, transparent);
    --morph-border-success: color-mix(in srgb, rgba(${topLightRgb}, 1) ${coloredBorderPct}%, #10b981);
    --morph-glow-success: color-mix(in srgb, #059669 ${coloredGlowPct}%, transparent);

    /* Dual-Hemisphere Lighting (Overhead Key Light + Bottom Rim Light + Ambient Orbs) */
    --glass-top-light-rgb: ${topLightRgb};
    --glass-top-light-opacity: ${m.topLightOpacity};
    --glass-top-light-spread: ${m.topLightSpreadPct}%;
    --glass-bottom-light-opacity: ${m.bottomLightOpacity};
    --glass-ambient-orb-opacity: ${m.ambientOrbOpacity};
    --glass-dither-opacity: ${m.ditherOpacity};
    --glass-orb-dur-1: ${dur1}s;
    --glass-orb-dur-2: ${dur2}s;
    --glass-orb-dur-3: ${dur3}s;
    --glass-orb-dur-4: ${dur4}s;
  `;
}

export function buildGlassRuntimeStylesheet(config: GlassTokenConfig): string {
  const safe = sanitizeGlassTokenConfig(config);
  const lightTabBlur = Math.min(40, safe.light.blurPx + 4);
  const lightDeskBlur = Math.min(44, safe.light.blurPx + 8);
  const lightTabSat = Number((safe.light.saturate + 0.06).toFixed(2));
  const lightDeskSat = Number((safe.light.saturate + 0.12).toFixed(2));

  const darkTabBlur = Math.min(40, safe.dark.blurPx + 4);
  const darkDeskBlur = Math.min(44, safe.dark.blurPx + 8);
  const darkTabSat = Number((safe.dark.saturate + 0.06).toFixed(2));
  const darkDeskSat = Number((safe.dark.saturate + 0.12).toFixed(2));

  return `
:root {${buildModeDeclarations(safe.light, safe.geometry, false)}}
html.dark {${buildModeDeclarations(safe.dark, safe.geometry, true)}}
@media (min-width: 768px) {
  :root { --morph-blur: blur(${lightTabBlur}px) saturate(${lightTabSat}); }
  html.dark { --morph-blur: blur(${darkTabBlur}px) saturate(${darkTabSat}); }
}
@media (min-width: 1280px) {
  :root { --morph-blur: blur(${lightDeskBlur}px) saturate(${lightDeskSat}); }
  html.dark { --morph-blur: blur(${darkDeskBlur}px) saturate(${darkDeskSat}); }
}
`;
}

const RUNTIME_STYLE_ID = 'bignal-glass-tokens-runtime';

export function applyGlassTokensToDocument(config: GlassTokenConfig = DEFAULT_GLASS_TOKENS): void {
  if (typeof document === 'undefined') return;
  let styleEl = document.getElementById(RUNTIME_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = RUNTIME_STYLE_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = buildGlassRuntimeStylesheet(config);
}

export const GLASS_PRESETS: GlassPreset[] = [
  {
    id: 'liquid-crystal',
    labelKo: '리퀴드 크리스탈 (기본)',
    labelEn: 'Liquid Crystal (Default)',
    descriptionKo: '위에서 내려오는 스튜디오 광원 + 아래 앰비언트 반사 + 선명한 컬러드 글래스',
    config: DEFAULT_GLASS_TOKENS,
  },
  {
    id: 'studio-overhead',
    labelKo: '상단 스카이라이트 강조',
    labelEn: 'Studio Overhead Key Light',
    descriptionKo: '위에서 강하게 비쳐들어오는 백색/쿨톤 상단 광원과 또렷한 상단 엣지 스페큘러',
    config: {
      version: 1,
      presetName: 'Studio Overhead Key Light',
      geometry: { cardRadiusPx: 20, lightAngleDeg: 174, orbSpeedScale: 0.9 },
      light: {
        ...DEFAULT_GLASS_TOKENS.light,
        blurPx: 20,
        saturate: 1.55,
        surfaceTopAlpha: 0.64,
        surfaceBottomAlpha: 0.36,
        topRimSpecularAlpha: 1.0,
        bottomRimReflectAlpha: 0.18,
        sheenAlpha: 0.48,
        topLightOpacity: 0.94,
        topLightSpreadPct: 72,
        topLightWarmth: 24,
        bottomLightOpacity: 0.42,
        coloredTintPct: 62,
        coloredSheenAlpha: 0.56,
      },
      dark: {
        ...DEFAULT_GLASS_TOKENS.dark,
        blurPx: 20,
        saturate: 1.55,
        surfaceTopAlpha: 0.54,
        surfaceBottomAlpha: 0.3,
        topRimSpecularAlpha: 0.48,
        bottomRimReflectAlpha: 0.16,
        sheenAlpha: 0.38,
        topLightOpacity: 0.92,
        topLightSpreadPct: 68,
        topLightWarmth: 18,
        bottomLightOpacity: 0.46,
        coloredTintPct: 58,
        coloredSheenAlpha: 0.48,
      },
    },
  },
  {
    id: 'stained-colored',
    labelKo: '비비드 컬러드 글래스',
    labelEn: 'Vivid Colored Glass',
    descriptionKo: '투명도를 높이고 색채 채도·글로우를 극대화한 스테인드 컬러드 글래스 룩',
    config: {
      version: 1,
      presetName: 'Vivid Colored Glass',
      geometry: { cardRadiusPx: 20, lightAngleDeg: 155, orbSpeedScale: 1.15 },
      light: {
        ...DEFAULT_GLASS_TOKENS.light,
        blurPx: 18,
        saturate: 1.78,
        surfaceTopAlpha: 0.48,
        surfaceBottomAlpha: 0.32,
        borderAlpha: 0.82,
        coloredTintPct: 54,
        coloredSheenAlpha: 0.52,
        coloredBorderAlpha: 0.68,
        coloredGlowAlpha: 0.68,
        topLightOpacity: 0.78,
        bottomLightOpacity: 0.72,
        ambientOrbOpacity: 0.95,
      },
      dark: {
        ...DEFAULT_GLASS_TOKENS.dark,
        blurPx: 18,
        saturate: 1.82,
        surfaceTopAlpha: 0.42,
        surfaceBottomAlpha: 0.28,
        borderAlpha: 0.24,
        coloredTintPct: 48,
        coloredSheenAlpha: 0.44,
        coloredBorderAlpha: 0.58,
        coloredGlowAlpha: 0.78,
        topLightOpacity: 0.76,
        bottomLightOpacity: 0.78,
        ambientOrbOpacity: 1.0,
      },
    },
  },
  {
    id: 'frosted-minimal',
    labelKo: '차분한 서리 유리',
    labelEn: 'Calm Frosted Minimal',
    descriptionKo: '긴 기록 열람에 피로도가 낮은 부드러운 유백색 서리 유리와 절제된 광원',
    config: {
      version: 1,
      presetName: 'Calm Frosted Minimal',
      geometry: { cardRadiusPx: 16, lightAngleDeg: 168, orbSpeedScale: 0.7 },
      light: {
        ...DEFAULT_GLASS_TOKENS.light,
        blurPx: 14,
        saturate: 1.28,
        surfaceTopAlpha: 0.74,
        surfaceBottomAlpha: 0.6,
        borderAlpha: 0.68,
        sheenAlpha: 0.2,
        coloredTintPct: 78,
        coloredGlowAlpha: 0.28,
        topLightOpacity: 0.48,
        bottomLightOpacity: 0.34,
        ambientOrbOpacity: 0.62,
      },
      dark: {
        ...DEFAULT_GLASS_TOKENS.dark,
        blurPx: 14,
        saturate: 1.28,
        surfaceTopAlpha: 0.64,
        surfaceBottomAlpha: 0.52,
        borderAlpha: 0.14,
        sheenAlpha: 0.16,
        coloredTintPct: 74,
        coloredGlowAlpha: 0.36,
        topLightOpacity: 0.44,
        bottomLightOpacity: 0.38,
        ambientOrbOpacity: 0.68,
      },
    },
  },
];
