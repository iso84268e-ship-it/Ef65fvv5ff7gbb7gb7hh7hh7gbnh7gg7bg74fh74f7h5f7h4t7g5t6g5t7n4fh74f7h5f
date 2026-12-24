import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  BookOpen,
  Check,
  Copy,
  Heart,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  DUA_CATEGORIES,
  getHisnDuas,
  loadAllDuas,
  loadFavoriteDuaIds,
  saveFavoriteDuaIds,
  type DuaCategoryId,
  type DuaItem,
} from '../data/duasDatabase';
import { tapSoundEngine } from '../services/tapSoundEngine';
import { triggerHaptic } from '../platform';
import { normalizeArabicForSearch, toArabicDigits } from '../utils/arabicNumbers';
import { Chip, EmptyState, ScreenHeader, Surface } from '../design/ui';
import { useUiStore, useUserDataStore } from '../stores';

type FontScale = 'sm' | 'md' | 'lg';

const FONT_SCALE_CLASS: Record<FontScale, string> = {
  sm: 'text-[19px] leading-[2.05]',
  md: 'text-[23px] leading-[2.15]',
  lg: 'text-[27px] leading-[2.25]',
};

const FONT_SCALE_KEY = 'fh_dua_font_scale_v1';

function loadFontScale(): FontScale {
  if (typeof window === 'undefined') return 'md';
  try {
    const val = window.localStorage.getItem(FONT_SCALE_KEY);
    if (val === 'sm' || val === 'md' || val === 'lg') return val;
  } catch {
    // ignore
  }
  return 'md';
}

