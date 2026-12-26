/**
 * Encrypted Media Storage Engine
 * Strips EXIF metadata via canvas re-encoding and encrypts medical photos
 * individually with AES-GCM 256 + per-photo AAD binding (PIN key or hardware device key).
 */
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
  isSafeImageDataUrl,
  isSafeMediaPhotoId,
} from './crypto';
import { getDB, getOrCreateDeviceMasterKey } from './storage';
import { DiagnosticRecord } from '../types/health';

export interface OrphanMediaCleanupResult {
  scannedCount: number;
  deletedIds: string[];
  retainedCount: number;
}

function buildPhotoAad(photoId: string): string {
  return `bignal:v2|encrypted_media|${photoId}`;
}

export function findOrphanMediaIds(
  storedKeys: string[],
  diagnosticRecords: DiagnosticRecord[]
): string[] {
  const referenced = new Set<string>();
  for (const rec of diagnosticRecords) {
    if (rec.deletedAt) continue;
    for (const pid of rec.photoIds || []) {
      referenced.add(pid);
    }
  }
  return storedKeys.filter((k) => k.startsWith('diag_photo_') && !referenced.has(k));
}

export async function garbageCollectOrphanMedia(
  diagnosticRecords: DiagnosticRecord[]
): Promise<OrphanMediaCleanupResult> {
  if (typeof indexedDB === 'undefined') {
    return { scannedCount: 0, deletedIds: [], retainedCount: 0 };
  }
  const db = await getDB();
  if (!db.objectStoreNames.contains('encrypted_media')) {
    return { scannedCount: 0, deletedIds: [], retainedCount: 0 };
  }
  const storedKeys = (await db.getAllKeys('encrypted_media')).map(String);
  const orphanIds = findOrphanMediaIds(storedKeys, diagnosticRecords);
  for (const id of orphanIds) {
    await db.delete('encrypted_media', id);
  }
  return {
    scannedCount: storedKeys.length,
    deletedIds: orphanIds,
    retainedCount: storedKeys.length - orphanIds.length,
  };
}

export async function exportDecryptedMediaMap(
  diagnosticRecords: DiagnosticRecord[],
  pin?: string,
  maxTotalBytes = 40 * 1024 * 1024
): Promise<{ media: Record<string, string>; skippedCount: number }> {
  if (typeof indexedDB === 'undefined') {
    return { media: {}, skippedCount: 0 };
  }
  const media: Record<string, string> = {};
  let skippedCount = 0;
  let runningBytes = 0;
  const activePhotoIds = Array.from(
    new Set(
      diagnosticRecords
        .filter((d) => !d.deletedAt)
        .flatMap((d) => d.photoIds || [])
    )
  );
  for (const pid of activePhotoIds) {
    try {
      const dataUrl = await loadEncryptedPhoto(pid, pin);
      if (!dataUrl) {
        skippedCount += 1;
        continue;
      }
      if (runningBytes + dataUrl.length > maxTotalBytes) {
        skippedCount += 1;
        continue;
      }
      media[pid] = dataUrl;
      runningBytes += dataUrl.length;
    } catch {
      skippedCount += 1;
    }
  }
  return { media, skippedCount };
}

export async function importDecryptedMediaMap(
  mediaMap: Record<string, string>,
  pin?: string
): Promise<string[]> {
  if (typeof indexedDB === 'undefined') return [];
  const restoredIds: string[] = [];
  for (const [pid, dataUrl] of Object.entries(mediaMap)) {
    if (isSafeMediaPhotoId(pid) && isSafeImageDataUrl(dataUrl)) {
      await saveEncryptedPhoto(pid, dataUrl, pin);
      restoredIds.push(pid);
    }
  }
  return restoredIds;
}

const MAX_IMAGE_FILE_BYTES = 20 * 1024 * 1024; // 20 MiB
const MAX_IMAGE_DECODED_PIXELS = 40_000_000; // 40 MP decompression-bomb guard
const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

/**
 * Resize/compress image and strip EXIF GPS/device metadata by drawing onto a canvas.
 * Enforces file size, raster MIME allowlist (rejects SVG), and decoded pixel-count bounds.
 */
