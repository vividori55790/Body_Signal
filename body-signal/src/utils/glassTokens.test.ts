import { describe, expect, it } from 'vitest';
import {
  buildGlassRuntimeStylesheet,
  DEFAULT_GLASS_TOKENS,
  GLASS_PRESETS,
  sanitizeGlassTokenConfig,
} from './glassTokens';

describe('glassTokens single-source engine', () => {
  it('sanitizes and clamps out-of-range or malformed values cleanly', () => {
    const safe = sanitizeGlassTokenConfig({
      version: 1,
      geometry: { cardRadiusPx: 999, lightAngleDeg: -50, orbSpeedScale: Number.NaN },
      light: { blurPx: 200, coloredTintPct: 5, topLightOpacity: 4 },
      dark: { blurPx: -10, bottomLightOpacity: -2 },
    });

    expect(safe.geometry.cardRadiusPx).toBe(28);
    expect(safe.geometry.lightAngleDeg).toBe(120);
    expect(safe.geometry.orbSpeedScale).toBe(DEFAULT_GLASS_TOKENS.geometry.orbSpeedScale);
    expect(safe.light.blurPx).toBe(36);
    expect(safe.light.coloredTintPct).toBe(22);
    expect(safe.light.topLightOpacity).toBe(1);
    expect(safe.dark.blurPx).toBe(4);
    expect(safe.dark.bottomLightOpacity).toBe(0);
  });

  it('emits Light, Dark, Colored Glass, Dual-Hemisphere Light, and HiDPI media CSS', () => {
    const css = buildGlassRuntimeStylesheet(DEFAULT_GLASS_TOKENS);
    expect(css).toContain(':root {');
    expect(css).toContain('html.dark {');
    expect(css).toContain('--morph-bg-accent:');
    expect(css).toContain('--morph-bg-warn:');
    expect(css).toContain('--morph-bg-danger:');
    expect(css).toContain('--morph-bg-success:');
    expect(css).toContain('--glass-top-light-opacity:');
    expect(css).toContain('--glass-bottom-light-opacity:');
    expect(css).toContain('@media (min-width: 768px)');
    expect(css).toContain('@media (min-width: 1280px)');
    expect(css).toContain('blur(24px) saturate(1.54)');
  });

  it('provides 4 valid curated presets', () => {
    expect(GLASS_PRESETS.length).toBeGreaterThanOrEqual(4);
    for (const preset of GLASS_PRESETS) {
      const sanitized = sanitizeGlassTokenConfig(preset.config);
      expect(sanitized.version).toBe(1);
      expect(sanitized.light.blurPx).toBeGreaterThanOrEqual(4);
      expect(sanitized.dark.blurPx).toBeGreaterThanOrEqual(4);
    }
  });
});
