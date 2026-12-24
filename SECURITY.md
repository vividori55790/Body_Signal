# Security Policy & Threat Model (`Body Signal` / `com.bodysignal.app`)

> **Development & Audit Transparency:** Body Signal is built and verified by a solo developer with AI tool assistance (the Android APK itself is 100% offline with zero external AI or cloud network traffic at runtime). While hardened via automated SAST/binary scans, property-based fuzzing, and live Android 14 instrumentation tests, **it has not undergone an independent third-party human security audit**.

## 1. Security Architecture & Trust Boundary

Body Signal is a **100% local-first, zero-network personal health record (PHR) vault** (GPL-3.0-only). It is designed so that health records, medication logs, and diagnostic receipts never leave the user's device unless the user explicitly exports an encrypted backup (`age-encryption.org/v1`) or plaintext CSV.

### Verified Defense Guarantees (In-Scope — Non-Rooted Stock Android / Track A)
1. **OS Kernel Zero-Network Lock:** `android.permission.INTERNET` and `android.permission.ACCESS_NETWORK_STATE` are stripped from the merged Android manifest via `tools:node="remove"` (`gids=[]` at runtime). No telemetry, analytics, crash reporting, ads, or Google Play Services SDKs exist in the APK.
2. **Vault Encryption & Hardware Key Delegation:**
   - All health records, private clinical presets, TOTP 2FA secrets, and EXIF-stripped medical photos are encrypted at rest with **AES-GCM-256** and delimiter-enforced **AAD** (`matchesAadContext`).
   - Primary vault key derivation uses **PBKDF2-HMAC-SHA256 (600,000 iterations)** combined on Android with **non-extractable `AndroidKeyStore` `HmacSHA256`** (`key.getEncoded() == null`; hardware secret never enters Java/JS memory).
   - Portable encrypted backups delegate 100% of cryptography to the external, independently auditable **`age-encryption.org/v1`** standard (`scrypt` `logN <= 18` + `ChaCha20-Poly1305` STREAM).
3. **Android OS-Level Privacy Hardening:**
   - `FLAG_SECURE` applied before `super.onCreate()` + `setRecentsScreenshotEnabled(false)` (API 33+) + `allowBackup="false"` + `allowAudioPlaybackCapture="false"` + Google Assistant / Gemini `onProvideAssistData` / `onProvideAssistContent` suppression.
   - Custom `SecureCapacitorWebView`: `IME_FLAG_NO_PERSONALIZED_LEARNING` (keyboard learning block), `IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS`, `setFilterTouchesWhenObscured(true)` (Tapjacking rejection verified via `MotionEvent.FLAG_WINDOW_IS_OBSCURED`), Android 14+ `ACCESSIBILITY_DATA_SENSITIVE_YES`, `allowFileAccess=false`, `allowContentAccess=false`, `LOAD_NO_CACHE`.
   - Native monotonic PIN and TOTP lockouts guarded by `Settings.Global.BOOT_COUNT` + 15-minute clamping, enforced directly inside `deriveVaultHmacHex` alongside rolling rate limits and active-lockout reset refusal.
4. **Session & Rotation Integrity:**
   - Fail-Closed authentication boot, synchronous background RAM purge, session-epoch (`sessionEpochRef`) async lock/unlock race guards, atomic multi-store IndexedDB key rotation, and verified migration scans before purging legacy key material.
   - Active runtime hooking (`Frida`/`Xposed`/`LSPosed`) and attached debuggers are hard-blocked; rooted or `test-keys` custom ROMs display an explicit high-risk warning requiring in-session user acknowledgement (`D-01`).

---

## 2. Explicit Threat Model Limits (Out of Scope / Architectural Ceiling)

No user-space mobile application can defend against a compromised operating system or physical hardware attacker. The following are explicitly outside the application's trust boundary:

1. **Compromised / Rooted OS Kernel & Privileged Malware:** On a rooted device or device with a compromised kernel/TEE, an attacker with `root` or kernel capabilities can hook processes, read OS input buffers, or inspect decrypted memory while the vault is unlocked.
2. **V8 JavaScript Heap Retention While Unlocked:** Because JavaScript strings are immutable in V8/Chromium WebView, decrypted record strings or entered PINs may remain in heap memory until garbage collection completes, even after React state is purged on lock. Always lock the device OS screen and avoid using the app on untrusted or rooted devices.
3. **OEM / Third-Party IME & Clipboard Behavior:** While Body Signal sets `IME_FLAG_NO_PERSONALIZED_LEARNING` and Android 13+ `ClipDescription.EXTRA_IS_SENSITIVE`, compliance ultimately depends on the installed keyboard app and OEM OS build.
4. **User-Initiated Plaintext Exports:** Exported plaintext CSV reports are unencrypted files under the user's control and should be deleted after clinical use.
5. **Web PWA Hosting Layer:** The optional GitHub Pages web PWA (`gh-pages`) serves static assets over HTTPS (subject to standard GitHub Pages CDN access logs), whereas the **Android APK (GitHub Release / F-Droid)** is 100% offline with zero network permissions.

