import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Copy,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
} from 'lucide-react';
import type { QuranVerse, RecitationReadingMode, RecitationTiming } from '../types';
import { BASMALAH_TEXT, getSurahMeta, getSurahVerses } from '../data/quranData';
import { syncEngine } from '../engines';
import { triggerHaptic } from '../platform';
import { toArabicDigits } from '../utils/arabicNumbers';
import {
  Button,
  IconButton,
  ScreenHeader,
  Segmented,
  Sheet,
  Slider,
  Surface,
  Switch,
} from '../design/ui';
import { ShareCardModal, type ShareVerseInput } from '../components/ShareCardModal';
import {
  usePlayerStore,
  useUiStore,
  useUserDataStore,
} from '../stores';

interface ReaderPageProps {
  onSelectSurah: (surahNumber: number, autoPlay?: boolean) => void;
  onTogglePlayPause: () => void;
  onSeekSec: (sec: number) => void;
}

type ReaderMode = 'flow' | 'pages' | 'ayah';
type PaperTone = 'default' | 'parchment' | 'sepia' | 'night';
type LineSpacing = 'normal' | 'relaxed' | 'airy';

const LAST_READ_KEY = 'fareed_last_read_v1';
const PAPER_TONE_KEY = 'fareed_mushaf_paper_v1';
const LINE_SPACING_KEY = 'fareed_mushaf_spacing_v1';
const WORD_TRACK_KEY = 'fareed_mushaf_word_track_v1';

function normalizeReaderMode(mode: RecitationReadingMode): ReaderMode {
  if (mode === 'mushaf' || mode === 'pages') return 'pages';
  if (mode === 'ayah') return 'ayah';
  return 'flow';
}

function readLocalPref<T extends string>(key: string, fallback: T, allowed: T[]): T {
  try {
    const val = localStorage.getItem(key) as T | null;
    if (val && allowed.includes(val)) return val;
  } catch {
    // ignore
  }
  return fallback;
}

function saveLastRead(surahNumber: number, surahName: string, ayahNumber: number, page: number) {
  try {
    localStorage.setItem(
      LAST_READ_KEY,
      JSON.stringify({ surahNumber, surahName, ayahNumber, page, updatedAt: Date.now() })
    );
  } catch {
    // ignore
  }
}

