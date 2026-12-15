import React, { useContext } from 'react';
import BrandLogo from './BrandLogo';
import AmbientBackdrop from './AmbientBackdrop';
import { SettingsContext } from '../context/SettingsContext';

interface BrandSplashProps {
  statusText?: string;
  /** When true, smoothly elevates the launch emblem into a frosted glass squircle to hand off to LockScreen. */
  isMorphing?: boolean;
}

/**
 * Full-screen launch splash shown on app startup before LockScreen mounts.
 * Shares the exact ambient canvas with LockScreen for seamless glassmorphic morphing.
 */
export const BrandSplash: React.FC<BrandSplashProps> = ({ statusText, isMorphing = false }) => {
  const settingsCtx = useContext(SettingsContext);
  const isEn = settingsCtx?.resolvedLanguage === 'en';
  return (
    <div
      data-testid="brand-splash"
      data-theme-scope="dark"
      data-morphing={isMorphing ? 'true' : 'false'}
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center lock-ambient-shell px-6 text-white select-none overflow-hidden"
    >
      <AmbientBackdrop variant="lock" />
      <div className="relative z-10 flex flex-col items-center">
        <div
          className={`relative flex items-center justify-center transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
            isMorphing ? '-translate-y-[17vh] scale-[0.76]' : 'translate-y-0 scale-100'
          }`}
        >
          <div
            className={`absolute h-36 w-36 rounded-full bg-[var(--accent-soft)] blur-2xl transition-opacity duration-500 ${
              isMorphing ? 'opacity-45' : 'opacity-90 animate-pulse'
            }`}
          />
          <div
            className={`relative flex items-center justify-center transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isMorphing
                ? 'h-28 w-28 rounded-[2rem] lock-emblem-glass p-4'
                : 'h-28 w-28 rounded-[2rem] border border-transparent bg-transparent p-1'
            }`}
          >
            <BrandLogo size={100} showFrame={false} />
          </div>
        </div>

        <div
          className={`flex flex-col items-center transition-all duration-300 ease-out ${
            isMorphing ? 'opacity-0 -translate-y-3 pointer-events-none' : 'opacity-100 translate-y-0'
          }`}
        >
          <h1 className="mt-6 text-2xl font-black tracking-[0.22em] text-white">
            BIGNAL
          </h1>
          <p className="mt-1.5 text-fluid-meta font-medium tracking-wide text-slate-300/90 text-center">
            {isEn
              ? 'BODY SIGNAL · On-Device Encrypted Health Vault'
              : 'BODY SIGNAL · 온디바이스 암호화 건강 기록'}
          </p>

          {/* Subtle ECG pulse accent bar */}
          <div className="mt-5 flex items-center gap-2 opacity-80">
            <span className="h-[1px] w-8 bg-gradient-to-r from-transparent to-[var(--accent)]" />
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] shadow-[0_0_10px_var(--accent-ring)] animate-pulse" />
            <span className="h-[1px] w-8 bg-gradient-to-l from-transparent to-[var(--accent)]" />
          </div>

          {statusText && (
            <p className="mt-4 text-fluid-meta font-semibold text-slate-400 animate-pulse">
              {statusText}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default BrandSplash;
