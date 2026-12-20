import { describe, expect, it } from 'vitest';
import { DEFAULT_PRAYER_OFFSETS, getPrayerTimes } from '../services/prayerTimes';

describe('Prayer Times Calculation & Timezone Accuracy', () => {
  it('computes Cairo Dhuhr around midday (11:30–12:30 PM Cairo time) regardless of host OS timezone', () => {
    // Fixed date: Dec 16, 2026 10:00 UTC (12:00 PM Cairo)
    const fixedNow = new Date('2026-12-16T10:00:00.000Z');
    const cairo = getPrayerTimes(
      30.0444,
      31.2357,
      'Egyptian',
      'Africa/Cairo',
      'shafi',
      DEFAULT_PRAYER_OFFSETS,
      'latin',
      fixedNow
    );
    // Cairo Dhuhr in mid-December is around 11:51 AM – 11:55 AM
    expect(cairo.dhuhr.startsWith('11:5')).toBe(true);
    expect(cairo.dhuhr.endsWith('ص')).toBe(true);
    // Sunrise should be around 06:40–06:50 AM
    expect(cairo.sunrise.startsWith('06:4')).toBe(true);
  });

  it('produces later Asr time under Hanafi madhab than Shafi madhab', () => {
    const fixedNow = new Date('2026-12-16T10:00:00.000Z');
    const shafi = getPrayerTimes(30.0444, 31.2357, 'Egyptian', 'Africa/Cairo', 'shafi', DEFAULT_PRAYER_OFFSETS, 'latin', fixedNow);
    const hanafi = getPrayerTimes(30.0444, 31.2357, 'Egyptian', 'Africa/Cairo', 'hanafi', DEFAULT_PRAYER_OFFSETS, 'latin', fixedNow);
    expect(hanafi.timestamps.asr).toBeGreaterThan(shafi.timestamps.asr);
  });

  it('applies manual minute offsets accurately', () => {
    const fixedNow = new Date('2026-12-16T10:00:00.000Z');
    const base = getPrayerTimes(30.0444, 31.2357, 'Egyptian', 'Africa/Cairo', 'shafi', DEFAULT_PRAYER_OFFSETS, 'latin', fixedNow);
    const shifted = getPrayerTimes(
      30.0444,
      31.2357,
      'Egyptian',
      'Africa/Cairo',
      'shafi',
      { ...DEFAULT_PRAYER_OFFSETS, fajr: 5 },
      'latin',
      fixedNow
    );
    expect(shifted.timestamps.fajr - base.timestamps.fajr).toBe(5 * 60_000);
  });
});
