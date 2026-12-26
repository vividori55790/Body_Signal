/**
 * Cross-platform file export helper.
 * - On Android native (Capacitor WebView): delegates to SecureAuth.saveDocument()
 *   which opens Android's Storage Access Framework (ACTION_CREATE_DOCUMENT) and
 *   reports success ONLY after the bytes are flushed to the chosen URI.
 * - On Web PWA: triggers a standard Blob anchor download.
 */
import SecureAuth, { isNativeAndroidSecureAuth } from './secureAuthBridge';

export interface SaveExportedFileOptions {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  beginGrace?: (durationMs?: number) => void;
  endGrace?: () => void;
}

export interface SaveExportedFileResult {
  saved: boolean;
  cancelled: boolean;
  bytesWritten: number;
  method: 'android_saf' | 'web_download';
  uri?: string;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.length));
    let chunkStr = '';
    for (let j = 0; j < slice.length; j += 1) {
      chunkStr += String.fromCharCode(slice[j]);
    }
    parts.push(chunkStr);
  }
  return btoa(parts.join(''));
}

export async function saveExportedFile(
  options: SaveExportedFileOptions
): Promise<SaveExportedFileResult> {
  const { fileName, mimeType, bytes, beginGrace, endGrace } = options;

  if (isNativeAndroidSecureAuth()) {
    const dataBase64 = bytesToBase64(bytes);
    beginGrace?.(90_000);
    try {
      const res = await SecureAuth.saveDocument({
        fileName,
        mimeType,
        dataBase64,
      });
      const verifiedSaved = Boolean(res.saved && !res.cancelled && res.bytesWritten === bytes.length);
      return {
        saved: verifiedSaved,
        cancelled: Boolean(res.cancelled),
        bytesWritten: res.bytesWritten || 0,
        method: 'android_saf',
        uri: res.uri,
      };
    } finally {
      endGrace?.();
    }
  }

  const blob = new Blob([new Uint8Array(bytes)], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }, 1000);

  return {
    saved: true,
    cancelled: false,
    bytesWritten: bytes.length,
    method: 'web_download',
  };
}
