/**
 * Single-Source Physical Optical Glassmorphism, Colored Glass, Caustic Floor Projection,
 * SVG Lens Refraction, 2D Material Space Palette & Custom Light/Backdrop Engine (v2).
 *
 * Reads `src/styles/glassTokens.json` and emits:
 * 1) Managed CSS custom properties inside `<style id="bignal-glass-tokens-runtime">`
 *    (preserving cascade priority for `data-visual-quality` tiers and HiDPI `@media` rules)
 * 2) Procedural Snell's-law beveled-glass `<svg id="bignal-glass-optics-svg">` filters
 *    (`#bignal-glass-refract-light` / `#bignal-glass-refract-dark`) for real background
 *    optical refraction & optional RGB prismatic dispersion in Chromium / Android WebView.
 * 3) Live reactive token state for `AmbientBackdrop` custom lights & backdrop canvas.
 */
import defaultGlassTokensJson from '../styles/defaultTokens.json';

export type GlassLightKind = 'overhead' | 'ambient' | 'rim' | 'spot';
export type GlassLightMotion = 'static' | 'drift' | 'breathe';
export type GlassBackdropStyle = 'studio' | 'mesh' | 'prism-waves' | 'architectural-grid';

export interface GlassLightSource {
  id: string;
  name: string;
  enabled: boolean;
  kind: GlassLightKind;
  /** Hex color like '#38bdf8' or 'accent' to dynamically track the active semantic accent. */
  color: string;
  /** Horizontal stage coordinate in % (-10..110). */
  x: number;
  /** Vertical stage coordinate in % (-20..120). */
  y: number;
  /** Light spread radius in % (18..140). */
  size: number;
  /** Luminous intensity multiplier (0..1.6). */
  intensity: number;
  motion: GlassLightMotion;
}

export interface GlassBackdropConfig {
  style: GlassBackdropStyle;
  baseColorLight: string;
  baseColorDark: string;
  patternOpacity: number;
  ambientContrast: number;
  ditherOpacity: number;
}

export interface GlassPadCoords {
  /** 0 = Clear Crystal Lens, 1 = Dense Frosted Slab */
  materialX: number;
  /** 0 = Bold 3D High-Refraction Optics, 1 = Calm Subtle Utility Glass */
  materialY: number;
  /** 0 = Clear Subtle Tint, 1 = Deep Stained Colored Glass */
  colorX: number;
  /** 0 = Strong Floor Caustics & Prism Glow, 1 = Soft Restrained Reflection */
  colorY: number;
}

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

  // Legacy / Fallback Hemisphere Lighting
  topLightOpacity: number;
  topLightSpreadPct: number;
  topLightWarmth: number;
  bottomLightOpacity: number;
  ambientOrbOpacity: number;
  ditherOpacity: number;

  // v2 Physical 3D Optics: Background Refraction, Prismatic Dispersion, Thickness & Floor Caustics
  refractionPx: number;
  refractionBevelPct: number;
  dispersion: number;
  thicknessPx: number;
  causticStrength: number;
  causticSpreadPx: number;
  specularDomeAlpha: number;
  padCoords?: GlassPadCoords;
}

export interface GlassGeometryTokens {
  cardRadiusPx: number;
  lightAngleDeg: number;
  orbSpeedScale: number;
}

export interface GlassTokenConfig {
  version: 1 | 2;
  presetName?: string;
  geometry: GlassGeometryTokens;
  backdrop: GlassBackdropConfig;
  lights: GlassLightSource[];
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

function sanitizeHexOrAccent(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (trimmed === 'accent') return 'accent';
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  return fallback;
}

function sanitizeHexColor(val: unknown, fallback: string): string {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  return fallback;
}

function hexToRgbTriplet(hex: string, fallback = '255, 255, 255'): string {
  const m = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(hex.trim());
  if (!m) return fallback;
  return `${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}`;
}

export const DEFAULT_GLASS_TOKENS: GlassTokenConfig = defaultGlassTokensJson as GlassTokenConfig;

export function sanitizeLightSources(
  raw: unknown,
  fallback: GlassLightSource[] = DEFAULT_GLASS_TOKENS.lights
): GlassLightSource[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return fallback.map((l) => ({ ...l }));
  }
  const validKinds = new Set<GlassLightKind>(['overhead', 'ambient', 'rim', 'spot']);
  const validMotions = new Set<GlassLightMotion>(['static', 'drift', 'breathe']);

  return raw.slice(0, 8).map((item, idx) => {
    const src = (item && typeof item === 'object' ? item : {}) as Partial<GlassLightSource>;
    const fb = fallback[idx] || fallback[0];
    const kind = validKinds.has(src.kind as GlassLightKind) ? (src.kind as GlassLightKind) : fb.kind;
    const motion = validMotions.has(src.motion as GlassLightMotion)
      ? (src.motion as GlassLightMotion)
      : fb.motion;
    const rawId = typeof src.id === 'string' && src.id.trim() ? src.id.trim().slice(0, 48) : `light-${idx + 1}`;
    const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '-');
    return {
      id: safeId || `light-${idx + 1}`,
      name: typeof src.name === 'string' && src.name.trim() ? src.name.trim().slice(0, 48) : fb.name,
      enabled: typeof src.enabled === 'boolean' ? src.enabled : true,
      kind,
      color: sanitizeHexOrAccent(src.color, fb.color),
      x: clamp(src.x, -10, 110, fb.x),
      y: clamp(src.y, -20, 120, fb.y),
      size: clamp(src.size, 18, 140, fb.size),
      intensity: clamp(src.intensity, 0, 1.6, fb.intensity),
      motion,
    };
  });
}

export function sanitizeBackdropConfig(
  raw: Partial<GlassBackdropConfig> | undefined,
  fallback: GlassBackdropConfig = DEFAULT_GLASS_TOKENS.backdrop
): GlassBackdropConfig {
  const r = raw || {};
  const validStyles = new Set<GlassBackdropStyle>(['studio', 'mesh', 'prism-waves', 'architectural-grid']);
  return {
    style: validStyles.has(r.style as GlassBackdropStyle) ? (r.style as GlassBackdropStyle) : fallback.style,
    baseColorLight: sanitizeHexColor(r.baseColorLight, fallback.baseColorLight),
    baseColorDark: sanitizeHexColor(r.baseColorDark, fallback.baseColorDark),
    patternOpacity: clamp(r.patternOpacity, 0, 0.75, fallback.patternOpacity),
    ambientContrast: clamp(r.ambientContrast, 0.35, 1.9, fallback.ambientContrast),
    ditherOpacity: clamp(r.ditherOpacity, 0, 0.06, fallback.ditherOpacity),
  };
}

