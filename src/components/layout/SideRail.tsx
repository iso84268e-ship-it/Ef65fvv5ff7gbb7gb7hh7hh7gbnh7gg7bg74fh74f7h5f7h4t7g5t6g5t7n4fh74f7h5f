import React, { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import {
  BookOpen,
  Clock,
  Compass,
  Crown,
  Film,
  Home,
  LogIn,
  Menu,
  Mic,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { AppMakerConfig, ReciterProfile, UserProfile } from '../../types';
import { triggerHaptic } from '../../platform';

export interface SideRailProps {
  reciterProfile: ReciterProfile;
  user: UserProfile | null;
  makerConfig: AppMakerConfig;
  hapticsEnabled?: boolean;
  onOpenAuth: () => void;
  onOpenLogout: () => void;
}

const PRIMARY_ITEMS = [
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
    label: 'مِشكاة (المقاطع)',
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
    match: (path: string) => path === '/more' || path === '/about',
  },
] as const;

export const SideRail: React.FC<SideRailProps> = ({
  reciterProfile,
  user,
  makerConfig,
  hapticsEnabled = true,
  onOpenAuth,
  onOpenLogout,
}) => {
  const { pathname } = useLocation();
  const userRole = user?.role || 'listener';
  const [avatarError, setAvatarError] = useState(false);

  useEffect(() => {
    setAvatarError(false);
  }, [user?.photoURL]);

  const linkClass = (active: boolean) =>
    `w-full min-h-[44px] px-3.5 py-2.5 rounded-sm flex items-center gap-3 text-start transition-colors duration-150 ${
      active
        ? 'bg-[var(--primary)] text-[var(--on-primary)] font-semibold'
        : 'text-[var(--ink)] hover:bg-[var(--surface-2)] font-medium'
    }`;

  return (
    <aside
      aria-label="شريط التنقل المكتبي"
      className="hidden lg:flex fixed top-0 bottom-0 start-0 w-64 z-30 flex-col justify-between bg-[var(--surface)] border-e border-[var(--line)] py-6 px-4 select-none"
    >
      <div className="space-y-6">
        <div className="px-2 pb-4 border-b border-[var(--line)]">
          <h1 className="font-amiri text-lg font-bold text-[var(--primary)] truncate">
            {reciterProfile.name || 'القارئ فريد حسين'}
          </h1>
          <p className="text-xs text-[var(--ink-2)] truncate mt-0.5">
            تلاوات برواية حفص عن عاصم
          </p>
        </div>

        <nav className="space-y-1">
          {PRIMARY_ITEMS.map(({ to, label, Icon, match }) => {
            const active = match(pathname);
            return (
              <NavLink
                key={to}
                to={to}
                onClick={() => triggerHaptic('light', hapticsEnabled)}
                aria-current={active ? 'page' : undefined}
                className={linkClass(active)}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="text-sm whitespace-nowrap">{label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="space-y-1 pt-4 border-t border-[var(--line)]">
          <NavLink
            to="/tasbeeh"
            onClick={() => triggerHaptic('light', hapticsEnabled)}
            className={linkClass(pathname.startsWith('/tasbeeh'))}
          >
            <Sparkles className="w-5 h-5 shrink-0" />
            <span className="text-sm whitespace-nowrap">المسبحة</span>
          </NavLink>

          <NavLink
            to="/settings"
            onClick={() => triggerHaptic('light', hapticsEnabled)}
            className={linkClass(pathname.startsWith('/settings'))}
          >
            <Settings className="w-5 h-5 shrink-0" />
            <span className="text-sm whitespace-nowrap">الإعدادات</span>
          </NavLink>

          {(userRole === 'owner' || userRole === 'reader') && (
            <NavLink
              to="/studio"
              onClick={() => triggerHaptic('light', hapticsEnabled)}
              className={linkClass(pathname.startsWith('/studio'))}
            >
              <Mic className="w-5 h-5 shrink-0" />
              <span className="text-sm whitespace-nowrap">استوديو القارئ</span>
            </NavLink>
          )}

          {userRole === 'owner' && (
            <NavLink
              to="/owner"
              onClick={() => triggerHaptic('light', hapticsEnabled)}
              className={linkClass(pathname.startsWith('/owner'))}
            >
              <Crown className="w-5 h-5 shrink-0" />
              <span className="text-sm whitespace-nowrap">إدارة المالك</span>
            </NavLink>
          )}
        </div>
      </div>

      <div className="space-y-4 pt-4 border-t border-[var(--line)]">
        {user ? (
          <button
            type="button"
            onClick={onOpenLogout}
            className="w-full min-h-[44px] px-3 py-2 rounded-sm bg-[var(--surface-2)] border border-[var(--line)] hover:border-[var(--primary)] flex items-center gap-2.5 text-start transition-colors cursor-pointer"
          >
            {user.photoURL && !avatarError ? (
              <img
                src={user.photoURL}
                alt={user.displayName || 'صورة الحساب'}
                referrerPolicy="no-referrer"
                onError={() => setAvatarError(true)}
                className="w-7 h-7 rounded-full object-cover border border-[var(--line)] shrink-0"
              />
            ) : (
              <span className="w-7 h-7 rounded-full bg-[var(--primary)] text-[var(--on-primary)] text-xs font-semibold flex items-center justify-center shrink-0">
                {(user.displayName || user.email || 'م').charAt(0)}
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold text-[var(--ink)] truncate">
                {user.displayName || 'حسابي'}
              </span>
              <span className="block text-xs text-[var(--ink-2)] truncate">
                {user.email || 'متصل'}
              </span>
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="w-full min-h-[44px] px-3.5 py-2 rounded-sm bg-[var(--primary-tint)] text-[var(--primary)] border border-[var(--line-strong)] hover:bg-[var(--primary)] hover:text-[var(--on-primary)] flex items-center justify-center gap-2 text-xs font-semibold transition-colors cursor-pointer"
          >
            <LogIn className="w-4 h-4 shrink-0" />
            <span>تسجيل الدخول</span>
          </button>
        )}

        <div className="text-center space-y-1">
          <p className="font-signature text-base text-[var(--primary)]">
            بقلم إسلام رمضان
          </p>
          <p className="text-xs text-[var(--ink-2)]">{makerConfig.copyrightText}</p>
        </div>
      </div>
    </aside>
  );
};
