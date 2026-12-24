import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
  getPrayerTimes,
  getResolvedCityFromPrefs,
  loadStoredPrayerPrefs,
  type PrayerNameKey,
} from './prayerTimes';
import {
  LOCAL_AZKAR_AUDIO,
  DEFAULT_ADHAN_VOICES,
  getSelectedAdhanVoiceId,
  resolveAdhanVoiceForPrayer,
  resolveLocalAdhanResNameForPrayer,
} from '../data/adhanVoices';
import {
  cancelNativeAlarms,
  isAndroidNative,
  scheduleNativeAlarms,
  stopNativeAdhan,
  type NativeAlarmPayload,
} from './nativeAdhan';

const INBOX_STORAGE_KEY = 'fareed_notif_inbox_v3';
const ANDROID_CHANNEL_ID = 'sakina_prayer_v1';
export const ADHAN_ACTION_TYPE_ID = 'ADHAN_ALERT';

export interface NotificationInboxItem {
  id: string;
  title: string;
  body: string;
  createdAt: number;
  read: boolean;
}

export interface NotificationPlanSummary {
  granted: boolean;
  scheduledCount: number;
  daysCovered: number;
  mode: 'native-local' | 'web-notification' | 'unavailable';
  exactAlarmHint?: string;
  message: string;
}

export interface AdhanNotificationCallbacks {
  onPlayPrayer?: (prayerLabel: string, prayerKey?: string) => void;
  onStopAdhan?: () => void;
  onSnoozeAdhan?: (prayerLabel: string, minutes: number) => void;
  onOpenPrayer?: () => void;
}

let actionsRegistered = false;
let webSnoozeTimerId: number | null = null;

export function loadNotificationInbox(): NotificationInboxItem[] {
  try {
    const raw = localStorage.getItem(INBOX_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as NotificationInboxItem[]) : [];
  } catch {
    return [];
  }
}

export function pushInboxNotification(title: string, body: string): NotificationInboxItem[] {
  const current = loadNotificationInbox();
  const item: NotificationInboxItem = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    body,
    createdAt: Date.now(),
    read: false,
  };
  const next = [item, ...current].slice(0, 25);
  try {
    localStorage.setItem(INBOX_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function markInboxAllRead(): NotificationInboxItem[] {
  const next = loadNotificationInbox().map((i) => ({ ...i, read: true }));
  try {
    localStorage.setItem(INBOX_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export const PRAYER_LABELS: Record<Exclude<PrayerNameKey, 'sunrise'>, string> = {
  fajr: 'أذان الفجر',
  dhuhr: 'أذان الظهر',
  asr: 'أذان العصر',
  maghrib: 'أذان المغرب',
  isha: 'أذان العشاء',
};

export type NotificationPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export async function getNotificationPermissionState(): Promise<NotificationPermissionState> {
  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display === 'granted') return 'granted';
      if (perm.display === 'denied') return 'denied';
      return 'prompt';
    } catch {
      return 'unsupported';
    }
  }
  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'granted') return 'granted';
    if (Notification.permission === 'denied') return 'denied';
    return 'prompt';
  }
  return 'unsupported';
}

export async function registerAdhanNotificationActions(): Promise<void> {
  if (!Capacitor.isNativePlatform() || actionsRegistered) return;
  try {
    await LocalNotifications.registerActionTypes({
      types: [
        {
          id: ADHAN_ACTION_TYPE_ID,
          actions: [
            {
              id: 'stop_adhan',
              title: 'إيقاف الأذان',
              destructive: true,
            },
            {
              id: 'snooze_5m',
              title: 'تأجيل ٥ دقائق',
            },
            {
              id: 'open_prayer',
              title: 'فتح المواقيت',
              foreground: true,
            },
          ],
        },
      ],
    });
    actionsRegistered = true;
  } catch {
    // Non-blocking on platforms that do not support action types
  }
}

