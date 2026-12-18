/**
 * Web Crypto API based End-to-End Local Encryption Engine (AES-GCM 256-bit)
 * Uses OWASP-compliant PBKDF2-HMAC-SHA256 (600,000 iterations) with optional
 * AndroidKeyStore hardware pepper binding, AES-GCM AAD authentication,
 * SHA-256 canonical audit signatures, and manifest-bound encrypted backups.
 */
import { isRecord } from './errors.ts';

export const DEFAULT_PBKDF2_ITERATIONS = 600_000;
export const LEGACY_PBKDF2_ITERATIONS = 100_000;
export const LEGACY_PIN_HASH_ITERATIONS = 50_000;
const MIN_PBKDF2_ITERATIONS = 50_000;
const MAX_PBKDF2_ITERATIONS = 1_200_000;
const MAX_BACKUP_MEDIA_CHUNKS = 200;

const PBKDF2_ITERATIONS = DEFAULT_PBKDF2_ITERATIONS;
const KEY_LENGTH_BITS = 256;
const IV_LENGTH_BYTES = 12; // Standard 96-bit IV for AES-GCM
const SALT_LENGTH_BYTES = 16;

export type HardwareBindingMode = 'none' | 'pepper' | 'hmac';

export type HardwareHmacProvider = (inputHex: string) => Promise<{
  hmacHex: string;
  hardwareBacked?: boolean;
  strongBox?: boolean;
}>;

export const SESSION_KEY_TOKEN = '__NON_EXTRACTABLE_SESSION_KEY__';
let activeSessionCryptoKey: CryptoKey | null = null;
let activeSessionSaltHex: string | null = null;
let activeSessionIterations: number = DEFAULT_PBKDF2_ITERATIONS;
let activeSessionHwBound = false;
let activeSessionHwMode: HardwareBindingMode = 'none';
let activeHardwarePepperHex: string | null = null;
let activeHardwareHmacProvider: HardwareHmacProvider | null = null;

export interface KdfMetadata {
  alg: 'PBKDF2-SHA256';
  iterations: number;
}

export interface EncryptedPackage {
  v: 1;
  salt: string; // Hex
  iv: string;   // Hex
  ct: string;   // Ciphertext in Base64
  mode?: 'pin' | 'device';
  kdf?: KdfMetadata;
  aad?: string;
  hwBound?: boolean;
  hwMode?: 'pepper' | 'hmac';
}

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[a-z0-9+/=\s]+$/i;
const FORBIDDEN_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export const MAX_BACKUP_FILE_BYTES = 50 * 1024 * 1024; // 50 MiB ceiling

/**
 * Recursively strips prototype-pollution keys (`__proto__`, `constructor`, `prototype`)
 * from untrusted parsed JSON values.
 */
export function sanitizeDangerousJsonKeys<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeDangerousJsonKeys(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_OBJECT_KEYS.has(k)) continue;
      clean[k] = sanitizeDangerousJsonKeys(v);
    }
    return clean as T;
  }
  return value;
}

/**
 * Strict delimiter-aware AES-GCM AAD context matcher.
 * Prevents cross-context prefix collisions such as `user_settings` matching `user_settings_private`
 * or `diag_photo_1` matching `diag_photo_10`.
 */
export function matchesAadContext(actualAad: string, expectedAadPrefix: string): boolean {
  return (
    actualAad === expectedAadPrefix ||
    actualAad.startsWith(`${expectedAadPrefix}|`) ||
    actualAad.startsWith(`${expectedAadPrefix}:`)
  );
}

export function isSafeMediaPhotoId(id: string): boolean {
  if (typeof id !== 'string') return false;
  const trimmed = id.trim();
  if (!trimmed || trimmed.length > 160 || FORBIDDEN_OBJECT_KEYS.has(trimmed)) return false;
  return trimmed.startsWith('diag_photo_');
}

export function isSafeImageDataUrl(dataUrl: string): boolean {
  if (typeof dataUrl !== 'string' || dataUrl.length < 32 || dataUrl.length > 25 * 1024 * 1024) {
    return false;
  }
  return SAFE_IMAGE_DATA_URL_RE.test(dataUrl);
}

export function buildVaultAad(
  store: string,
  key: string,
  mode: 'pin' | 'device',
  iterations?: number,
  hwBound?: boolean
): string {
  return `bignal:v2|${store}|${key}|${mode}|${iterations ?? 0}|hw=${hwBound ? 1 : 0}`;
}

export function setActiveHardwarePepper(pepperHex: string | null): void {
  if (pepperHex && /^[0-9a-fA-F]{64}$/.test(pepperHex)) {
    activeHardwarePepperHex = pepperHex.toLowerCase();
  } else {
    activeHardwarePepperHex = null;
  }
}

export function getActiveHardwarePepper(): string | null {
  return activeHardwarePepperHex;
}

export function hasActiveHardwarePepper(): boolean {
  return activeHardwarePepperHex !== null;
}

export function setActiveHardwareHmacProvider(provider: HardwareHmacProvider | null): void {
  activeHardwareHmacProvider = provider;
}

export function hasActiveHardwareHmacProvider(): boolean {
  return activeHardwareHmacProvider !== null;
}

export function getActiveSessionHardwareMode(): HardwareBindingMode {
  return activeSessionHwMode;
}

async function resolveHardwareHmacOutputHex(
  secret: string,
  saltHex: string,
  purpose: 'pin-verify' | 'vault-kdf',
  provider?: HardwareHmacProvider | null
): Promise<string> {
  const effectiveProvider = provider ?? activeHardwareHmacProvider;
  if (!effectiveProvider) {
    throw new Error('AndroidKeyStore 하드웨어 HMAC 프로바이더가 초기화되지 않았습니다.');
  }
  const preHashHex = await computeSha256Checksum(
    `bignal-v3.1-hmac-in:${purpose}:${saltHex.toLowerCase()}:${secret}`
  );
  const res = await effectiveProvider(preHashHex);
  if (!res?.hmacHex || !/^[0-9a-fA-F]{64}$/.test(res.hmacHex)) {
    throw new Error('AndroidKeyStore 하드웨어 HMAC 응답이 유효하지 않습니다.');
  }
  return res.hmacHex.toLowerCase();
}

