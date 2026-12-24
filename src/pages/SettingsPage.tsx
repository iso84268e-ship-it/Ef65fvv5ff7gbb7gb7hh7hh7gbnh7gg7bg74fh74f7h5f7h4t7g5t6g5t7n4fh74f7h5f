import React, { useEffect, useState } from 'react';
import {
  Activity,
  Bell,
  Check,
  Download,
  HardDrive,
  LogOut,
  MapPin,
  Palette,
  RefreshCw,
  Shield,
  Trash2,
  Type,
  User as UserIcon,
} from 'lucide-react';
import { BASMALAH_TEXT } from '../data/quranData';
import { SAKINA_THEME_OPTIONS, mapLegacyThemeToSakina } from '../design/theme';
import { toArabicDigits } from '../utils/arabicNumbers';
import {
  AUDIO_CACHE_UPDATED_EVENT,
  clearAllCachedAudio,
  getCachedStorageBytes,
} from '../services/audioCache';
import { loadStoredPrayerPrefs } from '../services/prayerTimes';
import { planRollingNotifications } from '../services/notificationPlanner';
import {
  refreshCurrentUserProfile,
  resendCurrentUserVerification,
} from '../services/firebase';
import {
  Button,
  ListGroup,
  ListRow,
  ScreenHeader,
  Segmented,
  Slider,
  Surface,
  Switch,
} from '../design/ui';
import { SyncCalibrationSheet } from '../components/SyncCalibrationSheet';
import { buildShareableLibraryPack, triggerJsonDownload } from '../services/offlineLibrary';
import { requestAndSaveCurrentLocation } from '../services/permissions';
import {
  checkForLightweightUpdate,
  formatMegabytes,
  installLightweightDeltaUpdate,
  type DeltaProgressEvent,
  type UpdateEvaluation,
} from '../services/appUpdateChecker';
import { usePlayerStore, useUiStore, useUserDataStore } from '../stores';

