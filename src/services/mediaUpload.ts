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

/**
 * Uploads a file directly to the app's own server (/api/media/upload)
 * with real XHR progress reporting. No Firebase Storage required.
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
    (file instanceof File && file.name ? file.name : `${category}-${Date.now()}.${category === 'images' ? 'webp' : category === 'reels' ? 'mp4' : 'mp3'}`);

  const endpoint = `/api/media/upload?category=${encodeURIComponent(category)}&filename=${encodeURIComponent(rawName)}`;

  const payload = await new Promise<MediaUploadResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        opts?.onProgress?.(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
      }
    };

    xhr.onerror = () => {
      reject(new Error('تعذّر الاتصال بالخادم أثناء رفع الملف. تحقق من الإنترنت وحاول مرة أخرى.'));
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
            ? `${window.location.origin}${json.url}`
            : json.url;
        resolve({
          url: resolvedUrl,
          path: json.path,
          filename: json.filename || rawName,
          size: Number(json.size || file.size || 0),
          contentType: json.contentType || file.type || 'application/octet-stream',
          sha256: json.sha256 || '',
        });
      } else if (xhr.status >= 200 && xhr.status < 300 && (!parsedOk || /<!doctype|<html/i.test(rawText))) {
        reject(
          new Error(
            'خادم رفع الملفات (/api/media/upload) غير متاح على هذه النسخة الثابتة. ارفع التلاوة من رابط التطبيق على الخادم الرئيسي أو عبر رابط صوتي مباشر (HTTPS).'
          )
        );
      } else {
        reject(new Error(json.error || `فشل الرفع (${xhr.status})`));
      }
    };

    xhr.send(file);
  });

  return payload;
}

/**
 * Deletes a previously uploaded direct server file (uploads/<category>/<filename>).
 * Safely ignores external URLs and bundled files.
 */
export async function deleteMediaFile(storagePath?: string | null): Promise<boolean> {
  if (!storagePath) return false;
  const clean = storagePath.replace(/^\/+/, '');
  const match = clean.match(/^uploads\/(recitations|adhan|reels|images)\/([^/?#]+)$/);
  if (!match) return false;

  const token = await getBearerToken();
  if (!token) return false;

  try {
    const res = await fetch(
      `/api/media/${encodeURIComponent(match[1])}/${encodeURIComponent(decodeURIComponent(match[2]))}`,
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
