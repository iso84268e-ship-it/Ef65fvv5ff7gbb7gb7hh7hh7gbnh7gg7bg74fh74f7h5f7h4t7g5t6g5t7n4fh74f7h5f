import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const hafs = require('quran-meta/hafs');

const dataDir = path.resolve(process.cwd(), 'src/data/quran');
const metaPath = path.join(dataDir, 'surahs-meta.json');
const bundlePath = path.join(dataDir, 'quran-uthmani.json');

const surahsMeta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
const bundle = JSON.parse(fs.readFileSync(bundlePath, 'utf8'));

if (surahsMeta.length !== 114) {
  throw new Error(`Expected 114 surahs in surahs-meta.json, got ${surahsMeta.length}`);
}

if (bundle.surahCount !== 114 || bundle.ayahCount !== 6236) {
  throw new Error(`Invalid bundle header: ${bundle.surahCount}/${bundle.ayahCount}`);
}

const computedHash = crypto
  .createHash('sha256')
  .update(JSON.stringify(bundle.surahs), 'utf8')
  .digest('hex');

if (computedHash !== bundle.sha256) {
  throw new Error(`Checksum mismatch! expected ${bundle.sha256}, computed ${computedHash}`);
}

let countedAyahs = 0;
const basmalahNormalized = 'بسم الله الرحمن الرحيم';
const stripMarks = (t) =>
  t
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/\u0671/g, 'ا')
    .replace(/[إأآ]/g, 'ا')
    .trim();

for (let s = 1; s <= 114; s++) {
  const verses = bundle.surahs[String(s)];
  const expectedMeta = hafs.getSurahMeta(s);
  if (!Array.isArray(verses) || verses.length !== expectedMeta.ayahCount) {
    throw new Error(`Surah ${s} ayah count mismatch: ${verses?.length} vs ${expectedMeta.ayahCount}`);
  }
  verses.forEach((v, idx) => {
    if (v.id !== idx + 1) {
      throw new Error(`Surah ${s} verse numbering error at index ${idx}: got ${v.id}`);
    }
    if (!v.text || typeof v.text !== 'string' || v.text.trim().length === 0) {
      throw new Error(`Surah ${s}:${v.id} has empty text`);
    }
    countedAyahs += 1;
  });

  // Verify Basmalah is NOT prepended inside verse 1 of surahs 2..114
  if (s >= 2 && s !== 9) {
    const v1Norm = stripMarks(verses[0].text);
    if (v1Norm.startsWith(basmalahNormalized)) {
      throw new Error(`Surah ${s} verse 1 wrongly includes Basmalah prefix!`);
    }
  }
}

if (countedAyahs !== 6236) {
  throw new Error(`Total ayahs counted ${countedAyahs} !== 6236`);
}

// Also verify split per-surah files (1..114.json) match bundle SHA-256 identically
const splitDir = path.join(dataDir, 'surahs');
if (fs.existsSync(splitDir)) {
  const rebuilt = {};
  for (let s = 1; s <= 114; s++) {
    const filePath = path.join(splitDir, `${s}.json`);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Missing split surah file: ${filePath}`);
    }
    rebuilt[String(s)] = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  }
  const splitHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(rebuilt), 'utf8')
    .digest('hex');
  if (splitHash !== bundle.sha256) {
    throw new Error(`Split surah files checksum mismatch! ${splitHash} vs ${bundle.sha256}`);
  }
}

console.log(`Quran verification PASSED: 114 surahs, ${countedAyahs} ayahs, sha256 verified.`);
