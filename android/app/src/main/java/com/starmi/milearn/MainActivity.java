package com.starmi.milearn;

import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Bridge bridge = getBridge();
        if (bridge == null) return;

        WebView webView = bridge.getWebView();
        if (webView == null) return;

        // Older Android System WebView builds miss a few APIs used by the
        // current MiLearn bundle. Install the shim before the live page is
        // loaded. The initial load bypasses the WebView cache so the shim is
        // applied even when an older build of the page was cached before.
        webView.getSettings().setCacheMode(WebSettings.LOAD_NO_CACHE);
        bridge.setWebViewClient(new CompatWebViewClient(bridge, this));
    }

    @Override
    public void onBackPressed() {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }
}
