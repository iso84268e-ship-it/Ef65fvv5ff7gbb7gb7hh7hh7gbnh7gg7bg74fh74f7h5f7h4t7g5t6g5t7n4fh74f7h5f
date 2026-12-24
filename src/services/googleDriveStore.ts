import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup } from 'firebase/auth';
import { auth } from './firebase';

export const GOOGLE_DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;
export const GOOGLE_DRIVE_STORAGE_PREFIX = 'gdrive:';
export const GOOGLE_DRIVE_FOLDER_NAME = 'FareedHusseinRecitations';
export const MAX_DRIVE_AUDIO_BYTES = 250 * 1024 * 1024; // 250 MB safety cap

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

export interface GoogleDriveConnectionState {
  connected: boolean;
  email: string | null;
}

export interface GoogleDriveUploadProgress {
  percent: number;
  uploadedBytes: number;
  totalBytes: number;
}

export interface GoogleDriveUploadResult {
  fileId: string;
  fileName: string;
  audioUrl: string;
  storagePath: string;
  totalBytes: number;
  mimeType: string;
}

export interface GoogleDriveFileItem {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  modifiedTime: string;
  webViewLink?: string;
}

// Strictly in-memory token cache (never stored in localStorage or sessionStorage).
let cachedDriveAccessToken: string | null = null;
let cachedDriveEmail: string | null = null;
let cachedFolderId: string | null = null;
let authListenerAttached = false;
const stateListeners = new Set<(state: GoogleDriveConnectionState) => void>();

function emitConnectionState(): void {
  const snapshot = getGoogleDriveConnectionState();
  for (const listener of stateListeners) {
    listener(snapshot);
  }
}

function clearInMemoryDriveSession(): void {
  cachedDriveAccessToken = null;
  cachedDriveEmail = null;
  cachedFolderId = null;
  emitConnectionState();
}

export function initGoogleDriveAuthObserver(): void {
  if (authListenerAttached || typeof window === 'undefined') return;
  authListenerAttached = true;
  onAuthStateChanged(auth, (user) => {
    if (!user) {
      clearInMemoryDriveSession();
    }
  });
}

export function subscribeGoogleDriveConnection(
  listener: (state: GoogleDriveConnectionState) => void
): () => void {
  initGoogleDriveAuthObserver();
  stateListeners.add(listener);
  listener(getGoogleDriveConnectionState());
  return () => {
    stateListeners.delete(listener);
  };
}

export function getGoogleDriveConnectionState(): GoogleDriveConnectionState {
  return {
    connected: Boolean(cachedDriveAccessToken),
    email: cachedDriveEmail,
  };
}

export function getGoogleDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function isGoogleDriveStoragePath(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  return raw.trim().startsWith(GOOGLE_DRIVE_STORAGE_PREFIX);
}

export function isGoogleDriveUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return /^https:\/\/(?:drive\.google\.com|drive\.usercontent\.google\.com)\//i.test(trimmed);
}

export function isGoogleDriveAudio(urlOrPath?: string | null): boolean {
  return Boolean(extractGoogleDriveFileId(urlOrPath));
}

export function makeGoogleDriveStoragePath(fileId: string): string {
  return `${GOOGLE_DRIVE_STORAGE_PREFIX}${fileId.trim()}`;
}

export function buildGoogleDriveStreamUrl(fileId: string): string {
  const clean = encodeURIComponent(fileId.trim());
  return `https://drive.usercontent.google.com/download?id=${clean}&export=download&confirm=t`;
}

export function extractGoogleDriveFileId(urlOrPath?: string | null): string | null {
  if (!urlOrPath || typeof urlOrPath !== 'string') return null;
  const trimmed = urlOrPath.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith(GOOGLE_DRIVE_STORAGE_PREFIX)) {
    const id = trimmed.slice(GOOGLE_DRIVE_STORAGE_PREFIX.length).split(/[/?#]/)[0].trim();
    return /^[a-zA-Z0-9_-]{10,120}$/.test(id) ? id : null;
  }

  if (isGoogleDriveUrl(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const idParam = parsed.searchParams.get('id');
      if (idParam && /^[a-zA-Z0-9_-]{10,120}$/.test(idParam)) {
        return idParam;
      }
      const pathMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,120})/);
      if (pathMatch?.[1]) {
        return pathMatch[1];
      }
    } catch {
      return null;
    }
  }

  return null;
}

