#!/usr/bin/env node
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const root = process.cwd();
const args = process.argv.slice(2);
const captureBefore = args.includes('--capture-before');
const reportOnly = args.includes('--report') || captureBefore;
const port = 4173;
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

function getBundleMetrics() {
  const assetsDir = path.join(root, 'dist/assets');
  if (!fs.existsSync(assetsDir)) return { initialJsKb: 0, totalJsKb: 0, files: [] };
  const files = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
  const sizes = files.map((f) => {
    const bytes = fs.statSync(path.join(assetsDir, f)).size;
    return { name: f, kb: Number((bytes / 1024).toFixed(2)) };
  });
  const totalJsKb = Number(sizes.reduce((a, b) => a + b.kb, 0).toFixed(2));
  const entry = sizes.find((s) => s.name.startsWith('index-')) || sizes[0];
  return {
    initialJsKb: entry ? entry.kb : 0,
    totalJsKb,
    files: sizes.sort((a, b) => b.kb - a.kb).slice(0, 10),
  };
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

async function main() {
  if (!fs.existsSync(path.join(root, 'dist/index.html'))) {
    throw new Error('dist/index.html not found. Run npm run build first.');
  }

  const viteBin = path.join(root, 'node_modules/vite/bin/vite.js');
  const server = spawn(
    process.execPath,
    [viteBin, 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort', '--bypass-lock'],
    {
      cwd: root,
      stdio: 'ignore',
      detached: false,
    }
  );

  const executablePath = resolveChromiumExecutable();
  let browser;

  try {
    await waitForServer(baseUrl);
    browser = await chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });

    const outDir = path.join(root, 'docs/QA/before');
    if (captureBefore) {
      fs.mkdirSync(outDir, { recursive: true });
    }

    const viewports = [
      { name: '360x640', width: 360, height: 640 },
      { name: '390x844', width: 390, height: 844 },
      { name: '768x1024', width: 768, height: 1024 },
      { name: '1440x900', width: 1440, height: 900 },
    ];

    const metrics = {
      bundle: getBundleMetrics(),
      viewports: {},
      screenshots: [],
      consoleErrors: [],
    };

    for (const vp of viewports) {
      const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await context.newPage();

      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          metrics.consoleErrors.push(`[${vp.name}] ${msg.text()}`);
        }
      });

      // Capture Splash first on 390x844 before marking intro seen
      if (captureBefore && vp.name === '390x844') {
        await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(800);
        const splashPath = path.join(outDir, `splash-${vp.name}.png`);
        await page.screenshot({ path: splashPath });
        metrics.screenshots.push(splashPath);
      }

      // Bypass splash cleanly for interactive screen audits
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

      await page.goto(baseUrl, { waitUntil: 'load' });
      await page.waitForTimeout(1000);
      // Dismiss splash if still animating
      const skipBtn = page.getByRole('button', { name: 'تخطي' });
      if (await skipBtn.isVisible().catch(() => false)) {
        await skipBtn.click().catch(() => {});
        await page.waitForTimeout(450);
      }

      const playerStats = await page.evaluate(() => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const interactive = Array.from(
          document.querySelectorAll('button, a, input, select, [role="button"], [role="slider"]')
        );
        const aboveFoldInteractive = interactive.filter((el) => {
          const r = el.getBoundingClientRect();
          const st = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && r.top < vh && r.bottom > 0 && st.visibility !== 'hidden';
        }).length;
        return {
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: vw,
          overflowX: document.documentElement.scrollWidth > vw,
          aboveFoldInteractive,
          totalDomNodes: document.querySelectorAll('*').length,
        };
      });

      if (captureBefore) {
        const p = path.join(outDir, `player-${vp.name}.png`);
        await page.screenshot({ path: p });
        metrics.screenshots.push(p);
      }

      // Helper to click primary navigation tab inside BottomNav (mobile/tablet) or SideRail (desktop)
      const navSelector =
        vp.width >= 1024
          ? 'aside[aria-label="شريط التنقل المكتبي"]'
          : 'nav[aria-label="التنقل الرئيسي"]';

      const clickNavTab = async (tabLabel) => {
        const btn = page
          .locator(navSelector)
          .getByRole('link', { name: tabLabel, exact: true })
          .or(page.locator(navSelector).getByRole('button', { name: tabLabel, exact: true }))
          .first();
        await btn.click();
        await page.waitForTimeout(550);
      };

      // Navigate to Surahs list
      await clickNavTab('المصحف');

      const surahsStats = await page.evaluate(() => {
        const vh = window.innerHeight;
        const main = document.querySelector('main');
        const rows = main
          ? Array.from(main.querySelectorAll('div, button')).filter((el) => {
              const r = el.getBoundingClientRect();
              const text = el.textContent || '';
              // Match top-level surah cards/rows that contain a surah revelation badge and ayah count
              return (
                r.width > 200 &&
                r.height >= 48 &&
                r.height <= 140 &&
                r.top >= 80 &&
                r.bottom <= vh - 60 &&
                /(مكية|مدنية)/.test(text) &&
                /آية/.test(text)
              );
            })
          : [];
        // Deduplicate nested elements keeping only outermost containers per vertical band
        const distinctBands = new Set(rows.map((el) => Math.round(el.getBoundingClientRect().top / 20)));
        return {
          surahRowsInViewport: distinctBands.size,
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
        };
      });

      if (captureBefore) {
        const p = path.join(outDir, `surahs-${vp.name}.png`);
        await page.screenshot({ path: p });
        metrics.screenshots.push(p);
      }

      // Test Al-Baqarah DOM node count on 390x844
      let baqarahNodes = null;
      if (vp.name === '390x844') {
        const baqarahBtn = page.locator('main').getByText('البقرة', { exact: false }).first();
        if (await baqarahBtn.isVisible().catch(() => false)) {
          await baqarahBtn.click();
          await page.waitForTimeout(1000);
          baqarahNodes = await page.evaluate(() => document.querySelectorAll('*').length);
        }
      }

      // Capture other screens on 390x844
      if (captureBefore && vp.name === '390x844') {
        for (const [slug, label] of [
          ['prayer', 'المواقيت'],
          ['azkar', 'الأذكار'],
          ['more', 'المزيد'],
        ]) {
          await clickNavTab(label);
          const p = path.join(outDir, `${slug}-${vp.name}.png`);
          await page.screenshot({ path: p });
          metrics.screenshots.push(p);
        }

        // Settings inside More
        const settingsBtn = page.locator('main').getByRole('button', { name: /الإعدادات/ }).first();
        if (await settingsBtn.isVisible().catch(() => false)) {
          await settingsBtn.click();
          await page.waitForTimeout(550);
          const p = path.join(outDir, `settings-${vp.name}.png`);
          await page.screenshot({ path: p });
          metrics.screenshots.push(p);
        }
      }

      metrics.viewports[vp.name] = {
        ...playerStats,
        ...surahsStats,
        ...(baqarahNodes !== null ? { baqarahDomNodes: baqarahNodes } : {}),
      };

      await context.close();
    }

    // Verify captured screenshots have unique hashes
    if (captureBefore && metrics.screenshots.length > 0) {
      const hashes = metrics.screenshots.map((f) => ({
        file: path.relative(root, f),
        md5: crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex'),
      }));
      metrics.screenshotHashes = hashes;
    }

    console.log(JSON.stringify(metrics, null, 2));

    if (!reportOnly) {
      const v390 = metrics.viewports['390x844'];
      const anyOverflow = Object.values(metrics.viewports).some((v) => v.overflowX);
      if (
        anyOverflow ||
        (v390 && v390.aboveFoldInteractive > 14) ||
        (v390 && v390.surahRowsInViewport < 9)
      ) {
        console.error('\naudit:density FAILED.');
        process.exit(1);
      }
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
