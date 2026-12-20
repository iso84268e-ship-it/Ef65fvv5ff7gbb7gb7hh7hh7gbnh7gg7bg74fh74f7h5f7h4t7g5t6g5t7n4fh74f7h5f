import type { QuranVerse, SurahMeta } from '../types';
import surahsMetaRaw from './quran/surahs-meta.json';

export const QURAN_VERSION = 'hafs-kufi-uthmani-1.0.0';
export const TOTAL_QURAN_SURAHS = 114;
export const TOTAL_QURAN_AYAHS = 6236;
export const BASMALAH_TEXT = 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ';

export const SURAHS_META: SurahMeta[] = surahsMetaRaw as SurahMeta[];

interface CompactVerse {
  id: number;
  text: string;
  p: number;
  j: number;
  q: number;
  s?: number;
}

const surahVerseCache = new Map<number, QuranVerse[]>();

export function tokenizeQuranVerse(text: string): string[] {
  return text
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0 && !/^[\u06DD\u06DE\u06E9]$/.test(token));
}

export function getSurahMeta(surahNumber: number): SurahMeta {
  return SURAHS_META.find((s) => s.number === surahNumber) || SURAHS_META[0];
}

export async function getSurahVerses(surahNumber: number): Promise<QuranVerse[]> {
  const safeNum = Math.min(114, Math.max(1, Math.trunc(surahNumber)));
  const cached = surahVerseCache.get(safeNum);
  if (cached) return cached;

  const mod = await import(`./quran/surahs/${safeNum}.json`);
  const compact = (mod.default ?? mod) as CompactVerse[];
  if (!Array.isArray(compact)) {
    throw new Error(`Surah ${safeNum} not found in verified local Quran bundle`);
  }

  const verses: QuranVerse[] = compact.map((v) => ({
    id: v.id,
    text: v.text,
    page: v.p,
    juz: v.j,
    hizbQuarter: v.q,
    sajdah: Boolean(v.s),
    words: tokenizeQuranVerse(v.text),
  }));

  surahVerseCache.set(safeNum, verses);
  return verses;
}

export async function getSurahVersesSyncSafe(
  surahNumber: number
): Promise<{ meta: SurahMeta; verses: QuranVerse[] }> {
  const meta = getSurahMeta(surahNumber);
  const verses = await getSurahVerses(surahNumber);
  return { meta, verses };
}