export function compressAndStripExif(
  file: File,
  maxDim = 1600,
  quality = 0.82,
  locale: string = 'ko'
): Promise<string> {
  const isEn = locale === 'en';
  return new Promise((resolve, reject) => {
    if (!file || typeof file.size !== 'number' || file.size <= 0) {
      reject(new Error(isEn ? 'Not a valid image file.' : '유효한 이미지 파일이 아닙니다.'));
      return;
    }
    if (file.size > MAX_IMAGE_FILE_BYTES) {
      reject(
        new Error(
          isEn
            ? 'Image file size exceeds the 20 MB limit.'
            : '이미지 크기가 허용 한도(20MB)를 초과했습니다.'
        )
      );
      return;
    }
    const mime = (file.type || '').toLowerCase();
    if (mime && !ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
      reject(
        new Error(
          isEn
            ? 'Unsupported image format. Only JPEG, PNG, and WebP are supported.'
            : '허용되지 않은 이미지 형식입니다. JPEG, PNG, WebP만 지원합니다.'
        )
      );
      return;
    }
    const lowerName = (file.name || '').toLowerCase();
    if (lowerName.endsWith('.svg') || lowerName.endsWith('.svgz')) {
      reject(
        new Error(
          isEn
            ? 'SVG images cannot be attached for security reasons.'
            : 'SVG 이미지는 보안상 첨부할 수 없습니다.'
        )
      );
      return;
    }

    const useObjectUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
    const cleanupUrl = (url: string | null) => {
      if (url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(url);
        } catch {}
      }
    };

    const decodeImageFromSrc = (src: string, objectUrl: string | null) => {
      const img = new Image();
      img.onerror = () => {
        cleanupUrl(objectUrl);
        reject(new Error(isEn ? 'Not a valid image format.' : '유효한 이미지 형식이 아닙니다.'));
      };
      img.onload = () => {
        try {
          const naturalW = img.naturalWidth || img.width;
          const naturalH = img.naturalHeight || img.height;
          if (!naturalW || !naturalH || naturalW * naturalH > MAX_IMAGE_DECODED_PIXELS) {
            cleanupUrl(objectUrl);
            reject(
              new Error(
                isEn
                  ? 'Image resolution exceeds the 40 MP limit.'
                  : '이미지 해상도가 허용 한도(40MP)를 초과했습니다.'
              )
            );
            return;
          }
          let width = naturalW;
          let height = naturalH;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            cleanupUrl(objectUrl);
            reject(
              new Error(
                isEn
                  ? 'Unable to create image canvas context.'
                  : '이미지 캔버스 컨텍스트를 생성할 수 없습니다.'
              )
            );
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const out = canvas.toDataURL('image/jpeg', quality);
          cleanupUrl(objectUrl);
          resolve(out);
        } catch (err) {
          cleanupUrl(objectUrl);
          reject(err);
        }
      };
      img.src = src;
    };

    if (useObjectUrl) {
      const objectUrl = URL.createObjectURL(file);
      decodeImageFromSrc(objectUrl, objectUrl);
      return;
    }

    const reader = new FileReader();
    reader.onerror = () =>
      reject(new Error(isEn ? 'Unable to read image file.' : '이미지 파일을 읽을 수 없습니다.'));
    reader.onload = () => decodeImageFromSrc(String(reader.result), null);
    reader.readAsDataURL(file);
  });
}

export async function saveEncryptedPhoto(
  photoId: string,
  dataUrl: string,
  pin?: string
): Promise<void> {
  if (!isSafeMediaPhotoId(photoId)) {
    throw new Error('유효하지 않은 사진 식별자입니다.');
  }
  if (!isSafeImageDataUrl(dataUrl)) {
    throw new Error('허용되지 않은 이미지 형식입니다. JPEG/PNG/WebP만 저장할 수 있습니다.');
  }
  const db = await getDB();
  const aad = buildPhotoAad(photoId);
  if (pin === SESSION_KEY_TOKEN) {
    const pkg = await encryptWithActiveSessionKey(dataUrl, aad);
    await db.put('encrypted_media', { ...pkg, mode: 'pin' }, photoId);
  } else if (pin) {
    const pkg = await encryptWithPin(dataUrl, pin, undefined, aad);
    await db.put('encrypted_media', { ...pkg, mode: 'pin' }, photoId);
  } else {
    const deviceKey = await getOrCreateDeviceMasterKey();
    const pkg = await encryptWithDeviceKey(dataUrl, deviceKey, aad);
    await db.put('encrypted_media', { ...pkg, mode: 'device' }, photoId);
  }
}

export async function encryptDraftPhotos(
  photos: string[],
  pin?: string,
  encryptFn: typeof saveEncryptedPhoto = saveEncryptedPhoto
): Promise<string[]> {
  const photoIds: string[] = [];
  for (const dataUrl of photos) {
    const pid = `diag_photo_${crypto.randomUUID()}`;
    await encryptFn(pid, dataUrl, pin);
    photoIds.push(pid);
  }
  return photoIds;
}

export async function loadEncryptedPhoto(
  photoId: string,
  pin?: string
): Promise<string | null> {
  const db = await getDB();
  if (!db.objectStoreNames.contains('encrypted_media')) return null;

  const pkg = (await db.get('encrypted_media', photoId)) as EncryptedPackage | undefined;
  if (!pkg || pkg.v !== 1 || !pkg.ct) return null;

  const aad = buildPhotoAad(photoId);

  if (pin === SESSION_KEY_TOKEN) {
    try {
      return await decryptWithActiveSessionKey(pkg, aad);
    } catch {
      if (pkg.mode === 'device') {
        const deviceKey = await getOrCreateDeviceMasterKey();
        return await decryptWithDeviceKey(pkg, deviceKey, aad);
      }
      throw new Error('사진 복호화에 실패했습니다.');
    }
  }

  if (pin) {
    try {
      return await decryptWithPin(pkg, pin, aad);
    } catch {
      if (pkg.mode === 'device') {
        const deviceKey = await getOrCreateDeviceMasterKey();
        return await decryptWithDeviceKey(pkg, deviceKey, aad);
      }
      throw new Error('사진 복호화에 실패했습니다.');
    }
  }

  const deviceKey = await getOrCreateDeviceMasterKey();
  return await decryptWithDeviceKey(pkg, deviceKey, aad);
}

