import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { useSettings } from '../context/SettingsContext';
import { useHealth } from '../context/HealthContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../utils/errors';
import {
  Shield,
  ShieldCheck,
  Bell,
  Moon,
  Palette,
  Lock,
  Globe,
  Download,
  Upload,
  FileSpreadsheet,
  Trash2,
  Pill,
  Plus,
  X,
  Vibrate,
  ChevronRight,
  Bot,
  RefreshCw,
  Server,
  AlertCircle,
  Fingerprint,
  KeyRound,
  Copy,
  EyeOff,
  Sliders,
  Database,
  Sparkles,
} from 'lucide-react';
import BrandLogo, { LOGO_VARIANT_OPTIONS } from '../components/BrandLogo';
import { PinModal } from '../components/PinModal';
import DisclaimerModal from '../components/DisclaimerModal';
import TrustBadge from '../components/TrustBadge';
import { useAuthorizedDelete } from '../components/DeleteAuthModal';
import { ThemeAccentId, VisualQualityPreference } from '../types/health';
import { PageShell, SurfaceCard } from '../components/ui';
import { triggerHaptic } from '../utils/native';
import { formatMedicationPreset } from '../utils/medication';
import { testLocalLlmConnection, isOnDeviceLlmEndpoint } from '../utils/localLlm';
import {
  encryptBackupWithPassphrase,
  decryptBackupWithPassphrase,
  inspectBackupEnvelope,
  MAX_BACKUP_FILE_BYTES,
  sanitizeDangerousJsonKeys,
} from '../utils/crypto';
import {
  buildPlaintextVaultJson,
  decryptVaultFromAge,
  encryptVaultToAge,
  isAgeEncryptedBytes,
} from '../utils/ageVault';
import { CURRENT_SCHEMA_VERSION } from '../types/health';
import { toLocalYmd } from '../utils/dateUtils';
import {
  generateTotpSecret,
  buildOtpAuthUri,
  generateRecoveryCodes,
  verifyTotpCodeWithStep,
} from '../utils/totp';
import { copySensitiveText } from '../utils/clipboard';
import SecureAuth, { KeySecurityLevel, isNativeAndroidSecureAuth } from '../utils/secureAuthBridge';
import { saveExportedFile } from '../utils/fileExport';
import { useModalBackHandler } from '../utils/modalBackStack';
import { clearEncryptedEntryDraft } from '../utils/entryDraftVault';
import { VaultSecretMode } from '../utils/storage';

type SettingsSection = 'root' | 'general' | 'security' | 'presets' | 'data' | 'labs';