export const ReaderPage: React.FC<ReaderPageProps> = ({
  onSelectSurah,
  onTogglePlayPause,
  onSeekSec,
}) => {
  const { surah } = useParams();
  const navigate = useNavigate();

  const parsedSurah = Number(surah);
  const surahNumber =
    Number.isInteger(parsedSurah) && parsedSurah >= 1 && parsedSurah <= 114
      ? parsedSurah
      : 1;

  const recitations = usePlayerStore((s) => s.recitations);
  const reciterProfile = usePlayerStore((s) => s.reciterProfile);
  const selectedSurahNumber = usePlayerStore((s) => s.selectedSurahNumber);
  const deepLinkAyah = usePlayerStore((s) => s.deepLinkAyah);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const setDeepLinkAyah = usePlayerStore((s) => s.setDeepLinkAyah);

  const settings = useUserDataStore((s) => s.settings);
  const bookmarks = useUserDataStore((s) => s.bookmarks);
  const updateSettings = useUserDataStore((s) => s.updateSettings);
  const addBookmark = useUserDataStore((s) => s.addBookmark);
  const removeBookmark = useUserDataStore((s) => s.removeBookmark);
  const showToast = useUiStore((s) => s.showToast);

  const [verses, setVerses] = useState<QuranVerse[]>([]);
  const [loading, setLoading] = useState(true);
  const [displaySheetOpen, setDisplaySheetOpen] = useState(false);
  const [selectedVerse, setSelectedVerse] = useState<QuranVerse | null>(null);
  const [shareVerse, setShareVerse] = useState<ShareVerseInput | null>(null);
  const [userScrolledAway, setUserScrolledAway] = useState(false);
  const [activeAyah, setActiveAyah] = useState<number | null>(null);
  const [timingSource, setTimingSource] = useState<RecitationTiming['source'] | null>(null);

  const [paperTone, setPaperTone] = useState<PaperTone>(() =>
    readLocalPref(PAPER_TONE_KEY, 'default', ['default', 'parchment', 'sepia', 'night'])
  );
  const [lineSpacing, setLineSpacing] = useState<LineSpacing>(() =>
    readLocalPref(LINE_SPACING_KEY, 'relaxed', ['normal', 'relaxed', 'airy'])
  );
  const [wordTrackingEnabled, setWordTrackingEnabled] = useState<boolean>(() => {
    try {
      const val = localStorage.getItem(WORD_TRACK_KEY);
      return val === null ? true : val === 'true';
    } catch {
      return true;
    }
  });

  const containerRef = useRef<HTMLElement | null>(null);

  const surahMeta = useMemo(() => getSurahMeta(surahNumber), [surahNumber]);
  const mode = normalizeReaderMode(settings.readingMode);

  const [activePage, setActivePage] = useState<number>(surahMeta.startPage);
  const [focusedAyahIdx, setFocusedAyahIdx] = useState<number>(0);

  const surahRecitation = useMemo(
    () =>
      recitations.find((r) => r.surahNumber === surahNumber && r.status !== 'draft') ||
      null,
    [recitations, surahNumber]
  );

  const isCurrentPlayingSurah = selectedSurahNumber === surahNumber;
  const shouldHighlightWords = Boolean(
    isCurrentPlayingSurah && wordTrackingEnabled && timingSource !== null
  );

  const bookmarkedAyahSet = useMemo(() => {
    const set = new Set<number>();
    for (const b of bookmarks) {
      if (b.surahNumber === surahNumber) set.add(b.ayahNumber);
    }
    return set;
  }, [bookmarks, surahNumber]);

  const handlePaperToneChange = (next: PaperTone) => {
    setPaperTone(next);
    try {
      localStorage.setItem(PAPER_TONE_KEY, next);
    } catch {
      // ignore
    }
  };

  const handleLineSpacingChange = (next: LineSpacing) => {
    setLineSpacing(next);
    try {
      localStorage.setItem(LINE_SPACING_KEY, next);
    } catch {
      // ignore
    }
  };

  const handleWordTrackingChange = (next: boolean) => {
    setWordTrackingEnabled(next);
    try {
      localStorage.setItem(WORD_TRACK_KEY, String(next));
    } catch {
      // ignore
    }
  };

  // Load verified Quran verses for this surah
  useEffect(() => {
    let active = true;
    setLoading(true);
    setSelectedVerse(null);
    getSurahVerses(surahNumber)
      .then((loaded) => {
        if (!active) return;
        setVerses(loaded);
        setLoading(false);
        const targetAyah = deepLinkAyah
          ? loaded.find((v) => v.id === deepLinkAyah)
          : loaded[0];
        if (targetAyah) {
          setActivePage(targetAyah.page);
          setFocusedAyahIdx(Math.max(0, loaded.findIndex((v) => v.id === targetAyah.id)));
          saveLastRead(surahNumber, surahMeta.name, targetAyah.id, targetAyah.page);
        } else {
          setActivePage(surahMeta.startPage);
          setFocusedAyahIdx(0);
          saveLastRead(surahNumber, surahMeta.name, 1, surahMeta.startPage);
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [surahNumber, surahMeta.name, surahMeta.startPage, deepLinkAyah]);

  // Save reading position whenever page or focused ayah changes
  useEffect(() => {
    if (verses.length === 0) return;
    if (mode === 'ayah') {
      const v = verses[focusedAyahIdx];
      if (v) saveLastRead(surahNumber, surahMeta.name, v.id, v.page);
    } else if (mode === 'pages') {
      const firstOnPage = verses.find((v) => v.page === activePage);
      if (firstOnPage) saveLastRead(surahNumber, surahMeta.name, firstOnPage.id, activePage);
    }
  }, [mode, activePage, focusedAyahIdx, verses, surahNumber, surahMeta.name]);

  // Scroll to deep-linked ayah after verses render
  useEffect(() => {
    if (loading || !deepLinkAyah || !containerRef.current) return;
    const targetEl = containerRef.current.querySelector<HTMLElement>(
      `[data-ayah-el="${deepLinkAyah}"]`
    );
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setDeepLinkAyah(null);
    }
  }, [loading, deepLinkAyah, mode, activePage, setDeepLinkAyah]);

  // Attach syncEngine container when this surah is the active audio surah
  useEffect(() => {
    if (loading || !isCurrentPlayingSurah || !containerRef.current) {
      syncEngine.attachContainer(null);
      return undefined;
    }
    syncEngine.attachContainer(containerRef.current);
    syncEngine.evaluateOnce();
    return () => syncEngine.attachContainer(null);
  }, [loading, isCurrentPlayingSurah, mode, activePage, focusedAyahIdx, shouldHighlightWords]);

  // Watch active ayah, timing source, and scroll-away state from syncEngine
  useEffect(() => {
    const unsubAyah = syncEngine.subscribeActiveAyah((ayah) => {
      setActiveAyah(isCurrentPlayingSurah ? ayah : null);
    });
    const unsubSource = syncEngine.subscribeTimingSource((src) => {
      setTimingSource(isCurrentPlayingSurah ? src : null);
    });
    const unsubAway = syncEngine.subscribeScrollAway(setUserScrolledAway);
    return () => {
      unsubAyah();
      unsubSource();
      unsubAway();
    };
  }, [isCurrentPlayingSurah]);

  // Auto-advance page or single ayah view when activeAyah moves during playback
  useEffect(() => {
    if (!isCurrentPlayingSurah || !isPlaying || !activeAyah || !settings.autoScrollToAyah) {
      return;
    }
    const foundIdx = verses.findIndex((v) => v.id === activeAyah);
    if (foundIdx === -1) return;
    const v = verses[foundIdx];
    if (mode === 'pages' && v.page !== activePage) {
      setActivePage(v.page);
    } else if (mode === 'ayah' && foundIdx !== focusedAyahIdx) {
      setFocusedAyahIdx(foundIdx);
    }
  }, [
    activeAyah,
    isCurrentPlayingSurah,
    isPlaying,
    settings.autoScrollToAyah,
    verses,
    mode,
    activePage,
    focusedAyahIdx,
  ]);

  // Keyboard navigation on desktop (Left/Right arrows in RTL)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (displaySheetOpen || selectedVerse || shareVerse) return;
      if (mode === 'pages') {
        if (e.key === 'ArrowLeft') {
          setActivePage((p) => Math.min(surahMeta.endPage, p + 1));
        } else if (e.key === 'ArrowRight') {
          setActivePage((p) => Math.max(surahMeta.startPage, p - 1));
        }
      } else if (mode === 'ayah') {
        if (e.key === 'ArrowLeft') {
          setFocusedAyahIdx((i) => Math.min(verses.length - 1, i + 1));
        } else if (e.key === 'ArrowRight') {
          setFocusedAyahIdx((i) => Math.max(0, i - 1));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, surahMeta.startPage, surahMeta.endPage, verses.length, displaySheetOpen, selectedVerse, shareVerse]);

  const pageNumbers = useMemo(() => {
    const pages: number[] = [];
    for (let p = surahMeta.startPage; p <= surahMeta.endPage; p++) {
      pages.push(p);
    }
    return pages;
  }, [surahMeta.startPage, surahMeta.endPage]);

  const currentPageVerses = useMemo(() => {
    if (mode !== 'pages') return verses;
    return verses.filter((v) => v.page === activePage);
  }, [mode, verses, activePage]);

  const currentSingleVerse = verses[focusedAyahIdx] || verses[0] || null;

  const progressPct = useMemo(() => {
    if (verses.length === 0) return 0;
    if (mode === 'pages' && pageNumbers.length > 0) {
      const idx = Math.max(0, pageNumbers.indexOf(activePage));
      return Math.round(((idx + 1) / pageNumbers.length) * 100);
    }
    if (mode === 'ayah') {
      return Math.round(((focusedAyahIdx + 1) / verses.length) * 100);
    }
    if (activeAyah && isCurrentPlayingSurah) {
      return Math.round((activeAyah / verses.length) * 100);
    }
    return 0;
  }, [mode, pageNumbers, activePage, focusedAyahIdx, verses.length, activeAyah, isCurrentPlayingSurah]);

  const paperClass =
    paperTone === 'parchment'
      ? 'mushaf-paper-parchment'
      : paperTone === 'sepia'
        ? 'mushaf-paper-sepia'
        : paperTone === 'night'
          ? 'mushaf-paper-night'
          : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink)]';

  const lineHeightValue =
    lineSpacing === 'normal' ? 2.05 : lineSpacing === 'airy' ? 2.75 : 2.38;

  const handleHeaderPlayToggle = () => {
    if (!surahRecitation?.audioUrl) {
      showToast('لا يوجد تسجيل صوتي منشور لهذه السورة حاليًا', 'info');
      return;
    }
    if (isCurrentPlayingSurah) {
      onTogglePlayPause();
    } else {
      onSelectSurah(surahNumber, true);
    }
  };

  const handlePlayFromVerse = (verse: QuranVerse) => {
    if (!surahRecitation?.audioUrl) {
      showToast('لا يتوفر تسجيل صوتي لهذه السورة', 'info');
      return;
    }
    const wasSameSurah = isCurrentPlayingSurah;
    if (!wasSameSurah) {
      onSelectSurah(surahNumber, true);
    }
    window.setTimeout(
      () => {
        const segStart = syncEngine.getSegmentStartSec(verse.id);
        if (segStart !== null) {
          onSeekSec(segStart);
          if (!isPlaying && wasSameSurah) onTogglePlayPause();
          showToast(
            `تشغيل من الآية ${toArabicDigits(verse.id, settings.digitsMode)}`,
            'info'
          );
        } else if (wasSameSurah && !isPlaying) {
          onTogglePlayPause();
        }
      },
      wasSameSurah ? 0 : 120
    );
    setSelectedVerse(null);
  };

  const handleNudgeSync = useCallback(
    (deltaMs: number) => {
      const next = Math.max(-4000, Math.min(4000, settings.syncOffsetMs + deltaMs));
      updateSettings({ syncOffsetMs: next });
      triggerHaptic('light', settings.hapticsEnabled);
    },
    [settings.syncOffsetMs, settings.hapticsEnabled, updateSettings]
  );

  const handleToggleBookmarkVerse = (verse: QuranVerse) => {
    const existing = bookmarks.find(
      (b) => b.surahNumber === surahNumber && b.ayahNumber === verse.id
    );
    if (existing) {
      removeBookmark(existing.id);
      showToast('تمت إزالة العلامة المرجعية', 'info');
    } else {
      addBookmark({
        surahNumber,
        ayahNumber: verse.id,
        surahName: surahMeta.name,
      });
      showToast(`تم حفظ علامة على الآية ${toArabicDigits(verse.id, settings.digitsMode)}`, 'success');
    }
    triggerHaptic('medium', settings.hapticsEnabled);
    setSelectedVerse(null);
  };

  const handleCopyVerse = async (verse: QuranVerse) => {
    const formatted = `﴿ ${verse.text} ﴾\n[سورة ${surahMeta.name}: ${toArabicDigits(verse.id, settings.digitsMode)}]`;
    try {
      await navigator.clipboard.writeText(formatted);
      showToast('تم نسخ الآية الكريمة', 'success');
    } catch {
      showToast('تعذّر النسخ إلى الحافظة', 'danger');
    }
    setSelectedVerse(null);
  };

  const renderVerseContent = (v: QuranVerse) => {
    // Render individual word spans whenever word tracking is active & surah is compact or near the active ayah
    const shouldRenderWords =
      shouldHighlightWords &&
      (verses.length <= 80 || Math.abs(v.id - (activeAyah ?? 1)) <= 10);

    if (!shouldRenderWords) {
      return `${v.text} `;
    }
    return v.words.map((word, wIdx) => (
      <React.Fragment key={wIdx}>
        <span data-word-el={`${v.id}-${wIdx}`} className="inline">
          {word}
        </span>{' '}
      </React.Fragment>
    ));
  };

  const currentJuz =
    mode === 'pages' && currentPageVerses[0]
      ? currentPageVerses[0].juz
      : mode === 'ayah' && currentSingleVerse
        ? currentSingleVerse.juz
        : surahMeta.startJuz;

  return (
    <div className="min-h-dvh flex flex-col">
      <ScreenHeader
        title={`سورة ${surahMeta.name}`}
        backTo="/quran"
        action={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setDisplaySheetOpen(true)}
              aria-label="إعدادات العرض والخط"
            >
              Aa
            </Button>
            {surahRecitation?.audioUrl && (
              <IconButton
                label={isCurrentPlayingSurah && isPlaying ? 'إيقاف التلاوة' : 'تشغيل التلاوة'}
                variant="primary"
                onClick={handleHeaderPlayToggle}
              >
                {isCurrentPlayingSurah && isPlaying ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
              </IconButton>
            )}
          </>
        }
      />

      {/* Reading progress hairline */}
      <div className="h-[2px] w-full bg-[var(--line)] overflow-hidden" aria-hidden="true">
        <div
          className="h-full bg-[var(--gold)] transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="max-w-3xl w-full mx-auto px-3 sm:px-4 py-4 space-y-4">
        {/* Reading Mode Switcher & Meta */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <Segmented
            value={mode}
            onChange={(next) => updateSettings({ readingMode: next })}
            ariaLabel="نمط عرض المصحف"
            options={[
              { value: 'pages', label: 'صفحات' },
              { value: 'flow', label: 'متصل' },
              { value: 'ayah', label: 'آية' },
            ]}
          />
          <span className="text-xs text-[var(--ink-2)]">
            {surahMeta.revelationType} · {toArabicDigits(surahMeta.ayahCount, settings.digitsMode)}{' '}
            آية · الجزء {toArabicDigits(currentJuz, settings.digitsMode)}
          </span>
        </div>

        {/* Live Audio Tracking Bar (visible when this surah is active) */}
        {isCurrentPlayingSurah && surahRecitation?.audioUrl && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)]/95 shadow-[var(--shadow-sm)]">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-[var(--gold)] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--ink)] truncate">
                  {activeAyah
                    ? `الآية ${toArabicDigits(activeAyah, settings.digitsMode)} تُتلى الآن`
                    : isPlaying
                      ? 'جاري تتبع التلاوة مع القارئ…'
                      : 'التلاوة متوقفة مؤقتًا'}
                </div>
                <div className="text-xs text-[var(--ink-2)] truncate">
                  {timingSource === 'auto_estimated'
                    ? 'تتبع ذكي تلقائي للآية والكلمة'
                    : timingSource
                      ? 'مزامنة موثّقة دقيقة'
                      : 'اضغط تشغيل لبدء تمييز الآيات'}
                  {settings.syncOffsetMs !== 0 && (
                    <span className="tabular-nums">
                      {' '}
                      · ({settings.syncOffsetMs > 0 ? '+' : ''}
                      {toArabicDigits((settings.syncOffsetMs / 1000).toFixed(1), settings.digitsMode)}ث)
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => handleNudgeSync(-500)}
                aria-label="تقديم التمييز نصف ثانية"
                className="min-h-[34px] min-w-[34px] rounded-lg border border-[var(--line)] flex items-center justify-center text-[var(--ink-2)] hover:border-[var(--primary)] hover:text-[var(--primary)] transition cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleNudgeSync(500)}
                aria-label="تأخير التمييز نصف ثانية"
                className="min-h-[34px] min-w-[34px] rounded-lg border border-[var(--line)] flex items-center justify-center text-[var(--ink-2)] hover:border-[var(--primary)] hover:text-[var(--primary)] transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              {settings.syncOffsetMs !== 0 && (
                <button
                  type="button"
                  onClick={() => updateSettings({ syncOffsetMs: 0 })}
                  aria-label="إعادة ضبط الإزاحة"
                  className="min-h-[34px] min-w-[34px] rounded-lg border border-[var(--line)] flex items-center justify-center text-[var(--gold)] hover:border-[var(--gold)] transition cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Pages Navigation Strip */}
        {mode === 'pages' && pageNumbers.length > 1 && (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--surface)] border border-[var(--line)]">
            <IconButton
              label="الصفحة السابقة"
              variant="ghost"
              disabled={activePage <= surahMeta.startPage}
              onClick={() => setActivePage((p) => Math.max(surahMeta.startPage, p - 1))}
            >
              <ChevronRight className="w-5 h-5" />
            </IconButton>

            <span className="text-sm font-semibold text-[var(--ink)] tabular-nums">
              صفحة {toArabicDigits(activePage, settings.digitsMode)} من{' '}
              {toArabicDigits(surahMeta.endPage, settings.digitsMode)}
            </span>

            <IconButton
              label="الصفحة التالية"
              variant="ghost"
              disabled={activePage >= surahMeta.endPage}
              onClick={() => setActivePage((p) => Math.min(surahMeta.endPage, p + 1))}
            >
              <ChevronLeft className="w-5 h-5" />
            </IconButton>
          </div>
        )}

        {/* Main Quran Text Area */}
        {loading ? (
          <Surface padding="lg" className="text-center py-14 text-sm text-[var(--ink-2)]">
            جاري فتح المصحف الشريف…
          </Surface>
        ) : mode === 'ayah' && currentSingleVerse ? (
          <div className="space-y-4">
            <div className={`rounded-lg border p-5 sm:p-7 space-y-6 shadow-[var(--shadow-sm)] ${paperClass}`}>
              <div className="flex items-center justify-between text-xs opacity-75 pb-3 border-b border-[var(--line)]">
                <span>
                  الآية {toArabicDigits(currentSingleVerse.id, settings.digitsMode)} من{' '}
                  {toArabicDigits(verses.length, settings.digitsMode)}
                </span>
                <span>
                  صفحة {toArabicDigits(currentSingleVerse.page, settings.digitsMode)} · الجزء{' '}
                  {toArabicDigits(currentSingleVerse.juz, settings.digitsMode)}
                </span>
              </div>

              <article
                ref={containerRef}
                className="font-quran text-center py-4"
                style={{
                  fontSize: `calc(1.65rem * ${settings.fontSizeScale})`,
                  lineHeight: lineHeightValue,
                }}
              >
                <span data-ayah-el={currentSingleVerse.id} className="px-2 py-1 inline">
                  {renderVerseContent(currentSingleVerse)}
                  <span className="font-amiri text-[0.78em] text-[var(--gold)] font-semibold">
                    ﴿{toArabicDigits(currentSingleVerse.id, settings.digitsMode)}﴾
                  </span>
                </span>
              </article>

              <div className="flex flex-wrap items-center justify-center gap-2 pt-3 border-t border-[var(--line)]">
                {surahRecitation?.audioUrl && (
                  <Button
                    variant="primary"
                    size="sm"
                    icon={<Play className="w-4 h-4" />}
                    onClick={() => handlePlayFromVerse(currentSingleVerse)}
                  >
                    استماع من الآية
                  </Button>
                )}
                <Button
                  variant={bookmarkedAyahSet.has(currentSingleVerse.id) ? 'primary' : 'secondary'}
                  size="sm"
                  icon={<Bookmark className="w-4 h-4" />}
                  onClick={() => handleToggleBookmarkVerse(currentSingleVerse)}
                >
                  علامة
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Copy className="w-4 h-4" />}
                  onClick={() => handleCopyVerse(currentSingleVerse)}
                >
                  نسخ
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Share2 className="w-4 h-4" />}
                  onClick={() =>
                    setShareVerse({
                      surahNumber,
                      surahName: surahMeta.name,
                      ayahNumber: currentSingleVerse.id,
                      text: currentSingleVerse.text,
                    })
                  }
                >
                  مشاركة
                </Button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <Button
                variant="secondary"
                disabled={focusedAyahIdx <= 0}
                onClick={() => setFocusedAyahIdx((i) => Math.max(0, i - 1))}
              >
                الآية السابقة
              </Button>
              <Button
                variant="secondary"
                disabled={focusedAyahIdx >= verses.length - 1}
                onClick={() => setFocusedAyahIdx((i) => Math.min(verses.length - 1, i + 1))}
              >
                الآية التالية
              </Button>
            </div>
          </div>
        ) : (
          <div className={`rounded-lg border overflow-hidden shadow-[var(--shadow-sm)] ${paperClass}`}>
            {/* Top Illuminated Mushaf Page Ribbon */}
            <div className="flex items-center justify-between px-4 py-2 text-xs font-semibold border-b border-[var(--line)] opacity-80">
              <span>الجزء {toArabicDigits(currentJuz, settings.digitsMode)}</span>
              <span className="font-amiri text-sm">سورة {surahMeta.name}</span>
              <span>
                {mode === 'pages'
                  ? `ص ${toArabicDigits(activePage, settings.digitsMode)}`
                  : `${toArabicDigits(surahMeta.ayahCount, settings.digitsMode)} آية`}
              </span>
            </div>

            <div className="p-4 sm:p-7 space-y-5">
              {/* Ornamental Surah Header Banner */}
              {(activePage === surahMeta.startPage || mode === 'flow') && (
                <div className="space-y-4">
                  <div className="relative rounded-lg border border-[var(--gold)]/45 px-4 py-3.5 text-center bg-gradient-to-r from-transparent via-[var(--primary-tint)] to-transparent">
                    <div className="flex items-center justify-center gap-3">
                      <span className="h-px flex-1 max-w-[60px] bg-[var(--gold)]/60" aria-hidden="true" />
                      <h2 className="font-amiri text-2xl sm:text-3xl font-semibold text-[var(--primary)]">
                        سورة {surahMeta.name}
                      </h2>
                      <span className="h-px flex-1 max-w-[60px] bg-[var(--gold)]/60" aria-hidden="true" />
                    </div>
                    <p className="text-xs opacity-75 mt-1">
                      {surahMeta.revelationType} · {toArabicDigits(surahMeta.ayahCount, settings.digitsMode)} آية
                      {surahRecitation?.audioUrl ? ' · متوفرة بصوت القارئ' : ''}
                    </p>
                  </div>

                  {surahMeta.hasBasmalahHeader && (
                    <p
                      className="font-quran text-center text-[var(--primary)]"
                      style={{ fontSize: `calc(1.38rem * ${settings.fontSizeScale})` }}
                    >
                      {BASMALAH_TEXT}
                    </p>
                  )}
                </div>
              )}

              {/* Quran Text Block with Direct DOM Live Sync */}
              <article
                ref={containerRef}
                className="font-quran text-justify select-text"
                style={{
                  fontSize: `calc(1.42rem * ${settings.fontSizeScale})`,
                  lineHeight: lineHeightValue,
                }}
              >
                {(mode === 'pages' ? currentPageVerses : verses).map((v) => {
                  const isMarked = bookmarkedAyahSet.has(v.id);
                  return (
                    <span
                      key={v.id}
                      data-ayah-el={v.id}
                      onClick={() => setSelectedVerse(v)}
                      className="inline px-1 cursor-pointer transition-colors duration-150 hover:bg-[var(--primary-tint)]/60 rounded-md"
                    >
                      {renderVerseContent(v)}
                      <span
                        className={`font-amiri text-[0.78em] mx-0.5 select-none ${
                          isMarked
                            ? 'text-[var(--gold)] font-semibold'
                            : 'text-[var(--primary)] opacity-90'
                        }`}
                      >
                        ﴿{toArabicDigits(v.id, settings.digitsMode)}﴾
                      </span>{' '}
                    </span>
                  );
                })}
              </article>

              {/* Bottom Ornamental Page Footer */}
              <div className="pt-3 border-t border-[var(--line)] flex items-center justify-center">
                <span className="text-xs font-amiri font-semibold opacity-75 tabular-nums">
                  {mode === 'pages'
                    ? `— ${toArabicDigits(activePage, settings.digitsMode)} —`
                    : `— نهاية سورة ${surahMeta.name} —`}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Next / Previous Surah Footer */}
        <div className="flex items-center justify-between gap-3 pt-1 pb-6">
          <Button
            variant="secondary"
            size="sm"
            disabled={surahNumber <= 1}
            onClick={() => navigate(`/read/${Math.max(1, surahNumber - 1)}`)}
          >
            السورة السابقة
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={surahNumber >= 114}
            onClick={() => navigate(`/read/${Math.min(114, surahNumber + 1)}`)}
          >
            السورة التالية
          </Button>
        </div>
      </div>

      {/* Floating Return to Active Ayah Button */}
      {userScrolledAway && isCurrentPlayingSurah && isPlaying && (
        <div className="fixed bottom-[calc(var(--bottom-chrome)+var(--miniplayer-height)+var(--safe-bottom)+1rem)] lg:bottom-[calc(var(--miniplayer-height)+1.5rem)] inset-x-0 lg:ps-[var(--rail-width)] flex justify-center pointer-events-none z-20">
          <div className="pointer-events-auto">
            <Button
              variant="primary"
              size="sm"
              className="shadow-[var(--shadow-lg)]"
              onClick={() => syncEngine.scrollToCurrentAyah()}
            >
              العودة للآية الجارية
            </Button>
          </div>
        </div>
      )}

      {/* Enhanced Aa Display Preferences Sheet */}
      <Sheet
        open={displaySheetOpen}
        onClose={() => setDisplaySheetOpen(false)}
        title="إعدادات قراءة المصحف"
      >
        <div className="space-y-5">
          {/* Live Highlight Preview */}
          <div className={`rounded-lg border p-4 text-center ${paperClass}`}>
            <p
              className="font-quran"
              style={{
                fontSize: `calc(1.3rem * ${settings.fontSizeScale})`,
                lineHeight: lineHeightValue,
              }}
            >
              <span data-ayah-el="preview" data-active="true" className="px-1">
                بِسۡمِ{' '}
                <span data-word-el="preview-1" data-active="true">
                  ٱللَّهِ
                </span>{' '}
                ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ
              </span>
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--ink-2)]">
              <span>حجم الخط القرآني</span>
              <span className="tabular-nums font-semibold text-[var(--primary)]">
                {toArabicDigits(Math.round(settings.fontSizeScale * 100), settings.digitsMode)}%
              </span>
            </div>
            <Slider
              min={0.85}
              max={1.8}
              step={0.05}
              value={settings.fontSizeScale}
              ariaLabel="حجم الخط القرآني"
              onChange={(val) => updateSettings({ fontSizeScale: val })}
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs text-[var(--ink-2)]">لون ورق المصحف</span>
            <Segmented
              value={paperTone}
              onChange={handlePaperToneChange}
              ariaLabel="لون ورق المصحف"
              className="w-full"
              options={[
                { value: 'default', label: 'السمة' },
                { value: 'parchment', label: 'ورق عاجي' },
                { value: 'sepia', label: 'دافئ' },
                { value: 'night', label: 'ليلي' },
              ]}
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs text-[var(--ink-2)]">تباعد الأسطر</span>
            <Segmented
              value={lineSpacing}
              onChange={handleLineSpacingChange}
              ariaLabel="تباعد الأسطر"
              className="w-full"
              options={[
                { value: 'normal', label: 'مضغوط' },
                { value: 'relaxed', label: 'متوازن' },
                { value: 'airy', label: 'واسع' },
              ]}
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs text-[var(--ink-2)]">شكل الأرقام</span>
            <Segmented
              value={settings.digitsMode}
              onChange={(val) => updateSettings({ digitsMode: val })}
              ariaLabel="شكل الأرقام"
              className="w-full"
              options={[
                { value: 'arabic', label: 'أرقام عربية (١٢٣)' },
                { value: 'latin', label: 'أرقام لاتينية (123)' },
              ]}
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-[var(--line)]">
            <div className="flex items-center justify-between text-xs text-[var(--ink-2)]">
              <span>معايرة توقيت تمييز الآية</span>
              <span className="tabular-nums font-semibold text-[var(--primary)]">
                {settings.syncOffsetMs > 0 ? '+' : ''}
                {toArabicDigits((settings.syncOffsetMs / 1000).toFixed(1), settings.digitsMode)} ث
              </span>
            </div>
            <Slider
              min={-4000}
              max={4000}
              step={250}
              value={settings.syncOffsetMs}
              ariaLabel="معايرة توقيت تمييز الآية"
              onChange={(val) => updateSettings({ syncOffsetMs: val })}
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--line)]">
            <div className="min-w-0">
              <div className="text-sm font-medium text-[var(--ink)]">
                تمييز الكلمات مع القارئ
              </div>
              <div className="text-xs text-[var(--ink-2)]">
                إضاءة كل كلمة أثناء التلاوة داخل الآية النشطة
              </div>
            </div>
            <Switch
              checked={wordTrackingEnabled}
              onChange={handleWordTrackingChange}
              ariaLabel="تمييز الكلمات مع القارئ"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--line)]">
            <div className="min-w-0">
              <div className="text-sm font-medium text-[var(--ink)]">
                التمرير التلقائي للآية الجارية
              </div>
              <div className="text-xs text-[var(--ink-2)]">
                ينتقل العرض تلقائيًا مع تقدم التلاوة الصوتية
              </div>
            </div>
            <Switch
              checked={settings.autoScrollToAyah}
              onChange={(checked) => updateSettings({ autoScrollToAyah: checked })}
              ariaLabel="التمرير التلقائي للآية الجارية"
            />
          </div>
        </div>
      </Sheet>

      {/* Tap-Ayah Action Sheet */}
      <Sheet
        open={Boolean(selectedVerse)}
        onClose={() => setSelectedVerse(null)}
        title={
          selectedVerse
            ? `سورة ${surahMeta.name} · الآية ${toArabicDigits(selectedVerse.id, settings.digitsMode)}`
            : ''
        }
      >
        {selectedVerse && (
          <div className="space-y-4">
            <Surface variant="inset" padding="md">
              <p className="font-quran text-lg leading-[2.2] text-[var(--ink)] text-center">
                ﴿ {selectedVerse.text} ﴾
              </p>
              <p className="text-xs text-[var(--ink-2)] text-center mt-2">
                صفحة {toArabicDigits(selectedVerse.page, settings.digitsMode)} · الجزء{' '}
                {toArabicDigits(selectedVerse.juz, settings.digitsMode)}
              </p>
            </Surface>

            <div className="grid grid-cols-1 gap-2">
              {surahRecitation?.audioUrl && (
                <Button
                  variant="primary"
                  fullWidth
                  icon={<Play className="w-4 h-4" />}
                  onClick={() => handlePlayFromVerse(selectedVerse)}
                >
                  تشغيل التلاوة من هذه الآية
                </Button>
              )}

              <Button
                variant="secondary"
                fullWidth
                icon={<Bookmark className="w-4 h-4" />}
                onClick={() => handleToggleBookmarkVerse(selectedVerse)}
              >
                {bookmarkedAyahSet.has(selectedVerse.id)
                  ? 'إزالة العلامة المرجعية'
                  : 'حفظ علامة مرجعية'}
              </Button>

              <Button
                variant="secondary"
                fullWidth
                icon={<Copy className="w-4 h-4" />}
                onClick={() => handleCopyVerse(selectedVerse)}
              >
                نسخ الآية الكريمة
              </Button>

              <Button
                variant="secondary"
                fullWidth
                icon={<Share2 className="w-4 h-4" />}
                onClick={() => {
                  const target = selectedVerse;
                  setSelectedVerse(null);
                  setShareVerse({
                    surahNumber,
                    surahName: surahMeta.name,
                    ayahNumber: target.id,
                    text: target.text,
                  });
                }}
              >
                مشاركة بطاقة الآية
              </Button>
            </div>
          </div>
        )}
      </Sheet>

      {shareVerse && (
        <ShareCardModal
          verse={shareVerse}
          reciterName={reciterProfile.name}
          rewaya={surahRecitation?.rewaya}
          onClose={() => setShareVerse(null)}
        />
      )}
    </div>
  );
};