---

## 3. Maximizing Security with Hardware TEE & OS Isolation (User Recommendations)

Because Body Signal operates as a user-space WebView/Capacitor application, combining its built-in defenses with **your device's own hardware TEE and OS isolation features** is strongly recommended for high-sensitivity personal health records:

1. **Keep Bootloader Locked & Enable OS Screen Lock (Required for Hardware TEE/StrongBox):** Body Signal delegates vault key derivation (`HmacSHA256`) to `AndroidKeyStore` with `setUnlockedDeviceRequired(true)` (Android 12+). Enabling a strong OS PIN/password/biometric lock on a non-rooted, locked-bootloader device ensures key material remains bound to hardware TEE/StrongBox (KeyMint) and refuses operations while the device is locked.
2. **Isolate the App Inside an OS-Level TEE / Profile Container:**
   - **Samsung Knox Secure Folder** (hardware TEE/Knox-backed isolated storage & separate workspace)
   - **Android 15+ Private Space** (separate OS user profile with independent lock credential and encryption key)
   - **Android Work Profile** (e.g. Shelter / Insular) for app/storage compartmentalization
   - **Hardened Android OS (e.g. GrapheneOS)** on Pixel devices with Titan M2 StrongBox, per-app exploit protections, and hardened memory allocator
3. **Use a Trusted Offline Keyboard (IME) & Keep Periodic `age` Backups:** Even though Body Signal sets `IME_FLAG_NO_PERSONALIZED_LEARNING`, keyboard compliance is controlled by the IME vendor. Prefer an offline open-source keyboard and keep passphrase-encrypted `age-encryption.org/v1` backups stored safely off-device.

---

## 4. Security Verification Methodology & Reproducible Gates

Security controls in Body Signal are verified across 4 reproducible layers (all AI-assisted and developer-executed; **no independent third-party human security audit has been performed**):

| Layer | Method / Tooling | Scope Verified |
| :--- | :--- | :--- |
| **Static & Architecture Audit** | OWASP MASVS v2.1 checklist, `Semgrep`, `mobsfscan`, `compliance_samd_guard_test.mjs` | Zero-network manifest lock, WebView/Intent/Manifest hardening, anti-tamper & SaMD invariants |
| **APK Binary Inspection** | `Androguard` bytecode & DEX/Manifest audit | Compiled release APK permissions, exported components, cleartext/WebView/KeyStore flags |
| **Cryptographic & Parser Fuzzing** | `Vitest` (`securityBaseline.test.ts`, `securityFuzz.test.ts` via `fast-check`, 1,460+ randomized trials) | AES-GCM AAD binding, prototype-pollution sanitizer, CSV injection, `age` scrypt work-factor cap |
| **Live Android 14 OS Instrumentation** | `:app:connectedDebugAndroidTest` on `release-keys` Android 14 AVD (8/8 tests) | Non-extractable `KeyMint` `HmacSHA256`, `setUnlockedDeviceRequired(true)` locked vs unlocked behavior, `FLAG_SECURE`, Tapjacking drop, `allowFileAccess=false`, zero-network `gids=[]` |

Contributors and independent reviewers can reproduce all automated security checks locally:

```bash
cd body-signal
npm run verify                             # Typecheck, ESLint, Static Guard, Build, Vitest (incl. securityBaseline & securityFuzz), Compliance Guard, 6-Matrix UI Audit
npm test                                   # 188 E2E tests
node test/security_hardening_test.mjs      # Security & architecture regression suite
node test/compliance_samd_guard_test.mjs   # SaMD & Android OS-hardening static invariants
```

On an Android 14+ device or AVD (`release-keys`, `user`):

```bash
cd body-signal/android
./gradlew :app:connectedDebugAndroidTest --no-daemon
```

---

## 5. Reporting a Vulnerability

- **Supported Versions:** Only the latest `3.0.x` release is actively maintained with security patches.
- **How to Report:** Please report suspected security vulnerabilities privately via **GitHub Security Advisories** (`https://github.com/vividori55790/Body_Signal/security/advisories/new`) rather than opening a public issue.
- **What to Include:** Affected version (`versionName` / `versionCode`), Android OS version / device model, clear reproduction steps or minimal test case, and impact assessment.
- **Response Target:** Acknowledgment within 7 days and coordinated disclosure once a verified fix is released.
