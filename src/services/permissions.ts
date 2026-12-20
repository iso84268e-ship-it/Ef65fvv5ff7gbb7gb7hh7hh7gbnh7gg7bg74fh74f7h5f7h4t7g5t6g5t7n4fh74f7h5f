import {
  PRAYER_PREFS_STORAGE_KEY,
  findNearestCity,
  getResolvedCityFromPrefs,
  loadStoredPrayerPrefs,
} from './prayerTimes';
import {
  getNativeAlarmPermissions,
  getNativeCurrentLocation,
  isAndroidNative,
} from './nativeAdhan';

export type LocationPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export const PRAYER_PREFS_UPDATED_EVENT = 'fareed-prayer-prefs-updated';

export async function getLocationPermissionState(): Promise<LocationPermissionState> {
  if (isAndroidNative()) {
    const nativePerms = await getNativeAlarmPermissions();
    if (nativePerms && typeof nativePerms.hasLocationPermission === 'boolean') {
      return nativePerms.hasLocationPermission ? 'granted' : 'prompt';
    }
  }

  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return 'unsupported';
  }
  try {
    if (navigator.permissions?.query) {
      const status = await navigator.permissions.query({ name: 'geolocation' });
      if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
        return status.state;
      }
    }
  } catch {
    // Older Safari/WebView may not support permissions.query for geolocation
  }
  const prefs = loadStoredPrayerPrefs();
  return prefs.useGPS && prefs.customCoords ? 'granted' : 'prompt';
}

export interface LocationRequestResult {
  granted: boolean;
  lat?: number;
  lng?: number;
  cityName?: string;
  source?: 'native' | 'gps' | 'network_ip';
  approximate?: boolean;
  code?: 'PERMISSION_DENIED' | 'LOCATION_DISABLED' | 'TIMEOUT' | 'UNAVAILABLE';
  message: string;
}

function browserGetPosition(options: PositionOptions): Promise<{
  ok: true;
  lat: number;
  lng: number;
} | {
  ok: false;
  code: number;
}> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({ ok: false, code: 2 });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          ok: true,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      (err) => {
        resolve({ ok: false, code: err?.code ?? 2 });
      },
      options
    );
  });
}

