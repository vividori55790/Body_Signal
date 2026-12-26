package com.bodysignal.app;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.PersistableBundle;
import android.os.SystemClock;
import android.provider.Settings;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyInfo;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.security.keystore.StrongBoxUnavailableException;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.Executor;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "SecureAuth")
public class SecureAuthPlugin extends Plugin {
    private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
    private static final String BIO_KEY_ALIAS = "bignal_bio_pin_key";
    private static final String BIO_KEY_ALIAS_ALT = "bignal_bio_pin_key_alt";
    private static final String LEGACY_CRED_KEY_ALIAS = "bignal_legacy_cred_pin_key";
    private static final String DEVICE_KEY_ALIAS = "bignal_device_wrap_key";
    private static final String VAULT_PEPPER_KEY_ALIAS = "bignal_vault_pepper_wrap_key";
    private static final String VAULT_HMAC_KEY_ALIAS = "bignal_vault_hmac_key";
    private static final String PREFS_NAME = "bignal_secure_keystore_prefs";
    private static final String PREF_BIO_CT = "bio_pin_ct";
    private static final String PREF_BIO_IV = "bio_pin_iv";
    private static final String PREF_BIO_KEY_ALIAS = "bio_key_alias";
    private static final String PREF_BIO_MODE = "bio_auth_mode"; // "keystore_auth" | "legacy_keyguard"
    private static final String PREF_BIO_ALLOW_DEVICE_CRED = "bio_allow_device_cred";
    private static final String PREF_BIO_ENROLLED_AT = "bio_enrolled_at";
    private static final String PREF_DEVICE_KEY_CT = "device_key_ct";
    private static final String PREF_DEVICE_KEY_IV = "device_key_iv";
    private static final String PREF_VAULT_PEPPER_CT = "vault_pepper_ct";
    private static final String PREF_VAULT_PEPPER_IV = "vault_pepper_iv";
    private static final String PREF_VAULT_PEPPER_STRONGBOX = "vault_pepper_strongbox";
    private static final String PREF_VAULT_HMAC_STRONGBOX = "vault_hmac_strongbox";
    private static final String PREF_LOCK_FAILED = "pin_lock_failed";
    private static final String PREF_LOCK_CONSECUTIVE = "pin_lock_consecutive";
    private static final String PREF_LOCK_ELAPSED_UNTIL = "pin_lock_elapsed_until";
    private static final String PREF_LOCK_WALL_UNTIL = "pin_lock_wall_until";
    private static final String PREF_LOCK_BOOT_COUNT = "pin_lock_boot_count";
    private static final String PREF_TOTP_LOCK_FAILED = "totp_lock_failed";
    private static final String PREF_TOTP_LOCK_CONSECUTIVE = "totp_lock_consecutive";
    private static final String PREF_TOTP_LOCK_ELAPSED_UNTIL = "totp_lock_elapsed_until";
    private static final String PREF_TOTP_LOCK_WALL_UNTIL = "totp_lock_wall_until";
    private static final String PREF_TOTP_LOCK_BOOT_COUNT = "totp_lock_boot_count";
    private static final int PIN_MAX_ATTEMPTS = 5;
    private static final long PIN_BASE_LOCKOUT_MS = 30_000L;
    private static final long PIN_MAX_LOCKOUT_MS = 15 * 60_000L;
    private static final long HMAC_RATE_WINDOW_MS = 60_000L;
    private static final int HMAC_MAX_CALLS_PER_WINDOW = 40;
    private static final int MAX_EXPORT_DOCUMENT_BYTES = 50 * 1024 * 1024;
    private static final String TRANSFORMATION = "AES/GCM/NoPadding";
    private static final int GCM_TAG_BITS = 128;

    private final Handler clipboardHandler = new Handler(Looper.getMainLooper());
    private Runnable pendingClipboardClear = null;
    private long hmacWindowStartElapsed = 0L;
    private int hmacWindowCallCount = 0;
    private byte[] pendingExportBytes = null;

