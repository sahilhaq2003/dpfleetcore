/**
 * Supervisor mobile app (phones / installed "DP FleetCore Fleet" app): driver-app style —
 * dark header, content, and a floating pill tab bar: Home · Fleet · Maintenance · Account.
 * Desktop supervisors keep the regular AppShell.
 */
import { useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router';
import { motion } from 'framer-motion';
import { Bell, Globe, KeyRound, LayoutDashboard, Truck, User, Wrench } from 'lucide-react';
import { useAuthStore } from '../stores/authStore.ts';
import { NotificationCenter } from '../components/ui/NotificationCenter.tsx';
import { MyAvatar } from '../components/ui/UserAvatar.tsx';
import { PullToRefreshIndicator } from '../components/ui/PullToRefreshIndicator.tsx';
import { haptic, useHideOnScroll, useKeyboardOpen, usePullToRefresh } from '../hooks/useMobileGestures.ts';
import { requestPageRefresh } from '../hooks/pageRefresh.ts';
import { useStackedTables } from '../hooks/useStackedTables.ts';

export function SupervisorMobileShell({ children }: { children: ReactNode }) {
  const { user, locale, setLocale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const base = `/app/${user?.activeCompany?.slug ?? ''}`;
  const [notifOpen, setNotifOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const company = user?.activeCompany?.tradingName || user?.activeCompany?.legalName || 'DP FleetCore';

  // Pull down to refresh the current screen (pages with live data reload in place; others remount).
  const [pageKey, setPageKey] = useState(0);
  const ptr = usePullToRefresh(async () => {
    const { handled, done } = requestPageRefresh();
    if (!handled) setPageKey((k) => k + 1);
    await done;
  });
  const keyboardOpen = useKeyboardOpen();
  const navHidden = useHideOnScroll() || keyboardOpen;
  const mainRef = useRef<HTMLElement>(null);
  useStackedTables(mainRef);

  const tabs = [
    { to: `${base}/dashboard`, icon: LayoutDashboard, label: isFr ? 'Accueil' : 'Home' },
    { to: `${base}/trucks`, icon: Truck, label: isFr ? 'Flotte' : 'Fleet' },
    { to: `${base}/maintenance`, icon: Wrench, label: isFr ? 'Entretien' : 'Service' },
    { to: `${base}/account`, icon: User, label: isFr ? 'Profil' : 'Profile' },
  ];
  const active = tabs.find((t) => pathname === t.to || pathname.startsWith(`${t.to}/`));

  return (
    <div className="min-h-[100dvh] bg-zinc-100 dark:bg-[var(--bg)] text-[var(--text)]">
      {/* Header */}
      <header
        className="sticky top-0 z-20 bg-gradient-to-br from-[#0F172A] via-[#13213f] to-[#1E3A8A] text-white shadow-md"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="px-4 pt-3 pb-3.5 flex items-center gap-3">
          <button type="button" onClick={() => navigate(`${base}/account`)} aria-label={isFr ? 'Mon profil' : 'My profile'} className="shrink-0 rounded-full cursor-pointer">
            <MyAvatar className="h-10 w-10 text-sm border border-white/15" fallbackClassName="bg-white/10 text-white" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] uppercase tracking-[0.14em] text-white/60 truncate">{company}</div>
            <div className="text-[15px] font-bold leading-tight truncate">{active?.label === (isFr ? 'Accueil' : 'Home') ? (isFr ? 'Flotte et entretien' : 'Fleet & Maintenance') : active?.label ?? 'DP FleetCore'}</div>
          </div>
          <button type="button" onClick={() => setLocale(isFr ? 'en-CA' : 'fr-CA')} className="h-9 px-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-[11px] font-bold flex items-center gap-1 cursor-pointer" aria-label={isFr ? 'Langue' : 'Language'}>
            <Globe className="h-3.5 w-3.5" /> {isFr ? 'EN' : 'FR'}
          </button>
          <button type="button" onClick={() => setNotifOpen(true)} className="relative h-9 w-9 rounded-xl bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer" aria-label="Notifications">
            <Bell className="h-4 w-4" />
            {unread > 0 && <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-red-500 text-white text-[10px] font-bold flex items-center justify-center">{unread}</span>}
          </button>
        </div>
        {user?.mustChangePassword && !pathname.startsWith(`${base}/account`) && (
          <button type="button" onClick={() => navigate(`${base}/account`)} className="w-full bg-amber-400/95 text-amber-950 text-[11px] font-bold px-4 py-1.5 flex items-center justify-center gap-1.5 cursor-pointer">
            <KeyRound className="h-3.5 w-3.5" /> {isFr ? 'Mot de passe temporaire : changez-le dans Profil' : 'Temporary password: change it in Profile'}
          </button>
        )}
      </header>

      <main ref={mainRef} className="px-3 pt-4 pb-28 overscroll-y-contain">
        <div key={`${pathname}#${pageKey}`} className="dp-page-enter">{children}</div>
      </main>
      <PullToRefreshIndicator pull={ptr.pull} refreshing={ptr.refreshing} ready={ptr.ready} isFr={isFr} />

      {/* Floating pill tab bar (hides while scrolling down or typing) */}
      <div
        className={`fixed bottom-0 inset-x-0 z-30 flex justify-center px-3 pointer-events-none transition-transform duration-300 ease-out ${navHidden ? 'translate-y-[calc(100%+12px)]' : 'translate-y-0'}`}
        style={{ paddingBottom: 'max(8px, env(safe-area-inset-bottom, 0px))' }}
      >
        <nav className="pointer-events-auto w-full max-w-md rounded-full bg-[#0F172A]/95 backdrop-blur-md border border-white/15 shadow-[0_12px_36px_rgba(15,23,42,0.35)] p-1 grid grid-cols-4 gap-1">
          {tabs.map((t) => {
            const isActive = active?.to === t.to;
            return (
              <NavLink key={t.to} to={t.to} onClick={() => haptic()}
                className={`relative py-2 rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${isActive ? 'text-zinc-900' : 'text-zinc-300'}`}>
                {isActive && (
                  <motion.span layoutId="supervisor-tab-pill" transition={{ type: 'spring', stiffness: 420, damping: 32 }} className="absolute inset-0 rounded-full bg-white shadow-sm" />
                )}
                <t.icon className="h-4 w-4 relative z-10" />
                <span className="relative z-10">{t.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <NotificationCenter open={notifOpen} onClose={() => setNotifOpen(false)} onUnreadChange={setUnread} />
    </div>
  );
}
