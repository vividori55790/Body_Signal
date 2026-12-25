<div align="center">
  <img src="./docs/images/logo-3d.png" alt="Body Signal (Bignal) Logo" width="128" />
  <h1>Body Signal (Bignal)</h1>
  <p><strong>Offline-first, hardware-hardened personal pain, symptom &amp; encrypted medical record vault for Android and the Web.</strong></p>
  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0--only-0d9488.svg" alt="License: GPL-3.0-only" /></a>
    <a href="./fastlane/metadata/android/en-US/changelogs/21.txt"><img src="https://img.shields.io/badge/Version-v3.0.7-0f172a.svg" alt="Version v3.0.7" /></a>
    <a href="#installation"><img src="https://img.shields.io/badge/Platform-Android%20%7C%20Web%20PWA-14b8a6.svg" alt="Platform: Android | Web PWA" /></a>
    <a href="#bilingual-support"><img src="https://img.shields.io/badge/Languages-English%20%7C%20%ED%95%9C%EA%B5%AD%EC%96%B4-334155.svg" alt="Languages: English | 한국어" /></a>
  </p>
</div>

> **100% On-Device · Zero Telemetry · Zero Cloud Dependency**
> Body Signal (`com.bodysignal.app`) keeps every pain log, body map entry, medication history, and medical image encrypted strictly inside your device. No accounts, no analytics SDKs, no ads, and no background network calls.

---

## Screenshots

<table>
  <tr>
    <td align="center" width="25%">
      <img src="./docs/images/screenshots/01-dashboard.png" alt="Dashboard & 3-Sec Quick Logger" width="190" /><br />
      <sub><strong>Dashboard &amp; 3-Sec Quick Logger</strong></sub>
    </td>
    <td align="center" width="25%">
      <img src="./docs/images/screenshots/02-acute-mode.png" alt="1-Sec Acute Pain Mode" width="190" /><br />
      <sub><strong>1-Sec Acute Pain Mode</strong></sub>
    </td>
    <td align="center" width="25%">
      <img src="./docs/images/screenshots/03-bodymap-entry.png" alt="Interactive Body Map & Clinical Entry" width="190" /><br />
      <sub><strong>Body Map &amp; Entry</strong></sub>
    </td>
    <td align="center" width="25%">
      <img src="./docs/images/screenshots/04-calendar.png" alt="Health Calendar & Daily Journal" width="190" /><br />
      <sub><strong>Calendar &amp; Journal</strong></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="25%">
      <img src="./docs/images/screenshots/05-stats.png" alt="Usage & Self-Log Trend Statistics" width="190" /><br />
      <sub><strong>Self-Log &amp; Trend Statistics</strong></sub>
    </td>
    <td align="center" width="25%">
      <img src="./docs/images/screenshots/06-diagnostics-vault.png" alt="Encrypted Diagnostic & Insurance Vault" width="190" /><br />
      <sub><strong>Diagnostic &amp; Insurance Vault</strong></sub>
    </td>
    <td align="center" width="25%">
      <img src="./docs/images/screenshots/07-settings.png" alt="Security, Backups & Settings" width="190" /><br />
      <sub><strong>Security &amp; Settings</strong></sub>
    </td>
    <td align="center" width="25%">
      <img src="./docs/images/logo-3d.png" alt="3D Glass Emblem" width="84" />
      <img src="./docs/images/logo-2d.svg" alt="2D Mint Emblem" width="84" /><br />
      <sub><strong>Official Brand Emblems (3D Glass / 2D Mint)</strong></sub>
    </td>
  </tr>
</table>

---

## Why Body Signal?

Chronic and acute symptoms are hard to explain accurately during a brief doctor's appointment, yet sensitive health diaries rarely belong in third-party clouds.

**Body Signal (Bignal)** turns quick daily self-tracking into structured clinical context while treating personal health records with defense-in-depth mobile security:

