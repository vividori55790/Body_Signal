import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

export interface ToastOptions {
  variant?: ToastVariant;
  durationMs?: number;
}

export interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
  durationMs: number;
}

export interface ToastContextValue {
  toast: ToastItem | null;
  showToast: (message: string, options?: ToastOptions) => void;
  dismissToast: () => void;
}

const DEFAULT_TOAST_DURATION_MS = 3000;
const MIN_TOAST_DURATION_MS = 500;

const VARIANT_CLASSES: Record<ToastVariant, string> = {
  info: 'bg-slate-900/95 dark:bg-slate-800/95 text-white border-slate-700',
  success: 'bg-teal-700/95 dark:bg-teal-600/95 text-white border-teal-500/60',
  warning: 'bg-amber-600/95 dark:bg-amber-500/95 text-white border-amber-400/60',
  error: 'bg-rose-700/95 dark:bg-rose-600/95 text-white border-rose-500/60',
};

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextIdRef = useRef(1);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const dismissToast = useCallback(() => {
    clearTimer();
    setToast(null);
  }, [clearTimer]);

  const showToast = useCallback(
    (message: string, options?: ToastOptions) => {
      const cleanMessage = (message || '').trim();
      if (!cleanMessage) return;

      const variant: ToastVariant = options?.variant ?? 'info';
      const rawDuration = options?.durationMs ?? DEFAULT_TOAST_DURATION_MS;
      const durationMs = Math.max(MIN_TOAST_DURATION_MS, Math.round(rawDuration));
      const id = nextIdRef.current++;

      clearTimer();
      setToast({ id, message: cleanMessage, variant, durationMs });
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        setToast((current) => (current?.id === id ? null : current));
      }, durationMs);
    },
    [clearTimer]
  );

  useEffect(() => {
    return () => {
      clearTimer();
    };
  }, [clearTimer]);

  return (
    <ToastContext.Provider value={{ toast, showToast, dismissToast }}>
      {children}
      {toast && (
        <div
          key={toast.id}
          role={toast.variant === 'error' ? 'alert' : 'status'}
          aria-live={toast.variant === 'error' ? 'assertive' : 'polite'}
          onClick={dismissToast}
          className={`fixed bottom-24 left-1/2 -translate-x-1/2 z-[10000] max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-full text-xs font-bold shadow-xl border text-center cursor-pointer ${VARIANT_CLASSES[toast.variant]}`}
        >
          {toast.message}
        </div>
      )}
    </ToastContext.Provider>
  );
};

export const useOptionalToast = (): ToastContextValue | null => {
  return useContext(ToastContext);
};

export const useToast = (): ToastContextValue => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return context;
};
