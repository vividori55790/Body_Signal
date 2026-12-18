import { openDB, DBSchema, IDBPDatabase } from 'idb';
import {
  DEFAULT_USER_SETTINGS,
  CURRENT_SCHEMA_VERSION,
  Condition,
  ConditionSchema,
  DiagnosticRecord,
  DiagnosticRecordSchema,
  DiaryEntry,
  DiaryEntrySchema,
  HealthDataPayload,
  HealthDataPayloadSchema,
  PainLog,
  PainLogSchema,
  UNASSIGNED_CONDITION_ID,
  UserSettings,
  UserSettingsSchema,
} from '../types/health';
import {
  resolveBodyPartIds,
  resolvePqrstCodes,
} from './clinicalTaxonomy';
import {
  normalizeMedicationConditionLinks,
  normalizeMedicationNameDosage,
} from './medication';
import {
  EncryptedPackage,
  SESSION_KEY_TOKEN,
  encryptWithPin,
  decryptWithPin,
  encryptWithActiveSessionKey,
  decryptWithActiveSessionKey,
  hasActiveSessionCryptoKey,
  encryptWithDeviceKey,
  decryptWithDeviceKey,
  generateDeviceMasterKeyHex,
  importKeyFromHex,
  sanitizeDangerousJsonKeys,
} from './crypto';
import SecureAuth, { isNativeAndroidSecureAuth } from './secureAuthBridge';
import { DEFAULT_LLM_CONFIG } from './localLlm';
import { normalizeIsoTimestamp, normalizeLocalYmd } from './dateUtils';
import { isRecord } from './errors';

const DB_NAME = 'bignal_mobile_db';
const DB_VERSION = 3;
const LEGACY_STORAGE_KEY = 'bs-data-v2';
const HEALTH_DATA_AAD = 'bignal:v2|app_state|health_data';
const USER_SETTINGS_PUBLIC_AAD = 'bignal:v2|app_state|user_settings';
const USER_SETTINGS_PRIVATE_AAD = 'bignal:v2|app_state|user_settings_private';

export type VaultSecretMode = 'pin6' | 'passphrase' | 'os_credential';

interface BignalDBSchema extends DBSchema {
  app_state: {
    key: string;
    value: unknown;
  };
  device_key_store: {
    key: string;
    value: string;
  };
  encrypted_media: {
    key: string;
    value: EncryptedPackage;
  };
}

function isEncryptedPackage(value: unknown): value is EncryptedPackage {
  return (
    isRecord(value) &&
    value.v === 1 &&
    typeof value.salt === 'string' &&
    typeof value.ct === 'string'
  );
}

let dbPromise: Promise<IDBPDatabase<BignalDBSchema>> | null = null;

export function getDB(): Promise<IDBPDatabase<BignalDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<BignalDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('app_state')) {
          db.createObjectStore('app_state');
        }
        if (!db.objectStoreNames.contains('device_key_store')) {
          db.createObjectStore('device_key_store');
        }
        if (!db.objectStoreNames.contains('encrypted_media')) {
          db.createObjectStore('encrypted_media');
        }
      },
    });
  }
  return dbPromise;
}

export const DEFAULT_SETTINGS: UserSettings = DEFAULT_USER_SETTINGS;

const EMPTY_HEALTH_DATA: HealthDataPayload = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  conditions: [],
  logs: [],
  diaryEntries: [],
  diagnosticRecords: [],
  settings: DEFAULT_SETTINGS,
  lastUpdated: new Date().toISOString(),
};

export interface PayloadRecoveryResult {
  payload: HealthDataPayload;
  recoveredWarnings: string[];
  didMigrate: boolean;
}

/**
 * Parses decrypted JSON text with emergency substring extraction fallback
 * in case trailing/leading framing corruption occurred.
 */
export function extractHealthPayloadJson(rawText: string): unknown {
  const trimmed = (rawText || '').trim();
  try {
    return JSON.parse(trimmed);
  } catch (err) {
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
      } catch {
        // fall through to original error
      }
    }
    throw err;
  }
}

function normalizeConditionCandidate(raw: unknown): Condition | null {
  if (!isRecord(raw)) return null;
  const candidate = {
    ...raw,
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : crypto.randomUUID(),
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label.trim() : '미지정',
    bodyPart: typeof raw.bodyPart === 'string' && raw.bodyPart.trim() ? raw.bodyPart.trim() : '미지정',
    onsetDate: normalizeLocalYmd(typeof raw.onsetDate === 'string' ? raw.onsetDate : undefined),
    isArchived: Boolean(raw.isArchived),
  };
  const parsed = ConditionSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

function normalizePainLogCandidate(raw: unknown): PainLog | null {
  if (!isRecord(raw)) return null;
  const rawInt = Number(raw.intensity);
  const clampedIntensity = Number.isFinite(rawInt)
    ? Math.max(1, Math.min(10, Math.round(rawInt)))
    : 5;
  const rawPostInt =
    raw.postMedIntensity !== undefined && raw.postMedIntensity !== null && raw.postMedIntensity !== ''
      ? Number(raw.postMedIntensity)
      : undefined;
  const clampedPostMed =
    rawPostInt !== undefined && Number.isFinite(rawPostInt)
      ? Math.max(0, Math.min(10, Math.round(rawPostInt)))
      : undefined;

  const candidate = {
    ...raw,
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : crypto.randomUUID(),
    conditionId:
      typeof raw.conditionId === 'string' && raw.conditionId.trim()
        ? raw.conditionId.trim()
        : UNASSIGNED_CONDITION_ID,
    date: normalizeIsoTimestamp(typeof raw.date === 'string' ? raw.date : undefined),
    intensity: clampedIntensity,
    medication: typeof raw.medication === 'string' ? raw.medication.slice(0, 500) : '',
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, 5000) : '',
    postMedIntensity: clampedPostMed,
    signedAt: typeof raw.signedAt === 'string' ? normalizeIsoTimestamp(raw.signedAt) : undefined,
    deletedAt: typeof raw.deletedAt === 'string' ? normalizeIsoTimestamp(raw.deletedAt) : undefined,
  };
  const parsed = PainLogSchema.safeParse(candidate);
  return parsed.success ? (parsed.data as PainLog) : null;
}

