import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeVersionCode,
  patchAndroidManifest,
  patchBuildGradle,
  patchVariablesGradle,
} from '../../scripts/configure-android-release.mjs';

const root = process.cwd();

const SAMPLE_GRADLE = `
android {
    namespace "com.islamramadan.fareedhussein"
    defaultConfig {
        applicationId "com.islamramadan.fareedhussein"
        minSdkVersion rootProject.ext.minSdkVersion
        targetSdkVersion rootProject.ext.targetSdkVersion
        versionCode 1
        versionName "1.0"
    }
    buildTypes {
        release {
            minifyEnabled false
        }
    }
}
`;

const SAMPLE_VARS = `
ext {
    minSdkVersion = 24
    compileSdkVersion = 37
    targetSdkVersion = 37
}
`;

const SAMPLE_MANIFEST = `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:allowBackup="false">
    </application>
</manifest>`;

describe('Android In-Place Update, Maximum Device Compatibility & Portrait Icon Pipeline', () => {
  it('monotonically increments versionCode, locks appId, enables Universal ABI/MultiDex and V1+V2+V3 signing', () => {
    expect(computeVersionCode({ GITHUB_RUN_NUMBER: '7' })).toBe(1007);
    expect(computeVersionCode({ GITHUB_RUN_NUMBER: '8' })).toBe(1008);
    expect(computeVersionCode({ ANDROID_VERSION_CODE: '2500' })).toBe(2500);

    const patched = patchBuildGradle(SAMPLE_GRADLE, {
      versionCode: 1008,
      versionName: '1.0.1',
      enableReleaseSigning: true,
      storeFilePath: 'release.keystore',
    });

    expect(patched).toContain('applicationId "com.islamramadan.fareedhussein"');
    expect(patched).toContain('versionCode 1008');
    expect(patched).toContain('versionName "1.0.1"');
    expect(patched).toContain('multiDexEnabled true');
    expect(patched).toContain("abiFilters 'armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64'");
    expect(patched).toContain('enable false');
    expect(patched).toContain('useLegacyPackaging true');
    expect(patched).toContain('enableV1Signing true');
    expect(patched).toContain('enableV2Signing true');
    expect(patched).toContain('enableV3Signing true');
  });

  it('targets compileSdk 37 with minSdk 24, stable targetSdk 35, and avoids restricted/hardware-blocking flags in AndroidManifest', () => {
    const vars = patchVariablesGradle(SAMPLE_VARS);
    expect(vars).toContain('minSdkVersion = 24');
    expect(vars).toContain('compileSdkVersion = 37');
    expect(vars).toContain('targetSdkVersion = 35');

    const manifest = patchAndroidManifest(SAMPLE_MANIFEST);
    expect(manifest).toContain('android:installLocation="auto"');
    expect(manifest).toContain('android:allowBackup="true"');
    expect(manifest).not.toContain('android:extractNativeLibs');
    expect(manifest).not.toContain('android.permission.USE_EXACT_ALARM');
    expect(manifest).toContain('android.hardware.sensor.compass');
    expect(manifest).toContain('android:required="false"');
  });

  it('wires configure-android-release.mjs, Android SDK 35/36/37, Node 24, and portrait icon sync into Android workflows', () => {
    const androidWf = fs.readFileSync(path.join(root, '.github/workflows/android.yml'), 'utf8');
    const releaseWf = fs.readFileSync(path.join(root, '.github/workflows/release.yml'), 'utf8');

    for (const wf of [androidWf, releaseWf]) {
      expect(wf).toContain('node scripts/configure-android-release.mjs');
      expect(wf).toContain('ANDROID_KEYSTORE_BASE64');
      expect(wf).toContain('assembleRelease');
      expect(wf).toContain("node-version: '24'");
      expect(wf).toContain('platforms;android-37');
      expect(wf).toContain('platforms;android-36');
      expect(wf).toContain('platforms;android-35');
    }
  });

  it('has portrait-generated PWA/iOS icons present in public/ and resources/', () => {
    for (const rel of [
      'public/pwa-192x192.png',
      'public/app-icon-512.png',
      'public/pwa-maskable-512x512.png',
      'public/apple-touch-icon.png',
      'public/favicon.ico',
      'resources/icon.png',
      'resources/icon-foreground.png',
      'resources/icon-background.png',
    ]) {
      const full = path.join(root, rel);
      expect(fs.existsSync(full)).toBe(true);
      expect(fs.statSync(full).size).toBeGreaterThan(1000);
    }
  });

  it('registers native Android background Adhan service, alarm receiver, location permissions, and bundles local MP3 audio assets', () => {
    const manifest = patchAndroidManifest(SAMPLE_MANIFEST);
    expect(manifest).toContain('android.permission.ACCESS_FINE_LOCATION');
    expect(manifest).toContain('android.permission.ACCESS_COARSE_LOCATION');
    expect(manifest).toContain('android.permission.SCHEDULE_EXACT_ALARM');
    expect(manifest).toContain('android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK');
    expect(manifest).toContain('android.permission.RECEIVE_BOOT_COMPLETED');
    expect(manifest).toContain('AdhanAlarmReceiver');
    expect(manifest).toContain('AdhanPlaybackService');

    for (const rel of [
      'scripts/android-native/AdhanAlarmReceiver.java',
      'scripts/android-native/AdhanPlaybackService.java',
      'scripts/android-native/NativeAdhanPlugin.java',
    ]) {
      const full = path.join(root, rel);
      expect(fs.existsSync(full)).toBe(true);
      expect(fs.statSync(full).size).toBeGreaterThan(4_000);
    }

    const pluginJava = fs.readFileSync(
      path.join(root, 'scripts/android-native/NativeAdhanPlugin.java'),
      'utf8'
    );
    expect(pluginJava).toContain('public void getCurrentLocation');
    expect(pluginJava).toContain('LocationManagerCompat.isLocationEnabled');
    expect(pluginJava).toContain('ACCESS_FINE_LOCATION');
    expect(pluginJava).toContain('openLocationSettings');

    for (const rel of [
      'public/audio/adhan/adhan_alafasy_fajr.mp3',
      'public/audio/adhan/adhan_makkah_fajr.mp3',
      'public/audio/adhan/adhan_minshawi.mp3',
      'public/audio/azkar/azkar_evening.mp3',
      'public/audio/azkar/azkar_sleep.mp3',
    ]) {
      const full = path.join(root, rel);
      expect(fs.existsSync(full)).toBe(true);
      expect(fs.statSync(full).size).toBeGreaterThan(40_000);
    }
    expect(fs.existsSync(path.join(root, 'public/audio/azkar/azkar_morning.mp3'))).toBe(false);
  });

  it('wires native Google Play Services account picker plugin and play-services-auth dependency', async () => {
    const { buildMainActivityJava } = await import('../../scripts/configure-android-release.mjs');
    const patched = patchBuildGradle(SAMPLE_GRADLE, {
      versionCode: 1009,
      versionName: '1.0.1',
      enableReleaseSigning: true,
    });
    expect(patched).toContain('com.google.android.gms:play-services-auth:21.3.0');
    expect(buildMainActivityJava()).toContain('registerPlugin(NativeGoogleAuthPlugin.class);');

    const googlePluginPath = path.join(root, 'scripts/android-native/NativeGoogleAuthPlugin.java');
    expect(fs.existsSync(googlePluginPath)).toBe(true);
    const java = fs.readFileSync(googlePluginPath, 'utf8');
    expect(java).toContain('@CapacitorPlugin(name = "NativeGoogleAuth")');
    expect(java).toContain('.requestIdToken(webClientId)');
    expect(java).toContain('startActivityForResult(call, signInIntent, "handleGoogleSignInResult")');
    expect(java).toContain('client.signOut()');
  });
});
