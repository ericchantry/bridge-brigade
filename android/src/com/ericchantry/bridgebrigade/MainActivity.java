package com.ericchantry.bridgebrigade;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.*;
import android.content.pm.PackageInstaller;
import android.graphics.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.util.*;

/** Shows the game full screen and, every time it opens, brings it up to date from GitHub first. */
public class MainActivity extends Activity {
    static final String REPO = "https://raw.githubusercontent.com/ericchantry/bridge-brigade/main/";
    static final String HOST = "bridge-brigade.app";                       // served from the phone itself, never the network
    static final String INSTALL = "com.ericchantry.bridgebrigade.INSTALL";
    private final Handler ui = new Handler(Looper.getMainLooper());
    private FrameLayout root; private WebView web; private LinearLayout splash; private TextView status; private ProgressBar bar;
    private Updater updater; private volatile File game; private boolean started, busy; private Updater.Manifest pendingApp; private long lastCheck, crashAt; private int crashes;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Window w = getWindow(); w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) { WindowManager.LayoutParams p = w.getAttributes(); p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES; w.setAttributes(p); }
        root = new FrameLayout(this); root.setBackgroundColor(0xFF6FC0F2); setContentView(root); buildWeb(); buildSplash(); fullScreen();
        updater = new Updater(new File(getFilesDir(), "versions"), REPO, bundledGame());
        update(true);
    }

    /* ---------- the update check ---------- */
    private void update(final boolean opening) {
        if (busy) return; busy = true; lastCheck = SystemClock.elapsedRealtime(); if (opening) say("Checking for updates", -1);
        if (opening) deadline(5000);
        new Thread(() -> {
            boolean changed = false; Updater.Manifest m = null;
            try {
                m = updater.check(opening ? 4000 : 8000);
                if (m.game > updater.currentVersion()) {
                    if (opening) { say("Updating the game", 0); deadline(20000); }
                    updater.installGame(m, p -> { if (opening) say("Updating the game", p); }); changed = true;
                }
            } catch (Exception e) { android.util.Log.w("BridgeBrigade", "No update: " + e.getMessage()); }     // offline or GitHub down: play what is here
            final boolean fresh = changed; final Updater.Manifest found = m;
            ui.post(() -> {
                busy = false; if (isDestroyed()) return;
                if (found != null && found.app > appVersion()) pendingApp = found;
                ui.removeCallbacks(giveUp);
                if (!started) { started = true; open(); offerApp(); }
                else if (fresh) whenIdle(this::open);
                if (pendingApp != null) whenIdle(this::offerApp);
            });
        }, "updater").start();
    }
    /** The game never waits longer than this. An update that is still coming goes in between levels instead. */
    private void deadline(final long ms) { ui.post(() -> { ui.removeCallbacks(giveUp); ui.postDelayed(giveUp, ms); }); }
    private final Runnable giveUp = () -> { if (!started && !isDestroyed()) { started = true; open(); } };
    private void open() { say("Starting", -1); game = updater.current(); if (!busy) updater.tidy(); web.loadUrl("https://" + HOST + "/index.html?v=" + updater.currentVersion()); }
    /** Runs now if no level is being played, otherwise tries again shortly. */
    private void whenIdle(final Runnable r) { web.evaluateJavascript("!!(window.Brigade&&Brigade.game)", v -> { if ("true".equals(v)) ui.postDelayed(() -> whenIdle(r), 5000); else r.run(); }); }

    @Override protected void onRestart() { super.onRestart(); if (started && SystemClock.elapsedRealtime() - lastCheck > 60_000) update(false); }

    /* ---------- a new version of the app itself (rare: most updates are game files) ---------- */
    private void offerApp() {
        final Updater.Manifest m = pendingApp; if (m == null || isFinishing()) return; pendingApp = null;
        new AlertDialog.Builder(this).setTitle("App update ready").setMessage("There is a new version of the Bridge Brigade app. Your progress is kept.")
            .setPositiveButton("Update", (d, i) -> getApp(m)).setNegativeButton("Later", null).show();
    }
    private void getApp(final Updater.Manifest m) {
        if (!getPackageManager().canRequestPackageInstalls()) {
            pendingApp = m; Toast.makeText(this, "Allow Bridge Brigade to install updates, then come back", Toast.LENGTH_LONG).show();
            startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))); return;
        }
        splash.setVisibility(View.VISIBLE); splash.setAlpha(1); say("Downloading the app", 0);
        new Thread(() -> {
            try {
                File apk = new File(getCacheDir(), "update.apk"); updater.fetch(m.appUrl, m.appSha, apk, p -> say("Downloading the app", p));
                PackageInstaller pi = getPackageManager().getPackageInstaller(); PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                sp.setAppPackageName(getPackageName()); if (Build.VERSION.SDK_INT >= 31) sp.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                int id = pi.createSession(sp);
                try (PackageInstaller.Session s = pi.openSession(id)) {
                    try (OutputStream o = s.openWrite("app", 0, apk.length()); InputStream in = new FileInputStream(apk)) { byte[] b = new byte[65536]; for (int n; (n = in.read(b)) > 0; ) o.write(b, 0, n); s.fsync(o); }
                    Intent done = new Intent(this, MainActivity.class).setAction(INSTALL).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
                    s.commit(PendingIntent.getActivity(this, id, done, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
                }
            } catch (Exception e) { ui.post(() -> { hideSplash(); Toast.makeText(this, "Could not update the app: " + e.getMessage(), Toast.LENGTH_LONG).show(); }); }
        }, "app-update").start();
    }
    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i); if (!INSTALL.equals(i.getAction())) return;
        int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE); hideSplash();
        if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) { Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT); if (ask != null) startActivity(ask); }
        else if (s != PackageInstaller.STATUS_SUCCESS && s != PackageInstaller.STATUS_FAILURE_ABORTED) Toast.makeText(this, "The app update did not install", Toast.LENGTH_LONG).show();
    }

    /* ---------- the game, served from local files ---------- */
    private void buildWeb() {
        web = new WebView(this); web.setBackgroundColor(0xFF6FC0F2); web.setOverScrollMode(View.OVER_SCROLL_NEVER); web.setVerticalScrollBarEnabled(false); web.setHorizontalScrollBarEnabled(false);
        WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setTextZoom(100); s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);   // developer builds only
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl(); if (!HOST.equals(u.getHost())) return new WebResourceResponse("text/plain", "utf-8", 403, "Blocked", new HashMap<>(), new ByteArrayInputStream(new byte[0]));
                String p = u.getPath() == null ? "" : u.getPath().replaceFirst("^/+", ""); if (p.isEmpty()) p = "index.html";
                try { InputStream in = file(p); Map<String, String> h = new HashMap<>(); h.put("Cache-Control", "no-store"); return new WebResourceResponse(type(p), text(p) ? "utf-8" : null, 200, "OK", h, in); }
                catch (IOException e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", new HashMap<>(), new ByteArrayInputStream(new byte[0])); }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
            @Override public void onPageFinished(WebView v, String url) { ui.postDelayed(MainActivity.this::hideSplash, 350); }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                root.removeView(web); web.destroy(); buildWeb(); long now = SystemClock.elapsedRealtime(); crashes = now - crashAt > 60_000 ? 1 : crashes + 1; crashAt = now;
                if (crashes < 3) { open(); return true; }
                splash.setVisibility(View.VISIBLE); splash.setAlpha(1); status.setText("The game could not start. Update Android System WebView in the Play Store, then reopen."); status.setGravity(Gravity.CENTER); status.setPadding(60, 40, 60, 40); bar.setVisibility(View.GONE); return true;
            }
        });
        root.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
    }
    private InputStream file(String p) throws IOException {
        if (p.contains("..")) throw new IOException("bad path"); File g = game; if (g != null) return new FileInputStream(new File(g, p)); return getAssets().open("www/" + p);
    }
    private static boolean text(String p) { return p.endsWith(".html") || p.endsWith(".js") || p.endsWith(".css") || p.endsWith(".json"); }
    private static String type(String p) { return p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : p.endsWith(".json") ? "application/json" : p.endsWith(".jpg") ? "image/jpeg" : p.endsWith(".png") ? "image/png" : p.endsWith(".woff2") ? "font/woff2" : "application/octet-stream"; }
    private int bundledGame() { try (InputStream in = getAssets().open("game-version.txt"); BufferedReader r = new BufferedReader(new InputStreamReader(in))) { return Integer.parseInt(r.readLine().trim()); } catch (Exception e) { return 0; } }
    private int appVersion() { try { return (int) getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode(); } catch (Exception e) { return Integer.MAX_VALUE; } }

    /* ---------- splash ---------- */
    private void buildSplash() {
        float d = getResources().getDisplayMetrics().density; splash = new LinearLayout(this); splash.setOrientation(LinearLayout.VERTICAL); splash.setGravity(Gravity.CENTER); splash.setBackgroundColor(0xFF17304F); splash.setClickable(true);
        ImageView icon = new ImageView(this); icon.setImageResource(R.drawable.icon_front); splash.addView(icon, new LinearLayout.LayoutParams((int) (210 * d), (int) (210 * d)));
        TextView name = new TextView(this); name.setText("Bridge Brigade"); name.setTextColor(Color.WHITE); name.setTextSize(32); name.setTypeface(Typeface.create("sans-serif-black", Typeface.NORMAL)); splash.addView(name, new LinearLayout.LayoutParams(-2, -2));
        status = new TextView(this); status.setTextColor(0xFFCFE4FA); status.setTextSize(17); status.setPadding(0, (int) (20 * d), 0, (int) (12 * d)); splash.addView(status, new LinearLayout.LayoutParams(-2, -2));
        bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal); bar.setMax(100); bar.setIndeterminate(true); bar.getProgressDrawable().setTint(0xFFFFC81F); bar.getIndeterminateDrawable().setTint(0xFFFFC81F); splash.addView(bar, new LinearLayout.LayoutParams((int) (220 * d), (int) (18 * d)));
        root.addView(splash, new FrameLayout.LayoutParams(-1, -1));
    }
    private void say(final String t, final int p) { ui.post(() -> { status.setText(t); bar.setIndeterminate(p < 0); if (p >= 0) bar.setProgress(p); }); }
    private void hideSplash() { if (!started) return; splash.animate().alpha(0).setDuration(300).withEndAction(() -> splash.setVisibility(View.GONE)); }

    /* ---------- full screen, back button, pausing ---------- */
    @SuppressWarnings("deprecation") private void fullScreen() {
        if (Build.VERSION.SDK_INT >= 30) { getWindow().setDecorFitsSystemWindows(false); WindowInsetsController c = root.getWindowInsetsController(); if (c != null) { c.hide(WindowInsets.Type.systemBars()); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); } }
        else getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }
    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) fullScreen(); }
    @SuppressWarnings("deprecation") @Override public void onBackPressed() { web.evaluateJavascript("!!(window.Brigade&&Brigade.back&&Brigade.back())", v -> { if (!"true".equals(v)) moveTaskToBack(true); }); }
    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); fullScreen(); if (pendingApp != null && started && getPackageManager().canRequestPackageInstalls()) offerApp(); }
    @Override protected void onDestroy() { root.removeView(web); web.destroy(); super.onDestroy(); }
}