function normalizeDiaryCandidate(raw: unknown): DiaryEntry | null {
  if (!isRecord(raw)) return null;
  const candidate = {
    ...raw,
    date: normalizeLocalYmd(typeof raw.date === 'string' ? raw.date : undefined),
    text: typeof raw.text === 'string' ? raw.text.slice(0, 5000) : '',
    updatedAt: normalizeIsoTimestamp(typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined),
  };
  const parsed = DiaryEntrySchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

function normalizeDiagnosticCandidate(raw: unknown): DiagnosticRecord | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.diagnosisName !== 'string' || !raw.diagnosisName.trim()) return null;
  const nowIso = new Date().toISOString();
  const rawAmt =
    raw.amountKrw !== undefined && raw.amountKrw !== null && raw.amountKrw !== ''
      ? Number(raw.amountKrw)
      : undefined;
  const candidate = {
    ...raw,
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : crypto.randomUUID(),
    diagnosisDate: normalizeLocalYmd(
      typeof raw.diagnosisDate === 'string' ? raw.diagnosisDate : undefined
    ),
    diagnosisName: raw.diagnosisName.trim(),
    amountKrw: rawAmt !== undefined && Number.isFinite(rawAmt) && rawAmt >= 0 ? rawAmt : undefined,
    photoIds: Array.isArray(raw.photoIds)
      ? raw.photoIds.filter((p: unknown): p is string => typeof p === 'string')
      : [],
    createdAt: normalizeIsoTimestamp(
      typeof raw.createdAt === 'string' ? raw.createdAt : undefined,
      nowIso
    ),
    updatedAt: normalizeIsoTimestamp(
      typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
      nowIso
    ),
    signedAt: typeof raw.signedAt === 'string' ? normalizeIsoTimestamp(raw.signedAt) : undefined,
    deletedAt: typeof raw.deletedAt === 'string' ? normalizeIsoTimestamp(raw.deletedAt) : undefined,
  };
  const parsed = DiagnosticRecordSchema.safeParse(candidate);
  return parsed.success ? (parsed.data as DiagnosticRecord) : null;
}

/**
 * Validates and normalizes a decoded HealthDataPayload with record-level safeParse recovery.
 * Never locks out valid user records due to 1 malformed entry.
 */
function enrichConditionTaxonomy(c: Condition): { item: Condition; changed: boolean } {
  if (c.bodyPartIds && c.bodyPartIds.length > 0) return { item: c, changed: false };
  const inferred = resolveBodyPartIds(c.bodyPart);
  if (inferred.length === 0) return { item: c, changed: false };
  return { item: { ...c, bodyPartIds: inferred }, changed: true };
}

function enrichPainLogTaxonomy(l: PainLog): { item: PainLog; changed: boolean } {
  let changed = false;
  const next: PainLog = { ...l };
  if ((!next.bodyPartOverrideIds || next.bodyPartOverrideIds.length === 0) && next.bodyPartOverride) {
    const ids = resolveBodyPartIds(next.bodyPartOverride);
    if (ids.length > 0) {
      next.bodyPartOverrideIds = ids;
      changed = true;
    }
  }
  if ((!next.painQualityCodes || next.painQualityCodes.length === 0) && next.painQuality?.length) {
    next.painQualityCodes = resolvePqrstCodes('quality', next.painQuality);
    changed = true;
  }
  if ((!next.radiationCodes || next.radiationCodes.length === 0) && next.radiation) {
    next.radiationCodes = resolvePqrstCodes('radiation', [next.radiation]);
    changed = true;
  }
  if ((!next.triggerCodes || next.triggerCodes.length === 0) && next.triggers?.length) {
    next.triggerCodes = resolvePqrstCodes('triggers', next.triggers);
    changed = true;
  }
  if ((!next.reliefFactorCodes || next.reliefFactorCodes.length === 0) && next.reliefFactors?.length) {
    next.reliefFactorCodes = resolvePqrstCodes('reliefFactors', next.reliefFactors);
    changed = true;
  }
  if ((!next.redFlagCodes || next.redFlagCodes.length === 0) && next.redFlags?.length) {
    next.redFlagCodes = resolvePqrstCodes('redFlags', next.redFlags);
    changed = true;
  }
  return { item: changed ? next : l, changed };
}

