import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import type { PrayerTimesData } from '../services/prayerTimes';

export type PlatformKind = 'capacitor-android' | 'capacitor-ios' | 'tauri' | 'web';

export function getPlatformKind(): PlatformKind {
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    return 'tauri';
  }
  if (Capacitor.isNativePlatform()) {
    return Capacitor.getPlatform() === 'ios' ? 'capacitor-ios' : 'capacitor-android';
  }
  return 'web';
}

export function isNativePlatform(): boolean {
  return getPlatformKind() !== 'web';
}

const PUBLIC_APP_URL = 'https://iso84268e-ship-it.github.io/Fareeed/';

export function getShareableAppUrl(query?: string): string {
  const cleanQuery = query ? `?${query.replace(/^\?/, '')}` : '';
  if (typeof window !== 'undefined' && !isNativePlatform()) {
    const host = window.location.hostname.toLowerCase();
    const isLocalHost =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.endsWith('.localhost');
    if (!isLocalHost && /^https?:$/i.test(window.location.protocol)) {
      const basePath = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
      return `${window.location.origin}${basePath}${cleanQuery}`;
    }
  }
  return `${PUBLIC_APP_URL}${cleanQuery}`;
}

export async function triggerHaptic(
  kind: 'light' | 'medium' | 'heavy' = 'light',
  enabled = true
): Promise<void> {
  if (!enabled) return;
  try {
    if (Capacitor.isNativePlatform()) {
      const style =
        kind === 'heavy'
          ? ImpactStyle.Heavy
          : kind === 'medium'
            ? ImpactStyle.Medium
            : ImpactStyle.Light;
      await Haptics.impact({ style });
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(kind === 'heavy' ? 18 : kind === 'medium' ? 12 : 7);
    }
  } catch {
    // Ignore haptic errors on unsupported hardware
  }
}

export async function shareContent(params: {
  title: string;
  text: string;
  url?: string;
}): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Share.share({
        title: params.title,
        text: params.text,
        url: params.url,
        dialogTitle: params.title,
      });
      return 'shared';
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({
        title: params.title,
        text: params.text,
        url: params.url,
      });
      return 'shared';
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(
        params.url ? `${params.text}\n${params.url}` : params.text
      );
      return 'copied';
    }
    return 'failed';
  } catch {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(
          params.url ? `${params.text}\n${params.url}` : params.text
        );
        return 'copied';
      } catch {
        return 'failed';
      }
    }
    return 'failed';
  }
}

export interface NotificationScheduleStatus {
  granted: boolean;
  scheduledCount: number;
  mode: 'native-local' | 'web-notification' | 'unavailable';
  message: string;
}

