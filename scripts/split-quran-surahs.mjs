#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const root = process.cwd();
const dataDir = path.join(root, 'src/data/quran');
const bundlePath = path.join(dataDir, 'quran-uthmani.json');
const surahsDir = path.join(dataDir, 'surahs');
const searchIndexPath = path.join(dataDir, 'search-index.json');

const bundle = JSON.parse(fs.readFileSync(bundlePath, 'utf8'));

fs.mkdirSync(surahsDir, { recursive: true });

function normalizeArabic(text) {
  return text
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/\u0640/g, '')
    .replace(/\u0671/g, 'ا')
    .replace(/[إأآا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

const searchEntries = [];
let maxKb = 0;
let maxSurah = 0;

for (let s = 1; s <= 114; s++) {
  const verses = bundle.surahs[String(s)];
  if (!Array.isArray(verses)) {
    throw new Error(`Missing surah ${s} in quran-uthmani.json`);
  }

  const outFile = path.join(surahsDir, `${s}.json`);
  const jsonStr = JSON.stringify(verses);
  fs.writeFileSync(outFile, jsonStr, 'utf8');

  const sizeKb = Buffer.byteLength(jsonStr, 'utf8') / 1024;
  if (sizeKb > maxKb) {
    maxKb = sizeKb;
    maxSurah = s;
  }

  for (const v of verses) {
    searchEntries.push([s, v.id, normalizeArabic(v.text)]);
  }
}

const searchJson = JSON.stringify(searchEntries);
fs.writeFileSync(searchIndexPath, searchJson, 'utf8');

const sha256All = crypto
  .createHash('sha256')
  .update(JSON.stringify(bundle.surahs), 'utf8')
  .digest('hex');

console.log(
  JSON.stringify(
    {
      surahsWritten: 114,
      maxSurahNumber: maxSurah,
      maxSurahSizeKb: Number(maxKb.toFixed(2)),
      searchEntries: searchEntries.length,
      searchIndexKb: Number((Buffer.byteLength(searchJson, 'utf8') / 1024).toFixed(2)),
      sha256Verified: sha256All === bundle.sha256,
    },
    null,
    2
  )
);
