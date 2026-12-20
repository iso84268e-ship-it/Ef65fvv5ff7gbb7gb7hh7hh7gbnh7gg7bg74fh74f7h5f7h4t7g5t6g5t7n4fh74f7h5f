import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Sliders,
  Trash2,
} from 'lucide-react';
import firestoreRulesText from '../../firestore.rules?raw';
import verifyEmailTemplateHtml from '../../public/email-templates/verify-email.html?raw';
import resetPasswordTemplateHtml from '../../public/email-templates/reset-password.html?raw';
import type {
  AppMakerConfig,
  AuditLogEntry,
  MakerChannel,
  MakerPlatform,
  OrphanAssetRecord,
  Recitation,
  UserProfile,
} from '../types';
import {
  BOOTSTRAP_READER_EMAIL,
  DEFAULT_MAKER_CONFIG,
  appendAuditLog,
  cacheMakerConfig,
  cacheReciterProfile,
  collection,
  db,
  deleteUserByOwner,
  deriveDisplayName,
  doc,
  fetchAuditLogs,
  getDocs,
  limit,
  normalizeMakerConfig,
  normalizeReciterProfile,
  query,
  refreshCurrentUserProfile,
  resendCurrentUserVerification,
  saveMakerConfig,
  saveReciterProfile,
  setUserReaderRole,
  updateDoc,
} from '../services/firebase';
import {
  dismissOrphanAssetRecord,
  fetchOrphanAssets,
  safeDeleteRecitation,
} from '../services/studioActions';
import { toArabicDigits } from '../utils/arabicNumbers';
import { syncDynamicAppIcon } from '../utils/dynamicAppIcon';
import { MakerSignature } from '../brand';
import { SplashScreen } from '../components/SplashScreen';
import { ReciterImageEditor } from '../components/ReciterImageEditor';
import { OwnerAdhanManager } from '../components/OwnerAdhanManager';
import { ContentStudioManager } from '../components/ContentStudioManager';
import {
  Button,
  EmptyState,
  IconButton,
  ListGroup,
  ListRow,
  ScreenHeader,
  Segmented,
  Select,
  Sheet,
  Slider,
  Surface,
  Switch,
} from '../design/ui';
import { usePlayerStore, useUiStore, useUserDataStore } from '../stores';

type OwnerTab = 'maker' | 'users' | 'recitations' | 'content' | 'adhan' | 'orphans' | 'audit';

const PLATFORMS: Array<{ id: MakerPlatform; label: string; placeholder: string }> = [
  { id: 'email', label: 'البريد الإلكتروني', placeholder: 'name@example.com' },
  { id: 'telegram', label: 'تيليجرام', placeholder: 'https://t.me/username' },
  { id: 'whatsapp', label: 'واتساب', placeholder: 'https://wa.me/201...' },
  { id: 'youtube', label: 'يوتيوب', placeholder: 'https://youtube.com/@handle' },
  { id: 'instagram', label: 'إنستغرام', placeholder: 'https://instagram.com/handle' },
  { id: 'x', label: 'إكس (تويتر)', placeholder: 'https://x.com/handle' },
  { id: 'facebook', label: 'فيسبوك', placeholder: 'https://facebook.com/page' },
  { id: 'github', label: 'جيت هب', placeholder: 'https://github.com/username' },
  { id: 'website', label: 'موقع شخصي', placeholder: 'https://example.com' },
];

