import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import type { BookmarkItem, HistoryItem, SettingsState } from '../types';

export interface CloudUserPrefsDoc {
  settings: Partial<SettingsState>;
  favorites: number[];
  updatedAt: number;
}

export interface CloudBookmarksDoc {
  items: BookmarkItem[];
  deletedIds?: Record<string, number>;
  updatedAt: number;
}

export interface CloudHistoryDoc {
  items: HistoryItem[];
  updatedAt: number;
}

const TOMBSTONE_KEY = 'fareed_bookmark_tombstones_v3';

export function loadBookmarkTombstones(): Record<string, number> {
  try {
    const raw = localStorage.getItem(TOMBSTONE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function recordBookmarkTombstone(id: string): Record<string, number> {
  const current = loadBookmarkTombstones();
  const next = { ...current, [id]: Date.now() };
  try {
    localStorage.setItem(TOMBSTONE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

/**
 * Merges local bookmarks and cloud bookmarks using tombstones so deleted items
 * never reappear across offline/online reconnect cycles.
 */
export function mergeBookmarksWithTombstones(
  localItems: BookmarkItem[],
  cloudItems: BookmarkItem[],
  localTombstones: Record<string, number>,
  cloudTombstones: Record<string, number> = {}
): { items: BookmarkItem[]; tombstones: Record<string, number> } {
  const mergedTombstones: Record<string, number> = { ...localTombstones };
  for (const [id, ts] of Object.entries(cloudTombstones)) {
    mergedTombstones[id] = Math.max(mergedTombstones[id] || 0, ts);
  }

  const byKey = new Map<string, BookmarkItem>();
  for (const item of [...cloudItems, ...localItems]) {
    const deletedAt = mergedTombstones[item.id];
    const itemTs = item.updatedAt || item.createdAt || 0;
    if (deletedAt && deletedAt >= itemTs) continue;
    const prev = byKey.get(item.id);
    if (!prev || itemTs >= (prev.updatedAt || prev.createdAt || 0)) {
      byKey.set(item.id, item);
    }
  }

  const items = Array.from(byKey.values())
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 100);

  return { items, tombstones: mergedTombstones };
}

export function mergeHistoryItems(
  localItems: HistoryItem[],
  cloudItems: HistoryItem[]
): HistoryItem[] {
  const bySurah = new Map<number, HistoryItem>();
  for (const item of [...cloudItems, ...localItems]) {
    const prev = bySurah.get(item.surahNumber);
    if (!prev || item.updatedAt >= prev.updatedAt) {
      bySurah.set(item.surahNumber, item);
    }
  }
  return Array.from(bySurah.values())
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, 30);
}

export async function pullAndMergeUserCloudData(
  uid: string,
  localState: {
    settings: SettingsState;
    favorites: number[];
    bookmarks: BookmarkItem[];
    history: HistoryItem[];
  }
): Promise<{
  favorites: number[];
  bookmarks: BookmarkItem[];
  history: HistoryItem[];
}> {
  const tombstones = loadBookmarkTombstones();
  try {
    const [prefsSnap, bookmarksSnap, historySnap] = await Promise.all([
      getDoc(doc(db, 'users', uid, 'data', 'prefs')),
      getDoc(doc(db, 'users', uid, 'data', 'bookmarks')),
      getDoc(doc(db, 'users', uid, 'data', 'history')),
    ]);

    const cloudFavs = prefsSnap.exists()
      ? ((prefsSnap.data() as Partial<CloudUserPrefsDoc>).favorites || [])
      : [];
    const mergedFavorites = Array.from(new Set([...localState.favorites, ...cloudFavs]));

    const cloudBookmarksData = bookmarksSnap.exists()
      ? (bookmarksSnap.data() as Partial<CloudBookmarksDoc>)
      : {};
    const mergedBookmarks = mergeBookmarksWithTombstones(
      localState.bookmarks,
      cloudBookmarksData.items || [],
      tombstones,
      cloudBookmarksData.deletedIds || {}
    );
    try {
      localStorage.setItem(TOMBSTONE_KEY, JSON.stringify(mergedBookmarks.tombstones));
    } catch {
      // ignore
    }

    const cloudHistory = historySnap.exists()
      ? ((historySnap.data() as Partial<CloudHistoryDoc>).items || [])
      : [];
    const mergedHistory = mergeHistoryItems(localState.history, cloudHistory);

    // Push merged truth back silently
    const now = Date.now();
    await Promise.all([
      setDoc(
        doc(db, 'users', uid, 'data', 'prefs'),
        { settings: localState.settings, favorites: mergedFavorites, updatedAt: now },
        { merge: true }
      ),
      setDoc(
        doc(db, 'users', uid, 'data', 'bookmarks'),
        {
          items: mergedBookmarks.items,
          deletedIds: mergedBookmarks.tombstones,
          updatedAt: now,
        },
        { merge: true }
      ),
      setDoc(
        doc(db, 'users', uid, 'data', 'history'),
        { items: mergedHistory, updatedAt: now },
        { merge: true }
      ),
    ]).catch(() => {});

    return {
      favorites: mergedFavorites,
      bookmarks: mergedBookmarks.items,
      history: mergedHistory,
    };
  } catch {
    return {
      favorites: localState.favorites,
      bookmarks: localState.bookmarks,
      history: localState.history,
    };
  }
}

export async function pushUserCloudData(
  uid: string,
  payload: {
    settings: SettingsState;
    favorites: number[];
    bookmarks: BookmarkItem[];
    history: HistoryItem[];
  }
): Promise<void> {
  const now = Date.now();
  const tombstones = loadBookmarkTombstones();
  await Promise.all([
    setDoc(
      doc(db, 'users', uid, 'data', 'prefs'),
      { settings: payload.settings, favorites: payload.favorites, updatedAt: now },
      { merge: true }
    ),
    setDoc(
      doc(db, 'users', uid, 'data', 'bookmarks'),
      { items: payload.bookmarks, deletedIds: tombstones, updatedAt: now },
      { merge: true }
    ),
    setDoc(
      doc(db, 'users', uid, 'data', 'history'),
      { items: payload.history, updatedAt: now },
      { merge: true }
    ),
  ]).catch(() => {});
}
