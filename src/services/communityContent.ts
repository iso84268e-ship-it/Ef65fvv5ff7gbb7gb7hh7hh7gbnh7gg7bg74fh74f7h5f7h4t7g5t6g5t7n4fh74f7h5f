import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  appendAuditLog,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { deleteMediaFile, uploadMediaFile } from './mediaUpload';
import type {
  CustomDhikrItem,
  ReelCategory,
  ReelComment,
  ReelItem,
  TasbeehCategory,
  TasbeehPhrase,
  UserProfile,
} from '../types';

export const BUILT_IN_TASBEEH_PHRASES: TasbeehPhrase[] = [
  {
    id: 'builtin_subhanallah',
    text: 'سُبْحَانَ اللَّهِ',
    fadl: 'تُكتب له ألف حسنة أو يُحطّ عنه ألف خطيئة',
    defaultTarget: 33,
    category: 'tasbeeh',
    order: 1,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'builtin_alhamdulillah',
    text: 'الْحَمْدُ لِلَّهِ',
    fadl: 'تملأ الميزان يوم القيامة',
    defaultTarget: 33,
    category: 'tasbeeh',
    order: 2,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'builtin_allahuakbar',
    text: 'اللَّهُ أَكْبَرُ',
    fadl: 'تملآن ما بين السماوات والأرض',
    defaultTarget: 34,
    category: 'tasbeeh',
    order: 3,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'builtin_tahlil',
    text: 'لَا إِلَٰهَ إِلَّا اللَّهُ',
    fadl: 'أفضل الذكر وكلمة التوحيد الخالصة',
    defaultTarget: 100,
    category: 'tahlil',
    order: 4,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'builtin_istighfar',
    text: 'أَسْتَغْفِرُ اللَّهَ وَأَتُوبُ إِلَيْهِ',
    fadl: 'سبب لمغفرة الذنوب وتفريج الهموم',
    defaultTarget: 100,
    category: 'istighfar',
    order: 5,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'builtin_hawqala',
    text: 'لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ',
    fadl: 'كنز من كنوز الجنة',
    defaultTarget: 33,
    category: 'custom',
    order: 6,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'builtin_tasbeeh_azim',
    text: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ ، سُبْحَانَ اللَّهِ الْعَظِيمِ',
    fadl: 'كلمتان خفيفتان على اللسان ثقيلتان في الميزان',
    defaultTarget: 100,
    category: 'tasbeeh',
    order: 7,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'builtin_salawat',
    text: 'اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ',
    fadl: 'من صلى عليَّ صلاة صلى الله عليه بها عشرًا',
    defaultTarget: 100,
    category: 'salawat',
    order: 8,
    enabled: true,
    isBuiltIn: true,
  },
];

export const REEL_CATEGORY_META: Array<{ id: ReelCategory; label: string }> = [
  { id: 'recitation', label: 'تلاوة خاشعة' },
  { id: 'dua', label: 'دعاء وابتهال' },
  { id: 'reflection', label: 'خاطرة وتدبّر' },
  { id: 'tajweed', label: 'تجويد وتلاوة' },
  { id: 'adhan', label: 'نداء وأذان' },
  { id: 'other', label: 'منوّعات' },
];

export function getReelCategoryLabel(category: ReelCategory): string {
  return REEL_CATEGORY_META.find((c) => c.id === category)?.label || 'مقطع مرئي';
}

export const TASBEEH_CATEGORY_META: Array<{ id: TasbeehCategory; label: string }> = [
  { id: 'tasbeeh', label: 'تسبيح وحمد' },
  { id: 'istighfar', label: 'استغفار' },
  { id: 'salawat', label: 'صلاة على النبي ﷺ' },
  { id: 'tahlil', label: 'تهليل وتوحيد' },
  { id: 'custom', label: 'أذكار عامة' },
];

// ================= TASBEEH PHRASES =================

export function subscribeToTasbeehPhrases(
  onData: (cloudPhrases: TasbeehPhrase[]) => void
): () => void {
  const path = 'tasbeehPhrases';
  const q = query(collection(db, path), orderBy('order', 'asc'), limit(150));
  return onSnapshot(
    q,
    (snap) => {
      const items: TasbeehPhrase[] = snap.docs.map((d) => {
        const data = d.data() as Omit<TasbeehPhrase, 'id'>;
        return {
          ...data,
          id: d.id,
          isBuiltIn: false,
          enabled: data.enabled !== false,
          defaultTarget: Number.isInteger(data.defaultTarget) && data.defaultTarget >= 1 ? data.defaultTarget : 33,
          order: typeof data.order === 'number' ? data.order : 100,
          category: data.category || 'custom',
        };
      });
      onData(items);
    },
    (err) => {
      console.warn('tasbeehPhrases listener unavailable:', err.code || err.message);
      onData([]);
    }
  );
}

