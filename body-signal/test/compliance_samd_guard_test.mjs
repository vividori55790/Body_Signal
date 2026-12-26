#!/usr/bin/env node
/**
 * [L3] Static Compliance & SaMD Boundary Guard (C-01 ~ C-08)
 * Fails with non-zero exit code if banned medical-device claims, unlaunched
 * marketing wording, accessibility zoom blocks, insecure Browsable localhost
 * intent filters, trademark default presets, or missing OSS notices reappear.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(APP_ROOT, '..');

function readApp(relPath) {
  return fs.readFileSync(path.join(APP_ROOT, relPath), 'utf8');
}

function readRepo(relPath) {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

const checks = [
  {
    name: '[C-06] index.html allows viewport zoom (>=200%) and omits global body select-none',
    fn: () => {
      const html = readApp('index.html');
      assert.doesNotMatch(html, /user-scalable\s*=\s*no/i);
      assert.doesNotMatch(html, /maximum-scale\s*=\s*1(\.0)?\b/i);
      assert.doesNotMatch(html, /<body[^>]*\bselect-none\b/i);
    },
  },
  {
    name: '[C-07] AndroidManifest.xml removes unused https://localhost BROWSABLE intent-filter',
    fn: () => {
      const manifest = readApp('android/app/src/main/AndroidManifest.xml');
      assert.doesNotMatch(
        manifest,
        /<data\s+[^>]*android:scheme="https"[^>]*android:host="localhost"/i
      );
    },
  },
  {
    name: '[C-02] public/THIRD_PARTY_NOTICES.txt exists with GPL-3.0-only & AndroidX notices, wired in Settings',
    fn: () => {
      const noticesPath = path.join(APP_ROOT, 'public/THIRD_PARTY_NOTICES.txt');
      assert.equal(fs.existsSync(noticesPath), true, 'THIRD_PARTY_NOTICES.txt must exist');
      const notices = fs.readFileSync(noticesPath, 'utf8');
      assert.ok(notices.length > 5000, 'THIRD_PARTY_NOTICES.txt must contain bundled dependency notices');
      assert.match(notices, /GPL-3\.0-only/);
      assert.match(notices, /Apache-2\.0/);
      assert.match(notices, /AndroidX/i);
      assert.match(notices, /https:\/\/github\.com\/vividori55790\/Body_Signal/);

      const settingsSrc = readApp('src/pages/Settings.tsx');
      assert.match(settingsSrc, /THIRD_PARTY_NOTICES\.txt/);
      assert.match(settingsSrc, /GPL-3\.0-only/);
    },
  },
  {
    name: '[C-08] Default medication presets use generic ingredient name (Acetaminophen) instead of trademark Tylenol',
    fn: () => {
      const healthTypes = readApp('src/types/health.ts');
      const presetBlock = healthTypes.match(/export const DEFAULT_MEDICATION_PRESETS = \[[\s\S]*?\];/);
      assert.ok(presetBlock, 'DEFAULT_MEDICATION_PRESETS must exist');
      assert.doesNotMatch(presetBlock[0], /타이레놀|Tylenol/i);
      assert.match(presetBlock[0], /아세트아미노펜/);

      const acuteSrc = readApp('src/components/AcutePainMode.tsx');
      assert.doesNotMatch(acuteSrc, /타이레놀|Tylenol/i);

      const quickSrc = readApp('src/components/QuickPainLogger.tsx');
      const quickMedsLine = quickSrc.match(/const QUICK_MEDS = \[[^\]]+\]/);
      assert.ok(quickMedsLine, 'QUICK_MEDS must exist');
      assert.doesNotMatch(quickMedsLine[0], /타이레놀|Tylenol/i);
      assert.match(quickMedsLine[0], /아세트아미노펜/);
    },
  },
  {
    name: '[C-01/C-03] Active UI & store metadata do not advertise deferred briefing/EMR/SOAP as active features',
    fn: () => {
      const trustBadge = readApp('src/components/TrustBadge.tsx');
      assert.doesNotMatch(trustBadge, /30-Sec Doctor Briefing|30초 요약|EMR 복사/i);
      assert.match(trustBadge, /SHA-256 해시 체인/);

      const readme = readRepo('README.md');
      assert.doesNotMatch(readme, /30-Second Clinical Briefing \(Doctor View & SOAP EMR\)/i);
      assert.match(readme, /non-medical personal health record \(PHR\) vault/i);

      const enDesc = readRepo('fastlane/metadata/android/en-US/full_description.txt');
      assert.doesNotMatch(enDesc, /30-second clinical briefing/i);
      assert.match(enDesc, /non-medical/i);

      const koDesc = readRepo('fastlane/metadata/android/ko-KR/full_description.txt');
      assert.doesNotMatch(koDesc, /30초 만에 보여주는|임상 요약 브리핑/);
      assert.match(koDesc, /비의료기기/);

      const fdroidYml = readApp('fdroid/metadata/com.bodysignal.app.yml');
      assert.doesNotMatch(fdroidYml, /30-second clinical briefings/i);
      assert.match(fdroidYml, /Categories:\s*\r?\n\s*- Health Manager/);
      assert.match(fdroidYml, /AutoUpdateMode:\s*Version\s*\r?\n/);
    },
  },
  {
    name: '[C-04] insurance.ts rejects invalid dates (no D-1095 fallback) and DiagnosticsPage avoids claim-deferral nudges',
    fn: () => {
      const insSrc = readApp('src/utils/insurance.ts');
      assert.match(insSrc, /invalid_date/);
      assert.doesNotMatch(insSrc, /defer claiming as late as possible/i);

      const diagSrc = readApp('src/pages/DiagnosticsPage.tsx');
      assert.doesNotMatch(diagSrc, /가능한 한 늦게 청구/);
      assert.match(diagSrc, /진료·영수증 수납일/);
    },
  },
  {
    name: '[C-05] PRIVACY.md distinguishes APK vs Web PWA CDN logs and TERMS.md declares non-SaMD status',
    fn: () => {
      const privacy = readApp('PRIVACY.md');
      assert.match(privacy, /Android 네이티브 APK/);
      assert.match(privacy, /Web PWA/);
      assert.match(privacy, /GitHub Pages|Fastly/);

      const terms = readApp('TERMS.md');
      assert.match(terms, /디지털의료제품법/);
      assert.match(terms, /비의료기기/);
    },
  },
  {
    name: '[C-01] Active UI pages contain none of the 4 SaMD Hard Ban phrases',
    fn: () => {
      const activeUiFiles = [
        'src/pages/Dashboard.tsx',
        'src/pages/EntryForm.tsx',
        'src/pages/History.tsx',
        'src/pages/ConditionDetail.tsx',
        'src/pages/StatsPage.tsx',
        'src/pages/DiagnosticsPage.tsx',
        'src/components/TrustBadge.tsx',
      ];
      const hardBanPatterns = [
        /처방약 복용 지속 여부/,
        /증량\/변경 평가/,
        /titration\s*\/\s*regimen adjustment/i,
        /감별진단/,
        /약효 입증/,
        /완치 판정 근거/,
      ];
      for (const relPath of activeUiFiles) {
        const src = readApp(relPath);
        for (const pattern of hardBanPatterns) {
          assert.doesNotMatch(src, pattern, `Hard Ban pattern ${pattern} found in ${relPath}`);
        }
      }
    },
  },
  {
    name: '[C-09] Android OS-level hardening (IME, Autofill, Tapjacking, Accessibility, dead components, DeepLink origin)',
    fn: () => {
      const webViewSrc = readApp('android/app/src/main/java/com/bodysignal/app/SecureCapacitorWebView.java');
      assert.match(webViewSrc, /IME_FLAG_NO_PERSONALIZED_LEARNING/);
      assert.match(webViewSrc, /IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS/);
      assert.match(webViewSrc, /ACCESSIBILITY_DATA_SENSITIVE_YES/);
      assert.match(webViewSrc, /setFilterTouchesWhenObscured\(true\)/);

      const bridgeLayout = readApp('android/app/src/main/res/layout/capacitor_bridge_layout_main.xml');
      assert.match(bridgeLayout, /com\.bodysignal\.app\.SecureCapacitorWebView/);

      const mainActivitySrc = readApp('android/app/src/main/java/com/bodysignal/app/MainActivity.java');
      assert.match(mainActivitySrc, /setAllowFileAccess\(false\)/);
      assert.match(mainActivitySrc, /setAllowContentAccess\(false\)/);
      assert.match(mainActivitySrc, /setFilterTouchesWhenObscured\(true\)/);

      const manifest = readApp('android/app/src/main/AndroidManifest.xml');
      assert.match(manifest, /android:allowAudioPlaybackCapture="false"/);
      assert.match(manifest, /android:taskAffinity=""/);
      assert.match(manifest, /LocalNotificationRestoreReceiver"[\s\S]*?tools:node="remove"/);
      assert.match(manifest, /LocalNotificationsAssetProvider"[\s\S]*?tools:node="remove"/);

      const deepLinkSrc = readApp('src/components/DeepLinkHandler.tsx');
      assert.match(deepLinkSrc, /ALLOWED_DEEP_LINK_HOSTS/);

      const secureAuthJava = readApp('android/app/src/main/java/com/bodysignal/app/SecureAuthPlugin.java');
      assert.match(secureAuthJava, /KEY_ALGORITHM_HMAC_SHA256/);
      assert.match(secureAuthJava, /public void deriveVaultHmacHex/);
      assert.match(secureAuthJava, /public void getLegacyVaultPepperHexIfPresent/);
      assert.match(secureAuthJava, /public void clearLegacyVaultPepper/);

      const enShort = readRepo('fastlane/metadata/android/en-US/short_description.txt').trim();
      const koShort = readRepo('fastlane/metadata/android/ko-KR/short_description.txt').trim();
      assert.ok(enShort.length <= 80, `en-US short_description exceeds 80 chars (${enShort.length})`);
      assert.ok(koShort.length <= 80, `ko-KR short_description exceeds 80 chars (${koShort.length})`);
      assert.doesNotMatch(enShort, /briefing/i);
      assert.doesNotMatch(koShort, /브리핑/);
      assert.equal(
        fs.existsSync(path.join(REPO_ROOT, 'fastlane/metadata/android/en-US/images/phoneScreenshots/01-dashboard.png')),
        true,
        'Fastlane phoneScreenshots must exist for F-Droid listing'
      );
      assert.equal(
        fs.existsSync(path.join(REPO_ROOT, 'fastlane/metadata/android/en-US/images/featureGraphic.png')),
        true,
        'Fastlane en-US featureGraphic.png must exist for F-Droid banner'
      );
      assert.equal(
        fs.existsSync(path.join(REPO_ROOT, 'fastlane/metadata/android/ko-KR/images/featureGraphic.png')),
        true,
        'Fastlane ko-KR featureGraphic.png must exist for F-Droid banner'
      );
    },
  },
  {
    name: '[C-10] v3.0.3 Baseline Audit invariants (BOOT_COUNT lockout, HMAC gate, atomic rotation, sessionEpoch, AAD delimiter, scrypt logN cap)',
    fn: () => {
      const secureAuthJava = readApp('android/app/src/main/java/com/bodysignal/app/SecureAuthPlugin.java');
      assert.match(secureAuthJava, /Settings\.Global\.BOOT_COUNT/);
      assert.match(secureAuthJava, /HMAC_MAX_CALLS_PER_WINDOW/);
      assert.match(secureAuthJava, /Cannot reset active lockout/);
      assert.doesNotMatch(secureAuthJava, /public void getOrCreateVaultPepperHex/);

      const mainActivityJava = readApp('android/app/src/main/java/com/bodysignal/app/MainActivity.java');
      const applyIdx = mainActivityJava.indexOf('applyScreenSecurity()');
      const superCreateIdx = mainActivityJava.indexOf('super.onCreate(savedInstanceState)');
      assert.ok(applyIdx > 0 && applyIdx < superCreateIdx, 'applyScreenSecurity() must run before super.onCreate()');
      assert.match(mainActivityJava, /WebSettings\.LOAD_NO_CACHE/);

      const securityCheckJava = readApp('android/app/src/main/java/com/bodysignal/app/SecurityCheck.java');
      assert.match(securityCheckJava, /toLowerCase\(Locale\.ROOT\)/);

      const authCtx = readApp('src/context/AuthContext.tsx');
      assert.match(authCtx, /sessionEpochRef/);
      assert.match(authCtx, /migration\.allMigrated/);
      assert.match(authCtx, /pinMetaToCommit/);

      const cryptoTs = readApp('src/utils/crypto.ts');
      assert.match(cryptoTs, /export function matchesAadContext/);
      assert.match(cryptoTs, /export function sanitizeDangerousJsonKeys/);

      const ageVaultTs = readApp('src/utils/ageVault.ts');
      assert.match(ageVaultTs, /export function assertSafeAgeScryptWorkFactor/);

      const disclaimerSrc = readApp('src/components/DisclaimerModal.tsx');
      assert.match(disclaimerSrc, /AI-Assisted Development, Verification & TEE Guidance/);
      assert.match(disclaimerSrc, /AI 활용 개발·보안 검증 방식 및 TEE 격리 안내/);
      assert.match(disclaimerSrc, /Knox Secure Folder/);
      assert.match(disclaimerSrc, /Private Space/);
      const settingsSrc = readApp('src/pages/Settings.tsx');
      assert.match(settingsSrc, /Security Verification & Hardware TEE Guide/);
      assert.match(settingsSrc, /보안 검증 방식 · 하드웨어 TEE 극대화 안내/);
      assert.match(settingsSrc, /AndroidKeyStore HmacSHA256/);
      const readmeSrc = readRepo('README.md');
      assert.match(readmeSrc, /AI-Assisted Development, Security Verification & TEE Guidance/);
      assert.match(readmeSrc, /Samsung Knox Secure Folder/);
      const securityMd = readRepo('SECURITY.md');
      assert.match(securityMd, /Development & Audit Transparency/);
      assert.match(securityMd, /Maximizing Security with Hardware TEE & OS Isolation/);
      assert.match(securityMd, /Security Verification Methodology/);
      const enFullDesc = readRepo('fastlane/metadata/android/en-US/full_description.txt');
      assert.match(enFullDesc, /AI-assisted development & security verification/i);
      assert.match(enFullDesc, /hardware TEE & OS isolation/i);
      assert.ok(enFullDesc.length <= 4000, `en-US full_description exceeds 4000 chars (${enFullDesc.length})`);
      const koFullDesc = readRepo('fastlane/metadata/android/ko-KR/full_description.txt');
      assert.match(koFullDesc, /AI 활용 개발 및 보안 검증 고지/);
      assert.match(koFullDesc, /하드웨어 TEE · OS 격리 솔루션/);
      assert.ok(koFullDesc.length <= 4000, `ko-KR full_description exceeds 4000 chars (${koFullDesc.length})`);

      // v3.0.8 F-Droid review fixes invariants
      assert.match(secureAuthJava, /public void saveDocument/);
      assert.match(secureAuthJava, /Intent\.ACTION_CREATE_DOCUMENT/);
      assert.match(secureAuthJava, /public void getKeySecurityInfo/);
      assert.match(secureAuthJava, /KeyInfo/);
      const settingsCheck = readApp('src/pages/Settings.tsx');
      assert.match(settingsCheck, /saveExportedFile/);
      assert.match(settingsCheck, /getKeySecurityInfo/);
      assert.match(settingsCheck, /Verify PIN & Restore/);
      assert.match(settingsCheck, /age Standard/);
      const backHandlerSrc = readApp('src/components/BackButtonHandler.tsx');
      assert.match(backHandlerSrc, /consumeTopModalBackHandler/);
      const lockScreenSrc = readApp('src/components/LockScreen.tsx');
      assert.match(lockScreenSrc, /XXXXX-XXXXX/);
      assert.doesNotMatch(lockScreenSrc, /[^X]XXXX-XXXX[^X]/);
      const draftVaultSrc = readApp('src/utils/entryDraftVault.ts');
      assert.match(draftVaultSrc, /ENTRY_DRAFT_AAD/);
    },
  },
];

let passed = 0;
for (const check of checks) {
  check.fn();
  passed += 1;
  console.log(`  ✓ ${check.name}`);
}

console.log(`\n[L3] Compliance & SaMD Guard: ${passed}/${checks.length} PASSED`);
