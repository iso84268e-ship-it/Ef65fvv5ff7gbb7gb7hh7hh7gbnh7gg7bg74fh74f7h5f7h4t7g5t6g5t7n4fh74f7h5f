package com.islamramadan.fareedhussein;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.Enumeration;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipInputStream;

/**
 * In-place lightweight web-bundle delta updater.
 * Downloads only the small UI/content zip (~3-4 MB) instead of the full 38 MB APK,
 * verifies SHA-256, extracts safely (Zip-Slip protected), preserves APK bundled
 * audio/ files locally without re-downloading them, and swaps the WebView base path.
 */
@CapacitorPlugin(name = "DeltaUpdate")
public class DeltaUpdatePlugin extends Plugin {
    public static final String PREFS_NAME = "fareed_delta_update_v1";
    public static final String KEY_OTA_VERSION_CODE = "ota_version_code";
    public static final String KEY_OTA_VERSION_NAME = "ota_version_name";
    public static final String OTA_DIR_NAME = "ota_web_bundle";

    private static final int MAX_REDIRECTS = 5;

    public static long getInstalledNativeVersionCode(Context context) {
        try {
            PackageInfo pi = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                return pi.getLongVersionCode();
            }
            return pi.versionCode;
        } catch (Exception e) {
            return 0L;
        }
    }

    public static String getActiveOtaPathIfValid(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        int otaCode = prefs.getInt(KEY_OTA_VERSION_CODE, 0);
        long nativeCode = getInstalledNativeVersionCode(context);
        File otaDir = new File(context.getFilesDir(), OTA_DIR_NAME);
        File indexFile = new File(otaDir, "index.html");

        if (otaCode <= 0 || !indexFile.exists() || !indexFile.isFile()) {
            return null;
        }
        // If user installed a newer full APK, clear stale OTA bundle so APK assets win
        if (nativeCode >= otaCode) {
            deleteRecursive(otaDir);
            prefs.edit().clear().apply();
            return null;
        }
        return otaDir.getAbsolutePath();
    }

    @PluginMethod
    public void getAppVersionInfo(PluginCall call) {
        Context context = getContext();
        long nativeCode = getInstalledNativeVersionCode(context);
        String nativeName = "1.0.1";
        try {
            PackageInfo pi = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            if (pi.versionName != null) nativeName = pi.versionName;
        } catch (Exception ignored) {}

        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        int otaCode = prefs.getInt(KEY_OTA_VERSION_CODE, 0);
        String otaName = prefs.getString(KEY_OTA_VERSION_NAME, "");
        boolean otaActive = getActiveOtaPathIfValid(context) != null;

        JSObject ret = new JSObject();
        ret.put("nativeVersionCode", nativeCode);
        ret.put("nativeVersionName", nativeName);
        ret.put("otaVersionCode", otaActive ? otaCode : 0);
        ret.put("otaVersionName", otaActive ? otaName : "");
        ret.put("effectiveVersionCode", otaActive ? Math.max(nativeCode, otaCode) : nativeCode);
        ret.put("effectiveVersionName", otaActive && !otaName.isEmpty() ? otaName : nativeName);
        call.resolve(ret);
    }

    @PluginMethod
    public void clearDeltaUpdate(PluginCall call) {
        Context context = getContext();
        File otaDir = new File(context.getFilesDir(), OTA_DIR_NAME);
        deleteRecursive(otaDir);
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply();
        JSObject ret = new JSObject();
        ret.put("cleared", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void applyDeltaUpdate(PluginCall call) {
        String downloadUrl = call.getString("downloadUrl", "");
        String expectedSha256 = call.getString("sha256", "").trim().toLowerCase();
        int targetVersionCode = call.getInt("versionCode", 0);
        String targetVersionName = call.getString("versionName", "");

        if (downloadUrl == null || !downloadUrl.startsWith("https://")) {
            call.reject("رابط التحديث غير صالح (يجب أن يبدأ بـ https://).");
            return;
        }
        if (targetVersionCode <= 0) {
            call.reject("رقم الإصدار غير صالح.");
            return;
        }

        Context context = getContext();
        new Thread(() -> {
            File zipFile = new File(context.getCacheDir(), "delta_update_pkg.zip");
            File stagingDir = new File(context.getFilesDir(), OTA_DIR_NAME + "_staging");
            File liveDir = new File(context.getFilesDir(), OTA_DIR_NAME);
            File backupDir = new File(context.getFilesDir(), OTA_DIR_NAME + "_backup");

            try {
                emitProgress(1, "downloading", "جاري الاتصال بخادم التحديثات...");
                downloadFileFollowingRedirects(downloadUrl, zipFile);

                if (!expectedSha256.isEmpty()) {
                    emitProgress(82, "verifying", "جاري التحقق من سلامة حزمة التحديث...");
                    String actualSha = computeSha256(zipFile);
                    if (!actualSha.equalsIgnoreCase(expectedSha256)) {
                        throw new IOException("SHA-256 mismatch for delta update package.");
                    }
                }

                emitProgress(88, "extracting", "جاري استبدال ملفات التطبيق الجديدة...");
                deleteRecursive(stagingDir);
                if (!stagingDir.mkdirs() && !stagingDir.exists()) {
                    throw new IOException("Failed to create staging directory.");
                }
                unzipSafely(zipFile, stagingDir);

                File indexCheck = new File(stagingDir, "index.html");
                if (!indexCheck.exists() || !indexCheck.isFile()) {
                    throw new IOException("Delta bundle missing index.html.");
                }

                // Copy bundled audio/ from APK assets locally (0 internet bytes!) so offline audio keeps working
                emitProgress(94, "audio", "جاري ربط الملفات الصوتية المحلية...");
                File audioOut = new File(stagingDir, "audio");
                if (!audioOut.exists()) {
                    copyBundledAudioFromApk(context, stagingDir);
                }

                // Atomic-style swap with rollback backup
                deleteRecursive(backupDir);
                if (liveDir.exists()) {
                    liveDir.renameTo(backupDir);
                }
                if (!stagingDir.renameTo(liveDir)) {
                    if (backupDir.exists()) backupDir.renameTo(liveDir);
                    throw new IOException("Failed to activate new delta bundle.");
                }
                deleteRecursive(backupDir);
                zipFile.delete();

                SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                prefs.edit()
                    .putInt(KEY_OTA_VERSION_CODE, targetVersionCode)
                    .putString(KEY_OTA_VERSION_NAME, targetVersionName)
                    .apply();

                emitProgress(100, "done", "تم التحديث بنجاح — جاري إعادة التحميل...");

                new Handler(Looper.getMainLooper()).post(() -> {
                    try {
                        if (bridge != null) {
                            bridge.setServerBasePath(liveDir.getAbsolutePath());
                            if (bridge.getWebView() != null) {
                                bridge.getWebView().reload();
                            }
                        }
                    } catch (Exception ignored) {}
                    JSObject ret = new JSObject();
                    ret.put("ok", true);
                    ret.put("versionCode", targetVersionCode);
                    ret.put("versionName", targetVersionName);
                    call.resolve(ret);
                });
            } catch (Exception e) {
                zipFile.delete();
                deleteRecursive(stagingDir);
                new Handler(Looper.getMainLooper()).post(() ->
                    call.reject("تعذر تثبيت التحديث الخفيف: " + (e.getMessage() != null ? e.getMessage() : "خطأ غير متوقع"))
                );
            }
        }).start();
    }

    private void emitProgress(int percent, String stage, String label) {
        JSObject data = new JSObject();
        data.put("percent", Math.max(0, Math.min(100, percent)));
        data.put("stage", stage);
        data.put("label", label);
        notifyListeners("deltaProgress", data);
    }

    private void downloadFileFollowingRedirects(String initialUrl, File dest) throws IOException {
        String currentUrl = initialUrl;
        HttpURLConnection conn = null;
        for (int i = 0; i < MAX_REDIRECTS; i++) {
            URL url = new URL(currentUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15_000);
            conn.setReadTimeout(30_000);
            conn.setRequestProperty("User-Agent", "FareedHusseinQuran-DeltaUpdater/1.0");
            int code = conn.getResponseCode();
            if (code == HttpURLConnection.HTTP_MOVED_PERM
                || code == HttpURLConnection.HTTP_MOVED_TEMP
                || code == 307
                || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || !loc.startsWith("https://")) {
                    throw new IOException("Invalid HTTPS redirect.");
                }
                currentUrl = loc;
                continue;
            }
            if (code != HttpURLConnection.HTTP_OK) {
                conn.disconnect();
                throw new IOException("HTTP " + code);
            }
            break;
        }
        if (conn == null) throw new IOException("Connection failed.");

        long total = conn.getContentLengthLong();
        long readTotal = 0;
        int lastPct = 1;
        try (InputStream in = new BufferedInputStream(conn.getInputStream());
             FileOutputStream out = new FileOutputStream(dest)) {
            byte[] buf = new byte[16 * 1024];
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
                readTotal += n;
                if (total > 0) {
                    int pct = Math.min(80, Math.max(2, (int) ((readTotal * 80L) / total)));
                    if (pct > lastPct) {
                        lastPct = pct;
                        emitProgress(pct, "downloading", "جاري تنزيل ملفات التحديث (" + pct + "%)...");
                    }
                }
            }
        } finally {
            conn.disconnect();
        }
    }

    private static String computeSha256(File file) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (FileInputStream fis = new FileInputStream(file)) {
            byte[] buf = new byte[16 * 1024];
            int n;
            while ((n = fis.read(buf)) != -1) {
                md.update(buf, 0, n);
            }
        }
        StringBuilder sb = new StringBuilder();
        for (byte b : md.digest()) {
            sb.append(String.format("%02x", b));
        }
        return sb.toString();
    }

    private static void unzipSafely(File zipFile, File targetDir) throws IOException {
        String targetCanonical = targetDir.getCanonicalPath() + File.separator;
        try (ZipInputStream zis = new ZipInputStream(new BufferedInputStream(new FileInputStream(zipFile)))) {
            ZipEntry entry;
            byte[] buf = new byte[16 * 1024];
            while ((entry = zis.getNextEntry()) != null) {
                File outFile = new File(targetDir, entry.getName());
                String outCanonical = outFile.getCanonicalPath();
                if (!outCanonical.startsWith(targetCanonical) && !outCanonical.equals(targetDir.getCanonicalPath())) {
                    throw new IOException("Unsafe zip entry blocked: " + entry.getName());
                }
                if (entry.isDirectory()) {
                    outFile.mkdirs();
                } else {
                    File parent = outFile.getParentFile();
                    if (parent != null && !parent.exists()) parent.mkdirs();
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        int n;
                        while ((n = zis.read(buf)) != -1) {
                            fos.write(buf, 0, n);
                        }
                    }
                }
                zis.closeEntry();
            }
        }
    }

    private static void copyBundledAudioFromApk(Context context, File stagingDir) {
        String prefix = "assets/public/audio/";
        String apkPath = context.getApplicationInfo().sourceDir;
        if (apkPath == null) return;
        byte[] buf = new byte[16 * 1024];
        try (ZipFile apkZip = new ZipFile(apkPath)) {
            Enumeration<? extends ZipEntry> entries = apkZip.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                String name = entry.getName();
                if (!name.startsWith(prefix) || entry.isDirectory()) continue;
                String rel = name.substring("assets/public/".length());
                File outFile = new File(stagingDir, rel);
                File parent = outFile.getParentFile();
                if (parent != null && !parent.exists()) parent.mkdirs();
                try (InputStream in = apkZip.getInputStream(entry);
                     FileOutputStream out = new FileOutputStream(outFile)) {
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        out.write(buf, 0, n);
                    }
                }
            }
        } catch (Exception ignored) {
            // Non-fatal: remote/bundled fallback remains available
        }
    }

    private static void deleteRecursive(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteRecursive(child);
                }
            }
        }
        file.delete();
    }
}
