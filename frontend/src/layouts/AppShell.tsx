import { useEffect, useState, type ReactNode } from 'react';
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
} from 'lucide-react';
import { apiFetch } from '../services/api/client.ts';
import { FONT_SCALE_META, FONT_SCALE_ORDER, useAuthStore } from '../stores/authStore.ts';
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
  pendingTimesheets: number;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, accessToken, clearSession, updateActiveCompany, locale, setLocale, dark, toggleDark, fontScale, setFontScale } = useAuthStore();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const slug = user?.activeCompany?.slug ?? 'veloce-transport';
  const base = `/app/${slug}`;
  const [collapsed, setCollapsed] = useState(false);
  const [unread, setUnread] = useState(0);
  const [counts, setCounts] = useState<SidebarCounts | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchRes, setSearchRes] = useState<SearchResults | null>(null);

  const isFr = locale === 'fr-CA';

  useEffect(() => {
    if (!accessToken) return;
    void apiFetch<{ unreadCount: number }>('/api/v1/notifications', { token: accessToken })
      .then((r) => setUnread(r.unreadCount))
      .catch(() => undefined);

    void Promise.all([
      apiFetch<{ counts: { clients: number; drivers: number; trucks: number; jobs: number } }>('/api/v1/dashboard', { token: accessToken }),
      apiFetch<{ maintenance: { openWorkOrders: number }; pendingApprovals: { documents: number; timesheets: number } }>('/api/v1/reports/overview', { token: accessToken }),
    ])
      .then(([d, r]) => {
        setCounts({
          trucks: d.counts.trucks,
          drivers: d.counts.drivers,
          clients: d.counts.clients,
          jobs: d.counts.jobs,
          openWorkOrders: r.maintenance.openWorkOrders,
          pendingDocs: r.pendingApprovals.documents,
          pendingTimesheets: r.pendingApprovals.timesheets,
        });
      })
      .catch(() => undefined);
  }, [accessToken]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
      if (e.key === 'Escape') setPaletteOpen(false);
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
  const allNavItems: Array<{ to: string; icon: typeof LayoutDashboard; fr: string; en: string; ability: Ability; badge?: number; badgeTone?: string }> = [
    { to: `${base}/dashboard`, icon: LayoutDashboard, fr: 'Tableau de bord', en: 'Dashboard', ability: 'dashboard' },
    { to: `${base}/dispatch`, icon: CalendarRange, fr: 'Répartition', en: 'Dispatch Board', ability: 'dispatch', badge: counts?.jobs },
    { to: `${base}/trucks`, icon: Truck, fr: 'Camions', en: 'Fleet', ability: 'dispatch', badge: counts?.trucks },
    { to: `${base}/drivers`, icon: Users, fr: 'Chauffeurs', en: 'Drivers', ability: 'dispatch', badge: counts?.drivers },
    { to: `${base}/clients`, icon: Building2, fr: 'Clients', en: 'Clients', ability: 'dispatch', badge: counts?.clients },
    { to: `${base}/requests`, icon: FileCheck2, fr: 'Demandes clients', en: 'Client Requests', ability: 'manage_client_requests' },
    { to: `${base}/bills/job`, icon: FileCheck2, fr: 'Factures travail', en: 'Job Bills', ability: 'dispatch', badge: counts?.pendingDocs, badgeTone: 'bg-amber-500/20 text-amber-600' },
    { to: `${base}/bills/gas`, icon: Fuel, fr: 'Factures carburant', en: 'Gas Bills', ability: 'dispatch' },
    { to: `${base}/bills/other`, icon: FileCheck2, fr: 'Autres factures', en: 'Other Bills', ability: 'dispatch' },
    { to: `${base}/timesheets`, icon: Clock, fr: 'Feuilles de temps', en: 'Timesheets', ability: 'approve_timesheets', badge: counts?.pendingTimesheets, badgeTone: 'bg-blue-500/20 text-blue-600' },
    { to: `${base}/maintenance`, icon: Wrench, fr: 'Entretien', en: 'Maintenance', ability: 'dispatch', badge: counts?.openWorkOrders, badgeTone: 'bg-amber-500/20 text-amber-600' },
    { to: `${base}/snow`, icon: CalendarRange, fr: 'Neige', en: 'Snow', ability: 'dispatch' },
    { to: `${base}/documents`, icon: FileCheck2, fr: 'Documents', en: 'Documents', ability: 'upload_documents' },
    { to: `${base}/map`, icon: Smartphone, fr: 'Carte en direct', en: 'Live Map', ability: 'live_map' },
    { to: `${base}/reports`, icon: BarChart3, fr: 'Rapports & Exports', en: 'Reports & Exports', ability: 'view_reports' },
    { to: `${base}/settings`, icon: Settings, fr: 'Paramètres & Audit', en: 'Settings & Audit', ability: 'settings' },
    { to: `${base}/driver`, icon: Smartphone, fr: 'Portail chauffeur', en: 'Driver Portal', ability: 'driver_portal' },
  ];
  const navItems = allNavItems.filter((item) => can(item.ability));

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
    await apiFetch('/api/v1/auth/logout', { method: 'POST', token: accessToken }).catch(() => undefined);
    clearSession();
  }

  return (
    <div className="h-screen overflow-hidden flex bg-[var(--bg)] text-[var(--text)]">
      {/* Fixed Collapsible Sidebar */}
      <aside
        className={`${collapsed ? 'w-16' : 'w-64'} h-screen shrink-0 border-r border-[var(--border)] bg-[var(--surface)] flex flex-col transition-all duration-150`}
      >
        <div className="h-14 px-3 border-b border-[var(--border)] flex items-center justify-between">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="h-8 w-8 rounded-lg bg-[#0F172A] text-white flex items-center justify-center shrink-0 ring-1 ring-[#2563EB]/30">
              <Truck className="h-4 w-4 text-[#F59E0B]" />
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
              <button
                type="button"
                onClick={() => navigate(`${base}/dispatch`)}
                className="w-full py-2 px-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] hover:-translate-y-0.5 hover:shadow-sm text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isFr ? 'Nouveau travail' : 'New Job'}</span>
              </button>
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => navigate(`${base}/maintenance`)}
                  className="py-1.5 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 hover:bg-[var(--bg)] hover:border-zinc-300 text-[var(--text)] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Wrench className="h-3 w-3 text-[var(--text-muted)]" />
                  <span className="truncate">{isFr ? 'Entretien' : 'Maintenance'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void quickExportExcel()}
                  className="py-1.5 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 hover:bg-[var(--bg)] hover:border-zinc-300 text-[var(--text)] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="h-3 w-3 text-[var(--text-muted)]" />
                  <span className="truncate">{isFr ? 'Export CSV' : 'Export CSV'}</span>
                </button>
              </div>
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
                    : 'text-[var(--text-muted)] border border-transparent hover:bg-[#F8FAFC] hover:text-[#0F172A] hover:translate-x-0.5 dark:hover:bg-white/[0.05]'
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
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <header className="h-14 shrink-0 z-20 border-b border-[var(--border)] bg-[var(--surface)] px-5 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--text-muted)] w-full max-w-sm hover:border-[var(--primary)]/50 cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
            <span className="flex-1 text-left truncate">
              {isFr ? 'Rechercher camions, chauffeurs, travaux…' : 'Search trucks, drivers, jobs…'}
            </span>
            <kbd className="px-1.5 py-0.5 text-[10px] rounded border border-[var(--border)] bg-[var(--surface)]">Ctrl K</kbd>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(`${base}/settings`)}
              className="relative p-2 rounded-lg border border-[var(--border)] hover:bg-[var(--bg)] cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unread > 0 && (
                <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-[var(--danger)] text-white text-[10px] flex items-center justify-center">
                  {unread}
                </span>
              )}
            </button>
            <div
              className="hidden sm:inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--bg)]/60 p-0.5"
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
              className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-xs font-medium flex items-center gap-1 hover:bg-[var(--bg)] cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5" />
              {isFr ? 'EN' : 'FR'}
            </button>
            <button
              type="button"
              onClick={toggleDark}
              aria-label="Toggle theme"
              className="p-2 rounded-lg border border-[var(--border)] hover:bg-[var(--bg)] cursor-pointer"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <div className="hidden md:flex items-center gap-2 pl-2 border-l border-[var(--border)]">
              <div className="h-8 w-8 rounded-full bg-[var(--primary)] text-white text-xs font-semibold flex items-center justify-center">
                {(user?.displayName ?? 'VF').slice(0, 2).toUpperCase()}
              </div>
              <div className="leading-tight">
                <div className="text-xs font-medium">{user?.displayName}</div>
                <div className="text-[11px] text-[var(--text-muted)]">{user?.role}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title={isFr ? 'Déconnexion' : 'Sign out'}
              className="p-2 rounded-lg border border-[var(--border)] hover:text-[var(--danger)] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 overflow-y-auto scroll-smooth-panel">{children}</main>
      </div>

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
                  { to: '/dispatch', label: isFr ? '+ Créer un travail' : '+ Create job' },
                  { to: '/tickets', label: isFr ? 'Vérifier billets' : 'Review tickets' },
                  { to: '/garage', label: isFr ? 'Ouvrir bon de travail' : 'Open work order' },
                  { to: '/driver', label: isFr ? 'Mode Chauffeur' : 'Driver PWA' },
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
                      onClick={() => { setPaletteOpen(false); navigate('/dispatch'); }}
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
                      onClick={() => { setPaletteOpen(false); navigate('/trucks'); }}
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
                      onClick={() => { setPaletteOpen(false); navigate('/clients'); }}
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
