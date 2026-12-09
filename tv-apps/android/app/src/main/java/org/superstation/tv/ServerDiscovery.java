package org.superstation.tv;

import android.content.Context;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Finds Superstation servers on the home network without typing an IP address:
 *  1. Zeroconf / mDNS DNS-SD (`_superstation._tcp.`) via Android's NsdManager, plus `superstation.local`.
 *  2. A fast parallel check of `/api/discover` (and `/api/modern/bootstrap` for older servers or Docker bridge setups
 *     where UDP multicast 5353 isn't forwarded out of the container) across the TV's /24 LAN subnet.
 */
final class ServerDiscovery {
    private static final String SERVICE_TYPE = "_superstation._tcp.";
    private static final int[] DEFAULT_PORTS = new int[]{8080, 8060, 3000};

    interface Listener {
        void onServerFound(String name, String url);
        void onScanFinished(boolean foundAny);
    }

    private final Context appContext;
    private final Listener listener;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ConcurrentHashMap<String, Boolean> seenUrls = new ConcurrentHashMap<>();
    private final Queue<NsdServiceInfo> resolveQueue = new ArrayDeque<>();

    private volatile boolean stopped;
    private boolean resolving;
    private WifiManager.MulticastLock multicastLock;
    private NsdManager nsdManager;
    private NsdManager.DiscoveryListener discoveryListener;
    private ExecutorService executor;

    ServerDiscovery(Context context, Listener listener) {
        this.appContext = context.getApplicationContext();
        this.listener = listener;
    }

    void start() {
        stopped = false;
        acquireMulticast();
        startNsd();
        startHttpSweep();
    }

    void stop() {
        if (stopped) return;
        stopped = true;
        if (nsdManager != null && discoveryListener != null) {
            try { nsdManager.stopServiceDiscovery(discoveryListener); } catch (Throwable ignored) {}
        }
        discoveryListener = null;
        synchronized (resolveQueue) {
            resolveQueue.clear();
            resolving = false;
        }
        if (executor != null) {
            executor.shutdownNow();
            executor = null;
        }
        releaseMulticast();
    }

    private void acquireMulticast() {
        try {
            WifiManager wm = (WifiManager) appContext.getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                multicastLock = wm.createMulticastLock("superstation-zeroconf");
                multicastLock.setReferenceCounted(false);
                multicastLock.acquire();
            }
        } catch (Throwable ignored) {
        }
    }

    private void releaseMulticast() {
        try {
            if (multicastLock != null && multicastLock.isHeld()) multicastLock.release();
        } catch (Throwable ignored) {
        }
        multicastLock = null;
    }

    private void report(final String rawName, final String rawUrl) {
        if (stopped) return;
        final String url = MainActivity.tidy(rawUrl);
        if (url.isEmpty()) return;
        if (seenUrls.putIfAbsent(url.toLowerCase(), Boolean.TRUE) != null) return;
        final String name = (rawName == null || rawName.trim().isEmpty()) ? "Superstation" : rawName.trim();
        mainHandler.post(() -> {
            if (!stopped) listener.onServerFound(name, url);
        });
    }

    private void startNsd() {
        try {
            nsdManager = (NsdManager) appContext.getSystemService(Context.NSD_SERVICE);
            if (nsdManager == null) return;
            discoveryListener = new NsdManager.DiscoveryListener() {
                @Override public void onStartDiscoveryFailed(String serviceType, int errorCode) {}
                @Override public void onStopDiscoveryFailed(String serviceType, int errorCode) {}
                @Override public void onDiscoveryStarted(String serviceType) {}
                @Override public void onDiscoveryStopped(String serviceType) {}
                @Override public void onServiceLost(NsdServiceInfo serviceInfo) {}

                @Override
                public void onServiceFound(NsdServiceInfo serviceInfo) {
                    if (stopped || serviceInfo == null) return;
                    enqueueResolve(serviceInfo);
                }
            };
            nsdManager.discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, discoveryListener);
        } catch (Throwable ignored) {
        }
    }

    private void enqueueResolve(NsdServiceInfo info) {
        synchronized (resolveQueue) {
            resolveQueue.add(info);
            if (!resolving) {
                resolving = true;
                resolveNextLocked();
            }
        }
    }

    private void resolveNextLocked() {
        if (stopped || nsdManager == null) {
            resolving = false;
            resolveQueue.clear();
            return;
        }
        final NsdServiceInfo next = resolveQueue.poll();
        if (next == null) {
            resolving = false;
            return;
        }
        try {
            nsdManager.resolveService(next, new NsdManager.ResolveListener() {
                @Override
                public void onResolveFailed(NsdServiceInfo serviceInfo, int errorCode) {
                    synchronized (resolveQueue) { resolveNextLocked(); }
                }

                @Override
                public void onServiceResolved(NsdServiceInfo resolved) {
                    handleResolved(resolved);
                    synchronized (resolveQueue) { resolveNextLocked(); }
                }
            });
        } catch (Throwable t) {
            synchronized (resolveQueue) { resolveNextLocked(); }
        }
    }

    private void handleResolved(NsdServiceInfo info) {
        if (stopped || info == null) return;
        InetAddress host = info.getHost();
        int port = info.getPort();
        if (host == null || port <= 0) return;

        String hostAddr = host.getHostAddress();
        if (hostAddr == null || hostAddr.isEmpty()) return;
        int pct = hostAddr.indexOf('%');
        if (pct > 0) hostAddr = hostAddr.substring(0, pct);
        if (!(host instanceof Inet4Address) && hostAddr.contains(":")) {
            hostAddr = "[" + hostAddr + "]";
        }

        String proto = "http";
        String name = info.getServiceName();
        try {
            Map<String, byte[]> attrs = info.getAttributes();
            if (attrs != null) {
                byte[] p = attrs.get("proto");
                if (p != null && p.length > 0) {
                    String pv = new String(p, StandardCharsets.UTF_8).trim();
                    if ("https".equalsIgnoreCase(pv) || "http".equalsIgnoreCase(pv)) proto = pv.toLowerCase();
                }
                byte[] n = attrs.get("name");
                if (n != null && n.length > 0) {
                    String nv = new String(n, StandardCharsets.UTF_8).trim();
                    if (!nv.isEmpty()) name = nv;
                }
            }
        } catch (Throwable ignored) {
        }
        report(name, proto + "://" + hostAddr + ":" + port);
    }

    private void startHttpSweep() {
        final List<String> targets = buildTargets();
        if (targets.isEmpty()) return;
        executor = Executors.newFixedThreadPool(24, r -> {
            Thread t = new Thread(r, "superstation-discover");
            t.setDaemon(true);
            return t;
        });
        final AtomicInteger remaining = new AtomicInteger(targets.size());
        for (final String baseUrl : targets) {
            executor.execute(() -> {
                try {
                    if (!stopped) probeServer(baseUrl);
                } finally {
                    if (remaining.decrementAndGet() == 0 && !stopped) {
                        mainHandler.post(() -> {
                            if (!stopped) listener.onScanFinished(!seenUrls.isEmpty());
                        });
                    }
                }
            });
        }
    }

    private List<String> buildTargets() {
        List<String> list = new ArrayList<>();
        for (int port : DEFAULT_PORTS) {
            list.add("http://superstation.local:" + port);
            list.add("http://superstation:" + port);
        }
        List<String> prefixes = localIpv4Prefixes();
        for (String prefix : prefixes) {
            for (int port : DEFAULT_PORTS) {
                for (int i = 1; i <= 254; i++) {
                    list.add("http://" + prefix + i + ":" + port);
                }
            }
        }
        return list;
    }

    private List<String> localIpv4Prefixes() {
        List<String> prefixes = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> ifs = NetworkInterface.getNetworkInterfaces();
            if (ifs == null) return prefixes;
            for (NetworkInterface nif : Collections.list(ifs)) {
                if (!nif.isUp() || nif.isLoopback()) continue;
                for (InetAddress addr : Collections.list(nif.getInetAddresses())) {
                    if (!(addr instanceof Inet4Address) || addr.isLoopbackAddress()) continue;
                    String ip = addr.getHostAddress();
                    if (ip == null || ip.startsWith("169.254.")) continue;
                    int dot = ip.lastIndexOf('.');
                    if (dot > 0) {
                        String p = ip.substring(0, dot + 1);
                        if (!prefixes.contains(p)) prefixes.add(p);
                    }
                }
            }
        } catch (Throwable ignored) {
        }
        return prefixes;
    }

    private void probeServer(String baseUrl) {
        // 1. New Zeroconf endpoint (/api/discover)
        JSONObject d = getJson(baseUrl + "/api/discover");
        if (d != null && "superstation".equalsIgnoreCase(d.optString("app"))) {
            String proto = "https".equalsIgnoreCase(d.optString("proto")) ? "https" : "http";
            String url = proto.equals("https") ? baseUrl.replaceFirst("^http://", "https://") : baseUrl;
            report(d.optString("name", "Superstation"), url);
            return;
        }
        // 2. Fallback for existing Superstation 3.x servers (/api/modern/bootstrap)
        JSONObject b = getJson(baseUrl + "/api/modern/bootstrap");
        if (b != null && b.has("brand") && b.has("signedIn")) {
            report(b.optString("brand", "Superstation"), baseUrl);
        }
    }

    private JSONObject getJson(String urlStr) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(urlStr).openConnection();
            conn.setConnectTimeout(450);
            conn.setReadTimeout(700);
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("Accept", "application/json");
            int code = conn.getResponseCode();
            if (code != 200) return null;
            String ct = conn.getContentType();
            if (ct == null || !ct.toLowerCase().contains("json")) return null;
            InputStream in = conn.getInputStream();
            BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            char[] buf = new char[512];
            int n;
            while ((n = reader.read(buf)) > 0 && sb.length() < 4096) {
                sb.append(buf, 0, n);
            }
            reader.close();
            return new JSONObject(sb.toString());
        } catch (Throwable ignored) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}
