import type { VisualQualityPreference } from '../types/health';

export type ResolvedVisualQuality = 'high' | 'balanced' | 'low';

export interface DeviceCapabilitySignals {
  prefersReducedMotion?: boolean;
  prefersReducedTransparency?: boolean;
  saveData?: boolean;
  deviceMemoryGb?: number;
  hardwareConcurrency?: number;
  viewportWidth?: number;
  devicePixelRatio?: number;
  isTouchCoarse?: boolean;
}

export interface VisualQualityProfile {
  tier: ResolvedVisualQuality;
  /** Real backdrop-filter on every scrolling card & button (vs chrome-only). */
  fullCardBackdropBlur: boolean;
  /** Real backdrop-filter on sticky header/nav/modal chrome layers. */
  chromeBackdropBlur: boolean;
  /** Slow GPU-composited ambient orb drift animation. */
  ambientMotion: boolean;
  /** Anti-banding optical dither overlay for large/HiDPI monitors. */
  opticalDither: boolean;
  /** Maximum active ambient orb count. */
  maxAmbientOrbs: 2 | 3 | 4;
}

/**
 * Single Source of Truth for visual/GPU budgets across tiers.
 * Future features (e.g., chart transition density, thumbnail concurrency, v4 shaders)
 * can read this profile cleanly without duplicating device heuristics.
 */
export const VISUAL_QUALITY_PROFILES: Record<ResolvedVisualQuality, VisualQualityProfile> = {
  high: {
    tier: 'high',
    fullCardBackdropBlur: true,
    chromeBackdropBlur: true,
    ambientMotion: true,
    opticalDither: true,
    maxAmbientOrbs: 4,
  },
  balanced: {
    tier: 'balanced',
    fullCardBackdropBlur: false,
    chromeBackdropBlur: true,
    ambientMotion: true,
    opticalDither: false,
    maxAmbientOrbs: 3,
  },
  low: {
    tier: 'low',
    fullCardBackdropBlur: false,
    chromeBackdropBlur: false,
    ambientMotion: false,
    opticalDither: false,
    maxAmbientOrbs: 2,
  },
};

export function collectDeviceCapabilitySignals(): DeviceCapabilitySignals {
  if (typeof window === 'undefined') {
    return { viewportWidth: 1280, hardwareConcurrency: 8 };
  }
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  return {
    prefersReducedMotion: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false,
    prefersReducedTransparency:
      window.matchMedia?.('(prefers-reduced-transparency: reduce)').matches ?? false,
    saveData: nav.connection?.saveData ?? false,
    deviceMemoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined,
    hardwareConcurrency:
      typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : undefined,
    viewportWidth: window.innerWidth,
    devicePixelRatio: window.devicePixelRatio || 1,
    isTouchCoarse: window.matchMedia?.('(pointer: coarse)').matches ?? false,
  };
}

/**
 * Pure, deterministic device-tier resolver:
 * - Honors explicit user overrides ('high' | 'balanced' | 'low')
 * - In 'auto' mode, classifies budget phones / reduced-motion / Save-Data as 'low',
 *   flagship phones (>=8GB & >=8 cores) and non-coarse tablets/laptops as 'high',
 *   and mid-range mobile WebViews as 'balanced' (90% fewer GPU blur passes, <5% visual delta).
 */
export function resolveVisualQuality(
  preference: VisualQualityPreference | undefined,
  signals: DeviceCapabilitySignals = collectDeviceCapabilitySignals()
): ResolvedVisualQuality {
  if (preference === 'high' || preference === 'balanced' || preference === 'low') {
    return preference;
  }

  // Accessibility & explicit battery/data saving flags always step down to 'low'
  if (signals.prefersReducedMotion || signals.prefersReducedTransparency || signals.saveData) {
    return 'low';
  }

  const mem = signals.deviceMemoryGb;
  const cores = signals.hardwareConcurrency;
  const width = signals.viewportWidth ?? 390;
  const isTouchMobile = Boolean(signals.isTouchCoarse) || width < 768;

  // Low-end / legacy mobile hardware (<=3GB RAM or <=4 logical cores)
  if ((mem !== undefined && mem <= 3) || (cores !== undefined && cores <= 4)) {
    return 'low';
  }

  // Desktop / laptop / capable tablet (>=768px non-coarse, or high-spec tablet)
  if (!isTouchMobile) {
    if ((mem === undefined || mem >= 6) && (cores === undefined || cores >= 6)) {
      return 'high';
    }
    return 'balanced';
  }

  // Flagship mobile devices (>=8GB RAM and >=8 cores) can sustain full glassmorphism
  if (mem !== undefined && mem >= 8 && cores !== undefined && cores >= 8) {
    return 'high';
  }

  // Default mobile tier: TBDR-friendly balanced glassmorphism
  return 'balanced';
}

export function getVisualQualityProfile(tier: ResolvedVisualQuality): VisualQualityProfile {
  return VISUAL_QUALITY_PROFILES[tier];
}