function resolveIterations(raw?: number, fallback: number = DEFAULT_PBKDF2_ITERATIONS): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < MIN_PBKDF2_ITERATIONS) return fallback;
  return Math.min(MAX_PBKDF2_ITERATIONS, Math.round(n));
}

function buildKdfInputBytes(secret: string, pepperHex?: string | null): Uint8Array {
  const encoder = new TextEncoder();
  if (pepperHex && /^[0-9a-fA-F]{64}$/.test(pepperHex)) {
    return encoder.encode(`bignal-v3-hw:${pepperHex.toLowerCase()}:${secret}`);
  }
  return encoder.encode(secret);
}

function zeroBytes(bytes: Uint8Array | null | undefined): void {
  if (bytes) {
    bytes.fill(0);
  }
}

// Convert BufferSource to Hex string
function bufferToHex(buffer: ArrayBufferLike): string {
  const bytes = new Uint8Array(buffer as ArrayBuffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Convert Hex string to Uint8Array
function hexToBytes(hex: string): Uint8Array {
  if (typeof hex !== 'string' || hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    throw new Error('유효하지 않은 Hex 인코딩입니다.');
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

// Base64 conversion helpers for ArrayBuffer
function bufferToBase64(buffer: ArrayBuffer): string {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Constant-time string comparison (UTF-8 byte XOR accumulation) to mitigate timing side-channels.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

/**
 * Computes a SHA-256 Checksum hash of any string data (for tamper-evident integrity verification).
 */
export async function computeSha256Checksum(data: string): Promise<string> {
  const encoded = new TextEncoder().encode(data);
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
  return bufferToHex(hashBuffer);
}

/**
 * Derives a non-extractable 256-bit AES-GCM CryptoKey from a user PIN / passphrase using PBKDF2.
 * Supports v3.0.1 hardware-delegated AndroidKeyStore HmacSHA256 (key never leaves TEE/StrongBox)
 * as well as legacy v3.0.0 hardware pepper binding for seamless migration.
 */
export async function deriveKeyFromPin(
  pin: string,
  salt: Uint8Array,
  iterations: number = PBKDF2_ITERATIONS,
  pepperHex?: string | null,
  hwMode?: HardwareBindingMode
): Promise<CryptoKey> {
  const safeIterations = resolveIterations(iterations, DEFAULT_PBKDF2_ITERATIONS);
  let inputBytes: Uint8Array;
  if (hwMode === 'hmac') {
    const saltHex = bufferToHex(salt.buffer);
    const hmacOutHex = await resolveHardwareHmacOutputHex(pin, saltHex, 'vault-kdf');
    inputBytes = new TextEncoder().encode(`bignal-v3.1-hw-hmac:${hmacOutHex}`);
  } else {
    inputBytes = buildKdfInputBytes(pin, pepperHex);
  }
  try {
    const rawKeyMaterial = await crypto.subtle.importKey(
      'raw',
      inputBytes as BufferSource,
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    return await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: salt as BufferSource,
        iterations: safeIterations,
        hash: 'SHA-256',
      },
      rawKeyMaterial,
      { name: 'AES-GCM', length: KEY_LENGTH_BITS },
      false,
      ['encrypt', 'decrypt']
    );
  } finally {
    zeroBytes(inputBytes);
  }
}

/**
 * Generates a random 16-byte salt encoded as hex.
 */
export function generateSaltHex(): string {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH_BYTES));
  return bufferToHex(salt.buffer);
}

/**
 * Derives and stores a non-extractable (extractable=false) AES-GCM 256 CryptoKey
 * in a module-private closure so plaintext PINs never stay in React state or JS strings.
 */
export async function initSessionCryptoKeyFromPin(
  pin: string,
  saltHex: string,
  iterations: number = PBKDF2_ITERATIONS,
  pepperHex?: string | null,
  hwMode?: HardwareBindingMode
): Promise<void> {
  const safeIterations = resolveIterations(iterations, DEFAULT_PBKDF2_ITERATIONS);
  const resolvedMode: HardwareBindingMode =
    hwMode !== undefined
      ? hwMode
      : pepperHex === null
      ? 'none'
      : pepperHex && /^[0-9a-fA-F]{64}$/.test(pepperHex)
      ? 'pepper'
      : activeHardwareHmacProvider
      ? 'hmac'
      : activeHardwarePepperHex
      ? 'pepper'
      : 'none';
  const effectivePepper =
    resolvedMode === 'pepper' ? (pepperHex !== undefined ? pepperHex : activeHardwarePepperHex) : null;
  const salt = hexToBytes(saltHex);
  try {
    activeSessionCryptoKey = await deriveKeyFromPin(
      pin,
      salt,
      safeIterations,
      effectivePepper,
      resolvedMode
    );
    activeSessionSaltHex = saltHex;
    activeSessionIterations = safeIterations;
    activeSessionHwMode = resolvedMode;
    activeSessionHwBound = resolvedMode !== 'none';
  } finally {
    zeroBytes(salt);
  }
}

export function clearSessionCryptoKey(): void {
  activeSessionCryptoKey = null;
  activeSessionSaltHex = null;
  activeSessionIterations = DEFAULT_PBKDF2_ITERATIONS;
  activeSessionHwBound = false;
  activeSessionHwMode = 'none';
  activeHardwarePepperHex = null;
  activeHardwareHmacProvider = null;
}

export function hasActiveSessionCryptoKey(): boolean {
  return activeSessionCryptoKey !== null && activeSessionSaltHex !== null;
}

export function isSessionHardwareBound(): boolean {
  return activeSessionHwBound;
}

export function getActiveSessionIterations(): number {
  return activeSessionIterations;
}

export async function encryptWithActiveSessionKey(
  plaintext: string,
  aadContext?: string
): Promise<EncryptedPackage> {
  if (!activeSessionCryptoKey || !activeSessionSaltHex) {
    throw new Error('세션 암호화 키가 초기화되지 않았습니다.');
  }
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH_BYTES));
  const encoded = new TextEncoder().encode(plaintext);
  const aadHwTag = activeSessionHwMode === 'hmac' ? 'hmac' : activeSessionHwBound ? 1 : 0;
  const aadString = aadContext
    ? `${aadContext}|pin|${activeSessionIterations}|hw=${aadHwTag}`
    : undefined;
  const algorithm: AesGcmParams = aadString
    ? { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aadString) }
    : { name: 'AES-GCM', iv };

  const ciphertextBuffer = await crypto.subtle.encrypt(algorithm, activeSessionCryptoKey, encoded);
  return {
    v: 1,
    salt: activeSessionSaltHex,
    iv: bufferToHex(iv.buffer),
    ct: bufferToBase64(ciphertextBuffer),
    mode: 'pin',
    kdf: {
      alg: 'PBKDF2-SHA256',
      iterations: activeSessionIterations,
    },
    ...(aadString ? { aad: aadString } : {}),
    ...(activeSessionHwBound ? { hwBound: true } : {}),
    ...(activeSessionHwMode === 'hmac' ? { hwMode: 'hmac' as const } : {}),
  };
}