export function sanitizeGlassModeTokens(
  raw: Partial<GlassModeTokens> | undefined,
  fallback: GlassModeTokens
): GlassModeTokens {
  const r = raw || {};
  const rawPad = r.padCoords && typeof r.padCoords === 'object' ? r.padCoords : fallback.padCoords;
  return {
    blurPx: clamp(r.blurPx, 0, 40, fallback.blurPx),
    saturate: clamp(r.saturate, 0.8, 2.6, fallback.saturate),
    surfaceTopAlpha: clamp(r.surfaceTopAlpha, 0.02, 0.92, fallback.surfaceTopAlpha),
    surfaceBottomAlpha: clamp(r.surfaceBottomAlpha, 0.01, 0.88, fallback.surfaceBottomAlpha),
    elevatedBoost: clamp(r.elevatedBoost, 0.0, 0.28, fallback.elevatedBoost),
    nestedAlpha: clamp(r.nestedAlpha, 0.02, 0.72, fallback.nestedAlpha),
    borderAlpha: clamp(r.borderAlpha, 0.04, 1.0, fallback.borderAlpha),
    topRimSpecularAlpha: clamp(r.topRimSpecularAlpha, 0.0, 1.0, fallback.topRimSpecularAlpha),
    bottomRimReflectAlpha: clamp(r.bottomRimReflectAlpha, 0.0, 0.85, fallback.bottomRimReflectAlpha),
    sheenAlpha: clamp(r.sheenAlpha, 0.0, 0.85, fallback.sheenAlpha),
    shadowAlpha: clamp(r.shadowAlpha, 0.0, 0.96, fallback.shadowAlpha),
    shadowSpreadPx: clamp(r.shadowSpreadPx, 6, 68, fallback.shadowSpreadPx),
    coloredTintPct: clamp(r.coloredTintPct, 14, 94, fallback.coloredTintPct),
    coloredSheenAlpha: clamp(r.coloredSheenAlpha, 0.0, 0.9, fallback.coloredSheenAlpha),
    coloredBorderAlpha: clamp(r.coloredBorderAlpha, 0.08, 0.98, fallback.coloredBorderAlpha),
    coloredGlowAlpha: clamp(r.coloredGlowAlpha, 0.0, 1.0, fallback.coloredGlowAlpha),
    topLightOpacity: clamp(r.topLightOpacity, 0.0, 1.4, fallback.topLightOpacity),
    topLightSpreadPct: clamp(r.topLightSpreadPct, 20, 96, fallback.topLightSpreadPct),
    topLightWarmth: clamp(r.topLightWarmth, 0, 100, fallback.topLightWarmth),
    bottomLightOpacity: clamp(r.bottomLightOpacity, 0.0, 1.4, fallback.bottomLightOpacity),
    ambientOrbOpacity: clamp(r.ambientOrbOpacity, 0.0, 1.4, fallback.ambientOrbOpacity),
    ditherOpacity: clamp(r.ditherOpacity, 0.0, 0.06, fallback.ditherOpacity),
    refractionPx: clamp(r.refractionPx, 0, 48, fallback.refractionPx),
    refractionBevelPct: clamp(r.refractionBevelPct, 8, 46, fallback.refractionBevelPct),
    dispersion: clamp(r.dispersion, 0, 1.0, fallback.dispersion),
    thicknessPx: clamp(r.thicknessPx, 0, 16, fallback.thicknessPx),
    causticStrength: clamp(r.causticStrength, 0, 1.5, fallback.causticStrength),
    causticSpreadPx: clamp(r.causticSpreadPx, 10, 68, fallback.causticSpreadPx),
    specularDomeAlpha: clamp(r.specularDomeAlpha, 0, 0.95, fallback.specularDomeAlpha),
    padCoords: rawPad
      ? {
          materialX: clamp(rawPad.materialX, 0, 1, 0.5),
          materialY: clamp(rawPad.materialY, 0, 1, 0.3),
          colorX: clamp(rawPad.colorX, 0, 1, 0.5),
          colorY: clamp(rawPad.colorY, 0, 1, 0.35),
        }
      : undefined,
  };
}

export function sanitizeGlassTokenConfig(raw: unknown): GlassTokenConfig {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<GlassTokenConfig>;
  const geom = (obj.geometry && typeof obj.geometry === 'object' ? obj.geometry : {}) as Partial<GlassGeometryTokens>;
  return {
    version: 2,
    presetName: typeof obj.presetName === 'string' ? obj.presetName.slice(0, 80) : 'Custom Optical Glass',
    geometry: {
      cardRadiusPx: clamp(geom.cardRadiusPx, 8, 34, DEFAULT_GLASS_TOKENS.geometry.cardRadiusPx),
      lightAngleDeg: clamp(geom.lightAngleDeg, 0, 360, DEFAULT_GLASS_TOKENS.geometry.lightAngleDeg),
      orbSpeedScale: clamp(geom.orbSpeedScale, 0.15, 2.8, DEFAULT_GLASS_TOKENS.geometry.orbSpeedScale),
    },
    backdrop: sanitizeBackdropConfig(obj.backdrop, DEFAULT_GLASS_TOKENS.backdrop),
    lights: sanitizeLightSources(obj.lights, DEFAULT_GLASS_TOKENS.lights),
    light: sanitizeGlassModeTokens(obj.light, DEFAULT_GLASS_TOKENS.light),
    dark: sanitizeGlassModeTokens(obj.dark, DEFAULT_GLASS_TOKENS.dark),
  };
}

// ============================================================================
// 2D XY Material Palette Space (Bilinear 4-Corner Physical Material Sampler)
// ============================================================================

type MaterialPatch = Pick<
  GlassModeTokens,
  | 'blurPx'
  | 'saturate'
  | 'surfaceTopAlpha'
  | 'surfaceBottomAlpha'
  | 'nestedAlpha'
  | 'borderAlpha'
  | 'topRimSpecularAlpha'
  | 'bottomRimReflectAlpha'
  | 'sheenAlpha'
  | 'refractionPx'
  | 'refractionBevelPct'
  | 'thicknessPx'
  | 'specularDomeAlpha'
  | 'shadowAlpha'
  | 'shadowSpreadPx'
>;

type ColorCausticPatch = Pick<
  GlassModeTokens,
  | 'coloredTintPct'
  | 'coloredSheenAlpha'
  | 'coloredBorderAlpha'
  | 'coloredGlowAlpha'
  | 'causticStrength'
  | 'causticSpreadPx'
  | 'dispersion'
>;

function bilerp(tl: number, tr: number, bl: number, br: number, x: number, y: number): number {
  const top = tl + (tr - tl) * x;
  const bot = bl + (br - bl) * x;
  return Number((top + (bot - top) * y).toFixed(3));
}

function bilerpObject<T extends Record<string, number>>(
  tl: T,
  tr: T,
  bl: T,
  br: T,
  rawX: number,
  rawY: number
): T {
  const x = Math.min(1, Math.max(0, rawX));
  const y = Math.min(1, Math.max(0, rawY));
  const out = {} as T;
  (Object.keys(tl) as Array<keyof T>).forEach((k) => {
    out[k] = bilerp(tl[k], tr[k], bl[k], br[k], x, y) as T[keyof T];
  });
  return out;
}

const MATERIAL_CORNERS_LIGHT: Record<'tl' | 'tr' | 'bl' | 'br', MaterialPatch> = {
  // Top-Left (0, 0): Crystal Lens Prism — ultra-clear, bold refraction, thick beveled crystal
  tl: {
    blurPx: 2,
    saturate: 2.15,
    surfaceTopAlpha: 0.14,
    surfaceBottomAlpha: 0.05,
    nestedAlpha: 0.16,
    borderAlpha: 0.94,
    topRimSpecularAlpha: 1.0,
    bottomRimReflectAlpha: 0.56,
    sheenAlpha: 0.66,
    refractionPx: 38,
    refractionBevelPct: 32,
    thicknessPx: 12,
    specularDomeAlpha: 0.72,
    shadowAlpha: 0.16,
    shadowSpreadPx: 38,
  },
  // Top-Right (1, 0): Sculpted Thick Liquid Glass — lush frosted prism with strong 3D body
  tr: {
    blurPx: 22,
    saturate: 2.1,
    surfaceTopAlpha: 0.42,
    surfaceBottomAlpha: 0.24,
    nestedAlpha: 0.32,
    borderAlpha: 0.9,
    topRimSpecularAlpha: 1.0,
    bottomRimReflectAlpha: 0.48,
    sheenAlpha: 0.56,
    refractionPx: 30,
    refractionBevelPct: 28,
    thicknessPx: 11,
    specularDomeAlpha: 0.62,
    shadowAlpha: 0.2,
    shadowSpreadPx: 40,
  },
  // Bottom-Left (0, 1): Clear Air Glass — featherweight, minimal everyday clarity
  bl: {
    blurPx: 5,
    saturate: 1.32,
    surfaceTopAlpha: 0.28,
    surfaceBottomAlpha: 0.16,
    nestedAlpha: 0.24,
    borderAlpha: 0.64,
    topRimSpecularAlpha: 0.76,
    bottomRimReflectAlpha: 0.18,
    sheenAlpha: 0.24,
    refractionPx: 8,
    refractionBevelPct: 16,
    thicknessPx: 3,
    specularDomeAlpha: 0.22,
    shadowAlpha: 0.11,
    shadowSpreadPx: 22,
  },
  // Bottom-Right (1, 1): Dense Architectural Frost — calm, readable milky glass
  br: {
    blurPx: 30,
    saturate: 1.28,
    surfaceTopAlpha: 0.76,
    surfaceBottomAlpha: 0.6,
    nestedAlpha: 0.48,
    borderAlpha: 0.72,
    topRimSpecularAlpha: 0.82,
    bottomRimReflectAlpha: 0.16,
    sheenAlpha: 0.2,
    refractionPx: 6,
    refractionBevelPct: 14,
    thicknessPx: 4,
    specularDomeAlpha: 0.18,
    shadowAlpha: 0.15,
    shadowSpreadPx: 26,
  },
};

