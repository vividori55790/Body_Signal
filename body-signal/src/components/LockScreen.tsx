import React, { useState, useEffect, useLayoutEffect, useContext, useRef } from 'react';
import { Lock, Delete, AlertCircle, Fingerprint, ShieldCheck, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { SettingsContext } from '../context/SettingsContext';
import { triggerHaptic } from '../utils/native';
import BrandLogo from './BrandLogo';
import AmbientBackdrop from './AmbientBackdrop';

const INTRO_HOLD_MS = 460;

export interface LockScreenProps {
  /** Runs one continuous shared-element morph from centered splash emblem into the lock keypad. */
  introSplash?: boolean;
}

export const LockScreen: React.FC<LockScreenProps> = ({ introSplash = false }) => {
  const {
    unlockApp,
    unlockWithBiometric,
    isBiometricEnabled,
    isBiometricAvailable,
    pinLengthHint,
    secretMode,
    isOsCredentialOnly,
    lockoutRemainingMs,
    pendingTwoFactor,
    verifyTwoFactorAndUnlock,
    cancelTwoFactor,
  } = useAuth();
  const settingsCtx = useContext(SettingsContext);
  const isEn = settingsCtx?.resolvedLanguage === 'en';
  const isPassphraseMode = secretMode === 'passphrase';
  const targetLength = Math.max(4, Math.min(16, pinLengthHint || 6));
  const [pin, setPin] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [totpInput, setTotpInput] = useState('');
  const [totpError, setTotpError] = useState('');

  // Single continuous morph state: 'splash' (centered emblem) -> 'ready' (elevated glass lock UI)
  const [morphStage, setMorphStage] = useState<'splash' | 'ready'>(() =>
    introSplash ? 'splash' : 'ready'
  );
  const [emblemOffsetY, setEmblemOffsetY] = useState<number>(140);
  const [morphTransitionActive, setMorphTransitionActive] = useState(false);
  const emblemRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!introSplash) {
      setMorphStage('ready');
      setMorphTransitionActive(false);
      return;
    }
    const el = emblemRef.current;
    if (el && typeof window !== 'undefined') {
      const rect = el.getBoundingClientRect();
      const targetCenterY = window.innerHeight * 0.44;
      const currentCenterY = rect.top + rect.height / 2;
      const deltaY = Math.round(targetCenterY - currentCenterY);
      if (Number.isFinite(deltaY) && deltaY > 0) {
        setEmblemOffsetY(deltaY);
      }
    }
  }, [introSplash]);

  useEffect(() => {
    if (!introSplash || morphStage !== 'splash') return;
    const timer = window.setTimeout(() => {
      setMorphTransitionActive(true);
      setMorphStage('ready');
    }, INTRO_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [introSplash, morphStage]);

  // Auto-prompt biometrics once lock UI is ready (avoid overlapping the splash morph)
  useEffect(() => {
    let active = true;
    if (
      morphStage === 'ready' &&
      !pendingTwoFactor &&
      isBiometricEnabled &&
      isBiometricAvailable &&
      lockoutRemainingMs === 0
    ) {
      const timer = setTimeout(async () => {
        if (!active) return;
        await unlockWithBiometric();
      }, introSplash ? 520 : 180);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }
  }, [
    morphStage,
    introSplash,
    pendingTwoFactor,
    isBiometricEnabled,
    isBiometricAvailable,
    lockoutRemainingMs,
    unlockWithBiometric,
  ]);

  const handleTwoFactorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    triggerHaptic();
    const res = await verifyTwoFactorAndUnlock(totpInput);
    if (!res.success) {
      setTotpError(
        res.message || (isEn ? 'Invalid 2FA or recovery code.' : '2단계 인증 코드가 올바르지 않습니다.')
      );
      return;
    }
    setTotpInput('');
    setTotpError('');
  };

  if (pendingTwoFactor) {
    return (
      <div
        data-theme-scope="dark"
        className="fixed inset-0 z-[9999] flex flex-col items-center justify-center lock-ambient-shell px-6 text-white"
      >
        <div className="w-full max-w-xs space-y-6 text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl lock-emblem-glass">
            <ShieldCheck size={38} className="text-semantic-accent" />
          </div>
          <div>
            <h1 className="text-fluid-title font-bold tracking-wider">
              {isEn ? 'Two-Factor Authentication (2FA)' : '2단계 인증 (2FA)'}
            </h1>
            <p className="mt-1.5 text-fluid-meta text-slate-300 leading-relaxed">
              {isEn
                ? 'Enter the 6-digit code from your authenticator app (e.g., Aegis) or a one-time recovery code (XXXXX-XXXXX).'
                : '인증 앱(Aegis 등)의 6자리 코드 또는 일회용 복구 코드(`XXXXX-XXXXX`)를 입력하세요.'}
            </p>
          </div>

          <form onSubmit={handleTwoFactorSubmit} className="space-y-4">
            <input
              type="text"
              autoFocus
              value={totpInput}
              onChange={(e) => {
                setTotpInput(e.target.value);
                setTotpError('');
              }}
              placeholder={isEn ? '6-digit or recovery code' : '6자리 코드 또는 복구 코드'}
              className="w-full rounded-2xl lock-key-glass px-4 py-3.5 text-center font-mono text-lg font-bold tracking-widest text-white placeholder:text-slate-400 placeholder:text-xs placeholder:tracking-normal focus:border-[var(--accent)] focus:outline-none"
            />
            {totpError && (
              <p className="flex items-center justify-center gap-1.5 text-fluid-meta font-bold text-rose-400">
                <AlertCircle size={14} /> {totpError}
              </p>
            )}
            <button
              type="submit"
              className="ui-btn-primary w-full min-h-[3rem] rounded-2xl text-sm"
            >
              {isEn ? 'Verify & Unlock' : '인증 완료 및 잠금 해제'}
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              setTotpInput('');
              setTotpError('');
              setPin('');
              cancelTwoFactor();
            }}
            className="inline-flex items-center gap-1.5 text-fluid-meta font-bold text-slate-300 hover:text-white"
          >
            <ArrowLeft size={14} /> {isEn ? 'Back to primary unlock' : '첫 번째 인증으로 돌아가기'}
          </button>
        </div>
      </div>
    );
  }

  const handlePassphraseUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutRemainingMs > 0 || isUnlocking || !pin) return;
    triggerHaptic();
    setIsUnlocking(true);
    setErrorMsg('');
    try {
      const result = await unlockApp(pin);
      if (!result.success) {
        setErrorMsg(result.message || (isEn ? 'Incorrect passphrase.' : '암호문이 일치하지 않습니다.'));
        setPin('');
      }
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleDigit = async (digit: string) => {
    if (lockoutRemainingMs > 0 || isUnlocking) return;
    if (pin.length >= targetLength) return;

    triggerHaptic();
    const nextPin = pin + digit;
    setPin(nextPin);
    setErrorMsg('');

    if (nextPin.length === targetLength) {
      setIsUnlocking(true);
      try {
        const result = await unlockApp(nextPin);
        if (!result.success) {
          setErrorMsg(result.message || (isEn ? 'Incorrect PIN.' : 'PIN이 일치하지 않습니다.'));
          setTimeout(() => setPin(''), 300);
        }
      } finally {
        setIsUnlocking(false);
      }
    }
  };

  const handleDelete = () => {
    triggerHaptic();
    setPin((prev) => prev.slice(0, -1));
    setErrorMsg('');
  };

  const handleBiometricUnlock = async () => {
    if (lockoutRemainingMs > 0) return;
    triggerHaptic();
    const success = await unlockWithBiometric();
    if (!success) {
      // Immediately clear stale digits and keep the app PIN keypad ready without blocking alerts
      setPin('');
      setErrorMsg('');
    }
  };

  const remainingSeconds = Math.ceil(lockoutRemainingMs / 1000);
  const isSplashStage = morphStage === 'splash';
  const keyClass =
    'flex h-[clamp(3.75rem,17vw,4.75rem)] w-[clamp(3.75rem,17vw,4.75rem)] aspect-square items-center justify-center rounded-full lock-key-glass text-[clamp(1.4rem,5.5vw,1.875rem)] font-bold text-slate-100 transition-all duration-150 active:scale-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-30 disabled:pointer-events-none';

  return (
    <div
      data-testid="lock-screen"
      data-theme-scope="dark"
      data-morph-stage={morphStage}
      data-animated-entry={introSplash ? 'true' : 'false'}
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center lock-ambient-shell px-4 text-white overflow-y-auto py-6 select-none"
    >
      <AmbientBackdrop variant="lock" />
      <div className="relative z-10 mb-8 text-center max-w-xs w-full">
        {/* Single continuous emblem element: glides seamlessly from center splash to glass lock header */}
        <div
          ref={emblemRef}
          style={{
            transform: isSplashStage
              ? `translate3d(0, ${emblemOffsetY}px, 0) scale(1.46)`
              : 'translate3d(0, 0, 0) scale(1)',
            transition: morphTransitionActive
              ? 'transform 680ms cubic-bezier(0.22, 1, 0.36, 1), background 560ms ease, border-color 560ms ease, box-shadow 560ms ease'
              : 'none',
          }}
          className={`relative mx-auto mb-4 flex h-[5.25rem] w-[5.25rem] items-center justify-center rounded-[1.75rem] will-change-transform ${
            isSplashStage
              ? 'border border-transparent bg-transparent shadow-none'
              : 'lock-emblem-glass'
          }`}
        >
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -inset-4 rounded-full bg-[var(--accent-soft)] blur-2xl transition-opacity duration-700 ${
              isSplashStage ? 'opacity-90' : 'opacity-30'
            }`}
          />
          <div className="relative z-10">
            <BrandLogo size={60} showFrame={false} />
          </div>
          <span
            style={{
              transition: morphTransitionActive
                ? 'opacity 360ms ease 220ms, transform 420ms cubic-bezier(0.22, 1, 0.36, 1) 220ms'
                : 'none',
            }}
            className={`absolute -bottom-1.5 -right-1.5 z-20 flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-slate-900/90 text-semantic-accent shadow-lg ${
              isSplashStage ? 'opacity-0 scale-50' : 'opacity-100 scale-100'
            }`}
          >
            <Lock size={13} />
          </span>
        </div>

        {/* Splash wordmark overlay (crossfades out cleanly as the emblem glides upward) */}
        {introSplash && (
          <div
            aria-hidden={!isSplashStage}
            style={{
              transform: `translate3d(0, ${emblemOffsetY + 28}px, 0)`,
              transition: morphTransitionActive
                ? 'opacity 260ms ease-out, transform 420ms cubic-bezier(0.22, 1, 0.36, 1)'
                : 'none',
            }}
            className={`pointer-events-none absolute left-0 right-0 top-[5.5rem] flex flex-col items-center ${
              isSplashStage ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <span className="text-2xl font-black tracking-[0.22em] text-white">BIGNAL</span>
            <span className="mt-1.5 text-fluid-meta font-medium tracking-wide text-slate-300/90">
              {isEn
                ? 'BODY SIGNAL · On-Device Encrypted Vault'
                : 'BODY SIGNAL · 온디바이스 암호화 건강 기록'}
            </span>
          </div>
        )}

        {/* Lock screen title & instruction (smoothly reveals under the arriving emblem) */}
        <div
          style={{
            transition: morphTransitionActive
              ? 'opacity 480ms cubic-bezier(0.22, 1, 0.36, 1) 140ms, transform 560ms cubic-bezier(0.22, 1, 0.36, 1) 140ms'
              : 'none',
          }}
          className={
            isSplashStage
              ? 'opacity-0 translate-y-4 pointer-events-none'
              : 'opacity-100 translate-y-0'
          }
        >
          <h1 className="text-fluid-title font-extrabold tracking-[0.16em]">BODY SIGNAL</h1>
          <p className="mt-1.5 text-fluid-meta text-slate-300/90">
            {isPassphraseMode
              ? isEn
                ? 'Enter your vault passphrase to decrypt your records'
                : '암호화된 건강 금고를 열기 위해 장문 암호문을 입력하세요'
              : isOsCredentialOnly
              ? isEn
                ? 'Use Biometrics / Device Lock or enter your 16-digit recovery PIN'
                : '생체인증·기기 잠금 또는 16자리 비상 복구 PIN을 입력하세요'
              : isBiometricEnabled && isBiometricAvailable
              ? isEn
                ? `Use biometrics or enter your ${targetLength}-digit PIN`
                : `생체인식 또는 ${targetLength}자리 PIN을 입력하세요`
              : isEn
              ? `Enter your ${targetLength}-digit PIN to unlock your records`
              : `안전한 데이터 접근을 위해 ${targetLength}자리 PIN을 입력하세요`}
          </p>
        </div>
      </div>

      {/* Passphrase Form OR Mobile Glassmorphism Keypad */}
      {isPassphraseMode ? (
        <form
          onSubmit={handlePassphraseUnlock}
          style={{
            transition: morphTransitionActive
              ? 'opacity 520ms cubic-bezier(0.22, 1, 0.36, 1) 190ms, transform 600ms cubic-bezier(0.22, 1, 0.36, 1) 190ms'
              : 'none',
          }}
          className={`relative z-10 w-full max-w-xs space-y-4 ${
            isSplashStage
              ? 'opacity-0 translate-y-6 pointer-events-none'
              : 'opacity-100 translate-y-0'
          }`}
        >
          <div className="relative">
            <input
              type={showPassphrase ? 'text' : 'password'}
              autoComplete="current-password"
              value={pin}
              disabled={lockoutRemainingMs > 0 || isUnlocking}
              onChange={(e) => {
                setPin(e.target.value);
                setErrorMsg('');
              }}
              placeholder={isEn ? 'Enter vault passphrase' : '금고 암호문 입력'}
              className="w-full rounded-2xl lock-key-glass px-4 py-3.5 pr-11 text-sm font-semibold text-white placeholder:text-slate-400 focus:border-[var(--accent)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassphrase((v) => !v)}
              aria-label={showPassphrase ? (isEn ? 'Hide passphrase' : '암호 숨기기') : isEn ? 'Show passphrase' : '암호 보기'}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
            >
              {showPassphrase ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>

          <div className="flex min-h-[1.5rem] items-center justify-center text-fluid-meta font-bold text-rose-400 px-2 text-center">
            {lockoutRemainingMs > 0 ? (
              <span className="flex items-center gap-1.5">
                <AlertCircle size={14} className="shrink-0" />{' '}
                {isEn
                  ? `Too many attempts. Try again in ${remainingSeconds}s.`
                  : `너무 많은 시도. ${remainingSeconds}초 후 다시 시도해 주세요.`}
              </span>
            ) : (
              errorMsg && (
                <span className="flex items-center gap-1.5 animate-in fade-in">
                  <AlertCircle size={14} className="shrink-0" /> {errorMsg}
                </span>
              )
            )}
          </div>

          <button
            type="submit"
            disabled={lockoutRemainingMs > 0 || isUnlocking || !pin}
            className="ui-btn-primary w-full min-h-[3rem] rounded-2xl text-sm disabled:opacity-40"
          >
            {isUnlocking
              ? isEn
                ? 'Unlocking...'
                : '복호화 중...'
              : isEn
              ? 'Unlock Vault'
              : '금고 잠금 해제'}
          </button>

          {isBiometricEnabled && isBiometricAvailable && (
            <button
              type="button"
              disabled={lockoutRemainingMs > 0 || isUnlocking}
              onClick={handleBiometricUnlock}
              className="w-full min-h-[2.75rem] rounded-2xl lock-key-glass text-fluid-meta font-bold text-semantic-accent flex items-center justify-center gap-2"
            >
              <Fingerprint size={18} />
              {isEn ? 'Unlock with Biometrics' : '생체인증으로 잠금 해제'}
            </button>
          )}
        </form>
      ) : (
        <>
          {/* PIN dots */}
          <div
            style={{
              transition: morphTransitionActive
                ? 'opacity 500ms cubic-bezier(0.22, 1, 0.36, 1) 180ms, transform 580ms cubic-bezier(0.22, 1, 0.36, 1) 180ms'
                : 'none',
            }}
            className={`relative z-10 ${
              isSplashStage
                ? 'opacity-0 translate-y-6 pointer-events-none'
                : 'opacity-100 translate-y-0'
            }`}
          >
            {targetLength <= 8 ? (
              <div className="mb-5 flex gap-3.5 sm:gap-4 justify-center">
                {Array.from({ length: targetLength }, (_, i) => (
                  <div
                    key={i}
                    className={`h-4 w-4 sm:h-5 sm:w-5 rounded-full transition-all duration-200 ${
                      errorMsg || lockoutRemainingMs > 0
                        ? 'scale-110 bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.9)]'
                        : pin.length > i
                        ? 'scale-110 bg-[var(--accent)] shadow-[0_0_14px_var(--accent-ring)]'
                        : 'bg-white/20'
                    }`}
                  />
                ))}
              </div>
            ) : (
              <div className="mb-5 flex flex-col items-center gap-2">
                <div className="rounded-2xl lock-key-glass px-4 py-2.5 font-mono text-lg tracking-widest text-semantic-accent min-w-[220px] text-center">
                  {pin.length > 0 ? '•'.repeat(pin.length) : isEn ? 'Enter recovery PIN' : '비상 복구 PIN 입력'}
                </div>
                <span className="text-fluid-meta font-mono text-slate-400">
                  {isEn ? `${pin.length} / ${targetLength} digits` : `${pin.length} / ${targetLength}자리`}
                </span>
              </div>
            )}

            {/* Error or Lockout notification */}
            <div className="mb-6 flex min-h-[1.5rem] items-center justify-center text-fluid-meta font-bold text-rose-400 px-2 text-center">
              {lockoutRemainingMs > 0 ? (
                <span className="flex items-center gap-1.5">
                  <AlertCircle size={14} className="shrink-0" />{' '}
                  {isEn
                    ? `Too many attempts. Try again in ${remainingSeconds}s.`
                    : `너무 많은 시도. ${remainingSeconds}초 후 다시 시도해 주세요.`}
                </span>
              ) : (
                errorMsg && (
                  <span className="flex items-center gap-1.5 animate-in fade-in">
                    <AlertCircle size={14} className="shrink-0" /> {errorMsg}
                  </span>
                )
              )}
            </div>
          </div>

          {/* Mobile Glassmorphism Keypad */}
          <div
            role="group"
            aria-label={isEn ? 'PIN Keypad' : 'PIN 입력 키패드'}
            style={{
              transition: morphTransitionActive
                ? 'opacity 540ms cubic-bezier(0.22, 1, 0.36, 1) 210ms, transform 620ms cubic-bezier(0.22, 1, 0.36, 1) 210ms'
                : 'none',
            }}
            className={`relative z-10 grid grid-cols-3 gap-y-3.5 gap-x-5 w-full max-w-[310px] sm:max-w-[330px] place-items-center mb-4 ${
              isSplashStage
                ? 'opacity-0 translate-y-8 scale-[0.96] pointer-events-none'
                : 'opacity-100 translate-y-0 scale-100'
            }`}
          >
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
              <button
                key={num}
                type="button"
                aria-label={isEn ? `Digit ${num}` : `숫자 ${num}`}
                disabled={lockoutRemainingMs > 0 || isUnlocking}
                onClick={() => handleDigit(num)}
                className={keyClass}
              >
                {num}
              </button>
            ))}

            {/* Row 4 Column 1: Biometric button slot (F2 hook) or spacer */}
            {isBiometricEnabled && isBiometricAvailable ? (
              <button
                type="button"
                aria-label={isEn ? 'Unlock with Biometrics' : '생체인식 잠금 해제'}
                disabled={lockoutRemainingMs > 0 || isUnlocking}
                onClick={handleBiometricUnlock}
                className={`${keyClass} text-semantic-accent`}
              >
                <Fingerprint size={28} />
              </button>
            ) : (
              <div className="h-[clamp(3.75rem,17vw,4.75rem)] w-[clamp(3.75rem,17vw,4.75rem)]" />
            )}

            {/* Row 4 Column 2: Digit 0 */}
            <button
              type="button"
              aria-label={isEn ? 'Digit 0' : '숫자 0'}
              disabled={lockoutRemainingMs > 0 || isUnlocking}
              onClick={() => handleDigit('0')}
              className={keyClass}
            >
              0
            </button>

            {/* Row 4 Column 3: Delete / Backspace */}
            <button
              type="button"
              aria-label={isEn ? 'Backspace' : '한 글자 지우기'}
              disabled={isUnlocking}
              onClick={handleDelete}
              className="flex h-[clamp(3.75rem,17vw,4.75rem)] w-[clamp(3.75rem,17vw,4.75rem)] aspect-square items-center justify-center rounded-full lock-key-glass text-slate-300 transition-all duration-150 hover:text-white active:scale-90 active:text-rose-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <Delete size={26} className="-translate-x-0.5" />
            </button>
          </div>
        </>
      )}
    </div>
  );
};

export default LockScreen;

