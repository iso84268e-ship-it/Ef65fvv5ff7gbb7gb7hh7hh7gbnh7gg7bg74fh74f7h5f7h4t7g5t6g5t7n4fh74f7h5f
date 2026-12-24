import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { BookOpen, Clock, Compass, Film, Home, Menu } from 'lucide-react';
import { triggerHaptic } from '../../platform';

export interface BottomNavProps {
  hapticsEnabled?: boolean;
  isPlaying?: boolean;
  hasActiveTrack?: boolean;
}

export const PRIMARY_NAV_ROUTES = [
  {
    to: '/',
    label: 'الرئيسية',
    Icon: Home,
    match: (path: string) => path === '/' || path === '/now',
  },
  {
    to: '/quran',
    label: 'المصحف',
    Icon: BookOpen,
    match: (path: string) => path.startsWith('/quran') || path.startsWith('/read'),
  },
  {
    to: '/reels',
    label: 'مِشكاة',
    Icon: Film,
    match: (path: string) => path.startsWith('/reels'),
  },
  {
    to: '/prayer',
    label: 'المواقيت',
    Icon: Clock,
    match: (path: string) => path.startsWith('/prayer'),
  },
  {
    to: '/azkar',
    label: 'الأذكار',
    Icon: Compass,
    match: (path: string) => path.startsWith('/azkar'),
  },
  {
    to: '/more',
    label: 'المزيد',
    Icon: Menu,
    match: (path: string) =>
      path.startsWith('/more') ||
      path.startsWith('/settings') ||
      path.startsWith('/tasbeeh') ||
      path.startsWith('/about') ||
      path.startsWith('/studio') ||
      path.startsWith('/owner'),
  },
] as const;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  hapticsEnabled = true,
  isPlaying = false,
  hasActiveTrack = false,
}) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isReels = pathname.startsWith('/reels');

  const activeIndex = useMemo(() => {
    const idx = PRIMARY_NAV_ROUTES.findIndex((r) => r.match(pathname));
    return idx >= 0 ? idx : 0;
  }, [pathname]);

  const navRef = useRef<HTMLElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const lensRef = useRef<HTMLDivElement | null>(null);
  const sheenRef = useRef<HTMLDivElement | null>(null);

  const [ready, setReady] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);

  // Spring physics state (strictly physical left:0 coords to survive Tailwind v4 RTL flipping)
  const targetRef = useRef({ x: 0, w: 0 });
  const currentRef = useRef({ x: 0, w: 0 });
  const velRef = useRef({ x: 0, w: 0 });
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef(0);
  const measuredRef = useRef(false);

  // Drag / thumb-scrubbing state
  const pointerStateRef = useRef<{
    id: number | null;
    startX: number;
    dragging: boolean;
    lastTabIdx: number;
  }>({
    id: null,
    startX: 0,
    dragging: false,
    lastTabIdx: activeIndex,
  });
  const suppressClickRef = useRef(false);

  const visualActiveIndex = scrubIndex !== null ? scrubIndex : activeIndex;

  const paintLens = useCallback((x: number, w: number, stretch = 0) => {
    const el = lensRef.current;
    if (!el || w <= 0) return;
    const scaleX = 1 + Math.min(0.085, Math.abs(stretch));
    const scaleY = 1 - Math.min(0.045, Math.abs(stretch) * 0.48);
    el.style.width = `${w}px`;
    el.style.transform = `translate3d(${x}px, 0, 0) scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`;
  }, []);

  const stopAnim = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const startSpring = useCallback(() => {
    if (prefersReducedMotion()) {
      stopAnim();
      currentRef.current.x = targetRef.current.x;
      currentRef.current.w = targetRef.current.w;
      velRef.current.x = 0;
      velRef.current.w = 0;
      paintLens(targetRef.current.x, targetRef.current.w, 0);
      return;
    }

    if (rafRef.current !== null) return;
    lastFrameRef.current = performance.now();

    const stiffness = 360;
    const damping = 30;
    const mass = 0.85;

    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastFrameRef.current) / 1000));
      lastFrameRef.current = now;

      const dx = currentRef.current.x - targetRef.current.x;
      const dw = currentRef.current.w - targetRef.current.w;

      velRef.current.x += ((-stiffness * dx - damping * velRef.current.x) / mass) * dt;
      velRef.current.w += ((-stiffness * dw - damping * velRef.current.w) / mass) * dt;

      currentRef.current.x += velRef.current.x * dt;
      currentRef.current.w += velRef.current.w * dt;

      const speedStretch = Math.min(0.08, Math.abs(velRef.current.x) * 0.00012);
      paintLens(currentRef.current.x, currentRef.current.w, speedStretch);

      const settled =
        Math.abs(currentRef.current.x - targetRef.current.x) < 0.15 &&
        Math.abs(currentRef.current.w - targetRef.current.w) < 0.15 &&
        Math.abs(velRef.current.x) < 0.8;

      if (settled) {
        currentRef.current.x = targetRef.current.x;
        currentRef.current.w = targetRef.current.w;
        velRef.current.x = 0;
        velRef.current.w = 0;
        paintLens(targetRef.current.x, targetRef.current.w, 0);
        rafRef.current = null;
        return;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [paintLens, stopAnim]);

  const measureTabBounds = useCallback((idx: number) => {
    const trackEl = trackRef.current;
    const tabEl = tabRefs.current[idx];
    if (!trackEl || !tabEl) return null;
    const trackRect = trackEl.getBoundingClientRect();
    const tabRect = tabEl.getBoundingClientRect();
    if (trackRect.width <= 0 || tabRect.width <= 0) return null;
    return {
      x: tabRect.left - trackRect.left,
      w: tabRect.width,
    };
  }, []);

  const syncToIndex = useCallback(
    (idx: number, snap: boolean) => {
      const bounds = measureTabBounds(idx);
      if (!bounds) return;
      targetRef.current = bounds;
      if (snap || !measuredRef.current) {
        stopAnim();
        measuredRef.current = true;
        currentRef.current = { ...bounds };
        velRef.current = { x: 0, w: 0 };
        paintLens(bounds.x, bounds.w, 0);
        setReady(true);
      } else {
        setReady(true);
        startSpring();
      }
    },
    [measureTabBounds, paintLens, startSpring, stopAnim]
  );

  useEffect(() => {
    const sheenEl = sheenRef.current;
    if (!sheenEl) return;
    if (hoveredIndex === null || hoveredIndex === visualActiveIndex || scrubIndex !== null) {
      sheenEl.style.opacity = '0';
      return;
    }
    const bounds = measureTabBounds(hoveredIndex);
    if (!bounds) return;
    sheenEl.style.width = `${bounds.w}px`;
    sheenEl.style.transform = `translate3d(${bounds.x}px, 0, 0)`;
    sheenEl.style.opacity = '1';
  }, [hoveredIndex, measureTabBounds, scrubIndex, visualActiveIndex]);

  useLayoutEffect(() => {
    syncToIndex(activeIndex, !measuredRef.current);
  }, [activeIndex, syncToIndex]);

  useEffect(() => {
    const trackEl = trackRef.current;
    if (!trackEl) return undefined;

    const ro = new ResizeObserver(() => {
      syncToIndex(scrubIndex !== null ? scrubIndex : activeIndex, true);
    });
    ro.observe(trackEl);

    return () => {
      ro.disconnect();
      stopAnim();
    };
  }, [activeIndex, scrubIndex, stopAnim, syncToIndex]);

  const findTabIndexAtClientX = useCallback((clientX: number): number => {
    let closestIdx = 0;
    let minDist = Number.POSITIVE_INFINITY;
    tabRefs.current.forEach((el, idx) => {
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const center = rect.left + rect.width / 2;
      const dist = Math.abs(clientX - center);
      if (dist < minDist) {
        minDist = dist;
        closestIdx = idx;
      }
    });
    return closestIdx;
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointerStateRef.current = {
      id: e.pointerId,
      startX: e.clientX,
      dragging: false,
      lastTabIdx: activeIndex,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = pointerStateRef.current;
    if (st.id !== e.pointerId) return;

    const dist = Math.abs(e.clientX - st.startX);
    if (!st.dragging && dist > 10) {
      st.dragging = true;
      suppressClickRef.current = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unavailable
      }
    }

    if (!st.dragging) return;

    const idx = findTabIndexAtClientX(e.clientX);
    if (idx !== st.lastTabIdx) {
      st.lastTabIdx = idx;
      setScrubIndex(idx);
      syncToIndex(idx, false);
      triggerHaptic('light', hapticsEnabled);
    }
  };

  const finishScrub = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const st = pointerStateRef.current;
    if (st.id !== e.pointerId) return;

    const wasDragging = st.dragging;
    const targetIdx = st.lastTabIdx;

    pointerStateRef.current = {
      id: null,
      startX: 0,
      dragging: false,
      lastTabIdx: activeIndex,
    };

    if (!wasDragging) return;

    setScrubIndex(null);
    if (!cancelled && targetIdx !== activeIndex) {
      navigate(PRIMARY_NAV_ROUTES[targetIdx].to);
      triggerHaptic('medium', hapticsEnabled);
    } else {
      syncToIndex(activeIndex, false);
    }

    window.setTimeout(() => {
      suppressClickRef.current = false;
    }, 60);
  };

  const isScrubbing = scrubIndex !== null;

  return (
    <div className="lg:hidden pointer-events-none fixed bottom-0 inset-x-0 z-30 px-2.5 sm:px-6 pb-[max(0.5rem,calc(var(--safe-bottom)+0.2rem))]">
      <nav
        ref={navRef}
        aria-label="التنقل الرئيسي"
        data-reels={isReels ? 'true' : undefined}
        data-scrubbing={isScrubbing ? 'true' : undefined}
        className={`pointer-events-auto relative mx-auto w-full max-w-[460px] sm:max-w-[700px] h-[66px] sm:h-[64px] rounded-[24px] sm:rounded-[28px] select-none transition-colors duration-300 ${
          isReels ? 'nav-sanctuary-dock-reels' : 'nav-sanctuary-dock'
        }`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-0 inset-x-6 h-px rounded-full ${
            isReels
              ? 'bg-gradient-to-r from-transparent via-[#F3DC99]/40 to-transparent'
              : 'bg-gradient-to-r from-transparent via-white/55 dark:via-[#F3DC99]/30 to-transparent'
          }`}
        />

        <span
          aria-hidden="true"
          className={`hidden sm:block pointer-events-none absolute top-1/2 start-2.5 -translate-y-1/2 w-1.5 h-1.5 rotate-45 ${
            isReels ? 'bg-[#E5BF69]/45' : 'bg-[var(--gold)]/40'
          }`}
        />
        <span
          aria-hidden="true"
          className={`hidden sm:block pointer-events-none absolute top-1/2 end-2.5 -translate-y-1/2 w-1.5 h-1.5 rotate-45 ${
            isReels ? 'bg-[#E5BF69]/45' : 'bg-[var(--gold)]/40'
          }`}
        />

        <div
          ref={trackRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => finishScrub(e, false)}
          onPointerCancel={(e) => finishScrub(e, true)}
          onPointerLeave={() => setHoveredIndex(null)}
          className="relative h-full p-[5px] sm:px-5 sm:py-[6px] touch-pan-y"
        >
          <div dir="ltr" aria-hidden="true" className="pointer-events-none absolute inset-y-[5px] sm:inset-y-[6px] inset-x-0">
            <div
              ref={sheenRef}
              className={`absolute top-0 bottom-0 rounded-[19px] sm:rounded-[22px] transition-opacity duration-200 ${
                isReels ? 'bg-white/[0.07]' : 'bg-[var(--primary-tint)]/65'
              }`}
              style={{
                left: 0,
                right: 'auto',
                opacity: 0,
              }}
            />

            <div
              ref={lensRef}
              className={`absolute top-0 bottom-0 rounded-[19px] sm:rounded-[22px] will-change-transform origin-center ${
                isReels ? 'nav-sanctuary-lens-reels' : 'nav-sanctuary-lens'
              } ${isScrubbing ? 'nav-sanctuary-lens-lifting' : ''}`}
              style={{
                left: 0,
                right: 'auto',
                opacity: ready ? 1 : 0,
                transition: 'opacity 180ms ease, box-shadow 220ms ease',
              }}
            >
              <span
                className={`absolute top-0 inset-x-3 sm:inset-x-4 h-[1.5px] rounded-full ${
                  isReels
                    ? 'bg-gradient-to-r from-transparent via-[#F5DF9F] to-transparent'
                    : 'bg-gradient-to-r from-transparent via-[var(--gold-soft)] to-transparent'
                }`}
              />
              <span
                className={`absolute bottom-[3px] left-1/2 -translate-x-1/2 w-[3.5px] h-[3.5px] rotate-45 ${
                  isReels ? 'bg-[#F3DC99]' : 'bg-[var(--gold-soft)]'
                }`}
              />
            </div>
          </div>

          <div className="relative z-10 grid grid-cols-6 h-full items-stretch">
            {PRIMARY_NAV_ROUTES.map(({ to, label, Icon }, idx) => {
              const isActive = idx === visualActiveIndex;
              const showLiveEq = isPlaying && hasActiveTrack && to === '/';

              return (
                <NavLink
                  key={to}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  to={to}
                  draggable={false}
                  onPointerEnter={() => setHoveredIndex(idx)}
                  onClick={(e) => {
                    if (suppressClickRef.current) {
                      e.preventDefault();
                      return;
                    }
                    triggerHaptic('light', hapticsEnabled);
                  }}
                  aria-current={idx === activeIndex ? 'page' : undefined}
                  aria-label={label}
                  className={`group relative min-w-0 min-h-[48px] h-full flex flex-col sm:flex-row items-center justify-center gap-[3px] sm:gap-2 px-0.5 sm:px-2 rounded-[19px] sm:rounded-[22px] transition-transform duration-150 active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-offset-[-2px] ${
                    isReels
                      ? 'focus-visible:outline-[#F3DC99]'
                      : 'focus-visible:outline-[var(--primary)]'
                  }`}
                >
                  <span className="relative flex items-center justify-center shrink-0">
                    <Icon
                      className={`w-[19px] h-[19px] sm:w-[18px] sm:h-[18px] transition-all duration-250 ${
                        isActive
                          ? isReels
                            ? 'text-[#071410] -translate-y-[1px] sm:translate-y-0 scale-[1.06]'
                            : 'text-[var(--on-primary)] -translate-y-[1px] sm:translate-y-0 scale-[1.06]'
                          : isReels
                            ? 'text-white/74 group-hover:text-white'
                            : 'text-[var(--ink-2)] group-hover:text-[var(--ink)]'
                      }`}
                      strokeWidth={isActive ? 2.25 : 1.75}
                    />

                    {showLiveEq && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1.5 -end-2.5 flex items-end gap-[1.5px] h-[9px]"
                      >
                        <span
                          className={`w-[2px] rounded-full nav-eq-bar-1 ${
                            isActive
                              ? isReels
                                ? 'bg-[#071410]'
                                : 'bg-[var(--gold-soft)]'
                              : isReels
                                ? 'bg-[#F3DC99]'
                                : 'bg-[var(--gold)]'
                          }`}
                        />
                        <span
                          className={`w-[2px] rounded-full nav-eq-bar-2 ${
                            isActive
                              ? isReels
                                ? 'bg-[#071410]'
                                : 'bg-[var(--gold-soft)]'
                              : isReels
                                ? 'bg-[#F3DC99]'
                                : 'bg-[var(--gold)]'
                          }`}
                        />
                        <span
                          className={`w-[2px] rounded-full nav-eq-bar-3 ${
                            isActive
                              ? isReels
                                ? 'bg-[#071410]'
                                : 'bg-[var(--gold-soft)]'
                              : isReels
                                ? 'bg-[#F3DC99]'
                                : 'bg-[var(--gold)]'
                          }`}
                        />
                      </span>
                    )}
                  </span>

                  <span
                    className={`text-[11px] sm:text-[13px] leading-none whitespace-nowrap tracking-[-0.01em] transition-all duration-200 max-w-full ${
                      isActive
                        ? isReels
                          ? 'text-[#071410] font-bold -translate-y-[0.5px] sm:translate-y-0'
                          : 'text-[var(--on-primary)] font-bold -translate-y-[0.5px] sm:translate-y-0'
                        : isReels
                          ? 'text-white/76 font-medium group-hover:text-white'
                          : 'text-[var(--ink-2)] font-medium group-hover:text-[var(--ink)]'
                    }`}
                  >
                    {label}
                  </span>
                </NavLink>
              );
            })}
          </div>
        </div>
      </nav>
    </div>
  );
};
