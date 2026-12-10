export type Language = 'ko' | 'en';
export type LocaleId = string;
export type LanguagePreference = 'system' | LocaleId;

const koTranslations = {
    // Common
    appName: '바디 시그널',
    save: '저장',
    cancel: '취소',
    delete: '삭제',
    edit: '수정',
    confirm: '확인',
    back: '뒤로',
    close: '닫기',
    copy: '복사',
    copied: '복사되었습니다!',
    loading: '로딩 중...',
    error: '오류',
    success: '성공',

    // Nav
    navDash: '대시보드',
    navCalendar: '캘린더',
    navDiagnostics: '진단·실손',
    navHistory: '기록내역',
    navBriefing: '진료브리핑',
    navSettings: '설정',

    // Dashboard
    dashTitle: '증상 현황',
    dashSubtitle: '실시간 통증 및 상태 요약',
    avg7Days: '최근 7일 평균',
    activeConditions: '추적 중 질환',
    totalEntries: '총 기록 건수',
    outlook: '호전 상태',
    overallPainHeatmap: '종합 통증 히트맵',
    weeklyReview: '주간 통증 동향',
    startFirstRecord: '첫 증상 기록하기',
    startFirstRecordDesc: '현재 겪고 계신 신체 부위와 통증을 기록해 보세요. 데이터는 기기 내에 암호화되어 안전하게 보관됩니다.',
    createRecordBtn: '새 증상 기록 시작',
    showArchived: '완치/종료된 질환 보기',
    hideArchived: '완치/종료된 질환 숨기기',
    quickLog: '빠른 기록',
    archiveCondition: '완치/치료 종료',
    restoreCondition: '추적 재개',
    filterAll: '전체',
    filterCritical: '주의(7+)',
    filterImproved: '호전됨',
    quickConditionStep: '0. 연결 질병 (선택 · 미분류 가능)',
    quickConditionUnassigned: '원인 미상 (미분류 · 나중에 묶기)',

    // Entry Form
    entryTitle: '새 증상/통증 기록',
    editDiagnosticTitle: '진단 · 실손 기록 수정',
    editPainLogTitle: '증상 · 통증 기록 수정',
    saveChangesBtn: '수정 내용 저장',
    conditionContext: '질환 및 부위 선택',
    followUpMode: '기존 질환 추적',
    newConditionMode: '새 질환 등록',
    selectCondition: '추적할 질환 선택',
    chooseConditionPlaceholder: '-- 관리 중인 질환을 선택하세요 --',
    conditionLabel: '질환/증상명',
    conditionLabelPlaceholder: '예: 좌측 편두통, 긴장성 요통',
    bodyPart: '발생 부위 (바디맵 터치 또는 직접 입력)',
    bodyPartPlaceholder: '예: 머리, 목, 어깨, 허리 등',
    tapBodyMapInstruction: '아래 인체도에서 아픈 부위를 직접 터치하세요',
    onsetDate: '발병 일자',
    clinicalObservation: '통증 및 투약 관찰',
    timestamp: '기록 일시',
    painRating: '통증 강도 (NRS 1~10)',
    painRatingHelp: '1: 미세함 | 5: 일상 불편 | 10: 참을 수 없음',
    medicationLabel: '복용 약물 및 치료',
    medicationPlaceholder: '예: 아세트아미노펜 500mg 1정 복용',
    quickMedPresets: '자주 복용하는 약 (터치하여 자동 입력):',
    notesLabel: '구체적 증상 및 관찰 메모',
    notesPlaceholder: '어떤 상황에서 심해졌는지, 통증의 양상(찌름, 욱신거림 등)을 기록하세요.',
    quickSymptomPresets: '자주 쓰는 표현:',
    saveRecordBtn: '증상 기록 완료',

    // History
    historyTitle: '기록 히스토리',
    historySubtitle: '시간 경과에 따른 통증 추이',
    listView: '목록 보기',
    calendarView: '캘린더 히트맵',
    firstOccurrence: '최초 기록',
    worsened: '악화',
    improved: '호전',
    stable: '유지',
    editRecord: '기록 수정',
    editFullRecordHint: '전체 항목(PQRST · 부위) 수정',
    deleteRecord: '기록 삭제',
    treatment: '복용/치료',

    // Calendar
    calendarTitle: '건강 캘린더',
    dailyJournal: '하루 건강 일기 & 트리거 메모',
    dailyJournalPlaceholder: '오늘 스트레스, 수면 상태, 식사, 날씨 등 특이사항을 적어보세요...',
    journalSavedNotice: '로컬 자동 저장됨',
    noSymptomsForDay: '이 날짜에는 기록된 증상이 없습니다.',

    // Clinical Briefing (For Doctors & Nurses)
    briefingTitle: '의료진 진료 브리핑',
    briefingSubtitle: '의사·간호사에게 30초 만에 환자 상태 요약 전달',
    emrCopyBtn: 'EMR 진료기록용 텍스트 복사',
    emrCopiedToast: '의무기록(EMR) 양식 텍스트가 클립보드에 복사되었습니다!',
    chiefComplaint: '주요 질환 및 발병 정보',
    painDynamics: '통증 양상 및 통계 (NRS)',
    peakPain: '최고 통증',
    recentPain: '최근 통증',
    pharmacologicalResponse: '투약 이력 및 반응도',
    medicationAdherence: '투약 기록율',
    frequentMeds: '주요 복용 약제',
    affectedDistribution: '환부 집중 분포 (바디맵 기반)',
    privacyModeNotice: '환자의 사적인 일기는 마스킹되고, 순수 임상 데이터만 요약 표시됩니다.',
    noClinicalData: '아직 집계할 임상 기록이 없습니다. 먼저 증상을 기록해 주세요.',

    // Settings
    settingsTitle: '설정',
    settingsSubtitle: '보안, 알림, 테마 및 데이터 관리',
    localProfile: '로컬 프라이빗 모드',
    localProfileDesc: '외부 서버 전송 없이 내 기기에만 안전하게 보관됩니다',
    generalSection: '일반 설정',
    languageSetting: '언어 (Language)',
    languageSystem: '시스템 자동',
    themeSetting: '테마',
    themeLight: '라이트',
    themeDark: '다크',
    themeSystem: '시스템 설정 따름',
    themeAccentSetting: '강조 색상 (액센트)',
    themeAccentDesc: '라이트·다크 테마에 맞춰 대비가 자동 조절됩니다',
    accentEmerald: '에메랄드',
    accentTeal: '틸',
    accentBlue: '블루',
    accentIndigo: '인디고',
    accentRose: '로즈',
    accentAmber: '앰버',
    dailyReminder: '일일 기록 알림',
    dailyReminderDesc: '매일 지정된 시간에 통증 기록을 알립니다',
    reminderTimeSetting: '알림 시간',
    hapticsSetting: '터치 햅틱 진동',
    hapticsSettingDesc: '버튼 탭 및 슬라이더 조절 시 진동 피드백',
    quickSosSetting: '상시 긴급 통증 SOS 위젯 표시',
    quickSosSettingDesc: '화면 우하단에 1초 긴급 기록 플로팅 버튼 표시',
    privacySection: '보안 및 잠금',
    appLockPin: '앱 잠금 (암호화 PIN)',
    appLockPinDesc: '6자리 PIN 기반 AES-256 세션 키로 데이터 보호',
    changePin: 'PIN 변경',
    presetSection: '상용구 & 약물 관리',
    manageMedPresets: '자주 복용하는 약물 관리',
    addPresetBtn: '추가',
    storageSection: '데이터 백업 & 복원',
    exportJson: '전체 데이터 백업 (JSON)',
    exportJsonDesc: '기기 변경 또는 백업용 파일 다운로드',
    exportCsv: '진료용 CSV 리포트 내보내기',
    exportCsvDesc: '엑셀이나 스프레드시트에서 열람 가능한 보고서',
    exportCalendarIcs: '캘린더 파일 (.ics) 내보내기',
    importBackup: '백업 파일 복원',
    importBackupDesc: '이전에 저장한 JSON 백업 파일 불러오기',
    resetApp: '앱 데이터 완전 초기화',
    resetAppDesc: '기기 내 모든 건강 기록 및 설정 영구 삭제',
    resetConfirmPrompt: '정말로 모든 데이터를 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.',

    // Onboarding & Security & Pin
    onboardingBiometricTitle: '지문(생체인증)을 함께 켜고 시작할까요?',
    onboardingBiometricDesc: '잠금 해제와 삭제 본인 확인 시 지문을 사용할 수 있습니다. 생체 센서를 사용할 수 없거나 지문이 변경되어도 방금 설정한 6자리 PIN으로 언제든 안전하게 복호화할 수 있습니다.',
    onboardingBiometricPinNote: '6자리 앱 PIN은 항상 기본 암호화 키로 유지됩니다.',
    onboardingEnableBiometricBtn: '생체인증 함께 켜고 시작',
    onboardingPinOnlyBtn: '6자리 PIN만 사용할게요 (나중에 설정 가능)',
    onboardingBiometricFailed: '생체인증 등록이 취소되었거나 실패했습니다. 다시 시도하거나 6자리 PIN으로 시작할 수 있습니다.',
    totpPermanentLockoutTitle: '분실 시 영구 잠금 주의',
    totpPermanentLockoutWarning: '인증 앱(OTP 시크릿)과 일회용 복구 코드를 모두 분실하면 데이터를 복호화하거나 앱 잠금을 해제할 수 없습니다. 복구 코드를 반드시 오프라인으로 안전하게 백업하세요.',
    totpCopyRecoveryCodes: '복구 코드 복사',
    totpRecoveryCodesCopied: '일회용 복구 코드가 복사되었습니다. (60초 후 자동 비움)',
    enterPin: 'PIN 입력',
    setNewPin: '새 6자리 PIN 설정',
    confirmNewPin: 'PIN 확인 (한 번 더 입력)',
    pinIncorrect: 'PIN이 일치하지 않습니다.',
    pinMismatch: '입력하신 두 PIN이 서로 다릅니다.',
    pinSetSuccess: '앱 잠금 PIN이 성공적으로 설정되었습니다.',
    pinRemoved: '앱 잠금이 해제되었습니다.',
    tooManyAttempts: '입력 횟수를 초과했습니다. 잠시 후 다시 시도해 주세요.',
    biometricsSetting: '생체인식 (지문 / Face ID)',
    biometricsSettingDesc: '생체인증으로 PIN 입력 없이 안전하고 신속하게 잠금 해제',
    biometricVerifyPinPrompt: '보안을 위해 현재 설정된 6자리 PIN을 먼저 입력하세요.',

    // Local LLM & Edge AI
    localLlmSection: '로컬 LLM (오프라인 프라이빗 AI)',
    localLlmBadge: '데이터 유출 0%',
    localLlmIntegration: '로컬 LLM 임상 보조 연동',
    localLlmDesc: 'Ollama, LM Studio 또는 기기 내장 엣지 AI와 연동하여 진료 소견 요약',
    endpointUrlLabel: '엔드포인트 URL (OpenAI 호환)',
    modelNameLabel: '모델명 (Model)',
    testLlmBtn: '로컬 LLM 연결 테스트',
    testingLlm: '서버 핑 확인 중...',
    edgeAiPreset: '📱 모바일 내장 엣지 AI (온디바이스 Nano)',

    // Pain Selector
    painLevelTitle: '통증 레벨',
    painButtonMode: '버튼 모드',
    painSliderMode: '슬라이더 모드 (꾹 누르면 전환)',
    painMild: '경도',
    painModerate: '중등도',
    painSevere: '극심',
    painMildDesc: '🟢 1~3점: 가벼운 경도 통증 (일상생활 가능, 수면 방해 없음)',
    painModerateDesc: '🟡 4~6점: 중등도 통증 (일상생활 지장, 휴식 및 진통 필요)',
    painSevereDesc: '🔴 7~10점: 극심한 통증 (즉각 안정 및 의료진 처치 권장)',

    // Condition Detail
    conditionNotFound: '해당 질환 정보를 찾을 수 없습니다.',
    goHome: '홈으로 이동',
    editConditionInfo: '질환 정보 수정',
    fillAllConditionFields: '질환명, 발생 부위, 발병일을 모두 입력해 주세요.',
    currentPainLevel: '현재 통증 강도',
    cumulativeAvgPain: '누적 평균 통증',
    painTrendChart: '통증 추이 그래프',
    logHistoryTitle: '질환별 기록 내역',
    addLogForCondition: '이 질환 새 기록 추가',
    backExitPrompt: '뒤로가기 버튼을 한 번 더 누르면 앱이 종료됩니다.',
} as const;

