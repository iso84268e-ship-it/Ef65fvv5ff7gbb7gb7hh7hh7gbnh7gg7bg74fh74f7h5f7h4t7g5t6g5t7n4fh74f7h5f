import type { Recitation } from '../types';

export const SHAREABLE_LIBRARY_SCHEMA = 1;

export interface ShareableRecitationEntry {
  id: string;
  surahNumber: number;
  surahName: string;
  rewaya: string;
  audioUrl: string;
  duration: number;
  format?: Recitation['format'];
  sha256?: string;
  isBundled?: boolean;
}

export interface ShareableLibraryPack {
  schemaVersion: number;
  appId: string;
  exportedAt: string;
  includesUserAccount: false;
  entries: ShareableRecitationEntry[];
}

export function isSafeAudioUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^https:\/\//i.test(trimmed)) return true;
  if (/^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//i.test(trimmed)) return true;
  // Direct chunked Firestore audio (WhatsApp-style free upload)
  if (/^firestore-audio:\/\/[a-zA-Z0-9_-]{1,128}(?:\/\d+)?$/.test(trimmed)) return true;
  // Relative bundled or direct server-uploaded paths
  if (/^\/?(?:audio\/recitations\/|uploads\/|assets\/)[a-zA-Z0-9._/%-]+$/.test(trimmed)) return true;
  return false;
}

/**
 * Exports a strictly account-free recitation library pack suitable for sharing
 * peer-to-peer (SHAREit / WhatsApp / file transfer).
 * Explicitly omits user profiles, UIDs, emails, roles, bookmarks, favorites, and auth tokens.
 */
export function buildShareableLibraryPack(recitations: Recitation[]): ShareableLibraryPack {
  const entries: ShareableRecitationEntry[] = recitations
    .filter((r) => r.status !== 'draft' && isSafeAudioUrl(r.audioUrl || ''))
    .map((r) => ({
      id: r.id,
      surahNumber: r.surahNumber,
      surahName: r.surahName,
      rewaya: r.rewaya || 'حفص عن عاصم',
      audioUrl: r.audioUrl,
      duration: Math.max(0, Math.round(r.duration || 0)),
      ...(r.format && { format: r.format }),
      ...(r.sha256 && { sha256: r.sha256 }),
      ...(r.isBundled && { isBundled: true }),
    }))
    .sort((a, b) => a.surahNumber - b.surahNumber);

  return {
    schemaVersion: SHAREABLE_LIBRARY_SCHEMA,
    appId: 'com.islamramadan.fareedhussein',
    exportedAt: new Date().toISOString(),
    includesUserAccount: false,
    entries,
  };
}

export function parseShareableLibraryPack(rawJson: string): ShareableLibraryPack {
  const parsed = JSON.parse(rawJson) as Partial<ShareableLibraryPack>;
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !Array.isArray(parsed.entries)
  ) {
    throw new Error('ملف المكتبة غير صالح.');
  }

  const safeEntries: ShareableRecitationEntry[] = [];
  for (const item of parsed.entries) {
    if (!item || typeof item !== 'object') continue;
    const surahNumber = Number(item.surahNumber);
    const audioUrl = String(item.audioUrl || '').trim();
    if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) continue;
    if (!isSafeAudioUrl(audioUrl)) continue;
    safeEntries.push({
      id: String(item.id || `imported-surah-${surahNumber}`).slice(0, 80),
      surahNumber,
      surahName: String(item.surahName || `سورة ${surahNumber}`).slice(0, 60),
      rewaya: String(item.rewaya || 'حفص عن عاصم').slice(0, 60),
      audioUrl,
      duration: Math.max(0, Math.round(Number(item.duration) || 0)),
      ...(item.sha256 && { sha256: String(item.sha256).slice(0, 80) }),
      ...(item.isBundled && { isBundled: true }),
    });
  }

  return {
    schemaVersion: SHAREABLE_LIBRARY_SCHEMA,
    appId: 'com.islamramadan.fareedhussein',
    exportedAt: String(parsed.exportedAt || new Date().toISOString()),
    includesUserAccount: false,
    entries: safeEntries,
  };
}

export function triggerJsonDownload(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