export function sanitizeDriveAudioFilename(surahNumber: number, rawName: string): string {
  const padded = String(Math.max(1, Math.min(114, Math.floor(surahNumber)))).padStart(3, '0');
  const base = rawName.trim().split(/[/\\]/).pop() || 'recitation.mp3';
  const extMatch = base.match(/\.(mp3|m4a|aac|ogg|opus|wav|webm)$/i);
  const ext = (extMatch?.[1] || 'mp3').toLowerCase();
  const stamp = Date.now();
  return `surah-${padded}-${stamp}.${ext}`;
}

function inferDriveMimeType(file: File | Blob, filename = ''): string {
  if (file.type && file.type.startsWith('audio/')) return file.type;
  const name = (filename || (file instanceof File ? file.name : '')).toLowerCase();
  if (name.endsWith('.m4a') || name.endsWith('.mp4')) return 'audio/mp4';
  if (name.endsWith('.aac')) return 'audio/aac';
  if (name.endsWith('.ogg') || name.endsWith('.opus')) return 'audio/ogg';
  if (name.endsWith('.wav')) return 'audio/wav';
  if (name.endsWith('.webm')) return 'audio/webm';
  return 'audio/mpeg';
}

function createAuthExpiredError(): Error {
  const err = new Error(
    'انتهت صلاحية جلسة Google Drive. يرجى الضغط على «إعادة ربط Google Drive» ثم المحاولة مجددًا.'
  ) as Error & { status?: number };
  err.status = 401;
  return err;
}

function requireAccessToken(): string {
  if (!cachedDriveAccessToken) {
    const err = new Error(
      'لم يتم ربط Google Drive في هذه الجلسة بعد. اضغط على «ربط Google Drive» أولًا.'
    ) as Error & { status?: number };
    err.status = 401;
    throw err;
  }
  return cachedDriveAccessToken;
}

async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = requireAccessToken();
  const headers = new Headers(init.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    clearInMemoryDriveSession();
    throw createAuthExpiredError();
  }
  return res;
}

/**
 * Connects the user's Google Drive using Firebase Auth popup on the existing app instance.
 * Stores the access token strictly in memory (never localStorage/sessionStorage).
 */
export async function connectGoogleDrive(): Promise<GoogleDriveConnectionState> {
  initGoogleDriveAuthObserver();

  const driveProvider = new GoogleAuthProvider();
  for (const scope of GOOGLE_DRIVE_SCOPES) {
    driveProvider.addScope(scope);
  }
  const params: Record<string, string> = {
    prompt: 'consent',
  };
  if (auth.currentUser?.email) {
    params.login_hint = auth.currentUser.email;
  }
  driveProvider.setCustomParameters(params);

  try {
    const result = await signInWithPopup(auth, driveProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('لم يتم الحصول على إذن الوصول إلى Google Drive. تأكد من الموافقة على الصلاحية المطلوبة.');
    }
    cachedDriveAccessToken = credential.accessToken;
    cachedDriveEmail = result.user.email || auth.currentUser?.email || null;
    cachedFolderId = null;
    emitConnectionState();
    return getGoogleDriveConnectionState();
  } catch (err) {
    const code = String((err as { code?: string })?.code || '');
    if (code === 'auth/popup-blocked') {
      throw new Error('المتصفح منع نافذة Google. اسمح بالنوافذ المنبثقة لهذا الموقع ثم أعد المحاولة.');
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('تم إلغاء ربط Google Drive قبل إتمام الموافقة.');
    }
    if (code === 'auth/operation-not-supported-in-this-environment') {
      throw new Error('ربط Google Drive عبر النافذة غير مدعوم في هذا المتصفح الداخلي؛ افتح الاستوديو من المتصفح الرئيسي أو استخدم الرفع المباشر المجاني.');
    }
    throw err;
  }
}

