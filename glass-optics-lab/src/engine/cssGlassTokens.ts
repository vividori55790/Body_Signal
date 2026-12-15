/**
 * Lightweight Pure-CSS Glassmorphism & 3-Tier Z-Elevation Token Model.
 * Generates the exact `/* @glass-tokens:start *\/ ... /* @glass-tokens:end *\/` block
 * used as Single Source of Truth in `body-signal/src/index.css`.
 */

export interface GlassModeCssConfig {
  // 1. Blur & Saturation
  blurPx: number;
  saturate: number;
  // 2. Surface Opacity
  cardTopAlpha: number;
  cardBottomAlpha: number;
  elevatedBoost: number;
  // 3. 3D Slab Rim Thickness (top catchlight + bottom edge depth; zero overhead glare)
  borderAlpha: number;
  topRimAlpha: number;
  bottomEdgeAlpha: number;
  // 4. Elevation Shadow Depth (0.4..1.8 multiplier)
  shadowDepth: number;
  // 5. Ambient Orb Opacity
  orbOpacity: number;
}

export interface CssGlassTokenSet {
  light: GlassModeCssConfig;
  dark: GlassModeCssConfig;
}

export const DEFAULT_CSS_GLASS_TOKENS: CssGlassTokenSet = {
  light: {
    blurPx: 16,
    saturate: 1.38,
    cardTopAlpha: 0.64,
    cardBottomAlpha: 0.5,
    elevatedBoost: 0.14,
    borderAlpha: 0.78,
    topRimAlpha: 0.88,
    bottomEdgeAlpha: 0.08,
    shadowDepth: 1.0,
    orbOpacity: 0.72,
  },
  dark: {
    blurPx: 16,
    saturate: 1.38,
    cardTopAlpha: 0.66,
    cardBottomAlpha: 0.56,
    elevatedBoost: 0.12,
    borderAlpha: 0.16,
    topRimAlpha: 0.2,
    bottomEdgeAlpha: 0.52,
    shadowDepth: 1.0,
    orbOpacity: 0.72,
  },
};

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Number(Math.min(max, Math.max(min, v)).toFixed(2));
}

export function sanitizeModeConfig(m: Partial<GlassModeCssConfig>, fb: GlassModeCssConfig): GlassModeCssConfig {
  return {
    blurPx: Math.round(clamp(m.blurPx ?? fb.blurPx, 0, 32)),
    saturate: clamp(m.saturate ?? fb.saturate, 1.0, 2.0),
    cardTopAlpha: clamp(m.cardTopAlpha ?? fb.cardTopAlpha, 0.35, 0.92),
    cardBottomAlpha: clamp(m.cardBottomAlpha ?? fb.cardBottomAlpha, 0.3, 0.88),
    elevatedBoost: clamp(m.elevatedBoost ?? fb.elevatedBoost, 0.04, 0.25),
    borderAlpha: clamp(m.borderAlpha ?? fb.borderAlpha, 0.08, 0.96),
    topRimAlpha: clamp(m.topRimAlpha ?? fb.topRimAlpha, 0.05, 0.98),
    bottomEdgeAlpha: clamp(m.bottomEdgeAlpha ?? fb.bottomEdgeAlpha, 0.02, 0.8),
    shadowDepth: clamp(m.shadowDepth ?? fb.shadowDepth, 0.4, 1.8),
    orbOpacity: clamp(m.orbOpacity ?? fb.orbOpacity, 0.15, 1.0),
  };
}