export function recoverAndNormalizeHealthPayload(raw: unknown): PayloadRecoveryResult {
  const warnings: string[] = [];
  if (!isRecord(raw)) {
    warnings.push('Empty or non-object payload recovered as empty vault.');
    return { payload: { ...EMPTY_HEALTH_DATA }, recoveredWarnings: warnings, didMigrate: true };
  }

  const obj = raw;
  const rawVersion = typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1;
  let didMigrate = rawVersion < CURRENT_SCHEMA_VERSION;

  const strictCheck = HealthDataPayloadSchema.safeParse(obj);
  if (strictCheck.success) {
    // Normalize date conventions & backfill canonical taxonomy IDs while preserving signed PainLog fields
    const normalizedConditions = strictCheck.data.conditions.map((c) => {
      const ymd = normalizeLocalYmd(c.onsetDate);
      const dated = ymd === c.onsetDate ? c : { ...c, onsetDate: ymd };
      if (ymd !== c.onsetDate) didMigrate = true;
      const enriched = enrichConditionTaxonomy(dated as Condition);
      if (enriched.changed) didMigrate = true;
      return enriched.item;
    });
    const normalizedLogs = (strictCheck.data.logs as PainLog[]).map((l) => {
      const enriched = enrichPainLogTaxonomy(l);
      if (enriched.changed) didMigrate = true;
      return enriched.item;
    });
    const normalizedDiary = strictCheck.data.diaryEntries.map((d) => {
      const ymd = normalizeLocalYmd(d.date);
      if (ymd !== d.date) didMigrate = true;
      return ymd === d.date ? (d as DiaryEntry) : ({ ...d, date: ymd } as DiaryEntry);
    });
    const normalizedDiagnostics = (strictCheck.data.diagnosticRecords || []).map((d) => {
      const ymd = normalizeLocalYmd(d.diagnosisDate);
      if (ymd !== d.diagnosisDate) didMigrate = true;
      return ymd === d.diagnosisDate ? (d as DiagnosticRecord) : ({ ...d, diagnosisDate: ymd } as DiagnosticRecord);
    });

    return {
      payload: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        conditions: normalizedConditions,
        logs: normalizedLogs,
        diaryEntries: normalizedDiary,
        diagnosticRecords: normalizedDiagnostics,
        settings: strictCheck.data.settings,
        lastUpdated: strictCheck.data.lastUpdated,
      },
      recoveredWarnings: warnings,
      didMigrate,
    };
  }

  didMigrate = true;
  warnings.push('Full-payload strict validation fell back to per-record safeParse recovery.');

  const rawConditions = Array.isArray(obj.conditions) ? obj.conditions : [];
  const conditions: Condition[] = [];
  rawConditions.forEach((item, idx) => {
    const strict = ConditionSchema.safeParse(item);
    if (strict.success) {
      const ymd = normalizeLocalYmd(strict.data.onsetDate);
      const dated = (ymd === strict.data.onsetDate ? strict.data : { ...strict.data, onsetDate: ymd }) as Condition;
      conditions.push(enrichConditionTaxonomy(dated).item);
    } else {
      const salvaged = normalizeConditionCandidate(item);
      if (salvaged) {
        conditions.push(enrichConditionTaxonomy(salvaged).item);
        warnings.push(`Normalized condition[${idx}]`);
      } else {
        warnings.push(`Skipped unparseable condition[${idx}]`);
      }
    }
  });

  const rawLogs = Array.isArray(obj.logs) ? obj.logs : [];
  const logs: PainLog[] = [];
  rawLogs.forEach((item, idx) => {
    const strict = PainLogSchema.safeParse(item);
    if (strict.success) {
      logs.push(enrichPainLogTaxonomy(strict.data as PainLog).item);
    } else {
      const salvaged = normalizePainLogCandidate(item);
      if (salvaged) {
        logs.push(enrichPainLogTaxonomy(salvaged).item);
        warnings.push(`Recovered painLog[${idx}]`);
      } else {
        warnings.push(`Skipped unparseable painLog[${idx}]`);
      }
    }
  });

  const rawDiary = Array.isArray(obj.diaryEntries) ? obj.diaryEntries : [];
  const diaryEntries: DiaryEntry[] = [];
  rawDiary.forEach((item, idx) => {
    const strict = DiaryEntrySchema.safeParse(item);
    if (strict.success) {
      const ymd = normalizeLocalYmd(strict.data.date);
      diaryEntries.push((ymd === strict.data.date ? strict.data : { ...strict.data, date: ymd }) as DiaryEntry);
    } else {
      const salvaged = normalizeDiaryCandidate(item);
      if (salvaged) {
        diaryEntries.push(salvaged);
        warnings.push(`Recovered diaryEntry[${idx}]`);
      } else {
        warnings.push(`Skipped unparseable diaryEntry[${idx}]`);
      }
    }
  });

  const rawDiagnostics = Array.isArray(obj.diagnosticRecords) ? obj.diagnosticRecords : [];
  const diagnosticRecords: DiagnosticRecord[] = [];
  rawDiagnostics.forEach((item, idx) => {
    const strict = DiagnosticRecordSchema.safeParse(item);
    if (strict.success) {
      const ymd = normalizeLocalYmd(strict.data.diagnosisDate);
      diagnosticRecords.push(
        ymd === strict.data.diagnosisDate
          ? (strict.data as DiagnosticRecord)
          : ({ ...strict.data, diagnosisDate: ymd } as DiagnosticRecord)
      );
    } else {
      const salvaged = normalizeDiagnosticCandidate(item);
      if (salvaged) {
        diagnosticRecords.push(salvaged);
        warnings.push(`Recovered diagnosticRecord[${idx}]`);
      } else {
        warnings.push(`Skipped unparseable diagnosticRecord[${idx}]`);
      }
    }
  });

  let settings: UserSettings | undefined;
  if (obj.settings && typeof obj.settings === 'object') {
    const parsedSettings = UserSettingsSchema.safeParse(obj.settings);
    settings = parsedSettings.success ? parsedSettings.data : { ...DEFAULT_SETTINGS, ...obj.settings };
  }

  return {
    payload: {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      conditions,
      logs,
      diaryEntries,
      diagnosticRecords,
      settings,
      lastUpdated: typeof obj.lastUpdated === 'string' ? obj.lastUpdated : new Date().toISOString(),
    },
    recoveredWarnings: warnings,
    didMigrate,
  };
}

/**
 * Migrate legacy data from localStorage if present
 */
export async function migrateLegacyDataIfNeeded(): Promise<HealthDataPayload | null> {
  try {
    const raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    const data = parsed?.data || parsed;
    if (isRecord(data) && Array.isArray(data.conditions) && Array.isArray(data.logs)) {
      const recovered = recoverAndNormalizeHealthPayload({
        ...data,
        settings: DEFAULT_SETTINGS,
        lastUpdated: new Date().toISOString(),
      }).payload;
      const payload: HealthDataPayload = {
        ...recovered,
        settings: DEFAULT_SETTINGS,
      };

      // Save migrated data to IndexedDB encrypted at rest, then purge plaintext localStorage copy
      await saveHealthData(payload);
      localStorage.removeItem(LEGACY_STORAGE_KEY);
      localStorage.removeItem('bs-sync-queue-v1');
      localStorage.setItem('bs-migrated-to-idb', 'true');
      return payload;
    }
  } catch (err) {
    console.warn('Legacy data migration failed or not needed:', err);
  }
  return null;
}

let cachedDeviceMasterKey: CryptoKey | null = null;