export function disconnectGoogleDrive(): void {
  clearInMemoryDriveSession();
}

async function ensureRecitationsFolder(): Promise<string> {
  if (cachedFolderId) return cachedFolderId;

  const query = encodeURIComponent(
    `name = '${GOOGLE_DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await driveFetch(
    `${DRIVE_API_BASE}/files?q=${query}&pageSize=1&fields=files(id,name)`
  );
  if (searchRes.ok) {
    const data = (await searchRes.json()) as { files?: Array<{ id?: string }> };
    const existingId = data.files?.[0]?.id;
    if (existingId) {
      cachedFolderId = existingId;
      return existingId;
    }
  }

  const createRes = await driveFetch(`${DRIVE_API_BASE}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: GOOGLE_DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error(`تعذّر إنشاء مجلد التلاوات على Google Drive (${createRes.status}).`);
  }
  const created = (await createRes.json()) as { id?: string };
  if (!created.id) {
    throw new Error('تعذّر قراءة معرّف مجلد التلاوات في Google Drive.');
  }
  cachedFolderId = created.id;
  return created.id;
}

async function makeDriveFilePublicReadable(fileId: string): Promise<void> {
  const res = await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/permissions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      role: 'reader',
      type: 'anyone',
    }),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(
      `تم رفع الملف لكن تعذّر تفعيل رابط الاستماع العام للمستخدمين (${res.status}). ${txt ? 'تحقق من مشاركة الملف في Google Drive.' : ''}`
    );
  }
}

/**
 * Lists real audio files stored inside the app's Google Drive folder (drive.file scope).
 */
