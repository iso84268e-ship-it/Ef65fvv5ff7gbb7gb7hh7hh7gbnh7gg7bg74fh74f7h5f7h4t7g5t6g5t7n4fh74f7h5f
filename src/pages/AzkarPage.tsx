import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Edit3,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  AUTHENTIC_AZKAR_LIST,
  AZKAR_CATEGORIES_LIST,
  type AuthenticDhikr,
} from '../data/azkarDatabase';
import {
  getAzkarFavorites,
  getDailyProgress,
  normalizeArabicText,
  saveDailyProgress,
  toggleAzkarFavorite,
  type DailyProgressState,
} from '../data/azkarService';
import {
  deleteCustomDhikr,
  saveCustomDhikr,
  subscribeToCustomAzkar,
} from '../services/communityContent';
import { tapSoundEngine } from '../services/tapSoundEngine';
import type { CustomDhikrItem } from '../types';
import { toArabicDigits } from '../utils/arabicNumbers';
import { triggerHaptic } from '../platform';
import { TapSoundSheet } from '../components/TapSoundSheet';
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
  Surface,
} from '../design/ui';
import { useUiStore, useUserDataStore } from '../stores';

interface MergedDhikr extends AuthenticDhikr {
  isCustom?: boolean;
}

function toMergedDhikr(item: CustomDhikrItem): MergedDhikr {
  const catMeta = AZKAR_CATEGORIES_LIST.find((c) => c.id === item.categoryId);
  const safeGrade: AuthenticDhikr['grade'] =
    item.grade === 'صحيح' || item.grade === 'قرآن كريم' ? item.grade : 'حسن';
  return {
    id: item.id,
    categoryId: item.categoryId,
    categoryName: catMeta?.name || 'أذكار مضافة',
    title: item.title,
    text: item.text,
    count: Math.max(1, item.count || 1),
    fadl: item.fadl || '',
    source: item.source || 'إضافة من إدارة التطبيق',
    grade: safeGrade,
    isCustom: true,
  };
}

