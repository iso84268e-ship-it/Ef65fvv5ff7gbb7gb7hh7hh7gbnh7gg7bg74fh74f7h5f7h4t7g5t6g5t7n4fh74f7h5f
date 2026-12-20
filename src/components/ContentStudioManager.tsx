import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Bookmark,
  Edit3,
  Eye,
  Film,
  Heart,
  MessageCircle,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  CustomDhikrItem,
  ReelItem,
  TasbeehCategory,
  TasbeehPhrase,
} from '../types';
import { AZKAR_CATEGORIES_LIST } from '../data/azkarDatabase';
import {
  TASBEEH_CATEGORY_META,
  deleteCustomDhikr,
  deleteReel,
  deleteTasbeehPhrase,
  getReelCategoryLabel,
  saveCustomDhikr,
  saveTasbeehPhrase,
  subscribeToCustomAzkar,
  subscribeToReels,
  subscribeToTasbeehPhrases,
} from '../services/communityContent';
import { toArabicDigits } from '../utils/arabicNumbers';
import { ReelUploadSheet } from './ReelUploadSheet';
import {
  Button,
  EmptyState,
  IconButton,
  ListGroup,
  ListRow,
  Segmented,
  Select,
  Sheet,
  Surface,
} from '../design/ui';
import { useUiStore, useUserDataStore } from '../stores';

type ManagerSection = 'reels' | 'tasbeeh' | 'azkar';

