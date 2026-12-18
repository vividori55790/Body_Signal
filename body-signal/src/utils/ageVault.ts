/**
 * Standard External-Auditable Vault Encryption Adapter (`age-encryption.org/v1`).
 *
 * Design principle (Standard Delegation / TCB Minimization):
 * - ZERO custom KDF, ZERO custom chunking, ZERO custom AEAD framing.
 * - Delegates 100% of encryption/decryption to the official `age-encryption` v1 spec
 *   (`scrypt` passphrase KDF + `HKDF-SHA256` + `ChaCha20-Poly1305` 64 KiB STREAM).
 * - Any exported `body-signal-vault-YYYY-MM-DD.json.age` file can be decrypted and
 *   inspected completely OUTSIDE this app using the independent Go/Rust `age` CLI:
 *     `age -d body-signal-vault-YYYY-MM-DD.json.age > vault.json`
 */
import { armor, Decrypter, Encrypter } from 'age-encryption';

const AGE_BINARY_HEADER = 'age-encryption.org/v1\n';
const AGE_ARMOR_HEADER = '-----BEGIN AGE ENCRYPTED FILE-----';
const SAFE_IMAGE_DATA_URI_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Default scrypt log2(N)=18 (N=262,144) — matches official `age` CLI default. */
export const DEFAULT_AGE_SCRYPT_WORK_FACTOR = 18;
export const MAX_AGE_SCRYPT_WORK_FACTOR = 18;
export const MAX_AGE_BACKUP_BYTES = 50 * 1024 * 1024; // 50 MiB
const MAX_AGE_MEDIA_COUNT = 200;
const MAX_AGE_MEDIA_TOTAL_BYTES = 50 * 1024 * 1024;

/**
 * Inspects the ASCII `age-encryption.org/v1` header prior to decryption and rejects
 * excessive scrypt work factors (`logN > MAX_AGE_SCRYPT_WORK_FACTOR`) that could
 * trigger multi-hundred-MB / 1 GiB OOM crashes in mobile WebViews.
 */
export function assertSafeAgeScryptWorkFactor(
  binary: Uint8Array,
  maxWorkFactor: number = MAX_AGE_SCRYPT_WORK_FACTOR
): void {
  const headerSlice = binary.subarray(0, Math.min(binary.byteLength, 8192));
  const headerText = new TextDecoder('utf-8', { fatal: false }).decode(headerSlice);
  const lines = headerText.split('\n');
  for (const line of lines) {
    if (line.startsWith('---')) break;
    if (line.startsWith('-> scrypt ')) {
      const parts = line.trim().split(/\s+/);
      const logN = Number(parts[3]);
      if (!Number.isInteger(logN) || logN < 1 || logN > maxWorkFactor) {
        throw new Error(
          `지원하지 않는 scrypt 작업 계수(logN=${parts[3] ?? 'unknown'})입니다. 모바일 메모리 보호를 위해 최대 ${maxWorkFactor}까지만 허용됩니다.`
        );
      }
    }
  }
}

export interface AgeEncryptOptions {
  armored?: boolean;
  /** scrypt work factor log2(N). Defaults to 18 (matches official `age` CLI). */
  workFactor?: number;
}

export function isAgeBinaryHeader(bytes: Uint8Array): boolean {
  if (bytes.byteLength < AGE_BINARY_HEADER.length) return false;
  for (let i = 0; i < AGE_BINARY_HEADER.length; i += 1) {
    if (bytes[i] !== AGE_BINARY_HEADER.charCodeAt(i)) return false;
  }
  return true;
}

export function isAgeArmoredText(text: string): boolean {
  return text.trimStart().startsWith(AGE_ARMOR_HEADER);
}

export function isAgeEncryptedBytes(bytes: Uint8Array): boolean {
  if (isAgeBinaryHeader(bytes)) return true;
  // Check leading 64 bytes for ASCII armor header without decoding huge files
  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 64));
  return isAgeArmoredText(head);
}

function sanitizeJsonObject<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeJsonObject(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(k)) continue;
      clean[k] = sanitizeJsonObject(v);
    }
    return clean as T;
  }
  return value;
}

function validateAndSanitizeMediaMap(rawMedia: unknown): Record<string, string> {
  if (!rawMedia || typeof rawMedia !== 'object' || Array.isArray(rawMedia)) return {};
  const entries = Object.entries(rawMedia as Record<string, unknown>);
  if (entries.length > MAX_AGE_MEDIA_COUNT) {
    throw new Error(`첨부 미디어 수가 허용 한도(${MAX_AGE_MEDIA_COUNT}개)를 초과했습니다.`);
  }
  const clean: Record<string, string> = {};
  let totalBytes = 0;
  for (const [id, dataUri] of entries) {
    if (DANGEROUS_KEYS.has(id) || typeof id !== 'string' || !id.trim()) continue;
    if (typeof dataUri !== 'string' || !SAFE_IMAGE_DATA_URI_RE.test(dataUri)) {
      throw new Error(`허용되지 않은 첨부 미디어 형식이 감지되었습니다 (${id}).`);
    }
    totalBytes += dataUri.length;
    if (totalBytes > MAX_AGE_MEDIA_TOTAL_BYTES) {
      throw new Error('첨부 미디어 총 용량이 허용 한도(50MB)를 초과했습니다.');
    }
    clean[id] = dataUri;
  }
  return clean;
}

