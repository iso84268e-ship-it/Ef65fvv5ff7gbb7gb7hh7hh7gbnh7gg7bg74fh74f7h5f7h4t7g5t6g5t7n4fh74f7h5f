#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_ID, computeVersionCode } from './configure-android-release.mjs';

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function walkFiles(dir, baseDir = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, baseDir, out);
    } else if (entry.isFile()) {
      out.push({
        full,
        rel: path.relative(baseDir, full).replace(/\\/g, '/'),
        size: fs.statSync(full).size,
      });
    }
  }
  return out;
}

/**
 * Builds a pure, account-free update manifest and audio pack inventory.
 * Never includes credentials, tokens, user profiles, bookmarks, or private data.
 */
export function buildUpdateManifest({
  rootDir = process.cwd(),
  distDir = path.join(rootDir, 'dist'),
  env = process.env,
  signedForInPlaceUpdate = false,
  deltaZipName = 'FareedHusseinQuran-delta-web.zip',
  deltaSizeBytes = 0,
  deltaSha256 = '',
  fullApkName = 'FareedHusseinQuran-release.apk',
  fullApkSizeBytes = 0,
} = {}) {
  const pkgPath = path.join(rootDir, 'package.json');
  const pkg = fs.existsSync(pkgPath)
    ? JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
    : { version: '1.0.1' };

  const versionCode = computeVersionCode(env);
  const versionName = pkg.version || '1.0.1';

  const recitationsDir = fs.existsSync(path.join(distDir, 'audio/recitations'))
    ? path.join(distDir, 'audio/recitations')
    : path.join(rootDir, 'public/audio/recitations');

  const bundledSurahs = [];
  if (fs.existsSync(recitationsDir)) {
    for (const file of fs.readdirSync(recitationsDir).sort()) {
      const m = /^surah-(\d{1,3})\.(mp3|m4a|ogg|opus|wav)$/i.exec(file);
      if (!m) continue;
      const full = path.join(recitationsDir, file);
      const stat = fs.statSync(full);
      bundledSurahs.push({
        surahNumber: Number(m[1]),
        fileName: file,
        relativePath: `audio/recitations/${file}`,
        sizeBytes: stat.size,
        sha256: sha256File(full),
        bundled: true,
      });
    }
  }

  const allDistFiles = walkFiles(distDir);
  const webOnlyBytes = allDistFiles
    .filter((f) => !f.rel.startsWith('audio/') && !f.rel.startsWith('assets/aistudio/'))
    .reduce((sum, f) => sum + f.size, 0);
  const audioBytes = allDistFiles
    .filter((f) => f.rel.startsWith('audio/'))
    .reduce((sum, f) => sum + f.size, 0);

  return {
    schemaVersion: 1,
    appId: APP_ID,
    versionName,
    versionCode,
    minNativeVersionCode: Number(env.MIN_NATIVE_VERSION_CODE) || 1001,
    builtAt: new Date().toISOString(),
    signedForInPlaceUpdate: Boolean(signedForInPlaceUpdate),
    includesUserAccounts: false,
    updateStrategy: {
      deltaUiOnly: {
        artifact: deltaZipName,
        estimatedBytes: deltaSizeBytes || webOnlyBytes,
        sha256: deltaSha256,
        excludes: ['audio/**', 'assets/aistudio/**'],
        note: 'Lightweight web/content update pack for UI, Quran text, Azkar, and feature updates without re-downloading bundled MP3 audio.',
      },
      fullNativeApk: {
        artifact: fullApkName,
        sizeBytes: fullApkSizeBytes,
        requiresSameSigningKey: true,
        note: signedForInPlaceUpdate
          ? 'Signed with persistent project keystore — installs directly over previous signed versions without uninstalling.'
          : 'Debug-signed build — Android requires uninstalling previous builds signed with a different key. Configure ANDROID_KEYSTORE_BASE64 secrets for seamless in-place updates.',
      },
    },
    sizeBreakdown: {
      webOnlyBytes,
      audioBytes,
      totalDistBytes: webOnlyBytes + audioBytes,
    },
    bundledSurahs,
  };
}

