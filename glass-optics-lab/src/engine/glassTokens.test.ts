import { describe, expect, it } from 'vitest';
import {
  buildGlassRuntimeStylesheet,
  DEFAULT_GLASS_TOKENS,
  generateBevelLensMapDataUrl,
  GLASS_PRESETS,
  resolvePrimaryLightVector,
  sampleColorCaustic2D,
  sampleMaterial2D,
  sanitizeGlassTokenConfig,
} from './glassTokens';

describe('glassTokens v2 physical optics, 2D XY palette & custom light engine', () => {
  it('sanitizes out-of-range v2 optical parameters, lights[], and backdrop safely', () => {
    const dirty = sanitizeGlassTokenConfig({
      version: 2,
      geometry: { cardRadiusPx: 999, lightAngleDeg: -50, orbSpeedScale: 0 },
      backdrop: {
        style: 'invalid-style' as never,
        baseColorLight: 'not-hex',
        baseColorDark: '#040812',
        patternOpacity: 9,
        ambientContrast: 99,
        ditherOpacity: 1,
      },
      lights: [
        {
          id: 'bad id!!',
          name: 'Test Light',
          enabled: true,
          kind: 'spot',
          color: '#38bdf8',
          x: 500,
          y: -100,
          size: 200,
          intensity: 10,
          motion: 'drift',
        },
      ],
      light: { blurPx: -5, refractionPx: 999, dispersion: 5, causticStrength: 8 },
      dark: { blurPx: 999, saturate: -1, thicknessPx: 99 },
    });

    expect(dirty.version).toBe(2);
    expect(dirty.geometry.cardRadiusPx).toBe(34);
    expect(dirty.geometry.orbSpeedScale).toBe(0.15);
    expect(dirty.backdrop.style).toBe(DEFAULT_GLASS_TOKENS.backdrop.style);
    expect(dirty.backdrop.patternOpacity).toBe(0.75);
    expect(dirty.backdrop.ambientContrast).toBe(1.9);
    expect(dirty.lights).toHaveLength(1);
    expect(dirty.lights[0].x).toBe(110);
    expect(dirty.lights[0].y).toBe(-20);
    expect(dirty.lights[0].intensity).toBe(1.6);
    expect(dirty.light.blurPx).toBe(0);
    expect(dirty.light.refractionPx).toBe(48);
    expect(dirty.light.dispersion).toBe(1);
    expect(dirty.light.causticStrength).toBe(1.5);
    expect(dirty.dark.blurPx).toBe(40);
    expect(dirty.dark.saturate).toBe(0.8);
    expect(dirty.dark.thicknessPx).toBe(16);
  });

  it('interpolates 2D XY Material & Color-Caustic palettes smoothly across all 4 corners', () => {
    const clearPrism = sampleMaterial2D(0, 0, true);
    const denseFrost = sampleMaterial2D(1, 1, true);
    const mid = sampleMaterial2D(0.5, 0.5, true);

    expect(clearPrism.refractionPx).toBeGreaterThan(denseFrost.refractionPx);
    expect(clearPrism.blurPx).toBeLessThan(denseFrost.blurPx);
    expect(mid.blurPx).toBeGreaterThan(clearPrism.blurPx);
    expect(mid.blurPx).toBeLessThan(denseFrost.blurPx);

    const strongStained = sampleColorCaustic2D(1, 0, false);
    const softWhisper = sampleColorCaustic2D(0, 1, false);
    expect(strongStained.coloredTintPct).toBeGreaterThan(softWhisper.coloredTintPct);
    expect(strongStained.causticStrength).toBeGreaterThan(softWhisper.causticStrength);
  });

  it('computes opposite-vector floor caustic projection from primary enabled light', () => {
    const topLeftLight = resolvePrimaryLightVector(
      [
        {
          id: 'l1',
          name: 'Top Left',
          enabled: true,
          kind: 'overhead',
          color: '#ffffff',
          x: 10,
          y: 0,
          size: 70,
          intensity: 1,
          motion: 'static',
        },
      ],
      160,
      true
    );
    // Light from top-left projects caustics down-right (+dx, +dy)
    expect(topLeftLight.causticDx).toBeGreaterThan(0);
    expect(topLeftLight.causticDy).toBeGreaterThan(0);

    const bottomRightLight = resolvePrimaryLightVector(
      [
        {
          id: 'l2',
          name: 'Bottom Right',
          enabled: true,
          kind: 'spot',
          color: '#38bdf8',
          x: 92,
          y: 96,
          size: 70,
          intensity: 1,
          motion: 'static',
        },
      ],
      160,
      true
    );
    expect(bottomRightLight.causticDx).toBeLessThan(0);
    expect(bottomRightLight.causticDy).toBeLessThan(0);
  });

  it('emits runtime CSS with SVG optical refraction, floor caustics, and HiDPI scaling', () => {
    const css = buildGlassRuntimeStylesheet(DEFAULT_GLASS_TOKENS);
    expect(css).toContain(':root {');
    expect(css).toContain('html.dark {');
    expect(css).toContain('--morph-optics: url(#bignal-glass-refract-light)');
    expect(css).toContain('--morph-optics: url(#bignal-glass-refract-dark)');
    expect(css).toContain('--morph-caustic-accent:');
    expect(css).toContain('--morph-caustic-warn:');
    expect(css).toContain('--morph-caustic-danger:');
    expect(css).toContain('@media (min-width: 768px)');
    expect(css).toContain('@media (min-width: 1280px)');
    expect(generateBevelLensMapDataUrl(24)).toMatch(/^data:image\/(png|svg\+xml)/);
    expect(GLASS_PRESETS.length).toBeGreaterThanOrEqual(4);
  });
});