export function clearCachedDeviceMasterKey(): void {
  cachedDeviceMasterKey = null;
}

/**
 * Retrieves the persistent device master key, or generates a new 256-bit AES-GCM key
 * and saves it into the secure local device key store.
 * On native Android, fails closed if AndroidKeyStore is unavailable (never falls back to plaintext IndexedDB).
 */
export async function getOrCreateDeviceMasterKey(): Promise<CryptoKey> {
  if (cachedDeviceMasterKey) {
    return cachedDeviceMasterKey;
  }

  const db = await getDB();
  let hexKey: string | null = null;
  if (db.objectStoreNames.contains('device_key_store')) {
    try {
      hexKey = (await db.get('device_key_store', 'master_key')) || null;
    } catch {}
  }
  if (!hexKey) {
    try {
      const legacyKey = await db.get('app_state', 'device_master_key');
      hexKey = typeof legacyKey === 'string' && legacyKey ? legacyKey : null;
    } catch {}
  }
  if (!hexKey && typeof localStorage !== 'undefined') {
    hexKey = localStorage.getItem('bs-device-master-key-v1');
  }

  // Native Android: seal/retrieve device master key inside hardware-backed AndroidKeyStore (FAIL-CLOSED)
  if (isNativeAndroidSecureAuth()) {
    const res = await SecureAuth.getOrCreateDeviceMasterKeyHex({
      migrateHexKey: hexKey || undefined,
    });
    if (!res?.hexKey || !/^[0-9a-fA-F]{64}$/.test(res.hexKey)) {
      throw new Error('AndroidKeyStore 기기 키를 안전하게 초기화할 수 없습니다.');
    }
    // Purge legacy plaintext copies from WebView storage once sealed in AndroidKeyStore
    if (db.objectStoreNames.contains('device_key_store')) {
      try {
        await db.delete('device_key_store', 'master_key');
      } catch {}
    }
    try {
      await db.delete('app_state', 'device_master_key');
    } catch {}
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem('bs-device-master-key-v1');
      } catch {}
    }
    cachedDeviceMasterKey = await importKeyFromHex(res.hexKey);
    return cachedDeviceMasterKey;
  }

  if (!hexKey) {
    hexKey = generateDeviceMasterKeyHex();
  }

  if (db.objectStoreNames.contains('device_key_store')) {
    try {
      await db.put('device_key_store', hexKey, 'master_key');
    } catch {}
  }
  // Remove legacy plaintext duplicates in app_state and localStorage
  try {
    await db.delete('app_state', 'device_master_key');
  } catch {}
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem('bs-device-master-key-v1');
    } catch {}
  }

  cachedDeviceMasterKey = await importKeyFromHex(hexKey);
  return cachedDeviceMasterKey;
}

/**
 * Load Health Data from IndexedDB.
 * 100% on-device AES-GCM 256 encrypted at rest.
 * If user PIN is configured, decrypts with PIN key.
 * If no PIN is configured, transparently decrypts with persistent device master key.
 */
function parseAndRecoverJson(
  decryptedJson: string
): { payload: HealthDataPayload; didMigrate: boolean } {
  const parsed = extractHealthPayloadJson(decryptedJson);
  const { payload, recoveredWarnings, didMigrate } = recoverAndNormalizeHealthPayload(parsed);
  if (recoveredWarnings.length > 0) {
    console.warn('Health payload recovery warnings:', recoveredWarnings);
  }
  return { payload, didMigrate };
}

export async function loadHealthData(pin?: string): Promise<{ data: HealthDataPayload; isEncrypted: boolean }> {
  const db = await getDB();
  const record = await db.get('app_state', 'health_data');

  if (!record) {
    // Check for legacy migration
    const migrated = await migrateLegacyDataIfNeeded();
    if (migrated) {
      return { data: migrated, isEncrypted: true };
    }
    return { data: EMPTY_HEALTH_DATA, isEncrypted: false };
  }

  const pinMetaRaw = await db.get('app_state', 'pin_meta');
  const pinMeta = isRecord(pinMetaRaw) ? pinMetaRaw : null;
  const isPinActive = Boolean(pinMeta && pinMeta.hash && pinMeta.salt);

  // Check if the record is an EncryptedPackage
  if (isEncryptedPackage(record)) {
    const pkg = record;

    if (isPinActive) {
      if (!pin) {
        // App is locked, PIN required to access
        return { data: EMPTY_HEALTH_DATA, isEncrypted: true };
      }
      try {
        const decryptedJson =
          pin === SESSION_KEY_TOKEN
            ? await decryptWithActiveSessionKey(pkg, HEALTH_DATA_AAD)
            : await decryptWithPin(pkg, pin, HEALTH_DATA_AAD);
        const { payload, didMigrate } = parseAndRecoverJson(decryptedJson);
        if (didMigrate) {
          await saveHealthData(payload, pin).catch(() => {});
        }
        return { data: payload, isEncrypted: true };
      } catch (err) {
        // Transition support: if saved with device key before setting PIN
        if (pkg.mode === 'device') {
          try {
            const deviceKey = await getOrCreateDeviceMasterKey();
            const decryptedJson = await decryptWithDeviceKey(pkg, deviceKey, HEALTH_DATA_AAD);
            const { payload } = parseAndRecoverJson(decryptedJson);
            await saveHealthData(payload, pin);
            return { data: payload, isEncrypted: true };
          } catch {}
        }
        throw err;
      }
    }

    // No PIN configured on device -> decrypt using persistent device master key
    try {
      const deviceKey = await getOrCreateDeviceMasterKey();
      const decryptedJson = await decryptWithDeviceKey(pkg, deviceKey, HEALTH_DATA_AAD);
      const { payload, didMigrate } = parseAndRecoverJson(decryptedJson);
      if (didMigrate) {
        await saveHealthData(payload, pin).catch(() => {});
      }
      return { data: payload, isEncrypted: true };
    } catch {
      if (pin) {
        const decryptedJson = await decryptWithPin(pkg, pin, HEALTH_DATA_AAD);
        const { payload, didMigrate } = parseAndRecoverJson(decryptedJson);
        if (didMigrate) {
          await saveHealthData(payload, pin).catch(() => {});
        }
        return { data: payload, isEncrypted: true };
      }
      throw new Error('암호화된 건강 데이터를 복호화할 수 없습니다. 데이터 보호를 위해 빈 상태로 덮어쓰지 않습니다.');
    }
  }

  // Plain record migration fallback (only permitted when no PIN lock is configured)
  if (isPinActive) {
    throw new Error('PIN이 설정된 상태에서 비암호화 건강 데이터 레코드가 감지되어 로드를 차단했습니다.');
  }
  const { payload } = recoverAndNormalizeHealthPayload(record);
  await saveHealthData(payload, pin).catch(() => {});
  return { data: payload, isEncrypted: false };
}

