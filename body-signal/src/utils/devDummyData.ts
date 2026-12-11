import {
  CURRENT_SCHEMA_VERSION,
  Condition,
  DiagnosticRecord,
  DiaryEntry,
  HealthDataPayload,
  MedicationPreset,
  PainLog,
  UNASSIGNED_CONDITION_ID,
  UserSettings,
} from '../types/health';
import { computeDiagnosticSignature, computeRecordSignature } from './crypto';
import { toLocalYmd } from './dateUtils';

function daysAgoIso(days: number, hour = 9, minute = 30): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function daysAgoYmd(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return toLocalYmd(d);
}

/**
 * Generates an anonymized, schema-valid, SHA-256 signed v3.0.0 demo dataset
 * strictly for local Vite development (`import.meta.env.DEV`).
 */
export async function buildDevDummyBackupJson(currentSettings: UserSettings): Promise<string> {
  const conditions: Condition[] = [
    {
      id: 'cond-demo-back',
      label: '요추 염좌',
      bodyPart: '허리/요통',
      bodyPartIds: ['back-lumbar'],
      onsetDate: daysAgoYmd(14),
      isArchived: false,
      domain: 'physical',
      trackingMode: 'pain',
      baselineIntensity: 8,
      targetIntensity: 2,
      goalNote: '오전 기상 시 뻐근함 3점 이하 유지',
      consultNotes: '다음 내원 시 도수치료 병행 여부 및 스트레칭 강도 문의 예정',
    },
    {
      id: 'cond-demo-knee',
      label: '우측 무릎 관절 부담',
      bodyPart: '무릎/관절',
      bodyPartIds: ['front-knee-r'],
      onsetDate: daysAgoYmd(10),
      isArchived: false,
      domain: 'physical',
      trackingMode: 'pain',
      consultNotes: '계단 내려갈 때 앞쪽 시큰거림 기록 공유',
    },
    {
      id: 'cond-demo-skin',
      label: '팔꿈치 피부 건조',
      bodyPart: '팔/팔꿈치',
      bodyPartIds: ['front-arm-r'],
      onsetDate: daysAgoYmd(7),
      isArchived: false,
      domain: 'systemic',
      trackingMode: 'symptom_burden',
      consultNotes: '야간 가려움 빈도 변화 관찰 중',
    },
    {
      id: 'cond-demo-merge-src',
      label: '허리 뻐근함 (초기 메모)',
      bodyPart: '허리/요통',
      bodyPartIds: ['back-lumbar'],
      onsetDate: daysAgoYmd(16),
      isArchived: false,
      domain: 'physical',
      trackingMode: 'pain',
    },
  ];

  const demoMeds: MedicationPreset[] = [
    {
      id: 'med-demo-shared',
      name: '이부프로펜',
      dosage: '400mg',
      conditionId: 'cond-demo-back',
      conditionIds: ['cond-demo-back', 'cond-demo-knee'],
      isActive: true,
      startedAt: daysAgoYmd(12),
      scheduleSlots: ['morning', 'evening'],
      remainingCount: 2,
      totalCount: 10,
      unit: '정',
      lowStockThreshold: 3,
    },
    {
      id: 'med-demo-relaxant',
      name: '근이완제',
      dosage: '50mg',
      conditionId: 'cond-demo-back',
      conditionIds: ['cond-demo-back'],
      isActive: true,
      startedAt: daysAgoYmd(10),
      scheduleSlots: ['bedtime'],
      remainingCount: 12,
      totalCount: 20,
      unit: '정',
      lowStockThreshold: 4,
    },
    {
      id: 'med-demo-ointment',
      name: '보습 연고',
      conditionId: 'cond-demo-skin',
      conditionIds: ['cond-demo-skin'],
      isActive: true,
      startedAt: daysAgoYmd(7),
      isPrn: true,
      remainingCount: 1,
      totalCount: 1,
      unit: '개',
      lowStockThreshold: 1,
    },
    {
      id: 'med-demo-global',
      name: '아세트아미노펜',
      dosage: '500mg',
      isActive: true,
      remainingCount: 8,
      totalCount: 10,
      unit: '정',
      lowStockThreshold: 3,
    },
  ];

  const rawLogs: PainLog[] = [
    {
      id: 'log-demo-1',
      conditionId: 'cond-demo-back',
      date: daysAgoIso(12, 8, 30),
      intensity: 8,
      medication: '이부프로펜 400mg',
      medicationIds: ['med-demo-shared'],
      notes: '아침에 허리를 숙일 때 찌릿함',
      painQuality: ['찌릿함', '묵직함'],
      painQualityCodes: ['sharp_stabbing', 'aching_heavy'],
      radiation: '엉덩이',
      triggers: ['오래 앉음'],
      reliefFactors: ['휴식'],
      redFlags: [],
      postMedIntensity: 5,
      postMedEvaluatedAt: daysAgoIso(12, 10, 0),
      inputSource: 'manual',
    },
    {
      id: 'log-demo-2',
      conditionId: 'cond-demo-back',
      date: daysAgoIso(8, 14, 15),
      intensity: 6,
      medication: '이부프로펜 400mg, 근이완제 50mg',
      medicationIds: ['med-demo-shared', 'med-demo-relaxant'],
      notes: '오후 회의 후 뻐근함 재발',
      painQuality: ['욱신거림'],
      painQualityCodes: ['throbbing'],
      radiation: '',
      triggers: ['오래 앉음'],
      reliefFactors: ['온찜질'],
      redFlags: [],
      postMedIntensity: 3,
      postMedEvaluatedAt: daysAgoIso(8, 16, 0),
      inputSource: 'manual',
      revisions: [
        {
          editedAt: daysAgoIso(8, 15, 0),
          reason: 'edit',
          previous: {
            conditionId: 'cond-demo-back',
            date: daysAgoIso(8, 14, 15),
            intensity: 7,
            medication: '이부프로펜 400mg',
            notes: '오후 회의 후 통증',
          },
        },
      ],
    },
    {
      id: 'log-demo-3',
      conditionId: 'cond-demo-back',
      date: daysAgoIso(2, 9, 0),
      intensity: 4,
      medication: '근이완제 50mg',
      medicationIds: ['med-demo-relaxant'],
      notes: '스트레칭 후 한결 가벼움',
      painQuality: ['뻐근함'],
      painQualityCodes: ['stiff'],
      radiation: '',
      triggers: [],
      reliefFactors: ['스트레칭'],
      redFlags: [],
      inputSource: 'manual',
    },
    {
      id: 'log-demo-4',
      conditionId: 'cond-demo-knee',
      date: daysAgoIso(6, 18, 20),
      intensity: 6,
      medication: '이부프로펜 400mg',
      medicationIds: ['med-demo-shared'],
      notes: '계단 하강 시 시큰거림',
      painQuality: ['시큰거림'],
      radiation: '',
      triggers: ['계단 오르내림'],
      reliefFactors: ['냉찜질'],
      redFlags: [],
      inputSource: 'manual',
    },
    {
      id: 'log-demo-5',
      conditionId: 'cond-demo-knee',
      date: daysAgoIso(1, 20, 10),
      intensity: 4,
      medication: '',
      notes: '평지 보행 시 무리 없음',
      painQuality: [],
      radiation: '',
      triggers: [],
      reliefFactors: ['휴식'],
      redFlags: [],
      inputSource: 'quick',
    },
    {
      id: 'log-demo-6',
      conditionId: 'cond-demo-skin',
      date: daysAgoIso(3, 22, 0),
      intensity: 5,
      medication: '보습 연고',
      medicationIds: ['med-demo-ointment'],
      notes: '샤워 후 건조감과 가려움',
      symptomCategory: 'skin_lesion',
      severityScore: 5,
      followUpSymptomCodes: ['itching', 'dryness_flaking'],
      painQuality: [],
      radiation: '',
      triggers: [],
      reliefFactors: [],
      redFlags: [],
      inputSource: 'manual',
    },
    {
      id: 'log-demo-7',
      conditionId: 'cond-demo-merge-src',
      date: daysAgoIso(15, 19, 0),
      intensity: 5,
      medication: '',
      notes: '초기 허리 불편감 메모 (병합 테스트용)',
      painQuality: ['묵직함'],
      radiation: '',
      triggers: [],
      reliefFactors: [],
      redFlags: [],
      inputSource: 'quick',
    },
    {
      id: 'log-demo-unassigned',
      conditionId: UNASSIGNED_CONDITION_ID,
      date: daysAgoIso(1, 11, 30),
      intensity: 5,
      medication: '아세트아미노펜 500mg',
      medicationIds: ['med-demo-global'],
      bodyPartOverride: '머리/두통',
      notes: '오전 가벼운 두통 (미분류 테스트용)',
      painQuality: ['욱신거림'],
      radiation: '',
      triggers: [],
      reliefFactors: ['휴식'],
      redFlags: [],
      inputSource: 'quick',
    },
  ];

  // Sign logs in chronological chain order so verifyAuditChain() passes 100%
  const signedLogs: PainLog[] = [];
  let prevSig = '';
  for (let idx = 0; idx < rawLogs.length; idx++) {
    const base: PainLog = {
      ...rawLogs[idx],
      chainIndex: idx,
      prevSignature: prevSig,
      signedAt: rawLogs[idx].date,
    };
    base.signature = await computeRecordSignature(base, prevSig);
    prevSig = base.signature;
    signedLogs.push(base);
  }
  signedLogs.reverse();

  const rawDiagnostics: DiagnosticRecord[] = [
    {
      id: 'diag-demo-1',
      conditionId: 'cond-demo-back',
      recordType: 'exam',
      diagnosisDate: daysAgoYmd(11),
      diagnosisName: '요추 X-ray 검사 및 염좌 소견',
      hospitalName: '서울바른정형외과',
      department: '정형외과',
      departmentId: 'orthopedics',
      amountKrw: 42000,
      notes: '초진 및 영상 촬영 영수증 보관',
      consultNotes: '2주간 무리한 허리 굴곡 피하고 경과 관찰 안내',
      photoIds: [],
      claimStatus: 'pending',
      claimDeadlineYears: 3,
      createdAt: daysAgoIso(11, 15, 0),
      updatedAt: daysAgoIso(11, 15, 0),
      inputSource: 'manual',
      revisions: [
        {
          editedAt: daysAgoIso(10, 10, 0),
          reason: 'edit',
          previous: {
            conditionId: 'cond-demo-back',
            recordType: 'diagnosis',
            diagnosisDate: daysAgoYmd(11),
            diagnosisName: '요추 X-ray 검사',
            hospitalName: '서울바른정형외과',
            claimStatus: 'pending',
          },
        },
      ],
    },
    {
      id: 'diag-demo-2',
      conditionId: 'cond-demo-knee',
      recordType: 'visit',
      diagnosisDate: daysAgoYmd(5),
      diagnosisName: '우측 무릎 외래 진료',
      hospitalName: '서울바른정형외과',
      department: '정형외과',
      departmentId: 'orthopedics',
      amountKrw: 18500,
      notes: '물리치료 1회 포함',
      consultNotes: '대퇴사두근 강화 운동 권장',
      photoIds: [],
      claimStatus: 'claimed',
      claimDeadlineYears: 3,
      claimedAt: daysAgoYmd(2),
      createdAt: daysAgoIso(5, 16, 30),
      updatedAt: daysAgoIso(2, 12, 0),
      inputSource: 'manual',
    },
  ];

  const signedDiagnostics: DiagnosticRecord[] = [];
  let prevDiagSig = '';
  for (const diag of rawDiagnostics) {
    const entry: DiagnosticRecord = {
      ...diag,
      prevSignature: prevDiagSig,
      signedAt: diag.updatedAt,
    };
    entry.signature = await computeDiagnosticSignature(entry, prevDiagSig);
    prevDiagSig = entry.signature;
    signedDiagnostics.push(entry);
  }

  const diaryEntries: DiaryEntry[] = [
    {
      date: daysAgoYmd(2),
      text: '아침 10분 스트레칭 후 허리 뻐근함이 전날보다 줄어듦.',
      updatedAt: daysAgoIso(2, 21, 0),
      conditionId: 'cond-demo-back',
      conditionIds: ['cond-demo-back'],
    },
    {
      date: daysAgoYmd(0),
      text: '물 1.5L 이상 섭취, 저녁 산책 20분 완료.',
      updatedAt: daysAgoIso(0, 19, 0),
    },
  ];

  const payload: HealthDataPayload & { settings: UserSettings } = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    conditions,
    logs: signedLogs,
    diaryEntries,
    diagnosticRecords: signedDiagnostics,
    lastUpdated: new Date().toISOString(),
    settings: {
      ...currentSettings,
      showDiagnosticsTab: true,
      medicationPresets: demoMeds,
    },
  };

  return JSON.stringify(payload);
}