export async function decryptWithActiveSessionKey(
  pkg: EncryptedPackage,
  expectedAadPrefix?: string
): Promise<string> {
  if (!activeSessionCryptoKey || !activeSessionSaltHex) {
    throw new Error('세션 암호화 키가 초기화되지 않았습니다.');
  }
  if (pkg.salt !== activeSessionSaltHex) {
    throw new Error('세션 Salt가 일치하지 않아 키 재유도가 필요합니다.');
  }
  const pkgIterations = resolveIterations(pkg.kdf?.iterations, LEGACY_PBKDF2_ITERATIONS);
  if (pkgIterations !== activeSessionIterations) {
    throw new Error('세션 KDF 반복 횟수가 일치하지 않아 키 재유도가 필요합니다.');
  }
  const pkgHwMode: HardwareBindingMode =
    pkg.hwMode === 'hmac' ? 'hmac' : pkg.hwBound ? 'pepper' : 'none';
  if (pkgHwMode !== activeSessionHwMode) {
    throw new Error('세션 하드웨어 바인딩 상태가 일치하지 않아 키 재유도가 필요합니다.');
  }
  if (expectedAadPrefix && pkg.aad && !matchesAadContext(pkg.aad, expectedAadPrefix)) {
    throw new Error('암호문 AAD 컨텍스트가 일치하지 않습니다.');
  }
  return decryptWithKey(pkg, activeSessionCryptoKey);
}

/**
 * Encrypts a plaintext string using a user PIN / passphrase.
 * Returns an EncryptedPackage containing the salt, IV, ciphertext, KDF metadata, and optional AAD.
 */
export async function encryptWithPin(
  plaintext: string,
  pin: string,
  iterations: number = PBKDF2_ITERATIONS,
  aadContext?: string,
  pepperHex?: string | null,
  hwMode?: HardwareBindingMode
): Promise<EncryptedPackage> {
  const safeIterations = resolveIterations(iterations, DEFAULT_PBKDF2_ITERATIONS);
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH_BYTES));
  const resolvedMode: HardwareBindingMode =
    hwMode !== undefined
      ? hwMode
      : pepperHex === null
      ? 'none'
      : pepperHex && /^[0-9a-fA-F]{64}$/.test(pepperHex)
      ? 'pepper'
      : activeHardwareHmacProvider
      ? 'hmac'
      : 'none';
  const isHwBound = resolvedMode !== 'none';
  const key = await deriveKeyFromPin(
    pin,
    salt,
    safeIterations,
    resolvedMode === 'pepper' ? pepperHex : null,
    resolvedMode
  );

  const encodedData = new TextEncoder().encode(plaintext);
  const algorithm: AesGcmParams = aadContext
    ? { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aadContext) }
    : { name: 'AES-GCM', iv };

  let ciphertextBuffer: ArrayBuffer;
  try {
    ciphertextBuffer = await crypto.subtle.encrypt(algorithm, key, encodedData);
  } finally {
    zeroBytes(encodedData);
  }

  return {
    v: 1,
    salt: bufferToHex(salt.buffer),
    iv: bufferToHex(iv.buffer),
    ct: bufferToBase64(ciphertextBuffer),
    mode: 'pin',
    kdf: {
      alg: 'PBKDF2-SHA256',
      iterations: safeIterations,
    },
    ...(aadContext ? { aad: aadContext } : {}),
    ...(isHwBound ? { hwBound: true } : {}),
    ...(resolvedMode === 'hmac' ? { hwMode: 'hmac' as const } : {}),
  };
}

/**
 * Decrypts an EncryptedPackage using a user PIN / passphrase.
 * Honors embedded KDF iterations metadata (falling back to 100,000 for legacy v1 packages)
 * and verifies AES-GCM AAD when present.
 */
export async function decryptWithPin(
  pkg: EncryptedPackage,
  pin: string,
  expectedAadPrefix?: string,
  pepperHex?: string | null
): Promise<string> {
  if (expectedAadPrefix && pkg.aad && !matchesAadContext(pkg.aad, expectedAadPrefix)) {
    throw new Error('암호문 AAD 컨텍스트가 일치하지 않습니다.');
  }
  if (expectedAadPrefix && !pkg.aad && expectedAadPrefix.startsWith('bignal-backup-v2:')) {
    throw new Error('백업 암호문 AAD 헤더가 누락되었습니다.');
  }

  const salt = hexToBytes(pkg.salt);
  const iv = hexToBytes(pkg.iv);
  const ciphertextBuffer = base64ToBuffer(pkg.ct);
  const iterations = resolveIterations(pkg.kdf?.iterations, LEGACY_PBKDF2_ITERATIONS);
  const pkgHwMode: HardwareBindingMode =
    pkg.hwMode === 'hmac' ? 'hmac' : pkg.hwBound ? 'pepper' : 'none';
  const effectivePepper =
    pkgHwMode === 'pepper'
      ? pepperHex !== undefined
        ? pepperHex
        : activeHardwarePepperHex
      : null;

  const key = await deriveKeyFromPin(pin, salt, iterations, effectivePepper, pkgHwMode);
  zeroBytes(salt);

  const algorithm: AesGcmParams = pkg.aad
    ? {
        name: 'AES-GCM',
        iv: iv as BufferSource,
        additionalData: new TextEncoder().encode(pkg.aad),
      }
    : {
        name: 'AES-GCM',
        iv: iv as BufferSource,
      };

  try {
    const decryptedBuffer = await crypto.subtle.decrypt(algorithm, key, ciphertextBuffer);
    return new TextDecoder().decode(decryptedBuffer);
  } catch {
    throw new Error('비밀번호/PIN이 일치하지 않거나 데이터가 손상되었습니다.');
  }
}

