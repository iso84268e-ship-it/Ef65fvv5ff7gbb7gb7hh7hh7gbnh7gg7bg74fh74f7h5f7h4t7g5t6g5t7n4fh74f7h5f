import { Coordinates, CalculationMethod, PrayerTimes, Madhab, Qibla } from 'adhan';
import { toArabicDigits } from '../utils/arabicNumbers';

export type PrayerNameKey = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
export type PrayerMadhabId = 'shafi' | 'hanafi';
export type HorizonPhase =
  | 'fajr_dawn'
  | 'morning_gold'
  | 'noon_parchment'
  | 'asr_amber'
  | 'maghrib_dusk'
  | 'isha_night';

export interface PrayerTimesData {
  fajr: string;
  sunrise: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
  nextPrayer: string;
  nextPrayerTime: string;
  timeRemaining: string;
  timestamps: Record<PrayerNameKey, number>;
  timeZone: string;
  horizonPhase: HorizonPhase;
  sunArcProgress: number; // 0 (fajr) -> 1 (isha)
}

export interface PrayerCity {
  name: string;
  country: string;
  latitude: number;
  longitude: number;
  method: string;
  timeZone: string;
}

export type PrayerOffsets = Record<PrayerNameKey, number>;

export const DEFAULT_PRAYER_OFFSETS: PrayerOffsets = {
  fajr: 0,
  sunrise: 0,
  dhuhr: 0,
  asr: 0,
  maghrib: 0,
  isha: 0,
};

export const ARAB_CITIES: PrayerCity[] = [
  { name: 'القاهرة', country: 'مصر', latitude: 30.0444, longitude: 31.2357, method: 'Egyptian', timeZone: 'Africa/Cairo' },
  { name: 'الإسكندرية', country: 'مصر', latitude: 31.2001, longitude: 29.9187, method: 'Egyptian', timeZone: 'Africa/Cairo' },
  { name: 'مكة المكرمة', country: 'السعودية', latitude: 21.3891, longitude: 39.8579, method: 'UmmAlQura', timeZone: 'Asia/Riyadh' },
  { name: 'المدينة المنورة', country: 'السعودية', latitude: 24.5247, longitude: 39.5692, method: 'UmmAlQura', timeZone: 'Asia/Riyadh' },
  { name: 'الرياض', country: 'السعودية', latitude: 24.7136, longitude: 46.6753, method: 'UmmAlQura', timeZone: 'Asia/Riyadh' },
  { name: 'جدة', country: 'السعودية', latitude: 21.5433, longitude: 39.1728, method: 'UmmAlQura', timeZone: 'Asia/Riyadh' },
  { name: 'دبي', country: 'الإمارات', latitude: 25.2048, longitude: 55.2708, method: 'Dubai', timeZone: 'Asia/Dubai' },
  { name: 'أبوظبي', country: 'الإمارات', latitude: 24.4539, longitude: 54.3773, method: 'Dubai', timeZone: 'Asia/Dubai' },
  { name: 'الكويت', country: 'الكويت', latitude: 29.3759, longitude: 47.9774, method: 'Kuwait', timeZone: 'Asia/Kuwait' },
  { name: 'الدوحة', country: 'قطر', latitude: 25.2854, longitude: 51.5310, method: 'Qatar', timeZone: 'Asia/Qatar' },
  { name: 'عمّان', country: 'الأردن', latitude: 31.9454, longitude: 35.9284, method: 'MuslimWorldLeague', timeZone: 'Asia/Amman' },
  { name: 'القدس', country: 'فلسطين', latitude: 31.7683, longitude: 35.2137, method: 'MuslimWorldLeague', timeZone: 'Asia/Jerusalem' },
  { name: 'دمشق', country: 'سوريا', latitude: 33.5138, longitude: 36.2765, method: 'MuslimWorldLeague', timeZone: 'Asia/Damascus' },
  { name: 'بغداد', country: 'العراق', latitude: 33.3152, longitude: 44.3661, method: 'MuslimWorldLeague', timeZone: 'Asia/Baghdad' },
  { name: 'بيروت', country: 'لبنان', latitude: 33.8938, longitude: 35.5018, method: 'MuslimWorldLeague', timeZone: 'Asia/Beirut' },
  { name: 'الخرطوم', country: 'السودان', latitude: 15.5007, longitude: 32.5599, method: 'Egyptian', timeZone: 'Africa/Khartoum' },
  { name: 'الرباط', country: 'المغرب', latitude: 34.0209, longitude: -6.8416, method: 'MuslimWorldLeague', timeZone: 'Africa/Casablanca' },
  { name: 'تونس', country: 'تونس', latitude: 36.8065, longitude: 10.1815, method: 'MuslimWorldLeague', timeZone: 'Africa/Tunis' },
  { name: 'الجزائر', country: 'الجزائر', latitude: 36.7538, longitude: 3.0588, method: 'MuslimWorldLeague', timeZone: 'Africa/Algiers' },
  { name: 'مسقط', country: 'عمان', latitude: 23.5859, longitude: 58.4059, method: 'UmmAlQura', timeZone: 'Asia/Muscat' },
  { name: 'المنامة', country: 'البحرين', latitude: 26.2285, longitude: 50.5860, method: 'Qatar', timeZone: 'Asia/Bahrain' },
  { name: 'لندن', country: 'بريطانيا', latitude: 51.5074, longitude: -0.1278, method: 'MuslimWorldLeague', timeZone: 'Europe/London' },
];

