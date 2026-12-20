import type { ThemeId } from '../types';

export type SakinaThemeMode = 'system' | 'light' | 'dark' | 'oled' | 'sunset' | 'emerald';

export type ResolvedSakinaTheme =
  | 'sakina_light'
  | 'sakina_dark'
  | 'sakina_oled'
  | 'sakina_sunset'
  | 'emerald_garden';

export const SAKINA_THEME_OPTIONS: Array<{
  id: SakinaThemeMode;
  label: string;
  description: string;
}> = [
  { id: 'system', label: 'تلقائي', description: 'يتبع مظهر النظام تلقائيًا' },
  { id: 'light', label: 'نهاري', description: 'رق دافئ مريح للقراءة الطويلة' },
  { id: 'dark', label: 'ليلي', description: 'حبر داكن هادئ للإضاءة الخافتة' },
  { id: 'oled', label: 'داكن OLED', description: 'أسود خالص لتوفير البطارية ليلاً' },
  { id: 'sunset', label: 'غسق', description: 'دفء الشفق الهادئ قبل العشاء' },
  { id: 'emerald', label: 'روضة', description: 'أوراق زمردية ناعمة ومريحة' },
];

export const THEME_META_COLOR: Record<ResolvedSakinaTheme, string> = {
  sakina_light: '#F8F5EE',
  sakina_dark: '#111412',
  sakina_oled: '#000000',
  sakina_sunset: '#1A1215',
  emerald_garden: '#F3F6F1',
};

export const THEME_SURFACE_COLOR: Record<ResolvedSakinaTheme, string> = {
  sakina_light: '#FFFDF9',
  sakina_dark: '#191D1B',
  sakina_oled: '#0C0F0D',
  sakina_sunset: '#24191D',
  emerald_garden: '#FCFDFB',
};

export function mapLegacyThemeToSakina(
  themeId: ThemeId | SakinaThemeMode | string | undefined
): SakinaThemeMode {
  switch (themeId) {
    case 'mihrab_night':
    case 'dark':
    case 'sakina_dark':
      return 'dark';
    case 'sakina_oled':
    case 'oled':
      return 'oled';
    case 'sakina_sunset':
    case 'sunset':
      return 'sunset';
    case 'emerald_garden':
    case 'emerald':
      return 'emerald';
    case 'living_horizon':
    case 'system':
      return 'system';
    case 'dawn_manuscript':
    case 'light':
    case 'sakina_light':
    default:
      return 'light';
  }
}

export function resolveThemeFromMode(
  mode: SakinaThemeMode | ThemeId | string,
  prefersDark?: boolean
): ResolvedSakinaTheme {
  const normalized = mapLegacyThemeToSakina(mode);
  if (normalized === 'dark') return 'sakina_dark';
  if (normalized === 'oled') return 'sakina_oled';
  if (normalized === 'sunset') return 'sakina_sunset';
  if (normalized === 'emerald') return 'emerald_garden';
  if (normalized === 'system') {
    const sysDark =
      prefersDark ??
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    return sysDark ? 'sakina_dark' : 'sakina_light';
  }
  return 'sakina_light';
}

export function isDarkResolvedTheme(theme: ResolvedSakinaTheme): boolean {
  return theme === 'sakina_dark' || theme === 'sakina_oled' || theme === 'sakina_sunset';
}

async function syncNativeSystemBars(resolved: ResolvedSakinaTheme): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return;
    const isDark = isDarkResolvedTheme(resolved);
    const statusColor = THEME_META_COLOR[resolved];
    const navColor = THEME_SURFACE_COLOR[resolved];

    const { StatusBar, Style } = await import('@capacitor/status-bar');
    // overlaysWebView: true keeps layout consistent on Android 15+ edge-to-edge & iOS
    await StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
    await StatusBar.setBackgroundColor({ color: statusColor }).catch(() => {});
    // In Capacitor: Style.Dark = light (white) icons for dark bg; Style.Light = dark icons for light bg
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light }).catch(() => {});

    const { syncNativeSystemBarsColor } = await import('../services/nativeAdhan');
    await syncNativeSystemBarsColor(statusColor, navColor, isDark);
  } catch {
    // Ignore when running outside native shell
  }
}

export function applySakinaTheme(mode: SakinaThemeMode | ThemeId | string): ResolvedSakinaTheme {
  const resolved = resolveThemeFromMode(mode);
  const isDark = isDarkResolvedTheme(resolved);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.setAttribute('data-theme', resolved);
    root.setAttribute('data-theme-mode', isDark ? 'dark' : 'light');
    root.style.backgroundColor = THEME_META_COLOR[resolved];
    root.style.colorScheme = isDark ? 'dark' : 'light';

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', THEME_META_COLOR[resolved]);
    }
    const appleStatusBar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (appleStatusBar) {
      appleStatusBar.setAttribute('content', isDark ? 'black-translucent' : 'default');
    }
  }
  void syncNativeSystemBars(resolved);
  return resolved;
}
