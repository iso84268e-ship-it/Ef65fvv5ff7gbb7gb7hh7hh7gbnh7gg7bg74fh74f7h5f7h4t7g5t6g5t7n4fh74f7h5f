import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import {
  BookOpen,
  Clock,
  Compass,
  Crown,
  Film,
  Headphones,
  HeartHandshake,
  Home,
  LogIn,
  Menu,
  Mic,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { AppMakerConfig, Recitation, ReciterProfile, UserProfile } from '../../types';
import { SURAHS_META } from '../../data/quranData';
import { triggerHaptic } from '../../platform';

export interface SideRailProps {
  reciterProfile: ReciterProfile;
  user: UserProfile | null;
  makerConfig: AppMakerConfig;
  hapticsEnabled?: boolean;
  collapsed?: boolean;
  currentRecitation?: Recitation | null;
  isPlaying?: boolean;
  onToggleCollapse?: () => void;
  onTogglePlayPause?: () => void;
  onOpenAuth: () => void;
  onOpenLogout: () => void;
}

const PRIMARY_ITEMS = [
  {
    to: '/',
    label: 'الرئيسية',
    shortcut: 'Alt+1',
    Icon: Home,
    match: (path: string) => path === '/' || path === '/now',
  },
  {
    to: '/quran',
    label: 'المصحف',
    shortcut: 'Alt+2',
    Icon: BookOpen,
    match: (path: string) => path.startsWith('/quran') || path.startsWith('/read'),
  },
  {
    to: '/reels',
    label: 'مِشكاة (المقاطع)',
    shortcut: 'Alt+3',
    Icon: Film,
    match: (path: string) => path.startsWith('/reels'),
  },
  {
    to: '/prayer',
    label: 'المواقيت',
    shortcut: 'Alt+4',
    Icon: Clock,
    match: (path: string) => path.startsWith('/prayer'),
  },
  {
    to: '/azkar',
    label: 'الأذكار',
    shortcut: 'Alt+5',
    Icon: Compass,
    match: (path: string) => path.startsWith('/azkar'),
  },
  {
    to: '/more',
    label: 'المزيد',
    shortcut: 'Alt+6',
    Icon: Menu,
    match: (path: string) => path === '/more' || path === '/about',
  },
] as const;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const SideRail: React.FC<SideRailProps> = ({
  reciterProfile,
  user,
  makerConfig,
  hapticsEnabled = true,
  collapsed = false,
  currentRecitation = null,
  isPlaying = false,
  onToggleCollapse,
  onTogglePlayPause,
  onOpenAuth,
  onOpenLogout,
}) => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const userRole = user?.role || 'listener';
  const isReels = pathname.startsWith('/reels');
  const [avatarError, setAvatarError] = useState(false);

  const utilityItems = useMemo(() => {
    const items = [
      {
        to: '/reciters',
        label: 'القُرّاء',
        Icon: Headphones,
        match: (path: string) => path.startsWith('/reciters'),
      },
      {
        to: '/duas',
        label: 'الأدعية',
        Icon: HeartHandshake,
        match: (path: string) => path.startsWith('/duas'),
      },
      {
        to: '/tasbeeh',
        label: 'المسبحة',
        Icon: Sparkles,
        match: (path: string) => path.startsWith('/tasbeeh'),
      },
      {
        to: '/settings',
        label: 'الإعدادات',
        Icon: Settings,
        match: (path: string) => path.startsWith('/settings'),
      },
    ];
    if (userRole === 'owner' || userRole === 'reader') {
      items.push({
        to: '/studio',
        label: 'استوديو القارئ',
        Icon: Mic,
        match: (path: string) => path.startsWith('/studio'),
      });
    }
    if (userRole === 'owner') {
      items.push({
        to: '/owner',
        label: 'إدارة المالك',
        Icon: Crown,
        match: (path: string) => path.startsWith('/owner'),
      });
    }
    return items;
  }, [userRole]);

  const allItems = useMemo(() => [...PRIMARY_ITEMS, ...utilityItems], [utilityItems]);

  const activeKey = useMemo(() => {
    const found = allItems.find((item) => item.match(pathname));
    return found ? found.to : null;
  }, [allItems, pathname]);

  const navContainerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const indicatorRef = useRef<HTMLDivElement | null>(null);
  const [indicatorReady, setIndicatorReady] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const num = Number(e.key);
      if (num >= 1 && num <= PRIMARY_ITEMS.length) {
        e.preventDefault();
        triggerHaptic('light', hapticsEnabled);
        navigate(PRIMARY_ITEMS[num - 1].to);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hapticsEnabled, navigate]);

  useEffect(() => {
    setAvatarError(false);
  }, [user?.photoURL]);

  const updateIndicator = useCallback(
    (instant = false) => {
      const container = navContainerRef.current;
      const indicator = indicatorRef.current;
      const activeEl = activeKey ? itemRefs.current[activeKey] : null;
      if (!container || !indicator || !activeEl) {
        setIndicatorReady(false);
        return;
      }

      const cRect = container.getBoundingClientRect();
      const aRect = activeEl.getBoundingClientRect();
      const y = aRect.top - cRect.top;
      const h = aRect.height;

      if (instant || prefersReducedMotion()) {
        indicator.style.transition = 'opacity 180ms ease';
      } else {
        indicator.style.transition =
          'transform 340ms cubic-bezier(0.22, 1, 0.36, 1), height 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease';
      }

      indicator.style.height = `${h}px`;
      indicator.style.transform = `translate3d(0, ${y}px, 0)`;
      setIndicatorReady(true);
    },
    [activeKey]
  );

  useLayoutEffect(() => {
    updateIndicator(!indicatorReady);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, collapsed, utilityItems.length]);

  useEffect(() => {
    const container = navContainerRef.current;
    if (!container) return undefined;
    const ro = new ResizeObserver(() => {
      updateIndicator(true);
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, [updateIndicator]);

  const surahMeta = currentRecitation
    ? SURAHS_META.find((s) => s.number === currentRecitation.surahNumber)
    : null;

  const linkClass = (active: boolean) =>
    `group relative z-10 w-full min-h-[44px] ${
      collapsed ? 'px-0 justify-center' : 'px-3.5 justify-start gap-3'
    } py-2 rounded-[14px] flex items-center text-start transition-all duration-200 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-[-2px] ${
      isReels ? 'focus-visible:outline-[#F3DC99]' : 'focus-visible:outline-[var(--primary)]'
    } ${
      active
        ? isReels
          ? 'text-[#071410] font-bold'
          : 'text-[var(--on-primary)] font-bold'
        : isReels
          ? 'text-white/78 hover:text-white hover:bg-white/[0.08] font-medium'
          : 'text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--primary-tint)]/55 font-medium'
    }`;

  return (
    <aside
      aria-label="شريط التنقل المكتبي"
      data-reels={isReels ? 'true' : undefined}
      data-collapsed={collapsed ? 'true' : undefined}
      className={`hidden lg:flex fixed top-3 bottom-3 start-3 z-30 flex-col justify-between rounded-[24px] py-4 select-none overflow-hidden transition-[width,background-color,border-color,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        collapsed ? 'w-[74px] px-2' : 'w-[256px] px-3.5'
      } ${isReels ? 'nav-sanctuary-rail-reels' : 'nav-sanctuary-rail'}`}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-0 inset-x-5 h-px rounded-full ${
          isReels
            ? 'bg-gradient-to-r from-transparent via-[#F3DC99]/40 to-transparent'
            : 'bg-gradient-to-r from-transparent via-white/60 dark:via-[#F3DC99]/30 to-transparent'
        }`}
      />

      <div className="flex flex-col min-h-0 flex-1 overflow-y-auto no-scrollbar">
        <div
          className={`flex items-center pb-4 mb-3 border-b ${
            isReels ? 'border-white/10' : 'border-[var(--line)]'
          } ${collapsed ? 'flex-col gap-2.5 px-0' : 'justify-between gap-2 px-1'}`}
        >
          <div className={`flex items-center gap-2.5 min-w-0 ${collapsed ? 'justify-center' : ''}`}>
            <span
              className={`relative w-10 h-10 rounded-[14px] flex items-center justify-center shrink-0 font-amiri text-xl font-bold border shadow-[var(--shadow-sm)] ${
                isReels
                  ? 'bg-[#E5BF69]/15 border-[#E5BF69]/50 text-[#F5DF9F]'
                  : 'bg-[var(--primary-tint)] border-[var(--line-strong)] text-[var(--primary)]'
              }`}
              aria-hidden="true"
            >
              ف
              <span
                className={`absolute -top-[3px] left-1/2 -translate-x-1/2 w-1.5 h-1.5 rotate-45 ${
                  isReels ? 'bg-[#F5DF9F]' : 'bg-[var(--gold)]'
                }`}
              />
            </span>

            {!collapsed && (
              <div className="min-w-0">
                <h1
                  className={`font-amiri text-[17px] leading-tight font-bold truncate ${
                    isReels ? 'text-[#F5DF9F]' : 'text-[var(--primary)]'
                  }`}
                >
                  {reciterProfile.name || 'القارئ فريد حسين'}
                </h1>
                <p
                  className={`text-[11px] truncate mt-0.5 ${
                    isReels ? 'text-white/60' : 'text-[var(--ink-2)]'
                  }`}
                >
                  برواية حفص عن عاصم
                </p>
              </div>
            )}
          </div>

          {onToggleCollapse && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light', hapticsEnabled);
                onToggleCollapse();
              }}
              aria-label={collapsed ? 'توسيع شريط التنقل' : 'طي شريط التنقل'}
              title={collapsed ? 'توسيع شريط التنقل' : 'طي شريط التنقل'}
              className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                isReels
                  ? 'text-white/65 hover:text-white hover:bg-white/10'
                  : 'text-[var(--ink-2)] hover:text-[var(--primary)] hover:bg-[var(--primary-tint)]'
              }`}
            >
              {collapsed ? (
                <PanelRightOpen className="w-[18px] h-[18px]" />
              ) : (
                <PanelRightClose className="w-[18px] h-[18px]" />
              )}
            </button>
          )}
        </div>

        <div ref={navContainerRef} className="relative flex flex-col">
          <div
            ref={indicatorRef}
            aria-hidden="true"
            className={`pointer-events-none absolute top-0 inset-x-0 rounded-[14px] will-change-transform ${
              isReels ? 'nav-sanctuary-lens-reels' : 'nav-sanctuary-lens'
            }`}
            style={{
              opacity: indicatorReady ? 1 : 0,
            }}
          >
            <span
              className={`absolute top-2.5 bottom-2.5 start-[3px] w-[2.5px] rounded-full ${
                isReels ? 'bg-[#F5DF9F]' : 'bg-[var(--gold-soft)]'
              }`}
            />
          </div>

          {!collapsed && (
            <p
              className={`px-3 mb-1.5 text-[11px] font-medium ${
                isReels ? 'text-white/45' : 'text-[var(--ink-2)]/80'
              }`}
            >
              الأقسام الرئيسية
            </p>
          )}

          <nav className="space-y-1" aria-label="الأقسام الرئيسية">
            {PRIMARY_ITEMS.map(({ to, label, shortcut, Icon, match }) => {
              const active = match(pathname);
              const showLiveEq = isPlaying && currentRecitation && to === '/';
              return (
                <NavLink
                  key={to}
                  ref={(el) => {
                    itemRefs.current[to] = el;
                  }}
                  to={to}
                  title={collapsed ? `${label} (${shortcut})` : shortcut}
                  onClick={() => triggerHaptic('light', hapticsEnabled)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={label}
                  className={linkClass(active)}
                >
                  <span className="relative flex items-center justify-center shrink-0">
                    <Icon className="w-[19px] h-[19px]" strokeWidth={active ? 2.2 : 1.75} />
                    {showLiveEq && collapsed && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1.5 -end-2 flex items-end gap-[1.5px] h-[8px]"
                      >
                        <span
                          className={`w-[2px] rounded-full nav-eq-bar-1 ${
                            active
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
                            active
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

                  {!collapsed && (
                    <>
                      <span className="text-[13.5px] whitespace-nowrap truncate flex-1">
                        {label}
                      </span>
                      {showLiveEq && (
                        <span aria-hidden="true" className="flex items-end gap-[2px] h-[11px] shrink-0">
                          <span
                            className={`w-[2px] rounded-full nav-eq-bar-1 ${
                              active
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
                              active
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
                              active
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
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>

          <div className="my-3.5 px-2 flex items-center gap-2" aria-hidden="true">
            <span className={`flex-1 h-px ${isReels ? 'bg-white/12' : 'bg-[var(--line)]'}`} />
            <span
              className={`w-1.5 h-1.5 rotate-45 shrink-0 ${
                isReels ? 'bg-[#E5BF69]/55' : 'bg-[var(--gold)]/45'
              }`}
            />
            <span className={`flex-1 h-px ${isReels ? 'bg-white/12' : 'bg-[var(--line)]'}`} />
          </div>

          {!collapsed && (
            <p
              className={`px-3 mb-1.5 text-[11px] font-medium ${
                isReels ? 'text-white/45' : 'text-[var(--ink-2)]/80'
              }`}
            >
              الأدوات والإدارة
            </p>
          )}

          <nav className="space-y-1" aria-label="الأدوات والإدارة">
            {utilityItems.map(({ to, label, Icon, match }) => {
              const active = match(pathname);
              return (
                <NavLink
                  key={to}
                  ref={(el) => {
                    itemRefs.current[to] = el;
                  }}
                  to={to}
                  title={collapsed ? label : undefined}
                  onClick={() => triggerHaptic('light', hapticsEnabled)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={label}
                  className={linkClass(active)}
                >
                  <Icon
                    className="w-[19px] h-[19px] shrink-0"
                    strokeWidth={active ? 2.2 : 1.75}
                  />
                  {!collapsed && (
                    <span className="text-[13.5px] whitespace-nowrap truncate">{label}</span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>
      </div>

      <div
        className={`pt-3.5 mt-3 border-t space-y-3 ${
          isReels ? 'border-white/10' : 'border-[var(--line)]'
        }`}
      >
        {currentRecitation && onTogglePlayPause && (
          collapsed ? (
            <button
              type="button"
              onClick={onTogglePlayPause}
              aria-label={isPlaying ? 'إيقاف التلاوة مؤقتًا' : 'استئناف التلاوة'}
              title={surahMeta ? `سورة ${surahMeta.name}` : currentRecitation.surahName}
              className={`w-full h-11 rounded-[14px] flex items-center justify-center border transition-all cursor-pointer active:scale-95 ${
                isReels
                  ? 'bg-[#E5BF69]/18 border-[#E5BF69]/40 text-[#F5DF9F]'
                  : 'bg-[var(--primary-tint)] border-[var(--line-strong)] text-[var(--primary)]'
              }`}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            </button>
          ) : (
            <div
              className={`flex items-center gap-2.5 p-2 rounded-[14px] border ${
                isReels
                  ? 'bg-white/[0.06] border-white/12 text-white'
                  : 'bg-[var(--surface-2)]/75 border-[var(--line)] text-[var(--ink)]'
              }`}
            >
              <button
                type="button"
                onClick={onTogglePlayPause}
                aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
                className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 cursor-pointer transition-transform active:scale-95 ${
                  isReels
                    ? 'bg-[#E5BF69] text-[#071410]'
                    : 'bg-[var(--primary)] text-[var(--on-primary)]'
                }`}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => navigate('/now')}
                className="min-w-0 flex-1 text-start cursor-pointer"
              >
                <span className="block font-amiri text-[13px] font-bold leading-tight truncate">
                  سورة {surahMeta?.name || currentRecitation.surahName}
                </span>
                <span
                  className={`block text-[10.5px] truncate mt-0.5 ${
                    isReels ? 'text-white/60' : 'text-[var(--ink-2)]'
                  }`}
                >
                  {isPlaying ? 'تُتلى الآن' : 'متوقفة مؤقتًا'}
                </span>
              </button>
            </div>
          )
        )}

        {user ? (
          <button
            type="button"
            onClick={onOpenLogout}
            title={collapsed ? user.displayName || 'حسابي' : undefined}
            className={`w-full min-h-[44px] ${
              collapsed ? 'px-0 justify-center' : 'px-2.5 gap-2.5'
            } py-2 rounded-[14px] border flex items-center text-start transition-colors cursor-pointer ${
              isReels
                ? 'bg-white/[0.06] border-white/12 hover:border-[#E5BF69]/55 text-white'
                : 'bg-[var(--surface-2)]/70 border-[var(--line)] hover:border-[var(--primary)] text-[var(--ink)]'
            }`}
          >
            {user.photoURL && !avatarError ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'صورة الحساب'}
                referrerPolicy="no-referrer"
                onError={() => setAvatarError(true)}
                className="w-7 h-7 rounded-full object-cover border border-[var(--line-strong)] shrink-0"
              />
            ) : (
              <span
                className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center shrink-0 ${
                  isReels
                    ? 'bg-[#E5BF69] text-[#071410]'
                    : 'bg-[var(--primary)] text-[var(--on-primary)]'
                }`}
              >
                {(user.displayName || user.email || 'م').charAt(0)}
              </span>
            )}
            {!collapsed && (
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold truncate">
                  {user.displayName || 'حسابي'}
                </span>
                <span
                  className={`block text-[11px] truncate ${
                    isReels ? 'text-white/60' : 'text-[var(--ink-2)]'
                  }`}
                >
                  {user.email || 'متصل'}
                </span>
              </span>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            title={collapsed ? 'تسجيل الدخول' : undefined}
            className={`w-full min-h-[44px] ${
              collapsed ? 'px-0' : 'px-3.5'
            } py-2 rounded-[14px] border flex items-center justify-center gap-2 text-xs font-semibold transition-all cursor-pointer active:scale-[0.98] ${
              isReels
                ? 'bg-[#E5BF69]/15 text-[#F5DF9F] border-[#E5BF69]/40 hover:bg-[#E5BF69] hover:text-[#071410]'
                : 'bg-[var(--primary-tint)] text-[var(--primary)] border-[var(--line-strong)] hover:bg-[var(--primary)] hover:text-[var(--on-primary)]'
            }`}
          >
            <LogIn className="w-4 h-4 shrink-0" />
            {!collapsed && <span>تسجيل الدخول</span>}
          </button>
        )}

        {!collapsed && (
          <div className="text-center space-y-0.5 pt-0.5">
            <p
              className={`font-signature text-[15px] ${
                isReels ? 'text-[#F3DC99]' : 'text-[var(--primary)]'
              }`}
            >
              بقلم إسلام رمضان
            </p>
            <p className={`text-[10.5px] ${isReels ? 'text-white/45' : 'text-[var(--ink-2)]'}`}>
              {makerConfig.copyrightText}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
};
