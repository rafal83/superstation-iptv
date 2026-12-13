package org.superstation.tv;

import android.annotation.TargetApi;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.media.tv.TvContract;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.webkit.CookieManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The TV's own "Continue watching" row (Android TV and Google TV home screens, Android 8 and later): the films and
 * episodes started on this server's profile, and the next episode of a series, as the server lists them
 * (/api/tv/watch-next). The row follows when playback stops, when the app goes to the background, and every half hour
 * (WatchNextJob), so what was watched on another device shows too. Choosing one opens the app and plays it.
 */
final class WatchNext {
    private static final String TAG = "WatchNext";
    private static final int JOB = 4242;
    private static final long EVERY = 30 * 60 * 1000L;
    /** What this app last put in the row (key → when it was watched): one the viewer removed isn't put back until watched again. */
    private static final String KEY_WRITTEN = "watchNext";
    private static final ExecutorService ONE = Executors.newSingleThreadExecutor();
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static Runnable pending;

    private WatchNext() {}

    static boolean supported() {
        return Build.VERSION.SDK_INT >= 26;
    }

    /** In a few seconds (the page's last progress reaches the server first), once however often it's asked. */
    static void soon(Context c) {
        if (!supported()) return;
        final Context app = c.getApplicationContext();
        if (pending != null) MAIN.removeCallbacks(pending);
        pending = () -> ONE.execute(() -> run(app));
        MAIN.postDelayed(pending, 4000);
    }

