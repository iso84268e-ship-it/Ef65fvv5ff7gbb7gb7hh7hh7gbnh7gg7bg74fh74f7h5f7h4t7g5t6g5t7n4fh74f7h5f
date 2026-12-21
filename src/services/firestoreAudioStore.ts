export const FIRESTORE_AUDIO_PREFIX = 'firestore-audio://';
export const CHUNK_SIZE_BYTES = 520 * 1024; // 520 KB raw -> ~693 KB Base64 (< 1 MiB Firestore doc cap)
export const MAX_AUDIO_BYTES = 45 * 1024 * 1024; // 45 MB safety cap (~89 chunks)
export const MAX_AUDIO_CHUNKS = 500;
export const UPLOAD_CONCURRENCY = 4;
export const DOWNLOAD_CONCURRENCY = 6;

const IDB_NAME = 'sakina_firestore_audio_v1';
const IDB_STORE = 'audioBlobs';
const IDB_VERSION = 1;

export interface FirestoreAudioUploadProgress {
  percent: number;
  uploadedChunks: number;
  totalChunks: number;
  uploadedBytes: number;
  totalBytes: number;
}

export interface FirestoreAudioUploadResult {
  audioUrl: string;
  storagePath: string;
  audioVersion: number;
  chunkCount: number;
  totalBytes: number;
  mimeType: string;
}

export interface ParsedFirestoreAudioUrl {
  recitationId: string;
  version: number | null;
}

interface CachedAudioRecord {
  key: string;
  recitationId: string;
  version: number;
  mimeType: string;
  totalBytes: number;
  blob: Blob;
  cachedAt: number;
}

const memoryBlobUrls = new Map<string, string>();
const inFlightDownloads = new Map<string, Promise<Blob>>();
let idbPromise: Promise<IDBDatabase | null> | null = null;

export function isFirestoreAudioUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  return url.trim().toLowerCase().startsWith(FIRESTORE_AUDIO_PREFIX);
}

export function makeFirestoreAudioUrl(recitationId: string, version?: number | null): string {
  const cleanId = recitationId.trim();
  if (typeof version === 'number' && Number.isFinite(version) && version > 0) {
    return `${FIRESTORE_AUDIO_PREFIX}${cleanId}/${Math.floor(version)}`;
  }
  return `${FIRESTORE_AUDIO_PREFIX}${cleanId}`;
}

export function parseFirestoreAudioUrl(url?: string | null): ParsedFirestoreAudioUrl | null {
  if (!isFirestoreAudioUrl(url)) return null;
  const rest = String(url).trim().slice(FIRESTORE_AUDIO_PREFIX.length).split(/[?#]/)[0];
  const parts = rest.split('/').filter(Boolean);
  if (parts.length === 0 || parts.length > 2) return null;
  const recitationId = parts[0];
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(recitationId)) return null;
  let version: number | null = null;
  if (parts.length === 2) {
    if (!/^\d+$/.test(parts[1])) return null;
    version = Number(parts[1]);
  }
  return { recitationId, version };
}

export function extractFirestoreAudioId(url?: string | null): string | null {
  return parseFirestoreAudioUrl(url)?.recitationId ?? null;
}

export function formatChunkDocId(index: number, version?: number | null): string {
  const padded = String(index).padStart(4, '0');
  if (typeof version === 'number' && Number.isFinite(version) && version > 0) {
    return `${Math.floor(version)}_${padded}`;
  }
  return padded;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x2000; // 8 KB slice avoids call-stack limits in Android WebView
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, i + step);
    binary += String.fromCharCode(...slice);
  }
  if (typeof btoa === 'function') {
    return btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  if (typeof atob !== 'function') {
    const buf = Buffer.from(base64, 'base64');
    const copy = new Uint8Array(new ArrayBuffer(buf.byteLength));
    copy.set(buf);
    return copy;
  }
  const binary = atob(base64);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function sliceAudioIntoChunks(
  bytes: Uint8Array,
  chunkSize = CHUNK_SIZE_BYTES
): Uint8Array[] {
  if (bytes.byteLength === 0) return [];
  const safeSize = Math.max(1024, chunkSize);
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < bytes.byteLength; offset += safeSize) {
    chunks.push(bytes.subarray(offset, Math.min(offset + safeSize, bytes.byteLength)));
  }
  return chunks;
}

