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
        hidden ? '0px' : '64px'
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
      className="pointer-events-none fixed bottom-[calc(66px+max(0.5rem,calc(var(--safe-bottom)+0.2rem))+0.5rem)] sm:bottom-[calc(64px+max(0.5rem,calc(var(--safe-bottom)+0.2rem))+0.6rem)] lg:bottom-3 inset-x-0 px-2.5 sm:px-6 lg:ps-[calc(var(--rail-width)+0.75rem)] lg:pe-3 transition-[padding-inline-start] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] z-20"
    >
      <div className="pointer-events-auto max-w-[460px] sm:max-w-[700px] lg:max-w-4xl mx-auto rounded-[20px] overflow-hidden nav-sanctuary-dock">
        <div className="h-[2px] w-full bg-[var(--surface-2)]/80 overflow-hidden" aria-hidden="true">
          <div
            ref={progressBarRef}
            className="h-full bg-gradient-to-l from-[var(--gold)] to-[var(--primary)] transition-[width] duration-200"
            style={{ width: '0%' }}
          />
        </div>

        <div className="h-14 px-3 sm:px-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigate('/now')}
            className="min-w-0 flex-1 flex items-center gap-3 text-start cursor-pointer py-1"
          >
            <span className="w-9 h-9 rounded-[12px] bg-[var(--primary-tint)] border border-[var(--line-strong)] text-[var(--primary)] flex items-center justify-center font-amiri text-sm font-bold shrink-0 tabular-nums">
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