export interface EncryptBackupOptions {
  format?: 'v1' | 'v2';
  schemaVersion?: number;
  settings?: unknown;
  media?: Record<string, string>;
  chunkMaxBytes?: number;
}

export interface BackupInspectionResult {
  format: 'bignal-encrypted-backup-v1' | 'bignal-encrypted-backup-v2' | 'plaintext';
  isEncrypted: boolean;
  schemaVersion?: number;
  hasMediaChunks?: boolean;
  mediaChunkCount?: number;
  authenticatedManifest?: boolean;
}

function splitMediaMapIntoChunks(
  media: Record<string, string>,
  chunkMaxBytes: number = 2 * 1024 * 1024
): Array<Record<string, string>> {
  const entries = Object.entries(media).filter(
    ([id, dataUrl]) => isSafeMediaPhotoId(id) && isSafeImageDataUrl(dataUrl)
  );
  if (entries.length === 0) return [];
  const chunks: Array<Record<string, string>> = [];
  let current: Record<string, string> = {};
  let currentBytes = 0;

  for (const [id, dataUrl] of entries) {
    const entryBytes = id.length + dataUrl.length;
    if (Object.keys(current).length > 0 && currentBytes + entryBytes > chunkMaxBytes) {
      chunks.push(current);
      current = {};
      currentBytes = 0;
    }
    current[id] = dataUrl;
    currentBytes += entryBytes;
  }
  if (Object.keys(current).length > 0) {
    chunks.push(current);
  }
  return chunks;
}

export function inspectBackupEnvelope(fileContent: string): BackupInspectionResult {
  const parsed = JSON.parse(fileContent);
  if (parsed?.format === 'bignal-encrypted-backup-v2') {
    return {
      format: 'bignal-encrypted-backup-v2',
      isEncrypted: true,
      schemaVersion: typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 2,
      hasMediaChunks: Array.isArray(parsed.mediaChunks) && parsed.mediaChunks.length > 0,
      mediaChunkCount: Array.isArray(parsed.mediaChunks) ? parsed.mediaChunks.length : 0,
      authenticatedManifest: Boolean(parsed.wrappedKey && parsed.backupId),
    };
  }
  if (parsed?.format === 'bignal-encrypted-backup-v1' || (parsed?.data?.ct && parsed?.data?.salt && parsed?.data?.iv)) {
    return {
      format: 'bignal-encrypted-backup-v1',
      isEncrypted: true,
    };
  }
  return {
    format: 'plaintext',
    isEncrypted: false,
  };
}

/**
 * Encrypts entire backup payload with a custom user passphrase and embeds SHA-256 checksum.
 * v2 bundles use a single random 256-bit DEK wrapped ONCE with 600k PBKDF2-SHA256,
 * AES-GCM AAD per chunk, and an encrypted mediaManifest binding chunkCount + chunk hashes
 * to defend against silent media stripping, reordering, or cross-backup splicing.
 */
export async function encryptBackupWithPassphrase(
  dataJson: string,
  passphrase: string,
  options?: EncryptBackupOptions
): Promise<string> {
  if (options?.format === 'v2') {
    const exportedAt = new Date().toISOString();
    const backupId = crypto.randomUUID();
    const coreObj = JSON.parse(dataJson);
    const enrichedObj = {
      ...coreObj,
      schemaVersion: options.schemaVersion ?? coreObj?.schemaVersion ?? 2,
      ...(options.settings !== undefined ? { settings: options.settings } : {}),
    };
    const coreJson = JSON.stringify(enrichedObj);
    const checksum = await computeSha256Checksum(coreJson);

    // Generate a fresh random 256-bit backup DEK wrapped ONCE by the passphrase (no per-chunk PBKDF2 DoS)
    const dekHex = generateDeviceMasterKeyHex();
    const dekKey = await importKeyFromHex(dekHex);
    const wrappedKey = await encryptWithPin(
      dekHex,
      passphrase,
      DEFAULT_PBKDF2_ITERATIONS,
      `bignal-backup-v2:dek:${backupId}`,
      null
    );

    const mediaChunksRaw = options.media
      ? splitMediaMapIntoChunks(options.media, options.chunkMaxBytes)
      : [];
    const mediaChunks: EncryptedPackage[] = [];
    const chunkCipherHashes: string[] = [];

    for (let i = 0; i < mediaChunksRaw.length; i++) {
      const chunkObj = mediaChunksRaw[i];
      const chunkJson = JSON.stringify(chunkObj);
      const chunkChecksum = await computeSha256Checksum(chunkJson);
      const chunkAad = `bignal-backup-v2:chunk:${backupId}:${i}:${mediaChunksRaw.length}`;
      const encChunk = await encryptWithKey(
        JSON.stringify({ media: chunkObj, checksum: chunkChecksum }),
        dekKey,
        'pin',
        chunkAad
      );
      mediaChunks.push(encChunk);
      chunkCipherHashes.push(await computeSha256Checksum(encChunk.ct));
    }

    const dataEnvelope = JSON.stringify({
      payload: coreJson,
      checksum,
      exportedAt,
      mediaManifest: {
        backupId,
        chunkCount: mediaChunks.length,
        chunkCipherHashes,
      },
    });
    const encryptedData = await encryptWithKey(
      dataEnvelope,
      dekKey,
      'pin',
      `bignal-backup-v2:data:${backupId}`
    );

    return JSON.stringify(
      {
        format: 'bignal-encrypted-backup-v2',
        schemaVersion: options.schemaVersion ?? enrichedObj.schemaVersion ?? 2,
        backupId,
        exportedAt,
        wrappedKey,
        data: encryptedData,
        mediaChunks,
      },
      null,
      2
    );
  }

  const checksum = await computeSha256Checksum(dataJson);
  const payloadToEncrypt = JSON.stringify({
    payload: dataJson,
    checksum,
    exportedAt: new Date().toISOString(),
  });

  const encrypted = await encryptWithPin(
    payloadToEncrypt,
    passphrase,
    DEFAULT_PBKDF2_ITERATIONS,
    'bignal-backup-v1:data',
    null
  );
  return JSON.stringify(
    {
      format: 'bignal-encrypted-backup-v1',
      data: encrypted,
    },
    null,
    2
  );
}

