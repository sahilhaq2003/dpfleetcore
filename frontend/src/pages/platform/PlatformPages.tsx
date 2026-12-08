import { appConfirm, appPrompt } from '../../components/ui/AppDialog';
import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  ShieldCheck,
  LayoutDashboard,
  ClipboardCheck,
  Building2,
  ScrollText,
  Activity,
  LogOut,
  CheckCircle2,
  XCircle,
  MessageSquarePlus,
  PauseCircle,
  PlayCircle,
  Globe,
  Menu,
  X,
  Bell,
  KeyRound,
  UserRound,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { apiFetch, ApiClientError } from '../../services/api/client.ts';
import { useAuthStore } from '../../stores/authStore.ts';
import { CARD_ACCENT, DataLoadingCard } from '../../components/ui/WorkspacePrimitives.tsx';
import { signOut } from '../../components/ui/LoadingDots.tsx';
import { NotificationCenter } from '../../components/ui/NotificationCenter.tsx';

export function PlatformShell({ children }: { children: ReactNode }) {
  const { user, accessToken, clearSession, locale, setLocale } = useAuthStore();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const isFr = locale === 'fr-CA';

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const nav = [
    { to: '/platform/dashboard', icon: LayoutDashboard, fr: 'Vue Plateforme', en: 'Platform Overview', shortFr: 'Accueil', shortEn: 'Overview' },
    { to: '/platform/applications', icon: ClipboardCheck, fr: 'Demandes entreprises', en: 'Company Applications', shortFr: 'Demandes', shortEn: 'Apps' },
    { to: '/platform/companies', icon: Building2, fr: 'Registre entreprises', en: 'Companies', shortFr: 'Tenants', shortEn: 'Companies' },
    { to: '/platform/audit', icon: ScrollText, fr: 'Audit plateforme', en: 'Platform Audit', shortFr: 'Audit', shortEn: 'Audit' },
    { to: '/platform/system-health', icon: Activity, fr: 'Santé système', en: 'System Health', shortFr: 'Santé', shortEn: 'Health' },
  ];
  const activeNav = nav.find((n) => pathname === n.to);

  async function logout() {
    await signOut(accessToken);
    navigate('/login');
  }

  return (
    <div className="h-[100dvh] lg:h-screen overflow-hidden flex bg-[var(--bg)] text-[var(--text)]">
      {/* Desktop Sidebar (untouched) */}
      <aside className="hidden lg:flex w-64 h-screen shrink-0 bg-[#0F172A] text-slate-100 flex-col border-r border-slate-800">
        <div className="h-14 px-4 border-b border-slate-800 flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-[#2563EB] flex items-center justify-center">
            <ShieldCheck className="h-4 w-4 text-white" />
          </div>
          <div className="leading-tight">
            <div className="font-bold text-sm">DP FleetCore</div>
            <div className="text-[10px] text-[#F59E0B] font-semibold">DULAN PROGICIEL · ADMIN</div>
          </div>
        </div>
        <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto no-scrollbar">
          {nav.map((item) => {
            const isActive = pathname === item.to;
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => navigate(item.to)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer text-left ${
                  isActive ? 'bg-white text-zinc-900 font-semibold shadow-xs' : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white hover:translate-x-0.5'
                }`}
              >
                <item.icon className="h-4 w-4" />
                <span>{isFr ? item.fr : item.en}</span>
              </button>
            );
          })}
        </nav>
        <div className="p-3 border-t border-slate-800 space-y-2 text-xs">
          <button
            type="button"
            onClick={() => setNotifOpen(true)}
            className="w-full py-2 px-3 rounded-xl bg-slate-800/90 hover:bg-slate-800 text-slate-100 flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2 font-semibold">
              <Bell className="h-3.5 w-3.5 text-[#F59E0B]" />
              <span>{isFr ? 'Notifications' : 'Notifications'}</span>
            </span>
            {unread > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold">{unread}</span>
            )}
          </button>
          <button type="button" onClick={() => { setMobileMenuOpen(false); navigate('/platform/profile'); }} className={`w-full py-2 px-3 rounded-xl flex items-center gap-2 text-left cursor-pointer ${pathname === '/platform/profile' ? 'bg-white text-zinc-900' : 'bg-slate-800/60 hover:bg-slate-800 text-slate-200'}`}>
            <UserRound className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0"><span className="block font-semibold">{isFr ? 'Mon profil' : 'My profile'}</span><span className="block truncate text-[10px] opacity-70">{user?.email}</span></span>
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={() => setLocale(isFr ? 'en-CA' : 'fr-CA')} className="flex-1 py-1.5 rounded bg-slate-800 text-slate-200 flex items-center justify-center gap-1 cursor-pointer">
              <Globe className="h-3.5 w-3.5" /> {isFr ? 'EN' : 'FR'}
            </button>
            <button type="button" onClick={() => void logout()} className="flex-1 py-1.5 rounded bg-red-500/20 text-red-300 flex items-center justify-center gap-1 cursor-pointer">
              <LogOut className="h-3.5 w-3.5" /> {isFr ? 'Sortir' : 'Logout'}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 h-[100dvh] lg:h-screen overflow-hidden">
        {/* Mobile Super Admin Top Bar */}
        <header className="lg:hidden shrink-0 z-20 bg-[#0F172A] text-white border-b border-slate-800 pt-[env(safe-area-inset-top)]">
          <div className="h-14 px-3.5 flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label={isFr ? 'Ouvrir le menu' : 'Open menu'}
                className="h-9 w-9 rounded-xl bg-white/10 flex items-center justify-center text-white active:scale-95 shrink-0 cursor-pointer"
              >
                <Menu className="h-4.5 w-4.5" />
              </button>
              <div className="h-8 w-8 rounded-lg bg-[#2563EB] flex items-center justify-center shrink-0">
                <ShieldCheck className="h-4 w-4 text-white" />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="font-bold text-sm truncate">
                  {activeNav ? (isFr ? activeNav.fr : activeNav.en) : 'DP FleetCore'}
                </div>
                <div className="text-[10px] text-[#F59E0B] font-semibold truncate">SUPER ADMIN</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                aria-label="Notifications"
                className="relative h-9 w-9 rounded-xl bg-white/10 text-white flex items-center justify-center cursor-pointer"
              >
                <Bell className="h-4 w-4" />
                {unread > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unread}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setLocale(isFr ? 'en-CA' : 'fr-CA')}
                className="h-9 px-2.5 rounded-xl bg-white/10 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5" /> {isFr ? 'EN' : 'FR'}
              </button>
              <button
                type="button"
                onClick={() => void logout()}
                aria-label={isFr ? 'Déconnexion' : 'Logout'}
                className="h-9 w-9 rounded-xl bg-red-500/20 text-red-300 flex items-center justify-center cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-3.5 pb-24 lg:p-6 lg:pb-6 overflow-y-auto overflow-x-hidden scroll-smooth-panel">{children}</main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Super Admin mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-[#0F172A]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(15,23,42,0.2)]"
      >
        <div className="grid grid-cols-5 h-15 px-1">
          {nav.map((item) => {
            const isActive = pathname === item.to;
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => navigate(item.to)}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer transition-colors ${
                  isActive ? 'text-[#F59E0B] font-semibold' : 'text-slate-400'
                }`}
              >
                {isActive && <span className="absolute top-0 inset-x-3 h-0.5 rounded-b-full bg-[#F59E0B]" />}
                <item.icon className="h-5 w-5" />
                <span className="truncate max-w-full px-0.5">{isFr ? item.shortFr : item.shortEn}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Slide-Over Navy Drawer */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex bg-slate-950/60 backdrop-blur-[2px]"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-[82vw] max-w-xs h-full bg-[#0F172A] text-slate-100 border-r border-slate-800 flex flex-col shadow-2xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-[#2563EB] flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-4.5 w-4.5 text-white" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="font-bold text-sm truncate">DP FleetCore</div>
                  <div className="text-[10px] text-[#F59E0B] font-semibold truncate">SUPER ADMIN PORTAL</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="h-8 w-8 rounded-lg bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
              {nav.map((item) => {
                const isActive = pathname === item.to;
                return (
                  <button
                    key={item.to}
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      navigate(item.to);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium cursor-pointer text-left ${
                      isActive ? 'bg-white text-zinc-900 font-semibold shadow-xs' : 'text-zinc-300 hover:bg-white/[0.06]'
                    }`}
                  >
                    <item.icon className="h-4.5 w-4.5 shrink-0" />
                    <span>{isFr ? item.fr : item.en}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-3.5 border-t border-slate-800 space-y-2.5 text-xs">
              <button type="button" onClick={() => { setMobileMenuOpen(false); navigate('/platform/profile'); }} className={`w-full py-2 px-3 rounded-xl flex items-center gap-2 text-left cursor-pointer ${pathname === '/platform/profile' ? 'bg-white text-zinc-900' : 'bg-slate-800/60 hover:bg-slate-800 text-slate-200'}`}>
            <UserRound className="h-3.5 w-3.5 shrink-0" />
            <span className="min-w-0"><span className="block font-semibold">{isFr ? 'Mon profil' : 'My profile'}</span><span className="block truncate text-[10px] opacity-70">{user?.email}</span></span>
          </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => setLocale(isFr ? 'en-CA' : 'fr-CA')} className="flex-1 py-2 rounded-xl bg-slate-800 text-slate-200 flex items-center justify-center gap-1.5 font-semibold cursor-pointer">
                  <Globe className="h-3.5 w-3.5" /> {isFr ? 'EN' : 'FR'}
                </button>
                <button type="button" onClick={() => void logout()} className="flex-1 py-2 rounded-xl bg-red-500/20 text-red-300 flex items-center justify-center gap-1.5 font-semibold cursor-pointer">
                  <LogOut className="h-3.5 w-3.5" /> {isFr ? 'Sortir' : 'Logout'}
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}
      <NotificationCenter
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        onUnreadChange={setUnread}
      />
    </div>
  );
}

// ── 1. Platform Dashboard (/platform/dashboard) ────────────────────────────
export function PlatformDashboardPage() {
  const { accessToken, locale } = useAuthStore();
  const navigate = useNavigate();
  const isFr = locale === 'fr-CA';
  const [data, setData] = useState<{
    kpis: Record<string, number>;
    appsByStatus: Record<string, number>;
    recentApplications: Array<{ id: string; applicationReference: string; legalName: string; country: string; status: string; submittedAt: string }>;
    recentAudit: Array<{ id: string; action: string; entityType: string; at: string; reason: string | null }>;
  } | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    void apiFetch<NonNullable<typeof data>>('/api/v1/platform/dashboard', { token: accessToken }).then(setData);
  }, [accessToken]);

  if (!data) {
    return <DataLoadingCard label={isFr ? 'Chargement de la plateforme…' : 'Loading platform overview…'} />;
  }

  const chartData = Object.entries(data?.appsByStatus ?? {}).map(([status, count]) => ({ status, count }));

  return (
    <div className="space-y-4 sm:space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg sm:text-xl font-bold">{isFr ? 'Tableau de bord Super Administrateur' : 'Platform Super Admin Dashboard'}</h1>
          <p className="text-xs text-[var(--text-muted)]">{isFr ? 'Statistiques agrégées multi-entreprises en temps réel' : 'Real-time aggregate multi-tenant platform metrics'}</p>
        </div>
        <button type="button" onClick={() => navigate('/platform/applications')} className="w-full sm:w-auto px-3.5 py-2 sm:py-1.5 rounded-xl sm:rounded-lg bg-[var(--primary)] text-white text-xs font-semibold cursor-pointer">
          {isFr ? 'Réviser les demandes' : 'Review Applications'}
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: isFr ? 'Demandes totales' : 'Total Apps', val: data?.kpis.totalApplications ?? 0, accent: 'blue' as const },
          { label: isFr ? 'En attente' : 'Pending', val: data?.kpis.pendingApplications ?? 0, accent: 'amber' as const },
          { label: isFr ? 'Entreprises actives' : 'Active Companies', val: data?.kpis.activeCompanies ?? 0, accent: 'emerald' as const },
          { label: isFr ? 'Suspendues' : 'Suspended', val: data?.kpis.suspendedCompanies ?? 0, accent: 'rose' as const },
          { label: isFr ? 'Total camions' : 'Total Trucks', val: data?.kpis.totalTrucks ?? 0, accent: 'teal' as const },
          { label: isFr ? 'Total chauffeurs' : 'Total Drivers', val: data?.kpis.totalDrivers ?? 0, accent: 'violet' as const },
        ].map((k) => (
          <div key={k.label} className={`relative overflow-hidden rounded-xl border ${CARD_ACCENT[k.accent].card} p-3.5 sm:p-4 hover:shadow-md transition-shadow`}>
            <div className="text-[11px] text-[var(--text-muted)]">{k.label}</div>
            <div className="text-2xl font-bold tabular-nums mt-1">{k.val}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-4 sm:gap-6">
        <section className="lg:col-span-2 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5 space-y-4 overflow-hidden">
          <h2 className="text-sm font-semibold">{isFr ? 'Demandes récentes' : 'Recent Company Applications'}</h2>
          {/* Mobile Application Cards */}
          <div className="sm:hidden space-y-2.5">
            {(data?.recentApplications ?? []).map((a) => (
              <div
                key={a.id}
                onClick={() => navigate('/platform/applications')}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/40 p-3 text-xs space-y-1 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold truncate">{a.applicationReference}</span>
                  <span className="px-2 py-0.5 rounded-full bg-[var(--primary)]/15 text-[var(--primary)] text-[10px] font-semibold shrink-0">{a.status}</span>
                </div>
                <div className="font-semibold truncate">{a.legalName}</div>
                <div className="text-[11px] text-[var(--text-muted)]">{a.country}</div>
              </div>
            ))}
          </div>
          {/* Desktop Table (untouched) */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="border-b border-[var(--border)] text-left text-[var(--text-muted)]"><th className="py-2">Ref</th><th className="py-2">Company</th><th className="py-2">Country</th><th className="py-2">Status</th></tr></thead>
              <tbody className="divide-y divide-[var(--border)]">
                {(data?.recentApplications ?? []).map((a) => (
                  <tr key={a.id} className="hover:bg-[var(--bg)]/50 cursor-pointer" onClick={() => navigate('/platform/applications')}>
                    <td className="py-2.5 font-mono font-semibold">{a.applicationReference}</td>
                    <td className="py-2.5 font-medium">{a.legalName}</td>
                    <td className="py-2.5">{a.country}</td>
                    <td className="py-2.5"><span className="px-2 py-0.5 rounded-full bg-[var(--primary)]/15 text-[var(--primary)] text-[11px] font-medium">{a.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {chartData.length > 0 && (
            <div className="h-44 pt-3 border-t border-[var(--border)]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <XAxis dataKey="status" tick={{ fontSize: 10 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#2563EB" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5 space-y-3 overflow-hidden">
          <h2 className="text-sm font-semibold">{isFr ? 'Activité plateforme' : 'Recent Platform Activity'}</h2>
          <div className="space-y-2 text-xs">
            {(data?.recentAudit ?? []).map((l) => (
              <div key={l.id} className="p-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)]/40">
                <div className="font-semibold text-[11px]">{l.action}</div>
                <div className="text-[10px] text-[var(--text-muted)]">{l.entityType} · {l.at.slice(0, 19).replace('T', ' ')}</div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

// ── 2. Platform Applications Split-Screen Review (/platform/applications) ──
export function PlatformApplicationsPage() {
  const { accessToken, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [items, setItems] = useState<Array<{
    id: string;
    applicationReference: string;
    legalName: string;
    tradingName: string | null;
    registrationNumber: string | null;
    country: string;
    city: string | null;
    companyEmail: string;
    proposedOwnerFirstName: string;
    proposedOwnerLastName: string;
    proposedOwnerEmail: string;
    fleetInformation: Record<string, unknown>;
    emailVerified: boolean;
    status: string;
    submittedAt: string;
  }>>([]);
  const [selected, setSelected] = useState<(typeof items)[number] | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [activationInfo, setActivationInfo] = useState<{ slug: string; activationToken?: string; activationLink?: string; reissued?: boolean } | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function load() {
    if (!accessToken) return;
    const res = await apiFetch<{ items: typeof items }>('/api/v1/platform/applications', { token: accessToken });
    setItems(res.items);
    if (selected) {
      const updated = res.items.find((x) => x.id === selected.id) ?? null;
      setSelected(updated);
    } else if (res.items[0]) {
      setSelected(res.items[0]);
    }
    setInitialLoading(false);
  }
  useEffect(() => { void load(); }, [accessToken]);

  async function approve() {
    if (!accessToken || !selected) return;
    if (!(await appConfirm({
      title: isFr ? 'Approuver la demande ?' : 'Approve application?',
      message: isFr ? `Approuver ${selected.legalName} et provisionner son espace ?` : `Approve ${selected.legalName} and provision workspace?`,
      tone: 'success',
      confirmLabel: isFr ? 'Approuver' : 'Approve',
      cancelLabel: isFr ? 'Annuler' : 'Cancel',
    }))) return;
    setError(null);
    try {
      const res = await apiFetch<{ company: { slug: string }; activationToken?: string; activationLink?: string }>(
        `/api/v1/platform/applications/${selected.id}/approve`,
        { method: 'POST', token: accessToken },
      );
      setActivationInfo({ slug: res.company.slug, activationToken: res.activationToken, activationLink: res.activationLink });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}` : 'Approval failed');
    }
  }

  async function reissueActivationKey() {
    if (!accessToken || !selected) return;
    if (!(await appConfirm({
      title: isFr ? 'Nouvelle clé d’activation ?' : 'Issue a new activation key?',
      message: isFr ? `Émettre une nouvelle clé d’activation pour ${selected.legalName} ? L’ancienne clé sera annulée.` : `Issue a new activation key for ${selected.legalName}? The previous key will be invalidated.`,
      tone: 'warning',
      confirmLabel: isFr ? 'Émettre' : 'Issue key',
      cancelLabel: isFr ? 'Annuler' : 'Cancel',
    }))) return;
    setError(null);
    try {
      const res = await apiFetch<{ company: { slug: string }; activationToken: string; activationLink: string }>(
        `/api/v1/platform/applications/${selected.id}/reissue-activation`,
        { method: 'POST', token: accessToken },
      );
      setActivationInfo({ slug: res.company.slug, activationToken: res.activationToken, activationLink: res.activationLink, reissued: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}` : 'Reissue failed');
    }
  }

  async function reject() {
    if (!accessToken || !selected) return;
    const reason = await appPrompt({
      title: isFr ? 'Rejeter la demande' : 'Reject application',
      tone: 'danger',
      confirmLabel: isFr ? 'Rejeter' : 'Reject',
      cancelLabel: isFr ? 'Annuler' : 'Cancel',
      input: { label: isFr ? 'Raison du rejet' : 'Rejection reason', required: true, minLength: 5, multiline: true },
    });
    if (!reason || reason.length < 5) return;
    await apiFetch(`/api/v1/platform/applications/${selected.id}/reject`, {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({ reason, applicantExplanation: reason }),
    });
    await load();
  }

  async function requestInfo() {
    if (!accessToken || !selected) return;
    const message = await appPrompt({
      title: isFr ? 'Demander des informations' : 'Request information',
      tone: 'primary',
      confirmLabel: isFr ? 'Envoyer' : 'Send request',
      cancelLabel: isFr ? 'Annuler' : 'Cancel',
      input: { label: isFr ? 'Information supplémentaire requise' : 'Additional information requested', required: true, minLength: 5, multiline: true },
    });
    if (!message || message.length < 5) return;
    await apiFetch(`/api/v1/platform/applications/${selected.id}/request-information`, {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({ message }),
    });
    await load();
  }

  async function addNote() {
    if (!accessToken || !selected || !note.trim()) return;
    await apiFetch(`/api/v1/platform/applications/${selected.id}/notes`, {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({ body: note.trim() }),
    });
    setNote('');
  }

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <h1 className="text-xl font-bold">{isFr ? 'Demandes d’accès entreprises' : 'Company Applications'}</h1>
      {activationInfo && (
        <div className="rounded-xl border border-[var(--success)]/40 bg-[var(--success)]/10 p-4 text-xs space-y-2">
          <div className="font-bold text-[var(--success)]">
            {activationInfo.reissued
              ? isFr ? `Nouvelle clé d’activation émise : /app/${activationInfo.slug}` : `New activation key issued: /app/${activationInfo.slug}`
              : isFr ? `Entreprise provisionnée : /app/${activationInfo.slug}` : `Company provisioned: /app/${activationInfo.slug}`}
          </div>
          {activationInfo.activationToken && (
            <div className="font-mono break-all bg-white/80 dark:bg-black/20 rounded-lg p-2 border border-[var(--border)]">
              <strong>{isFr ? 'Clé d’activation :' : 'Activation Key:'}</strong> {activationInfo.activationToken}
            </div>
          )}
          {activationInfo.activationLink && (
            <div className="font-mono break-all">
              {isFr ? 'Lien d’activation :' : 'Activation link:'}{' '}
              <a href={activationInfo.activationLink} className="underline text-[var(--primary)]">{activationInfo.activationLink}</a>
            </div>
          )}
        </div>
      )}
      {initialLoading ? (
        <DataLoadingCard label={isFr ? 'Chargement des demandes…' : 'Loading company applications…'} />
      ) : (
      <div className="grid lg:grid-cols-12 gap-4 sm:gap-5">
        <div className="lg:col-span-5 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2 max-h-[320px] lg:max-h-[620px] overflow-y-auto">
          {items.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => { setSelected(a); setActivationInfo(null); }}
              className={`w-full text-left p-3 rounded-lg border text-xs cursor-pointer ${selected?.id === a.id ? 'border-[var(--primary)] bg-[var(--primary)]/8' : 'border-[var(--border)]'}`}
            >
              <div className="flex justify-between items-center gap-2">
                <span className="font-mono font-bold truncate">{a.applicationReference}</span>
                <span className="px-2 py-0.5 rounded-full bg-[var(--bg)] text-[10px] font-semibold shrink-0">{a.status}</span>
              </div>
              <div className="font-semibold mt-1 truncate">{a.legalName}</div>
              <div className="text-[11px] text-[var(--text-muted)] truncate">{a.proposedOwnerEmail} · {a.country}</div>
            </button>
          ))}
        </div>

        <div className="lg:col-span-7 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5 space-y-4 text-xs overflow-hidden">
          {selected ? (
            <>
              <div className="flex justify-between items-start">
                <div>
                  <h2 className="text-base font-bold">{selected.legalName}</h2>
                  <div className="text-[var(--text-muted)] font-mono">{selected.applicationReference} · {selected.registrationNumber ?? '—'}</div>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[var(--primary)]/15 text-[var(--primary)] font-semibold">{selected.status}</span>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 p-3 rounded-xl bg-[var(--bg)]">
                <div><strong>{isFr ? 'Propriétaire proposé :' : 'Proposed Owner:'}</strong> {selected.proposedOwnerFirstName} {selected.proposedOwnerLastName}</div>
                <div><strong>Email :</strong> {selected.proposedOwnerEmail} ({selected.emailVerified ? '✓ Verified' : 'Unverified'})</div>
                <div><strong>{isFr ? 'Ville / Pays :' : 'City / Country:'}</strong> {selected.city ?? '—'}, {selected.country}</div>
                <div><strong>{isFr ? 'Flotte :' : 'Fleet:'}</strong> {JSON.stringify(selected.fleetInformation)}</div>
              </div>

              {error && <p className="text-[var(--danger)]">{error}</p>}

              {selected.status === 'APPROVED' && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border)]">
                  <button
                    type="button"
                    onClick={() => void reissueActivationKey()}
                    className="px-4 py-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {isFr ? 'Émettre une nouvelle clé d’activation' : 'Issue New Activation Key'}
                  </button>
                </div>
              )}

              {!['APPROVED', 'REJECTED', 'WITHDRAWN'].includes(selected.status) && (
                <div className="flex flex-wrap gap-2 pt-2 border-t border-[var(--border)]">
                  <button type="button" onClick={() => void approve()} className="px-4 py-2 rounded-lg bg-[var(--success)] text-white font-semibold flex items-center gap-1.5 cursor-pointer">
                    <CheckCircle2 className="h-4 w-4" /> {isFr ? 'Approuver & Provisionner' : 'Approve & Provision'}
                  </button>
                  <button type="button" onClick={() => void requestInfo()} className="px-3.5 py-2 rounded-lg border border-amber-500/50 text-amber-600 font-semibold flex items-center gap-1.5 cursor-pointer">
                    <MessageSquarePlus className="h-4 w-4" /> {isFr ? 'Demander info' : 'Request Info'}
                  </button>
                  <button type="button" onClick={() => void reject()} className="px-3.5 py-2 rounded-lg border border-[var(--danger)]/50 text-[var(--danger)] font-semibold flex items-center gap-1.5 cursor-pointer">
                    <XCircle className="h-4 w-4" /> {isFr ? 'Rejeter' : 'Reject'}
                  </button>
                </div>
              )}

              <div className="pt-3 border-t border-[var(--border)] space-y-2">
                <div className="font-semibold">{isFr ? 'Note interne (non visible par le demandeur)' : 'Internal Review Note (hidden from applicant)'}</div>
                <div className="flex gap-2">
                  <input value={note} onChange={(e) => setNote(e.target.value)} className="flex-1 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-transparent" />
                  <button type="button" onClick={() => void addNote()} className="px-3 py-1.5 rounded-lg border border-[var(--border)] font-medium cursor-pointer">{isFr ? 'Ajouter' : 'Add'}</button>
                </div>
              </div>
            </>
          ) : (
            <p className="text-[var(--text-muted)]">{isFr ? 'Sélectionnez une demande.' : 'Select an application.'}</p>
          )}
        </div>
      </div>
      )}
    </div>
  );
}

// ── 3. Platform Company Register (/platform/companies) ─────────────────────
export function PlatformCompaniesPage() {
  const { accessToken, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [items, setItems] = useState<Array<{
    id: string;
    legalName: string;
    slug: string;
    country: string;
    status: string;
    owner: { id: string; email: string | null; displayName: string; active: boolean } | null;
    adminAccounts: Array<{ id: string; email: string | null; displayName: string; active: boolean; roleKey: string }>;
    usage: { users: number; trucks: number; drivers: number; jobs: number };
    entitlement: { planName: string; maxTrucks: number | null } | null;
  }>>([]);

  const [initialLoading, setInitialLoading] = useState(true);
  const [credentialEditor, setCredentialEditor] = useState<{
    companyId: string;
    companyName: string;
    userId: string;
    email: string;
    originalEmail: string;
    password: string;
  } | null>(null);
  const [credentialBusy, setCredentialBusy] = useState(false);
  const [credentialMessage, setCredentialMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  async function load() {
    if (!accessToken) return;
    const res = await apiFetch<{ items: typeof items }>('/api/v1/platform/companies', { token: accessToken });
    setItems(res.items);
    setInitialLoading(false);
  }
  useEffect(() => { void load(); }, [accessToken]);

  function editAdminCredentials(company: (typeof items)[number]) {
    const account = company.adminAccounts[0];
    if (!account) return;
    setCredentialEditor({
      companyId: company.id,
      companyName: company.legalName,
      userId: account.id,
      email: account.email ?? '',
      originalEmail: account.email ?? '',
      password: '',
    });
    setCredentialMessage(null);
  }

  function chooseAdminAccount(company: (typeof items)[number], userId: string) {
    const account = company.adminAccounts.find((candidate) => candidate.id === userId);
    if (!account) return;
    setCredentialEditor((current) => current ? {
      ...current,
      userId: account.id,
      email: account.email ?? '',
      originalEmail: account.email ?? '',
      password: '',
    } : current);
    setCredentialMessage(null);
  }

  async function saveAdminCredentials() {
    if (!accessToken || !credentialEditor) return;
    const email = credentialEditor.email.trim().toLowerCase();
    const emailChanged = email !== credentialEditor.originalEmail.toLowerCase();
    if (!emailChanged && !credentialEditor.password) {
      setCredentialMessage({ tone: 'danger', text: isFr ? 'Modifiez le courriel ou entrez un nouveau mot de passe.' : 'Change the email or enter a new password.' });
      return;
    }
    setCredentialBusy(true);
    setCredentialMessage(null);
    try {
      const result = await apiFetch<{ email: string | null; emailSent: boolean | null }>(
        `/api/v1/platform/companies/${credentialEditor.companyId}/admin-accounts/${credentialEditor.userId}/credentials`,
        {
          method: 'PATCH',
          token: accessToken,
          body: JSON.stringify({
            ...(emailChanged ? { email } : {}),
            ...(credentialEditor.password ? { password: credentialEditor.password } : {}),
          }),
        },
      );
      const delivery = result.emailSent === false
        ? (isFr ? ' Le courriel de notification n’a pas pu être envoyé.' : ' The notification email could not be sent.')
        : '';
      setCredentialMessage({
        tone: 'success',
        text: (isFr
          ? 'Identifiants mis à jour. Les données, fonctions et paramètres de l’entreprise sont inchangés.'
          : 'Credentials updated. The company’s data, features and settings are unchanged.') + delivery,
      });
      setCredentialEditor((current) => current ? {
        ...current,
        email: result.email ?? current.email,
        originalEmail: result.email ?? current.email,
        password: '',
      } : current);
      await load();
    } catch (error) {
      setCredentialMessage({
        tone: 'danger',
        text: error instanceof ApiClientError ? error.code : (isFr ? 'Échec de la mise à jour.' : 'Update failed.'),
      });
    } finally {
      setCredentialBusy(false);
    }
  }

  async function action(id: string, kind: 'suspend' | 'reactivate') {
    if (!accessToken) return;
    const reason = await appPrompt({
      title: kind === 'suspend' ? (isFr ? 'Suspendre l’entreprise' : 'Suspend company') : (isFr ? 'Réactiver l’entreprise' : 'Reactivate company'),
      tone: kind === 'suspend' ? 'danger' : 'success',
      confirmLabel: kind === 'suspend' ? (isFr ? 'Suspendre' : 'Suspend') : (isFr ? 'Réactiver' : 'Reactivate'),
      cancelLabel: isFr ? 'Annuler' : 'Cancel',
      input: { label: isFr ? 'Raison' : 'Reason', required: true, minLength: 3, multiline: true },
    });
    if (!reason || reason.length < 3) return;
    await apiFetch(`/api/v1/platform/companies/${id}/${kind}`, {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({ reason }),
    });
    await load();
  }

  return (
    <div className="space-y-4 sm:space-y-5 max-w-7xl mx-auto">
      <h1 className="text-lg sm:text-xl font-bold">{isFr ? 'Registre des entreprises (Tenants)' : 'Company Register (Tenants)'}</h1>

      {credentialEditor && (() => {
        const company = items.find((candidate) => candidate.id === credentialEditor.companyId);
        return (
          <div className="rounded-xl border border-[#2563EB]/35 bg-[var(--surface)] p-4 space-y-3 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 font-bold text-sm"><KeyRound className="h-4 w-4 text-[#2563EB]" />{isFr ? 'Identifiants administrateur' : 'Administrator credentials'}</div>
                <div className="text-[11px] text-[var(--text-muted)] mt-1">{credentialEditor.companyName} · {isFr ? 'le compte et l’entreprise conservent leurs identifiants internes' : 'the account and company keep their internal IDs'}</div>
              </div>
              <button type="button" onClick={() => { setCredentialEditor(null); setCredentialMessage(null); }} className="p-1 rounded-lg hover:bg-[var(--bg)] cursor-pointer" aria-label={isFr ? 'Fermer' : 'Close'}><X className="h-4 w-4" /></button>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold mb-1">{isFr ? 'Compte administrateur' : 'Administrator account'}</label>
                <select value={credentialEditor.userId} onChange={(event) => company && chooseAdminAccount(company, event.target.value)} className="w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2 text-xs">
                  {(company?.adminAccounts ?? []).map((account) => <option key={account.id} value={account.id}>{account.displayName} · {account.roleKey}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">{isFr ? 'Nouveau courriel de connexion' : 'New login email'}</label>
                <input type="email" required value={credentialEditor.email} onChange={(event) => setCredentialEditor({ ...credentialEditor, email: event.target.value })} className="w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1">{isFr ? 'Nouveau mot de passe (optionnel)' : 'New password (optional)'}</label>
                <input type="password" minLength={8} autoComplete="new-password" placeholder={isFr ? '8 caractères minimum' : 'Minimum 8 characters'} value={credentialEditor.password} onChange={(event) => setCredentialEditor({ ...credentialEditor, password: event.target.value })} className="w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2 text-xs" />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] text-[var(--text-muted)]">{isFr ? 'La modification déconnecte ce compte de tous les appareils. Les données et fonctions restent liées à l’entreprise.' : 'The change signs this account out on every device. Data and features remain attached to the company.'}</p>
              <button type="button" disabled={credentialBusy || credentialEditor.password.length > 0 && credentialEditor.password.length < 8} onClick={() => void saveAdminCredentials()} className="px-4 py-2 rounded-lg bg-[#2563EB] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer">
                {credentialBusy ? (isFr ? 'Enregistrement…' : 'Saving…') : (isFr ? 'Mettre à jour' : 'Update credentials')}
              </button>
            </div>
            {credentialMessage && <p className={`text-xs ${credentialMessage.tone === 'success' ? 'text-[var(--success)]' : 'text-[var(--danger)]'}`}>{credentialMessage.text}</p>}
          </div>
        );
      })()}

      {/* Mobile Tenant Cards (hidden on md+ desktop) */}
      {initialLoading ? (
        <DataLoadingCard label={isFr ? 'Chargement des entreprises…' : 'Loading companies…'} />
      ) : (
      <>
      <div className="md:hidden space-y-3">
        {items.map((c) => (
          <div key={c.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs space-y-2.5 shadow-2xs">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-bold text-sm truncate">{c.legalName}</div>
                <div className="font-mono text-[11px] text-[var(--text-muted)] truncate">/{c.slug}</div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-[var(--bg)] font-semibold text-[10px] shrink-0">{c.status}</span>
            </div>
            <div className="text-[11px] text-[var(--text-muted)] truncate">{c.owner?.email ?? '—'}</div>
            <div className="grid grid-cols-4 gap-1.5 text-center font-mono text-[11px]">
              <div className="rounded-lg bg-[var(--bg)] py-1.5">
                <div className="font-bold">{c.usage.users}</div>
                <div className="text-[9px] text-[var(--text-muted)]">Users</div>
              </div>
              <div className="rounded-lg bg-[var(--bg)] py-1.5">
                <div className="font-bold">{c.usage.trucks}</div>
                <div className="text-[9px] text-[var(--text-muted)]">Trucks</div>
              </div>
              <div className="rounded-lg bg-[var(--bg)] py-1.5">
                <div className="font-bold">{c.usage.drivers}</div>
                <div className="text-[9px] text-[var(--text-muted)]">Drivers</div>
              </div>
              <div className="rounded-lg bg-[var(--bg)] py-1.5">
                <div className="font-bold">{c.usage.jobs}</div>
                <div className="text-[9px] text-[var(--text-muted)]">Jobs</div>
              </div>
            </div>
            <div className="pt-1 border-t border-[var(--border)] flex justify-end gap-2">
              <button type="button" disabled={!c.adminAccounts.length} onClick={() => editAdminCredentials(c)} className="px-3 py-1.5 rounded-lg border border-[#2563EB]/50 text-[#2563EB] font-semibold disabled:opacity-40 cursor-pointer">
                <KeyRound className="h-3.5 w-3.5 inline mr-1" />{isFr ? 'Connexion admin' : 'Admin login'}
              </button>
              {c.status === 'ACTIVE' && (
                <button type="button" onClick={() => void action(c.id, 'suspend')} className="px-3 py-1.5 rounded-lg border border-amber-500/50 text-amber-600 font-semibold cursor-pointer">
                  <PauseCircle className="h-3.5 w-3.5 inline mr-1" />{isFr ? 'Suspendre' : 'Suspend'}
                </button>
              )}
              {c.status === 'SUSPENDED' && (
                <button type="button" onClick={() => void action(c.id, 'reactivate')} className="px-3 py-1.5 rounded-lg bg-[var(--success)] text-white font-semibold cursor-pointer">
                  <PlayCircle className="h-3.5 w-3.5 inline mr-1" />{isFr ? 'Réactiver' : 'Reactivate'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table (untouched) */}
      <div className="hidden md:block rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[var(--border)] text-left text-[var(--text-muted)]">
              <th className="p-3">Company</th><th className="p-3">Slug</th><th className="p-3">Owner</th><th className="p-3">Usage (U / T / D / J)</th><th className="p-3">Status</th><th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {items.map((c) => (
              <tr key={c.id}>
                <td className="p-3 font-semibold">{c.legalName}</td>
                <td className="p-3 font-mono">{c.slug}</td>
                <td className="p-3">{c.owner?.email ?? '—'}</td>
                <td className="p-3 font-mono tabular-nums">{c.usage.users} / {c.usage.trucks} / {c.usage.drivers} / {c.usage.jobs}</td>
                <td className="p-3"><span className="px-2 py-0.5 rounded-full bg-[var(--bg)] font-semibold">{c.status}</span></td>
                <td className="p-3 text-right space-x-1.5">
                  <button type="button" disabled={!c.adminAccounts.length} onClick={() => editAdminCredentials(c)} className="px-2.5 py-1 rounded border border-[#2563EB]/50 text-[#2563EB] disabled:opacity-40 cursor-pointer">
                    <KeyRound className="h-3.5 w-3.5 inline mr-1" />{isFr ? 'Connexion' : 'Credentials'}
                  </button>
                  {c.status === 'ACTIVE' && (
                    <button type="button" onClick={() => void action(c.id, 'suspend')} className="px-2.5 py-1 rounded border border-amber-500/50 text-amber-600 cursor-pointer">
                      <PauseCircle className="h-3.5 w-3.5 inline mr-1" />{isFr ? 'Suspendre' : 'Suspend'}
                    </button>
                  )}
                  {c.status === 'SUSPENDED' && (
                    <button type="button" onClick={() => void action(c.id, 'reactivate')} className="px-2.5 py-1 rounded bg-[var(--success)] text-white cursor-pointer">
                      <PlayCircle className="h-3.5 w-3.5 inline mr-1" />{isFr ? 'Réactiver' : 'Reactivate'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </>
      )}
    </div>
  );
}

// ── 4. Platform Audit & System Health ──────────────────────────────────────
export function PlatformAuditPage() {
  const { accessToken, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [logs, setLogs] = useState<Array<{ id: string; action: string; entityType: string; companyId: string | null; reason: string | null; at: string }>>([]);
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);

  useEffect(() => {
    if (!accessToken) return;
    void Promise.all([
      apiFetch<{ items: typeof logs }>('/api/v1/platform/audit', { token: accessToken }).then((r) => setLogs(r.items)),
      apiFetch<Record<string, unknown>>('/api/v1/platform/system-health', { token: accessToken }).then(setHealth),
    ]).finally(() => setInitialLoading(false));
  }, [accessToken]);

  return (
    <div className="space-y-4 sm:space-y-6 max-w-6xl mx-auto">
      <h1 className="text-lg sm:text-xl font-bold">{isFr ? 'Audit & Santé de la plateforme' : 'Platform Audit & System Health'}</h1>
      {health && (
        <pre className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4 text-[11px] sm:text-xs overflow-x-auto max-w-full">{JSON.stringify(health, null, 2)}</pre>
      )}
      {/* Mobile Audit Cards (hidden on md+ desktop) */}
      {initialLoading ? (
        <DataLoadingCard label={isFr ? 'Chargement des journaux d’audit…' : 'Loading audit logs…'} />
      ) : (
      <>
      <div className="md:hidden space-y-2.5">
        {logs.map((l) => (
          <div key={l.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold truncate">{l.action}</span>
              <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0">{l.at.slice(0, 19).replace('T', ' ')}</span>
            </div>
            <div className="font-mono text-[11px] text-[var(--primary)]">{l.entityType}</div>
            {l.reason && <div className="text-[11px] text-[var(--text-muted)] break-words">{l.reason}</div>}
          </div>
        ))}
      </div>
      {/* Desktop Table (untouched) */}
      <div className="hidden md:block rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
        <table className="w-full text-xs">
          <thead><tr className="border-b border-[var(--border)] text-left text-[var(--text-muted)]"><th className="p-3">Time (UTC)</th><th className="p-3">Action</th><th className="p-3">Entity</th><th className="p-3">Reason</th></tr></thead>
          <tbody className="divide-y divide-[var(--border)]">
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="p-3 font-mono text-[11px]">{l.at.slice(0, 19).replace('T', ' ')}</td>
                <td className="p-3 font-semibold">{l.action}</td>
                <td className="p-3 font-mono">{l.entityType}</td>
                <td className="p-3 text-[var(--text-muted)]">{l.reason ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </>
      )}
    </div>
  );
}