export type TranslationKey = keyof typeof koTranslations;

const enTranslations: Record<TranslationKey, string> = {
    // Common
    appName: 'Body Signal',
    save: 'Save',
    cancel: 'Cancel',
    delete: 'Delete',
    edit: 'Edit',
    confirm: 'Confirm',
    back: 'Back',
    close: 'Close',
    copy: 'Copy',
    copied: 'Copied to clipboard!',
    loading: 'Loading...',
    error: 'Error',
    success: 'Success',

    // Nav
    navDash: 'Dashboard',
    navCalendar: 'Calendar',
    navDiagnostics: 'Claims',
    navHistory: 'History',
    navBriefing: 'Doctor View',
    navSettings: 'Settings',

    // Dashboard
    dashTitle: 'Overview',
    dashSubtitle: 'Clinical Symptom & Pain Summary',
    avg7Days: '7-Day Avg',
    activeConditions: 'Active Issues',
    totalEntries: 'Total Logs',
    outlook: 'Progress',
    overallPainHeatmap: 'Overall Pain Heatmap',
    weeklyReview: 'Weekly Review',
    startFirstRecord: 'Start First Record',
    startFirstRecordDesc: 'Record your physical symptoms and pain levels. Data is encrypted locally on this device.',
    createRecordBtn: 'Log New Symptom',
    showArchived: 'Show Archived Conditions',
    hideArchived: 'Hide Archived Conditions',
    quickLog: 'Quick Log',
    archiveCondition: 'Mark Resolved / Archive',
    restoreCondition: 'Reopen Condition',
    filterAll: 'All',
    filterCritical: 'Critical (7+)',
    filterImproved: 'Improved',
    quickConditionStep: '0. Condition Link (Optional)',
    quickConditionUnassigned: 'Unassigned Symptom (Group Later)',

    // Entry Form
    entryTitle: 'New Clinical Entry',
    editDiagnosticTitle: 'Edit Diagnostic & Claim Record',
    editPainLogTitle: 'Edit Symptom & Pain Entry',
    saveChangesBtn: 'Save Changes',
    conditionContext: 'Condition Context',
    followUpMode: 'Follow-up',
    newConditionMode: 'New Condition',
    selectCondition: 'Select Active Condition',
    chooseConditionPlaceholder: '-- Select condition to track --',
    conditionLabel: 'Condition Name',
    conditionLabelPlaceholder: 'e.g., Migraine, Lower Back Pain',
    bodyPart: 'Affected Body Part (Tap Map or Type)',
    bodyPartPlaceholder: 'e.g., Head, Neck, Lower Back',
    tapBodyMapInstruction: 'Tap the body diagram below to select the affected area',
    onsetDate: 'Onset Date',
    clinicalObservation: 'Clinical Observation',
    timestamp: 'Timestamp',
    painRating: 'Pain Rating (NRS 1~10)',
    painRatingHelp: '1: Mild | 5: Moderate | 10: Unbearable',
    medicationLabel: 'Medication & Treatment',
    medicationPlaceholder: 'e.g., 500mg Acetaminophen, Ice pack',
    quickMedPresets: 'Frequent Medications (Tap to fill):',
    notesLabel: 'Notes & Clinical Observations',
    notesPlaceholder: 'Describe triggers, pain quality (throbbing, sharp, dull)...',
    quickSymptomPresets: 'Common descriptors:',
    saveRecordBtn: 'Save Record',

    // History
    historyTitle: 'History',
    historySubtitle: 'Track your symptoms and trends over time',
    listView: 'List View',
    calendarView: 'Calendar Heatmap',
    firstOccurrence: 'First Log',
    worsened: 'Worsened',
    improved: 'Improved',
    stable: 'Stable',
    editRecord: 'Edit Record',
    editFullRecordHint: 'Edit full details (PQRST · Body Part)',
    deleteRecord: 'Delete Record',
    treatment: 'Treatment',

    // Calendar
    calendarTitle: 'Health Calendar',
    dailyJournal: 'Daily Journal & Triggers',
    dailyJournalPlaceholder: 'Note stress, sleep quality, diet, triggers for today...',
    journalSavedNotice: 'Saved locally',
    noSymptomsForDay: 'No symptoms logged for this day.',

    // Clinical Briefing (For Doctors & Nurses)
    briefingTitle: 'Clinical Briefing',
    briefingSubtitle: '30-second summary for doctors & nurses',
    emrCopyBtn: 'Copy EMR Summary Text',
    emrCopiedToast: 'Clinical summary copied to clipboard for EMR!',
    chiefComplaint: 'Chief Complaints & Onset',
    painDynamics: 'Pain Intensity & Dynamics (NRS)',
    peakPain: 'Peak Pain',
    recentPain: 'Recent Pain',
    pharmacologicalResponse: 'Medication Adherence & Response',
    medicationAdherence: 'Logged Adherence',
    frequentMeds: 'Frequent Medications',
    affectedDistribution: 'Topographical Distribution (Body Map)',
    privacyModeNotice: 'Private journals are masked. Only clinical metrics are summarized.',
    noClinicalData: 'No clinical data recorded yet. Please log your symptoms first.',

    // Settings
    settingsTitle: 'Settings',
    settingsSubtitle: 'Security, Notifications, Themes & Data',
    localProfile: 'Local Private Profile',
    localProfileDesc: 'Your health records stay encrypted on this device',
    generalSection: 'General',
    languageSetting: 'Language',
    languageSystem: 'System (Auto)',
    themeSetting: 'Theme',
    themeLight: 'Light',
    themeDark: 'Dark',
    themeSystem: 'Follow System',
    themeAccentSetting: 'Accent Color',
    themeAccentDesc: 'Contrast adapts automatically across Light and Dark modes',
    accentEmerald: 'Emerald',
    accentTeal: 'Teal',
    accentBlue: 'Blue',
    accentIndigo: 'Indigo',
    accentRose: 'Rose',
    accentAmber: 'Amber',
    dailyReminder: 'Daily Reminders',
    dailyReminderDesc: 'Alert you to log symptoms at a set time',
    reminderTimeSetting: 'Reminder Time',
    hapticsSetting: 'Haptic Feedback',
    hapticsSettingDesc: 'Vibration feedback on button taps and sliders',
    quickSosSetting: 'Persistent Emergency SOS Widget',
    quickSosSettingDesc: 'Show 1-sec acute pain logging floating button',
    privacySection: 'Security & Lock',
    appLockPin: 'App Lock (AES-256 PIN)',
    appLockPinDesc: 'Encrypt local storage with a mandatory 6-digit PIN',
    changePin: 'Change PIN',
    presetSection: 'Medications & Presets',
    manageMedPresets: 'Frequent Medications Presets',
    addPresetBtn: 'Add',
    storageSection: 'Data Backup & Restore',
    exportJson: 'Export Backup (JSON)',
    exportJsonDesc: 'Download encrypted backup file',
    exportCsv: 'Export CSV Clinical Report',
    exportCsvDesc: 'Spreadsheet format for doctor visits',
    exportCalendarIcs: 'Export to Calendar (.ics)',
    importBackup: 'Restore Backup',
    importBackupDesc: 'Restore previously saved JSON backup',
    resetApp: 'Reset Application',
    resetAppDesc: 'Permanently erase all local health data',
    resetConfirmPrompt: 'Are you sure you want to delete all local data? This cannot be undone.',

    // Onboarding & Security & Pin
    onboardingBiometricTitle: 'Enable Biometric Unlock Too?',
    onboardingBiometricDesc: 'Use your fingerprint or biometrics for quick unlocking and delete confirmation. Your 6-digit PIN remains active so you can always decrypt safely if biometrics fail or change.',
    onboardingBiometricPinNote: 'Your 6-digit App PIN always remains the primary recovery key.',
    onboardingEnableBiometricBtn: 'Enable Biometrics & Continue',
    onboardingPinOnlyBtn: 'Use 6-Digit PIN Only (Set later)',
    onboardingBiometricFailed: 'Biometric setup was cancelled or unavailable. You can retry or continue with your 6-digit PIN.',
    totpPermanentLockoutTitle: 'Permanent Lockout Risk if Lost',
    totpPermanentLockoutWarning: 'If you lose both your authenticator app secret and your one-time recovery codes, you will be permanently unable to unlock or decrypt local data. Back up your recovery codes offline before enabling.',
    totpCopyRecoveryCodes: 'Copy Recovery Codes',
    totpRecoveryCodesCopied: 'Recovery codes copied (clipboard clears in 60s).',
    enterPin: 'Enter PIN',
    setNewPin: 'Set New 6-digit PIN',
    confirmNewPin: 'Confirm New PIN',
    pinIncorrect: 'Incorrect PIN.',
    pinMismatch: 'PINs do not match.',
    pinSetSuccess: 'App Lock PIN enabled successfully.',
    pinRemoved: 'App Lock disabled.',
    tooManyAttempts: 'Too many attempts. Please try again later.',
    biometricsSetting: 'Biometrics (Fingerprint / Face ID)',
    biometricsSettingDesc: 'Unlock quickly and securely using biometrics instead of PIN',
    biometricVerifyPinPrompt: 'For security, please enter your current 6-digit PIN first.',

    // Local LLM & Edge AI
    localLlmSection: 'Local LLM (Private On-Device AI)',
    localLlmBadge: '0% Cloud Leak',
    localLlmIntegration: 'Local LLM Clinical Assistant',
    localLlmDesc: 'Integrate with Ollama, LM Studio, or built-in mobile Edge AI for private summaries',
    endpointUrlLabel: 'Endpoint URL (OpenAI-compatible)',
    modelNameLabel: 'Model Name',
    testLlmBtn: 'Test Local LLM Connection',
    testingLlm: 'Checking server ping...',
    edgeAiPreset: '📱 Built-in Edge AI (On-Device Nano)',

    // Pain Selector
    painLevelTitle: 'Pain Level',
    painButtonMode: 'Button Mode',
    painSliderMode: 'Slider Mode (Long-press)',
    painMild: 'Mild',
    painModerate: 'Moderate',
    painSevere: 'Severe',
    painMildDesc: '🟢 1~3: Mild pain (daily activities normal, sleep undisturbed)',
    painModerateDesc: '🟡 4~6: Moderate pain (affects daily activities, analgesia helpful)',
    painSevereDesc: '🔴 7~10: Severe pain (rest immediately, seek clinical evaluation)',

    // Condition Detail
    conditionNotFound: 'Condition information not found.',
    goHome: 'Back to Home',
    editConditionInfo: 'Edit Condition Info',
    fillAllConditionFields: 'Please enter condition name, affected body part, and onset date.',
    currentPainLevel: 'Current Pain Intensity',
    cumulativeAvgPain: 'Cumulative Average Pain',
    painTrendChart: 'Pain Trend Chart',
    logHistoryTitle: 'Condition Log History',
    addLogForCondition: 'Add Log for this Condition',
    backExitPrompt: 'Press back again to exit the app.',
};