function mergeValidatedMediaChunk(
  target: Record<string, string>,
  chunkMedia: unknown
): void {
  if (!isRecord(chunkMedia)) {
    throw new Error('미디어 청크 구조가 올바르지 않습니다.');
  }
  for (const [k, v] of Object.entries(chunkMedia)) {
    if (!isSafeMediaPhotoId(k)) {
      throw new Error('안전하지 않은 미디어 식별자가 감지되었습니다.');
    }
    if (typeof v !== 'string' || !isSafeImageDataUrl(v)) {
      throw new Error('허용되지 않은 미디어 데이터 형식이 감지되었습니다.');
    }
    target[k] = v;
  }
}

/**
 * Decrypts backup file (v1 or v2 container) with user passphrase and verifies SHA-256 + manifest integrity.
 * Reassembles chunked encrypted_media from v2 bundles sequentially to prevent mobile OOM.
 */
export async function decryptBackupWithPassphrase(
  encryptedFileContent: string,
  passphrase: string
): Promise<string> {
  if (typeof encryptedFileContent !== 'string' || encryptedFileContent.length > MAX_BACKUP_FILE_BYTES) {
    throw new Error('백업 파일 크기가 허용 한도(50MB)를 초과했습니다.');
  }
  let parsedFile: unknown;
  let pkg: EncryptedPackage;
  try {
    parsedFile = sanitizeDangerousJsonKeys(JSON.parse(encryptedFileContent));
    const maybeWrapped = isRecord(parsedFile) && parsedFile.data !== undefined ? parsedFile.data : parsedFile;
    pkg = maybeWrapped as EncryptedPackage;
  } catch {
    throw new Error('올바른 백업 파일 형식이 아닙니다.');
  }

  if (
    isRecord(parsedFile) &&
    parsedFile.format === 'bignal-encrypted-backup-v2' &&
    isRecord(parsedFile.wrappedKey) &&
    typeof parsedFile.backupId === 'string'
  ) {
    const backupId = parsedFile.backupId;
    const dekHex = await decryptWithPin(
      parsedFile.wrappedKey as unknown as EncryptedPackage,
      passphrase,
      `bignal-backup-v2:dek:${backupId}`,
      null
    );
    const dekKey = await importKeyFromHex(dekHex);
    const decryptedJson = await decryptWithKey(pkg, dekKey, `bignal-backup-v2:data:${backupId}`);
    const envelope = JSON.parse(decryptedJson);

    let corePayloadJson = decryptedJson;
    if (envelope.checksum && envelope.payload) {
      const calculatedChecksum = await computeSha256Checksum(envelope.payload);
      if (!constantTimeEqual(calculatedChecksum, envelope.checksum)) {
        throw new Error('데이터 무결성 검증 실패: 백업 파일이 변조되었거나 손상되었습니다.');
      }
      corePayloadJson = envelope.payload;
    }

    const manifest = envelope.mediaManifest;
    const rawChunks = Array.isArray(parsedFile.mediaChunks) ? parsedFile.mediaChunks : [];
    if (rawChunks.length > MAX_BACKUP_MEDIA_CHUNKS) {
      throw new Error('백업 미디어 청크 수가 허용 한도를 초과했습니다.');
    }
    if (
      !isRecord(manifest) ||
      manifest.backupId !== backupId ||
      typeof manifest.chunkCount !== 'number' ||
      !Array.isArray(manifest.chunkCipherHashes) ||
      manifest.chunkCount !== rawChunks.length ||
      manifest.chunkCipherHashes.length !== rawChunks.length
    ) {
      throw new Error('미디어 매니페스트 무결성 검증 실패: 백업 파일의 사진 청크가 누락되거나 변조되었습니다.');
    }

    if (rawChunks.length > 0) {
      const coreObj = JSON.parse(corePayloadJson);
      const mergedMedia: Record<string, string> = Object.create(null);
      for (let i = 0; i < rawChunks.length; i++) {
        const chunkPkg = rawChunks[i] as EncryptedPackage;
        if (!chunkPkg || typeof chunkPkg.ct !== 'string') {
          throw new Error('미디어 청크 형식이 손상되었습니다.');
        }
        const actualCipherHash = await computeSha256Checksum(chunkPkg.ct);
        const expectedCipherHash = String(manifest.chunkCipherHashes[i] || '');
        if (!constantTimeEqual(actualCipherHash, expectedCipherHash)) {
          throw new Error('미디어 청크 해시 불일치: 사진 청크가 변조되거나 치환되었습니다.');
        }
        const chunkAad = `bignal-backup-v2:chunk:${backupId}:${i}:${rawChunks.length}`;
        const decChunkJson = await decryptWithKey(chunkPkg, dekKey, chunkAad);
        const chunkEnvelope = JSON.parse(decChunkJson);
        if (!chunkEnvelope.checksum || !chunkEnvelope.media) {
          throw new Error('미디어 청크 무결성 메타데이터가 누락되었습니다.');
        }
        const expectedChunkHash = await computeSha256Checksum(JSON.stringify(chunkEnvelope.media));
        if (!constantTimeEqual(expectedChunkHash, chunkEnvelope.checksum)) {
          throw new Error('미디어 청크 무결성 검증 실패: 백업 파일이 손상되었습니다.');
        }
        mergeValidatedMediaChunk(mergedMedia, chunkEnvelope.media);
      }
      return JSON.stringify(
        sanitizeDangerousJsonKeys({
          ...sanitizeDangerousJsonKeys(coreObj),
          encryptedMedia: { ...mergedMedia },
        })
      );
    }

    return JSON.stringify(sanitizeDangerousJsonKeys(JSON.parse(corePayloadJson)));
  }

  // Legacy v1 or legacy v2 (pre-manifest) backward-compatible decryption
  const decryptedJson = await decryptWithPin(pkg, passphrase, undefined, null);
  const envelope = sanitizeDangerousJsonKeys(JSON.parse(decryptedJson));

  let corePayloadJson = decryptedJson;
  if (envelope.checksum && envelope.payload) {
    const calculatedChecksum = await computeSha256Checksum(envelope.payload);
    if (!constantTimeEqual(calculatedChecksum, envelope.checksum)) {
      throw new Error('데이터 무결성 검증 실패: 백업 파일이 변조되었거나 손상되었습니다.');
    }
    corePayloadJson = envelope.payload;
  }

  if (
    isRecord(parsedFile) &&
    parsedFile.format === 'bignal-encrypted-backup-v2' &&
    Array.isArray(parsedFile.mediaChunks) &&
    parsedFile.mediaChunks.length > 0
  ) {
    if (parsedFile.mediaChunks.length > MAX_BACKUP_MEDIA_CHUNKS) {
      throw new Error('백업 미디어 청크 수가 허용 한도를 초과했습니다.');
    }
    const coreObj = sanitizeDangerousJsonKeys(JSON.parse(corePayloadJson));
    const mergedMedia: Record<string, string> = Object.create(null);
    for (const chunkPkg of parsedFile.mediaChunks) {
      const decChunkJson = await decryptWithPin(chunkPkg as EncryptedPackage, passphrase, undefined, null);
      const chunkEnvelope = sanitizeDangerousJsonKeys(JSON.parse(decChunkJson));
      if (chunkEnvelope.checksum && chunkEnvelope.media) {
        const expectedChunkHash = await computeSha256Checksum(JSON.stringify(chunkEnvelope.media));
        if (!constantTimeEqual(expectedChunkHash, chunkEnvelope.checksum)) {
          throw new Error('미디어 청크 무결성 검증 실패: 백업 파일이 손상되었습니다.');
        }
        mergeValidatedMediaChunk(mergedMedia, chunkEnvelope.media);
      }
    }
    return JSON.stringify({
      ...coreObj,
      encryptedMedia: { ...mergedMedia },
    });
  }

  return JSON.stringify(sanitizeDangerousJsonKeys(JSON.parse(corePayloadJson)));
}

