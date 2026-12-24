import type {
  AlignmentJobRecord,
  OrphanAssetRecord,
  Recitation,
  RecitationTiming,
} from '../types';
import {
  addDoc,
  appendAuditLog,
  collection,
  db,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  saveRecitationTimingV2,
  setDoc,
  updateDoc,
} from './firebase';
import { deleteMediaFile } from './mediaUpload';
import {
  deleteFirestoreAudioChunks,
  isFirestoreAudioUrl,
  uploadRecitationAudioToFirestore,
} from './firestoreAudioStore';
import {
  deleteGoogleDriveFile,
  extractGoogleDriveFileId,
  uploadRecitationAudioToDrive,
} from './googleDriveStore';
import { QURAN_VERSION, getSurahMeta } from '../data/quranData';

export type StudioAudioStorageTarget = 'gdrive' | 'firestore';

export interface StudioAudioUploadProgress {
  percent: number;
  uploadedBytes: number;
  totalBytes: number;
  uploadedChunks?: number;
  totalChunks?: number;
}

/**
 * Validates measured audio duration honestly (R-02).
 * Returns null if duration cannot be measured reliably — never fabricates a fallback (e.g. 60s).
 */
export function resolveVerifiedDurationSec(measuredSec: number | null | undefined): number | null {
  if (typeof measuredSec !== 'number' || !Number.isFinite(measuredSec)) return null;
  const rounded = Math.round(measuredSec);
  if (rounded <= 0 || rounded > 28800) return null;
  return rounded;
}