    /** Every half hour while the TV is on a network, also after a restart. */
    @TargetApi(26)
    static void schedule(Context c) {
        if (!supported()) return;
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js == null || js.getPendingJob(JOB) != null) return;
        js.schedule(new JobInfo.Builder(JOB, new ComponentName(c, WatchNextJob.class))
                .setPeriodic(EVERY)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPersisted(true)
                .build());
    }

    /** The row brought up to date now (not on the main thread). False when it should be tried again later. */
    @TargetApi(26)
    static boolean run(Context c) {
        if (!supported()) return true;
        SharedPreferences prefs = c.getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE);
        String server = prefs.getString(MainActivity.KEY_SERVER, "");
        if (server.isEmpty()) { write(c, new JSONArray(), "", null); return true; }
        HttpURLConnection h = null;
        try {
            URL base = new URL(server);
            String origin = base.getProtocol() + "://" + base.getAuthority();
            String cookie = CookieManager.getInstance().getCookie(origin);
            h = (HttpURLConnection) new URL(origin + "/api/tv/watch-next").openConnection();
            h.setConnectTimeout(10000);
            h.setReadTimeout(20000);
            h.setRequestProperty("Accept", "application/json");
            if (cookie != null) h.setRequestProperty("Cookie", cookie);
            int code = h.getResponseCode();
            // Signed out, or no profile chosen: nothing of anyone's stays on the TV's home screen.
            if (code == 401 || code == 403) { write(c, new JSONArray(), origin, null); return true; }
            if (code != 200) return false;
            JSONArray items = new JSONObject(read(h.getInputStream())).optJSONArray("items");
            write(c, items == null ? new JSONArray() : items, origin, cookie);
            return true;
        } catch (Exception e) {
            Log.w(TAG, "Continue watching not updated: " + e);
            return false;
        } finally {
            if (h != null) h.disconnect();
        }
    }

    @TargetApi(26)
    private static void write(Context c, JSONArray items, String origin, String cookie) {
        ContentResolver cr = c.getContentResolver();
        SharedPreferences prefs = c.getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE);
        Map<String, Long> rows = new HashMap<>();
        try (Cursor q = cr.query(TvContract.WatchNextPrograms.CONTENT_URI,
                new String[]{TvContract.WatchNextPrograms._ID, TvContract.WatchNextPrograms.COLUMN_INTERNAL_PROVIDER_ID}, null, null, null)) {
            while (q != null && q.moveToNext()) {
                String k = q.getString(1);
                if (k != null) rows.put(k, q.getLong(0)); else cr.delete(TvContract.buildWatchNextProgramUri(q.getLong(0)), null, null);
            }
        }
        JSONObject before = parse(prefs.getString(KEY_WRITTEN, "{}")), now = new JSONObject();
        Set<String> pictures = new HashSet<>();
        for (int i = 0; i < items.length(); i++) {
            JSONObject o = items.optJSONObject(i);
            if (o == null) continue;
            String k = o.optString("k");
            long at = o.optLong("at");
            if (k.isEmpty()) continue;
            Long id = rows.remove(k);
            // Taken out of the row on the TV, and not watched since: left out.
            if (id == null && before.optLong(k, -1) == at) { put(now, k, at); continue; }
            ContentValues v = values(c, o, origin, cookie, pictures);
            try {
                if (id != null) cr.update(TvContract.buildWatchNextProgramUri(id), v, null, null);
                else cr.insert(TvContract.WatchNextPrograms.CONTENT_URI, v);
                put(now, k, at);
            } catch (RuntimeException e) {
                Log.w(TAG, "Not added to Continue watching: " + e);
            }
        }
        for (long id : rows.values()) cr.delete(TvContract.buildWatchNextProgramUri(id), null, null);
        prefs.edit().putString(KEY_WRITTEN, now.toString()).apply();
        ArtProvider.keepOnly(c, pictures);
    }

    @TargetApi(26)
    private static ContentValues values(Context c, JSONObject o, String origin, String cookie, Set<String> pictures) {
        boolean episode = "episode".equals(o.optString("t"));
        ContentValues v = new ContentValues();
        v.put(TvContract.WatchNextPrograms.COLUMN_INTERNAL_PROVIDER_ID, o.optString("k"));
        v.put(TvContract.WatchNextPrograms.COLUMN_WATCH_NEXT_TYPE, "next".equals(o.optString("kind"))
                ? TvContract.WatchNextPrograms.WATCH_NEXT_TYPE_NEXT : TvContract.WatchNextPrograms.WATCH_NEXT_TYPE_CONTINUE);
        v.put(TvContract.WatchNextPrograms.COLUMN_TYPE, episode ? TvContract.WatchNextPrograms.TYPE_TV_EPISODE : TvContract.WatchNextPrograms.TYPE_MOVIE);
        v.put(TvContract.WatchNextPrograms.COLUMN_TITLE, o.optString("n"));
        if (episode) {
            if (o.has("s")) v.put(TvContract.WatchNextPrograms.COLUMN_SEASON_DISPLAY_NUMBER, String.valueOf(o.optInt("s")));
            if (o.has("e")) v.put(TvContract.WatchNextPrograms.COLUMN_EPISODE_DISPLAY_NUMBER, String.valueOf(o.optInt("e")));
            if (o.has("et")) v.put(TvContract.WatchNextPrograms.COLUMN_EPISODE_TITLE, o.optString("et"));
        }
        if (o.has("y")) v.put(TvContract.WatchNextPrograms.COLUMN_RELEASE_DATE, String.valueOf(o.optInt("y")));
        long d = o.optLong("d") * 1000, p = o.optLong("p") * 1000;
        if (d > 0) v.put(TvContract.WatchNextPrograms.COLUMN_DURATION_MILLIS, (int) Math.min(d, Integer.MAX_VALUE));
        v.put(TvContract.WatchNextPrograms.COLUMN_LAST_PLAYBACK_POSITION_MILLIS, (int) Math.min(p, Integer.MAX_VALUE));
        v.put(TvContract.WatchNextPrograms.COLUMN_LAST_ENGAGEMENT_TIME_UTC_MILLIS, o.optLong("at"));
        // A wide picture when there is one (the row is wide), else the poster.
        String art = null;
        int ratio = TvContract.WatchNextPrograms.ASPECT_RATIO_16_9;
        String wide = absolute(o.optString("wide"), origin), tall = absolute(o.optString("tall"), origin);
        if (!wide.isEmpty()) art = picture(c, wide, origin, cookie, pictures);
        if (art == null && !tall.isEmpty()) { art = picture(c, tall, origin, cookie, pictures); ratio = TvContract.WatchNextPrograms.ASPECT_RATIO_2_3; }
        if (art != null) {
            v.put(TvContract.WatchNextPrograms.COLUMN_POSTER_ART_URI, art);
            v.put(TvContract.WatchNextPrograms.COLUMN_POSTER_ART_ASPECT_RATIO, ratio);
        }
        v.put(TvContract.WatchNextPrograms.COLUMN_INTENT_URI, MainActivity.openIntent(c, o.optString("k")).toUri(Intent.URI_INTENT_SCHEME));
        return v;
    }

    /** Kept by the app (see ArtProvider); else an https address the home screen fetches itself; else none. */
    private static String picture(Context c, String url, String origin, String cookie, Set<String> pictures) {
        String kept = ArtProvider.keep(c, url, origin, cookie);
        if (kept != null) { pictures.add(ArtProvider.nameOf(url)); return kept; }
        return url.startsWith("https://") ? url : null;
    }

    private static String absolute(String url, String origin) {
        if (url == null || url.isEmpty()) return "";
        if (url.startsWith("/") && !origin.isEmpty()) return origin + url;
        return url.matches("(?i)^https?://.*") ? url : "";
    }

    private static String read(InputStream in) throws java.io.IOException {
        try (InputStream s = in) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            for (int n; (n = s.read(buf)) > 0; ) out.write(buf, 0, n);
            return out.toString("UTF-8");
        }
    }

    private static JSONObject parse(String s) {
        try { return new JSONObject(s); } catch (Exception e) { return new JSONObject(); }
    }

    private static void put(JSONObject o, String k, long at) {
        try { o.put(k, at); } catch (Exception ignored) { }
    }
}
