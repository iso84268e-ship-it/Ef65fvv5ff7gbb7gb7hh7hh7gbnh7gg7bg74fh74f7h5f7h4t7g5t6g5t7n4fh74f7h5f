import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const outImagesDir = path.join(root, 'public/assets/images');
const resourcesDir = path.join(root, 'resources');
const tauriIconsDir = path.join(root, 'src-tauri/icons');

fs.mkdirSync(outImagesDir, { recursive: true });
fs.mkdirSync(resourcesDir, { recursive: true });
fs.mkdirSync(tauriIconsDir, { recursive: true });

function run(cmd, args) {
  execFileSync(cmd, args, { stdio: 'inherit' });
}

function resolvePortraitSource() {
  const cliIdx = process.argv.indexOf('--portrait');
  if (cliIdx >= 0 && process.argv[cliIdx + 1]) {
    const candidate = path.resolve(root, process.argv[cliIdx + 1]);
    if (fs.existsSync(candidate)) return candidate;
    throw new Error(`Portrait source not found: ${candidate}`);
  }
  const candidates = [
    path.join(root, 'public/assets/images/reciter-portrait-1024.webp'),
    path.join(root, 'public/assets/images/reciter-portrait-512.jpg'),
    path.join(root, 'public/reciter_avatar.jpg'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error(
    'No reciter portrait source found. Expected public/assets/images/reciter-portrait-1024.webp or reciter-portrait-512.jpg.'
  );
}

function main() {
  const sourcePath = resolvePortraitSource();
  console.log(`Generating all app icons directly from reciter portrait: ${sourcePath}`);

  const masterIconPath = path.join(resourcesDir, 'icon-master.png');
  const iconPngPath = path.join(resourcesDir, 'icon.png');
  const iconBgPath = path.join(resourcesDir, 'icon-background.png');
  const iconFgPath = path.join(resourcesDir, 'icon-foreground.png');
  const iconOnlyPath = path.join(resourcesDir, 'icon-only.png');

  // 1024x1024 crisp square portrait master (north-biased so the face is centered nicely)
  run('convert', [
    sourcePath,
    '-auto-orient',
    '-strip',
    '-resize', '1024x1024^',
    '-gravity', 'north',
    '-extent', '1024x1024',
    '-colorspace', 'sRGB',
    '-depth', '8',
    '-background', '#F8F5EE',
    '-alpha', 'remove',
    '-alpha', 'off',
    `PNG24:${masterIconPath}`,
  ]);

  // Adaptive icon solid warm-cream background (harmonizes seamlessly with the portrait)
  run('convert', [
    '-size', '1024x1024',
    'gradient:#F8F5EE-#EAE3D5',
    '-colorspace', 'sRGB',
    '-depth', '8',
    '-alpha', 'off',
    `PNG24:${iconBgPath}`,
  ]);

  // Full portrait with subtle rounded-safe 1024x1024 opaque export for Capacitor legacy/iOS icons
  fs.copyFileSync(masterIconPath, iconPngPath);

  // Foreground portrait scaled gently inside the adaptive safe zone (full-bleed circular crop friendly)
  run('convert', [
    masterIconPath,
    '-strip',
    '-resize', '900x900',
    '-background', 'none',
    '-gravity', 'center',
    '-extent', '1024x1024',
    '-colorspace', 'sRGB',
    '-depth', '8',
    '-alpha', 'set',
    `PNG32:${iconFgPath}`,
  ]);
  fs.copyFileSync(masterIconPath, iconOnlyPath);

  // Web & PWA icons (8-bit sRGB opaque PNG)
  run('convert', [masterIconPath, '-strip', '-resize', '192x192', '-colorspace', 'sRGB', '-depth', '8', '-alpha', 'off', `PNG24:${path.join(root, 'public/pwa-192x192.png')}`]);
  run('convert', [masterIconPath, '-strip', '-resize', '512x512', '-colorspace', 'sRGB', '-depth', '8', '-alpha', 'off', `PNG24:${path.join(root, 'public/app-icon-512.png')}`]);

  // Maskable 512x512 with generous safe-zone margin (82% circular portrait on warm cream gradient)
  run('convert', [
    iconBgPath,
    '(',
    masterIconPath,
    '-resize', '840x840',
    '(',
    '-size', '840x840',
    'xc:black',
    '-fill', 'white',
    '-draw', 'circle 420,420 420,0',
    ')',
    '-alpha', 'off',
    '-compose', 'CopyOpacity',
    '-composite',
    ')',
    '-gravity', 'center',
    '-compose', 'Over',
    '-composite',
    '-strip',
    '-resize', '512x512',
    '-colorspace', 'sRGB',
    '-depth', '8',
    '-alpha', 'off',
    `PNG24:${path.join(root, 'public/pwa-maskable-512x512.png')}`,
  ]);

  // iOS Apple Touch Icon (180x180 opaque 8-bit PNG)
  run('convert', [
    masterIconPath,
    '-strip',
    '-resize', '180x180',
    '-colorspace', 'sRGB',
    '-depth', '8',
    '-background', '#F8F5EE',
    '-alpha', 'remove',
    '-alpha', 'off',
    `PNG24:${path.join(root, 'public/apple-touch-icon.png')}`,
  ]);

  // Favicon (circular portrait embedded at 16, 32, 48px)
  run('convert', [
    masterIconPath,
    '-strip',
    '-resize', '256x256',
    '(',
    '-size', '256x256',
    'xc:black',
    '-fill', 'white',
    '-draw', 'circle 128,128 128,0',
    ')',
    '-alpha', 'off',
    '-compose', 'CopyOpacity',
    '-composite',
    '-colorspace', 'sRGB',
    '-depth', '8',
    '-define', 'icon:auto-resize=48,32,16',
    path.join(root, 'public/favicon.ico'),
  ]);

  // Capacitor splash screens (light + dark, 8-bit sRGB opaque PNG for Xcode actool & Android)
  const tmpCircle = path.join(resourcesDir, '.tmp-splash-portrait.png');
  run('convert', [
    masterIconPath,
    '-resize', '520x520',
    '(',
    '-size', '520x520',
    'xc:black',
    '-fill', 'white',
    '-draw', 'circle 260,260 260,0',
    ')',
    '-alpha', 'off',
    '-compose', 'CopyOpacity',
    '-composite',
    '-colorspace', 'sRGB',
    '-depth', '8',
    `PNG32:${tmpCircle}`,
  ]);
  run('convert', [
    '-size', '2732x2732', 'xc:#F8F5EE',
    tmpCircle, '-gravity', 'center', '-compose', 'Over', '-composite',
    '-strip',
    '-colorspace', 'sRGB',
    '-depth', '8',
    '-alpha', 'off',
    `PNG24:${path.join(resourcesDir, 'splash.png')}`,
  ]);
  run('convert', [
    '-size', '2732x2732', 'xc:#111412',
    tmpCircle, '-gravity', 'center', '-compose', 'Over', '-composite',
    '-strip',
    '-colorspace', 'sRGB',
    '-depth', '8',
    '-alpha', 'off',
    `PNG24:${path.join(resourcesDir, 'splash-dark.png')}`,
  ]);
  if (fs.existsSync(tmpCircle)) fs.unlinkSync(tmpCircle);

  // Tauri v2 desktop icons MUST be 8-bit RGBA (colorType 6) for tauri-build/codegen & bundlers
  const tauriIcon512Path = path.join(tauriIconsDir, 'icon.png');
  run('convert', [masterIconPath, '-strip', '-resize', '32x32', '-colorspace', 'sRGB', '-depth', '8', '-alpha', 'set', `PNG32:${path.join(tauriIconsDir, '32x32.png')}`]);
  run('convert', [masterIconPath, '-strip', '-resize', '128x128', '-colorspace', 'sRGB', '-depth', '8', '-alpha', 'set', `PNG32:${path.join(tauriIconsDir, '128x128.png')}`]);
  run('convert', [masterIconPath, '-strip', '-resize', '256x256', '-colorspace', 'sRGB', '-depth', '8', '-alpha', 'set', `PNG32:${path.join(tauriIconsDir, '128x128@2x.png')}`]);
  run('convert', [masterIconPath, '-strip', '-resize', '512x512', '-colorspace', 'sRGB', '-depth', '8', '-alpha', 'set', `PNG32:${tauriIcon512Path}`]);
  run('convert', [tauriIcon512Path, '-strip', '-define', 'icon:auto-resize=256,128,64,48,32,16', path.join(tauriIconsDir, 'icon.ico')]);

  // If a custom external portrait was passed, also update the bundled portrait formats
  if (process.argv.includes('--portrait')) {
    for (const size of [256, 512, 1024]) {
      const base = path.join(outImagesDir, `reciter-portrait-${size}`);
      run('convert', [masterIconPath, '-strip', '-resize', `${size}x${size}`, '-quality', '84', `${base}.webp`]);
      if (size === 512) {
        run('convert', [masterIconPath, '-strip', '-resize', `${size}x${size}`, '-quality', '86', `${base}.jpg`]);
      }
    }
  }

  console.log('Generated all portrait-based app icons, splashes, favicons, and desktop icons.');
}

main();