const MATERIAL_CORNERS_DARK: Record<'tl' | 'tr' | 'bl' | 'br', MaterialPatch> = {
  tl: {
    blurPx: 2,
    saturate: 2.25,
    surfaceTopAlpha: 0.12,
    surfaceBottomAlpha: 0.04,
    nestedAlpha: 0.08,
    borderAlpha: 0.36,
    topRimSpecularAlpha: 0.72,
    bottomRimReflectAlpha: 0.48,
    sheenAlpha: 0.52,
    refractionPx: 40,
    refractionBevelPct: 32,
    thicknessPx: 12,
    specularDomeAlpha: 0.64,
    shadowAlpha: 0.76,
    shadowSpreadPx: 40,
  },
  tr: {
    blurPx: 22,
    saturate: 2.15,
    surfaceTopAlpha: 0.36,
    surfaceBottomAlpha: 0.18,
    nestedAlpha: 0.14,
    borderAlpha: 0.32,
    topRimSpecularAlpha: 0.64,
    bottomRimReflectAlpha: 0.4,
    sheenAlpha: 0.44,
    refractionPx: 32,
    refractionBevelPct: 28,
    thicknessPx: 11,
    specularDomeAlpha: 0.54,
    shadowAlpha: 0.8,
    shadowSpreadPx: 42,
  },
  bl: {
    blurPx: 6,
    saturate: 1.35,
    surfaceTopAlpha: 0.24,
    surfaceBottomAlpha: 0.14,
    nestedAlpha: 0.08,
    borderAlpha: 0.16,
    topRimSpecularAlpha: 0.26,
    bottomRimReflectAlpha: 0.14,
    sheenAlpha: 0.18,
    refractionPx: 10,
    refractionBevelPct: 16,
    thicknessPx: 3,
    specularDomeAlpha: 0.2,
    shadowAlpha: 0.64,
    shadowSpreadPx: 24,
  },
  br: {
    blurPx: 30,
    saturate: 1.3,
    surfaceTopAlpha: 0.66,
    surfaceBottomAlpha: 0.5,
    nestedAlpha: 0.18,
    borderAlpha: 0.18,
    topRimSpecularAlpha: 0.28,
    bottomRimReflectAlpha: 0.12,
    sheenAlpha: 0.16,
    refractionPx: 6,
    refractionBevelPct: 14,
    thicknessPx: 4,
    specularDomeAlpha: 0.16,
    shadowAlpha: 0.74,
    shadowSpreadPx: 28,
  },
};

const COLOR_CAUSTIC_CORNERS_LIGHT: Record<'tl' | 'tr' | 'bl' | 'br', ColorCausticPatch> = {
  // Top-Left: Crystal Clear Tint + High Prismatic Floor Caustics
  tl: {
    coloredTintPct: 26,
    coloredSheenAlpha: 0.72,
    coloredBorderAlpha: 0.82,
    coloredGlowAlpha: 0.84,
    causticStrength: 1.35,
    causticSpreadPx: 46,
    dispersion: 0.88,
  },
  // Top-Right: Rich Stained Glass + Dramatic Colored Floor Caustics
  tr: {
    coloredTintPct: 76,
    coloredSheenAlpha: 0.68,
    coloredBorderAlpha: 0.78,
    coloredGlowAlpha: 0.94,
    causticStrength: 1.4,
    causticSpreadPx: 50,
    dispersion: 0.68,
  },
  // Bottom-Left: Whisper Clear Tint + Gentle Soft Shadow
  bl: {
    coloredTintPct: 30,
    coloredSheenAlpha: 0.26,
    coloredBorderAlpha: 0.4,
    coloredGlowAlpha: 0.22,
    causticStrength: 0.24,
    causticSpreadPx: 20,
    dispersion: 0.08,
  },
  // Bottom-Right: Solid Satin Colored Glass + Restrained Glow
  br: {
    coloredTintPct: 84,
    coloredSheenAlpha: 0.28,
    coloredBorderAlpha: 0.48,
    coloredGlowAlpha: 0.34,
    causticStrength: 0.3,
    causticSpreadPx: 22,
    dispersion: 0.06,
  },
};

const COLOR_CAUSTIC_CORNERS_DARK: Record<'tl' | 'tr' | 'bl' | 'br', ColorCausticPatch> = {
  tl: {
    coloredTintPct: 22,
    coloredSheenAlpha: 0.64,
    coloredBorderAlpha: 0.74,
    coloredGlowAlpha: 0.92,
    causticStrength: 1.42,
    causticSpreadPx: 48,
    dispersion: 0.92,
  },
  tr: {
    coloredTintPct: 72,
    coloredSheenAlpha: 0.6,
    coloredBorderAlpha: 0.7,
    coloredGlowAlpha: 0.98,
    causticStrength: 1.48,
    causticSpreadPx: 52,
    dispersion: 0.72,
  },
  bl: {
    coloredTintPct: 26,
    coloredSheenAlpha: 0.22,
    coloredBorderAlpha: 0.32,
    coloredGlowAlpha: 0.28,
    causticStrength: 0.28,
    causticSpreadPx: 22,
    dispersion: 0.08,
  },
  br: {
    coloredTintPct: 80,
    coloredSheenAlpha: 0.24,
    coloredBorderAlpha: 0.4,
    coloredGlowAlpha: 0.42,
    causticStrength: 0.34,
    causticSpreadPx: 24,
    dispersion: 0.06,
  },
};

export function sampleMaterial2D(x: number, y: number, isDark: boolean): MaterialPatch {
  const c = isDark ? MATERIAL_CORNERS_DARK : MATERIAL_CORNERS_LIGHT;
  const res = bilerpObject(c.tl, c.tr, c.bl, c.br, x, y);
  return {
    ...res,
    blurPx: Math.round(res.blurPx),
    refractionPx: Math.round(res.refractionPx),
    refractionBevelPct: Math.round(res.refractionBevelPct),
    thicknessPx: Math.round(res.thicknessPx),
    shadowSpreadPx: Math.round(res.shadowSpreadPx),
  };
}

export function sampleColorCaustic2D(x: number, y: number, isDark: boolean): ColorCausticPatch {
  const c = isDark ? COLOR_CAUSTIC_CORNERS_DARK : COLOR_CAUSTIC_CORNERS_LIGHT;
  const res = bilerpObject(c.tl, c.tr, c.bl, c.br, x, y);
  return {
    ...res,
    coloredTintPct: Math.round(res.coloredTintPct),
    causticSpreadPx: Math.round(res.causticSpreadPx),
  };
}

// ============================================================================
// Procedural Snell's-Law Beveled Glass Lens Normal Map + SVG Optics Filter
// ============================================================================

