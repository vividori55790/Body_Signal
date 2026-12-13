import React from 'react';

export interface AmbientBackdropProps {
  /** Use 'lock' for deep dark studio ambience on Splash/Lock screens, 'app' for adaptive light/dark pages. */
  variant?: 'app' | 'lock';
  /** Use 'contained' inside sandbox preview frames instead of fixed full-viewport positioning. */
  positioning?: 'fixed' | 'contained';
}

/**
 * GPU-composited Dual-Hemisphere Living Ambient Light Backdrop.
 * Combines:
 * 1) Overhead Top Key Light (.ambient-top-light) shining down from above
 * 2) Ultra-slow living GPU-composited radial orbs drifting behind optical & colored glass
 * 3) Soft Bottom Rim Up-Light (.ambient-bottom-light) illuminating lower cards & floating nav
 * 4) Subtle anti-banding micro-grain dither for HiDPI displays
 */
export const AmbientBackdrop: React.FC<AmbientBackdropProps> = ({
  variant = 'app',
  positioning = 'fixed',
}) => {
  const isLock = variant === 'lock';

  return (
    <div
      aria-hidden="true"
      data-testid="ambient-backdrop"
      className={`pointer-events-none ${
        positioning === 'contained' ? 'absolute' : 'fixed'
      } inset-0 overflow-hidden z-0`}
    >
      {/* Overhead Top Key Light: studio skylight beam descending from top edge */}
      <div className="ambient-top-light" />

      {/* Orb 1: Primary semantic accent aura (top-left sweeping organically) */}
      <div
        className={`ambient-orb ambient-orb-1 ${
          isLock ? 'opacity-90' : 'opacity-85 dark:opacity-90'
        }`}
      />
      {/* Orb 2: Complementary cool atmospheric aura (mid-right morphing slowly) */}
      <div
        className={`ambient-orb ambient-orb-2 ${
          isLock ? 'opacity-70' : 'opacity-75 dark:opacity-75'
        }`}
      />
      {/* Orb 3: Deep bottom accent echo (lower-left drifting softly) */}
      <div
        className={`ambient-orb ambient-orb-3 ${
          isLock ? 'opacity-75' : 'opacity-80 dark:opacity-80'
        }`}
      />
      {/* Orb 4: Wide-viewport balancing orb (tablet / laptop / HiDPI >= 768px) */}
      <div
        className={`ambient-orb ambient-orb-4 hidden md:block ${
          isLock ? 'opacity-65' : 'opacity-70 dark:opacity-75'
        }`}
      />

      {/* Bottom Rim Up-Light: soft upward glow catching floating capsule nav & lower glass edges */}
      <div className="ambient-bottom-light" />

      {/* Subtle optical micro-grain dither preventing 8-bit gradient banding on large/HiDPI monitors */}
      <div className="ambient-dither" />
    </div>
  );
};

export default AmbientBackdrop;