export async function saveTasbeehPhrase(
  input: {
    id?: string;
    text: string;
    fadl?: string;
    defaultTarget: number;
    category: TasbeehCategory;
    order?: number;
    enabled?: boolean;
  },
  actorUid: string
): Promise<string> {
  const now = Date.now();
  const safeTarget = Math.max(1, Math.min(100000, Math.round(Number(input.defaultTarget) || 33)));
  const id = input.id?.trim() || `tb_${now}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `tasbeehPhrases/${id}`;
  const payload: Record<string, unknown> = {
    text: input.text.trim().slice(0, 300),
    fadl: (input.fadl || '').trim().slice(0, 400),
    defaultTarget: safeTarget,
    category: input.category || 'custom',
    order: typeof input.order === 'number' ? Math.max(0, Math.min(10000, input.order)) : 50,
    enabled: input.enabled !== false,
    createdBy: actorUid,
    updatedAt: now,
  };
  if (!input.id) payload.createdAt = now;

  try {
    await setDoc(doc(db, 'tasbeehPhrases', id), payload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }

  await appendAuditLog({
    actorUid,
    action: input.id ? 'UPDATE_TASBEEH_PHRASE' : 'CREATE_TASBEEH_PHRASE',
    target: path,
    summary: `${input.id ? 'تعديل' : 'إضافة'} صيغة تسبيح: ${payload.text as string}`,
  });

  return id;
}

export async function deleteTasbeehPhrase(id: string, textLabel: string, actorUid: string): Promise<void> {
  const path = `tasbeehPhrases/${id}`;
  try {
    await deleteDoc(doc(db, 'tasbeehPhrases', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
  await appendAuditLog({
    actorUid,
    action: 'DELETE_TASBEEH_PHRASE',
    target: path,
    summary: `حذف صيغة تسبيح: ${textLabel.slice(0, 80)}`,
  });
}

// ================= CUSTOM AZKAR =================

export function subscribeToCustomAzkar(
  onData: (items: CustomDhikrItem[]) => void
): () => void {
  const path = 'azkarCustom';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const items: CustomDhikrItem[] = snap.docs.map((d) => {
        const data = d.data() as Omit<CustomDhikrItem, 'id'>;
        return {
          ...data,
          id: d.id,
          enabled: data.enabled !== false,
          count: Number.isInteger(data.count) && data.count >= 1 ? data.count : 1,
        };
      });
      onData(items);
    },
    (err) => {
      console.warn('azkarCustom listener unavailable:', err.code || err.message);
      onData([]);
    }
  );
}

export async function saveCustomDhikr(
  input: {
    id?: string;
    categoryId: string;
    title: string;
    text: string;
    fadl?: string;
    source?: string;
    grade?: string;
    count: number;
    enabled?: boolean;
  },
  actorUid: string
): Promise<string> {
  const now = Date.now();
  const safeCount = Math.max(1, Math.min(1000, Math.round(Number(input.count) || 1)));
  const id = input.id?.trim() || `zk_${now}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `azkarCustom/${id}`;
  const payload: Record<string, unknown> = {
    categoryId: input.categoryId.trim().slice(0, 64),
    title: input.title.trim().slice(0, 160),
    text: input.text.trim().slice(0, 3000),
    fadl: (input.fadl || '').trim().slice(0, 600),
    source: (input.source || '').trim().slice(0, 200),
    grade: (input.grade || 'حسن').trim().slice(0, 80),
    count: safeCount,
    enabled: input.enabled !== false,
    createdBy: actorUid,
    updatedAt: now,
  };
  if (!input.id) payload.createdAt = now;

  try {
    await setDoc(doc(db, 'azkarCustom', id), payload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, input.id ? OperationType.UPDATE : OperationType.CREATE, path);
  }

  await appendAuditLog({
    actorUid,
    action: input.id ? 'UPDATE_CUSTOM_DHIKR' : 'CREATE_CUSTOM_DHIKR',
    target: path,
    summary: `${input.id ? 'تعديل' : 'إضافة'} ذكر: ${payload.title as string}`,
  });

  return id;
}

