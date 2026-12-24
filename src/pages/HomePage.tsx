import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  BookOpen,
  ChevronLeft,
  Clock,
  Compass,
  Film,
  HardDrive,
  Headphones,
  HeartHandshake,
  Navigation,
  Pause,
  Play,
  Sparkles,
} from 'lucide-react';
import type { Recitation } from '../types';
import { getSurahMeta, SURAHS_META } from '../data/quranData';
import { getResolvedPrayerTimesFromPrefs } from '../services/prayerTimes';
import { PRAYER_PREFS_UPDATED_EVENT } from '../services/permissions';
import { formatArabicClock, toArabicDigits } from '../utils/arabicNumbers';
import {
  Button,
  ListGroup,
  ListRow,
  Surface,
} from '../design/ui';
import { ReciterPortrait } from '../components/ReciterPortrait';
import { usePlayerStore, useUserDataStore } from '../stores';

interface HomePageProps {
  onSelectSurah: (surahNumber: number, autoPlay?: boolean, targetRoute?: 'now' | 'read') => void;
  onTogglePlayPause: () => void;
}

function getArabicGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 4 && hour < 12) return 'صباح الطمأنينة';
  if (hour >= 12 && hour < 17) return 'طاب يومك بالقرآن';
  if (hour >= 17 && hour < 21) return 'مساء السكينة';
  return 'ليلة عامرة بالذكر';
}

