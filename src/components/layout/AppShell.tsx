import React, { useLayoutEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { WifiOff } from 'lucide-react';
import type { AppMakerConfig, Recitation, ReciterProfile, UserProfile } from '../../types';
import { ToastContainer } from '../../design/ui';
import { BottomNav } from './BottomNav';
import { SideRail } from './SideRail';
import { MiniPlayer } from './MiniPlayer';
import { AdhanControlBar } from '../AdhanControlBar';
import { LocalSyncFloatingBar } from '../LocalSyncFloatingBar';
import { RouteTransition } from './RouteTransition';

export interface AppShellProps {
  children: React.ReactNode;
  isOffline: boolean;
  reciterProfile: ReciterProfile;
  user: UserProfile | null;
  makerConfig: AppMakerConfig;
  hapticsEnabled: boolean;
  currentRecitation: Recitation | null;
  isPlaying: boolean;
  durationSec: number;
  onOpenAuth: () => void;
  onOpenLogout: () => void;
  onTogglePlayPause: () => void;
  onNextSurah: () => void;
}

const RAIL_STORAGE_KEY = 'fh_nav_rail_collapsed';

export const AppShell: React.FC<AppShellProps> = ({
  children,
  isOffline,
  reciterProfile,
  user,
  makerConfig,
  hapticsEnabled,
  currentRecitation,
  isPlaying,
  durationSec,
  onOpenAuth,
  onOpenLogout,
  onTogglePlayPause,
  onNextSurah,
}) => {
  const { pathname } = useLocation();
  const isReelsRoute = pathname.startsWith('/reels');

  const [railCollapsed, setRailCollapsed] = useState<boolean>(() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem(RAIL_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useLayoutEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty(
        '--rail-desktop-width',
        railCollapsed ? '98px' : '280px'
      );
    }
  }, [railCollapsed]);

  const handleToggleCollapse = () => {
    setRailCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(RAIL_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // Ignore storage write failure
      }
      return next;
    });
  };

  return (
    <div dir="rtl" className="min-h-dvh w-full max-w-full overflow-x-clip bg-[var(--canvas)] text-[var(--ink)]">
      <SideRail
        reciterProfile={reciterProfile}
        user={user}
        makerConfig={makerConfig}
        hapticsEnabled={hapticsEnabled}
        collapsed={railCollapsed}
        currentRecitation={currentRecitation}
        isPlaying={isPlaying}
        onToggleCollapse={handleToggleCollapse}
        onTogglePlayPause={onTogglePlayPause}
        onOpenAuth={onOpenAuth}
        onOpenLogout={onOpenLogout}
      />

      {/* Harmonized translucent backdrop behind the OS status bar (clock/battery/icons stay visible) */}
      {!isReelsRoute && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed top-0 inset-x-0 h-[var(--safe-top)] z-30 bg-[var(--canvas)]/92 backdrop-blur-md"
        />
      )}

      {isOffline && !isReelsRoute && (
        <div className="lg:ps-[var(--rail-width)] transition-[padding-inline-start] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pt-safe bg-[var(--warning-tint)] border-b border-[var(--line)]">
          <div className="px-4 py-2 text-center text-xs font-medium text-[var(--warning)] flex items-center justify-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>أنت تتصفح الآن دون اتصال — المصحف والأذكار والمواقيت متاحة بالكامل</span>
          </div>
        </div>
      )}

      <main className="lg:ps-[var(--rail-width)] transition-[padding-inline-start] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] min-h-dvh min-w-0 max-w-full overflow-x-clip pb-[calc(var(--bottom-chrome)+var(--miniplayer-height)+var(--safe-bottom)+1.75rem)] lg:pb-[calc(var(--miniplayer-height)+1.75rem)]">
        <RouteTransition>{children}</RouteTransition>
      </main>

      {!isReelsRoute && (
        <MiniPlayer
          currentRecitation={currentRecitation}
          reciterProfile={reciterProfile}
          isPlaying={isPlaying}
          durationSec={durationSec}
          onTogglePlayPause={onTogglePlayPause}
          onNextSurah={onNextSurah}
        />
      )}

      <BottomNav
        hapticsEnabled={hapticsEnabled}
        isPlaying={isPlaying}
        hasActiveTrack={Boolean(currentRecitation)}
      />
      <LocalSyncFloatingBar />
      <AdhanControlBar />
      <ToastContainer />
    </div>
  );
};