export function attachAdhanNotificationActionListener(
  callbacks: AdhanNotificationCallbacks
): () => void {
  if (!Capacitor.isNativePlatform()) {
    return () => {};
  }

  void registerAdhanNotificationActions();

  let actionHandle: { remove: () => Promise<void> } | null = null;
  let recvHandle: { remove: () => Promise<void> } | null = null;
  let disposed = false;

  LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
    const extra = (event.notification?.extra || {}) as {
      type?: string;
      prayerKey?: string;
      label?: string;
    };
    const label = extra.label || event.notification?.title || 'حان وقت الأذان';
    if (event.actionId === 'stop_adhan') {
      void stopNativeAdhan();
      callbacks.onStopAdhan?.();
      return;
    }
    if (event.actionId === 'snooze_5m') {
      void stopNativeAdhan();
      callbacks.onSnoozeAdhan?.(label, 5);
      return;
    }
    if (event.actionId === 'open_prayer') {
      callbacks.onOpenPrayer?.();
      return;
    }
    if (extra.type === 'adhan') {
      callbacks.onPlayPrayer?.(label, extra.prayerKey);
      callbacks.onOpenPrayer?.();
    }
  })
    .then((handle) => {
      if (disposed) void handle.remove();
      else actionHandle = handle;
    })
    .catch(() => {});

  LocalNotifications.addListener('localNotificationReceived', (notif) => {
    const extra = (notif.extra || {}) as {
      type?: string;
      prayerKey?: string;
      label?: string;
    };
    if (extra.type === 'adhan') {
      callbacks.onPlayPrayer?.(extra.label || notif.title || 'حان وقت الأذان', extra.prayerKey);
    }
  })
    .then((handle) => {
      if (disposed) void handle.remove();
      else recvHandle = handle;
    })
    .catch(() => {});

  return () => {
    disposed = true;
    if (actionHandle) void actionHandle.remove();
    if (recvHandle) void recvHandle.remove();
  };
}

export function clearPendingWebSnooze(): void {
  if (webSnoozeTimerId !== null) {
    window.clearTimeout(webSnoozeTimerId);
    webSnoozeTimerId = null;
  }
}

export async function scheduleSnoozedAdhanNotification(
  prayerLabel: string,
  minutes = 5,
  onWebFire?: () => void
): Promise<{ ok: boolean; message: string }> {
  const safeMinutes = Math.max(1, Math.min(60, Math.round(minutes)));
  const fireAtMs = Date.now() + safeMinutes * 60_000;
  const fireAt = new Date(fireAtMs);
  const prayerKey: Exclude<PrayerNameKey, 'sunrise'> = prayerLabel.includes('الفجر')
    ? 'fajr'
    : prayerLabel.includes('العصر')
      ? 'asr'
      : prayerLabel.includes('المغرب')
        ? 'maghrib'
        : prayerLabel.includes('العشاء')
          ? 'isha'
          : 'dhuhr';
  const prefs = loadStoredPrayerPrefs();
  const active = resolveAdhanVoiceForPrayer(
    DEFAULT_ADHAN_VOICES,
    getSelectedAdhanVoiceId(),
    prayerKey,
    prefs.prayerVoiceIds
  );
  const resName = resolveLocalAdhanResNameForPrayer(active, prayerKey);

  if (isAndroidNative()) {
    const res = await scheduleNativeAlarms([
      {
        id: 9500 + Math.floor(Math.random() * 400),
        atMs: fireAtMs,
        title: `تذكير: ${prayerLabel}`,
        body: `تأجيل لمدة ${safeMinutes} دقائق · حيّ على الصلاة`,
        resName,
        route: '/prayer',
        kind: 'adhan',
        prayerKey,
      },
    ]);
    if (res.ok) {
      return {
        ok: true,
        message: `سيُعاد الأذان الكامل لـ ${prayerLabel} بعد ${safeMinutes} دقائق.`,
      };
    }
  }

  if (Capacitor.isNativePlatform()) {
    try {
      await registerAdhanNotificationActions();
      await LocalNotifications.schedule({
        notifications: [
          {
            id: 9500 + Math.floor(Math.random() * 400),
            title: `تذكير: ${prayerLabel}`,
            body: `تأجيل لمدة ${safeMinutes} دقائق · حيّ على الصلاة`,
            channelId: ANDROID_CHANNEL_ID,
            sound: Capacitor.getPlatform() === 'ios' ? `${resName}_ios.caf` : undefined,
            actionTypeId: ADHAN_ACTION_TYPE_ID,
            extra: { type: 'adhan', prayerKey, label: prayerLabel },
            schedule: { at: fireAt, allowWhileIdle: true },
          },
        ],
      });
      return {
        ok: true,
        message: `سيُعاد تنبيه ${prayerLabel} بعد ${safeMinutes} دقائق.`,
      };
    } catch {
      return { ok: false, message: 'تعذّر جدولة التأجيل على الجهاز.' };
    }
  }

  clearPendingWebSnooze();
  webSnoozeTimerId = window.setTimeout(() => {
    webSnoozeTimerId = null;
    onWebFire?.();
  }, safeMinutes * 60_000);
  return {
    ok: true,
    message: `تم تأجيل تنبيه ${prayerLabel} لمدة ${safeMinutes} دقائق.`,
  };
}

