import React, { useEffect, useState } from 'react';
import {
  getActiveGlassTokens,
  subscribeGlassTokens,
  type GlassLightSource,
  type GlassTokenConfig,
} from '../engine/glassTokens';

export interface OpticalBackdropProps {
  variant?: 'app' | 'lock';
  positioning?: 'fixed' | 'contained';
  tokensOverride?: GlassTokenConfig;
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

export const OpticalBackdrop: React.FC<OpticalBackdropProps> = ({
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

  return (
    <div
      aria-hidden="true"
      data-testid="ambient-backdrop"
      data-backdrop-style={config.backdrop.style}
      className={`pointer-events-none ${
        positioning === 'contained' ? 'absolute' : 'fixed'
      } inset-0 overflow-hidden z-0`}
    >
      <div
        className={`ambient-backdrop-pattern ambient-backdrop-pattern-${config.backdrop.style}`}
        style={{ opacity: config.backdrop.patternOpacity }}
      />
      <div className="ambient-top-light" style={{ opacity: 0.24 * contrast }} />

      {config.lights.map((light, idx) => {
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

      <div className="ambient-bottom-light" style={{ opacity: 0.22 * contrast }} />

      {refractionTestOverlay === 'grid' && <div className="ambient-refract-test-grid" />}
      {refractionTestOverlay === 'color-bars' && <div className="ambient-refract-test-bars" />}
      {refractionTestOverlay === 'editorial' && (
        <div className="ambient-refract-test-editorial">
          <div className="ambient-refract-ring-a" />
          <div className="ambient-refract-ring-b" />
          <div className="ambient-refract-stripe" />
        </div>
      )}

      <div className="ambient-dither" />
    </div>
  );
};
