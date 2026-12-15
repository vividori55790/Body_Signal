import { describe, expect, it } from 'vitest';
import {
  getVisualQualityProfile,
  resolveVisualQuality,
  VISUAL_QUALITY_PROFILES,
} from './visualQuality';
import { UserSettingsSchema } from '../types/health';

describe('Adaptive Visual Quality Engine (visualQuality.ts)', () => {
  it('defaults UserSettingsSchema.visualQuality to auto and parses all valid tiers', () => {
    expect(UserSettingsSchema.parse({}).visualQuality).toBe('auto');
    expect(UserSettingsSchema.parse({ visualQuality: 'balanced' }).visualQuality).toBe('balanced');
    expect(UserSettingsSchema.parse({ visualQuality: 'low' }).visualQuality).toBe('low');
    expect(UserSettingsSchema.parse({ visualQuality: 'invalid-val' }).visualQuality).toBe('auto');
  });

  it('honors explicit manual overrides regardless of hardware signals', () => {
    const budgetPhone = {
      viewportWidth: 360,
      isTouchCoarse: true,
      deviceMemoryGb: 2,
      hardwareConcurrency: 4,
      prefersReducedMotion: true,
    };
    expect(resolveVisualQuality('high', budgetPhone)).toBe('high');
    expect(resolveVisualQuality('balanced', budgetPhone)).toBe('balanced');
    expect(resolveVisualQuality('low', { viewportWidth: 1920, deviceMemoryGb: 16, hardwareConcurrency: 16 })).toBe('low');
  });

  it('auto-selects low on reduced-motion, reduced-transparency, Save-Data, or <=3GB/<=4-core phones', () => {
    expect(resolveVisualQuality('auto', { viewportWidth: 1440, prefersReducedMotion: true })).toBe('low');
    expect(resolveVisualQuality('auto', { viewportWidth: 1440, prefersReducedTransparency: true })).toBe('low');
    expect(resolveVisualQuality('auto', { viewportWidth: 390, saveData: true, deviceMemoryGb: 8, hardwareConcurrency: 8 })).toBe('low');
    expect(resolveVisualQuality('auto', { viewportWidth: 390, isTouchCoarse: true, deviceMemoryGb: 3, hardwareConcurrency: 8 })).toBe('low');
    expect(resolveVisualQuality('auto', { viewportWidth: 390, isTouchCoarse: true, deviceMemoryGb: 4, hardwareConcurrency: 4 })).toBe('low');
  });

  it('auto-selects balanced on mid-range mobile devices and high on flagship phones & laptops', () => {
    // Mid-range 4-6GB Android phone -> balanced (TBDR 90% blur reduction)
    expect(
      resolveVisualQuality('auto', {
        viewportWidth: 390,
        isTouchCoarse: true,
        deviceMemoryGb: 4,
        hardwareConcurrency: 6,
      })
    ).toBe('balanced');

    // Flagship mobile (>=8GB & >=8 cores) -> high
    expect(
      resolveVisualQuality('auto', {
        viewportWidth: 412,
        isTouchCoarse: true,
        deviceMemoryGb: 8,
        hardwareConcurrency: 8,
      })
    ).toBe('high');

    // Laptop / Desktop HiDPI (>=768px non-coarse) -> high
    expect(
      resolveVisualQuality('auto', {
        viewportWidth: 1280,
        isTouchCoarse: false,
        deviceMemoryGb: 8,
        hardwareConcurrency: 8,
      })
    ).toBe('high');
  });

  it('exposes consistent extensible capability profiles per tier', () => {
    expect(getVisualQualityProfile('high')).toEqual(VISUAL_QUALITY_PROFILES.high);
    expect(VISUAL_QUALITY_PROFILES.high.fullCardBackdropBlur).toBe(true);
    expect(VISUAL_QUALITY_PROFILES.balanced.fullCardBackdropBlur).toBe(false);
    expect(VISUAL_QUALITY_PROFILES.balanced.chromeBackdropBlur).toBe(true);
    expect(VISUAL_QUALITY_PROFILES.low.chromeBackdropBlur).toBe(false);
    expect(VISUAL_QUALITY_PROFILES.low.ambientMotion).toBe(false);
  });
});