export function inferRecitationMimeType(file: File | Blob, filename = ''): string {
  if (file.type && file.type.startsWith('audio/')) return file.type;
  const name = (filename || (file instanceof File ? file.name : '')).toLowerCase();
  if (name.endsWith('.m4a') || name.endsWith('.mp4')) return 'audio/mp4';
  if (name.endsWith('.aac')) return 'audio/aac';
  if (name.endsWith('.ogg') || name.endsWith('.opus')) return 'audio/ogg';
  if (name.endsWith('.wav')) return 'audio/wav';
  if (name.endsWith('.webm')) return 'audio/webm';
  return 'audio/mpeg';
}

function getCacheKey(recitationId: string, version: number | null): string {
  return version && version > 0 ? `${recitationId}:${version}` : recitationId;
}

function openAudioDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (idbPromise) return idbPromise;
  idbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

async function idbGetBlob(key: string): Promise<CachedAudioRecord | null> {
  const db = await openAudioDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve((req.result as CachedAudioRecord | undefined) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPutBlob(record: CachedAudioRecord): Promise<void> {
  const db = await openAudioDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDeleteByRecitationId(recitationId: string): Promise<void> {
  const db = await openAudioDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const val = cursor.value as CachedAudioRecord | undefined;
        if (val?.recitationId === recitationId) {
          cursor.delete();
        }
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function idbClearAllFirestoreAudio(): Promise<void> {
  for (const url of memoryBlobUrls.values()) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
  memoryBlobUrls.clear();
  const db = await openAudioDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function isFirestoreAudioCached(audioUrl: string): Promise<boolean> {
  const parsed = parseFirestoreAudioUrl(audioUrl);
  if (!parsed) return false;
  const key = getCacheKey(parsed.recitationId, parsed.version);
  if (memoryBlobUrls.has(key)) return true;
  const rec = await idbGetBlob(key);
  return Boolean(rec?.blob && rec.blob.size > 0);
}

export async function evictCachedFirestoreAudio(recitationId: string): Promise<void> {
  for (const [k, objUrl] of Array.from(memoryBlobUrls.entries())) {
    if (k === recitationId || k.startsWith(`${recitationId}:`)) {
      try {
        URL.revokeObjectURL(objUrl);
      } catch {
        // ignore
      }
      memoryBlobUrls.delete(k);
    }
  }
  await idbDeleteByRecitationId(recitationId);
}

export async function removeCachedFirestoreAudioByUrl(audioUrl: string): Promise<void> {
  const parsed = parseFirestoreAudioUrl(audioUrl);
  if (!parsed) return;
  await evictCachedFirestoreAudio(parsed.recitationId);
}

export async function getFirestoreAudioCachedBytes(): Promise<number> {
  const db = await openAudioDb();
  if (!db) return 0;
  return new Promise((resolve) => {
    let total = 0;
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const val = cursor.value as CachedAudioRecord | undefined;
        total += Number(val?.totalBytes || val?.blob?.size || 0);
        cursor.continue();
      };
      tx.oncomplete = () => resolve(total);
      tx.onerror = () => resolve(total);
    } catch {
      resolve(0);
    }
  });
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, idx: number) => Promise<void>
): Promise<void> {
  let cursor = 0;
  const runners: Promise<void>[] = [];
  const count = Math.min(Math.max(1, concurrency), items.length);
  for (let r = 0; r < count; r++) {
    runners.push(
      (async () => {
        while (true) {
          const i = cursor++;
          if (i >= items.length) return;
          await worker(items[i], i);
        }
      })()
    );
  }
  await Promise.all(runners);
}

/**
 * Fast, WhatsApp-style direct chunked upload into Firestore subcollection:
 *   recitations/{recitationId}/audioChunks/{version}_{index}
 * Uses parallel batches (concurrency 4) and reports exact percentage after each chunk.
 * Works identically on Android APK, Desktop, GitHub Pages, and Web with zero Firebase Storage cost.
 */
export async function uploadRecitationAudioToFirestore(params: {
  recitationId: string;
  file: File | Blob;
  filename?: string;
  version?: number;
  onProgress?: (progress: FirestoreAudioUploadProgress) => void;
  signal?: AbortSignal;
}): Promise<FirestoreAudioUploadResult> {
  const { recitationId, file, onProgress, signal } = params;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(recitationId)) {
    throw new Error('معرّف التلاوة غير صالح للرفع.');
  }
  if (!file || file.size <= 0) {
    throw new Error('الملف الصوتي فارغ أو غير صالح.');
  }
  if (file.size > MAX_AUDIO_BYTES) {
    throw new Error(
      `حجم الملف يتجاوز الحد المجاني المسموح (${Math.round(MAX_AUDIO_BYTES / (1024 * 1024))} ميجابايت). اضغطه بصيغة MP3 ثم أعد المحاولة.`
    );
  }

  const audioVersion = Math.floor(params.version || Date.now());
  const mimeType = inferRecitationMimeType(file, params.filename);
  const rawBuffer = await file.arrayBuffer();
  const rawBytes = new Uint8Array(rawBuffer);
  const chunks = sliceAudioIntoChunks(rawBytes, CHUNK_SIZE_BYTES);

  if (chunks.length === 0 || chunks.length > MAX_AUDIO_CHUNKS) {
    throw new Error('تعذّر تقسيم الملف الصوتي للرفع المباشر.');
  }

  const { db, doc, setDoc, deleteDoc } = await import('./firebase');

  const totalChunks = chunks.length;
  const totalBytes = rawBytes.byteLength;
  let uploadedChunks = 0;
  let uploadedBytes = 0;
  const writtenChunkIds: string[] = [];

  onProgress?.({
    percent: 1,
    uploadedChunks: 0,
    totalChunks,
    uploadedBytes: 0,
    totalBytes,
  });

  const indexedChunks = chunks.map((bytes, index) => ({ bytes, index }));

  try {
    await runWithConcurrency(indexedChunks, UPLOAD_CONCURRENCY, async ({ bytes, index }) => {
      if (signal?.aborted) {
        throw new Error('تم إلغاء رفع الملف.');
      }
      const chunkId = formatChunkDocId(index, audioVersion);
      const data = bytesToBase64(bytes);
      await setDoc(doc(db, 'recitations', recitationId, 'audioChunks', chunkId), {
        index,
        data,
        size: bytes.byteLength,
        version: audioVersion,
        mimeType,
        createdAt: Date.now(),
      });
      writtenChunkIds.push(chunkId);
      uploadedChunks += 1;
      uploadedBytes += bytes.byteLength;
      const percent = Math.min(99, Math.round((uploadedChunks / totalChunks) * 100));
      onProgress?.({
        percent,
        uploadedChunks,
        totalChunks,
        uploadedBytes,
        totalBytes,
      });
    });

    // Pre-cache locally on the uploader's device so immediate playback requires 0 Firestore reads!
    const audioUrl = makeFirestoreAudioUrl(recitationId, audioVersion);
    const localBlob = new Blob([rawBytes], { type: mimeType });
    const cacheKey = getCacheKey(recitationId, audioVersion);
    await idbPutBlob({
      key: cacheKey,
      recitationId,
      version: audioVersion,
      mimeType,
      totalBytes,
      blob: localBlob,
      cachedAt: Date.now(),
    });
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      memoryBlobUrls.set(cacheKey, URL.createObjectURL(localBlob));
    }

    onProgress?.({
      percent: 100,
      uploadedChunks: totalChunks,
      totalChunks,
      uploadedBytes: totalBytes,
      totalBytes,
    });

    return {
      audioUrl,
      storagePath: audioUrl,
      audioVersion,
      chunkCount: totalChunks,
      totalBytes,
      mimeType,
    };
  } catch (err) {
    // Roll back partial chunks so failed uploads leave zero orphan data in Firestore
    await Promise.allSettled(
      writtenChunkIds.map((id) => deleteDoc(doc(db, 'recitations', recitationId, 'audioChunks', id)))
    );
    const code = String((err as { code?: string })?.code || '');
    if (code === 'permission-denied') {
      throw new Error(
        'تم رفض صلاحية الرفع من قاعدة البيانات. تأكد من تسجيل الدخول بحساب المالك أو القارئ وتحديث قواعد Firestore.'
      );
    }
    if (code === 'resource-exhausted') {
      throw new Error('تم استهلاك حصة القراءة/الكتابة اليومية المجانية في Firestore. حاول لاحقًا.');
    }
    throw err;
  }
}

