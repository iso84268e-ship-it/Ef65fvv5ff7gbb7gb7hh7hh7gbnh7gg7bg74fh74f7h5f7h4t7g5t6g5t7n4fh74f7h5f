import React, { useState } from 'react';
import { Check, Copy, Download, Share2 } from 'lucide-react';
import { BrandMark } from '../brand';
import { Button, Sheet } from '../design/ui';
import { getShareableAppUrl, shareContent } from '../platform';
import { toArabicDigits } from '../utils/arabicNumbers';

export interface ShareVerseInput {
  surahNumber: number;
  surahName: string;
  ayahNumber: number;
  text: string;
}

interface ShareCardModalProps {
  verse: ShareVerseInput;
  reciterName?: string;
  rewaya?: string;
  onClose: () => void;
}

export const ShareCardModal: React.FC<ShareCardModalProps> = ({
  verse,
  reciterName = 'القارئ فريد حسين',
  rewaya = 'حفص عن عاصم',
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const shareUrl = getShareableAppUrl(`surah=${verse.surahNumber}&ayah=${verse.ayahNumber}`);
  const shareText = `﴿ ${verse.text} ﴾\n[${verse.surahName}: ${toArabicDigits(verse.ayahNumber)}] — بصوت ${reciterName} (${rewaya})`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleNativeShare = async () => {
    const res = await shareContent({
      title: `تلاوة من سورة ${verse.surahName} — ${reciterName}`,
      text: shareText,
      url: shareUrl,
    });
    if (res === 'copied') {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleDownloadImage = async () => {
    setDownloading(true);
    try {
      const styles = getComputedStyle(document.documentElement);
      const bgCanvas = styles.getPropertyValue('--canvas').trim() || 'rgb(248, 245, 238)';
      const bgSurface = styles.getPropertyValue('--surface').trim() || 'rgb(255, 253, 249)';
      const inkPrimary = styles.getPropertyValue('--ink').trim() || 'rgb(28, 25, 21)';
      const inkMuted = styles.getPropertyValue('--ink-2').trim() || 'rgb(89, 82, 72)';
      const accentPrimary = styles.getPropertyValue('--primary').trim() || 'rgb(14, 90, 74)';
      const onPrimary = styles.getPropertyValue('--on-primary').trim() || 'rgb(255, 255, 255)';
      const accentGold = styles.getPropertyValue('--gold').trim() || 'rgb(138, 100, 18)';

      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = bgCanvas;
      ctx.fillRect(0, 0, 1080, 1350);

      ctx.fillStyle = bgSurface;
      ctx.beginPath();
      ctx.roundRect(48, 48, 984, 1254, 40);
      ctx.fill();

      ctx.strokeStyle = accentPrimary;
      ctx.lineWidth = 10;
      ctx.strokeRect(48, 48, 984, 1254);

      ctx.strokeStyle = accentGold;
      ctx.lineWidth = 3;
      ctx.strokeRect(68, 68, 944, 1214);

      ctx.fillStyle = accentPrimary;
      ctx.font = 'bold 34px "Amiri Quran", "Amiri", serif';
      ctx.textAlign = 'center';
      ctx.fillText('بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ', 540, 160);

      ctx.fillStyle = accentPrimary;
      ctx.beginPath();
      ctx.roundRect(350, 208, 380, 62, 31);
      ctx.fill();

      ctx.fillStyle = onPrimary;
      ctx.font = 'bold 28px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText(
        `سورة ${verse.surahName} · الآية ${toArabicDigits(verse.ayahNumber)}`,
        540,
        249
      );

      ctx.fillStyle = inkPrimary;
      ctx.font = '46px "Amiri Quran", "Amiri", serif';
      const words = verse.text.split(' ');
      let line = '';
      const lines: string[] = [];
      const maxWidth = 840;

      for (let n = 0; n < words.length; n++) {
        const testLine = `${line}${words[n]} `;
        if (ctx.measureText(testLine).width > maxWidth && n > 0) {
          lines.push(line.trim());
          line = `${words[n]} `;
        } else {
          line = testLine;
        }
      }
      if (line.trim()) lines.push(line.trim());

      const lineHeight = lines.length > 6 ? 68 : 82;
      const startY = Math.max(380, 640 - ((lines.length - 1) * lineHeight) / 2);
      lines.forEach((l, idx) => {
        const prefix = idx === 0 ? '﴿ ' : '';
        const suffix = idx === lines.length - 1 ? ' ﴾' : '';
        ctx.fillText(`${prefix}${l}${suffix}`, 540, startY + idx * lineHeight);
      });

      const bottomY = 1130;
      ctx.strokeStyle = accentGold;
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(140, bottomY - 56);
      ctx.lineTo(940, bottomY - 56);
      ctx.stroke();
      ctx.globalAlpha = 1;

      ctx.fillStyle = accentPrimary;
      ctx.font = 'bold 36px "Amiri", serif';
      ctx.fillText(reciterName, 540, bottomY);

      ctx.fillStyle = inkMuted;
      ctx.font = '26px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText(`برواية ${rewaya}`, 540, bottomY + 46);

      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `fareed-hussein-surah-${verse.surahNumber}-ayah-${verse.ayahNumber}.png`;
      a.click();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Sheet
      open={true}
      onClose={onClose}
      title={`مشاركة الآية · ${verse.surahName}`}
      footer={
        <div className="space-y-2.5">
          <Button
            variant="primary"
            fullWidth
            onClick={handleNativeShare}
            icon={<Share2 className="w-4 h-4" />}
          >
            مشاركة الآية والرابط
          </Button>

          <div className="grid grid-cols-2 gap-2.5">
            <Button
              variant="secondary"
              onClick={handleDownloadImage}
              disabled={downloading}
              icon={<Download className="w-4 h-4" />}
            >
              {downloading ? 'جاري التوليد...' : 'حفظ كصورة'}
            </Button>

            <Button
              variant="secondary"
              onClick={handleCopyLink}
              icon={
                copied ? (
                  <Check className="w-4 h-4 text-[var(--success)]" />
                ) : (
                  <Copy className="w-4 h-4 text-[var(--primary)]" />
                )
              }
            >
              {copied ? 'تم النسخ!' : 'نسخ النص والرابط'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="p-6 sm:p-7 rounded-lg bg-[var(--surface)] border border-[var(--line-strong)] relative text-center shadow-sm overflow-hidden">
        <div className="relative z-10 flex items-center justify-center gap-2 text-[var(--gold)] mb-3">
          <span className="h-px w-8 bg-[var(--gold)]/45" />
          <BrandMark size="sm" framed={false} />
          <span className="h-px w-8 bg-[var(--gold)]/45" />
        </div>

        <div className="relative z-10 text-xs font-bold font-naskh text-[var(--primary)] tracking-wide mb-3">
          <span>سورة {verse.surahName}</span>
          <span className="mx-1.5 text-[var(--gold)]" aria-hidden="true">
            ·
          </span>
          <span className="tabular-nums">الآية {toArabicDigits(verse.ayahNumber)}</span>
        </div>

        <p className="relative z-10 font-quran text-xl sm:text-2xl text-[var(--ink)] leading-[2.3] mb-5 px-1">
          ﴿ {verse.text} ﴾
        </p>

        <div className="relative z-10 pt-3.5 border-t border-[var(--line)] flex items-center justify-between">
          <div className="w-9 h-9 rounded-md bg-[var(--primary-tint)] flex items-center justify-center border border-[var(--line-strong)] text-[var(--primary)]">
            <BrandMark size="sm" framed={false} className="w-5 h-5" />
          </div>
          <div className="text-start">
            <div className="text-xs font-semibold text-[var(--primary)]">{reciterName}</div>
            <div className="text-xs text-[var(--ink-2)]">برواية {rewaya}</div>
          </div>
        </div>
      </div>
    </Sheet>
  );
};
