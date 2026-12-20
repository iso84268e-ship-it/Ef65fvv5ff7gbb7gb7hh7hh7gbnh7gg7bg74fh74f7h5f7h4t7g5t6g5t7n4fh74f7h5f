import type { RecitationReadingMode, SettingsState, ThemeId } from '../types';
import { mapLegacyThemeToSakina } from '../design/theme';
import { setGlobalDigitsMode } from '../utils/arabicNumbers';

const SETTINGS_STORAGE_KEY = 'fareed_app_settings_v2';
const LEGACY_KEYS = {
  theme: 'fareed_theme',
  fontSize: 'fareed_font_size',
  readingMode: 'fareed_reading_mode',
  playbackRate: 'fareed_playback_rate',
  volume: 'fareed_volume',
  repeatOne: 'fareed_repeat_one',
};

export const DEFAULT_SETTINGS: SettingsState = {
  version: 2,
  theme: 'light',
  fontSizeScale: 1,
  readingMode: 'mushaf',
  digitsMode: 'arabic',
  hapticsEnabled: true,
  masbahaSoundEnabled: true,
  masbahaSoundProfile: 'wood_bead',
  masbahaSoundVolume: 0.75,
  syncOffsetMs: 0,
  tapReactionLatencyMs: 140,
  downloadWifiOnly: false,
  notifNewRecitations: false,
  notifAdhan: false,
  notifAzkarMorning: false,
  notifAzkarEvening: false,
  autoPlayNextSurah: true,
  autoScrollToAyah: true,
  playbackRate: 1,
  volume: 1,
  repeatOne: false,
  introShortAfterFirst: true,
  onboardingCompleted: false,
};

function normalizeTheme(raw: ThemeId | string | null | undefined): ThemeId {
  return mapLegacyThemeToSakina(raw ?? undefined);
}

function normalizeReadingMode(raw: string | null | undefined): RecitationReadingMode {
  if (raw === 'ayah' || raw === 'pages' || raw === 'flow' || raw === 'mushaf') {
    return raw;
  }
  return 'mushaf';
}

const VALID_TAP_PROFILES = [
  'wood_bead',
  'amber_bead',
  'water_drop',
  'crystal_soft',
  'mechanical',
  'soft_tap',
] as const;

function normalizeTapProfile(raw: unknown): SettingsState['masbahaSoundProfile'] {
  if (typeof raw === 'string' && (VALID_TAP_PROFILES as readonly string[]).includes(raw)) {
    return raw as SettingsState['masbahaSoundProfile'];
  }
  return 'wood_bead';
}

export function loadSettings(): SettingsState {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SettingsState>;
      const merged: SettingsState = {
        ...DEFAULT_SETTINGS,
        ...parsed,
        version: 2,
        theme: normalizeTheme(parsed.theme),
        readingMode: normalizeReadingMode(parsed.readingMode),
        masbahaSoundProfile: normalizeTapProfile(parsed.masbahaSoundProfile),
        masbahaSoundVolume: clampNumber(parsed.masbahaSoundVolume ?? 0.75, 0.05, 1),
        syncOffsetMs: clampNumber(parsed.syncOffsetMs ?? 0, -500, 500),
        tapReactionLatencyMs: clampNumber(parsed.tapReactionLatencyMs ?? 140, 0, 350),
        fontSizeScale: clampNumber(parsed.fontSizeScale ?? 1, 0.85, 1.45),
        playbackRate: clampNumber(parsed.playbackRate ?? 1, 0.5, 2.0),
        volume: clampNumber(parsed.volume ?? 1, 0, 1),
      };
      setGlobalDigitsMode(merged.digitsMode);
      return merged;
    }

    // One-time migration from legacy v1 keys
    const legacyFontSize = Number(localStorage.getItem(LEGACY_KEYS.fontSize));
    const migrated: SettingsState = {
      ...DEFAULT_SETTINGS,
      theme: normalizeTheme(localStorage.getItem(LEGACY_KEYS.theme)),
      fontSizeScale:
        Number.isFinite(legacyFontSize) && legacyFontSize >= 0.85 && legacyFontSize <= 1.45
          ? legacyFontSize
          : 1,
      readingMode: normalizeReadingMode(localStorage.getItem(LEGACY_KEYS.readingMode)),
      playbackRate: clampNumber(Number(localStorage.getItem(LEGACY_KEYS.playbackRate) || 1), 0.5, 2),
      volume: clampNumber(Number(localStorage.getItem(LEGACY_KEYS.volume) || 1), 0, 1),
      repeatOne: localStorage.getItem(LEGACY_KEYS.repeatOne) === 'true',
    };
    saveSettings(migrated);
    setGlobalDigitsMode(migrated.digitsMode);
    return migrated;
  } catch {
    setGlobalDigitsMode(DEFAULT_SETTINGS.digitsMode);
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(next: SettingsState): SettingsState {
  const sanitized: SettingsState = {
    ...DEFAULT_SETTINGS,
    ...next,
    version: 2,
    theme: normalizeTheme(next.theme),
    readingMode: normalizeReadingMode(next.readingMode),
    masbahaSoundProfile: normalizeTapProfile(next.masbahaSoundProfile),
    masbahaSoundVolume: clampNumber(next.masbahaSoundVolume ?? 0.75, 0.05, 1),
    syncOffsetMs: clampNumber(next.syncOffsetMs, -500, 500),
    tapReactionLatencyMs: clampNumber(next.tapReactionLatencyMs, 0, 350),
    fontSizeScale: clampNumber(next.fontSizeScale, 0.85, 1.45),
    playbackRate: clampNumber(next.playbackRate, 0.5, 2.0),
    volume: clampNumber(next.volume, 0, 1),
  };
  setGlobalDigitsMode(sanitized.digitsMode);
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota errors
  }
  return sanitized;
}

function clampNumber(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}
