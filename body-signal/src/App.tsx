import React, { useEffect, useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import DashboardPage from './pages/Dashboard';
import EntryFormPage from './pages/EntryForm';
import SettingsPage from './pages/Settings';
import HistoryPage from './pages/History';
import DiagnosticsPage from './pages/DiagnosticsPage';
import ConditionDetailPage from './pages/ConditionDetail';
import BrandSplash from './components/BrandSplash';
import LockScreen from './components/LockScreen';
import AmbientBackdrop from './components/AmbientBackdrop';
import { PinModal } from './components/PinModal';
import DisclaimerModal from './components/DisclaimerModal';
import { Fingerprint, ShieldCheck } from 'lucide-react';
import { SettingsProvider, useSettings } from './context/SettingsContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { checkBiometricAvailability } from './utils/biometrics';
import { HealthProvider } from './context/HealthContext';

import { AcutePainProvider } from './context/AcutePainContext';
import DeepLinkHandler from './components/DeepLinkHandler';
import { BackButtonHandler, LockedBackButtonHandler } from './components/BackButtonHandler';

const UNLOCKED_SPLASH_MS = 720;

function readInitialLockAnimationPreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return false;
    }
    return window.localStorage?.getItem('bignal_ui_lock_anim') !== '0';
  } catch {
    return true;
  }
}