const lensMapCache = new Map<number, string>();

/**
 * Builds a 128x128 RG optical displacement map modeling a thick beveled glass slab
 * with smooth C2 rounded edges + subtle convex dome magnification.
 * Neutral = RGB(128, 128, 128); outer 1px border clamps smoothly to neutral so
 * Chromium's `backdrop-filter: url(#...)` never samples outside the backdrop bounds.
 */
export function generateBevelLensMapDataUrl(bevelPct: number): string {
  const key = Math.round(clamp(bevelPct, 8, 46, 24));
  const cached = lensMapCache.get(key);
  if (cached) return cached;

  // Deterministic SVG fallback for Node / Vitest / headless SSR without Canvas2D
  const fallbackSvg =
    'data:image/svg+xml,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">` +
        `<defs>` +
        `<linearGradient id="gx" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#808080"/><stop offset="${Math.round(
          key * 0.45
        )}%" stop-color="#ff8080"/><stop offset="${key}%" stop-color="#928080"/><stop offset="${
          100 - key
        }%" stop-color="#6e8080"/><stop offset="${100 - Math.round(key * 0.45)}%" stop-color="#008080"/><stop offset="100%" stop-color="#808080"/></linearGradient>` +
        `<linearGradient id="gy" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#808080"/><stop offset="${Math.round(
          key * 0.45
        )}%" stop-color="#80ff80"/><stop offset="${key}%" stop-color="#809280"/><stop offset="${
          100 - key
        }%" stop-color="#806e80"/><stop offset="${100 - Math.round(key * 0.45)}%" stop-color="#800080"/><stop offset="100%" stop-color="#808080"/></linearGradient>` +
        `</defs>` +
        `<rect width="128" height="128" fill="url(#gx)"/>` +
        `<rect width="128" height="128" fill="url(#gy)" style="mix-blend-mode:overlay"/>` +
        `</svg>`
    );

  if (typeof document === 'undefined') {
    lensMapCache.set(key, fallbackSvg);
    return fallbackSvg;
  }

  try {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      lensMapCache.set(key, fallbackSvg);
      return fallbackSvg;
    }

    const img = ctx.createImageData(size, size);
    const data = img.data;
    const bevelW = key / 100; // e.g., 0.24
    const cornerR = 0.16;

    for (let py = 0; py < size; py++) {
      const v = (py + 0.5) / size; // 0..1
      const y = v - 0.5; // -0.5..0.5
      for (let px = 0; px < size; px++) {
        const u = (px + 0.5) / size;
        const x = u - 0.5;

        // Signed distance inside rounded square half-extent 0.5, radius cornerR
        const bx = 0.5 - cornerR;
        const by = 0.5 - cornerR;
        const ax = Math.abs(x) - bx;
        const ay = Math.abs(y) - by;

        let nx = 0;
        let ny = 0;
        let distFromEdge = 0;

        if (ax > 0 && ay > 0) {
          const len = Math.hypot(ax, ay) || 1e-6;
          distFromEdge = Math.max(0, cornerR - len);
          nx = (ax / len) * Math.sign(x);
          ny = (ay / len) * Math.sign(y);
        } else {
          const dxEdge = 0.5 - Math.abs(x);
          const dyEdge = 0.5 - Math.abs(y);
          distFromEdge = Math.max(0, Math.min(dxEdge, dyEdge));
          if (dxEdge < dyEdge) {
            nx = Math.sign(x);
            ny = 0;
          } else {
            nx = 0;
            ny = Math.sign(y);
          }
        }

        // Smooth ramp to zero right at the outer 1.5% boundary to prevent backdrop edge bleed
        const edgeFade = Math.min(1, distFromEdge / 0.02);

        // Curved optical glass bevel profile (strongest refraction near curved chamfer, tapers smoothly inward)
        let bevelSlope = 0;
        if (distFromEdge < bevelW) {
          const t = distFromEdge / bevelW; // 0 at outer rim -> 1 at inner bevel boundary
          // Concave/convex glass lens profile: sharp peak near outer rim, smooth taper into center
          bevelSlope = Math.sin(Math.PI * Math.pow(t, 0.72)) * Math.pow(1 - t * 0.45, 0.85);
        }

        // Subtle continuous spherical lens dome curvature across the interior
        const domeX = -x * 0.34;
        const domeY = -y * 0.34;

        // Combine inward refraction (-nx, -ny) with interior lens magnification
        const dispX = (-nx * bevelSlope * 0.92 + domeX) * edgeFade;
        const dispY = (-ny * bevelSlope * 0.92 + domeY) * edgeFade;

        const rByte = Math.max(0, Math.min(255, Math.round(128 + dispX * 126)));
        const gByte = Math.max(0, Math.min(255, Math.round(128 + dispY * 126)));

        const idx = (py * size + px) * 4;
        data[idx] = rByte;
        data[idx + 1] = gByte;
        data[idx + 2] = 128;
        data[idx + 3] = 255;
      }
    }

    ctx.putImageData(img, 0, 0);
    const pngUrl = canvas.toDataURL('image/png');
    lensMapCache.set(key, pngUrl);
    return pngUrl;
  } catch {
    lensMapCache.set(key, fallbackSvg);
    return fallbackSvg;
  }
}

function buildSvgOpticsFilterMarkup(
  filterId: string,
  m: GlassModeTokens,
  lensUrl: string
): string {
  const scale = Math.max(0, Math.round(m.refractionPx));
  if (scale < 1) {
    return `<filter id="${filterId}"><feOffset dx="0" dy="0"/></filter>`;
  }

  // Chromatic dispersion splits R / G / B slightly along the refracted bevel
  if (m.dispersion >= 0.05) {
    const spread = m.dispersion * 0.32;
    const scaleR = Number((scale * (1 + spread)).toFixed(2));
    const scaleG = Number(scale.toFixed(2));
    const scaleB = Number((scale * (1 - spread)).toFixed(2));
    return `
      <filter id="${filterId}" x="0%" y="0%" width="100%" height="100%" filterUnits="objectBoundingBox" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
        <feImage href="${lensUrl}" x="0%" y="0%" width="100%" height="100%" preserveAspectRatio="none" result="lensMap" />
        <feDisplacementMap in="SourceGraphic" in2="lensMap" scale="${scaleR}" xChannelSelector="R" yChannelSelector="G" result="dispR" />
        <feDisplacementMap in="SourceGraphic" in2="lensMap" scale="${scaleG}" xChannelSelector="R" yChannelSelector="G" result="dispG" />
        <feDisplacementMap in="SourceGraphic" in2="lensMap" scale="${scaleB}" xChannelSelector="R" yChannelSelector="G" result="dispB" />
        <feColorMatrix in="dispR" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="rCh" />
        <feColorMatrix in="dispG" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="gCh" />
        <feColorMatrix in="dispB" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="bCh" />
        <feComposite in="rCh" in2="gCh" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="rgCh" />
        <feComposite in="rgCh" in2="bCh" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" />
      </filter>
    `;
  }

  return `
    <filter id="${filterId}" x="0%" y="0%" width="100%" height="100%" filterUnits="objectBoundingBox" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
      <feImage href="${lensUrl}" x="0%" y="0%" width="100%" height="100%" preserveAspectRatio="none" result="lensMap" />
      <feDisplacementMap in="SourceGraphic" in2="lensMap" scale="${scale}" xChannelSelector="R" yChannelSelector="G" />
    </filter>
  `;
}

const OPTICS_SVG_ID = 'bignal-glass-optics-svg';

