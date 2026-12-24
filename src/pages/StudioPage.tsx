import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Cloud,
  CloudOff,
  Edit3,
  ExternalLink,
  FileAudio,
  FolderOpen,
  Loader2,
  RefreshCw,
  Send,
  Sliders,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Recitation, ReciterProfile } from '../types';
import { SURAHS_META, getSurahMeta } from '../data/quranData';
import {
  addDoc,
  cacheReciterProfile,
  collection,
  db,
  saveReciterProfile,
} from '../services/firebase';
import { formatMediaUploadError } from '../services/mediaUpload';
import { isFirestoreAudioUrl } from '../services/firestoreAudioStore';
import {
  connectGoogleDrive,
  deleteGoogleDriveFile,
  disconnectGoogleDrive,
  isGoogleDriveAudio,
  listGoogleDriveRecitationFiles,
  subscribeGoogleDriveConnection,
  type GoogleDriveConnectionState,
  type GoogleDriveFileItem,
} from '../services/googleDriveStore';
import {
  createStudioRecitation,
  probeRemoteAudioDurationSec,
  resolveVerifiedDurationSec,
  safeDeleteRecitation,
  safeReplaceRecitationAudio,
  updateRecitationMetadata,
  type StudioAudioStorageTarget,
  type StudioAudioUploadProgress,
} from '../services/studioActions';
import { computeBlobSha256 } from '../utils/quranSync';
import { formatArabicClock, toArabicDigits } from '../utils/arabicNumbers';
import { ReciterImageEditor } from '../components/ReciterImageEditor';
import { ContentStudioManager } from '../components/ContentStudioManager';
import {
  Button,
  EmptyState,
  IconButton,
  ListGroup,
  ScreenHeader,
  Segmented,
  Sheet,
  Surface,
} from '../design/ui';
import { usePlayerStore, useUiStore, useUserDataStore } from '../stores';

type StudioTab = 'catalog' | 'upload' | 'content' | 'profile' | 'notify';
type CoverageFilter = 'all' | 'published' | 'needs_review' | 'draft' | 'missing';

