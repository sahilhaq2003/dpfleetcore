import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { haptic, useHideOnScroll, useKeyboardOpen, usePullToRefresh } from '../hooks/useMobileGestures.ts';
import { PullToRefreshIndicator } from '../components/ui/PullToRefreshIndicator.tsx';
import { useStackedTables } from '../hooks/useStackedTables.ts';
import { useLocation, useNavigate } from 'react-router';
import {
  LayoutDashboard,
  CalendarRange,
  Users,
  Truck,
  Building2,
  FileCheck2,
  Fuel,
  Clock,
  Wrench,
  BarChart3,
  Settings,
  Smartphone,
  Search,
  Bell,
  Globe,
  Moon,
  Sun,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  Plus,
  Download,
  Menu,
  MapPin,
  Trash2,
  Handshake,
  RefreshCw,
  KeyRound,
  UserRound,
} from 'lucide-react';
import { apiFetch } from '../services/api/client.ts';
import { useLiveRefresh } from '../hooks/useLiveRefresh.ts';
import { requestPageRefresh } from '../hooks/pageRefresh.ts';
import { FONT_SCALE_META, FONT_SCALE_ORDER, useAuthStore } from '../stores/authStore.ts';
import { NotificationCenter } from '../components/ui/NotificationCenter.tsx';
import { useFleetPartners } from '../features/fleet/useFleetPartners.ts';
import { signOut } from '../components/ui/LoadingDots.tsx';
import { InstallMobileAppButton } from '../components/ui/InstallMobileApp.tsx';
import { MyAvatar } from '../components/ui/UserAvatar.tsx';
import type { Ability } from '../shared/rbac/abilities.ts';

interface SearchResults {
  jobs: Array<{ id: string; jobNumber: string; clientNameSnapshot: string | null; status: string }>;
  clients: Array<{ id: string; name: string }>;
  drivers: Array<{ id: string; fullName: string }>;
  trucks: Array<{ id: string; unitNumber: string; plate: string; status: string }>;
  tickets: Array<{ id: string; stableId: string; ticketNumber: string | null; status: string }>;
  workOrders: Array<{ id: string; number: string; status: string }>;
}