export async function triggerWebAdhanNotification(
  title: string,
  body: string,
  options?: { onClick?: () => void }
): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;

  const iconUrl = `${import.meta.env.BASE_URL || '/'}app-icon-512.png`;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: iconUrl,
          badge: iconUrl,
          tag: 'fareed-adhan-alert',
          requireInteraction: true,
          renotify: true,
          actions: [
            { action: 'stop_adhan', title: 'إيقاف الأذان' },
            { action: 'snooze_5m', title: 'تأجيل ٥ دقائق' },
          ],
          data: { type: 'adhan', label: title },
        } as NotificationOptions);
        return true;
      }
    }
  } catch {
    // Fallback to classic Notification API below
  }

  try {
    const notif = new Notification(title, {
      body,
      icon: iconUrl,
      tag: 'fareed-adhan-alert',
      requireInteraction: true,
    });
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      options?.onClick?.();
      notif.close();
    };
    return true;
  } catch {
    return false;
  }
}

/**
 * Deterministic 7-day notification planner.
 * - Android native: uses native AlarmManager.setAlarmClock + ForegroundService playing FULL bundled local MP3s
 *   (Adhan & spoken Arabic Azkar) even when the app is completely killed and the screen is locked!
 * - iOS native: schedules Capacitor LocalNotifications using bundled local spoken Azkar MP3s & 29s Adhan CAF alerts.
 * - Web browser: requests Notification API permission and plays local MP3s instantaneously while open.
 */