export const ContentStudioManager: React.FC = () => {
  const navigate = useNavigate();
  const user = useUserDataStore((s) => s.user);
  const settings = useUserDataStore((s) => s.settings);
  const showToast = useUiStore((s) => s.showToast);

  const [section, setSection] = useState<ManagerSection>('reels');

  // Reels state
  const [reels, setReels] = useState<ReelItem[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [editingReel, setEditingReel] = useState<ReelItem | null>(null);
  const [deleteReelTarget, setDeleteReelTarget] = useState<ReelItem | null>(null);
  const [deletingReel, setDeletingReel] = useState(false);

  // Tasbeeh state
  const [phrases, setPhrases] = useState<TasbeehPhrase[]>([]);
  const [editingPhraseId, setEditingPhraseId] = useState<string | null>(null);
  const [phraseText, setPhraseText] = useState('');
  const [phraseFadl, setPhraseFadl] = useState('');
  const [phraseTarget, setPhraseTarget] = useState('33');
  const [phraseCat, setPhraseCat] = useState<TasbeehCategory>('custom');
  const [savingPhrase, setSavingPhrase] = useState(false);

  // Azkar state
  const [azkarList, setAzkarList] = useState<CustomDhikrItem[]>([]);
  const [editingDhikrId, setEditingDhikrId] = useState<string | null>(null);
  const [dhikrCat, setDhikrCat] = useState('morning');
  const [dhikrTitle, setDhikrTitle] = useState('');
  const [dhikrText, setDhikrText] = useState('');
  const [dhikrFadl, setDhikrFadl] = useState('');
  const [dhikrSource, setDhikrSource] = useState('');
  const [dhikrCount, setDhikrCount] = useState('3');
  const [savingDhikr, setSavingDhikr] = useState(false);

  useEffect(() => {
    const u1 = subscribeToReels(setReels);
    const u2 = subscribeToTasbeehPhrases(setPhrases);
    const u3 = subscribeToCustomAzkar(setAzkarList);
    return () => {
      u1();
      u2();
      u3();
    };
  }, []);

  const reelStats = useMemo(
    () =>
      reels.reduce(
        (acc, r) => ({
          views: acc.views + (r.viewCount || 0),
          likes: acc.likes + (r.likeCount || 0),
          saves: acc.saves + (r.saveCount || 0),
          comments: acc.comments + (r.commentCount || 0),
        }),
        { views: 0, likes: 0, saves: 0, comments: 0 }
      ),
    [reels]
  );

  const handleConfirmDeleteReel = async () => {
    if (!deleteReelTarget || !user) return;
    setDeletingReel(true);
    try {
      await deleteReel(deleteReelTarget, user.uid);
      showToast('تم حذف المقطع من مِشكاة.', 'info');
      setDeleteReelTarget(null);
    } catch {
      showToast('تعذر حذف المقطع.', 'danger');
    } finally {
      setDeletingReel(false);
    }
  };

  const resetPhraseForm = () => {
    setEditingPhraseId(null);
    setPhraseText('');
    setPhraseFadl('');
    setPhraseTarget('33');
    setPhraseCat('custom');
  };

  const handleSavePhrase = async () => {
    if (!user) return;
    if (!phraseText.trim()) {
      showToast('اكتب نص التسبيح أولًا.', 'warning');
      return;
    }
    setSavingPhrase(true);
    try {
      await saveTasbeehPhrase(
        {
          id: editingPhraseId || undefined,
          text: phraseText,
          fadl: phraseFadl,
          defaultTarget: Math.max(1, Math.min(100000, Math.round(Number(phraseTarget) || 33))),
          category: phraseCat,
          enabled: true,
        },
        user.uid
      );
      showToast(editingPhraseId ? 'تم تعديل الذكر.' : 'تمت إضافة الذكر للمسبحة.', 'success');
      resetPhraseForm();
    } catch {
      showToast('تعذر الحفظ — تأكد من نشر قواعد Firestore.', 'danger');
    } finally {
      setSavingPhrase(false);
    }
  };

  const resetDhikrForm = () => {
    setEditingDhikrId(null);
    setDhikrCat('morning');
    setDhikrTitle('');
    setDhikrText('');
    setDhikrFadl('');
    setDhikrSource('');
    setDhikrCount('3');
  };

  const handleSaveDhikr = async () => {
    if (!user) return;
    if (!dhikrTitle.trim() || !dhikrText.trim()) {
      showToast('أكمل عنوان ونص الذكر أولًا.', 'warning');
      return;
    }
    setSavingDhikr(true);
    try {
      await saveCustomDhikr(
        {
          id: editingDhikrId || undefined,
          categoryId: dhikrCat,
          title: dhikrTitle,
          text: dhikrText,
          fadl: dhikrFadl,
          source: dhikrSource,
          count: Math.max(1, Math.min(1000, Math.round(Number(dhikrCount) || 1))),
          grade: 'حسن',
          enabled: true,
        },
        user.uid
      );
      showToast(editingDhikrId ? 'تم تعديل الذكر.' : 'تمت إضافة الذكر بنجاح.', 'success');
      resetDhikrForm();
    } catch {
      showToast('تعذر الحفظ — تأكد من نشر قواعد Firestore.', 'danger');
    } finally {
      setSavingDhikr(false);
    }
  };

  return (
    <div className="space-y-4">
      <Segmented
        fullWidth
        ariaLabel="إدارة المحتوى"
        value={section}
        onChange={setSection}
        options={[
          { value: 'reels', label: 'مِشكاة (مقاطع)' },
          { value: 'tasbeeh', label: 'المسبحة' },
          { value: 'azkar', label: 'الأذكار' },
        ]}
      />

      {section === 'reels' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Surface variant="inset" padding="sm" className="text-center space-y-0.5">
              <Eye className="w-4 h-4 text-[var(--primary)] mx-auto" />
              <div className="text-sm font-semibold text-[var(--ink)] tabular-nums">
                {toArabicDigits(reelStats.views, settings.digitsMode)}
              </div>
              <div className="text-xs text-[var(--ink-2)]">مشاهدات</div>
            </Surface>
            <Surface variant="inset" padding="sm" className="text-center space-y-0.5">
              <Heart className="w-4 h-4 text-[var(--danger)] mx-auto" />
              <div className="text-sm font-semibold text-[var(--ink)] tabular-nums">
                {toArabicDigits(reelStats.likes, settings.digitsMode)}
              </div>
              <div className="text-xs text-[var(--ink-2)]">إعجابات</div>
            </Surface>
            <Surface variant="inset" padding="sm" className="text-center space-y-0.5">
              <Bookmark className="w-4 h-4 text-[var(--gold)] mx-auto" />
              <div className="text-sm font-semibold text-[var(--ink)] tabular-nums">
                {toArabicDigits(reelStats.saves, settings.digitsMode)}
              </div>
              <div className="text-xs text-[var(--ink-2)]">محفوظات</div>
            </Surface>
            <Surface variant="inset" padding="sm" className="text-center space-y-0.5">
              <MessageCircle className="w-4 h-4 text-[var(--primary)] mx-auto" />
              <div className="text-sm font-semibold text-[var(--ink)] tabular-nums">
                {toArabicDigits(reelStats.comments, settings.digitsMode)}
              </div>
              <div className="text-xs text-[var(--ink-2)]">تعليقات</div>
            </Surface>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => {
                setEditingReel(null);
                setUploadOpen(true);
              }}
            >
              رفع مقطع جديد في مِشكاة
            </Button>
            <Button
              variant="secondary"
              icon={<Film className="w-4 h-4" />}
              onClick={() => navigate('/reels')}
            >
              فتح مِشكاة
            </Button>
          </div>

          {reels.length === 0 ? (
            <EmptyState
              icon={<Film className="w-6 h-6" />}
              title="لا توجد مقاطع منشورة في مِشكاة"
              description="ارفع مقاطع تلاوة أو أدعية أو خواطر عمودية وسيتاح تعديلها دون المساس بالمشاهدات والتفاعلات."
            />
          ) : (
            <ListGroup title={`المقاطع (${toArabicDigits(reels.length, settings.digitsMode)})`}>
              {reels.map((r) => (
                <ListRow
                  key={r.id}
                  title={r.title}
                  subtitle={`${getReelCategoryLabel(r.category)} · ${
                    r.status === 'draft' ? 'مسودة' : 'منشور'
                  } · ${toArabicDigits(r.viewCount, settings.digitsMode)} مشاهدة · ${toArabicDigits(
                    r.likeCount,
                    settings.digitsMode
                  )} إعجاب`}
                  trailing={
                    <div className="flex items-center gap-1">
                      <IconButton
                        label="تعديل البيانات دون المساس بالتفاعلات"
                        variant="ghost"
                        onClick={() => {
                          setEditingReel(r);
                          setUploadOpen(true);
                        }}
                      >
                        <Edit3 className="w-4 h-4" />
                      </IconButton>
                      <IconButton
                        label="حذف"
                        variant="ghost"
                        onClick={() => setDeleteReelTarget(r)}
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

      {section === 'tasbeeh' && (
        <div className="space-y-4">
          <Surface variant="elevated" padding="md" className="space-y-3">
            <h3 className="font-amiri text-lg font-bold text-[var(--primary)]">
              {editingPhraseId ? 'تعديل ذكر في المسبحة' : 'إضافة ذكر جديد للمسبحة'}
            </h3>
            <input
              type="text"
              value={phraseText}
              onChange={(e) => setPhraseText(e.target.value)}
              placeholder="نص الذكر (مثال: اللهم اغفر لي ولوالديّ)"
              className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
            />
            <input
              type="text"
              value={phraseFadl}
              onChange={(e) => setPhraseFadl(e.target.value)}
              placeholder="الفضل أو الملاحظة (اختياري)"
              className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs"
            />
            <div className="grid grid-cols-2 gap-2 min-w-0">
              <input
                type="number"
                min={1}
                max={100000}
                value={phraseTarget}
                onChange={(e) => setPhraseTarget(e.target.value)}
                placeholder="العدد الافتراضي"
                className="w-full min-w-0 min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm tabular-nums"
              />
              <Select
                label="تصنيف التسبيح"
                ariaLabel="تصنيف التسبيح"
                value={phraseCat}
                onChange={(v) => setPhraseCat(v as TasbeehCategory)}
                options={TASBEEH_CATEGORY_META.map((c) => ({ value: c.id, label: c.label }))}
              />
            </div>
            <div className="flex gap-2">
              <Button variant="primary" fullWidth loading={savingPhrase} onClick={handleSavePhrase}>
                {editingPhraseId ? 'حفظ التعديل' : 'إضافة للمسبحة للجميع'}
              </Button>
              {editingPhraseId && (
                <Button variant="secondary" onClick={resetPhraseForm}>
                  إلغاء
                </Button>
              )}
            </div>
          </Surface>

          {phrases.length > 0 && (
            <ListGroup title={`الأذكار السحابية المضافة (${toArabicDigits(phrases.length, settings.digitsMode)})`}>
              {phrases.map((p) => (
                <ListRow
                  key={p.id}
                  title={p.text}
                  subtitle={`${p.fadl || 'بدون وصف'} · العدد: ${toArabicDigits(p.defaultTarget, settings.digitsMode)}`}
                  trailing={
                    <div className="flex items-center gap-1">
                      <IconButton
                        label="تعديل"
                        variant="ghost"
                        onClick={() => {
                          setEditingPhraseId(p.id);
                          setPhraseText(p.text);
                          setPhraseFadl(p.fadl || '');
                          setPhraseTarget(String(p.defaultTarget || 33));
                          setPhraseCat(p.category || 'custom');
                        }}
                      >
                        <Edit3 className="w-4 h-4" />
                      </IconButton>
                      <IconButton
                        label="حذف"
                        variant="ghost"
                        onClick={() => user && deleteTasbeehPhrase(p.id, p.text, user.uid)}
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

      {section === 'azkar' && (
        <div className="space-y-4">
          <Surface variant="elevated" padding="md" className="space-y-3">
            <h3 className="font-amiri text-lg font-bold text-[var(--primary)]">
              {editingDhikrId ? 'تعديل ذكر في حصن المسلم' : 'إضافة ذكر جديد لأحد أبواب الأذكار'}
            </h3>
            <Select
              label="باب الأذكار"
              ariaLabel="باب الأذكار"
              searchable
              searchPlaceholder="ابحث عن باب الأذكار..."
              value={dhikrCat}
              onChange={(v) => setDhikrCat(v)}
              options={AZKAR_CATEGORIES_LIST.map((cat) => ({ value: cat.id, label: cat.name }))}
            />
            <div className="grid grid-cols-3 gap-2 min-w-0">
              <input
                type="text"
                value={dhikrTitle}
                onChange={(e) => setDhikrTitle(e.target.value)}
                placeholder="عنوان الذكر *"
                className="col-span-2 w-full min-w-0 min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm"
              />
              <input
                type="number"
                min={1}
                max={1000}
                value={dhikrCount}
                onChange={(e) => setDhikrCount(e.target.value)}
                placeholder="العدد"
                className="w-full min-w-0 min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm tabular-nums"
              />
            </div>
            <textarea
              rows={3}
              value={dhikrText}
              onChange={(e) => setDhikrText(e.target.value)}
              placeholder="نص الذكر أو الدعاء *"
              className="w-full p-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm leading-relaxed"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
              <input
                type="text"
                value={dhikrFadl}
                onChange={(e) => setDhikrFadl(e.target.value)}
                placeholder="الفضل (اختياري)"
                className="w-full min-w-0 min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs"
              />
              <input
                type="text"
                value={dhikrSource}
                onChange={(e) => setDhikrSource(e.target.value)}
                placeholder="المصدر (اختياري)"
                className="w-full min-w-0 min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs"
              />
            </div>
            <div className="flex gap-2">
              <Button variant="primary" fullWidth loading={savingDhikr} onClick={handleSaveDhikr}>
                {editingDhikrId ? 'حفظ التعديل' : 'نشر الذكر للجميع'}
              </Button>
              {editingDhikrId && (
                <Button variant="secondary" onClick={resetDhikrForm}>
                  إلغاء
                </Button>
              )}
            </div>
          </Surface>

          {azkarList.length > 0 && (
            <ListGroup title={`الأذكار المضافة (${toArabicDigits(azkarList.length, settings.digitsMode)})`}>
              {azkarList.map((z) => {
                const catName =
                  AZKAR_CATEGORIES_LIST.find((c) => c.id === z.categoryId)?.name || z.categoryId;
                return (
                  <ListRow
                    key={z.id}
                    title={z.title}
                    subtitle={`${catName} · ${toArabicDigits(z.count, settings.digitsMode)} مرات`}
                    trailing={
                      <div className="flex items-center gap-1">
                        <IconButton
                          label="تعديل"
                          variant="ghost"
                          onClick={() => {
                            setEditingDhikrId(z.id);
                            setDhikrCat(z.categoryId);
                            setDhikrTitle(z.title);
                            setDhikrText(z.text);
                            setDhikrFadl(z.fadl || '');
                            setDhikrSource(z.source || '');
                            setDhikrCount(String(z.count || 1));
                          }}
                        >
                          <Edit3 className="w-4 h-4" />
                        </IconButton>
                        <IconButton
                          label="حذف"
                          variant="ghost"
                          onClick={() => user && deleteCustomDhikr(z.id, z.title, user.uid)}
                          className="text-[var(--danger)]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </IconButton>
                      </div>
                    }
                  />
                );
              })}
            </ListGroup>
          )}
        </div>
      )}

      <ReelUploadSheet
        open={uploadOpen}
        onClose={() => {
          setUploadOpen(false);
          setEditingReel(null);
        }}
        editingReel={editingReel}
      />

      <Sheet
        open={Boolean(deleteReelTarget)}
        onClose={() => setDeleteReelTarget(null)}
        title="تأكيد حذف المقطع"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setDeleteReelTarget(null)}>
              إلغاء
            </Button>
            <Button variant="danger" loading={deletingReel} onClick={handleConfirmDeleteReel}>
              حذف نهائي
            </Button>
          </div>
        }
      >
        <p className="text-sm text-[var(--ink)]">
          هل أنت متأكد من حذف مقطع <strong>{deleteReelTarget?.title}</strong>؟
        </p>
      </Sheet>
    </div>
  );
};