export const StudioPage: React.FC = () => {
  const navigate = useNavigate();

  const user = useUserDataStore((s) => s.user);
  const settings = useUserDataStore((s) => s.settings);
  const recitations = usePlayerStore((s) => s.recitations);
  const reciterProfile = usePlayerStore((s) => s.reciterProfile);
  const setReciterProfile = usePlayerStore((s) => s.setReciterProfile);
  const showToast = useUiStore((s) => s.showToast);

  const isAuthorized = user?.role === 'owner' || user?.role === 'reader';

  const [tab, setTab] = useState<StudioTab>('catalog');
  const [coverageFilter, setCoverageFilter] = useState<CoverageFilter>('all');

  // Google Drive connection & live file list state (token lives in memory only)
  const [driveState, setDriveState] = useState<GoogleDriveConnectionState>({
    connected: false,
    email: null,
  });
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [driveFilesOpen, setDriveFilesOpen] = useState(false);
  const [driveFilesLoading, setDriveFilesLoading] = useState(false);
  const [driveFiles, setDriveFiles] = useState<GoogleDriveFileItem[]>([]);
  const [driveFilesError, setDriveFilesError] = useState<string | null>(null);
  const [driveDeleteTarget, setDriveDeleteTarget] = useState<GoogleDriveFileItem | null>(null);
  const [deletingDriveFile, setDeletingDriveFile] = useState(false);

  // Upload state (Google Drive or Free Direct Firestore)
  const [storageTarget, setStorageTarget] = useState<StudioAudioStorageTarget>('firestore');
  const [surahQuery, setSurahQuery] = useState('');
  const [selectedSurah, setSelectedSurah] = useState<number>(1);
  const [rewaya, setRewaya] = useState('حفص عن عاصم');
  const [uploadStatus, setUploadStatus] = useState<'published' | 'needs_review' | 'draft'>('published');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [directAudioUrl, setDirectAudioUrl] = useState('');
  const [showUrlFallback, setShowUrlFallback] = useState(false);
  const [durationSec, setDurationSec] = useState<number | null>(null);
  const [sha256, setSha256] = useState('');
  const [analyzingFile, setAnalyzingFile] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState<number>(0);
  const [uploadDetail, setUploadDetail] = useState<StudioAudioUploadProgress | null>(null);
  const [lastUploadedId, setLastUploadedId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Selected recitation sheets (Edit / Replace / Delete)
  const [editTarget, setEditTarget] = useState<Recitation | null>(null);
  const [editRewaya, setEditRewaya] = useState('');
  const [editStatus, setEditStatus] = useState<'published' | 'needs_review' | 'draft'>('published');
  const [savingMeta, setSavingMeta] = useState(false);

  const [replaceTarget, setReplaceTarget] = useState<Recitation | null>(null);
  const [replaceStorageTarget, setReplaceStorageTarget] =
    useState<StudioAudioStorageTarget>('firestore');
  const [replaceConfirmOpen, setReplaceConfirmOpen] = useState(false);
  const [replaceFile, setReplaceFile] = useState<File | null>(null);
  const [replaceUrl, setReplaceUrl] = useState('');
  const [replaceDurationSec, setReplaceDurationSec] = useState<number | null>(null);
  const [replaceSha256, setReplaceSha256] = useState('');
  const [analyzingReplace, setAnalyzingReplace] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [replacePct, setReplacePct] = useState<number>(0);
  const [replaceDetail, setReplaceDetail] = useState<StudioAudioUploadProgress | null>(null);
  const [replaceError, setReplaceError] = useState<string | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<Recitation | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Reciter Profile form
  const [profileName, setProfileName] = useState(reciterProfile.name);
  const [profileBio, setProfileBio] = useState(reciterProfile.bio);
  const [profileAvatarUrl, setProfileAvatarUrl] = useState(reciterProfile.avatarUrl);
  const [focalX, setFocalX] = useState(reciterProfile.portraitFocalPoint?.x ?? 50);
  const [focalY, setFocalY] = useState(reciterProfile.portraitFocalPoint?.y ?? 20);
  const [youtube, setYoutube] = useState(reciterProfile.socialLinks.youtube || '');
  const [telegram, setTelegram] = useState(reciterProfile.socialLinks.telegram || '');
  const [whatsapp, setWhatsapp] = useState(reciterProfile.socialLinks.whatsapp || '');
  const [instagram, setInstagram] = useState(reciterProfile.socialLinks.instagram || '');
  const [facebook, setFacebook] = useState(reciterProfile.socialLinks.facebook || '');
  const [xLink, setXLink] = useState(reciterProfile.socialLinks.x || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Notification Broadcast form
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [sendingNotif, setSendingNotif] = useState(false);

  useEffect(() => {
    setProfileName(reciterProfile.name);
    setProfileBio(reciterProfile.bio);
    setProfileAvatarUrl(reciterProfile.avatarUrl);
    setFocalX(reciterProfile.portraitFocalPoint?.x ?? 50);
    setFocalY(reciterProfile.portraitFocalPoint?.y ?? 20);
    setYoutube(reciterProfile.socialLinks.youtube || '');
    setTelegram(reciterProfile.socialLinks.telegram || '');
    setWhatsapp(reciterProfile.socialLinks.whatsapp || '');
    setInstagram(reciterProfile.socialLinks.instagram || '');
    setFacebook(reciterProfile.socialLinks.facebook || '');
    setXLink(reciterProfile.socialLinks.x || '');
  }, [reciterProfile]);

  useEffect(() => {
    return subscribeGoogleDriveConnection((state) => {
      setDriveState(state);
      if (state.connected) {
        setDriveError(null);
      }
    });
  }, []);

  const recitationBySurah = useMemo(() => {
    const map = new Map<number, Recitation>();
    for (const r of recitations) {
      if (!map.has(r.surahNumber)) {
        map.set(r.surahNumber, r);
      }
    }
    return map;
  }, [recitations]);

  const totalListens = useMemo(
    () => recitations.reduce((sum, r) => sum + (r.listenCount || 0), 0),
    [recitations]
  );

  const syncedCount = useMemo(
    () =>
      recitations.filter(
        (r) => r.timing && r.timing.segments.length > 0 && r.timing.timingMode !== 'none'
      ).length,
    [recitations]
  );

  const coverageCells = useMemo(() => {
    return SURAHS_META.map((meta) => {
      const rec = recitationBySurah.get(meta.number) || null;
      const status: CoverageFilter = rec ? rec.status || 'published' : 'missing';
      return { meta, rec, status };
    }).filter((cell) => (coverageFilter === 'all' ? true : cell.status === coverageFilter));
  }, [recitationBySurah, coverageFilter]);

  const filteredWizardSurahs = useMemo(() => {
    const q = surahQuery.trim();
    if (!q) return SURAHS_META.slice(0, 12);
    return SURAHS_META.filter(
      (s) => s.name.includes(q) || String(s.number) === q
    ).slice(0, 12);
  }, [surahQuery]);

  if (!isAuthorized || !user) {
    return (
      <div className="min-h-dvh flex flex-col">
        <ScreenHeader title="الاستوديو (لوحة القارئ)" backTo="/more" />
        <div className="max-w-lg mx-auto px-4 py-12 w-full">
          <EmptyState
            icon={<AlertCircle className="w-7 h-7 text-[var(--danger)]" />}
            title="لوحة الاستوديو مخصصة للقارئ المعتمد"
            description="يتطلب الدخول إلى استوديو رفع التلاوات وضبط التزامن صلاحية قارئ معتمد."
            actionLabel="العودة للمزيد"
            onAction={() => navigate('/more')}
          />
        </div>
      </div>
    );
  }

  const formatFileMb = (bytes: number) => {
    const mb = bytes / (1024 * 1024);
    return `${toArabicDigits(mb.toFixed(1), settings.digitsMode)} م.ب`;
  };

  const probeAudioFileFast = async (
    file: File,
    onDone: (res: { duration: number | null; hash: string }) => void
  ) => {
    let dur: number | null = null;
    try {
      const objUrl = URL.createObjectURL(file);
      dur = resolveVerifiedDurationSec(await probeRemoteAudioDurationSec(objUrl));
      URL.revokeObjectURL(objUrl);
    } catch {
      dur = null;
    }
    const hash = await computeBlobSha256(file).catch(() => '');
    onDone({ duration: dur, hash });
  };

  const handlePickUploadFile = async (file?: File) => {
    if (!file) return;
    setSelectedFile(file);
    setDirectAudioUrl('');
    setUploadError(null);
    setLastUploadedId(null);
    setAnalyzingFile(true);
    await probeAudioFileFast(file, ({ duration, hash }) => {
      setDurationSec(duration);
      setSha256(hash);
      setAnalyzingFile(false);
      if (!duration) {
        setUploadError('تعذر قياس مدة الملف الصوتي. تأكد من سلامة ترميز الملف (MP3 أو M4A أو OGG).');
      }
    });
  };

  const handleProbeDirectUrl = async () => {
    const trimmed = directAudioUrl.trim();
    if (!/^https?:\/\/.+/i.test(trimmed)) {
      setUploadError('يرجى إدخال رابط يبدأ بـ https:// أو http://');
      return;
    }
    setUploadError(null);
    setAnalyzingFile(true);
    const dur = await probeRemoteAudioDurationSec(trimmed);
    setDurationSec(dur);
    setAnalyzingFile(false);
    if (!dur) {
      setUploadError('تعذر فحص مدة الرابط مباشرة (تحقق من CORS أو صلاحية الرابط).');
    }
  };

  const handleResetUpload = () => {
    setSelectedFile(null);
    setDirectAudioUrl('');
    setShowUrlFallback(false);
    setDurationSec(null);
    setSha256('');
    setUploadError(null);
    setUploadPct(0);
    setUploadDetail(null);
    setLastUploadedId(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleConnectDrive = async () => {
    setConnectingDrive(true);
    setDriveError(null);
    try {
      const next = await connectGoogleDrive();
      setDriveState(next);
      setStorageTarget('gdrive');
      showToast('تم ربط حسابك في Google Drive بنجاح.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر ربط Google Drive حاليًا.';
      setDriveError(msg);
      showToast(msg, 'danger');
    } finally {
      setConnectingDrive(false);
    }
  };

  const handleDisconnectDrive = () => {
    disconnectGoogleDrive();
    setDriveFiles([]);
    setDriveFilesOpen(false);
    setDriveFilesError(null);
    setStorageTarget('firestore');
    showToast('تم فصل جلسة Google Drive مؤقتًا.', 'info');
  };

  const handleLoadDriveFiles = async () => {
    setDriveFilesOpen(true);
    setDriveFilesLoading(true);
    setDriveFilesError(null);
    try {
      const items = await listGoogleDriveRecitationFiles();
      setDriveFiles(items);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذّر قراءة ملفات Google Drive.';
      setDriveFilesError(msg);
    } finally {
      setDriveFilesLoading(false);
    }
  };

  const handleConfirmDeleteDriveFile = async () => {
    if (!driveDeleteTarget) return;
    setDeletingDriveFile(true);
    try {
      await deleteGoogleDriveFile(driveDeleteTarget.id);
      setDriveFiles((prev) => prev.filter((item) => item.id !== driveDeleteTarget.id));
      showToast(`تم حذف «${driveDeleteTarget.name}» من Google Drive.`, 'success');
      setDriveDeleteTarget(null);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'تعذّر حذف الملف من Google Drive.',
        'danger'
      );
    } finally {
      setDeletingDriveFile(false);
    }
  };

  const handlePublishUpload = async () => {
    if (selectedFile && storageTarget === 'gdrive' && !driveState.connected) {
      setUploadError('يرجى ربط حساب Google Drive أولًا، أو التبديل إلى «رفع مباشر مجاني».');
      return;
    }
    setUploading(true);
    setUploadError(null);
    setUploadPct(1);
    setUploadDetail(null);
    try {
      const id = await createStudioRecitation({
        surahNumber: selectedSurah,
        rewaya,
        status: uploadStatus,
        file: selectedFile,
        directUrl: directAudioUrl,
        storageTarget,
        measuredDurationSec: durationSec,
        waveformPeaks: [],
        sha256,
        actorUid: user.uid,
        onProgress: (pct, detail) => {
          setUploadPct(pct);
          if (detail) setUploadDetail(detail);
        },
      });
      setUploadPct(100);
      setLastUploadedId(id);
      showToast(
        storageTarget === 'gdrive' && selectedFile
          ? `تم رفع سورة ${getSurahMeta(selectedSurah).name} إلى Google Drive (١٠٠٪) وإتاحتها للمستمعين.`
          : `تم رفع سورة ${getSurahMeta(selectedSurah).name} (١٠٠٪) وإتاحتها للمستمعين.`,
        'success'
      );
    } catch (err) {
      setUploadError(formatMediaUploadError(err, 'audio'));
    } finally {
      setUploading(false);
    }
  };

  const openEditSheet = (rec: Recitation) => {
    setEditTarget(rec);
    setEditRewaya(rec.rewaya || 'حفص عن عاصم');
    setEditStatus(rec.status || 'published');
  };

  const handleSaveMetadata = async () => {
    if (!editTarget) return;
    setSavingMeta(true);
    try {
      await updateRecitationMetadata({
        recitationId: editTarget.id,
        surahName: editTarget.surahName,
        rewaya: editRewaya,
        status: editStatus,
        actorUid: user.uid,
      });
      showToast(`تم تحديث بيانات ${editTarget.surahName}`, 'success');
      setEditTarget(null);
    } catch {
      showToast('تعذر حفظ تعديلات التلاوة', 'danger');
    } finally {
      setSavingMeta(false);
    }
  };

  const openReplaceSheet = (rec: Recitation) => {
    const isDriveRec = isGoogleDriveAudio(rec.storagePath || rec.audioUrl);
    setReplaceTarget(rec);
    setReplaceStorageTarget(isDriveRec || driveState.connected ? 'gdrive' : 'firestore');
    setReplaceConfirmOpen(false);
    setReplaceFile(null);
    setReplaceUrl('');
    setReplaceDurationSec(null);
    setReplaceSha256('');
    setReplacePct(0);
    setReplaceDetail(null);
    setReplaceError(null);
  };

  const handlePickReplaceFile = async (file?: File) => {
    if (!file) return;
    setReplaceFile(file);
    setReplaceUrl('');
    setReplaceError(null);
    setAnalyzingReplace(true);
    await probeAudioFileFast(file, ({ duration, hash }) => {
      setReplaceDurationSec(duration);
      setReplaceSha256(hash);
      setAnalyzingReplace(false);
      if (!duration) {
        setReplaceError('تعذر تحديد مدة الملف البديل.');
      }
    });
  };

  const handleRequestReplace = () => {
    if (!replaceTarget) return;
    const isOldDrive = isGoogleDriveAudio(replaceTarget.storagePath || replaceTarget.audioUrl);
    const usesDrive = Boolean(replaceFile && replaceStorageTarget === 'gdrive') || isOldDrive;
    if (usesDrive && !driveState.connected) {
      setReplaceError('يرجى ربط حساب Google Drive أولًا لاستبدال الملف أو حذفه من حسابك.');
      return;
    }
    if (usesDrive && !replaceConfirmOpen) {
      setReplaceConfirmOpen(true);
      return;
    }
    void handleConfirmReplace();
  };

  const handleConfirmReplace = async () => {
    if (!replaceTarget) return;
    setReplaceConfirmOpen(false);
    setReplacing(true);
    setReplaceError(null);
    setReplacePct(1);
    setReplaceDetail(null);
    try {
      const res = await safeReplaceRecitationAudio({
        recitation: replaceTarget,
        file: replaceFile,
        directUrl: replaceUrl,
        storageTarget: replaceStorageTarget,
        measuredDurationSec: replaceDurationSec,
        waveformPeaks: [],
        sha256: replaceSha256,
        actorUid: user.uid,
        onProgress: (pct, detail) => {
          setReplacePct(pct);
          if (detail) setReplaceDetail(detail);
        },
      });
      setReplacePct(100);
      if (res.warning) {
        showToast(res.warning, 'warning');
      } else {
        showToast(`تم استبدال صوت ${replaceTarget.surahName} بنجاح (١٠٠٪).`, 'success');
      }
      setReplaceTarget(null);
    } catch (err) {
      setReplaceError(formatMediaUploadError(err, 'audio'));
    } finally {
      setReplacing(false);
    }
  };

  const handleConfirmDelete = async (skipDriveDelete = false) => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await safeDeleteRecitation({
        recitation: deleteTarget,
        actorUid: user.uid,
        skipDriveDelete,
      });
      showToast(
        skipDriveDelete
          ? `تم حذف سجل ${deleteTarget.surahName} من التطبيق مع إبقاء الملف في Google Drive.`
          : `تم حذف ${deleteTarget.surahName} بأمان.`,
        'info'
      );
      setDeleteTarget(null);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'تعذر حذف التلاوة.',
        'danger'
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    const updated: ReciterProfile = {
      name: profileName.trim() || reciterProfile.name,
      bio: profileBio.trim() || reciterProfile.bio,
      avatarUrl: profileAvatarUrl || reciterProfile.avatarUrl,
      portraitFocalPoint: { x: focalX, y: focalY },
      socialLinks: {
        ...(youtube.trim() && { youtube: youtube.trim() }),
        ...(telegram.trim() && { telegram: telegram.trim() }),
        ...(whatsapp.trim() && { whatsapp: whatsapp.trim() }),
        ...(instagram.trim() && { instagram: instagram.trim() }),
        ...(facebook.trim() && { facebook: facebook.trim() }),
        ...(xLink.trim() && { x: xLink.trim() }),
      },
    };
    setReciterProfile(updated);
    cacheReciterProfile(updated);
    try {
      await saveReciterProfile(updated, user.uid);
      showToast('تم حفظ صورة وسيرة القارئ وبؤرة التلاشي في السحابة بنجاح.', 'success');
    } catch {
      showToast(
        'تم الحفظ محليًا على هذا الجهاز، لكن السحابة رفضت التحديث حتى تُنشر قواعد Firestore.',
        'warning'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifMessage.trim()) return;
    setSendingNotif(true);
    try {
      await addDoc(collection(db, 'notifications'), {
        title: notifTitle.trim(),
        message: notifMessage.trim(),
        senderId: user.uid,
        createdAt: Date.now(),
      });
      setNotifTitle('');
      setNotifMessage('');
      showToast('تم إرسال الإشعار للمتابعين بنجاح.', 'success');
    } catch {
      showToast('تعذر إرسال الإشعار، تحقق من الصلاحيات.', 'danger');
    } finally {
      setSendingNotif(false);
    }
  };

  const selectedSurahMeta = getSurahMeta(selectedSurah);
  const canSendUpload = Boolean(
    !uploading &&
      !analyzingFile &&
      ((selectedFile &&
        Boolean(durationSec) &&
        (storageTarget !== 'gdrive' || driveState.connected)) ||
        /^https?:\/\/.+/i.test(directAudioUrl.trim()))
  );

  const renderGoogleSignInButton = (label: string) => (
    <button
      type="button"
      disabled={connectingDrive}
      onClick={handleConnectDrive}
      className="gsi-material-button inline-flex items-center justify-center gap-2.5 px-4 min-h-[42px] rounded-sm border border-[var(--line-strong)] bg-white text-[#1f1f1f] text-sm font-medium cursor-pointer hover:bg-[#f7f8f8] transition-colors disabled:opacity-60"
    >
      {connectingDrive ? (
        <Loader2 className="w-4 h-4 animate-spin text-[#4285F4]" />
      ) : (
        <svg viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
        </svg>
      )}
      <span>{connectingDrive ? 'جاري الربط...' : label}</span>
    </button>
  );

  const renderDriveConnectionCard = () => (
    <Surface variant="inset" padding="md" className="space-y-3 border border-[var(--line)]">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          {driveState.connected ? (
            <Cloud className="w-5 h-5 text-[var(--primary)] shrink-0 mt-0.5" />
          ) : (
            <CloudOff className="w-5 h-5 text-[var(--ink-2)] shrink-0 mt-0.5" />
          )}
          <div className="min-w-0">
            <div className="text-sm font-bold text-[var(--ink)]">
              {driveState.connected ? 'حساب Google Drive متصل' : 'ربط Google Drive لتخزين التلاوات'}
            </div>
            <div className="text-xs text-[var(--ink-2)] mt-0.5">
              {driveState.connected
                ? `متصل بالحساب: ${driveState.email || 'Google Account'} · رفع واستبدال وحذف مباشر على مساحتك المجانية.`
                : 'اربط حسابك في Google Drive لرفع واستبدال وحذف ملفات التلاوات الصوتية مباشرة على مساحتك المجانية (١٥ جيجابايت).'}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {driveState.connected ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                icon={<FolderOpen className="w-4 h-4" />}
                onClick={handleLoadDriveFiles}
              >
                ملفات Drive
              </Button>
              <Button variant="ghost" size="sm" onClick={handleDisconnectDrive}>
                فصل
              </Button>
            </>
          ) : (
            renderGoogleSignInButton('تسجيل الدخول وربط Google Drive')
          )}
        </div>
      </div>

      {driveError && (
        <div className="text-xs text-[var(--danger)] font-semibold flex items-start gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{driveError}</span>
        </div>
      )}
    </Surface>
  );

  return (
    <div className="min-h-dvh flex flex-col w-full max-w-full overflow-x-clip">
      <ScreenHeader title="استوديو القارئ" backTo="/more" />

      <div className="max-w-4xl w-full min-w-0 mx-auto px-4 py-4 space-y-5 overflow-x-clip">
        <Segmented
          fullWidth
          ariaLabel="أقسام الاستوديو"
          value={tab}
          onChange={(v) => setTab(v)}
          options={[
            { value: 'catalog', label: 'السجل' },
            { value: 'upload', label: 'رفع سورة' },
            { value: 'content', label: 'مِشكاة والأذكار' },
            { value: 'profile', label: 'السيرة' },
            { value: 'notify', label: 'تنبيه' },
          ]}
        />

        {tab === 'content' && <ContentStudioManager />}

        {tab === 'catalog' && (
          <div className="space-y-5">
            {/* Real Metrics Strip */}
            <div className="grid grid-cols-3 gap-2.5">
              <Surface variant="inset" padding="sm" className="text-center space-y-0.5">
                <div className="font-amiri text-xl font-bold text-[var(--primary)]">
                  {toArabicDigits(recitationBySurah.size, settings.digitsMode)} / ١١٤
                </div>
                <div className="text-xs text-[var(--ink-2)]">تغطية السور</div>
              </Surface>
              <Surface variant="inset" padding="sm" className="text-center space-y-0.5">
                <div className="font-amiri text-xl font-bold text-[var(--gold)]">
                  {toArabicDigits(syncedCount, settings.digitsMode)}
                </div>
                <div className="text-xs text-[var(--ink-2)]">تزامن يدوي</div>
              </Surface>
              <Surface variant="inset" padding="sm" className="text-center space-y-0.5">
                <div className="font-amiri text-xl font-bold text-[var(--primary)]">
                  {toArabicDigits(totalListens, settings.digitsMode)}
                </div>
                <div className="text-xs text-[var(--ink-2)]">استماع</div>
              </Surface>
            </div>

            {/* 114-Surah Coverage Grid */}
            <Surface variant="default" padding="md" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-amiri text-base font-bold text-[var(--ink)]">
                  خريطة المصحف (١١٤ سورة)
                </h2>
                <Segmented
                  ariaLabel="تصفية خريطة السور"
                  value={coverageFilter}
                  onChange={setCoverageFilter}
                  options={[
                    { value: 'all', label: 'الكل' },
                    { value: 'published', label: 'منشورة' },
                    { value: 'needs_review', label: 'مراجعة' },
                    { value: 'missing', label: 'مفقودة' },
                  ]}
                />
              </div>

              <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5">
                {coverageCells.map(({ meta, rec, status }) => {
                  const statusClass =
                    status === 'published'
                      ? 'bg-[var(--primary-tint)] border-[var(--primary)] text-[var(--primary)]'
                      : status === 'needs_review'
                        ? 'bg-[var(--warning-tint)] border-[var(--warning)] text-[var(--warning)]'
                        : status === 'draft'
                          ? 'bg-[var(--surface-2)] border-[var(--line-strong)] text-[var(--ink-2)]'
                          : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink-2)]';
                  return (
                    <button
                      key={meta.number}
                      type="button"
                      title={`سورة ${meta.name}`}
                      onClick={() => {
                        if (rec) {
                          openEditSheet(rec);
                        } else {
                          handleResetUpload();
                          setSelectedSurah(meta.number);
                          setTab('upload');
                        }
                      }}
                      className={`min-h-[38px] px-1 rounded-sm border text-xs font-semibold flex items-center justify-center cursor-pointer transition-colors ${statusClass}`}
                    >
                      {toArabicDigits(meta.number, settings.digitsMode)}
                    </button>
                  );
                })}
              </div>
            </Surface>

            {/* Uploaded Recitations List */}
            {renderDriveConnectionCard()}
            {recitations.length === 0 ? (
              <EmptyState
                icon={<Upload className="w-6 h-6" />}
                title="لا توجد تلاوات مرفوعة بعد"
                description="ابدأ برفع أول تلاوة مباشرة على Google Drive أو عبر الرفع المباشر المجاني."
                actionLabel="بدء رفع تلاوة"
                onAction={() => setTab('upload')}
              />
            ) : (
              <ListGroup title={`التلاوات المتاحة (${toArabicDigits(recitations.length, settings.digitsMode)})`}>
                {recitations.map((rec) => {
                  const synced = Boolean(
                    rec.timing && rec.timing.segments.length > 0 && rec.timing.timingMode !== 'none'
                  );
                  const sourceLabel = rec.isBundled
                    ? 'مضمّنة بالتطبيق'
                    : isGoogleDriveAudio(rec.storagePath || rec.audioUrl)
                      ? 'Google Drive'
                      : isFirestoreAudioUrl(rec.audioUrl)
                        ? 'رفع مباشر مجاني'
                        : 'رابط مباشر';
                  const statusLabel =
                    rec.status === 'draft'
                      ? 'مسودة'
                      : rec.status === 'needs_review'
                        ? 'مراجعة'
                        : 'منشورة';
                  return (
                    <div
                      key={rec.id}
                      className="w-full min-w-0 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1 text-start">
                        <div className="text-sm font-semibold text-[var(--ink)] truncate">
                          سورة {rec.surahName.replace(/^سورة\s+/, '')} · {rec.rewaya}
                        </div>
                        <div className="text-xs text-[var(--ink-2)] truncate mt-0.5 tabular-nums">
                          {formatArabicClock(rec.duration, settings.digitsMode)} · {statusLabel} ·{' '}
                          {sourceLabel} · {synced ? 'تزامن يدوي محفوظ' : 'بلا تزامن'}
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-1 shrink-0 flex-wrap">
                        <IconButton
                          label="ضبط التزامن يدوياً"
                          variant="surface"
                          onClick={() => navigate(`/studio/sync/${rec.id}`)}
                        >
                          <Sliders className="w-4 h-4 text-[var(--primary)]" />
                        </IconButton>
                        {!rec.isBundled ? (
                          <>
                            <IconButton
                              label="تعديل البيانات"
                              variant="ghost"
                              onClick={() => openEditSheet(rec)}
                            >
                              <Edit3 className="w-4 h-4" />
                            </IconButton>
                            <IconButton
                              label="استبدال الصوت"
                              variant="ghost"
                              onClick={() => openReplaceSheet(rec)}
                            >
                              <RefreshCw className="w-4 h-4" />
                            </IconButton>
                            <IconButton
                              label="حذف"
                              variant="ghost"
                              onClick={() => setDeleteTarget(rec)}
                              className="text-[var(--danger)]"
                            >
                              <Trash2 className="w-4 h-4" />
                            </IconButton>
                          </>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              handleResetUpload();
                              setSelectedSurah(rec.surahNumber);
                              setTab('upload');
                            }}
                          >
                            نسخة بديلة
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </ListGroup>
            )}
          </div>
        )}

        {tab === 'upload' && (
          <div className="space-y-4 w-full max-w-full min-w-0">
            <Surface
              variant="elevated"
              padding="lg"
              className="space-y-4 w-full max-w-full min-w-0 overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <h2 className="font-amiri text-lg font-bold text-[var(--primary)]">
                    رفع وإرسال سورة مباشرة
                  </h2>
                  <p className="text-xs text-[var(--ink-2)] mt-0.5">
                    اختر التخزين على حسابك في Google Drive (الأسرع والأكبر سعة) أو الرفع المباشر المجاني. التزامن يُضبط يدويًا فقط لاحقًا عند رغبتك.
                  </p>
                </div>
                {(selectedFile || directAudioUrl || lastUploadedId) && !uploading && (
                  <Button variant="ghost" size="sm" onClick={handleResetUpload}>
                    مسح
                  </Button>
                )}
              </div>

              {renderDriveConnectionCard()}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-[var(--ink-2)]">
                  مكان حفظ الملف الصوتي
                </label>
                <Segmented
                  fullWidth
                  ariaLabel="مكان حفظ الملف الصوتي"
                  value={storageTarget}
                  onChange={setStorageTarget}
                  options={[
                    { value: 'gdrive', label: 'Google Drive' },
                    { value: 'firestore', label: 'رفع مباشر مجاني' },
                  ]}
                />
                {storageTarget === 'gdrive' && !driveState.connected && (
                  <p className="text-xs text-[var(--warning)] font-semibold">
                    اربط حساب Google Drive من البطاقة بالأعلى قبل الضغط على الرفع، أو بدّل إلى «رفع مباشر مجاني».
                  </p>
                )}
              </div>

              {uploadError && (
                <Surface
                  variant="default"
                  padding="sm"
                  className="bg-[var(--danger-tint)] border-[var(--danger)] text-[var(--danger)] text-xs font-semibold flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{uploadError}</span>
                </Surface>
              )}

              {lastUploadedId ? (
                <Surface
                  variant="inset"
                  padding="lg"
                  className="bg-[var(--success-tint)] border-[var(--success)] space-y-3 text-center"
                >
                  <CheckCircle2 className="w-8 h-8 text-[var(--success)] mx-auto" />
                  <div className="text-base font-bold text-[var(--ink)]">
                    تم رفع ١٠٠٪ من سورة {selectedSurahMeta.name} بنجاح
                  </div>
                  <p className="text-xs text-[var(--ink-2)]">
                    التلاوة متاحة الآن للمستمعين فورًا، ويمكنك تعديلها أو استبدالها أو حذفها في أي وقت.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    <Button
                      variant="primary"
                      onClick={() => {
                        handleResetUpload();
                        setTab('catalog');
                      }}
                    >
                      عرض في السجل
                    </Button>
                    <Button
                      variant="secondary"
                      icon={<Sliders className="w-4 h-4" />}
                      onClick={() => navigate(`/studio/sync/${lastUploadedId}`)}
                    >
                      ضبط التزامن يدوياً
                    </Button>
                    <Button variant="ghost" onClick={handleResetUpload}>
                      رفع سورة أخرى
                    </Button>
                  </div>
                </Surface>
              ) : (
                <div className="space-y-4">
                  {/* 1. Pick Surah */}
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="text-xs font-semibold text-[var(--ink-2)]">
                        السورة المختارة
                      </label>
                      <span className="text-xs font-bold text-[var(--primary)]">
                        {toArabicDigits(selectedSurahMeta.number, settings.digitsMode)}. سورة {selectedSurahMeta.name}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={surahQuery}
                      onChange={(e) => setSurahQuery(e.target.value)}
                      disabled={uploading}
                      placeholder="ابحث باسم السورة أو رقمها..."
                      className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
                    />
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2 max-h-[196px] overflow-y-auto p-0.5">
                      {filteredWizardSurahs.map((s) => {
                        const active = s.number === selectedSurah;
                        return (
                          <button
                            key={s.number}
                            type="button"
                            disabled={uploading}
                            onClick={() => setSelectedSurah(s.number)}
                            className={`min-h-[42px] px-3 py-2 rounded-sm border text-xs font-semibold text-start cursor-pointer transition-colors ${
                              active
                                ? 'bg-[var(--primary-tint)] border-[var(--primary)] text-[var(--primary)]'
                                : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink)]'
                            }`}
                          >
                            {toArabicDigits(s.number, settings.digitsMode)}. {s.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 2. Pick audio file directly */}
                  <div className="space-y-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="audio/*,.mp3,.m4a,.ogg,.opus,.wav"
                      className="hidden"
                      onChange={(e) => handlePickUploadFile(e.target.files?.[0])}
                    />

                    {!selectedFile ? (
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full min-h-[116px] p-4 rounded-md border border-dashed border-[var(--line-strong)] bg-[var(--surface-2)] hover:border-[var(--primary)] flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        <Upload className="w-6 h-6 text-[var(--primary)]" />
                        <span className="text-sm font-semibold text-[var(--primary)]">
                          اختر الملف الصوتي للسورة
                        </span>
                        <span className="text-xs text-[var(--ink-2)]">
                          MP3, M4A, OGG, OPUS, WAV · يُرفع بسرعة على أجزاء متوازية
                        </span>
                      </button>
                    ) : (
                      <Surface variant="inset" padding="sm" className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileAudio className="w-5 h-5 text-[var(--primary)] shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{selectedFile.name}</div>
                            <div className="text-xs text-[var(--ink-2)] tabular-nums">
                              {formatFileMb(selectedFile.size)} ·{' '}
                              {analyzingFile
                                ? 'جاري قراءة المدة...'
                                : durationSec
                                  ? formatArabicClock(durationSec, settings.digitsMode)
                                  : 'تعذر قراءة المدة'}
                            </div>
                          </div>
                        </div>
                        {!uploading && (
                          <IconButton
                            label="إزالة الملف"
                            variant="ghost"
                            onClick={() => {
                              setSelectedFile(null);
                              setDurationSec(null);
                              setSha256('');
                              if (fileInputRef.current) fileInputRef.current.value = '';
                            }}
                          >
                            <X className="w-4 h-4" />
                          </IconButton>
                        )}
                      </Surface>
                    )}

                    {/* Optional direct HTTPS link toggle */}
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => setShowUrlFallback((prev) => !prev)}
                        className="text-xs text-[var(--ink-2)] hover:text-[var(--primary)] underline cursor-pointer"
                      >
                        {showUrlFallback ? 'إخفاء خيار الرابط المباشر' : 'أو إضافة عبر رابط HTTPS خارجي'}
                      </button>
                    </div>

                    {showUrlFallback && (
                      <div className="flex flex-col sm:flex-row gap-2 min-w-0 pt-1">
                        <input
                          type="url"
                          disabled={uploading}
                          value={directAudioUrl}
                          onChange={(e) => {
                            setDirectAudioUrl(e.target.value);
                            setSelectedFile(null);
                            setDurationSec(null);
                          }}
                          placeholder="https://example.com/surah-001.mp3"
                          dir="ltr"
                          className="w-full min-w-0 sm:flex-1 min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs"
                        />
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={analyzingFile}
                          disabled={uploading}
                          onClick={handleProbeDirectUrl}
                        >
                          فحص المدة
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* 3. Rewaya & Status compact row */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                        الرواية
                      </label>
                      <input
                        type="text"
                        disabled={uploading}
                        value={rewaya}
                        onChange={(e) => setRewaya(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                        الحالة
                      </label>
                      <Segmented
                        fullWidth
                        ariaLabel="حالة النشر"
                        value={uploadStatus}
                        onChange={setUploadStatus}
                        options={[
                          { value: 'published', label: 'منشورة' },
                          { value: 'needs_review', label: 'مراجعة' },
                          { value: 'draft', label: 'مسودة' },
                        ]}
                      />
                    </div>
                  </div>

                  {/* Live Arabic Percentage Upload Progress */}
                  {uploading && (
                    <Surface
                      variant="inset"
                      padding="md"
                      className="border-[var(--primary)] bg-[var(--primary-tint)] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-sm font-bold text-[var(--primary)]">
                        <span className="flex items-center gap-2 min-w-0">
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          <span className="truncate">
                            تم رفع {toArabicDigits(uploadPct, settings.digitsMode)}٪ من سورة {selectedSurahMeta.name}
                          </span>
                        </span>
                        <span className="tabular-nums shrink-0">
                          {toArabicDigits(uploadPct, settings.digitsMode)}٪
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-sm bg-[var(--surface)] overflow-hidden border border-[var(--line)]">
                        <div
                          className="h-full bg-[var(--primary)] transition-all duration-200"
                          style={{ width: `${Math.min(100, Math.max(2, uploadPct))}%` }}
                        />
                      </div>
                      {uploadDetail && (
                        <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-2)] tabular-nums">
                          <span>
                            {uploadDetail.totalChunks
                              ? `الجزء ${toArabicDigits(uploadDetail.uploadedChunks || 0, settings.digitsMode)} من ${toArabicDigits(uploadDetail.totalChunks, settings.digitsMode)}`
                              : 'رفع مباشر إلى Google Drive'}
                          </span>
                          <span>
                            {formatFileMb(uploadDetail.uploadedBytes)} / {formatFileMb(uploadDetail.totalBytes)}
                          </span>
                        </div>
                      )}
                    </Surface>
                  )}

                  {/* Send CTA */}
                  <Button
                    variant="primary"
                    fullWidth
                    loading={uploading}
                    disabled={!canSendUpload}
                    icon={<Send className="w-4 h-4" />}
                    onClick={handlePublishUpload}
                  >
                    {uploading
                      ? `تم رفع ${toArabicDigits(uploadPct, settings.digitsMode)}٪ من سورة ${selectedSurahMeta.name}...`
                      : `رفع وإرسال سورة ${selectedSurahMeta.name}`}
                  </Button>
                </div>
              )}
            </Surface>
          </div>
        )}

        {tab === 'profile' && (
          <Surface variant="elevated" padding="lg">
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <h2 className="font-amiri text-lg font-bold text-[var(--primary)]">
                سيرة القارئ وبؤرة الصورة والروابط الرسمية
              </h2>

              <ReciterImageEditor
                avatarUrl={profileAvatarUrl}
                altName={profileName}
                focalX={focalX}
                focalY={focalY}
                onAvatarChange={setProfileAvatarUrl}
                onFocalXChange={setFocalX}
                onFocalYChange={setFocalY}
              />

              <div>
                <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                  اسم القارئ
                </label>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                  النبذة التعريفية
                </label>
                <textarea
                  rows={3}
                  value={profileBio}
                  onChange={(e) => setProfileBio(e.target.value)}
                  className="w-full p-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" dir="ltr">
                <input
                  type="url"
                  value={youtube}
                  onChange={(e) => setYoutube(e.target.value)}
                  placeholder="YouTube URL"
                  className="min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs"
                />
                <input
                  type="url"
                  value={telegram}
                  onChange={(e) => setTelegram(e.target.value)}
                  placeholder="Telegram URL"
                  className="min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs"
                />
                <input
                  type="url"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="WhatsApp URL"
                  className="min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs"
                />
                <input
                  type="url"
                  value={instagram}
                  onChange={(e) => setInstagram(e.target.value)}
                  placeholder="Instagram URL"
                  className="min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs"
                />
                <input
                  type="url"
                  value={facebook}
                  onChange={(e) => setFacebook(e.target.value)}
                  placeholder="Facebook URL"
                  className="min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs"
                />
                <input
                  type="url"
                  value={xLink}
                  onChange={(e) => setXLink(e.target.value)}
                  placeholder="X URL"
                  className="min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs"
                />
              </div>

              <Button type="submit" variant="primary" loading={savingProfile} fullWidth>
                حفظ ملف القارئ
              </Button>
            </form>
          </Surface>
        )}

        {tab === 'notify' && (
          <Surface variant="elevated" padding="lg">
            <form onSubmit={handleSendNotification} className="space-y-4">
              <div className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-[var(--gold)]" />
                <h2 className="font-amiri text-lg font-bold text-[var(--primary)]">
                  بث إشعار للمتابعين
                </h2>
              </div>

              <input
                type="text"
                value={notifTitle}
                onChange={(e) => setNotifTitle(e.target.value)}
                placeholder="عنوان الإشعار (مثال: إضافة تلاوة سورة مريم)"
                className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
                required
              />
              <textarea
                rows={3}
                value={notifMessage}
                onChange={(e) => setNotifMessage(e.target.value)}
                placeholder="نص الرسالة المختصرة..."
                className="w-full p-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
                required
              />
              <Button type="submit" variant="primary" loading={sendingNotif} fullWidth>
                إرسال الإشعار
              </Button>
            </form>
          </Surface>
        )}
      </div>

      {/* Edit Metadata Sheet */}
      <Sheet
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={`تعديل ${editTarget?.surahName || ''}`}
        footer={
          <Button variant="primary" fullWidth loading={savingMeta} onClick={handleSaveMetadata}>
            حفظ التعديلات
          </Button>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">الرواية</label>
            <input
              type="text"
              value={editRewaya}
              onChange={(e) => setEditRewaya(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">الحالة</label>
            <Segmented
              fullWidth
              value={editStatus}
              onChange={setEditStatus}
              options={[
                { value: 'published', label: 'منشورة' },
                { value: 'needs_review', label: 'مراجعة' },
                { value: 'draft', label: 'مسودة' },
              ]}
            />
          </div>
          {editTarget && (
            <Button
              variant="secondary"
              fullWidth
              icon={<Sliders className="w-4 h-4" />}
              onClick={() => {
                const id = editTarget.id;
                setEditTarget(null);
                navigate(`/studio/sync/${id}`);
              }}
            >
              فتح استوديو التزامن لهذه السورة
            </Button>
          )}
        </div>
      </Sheet>

      {/* Safe Audio Replace Sheet */}
      <Sheet
        open={Boolean(replaceTarget)}
        onClose={() => !replacing && setReplaceTarget(null)}
        title={`استبدال صوت ${replaceTarget?.surahName || ''}`}
        footer={
          replaceConfirmOpen ? (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => setReplaceConfirmOpen(false)}>
                إلغاء
              </Button>
              <Button variant="danger" loading={replacing} onClick={handleConfirmReplace}>
                تأكيد الاستبدال على Drive
              </Button>
            </div>
          ) : (
            <Button
              variant="primary"
              fullWidth
              loading={replacing}
              disabled={analyzingReplace || (!replaceFile && !/^https?:\/\/.+/i.test(replaceUrl.trim()))}
              onClick={handleRequestReplace}
            >
              {replacing
                ? `تم رفع ${toArabicDigits(replacePct, settings.digitsMode)}٪ من ${replaceTarget?.surahName || 'السورة'}...`
                : 'استبدال الصوت'}
            </Button>
          )
        }
      >
        <div className="space-y-4">
          {replaceConfirmOpen ? (
            <Surface
              variant="inset"
              padding="md"
              className="border-[var(--warning)] bg-[var(--warning-tint)] space-y-2 text-xs text-[var(--ink)] leading-relaxed"
            >
              <div className="font-bold text-sm">تأكيد استبدال الملف على Google Drive</div>
              <p>
                هل أنت متأكد من استبدال صوت <strong>{replaceTarget?.surahName}</strong>؟ سيتم رفع الملف الجديد أولًا ثم حذف الملف القديم نهائيًا من حسابك في <strong>Google Drive</strong>.
              </p>
            </Surface>
          ) : (
            <Surface variant="inset" padding="sm" className="text-xs text-[var(--ink-2)]">
              يُرفع الصوت الجديد بالكامل أولًا ثم يُستبدل فورًا دون انقطاع للمستمعين، ويُحذف الملف القديم تلقائيًا لتوفير المساحة.
            </Surface>
          )}

          {!replaceConfirmOpen && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[var(--ink-2)]">
                مكان حفظ النسخة الجديدة
              </label>
              <Segmented
                fullWidth
                ariaLabel="مكان حفظ النسخة الجديدة"
                value={replaceStorageTarget}
                onChange={setReplaceStorageTarget}
                options={[
                  { value: 'gdrive', label: 'Google Drive' },
                  { value: 'firestore', label: 'رفع مباشر مجاني' },
                ]}
              />
              {((replaceStorageTarget === 'gdrive' && Boolean(replaceFile)) ||
                isGoogleDriveAudio(replaceTarget?.storagePath || replaceTarget?.audioUrl)) &&
                !driveState.connected && (
                  <div className="pt-1 flex justify-center">
                    {renderGoogleSignInButton('ربط Google Drive للاستبدال')}
                  </div>
                )}
            </div>
          )}

          {replacing && (
            <Surface
              variant="inset"
              padding="sm"
              className="border-[var(--primary)] bg-[var(--primary-tint)] space-y-1.5"
            >
              <div className="flex items-center justify-between text-xs font-bold text-[var(--primary)] tabular-nums">
                <span>
                  تم رفع {toArabicDigits(replacePct, settings.digitsMode)}٪ من {replaceTarget?.surahName || 'السورة'}
                </span>
                {replaceDetail?.totalChunks ? (
                  <span>
                    ({toArabicDigits(replaceDetail.uploadedChunks || 0, settings.digitsMode)} /{' '}
                    {toArabicDigits(replaceDetail.totalChunks, settings.digitsMode)})
                  </span>
                ) : replaceDetail ? (
                  <span>
                    {formatFileMb(replaceDetail.uploadedBytes)} / {formatFileMb(replaceDetail.totalBytes)}
                  </span>
                ) : null}
              </div>
              <div className="w-full h-2 rounded-sm bg-[var(--surface)] overflow-hidden border border-[var(--line)]">
                <div
                  className="h-full bg-[var(--primary)] transition-all duration-200"
                  style={{ width: `${Math.min(100, Math.max(2, replacePct))}%` }}
                />
              </div>
            </Surface>
          )}

          {replaceError && (
            <Surface
              variant="default"
              padding="sm"
              className="bg-[var(--danger-tint)] border-[var(--danger)] text-[var(--danger)] text-xs font-semibold"
            >
              {replaceError}
            </Surface>
          )}

          <input
            ref={replaceInputRef}
            type="file"
            accept="audio/*,.mp3,.m4a,.ogg,.opus,.wav"
            className="hidden"
            onChange={(e) => handlePickReplaceFile(e.target.files?.[0])}
          />

          <Button
            variant="secondary"
            fullWidth
            icon={<Upload className="w-4 h-4" />}
            onClick={() => replaceInputRef.current?.click()}
          >
            {replaceFile ? 'تغيير الملف البديل' : 'اختيار ملف صوتي بديل'}
          </Button>
          {replaceFile && (
            <p className="text-xs text-[var(--ink-2)] truncate text-center" dir="ltr">
              {replaceFile.name}
            </p>
          )}

          {analyzingReplace && (
            <div className="flex items-center gap-2 text-xs text-[var(--ink-2)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>جاري قياس مدة الملف الجديد...</span>
            </div>
          )}

          {replaceDurationSec && (
            <div className="text-xs font-semibold text-[var(--primary)]">
              المدة الجديدة المقاسة: {formatArabicClock(replaceDurationSec, settings.digitsMode)}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
              أو رابط صوتي بديل (HTTPS)
            </label>
            <input
              type="url"
              value={replaceUrl}
              onChange={(e) => {
                setReplaceUrl(e.target.value);
                setReplaceFile(null);
              }}
              placeholder="https://example.com/updated.mp3"
              dir="ltr"
              className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs"
            />
          </div>
        </div>
      </Sheet>

      {/* Safe Delete Confirmation Sheet */}
      <Sheet
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="تأكيد الحذف النهائي"
        footer={
          (() => {
            const isDriveRec = isGoogleDriveAudio(
              deleteTarget?.storagePath || deleteTarget?.audioUrl
            );
            if (isDriveRec && !driveState.connected) {
              return (
                <div className="space-y-2">
                  <div className="flex justify-center">
                    {renderGoogleSignInButton('ربط Google Drive للحذف الكامل')}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
                      إلغاء
                    </Button>
                    <Button
                      variant="danger"
                      loading={deleting}
                      onClick={() => handleConfirmDelete(true)}
                    >
                      حذف من التطبيق فقط
                    </Button>
                  </div>
                </div>
              );
            }
            return (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
                  إلغاء
                </Button>
                <Button
                  variant="danger"
                  loading={deleting}
                  onClick={() => handleConfirmDelete(false)}
                >
                  حذف نهائي
                </Button>
              </div>
            );
          })()
        }
      >
        <p className="text-sm text-[var(--ink)] leading-relaxed">
          {isGoogleDriveAudio(deleteTarget?.storagePath || deleteTarget?.audioUrl) ? (
            <>
              هل أنت متأكد من حذف تلاوة <strong>{deleteTarget?.surahName}</strong> نهائيًا من{' '}
              <strong>Google Drive</strong> ومن قاعدة البيانات؟ لا يمكن التراجع عن هذا الإجراء.
            </>
          ) : (
            <>
              هل أنت متأكد من حذف تلاوة <strong>{deleteTarget?.surahName}</strong>؟ سيتم حذف التلاوة ومقاطعها الصوتية بالكامل من قاعدة البيانات.
            </>
          )}
        </p>
      </Sheet>

      {/* Google Drive Live Files Browser Sheet */}
      <Sheet
        open={driveFilesOpen}
        onClose={() => setDriveFilesOpen(false)}
        title="ملفات التلاوات على Google Drive"
        footer={
          <Button variant="secondary" fullWidth onClick={handleLoadDriveFiles} loading={driveFilesLoading}>
            تحديث القائمة
          </Button>
        }
      >
        <div className="space-y-3">
          {driveFilesLoading ? (
            <div className="space-y-2 py-2">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-14 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] animate-pulse"
                />
              ))}
            </div>
          ) : driveFilesError ? (
            <Surface
              variant="inset"
              padding="md"
              className="border-[var(--danger)] bg-[var(--danger-tint)] space-y-2.5 text-center"
            >
              <p className="text-xs font-semibold text-[var(--danger)]">{driveFilesError}</p>
              <div className="flex flex-wrap justify-center gap-2">
                {!driveState.connected
                  ? renderGoogleSignInButton('إعادة ربط Google Drive')
                  : (
                    <Button variant="secondary" size="sm" onClick={handleLoadDriveFiles}>
                      إعادة المحاولة
                    </Button>
                  )}
              </div>
            </Surface>
          ) : driveFiles.length === 0 ? (
            <EmptyState
              icon={<FolderOpen className="w-6 h-6" />}
              title="المجلد فارغ حاليًا"
              description="لم يتم رفع أي ملفات صوتية بعد إلى مجلد التطبيق على Google Drive."
            />
          ) : (
            <div className="space-y-2">
              {driveFiles.map((file) => (
                <Surface
                  key={file.id}
                  variant="inset"
                  padding="sm"
                  className="flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 flex-1 text-start">
                    <div className="text-xs font-semibold text-[var(--ink)] truncate" dir="ltr">
                      {file.name}
                    </div>
                    <div className="text-xs text-[var(--ink-2)] tabular-nums mt-0.5">
                      {formatFileMb(file.size)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {file.webViewLink && (
                      <a
                        href={file.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2 rounded-sm hover:bg-[var(--surface)] text-[var(--primary)]"
                        aria-label="فتح في Google Drive"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                    <IconButton
                      label={`حذف ${file.name} من Google Drive`}
                      variant="ghost"
                      className="text-[var(--danger)]"
                      onClick={() => setDriveDeleteTarget(file)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </IconButton>
                  </div>
                </Surface>
              ))}
            </div>
          )}
        </div>
      </Sheet>

      {/* Confirm Direct Google Drive File Delete */}
      <Sheet
        open={Boolean(driveDeleteTarget)}
        onClose={() => !deletingDriveFile && setDriveDeleteTarget(null)}
        title="تأكيد حذف ملف من Google Drive"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setDriveDeleteTarget(null)}>
              إلغاء
            </Button>
            <Button
              variant="danger"
              loading={deletingDriveFile}
              onClick={handleConfirmDeleteDriveFile}
            >
              حذف نهائي
            </Button>
          </div>
        }
      >
        <p className="text-sm text-[var(--ink)] leading-relaxed">
          هل أنت متأكد من حذف الملف <strong dir="ltr">{driveDeleteTarget?.name}</strong> نهائيًا من حسابك في <strong>Google Drive</strong>؟ لا يمكن التراجع عن هذا الإجراء.
        </p>
      </Sheet>
    </div>
  );
};
