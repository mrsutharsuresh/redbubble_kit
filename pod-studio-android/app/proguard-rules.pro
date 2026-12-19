# POD Studio Android — ProGuard rules (no obfuscation needed for extension WebView bridges)
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