interface SidebarCounts {
  trucks: number;
  drivers: number;
  clients: number;
  jobs: number;
  openWorkOrders: number;
  pendingDocs: number;
  recentJobBills: number;
  recentGasBills: number;
  recentOtherBills: number;
  pendingTimesheets: number;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, accessToken, clearSession, updateActiveCompany, locale, setLocale, setCurrency, dark, toggleDark, fontScale, setFontScale } = useAuthStore();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const slug = user?.activeCompany?.slug ?? 'veloce-transport';
  const base = `/app/${slug}`;
  const [collapsed, setCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [bellRingKey, setBellRingKey] = useState(0);
  const [unread, setUnread] = useState(0);
  const [counts, setCounts] = useState<SidebarCounts | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchRes, setSearchRes] = useState<SearchResults | null>(null);

  const isFr = locale === 'fr-CA';

  function refreshShellCounts() {
    if (!accessToken) return;
    void apiFetch<{ currency: string }>('/api/v1/company/preferences', { token: accessToken })
      .then((p) => { if (p.currency) setCurrency(p.currency); })
      .catch(() => undefined);
    void apiFetch<{ unreadCount: number }>('/api/v1/notifications', { token: accessToken })
      .then((r) => setUnread(r.unreadCount))
      .catch(() => undefined);

    void Promise.all([
      apiFetch<{ counts: { clients: number; drivers: number; trucks: number; jobs: number } }>('/api/v1/dashboard', { token: accessToken }),
      apiFetch<{ maintenance: { openWorkOrders: number }; pendingApprovals: { documents: number; timesheets: number }; recentBills?: { job: number; gas: number; other: number } }>('/api/v1/reports/overview', { token: accessToken }),
    ])
      .then(([d, r]) => {
        setCounts({
          trucks: d.counts.trucks,
          drivers: d.counts.drivers,
          clients: d.counts.clients,
          jobs: d.counts.jobs,
          openWorkOrders: r.maintenance.openWorkOrders,
          pendingDocs: r.pendingApprovals.documents,
          recentJobBills: r.recentBills?.job ?? 0,
          recentGasBills: r.recentBills?.gas ?? 0,
          recentOtherBills: r.recentBills?.other ?? 0,
          pendingTimesheets: r.pendingApprovals.timesheets,
        });
      })
      .catch(() => undefined);
  }

  useEffect(() => {
    refreshShellCounts();
  }, [accessToken]);

  useLiveRefresh(refreshShellCounts, 15_000, Boolean(accessToken));

  /** Refresh button: the page reloads its own data, or (pages without live data) is remounted. */
  const [pageKey, setPageKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  async function refreshPage() {
    if (refreshing) return;
    setRefreshing(true);
    refreshShellCounts();
    const { handled, done } = requestPageRefresh();
    if (!handled) setPageKey((k) => k + 1);
    // Keep the spinner visible briefly so the click is clearly acknowledged.
    await Promise.all([done, new Promise((resolve) => window.setTimeout(resolve, 600))]);
    setRefreshing(false);
  }

  // Phones only: pull down to refresh, and the bottom bar hides while scrolling down.
  const mainRef = useRef<HTMLElement>(null);
  const ptr = usePullToRefresh(refreshPage, mainRef);
  useStackedTables(mainRef);
  const keyboardOpen = useKeyboardOpen();
  const navHidden = useHideOnScroll(mainRef) || keyboardOpen;

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if (e.key === 'Escape') {
        setPaletteOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!paletteOpen || !accessToken) return;
    const t = setTimeout(() => {
      void apiFetch<SearchResults>(`/api/v1/search?q=${encodeURIComponent(searchQ)}`, { token: accessToken })
        .then(setSearchRes)
        .catch(() => undefined);
    }, 180);
    return () => clearTimeout(t);
  }, [searchQ, paletteOpen, accessToken]);

  const can = (ability: Ability) => Boolean(user?.abilities?.includes(ability));
  const fleetPartners = useFleetPartners(accessToken);
  const allNavItems: Array<{ to: string; icon: typeof LayoutDashboard; fr: string; en: string; ability: Ability; badge?: number; badgeTone?: string }> = [
    { to: `${base}/dashboard`, icon: LayoutDashboard, fr: 'Tableau de bord', en: 'Dashboard', ability: 'dashboard' },
    { to: `${base}/dispatch`, icon: CalendarRange, fr: 'Répartition', en: 'Dispatch Board', ability: 'dispatch', badge: counts?.jobs },
    { to: `${base}/trucks`, icon: Truck, fr: 'Camions', en: 'Fleet', ability: 'fleet', badge: counts?.trucks },
    { to: `${base}/drivers`, icon: Users, fr: 'Chauffeurs', en: 'Drivers', ability: 'dispatch', badge: counts?.drivers },
    { to: `${base}/clients`, icon: Building2, fr: 'Clients', en: 'Clients', ability: 'dispatch', badge: counts?.clients },
    { to: `${base}/bills/job`, icon: FileCheck2, fr: 'Factures travail', en: 'Job Bills', ability: 'dispatch', badge: counts?.recentJobBills, badgeTone: 'bg-amber-500/20 text-amber-600' },
    { to: `${base}/bills/gas`, icon: Fuel, fr: 'Factures carburant', en: 'Gas Bills', ability: 'dispatch', badge: counts?.recentGasBills, badgeTone: 'bg-amber-500/20 text-amber-600' },
    { to: `${base}/bills/other`, icon: FileCheck2, fr: 'Autres factures', en: 'Other Bills', ability: 'dispatch', badge: counts?.recentOtherBills, badgeTone: 'bg-amber-500/20 text-amber-600' },
    // Only for companies with business partners switched on (FMJ): sub-contractors and their contracts.
    ...(fleetPartners.enabled
      ? [{ to: `${base}/subcontractors`, icon: Handshake, fr: 'Sous-traitants', en: 'Sub-contractors', ability: 'dispatch' as Ability }]
      : []),
    { to: `${base}/timesheets`, icon: Clock, fr: 'Feuilles de temps', en: 'Timesheets', ability: 'approve_timesheets', badge: counts?.pendingTimesheets, badgeTone: 'bg-blue-500/20 text-blue-600' },
    { to: `${base}/recycle-bin`, icon: Trash2, fr: 'Corbeille', en: 'Recycle Bin', ability: 'delete_jobs' },
    { to: `${base}/maintenance`, icon: Wrench, fr: 'Entretien', en: 'Maintenance', ability: 'maintenance', badge: counts?.openWorkOrders, badgeTone: 'bg-amber-500/20 text-amber-600' },
    { to: `${base}/documents`, icon: FileCheck2, fr: 'Documents', en: 'Documents', ability: 'upload_documents' },
    { to: `${base}/map`, icon: Smartphone, fr: 'Carte en direct', en: 'Live Map', ability: 'live_map' },
    { to: `${base}/reports`, icon: BarChart3, fr: 'Rapports & Exports', en: 'Reports & Exports', ability: 'view_reports' },
    { to: `${base}/settings`, icon: Settings, fr: 'Paramètres & Audit', en: 'Settings & Audit', ability: 'settings' },
    { to: `${base}/driver`, icon: Smartphone, fr: 'Portail chauffeur', en: 'Driver Portal', ability: 'driver_portal' },
  ];
  // Every role gets a Profile page (details + password reset with an emailed OTP).
  const profilePath = `${base}/account`;
  const navItems = [
    ...allNavItems.filter((item) => can(item.ability)),
    { to: profilePath, icon: UserRound, fr: 'Profil', en: 'Profile', ability: 'dashboard' as Ability },
  ];

  async function handleSwitchCompany(companyId: string) {
    if (!accessToken) return;
    const res = await apiFetch<{ accessToken: string; activeCompany: NonNullable<typeof user>['activeCompany'] }>('/api/v1/auth/switch-company', {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({ companyId }),
    });
    if (res.activeCompany) {
      updateActiveCompany(res.accessToken, res.activeCompany);
      navigate(`/app/${res.activeCompany.slug}/dashboard`);
    }
  }

  async function quickExportExcel() {
    if (!accessToken) return;
    const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:5000';
    const res = await fetch(`${apiBase}/api/v1/reports/export/jobs.csv`, {
      credentials: 'include',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'veloce-jobs-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleLogout() {
    await signOut(accessToken);
  }

  const activeNavItem = navItems.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`));
  const mobileBottomTabs = [
    { to: `${base}/dashboard`, icon: LayoutDashboard, fr: 'Accueil', en: 'Overview', ability: 'dashboard' as Ability },
    { to: `${base}/dispatch`, icon: CalendarRange, fr: 'Répart.', en: 'Dispatch', ability: 'dispatch' as Ability, badge: counts?.jobs },
    { to: `${base}/trucks`, icon: Truck, fr: 'Flotte', en: 'Fleet', ability: 'fleet' as Ability, badge: counts?.trucks },
    { to: `${base}/map`, icon: MapPin, fr: 'Carte', en: 'Map', ability: 'live_map' as Ability },
    // Fleet supervisors (no dispatch) get Maintenance in the bottom bar instead of Dispatch/Map.
    ...(can('dispatch') ? [] : [{ to: `${base}/maintenance`, icon: Wrench, fr: 'Entretien', en: 'Maintenance', ability: 'maintenance' as Ability, badge: counts?.openWorkOrders }]),
  ].filter((t) => can(t.ability));

  return (
    <div className="h-[100dvh] lg:h-screen overflow-hidden flex bg-[var(--bg)] text-[var(--text)]">
      {/* Fixed Collapsible Sidebar (Desktop only — untouched) */}
      <aside
        className={`hidden lg:flex print:hidden ${collapsed ? 'w-16' : 'w-64'} h-screen shrink-0 border-r border-[var(--border)] bg-[var(--surface)] flex-col transition-all duration-150`}
      >
        <div className="h-14 px-3 border-b border-[var(--border)] flex items-center justify-between">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="h-8 w-8 rounded-lg bg-black text-white flex items-center justify-center shrink-0 ring-1 ring-white/15">
              <Truck className="h-4 w-4 text-white" />
            </div>
            {!collapsed && (
              <div className="min-w-0 leading-tight">
                <div className="font-bold tracking-tight truncate text-sm">{user?.activeCompany?.tradingName || user?.activeCompany?.legalName || 'DP FleetCore'}</div>
                <div className="text-[10px] text-[var(--text-muted)] truncate">DP FleetCore · Dulan Progiciel</div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label="Toggle sidebar"
            className="p-1.5 rounded-md text-[var(--text-muted)] hover:bg-[var(--bg)] cursor-pointer"
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        {/* Quick Functions Panel */}
        {!collapsed && (
          <div className="p-2.5 border-b border-[var(--border)] space-y-1.5">
            {(user?.memberships?.length ?? 0) > 1 && (
              <select
                value={user?.activeCompany?.id ?? ''}
                onChange={(e) => void handleSwitchCompany(e.target.value)}
                className="w-full px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[11px] font-medium mb-1"
              >
                {user?.memberships?.map((m) => (
                  <option key={m.companyId} value={m.companyId}>{m.tradingName || m.legalName}</option>
                ))}
              </select>
            )}
            <div className="px-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--text-muted)]">
              {isFr ? 'Actions rapides' : 'Quick Actions'}
            </div>
            <div className="space-y-1.5">
              {can('dispatch') && (
              <button
                type="button"
                onClick={() => navigate(`${base}/dispatch`, { state: { newJob: Date.now() } })}
                className="w-full py-2 px-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] hover:-translate-y-0.5 hover:shadow-sm text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isFr ? 'Nouveau travail' : 'New Job'}</span>
              </button>
              )}
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                {can('maintenance') && (
                <button
                  type="button"
                  onClick={() => navigate(`${base}/maintenance`)}
                  className="py-1.5 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 hover:bg-[var(--bg)] hover:border-zinc-300 dark:hover:border-white/20 text-[var(--text)] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Wrench className="h-3 w-3 text-[var(--text-muted)]" />
                  <span className="truncate">{isFr ? 'Entretien' : 'Maintenance'}</span>
                </button>
                )}
                {can('view_reports') && (
                <button
                  type="button"
                  onClick={() => void quickExportExcel()}
                  className="py-1.5 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 hover:bg-[var(--bg)] hover:border-zinc-300 dark:hover:border-white/20 text-[var(--text)] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="h-3 w-3 text-[var(--text-muted)]" />
                  <span className="truncate">{isFr ? 'Export CSV' : 'Export CSV'}</span>
                </button>
                )}
              </div>
              <InstallMobileAppButton className="w-full py-1.5 px-2.5 rounded-xl border border-dashed border-[#2563EB]/40 bg-blue-50/50 dark:bg-blue-950/20 hover:bg-blue-50 text-[11px] text-[#2563EB] font-semibold flex items-center justify-center gap-1.5 cursor-pointer" />
            </div>
          </div>
        )}

        <nav className="flex-1 p-2 space-y-0.5 overflow-y-auto no-scrollbar">
          {navItems.map((item) => {
            const isActive = pathname === item.to || pathname.startsWith(`${item.to}/`);
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => navigate(item.to)}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-[13px] font-medium cursor-pointer text-left ${
                  isActive
                    ? 'bg-[#2563EB]/10 text-[#0F172A] border border-[#2563EB]/25 font-semibold shadow-2xs dark:bg-[#2563EB]/20 dark:text-white'
                    : 'text-[var(--text-muted)] border border-transparent hover:bg-[#F8FAFC] hover:text-[#0F172A] hover:translate-x-0.5 dark:hover:bg-white/[0.06] dark:hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <item.icon className="h-4 w-4 shrink-0" />
                  {!collapsed && <span className="truncate">{isFr ? item.fr : item.en}</span>}
                </span>
                {!collapsed && item.badge !== undefined && (
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums ${item.badgeTone ?? 'bg-[var(--bg)] text-[var(--text-muted)]'}`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Column (Fixed Top Bar + Scrollable Content) */}
      <div className="flex-1 flex flex-col min-w-0 h-[100dvh] lg:h-screen overflow-hidden print:h-auto print:overflow-visible">
        <header className="print:hidden shrink-0 z-20 border-b border-[var(--border)] bg-[var(--surface)] pt-[env(safe-area-inset-top)] lg:pt-0">
          <div className="h-14 px-3.5 lg:px-5 flex items-center justify-between gap-2.5 lg:gap-4">
            {/* Mobile Left: Menu Button + Active Section / Brand */}
            <div className="flex lg:hidden items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label={isFr ? 'Ouvrir le menu' : 'Open menu'}
                className="h-9 w-9 rounded-xl border border-[var(--border)] bg-[var(--bg)]/70 flex items-center justify-center text-[var(--text)] active:scale-95 shrink-0 cursor-pointer"
              >
                <Menu className="h-4.5 w-4.5" />
              </button>
              <div className="flex items-center gap-2 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-black text-white flex items-center justify-center shrink-0 ring-1 ring-white/15">
                  <Truck className="h-4 w-4 text-white" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="font-bold tracking-tight truncate text-sm text-[var(--text)]">
                    {activeNavItem ? (isFr ? activeNavItem.fr : activeNavItem.en) : (user?.activeCompany?.tradingName || 'DP FleetCore')}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)] truncate">
                    {user?.activeCompany?.tradingName || user?.activeCompany?.legalName || 'DP FleetCore'}
                  </div>
                </div>
              </div>
            </div>

            {/* Desktop Search Bar (untouched) */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="hidden lg:flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--text-muted)] w-full max-w-sm hover:border-[var(--primary)]/50 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="flex-1 text-left truncate">
                {isFr ? 'Rechercher camions, chauffeurs, travaux…' : 'Search trucks, drivers, jobs…'}
              </span>
              <kbd className="px-1.5 py-0.5 text-[10px] rounded border border-[var(--border)] bg-[var(--surface)]">Ctrl K</kbd>
            </button>

            <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
              {/* Mobile Compact Search Trigger */}
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                aria-label={isFr ? 'Rechercher' : 'Search'}
                className="lg:hidden h-9 w-9 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 flex items-center justify-center text-[var(--text)] active:scale-95 cursor-pointer"
              >
                <Search className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => void refreshPage()}
                disabled={refreshing}
                title={isFr ? 'Actualiser la page' : 'Refresh page'}
                aria-label={isFr ? 'Actualiser la page' : 'Refresh page'}
                className="h-9 w-9 lg:h-auto lg:w-auto lg:px-2.5 lg:py-2 rounded-xl lg:rounded-lg border border-[var(--border)] bg-[var(--bg)]/60 lg:bg-transparent flex items-center justify-center gap-1.5 hover:bg-[var(--bg)] cursor-pointer disabled:cursor-wait active:scale-95"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                <span className="hidden lg:inline text-xs font-medium">{isFr ? 'Actualiser' : 'Refresh'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setBellRingKey((k) => k + 1);
                  setNotifOpen(true);
                }}
                className="relative h-9 w-9 lg:h-auto lg:w-auto lg:p-2 rounded-xl lg:rounded-lg border border-[var(--border)] bg-[var(--bg)]/60 lg:bg-transparent flex items-center justify-center hover:bg-[var(--bg)] active:scale-90 transition-transform cursor-pointer"
                aria-label="Notifications"
              >
                <Bell key={bellRingKey} className={`h-4 w-4 ${bellRingKey > 0 ? 'dp-bell-ring' : ''}`} />
                {unread > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-[var(--danger)] text-white text-[10px] flex items-center justify-center font-semibold">
                    {unread}
                  </span>
                )}
              </button>
              <div
                className="hidden lg:inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--bg)]/60 p-0.5"
                role="group"
                aria-label={isFr ? 'Taille de police' : 'Font size'}
              >
                {(() => {
                  const idx = FONT_SCALE_ORDER.indexOf(fontScale);
                  const canDec = idx > 0;
                  const canInc = idx < FONT_SCALE_ORDER.length - 1;
                  return (
                    <>
                      <button
                        type="button"
                        disabled={!canDec}
                        title={isFr ? 'Réduire la taille' : 'Decrease font size'}
                        onClick={() => canDec && setFontScale(FONT_SCALE_ORDER[idx - 1]!)}
                        className="px-2 py-1 rounded-md text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                      >
                        A-
                      </button>
                      <button
                        type="button"
                        title={isFr ? 'Réinitialiser à 100%' : 'Reset to 100%'}
                        onClick={() => setFontScale('md')}
                        className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                          fontScale === 'md'
                            ? 'bg-[var(--surface)] text-[var(--text)] shadow-2xs'
                            : 'bg-blue-50 text-[#2563EB] shadow-2xs'
                        }`}
                      >
                        {FONT_SCALE_META[fontScale].pct}
                      </button>
                      <button
                        type="button"
                        disabled={!canInc}
                        title={isFr ? 'Agrandir la taille (jusqu’à 144%)' : 'Increase font size (up to 144%)'}
                        onClick={() => canInc && setFontScale(FONT_SCALE_ORDER[idx + 1]!)}
                        className="px-2 py-1 rounded-md text-[11px] font-semibold text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface)] disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                      >
                        A+
                      </button>
                    </>
                  );
                })()}
              </div>
              <button
                type="button"
                onClick={() => setLocale(isFr ? 'en-CA' : 'fr-CA')}
                className="hidden lg:flex px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-xs font-medium items-center gap-1 hover:bg-[var(--bg)] cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5" />
                {isFr ? 'EN' : 'FR'}
              </button>
              <button
                type="button"
                onClick={toggleDark}
                aria-label="Toggle theme"
                className="hidden lg:inline-flex p-2 rounded-lg border border-[var(--border)] hover:bg-[var(--bg)] cursor-pointer"
              >
                {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <button
                  type="button"
                  onClick={() => navigate(profilePath)}
                  title={isFr ? 'Mon profil' : 'My profile'}
                  className="hidden lg:flex items-center gap-2 pl-2 pr-2 py-1 border-l border-[var(--border)] rounded-r-lg hover:bg-[var(--bg)] text-left cursor-pointer"
                >
                  <MyAvatar />
                  <div className="leading-tight">
                    <div className="text-xs font-medium">{user?.displayName}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">{isFr ? 'Profil' : 'Profile'}</div>
                  </div>
                  {user?.mustChangePassword && (
                    <KeyRound className="h-3.5 w-3.5 text-amber-600" aria-label={isFr ? 'Mot de passe temporaire' : 'Temporary password'} />
                  )}
                </button>
              <button
                type="button"
                onClick={handleLogout}
                title={isFr ? 'Déconnexion' : 'Sign out'}
                className="hidden lg:inline-flex p-2 rounded-lg border border-[var(--border)] hover:text-[var(--danger)] cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        <main ref={mainRef} className="flex-1 print:p-0 print:overflow-visible p-3.5 pb-28 lg:p-6 lg:pb-6 overflow-y-auto overflow-x-hidden scroll-smooth-panel max-lg:overscroll-y-contain">
          {/* dp-page-enter animates only on phone layouts (see index.css); desktop renders the same as before. */}
          <div key={`${pathname}#${pageKey}`} className="dp-page-enter">{children}</div>
        </main>
        <PullToRefreshIndicator pull={ptr.pull} refreshing={ptr.refreshing} ready={ptr.ready} isFr={isFr} />
      </div>

      {/* Mobile Bottom Navigation — floating pill bar, same style as the driver app */}
      <div
        data-print-hide=""
        className={`lg:hidden fixed bottom-0 inset-x-0 z-30 flex justify-center px-3 pointer-events-none transition-transform duration-300 ease-out ${navHidden && !mobileMenuOpen ? 'translate-y-[calc(100%+12px)]' : 'translate-y-0'}`}
        style={{ paddingBottom: 'max(8px, env(safe-area-inset-bottom, 0px))' }}
      >
        <nav
          aria-label="Mobile navigation"
          className="pointer-events-auto w-full max-w-md rounded-full bg-[#0F172A]/95 backdrop-blur-md border border-white/15 shadow-[0_12px_36px_rgba(15,23,42,0.35)] p-1 grid gap-1"
          style={{ gridTemplateColumns: `repeat(${mobileBottomTabs.length + 1}, minmax(0, 1fr))` }}
        >
          {mobileBottomTabs.map((tab) => {
            const isActive = !mobileMenuOpen && (pathname === tab.to || pathname.startsWith(`${tab.to}/`));
            return (
              <button
                key={tab.to}
                type="button"
                onClick={() => { haptic(); navigate(tab.to); }}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-2 rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                  isActive ? 'text-zinc-900' : 'text-zinc-300'
                }`}
              >
                {isActive && (
                  <motion.span
                    layoutId="admin-tab-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-white shadow-sm"
                  />
                )}
                <span className="relative z-10">
                  <tab.icon className="h-4 w-4" />
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span className="absolute -top-1.5 -right-3 min-w-4 h-4 px-1 rounded-full bg-[#2563EB] ring-2 ring-[#0F172A] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                      {tab.badge > 99 ? '99+' : tab.badge}
                    </span>
                  )}
                </span>
                <span className="relative z-10 truncate max-w-full px-0.5">{isFr ? tab.fr : tab.en}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => { haptic(); setMobileMenuOpen(true); }}
            className={`relative py-2 rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer transition-colors ${
              mobileMenuOpen ? 'text-zinc-900' : 'text-zinc-300'
            }`}
          >
            {mobileMenuOpen && (
              <motion.span
                layoutId="admin-tab-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-full bg-white shadow-sm"
              />
            )}
            <Menu className="h-4 w-4 relative z-10" />
            <span className="relative z-10">{isFr ? 'Menu' : 'More'}</span>
          </button>
        </nav>
      </div>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex bg-slate-950/50 backdrop-blur-[2px] dp-fade-in"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="dp-drawer-in w-[84vw] max-w-xs h-full bg-[var(--surface)] border-r border-[var(--border)] flex flex-col shadow-2xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Drawer Header */}
            <div className="px-4 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-black text-white flex items-center justify-center shrink-0 ring-1 ring-white/15">
                  <Truck className="h-4.5 w-4.5 text-white" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="font-bold tracking-tight truncate text-sm">
                    {user?.activeCompany?.tradingName || user?.activeCompany?.legalName || 'DP FleetCore'}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] truncate">
                    {user?.displayName} · {user?.role}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label={isFr ? 'Fermer le menu' : 'Close menu'}
                className="h-8 w-8 rounded-lg border border-[var(--border)] flex items-center justify-center text-[var(--text-muted)] cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Company Switcher & Quick Actions */}
            <div className="p-3 border-b border-[var(--border)] space-y-2">
              {(user?.memberships?.length ?? 0) > 1 && (
                <select
                  value={user?.activeCompany?.id ?? ''}
                  onChange={(e) => {
                    setMobileMenuOpen(false);
                    void handleSwitchCompany(e.target.value);
                  }}
                  className="w-full px-2.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-xs font-medium"
                >
                  {user?.memberships?.map((m) => (
                    <option key={m.companyId} value={m.companyId}>{m.tradingName || m.legalName}</option>
                  ))}
                </select>
              )}
              <div className="grid grid-cols-2 gap-2 text-xs">
                {can('dispatch') && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigate(`${base}/dispatch`, { state: { newJob: Date.now() } });
                  }}
                  className="col-span-2 py-2.5 px-3 rounded-xl bg-[#2563EB] text-white font-semibold flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>{isFr ? 'Nouveau travail' : 'New Job'}</span>
                </button>
                )}
                {can('maintenance') && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    navigate(`${base}/maintenance`);
                  }}
                  className="py-2 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 text-[var(--text)] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Wrench className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span className="truncate">{isFr ? 'Entretien' : 'Maintenance'}</span>
                </button>
                )}
                {can('view_reports') && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    void quickExportExcel();
                  }}
                  className="py-2 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 text-[var(--text)] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <span className="truncate">Export CSV</span>
                </button>
                )}
                <InstallMobileAppButton className="col-span-2 py-2 px-2.5 rounded-xl border border-dashed border-[#2563EB]/40 bg-blue-50/60 dark:bg-blue-950/20 text-[#2563EB] font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>{isFr ? 'Installer l’app mobile' : 'Install the mobile app'}</span>
                </InstallMobileAppButton>
              </div>
            </div>

            {/* Full Nav List */}
            <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const isActive = pathname === item.to || pathname.startsWith(`${item.to}/`);
                return (
                  <button
                    key={item.to}
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate(item.to);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-[13px] font-medium cursor-pointer text-left ${
                      isActive
                        ? 'bg-[#2563EB]/10 text-[#0F172A] border border-[#2563EB]/25 font-semibold dark:bg-[#2563EB]/20 dark:text-white'
                        : 'text-[var(--text-muted)] border border-transparent hover:bg-[var(--bg)]'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <item.icon className="h-4.5 w-4.5 shrink-0" />
                      <span className="truncate">{isFr ? item.fr : item.en}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${item.badgeTone ?? 'bg-[var(--bg)] text-[var(--text-muted)]'}`}>
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Drawer Utility Footer (Font size, Language, Dark mode, Sign out) */}
            <div className="p-3 border-t border-[var(--border)] bg-[var(--bg)]/40 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center rounded-xl border border-[var(--border)] bg-[var(--surface)] p-0.5">
                  {(() => {
                    const idx = FONT_SCALE_ORDER.indexOf(fontScale);
                    const canDec = idx > 0;
                    const canInc = idx < FONT_SCALE_ORDER.length - 1;
                    return (
                      <>
                        <button
                          type="button"
                          disabled={!canDec}
                          onClick={() => canDec && setFontScale(FONT_SCALE_ORDER[idx - 1]!)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[var(--text-muted)] disabled:opacity-35 cursor-pointer"
                        >
                          A-
                        </button>
                        <button
                          type="button"
                          onClick={() => setFontScale('md')}
                          className="px-2 py-1.5 rounded-lg text-xs font-semibold text-[#2563EB] cursor-pointer"
                        >
                          {FONT_SCALE_META[fontScale].pct}
                        </button>
                        <button
                          type="button"
                          disabled={!canInc}
                          onClick={() => canInc && setFontScale(FONT_SCALE_ORDER[idx + 1]!)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[var(--text-muted)] disabled:opacity-35 cursor-pointer"
                        >
                          A+
                        </button>
                      </>
                    );
                  })()}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLocale(isFr ? 'en-CA' : 'fr-CA')}
                    className="h-9 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Globe className="h-3.5 w-3.5" />
                    {isFr ? 'EN' : 'FR'}
                  </button>
                  <button
                    type="button"
                    onClick={toggleDark}
                    aria-label="Toggle theme"
                    className="h-9 w-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center cursor-pointer"
                  >
                    {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-2.5 px-3 rounded-xl border border-red-200 bg-red-50/70 text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>{isFr ? 'Déconnexion' : 'Sign out'}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Live Notification Center Drawer */}
      <NotificationCenter
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        canAnnounce={can('dispatch')}
        onUnreadChange={setUnread}
      />

      {/* Command Palette (Ctrl+K) */}
      {paletteOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center pt-20 p-4" onClick={() => setPaletteOpen(false)}>
          <div className="w-full max-w-lg rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--border)]">
              <Search className="h-4 w-4 text-[var(--text-muted)]" />
              <input
                autoFocus
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder={isFr ? 'Rechercher ou naviguer…' : 'Search or jump to…'}
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
              <button type="button" onClick={() => setPaletteOpen(false)} className="p-1 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-3 max-h-80 overflow-y-auto space-y-3 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { to: `${base}/dispatch`, label: isFr ? '+ Créer un travail' : '+ Create job' },
                  { to: `${base}/bills/job`, label: isFr ? 'Factures travail' : 'Job Bills' },
                  { to: `${base}/maintenance`, label: isFr ? 'Entretien' : 'Maintenance' },
                  { to: `${base}/map`, label: isFr ? 'Carte en direct' : 'Live Map' },
                ].map((a) => (
                  <button
                    key={a.to}
                    type="button"
                    onClick={() => {
                      setPaletteOpen(false);
                      navigate(a.to);
                    }}
                    className="px-2.5 py-1 rounded-md border border-[var(--border)] hover:border-[var(--primary)] cursor-pointer"
                  >
                    {a.label}
                  </button>
                ))}
              </div>
              {searchRes && (
                <div className="space-y-2">
                  {searchRes.jobs.map((j) => (
                    <button
                      key={j.id}
                      type="button"
                      onClick={() => { setPaletteOpen(false); navigate(`${base}/dispatch`); }}
                      className="w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[var(--bg)] flex justify-between cursor-pointer"
                    >
                      <span className="font-medium">{j.jobNumber} · {j.clientNameSnapshot ?? '—'}</span>
                      <span className="text-[var(--text-muted)]">{j.status}</span>
                    </button>
                  ))}
                  {searchRes.trucks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => { setPaletteOpen(false); navigate(`${base}/trucks`); }}
                      className="w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[var(--bg)] flex justify-between cursor-pointer"
                    >
                      <span className="font-medium">{t.unitNumber} ({t.plate})</span>
                      <span className="text-[var(--text-muted)]">{t.status}</span>
                    </button>
                  ))}
                  {searchRes.clients.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => { setPaletteOpen(false); navigate(`${base}/clients`); }}
                      className="w-full text-left px-2.5 py-1.5 rounded-md hover:bg-[var(--bg)] flex justify-between cursor-pointer"
                    >
                      <span className="font-medium">{c.name}</span>
                      <span className="text-[var(--text-muted)]">Client</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
