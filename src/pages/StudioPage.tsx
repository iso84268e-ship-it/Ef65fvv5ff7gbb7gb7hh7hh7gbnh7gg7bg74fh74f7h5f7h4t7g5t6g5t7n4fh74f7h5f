import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Cpu,
  Edit3,
  FileAudio,
  Loader2,
  RefreshCw,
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
import {
  createStudioRecitation,
  probeRemoteAudioDurationSec,
  resolveVerifiedDurationSec,
  safeDeleteRecitation,
  safeReplaceRecitationAudio,
  updateRecitationMetadata,
} from '../services/studioActions';
import { analyzeAudioBlob, computeBlobSha256 } from '../utils/quranSync';
import { formatArabicClock, toArabicDigits } from '../utils/arabicNumbers';
import { ReciterImageEditor } from '../components/ReciterImageEditor';
import { ContentStudioManager } from '../components/ContentStudioManager';
import { LocalSyncQueuePanel } from '../components/LocalSyncQueuePanel';
import { localPreUploadSync, type LocalSyncSnapshot } from '../services/localPreUploadSync';
import {
  Button,
  EmptyState,
  IconButton,
  ListGroup,
  ScreenHeader,
  Segmented,
  Sheet,
  Surface,
  Switch,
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

  // Upload 4-step wizard state
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [surahQuery, setSurahQuery] = useState('');
  const [selectedSurah, setSelectedSurah] = useState<number>(1);
  const [rewaya, setRewaya] = useState('حفص عن عاصم');
  const [uploadStatus, setUploadStatus] = useState<'published' | 'needs_review' | 'draft'>('published');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [directAudioUrl, setDirectAudioUrl] = useState('');
  const [durationSec, setDurationSec] = useState<number | null>(null);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [sha256, setSha256] = useState('');
  const [analyzingFile, setAnalyzingFile] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [lastUploadedId, setLastUploadedId] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [autoSyncBeforeUpload, setAutoSyncBeforeUpload] = useState(true);
  const [localSyncSnap, setLocalSyncSnap] = useState<LocalSyncSnapshot>(() =>
    localPreUploadSync.getSnapshot()
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return localPreUploadSync.subscribe(setLocalSyncSnap);
  }, []);

  // Selected recitation sheets (Edit / Replace / Delete)
  const [editTarget, setEditTarget] = useState<Recitation | null>(null);
  const [editRewaya, setEditRewaya] = useState('');
  const [editStatus, setEditStatus] = useState<'published' | 'needs_review' | 'draft'>('published');
  const [savingMeta, setSavingMeta] = useState(false);

  const [replaceTarget, setReplaceTarget] = useState<Recitation | null>(null);
  const [replaceFile, setReplaceFile] = useState<File | null>(null);
  const [replaceUrl, setReplaceUrl] = useState('');
  const [replaceDurationSec, setReplaceDurationSec] = useState<number | null>(null);
  const [replacePeaks, setReplacePeaks] = useState<number[]>([]);
  const [replaceSha256, setReplaceSha256] = useState('');
  const [analyzingReplace, setAnalyzingReplace] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [replacePct, setReplacePct] = useState<number | null>(null);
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

  const unsyncedUploadedRecs = useMemo(
    () =>
      recitations.filter(
        (r) =>
          !r.isBundled &&
          (!r.timing ||
            r.timing.segments.length === 0 ||
            r.timing.timingMode === 'none' ||
            r.timing.source === 'auto_estimated')
      ),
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

  const probeAudioFile = async (
    file: File,
    onDone: (res: { duration: number | null; peaks: number[]; hash: string }) => void
  ) => {
    let peaks: number[] = [];
    let hash = '';
    let dur: number | null = null;
    try {
      const [analysis, digest] = await Promise.all([
        analyzeAudioBlob(file, 120),
        computeBlobSha256(file),
      ]);
      dur = resolveVerifiedDurationSec(analysis.durationMs / 1000);
      peaks = analysis.waveformPeaks;
      hash = digest;
    } catch {
      hash = await computeBlobSha256(file).catch(() => '');
      const objUrl = URL.createObjectURL(file);
      dur = await probeRemoteAudioDurationSec(objUrl);
      URL.revokeObjectURL(objUrl);
    }
    onDone({ duration: dur, peaks, hash });
  };

  const handlePickUploadFile = async (file?: File) => {
    if (!file) return;
    setSelectedFile(file);
    setDirectAudioUrl('');
    setUploadError(null);
    setAnalyzingFile(true);
    await probeAudioFile(file, ({ duration, peaks, hash }) => {
      setDurationSec(duration);
      setWaveformPeaks(peaks);
      setSha256(hash);
      setAnalyzingFile(false);
      if (!duration) {
        setUploadError('تعذر قياس مدة الملف الصوتي. تأكد من سلامة ترميز الملف.');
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

  const handleResetWizard = () => {
    setWizardStep(1);
    setSelectedFile(null);
    setDirectAudioUrl('');
    setDurationSec(null);
    setWaveformPeaks([]);
    setSha256('');
    setUploadError(null);
    setLastUploadedId(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handlePublishUpload = async () => {
    // Route local audio files through the background Local Pre-Upload Sync engine by default
    if (selectedFile && autoSyncBeforeUpload) {
      localPreUploadSync.enqueueFiles([selectedFile], {
        surahNumberOverride: selectedSurah,
        rewaya,
        status: uploadStatus,
        autoUpload: true,
        actorUid: user.uid,
        onNotify: (msg, kind) => showToast(msg, kind),
      });
      showToast(
        `بدأت المزامنة المحلية والرفع التلقائي لسورة ${getSurahMeta(selectedSurah).name} في الخلفية.`,
        'info'
      );
      handleResetWizard();
      return;
    }

    setUploading(true);
    setUploadError(null);
    setUploadPct(null);
    try {
      const id = await createStudioRecitation({
        surahNumber: selectedSurah,
        rewaya,
        status: uploadStatus,
        file: selectedFile,
        directUrl: directAudioUrl,
        measuredDurationSec: durationSec,
        waveformPeaks,
        sha256,
        actorUid: user.uid,
        onProgress: setUploadPct,
      });
      setLastUploadedId(id);
      showToast('تم رفع التلاوة وإتاحتها للمستمعين تلقائيًا.', 'success');
    } catch (err) {
      setUploadError(formatMediaUploadError(err, 'audio'));
    } finally {
      setUploading(false);
      setUploadPct(null);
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
    setReplaceTarget(rec);
    setReplaceFile(null);
    setReplaceUrl('');
    setReplaceDurationSec(null);
    setReplacePeaks([]);
    setReplaceSha256('');
    setReplaceError(null);
  };

  const handlePickReplaceFile = async (file?: File) => {
    if (!file) return;
    setReplaceFile(file);
    setReplaceUrl('');
    setReplaceError(null);
    setAnalyzingReplace(true);
    await probeAudioFile(file, ({ duration, peaks, hash }) => {
      setReplaceDurationSec(duration);
      setReplacePeaks(peaks);
      setReplaceSha256(hash);
      setAnalyzingReplace(false);
      if (!duration) {
        setReplaceError('تعذر تحديد مدة الملف البديل.');
      }
    });
  };

  const handleConfirmReplace = async () => {
    if (!replaceTarget) return;
    setReplacing(true);
    setReplaceError(null);
    setReplacePct(null);
    try {
      await safeReplaceRecitationAudio({
        recitation: replaceTarget,
        file: replaceFile,
        directUrl: replaceUrl,
        measuredDurationSec: replaceDurationSec,
        waveformPeaks: replacePeaks,
        sha256: replaceSha256,
        actorUid: user.uid,
        onProgress: setReplacePct,
      });
      showToast('تم استبدال الملف الصوتي بنجاح.', 'success');
      setReplaceTarget(null);
    } catch (err) {
      setReplaceError(formatMediaUploadError(err, 'audio'));
    } finally {
      setReplacing(false);
      setReplacePct(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await safeDeleteRecitation({ recitation: deleteTarget, actorUid: user.uid });
      showToast(`تم حذف ${deleteTarget.surahName} بأمان.`, 'info');
      setDeleteTarget(null);
    } catch {
      showToast('تعذر حذف التلاوة.', 'danger');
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
  const canProceedStep2 = Boolean(
    (selectedFile || /^https?:\/\/.+/i.test(directAudioUrl.trim())) &&
      !analyzingFile &&
      (selectedFile ? Boolean(durationSec) : true)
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
                <div className="text-xs text-[var(--ink-2)]">متزامنة</div>
              </Surface>
              <Surface variant="inset" padding="sm" className="text-center space-y-0.5">
                <div className="font-amiri text-xl font-bold text-[var(--primary)]">
                  {toArabicDigits(totalListens, settings.digitsMode)}
                </div>
                <div className="text-xs text-[var(--ink-2)]">استماع</div>
              </Surface>
            </div>

            {/* Batch background Local Sync action for remaining uploaded recitations */}
            {unsyncedUploadedRecs.length > 0 && (
              <Surface variant="default" padding="md" className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-[var(--primary)]">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Cpu className="w-5 h-5 text-[var(--primary)] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--ink)]">
                      {toArabicDigits(unsyncedUploadedRecs.length, settings.digitsMode)} تلاوات مرفوعة بدون تزامن مكتمل
                    </div>
                    <p className="text-xs text-[var(--ink-2)] mt-0.5">
                      شغّل المزامنة المحلية في الخلفية ليتم تحويل الصوت لنص وضبط التوقيتات وحفظها تلقائيًا دون تدخل منك.
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="primary"
                  icon={<Cpu className="w-4 h-4" />}
                  onClick={() => {
                    const queued = localPreUploadSync.enqueueExistingRecitations(
                      unsyncedUploadedRecs,
                      {
                        actorUid: user.uid,
                        onNotify: (msg, kind) => showToast(msg, kind),
                      }
                    );
                    if (queued.length > 0) {
                      showToast(
                        `بدأت مزامنة ${toArabicDigits(queued.length, settings.digitsMode)} تلاوات في الخلفية تلقائيًا.`,
                        'info'
                      );
                    }
                  }}
                >
                  مزامنة الباقي تلقائيًا
                </Button>
              </Surface>
            )}

            {localSyncSnap.jobs.length > 0 && (
              <LocalSyncQueuePanel showDropzone={false} />
            )}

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
                          handleResetWizard();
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
            {recitations.length === 0 ? (
              <EmptyState
                icon={<Upload className="w-6 h-6" />}
                title="لا توجد تلاوات مرفوعة بعد"
                description="ابدأ برفع أول تلاوة عبر معالج الرفع ذي الأربع خطوات."
                actionLabel="بدء رفع تلاوة"
                onAction={() => setTab('upload')}
              />
            ) : (
              <ListGroup title={`التلاوات المتاحة (${toArabicDigits(recitations.length, settings.digitsMode)})`}>
                {recitations.map((rec) => {
                  const synced = Boolean(
                    rec.timing && rec.timing.segments.length > 0 && rec.timing.timingMode !== 'none'
                  );
                  const statusLabel = rec.isBundled
                    ? 'مضمّنة بالتطبيق'
                    : rec.status === 'draft'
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
                          سورة {rec.surahName} · {rec.rewaya}
                        </div>
                        <div className="text-xs text-[var(--ink-2)] truncate mt-0.5 tabular-nums">
                          {formatArabicClock(rec.duration, settings.digitsMode)} · {statusLabel} ·{' '}
                          {synced ? 'متزامنة' : 'بلا تزامن'}
                        </div>
                      </div>
                      <div className="flex items-center justify-end gap-1 shrink-0 flex-wrap">
                        <IconButton
                          label="تزامن"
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
                              handleResetWizard();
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
            <LocalSyncQueuePanel
              defaultRewaya={rewaya}
              defaultStatus={uploadStatus}
              showDropzone={true}
            />

            <Surface variant="elevated" padding="lg" className="space-y-4 w-full max-w-full min-w-0 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
              <h2 className="font-amiri text-lg font-bold text-[var(--primary)] min-w-0">
                رفع تلاوة — الخطوة {toArabicDigits(wizardStep, settings.digitsMode)} من ٤
              </h2>
              {wizardStep > 1 && !uploading && (
                <Button variant="ghost" size="sm" onClick={handleResetWizard}>
                  إعادة ضبط
                </Button>
              )}
            </div>

            {uploadError && (
              <Surface
                variant="default"
                padding="sm"
                className="bg-[var(--danger-tint)] border-[var(--danger)] text-[var(--danger)] text-xs font-semibold space-y-2"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{uploadError}</span>
                </div>
                {wizardStep !== 2 && selectedFile && uploadError.includes('HTTPS') && (
                  <div className="flex justify-end">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setSelectedFile(null);
                        setWizardStep(2);
                      }}
                    >
                      استخدام رابط HTTPS مباشر
                    </Button>
                  </div>
                )}
              </Surface>
            )}

            {wizardStep === 1 && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1.5">
                    ابحث واختر السورة
                  </label>
                  <input
                    type="text"
                    value={surahQuery}
                    onChange={(e) => setSurahQuery(e.target.value)}
                    placeholder="اكتب اسم السورة أو رقمها..."
                    className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
                  />
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-2">
                    {filteredWizardSurahs.map((s) => {
                      const active = s.number === selectedSurah;
                      return (
                        <button
                          key={s.number}
                          type="button"
                          onClick={() => setSelectedSurah(s.number)}
                          className={`min-h-[44px] px-3 py-2 rounded-sm border text-xs font-semibold text-start cursor-pointer ${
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

                <div>
                  <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1.5">
                    الرواية
                  </label>
                  <input
                    type="text"
                    value={rewaya}
                    onChange={(e) => setRewaya(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
                  />
                </div>

                <Button variant="primary" fullWidth onClick={() => setWizardStep(2)}>
                  التالي: الملف الصوتي ({selectedSurahMeta.name})
                </Button>
              </div>
            )}

            {wizardStep === 2 && (
              <div className="space-y-4">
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
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full min-h-[120px] p-4 rounded-md border border-dashed border-[var(--line-strong)] bg-[var(--surface-2)] hover:border-[var(--primary)] flex flex-col items-center justify-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-6 h-6 text-[var(--primary)]" />
                    <span className="text-xs font-semibold text-[var(--primary)]">
                      اضغط لاختيار ملف صوتي (MP3, M4A, OGG, WAV)
                    </span>
                  </button>
                ) : (
                  <Surface variant="inset" padding="sm" className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileAudio className="w-5 h-5 text-[var(--primary)] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{selectedFile.name}</div>
                        <div className="text-xs text-[var(--ink-2)]">
                          {analyzingFile
                            ? 'جاري تحليل الموجة والمدة...'
                            : durationSec
                              ? `المدة المقاسة: ${formatArabicClock(durationSec, settings.digitsMode)}`
                              : 'تعذر تحديد المدة'}
                        </div>
                      </div>
                    </div>
                    <IconButton
                      label="إزالة الملف"
                      variant="ghost"
                      onClick={() => {
                        setSelectedFile(null);
                        setDurationSec(null);
                        setWaveformPeaks([]);
                        setSha256('');
                      }}
                    >
                      <X className="w-4 h-4" />
                    </IconButton>
                  </Surface>
                )}

                <div className="space-y-1.5 min-w-0">
                  <label className="block text-xs font-semibold text-[var(--ink-2)]">
                    أو أدخل رابطًا مباشرًا (HTTPS مجاني — مستحسن)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2 min-w-0">
                    <input
                      type="url"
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
                      onClick={handleProbeDirectUrl}
                    >
                      فحص المدة
                    </Button>
                  </div>
                  <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                    يعمل الرابط المباشر فورًا بدون حاجة لتفعيل خطة مدفوعة في التخزين السحابي.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 min-w-0">
                  <Button variant="secondary" fullWidth onClick={() => setWizardStep(1)}>
                    السابق
                  </Button>
                  <Button
                    variant="primary"
                    fullWidth
                    disabled={!canProceedStep2}
                    onClick={() => setWizardStep(3)}
                  >
                    التالي
                  </Button>
                </div>
              </div>
            )}

            {wizardStep === 3 && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1.5">
                    حالة التلاوة عند الحفظ
                  </label>
                  <Segmented
                    fullWidth
                    ariaLabel="حالة النشر"
                    value={uploadStatus}
                    onChange={setUploadStatus}
                    options={[
                      { value: 'published', label: 'منشورة' },
                      { value: 'needs_review', label: 'تحتاج مراجعة' },
                      { value: 'draft', label: 'مسودة' },
                    ]}
                  />
                </div>

                <Surface variant="inset" padding="md" className="space-y-1.5 text-xs">
                  <div>السورة: سورة {selectedSurahMeta.name}</div>
                  <div>الرواية: {rewaya}</div>
                  <div>
                    المدة الفعلية:{' '}
                    {durationSec
                      ? formatArabicClock(durationSec, settings.digitsMode)
                      : 'ستُفحص عند النشر'}
                  </div>
                  {sha256 && (
                    <div className="truncate text-[var(--ink-2)]" dir="ltr">
                      SHA-256: {sha256.slice(0, 20)}...
                    </div>
                  )}
                </Surface>

                <div className="grid grid-cols-2 gap-2 min-w-0">
                  <Button variant="secondary" fullWidth onClick={() => setWizardStep(2)}>
                    السابق
                  </Button>
                  <Button variant="primary" fullWidth onClick={() => setWizardStep(4)}>
                    التالي
                  </Button>
                </div>
              </div>
            )}

            {wizardStep === 4 && (
              <div className="space-y-4">
                {lastUploadedId ? (
                  <Surface
                    variant="inset"
                    padding="md"
                    className="bg-[var(--success-tint)] border-[var(--success)] space-y-3 text-center"
                  >
                    <CheckCircle2 className="w-7 h-7 text-[var(--success)] mx-auto" />
                    <div className="text-sm font-semibold text-[var(--ink)]">
                      تم رفع ونشر سورة {selectedSurahMeta.name} بنجاح
                    </div>
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button
                        variant="primary"
                        onClick={() => navigate(`/studio/sync/${lastUploadedId}`)}
                      >
                        فتح استوديو التزامن الآن
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => {
                          handleResetWizard();
                          setTab('catalog');
                        }}
                      >
                        العودة للخريطة
                      </Button>
                    </div>
                  </Surface>
                ) : (
                  <>
                    {selectedFile && (
                      <div className="flex items-center justify-between gap-3 rounded-sm bg-[var(--surface-2)] p-3">
                        <span className="text-xs font-medium text-[var(--ink)]">
                          تشغيل المزامنة المحلية قبل الرفع تلقائيًا بالخلفية
                        </span>
                        <Switch
                          checked={autoSyncBeforeUpload}
                          onChange={setAutoSyncBeforeUpload}
                          ariaLabel="تشغيل المزامنة المحلية قبل الرفع تلقائيًا بالخلفية"
                        />
                      </div>
                    )}
                    <Surface variant="inset" padding="md" className="text-xs text-[var(--ink-2)]">
                      سيتم رفع الصوت وتوثيق العملية في سجل التدقيق. إذا تعذر تحديد مدة الملف فسيُلغى النشر تلقائيًا حمايةً لجودة التشغيل.
                    </Surface>
                    <div className="grid grid-cols-2 gap-2 min-w-0">
                      <Button
                        variant="secondary"
                        fullWidth
                        disabled={uploading}
                        onClick={() => setWizardStep(3)}
                      >
                        السابق
                      </Button>
                      <Button
                        variant="primary"
                        fullWidth
                        loading={uploading}
                        onClick={handlePublishUpload}
                      >
                        {uploading && uploadPct !== null
                          ? `جاري الرفع (${uploadPct}%)`
                          : selectedFile && autoSyncBeforeUpload
                            ? 'مزامنة محلية ثم رفع تلقائي'
                            : 'رفع ونشر'}
                      </Button>
                    </div>
                  </>
                )}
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
        onClose={() => setReplaceTarget(null)}
        title={`استبدال صوت ${replaceTarget?.surahName || ''}`}
        footer={
          <Button
            variant="primary"
            fullWidth
            loading={replacing}
            disabled={analyzingReplace || (!replaceFile && !/^https?:\/\/.+/i.test(replaceUrl.trim()))}
            onClick={handleConfirmReplace}
          >
            {replacing && replacePct !== null
              ? `جاري الاستبدال (${replacePct}%)`
              : 'تأكيد استبدال الصوت بأمان'}
          </Button>
        }
      >
        <div className="space-y-4">
          <Surface variant="inset" padding="sm" className="text-xs text-[var(--ink-2)]">
            عند استبدال الملف الصوتي، يُنقل مسار الملف القديم تلقائيًا إلى طابور اليتامى وتُحوَّل التلاوة لحالة المراجعة إذا كانت تحتوي على توقيتات سابقة.
          </Surface>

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
        onClose={() => setDeleteTarget(null)}
        title="تأكيد الحذف الآمن"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              إلغاء
            </Button>
            <Button variant="danger" loading={deleting} onClick={handleConfirmDelete}>
              حذف نهائي
            </Button>
          </div>
        }
      >
        <p className="text-sm text-[var(--ink)] leading-relaxed">
          هل أنت متأكد من حذف تلاوة <strong>{deleteTarget?.surahName}</strong>؟ سيُدرج مسار التخزين المرتبط في طابور الملفات اليتيمة للمتابعة.
        </p>
      </Sheet>
    </div>
  );
};
