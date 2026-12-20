#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const reportOnly = process.argv.includes('--report');

const tokenFiles = [
  path.join(root, 'src/design/tokens.css'),
  path.join(root, 'src/index.css'),
].filter((p) => fs.existsSync(p));

if (tokenFiles.length === 0) {
  console.error('No CSS token file found.');
  process.exit(1);
}

const css = fs.readFileSync(tokenFiles[0], 'utf8');

function parseColor(str) {
  const s = str.trim();
  if (s.startsWith('#')) {
    let hex = s.slice(1);
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
    if (hex.length >= 6) {
      return {
        r: parseInt(hex.slice(0, 2), 16),
        g: parseInt(hex.slice(2, 4), 16),
        b: parseInt(hex.slice(4, 6), 16),
        a: 1,
      };
    }
  }
  const m = s.match(/rgba?\(([^)]+)\)/i);
  if (m) {
    const parts = m[1].split(',').map((x) => parseFloat(x.trim()));
    return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 };
  }
  return null;
}

function composite(fg, bg) {
  const a = fg.a ?? 1;
  if (a >= 0.999) return fg;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
}

function luminance(c) {
  const [rs, gs, bs] = [c.r, c.g, c.b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function contrastRatio(fgStr, bgStr) {
  const bg = parseColor(bgStr);
  const fgRaw = parseColor(fgStr);
  if (!bg || !fgRaw) return null;
  const fg = composite(fgRaw, bg);
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

// Extract CSS rule blocks defining --bg-canvas / --canvas
const blockRegex = /([^{}]+)\{([^{}]*--(?:bg-canvas|canvas)\s*:[^{}]*)\}/g;
const results = [];
let match;

while ((match = blockRegex.exec(css)) !== null) {
  const selector = match[1].replace(/\s+/g, ' ').trim();
  const body = match[2];
  const vars = {};
  const varRegex = /(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g;
  let vm;
  while ((vm = varRegex.exec(body)) !== null) {
    vars[vm[1]] = vm[2].trim();
  }

  const canvas = vars['--canvas'] || vars['--bg-canvas'];
  if (!canvas || canvas.startsWith('var(')) continue;
  const surface = vars['--surface'] || vars['--bg-surface'] || canvas;
  const ink = vars['--ink'] || vars['--ink-primary'];
  const inkMuted = vars['--ink-2'] || vars['--ink-muted'];
  const primary = vars['--primary'] || vars['--accent-primary'];
  const onPrimary = vars['--on-primary'] || '#FFFFFF';
  const danger = vars['--danger'];

  const pairs = [
    ['ink/canvas', ink, canvas, 4.5],
    ['ink/surface', ink, surface, 4.5],
    ['muted/canvas', inkMuted, canvas, 4.5],
    ['muted/surface', inkMuted, surface, 4.5],
    ['primary/surface', primary, surface, 4.5],
    ['onPrimary/primary', onPrimary, primary, 4.5],
  ];
  if (danger) {
    pairs.push(['danger/surface', danger, surface, 4.5]);
  }

  const checks = pairs.map(([label, fg, bg, minRatio]) => {
    const ratio = fg && bg ? contrastRatio(fg, bg) : null;
    return {
      label,
      fg,
      bg,
      ratio,
      minRatio,
      pass: ratio !== null ? ratio >= minRatio : false,
    };
  });

  results.push({ selector, file: path.relative(root, tokenFiles[0]), checks });
}

const failures = results.flatMap((r) =>
  r.checks.filter((c) => !c.pass).map((c) => ({ theme: r.selector, ...c }))
);

console.log(JSON.stringify({ themesChecked: results.length, failureCount: failures.length, results }, null, 2));

if (!reportOnly && failures.length > 0) {
  console.error('\ncheck:contrast FAILED: WCAG AA contrast violations found.');
  process.exit(1);
}
