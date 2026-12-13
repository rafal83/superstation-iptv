package org.superstation.tv;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Set;

/**
 * The pictures of the TV's "Continue watching" row, kept by the app: a server on the home network is usually plain
 * http, which the home screen doesn't load, and it may be asleep when the row is shown. The home screen reads them
 * here (content://org.superstation.tv.art/<name>): read only, and only the files this app saved — posters, nothing
 * else, which is why any app may read them.
 */
public final class ArtProvider extends ContentProvider {
    static final String AUTHORITY = "org.superstation.tv.art";
    private static final String NAME = "[0-9a-f]{40}\\.img";
    private static final int MAX_BYTES = 8 * 1024 * 1024;

    private static File dir(Context c) {
        File d = new File(c.getCacheDir(), "art");
        if (!d.isDirectory()) d.mkdirs();
        return d;
    }

    /** The file's name for a picture's address. */
    static String nameOf(String url) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-1").digest(url.getBytes("UTF-8"));
            StringBuilder b = new StringBuilder();
            for (byte x : h) b.append(String.format("%02x", x));
            return b + ".img";
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    /**
     * The picture's address for the home screen: kept here when it could be fetched, else null. `cookie` goes only to
     * the server's own address (a picture from elsewhere never gets the session).
     */
    static String keep(Context c, String url, String origin, String cookie) {
        String name = nameOf(url);
        File f = new File(dir(c), name);
        if (f.length() > 0) return "content://" + AUTHORITY + "/" + name;
        File part = new File(dir(c), name + ".part");
        HttpURLConnection h = null;
        try {
            h = (HttpURLConnection) new URL(url).openConnection();
            h.setConnectTimeout(10000);
            h.setReadTimeout(15000);
            if (cookie != null && url.startsWith(origin + "/")) h.setRequestProperty("Cookie", cookie);
            if (h.getResponseCode() != 200) return null;
            int total = 0;
            try (InputStream in = h.getInputStream(); OutputStream out = new FileOutputStream(part)) {
                byte[] buf = new byte[16384];
                for (int n; (n = in.read(buf)) > 0; ) {
                    total += n;
                    if (total > MAX_BYTES) return null;
                    out.write(buf, 0, n);
                }
            }
            return total > 0 && part.renameTo(f) ? "content://" + AUTHORITY + "/" + name : null;
        } catch (Exception e) {
            return null;
        } finally {
            if (h != null) h.disconnect();
            part.delete();
        }
    }

    /** Only the pictures still in the row stay. */
    static void keepOnly(Context c, Set<String> names) {
        File[] files = dir(c).listFiles();
        if (files == null) return;
        for (File f : files) if (!names.contains(f.getName())) f.delete();
    }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new SecurityException("read only");
        String name = uri.getLastPathSegment();
        if (name == null || !name.matches(NAME)) throw new FileNotFoundException();
        File f = new File(dir(getContext()), name);
        if (!f.isFile()) throw new FileNotFoundException();
        return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri uri) { return "image/*"; }
    @Override public Cursor query(Uri uri, String[] p, String s, String[] a, String o) { return null; }
    @Override public Uri insert(Uri uri, ContentValues v) { return null; }
    @Override public int delete(Uri uri, String s, String[] a) { return 0; }
    @Override public int update(Uri uri, ContentValues v, String s, String[] a) { return 0; }
}
