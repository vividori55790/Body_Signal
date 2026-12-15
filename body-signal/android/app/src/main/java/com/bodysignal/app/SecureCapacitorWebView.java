package com.bodysignal.app;

import android.content.Context;
import android.os.Build;
import android.util.AttributeSet;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputConnection;
import com.getcapacitor.CapacitorWebView;

/**
 * Hardened CapacitorWebView enforcing Android OS-level privacy boundaries:
 * - Blocks keyboard (IME) personalized learning for clinical notes & medications.
 * - Excludes WebView subtree from Android Autofill services.
 * - Blocks obscured touches (Tapjacking defense against overlay apps).
 * - Marks view subtree as accessibilityDataSensitive on Android 14+ (API 34+).
 */
public class SecureCapacitorWebView extends CapacitorWebView {
    public SecureCapacitorWebView(Context context, AttributeSet attrs) {
        super(context, attrs);
        applyViewHardening();
    }

    private void applyViewHardening() {
        setFilterTouchesWhenObscured(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            setAccessibilityDataSensitive(View.ACCESSIBILITY_DATA_SENSITIVE_YES);
        }
    }

    @Override
    public InputConnection onCreateInputConnection(EditorInfo outAttrs) {
        InputConnection connection = super.onCreateInputConnection(outAttrs);
        if (outAttrs != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            outAttrs.imeOptions |= EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING;
        }
        return connection;
    }
}