- **1-Second Acute Pain Mode**: Big high-contrast SOS capture when severe pain strikes, even right from the quick widget.
- **Interactive Body Map & PQRST Tracking**: Pinpoint front/back anatomical regions and record pain quality, radiation, triggers, relieving factors, red flags, and NRS `0–10` intensity.
- **Medication & Post-Dose Logging**: Log self-reported medications, stock counts, and follow-up symptom intensity changes `1–2 hours` later.
- **Encrypted Diagnostic & Receipt Vault**: Stores hospital receipts, documents, and medical photos with automatic EXIF metadata stripping, AES-GCM 256 encryption, Grid/Feed views, and reference 3-year indemnity claim window tracking (based on individual receipt/visit date).
- **Planned (`v4.0.0`, Currently Disabled in UI)**: Optional strictly on-device loopback AI note-formatting (`localhost` / `127.0.0.1` / `[::1]` / `window.ai`) and visit summary view are disabled under the Zero Dead-Control Gate until `v4.0.0`. External AI servers are blocked by security policy and strict CSP.

---

## Security & Threat Model

| Security Layer | Implementation |
| :--- | :--- |
| **Mandatory Access Control** | Mandatory 6-digit PIN setup on first launch; exponential lockout backoff & constant-time hash verification |
| **Data-at-Rest Encryption** | AES-GCM 256 encryption via IndexedDB with non-extractable session key vault and local SHA-256 hash chain for accidental corruption / tamper detection (not a legal third-party TSA signature) |
| **Encrypted Settings & 2FA** | User settings encrypted at rest; offline TOTP 2FA secret encrypted by PIN with replay protection and recovery codes |
| **Android KeyStore & Biometrics** | Hardware-backed `AndroidKeyStore` with atomic key rotation and OS biometric/device-credential unlock |
| **Auto-Lock & Privacy Screen** | 3-minute idle auto-lock; Android `FLAG_SECURE` screenshot/assistant blocking and instant Privacy Mask overlay |
| **Runtime Integrity Gate** | Native Android root, hook framework (`Frida` / `Xposed` / `LSPosed`), and debugger detection at launch and resume |
| **Safe Backups & Exports** | Passphrase-encrypted AES-256 JSON backups with Zod schema validation; explicit plaintext warning & CSV formula-injection neutralization |
| **Release Hardening** | Strict Content Security Policy (CSP) blocking external AI origins; Android R8 code shrinking and resource hardening |

> Disclaimer: Body Signal is a **non-medical personal health record (PHR) vault** for self-logging and organizing personal records — **not** a medical device (SaMD) and **not** a substitute for professional medical diagnosis, treatment, or emergency care.

---

## Bilingual Support

Body Signal automatically detects your system/browser language (`English` or `한국어`) on first launch and supports instant switching at any time in **Settings → Language**, including UI labels, anatomical terms, medication/symptom presets, and security dialogs.

---

## Installation

### Android APK (GitHub Releases & Obtainium Auto-Updates)

