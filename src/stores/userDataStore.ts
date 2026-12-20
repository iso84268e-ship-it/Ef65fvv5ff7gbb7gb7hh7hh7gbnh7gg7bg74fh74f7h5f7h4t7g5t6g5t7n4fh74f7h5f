import { create } from 'zustand';
import type {
  BookmarkItem,
  HistoryItem,
  SettingsState,
  UserProfile,
} from '../types';
import { loadSettings, saveSettings } from '../services/settingsStore';
import { recordBookmarkTombstone } from '../services/userSync';

const FAVORITES_KEY = 'fareed_favorite_surahs_v2';
const BOOKMARKS_KEY = 'fareed_bookmarks_v3';
const HISTORY_KEY = 'fareed_history_v3';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

interface UserDataStoreState {
  user: UserProfile | null;
  settings: SettingsState;
  favorites: number[];
  bookmarks: BookmarkItem[];
  history: HistoryItem[];

  setUser: (user: UserProfile | null) => void;
  updateSettings: (partial: Partial<SettingsState>) => SettingsState;
  toggleFavorite: (surahNumber: number) => void;
  addBookmark: (item: Omit<BookmarkItem, 'id' | 'createdAt'>) => void;
  removeBookmark: (id: string) => void;
  recordHistory: (entry: Omit<HistoryItem, 'updatedAt'>) => void;
  replaceUserData: (data: {
    favorites?: number[];
    bookmarks?: BookmarkItem[];
    history?: HistoryItem[];
  }) => void;
}

export const useUserDataStore = create<UserDataStoreState>((set, get) => ({
  user: null,
  settings: loadSettings(),
  favorites: readJson<number[]>(FAVORITES_KEY, []),
  bookmarks: readJson<BookmarkItem[]>(BOOKMARKS_KEY, []),
  history: readJson<HistoryItem[]>(HISTORY_KEY, []),

  setUser: (user) => set({ user }),

  updateSettings: (partial) => {
    const next = saveSettings({ ...get().settings, ...partial });
    set({ settings: next });
    return next;
  },

  toggleFavorite: (surahNumber) =>
    set((s) => {
      const next = s.favorites.includes(surahNumber)
        ? s.favorites.filter((n) => n !== surahNumber)
        : [...s.favorites, surahNumber];
      writeJson(FAVORITES_KEY, next);
      return { favorites: next };
    }),

  addBookmark: (item) =>
    set((s) => {
      const exists = s.bookmarks.some(
        (b) => b.surahNumber === item.surahNumber && b.ayahNumber === item.ayahNumber
      );
      if (exists) return s;
      const created: BookmarkItem = {
        ...item,
        id: `${item.surahNumber}:${item.ayahNumber}:${Date.now()}`,
        createdAt: Date.now(),
      };
      const next = [created, ...s.bookmarks].slice(0, 100);
      writeJson(BOOKMARKS_KEY, next);
      return { bookmarks: next };
    }),

  removeBookmark: (id) =>
    set((s) => {
      recordBookmarkTombstone(id);
      const next = s.bookmarks.filter((b) => b.id !== id);
      writeJson(BOOKMARKS_KEY, next);
      return { bookmarks: next };
    }),

  recordHistory: (entry) =>
    set((s) => {
      const filtered = s.history.filter((h) => h.surahNumber !== entry.surahNumber);
      const next: HistoryItem[] = [{ ...entry, updatedAt: Date.now() }, ...filtered].slice(0, 30);
      writeJson(HISTORY_KEY, next);
      return { history: next };
    }),

  replaceUserData: (data) =>
    set((s) => {
      const favorites = data.favorites ?? s.favorites;
      const bookmarks = data.bookmarks ?? s.bookmarks;
      const history = data.history ?? s.history;
      if (data.favorites) writeJson(FAVORITES_KEY, favorites);
      if (data.bookmarks) writeJson(BOOKMARKS_KEY, bookmarks);
      if (data.history) writeJson(HISTORY_KEY, history);
      return { favorites, bookmarks, history };
    }),
}));
