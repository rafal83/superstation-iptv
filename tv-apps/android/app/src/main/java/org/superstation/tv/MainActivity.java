package org.superstation.tv;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

/**
 * The whole app: a full-screen WebView that opens your server's address, asked for once and remembered.
 * Everything you see after that is the server's own pages, exactly as in a browser.
 *
 *  - The remote's arrows and OK reach the page as arrow keys and Enter; Back is handed to the page as the "back"
 *    key TVs send (the page closes a menu, goes back, or, at Home, leaves the app through TvApp.exit()).
 *  - Menu on the remote, or holding Back, asks for the server's address again.
 *  - A video made full screen by the page is shown full screen.
 *  - What is being watched shows in the TV's own "Continue watching" row (WatchNext); choosing one there opens
 *    superstation://open/<key>, which plays it here.
 */
public class MainActivity extends Activity {
    static final String PREFS = "app";
    static final String KEY_SERVER = "server";

    private FrameLayout root;
    private WebView web;
    private View fullView;
    private WebChromeClient.CustomViewCallback fullCallback;
    private ServerDiscovery discovery;
    private boolean asking;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(11, 13, 18));
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(11, 13, 18));
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        // (An https server with plain-http streams from a provider: allowed, as the page asks a desktop browser to.)
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        // (So the pages know it's a TV and use their big, remote-friendly layout.)
        s.setUserAgentString(s.getUserAgentString() + " Android TV SuperstationTV/1.0");
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);

        web.addJavascriptInterface(new Bridge(), "TvApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return false; // (everything opens here: there is no other browser to send it to on a TV)
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                // The server itself didn't answer (not one picture or stream of a page that did).
                if (request.isForMainFrame()) askAddress(getString(R.string.err_unreachable, request.getUrl().toString()));
            }

            @Override
            @SuppressWarnings("deprecation")
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                // (Android 5: the older form of the same.)
                if (Build.VERSION.SDK_INT < 23 && failingUrl != null && failingUrl.equals(view.getUrl())) askAddress(getString(R.string.err_unreachable, failingUrl));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullView != null) { callback.onCustomViewHidden(); return; }
                fullView = view;
                fullCallback = callback;
                root.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                web.setVisibility(View.GONE);
            }

            @Override
            public void onHideCustomView() {
                leaveFullScreen();
            }
        });

        applyIntentServer(getIntent());
        if (saved != null) {
            web.restoreState(saved);
        } else {
            String url = prefs().getString(KEY_SERVER, "");
            String link = linkHash(getIntent());
            if (url.isEmpty()) askAddress(null); else web.loadUrl(link == null ? url : url + "/" + link);
        }
        web.requestFocus();
        WatchNext.schedule(this);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (applyIntentServer(intent) && web != null) {
            web.loadUrl(prefs().getString(KEY_SERVER, ""));
            web.requestFocus();
            return;
        }
        final String link = linkHash(intent), server = prefs().getString(KEY_SERVER, "");
        if (link == null || web == null || server.isEmpty()) return;
        leaveFullScreen();
        // The app's page is open: it goes there (and plays) without loading again. Otherwise the page opens there.
        String at = web.getUrl();
        if (at != null && at.startsWith(server)) web.evaluateJavascript("location.hash=" + org.json.JSONObject.quote(link), null);
        else web.loadUrl(server + "/" + link);
        web.requestFocus();
    }

    /** The intent the TV's home screen keeps for one of its "Continue watching" entries. */
    static Intent openIntent(Context c, String key) {
        return new Intent(Intent.ACTION_VIEW, Uri.parse("superstation://open/" + Uri.encode(key) + "?play=1")).setClassName(c, MainActivity.class.getName());
    }

    /** superstation://open/<key> → the page's "#/title/<key>?play=1"; null for any other intent. */
    static String linkHash(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        if (data == null || !Intent.ACTION_VIEW.equals(intent.getAction()) || !"superstation".equals(data.getScheme()) || !"open".equals(data.getHost())) return null;
        String key = data.getLastPathSegment();
        if (key == null || !key.matches("[A-Za-z0-9_:.-]{1,200}")) return null;
        return "#/title/" + Uri.encode(key) + ("1".equals(data.getQueryParameter("play")) ? "?play=1" : "");
    }

    private boolean applyIntentServer(Intent intent) {
        if (intent == null) return false;
        String extra = tidy(intent.getStringExtra(KEY_SERVER));
        if (extra.isEmpty()) return false;
        prefs().edit().putString(KEY_SERVER, extra).apply();
        return true;
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, MODE_PRIVATE);
    }

    private void leaveFullScreen() {
        if (fullView == null) return;
        root.removeView(fullView);
        fullView = null;
        web.setVisibility(View.VISIBLE);
        if (fullCallback != null) fullCallback.onCustomViewHidden();
        fullCallback = null;
        web.requestFocus();
    }

    /** "192.168.1.20:8080" → "http://192.168.1.20:8080"; "" when it isn't an address. */
    static String tidy(String v) {
        v = v == null ? "" : v.trim();
        while (v.endsWith("/")) v = v.substring(0, v.length() - 1);
        if (v.isEmpty()) return "";
        if (!v.matches("(?i)^https?://.*")) v = "http://" + v;
        return v.matches("(?i)^https?://[^\\s/?#]+(/\\S*)?$") ? v : "";
    }

    private void stopDiscovery() {
        if (discovery != null) {
            discovery.stop();
            discovery = null;
        }
    }

    private void openServer(String url) {
        prefs().edit().putString(KEY_SERVER, url).apply();
        web.loadUrl(url);
        web.requestFocus();
    }

    /** The one question this app asks: the server's address, found automatically via Zeroconf or typed manually. */
    private void askAddress(String message) {
        if (asking || isFinishing()) return;
        asking = true;
        stopDiscovery();

        float dp = getResources().getDisplayMetrics().density;
        int padH = Math.round(20 * dp);
        int padV = Math.round(10 * dp);

        final LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(padH, padV, padH, padV);

        final TextView statusView = new TextView(this);
        statusView.setText(R.string.discover_searching);
        statusView.setPadding(0, 0, 0, Math.round(8 * dp));
        panel.addView(statusView);

        final LinearLayout serversBox = new LinearLayout(this);
        serversBox.setOrientation(LinearLayout.VERTICAL);
        panel.addView(serversBox);

        final String initialUrl = prefs().getString(KEY_SERVER, "");
        final EditText box = new EditText(this);
        box.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        box.setSingleLine(true);
        box.setHint(R.string.ask_hint);
        box.setText(initialUrl);
        box.setSelection(box.getText().length());
        panel.addView(box);

        final boolean first = initialUrl.isEmpty();
        final AlertDialog dlg = new AlertDialog.Builder(this)
                .setTitle(R.string.ask_title)
                .setMessage(message != null ? message : getString(R.string.ask_message))
                .setView(panel)
                .setCancelable(!first)
                .setPositiveButton(R.string.ask_open, (d, w) -> {
                    stopDiscovery();
                    asking = false;
                    String url = tidy(box.getText().toString());
                    if (url.isEmpty()) { askAddress(getString(R.string.err_address)); return; }
                    openServer(url);
                })
                .setNegativeButton(first ? R.string.ask_leave : android.R.string.cancel, (d, w) -> {
                    stopDiscovery();
                    asking = false;
                    if (first) finish();
                })
                .setNeutralButton(R.string.ask_shortcut, (d, w) -> {
                    stopDiscovery();
                    asking = false;
                    askShortcutButton(first);
                })
                .setOnCancelListener(d -> {
                    stopDiscovery();
                    asking = false;
                })
                .create();

        discovery = new ServerDiscovery(this, new ServerDiscovery.Listener() {
            @Override
            public void onServerFound(String name, final String url) {
                if (!asking || !dlg.isShowing()) return;
                statusView.setText(R.string.discover_found);
                Button btn = new Button(MainActivity.this);
                btn.setAllCaps(false);
                btn.setText(name + " — " + url);
                btn.setOnClickListener(v -> {
                    stopDiscovery();
                    asking = false;
                    if (dlg.isShowing()) dlg.dismiss();
                    openServer(url);
                });
                serversBox.addView(btn);
                if (serversBox.getChildCount() == 1 && box.getText().toString().equals(initialUrl)) {
                    btn.requestFocus();
                }
            }

            @Override
            public void onScanFinished(boolean foundAny) {
                if (!asking || !dlg.isShowing()) return;
                if (!foundAny && serversBox.getChildCount() == 0) {
                    statusView.setText(R.string.discover_none);
                }
            }
        });

        dlg.show();
        box.requestFocus();
        discovery.start();
    }

    /** Lets the user press any non-navigation remote key to bind it as the Superstation launch button. */
    private void askShortcutButton(final boolean returnToAsk) {
        int current = prefs().getInt(RemoteButtonService.KEY_SHORTCUT, RemoteButtonService.DEFAULT_SHORTCUT_KEY);
        final AlertDialog dlg = new AlertDialog.Builder(this)
                .setTitle(R.string.shortcut_title)
                .setMessage(getString(R.string.shortcut_message, current))
                .setNegativeButton(android.R.string.cancel, (d, w) -> {
                    RemoteButtonService.setCaptureListener(null);
                    if (returnToAsk) askAddress(null);
                })
                .setOnCancelListener(d -> {
                    RemoteButtonService.setCaptureListener(null);
                    if (returnToAsk) askAddress(null);
                })
                .create();
        final Runnable saveAndClose = () -> {
            if (dlg.isShowing()) dlg.dismiss();
            if (returnToAsk) askAddress(null);
        };
        RemoteButtonService.setCaptureListener(keyCode -> runOnUiThread(() -> {
            prefs().edit().putInt(RemoteButtonService.KEY_SHORTCUT, keyCode).apply();
            Toast.makeText(MainActivity.this, getString(R.string.shortcut_saved, keyCode), Toast.LENGTH_SHORT).show();
            saveAndClose.run();
        }));
        dlg.setOnKeyListener((d, keyCode, event) -> {
            if (RemoteButtonService.isReservedKey(keyCode)) return false;
            if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
                RemoteButtonService.setCaptureListener(null);
                prefs().edit().putInt(RemoteButtonService.KEY_SHORTCUT, keyCode).apply();
                Toast.makeText(MainActivity.this, getString(R.string.shortcut_saved, keyCode), Toast.LENGTH_SHORT).show();
                saveAndClose.run();
            }
            return true;
        });
        dlg.show();
    }

    /** What the server's pages can ask of the app (nothing else is exposed). */
    private final class Bridge {
        /** Back was pressed at Home, twice: leave the app. */
        @JavascriptInterface
        public void exit() {
            runOnUiThread(MainActivity.this::finish);
        }

        /** Ask for the server's address again. */
        @JavascriptInterface
        public void changeServer() {
            runOnUiThread(() -> askAddress(null));
        }

        /** Playback stopped, or something was marked seen: the TV's "Continue watching" row follows. */
        @JavascriptInterface
        public void watchNextChanged() {
            WatchNext.soon(MainActivity.this);
        }
    }

    @Override
    public boolean onKeyLongPress(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK) { askAddress(null); return true; }
        return super.onKeyLongPress(keyCode, event);
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK) { event.startTracking(); return true; } // (acted on when it's let go: holding it asks for the address)
        if (keyCode == KeyEvent.KEYCODE_MENU) { askAddress(null); return true; }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    public boolean onKeyUp(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && event.isTracking() && !event.isCanceled()) {
            if (fullView != null) { leaveFullScreen(); return true; }
            // The app's pages get the key a TV browser would send for Back, and decide: close a menu, go back, or
            // leave (TvApp.exit()). Any other page (the sign-in page, an error) has nobody listening: back, or out.
            web.evaluateJavascript("(function(){if(!window.V||!window.V.router)return 'none';var t=document.activeElement||document.body,"
                    + "e=document.createEvent('Event');e.initEvent('keydown',true,true);e.keyCode=10009;e.which=10009;e.key='GoBack';"
                    + "t.dispatchEvent(e);return 'app';})()", result -> {
                        if (result != null && result.contains("app")) return;
                        if (web.canGoBack()) web.goBack(); else finish();
                    });
            return true;
        }
        return super.onKeyUp(keyCode, event);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();
    }

    @Override
    protected void onStop() {
        super.onStop();
        WatchNext.soon(this); // (back to the TV's home screen: its row is up to date there)
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        stopDiscovery();
        root.removeAllViews();
        web.destroy();
        super.onDestroy();
    }
}