export async function listGoogleDriveRecitationFiles(): Promise<GoogleDriveFileItem[]> {
  const folderId = await ensureRecitationsFolder();
  const query = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files?q=${query}&orderBy=modifiedTime desc&pageSize=100&fields=files(id,name,size,mimeType,modifiedTime,webViewLink)`
  );
  if (!res.ok) {
    throw new Error(`تعذّر قراءة قائمة ملفات Google Drive (${res.status}).`);
  }
  const data = (await res.json()) as {
    files?: Array<{
      id?: string;
      name?: string;
      size?: string;
      mimeType?: string;
      modifiedTime?: string;
      webViewLink?: string;
    }>;
  };
  return (data.files || [])
    .filter((f) => Boolean(f.id))
    .map((f) => ({
      id: String(f.id),
      name: String(f.name || 'ملف صوتي'),
      size: Number(f.size || 0),
      mimeType: String(f.mimeType || 'audio/mpeg'),
      modifiedTime: String(f.modifiedTime || ''),
      ...(f.webViewLink ? { webViewLink: f.webViewLink } : {}),
    }));
}

/**
 * Fast resumable upload to the user's Google Drive with real-time byte-level % progress.
 * Sets public read-only permission so all listeners can stream without signing in.
 */
export async function uploadRecitationAudioToDrive(params: {
  file: File | Blob;
  surahNumber: number;
  filename?: string;
  onProgress?: (progress: GoogleDriveUploadProgress) => void;
  signal?: AbortSignal;
}): Promise<GoogleDriveUploadResult> {
  const { file, surahNumber, onProgress, signal } = params;
  if (!file || file.size <= 0) {
    throw new Error('الملف الصوتي فارغ أو غير صالح.');
  }
  if (file.size > MAX_DRIVE_AUDIO_BYTES) {
    throw new Error(
      `حجم الملف يتجاوز الحد المسموح (${Math.round(MAX_DRIVE_AUDIO_BYTES / (1024 * 1024))} ميجابايت).`
    );
  }

  const rawName = params.filename || (file instanceof File ? file.name : 'recitation.mp3');
  const cleanName = sanitizeDriveAudioFilename(surahNumber, rawName);
  const mimeType = inferDriveMimeType(file, rawName);
  const folderId = await ensureRecitationsFolder();

  onProgress?.({ percent: 1, uploadedBytes: 0, totalBytes: file.size });

  // 1. Initiate Google Drive v3 resumable upload session
  const initRes = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=resumable&fields=id,name,size,mimeType`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': mimeType,
        'X-Upload-Content-Length': String(file.size),
      },
      body: JSON.stringify({
        name: cleanName,
        parents: [folderId],
        description: `تلاوة القارئ فريد حسين — سورة ${surahNumber}`,
      }),
    }
  );
  if (!initRes.ok) {
    throw new Error(`تعذّر بدء الرفع إلى Google Drive (${initRes.status}).`);
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('لم يُرجع Google Drive رابط جلسة الرفع. تأكد من صلاحية الاتصال.');
  }

  // 2. Upload file bytes via XMLHttpRequest to report smooth real-time % progress
  const uploadedMeta = await new Promise<{ id?: string; name?: string; size?: string }>(
    (resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', uploadUrl, true);
      xhr.setRequestHeader('Content-Type', mimeType);

      if (signal) {
        const onAbort = () => xhr.abort();
        if (signal.aborted) {
          reject(new Error('تم إلغاء رفع الملف.'));
          return;
        }
        signal.addEventListener('abort', onAbort, { once: true });
      }

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          const pct = Math.min(96, Math.max(1, Math.round((evt.loaded / evt.total) * 96)));
          onProgress?.({
            percent: pct,
            uploadedBytes: evt.loaded,
            totalBytes: evt.total,
          });
        }
      };

      xhr.onerror = () => {
        reject(new Error('تعذّر الاتصال بـ Google Drive أثناء رفع الملف. تحقق من الإنترنت ثم حاول مجددًا.'));
      };
      xhr.onabort = () => {
        reject(new Error('تم إلغاء رفع الملف إلى Google Drive.'));
      };
      xhr.onload = () => {
        if (xhr.status === 401) {
          clearInMemoryDriveSession();
          reject(createAuthExpiredError());
          return;
        }
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            resolve(JSON.parse(xhr.responseText || '{}') as { id?: string; name?: string; size?: string });
          } catch {
            reject(new Error('تم الرفع لكن تعذّر قراءة رد Google Drive.'));
          }
          return;
        }
        if (xhr.status === 403 && /storageQuotaExceeded/i.test(xhr.responseText || '')) {
          reject(new Error('مساحة حسابك في Google Drive ممتلئة. وفّر مساحة ثم أعد المحاولة.'));
          return;
        }
        reject(new Error(`فشل رفع الملف إلى Google Drive (${xhr.status}).`));
      };

      xhr.send(file);
    }
  );

  const fileId = uploadedMeta.id?.trim();
  if (!fileId) {
    throw new Error('لم يُرجع Google Drive معرّف الملف بعد الرفع.');
  }

  // 3. Grant public read-only link permission so listeners stream directly without logging in
  try {
    await makeDriveFilePublicReadable(fileId);
  } catch (permErr) {
    // Clean up non-public partial upload only if permission call returned non-auth error? Keep safer error message
    throw permErr;
  }

  onProgress?.({ percent: 100, uploadedBytes: file.size, totalBytes: file.size });

  return {
    fileId,
    fileName: uploadedMeta.name || cleanName,
    audioUrl: buildGoogleDriveStreamUrl(fileId),
    storagePath: makeGoogleDriveStoragePath(fileId),
    totalBytes: file.size,
    mimeType,
  };
}

/**
 * Permanently deletes a file from the user's Google Drive.
 */
export async function deleteGoogleDriveFile(fileId: string): Promise<void> {
  const cleanId = extractGoogleDriveFileId(fileId) || fileId.trim();
  if (!/^[a-zA-Z0-9_-]{10,120}$/.test(cleanId)) {
    throw new Error('معرّف ملف Google Drive غير صالح.');
  }
  const res = await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(cleanId)}`, {
    method: 'DELETE',
  });
  if (res.status === 404) {
    // Already removed on Drive
    return;
  }
  if (!res.ok) {
    throw new Error(`تعذّر حذف الملف من Google Drive (${res.status}).`);
  }
}