async function fetchApproximateIpLocation(): Promise<{
  lat: number;
  lng: number;
  city?: string;
  timeZone?: string;
} | null> {
  if (typeof fetch === 'undefined') return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch('https://get.geojs.io/v1/ip/geo.json', {
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      latitude?: string | number;
      longitude?: string | number;
      city?: string;
      timezone?: string;
    };
    const lat = Number(data.latitude);
    const lng = Number(data.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return {
      lat,
      lng,
      city: typeof data.city === 'string' && data.city.trim() ? data.city.trim() : undefined,
      timeZone:
        typeof data.timezone === 'string' && data.timezone.trim()
          ? data.timezone.trim()
          : undefined,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

async function persistResolvedCoords(options: {
  lat: number;
  lng: number;
  source: 'native' | 'gps' | 'network_ip';
  approximate: boolean;
  fallbackCityName?: string;
  fallbackTimeZone?: string;
}): Promise<LocationRequestResult> {
  const lat = Number(options.lat.toFixed(4));
  const lng = Number(options.lng.toFixed(4));
  const currentPrefs = loadStoredPrayerPrefs();
  const fallbackCity = getResolvedCityFromPrefs(currentPrefs);
  const nearest = await findNearestCity(lat, lng, 180);

  const tz =
    options.fallbackTimeZone ||
    nearest?.timeZone ||
    Intl.DateTimeFormat().resolvedOptions().timeZone ||
    fallbackCity.timeZone;

  const resolvedName = nearest
    ? nearest.name
    : options.fallbackCityName || 'الموقع الحالي';

  const nextPrefs = {
    ...currentPrefs,
    useGPS: true,
    cityName: resolvedName,
    customCity: nearest || currentPrefs.customCity || null,
    method: nearest?.method || currentPrefs.method,
    customCoords: { lat, lng, timeZone: tz },
  };

  try {
    localStorage.setItem(PRAYER_PREFS_STORAGE_KEY, JSON.stringify(nextPrefs));
    window.dispatchEvent(new Event(PRAYER_PREFS_UPDATED_EVENT));
  } catch {
    // ignore storage errors
  }

  return {
    granted: true,
    lat,
    lng,
    cityName: resolvedName,
    source: options.source,
    approximate: options.approximate,
    message: options.approximate
      ? `تم تحديد موقعك التقريبي عبر الشبكة (${resolvedName}) وتحديث المواقيت والقبلة.`
      : `تم تحديد موقعك بدقة (${resolvedName}) وتحديث مواقيت الصلاة والقبلة بنجاح.`,
  };
}

/**
 * Multi-tier location resolver designed to succeed reliably across Android APK,
 * iOS, desktop browsers, and indoors even when hardware GPS satellites are weak:
 *  1) Native Android LocationManager bridge (FUSED/NETWORK/GPS + LastKnown)
 *  2) Browser/WebView low-accuracy Wi-Fi/cell geolocation
 *  3) Browser/WebView high-accuracy GPS retry
 *  4) HTTPS approximate network city lookup (ONLY when permission wasn't explicitly denied)
 */
export async function requestAndSaveCurrentLocation(): Promise<LocationRequestResult> {
  let deniedExplicitly = false;
  let locationSwitchOff = false;

  // Tier 1: Native Android bridge (avoids WebView origin/GMS quirks completely!)
  if (isAndroidNative()) {
    const nativeRes = await getNativeCurrentLocation();
    if (nativeRes) {
      if (
        nativeRes.granted &&
        typeof nativeRes.lat === 'number' &&
        typeof nativeRes.lng === 'number'
      ) {
        return persistResolvedCoords({
          lat: nativeRes.lat,
          lng: nativeRes.lng,
          source: 'native',
          approximate: false,
        });
      }
      if (nativeRes.code === 'PERMISSION_DENIED') {
        deniedExplicitly = true;
      } else if (nativeRes.code === 'LOCATION_DISABLED') {
        locationSwitchOff = true;
      }
    }
  }

  // Tier 2 & 3: Browser / WebView geolocation (if not already denied natively)
  if (!deniedExplicitly && typeof navigator !== 'undefined' && navigator.geolocation) {
    const coarse = await browserGetPosition({
      enableHighAccuracy: false,
      timeout: 10000,
      maximumAge: 600000,
    });
    if (coarse.ok) {
      return persistResolvedCoords({
        lat: coarse.lat,
        lng: coarse.lng,
        source: 'gps',
        approximate: false,
      });
    }
    if (coarse.code === 1) {
      deniedExplicitly = true;
    } else if (!locationSwitchOff) {
      const fine = await browserGetPosition({
        enableHighAccuracy: true,
        timeout: 14000,
        maximumAge: 120000,
      });
      if (fine.ok) {
        return persistResolvedCoords({
          lat: fine.lat,
          lng: fine.lng,
          source: 'gps',
          approximate: false,
        });
      }
      if (fine.code === 1) {
        deniedExplicitly = true;
      }
    }
  }

  // Never bypass an explicit user permission denial
  if (deniedExplicitly) {
    return {
      granted: false,
      code: 'PERMISSION_DENIED',
      message:
        'إذن الموقع مرفوض للتطبيق. فعّله من إعدادات الهاتف (التطبيقات ← القارئ فريد حسين ← الأذونات ← الموقع) أو اختر المدينة يدويًا.',
    };
  }

  // Tier 4: Approximate IP-based lookup when GPS hardware is off/indoors/unavailable
  const approx = await fetchApproximateIpLocation();
  if (approx) {
    return persistResolvedCoords({
      lat: approx.lat,
      lng: approx.lng,
      source: 'network_ip',
      approximate: true,
      fallbackCityName: approx.city,
      fallbackTimeZone: approx.timeZone,
    });
  }

  if (locationSwitchOff) {
    return {
      granted: false,
      code: 'LOCATION_DISABLED',
      message:
        'خدمة الموقع (GPS) مغلقة في الجهاز نفسها — افتح شريط الإشعارات وفعّل «الموقع»، أو اختر مدينتك يدويًا.',
    };
  }

  return {
    granted: false,
    code: 'UNAVAILABLE',
    message:
      'تعذر التقاط إشارة الموقع حاليًا. تأكد من تشغيل GPS والإنترنت أو اختر مدينتك يدويًا.',
  };
}
