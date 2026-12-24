import { Capacitor, registerPlugin } from '@capacitor/core';

export const PUBLIC_RELEASES_BASE_URL =
  'https://github.com/iso84268e-ship-it/fareed-hussein-downloads/releases/latest/download';

export interface UpdateManifest {
  schemaVersion: number;
  appId: string;
  versionName: string;
  versionCode: number;
  minNativeVersionCode?: number;
  builtAt: string;
  signedForInPlaceUpdate?: boolean;
  updateStrategy?: {
    deltaUiOnly?: {
      artifact: string;
      estimatedBytes: number;
      sha256?: string;
    };
    fullNativeApk?: {
      artifact: string;
      sizeBytes?: number;
    };
  };
}

export interface AppVersionInfo {
  nativeVersionCode: number;
  nativeVersionName: string;
  otaVersionCode: number;
  otaVersionName: string;
  effectiveVersionCode: number;
  effectiveVersionName: string;
}

export interface DeltaProgressEvent {
  percent: number;
  stage: 'downloading' | 'verifying' | 'extracting' | 'audio' | 'done';
  label: string;
}

export interface UpdateEvaluation {
  status: 'up_to_date' | 'delta_available' | 'full_apk_required';
  latestVersionCode: number;
  latestVersionName: string;
  deltaBytes: number;
  deltaUrl: string;
  deltaSha256: string;
  fullApkUrl: string;
  fullApkBytes: number;
  message: string;
}

interface DeltaUpdatePluginInterface {
  getAppVersionInfo(): Promise<AppVersionInfo>;
  applyDeltaUpdate(options: {
    downloadUrl: string;
    sha256?: string;
    versionCode: number;
    versionName: string;
  }): Promise<{ ok: boolean; versionCode: number; versionName: string }>;
  clearDeltaUpdate(): Promise<{ cleared: boolean }>;
  addListener(
    eventName: 'deltaProgress',
    cb: (data: DeltaProgressEvent) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const DeltaUpdate = registerPlugin<DeltaUpdatePluginInterface>('DeltaUpdate');

export function isDeltaUpdaterSupported(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function formatMegabytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  return (bytes / (1024 * 1024)).toFixed(1);
}

export function evaluateAppUpdate(
  current: AppVersionInfo,
  manifest: UpdateManifest,
  baseUrl = PUBLIC_RELEASES_BASE_URL
): UpdateEvaluation {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const deltaArtifact = manifest.updateStrategy?.deltaUiOnly?.artifact || 'FareedHusseinQuran-delta-web.zip';
  const fullArtifact = manifest.updateStrategy?.fullNativeApk?.artifact || 'FareedHusseinQuran.apk';
  const deltaBytes = manifest.updateStrategy?.deltaUiOnly?.estimatedBytes || 0;
  const fullApkBytes = manifest.updateStrategy?.fullNativeApk?.sizeBytes || 0;
  const minNativeCode = manifest.minNativeVersionCode ?? 1001;

  const baseEval = {
    latestVersionCode: manifest.versionCode,
    latestVersionName: manifest.versionName,
    deltaBytes,
    deltaUrl: `${cleanBase}/${deltaArtifact}`,
    deltaSha256: manifest.updateStrategy?.deltaUiOnly?.sha256 || '',
    fullApkUrl: `${cleanBase}/${fullArtifact}`,
    fullApkBytes,
  };

  if (manifest.versionCode <= current.effectiveVersionCode) {
    return {
      ...baseEval,
      status: 'up_to_date',
      message: 'أنت تستخدم أحدث نسخة متاحة بالفعل.',
    };
  }

  if (current.nativeVersionCode > 0 && current.nativeVersionCode < minNativeCode) {
    return {
      ...baseEval,
      status: 'full_apk_required',
      message: 'يتطلب هذا الإصدار تنزيل التطبيق الكامل لمرة واحدة لتحديث المكونات الأساسية.',
    };
  }

  return {
    ...baseEval,
    status: 'delta_available',
    message: deltaBytes
      ? `يتوفر تحديث خفيف (${formatMegabytes(deltaBytes)} م.ب فقط) يستبدل الملفات مباشرة داخل التطبيق دون إعادة تنزيل الحزمة الكاملة.`
      : 'يتوفر تحديث خفيف يستبدل الملفات مباشرة داخل التطبيق دون إعادة تنزيل الحزمة الكاملة.',
  };
}

export async function getInstalledVersionInfo(): Promise<AppVersionInfo> {
  if (isDeltaUpdaterSupported()) {
    try {
      return await DeltaUpdate.getAppVersionInfo();
    } catch {
      // Fallback for older native builds lacking DeltaUpdatePlugin
    }
  }
  return {
    nativeVersionCode: 0,
    nativeVersionName: '1.0.1',
    otaVersionCode: 0,
    otaVersionName: '',
    effectiveVersionCode: 0,
    effectiveVersionName: '1.0.1',
  };
}

export async function checkForLightweightUpdate(): Promise<{
  ok: boolean;
  current: AppVersionInfo;
  evaluation?: UpdateEvaluation;
  error?: string;
}> {
  const current = await getInstalledVersionInfo();
  const candidates = [
    `${PUBLIC_RELEASES_BASE_URL}/update-manifest.json?t=${Date.now()}`,
  ];

  for (const url of candidates) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const manifest = (await res.json()) as UpdateManifest;
      if (!manifest || !Number.isFinite(manifest.versionCode)) continue;
      return {
        ok: true,
        current,
        evaluation: evaluateAppUpdate(current, manifest),
      };
    } catch {
      // Try next candidate
    }
  }

  return {
    ok: false,
    current,
    error: 'لا يمكن الوصول لملف التحديثات الآن — تأكد من الاتصال بالإنترنت أو نشر إصدار جديد.',
  };
}

export async function installLightweightDeltaUpdate(
  evaluation: UpdateEvaluation,
  onProgress?: (event: DeltaProgressEvent) => void
): Promise<{ ok: boolean; message: string }> {
  if (!isDeltaUpdaterSupported()) {
    return {
      ok: false,
      message: 'التحديث الخفيف المباشر مخصص لتطبيق أندرويد. على الويب يكفي تحديث الصفحة.',
    };
  }
  let sub: { remove: () => Promise<void> } | null = null;
  try {
    if (onProgress) {
      sub = await DeltaUpdate.addListener('deltaProgress', onProgress);
    }
    const res = await DeltaUpdate.applyDeltaUpdate({
      downloadUrl: evaluation.deltaUrl,
      sha256: evaluation.deltaSha256,
      versionCode: evaluation.latestVersionCode,
      versionName: evaluation.latestVersionName,
    });
    return {
      ok: Boolean(res?.ok),
      message: 'تم تثبيت التحديث الخفيف بنجاح واستبدال الملفات.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'تعذر تثبيت التحديث الخفيف.';
    return { ok: false, message: msg };
  } finally {
    if (sub) {
      await sub.remove().catch(() => {});
    }
  }
}