- **Direct Install**: Download the latest signed `BodySignal-v*-release.apk` (and verify its `.sha256` checksum) from [GitHub Releases](https://github.com/vividori55790/Body_Signal/releases).
- **Automatic Updates via [Obtainium](https://github.com/ImranR98/Obtainium)** *(Recommended until F-Droid inclusion)*:
  1. Install **Obtainium** on your Android device.
  2. Tap **Add App** and enter `https://github.com/vividori55790/Body_Signal`.
  3. Obtainium tracks new GitHub Releases and notifies/updates the APK externally — keeping Body Signal 100% offline with zero background network calls or `REQUEST_INSTALL_PACKAGES` permission.

> **Switching between GitHub Releases & F-Droid**: Starting with `v3.0.7`, GitHub Releases APKs are built in F-Droid's official `buildserver-trixie` container and signed with `--alignment-preserved` for **F-Droid Reproducible Builds** so both channels share the same upstream signing key (`SHA-256: aae0375900dd3cbf491dcad77535b82b4c91cddaa6855e71af836218ce9a2fba`). Even so, always export an encrypted `age` backup from **Settings → Backup & Data** before switching channels.

### F-Droid Status

F-Droid metadata and reproducible build recipes are maintained in [`body-signal/fdroid/metadata/com.bodysignal.app.yml`](./body-signal/fdroid/metadata/com.bodysignal.app.yml) and Fastlane store assets under [`fastlane/metadata/android`](./fastlane/metadata/android). Following F-Droid's Inclusion Policy, public repository history and documentation are actively maintained ahead of RFP submission.

---

## Building from Source

### Prerequisites

- **Node.js** `20+` and **npm**
- **JDK 17** and **Android SDK** (required only for Android APK builds)

### Web App & Verification Suites

All frontend application sources live under [`body-signal/`](./body-signal):

```bash
cd body-signal
npm ci
npm run lint
npx tsc --noEmit
npm run build
```

Run the automated security, storage, and E2E verification suites:

```bash
cd body-signal
node test/security_hardening_test.mjs
node scripts/test-m3-security.mjs
npm run test:unit
npm run test:e2e
node test/compliance_samd_guard_test.mjs
```

### Android APK (Capacitor + Gradle)

```bash
cd body-signal
npm ci
npm run build
npx cap sync android
cd android
./gradlew assembleDebug    # Debug APK -> app/build/outputs/apk/debug/
./gradlew assembleRelease  # Release APK (R8) -> app/build/outputs/apk/release/
```

---

## AI-Assisted Development, Security Verification & TEE Guidance

- **Development & Verification Disclosure**: Body Signal is an open-source solo-developer project built and verified with the assistance of AI coding and security-audit tools. **AI is used strictly during development and verification — the Android APK never communicates with external AI servers at runtime** (`INTERNET` permission is stripped from the merged Android manifest).
- **How Security Was Verified & Audit Boundary**: The codebase is verified against **OWASP MASVS v2.1** using automated static/dynamic checks (`Semgrep`, `mobsfscan`, `Androguard` APK binary inspection, `fast-check` property-based fuzzing, and live Android 14 `KeyMint`/WebView instrumentation tests), **but has not undergone an independent third-party human security audit**.
- **Maximizing Security with Your Device's Hardware TEE & OS Isolation**: No user-space app alone can defeat a rooted or compromised OS. Keep your bootloader locked and enable an OS lock screen (PIN/biometric) so hardware TEE/StrongBox `AndroidKeyStore` (`setUnlockedDeviceRequired`) is active; use a trusted offline keyboard; and for maximum isolation of sensitive health records, run Body Signal inside an OS-level hardware/profile container such as **Samsung Knox Secure Folder**, **Android 15+ Private Space**, a **Work Profile**, or a hardened OS (**GrapheneOS** on Pixel Titan M2 StrongBox).
- **Threat Model & Vulnerability Reporting**: For exact defense guarantees, architectural limits (rooted/compromised OS, V8 JS heap retention, OEM keyboards, plaintext CSV exports), and private vulnerability reporting, see [`SECURITY.md`](./SECURITY.md).

---

## Repository Structure

```text
.
├── body-signal/                # React + TypeScript + Capacitor Android application
│   ├── android/                # Native Android shell (MainActivity, SecurityCheck, Gradle)
│   ├── fdroid/                 # F-Droid build metadata (com.bodysignal.app.yml)
│   ├── scripts/                # Security, patch & data verification runners
│   ├── src/                    # UI pages, components, crypto, clinical triage & i18n
│   └── test/                   # Security hardening & E2E suites
├── docs/images/                # README brand logos & app screenshots
├── fastlane/metadata/android/  # Store descriptions, icons & changelogs (en-US, ko-KR)
├── LICENSE                     # GNU General Public License v3.0 (GPL-3.0-only)
├── SECURITY.md                 # Threat model, verification commands & vulnerability reporting
└── README.md
```

---

## License

Released under the [GNU General Public License v3.0 (`GPL-3.0-only`)](./LICENSE).