export const HomePage: React.FC<HomePageProps> = ({
  onSelectSurah,
  onTogglePlayPause,
}) => {
  const navigate = useNavigate();

  const recitations = usePlayerStore((s) => s.recitations);
  const reciterProfile = usePlayerStore((s) => s.reciterProfile);
  const selectedSurahNumber = usePlayerStore((s) => s.selectedSurahNumber);
  const isPlaying = usePlayerStore((s) => s.isPlaying);

  const settings = useUserDataStore((s) => s.settings);
  const history = useUserDataStore((s) => s.history);

  const publishedRecitations = useMemo(
    () => recitations.filter((r) => r.status !== 'draft' && r.audioUrl),
    [recitations]
  );

  const bundledCount = useMemo(
    () => publishedRecitations.filter((r) => r.isBundled).length,
    [publishedRecitations]
  );

  const [prayerRevision, setPrayerRevision] = useState(0);

  useEffect(() => {
    const onUpdate = () => setPrayerRevision((n) => n + 1);
    window.addEventListener(PRAYER_PREFS_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(PRAYER_PREFS_UPDATED_EVENT, onUpdate);
  }, []);

  const { prefs, prayerTimes } = useMemo(
    () => getResolvedPrayerTimesFromPrefs(settings.digitsMode),
    [settings.digitsMode, prayerRevision]
  );

  // Determine Continue / Featured target: last history entry -> bundled/active recitation -> Al-Insan
  const heroTarget = useMemo(() => {
    const latestHistory = history[0];
    if (latestHistory) {
      const rec =
        publishedRecitations.find((r) => r.surahNumber === latestHistory.surahNumber) || null;
      const meta = getSurahMeta(latestHistory.surahNumber);
      const pct =
        latestHistory.durationSec > 0
          ? Math.min(100, Math.round((latestHistory.positionSec / latestHistory.durationSec) * 100))
          : 0;
      return {
        surahNumber: latestHistory.surahNumber,
        surahName: meta.name,
        recitation: rec,
        positionSec: latestHistory.positionSec,
        durationSec: latestHistory.durationSec,
        progressPct: pct,
        isHistory: true,
      };
    }
    const fallbackRec =
      publishedRecitations.find((r) => r.surahNumber === selectedSurahNumber) ||
      publishedRecitations.find((r) => r.isBundled) ||
      publishedRecitations[0] ||
      null;
    const surahNum = fallbackRec?.surahNumber || selectedSurahNumber || 76;
    const meta = getSurahMeta(surahNum);
    return {
      surahNumber: surahNum,
      surahName: meta.name,
      recitation: fallbackRec,
      positionSec: 0,
      durationSec: fallbackRec?.duration || 0,
      progressPct: 0,
      isHistory: false,
    };
  }, [history, publishedRecitations, selectedSurahNumber]);

  const featuredRecitations: Recitation[] = useMemo(() => {
    const sorted = [...publishedRecitations].sort((a, b) => {
      if (Boolean(a.isBundled) !== Boolean(b.isBundled)) return a.isBundled ? -1 : 1;
      return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
    });
    return sorted.slice(0, 5);
  }, [publishedRecitations]);

  const isHeroPlaying = isPlaying && selectedSurahNumber === heroTarget.surahNumber;
  const heroMeta = SURAHS_META[heroTarget.surahNumber - 1];

  const handleHeroPlay = () => {
    if (!heroTarget.recitation) {
      navigate(`/read/${heroTarget.surahNumber}`);
      return;
    }
    if (selectedSurahNumber === heroTarget.surahNumber) {
      onTogglePlayPause();
    } else {
      onSelectSurah(heroTarget.surahNumber, true, 'now');
    }
  };

  return (
    <div className="max-w-5xl w-full min-w-0 mx-auto px-4 sm:px-6 pt-safe-page pb-10 space-y-6">
      {/* Clean Editorial Header */}
      <header className="flex items-center justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[var(--primary)]">{getArabicGreeting()}</p>
          <h1 className="font-amiri text-2xl sm:text-4xl font-bold text-[var(--ink)] leading-tight truncate mt-0.5">
            {reciterProfile.name || 'القارئ فريد حسين'}
          </h1>
        </div>

        <Link
          to="/prayer/qibla"
          aria-label="اتجاه القبلة"
          className="shrink-0 min-h-[44px] min-w-[44px] px-3.5 rounded-md bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] inline-flex items-center justify-center gap-2 text-xs font-semibold text-[var(--ink)] transition-colors duration-150"
        >
          <Navigation className="w-4 h-4 text-[var(--primary)] shrink-0" />
          <span className="hidden sm:inline whitespace-nowrap">القبلة</span>
        </Link>
      </header>

      {/* Architectural Hero Showcase */}
      <Surface variant="elevated" padding="none" className="overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-12 items-stretch">
          {/* Portrait Panel */}
          <div className="relative h-60 sm:h-72 md:h-auto md:min-h-[296px] md:col-span-6 bg-[var(--surface-2)]">
            <ReciterPortrait
              src={reciterProfile.avatarUrl}
              alt={reciterProfile.name || 'القارئ فريد حسين'}
              size="hero"
              fadeToSurface
              fadeTarget="surface"
              focalPoint={reciterProfile.portraitFocalPoint || { x: 50, y: 20 }}
              className="w-full h-full"
            />
          </div>

          {/* Focal Details & Primary CTA */}
          <div className="md:col-span-6 p-5 sm:p-6 flex flex-col justify-between gap-5 min-w-0">
            <div className="space-y-3 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--ink-2)]">
                <span className="font-semibold text-[var(--gold)]">
                  {heroTarget.isHistory
                    ? 'متابعة الاستماع'
                    : heroTarget.recitation?.isBundled
                      ? 'مضمّنة دون اتصال'
                      : 'المصحف المرتّل'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{heroTarget.recitation?.rewaya || 'حفص عن عاصم'}</span>
              </div>

              <div className="space-y-1 min-w-0">
                <h2 className="font-amiri text-3xl sm:text-4xl font-bold text-[var(--ink)] leading-tight [text-wrap:balance]">
                  سورة {heroTarget.surahName}
                </h2>
                <p className="text-xs text-[var(--ink-2)] tabular-nums">
                  {heroMeta?.revelationType || 'مدنية'}
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  {toArabicDigits(heroMeta?.ayahCount || 31, settings.digitsMode)} آية
                  {heroTarget.recitation ? (
                    <>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {formatArabicClock(heroTarget.durationSec, settings.digitsMode)}
                    </>
                  ) : null}
                </p>
              </div>

              {heroTarget.progressPct > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="h-1.5 w-full rounded-full bg-[var(--surface-2)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--primary)] rounded-full"
                      style={{ width: `${heroTarget.progressPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs text-[var(--ink-2)] tabular-nums">
                    <span>{formatArabicClock(heroTarget.positionSec, settings.digitsMode)}</span>
                    <span>{formatArabicClock(heroTarget.durationSec, settings.digitsMode)}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 min-w-0">
              <Button
                variant="primary"
                size="lg"
                fullWidth
                icon={
                  heroTarget.recitation ? (
                    isHeroPlaying ? (
                      <Pause className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4" />
                    )
                  ) : (
                    <BookOpen className="w-4 h-4" />
                  )
                }
                onClick={handleHeroPlay}
              >
                {heroTarget.recitation
                  ? isHeroPlaying
                    ? 'إيقاف التلاوة'
                    : heroTarget.isHistory
                      ? 'متابعة التلاوة'
                      : 'استماع الآن'
                  : 'فتح السورة'}
              </Button>

              <Button
                variant="secondary"
                size="lg"
                fullWidth
                icon={<BookOpen className="w-4 h-4" />}
                onClick={() => navigate(`/read/${heroTarget.surahNumber}`)}
              >
                قراءة المصحف
              </Button>
            </div>
          </div>
        </div>
      </Surface>

      {/* Prayer Rhythm Strip */}
      <Link
        to="/prayer"
        className="block rounded-md bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] shadow-[var(--shadow-sm)] px-4 py-3.5 transition-colors duration-150"
      >
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-md bg-[var(--primary-tint)] text-[var(--primary)] flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--ink)] truncate tabular-nums">
                الصلاة القادمة: {prayerTimes.nextPrayer} · {prayerTimes.nextPrayerTime}
              </p>
              <p className="text-xs text-[var(--ink-2)] truncate tabular-nums">
                {prefs.cityName} · المتبقي {prayerTimes.timeRemaining}
              </p>
            </div>
          </div>
          <ChevronLeft className="w-4 h-4 text-[var(--ink-2)] shrink-0" />
        </div>
      </Link>

      {/* Primary Destinations Grid */}
      <section aria-label="الأقسام الرئيسية" className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Link
          to="/quran"
          className="group min-h-[88px] p-4 rounded-md bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] flex flex-col justify-between gap-2 text-start transition-colors duration-150"
        >
          <span className="w-9 h-9 rounded-sm bg-[var(--primary-tint)] text-[var(--primary)] flex items-center justify-center">
            <BookOpen className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <span className="block text-sm font-semibold text-[var(--ink)] truncate">المصحف</span>
            <span className="block text-xs text-[var(--ink-2)] truncate">١١٤ سورة دون نت</span>
          </div>
        </Link>

        <Link
          to="/reciters"
          className="group min-h-[88px] p-4 rounded-md bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] flex flex-col justify-between gap-2 text-start transition-colors duration-150"
        >
          <span className="w-9 h-9 rounded-sm bg-[var(--primary-tint)] text-[var(--primary)] flex items-center justify-center">
            <Headphones className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <span className="block text-sm font-semibold text-[var(--ink)] truncate">القُرّاء</span>
            <span className="block text-xs text-[var(--ink-2)] truncate">بث مباشر بجميع المصاحف</span>
          </div>
        </Link>

        <Link
          to="/reels"
          className="group min-h-[88px] p-4 rounded-md bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--gold)] flex flex-col justify-between gap-2 text-start transition-colors duration-150"
        >
          <span className="w-9 h-9 rounded-sm bg-[var(--surface-2)] text-[var(--gold)] flex items-center justify-center">
            <Film className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <span className="block text-sm font-semibold text-[var(--ink)] truncate">مِشكاة</span>
            <span className="block text-xs text-[var(--ink-2)] truncate">مقاطع وتأملات</span>
          </div>
        </Link>

        <Link
          to="/azkar"
          className="group min-h-[88px] p-4 rounded-md bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] flex flex-col justify-between gap-2 text-start transition-colors duration-150"
        >
          <span className="w-9 h-9 rounded-sm bg-[var(--primary-tint)] text-[var(--primary)] flex items-center justify-center">
            <Compass className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <span className="block text-sm font-semibold text-[var(--ink)] truncate">الأذكار</span>
            <span className="block text-xs text-[var(--ink-2)] truncate">حصن المسلم كاملًا</span>
          </div>
        </Link>

        <Link
          to="/duas"
          className="group min-h-[88px] p-4 rounded-md bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--gold)] flex flex-col justify-between gap-2 text-start transition-colors duration-150"
        >
          <span className="w-9 h-9 rounded-sm bg-[var(--surface-2)] text-[var(--gold)] flex items-center justify-center">
            <HeartHandshake className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <span className="block text-sm font-semibold text-[var(--ink)] truncate">الأدعية</span>
            <span className="block text-xs text-[var(--ink-2)] truncate">قرآنية ونبوية مأثورة</span>
          </div>
        </Link>

        <Link
          to="/tasbeeh"
          className="group min-h-[88px] p-4 rounded-md bg-[var(--surface)] border border-[var(--line)] hover:border-[var(--primary)] flex flex-col justify-between gap-2 text-start transition-colors duration-150"
        >
          <span className="w-9 h-9 rounded-sm bg-[var(--primary-tint)] text-[var(--primary)] flex items-center justify-center">
            <Sparkles className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <span className="block text-sm font-semibold text-[var(--ink)] truncate">المسبحة</span>
            <span className="block text-xs text-[var(--ink-2)] truncate">أذكار وعدّاد حر</span>
          </div>
        </Link>
      </section>

      {/* Featured & Offline-Bundled Recitations */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-amiri text-xl sm:text-2xl font-bold text-[var(--ink)]">
              التلاوات المتاحة
            </h2>
            {bundledCount > 0 && (
              <p className="text-xs text-[var(--ink-2)] flex items-center gap-1.5 mt-0.5 tabular-nums">
                <HardDrive className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" />
                <span>
                  {toArabicDigits(bundledCount, settings.digitsMode)} تلاوة مضمّنة تعمل دون اتصال وتنتقل مع التطبيق
                </span>
              </p>
            )}
          </div>
          <Link
            to="/quran"
            className="shrink-0 text-xs font-semibold text-[var(--primary)] flex items-center gap-0.5 py-2 whitespace-nowrap"
          >
            <span>كل السور</span>
            <ChevronLeft className="w-4 h-4" />
          </Link>
        </div>

        {featuredRecitations.length > 0 ? (
          <ListGroup>
            {featuredRecitations.map((rec) => {
              const meta = getSurahMeta(rec.surahNumber);
              const active = selectedSurahNumber === rec.surahNumber && isPlaying;
              const subtitleParts = [
                rec.rewaya,
                formatArabicClock(rec.duration || 0, settings.digitsMode),
                rec.isBundled ? 'مضمّنة بدون نت' : null,
              ].filter(Boolean);
              return (
                <ListRow
                  key={rec.id}
                  leading={
                    <span className="w-10 h-10 rounded-sm bg-[var(--primary-tint)] text-[var(--primary)] flex items-center justify-center text-xs font-semibold tabular-nums">
                      {toArabicDigits(rec.surahNumber, settings.digitsMode)}
                    </span>
                  }
                  title={`سورة ${meta.name}`}
                  subtitle={subtitleParts.join(' · ')}
                  trailing={
                    <span className="w-9 h-9 rounded-full bg-[var(--surface-2)] text-[var(--primary)] flex items-center justify-center shrink-0">
                      {active ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    </span>
                  }
                  onClick={() => {
                    if (selectedSurahNumber === rec.surahNumber) {
                      onTogglePlayPause();
                    } else {
                      onSelectSurah(rec.surahNumber, true, 'now');
                    }
                  }}
                />
              );
            })}
          </ListGroup>
        ) : (
          <Surface padding="md" className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Headphones className="w-5 h-5 text-[var(--primary)] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--ink)]">
                  المصحف الشريف متاح كاملًا دون اتصال
                </p>
                <p className="text-xs text-[var(--ink-2)]">
                  تصفّح السور الـ ١١٤، احفظ العلامات، ورتّل وردك اليومي
                </p>
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={() => navigate('/quran')}>
              المصحف
            </Button>
          </Surface>
        )}
      </section>
    </div>
  );
};
