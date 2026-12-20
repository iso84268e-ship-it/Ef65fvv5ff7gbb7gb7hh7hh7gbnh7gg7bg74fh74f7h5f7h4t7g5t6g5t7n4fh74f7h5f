import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Activity,
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Heart,
  Moon,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Share2,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { QuranVerse, Recitation, SleepTimerState } from '../types';
import {
  BASMALAH_TEXT,
  SURAHS_META,
  getSurahMeta,
  getSurahVerses,
} from '../data/quranData';
import { audioEngine, syncEngine } from '../engines';
import { cacheAudioFile, isAudioCached, removeCachedAudio } from '../services/audioCache';
import { isWifiConnectionAvailable, triggerHaptic } from '../platform';
import { formatArabicClock, toArabicDigits } from '../utils/arabicNumbers';
import {
  Button,
  EmptyState,
  IconButton,
  ListGroup,
  ListRow,
  Segmented,
  Sheet,
  Slider,
  Surface,
  Switch,
} from '../design/ui';
import { ReciterPortrait } from '../components/ReciterPortrait';
import { CameraZoomArcDial } from '../components/CameraZoomArcDial';
import { SyncCalibrationSheet } from '../components/SyncCalibrationSheet';
import { ShareCardModal, type ShareVerseInput } from '../components/ShareCardModal';
import {
  useDownloadsStore,
  usePlayerStore,
  useUiStore,
  useUserDataStore,
} from '../stores';

interface NowPlayingPageProps {
  onSelectSurah: (surahNumber: number, autoPlay?: boolean) => void;
  onNextSurah: () => void;
  onPrevSurah: () => void;
  onTogglePlayPause: () => void;
  onSeekSec: (sec: number) => void;
  onSelectSleepTimer: (minutes: number | null) => void;
}