export function syncGlassOpticsSvg(config: GlassTokenConfig): void {
  if (typeof document === 'undefined' || !document.body) return;
  const safe = sanitizeGlassTokenConfig(config);
  const lightLensUrl = generateBevelLensMapDataUrl(safe.light.refractionBevelPct);
  const darkLensUrl = generateBevelLensMapDataUrl(safe.dark.refractionBevelPct);

  let svgEl = document.getElementById(OPTICS_SVG_ID) as SVGSVGElement | null;
  if (!svgEl) {
    svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svgEl.id = OPTICS_SVG_ID;
    svgEl.setAttribute('aria-hidden', 'true');
    svgEl.setAttribute(
      'style',
      'position:fixed;width:0;height:0;opacity:0;pointer-events:none;overflow:hidden;'
    );
    document.body.appendChild(svgEl);
  }

  svgEl.innerHTML = `<defs>${buildSvgOpticsFilterMarkup(
    'bignal-glass-refract-light',
    safe.light,
    lightLensUrl
  )}${buildSvgOpticsFilterMarkup('bignal-glass-refract-dark', safe.dark, darkLensUrl)}</defs>`;
}

// ============================================================================
// Directional Light Rig Vector & Physical Caustic CSS Generation
// ============================================================================

export interface PrimaryLightVector {
  x: number;
  y: number;
  intensity: number;
  rgb: string;
  angleDeg: number;
  /** Offset (px) pointing AWAY from the light for refracted floor caustic projection */
  causticDx: number;
  causticDy: number;
  /** Inner bevel catchlight offset (px) pointing FROM the light */
  bevelDx: number;
  bevelDy: number;
  /** Specular dome center on the card face (%) */
  domeX: number;
  domeY: number;
}

export function resolvePrimaryLightVector(
  lights: GlassLightSource[],
  fallbackAngleDeg: number,
  isDark: boolean
): PrimaryLightVector {
  const enabled = lights.filter((l) => l.enabled && l.intensity > 0.02);
  const keyLight =
    enabled.find((l) => l.kind === 'overhead') ||
    enabled.find((l) => l.kind === 'spot') ||
    enabled[0];

  const lx = keyLight ? keyLight.x : 44;
  const ly = keyLight ? keyLight.y : -4;
  const intensity = keyLight ? clamp(keyLight.intensity, 0.25, 1.6, 0.9) : 0.7;
  const rgb =
    keyLight && keyLight.color !== 'accent'
      ? hexToRgbTriplet(keyLight.color, isDark ? '220, 240, 255' : '255, 255, 255')
      : isDark
      ? '216, 244, 255'
      : '255, 255, 255';

  // Vector from light (lx, ly) to center (50, 50)
  const vx = (50 - lx) / 50;
  const vy = (50 - ly) / 50;
  const mag = Math.hypot(vx, vy) || 1;
  const nx = vx / mag;
  const ny = vy / mag;

  const angleRad = Math.atan2(vx, -vy); // CSS linear-gradient 180deg = top-to-bottom
  const computedAngle = Math.round(((angleRad * 180) / Math.PI + 360) % 360);
  const angleDeg = keyLight ? computedAngle : fallbackAngleDeg;

  const causticDx = Math.round(clamp(nx * 18, -22, 22, 4));
  const causticDy = Math.round(clamp(ny * 20, -18, 26, 16));

  const bevelDx = Number(clamp(nx * 1.6, -2, 2, 0).toFixed(2));
  const bevelDy = Number(clamp(ny * 1.8, -2, 2, 1.4).toFixed(2));

  const domeX = Math.round(clamp(lx, 8, 92, 44));
  const domeY = Math.round(clamp(ly * 0.55 + 14, -10, 82, 8));

  return {
    x: lx,
    y: ly,
    intensity,
    rgb,
    angleDeg,
    causticDx,
    causticDy,
    bevelDx,
    bevelDy,
    domeX,
    domeY,
  };
}

