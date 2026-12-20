#!/usr/bin/env node
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const root = process.cwd();
const port = 4175;
const baseUrl = `http://127.0.0.1:${port}`;
const outDir = path.join(root, 'docs/QA/v3');

function resolveChromiumExecutable() {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell',
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

async function waitForServer(url, timeoutMs = 15000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server did not become ready at ${url}`);
}

const ROUTES = [
  { slug: 'home', path: '/' },
  { slug: 'now', path: '/now' },
  { slug: 'read', path: '/read/1' },
  { slug: 'quran', path: '/quran' },
  { slug: 'prayer', path: '/prayer' },
  { slug: 'azkar', path: '/azkar' },
  { slug: 'more', path: '/more' },
  { slug: 'settings', path: '/settings' },
];

const VIEWPORTS = [
  { name: '360x640', width: 360, height: 640 },
  { name: '390x844', width: 390, height: 844 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1440x900', width: 1440, height: 900 },
];

const THEMES = ['light', 'dark'];

async function main() {
  if (!fs.existsSync(path.join(root, 'dist/index.html'))) {
    throw new Error('dist/index.html not found. Run npm run build first.');
  }

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const viteBin = path.join(root, 'node_modules/vite/bin/vite.js');
  const server = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'],
    { cwd: root, stdio: ['ignore', 'ignore', 'pipe'], detached: false }
  );
  let serverStderr = '';
  server.stderr?.on('data', (chunk) => {
    serverStderr += chunk.toString();
  });

  const executablePath = resolveChromiumExecutable();
  let browser;

  try {
    await waitForServer(baseUrl).catch((err) => {
      if (serverStderr.trim()) {
        throw new Error(`${err.message}\nPreview stderr:\n${serverStderr}`);
      }
      throw err;
    });

    browser = await chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });

    const captures = [];
    const consoleErrors = [];
    const overflows = [];

    // Capture Splash screenshots in light & dark on 390x844 before marking intro seen
    for (const theme of THEMES) {
      const splashCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const splashPage = await splashCtx.newPage();
      await splashPage.addInitScript((t) => {
        try {
          localStorage.removeItem('fareed_intro_seen_v2');
          localStorage.setItem(
            'fareed_app_settings_v2',
            JSON.stringify({ version: 2, theme: t, onboardingCompleted: true })
          );
        } catch {
          // ignore
        }
      }, theme);
      await splashPage.goto(baseUrl, { waitUntil: 'domcontentloaded' });
      await splashPage.waitForTimeout(850);
      const splashFile = path.join(outDir, `splash-390x844-${theme}.png`);
      await splashPage.screenshot({ path: splashFile });
      captures.push(splashFile);
      await splashCtx.close();
    }

    // Capture 64 screenshots across routes x viewports x themes
    for (const theme of THEMES) {
      for (const vp of VIEWPORTS) {
        const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
        const page = await context.newPage();

        page.on('console', (msg) => {
          if (msg.type() === 'error') {
            const text = msg.text();
            // Ignore offline/network asset fetch errors for external reciter audio if sandbox offline
            if (!text.includes('ERR_NAME_NOT_RESOLVED') && !text.includes('Failed to load resource')) {
              consoleErrors.push(`[${vp.name}-${theme}] ${text}`);
            }
          }
        });

        await page.addInitScript((t) => {
          try {
            localStorage.setItem('fareed_intro_seen_v2', '1');
            localStorage.setItem(
              'fareed_app_settings_v2',
              JSON.stringify({ version: 2, theme: t, onboardingCompleted: true })
            );
          } catch {
            // ignore
          }
        }, theme);

        for (const route of ROUTES) {
          await page.goto(`${baseUrl}${route.path}`, { waitUntil: 'load' });
          await page.waitForTimeout(550);

          const skipBtn = page.getByRole('button', { name: 'تخطي' });
          if (await skipBtn.isVisible().catch(() => false)) {
            await skipBtn.click().catch(() => {});
            await page.waitForTimeout(300);
          }

          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth > window.innerWidth
          );
          if (overflow) {
            overflows.push(`${route.slug}-${vp.name}-${theme}`);
          }

          const file = path.join(outDir, `${route.slug}-${vp.name}-${theme}.png`);
          await page.screenshot({ path: file });
          captures.push(file);
        }

        await context.close();
      }
    }

    const md5Set = new Set();
    const hashes = captures.map((file) => {
      const md5 = crypto.createHash('md5').update(fs.readFileSync(file)).digest('hex');
      md5Set.add(md5);
      return { file: path.relative(root, file), md5 };
    });

    const summary = {
      totalCaptured: captures.length,
      uniqueMd5Count: md5Set.size,
      allHashesUnique: md5Set.size === captures.length,
      overflows,
      consoleErrors,
      hashes,
    };

    fs.writeFileSync(path.join(outDir, 'qa-summary.json'), JSON.stringify(summary, null, 2));
    console.log(
      JSON.stringify(
        {
          totalCaptured: summary.totalCaptured,
          uniqueMd5Count: summary.uniqueMd5Count,
          allHashesUnique: summary.allHashesUnique,
          overflowCount: overflows.length,
          consoleErrorsCount: consoleErrors.length,
        },
        null,
        2
      )
    );

    if (!summary.allHashesUnique || overflows.length > 0 || consoleErrors.length > 0) {
      console.error('QA v3 capture detected issues:', { overflows, consoleErrors });
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server && !server.killed) {
      server.kill('SIGKILL');
    }
  }
}

main()
  .then(() => {
    process.exit(process.exitCode || 0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