export const translations: Record<Language, Record<TranslationKey, string>> = {
  ko: koTranslations,
  en: enTranslations,
};

export type LocalePack = Partial<Record<TranslationKey, string>>;

const dynamicLocaleRegistry: Record<string, LocalePack> = {
  ko: koTranslations,
  en: enTranslations,
};

// Optional lazy-loaded locale packs (drop-in ./locales/<locale>.json scales to 100+ languages)
type LocaleLoader = () => Promise<{ default?: LocalePack } & LocalePack>;
const localeModules: Record<string, LocaleLoader> =
  typeof (import.meta as unknown as { glob?: unknown }).glob === 'function'
    ? ((import.meta as unknown as { glob: (p: string) => Record<string, LocaleLoader> }).glob(
        './locales/*.json'
      ) || {})
    : {};

const RTL_LANG_PREFIXES = new Set(['ar', 'he', 'fa', 'ur', 'ps', 'ku', 'sd', 'yi']);

/**
 * Registers or merges a runtime locale pack (supports partial translations with fallback).
 */
export function registerLocalePack(locale: string, pack: LocalePack): void {
  const norm = normalizeLocaleTag(locale);
  if (!norm) return;
  dynamicLocaleRegistry[norm] = { ...(dynamicLocaleRegistry[norm] || {}), ...pack };
}

