import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rawQuran = require('../node_modules/quran-json/dist/quran.json');
const hafs = require('quran-meta/hafs');

const outDir = path.resolve(process.cwd(), 'src/data/quran');
fs.mkdirSync(outDir, { recursive: true });

// Canonical surah names with Arabic tashkeel from hafs.SurahList or clean mapping
const surahsMeta = [];
const surahsMap = {};

let totalAyahs = 0;

for (const surah of rawQuran) {
  const num = surah.id;
  const meta = hafs.getSurahMeta(num);
  const ayahMetas = hafs.getAyahMetasForSurah(num);

  if (surah.verses.length !== meta.ayahCount) {
    throw new Error(`Surah ${num} count mismatch: ${surah.verses.length} vs ${meta.ayahCount}`);
  }

  const sajdahAyahs = [];
  const verses = surah.verses.map((v, idx) => {
    const aMeta = ayahMetas[idx];
    const isSajdah = Boolean(aMeta?.isSajdahAyah || aMeta?.sajdah);
    if (isSajdah) sajdahAyahs.push(v.id);
    totalAyahs += 1;
    const entry = {
      id: v.id,
      text: v.text,
      p: aMeta?.page ?? 1,
      j: aMeta?.juz ?? 1,
      q: aMeta?.rubAlHizb ?? 1,
    };
    if (isSajdah) entry.s = 1;
    return entry;
  });

  const firstMeta = ayahMetas[0];
  const lastMeta = ayahMetas[ayahMetas.length - 1];

  surahsMeta.push({
    number: num,
    name: surah.name,
    transliteration: surah.transliteration,
    revelationType: surah.type === 'meccan' ? 'مكية' : 'مدنية',
    ayahCount: meta.ayahCount,
    startPage: firstMeta?.page ?? 1,
    endPage: lastMeta?.page ?? 1,
    startJuz: firstMeta?.juz ?? 1,
    endJuz: lastMeta?.juz ?? 1,
    hasBasmalahHeader: num !== 1 && num !== 9,
    sajdahAyahs,
  });

  surahsMap[String(num)] = verses;
}

if (surahsMeta.length !== 114 || totalAyahs !== 6236) {
  throw new Error(`Invalid totals: surahs=${surahsMeta.length}, ayahs=${totalAyahs}`);
}

const canonicalPayload = JSON.stringify(surahsMap);
const sha256 = crypto.createHash('sha256').update(canonicalPayload, 'utf8').digest('hex');

const bundle = {
  version: 'hafs-kufi-uthmani-1.0.0',
  surahCount: 114,
  ayahCount: 6236,
  sha256,
  surahs: surahsMap,
};

fs.writeFileSync(path.join(outDir, 'surahs-meta.json'), JSON.stringify(surahsMeta, null, 2), 'utf8');
fs.writeFileSync(path.join(outDir, 'quran-uthmani.json'), JSON.stringify(bundle), 'utf8');

console.log(`Generated verified Quran bundle: 114 surahs, ${totalAyahs} ayahs, sha256=${sha256.slice(0, 16)}...`);
