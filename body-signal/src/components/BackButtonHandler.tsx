import React, { useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { App as CapApp } from '@capacitor/app';
import { useAcutePain } from '../context/AcutePainContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { triggerHaptic } from '../utils/native';
import { consumeTopModalBackHandler } from '../utils/modalBackStack';

const DOUBLE_BACK_EXIT_WINDOW_MS = 2000;

/**
 * Shared double-back-to-exit handler with global toast prompt for Android hardware back button.
 */
function useDoubleBackExit(onFirstPress: () => void) {
  const lastBackPressRef = useRef<number>(0);

  return useCallback(() => {
    const now = Date.now();
    if (now - lastBackPressRef.current < DOUBLE_BACK_EXIT_WINDOW_MS) {
      CapApp.exitApp().catch(() => {
        // Safe no-op in non-native browser environments
      });
      return;
    }

    lastBackPressRef.current = now;
    triggerHaptic();
    onFirstPress();
  }, [onFirstPress]);
}

/**
 * Hardware back button handler while LockScreen or auth gate is active (never leaks routes).
 */
export const LockedBackButtonHandler: React.FC = () => {
  const { t } = useSettings();
  const { showToast } = useToast();

  const showPrompt = useCallback(() => {
    showToast(t('backExitPrompt'), { variant: 'info', durationMs: DOUBLE_BACK_EXIT_WINDOW_MS });
  }, [showToast, t]);

  const handleExitAttempt = useDoubleBackExit(showPrompt);

  useEffect(() => {
    let listenerHandle: { remove: () => Promise<void> } | null = null;
    CapApp.addListener('backButton', () => {
      handleExitAttempt();
    })
      .then((handle) => {
        listenerHandle = handle;
      })
      .catch(() => {});

    return () => {
      if (listenerHandle) listenerHandle.remove().catch(() => {});
    };
  }, [handleExitAttempt]);

  return null;
};

/**
 * Hardware back button handler for authenticated app routes and modals.
 */
export const BackButtonHandler: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { isOpen: isAcuteOpen, closeAcute } = useAcutePain();
  const { t } = useSettings();
  const { showToast } = useToast();

  const showPrompt = useCallback(() => {
    showToast(t('backExitPrompt'), { variant: 'info', durationMs: DOUBLE_BACK_EXIT_WINDOW_MS });
  }, [showToast, t]);

  const handleExitAttempt = useDoubleBackExit(showPrompt);

  useEffect(() => {
    let listenerHandle: { remove: () => Promise<void> } | null = null;
    CapApp.addListener('backButton', ({ canGoBack }) => {
      if (isAcuteOpen) {
        closeAcute();
        return;
      }

      if (consumeTopModalBackHandler()) {
        return;
      }

      if (location.pathname !== '/') {
        if (canGoBack) {
          navigate(-1);
        } else {
          navigate('/', { replace: true });
        }
        return;
      }

      handleExitAttempt();
    })
      .then((handle) => {
        listenerHandle = handle;
      })
      .catch(() => {});

    return () => {
      if (listenerHandle) listenerHandle.remove().catch(() => {});
    };
  }, [isAcuteOpen, closeAcute, location.pathname, navigate, handleExitAttempt]);

  return null;
};

export default BackButtonHandler;
