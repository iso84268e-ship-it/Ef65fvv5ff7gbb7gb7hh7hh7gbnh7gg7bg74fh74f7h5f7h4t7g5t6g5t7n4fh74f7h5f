import React, { useMemo } from 'react';
import { CheckCircle2, Download, RefreshCw, X } from 'lucide-react';
import type { Recitation } from '../types';
import type { DownloadTask } from '../services/downloadManager';
import { formatPendingSurahSummary } from '../services/recitationUpdates';
import { toArabicDigits } from '../utils/arabicNumbers';
import { useUserDataStore } from '../stores';

interface RecitationUpdateBannerProps {
  pendingRecitations: Recitation[];
  tasks: Record<string, DownloadTask>;
  updating: boolean;
  onUpdateAll: () => void;
  onDismiss: () => void;
}

/**
 * Calm WhatsApp-style floating update card triggered automatically when the
 * 5-second background check detects newly uploaded or updated recitations.
 */
export const RecitationUpdateBanner: React.FC<RecitationUpdateBannerProps> = ({
  pendingRecitations,
  tasks,
  updating,
  onUpdateAll,
  onDismiss,
}) => {
  const digitsMode = useUserDataStore((s) => s.settings.digitsMode);

  const progressStats = useMemo(() => {
    if (pendingRecitations.length === 0) return { avgPct: 0, completed: 0, active: false };
    let sum = 0;
    let completed = 0;
    let active = false;
    for (const rec of pendingRecitations) {
      const t = tasks[rec.id];
      if (!t) continue;
      if (t.status === 'completed') {
        sum += 100;
        completed += 1;
      } else if (t.status === 'downloading' || t.status === 'queued') {
        sum += t.progressPct;
        active = true;
      }
    }
    return {
      avgPct: Math.round(sum / pendingRecitations.length),
      completed,
      active,
    };
  }, [pendingRecitations, tasks]);

  if (pendingRecitations.length === 0) return null;

  const isBusy = updating || progressStats.active;
  const allDone = progressStats.completed === pendingRecitations.length && pendingRecitations.length > 0;
  const countLabel = toArabicDigits(pendingRecitations.length, digitsMode);
  const summary = formatPendingSurahSummary(pendingRecitations);

  return (
    <div
      className="fixed inset-x-3 sm:inset-x-auto sm:start-4 sm:w-[360px] bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-40 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)]/98 backdrop-blur-md shadow-[0_18px_40px_rgba(6,49,40,0.22)] p-4 transition-all"
      role="region"
      aria-live="polite"
      aria-label="تحديثات تلاوات جديدة"
    >
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 shrink-0 rounded-lg bg-[var(--primary-soft)] text-[var(--primary)] flex items-center justify-center">
          {allDone ? (
            <CheckCircle2 className="w-5 h-5" />
          ) : isBusy ? (
            <RefreshCw className="w-5 h-5 animate-spin" />
          ) : (
            <Download className="w-5 h-5" />
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--ink)] leading-snug">
              {allDone
                ? 'تم تنزيل التلاوات الجديدة'
                : isBusy
                  ? 'جاري تحديث التلاوات…'
                  : pendingRecitations.length === 1
                    ? 'تتوفر تلاوة جديدة للتحديث'
                    : `تتوفر ${countLabel} تلاوات جديدة`}
            </h3>
            {!isBusy && (
              <button
                type="button"
                onClick={onDismiss}
                aria-label="إغلاق إشعار التحديث"
                className="w-7 h-7 -mt-1 -me-1 shrink-0 rounded-full flex items-center justify-center text-[var(--ink-2)] hover:bg-[var(--surface-2)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <p className="text-xs text-[var(--ink-2)] leading-relaxed truncate">
            {summary} — تُحفظ على جهازك للاستماع دون إنترنت.
          </p>

          {isBusy && (
            <div className="pt-1.5 space-y-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                <div
                  className="h-full bg-[var(--primary)] transition-all duration-300"
                  style={{ width: `${Math.max(4, progressStats.avgPct)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs text-[var(--ink-2)] tabular-nums">
                <span>
                  {toArabicDigits(progressStats.completed, digitsMode)} / {countLabel}
                </span>
                <span>{toArabicDigits(progressStats.avgPct, digitsMode)}%</span>
              </div>
            </div>
          )}

          {!isBusy && !allDone && (
            <div className="pt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={onUpdateAll}
                className="min-h-[44px] flex-1 px-4 rounded-lg bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-95 active:scale-[0.99] transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>تحديث الآن</span>
              </button>
              <button
                type="button"
                onClick={onDismiss}
                className="min-h-[44px] px-4 rounded-lg border border-[var(--line)] text-xs font-semibold text-[var(--ink-2)] hover:text-[var(--ink)] hover:border-[var(--line-strong)] transition cursor-pointer"
              >
                لاحقًا
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