export function inferAudioFormat(
  nameOrUrl: string
): Recitation['format'] {
  const extMatch = nameOrUrl.match(/\.(mp3|m4a|ogg|opus|wav)(?:$|[?#])/i);
  const raw = extMatch?.[1]?.toLowerCase();
  if (raw === 'mp3' || raw === 'm4a' || raw === 'ogg' || raw === 'opus' || raw === 'wav') {
    return raw;
  }
  return 'mp3';
}

export function createOrphanAssetPayload(params: {
  storagePath: string;
  recitationId: string;
  surahNumber: number;
  reason: 'replaced' | 'deleted';
  actorUid: string;
}): Omit<OrphanAssetRecord, 'id'> {
  return {
    storagePath: params.storagePath,
    recitationId: params.recitationId,
    surahNumber: params.surahNumber,
    reason: params.reason,
    actorUid: params.actorUid,
    createdAt: Date.now(),
  };
}

/**
 * When audio is replaced on an existing recitation, prior verse/word timings may no longer
 * match timestamps accurately. Marks timing as needing review rather than deleting manual cues.
 */
export function buildStaleTimingAfterReplace(
  existingTiming: RecitationTiming | undefined
): RecitationTiming | undefined {
  if (!existingTiming || !existingTiming.segments.length) return existingTiming;
  return {
    ...existingTiming,
    confidenceAvg: Math.min(existingTiming.confidenceAvg || 0.5, 0.45),
    segments: existingTiming.segments.map((s) => ({
      ...s,
      confidence: Math.min(s.confidence, 0.45),
    })),
    updatedAt: Date.now(),
  };
}

export async function probeRemoteAudioDurationSec(url: string): Promise<number | null> {
  if (typeof Audio === 'undefined') return null;
  return new Promise((resolve) => {
    const audio = new Audio();
    const timeout = window.setTimeout(() => {
      audio.src = '';
      resolve(null);
    }, 5000);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      window.clearTimeout(timeout);
      const dur = resolveVerifiedDurationSec(audio.duration);
      audio.src = '';
      resolve(dur);
    };
    audio.onerror = () => {
      window.clearTimeout(timeout);
      audio.src = '';
      resolve(null);
    };
    audio.src = url;
  });
}

export async function enqueueOrphanStorageAsset(params: {
  storagePath?: string;
  recitationId: string;
  surahNumber: number;
  reason: 'replaced' | 'deleted';
  actorUid: string;
}): Promise<void> {
  const trimmed = (params.storagePath || '').trim();
  if (!trimmed) return;
  try {
    await addDoc(
      collection(db, 'orphans'),
      createOrphanAssetPayload({
        storagePath: trimmed,
        recitationId: params.recitationId,
        surahNumber: params.surahNumber,
        reason: params.reason,
        actorUid: params.actorUid,
      })
    );
  } catch {
    // Non-blocking if offline or already removed
  }
}

export async function createStudioRecitation(params: {
  surahNumber: number;
  rewaya: string;
  status: 'published' | 'needs_review' | 'draft';
  file?: File | null;
  directUrl?: string;
  storageTarget?: StudioAudioStorageTarget;
  measuredDurationSec: number | null;
  waveformPeaks: number[];
  sha256: string;
  timing?: RecitationTiming | null;
  actorUid: string;
  onProgress?: (pct: number, detail?: StudioAudioUploadProgress) => void;
}): Promise<string> {
  const surahMeta = getSurahMeta(params.surahNumber);
  let audioUrl = (params.directUrl || '').trim();
  let storagePath = '';
  let audioChunkCount: number | undefined;
  let audioTotalBytes: number | undefined;
  let audioMimeType: string | undefined;
  let audioVersion: number | undefined;
  let uploadedDriveFileId: string | null = null;
  let duration = resolveVerifiedDurationSec(params.measuredDurationSec);
  const storageTarget: StudioAudioStorageTarget = params.storageTarget || 'firestore';

  // Pre-allocate the Firestore document ID so chunks live directly under recitations/{id}/audioChunks
  const preallocatedRef = doc(collection(db, 'recitations'));
  const recitationId = preallocatedRef.id;

  if (params.file) {
    if (!duration && typeof URL !== 'undefined') {
      const objUrl = URL.createObjectURL(params.file);
      duration = await probeRemoteAudioDurationSec(objUrl);
      URL.revokeObjectURL(objUrl);
    }
    if (!duration) {
      throw new Error(
        'تعذر قراءة مدة الملف الصوتي تلقائيًا. تأكد من سلامة ترميز الملف قبل الرفع.'
      );
    }
    if (storageTarget === 'gdrive') {
      const uploaded = await uploadRecitationAudioToDrive({
        file: params.file,
        surahNumber: params.surahNumber,
        filename: params.file.name,
        onProgress: (detail) =>
          params.onProgress?.(detail.percent, {
            percent: detail.percent,
            uploadedBytes: detail.uploadedBytes,
            totalBytes: detail.totalBytes,
          }),
      });
      audioUrl = uploaded.audioUrl;
      storagePath = uploaded.storagePath;
      audioTotalBytes = uploaded.totalBytes;
      audioMimeType = uploaded.mimeType;
      uploadedDriveFileId = uploaded.fileId;
    } else {
      const uploaded = await uploadRecitationAudioToFirestore({
        recitationId,
        file: params.file,
        filename: params.file.name,
        onProgress: (detail) => params.onProgress?.(detail.percent, detail),
      });
      audioUrl = uploaded.audioUrl;
      storagePath = uploaded.storagePath;
      audioChunkCount = uploaded.chunkCount;
      audioTotalBytes = uploaded.totalBytes;
      audioMimeType = uploaded.mimeType;
      audioVersion = uploaded.audioVersion;
    }
  } else if (!duration && audioUrl) {
    duration = await probeRemoteAudioDurationSec(audioUrl);
  }

  if (!audioUrl) {
    throw new Error('لم يتم توفير ملف صوتي أو رابط مباشر صالح.');
  }
  if (!duration) {
    throw new Error(
      'تعذر قراءة مدة الملف الصوتي تلقائيًا. تأكد من صلاحية الملف أو من سماح الخادم بقراءة بيانات الصوت.'
    );
  }

  const format = inferAudioFormat(params.file?.name || audioUrl);
  const now = Date.now();
  const payload = {
    surahNumber: params.surahNumber,
    surahName: `سورة ${surahMeta.name}`,
    rewaya: params.rewaya.trim() || 'حفص عن عاصم',
    audioUrl,
    storagePath,
    ...(audioChunkCount ? { audioChunkCount } : {}),
    ...(audioTotalBytes ? { audioTotalBytes } : {}),
    ...(audioMimeType ? { audioMimeType } : {}),
    ...(audioVersion ? { audioVersion } : {}),
    format,
    sha256: params.sha256 || '',
    duration,
    durationMs: duration * 1000,
    waveformPeaks: params.waveformPeaks,
    status: params.status,
    quranVersion: QURAN_VERSION,
    listenCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(preallocatedRef, payload);
  } catch (err) {
    if (audioChunkCount) {
      await deleteFirestoreAudioChunks(recitationId).catch(() => {});
    }
    if (uploadedDriveFileId) {
      await deleteGoogleDriveFile(uploadedDriveFileId).catch(() => {});
    }
    throw err;
  }

  if (params.timing && params.timing.segments.length > 0) {
    try {
      await saveRecitationTimingV2(recitationId, params.timing, params.actorUid);
    } catch {
      // Non-fatal: recitation itself is already published cleanly
    }
  }
  await appendAuditLog({
    actorUid: params.actorUid,
    action: 'UPLOAD_RECITATION',
    target: `recitations/${recitationId}`,
    summary: uploadedDriveFileId
      ? `رفع تلاوة ${payload.surahName} إلى Google Drive (${duration} ث)`
      : audioChunkCount
        ? `رفع تلاوة ${payload.surahName} مباشرة (${duration} ث · ${audioChunkCount} أجزاء)`
        : `رفع تلاوة ${payload.surahName} (${duration} ث) بالحالة ${params.status}`,
  });

  return recitationId;
}

export async function updateRecitationMetadata(params: {
  recitationId: string;
  surahName: string;
  rewaya: string;
  status: 'published' | 'needs_review' | 'draft';
  actorUid: string;
}): Promise<void> {
  await updateDoc(doc(db, 'recitations', params.recitationId), {
    rewaya: params.rewaya.trim() || 'حفص عن عاصم',
    status: params.status,
    updatedAt: Date.now(),
  });
  await appendAuditLog({
    actorUid: params.actorUid,
    action: 'UPDATE_RECITATION_META',
    target: `recitations/${params.recitationId}`,
    summary: `تعديل بيانات ${params.surahName} (${params.rewaya} · ${params.status})`,
  });
}

export async function safeReplaceRecitationAudio(params: {
  recitation: Recitation;
  file?: File | null;
  directUrl?: string;
  storageTarget?: StudioAudioStorageTarget;
  measuredDurationSec: number | null;
  waveformPeaks: number[];
  sha256: string;
  actorUid: string;
  onProgress?: (pct: number, detail?: StudioAudioUploadProgress) => void;
}): Promise<{ warning?: string }> {
  const { recitation } = params;
  let nextUrl = (params.directUrl || '').trim();
  let nextStoragePath = '';
  let nextChunkCount: number | null = null;
  let nextTotalBytes: number | null = null;
  let nextMimeType: string | null = null;
  let nextAudioVersion: number | null = null;
  let newDriveFileId: string | null = null;
  let duration = resolveVerifiedDurationSec(params.measuredDurationSec);
  const oldDriveFileId = extractGoogleDriveFileId(recitation.storagePath || recitation.audioUrl);
  const storageTarget: StudioAudioStorageTarget =
    params.storageTarget || (oldDriveFileId ? 'gdrive' : 'firestore');

  if (params.file) {
    if (!duration && typeof URL !== 'undefined') {
      const objUrl = URL.createObjectURL(params.file);
      duration = await probeRemoteAudioDurationSec(objUrl);
      URL.revokeObjectURL(objUrl);
    }
    if (!duration) {
      throw new Error('تعذر تحديد مدة الملف الصوتي الجديد قبل الرفع. لم يتم الاستبدال.');
    }
    // Upload new version FIRST so old audio remains playable if upload fails midway
    if (storageTarget === 'gdrive') {
      const uploaded = await uploadRecitationAudioToDrive({
        file: params.file,
        surahNumber: recitation.surahNumber,
        filename: params.file.name,
        onProgress: (detail) =>
          params.onProgress?.(detail.percent, {
            percent: detail.percent,
            uploadedBytes: detail.uploadedBytes,
            totalBytes: detail.totalBytes,
          }),
      });
      nextUrl = uploaded.audioUrl;
      nextStoragePath = uploaded.storagePath;
      nextTotalBytes = uploaded.totalBytes;
      nextMimeType = uploaded.mimeType;
      newDriveFileId = uploaded.fileId;
    } else {
      const uploaded = await uploadRecitationAudioToFirestore({
        recitationId: recitation.id,
        file: params.file,
        filename: params.file.name,
        version: Date.now(),
        onProgress: (detail) => params.onProgress?.(detail.percent, detail),
      });
      nextUrl = uploaded.audioUrl;
      nextStoragePath = uploaded.storagePath;
      nextChunkCount = uploaded.chunkCount;
      nextTotalBytes = uploaded.totalBytes;
      nextMimeType = uploaded.mimeType;
      nextAudioVersion = uploaded.audioVersion;
    }
  } else if (!duration && nextUrl) {
    duration = await probeRemoteAudioDurationSec(nextUrl);
  }

  if (!nextUrl) {
    throw new Error('يرجى اختيار ملف جديد أو إدخال رابط صوتي صحيح.');
  }
  if (!duration) {
    throw new Error('تعذر تحديد مدة الملف الصوتي الجديد. لم يتم الاستبدال.');
  }

  try {
    await updateDoc(doc(db, 'recitations', recitation.id), {
      audioUrl: nextUrl,
      storagePath: nextStoragePath,
      audioChunkCount: nextChunkCount || 0,
      audioTotalBytes: nextTotalBytes || 0,
      audioMimeType: nextMimeType || '',
      audioVersion: nextAudioVersion || 0,
      format: inferAudioFormat(params.file?.name || nextUrl),
      sha256: params.sha256 || '',
      duration,
      durationMs: duration * 1000,
      waveformPeaks: params.waveformPeaks,
      updatedAt: Date.now(),
    });
  } catch (err) {
    if (newDriveFileId) {
      await deleteGoogleDriveFile(newDriveFileId).catch(() => {});
    }
    throw err;
  }

  let warning: string | undefined;

  // Clean up previous Drive file, Firestore chunks, or legacy uploads after the doc points to the new audio
  if (oldDriveFileId && oldDriveFileId !== newDriveFileId) {
    try {
      await deleteGoogleDriveFile(oldDriveFileId);
    } catch {
      warning =
        'تم استبدال التلاوة بنجاح، لكن تعذّر حذف الملف القديم من Google Drive تلقائيًا. يمكنك حذفه يدويًا من مجلد التطبيق في Drive.';
    }
  } else if (isFirestoreAudioUrl(recitation.audioUrl) || isFirestoreAudioUrl(recitation.storagePath)) {
    await deleteFirestoreAudioChunks(recitation.id, {
      keepVersion: nextAudioVersion || undefined,
    }).catch(() => {});
  } else if (recitation.storagePath) {
    if (recitation.storagePath.startsWith('uploads/')) {
      await deleteMediaFile(recitation.storagePath).catch(() => {});
    } else {
      await enqueueOrphanStorageAsset({
        storagePath: recitation.storagePath,
        recitationId: recitation.id,
        surahNumber: recitation.surahNumber,
        reason: 'replaced',
        actorUid: params.actorUid,
      });
    }
  }

  await appendAuditLog({
    actorUid: params.actorUid,
    action: 'REPLACE_RECITATION_AUDIO',
    target: `recitations/${recitation.id}`,
    summary: `استبدال صوت ${recitation.surahName} (${duration} ث)`,
  });

  return warning ? { warning } : {};
}

export async function safeDeleteRecitation(params: {
  recitation: Recitation;
  actorUid: string;
  skipDriveDelete?: boolean;
}): Promise<void> {
  const { recitation, actorUid, skipDriveDelete } = params;
  const driveFileId = extractGoogleDriveFileId(recitation.storagePath || recitation.audioUrl);

  if (driveFileId && !skipDriveDelete) {
    await deleteGoogleDriveFile(driveFileId);
  } else if (isFirestoreAudioUrl(recitation.audioUrl) || isFirestoreAudioUrl(recitation.storagePath)) {
    await deleteFirestoreAudioChunks(recitation.id).catch(() => {});
  } else if (recitation.storagePath) {
    if (recitation.storagePath.startsWith('uploads/')) {
      await deleteMediaFile(recitation.storagePath).catch(() => {});
    } else {
      await enqueueOrphanStorageAsset({
        storagePath: recitation.storagePath,
        recitationId: recitation.id,
        surahNumber: recitation.surahNumber,
        reason: 'deleted',
        actorUid,
      });
    }
  }

  await deleteDoc(doc(db, 'recitations', recitation.id));
  await appendAuditLog({
    actorUid,
    action: 'DELETE_RECITATION',
    target: `recitations/${recitation.id}`,
    summary: driveFileId
      ? skipDriveDelete
        ? `حذف سجل تلاوة ${recitation.surahName} من التطبيق (أُبقي الملف في Google Drive)`
        : `حذف تلاوة ${recitation.surahName} من Google Drive وقاعدة البيانات`
      : `حذف تلاوة ${recitation.surahName} ومقاطعها الصوتية`,
  });
}

export async function fetchOrphanAssets(maxEntries = 50): Promise<OrphanAssetRecord[]> {
  try {
    const q = query(
      collection(db, 'orphans'),
      orderBy('createdAt', 'desc'),
      limit(maxEntries)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<OrphanAssetRecord, 'id'>),
    }));
  } catch {
    return [];
  }
}

export async function dismissOrphanAssetRecord(orphanId: string): Promise<void> {
  await deleteDoc(doc(db, 'orphans', orphanId));
}

export async function recordAlignmentJobStatus(params: {
  jobId: string;
  recitationId: string;
  surahNumber: number;
  status: AlignmentJobRecord['status'];
  message?: string;
  actorUid?: string;
}): Promise<void> {
  try {
    const now = Date.now();
    await setDoc(
      doc(db, 'alignmentJobs', params.jobId),
      {
        id: params.jobId,
        recitationId: params.recitationId,
        surahNumber: params.surahNumber,
        status: params.status,
        message: params.message || '',
        updatedAt: now,
        createdAt: now,
        ...(params.actorUid ? { actorUid: params.actorUid } : {}),
      },
      { merge: true }
    );
  } catch {
    // Non-blocking telemetry
  }
}