function buildModeDeclarations(
  m: GlassModeTokens,
  geom: GlassGeometryTokens,
  lights: GlassLightSource[],
  backdrop: GlassBackdropConfig,
  isDark: boolean
): string {
  const vec = resolvePrimaryLightVector(lights, geom.lightAngleDeg, isDark);
  const baseTopRgb = isDark ? '24, 36, 58' : '255, 255, 255';
  const baseBotRgb = isDark ? '10, 17, 32' : '244, 249, 255';
  const elevTopRgb = isDark ? '34, 49, 76' : '255, 255, 255';
  const elevBotRgb = isDark ? '14, 23, 42' : '246, 250, 255';
  const shadowRgb = isDark ? '2, 6, 23' : '15, 23, 42';
  const topLightRgb = vec.rgb;

  const elevTopAlpha = Math.min(0.96, Number((m.surfaceTopAlpha + m.elevatedBoost).toFixed(3)));
  const elevBotAlpha = Math.min(0.92, Number((m.surfaceBottomAlpha + m.elevatedBoost).toFixed(3)));
  const mutedAlpha = isDark
    ? Math.max(0.04, Number((m.nestedAlpha * 0.55).toFixed(3)))
    : Math.max(0.14, Number((m.nestedAlpha * 0.72).toFixed(3)));
  const nestedBotAlpha = Number((m.nestedAlpha * 0.62).toFixed(3));
  const subtleBorderAlpha = Number((m.borderAlpha * 0.65).toFixed(3));
  const shadowNearAlpha = Number((m.shadowAlpha * 0.36).toFixed(3));
  const shadowElevAlpha = Math.min(0.96, Number((m.shadowAlpha * 1.15).toFixed(3)));

  // Physical 3D Slab Bevel Thickness & Internal Total Reflection
  const thick = m.thicknessPx;
  const innerSoftBlur = Math.max(3, Math.round(thick * 1.55));
  const innerRimBlur = Math.max(2, Math.round(thick * 1.05));
  const thickEdgeDarkAlpha = isDark ? 0.42 : 0.08;
  const innerCatchAlpha = Number(Math.min(0.85, m.topRimSpecularAlpha * 0.48).toFixed(3));
  const bottomBounceColor = isDark
    ? `color-mix(in srgb, var(--accent) ${Math.round(m.bottomRimReflectAlpha * 100)}%, rgba(${topLightRgb}, ${Number(
        (m.bottomRimReflectAlpha * 0.65).toFixed(3)
      )}))`
    : `rgba(255, 255, 255, ${Math.min(0.95, Number((m.bottomRimReflectAlpha * 1.2).toFixed(3)))})`;

  const physicalHighlight = [
    // 1. Sharp light-facing outer chamfer catchlight
    `inset ${vec.bevelDx}px ${vec.bevelDy}px 1px rgba(${topLightRgb}, ${m.topRimSpecularAlpha})`,
    // 2. Broad thick-glass internal refractive rim glow
    `inset ${Number((vec.bevelDx * 2.2).toFixed(2))}px ${Number((vec.bevelDy * 2.4).toFixed(2))}px ${innerSoftBlur}px -2px rgba(${topLightRgb}, ${innerCatchAlpha})`,
    // 3. Opposite-side glass slab physical thickness underside shadow
    `inset ${Number((-vec.bevelDx * 1.1).toFixed(2))}px ${Number((-vec.bevelDy * 1.2).toFixed(2))}px 1.5px rgba(${shadowRgb}, ${thickEdgeDarkAlpha})`,
    // 4. Opposite-side internal TIR (Total Internal Reflection) luminous bounce
    `inset ${Number((-vec.bevelDx * 2.4).toFixed(2))}px ${Number((-vec.bevelDy * 2.6).toFixed(2))}px ${innerRimBlur}px -2px ${bottomBounceColor}`,
  ].join(', ');

  // Floor Caustic Projection (Refracted Light Focused onto Surface Below Glass!)
  const cStr = Number((m.causticStrength * clamp(vec.intensity, 0.5, 1.35, 1)).toFixed(3));
  const cDx = vec.causticDx;
  const cDy = vec.causticDy;
  const cSpread = Math.round(m.causticSpreadPx);
  const cCoreAlpha = Number(Math.min(0.85, cStr * (isDark ? 0.32 : 0.48)).toFixed(3));
  const cHaloAlpha = Number(Math.min(0.75, cStr * (isDark ? 0.24 : 0.28)).toFixed(3));
  const cPrismAlpha = Number(Math.min(0.55, m.dispersion * cStr * (isDark ? 0.34 : 0.26)).toFixed(3));

  const neutralCausticLayers: string[] = [];
  if (cStr >= 0.06) {
    // Focused luminous caustic core projected past the far rim
    neutralCausticLayers.push(
      `${Math.round(cDx * 0.65)}px ${Math.round(cDy * 0.72)}px ${Math.max(
        10,
        Math.round(cSpread * 0.55)
      )}px -6px rgba(${topLightRgb}, ${cCoreAlpha})`
    );
    // Wider refracted ambient caustic pool tinted gently by active accent
    neutralCausticLayers.push(
      `${cDx}px ${cDy}px ${cSpread}px -4px color-mix(in srgb, var(--accent) ${Math.round(
        cHaloAlpha * 100
      )}%, transparent)`
    );
    // Prismatic chromatic caustic fringe when dispersion is dialed up
    if (m.dispersion >= 0.16) {
      neutralCausticLayers.push(
        `${cDx + 4}px ${cDy + 2}px ${Math.round(cSpread * 0.62)}px -9px rgba(56, 189, 248, ${cPrismAlpha})`,
        `${cDx - 4}px ${cDy + 3}px ${Math.round(cSpread * 0.62)}px -9px rgba(244, 114, 182, ${Number(
          (cPrismAlpha * 0.88).toFixed(3)
        )})`
      );
    }
  }

  const causticShadowSuffix = neutralCausticLayers.length ? `, ${neutralCausticLayers.join(', ')}` : '';
  const contactShadow = `0 3px 9px -2px rgba(${shadowRgb}, ${shadowNearAlpha}), ${Math.round(
    cDx * 0.35
  )}px ${Math.max(8, Math.round(cDy * 0.65))}px ${m.shadowSpreadPx}px -10px rgba(${shadowRgb}, ${
    m.shadowAlpha
  })${causticShadowSuffix}`;
  const elevatedShadow = `0 6px 16px -3px rgba(${shadowRgb}, ${Number(
    (m.shadowAlpha * 0.54).toFixed(3)
  )}), ${Math.round(cDx * 0.45)}px ${Math.max(12, Math.round(cDy * 0.85))}px ${
    m.shadowSpreadPx + 12
  }px -12px rgba(${shadowRgb}, ${shadowElevAlpha})${causticShadowSuffix}`;

  // Curved Optical Specular Dome + Directional Refraction Sheen
  const sheenMidAlpha = Number((m.sheenAlpha * 0.14).toFixed(3));
  const domeAlpha = Number((m.specularDomeAlpha * (isDark ? 0.68 : 0.85)).toFixed(3));
  const domeLayer = `radial-gradient(ellipse 88% 58% at ${vec.domeX}% ${vec.domeY}%, rgba(${topLightRgb}, ${domeAlpha}) 0%, rgba(${topLightRgb}, ${Number(
    (domeAlpha * 0.22).toFixed(3)
  )}) 44%, transparent 74%)`;
  const sweepLayer = `linear-gradient(${vec.angleDeg}deg, rgba(${topLightRgb}, ${m.sheenAlpha}) 0%, rgba(${topLightRgb}, ${sheenMidAlpha}) 42%, rgba(0, 0, 0, ${
    isDark ? 0.16 : 0.04
  }) 100%)`;

  const coloredSheenMid = Number((m.coloredSheenAlpha * 0.15).toFixed(3));
  const coloredDome = `radial-gradient(ellipse 86% 56% at ${vec.domeX}% ${vec.domeY}%, rgba(${topLightRgb}, ${Number(
    Math.min(0.88, m.coloredSheenAlpha * 1.15).toFixed(3)
  )}) 0%, rgba(${topLightRgb}, ${coloredSheenMid}) 46%, transparent 74%)`;
  const coloredSweep = `linear-gradient(${vec.angleDeg}deg, rgba(${topLightRgb}, ${m.coloredSheenAlpha}) 0%, rgba(${topLightRgb}, ${coloredSheenMid}) 45%, rgba(0, 0, 0, ${
    isDark ? 0.16 : 0.06
  }) 100%)`;

  const coloredBorderPct = Math.round(m.coloredBorderAlpha * 100);
  const coloredGlowPct = Math.round(Math.min(100, m.coloredGlowAlpha * 100 * Math.max(0.45, cStr)));
  const coloredTintSoftPct = Math.max(12, Math.round(m.coloredTintPct * 0.36));

  // Colored-glass floor caustic projection builder
  const buildColoredCaustic = (colorVar: string) => {
    const corePct = Math.min(92, Math.round(coloredGlowPct * 0.88));
    const widePct = Math.min(82, Math.round(coloredGlowPct * 0.56));
    return [
      `0 3px 10px -3px rgba(${shadowRgb}, ${Number((m.shadowAlpha * 0.42).toFixed(3))})`,
      `${Math.round(cDx * 0.65)}px ${Math.round(cDy * 0.72)}px ${Math.max(
        12,
        Math.round(cSpread * 0.58)
      )}px -6px color-mix(in srgb, ${colorVar} ${corePct}%, rgba(${topLightRgb}, 0.25))`,
      `${cDx}px ${cDy}px ${cSpread}px -4px color-mix(in srgb, ${colorVar} ${widePct}%, transparent)`,
    ].join(', ');
  };

  // Real SVG Optical Refraction backdrop-filter (Chromium / Android WebView) + graceful CSS fallback
  const blurCss = `blur(${m.blurPx}px) saturate(${m.saturate})`;
  const filterId = isDark ? 'bignal-glass-refract-dark' : 'bignal-glass-refract-light';
  const opticsCss =
    m.refractionPx >= 1
      ? `url(#${filterId}) blur(${m.blurPx}px) saturate(${m.saturate})`
      : blurCss;

  const speedScale = geom.orbSpeedScale;
  const dur1 = Math.round(24 / speedScale);
  const dur2 = Math.round(31 / speedScale);
  const dur3 = Math.round(37 / speedScale);
  const dur4 = Math.round(41 / speedScale);

  const canvasHex = isDark ? backdrop.baseColorDark : backdrop.baseColorLight;

  return `
    --bg-canvas: ${canvasHex};
    --glass-card-radius: ${geom.cardRadiusPx}px;
    --glass-light-angle: ${vec.angleDeg}deg;
    --glass-caustic-dx: ${cDx}px;
    --glass-caustic-dy: ${cDy}px;
    --glass-caustic-strength: ${cStr};
    --glass-caustic-spread: ${cSpread}px;
    --glass-backdrop-contrast: ${backdrop.ambientContrast};
    --glass-backdrop-pattern-opacity: ${backdrop.patternOpacity};

    --morph-blur: ${blurCss};
    --morph-optics: ${opticsCss};
    --morph-bg: linear-gradient(${vec.angleDeg}deg, rgba(${baseTopRgb}, ${m.surfaceTopAlpha}) 0%, rgba(${baseBotRgb}, ${m.surfaceBottomAlpha}) 100%);
    --morph-bg-elevated: linear-gradient(${vec.angleDeg}deg, rgba(${elevTopRgb}, ${elevTopAlpha}) 0%, rgba(${elevBotRgb}, ${elevBotAlpha}) 100%);
    --morph-bg-muted: rgba(255, 255, 255, ${mutedAlpha});
    --morph-bg-nested: linear-gradient(${vec.angleDeg}deg, rgba(255, 255, 255, ${m.nestedAlpha}) 0%, rgba(255, 255, 255, ${nestedBotAlpha}) 100%);
    --morph-sheen: ${domeLayer}, ${sweepLayer};
    --morph-border: rgba(255, 255, 255, ${m.borderAlpha});
    --morph-border-subtle: rgba(255, 255, 255, ${subtleBorderAlpha});
    --morph-highlight: ${physicalHighlight};
    --morph-highlight-accent: inset ${vec.bevelDx}px ${vec.bevelDy}px 1.2px rgba(${topLightRgb}, ${Math.min(
      1,
      Number((m.coloredSheenAlpha + 0.34).toFixed(3))
    )}), inset ${Number((vec.bevelDx * 2).toFixed(2))}px ${Number((vec.bevelDy * 2.2).toFixed(2))}px ${Math.max(
      4,
      Math.round(thick * 1.25)
    )}px -2px rgba(${topLightRgb}, ${Number((m.coloredSheenAlpha * 0.55).toFixed(3))}), inset ${Number(
      (-vec.bevelDx).toFixed(2)
    )}px ${Number((-vec.bevelDy).toFixed(2))}px 1.5px rgba(${shadowRgb}, ${isDark ? 0.38 : 0.14});
    --morph-shadow: ${contactShadow};
    --morph-shadow-elevated: ${elevatedShadow};

    /* Colored Glass + Directional Refracted Floor Caustics */
    --glass-colored-tint-pct: ${m.coloredTintPct}%;
    --glass-colored-soft-pct: ${coloredTintSoftPct}%;
    --glass-colored-sheen: ${coloredDome}, ${coloredSweep};
    --morph-bg-accent: color-mix(in srgb, var(--accent) ${m.coloredTintPct}%, transparent);
    --morph-bg-accent-soft: color-mix(in srgb, var(--accent) ${coloredTintSoftPct}%, transparent);
    --morph-border-accent: color-mix(in srgb, rgba(${topLightRgb}, 1) ${coloredBorderPct}%, var(--accent));
    --morph-glow-accent: color-mix(in srgb, var(--accent) ${coloredGlowPct}%, transparent);
    --morph-caustic-accent: ${buildColoredCaustic('var(--accent)')};

    --morph-bg-warn: color-mix(in srgb, #d97706 ${m.coloredTintPct}%, transparent);
    --morph-bg-warn-soft: color-mix(in srgb, #f59e0b ${coloredTintSoftPct}%, transparent);
    --morph-border-warn: color-mix(in srgb, rgba(${topLightRgb}, 1) ${coloredBorderPct}%, #f59e0b);
    --morph-glow-warn: color-mix(in srgb, #d97706 ${coloredGlowPct}%, transparent);
    --morph-caustic-warn: ${buildColoredCaustic('#f59e0b')};

    --morph-bg-danger: color-mix(in srgb, #e11d48 ${m.coloredTintPct}%, transparent);
    --morph-bg-danger-soft: color-mix(in srgb, #f43f5e ${coloredTintSoftPct}%, transparent);
    --morph-border-danger: color-mix(in srgb, rgba(${topLightRgb}, 1) ${coloredBorderPct}%, #f43f5e);
    --morph-glow-danger: color-mix(in srgb, #e11d48 ${coloredGlowPct}%, transparent);
    --morph-caustic-danger: ${buildColoredCaustic('#f43f5e')};

    --morph-bg-success: color-mix(in srgb, #059669 ${m.coloredTintPct}%, transparent);
    --morph-bg-success-soft: color-mix(in srgb, #10b981 ${coloredTintSoftPct}%, transparent);
    --morph-border-success: color-mix(in srgb, rgba(${topLightRgb}, 1) ${coloredBorderPct}%, #10b981);
    --morph-glow-success: color-mix(in srgb, #059669 ${coloredGlowPct}%, transparent);
    --morph-caustic-success: ${buildColoredCaustic('#10b981')};

    /* Hemisphere / Ambient Dither */
    --glass-top-light-rgb: ${topLightRgb};
    --glass-top-light-opacity: ${m.topLightOpacity};
    --glass-top-light-spread: ${m.topLightSpreadPct}%;
    --glass-bottom-light-opacity: ${m.bottomLightOpacity};
    --glass-ambient-orb-opacity: ${m.ambientOrbOpacity};
    --glass-dither-opacity: ${backdrop.ditherOpacity};
    --glass-orb-dur-1: ${dur1}s;
    --glass-orb-dur-2: ${dur2}s;
    --glass-orb-dur-3: ${dur3}s;
    --glass-orb-dur-4: ${dur4}s;
  `;
}

