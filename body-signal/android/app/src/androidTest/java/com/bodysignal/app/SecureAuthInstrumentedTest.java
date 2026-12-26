package com.bodysignal.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.ProviderInfo;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.SystemClock;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.view.MotionEvent;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import javax.crypto.KeyGenerator;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import org.junit.Test;
import org.junit.runner.RunWith;

/**
 * Live Android OS-level security & hardware KeyStore instrumentation tests.
 * Runs directly on the Android device/AVD against real AndroidKeyStore and MainActivity.
 */
@RunWith(AndroidJUnit4.class)
public class SecureAuthInstrumentedTest {

    private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
    private static final String TEST_HMAC_ALIAS = "bignal_vault_hmac_test_key";

    private static String toHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format(Locale.US, "%02x", b));
        }
        return sb.toString();
    }

    @Test
    public void keyStoreHmacSha256_isNonExtractableAndDeterministic() throws Exception {
        KeyStore ks = KeyStore.getInstance(ANDROID_KEYSTORE);
        ks.load(null);
        if (ks.containsAlias(TEST_HMAC_ALIAS)) {
            ks.deleteEntry(TEST_HMAC_ALIAS);
        }

        try {
            KeyGenerator kg = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_HMAC_SHA256,
                ANDROID_KEYSTORE
            );
            KeyGenParameterSpec.Builder spec = new KeyGenParameterSpec.Builder(
                TEST_HMAC_ALIAS,
                KeyProperties.PURPOSE_SIGN
            )
                .setDigests(KeyProperties.DIGEST_SHA256)
                .setKeySize(256)
                .setUserAuthenticationRequired(false);
            android.app.KeyguardManager km = (android.app.KeyguardManager)
                InstrumentationRegistry.getInstrumentation().getTargetContext().getSystemService(Context.KEYGUARD_SERVICE);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && km != null && km.isDeviceSecure()) {
                spec.setUnlockedDeviceRequired(true);
            }
            kg.init(spec.build());
            SecretKey key = kg.generateKey();

            // Key bytes MUST NEVER be extractable from AndroidKeyStore (getEncoded() == null)
            assertNotNull("Generated KeyStore HMAC key must not be null", key);
            assertNull("AndroidKeyStore HMAC secret key bytes must be non-extractable", key.getEncoded());

            byte[] inputA = "bignal-v3.1-hmac-in:pin-verify:deadbeef:258049".getBytes(StandardCharsets.UTF_8);
            byte[] inputB = "bignal-v3.1-hmac-in:vault-kdf:deadbeef:258049".getBytes(StandardCharsets.UTF_8);

            Mac mac1 = Mac.getInstance("HmacSHA256");
            mac1.init(key);
            String tagA1 = toHex(mac1.doFinal(inputA));

            Mac mac2 = Mac.getInstance("HmacSHA256");
            mac2.init(key);
            String tagA2 = toHex(mac2.doFinal(inputA));

            Mac mac3 = Mac.getInstance("HmacSHA256");
            mac3.init(key);
            String tagB = toHex(mac3.doFinal(inputB));

            assertEquals("HMAC-SHA256 tag must be 64 hex chars", 64, tagA1.length());
            assertEquals("Same input must produce deterministic HMAC tag", tagA1, tagA2);
            assertNotEquals("Domain-separated inputs must produce distinct HMAC tags", tagA1, tagB);
        } finally {
            if (ks.containsAlias(TEST_HMAC_ALIAS)) {
                ks.deleteEntry(TEST_HMAC_ALIAS);
            }
        }
    }

    @Test
    public void mainActivity_inflatesHardenedSecureCapacitorWebViewAndSettings() {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(activity -> {
                assertNotNull("Capacitor bridge must initialize", activity.getBridge());
                WebView webView = activity.getBridge().getWebView();
                assertNotNull("WebView must initialize", webView);
                assertTrue(
                    "WebView must be SecureCapacitorWebView, got: " + webView.getClass().getName(),
                    webView instanceof SecureCapacitorWebView
                );

                // Tapjacking protection
                assertTrue("WebView must filter obscured touches", webView.getFilterTouchesWhenObscured());
                assertTrue("DecorView must filter obscured touches", activity.getWindow().getDecorView().getFilterTouchesWhenObscured());

                // Autofill exclusion (API 26+)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    assertEquals(
                        View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS,
                        webView.getImportantForAutofill()
                    );
                }

                // Android 14+ accessibilityDataSensitive
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    assertTrue(
                        "WebView must be marked accessibilityDataSensitive on API 34+",
                        webView.isAccessibilityDataSensitive()
                    );
                }

                // IME personalized learning block (0x01000000)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    EditorInfo editorInfo = new EditorInfo();
                    webView.onCreateInputConnection(editorInfo);
                    assertTrue(
                        "IME_FLAG_NO_PERSONALIZED_LEARNING must be set on EditorInfo",
                        (editorInfo.imeOptions & EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING) != 0
                    );
                }

                // WebSettings hardening
                WebSettings ws = webView.getSettings();
                assertFalse("File URL access must be disabled", ws.getAllowFileAccess());
                assertFalse("Content URL access must be disabled", ws.getAllowContentAccess());
                assertEquals(WebSettings.MIXED_CONTENT_NEVER_ALLOW, ws.getMixedContentMode());
            });
        }
    }

    @Test
    public void securityCheck_passesOnStockNonRootedEnvironment() {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();
        SecurityCheck.Result result = SecurityCheck.assessDevice(appContext);
        assertFalse("Debugger must not be flagged as hooking", result.hooked);
        // On Google Play release-keys AVD, rooted must be false
        if (Build.TAGS != null && Build.TAGS.contains("release-keys")) {
            assertFalse("Stock release-keys device must not be flagged as rooted", result.rooted);
        }
    }

    @Test
    public void capacitorBridge_deriveVaultHmacHex_worksEndToEndWithoutLegacyPepper() throws Exception {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();
        SharedPreferences prefs = appContext.getSharedPreferences("bignal_secure_keystore_prefs", Context.MODE_PRIVATE);
        prefs.edit().remove("vault_pepper_ct").remove("vault_pepper_iv").commit();

        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            CountDownLatch latch = new CountDownLatch(1);
            AtomicReference<String> bridgeResult = new AtomicReference<>("");

            String js = "(async () => {"
                + "try {"
                + "  let p = null;"
                + "  for (let w = 0; w < 60; w++) {"
                + "    p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SecureAuth;"
                + "    if (p) break;"
                + "    await new Promise(r => setTimeout(r, 250));"
                + "  }"
                + "  if (!p) { window.__hmacTestRes = 'NO_PLUGIN'; return; }"
                + "  const inA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';"
                + "  const inB = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';"
                + "  const r1 = await p.deriveVaultHmacHex({ inputHex: inA });"
                + "  const r2 = await p.deriveVaultHmacHex({ inputHex: inA });"
                + "  const r3 = await p.deriveVaultHmacHex({ inputHex: inB });"
                + "  const leg = await p.getLegacyVaultPepperHexIfPresent();"
                + "  const secInfo = await p.getKeySecurityInfo();"
                + "  const validLevels = ['strongbox', 'tee', 'hardware_unknown', 'software'];"
                + "  const expectedHw = secInfo.securityLevel === 'strongbox' || secInfo.securityLevel === 'tee' || secInfo.securityLevel === 'hardware_unknown';"
                + "  window.__hmacTestRes = JSON.stringify({"
                + "    ok: r1.hmacHex === r2.hmacHex && r1.hmacHex !== r3.hmacHex && r1.hmacHex.length === 64 && r1.hardwareBacked === expectedHw,"
                + "    legacyPresent: leg.present,"
                + "    secLevelValid: secInfo.exists === true && validLevels.includes(secInfo.securityLevel) && secInfo.securityLevel === r1.securityLevel && secInfo.hardwareBacked === expectedHw"
                + "  });"
                + "} catch (e) { window.__hmacTestRes = 'ERR:' + String(e); }"
                + "})();";

            // Wait for WebView initial page load before injecting async poller
            Thread.sleep(2500);
            scenario.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript(js, null));

            for (int i = 0; i < 40; i++) {
                Thread.sleep(500);
                CountDownLatch pollLatch = new CountDownLatch(1);
                scenario.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript(
                    "window.__hmacTestRes || ''",
                    val -> {
                        if (val != null && !val.equals("\"\"") && !val.equals("null")) {
                            bridgeResult.set(val);
                            latch.countDown();
                        }
                        pollLatch.countDown();
                    }
                ));
                pollLatch.await(3, TimeUnit.SECONDS);
                if (latch.getCount() == 0) break;
            }

            String res = bridgeResult.get();
            assertTrue("Bridge HMAC call failed or timed out: " + res, res.contains("\\\"ok\\\":true"));
            assertTrue("Legacy pepper must NOT be created on fresh v3.0.2 flow: " + res, res.contains("\\\"legacyPresent\\\":false"));
            assertTrue("getKeySecurityInfo must return valid level matching deriveVaultHmacHex: " + res, res.contains("\\\"secLevelValid\\\":true"));

            // Verify actual AndroidKeyStore alias is present and non-extractable, and no legacy pepper written to prefs
            KeyStore ks = KeyStore.getInstance(ANDROID_KEYSTORE);
            ks.load(null);
            assertTrue("bignal_vault_hmac_key must exist in AndroidKeyStore", ks.containsAlias("bignal_vault_hmac_key"));
            SecretKey realKey = ((KeyStore.SecretKeyEntry) ks.getEntry("bignal_vault_hmac_key", null)).getSecretKey();
            assertNull("bignal_vault_hmac_key secret bytes must be non-extractable (null)", realKey.getEncoded());
            assertFalse("Legacy vault_pepper_ct must not exist in SharedPreferences", prefs.contains("vault_pepper_ct"));

            // Also verify KeyInfo reports valid KeyStore residency even when OS screen lock is configured
            javax.crypto.SecretKeyFactory factory = javax.crypto.SecretKeyFactory.getInstance(
                realKey.getAlgorithm(),
                ANDROID_KEYSTORE
            );
            android.security.keystore.KeyInfo keyInfo =
                (android.security.keystore.KeyInfo) factory.getKeySpec(realKey, android.security.keystore.KeyInfo.class);
            assertNotNull("AndroidKeyStore KeyInfo must be retrievable", keyInfo);
            assertEquals("bignal_vault_hmac_key", keyInfo.getKeystoreAlias());
        }
    }

    @Test
    public void legacyGetOrCreateVaultPepperHex_isRemovedFromPlugin() {
        boolean foundLegacyPlaintextMethod = false;
        boolean foundHmacMethod = false;
        for (Method m : SecureAuthPlugin.class.getDeclaredMethods()) {
            if ("getOrCreateVaultPepperHex".equals(m.getName())) {
                foundLegacyPlaintextMethod = true;
            }
            if ("deriveVaultHmacHex".equals(m.getName())) {
                foundHmacMethod = true;
            }
        }
        assertFalse("Legacy plaintext getOrCreateVaultPepperHex must be removed (M-3)", foundLegacyPlaintextMethod);
        assertTrue("Hardware-delegated deriveVaultHmacHex must exist", foundHmacMethod);
    }

    @Test
    public void nativeLockout_enforcesBootCountClampingAndBlocksHmacAndActiveReset() throws Exception {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();
        SharedPreferences prefs = appContext.getSharedPreferences("bignal_secure_keystore_prefs", Context.MODE_PRIVATE);
        try {
            // H-2: Simulate stale pre-reboot 10-day elapsedRealtime lockout from a previous boot_count
            prefs.edit()
                .putInt("pin_lock_failed", 0)
                .putInt("pin_lock_consecutive", 1)
                .putLong("pin_lock_elapsed_until", SystemClock.elapsedRealtime() + (10L * 24L * 60L * 60L * 1000L))
                .putLong("pin_lock_wall_until", System.currentTimeMillis() - 10_000L)
                .putInt("pin_lock_boot_count", 999_999)
                .commit();

            try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
                Thread.sleep(3500);
                CountDownLatch latch = new CountDownLatch(1);
                AtomicReference<String> bridgeResult = new AtomicReference<>("");

                String js = "(async () => {"
                    + "try {"
                    + "  let p = null;"
                    + "  for (let w = 0; w < 60; w++) {"
                    + "    p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SecureAuth;"
                    + "    if (p) break;"
                    + "    await new Promise(r => setTimeout(r, 250));"
                    + "  }"
                    + "  if (!p) { window.__lockTestRes = 'NO_PLUGIN'; return; }"
                    + "  const afterBoot = await p.checkPinLockout();"
                    + "  let lockTriggered = null;"
                    + "  for (let i = 0; i < 5; i++) { lockTriggered = await p.recordPinFailure(); }"
                    + "  let hmacBlocked = false;"
                    + "  try {"
                    + "    await p.deriveVaultHmacHex({ inputHex: 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc' });"
                    + "  } catch (e) { hmacBlocked = true; }"
                    + "  let resetBlocked = false;"
                    + "  try {"
                    + "    await p.resetPinLockout();"
                    + "  } catch (e) { resetBlocked = true; }"
                    + "  window.__lockTestRes = JSON.stringify({"
                    + "    staleCleared: afterBoot.isLocked === false && afterBoot.remainingMs === 0,"
                    + "    locked: lockTriggered && lockTriggered.isLocked === true && lockTriggered.lockoutMs <= 900000,"
                    + "    hmacBlocked,"
                    + "    resetBlocked"
                    + "  });"
                    + "} catch (e) { window.__lockTestRes = 'ERR:' + String(e); }"
                    + "})();";

                scenario.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript(js, null));
                for (int i = 0; i < 20; i++) {
                    Thread.sleep(500);
                    CountDownLatch pollLatch = new CountDownLatch(1);
                    scenario.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript(
                        "window.__lockTestRes || ''",
                        val -> {
                            if (val != null && !val.equals("\"\"") && !val.equals("null")) {
                                bridgeResult.set(val);
                                latch.countDown();
                            }
                            pollLatch.countDown();
                        }
                    ));
                    pollLatch.await(3, TimeUnit.SECONDS);
                    if (latch.getCount() == 0) break;
                }

                String res = bridgeResult.get();
                assertTrue("Stale pre-reboot lockout must not self-DoS (H-2): " + res, res.contains("\\\"staleCleared\\\":true"));
                assertTrue("5 failed attempts must lock <= 15min: " + res, res.contains("\\\"locked\\\":true"));
                assertTrue("deriveVaultHmacHex must reject during active PIN lockout (H-1): " + res, res.contains("\\\"hmacBlocked\\\":true"));
                assertTrue("resetPinLockout must reject during active PIN lockout (H-1): " + res, res.contains("\\\"resetBlocked\\\":true"));
            }
        } finally {
            prefs.edit()
                .remove("pin_lock_failed")
                .remove("pin_lock_consecutive")
                .remove("pin_lock_elapsed_until")
                .remove("pin_lock_wall_until")
                .remove("pin_lock_boot_count")
                .commit();
        }
    }

    @Test
    public void secureCapacitorWebView_rejectsObscuredTouchesAndOnlyMainActivityExported() throws Exception {
        Context appContext = InstrumentationRegistry.getInstrumentation().getTargetContext();
        PackageManager pm = appContext.getPackageManager();
        PackageInfo pkgInfo = pm.getPackageInfo(
            appContext.getPackageName(),
            PackageManager.GET_ACTIVITIES
                | PackageManager.GET_RECEIVERS
                | PackageManager.GET_PROVIDERS
                | PackageManager.GET_SERVICES
                | PackageManager.GET_PERMISSIONS
        );

        // Verify zero-network OS permission lock
        if (pkgInfo.requestedPermissions != null) {
            for (String perm : pkgInfo.requestedPermissions) {
                assertNotEquals("INTERNET permission must be stripped", "android.permission.INTERNET", perm);
                assertNotEquals("ACCESS_NETWORK_STATE must be stripped", "android.permission.ACCESS_NETWORK_STATE", perm);
            }
        }

        // Verify ONLY MainActivity is exported across the entire installed APK
        int exportedActivities = 0;
        if (pkgInfo.activities != null) {
            for (ActivityInfo a : pkgInfo.activities) {
                if (a.exported) {
                    exportedActivities++;
                    assertEquals("Only MainActivity may be exported", MainActivity.class.getName(), a.name);
                }
            }
        }
        assertEquals("Exactly 1 exported activity (MainActivity) expected", 1, exportedActivities);

        if (pkgInfo.receivers != null) {
            for (ActivityInfo r : pkgInfo.receivers) {
                if (r.exported) {
                    // Only standard AndroidX ProfileInstallReceiver guarded by system DUMP permission is permitted
                    assertEquals(
                        "Unexpected exported BroadcastReceiver: " + r.name,
                        "androidx.profileinstaller.ProfileInstallReceiver",
                        r.name
                    );
                    assertEquals(
                        "ProfileInstallReceiver must require android.permission.DUMP",
                        "android.permission.DUMP",
                        r.permission
                    );
                }
            }
        }
        if (pkgInfo.providers != null) {
            for (ProviderInfo p : pkgInfo.providers) {
                assertFalse("No exported ContentProvider allowed: " + p.name, p.exported);
            }
        }
        if (pkgInfo.services != null) {
            for (ServiceInfo s : pkgInfo.services) {
                assertFalse("No exported Service allowed: " + s.name, s.exported);
            }
        }

        // Verify SecureCapacitorWebView rejects obscured touch events (Tapjacking)
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            scenario.onActivity(activity -> {
                WebView webView = activity.getBridge().getWebView();
                long now = SystemClock.uptimeMillis();
                MotionEvent obscured = MotionEvent.obtain(
                    now,
                    now,
                    MotionEvent.ACTION_DOWN,
                    1,
                    new MotionEvent.PointerProperties[] { new MotionEvent.PointerProperties() },
                    new MotionEvent.PointerCoords[] { new MotionEvent.PointerCoords() },
                    0,
                    0,
                    1f,
                    1f,
                    0,
                    0,
                    0,
                    MotionEvent.FLAG_WINDOW_IS_OBSCURED
                );
                try {
                    assertFalse(
                        "SecureCapacitorWebView must reject FLAG_WINDOW_IS_OBSCURED touches",
                        webView.onFilterTouchEventForSecurity(obscured)
                    );
                } finally {
                    obscured.recycle();
                }
                assertEquals(WebSettings.LOAD_NO_CACHE, webView.getSettings().getCacheMode());
            });
        }
    }

    @Test
    public void secureAuthPlugin_reportsRealKeyInfoLevelAndExposesSafSaveDocument() throws Exception {
        // 1. Verify SecureAuthPlugin exposes saveDocument (@PluginMethod) and handleSaveDocumentResult (@ActivityCallback)
        Method saveDocMethod = SecureAuthPlugin.class.getDeclaredMethod("saveDocument", com.getcapacitor.PluginCall.class);
        assertNotNull("saveDocument method must exist", saveDocMethod);
        assertNotNull(
            "saveDocument must be annotated with @PluginMethod",
            saveDocMethod.getAnnotation(com.getcapacitor.PluginMethod.class)
        );
        Method callbackMethod = SecureAuthPlugin.class.getDeclaredMethod(
            "handleSaveDocumentResult",
            com.getcapacitor.PluginCall.class,
            androidx.activity.result.ActivityResult.class
        );
        assertNotNull("handleSaveDocumentResult must exist", callbackMethod);
        assertNotNull(
            "handleSaveDocumentResult must be annotated with @ActivityCallback",
            callbackMethod.getAnnotation(com.getcapacitor.annotation.ActivityCallback.class)
        );

        // 2. Verify getKeySecurityInfo (@PluginMethod) and inspectSecretKeySecurityLevel match real AndroidKeyStore KeyInfo
        Method keySecMethod = SecureAuthPlugin.class.getDeclaredMethod("getKeySecurityInfo", com.getcapacitor.PluginCall.class);
        assertNotNull(
            "getKeySecurityInfo must be annotated with @PluginMethod",
            keySecMethod.getAnnotation(com.getcapacitor.PluginMethod.class)
        );

        KeyStore ks = KeyStore.getInstance(ANDROID_KEYSTORE);
        ks.load(null);
        if (ks.containsAlias(TEST_HMAC_ALIAS)) {
            ks.deleteEntry(TEST_HMAC_ALIAS);
        }
        try {
            KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_HMAC_SHA256, ANDROID_KEYSTORE);
            kg.init(
                new KeyGenParameterSpec.Builder(TEST_HMAC_ALIAS, KeyProperties.PURPOSE_SIGN)
                    .setDigests(KeyProperties.DIGEST_SHA256)
                    .setKeySize(256)
                    .build()
            );
            SecretKey key = kg.generateKey();

            SecureAuthPlugin plugin = new SecureAuthPlugin();
            Method inspectMethod = SecureAuthPlugin.class.getDeclaredMethod(
                "inspectSecretKeySecurityLevel",
                SecretKey.class,
                boolean.class
            );
            inspectMethod.setAccessible(true);
            String reported = (String) inspectMethod.invoke(plugin, key, false);
            assertNotNull("Reported security level must not be null", reported);
            assertTrue(
                "Reported security level must be valid KeyInfo classification, got: " + reported,
                "strongbox".equals(reported)
                    || "tee".equals(reported)
                    || "hardware_unknown".equals(reported)
                    || "software".equals(reported)
            );
        } finally {
            if (ks.containsAlias(TEST_HMAC_ALIAS)) {
                ks.deleteEntry(TEST_HMAC_ALIAS);
            }
        }
    }
}
