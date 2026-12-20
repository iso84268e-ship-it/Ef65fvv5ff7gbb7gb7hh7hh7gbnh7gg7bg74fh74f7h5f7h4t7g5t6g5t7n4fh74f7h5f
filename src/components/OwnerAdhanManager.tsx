import React, { useEffect, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  Music,
  Play,
  Plus,
  Square,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AdhanCategory, AdhanVoice } from '../types';
import { ADHAN_CATEGORY_LABELS, isValidAdhanAudioUrl } from '../data/adhanVoices';
import { adhanEngine, type AdhanPlaybackState } from '../services/adhanEngine';
import {
  appendAuditLog,
  deleteAdhanVoice,
  saveAdhanVoice,
  setDefaultAdhanVoiceInCloud,
} from '../services/firebase';
import { formatMediaUploadError, uploadMediaFile } from '../services/mediaUpload';
import { toArabicDigits } from '../utils/arabicNumbers';
import {
  Button,
  EmptyState,
  IconButton,
  ListGroup,
  ListRow,
  Select,
  Sheet,
  Surface,
} from '../design/ui';
import { usePlayerStore, useUiStore, useUserDataStore } from '../stores';

const CATEGORY_OPTIONS: Array<{ value: AdhanCategory; label: string }> = [
  { value: 'custom', label: 'مضاف من الإدارة' },
  { value: 'haramain', label: 'الحرمان الشريفان' },
  { value: 'egypt', label: 'مدرسة مصر' },
  { value: 'aqsa', label: 'المسجد الأقصى' },
  { value: 'gulf', label: 'الخليج العربي' },
  { value: 'maghreb', label: 'المغرب العربي' },
];

