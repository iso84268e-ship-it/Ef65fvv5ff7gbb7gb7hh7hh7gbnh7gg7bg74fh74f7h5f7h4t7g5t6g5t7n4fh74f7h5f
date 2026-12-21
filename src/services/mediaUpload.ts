export type MediaUploadCategory = 'recitations' | 'adhan' | 'reels' | 'images';

export interface MediaUploadResult {
  url: string;
  path: string;
  filename: string;
  size: number;
  contentType: string;
  sha256: string;
}

export interface RecitationVersionManifest {
  version: number;
  count: number;
  files: Array<{
    name: string;
    url: string;
    size: number;
    updatedAt: number;
  }>;
}

async function getBearerToken(): Promise<string> {
  try {
    const { auth } = await import('./firebase');
    const user = auth?.currentUser;
    if (!user) return '';
    return await user.getIdToken();
  } catch {
    return '';
  }
}

export function formatMediaUploadError(
  err: unknown,
  context: 'audio' | 'image' | 'video' | 'adhan' = 'audio'
): string {
  const message =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? err.message
        : String((err as { error?: string; message?: string })?.error || (err as { message?: string })?.message || '');

  const normalized = message.trim();
  if (normalized && /[\u0600-\u06FF]/.test(normalized)) {
    return normalized;
  }

  if (/401|unauth|token/i.test(normalized)) {
    return 'يجب تسجيل الدخول بحساب المالك أو القارئ لرفع الملفات.';
  }
  if (/403|forbidden|permission/i.test(normalized)) {
    return 'الرفع والتعديل والحذف متاح فقط من لوحة الإدارة (المالك أو القارئ).';
  }
  if (/413|too large|size/i.test(normalized)) {
    return 'حجم الملف كبير جدًا (الحد الأقصى 100 ميجابايت).';
  }
  if (/network|failed to fetch|offline/i.test(normalized)) {
    return 'تعذّر الاتصال بالخادم أثناء رفع الملف. تحقق من الإنترنت وحاول مرة أخرى.';
  }

  const label =
    context === 'image'
      ? 'الصورة'
      : context === 'video'
        ? 'المقطع المرئي'
        : context === 'adhan'
          ? 'صوت الأذان'
          : 'التلاوة الصوتية';
  return normalized
    ? `تعذّر رفع ${label}: ${normalized}`
    : `تعذّر رفع ${label}. يمكنك المحاولة مجددًا أو استخدام رابط HTTPS مباشر.`;
}

function inferMimeType(file: File | Blob, filename: string, category: MediaUploadCategory): string {
  if (file.type && file.type !== 'application/octet-stream') return file.type;
  const ext = filename.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] || '';
  const map: Record<string, string> = {
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.ogg': 'audio/ogg',
    '.opus': 'audio/ogg',
    '.wav': 'audio/wav',
    '.webm': category === 'reels' ? 'video/webm' : 'audio/webm',
    '.mp4': 'video/mp4',
    '.m4v': 'video/mp4',
    '.mov': 'video/quicktime',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
  };
  if (map[ext]) return map[ext];
  if (category === 'images') return 'image/webp';
  if (category === 'reels') return 'video/mp4';
  return 'audio/mpeg';
}

function sanitizeStorageFileName(rawName: string, category: MediaUploadCategory): string {
  const base = rawName.trim().split(/[/\\]/).pop() || '';
  const extMatch = base.match(/(\.[a-z0-9]+)$/i);
  const fallbackExt = category === 'images' ? '.webp' : category === 'reels' ? '.mp4' : '.mp3';
  const ext = (extMatch?.[1] || fallbackExt).toLowerCase();
  const stem = base
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || category;
  return `${Date.now()}-${stem}${ext}`;
}

function isStaticOrNativeOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  const proto = window.location.protocol;
  if (proto === 'file:' || proto === 'tauri:' || proto === 'capacitor:') return true;
  const host = window.location.hostname.toLowerCase();
  if (host.endsWith('.github.io') || host === 'tauri.localhost') return true;
  return false;
}