export function normalizeLocaleTag(tag?: string | null): string {
  const cleaned = (tag || '').trim().replace(/_/g, '-');
  if (!cleaned) return '';
  const parts = cleaned.split('-');
  if (parts.length === 1) return parts[0].toLowerCase();
  return `${parts[0].toLowerCase()}-${parts.slice(1).join('-')}`;
}

export function getSupportedLocales(): string[] {
  const keys = new Set<string>(Object.keys(dynamicLocaleRegistry));
  for (const pathKey of Object.keys(localeModules)) {
    const match = pathKey.match(/\/([^/]+)\.json$/);
    if (match?.[1]) keys.add(normalizeLocaleTag(match[1]));
  }
  return Array.from(keys);
}

export function getLocaleDirection(locale: string): 'ltr' | 'rtl' {
  const base = normalizeLocaleTag(locale).split('-')[0];
  return RTL_LANG_PREFIXES.has(base) ? 'rtl' : 'ltr';
}

/**
 * Resolves the active OS/browser locale against registered/available locale packs.
 * Falls back cleanly along subtag chain (`zh-TW` -> `zh` -> `en`).
 */
export function resolveSystemLocale(navigatorLocales?: readonly string[]): string {
  const candidates: string[] = [];
  if (Array.isArray(navigatorLocales) && navigatorLocales.length > 0) {
    candidates.push(...navigatorLocales);
  } else if (typeof navigator !== 'undefined') {
    if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
      candidates.push(...navigator.languages);
    } else if (navigator.language) {
      candidates.push(navigator.language);
    }
  }

  const supported = new Set(getSupportedLocales());
  for (const raw of candidates) {
    const norm = normalizeLocaleTag(raw);
    if (!norm) continue;
    if (supported.has(norm)) return norm;
    const base = norm.split('-')[0];
    if (supported.has(base)) return base;
  }
  return 'en';
}

