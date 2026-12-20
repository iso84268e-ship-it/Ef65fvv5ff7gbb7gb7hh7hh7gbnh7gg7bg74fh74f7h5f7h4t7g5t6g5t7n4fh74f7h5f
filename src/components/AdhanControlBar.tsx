import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Bell,
  Clock,
  GripHorizontal,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { adhanEngine, type AdhanPlaybackState } from '../services/adhanEngine';
import { scheduleSnoozedAdhanNotification } from '../services/notificationPlanner';
import { resolveActiveAdhanVoice } from '../data/adhanVoices';
import { formatArabicClock } from '../utils/arabicNumbers';
import { Button, IconButton } from '../design/ui';
import { usePlayerStore, useUiStore, useUserDataStore } from '../stores';

const POS_STORAGE_KEY = 'fareed_adhan_bar_pos_v1';
const COMPACT_STORAGE_KEY = 'fareed_adhan_bar_compact_v1';

interface DragPos {
  x: number;
  y: number;
}

function readSavedPos(): DragPos | null {
  try {
    const raw = window.localStorage.getItem(POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DragPos>;
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number' && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function savePos(pos: DragPos | null): void {
  try {
    if (pos) window.localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos));
    else window.localStorage.removeItem(POS_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

function readCompact(): boolean {
  try {
    return window.localStorage.getItem(COMPACT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function clampToViewport(x: number, y: number, width: number, height: number): DragPos {
  const margin = 8;
  const maxX = Math.max(margin, window.innerWidth - width - margin);
  const maxY = Math.max(margin, window.innerHeight - height - margin);
  return {
    x: Math.round(Math.min(maxX, Math.max(margin, x))),
    y: Math.round(Math.min(maxY, Math.max(margin, y))),
  };
}

function getDefaultPos(width: number): DragPos {
  const isDesktop = window.innerWidth >= 1024;
  // On desktop RTL, keep clear of the 256px (16rem) start-side rail
  const usableWidth = isDesktop ? window.innerWidth - 256 : window.innerWidth;
  const x = isDesktop ? Math.max(12, (usableWidth - width) / 2) : (window.innerWidth - width) / 2;
  return { x: Math.round(x), y: 16 };
}

export const AdhanControlBar: React.FC = () => {
  const navigate = useNavigate();
  const adhanVoices = usePlayerStore((s) => s.adhanVoices);
  const setSelectedAdhanVoiceId = usePlayerStore((s) => s.setSelectedAdhanVoiceId);
  const showToast = useUiStore((s) => s.showToast);
  const digitsMode = useUserDataStore((s) => s.settings.digitsMode);

  const [state, setState] = useState<AdhanPlaybackState>(() => adhanEngine.getState());
  const [snoozing, setSnoozing] = useState(false);
  const [compact, setCompact] = useState<boolean>(readCompact);
  const [isDragging, setIsDragging] = useState(false);
  const [hasCustomPos, setHasCustomPos] = useState<boolean>(() => readSavedPos() !== null);

  const barRef = useRef<HTMLDivElement | null>(null);
  const posRef = useRef<DragPos | null>(readSavedPos());
  const dragStateRef = useRef<{
    pointerId: number;
    startPointerX: number;
    startPointerY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  useEffect(() => {
    return adhanEngine.subscribe(setState);
  }, []);

  const applyTransform = useCallback((nextPos: DragPos) => {
    const el = barRef.current;
    if (!el) return;
    el.style.transform = `translate3d(${nextPos.x}px, ${nextPos.y}px, 0)`;
  }, []);

  const positionAndClamp = useCallback(() => {
    const el = barRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const w = rect.width || Math.min(window.innerWidth - 24, 520);
    const h = rect.height || 120;
    const base = posRef.current ?? getDefaultPos(w);
    const clamped = clampToViewport(base.x, base.y, w, h);
    posRef.current = clamped;
    applyTransform(clamped);
  }, [applyTransform]);

  // Keep bar properly positioned on open, compact toggle, and viewport resize
  useLayoutEffect(() => {
    if (!state.visible || !state.voice) return;
    positionAndClamp();
  }, [state.visible, state.voice, compact, state.error, positionAndClamp]);

  useEffect(() => {
    if (!state.visible) return undefined;
    const onResize = () => positionAndClamp();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, [state.visible, positionAndClamp]);

  const handleToggleCompact = () => {
    setCompact((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COMPACT_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleResetPosition = () => {
    posRef.current = null;
    savePos(null);
    setHasCustomPos(false);
    positionAndClamp();
  };

  const handleDragStart = (e: React.PointerEvent<HTMLElement>) => {
    // Only drag with primary mouse button or touch/pen
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Ignore drags initiated directly on interactive buttons/inputs inside the header
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, a, select, [data-no-drag="true"]')) return;

    const el = barRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const current = posRef.current ?? { x: rect.left, y: rect.top };

    dragStateRef.current = {
      pointerId: e.pointerId,
      startPointerX: e.clientX,
      startPointerY: e.clientY,
      originX: current.x,
      originY: current.y,
      moved: false,
    };
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unavailable
    }
  };

  const handleDragMove = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragStateRef.current;
    const el = barRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !el) return;
    e.preventDefault();
    const dx = e.clientX - drag.startPointerX;
    const dy = e.clientY - drag.startPointerY;
    if (!drag.moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
      drag.moved = true;
    }
    const rect = el.getBoundingClientRect();
    const rawX = drag.originX + dx;
    const rawY = drag.originY + dy;
    const clamped = clampToViewport(rawX, rawY, rect.width, rect.height);
    posRef.current = clamped;
    applyTransform(clamped);
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (drag.moved && posRef.current) {
      savePos(posRef.current);
      setHasCustomPos(true);
    }
  };

  const handleKeyNudge = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const step = e.shiftKey ? 40 : 16;
    const el = barRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cur = posRef.current ?? { x: rect.left, y: rect.top };
    let dx = 0;
    let dy = 0;
    if (e.key === 'ArrowLeft') dx = -step;
    else if (e.key === 'ArrowRight') dx = step;
    else if (e.key === 'ArrowUp') dy = -step;
    else if (e.key === 'ArrowDown') dy = step;
    else if (e.key === 'Home') {
      e.preventDefault();
      handleResetPosition();
      return;
    } else {
      return;
    }
    e.preventDefault();
    const clamped = clampToViewport(cur.x + dx, cur.y + dy, rect.width, rect.height);
    posRef.current = clamped;
    applyTransform(clamped);
    savePos(clamped);
    setHasCustomPos(true);
  };

  const handleSnooze = async () => {
    setSnoozing(true);
    try {
      const label = state.label || 'حان وقت الأذان';
      const res = await scheduleSnoozedAdhanNotification(label, 5, () => {
        const active = resolveActiveAdhanVoice(usePlayerStore.getState().adhanVoices);
        void adhanEngine.playAdhan(active, { label: `تذكير: ${label}` });
      });
      if (res.ok) {
        adhanEngine.stop();
        showToast(res.message, 'success');
      } else {
        showToast(res.message, 'warning');
      }
    } finally {
      setSnoozing(false);
    }
  };

  const handleNextMuezzin = () => {
    const enabled = adhanVoices.filter((v) => v.enabled !== false);
    if (enabled.length < 2) {
      navigate('/prayer');
      return;
    }
    const idx = enabled.findIndex((v) => v.id === state.voice?.id);
    const next = enabled[(idx + 1) % enabled.length];
    setSelectedAdhanVoiceId(next.id);
    void adhanEngine.playAdhan(next, {
      label: state.label,
      isTest: state.isTest,
    });
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const target = Number(e.target.value);
    if (Number.isFinite(target)) {
      adhanEngine.seek(target);
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const target = Number(e.target.value);
    if (Number.isFinite(target)) {
      adhanEngine.setVolume(target);
    }
  };

  if (!state.visible || !state.voice) return null;

  const progressPct =
    state.durationSec > 0 ? Math.min(100, Math.max(0, (state.currentTimeSec / state.durationSec) * 100)) : 0;

  return (
    <div
      ref={barRef}
      dir="rtl"
      role="region"
      aria-label="التحكم في الأذان"
      style={{
        top: 0,
        left: 0,
        right: 'auto',
        width: compact ? 'min(calc(100vw - 16px), 340px)' : 'min(calc(100vw - 16px), 520px)',
      }}
      className={`fixed z-50 rounded-md bg-[var(--glass)] backdrop-blur-xl border border-[var(--line-strong)] shadow-[var(--shadow-lg)] select-none will-change-transform ${
        isDragging ? 'ring-2 ring-[var(--primary)] cursor-grabbing' : ''
      } ${compact ? 'p-2.5' : 'p-3.5 space-y-2.5'}`}
    >
      {/* Draggable Header Strip (touch + mouse + keyboard arrow nudging) */}
      <div
        onPointerDown={handleDragStart}
        onPointerMove={handleDragMove}
        onPointerUp={handleDragEnd}
        onPointerCancel={handleDragEnd}
        onDoubleClick={(e) => {
          const target = e.target as HTMLElement | null;
          if (!target?.closest('button, input, a')) {
            handleResetPosition();
          }
        }}
        className={`flex items-center justify-between gap-2 touch-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-full bg-[var(--primary-tint)] border border-[var(--line-strong)] text-[var(--primary)] flex items-center justify-center shrink-0">
            <Bell className={`w-5 h-5 ${state.isPlaying ? 'text-[var(--primary)]' : 'text-[var(--ink-2)]'}`} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3 className="font-amiri text-base font-bold text-[var(--ink)] truncate">
                {state.label}
              </h3>
              {state.isTest && (
                <span className="text-xs font-semibold text-[var(--gold)] shrink-0">
                  · تجربة
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--ink-2)] truncate">
              {state.voice.name}
              {!compact && state.voice.location ? ` · ${state.voice.location}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          {compact && (
            <IconButton
              label={state.isPlaying || state.isLoading ? 'إيقاف مؤقت' : 'تشغيل'}
              variant="primary"
              onClick={() => adhanEngine.togglePlayPause()}
            >
              {state.isLoading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : state.isPlaying ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4" />
              )}
            </IconButton>
          )}

          {/* Explicit accessible drag handle for keyboard nudging & clear visual affordance */}
          <button
            type="button"
            data-no-drag="true"
            onPointerDown={(e) => {
              e.stopPropagation();
              const el = barRef.current;
              if (!el) return;
              const rect = el.getBoundingClientRect();
              const current = posRef.current ?? { x: rect.left, y: rect.top };
              dragStateRef.current = {
                pointerId: e.pointerId,
                startPointerX: e.clientX,
                startPointerY: e.clientY,
                originX: current.x,
                originY: current.y,
                moved: false,
              };
              setIsDragging(true);
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
            }}
            onPointerMove={handleDragMove}
            onPointerUp={handleDragEnd}
            onPointerCancel={handleDragEnd}
            onKeyDown={handleKeyNudge}
            aria-label="اسحب لتحريك الشريط أو استخدم الأسهم"
            title="اسحب للتحريك (مرتين لإعادة الموضع)"
            className="w-9 h-9 rounded-sm text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--surface-2)] flex items-center justify-center touch-none cursor-grab active:cursor-grabbing shrink-0"
          >
            <GripHorizontal className="w-4 h-4" />
          </button>

          {hasCustomPos && (
            <IconButton
              label="إعادة الموضع الافتراضي"
              variant="ghost"
              onClick={handleResetPosition}
              className="text-[var(--ink-2)] shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </IconButton>
          )}

          <IconButton
            label={compact ? 'توسيع شريط الأذان' : 'تصغير شريط الأذان'}
            variant="ghost"
            onClick={handleToggleCompact}
            className="text-[var(--ink-2)] shrink-0"
          >
            {compact ? <Maximize2 className="w-4 h-4" /> : <Minimize2 className="w-4 h-4" />}
          </IconButton>

          <IconButton
            label="إيقاف وإغلاق الأذان"
            variant="ghost"
            onClick={() => adhanEngine.stop()}
            className="text-[var(--danger)] shrink-0"
          >
            <Square className="w-4 h-4 fill-current" />
          </IconButton>
        </div>
      </div>

      {/* Live progress bar (also visible as slim bar when compact) */}
      {compact ? (
        <div className="mt-2 h-1 w-full rounded-full bg-[var(--surface-2)] overflow-hidden" aria-hidden="true">
          <div
            className="h-full bg-[var(--primary)] transition-[width] duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      ) : (
        <>
          {state.error && (
            <p className="text-xs font-semibold text-[var(--warning)] bg-[var(--warning-tint)] rounded-sm px-3 py-1.5 leading-relaxed">
              {state.error}
            </p>
          )}

          {/* Scrubbable progress & elapsed/total clock */}
          <div className="space-y-1">
            <div className="relative h-5 flex items-center">
              <div className="w-full h-1.5 rounded-full bg-[var(--surface-2)] overflow-hidden">
                <div
                  className="h-full bg-[var(--primary)] transition-[width] duration-150"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              {state.durationSec > 0 && (
                <input
                  type="range"
                  min={0}
                  max={state.durationSec}
                  step={0.1}
                  value={Math.min(state.durationSec, state.currentTimeSec)}
                  onChange={handleSeek}
                  aria-label="تقديم أو تأخير صوت الأذان"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              )}
            </div>
            <div className="flex items-center justify-between text-xs text-[var(--ink-2)] tabular-nums">
              <span>{formatArabicClock(state.currentTimeSec, digitsMode)}</span>
              <span>{state.durationSec > 0 ? formatArabicClock(state.durationSec, digitsMode) : '--:--'}</span>
            </div>
          </div>

          {/* Primary Actions Row */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              icon={
                state.isLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : state.isPlaying ? (
                  <Pause className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4" />
                )
              }
              onClick={() => adhanEngine.togglePlayPause()}
            >
              {state.isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
            </Button>

            <Button
              size="sm"
              variant="danger"
              icon={<Square className="w-3.5 h-3.5 fill-current" />}
              onClick={() => adhanEngine.stop()}
            >
              إيقاف الأذان
            </Button>

            <Button
              size="sm"
              variant="secondary"
              icon={state.isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              onClick={() => adhanEngine.toggleMute()}
            >
              {state.isMuted ? 'إلغاء الكتم' : 'كتم'}
            </Button>

            <Button
              size="sm"
              variant="secondary"
              loading={snoozing}
              icon={<Clock className="w-4 h-4" />}
              onClick={handleSnooze}
            >
              تأجيل ٥ د
            </Button>

            <Button
              size="sm"
              variant="ghost"
              icon={<SkipForward className="w-4 h-4" />}
              onClick={handleNextMuezzin}
            >
              مؤذن آخر
            </Button>
          </div>

          {/* Compact Volume Control */}
          <div className="flex items-center gap-2.5 pt-0.5">
            <Volume2 className="w-4 h-4 text-[var(--ink-2)] shrink-0" aria-hidden="true" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={state.isMuted ? 0 : state.volume}
              onChange={handleVolumeChange}
              aria-label="مستوى صوت الأذان"
              className="flex-1 h-1.5 accent-[var(--primary)] cursor-pointer"
            />
            <span className="text-xs text-[var(--ink-2)] tabular-nums w-9 text-end">
              {Math.round((state.isMuted ? 0 : state.volume) * 100)}%
            </span>
          </div>
        </>
      )}
    </div>
  );
};
