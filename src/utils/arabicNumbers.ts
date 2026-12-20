import type { DigitsMode } from '../types';

const EASTERN_ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

let activeDigitsMode: DigitsMode = 'arabic';

export function setGlobalDigitsMode(mode: DigitsMode): void {
  activeDigitsMode = mode;
}

export function getGlobalDigitsMode(): DigitsMode {
  return activeDigitsMode;
}

export function toArabicDigits(
  input: string | number,
  mode: DigitsMode = activeDigitsMode
): string {
  const str = String(input);
  if (mode === 'latin') {
    return str.replace(/[٠-٩]/g, (d) => String(EASTERN_ARABIC_DIGITS.indexOf(d)));
  }
  return str.replace(/\d/g, (digit) => EASTERN_ARABIC_DIGITS[Number(digit)] ?? digit);
}

export function formatArabicNumber(
  num: number,
  mode: DigitsMode = activeDigitsMode
): string {
  return toArabicDigits(Math.trunc(num), mode);
}

export function formatArabicClock(
  seconds: number,
  mode: DigitsMode = activeDigitsMode
): string {
  if (!Number.isFinite(seconds) || seconds < 0) return toArabicDigits('00:00', mode);
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    const raw = `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    return toArabicDigits(raw, mode);
  }
  const raw = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return toArabicDigits(raw, mode);
}

export function formatPreciseClockMs(
  ms: number,
  mode: DigitsMode = activeDigitsMode
): string {
  if (!Number.isFinite(ms) || ms < 0) return toArabicDigits('00:00.0', mode);
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const tenths = Math.floor((ms % 1000) / 100);
  const raw = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
  return toArabicDigits(raw, mode);
}

export function normalizeArabicForSearch(text: string): string {
  if (!text) return '';
  return text
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/\u0640/g, '')
    .replace(/\u0671/g, 'ا')
    .replace(/[إأآا]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