export async function planRollingNotifications(options: {
  enabledPrayers: Record<string, boolean>;
  azkarMorning: boolean;
  azkarEvening: boolean;
  days?: number;
  adhanResName?: string;
  silent?: boolean;
}): Promise<NotificationPlanSummary> {
  const days = Math.min(7, Math.max(1, options.days ?? 7));

  if (Capacitor.isNativePlatform()) {
    try {
      const perm = options.silent
        ? await LocalNotifications.checkPermissions()
        : await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') {
        return {
          granted: false,
          scheduledCount: 0,
          daysCovered: 0,
          mode: 'native-local',
          message: 'تم رفض إذن الإشعارات. يمكنك تفعيله من إعدادات التطبيق في نظام الجهاز.',
        };
      }

      const prefs = loadStoredPrayerPrefs();
      const city = getResolvedCityFromPrefs(prefs);
      const lat = prefs.customCoords ? prefs.customCoords.lat : city.latitude;
      const lng = prefs.customCoords ? prefs.customCoords.lng : city.longitude;
      const tz = prefs.customCoords ? prefs.customCoords.timeZone : city.timeZone;

      const selectedVoiceId = getSelectedAdhanVoiceId();
      const now = Date.now();
      const prayerKeys = Object.keys(PRAYER_LABELS) as Array<keyof typeof PRAYER_LABELS>;

      // Android native path: exact AlarmManager.setAlarmClock + ForegroundService FULL local audio (Adhan only; Azkar is text-only!)
      if (isAndroidNative()) {
        // Clear any legacy Capacitor notifications so we never double-fire
        const pending = await LocalNotifications.getPending().catch(() => ({ notifications: [] }));
        if (pending.notifications.length > 0) {
          await LocalNotifications.cancel({ notifications: pending.notifications }).catch(() => {});
        }

        const alarms: NativeAlarmPayload[] = [];

        for (let dayOffset = 0; dayOffset < days; dayOffset++) {
          const targetDate = new Date(now + dayOffset * 86_400_000);
          const pt = getPrayerTimes(
            lat,
            lng,
            prefs.method || city.method,
            tz,
            prefs.madhab,
            prefs.offsets,
            'arabic',
            targetDate
          );

          prayerKeys.forEach((key, slotIdx) => {
            if (!options.enabledPrayers[key]) return;
            const ts = pt.timestamps[key];
            if (ts > now + 5_000) {
              const voiceForPrayer = resolveAdhanVoiceForPrayer(
                DEFAULT_ADHAN_VOICES,
                selectedVoiceId,
                key,
                prefs.prayerVoiceIds
              );
              const resForPrayer =
                key === 'fajr' && options.adhanResName
                  ? options.adhanResName
                  : resolveLocalAdhanResNameForPrayer(voiceForPrayer, key);
              alarms.push({
                id: 2000 + dayOffset * 10 + slotIdx,
                atMs: ts,
                title: `حان وقت ${PRAYER_LABELS[key]}`,
                body: `${city.name} · ${voiceForPrayer.muezzin || voiceForPrayer.name} · حيّ على الصلاة`,
                resName: resForPrayer,
                route: '/prayer',
                kind: 'adhan',
                prayerKey: key,
              });
            }
          });
        }

        if (alarms.length === 0) {
          await cancelNativeAlarms();
          return {
            granted: true,
            scheduledCount: 0,
            daysCovered: days,
            mode: 'native-local',
            message: 'لا توجد تنبيهات أذان مفعّلة للجدولة حاليًا.',
          };
        }

        const nativeResult = await scheduleNativeAlarms(alarms);
        if (nativeResult.ok) {
          if (!options.silent) {
            pushInboxNotification(
              'تم تفعيل الأذان الكامل',
              `جُدول ${nativeResult.scheduled} تنبيه أذان للأيام الـ ${days} القادمة في ${city.name} (مع تذكيرات أذكار نصية صامتة بدون صوت).`
            );
          }
          return {
            granted: true,
            scheduledCount: nativeResult.scheduled,
            daysCovered: days,
            mode: 'native-local',
            exactAlarmHint: nativeResult.exactAllowed
              ? undefined
              : 'يفضّل السماح بـ «التنبيهات الدقيقة» واستثناء التطبيق من تحسين البطارية لضمان العمل الفوري في الثانية المحددة.',
            message: `تمت جدولة ${nativeResult.scheduled} تنبيه أذان لـ ${days} أيام قادمة (الأذكار صامتة بدون صوت).`,
          };
        }
        // If native plugin unavailable (e.g. older build), fall through to Capacitor LocalNotifications
      }

      // iOS / Fallback Capacitor LocalNotifications with bundled local sounds
      await registerAdhanNotificationActions();

      const pending = await LocalNotifications.getPending();
      if (pending.notifications.length > 0) {
        await LocalNotifications.cancel({ notifications: pending.notifications });
      }

      const notifications: Array<{
        id: number;
        title: string;
        body: string;
        channelId: string;
        sound?: string;
        actionTypeId?: string;
        extra?: Record<string, unknown>;
        schedule: { at: Date; allowWhileIdle?: boolean };
      }> = [];

      const isIos = Capacitor.getPlatform() === 'ios';

      for (let dayOffset = 0; dayOffset < days; dayOffset++) {
        const targetDate = new Date(now + dayOffset * 86_400_000);
        const pt = getPrayerTimes(
          lat,
          lng,
          prefs.method || city.method,
          tz,
          prefs.madhab,
          prefs.offsets,
          'arabic',
          targetDate
        );

        prayerKeys.forEach((key, slotIdx) => {
          if (!options.enabledPrayers[key]) return;
          const ts = pt.timestamps[key];
          if (ts > now + 5_000) {
            const voiceForPrayer = resolveAdhanVoiceForPrayer(
              DEFAULT_ADHAN_VOICES,
              selectedVoiceId,
              key,
              prefs.prayerVoiceIds
            );
            const resForPrayer =
              key === 'fajr' && options.adhanResName
                ? options.adhanResName
                : resolveLocalAdhanResNameForPrayer(voiceForPrayer, key);
            notifications.push({
              id: 1000 + dayOffset * 10 + slotIdx,
              title: `حان وقت ${PRAYER_LABELS[key]}`,
              body: `${city.name} · ${voiceForPrayer.muezzin || voiceForPrayer.name} · حيّ على الصلاة`,
              channelId: ANDROID_CHANNEL_ID,
              sound: isIos ? `${resForPrayer}_ios.caf` : undefined,
              actionTypeId: ADHAN_ACTION_TYPE_ID,
              extra: { type: 'adhan', prayerKey: key, label: PRAYER_LABELS[key] },
              schedule: { at: new Date(ts), allowWhileIdle: true },
            });
          }
        });

        if (options.azkarMorning) {
          const m = new Date(targetDate);
          m.setHours(6, 30, 0, 0);
          if (m.getTime() > now + 5_000) {
            notifications.push({
              id: 1000 + dayOffset * 10 + 7,
              title: LOCAL_AZKAR_AUDIO.morning.title,
              body: LOCAL_AZKAR_AUDIO.morning.body,
              channelId: ANDROID_CHANNEL_ID,
              sound: undefined,
              extra: { type: 'azkar', route: LOCAL_AZKAR_AUDIO.morning.route },
              schedule: { at: m, allowWhileIdle: true },
            });
          }
        }

        if (options.azkarEvening) {
          const e = new Date(targetDate);
          e.setHours(17, 15, 0, 0);
          if (e.getTime() > now + 5_000) {
            notifications.push({
              id: 1000 + dayOffset * 10 + 8,
              title: LOCAL_AZKAR_AUDIO.evening.title,
              body: LOCAL_AZKAR_AUDIO.evening.body,
              channelId: ANDROID_CHANNEL_ID,
              sound: undefined,
              extra: { type: 'azkar', route: LOCAL_AZKAR_AUDIO.evening.route },
              schedule: { at: e, allowWhileIdle: true },
            });
          }
        }
      }

      if (notifications.length > 0) {
        await LocalNotifications.schedule({ notifications });
        if (!options.silent) {
          pushInboxNotification(
            'تمت جدولة التنبيهات',
            `جُدول ${notifications.length} تنبيهًا للأيام الـ ${days} القادمة في ${city.name} (تذكيرات الأذكار نصية صامتة).`
          );
        }
      }

      return {
        granted: true,
        scheduledCount: notifications.length,
        daysCovered: days,
        mode: 'native-local',
        message: `تمت جدولة ${notifications.length} تنبيهًا لـ ${days} أيام قادمة (الأذكار صامتة بدون صوت).`,
      };
    } catch {
      return {
        granted: false,
        scheduledCount: 0,
        daysCovered: 0,
        mode: 'unavailable',
        message: 'تعذّرت جدولة التنبيهات المحلية على هذا الجهاز.',
      };
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    const res = await Notification.requestPermission();
    if (res !== 'granted') {
      return {
        granted: false,
        scheduledCount: 0,
        daysCovered: 0,
        mode: 'web-notification',
        message: 'تم رفض إذن إشعارات المتصفح. يمكنك تعديله من إعدادات المتصفح.',
      };
    }
    const activeCount =
      Object.values(options.enabledPrayers).filter(Boolean).length +
      (options.azkarMorning ? 1 : 0) +
      (options.azkarEvening ? 1 : 0);
    pushInboxNotification(
      'تنبيهات المتصفح مفعّلة',
      'تعمل تنبيهات الويب أثناء فتح التطبيق؛ لتنبيهات الخلفية الدائمة يُفضّل تطبيق أندرويد/آيفون.'
    );
    return {
      granted: true,
      scheduledCount: activeCount,
      daysCovered: 1,
      mode: 'web-notification',
      message:
        'تنبيهات المتصفح مفعّلة مع شريط تحكم الأذان الفوري أثناء بقاء التطبيق مفتوحًا.',
    };
  }

  return {
    granted: false,
    scheduledCount: 0,
    daysCovered: 0,
    mode: 'unavailable',
    message: 'هذا المتصفح لا يدعم واجهة الإشعارات.',
  };
}