/**
 * Save Health Data to IndexedDB.
 * 100% on-device AES-GCM 256 encryption at rest without cloud sync.
 * When PIN is provided, encrypts with PBKDF2 derived PIN key.
 * When no PIN is provided, encrypts with persistent device master key.
 * Never writes raw unencrypted plaintext health data into persistent storage.
 */
export async function saveHealthData(data: HealthDataPayload, pin?: string): Promise<void> {
  const db = await getDB();
  const toSave: HealthDataPayload = {
    ...data,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    lastUpdated: new Date().toISOString(),
  };

  const jsonStr = JSON.stringify(toSave);
  if (pin === SESSION_KEY_TOKEN) {
    const encrypted = await encryptWithActiveSessionKey(jsonStr, HEALTH_DATA_AAD);
    await db.put('app_state', { ...encrypted, mode: 'pin' }, 'health_data');
  } else if (pin) {
    const encrypted = await encryptWithPin(jsonStr, pin, undefined, HEALTH_DATA_AAD);
    await db.put('app_state', { ...encrypted, mode: 'pin' }, 'health_data');
  } else {
    const deviceKey = await getOrCreateDeviceMasterKey();
    const encrypted = await encryptWithDeviceKey(jsonStr, deviceKey, HEALTH_DATA_AAD);
    await db.put('app_state', { ...encrypted, mode: 'device' }, 'health_data');
  }
}

function isLegacyPepperEncryptedPackage(value: unknown): boolean {
  if (!isEncryptedPackage(value)) return false;
  return Boolean(value.hwBound && value.hwMode !== 'hmac');
}

export interface PinMigrationResult {
  allMigrated: boolean;
  failedKeys: string[];
}

/**
 * Migrates any PIN-encrypted records (health_data, user_settings_private, encrypted_media, totp_meta)
 * onto the active 600k + AAD (+ Android hardware HMAC) session CryptoKey so raw PINs never stay in JS state.
 * Returns verified migration completeness so legacy hardware pepper is NEVER deleted if any legacy record remains.
 */
export async function migratePinRecordsToSessionKey(rawPin: string): Promise<PinMigrationResult> {
  if (!hasActiveSessionCryptoKey()) {
    return { allMigrated: false, failedKeys: ['session_key_inactive'] };
  }
  const failedKeys: string[] = [];
  const db = await getDB();
  const record = await db.get('app_state', 'health_data');
  if (isEncryptedPackage(record)) {
    const pkg = record;
    try {
      if (pkg.aad === HEALTH_DATA_AAD) {
        await decryptWithActiveSessionKey(pkg, HEALTH_DATA_AAD);
      } else {
        throw new Error('Upgrade health_data to AAD + active session KDF');
      }
    } catch {
      try {
        const plain =
          pkg.mode === 'device'
            ? await decryptWithDeviceKey(pkg, await getOrCreateDeviceMasterKey(), HEALTH_DATA_AAD)
            : await decryptWithPin(pkg, rawPin, HEALTH_DATA_AAD);
        const reWrapped = await encryptWithActiveSessionKey(plain, HEALTH_DATA_AAD);
        await db.put('app_state', { ...reWrapped, mode: 'pin' }, 'health_data');
      } catch {
        failedKeys.push('health_data');
      }
    }
  }

  // Migrate legacy clinical presets from deviceKey user_settings into PIN-encrypted user_settings_private
  try {
    const existingPrivate = await db.get('app_state', 'user_settings_private');
    if (isEncryptedPackage(existingPrivate)) {
      try {
        if (existingPrivate.aad !== USER_SETTINGS_PRIVATE_AAD) {
          throw new Error('Upgrade private settings to AAD');
        }
        await decryptWithActiveSessionKey(existingPrivate, USER_SETTINGS_PRIVATE_AAD);
      } catch {
        const plainPriv = await decryptWithPin(existingPrivate, rawPin, USER_SETTINGS_PRIVATE_AAD);
        const reWrappedPriv = await encryptWithActiveSessionKey(plainPriv, USER_SETTINGS_PRIVATE_AAD);
        await db.put('app_state', { ...reWrappedPriv, mode: 'pin' }, 'user_settings_private');
      }
    } else {
      const loadedFull = await loadUserSettings();
      await saveUserSettings(loadedFull);
    }
  } catch {
    failedKeys.push('user_settings_private');
  }

  try {
    const { migrateMediaToSessionKey } = await import('./mediaStorage');
    const mediaRes = await migrateMediaToSessionKey(rawPin);
    if (!mediaRes.allMigrated) {
      failedKeys.push(...mediaRes.failedIds.map((id) => `encrypted_media:${id}`));
    }
  } catch {
    failedKeys.push('encrypted_media');
  }

  try {
    const { migrateTotpToSessionKey } = await import('./totp');
    const totpRes = await migrateTotpToSessionKey(rawPin);
    if (!totpRes.allMigrated) {
      failedKeys.push('totp_meta');
    }
  } catch {
    failedKeys.push('totp_meta');
  }

  // Post-migration verification scan: confirm ZERO legacy pepper-bound packages remain before allowing pepper purge
  try {
    for (const appKey of ['health_data', 'user_settings_private']) {
      const checkVal = await db.get('app_state', appKey);
      if (isLegacyPepperEncryptedPackage(checkVal) && !failedKeys.includes(appKey)) {
        failedKeys.push(`legacy_remaining:${appKey}`);
      }
    }
    const totpMeta = await db.get('app_state', 'totp_meta');
    if (isRecord(totpMeta) && isLegacyPepperEncryptedPackage(totpMeta.encryptedSecret)) {
      failedKeys.push('legacy_remaining:totp_meta');
    }
    if (db.objectStoreNames.contains('encrypted_media')) {
      const mediaKeys = await db.getAllKeys('encrypted_media');
      for (const mk of mediaKeys) {
        const mVal = await db.get('encrypted_media', mk);
        if (isLegacyPepperEncryptedPackage(mVal)) {
          failedKeys.push(`legacy_remaining:encrypted_media:${String(mk)}`);
        }
      }
    }
  } catch {
    failedKeys.push('legacy_verification_scan_error');
  }

  return { allMigrated: failedKeys.length === 0, failedKeys };
}

