/**
 * Sensitive Clipboard Helper
 * - On Android native: marks clipboard clip with ClipDescription.EXTRA_IS_SENSITIVE = true
 *   (hides secrets from Android 13+ clipboard preview & Gboard/Samsung history) and clears
 *   from native main-thread handler even when the app is backgrounded.
 * - On Web/PWA: copies via navigator.clipboard and best-effort clears after ttlMs.
 */
import SecureAuth, { isNativeAndroidSecureAuth } from './secureAuthBridge';

let webClearTimer: ReturnType<typeof setTimeout> | null = null;

export async function copySensitiveText(
  text: string,
  options?: { ttlMs?: number; label?: string }
): Promise<{ success: boolean; sensitiveMarked: boolean }> {
  const ttlMs = options?.ttlMs ?? 60_000;
  const label = options?.label ?? 'Bignal Secret';

  if (isNativeAndroidSecureAuth()) {
    try {
      const res = await SecureAuth.copySensitiveToClipboard({ text, ttlMs, label });
      if (res?.success) {
        return { success: true, sensitiveMarked: Boolean(res.sensitiveMarked) };
      }
    } catch {
      // Fall through to Web clipboard API
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    if (webClearTimer) clearTimeout(webClearTimer);
    webClearTimer = setTimeout(() => {
      webClearTimer = null;
      navigator.clipboard?.writeText('').catch(() => {});
    }, ttlMs);
    return { success: true, sensitiveMarked: false };
  }

  return { success: false, sensitiveMarked: false };
}
