import React, { useRef, useState } from 'react';
import { ImagePlus, Link2, Loader2, RotateCcw, Upload } from 'lucide-react';
import { DEFAULT_RECITER_PROFILE } from '../services/firebase';
import { uploadMediaFile } from '../services/mediaUpload';
import { toArabicDigits } from '../utils/arabicNumbers';
import { ReciterPortrait } from './ReciterPortrait';
import { Button, Slider, Surface } from '../design/ui';
import { useUiStore, useUserDataStore } from '../stores';

export interface ReciterImageEditorProps {
  avatarUrl: string;
  altName: string;
  focalX: number;
  focalY: number;
  onAvatarChange: (url: string) => void;
  onFocalXChange: (x: number) => void;
  onFocalYChange: (y: number) => void;
  onLocalFallbackNotice?: (message: string) => void;
  title?: string;
  subtitle?: string;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

async function compressImageToDataUrl(file: File, maxDim = 512): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('تنسيق الصورة غير مدعوم.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('تعذر معالجة الصورة محليًا.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const targetMaxBytes = 320 * 1024;
        for (const quality of [0.8, 0.68, 0.56, 0.45]) {
          try {
            const webp = canvas.toDataURL('image/webp', quality);
            if (webp.startsWith('data:image/webp') && webp.length <= targetMaxBytes) {
              resolve(webp);
              return;
            }
          } catch {
            // fallback to jpeg
          }
          const jpg = canvas.toDataURL('image/jpeg', quality);
          if (jpg.length <= targetMaxBytes || quality === 0.45) {
            resolve(jpg);
            return;
          }
        }
        resolve(canvas.toDataURL('image/jpeg', 0.45));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const ReciterImageEditor: React.FC<ReciterImageEditorProps> = ({
  avatarUrl,
  altName,
  focalX,
  focalY,
  onAvatarChange,
  onFocalXChange,
  onFocalYChange,
  onLocalFallbackNotice,
  title = 'صورة القارئ الرئيسية وبؤرة التلاشي',
  subtitle = 'تظهر الصورة متلاشيةً بنعومة في الافتتاحية والرئيسية والمشغّل وصفحة السيرة.',
}) => {
  const settings = useUserDataStore((s) => s.settings);
  const showToast = useUiStore((s) => s.showToast);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [urlDraft, setUrlDraft] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('يرجى اختيار ملف صورة صالح (JPG / PNG / WebP).', 'warning');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      showToast('حجم الصورة يجب ألا يتجاوز ١٠ ميجابايت.', 'warning');
      return;
    }

    setUploading(true);
    setProgress(0);
    const ext = file.name.split('.').pop()?.toLowerCase() || 'webp';

    try {
      const uploaded = await uploadMediaFile(file, 'images', {
        filename: `reciter-portrait-${Date.now()}.${ext}`,
        onProgress: (pct) => setProgress(pct),
      });
      onAvatarChange(uploaded.url);
      showToast('تم رفع الصورة الجديدة بنجاح — اضغط «حفظ» لاعتمادها.', 'success');
    } catch {
      // Fallback: compress tightly so it saves directly into Firestore
      try {
        const compactDataUrl = await compressImageToDataUrl(file, 512);
        onAvatarChange(compactDataUrl);
        const notice =
          'تم ضغط الصورة وتجهيزها للحفظ المباشر — اضغط «حفظ» لاعتمادها.';
        if (onLocalFallbackNotice) {
          onLocalFallbackNotice(notice);
        } else {
          showToast(notice, 'success');
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'تعذر قراءة الصورة المختارة.',
          'danger'
        );
      }
    } finally {
      setUploading(false);
      setProgress(null);
    }
  };