/**
 * Re-encrypts health data, private settings, diagnostic media, TOTP secret (and optional pin_meta)
 * atomically in a single multi-store IndexedDB readwrite transaction.
 * Computes ALL ciphertexts in memory before mutating storage so mid-rotation failures never cause split-brain.
 */
export async function reEncryptHealthData(
  newPin?: string,
  oldPin?: string,
  options?: { pinMetaToCommit?: PinMeta | null }
): Promise<void> {
  const db = await getDB();
  let nextHealthPkg: (EncryptedPackage & { mode: 'pin' | 'device' }) | null = null;
  const record = await db.get('app_state', 'health_data');
  if (record) {
    let payload: HealthDataPayload | null = null;
    if (isEncryptedPackage(record)) {
      const pkg = record;
      if (oldPin === SESSION_KEY_TOKEN) {
        try {
          const json = await decryptWithActiveSessionKey(pkg, HEALTH_DATA_AAD);
          payload = parseAndRecoverJson(json).payload;
        } catch {}
      } else if (oldPin) {
        try {
          const json = await decryptWithPin(pkg, oldPin, HEALTH_DATA_AAD);
          payload = parseAndRecoverJson(json).payload;
        } catch {}
      }
      if (!payload && hasActiveSessionCryptoKey()) {
        try {
          const json = await decryptWithActiveSessionKey(pkg, HEALTH_DATA_AAD);
          payload = parseAndRecoverJson(json).payload;
        } catch {}
      }
      if (!payload && pkg.mode === 'device') {
        try {
          const deviceKey = await getOrCreateDeviceMasterKey();
          const json = await decryptWithDeviceKey(pkg, deviceKey, HEALTH_DATA_AAD);
          payload = parseAndRecoverJson(json).payload;
        } catch {}
      }
      if (!payload) {
        throw new Error('기존 건강 데이터 복호화에 실패하여 암호 키 변경을 중단했습니다.');
      }
    } else {
      payload = recoverAndNormalizeHealthPayload(record).payload;
    }

    const toSave: HealthDataPayload = {
      ...payload,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      lastUpdated: new Date().toISOString(),
    };
    const jsonStr = JSON.stringify(toSave);
    if (newPin === SESSION_KEY_TOKEN) {
      nextHealthPkg = { ...(await encryptWithActiveSessionKey(jsonStr, HEALTH_DATA_AAD)), mode: 'pin' };
    } else if (newPin) {
      nextHealthPkg = { ...(await encryptWithPin(jsonStr, newPin, undefined, HEALTH_DATA_AAD)), mode: 'pin' };
    } else {
      const deviceKey = await getOrCreateDeviceMasterKey();
      nextHealthPkg = { ...(await encryptWithDeviceKey(jsonStr, deviceKey, HEALTH_DATA_AAD)), mode: 'device' };
    }
  }

  // Prepare private clinical settings slice (medicationPresets, symptomPresets, filterPresets, localLlm)
  let nextPrivAction:
    | { type: 'none' }
    | { type: 'delete' }
    | { type: 'put'; value: EncryptedPackage & { mode: 'pin' } } = { type: 'none' };
  const privRecord = await db.get('app_state', 'user_settings_private');
  if (isEncryptedPackage(privRecord)) {
    let privPlain: string | null = null;
    if (oldPin === SESSION_KEY_TOKEN) {
      try {
        privPlain = await decryptWithActiveSessionKey(privRecord, USER_SETTINGS_PRIVATE_AAD);
      } catch {}
    } else if (oldPin) {
      try {
        privPlain = await decryptWithPin(privRecord, oldPin, USER_SETTINGS_PRIVATE_AAD);
      } catch {}
    }
    if (!privPlain && hasActiveSessionCryptoKey()) {
      try {
        privPlain = await decryptWithActiveSessionKey(privRecord, USER_SETTINGS_PRIVATE_AAD);
      } catch {}
    }
    if (!privPlain) {
      throw new Error('민감 설정(약물·증상 프리셋) 복호화에 실패하여 키 변경을 중단했습니다.');
    }
    if (newPin === SESSION_KEY_TOKEN) {
      const nextPriv = await encryptWithActiveSessionKey(privPlain, USER_SETTINGS_PRIVATE_AAD);
      nextPrivAction = { type: 'put', value: { ...nextPriv, mode: 'pin' } };
    } else if (newPin) {
      const nextPriv = await encryptWithPin(privPlain, newPin, undefined, USER_SETTINGS_PRIVATE_AAD);
      nextPrivAction = { type: 'put', value: { ...nextPriv, mode: 'pin' } };
    } else {
      nextPrivAction = { type: 'delete' };
    }
  }

  // Prepare ALL diagnostic media & TOTP secret in memory BEFORE committing any write
  const { prepareReEncryptedMedia } = await import('./mediaStorage');
  const preparedMedia = await prepareReEncryptedMedia(newPin, oldPin);

  const { prepareReEncryptedTotpMeta } = await import('./totp');
  const preparedTotpMeta = await prepareReEncryptedTotpMeta(newPin, oldPin);

  // Atomic commit across app_state and encrypted_media
  const hasMediaStore = db.objectStoreNames.contains('encrypted_media');
  const txStores = hasMediaStore ? (['app_state', 'encrypted_media'] as const) : (['app_state'] as const);
  const tx = db.transaction([...txStores], 'readwrite');
  const appStore = tx.objectStore('app_state');
  if (nextHealthPkg) {
    await appStore.put(nextHealthPkg, 'health_data');
  }
  if (nextPrivAction.type === 'put') {
    await appStore.put(nextPrivAction.value, 'user_settings_private');
  } else if (nextPrivAction.type === 'delete') {
    await appStore.delete('user_settings_private');
  }
  if (preparedTotpMeta) {
    await appStore.put(preparedTotpMeta, 'totp_meta');
  }
  if (options && 'pinMetaToCommit' in options) {
    if (options.pinMetaToCommit) {
      await appStore.put(options.pinMetaToCommit, 'pin_meta');
    } else {
      await appStore.delete('pin_meta');
    }
  }
  if (hasMediaStore && preparedMedia.length > 0) {
    const mediaStore = tx.objectStore('encrypted_media');
    for (const item of preparedMedia) {
      await mediaStore.put(item.pkg, item.photoId);
    }
  }
  await tx.done;
}

