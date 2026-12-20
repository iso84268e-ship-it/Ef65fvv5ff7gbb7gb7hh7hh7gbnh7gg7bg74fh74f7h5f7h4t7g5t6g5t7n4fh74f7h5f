#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

const root = process.cwd();
const port = 4174;
const baseUrl = `http://127.0.0.1:${port}`;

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

const ROUTES = ['/', '/quran', '/now', '/read/1', '/prayer', '/azkar', '/more', '/settings'];

async function main() {
  if (!fs.existsSync(path.join(root, 'dist/index.html'))) {
    throw new Error('dist/index.html not found. Run npm run build first.');
  }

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

    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();

    await page.addInitScript(() => {
      try {
        localStorage.setItem('fareed_intro_seen_v2', '1');
        localStorage.setItem(
          'fareed_app_settings_v2',
          JSON.stringify({ version: 2, theme: 'light', onboardingCompleted: true })
        );
      } catch {
        // ignore
      }
    });

    const report = [];
    let totalSeriousOrCritical = 0;

    for (const route of ROUTES) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'load' });
      await page.waitForTimeout(700);
      const skipBtn = page.getByRole('button', { name: 'تخطي' });
      if (await skipBtn.isVisible().catch(() => false)) {
        await skipBtn.click().catch(() => {});
        await page.waitForTimeout(350);
      }

      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();

      const blocking = axe.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious'
      );
      totalSeriousOrCritical += blocking.length;

      report.push({
        route,
        passes: axe.passes.length,
        violations: axe.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.length,
          help: v.help,
        })),
      });
    }

    await context.close();
    console.log(JSON.stringify({ totalSeriousOrCritical, report }, null, 2));

    if (totalSeriousOrCritical > 0) {
      console.error('\naudit:a11y FAILED: critical/serious violations detected.');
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
