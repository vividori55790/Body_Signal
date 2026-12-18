package com.bodysignal.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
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
            // Allow WebView + Capacitor bridge to finish bootstrapping
            Thread.sleep(4000);

            CountDownLatch latch = new CountDownLatch(1);
            AtomicReference<String> bridgeResult = new AtomicReference<>("");

            String js = "(async () => {"
                + "try {"
                + "  const p = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.SecureAuth;"
                + "  if (!p) { window.__hmacTestRes = 'NO_PLUGIN'; return; }"
                + "  const inA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';"
                + "  const inB = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';"
                + "  const r1 = await p.deriveVaultHmacHex({ inputHex: inA });"
                + "  const r2 = await p.deriveVaultHmacHex({ inputHex: inA });"
                + "  const r3 = await p.deriveVaultHmacHex({ inputHex: inB });"
                + "  const leg = await p.getLegacyVaultPepperHexIfPresent();"
                + "  window.__hmacTestRes = JSON.stringify({"
                + "    ok: r1.hardwareBacked === true && r1.hmacHex === r2.hmacHex && r1.hmacHex !== r3.hmacHex && r1.hmacHex.length === 64,"
                + "    legacyPresent: leg.present"
                + "  });"
                + "} catch (e) { window.__hmacTestRes = 'ERR:' + String(e); }"
                + "})();";

            scenario.onActivity(activity -> activity.getBridge().getWebView().evaluateJavascript(js, null));

            for (int i = 0; i < 20; i++) {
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

            // Verify actual AndroidKeyStore alias is present and non-extractable, and no legacy pepper written to prefs
            KeyStore ks = KeyStore.getInstance(ANDROID_KEYSTORE);
            ks.load(null);
            assertTrue("bignal_vault_hmac_key must exist in AndroidKeyStore", ks.containsAlias("bignal_vault_hmac_key"));
            SecretKey realKey = ((KeyStore.SecretKeyEntry) ks.getEntry("bignal_vault_hmac_key", null)).getSecretKey();
            assertNull("bignal_vault_hmac_key secret bytes must be non-extractable (null)", realKey.getEncoded());
            assertFalse("Legacy vault_pepper_ct must not exist in SharedPreferences", prefs.contains("vault_pepper_ct"));
        }
    }
}
