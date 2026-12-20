import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { PRIMARY_NAV_ROUTES } from './BottomNav';

export interface RouteTransitionProps {
  children: React.ReactNode;
}

/**
 * Lightweight, compositor-only directional transition between pages.
 * Respects RTL reading order and skips `/reels` so full-screen vertical
 * video snap scrolling stays completely native and unaffected.
 */
export const RouteTransition: React.FC<RouteTransitionProps> = ({ children }) => {
  const { pathname } = useLocation();
  const prevPathRef = useRef(pathname);
  const prevIdxRef = useRef(PRIMARY_NAV_ROUTES.findIndex((r) => r.match(pathname)));
  const [animClass, setAnimClass] = useState<string>('');

  useEffect(() => {
    if (pathname === prevPathRef.current) return undefined;

    const prevIdx = prevIdxRef.current;
    const nextIdx = PRIMARY_NAV_ROUTES.findIndex((r) => r.match(pathname));
    prevPathRef.current = pathname;
    prevIdxRef.current = nextIdx;

    if (pathname.startsWith('/reels')) {
      setAnimClass('');
      return undefined;
    }

    let nextClass = 'animate-route-fade';
    if (prevIdx >= 0 && nextIdx >= 0 && prevIdx !== nextIdx) {
      nextClass = nextIdx > prevIdx ? 'animate-route-forward' : 'animate-route-backward';
    }

    setAnimClass(nextClass);
    const timer = window.setTimeout(() => {
      setAnimClass('');
    }, 260);

    return () => window.clearTimeout(timer);
  }, [pathname]);

  return (
    <div key={pathname.startsWith('/reels') ? 'reels-shell' : pathname} className={animClass || undefined}>
      {children}
    </div>
  );
};