export const SettingsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const secParam = searchParams.get('sec');
  const activeSection: SettingsSection =
    secParam === 'general' ||
    secParam === 'security' ||
    secParam === 'presets' ||
    secParam === 'data' ||
    secParam === 'labs'
      ? secParam
      : 'root';

  const openSection = (sec: SettingsSection) => {
    triggerHaptic();
    if (sec === 'root') {
      setSearchParams({}, { replace: false });
    } else {
      setSearchParams({ sec }, { replace: false });
    }
  };

  const {
    settings,
    resolvedLanguage,
    resolvedVisualQuality,
    t,
    setLanguage,
    setTheme,
    setThemeAccent,
    setVisualQuality,
    setHaptics,
    setLockScreenAnimation,
    setQuickSos,
    setShowDiagnosticsTab,
    setDefaultQuickLoggerOpen,
    setDefaultBodyMapOpen,
    addMedicationPreset,
    removeMedicationPreset,
    reloadSettings,
    updateLocalLlm,
  } = useSettings();

  const {
    conditions,
    logs,
    storageReport,
    exportFullBackupBundle,
    importBackupJson,
    resetData,
  } = useHealth();
  const {
    isPinSet,
    pinLengthHint,
    secretMode,
    isHardwareBound,
    kdfIterations,
    isOsCredentialOnly,
    setupNewPin,
    isBiometricAvailable,
    isBiometricEnabled,
    toggleBiometric,
    isTotpEnabled,
    enableTotp,
    disableTotp,
    unlockApp,
    beginExternalPickerGrace,
    endExternalPickerGrace,
  } = useAuth();
  const isNativeAndroid = isNativeAndroidSecureAuth();
  const { requestAuthorizedDelete, authModal: deleteAuthModal } = useAuthorizedDelete();
  const [keySecurityLevel, setKeySecurityLevel] = useState<KeySecurityLevel | null>(null);

  // Modals state
  const [pinModalMode, setPinModalMode] = useState<'set' | 'change' | 'unlock' | null>(null);
  const [pinTargetSecretMode, setPinTargetSecretMode] = useState<VaultSecretMode>('pin6');
  const [pendingSecurityAction, setPendingSecurityAction] = useState<
    'toggleBiometric' | 'changePin' | 'switchPassphrase' | 'enableTotp' | 'disableTotp' | null
  >(null);
  const [osRecoveryPinModal, setOsRecoveryPinModal] = useState<string | null>(null);
  const [csvWarningModalOpen, setCsvWarningModalOpen] = useState(false);
  const [totpDisableModalOpen, setTotpDisableModalOpen] = useState(false);
  const [totpDisableCode, setTotpDisableCode] = useState('');
  const [totpDisableError, setTotpDisableError] = useState('');
  const [newMedName, setNewMedName] = useState('');
  const [showAddMed, setShowAddMed] = useState(false);

  // TOTP 2FA Modal State
  const [totpModalOpen, setTotpModalOpen] = useState(false);
  const [totpSecret, setTotpSecret] = useState('');
  const [totpRecoveryCodes, setTotpRecoveryCodes] = useState<string[]>([]);
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [totpSetupError, setTotpSetupError] = useState('');

  // Local LLM State
  const [isTestingLlm, setIsTestingLlm] = useState(false);
  const [llmTestStatus, setLlmTestStatus] = useState<{ success: boolean; msg: string } | null>(null);

  // Encrypted Backup Modal State
  const [backupModalMode, setBackupModalMode] = useState<'export' | 'importDecrypt' | 'importPreview' | null>(null);
  const [showDisclaimerModal, setShowDisclaimerModal] = useState(false);
  const [showLicenseModal, setShowLicenseModal] = useState(false);
  const [licenseNoticesText, setLicenseNoticesText] = useState<string>('');
  const [licenseNoticesLoading, setLicenseNoticesLoading] = useState(false);
  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [backupPassphraseConfirm, setBackupPassphraseConfirm] = useState('');
  const [backupError, setBackupError] = useState('');
  const [backupExportFormat, setBackupExportFormat] = useState<'age-binary' | 'age-armored' | 'legacy-v2'>('age-binary');
  const [isExportingBackup, setIsExportingBackup] = useState(false);
  const [pendingImportRaw, setPendingImportRaw] = useState('');
  const [pendingImportBytes, setPendingImportBytes] = useState<Uint8Array | null>(null);
  const [pendingImportKind, setPendingImportKind] = useState<'age' | 'legacy' | null>(null);
  const [importPreviewData, setImportPreviewData] = useState<{
    jsonStr: string;
    conditionsCount: number;
    logsCount: number;
    diaryCount: number;
    diagnosticsCount: number;
    mediaCount: number;
    hasSettings: boolean;
    formatLabel: string;
    isEncrypted: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isNativeAndroid || activeSection !== 'security') return;
    let active = true;
    SecureAuth.getKeySecurityInfo()
      .then((info) => {
        if (active && info?.securityLevel) {
          setKeySecurityLevel(info.securityLevel);
        }
      })
      .catch(() => {
        if (active) setKeySecurityLevel('unknown');
      });
    return () => {
      active = false;
    };
  }, [isNativeAndroid, activeSection, isHardwareBound]);

  // Lock background scroll whenever any modal is open
  useEffect(() => {
    if (
      !totpModalOpen &&
      !backupModalMode &&
      !totpDisableModalOpen &&
      !osRecoveryPinModal &&
      !csvWarningModalOpen &&
      !showLicenseModal
    ) {
      return;
    }
    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevHtml;
    };
  }, [totpModalOpen, backupModalMode, totpDisableModalOpen, osRecoveryPinModal, csvWarningModalOpen, showLicenseModal]);

  const handleOpenLicenseModal = async () => {
    triggerHaptic();
    setShowLicenseModal(true);
    if (licenseNoticesText) return;
    setLicenseNoticesLoading(true);
    try {
      const res = await fetch('./THIRD_PARTY_NOTICES.txt');
      if (res.ok) {
        const text = await res.text();
        setLicenseNoticesText(text);
      } else {
        setLicenseNoticesText(
          'Body Signal is licensed under GPL-3.0-only.\nCorresponding Source: https://github.com/vividori55790/Body_Signal'
        );
      }
    } catch {
      setLicenseNoticesText(
        'Body Signal is licensed under GPL-3.0-only.\nCorresponding Source: https://github.com/vividori55790/Body_Signal'
      );
    } finally {
      setLicenseNoticesLoading(false);
    }
  };

  const isEn = resolvedLanguage === 'en';
  const { showToast: pushToast } = useToast();
  const showToast = (msg: string) => {
    pushToast(msg, { variant: 'success', durationMs: 3000 });
  };

  const handleTestLlm = async () => {
    triggerHaptic();
    setIsTestingLlm(true);
    setLlmTestStatus(null);
    const result = await testLocalLlmConnection(settings.localLlm);
    setIsTestingLlm(false);
    setLlmTestStatus({
      success: result.success,
      msg: result.message,
    });
    if (result.success) {
      triggerHaptic();
    }
  };

  const handleChangePin = (targetMode: VaultSecretMode = 'pin6') => {
    triggerHaptic();
    setPinTargetSecretMode(targetMode);
    setPendingSecurityAction(targetMode === 'passphrase' ? 'switchPassphrase' : 'changePin');
    setPinModalMode('unlock');
  };

  const handleToggleBiometric = async () => {
    triggerHaptic();
    if (!isPinSet) {
      showToast(
        isEn
          ? 'Please set an app lock PIN before enabling biometrics.'
          : '생체인증을 등록하려면 먼저 앱 잠금 PIN을 설정해야 합니다.'
      );
      setPinTargetSecretMode('pin6');
      setPinModalMode('set');
      return;
    }
    setPendingSecurityAction('toggleBiometric');
    setPinModalMode('unlock');
  };

  const closeTotpSetupModal = () => {
    setTotpModalOpen(false);
    setTotpSecret('');
    setTotpRecoveryCodes([]);
    setTotpVerifyCode('');
    setTotpSetupError('');
  };

  const handleToggleTotp = () => {
    triggerHaptic();
    if (!isPinSet) {
      showToast(
        isEn ? 'Enable App Lock first before setting up 2FA.' : '2단계 인증을 사용하려면 먼저 앱 잠금을 활성화하세요.'
      );
      return;
    }
    if (isTotpEnabled) {
      setPendingSecurityAction('disableTotp');
      setPinModalMode('unlock');
      return;
    }
    // Require primary credential re-verification before exposing new TOTP seed/recovery codes
    setPendingSecurityAction('enableTotp');
    setPinModalMode('unlock');
  };

  const confirmEnableTotp = async () => {
    const { matched, matchedStep } = await verifyTotpCodeWithStep(totpSecret, totpVerifyCode);
    if (!matched) {
      setTotpSetupError(
        isEn ? 'The 6-digit authenticator code does not match.' : '인증 앱의 6자리 코드가 일치하지 않습니다.'
      );
      return;
    }
    await enableTotp(totpSecret, totpRecoveryCodes, matchedStep ?? undefined);
    closeTotpSetupModal();
    showToast(isEn ? 'Two-Factor Authentication (TOTP 2FA) enabled.' : '2단계 인증(TOTP 2FA)이 활성화되었습니다.');
  };

  const resetBackupModal = () => {
    setBackupModalMode(null);
    setBackupPassphrase('');
    setBackupPassphraseConfirm('');
    setBackupError('');
    setIsExportingBackup(false);
    setPendingImportRaw('');
    setPendingImportBytes(null);
    setPendingImportKind(null);
    setImportPreviewData(null);
  };

  const handleExportJson = () => {
    triggerHaptic();
    setBackupPassphrase('');
    setBackupPassphraseConfirm('');
    setBackupError('');
    setBackupModalMode('export');
  };

  const confirmEncryptedExport = async () => {
    if (backupPassphrase.length < 10) {
      setBackupError(
        isEn
          ? 'Backup passphrase must be at least 10 characters for offline brute-force protection.'
          : '오프라인 암호 해독 방어를 위해 백업 암호는 최소 10자 이상이어야 합니다.'
      );
      return;
    }
    const backupClasses =
      Number(/[a-zA-Z]/.test(backupPassphrase)) +
      Number(/\d/.test(backupPassphrase)) +
      Number(/[^a-zA-Z0-9\s]/.test(backupPassphrase));
    if (backupClasses < 2) {
      setBackupError(
        isEn
          ? 'Combine at least 2 of letters, numbers, and symbols for backup security.'
          : '백업 보안을 위해 영문, 숫자, 특수문자 중 2가지 이상을 조합해 주세요.'
      );
      return;
    }
    if (backupPassphrase !== backupPassphraseConfirm) {
      setBackupError(isEn ? 'Passphrases do not match.' : '입력한 두 암호가 일치하지 않습니다.');
      return;
    }
    try {
      setIsExportingBackup(true);
      setBackupError('');
      triggerHaptic();
      const { payloadJson, media, settings: currentSettings } = await exportFullBackupBundle();
      const ymd = toLocalYmd(new Date());

      if (backupExportFormat === 'legacy-v2') {
        const encryptedContent = await encryptBackupWithPassphrase(payloadJson, backupPassphrase, {
          format: 'v2',
          schemaVersion: CURRENT_SCHEMA_VERSION,
          settings: currentSettings,
          media,
        });
        const saveRes = await saveExportedFile({
          fileName: `body-signal-encrypted-backup-${ymd}.json`,
          mimeType: 'application/json',
          bytes: new TextEncoder().encode(encryptedContent),
          beginGrace: beginExternalPickerGrace,
          endGrace: endExternalPickerGrace,
        });
        if (saveRes.cancelled) {
          setIsExportingBackup(false);
          showToast(
            isEn ? 'Export canceled. No file was saved.' : '저장이 취소되어 파일이 저장되지 않았습니다.'
          );
          return;
        }
        if (!saveRes.saved) {
          throw new Error(isEn ? 'Failed to write backup file.' : '백업 파일을 저장하지 못했습니다.');
        }
        resetBackupModal();
        showToast(
          isEn
            ? 'Legacy v2 encrypted backup saved.'
            : '구버전 v2 암호화 백업이 저장되었습니다.'
        );
        return;
      }

      const plainVaultJson = buildPlaintextVaultJson(payloadJson, {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        settings: currentSettings,
        media,
      });
      const armored = backupExportFormat === 'age-armored';
      const ageBytes = await encryptVaultToAge(plainVaultJson, backupPassphrase, { armored });
      const saveRes = await saveExportedFile({
        fileName: armored
          ? `body-signal-vault-${ymd}.json.age.txt`
          : `body-signal-vault-${ymd}.json.age`,
        mimeType: armored ? 'text/plain' : 'application/octet-stream',
        bytes: ageBytes,
        beginGrace: beginExternalPickerGrace,
        endGrace: endExternalPickerGrace,
      });
      if (saveRes.cancelled) {
        setIsExportingBackup(false);
        showToast(
          isEn ? 'Export canceled. No file was saved.' : '저장이 취소되어 파일이 저장되지 않았습니다.'
        );
        return;
      }
      if (!saveRes.saved) {
        throw new Error(isEn ? 'Failed to write backup file.' : '백업 파일을 저장하지 못했습니다.');
      }
      resetBackupModal();
      showToast(
        isEn
          ? 'Standard age v1 encrypted vault saved (decryptable via `age -d`).'
          : '표준 age v1 암호화 파일이 저장되었습니다 (외부 `age -d` 도구로 독립 복호화 가능).'
      );
    } catch (err: unknown) {
      setIsExportingBackup(false);
      setBackupError(getErrorMessage(err, isEn ? 'Failed to create encrypted backup.' : '암호화 백업 생성에 실패했습니다.'));
    }
  };

  const handleExportCsv = () => {
    triggerHaptic();
    setCsvWarningModalOpen(true);
  };

  const confirmExportCsv = async () => {
    triggerHaptic();
    const escapeCsv = (v: unknown) => {
      const raw = String(v ?? '');
      // Neutralize spreadsheet formula injection (including leading whitespace/control chars)
      const safe = /^[\s\t\r\n]*[=+\-@|]/.test(raw) ? `'${raw}` : raw;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const rows = [
      isEn
        ? ['Date', 'Condition', 'Body Part', 'Pain Intensity (NRS)', 'Medication / Treatment', 'Clinical Notes']
        : ['일시', '질환명', '발생부위', '통증강도(NRS)', '복용약물/치료', '임상메모'],
      ...logs.map((log) => {
        const cond = conditions.find((c) => c.id === log.conditionId);
        return [
          log.date,
          cond?.label || (isEn ? 'Unassigned' : '원인 미상'),
          log.bodyPartOverride || cond?.bodyPart || '',
          log.intensity,
          log.medication || '',
          log.notes || '',
        ];
      }),
    ];

    const csvContent = rows.map((r) => r.map(escapeCsv).join(',')).join('\r\n');
    try {
      const saveRes = await saveExportedFile({
        fileName: `body-signal-report-${toLocalYmd(new Date())}.csv`,
        mimeType: 'text/csv',
        bytes: new TextEncoder().encode(`\uFEFF${csvContent}`),
        beginGrace: beginExternalPickerGrace,
        endGrace: endExternalPickerGrace,
      });
      if (saveRes.cancelled) {
        showToast(
          isEn ? 'CSV export canceled. No file was saved.' : 'CSV 저장이 취소되어 파일이 저장되지 않았습니다.'
        );
        return;
      }
      if (!saveRes.saved) {
        throw new Error(isEn ? 'Failed to save CSV file.' : 'CSV 파일을 저장하지 못했습니다.');
      }
      setCsvWarningModalOpen(false);
      showToast(
        isEn
          ? 'Plaintext CSV saved. Delete it safely after review.'
          : '평문 CSV 리포트가 저장되었습니다. 사용 후 안전하게 삭제하세요.'
      );
    } catch (err: unknown) {
      showToast(
        getErrorMessage(err, isEn ? 'Failed to export CSV.' : 'CSV 내보내기에 실패했습니다.')
      );
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > MAX_BACKUP_FILE_BYTES) {
        throw new Error(
          isEn
            ? 'Backup file exceeds the 50MB size limit.'
            : '백업 파일 크기가 허용 한도(50MB)를 초과했습니다.'
        );
      }
      const arrayBuf = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);

      // 1. Standard age-encryption.org/v1 (binary .age or ASCII-armored .age.txt)
      if (isAgeEncryptedBytes(bytes)) {
        setPendingImportBytes(bytes);
        setPendingImportRaw('');
        setPendingImportKind('age');
        setBackupPassphrase('');
        setBackupError('');
        setBackupModalMode('importDecrypt');
        return;
      }

      // 2. Legacy Bignal encrypted JSON or plaintext JSON
      const text = new TextDecoder('utf-8').decode(bytes);
      const inspection = inspectBackupEnvelope(text);
      const parsed = sanitizeDangerousJsonKeys(JSON.parse(text));

      if (inspection.isEncrypted) {
        setPendingImportRaw(text);
        setPendingImportBytes(null);
        setPendingImportKind('legacy');
        setBackupPassphrase('');
        setBackupError('');
        setBackupModalMode('importDecrypt');
        return;
      }

      const data = parsed?.data || parsed;
      if (data && Array.isArray(data.conditions) && Array.isArray(data.logs)) {
        setImportPreviewData({
          jsonStr: JSON.stringify(data),
          conditionsCount: data.conditions.length,
          logsCount: data.logs.length,
          diaryCount: Array.isArray(data.diaryEntries) ? data.diaryEntries.length : 0,
          diagnosticsCount: Array.isArray(data.diagnosticRecords) ? data.diagnosticRecords.length : 0,
          mediaCount:
            data.encryptedMedia && typeof data.encryptedMedia === 'object'
              ? Object.keys(data.encryptedMedia).length
              : 0,
          hasSettings: Boolean(data.settings && typeof data.settings === 'object'),
          formatLabel: 'plaintext',
          isEncrypted: false,
        });
        setBackupError('');
        setBackupModalMode('importPreview');
      } else {
        throw new Error(isEn ? 'Invalid backup file format.' : '올바른 백업 파일 형식이 아닙니다.');
      }
    } catch (err: unknown) {
      showToast(getErrorMessage(err, isEn ? 'Could not read backup file.' : '백업 파일을 읽을 수 없습니다.'));
    } finally {
      endExternalPickerGrace();
      e.target.value = '';
    }
  };

  const handleDecryptBackupPreview = async () => {
    if (!backupPassphrase) {
      setBackupError(isEn ? 'Enter the backup passphrase.' : '백업 암호를 입력하세요.');
      return;
    }
    try {
      let decryptedJson: string;
      let formatLabel: string;

      if (pendingImportKind === 'age' && pendingImportBytes) {
        decryptedJson = await decryptVaultFromAge(pendingImportBytes, backupPassphrase);
        formatLabel = 'age-encryption.org/v1';
      } else {
        const inspection = inspectBackupEnvelope(pendingImportRaw);
        decryptedJson = await decryptBackupWithPassphrase(pendingImportRaw, backupPassphrase);
        formatLabel = inspection.format === 'bignal-encrypted-backup-v2' ? 'legacy-v2' : 'legacy-v1';
      }

      const data = JSON.parse(decryptedJson);
      if (!data || !Array.isArray(data.conditions) || !Array.isArray(data.logs)) {
        throw new Error(isEn ? 'Decrypted backup data is corrupted.' : '복호화된 백업 데이터가 손상되었습니다.');
      }
      setImportPreviewData({
        jsonStr: decryptedJson,
        conditionsCount: data.conditions.length,
        logsCount: data.logs.length,
        diaryCount: Array.isArray(data.diaryEntries) ? data.diaryEntries.length : 0,
        diagnosticsCount: Array.isArray(data.diagnosticRecords) ? data.diagnosticRecords.length : 0,
        mediaCount:
          data.encryptedMedia && typeof data.encryptedMedia === 'object'
            ? Object.keys(data.encryptedMedia).length
            : 0,
        hasSettings: Boolean(data.settings && typeof data.settings === 'object'),
        formatLabel,
        isEncrypted: true,
      });
      setBackupError('');
      setBackupModalMode('importPreview');
    } catch (err: unknown) {
      setBackupError(getErrorMessage(err, isEn ? 'Incorrect backup passphrase.' : '백업 암호가 일치하지 않습니다.'));
    }
  };

  const confirmRestoreBackup = () => {
    if (!importPreviewData) return;
    const payloadToRestore = importPreviewData.jsonStr;
    requestAuthorizedDelete({
      title: isEn ? 'Authorize Backup Restore' : '백업 복원 본인 확인',
      subtitle: isEn ? 'Biometric or PIN required' : '복원 전 본인 인증 필수',
      description: isEn
        ? 'Restoring a backup replaces all local health records and presets on this device. Verify your identity to continue.'
        : '백업을 복원하면 현재 기기의 모든 건강 기록과 프리셋이 교체됩니다. 계속하려면 본인 인증을 완료해 주세요.',
      confirmLabel: isEn ? 'Restore Backup' : '백업 복원',
      biometricLabel: isEn ? 'Verify with Biometrics & Restore' : '지문/생체인증 후 복원',
      pinLabel: isEn ? 'Verify PIN & Restore' : '앱 PIN 확인 후 복원',
      pinModalTitle: isEn ? 'Verify PIN to Restore' : '복원 본인 확인 (PIN)',
      onAuthorized: async () => {
        try {
          triggerHaptic();
          clearEncryptedEntryDraft();
          await importBackupJson(payloadToRestore);
          await reloadSettings();
          resetBackupModal();
          showToast(isEn ? 'Backup restored successfully.' : '백업이 복원되었습니다.');
        } catch (err: unknown) {
          setBackupError(
            getErrorMessage(err, isEn ? 'Failed to restore backup.' : '백업 복원에 실패했습니다.')
          );
        }
      },
    });
  };

  const handleReset = () => {
    requestAuthorizedDelete({
      title: t('resetApp'),
      description: t('resetConfirmPrompt'),
      confirmLabel: isEn ? 'Reset App Data' : '앱 데이터 초기화',
      biometricLabel: isEn ? 'Verify with Biometrics & Reset' : '지문/생체인증 후 초기화',
      pinLabel: isEn ? 'Verify PIN & Reset' : '앱 PIN 확인 후 초기화',
      pinModalTitle: isEn ? 'Verify PIN to Reset' : '초기화 본인 확인 (PIN)',
      onAuthorized: async () => {
        clearEncryptedEntryDraft();
        await resetData();
        window.location.reload();
      },
    });
  };

  useModalBackHandler(Boolean(backupModalMode), resetBackupModal);
  useModalBackHandler(csvWarningModalOpen, () => setCsvWarningModalOpen(false));
  useModalBackHandler(totpModalOpen, () => setTotpModalOpen(false));
  useModalBackHandler(totpDisableModalOpen, () => setTotpDisableModalOpen(false));
  useModalBackHandler(showLicenseModal, () => setShowLicenseModal(false));
  useModalBackHandler(Boolean(pinModalMode), () => {
    setPinModalMode(null);
    setPendingSecurityAction(null);
  });

  const sectionTitles: Record<SettingsSection, string> = {
    root: t('settingsTitle'),
    general: isEn ? 'Display & Usability' : '화면 및 사용성',
    security: isEn ? 'Security & Lock' : '보안 및 잠금',
    presets: isEn ? 'Medication Presets' : '약물 상용구 관리',
    data: isEn ? 'Backup & Data' : '백업 및 데이터',
    labs: isEn ? 'Labs (Experimental)' : '실험실 (개발 중)',
  };

  return (
    <PageShell
      title={sectionTitles[activeSection]}
      backTo={activeSection !== 'root' ? () => openSection('root') : undefined}
      backLabel={isEn ? 'Back to settings' : '설정 목록으로'}
    >
      {/* DEPTH 1: Hierarchical Category Index */}
      {activeSection === 'root' && (
        <div className="space-y-4">
          <SurfaceCard variant="default" padding="none" className="overflow-hidden divide-y divide-slate-200/50 dark:divide-slate-800/70">
            <button
              type="button"
              onClick={() => openSection('general')}
              className="w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-white/40 dark:hover:bg-slate-800/40 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="p-2 rounded-xl bg-semantic-accent-soft shrink-0">
                  <Sliders size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="font-bold text-fluid-body block">{isEn ? 'Display & Usability' : '화면 및 사용성'}</span>
                  <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                    {isEn ? 'Theme · Accent · Language · Lock Animation' : '테마 · 강조색 · 언어 · 잠금화면 애니메이션'}
                  </span>
                </div>
              </div>
              <ChevronRight size={17} className="text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => openSection('security')}
              className="w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-white/40 dark:hover:bg-slate-800/40 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="p-2 rounded-xl bg-semantic-accent-soft shrink-0">
                  <Shield size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="font-bold text-fluid-body block">{isEn ? 'Security & Lock' : '보안 및 잠금'}</span>
                  <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                    {isPinSet
                      ? isEn
                        ? 'PIN Active'
                        : '잠금 활성'
                      : isEn
                      ? 'Not Set'
                      : '미설정'}{' '}
                    ·{' '}
                    {isTotpEnabled
                      ? isEn
                        ? '2FA ON'
                        : '2FA 활성'
                      : isEn
                      ? '2FA OFF'
                      : '2FA 꺼짐'}{' '}
                    · {isEn ? 'Capture Shield ON' : '캡처 차단 ON'}
                  </span>
                </div>
              </div>
              <ChevronRight size={17} className="text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => openSection('presets')}
              className="w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-white/40 dark:hover:bg-slate-800/40 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="p-2 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 shrink-0">
                  <Pill size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="font-bold text-fluid-body block">{isEn ? 'Medication Presets' : '약물 상용구 관리'}</span>
                  <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                    {isEn
                      ? `${settings.medicationPresets.length} saved presets`
                      : `등록된 약물 ${settings.medicationPresets.length}개`}
                  </span>
                </div>
              </div>
              <ChevronRight size={17} className="text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => openSection('data')}
              className="w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-white/40 dark:hover:bg-slate-800/40 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="p-2 rounded-xl bg-semantic-accent-soft shrink-0">
                  <Database size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="font-bold text-fluid-body block">{isEn ? 'Backup & Data' : '백업 및 데이터'}</span>
                  <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                    {isEn ? 'AES-256 Encrypted Backup · CSV · Reset' : 'AES-256 암호화 백업 · CSV · 초기화'}
                  </span>
                </div>
              </div>
              <ChevronRight size={17} className="text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => openSection('labs')}
              className="w-full text-left p-4 flex items-center justify-between gap-3 hover:bg-white/40 dark:hover:bg-slate-800/40 transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="p-2 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-400 shrink-0">
                  <Bot size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="font-bold text-fluid-body block">{isEn ? 'Labs (In Development)' : '실험실 (개발 중)'}</span>
                  <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                    {isEn
                      ? 'On-Device LLM (In Dev · Planned for v4.0.0)'
                      : '로컬 LLM 연동 (개발중 · v4.0.0 정식 지원 예정)'}
                  </span>
                </div>
              </div>
              <ChevronRight size={17} className="text-slate-400 shrink-0" />
            </button>
          </SurfaceCard>
        </div>
      )}

      {/* DEPTH 2A: General & Navigation Preferences */}
      {activeSection === 'general' && (
        <SurfaceCard variant="default" padding="none" className="overflow-hidden divide-y divide-slate-200/50 dark:divide-slate-800/70 text-fluid-body">
          {/* Language */}
          <div className="p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <Globe size={18} className="text-semantic-accent shrink-0" />
              <span className="font-bold text-fluid-body">{t('languageSetting')}</span>
            </div>
            <div className="ui-segmented flex flex-wrap gap-0.5">
              <button
                type="button"
                onClick={() => setLanguage('system')}
                className={`ui-segmented-btn min-h-[2rem] px-2.5 ${
                  settings.language === 'system' ? 'ui-segmented-btn-active' : ''
                }`}
              >
                {t('languageSystem')}
              </button>
              <button
                type="button"
                onClick={() => setLanguage('ko')}
                className={`ui-segmented-btn min-h-[2rem] px-2.5 ${
                  settings.language === 'ko' ? 'ui-segmented-btn-active' : ''
                }`}
              >
                한국어
              </button>
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`ui-segmented-btn min-h-[2rem] px-2.5 ${
                  settings.language === 'en' ? 'ui-segmented-btn-active' : ''
                }`}
              >
                English
              </button>
            </div>
          </div>

          {/* Theme */}
          <div className="p-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <Moon size={18} className="text-semantic-accent shrink-0" />
              <span className="font-bold text-fluid-body">{t('themeSetting')}</span>
            </div>
            <div className="ui-segmented flex flex-wrap gap-0.5">
              {(['light', 'dark', 'system'] as const).map((th) => (
                <button
                  key={th}
                  type="button"
                  onClick={() => setTheme(th)}
                  className={`ui-segmented-btn min-h-[2rem] px-2.5 ${
                    settings.theme === th ? 'ui-segmented-btn-active' : ''
                  }`}
                >
                  {th === 'light' ? t('themeLight') : th === 'dark' ? t('themeDark') : t('themeSystem')}
                </button>
              ))}
            </div>
          </div>

          {/* Theme Accent Color (v3.0.0 [10-2]) */}
          <div className="p-3.5 space-y-2.5">
            <div className="flex items-center gap-2.5">
              <Palette size={18} className="text-semantic-accent shrink-0" />
              <div className="min-w-0 flex-1">
                <span className="font-bold text-fluid-body block">{t('themeAccentSetting')}</span>
                <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">{t('themeAccentDesc')}</span>
              </div>
            </div>
            <div
              className="auto-grid-3"
              role="radiogroup"
              aria-label={t('themeAccentSetting')}
            >
              {(
                [
                  { id: 'emerald', swatch: '#059669', labelKey: 'accentEmerald' },
                  { id: 'teal', swatch: '#0d9488', labelKey: 'accentTeal' },
                  { id: 'blue', swatch: '#2563eb', labelKey: 'accentBlue' },
                  { id: 'indigo', swatch: '#4f46e5', labelKey: 'accentIndigo' },
                  { id: 'rose', swatch: '#e11d48', labelKey: 'accentRose' },
                  { id: 'amber', swatch: '#d97706', labelKey: 'accentAmber' },
                ] as const
              ).map((opt) => {
                const active = (settings.themeAccent || 'emerald') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setThemeAccent(opt.id as ThemeAccentId)}
                    className={`ui-glass-chip justify-start ${
                      active ? '!bg-[var(--accent-soft)] !border-[var(--accent-ring)] text-semantic-accent' : ''
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 ring-2 ring-white/70 dark:ring-slate-900/70"
                      style={{ backgroundColor: opt.swatch }}
                    />
                    <span className="break-words text-left">{t(opt.labelKey)}</span>
                  </button>
                );
              })}
            </div>
            <div className="rounded-xl bg-[var(--inner-bg)] p-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-fluid-meta font-bold text-slate-700 dark:text-slate-200">
                {t('themeAccentSetting')}
              </span>
              <span className="ui-badge bg-semantic-accent">
                {t(
                  (
                    {
                      emerald: 'accentEmerald',
                      teal: 'accentTeal',
                      blue: 'accentBlue',
                      indigo: 'accentIndigo',
                      rose: 'accentRose',
                      amber: 'accentAmber',
                    } as const
                  )[settings.themeAccent || 'emerald']
                )}
              </span>
            </div>
          </div>

          {/* Visual Quality & Adaptive Morphism Tier */}
          <div className="p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <Sliders size={18} className="text-semantic-accent shrink-0" />
                <div className="min-w-0 flex-1">
                  <span className="font-bold text-fluid-body block">
                    {isEn ? 'Visual Quality & Morphism' : '그래픽 품질 · 모피즘'}
                  </span>
                  <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                    {isEn
                      ? 'Auto-tunes glass blur & ambient motion for your device GPU'
                      : '기기 성능에 맞춰 글래스 블러와 배경 광원 부하를 자동 조절합니다'}
                  </span>
                </div>
              </div>
              <span
                data-testid="resolved-visual-quality-badge"
                className="ui-badge bg-semantic-accent-soft shrink-0"
              >
                {isEn
                  ? `Active: ${
                      resolvedVisualQuality === 'high'
                        ? 'High'
                        : resolvedVisualQuality === 'balanced'
                        ? 'Balanced'
                        : 'Power Saver'
                    }`
                  : `적용: ${
                      resolvedVisualQuality === 'high'
                        ? '최고'
                        : resolvedVisualQuality === 'balanced'
                        ? '균형'
                        : '절전'
                    }`}
              </span>
            </div>
            <div
              className="ui-segmented auto-grid-4"
              role="radiogroup"
              aria-label={isEn ? 'Visual Quality & Morphism' : '그래픽 품질 · 모피즘'}
            >
              {(
                [
                  { id: 'auto', ko: '자동', en: 'Auto' },
                  { id: 'high', ko: '최고', en: 'High' },
                  { id: 'balanced', ko: '균형', en: 'Balanced' },
                  { id: 'low', ko: '절전', en: 'Low' },
                ] as const
              ).map((opt) => {
                const active = (settings.visualQuality || 'auto') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setVisualQuality(opt.id as VisualQualityPreference)}
                    className={`ui-segmented-btn min-h-[2rem] ${
                      active ? 'ui-segmented-btn-active' : ''
                    }`}
                  >
                    {isEn ? opt.en : opt.ko}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lock Screen Entry Morphism Animation Toggle */}
          <div className="p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <span className="font-bold text-fluid-body block">
                {isEn ? 'Lock Screen Entry Animation' : '잠금화면 진입 애니메이션'}
              </span>
              <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                {isEn
                  ? 'Smoothly morph launch icon into the lock screen on startup'
                  : '앱 실행 시 아이콘이 잠금화면으로 자연스럽게 올라가며 전환됩니다'}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.lockScreenAnimationEnabled !== false}
              aria-label={isEn ? 'Toggle lock screen entry animation' : '잠금화면 진입 애니메이션 전환'}
              onClick={() => setLockScreenAnimation(!(settings.lockScreenAnimationEnabled !== false))}
              className={`w-11 h-6 rounded-full shrink-0 transition-colors ${
                settings.lockScreenAnimationEnabled !== false ? 'ui-toggle-on' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  settings.lockScreenAnimationEnabled !== false ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Brand Logo Style (In Development — deferred to v4.0.0) */}
          <div className="p-3.5 space-y-2.5 opacity-65">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <Sparkles size={18} className="text-slate-400 shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-fluid-body">
                      {isEn ? 'Brand Emblem' : '대표 로고 스타일'}
                    </span>
                    <span className="ui-badge bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300">
                      {isEn ? 'In Dev (v4)' : '개발중 (v4 예정)'}
                    </span>
                  </div>
                  <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                    {isEn
                      ? 'Dynamic emblem & launcher icon switching will be introduced in v4.0.0.'
                      : '앱 아이콘·전역 로고 동적 전환 기능은 v4.0.0에서 정식 지원 예정입니다.'}
                  </span>
                </div>
              </div>
            </div>
            <div className="auto-grid-2">
              {LOGO_VARIANT_OPTIONS.map((opt) => {
                const selected = settings.logoVariant === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled
                    aria-disabled="true"
                    className={`flex flex-col items-center rounded-xl border p-2.5 cursor-not-allowed ${
                      selected
                        ? 'border-slate-300 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-800/50'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40'
                    }`}
                  >
                    <BrandLogo variant={opt.id} size={36} showFrame={true} />
                    <span className="mt-1.5 text-fluid-meta font-bold text-slate-500 dark:text-slate-400">
                      {isEn ? opt.labelEn : opt.labelKo}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Haptics */}
          <div className="p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Vibrate size={18} className="text-semantic-accent shrink-0" />
              <span className="font-bold text-fluid-body">{t('hapticsSetting')}</span>
            </div>
            <button
              type="button"
              onClick={() => setHaptics(!settings.hapticsEnabled)}
              className={`w-11 h-6 rounded-full shrink-0 transition-colors ${
                settings.hapticsEnabled ? 'ui-toggle-on' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  settings.hapticsEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Default Quick Pain Logger & BodyMap Open States */}
          <div className="p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <span className="font-bold text-fluid-body block">
                {isEn ? "Default open '3-Sec Logger' on Dashboard" : "홈 화면 ‘3초 기록’ 기본 펼침"}
              </span>
              <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                {isEn
                  ? 'Turn off to start with the quick logger collapsed'
                  : '끄면 홈 진입 시 접힌 상태로 시작합니다'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDefaultQuickLoggerOpen(!(settings.defaultQuickLoggerOpen ?? true))}
              className={`w-11 h-6 rounded-full shrink-0 transition-colors ${
                (settings.defaultQuickLoggerOpen ?? true) ? 'ui-toggle-on' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  (settings.defaultQuickLoggerOpen ?? true) ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className="p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <span className="font-bold text-fluid-body block">
                {isEn ? "Default open 'BodyMap' in Entry Form" : "상세 기록 ‘인체 바디맵’ 기본 펼침"}
              </span>
              <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                {isEn
                  ? 'Turn off to only expand the diagram when needed'
                  : '끄면 부위 선택 시 필요할 때만 바디맵을 엽니다'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setDefaultBodyMapOpen(!(settings.defaultBodyMapOpen ?? true))}
              className={`w-11 h-6 rounded-full shrink-0 transition-colors ${
                (settings.defaultBodyMapOpen ?? true) ? 'ui-toggle-on' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  (settings.defaultBodyMapOpen ?? true) ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Optional Bottom Bar Shortcut: Diagnostics */}
          <div className="p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <span className="font-bold text-fluid-body block">
                {isEn ? 'Show Vault tab on bottom bar' : '하단 패널에 진단·실손 바로가기 추가'}
              </span>
              <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                {isEn
                  ? 'Turn off to keep a cleaner 3-tab navigation bar'
                  : '끄면 기본 3개 탭(홈·기록·설정)으로 간결하게 유지됩니다'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowDiagnosticsTab(!settings.showDiagnosticsTab)}
              className={`w-11 h-6 rounded-full shrink-0 transition-colors ${
                settings.showDiagnosticsTab ? 'ui-toggle-on' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  settings.showDiagnosticsTab ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* 1초 급성 통증 플로팅 SOS 위젯 설정 */}
          <div className="p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <span className="font-bold text-fluid-body block">{t('quickSosSetting')}</span>
              <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                {isEn
                  ? 'Show floating emergency log button on every screen'
                  : '모든 화면 우하단에 플로팅 긴급 버튼 표시'}
              </span>
            </div>
            <button
              type="button"
              aria-label="상시 긴급 통증 SOS 위젯 표시 토글"
              onClick={() => setQuickSos(!settings.quickSosEnabled)}
              className={`w-11 h-6 rounded-full shrink-0 transition-colors ${
                settings.quickSosEnabled ? 'ui-toggle-on' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                  settings.quickSosEnabled ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {/* Daily Reminder (In Development — deferred to v4.0.0) */}
          <div className="p-3.5 space-y-2 opacity-65">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <Bell size={18} className="text-slate-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-bold text-fluid-body">{t('dailyReminder')}</span>
                    <span className="ui-badge bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300">
                      {isEn ? 'In Dev (v4)' : '개발중 (v4 예정)'}
                    </span>
                  </div>
                  <p className="text-fluid-meta text-slate-500 dark:text-slate-400">
                    {isEn
                      ? 'Background notification channels will be introduced in v4.0.0.'
                      : '백그라운드 알림·채널 기능은 v4.0.0에서 정식 지원 예정입니다.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled
                aria-label={isEn ? 'Daily reminder (in development)' : '일일 기록 알림 (개발중)'}
                className="w-11 h-6 rounded-full bg-slate-200 dark:bg-slate-800 cursor-not-allowed shrink-0"
              >
                <div className="w-4 h-4 rounded-full bg-white translate-x-1" />
              </button>
            </div>
          </div>
        </SurfaceCard>
      )}

      {/* DEPTH 2B: Security & Lock */}
      {activeSection === 'security' && (
        <div className="space-y-3">
          <SurfaceCard variant="default" padding="none" className="overflow-hidden divide-y divide-slate-200/50 dark:divide-slate-800/70 text-fluid-body">
            <div className="p-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <Lock size={18} className="text-indigo-500 shrink-0" />
                <div className="min-w-0 flex-1">
                  <span className="font-bold text-fluid-body block">{t('appLockPin')}</span>
                  <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                    {isOsCredentialOnly
                      ? isEn
                        ? 'OS Biometrics · 16-Digit Emergency Recovery PIN Active'
                        : 'OS 생체인증 · 16자리 비상 복구 PIN 활성'
                      : secretMode === 'passphrase'
                      ? isEn
                        ? `AES-256-GCM · Alphanumeric Passphrase (${Math.round(kdfIterations / 1000)}k PBKDF2)`
                        : `AES-256-GCM · 장문 암호문 보호 (${Math.round(kdfIterations / 1000)}k PBKDF2)`
                      : isEn
                      ? `Mandatory AES-256 6-Digit PIN (${Math.round(kdfIterations / 1000)}k PBKDF2)`
                      : `AES-256 6자리 필수 데이터 잠금 (${Math.round(kdfIterations / 1000)}k PBKDF2)`}
                  </span>
                </div>
              </div>
              <span className="ui-badge bg-semantic-accent-soft shrink-0">
                {isPinSet ? (isEn ? 'Required ON' : '필수 활성') : isEn ? 'Not Set' : '미설정'}
              </span>
            </div>

            {isPinSet && (
              <>
                <button
                  type="button"
                  onClick={() => handleChangePin('pin6')}
                  className="w-full text-left p-3.5 flex items-center justify-between gap-2 hover:bg-white/40 dark:hover:bg-slate-800/40 text-fluid-body font-bold text-semantic-accent"
                >
                  <span>
                    {secretMode === 'passphrase'
                      ? isEn
                        ? 'Switch to 6-Digit PIN'
                        : '6자리 숫자 PIN으로 변경'
                      : `${t('changePin')} (${isEn ? '6-digit' : '6자리'})`}
                  </span>
                  <ChevronRight size={16} className="shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => handleChangePin('passphrase')}
                  className="w-full text-left p-3.5 flex items-center justify-between gap-2 hover:bg-white/40 dark:hover:bg-slate-800/40 text-fluid-body font-bold text-slate-700 dark:text-slate-200"
                >
                  <div className="min-w-0 flex-1">
                    <span className="block">
                      {secretMode === 'passphrase'
                        ? isEn
                          ? 'Change Vault Passphrase (8–64 chars)'
                          : '장문 암호문 변경 (8~64자)'
                        : isEn
                        ? 'Upgrade to Vault Passphrase (Recommended for Web/PC)'
                        : '장문 암호문(영문+숫자/기호)으로 강화'}
                    </span>
                    <span className="text-fluid-meta font-normal text-slate-500 dark:text-slate-400 block">
                      {isEn
                        ? 'Strong offline brute-force resistance across mobile, tablet & laptop'
                        : '웹·태블릿·노트북 환경에서도 오프라인 해독을 방어합니다'}
                    </span>
                  </div>
                  <ChevronRight size={16} className="shrink-0 text-slate-400" />
                </button>
              </>
            )}

            {isPinSet && !isBiometricAvailable && !isNativeAndroid && (
              <div className="p-3.5 bg-[var(--inner-bg)] text-fluid-meta text-slate-500 dark:text-slate-400 leading-relaxed">
                {isEn
                  ? 'Web Biometric Unlock is disabled on browsers without WebAuthn PRF hardware key derivation so your PIN is never stored beside a plaintext browser key. Native Android APK supports hardware KeyStore biometrics.'
                  : '웹 브라우저 생체인증은 WebAuthn PRF 하드웨어 키 파생이 지원되지 않는 환경에서 평문 키 유출을 막기 위해 비활성화됩니다. Android APK에서는 하드웨어 KeyStore 생체인증을 지원합니다.'}
              </div>
            )}

            {isPinSet && isBiometricAvailable && (
              <div className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <Fingerprint size={18} className="text-semantic-accent shrink-0" />
                  <div className="min-w-0 flex-1">
                    <span className="font-bold text-fluid-body block">{t('biometricsSetting')}</span>
                    <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                      {isOsCredentialOnly
                        ? isEn
                          ? 'OS Biometrics · Device Lock Unlock'
                          : 'OS 생체인증 · 기기 잠금 해제'
                        : isEn
                        ? 'Unlock with biometrics (falls back to 6-digit App PIN)'
                        : '생체인증으로 앱 잠금 해제 (미사용·실패 시 6자리 앱 PIN)'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={isEn ? 'Toggle biometric unlock' : '생체인증 잠금 해제 전환'}
                  onClick={handleToggleBiometric}
                  className={`w-11 h-6 rounded-full shrink-0 transition-colors ${
                    isBiometricEnabled ? 'ui-toggle-on' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                      isBiometricEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            )}

            <div className="p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <ShieldCheck size={18} className="text-purple-500 shrink-0" />
                <div className="min-w-0 flex-1">
                  <span className="font-bold text-fluid-body block">
                    {isEn ? 'Two-Factor Auth (OTP 2FA)' : '2단계 인증 (OTP 2FA)'}
                  </span>
                  <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                    {isEn
                      ? 'Supports standard RFC 6238 OTP apps (Aegis, Google Authenticator)'
                      : 'Google Authenticator, Aegis 등 표준 OTP 지원'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label={isEn ? 'Toggle 2FA' : '2단계 인증 토글'}
                onClick={handleToggleTotp}
                className={`w-11 h-6 rounded-full shrink-0 transition-colors ${
                  isTotpEnabled ? 'ui-toggle-on' : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <div
                  className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                    isTotpEnabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="p-3.5 flex flex-wrap items-center justify-between gap-2.5 bg-[var(--inner-bg)]">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <EyeOff size={18} className="text-slate-500 shrink-0" />
                <div className="min-w-0 flex-1">
                  <span className="font-bold text-fluid-body block">
                    {isEn ? 'Screenshot & Assistant Context Shield' : '스크린샷 · Gemini 공유 차단'}
                  </span>
                  <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                    {isNativeAndroid
                      ? isEn
                        ? 'FLAG_SECURE & Assist context active on Android APK'
                        : 'Android APK에서 FLAG_SECURE · Assist 컨텍스트 상시 차단'
                      : isEn
                      ? 'Android APK only (Web browsers cannot enforce OS FLAG_SECURE)'
                      : 'Android APK 전용 (웹 브라우저는 OS 캡처 차단을 지원하지 않음)'}
                  </span>
                </div>
              </div>
              <span className={`ui-badge shrink-0 ${isNativeAndroid ? 'bg-semantic-accent-soft' : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'}`}>
                {isNativeAndroid ? 'ON' : isEn ? 'APK ONLY' : 'APK 전용'}
              </span>
            </div>

            <div className="p-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0 flex-1">
                <span className="font-bold text-fluid-body block">
                  {isEn ? 'Vault Cryptography Posture' : '금고 암호화 · 하드웨어 격리 상태'}
                </span>
                <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                  {isNativeAndroid
                    ? isHardwareBound
                      ? isEn
                        ? `AES-256-GCM + AAD · PBKDF2 ${Math.round(kdfIterations / 1000)}k · AndroidKeyStore HmacSHA256 (${
                            keySecurityLevel === 'strongbox'
                              ? 'StrongBox'
                              : keySecurityLevel === 'tee'
                              ? 'TEE'
                              : keySecurityLevel === 'hardware_unknown'
                              ? 'Hardware'
                              : keySecurityLevel === 'software'
                              ? 'Software KeyStore'
                              : 'KeyStore'
                          }) · Zero INTERNET permission`
                        : `AES-256-GCM + AAD · PBKDF2 ${Math.round(kdfIterations / 1000)}k · AndroidKeyStore HmacSHA256 (${
                            keySecurityLevel === 'strongbox'
                              ? 'StrongBox'
                              : keySecurityLevel === 'tee'
                              ? 'TEE'
                              : keySecurityLevel === 'hardware_unknown'
                              ? '하드웨어'
                              : keySecurityLevel === 'software'
                              ? '소프트웨어 KeyStore'
                              : 'KeyStore'
                          }) · INTERNET 권한 0개`
                      : isEn
                      ? `AES-256-GCM + AAD · PBKDF2 ${Math.round(kdfIterations / 1000)}k · Zero INTERNET permission`
                      : `AES-256-GCM + AAD · PBKDF2 ${Math.round(kdfIterations / 1000)}k · INTERNET 권한 0개`
                    : isEn
                    ? `Web PWA · AES-256-GCM + AAD · PBKDF2 ${Math.round(kdfIterations / 1000)}k (Use 10+ char passphrase for offline resistance)`
                    : `Web PWA · AES-256-GCM + AAD · PBKDF2 ${Math.round(kdfIterations / 1000)}k (오프라인 방어를 위해 장문 암호문 권장)`}
                </span>
              </div>
              <span
                className={`ui-badge shrink-0 ${
                  isNativeAndroid &&
                  isHardwareBound &&
                  keySecurityLevel !== 'software' &&
                  keySecurityLevel !== 'none'
                    ? 'bg-semantic-accent-soft'
                    : 'bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {isNativeAndroid && isHardwareBound
                  ? keySecurityLevel === 'strongbox'
                    ? 'StrongBox'
                    : keySecurityLevel === 'tee'
                    ? 'TEE'
                    : keySecurityLevel === 'hardware_unknown'
                    ? isEn
                      ? 'Hardware KeyStore'
                      : '하드웨어 KeyStore'
                    : keySecurityLevel === 'software'
                    ? isEn
                      ? 'Software KeyStore'
                      : '소프트웨어 KeyStore'
                    : isEn
                    ? 'AndroidKeyStore'
                    : 'AndroidKeyStore'
                  : isEn
                  ? 'Software KDF'
                  : '소프트웨어 KDF'}
              </span>
            </div>
          </SurfaceCard>

          <SurfaceCard variant="default" padding="sm" className="space-y-2.5">
            <div className="flex items-center gap-2">
              <ShieldCheck size={16} className="text-semantic-accent shrink-0" />
              <span className="text-fluid-body font-extrabold text-slate-800 dark:text-slate-100">
                {isEn
                  ? 'Security Verification & Hardware TEE Guide'
                  : '보안 검증 방식 · 하드웨어 TEE 극대화 안내'}
              </span>
            </div>
            <ul className="space-y-1.5 text-fluid-meta leading-relaxed text-slate-600 dark:text-slate-300 list-disc pl-4">
              <li>
                <strong className="text-slate-800 dark:text-slate-100">
                  {isEn ? 'AI-Assisted Build & Verification: ' : 'AI 활용 개발·검증: '}
                </strong>
                {isEn
                  ? 'Built and verified by a solo developer with AI tool assistance. The Android APK runs 100% offline with zero external AI or cloud traffic.'
                  : '1인 개발자가 AI 도구의 보조를 받아 설계·구현·검증했습니다. Android APK 실행 중 외부 AI·클라우드 통신은 0건입니다.'}
              </li>
              <li>
                <strong className="text-slate-800 dark:text-slate-100">
                  {isEn ? 'How Security Was Verified: ' : '보안 검증 방식 및 범위: '}
                </strong>
                {isEn
                  ? 'OWASP MASVS v2.1 checks, Semgrep · mobsfscan · Androguard binary scans, fast-check fuzzing, and live Android 14 KeyMint/WebView tests. No independent third-party human audit.'
                  : 'OWASP MASVS v2.1 점검, Semgrep·mobsfscan·Androguard 바이너리 감사, fast-check 퍼징, Android 14 KeyMint·WebView 실증 테스트 수행. 독립 제3자 전문 보안 감사는 미실시.'}
              </li>
              <li>
                <strong className="text-slate-800 dark:text-slate-100">
                  {isEn ? 'Maximize Security via Device TEE & OS Isolation: ' : '사용자 TEE·OS 격리 솔루션 권장: '}
                </strong>
                {isEn
                  ? 'Keep your bootloader locked and OS lock screen enabled (activates TEE/StrongBox AndroidKeyStore), use a trusted offline keyboard, and run this app inside Samsung Knox Secure Folder, Android 15+ Private Space, a Work Profile, or GrapheneOS for maximum isolation.'
                  : '부트로더 잠금과 OS 화면 잠금(TEE/StrongBox AndroidKeyStore 보호 활성)을 유지하고 오프라인 키보드를 사용하세요. 삼성 Knox 보안 폴더, Android 15+ 비공개 공간, 업무 프로필 또는 GrapheneOS 같은 OS 수준 TEE 격리 환경과 병행하면 보안을 극대화할 수 있습니다.'}
              </li>
            </ul>
          </SurfaceCard>

          <SurfaceCard variant="default" padding="sm" className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-fluid-meta font-bold text-slate-600 dark:text-slate-300">
              {isEn ? 'Local Encryption & Integrity Audit' : '로컬 암호화 · 무결성 상태'}
            </span>
            <TrustBadge compact />
          </SurfaceCard>
        </div>
      )}

      {/* DEPTH 2C: Medication Presets */}
      {activeSection === 'presets' && (
        <SurfaceCard variant="default" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-fluid-body font-bold text-slate-700 dark:text-slate-200">{t('manageMedPresets')}</span>
            <button
              type="button"
              onClick={() => setShowAddMed(!showAddMed)}
              className="ui-btn-secondary min-h-[2rem] py-1 px-2.5 text-semantic-accent"
            >
              <Plus size={14} /> {t('addPresetBtn')}
            </button>
          </div>

          {showAddMed && (
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                placeholder={isEn ? 'Medication (e.g., Acetaminophen 500mg)' : '약물명 (예: 아세트아미노펜 500mg)'}
                value={newMedName}
                onChange={(e) => setNewMedName(e.target.value)}
                className="ui-input flex-1 min-w-[10rem]"
              />
              <button
                type="button"
                onClick={() => {
                  if (newMedName.trim()) {
                    addMedicationPreset(newMedName);
                    setNewMedName('');
                    setShowAddMed(false);
                  }
                }}
                className="ui-btn-primary shrink-0"
              >
                {t('save')}
              </button>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {settings.medicationPresets.map((preset) => (
              <span
                key={preset.id}
                className="ui-pill bg-semantic-accent-soft text-semantic-accent border-semantic-accent"
              >
                <span>{formatMedicationPreset(preset, resolvedLanguage)}</span>
                <button
                  type="button"
                  onClick={() => removeMedicationPreset(preset.id)}
                  className="opacity-70 hover:text-rose-500 hover:opacity-100"
                >
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        </SurfaceCard>
      )}

      {/* DEPTH 2D: Data & Backups */}
      {activeSection === 'data' && (
        <div className="space-y-3">
          {storageReport?.isLowSpace && (
            <SurfaceCard variant="elevated" padding="sm" className="border-amber-300 dark:border-amber-800 text-fluid-meta text-amber-800 dark:text-amber-300 font-semibold">
              {isEn
                ? '⚠️ Device storage is nearly full. Export an encrypted backup and clear unnecessary photos if needed.'
                : '⚠️ 기기 저장 공간이 부족합니다. 암호화 백업을 저장하고 불필요한 데이터를 정리해 주세요.'}
            </SurfaceCard>
          )}
          <SurfaceCard variant="default" padding="none" className="overflow-hidden divide-y divide-slate-200/50 dark:divide-slate-800/70 text-fluid-body">
          <button
            type="button"
            onClick={handleExportJson}
            className="w-full text-left p-3.5 flex items-center justify-between gap-2 hover:bg-white/40 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <Download size={18} className="text-semantic-accent shrink-0" />
              <div className="min-w-0 flex-1">
                <span className="font-bold text-fluid-body block">
                  {t('exportJson')} (age v1)
                </span>
                <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                  {isEn
                    ? 'Standard age-encryption.org/v1 file (decryptable without this app)'
                    : '외부 표준 age-encryption.org/v1 파일 저장 (앱 없이도 독립 복호화 가능)'}
                </span>
              </div>
            </div>
            <ChevronRight size={16} className="text-slate-400 shrink-0" />
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="w-full text-left p-3.5 flex items-center justify-between gap-2 hover:bg-white/40 dark:hover:bg-slate-800/40 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <FileSpreadsheet size={18} className="text-semantic-accent shrink-0" />
              <div className="min-w-0 flex-1">
                <span className="font-bold text-fluid-body block">{t('exportCsv')}</span>
                <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                  {isEn ? 'Spreadsheet report for medical visits' : '진료 참고용 표 형식 내보내기'}
                </span>
              </div>
            </div>
            <ChevronRight size={16} className="text-slate-400 shrink-0" />
          </button>

          <label className="w-full text-left p-3.5 flex items-center justify-between gap-2 hover:bg-white/40 dark:hover:bg-slate-800/40 transition-colors cursor-pointer">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <Upload size={18} className="text-amber-600 shrink-0" />
              <div className="min-w-0 flex-1">
                <span className="font-bold text-fluid-body block">{t('importBackup')}</span>
                <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                  {isEn
                    ? 'Supports .age (standard), legacy v2 .json & plaintext'
                    : '표준 .age 파일, 구버전 v2 .json 및 평문 복원 지원'}
                </span>
              </div>
            </div>
            <input
              type="file"
              accept=".age,.json,.txt,application/octet-stream,application/json,text/plain"
              onClick={() => beginExternalPickerGrace()}
              onChange={handleImportFile}
              className="hidden"
            />
            <ChevronRight size={16} className="text-slate-400 shrink-0" />
          </label>

          <button
            type="button"
            onClick={handleReset}
            className="w-full text-left p-3.5 flex items-center justify-between gap-2 hover:bg-rose-50/70 dark:hover:bg-rose-950/40 text-rose-600 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <Trash2 size={18} className="shrink-0" />
              <div className="min-w-0 flex-1">
                <span className="font-bold text-fluid-body block">{t('resetApp')}</span>
                <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block">
                  {isEn ? 'Permanently delete all local logs, photos & keys' : '기기 내 기록·사진·키 영구 삭제'}
                </span>
              </div>
            </div>
          </button>
        </SurfaceCard>

        {/* Independent Standard Verification Guide (Don't Trust Bignal — Verify Externally) */}
        <SurfaceCard variant="default" className="space-y-2.5 text-xs">
          <div className="flex items-center gap-2">
            <ShieldCheck size={16} className="text-semantic-accent shrink-0" />
            <h3 className="font-extrabold text-slate-800 dark:text-slate-100">
              {isEn ? 'Independent Verification (Standard Delegation)' : '표준 위임 · 앱 없이 독립 검증 안내'}
            </h3>
          </div>
          <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
            {isEn
              ? 'Exports delegate 100% of encryption to the audited age-encryption.org/v1 standard (scrypt + ChaCha20-Poly1305). Even if you stop trusting or uninstall this app, you can decrypt your vault independently:'
              : '내보내기 암호화는 검증된 외부 표준(age-encryption.org/v1: scrypt + ChaCha20-Poly1305)에 100% 위임됩니다. 이 앱을 신뢰하지 않거나 삭제하더라도 외부 공식 age 도구로 직접 복호화·검증할 수 있습니다:'}
          </p>
          <pre className="p-2.5 rounded-xl bg-slate-900/90 text-emerald-300 font-mono text-[10px] overflow-x-auto select-all">
{`age -d body-signal-vault-YYYY-MM-DD.json.age > vault.json`}
          </pre>
          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {isEn
              ? 'Android APK builds explicitly strip INTERNET and ACCESS_NETWORK_STATE permissions at manifest merge time (verifiable via `aapt2 dump permissions`).'
              : 'Android APK 빌드는 매니페스트 단계에서 INTERNET·ACCESS_NETWORK_STATE 권한을 강제 제거해 OS 수준에서 외부 전송을 차단합니다(`aapt2 dump permissions`로 직접 검증 가능).'}
          </p>
        </SurfaceCard>
        </div>
      )}

      {/* DEPTH 2E: Experimental Labs (Local LLM — disabled / in development until v4.0.0) */}
      {activeSection === 'labs' && (
        <section className="space-y-3">
          <SurfaceCard variant="default" className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h2 className="text-fluid-body font-bold text-slate-800 dark:text-slate-100">
                    {isEn ? 'Local LLM (Private On-Device AI)' : '로컬 LLM (오프라인 프라이빗 AI)'}
                  </h2>
                  <span className="ui-badge bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300">
                    {isEn ? 'In Dev (v4)' : '개발중 (v4 예정)'}
                  </span>
                </div>
                <span className="text-fluid-meta text-slate-500 dark:text-slate-400 block mt-0.5">
                  {isEn
                    ? 'On-device AI summary assistant (disabled until v4.0.0 integration)'
                    : '로컬 LLM 임상 보조 연동 · 현재 개발중으로 비활성화됨 (v4.0.0 연동 예정)'}
                </span>
              </div>
              <input
                type="checkbox"
                disabled
                checked={settings.localLlm.enabled}
                onChange={(e) => updateLocalLlm({ enabled: e.target.checked })}
                className="h-5 w-5 accent-[var(--accent)] rounded cursor-not-allowed opacity-50 shrink-0"
              />
            </div>

            {settings.localLlm.enabled && (
              <div className="space-y-3 pt-2 border-t border-semantic-subtle">
                <div>
                  <label className="block text-fluid-meta font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                    {isEn ? 'Endpoint URL (OpenAI-compatible)' : '엔드포인트 URL (OpenAI 호환)'}
                  </label>
                  <input
                    type="text"
                    value={settings.localLlm.endpoint}
                    onChange={(e) => updateLocalLlm({ endpoint: e.target.value })}
                    placeholder={
                      isEn
                        ? 'built-in://edge-ai or http://localhost:11434/v1'
                        : 'built-in://edge-ai 또는 http://localhost:11434/v1'
                    }
                    className="ui-input font-mono"
                  />
                  {!isOnDeviceLlmEndpoint(settings.localLlm) && (
                    <div className="mt-2 p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-fluid-meta text-rose-700 dark:text-rose-200 flex items-start gap-2">
                      <AlertCircle size={14} className="shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                      <span>
                        {isEn ? (
                          <>
                            External server endpoints are blocked by security policy. Only{' '}
                            <code className="font-bold">built-in://edge-ai</code> or{' '}
                            <code className="font-bold">localhost</code> /{' '}
                            <code className="font-bold">127.0.0.1</code> can be used.
                          </>
                        ) : (
                          <>
                            외부 서버 엔드포인트는 보안 정책상 차단됩니다.{' '}
                            <code className="font-bold">built-in://edge-ai</code> 또는{' '}
                            <code className="font-bold">localhost</code> /{' '}
                            <code className="font-bold">127.0.0.1</code>만 사용할 수 있습니다.
                          </>
                        )}
                      </span>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    <button
                      type="button"
                      onClick={() => updateLocalLlm({ endpoint: 'built-in://edge-ai', model: 'gemini-nano' })}
                      className="ui-pill min-h-[1.75rem]"
                    >
                      {t('edgeAiPreset')}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateLocalLlm({ endpoint: 'http://localhost:11434/v1', model: 'llama3.2' })}
                      className="ui-pill min-h-[1.75rem]"
                    >
                      {isEn ? 'Ollama Local (11434)' : 'Ollama 로컬 (11434)'}
                    </button>
                    {import.meta.env.DEV && (
                      <button
                        type="button"
                        onClick={() => updateLocalLlm({ endpoint: 'http://10.0.2.2:11434/v1', model: 'llama3.2' })}
                        className="ui-pill min-h-[1.75rem]"
                      >
                        {isEn ? 'Emulator (DEV)' : '에뮬레이터 (DEV)'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => updateLocalLlm({ endpoint: 'http://localhost:1234/v1', model: 'llama3.2' })}
                      className="ui-pill min-h-[1.75rem]"
                    >
                      LM Studio (1234)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-fluid-meta font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">
                    {isEn ? 'Model Name' : '모델명 (Model)'}
                  </label>
                  <input
                    type="text"
                    value={settings.localLlm.model}
                    onChange={(e) => updateLocalLlm({ model: e.target.value })}
                    className="ui-input font-mono"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {['llama3.2', 'phi3', 'mistral', 'gemma2'].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => updateLocalLlm({ model: m })}
                        className={`ui-pill min-h-[1.75rem] ${
                          settings.localLlm.model === m ? 'ui-pill-active' : ''
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isTestingLlm}
                  onClick={handleTestLlm}
                  className="ui-btn-primary w-full"
                >
                  {isTestingLlm ? (
                    <>
                      <RefreshCw size={13} className="animate-spin" /> {t('testingLlm')}
                    </>
                  ) : (
                    <>
                      <Server size={14} /> {isEn ? 'Test Local LLM Connection' : '로컬 LLM 연결 테스트'}
                    </>
                  )}
                </button>

                {llmTestStatus && (
                  <div
                    className={`p-2.5 rounded-xl text-fluid-meta font-medium ${
                      llmTestStatus.success
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {llmTestStatus.msg}
                  </div>
                )}
              </div>
            )}
          </SurfaceCard>
        </section>
      )}

      {/* Encrypted Backup Modal (Portal + Scroll-Lock) */}
      {backupModalMode &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={resetBackupModal}
            className="fixed inset-0 z-[9998] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl surface-card-elevated p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Lock size={18} className="text-semantic-accent" />
                  <h3 className="font-bold text-fluid-section">
                    {backupModalMode === 'export'
                      ? isEn
                        ? 'Export Encrypted Backup'
                        : '암호화 백업 내보내기'
                      : backupModalMode === 'importDecrypt'
                      ? isEn
                        ? 'Decrypt Backup File'
                        : '암호화 백업 복호화'
                      : isEn
                      ? 'Backup Restore Preview'
                      : '백업 복원 미리보기'}
                  </h3>
                </div>
                <button type="button" onClick={resetBackupModal} className="text-slate-400">
                  <X size={18} />
                </button>
              </div>

              {backupModalMode === 'export' && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {isEn
                      ? 'Enter a strong passphrase (10+ chars, mix 2+ of letters/numbers/symbols). Standard `age` v1 files decrypt outside this app via `age -d`.'
                      : '강력한 암호(10자 이상, 영문·숫자·특수문자 중 2종 이상)를 입력하세요. 표준 age v1 파일은 외부 `age -d`로 직접 복호화할 수 있습니다.'}
                  </p>
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl ui-segmented text-[11px]">
                    <button
                      type="button"
                      onClick={() => setBackupExportFormat('age-binary')}
                      className={`ui-segmented-btn ${backupExportFormat === 'age-binary' ? 'ui-segmented-btn-active' : ''}`}
                    >
                      {isEn ? 'age Standard' : 'age 표준'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBackupExportFormat('age-armored')}
                      className={`ui-segmented-btn ${backupExportFormat === 'age-armored' ? 'ui-segmented-btn-active' : ''}`}
                    >
                      {isEn ? 'age Text' : 'age 텍스트'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setBackupExportFormat('legacy-v2')}
                      className={`ui-segmented-btn ${backupExportFormat === 'legacy-v2' ? 'ui-segmented-btn-active' : ''}`}
                    >
                      {isEn ? 'Legacy v2' : '구버전 v2'}
                    </button>
                  </div>
                  <input
                    type="password"
                    value={backupPassphrase}
                    onChange={(e) => setBackupPassphrase(e.target.value)}
                    placeholder={isEn ? 'Enter passphrase (10+ chars)' : '백업 암호 입력 (10자 이상)'}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <input
                    type="password"
                    value={backupPassphraseConfirm}
                    onChange={(e) => setBackupPassphraseConfirm(e.target.value)}
                    placeholder={isEn ? 'Confirm passphrase' : '백업 암호 확인'}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  {backupError && <p className="text-xs font-bold text-rose-500">{backupError}</p>}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={isExportingBackup}
                      onClick={resetBackupModal}
                      className="ui-btn-secondary flex-1"
                    >
                      {t('cancel')}
                    </button>
                    <button
                      type="button"
                      disabled={isExportingBackup}
                      onClick={confirmEncryptedExport}
                      className="ui-btn-primary flex-1"
                    >
                      {isExportingBackup
                        ? isEn
                          ? 'Encrypting...'
                          : '암호화 중...'
                        : isEn
                        ? 'Save Encrypted'
                        : '암호화 저장'}
                    </button>
                  </div>
                </div>
              )}

              {backupModalMode === 'importDecrypt' && (
                <div className="space-y-3">
                  <input
                    type="password"
                    value={backupPassphrase}
                    onChange={(e) => setBackupPassphrase(e.target.value)}
                    placeholder={isEn ? 'Enter backup passphrase' : '백업 암호 입력'}
                    className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  {backupError && <p className="text-xs font-bold text-rose-500">{backupError}</p>}
                  <button
                    type="button"
                    onClick={handleDecryptBackupPreview}
                    className="ui-btn-primary w-full"
                  >
                    {isEn ? 'Decrypt & Preview' : '복호화 및 미리보기'}
                  </button>
                </div>
              )}

              {backupModalMode === 'importPreview' && importPreviewData && (
                <div className="space-y-3">
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                    {isEn
                      ? '⚠️ Restoring overwrites existing local records on this device (automatic rollback runs on failure).'
                      : '⚠️ 복원 시 현재 기기의 기존 기록을 덮어씁니다 (실패 시 기존 데이터로 자동 롤백됩니다).'}
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 text-xs space-y-1">
                    <p className="font-bold">
                      {importPreviewData.isEncrypted
                        ? isEn
                          ? `✓ SHA-256 Verified (${importPreviewData.formatLabel})`
                          : `✓ SHA-256 무결성 검증 완료 (${importPreviewData.formatLabel})`
                        : isEn
                        ? '⚠️ Legacy Plaintext JSON'
                        : '⚠️ 구버전 평문 JSON'}
                    </p>
                    <p>
                      {isEn
                        ? `${importPreviewData.conditionsCount} conditions · ${importPreviewData.logsCount} logs · ${importPreviewData.diaryCount} diary · ${importPreviewData.diagnosticsCount} diagnostics`
                        : `질병 ${importPreviewData.conditionsCount}건 · 기록 ${importPreviewData.logsCount}건 · 일기 ${importPreviewData.diaryCount}건 · 진료 ${importPreviewData.diagnosticsCount}건`}
                    </p>
                    {(importPreviewData.mediaCount > 0 || importPreviewData.hasSettings) && (
                      <p className="text-[11px] text-teal-600 dark:text-teal-400 font-semibold">
                        {isEn
                          ? `Includes ${importPreviewData.mediaCount} encrypted photos${importPreviewData.hasSettings ? ' + settings/presets' : ''}`
                          : `암호화 사진 ${importPreviewData.mediaCount}장${importPreviewData.hasSettings ? ' + 설정·프리셋 포함' : ''}`}
                      </p>
                    )}
                  </div>
                  {backupError && <p className="text-xs font-bold text-rose-500">{backupError}</p>}
                  <button
                    type="button"
                    onClick={confirmRestoreBackup}
                    className="w-full py-2.5 rounded-xl bg-amber-600 text-white text-xs font-bold"
                  >
                    {isEn ? 'Confirm Restore' : '복원 확정'}
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* TOTP 2FA Setup Modal (Google Authenticator + Aegis compatible) */}
      {totpModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={closeTotpSetupModal}
            className="fixed inset-0 z-[9998] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl surface-card-elevated p-5 space-y-4 max-h-[85vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <KeyRound size={18} className="text-semantic-accent" />
                  <h3 className="font-bold text-fluid-section">
                    {isEn ? 'Set Up 2FA (TOTP)' : '2단계 인증 (OTP 2FA) 설정'}
                  </h3>
                </div>
                <button type="button" onClick={closeTotpSetupModal} className="text-slate-400">
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-2 text-xs text-slate-500 dark:text-slate-400">
                <p>
                  {isEn
                    ? '1. Add this secret key to your authenticator app (Aegis, Google Authenticator, etc.).'
                    : '1. Google Authenticator 또는 Aegis 등 OTP 앱에 키를 등록하세요.'}
                </p>
                <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono text-[11px] text-slate-800 dark:text-slate-100 break-all flex items-center justify-between gap-2">
                  <span>{totpSecret}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void copySensitiveText(buildOtpAuthUri(totpSecret), {
                        ttlMs: 60_000,
                        label: 'Bignal OTP URI',
                      }).then(() => {
                        showToast(
                          isEn
                            ? 'OTP URI copied privately (auto-clears in 60s).'
                            : 'OTP 등록 URI가 보안 복사되었습니다. (60초 후 자동 비움)'
                        );
                      });
                    }}
                    className="shrink-0 px-2 py-1 rounded bg-teal-700 text-white text-[10px] font-bold flex items-center gap-1"
                  >
                    <Copy size={11} /> {t('copy')}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold text-amber-600 dark:text-amber-400">
                    {isEn ? '2. Save One-Time Recovery Codes' : '2. 일회용 복구 코드 보관'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      void copySensitiveText(totpRecoveryCodes.join('\n'), {
                        ttlMs: 60_000,
                        label: 'Bignal Recovery Codes',
                      }).then(() => {
                        showToast(t('totpRecoveryCodesCopied'));
                      });
                    }}
                    className="px-2 py-1 rounded bg-amber-600 text-white text-[10px] font-bold flex items-center gap-1"
                  >
                    <Copy size={11} /> {t('totpCopyRecoveryCodes')}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5 p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 font-mono text-[11px]">
                  {totpRecoveryCodes.map((code) => (
                    <div key={code}>{code}</div>
                  ))}
                </div>
                <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/80 dark:bg-rose-950/40 p-2.5 text-[11px] text-rose-700 dark:text-rose-300 space-y-0.5">
                  <p className="font-extrabold flex items-center gap-1">
                    <AlertCircle size={13} /> {t('totpPermanentLockoutTitle')}
                  </p>
                  <p className="leading-relaxed">{t('totpPermanentLockoutWarning')}</p>
                </div>
              </div>

              <div className="space-y-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={totpVerifyCode}
                  onChange={(e) => {
                    setTotpVerifyCode(e.target.value);
                    setTotpSetupError('');
                  }}
                  placeholder={isEn ? 'Enter 6-digit authenticator code' : '인증 앱 6자리 코드 입력'}
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-center font-mono text-sm font-bold tracking-widest"
                />
                {totpSetupError && (
                  <p className="text-xs font-bold text-rose-500 flex items-center gap-1">
                    <AlertCircle size={13} /> {totpSetupError}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={confirmEnableTotp}
                className="ui-btn-primary w-full"
              >
                {isEn ? 'Enable 2FA' : '2단계 인증 활성화'}
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* PIN / Passphrase Setup/Change/Unlock Verification Modal */}
      {pinModalMode && (
        <PinModal
          isOpen={true}
          mode={pinModalMode}
          secretMode={pinModalMode === 'unlock' ? secretMode : pinTargetSecretMode}
          expectedLength={pinLengthHint}
          title={
            pinModalMode === 'unlock'
              ? pendingSecurityAction === 'changePin' || pendingSecurityAction === 'switchPassphrase'
                ? isEn
                  ? 'Verify Current Credential'
                  : '현재 잠금 비밀번호 확인'
                : pendingSecurityAction === 'enableTotp'
                ? isEn
                  ? 'Verify Identity to Enable 2FA'
                  : '2단계 인증 설정을 위한 본인 확인'
                : pendingSecurityAction === 'disableTotp'
                ? isEn
                  ? 'Verify Identity to Disable 2FA'
                  : '2단계 인증 해제를 위한 본인 확인'
                : isEn
                ? 'Verify Identity for Biometrics'
                : '생체인증 설정을 위한 본인 확인'
              : pinTargetSecretMode === 'passphrase'
              ? isEn
                ? 'Set Vault Passphrase'
                : '장문 암호문 설정'
              : undefined
          }
          onSuccess={async (enteredPin) => {
            if (pinModalMode === 'unlock') {
              const res = await unlockApp(enteredPin);
              if (!res.success) {
                showToast(res.message || (isEn ? 'Incorrect credential.' : 'PIN/암호가 일치하지 않습니다.'));
                return;
              }
              if (pendingSecurityAction === 'changePin' || pendingSecurityAction === 'switchPassphrase') {
                setPendingSecurityAction(null);
                setPinModalMode('change');
              } else if (pendingSecurityAction === 'enableTotp') {
                setPendingSecurityAction(null);
                setPinModalMode(null);
                setTotpSecret(generateTotpSecret());
                setTotpRecoveryCodes(generateRecoveryCodes(8));
                setTotpVerifyCode('');
                setTotpSetupError('');
                setTotpModalOpen(true);
              } else if (pendingSecurityAction === 'disableTotp') {
                setPendingSecurityAction(null);
                setPinModalMode(null);
                setTotpDisableCode('');
                setTotpDisableError('');
                setTotpDisableModalOpen(true);
              } else if (pendingSecurityAction === 'toggleBiometric') {
                const targetState = !isBiometricEnabled;
                setPendingSecurityAction(null);
                setPinModalMode(null);
                const success = await toggleBiometric(targetState, enteredPin);
                showToast(
                  success
                    ? targetState
                      ? isEn
                        ? 'Biometric unlock enabled.'
                        : '생체인증이 활성화되었습니다.'
                      : isEn
                      ? 'Biometric unlock disabled.'
                      : '생체인증이 비활성화되었습니다.'
                    : isEn
                    ? 'Biometric setup cancelled or unavailable.'
                    : '생체인증 설정이 취소되었거나 지원되지 않습니다.'
                );
              }
              return;
            }
            const { biometricSynced } = await setupNewPin(enteredPin, {
              secretMode: pinTargetSecretMode,
            });
            setPinModalMode(null);
            showToast(
              biometricSynced
                ? t('pinSetSuccess')
                : isEn
                ? 'Credential changed, but biometrics were disabled because re-enrollment was cancelled.'
                : '암호가 변경되었으나 생체인증 재등록이 취소되어 생체인증이 비활성화되었습니다.'
            );
          }}
          onCancel={() => {
            setPinModalMode(null);
            setPendingSecurityAction(null);
          }}
        />
      )}

      {/* Plaintext CSV Export Security Warning Modal */}
      {csvWarningModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setCsvWarningModalOpen(false)}
            className="fixed inset-0 z-[9998] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertCircle size={18} className="text-amber-500" />
                  <h3 className="font-bold text-sm text-amber-800 dark:text-amber-300">
                    {isEn ? 'Unencrypted Plaintext CSV Warning' : '비암호화(평문) CSV 내보내기 주의'}
                  </h3>
                </div>
                <button type="button" onClick={() => setCsvWarningModalOpen(false)} className="text-slate-400">
                  <X size={18} />
                </button>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-1.5 leading-relaxed">
                <p className="font-bold">
                  {isEn ? 'CSV files are unencrypted plaintext.' : 'CSV 파일은 암호화되지 않은 평문 파일입니다.'}
                </p>
                <p>
                  {isEn
                    ? 'Condition names, pain scores, medications, and notes are stored in plain text. Avoid sharing over unencrypted messengers or cloud drives, and delete the file after use.'
                    : '질환명, 통증 수치, 복용 약물, 메모가 그대로 포함되므로 외부 메신저나 클라우드에 올리지 마시고, 진료 참고 후 다운로드 폴더에서 즉시 삭제해 주세요.'}
                </p>
                <p className="text-[11px] opacity-80">
                  {isEn
                    ? '* For device backups, use Encrypted Backup (AES-256 JSON).'
                    : '* 기기 백업용으로는 "JSON 암호화 백업 (AES-256)" 사용을 권장합니다.'}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCsvWarningModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold"
                >
                  {t('cancel')}
                </button>
                <button
                  type="button"
                  onClick={confirmExportCsv}
                  className="flex-1 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold"
                >
                  {isEn ? 'Export Anyway' : '위험 확인 후 내보내기'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* TOTP Disable Second-Factor Verification Modal */}
      {totpDisableModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setTotpDisableModalOpen(false)}
            className="fixed inset-0 z-[9998] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck size={18} className="text-rose-500" />
                  <h3 className="font-bold text-sm">
                    {isEn ? 'Confirm Disabling 2FA' : '2단계 인증 해제 확인'}
                  </h3>
                </div>
                <button type="button" onClick={() => setTotpDisableModalOpen(false)} className="text-slate-400">
                  <X size={18} />
                </button>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {isEn
                  ? 'Enter your current 6-digit OTP code or a one-time recovery code to disable 2FA.'
                  : '보안을 위해 현재 인증 앱의 6자리 OTP 코드 또는 일회용 복구 코드를 입력해야 2단계 인증을 해제할 수 있습니다.'}
              </p>
              <input
                type="text"
                autoFocus
                value={totpDisableCode}
                onChange={(e) => {
                  setTotpDisableCode(e.target.value);
                  setTotpDisableError('');
                }}
                placeholder={isEn ? '6-digit or recovery code' : '6자리 코드 또는 복구 코드'}
                className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-center font-mono text-sm font-bold tracking-widest"
              />
              {totpDisableError && (
                <p className="text-xs font-bold text-rose-500 flex items-center gap-1">
                  <AlertCircle size={13} /> {totpDisableError}
                </p>
              )}
              <button
                type="button"
                onClick={async () => {
                  const res = await disableTotp(totpDisableCode);
                  if (!res.success) {
                    setTotpDisableError(
                      res.message || (isEn ? 'Verification code does not match.' : '인증 코드가 일치하지 않습니다.')
                    );
                    return;
                  }
                  setTotpDisableModalOpen(false);
                  setTotpDisableCode('');
                  showToast(isEn ? 'Two-Factor Authentication disabled.' : '2단계 인증이 해제되었습니다.');
                }}
                className="w-full py-2.5 rounded-xl bg-rose-600 text-white font-bold text-xs"
              >
                {isEn ? 'Disable 2FA' : '2단계 인증 해제 확정'}
              </button>
            </div>
          </div>,
          document.body
        )}

      {/* One-time 16-digit OS Credential Emergency Recovery PIN Modal */}
      {osRecoveryPinModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[9998] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound size={18} className="text-amber-500" />
                <h3 className="font-bold text-sm">
                  {isEn ? 'Emergency Recovery PIN (16 Digits)' : '비상 복구 PIN (16자리) 보관 안내'}
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {isEn
                  ? 'Android invalidates keystore biometric keys if device fingerprints change. Record this 16-digit recovery PIN in a safe offline place.'
                  : '기기 지문 추가/변경 시 안드로이드 보안 정책으로 생체 키가 무효화될 수 있습니다. 아래 16자리 비상 복구 PIN을 안전한 곳에 기록해 두세요.'}
              </p>
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 font-mono text-sm font-bold text-center tracking-wider text-amber-900 dark:text-amber-200 select-all">
                {osRecoveryPinModal.replace(/(\d{4})(?=\d)/g, '$1-')}
              </div>
              <button
                type="button"
                onClick={() => setOsRecoveryPinModal(null)}
                className="ui-btn-primary w-full"
              >
                {isEn ? 'Saved Safely' : '안전하게 기록했습니다'}
              </button>
            </div>
          </div>,
          document.body
        )}

      {showDisclaimerModal && (
        <DisclaimerModal
          mode="view"
          acceptedAt={settings.disclaimerAcceptedAt}
          onClose={() => setShowDisclaimerModal(false)}
        />
      )}

      {showLicenseModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={isEn ? 'Open Source Licenses & GPLv3 Source' : '오픈소스 라이선스 및 GPLv3 원시코드 안내'}
            onClick={() => setShowLicenseModal(false)}
            className="fixed inset-0 z-[9998] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-3 max-h-[85vh] flex flex-col"
            >
              <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
                <div className="flex items-center gap-2">
                  <Shield size={18} className="text-teal-600 dark:text-teal-400" />
                  <h3 className="font-bold text-sm">
                    {isEn ? 'Open Source Licenses & GPLv3 Source' : '오픈소스 라이선스 및 GPLv3 원시코드 안내'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLicenseModal(false)}
                  aria-label={isEn ? 'Close' : '닫기'}
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] space-y-1 text-slate-600 dark:text-slate-300">
                <p className="font-bold text-slate-800 dark:text-slate-100">
                  GNU General Public License v3.0 only (GPL-3.0-only)
                </p>
                <p>
                  {isEn
                    ? 'Corresponding Source (GPLv3 §6): '
                    : '대응 원시코드 저장소 (GPLv3 제6조): '}
                  <a
                    href="https://github.com/vividori55790/Body_Signal"
                    target="_blank"
                    rel="noreferrer"
                    className="underline text-teal-600 dark:text-teal-400 break-all"
                  >
                    https://github.com/vividori55790/Body_Signal
                  </a>
                </p>
              </div>
              <pre className="flex-1 overflow-y-auto rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-[10px] leading-relaxed whitespace-pre-wrap font-mono text-slate-700 dark:text-slate-300">
                {licenseNoticesLoading
                  ? isEn
                    ? 'Loading third-party notices...'
                    : '서드파티 라이선스 고지를 불러오는 중...'
                  : licenseNoticesText}
              </pre>
              <button
                type="button"
                onClick={() => setShowLicenseModal(false)}
                className="ui-btn-primary w-full"
              >
                {isEn ? 'Close' : '닫기'}
              </button>
            </div>
          </div>,
          document.body
        )}

      <div className="text-center pt-2 space-y-2">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          <button
            type="button"
            onClick={() => {
              triggerHaptic();
              setShowDisclaimerModal(true);
            }}
            className="text-[11px] font-bold text-slate-500 hover:text-teal-600 dark:text-slate-400 underline underline-offset-2"
          >
            {isEn ? 'View Disclaimer & Terms' : '면책조항 및 이용 안내 보기'}
          </button>
          <button
            type="button"
            onClick={handleOpenLicenseModal}
            className="text-[11px] font-bold text-slate-500 hover:text-teal-600 dark:text-slate-400 underline underline-offset-2"
          >
            {isEn ? 'Open Source Licenses (GPLv3)' : '오픈소스 라이선스 (GPLv3)'}
          </button>
        </div>
        <div>
          <span className="ui-pill min-h-[1.75rem] text-slate-500 dark:text-slate-400">
            <Shield size={12} className="text-semantic-accent" />
            Body Signal Mobile v3.0.9 (Encrypted)
          </span>
        </div>
      </div>

      {deleteAuthModal}
    </PageShell>
  );
};

export default SettingsPage;
