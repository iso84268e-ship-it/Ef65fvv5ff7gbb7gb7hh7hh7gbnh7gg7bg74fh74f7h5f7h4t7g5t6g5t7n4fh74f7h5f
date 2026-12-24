import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Headphones,
  Heart,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Search,
  SkipBack,
  SkipForward,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  buildSurahAudioUrl,
  countTotalMoshafs,
  fetchRecitersCatalog,
  loadFavoriteReciterIds,
  loadReciterHistory,
  matchesReciterQuery,
  parseSurahList,
  recordReciterHistory,
  saveFavoriteReciterIds,
  type Mp3QuranMoshaf,
  type Mp3QuranReciter,
  type Mp3QuranRewaya,
  type ReciterHistoryEntry,
} from '../services/recitersApi';
import { SURAHS_META } from '../data/quranData';
import { audioEngine } from '../engines/audioEngine';
import { triggerHaptic } from '../platform';
import { formatArabicClock, normalizeArabicForSearch, toArabicDigits } from '../utils/arabicNumbers';
import { Button, Chip, EmptyState, ScreenHeader, Surface } from '../design/ui';
import { useUiStore, useUserDataStore } from '../stores';

interface ActiveStream {
  reciter: Mp3QuranReciter;
  moshaf: Mp3QuranMoshaf;
  surahNumber: number;
  url: string;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5];