export async function deleteCustomDhikr(id: string, title: string, actorUid: string): Promise<void> {
  const path = `azkarCustom/${id}`;
  try {
    await deleteDoc(doc(db, 'azkarCustom', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
  await appendAuditLog({
    actorUid,
    action: 'DELETE_CUSTOM_DHIKR',
    target: path,
    summary: `حذف ذكر: ${title.slice(0, 80)}`,
  });
}

// ================= MISHKAH (VERTICAL REELS) =================

export function subscribeToReels(
  onData: (reels: ReelItem[]) => void
): () => void {
  const path = 'reels';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list: ReelItem[] = snap.docs.map((d) => {
        const raw = d.data() as Partial<ReelItem>;
        return {
          id: d.id,
          title: raw.title || 'مقطع من مِشكاة',
          caption: raw.caption || '',
          category: raw.category || 'recitation',
          surahNumber: typeof raw.surahNumber === 'number' ? raw.surahNumber : undefined,
          ayahRange: raw.ayahRange || undefined,
          videoUrl: raw.videoUrl || '',
          videoStoragePath: raw.videoStoragePath || undefined,
          thumbnailUrl: raw.thumbnailUrl || undefined,
          thumbnailStoragePath: raw.thumbnailStoragePath || undefined,
          durationSec: typeof raw.durationSec === 'number' ? raw.durationSec : 0,
          status: raw.status === 'draft' ? 'draft' : 'published',
          viewCount: typeof raw.viewCount === 'number' ? raw.viewCount : 0,
          likeCount: typeof raw.likeCount === 'number' ? raw.likeCount : 0,
          saveCount: typeof raw.saveCount === 'number' ? raw.saveCount : 0,
          commentCount: typeof raw.commentCount === 'number' ? raw.commentCount : 0,
          authorUid: raw.authorUid || '',
          authorName: raw.authorName || 'القارئ فريد حسين',
          authorRole: raw.authorRole === 'owner' ? 'owner' : 'reader',
          createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : 0,
          updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
        };
      });
      onData(list);
    },
    (err) => {
      console.warn('reels listener unavailable:', err.code || err.message);
      onData([]);
    }
  );
}

export async function uploadReelMediaToServer(
  file: Blob,
  fileName: string,
  _kind: 'video' | 'thumb',
  onProgress?: (pct: number) => void
): Promise<{ url: string; storagePath: string }> {
  const result = await uploadMediaFile(file, 'reels', {
    filename: fileName,
    onProgress,
    absoluteHttps: true,
  });
  return {
    url: result.url,
    storagePath: result.path,
  };
}

export async function probeVideoDurationSec(source: File | string): Promise<number> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    const isBlob = typeof source !== 'string';
    const url = isBlob ? URL.createObjectURL(source) : source;
    const cleanup = () => {
      if (isBlob) URL.revokeObjectURL(url);
      video.removeAttribute('src');
      video.load();
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve(0);
    }, 6000);
    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? Math.min(600, Math.round(video.duration)) : 0;
      cleanup();
      resolve(dur);
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      resolve(0);
    };
    video.src = url;
  });
}

export interface CreateReelInput {
  title: string;
  caption: string;
  category: ReelCategory;
  surahNumber?: number | null;
  ayahRange?: string;
  videoUrl: string;
  videoStoragePath?: string;
  thumbnailUrl?: string;
  thumbnailStoragePath?: string;
  durationSec?: number;
  status: 'published' | 'draft';
  author: UserProfile;
}