export const DuasPage: React.FC = () => {
  const navigate = useNavigate();
  const showToast = useUiStore((s) => s.showToast);
  const settings = useUserDataStore((s) => s.settings);

  const [duas, setDuas] = useState<DuaItem[]>(() => getHisnDuas());
  const [loadingQuranic, setLoadingQuranic] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<DuaCategoryId>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [favorites, setFavorites] = useState<string[]>(() => loadFavoriteDuaIds());
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [fontScale, setFontScale] = useState<FontScale>(() => loadFontScale());

  useEffect(() => {
    let mounted = true;
    loadAllDuas()
      .then((all) => {
        if (mounted) {
          setDuas(all);
          setLoadingQuranic(false);
        }
      })
      .catch(() => {
        if (mounted) setLoadingQuranic(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleFontScale = (scale: FontScale) => {
    setFontScale(scale);
    try {
      window.localStorage.setItem(FONT_SCALE_KEY, scale);
    } catch {
      // ignore
    }
  };

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);

  const toggleFavorite = (id: string) => {
    triggerHaptic('light', settings.hapticsEnabled);
    setFavorites((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((x) => x !== id) : [id, ...prev];
      saveFavoriteDuaIds(next);
      showToast(exists ? 'أُزيل من المفضلة' : 'حُفظ في الأدعية المفضلة', 'success');
      return next;
    });
  };

  const handleCountTap = (dua: DuaItem) => {
    const current = counts[dua.id] ?? 0;
    const next = current >= dua.repeatCount ? dua.repeatCount : current + 1;
    if (next === current) return;

    triggerHaptic(next === dua.repeatCount ? 'medium' : 'light', settings.hapticsEnabled);
    if (settings.masbahaSoundEnabled) {
      const vol = settings.masbahaSoundVolume ?? 0.75;
      const profile = settings.masbahaSoundProfile || 'wood_bead';
      if (next === dua.repeatCount && dua.repeatCount > 1) {
        tapSoundEngine.playMilestoneChime(vol);
      } else {
        tapSoundEngine.playTap(profile, vol);
      }
    }

    setCounts((prev) => ({ ...prev, [dua.id]: next }));
  };

  const resetCount = (id: string) => {
    triggerHaptic('light', settings.hapticsEnabled);
    setCounts((prev) => ({ ...prev, [id]: 0 }));
  };

  const handleCopy = async (dua: DuaItem) => {
    const payload = `${dua.title}\n\n${dua.text}\n\n(${dua.source})`;
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedId(dua.id);
      showToast('تم نسخ الدعاء بنجاح', 'success');
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === dua.id ? null : cur));
      }, 1800);
    } catch {
      showToast('تعذّر النسخ التلقائي على هذا الجهاز', 'warning');
    }
  };

  const handleShare = async (dua: DuaItem) => {
    const payload = `${dua.title}\n\n${dua.text}\n\n(${dua.source})\nعبر تطبيق القارئ فريد حسين`;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: dua.title, text: payload });
        return;
      } catch {
        // Fallback to clipboard when cancelled or unsupported
      }
    }
    await handleCopy(dua);
  };

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {
      all: duas.length,
      favorites: favorites.length,
    };
    for (const d of duas) {
      map[d.categoryId] = (map[d.categoryId] || 0) + 1;
    }
    return map;
  }, [duas, favorites.length]);

  const filteredDuas = useMemo(() => {
    const norm = normalizeArabicForSearch(searchQuery);
    return duas.filter((dua) => {
      if (selectedCategory === 'favorites' && !favoriteSet.has(dua.id)) return false;
      if (
        selectedCategory !== 'all' &&
        selectedCategory !== 'favorites' &&
        dua.categoryId !== selectedCategory
      ) {
        return false;
      }
      if (!norm) return true;
      return (
        normalizeArabicForSearch(dua.title).includes(norm) ||
        normalizeArabicForSearch(dua.text).includes(norm) ||
        normalizeArabicForSearch(dua.source).includes(norm) ||
        normalizeArabicForSearch(dua.fadl).includes(norm) ||
        normalizeArabicForSearch(dua.categoryLabel).includes(norm)
      );
    });
  }, [duas, selectedCategory, favoriteSet, searchQuery]);

  const completedCount = useMemo(
    () => duas.filter((d) => (counts[d.id] ?? 0) >= d.repeatCount).length,
    [duas, counts]
  );

  const activeCategoryMeta = DUA_CATEGORIES.find((c) => c.id === selectedCategory);

  return (
    <div className="min-h-dvh flex flex-col">
      <ScreenHeader
        title="الأدعية المأثورة"
        backTo="/"
        action={
          <div className="flex items-center gap-1 bg-[var(--surface-2)] border border-[var(--line)] rounded-md p-0.5">
            {(['sm', 'md', 'lg'] as FontScale[]).map((s, idx) => (
              <button
                key={s}
                type="button"
                onClick={() => handleFontScale(s)}
                aria-label={idx === 0 ? 'خط صغير' : idx === 1 ? 'خط متوسط' : 'خط كبير'}
                aria-pressed={fontScale === s}
                className={`min-w-[30px] h-7 rounded-sm px-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  fontScale === s
                    ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                    : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                }`}
              >
                {idx === 0 ? 'عـ' : idx === 1 ? 'ع' : 'ع+'}
              </button>
            ))}
          </div>
        }
      />

      <div className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-4 space-y-4">
        {/* Compact Summary */}
        <Surface variant="elevated" padding="md" className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h2 className="font-amiri text-xl font-bold text-[var(--ink)]">
              {activeCategoryMeta?.label || 'الأدعية المأثورة'}
            </h2>
            <p className="text-xs text-[var(--ink-2)]">
              {activeCategoryMeta?.description}
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs tabular-nums shrink-0">
            <div className="text-center">
              <div className="font-amiri text-lg font-bold text-[var(--primary)]">
                {toArabicDigits(duas.length, settings.digitsMode)}
              </div>
              <div className="text-[var(--ink-2)]">دعاء موثّق</div>
            </div>
            <div className="h-7 w-px bg-[var(--line)]" aria-hidden="true" />
            <div className="text-center">
              <div className="font-amiri text-lg font-bold text-[var(--gold)]">
                {toArabicDigits(favorites.length, settings.digitsMode)}
              </div>
              <div className="text-[var(--ink-2)]">في المفضلة</div>
            </div>
            {completedCount > 0 && (
              <>
                <div className="h-7 w-px bg-[var(--line)]" aria-hidden="true" />
                <div className="text-center">
                  <div className="font-amiri text-lg font-bold text-[var(--primary)]">
                    {toArabicDigits(completedCount, settings.digitsMode)}
                  </div>
                  <div className="text-[var(--ink-2)]">قرأته اليوم</div>
                </div>
              </>
            )}
          </div>
        </Surface>

        {/* Search Input */}
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--ink-2)] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث في الأدعية بالمعنى أو السورة أو المصدر..."
            aria-label="بحث في الأدعية"
            className="w-full min-h-[46px] ps-10 pe-10 rounded-md bg-[var(--surface)] border border-[var(--line)] focus:border-[var(--primary)] focus:outline-none text-sm text-[var(--ink)] placeholder:text-[var(--ink-2)]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="مسح البحث"
              className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink)] absolute end-2 top-1/2 -translate-y-1/2 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Category Filter Bar */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1" role="tablist" aria-label="أقسام الأدعية">
          {DUA_CATEGORIES.map((cat) => {
            const count = categoryCounts[cat.id] ?? 0;
            const active = selectedCategory === cat.id;
            return (
              <Chip
                key={cat.id}
                active={active}
                onClick={() => {
                  triggerHaptic('light', settings.hapticsEnabled);
                  setSelectedCategory(cat.id);
                }}
              >
                {cat.label}
                {count > 0 ? ` (${toArabicDigits(count, settings.digitsMode)})` : ''}
              </Chip>
            );
          })}
        </div>

        {loadingQuranic && (
          <p className="text-xs text-[var(--ink-2)] text-center py-1">
            جارٍ تحميل الأدعية القرآنية وأدعية الأنبياء من المصحف المحلي...
          </p>
        )}

        {/* Duas List */}
        {filteredDuas.length === 0 ? (
          <EmptyState
            icon={<Sparkles className="w-6 h-6" />}
            title={
              selectedCategory === 'favorites'
                ? 'لا توجد أدعية في المفضلة بعد'
                : 'لم يُعثر على أدعية مطابقة'
            }
            description={
              selectedCategory === 'favorites'
                ? 'اضغط على أيقونة القلب بجانب أي دعاء لحفظه هنا للرجوع إليه سريعًا.'
                : 'جرّب البحث بكلمة أقصر أو اختر قسمًا آخر من القائمة.'
            }
            actionLabel={searchQuery || selectedCategory !== 'all' ? 'عرض جميع الأدعية' : undefined}
            onAction={
              searchQuery || selectedCategory !== 'all'
                ? () => {
                    setSearchQuery('');
                    setSelectedCategory('all');
                  }
                : undefined
            }
          />
        ) : (
          <div className="space-y-3">
            {filteredDuas.map((dua) => {
              const isFav = favoriteSet.has(dua.id);
              const currentCount = counts[dua.id] ?? 0;
              const isDone = currentCount >= dua.repeatCount;
              const isCopied = copiedId === dua.id;

              return (
                <Surface
                  key={dua.id}
                  variant="default"
                  padding="md"
                  className={`space-y-3.5 transition-colors ${
                    isDone ? 'border-[var(--primary)] bg-[var(--primary-tint)]/30' : ''
                  }`}
                >
                  {/* Header Meta */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-semibold text-[var(--primary)]">
                          {dua.categoryLabel}
                        </span>
                        <span aria-hidden="true" className="text-[var(--ink-2)]">·</span>
                        <span
                          className={`font-semibold ${
                            dua.grade === 'قرآن كريم'
                              ? 'text-[var(--gold)]'
                              : 'text-[var(--ink-2)]'
                          }`}
                        >
                          {dua.grade}
                        </span>
                      </div>
                      <h3 className="font-amiri text-lg font-bold text-[var(--ink)] leading-snug">
                        {dua.title}
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleFavorite(dua.id)}
                      aria-label={isFav ? 'إزالة من المفضلة' : 'حفظ في المفضلة'}
                      aria-pressed={isFav}
                      className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 border transition-colors cursor-pointer ${
                        isFav
                          ? 'bg-[var(--danger-tint)] border-[var(--danger)]/40 text-[var(--danger)]'
                          : 'bg-[var(--surface-2)] border-[var(--line)] text-[var(--ink-2)] hover:text-[var(--danger)]'
                      }`}
                    >
                      <Heart className="w-4 h-4" fill={isFav ? 'currentColor' : 'none'} />
                    </button>
                  </div>

                  {/* Vocalized Dua Text */}
                  <p
                    dir="rtl"
                    className={`font-amiri text-[var(--ink)] text-justify ${FONT_SCALE_CLASS[fontScale]}`}
                  >
                    {dua.text}
                  </p>

                  {/* Virtue & Source */}
                  <div className="space-y-1 pt-2 border-t border-[var(--line)]">
                    <p className="text-xs text-[var(--ink-2)] leading-relaxed">
                      <span className="font-semibold text-[var(--ink)]">الفضل: </span>
                      {dua.fadl}
                    </p>
                    <p className="text-[11px] font-medium text-[var(--primary)]">
                      المصدر: {dua.source}
                    </p>
                  </div>

                  {/* Action Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCountTap(dua)}
                        className={`min-h-[38px] px-4 rounded-full text-xs font-semibold inline-flex items-center gap-2 border transition-all active:scale-95 cursor-pointer tabular-nums ${
                          isDone
                            ? 'bg-[var(--primary)] text-[var(--on-primary)] border-transparent'
                            : 'bg-[var(--surface-2)] text-[var(--ink)] border-[var(--line)] hover:border-[var(--primary)]'
                        }`}
                      >
                        {isDone && <Check className="w-3.5 h-3.5" />}
                        <span>
                          {isDone
                            ? `تمّ (${toArabicDigits(dua.repeatCount, settings.digitsMode)})`
                            : `تكرار ${toArabicDigits(currentCount, settings.digitsMode)} / ${toArabicDigits(dua.repeatCount, settings.digitsMode)}`}
                        </span>
                      </button>

                      {currentCount > 0 && (
                        <button
                          type="button"
                          onClick={() => resetCount(dua.id)}
                          aria-label="تصفير العدّاد"
                          className="w-9 h-9 rounded-full bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink-2)] hover:text-[var(--ink)] flex items-center justify-center cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {dua.surahNumber && (
                        <button
                          type="button"
                          onClick={() => navigate(`/read/${dua.surahNumber}`)}
                          aria-label="فتح السورة في المصحف"
                          className="min-h-[36px] px-2.5 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink-2)] hover:text-[var(--primary)] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">المصحف</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCopy(dua)}
                        aria-label="نسخ الدعاء"
                        className="w-9 h-9 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink-2)] hover:text-[var(--primary)] flex items-center justify-center cursor-pointer"
                      >
                        {isCopied ? <Check className="w-4 h-4 text-[var(--primary)]" /> : <Copy className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleShare(dua)}
                        aria-label="مشاركة الدعاء"
                        className="w-9 h-9 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-[var(--ink-2)] hover:text-[var(--primary)] flex items-center justify-center cursor-pointer"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </Surface>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