const AppContent: React.FC = () => {
  const {
    isAuthReady,
    isUnlocked,
    isPinSet,
    isDeviceCompromised,
    isIntegrityHardBlocked,
    deviceIntegrityReason,
    acknowledgeIntegrityRisk,
    isBiometricAvailable,
    isBiometricEnabled,
    setupNewPin,
    toggleBiometric,
  } = useAuth();
  const { settings, resolvedLanguage, isSettingsLoaded, acceptDisclaimer, t } = useSettings();
  const isEn = resolvedLanguage === 'en';
  const [lockAnimEnabledOnBoot] = useState<boolean>(() => readInitialLockAnimationPreference());
  const [showIntroLogo, setShowIntroLogo] = useState<boolean>(false);
  const [pendingOnboardingPin, setPendingOnboardingPin] = useState<string | null>(null);
  const [biometricPromptError, setBiometricPromptError] = useState('');
  const [isEnablingBiometric, setIsEnablingBiometric] = useState(false);

  const effectiveLockAnimation =
    (isSettingsLoaded ? settings.lockScreenAnimationEnabled !== false : lockAnimEnabledOnBoot) &&
    !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  // Wipe transient onboarding plaintext PIN immediately whenever app locks or backgrounds
  useEffect(() => {
    if (!isUnlocked && pendingOnboardingPin) {
      setPendingOnboardingPin(null);
    }
  }, [isUnlocked, pendingOnboardingPin]);

  useEffect(() => {
    if (!showIntroLogo || !isAuthReady) return;
    // When locked, hand off immediately to LockScreen so ONE single emblem performs the continuous morph.
    if (!isUnlocked || !effectiveLockAnimation) {
      setShowIntroLogo(false);
      return;
    }
    const doneTimer = window.setTimeout(() => {
      setShowIntroLogo(false);
    }, UNLOCKED_SPLASH_MS);
    return () => {
      window.clearTimeout(doneTimer);
    };
  }, [showIntroLogo, isAuthReady, isUnlocked, effectiveLockAnimation]);

  if (!isAuthReady) {
    return (
      <>
        <LockedBackButtonHandler />
        <BrandSplash statusText={isEn ? 'Checking security integrity...' : '보안 상태 확인 중...'} />
      </>
    );
  }

  if (isDeviceCompromised) {
    return (
      <>
        <LockedBackButtonHandler />
        <main
          data-theme-scope="dark"
          className="relative min-h-screen lock-ambient-shell text-white flex items-center justify-center p-6 overflow-hidden"
        >
          <AmbientBackdrop variant="lock" />
          <div className="relative z-10 w-full max-w-sm rounded-3xl lock-emblem-glass border border-rose-500/40 p-6 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300 text-2xl font-black">
              !
            </div>
            <h1 className="text-fluid-title font-bold text-rose-300">
              {isIntegrityHardBlocked
                ? isEn
                  ? 'Security Integrity Check Failed'
                  : '보안 환경 검증 실패'
                : isEn
                  ? 'Unverified OS / Rooted Environment'
                  : '비공식 OS / 루팅 환경 경고'}
            </h1>
            <p className="text-fluid-meta leading-relaxed text-slate-200">
              {deviceIntegrityReason ||
                (isEn
                  ? 'Rooted, custom ROM, or tampered environment detected.'
                  : '루팅 또는 커스텀 ROM 환경이 감지되었습니다.')}
            </p>
            <p className="text-fluid-meta text-slate-400">
              {isIntegrityHardBlocked
                ? isEn
                  ? 'Active runtime hooking or debugger attachment is blocked to protect sensitive health records.'
                  : '민감한 건강 기록 보호를 위해 런타임 후킹 또는 디버거가 연결된 환경에서는 실행할 수 없습니다.'
                : isEn
                  ? 'OS sandbox and hardware KeyStore guarantees are weaker on rooted or test-keys custom ROMs. Keep an encrypted age backup before proceeding.'
                  : '루팅 또는 test-keys 커스텀 ROM 환경에서는 OS 샌드박스·하드웨어 키스토어 보호 수준이 약화될 수 있습니다. 암호화(age) 백업을 별도 보관한 뒤 위험을 인지하고 계속 진행하세요.'}
            </p>
            {!isIntegrityHardBlocked && (
              <button
                type="button"
                onClick={acknowledgeIntegrityRisk}
                className="w-full min-h-[2.85rem] rounded-2xl bg-rose-600 hover:bg-rose-500 active:scale-[0.99] text-white font-bold text-xs transition px-4"
              >
                {isEn
                  ? 'I Understand the Risk — Continue Locally'
                  : '보안 위험을 이해했으며 계속 진행'}
              </button>
            )}
          </div>
        </main>
      </>
    );
  }

  if (showIntroLogo) {
    return (
      <>
        <LockedBackButtonHandler />
        <BrandSplash />
      </>
    );
  }

  if (!isUnlocked) {
    return (
      <>
        <LockedBackButtonHandler />
        <LockScreen introSplash={effectiveLockAnimation} />
      </>
    );
  }

  if (!isSettingsLoaded) {
    return (
      <>
        <LockedBackButtonHandler />
        <BrandSplash statusText={isEn ? 'Loading settings...' : '설정 불러오는 중...'} />
      </>
    );
  }

  if (!settings.disclaimerAcceptedAt) {
    return (
      <>
        <LockedBackButtonHandler />
        <DisclaimerModal mode="gate" onAccept={acceptDisclaimer} />
      </>
    );
  }

  if (!isPinSet) {
    return (
      <>
        <LockedBackButtonHandler />
        <PinModal
          isOpen={true}
          mode="set"
          required={true}
          title={isEn ? 'Set Mandatory 6-Digit Security PIN' : '초기 6자리 보안 PIN 설정'}
          confirmTitle={isEn ? 'Confirm Mandatory 6-Digit Security PIN' : '초기 6자리 보안 PIN 확인'}
          onSuccess={async (newPin) => {
            await setupNewPin(newPin);
            const bioReady =
              isBiometricAvailable || (await checkBiometricAvailability({ allowDeviceCredential: false }));
            if (bioReady && !isBiometricEnabled) {
              setBiometricPromptError('');
              setPendingOnboardingPin(newPin);
            }
          }}
          onCancel={() => {}}
        />
      </>
    );
  }

  if (pendingOnboardingPin) {
    return (
      <>
        <LockedBackButtonHandler />
        <main
          data-theme-scope="dark"
          className="relative min-h-screen lock-ambient-shell text-white flex items-center justify-center p-6 select-none overflow-hidden"
        >
          <AmbientBackdrop variant="lock" />
          <div className="relative z-10 w-full max-w-sm rounded-3xl lock-emblem-glass p-6 space-y-5">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-semantic-accent">
              <Fingerprint size={30} />
            </div>
            <div className="text-center space-y-2">
              <h1 className="text-fluid-title font-extrabold tracking-tight text-white">
                {t('onboardingBiometricTitle')}
              </h1>
              <p className="text-fluid-meta leading-relaxed text-slate-300">
                {t('onboardingBiometricDesc')}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--accent-soft)] p-3 flex items-center gap-2.5 text-fluid-meta font-semibold text-semantic-accent">
              <ShieldCheck size={16} className="shrink-0" />
              <span>{t('onboardingBiometricPinNote')}</span>
            </div>
            {biometricPromptError && (
              <p className="text-fluid-meta font-bold text-rose-400 text-center">{biometricPromptError}</p>
            )}
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={isEnablingBiometric}
                onClick={async () => {
                  setIsEnablingBiometric(true);
                  setBiometricPromptError('');
                  try {
                    const ok = await toggleBiometric(true, pendingOnboardingPin);
                    if (ok) {
                      setPendingOnboardingPin(null);
                    } else {
                      setBiometricPromptError(t('onboardingBiometricFailed'));
                    }
                  } finally {
                    setIsEnablingBiometric(false);
                  }
                }}
                className="ui-btn-primary w-full min-h-[3rem] rounded-2xl text-sm disabled:opacity-50"
              >
                {t('onboardingEnableBiometricBtn')}
              </button>
              <button
                type="button"
                disabled={isEnablingBiometric}
                onClick={() => setPendingOnboardingPin(null)}
                className="ui-btn-secondary w-full min-h-[2.75rem] rounded-2xl text-xs disabled:opacity-50"
              >
                {t('onboardingPinOnlyBtn')}
              </button>
            </div>
          </div>
        </main>
      </>
    );
  }

  return (
    <BrowserRouter>
      <AcutePainProvider>
        <DeepLinkHandler />
        <BackButtonHandler />
        <Routes>
          <Route element={<Layout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/acute" element={<DashboardPage />} />
            <Route path="/calendar" element={<HistoryPage initialTab="calendar" />} />
            <Route path="/diagnostics" element={<DiagnosticsPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/briefing" element={<Navigate to="/" replace />} />
            <Route path="/entry" element={<EntryFormPage />} />
            <Route path="/condition/:id" element={<ConditionDetailPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </AcutePainProvider>
    </BrowserRouter>
  );
};

export const App: React.FC = () => {
  return (
    <ToastProvider>
      <SettingsProvider>
        <AuthProvider>
          <HealthProvider>
            <AppContent />
          </HealthProvider>
        </AuthProvider>
      </SettingsProvider>
    </ToastProvider>
  );
};

export default App;