export async function createReel(input: CreateReelInput): Promise<string> {
  const now = Date.now();
  const id = `rl_${now}_${Math.random().toString(36).slice(2, 8)}`;
  const path = `reels/${id}`;
  const cleanVideoUrl = input.videoUrl.trim();
  if (!/^https:\/\/.+/i.test(cleanVideoUrl)) {
    throw new Error('يجب أن يبدأ رابط الفيديو بـ https://');
  }

  const payload: Record<string, unknown> = {
    title: input.title.trim().slice(0, 160),
    caption: input.caption.trim().slice(0, 1500),
    category: input.category,
    videoUrl: cleanVideoUrl.slice(0, 2048),
    durationSec: Math.max(0, Math.min(600, Math.round(input.durationSec || 0))),
    status: input.status,
    viewCount: 0,
    likeCount: 0,
    saveCount: 0,
    commentCount: 0,
    authorUid: input.author.uid,
    authorName: (input.author.displayName || 'القارئ فريد حسين').trim().slice(0, 120),
    authorRole: input.author.role === 'owner' ? 'owner' : 'reader',
    createdAt: now,
    updatedAt: now,
  };

  if (input.surahNumber && input.surahNumber >= 1 && input.surahNumber <= 114) {
    payload.surahNumber = Math.round(input.surahNumber);
  }
  if (input.ayahRange?.trim()) {
    payload.ayahRange = input.ayahRange.trim().slice(0, 40);
  }
  if (input.videoStoragePath) {
    payload.videoStoragePath = input.videoStoragePath.slice(0, 512);
  }
  if (input.thumbnailUrl?.trim() && /^https:\/\/.+/i.test(input.thumbnailUrl.trim())) {
    payload.thumbnailUrl = input.thumbnailUrl.trim().slice(0, 2048);
  }
  if (input.thumbnailStoragePath) {
    payload.thumbnailStoragePath = input.thumbnailStoragePath.slice(0, 512);
  }

  try {
    await setDoc(doc(db, 'reels', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }

  await appendAuditLog({
    actorUid: input.author.uid,
    action: 'CREATE_REEL',
    target: path,
    summary: `نشر مقطع جديد في مِشكاة: ${payload.title as string}`,
  });

  return id;
}

export interface UpdateReelMetadataInput {
  reelId: string;
  title: string;
  caption: string;
  category: ReelCategory;
  surahNumber?: number | null;
  ayahRange?: string;
  videoUrl: string;
  videoStoragePath?: string;
  thumbnailUrl?: string;
  thumbnailStoragePath?: string;
  durationSec?: number;
  status: 'published' | 'draft';
  actorUid: string;
}

/**
 * STRICT metadata-only update: NEVER includes viewCount, likeCount, saveCount,
 * commentCount, authorUid, or createdAt so editing a reel preserves 100% of
 * listener views, likes, saves, and comments.
 */
export async function updateReelMetadata(input: UpdateReelMetadataInput): Promise<void> {
  const path = `reels/${input.reelId}`;
  const cleanVideoUrl = input.videoUrl.trim();
  if (!/^https:\/\/.+/i.test(cleanVideoUrl)) {
    throw new Error('يجب أن يبدأ رابط الفيديو بـ https://');
  }

  const updatePayload: Record<string, unknown> = {
    title: input.title.trim().slice(0, 160),
    caption: input.caption.trim().slice(0, 1500),
    category: input.category,
    videoUrl: cleanVideoUrl.slice(0, 2048),
    durationSec: Math.max(0, Math.min(600, Math.round(input.durationSec || 0))),
    status: input.status,
    surahNumber:
      input.surahNumber && input.surahNumber >= 1 && input.surahNumber <= 114
        ? Math.round(input.surahNumber)
        : null,
    ayahRange: (input.ayahRange || '').trim().slice(0, 40) || null,
    updatedAt: Date.now(),
  };

  if (input.videoStoragePath !== undefined) {
    updatePayload.videoStoragePath = input.videoStoragePath || '';
  }
  if (input.thumbnailUrl !== undefined) {
    const cleanThumb = input.thumbnailUrl.trim();
    updatePayload.thumbnailUrl = /^https:\/\/.+/i.test(cleanThumb) ? cleanThumb.slice(0, 2048) : '';
  }
  if (input.thumbnailStoragePath !== undefined) {
    updatePayload.thumbnailStoragePath = input.thumbnailStoragePath || '';
  }

  try {
    await updateDoc(doc(db, 'reels', input.reelId), updatePayload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }

  await appendAuditLog({
    actorUid: input.actorUid,
    action: 'UPDATE_REEL_META',
    target: path,
    summary: `تعديل بيانات مقطع مِشكاة دون المساس بالتفاعلات: ${updatePayload.title as string}`,
  });
}

export async function deleteReel(reel: ReelItem, actorUid: string): Promise<void> {
  const path = `reels/${reel.id}`;
  try {
    await deleteDoc(doc(db, 'reels', reel.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }

  // Best-effort cleanup of directly uploaded server files
  if (reel.videoStoragePath) {
    await deleteMediaFile(reel.videoStoragePath).catch(() => {});
  }
  if (reel.thumbnailStoragePath) {
    await deleteMediaFile(reel.thumbnailStoragePath).catch(() => {});
  }

  await appendAuditLog({
    actorUid,
    action: 'DELETE_REEL',
    target: path,
    summary: `حذف مقطع من مِشكاة: ${reel.title}`,
  });
}

export async function incrementReelView(reelId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'reels', reelId), {
      viewCount: increment(1),
    });
  } catch {
    // Non-blocking when offline
  }
}

export async function fetchUserReelInteractionFlags(
  reelIds: string[],
  userId: string
): Promise<{ likedIds: Set<string>; savedIds: Set<string> }> {
  const likedIds = new Set<string>();
  const savedIds = new Set<string>();
  if (!userId || reelIds.length === 0) return { likedIds, savedIds };

  // Bounded checks for visible feed (<= 40 reels)
  const slice = reelIds.slice(0, 40);
  await Promise.all(
    slice.map(async (id) => {
      try {
        const [likeSnap, saveSnap] = await Promise.all([
          getDoc(doc(db, 'reels', id, 'likes', userId)),
          getDoc(doc(db, 'reels', id, 'saves', userId)),
        ]);
        if (likeSnap.exists()) likedIds.add(id);
        if (saveSnap.exists()) savedIds.add(id);
      } catch {
        // ignore single-item failures
      }
    })
  );
  return { likedIds, savedIds };
}

export async function toggleReelLike(reelId: string, userId: string): Promise<boolean> {
  const reelRef = doc(db, 'reels', reelId);
  const likeRef = doc(db, 'reels', reelId, 'likes', userId);
  try {
    return await runTransaction(db, async (tx) => {
      const likeSnap = await tx.get(likeRef);
      if (likeSnap.exists()) {
        tx.delete(likeRef);
        tx.update(reelRef, { likeCount: increment(-1) });
        return false;
      }
      tx.set(likeRef, { userId, createdAt: Date.now() });
      tx.update(reelRef, { likeCount: increment(1) });
      return true;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `reels/${reelId}/likes/${userId}`);
    throw err;
  }
}

export async function toggleReelSave(reelId: string, userId: string): Promise<boolean> {
  const reelRef = doc(db, 'reels', reelId);
  const saveRef = doc(db, 'reels', reelId, 'saves', userId);
  try {
    return await runTransaction(db, async (tx) => {
      const saveSnap = await tx.get(saveRef);
      if (saveSnap.exists()) {
        tx.delete(saveRef);
        tx.update(reelRef, { saveCount: increment(-1) });
        return false;
      }
      tx.set(saveRef, { userId, createdAt: Date.now() });
      tx.update(reelRef, { saveCount: increment(1) });
      return true;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `reels/${reelId}/saves/${userId}`);
    throw err;
  }
}

export function subscribeToReelComments(
  reelId: string,
  onData: (comments: ReelComment[]) => void
): () => void {
  const path = `reels/${reelId}/comments`;
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const list: ReelComment[] = snap.docs.map((d) => {
        const raw = d.data() as Omit<ReelComment, 'id'>;
        return {
          ...raw,
          id: d.id,
        };
      });
      onData(list);
    },
    (err) => {
      console.warn('reel comments listener unavailable:', err.code || err.message);
      onData([]);
    }
  );
}

export async function addReelComment(
  reelId: string,
  text: string,
  author: UserProfile
): Promise<string> {
  const cleanText = text.trim().slice(0, 600);
  if (!cleanText) throw new Error('اكتب تعليقًا أولًا.');
  const commentId = `cm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const reelRef = doc(db, 'reels', reelId);
  const commentRef = doc(db, 'reels', reelId, 'comments', commentId);

  try {
    await runTransaction(db, async (tx) => {
      const reelSnap = await tx.get(reelRef);
      if (!reelSnap.exists()) throw new Error('المقطع غير موجود.');
      tx.set(commentRef, {
        authorUid: author.uid,
        authorName: (author.displayName || author.email?.split('@')[0] || 'مستمع كريم').trim().slice(0, 120),
        authorPhotoURL: author.photoURL || null,
        authorRole: author.role || 'listener',
        text: cleanText,
        createdAt: Date.now(),
      });
      tx.update(reelRef, { commentCount: increment(1) });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reels/${reelId}/comments/${commentId}`);
  }
  return commentId;
}

export async function deleteReelComment(reelId: string, commentId: string): Promise<void> {
  const reelRef = doc(db, 'reels', reelId);
  const commentRef = doc(db, 'reels', reelId, 'comments', commentId);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(commentRef);
      if (!snap.exists()) return;
      tx.delete(commentRef);
      tx.update(reelRef, { commentCount: increment(-1) });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `reels/${reelId}/comments/${commentId}`);
  }
}

export async function fetchSavedReelsCount(userId: string): Promise<number> {
  if (!userId) return 0;
  try {
    const snap = await getDocs(query(collection(db, 'reels'), limit(50)));
    const { savedIds } = await fetchUserReelInteractionFlags(
      snap.docs.map((d) => d.id),
      userId
    );
    return savedIds.size;
  } catch {
    return 0;
  }
}


