import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { BookOpen, Clock, Compass, Film, Home, Menu } from 'lucide-react';
import { triggerHaptic } from '../../platform';
import { buildCradleGlowArc, buildNotchedBarPath } from './navGeometry';

export interface BottomNavProps {
  hapticsEnabled?: boolean;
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

const BAR_HEIGHT = 66;
const CORNER_RADIUS = 18;
const MEDALLION_SIZE = 46; // 23px radius pure circular bezel (no boxy corners)
const MEDALLION_CENTER_Y = -4; // lifted 4px above the bar top line
const CRADLE_RADIUS = 29; // uniform 6px transparent moat hugging the circular bezel
const SHOULDER_SPAN = 40;

const ASTROLABE_TICKS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function supportsCssClipPath(): boolean {
  if (typeof window === 'undefined' || !window.CSS?.supports) return false;
  return (
    window.CSS.supports('clip-path', "path('M 0 0 L 1 0')") ||
    window.CSS.supports('-webkit-clip-path', "path('M 0 0 L 1 0')")
  );
}

export const BottomNav: React.FC<BottomNavProps> = ({ hapticsEnabled = true }) => {
  const { pathname } = useLocation();

  const activeIndex = useMemo(() => {
    const idx = PRIMARY_NAV_ROUTES.findIndex((r) => r.match(pathname));
    return idx >= 0 ? idx : 0;
  }, [pathname]);

  const activeRoute = PRIMARY_NAV_ROUTES[activeIndex];
  const ActiveIcon = activeRoute.Icon;

  const navRef = useRef<HTMLElement | null>(null);
  const tabRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const clipGlassRef = useRef<HTMLDivElement | null>(null);
  const svgFillRef = useRef<SVGPathElement | null>(null);
  const svgStrokeRef = useRef<SVGPathElement | null>(null);
  const svgGlowRef = useRef<SVGPathElement | null>(null);
  const medallionRef = useRef<HTMLDivElement | null>(null);
  const twistRef = useRef<HTMLDivElement | null>(null);
  const canClipRef = useRef<boolean>(false);

  const [navWidth, setNavWidth] = useState(0);
  const targetXRef = useRef(0);
  const currentXRef = useRef(0);
  const velocityRef = useRef(0);
  const twistAngleRef = useRef(0);
  const prevIndexRef = useRef(activeIndex);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number>(0);
  const barWidthRef = useRef(0);

  useEffect(() => {
    canClipRef.current = supportsCssClipPath();
  }, []);

  const paintGeometry = (cx: number, width: number, arcLift = 0) => {
    if (width <= 0) return;
    const minCx = CRADLE_RADIUS + 1.5;
    const maxCx = Math.max(minCx, width - CRADLE_RADIUS - 1.5);
    const clampedCx = Math.max(minCx, Math.min(maxCx, cx));

    const barPath = buildNotchedBarPath({
      width,
      height: BAR_HEIGHT,
      cornerRadius: CORNER_RADIUS,
      notchCenterX: clampedCx,
      medallionCenterY: MEDALLION_CENTER_Y,
      cradleRadius: CRADLE_RADIUS,
      shoulderSpan: SHOULDER_SPAN,
    });

    const glowPath = buildCradleGlowArc({
      notchCenterX: clampedCx,
      width,
      medallionCenterY: MEDALLION_CENTER_Y,
      cradleRadius: CRADLE_RADIUS,
      arcStartDeg: 144,
      arcEndDeg: 36,
    });

    if (clipGlassRef.current && canClipRef.current) {
      clipGlassRef.current.style.clipPath = `path('${barPath}')`;
      clipGlassRef.current.style.setProperty('-webkit-clip-path', `path('${barPath}')`);
    }
    if (svgFillRef.current) svgFillRef.current.setAttribute('d', barPath);
    if (svgStrokeRef.current) svgStrokeRef.current.setAttribute('d', barPath);
    if (svgGlowRef.current) svgGlowRef.current.setAttribute('d', glowPath);

    if (medallionRef.current) {
      // Physical x offset from left: 0 (anchored explicitly with inline left:0, NOT Tailwind start-0
      // because Tailwind v4 emits :lang(ar) { right: 0 } even inside dir="ltr"!)
      const tx = clampedCx - MEDALLION_SIZE / 2;
      medallionRef.current.style.transform = `translate3d(${tx}px, ${arcLift}px, 0)`;
    }
  };

  const stopAnim = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  const startSpringToTarget = () => {
    if (prefersReducedMotion()) {
      stopAnim();
      currentXRef.current = targetXRef.current;
      velocityRef.current = 0;
      paintGeometry(currentXRef.current, barWidthRef.current, 0);
      return;
    }

    if (rafRef.current !== null) return;
    lastFrameRef.current = performance.now();

    const stiffness = 290;
    const damping = 27;
    const mass = 0.84;

    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - lastFrameRef.current) / 1000));
      lastFrameRef.current = now;

      const target = targetXRef.current;
      const current = currentXRef.current;
      const displacement = current - target;
      const springForce = -stiffness * displacement;
      const dampingForce = -damping * velocityRef.current;
      const accel = (springForce + dampingForce) / mass;

      velocityRef.current += accel * dt;
      currentXRef.current += velocityRef.current * dt;

      // Subtle floating hover lift proportional to horizontal travel speed
      const lift = -Math.min(4, Math.abs(velocityRef.current) * 0.005);
      paintGeometry(currentXRef.current, barWidthRef.current, lift);

      const settled =
        Math.abs(currentXRef.current - target) < 0.15 && Math.abs(velocityRef.current) < 0.8;
      if (settled) {
        currentXRef.current = target;
        velocityRef.current = 0;
        paintGeometry(target, barWidthRef.current, 0);
        rafRef.current = null;
        return;
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  const measureActiveCenter = (snap: boolean) => {
    const navEl = navRef.current;
    const tabEl = tabRefs.current[activeIndex];
    if (!navEl || !tabEl) return;

    const navRect = navEl.getBoundingClientRect();
    const tabRect = tabEl.getBoundingClientRect();
    if (navRect.width <= 0) return;

    const width = Math.round(navRect.width * 100) / 100;
    const cx = tabRect.left - navRect.left + tabRect.width / 2;

    const firstMeasure = barWidthRef.current === 0;
    barWidthRef.current = width;
    if (Math.abs(width - navWidth) > 0.5) {
      setNavWidth(width);
    }

    targetXRef.current = cx;
    if (snap || firstMeasure) {
      stopAnim();
      currentXRef.current = cx;
      velocityRef.current = 0;
      paintGeometry(cx, width, 0);
    } else {
      startSpringToTarget();
    }
  };

  // Measure immediately on mount and whenever activeIndex changes
  useLayoutEffect(() => {
    const prevIdx = prevIndexRef.current;
    const changed = prevIdx !== activeIndex;
    prevIndexRef.current = activeIndex;

    if (changed && !prefersReducedMotion() && twistRef.current) {
      const delta = activeIndex > prevIdx ? -180 : 180;
      twistAngleRef.current += delta;
      twistRef.current.style.transform = `rotate(${twistAngleRef.current}deg)`;
    }

    measureActiveCenter(!changed && barWidthRef.current === 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  // Keep sculpted notch & circular medallion locked in sync on resize/rotation/font load
  useEffect(() => {
    const navEl = navRef.current;
    if (!navEl) return undefined;

    const ro = new ResizeObserver(() => {
      measureActiveCenter(true);
    });
    ro.observe(navEl);

    return () => {
      ro.disconnect();
      stopAnim();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  const ready = navWidth > 0;
  const medallionTop = MEDALLION_CENTER_Y - MEDALLION_SIZE / 2;

  return (
    <div className="lg:hidden pointer-events-none fixed bottom-0 inset-x-0 z-30 px-1.5 sm:px-3 pb-[max(0.45rem,calc(var(--safe-bottom)+0.15rem))]">
      <nav
        ref={navRef}
        aria-label="التنقل الرئيسي"
        className="pointer-events-auto relative max-w-lg mx-auto select-none"
        style={{ height: `${BAR_HEIGHT}px` }}
      >
        {/* Pure physical geometric overlay — explicit inline left:0 avoids Tailwind v4 :lang(ar) flipping start-0 */}
        <div
          dir="ltr"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
        >
          {/* Fallback rounded glass silhouette strictly before first DOM measurement */}
          {!ready && (
            <div className="absolute inset-0 rounded-lg bg-[var(--glass)] backdrop-blur-xl border border-[var(--line-strong)] shadow-[var(--shadow-lg)]" />
          )}

          {/* Layer 0: Sculpted shadow + translucent fill matching the exact carved semicircular notch */}
          <svg
            className="absolute inset-0 w-full h-full overflow-visible nav-notch-shadow"
            viewBox={`0 0 ${Math.max(1, navWidth || 348)} ${BAR_HEIGHT}`}
            style={{ opacity: ready ? 1 : 0, transition: 'opacity 140ms ease' }}
          >
            <path ref={svgFillRef} fill="var(--glass)" />
          </svg>

          {/* Layer 1: Live frosted glass backdrop clipped strictly to the notched silhouette */}
          <div
            ref={clipGlassRef}
            className="absolute inset-0 backdrop-blur-xl"
            style={{ opacity: ready && canClipRef.current ? 1 : 0 }}
          />

          {/* Layer 2: Crisp hairline contour + refined golden crescent rim hugging the cutout */}
          <svg
            className="absolute inset-0 w-full h-full overflow-visible"
            viewBox={`0 0 ${Math.max(1, navWidth || 348)} ${BAR_HEIGHT}`}
            style={{ opacity: ready ? 1 : 0 }}
          >
            <path
              ref={svgStrokeRef}
              fill="none"
              stroke="var(--line-strong)"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <path
              ref={svgGlowRef}
              fill="none"
              stroke="var(--gold)"
              strokeOpacity="0.78"
              strokeWidth="1.45"
              strokeLinecap="round"
              className="animate-nav-cradle-breath"
            />
          </svg>

          {/* Layer 3: Elevated pure-circular rotating astrolabe bezel holding the active SVG icon */}
          <div
            ref={medallionRef}
            className="absolute will-change-transform"
            style={{
              left: 0,
              right: 'auto',
              top: `${medallionTop}px`,
              width: `${MEDALLION_SIZE}px`,
              height: `${MEDALLION_SIZE}px`,
              opacity: ready ? 1 : 0,
              transition: 'opacity 160ms ease',
            }}
          >
            {/* Twist impulse wrapper (smooth rotational sweep in direction of tab travel) */}
            <div
              ref={twistRef}
              className="absolute inset-0"
              style={{
                transition: 'transform 560ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              {/* Outer circular astrolabe dial ring — clean watchmaker ticks + tapered gold crescent arcs */}
              <svg
                viewBox="0 0 46 46"
                className="absolute inset-0 w-full h-full animate-nav-ornament-cw"
              >
                <g transform="translate(23 23)">
                  <circle
                    cx="0"
                    cy="0"
                    r="21.6"
                    fill="var(--surface)"
                    fillOpacity="0.72"
                    stroke="var(--gold)"
                    strokeOpacity="0.48"
                    strokeWidth="0.9"
                  />
                  {/* Graduated compass / horology ticks around the rim */}
                  {ASTROLABE_TICKS.map((deg) => {
                    const isCardinal = deg % 90 === 0;
                    return (
                      <line
                        key={deg}
                        x1="0"
                        y1={isCardinal ? '-21.6' : '-21.4'}
                        x2="0"
                        y2={isCardinal ? '-18.8' : '-20.1'}
                        stroke="var(--gold)"
                        strokeOpacity={isCardinal ? 0.95 : 0.45}
                        strokeWidth={isCardinal ? 1.35 : 0.85}
                        strokeLinecap="round"
                        transform={`rotate(${deg})`}
                      />
                    );
                  })}
                  {/* Opposing delicate inlaid crescent arcs */}
                  <path
                    d="M -10 -19.2 A 21.6 21.6 0 0 1 10 -19.2"
                    fill="none"
                    stroke="var(--gold)"
                    strokeWidth="1.65"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 10 19.2 A 21.6 21.6 0 0 1 -10 19.2"
                    fill="none"
                    stroke="var(--gold)"
                    strokeWidth="1.65"
                    strokeLinecap="round"
                  />
                </g>
              </svg>

              {/* Middle counter-rotating open triple arc halo for serene layered depth */}
              <svg
                viewBox="0 0 46 46"
                className="absolute inset-0 w-full h-full animate-nav-ornament-ccw"
              >
                <g transform="translate(23 23)">
                  {[0, 120, 240].map((deg) => (
                    <path
                      key={deg}
                      d="M -6.8 -17.6 A 18.8 18.8 0 0 1 6.8 -17.6"
                      fill="none"
                      stroke="var(--gold)"
                      strokeOpacity="0.58"
                      strokeWidth="1.15"
                      strokeLinecap="round"
                      transform={`rotate(${deg})`}
                    />
                  ))}
                  {[60, 180, 300].map((deg) => (
                    <circle
                      key={`dot-${deg}`}
                      cx="0"
                      cy="-18.8"
                      r="0.95"
                      fill="var(--primary)"
                      fillOpacity="0.72"
                      transform={`rotate(${deg})`}
                    />
                  ))}
                </g>
              </svg>
            </div>

            {/* Stationary circular jewel core holding the upright active SVG icon */}
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="relative w-[34px] h-[34px] rounded-full nav-medallion-shadow bg-[var(--primary)] border border-[var(--gold-soft)] flex items-center justify-center overflow-hidden">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 34 34"
                  className="absolute inset-0 w-full h-full"
                >
                  <defs>
                    <radialGradient id="navMedallionGrad" cx="34%" cy="26%" r="74%">
                      <stop offset="0%" stopColor="var(--primary)" />
                      <stop offset="100%" stopColor="var(--primary-deep)" />
                    </radialGradient>
                  </defs>
                  <circle cx="17" cy="17" r="17" fill="url(#navMedallionGrad)" />
                  <path
                    d="M 7.5 10.5 A 11.5 11.5 0 0 1 26.5 10.5"
                    fill="none"
                    stroke="var(--on-primary)"
                    strokeOpacity="0.26"
                    strokeWidth="1.1"
                    strokeLinecap="round"
                  />
                </svg>

                <span
                  key={activeRoute.to}
                  className="relative z-10 text-[var(--on-primary)] animate-nav-icon-pop flex items-center justify-center"
                >
                  <ActiveIcon className="w-[17px] h-[17px]" strokeWidth={2.05} />
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Interactive RTL accessible navigation links aligned cleanly beneath the notch */}
        <div className="relative z-10 grid grid-cols-6 h-full px-1">
          {PRIMARY_NAV_ROUTES.map(({ to, label, Icon }, idx) => {
            const isActive = idx === activeIndex;
            return (
              <NavLink
                key={to}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                to={to}
                onClick={() => triggerHaptic('light', hapticsEnabled)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={label}
                className="relative min-w-0 h-full flex flex-col items-center justify-end pb-1.5 rounded-md transition-transform duration-150 active:scale-95 focus-visible:outline-2 focus-visible:outline-[var(--primary)] focus-visible:outline-offset-[-2px]"
              >
                {/* Resting icon fades & tucks away gracefully under the sliding floating medallion */}
                <span
                  aria-hidden="true"
                  className={`flex items-center justify-center text-[var(--ink-2)] transition-all duration-200 ${
                    isActive
                      ? 'opacity-0 -translate-y-2 scale-75 pointer-events-none'
                      : 'opacity-100 translate-y-0 scale-100 mb-1'
                  }`}
                >
                  <Icon className="w-[19px] h-[19px]" strokeWidth={1.75} />
                </span>

                {/* Label stays cleanly inside the bar directly below the carved semicircular cradle */}
                <span
                  className={`text-xs leading-none whitespace-nowrap truncate max-w-full px-0.5 transition-colors duration-200 ${
                    isActive
                      ? 'text-[var(--primary)] font-semibold animate-nav-label-rise'
                      : 'text-[var(--ink-2)] font-medium mb-1'
                  }`}
                >
                  {label}
                </span>

                {/* Subtle inlaid golden diamond anchor underneath the active page name */}
                <span
                  aria-hidden="true"
                  className={`mt-1 w-1.5 h-1.5 rotate-45 bg-[var(--gold)] transition-all duration-200 ${
                    isActive ? 'opacity-100 scale-100' : 'opacity-0 scale-0'
                  }`}
                />
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
