import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/** Unwrap CSS @layer blocks in emitted order so older Android WebViews (Chrome < 99) apply Tailwind v4 styles. */
function unwrapCssLayers(input: string): string {
  let out = '';
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];

    // Preserve comments verbatim
    if (ch === '/' && input[i + 1] === '*') {
      const end = input.indexOf('*/', i + 2);
      if (end === -1) {
        out += input.slice(i);
        break;
      }
      out += input.slice(i, end + 2);
      i = end + 2;
      continue;
    }

    // Preserve quoted strings verbatim
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < len) {
        if (input[j] === '\\') {
          j += 2;
          continue;
        }
        if (input[j] === quote) {
          j += 1;
          break;
        }
        j += 1;
      }
      out += input.slice(i, j);
      i = j;
      continue;
    }

    // Match @layer at-rule boundary
    if (ch === '@' && input.slice(i, i + 6).toLowerCase() === '@layer') {
      const next = input[i + 6];
      if (next === ' ' || next === '\t' || next === '\n' || next === '\r' || next === '{' || next === ';') {
        let j = i + 6;
        while (j < len && input[j] !== '{' && input[j] !== ';') {
          if (input[j] === '/' && input[j + 1] === '*') {
            const end = input.indexOf('*/', j + 2);
            j = end === -1 ? len : end + 2;
            continue;
          }
          j += 1;
        }
        if (j >= len) break;
        if (input[j] === ';') {
          // Drop bare @layer order statement (e.g. `@layer components;`)
          i = j + 1;
          continue;
        }
        // Scan matching closing brace for `@layer ... { ... }`
        let depth = 1;
        let k = j + 1;
        while (k < len && depth > 0) {
          const c = input[k];
          if (c === '/' && input[k + 1] === '*') {
            const end = input.indexOf('*/', k + 2);
            k = end === -1 ? len : end + 2;
            continue;
          }
          if (c === '"' || c === "'") {
            const q = c;
            k += 1;
            while (k < len) {
              if (input[k] === '\\') {
                k += 2;
                continue;
              }
              if (input[k] === q) {
                k += 1;
                break;
              }
              k += 1;
            }
            continue;
          }
          if (c === '{') depth += 1;
          else if (c === '}') depth -= 1;
          k += 1;
        }
        const inner = input.slice(j + 1, k - 1);
        out += unwrapCssLayers(inner);
        i = k;
        continue;
      }
    }

    out += ch;
    i += 1;
  }

  return out;
}

function isSingleCssValue(value: string): boolean {
  let depth = 0;
  const trimmed = value.trim();
  for (let i = 0; i < trimmed.length; i += 1) {
    const c = trimmed[i];
    if (c === '(') depth += 1;
    else if (c === ')' && depth > 0) depth -= 1;
    else if (depth === 0 && (c === ' ' || c === '\t' || c === '\n' || c === '\r')) {
      return false;
    }
  }
  return trimmed.length > 0;
}