export async function deleteEncryptedPhoto(photoId: string): Promise<void> {
  const db = await getDB();
  if (!db.objectStoreNames.contains('encrypted_media')) return;
  await db.delete('encrypted_media', photoId);
}

export async function migrateMediaToSessionKey(
  rawPin: string
): Promise<{ allMigrated: boolean; failedIds: string[] }> {
  if (!hasActiveSessionCryptoKey()) return { allMigrated: false, failedIds: ['session_key_inactive'] };
  const db = await getDB();
  if (!db.objectStoreNames.contains('encrypted_media')) return { allMigrated: true, failedIds: [] };

  const failedIds: string[] = [];
  const keys = await db.getAllKeys('encrypted_media');
  for (const key of keys) {
    const photoId = String(key);
    const pkg = (await db.get('encrypted_media', photoId)) as EncryptedPackage | undefined;
    if (!pkg || pkg.v !== 1 || !pkg.ct) continue;
    const aad = buildPhotoAad(photoId);
    try {
      if (pkg.aad === aad) {
        await decryptWithActiveSessionKey(pkg, aad);
        continue;
      }
      throw new Error('Upgrade photo package to AAD + active session KDF');
    } catch {
      try {
        const plain =
          pkg.mode === 'device'
            ? await decryptWithDeviceKey(pkg, await getOrCreateDeviceMasterKey(), aad)
            : await decryptWithPin(pkg, rawPin, aad);
        const reWrapped = await encryptWithActiveSessionKey(plain, aad);
        await db.put('encrypted_media', { ...reWrapped, mode: 'pin' }, photoId);
      } catch {
        failedIds.push(photoId);
      }
    }
  }
  return { allMigrated: failedIds.length === 0, failedIds };
}

export async function prepareReEncryptedMedia(
  newPin?: string,
  oldPin?: string
): Promise<Array<{ photoId: string; pkg: EncryptedPackage }>> {
  const db = await getDB();
  if (!db.objectStoreNames.contains('encrypted_media')) return [];

  const prepared: Array<{ photoId: string; pkg: EncryptedPackage }> = [];
  const keys = await db.getAllKeys('encrypted_media');
  for (const key of keys) {
    const photoId = String(key);
    const pkg = (await db.get('encrypted_media', photoId)) as EncryptedPackage | undefined;
    if (!pkg || pkg.v !== 1 || !pkg.ct) continue;
    const aad = buildPhotoAad(photoId);

    let plain: string | null = null;
    if (oldPin === SESSION_KEY_TOKEN) {
      try {
        plain = await decryptWithActiveSessionKey(pkg, aad);
      } catch {}
    } else if (oldPin) {
      try {
        plain = await decryptWithPin(pkg, oldPin, aad);
      } catch {}
    }
    if (!plain && hasActiveSessionCryptoKey()) {
      try {
        plain = await decryptWithActiveSessionKey(pkg, aad);
      } catch {}
    }
    if (!plain && pkg.mode === 'device') {
      try {
        const deviceKey = await getOrCreateDeviceMasterKey();
        plain = await decryptWithDeviceKey(pkg, deviceKey, aad);
      } catch {}
    }

    if (!plain) {
      throw new Error(`진단서 사진(${photoId}) 재암호화에 실패하여 키 변경을 중단했습니다.`);
    }

    let nextPkg: EncryptedPackage;
    if (newPin === SESSION_KEY_TOKEN) {
      nextPkg = { ...(await encryptWithActiveSessionKey(plain, aad)), mode: 'pin' };
    } else if (newPin) {
      nextPkg = { ...(await encryptWithPin(plain, newPin, undefined, aad)), mode: 'pin' };
    } else {
      const deviceKey = await getOrCreateDeviceMasterKey();
      nextPkg = { ...(await encryptWithDeviceKey(plain, deviceKey, aad)), mode: 'device' };
    }
    prepared.push({ photoId, pkg: nextPkg });
  }
  return prepared;
}

export async function reEncryptAllMedia(newPin?: string, oldPin?: string): Promise<void> {
  const prepared = await prepareReEncryptedMedia(newPin, oldPin);
  if (prepared.length === 0) return;
  const db = await getDB();
  const tx = db.transaction('encrypted_media', 'readwrite');
  for (const item of prepared) {
    await tx.store.put(item.pkg, item.photoId);
  }
  await tx.done;
}