export const AzkarPage: React.FC = () => {
  const { categoryId } = useParams();
  const navigate = useNavigate();

  const user = useUserDataStore((s) => s.user);
  const settings = useUserDataStore((s) => s.settings);
  const updateSettings = useUserDataStore((s) => s.updateSettings);
  const showToast = useUiStore((s) => s.showToast);

  const canManage = user?.role === 'owner' || user?.role === 'reader';

  const [tab, setTab] = useState<'categories' | 'favorites'>('categories');
  const [searchQuery, setSearchQuery] = useState('');
  const [progress, setProgress] = useState<DailyProgressState>(() => getDailyProgress());
  const [favorites, setFavorites] = useState<string[]>(() => getAzkarFavorites());
  const [cardIdx, setCardIdx] = useState(0);
  const [cloudAzkar, setCloudAzkar] = useState<CustomDhikrItem[]>([]);
  const [soundSheetOpen, setSoundSheetOpen] = useState(false);

  // Owner / Reader quick add/edit sheet
  const [manageOpen, setManageOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formCategoryId, setFormCategoryId] = useState(categoryId || 'morning');
  const [formTitle, setFormTitle] = useState('');
  const [formText, setFormText] = useState('');
  const [formFadl, setFormFadl] = useState('');
  const [formSource, setFormSource] = useState('');
  const [formCount, setFormCount] = useState('3');
  const [savingDhikr, setSavingDhikr] = useState(false);

  useEffect(() => {
    return subscribeToCustomAzkar(setCloudAzkar);
  }, []);

  const allAzkar: MergedDhikr[] = useMemo(() => {
    const enabledCustom = cloudAzkar
      .filter((item) => item.enabled !== false)
      .map(toMergedDhikr);
    return [...AUTHENTIC_AZKAR_LIST, ...enabledCustom];
  }, [cloudAzkar]);

  const soundProfile = settings.masbahaSoundProfile || 'wood_bead';
  const soundVolume = settings.masbahaSoundVolume ?? 0.75;

  const openManageForm = (item?: CustomDhikrItem, defaultCat?: string) => {
    if (item) {
      setEditingId(item.id);
      setFormCategoryId(item.categoryId);
      setFormTitle(item.title);
      setFormText(item.text);
      setFormFadl(item.fadl || '');
      setFormSource(item.source || '');
      setFormCount(String(item.count || 1));
    } else {
      setEditingId(null);
      setFormCategoryId(defaultCat || (categoryId && categoryId !== 'favorites' ? categoryId : 'morning'));
      setFormTitle('');
      setFormText('');
      setFormFadl('');
      setFormSource('');
      setFormCount('3');
    }
    setManageOpen(true);
  };

  const handleSaveCustomDhikr = async () => {
    if (!user) return;
    if (!formTitle.trim() || !formText.trim()) {
      showToast('يرجى كتابة عنوان ونص الذكر.', 'warning');
      return;
    }
    setSavingDhikr(true);
    try {
      await saveCustomDhikr(
        {
          id: editingId || undefined,
          categoryId: formCategoryId,
          title: formTitle,
          text: formText,
          fadl: formFadl,
          source: formSource,
          count: Math.max(1, Math.min(1000, Math.round(Number(formCount) || 1))),
          grade: 'حسن',
          enabled: true,
        },
        user.uid
      );
      showToast(editingId ? 'تم تحديث الذكر.' : 'تمت إضافة الذكر للباب بنجاح.', 'success');
      setManageOpen(false);
    } catch {
      showToast('تعذر حفظ الذكر؛ تأكد من نشر قواعد Firestore.', 'danger');
    } finally {
      setSavingDhikr(false);
    }
  };

  const handleDeleteCustomDhikr = async (id: string, title: string) => {
    if (!user) return;
    try {
      await deleteCustomDhikr(id, title, user.uid);
      showToast('تم حذف الذكر.', 'info');
    } catch {
      showToast('تعذر حذف الذكر.', 'danger');
    }
  };

  // Category Index Stats
  const categoryStats = useMemo(() => {
    return AZKAR_CATEGORIES_LIST.map((cat) => {
      const items = allAzkar.filter((a) => a.categoryId === cat.id);
      const done = items.filter((a) => (progress.counts[a.id] || 0) >= a.count).length;
      const customCount = items.filter((a) => a.isCustom).length;
      return { cat, total: items.length, done, customCount };
    });
  }, [allAzkar, progress]);

  const filteredCategories = useMemo(() => {
    const q = normalizeArabicText(searchQuery);
    if (!q) return categoryStats;
    return categoryStats.filter(
      (c) =>
        normalizeArabicText(c.cat.name).includes(q) ||
        normalizeArabicText(c.cat.description).includes(q)
    );
  }, [categoryStats, searchQuery]);

  const favoriteItems = useMemo(() => {
    const q = normalizeArabicText(searchQuery);
    return allAzkar.filter((item) => {
      if (!favorites.includes(item.id)) return false;
      if (!q) return true;
      return (
        normalizeArabicText(item.title).includes(q) ||
        normalizeArabicText(item.text).includes(q)
      );
    });
  }, [allAzkar, favorites, searchQuery]);

  // Session items when :categoryId is selected
  const sessionItems: MergedDhikr[] = useMemo(() => {
    if (!categoryId) return [];
    if (categoryId === 'favorites') {
      return allAzkar.filter((item) => favorites.includes(item.id));
    }
    return allAzkar.filter((item) => item.categoryId === categoryId);
  }, [allAzkar, categoryId, favorites]);

  const activeCategoryMeta = useMemo(
    () => AZKAR_CATEGORIES_LIST.find((c) => c.id === categoryId) || null,
    [categoryId]
  );

  // Reusable sheets rendered in both index and session views
  const sharedSheets = (
    <>
      <TapSoundSheet
        open={soundSheetOpen}
        onClose={() => setSoundSheetOpen(false)}
        settings={settings}
        onUpdateSettings={updateSettings}
      />

      {canManage && (
        <Sheet
          open={manageOpen}
          onClose={() => setManageOpen(false)}
          title={editingId ? 'تعديل ذكر مضاف' : 'إضافة ذكر جديد للأذكار'}
          footer={
            <Button
              variant="primary"
              fullWidth
              loading={savingDhikr}
              onClick={handleSaveCustomDhikr}
            >
              {editingId ? 'حفظ التعديل' : 'نشر الذكر في الباب'}
            </Button>
          }
        >
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                الباب
              </label>
              <Select
                label="الباب"
                ariaLabel="اختيار باب الأذكار"
                searchable
                searchPlaceholder="ابحث في أبواب الأذكار..."
                value={formCategoryId}
                onChange={(v) => setFormCategoryId(v)}
                options={AZKAR_CATEGORIES_LIST.map((cat) => ({ value: cat.id, label: cat.name }))}
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                  العنوان *
                </label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="مثال: دعاء السكينة"
                  className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                  التكرار
                </label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={formCount}
                  onChange={(e) => setFormCount(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                نص الذكر أو الدعاء *
              </label>
              <textarea
                rows={4}
                value={formText}
                onChange={(e) => setFormText(e.target.value)}
                placeholder="اكتب نص الذكر مشكولًا أو واضحًا..."
                className="w-full p-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm leading-relaxed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                الفضل (اختياري)
              </label>
              <input
                type="text"
                value={formFadl}
                onChange={(e) => setFormFadl(e.target.value)}
                placeholder="فضل قراءة هذا الذكر..."
                className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                المصدر أو التخريج (اختياري)
              </label>
              <input
                type="text"
                value={formSource}
                onChange={(e) => setFormSource(e.target.value)}
                placeholder="مثال: رواه مسلم، أو دعاء مأثور"
                className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs"
              />
            </div>
          </div>
        </Sheet>
      )}
    </>
  );

  // Render Fullscreen Session View when inside /azkar/:categoryId
  if (categoryId) {
    const safeIdx = Math.min(cardIdx, Math.max(0, sessionItems.length - 1));
    const current = sessionItems[safeIdx];

    if (!current) {
      return (
        <div className="min-h-dvh flex flex-col">
          <ScreenHeader title="الأذكار" backTo="/azkar" />
          <div className="p-6">
            <EmptyState
              title="لا توجد أذكار في هذا القسم"
              actionLabel="العودة للأقسام"
              onAction={() => navigate('/azkar')}
            />
          </div>
          {sharedSheets}
        </div>
      );
    }

    const doneCount = progress.counts[current.id] || 0;
    const isCompleted = doneCount >= current.count;
    const isFav = favorites.includes(current.id);
    const pct = Math.min(100, Math.round((doneCount / Math.max(1, current.count)) * 100));
    const rawCustom = current.isCustom
      ? cloudAzkar.find((item) => item.id === current.id)
      : undefined;

    const handleCountTap = () => {
      if (isCompleted) return;
      const nextCount = doneCount + 1;
      const hitTarget = nextCount >= current.count;
      const nextCounts = { ...progress.counts, [current.id]: nextCount };
      const completedSet = new Set(progress.completedIds);
      if (hitTarget) completedSet.add(current.id);
      const nextState: DailyProgressState = {
        ...progress,
        counts: nextCounts,
        completedIds: Array.from(completedSet),
      };
      setProgress(nextState);
      saveDailyProgress(nextState);

      if (settings.masbahaSoundEnabled) {
        if (hitTarget) {
          tapSoundEngine.playMilestoneChime(soundVolume);
        } else {
          tapSoundEngine.playTap(soundProfile, soundVolume);
        }
      }
      triggerHaptic(hitTarget ? 'heavy' : 'light', settings.hapticsEnabled);

      if (hitTarget && safeIdx < sessionItems.length - 1) {
        window.setTimeout(() => {
          setCardIdx((i) => Math.min(sessionItems.length - 1, i + 1));
        }, 320);
      }
    };

    const handleResetOne = () => {
      const nextCounts = { ...progress.counts, [current.id]: 0 };
      const nextState: DailyProgressState = {
        ...progress,
        counts: nextCounts,
        completedIds: progress.completedIds.filter((id) => id !== current.id),
      };
      setProgress(nextState);
      saveDailyProgress(nextState);
    };

    return (
      <div className="min-h-dvh flex flex-col">
        <ScreenHeader
          title={activeCategoryMeta?.name || 'الأذكار المفضلة'}
          backTo="/azkar"
          action={
            <>
              {canManage && categoryId !== 'favorites' && (
                <IconButton
                  label="إضافة ذكر لهذا الباب"
                  variant="ghost"
                  onClick={() => openManageForm(undefined, categoryId)}
                >
                  <Plus className="w-5 h-5 text-[var(--primary)]" />
                </IconButton>
              )}
              <IconButton
                label="إعدادات صوت النقر"
                variant="ghost"
                onClick={() => setSoundSheetOpen(true)}
              >
                {settings.masbahaSoundEnabled ? (
                  <Volume2 className="w-5 h-5 text-[var(--primary)]" />
                ) : (
                  <VolumeX className="w-5 h-5 text-[var(--ink-2)]" />
                )}
              </IconButton>
            </>
          }
        />

        <div className="flex-1 max-w-2xl w-full mx-auto px-4 py-4 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between text-xs text-[var(--ink-2)]">
            <span>
              الذكر {toArabicDigits(safeIdx + 1, settings.digitsMode)} من{' '}
              {toArabicDigits(sessionItems.length, settings.digitsMode)}
            </span>
            <span className="font-semibold text-[var(--primary)]">
              {current.isCustom ? 'إضافة خاصة' : current.grade}
            </span>
          </div>

          <Surface
            variant="elevated"
            padding="lg"
            className="flex-1 flex flex-col justify-between gap-5 cursor-pointer select-none"
            onClick={handleCountTap}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-amiri text-lg font-bold text-[var(--primary)]">
                {current.title}
              </h2>
              <div
                className="flex items-center gap-1"
                onClick={(e) => e.stopPropagation()}
              >
                {canManage && rawCustom && (
                  <>
                    <IconButton
                      label="تعديل الذكر"
                      variant="ghost"
                      onClick={() => openManageForm(rawCustom)}
                    >
                      <Edit3 className="w-4 h-4 text-[var(--ink-2)]" />
                    </IconButton>
                    <IconButton
                      label="حذف الذكر"
                      variant="ghost"
                      onClick={() => handleDeleteCustomDhikr(rawCustom.id, rawCustom.title)}
                    >
                      <Trash2 className="w-4 h-4 text-[var(--danger)]" />
                    </IconButton>
                  </>
                )}
                <IconButton
                  label="حفظ في المفضلة"
                  variant="ghost"
                  onClick={() => setFavorites(toggleAzkarFavorite(current.id))}
                >
                  <Bookmark
                    className={`w-4 h-4 ${isFav ? 'text-[var(--gold)]' : 'text-[var(--ink-2)]'}`}
                  />
                </IconButton>
                <IconButton
                  label="نسخ الذكر"
                  variant="ghost"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(current.text);
                      showToast('تم نسخ الذكر', 'success');
                    } catch {
                      // ignore
                    }
                  }}
                >
                  <Copy className="w-4 h-4 text-[var(--ink-2)]" />
                </IconButton>
                <IconButton label="تصفير العداد" variant="ghost" onClick={handleResetOne}>
                  <RotateCcw className="w-4 h-4 text-[var(--ink-2)]" />
                </IconButton>
              </div>
            </div>

            <p className="font-amiri text-xl sm:text-2xl leading-[2.05] text-[var(--ink)] text-center py-2">
              {current.text}
            </p>

            <div className="space-y-3">
              {(current.fadl || current.source) && (
                <p className="text-xs text-[var(--ink-2)] text-center leading-relaxed">
                  {current.fadl}
                  {current.fadl && current.source ? ' · ' : ''}
                  <span>{current.source}</span>
                </p>
              )}

              <div className="h-1.5 w-full rounded-full bg-[var(--surface-2)] overflow-hidden">
                <div
                  className="h-full bg-[var(--primary)] transition-[width] duration-200"
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="flex items-center justify-center">
                <span
                  className={`min-h-[48px] px-6 rounded-full flex items-center justify-center gap-2 text-sm font-semibold tabular-nums ${
                    isCompleted
                      ? 'bg-[var(--success-tint)] text-[var(--success)]'
                      : 'bg-[var(--primary)] text-[var(--on-primary)]'
                  }`}
                >
                  {isCompleted && <Check className="w-4 h-4" />}
                  {toArabicDigits(doneCount, settings.digitsMode)} /{' '}
                  {toArabicDigits(current.count, settings.digitsMode)}
                </span>
              </div>
            </div>
          </Surface>

          <div className="flex items-center justify-between gap-3">
            <Button
              variant="secondary"
              size="sm"
              disabled={safeIdx <= 0}
              icon={<ChevronRight className="w-4 h-4" />}
              onClick={() => setCardIdx((i) => Math.max(0, i - 1))}
            >
              السابق
            </Button>

            <Button
              variant="secondary"
              size="sm"
              disabled={safeIdx >= sessionItems.length - 1}
              icon={<ChevronLeft className="w-4 h-4" />}
              onClick={() => setCardIdx((i) => Math.min(sessionItems.length - 1, i + 1))}
            >
              التالي
            </Button>
          </div>
        </div>

        {sharedSheets}
      </div>
    );
  }

  // Category Index View (/azkar)
  return (
    <div className="min-h-dvh flex flex-col">
      <ScreenHeader
        title="حصن المسلم والأذكار"
        action={
          <div className="flex items-center gap-1.5">
            {canManage && (
              <IconButton
                label="إضافة ذكر جديد"
                variant="ghost"
                onClick={() => openManageForm(undefined, 'morning')}
              >
                <Plus className="w-5 h-5 text-[var(--primary)]" />
              </IconButton>
            )}
            <Button
              variant="secondary"
              size="sm"
              icon={<Sparkles className="w-4 h-4" />}
              onClick={() => navigate('/tasbeeh')}
            >
              المسبحة
            </Button>
          </div>
        }
      />

      <div className="max-w-3xl w-full mx-auto px-4 py-4 space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--ink-2)] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث في أبواب الأذكار..."
            aria-label="البحث في الأذكار"
            className="w-full h-10 ps-9 pe-3 rounded-sm bg-[var(--surface)] border border-[var(--line)] text-sm text-[var(--ink)]"
          />
        </div>

        <Segmented
          value={tab}
          onChange={setTab}
          ariaLabel="تصفية الأذكار"
          className="w-full"
          options={[
            { value: 'categories', label: 'الأبواب (٣٨)' },
            {
              value: 'favorites',
              label: `المفضلة (${toArabicDigits(favorites.length, settings.digitsMode)})`,
            },
          ]}
        />

        {tab === 'categories' ? (
          <ListGroup>
            {filteredCategories.map(({ cat, total, done, customCount }) => (
              <ListRow
                key={cat.id}
                title={cat.name}
                subtitle={`${cat.description} · ${toArabicDigits(done, settings.digitsMode)}/${toArabicDigits(total, settings.digitsMode)}${customCount > 0 ? ` · +${toArabicDigits(customCount, settings.digitsMode)} مضاف` : ''}`}
                onClick={() => {
                  setCardIdx(0);
                  navigate(`/azkar/${cat.id}`);
                }}
              />
            ))}
          </ListGroup>
        ) : favoriteItems.length === 0 ? (
          <EmptyState
            icon={<Bookmark className="w-7 h-7" />}
            title="لا توجد أذكار مفضلة"
            description="اضغط على أيقونة العلامة أثناء قراءة الأذكار لإضافتها هنا"
          />
        ) : (
          <ListGroup>
            {favoriteItems.map((item) => (
              <ListRow
                key={item.id}
                title={item.title}
                subtitle={item.text}
                onClick={() => {
                  setCardIdx(0);
                  navigate('/azkar/favorites');
                }}
              />
            ))}
          </ListGroup>
        )}
      </div>

      {sharedSheets}
    </div>
  );
};
