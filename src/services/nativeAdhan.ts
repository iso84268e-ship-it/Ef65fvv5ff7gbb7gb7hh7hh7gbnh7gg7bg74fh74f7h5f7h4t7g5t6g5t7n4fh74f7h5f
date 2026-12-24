import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeAlarmPayload {
  id: number;
  atMs: number;
  title: string;
  body: string;
  resName: string;
  route: string;
  kind: 'adhan' | 'azkar';
  prayerKey?: string;
}

export interface NativeAlarmPermissions {
  canScheduleExactAlarms: boolean;
  ignoringBatteryOptimizations: boolean;
  hasLocationPermission?: boolean;
  isLocationEnabled?: boolean;
}

export interface NativeLocationResult {
  granted: boolean;
  lat?: number;
  lng?: number;
  accuracy?: number;
  provider?: string;
  code?: 'PERMISSION_DENIED' | 'LOCATION_DISABLED' | 'TIMEOUT' | 'UNAVAILABLE';
}

interface NativeAdhanPluginInterface {
  scheduleAlarms(options: { alarms: NativeAlarmPayload[] }): Promise<{ scheduled: number; exactAllowed: boolean }>;
  cancelAllAlarms(): Promise<void>;
  stopAdhan(): Promise<void>;
  playLocalAlarm(options: {
    resName: string;
    title: string;
    body: string;
    route: string;
    kind: 'adhan' | 'azkar';
    prayerKey?: string;
  }): Promise<{ ok: boolean }>;
  getCurrentLocation(): Promise<NativeLocationResult>;
  getPermissions(): Promise<NativeAlarmPermissions>;
  openExactAlarmSettings(): Promise<void>;
  openBatteryOptimizationSettings(): Promise<void>;
  openLocationSettings(): Promise<void>;
  setSystemBars(options: {
    statusBarColor: string;
    navBarColor: string;
    isDark: boolean;
  }): Promise<void>;
}

const NativeAdhan = registerPlugin<NativeAdhanPluginInterface>('NativeAdhan');

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function scheduleNativeAlarms(
  alarms: NativeAlarmPayload[]
): Promise<{ ok: boolean; scheduled: number; exactAllowed: boolean }> {
  if (!isAndroidNative()) {
    return { ok: false, scheduled: 0, exactAllowed: false };
  }
  try {
    const res = await NativeAdhan.scheduleAlarms({ alarms });
    return {
      ok: true,
      scheduled: res?.scheduled ?? alarms.length,
      exactAllowed: res?.exactAllowed ?? true,
    };
  } catch {
    return { ok: false, scheduled: 0, exactAllowed: false };
  }
}

export async function cancelNativeAlarms(): Promise<void> {
  if (!isAndroidNative()) return;
  try {
    await NativeAdhan.cancelAllAlarms();
  } catch {
    // ignore
  }
}

export async function stopNativeAdhan(): Promise<void> {
  if (!isAndroidNative()) return;
  try {
    await NativeAdhan.stopAdhan();
  } catch {
    // ignore
  }
}

export async function playNativeLocalAlarm(options: {
  resName: string;
  title: string;
  body: string;
  route: string;
  kind: 'adhan' | 'azkar';
  prayerKey?: string;
}): Promise<boolean> {
  if (!isAndroidNative()) return false;
  try {
    const res = await NativeAdhan.playLocalAlarm(options);
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function getNativeAlarmPermissions(): Promise<NativeAlarmPermissions | null> {
  if (!isAndroidNative()) return null;
  try {
    return await NativeAdhan.getPermissions();
  } catch {
    return null;
  }
}

export async function openExactAlarmSettings(): Promise<void> {
  if (!isAndroidNative()) return;
  try {
    await NativeAdhan.openExactAlarmSettings();
  } catch {
    // ignore
  }
}

export async function openBatteryOptimizationSettings(): Promise<void> {
  if (!isAndroidNative()) return;
  try {
    await NativeAdhan.openBatteryOptimizationSettings();
  } catch {
    // ignore
  }
}

export async function getNativeCurrentLocation(): Promise<NativeLocationResult | null> {
  if (!isAndroidNative()) return null;
  try {
    return await NativeAdhan.getCurrentLocation();
  } catch {
    return null;
  }
}

export async function openNativeLocationSettings(): Promise<void> {
  if (!isAndroidNative()) return;
  try {
    await NativeAdhan.openLocationSettings();
  } catch {
    // ignore
  }
}

export async function syncNativeSystemBarsColor(
  statusBarColor: string,
  navBarColor: string,
  isDark: boolean
): Promise<void> {
  if (!isAndroidNative()) return;
  try {
    await NativeAdhan.setSystemBars({ statusBarColor, navBarColor, isDark });
  } catch {
    // ignore on older native builds without plugin
  }
}