export function buildGlassRuntimeStylesheet(config: GlassTokenConfig): string {
  const safe = sanitizeGlassTokenConfig(config);
  const lightTabBlur = Math.min(44, safe.light.blurPx + 4);
  const lightDeskBlur = Math.min(48, safe.light.blurPx + 8);
  const lightTabSat = Number((safe.light.saturate + 0.06).toFixed(2));
  const lightDeskSat = Number((safe.light.saturate + 0.12).toFixed(2));

  const darkTabBlur = Math.min(44, safe.dark.blurPx + 4);
  const darkDeskBlur = Math.min(48, safe.dark.blurPx + 8);
  const darkTabSat = Number((safe.dark.saturate + 0.06).toFixed(2));
  const darkDeskSat = Number((safe.dark.saturate + 0.12).toFixed(2));

  const lightTabOptics =
    safe.light.refractionPx >= 1
      ? `url(#bignal-glass-refract-light) blur(${lightTabBlur}px) saturate(${lightTabSat})`
      : `blur(${lightTabBlur}px) saturate(${lightTabSat})`;
  const lightDeskOptics =
    safe.light.refractionPx >= 1
      ? `url(#bignal-glass-refract-light) blur(${lightDeskBlur}px) saturate(${lightDeskSat})`
      : `blur(${lightDeskBlur}px) saturate(${lightDeskSat})`;
  const darkTabOptics =
    safe.dark.refractionPx >= 1
      ? `url(#bignal-glass-refract-dark) blur(${darkTabBlur}px) saturate(${darkTabSat})`
      : `blur(${darkTabBlur}px) saturate(${darkTabSat})`;
  const darkDeskOptics =
    safe.dark.refractionPx >= 1
      ? `url(#bignal-glass-refract-dark) blur(${darkDeskBlur}px) saturate(${darkDeskSat})`
      : `blur(${darkDeskBlur}px) saturate(${darkDeskSat})`;

  return `
:root {${buildModeDeclarations(safe.light, safe.geometry, safe.lights, safe.backdrop, false)}}
html.dark {${buildModeDeclarations(safe.dark, safe.geometry, safe.lights, safe.backdrop, true)}}
@media (min-width: 768px) {
  :root { --morph-blur: blur(${lightTabBlur}px) saturate(${lightTabSat}); --morph-optics: ${lightTabOptics}; }
  html.dark { --morph-blur: blur(${darkTabBlur}px) saturate(${darkTabSat}); --morph-optics: ${darkTabOptics}; }
}
@media (min-width: 1280px) {
  :root { --morph-blur: blur(${lightDeskBlur}px) saturate(${lightDeskSat}); --morph-optics: ${lightDeskOptics}; }
  html.dark { --morph-blur: blur(${darkDeskBlur}px) saturate(${darkDeskSat}); --morph-optics: ${darkDeskOptics}; }
}
`;
}

// ============================================================================
// Live Reactive Token Store (keeps AmbientBackdrop & Glass Lab in 60fps sync)
// ============================================================================

const RUNTIME_STYLE_ID = 'bignal-glass-tokens-runtime';
let activeGlassTokens: GlassTokenConfig = sanitizeGlassTokenConfig(DEFAULT_GLASS_TOKENS);
const listeners = new Set<(cfg: GlassTokenConfig) => void>();

export function getActiveGlassTokens(): GlassTokenConfig {
  return activeGlassTokens;
}

