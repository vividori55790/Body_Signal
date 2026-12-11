import React, { useState, useEffect, useContext, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Lock, Delete, X, AlertCircle, Eye, EyeOff } from 'lucide-react';
import { triggerHaptic } from '../utils/native';
import { SettingsContext } from '../context/SettingsContext';
import { validateVaultSecret, MAX_PASSPHRASE_LENGTH } from '../utils/pin';
import { VaultSecretMode } from '../utils/storage';

interface PinModalProps {
  isOpen: boolean;
  mode: 'unlock' | 'set' | 'change';
  secretMode?: VaultSecretMode;
  onSuccess: (pin: string) => Promise<void> | void;
  onCancel: () => void;
  title?: string;
  confirmTitle?: string;
  subtitle?: string;
  confirmSubtitle?: string;
  errorMessage?: string;
  lockoutRemainingMs?: number;
  expectedLength?: number;
  required?: boolean;
  cancellable?: boolean;
}

export const PinModal: React.FC<PinModalProps> = ({
  isOpen,
  mode,
  secretMode = 'pin6',
  onSuccess,
  onCancel,
  title,
  confirmTitle,
  subtitle,
  confirmSubtitle,
  errorMessage,
  lockoutRemainingMs = 0,
  expectedLength = 6,
  required = false,
  cancellable = false,
}) => {
  const settingsCtx = useContext(SettingsContext);
  const isEn = settingsCtx?.resolvedLanguage === 'en';
  const [pin, setPin] = useState('');
  const [firstPin, setFirstPin] = useState(''); // For set/change confirmation
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [localError, setLocalError] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isPassphraseMode = secretMode === 'passphrase';
  const targetLength = mode === 'unlock' ? Math.max(4, Math.min(16, expectedLength)) : 6;

  const handleClose = useCallback(() => {
    setPin('');
    setFirstPin('');
    setStep('enter');
    setLocalError('');
    setShowPassphrase(false);
    setIsSubmitting(false);
    onCancel();
  }, [onCancel]);

  // Lock background scrolling and handle Escape key while modal is open
  useEffect(() => {
    if (!isOpen) return;

    const originalOverflow = document.body.style.overflow;
    const originalTouchAction = document.body.style.touchAction;
    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (mode !== 'unlock' || cancellable) && !required) {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      document.body.style.touchAction = originalTouchAction;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, mode, required, cancellable, handleClose]);

  // Reset internal state when opened
  useEffect(() => {
    if (isOpen) {
      setPin('');
      setFirstPin('');
      setStep('enter');
      setLocalError('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleDigit = async (digit: string) => {
    if (lockoutRemainingMs > 0 || isSubmitting) return;
    if (pin.length >= targetLength) return;

    triggerHaptic();
    const nextPin = pin + digit;
    setPin(nextPin);
    setLocalError('');

    if (nextPin.length === targetLength) {
      if (mode === 'unlock') {
        onSuccess(nextPin);
        setPin('');
      } else if (mode === 'set' || mode === 'change') {
        if (step === 'enter') {
          const check = validateVaultSecret(nextPin, 'pin6');
          if (!check.valid) {
            setLocalError(
              isEn
                ? check.reasonEn || 'Please choose a stronger 6-digit PIN.'
                : check.reasonKo || '추측하기 어려운 6자리 PIN을 입력해 주세요.'
            );
            setPin('');
            return;
          }
          setFirstPin(nextPin);
          setPin('');
          setStep('confirm');
        } else {
          // Confirm step
          if (nextPin === firstPin) {
            setIsSubmitting(true);
            try {
              await onSuccess(nextPin);
              handleClose();
            } catch (err) {
              setLocalError(
                err instanceof Error
                  ? err.message
                  : isEn
                  ? 'Failed to update PIN.'
                  : 'PIN 설정에 실패했습니다.'
              );
              setPin('');
              setFirstPin('');
              setStep('enter');
              setIsSubmitting(false);
            }
          } else {
            setLocalError(
              isEn ? 'PINs do not match. Please try again.' : 'PIN이 일치하지 않습니다. 다시 설정해 주세요.'
            );
            setPin('');
            setFirstPin('');
            setStep('enter');
          }
        }
      }
    }
  };

  const handlePassphraseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockoutRemainingMs > 0 || isSubmitting) return;
    triggerHaptic();
    const value = pin;
    if (mode === 'unlock') {
      if (!value) return;
      onSuccess(value);
      setPin('');
      return;
    }
    if (step === 'enter') {
      const check = validateVaultSecret(value, 'passphrase');
      if (!check.valid) {
        setLocalError(
          isEn
            ? check.reasonEn || 'Invalid passphrase.'
            : check.reasonKo || '유효하지 않은 암호문입니다.'
        );
        return;
      }
      setFirstPin(value);
      setPin('');
      setLocalError('');
      setStep('confirm');
    } else {
      if (value !== firstPin) {
        setLocalError(
          isEn
            ? 'Passphrases do not match. Please try again.'
            : '암호문이 일치하지 않습니다. 처음부터 다시 입력해 주세요.'
        );
        setPin('');
        setFirstPin('');
        setStep('enter');
        return;
      }
      setIsSubmitting(true);
      try {
        await onSuccess(value);
        handleClose();
      } catch (err) {
        setLocalError(
          err instanceof Error
            ? err.message
            : isEn
            ? 'Failed to update passphrase.'
            : '암호문 설정에 실패했습니다.'
        );
        setPin('');
        setFirstPin('');
        setStep('enter');
        setIsSubmitting(false);
      }
    }
  };

  const handleDelete = () => {
    triggerHaptic();
    setPin((prev) => prev.slice(0, -1));
    setLocalError('');
  };

  const displayTitle =
    mode === 'unlock'
      ? title || (isEn ? 'Enter PIN' : 'PIN 입력')
      : step === 'enter'
      ? title || (isEn ? `Enter New ${targetLength}-Digit PIN` : `새 ${targetLength}자리 PIN 입력`)
      : confirmTitle || (isEn ? 'Confirm PIN (Re-enter)' : 'PIN 확인 (한 번 더 입력)');

  const displaySubtitle =
    mode === 'unlock'
      ? subtitle ||
        (isEn
          ? 'Your records are encrypted and protected on-device'
          : '데이터를 안전하게 암호화하여 보호합니다')
      : step === 'enter'
      ? subtitle ||
        (isEn
          ? 'A 6-digit PIN is required to protect your health records'
          : '보안을 위해 6자리 숫자 PIN을 필수 적용합니다')
      : confirmSubtitle ||
        (isEn
          ? 'Re-enter your 6-digit PIN to confirm'
          : '설정한 6자리 PIN을 한 번 더 입력해 확인해 주세요');

  const errorText =
    localError ||
    errorMessage ||
    (lockoutRemainingMs > 0
      ? isEn
        ? `Too many attempts. Try again in ${Math.ceil(lockoutRemainingMs / 1000)}s.`
        : `입력 횟수 초과. ${Math.ceil(lockoutRemainingMs / 1000)}초 후 다시 시도해 주세요.`
      : '');

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-modal-title"
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-slate-950 w-screen h-screen min-h-[100dvh] overflow-hidden select-none px-4 pt-[max(1.5rem,env(safe-area-inset-top,0px))] pb-[max(1.5rem,env(safe-area-inset-bottom,0px))] pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))]"
    >
      {(mode !== 'unlock' || cancellable) && !required && (
        <button
          type="button"
          onClick={handleClose}
          aria-label={isEn ? 'Close' : '닫기'}
          className="absolute top-[max(1.5rem,env(safe-area-inset-top,1.5rem))] right-[max(1.5rem,env(safe-area-inset-right,1.5rem))] p-2.5 rounded-full bg-slate-800 text-slate-400 hover:text-white active:scale-95 transition-all z-10"
        >
          <X size={24} />
        </button>
      )}

      {/* Lock Icon & Title */}
      <div className="mb-6 text-center text-white">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-3xl lock-emblem-glass">
          <Lock size={30} className="text-semantic-accent" />
        </div>
        <h2 id="pin-modal-title" className="text-fluid-title font-bold tracking-wider">{displayTitle}</h2>
        <p className="mt-1 text-fluid-meta text-slate-300">{displaySubtitle}</p>
      </div>

      {/* Dots Indicator or Passphrase Input */}
      {isPassphraseMode ? (
        <form onSubmit={handlePassphraseSubmit} className="w-full max-w-xs space-y-4">
          <div className="relative">
            <input
              type={showPassphrase ? 'text' : 'password'}
              autoFocus
              autoComplete={mode === 'unlock' ? 'current-password' : 'new-password'}
              maxLength={MAX_PASSPHRASE_LENGTH}
              value={pin}
              disabled={lockoutRemainingMs > 0 || isSubmitting}
              onChange={(e) => {
                setPin(e.target.value);
                setLocalError('');
              }}
              placeholder={
                mode === 'unlock'
                  ? isEn
                    ? 'Enter vault passphrase'
                    : '장문 암호문 입력'
                  : step === 'enter'
                  ? isEn
                    ? '8-64 chars (letters + digits/symbols)'
                    : '8~64자 (영문+숫자/기호 2종 이상)'
                  : isEn
                  ? 'Re-enter passphrase to confirm'
                  : '암호문 한 번 더 입력'
              }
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

          <div className="flex min-h-[1.5rem] items-center justify-center text-xs font-bold text-rose-400 text-center">
            {errorText && (
              <div className="flex items-center gap-1.5 animate-in fade-in">
                <AlertCircle size={14} className="shrink-0" />
                <span>{errorText}</span>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={lockoutRemainingMs > 0 || isSubmitting || !pin}
            className="ui-btn-primary w-full min-h-[3rem] rounded-2xl text-sm disabled:opacity-40"
          >
            {isSubmitting
              ? isEn
                ? 'Encrypting vault...'
                : '금고 재암호화 중...'
              : mode === 'unlock'
              ? isEn
                ? 'Verify Passphrase'
                : '암호문 확인'
              : step === 'enter'
              ? isEn
                ? 'Next: Confirm Passphrase'
                : '다음: 암호문 확인'
              : isEn
              ? 'Save Passphrase & Re-Encrypt'
              : '암호문 저장 및 재암호화'}
          </button>
        </form>
      ) : (
        <>
          {targetLength <= 8 ? (
            <div className="mb-4 flex gap-3.5 sm:gap-4 justify-center">
              {Array.from({ length: targetLength }, (_, i) => (
                <div
                  key={i}
                  className={`h-4 w-4 sm:h-5 sm:w-5 rounded-full transition-all duration-200 ${
                    errorText
                      ? 'scale-110 bg-rose-500 border-2 border-rose-400 shadow-[0_0_12px_rgba(244,63,94,0.9)]'
                      : pin.length > i
                      ? 'scale-110 bg-emerald-400 border-2 border-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.9)]'
                      : 'border-2 border-slate-700 bg-slate-900/80'
                  }`}
                />
              ))}
            </div>
          ) : (
            <div className="mb-4 text-center">
              <div className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-2 font-mono text-base tracking-widest text-emerald-400">
                {pin.length > 0
                  ? '•'.repeat(pin.length)
                  : isEn
                  ? `Enter ${targetLength}-digit PIN`
                  : `${targetLength}자리 PIN 입력`}
              </div>
              <span className="mt-1 block text-[11px] font-mono text-slate-400">
                {isEn ? `${pin.length} / ${targetLength} digits` : `${pin.length} / ${targetLength}자리`}
              </span>
            </div>
          )}

          {/* Error Message */}
          <div className="mb-8 flex min-h-[1.5rem] items-center justify-center text-xs font-bold text-rose-400 text-center px-3">
            {errorText && (
              <div className="flex items-center gap-1.5 animate-in fade-in">
                <AlertCircle size={14} className="shrink-0" />
                <span>{errorText}</span>
              </div>
            )}
          </div>

          {/* Mobile Number Keypad */}
          <div
            role="group"
            aria-label={isEn ? 'PIN Keypad' : 'PIN 입력 키패드'}
            className="grid grid-cols-3 gap-y-3.5 gap-x-5 w-full max-w-[310px] sm:max-w-[330px] place-items-center text-white mb-6"
          >
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
              <button
                key={num}
                type="button"
                aria-label={isEn ? `Digit ${num}` : `숫자 ${num}`}
                disabled={lockoutRemainingMs > 0 || isSubmitting}
                onClick={() => handleDigit(num)}
                className="flex h-[clamp(3.75rem,17vw,4.75rem)] w-[clamp(3.75rem,17vw,4.75rem)] aspect-square items-center justify-center rounded-full lock-key-glass text-[clamp(1.4rem,5.5vw,1.875rem)] font-bold text-slate-100 transition-all duration-150 active:scale-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-30 disabled:pointer-events-none"
              >
                {num}
              </button>
            ))}

            <div className="h-[clamp(3.75rem,17vw,4.75rem)] w-[clamp(3.75rem,17vw,4.75rem)]" />

            <button
              type="button"
              aria-label={isEn ? 'Digit 0' : '숫자 0'}
              disabled={lockoutRemainingMs > 0 || isSubmitting}
              onClick={() => handleDigit('0')}
              className="flex h-[clamp(3.75rem,17vw,4.75rem)] w-[clamp(3.75rem,17vw,4.75rem)] aspect-square items-center justify-center rounded-full lock-key-glass text-[clamp(1.4rem,5.5vw,1.875rem)] font-bold text-slate-100 transition-all duration-150 active:scale-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:opacity-30 disabled:pointer-events-none"
            >
              0
            </button>

            <button
              type="button"
              aria-label={isEn ? 'Backspace' : '한 글자 지우기'}
              disabled={isSubmitting}
              onClick={handleDelete}
              className="flex h-[clamp(3.75rem,17vw,4.75rem)] w-[clamp(3.75rem,17vw,4.75rem)] aspect-square items-center justify-center rounded-full lock-key-glass text-slate-300 transition-all duration-150 hover:text-white active:scale-90 active:text-rose-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <Delete size={26} />
            </button>
          </div>
        </>
      )}
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }

  return modalContent;
};

