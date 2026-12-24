import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const APP_ID = 'com.islamramadan.fareedhussein';

/**
 * Pure patcher for Capacitor's generated `android/app/build.gradle`.
 * Ensures:
 *  - `applicationId` stays locked forever to `com.islamramadan.fareedhussein`
 *  - `versionCode` strictly increases on every CI build (enabling in-place updates)
 *  - `versionName` tracks `package.json` version
 *  - Universal ABI support (32-bit armeabi-v7a, 64-bit arm64-v8a, x86, x86_64)
 *  - `multiDexEnabled true` for older/low-memory Android devices
 *  - V1 + V2 + V3 APK signing schemes for maximum compatibility (Android 6–16+)
 */
export function patchBuildGradle(gradleContent, options) {
  const {
    applicationId = APP_ID,
    versionCode,
    versionName,
    enableReleaseSigning = false,
    storeFilePath = 'release.keystore',
  } = options;

  if (!Number.isInteger(versionCode) || versionCode < 1) {
    throw new Error(`Invalid Android versionCode: ${versionCode}`);
  }
  const safeVersionName = String(versionName || '1.0.1').replace(/[^0-9A-Za-z._-]/g, '');

  let next = gradleContent;

  // Lock applicationId so updates always match the installed package
  if (/applicationId\s+["'][^"']+["']/.test(next)) {
    next = next.replace(
      /applicationId\s+["'][^"']+["']/,
      `applicationId "${applicationId}"`
    );
  }

  // Strictly monotonic versionCode (never resets to 1)
  if (/versionCode\s+\d+/.test(next)) {
    next = next.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
  } else {
    next = next.replace(
      /(defaultConfig\s*\{)/,
      `$1\n        versionCode ${versionCode}`
    );
  }

  // Synced versionName
  if (/versionName\s+["'][^"']*["']/.test(next)) {
    next = next.replace(
      /versionName\s+["'][^"']*["']/,
      `versionName "${safeVersionName}"`
    );
  } else {
    next = next.replace(
      /(versionCode\s+\d+)/,
      `$1\n        versionName "${safeVersionName}"`
    );
  }

  // Broad device compatibility: MultiDex + Universal ABI filters (32-bit + 64-bit + x86)
  if (!next.includes('multiDexEnabled')) {
    next = next.replace(
      /(defaultConfig\s*\{)/,
      `$1\n        multiDexEnabled true`
    );
  }
  if (!next.includes('abiFilters')) {
    next = next.replace(
      /(defaultConfig\s*\{)/,
      `$1\n        ndk {\n            abiFilters 'armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64'\n        }`
    );
  }
  if (!next.includes('splits {')) {
    next = next.replace(
      /(buildTypes\s*\{)/,
      `splits {\n        abi {\n            enable false\n        }\n    }\n\n    $1`
    );
  }
  if (!next.includes('useLegacyPackaging')) {
    next = next.replace(
      /(buildTypes\s*\{)/,
      `packaging {\n        jniLibs {\n            useLegacyPackaging true\n        }\n    }\n\n    $1`
    );
  }

  // Configure persistent release signing with V1+V2+V3 so ALL Android versions install updates seamlessly
  if (enableReleaseSigning) {
    const releaseConfigBody = `        release {
            def ksFile = file("${storeFilePath}")
            if (ksFile.exists() && System.getenv("KEYSTORE_PASS")) {
                storeFile ksFile
                storePassword System.getenv("KEYSTORE_PASS")
                keyAlias System.getenv("KEY_ALIAS")
                keyPassword System.getenv("KEY_PASS")
                enableV1Signing true
                enableV2Signing true
                enableV3Signing true
            }
        }`;

    if (!/signingConfigs\s*\{/.test(next)) {
      const signingBlock = `\n    signingConfigs {\n${releaseConfigBody}\n    }\n`;
      next = next.replace(/(buildTypes\s*\{)/, `${signingBlock}\n    $1`);
    } else if (!/signingConfigs\s*\{[\s\S]*?\brelease\s*\{/.test(next)) {
      next = next.replace(/(signingConfigs\s*\{)/, `$1\n${releaseConfigBody}`);
    }

    if (!/buildTypes\s*\{[\s\S]*?signingConfig\s+signingConfigs\.release/.test(next)) {
      const buildTypesIdx = next.search(/buildTypes\s*\{/);
      if (buildTypesIdx !== -1) {
        const before = next.slice(0, buildTypesIdx);
        const after = next.slice(buildTypesIdx).replace(
          /(release\s*\{)/,
          `$1\n            signingConfig signingConfigs.release`
        );
        next = before + after;
      }
    }
  } else if (!/signingConfigs\s*\{[\s\S]*?\bdebug\s*\{/.test(next)) {
    const debugBlock = `\n    signingConfigs {\n        debug {\n            enableV1Signing true\n            enableV2Signing true\n            enableV3Signing true\n        }\n    }\n`;
    next = next.replace(/(buildTypes\s*\{)/, `${debugBlock}\n    $1`);
  }

  // Native Google Play Services account picker dependency (NativeGoogleAuthPlugin)
  if (!next.includes('play-services-auth')) {
    const depLine = '    implementation "com.google.android.gms:play-services-auth:21.3.0"';
    if (/dependencies\s*\{/.test(next)) {
      next = next.replace(/(dependencies\s*\{)/, `$1\n${depLine}`);
    } else {
      next += `\ndependencies {\n${depLine}\n}\n`;
    }
  }

  return next;
}

/**
 * Ensures maximum device compatibility in `android/variables.gradle`.
 * Avoids preview SDKs that break package installers on mainstream phones.
 */
export function patchVariablesGradle(varsContent) {
  let next = varsContent;
  next = next.replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 24');
  next = next.replace(/compileSdkVersion\s*=\s*\d+/, 'compileSdkVersion = 37');
  next = next.replace(/targetSdkVersion\s*=\s*\d+/, 'targetSdkVersion = 35');
  return next;
}

/**
 * Ensures maximum hardware/storage compatibility in `AndroidManifest.xml`:
 *  - `android:installLocation="auto"` for low-storage phones
 *  - `android:allowBackup="true"` to keep user data across updates
 *  - Strips legacy `android:extractNativeLibs` (AGP 9 requires `packaging.jniLibs.useLegacyPackaging` in build.gradle)
 *  - Marks optional sensors/hardware as `required="false"` so budget phones aren't blocked
 */
export function patchAndroidManifest(manifestContent) {
  let next = manifestContent;

  if (!next.includes('android:installLocation=')) {
    next = next.replace(
      /<manifest\b/,
      '<manifest android:installLocation="auto"'
    );
  }

  if (next.includes('android:allowBackup="false"')) {
    next = next.replace('android:allowBackup="false"', 'android:allowBackup="true"');
  }

  next = next.replace(/\s+android:extractNativeLibs="[^"]*"/g, '');

  const requiredPermissions = [
    'android.permission.ACCESS_FINE_LOCATION',
    'android.permission.ACCESS_COARSE_LOCATION',
    'android.permission.RECEIVE_BOOT_COMPLETED',
    'android.permission.WAKE_LOCK',
    'android.permission.VIBRATE',
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
    'android.permission.SCHEDULE_EXACT_ALARM',
    'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
  ];
  const permLines = requiredPermissions
    .filter((p) => !next.includes(`android:name="${p}"`))
    .map((p) => `    <uses-permission android:name="${p}" />`);

  if (permLines.length > 0 && next.includes('</manifest>')) {
    next = next.replace('</manifest>', `${permLines.join('\n')}\n</manifest>`);
  }

  const optionalFeatures = [
    'android.hardware.sensor.compass',
    'android.hardware.location',
    'android.hardware.location.gps',
    'android.hardware.location.network',
    'android.hardware.touchscreen',
  ];
  const featureLines = optionalFeatures
    .filter((f) => !next.includes(`android:name="${f}"`))
    .map((f) => `    <uses-feature android:name="${f}" android:required="false" />`);

  if (featureLines.length > 0 && next.includes('</manifest>')) {
    next = next.replace('</manifest>', `${featureLines.join('\n')}\n</manifest>`);
  }

  if (!next.includes('AdhanPlaybackService') && next.includes('</application>')) {
    const components = `
        <receiver
            android:name=".AdhanAlarmReceiver"
            android:enabled="true"
            android:exported="false">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
                <action android:name="android.intent.action.QUICKBOOT_POWERON" />
                <action android:name="android.intent.action.TIME_SET" />
                <action android:name="android.intent.action.TIMEZONE_CHANGED" />
            </intent-filter>
        </receiver>

        <service
            android:name=".AdhanPlaybackService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="mediaPlayback" />`;
    next = next.replace('</application>', `${components}\n    </application>`);
  }

  return next;
}

/**
 * Replaces Capacitor's default MainActivity.java with an edge-to-edge-ready version that:
 *  - registers NativeAdhanPlugin before super.onCreate()
 *  - bridges live WindowInsets (status bar + notch + 3-button/gesture nav bar) into CSS vars
 *    `--native-inset-top` and `--native-inset-bottom`
 *  - deep-links notification tap routes cleanly into the SPA router
 */
export function buildMainActivityJava() {
  return `package ${APP_ID};

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.webkit.WebView;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private float lastTopDp = -1f;
    private float lastBottomDp = -1f;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeAdhanPlugin.class);
        registerPlugin(NativeGoogleAuthPlugin.class);
        registerPlugin(DeltaUpdatePlugin.class);
        super.onCreate(savedInstanceState);

        // If a verified lightweight delta bundle is installed, serve UI from it in-place
        String otaPath = DeltaUpdatePlugin.getActiveOtaPathIfValid(this);
        if (otaPath != null && bridge != null) {
            bridge.setServerBasePath(otaPath);
        }

        Window window = getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setNavigationBarContrastEnforced(false);
        }

        View root = findViewById(android.R.id.content);
        if (root != null) {
            ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
                Insets bars = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                float density = getResources().getDisplayMetrics().density;
                if (density <= 0f) density = 1f;
                float topDp = Math.round((bars.top / density) * 10f) / 10f;
                float bottomDp = Math.round((bars.bottom / density) * 10f) / 10f;
                if (topDp != lastTopDp || bottomDp != lastBottomDp) {
                    lastTopDp = topDp;
                    lastBottomDp = bottomDp;
                    pushInsetsToWebView(topDp, bottomDp);
                }
                return insets;
            });
            ViewCompat.requestApplyInsets(root);
        }

        handleNotificationRoute(getIntent());

        if (bridge != null && bridge.getWebView() != null) {
            bridge.getWebView().getSettings().setGeolocationEnabled(true);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleNotificationRoute(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        if (lastTopDp >= 0f || lastBottomDp >= 0f) {
            pushInsetsToWebView(Math.max(0f, lastTopDp), Math.max(0f, lastBottomDp));
        }
    }

    private void pushInsetsToWebView(float topDp, float bottomDp) {
        if (bridge == null) return;
        WebView webView = bridge.getWebView();
        if (webView == null) return;
        String js = "document.documentElement.style.setProperty('--native-inset-top','" + topDp + "px');"
            + "document.documentElement.style.setProperty('--native-inset-bottom','" + bottomDp + "px');";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    private void handleNotificationRoute(Intent intent) {
        if (intent == null) return;
        String route = intent.getStringExtra("route");
        if (route == null || route.isEmpty() || !route.startsWith("/")) return;
        if (bridge == null) return;
        WebView webView = bridge.getWebView();
        if (webView == null) return;
        String safe = route.replace("'", "");
        String js = "window.history.pushState({}, '', '" + safe + "'); window.dispatchEvent(new PopStateEvent('popstate'));";
        webView.postDelayed(() -> webView.evaluateJavascript(js, null), 600L);
    }
}
`;
}

function copyDirectoryFiles(srcDir, dstDir, extension) {
  if (!fs.existsSync(srcDir)) return 0;
  fs.mkdirSync(dstDir, { recursive: true });
  let count = 0;
  for (const file of fs.readdirSync(srcDir)) {
    if (extension && !file.endsWith(extension)) continue;
    fs.copyFileSync(path.join(srcDir, file), path.join(dstDir, file));
    count++;
  }
  return count;
}

export function computeVersionCode(env = process.env) {
  const explicit = Number(env.ANDROID_VERSION_CODE);
  if (Number.isInteger(explicit) && explicit > 1) return explicit;
  const runNumber = Number(env.GITHUB_RUN_NUMBER);
  if (Number.isInteger(runNumber) && runNumber > 0) return 1000 + runNumber;
  return 1001;
}

function main() {
  const root = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const gradlePath = path.join(root, 'android/app/build.gradle');
  if (!fs.existsSync(gradlePath)) {
    throw new Error(`Missing ${gradlePath}. Run "npx cap add android" first.`);
  }

  const versionCode = computeVersionCode(process.env);
  const versionName = pkg.version || '1.0.1';
  const ksPath = path.join(root, 'android/app/release.keystore');
  const enableReleaseSigning = fs.existsSync(ksPath) && Boolean(process.env.KEYSTORE_PASS);

  const raw = fs.readFileSync(gradlePath, 'utf8');
  const updated = patchBuildGradle(raw, {
    applicationId: APP_ID,
    versionCode,
    versionName,
    enableReleaseSigning,
    storeFilePath: 'release.keystore',
  });
  fs.writeFileSync(gradlePath, updated, 'utf8');

  const varsPath = path.join(root, 'android/variables.gradle');
  if (fs.existsSync(varsPath)) {
    fs.writeFileSync(varsPath, patchVariablesGradle(fs.readFileSync(varsPath, 'utf8')), 'utf8');
  }

  const manifestPath = path.join(root, 'android/app/src/main/AndroidManifest.xml');
  if (fs.existsSync(manifestPath)) {
    fs.writeFileSync(
      manifestPath,
      patchAndroidManifest(fs.readFileSync(manifestPath, 'utf8')),
      'utf8'
    );
  }

  // Copy native Java alarm/foreground service/plugin classes & updated MainActivity.java
  const javaDstDir = path.join(root, 'android/app/src/main/java/com/islamramadan/fareedhussein');
  const javaCount = copyDirectoryFiles(path.join(root, 'scripts/android-native'), javaDstDir, '.java');
  fs.mkdirSync(javaDstDir, { recursive: true });
  fs.writeFileSync(path.join(javaDstDir, 'MainActivity.java'), buildMainActivityJava(), 'utf8');

  // Bundle local Adhan MP3s into Android res/raw/ for instant zero-lag offline playback.
  // Spoken Azkar MP3s are intentionally excluded so Azkar reminders remain silent text-only.
  const rawDstDir = path.join(root, 'android/app/src/main/res/raw');
  const adhanAudioCount = copyDirectoryFiles(path.join(root, 'public/audio/adhan'), rawDstDir, '.mp3');
  const azkarAudioCount = 0;

  // Bundled Quran recitations remain strictly inside WebView assets (dist/audio/recitations/) to avoid duplicating bytes in APK
  const recitationsSrcDir = path.join(root, 'public/audio/recitations');
  const bundledRecitationAudioCount = fs.existsSync(recitationsSrcDir)
    ? fs.readdirSync(recitationsSrcDir).filter((f) => /\.(mp3|m4a|ogg|opus|wav)$/i.test(f)).length
    : 0;

  console.log(
    JSON.stringify({
      ok: true,
      applicationId: APP_ID,
      versionCode,
      versionName,
      universalAbi: true,
      releaseSigningConfigured: enableReleaseSigning,
      nativeJavaClasses: javaCount,
      rawAdhanAudioCount: adhanAudioCount,
      rawAzkarAudioCount: azkarAudioCount,
      bundledRecitationAudioCount,
    })
  );
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  main();
}