function getConfiguredApiBase(): string {
  try {
    const raw = (import.meta.env.VITE_MEDIA_API_BASE as string | undefined) || '';
    return raw.trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

async function uploadViaServerEndpoint(
  baseUrl: string,
  file: File | Blob,
  category: MediaUploadCategory,
  rawName: string,
  token: string,
  opts?: {
    onProgress?: (percent: number) => void;
    absoluteHttps?: boolean;
  }
): Promise<MediaUploadResult> {
  const endpoint = `${baseUrl}/api/media/upload?category=${encodeURIComponent(category)}&filename=${encodeURIComponent(rawName)}`;

  return new Promise<MediaUploadResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', inferMimeType(file, rawName, category));

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        opts?.onProgress?.(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onerror = () => {
      const err = new Error('BACKEND_UNAVAILABLE') as Error & { code?: string };
      err.code = 'BACKEND_UNAVAILABLE';
      reject(err);
    };

    xhr.onabort = () => {
      reject(new Error('تم إلغاء رفع الملف.'));
    };

    xhr.onload = () => {
      const rawText = xhr.responseText || '';
      let json: { error?: string } & Partial<MediaUploadResult> = {};
      let parsedOk = false;
      try {
        json = JSON.parse(rawText || '{}');
        parsedOk = true;
      } catch {
        parsedOk = false;
      }

      if (xhr.status >= 200 && xhr.status < 300 && json.url && json.path) {
        opts?.onProgress?.(100);
        const wantAbsolute = opts?.absoluteHttps !== false;
        const resolvedUrl =
          wantAbsolute && typeof window !== 'undefined' && json.url.startsWith('/')
            ? `${baseUrl || window.location.origin}${json.url}`
            : json.url;
        resolve({
          url: resolvedUrl,
          path: json.path,
          filename: json.filename || rawName,
          size: Number(json.size || file.size || 0),
          contentType: json.contentType || inferMimeType(file, rawName, category),
          sha256: json.sha256 || '',
        });
        return;
      }

      const isMissingBackend =
        xhr.status === 404 ||
        xhr.status === 405 ||
        (xhr.status >= 200 && xhr.status < 300 && (!parsedOk || /<!doctype|<html/i.test(rawText)));

      if (isMissingBackend) {
        const err = new Error('BACKEND_UNAVAILABLE') as Error & { code?: string };
        err.code = 'BACKEND_UNAVAILABLE';
        reject(err);
        return;
      }

      reject(new Error(json.error || `فشل الرفع (${xhr.status})`));
    };

    xhr.send(file);
  });
}

async function uploadViaFirebaseStorage(
  file: File | Blob,
  category: MediaUploadCategory,
  rawName: string,
  opts?: { onProgress?: (percent: number) => void }
): Promise<MediaUploadResult> {
  const [{ app }, storageMod] = await Promise.all([
    import('./firebase'),
    import('firebase/storage'),
  ]);
  const storage = storageMod.getStorage(app);
  const folder = category === 'images' ? 'reciter' : category;
  const safeName = sanitizeStorageFileName(rawName, category);
  const storagePath = `${folder}/${safeName}`;
  const contentType = inferMimeType(file, rawName, category);
  const storageRef = storageMod.ref(storage, storagePath);

  return new Promise<MediaUploadResult>((resolve, reject) => {
    const task = storageMod.uploadBytesResumable(storageRef, file, { contentType });
    task.on(
      'state_changed',
      (snap) => {
        if (snap.totalBytes > 0) {
          opts?.onProgress?.(Math.min(99, Math.round((snap.bytesTransferred / snap.totalBytes) * 100)));
        }
      },
      (err) => {
        const code = String((err as { code?: string })?.code || '');
        if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') {
          reject(
            new Error(
              'التخزين السحابي رفض الصلاحية. تأكد من تفعيل Firebase Storage ونشر ملف storage.rules مع معرّف قاعدة البيانات الصحيح.'
            )
          );
          return;
        }
        if (code === 'storage/bucket-not-found' || code === 'storage/project-not-found') {
          reject(
            new Error(
              'Firebase Storage غير مفعّل بعد في مشروعك. فعّله من Firebase Console (قسم Storage) أو ارفع التلاوة عبر رابط صوتي مباشر (HTTPS).'
            )
          );
          return;
        }
        reject(
          new Error(
            'تعذّر رفع الملف إلى التخزين السحابي. تأكد من تفعيل Firebase Storage في مشروعك أو استخدم رابط صوتي مباشر (HTTPS).'
          )
        );
      },
      async () => {
        try {
          const url = await storageMod.getDownloadURL(task.snapshot.ref);
          opts?.onProgress?.(100);
          resolve({
            url,
            path: storagePath,
            filename: safeName,
            size: Number(file.size || 0),
            contentType,
            sha256: '',
          });
        } catch {
          reject(new Error('تم رفع الملف لكن تعذّر إنشاء رابط التحميل المباشر.'));
        }
      }
    );
  });
}