/**
 * Computes a secure salted PBKDF2-SHA256 hash of a PIN / passphrase / recovery code.
 * Defaults to OWASP-recommended 600,000 iterations and optional hardware pepper mixing.
 */
export async function computeSaltedPinHash(
  pin: string,
  existingSaltHex?: string,
  iterations: number = DEFAULT_PBKDF2_ITERATIONS,
  pepperHex?: string | null,
  hwMode?: HardwareBindingMode
): Promise<{ hash: string; salt: string; iterations: number }> {
  const safeIterations = resolveIterations(iterations, DEFAULT_PBKDF2_ITERATIONS);
  const salt = existingSaltHex
    ? hexToBytes(existingSaltHex)
    : crypto.getRandomValues(new Uint8Array(SALT_LENGTH_BYTES));
  const saltHex = bufferToHex(salt.buffer);
  let inputBytes: Uint8Array;
  if (hwMode === 'hmac') {
    const hmacOutHex = await resolveHardwareHmacOutputHex(pin, saltHex, 'pin-verify');
    inputBytes = new TextEncoder().encode(`bignal-v3.1-hw-hmac:${hmacOutHex}`);
  } else {
    inputBytes = buildKdfInputBytes(pin, pepperHex);
  }
  try {
    const rawKey = await crypto.subtle.importKey(
      'raw',
      inputBytes as BufferSource,
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );

    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: salt as BufferSource,
        iterations: safeIterations,
        hash: 'SHA-256',
      },
      rawKey,
      256
    );

    return {
      hash: bufferToHex(bits),
      salt: saltHex,
      iterations: safeIterations,
    };
  } finally {
    zeroBytes(inputBytes);
    zeroBytes(salt);
  }
}

/**
 * Generates a new 256-bit AES-GCM CryptoKey.
 */
export async function generateAesGcmKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: KEY_LENGTH_BITS },
    true,
    ['encrypt', 'decrypt']
  );
}

/**
 * Exports an AES-GCM CryptoKey as a 64-character hex string.
 */
export async function exportKeyToHex(key: CryptoKey): Promise<string> {
  const raw = await crypto.subtle.exportKey('raw', key);
  return bufferToHex(raw);
}

/**
 * Imports a non-extractable 256-bit AES-GCM CryptoKey from a 64-character hex string
 * and zeroes the transient key byte buffer immediately after import.
 */
export async function importKeyFromHex(hexKey: string): Promise<CryptoKey> {
  const keyBytes = hexToBytes(hexKey);
  try {
    return await crypto.subtle.importKey(
      'raw',
      keyBytes as BufferSource,
      { name: 'AES-GCM', length: KEY_LENGTH_BITS },
      false,
      ['encrypt', 'decrypt']
    );
  } finally {
    zeroBytes(keyBytes);
  }
}

/**
 * Generates a random 256-bit master key hex string.
 */
export function generateDeviceMasterKeyHex(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const hex = bufferToHex(bytes.buffer);
  zeroBytes(bytes);
  return hex;
}

/**
 * Encrypts plaintext using an AES-GCM CryptoKey directly with optional AAD authentication.
 */
export async function encryptWithKey(
  plaintext: string,
  key: CryptoKey,
  mode: 'pin' | 'device' = 'device',
  aadContext?: string
): Promise<EncryptedPackage> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH_BYTES));
  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH_BYTES));
  const encoded = new TextEncoder().encode(plaintext);
  const algorithm: AesGcmParams = aadContext
    ? { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aadContext) }
    : { name: 'AES-GCM', iv };

  let ciphertextBuffer: ArrayBuffer;
  try {
    ciphertextBuffer = await crypto.subtle.encrypt(algorithm, key, encoded);
  } finally {
    zeroBytes(encoded);
  }
  return {
    v: 1,
    salt: bufferToHex(salt.buffer),
    iv: bufferToHex(iv.buffer),
    ct: bufferToBase64(ciphertextBuffer),
    mode,
    ...(aadContext ? { aad: aadContext } : {}),
  };
}

/**
 * Decrypts an EncryptedPackage using an AES-GCM CryptoKey directly, authenticating AAD when present.
 */
export async function decryptWithKey(
  pkg: EncryptedPackage,
  key: CryptoKey,
  expectedAadPrefix?: string
): Promise<string> {
  if (expectedAadPrefix && pkg.aad && !matchesAadContext(pkg.aad, expectedAadPrefix)) {
    throw new Error('데이터 복호화 실패: 암호문 컨텍스트(AAD)가 일치하지 않습니다.');
  }
  if (expectedAadPrefix && !pkg.aad && expectedAadPrefix.startsWith('bignal-backup-v2:')) {
    throw new Error('데이터 복호화 실패: 백업 AAD가 누락되었습니다.');
  }

  const iv = hexToBytes(pkg.iv);
  const ciphertextBuffer = base64ToBuffer(pkg.ct);
  const algorithm: AesGcmParams = pkg.aad
    ? {
        name: 'AES-GCM',
        iv: iv as BufferSource,
        additionalData: new TextEncoder().encode(pkg.aad),
      }
    : { name: 'AES-GCM', iv: iv as BufferSource };

  try {
    const decryptedBuffer = await crypto.subtle.decrypt(algorithm, key, ciphertextBuffer);
    return new TextDecoder().decode(decryptedBuffer);
  } catch {
    throw new Error('데이터 복호화 실패: 키가 일치하지 않거나 데이터가 손상되었습니다.');
  }
}

