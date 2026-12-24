import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  Bell,
  BellOff,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Info,
  MapPin,
  Navigation,
  Play,
  RotateCw,
  Search,
  SlidersHorizontal,
  Square,
  Star,
  Volume2,
} from 'lucide-react';
import {
  CALCULATION_METHOD_OPTIONS,
  DEFAULT_PRAYER_OFFSETS,
  PRAYER_PREFS_STORAGE_KEY,
  getHijriDateInfo,
  getMonthlyPrayerSchedule,
  getPrayerTimes,
  getQiblaBearing,
  getResolvedCityFromPrefs,
  loadStoredPrayerPrefs,
  searchGlobalCities,
  type PrayerCity,
  type PrayerNameKey,
  type StoredPrayerPrefs,
} from '../services/prayerTimes';
import {
  planRollingNotifications,
  triggerWebAdhanNotification,
} from '../services/notificationPlanner';
import {
  ADHAN_CATEGORY_LABELS,
  getAdhanVoiceRatings,
  isFajrOnlyVoice,
  resolveActiveAdhanVoice,
  resolveAdhanVoiceForPrayer,
  resolveLocalAdhanResNameForPrayer,
  setAdhanVoiceRating,
} from '../data/adhanVoices';
import {
  getNativeAlarmPermissions,
  isAndroidNative,
  openBatteryOptimizationSettings,
  openExactAlarmSettings,
  playNativeLocalAlarm,
  type NativeAlarmPermissions,
} from '../services/nativeAdhan';
import {
  PRAYER_PREFS_UPDATED_EVENT,
  requestAndSaveCurrentLocation,
} from '../services/permissions';
import { adhanEngine, type AdhanPlaybackState } from '../services/adhanEngine';
import type { AdhanCategory, AdhanVoice } from '../types';
import { toArabicDigits } from '../utils/arabicNumbers';
import { triggerHaptic } from '../platform';
import {
  Button,
  IconButton,
  ListGroup,
  ListRow,
  ScreenHeader,
  Segmented,
  Select,
  Sheet,
  Slider,
  Surface,
} from '../design/ui';
import { QiblaKaaba3D } from '../components/QiblaKaaba3D';
import { usePlayerStore, useUiStore, useUserDataStore } from '../stores';

const PRAYER_LIST: Array<{ key: PrayerNameKey; label: string }> = [
  { key: 'fajr', label: 'الفجر' },
  { key: 'sunrise', label: 'الشروق' },
  { key: 'dhuhr', label: 'الظهر' },
  { key: 'asr', label: 'العصر' },
  { key: 'maghrib', label: 'المغرب' },
  { key: 'isha', label: 'العشاء' },
];

