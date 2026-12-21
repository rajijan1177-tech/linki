package com.linki.app;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Bundle;
import android.text.InputType;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.CookieManager;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;

public class LinkiBrowserActivity extends AppCompatActivity {

  public static final String EXTRA_URL = "extra_url";
  public static final String EXTRA_RESUME_ONLY = "extra_resume_only";

  private static volatile String pendingCaptureJson = null;
  private static volatile String lastActiveUrl = null;

  public static String consumePendingCapture() {
    String value = pendingCaptureJson;
    pendingCaptureJson = null;
    return value;
  }

  public static boolean hasPendingCapture() {
    return pendingCaptureJson != null;
  }

  private WebView webView;
  private EditText addressBar;
  private ProgressBar progressBar;
  private TextView hostLabel;
  private Button backBtn;
  private Button forwardBtn;
  private Button analyseBtn;
  private String currentLoadedUrl = "";

  public static String getLastActiveUrl() {
    return lastActiveUrl;
  }

  @SuppressLint("SetJavaScriptEnabled")
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);

    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
      .setAppearanceLightStatusBars(true);
    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
      .setAppearanceLightNavigationBars(true);

    LinearLayout root = new LinearLayout(this);
    root.setOrientation(LinearLayout.VERTICAL);
    root.setBackgroundColor(Color.parseColor("#F1F3F6"));

    // Apply system-bar & cutout safe-area insets
    ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
      Insets bars = insets.getInsets(
        WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
      );
      v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
      return insets;
    });

    // Top Navigation Toolbar
    LinearLayout topBar = new LinearLayout(this);
    topBar.setOrientation(LinearLayout.HORIZONTAL);
    topBar.setGravity(Gravity.CENTER_VERTICAL);
    topBar.setBackgroundColor(Color.parseColor("#FFFFFF"));
    int pH = dp(8);
    int pV = dp(6);
    topBar.setPadding(pH, pV, pH, pV);

    backBtn = makeIconButton("←");
    backBtn.setContentDescription("Back");
    backBtn.setOnClickListener(v -> {
      if (webView != null && webView.canGoBack()) {
        webView.goBack();
      }
    });

    forwardBtn = makeIconButton("→");
    forwardBtn.setContentDescription("Forward");
    forwardBtn.setOnClickListener(v -> {
      if (webView != null && webView.canGoForward()) {
        webView.goForward();
      }
    });

    addressBar = new EditText(this);
    addressBar.setSingleLine(true);
    addressBar.setHint("Search or enter URL…");
    addressBar.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
    addressBar.setTextColor(Color.parseColor("#0F172A"));
    addressBar.setHintTextColor(Color.parseColor("#94A3B8"));
    addressBar.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
    addressBar.setImeOptions(EditorInfo.IME_ACTION_GO);
    addressBar.setPadding(dp(12), dp(8), dp(12), dp(8));
    GradientDrawable addrBg = new GradientDrawable();
    addrBg.setColor(Color.parseColor("#F1F5F9"));
    addrBg.setCornerRadius(dp(10));
    addrBg.setStroke(dp(1), Color.parseColor("#E2E8F0"));
    addressBar.setBackground(addrBg);

    LinearLayout.LayoutParams addrParams = new LinearLayout.LayoutParams(
      0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f
    );
    addrParams.setMargins(dp(4), 0, dp(4), 0);
    addressBar.setLayoutParams(addrParams);

    addressBar.setOnEditorActionListener((v, actionId, event) -> {
      boolean isEnter = event != null && event.getKeyCode() == KeyEvent.KEYCODE_ENTER
        && event.getAction() == KeyEvent.ACTION_DOWN;
      if (actionId == EditorInfo.IME_ACTION_GO || actionId == EditorInfo.IME_ACTION_SEARCH || isEnter) {
        String target = normalizeInput(addressBar.getText().toString());
        hideKeyboard(addressBar);
        if (webView != null) {
          webView.loadUrl(target);
        }
        return true;
      }
      return false;
    });

    Button refreshBtn = makeIconButton("↻");
    refreshBtn.setContentDescription("Refresh");
    refreshBtn.setOnClickListener(v -> {
      if (webView != null) webView.reload();
    });

    Button closeBtn = makeIconButton("✕");
    closeBtn.setContentDescription("Close browser");
    closeBtn.setOnClickListener(v -> finish());

    topBar.addView(backBtn);
    topBar.addView(forwardBtn);
    topBar.addView(addressBar);
    topBar.addView(refreshBtn);
    topBar.addView(closeBtn);

    // Thin Progress Bar
    progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
    progressBar.setMax(100);
    progressBar.setVisibility(View.GONE);
    progressBar.setLayoutParams(new LinearLayout.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT, dp(3)
    ));

    // Hairline Divider
    View topDivider = makeDivider();

    // Native Android WebView
    webView = new WebView(this);
    LinearLayout.LayoutParams webParams = new LinearLayout.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f
    );
    webView.setLayoutParams(webParams);

    WebSettings settings = webView.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setDatabaseEnabled(false);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    settings.setSupportMultipleWindows(false);
    settings.setLoadWithOverviewMode(true);
    settings.setUseWideViewPort(true);
    settings.setBuiltInZoomControls(true);
    settings.setDisplayZoomControls(false);

    // Remove '; wv' so major sites render standard mobile layouts cleanly
    String ua = settings.getUserAgentString();
    if (ua != null) {
      settings.setUserAgentString(ua.replace("; wv", ""));
    }

    CookieManager cookieManager = CookieManager.getInstance();
    cookieManager.setAcceptCookie(true);
    cookieManager.setAcceptThirdPartyCookies(webView, true);

    webView.setWebChromeClient(new WebChromeClient() {
      @Override
      public void onProgressChanged(WebView view, int newProgress) {
        if (newProgress < 100) {
          progressBar.setVisibility(View.VISIBLE);
          progressBar.setProgress(newProgress);
        } else {
          progressBar.setVisibility(View.GONE);
        }
      }
    });

    webView.setWebViewClient(new WebViewClient() {
      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (uri == null) return true;
        String scheme = uri.getScheme();
        // Allow only http/https navigation inside the native browser WebView
        return !("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme));
      }

      @Override
      public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
        handler.cancel();
      }

      @Override
      public void onPageStarted(WebView view, String url, Bitmap favicon) {
        super.onPageStarted(view, url, favicon);
        updateChrome(url);
      }

      @Override
      public void onPageFinished(WebView view, String url) {
        super.onPageFinished(view, url);
        updateChrome(url);
      }
    });

    // Bottom Linki AI Action Bar
    View bottomDivider = makeDivider();
    LinearLayout bottomBar = new LinearLayout(this);
    bottomBar.setOrientation(LinearLayout.HORIZONTAL);
    bottomBar.setGravity(Gravity.CENTER_VERTICAL);
    bottomBar.setBackgroundColor(Color.parseColor("#FFFFFF"));
    bottomBar.setPadding(dp(12), dp(8), dp(12), dp(8));

    Button homeBtn = new Button(this);
    homeBtn.setText("← Linki");
    homeBtn.setAllCaps(false);
    homeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
    homeBtn.setTextColor(Color.parseColor("#334155"));
    GradientDrawable homeBg = new GradientDrawable();
    homeBg.setColor(Color.parseColor("#F1F5F9"));
    homeBg.setCornerRadius(dp(8));
    homeBg.setStroke(dp(1), Color.parseColor("#E2E8F0"));
    homeBtn.setBackground(homeBg);
    homeBtn.setPadding(dp(12), dp(8), dp(12), dp(8));
    homeBtn.setMinHeight(0);
    homeBtn.setMinimumHeight(0);
    homeBtn.setOnClickListener(v -> bringMainActivityToFront());

    hostLabel = new TextView(this);
    hostLabel.setText("Linki Browser");
    hostLabel.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
    hostLabel.setTextColor(Color.parseColor("#64748B"));
    hostLabel.setSingleLine(true);
    hostLabel.setEllipsize(TextUtils.TruncateAt.END);
    hostLabel.setGravity(Gravity.CENTER);
    LinearLayout.LayoutParams hostParams = new LinearLayout.LayoutParams(
      0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f
    );
    hostParams.setMargins(dp(8), 0, dp(8), 0);
    hostLabel.setLayoutParams(hostParams);

    analyseBtn = new Button(this);
    analyseBtn.setText("Analyse Screen");
    analyseBtn.setAllCaps(false);
    analyseBtn.setTypeface(null, Typeface.BOLD);
    analyseBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
    analyseBtn.setTextColor(Color.parseColor("#FFFFFF"));
    GradientDrawable analyseBg = new GradientDrawable();
    analyseBg.setColor(Color.parseColor("#2563EB"));
    analyseBg.setCornerRadius(dp(8));
    analyseBtn.setBackground(analyseBg);
    analyseBtn.setPadding(dp(14), dp(8), dp(14), dp(8));
    analyseBtn.setMinHeight(0);
    analyseBtn.setMinimumHeight(0);
    analyseBtn.setOnClickListener(v -> captureVisibleScreenAndReturn());

    bottomBar.addView(homeBtn);
    bottomBar.addView(hostLabel);
    bottomBar.addView(analyseBtn);

    root.addView(topBar);
    root.addView(progressBar);
    root.addView(topDivider);
    root.addView(webView);
    root.addView(bottomDivider);
    root.addView(bottomBar);

    setContentView(root);
    ViewCompat.requestApplyInsets(root);

    getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
      @Override
      public void handleOnBackPressed() {
        if (webView != null && webView.canGoBack()) {
          webView.goBack();
        } else {
          finish();
        }
      }
    });

    String initialUrl = getIntent() != null ? getIntent().getStringExtra(EXTRA_URL) : null;
    String safeStart = normalizeInput(initialUrl != null ? initialUrl : "https://duckduckgo.com");
    currentLoadedUrl = safeStart;
    lastActiveUrl = safeStart;
    updateChrome(safeStart);
    webView.loadUrl(safeStart);
  }

  @Override
  protected void onNewIntent(Intent intent) {
    super.onNewIntent(intent);
    setIntent(intent);
    if (intent == null || webView == null) return;
    boolean resumeOnly = intent.getBooleanExtra(EXTRA_RESUME_ONLY, false);
    if (resumeOnly) {
      // Preserve exact live page, login session, and scroll position with zero reload.
      return;
    }
    String rawUrl = intent.getStringExtra(EXTRA_URL);
    if (rawUrl == null || rawUrl.trim().isEmpty()) {
      return;
    }
    String target = normalizeInput(rawUrl);
    if (!target.equals(currentLoadedUrl)) {
      currentLoadedUrl = target;
      lastActiveUrl = target;
      updateChrome(target);
      webView.loadUrl(target);
    }
  }

  private void bringMainActivityToFront() {
    Intent mainIntent = new Intent(this, MainActivity.class);
    mainIntent.addFlags(Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    startActivity(mainIntent);
  }

  private void updateChrome(String url) {
    if (url != null) {
      currentLoadedUrl = url;
      lastActiveUrl = url;
    }
    if (url != null && !addressBar.hasFocus()) {
      addressBar.setText(url);
    }
    if (url != null) {
      try {
        String host = Uri.parse(url).getHost();
        hostLabel.setText(host != null && !host.isEmpty() ? host.replaceFirst("^www\\.", "") : "Linki Browser");
      } catch (Exception ignored) {
        hostLabel.setText("Linki Browser");
      }
    }
    if (webView != null) {
      backBtn.setAlpha(webView.canGoBack() ? 1.0f : 0.35f);
      forwardBtn.setAlpha(webView.canGoForward() ? 1.0f : 0.35f);
    }
  }

  private void captureVisibleScreenAndReturn() {
    if (webView == null) return;
    analyseBtn.setEnabled(false);
    analyseBtn.setText("Reading…");

    // Reads only visible body text upon explicit user tap; never reads password inputs or cookies.
    String js = "(function(){"
      + "try {"
      + "  var txt = (document.body && document.body.innerText) ? document.body.innerText : '';"
      + "  txt = txt.replace(/\\n{3,}/g, '\\n\\n').trim().slice(0, 12000);"
      + "  return JSON.stringify({ url: location.href, title: document.title || location.hostname, text: txt });"
      + "} catch (e) {"
      + "  return JSON.stringify({ url: location.href, title: document.title || '', text: '' });"
      + "}"
      + "})()";

    webView.evaluateJavascript(js, raw -> {
      try {
        if (raw == null || "null".equals(raw)) {
          throw new IllegalStateException("Empty screen response.");
        }
        Object parsed = new JSONTokener(raw).nextValue();
        String jsonStr = parsed instanceof String ? (String) parsed : raw;
        JSONObject obj = new JSONObject(jsonStr);
        String text = obj.optString("text", "").trim();
        if (text.length() < 10) {
          Toast.makeText(this, "Not enough visible text on this screen yet. Wait for the page to load and try again.", Toast.LENGTH_SHORT).show();
          analyseBtn.setEnabled(true);
          analyseBtn.setText("Analyse Screen");
          return;
        }
        pendingCaptureJson = obj.toString();
        String capturedUrl = obj.optString("url", "");
        if (!capturedUrl.isEmpty()) {
          currentLoadedUrl = capturedUrl;
          lastActiveUrl = capturedUrl;
        }
        analyseBtn.setEnabled(true);
        analyseBtn.setText("Analyse Screen");
        bringMainActivityToFront();
      } catch (JSONException | IllegalStateException err) {
        Toast.makeText(this, "Could not read this screen. Try again after the page finishes loading.", Toast.LENGTH_SHORT).show();
        analyseBtn.setEnabled(true);
        analyseBtn.setText("Analyse Screen");
      }
    });
  }

  private String normalizeInput(String raw) {
    String trimmed = raw == null ? "" : raw.trim().replaceFirst("^[\\s\\-\\u2013\\u2014'\"`]+", "");
    if (trimmed.isEmpty()) return "https://duckduckgo.com";
    String lower = trimmed.toLowerCase();
    if (lower.startsWith("https://") || lower.startsWith("http://")) {
      return trimmed;
    }
    if (!trimmed.contains(" ") && trimmed.contains(".")) {
      return "https://" + trimmed;
    }
    try {
      return "https://duckduckgo.com/?q=" + URLEncoder.encode(trimmed, "UTF-8");
    } catch (UnsupportedEncodingException ignored) {
      return "https://duckduckgo.com";
    }
  }

  private Button makeIconButton(String symbol) {
    Button btn = new Button(this);
    btn.setText(symbol);
    btn.setAllCaps(false);
    btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
    btn.setTextColor(Color.parseColor("#334155"));
    btn.setBackgroundColor(Color.TRANSPARENT);
    int size = dp(34);
    LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(size, size);
    btn.setLayoutParams(params);
    btn.setPadding(0, 0, 0, 0);
    btn.setMinWidth(0);
    btn.setMinimumWidth(0);
    btn.setMinHeight(0);
    btn.setMinimumHeight(0);
    return btn;
  }

  private View makeDivider() {
    View line = new View(this);
    line.setBackgroundColor(Color.parseColor("#E2E8F0"));
    line.setLayoutParams(new LinearLayout.LayoutParams(
      ViewGroup.LayoutParams.MATCH_PARENT, dp(1)
    ));
    return line;
  }

  private void hideKeyboard(View v) {
    InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
    if (imm != null) {
      imm.hideSoftInputFromWindow(v.getWindowToken(), 0);
    }
  }

  private int dp(int value) {
    return Math.round(TypedValue.applyDimension(
      TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()
    ));
  }

  @Override
  protected void onDestroy() {
    if (webView != null) {
      webView.destroy();
      webView = null;
    }
    super.onDestroy();
  }
}