function tryCreateDeltaZip(distDir, outputZipPath) {
  if (!fs.existsSync(distDir)) return { created: false, sizeBytes: 0, sha256: '' };
  if (fs.existsSync(outputZipPath)) {
    fs.rmSync(outputZipPath, { force: true });
  }
  try {
    execFileSync(
      'zip',
      [
        '-r',
        '-q',
        outputZipPath,
        '.',
        '-x',
        'audio/*',
        'audio/**/*',
        'assets/aistudio/*',
        'assets/aistudio/**/*',
      ],
      { cwd: distDir, stdio: 'ignore' }
    );
    const stat = fs.statSync(outputZipPath);
    return {
      created: true,
      sizeBytes: stat.size,
      sha256: sha256File(outputZipPath),
    };
  } catch {
    return { created: false, sizeBytes: 0, sha256: '' };
  }
}

function main() {
  const rootDir = process.cwd();
  const distDir = path.join(rootDir, 'dist');
  const outArgIdx = process.argv.indexOf('--out');
  const outDir =
    outArgIdx !== -1 && process.argv[outArgIdx + 1]
      ? path.resolve(rootDir, process.argv[outArgIdx + 1])
      : path.join(rootDir, 'artifacts/android');

  fs.mkdirSync(outDir, { recursive: true });

  const signedForInPlaceUpdate =
    Boolean(process.env.KEYSTORE_BASE64 && process.env.KEYSTORE_PASS) ||
    (fs.existsSync(path.join(rootDir, 'android/app/release.keystore')) &&
      Boolean(process.env.KEYSTORE_PASS));

  const releaseApk = path.join(outDir, 'FareedHusseinQuran-release.apk');
  const debugApk = path.join(outDir, 'FareedHusseinQuran-debug.apk');
  const activeApk = fs.existsSync(releaseApk)
    ? releaseApk
    : fs.existsSync(debugApk)
      ? debugApk
      : null;

  const deltaZipPath = path.join(outDir, 'FareedHusseinQuran-delta-web.zip');
  const zipRes = tryCreateDeltaZip(distDir, deltaZipPath);

  const manifest = buildUpdateManifest({
    rootDir,
    distDir,
    env: process.env,
    signedForInPlaceUpdate,
    deltaZipName: 'FareedHusseinQuran-delta-web.zip',
    deltaSizeBytes: zipRes.sizeBytes,
    deltaSha256: zipRes.sha256,
    fullApkName: activeApk ? path.basename(activeApk) : 'FareedHusseinQuran-release.apk',
    fullApkSizeBytes: activeApk ? fs.statSync(activeApk).size : 0,
  });

  fs.writeFileSync(
    path.join(outDir, 'update-manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );

  fs.writeFileSync(
    path.join(outDir, 'FareedHusseinQuran-audio-pack.json'),
    JSON.stringify(
      {
        schemaVersion: 1,
        appId: manifest.appId,
        versionName: manifest.versionName,
        versionCode: manifest.versionCode,
        includesUserAccounts: false,
        bundledSurahs: manifest.bundledSurahs,
      },
      null,
      2
    ),
    'utf8'
  );

  // Also place update-manifest.json inside dist/ when dist exists so web/PWA can read version metadata offline
  if (fs.existsSync(distDir)) {
    fs.writeFileSync(
      path.join(distDir, 'update-manifest.json'),
      JSON.stringify(manifest, null, 2),
      'utf8'
    );
  }

  console.log(
    JSON.stringify({
      ok: true,
      outDir,
      versionName: manifest.versionName,
      versionCode: manifest.versionCode,
      signedForInPlaceUpdate,
      deltaZipCreated: zipRes.created,
      deltaSizeBytes: zipRes.sizeBytes,
      fullApkSizeBytes: manifest.updateStrategy.fullNativeApk.sizeBytes,
      bundledSurahCount: manifest.bundledSurahs.length,
    })
  );
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  main();
}