export const CALCULATION_METHOD_OPTIONS = [
  { value: 'Egyptian', label: 'الهيئة المصرية العامة للمساحة' },
  { value: 'UmmAlQura', label: 'تقويم أم القرى (مكة المكرمة)' },
  { value: 'MuslimWorldLeague', label: 'رابطة العالم الإسلامي' },
  { value: 'Dubai', label: 'دبي / الإمارات' },
  { value: 'Kuwait', label: 'وزارة الأوقاف الكويتية' },
  { value: 'Qatar', label: 'قطر' },
  { value: 'Karachi', label: 'جامعة العلوم الإسلامية بكراتشي' },
  { value: 'NorthAmerica', label: 'أمريكا الشمالية (ISNA)' },
];

function getCalculationParams(methodName: string, madhab: PrayerMadhabId) {
  let params;
  switch (methodName) {
    case 'UmmAlQura':
      params = CalculationMethod.UmmAlQura();
      break;
    case 'Dubai':
      params = CalculationMethod.Dubai();
      break;
    case 'Kuwait':
      params = CalculationMethod.Kuwait();
      break;
    case 'Qatar':
      params = CalculationMethod.Qatar();
      break;
    case 'MuslimWorldLeague':
      params = CalculationMethod.MuslimWorldLeague();
      break;
    case 'Karachi':
      params = CalculationMethod.Karachi();
      break;
    case 'NorthAmerica':
      params = CalculationMethod.NorthAmerica();
      break;
    case 'Egyptian':
    default:
      params = CalculationMethod.Egyptian();
      break;
  }
  params.madhab = madhab === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  return params;
}

export function formatTimeInTimeZone(
  date: Date,
  timeZone: string,
  digitsMode: 'arabic' | 'latin' = 'arabic'
): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    const parts = formatter.formatToParts(date);
    const hour = parts.find((p) => p.type === 'hour')?.value ?? '12';
    const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
    const dayPeriod = (parts.find((p) => p.type === 'dayPeriod')?.value ?? '').toUpperCase();
    const suffix = dayPeriod === 'AM' ? 'ص' : 'م';
    const base = `${hour}:${minute} ${suffix}`;
    if (digitsMode === 'latin') return base;
    return base.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  } catch {
    return '--:--';
  }
}

