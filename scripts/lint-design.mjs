#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const reportOnly = process.argv.includes('--report');

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const srcFiles = walk(path.join(root, 'src')).filter((p) => !p.includes(`${path.sep}tests${path.sep}`));
const uiFiles = srcFiles.filter((p) => p.endsWith('.tsx') || p.endsWith('.ts'));

let sub12pxCount = 0;
const sub12pxSamples = [];

let weightsOver600Count = 0;
const weightsOver600Samples = [];

const radiiSet = new Set();
let rawColorsCount = 0;
const rawColorSamples = [];

let physicalRtlCount = 0;
const physicalRtlSamples = [];

let legacyMakerCount = 0;
const legacyMakerSamples = [];

const zIndexSet = new Set();

for (const file of uiFiles) {
  const rel = path.relative(root, file);
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split('\n');

  lines.forEach((line, idx) => {
    const lineNo = idx + 1;

    // 1. Sub-12px text classes
    const subMatches = line.match(/text-\[(?:[0-9]|10|11)(?:\.\d+)?px\]/g);
    if (subMatches) {
      sub12pxCount += subMatches.length;
      if (sub12pxSamples.length < 10) sub12pxSamples.push(`${rel}:${lineNo} -> ${subMatches.join(', ')}`);
    }

    // 2. Weights > 600 outside Amiri/naskh title contexts
    const weightMatches = line.match(/\bfont-(?:bold|extrabold|black)\b/g);
    if (weightMatches) {
      const isAmiriTitle = /font-naskh|font-amiri|Amiri/.test(line);
      if (!isAmiriTitle) {
        weightsOver600Count += weightMatches.length;
        if (weightsOver600Samples.length < 10) {
          weightsOver600Samples.push(`${rel}:${lineNo} -> ${weightMatches.join(', ')}`);
        }
      }
    }

    // 3. Border radius tokens
    const radMatches = line.match(/rounded-(?:xs|sm|md|lg|xl|2xl|3xl|full|\[[^\]]+\])/g);
    if (radMatches) {
      for (const r of radMatches) radiiSet.add(r);
    }

    // 4. Raw colors & hex inside TSX/TS (excluding Google OAuth logo path colors or CSS token definitions)
    const isGoogleLogoLine = /#4285F4|#34A853|#FBBC05|#EA4335/.test(line);
    if (!isGoogleLogoLine && rel.startsWith('src/components')) {
      const rawPalette = line.match(
        /(?:text|bg|border|ring|from|to|via)-(?:white|black|rose|emerald|amber|red|green|yellow|orange|slate|zinc|gray)(?:-\d+(?:\/\d+)?)?|#[0-9A-Fa-f]{6}\b/g
      );
      if (rawPalette) {
        rawColorsCount += rawPalette.length;
        if (rawColorSamples.length < 10) rawColorSamples.push(`${rel}:${lineNo} -> ${rawPalette.join(', ')}`);
      }
    }

    // 5. Physical RTL utilities (ml-, mr-, pl-, pr-, left-, right-, text-left, text-right)
    const rtlMatches = line.match(
      /\b(?:ml|mr|pl|pr|left|right)-(?:\d+|\[[^\]]+\]|px|auto|full)\b|\btext-(?:left|right)\b/g
    );
    if (rtlMatches) {
      physicalRtlCount += rtlMatches.length;
      if (physicalRtlSamples.length < 10) physicalRtlSamples.push(`${rel}:${lineNo} -> ${rtlMatches.join(', ')}`);
    }

    // 6. Legacy maker phrase «صَنْعَةُ»
    if (line.includes('صَنْعَةُ') || line.includes('صنعة إسلام')) {
      legacyMakerCount += 1;
      legacyMakerSamples.push(`${rel}:${lineNo}`);
    }

    // 7. z-index layers
    const zMatches = line.match(/\bz-(?:\d+|\[[^\]]+\])/g);
    if (zMatches) {
      for (const z of zMatches) zIndexSet.add(z);
    }
  });
}

// Check index.html, PRIVACY.md, TERMS.md, firestore.rules for legacy maker phrase too
for (const extraRel of ['index.html', 'PRIVACY.md', 'TERMS.md', 'firestore.rules']) {
  const full = path.join(root, extraRel);
  if (!fs.existsSync(full)) continue;
  const lines = fs.readFileSync(full, 'utf8').split('\n');
  lines.forEach((line, idx) => {
    if (line.includes('صَنْعَةُ') || line.includes('صنعة إسلام')) {
      legacyMakerCount += 1;
      legacyMakerSamples.push(`${extraRel}:${idx + 1}`);
    }
  });
}

const summary = {
  sub12pxCount,
  weightsOver600Count,
  radiiCount: radiiSet.size,
  radiiTokens: [...radiiSet].sort(),
  rawColorsInComponentsCount: rawColorsCount,
  physicalRtlCount,
  zLayersCount: zIndexSet.size,
  zLayers: [...zIndexSet].sort(),
  legacyMakerCount,
  samples: {
    sub12px: sub12pxSamples,
    weightsOver600: weightsOver600Samples,
    rawColors: rawColorSamples,
    physicalRtl: physicalRtlSamples,
    legacyMaker: legacyMakerSamples,
  },
};

console.log(JSON.stringify(summary, null, 2));

const passed =
  sub12pxCount === 0 &&
  weightsOver600Count === 0 &&
  radiiSet.size <= 4 &&
  rawColorsCount === 0 &&
  physicalRtlCount === 0 &&
  legacyMakerCount === 0;

if (!reportOnly && !passed) {
  console.error('\nlint:design FAILED: Sakina design constraints violated.');
  process.exit(1);
}