export async function requestAndSchedulePrayerNotifications(params: {
  enabledPrayers: Record<string, boolean>;
  prayerTimes: PrayerTimesData;
  azkarMorning?: boolean;
  azkarEvening?: boolean;
}): Promise<NotificationScheduleStatus> {
  const kind = getPlatformKind();

  if (kind === 'capacitor-android' || kind === 'capacitor-ios') {
    try {
      const perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') {
        return {
          granted: false,
          scheduledCount: 0,
          mode: 'native-local',
          message: 'يرجى السماح بالإشعارات من إعدادات الجهاز لتنبيهات الأذان والأذكار.',
        };
      }

      const pending = await LocalNotifications.getPending();
      if (pending.notifications.length > 0) {
        await LocalNotifications.cancel({ notifications: pending.notifications });
      }

      const labels: Record<string, string> = {
        fajr: 'أذان الفجر',
        dhuhr: 'أذان الظهر',
        asr: 'أذان العصر',
        maghrib: 'أذان المغرب',
        isha: 'أذان العشاء',
      };

      const notifications: Array<{
        id: number;
        title: string;
        body: string;
        schedule: { at: Date; repeats?: boolean; every?: 'day' };
      }> = [];

      let nextId = 100;
      const now = Date.now();
      for (const [key, title] of Object.entries(labels)) {
        if (!params.enabledPrayers[key]) continue;
        let ts = params.prayerTimes.timestamps[key as keyof PrayerTimesData['timestamps']];
        if (!ts) continue;
        if (ts <= now) ts += 24 * 60 * 60 * 1000;
        notifications.push({
          id: nextId++,
          title: `حان وقت ${title}`,
          body: 'حيّ على الصلاة · تطبيق القارئ فريد حسين',
          schedule: { at: new Date(ts), repeats: true, every: 'day' },
        });
      }

      if (params.azkarMorning) {
        const morning = new Date();
        morning.setHours(6, 30, 0, 0);
        if (morning.getTime() <= now) morning.setDate(morning.getDate() + 1);
        notifications.push({
          id: 201,
          title: 'أذكار الصباح',
          body: 'أصبحنا وأصبح الملك لله — حصّن يومك بالأذكار',
          schedule: { at: morning, repeats: true, every: 'day' },
        });
      }

      if (params.azkarEvening) {
        const evening = new Date();
        evening.setHours(17, 15, 0, 0);
        if (evening.getTime() <= now) evening.setDate(evening.getDate() + 1);
        notifications.push({
          id: 202,
          title: 'أذكار المساء',
          body: 'أمسينا وأمسى الملك لله — طمئن قلبك بذكر الله',
          schedule: { at: evening, repeats: true, every: 'day' },
        });
      }

      if (notifications.length > 0) {
        await LocalNotifications.schedule({ notifications });
      }

      return {
        granted: true,
        scheduledCount: notifications.length,
        mode: 'native-local',
        message: `تمت جدولة ${notifications.length} تنبيهات محلية يومية بنجاح.`,
      };
    } catch {
      return {
        granted: false,
        scheduledCount: 0,
        mode: 'unavailable',
        message: 'تعذّر الوصول إلى خدمة التنبيهات المحلية على الجهاز.',
      };
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window) {
    const res = await Notification.requestPermission();
    if (res !== 'granted') {
      return {
        granted: false,
        scheduledCount: 0,
        mode: 'web-notification',
        message: 'تم رفض إذن إشعارات المتصفح. يمكنك تعديله من إعدادات الموقع في المتصفح.',
      };
    }
    return {
      granted: true,
      scheduledCount: Object.values(params.enabledPrayers).filter(Boolean).length,
      mode: 'web-notification',
      message:
        'تم تفعيل تنبيهات المتصفح أثناء بقاء التطبيق مفتوحًا. للتنبيهات الدائمة والهاتف مقفل يُنصح بتثبيت نسخة أندرويد/آيفون.',
    };
  }

  return {
    granted: false,
    scheduledCount: 0,
    mode: 'unavailable',
    message: 'هذا المتصفح لا يدعم واجهة الإشعارات.',
  };
}

export function isWifiConnectionAvailable(): boolean {
  if (typeof navigator === 'undefined') return true;
  const conn = (navigator as unknown as { connection?: { type?: string } }).connection;
  if (!conn || !conn.type) return true;
  return conn.type === 'wifi' || conn.type === 'ethernet';
}

export function registerNativeBackListener(onBack: () => boolean): () => void {
  if (!Capacitor.isNativePlatform()) {
    const onPop = () => {
      onBack();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }

  let handlePromise = CapApp.addListener('backButton', ({ canGoBack }) => {
    const handled = onBack();
    if (!handled && !canGoBack) {
      CapApp.exitApp();
    }
  });

  return () => {
    handlePromise.then((h) => h.remove()).catch(() => {});
  };
}

export function updateMediaSession(params: {
  title: string;
  artist: string;
  album: string;
  artworkUrl: string;
  isPlaying: boolean;
  durationSec: number;
  currentSec: number;
  playbackRate: number;
  onPlay: () => void;
  onPause: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  onSeekTo?: (sec: number) => void;
}): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: params.title,
      artist: params.artist,
      album: params.album,
      artwork: [
        { src: params.artworkUrl, sizes: '512x512', type: 'image/png' },
      ],
    });
    navigator.mediaSession.playbackState = params.isPlaying ? 'playing' : 'paused';
    navigator.mediaSession.setActionHandler('play', params.onPlay);
    navigator.mediaSession.setActionHandler('pause', params.onPause);
    navigator.mediaSession.setActionHandler('previoustrack', params.onPrev ?? null);
    navigator.mediaSession.setActionHandler('nexttrack', params.onNext ?? null);
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (details.seekTime !== undefined) params.onSeekTo?.(details.seekTime);
    });
    if (
      typeof navigator.mediaSession.setPositionState === 'function' &&
      Number.isFinite(params.durationSec) &&
      params.durationSec > 0
    ) {
      navigator.mediaSession.setPositionState({
        duration: params.durationSec,
        playbackRate: params.playbackRate || 1,
        position: Math.min(params.durationSec, Math.max(0, params.currentSec || 0)),
      });
    }
  } catch {
    // Ignore media session errors on restricted browsers
  }
}
