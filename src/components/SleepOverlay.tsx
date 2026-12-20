import React, { useEffect, useState } from 'react';
import { Moon, X } from 'lucide-react';
import { Button } from '../design/ui';
import { formatArabicClock, toArabicDigits } from '../utils/arabicNumbers';
import { getSurahMeta } from '../data/quranData';
import { usePlayerStore, useUiStore, useUserDataStore } from '../stores';

interface SleepOverlayProps {
  onCancelTimer: () => void;
}

export const SleepOverlay: React.FC<SleepOverlayProps> = ({ onCancelTimer }) => {
  const open = useUiStore((s) => s.sleepOverlayOpen);
  const setOpen = useUiStore((s) => s.setSleepOverlayOpen);
  const sleepTimer = usePlayerStore((s) => s.sleepTimer);
  const selectedSurahNumber = usePlayerStore((s) => s.selectedSurahNumber);
  const digitsMode = useUserDataStore((s) => s.settings.digitsMode);

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return undefined;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  const surahName = getSurahMeta(selectedSurahNumber).name;
  const remainingSec =
    sleepTimer.mode === 'minutes' && sleepTimer.endsAtEpochMs
      ? Math.max(0, Math.round((sleepTimer.endsAtEpochMs - nowMs) / 1000))
      : null;

  const timeFormatted = new Date(nowMs).toLocaleTimeString('ar-EG', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      data-theme="sakina_oled"
      data-theme-mode="dark"
      role="dialog"
      aria-modal="true"
      aria-label="وضع النوم الليلي"
      className="fixed inset-0 z-50 bg-[var(--canvas)] text-[var(--ink)] flex flex-col items-center justify-between p-8 text-center select-none"
    >
      <div className="w-full flex justify-end">
        <Button
          variant="ghost"
          size="sm"
          icon={<X className="w-4 h-4" />}
          onClick={() => setOpen(false)}
        >
          خروج
        </Button>
      </div>

      <div className="space-y-4">
        <div className="w-14 h-14 mx-auto rounded-full bg-[var(--surface)] border border-[var(--line)] flex items-center justify-center text-[var(--primary)]">
          <Moon className="w-7 h-7" />
        </div>

        <div className="font-amiri text-4xl font-bold text-[var(--ink)] tabular-nums">
          {toArabicDigits(timeFormatted, digitsMode)}
        </div>

        <p className="text-sm text-[var(--ink-2)]">
          سورة {surahName}
          {sleepTimer.mode === 'end_of_surah'
            ? ' · يتوقف عند نهاية السورة'
            : remainingSec !== null
            ? ` · الإيقاف بعد ${formatArabicClock(remainingSec, digitsMode)}`
            : ''}
        </p>
      </div>

      <div className="flex items-center gap-3">
        {sleepTimer.mode && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              onCancelTimer();
              setOpen(false);
            }}
          >
            إلغاء المؤقت
          </Button>
        )}
        <Button variant="primary" size="sm" onClick={() => setOpen(false)}>
          العودة للمشغّل
        </Button>
      </div>
    </div>
  );
};