export const OwnerPage: React.FC = () => {
  const navigate = useNavigate();

  const user = useUserDataStore((s) => s.user);
  const setUser = useUserDataStore((s) => s.setUser);
  const settings = useUserDataStore((s) => s.settings);
  const recitations = usePlayerStore((s) => s.recitations);
  const reciterProfile = usePlayerStore((s) => s.reciterProfile);
  const setReciterProfile = usePlayerStore((s) => s.setReciterProfile);
  const makerConfig = usePlayerStore((s) => s.makerConfig);
  const setMakerConfig = usePlayerStore((s) => s.setMakerConfig);
  const showToast = useUiStore((s) => s.showToast);

  const isAuthorizedOwner = user?.role === 'owner';

  const [tab, setTab] = useState<OwnerTab>('maker');

  // Maker identity & splash state
  const [makerDraft, setMakerDraft] = useState<AppMakerConfig>(makerConfig);
  const [savingMaker, setSavingMaker] = useState(false);
  const [previewSplash, setPreviewSplash] = useState(false);
  const [newPlatform, setNewPlatform] = useState<MakerPlatform>('telegram');
  const [newLabel, setNewLabel] = useState('');
  const [newValue, setNewValue] = useState('');

  // Reciter portrait & name state (Owner panel control)
  const [reciterNameDraft, setReciterNameDraft] = useState(reciterProfile.name);
  const [reciterAvatarDraft, setReciterAvatarDraft] = useState(reciterProfile.avatarUrl);
  const [reciterFocalX, setReciterFocalX] = useState(reciterProfile.portraitFocalPoint?.x ?? 50);
  const [reciterFocalY, setReciterFocalY] = useState(reciterProfile.portraitFocalPoint?.y ?? 20);
  const [savingReciter, setSavingReciter] = useState(false);

  // Users state
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [roleDocsMap, setRoleDocsMap] = useState<Record<string, 'owner' | 'reader' | 'listener'>>({});
  const [updatingRoleUid, setUpdatingRoleUid] = useState<string | null>(null);
  const [roleActionError, setRoleActionError] = useState<{
    code: string;
    detail: string;
  } | null>(null);
  const [copiedRules, setCopiedRules] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState('');
  const [deleteUserTarget, setDeleteUserTarget] = useState<UserProfile | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);
  const [refreshingVerify, setRefreshingVerify] = useState(false);

  // Recitations moderation state
  const [recFilter, setRecFilter] = useState<'all' | 'published' | 'needs_review' | 'draft'>('all');
  const [deleteTarget, setDeleteTarget] = useState<Recitation | null>(null);
  const [deletingRec, setDeletingRec] = useState(false);

  // Orphans state
  const [orphans, setOrphans] = useState<OrphanAssetRecord[]>([]);
  const [loadingOrphans, setLoadingOrphans] = useState(false);

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  useEffect(() => {
    setMakerDraft(makerConfig);
  }, [makerConfig]);

  useEffect(() => {
    setReciterNameDraft(reciterProfile.name);
    setReciterAvatarDraft(reciterProfile.avatarUrl);
    setReciterFocalX(reciterProfile.portraitFocalPoint?.x ?? 50);
    setReciterFocalY(reciterProfile.portraitFocalPoint?.y ?? 20);
  }, [reciterProfile]);

  const loadUsers = useCallback(() => {
    setLoadingUsers(true);
    setUsersError(null);
    Promise.all([
      getDocs(query(collection(db, 'users'), limit(200))),
      getDocs(query(collection(db, 'roles'), limit(200))).catch(() => null),
    ])
      .then(([usersSnap, rolesSnap]) => {
        const list = usersSnap.docs.map((d) => ({
          ...(d.data() as UserProfile),
          uid: (d.data() as UserProfile).uid || d.id,
        }));
        setUsersList(list);
        if (rolesSnap) {
          const map: Record<string, 'owner' | 'reader' | 'listener'> = {};
          rolesSnap.docs.forEach((d) => {
            const r = d.data()?.role;
            if (r === 'owner' || r === 'reader' || r === 'listener') {
              map[d.id] = r;
            }
          });
          setRoleDocsMap(map);
        }
      })
      .catch((err) => {
        const code = (err as { code?: string })?.code || 'unknown';
        setUsersError(
          `تعذر جلب قائمة المستخدمين (${code}). تحقق من نشر أحدث firestore.rules في Firebase Console.`
        );
      })
      .finally(() => setLoadingUsers(false));
  }, []);

  const loadOrphans = useCallback(() => {
    setLoadingOrphans(true);
    fetchOrphanAssets(50)
      .then(setOrphans)
      .finally(() => setLoadingOrphans(false));
  }, []);

  useEffect(() => {
    if (!isAuthorizedOwner) return;
    if (tab === 'users' && usersList.length === 0 && !usersError) {
      loadUsers();
    }
    if (tab === 'orphans') {
      loadOrphans();
    }
    if (tab === 'audit') {
      setLoadingLogs(true);
      fetchAuditLogs(40)
        .then(setAuditLogs)
        .finally(() => setLoadingLogs(false));
    }
  }, [isAuthorizedOwner, tab, usersList.length, usersError, loadUsers, loadOrphans]);

  const totalListens = useMemo(
    () => recitations.reduce((acc, r) => acc + (r.listenCount || 0), 0),
    [recitations]
  );

  const filteredUsers = useMemo(
    () =>
      usersList.filter(
        (u) =>
          (u.displayName || '').toLowerCase().includes(userSearch.toLowerCase()) ||
          (u.email || '').toLowerCase().includes(userSearch.toLowerCase())
      ),
    [usersList, userSearch]
  );

  const filteredRecitations = useMemo(
    () =>
      recitations.filter((r) =>
        recFilter === 'all' ? true : (r.status || 'published') === recFilter
      ),
    [recitations, recFilter]
  );

  if (!isAuthorizedOwner || !user) {
    return (
      <div className="min-h-dvh flex flex-col">
        <ScreenHeader title="الديوان (لوحة المالك)" backTo="/more" />
        <div className="max-w-lg mx-auto px-4 py-12 w-full">
          <EmptyState
            icon={<AlertCircle className="w-7 h-7 text-[var(--danger)]" />}
            title="لوحة «الديوان» حصرية لمالك المشروع"
            description="هذه اللوحة محمية بصلاحيات المالك المعرفة في الخادم عبر roles/{uid} وCustom Claims."
            actionLabel="العودة للمزيد"
            onAction={() => navigate('/more')}
          />
        </div>
      </div>
    );
  }

  const handleAddChannel = () => {
    const val = newValue.trim();
    if (!val) return;
    if (newPlatform === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
      showToast('يرجى إدخال بريد إلكتروني صحيح.', 'warning');
      return;
    }
    if (newPlatform !== 'email' && !/^https?:\/\/.+/i.test(val)) {
      showToast('يرجى إدخال رابط يبدأ بـ https:// أو http://', 'warning');
      return;
    }
    const platformLabel = PLATFORMS.find((p) => p.id === newPlatform)?.label || newPlatform;
    const ch: MakerChannel = {
      id: `ch-${Date.now()}`,
      platform: newPlatform,
      label: newLabel.trim() || platformLabel,
      value: val,
      visible: true,
      order: makerDraft.channels.length,
    };
    setMakerDraft((prev) => ({
      ...prev,
      channels: [...prev.channels, ch],
    }));
    setNewLabel('');
    setNewValue('');
  };

  const handleMoveChannel = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= makerDraft.channels.length) return;
    const copy = [...makerDraft.channels];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setMakerDraft((prev) => ({
      ...prev,
      channels: copy.map((c, i) => ({ ...c, order: i })),
    }));
  };

  const handleSaveMaker = async () => {
    setSavingMaker(true);
    const normalized = normalizeMakerConfig({
      ...makerDraft,
      updatedAt: Date.now(),
    });
    setMakerConfig(normalized);
    cacheMakerConfig(normalized);
    try {
      await saveMakerConfig(normalized, user.uid);
      showToast('تم حفظ الإهداء وأزمنة الافتتاحية وبطاقة الصانع في السحابة بنجاح.', 'success');
    } catch {
      showToast(
        'تم الحفظ محليًا على جهازك، لكن السحابة رفضت الكتابة — انشر firestore.rules أو أضف roles/{uid} = owner في Firebase Console.',
        'warning'
      );
    } finally {
      setSavingMaker(false);
    }
  };

  const describeRoleError = (code: string): string => {
    if (code === 'permission-denied') {
      return 'قواعد Firestore المنشورة حاليًا على مشروعك (fareed-hussein-9e0b7) لا تسمح بعد بالكتابة في roles/{uid} أو لا تتعرّف على حساب المالك بدون حقل role. انسخ القواعد المحدّثة أدناه وانشرها في Firebase Console ← Firestore Database ← Rules.';
    }
    if (code === 'unauthenticated') {
      return 'انتهت جلسة تسجيل الدخول. سجّل الخروج ثم ادخل بحساب المالك مرة أخرى.';
    }
    if (code === 'unavailable') {
      return 'تعذر الاتصال بخوادم Firebase حاليًا. تحقق من الإنترنت ثم أعد المحاولة.';
    }
    if (code === 'failed-precondition') {
      return 'إعداد قاعدة البيانات غير مكتمل أو يرفض الطلب بسبب حالة غير متوافقة في Firestore.';
    }
    return 'السحابة رفضت حفظ تعديل الصلاحية. انسخ قواعد firestore.rules المحدّثة وانشرها ثم أعد المحاولة.';
  };

  const handleCopyFirestoreRules = async () => {
    try {
      await navigator.clipboard.writeText(firestoreRulesText);
      setCopiedRules(true);
      showToast('تم نسخ قواعد firestore.rules المحدّثة للحافظة.', 'success');
      window.setTimeout(() => setCopiedRules(false), 2600);
    } catch {
      showToast('تعذر النسخ التلقائي — افتح ملف firestore.rules وانسخه يدويًا.', 'warning');
    }
  };

  const handleToggleUserReaderRole = async (target: UserProfile, nextRole: 'reader' | 'listener') => {
    setUpdatingRoleUid(target.uid);
    setRoleActionError(null);
    const label = deriveDisplayName(target.displayName, target.email);
    try {
      await setUserReaderRole({
        targetUid: target.uid,
        targetEmail: target.email,
        targetName: label,
        nextRole,
        actorUid: user.uid,
      });
      setRoleDocsMap((prev) => ({ ...prev, [target.uid]: nextRole }));
      setUsersList((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, role: nextRole } : u))
      );
      showToast(
        nextRole === 'reader'
          ? `تمت ترقية ${label} إلى لوحة القارئ بنجاح.`
          : `تمت إعادة ${label} إلى صلاحية مستمع.`,
        'success'
      );
    } catch (err) {
      const code = (err as { code?: string })?.code || 'unknown';
      const detail = describeRoleError(code);
      setRoleActionError({ code, detail });
      showToast(`السحابة رفضت الترقية (${code}).`, 'warning');
    } finally {
      setUpdatingRoleUid(null);
    }
  };

  const handleConfirmDeleteUser = async () => {
    if (!deleteUserTarget || !user) return;
    setDeletingUser(true);
    setRoleActionError(null);
    const label = deriveDisplayName(deleteUserTarget.displayName, deleteUserTarget.email);
    try {
      await deleteUserByOwner({
        targetUid: deleteUserTarget.uid,
        targetEmail: deleteUserTarget.email,
        targetName: label,
        actorUid: user.uid,
      });
      setUsersList((prev) => prev.filter((u) => u.uid !== deleteUserTarget.uid));
      setRoleDocsMap((prev) => {
        const next = { ...prev };
        if ((deleteUserTarget.email || '').trim().toLowerCase() === BOOTSTRAP_READER_EMAIL) {
          next[deleteUserTarget.uid] = 'listener';
        } else {
          delete next[deleteUserTarget.uid];
        }
        return next;
      });
      setDeleteUserTarget(null);
      showToast(`تمت إزالة ${label} من التطبيق وإلغاء صلاحياته بنجاح.`, 'success');
    } catch (err) {
      const code = (err as { code?: string })?.code || 'unknown';
      const detail = describeRoleError(code);
      setRoleActionError({ code, detail });
      showToast(`تعذر حذف المستخدم من السحابة (${code}).`, 'warning');
    } finally {
      setDeletingUser(false);
    }
  };

  const handleResendVerifyEmail = async () => {
    setSendingVerify(true);
    try {
      await resendCurrentUserVerification();
      showToast('تم إرسال رابط التوثيق إلى بريدك الإلكتروني.', 'success');
    } catch {
      showToast('تعذر إرسال رابط التوثيق حاليًا، يرجى المحاولة بعد دقيقة.', 'warning');
    } finally {
      setSendingVerify(false);
    }
  };

  const handleRefreshVerifyStatus = async () => {
    setRefreshingVerify(true);
    try {
      const refreshed = await refreshCurrentUserProfile();
      if (refreshed) {
        setUser(refreshed);
        showToast(
          refreshed.emailVerified
            ? 'تم التحقق من توثيق البريد الإلكتروني بنجاح.'
            : 'البريد لم يُوثّق بعد؛ افتح الرابط المرسل في بريدك ثم أعد التحديث.',
          refreshed.emailVerified ? 'success' : 'info'
        );
      }
    } catch {
      showToast('تعذر تحديث حالة الحساب حاليًا.', 'warning');
    } finally {
      setRefreshingVerify(false);
    }
  };

  const handleSaveReciterPortrait = async () => {
    setSavingReciter(true);
    const updated = normalizeReciterProfile({
      ...reciterProfile,
      name: reciterNameDraft.trim() || reciterProfile.name,
      avatarUrl: reciterAvatarDraft || reciterProfile.avatarUrl,
      portraitFocalPoint: { x: reciterFocalX, y: reciterFocalY },
    });
    setReciterProfile(updated);
    cacheReciterProfile(updated);
    syncDynamicAppIcon(updated.avatarUrl, updated.name);
    try {
      await saveReciterProfile(updated, user.uid);
      showToast('تم حفظ صورة القارئ وتحديث الأيقونة الحية بنجاح.', 'success');
    } catch {
      showToast(
        'تم الحفظ محليًا على جهازك، لكن السحابة رفضت الكتابة — انشر firestore.rules في Firebase Console.',
        'warning'
      );
    } finally {
      setSavingReciter(false);
    }
  };

  const handleResetSplashTimings = () => {
    setMakerDraft((p) => ({
      ...p,
      dedicationEnabled: true,
      dedicationText: DEFAULT_MAKER_CONFIG.dedicationText,
      dedicationSubtext: DEFAULT_MAKER_CONFIG.dedicationSubtext,
      dedicationDurationMs: DEFAULT_MAKER_CONFIG.dedicationDurationMs,
      dedicationSubtextDurationMs: DEFAULT_MAKER_CONFIG.dedicationSubtextDurationMs,
      dedicationSubtextHoldMs: DEFAULT_MAKER_CONFIG.dedicationSubtextHoldMs,
      penWriteDurationMs: DEFAULT_MAKER_CONFIG.penWriteDurationMs,
      makerHoldDurationMs: DEFAULT_MAKER_CONFIG.makerHoldDurationMs,
      makerSlideDurationMs: DEFAULT_MAKER_CONFIG.makerSlideDurationMs,
      reciterDurationMs: DEFAULT_MAKER_CONFIG.reciterDurationMs,
    }));
  };

  const hasDedicationSubtextDraft = Boolean((makerDraft.dedicationSubtext || '').trim());
  const totalSplashSec = (
    ((makerDraft.dedicationEnabled !== false && (makerDraft.dedicationText || '').trim()
      ? Math.round((makerDraft.dedicationDurationMs ?? 3600) * (hasDedicationSubtextDraft ? 0.88 : 1)) +
        (hasDedicationSubtextDraft
          ? 220 +
            (makerDraft.dedicationSubtextDurationMs ?? 6400) +
            (makerDraft.dedicationSubtextHoldMs ?? 1400)
          : 750) +
        650
      : 0) +
      (makerDraft.penWriteDurationMs ?? 4600) +
      160 +
      (makerDraft.makerHoldDurationMs ?? 700) +
      (makerDraft.makerSlideDurationMs ?? 1350) +
      (makerDraft.reciterDurationMs ?? 4400)) /
    1000
  ).toFixed(1);

  const subtextWriteSec = (makerDraft.dedicationSubtextDurationMs ?? 6400) / 1000;
  const subtextSpeedLabel =
    subtextWriteSec >= 8
      ? 'هادئة جدًا ومتأنية'
      : subtextWriteSec >= 5
        ? 'متوازنة ومريحة للقراءة'
        : 'سريعة';

  const handleUpdateRecStatus = async (
    rec: Recitation,
    nextStatus: 'published' | 'needs_review' | 'draft'
  ) => {
    try {
      await updateDoc(doc(db, 'recitations', rec.id), {
        status: nextStatus,
        updatedAt: Date.now(),
      });
      await appendAuditLog({
        actorUid: user.uid,
        action: 'UPDATE_RECITATION_STATUS',
        target: `recitations/${rec.id}`,
        summary: `تغيير حالة ${rec.surahName} إلى ${nextStatus}`,
      });
      showToast(`تم تحديث حالة ${rec.surahName}.`, 'success');
    } catch {
      showToast('تعذر تغيير حالة التلاوة.', 'danger');
    }
  };

  const handleConfirmDeleteRec = async () => {
    if (!deleteTarget) return;
    setDeletingRec(true);
    try {
      await safeDeleteRecitation({ recitation: deleteTarget, actorUid: user.uid });
      showToast(`تم حذف ${deleteTarget.surahName} وإدراج ملفها في طابور اليتامى.`, 'info');
      setDeleteTarget(null);
    } catch {
      showToast('تعذر حذف التلاوة.', 'danger');
    } finally {
      setDeletingRec(false);
    }
  };

  const handleDismissOrphan = async (item: OrphanAssetRecord) => {
    try {
      await dismissOrphanAssetRecord(item.id);
      setOrphans((prev) => prev.filter((o) => o.id !== item.id));
      showToast('تمت إزالة السجل من طابور اليتامى.', 'success');
    } catch {
      showToast('تعذر إزالة السجل.', 'danger');
    }
  };

  return (
    <div className="min-h-dvh flex flex-col w-full max-w-full overflow-x-clip">
      <ScreenHeader title="الديوان (لوحة المالك)" backTo="/more" />

      <div className="max-w-5xl w-full min-w-0 mx-auto px-4 py-4 space-y-5 overflow-x-clip">
        <Segmented
          fullWidth
          ariaLabel="أقسام الديوان"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'maker', label: 'التوقيع' },
            { value: 'users', label: 'الأدوار' },
            { value: 'recitations', label: 'التلاوات' },
            { value: 'content', label: 'مِشكاة والأذكار' },
            { value: 'adhan', label: 'الأذان' },
            { value: 'orphans', label: 'اليتامى' },
            { value: 'audit', label: 'التدقيق' },
          ]}
        />

        {tab === 'content' && <ContentStudioManager />}
        {tab === 'adhan' && <OwnerAdhanManager />}

        {tab === 'maker' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <Surface variant="elevated" padding="lg" className="lg:col-span-7 space-y-4">
              <h2 className="font-amiri text-lg font-bold text-[var(--primary)]">
                هوية الصانع وقنوات التواصل الرسمية
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                    التوقيع الرسمي
                  </label>
                  <input
                    type="text"
                    value={makerDraft.makerTitle}
                    onChange={(e) =>
                      setMakerDraft((p) => ({ ...p, makerTitle: e.target.value }))
                    }
                    className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                    اسم صاحب المشروع
                  </label>
                  <input
                    type="text"
                    value={makerDraft.makerName}
                    onChange={(e) =>
                      setMakerDraft((p) => ({ ...p, makerName: e.target.value }))
                    }
                    className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                    العنوان الفرعي بالافتتاحية
                  </label>
                  <input
                    type="text"
                    value={makerDraft.introCreditSubtext || ''}
                    onChange={(e) =>
                      setMakerDraft((p) => ({ ...p, introCreditSubtext: e.target.value }))
                    }
                    className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                    نص الحقوق
                  </label>
                  <input
                    type="text"
                    value={makerDraft.copyrightText}
                    onChange={(e) =>
                      setMakerDraft((p) => ({ ...p, copyrightText: e.target.value }))
                    }
                    className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
                  />
                </div>
              </div>

              {/* Dedication & Splash Sequence Controls */}
              <Surface variant="inset" padding="md" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-semibold text-[var(--primary)]">
                      الإهداء ومشهد الافتتاحية
                    </div>
                    <p className="text-xs text-[var(--ink-2)]">
                      يظهر الإهداء أولًا بالمنتصف، ثم يُكتب التوقيع بالقلم بالمنتصف وينزلق للأسفل ليظهر القارئ وصورته.
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[var(--gold)] tabular-nums">
                    المجموع: {toArabicDigits(totalSplashSec, settings.digitsMode)} ث
                  </span>
                </div>

                <div className="flex items-center justify-between gap-3 py-1">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--ink)]">
                      إظهار عبارة الإهداء قبل الافتتاحية
                    </div>
                    <p className="text-xs text-[var(--ink-2)]">
                      تُعرض منفردة في منتصف الشاشة قبل اسم الصانع والقارئ.
                    </p>
                  </div>
                  <Switch
                    checked={makerDraft.dedicationEnabled !== false}
                    onChange={(checked) =>
                      setMakerDraft((p) => ({ ...p, dedicationEnabled: checked }))
                    }
                    ariaLabel="إظهار عبارة الإهداء قبل الافتتاحية"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                    نص الإهداء (بمنتصف الصفحة)
                  </label>
                  <input
                    type="text"
                    value={makerDraft.dedicationText ?? ''}
                    onChange={(e) =>
                      setMakerDraft((p) => ({ ...p, dedicationText: e.target.value }))
                    }
                    placeholder="على روح خال القارئ"
                    className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface)] border border-[var(--line)] text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                    النص الفرعي / الدعاء أسفل الإهداء
                  </label>
                  <textarea
                    rows={3}
                    value={makerDraft.dedicationSubtext ?? ''}
                    onChange={(e) =>
                      setMakerDraft((p) => ({ ...p, dedicationSubtext: e.target.value }))
                    }
                    placeholder="اكتب الدعاء أو النص الفرعي (تُكتب كل جملة على حدة بتتابع هادئ)..."
                    className="w-full p-3 rounded-sm bg-[var(--surface)] border border-[var(--line)] text-sm leading-relaxed"
                  />
                  <p className="text-xs text-[var(--ink-2)] mt-1">
                    يُقسَّم النص تلقائيًا عند الفواصل العربية (،) أو السطر الجديد ليُكتب جملةً تلو الأخرى من اليمين إلى اليسار.
                  </p>
                </div>

                <div className="space-y-3 pt-1">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ink)]">
                        زمن كتابة الإهداء الرئيسي
                      </span>
                      <span className="font-semibold text-[var(--primary)] tabular-nums">
                        {toArabicDigits(
                          ((makerDraft.dedicationDurationMs ?? 3600) / 1000).toFixed(1),
                          settings.digitsMode
                        )}{' '}
                        ث
                      </span>
                    </div>
                    <Slider
                      ariaLabel="زمن كتابة الإهداء الرئيسي"
                      min={1.0}
                      max={12}
                      step={0.1}
                      value={(makerDraft.dedicationDurationMs ?? 3600) / 1000}
                      onChange={(val) =>
                        setMakerDraft((p) => ({
                          ...p,
                          dedicationDurationMs: Math.round(val * 1000),
                        }))
                      }
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ink)]">
                        زمن وسرعة كتابة النص الفرعي (الدعاء)
                      </span>
                      <span className="font-semibold text-[var(--primary)] tabular-nums">
                        {toArabicDigits(subtextWriteSec.toFixed(1), settings.digitsMode)} ث ·{' '}
                        {subtextSpeedLabel}
                      </span>
                    </div>
                    <Slider
                      ariaLabel="زمن وسرعة كتابة النص الفرعي"
                      min={1.5}
                      max={16}
                      step={0.2}
                      value={subtextWriteSec}
                      onChange={(val) =>
                        setMakerDraft((p) => ({
                          ...p,
                          dedicationSubtextDurationMs: Math.round(val * 1000),
                        }))
                      }
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ink)]">
                        وقفة قراءة الدعاء قبل الانتقال للتوقيع
                      </span>
                      <span className="font-semibold text-[var(--primary)] tabular-nums">
                        {toArabicDigits(
                          ((makerDraft.dedicationSubtextHoldMs ?? 1400) / 1000).toFixed(1),
                          settings.digitsMode
                        )}{' '}
                        ث
                      </span>
                    </div>
                    <Slider
                      ariaLabel="وقفة قراءة الدعاء"
                      min={0.5}
                      max={6}
                      step={0.1}
                      value={(makerDraft.dedicationSubtextHoldMs ?? 1400) / 1000}
                      onChange={(val) =>
                        setMakerDraft((p) => ({
                          ...p,
                          dedicationSubtextHoldMs: Math.round(val * 1000),
                        }))
                      }
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ink)]">
                        زمن كتابة «بقلم إسلام رمضان» بالريشة
                      </span>
                      <span className="font-semibold text-[var(--primary)] tabular-nums">
                        {toArabicDigits(
                          ((makerDraft.penWriteDurationMs ?? 4600) / 1000).toFixed(1),
                          settings.digitsMode
                        )}{' '}
                        ث
                      </span>
                    </div>
                    <Slider
                      ariaLabel="زمن كتابة الاسم بالريشة"
                      min={1.0}
                      max={10}
                      step={0.1}
                      value={(makerDraft.penWriteDurationMs ?? 4600) / 1000}
                      onChange={(val) =>
                        setMakerDraft((p) => ({
                          ...p,
                          penWriteDurationMs: Math.round(val * 1000),
                        }))
                      }
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ink)]">
                        وقفة قصيرة بالمنتصف بعد اكتمال الكتابة
                      </span>
                      <span className="font-semibold text-[var(--primary)] tabular-nums">
                        {toArabicDigits(
                          ((makerDraft.makerHoldDurationMs ?? 700) / 1000).toFixed(1),
                          settings.digitsMode
                        )}{' '}
                        ث
                      </span>
                    </div>
                    <Slider
                      ariaLabel="وقفة قصيرة بعد اكتمال الكتابة"
                      min={0.3}
                      max={5}
                      step={0.1}
                      value={(makerDraft.makerHoldDurationMs ?? 700) / 1000}
                      onChange={(val) =>
                        setMakerDraft((p) => ({
                          ...p,
                          makerHoldDurationMs: Math.round(val * 1000),
                        }))
                      }
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ink)]">
                        زمن سحب التوقيع للأسفل
                      </span>
                      <span className="font-semibold text-[var(--primary)] tabular-nums">
                        {toArabicDigits(
                          ((makerDraft.makerSlideDurationMs ?? 1350) / 1000).toFixed(1),
                          settings.digitsMode
                        )}{' '}
                        ث
                      </span>
                    </div>
                    <Slider
                      ariaLabel="زمن سحب التوقيع للأسفل"
                      min={0.5}
                      max={3}
                      step={0.1}
                      value={(makerDraft.makerSlideDurationMs ?? 1350) / 1000}
                      onChange={(val) =>
                        setMakerDraft((p) => ({
                          ...p,
                          makerSlideDurationMs: Math.round(val * 1000),
                        }))
                      }
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ink)]">
                        زمن تفتّح صورة القارئ وكتابة اسمه
                      </span>
                      <span className="font-semibold text-[var(--primary)] tabular-nums">
                        {toArabicDigits(
                          ((makerDraft.reciterDurationMs ?? 4400) / 1000).toFixed(1),
                          settings.digitsMode
                        )}{' '}
                        ث
                      </span>
                    </div>
                    <Slider
                      ariaLabel="زمن تفتّح صورة القارئ وكتابة اسمه"
                      min={1.8}
                      max={10}
                      step={0.1}
                      value={(makerDraft.reciterDurationMs ?? 4400) / 1000}
                      onChange={(val) =>
                        setMakerDraft((p) => ({
                          ...p,
                          reciterDurationMs: Math.round(val * 1000),
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Play className="w-4 h-4" />}
                    onClick={() => setPreviewSplash(true)}
                  >
                    معاينة الافتتاحية كاملة
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<RotateCcw className="w-4 h-4" />}
                    onClick={handleResetSplashTimings}
                  >
                    استعادة الافتراضي
                  </Button>
                </div>
              </Surface>

              <Surface variant="inset" padding="md" className="space-y-3">
                <div className="text-xs font-semibold text-[var(--primary)]">
                  إضافة قناة تواصل
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <Select
                    label="منصة التواصل"
                    ariaLabel="منصة التواصل"
                    value={newPlatform}
                    onChange={(v) => setNewPlatform(v as MakerPlatform)}
                    options={PLATFORMS.map((p) => ({ value: p.id, label: p.label }))}
                    className="bg-[var(--surface)]"
                  />
                  <input
                    type="text"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="الاسم الظاهر"
                    className="min-h-[44px] px-3 rounded-sm bg-[var(--surface)] border border-[var(--line)] text-xs"
                  />
                  <input
                    type="text"
                    value={newValue}
                    onChange={(e) => setNewValue(e.target.value)}
                    placeholder={PLATFORMS.find((p) => p.id === newPlatform)?.placeholder}
                    dir="ltr"
                    className="min-h-[44px] px-3 rounded-sm bg-[var(--surface)] border border-[var(--line)] text-xs"
                  />
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Plus className="w-4 h-4" />}
                  onClick={handleAddChannel}
                >
                  إضافة القناة
                </Button>
              </Surface>

              {makerDraft.channels.length > 0 && (
                <ListGroup title="القنوات المضافة">
                  {makerDraft.channels.map((ch, idx) => (
                    <ListRow
                      key={ch.id}
                      title={ch.label}
                      subtitle={ch.value}
                      trailing={
                        <div className="flex items-center gap-1">
                          <IconButton
                            label="لأعلى"
                            variant="ghost"
                            onClick={() => handleMoveChannel(idx, -1)}
                          >
                            <ArrowUp className="w-4 h-4" />
                          </IconButton>
                          <IconButton
                            label="لأسفل"
                            variant="ghost"
                            onClick={() => handleMoveChannel(idx, 1)}
                          >
                            <ArrowDown className="w-4 h-4" />
                          </IconButton>
                          <IconButton
                            label={ch.visible ? 'إخفاء' : 'إظهار'}
                            variant="ghost"
                            onClick={() =>
                              setMakerDraft((p) => ({
                                ...p,
                                channels: p.channels.map((c) =>
                                  c.id === ch.id ? { ...c, visible: !c.visible } : c
                                ),
                              }))
                            }
                          >
                            {ch.visible ? (
                              <Eye className="w-4 h-4 text-[var(--success)]" />
                            ) : (
                              <EyeOff className="w-4 h-4" />
                            )}
                          </IconButton>
                          <IconButton
                            label="حذف القناة"
                            variant="ghost"
                            onClick={() =>
                              setMakerDraft((p) => ({
                                ...p,
                                channels: p.channels.filter((c) => c.id !== ch.id),
                              }))
                            }
                            className="text-[var(--danger)]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </IconButton>
                        </div>
                      }
                    />
                  ))}
                </ListGroup>
              )}

              <Button
                variant="primary"
                fullWidth
                loading={savingMaker}
                onClick={handleSaveMaker}
              >
                حفظ ونشر بطاقة الصانع
              </Button>
            </Surface>

            <div className="lg:col-span-5 space-y-4">
              <Surface variant="default" padding="lg" className="text-center space-y-3">
                <div className="text-xs font-semibold text-[var(--ink-2)]">معاينة التوقيع</div>
                <MakerSignature
                  size="md"
                  label={makerDraft.makerTitle || 'بقلم إسلام رمضان'}
                />
                <p className="text-xs text-[var(--ink-2)]">
                  {makerDraft.introCreditSubtext}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {makerDraft.channels
                    .filter((c) => c.visible)
                    .map((c) => (
                      <span
                        key={c.id}
                        className="px-3 py-1 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs font-semibold"
                      >
                        {c.label}
                      </span>
                    ))}
                </div>
                <p className="text-xs text-[var(--ink-2)] pt-2 border-t border-[var(--line)]">
                  {makerDraft.copyrightText}
                </p>
              </Surface>

              <Surface variant="elevated" padding="lg" className="space-y-4">
                <div>
                  <h3 className="font-amiri text-lg font-bold text-[var(--primary)]">
                    تغيير صورة القارئ واسمه
                  </h3>
                  <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                    تُحدَّث صورة القارئ فورًا داخل التطبيق وأيقونة المتصفح وشاشة القفل دون إعادة تثبيت. أما أيقونة الشاشة الرئيسية المثبّتة على الهاتف فيمنع أندرويد وآيفون استبدالها بصورة خارجية عن بُعد، وتُحدَّث مع إصدار APK الجديد الذي يُثبَّت الآن فوق النسخة السابقة كتحديث مباشر.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                    اسم القارئ الظاهر
                  </label>
                  <input
                    type="text"
                    value={reciterNameDraft}
                    onChange={(e) => setReciterNameDraft(e.target.value)}
                    placeholder="القارئ فريد حسين"
                    className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
                  />
                </div>

                <ReciterImageEditor
                  avatarUrl={reciterAvatarDraft}
                  altName={reciterNameDraft}
                  focalX={reciterFocalX}
                  focalY={reciterFocalY}
                  onAvatarChange={setReciterAvatarDraft}
                  onFocalXChange={setReciterFocalX}
                  onFocalYChange={setReciterFocalY}
                />

                <Button
                  variant="primary"
                  fullWidth
                  loading={savingReciter}
                  onClick={handleSaveReciterPortrait}
                >
                  حفظ صورة القارئ واسمه
                </Button>
              </Surface>
            </div>
          </div>
        )}

        {tab === 'users' && (
          <div className="space-y-4">
            <Surface variant="inset" padding="md" className="space-y-3 text-xs text-[var(--ink-2)] leading-relaxed">
              <p>
                يمكنك ترقية أي مستخدم مسجّل إلى صلاحية <strong>القارئ</strong> (الاستوديو) أو إعادته إلى <strong>مستمع</strong> مباشرة هنا عبر مستندات{' '}
                <span dir="ltr">roles/&#123;uid&#125;</span>. لحفظ التعديلات في السحابة، يجب نشر أحدث نسخة من{' '}
                <span dir="ltr">firestore.rules</span> في Firebase Console.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  icon={copiedRules ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  onClick={handleCopyFirestoreRules}
                >
                  {copiedRules ? 'تم نسخ القواعد' : 'نسخ قواعد firestore.rules'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Copy className="w-3.5 h-3.5" />}
                  onClick={async () => {
                    const text = 'فريق دعم تطبيق القارئ فريد حسين';
                    try {
                      await navigator.clipboard.writeText(text);
                      showToast('تم نسخ اسم المرسل: فريق دعم تطبيق القارئ فريد حسين', 'success');
                    } catch {
                      showToast(text, 'info');
                    }
                  }}
                >
                  نسخ اسم المرسل
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Copy className="w-3.5 h-3.5" />}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(verifyEmailTemplateHtml);
                      showToast('تم نسخ كود HTML لقالب التحقق جاهزًا للصق.', 'success');
                    } catch {
                      showToast('تعذر النسخ التلقائي — افتح public/email-templates/verify-email.html', 'warning');
                    }
                  }}
                >
                  نسخ HTML التحقق
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Copy className="w-3.5 h-3.5" />}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(resetPasswordTemplateHtml);
                      showToast('تم نسخ كود HTML لقالب كلمة المرور جاهزًا للصق في Firebase.', 'success');
                    } catch {
                      showToast('تعذر النسخ التلقائي — افتح public/email-templates/reset-password.html', 'warning');
                    }
                  }}
                >
                  نسخ HTML كلمة المرور
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
                <a
                  href={`${import.meta.env.BASE_URL || '/'}email-templates/verify-email.html`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[var(--primary)] font-semibold underline"
                >
                  معاينة قالب التحقق HTML
                </a>
                <a
                  href={`${import.meta.env.BASE_URL || '/'}email-templates/reset-password.html`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[var(--primary)] font-semibold underline"
                >
                  معاينة قالب كلمة المرور HTML
                </a>
              </div>
            </Surface>

            {user.emailVerified === false && (
              <Surface
                variant="default"
                padding="sm"
                className="bg-[var(--danger-tint)] border-[var(--danger)] text-[var(--danger)] text-xs font-semibold leading-relaxed space-y-2"
              >
                <p>
                  بريدك الإلكتروني غير موثّق حاليًا في جلسة الدخول. قواعد الأمان تشترط توثيق البريد (أو الدخول عبر Google) للسماح بالكتابة في السحابة.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={sendingVerify}
                    onClick={handleResendVerifyEmail}
                  >
                    إعادة إرسال رابط التوثيق
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={refreshingVerify}
                    onClick={handleRefreshVerifyStatus}
                  >
                    تحديث حالة التوثيق
                  </Button>
                </div>
              </Surface>
            )}

            {roleActionError && (
              <Surface
                variant="default"
                padding="md"
                className="bg-[var(--danger-tint)] border-[var(--danger)] text-[var(--danger)] text-xs space-y-2 leading-relaxed"
              >
                <p className="font-semibold">
                  تعذر حفظ الصلاحية في السحابة — رمز الخطأ: <span dir="ltr">{roleActionError.code}</span>
                </p>
                <p className="text-[var(--ink)]">{roleActionError.detail}</p>
                <Button
                  size="sm"
                  variant="secondary"
                  icon={copiedRules ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  onClick={handleCopyFirestoreRules}
                >
                  {copiedRules ? 'تم النسخ للحافظة' : 'نسخ القواعد للنشر في Firebase Console'}
                </Button>
              </Surface>
            )}

            <div className="flex items-center gap-2 min-w-0">
              <div className="relative flex-1 min-w-0">
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="ابحث بالاسم أو البريد الإلكتروني..."
                  className="w-full min-w-0 min-h-[44px] ps-10 pe-4 rounded-sm bg-[var(--surface)] border border-[var(--line)] text-sm"
                />
                <Search className="w-4 h-4 text-[var(--gold)] absolute start-3.5 top-1/2 -translate-y-1/2" />
              </div>
              <IconButton
                label="تحديث القائمة"
                variant="surface"
                disabled={loadingUsers}
                onClick={loadUsers}
              >
                <RefreshCw className={`w-4 h-4 ${loadingUsers ? 'animate-spin' : ''}`} />
              </IconButton>
            </div>

            {usersError && (
              <Surface
                variant="default"
                padding="sm"
                className="bg-[var(--danger-tint)] border-[var(--danger)] text-[var(--danger)] text-xs font-semibold"
              >
                {usersError}
              </Surface>
            )}

            {loadingUsers ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-[var(--ink-2)]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري تحميل المستخدمين...</span>
              </div>
            ) : filteredUsers.length === 0 ? (
              <EmptyState title="لا يوجد مستخدمون مطابقون لبحثك" />
            ) : (
              <ListGroup title={`المستخدمون (${toArabicDigits(filteredUsers.length, settings.digitsMode)})`}>
                {filteredUsers.map((u) => {
                  const isBootstrapReader =
                    (u.email || '').trim().toLowerCase() === BOOTSTRAP_READER_EMAIL;
                  const explicitRole = roleDocsMap[u.uid];
                  const effectiveRole =
                    explicitRole || (isBootstrapReader ? 'reader' : u.role || 'listener');
                  const friendlyName = deriveDisplayName(u.displayName, u.email);
                  const isSelf = u.uid === user.uid;
                  const isBusy = updatingRoleUid === u.uid;
                  const subtitleText = isBootstrapReader
                    ? explicitRole === 'listener'
                      ? `${u.email || u.uid} · قارئ مُعطّل بواسطة المالك`
                      : `${u.email || u.uid} · قارئ افتراضي (قابل للتعديل)`
                    : u.email || u.uid;
                  return (
                    <ListRow
                      key={u.uid}
                      title={friendlyName}
                      subtitle={subtitleText}
                      trailing={
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-xs font-semibold px-2.5 py-1 rounded-sm bg-[var(--primary-tint)] text-[var(--primary)]">
                            {effectiveRole === 'owner'
                              ? 'مالك'
                              : effectiveRole === 'reader'
                                ? 'قارئ'
                                : 'مستمع'}
                          </span>
                          {effectiveRole !== 'owner' && !isSelf && (
                            <>
                              <Button
                                size="sm"
                                variant={effectiveRole === 'reader' ? 'ghost' : 'secondary'}
                                loading={isBusy}
                                onClick={() =>
                                  handleToggleUserReaderRole(
                                    u,
                                    effectiveRole === 'reader' ? 'listener' : 'reader'
                                  )
                                }
                              >
                                {effectiveRole === 'reader' ? 'إرجاع لمستمع' : 'ترقية لقارئ'}
                              </Button>
                              <IconButton
                                label={`حذف ${friendlyName}`}
                                variant="ghost"
                                onClick={() => setDeleteUserTarget(u)}
                                className="text-[var(--danger)]"
                              >
                                <Trash2 className="w-4 h-4" />
                              </IconButton>
                            </>
                          )}
                        </div>
                      }
                    />
                  );
                })}
              </ListGroup>
            )}
          </div>
        )}

        {tab === 'recitations' && (
          <div className="space-y-4">
            <Segmented
              ariaLabel="تصفية التلاوات"
              value={recFilter}
              onChange={setRecFilter}
              options={[
                { value: 'all', label: 'الكل' },
                { value: 'published', label: 'منشورة' },
                { value: 'needs_review', label: 'مراجعة' },
                { value: 'draft', label: 'مسودة' },
              ]}
            />

            {filteredRecitations.length === 0 ? (
              <EmptyState title="لا توجد تلاوات في هذا التصنيف" />
            ) : (
              <ListGroup title={`التلاوات (${toArabicDigits(filteredRecitations.length, settings.digitsMode)})`}>
                {filteredRecitations.map((r) => (
                  <ListRow
                    key={r.id}
                    title={r.surahName}
                    subtitle={`${toArabicDigits(r.duration, settings.digitsMode)} ث · ${toArabicDigits(
                      r.listenCount || 0,
                      settings.digitsMode
                    )} استماع`}
                    trailing={
                      <div className="flex items-center gap-1.5">
                        <Select
                          size="sm"
                          label={`حالة ${r.surahName}`}
                          ariaLabel={`حالة ${r.surahName}`}
                          value={r.status || 'published'}
                          onChange={(val) =>
                            handleUpdateRecStatus(
                              r,
                              val as 'published' | 'needs_review' | 'draft'
                            )
                          }
                          options={[
                            { value: 'published', label: 'منشورة' },
                            { value: 'needs_review', label: 'مراجعة' },
                            { value: 'draft', label: 'مسودة' },
                          ]}
                          className="w-24"
                        />
                        <IconButton
                          label="التزامن"
                          variant="surface"
                          onClick={() => navigate(`/studio/sync/${r.id}`)}
                        >
                          <Sliders className="w-4 h-4 text-[var(--primary)]" />
                        </IconButton>
                        <IconButton
                          label="حذف آمن"
                          variant="ghost"
                          onClick={() => setDeleteTarget(r)}
                          className="text-[var(--danger)]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </IconButton>
                      </div>
                    }
                  />
                ))}
              </ListGroup>
            )}
          </div>
        )}

        {tab === 'orphans' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-[var(--ink-2)]">
                مسارات التخزين التي حُذفت أو استُبدلت لإزالتها لاحقًا من Firebase Storage بأمان.
              </p>
              <IconButton label="تحديث اليتامى" variant="surface" onClick={loadOrphans}>
                <RefreshCw className={`w-4 h-4 ${loadingOrphans ? 'animate-spin' : ''}`} />
              </IconButton>
            </div>

            {orphans.length === 0 ? (
              <EmptyState title="طابور الملفات اليتيمة فارغ" />
            ) : (
              <ListGroup title="الملفات المدرجة للتنظيف">
                {orphans.map((o) => (
                  <ListRow
                    key={o.id}
                    title={o.storagePath}
                    subtitle={`سورة ${toArabicDigits(o.surahNumber, settings.digitsMode)} · ${
                      o.reason === 'replaced' ? 'استبدال' : 'حذف'
                    }`}
                    trailing={
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => handleDismissOrphan(o)}
                      >
                        تمت المعالجة
                      </Button>
                    }
                  />
                ))}
              </ListGroup>
            )}
          </div>
        )}

        {tab === 'audit' && (
          <div className="space-y-4">
            <Surface variant="inset" padding="md" className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold">
              <span className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[var(--gold)]" />
                <span>سجل الإجراءات الإدارية والرقابية</span>
              </span>
              <span className="text-[var(--primary)]">
                إجمالي الاستماع: {toArabicDigits(totalListens, settings.digitsMode)}
              </span>
            </Surface>

            {loadingLogs ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-[var(--ink-2)]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>جاري جلب السجل...</span>
              </div>
            ) : auditLogs.length === 0 ? (
              <EmptyState title="لا توجد عمليات مسجلة في السجل حتى الآن" />
            ) : (
              <ListGroup title="أحدث العمليات">
                {auditLogs.map((log) => (
                  <ListRow
                    key={log.id}
                    title={log.summary}
                    subtitle={`${log.action} · ${log.target}`}
                    trailing={
                      <span className="text-xs text-[var(--ink-2)]">
                        {new Date(log.timestamp).toLocaleDateString('ar-EG')}
                      </span>
                    }
                  />
                ))}
              </ListGroup>
            )}
          </div>
        )}
      </div>

      <Sheet
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="تأكيد حذف التلاوة"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              إلغاء
            </Button>
            <Button variant="danger" loading={deletingRec} onClick={handleConfirmDeleteRec}>
              حذف نهائي
            </Button>
          </div>
        }
      >
        <p className="text-sm text-[var(--ink)]">
          هل أنت متأكد من حذف تلاوة <strong>{deleteTarget?.surahName}</strong> نهائيًا؟ سيُدرج مسار التخزين إن وُجد في طابور اليتامى.
        </p>
      </Sheet>

      <Sheet
        open={Boolean(deleteUserTarget)}
        onClose={() => setDeleteUserTarget(null)}
        title="تأكيد إزالة المستخدم"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setDeleteUserTarget(null)}>
              إلغاء
            </Button>
            <Button variant="danger" loading={deletingUser} onClick={handleConfirmDeleteUser}>
              إزالة وإلغاء الصلاحية
            </Button>
          </div>
        }
      >
        <div className="space-y-2 text-sm text-[var(--ink)] leading-relaxed">
          <p>
            هل أنت متأكد من إزالة <strong>{deleteUserTarget ? deriveDisplayName(deleteUserTarget.displayName, deleteUserTarget.email) : ''}</strong> ({deleteUserTarget?.email || deleteUserTarget?.uid}) من قائمة المستخدمين وإلغاء صلاحياته في السحابة؟
          </p>
          <p className="text-xs text-[var(--ink-2)]">
            ملاحظة: لحذف بيانات الدخول نهائيًا من المصادقة (Firebase Auth)، يمكنك أيضًا حذف الحساب من <span dir="ltr">Firebase Console ← Authentication ← Users</span>.
          </p>
        </div>
      </Sheet>
      {previewSplash && (
        <SplashScreen
          makerConfig={makerDraft}
          reciterProfile={reciterProfile}
          isPreview
          onDismiss={() => setPreviewSplash(false)}
        />
      )}
    </div>
  );
};
