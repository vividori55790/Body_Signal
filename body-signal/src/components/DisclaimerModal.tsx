import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ShieldCheck,
  FileText,
  HardDrive,
  X,
  Check,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Activity,
  Lock,
  Palette,
  Moon,
} from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { ThemeAccentId } from '../types/health';
import { triggerHaptic } from '../utils/native';
import BrandLogo from './BrandLogo';
import AmbientBackdrop from './AmbientBackdrop';
import { useModalBackHandler } from '../utils/modalBackStack';

interface DisclaimerModalProps {
  mode?: 'gate' | 'view';
  acceptedAt?: string;
  onAccept?: () => Promise<void> | void;
  onClose?: () => void;
}

interface FirstLaunchWelcomeProps {
  isEn: boolean;
  onToggleLang: () => void;
  onContinue: () => void;
}

const ACCENT_SWATCHES: ReadonlyArray<{
  id: ThemeAccentId;
  swatch: string;
  ko: string;
  en: string;
}> = [
  { id: 'emerald', swatch: '#059669', ko: '에메랄드', en: 'Emerald' },
  { id: 'teal', swatch: '#0d9488', ko: '틸', en: 'Teal' },
  { id: 'blue', swatch: '#2563eb', ko: '블루', en: 'Blue' },
  { id: 'indigo', swatch: '#4f46e5', ko: '인디고', en: 'Indigo' },
  { id: 'rose', swatch: '#e11d48', ko: '로즈', en: 'Rose' },
  { id: 'amber', swatch: '#d97706', ko: '앰버', en: 'Amber' },
];

