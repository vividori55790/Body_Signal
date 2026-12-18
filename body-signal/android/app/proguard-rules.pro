# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# Preserve only Activity and Capacitor plugin entry points under R8 minification
# (SecurityCheck stays eligible for R8 obfuscation to raise reverse-engineering cost)
-keep public class com.bodysignal.app.MainActivity { *; }
-keep public class com.bodysignal.app.SecureCapacitorWebView {
    public <init>(android.content.Context, android.util.AttributeSet);
}
-keep public class com.bodysignal.app.SecureAuthPlugin {
    public <init>();
    @com.getcapacitor.PluginMethod <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
}
-keepclassmembers class * extends com.getcapacitor.Plugin {
    @com.getcapacitor.PluginMethod <methods>;
    @com.getcapacitor.annotation.ActivityCallback <methods>;
}
-keepattributes *Annotation*

# Strip verbose/debug/info Android Log calls in release builds to avoid Logcat metadata leaks
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
    public static int i(...);
}
