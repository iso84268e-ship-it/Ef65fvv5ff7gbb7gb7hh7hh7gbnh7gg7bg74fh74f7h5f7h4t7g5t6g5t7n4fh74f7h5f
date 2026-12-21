import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import {
  fetchFirestoreAudioBlob,
  getFirestoreAudioCachedBytes,
  idbClearAllFirestoreAudio,
  isFirestoreAudioCached,
  isFirestoreAudioUrl,
  removeCachedFirestoreAudioByUrl,
  resolvePlayableFirestoreAudioUrl,
} from './firestoreAudioStore';

const AUDIO_CACHE_NAME = 'fareed-quran-audio-v2';
export const AUDIO_CACHE_UPDATED_EVENT = 'fareed-audio-cache-updated';

function notifyAudioCacheUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(AUDIO_CACHE_UPDATED_EVENT));
  }
}

function getCacheKey(url: string): string {
  return encodeURIComponent(url.trim());
}

function getNativeFilePath(url: string): string {
  let hash = 0;
  for (let i = 0; i < url.length; i++) {
    hash = (hash * 31 + url.charCodeAt(i)) >>> 0;
  }
  const cleanUrl = url.split('?')[0].split('#')[0].toLowerCase();
  const extMatch = cleanUrl.match(/\.(mp3|m4a|ogg|opus|wav|aac|webm)$/);
  const ext = extMatch ? extMatch[1] : 'mp3';
  return `recitations/audio_${hash.toString(16)}.${ext}`;
}

export async function isAudioCached(url: string): Promise<boolean> {
  if (!url) return false;
  if (isFirestoreAudioUrl(url)) {
    return isFirestoreAudioCached(url);
  }
  if (Capacitor.isNativePlatform()) {
    try {
      await Filesystem.stat({
        path: getNativeFilePath(url),
        directory: Directory.Data,
      });
      return true;
    } catch {
      return false;
    }
  }
  if (!('caches' in window)) return false;
  try {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    const match = await cache.match(url);
    return Boolean(match);
  } catch {
    return false;
  }
}

export async function cacheAudioFile(
  url: string,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<boolean> {
  if (!url) return false;
  if (isFirestoreAudioUrl(url)) {
    try {
      await fetchFirestoreAudioBlob(url, { onProgress, signal });
      notifyAudioCacheUpdated();
      return true;
    } catch (err) {
      console.warn('Failed to cache Firestore chunked audio:', err);
      return false;
    }
  }
  try {
    onProgress?.(5);
    const response = await fetch(url, { signal });
    if (!response.ok) return false;
    const rawContentType = (response.headers.get('content-type') || '').toLowerCase();
    if (rawContentType.includes('text/html') || rawContentType.includes('application/json')) {
      return false;
    }

    const total = Number(response.headers.get('content-length') || 0);
    const reader = response.body?.getReader();
    let chunks: Uint8Array[] = [];
    let loaded = 0;

    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          if (total > 0) {
            onProgress?.(Math.min(96, Math.round((loaded / total) * 90) + 5));
          }
        }
      }
    } else {
      const buf = new Uint8Array(await response.arrayBuffer());
      chunks = [buf];
      loaded = buf.byteLength;
    }

    const combined = new Uint8Array(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }

    if (loaded < 1024) {
      return false;
    }
    const contentType = rawContentType.startsWith('audio/') ? rawContentType : 'audio/mpeg';

    if (Capacitor.isNativePlatform()) {
      const base64 = uint8ToBase64(combined);
      await Filesystem.writeFile({
        path: getNativeFilePath(url),
        data: base64,
        directory: Directory.Data,
        recursive: true,
      });
      onProgress?.(100);
      notifyAudioCacheUpdated();
      return true;
    }

    if ('caches' in window) {
      const cache = await caches.open(AUDIO_CACHE_NAME);
      const blob = new Blob([combined], { type: contentType });
      await cache.put(
        url,
        new Response(blob, {
          headers: { 'Content-Type': contentType, 'Content-Length': String(blob.size) },
        })
      );
      onProgress?.(100);
      notifyAudioCacheUpdated();
      return true;
    }

    return false;
  } catch (err) {
    console.warn('Failed to cache audio offline:', err);
    return false;
  }
}

