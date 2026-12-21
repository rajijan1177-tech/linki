package com.linki.app;

import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

  private String allowedHost = "linki-app.ai.studio";

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);

    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
      .setAppearanceLightStatusBars(true);
    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
      .setAppearanceLightNavigationBars(true);

    View root = findViewById(android.R.id.content);
    if (root != null) {
      root.setBackgroundColor(Color.parseColor("#F1F3F6"));
      ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
        Insets bars = insets.getInsets(
          WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
        );
        v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
        return insets;
      });
      ViewCompat.requestApplyInsets(root);
    }

    if (getBridge() != null) {
      String serverUrl = getBridge().getServerUrl();
      if (serverUrl != null) {
        String parsedHost = Uri.parse(serverUrl).getHost();
        if (parsedHost != null && !parsedHost.isEmpty()) {
          allowedHost = parsedHost.toLowerCase();
        }
      }

      WebView webView = getBridge().getWebView();
      if (webView != null) {
        webView.addJavascriptInterface(new LinkiAndroidBridge(), "LinkiAndroid");
      }
    }
  }

  @Override
  public void onResume() {
    super.onResume();
    if (LinkiBrowserActivity.hasPendingCapture() && getBridge() != null && getBridge().getWebView() != null) {
      WebView webView = getBridge().getWebView();
      webView.post(() -> {
        if (isAllowedHost(webView.getUrl())) {
          webView.evaluateJavascript(
            "window.dispatchEvent(new CustomEvent('linki-native-capture'));",
            null
          );
        }
      });
    }
  }

  private boolean isAllowedHost(String url) {
    if (url == null) return false;
    try {
      String host = Uri.parse(url).getHost();
      return host != null && host.toLowerCase().equals(allowedHost);
    } catch (Exception ignored) {
      return false;
    }
  }

  public final class LinkiAndroidBridge {

    @JavascriptInterface
    public boolean isNativeBrowser() {
      return true;
    }

    @JavascriptInterface
    public void openBrowser(String rawUrl) {
      runOnUiThread(() -> {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null || !isAllowedHost(webView.getUrl())) {
          return;
        }
        String candidate = rawUrl == null ? "" : rawUrl.trim();
        if (!(candidate.startsWith("https://") || candidate.startsWith("http://"))) {
          candidate = "https://duckduckgo.com";
        }
        Intent intent = new Intent(MainActivity.this, LinkiBrowserActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        intent.putExtra(LinkiBrowserActivity.EXTRA_RESUME_ONLY, false);
        intent.putExtra(LinkiBrowserActivity.EXTRA_URL, candidate);
        startActivity(intent);
      });
    }

    @JavascriptInterface
    public void returnToBrowser() {
      runOnUiThread(() -> {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null || !isAllowedHost(webView.getUrl())) {
          return;
        }
        Intent intent = new Intent(MainActivity.this, LinkiBrowserActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
        intent.putExtra(LinkiBrowserActivity.EXTRA_RESUME_ONLY, true);
        String fallbackUrl = LinkiBrowserActivity.getLastActiveUrl();
        if (fallbackUrl != null && (fallbackUrl.startsWith("https://") || fallbackUrl.startsWith("http://"))) {
          intent.putExtra(LinkiBrowserActivity.EXTRA_URL, fallbackUrl);
        }
        startActivity(intent);
      });
    }

    @JavascriptInterface
    public String consumeCapturedPage() {
      final String[] result = new String[] { "" };
      final Object lock = new Object();
      final boolean[] done = new boolean[] { false };
      runOnUiThread(() -> {
        try {
          WebView webView = getBridge() != null ? getBridge().getWebView() : null;
          if (webView != null && isAllowedHost(webView.getUrl())) {
            String payload = LinkiBrowserActivity.consumePendingCapture();
            result[0] = payload != null ? payload : "";
          }
        } finally {
          synchronized (lock) {
            done[0] = true;
            lock.notifyAll();
          }
        }
      });
      synchronized (lock) {
        long deadline = System.currentTimeMillis() + 500L;
        while (!done[0]) {
          long wait = deadline - System.currentTimeMillis();
          if (wait <= 0) break;
          try {
            lock.wait(wait);
          } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
            break;
          }
        }
      }
      return result[0];
    }
  }
}
