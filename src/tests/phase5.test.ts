import { describe, it, expect, beforeEach } from 'vitest';
import {
  getHijriDateInfo,
  getMonthlyPrayerSchedule,
  getQiblaBearing,
  searchGlobalCities,
  DEFAULT_PRAYER_OFFSETS,
} from '../services/prayerTimes';
import {
  loadNotificationInbox,
  markInboxAllRead,
  pushInboxNotification,
} from '../services/notificationPlanner';

describe('Phase 5: Global Cities, Qibla, Hijri, Monthly Prayer Schedule & Notification Inbox', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
        removeItem: (k: string) => {
          store.delete(k);
        },
        clear: () => {
          store.clear();
        },
      },
    });
  });

  it('searches 5,000+ global cities asynchronously and returns Cairo/Tokyo', async () => {
    const cairo = await searchGlobalCities('القاهرة', 10);
    expect(cairo.some((c) => c.name === 'القاهرة')).toBe(true);

    const tokyo = await searchGlobalCities('Tokyo', 10);
    expect(tokyo.length).toBeGreaterThan(0);
    expect(tokyo[0].timeZone).toBe('Asia/Tokyo');
  });

  it('computes accurate Qibla bearing for Cairo (~136 deg Southeast)', () => {
    const qibla = getQiblaBearing(30.0444, 31.2357);
    expect(qibla.degrees).toBeGreaterThan(130);
    expect(qibla.degrees).toBeLessThan(145);
    expect(qibla.directionLabel).toBe('الجنوب الشرقي');
  });

  it('formats Hijri Umm al-Qura date and detects Friday', () => {
    // 2025-02-28 is a Friday
    const friday = new Date(2025, 1, 28, 12, 0, 0);
    const info = getHijriDateInfo(friday, 'latin');
    expect(info.isFriday).toBe(true);
    expect(info.year).toBeGreaterThanOrEqual(1446);
    expect(info.formatted.length).toBeGreaterThan(5);
  });

  it('generates full monthly prayer schedule matching days in month', () => {
    const feb2025 = getMonthlyPrayerSchedule(
      2025,
      1,
      30.0444,
      31.2357,
      'Egyptian',
      'Africa/Cairo',
      'shafi',
      DEFAULT_PRAYER_OFFSETS,
      'latin'
    );
    expect(feb2025).toHaveLength(28);
    expect(feb2025[0].fajr).toMatch(/:/);
  });

  it('persists and marks read items in notification inbox', () => {
    pushInboxNotification('تنبيه تجريبي', 'تفاصيل الاختبار');
    const items = loadNotificationInbox();
    expect(items.length).toBe(1);
    expect(items[0].read).toBe(false);

    const updated = markInboxAllRead();
    expect(updated[0].read).toBe(true);
  });
});
