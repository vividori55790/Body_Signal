import React, { useEffect, useState } from 'react';
import {
  getActiveGlassTokens,
  subscribeGlassTokens,
  type GlassLightSource,
  type GlassTokenConfig,
} from '../utils/glassTokens';

export interface AmbientBackdropProps {
  /** Use 'lock' for deep dark studio ambience on Splash/Lock screens, 'app' for adaptive light/dark pages. */
  variant?: 'app' | 'lock';
  /** Use 'contained' inside sandbox preview frames instead of fixed full-viewport positioning. */
  positioning?: 'fixed' | 'contained';
  /** Optional explicit token override (e.g., inside DEV Glass Lab preview stage). */
  tokensOverride?: GlassTokenConfig;
  /** DEV Lab helper: overlay crisp high-contrast refraction test pattern behind glass cards. */
  refractionTestOverlay?: 'none' | 'grid' | 'color-bars' | 'editorial';
}

function resolveLightColor(color: string): string {
  return color === 'accent' ? 'var(--accent)' : color;
}

function getMotionAnimation(light: GlassLightSource, index: number): string | undefined {
  if (light.motion === 'static') return 'none';
  if (light.motion === 'breathe') {
    const dur = index % 2 === 0 ? 'var(--glass-orb-dur-1, 24s)' : 'var(--glass-orb-dur-4, 41s)';
    return `ambientBreathe ${dur} ease-in-out infinite alternate`;
  }
  const slot = index % 3;
  if (slot === 0) return 'ambientDriftOne var(--glass-orb-dur-1, 24s) ease-in-out infinite alternate';
  if (slot === 1) return 'ambientDriftTwo var(--glass-orb-dur-2, 31s) ease-in-out infinite alternate';
  return 'ambientDriftThree var(--glass-orb-dur-3, 37s) ease-in-out infinite alternate';
}

function buildLightBackground(light: GlassLightSource): string {
  const c = resolveLightColor(light.color);
  if (light.kind === 'overhead') {
    return `radial-gradient(ellipse 78% 72% at 50% 42%, color-mix(in srgb, ${c} 76%, transparent) 0%, color-mix(in srgb, ${c} 34%, transparent) 34%, color-mix(in srgb, ${c} 10%, transparent) 58%, transparent 78%)`;
  }
  if (light.kind === 'spot') {
    return `radial-gradient(circle at 50% 50%, color-mix(in srgb, ${c} 84%, transparent) 0%, color-mix(in srgb, ${c} 42%, transparent) 26%, color-mix(in srgb, ${c} 12%, transparent) 52%, transparent 74%)`;
  }
  if (light.kind === 'rim') {
    return `radial-gradient(ellipse 84% 64% at 50% 62%, color-mix(in srgb, ${c} 64%, transparent) 0%, color-mix(in srgb, ${c} 28%, transparent) 38%, transparent 74%)`;
  }
  return `radial-gradient(circle at 48% 48%, color-mix(in srgb, ${c} 54%, transparent) 0%, color-mix(in srgb, ${c} 26%, transparent) 32%, color-mix(in srgb, ${c} 9%, transparent) 56%, transparent 78%)`;
}

/**
 * GPU-composited Customizable Light-Rig & Optical Backdrop Canvas.
 * Renders:
 * 1) Base canvas style pattern (studio / mesh / prism-waves / architectural-grid)
 * 2) User-configurable custom lights[] (overhead, ambient, spot, bottom rim) with live X/Y,
 *    size, color, intensity, and motion — persisted via glassTokens.json
 * 3) Optional DEV refraction verification backdrop overlays
 * 4) Anti-banding optical micro-grain dither for HiDPI displays
 */
export const AmbientBackdrop: React.FC<AmbientBackdropProps> = ({
  variant = 'app',
  positioning = 'fixed',
  tokensOverride,
  refractionTestOverlay = 'none',
}) => {
  const [storeTokens, setStoreTokens] = useState<GlassTokenConfig>(() => getActiveGlassTokens());

  useEffect(() => {
    if (tokensOverride) return;
    return subscribeGlassTokens(setStoreTokens);
  }, [tokensOverride]);

  const config = tokensOverride || storeTokens;
  const isLock = variant === 'lock';
  const contrast = config.backdrop.ambientContrast;
  const lights = config.lights;

  return (
    <div
      aria-hidden="true"
      data-testid="ambient-backdrop"
      data-backdrop-style={config.backdrop.style}
      className={`pointer-events-none ${
        positioning === 'contained' ? 'absolute' : 'fixed'
      } inset-0 overflow-hidden z-0`}
    >
      {/* Customizable Backdrop Surface Texture / Geometric Waves (makes optical refraction pop!) */}
      <div
        className={`ambient-backdrop-pattern ambient-backdrop-pattern-${config.backdrop.style}`}
        style={{ opacity: config.backdrop.patternOpacity }}
      />

      {/* Overhead & Bottom Hemisphere Anchor Layers (for legacy selectors & smooth studio falloff) */}
      <div className="ambient-top-light" style={{ opacity: 0.24 * contrast }} />

      {/* User-Configurable Light Sources (lights[]) */}
      {lights.map((light, idx) => {
        if (!light.enabled || light.intensity <= 0.01) return null;
        const orbSlot = idx < 4 ? `ambient-orb-${idx + 1}` : 'ambient-orb-custom';
        const effectiveOpacity = Math.min(
          1,
          Number(((isLock ? 0.85 : 0.72) * light.intensity * contrast).toFixed(3))
        );
        const dimExpr =
          positioning === 'contained'
            ? `${Math.max(180, Math.round(light.size * 5.2))}px`
            : `clamp(24rem, ${Math.round(light.size * 0.82)}vmax, 68rem)`;

        return (
          <div
            key={light.id}
            data-light-id={light.id}
            data-light-kind={light.kind}
            className={`ambient-orb ${orbSlot}`}
            style={{
              left: `${light.x}%`,
              top: `${light.y}%`,
              width: dimExpr,
              height: light.kind === 'overhead' || light.kind === 'rim' ? `calc(${dimExpr} * 0.72)` : dimExpr,
              marginLeft: `calc(${dimExpr} * -0.5)`,
              marginTop:
                light.kind === 'overhead' || light.kind === 'rim'
                  ? `calc(${dimExpr} * -0.36)`
                  : `calc(${dimExpr} * -0.5)`,
              opacity: effectiveOpacity,
              background: buildLightBackground(light),
              animation: getMotionAnimation(light, idx),
            }}
          />
        );
      })}

      {/* Bottom Rim Anchor */}
      <div className="ambient-bottom-light" style={{ opacity: 0.22 * contrast }} />

      {/* DEV-Only High-Contrast Optical Refraction Test Overlays */}
      {refractionTestOverlay === 'grid' && <div className="ambient-refract-test-grid" />}
      {refractionTestOverlay === 'color-bars' && <div className="ambient-refract-test-bars" />}
      {refractionTestOverlay === 'editorial' && (
        <div className="ambient-refract-test-editorial">
          <div className="ambient-refract-ring-a" />
          <div className="ambient-refract-ring-b" />
          <div className="ambient-refract-stripe" />
        </div>
      )}

      {/* Subtle optical micro-grain dither preventing 8-bit gradient banding on large/HiDPI monitors */}
      <div className="ambient-dither" />
    </div>
  );
};

export default AmbientBackdrop;