/**
 * Encrypts plaintext with persistent device master key.
 */
export async function encryptWithDeviceKey(
  plaintext: string,
  deviceKey: CryptoKey,
  aadContext?: string
): Promise<EncryptedPackage> {
  return encryptWithKey(plaintext, deviceKey, 'device', aadContext);
}

/**
 * Decrypts ciphertext with persistent device master key.
 */
export async function decryptWithDeviceKey(
  pkg: EncryptedPackage,
  deviceKey: CryptoKey,
  expectedAadPrefix?: string
): Promise<string> {
  return decryptWithKey(pkg, deviceKey, expectedAadPrefix);
}

interface SignablePainRecord {
  id: string;
  conditionId: string;
  date: string;
  intensity: number;
  medication?: string;
  postMedIntensity?: number;
  notes?: string;
  radiation?: string;
  bodyPartOverride?: string;
  painTiming?: string;
  painQuality?: string[];
  triggers?: string[];
  reliefFactors?: string[];
  redFlags?: string[];
  postMedSideEffects?: string[];
  postMedEvaluatedAt?: string;
  deletedAt?: string;
  prevSignature?: string;
}

async function computeLegacyRecordSignatureV1(
  record: SignablePainRecord,
  prevSignature: string = ''
): Promise<string> {
  const baseFields = [
    record.id,
    record.conditionId,
    record.date,
    record.intensity,
    record.medication || '',
    record.postMedIntensity ?? '',
    prevSignature || record.prevSignature || '',
  ];
  const hasExtended = Boolean(
    record.notes ||
      record.radiation ||
      (record.painQuality && record.painQuality.length > 0) ||
      (record.triggers && record.triggers.length > 0) ||
      (record.reliefFactors && record.reliefFactors.length > 0) ||
      (record.redFlags && record.redFlags.length > 0)
  );
  const fields = hasExtended
    ? [
        ...baseFields,
        record.notes || '',
        record.radiation || '',
        (record.painQuality || []).join(','),
        (record.triggers || []).join(','),
        (record.reliefFactors || []).join(','),
        (record.redFlags || []).join(','),
      ]
    : baseFields;
  return computeSha256Checksum(fields.join('|'));
}

/**
 * Computes a canonical JSON SHA-256 audit signature for a pain log record (collision-free,
 * covers deletedAt, clinical PQRST fields, bodyPartOverride, and post-medication evaluation).
 * Chains with prevSignature to construct a tamper-evident audit chain.
 */
export async function computeRecordSignature(
  record: SignablePainRecord,
  prevSignature: string = ''
): Promise<string> {
  const canonical = [
    'bignal-log-sig-v2',
    record.id,
    record.conditionId,
    record.date,
    record.intensity,
    record.medication || '',
    record.postMedIntensity ?? '',
    prevSignature || record.prevSignature || '',
    record.notes || '',
    record.radiation || '',
    record.bodyPartOverride || '',
    record.painTiming || '',
    record.painQuality || [],
    record.triggers || [],
    record.reliefFactors || [],
    record.redFlags || [],
    record.postMedSideEffects || [],
    record.postMedEvaluatedAt || '',
    record.deletedAt || '',
  ];
  return computeSha256Checksum(JSON.stringify(canonical));
}

/**
 * Verifies that the record has not been altered since it was signed.
 * Supports canonical v2 signatures and read-only legacy v1 verification (when deletedAt is absent).
 */
export async function verifyRecordSignature(
  record: SignablePainRecord & { signature?: string }
): Promise<boolean> {
  if (!record.signature) {
    return false;
  }
  const expectedV2 = await computeRecordSignature(record, record.prevSignature || '');
  if (constantTimeEqual(record.signature, expectedV2)) {
    return true;
  }
  // Legacy v1 pipe-delimited fallback is allowed ONLY when deletedAt is absent (prevents silent soft-delete forgery)
  if (!record.deletedAt) {
    const expectedV1 = await computeLegacyRecordSignatureV1(record, record.prevSignature || '');
    return constantTimeEqual(record.signature, expectedV1);
  }
  return false;
}

/**
 * Returns the original genesis signature created when a record first entered the audit chain.
 * If the record was revised/reassigned/soft-deleted later, revisions[0].previous.signature
 * preserves the link that downstream records' prevSignature points to.
 */
export function getGenesisSignature(record: {
  signature?: string;
  revisions?: Array<{ previous?: { signature?: string } }>;
}): string {
  const firstRevSig = record.revisions?.[0]?.previous?.signature;
  return firstRevSig || record.signature || '';
}

export interface AuditChainVerificationResult {
  valid: boolean;
  checkedCount: number;
  brokenIds: string[];
}

export interface AuditChainSnapshot {
  conditionId?: string;
  date?: string;
  intensity?: number;
  medication?: string;
  postMedIntensity?: number;
  notes?: string;
  radiation?: string;
  bodyPartOverride?: string;
  painTiming?: string;
  painQuality?: string[];
  triggers?: string[];
  reliefFactors?: string[];
  redFlags?: string[];
  postMedSideEffects?: string[];
  postMedEvaluatedAt?: string;
  deletedAt?: string;
  signature?: string;
  prevSignature?: string;
  signedAt?: string;
}

/**
 * Verifies an entire PainLog audit chain:
 * 1) Detects unsigned records injected into a signed vault
 * 2) Verifies each signed record matches computeRecordSignature
 * 3) Verifies every revision snapshot is signed and matches computeRecordSignature
 * 4) Verifies genesis node has empty prevSignature (detects prefix truncation)
 * 5) Verifies adjacent records in chain order link via prevSignature -> genesis signature
 */