export async function getCachedAudioUrl(url: string): Promise<string> {
  if (!url) return url;
  if (isFirestoreAudioUrl(url)) {
    return resolvePlayableFirestoreAudioUrl(url);
  }
  if (Capacitor.isNativePlatform()) {
    // Bundled local app assets already live inside the APK/IPA web bundle
    if (/^\/?audio\/recitations\//i.test(url)) {
      return url;
    }
    try {
      const path = getNativeFilePath(url);
      // CRITICAL: Filesystem.getUri() does NOT check existence — always stat() first!
      const stat = await Filesystem.stat({
        path,
        directory: Directory.Data,
      });
      if (!stat || Number(stat.size || 0) < 1024) {
        return url;
      }
      const uriRes = await Filesystem.getUri({
        path,
        directory: Directory.Data,
      });
      return Capacitor.convertFileSrc(uriRes.uri);
    } catch {
      return url;
    }
  }
  if (!('caches' in window)) return url;
  try {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    const match = await cache.match(url);
    if (match) {
      const ctype = (match.headers.get('content-type') || '').toLowerCase();
      const blob = await match.blob();
      if (blob.size > 1024 && !ctype.includes('text/html') && !ctype.includes('application/json')) {
        return URL.createObjectURL(blob);
      }
      // Remove corrupt/empty cache entry and fall back to live URL
      await cache.delete(url).catch(() => {});
    }
  } catch {
    // ignore
  }
  return url;
}

export async function removeCachedAudio(url: string): Promise<void> {
  if (!url) return;
  if (isFirestoreAudioUrl(url)) {
    await removeCachedFirestoreAudioByUrl(url);
    notifyAudioCacheUpdated();
    return;
  }
  if (Capacitor.isNativePlatform()) {
    try {
      await Filesystem.deleteFile({
        path: getNativeFilePath(url),
        directory: Directory.Data,
      });
    } catch {
      // ignore
    }
    notifyAudioCacheUpdated();
    return;
  }
  if (!('caches' in window)) return;
  try {
    const cache = await caches.open(AUDIO_CACHE_NAME);
    await cache.delete(url);
    notifyAudioCacheUpdated();
  } catch {
    // ignore
  }
}

export async function getCachedAudioList(urls: string[]): Promise<Record<string, boolean>> {
  const result: Record<string, boolean> = {};
  await Promise.all(
    urls.map(async (u) => {
      result[u] = await isAudioCached(u);
    })
  );
  return result;
}

export async function clearAllCachedAudio(): Promise<void> {
  await idbClearAllFirestoreAudio().catch(() => {});
  if (Capacitor.isNativePlatform()) {
    try {
      await Filesystem.rmdir({
        path: 'recitations',
        directory: Directory.Data,
        recursive: true,
      });
    } catch {
      // ignore
    }
    notifyAudioCacheUpdated();
    return;
  }
  if ('caches' in window) {
    await caches.delete(AUDIO_CACHE_NAME).catch(() => {});
    notifyAudioCacheUpdated();
  }
}

export async function getCachedStorageBytes(): Promise<number> {
  const firestoreBytes = await getFirestoreAudioCachedBytes().catch(() => 0);
  if (Capacitor.isNativePlatform()) {
    try {
      const dir = await Filesystem.readdir({
        path: 'recitations',
        directory: Directory.Data,
      });
      return (
        firestoreBytes +
        dir.files.reduce((sum, entry) => sum + Number(entry.size || 0), 0)
      );
    } catch {
      return firestoreBytes;
    }
  }
  if ('caches' in window) {
    try {
      const cache = await caches.open(AUDIO_CACHE_NAME);
      const keys = await cache.keys();
      let total = firestoreBytes;
      for (const req of keys) {
        const res = await cache.match(req);
        if (res) {
          const len = Number(res.headers.get('content-length') || 0);
          total += len > 0 ? len : (await res.clone().arrayBuffer()).byteLength;
        }
      }
      return total;
    } catch {
      return firestoreBytes;
    }
  }
  return firestoreBytes;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export { getCacheKey };