/**
 * Security Metadata operations
 */
export interface PinMeta {
  salt: string;
  hash: string;
  failedAttempts: number;
  lockoutUntil: number; // timestamp
  consecutiveLockouts?: number;
  pinLength?: number;
  isOsCredentialOnly?: boolean;
  secretMode?: VaultSecretMode;
  kdfIterations?: number;
  hwBound?: boolean;
  hwMode?: 'pepper' | 'hmac';
  sessionSalt?: string;
}

export async function getPinMeta(): Promise<PinMeta | null> {
  const db = await getDB();
  const raw = await db.get('app_state', 'pin_meta');
  return isRecord(raw) ? (raw as unknown as PinMeta) : null;
}

export async function savePinMeta(meta: PinMeta | null): Promise<void> {
  const db = await getDB();
  if (meta === null) {
    await db.delete('app_state', 'pin_meta');
  } else {
    await db.put('app_state', meta, 'pin_meta');
  }
}

/**
 * Settings operations (AES-GCM 256 encrypted at rest with device master key)
 */
function normalizeSettingsMedicationPresets(settingsObj: UserSettings): UserSettings {
  if (!Array.isArray(settingsObj.medicationPresets)) return settingsObj;
  let changed = false;
  const normalized = settingsObj.medicationPresets.map((p) => {
    const split = normalizeMedicationNameDosage(p.name, p.dosage);
    const withNameDosage =
      split.name !== p.name || split.dosage !== p.dosage
        ? { ...p, name: split.name, dosage: split.dosage }
        : p;
    const withLinks = normalizeMedicationConditionLinks(withNameDosage);
    if (withLinks !== p) {
      changed = true;
      return withLinks;
    }
    return p;
  });
  return changed ? { ...settingsObj, medicationPresets: normalized } : settingsObj;
}

interface PrivateSettingsSlice {
  medicationPresets?: UserSettings['medicationPresets'];
  symptomPresets?: UserSettings['symptomPresets'];
  filterPresets?: UserSettings['filterPresets'];
  localLlm?: UserSettings['localLlm'];
}

export function scrubPrivateSettingsFromMemory(settingsObj: UserSettings): UserSettings {
  return {
    ...settingsObj,
    medicationPresets: [],
    symptomPresets: [],
    filterPresets: [],
    localLlm: { ...DEFAULT_SETTINGS.localLlm },
  };
}

export async function loadUserSettings(): Promise<UserSettings> {
  if (typeof indexedDB === 'undefined') {
    return DEFAULT_SETTINGS;
  }
  const db = await getDB();
  const stored = await db.get('app_state', 'user_settings');
  if (!stored) {
    return DEFAULT_SETTINGS;
  }

  let rawSettings: unknown = stored;
  if (isEncryptedPackage(stored)) {
    try {
      const deviceKey = await getOrCreateDeviceMasterKey();
      const decryptedJson = await decryptWithDeviceKey(stored, deviceKey, USER_SETTINGS_PUBLIC_AAD);
      rawSettings = sanitizeDangerousJsonKeys(JSON.parse(decryptedJson));
    } catch {
      return DEFAULT_SETTINGS;
    }
  } else {
    // Transparently encrypt legacy plaintext user_settings (which may hold localLlm.apiKey)
    const fallbackObj = isRecord(rawSettings) ? sanitizeDangerousJsonKeys(rawSettings) : {};
    try {
      const parsed = normalizeSettingsMedicationPresets(UserSettingsSchema.parse(fallbackObj));
      await saveUserSettings(parsed);
      return parsed;
    } catch {
      const merged = normalizeSettingsMedicationPresets({ ...DEFAULT_SETTINGS, ...fallbackObj });
      await saveUserSettings(merged).catch(() => {});
      return merged;
    }
  }

  const fallbackObj = isRecord(rawSettings) ? sanitizeDangerousJsonKeys(rawSettings) : {};
  let parsedBase: UserSettings;
  try {
    parsedBase = normalizeSettingsMedicationPresets(UserSettingsSchema.parse(rawSettings));
  } catch {
    parsedBase = normalizeSettingsMedicationPresets({ ...DEFAULT_SETTINGS, ...fallbackObj });
  }

  // Merge PIN-encrypted private clinical settings ONLY when the vault session is unlocked
  const pinMetaRaw = await db.get('app_state', 'pin_meta');
  const isPinActive = Boolean(isRecord(pinMetaRaw) && pinMetaRaw.hash && pinMetaRaw.salt);
  if (isPinActive) {
    if (!hasActiveSessionCryptoKey()) {
      // Never expose medication/symptom presets or LLM API keys while locked
      return scrubPrivateSettingsFromMemory(parsedBase);
    }
    const storedPrivate = await db.get('app_state', 'user_settings_private');
    if (isEncryptedPackage(storedPrivate)) {
      try {
        const privJson = await decryptWithActiveSessionKey(storedPrivate, USER_SETTINGS_PRIVATE_AAD);
        const privSlice = JSON.parse(privJson) as PrivateSettingsSlice;
        return normalizeSettingsMedicationPresets({
          ...parsedBase,
          medicationPresets: Array.isArray(privSlice.medicationPresets)
            ? privSlice.medicationPresets
            : parsedBase.medicationPresets,
          symptomPresets: Array.isArray(privSlice.symptomPresets)
            ? privSlice.symptomPresets
            : parsedBase.symptomPresets,
          filterPresets: Array.isArray(privSlice.filterPresets)
            ? privSlice.filterPresets
            : parsedBase.filterPresets,
          localLlm: isRecord(privSlice.localLlm)
            ? ({ ...DEFAULT_LLM_CONFIG, ...privSlice.localLlm } as UserSettings['localLlm'])
            : parsedBase.localLlm,
        });
      } catch {
        return parsedBase;
      }
    }
  }

  return parsedBase;
}