export const PrayerTimesPage: React.FC = () => {
  const navigate = useNavigate();
  const settings = useUserDataStore((s) => s.settings);
  const updateSettings = useUserDataStore((s) => s.updateSettings);
  const adhanVoices = usePlayerStore((s) => s.adhanVoices);
  const selectedAdhanVoiceId = usePlayerStore((s) => s.selectedAdhanVoiceId);
  const setSelectedAdhanVoiceId = usePlayerStore((s) => s.setSelectedAdhanVoiceId);
  const showToast = useUiStore((s) => s.showToast);

  const [prefs, setPrefs] = useState<StoredPrayerPrefs>(() => loadStoredPrayerPrefs());
  const [nowTick, setNowTick] = useState(() => new Date());
  const [citySheetOpen, setCitySheetOpen] = useState(false);
  const [methodSheetOpen, setMethodSheetOpen] = useState(false);
  const [adhanSheetOpen, setAdhanSheetOpen] = useState(false);
  const [adhanCategory, setAdhanCategory] = useState<'all' | 'top_rated' | AdhanCategory>('all');
  const [adhanTargetPrayer, setAdhanTargetPrayer] = useState<'default' | PrayerNameKey>('default');
  const [voiceRatings, setVoiceRatings] = useState<Record<string, number>>(() =>
    getAdhanVoiceRatings()
  );
  const [adhanState, setAdhanState] = useState<AdhanPlaybackState>(() => adhanEngine.getState());
  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<PrayerCity[]>([]);
  const [manualLat, setManualLat] = useState('30.0444');
  const [manualLng, setManualLng] = useState('31.2357');
  const [schedulingNotif, setSchedulingNotif] = useState(false);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    const onPrefsUpdated = () => setPrefs(loadStoredPrayerPrefs());
    window.addEventListener(PRAYER_PREFS_UPDATED_EVENT, onPrefsUpdated);
    return () => window.removeEventListener(PRAYER_PREFS_UPDATED_EVENT, onPrefsUpdated);
  }, []);

  useEffect(() => {
    return adhanEngine.subscribe(setAdhanState);
  }, []);

  const enabledAdhanVoices = useMemo(
    () => adhanVoices.filter((v) => v.enabled !== false),
    [adhanVoices]
  );

  const activeAdhanVoice = useMemo(
    () => resolveActiveAdhanVoice(adhanVoices, selectedAdhanVoiceId),
    [adhanVoices, selectedAdhanVoiceId]
  );

  const isTargetNonFajr =
    adhanTargetPrayer !== 'default' && adhanTargetPrayer !== 'fajr';

  const filteredAdhanVoices = useMemo(() => {
    const base = enabledAdhanVoices.filter((v) =>
      isTargetNonFajr ? !isFajrOnlyVoice(v) : true
    );
    if (adhanCategory === 'top_rated') {
      return [...base].sort((a, b) => (voiceRatings[b.id] || 0) - (voiceRatings[a.id] || 0));
    }
    return adhanCategory === 'all'
      ? base
      : base.filter((v) => v.category === adhanCategory);
  }, [enabledAdhanVoices, adhanCategory, isTargetNonFajr, voiceRatings]);

  const handleRateVoice = (voiceId: string, stars: number) => {
    const current = voiceRatings[voiceId] || 0;
    const nextStars = current === stars ? 0 : stars;
    const updated = setAdhanVoiceRating(voiceId, nextStars);
    setVoiceRatings(updated);
    triggerHaptic('light', settings.hapticsEnabled);
  };

  const [nativePerms, setNativePerms] = useState<NativeAlarmPermissions | null>(null);

  useEffect(() => {
    if (!isAndroidNative()) return;
    void getNativeAlarmPermissions().then(setNativePerms);
  }, []);

  const handleTestAdhanAlert = async (prayerKey: PrayerNameKey = 'dhuhr') => {
    triggerHaptic('medium', settings.hapticsEnabled);
    const voiceForTest = resolveAdhanVoiceForPrayer(
      adhanVoices,
      selectedAdhanVoiceId,
      prayerKey,
      prefs.prayerVoiceIds
    );
    const prayerLabel = PRAYER_LIST.find((p) => p.key === prayerKey)?.label || prayerData.nextPrayer;
    if (isAndroidNative()) {
      const ok = await playNativeLocalAlarm({
        resName: resolveLocalAdhanResNameForPrayer(voiceForTest, prayerKey),
        title: `حان وقت الأذان (تجربة) · ${prayerLabel}`,
        body: `${voiceForTest.name} · أذان كامل محلي بأزرار إيقاف وتأجيل`,
        route: '/prayer',
        kind: 'adhan',
        prayerKey,
      });
      if (ok) {
        showToast('بدأ تشغيل الأذان المحلي الكامل في شريط الإشعارات — يمكنك الإيقاف أو التأجيل منه.', 'success');
        return;
      }
    }
    const notifShown = await triggerWebAdhanNotification(
      'حان وقت الأذان (تجربة)',
      `${voiceForTest.name} · تحكم بالإيقاف أو التأجيل من الشريط`,
      { onClick: () => navigate('/prayer') }
    );
    const playback = await adhanEngine.playAdhan(voiceForTest, {
      label: `تجربة: ${prayerLabel}`,
      isTest: true,
    });
    if (playback.blocked) {
      showToast('اضغط «تشغيل» في شريط التحكم بالأعلى لسماع الأذان.', 'warning');
    } else if (notifShown) {
      showToast('تم إرسال الإشعار مع تشغيل الأذان وشريط التحكم.', 'success');
    } else {
      showToast('يعمل الأذان الآن — تحكم بالإيقاف أو التأجيل من الشريط بالأعلى.', 'info');
    }
  };

  const handlePreviewVoice = (voice: AdhanVoice) => {
    const isPlayingThis =
      adhanState.visible && adhanState.voice?.id === voice.id && adhanState.isPlaying;
    if (isPlayingThis) {
      adhanEngine.stop();
      return;
    }
    void adhanEngine.playAdhan(voice, {
      label: `معاينة: ${voice.name}`,
      isTest: true,
    });
  };

  const savePrefs = (updater: (prev: StoredPrayerPrefs) => StoredPrayerPrefs) => {
    setPrefs((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(PRAYER_PREFS_STORAGE_KEY, JSON.stringify(next));
        window.dispatchEvent(new Event(PRAYER_PREFS_UPDATED_EVENT));
      } catch {
        // ignore
      }
      return next;
    });
  };

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(new Date()), 10_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!citySheetOpen) return;
    let active = true;
    searchGlobalCities(cityQuery, 30).then((res) => {
      if (active) setCityResults(res);
    });
    return () => {
      active = false;
    };
  }, [cityQuery, citySheetOpen]);

  const selectedCity = getResolvedCityFromPrefs(prefs);
  const lat = prefs.customCoords ? prefs.customCoords.lat : selectedCity.latitude;
  const lng = prefs.customCoords ? prefs.customCoords.lng : selectedCity.longitude;
  const timeZone = prefs.customCoords ? prefs.customCoords.timeZone : selectedCity.timeZone;

  const prayerData = useMemo(
    () =>
      getPrayerTimes(
        lat,
        lng,
        prefs.method || selectedCity.method,
        timeZone,
        prefs.madhab,
        prefs.offsets,
        settings.digitsMode,
        nowTick
      ),
    [
      lat,
      lng,
      prefs.method,
      selectedCity.method,
      timeZone,
      prefs.madhab,
      prefs.offsets,
      settings.digitsMode,
      nowTick,
    ]
  );

  const hijri = useMemo(
    () => getHijriDateInfo(nowTick, settings.digitsMode),
    [nowTick, settings.digitsMode]
  );

  const qibla = useMemo(() => getQiblaBearing(lat, lng), [lat, lng]);

  const handleRequestGPS = async () => {
    setLocating(true);
    try {
      const res = await requestAndSaveCurrentLocation();
      if (res.granted) {
        setPrefs(loadStoredPrayerPrefs());
        setCitySheetOpen(false);
        showToast(res.message, 'success');
      } else {
        showToast(res.message, 'warning');
      }
    } finally {
      setLocating(false);
    }
  };

  const handleApplyManualCoords = () => {
    const parsedLat = Number(manualLat);
    const parsedLng = Number(manualLng);
    if (
      !Number.isFinite(parsedLat) ||
      !Number.isFinite(parsedLng) ||
      parsedLat < -90 ||
      parsedLat > 90 ||
      parsedLng < -180 ||
      parsedLng > 180
    ) {
      showToast('إحداثيات غير صالحة', 'danger');
      return;
    }
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || selectedCity.timeZone;
    savePrefs((p) => ({
      ...p,
      useGPS: false,
      cityName: 'إحداثيات مخصصة',
      customCoords: {
        lat: Number(parsedLat.toFixed(4)),
        lng: Number(parsedLng.toFixed(4)),
        timeZone: tz,
      },
    }));
    setCitySheetOpen(false);
    showToast('تم تطبيق الإحداثيات اليدوية', 'success');
  };

  const handleScheduleNotifications = async () => {
    setSchedulingNotif(true);
    try {
      const res = await planRollingNotifications({
        enabledPrayers: prefs.enabledPrayers,
        azkarMorning: settings.notifAzkarMorning,
        azkarEvening: settings.notifAzkarEvening,
        days: 7,
      });
      if (res.granted) {
        updateSettings({ notifAdhan: true });
        showToast(res.message, 'success');
      } else {
        showToast(res.message, 'warning');
      }
    } finally {
      setSchedulingNotif(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col">
      <ScreenHeader
        title="مواقيت الصلاة"
        action={
          <IconButton
            label="إعدادات الحساب والضبط"
            variant="ghost"
            onClick={() => setMethodSheetOpen(true)}
          >
            <SlidersHorizontal className="w-5 h-5" />
          </IconButton>
        }
      />

      <div className="max-w-3xl w-full mx-auto px-4 py-4 space-y-4">
        {/* Hero Next Prayer & Hijri Card */}
        <Surface variant="elevated" padding="md" className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs text-[var(--ink-2)]">{hijri.formatted}</p>
              <h2 className="font-amiri text-2xl font-bold text-[var(--ink)] mt-1">
                {prayerData.nextPrayer} · {prayerData.nextPrayerTime}
              </h2>
              <p className="text-xs font-medium text-[var(--primary)] mt-0.5">
                متبقي {prayerData.timeRemaining}
              </p>
            </div>

            <Button
              variant="secondary"
              size="sm"
              icon={<MapPin className="w-4 h-4" />}
              onClick={() => setCitySheetOpen(true)}
            >
              {prefs.cityName || selectedCity.name}
            </Button>
          </div>

          {/* Friday or Ramadan contextual reminder */}
          {hijri.isFriday && (
            <div className="pt-2 border-t border-[var(--line)] flex items-center justify-between gap-2">
              <span className="text-xs text-[var(--primary)] font-medium">
                جمعة مباركة — يُستحب قراءة سورة الكهف والإكثار من الصلاة على النبي ﷺ
              </span>
              <Link
                to="/read/18"
                className="text-xs font-semibold text-[var(--primary)] whitespace-nowrap"
              >
                فتح الكهف
              </Link>
            </div>
          )}

          {hijri.isRamadan && (
            <div className="pt-2 border-t border-[var(--line)] text-xs text-[var(--gold)] font-medium">
              شهر رمضان المبارك — أذان المغرب {prayerData.maghrib} · الفجر {prayerData.fajr}
            </div>
          )}
        </Surface>

        {/* Quick Links: Qibla + Monthly Calendar */}
        <div className="grid grid-cols-2 gap-2.5">
          <Button
            variant="secondary"
            icon={<Compass className="w-4 h-4 text-[var(--primary)]" />}
            onClick={() => navigate('/prayer/qibla')}
          >
            القبلة ({toArabicDigits(qibla.degrees, settings.digitsMode)}°)
          </Button>
          <Button
            variant="secondary"
            icon={<Calendar className="w-4 h-4 text-[var(--primary)]" />}
            onClick={() => navigate('/prayer/month')}
          >
            التقويم الشهري
          </Button>
        </div>

        {/* Prayer Times Table with per-prayer offset & assigned muezzin */}
        <ListGroup>
          {PRAYER_LIST.map((item) => {
            const timeValue = prayerData[item.key];
            const isNext = prayerData.nextPrayer.startsWith(item.label);
            const notifEnabled = Boolean(prefs.enabledPrayers[item.key]);
            const offsetMin = prefs.offsets[item.key] || 0;
            const assignedVoice =
              item.key !== 'sunrise'
                ? resolveAdhanVoiceForPrayer(
                    adhanVoices,
                    selectedAdhanVoiceId,
                    item.key,
                    prefs.prayerVoiceIds
                  )
                : null;
            const subtitleParts: string[] = [];
            if (isNext) subtitleParts.push('الصلاة القادمة');
            if (assignedVoice) subtitleParts.push(assignedVoice.muezzin || assignedVoice.name);
            if (offsetMin !== 0) {
              subtitleParts.push(
                `${offsetMin > 0 ? '+' : ''}${toArabicDigits(offsetMin, settings.digitsMode)} د`
              );
            }
            return (
              <ListRow
                key={item.key}
                title={item.label}
                subtitle={subtitleParts.length > 0 ? subtitleParts.join(' · ') : undefined}
                onClick={
                  item.key !== 'sunrise'
                    ? () => {
                        setAdhanTargetPrayer(item.key);
                        setAdhanSheetOpen(true);
                      }
                    : undefined
                }
                trailing={
                  <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    <span
                      className={`text-sm tabular-nums ${
                        isNext ? 'font-semibold text-[var(--primary)]' : 'text-[var(--ink)]'
                      }`}
                    >
                      {timeValue}
                    </span>
                    {item.key !== 'sunrise' && (
                      <IconButton
                        label={notifEnabled ? `كتم تنبيه ${item.label}` : `تفعيل تنبيه ${item.label}`}
                        variant="ghost"
                        onClick={() => {
                          triggerHaptic('light', settings.hapticsEnabled);
                          savePrefs((p) => ({
                            ...p,
                            enabledPrayers: {
                              ...p.enabledPrayers,
                              [item.key]: !notifEnabled,
                            },
                          }));
                        }}
                      >
                        {notifEnabled ? (
                          <Bell className="w-4 h-4 text-[var(--primary)]" />
                        ) : (
                          <BellOff className="w-4 h-4 text-[var(--ink-2)]" />
                        )}
                      </IconButton>
                    )}
                  </div>
                }
              />
            );
          })}
        </ListGroup>

        {/* Quick Accuracy Tip for Local Mosque Alignment */}
        <Surface variant="inset" padding="sm" className="flex items-center justify-between gap-2 text-xs">
          <span className="text-[var(--ink-2)] leading-relaxed">
            هل يفرق الأذان دقيقة إلى ٣ دقائق عن مسجدك؟ اضغط «ضبط الحساب» بالأعلى لتعديل كل فرض بدقة، أو اضغط على أي فرض لتعيين مؤذن خاص به.
          </span>
          <Button size="sm" variant="secondary" onClick={() => setMethodSheetOpen(true)}>
            معايرة الدقائق
          </Button>
        </Surface>

        {/* Muezzin Selection & Interactive Notification Test Card */}
        <Surface variant="elevated" padding="md" className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[var(--primary-tint)] text-[var(--primary)] flex items-center justify-center shrink-0">
                <Volume2 className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--ink-2)]">صوت الأذان العام (غير الفجر)</p>
                <p className="font-amiri text-base font-bold text-[var(--ink)] truncate">
                  {resolveAdhanVoiceForPrayer(adhanVoices, selectedAdhanVoiceId, 'dhuhr', prefs.prayerVoiceIds).name}
                </p>
                <p className="text-xs text-[var(--ink-2)] truncate">
                  الفجر: {resolveAdhanVoiceForPrayer(adhanVoices, selectedAdhanVoiceId, 'fajr', prefs.prayerVoiceIds).muezzin || activeAdhanVoice.name} · لا تُقال «الصلاة خير من النوم» إلا في الفجر
                </p>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs font-semibold text-[var(--ink-2)] shrink-0">
              {toArabicDigits(enabledAdhanVoices.length, settings.digitsMode)} مؤذن
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as PrayerNameKey[]).map((pk) => {
              const pLabel = PRAYER_LIST.find((x) => x.key === pk)?.label || pk;
              const customAssigned = Boolean(prefs.prayerVoiceIds?.[pk]);
              return (
                <button
                  key={pk}
                  type="button"
                  onClick={() => {
                    setAdhanTargetPrayer(pk);
                    setAdhanSheetOpen(true);
                  }}
                  className={`px-2.5 py-1 rounded-sm text-xs font-semibold border cursor-pointer ${
                    customAssigned
                      ? 'bg-[var(--primary-tint)] border-[var(--primary)] text-[var(--primary)]'
                      : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-2)]'
                  }`}
                >
                  {pLabel}
                  {customAssigned ? ' ✓' : ''}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={<Volume2 className="w-4 h-4 text-[var(--primary)]" />}
              onClick={() => setAdhanSheetOpen(true)}
            >
              تغيير المؤذن ({toArabicDigits(enabledAdhanVoices.length, settings.digitsMode)})
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={
                adhanState.visible && adhanState.isPlaying ? (
                  <Square className="w-3.5 h-3.5 fill-current text-[var(--danger)]" />
                ) : (
                  <Play className="w-4 h-4 text-[var(--primary)]" />
                )
              }
              onClick={() => {
                if (adhanState.visible && adhanState.isPlaying) {
                  adhanEngine.stop();
                } else {
                  void handleTestAdhanAlert();
                }
              }}
            >
              {adhanState.visible && adhanState.isPlaying
                ? 'إيقاف التجربة'
                : 'تجربة الأذان وإشعار التحكم'}
            </Button>
          </div>

          {nativePerms && (!nativePerms.canScheduleExactAlarms || !nativePerms.ignoringBatteryOptimizations) && (
            <div className="rounded-sm bg-[var(--warning-tint)] border border-[var(--line)] p-3 space-y-2">
              <p className="text-xs font-semibold text-[var(--warning)]">
                لضمان انطلاق الأذان الكامل فورًا حتى بعد غلق التطبيق:
              </p>
              <div className="flex flex-wrap gap-2">
                {!nativePerms.canScheduleExactAlarms && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await openExactAlarmSettings();
                      window.setTimeout(() => void getNativeAlarmPermissions().then(setNativePerms), 1500);
                    }}
                  >
                    السماح بالتنبيهات الدقيقة
                  </Button>
                )}
                {!nativePerms.ignoringBatteryOptimizations && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await openBatteryOptimizationSettings();
                      window.setTimeout(() => void getNativeAlarmPermissions().then(setNativePerms), 1500);
                    }}
                  >
                    استثناء من تحسين البطارية
                  </Button>
                )}
              </div>
            </div>
          )}
        </Surface>

        {/* Contextual Schedule 7-day Notifications Button */}
        <Button
          variant="primary"
          fullWidth
          disabled={schedulingNotif}
          icon={<Bell className="w-4 h-4" />}
          onClick={handleScheduleNotifications}
        >
          {schedulingNotif ? 'جاري جدولة التنبيهات...' : 'تفعيل وجدولة تنبيهات الأذان (٧ أيام)'}
        </Button>
      </div>

      {/* Muezzin Picker Sheet (Per-prayer assignment + Star ratings) */}
      <Sheet
        open={adhanSheetOpen}
        onClose={() => {
          setAdhanSheetOpen(false);
          setAdhanTargetPrayer('default');
        }}
        title={
          adhanTargetPrayer === 'default'
            ? `اختيار صوت الأذان (${toArabicDigits(enabledAdhanVoices.length, settings.digitsMode)})`
            : `تعيين مؤذن لـ ${PRAYER_LIST.find((x) => x.key === adhanTargetPrayer)?.label || ''}`
        }
      >
        <div className="space-y-4">
          {/* Target prayer selector */}
          <div className="flex flex-wrap gap-1.5">
            {([
              { key: 'default' as const, label: 'الكل (الافتراضي)' },
              { key: 'fajr' as const, label: 'الفجر' },
              { key: 'dhuhr' as const, label: 'الظهر' },
              { key: 'asr' as const, label: 'العصر' },
              { key: 'maghrib' as const, label: 'المغرب' },
              { key: 'isha' as const, label: 'العشاء' },
            ]).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setAdhanTargetPrayer(opt.key)}
                className={`px-2.5 py-1 rounded-sm text-xs font-semibold border cursor-pointer ${
                  adhanTargetPrayer === opt.key
                    ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                    : 'bg-[var(--surface-2)] text-[var(--ink-2)] border-[var(--line)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {isTargetNonFajr && (
            <p className="text-xs text-[var(--primary)] bg-[var(--primary-tint)] border border-[var(--line)] rounded-sm px-3 py-2">
              تم إخفاء أصوات الفجر تلقائيًا حتى لا يُقال «الصلاة خير من النوم» في هذا الفرض.
            </p>
          )}

          <div className="flex flex-wrap gap-1.5">
            {(['all', 'top_rated', 'haramain', 'egypt', 'aqsa', 'gulf', 'maghreb', 'custom'] as const).map(
              (cat) => {
                const count =
                  cat === 'all' || cat === 'top_rated'
                    ? filteredAdhanVoices.length
                    : enabledAdhanVoices.filter((v) => v.category === cat && (!isTargetNonFajr || !isFajrOnlyVoice(v))).length;
                if (cat !== 'all' && cat !== 'top_rated' && count === 0) return null;
                const active = adhanCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setAdhanCategory(cat)}
                    className={`px-3 py-1.5 rounded-sm text-xs font-semibold border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                        : 'bg-[var(--surface-2)] text-[var(--ink-2)] border-[var(--line)]'
                    }`}
                  >
                    {cat === 'all'
                      ? 'الكل'
                      : cat === 'top_rated'
                      ? 'الأعلى تقييمًا'
                      : ADHAN_CATEGORY_LABELS[cat]}
                  </button>
                );
              }
            )}
          </div>

          <div className="space-y-2">
            {filteredAdhanVoices.map((voice) => {
              const selected =
                adhanTargetPrayer === 'default'
                  ? activeAdhanVoice.id === voice.id
                  : (prefs.prayerVoiceIds?.[adhanTargetPrayer] ||
                      resolveAdhanVoiceForPrayer(adhanVoices, selectedAdhanVoiceId, adhanTargetPrayer, prefs.prayerVoiceIds).id) === voice.id;
              const isPlayingThis =
                adhanState.visible && adhanState.voice?.id === voice.id && adhanState.isPlaying;
              const fajrOnly = isFajrOnlyVoice(voice);
              const rating = voiceRatings[voice.id] || 0;

              const assignVoice = () => {
                triggerHaptic('light', settings.hapticsEnabled);
                if (adhanTargetPrayer === 'default') {
                  setSelectedAdhanVoiceId(voice.id);
                  showToast(
                    fajrOnly
                      ? `تم اختيار ${voice.name} (سيُستخدم للفجر فقط تلقائيًا)`
                      : `تم اعتماد: ${voice.name}`,
                    'success'
                  );
                } else {
                  const pLabel = PRAYER_LIST.find((x) => x.key === adhanTargetPrayer)?.label || '';
                  savePrefs((prev) => ({
                    ...prev,
                    prayerVoiceIds: {
                      ...(prev.prayerVoiceIds || {}),
                      [adhanTargetPrayer]: voice.id,
                    },
                  }));
                  showToast(`تم تعيين ${voice.muezzin || voice.name} لصلاة ${pLabel}`, 'success');
                }
              };

              return (
                <div
                  key={voice.id}
                  className={`p-3 rounded-md border space-y-2 ${
                    selected
                      ? 'bg-[var(--primary-tint)] border-[var(--primary)]'
                      : 'bg-[var(--surface)] border-[var(--line)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 cursor-pointer flex-1" onClick={assignVoice}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-amiri text-sm font-bold text-[var(--ink)]">
                          {voice.name}
                        </p>
                        {fajrOnly && (
                          <span className="px-1.5 py-0.5 rounded-sm bg-[var(--warning-tint)] text-[var(--warning)] text-[10px] font-semibold">
                            الفجر فقط
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[var(--ink-2)]">
                        {ADHAN_CATEGORY_LABELS[voice.category] || 'عام'}
                        {voice.location ? ` · ${voice.location}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <IconButton
                        label={isPlayingThis ? 'إيقاف الاستماع' : 'معاينة الصوت'}
                        variant="surface"
                        onClick={() => handlePreviewVoice(voice)}
                        className={isPlayingThis ? 'text-[var(--primary)]' : ''}
                      >
                        {isPlayingThis ? (
                          <Square className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-4 h-4" />
                        )}
                      </IconButton>
                      <Button
                        size="sm"
                        variant={selected ? 'primary' : 'ghost'}
                        icon={selected ? <Check className="w-3.5 h-3.5" /> : undefined}
                        onClick={assignVoice}
                      >
                        {selected ? 'مختار' : 'تعيين'}
                      </Button>
                    </div>
                  </div>

                  {/* 1-5 Star Rating Row */}
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--line)]/60">
                    <span className="text-[11px] text-[var(--ink-2)]">
                      {rating > 0
                        ? `تقييمك: ${toArabicDigits(rating, settings.digitsMode)} / ٥`
                        : 'قيّم صوت المؤذن'}
                    </span>
                    <div className="flex items-center gap-0.5" dir="ltr">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => handleRateVoice(voice.id, star)}
                          aria-label={`تقييم ${star} من 5`}
                          className="p-1 cursor-pointer"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              star <= rating
                                ? 'text-[var(--gold)] fill-[var(--gold)]'
                                : 'text-[var(--ink-2)]/40'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Sheet>

      {/* City Picker Sheet (5,000 Global Cities) */}
      <Sheet
        open={citySheetOpen}
        onClose={() => setCitySheetOpen(false)}
        title="اختيار المدينة أو الموقع"
      >
        <div className="space-y-4">
          <Button
            variant="primary"
            fullWidth
            loading={locating}
            icon={<MapPin className="w-4 h-4" />}
            onClick={() => void handleRequestGPS()}
          >
            {locating ? 'جاري تحديد موقعك...' : 'تحديد موقعي تلقائيًا (GPS / الشبكة)'}
          </Button>

          <div className="relative">
            <Search className="w-4 h-4 text-[var(--ink-2)] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={cityQuery}
              onChange={(e) => setCityQuery(e.target.value)}
              placeholder="ابحث في ٥٠٠٠ مدينة حول العالم..."
              aria-label="البحث عن مدينة"
              className="w-full h-11 ps-9 pe-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--ink)]"
            />
          </div>

          <ListGroup>
            {cityResults.map((c) => (
              <ListRow
                key={`${c.name}|${c.country}|${c.latitude}`}
                title={c.name}
                subtitle={`${c.country} · ${c.timeZone}`}
                onClick={() => {
                  savePrefs((p) => ({
                    ...p,
                    useGPS: false,
                    cityName: c.name,
                    customCity: c,
                    customCoords: null,
                    method: c.method,
                  }));
                  setCitySheetOpen(false);
                  showToast(`تم تعيين المدينة: ${c.name}`, 'success');
                }}
              />
            ))}
          </ListGroup>

          <div className="pt-3 border-t border-[var(--line)] space-y-2">
            <p className="text-xs font-semibold text-[var(--ink-2)]">إدخال إحداثيات يدوية</p>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="0.0001"
                value={manualLat}
                onChange={(e) => setManualLat(e.target.value)}
                aria-label="خط العرض"
                className="h-10 px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--ink)]"
                placeholder="خط العرض"
              />
              <input
                type="number"
                step="0.0001"
                value={manualLng}
                onChange={(e) => setManualLng(e.target.value)}
                aria-label="خط الطول"
                className="h-10 px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--ink)]"
                placeholder="خط الطول"
              />
            </div>
            <Button variant="secondary" size="sm" fullWidth onClick={handleApplyManualCoords}>
              تطبيق الإحداثيات
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Calculation Method, Madhab & Offsets Sheet */}
      <Sheet
        open={methodSheetOpen}
        onClose={() => setMethodSheetOpen(false)}
        title="ضبط حساب المواقيت"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="prayer-method-select" className="block text-xs text-[var(--ink-2)]">
              طريقة الحساب المعتمدة
            </label>
            <Select
              id="prayer-method-select"
              label="طريقة الحساب المعتمدة"
              ariaLabel="طريقة الحساب المعتمدة"
              value={prefs.method}
              onChange={(val) => savePrefs((p) => ({ ...p, method: val }))}
              options={CALCULATION_METHOD_OPTIONS.map((opt) => ({
                value: opt.value,
                label: opt.label,
              }))}
            />
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs text-[var(--ink-2)]">مذهب صلاة العصر</span>
            <Segmented
              value={prefs.madhab}
              onChange={(val) => savePrefs((p) => ({ ...p, madhab: val }))}
              ariaLabel="مذهب صلاة العصر"
              className="w-full"
              options={[
                { value: 'shafi', label: 'الجمهور (الشافعي والمالكي والحنبلي)' },
                { value: 'hanafi', label: 'الحنفي' },
              ]}
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-[var(--line)]">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[var(--ink-2)]">التعديل اليدوي (بالدقائق)</span>
              <button
                type="button"
                onClick={() => savePrefs((p) => ({ ...p, offsets: { ...DEFAULT_PRAYER_OFFSETS } }))}
                className="text-xs text-[var(--primary)] font-semibold cursor-pointer"
              >
                إعادة للصفر
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {PRAYER_LIST.map((p) => (
                <div key={p.key} className="space-y-1">
                  <label className="block text-xs text-[var(--ink-2)]">{p.label}</label>
                  <input
                    type="number"
                    min={-30}
                    max={30}
                    value={prefs.offsets[p.key] || 0}
                    onChange={(e) => {
                      const val = Math.max(-30, Math.min(30, Number(e.target.value) || 0));
                      savePrefs((prev) => ({
                        ...prev,
                        offsets: { ...prev.offsets, [p.key]: val },
                      }));
                    }}
                    className="w-full h-10 px-2 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs text-center tabular-nums"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </Sheet>
    </div>
  );
};

function getScreenOrientationDeg(): number {
  if (typeof window === 'undefined') return 0;
  const angle = window.screen?.orientation?.angle;
  if (typeof angle === 'number' && Number.isFinite(angle)) return angle;
  const legacy = (window as unknown as { orientation?: number }).orientation;
  return typeof legacy === 'number' && Number.isFinite(legacy) ? legacy : 0;
}

function normalizeDeg360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function signedAngleDiff(targetDeg: number, currentDeg: number): number {
  return ((targetDeg - currentDeg + 540) % 360) - 180;
}

function formatDistanceLabel(distanceKm: number, digitsMode: 'arabic' | 'latin'): string {
  if (!Number.isFinite(distanceKm)) return '—';
  if (distanceKm < 1) {
    const meters = Math.max(1, Math.round(distanceKm * 1000));
    return `${toArabicDigits(meters, digitsMode)} م`;
  }
  const formatted = new Intl.NumberFormat(digitsMode === 'latin' ? 'en-US' : 'ar-EG', {
    maximumFractionDigits: distanceKm < 10 ? 1 : 0,
  }).format(distanceKm);
  return `${formatted} كم`;
}

export const QiblaPage: React.FC = () => {
  const settings = useUserDataStore((s) => s.settings);
  const digitsMode = settings.digitsMode;
  const showToast = useUiStore((s) => s.showToast);

  const [prefs, setPrefs] = useState<StoredPrayerPrefs>(() => loadStoredPrayerPrefs());
  useEffect(() => {
    const onPrefsUpdated = () => setPrefs(loadStoredPrayerPrefs());
    window.addEventListener(PRAYER_PREFS_UPDATED_EVENT, onPrefsUpdated);
    return () => window.removeEventListener(PRAYER_PREFS_UPDATED_EVENT, onPrefsUpdated);
  }, []);

  const city = getResolvedCityFromPrefs(prefs);
  const lat = prefs.customCoords ? prefs.customCoords.lat : city.latitude;
  const lng = prefs.customCoords ? prefs.customCoords.lng : city.longitude;
  const qibla = useMemo(() => getQiblaBearing(lat, lng), [lat, lng]);

  const [viewMode, setViewMode] = useState<'3d' | 'compass'>('3d');
  const [liveHeading, setLiveHeading] = useState<number | null>(null);
  const [manualHeading, setManualHeading] = useState<number>(0);
  const [useManualMode, setUseManualMode] = useState<boolean>(false);
  const [sensorSource, setSensorSource] = useState<
    'idle' | 'ios_true' | 'android_abs' | 'relative_only' | 'unsupported'
  >('idle');
  const [compassAccuracyDeg, setCompassAccuracyDeg] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);

  const isDarkTheme = useMemo(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.getAttribute('data-theme-mode') === 'dark';
  }, [settings.theme]);

  // Circular low-pass smoothing vector (prevents 359° -> 0° snap & jitter)
  const smoothVecRef = useRef<{ sin: number; cos: number } | null>(null);
  const hasAbsoluteRef = useRef<boolean>(false);
  const wasAlignedRef = useRef<boolean>(false);

  const pushRawHeading = useCallback(
    (rawDeg: number, source: 'ios_true' | 'android_abs', accuracy?: number | null) => {
      const normalized = normalizeDeg360(rawDeg);
      const rad = (normalized * Math.PI) / 180;
      const alpha = 0.2;
      if (!smoothVecRef.current) {
        smoothVecRef.current = { sin: Math.sin(rad), cos: Math.cos(rad) };
      } else {
        smoothVecRef.current = {
          sin: smoothVecRef.current.sin + alpha * (Math.sin(rad) - smoothVecRef.current.sin),
          cos: smoothVecRef.current.cos + alpha * (Math.cos(rad) - smoothVecRef.current.cos),
        };
      }
      const smoothed = normalizeDeg360(
        (Math.atan2(smoothVecRef.current.sin, smoothVecRef.current.cos) * 180) / Math.PI
      );
      setLiveHeading(smoothed);
      setSensorSource(source);
      if (typeof accuracy === 'number' && Number.isFinite(accuracy) && accuracy >= 0) {
        setCompassAccuracyDeg(Math.round(accuracy));
      }
    },
    []
  );

  useEffect(() => {
    hasAbsoluteRef.current = false;

    const handleAbsolute = (ev: DeviceOrientationEvent) => {
      if (typeof ev.alpha !== 'number' || !Number.isFinite(ev.alpha)) return;
      hasAbsoluteRef.current = true;
      // On Android Chrome, absolute alpha increases CCW from North; clockwise heading is 360 - alpha
      const screenAngle = getScreenOrientationDeg();
      const compassHeading = normalizeDeg360(360 - ev.alpha + screenAngle);
      pushRawHeading(compassHeading, 'android_abs');
    };

    const handleOrientation = (ev: DeviceOrientationEvent) => {
      const ext = ev as unknown as {
        webkitCompassHeading?: number;
        webkitCompassAccuracy?: number;
      };
      if (typeof ext.webkitCompassHeading === 'number' && Number.isFinite(ext.webkitCompassHeading)) {
        hasAbsoluteRef.current = true;
        pushRawHeading(ext.webkitCompassHeading, 'ios_true', ext.webkitCompassAccuracy ?? null);
        return;
      }
      if (ev.absolute === true && typeof ev.alpha === 'number' && Number.isFinite(ev.alpha)) {
        hasAbsoluteRef.current = true;
        const screenAngle = getScreenOrientationDeg();
        pushRawHeading(normalizeDeg360(360 - ev.alpha + screenAngle), 'android_abs');
        return;
      }
      // Relative-only orientation cannot reliably find magnetic north — warn instead of misleading user
      if (!hasAbsoluteRef.current && typeof ev.alpha === 'number') {
        setSensorSource((prev) => (prev === 'idle' ? 'relative_only' : prev));
      }
    };

    window.addEventListener('deviceorientationabsolute' as keyof WindowEventMap, handleAbsolute as EventListener);
    window.addEventListener('deviceorientation', handleOrientation);
    return () => {
      window.removeEventListener('deviceorientationabsolute' as keyof WindowEventMap, handleAbsolute as EventListener);
      window.removeEventListener('deviceorientation', handleOrientation);
    };
  }, [pushRawHeading]);

  const requestCompassPermission = async () => {
    setUseManualMode(false);
    const devOri = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof devOri?.requestPermission === 'function') {
      try {
        const res = await devOri.requestPermission();
        if (res !== 'granted') {
          setSensorSource('unsupported');
          showToast('تم رفض إذن حساس البوصلة — يمكنك التوجيه يدويًا.', 'warning');
          return;
        }
        showToast('تم تفعيل حساس البوصلة الحية.', 'success');
      } catch {
        setSensorSource('unsupported');
      }
    } else if (liveHeading === null) {
      if (sensorSource === 'relative_only') {
        showToast('المتصفح يوفّر اتجاهًا نسبيًا فقط دون شمال مغناطيسي حقيقي — استخدم التوجيه اليدوي أو GPS على الهاتف.', 'warning');
      } else {
        setSensorSource('unsupported');
        showToast('جهازك الحالي لا يوفّر حساس بوصلة مغناطيسية — يمكنك التدوير يدويًا.', 'info');
      }
    }
  };

  const handleRefreshGPS = async () => {
    setLocating(true);
    try {
      const res = await requestAndSaveCurrentLocation();
      if (res.granted) {
        setPrefs(loadStoredPrayerPrefs());
        showToast('تم تحديث موقعك بدقة لحساب اتجاه القبلة والمسافة.', 'success');
      } else {
        showToast(res.message, 'warning');
      }
    } finally {
      setLocating(false);
    }
  };

  const usingLiveCompass =
    !useManualMode &&
    liveHeading !== null &&
    (sensorSource === 'ios_true' || sensorSource === 'android_abs');

  const activeHeading = usingLiveCompass ? liveHeading : manualHeading;
  const relativeAngle = signedAngleDiff(qibla.degrees, activeHeading);
  const absDelta = Math.abs(relativeAngle);
  const isAligned = absDelta <= 5;

  // One-shot gentle haptic feedback when entering Qibla alignment zone
  useEffect(() => {
    if (isAligned && !wasAlignedRef.current && usingLiveCompass) {
      triggerHaptic('medium', settings.hapticsEnabled);
    }
    wasAlignedRef.current = isAligned;
  }, [isAligned, usingLiveCompass, settings.hapticsEnabled]);

  const guidanceText = isAligned
    ? 'أنت تواجه القبلة الشريفة الآن'
    : relativeAngle > 0
    ? `استدر ${toArabicDigits(Math.round(absDelta), digitsMode)}° يمينًا`
    : `استدر ${toArabicDigits(Math.round(absDelta), digitsMode)}° يسارًا`;

  const handleManualDrag = useCallback((deltaDeg: number) => {
    setUseManualMode(true);
    setManualHeading((prev) => normalizeDeg360(prev - deltaDeg));
  }, []);

  const dialRotation = usingLiveCompass
    ? signedAngleDiff(qibla.degrees, liveHeading)
    : signedAngleDiff(qibla.degrees, manualHeading);

  const sensorBadgeLabel =
    sensorSource === 'ios_true'
      ? `بوصلة حية (شمال حقيقي${compassAccuracyDeg !== null ? ` ±${toArabicDigits(compassAccuracyDeg, digitsMode)}°` : ''})`
      : sensorSource === 'android_abs'
      ? 'بوصلة مغناطيسية مطلقة (حية)'
      : sensorSource === 'relative_only'
      ? 'تنبيه: المتصفح يرسل اتجاهًا نسبيًا فقط'
      : sensorSource === 'unsupported'
      ? 'وضع التوجيه اليدوي (لا يوجد حساس)'
      : 'وضع المعاينة التفاعلي';

  return (
    <div className="min-h-dvh flex flex-col">
      <ScreenHeader
        title="اتجاه القبلة الشريفة"
        backTo="/prayer"
        action={
          <IconButton
            label="تحديث موقعي الدقيق GPS"
            variant="ghost"
            onClick={() => void handleRefreshGPS()}
          >
            <RotateCw className={`w-5 h-5 ${locating ? 'animate-spin' : ''}`} />
          </IconButton>
        }
      />

      <div className="max-w-2xl w-full mx-auto px-4 py-4 space-y-4">
        {/* Distance, Bearing & Location Telemetry Strip */}
        <div className="grid grid-cols-3 gap-2.5">
          <Surface variant="elevated" padding="sm" className="text-center space-y-0.5">
            <span className="block text-[11px] text-[var(--ink-2)]">المسافة إلى الكعبة</span>
            <span className="block font-amiri text-base sm:text-lg font-bold text-[var(--primary)] tabular-nums">
              {formatDistanceLabel(qibla.distanceKm, digitsMode)}
            </span>
          </Surface>
          <Surface variant="elevated" padding="sm" className="text-center space-y-0.5">
            <span className="block text-[11px] text-[var(--ink-2)]">زاوية القبلة</span>
            <span className="block font-amiri text-base sm:text-lg font-bold text-[var(--ink)] tabular-nums">
              {toArabicDigits(qibla.degrees, digitsMode)}°
            </span>
          </Surface>
          <Surface variant="elevated" padding="sm" className="text-center space-y-0.5">
            <span className="block text-[11px] text-[var(--ink-2)]">الاتجاه</span>
            <span className="block font-amiri text-sm sm:text-base font-bold text-[var(--ink)] truncate">
              {qibla.directionLabel}
            </span>
          </Surface>
        </div>

        {/* Location Bar + View Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs text-[var(--ink-2)] min-w-0">
            <MapPin className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />
            <span className="font-semibold text-[var(--ink)] truncate">
              {prefs.cityName || city.name}
            </span>
            <span className="hidden sm:inline tabular-nums opacity-80">
              ({toArabicDigits(lat.toFixed(3), digitsMode)}, {toArabicDigits(lng.toFixed(3), digitsMode)})
            </span>
          </div>

          <Segmented
            value={viewMode}
            onChange={setViewMode}
            ariaLabel="طريقة عرض القبلة"
            options={[
              { value: '3d', label: 'الكعبة ٣D' },
              { value: 'compass', label: 'البوصلة' },
            ]}
          />
        </div>

        {/* Main Qibla Visual: 3D Kaaba or 2D Compass Dial */}
        <Surface variant="elevated" padding="md" className="space-y-4">
          {viewMode === '3d' ? (
            <div className="relative">
              <QiblaKaaba3D
                relativeAngleDeg={relativeAngle}
                isAligned={isAligned}
                isDarkTheme={isDarkTheme}
                onManualRotateDelta={usingLiveCompass ? undefined : handleManualDrag}
              />
              {/* Compact alignment banner without backdrop-filter over WebGL */}
              <div
                className={`mt-3 py-2.5 px-4 rounded-sm border text-center flex items-center justify-center gap-2 transition-colors ${
                  isAligned
                    ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                    : 'bg-[var(--surface-2)] text-[var(--ink)] border-[var(--line)]'
                }`}
              >
                <Navigation
                  className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                    isAligned ? '' : 'text-[var(--primary)]'
                  }`}
                  style={{ transform: `rotate(${relativeAngle}deg)` }}
                />
                <span className="text-sm font-semibold">{guidanceText}</span>
              </div>
            </div>
          ) : (
            <div className="py-4 text-center space-y-5">
              {/* Crisp 2D Compass Ring */}
              <div
                className={`relative w-64 h-64 mx-auto rounded-full border-2 flex items-center justify-center transition-colors ${
                  isAligned
                    ? 'border-[var(--primary)] bg-[var(--primary-tint)]/35'
                    : 'border-[var(--line-strong)] bg-[var(--surface-2)]'
                }`}
              >
                <span className="absolute top-2.5 text-xs font-bold text-[var(--primary)]">ش</span>
                <span className="absolute bottom-2.5 text-xs font-semibold text-[var(--ink-2)]">ج</span>
                <span className="absolute end-3 text-xs font-semibold text-[var(--ink-2)]">شر</span>
                <span className="absolute start-3 text-xs font-semibold text-[var(--ink-2)]">غ</span>

                {/* Degree tick marks */}
                <svg viewBox="0 0 200 200" className="absolute inset-0 w-full h-full" aria-hidden="true">
                  {Array.from({ length: 36 }).map((_, i) => {
                    const deg = i * 10;
                    const isMajor = deg % 90 === 0;
                    return (
                      <line
                        key={deg}
                        x1="100"
                        y1={isMajor ? '14' : '18'}
                        x2="100"
                        y2={isMajor ? '24' : '22'}
                        stroke={isMajor ? 'var(--primary)' : 'var(--line-strong)'}
                        strokeWidth={isMajor ? '2.5' : '1.2'}
                        transform={`rotate(${deg} 100 100)`}
                      />
                    );
                  })}
                </svg>

                {/* Rotating Kaaba Qibla Arrow */}
                <div
                  className="w-44 h-44 transition-transform duration-150 flex items-center justify-center"
                  style={{ transform: `rotate(${dialRotation}deg)` }}
                >
                  <svg viewBox="0 0 120 120" className="w-40 h-40" aria-hidden="true">
                    {/* Kaaba icon at tip */}
                    <rect
                      x="51"
                      y="6"
                      width="18"
                      height="18"
                      rx="2"
                      fill="#121317"
                      stroke={isAligned ? '#10B981' : 'var(--gold)'}
                      strokeWidth="2"
                    />
                    <rect x="51" y="10" width="18" height="3.2" fill="var(--gold)" />
                    <polygon
                      points="60,26 70,62 60,55 50,62"
                      fill={isAligned ? '#10B981' : 'var(--primary)'}
                    />
                    <polygon points="60,104 67,62 60,68 53,62" fill="var(--line-strong)" />
                    <circle cx="60" cy="60" r="6" fill="var(--gold)" />
                  </svg>
                </div>
              </div>

              <div
                className={`inline-flex items-center gap-2 py-2 px-4 rounded-sm border text-sm font-semibold ${
                  isAligned
                    ? 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]'
                    : 'bg-[var(--surface-2)] text-[var(--ink)] border-[var(--line)]'
                }`}
              >
                <Compass className="w-4 h-4" />
                <span>{guidanceText}</span>
              </div>
            </div>
          )}

          {/* Action Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <Button
              variant="primary"
              size="sm"
              loading={locating}
              icon={<MapPin className="w-4 h-4" />}
              onClick={() => void handleRefreshGPS()}
            >
              {locating ? 'جاري تحديد موقعك...' : 'تحديث موقعي الدقيق (GPS)'}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<Compass className="w-4 h-4" />}
              onClick={() => void requestCompassPermission()}
            >
              {usingLiveCompass ? 'البوصلة الحية نشطة' : 'تفعيل حساس البوصلة الحية'}
            </Button>
          </div>

          {/* Manual rotation control for desktop/relative-only browsers */}
          <div className="pt-2 border-t border-[var(--line)] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[var(--ink-2)]">
                {usingLiveCompass
                  ? 'المعايرة اليدوية (تُوقف الحساس مؤقتًا)'
                  : 'التوجيه اليدوي حول الكعبة'}
              </span>
              <span className="tabular-nums font-semibold text-[var(--primary)]">
                {toArabicDigits(Math.round(activeHeading), digitsMode)}°
              </span>
            </div>
            <Slider
              min={0}
              max={359}
              step={1}
              value={Math.round(activeHeading)}
              ariaLabel="زاوية التوجيه اليدوي بالدرجات"
              onChange={(val) => {
                setUseManualMode(true);
                setManualHeading(val);
              }}
            />
            {usingLiveCompass && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setUseManualMode(false)}
                  className="text-xs font-semibold text-[var(--primary)] cursor-pointer"
                >
                  العودة للبوصلة الحية
                </button>
              </div>
            )}
          </div>

          {/* Status & Calibration guidance */}
          <div className="rounded-sm bg-[var(--surface-2)] border border-[var(--line)] p-3 flex items-start gap-2.5 text-start">
            <Info className="w-4 h-4 text-[var(--gold)] shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs text-[var(--ink-2)] leading-relaxed">
              <p className="font-semibold text-[var(--ink)]">{sensorBadgeLabel}</p>
              <p>
                لأعلى دقة: اضغط «تحديث موقعي الدقيق GPS»، أبقِ الهاتف مسطحًا، وابتعد عن المعادن أو المغناطيس وحرّك الهاتف على شكل الرقم ٨ لمعايرة البوصلة.
              </p>
            </div>
          </div>
        </Surface>
      </div>
    </div>
  );
};