/**
 * Deletes chunk documents belonging to a recitation.
 * If `keepVersion` is provided, only stale chunks from earlier versions are removed.
 */
export async function deleteFirestoreAudioChunks(
  recitationId: string,
  opts?: { keepVersion?: number | null }
): Promise<number> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(recitationId)) return 0;
  const { db, collection, getDocs, deleteDoc, doc } = await import('./firebase');
  const colRef = collection(db, 'recitations', recitationId, 'audioChunks');
  const snap = await getDocs(colRef);
  const toDelete = snap.docs.filter((d) => {
    if (!opts?.keepVersion) return true;
    const ver = Number(d.data()?.version || 0);
    return ver !== opts.keepVersion;
  });

  await runWithConcurrency(toDelete, UPLOAD_CONCURRENCY, async (docSnap) => {
    await deleteDoc(doc(db, 'recitations', recitationId, 'audioChunks', docSnap.id));
  });

  if (!opts?.keepVersion) {
    await evictCachedFirestoreAudio(recitationId);
  }
  return toDelete.length;
}

/**
 * Downloads chunks for a `firestore-audio://` URL (checking IndexedDB first) and returns a Blob.
 */
export async function fetchFirestoreAudioBlob(
  audioUrl: string,
  opts?: {
    chunkCount?: number;
    mimeType?: string;
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
  }
): Promise<Blob> {
  const parsed = parseFirestoreAudioUrl(audioUrl);
  if (!parsed) {
    throw new Error('رابط الصوت السحابي غير صالح.');
  }

  const cacheKey = getCacheKey(parsed.recitationId, parsed.version);
  const cached = await idbGetBlob(cacheKey);
  if (cached?.blob && cached.blob.size > 0) {
    opts?.onProgress?.(100);
    return cached.blob;
  }

  const existing = inFlightDownloads.get(cacheKey);
  if (existing) {
    return existing;
  }

  const promise = (async () => {
    try {
      const { db, collection, doc, getDoc, getDocs } = await import('./firebase');
      let chunkCount = opts?.chunkCount && opts.chunkCount > 0 ? opts.chunkCount : 0;
      let mimeType = opts?.mimeType || 'audio/mpeg';
      let version = parsed.version;

      // Resolve metadata from parent recitation doc if caller didn't pass chunkCount
      if (!chunkCount) {
        const parentSnap = await getDoc(doc(db, 'recitations', parsed.recitationId));
        if (parentSnap.exists()) {
          const pData = parentSnap.data() as {
            audioChunkCount?: number;
            audioMimeType?: string;
            audioVersion?: number;
          };
          if (typeof pData.audioChunkCount === 'number' && pData.audioChunkCount > 0) {
            chunkCount = pData.audioChunkCount;
          }
          if (typeof pData.audioMimeType === 'string' && pData.audioMimeType) {
            mimeType = pData.audioMimeType;
          }
          if (!version && typeof pData.audioVersion === 'number' && pData.audioVersion > 0) {
            version = pData.audioVersion;
          }
        }
      }

      const decodedParts: Uint8Array<ArrayBuffer>[] = [];

      if (chunkCount > 0 && version && version > 0) {
        const indices = Array.from({ length: chunkCount }, (_, i) => i);
        const buffers: Array<Uint8Array<ArrayBuffer> | null> = new Array(chunkCount).fill(null);
        let done = 0;

        await runWithConcurrency(indices, DOWNLOAD_CONCURRENCY, async (idx) => {
          if (opts?.signal?.aborted) throw new Error('تم إلغاء التحميل.');
          const chunkId = formatChunkDocId(idx, version);
          const snap = await getDoc(
            doc(db, 'recitations', parsed.recitationId, 'audioChunks', chunkId)
          );
          if (!snap.exists()) {
            throw new Error(`المقطع الصوتي (${idx + 1}) غير موجود.`);
          }
          const cData = snap.data() as { data?: string; mimeType?: string };
          if (!cData.data) {
            throw new Error(`المقطع الصوتي (${idx + 1}) تالف.`);
          }
          if (idx === 0 && cData.mimeType) mimeType = cData.mimeType;
          buffers[idx] = base64ToBytes(cData.data);
          done += 1;
          opts?.onProgress?.(Math.min(98, Math.round((done / chunkCount) * 100)));
        });

        for (const buf of buffers) {
          if (!buf) throw new Error('ملف التلاوة غير مكتمل.');
          decodedParts.push(buf);
        }
      } else {
        // Fallback: list subcollection (zero composite index needed) and sort client-side
        const snap = await getDocs(
          collection(db, 'recitations', parsed.recitationId, 'audioChunks')
        );
        const rows = snap.docs
          .map((d) => d.data() as { index?: number; data?: string; version?: number; mimeType?: string })
          .filter((r) => typeof r.data === 'string' && (!version || r.version === version))
          .sort((a, b) => Number(a.index || 0) - Number(b.index || 0));

        if (rows.length === 0) {
          throw new Error('لم يتم العثور على المقاطع الصوتية لهذه التلاوة.');
        }
        if (rows[0].mimeType) mimeType = rows[0].mimeType;
        rows.forEach((r, idx) => {
          decodedParts.push(base64ToBytes(r.data!));
          opts?.onProgress?.(Math.min(98, Math.round(((idx + 1) / rows.length) * 100)));
        });
      }

      const blob = new Blob(decodedParts, { type: mimeType });
      if (blob.size < 256) {
        throw new Error('حجم الملف الصوتي المسترجع غير صالح.');
      }

      // Evict older cached versions of the same recitation before saving the latest
      await idbDeleteByRecitationId(parsed.recitationId);
      await idbPutBlob({
        key: cacheKey,
        recitationId: parsed.recitationId,
        version: version || 0,
        mimeType,
        totalBytes: blob.size,
        blob,
        cachedAt: Date.now(),
      });

      opts?.onProgress?.(100);
      return blob;
    } finally {
      inFlightDownloads.delete(cacheKey);
    }
  })();

  inFlightDownloads.set(cacheKey, promise);
  return promise;
}

/**
 * Resolves any `firestore-audio://` URL into a playable object URL (backed by IndexedDB cache).
 * Passes all standard URLs (https://, /audio/...) straight through untouched.
 */
export async function resolvePlayableFirestoreAudioUrl(
  audioUrl: string,
  opts?: {
    chunkCount?: number;
    mimeType?: string;
    onProgress?: (percent: number) => void;
  }
): Promise<string> {
  const parsed = parseFirestoreAudioUrl(audioUrl);
  if (!parsed) return audioUrl;

  const cacheKey = getCacheKey(parsed.recitationId, parsed.version);
  const existingMem = memoryBlobUrls.get(cacheKey);
  if (existingMem) {
    opts?.onProgress?.(100);
    return existingMem;
  }

  const blob = await fetchFirestoreAudioBlob(audioUrl, opts);
  const objUrl = URL.createObjectURL(blob);
  memoryBlobUrls.set(cacheKey, objUrl);
  return objUrl;
}
