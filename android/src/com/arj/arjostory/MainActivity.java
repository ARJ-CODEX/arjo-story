package com.arj.arjostory;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.ViewGroup;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebBackForwardList;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;
import java.io.OutputStream;

/**
 * ARJO Story Android shell by A.R.J.
 *
 * Hardened shell: predictive back, WebView lifecycle teardown,
 * file-chooser callback closed exactly once, state-restore fallback,
 * runtime-only assets. No internet permission: designs, photos and
 * drafts stay on the device and export works fully offline.
 *
 * Export bridge: Android WebView cannot download blob: URLs, so the
 * app's own page hands exported files (PNG/JPG image, draft JSON) to
 * ArjoNativeSave.saveBase64 and Android's system save dialog
 * (ACTION_CREATE_DOCUMENT) writes them where the user chooses. The
 * result is reported back to the page through
 * window.__arjoStorySaved(status) so the in-app message is honest:
 * "saved" only after the bytes are written, "cancelled" when the user
 * backs out, "failed"/"busy"/"too-large" otherwise. Only the bundled
 * asset page can run script in this WebView (external links open in
 * the browser), and every value is validated anyway.
 */
public class MainActivity extends Activity {
    private WebView web;
    private ValueCallback<Uri[]> fileCb;
    private OnBackInvokedCallback backCb;
    private byte[] pendingSaveBytes;
    private static final int REQ_FILE = 42;
    private static final int REQ_SAVE = 43;
    private static final int MAX_SAVE_BYTES = 40 * 1024 * 1024;
    private static int rendererCrashes = 0;
    private static long rendererCrashWindowStart = 0;

    public class SaveBridge {
        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(new Runnable() {
                @Override public void run() { finish(); }
            });
        }

