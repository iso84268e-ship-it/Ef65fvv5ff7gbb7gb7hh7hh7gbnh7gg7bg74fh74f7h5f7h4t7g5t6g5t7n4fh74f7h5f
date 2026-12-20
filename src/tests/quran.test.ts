import { describe, expect, it } from 'vitest';
import {
  BASMALAH_TEXT,
  SURAHS_META,
  TOTAL_QURAN_AYAHS,
  TOTAL_QURAN_SURAHS,
  getSurahVerses,
  tokenizeQuranVerse,
} from '../data/quranData';
import { normalizeArabicForSearch } from '../utils/arabicNumbers';
import { getSurahMeta as getHafsMeta } from 'quran-meta/hafs';

describe('Verified Bundled Uthmanic Quran Dataset', () => {
  it('contains all 114 surahs and exact 6,236 Kufic ayahs', async () => {
    expect(SURAHS_META.length).toBe(TOTAL_QURAN_SURAHS);
    expect(TOTAL_QURAN_AYAHS).toBe(6236);

    let total = 0;
    for (let s = 1; s <= 114; s++) {
      const verses = await getSurahVerses(s);
      const hafsMeta = getHafsMeta(s as Parameters<typeof getHafsMeta>[0]);
      expect(verses.length).toBe(hafsMeta.ayahCount);
      total += verses.length;
    }
    expect(total).toBe(6236);
  });

  it('keeps Basmalah separate from ayah 1 in surahs 2..114 (except Tawbah 9)', async () => {
    const fatihah = await getSurahVerses(1);
    expect(fatihah.length).toBe(7);
    expect(fatihah[0].text).toBe(BASMALAH_TEXT);

    const mulk = await getSurahVerses(67);
    expect(mulk.length).toBe(30);

    const baqarah = await getSurahVerses(2);
    expect(normalizeArabicForSearch(baqarah[0].text).startsWith('بسم الله')).toBe(false);

    const tawbah = await getSurahVerses(9);
    expect(SURAHS_META[8].hasBasmalahHeader).toBe(false);
    expect(normalizeArabicForSearch(tawbah[0].text).startsWith('براءه')).toBe(true);
  });

  it('tokenizes ayahs into non-empty words cleanly', async () => {
    const fatihah = await getSurahVerses(1);
    expect(tokenizeQuranVerse(fatihah[0].text)).toHaveLength(4);
  });
});
