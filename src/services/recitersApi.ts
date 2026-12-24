import { normalizeArabicForSearch } from '../utils/arabicNumbers';

export interface Mp3QuranMoshaf {
  id: number;
  name: string;
  rewaya_id: number;
  server: string;
  surah_total: number;
  moshaf_type: number;
  surah_list: string;
}

export interface Mp3QuranReciter {
  id: number;
  name: string;
  letter: string;
  date?: string;
  moshaf: Mp3QuranMoshaf[];
}

export interface Mp3QuranRewaya {
  id: number;
  name: string;
}

export interface RecitersCatalog {
  reciters: Mp3QuranReciter[];
  riwayat: Mp3QuranRewaya[];
  fetchedAt: number;
  fromCache: boolean;
}

export interface ReciterHistoryEntry {
  reciterId: number;
  reciterName: string;
  moshafId: number;
  moshafName: string;
  surahNumber: number;
  playedAt: number;
}

const API_BASE = 'https://www.mp3quran.net/api/v3';
const CATALOG_CACHE_KEY = 'fh_mp3quran_catalog_v1';
const FAVORITES_KEY = 'fh_reciter_favorites_v1';
const HISTORY_KEY = 'fh_reciter_history_v1';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

function isSafeHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeServerUrl(server: string): string {
  const cleaned = (server || '').trim().replace(/\/+$/, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('http://')) {
    return cleaned.replace(/^http:\/\//i, 'https://');
  }
  return isSafeHttpsUrl(cleaned) ? cleaned : '';
}

export function buildSurahAudioUrl(server: string, surahNumber: number): string {
  const base = normalizeServerUrl(server);
  if (!base) return '';
  const safeNum = Math.min(114, Math.max(1, Math.trunc(surahNumber)));
  return `${base}/${String(safeNum).padStart(3, '0')}.mp3`;
}

export function parseSurahList(surahListStr: string): number[] {
  if (!surahListStr) return [];
  const nums = new Set<number>();
  for (const part of surahListStr.split(',')) {
    const n = Number(part.trim());
    if (Number.isInteger(n) && n >= 1 && n <= 114) {
      nums.add(n);
    }
  }
  return Array.from(nums).sort((a, b) => a - b);
}

function readCachedCatalog(): RecitersCatalog | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RecitersCatalog>;
    if (!Array.isArray(parsed.reciters) || parsed.reciters.length === 0) return null;
    return {
      reciters: parsed.reciters,
      riwayat: Array.isArray(parsed.riwayat) ? parsed.riwayat : [],
      fetchedAt: typeof parsed.fetchedAt === 'number' ? parsed.fetchedAt : 0,
      fromCache: true,
    };
  } catch {
    return null;
  }
}

function saveCachedCatalog(catalog: RecitersCatalog): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      CATALOG_CACHE_KEY,
      JSON.stringify({
        reciters: catalog.reciters,
        riwayat: catalog.riwayat,
        fetchedAt: catalog.fetchedAt,
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function sanitizeReciters(rawList: unknown): Mp3QuranReciter[] {
  if (!Array.isArray(rawList)) return [];
  const result: Mp3QuranReciter[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Partial<Mp3QuranReciter>;
    if (typeof r.id !== 'number' || typeof r.name !== 'string') continue;
    const moshafs: Mp3QuranMoshaf[] = [];
    if (Array.isArray(r.moshaf)) {
      for (const m of r.moshaf) {
        if (!m || typeof m !== 'object') continue;
        const mm = m as Partial<Mp3QuranMoshaf>;
        const safeServer = normalizeServerUrl(String(mm.server || ''));
        if (!safeServer || typeof mm.id !== 'number') continue;
        moshafs.push({
          id: mm.id,
          name: typeof mm.name === 'string' && mm.name.trim() ? mm.name.trim() : 'المصحف المرتل',
          rewaya_id: typeof mm.rewaya_id === 'number' ? mm.rewaya_id : 0,
          server: safeServer,
          surah_total: typeof mm.surah_total === 'number' ? mm.surah_total : 0,
          moshaf_type: typeof mm.moshaf_type === 'number' ? mm.moshaf_type : 0,
          surah_list: typeof mm.surah_list === 'string' ? mm.surah_list : '',
        });
      }
    }
    if (moshafs.length === 0) continue;
    result.push({
      id: r.id,
      name: r.name.trim(),
      letter: typeof r.letter === 'string' ? r.letter : r.name.trim().charAt(0),
      date: typeof r.date === 'string' ? r.date : undefined,
      moshaf: moshafs,
    });
  }
  return result.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
}

export async function fetchRecitersCatalog(forceRefresh = false): Promise<RecitersCatalog> {
  const cached = readCachedCatalog();
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14000);

  try {
    const [recitersRes, riwayatRes] = await Promise.all([
      fetch(`${API_BASE}/reciters?language=ar`, { signal: controller.signal }),
      fetch(`${API_BASE}/riwayat?language=ar`, { signal: controller.signal }),
    ]);

    if (!recitersRes.ok) {
      throw new Error(`HTTP ${recitersRes.status}`);
    }

    const recitersJson = (await recitersRes.json()) as { reciters?: unknown };
    const riwayatJson = riwayatRes.ok
      ? ((await riwayatRes.json()) as { riwayat?: unknown })
      : { riwayat: [] };

    const reciters = sanitizeReciters(recitersJson.reciters);
    const riwayat: Mp3QuranRewaya[] = Array.isArray(riwayatJson.riwayat)
      ? riwayatJson.riwayat
          .filter(
            (x): x is Mp3QuranRewaya =>
              Boolean(x) &&
              typeof (x as Mp3QuranRewaya).id === 'number' &&
              typeof (x as Mp3QuranRewaya).name === 'string'
          )
          .map((x) => ({ id: x.id, name: x.name.trim() }))
      : [];

    if (reciters.length === 0) {
      throw new Error('Empty reciters catalog');
    }

    const catalog: RecitersCatalog = {
      reciters,
      riwayat,
      fetchedAt: Date.now(),
      fromCache: false,
    };
    saveCachedCatalog(catalog);
    return catalog;
  } catch (err) {
    if (cached) {
      return { ...cached, fromCache: true };
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export function matchesReciterQuery(reciter: Mp3QuranReciter, query: string): boolean {
  const norm = normalizeArabicForSearch(query);
  if (!norm) return true;
  if (normalizeArabicForSearch(reciter.name).includes(norm)) return true;
  return reciter.moshaf.some((m) => normalizeArabicForSearch(m.name).includes(norm));
}

export function loadFavoriteReciterIds(): number[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is number => typeof x === 'number') : [];
  } catch {
    return [];
  }
}

export function saveFavoriteReciterIds(ids: number[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage errors
  }
}

export function loadReciterHistory(): ReciterHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ReciterHistoryEntry[]).slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function recordReciterHistory(entry: ReciterHistoryEntry): ReciterHistoryEntry[] {
  const current = loadReciterHistory().filter(
    (h) =>
      !(
        h.reciterId === entry.reciterId &&
        h.moshafId === entry.moshafId &&
        h.surahNumber === entry.surahNumber
      )
  );
  const updated = [entry, ...current].slice(0, 20);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
    } catch {
      // ignore storage errors
    }
  }
  return updated;
}

export function countTotalMoshafs(reciters: Mp3QuranReciter[]): number {
  let total = 0;
  for (const r of reciters) {
    total += r.moshaf.length;
  }
  return total;
}