export interface StoragePersistenceReport {
  persisted: boolean;
  supported: boolean;
  usageBytes?: number;
  quotaBytes?: number;
  usageRatio?: number;
  isLowSpace: boolean;
}

/**
 * Requests durable IndexedDB persistence (`navigator.storage.persist`) and checks
 * remaining storage quota (`estimate()`) to defend against WebView storage eviction.
 */
export async function ensurePersistentStorage(): Promise<StoragePersistenceReport> {
  const storageApi = typeof navigator !== 'undefined' ? navigator.storage : undefined;
  if (!storageApi) {
    return { persisted: false, supported: false, isLowSpace: false };
  }
  let persisted = false;
  try {
    if (typeof storageApi.persisted === 'function') {
      persisted = await storageApi.persisted();
    }
    if (!persisted && typeof storageApi.persist === 'function') {
      persisted = await storageApi.persist();
    }
  } catch {
    // Non-fatal in sandboxed WebViews
  }

  let usageBytes: number | undefined;
  let quotaBytes: number | undefined;
  let usageRatio: number | undefined;
  let isLowSpace = false;
  try {
    if (typeof storageApi.estimate === 'function') {
      const est = await storageApi.estimate();
      usageBytes = typeof est.usage === 'number' ? est.usage : undefined;
      quotaBytes = typeof est.quota === 'number' ? est.quota : undefined;
      if (usageBytes !== undefined && quotaBytes !== undefined && quotaBytes > 0) {
        usageRatio = Number((usageBytes / quotaBytes).toFixed(4));
        const remainingBytes = quotaBytes - usageBytes;
        isLowSpace = usageRatio >= 0.85 || remainingBytes < 50 * 1024 * 1024;
      }
    }
  } catch {
    // Non-fatal
  }

  return {
    persisted,
    supported: true,
    usageBytes,
    quotaBytes,
    usageRatio,
    isLowSpace,
  };
}

export async function saveUserSettings(settings: UserSettings): Promise<void> {
  const db = await getDB();
  const deviceKey = await getOrCreateDeviceMasterKey();
  const pinMetaRaw = await db.get('app_state', 'pin_meta');
  const isPinActive = Boolean(isRecord(pinMetaRaw) && pinMetaRaw.hash && pinMetaRaw.salt);

  if (isPinActive && hasActiveSessionCryptoKey()) {
    // Store clinical presets & LLM secrets strictly under the PIN-derived session key
    const privateSlice: PrivateSettingsSlice = {
      medicationPresets: settings.medicationPresets,
      symptomPresets: settings.symptomPresets,
      filterPresets: settings.filterPresets,
      localLlm: settings.localLlm,
    };
    const encryptedPrivate = await encryptWithActiveSessionKey(
      JSON.stringify(privateSlice),
      USER_SETTINGS_PRIVATE_AAD
    );
    await db.put('app_state', { ...encryptedPrivate, mode: 'pin' }, 'user_settings_private');

    // Keep only non-sensitive UI bootstrap settings under deviceKey
    const publicBootstrap = scrubPrivateSettingsFromMemory(settings);
    const encryptedPublic = await encryptWithDeviceKey(
      JSON.stringify(publicBootstrap),
      deviceKey,
      USER_SETTINGS_PUBLIC_AAD
    );
    await db.put('app_state', { ...encryptedPublic, mode: 'device' }, 'user_settings');
    return;
  }

  // Fail-closed privacy guard (M-2): if PIN is active but session key was cleared (lock race),
  // NEVER downgrade private clinical presets or LLM API keys into the deviceKey-only store.
  if (isPinActive) {
    const publicBootstrap = scrubPrivateSettingsFromMemory(settings);
    const encryptedPublic = await encryptWithDeviceKey(
      JSON.stringify(publicBootstrap),
      deviceKey,
      USER_SETTINGS_PUBLIC_AAD
    );
    await db.put('app_state', { ...encryptedPublic, mode: 'device' }, 'user_settings');
    return;
  }

  const encrypted = await encryptWithDeviceKey(
    JSON.stringify(settings),
    deviceKey,
    USER_SETTINGS_PUBLIC_AAD
  );
  await db.put('app_state', { ...encrypted, mode: 'device' }, 'user_settings');
}

/**
 * Clear all local data
 */
export async function resetAllData(): Promise<void> {
  if (isNativeAndroidSecureAuth()) {
    try {
      await SecureAuth.clearAllHardwareSecrets();
    } catch {}
  }
  const db = await getDB();
  await db.clear('app_state');
  if (db.objectStoreNames.contains('device_key_store')) {
    try {
      await db.clear('device_key_store');
    } catch {}
  }
  if (db.objectStoreNames.contains('encrypted_media')) {
    try {
      await db.clear('encrypted_media');
    } catch {}
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.clear();
  }
  cachedDeviceMasterKey = null;
}