/**
 * Packages the health payload, settings, and attachments into a single clean,
 * human-readable standard JSON document prior to `age` v1 encryption.
 * Decrypting via external `age -d` yields this exact readable JSON directly.
 */
export function buildPlaintextVaultJson(
  payloadJson: string,
  options?: {
    schemaVersion?: number;
    settings?: unknown;
    media?: Record<string, string>;
  }
): string {
  const parsed = sanitizeJsonObject(JSON.parse(payloadJson) as Record<string, unknown>);
  const safeMedia = validateAndSanitizeMediaMap(options?.media);
  const bundle: Record<string, unknown> = {
    ...parsed,
    vaultStandard: 'age-encryption.org/v1',
    exportedAt: new Date().toISOString(),
    ...(options?.schemaVersion !== undefined ? { schemaVersion: options.schemaVersion } : {}),
    ...(options?.settings !== undefined ? { settings: sanitizeJsonObject(options.settings) } : {}),
    ...(Object.keys(safeMedia).length > 0 ? { encryptedMedia: safeMedia } : {}),
  };
  return JSON.stringify(bundle, null, 2);
}

/**
 * Encrypts a plaintext JSON string directly using the official `age-encryption.org/v1`
 * passphrase (`scrypt` + `ChaCha20-Poly1305` STREAM) standard.
 */
export async function encryptVaultToAge(
  plaintextJson: string,
  passphrase: string,
  options: AgeEncryptOptions = {}
): Promise<Uint8Array> {
  if (!passphrase || passphrase.length < 10) {
    throw new Error('백업 암호는 최소 10자 이상이어야 합니다.');
  }
  const encrypter = new Encrypter();
  const workFactor = Math.max(
    10,
    Math.min(MAX_AGE_SCRYPT_WORK_FACTOR, Math.round(options.workFactor ?? DEFAULT_AGE_SCRYPT_WORK_FACTOR))
  );
  encrypter.setScryptWorkFactor(workFactor);
  encrypter.setPassphrase(passphrase);

  const binary = await encrypter.encrypt(plaintextJson);
  if (options.armored) {
    const armoredText = armor.encode(binary);
    return new TextEncoder().encode(armoredText);
  }
  return binary;
}

/**
 * Decrypts a standard `age-encryption.org/v1` binary or ASCII-armored file,
 * then enforces glue-boundary hygiene (prototype pollution & media URI validation).
 */
export async function decryptVaultFromAge(
  rawInput: Uint8Array | string,
  passphrase: string
): Promise<string> {
  if (!passphrase) {
    throw new Error('백업 암호를 입력하세요.');
  }
  const rawByteLen = typeof rawInput === 'string' ? rawInput.length : rawInput.byteLength;
  if (rawByteLen > MAX_AGE_BACKUP_BYTES) {
    throw new Error('백업 파일 크기가 허용 한도(50MB)를 초과했습니다.');
  }

  let binary: Uint8Array;
  if (typeof rawInput === 'string') {
    if (isAgeArmoredText(rawInput)) {
      binary = armor.decode(rawInput);
    } else {
      binary = new TextEncoder().encode(rawInput);
    }
  } else if (isAgeBinaryHeader(rawInput)) {
    binary = rawInput;
  } else {
    const decodedText = new TextDecoder('utf-8', { fatal: false }).decode(rawInput);
    if (!isAgeArmoredText(decodedText)) {
      throw new Error('올바른 표준 age 암호화 파일(age-encryption.org/v1)이 아닙니다.');
    }
    binary = armor.decode(decodedText);
  }

  assertSafeAgeScryptWorkFactor(binary);

  const decrypter = new Decrypter();
  decrypter.addPassphrase(passphrase);

  let plaintext: string;
  try {
    plaintext = await decrypter.decrypt(binary, 'text');
  } catch {
    throw new Error('백업 암호가 일치하지 않거나 표준 age 파일이 변조되었습니다.');
  }

  // Glue-boundary validation: strip prototype-pollution keys and validate embedded media URIs
  const parsed = sanitizeJsonObject(JSON.parse(plaintext) as Record<string, unknown>);
  if (parsed.encryptedMedia !== undefined) {
    parsed.encryptedMedia = validateAndSanitizeMediaMap(parsed.encryptedMedia);
  }
  return JSON.stringify(parsed);
}
