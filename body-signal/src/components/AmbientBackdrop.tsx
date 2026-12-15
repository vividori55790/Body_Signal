import React from 'react';

export interface AmbientBackdropProps {
  /** Use 'lock' for deep dark studio ambience on Splash/Lock screens, 'app' for adaptive light/dark pages. */
  variant?: 'app' | 'lock';
}

/**
 * GPU-composited living ambient light backdrop.
 * Uses pure radial-gradient orbs animated exclusively with `transform` + `opacity`
 * (no per-frame blur filter repaints) so frosted glassmorphism cards & buttons catch
 * slow, organic light movement at 60fps. Automatically pauses under prefers-reduced-motion.
 */
export const AmbientBackdrop: React.FC<AmbientBackdropProps> = ({ variant = 'app' }) => {
  const isLock = variant === 'lock';

  return (
    <div
      aria-hidden="true"
      data-testid="ambient-backdrop"
      className={`pointer-events-none fixed inset-0 overflow-hidden ${
        isLock ? 'z-0' : 'z-0'
      }`}
    >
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
      {/* Subtle optical micro-grain dither preventing 8-bit gradient banding on large/HiDPI monitors */}
      <div className="ambient-dither" />
    </div>
  );
};

export default AmbientBackdrop;
