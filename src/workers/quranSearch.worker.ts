import searchIndexRaw from '../data/quran/search-index.json';

type SearchTuple = [number, number, string];

const INDEX = searchIndexRaw as SearchTuple[];

function normalizeArabic(text: string): string {
  return text
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/\u0671/g, 'ا')
    .replace(/[إأآا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface RawWorkerSearchHit {
  surahNumber: number;
  ayahNumber: number;
}

self.onmessage = (event: MessageEvent<{ id: number; query: string; limit?: number }>) => {
  const { id, query, limit = 24 } = event.data;
  const normQuery = normalizeArabic(query);

  if (normQuery.length < 2) {
    self.postMessage({ id, hits: [] });
    return;
  }

  const terms = normQuery.split(' ').filter(Boolean);
  const hits: RawWorkerSearchHit[] = [];

  for (let i = 0; i < INDEX.length; i++) {
    const [surahNumber, ayahNumber, normText] = INDEX[i];
    let matches = true;
    for (let t = 0; t < terms.length; t++) {
      if (!normText.includes(terms[t])) {
        matches = false;
        break;
      }
    }
    if (matches) {
      hits.push({ surahNumber, ayahNumber });
      if (hits.length >= limit) break;
    }
  }

  self.postMessage({ id, hits });
};