export const NowPlayingPage: React.FC<NowPlayingPageProps> = ({
  onSelectSurah,
  onNextSurah,
  onPrevSurah,
  onTogglePlayPause,
  onSeekSec,
  onSelectSleepTimer,
}) => {
  const navigate = useNavigate();

  const recitations = usePlayerStore((s) => s.recitations);
  const reciterProfile = usePlayerStore((s) => s.reciterProfile);
  const selectedSurahNumber = usePlayerStore((s) => s.selectedSurahNumber);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const durationSec = usePlayerStore((s) => s.durationSec);
  const sleepTimer = usePlayerStore((s) => s.sleepTimer);
  const abLoop = usePlayerStore((s) => s.abLoop);
  const setAbLoop = usePlayerStore((s) => s.setAbLoop);
  const clearAbLoop = usePlayerStore((s) => s.clearAbLoop);

  const user = useUserDataStore((s) => s.user);
  const settings = useUserDataStore((s) => s.settings);
  const favorites = useUserDataStore((s) => s.favorites);
  const updateSettings = useUserDataStore((s) => s.updateSettings);
  const toggleFavorite = useUserDataStore((s) => s.toggleFavorite);

  const showToast = useUiStore((s) => s.showToast);
  const setSyncModalRecitation = useUiStore((s) => s.setSyncModalRecitation);
  const refreshDownloadStats = useDownloadsStore((s) => s.refreshStats);

  const [activeTab, setActiveTab] = useState<'cover' | 'follow'>('cover');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [surahPickerOpen, setSurahPickerOpen] = useState(false);
  const [sleepSheetOpen, setSleepSheetOpen] = useState(false);
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const [showArcScrubber, setShowArcScrubber] = useState(false);
  const [customSleepMin, setCustomSleepMin] = useState('25');
  const [shareVerse, setShareVerse] = useState<ShareVerseInput | null>(null);

  const [verses, setVerses] = useState<QuranVerse[]>([]);
  const [loadingVerses, setLoadingVerses] = useState(false);
  const [isCached, setIsCached] = useState(false);
  const [downloadPct, setDownloadPct] = useState<number | null>(null);
  const [userScrolledAway, setUserScrolledAway] = useState(false);
  const [activeAyah, setActiveAyah] = useState<number | null>(null);

  // Scrubber & clock updated smoothly without parent App re-renders
  const [clockSec, setClockSec] = useState(() => audioEngine.getCurrentTimeSec());
  const [effectiveDuration, setEffectiveDuration] = useState(
    () => durationSec || audioEngine.getDurationSec()
  );
  const [dragPreviewSec, setDragPreviewSec] = useState<number | null>(null);

  const followContainerRef = useRef<HTMLDivElement | null>(null);
  const userRole = user?.role || 'listener';

  const surahMeta = useMemo(
    () => getSurahMeta(selectedSurahNumber),
    [selectedSurahNumber]
  );

  const currentRecitation: Recitation | null = useMemo(() => {
    return (
      recitations.find(
        (r) => r.surahNumber === selectedSurahNumber && r.status !== 'draft'
      ) || null
    );
  }, [recitations, selectedSurahNumber]);

  const hasTiming = Boolean(
    currentRecitation?.timing &&
      currentRecitation.timing.segments.length > 0 &&
      currentRecitation.timing.timingMode !== 'none'
  );

  const isFavorite = favorites.includes(selectedSurahNumber);

  // Subscribe to throttled audio clock locally inside NowPlayingPage
  useEffect(() => {
    const unsub = audioEngine.subscribeTime((sec, dur) => {
      setClockSec(sec);
      setEffectiveDuration(dur > 0 ? dur : durationSec);
    });
    return unsub;
  }, [durationSec]);

  useEffect(() => {
    if (durationSec > 0) {
      setEffectiveDuration(durationSec);
    }
  }, [durationSec]);

  // Subscribe to syncEngine active ayah & scroll-away state
  useEffect(() => {
    const unsubAyah = syncEngine.subscribeActiveAyah(setActiveAyah);
    const unsubAway = syncEngine.subscribeScrollAway(setUserScrolledAway);
    return () => {
      unsubAyah();
      unsubAway();
    };
  }, []);

  // Load verses when switching to Follow-along tab or sharing
  useEffect(() => {
    let active = true;
    setLoadingVerses(true);
    getSurahVerses(selectedSurahNumber)
      .then((loaded) => {
        if (active) {
          setVerses(loaded);
          setLoadingVerses(false);
        }
      })
      .catch(() => {
        if (active) setLoadingVerses(false);
      });
    return () => {
      active = false;
    };
  }, [selectedSurahNumber]);

  // Attach follow-along container when tab is 'follow'
  useEffect(() => {
    if (activeTab === 'follow' && !loadingVerses && followContainerRef.current) {
      syncEngine.attachContainer(followContainerRef.current);
      return () => syncEngine.attachContainer(null);
    }
    syncEngine.attachContainer(null);
    return undefined;
  }, [activeTab, loadingVerses, selectedSurahNumber]);

  // Offline status for current recitation
  useEffect(() => {
    if (!currentRecitation?.audioUrl) {
      setIsCached(false);
      return;
    }
    isAudioCached(currentRecitation.audioUrl).then(setIsCached);
  }, [currentRecitation?.audioUrl]);

  const displayedSec = dragPreviewSec ?? clockSec;
  const totalSec = effectiveDuration > 0 ? effectiveDuration : 0;

  const handleToggleDownload = useCallback(async () => {
    if (!currentRecitation?.audioUrl) return;
    triggerHaptic('light', settings.hapticsEnabled);

    if (isCached) {
      await removeCachedAudio(currentRecitation.audioUrl);
      setIsCached(false);
      showToast('تم حذف التلاوة من التنزيلات المحلية', 'info');
      refreshDownloadStats(
        recitations.filter((r) => r.status !== 'draft' && r.audioUrl).map((r) => r.audioUrl)
      );
      return;
    }

    if (settings.downloadWifiOnly && !isWifiConnectionAvailable()) {
      showToast('التنزيل مقيّد بشبكة Wi-Fi من الإعدادات', 'warning');
      return;
    }

    try {
      setDownloadPct(0);
      await cacheAudioFile(currentRecitation.audioUrl, (pct) => setDownloadPct(pct));
      setIsCached(true);
      setDownloadPct(null);
      showToast(`تم تنزيل سورة ${surahMeta.name} للاستماع دون اتصال`, 'success');
      refreshDownloadStats(
        recitations.filter((r) => r.status !== 'draft' && r.audioUrl).map((r) => r.audioUrl)
      );
    } catch {
      setDownloadPct(null);
      showToast('تعذّر تنزيل التلاوة حاليًا', 'danger');
    }
  }, [
    currentRecitation?.audioUrl,
    isCached,
    settings.hapticsEnabled,
    settings.downloadWifiOnly,
    surahMeta.name,
    recitations,
    refreshDownloadStats,
    showToast,
  ]);

  const handleTapAyahInFollow = (ayahNum: number) => {
    const startSec = syncEngine.getSegmentStartSec(ayahNum);
    if (startSec === null) return;
    triggerHaptic('light', settings.hapticsEnabled);
    onSeekSec(startSec);
    if (!isPlaying) {
      onTogglePlayPause();
    }
  };

  const handleShareCurrent = () => {
    const targetNum = activeAyah || 1;
    const verseObj = verses.find((v) => v.id === targetNum) || verses[0];
    if (!verseObj) return;
    setShareVerse({
      surahNumber: selectedSurahNumber,
      surahName: surahMeta.name,
      ayahNumber: verseObj.id,
      text: verseObj.text,
    });
  };

  const formatSleepLabel = (timer: SleepTimerState): string => {
    if (timer.mode === 'end_of_surah') return 'نهاية السورة';
    if (timer.mode === 'minutes' && timer.minutes) {
      return `${toArabicDigits(timer.minutes, settings.digitsMode)} د`;
    }
    return 'إيقاف';
  };

  const availableRecitationSurahs = useMemo(() => {
    const map = new Map<number, Recitation>();
    for (const r of recitations) {
      if (r.status !== 'draft') map.set(r.surahNumber, r);
    }
    return map;
  }, [recitations]);

  const showWordSpans = Boolean(
    currentRecitation?.timing?.timingMode === 'word' && verses.length <= 60
  );

  return (
    <div className="min-h-[calc(100dvh-var(--bottom-chrome)-var(--safe-bottom)-2rem)] lg:min-h-dvh flex flex-col">
      {/* Compact Header (2 interactive elements for clean fold budget) */}
      <header className="sticky top-0 z-20 bg-[var(--glass)] backdrop-blur-md border-b border-[var(--line)] pt-safe">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setSurahPickerOpen(true)}
            className="min-h-[44px] px-2 flex items-center gap-1.5 rounded-sm hover:bg-[var(--surface-2)] text-start transition-colors cursor-pointer min-w-0"
            aria-label="اختيار سورة أخرى"
          >
            <span className="font-amiri text-lg font-bold text-[var(--ink)] truncate">
              سورة {surahMeta.name}
            </span>
            <ChevronDown className="w-4 h-4 text-[var(--ink-2)] shrink-0" />
          </button>

          <IconButton
            label="خيارات التلاوة والمشغّل"
            variant="ghost"
            onClick={() => setOptionsOpen(true)}
          >
            <Sliders className="w-5 h-5" />
          </IconButton>
        </div>
      </header>

      <div className="flex-1 max-w-3xl w-full mx-auto px-4 py-2.5 flex flex-col justify-between gap-2.5">
        {/* Top Segmented View Switcher: Cover vs Follow-along */}
        <div className="flex items-center justify-center">
          <Segmented
            value={activeTab}
            onChange={(val) => {
              triggerHaptic('light', settings.hapticsEnabled);
              setActiveTab(val);
            }}
            ariaLabel="عرض المشغّل"
            options={[
              { value: 'cover', label: 'الغلاف' },
              { value: 'follow', label: 'المتابعة' },
            ]}
          />
        </div>

        {/* Center Stage */}
        {activeTab === 'cover' ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-2">
            <div className="relative w-full max-w-sm h-48 sm:h-64 overflow-hidden">
              <ReciterPortrait
                src={reciterProfile.avatarUrl}
                alt={reciterProfile.name || 'القارئ فريد حسين'}
                size="hero"
                fadeToSurface
                fadeTarget="canvas"
                focalPoint={reciterProfile.portraitFocalPoint || { x: 50, y: 20 }}
                className="w-full h-full"
              />
            </div>

            <div className="space-y-1 max-w-md -mt-3 relative z-10">
              <h2 className="font-amiri text-2xl sm:text-3xl font-bold text-[var(--ink)]">
                سورة {surahMeta.name}
              </h2>
              <p className="text-sm text-[var(--ink-2)]">
                {reciterProfile.name || 'القارئ فريد حسين'} ·{' '}
                {currentRecitation?.rewaya || 'حفص عن عاصم'}
              </p>
              <p className="text-xs text-[var(--ink-2)]">
                {surahMeta.revelationType} · {toArabicDigits(surahMeta.ayahCount, settings.digitsMode)}{' '}
                آية
                {sleepTimer.mode ? ` · مؤقت النوم: ${formatSleepLabel(sleepTimer)}` : ''}
                {abLoop.enabled && abLoop.startSec !== null && abLoop.endSec !== null
                  ? ` · تكرار ${formatArabicClock(abLoop.startSec, settings.digitsMode)}–${formatArabicClock(abLoop.endSec, settings.digitsMode)}`
                  : ''}
              </p>
            </div>

            <Button
              variant="secondary"
              size="sm"
              icon={<BookOpen className="w-4 h-4" />}
              onClick={() => navigate(`/read/${selectedSurahNumber}`)}
            >
              قراءة السورة في المصحف
            </Button>

            {!currentRecitation?.audioUrl && (
              <p className="text-xs text-[var(--ink-2)] bg-[var(--surface-2)] px-4 py-2 rounded-md border border-[var(--line)]">
                لا يوجد تسجيل صوتي منشور لهذه السورة بعد — يمكنك قراءة النص الكريم كاملًا في المصحف.
              </p>
            )}
          </div>
        ) : (
          <div className="flex-1 flex flex-col gap-3 min-h-[260px]">
            {!hasTiming && currentRecitation?.audioUrl && (
              <div className="px-3.5 py-2 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--ink-2)] flex items-center justify-between gap-2">
                <span>هذه التلاوة لا تحتوي على توقيت آيات مفعّل بعد.</span>
                <button
                  type="button"
                  onClick={() => navigate(`/read/${selectedSurahNumber}`)}
                  className="text-[var(--primary)] font-semibold whitespace-nowrap cursor-pointer"
                >
                  فتح المصحف
                </button>
              </div>
            )}

            <Surface
              variant="elevated"
              padding="md"
              className="flex-1 max-h-[50dvh] overflow-y-auto"
            >
              {loadingVerses ? (
                <p className="text-center py-10 text-sm text-[var(--ink-2)]">
                  جاري تحميل الآيات المباركة...
                </p>
              ) : (
                <div ref={followContainerRef} className="space-y-4">
                  {surahMeta.hasBasmalahHeader && (
                    <p className="font-quran text-center text-lg text-[var(--primary)]">
                      {BASMALAH_TEXT}
                    </p>
                  )}

                  <div
                    className="font-quran text-justify leading-[2.2] text-[var(--ink)]"
                    style={{ fontSize: `calc(1.28rem * ${settings.fontSizeScale})` }}
                  >
                    {verses.map((v) => (
                      <span
                        key={v.id}
                        data-ayah-el={v.id}
                        onClick={() => handleTapAyahInFollow(v.id)}
                        className="inline px-1 transition-colors duration-150 cursor-pointer"
                      >
                        {showWordSpans
                          ? v.words.map((word, wIdx) => (
                              <React.Fragment key={wIdx}>
                                <span data-word-el={`${v.id}-${wIdx}`} className="inline px-0.5">
                                  {word}
                                </span>{' '}
                              </React.Fragment>
                            ))
                          : `${v.text} `}
                        <span className="font-amiri text-[0.82em] text-[var(--primary)] mx-0.5">
                          ﴿{toArabicDigits(v.id, settings.digitsMode)}﴾
                        </span>{' '}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </Surface>

            {userScrolledAway && isPlaying && hasTiming && (
              <div className="flex justify-center">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => syncEngine.scrollToCurrentAyah()}
                >
                  العودة للآية الجارية
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Audio Scrubber & Primary Transport */}
        <div className="space-y-3 pb-2">
          {showArcScrubber && totalSec > 0 ? (
            <div className="py-1">
              <CameraZoomArcDial
                min={0}
                max={totalSec}
                step={1}
                value={displayedSec}
                mode="timeline"
                size="compact"
                enableHapticTick={settings.hapticsEnabled}
                ariaLabel="قرص التمرير الصوتي"
                formatValue={(sec) => formatArabicClock(sec, settings.digitsMode)}
                onChange={(sec) => {
                  setDragPreviewSec(sec);
                  onSeekSec(sec);
                }}
                onScrubStateChange={(scrubbing) => {
                  if (!scrubbing) setDragPreviewSec(null);
                }}
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              <Slider
                min={0}
                max={Math.max(1, Math.round(totalSec))}
                step={1}
                value={Math.min(Math.round(displayedSec), Math.max(1, Math.round(totalSec)))}
                disabled={!currentRecitation?.audioUrl}
                ariaLabel="شريط التقدم الزمني للتلاوة"
                onChange={(val) => {
                  setDragPreviewSec(val);
                  onSeekSec(val);
                  window.setTimeout(() => setDragPreviewSec(null), 120);
                }}
              />
              <div className="flex items-center justify-between text-xs text-[var(--ink-2)] tabular-nums">
                <span>{formatArabicClock(displayedSec, settings.digitsMode)}</span>
                <span>{formatArabicClock(totalSec, settings.digitsMode)}</span>
              </div>
            </div>
          )}

          {/* Calm Primary Transport Row (3 controls keeping fold budget clean) */}
          <div className="flex items-center justify-center gap-6">
            <IconButton label="السورة السابقة" variant="ghost" onClick={onPrevSurah}>
              <SkipForward className="w-6 h-6" />
            </IconButton>

            <button
              type="button"
              disabled={!currentRecitation?.audioUrl}
              onClick={() => {
                triggerHaptic('medium', settings.hapticsEnabled);
                onTogglePlayPause();
              }}
              aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل التلاوة'}
              className="w-[74px] h-[74px] rounded-full bg-[var(--primary)] text-[var(--on-primary)] hover:bg-[var(--primary-deep)] disabled:opacity-45 flex items-center justify-center shadow-[var(--shadow-lg)] transition-transform duration-150 active:scale-95 cursor-pointer"
            >
              {isPlaying ? (
                <Pause className="w-8 h-8" />
              ) : (
                <Play className="w-8 h-8 ms-1" />
              )}
            </button>

            <IconButton label="السورة التالية" variant="ghost" onClick={onNextSurah}>
              <SkipBack className="w-6 h-6" />
            </IconButton>
          </div>
        </div>
      </div>

      {/* Playback Options Sheet */}
      <Sheet
        open={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        title="خيارات التلاوة والمشغّل"
      >
        <div className="space-y-4">
          {/* Quick Actions Grid */}
          <div className="grid grid-cols-4 gap-2">
            <button
              type="button"
              onClick={() => {
                toggleFavorite(selectedSurahNumber);
                triggerHaptic('light', settings.hapticsEnabled);
              }}
              className={`min-h-[60px] p-2 rounded-md border flex flex-col items-center justify-center gap-1 text-xs cursor-pointer transition-colors ${
                isFavorite
                  ? 'bg-[var(--primary-tint)] border-[var(--primary)] text-[var(--primary)] font-semibold'
                  : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink)]'
              }`}
            >
              <Heart className="w-4 h-4" />
              <span>{isFavorite ? 'مفضلة' : 'تفضيل'}</span>
            </button>

            <button
              type="button"
              disabled={!currentRecitation?.audioUrl}
              onClick={handleToggleDownload}
              className={`min-h-[60px] p-2 rounded-md border flex flex-col items-center justify-center gap-1 text-xs cursor-pointer transition-colors disabled:opacity-45 ${
                isCached
                  ? 'bg-[var(--success-tint)] border-[var(--success)] text-[var(--success)] font-semibold'
                  : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink)]'
              }`}
            >
              {isCached ? <Check className="w-4 h-4" /> : <Download className="w-4 h-4" />}
              <span>
                {downloadPct !== null
                  ? `${toArabicDigits(downloadPct, settings.digitsMode)}%`
                  : isCached
                  ? 'محفوظة'
                  : 'تنزيل'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOptionsOpen(false);
                setSleepSheetOpen(true);
              }}
              className={`min-h-[60px] p-2 rounded-md border flex flex-col items-center justify-center gap-1 text-xs cursor-pointer transition-colors ${
                sleepTimer.mode
                  ? 'bg-[var(--primary-tint)] border-[var(--primary)] text-[var(--primary)] font-semibold'
                  : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink)]'
              }`}
            >
              <Moon className="w-4 h-4" />
              <span>{sleepTimer.mode ? formatSleepLabel(sleepTimer) : 'مؤقت نوم'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOptionsOpen(false);
                handleShareCurrent();
              }}
              className="min-h-[60px] p-2 rounded-md border bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink)] flex flex-col items-center justify-center gap-1 text-xs cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>مشاركة</span>
            </button>
          </div>

          {/* Seek -10s / +10s */}
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="secondary"
              size="sm"
              disabled={!currentRecitation?.audioUrl}
              icon={<RotateCw className="w-4 h-4" />}
              onClick={() => onSeekSec(Math.max(0, audioEngine.getCurrentTimeSec() - 10))}
            >
              تأخير {toArabicDigits(10, settings.digitsMode)} ثوانٍ
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={!currentRecitation?.audioUrl}
              icon={<RotateCcw className="w-4 h-4" />}
              onClick={() =>
                onSeekSec(Math.min(totalSec || 99999, audioEngine.getCurrentTimeSec() + 10))
              }
            >
              تقديم {toArabicDigits(10, settings.digitsMode)} ثوانٍ
            </Button>
          </div>

          {/* Playback Speed */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--ink-2)]">
              <span>سرعة التلاوة</span>
              <span className="tabular-nums font-semibold text-[var(--primary)]">
                {toArabicDigits(settings.playbackRate, settings.digitsMode)}×
              </span>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[0.75, 1, 1.25, 1.5].map((rate) => (
                <Button
                  key={rate}
                  variant={settings.playbackRate === rate ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => updateSettings({ playbackRate: rate })}
                >
                  {toArabicDigits(rate, settings.digitsMode)}×
                </Button>
              ))}
            </div>
            <Slider
              min={0.5}
              max={2}
              step={0.05}
              value={settings.playbackRate}
              ariaLabel="سرعة التلاوة الدقيقة"
              onChange={(val) => updateSettings({ playbackRate: val })}
            />
          </div>

          {/* Volume */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[var(--ink-2)]">
              <span>مستوى الصوت</span>
              <span className="tabular-nums font-semibold text-[var(--ink)]">
                {toArabicDigits(Math.round(settings.volume * 100), settings.digitsMode)}%
              </span>
            </div>
            <Slider
              min={0}
              max={1}
              step={0.05}
              value={settings.volume}
              ariaLabel="مستوى الصوت"
              onChange={(val) => updateSettings({ volume: val })}
            />
          </div>

          {/* A-B Memorization Loop */}
          <Surface variant="elevated" padding="sm" className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-[var(--ink)] flex items-center gap-1.5">
                <Repeat className="w-4 h-4 text-[var(--primary)]" />
                تكرار المقطع للحفظ (أ – ب)
              </span>
              {abLoop.enabled && (
                <button
                  type="button"
                  onClick={clearAbLoop}
                  className="text-xs text-[var(--danger)] flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  إلغاء
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant={abLoop.startSec !== null ? 'primary' : 'secondary'}
                size="sm"
                disabled={!currentRecitation?.audioUrl}
                onClick={() => {
                  const t = audioEngine.getCurrentTimeSec();
                  setAbLoop({ startSec: t, enabled: Boolean(abLoop.endSec && abLoop.endSec > t) });
                }}
              >
                {abLoop.startSec !== null
                  ? `أ: ${formatArabicClock(abLoop.startSec, settings.digitsMode)}`
                  : 'تعيين نقطة أ'}
              </Button>
              <Button
                variant={abLoop.endSec !== null ? 'primary' : 'secondary'}
                size="sm"
                disabled={!currentRecitation?.audioUrl || abLoop.startSec === null}
                onClick={() => {
                  const t = audioEngine.getCurrentTimeSec();
                  if (abLoop.startSec !== null && t > abLoop.startSec + 0.5) {
                    setAbLoop({ endSec: t, enabled: true });
                    showToast('تم تفعيل تكرار المقطع للحفظ', 'success');
                  } else {
                    showToast('اختر نقطة ب بعد نقطة أ', 'warning');
                  }
                }}
              >
                {abLoop.endSec !== null
                  ? `ب: ${formatArabicClock(abLoop.endSec, settings.digitsMode)}`
                  : 'تعيين نقطة ب'}
              </Button>
            </div>
          </Surface>

          {/* Switches & Secondary Actions */}
          <ListGroup>
            <ListRow
              title="قرص المسح الدقيق"
              subtitle="شريط تمرير منحني للانتقال بالثانية"
              trailing={
                <Switch
                  checked={showArcScrubber}
                  onChange={setShowArcScrubber}
                  ariaLabel="تفعيل قرص المسح الدقيق"
                />
              }
            />
            <ListRow
              title="تكرار السورة الحالية"
              trailing={
                <Switch
                  checked={settings.repeatOne}
                  onChange={(v) => updateSettings({ repeatOne: v })}
                  ariaLabel="تكرار السورة الحالية"
                />
              }
            />
            <ListRow
              title="تشغيل السورة التالية تلقائيًا"
              trailing={
                <Switch
                  checked={settings.autoPlayNextSurah}
                  onChange={(v) => updateSettings({ autoPlayNextSurah: v })}
                  ariaLabel="تشغيل السورة التالية تلقائيًا"
                />
              }
            />
            <ListRow
              title="معايرة تزامن البلوتوث"
              subtitle={`${toArabicDigits(settings.syncOffsetMs, settings.digitsMode)} مللي ثانية`}
              leading={<Activity className="w-5 h-5 text-[var(--primary)]" />}
              onClick={() => {
                setOptionsOpen(false);
                setCalibrationOpen(true);
              }}
            />
            {(userRole === 'owner' || userRole === 'reader') && currentRecitation && (
              <ListRow
                title="ضبط توقيت الآيات في الاستوديو"
                subtitle="متاح في استوديو القارئ"
                leading={<Sparkles className="w-5 h-5 text-[var(--gold)]" />}
                onClick={() => {
                  setOptionsOpen(false);
                  setSyncModalRecitation(currentRecitation);
                }}
              />
            )}
          </ListGroup>
        </div>
      </Sheet>

      {/* Surah Quick Switcher Sheet */}
      <Sheet
        open={surahPickerOpen}
        onClose={() => setSurahPickerOpen(false)}
        title="اختيار سورة"
      >
        <div className="space-y-1">
          {SURAHS_META.map((s) => {
            const hasRec = availableRecitationSurahs.has(s.number);
            const active = s.number === selectedSurahNumber;
            return (
              <button
                key={s.number}
                type="button"
                onClick={() => {
                  setSurahPickerOpen(false);
                  onSelectSurah(s.number, hasRec);
                }}
                className={`w-full min-h-[52px] px-3 py-2 rounded-sm flex items-center justify-between gap-3 text-start cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--primary-tint)] text-[var(--primary)] font-semibold'
                    : 'hover:bg-[var(--surface-2)] text-[var(--ink)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-8 h-8 rounded-sm bg-[var(--surface-2)] text-xs font-semibold flex items-center justify-center shrink-0 tabular-nums">
                    {toArabicDigits(s.number, settings.digitsMode)}
                  </span>
                  <div className="min-w-0">
                    <div className="font-amiri text-base font-bold truncate">سورة {s.name}</div>
                    <div className="text-xs text-[var(--ink-2)]">
                      {s.revelationType} · {toArabicDigits(s.ayahCount, settings.digitsMode)} آية
                    </div>
                  </div>
                </div>
                {hasRec && (
                  <span className="text-xs text-[var(--primary)] font-semibold shrink-0">
                    صوت متاح
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </Sheet>

      {/* Sleep Timer Quick Sheet */}
      <Sheet
        open={sleepSheetOpen}
        onClose={() => setSleepSheetOpen(false)}
        title="مؤقت النوم"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: 'إيقاف المؤقت', val: null },
              { label: `بعد ${toArabicDigits(15, settings.digitsMode)} دقيقة`, val: 15 },
              { label: `بعد ${toArabicDigits(30, settings.digitsMode)} دقيقة`, val: 30 },
              { label: `بعد ${toArabicDigits(45, settings.digitsMode)} دقيقة`, val: 45 },
              { label: `بعد ${toArabicDigits(60, settings.digitsMode)} دقيقة`, val: 60 },
              { label: 'نهاية السورة', val: -1 },
            ].map((opt) => (
              <Button
                key={String(opt.val)}
                variant={sleepTimer.minutes === opt.val ? 'primary' : 'secondary'}
                onClick={() => {
                  onSelectSleepTimer(opt.val);
                  setSleepSheetOpen(false);
                }}
              >
                {opt.label}
              </Button>
            ))}
          </div>

          <div className="pt-3 border-t border-[var(--line)] space-y-2">
            <label htmlFor="custom-sleep-min" className="block text-xs text-[var(--ink-2)]">
              مدة مخصصة (بالدقائق)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="custom-sleep-min"
                type="number"
                min={1}
                max={240}
                value={customSleepMin}
                onChange={(e) => setCustomSleepMin(e.target.value)}
                className="flex-1 min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--ink)] tabular-nums"
              />
              <Button
                variant="primary"
                onClick={() => {
                  const n = Number(customSleepMin);
                  if (Number.isFinite(n) && n >= 1 && n <= 240) {
                    onSelectSleepTimer(Math.round(n));
                    setSleepSheetOpen(false);
                  }
                }}
              >
                تعيين
              </Button>
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--line)]">
            <Button
              variant="secondary"
              fullWidth
              icon={<Moon className="w-4 h-4" />}
              onClick={() => {
                setSleepSheetOpen(false);
                useUiStore.getState().setSleepOverlayOpen(true);
              }}
            >
              تشغيل وضع النوم الداكن
            </Button>
          </div>
        </div>
      </Sheet>

      <SyncCalibrationSheet
        open={calibrationOpen}
        onClose={() => setCalibrationOpen(false)}
        syncOffsetMs={settings.syncOffsetMs}
        digitsMode={settings.digitsMode}
        onSaveOffset={(offsetMs) => updateSettings({ syncOffsetMs: offsetMs })}
      />

      {shareVerse && (
        <ShareCardModal
          verse={shareVerse}
          reciterName={reciterProfile.name}
          rewaya={currentRecitation?.rewaya}
          onClose={() => setShareVerse(null)}
        />
      )}

      {!currentRecitation && !surahPickerOpen && recitations.length === 0 && (
        <div className="sr-only">
          <EmptyState title="جاري التحميل" />
        </div>
      )}
    </div>
  );
};