function buildModeCss(m: GlassModeCssConfig, isDark: boolean): string {
  const s = m.shadowDepth;
  const elevTop = clamp(m.cardTopAlpha + m.elevatedBoost, 0.4, 0.96);
  const elevBot = clamp(m.cardBottomAlpha + m.elevatedBoost, 0.35, 0.94);

  if (!isDark) {
    const sh1 = clamp(0.08 * s, 0.02, 0.25);
    const sh2 = clamp(0.16 * s, 0.04, 0.4);
    const sh3 = clamp(0.12 * s, 0.03, 0.32);
    const esh1 = clamp(0.12 * s, 0.04, 0.32);
    const esh2 = clamp(0.22 * s, 0.06, 0.48);
    const esh3 = clamp(0.14 * s, 0.04, 0.36);
    const elevTopRim = clamp(m.topRimAlpha + 0.06, 0.1, 1.0);
    const elevBotRim = clamp(m.bottomEdgeAlpha + 0.02, 0.04, 0.35);

    return `  :root {
    /* Pure-CSS Single-Source Glassmorphism & 3-Tier Z-Elevation Tokens (Light) */
    --glass-blur-px: ${m.blurPx}px;
    --glass-saturate: ${m.saturate};
    --glass-orb-opacity: ${m.orbOpacity};

    --morph-blur: blur(var(--glass-blur-px)) saturate(var(--glass-saturate));
    --morph-bg: linear-gradient(180deg, rgba(255, 255, 255, ${m.cardTopAlpha}) 0%, rgba(246, 250, 255, ${m.cardBottomAlpha}) 100%);
    --morph-bg-elevated: linear-gradient(180deg, rgba(255, 255, 255, ${elevTop}) 0%, rgba(248, 251, 255, ${elevBot}) 100%);
    --morph-bg-muted: rgba(241, 246, 252, 0.52);
    --morph-bg-nested: linear-gradient(180deg, rgba(255, 255, 255, 0.52) 0%, rgba(244, 248, 253, 0.38) 100%);
    --morph-bg-accent: color-mix(in srgb, var(--accent) 84%, transparent);
    --morph-bg-warn: rgba(217, 119, 6, 0.86);
    --morph-bg-danger: rgba(225, 29, 72, 0.86);
    --morph-sheen: linear-gradient(180deg, rgba(255, 255, 255, 0.18) 0%, rgba(255, 255, 255, 0) 48%, rgba(15, 23, 42, 0.04) 100%);
    --morph-border: rgba(255, 255, 255, ${m.borderAlpha});
    --morph-border-subtle: rgba(148, 163, 184, 0.28);
    /* 3D Slab Rim Thickness: crisp top catchlight + subtle opposite bottom edge depth (zero overhead glare) */
    --morph-highlight: inset 0 1px 0 rgba(255, 255, 255, ${m.topRimAlpha}), inset 0 -1.5px 0 rgba(15, 23, 42, ${m.bottomEdgeAlpha});
    --morph-highlight-elevated: inset 0 1.5px 0 rgba(255, 255, 255, ${elevTopRim}), inset 0 -2px 0 rgba(15, 23, 42, ${elevBotRim});
    --morph-highlight-accent: inset 0 1px 0 rgba(255, 255, 255, 0.44), inset 0 -1.5px 0 rgba(15, 23, 42, 0.14);
    /* Layer 0 Recessed Depth (inputs / segmented wells) */
    --morph-recessed: inset 0 2px 4px rgba(15, 23, 42, 0.09), inset 0 -1px 0 rgba(255, 255, 255, 0.72);
    /* Layer 1 & Layer 2 Contact + Ambient Elevation Shadows */
    --morph-shadow: 0 1px 2px rgba(15, 23, 42, ${sh1}), 0 8px 22px -8px rgba(15, 23, 42, ${sh2}), 0 18px 34px -18px rgba(15, 23, 42, ${sh3});
    --morph-shadow-elevated: 0 3px 8px -1px rgba(15, 23, 42, ${esh1}), 0 16px 34px -10px rgba(15, 23, 42, ${esh2}), 0 28px 48px -20px rgba(15, 23, 42, ${esh3});
  }`;
  }

  const sh1 = clamp(0.52 * s, 0.15, 0.85);
  const sh2 = clamp(0.78 * s, 0.25, 0.94);
  const sh3 = clamp(0.62 * s, 0.2, 0.88);
  const esh1 = clamp(0.64 * s, 0.2, 0.92);
  const esh2 = clamp(0.88 * s, 0.35, 0.96);
  const esh3 = clamp(0.72 * s, 0.25, 0.92);
  const elevTopRim = clamp(m.topRimAlpha + 0.06, 0.1, 0.55);
  const elevBotRim = clamp(m.bottomEdgeAlpha + 0.12, 0.15, 0.9);

  return `  html.dark {
    /* Pure-CSS Single-Source Glassmorphism & 3-Tier Z-Elevation Tokens (Dark) */
    --glass-blur-px: ${m.blurPx}px;
    --glass-saturate: ${m.saturate};
    --glass-orb-opacity: ${m.orbOpacity};

    --morph-blur: blur(var(--glass-blur-px)) saturate(var(--glass-saturate));
    --morph-bg: linear-gradient(180deg, rgba(22, 33, 54, ${m.cardTopAlpha}) 0%, rgba(12, 20, 36, ${m.cardBottomAlpha}) 100%);
    --morph-bg-elevated: linear-gradient(180deg, rgba(30, 44, 70, ${elevTop}) 0%, rgba(16, 26, 46, ${elevBot}) 100%);
    --morph-bg-muted: rgba(8, 14, 27, 0.56);
    --morph-bg-nested: linear-gradient(180deg, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.03) 100%);
    --morph-bg-accent: color-mix(in srgb, var(--accent) 82%, transparent);
    --morph-bg-warn: rgba(217, 119, 6, 0.82);
    --morph-bg-danger: rgba(225, 29, 72, 0.82);
    --morph-sheen: linear-gradient(180deg, rgba(255, 255, 255, 0.14) 0%, rgba(255, 255, 255, 0) 48%, rgba(0, 0, 0, 0.14) 100%);
    --morph-border: rgba(255, 255, 255, ${m.borderAlpha});
    --morph-border-subtle: rgba(148, 163, 184, 0.16);
    /* 3D Slab Rim Thickness: restrained top edge + solid bottom underside shadow */
    --morph-highlight: inset 0 1px 0 rgba(255, 255, 255, ${m.topRimAlpha}), inset 0 -1.5px 0 rgba(2, 6, 23, ${m.bottomEdgeAlpha});
    --morph-highlight-elevated: inset 0 1.5px 0 rgba(255, 255, 255, ${elevTopRim}), inset 0 -2px 0 rgba(2, 6, 23, ${elevBotRim});
    --morph-highlight-accent: inset 0 1px 0 rgba(255, 255, 255, 0.34), inset 0 -1.5px 0 rgba(2, 6, 23, 0.36);
    /* Layer 0 Recessed Depth */
    --morph-recessed: inset 0 2px 5px rgba(2, 6, 23, 0.58), inset 0 -1px 0 rgba(255, 255, 255, 0.08);
    /* Layer 1 & Layer 2 Contact + Ambient Elevation Shadows */
    --morph-shadow: 0 2px 6px rgba(2, 6, 23, ${sh1}), 0 12px 28px -8px rgba(2, 6, 23, ${sh2}), 0 22px 42px -18px rgba(2, 6, 23, ${sh3});
    --morph-shadow-elevated: 0 6px 16px -2px rgba(2, 6, 23, ${esh1}), 0 20px 40px -10px rgba(2, 6, 23, ${esh2}), 0 32px 56px -20px rgba(2, 6, 23, ${esh3});
  }`;
}

