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
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { apiFetch, ApiClientError } from '../../services/api/client.ts';
import { useAuthStore } from '../../stores/authStore.ts';

export function PlatformShell({ children }: { children: ReactNode }) {
  const { user, accessToken, clearSession, locale, setLocale } = useAuthStore();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isFr = locale === 'fr-CA';

  const nav = [
    { to: '/platform/dashboard', icon: LayoutDashboard, fr: 'Vue Plateforme', en: 'Platform Overview' },
    { to: '/platform/applications', icon: ClipboardCheck, fr: 'Demandes entreprises', en: 'Company Applications' },
    { to: '/platform/companies', icon: Building2, fr: 'Registre entreprises', en: 'Companies' },
    { to: '/platform/audit', icon: ScrollText, fr: 'Audit plateforme', en: 'Platform Audit' },
    { to: '/platform/system-health', icon: Activity, fr: 'Santé système', en: 'System Health' },
  ];

  async function logout() {
    await apiFetch('/api/v1/auth/logout', { method: 'POST', token: accessToken }).catch(() => undefined);
    clearSession();
    navigate('/login');
  }

  return (
    <div className="h-screen overflow-hidden flex bg-[var(--bg)] text-[var(--text)]">
      <aside className="w-64 h-screen shrink-0 bg-[#0F172A] text-slate-100 flex flex-col border-r border-slate-800">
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
          <div className="text-slate-400 truncate">{user?.email}</div>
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
      <main className="flex-1 p-6 overflow-y-auto scroll-smooth-panel">{children}</main>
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

  const chartData = Object.entries(data?.appsByStatus ?? {}).map(([status, count]) => ({ status, count }));

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">{isFr ? 'Tableau de bord Super Administrateur' : 'Platform Super Admin Dashboard'}</h1>
          <p className="text-xs text-[var(--text-muted)]">{isFr ? 'Statistiques agrégées multi-entreprises en temps réel' : 'Real-time aggregate multi-tenant platform metrics'}</p>
        </div>
        <button type="button" onClick={() => navigate('/platform/applications')} className="px-3.5 py-1.5 rounded-lg bg-[var(--primary)] text-white text-xs font-semibold cursor-pointer">
          {isFr ? 'Réviser les demandes' : 'Review Applications'}
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: isFr ? 'Demandes totales' : 'Total Apps', val: data?.kpis.totalApplications ?? 0 },
          { label: isFr ? 'En attente' : 'Pending', val: data?.kpis.pendingApplications ?? 0 },
          { label: isFr ? 'Entreprises actives' : 'Active Companies', val: data?.kpis.activeCompanies ?? 0 },
          { label: isFr ? 'Suspendues' : 'Suspended', val: data?.kpis.suspendedCompanies ?? 0 },
          { label: isFr ? 'Total camions' : 'Total Trucks', val: data?.kpis.totalTrucks ?? 0 },
          { label: isFr ? 'Total chauffeurs' : 'Total Drivers', val: data?.kpis.totalDrivers ?? 0 },
        ].map((k) => (
          <div key={k.label} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="text-[11px] text-[var(--text-muted)]">{k.label}</div>
            <div className="text-2xl font-bold tabular-nums mt-1">{k.val}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
          <h2 className="text-sm font-semibold">{isFr ? 'Demandes récentes' : 'Recent Company Applications'}</h2>
          <div className="overflow-x-auto">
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

        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3">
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
  }
  useEffect(() => { void load(); }, [accessToken]);

  async function approve() {
    if (!accessToken || !selected) return;
    if (!window.confirm(isFr ? `Approuver ${selected.legalName} et provisionner son espace ?` : `Approve ${selected.legalName} and provision workspace?`)) return;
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
    if (!window.confirm(isFr ? `Émettre une nouvelle clé d’activation pour ${selected.legalName} ? L’ancienne clé sera annulée.` : `Issue a new activation key for ${selected.legalName}? The previous key will be invalidated.`)) return;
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
    const reason = window.prompt(isFr ? 'Raison du rejet :' : 'Rejection reason:');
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
    const message = window.prompt(isFr ? 'Information supplémentaire requise :' : 'Additional information requested:');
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
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2 max-h-[620px] overflow-y-auto">
          {items.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => { setSelected(a); setActivationInfo(null); }}
              className={`w-full text-left p-3 rounded-lg border text-xs cursor-pointer ${selected?.id === a.id ? 'border-[var(--primary)] bg-[var(--primary)]/8' : 'border-[var(--border)]'}`}
            >
              <div className="flex justify-between items-center">
                <span className="font-mono font-bold">{a.applicationReference}</span>
                <span className="px-2 py-0.5 rounded-full bg-[var(--bg)] text-[10px] font-semibold">{a.status}</span>
              </div>
              <div className="font-semibold mt-1">{a.legalName}</div>
              <div className="text-[11px] text-[var(--text-muted)]">{a.proposedOwnerEmail} · {a.country}</div>
            </button>
          ))}
        </div>

        <div className="lg:col-span-7 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 text-xs">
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
    owner: { email: string; displayName: string } | null;
    usage: { users: number; trucks: number; drivers: number; jobs: number };
    entitlement: { planName: string; maxTrucks: number | null } | null;
  }>>([]);

  async function load() {
    if (!accessToken) return;
    const res = await apiFetch<{ items: typeof items }>('/api/v1/platform/companies', { token: accessToken });
    setItems(res.items);
  }
  useEffect(() => { void load(); }, [accessToken]);

  async function action(id: string, kind: 'suspend' | 'reactivate') {
    if (!accessToken) return;
    const reason = window.prompt(isFr ? 'Raison obligatoire :' : 'Mandatory reason:');
    if (!reason || reason.length < 3) return;
    await apiFetch(`/api/v1/platform/companies/${id}/${kind}`, {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({ reason }),
    });
    await load();
  }

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <h1 className="text-xl font-bold">{isFr ? 'Registre des entreprises (Tenants)' : 'Company Register (Tenants)'}</h1>
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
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
    </div>
  );
}

// ── 4. Platform Audit & System Health ──────────────────────────────────────
export function PlatformAuditPage() {
  const { accessToken, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [logs, setLogs] = useState<Array<{ id: string; action: string; entityType: string; companyId: string | null; reason: string | null; at: string }>>([]);
  const [health, setHealth] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    void apiFetch<{ items: typeof logs }>('/api/v1/platform/audit', { token: accessToken }).then((r) => setLogs(r.items));
    void apiFetch<Record<string, unknown>>('/api/v1/platform/system-health', { token: accessToken }).then(setHealth);
  }, [accessToken]);

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <h1 className="text-xl font-bold">{isFr ? 'Audit & Santé de la plateforme' : 'Platform Audit & System Health'}</h1>
      {health && (
        <pre className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs overflow-auto">{JSON.stringify(health, null, 2)}</pre>
      )}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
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
    </div>
  );
}
