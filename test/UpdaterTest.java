package com.ericchantry.bridgebrigade;
import com.sun.net.httpserver.*; import java.io.*; import java.net.*; import java.nio.file.*; import java.security.*; import java.util.*; import java.util.zip.*;
/** Runs the real updater against a stand-in for GitHub. Run with tools/test.sh */
public class UpdaterTest {
    static Map<String, byte[]> site = new HashMap<>(); static int cut = 0; static int fails = 0;
    static String sha(byte[] b) throws Exception { StringBuilder s = new StringBuilder(); for (byte x : MessageDigest.getInstance("SHA-256").digest(b)) s.append(String.format("%02x", x)); return s.toString(); }
    static byte[] zip(String... kv) throws Exception { ByteArrayOutputStream o = new ByteArrayOutputStream(); try (ZipOutputStream z = new ZipOutputStream(o)) { for (int i = 0; i < kv.length; i += 2) { z.putNextEntry(new ZipEntry(kv[i])); z.write(kv[i + 1].getBytes()); } } return o.toByteArray(); }
    static void ok(String what, boolean t) { System.out.println((t ? "pass  " : "FAIL  ") + what); if (!t) fails++; }
    static String err(Run r) { try { r.go(); return null; } catch (Exception e) { return String.valueOf(e.getMessage()); } } interface Run { void go() throws Exception; }
    static void release(String base, int v, byte[] z, String sum) { site.put("/dist/game-" + v + ".zip", z); site.put("/version.json", ("{\"game\": " + v + ", \"gameUrl\": \"" + base + "dist/game-" + v + ".zip\", \"gameSha256\": \"" + sum + "\", \"app\": 1, \"appUrl\": \"" + base + "dist/a.apk\", \"appSha256\": \"x\"}").getBytes()); }
    public static void main(String[] a) throws Exception {
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        s.createContext("/", x -> { byte[] b = site.get(x.getRequestURI().getPath()); if (b == null) { x.sendResponseHeaders(404, -1); x.close(); return; } x.sendResponseHeaders(200, b.length); OutputStream o = x.getResponseBody(); if (cut > 0 && b.length > cut) { o.write(b, 0, cut); o.flush(); try { o.close(); } catch (IOException e) {} x.close(); return; } o.write(b); x.close(); }); s.start();
        String base = "http://127.0.0.1:" + s.getAddress().getPort() + "/"; File root = Files.createTempDirectory("bb").toFile(); Updater u = new Updater(root, base, 3);
        ok("starts on the version inside the APK", u.current() == null && u.currentVersion() == 3);
        ok("missing repo (404) is reported, nothing changes", err(() -> u.check(2000)).contains("404") && u.currentVersion() == 3);
        byte[] z = zip("index.html", "four", "tex/a.jpg", "pic"); release(base, 4, z, sha(z)); Updater.Manifest m = u.check(2000); List<Integer> seen = new ArrayList<>(); u.installGame(m, seen::add);
        ok("newer game installs and becomes current", u.currentVersion() == 4 && new String(Files.readAllBytes(new File(u.current(), "index.html").toPath())).equals("four") && new File(u.current(), "tex/a.jpg").isFile());
        ok("progress reaches 100%", seen.get(seen.size() - 1) == 100);
        ok("a restart still finds the update", new Updater(root, base, 3).currentVersion() == 4);
        ok("a newer APK's own copy wins over an older download", new Updater(root, base, 9).current() == null);
        byte[] z5 = zip("index.html", "five"); release(base, 5, z5, sha(z)); ok("wrong hash is refused", err(() -> u.installGame(u.check(2000), null)).contains("hash") && u.currentVersion() == 4);
        byte[] big = zip("index.html", new Random(1).ints(60000, 32, 126).collect(StringBuilder::new, StringBuilder::appendCodePoint, StringBuilder::append).toString()); release(base, 5, big, sha(big)); cut = 9000; site.put("/version.json", site.get("/version.json"));
        Updater.Manifest m5 = u.check(2000); ok("dropped connection leaves the old game working", err(() -> u.installGame(m5, null)) != null && u.currentVersion() == 4 && u.current() != null); cut = 0; u.installGame(m5, null); ok("and the next try succeeds", u.currentVersion() == 5);
        byte[] evil = zip("index.html", "x", "../../escape.txt", "bad"); release(base, 6, evil, sha(evil)); ok("files that try to escape their folder are refused", err(() -> u.installGame(u.check(2000), null)).contains("Unsafe") && u.currentVersion() == 5 && !new File(root.getParentFile(), "escape.txt").exists());
        byte[] empty = zip("readme.txt", "x"); release(base, 7, empty, sha(empty)); ok("an update without a game is refused", err(() -> u.installGame(u.check(2000), null)).contains("index.html") && u.currentVersion() == 5);
        Updater.Manifest far = u.check(2000); far.gameUrl = "http://example.com/x.zip"; ok("downloads from anywhere else are refused", err(() -> u.installGame(far, null)).contains("outside"));
        site.put("/version.json", "<html>oops".getBytes()); ok("a broken version.json is refused", err(() -> u.check(2000)).contains("version.json"));
        u.tidy(); ok("old versions are cleaned up", root.listFiles().length == 1 && u.currentVersion() == 5);
        s.stop(0); long t = System.currentTimeMillis(); ok("offline: gives up quickly and keeps playing", err(() -> u.check(2000)) != null && System.currentTimeMillis() - t < 3000 && u.currentVersion() == 5);
        System.out.println(fails == 0 ? "all passed" : fails + " failed"); System.exit(fails);
    }
}
