import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  const rawBase = process.env.VITE_BASE_PATH || '/';
  const basePath = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  let resolvedOutDir = path.resolve(import.meta.dirname, 'dist');

  return {
    base: basePath,
    plugins: [
      react(),
      tailwindcss(),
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
          globIgnores: ['email-templates/**', 'uploads/**'],
          navigateFallback: `${basePath}index.html`,
          navigateFallbackDenylist: [/^\/api\//, /^\/uploads\//],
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