  const handleApplyUrl = () => {
    const trimmed = urlDraft.trim();
    if (!/^https?:\/\/.+/i.test(trimmed)) {
      showToast('يرجى إدخال رابط صورة صحيح يبدأ بـ https:// أو http://', 'warning');
      return;
    }
    onAvatarChange(trimmed);
    setUrlDraft('');
    setShowUrlInput(false);
    showToast('تم تحديث معاينة الصورة من الرابط — اضغط «حفظ» لاعتمادها.', 'success');
  };

  const handleResetDefault = () => {
    onAvatarChange(DEFAULT_RECITER_PROFILE.avatarUrl);
    onFocalXChange(50);
    onFocalYChange(20);
    showToast('تمت استعادة الصورة الافتراضية وبؤرة التركيز.', 'info');
  };

  return (
    <Surface variant="inset" padding="md" className="space-y-4">
      <div className="space-y-0.5">
        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--primary)]">
          <ImagePlus className="w-4 h-4 shrink-0" />
          <span>{title}</span>
        </div>
        <p className="text-xs text-[var(--ink-2)]">{subtitle}</p>
      </div>

      {/* Live feathered hero preview matching the app look */}
      <div className="relative h-52 sm:h-60 w-full rounded-md overflow-hidden border border-[var(--line)] bg-[var(--surface)]">
        <ReciterPortrait
          src={avatarUrl}
          alt={altName || 'القارئ فريد حسين'}
          size="hero"
          fadeToSurface
          fadeTarget="surface"
          focalPoint={{ x: focalX, y: focalY }}
          className="w-full h-full"
        />
        <div className="absolute bottom-3 inset-x-4 z-10 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <span className="block text-xs font-semibold text-[var(--gold)]">معاينة حية</span>
            <span className="block font-amiri text-xl font-bold text-[var(--ink)] truncate">
              {altName || 'القارئ فريد حسين'}
            </span>
          </div>
          <span className="text-xs text-[var(--ink-2)] tabular-nums">
            {toArabicDigits(focalX, settings.digitsMode)}% ×{' '}
            {toArabicDigits(focalY, settings.digitsMode)}%
          </span>
        </div>
      </div>

      {/* Actions row */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={handleFileChange}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="primary"
          size="sm"
          loading={uploading}
          icon={
            uploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )
          }
          onClick={() => fileInputRef.current?.click()}
        >
          {uploading && progress !== null
            ? `جاري الرفع (${toArabicDigits(progress, settings.digitsMode)}%)`
            : 'اختيار ورفع صورة'}
        </Button>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          icon={<Link2 className="w-4 h-4" />}
          onClick={() => setShowUrlInput((v) => !v)}
        >
          رابط مباشر
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          icon={<RotateCcw className="w-4 h-4" />}
          onClick={handleResetDefault}
        >
          الافتراضية
        </Button>
      </div>

      {showUrlInput && (
        <div className="flex items-center gap-2">
          <input
            type="url"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="https://example.com/reciter.webp"
            dir="ltr"
            className="flex-1 min-h-[44px] px-3 rounded-sm bg-[var(--surface)] border border-[var(--line)] text-xs"
          />
          <Button type="button" variant="secondary" size="sm" onClick={handleApplyUrl}>
            تطبيق
          </Button>
        </div>
      )}

      {/* Focal point sliders */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--ink-2)]">البؤرة الأفقية</span>
            <span className="font-semibold text-[var(--primary)] tabular-nums">
              {toArabicDigits(focalX, settings.digitsMode)}%
            </span>
          </div>
          <Slider
            ariaLabel="البؤرة الأفقية"
            value={focalX}
            min={0}
            max={100}
            step={1}
            onChange={onFocalXChange}
          />
        </div>
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--ink-2)]">البؤرة العمودية</span>
            <span className="font-semibold text-[var(--primary)] tabular-nums">
              {toArabicDigits(focalY, settings.digitsMode)}%
            </span>
          </div>
          <Slider
            ariaLabel="البؤرة العمودية"
            value={focalY}
            min={0}
            max={100}
            step={1}
            onChange={onFocalYChange}
          />
        </div>
      </div>
    </Surface>
  );
};