/**
 * Returns the YYYY-MM-DD wall-clock date components in the target city's timezone
 * so calculation matches the city's actual local calendar day rather than browser UTC offset.
 */
function getDateInTimeZone(now: Date, timeZone: string): Date {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const year = Number(parts.find((p) => p.type === 'year')?.value ?? now.getUTCFullYear());
    const month = Number(parts.find((p) => p.type === 'month')?.value ?? now.getUTCMonth() + 1);
    const day = Number(parts.find((p) => p.type === 'day')?.value ?? now.getUTCDate());
    return new Date(year, month - 1, day, 12, 0, 0);
  } catch {
    return now;
  }
}

function addMinuteOffset(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

export function getPrayerTimes(
  latitude: number,
  longitude: number,
  methodName: string = 'Egyptian',
  timeZone: string = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Cairo',
  madhab: PrayerMadhabId = 'shafi',
  offsets: PrayerOffsets = DEFAULT_PRAYER_OFFSETS,
  digitsMode: 'arabic' | 'latin' = 'arabic',
  nowDate: Date = new Date()
): PrayerTimesData {
  const coordinates = new Coordinates(latitude, longitude);
  const params = getCalculationParams(methodName, madhab);
  const cityDay = getDateInTimeZone(nowDate, timeZone);
  const prayerTimes = new PrayerTimes(coordinates, cityDay, params);

  const fajrDate = addMinuteOffset(prayerTimes.fajr, offsets.fajr || 0);
  const sunriseDate = addMinuteOffset(prayerTimes.sunrise, offsets.sunrise || 0);
  const dhuhrDate = addMinuteOffset(prayerTimes.dhuhr, offsets.dhuhr || 0);
  const asrDate = addMinuteOffset(prayerTimes.asr, offsets.asr || 0);
  const maghribDate = addMinuteOffset(prayerTimes.maghrib, offsets.maghrib || 0);
  const ishaDate = addMinuteOffset(prayerTimes.isha, offsets.isha || 0);

  const nowMs = nowDate.getTime();
  const list: Array<{ key: PrayerNameKey; label: string; date: Date }> = [
    { key: 'fajr', label: 'الفجر', date: fajrDate },
    { key: 'sunrise', label: 'الشروق', date: sunriseDate },
    { key: 'dhuhr', label: 'الظهر', date: dhuhrDate },
    { key: 'asr', label: 'العصر', date: asrDate },
    { key: 'maghrib', label: 'المغرب', date: maghribDate },
    { key: 'isha', label: 'العشاء', date: ishaDate },
  ];

  let nextItem: { label: string; date: Date } | null = null;
  for (const item of list) {
    if (item.date.getTime() > nowMs) {
      nextItem = { label: item.label, date: item.date };
      break;
    }
  }

  if (!nextItem) {
    const tomorrowCityDay = new Date(cityDay.getTime() + 24 * 60 * 60 * 1000);
    const tomorrowTimes = new PrayerTimes(coordinates, tomorrowCityDay, params);
    const nextFajr = addMinuteOffset(tomorrowTimes.fajr, offsets.fajr || 0);
    nextItem = { label: 'الفجر (غدًا)', date: nextFajr };
  }

  const diffMs = Math.max(0, nextItem.date.getTime() - nowMs);
  const hrs = Math.floor(diffMs / 3_600_000);
  const mins = Math.floor((diffMs % 3_600_000) / 60_000);
  const toDigits = (n: number) =>
    digitsMode === 'latin' ? String(n) : String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  const timeRemaining = hrs > 0 ? `${toDigits(hrs)} س و ${toDigits(mins)} د` : `${toDigits(mins)} دقيقة`;

  let horizonPhase: HorizonPhase = 'isha_night';
  if (nowMs >= fajrDate.getTime() && nowMs < sunriseDate.getTime()) {
    horizonPhase = 'fajr_dawn';
  } else if (nowMs >= sunriseDate.getTime() && nowMs < dhuhrDate.getTime()) {
    horizonPhase = 'morning_gold';
  } else if (nowMs >= dhuhrDate.getTime() && nowMs < asrDate.getTime()) {
    horizonPhase = 'noon_parchment';
  } else if (nowMs >= asrDate.getTime() && nowMs < maghribDate.getTime()) {
    horizonPhase = 'asr_amber';
  } else if (nowMs >= maghribDate.getTime() && nowMs < ishaDate.getTime()) {
    horizonPhase = 'maghrib_dusk';
  }

  const arcStart = fajrDate.getTime();
  const arcEnd = ishaDate.getTime();
  const sunArcProgress =
    arcEnd > arcStart ? Math.min(1, Math.max(0, (nowMs - arcStart) / (arcEnd - arcStart))) : 0;

  return {
    fajr: formatTimeInTimeZone(fajrDate, timeZone, digitsMode),
    sunrise: formatTimeInTimeZone(sunriseDate, timeZone, digitsMode),
    dhuhr: formatTimeInTimeZone(dhuhrDate, timeZone, digitsMode),
    asr: formatTimeInTimeZone(asrDate, timeZone, digitsMode),
    maghrib: formatTimeInTimeZone(maghribDate, timeZone, digitsMode),
    isha: formatTimeInTimeZone(ishaDate, timeZone, digitsMode),
    nextPrayer: nextItem.label,
    nextPrayerTime: formatTimeInTimeZone(nextItem.date, timeZone, digitsMode),
    timeRemaining,
    timestamps: {
      fajr: fajrDate.getTime(),
      sunrise: sunriseDate.getTime(),
      dhuhr: dhuhrDate.getTime(),
      asr: asrDate.getTime(),
      maghrib: maghribDate.getTime(),
      isha: ishaDate.getTime(),
    },
    timeZone,
    horizonPhase,
    sunArcProgress,
  };
}

export const PRAYER_PREFS_STORAGE_KEY = 'fareed_prayer_prefs_v2';

export interface StoredPrayerPrefs {
  cityName: string;
  customCity?: PrayerCity | null;
  useGPS: boolean;
  customCoords: { lat: number; lng: number; timeZone: string } | null;
  method: string;
  madhab: PrayerMadhabId;
  offsets: PrayerOffsets;
  enabledPrayers: Record<string, boolean>;
  prayerVoiceIds?: Partial<Record<PrayerNameKey, string>>;
}

export function getDefaultPrayerPrefs(): StoredPrayerPrefs {
  return {
    cityName: ARAB_CITIES[0].name,
    useGPS: false,
    customCoords: null,
    method: ARAB_CITIES[0].method,
    madhab: 'shafi',
    offsets: { ...DEFAULT_PRAYER_OFFSETS },
    enabledPrayers: {
      fajr: true,
      sunrise: false,
      dhuhr: true,
      asr: true,
      maghrib: true,
      isha: true,
    },
    prayerVoiceIds: {},
  };
}

export function loadStoredPrayerPrefs(): StoredPrayerPrefs {
  const defaults = getDefaultPrayerPrefs();
  if (typeof localStorage === 'undefined') return defaults;
  try {
    const raw = localStorage.getItem(PRAYER_PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<StoredPrayerPrefs>;
    return {
      ...defaults,
      ...parsed,
      offsets: { ...DEFAULT_PRAYER_OFFSETS, ...(parsed.offsets || {}) },
      enabledPrayers: { ...defaults.enabledPrayers, ...(parsed.enabledPrayers || {}) },
      prayerVoiceIds: { ...(parsed.prayerVoiceIds || {}) },
    };
  } catch {
    return defaults;
  }
}

export function getResolvedCityFromPrefs(prefs: StoredPrayerPrefs): PrayerCity {
  if (prefs.customCity && prefs.customCity.name === prefs.cityName) {
    return prefs.customCity;
  }
  return ARAB_CITIES.find((c) => c.name === prefs.cityName) || ARAB_CITIES[0];
}

export function getResolvedPrayerTimesFromPrefs(
  digitsMode: 'arabic' | 'latin' = 'arabic',
  nowDate: Date = new Date()
): { prefs: StoredPrayerPrefs; city: PrayerCity; prayerTimes: PrayerTimesData } {
  const prefs = loadStoredPrayerPrefs();
  const city = getResolvedCityFromPrefs(prefs);
  const lat = prefs.customCoords ? prefs.customCoords.lat : city.latitude;
  const lng = prefs.customCoords ? prefs.customCoords.lng : city.longitude;
  const timeZone = prefs.customCoords ? prefs.customCoords.timeZone : city.timeZone;
  return {
    prefs,
    city,
    prayerTimes: getPrayerTimes(
      lat,
      lng,
      prefs.method || city.method,
      timeZone,
      prefs.madhab,
      prefs.offsets,
      digitsMode,
      nowDate
    ),
  };
}

type WorldCityTuple = [string, string, number, number, string, string];
let worldCitiesCache: PrayerCity[] | null = null;

async function loadWorldCities(): Promise<PrayerCity[]> {
  if (worldCitiesCache) return worldCitiesCache;
  const mod = await import('../data/worldCities.json');
  const tuples = (mod.default ?? mod) as WorldCityTuple[];
  worldCitiesCache = tuples.map(([name, country, latitude, longitude, method, timeZone]) => ({
    name,
    country,
    latitude,
    longitude,
    method,
    timeZone,
  }));
  return worldCitiesCache;
}

export async function searchGlobalCities(
  query: string,
  limit = 25
): Promise<PrayerCity[]> {
  const q = query.trim().toLowerCase();
  const arabMatches = q
    ? ARAB_CITIES.filter(
        (c) => c.name.toLowerCase().includes(q) || c.country.toLowerCase().includes(q)
      )
    : ARAB_CITIES;

  if (!q || q.length < 2) {
    return arabMatches.slice(0, limit);
  }

  const world = await loadWorldCities();
  const seen = new Set(arabMatches.map((c) => `${c.name}|${c.country}`.toLowerCase()));
  const extra: PrayerCity[] = [];
  for (const c of world) {
    if (
      c.name.toLowerCase().includes(q) ||
      c.country.toLowerCase().includes(q) ||
      c.timeZone.toLowerCase().includes(q)
    ) {
      const key = `${c.name}|${c.country}`.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        extra.push(c);
        if (arabMatches.length + extra.length >= limit) break;
      }
    }
  }
  return [...arabMatches, ...extra].slice(0, limit);
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function findNearestCity(
  lat: number,
  lng: number,
  maxDistanceKm = 180
): Promise<PrayerCity | null> {
  let best: PrayerCity | null = null;
  let bestDist = Infinity;

  for (const c of ARAB_CITIES) {
    const d = haversineKm(lat, lng, c.latitude, c.longitude);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }

  if (best && bestDist <= 35) return best;

  try {
    const world = await loadWorldCities();
    for (const c of world) {
      const d = haversineKm(lat, lng, c.latitude, c.longitude);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
  } catch {
    // Offline fallback sticks with ARAB_CITIES match
  }

  return best && bestDist <= maxDistanceKm ? best : null;
}

export const KAABA_COORDS = {
  latitude: 21.422487,
  longitude: 39.826206,
} as const;

export function getDistanceToKaabaKm(latitude: number, longitude: number): number {
  const km = haversineKm(latitude, longitude, KAABA_COORDS.latitude, KAABA_COORDS.longitude);
  return Number(km.toFixed(km < 10 ? 2 : 0));
}

export function getQiblaBearing(latitude: number, longitude: number): {
  degrees: number;
  directionLabel: string;
  distanceKm: number;
} {
  const bearing = Qibla(new Coordinates(latitude, longitude));
  const normalized = ((bearing % 360) + 360) % 360;
  const directions = [
    'الشمال',
    'الشمال الشرقي',
    'الشرق',
    'الجنوب الشرقي',
    'الجنوب',
    'الجنوب الغربي',
    'الغرب',
    'الشمال الغربي',
  ];
  const idx = Math.round(normalized / 45) % 8;
  return {
    degrees: Number(normalized.toFixed(1)),
    directionLabel: directions[idx],
    distanceKm: getDistanceToKaabaKm(latitude, longitude),
  };
}

export interface HijriDateInfo {
  formatted: string;
  weekday: string;
  day: number;
  monthName: string;
  monthNumber: number;
  year: number;
  isFriday: boolean;
  isRamadan: boolean;
}

export function getHijriDateInfo(
  date: Date = new Date(),
  digitsMode: 'arabic' | 'latin' = 'arabic'
): HijriDateInfo {
  try {
    const arFmt = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const latFmt = new Intl.DateTimeFormat('en-US-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'numeric',
      year: 'numeric',
    });
    const arParts = arFmt.formatToParts(date);
    const latParts = latFmt.formatToParts(date);

    const weekday = arParts.find((p) => p.type === 'weekday')?.value || '';
    const monthName = arParts.find((p) => p.type === 'month')?.value || '';
    const day = Number(latParts.find((p) => p.type === 'day')?.value || 1);
    const monthNumber = Number(latParts.find((p) => p.type === 'month')?.value || 1);
    const year = Number((latParts.find((p) => p.type === 'year')?.value || '1447').replace(/\D/g, ''));

    return {
      formatted: toArabicDigits(arFmt.format(date), digitsMode),
      weekday,
      day,
      monthName,
      monthNumber,
      year,
      isFriday: date.getDay() === 5,
      isRamadan: monthNumber === 9 || monthName.includes('رمضان'),
    };
  } catch {
    return {
      formatted: '',
      weekday: '',
      day: 1,
      monthName: '',
      monthNumber: 1,
      year: 1447,
      isFriday: date.getDay() === 5,
      isRamadan: false,
    };
  }
}

export interface MonthlyPrayerDayRow {
  day: number;
  gregorianLabel: string;
  hijriLabel: string;
  isFriday: boolean;
  isRamadan: boolean;
  isToday: boolean;
  fajr: string;
  dhuhr: string;
  asr: string;
  maghrib: string;
  isha: string;
}

export function getMonthlyPrayerSchedule(
  year: number,
  monthZeroBased: number,
  latitude: number,
  longitude: number,
  methodName: string,
  timeZone: string,
  madhab: PrayerMadhabId,
  offsets: PrayerOffsets,
  digitsMode: 'arabic' | 'latin' = 'arabic'
): MonthlyPrayerDayRow[] {
  const daysInMonth = new Date(year, monthZeroBased + 1, 0).getDate();
  const now = new Date();
  const rows: MonthlyPrayerDayRow[] = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const target = new Date(year, monthZeroBased, d, 12, 0, 0);
    const pt = getPrayerTimes(
      latitude,
      longitude,
      methodName,
      timeZone,
      madhab,
      offsets,
      digitsMode,
      target
    );
    const hijri = getHijriDateInfo(target, digitsMode);
    const isToday =
      now.getFullYear() === year &&
      now.getMonth() === monthZeroBased &&
      now.getDate() === d;

    rows.push({
      day: d,
      gregorianLabel: toArabicDigits(`${d}/${monthZeroBased + 1}`, digitsMode),
      hijriLabel: `${toArabicDigits(hijri.day, digitsMode)} ${hijri.monthName}`,
      isFriday: hijri.isFriday,
      isRamadan: hijri.isRamadan,
      isToday,
      fajr: pt.fajr,
      dhuhr: pt.dhuhr,
      asr: pt.asr,
      maghrib: pt.maghrib,
      isha: pt.isha,
    });
  }
  return rows;
}
