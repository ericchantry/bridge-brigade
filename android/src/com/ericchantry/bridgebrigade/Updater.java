package com.ericchantry.bridgebrigade;

import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.regex.*;
import java.util.zip.*;

/**
 * Finds and installs game updates from GitHub. Plain Java, so it can be tested off the phone.
 *
 * version.json on the main branch names the newest game files (www.zip) and the newest app (the APK),
 * each with its SHA-256. A download is only used if its hash matches, and the switch to a new game
 * version is one rename, so a dropped connection can never leave a half-updated game behind.
 */
final class Updater {
    interface Progress { void at(int percent); }

    static final class Manifest {
        int game, app; String gameUrl, gameSha, appUrl, appSha, notes = "";
        static Manifest parse(String s) throws IOException {
            Manifest m = new Manifest();
            m.game = num(s, "game"); m.app = num(s, "app");
            m.gameUrl = str(s, "gameUrl"); m.gameSha = str(s, "gameSha256");
            m.appUrl = str(s, "appUrl"); m.appSha = str(s, "appSha256");
            return m;
        }
        private static int num(String s, String k) throws IOException { Matcher m = Pattern.compile("\"" + k + "\"\\s*:\\s*(\\d{1,9})").matcher(s); if (!m.find()) throw new IOException("version.json has no " + k); return Integer.parseInt(m.group(1)); }
        private static String str(String s, String k) throws IOException { Matcher m = Pattern.compile("\"" + k + "\"\\s*:\\s*\"([^\"]*)\"").matcher(s); if (!m.find()) throw new IOException("version.json has no " + k); return m.group(1); }
    }

    private final File root; private final String base; private final int bundled;

    /** @param root private folder for downloaded versions  @param base address updates must come from  @param bundled game version inside the APK */
    Updater(File root, String base, int bundled) { this.root = root; this.base = base; this.bundled = bundled; root.mkdirs(); }

    /** Newest complete downloaded version that beats the one inside the APK, or null to use the APK's copy. */
    File current() {
        File best = null; int n = bundled; File[] all = root.listFiles();
        if (all != null) for (File f : all) { int v = versionOf(f); if (v > n && new File(f, "index.html").isFile()) { n = v; best = f; } }
        return best;
    }
    int currentVersion() { File f = current(); return f == null ? bundled : versionOf(f); }
    private static int versionOf(File f) { Matcher m = Pattern.compile("game-(\\d{1,9})").matcher(f.getName()); return m.matches() ? Integer.parseInt(m.group(1)) : -1; }

    Manifest check(int timeoutMs) throws IOException {
        // the time on the end stops GitHub's cache from serving an old answer
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        copy(base + "version.json?t=" + System.currentTimeMillis(), out, timeoutMs, 64 * 1024, null);
        return Manifest.parse(new String(out.toByteArray(), StandardCharsets.UTF_8));
    }

    /** Downloads and switches to the manifest's game version. */
    void installGame(Manifest m, Progress p) throws Exception {
        File zip = new File(root, "download.zip"), tmp = new File(root, "unpacking"), dest = new File(root, "game-" + m.game);
        wipe(tmp); fetch(m.gameUrl, m.gameSha, zip, p); tmp.mkdirs();
        String home = tmp.getCanonicalPath() + File.separator; long total = 0; int files = 0;
        try (ZipInputStream in = new ZipInputStream(new BufferedInputStream(new FileInputStream(zip)))) {
            byte[] b = new byte[65536];
            for (ZipEntry e; (e = in.getNextEntry()) != null; ) {
                File f = new File(tmp, e.getName());
                if (!f.getCanonicalPath().startsWith(home)) throw new IOException("Unsafe path in update: " + e.getName());
                if (e.isDirectory()) { f.mkdirs(); continue; }
                if (++files > 500) throw new IOException("Too many files in update");
                f.getParentFile().mkdirs();
                try (OutputStream o = new FileOutputStream(f)) { for (int n; (n = in.read(b)) > 0; ) { total += n; if (total > 200L << 20) throw new IOException("Update is too large"); o.write(b, 0, n); } }
            }
        }
        zip.delete();
        if (!new File(tmp, "index.html").isFile()) throw new IOException("Update has no index.html");
        wipe(dest); if (!tmp.renameTo(dest)) throw new IOException("Could not switch to the update");
    }

    /** Removes every downloaded version except the one in use. */
    void tidy() { File keep = current(); File[] all = root.listFiles(); if (all != null) for (File f : all) if (!f.equals(keep)) wipe(f); }

    void fetch(String url, String sha, File to, Progress p) throws Exception {
        if (!url.startsWith(base)) throw new IOException("Update points outside the game's own repository");
        MessageDigest d = MessageDigest.getInstance("SHA-256");
        try (OutputStream o = new FileOutputStream(to)) {
            copy(url, new OutputStream() {
                @Override public void write(int b) throws IOException { o.write(b); d.update((byte) b); }
                @Override public void write(byte[] b, int off, int n) throws IOException { o.write(b, off, n); d.update(b, off, n); }
            }, 15000, 120L << 20, p);
        }
        StringBuilder h = new StringBuilder(); for (byte b : d.digest()) h.append(String.format("%02x", b));
        if (!h.toString().equalsIgnoreCase(sha)) { to.delete(); throw new IOException("Download was damaged (hash does not match)"); }
    }

    private static void copy(String url, OutputStream out, int timeoutMs, long max, Progress p) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(timeoutMs); c.setReadTimeout(timeoutMs); c.setRequestProperty("Cache-Control", "no-cache");
        try {
            if (c.getResponseCode() != 200) throw new IOException("GitHub answered " + c.getResponseCode());
            long len = c.getContentLength(), done = 0; int shown = -1; byte[] b = new byte[65536];
            try (InputStream in = c.getInputStream()) {
                for (int n; (n = in.read(b)) > 0; ) { done += n; if (done > max) throw new IOException("Download is too large"); out.write(b, 0, n); if (p != null && len > 0) { int q = (int) (done * 100 / len); if (q != shown) p.at(shown = q); } }
            }
            if (len > 0 && done != len) throw new IOException("Download stopped early");
        } finally { c.disconnect(); }
    }

    static void wipe(File f) { File[] kids = f.listFiles(); if (kids != null) for (File k : kids) wipe(k); f.delete(); }
}