        @JavascriptInterface
        public void saveBase64(final String name, final String mime,
                               final String base64) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (pendingSaveBytes != null) {
                        reportSave("busy");
                        return;
                    }
                    if (base64 == null
                            || base64.length() > (MAX_SAVE_BYTES * 4L / 3 + 1024)) {
                        reportSave("too-large");
                        return;
                    }
                    final byte[] bytes;
                    try {
                        bytes = Base64.decode(base64, Base64.DEFAULT);
                    } catch (IllegalArgumentException e) {
                        reportSave("failed");
                        return;
                    }
                    if (bytes.length > MAX_SAVE_BYTES) {
                        reportSave("too-large");
                        return;
                    }
                    String safeName = (name == null ? "arjo-story-export.png" : name)
                            .replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
                    String ext = "";
                    int dot = safeName.lastIndexOf('.');
                    if (safeName.toLowerCase().endsWith(".arjo-story.json")) {
                        ext = ".arjo-story.json";
                    } else if (dot > 0 && dot < safeName.length() - 1) {
                        ext = safeName.substring(dot);
                    }
                    if (safeName.isEmpty() || dot == 0) {
                        safeName = "arjo-story-export" + (ext.isEmpty() ? ".png" : ext);
                    }
                    /* Truncate the stem, never the extension, so a long
                       design name still re-imports as a draft file. */
                    if (safeName.length() > 120) {
                        safeName = safeName.substring(0, Math.max(1, 120 - ext.length())) + ext;
                    }
                    String safeMime = "image/png".equals(mime) ? mime
                            : "image/jpeg".equals(mime) ? mime
                            : "application/json".equals(mime) ? mime
                            : "application/octet-stream";
                    pendingSaveBytes = bytes;
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType(safeMime);
                    intent.putExtra(Intent.EXTRA_TITLE, safeName);
                    try {
                        startActivityForResult(intent, REQ_SAVE);
                    } catch (Exception e) {
                        pendingSaveBytes = null;
                        reportSave("failed");
                    }
                }
            });
        }
    }

    private void reportSave(final String status) {
        if (web == null) return;
        web.evaluateJavascript(
                "window.__arjoStorySaved && window.__arjoStorySaved(\""
                        + status + "\")", null);
    }

    private void closeFileCb(Uri[] value) {
        if (fileCb != null) {
            ValueCallback<Uri[]> cb = fileCb;
            fileCb = null;
            cb.onReceiveValue(value);
        }
    }

    private boolean backPending;
    private int backGeneration;
    private AlertDialog exitDialog;

    /* Back law (2026-12-17): ask the page first. It closes the open
       panel or modal immediately and shows Stay/Exit at the root; only
       then does it call ArjNative.exitApp. If the page cannot answer,
       never exit silently: confirm natively. */
    private void handleBack() {
        if (web == null) { finish(); return; }
        if (backPending) return;
        backPending = true;
        final int generation = ++backGeneration;
        /* A hung WebView must never make Back permanently dead. */
        new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
            @Override public void run() {
                if (backPending && generation == backGeneration) {
                    backPending = false;
                    backGeneration++; /* late JS callback is stale */
                    if (web != null) showExitDialog();
                }
            }
        }, 3000);
        web.evaluateJavascript(
            "(function(){try{return window.__arjBack&&window.__arjBack()"
                    + "?'handled':'unhandled'}catch(e){return 'unhandled'}})()",
            new ValueCallback<String>() {
                @Override public void onReceiveValue(String value) {
                    if (generation != backGeneration) return;
                    backPending = false;
                    backGeneration++; /* timeout must not fire after */
                    if (web == null) return;
                    if (value != null && value.contains("handled")) return;
                    if (web.canGoBack()) { web.goBack(); return; }
                    showExitDialog();
                }
            });
    }

    private void showExitDialog() {
        /* A hung renderer can re-trigger Back: never stack exit dialogs. */
        if (exitDialog != null && exitDialog.isShowing()) return;
        exitDialog = new AlertDialog.Builder(this)
            .setTitle("Exit ARJO Story?")
            .setMessage("Exit ARJO Story?")
            .setNegativeButton("Stay", null)
            .setPositiveButton("Exit", new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface d, int w) { finish(); }
            })
            .setOnDismissListener(new DialogInterface.OnDismissListener() {
                @Override public void onDismiss(DialogInterface d) { exitDialog = null; }
            })
            .show();
    }

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(11, 11, 15));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        // Bundled assets stay reachable; arbitrary file:// paths do not.
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if (Build.VERSION.SDK_INT >= 26) s.setSafeBrowsingEnabled(true);
        SaveBridge bridge = new SaveBridge();
        web.addJavascriptInterface(bridge, "ArjoNativeSave");
        web.addJavascriptInterface(bridge, "ArjNative");
        web.setDownloadListener(new DownloadListener() {
            @Override public void onDownloadStart(String url, String ua, String cd,
                                                  String mime, long len) {
                Toast.makeText(MainActivity.this,
                        "Use Export inside ARJO Story to save a file",
                        Toast.LENGTH_LONG).show();
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean onRenderProcessGone(WebView v,
                    android.webkit.RenderProcessGoneDetail detail) {
                /* Recreate instead of letting the renderer crash kill us.
                   A Back evaluation or save in flight against the dead
                   renderer must not leave stale state behind. */
                backPending = false;
                backGeneration++;
                if (exitDialog != null) { exitDialog.dismiss(); exitDialog = null; }
                closeFileCb(null);
                pendingSaveBytes = null;
                if (web != null) {
                    ViewGroup parent = (ViewGroup) web.getParent();
                    if (parent != null) parent.removeView(web);
                    web.destroy();
                }
                web = null;
                long now = System.currentTimeMillis();
                if (now - rendererCrashWindowStart > 60000) {
                    rendererCrashWindowStart = now; rendererCrashes = 0;
                }
                if (++rendererCrashes > 3) {
                    Toast.makeText(MainActivity.this,
                            "ARJO Story stopped after repeated display errors. Please reopen it.",
                            Toast.LENGTH_LONG).show();
                    finish();
                    return true;
                }
                recreate();
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String u = r.getUrl().toString();
                if (u.startsWith("file:///android_asset/")) return false;
                // Only ordinary web links leave the app (in the browser);
                // every other scheme (file:, data:, intent:, javascript:)
                // is blocked so imported content can never navigate away.
                if (u.startsWith("https://") || u.startsWith("http://")) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u))); }
                    catch (Exception e) { /* no handler; stay in app */ }
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb,
                                                       FileChooserParams p) {
                closeFileCb(null);
                fileCb = cb;
                try {
                    Intent intent = p.createIntent();
                    if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    }
                    startActivityForResult(intent, REQ_FILE);
                } catch (Exception e) {
                    closeFileCb(null);
                    return false;
                }
                return true;
            }
        });
        /* Android 15 (API 35) enforces edge-to-edge for targetSdk 35:
           without this the WebView draws under the status/navigation
           bars and display cutout, hiding the top bar and bottom menu.
           Pad the WebView by the system-bar/cutout insets (and the IME
           inset, which adjustResize no longer resizes for) so the page
           stays in the safe area. Older Android already fits the
           window inside the system bars, so leave it untouched. */
        if (Build.VERSION.SDK_INT >= 35) {
            web.setOnApplyWindowInsetsListener(
                    new View.OnApplyWindowInsetsListener() {
                @Override public WindowInsets onApplyWindowInsets(
                        View v, WindowInsets insets) {
                    Insets safe = insets.getInsets(
                            WindowInsets.Type.systemBars()
                            | WindowInsets.Type.displayCutout()
                            | WindowInsets.Type.ime());
                    v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                    return WindowInsets.CONSUMED;
                }
            });
        }
        setContentView(web);
        if (Build.VERSION.SDK_INT >= 35) web.requestApplyInsets();
        if (Build.VERSION.SDK_INT >= 33) {
            backCb = new OnBackInvokedCallback() {
                @Override public void onBackInvoked() { handleBack(); }
            };
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, backCb);
        }
        WebBackForwardList restored = (b != null) ? web.restoreState(b) : null;
        if (restored == null || web.getUrl() == null) {
            web.loadUrl("file:///android_asset/index.html");
        }
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_FILE) {
            closeFileCb(WebChromeClient.FileChooserParams.parseResult(res, data));
        } else if (req == REQ_SAVE) {
            final byte[] bytes = pendingSaveBytes;
            pendingSaveBytes = null;
            if (res != RESULT_OK || data == null || data.getData() == null || bytes == null) {
                reportSave(bytes != null ? "cancelled" : "failed");
                return;
            }
            final Uri target = data.getData();
            /* Write off the UI thread: an exact-size PNG can be several
               MB and a slow provider must not jank or ANR the app. */
            new Thread(new Runnable() {
                @Override public void run() {
                    boolean ok = false;
                    OutputStream out = null;
                    try {
                        out = getContentResolver().openOutputStream(target, "wt");
                        if (out == null) throw new IllegalStateException("no output stream");
                        out.write(bytes);
                        out.flush();
                        ok = true;
                    } catch (Exception e) {
                        ok = false;
                    } finally {
                        if (out != null) {
                            try { out.close(); } catch (Exception ignored) { }
                        }
                    }
                    final boolean saved = ok;
                    runOnUiThread(new Runnable() {
                        @Override public void run() {
                            reportSave(saved ? "saved" : "failed");
                        }
                    });
                }
            }).start();
        }
    }

    @Override public boolean onKeyDown(int code, KeyEvent e) {
        if (code == KeyEvent.KEYCODE_BACK && Build.VERSION.SDK_INT < 33) {
            handleBack();
            return true;
        }
        return super.onKeyDown(code, e);
    }

    @Override protected void onSaveInstanceState(Bundle b) {
        super.onSaveInstanceState(b);
        if (web != null) web.saveState(b);
    }

    @Override protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
    }

    @Override protected void onDestroy() {
        if (exitDialog != null) { exitDialog.dismiss(); exitDialog = null; }
        closeFileCb(null);
        if (backCb != null && Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backCb);
            backCb = null;
        }
        pendingSaveBytes = null;
        if (web != null) {
            web.removeJavascriptInterface("ArjoNativeSave");
            web.removeJavascriptInterface("ArjNative");
            web.setDownloadListener(null);
            ViewGroup parent = (ViewGroup) web.getParent();
            if (parent != null) parent.removeView(web);
            web.stopLoading();
            web.setWebChromeClient(null);
            web.setWebViewClient(null);
            web.clearHistory();
            web.loadUrl("about:blank");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
