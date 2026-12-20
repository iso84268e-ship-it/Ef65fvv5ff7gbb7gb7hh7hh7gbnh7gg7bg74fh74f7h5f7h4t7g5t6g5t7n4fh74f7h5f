import { getSurahMeta, getSurahVerses } from '../data/quranData';
import { normalizeArabicForSearch } from '../utils/arabicNumbers';

export interface QuranAyahSearchResult {
  surahNumber: number;
  surahName: string;
  ayahNumber: number;
  text: string;
  page: number;
  juz: number;
}

interface RawWorkerHit {
  surahNumber: number;
  ayahNumber: number;
}

const EASTERN_TO_LATIN: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

function toLatinDigits(raw: string): string {
  return raw.replace(/[٠-٩]/g, (ch) => EASTERN_TO_LATIN[ch] ?? ch);
}

/**
 * Parses direct jump queries like "2:255", "٢:٢٥٥", or "2 255".
 */
export function parseDirectAyahJump(query: string): { surahNumber: number; ayahNumber: number } | null {
  const cleaned = toLatinDigits(query).trim();
  const match = cleaned.match(/^(\d{1,3})\s*[:/\-\s]\s*(\d{1,3})$/);
  if (!match) return null;
  const surahNumber = Number(match[1]);
  const ayahNumber = Number(match[2]);
  if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) return null;
  const meta = getSurahMeta(surahNumber);
  if (!Number.isInteger(ayahNumber) || ayahNumber < 1 || ayahNumber > meta.ayahCount) return null;
  return { surahNumber, ayahNumber };
}

let workerInstance: Worker | null = null;
let requestCounter = 0;
const pendingMap = new Map<number, (hits: RawWorkerHit[]) => void>();

function getSearchWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (!workerInstance) {
    workerInstance = new Worker(
      new URL('../workers/quranSearch.worker.ts', import.meta.url),
      { type: 'module' }
    );
    workerInstance.onmessage = (e: MessageEvent<{ id: number; hits: RawWorkerHit[] }>) => {
      const resolve = pendingMap.get(e.data.id);
      if (resolve) {
        pendingMap.delete(e.data.id);
        resolve(e.data.hits);
      }
    };
  }
  return workerInstance;
}

async function queryRawHits(query: string, limit: number): Promise<RawWorkerHit[]> {
  const direct = parseDirectAyahJump(query);
  if (direct) return [direct];

  const worker = getSearchWorker();
  if (worker) {
    return new Promise((resolve) => {
      const id = ++requestCounter;
      pendingMap.set(id, resolve);
      worker.postMessage({ id, query, limit });
    });
  }

  // Fallback for Node/test environments without Web Workers
  const normQuery = normalizeArabicForSearch(query);
  if (normQuery.length < 2) return [];
  const terms = normQuery.split(' ').filter(Boolean);
  const indexMod = await import('../data/quran/search-index.json');
  const entries = (indexMod.default ?? indexMod) as Array<[number, number, string]>;
  const hits: RawWorkerHit[] = [];
  for (let i = 0; i < entries.length; i++) {
    const [surahNumber, ayahNumber, normText] = entries[i];
    if (terms.every((t) => normText.includes(t))) {
      hits.push({ surahNumber, ayahNumber });
      if (hits.length >= limit) break;
    }
  }
  return hits;
}

export async function searchQuranAyahs(
  query: string,
  limit = 20
): Promise<QuranAyahSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const rawHits = await queryRawHits(trimmed, limit);
  if (rawHits.length === 0) return [];

  const uniqueSurahs = Array.from(new Set(rawHits.map((h) => h.surahNumber)));
  const surahMap = new Map<number, Awaited<ReturnType<typeof getSurahVerses>>>();

  await Promise.all(
    uniqueSurahs.map(async (s) => {
      const verses = await getSurahVerses(s);
      surahMap.set(s, verses);
    })
  );

  const results: QuranAyahSearchResult[] = [];
  for (const hit of rawHits) {
    const verses = surahMap.get(hit.surahNumber);
    const verse = verses?.find((v) => v.id === hit.ayahNumber);
    if (!verse) continue;
    const meta = getSurahMeta(hit.surahNumber);
    results.push({
      surahNumber: hit.surahNumber,
      surahName: meta.name,
      ayahNumber: hit.ayahNumber,
      text: verse.text,
      page: verse.page,
      juz: verse.juz,
    });
  }
  return results;
}