export function subscribeGlassTokens(listener: (cfg: GlassTokenConfig) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function applyGlassTokensToDocument(config: GlassTokenConfig = DEFAULT_GLASS_TOKENS): void {
  const safe = sanitizeGlassTokenConfig(config);
  activeGlassTokens = safe;
  listeners.forEach((fn) => fn(safe));

  if (typeof document === 'undefined') return;
  let styleEl = document.getElementById(RUNTIME_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = RUNTIME_STYLE_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = buildGlassRuntimeStylesheet(safe);

  // Sync SVG optical refraction filter as soon as body is ready
  if (document.body) {
    syncGlassOpticsSvg(safe);
  } else {
    document.addEventListener('DOMContentLoaded', () => syncGlassOpticsSvg(activeGlassTokens), { once: true });
  }
}

// ============================================================================
// Curated Bold Optical Presets
// ============================================================================

export const GLASS_PRESETS: GlassPreset[] = [
  {
    id: 'sculpted-liquid',
    labelKo: '조각 리퀴드 크리스탈 (기본)',
    labelEn: 'Sculpted Liquid Crystal',
    descriptionKo: '두꺼운 광학 베벨 굴절 + 상단 키라이트 + 방향성 바닥 코우스틱 투영의 균형형',
    config: DEFAULT_GLASS_TOKENS,
  },
  {
    id: 'ultra-prism',
    labelKo: '초투명 프리즘 렌즈 (과감)',
    labelEn: 'Ultra Crystal Prism',
    descriptionKo: '거의 투명한 크리스탈에 강한 배경 굴절(36px)·RGB 분산·바닥 빛 투영을 극대화한 실험 룩',
    config: sanitizeGlassTokenConfig({
      ...DEFAULT_GLASS_TOKENS,
      presetName: 'Ultra Crystal Prism',
      geometry: { cardRadiusPx: 24, lightAngleDeg: 152, orbSpeedScale: 1.1 },
      backdrop: {
        ...DEFAULT_GLASS_TOKENS.backdrop,
        style: 'prism-waves',
        patternOpacity: 0.42,
        ambientContrast: 1.32,
      },
      lights: [
        {
          id: 'light-overhead-key',
          name: '고강도 오버헤드 스팟',
          enabled: true,
          kind: 'overhead',
          color: '#f0f9ff',
          x: 36,
          y: -8,
          size: 80,
          intensity: 1.25,
          motion: 'breathe',
        },
        {
          id: 'light-accent-aura',
          name: '프리즘 시안 스팟',
          enabled: true,
          kind: 'spot',
          color: '#38bdf8',
          x: 16,
          y: 28,
          size: 70,
          intensity: 1.15,
          motion: 'drift',
        },
        {
          id: 'light-cool-fill',
          name: '로즈 크로마 필',
          enabled: true,
          kind: 'ambient',
          color: '#f43f5e',
          x: 86,
          y: 44,
          size: 64,
          intensity: 0.92,
          motion: 'drift',
        },
        {
          id: 'light-bottom-rim',
          name: '하단 앰비언트 반사',
          enabled: true,
          kind: 'rim',
          color: 'accent',
          x: 56,
          y: 108,
          size: 76,
          intensity: 0.9,
          motion: 'breathe',
        },
      ],
      light: {
        ...DEFAULT_GLASS_TOKENS.light,
        ...sampleMaterial2D(0.1, 0.08, false),
        ...sampleColorCaustic2D(0.28, 0.08, false),
        padCoords: { materialX: 0.1, materialY: 0.08, colorX: 0.28, colorY: 0.08 },
      },
      dark: {
        ...DEFAULT_GLASS_TOKENS.dark,
        ...sampleMaterial2D(0.1, 0.08, true),
        ...sampleColorCaustic2D(0.28, 0.08, true),
        padCoords: { materialX: 0.1, materialY: 0.08, colorX: 0.28, colorY: 0.08 },
      },
    }),
  },
  {
    id: 'stained-gallery',
    labelKo: '스테인드 컬러드 글래스',
    labelEn: 'Stained Gallery Glass',
    descriptionKo: '진한 유색 유리와 바닥으로 쏟아지는 컬러드 코우스틱 빛 투영이 돋보이는 갤러리 룩',
    config: sanitizeGlassTokenConfig({
      ...DEFAULT_GLASS_TOKENS,
      presetName: 'Stained Gallery Glass',
      geometry: { cardRadiusPx: 22, lightAngleDeg: 148, orbSpeedScale: 1.15 },
      backdrop: {
        ...DEFAULT_GLASS_TOKENS.backdrop,
        style: 'mesh',
        patternOpacity: 0.34,
        ambientContrast: 1.28,
      },
      lights: [
        {
          id: 'light-overhead-key',
          name: '따뜻한 갤러리 탑라이트',
          enabled: true,
          kind: 'overhead',
          color: '#fef3c7',
          x: 30,
          y: -6,
          size: 82,
          intensity: 1.15,
          motion: 'breathe',
        },
        {
          id: 'light-accent-aura',
          name: '액센트 메인 오브',
          enabled: true,
          kind: 'ambient',
          color: 'accent',
          x: 20,
          y: 34,
          size: 72,
          intensity: 1.18,
          motion: 'drift',
        },
        {
          id: 'light-cool-fill',
          name: '바이올렛 백라이트',
          enabled: true,
          kind: 'ambient',
          color: '#818cf8',
          x: 84,
          y: 52,
          size: 66,
          intensity: 0.95,
          motion: 'drift',
        },
        {
          id: 'light-bottom-rim',
          name: '하단 반사광',
          enabled: true,
          kind: 'rim',
          color: 'accent',
          x: 50,
          y: 108,
          size: 78,
          intensity: 0.88,
          motion: 'breathe',
        },
      ],
      light: {
        ...DEFAULT_GLASS_TOKENS.light,
        ...sampleMaterial2D(0.45, 0.14, false),
        ...sampleColorCaustic2D(0.86, 0.1, false),
        padCoords: { materialX: 0.45, materialY: 0.14, colorX: 0.86, colorY: 0.1 },
      },
      dark: {
        ...DEFAULT_GLASS_TOKENS.dark,
        ...sampleMaterial2D(0.45, 0.14, true),
        ...sampleColorCaustic2D(0.86, 0.1, true),
        padCoords: { materialX: 0.45, materialY: 0.14, colorX: 0.86, colorY: 0.1 },
      },
    }),
  },
  {
    id: 'architectural-frost',
    labelKo: '건축용 매트 프로스트',
    labelEn: 'Architectural Matte Frost',
    descriptionKo: '긴 건강 기록 열람에 눈이 편한 고밀도 반투명 프로스트 유리와 절제된 조명',
    config: sanitizeGlassTokenConfig({
      ...DEFAULT_GLASS_TOKENS,
      presetName: 'Architectural Matte Frost',
      geometry: { cardRadiusPx: 16, lightAngleDeg: 170, orbSpeedScale: 0.65 },
      backdrop: {
        ...DEFAULT_GLASS_TOKENS.backdrop,
        style: 'studio',
        patternOpacity: 0.1,
        ambientContrast: 0.85,
      },
      light: {
        ...DEFAULT_GLASS_TOKENS.light,
        ...sampleMaterial2D(0.86, 0.84, false),
        ...sampleColorCaustic2D(0.7, 0.82, false),
        padCoords: { materialX: 0.86, materialY: 0.84, colorX: 0.7, colorY: 0.82 },
      },
      dark: {
        ...DEFAULT_GLASS_TOKENS.dark,
        ...sampleMaterial2D(0.86, 0.84, true),
        ...sampleColorCaustic2D(0.7, 0.82, true),
        padCoords: { materialX: 0.86, materialY: 0.84, colorX: 0.7, colorY: 0.82 },
      },
    }),
  },
];
