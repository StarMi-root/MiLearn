package com.starmi.milearn;

import android.content.Context;
import android.net.Uri;
import android.util.Log;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.zip.GZIPInputStream;

/**
 * Adds a tiny compatibility shim to the live page for older Android WebViews.
 *
 * The main document is fetched once by the native layer, a polyfill is
 * inserted before the application module, and the modified HTML is handed
 * back to the WebView. If the fetch fails, returning null lets WebView load
 * the original document unchanged.
 */
public class CompatWebViewClient extends BridgeWebViewClient {
    private static final String TAG = "MiLearnCompat";
    private static final String REMOTE_HOST = "milearn.starmi.cc.cd";

    private final Context context;
    private final String polyfill;

    public CompatWebViewClient(Bridge bridge, Context context) {
        super(bridge);
        this.context = context;
        this.polyfill = readPolyfill(context);
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        WebResourceResponse localResponse = super.shouldInterceptRequest(view, request);
        if (localResponse != null) return localResponse;

        if (request == null || !request.isForMainFrame()) return null;
        if (!"GET".equalsIgnoreCase(request.getMethod())) return null;

        Uri uri = request.getUrl();
        if (uri == null || !REMOTE_HOST.equalsIgnoreCase(uri.getHost())) return null;

        String path = uri.getPath();
        if (path != null && !path.isEmpty() && !"/".equals(path) && !"/index.html".equals(path)) {
            return null;
        }

        if (polyfill.isEmpty()) return null;

        try {
            return fetchAndInject(view, uri.toString());
        } catch (Exception error) {
            Log.w(TAG, "Could not inject the WebView compatibility shim", error);
            return null;
        }
    }

    private WebResourceResponse fetchAndInject(WebView view, String url) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(20000);
        connection.setInstanceFollowRedirects(true);
        connection.setRequestMethod("GET");
        connection.setRequestProperty("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
        connection.setRequestProperty("Accept-Language", "zh-CN,zh;q=0.9,en;q=0.8");
        connection.setRequestProperty("Accept-Encoding", "identity");

        String userAgent = view.getSettings().getUserAgentString();
        if (userAgent != null && !userAgent.isEmpty()) {
            connection.setRequestProperty("User-Agent", userAgent);
        }

        String cookie = CookieManager.getInstance().getCookie(url);
        if (cookie != null && !cookie.isEmpty()) {
            connection.setRequestProperty("Cookie", cookie);
        }

        int statusCode = connection.getResponseCode();
        if (statusCode < 200 || statusCode >= 300) {
            connection.disconnect();
            return null;
        }

        InputStream stream = connection.getInputStream();
        String contentEncoding = connection.getContentEncoding();
        if (contentEncoding != null && contentEncoding.toLowerCase(Locale.US).contains("gzip")) {
            stream = new GZIPInputStream(stream);
        }

        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        try {
            byte[] chunk = new byte[8192];
            int read;
            while ((read = stream.read(chunk)) != -1) {
                buffer.write(chunk, 0, read);
            }
        } finally {
            stream.close();
            connection.disconnect();
        }

        String html = new String(buffer.toByteArray(), StandardCharsets.UTF_8);
        String injected = "<script>" + polyfill + "</script>";

        int headStart = html.toLowerCase(Locale.US).indexOf("<head");
        if (headStart >= 0) {
            int headEnd = html.indexOf('>', headStart);
            if (headEnd >= 0) {
                html = html.substring(0, headEnd + 1) + injected + html.substring(headEnd + 1);
            } else {
                html = injected + html;
            }
        } else {
            html = injected + html;
        }

        Map<String, String> headers = new HashMap<>();
        headers.put("Content-Type", "text/html; charset=utf-8");
        headers.put("Cache-Control", "no-cache, no-store, must-revalidate");
        return new WebResourceResponse(
            "text/html",
            "utf-8",
            200,
            "OK",
            headers,
            new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8))
        );
    }

    public static String readPolyfill(Context context) {
        try (InputStream stream = context.getResources().openRawResource(R.raw.compat_polyfill)) {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[4096];
            int read;
            while ((read = stream.read(chunk)) != -1) {
                buffer.write(chunk, 0, read);
            }
            return new String(buffer.toByteArray(), StandardCharsets.UTF_8);
        } catch (Exception error) {
            Log.w(TAG, "Could not read the WebView compatibility shim", error);
            return "";
        }
    }
}