export function resolveActiveLocale(preference?: string | null): string {
  const pref = normalizeLocaleTag(preference);
  if (!pref || pref === 'system') {
    return resolveSystemLocale();
  }
  const supported = new Set(getSupportedLocales());
  if (supported.has(pref)) return pref;
  const base = pref.split('-')[0];
  if (supported.has(base)) return base;
  return 'en';
}

export async function loadLocalePack(locale: string): Promise<boolean> {
  const norm = normalizeLocaleTag(locale);
  if (!norm) return false;
  if (dynamicLocaleRegistry[norm] && Object.keys(dynamicLocaleRegistry[norm]).length >= Object.keys(enTranslations).length) {
    return true;
  }
  const base = norm.split('-')[0];
  const loaderEntry = Object.entries(localeModules).find(([p]) => {
    const fileCode = normalizeLocaleTag(p.match(/\/([^/]+)\.json$/)?.[1] || '');
    return fileCode === norm || fileCode === base;
  });
  if (!loaderEntry) return false;
  try {
    const mod = await loaderEntry[1]();
    const pack = (mod?.default || mod) as LocalePack;
    if (pack && typeof pack === 'object') {
      registerLocalePack(norm, pack);
      return true;
    }
  } catch {
    // fallback chain remains active
  }
  return false;
}

