import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { TasbeehCategory, TasbeehPhrase } from '../types';
import {
  BUILT_IN_TASBEEH_PHRASES,
  TASBEEH_CATEGORY_META,
  deleteTasbeehPhrase,
  saveTasbeehPhrase,
  subscribeToTasbeehPhrases,
} from '../services/communityContent';
import { TAP_SOUND_PROFILES, tapSoundEngine } from '../services/tapSoundEngine';
import { toArabicDigits } from '../utils/arabicNumbers';
import { triggerHaptic } from '../platform';
import { TapSoundSheet } from '../components/TapSoundSheet';
import {
  Button,
  IconButton,
  ListGroup,
  ListRow,
  ScreenHeader,
  Select,
  Sheet,
  Surface,
} from '../design/ui';
import { useUiStore, useUserDataStore } from '../stores';

const LIFETIME_KEY = 'fareed_lifetime_tasbeeh';
const DAILY_KEY = 'fareed_daily_tasbeeh_v2';
const CUSTOM_TARGET_KEY = 'fareed_tasbeeh_custom_target_v1';

interface DailyCounter {
  date: string;
  total: number;
}

function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function loadDailyCounter(): DailyCounter {
  const today = getTodayKey();
  try {
    const raw = localStorage.getItem(DAILY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DailyCounter;
      if (parsed.date === today && Number.isFinite(parsed.total)) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return { date: today, total: 0 };
}

function saveDailyCounter(total: number): void {
  try {
    localStorage.setItem(DAILY_KEY, JSON.stringify({ date: getTodayKey(), total }));
  } catch {
    // ignore
  }
}

export const TasbeehPage: React.FC = () => {
  const user = useUserDataStore((s) => s.user);
  const settings = useUserDataStore((s) => s.settings);
  const updateSettings = useUserDataStore((s) => s.updateSettings);
  const showToast = useUiStore((s) => s.showToast);

  const canManage = user?.role === 'owner' || user?.role === 'reader';

  const [cloudPhrases, setCloudPhrases] = useState<TasbeehPhrase[]>([]);
  const [selectedPhraseId, setSelectedPhraseId] = useState<string>(BUILT_IN_TASBEEH_PHRASES[0].id);
  const [count, setCount] = useState(0);
  const [rounds, setRounds] = useState(0);
  const [pulse, setPulse] = useState(false);

  const [targetMode, setTargetMode] = useState<'33' | '99' | '100' | '1000' | 'open' | 'custom'>('33');
  const [customTarget, setCustomTarget] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem(CUSTOM_TARGET_KEY) || 50);
      return Number.isInteger(n) && n >= 1 && n <= 100000 ? n : 50;
    } catch {
      return 50;
    }
  });
  const [customTargetDraft, setCustomTargetDraft] = useState(String(customTarget));
  const [customTargetSheetOpen, setCustomTargetSheetOpen] = useState(false);

  const [lifetime, setLifetime] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(LIFETIME_KEY) || 0);
    } catch {
      return 0;
    }
  });
  const [dailyTotal, setDailyTotal] = useState<number>(() => loadDailyCounter().total);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [soundSheetOpen, setSoundSheetOpen] = useState(false);

  // Owner / Reader quick phrase editor sheet
  const [manageOpen, setManageOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formText, setFormText] = useState('');
  const [formFadl, setFormFadl] = useState('');
  const [formTarget, setFormTarget] = useState('33');
  const [formCategory, setFormCategory] = useState<TasbeehCategory>('custom');
  const [savingPhrase, setSavingPhrase] = useState(false);

  useEffect(() => {
    return subscribeToTasbeehPhrases(setCloudPhrases);
  }, []);

  const allPhrases = useMemo(() => {
    const activeCloud = cloudPhrases.filter((p) => p.enabled !== false);
    return [...activeCloud, ...BUILT_IN_TASBEEH_PHRASES];
  }, [cloudPhrases]);

  const currentPhrase = useMemo(() => {
    return allPhrases.find((p) => p.id === selectedPhraseId) || allPhrases[0];
  }, [allPhrases, selectedPhraseId]);

  const numericTarget = useMemo(() => {
    if (targetMode === 'open') return null;
    if (targetMode === 'custom') return customTarget;
    return Number(targetMode);
  }, [targetMode, customTarget]);

  const reachedTarget = numericTarget !== null && count >= numericTarget;
  const progressPct =
    numericTarget !== null ? Math.min(100, (count / Math.max(1, numericTarget)) * 100) : 0;

  const soundProfile = settings.masbahaSoundProfile || 'wood_bead';
  const soundVolume = settings.masbahaSoundVolume ?? 0.75;
  const activeSoundMeta =
    TAP_SOUND_PROFILES.find((s) => s.id === soundProfile) || TAP_SOUND_PROFILES[0];

  const handleTap = () => {
    setPulse(true);
    window.setTimeout(() => setPulse(false), 120);

    let nextCount = count + 1;
    let hitTarget = false;
    if (numericTarget !== null) {
      if (nextCount === numericTarget) {
        hitTarget = true;
        setRounds((r) => r + 1);
      } else if (nextCount > numericTarget) {
        nextCount = 1;
      }
    }
    setCount(nextCount);

    const nextLifetime = lifetime + 1;
    setLifetime(nextLifetime);
    try {
      localStorage.setItem(LIFETIME_KEY, String(nextLifetime));
    } catch {
      // ignore
    }

    const nextDaily = dailyTotal + 1;
    setDailyTotal(nextDaily);
    saveDailyCounter(nextDaily);

    if (settings.masbahaSoundEnabled) {
      if (hitTarget) {
        tapSoundEngine.playMilestoneChime(soundVolume);
      } else {
        tapSoundEngine.playTap(soundProfile, soundVolume);
      }
    }
    triggerHaptic(hitTarget ? 'heavy' : 'light', settings.hapticsEnabled);
  };

  const handleUndo = () => {
    if (count <= 0) return;
    setCount((c) => Math.max(0, c - 1));
    setLifetime((l) => {
      const next = Math.max(0, l - 1);
      try {
        localStorage.setItem(LIFETIME_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
    setDailyTotal((d) => {
      const next = Math.max(0, d - 1);
      saveDailyCounter(next);
      return next;
    });
    triggerHaptic('light', settings.hapticsEnabled);
  };

  const handleReset = () => {
    setCount(0);
    setRounds(0);
    triggerHaptic('light', settings.hapticsEnabled);
  };

  const handleApplyCustomTarget = () => {
    const parsed = Math.round(Number(customTargetDraft));
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 100000) {
      showToast('أدخل رقمًا صحيحًا بين ١ و ١٠٠٠٠٠', 'warning');
      return;
    }
    setCustomTarget(parsed);
    setTargetMode('custom');
    setCount(0);
    setRounds(0);
    try {
      localStorage.setItem(CUSTOM_TARGET_KEY, String(parsed));
    } catch {
      // ignore
    }
    setCustomTargetSheetOpen(false);
    showToast(`تم ضبط الهدف المخصص على ${toArabicDigits(parsed, settings.digitsMode)}`, 'success');
  };

  const openPhraseForm = (phrase?: TasbeehPhrase) => {
    if (phrase) {
      setEditingId(phrase.id);
      setFormText(phrase.text);
      setFormFadl(phrase.fadl || '');
      setFormTarget(String(phrase.defaultTarget || 33));
      setFormCategory(phrase.category || 'custom');
    } else {
      setEditingId(null);
      setFormText('');
      setFormFadl('');
      setFormTarget('33');
      setFormCategory('custom');
    }
  };

  const handleSavePhrase = async () => {
    if (!user) return;
    if (!formText.trim()) {
      showToast('يرجى كتابة نص الذكر.', 'warning');
      return;
    }
    const targetNum = Math.max(1, Math.min(100000, Math.round(Number(formTarget) || 33)));
    setSavingPhrase(true);
    try {
      const savedId = await saveTasbeehPhrase(
        {
          id: editingId || undefined,
          text: formText,
          fadl: formFadl,
          defaultTarget: targetNum,
          category: formCategory,
          enabled: true,
        },
        user.uid
      );
      setSelectedPhraseId(savedId);
      openPhraseForm();
      showToast(editingId ? 'تم تحديث الذكر في السحابة.' : 'تمت إضافة الذكر للمسبحة.', 'success');
    } catch {
      showToast('تعذر حفظ الذكر؛ تأكد من نشر قواعد Firestore.', 'danger');
    } finally {
      setSavingPhrase(false);
    }
  };

  const handleDeletePhrase = async (phrase: TasbeehPhrase) => {
    if (!user) return;
    try {
      await deleteTasbeehPhrase(phrase.id, phrase.text, user.uid);
      if (selectedPhraseId === phrase.id) {
        setSelectedPhraseId(BUILT_IN_TASBEEH_PHRASES[0].id);
      }
      showToast('تم حذف الذكر بنجاح.', 'info');
    } catch {
      showToast('تعذر حذف الذكر.', 'danger');
    }
  };

  const ringRadius = 74;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    numericTarget !== null
      ? ringCircumference * (1 - progressPct / 100)
      : ringCircumference;

  return (
    <div className="min-h-dvh flex flex-col">
      <ScreenHeader
        title="المسبحة الإلكترونية"
        backTo="/more"
        action={
          <>
            {canManage && (
              <IconButton
                label="إدارة أذكار المسبحة"
                variant="ghost"
                onClick={() => {
                  openPhraseForm();
                  setManageOpen(true);
                }}
              >
                <Plus className="w-5 h-5 text-[var(--primary)]" />
              </IconButton>
            )}
            <IconButton
              label="اختيار صوت التسبيح"
              variant="ghost"
              onClick={() => setSoundSheetOpen(true)}
            >
              {settings.masbahaSoundEnabled ? (
                <Volume2 className="w-5 h-5 text-[var(--primary)]" />
              ) : (
                <VolumeX className="w-5 h-5 text-[var(--ink-2)]" />
              )}
            </IconButton>
            <IconButton label="تصفير العداد" variant="ghost" onClick={handleReset}>
              <RotateCcw className="w-5 h-5" />
            </IconButton>
          </>
        }
      />

      <div className="flex-1 max-w-xl w-full mx-auto px-4 py-4 flex flex-col justify-between gap-4 text-center">
        {/* Target Preset Strip (includes User Custom Count) */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {(
              [
                { id: '33', label: toArabicDigits(33, settings.digitsMode) },
                { id: '99', label: toArabicDigits(99, settings.digitsMode) },
                { id: '100', label: toArabicDigits(100, settings.digitsMode) },
                { id: '1000', label: toArabicDigits(1000, settings.digitsMode) },
                { id: 'open', label: 'مفتوح' },
                {
                  id: 'custom',
                  label:
                    targetMode === 'custom'
                      ? `مخصص (${toArabicDigits(customTarget, settings.digitsMode)})`
                      : 'مخصص',
                },
              ] as const
            ).map((opt) => {
              const active = targetMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    if (opt.id === 'custom') {
                      setCustomTargetDraft(String(customTarget));
                      setCustomTargetSheetOpen(true);
                    } else {
                      setTargetMode(opt.id);
                      setCount(0);
                      setRounds(0);
                    }
                    triggerHaptic('light', settings.hapticsEnabled);
                  }}
                  className={`min-h-[38px] px-3 rounded-full border text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--primary)] border-[var(--primary)] text-[var(--on-primary)]'
                      : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink-2)] hover:border-[var(--primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={() => setPickerOpen(true)}
            >
              تغيير الذكر ({toArabicDigits(allPhrases.length, settings.digitsMode)})
            </Button>
            <Button
              variant="ghost"
              icon={<SlidersHorizontal className="w-4 h-4" />}
              onClick={() => setSoundSheetOpen(true)}
            >
              {settings.masbahaSoundEnabled ? activeSoundMeta.label : 'صامت'}
            </Button>
          </div>
        </div>

        {/* Main Interactive Tap Canvas */}
        <Surface
          variant="elevated"
          padding="lg"
          className="flex-1 min-h-[320px] flex flex-col items-center justify-center gap-5 cursor-pointer select-none relative"
          onClick={handleTap}
          role="button"
          tabIndex={0}
          aria-label={`تسبيح ${currentPhrase.text}، العداد ${count}`}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleTap();
            }
          }}
        >
          <p className="font-amiri text-2xl sm:text-3xl font-bold text-[var(--ink)] leading-relaxed px-2">
            {currentPhrase.text}
          </p>

          {/* Animated SVG Progress Ring + Counter */}
          <div
            className={`relative w-44 h-44 flex items-center justify-center transition-transform duration-100 ${
              pulse ? 'scale-95' : 'scale-100'
            }`}
          >
            <svg className="w-44 h-44 -rotate-90" viewBox="0 0 176 176" aria-hidden="true">
              <circle
                cx="88"
                cy="88"
                r={ringRadius}
                fill="none"
                stroke="var(--surface-2)"
                strokeWidth="8"
              />
              {numericTarget !== null && (
                <circle
                  cx="88"
                  cy="88"
                  r={ringRadius}
                  fill="none"
                  stroke={reachedTarget ? 'var(--success)' : 'var(--primary)'}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-[stroke-dashoffset] duration-150"
                />
              )}
            </svg>

            <div
              className={`absolute inset-4 rounded-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                reachedTarget
                  ? 'bg-[var(--success-tint)] text-[var(--success)]'
                  : 'bg-[var(--primary-tint)] text-[var(--primary)]'
              }`}
            >
              <span className="font-amiri text-5xl font-bold tabular-nums leading-none">
                {toArabicDigits(count, settings.digitsMode)}
              </span>
              {numericTarget !== null ? (
                <span className="text-xs font-semibold flex items-center gap-1 mt-1">
                  {reachedTarget && <Check className="w-3.5 h-3.5" />}
                  من {toArabicDigits(numericTarget, settings.digitsMode)}
                </span>
              ) : (
                <span className="text-xs font-semibold mt-1">اضغط للذكر</span>
              )}
            </div>
          </div>

          {currentPhrase.fadl && (
            <p className="text-xs text-[var(--ink-2)] max-w-sm leading-relaxed">
              {currentPhrase.fadl}
            </p>
          )}

          {count > 0 && (
            <div
              className="absolute top-3 end-3"
              onClick={(e) => e.stopPropagation()}
            >
              <IconButton label="تراجع خطوة" variant="surface" onClick={handleUndo}>
                <Undo2 className="w-4 h-4 text-[var(--ink-2)]" />
              </IconButton>
            </div>
          )}
        </Surface>

        {/* Stats Strip */}
        <div className="grid grid-cols-3 gap-2">
          <Surface variant="inset" padding="sm" className="space-y-0.5">
            <div className="text-sm font-semibold text-[var(--primary)] tabular-nums">
              {toArabicDigits(rounds, settings.digitsMode)}
            </div>
            <div className="text-xs text-[var(--ink-2)]">الدورات</div>
          </Surface>
          <Surface variant="inset" padding="sm" className="space-y-0.5">
            <div className="text-sm font-semibold text-[var(--gold)] tabular-nums">
              {toArabicDigits(dailyTotal, settings.digitsMode)}
            </div>
            <div className="text-xs text-[var(--ink-2)]">اليوم</div>
          </Surface>
          <Surface variant="inset" padding="sm" className="space-y-0.5">
            <div className="text-sm font-semibold text-[var(--ink)] tabular-nums">
              {toArabicDigits(lifetime, settings.digitsMode)}
            </div>
            <div className="text-xs text-[var(--ink-2)]">الإجمالي</div>
          </Surface>
        </div>
      </div>

      {/* Phrase Picker Sheet */}
      <Sheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="اختيار صيغة التسبيح"
        footer={
          canManage ? (
            <Button
              variant="secondary"
              fullWidth
              icon={<Plus className="w-4 h-4" />}
              onClick={() => {
                setPickerOpen(false);
                openPhraseForm();
                setManageOpen(true);
              }}
            >
              إضافة أو تعديل أذكار المسبحة
            </Button>
          ) : undefined
        }
      >
        <ListGroup>
          {allPhrases.map((p) => {
            const selected = p.id === currentPhrase.id;
            return (
              <ListRow
                key={p.id}
                title={p.text}
                subtitle={`${p.fadl || 'ذكر مضاف'}${!p.isBuiltIn ? ' · إضافة خاصة' : ''}`}
                trailing={
                  <span className="text-xs font-semibold text-[var(--primary)] tabular-nums">
                    {selected ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      toArabicDigits(p.defaultTarget, settings.digitsMode)
                    )}
                  </span>
                }
                onClick={() => {
                  setSelectedPhraseId(p.id);
                  setCount(0);
                  setRounds(0);
                  if (p.defaultTarget && !p.isBuiltIn) {
                    setCustomTarget(p.defaultTarget);
                    setCustomTargetDraft(String(p.defaultTarget));
                    setTargetMode('custom');
                  }
                  setPickerOpen(false);
                }}
              />
            );
          })}
        </ListGroup>
      </Sheet>

      {/* Custom Target Count Sheet */}
      <Sheet
        open={customTargetSheetOpen}
        onClose={() => setCustomTargetSheetOpen(false)}
        title="تحديد عدد مخصص للتسبيح"
        footer={
          <Button variant="primary" fullWidth onClick={handleApplyCustomTarget}>
            اعتماد العدد
          </Button>
        }
      >
        <div className="space-y-4">
          <p className="text-xs text-[var(--ink-2)] leading-relaxed">
            أدخل أي عدد تريد إتمامه في الدورة الواحدة (من ١ إلى ١٠٠٬٠٠٠).
          </p>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={100000}
            value={customTargetDraft}
            onChange={(e) => setCustomTargetDraft(e.target.value)}
            aria-label="العدد المخصص للتسبيح"
            className="w-full min-h-[52px] px-4 rounded-md bg-[var(--surface-2)] border border-[var(--line)] text-center font-amiri text-2xl font-bold text-[var(--primary)] tabular-nums"
          />
          <div className="flex flex-wrap justify-center gap-2">
            {[7, 10, 33, 40, 50, 70, 99, 100, 300, 500, 1000].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setCustomTargetDraft(String(val))}
                className="min-h-[36px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs font-semibold text-[var(--ink)] hover:border-[var(--primary)] cursor-pointer tabular-nums"
              >
                {toArabicDigits(val, settings.digitsMode)}
              </button>
            ))}
          </div>
        </div>
      </Sheet>

      {/* Sound Picker Sheet */}
      <TapSoundSheet
        open={soundSheetOpen}
        onClose={() => setSoundSheetOpen(false)}
        settings={settings}
        onUpdateSettings={updateSettings}
      />

      {/* Owner/Reader Cloud Phrase Manager Sheet */}
      {canManage && (
        <Sheet
          open={manageOpen}
          onClose={() => setManageOpen(false)}
          title={editingId ? 'تعديل ذكر في المسبحة' : 'إدارة أذكار المسبحة السحابية'}
        >
          <div className="space-y-4">
            <Surface variant="inset" padding="md" className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                  نص الذكر *
                </label>
                <input
                  type="text"
                  value={formText}
                  onChange={(e) => setFormText(e.target.value)}
                  placeholder="مثال: رَبِّ اغْفِرْ لِي وَلِوَالِدَيَّ"
                  className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface)] border border-[var(--line)] text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                  الفضل أو التوضيح (اختياري)
                </label>
                <input
                  type="text"
                  value={formFadl}
                  onChange={(e) => setFormFadl(e.target.value)}
                  placeholder="فضل الذكر أو ملاحظة مقتضبة..."
                  className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface)] border border-[var(--line)] text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                    العدد الافتراضي
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    value={formTarget}
                    onChange={(e) => setFormTarget(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface)] border border-[var(--line)] text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                    التصنيف
                  </label>
                  <Select
                    label="التصنيف"
                    ariaLabel="تصنيف التسبيح"
                    value={formCategory}
                    onChange={(v) => setFormCategory(v as TasbeehCategory)}
                    options={TASBEEH_CATEGORY_META.map((c) => ({ value: c.id, label: c.label }))}
                  />
                </div>
              </div>

              <div className="flex gap-2">
                <Button
                  variant="primary"
                  fullWidth
                  loading={savingPhrase}
                  onClick={handleSavePhrase}
                >
                  {editingId ? 'حفظ التعديل' : 'إضافة للمسبحة للجميع'}
                </Button>
                {editingId && (
                  <Button variant="secondary" onClick={() => openPhraseForm()}>
                    إلغاء
                  </Button>
                )}
              </div>
            </Surface>

            {cloudPhrases.length > 0 && (
              <ListGroup title={`الأذكار المضافة (${toArabicDigits(cloudPhrases.length, settings.digitsMode)})`}>
                {cloudPhrases.map((p) => (
                  <ListRow
                    key={p.id}
                    title={p.text}
                    subtitle={`العدد الافتراضي: ${toArabicDigits(p.defaultTarget, settings.digitsMode)}`}
                    trailing={
                      <div className="flex items-center gap-1">
                        <IconButton
                          label="تعديل"
                          variant="ghost"
                          onClick={() => openPhraseForm(p)}
                        >
                          <Edit3 className="w-4 h-4" />
                        </IconButton>
                        <IconButton
                          label="حذف"
                          variant="ghost"
                          onClick={() => handleDeletePhrase(p)}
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
        </Sheet>
      )}
    </div>
  );
};
