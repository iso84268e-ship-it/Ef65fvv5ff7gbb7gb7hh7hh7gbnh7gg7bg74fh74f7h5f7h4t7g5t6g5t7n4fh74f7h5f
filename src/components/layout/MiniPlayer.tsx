import React, { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Pause, Play, SkipForward } from 'lucide-react';
import type { Recitation, ReciterProfile } from '../../types';
import { SURAHS_META } from '../../data/quranData';
import { audioEngine } from '../../engines';
import { IconButton } from '../../design/ui';

export interface MiniPlayerProps {
  currentRecitation: Recitation | null;
  reciterProfile: ReciterProfile;
  isPlaying: boolean;
  durationSec: number;
  onTogglePlayPause: () => void;
  onNextSurah: () => void;
}

export const MiniPlayer: React.FC<MiniPlayerProps> = ({
  currentRecitation,
  reciterProfile,
  isPlaying,
  durationSec,
  onTogglePlayPause,
  onNextSurah,
}) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  const hidden = !currentRecitation || pathname === '/now';

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty(
        '--miniplayer-height',
        hidden ? '0px' : '56px'
      );
    }
  }, [hidden]);

  useEffect(() => {
    if (hidden) return undefined;
    return audioEngine.subscribeTime((sec, dur) => {
      const total = dur > 0 ? dur : durationSec;
      const pct = total > 0 ? Math.min(100, Math.max(0, (sec / total) * 100)) : 0;
      if (progressBarRef.current) {
        progressBarRef.current.style.width = `${pct}%`;
      }
    });
  }, [hidden, durationSec]);

  if (hidden || !currentRecitation) return null;

  const surahMeta = SURAHS_META.find((s) => s.number === currentRecitation.surahNumber);

  return (
    <div
      role="region"
      aria-label="المشغّل المصغّر"
      className="pointer-events-none fixed bottom-[calc(6.05rem+max(0.45rem,calc(var(--safe-bottom)+0.15rem)))] lg:bottom-0 inset-x-0 px-2.5 lg:px-0 lg:ps-64 z-20"
    >
      <div className="pointer-events-auto max-w-lg lg:max-w-none mx-auto rounded-md lg:rounded-none overflow-hidden bg-[var(--glass)] backdrop-blur-xl border border-[var(--line-strong)] lg:border-x-0 lg:border-b-0 shadow-[var(--shadow-md)]">
        <div className="h-0.5 w-full bg-[var(--surface-2)] overflow-hidden" aria-hidden="true">
          <div
            ref={progressBarRef}
            className="h-full bg-[var(--primary)] transition-[width] duration-200"
            style={{ width: '0%' }}
          />
        </div>

        <div className="max-w-5xl mx-auto h-14 px-3 sm:px-6 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/now')}
            className="min-w-0 flex-1 flex items-center gap-3 text-start cursor-pointer py-1"
          >
            <span className="w-9 h-9 rounded-sm bg-[var(--primary-tint)] text-[var(--primary)] flex items-center justify-center font-amiri text-sm font-bold shrink-0 tabular-nums">
              {currentRecitation.surahNumber}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-amiri text-sm font-bold text-[var(--ink)] truncate">
                سورة {surahMeta?.name || currentRecitation.surahName}
              </span>
              <span className="block text-xs text-[var(--ink-2)] truncate">
                {reciterProfile.name || 'القارئ فريد حسين'}
              </span>
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <IconButton
              label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
              variant="primary"
              onClick={onTogglePlayPause}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </IconButton>

            <IconButton label="السورة التالية" variant="ghost" onClick={onNextSurah}>
              <SkipForward className="w-4 h-4" />
            </IconButton>
          </div>
        </div>
      </div>
    </div>
  );
};