/**
 * Centralized translation resolver with multi-step fallback chain and `{token}` interpolation.
 * Fallback chain: exact locale -> base language subtag -> English -> Korean -> key.
 */
export function translate(
  language: string | undefined,
  key: TranslationKey,
  params?: Record<string, string | number>
): string {
  const norm = normalizeLocaleTag(language) || 'ko';
  const base = norm.split('-')[0];
  let text =
    dynamicLocaleRegistry[norm]?.[key] ??
    dynamicLocaleRegistry[base]?.[key] ??
    enTranslations[key] ??
    koTranslations[key] ??
    key;
  if (params) {
    for (const [token, val] of Object.entries(params)) {
      text = text.replace(new RegExp(`\\{${token}\\}`, 'g'), String(val));
    }
  }
  return text;
}

export function formatLocalizedDate(
  dateInput: Date | string | number,
  locale: string = 'ko',
  options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' }
): string {
  const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(dt.getTime())) return String(dateInput || '');
  try {
    return new Intl.DateTimeFormat(locale, options).format(dt);
  } catch {
    return new Intl.DateTimeFormat('en', options).format(dt);
  }
}

export function formatLocalizedNumber(
  value: number,
  locale: string = 'ko',
  options?: Intl.NumberFormatOptions
): string {
  try {
    return new Intl.NumberFormat(locale, options).format(value);
  } catch {
    return new Intl.NumberFormat('en', options).format(value);
  }
}

export function formatLocalizedCurrency(amount: number, locale: string = 'ko', currency = 'KRW'): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${amount} ${currency}`;
  }
}
