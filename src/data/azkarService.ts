import { AuthenticDhikr, AUTHENTIC_AZKAR_LIST, AZKAR_CATEGORIES_LIST, AzkarCategoryMeta } from './azkarDatabase';

const DAILY_PROGRESS_KEY = 'fareed_azkar_daily_progress_v2';
const FAVORITES_KEY = 'fareed_azkar_favorites_v2';
const AZKAR_SETTINGS_KEY = 'fareed_azkar_settings_v2';

export interface DailyProgressState {
  date: string; // YYYY-MM-DD
  counts: Record<string, number>;
  completedIds: string[];
}

export interface AzkarSettings {
  fontSize: 'normal' | 'large' | 'xlarge';
  morningReminder: boolean;
  eveningReminder: boolean;
  hapticFeedback: boolean;
  autoAdvance: boolean;
}

const DEFAULT_SETTINGS: AzkarSettings = {
  fontSize: 'large',
  morningReminder: true,
  eveningReminder: true,
  hapticFeedback: true,
  autoAdvance: true
};

function getTodayString(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getDailyProgress(): DailyProgressState {
  const today = getTodayString();
  try {
    const raw = localStorage.getItem(DAILY_PROGRESS_KEY);
    if (raw) {
      const parsed: DailyProgressState = JSON.parse(raw);
      // Auto-reset if date is from previous day
      if (parsed.date === today) {
        return parsed;
      }
    }
  } catch {
    // ignore parse error
  }

  // Fresh initial state for today
  const fresh: DailyProgressState = {
    date: today,
    counts: {},
    completedIds: []
  };
  saveDailyProgress(fresh);
  return fresh;
}

export function saveDailyProgress(state: DailyProgressState): void {
  try {
    localStorage.setItem(DAILY_PROGRESS_KEY, JSON.stringify(state));
  } catch (e) {
    console.error('Failed to save daily progress:', e);
  }
}

export function getAzkarFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function toggleAzkarFavorite(id: string): string[] {
  const current = getAzkarFavorites();
  const next = current.includes(id) ? current.filter(x => x !== id) : [...current, id];
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
  } catch (e) {
    console.error(e);
  }
  return next;
}

export function getAzkarSettings(): AzkarSettings {
  try {
    const raw = localStorage.getItem(AZKAR_SETTINGS_KEY);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveAzkarSettings(settings: Partial<AzkarSettings>): AzkarSettings {
  const current = getAzkarSettings();
  const updated = { ...current, ...settings };
  try {
    localStorage.setItem(AZKAR_SETTINGS_KEY, JSON.stringify(updated));
  } catch (e) {
    console.error(e);
  }
  return updated;
}

export type AzkarSortOption = 
  | 'default' 
  | 'count_asc' 
  | 'count_desc' 
  | 'uncompleted_first' 
  | 'completed_first';

export const PRAYER_CATEGORY_IDS = [
  'after_prayer',
  'prayer_actions',
  'adhan',
  'wudu',
  'mosque'
];

export function normalizeArabicText(text: string): string {
  if (!text) return '';
  return text
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '') // remove harakat/tashkeel
    .replace(/\u0640/g, '') // remove tatweel
    .replace(/[إأآا]/g, 'ا') // normalize alef
    .replace(/ة/g, 'ه') // normalize taa marbuta
    .replace(/ى/g, 'ي') // normalize alef maqsura
    .toLowerCase()
    .trim();
}

export function filterAzkar(
  categoryId: string | null,
  searchQuery: string = '',
  onlyFavorites: boolean = false,
  sortOption: AzkarSortOption = 'default',
  progressCounts: Record<string, number> = {}
): AuthenticDhikr[] {
  let list = [...AUTHENTIC_AZKAR_LIST];

  if (onlyFavorites) {
    const favs = getAzkarFavorites();
    list = list.filter(item => favs.includes(item.id));
  } else if (categoryId && categoryId !== 'all') {
    if (categoryId === 'prayer' || categoryId === 'prayer_all') {
      list = list.filter(item => PRAYER_CATEGORY_IDS.includes(item.categoryId));
    } else if (categoryId === 'sleep_all' || categoryId === 'sleep') {
      list = list.filter(item => item.categoryId === 'sleep' || item.categoryId === 'wake_up');
    } else {
      list = list.filter(item => item.categoryId === categoryId);
    }
  }

  if (searchQuery.trim()) {
    const qNorm = normalizeArabicText(searchQuery);

    list = list.filter(item => {
      const textNorm = normalizeArabicText(item.text);
      const titleNorm = normalizeArabicText(item.title);
      const fadlNorm = normalizeArabicText(item.fadl || '');
      const sourceNorm = normalizeArabicText(item.source || '');
      const catNorm = normalizeArabicText(item.categoryName || '');
      return (
        textNorm.includes(qNorm) || 
        titleNorm.includes(qNorm) || 
        fadlNorm.includes(qNorm) ||
        sourceNorm.includes(qNorm) ||
        catNorm.includes(qNorm)
      );
    });
  }

  // Sort
  if (sortOption === 'count_asc') {
    list.sort((a, b) => a.count - b.count);
  } else if (sortOption === 'count_desc') {
    list.sort((a, b) => b.count - a.count);
  } else if (sortOption === 'uncompleted_first') {
    list.sort((a, b) => {
      const doneA = (progressCounts[a.id] || 0) >= a.count ? 1 : 0;
      const doneB = (progressCounts[b.id] || 0) >= b.count ? 1 : 0;
      return doneA - doneB;
    });
  } else if (sortOption === 'completed_first') {
    list.sort((a, b) => {
      const doneA = (progressCounts[a.id] || 0) >= a.count ? 1 : 0;
      const doneB = (progressCounts[b.id] || 0) >= b.count ? 1 : 0;
      return doneB - doneA;
    });
  }

  return list;
}

export function getCategoryStatistics(): { category: AzkarCategoryMeta; count: number }[] {
  return AZKAR_CATEGORIES_LIST.map(cat => {
    const count = AUTHENTIC_AZKAR_LIST.filter(item => item.categoryId === cat.id).length;
    return { category: cat, count };
  });
}