/**
 * Uploads a file via the app server (/api/media/upload) when available,
 * and automatically falls back to Firebase Storage on Android APK, Desktop apps,
 * or static hosts (such as GitHub Pages) where /api/media/upload is not present.
 */
export async function uploadMediaFile(
  file: File | Blob,
  category: MediaUploadCategory,
  opts?: {
    filename?: string;
    onProgress?: (percent: number) => void;
    absoluteHttps?: boolean;
  }
): Promise<MediaUploadResult> {
  const token = await getBearerToken();
  if (!token) {
    throw new Error('يجب تسجيل الدخول بحساب المالك أو القارئ لرفع الملفات.');
  }

  const rawName =
    opts?.filename ||
    (file instanceof File && file.name
      ? file.name
      : `${category}-${Date.now()}.${category === 'images' ? 'webp' : category === 'reels' ? 'mp4' : 'mp3'}`);

  const configuredBase = getConfiguredApiBase();
  const shouldTryServerFirst = Boolean(configuredBase) || !isStaticOrNativeOrigin();

  if (shouldTryServerFirst) {
    try {
      return await uploadViaServerEndpoint(configuredBase, file, category, rawName, token, opts);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== 'BACKEND_UNAVAILABLE') {
        throw err;
      }
      // Fall through cleanly to Firebase Storage when backend route isn't hosted here
    }
  }

  return uploadViaFirebaseStorage(file, category, rawName, opts);
}

/**
 * Deletes a previously uploaded direct server file (uploads/<category>/<filename>)
 * or a Firebase Storage object (recitations|adhan|reels|reciter/<filename>).
 * Safely ignores external URLs and bundled files.
 */
export async function deleteMediaFile(storagePath?: string | null): Promise<boolean> {
  if (!storagePath) return false;
  const clean = storagePath.replace(/^\/+/, '');
  const match = clean.match(/^uploads\/(recitations|adhan|reels|images)\/([^/?#]+)$/);
  if (match) {
    const token = await getBearerToken();
    if (!token) return false;
    const base = getConfiguredApiBase();
    try {
      const res = await fetch(
        `${base}/api/media/${encodeURIComponent(match[1])}/${encodeURIComponent(decodeURIComponent(match[2]))}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      return res.ok;
    } catch {
      return false;
    }
  }

  if (/^(recitations|adhan|reels|reciter)\/.+/.test(clean)) {
    try {
      const [{ app }, storageMod] = await Promise.all([
        import('./firebase'),
        import('firebase/storage'),
      ]);
      const storage = storageMod.getStorage(app);
      await storageMod.deleteObject(storageMod.ref(storage, clean));
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * Zero-Firestore-cost manifest check polled every 5 seconds while online
 * to detect newly uploaded local recitations immediately.
 */
let consecutiveManifestMisses = 0;
let versionPollingDisabled = false;

export async function fetchRecitationsVersionManifest(): Promise<RecitationVersionManifest | null> {
  if (versionPollingDisabled) return null;
  try {
    const res = await fetch('/api/recitations/version', { cache: 'no-store' });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || !ct.includes('application/json')) {
      consecutiveManifestMisses += 1;
      if (consecutiveManifestMisses >= 3) {
        versionPollingDisabled = true;
      }
      return null;
    }
    consecutiveManifestMisses = 0;
    const data = (await res.json()) as Partial<RecitationVersionManifest>;
    return {
      version: Number(data.version || 0),
      count: Number(data.count || 0),
      files: Array.isArray(data.files) ? data.files : [],
    };
  } catch {
    consecutiveManifestMisses += 1;
    if (consecutiveManifestMisses >= 3) {
      versionPollingDisabled = true;
    }
    return null;
  }
}
