import React, { useState, useEffect, useContext } from 'react';
import { createPortal } from 'react-dom';
import { ShieldCheck, Lock, Award, HeartPulse, Info, X, CheckCircle2, AlertTriangle } from 'lucide-react';
import { triggerHaptic } from '../utils/native';
import { SettingsContext } from '../context/SettingsContext';
import { useModalBackHandler } from '../utils/modalBackStack';

export const TrustBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const settingsCtx = useContext(SettingsContext);
  const isEn = settingsCtx?.resolvedLanguage === 'en';
  const [isOpen, setIsOpen] = useState(false);

  // Lock background document scrolling while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isOpen]);

  const handleOpen = () => {
    triggerHaptic();
    setIsOpen(true);
  };

  const handleClose = () => {
    triggerHaptic();
    setIsOpen(false);
  };

  useModalBackHandler(isOpen, handleClose);

  const modalContent = isOpen ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Security & Personal Health Record Standards' : '보안 및 자가 기록 기준 안내'}
      onClick={handleClose}
      className="fixed inset-0 z-[9998] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm touch-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-2xl space-y-3.5 max-h-[85vh] overflow-y-auto touch-pan-y"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-800 dark:text-slate-100">
                {isEn ? 'On-Device Security · Personal PHR Vault' : '온디바이스 보안 · 개인 건강기록 보관함'}
              </h3>
              <p className="text-[10px] text-slate-400">
                {isEn ? 'Encrypted locally with zero cloud uploads' : '외부 전송 없는 로컬 암호화 기록'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={isEn ? 'Close' : '닫기'}
            className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X size={18} />
          </button>
        </div>

        {/* Concise Trust Pillars */}
        <div className="space-y-2.5 text-xs">
          <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
            <Lock size={16} className="text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
            <div>
              <h4 className="font-bold text-slate-800 dark:text-slate-200">AES-GCM 256 · AndroidKeyStore</h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {isEn
                  ? 'Stored encrypted on-device without accounts or cloud, using a local SHA-256 hash chain to detect accidental corruption or tampering.'
                  : '계정·클라우드 없이 기기 내부에만 암호화 저장되며, 기기 내 데이터 손상·단편 변조 확인용 SHA-256 해시 체인을 적용합니다.'}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
            <Award size={16} className="text-teal-600 dark:text-teal-400 mt-0.5 shrink-0" />
            <div>
              <h4 className="font-bold text-slate-800 dark:text-slate-200">
                {isEn ? 'NRS · PQRST Self-Logging Scales' : 'NRS · PQRST 자가 기록 척도'}
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {isEn
                  ? 'Structures self-reported pain intensity (1–10), triggers, quality, radiation, and timing in a consistent personal log.'
                  : '통증 강도(1~10)와 유발·양상·방사·시간대 항목으로 개인 증상 기록을 체계적으로 정리합니다.'}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
            <HeartPulse size={16} className="text-slate-600 dark:text-slate-300 mt-0.5 shrink-0" />
            <div>
              <h4 className="font-bold text-slate-800 dark:text-slate-200">
                {isEn ? 'Encrypted Vault · Offline Backups' : '암호화 진료기록 보관 · 오프라인 백업'}
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {isEn
                  ? 'Stores EXIF-stripped medical receipts/photos locally and exports passphrase-encrypted AES-256 backup archives.'
                  : 'EXIF가 제거된 진료 영수증·서류 사진을 로컬 암호화 보관하고 암호화된 AES-256 백업 파일로 안전하게 이전할 수 있습니다.'}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800">
            <CheckCircle2 size={16} className="text-indigo-500 mt-0.5 shrink-0" />
            <div>
              <h4 className="font-bold text-slate-800 dark:text-slate-200">
                {isEn ? 'Screen Capture & Assist Blocked' : '화면 캡처 · AI 공유 차단'}
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {isEn
                  ? 'FLAG_SECURE and assistant screen-context blocking prevent accidental exposure.'
                  : 'FLAG_SECURE 및 어시스턴트 컨텍스트 차단이 적용되어 민감 정보가 노출되지 않습니다.'}
              </p>
            </div>
          </div>
        </div>

        {/* Medical Disclaimer */}
        <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
          <AlertTriangle size={15} className="text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
          <span>
            {isEn
              ? 'Body Signal is a non-medical personal health record (PHR) vault and does not diagnose, treat, or predict medical conditions. Seek emergency care for urgent symptoms.'
              : '본 앱은 비의료기기 개인 건강기록 보관·정리 도구이며 의학적 진단·치료·예후 예측을 제공하지 않습니다. 응급 증상 시 즉시 병원을 방문하세요.'}
          </span>
        </div>

        <button
          type="button"
          onClick={handleClose}
          className="w-full py-2.5 rounded-xl bg-teal-700 hover:bg-teal-600 text-white font-bold text-xs shadow-sm active:scale-98 transition-all"
        >
          {isEn ? 'OK' : '확인'}
        </button>
      </div>
    </div>
  ) : null;

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className={`flex items-center gap-1.5 rounded-full border transition-all active:scale-95 ${
          compact
            ? 'px-2.5 py-1 text-[10px] font-bold bg-teal-50/80 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800/60 text-teal-700 dark:text-teal-300'
            : 'w-full px-3 py-2 text-xs font-semibold bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 shadow-sm hover:border-teal-500'
        }`}
      >
        <ShieldCheck size={compact ? 12 : 14} className="text-teal-600 dark:text-teal-400 shrink-0" />
        <span className="truncate">
          {compact
            ? isEn
              ? 'Local Encrypted · PHR Vault'
              : '로컬 암호화 · 자가 기록 보관'
            : isEn
            ? 'On-Device Security · Personal PHR Vault'
            : '온디바이스 보안 · 개인 건강기록 보관함'}
        </span>
        <Info size={compact ? 11 : 13} className="text-slate-400 ml-auto shrink-0" />
      </button>

      {modalContent && typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent}
    </>
  );
};

export default TrustBadge;