export function buildBignalCssTokenBlock(tokens: CssGlassTokenSet): string {
  const light = sanitizeModeConfig(tokens.light, DEFAULT_CSS_GLASS_TOKENS.light);
  const dark = sanitizeModeConfig(tokens.dark, DEFAULT_CSS_GLASS_TOKENS.dark);
  return `  /* @glass-tokens:start */\n${buildModeCss(light, false)}\n\n${buildModeCss(dark, true)}\n  /* @glass-tokens:end */`;
}

/** Estimate worst-case WCAG 2.1 contrast ratio for muted subtitle text over the card surface. */
export function estimateMutedTextContrast(mode: 'light' | 'dark', m: GlassModeCssConfig): number {
  const alpha = (m.cardTopAlpha + m.cardBottomAlpha) / 2;
  // Worst-case tinted canvas behind the card (emerald/cyan ambient orb)
  const canvasRgb = mode === 'light' ? [180, 224, 224] : [18, 66, 68];
  const cardRgb = mode === 'light' ? [250, 253, 255] : [17, 26, 45];
  const textRgb = mode === 'light' ? [59, 76, 99] : [184, 199, 220];

  const comp = cardRgb.map((c, i) => Math.round(c * alpha + canvasRgb[i] * (1 - alpha)));
  const relLum = (rgb: number[]) => {
    const lin = rgb.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  };
  const l1 = relLum(textRgb);
  const l2 = relLum(comp);
  return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
}