const FirstLaunchWelcome: React.FC<FirstLaunchWelcomeProps> = ({
  isEn,
  onToggleLang,
  onContinue,
}) => {
  const { settings, setTheme, setThemeAccent } = useSettings();

  const pillars = [
    {
      icon: Lock,
      title: isEn ? '100% On-Device AES-256 Vault' : '100% 기기 내 AES-256 암호화 금고',
      desc: isEn
        ? 'Zero cloud servers and zero internet permission on Android. Logs, photos, and keys stay encrypted only on your device.'
        : '외부 서버 전송 없이 모든 통증·투약·진단서 기록이 PBKDF2 600k + AES-256으로 기기 내부에만 암호화 저장됩니다.',
    },
    {
      icon: Activity,
      title: isEn ? 'Visual Symptom & Medication Timeline' : '질병·증상·투약 직관 타임라인',
      desc: isEn
        ? 'Log intensity, body regions, triggers, and medication stock in seconds and review trends cleanly.'
        : '통증 강도, 부위, 유발 요인, 복용 약 잔량을 빠르게 기록하고 경과 추이를 한눈에 확인하세요.',
    },
    {
      icon: FileText,
      title: isEn ? 'Encrypted Records & Claim Tracker' : '진단서 암호화 보관 · 실손 기한 체크',
      desc: isEn
        ? 'Strip photo EXIF metadata automatically and track personal indemnity claim windows offline.'
        : '진단서·영수증 사진의 위치/기기 메타데이터(EXIF)를 제거해 암호화 보관하고 청구 기한을 오프라인으로 참고하세요.',
    },
  ];

  return (
    <div
      data-testid="first-launch-welcome"
      className="fixed inset-0 z-[9998] flex flex-col app-ambient-shell text-slate-800 dark:text-slate-100 overflow-hidden"
    >
      <AmbientBackdrop />

      {/* Top Glass Header */}
      <header
        className="relative z-10 px-4 sm:px-5 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-3 border-b"
        style={{
          background: 'var(--glass-bg)',
          borderColor: 'var(--glass-border)',
          backdropFilter: 'var(--glass-blur)',
          WebkitBackdropFilter: 'var(--glass-blur)',
        }}
      >
        <div className="max-w-xl mx-auto flex items-center justify-between gap-2">
          <span className="ui-pill min-h-[1.85rem] bg-semantic-accent-soft text-semantic-accent border-semantic-accent">
            <Sparkles size={12} className="shrink-0" />
            <span>{isEn ? 'Step 1 of 2 · Welcome' : '1 / 2 · 시작 설정'}</span>
          </span>

          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              onToggleLang();
            }}
            className="ui-pill min-h-[1.85rem] font-bold text-slate-700 dark:text-slate-200 hover:border-[var(--accent-ring)]"
          >
            {isEn ? '한국어' : 'EN'}
          </button>
        </div>
      </header>

      {/* Scrollable Glass Showcase + Theme/Accent Setup */}
      <div className="relative z-10 flex-1 overflow-y-auto px-4 sm:px-5 py-6">
        <div className="max-w-xl mx-auto space-y-5">
          {/* Hero Glass Stage */}
          <section className="flex flex-col items-center text-center pt-2 pb-1">
            <div className="relative flex items-center justify-center mb-4">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-5 rounded-full bg-[var(--accent-soft)] blur-2xl opacity-85"
              />
              <div className="relative flex h-24 w-24 items-center justify-center rounded-[1.85rem] surface-card-elevated">
                <BrandLogo size={68} showFrame={false} className="relative" />
              </div>
            </div>

            <h1 className="text-2xl font-black tracking-[0.2em] text-slate-900 dark:text-white">
              BIGNAL
            </h1>
            <p className="mt-1.5 text-fluid-section font-extrabold text-semantic-accent">
              {isEn
                ? 'Your Private Encrypted Health Signal Vault'
                : '내 몸의 신호를 지키는 온디바이스 암호화 건강 금고'}
            </p>
            <p className="mt-1 max-w-sm text-fluid-meta leading-relaxed text-slate-600 dark:text-slate-300/90">
              {isEn
                ? 'Choose your theme and accent color before reviewing the safety notice and setting your vault PIN.'
                : '시작 전 화면 스타일과 강조색을 고른 뒤, 안전 고지 확인과 암호화 잠금 PIN 설정으로 이어집니다.'}
            </p>
          </section>

          {/* Theme & Accent Glass Card */}
          <section className="surface-card-elevated rounded-2xl p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <Moon size={16} className="text-semantic-accent shrink-0" />
                <span className="text-fluid-body font-extrabold">
                  {isEn ? 'Display Theme' : '화면 테마'}
                </span>
              </div>
              <div className="ui-segmented flex gap-0.5">
                {(
                  [
                    { id: 'system', ko: '시스템', en: 'System' },
                    { id: 'dark', ko: '다크', en: 'Dark' },
                    { id: 'light', ko: '라이트', en: 'Light' },
                  ] as const
                ).map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => {
                      triggerHaptic();
                      setTheme(th.id);
                    }}
                    className={`ui-segmented-btn min-h-[2rem] px-2.5 ${
                      settings.theme === th.id ? 'ui-segmented-btn-active' : ''
                    }`}
                  >
                    {isEn ? th.en : th.ko}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-semantic-subtle space-y-2">
              <div className="flex items-center gap-2">
                <Palette size={15} className="text-semantic-accent shrink-0" />
                <span className="text-fluid-meta font-bold text-slate-600 dark:text-slate-300">
                  {isEn ? 'Ambient Accent Color' : '앰비언트 강조색'}
                </span>
              </div>
              <div className="auto-grid-3">
                {ACCENT_SWATCHES.map((opt) => {
                  const active = (settings.themeAccent || 'emerald') === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic();
                        setThemeAccent(opt.id);
                      }}
                      className={`ui-glass-chip justify-start ${
                        active
                          ? '!bg-[var(--accent-soft)] !border-[var(--accent-ring)] text-semantic-accent'
                          : ''
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full shrink-0 ring-2 ring-white/70 dark:ring-slate-900/70"
                        style={{ backgroundColor: opt.swatch }}
                      />
                      <span>{isEn ? opt.en : opt.ko}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Core Pillars */}
          <section className="space-y-2.5">
            {pillars.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="surface-card-default rounded-2xl p-3.5 flex items-start gap-3"
                >
                  <div className="p-2 rounded-xl bg-semantic-accent-soft text-semantic-accent shrink-0">
                    <Icon size={16} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-fluid-body font-extrabold text-slate-800 dark:text-slate-100">
                      {item.title}
                    </h3>
                    <p className="mt-0.5 text-fluid-meta leading-relaxed text-slate-600 dark:text-slate-300/85">
                      {item.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </section>
        </div>
      </div>

      {/* Bottom Glass CTA Bar */}
      <footer
        className="relative z-10 border-t px-4 sm:px-5 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom,0px))]"
        style={{
          background: 'var(--glass-bg)',
          borderColor: 'var(--glass-border)',
          backdropFilter: 'var(--glass-blur)',
          WebkitBackdropFilter: 'var(--glass-blur)',
        }}
      >
        <div className="max-w-xl mx-auto">
          <button
            type="button"
            data-testid="first-launch-next"
            onClick={() => {
              triggerHaptic();
              onContinue();
            }}
            className="ui-btn-primary w-full min-h-[3.1rem] rounded-2xl text-sm flex items-center justify-center gap-2"
          >
            <span>
              {isEn ? 'Next: Review Safety Notice & Start' : '다음: 안전 고지 확인 후 시작하기'}
            </span>
            <ArrowRight size={16} />
          </button>
        </div>
      </footer>
    </div>
  );
};

export const DisclaimerModal: React.FC<DisclaimerModalProps> = ({
  mode = 'gate',
  acceptedAt,
  onAccept,
  onClose,
}) => {
  const { resolvedLanguage, setLanguage } = useSettings();
  const [step, setStep] = useState<'welcome' | 'terms'>(mode === 'gate' ? 'welcome' : 'terms');
  const [checked, setChecked] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isEn = resolvedLanguage === 'en';

  useModalBackHandler(mode === 'view' && Boolean(onClose), () => {
    onClose?.();
  });

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const handleConfirm = async () => {
    if (!checked || isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onAccept?.();
    } finally {
      setIsSubmitting(false);
    }
  };

  if (mode === 'gate' && step === 'welcome') {
    return (
      <FirstLaunchWelcome
        isEn={isEn}
        onToggleLang={() => setLanguage(isEn ? 'ko' : 'en')}
        onContinue={() => setStep('terms')}
      />
    );
  }

  const formattedDate = acceptedAt
    ? new Date(acceptedAt).toLocaleString(isEn ? 'en-US' : 'ko-KR')
    : null;

  const content = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Medical & Privacy Disclaimer' : '면책조항 및 이용 안내'}
      className="fixed inset-0 z-[9998] flex flex-col app-ambient-shell text-slate-800 dark:text-slate-100 overflow-hidden"
    >
      <AmbientBackdrop />

      {/* Top Glass Header */}
      <header
        className="relative z-10 border-b px-4 sm:px-5 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-3.5"
        style={{
          background: 'var(--glass-bg)',
          borderColor: 'var(--glass-border)',
          backdropFilter: 'var(--glass-blur)',
          WebkitBackdropFilter: 'var(--glass-blur)',
        }}
      >
        <div className="max-w-xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {mode === 'gate' && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic();
                  setStep('welcome');
                }}
                className="ui-pill min-h-[2rem] px-2 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shrink-0"
                aria-label={isEn ? 'Back to welcome setup' : '이전 꾸미기 화면으로'}
              >
                <ArrowLeft size={16} />
              </button>
            )}
            <div className="flex h-9 w-9 items-center justify-center rounded-xl surface-card-default shrink-0">
              <BrandLogo size={26} showFrame={false} />
            </div>
            <div className="min-w-0">
              <h1 className="text-fluid-section font-black tracking-tight truncate">
                {isEn ? 'Disclaimer & Terms of Use' : '면책조항 및 이용 안내'}
              </h1>
              <p className="text-fluid-meta text-slate-500 dark:text-slate-400">
                {mode === 'gate'
                  ? isEn
                    ? 'Step 2 of 2 · Required before first use'
                    : '2 / 2 · 최초 사용 전 필수 확인 사항'
                  : isEn
                  ? 'Required before first use'
                  : '최초 사용 전 필수 확인 사항'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                triggerHaptic();
                setLanguage(isEn ? 'ko' : 'en');
              }}
              className="ui-pill min-h-[1.85rem] font-bold text-slate-700 dark:text-slate-200"
            >
              {isEn ? '한국어' : 'EN'}
            </button>
            {mode === 'view' && onClose && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic();
                  onClose();
                }}
                className="ui-pill min-h-[2rem] px-2 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                aria-label={isEn ? 'Close' : '닫기'}
              >
                <X size={18} />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Scrollable Legal & Safety Glass Cards */}
      <div className="relative z-10 flex-1 overflow-y-auto px-4 sm:px-5 py-5 space-y-3 max-w-xl w-full mx-auto">
        <div className="ui-glass-warn rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-fluid-body font-extrabold text-amber-800 dark:text-amber-300">
            <AlertTriangle size={16} className="shrink-0" />
            <span>
              {isEn
                ? '1. Not Medical Advice or Diagnosis'
                : '1. 의료 행위 및 의학적 진단 대체 불가'}
            </span>
          </div>
          <p className="text-fluid-meta leading-relaxed text-slate-700 dark:text-slate-200/90">
            {isEn
              ? 'Body Signal (Bignal) is a personal health-logging and consultation-aid tool. Recorded pain trends, department groupings, summaries, and optional local AI outputs do not constitute medical diagnosis, prescriptions, or treatment decisions.'
              : 'Body Signal(Bignal)은 개인 건강 기록 및 진료 보조 도구입니다. 앱에 표시되는 통증 추이, 진료과 분류, 요약 리포트 및 실험실 로컬 AI 출력은 의학적 진단·처방·치료 결정을 대체할 수 없습니다.'}
          </p>
        </div>

        <div className="ui-glass-danger rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-fluid-body font-extrabold text-rose-700 dark:text-rose-300">
            <AlertTriangle size={16} className="shrink-0" />
            <span>{isEn ? '2. Emergency Situations' : '2. 응급 상황 대처'}</span>
          </div>
          <p className="text-fluid-meta leading-relaxed text-slate-700 dark:text-slate-200/90">
            {isEn
              ? 'Do not rely on this app during medical emergencies (severe chest pain, paralysis, breathing difficulty, high fever, or loss of consciousness). Seek immediate emergency care or call local emergency services.'
              : '극심한 흉통, 감각·운동 마비, 호흡곤란, 의식 저하 등 응급 징후가 발생할 경우 앱 기록에 의존하지 말고 즉시 119 또는 가까운 응급 의료기관을 방문하세요.'}
          </p>
        </div>

        <div className="surface-card-default rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-fluid-body font-extrabold text-semantic-accent">
            <HardDrive size={16} className="shrink-0" />
            <span>
              {isEn
                ? '3. On-Device Storage & User Backup Responsibility'
                : '3. 100% 기기 내 저장 및 백업 관리 책임'}
            </span>
          </div>
          <p className="text-fluid-meta leading-relaxed text-slate-600 dark:text-slate-300">
            {isEn
              ? 'All logs, PIN/passphrase secrets, and diagnostic photos stay strictly on your device with AES-256 encryption (hardware-bound on Android) and zero cloud servers. If the app is uninstalled, the device is reset/lost, or your PIN/2FA recovery codes are forgotten, the developer cannot recover your data. Maintain encrypted backups regularly.'
              : '모든 통증 기록, 진단서·영수증 사진, PIN·2FA 정보는 외부 서버 전송 없이 기기 내부에만 AES-256 암호화(Android 하드웨어 키스토어 결합)로 저장됩니다. 앱 삭제, 기기 초기화·분실, PIN/암호문 또는 TOTP 복구 코드 분실 시 개발자도 복구할 수 없으므로 암호화 백업을 직접 보관하셔야 합니다.'}
          </p>
        </div>

        <div className="surface-card-default rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-fluid-body font-extrabold text-slate-800 dark:text-slate-100">
            <FileText size={16} className="shrink-0 text-semantic-accent" />
            <span>
              {isEn
                ? '4. Claim Deadlines & Warranty Disclaimer (GPL-3.0)'
                : '4. 실손보험 기한 안내 및 무보증 고지 (GPL-3.0)'}
            </span>
          </div>
          <p className="text-fluid-meta leading-relaxed text-slate-600 dark:text-slate-300">
            {isEn
              ? 'Indemnity claim deadline calculations are general informational estimates and vary by policy terms and insurer review. This open-source software (GPL-3.0-only) is provided "AS IS" without warranty of any kind.'
              : '실손보험 청구 기한 안내는 일반적인 참고 기준이며 실제 보상 여부와 기한은 가입 약관 및 보험사 심사에 따릅니다. 본 오픈소스 소프트웨어(GPL-3.0-only)는 법률이 허용하는 범위 내에서 명시적·묵시적 보증 없이 현 상태 그대로 제공됩니다.'}
          </p>
        </div>

        <div className="surface-card-default rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-fluid-body font-extrabold text-slate-800 dark:text-slate-100">
            <ShieldCheck size={16} className="shrink-0 text-semantic-accent" />
            <span>
              {isEn
                ? '5. AI-Assisted Development, Verification & TEE Guidance'
                : '5. AI 활용 개발·보안 검증 방식 및 TEE 격리 안내'}
            </span>
          </div>
          <p className="text-fluid-meta leading-relaxed text-slate-600 dark:text-slate-300">
            {isEn
              ? 'This open-source app is built and verified by a solo developer with AI tool assistance (the Android APK runs 100% offline with zero external AI or cloud network traffic at runtime). Security is checked via OWASP MASVS reviews, Semgrep/mobsfscan/Androguard binary scans, fast-check property-based fuzzing, and live Android 14 KeyMint/WebView instrumentation tests, but has not undergone an independent third-party human security audit.'
              : '본 앱은 1인 개발자가 AI 도구의 보조를 받아 설계·개발·검증한 오픈소스 프로젝트입니다(Android APK는 실행 중 외부 AI·클라우드 서버와 일절 통신하지 않습니다). OWASP MASVS 점검, Semgrep·mobsfscan·Androguard 바이너리 감사, fast-check 속성 기반 퍼징, Android 14 KeyMint·WebView 실증 테스트로 검증했으나 독립 제3자 보안 기관의 인적 감사는 받지 않았습니다.'}
          </p>
          <p className="text-fluid-meta leading-relaxed text-slate-600 dark:text-slate-300">
            {isEn
              ? 'To maximize protection beyond a user-space app\'s limits, keep your bootloader locked, enable an OS lock screen (activates hardware TEE/StrongBox AndroidKeyStore protection), use a trusted offline keyboard, and consider isolating this app inside Samsung Knox Secure Folder, Android 15+ Private Space, a Work Profile, or GrapheneOS.'
              : '단일 앱의 구조적 한계(루팅·OS 침해·메모리 잔존 등)를 넘어 보안을 극대화하려면, 부트로더 잠금과 OS 화면 잠금(하드웨어 TEE/StrongBox AndroidKeyStore 보호 활성화)을 유지하고 신뢰할 수 있는 오프라인 키보드를 사용하며, 삼성 Knox 보안 폴더·Android 15+ 비공개 공간·업무 프로필 또는 GrapheneOS 같은 각 기기의 TEE·OS 격리 솔루션과 함께 사용하는 것을 권장합니다.'}
          </p>
        </div>

        {mode === 'view' && formattedDate && (
          <div className="surface-card-default rounded-xl border-semantic-accent bg-semantic-accent-soft px-3.5 py-2.5 flex items-center gap-2 text-fluid-meta font-bold text-semantic-accent">
            <ShieldCheck size={15} className="shrink-0" />
            <span>
              {isEn ? `Accepted on: ${formattedDate}` : `동의 완료 일시: ${formattedDate}`}
            </span>
          </div>
        )}
      </div>

      {/* Bottom Glass Agreement Footer */}
      <footer
        className="relative z-10 border-t px-4 sm:px-5 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom,0px))]"
        style={{
          background: 'var(--glass-bg)',
          borderColor: 'var(--glass-border)',
          backdropFilter: 'var(--glass-blur)',
          WebkitBackdropFilter: 'var(--glass-blur)',
        }}
      >
        <div className="max-w-xl mx-auto space-y-3">
          {mode === 'gate' ? (
            <>
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => {
                    triggerHaptic();
                    setChecked(e.target.checked);
                  }}
                  className="mt-0.5 h-5 w-5 accent-[var(--accent)] rounded shrink-0 cursor-pointer"
                />
                <span className="text-fluid-meta font-semibold text-slate-700 dark:text-slate-200 leading-relaxed">
                  {isEn
                    ? 'I have read and agree to the medical disclaimer, local data responsibility, and terms of use above.'
                    : '위 의료 면책조항, 기기 내 데이터/백업 관리 책임 및 이용 안내를 모두 읽고 동의합니다.'}
                </span>
              </label>

              <button
                type="button"
                disabled={!checked || isSubmitting}
                onClick={handleConfirm}
                className="ui-btn-primary w-full min-h-[3.1rem] rounded-2xl text-sm flex items-center justify-center gap-2 disabled:opacity-40"
              >
                <Check size={16} />
                {isEn ? 'Agree and Start Bignal' : '동의하고 Bignal 시작하기'}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                triggerHaptic();
                onClose?.();
              }}
              className="ui-btn-secondary w-full min-h-[2.85rem] rounded-2xl text-xs font-bold"
            >
              {isEn ? 'Close' : '닫기'}
            </button>
          )}
        </div>
      </footer>
    </div>
  );

  if (mode === 'view' && typeof document !== 'undefined') {
    return createPortal(content, document.body);
  }
  return content;
};

export default DisclaimerModal;