export const MonthlyPrayerPage: React.FC = () => {
  const digitsMode = useUserDataStore((s) => s.settings.digitsMode);
  const [prefs, setPrefs] = useState<StoredPrayerPrefs>(() => loadStoredPrayerPrefs());
  useEffect(() => {
    const onPrefsUpdated = () => setPrefs(loadStoredPrayerPrefs());
    window.addEventListener(PRAYER_PREFS_UPDATED_EVENT, onPrefsUpdated);
    return () => window.removeEventListener(PRAYER_PREFS_UPDATED_EVENT, onPrefsUpdated);
  }, []);
  const city = getResolvedCityFromPrefs(prefs);
  const lat = prefs.customCoords ? prefs.customCoords.lat : city.latitude;
  const lng = prefs.customCoords ? prefs.customCoords.lng : city.longitude;
  const timeZone = prefs.customCoords ? prefs.customCoords.timeZone : city.timeZone;

  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  const rows = useMemo(
    () =>
      getMonthlyPrayerSchedule(
        cursor.year,
        cursor.month,
        lat,
        lng,
        prefs.method || city.method,
        timeZone,
        prefs.madhab,
        prefs.offsets,
        digitsMode
      ),
    [cursor, lat, lng, prefs.method, city.method, timeZone, prefs.madhab, prefs.offsets, digitsMode]
  );

  const monthLabel = useMemo(() => {
    const d = new Date(cursor.year, cursor.month, 1);
    return toArabicDigits(
      d.toLocaleDateString('ar-EG', { month: 'long', year: 'numeric' }),
      digitsMode
    );
  }, [cursor, digitsMode]);

  const stepMonth = (delta: number) => {
    setCursor((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  return (
    <div className="min-h-dvh flex flex-col">
      <ScreenHeader title="التقويم الشهري للصلاة" backTo="/prayer" />

      <div className="max-w-4xl w-full mx-auto px-4 py-4 space-y-4">
        <div className="flex items-center justify-between bg-[var(--surface)] border border-[var(--line)] rounded-md px-3 py-2">
          <IconButton label="الشهر السابق" variant="ghost" onClick={() => stepMonth(-1)}>
            <ChevronRight className="w-5 h-5" />
          </IconButton>
          <div className="text-center">
            <div className="font-amiri text-lg font-bold text-[var(--ink)]">{monthLabel}</div>
            <div className="text-xs text-[var(--ink-2)]">{city.name}</div>
          </div>
          <IconButton label="الشهر التالي" variant="ghost" onClick={() => stepMonth(1)}>
            <ChevronLeft className="w-5 h-5" />
          </IconButton>
        </div>

        <div className="bg-[var(--surface)] border border-[var(--line)] rounded-md overflow-x-auto">
          <table className="w-full text-xs text-start">
            <thead className="bg-[var(--surface-2)] text-[var(--ink-2)] border-b border-[var(--line)]">
              <tr>
                <th className="py-2.5 px-2 font-semibold text-start">التاريخ</th>
                <th className="py-2.5 px-2 font-semibold text-start">الفجر</th>
                <th className="py-2.5 px-2 font-semibold text-start">الظهر</th>
                <th className="py-2.5 px-2 font-semibold text-start">العصر</th>
                <th className="py-2.5 px-2 font-semibold text-start">المغرب</th>
                <th className="py-2.5 px-2 font-semibold text-start">العشاء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {rows.map((r) => (
                <tr
                  key={r.day}
                  className={
                    r.isToday
                      ? 'bg-[var(--primary-tint)] font-semibold'
                      : r.isFriday
                      ? 'bg-[var(--surface-2)]/60'
                      : ''
                  }
                >
                  <td className="py-2 px-2 whitespace-nowrap">
                    <div className="text-[var(--ink)]">{r.hijriLabel}</div>
                    <div className="text-[var(--ink-2)]">
                      {r.gregorianLabel}
                      {r.isFriday ? ' · الجمعة' : ''}
                    </div>
                  </td>
                  <td className="py-2 px-2 tabular-nums whitespace-nowrap">{r.fajr}</td>
                  <td className="py-2 px-2 tabular-nums whitespace-nowrap">{r.dhuhr}</td>
                  <td className="py-2 px-2 tabular-nums whitespace-nowrap">{r.asr}</td>
                  <td className="py-2 px-2 tabular-nums whitespace-nowrap">{r.maghrib}</td>
                  <td className="py-2 px-2 tabular-nums whitespace-nowrap">{r.isha}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