export async function verifyAuditChain(
  records: Array<
    SignablePainRecord & {
      signature?: string;
      signedAt?: string;
      chainIndex?: number;
      revisions?: Array<{
        editedAt: string;
        reason?: string;
        previous: AuditChainSnapshot;
      }>;
    }
  >
): Promise<AuditChainVerificationResult> {
  const signed = records.filter((r) => Boolean(r.signature));
  if (signed.length === 0) {
    return { valid: true, checkedCount: 0, brokenIds: [] };
  }

  const brokenIds: string[] = [];
  // Flag any unsigned records injected alongside signed records
  for (const r of records) {
    if (!r.signature) {
      brokenIds.push(r.id);
    }
  }

  const getOriginalSignedTime = (r: (typeof signed)[number]): number => {
    const genesisSignedAt = r.revisions?.[0]?.previous?.signedAt || r.signedAt;
    return genesisSignedAt ? new Date(genesisSignedAt).getTime() : 0;
  };

  const ordered = [...signed].sort((a, b) => {
    const aHasIdx = typeof a.chainIndex === 'number';
    const bHasIdx = typeof b.chainIndex === 'number';
    if (aHasIdx && bHasIdx && a.chainIndex !== b.chainIndex) {
      return (a.chainIndex as number) - (b.chainIndex as number);
    }
    const aTime = getOriginalSignedTime(a);
    const bTime = getOriginalSignedTime(b);
    if (aTime !== bTime) return aTime - bTime;
    return 0;
  });

  // Genesis node must anchor to empty prevSignature (prevents silent prefix truncation)
  const genesisPrev =
    ordered[0].revisions?.[0]?.previous?.prevSignature ?? ordered[0].prevSignature ?? '';
  if (genesisPrev !== '') {
    brokenIds.push(ordered[0].id);
  }

  for (let i = 0; i < ordered.length; i++) {
    const rec = ordered[i];
    const currentOk = await verifyRecordSignature(rec);
    if (!currentOk) {
      if (!brokenIds.includes(rec.id)) brokenIds.push(rec.id);
      continue;
    }

    if (rec.revisions && rec.revisions.length > 0) {
      let revOk = true;
      for (const rev of rec.revisions) {
        if (!rev.previous?.signature) {
          revOk = false;
          break;
        }
        const prevSnapOk = await verifyRecordSignature({
          id: rec.id,
          conditionId: String(rev.previous.conditionId || rec.conditionId),
          date: String(rev.previous.date || rec.date),
          intensity: Number(rev.previous.intensity ?? rec.intensity),
          medication: rev.previous.medication,
          postMedIntensity: rev.previous.postMedIntensity,
          notes: rev.previous.notes,
          radiation: rev.previous.radiation,
          bodyPartOverride: rev.previous.bodyPartOverride,
          painTiming: rev.previous.painTiming,
          painQuality: rev.previous.painQuality,
          triggers: rev.previous.triggers,
          reliefFactors: rev.previous.reliefFactors,
          redFlags: rev.previous.redFlags,
          postMedSideEffects: rev.previous.postMedSideEffects,
          postMedEvaluatedAt: rev.previous.postMedEvaluatedAt,
          deletedAt: rev.previous.deletedAt,
          signature: rev.previous.signature,
          prevSignature: rev.previous.prevSignature,
        });
        if (!prevSnapOk) {
          revOk = false;
          break;
        }
      }
      if (!revOk) {
        if (!brokenIds.includes(rec.id)) brokenIds.push(rec.id);
        continue;
      }
    }

    if (i > 0) {
      const prevRec = ordered[i - 1];
      const expectedPrevSig = getGenesisSignature(prevRec);
      if ((rec.prevSignature || '') !== expectedPrevSig) {
        if (!brokenIds.includes(rec.id)) brokenIds.push(rec.id);
      }
    }
  }

  return {
    valid: brokenIds.length === 0,
    checkedCount: ordered.length,
    brokenIds,
  };
}

interface SignableDiagnosticRecord {
  id: string;
  conditionId?: string;
  diagnosisDate: string;
  diagnosisName: string;
  hospitalName?: string;
  department?: string;
  amountKrw?: number;
  notes?: string;
  photoIds?: string[];
  claimStatus?: string;
  deletedAt?: string;
  prevSignature?: string;
}

async function computeLegacyDiagnosticSignatureV1(
  record: SignableDiagnosticRecord,
  prevSignature: string = ''
): Promise<string> {
  const fields = [
    record.id,
    record.conditionId || '',
    record.diagnosisDate,
    record.diagnosisName,
    record.hospitalName || '',
    record.department || '',
    record.amountKrw ?? '',
    record.notes || '',
    (record.photoIds || []).join(','),
    record.claimStatus || 'pending',
    record.deletedAt || '',
    prevSignature || record.prevSignature || '',
  ];
  return computeSha256Checksum(fields.join('|'));
}

/**
 * Computes a collision-free canonical JSON SHA-256 integrity signature for a DiagnosticRecord.
 */
export async function computeDiagnosticSignature(
  record: SignableDiagnosticRecord,
  prevSignature: string = ''
): Promise<string> {
  const canonical = [
    'bignal-diag-sig-v2',
    record.id,
    record.conditionId || '',
    record.diagnosisDate,
    record.diagnosisName,
    record.hospitalName || '',
    record.department || '',
    record.amountKrw ?? '',
    record.notes || '',
    record.photoIds || [],
    record.claimStatus || 'pending',
    record.deletedAt || '',
    prevSignature || record.prevSignature || '',
  ];
  return computeSha256Checksum(JSON.stringify(canonical));
}

export async function verifyDiagnosticSignature(
  record: SignableDiagnosticRecord & { signature?: string }
): Promise<boolean> {
  if (!record.signature) return false;
  const expectedV2 = await computeDiagnosticSignature(record, record.prevSignature || '');
  if (constantTimeEqual(record.signature, expectedV2)) {
    return true;
  }
  const expectedV1 = await computeLegacyDiagnosticSignatureV1(record, record.prevSignature || '');
  return constantTimeEqual(record.signature, expectedV1);
}

// Aliases for compatibility
export const canonicalSignPainRecord = computeRecordSignature;
export const signRecord = computeRecordSignature;
export const signPainLogRecord = computeRecordSignature;
export const verifyRecordIntegrity = verifyRecordSignature;
export const verifyPainLogIntegrity = verifyRecordSignature;