    private SharedPreferences getPrefs() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private boolean isStrongBiometricAvailable() {
        BiometricManager manager = BiometricManager.from(getContext());
        return manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)
            == BiometricManager.BIOMETRIC_SUCCESS;
    }

    private boolean isDeviceCredentialAvailable() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            BiometricManager manager = BiometricManager.from(getContext());
            int status = manager.canAuthenticate(
                BiometricManager.Authenticators.BIOMETRIC_STRONG
                    | BiometricManager.Authenticators.DEVICE_CREDENTIAL
            );
            if (status == BiometricManager.BIOMETRIC_SUCCESS) {
                return true;
            }
        }
        KeyguardManager km = (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE);
        return km != null && km.isDeviceSecure();
    }

    private SecretKey getOrCreateBioKey(String alias, boolean recreate, boolean allowDeviceCredential) throws Exception {
        KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
        keyStore.load(null);

        if (recreate && keyStore.containsAlias(alias)) {
            keyStore.deleteEntry(alias);
        }

        if (!keyStore.containsAlias(alias)) {
            KeyGenerator keyGenerator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES,
                ANDROID_KEYSTORE
            );
            KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(
                alias,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setUserAuthenticationRequired(true)
                .setInvalidatedByBiometricEnrollment(true);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                builder.setUnlockedDeviceRequired(true);
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                int authTypes = allowDeviceCredential
                    ? (KeyProperties.AUTH_BIOMETRIC_STRONG | KeyProperties.AUTH_DEVICE_CREDENTIAL)
                    : KeyProperties.AUTH_BIOMETRIC_STRONG;
                builder.setUserAuthenticationParameters(0, authTypes);
            }

            keyGenerator.init(builder.build());
            return keyGenerator.generateKey();
        }

        return ((KeyStore.SecretKeyEntry) keyStore.getEntry(alias, null)).getSecretKey();
    }

    private void configurePromptAuthenticators(
        BiometricPrompt.PromptInfo.Builder promptBuilder,
        boolean allowDeviceCredential,
        String negativeButtonText
    ) {
        if (allowDeviceCredential && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            promptBuilder.setAllowedAuthenticators(
                BiometricManager.Authenticators.BIOMETRIC_STRONG
                    | BiometricManager.Authenticators.DEVICE_CREDENTIAL
            );
        } else {
            promptBuilder
                .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                .setNegativeButtonText(negativeButtonText);
        }
    }

    @SuppressWarnings("deprecation")
    private SecretKey getOrCreateLegacyCredentialKey(boolean recreate) throws Exception {
        KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
        keyStore.load(null);

        if (recreate && keyStore.containsAlias(LEGACY_CRED_KEY_ALIAS)) {
            keyStore.deleteEntry(LEGACY_CRED_KEY_ALIAS);
        }

        if (!keyStore.containsAlias(LEGACY_CRED_KEY_ALIAS)) {
            KeyGenerator keyGenerator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES,
                ANDROID_KEYSTORE
            );
            KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(
                LEGACY_CRED_KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setUserAuthenticationRequired(true);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                builder.setUserAuthenticationParameters(15, KeyProperties.AUTH_DEVICE_CREDENTIAL);
            } else {
                builder.setUserAuthenticationValidityDurationSeconds(15);
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && isOsScreenLockConfigured()) {
                builder.setUnlockedDeviceRequired(true);
            }

            keyGenerator.init(builder.build());
            return keyGenerator.generateKey();
        }

        return ((KeyStore.SecretKeyEntry) keyStore.getEntry(LEGACY_CRED_KEY_ALIAS, null)).getSecretKey();
    }

    private void deleteKeyAliasQuietly(String alias) {
        if (alias == null) return;
        try {
            KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
            keyStore.load(null);
            if (keyStore.containsAlias(alias)) {
                keyStore.deleteEntry(alias);
            }
        } catch (Exception ignored) {
        }
    }

    private boolean isOsScreenLockConfigured() {
        KeyguardManager km = (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE);
        return km != null && km.isDeviceSecure();
    }

    private SecretKey generateHardwareWrapKey(String alias, boolean tryStrongBox, boolean[] strongBoxOut) throws Exception {
        KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
        keyStore.load(null);

        if (keyStore.containsAlias(alias)) {
            return ((KeyStore.SecretKeyEntry) keyStore.getEntry(alias, null)).getSecretKey();
        }

        // Android 12+ KeyStore2 requires an OS screen lock (User ECDH super-key) for setUnlockedDeviceRequired(true).
        boolean useUnlockedRequired = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && isOsScreenLockConfigured();

        if (tryStrongBox && Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            try {
                KeyGenerator sbGen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE);
                KeyGenParameterSpec.Builder sbBuilder = new KeyGenParameterSpec.Builder(
                    alias,
                    KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
                )
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .setUserAuthenticationRequired(false)
                    .setIsStrongBoxBacked(true);
                if (useUnlockedRequired) {
                    sbBuilder.setUnlockedDeviceRequired(true);
                }
                sbGen.init(sbBuilder.build());
                SecretKey key = sbGen.generateKey();
                if (strongBoxOut != null && strongBoxOut.length > 0) strongBoxOut[0] = true;
                return key;
            } catch (StrongBoxUnavailableException ignored) {
                // Fall back to hardware-backed TEE AndroidKeyStore on devices without StrongBox
            } catch (RuntimeException ignored) {
                // Fall back to hardware-backed TEE AndroidKeyStore on OEM KeyStore StrongBox quirks
            }
        }

        try {
            KeyGenerator keyGenerator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES,
                ANDROID_KEYSTORE
            );
            KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(
                alias,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setUserAuthenticationRequired(false);
            if (useUnlockedRequired) {
                builder.setUnlockedDeviceRequired(true);
            }
            keyGenerator.init(builder.build());
            if (strongBoxOut != null && strongBoxOut.length > 0) strongBoxOut[0] = false;
            return keyGenerator.generateKey();
        } catch (RuntimeException ex) {
            if (!useUnlockedRequired) {
                throw ex;
            }
            // Retry inside AndroidKeyStore without unlocked-device super-key if OEM KeyStore2 super-key is unavailable
            KeyGenerator fallbackGen = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES,
                ANDROID_KEYSTORE
            );
            KeyGenParameterSpec fallbackSpec = new KeyGenParameterSpec.Builder(
                alias,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setUserAuthenticationRequired(false)
                .build();
            fallbackGen.init(fallbackSpec);
            if (strongBoxOut != null && strongBoxOut.length > 0) strongBoxOut[0] = false;
            return fallbackGen.generateKey();
        }
    }

    private SecretKey getOrCreateDeviceWrapKey() throws Exception {
        return generateHardwareWrapKey(DEVICE_KEY_ALIAS, true, null);
    }

    private SecretKey getOrCreateVaultPepperWrapKey(boolean[] strongBoxOut) throws Exception {
        return generateHardwareWrapKey(VAULT_PEPPER_KEY_ALIAS, true, strongBoxOut);
    }

    /**
     * Generates or retrieves a hardware-backed non-extractable HmacSHA256 key directly inside
     * AndroidKeyStore (StrongBox when available, falling back to TEE). Key bytes NEVER leave
     * hardware or enter Java/JS memory.
     */
    private SecretKey getOrCreateVaultHmacKey(boolean[] strongBoxOut) throws Exception {
        KeyStore keyStore = KeyStore.getInstance(ANDROID_KEYSTORE);
        keyStore.load(null);

        if (keyStore.containsAlias(VAULT_HMAC_KEY_ALIAS)) {
            if (strongBoxOut != null && strongBoxOut.length > 0) {
                strongBoxOut[0] = getPrefs().getBoolean(PREF_VAULT_HMAC_STRONGBOX, false);
            }
            return ((KeyStore.SecretKeyEntry) keyStore.getEntry(VAULT_HMAC_KEY_ALIAS, null)).getSecretKey();
        }

        boolean useUnlockedRequired = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && isOsScreenLockConfigured();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            try {
                KeyGenerator sbGen = KeyGenerator.getInstance(
                    KeyProperties.KEY_ALGORITHM_HMAC_SHA256,
                    ANDROID_KEYSTORE
                );
                KeyGenParameterSpec.Builder sbBuilder = new KeyGenParameterSpec.Builder(
                    VAULT_HMAC_KEY_ALIAS,
                    KeyProperties.PURPOSE_SIGN
                )
                    .setDigests(KeyProperties.DIGEST_SHA256)
                    .setKeySize(256)
                    .setUserAuthenticationRequired(false)
                    .setIsStrongBoxBacked(true);
                if (useUnlockedRequired) {
                    sbBuilder.setUnlockedDeviceRequired(true);
                }
                sbGen.init(sbBuilder.build());
                SecretKey key = sbGen.generateKey();
                getPrefs().edit().putBoolean(PREF_VAULT_HMAC_STRONGBOX, true).apply();
                if (strongBoxOut != null && strongBoxOut.length > 0) strongBoxOut[0] = true;
                return key;
            } catch (StrongBoxUnavailableException ignored) {
                // Fall back to hardware-backed TEE AndroidKeyStore on devices without StrongBox HMAC
            } catch (RuntimeException ignored) {
                // Fall back to hardware-backed TEE AndroidKeyStore on OEM KeyStore StrongBox quirks
            }
        }

        try {
            KeyGenerator keyGenerator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_HMAC_SHA256,
                ANDROID_KEYSTORE
            );
            KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(
                VAULT_HMAC_KEY_ALIAS,
                KeyProperties.PURPOSE_SIGN
            )
                .setDigests(KeyProperties.DIGEST_SHA256)
                .setKeySize(256)
                .setUserAuthenticationRequired(false);
            if (useUnlockedRequired) {
                builder.setUnlockedDeviceRequired(true);
            }
            keyGenerator.init(builder.build());
            SecretKey key = keyGenerator.generateKey();
            getPrefs().edit().putBoolean(PREF_VAULT_HMAC_STRONGBOX, false).apply();
            if (strongBoxOut != null && strongBoxOut.length > 0) strongBoxOut[0] = false;
            return key;
        } catch (RuntimeException ex) {
            if (!useUnlockedRequired) {
                throw ex;
            }
            KeyGenerator fallbackGen = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_HMAC_SHA256,
                ANDROID_KEYSTORE
            );
            KeyGenParameterSpec fallbackSpec = new KeyGenParameterSpec.Builder(
                VAULT_HMAC_KEY_ALIAS,
                KeyProperties.PURPOSE_SIGN
            )
                .setDigests(KeyProperties.DIGEST_SHA256)
                .setKeySize(256)
                .setUserAuthenticationRequired(false)
                .build();
            fallbackGen.init(fallbackSpec);
            SecretKey key = fallbackGen.generateKey();
            getPrefs().edit().putBoolean(PREF_VAULT_HMAC_STRONGBOX, false).apply();
            if (strongBoxOut != null && strongBoxOut.length > 0) strongBoxOut[0] = false;
            return key;
        }
    }

    private static byte[] decodeHexStrict(String hex) {
        int len = hex.length();
        byte[] out = new byte[len / 2];
        for (int i = 0; i < out.length; i++) {
            int hi = Character.digit(hex.charAt(i * 2), 16);
            int lo = Character.digit(hex.charAt(i * 2 + 1), 16);
            if (hi < 0 || lo < 0) {
                Arrays.fill(out, (byte) 0);
                throw new IllegalArgumentException("Invalid hex input");
            }
            out[i] = (byte) ((hi << 4) | lo);
        }
        return out;
    }

    private static String encodeHexLower(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) {
            sb.append(String.format(Locale.US, "%02x", b));
        }
        return sb.toString();
    }

    private void clearBioState() {
        getPrefs().edit()
            .remove(PREF_BIO_CT)
            .remove(PREF_BIO_IV)
            .remove(PREF_BIO_KEY_ALIAS)
            .remove(PREF_BIO_MODE)
            .remove(PREF_BIO_ALLOW_DEVICE_CRED)
            .remove(PREF_BIO_ENROLLED_AT)
            .apply();
        deleteKeyAliasQuietly(BIO_KEY_ALIAS);
        deleteKeyAliasQuietly(BIO_KEY_ALIAS_ALT);
        deleteKeyAliasQuietly(LEGACY_CRED_KEY_ALIAS);
    }

    @PluginMethod
    public void isBiometricAvailable(PluginCall call) {
        boolean strong = isStrongBiometricAvailable();
        boolean deviceCred = isDeviceCredentialAvailable();
        JSObject ret = new JSObject();
        ret.put("available", strong || deviceCred);
        ret.put("strongBiometric", strong);
        ret.put("deviceCredential", deviceCred);
        call.resolve(ret);
    }

    @PluginMethod
    public void isBiometricEnrolled(PluginCall call) {
        SharedPreferences prefs = getPrefs();
        boolean enrolled = prefs.contains(PREF_BIO_CT) && prefs.contains(PREF_BIO_IV);
        JSObject ret = new JSObject();
        ret.put("enrolled", enrolled);
        ret.put("enrolledAt", prefs.getString(PREF_BIO_ENROLLED_AT, ""));
        ret.put("mode", prefs.getString(PREF_BIO_MODE, "keystore_auth"));
        call.resolve(ret);
    }

    @PluginMethod
    public void enrollBiometricPin(PluginCall call) {
        String pin = call.getString("pin");
        if (pin == null || pin.isEmpty()) {
            JSObject ret = new JSObject();
            ret.put("success", false);
            call.resolve(ret);
            return;
        }

        if (!(getActivity() instanceof FragmentActivity)) {
            JSObject ret = new JSObject();
            ret.put("success", false);
            call.resolve(ret);
            return;
        }

        String title = call.getString("title", "생체인증 등록");
        String subtitle = call.getString("subtitle", "지문 또는 생체정보로 앱 잠금을 안전하게 보호합니다.");
        String negativeButtonText = call.getString("negativeButtonText", "취소");
        boolean allowDeviceCredential = Boolean.TRUE.equals(call.getBoolean("allowDeviceCredential", false));

        // Use pure BIOMETRIC_STRONG for standard app-PIN users even on API 30+, keeping DEVICE_CREDENTIAL strictly opt-in
        boolean canUseKeystoreCrypto = isStrongBiometricAvailable()
            || (allowDeviceCredential && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R);
        if (canUseKeystoreCrypto) {
            final String currentAlias = getPrefs().getString(PREF_BIO_KEY_ALIAS, BIO_KEY_ALIAS);
            final boolean hasExisting = getPrefs().contains(PREF_BIO_CT);
            final String targetAlias = hasExisting
                ? (BIO_KEY_ALIAS.equals(currentAlias) ? BIO_KEY_ALIAS_ALT : BIO_KEY_ALIAS)
                : BIO_KEY_ALIAS;
            try {
                SecretKey key = getOrCreateBioKey(targetAlias, true, allowDeviceCredential);
                Cipher cipher = Cipher.getInstance(TRANSFORMATION);
                cipher.init(Cipher.ENCRYPT_MODE, key);

                FragmentActivity activity = (FragmentActivity) getActivity();
                activity.runOnUiThread(() -> {
                    Executor executor = ContextCompat.getMainExecutor(getContext());
                    BiometricPrompt prompt = new BiometricPrompt(
                        activity,
                        executor,
                        new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                                super.onAuthenticationSucceeded(result);
                                try {
                                    Cipher authCipher = result.getCryptoObject() != null
                                        ? result.getCryptoObject().getCipher()
                                        : null;
                                    if (authCipher == null) {
                                        deleteKeyAliasQuietly(targetAlias);
                                        JSObject ret = new JSObject();
                                        ret.put("success", false);
                                        call.resolve(ret);
                                        return;
                                    }

                                    byte[] pinBytes = pin.getBytes(StandardCharsets.UTF_8);
                                    byte[] encrypted;
                                    try {
                                        encrypted = authCipher.doFinal(pinBytes);
                                    } finally {
                                        Arrays.fill(pinBytes, (byte) 0);
                                    }
                                    byte[] iv = authCipher.getIV();

                                    getPrefs().edit()
                                        .putString(PREF_BIO_CT, Base64.encodeToString(encrypted, Base64.NO_WRAP))
                                        .putString(PREF_BIO_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
                                        .putString(PREF_BIO_KEY_ALIAS, targetAlias)
                                        .putString(PREF_BIO_MODE, "keystore_auth")
                                        .putBoolean(PREF_BIO_ALLOW_DEVICE_CRED, allowDeviceCredential)
                                        .putString(PREF_BIO_ENROLLED_AT, String.valueOf(System.currentTimeMillis()))
                                        .apply();

                                    if (!targetAlias.equals(currentAlias)) {
                                        deleteKeyAliasQuietly(currentAlias);
                                    }

                                    JSObject ret = new JSObject();
                                    ret.put("success", true);
                                    call.resolve(ret);
                                } catch (Exception e) {
                                    deleteKeyAliasQuietly(targetAlias);
                                    JSObject ret = new JSObject();
                                    ret.put("success", false);
                                    call.resolve(ret);
                                }
                            }

                            @Override
                            public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                                super.onAuthenticationError(errorCode, errString);
                                // Clean up only the pending key; preserve existing enrollment if cancelled
                                deleteKeyAliasQuietly(targetAlias);
                                JSObject ret = new JSObject();
                                ret.put("success", false);
                                ret.put("errorCode", errorCode);
                                call.resolve(ret);
                            }
                        }
                    );

                    BiometricPrompt.PromptInfo.Builder promptBuilder = new BiometricPrompt.PromptInfo.Builder()
                        .setTitle(title)
                        .setSubtitle(subtitle);

                    configurePromptAuthenticators(promptBuilder, allowDeviceCredential, negativeButtonText);

                    prompt.authenticate(promptBuilder.build(), new BiometricPrompt.CryptoObject(cipher));
                });
                return;
            } catch (Exception e) {
                deleteKeyAliasQuietly(targetAlias);
                JSObject ret = new JSObject();
                ret.put("success", false);
                call.resolve(ret);
                return;
            }
        }

        // API 24-29 without strong biometric: fall back to OS ConfirmDeviceCredential only when OS credential lock is requested
        KeyguardManager km = allowDeviceCredential
            ? (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE)
            : null;
        if (km != null && km.isDeviceSecure()) {
            @SuppressWarnings("deprecation")
            Intent intent = km.createConfirmDeviceCredentialIntent(title, subtitle);
            if (intent != null) {
                startActivityForResult(call, intent, "onLegacyEnrollCredentialResult");
                return;
            }
        }

        JSObject ret = new JSObject();
        ret.put("success", false);
        call.resolve(ret);
    }

    @ActivityCallback
    private void onLegacyEnrollCredentialResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK) {
            JSObject ret = new JSObject();
            ret.put("success", false);
            call.resolve(ret);
            return;
        }
        String pin = call.getString("pin");
        if (pin == null || pin.isEmpty()) {
            JSObject ret = new JSObject();
            ret.put("success", false);
            call.resolve(ret);
            return;
        }
        try {
            SecretKey legacyKey = getOrCreateLegacyCredentialKey(true);
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, legacyKey);
            byte[] pinBytes = pin.getBytes(StandardCharsets.UTF_8);
            byte[] encrypted;
            try {
                encrypted = cipher.doFinal(pinBytes);
            } finally {
                Arrays.fill(pinBytes, (byte) 0);
            }
            byte[] iv = cipher.getIV();

            getPrefs().edit()
                .putString(PREF_BIO_CT, Base64.encodeToString(encrypted, Base64.NO_WRAP))
                .putString(PREF_BIO_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
                .putString(PREF_BIO_KEY_ALIAS, LEGACY_CRED_KEY_ALIAS)
                .putString(PREF_BIO_MODE, "legacy_keyguard")
                .putBoolean(PREF_BIO_ALLOW_DEVICE_CRED, true)
                .putString(PREF_BIO_ENROLLED_AT, String.valueOf(System.currentTimeMillis()))
                .apply();

            JSObject ret = new JSObject();
            ret.put("success", true);
            call.resolve(ret);
        } catch (Exception e) {
            clearBioState();
            JSObject ret = new JSObject();
            ret.put("success", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void authenticateBiometricPin(PluginCall call) {
        SharedPreferences prefs = getPrefs();
        String ctB64 = prefs.getString(PREF_BIO_CT, null);
        String ivB64 = prefs.getString(PREF_BIO_IV, null);
        String mode = prefs.getString(PREF_BIO_MODE, "keystore_auth");

        if (ctB64 == null || ivB64 == null || !(getActivity() instanceof FragmentActivity)) {
            JSObject ret = new JSObject();
            ret.put("success", false);
            call.resolve(ret);
            return;
        }

        String title = call.getString("title", "생체인증 잠금 해제");
        String subtitle = call.getString("subtitle", "건강 데이터 접근을 위해 본인 인증이 필요합니다.");
        String negativeButtonText = call.getString("negativeButtonText", "6자리 PIN 입력");
        // Strictly bind allowDeviceCredential to the mode recorded at enrollment time
        boolean allowDeviceCredential = prefs.getBoolean(PREF_BIO_ALLOW_DEVICE_CRED, false);

        if ("legacy_keyguard".equals(mode)) {
            KeyguardManager km = allowDeviceCredential
                ? (KeyguardManager) getContext().getSystemService(Context.KEYGUARD_SERVICE)
                : null;
            if (km != null && km.isDeviceSecure()) {
                @SuppressWarnings("deprecation")
                Intent intent = km.createConfirmDeviceCredentialIntent(title, subtitle);
                if (intent != null) {
                    startActivityForResult(call, intent, "onLegacyAuthCredentialResult");
                    return;
                }
            }
            JSObject ret = new JSObject();
            ret.put("success", false);
            call.resolve(ret);
            return;
        }

        try {
            String activeAlias = prefs.getString(PREF_BIO_KEY_ALIAS, BIO_KEY_ALIAS);
            SecretKey key = getOrCreateBioKey(activeAlias, false, allowDeviceCredential);
            byte[] iv = Base64.decode(ivB64, Base64.NO_WRAP);
            byte[] ct = Base64.decode(ctB64, Base64.NO_WRAP);

            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, iv));

            FragmentActivity activity = (FragmentActivity) getActivity();
            activity.runOnUiThread(() -> {
                Executor executor = ContextCompat.getMainExecutor(getContext());
                BiometricPrompt prompt = new BiometricPrompt(
                    activity,
                    executor,
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                            super.onAuthenticationSucceeded(result);
                            try {
                                Cipher authCipher = result.getCryptoObject() != null
                                    ? result.getCryptoObject().getCipher()
                                    : null;
                                if (authCipher == null) {
                                    JSObject ret = new JSObject();
                                    ret.put("success", false);
                                    call.resolve(ret);
                                    return;
                                }

                                byte[] plainBytes = authCipher.doFinal(ct);
                                String pin = new String(plainBytes, StandardCharsets.UTF_8);
                                Arrays.fill(plainBytes, (byte) 0);

                                JSObject ret = new JSObject();
                                ret.put("success", true);
                                ret.put("pin", pin);
                                call.resolve(ret);
                            } catch (Exception e) {
                                JSObject ret = new JSObject();
                                ret.put("success", false);
                                call.resolve(ret);
                            }
                        }

                        @Override
                        public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                            super.onAuthenticationError(errorCode, errString);
                            JSObject ret = new JSObject();
                            ret.put("success", false);
                            ret.put("errorCode", errorCode);
                            call.resolve(ret);
                        }
                    }
                );

                BiometricPrompt.PromptInfo.Builder promptBuilder = new BiometricPrompt.PromptInfo.Builder()
                    .setTitle(title)
                    .setSubtitle(subtitle);

                configurePromptAuthenticators(promptBuilder, allowDeviceCredential, negativeButtonText);

                prompt.authenticate(promptBuilder.build(), new BiometricPrompt.CryptoObject(cipher));
            });
        } catch (KeyPermanentlyInvalidatedException invalidEx) {
            clearBioState();
            JSObject ret = new JSObject();
            ret.put("success", false);
            ret.put("invalidated", true);
            call.resolve(ret);
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("success", false);
            call.resolve(ret);
        }
    }

    @ActivityCallback
    private void onLegacyAuthCredentialResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK) {
            JSObject ret = new JSObject();
            ret.put("success", false);
            call.resolve(ret);
            return;
        }
        SharedPreferences prefs = getPrefs();
        String ctB64 = prefs.getString(PREF_BIO_CT, null);
        String ivB64 = prefs.getString(PREF_BIO_IV, null);
        if (ctB64 == null || ivB64 == null) {
            JSObject ret = new JSObject();
            ret.put("success", false);
            call.resolve(ret);
            return;
        }
        try {
            SecretKey legacyKey = getOrCreateLegacyCredentialKey(false);
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(
                Cipher.DECRYPT_MODE,
                legacyKey,
                new GCMParameterSpec(GCM_TAG_BITS, Base64.decode(ivB64, Base64.NO_WRAP))
            );
            byte[] plain = cipher.doFinal(Base64.decode(ctB64, Base64.NO_WRAP));
            String pin = new String(plain, StandardCharsets.UTF_8);
            Arrays.fill(plain, (byte) 0);
            JSObject ret = new JSObject();
            ret.put("success", true);
            ret.put("pin", pin);
            call.resolve(ret);
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("success", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void clearBiometricPin(PluginCall call) {
        clearBioState();
        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void getOrCreateDeviceMasterKeyHex(PluginCall call) {
        try {
            SharedPreferences prefs = getPrefs();
            SecretKey wrapKey = getOrCreateDeviceWrapKey();
            String ctB64 = prefs.getString(PREF_DEVICE_KEY_CT, null);
            String ivB64 = prefs.getString(PREF_DEVICE_KEY_IV, null);

            if (ctB64 != null && ivB64 != null) {
                Cipher cipher = Cipher.getInstance(TRANSFORMATION);
                cipher.init(
                    Cipher.DECRYPT_MODE,
                    wrapKey,
                    new GCMParameterSpec(GCM_TAG_BITS, Base64.decode(ivB64, Base64.NO_WRAP))
                );
                byte[] plain = cipher.doFinal(Base64.decode(ctB64, Base64.NO_WRAP));
                String hexKey = new String(plain, StandardCharsets.UTF_8);
                Arrays.fill(plain, (byte) 0);
                JSObject ret = new JSObject();
                ret.put("hexKey", hexKey);
                call.resolve(ret);
                return;
            }

            // Migrate pre-upgrade key into AndroidKeyStore once if provided, otherwise generate new 256-bit random key
            String migrateHex = call.getString("migrateHexKey");
            String hexKey;
            if (migrateHex != null && migrateHex.matches("^[0-9a-fA-F]{64}$")) {
                hexKey = migrateHex;
            } else {
                byte[] rawBytes = new byte[32];
                new SecureRandom().nextBytes(rawBytes);
                StringBuilder sb = new StringBuilder(64);
                for (byte b : rawBytes) {
                    sb.append(String.format("%02x", b));
                }
                Arrays.fill(rawBytes, (byte) 0);
                hexKey = sb.toString();
            }

            byte[] hexBytes = hexKey.getBytes(StandardCharsets.UTF_8);
            byte[] encrypted;
            byte[] iv;
            try {
                Cipher cipher = Cipher.getInstance(TRANSFORMATION);
                cipher.init(Cipher.ENCRYPT_MODE, wrapKey);
                encrypted = cipher.doFinal(hexBytes);
                iv = cipher.getIV();
            } finally {
                Arrays.fill(hexBytes, (byte) 0);
            }

            prefs.edit()
                .putString(PREF_DEVICE_KEY_CT, Base64.encodeToString(encrypted, Base64.NO_WRAP))
                .putString(PREF_DEVICE_KEY_IV, Base64.encodeToString(iv, Base64.NO_WRAP))
                .apply();

            JSObject ret = new JSObject();
            ret.put("hexKey", hexKey);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("AndroidKeyStore device key error", e);
        }
    }

    /**
     * Hardware-delegated HMAC-SHA256 inside StrongBox / TEE AndroidKeyStore.
     * Receives a 64-char hex domain-separated pre-hash and returns HMAC(hwKey, input)
     * without ever exposing the underlying 256-bit hardware secret to Java or WebView JS memory.
     */
    @PluginMethod
    public void deriveVaultHmacHex(PluginCall call) {
        SharedPreferences prefs = getPrefs();
        long lockoutRemaining = computeRemainingLockoutMs(
            prefs,
            PREF_LOCK_ELAPSED_UNTIL,
            PREF_LOCK_WALL_UNTIL,
            PREF_LOCK_BOOT_COUNT,
            PIN_MAX_LOCKOUT_MS
        );
        if (lockoutRemaining > 0L) {
            call.reject("PIN lockout active (" + lockoutRemaining + "ms remaining)");
            return;
        }
        synchronized (this) {
            long nowElapsed = SystemClock.elapsedRealtime();
            if (hmacWindowStartElapsed == 0L || (nowElapsed - hmacWindowStartElapsed) >= HMAC_RATE_WINDOW_MS) {
                hmacWindowStartElapsed = nowElapsed;
                hmacWindowCallCount = 0;
            }
            if (hmacWindowCallCount >= HMAC_MAX_CALLS_PER_WINDOW) {
                call.reject("Hardware HMAC rate limit exceeded");
                return;
            }
            hmacWindowCallCount++;
        }
        String inputHex = call.getString("inputHex");
        if (inputHex == null || !inputHex.matches("^[0-9a-fA-F]{64}$")) {
            call.reject("Invalid 256-bit hex input for hardware HMAC");
            return;
        }
        byte[] inputBytes = null;
        byte[] tag = null;
        try {
            boolean[] strongBoxOut = new boolean[] { false };
            SecretKey hmacKey = getOrCreateVaultHmacKey(strongBoxOut);
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(hmacKey);
            inputBytes = decodeHexStrict(inputHex);
            tag = mac.doFinal(inputBytes);
            String hmacHex = encodeHexLower(tag);
            String securityLevel = inspectSecretKeySecurityLevel(hmacKey, strongBoxOut[0]);
            boolean realHardwareBacked =
                "strongbox".equals(securityLevel)
                    || "tee".equals(securityLevel)
                    || "hardware_unknown".equals(securityLevel);

            JSObject ret = new JSObject();
            ret.put("hmacHex", hmacHex);
            ret.put("hardwareBacked", realHardwareBacked);
            ret.put("strongBox", "strongbox".equals(securityLevel));
            ret.put("securityLevel", securityLevel);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("AndroidKeyStore hardware HMAC error", e);
        } finally {
            if (inputBytes != null) Arrays.fill(inputBytes, (byte) 0);
            if (tag != null) Arrays.fill(tag, (byte) 0);
        }
    }

    /**
     * Read-only legacy migration accessor: returns the pre-v3.0.1 wrapped pepper ONLY if already
     * present on disk, and NEVER creates a new plaintext-exportable pepper.
     */
    @PluginMethod
    public void getLegacyVaultPepperHexIfPresent(PluginCall call) {
        try {
            SharedPreferences prefs = getPrefs();
            String ctB64 = prefs.getString(PREF_VAULT_PEPPER_CT, null);
            String ivB64 = prefs.getString(PREF_VAULT_PEPPER_IV, null);
            if (ctB64 == null || ivB64 == null) {
                JSObject ret = new JSObject();
                ret.put("present", false);
                call.resolve(ret);
                return;
            }
            SecretKey wrapKey = getOrCreateVaultPepperWrapKey(null);
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(
                Cipher.DECRYPT_MODE,
                wrapKey,
                new GCMParameterSpec(GCM_TAG_BITS, Base64.decode(ivB64, Base64.NO_WRAP))
            );
            byte[] plain = cipher.doFinal(Base64.decode(ctB64, Base64.NO_WRAP));
            String hexPepper = new String(plain, StandardCharsets.UTF_8);
            Arrays.fill(plain, (byte) 0);
            JSObject ret = new JSObject();
            ret.put("present", true);
            ret.put("hexPepper", hexPepper);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("AndroidKeyStore legacy vault pepper read error", e);
        }
    }

    /**
     * Permanently deletes the legacy v3.0.0 wrapped pepper and its KeyStore wrapping key
     * once vault records have been migrated to hardware-delegated HmacSHA256.
     */
    @PluginMethod
    public void clearLegacyVaultPepper(PluginCall call) {
        getPrefs().edit()
            .remove(PREF_VAULT_PEPPER_CT)
            .remove(PREF_VAULT_PEPPER_IV)
            .remove(PREF_VAULT_PEPPER_STRONGBOX)
            .apply();
        deleteKeyAliasQuietly(VAULT_PEPPER_KEY_ALIAS);
        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    private int getCurrentBootCount() {
        try {
            return Settings.Global.getInt(getContext().getContentResolver(), Settings.Global.BOOT_COUNT, -1);
        } catch (Exception ignored) {
            return -1;
        }
    }

    private long computeRemainingLockoutMs(
        SharedPreferences prefs,
        String elapsedKey,
        String wallKey,
        String bootCountKey,
        long maxLockoutMs
    ) {
        long elapsedUntil = prefs.getLong(elapsedKey, 0L);
        long wallUntil = prefs.getLong(wallKey, 0L);
        int storedBootCount = prefs.getInt(bootCountKey, -1);
        int currentBootCount = getCurrentBootCount();
        long nowElapsed = SystemClock.elapsedRealtime();
        long nowWall = System.currentTimeMillis();

        boolean sameBoot = storedBootCount >= 0 && currentBootCount >= 0 && storedBootCount == currentBootCount;
        long remElapsed = (sameBoot && elapsedUntil > 0L && nowElapsed < elapsedUntil)
            ? Math.min(elapsedUntil - nowElapsed, maxLockoutMs)
            : 0L;
        long remWall = (wallUntil > 0L && nowWall < wallUntil)
            ? Math.min(wallUntil - nowWall, maxLockoutMs)
            : 0L;
        long remaining = Math.max(remElapsed, remWall);

        if (remaining == 0L && (elapsedUntil > 0L || wallUntil > 0L || storedBootCount >= 0)) {
            prefs.edit()
                .remove(elapsedKey)
                .remove(wallKey)
                .remove(bootCountKey)
                .apply();
        }
        return remaining;
    }

    private void handleCheckLockout(
        PluginCall call,
        String failedKey,
        String consecutiveKey,
        String elapsedKey,
        String wallKey,
        String bootCountKey
    ) {
        SharedPreferences prefs = getPrefs();
        long remaining = computeRemainingLockoutMs(prefs, elapsedKey, wallKey, bootCountKey, PIN_MAX_LOCKOUT_MS);
        JSObject ret = new JSObject();
        ret.put("isLocked", remaining > 0L);
        ret.put("remainingMs", remaining);
        ret.put("failedAttempts", prefs.getInt(failedKey, 0));
        ret.put("consecutiveLockouts", prefs.getInt(consecutiveKey, 0));
        call.resolve(ret);
    }

    private void handleRecordFailure(
        PluginCall call,
        String failedKey,
        String consecutiveKey,
        String elapsedKey,
        String wallKey,
        String bootCountKey
    ) {
        SharedPreferences prefs = getPrefs();
        long existing = computeRemainingLockoutMs(prefs, elapsedKey, wallKey, bootCountKey, PIN_MAX_LOCKOUT_MS);
        if (existing > 0L) {
            JSObject ret = new JSObject();
            ret.put("isLocked", true);
            ret.put("lockoutMs", existing);
            ret.put("remainingAttempts", 0);
            call.resolve(ret);
            return;
        }

        int failed = prefs.getInt(failedKey, 0) + 1;
        if (failed >= PIN_MAX_ATTEMPTS) {
            int consecutive = prefs.getInt(consecutiveKey, 0) + 1;
            long multiplier = 1L << Math.min(consecutive - 1, 6);
            long durationMs = Math.min(PIN_BASE_LOCKOUT_MS * multiplier, PIN_MAX_LOCKOUT_MS);
            prefs.edit()
                .putInt(failedKey, 0)
                .putInt(consecutiveKey, consecutive)
                .putLong(elapsedKey, SystemClock.elapsedRealtime() + durationMs)
                .putLong(wallKey, System.currentTimeMillis() + durationMs)
                .putInt(bootCountKey, getCurrentBootCount())
                .apply();
            JSObject ret = new JSObject();
            ret.put("isLocked", true);
            ret.put("lockoutMs", durationMs);
            ret.put("remainingAttempts", 0);
            call.resolve(ret);
            return;
        }

        prefs.edit().putInt(failedKey, failed).apply();
        JSObject ret = new JSObject();
        ret.put("isLocked", false);
        ret.put("lockoutMs", 0L);
        ret.put("remainingAttempts", Math.max(0, PIN_MAX_ATTEMPTS - failed));
        call.resolve(ret);
    }

    private void handleResetLockout(
        PluginCall call,
        String failedKey,
        String consecutiveKey,
        String elapsedKey,
        String wallKey,
        String bootCountKey
    ) {
        SharedPreferences prefs = getPrefs();
        long activeRemaining = computeRemainingLockoutMs(prefs, elapsedKey, wallKey, bootCountKey, PIN_MAX_LOCKOUT_MS);
        if (activeRemaining > 0L) {
            call.reject("Cannot reset active lockout (" + activeRemaining + "ms remaining)");
            return;
        }
        prefs.edit()
            .remove(failedKey)
            .remove(consecutiveKey)
            .remove(elapsedKey)
            .remove(wallKey)
            .remove(bootCountKey)
            .apply();
        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void checkPinLockout(PluginCall call) {
        handleCheckLockout(call, PREF_LOCK_FAILED, PREF_LOCK_CONSECUTIVE, PREF_LOCK_ELAPSED_UNTIL, PREF_LOCK_WALL_UNTIL, PREF_LOCK_BOOT_COUNT);
    }

    @PluginMethod
    public void recordPinFailure(PluginCall call) {
        handleRecordFailure(call, PREF_LOCK_FAILED, PREF_LOCK_CONSECUTIVE, PREF_LOCK_ELAPSED_UNTIL, PREF_LOCK_WALL_UNTIL, PREF_LOCK_BOOT_COUNT);
    }

    @PluginMethod
    public void resetPinLockout(PluginCall call) {
        handleResetLockout(call, PREF_LOCK_FAILED, PREF_LOCK_CONSECUTIVE, PREF_LOCK_ELAPSED_UNTIL, PREF_LOCK_WALL_UNTIL, PREF_LOCK_BOOT_COUNT);
    }

    @PluginMethod
    public void checkTotpLockout(PluginCall call) {
        handleCheckLockout(call, PREF_TOTP_LOCK_FAILED, PREF_TOTP_LOCK_CONSECUTIVE, PREF_TOTP_LOCK_ELAPSED_UNTIL, PREF_TOTP_LOCK_WALL_UNTIL, PREF_TOTP_LOCK_BOOT_COUNT);
    }

    @PluginMethod
    public void recordTotpFailure(PluginCall call) {
        handleRecordFailure(call, PREF_TOTP_LOCK_FAILED, PREF_TOTP_LOCK_CONSECUTIVE, PREF_TOTP_LOCK_ELAPSED_UNTIL, PREF_TOTP_LOCK_WALL_UNTIL, PREF_TOTP_LOCK_BOOT_COUNT);
    }

    @PluginMethod
    public void resetTotpLockout(PluginCall call) {
        handleResetLockout(call, PREF_TOTP_LOCK_FAILED, PREF_TOTP_LOCK_CONSECUTIVE, PREF_TOTP_LOCK_ELAPSED_UNTIL, PREF_TOTP_LOCK_WALL_UNTIL, PREF_TOTP_LOCK_BOOT_COUNT);
    }

    /**
     * Copies sensitive clinical/2FA text with Android 13+ ClipDescription.EXTRA_IS_SENSITIVE = true
     * so OS clipboard previews and keyboard histories hide the value, and schedules a native
     * main-thread clear that executes reliably even after the app is backgrounded.
     */
    @PluginMethod
    public void copySensitiveToClipboard(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            JSObject ret = new JSObject();
            ret.put("success", false);
            ret.put("sensitiveMarked", false);
            call.resolve(ret);
            return;
        }
        String label = call.getString("label", "Bignal Sensitive");
        long ttlMs = Math.max(5_000L, Math.min(300_000L, call.getInt("ttlMs", 60_000).longValue()));

        ClipboardManager cm = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
        if (cm == null) {
            JSObject ret = new JSObject();
            ret.put("success", false);
            ret.put("sensitiveMarked", false);
            call.resolve(ret);
            return;
        }

        ClipData clip = ClipData.newPlainText(label, text);
        boolean markedSensitive = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            PersistableBundle extras = new PersistableBundle();
            extras.putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true);
            clip.getDescription().setExtras(extras);
            markedSensitive = true;
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            PersistableBundle extras = new PersistableBundle();
            extras.putBoolean("android.content.extra.IS_SENSITIVE", true);
            clip.getDescription().setExtras(extras);
            markedSensitive = true;
        }

        cm.setPrimaryClip(clip);

        if (pendingClipboardClear != null) {
            clipboardHandler.removeCallbacks(pendingClipboardClear);
        }
        pendingClipboardClear = () -> {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    cm.clearPrimaryClip();
                } else {
                    cm.setPrimaryClip(ClipData.newPlainText("", ""));
                }
            } catch (Exception ignored) {
            }
        };
        clipboardHandler.postDelayed(pendingClipboardClear, ttlMs);

        JSObject ret = new JSObject();
        ret.put("success", true);
        ret.put("sensitiveMarked", markedSensitive);
        call.resolve(ret);
    }

    @PluginMethod
    public void clearAllHardwareSecrets(PluginCall call) {
        clearBioState();
        getPrefs().edit().clear().apply();
        deleteKeyAliasQuietly(DEVICE_KEY_ALIAS);
        deleteKeyAliasQuietly(VAULT_PEPPER_KEY_ALIAS);
        deleteKeyAliasQuietly(VAULT_HMAC_KEY_ALIAS);
        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void checkDeviceIntegrity(PluginCall call) {
        SecurityCheck.Result result = SecurityCheck.assessDevice(getContext());
        JSObject ret = new JSObject();
        ret.put("secure", result.secure);
        ret.put("rooted", result.rooted);
        ret.put("hooked", result.hooked);
        ret.put("debuggerAttached", result.debuggerAttached);
        ret.put("reason", result.reason);
        call.resolve(ret);
    }

    @PluginMethod
    public void clearWebViewMemory(PluginCall call) {
        Activity activity = getActivity();
        if (activity != null && getBridge() != null && getBridge().getWebView() != null) {
            activity.runOnUiThread(() -> {
                try {
                    getBridge().getWebView().clearCache(true);
                    getBridge().getWebView().clearFormData();
                    getBridge().getWebView().clearHistory();
                } catch (Exception ignored) {
                }
            });
        }
        try {
            File cacheDir = getContext().getCacheDir();
            if (cacheDir != null && cacheDir.isDirectory()) {
                File[] files = cacheDir.listFiles();
                if (files != null) {
                    for (File f : files) {
                        if (f.isFile()) {
                            String lower = f.getName().toLowerCase(Locale.US);
                            if (lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".png") || lower.endsWith(".webp")) {
                                //noinspection ResultOfMethodCallIgnored
                                f.delete();
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }
        JSObject ret = new JSObject();
        ret.put("success", true);
        call.resolve(ret);
    }

    /**
     * Queries the actual AndroidKeyStore KeyInfo security level (StrongBox / TEE / Software)
     * rather than assuming every AndroidKeyStore key is hardware-backed (e.g. software emulators).
     */
    @SuppressWarnings("deprecation")
    private String inspectSecretKeySecurityLevel(SecretKey key, boolean hintedStrongBox) {
        if (key == null) return "unknown";
        try {
            SecretKeyFactory factory = SecretKeyFactory.getInstance(key.getAlgorithm(), ANDROID_KEYSTORE);
            KeyInfo keyInfo = (KeyInfo) factory.getKeySpec(key, KeyInfo.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                int level = keyInfo.getSecurityLevel();
                if (level == KeyProperties.SECURITY_LEVEL_STRONGBOX) return "strongbox";
                if (level == KeyProperties.SECURITY_LEVEL_TRUSTED_ENVIRONMENT) return "tee";
                if (level == KeyProperties.SECURITY_LEVEL_SOFTWARE) return "software";
                if (level == KeyProperties.SECURITY_LEVEL_UNKNOWN_SECURE) return "hardware_unknown";
                return "unknown";
            }
            if (keyInfo.isInsideSecureHardware()) {
                return hintedStrongBox ? "strongbox" : "tee";
            }
            return "software";
        } catch (Exception ignored) {
            return "unknown";
        }
    }

    @PluginMethod
    public void getKeySecurityInfo(PluginCall call) {
        try {
            KeyStore ks = KeyStore.getInstance(ANDROID_KEYSTORE);
            ks.load(null);
            String alias = ks.containsAlias(VAULT_HMAC_KEY_ALIAS)
                ? VAULT_HMAC_KEY_ALIAS
                : (ks.containsAlias(DEVICE_KEY_ALIAS) ? DEVICE_KEY_ALIAS : null);
            JSObject ret = new JSObject();
            if (alias == null) {
                ret.put("exists", false);
                ret.put("securityLevel", "none");
                ret.put("hardwareBacked", false);
                call.resolve(ret);
                return;
            }
            SecretKey key = ((KeyStore.SecretKeyEntry) ks.getEntry(alias, null)).getSecretKey();
            boolean hintedStrongBox = getPrefs().getBoolean(PREF_VAULT_HMAC_STRONGBOX, false);
            String level = inspectSecretKeySecurityLevel(key, hintedStrongBox);
            boolean hwBacked =
                "strongbox".equals(level)
                    || "tee".equals(level)
                    || "hardware_unknown".equals(level);
            ret.put("exists", true);
            ret.put("alias", alias);
            ret.put("securityLevel", level);
            ret.put("hardwareBacked", hwBacked);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to inspect AndroidKeyStore KeyInfo", e);
        }
    }

    /**
     * Native Storage Access Framework (ACTION_CREATE_DOCUMENT) file saver so Android WebView
     * exports (.age, .age.txt, .json, .csv) actually write to user-chosen storage without needing
     * legacy storage permissions, and only report success after the OutputStream write completes.
     */
    @PluginMethod
    public void saveDocument(PluginCall call) {
        String rawName = call.getString("fileName", "body-signal-export.bin");
        String safeName = rawName
            .replaceAll("[\\\\/:*?\"<>|\\r\\n\\t]", "_")
            .replace("..", "_")
            .trim();
        if (safeName.isEmpty()) {
            safeName = "body-signal-export.bin";
        }
        String mimeType = call.getString("mimeType", "application/octet-stream");
        if (mimeType == null || mimeType.trim().isEmpty()) {
            mimeType = "application/octet-stream";
        }
        String dataBase64 = call.getString("dataBase64");
        if (dataBase64 == null) {
            call.reject("Missing dataBase64 payload");
            return;
        }
        byte[] decoded;
        try {
            decoded = Base64.decode(dataBase64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Invalid base64 payload", e);
            return;
        }
        if (decoded.length > MAX_EXPORT_DOCUMENT_BYTES) {
            Arrays.fill(decoded, (byte) 0);
            call.reject("Export payload exceeds 50MB limit");
            return;
        }

        synchronized (this) {
            if (pendingExportBytes != null) {
                Arrays.fill(pendingExportBytes, (byte) 0);
            }
            pendingExportBytes = decoded;
        }

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, safeName);
        startActivityForResult(call, intent, "handleSaveDocumentResult");
    }

    @ActivityCallback
    private void handleSaveDocumentResult(PluginCall call, ActivityResult result) {
        byte[] bytes;
        synchronized (this) {
            bytes = pendingExportBytes;
            pendingExportBytes = null;
        }
        if (call == null) {
            if (bytes != null) Arrays.fill(bytes, (byte) 0);
            return;
        }
        try {
            if (
                result == null
                    || result.getResultCode() != Activity.RESULT_OK
                    || result.getData() == null
                    || result.getData().getData() == null
            ) {
                JSObject ret = new JSObject();
                ret.put("saved", false);
                ret.put("cancelled", true);
                ret.put("bytesWritten", 0);
                call.resolve(ret);
                return;
            }
            if (bytes == null) {
                call.reject("Export buffer expired before write completed");
                return;
            }
            Uri targetUri = result.getData().getData();
            OutputStream out = null;
            try {
                try {
                    out = getContext().getContentResolver().openOutputStream(targetUri, "wt");
                } catch (Exception ignored) {
                    out = getContext().getContentResolver().openOutputStream(targetUri);
                }
                if (out == null) {
                    call.reject("Unable to open destination file stream");
                    return;
                }
                out.write(bytes);
                out.flush();
            } finally {
                if (out != null) {
                    try {
                        out.close();
                    } catch (Exception ignored) {
                    }
                }
            }

            JSObject ret = new JSObject();
            ret.put("saved", true);
            ret.put("cancelled", false);
            ret.put("bytesWritten", bytes.length);
            ret.put("uri", targetUri.toString());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Failed to save document: " + e.getMessage(), e);
        } finally {
            if (bytes != null) {
                Arrays.fill(bytes, (byte) 0);
            }
        }
    }
}