/** Add non-breaking CSS fallbacks before modern declarations for older WebViews (Chrome 64–110 / Safari 12–15). */
function addLegacyCssFallbacks(css: string): string {
  const unwrapped = unwrapCssLayers(css);
  return unwrapped.replace(/([;{])([a-z-]+)\s*:\s*([^;{}]+)/gi, (full, sep: string, propRaw: string, valRaw: string) => {
    const prop = propRaw.toLowerCase();
    const val = valRaw.trim();
    const fallbacks: string[] = [];

    if (/\d+(?:\.\d+)?dvh\b/i.test(val)) {
      fallbacks.push(`${prop}:${val.replace(/(\d+(?:\.\d+)?)dvh\b/gi, '$1vh')}`);
    }

    if (prop === 'padding-inline' && isSingleCssValue(val)) {
      fallbacks.push(`padding-left:${val}`, `padding-right:${val}`);
    } else if (prop === 'margin-inline' && isSingleCssValue(val)) {
      fallbacks.push(`margin-left:${val}`, `margin-right:${val}`);
    } else if (prop === 'inset-inline' && isSingleCssValue(val)) {
      fallbacks.push(`left:${val}`, `right:${val}`);
    } else if (prop === 'inset' && isSingleCssValue(val)) {
      fallbacks.push(`top:${val}`, `right:${val}`, `bottom:${val}`, `left:${val}`);
    } else if (prop === 'backdrop-filter') {
      fallbacks.push(`-webkit-backdrop-filter:${val}`);
    }

    if (fallbacks.length === 0) return full;
    return `${sep}${fallbacks.join(';')};${propRaw}:${valRaw}`;
  });
}

export default defineConfig(() => {
  const rawBase = process.env.VITE_BASE_PATH || '/';
  const basePath = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  let resolvedOutDir = path.resolve(import.meta.dirname, 'dist');

  return {
    base: basePath,
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'sakina-legacy-webview-css',
        enforce: 'post',
        generateBundle(_options, bundle) {
          for (const asset of Object.values(bundle)) {
            if (asset.type === 'asset' && asset.fileName.endsWith('.css')) {
              const source = typeof asset.source === 'string' ? asset.source : Buffer.from(asset.source).toString('utf8');
              asset.source = addLegacyCssFallbacks(source);
            }
          }
        },
      },
      VitePWA({
        registerType: 'autoUpdate',
        injectRegister: false,
        includeAssets: [
          'favicon.ico',
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'app-icon-512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: basePath,
          name: 'القارئ فريد حسين',
          short_name: 'فريد حسين',
          description:
            'تطبيق تلاوات قرآنية للقارئ فريد حسين برواية حفص عن عاصم، مع المصحف الكامل، التزامن الصوتي الدقيق، مواقيت الصلاة، وحصن المسلم.',
          theme_color: '#0E5A4A',
          background_color: '#F8F5EE',
          display: 'standalone',
          dir: 'rtl',
          lang: 'ar',
          start_url: basePath,
          scope: basePath,
          icons: [
            {
              src: 'pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'app-icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: 'pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['email-templates/**', 'uploads/**', 'download.html'],
          navigateFallback: `${basePath}index.html`,
          navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//, /^\/download\.html$/],
          runtimeCaching: [
            {
              urlPattern: /\.(?:mp3|m4a|ogg|opus|wav)(?:\?.*)?$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'sakina-audio-range-cache',
                rangeRequests: true,
                cacheableResponse: {
                  statuses: [0, 200, 206],
                },
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
              },
            },
            {
              urlPattern: /\/uploads\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'sakina-direct-uploads-cache',
                rangeRequests: true,
                cacheableResponse: {
                  statuses: [0, 200, 206],
                },
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
              },
            },
            {
              urlPattern: /\.(?:avif|webp|png|jpg|jpeg|svg)(?:\?.*)?$/i,
              handler: 'StaleWhileRevalidate',
              options: {
                cacheName: 'sakina-images-cache',
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: process.env.ENABLE_PWA_DEV === 'true',
          type: 'module',
        },
      }),
      {
        name: 'sakina-spa-404-fallback',
        configResolved(config) {
          resolvedOutDir = path.resolve(config.root, config.build.outDir);
        },
        closeBundle() {
          const indexHtml = path.join(resolvedOutDir, 'index.html');
          const notFoundHtml = path.join(resolvedOutDir, '404.html');
          if (fs.existsSync(indexHtml)) {
            fs.copyFileSync(indexHtml, notFoundHtml);
          }
          // Strip AI Studio attachment scratch directory so screenshots & unoptimized raw uploads never bloat the APK/web bundle
          const aiStudioDir = path.join(resolvedOutDir, 'assets', 'aistudio');
          if (fs.existsSync(aiStudioDir)) {
            fs.rmSync(aiStudioDir, { recursive: true, force: true });
          }
        },
      },
      {
        name: 'sakina-disable-hmr-ws',
        apply: 'serve',
        transform(code, id) {
          if (process.env.ENABLE_HMR === 'true') return null;
          if (!id.replace(/\\/g, '/').includes('/vite/dist/client/client.mjs')) return null;
          return code
            .replace('async connect(handlers) {', 'async connect() { return;')
            .replace('await wsTransport.disconnect();', 'return;')
            .replace('wsTransport.send(data);', 'return;');
        },
      },
    ],
    build: {
      target: ['es2018', 'chrome64', 'safari12', 'edge79', 'firefox67'],
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react')) return 'vendor-react';
            if (id.includes('node_modules/firebase')) return 'vendor-firebase';
            return undefined;
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      allowedHosts: true,
      hmr: process.env.ENABLE_HMR === 'true',
      ws: process.env.ENABLE_HMR === 'true' ? {} : false,
    },
  };
});
