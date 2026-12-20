import type { Recitation } from '../types';
import { getSurahMeta } from '../data/quranData';

const ACK_KEY = 'fareed_recitation_ack_versions_v1';
const DISMISSED_KEY = 'fareed_recitation_update_dismissed_v1';

type VersionMap = Record<string, number>;

function readVersionMap(key: string): VersionMap {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as VersionMap) : {};
  } catch {
    return {};
  }
}

function writeVersionMap(key: string, map: VersionMap): void {
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // Ignore storage quota issues
  }
}

export function getRecitationVersionStamp(rec: Recitation): number {
  return Number(rec.updatedAt || rec.createdAt || 1);
}

/**
 * Marks a recitation as acknowledged/up-to-date on this device.
 */
export function markRecitationUpdated(rec: Recitation): void {
  const ack = readVersionMap(ACK_KEY);
  ack[rec.id] = getRecitationVersionStamp(rec);
  writeVersionMap(ACK_KEY, ack);

  const dismissed = readVersionMap(DISMISSED_KEY);
  if (dismissed[rec.id]) {
    delete dismissed[rec.id];
    writeVersionMap(DISMISSED_KEY, dismissed);
  }
}

export function dismissRecitationUpdates(recs: Recitation[]): void {
  const dismissed = readVersionMap(DISMISSED_KEY);
  for (const rec of recs) {
    dismissed[rec.id] = getRecitationVersionStamp(rec);
  }
  writeVersionMap(DISMISSED_KEY, dismissed);
}

/**
 * Seeds existing recitations on first launch so the user isn't prompted to
 * "update" recitations they already started the app with — only newly uploaded
 * or updated recitations trigger the WhatsApp-style update card.
 */
export function seedInitialAcknowledgedRecitations(recs: Recitation[]): boolean {
  try {
    const existing = localStorage.getItem(ACK_KEY);
    if (existing !== null) return false;
    const map: VersionMap = {};
    for (const rec of recs) {
      if (rec.status !== 'draft' && rec.audioUrl) {
        map[rec.id] = getRecitationVersionStamp(rec);
      }
    }
    writeVersionMap(ACK_KEY, map);
    return true;
  } catch {
    return false;
  }
}

/**
 * Computes published non-bundled recitations that are newer than the version
 * acknowledged/downloaded on this device (and not snoozed).
 */
export function findPendingRecitationUpdates(
  recitations: Recitation[],
  downloadedMeta: Record<string, { audioUrl: string; downloadedAt: number }>
): Recitation[] {
  const ack = readVersionMap(ACK_KEY);
  const dismissed = readVersionMap(DISMISSED_KEY);

  return recitations
    .filter((rec) => {
      if (rec.isBundled || rec.status === 'draft' || !rec.audioUrl) return false;
      const version = getRecitationVersionStamp(rec);
      const ackVer = ack[rec.id] || 0;
      const dismissedVer = dismissed[rec.id] || 0;
      const dl = downloadedMeta[rec.id];
      if (dl && dl.audioUrl === rec.audioUrl && dl.downloadedAt >= version) {
        return false;
      }
      if (ackVer >= version) return false;
      if (dismissedVer >= version) return false;
      return true;
    })
    .sort((a, b) => getRecitationVersionStamp(b) - getRecitationVersionStamp(a));
}

/**
 * Builds synthetic entries only for newly discovered direct-server files in
 * `/uploads/recitations/` that haven't been registered in Firestore yet,
 * so the 5-second update checker reacts immediately even offline from Firestore.
 */
export function formatPendingSurahSummary(recs: Recitation[]): string {
  if (recs.length === 0) return '';
  const names = recs.slice(0, 3).map((r) => {
    const clean = (r.surahName || '').replace(/^سورة\s+/, '').trim();
    return clean || getSurahMeta(r.surahNumber).name;
  });
  if (recs.length > 3) {
    return `سورة ${names.join('، ')} و${recs.length - 3} أخرى`;
  }
  return recs.length === 1 ? `سورة ${names[0]}` : `سور ${names.join('، ')}`;
}