export const RecitersPage: React.FC = () => {
  const showToast = useUiStore((s) => s.showToast);
  const settings = useUserDataStore((s) => s.settings);

  const [reciters, setReciters] = useState<Mp3QuranReciter[]>([]);
  const [riwayat, setRiwayat] = useState<Mp3QuranRewaya[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [surahFilterQuery, setSurahFilterQuery] = useState('');
  const [selectedRewaya, setSelectedRewaya] = useState<string>('all'); // 'all' | 'favorites' | rewaya name
  const [favorites, setFavorites] = useState<number[]>(() => loadFavoriteReciterIds());
  const [history, setHistory] = useState<ReciterHistoryEntry[]>(() => loadReciterHistory());

  const [selectedReciterId, setSelectedReciterId] = useState<number | null>(null);
  const [selectedMoshafId, setSelectedMoshafId] = useState<number | null>(null);

  // Dedicated online streaming audio state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [activeStream, setActiveStream] = useState<ActiveStream | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [autoPlayNext, setAutoPlayNext] = useState(true);
  const [playbackRate, setPlaybackRate] = useState(1);

  const loadCatalog = useCallback(async (force = false) => {
    if (force) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);
    try {
      const catalog = await fetchRecitersCatalog(force);
      setReciters(catalog.reciters);
      setRiwayat(catalog.riwayat);
      setFromCache(catalog.fromCache);
    } catch {
      setLoadError('تعذّر تحميل قائمة القُرّاء الآن. تحقق من اتصال الإنترنت ثم أعد المحاولة.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog(false);
  }, [loadCatalog]);

  // Clean up streaming audio on unmount
  useEffect(() => {
    return () => {
      const el = audioRef.current;
      if (el) {
        el.pause();
        el.removeAttribute('src');
        el.load();
      }
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  const totalMoshafs = useMemo(() => countTotalMoshafs(reciters), [reciters]);

  const selectedReciter = useMemo(
    () => reciters.find((r) => r.id === selectedReciterId) || null,
    [reciters, selectedReciterId]
  );

  const selectedMoshaf = useMemo(() => {
    if (!selectedReciter) return null;
    return (
      selectedReciter.moshaf.find((m) => m.id === selectedMoshafId) ||
      selectedReciter.moshaf[0] ||
      null
    );
  }, [selectedReciter, selectedMoshafId]);

  const availableSurahs = useMemo(() => {
    if (!selectedMoshaf) return [];
    const nums = parseSurahList(selectedMoshaf.surah_list);
    return nums
      .map((num) => SURAHS_META.find((s) => s.number === num))
      .filter((s): s is (typeof SURAHS_META)[number] => Boolean(s));
  }, [selectedMoshaf]);

  const filteredSurahs = useMemo(() => {
    const norm = normalizeArabicForSearch(surahFilterQuery);
    if (!norm) return availableSurahs;
    return availableSurahs.filter(
      (s) =>
        normalizeArabicForSearch(s.name).includes(norm) ||
        String(s.number).includes(norm)
    );
  }, [availableSurahs, surahFilterQuery]);

  // Popular quick riwayah chips + full list
  const rewayaOptions = useMemo(() => {
    const names = new Set<string>();
    for (const r of riwayat) {
      if (r.name) names.add(r.name);
    }
    return Array.from(names);
  }, [riwayat]);

  const filteredReciters = useMemo(() => {
    return reciters.filter((r) => {
      if (selectedRewaya === 'favorites' && !favoriteSet.has(r.id)) return false;
      if (selectedRewaya !== 'all' && selectedRewaya !== 'favorites') {
        const needle = normalizeArabicForSearch(selectedRewaya);
        const matches = r.moshaf.some((m) => {
          const mName = normalizeArabicForSearch(m.name);
          if (mName.includes(needle)) return true;
          const rw = riwayat.find((item) => item.id === m.rewaya_id);
          return rw ? normalizeArabicForSearch(rw.name).includes(needle) : false;
        });
        if (!matches) return false;
      }
      return matchesReciterQuery(r, searchQuery);
    });
  }, [reciters, selectedRewaya, favoriteSet, riwayat, searchQuery]);

  const toggleFavorite = (reciterId: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    triggerHaptic('light', settings.hapticsEnabled);
    setFavorites((prev) => {
      const exists = prev.includes(reciterId);
      const next = exists ? prev.filter((x) => x !== reciterId) : [reciterId, ...prev];
      saveFavoriteReciterIds(next);
      showToast(exists ? 'أُزيل القارئ من المفضلة' : 'أُضيف القارئ إلى المفضلة', 'success');
      return next;
    });
  };

  const openReciter = (reciter: Mp3QuranReciter, preferredMoshafId?: number) => {
    triggerHaptic('light', settings.hapticsEnabled);
    setSelectedReciterId(reciter.id);
    setSelectedMoshafId(preferredMoshafId ?? reciter.moshaf[0]?.id ?? null);
    setSurahFilterQuery('');
  };

  const playSurah = useCallback(
    (reciter: Mp3QuranReciter, moshaf: Mp3QuranMoshaf, surahNumber: number) => {
      const url = buildSurahAudioUrl(moshaf.server, surahNumber);
      if (!url) {
        showToast('رابط التلاوة غير متاح لهذا المصحف.', 'warning');
        return;
      }

      const el = audioRef.current;
      if (!el) return;

      // Toggle pause/resume if same track
      if (activeStream && activeStream.url === url) {
        if (el.paused) {
          audioEngine.pause();
          el.play().catch(() => {
            showToast('تعذّر استئناف التشغيل. اضغط مرة أخرى.', 'warning');
          });
        } else {
          el.pause();
        }
        return;
      }

      // Pause the app's primary player to prevent dual simultaneous playback
      audioEngine.pause();

      setActiveStream({ reciter, moshaf, surahNumber, url });
      setCurrentTime(0);
      setDuration(0);
      setIsBuffering(true);

      el.src = url;
      el.playbackRate = playbackRate;
      el.load();
      el.play().catch(() => {
        setIsBuffering(false);
        showToast('تعذّر تشغيل هذه السورة الآن. تحقق من الاتصال أو جرّب مصحفًا آخر.', 'warning');
      });

      const updatedHistory = recordReciterHistory({
        reciterId: reciter.id,
        reciterName: reciter.name,
        moshafId: moshaf.id,
        moshafName: moshaf.name,
        surahNumber,
        playedAt: Date.now(),
      });
      setHistory(updatedHistory);

      const surahMeta = SURAHS_META.find((s) => s.number === surahNumber);
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        try {
          navigator.mediaSession.metadata = new MediaMetadata({
            title: surahMeta ? `سورة ${surahMeta.name}` : `سورة ${surahNumber}`,
            artist: reciter.name,
            album: moshaf.name,
          });
        } catch {
          // ignore MediaSession errors
        }
      }
    },
    [activeStream, playbackRate, showToast]
  );

  const stepTrack = useCallback(
    (direction: 1 | -1) => {
      if (!activeStream) return;
      const list = parseSurahList(activeStream.moshaf.surah_list);
      const idx = list.indexOf(activeStream.surahNumber);
      if (idx < 0) return;
      const nextIdx = idx + direction;
      if (nextIdx >= 0 && nextIdx < list.length) {
        playSurah(activeStream.reciter, activeStream.moshaf, list[nextIdx]);
      }
    },
    [activeStream, playSurah]
  );

  const toggleStreamPlayPause = () => {
    const el = audioRef.current;
    if (!el || !activeStream) return;
    if (el.paused) {
      audioEngine.pause();
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = audioRef.current;
    const nextSec = Number(e.target.value);
    if (!el || !Number.isFinite(nextSec)) return;
    el.currentTime = nextSec;
    setCurrentTime(nextSec);
  };

  const activeSurahMeta = activeStream
    ? SURAHS_META.find((s) => s.number === activeStream.surahNumber)
    : null;

  return (
    <div className={`min-h-dvh flex flex-col ${activeStream ? 'pb-36' : 'pb-12'}`}>
      <audio
        ref={audioRef}
        preload="none"
        playsInline
        onPlay={() => {
          setIsPlaying(true);
          setIsBuffering(false);
        }}
        onPause={() => setIsPlaying(false)}
        onWaiting={() => setIsBuffering(true)}
        onCanPlay={() => setIsBuffering(false)}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          setDuration(Number.isFinite(d) ? d : 0);
        }}
        onEnded={() => {
          setIsPlaying(false);
          if (autoPlayNext) {
            stepTrack(1);
          }
        }}
        onError={() => {
          setIsPlaying(false);
          setIsBuffering(false);
          showToast('تعذّر بث الملف الصوتي. تحقق من الإنترنت أو جرّب سورة أخرى.', 'warning');
        }}
      />

      <ScreenHeader
        title={selectedReciter ? selectedReciter.name : 'قُرّاء القرآن الكريم'}
        backTo={selectedReciter ? undefined : '/'}
        onBack={selectedReciter ? () => setSelectedReciterId(null) : undefined}
        action={
          <button
            type="button"
            onClick={() => void loadCatalog(true)}
            disabled={refreshing}
            aria-label="تحديث قائمة القُرّاء"
            className="w-9 h-9 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink-2)] hover:text-[var(--primary)] flex items-center justify-center cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
        }
      />

      <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-4 space-y-4">
        {fromCache && (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-md bg-[var(--surface)] border border-[var(--line)] text-xs text-[var(--ink-2)]">
            <WifiOff className="w-4 h-4 text-[var(--gold)] shrink-0" />
            <span>
              يتم عرض القائمة المحفوظة مؤقتًا. يتطلب البث الصوتي المباشر اتصالًا بالإنترنت.
            </span>
          </div>
        )}

        {/* Loading State */}
        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-3 text-[var(--ink-2)]">
            <Loader2 className="w-7 h-7 animate-spin text-[var(--primary)]" />
            <p className="text-sm font-medium">جارٍ تحميل جميع القُرّاء والمصاحف أون لاين...</p>
          </div>
        ) : loadError && reciters.length === 0 ? (
          <EmptyState
            icon={<WifiOff className="w-6 h-6" />}
            title="تعذّر الاتصال بمكتبة القُرّاء"
            description={loadError}
            actionLabel="إعادة المحاولة"
            onAction={() => void loadCatalog(true)}
          />
        ) : selectedReciter && selectedMoshaf ? (
          /* ===================== Reciter Detail View ===================== */
          <div className="space-y-4">
            <Surface variant="elevated" padding="md" className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-12 h-12 rounded-md bg-[var(--primary-tint)] text-[var(--primary)] font-amiri text-2xl font-bold flex items-center justify-center shrink-0">
                    {selectedReciter.letter || selectedReciter.name.charAt(0)}
                  </span>
                  <div className="min-w-0">
                    <h2 className="font-amiri text-2xl font-bold text-[var(--ink)] truncate">
                      {selectedReciter.name}
                    </h2>
                    <p className="text-xs text-[var(--ink-2)] tabular-nums">
                      {toArabicDigits(selectedReciter.moshaf.length, settings.digitsMode)} مصحف متاح
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {toArabicDigits(availableSurahs.length, settings.digitsMode)} سورة في المصحف المختار
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => toggleFavorite(selectedReciter.id)}
                  aria-label={favoriteSet.has(selectedReciter.id) ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
                  aria-pressed={favoriteSet.has(selectedReciter.id)}
                  className={`w-10 h-10 rounded-full flex items-center justify-center border shrink-0 cursor-pointer transition-colors ${
                    favoriteSet.has(selectedReciter.id)
                      ? 'bg-[var(--danger-tint)] border-[var(--danger)]/40 text-[var(--danger)]'
                      : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-2)] hover:text-[var(--danger)]'
                  }`}
                >
                  <Heart
                    className="w-4 h-4"
                    fill={favoriteSet.has(selectedReciter.id) ? 'currentColor' : 'none'}
                  />
                </button>
              </div>

              {/* All Mushafs / Riwayats for this Reciter */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[var(--ink-2)]">
                  اختر المصحف / الرواية:
                </p>
                <div className="flex flex-wrap gap-2">
                  {selectedReciter.moshaf.map((m) => {
                    const active = m.id === selectedMoshaf.id;
                    return (
                      <Chip
                        key={m.id}
                        active={active}
                        onClick={() => {
                          triggerHaptic('light', settings.hapticsEnabled);
                          setSelectedMoshafId(m.id);
                        }}
                      >
                        {m.name} ({toArabicDigits(m.surah_total, settings.digitsMode)})
                      </Chip>
                    );
                  })}
                </div>
              </div>
            </Surface>

            {/* Filter Surahs */}
            <div className="relative">
              <Search className="w-4 h-4 text-[var(--ink-2)] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={surahFilterQuery}
                onChange={(e) => setSurahFilterQuery(e.target.value)}
                placeholder="ابحث عن سورة داخل هذا المصحف..."
                aria-label="بحث عن سورة"
                className="w-full min-h-[44px] ps-10 pe-10 rounded-md bg-[var(--surface)] border border-[var(--line)] focus:border-[var(--primary)] focus:outline-none text-sm text-[var(--ink)] placeholder:text-[var(--ink-2)]"
              />
              {surahFilterQuery && (
                <button
                  type="button"
                  onClick={() => setSurahFilterQuery('')}
                  aria-label="مسح البحث"
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-2)] absolute end-2 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Surahs List */}
            {filteredSurahs.length === 0 ? (
              <EmptyState
                icon={<Headphones className="w-6 h-6" />}
                title="لا توجد سورة مطابقة"
                description="جرّب كتابة اسم السورة أو رقمها."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {filteredSurahs.map((surah) => {
                  const url = buildSurahAudioUrl(selectedMoshaf.server, surah.number);
                  const isCurrent = activeStream?.url === url;
                  const isTrackPlaying = isCurrent && isPlaying;

                  return (
                    <Surface
                      key={surah.number}
                      padding="sm"
                      className={`flex items-center justify-between gap-2.5 transition-colors ${
                        isCurrent ? 'border-[var(--primary)] bg-[var(--primary-tint)]/35' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => playSurah(selectedReciter, selectedMoshaf, surah.number)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-start cursor-pointer"
                      >
                        <span
                          className={`w-10 h-10 rounded-sm flex items-center justify-center text-xs font-bold shrink-0 tabular-nums ${
                            isCurrent
                              ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                              : 'bg-[var(--surface-2)] text-[var(--primary)]'
                          }`}
                        >
                          {isTrackPlaying ? (
                            <Pause className="w-4 h-4" />
                          ) : isCurrent && isBuffering ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            toArabicDigits(surah.number, settings.digitsMode)
                          )}
                        </span>
                        <div className="min-w-0">
                          <span className="block font-amiri text-base font-bold text-[var(--ink)] truncate">
                            سورة {surah.name}
                          </span>
                          <span className="block text-[11px] text-[var(--ink-2)] tabular-nums">
                            {surah.revelationType} · {toArabicDigits(surah.ayahCount, settings.digitsMode)} آية
                          </span>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <a
                          href={url}
                          download={`${selectedReciter.name}-${surah.name}.mp3`}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`تنزيل سورة ${surah.name}`}
                          className="w-9 h-9 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink-2)] hover:text-[var(--primary)] flex items-center justify-center"
                        >
                          <Download className="w-4 h-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => playSurah(selectedReciter, selectedMoshaf, surah.number)}
                          aria-label={isTrackPlaying ? 'إيقاف مؤقت' : `تشغيل سورة ${surah.name}`}
                          className="w-9 h-9 rounded-full bg-[var(--primary-tint)] text-[var(--primary)] flex items-center justify-center cursor-pointer"
                        >
                          {isTrackPlaying ? (
                            <Pause className="w-4 h-4" />
                          ) : (
                            <Play className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    </Surface>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* ===================== Reciters Catalog View ===================== */
          <div className="space-y-4">
            {/* Hero Stats */}
            <Surface variant="elevated" padding="md" className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 min-w-0">
                <h2 className="font-amiri text-xl sm:text-2xl font-bold text-[var(--ink)]">
                  المكتبة الصوتية المباشرة للقرآن الكريم
                </h2>
                <p className="text-xs text-[var(--ink-2)]">
                  بث مباشر عالي الجودة بجميع الروايات والمصاحف المرتلة والمجودة والمعلمة
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs tabular-nums shrink-0">
                <div className="text-center">
                  <div className="font-amiri text-xl font-bold text-[var(--primary)]">
                    {toArabicDigits(reciters.length, settings.digitsMode)}
                  </div>
                  <div className="text-[var(--ink-2)]">قارئ</div>
                </div>
                <div className="h-7 w-px bg-[var(--line)]" aria-hidden="true" />
                <div className="text-center">
                  <div className="font-amiri text-xl font-bold text-[var(--gold)]">
                    {toArabicDigits(totalMoshafs, settings.digitsMode)}
                  </div>
                  <div className="text-[var(--ink-2)]">مصحف</div>
                </div>
                <div className="h-7 w-px bg-[var(--line)]" aria-hidden="true" />
                <div className="text-center">
                  <div className="font-amiri text-xl font-bold text-[var(--primary)]">
                    {toArabicDigits(rewayaOptions.length, settings.digitsMode)}
                  </div>
                  <div className="text-[var(--ink-2)]">رواية</div>
                </div>
              </div>
            </Surface>

            {/* Recent Listening */}
            {history.length > 0 && !searchQuery && selectedRewaya === 'all' && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-[var(--ink-2)]">
                  آخر ما استمعت إليه
                </h3>
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  {history.slice(0, 6).map((item) => {
                    const surahMeta = SURAHS_META.find((s) => s.number === item.surahNumber);
                    const reciterObj = reciters.find((r) => r.id === item.reciterId);
                    const moshafObj = reciterObj?.moshaf.find((m) => m.id === item.moshafId);
                    if (!reciterObj || !moshafObj) return null;
                    return (
                      <button
                        key={`${item.reciterId}-${item.moshafId}-${item.surahNumber}`}
                        type="button"
                        onClick={() => {
                          openReciter(reciterObj, moshafObj.id);
                          playSurah(reciterObj, moshafObj, item.surahNumber);
                        }}
                        className="min-w-[180px] p-2.5 rounded-md bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] text-start shrink-0 cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-7 h-7 rounded-full bg-[var(--primary-tint)] text-[var(--primary)] flex items-center justify-center shrink-0">
                            <Play className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[var(--ink)] truncate">
                              {item.reciterName}
                            </p>
                            <p className="text-[11px] text-[var(--ink-2)] truncate">
                              سورة {surahMeta?.name || item.surahNumber}
                            </p>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Search & Riwayah Filter */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[var(--ink-2)] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث باسم القارئ أو الرواية أو المصحف..."
                  aria-label="بحث في القُرّاء"
                  className="w-full min-h-[46px] ps-10 pe-10 rounded-md bg-[var(--surface)] border border-[var(--line)] focus:border-[var(--primary)] focus:outline-none text-sm text-[var(--ink)] placeholder:text-[var(--ink-2)]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="مسح البحث"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-2)] absolute end-2 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <select
                aria-label="تصفية حسب الرواية"
                value={
                  selectedRewaya === 'all' || selectedRewaya === 'favorites'
                    ? 'all'
                    : selectedRewaya
                }
                onChange={(e) => setSelectedRewaya(e.target.value)}
                className="min-h-[46px] px-3.5 rounded-md bg-[var(--surface)] border border-[var(--line)] focus:border-[var(--primary)] focus:outline-none text-xs font-semibold text-[var(--ink)] sm:w-56"
              >
                <option value="all">جميع الروايات والمصاحف</option>
                {rewayaOptions.map((rw) => (
                  <option key={rw} value={rw}>
                    {rw}
                  </option>
                ))}
              </select>
            </div>

            {/* Quick Filter Chips */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              <Chip active={selectedRewaya === 'all'} onClick={() => setSelectedRewaya('all')}>
                الكل ({toArabicDigits(reciters.length, settings.digitsMode)})
              </Chip>
              <Chip
                active={selectedRewaya === 'favorites'}
                onClick={() => setSelectedRewaya('favorites')}
                icon={<Heart className="w-3.5 h-3.5" />}
              >
                المفضلة ({toArabicDigits(favorites.length, settings.digitsMode)})
              </Chip>
              {['حفص عن عاصم', 'ورش عن نافع', 'قالون عن نافع', 'مجود', 'معلم'].map((label) => (
                <Chip
                  key={label}
                  active={selectedRewaya === label}
                  onClick={() => setSelectedRewaya(selectedRewaya === label ? 'all' : label)}
                >
                  {label}
                </Chip>
              ))}
            </div>

            {/* Reciters Grid */}
            {filteredReciters.length === 0 ? (
              <EmptyState
                icon={<Volume2 className="w-6 h-6" />}
                title={
                  selectedRewaya === 'favorites'
                    ? 'لا يوجد قُرّاء في المفضلة بعد'
                    : 'لم يُعثر على قارئ مطابق'
                }
                description={
                  selectedRewaya === 'favorites'
                    ? 'اضغط على أيقونة القلب بجانب أي قارئ للوصول السريع إلى تلاواته.'
                    : 'جرّب البحث باسم آخر أو عرض جميع الروايات.'
                }
                actionLabel="عرض جميع القُرّاء"
                onAction={() => {
                  setSearchQuery('');
                  setSelectedRewaya('all');
                }}
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredReciters.map((reciter) => {
                  const isFav = favoriteSet.has(reciter.id);
                  const maxSurahs = Math.max(...reciter.moshaf.map((m) => m.surah_total || 0), 0);
                  return (
                    <Surface
                      key={reciter.id}
                      padding="sm"
                      className="flex items-center justify-between gap-2.5 hover:border-[var(--primary)] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => openReciter(reciter)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-start cursor-pointer"
                      >
                        <span className="w-11 h-11 rounded-md bg-[var(--primary-tint)] text-[var(--primary)] font-amiri text-xl font-bold flex items-center justify-center shrink-0">
                          {reciter.letter || reciter.name.charAt(0)}
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-[var(--ink)] truncate">
                            {reciter.name}
                          </h3>
                          <p className="text-[11px] text-[var(--ink-2)] truncate mt-0.5 tabular-nums">
                            {reciter.moshaf.length > 1
                              ? `${toArabicDigits(reciter.moshaf.length, settings.digitsMode)} مصاحف`
                              : reciter.moshaf[0]?.name}
                            {maxSurahs > 0
                              ? ` · ${toArabicDigits(maxSurahs, settings.digitsMode)} سورة`
                              : ''}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={(e) => toggleFavorite(reciter.id, e)}
                        aria-label={isFav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
                        aria-pressed={isFav}
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          isFav
                            ? 'text-[var(--danger)]'
                            : 'text-[var(--ink-2)] hover:text-[var(--danger)]'
                        }`}
                      >
                        <Heart className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                      </button>
                    </Surface>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Dedicated Docked Online Stream Player */}
      {activeStream && (
        <div
          className="fixed bottom-[calc(env(safe-area-inset-bottom)+5.2rem)] lg:bottom-4 start-3 end-3 lg:start-[calc(var(--rail-width)+1rem)] z-40"
          role="region"
          aria-label="مشغل القُرّاء المباشر"
        >
          <div className="max-w-3xl mx-auto rounded-xl bg-[var(--surface)]/95 backdrop-blur-xl border border-[var(--line-strong)] shadow-[var(--shadow-lg)] px-4 py-3 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-amiri text-base font-bold text-[var(--ink)] truncate">
                  سورة {activeSurahMeta?.name || activeStream.surahNumber}
                </p>
                <p className="text-[11px] text-[var(--ink-2)] truncate">
                  {activeStream.reciter.name} · {activeStream.moshaf.name}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => stepTrack(-1)}
                  aria-label="السورة السابقة"
                  className="w-9 h-9 rounded-full bg-[var(--surface-2)] text-[var(--ink)] flex items-center justify-center cursor-pointer"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={toggleStreamPlayPause}
                  aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                  className="!rounded-full !w-10 !h-10 !p-0"
                >
                  {isBuffering ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                </Button>
                <button
                  type="button"
                  onClick={() => stepTrack(1)}
                  aria-label="السورة التالية"
                  className="w-9 h-9 rounded-full bg-[var(--surface-2)] text-[var(--ink)] flex items-center justify-center cursor-pointer"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setAutoPlayNext((v) => !v)}
                  aria-label="تشغيل السورة التالية تلقائيًا"
                  aria-pressed={autoPlayNext}
                  className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer border ${
                    autoPlayNext
                      ? 'bg-[var(--primary-tint)] border-[var(--primary)]/40 text-[var(--primary)]'
                      : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-2)]'
                  }`}
                >
                  <Repeat className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const idx = SPEED_OPTIONS.indexOf(playbackRate);
                    setPlaybackRate(SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length]);
                  }}
                  aria-label="سرعة التشغيل"
                  className="min-w-[42px] h-8 px-1.5 rounded-full bg-[var(--surface-2)] border border-[var(--line)] text-[11px] font-bold text-[var(--ink)] cursor-pointer tabular-nums"
                >
                  {playbackRate}×
                </button>
                <button
                  type="button"
                  onClick={() => {
                    audioRef.current?.pause();
                    setActiveStream(null);
                  }}
                  aria-label="إغلاق المشغل"
                  className="w-8 h-8 rounded-full text-[var(--ink-2)] hover:text-[var(--ink)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] text-[var(--ink-2)] tabular-nums">
              <span className="min-w-[38px] text-center">
                {formatArabicClock(currentTime, settings.digitsMode)}
              </span>
              <input
                type="range"
                min={0}
                max={duration > 0 ? duration : 1}
                step={1}
                value={Math.min(currentTime, duration > 0 ? duration : 1)}
                onChange={handleSeek}
                aria-label="موضع التشغيل"
                className="flex-1 accent-[var(--primary)] cursor-pointer"
              />
              <span className="min-w-[38px] text-center">
                {formatArabicClock(duration, settings.digitsMode)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
