import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Loader2 } from 'lucide-react';
import { localPreUploadSync, type LocalSyncSnapshot } from '../services/localPreUploadSync';
import { toArabicDigits } from '../utils/arabicNumbers';
import { useUserDataStore } from '../stores';

/**
 * Compact background indicator shown ONLY when Local Pre-Upload Sync jobs are
 * actively running while the user navigates away from the Studio screen.
 */
export const LocalSyncFloatingBar: React.FC = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const digitsMode = useUserDataStore((s) => s.settings.digitsMode);
  const [snapshot, setSnapshot] = useState<LocalSyncSnapshot>(() => localPreUploadSync.getSnapshot());

  useEffect(() => {
    return localPreUploadSync.subscribe(setSnapshot);
  }, []);

  if (pathname.startsWith('/studio') || !snapshot.isRunning) {
    return null;
  }

  const activeJob =
    snapshot.jobs.find((j) => j.id === snapshot.activeJobId) ||
    snapshot.jobs.find((j) =>
      ['fetching', 'probing', 'analyzing', 'transcribing', 'validating', 'uploading'].includes(j.phase)
    );

  if (!activeJob) return null;

  const pendingCount = snapshot.jobs.filter((j) =>
    ['queued', 'fetching', 'probing', 'analyzing', 'transcribing', 'validating', 'uploading'].includes(j.phase)
  ).length;

  return (
    <button
      type="button"
      onClick={() => navigate('/studio')}
      dir="rtl"
      className="fixed top-[calc(var(--safe-top)+0.5rem)] start-3 lg:start-[calc(var(--rail-width)+0.75rem)] transition-[inset-inline-start] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] z-40 max-w-[min(calc(100vw-1.5rem),320px)] rounded-md bg-[var(--glass)] backdrop-blur-xl border border-[var(--line-strong)] shadow-[var(--shadow-md)] px-3 py-2 flex items-center gap-2.5 text-start cursor-pointer"
    >
      <Loader2 className="w-4 h-4 text-[var(--primary)] animate-spin shrink-0" />
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--ink)] truncate">
            مزامنة محلية · {activeJob.surahName}
          </span>
          <span className="text-[var(--ink-2)] tabular-nums shrink-0">
            {activeJob.progress}%
          </span>
        </div>
        <div className="h-1 w-full rounded-full bg-[var(--surface-2)] overflow-hidden">
          <div
            className="h-full bg-[var(--primary)] transition-[width] duration-200"
            style={{ width: `${Math.max(4, activeJob.progress)}%` }}
          />
        </div>
        {pendingCount > 1 && (
          <div className="text-xs text-[var(--ink-2)]">
            المتبقي: {toArabicDigits(pendingCount, digitsMode)} سور
          </div>
        )}
      </div>
    </button>
  );
};
