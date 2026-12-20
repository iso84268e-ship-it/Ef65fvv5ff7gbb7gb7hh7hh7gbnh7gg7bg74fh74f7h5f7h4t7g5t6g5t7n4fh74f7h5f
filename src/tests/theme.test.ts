import { describe, expect, it, beforeEach, vi } from 'vitest';
import {
  isDarkResolvedTheme,
  mapLegacyThemeToSakina,
  resolveThemeFromMode,
} from '../design/theme';
import { loadSettings, saveSettings } from '../services/settingsStore';
import { useUserDataStore } from '../stores/userDataStore';
import { useUiStore } from '../stores/uiStore';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe('Sakina theme system and stores', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  it('maps legacy v1/v2 themes cleanly to Sakina modes', () => {
    expect(mapLegacyThemeToSakina('dawn_manuscript')).toBe('light');
    expect(mapLegacyThemeToSakina('mihrab_night')).toBe('dark');
    expect(mapLegacyThemeToSakina('living_horizon')).toBe('system');
    expect(mapLegacyThemeToSakina('emerald_garden')).toBe('emerald');
    expect(mapLegacyThemeToSakina('oled')).toBe('oled');
    expect(mapLegacyThemeToSakina('sunset')).toBe('sunset');
  });

  it('resolves system theme according to prefersDark and identifies dark themes', () => {
    expect(resolveThemeFromMode('system', true)).toBe('sakina_dark');
    expect(resolveThemeFromMode('system', false)).toBe('sakina_light');
    expect(isDarkResolvedTheme('sakina_dark')).toBe(true);
    expect(isDarkResolvedTheme('sakina_oled')).toBe(true);
    expect(isDarkResolvedTheme('sakina_sunset')).toBe(true);
    expect(isDarkResolvedTheme('sakina_light')).toBe(false);
    expect(isDarkResolvedTheme('emerald_garden')).toBe(false);
  });

  it('migrates legacy v1 localStorage settings cleanly', () => {
    localStorage.setItem('fareed_theme', 'mihrab_night');
    localStorage.setItem('fareed_font_size', '1.25');
    localStorage.setItem('fareed_reading_mode', 'ayah');
    const loaded = loadSettings();
    expect(loaded.theme).toBe('dark');
    expect(loaded.fontSizeScale).toBe(1.25);
    expect(loaded.readingMode).toBe('ayah');

    const saved = saveSettings({ ...loaded, theme: 'oled' });
    expect(saved.theme).toBe('oled');
  });

  it('manages bookmarks, favorites, and toasts in Zustand stores', () => {
    const userStore = useUserDataStore.getState();
    userStore.toggleFavorite(36);
    expect(useUserDataStore.getState().favorites).toContain(36);

    userStore.addBookmark({ surahNumber: 2, ayahNumber: 255, surahName: 'البقرة' });
    expect(useUserDataStore.getState().bookmarks.length).toBe(1);
    const id = useUserDataStore.getState().bookmarks[0].id;
    userStore.removeBookmark(id);
    expect(useUserDataStore.getState().bookmarks.length).toBe(0);

    const uiStore = useUiStore.getState();
    uiStore.showToast('تم الحفظ', 'success', 0);
    expect(useUiStore.getState().toasts.length).toBe(1);
    const toastId = useUiStore.getState().toasts[0].id;
    uiStore.dismissToast(toastId);
    expect(useUiStore.getState().toasts.length).toBe(0);
  });
});