export const SettingsPage: React.FC = () => {
  const user = useUserDataStore((s) => s.user);
  const settings = useUserDataStore((s) => s.settings);
  const favorites = useUserDataStore((s) => s.favorites);
  const bookmarks = useUserDataStore((s) => s.bookmarks);
  const history = useUserDataStore((s) => s.history);
  const setUser = useUserDataStore((s) => s.setUser);
  const updateSettings = useUserDataStore((s) => s.updateSettings);

  const showToast = useUiStore((s) => s.showToast);
  const setAuthSheetOpen = useUiStore((s) => s.setAuthSheetOpen);
  const setLogoutModalOpen = useUiStore((s) => s.setLogoutModalOpen);
  const setLegalDoc = useUiStore((s) => s.setLegalDoc);

  const [cachedBytes, setCachedBytes] = useState(0);
  const [notifBusy, setNotifBusy] = useState(false);
  const [locBusy, setLocBusy] = useState(false);
  const [calibOpen, setCalibOpen] = useState(false);
  const [btOpen, setBtOpen] = useState(false);
  const [verifyingBusy, setVerifyingBusy] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [updateEval, setUpdateEval] = useState<UpdateEvaluation | null>(null);
  const [updateProgress, setUpdateProgress] = useState<DeltaProgressEvent | null>(null);

  const recitations = usePlayerStore((s) => s.recitations);
  const bundledCount = recitations.filter((r) => r.isBundled).length;

  const activeThemeMode = mapLegacyThemeToSakina(settings.theme);

  useEffect(() => {
    const refreshBytes = () => {
      getCachedStorageBytes().then(setCachedBytes).catch(() => {});
    };
    refreshBytes();
    window.addEventListener(AUDIO_CACHE_UPDATED_EVENT, refreshBytes);
    return () => window.removeEventListener(AUDIO_CACHE_UPDATED_EVENT, refreshBytes);
  }, []);

  const handleClearCache = async () => {
    await clearAllCachedAudio();
    setCachedBytes(0);
    showToast('تم تفريغ ذاكرة السور المحفوظة بنجاح', 'success');
  };

  const handleScheduleNotifications = async () => {
    setNotifBusy(true);
    try {
      const prefs = loadStoredPrayerPrefs();
      const res = await planRollingNotifications({
        enabledPrayers: settings.notifAdhan ? prefs.enabledPrayers : {},
        azkarMorning: settings.notifAzkarMorning,
        azkarEvening: settings.notifAzkarEvening,
        days: 7,
      });
      showToast(res.message, res.granted ? 'success' : 'warning');
    } finally {
      setNotifBusy(false);
    }
  };

  const handleRequestLocation = async () => {
    setLocBusy(true);
    try {
      const res = await requestAndSaveCurrentLocation();
      showToast(res.message, res.granted ? 'success' : 'warning');
    } finally {
      setLocBusy(false);
    }
  };

  const handleExportData = () => {
    const bundle = {
      exportedAt: new Date().toISOString(),
      settings,
      favorites,
      bookmarks,
      history,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sakina-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('تم تصدير نسخة بياناتك بنجاح', 'success');
  };

  const handleExportLibraryPack = () => {
    const pack = buildShareableLibraryPack(recitations);
    triggerJsonDownload(`fareed-library-${new Date().toISOString().slice(0, 10)}.json`, pack);
    showToast('تم تصدير قائمة المكتبة بدون أي بيانات حساب.', 'success');
  };

  const handleResendVerification = async () => {
    setVerifyingBusy(true);
    try {
      await resendCurrentUserVerification();
      showToast('تم إرسال رابط التفعيل إلى بريدك الإلكتروني', 'success');
    } catch {
      showToast('تعذر إرسال رابط التفعيل الآن', 'danger');
    } finally {
      setVerifyingBusy(false);
    }
  };

  const handleCheckVerified = async () => {
    setVerifyingBusy(true);
    try {
      const updated = await refreshCurrentUserProfile();
      if (updated) {
        setUser(updated);
        showToast(
          updated.emailVerified
            ? 'تم توثيق بريدك الإلكتروني بنجاح'
            : 'لم يُفعَّل البريد بعد؛ افتح الرسالة في بريدك أولًا',
          updated.emailVerified ? 'success' : 'warning'
        );
      }
    } catch {
      showToast('تعذر التحقق من حالة التفعيل الآن', 'danger');
    } finally {
      setVerifyingBusy(false);
    }
  };

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateProgress(null);
    try {
      const res = await checkForLightweightUpdate();
      if (res.ok && res.evaluation) {
        setUpdateEval(res.evaluation);
        showToast(res.evaluation.message, res.evaluation.status === 'up_to_date' ? 'success' : 'info');
      } else {
        showToast(res.error || 'تعذر التحقق من التحديثات الآن.', 'warning');
      }
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleApplyDeltaUpdate = async () => {
    if (!updateEval) return;
    setInstallingUpdate(true);
    try {
      const res = await installLightweightDeltaUpdate(updateEval, (evt) => {
        setUpdateProgress(evt);
      });
      showToast(res.message, res.ok ? 'success' : 'warning');
    } finally {
      setInstallingUpdate(false);
    }
  };

  const formatStorageLabel = (bytes: number) => {
    if (bytes <= 0) return 'لا توجد تلاوات محفوظة';
    const mb = (bytes / (1024 * 1024)).toFixed(1);
    return `${toArabicDigits(mb, settings.digitsMode)} ميجابايت`;
  };

  const readingModeValue =
    settings.readingMode === 'pages' || settings.readingMode === 'ayah'
      ? settings.readingMode
      : 'flow';

  return (
    <div className="min-h-dvh flex flex-col overflow-x-clip">
      <ScreenHeader title="الإعدادات" backTo="/more" />

      <div className="max-w-3xl w-full mx-auto px-4 py-4 space-y-5">
        {/* 1. Sakina 6 Themes */}
        <Surface variant="default" padding="md" className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--primary)]">
            <Palette className="w-4 h-4" />
            <span>المظهر والسمات</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {SAKINA_THEME_OPTIONS.map((t) => {
              const active = activeThemeMode === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => updateSettings({ theme: t.id })}
                  className={`p-3 rounded-md border text-start transition-colors cursor-pointer space-y-1 ${
                    active
                      ? 'bg-[var(--primary-tint)] border-[var(--primary)]'
                      : 'bg-[var(--surface-2)] border-[var(--line)] hover:border-[var(--line-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--ink)]">{t.label}</span>
                    {active && <Check className="w-4 h-4 text-[var(--primary)] shrink-0" />}
                  </div>
                  <p className="text-xs text-[var(--ink-2)] leading-snug">{t.description}</p>
                </button>
              );
            })}
          </div>
        </Surface>

        {/* 2. Mushaf Typography & Digits */}
        <Surface variant="default" padding="md" className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--primary)]">
              <Type className="w-4 h-4" />
              <span>خط المصحف والأرقام</span>
            </div>
            <span className="text-xs font-semibold tabular-nums text-[var(--primary)]">
              {toArabicDigits(Math.round(settings.fontSizeScale * 100), settings.digitsMode)}٪
            </span>
          </div>

          <Slider
            min={0.85}
            max={1.45}
            step={0.05}
            value={settings.fontSizeScale}
            ariaLabel="حجم خط المصحف"
            onChange={(val) => updateSettings({ fontSizeScale: val })}
          />

          <div className="p-3.5 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-center">
            <p
              style={{ fontSize: `${1.25 * settings.fontSizeScale}rem` }}
              className="font-amiri text-[var(--ink)] leading-loose"
            >
              {BASMALAH_TEXT}
            </p>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs text-[var(--ink-2)]">نمط قراءة المصحف الافتراضي</span>
            <Segmented
              value={readingModeValue}
              onChange={(val) => updateSettings({ readingMode: val })}
              ariaLabel="نمط قراءة المصحف"
              className="w-full"
              options={[
                { value: 'flow', label: 'متصل' },
                { value: 'pages', label: 'صفحات' },
                { value: 'ayah', label: 'آية بآية' },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs text-[var(--ink-2)]">نمط الأرقام في الواجهة</span>
            <Segmented
              value={settings.digitsMode}
              onChange={(val) => updateSettings({ digitsMode: val })}
              ariaLabel="نمط الأرقام"
              className="w-full"
              options={[
                { value: 'arabic', label: 'أرقام عربية (١٢٣)' },
                { value: 'latin', label: 'أرقام لاتينية (123)' },
              ]}
            />
          </div>
        </Surface>

        {/* 3. Audio, Interactions & Downloads */}
        <ListGroup title="التلاوة والتنزيل">
          <ListRow
            title="تشغيل السورة التالية تلقائيًا"
            subtitle="الانتقال للسورة التالية عند انتهاء التلاوة"
            trailing={
              <Switch
                checked={settings.autoPlayNextSurah}
                onChange={(v) => updateSettings({ autoPlayNextSurah: v })}
                ariaLabel="تشغيل السورة التالية تلقائيًا"
              />
            }
          />
          <ListRow
            title="التمرير التلقائي للآية النشطة"
            subtitle="تتبّع الآية المتلوة تلقائيًا أثناء التشغيل"
            trailing={
              <Switch
                checked={settings.autoScrollToAyah}
                onChange={(v) => updateSettings({ autoScrollToAyah: v })}
                ariaLabel="التمرير التلقائي للآية"
              />
            }
          />
          <ListRow
            title="التنزيل عبر الواي فاي فقط"
            subtitle="الحفاظ على باقة بيانات الهاتف"
            trailing={
              <Switch
                checked={settings.downloadWifiOnly}
                onChange={(v) => updateSettings({ downloadWifiOnly: v })}
                ariaLabel="التنزيل عبر الواي فاي فقط"
              />
            }
          />
          <ListRow
            title="الاهتزاز اللمسي اللطيف"
            trailing={
              <Switch
                checked={settings.hapticsEnabled}
                onChange={(v) => updateSettings({ hapticsEnabled: v })}
                ariaLabel="الاهتزاز اللمسي"
              />
            }
          />
          <ListRow
            title="نقرة المسبحة والأذكار"
            trailing={
              <Switch
                checked={settings.masbahaSoundEnabled}
                onChange={(v) => updateSettings({ masbahaSoundEnabled: v })}
                ariaLabel="نقرة المسبحة"
              />
            }
          />
        </ListGroup>

        {/* 4. Notifications */}
        <Surface variant="default" padding="md" className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--primary)]">
            <Bell className="w-4 h-4" />
            <span>الإشعارات والتنبيهات</span>
          </div>

          <ListGroup>
            <ListRow
              title="تنبيهات مواقيت الصلاة"
              trailing={
                <Switch
                  checked={settings.notifAdhan}
                  onChange={(v) => updateSettings({ notifAdhan: v })}
                  ariaLabel="تنبيهات مواقيت الصلاة"
                />
              }
            />
            <ListRow
              title="تذكير أذكار الصباح (نصي صامت)"
              subtitle="بدون صوت مزعج"
              trailing={
                <Switch
                  checked={settings.notifAzkarMorning}
                  onChange={(v) => updateSettings({ notifAzkarMorning: v })}
                  ariaLabel="تذكير أذكار الصباح"
                />
              }
            />
            <ListRow
              title="تذكير أذكار المساء (نصي صامت)"
              subtitle="بدون صوت مزعج"
              trailing={
                <Switch
                  checked={settings.notifAzkarEvening}
                  onChange={(v) => updateSettings({ notifAzkarEvening: v })}
                  ariaLabel="تذكير أذكار المساء"
                />
              }
            />
            <ListRow
              title="التلاوات المنشورة حديثًا"
              trailing={
                <Switch
                  checked={settings.notifNewRecitations}
                  onChange={(v) => updateSettings({ notifNewRecitations: v })}
                  ariaLabel="إشعارات التلاوات الجديدة"
                />
              }
            />
          </ListGroup>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Button
              variant="secondary"
              fullWidth
              loading={locBusy}
              icon={<MapPin className="w-4 h-4" />}
              onClick={handleRequestLocation}
            >
              تحديد الموقع (للمواقيت والقبلة)
            </Button>
            <Button
              variant="primary"
              fullWidth
              disabled={notifBusy}
              icon={<Bell className="w-4 h-4" />}
              onClick={handleScheduleNotifications}
            >
              {notifBusy ? 'جاري التحديث...' : 'جدولة التنبيهات (٧ أيام)'}
            </Button>
          </div>
        </Surface>

        {/* 5. Collapsible Bluetooth Sync Calibration */}
        <Surface variant="default" padding="md" className="space-y-3">
          <button
            type="button"
            onClick={() => setBtOpen((v) => !v)}
            className="w-full flex items-center justify-between gap-3 text-start cursor-pointer"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--primary)]">
              <Activity className="w-4 h-4" />
              <span>معايرة تزامن البلوتوث</span>
            </div>
            <span className="text-xs text-[var(--ink-2)] tabular-nums" dir="ltr">
              {settings.syncOffsetMs > 0 ? `+${settings.syncOffsetMs}` : settings.syncOffsetMs} ms
            </span>
          </button>

          {btOpen && (
            <div className="pt-2 border-t border-[var(--line)] space-y-3">
              <p className="text-xs text-[var(--ink-2)]">
                عدّل التوقيت بالملي ثانية لمطابقة تظليل الآيات إذا كنت تستخدم سماعات لاسلكية ذات تأخير صوتي.
              </p>
              <Button variant="secondary" fullWidth onClick={() => setCalibOpen(true)}>
                فتح أداة المعايرة الدقيقة
              </Button>
            </div>
          )}
        </Surface>

        {/* 6. Offline Storage & Bundled Shareable Library */}
        <Surface variant="default" padding="md" className="space-y-3 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--primary)]">
              <HardDrive className="w-4 h-4 shrink-0" />
              <span>التخزين المحلي والمكتبة المضمّنة</span>
            </div>
            <span className="text-xs text-[var(--ink-2)] tabular-nums">
              {formatStorageLabel(cachedBytes)}
            </span>
          </div>

          <div className="rounded-sm bg-[var(--surface-2)] border border-[var(--line)] p-3 text-xs text-[var(--ink-2)] leading-relaxed space-y-1">
            <p className="font-semibold text-[var(--ink)]">
              تلاوات مضمّنة داخل التطبيق ({toArabicDigits(bundledCount, settings.digitsMode)})
            </p>
            <p>
              السور المضمّنة (مثل سورة الإنسان) وأصوات الأذان تعمل فورًا بدون إنترنت وتنتقل تلقائيًا عند مشاركة ملف APK، بينما لا ينتقل حسابك أو بياناتك الخاصة أبدًا.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={<Download className="w-4 h-4" />}
              onClick={handleExportLibraryPack}
            >
              تصدير قائمة المكتبة (بدون حساب)
            </Button>
            <Button
              variant="danger"
              size="sm"
              disabled={cachedBytes === 0}
              icon={<Trash2 className="w-4 h-4" />}
              onClick={handleClearCache}
            >
              تفريغ التنزيلات المؤقتة
            </Button>
          </div>
        </Surface>

        {/* 6.5 Lightweight In-Place Delta Updates */}
        <Surface variant="default" padding="md" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--primary)]">
              <RefreshCw className={`w-4 h-4 ${checkingUpdate ? 'animate-spin' : ''}`} />
              <span>التحديث الخفيف داخل التطبيق</span>
            </div>
            <span className="text-xs text-[var(--ink-2)]">٣–٤ م.ب بدلاً من تنزيل التطبيق كاملاً</span>
          </div>

          <p className="text-xs text-[var(--ink-2)] leading-relaxed">
            عند توفر تحسينات للواجهة أو المحتوى أو التوقيتات، يقوم التطبيق بتنزيل الملفات المتغيرة فقط واستبدالها في مكانها دون الحاجة لتنزيل حزمة ٣٨ ميجابايت.
          </p>

          {updateEval && (
            <div className="rounded-sm bg-[var(--surface-2)] border border-[var(--line)] p-3 space-y-2 text-xs">
              <p className="font-semibold text-[var(--ink)]">{updateEval.message}</p>
              {updateProgress && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[var(--ink-2)]">
                    <span>{updateProgress.label}</span>
                    <span className="tabular-nums">{toArabicDigits(updateProgress.percent, settings.digitsMode)}٪</span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--line)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--primary)] transition-all"
                      style={{ width: `${updateProgress.percent}%` }}
                    />
                  </div>
                </div>
              )}
              {updateEval.status === 'delta_available' && (
                <Button
                  variant="primary"
                  size="sm"
                  loading={installingUpdate}
                  onClick={handleApplyDeltaUpdate}
                >
                  تثبيت التحديث الخفيف الآن
                  {updateEval.deltaBytes > 0 ? ` (${formatMegabytes(updateEval.deltaBytes)} م.ب)` : ''}
                </Button>
              )}
              {updateEval.status === 'full_apk_required' && (
                <a
                  href={updateEval.fullApkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[var(--primary)] font-semibold underline"
                >
                  تنزيل الحزمة الكاملة (مطلوب لمرة واحدة)
                </a>
              )}
            </div>
          )}

          <Button
            variant="secondary"
            size="sm"
            loading={checkingUpdate}
            icon={<RefreshCw className="w-4 h-4" />}
            onClick={handleCheckUpdate}
          >
            التحقق من وجود تحديث خفيف
          </Button>
        </Surface>

        {/* 7. Account, Cloud Sync & Legal */}
        <Surface variant="default" padding="md" className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--primary)]">
            <Shield className="w-4 h-4" />
            <span>الحساب والمزامنة السحابية</span>
          </div>

          {user ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 p-3 rounded-md bg-[var(--surface-2)] border border-[var(--line)]">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--ink)] truncate">
                    {user.displayName || 'مستخدم مسجّل'}
                  </div>
                  <div className="text-xs text-[var(--ink-2)] truncate">
                    {user.email} · المزامنة السحابية مفعّلة تلقائيًا
                  </div>
                </div>
                <Button
                  variant="danger"
                  size="sm"
                  icon={<LogOut className="w-4 h-4" />}
                  onClick={() => setLogoutModalOpen(true)}
                >
                  الخروج / الحذف
                </Button>
              </div>

              {user.providerId === 'password' && user.emailVerified === false && (
                <Surface variant="inset" padding="sm" className="space-y-2 border-[var(--gold)]">
                  <p className="text-xs text-[var(--ink)] leading-relaxed">
                    بريدك الإلكتروني غير مفعّل بعد؛ افتح رسالة التفعيل المرسلة لبريدك لاستكمال توثيق الحساب.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={verifyingBusy}
                      onClick={handleResendVerification}
                    >
                      إعادة إرسال الرابط
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={verifyingBusy}
                      onClick={handleCheckVerified}
                    >
                      تحققتُ بالفعل
                    </Button>
                  </div>
                </Surface>
              )}
            </div>
          ) : (
            <Button
              variant="secondary"
              fullWidth
              icon={<UserIcon className="w-4 h-4" />}
              onClick={() => setAuthSheetOpen(true)}
            >
              تسجيل الدخول لمزامنة العلامات والسجل
            </Button>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              icon={<Download className="w-4 h-4" />}
              onClick={handleExportData}
            >
              تصدير بياناتي
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setLegalDoc('privacy')}>
              سياسة الخصوصية
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setLegalDoc('terms')}>
              شروط الاستخدام
            </Button>
          </div>
        </Surface>
      </div>

      <SyncCalibrationSheet
        open={calibOpen}
        onClose={() => setCalibOpen(false)}
        syncOffsetMs={settings.syncOffsetMs}
        digitsMode={settings.digitsMode}
        onSaveOffset={(offsetMs) => updateSettings({ syncOffsetMs: offsetMs })}
      />
    </div>
  );
};