export const OwnerAdhanManager: React.FC = () => {
  const user = useUserDataStore((s) => s.user);
  const digitsMode = useUserDataStore((s) => s.settings.digitsMode);
  const adhanVoices = usePlayerStore((s) => s.adhanVoices);
  const showToast = useUiStore((s) => s.showToast);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [adhanState, setAdhanState] = useState<AdhanPlaybackState>(() => adhanEngine.getState());

  const [mode, setMode] = useState<'upload' | 'url'>('upload');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [muezzin, setMuezzin] = useState('');
  const [location, setLocation] = useState('');
  const [category, setCategory] = useState<AdhanCategory>('custom');
  const [audioUrl, setAudioUrl] = useState('');
  const [makeDefault, setMakeDefault] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdhanVoice | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    return adhanEngine.subscribe(setAdhanState);
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    const maxBytes = 25 * 1024 * 1024;
    if (file.size > maxBytes) {
      showToast('الحد الأقصى لحجم ملف الأذان ٢٥ ميجابايت.', 'warning');
      e.target.value = '';
      return;
    }
    setSelectedFile(file);
    if (!name.trim()) {
      const cleaned = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setName(cleaned.slice(0, 80));
    }
  };

  const handleAddVoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      showToast('اكتب اسم صوت الأذان أولًا.', 'warning');
      return;
    }

    if (mode === 'upload' && !selectedFile) {
      showToast('اختر ملفًا صوتيًا (MP3 / M4A / OGG / WAV) للرفع.', 'warning');
      return;
    }
    if (mode === 'url' && !isValidAdhanAudioUrl(audioUrl)) {
      showToast('أدخل رابطًا مباشرًا آمنًا يبدأ بـ https://', 'warning');
      return;
    }

    setUploading(true);
    setUploadPct(0);
    try {
      let finalUrl = audioUrl.trim();
      let storagePath: string | undefined;

      if (mode === 'upload' && selectedFile) {
        const uploaded = await uploadMediaFile(selectedFile, 'adhan', {
          filename: selectedFile.name,
          onProgress: setUploadPct,
        });
        finalUrl = uploaded.url;
        storagePath = uploaded.path;
      }

      const newId = `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const voice: AdhanVoice = {
        id: newId,
        name: trimmedName,
        muezzin: muezzin.trim() || trimmedName,
        location: location.trim() || 'مضاف من لوحة الإدارة',
        category,
        audioUrl: finalUrl,
        storagePath,
        enabled: true,
        isDefault: makeDefault,
        isBuiltIn: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      await saveAdhanVoice(voice);
      if (makeDefault) {
        await setDefaultAdhanVoiceInCloud(voice, [...adhanVoices, voice]);
      }

      await appendAuditLog({
        actorUid: user.uid,
        action: 'ADD_ADHAN_VOICE',
        target: `adhanVoices/${newId}`,
        summary: `إضافة صوت أذان: ${trimmedName}`,
      });

      setName('');
      setMuezzin('');
      setLocation('');
      setAudioUrl('');
      setSelectedFile(null);
      setMakeDefault(false);
      setUploadPct(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
      showToast(`تمت إضافة «${trimmedName}» ونشره لجميع المستخدمين.`, 'success');
    } catch (err) {
      showToast(formatMediaUploadError(err, 'adhan'), 'danger');
    } finally {
      setUploading(false);
    }
  };

  const handleTogglePreview = (voice: AdhanVoice) => {
    const isCurrent = adhanState.visible && adhanState.voice?.id === voice.id && adhanState.isPlaying;
    if (isCurrent) {
      adhanEngine.stop();
      return;
    }
    void adhanEngine.playAdhan(voice, {
      label: `معاينة: ${voice.name}`,
      isTest: true,
    });
  };

  const handleToggleEnabled = async (voice: AdhanVoice) => {
    if (!user?.uid) return;
    setBusyId(voice.id);
    try {
      await saveAdhanVoice({ ...voice, enabled: voice.enabled === false });
      showToast(
        voice.enabled === false
          ? `تم إظهار «${voice.name}» للمستخدمين.`
          : `تم إخفاء «${voice.name}» مؤقتًا.`,
        'success'
      );
    } catch {
      showToast('تعذّر تحديث حالة الصوت. تحقق من نشر firestore.rules.', 'danger');
    } finally {
      setBusyId(null);
    }
  };

  const handleSetDefault = async (voice: AdhanVoice) => {
    if (!user?.uid) return;
    setBusyId(voice.id);
    try {
      await setDefaultAdhanVoiceInCloud(voice, adhanVoices);
      showToast(`أصبح «${voice.name}» هو صوت الأذان الافتراضي.`, 'success');
    } catch {
      showToast('تعذّر تعيين الصوت الافتراضي.', 'danger');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !user?.uid) return;
    setDeleting(true);
    try {
      await deleteAdhanVoice(deleteTarget);
      await appendAuditLog({
        actorUid: user.uid,
        action: 'DELETE_ADHAN_VOICE',
        target: `adhanVoices/${deleteTarget.id}`,
        summary: `حذف صوت أذان: ${deleteTarget.name}`,
      });
      if (adhanState.voice?.id === deleteTarget.id) {
        adhanEngine.stop();
      }
      showToast(`تم حذف «${deleteTarget.name}».`, 'info');
      setDeleteTarget(null);
    } catch {
      showToast('تعذّر حذف الصوت.', 'danger');
    } finally {
      setDeleting(false);
    }
  };

  const customCount = adhanVoices.filter((v) => !v.isBuiltIn).length;
  const enabledCount = adhanVoices.filter((v) => v.enabled !== false).length;

  return (
    <div className="space-y-4">
      <Surface variant="elevated" padding="lg" className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-amiri text-lg font-bold text-[var(--primary)]">
            إضافة ورفع صوت أذان جديد
          </h2>
          <p className="text-xs text-[var(--ink-2)] leading-relaxed">
            ارفع ملفًا صوتيًا مباشرةً (حتى ٢٥ ميجابايت) أو أضف رابطًا مباشرًا آمنًا، وسيظهر فورًا في قائمة المؤذنين داخل مواقيت الصلاة.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button
            size="sm"
            variant={mode === 'upload' ? 'primary' : 'secondary'}
            icon={<Upload className="w-4 h-4" />}
            onClick={() => setMode('upload')}
          >
            رفع ملف صوتي
          </Button>
          <Button
            size="sm"
            variant={mode === 'url' ? 'primary' : 'secondary'}
            icon={<Music className="w-4 h-4" />}
            onClick={() => setMode('url')}
          >
            رابط HTTPS مباشر
          </Button>
        </div>

        <form onSubmit={handleAddVoice} className="space-y-3">
          {mode === 'upload' ? (
            <div className="space-y-1.5">
              <label htmlFor="adhan-file-input" className="block text-xs font-semibold text-[var(--ink-2)]">
                ملف الأذان الصوتي (MP3 / M4A / OGG / WAV)
              </label>
              <input
                ref={fileInputRef}
                id="adhan-file-input"
                type="file"
                accept="audio/*,.mp3,.m4a,.ogg,.wav"
                onChange={handleFileChange}
                className="w-full min-h-[44px] px-3 py-2 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-xs text-[var(--ink)]"
              />
              {selectedFile && (
                <p className="text-xs text-[var(--primary)] font-semibold">
                  الملف المختار: {selectedFile.name} ({toArabicDigits((selectedFile.size / (1024 * 1024)).toFixed(2), digitsMode)} م.ب)
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <label htmlFor="adhan-url-input" className="block text-xs font-semibold text-[var(--ink-2)]">
                الرابط المباشر للملف الصوتي (HTTPS)
              </label>
              <input
                id="adhan-url-input"
                type="url"
                dir="ltr"
                value={audioUrl}
                onChange={(e) => setAudioUrl(e.target.value)}
                placeholder="https://example.com/adhan.mp3"
                className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--ink)]"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="adhan-name-input" className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                اسم الأذان الظاهر
              </label>
              <input
                id="adhan-name-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثال: الشيخ مصطفى إسماعيل — أذان الفجر"
                maxLength={120}
                className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--ink)]"
              />
            </div>
            <div>
              <label htmlFor="adhan-muezzin-input" className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                اسم المؤذن / الشيخ (اختياري)
              </label>
              <input
                id="adhan-muezzin-input"
                type="text"
                value={muezzin}
                onChange={(e) => setMuezzin(e.target.value)}
                placeholder="مثال: مصطفى إسماعيل"
                maxLength={120}
                className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--ink)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="adhan-location-input" className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                المسجد أو البلد (اختياري)
              </label>
              <input
                id="adhan-location-input"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="مثال: القاهرة · الجامع الأزهر"
                maxLength={160}
                className="w-full min-h-[44px] px-3 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] text-sm text-[var(--ink)]"
              />
            </div>
            <div>
              <label htmlFor="adhan-category-select" className="block text-xs font-semibold text-[var(--ink-2)] mb-1">
                التصنيف
              </label>
              <Select
                id="adhan-category-select"
                label="التصنيف"
                ariaLabel="تصنيف صوت الأذان"
                value={category}
                onChange={(v) => setCategory(v as AdhanCategory)}
                options={CATEGORY_OPTIONS.map((opt) => ({ value: opt.value, label: opt.label }))}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--ink)] cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={makeDefault}
              onChange={(e) => setMakeDefault(e.target.checked)}
              className="w-4 h-4 accent-[var(--primary)]"
            />
            <span>تعيين هذا الصوت كأذان افتراضي للمستخدمين الجدد</span>
          </label>

          {uploading && mode === 'upload' && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs text-[var(--primary)] font-semibold">
                <span>جاري الرفع إلى السحابة...</span>
                <span className="tabular-nums">{toArabicDigits(uploadPct, digitsMode)}%</span>
              </div>
              <progress
                value={uploadPct}
                max={100}
                aria-label="نسبة رفع ملف الأذان"
                className="w-full h-2 rounded-full overflow-hidden accent-[var(--primary)]"
              />
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            fullWidth
            loading={uploading}
            icon={<Plus className="w-4 h-4" />}
          >
            {uploading ? 'جاري الرفع والحفظ...' : 'إضافة ونشر صوت الأذان'}
          </Button>
        </form>
      </Surface>

      {adhanVoices.length === 0 ? (
        <EmptyState title="لا توجد أصوات أذان مسجّلة" />
      ) : (
        <ListGroup
          title={`مكتبة المؤذنين (${toArabicDigits(enabledCount, digitsMode)} مفعّل من ${toArabicDigits(adhanVoices.length, digitsMode)} · ${toArabicDigits(customCount, digitsMode)} مضاف من الإدارة)`}
        >
          {adhanVoices.map((voice) => {
            const isPlayingThis =
              adhanState.visible && adhanState.voice?.id === voice.id && adhanState.isPlaying;
            const isBusy = busyId === voice.id;
            const subtitle = `${ADHAN_CATEGORY_LABELS[voice.category] || 'عام'}${
              voice.location ? ` · ${voice.location}` : ''
            }${voice.isDefault ? ' · افتراضي' : ''}${voice.enabled === false ? ' · مخفي' : ''}`;

            return (
              <ListRow
                key={voice.id}
                title={voice.name}
                subtitle={subtitle}
                trailing={
                  <div className="flex items-center gap-1 shrink-0">
                    <IconButton
                      label={isPlayingThis ? 'إيقاف المعاينة' : 'معاينة الصوت'}
                      variant="surface"
                      onClick={() => handleTogglePreview(voice)}
                      className={isPlayingThis ? 'text-[var(--primary)]' : ''}
                    >
                      {isPlayingThis ? (
                        <Square className="w-3.5 h-3.5 fill-current" />
                      ) : (
                        <Play className="w-4 h-4" />
                      )}
                    </IconButton>

                    <IconButton
                      label={voice.isDefault ? 'الصوت الافتراضي الحالي' : 'تعيين كافتراضي'}
                      variant="ghost"
                      disabled={isBusy || Boolean(voice.isDefault)}
                      onClick={() => handleSetDefault(voice)}
                      className={voice.isDefault ? 'text-[var(--gold)]' : 'text-[var(--ink-2)]'}
                    >
                      {isBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Star className={`w-4 h-4 ${voice.isDefault ? 'fill-current' : ''}`} />
                      )}
                    </IconButton>

                    <IconButton
                      label={voice.enabled === false ? 'إظهار للمستخدمين' : 'إخفاء عن المستخدمين'}
                      variant="ghost"
                      disabled={isBusy}
                      onClick={() => handleToggleEnabled(voice)}
                    >
                      {voice.enabled === false ? (
                        <EyeOff className="w-4 h-4 text-[var(--ink-2)]" />
                      ) : (
                        <Eye className="w-4 h-4 text-[var(--primary)]" />
                      )}
                    </IconButton>

                    {!voice.isBuiltIn && (
                      <IconButton
                        label={`حذف ${voice.name}`}
                        variant="ghost"
                        onClick={() => setDeleteTarget(voice)}
                        className="text-[var(--danger)]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </IconButton>
                    )}
                  </div>
                }
              />
            );
          })}
        </ListGroup>
      )}

      <Sheet
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="تأكيد حذف صوت الأذان"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              إلغاء
            </Button>
            <Button variant="danger" loading={deleting} onClick={handleConfirmDelete}>
              حذف نهائي
            </Button>
          </div>
        }
      >
        <p className="text-sm text-[var(--ink)] leading-relaxed">
          هل أنت متأكد من حذف صوت الأذان <strong>{deleteTarget?.name}</strong>؟
          {deleteTarget?.storagePath ? ' سيُحذف الملف الصوتي المرفوع من التخزين السحابي أيضًا.' : ''}
        </p>
      </Sheet>
    </div>
  );
};
