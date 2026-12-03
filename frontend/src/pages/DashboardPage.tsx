import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Truck, CheckCircle2, Wrench, AlertTriangle, FileCheck2, Download, Plus, MapPin, RefreshCw, Activity, CalendarRange, Loader2 } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip } from 'recharts';
import { apiFetch } from '../services/api/client.ts';
import { useLiveRefresh } from '../hooks/useLiveRefresh.ts';
import { useAuthStore } from '../stores/authStore.ts';
import { formatMoney } from '../utils/currency.ts';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { DashboardTrendCharts } from '../features/dashboard/TrendCharts.tsx';

interface ReportOverview {
  jobsByStatus: Record<string, number>;
  trucksByStatus: Record<string, number>;
  verifiedTotals: { ticketCount: number; hours: number; tonnes: number; trips: number };
  maintenance: { totalWorkOrders: number; openWorkOrders: number; totalCostCad: number };
  pendingApprovals: { timesheets: number; documents: number };
}

interface TruckItem {
  id: string;
  unitNumber: string;
  plate: string;
  make: string | null;
  model: string | null;
  year: number | null;
  odometerKm: number | null;
  status: string;
  equipmentType: { labelFr: string; labelEn: string };
}

interface ActiveMapJob {
  id: string;
  jobNumber: string;
  title: string | null;
  clientName?: string | null;
  status: string;
  driver?: { id: string; fullName: string } | null;
  vehicle?: { id: string; unitNumber: string } | null;
  location: string | null;
}

interface AuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  reason: string | null;
  at: string;
}

export function DashboardPage() {
  const { accessToken, user, locale, currency } = useAuthStore();
  const navigate = useNavigate();
  const slug = user?.activeCompany?.slug ?? 'veloce-transport';
  const base = `/app/${slug}`;
  const [overview, setOverview] = useState<ReportOverview | null>(null);
  const [trucks, setTrucks] = useState<TruckItem[]>([]);
  const [activeJobs, setActiveJobs] = useState<ActiveMapJob[]>([]);
  const [activity, setActivity] = useState<AuditEntry[]>([]);
  const [truckSearch, setTruckSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);

  const isFr = locale === 'fr-CA';

  async function load(silent = false) {
    if (!accessToken) return;
    if (!silent) setLoading(true);
    try {
      const canAudit = Boolean(user?.abilities?.includes('settings'));
      const [ov, tr, mp, aud] = await Promise.all([
        apiFetch<ReportOverview>('/api/v1/reports/overview', { token: accessToken }),
        apiFetch<{ items: TruckItem[] }>('/api/v1/trucks', { token: accessToken }),
        apiFetch<{ items: ActiveMapJob[] }>('/api/v1/live-map', { token: accessToken }).catch(() => ({ items: [] })),
        canAudit
          ? apiFetch<{ items: AuditEntry[] }>('/api/v1/audit-logs?pageSize=6', { token: accessToken }).catch(() => ({ items: [] }))
          : Promise.resolve({ items: [] as AuditEntry[] }),
      ]);
      setOverview(ov);
      setTrucks(tr.items);
      setActiveJobs(mp.items);
      setActivity(aud.items);
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [accessToken]);

  useLiveRefresh(() => load(true), 12_000, Boolean(accessToken));

  async function exportCsv() {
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

  const totalTrucks = trucks.length;
  const availTrucks = overview?.trucksByStatus.AVAILABLE ?? 0;
  const assignedTrucks = overview?.trucksByStatus.ASSIGNED ?? 0;
  const garageTrucks = overview?.trucksByStatus.IN_GARAGE ?? 0;
  const oosTrucks = overview?.trucksByStatus.OUT_OF_SERVICE ?? 0;
  const utilPct = totalTrucks > 0 ? Math.round((assignedTrucks / totalTrucks) * 100) : 0;

  const filteredTrucks = trucks.filter((t) => {
    if (statusFilter && t.status !== statusFilter) return false;
    if (truckSearch && !`${t.unitNumber} ${t.plate} ${t.make ?? ''} ${t.model ?? ''}`.toLowerCase().includes(truckSearch.toLowerCase())) {
      return false;
    }
    return true;
  });

  const jobChartData = Object.entries(overview?.jobsByStatus ?? {}).map(([status, count]) => ({ status, count }));

  if (loading && !overview) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-3 text-xs text-[var(--text-muted)]">
        <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
        <span>{isFr ? 'Chargement du tableau de bord…' : 'Loading dashboard…'}</span>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold tracking-tight">
            {isFr ? 'Vue d’ensemble des opérations' : 'Fleet Operations Overview'}
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            {new Date().toLocaleDateString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })} ·{' '}
            {isFr ? 'Données MySQL en direct' : 'Live MySQL data'}
          </p>
        </div>
        <div className="w-full sm:w-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate(`${base}/dispatch`)}
            className="flex-1 sm:flex-none justify-center px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] hover:-translate-y-0.5 hover:shadow-sm text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <CalendarRange className="h-3.5 w-3.5" />
            {isFr ? 'Ouvrir Répartition' : 'Open Dispatch'}
          </button>
          <button
            type="button"
            onClick={() => void load()}
            className="px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium flex items-center gap-1.5 hover:bg-[var(--bg)] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden xs:inline sm:inline">{isFr ? 'Actualiser' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={() => void exportCsv()}
            className="px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium flex items-center gap-1.5 hover:bg-[var(--bg)] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="sm:hidden">CSV</span>
            <span className="hidden sm:inline">{isFr ? 'Exporter CSV' : 'Export CSV'}</span>
          </button>
        </div>
      </div>

      {/* 5 KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
            <span>{isFr ? 'Flotte totale' : 'Total Fleet'}</span>
            <Truck className="h-4 w-4 text-[var(--primary)]" />
          </div>
          <div className="text-2xl font-bold tabular-nums mt-1">{totalTrucks}</div>
          <div className="mt-2 flex flex-wrap gap-x-2.5 gap-y-1 text-[11px] text-[var(--text-muted)]">
            <span className="text-green-600">● {availTrucks} {isFr ? 'Dispo' : 'Avail'}</span>
            <span className="text-blue-600">● {assignedTrucks} {isFr ? 'Assign.' : 'Active'}</span>
            <span className="text-amber-600">● {garageTrucks} Garage</span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
            <span>{isFr ? 'Utilisation' : 'Utilization'}</span>
            <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
          </div>
          <div className="text-2xl font-bold tabular-nums mt-1">{utilPct}%</div>
          <div className="mt-2 h-1.5 rounded-full bg-[var(--bg)] overflow-hidden">
            <div className="h-full bg-[var(--success)] transition-all" style={{ width: `${utilPct}%` }} />
          </div>
          <div className="mt-1.5 text-[11px] text-[var(--text-muted)] tabular-nums">
            {overview?.verifiedTotals.hours ?? 0} h · {overview?.verifiedTotals.tonnes ?? 0} t · {overview?.verifiedTotals.trips ?? 0} {isFr ? 'voy.' : 'trips'}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
            <span>{isFr ? 'Alertes & Hors service' : 'Alerts & OOS'}</span>
            <AlertTriangle className="h-4 w-4 text-[var(--danger)]" />
          </div>
          <div className="text-2xl font-bold tabular-nums mt-1">{oosTrucks + garageTrucks}</div>
          <div className="mt-2 text-[11px] text-[var(--text-muted)]">
            <span className="text-[var(--danger)]">● {oosTrucks} OOS</span> · <span className="text-[var(--warning)]">● {garageTrucks} Garage</span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
            <span>{isFr ? 'Billets & Feuilles' : 'Tickets & Timesheets'}</span>
            <FileCheck2 className="h-4 w-4 text-[var(--warning)]" />
          </div>
          <div className="text-2xl font-bold tabular-nums mt-1">
            {(overview?.pendingApprovals.documents ?? 0) + (overview?.pendingApprovals.timesheets ?? 0)}
          </div>
          <button
            type="button"
            onClick={() => navigate(`${base}/timesheets`)}
            className="mt-2 text-[11px] text-[var(--primary)] hover:underline cursor-pointer"
          >
            {isFr ? 'Ouvrir feuilles de temps →' : 'Open timesheets →'}
          </button>
        </div>

        <div className="col-span-2 lg:col-span-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
          <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
            <span>{isFr ? 'Garage / Entretien' : 'Garage / Maintenance'}</span>
            <Wrench className="h-4 w-4 text-violet-500" />
          </div>
          <div className="text-2xl font-bold tabular-nums mt-1">{overview?.maintenance.openWorkOrders ?? 0}</div>
          <div className="mt-2 text-[11px] text-[var(--text-muted)] tabular-nums">
            {overview?.maintenance.totalWorkOrders ?? 0} {isFr ? 'bons' : 'WOs'} · {formatMoney(overview?.maintenance.totalCostCad ?? 0, currency, 0)} {currency}
          </div>
        </div>
      </div>

      {/* Trends: jobs per day, billing vs expenses, top clients, driver hours */}
      <DashboardTrendCharts />

      {/* Main Grid */}
      <div className="grid lg:grid-cols-3 gap-4 sm:gap-6">
        <section className="lg:col-span-2 min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5 space-y-4 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-sm">{isFr ? 'Flotte de véhicules' : 'Vehicle Fleet'}</h2>
            <button
              type="button"
              onClick={() => navigate(`${base}/trucks`)}
              className="px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] hover:-translate-y-0.5 hover:shadow-sm text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              {isFr ? 'Ajouter / Gérer' : 'Add / Manage'}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
            <input
              value={truckSearch}
              onChange={(e) => setTruckSearch(e.target.value)}
              placeholder={isFr ? 'Rechercher unité ou plaque…' : 'Search unit or plate…'}
              className="px-3 py-2 sm:py-1.5 rounded-lg border border-[var(--border)] bg-transparent text-xs w-full sm:w-56 focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
            />
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap sm:overflow-visible pb-0.5 sm:pb-0">
              {['', 'AVAILABLE', 'ASSIGNED', 'IN_GARAGE', 'OUT_OF_SERVICE'].map((st) => (
                <button
                  key={st || 'ALL'}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`shrink-0 px-2.5 py-1 rounded-full text-xs border cursor-pointer ${
                    statusFilter === st ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)] font-medium' : 'border-[var(--border)] text-[var(--text-muted)]'
                  }`}
                >
                  {st || (isFr ? 'Tous' : 'All')}
                </button>
              ))}
            </div>
          </div>

          {/* Mobile Vehicle Cards (hidden on sm+ desktop) */}
          <div className="sm:hidden space-y-2.5">
            {filteredTrucks.map((t) => (
              <div key={t.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/40 p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-bold text-[var(--text)]">{t.unitNumber}</span>
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--surface)] border border-[var(--border)] text-[var(--text-muted)]">
                      {t.plate}
                    </span>
                  </div>
                  <StatusBadge status={t.status} locale={locale} />
                </div>
                <div className="text-[11px] text-[var(--text-muted)] flex items-center justify-between gap-2">
                  <span className="truncate">{isFr ? t.equipmentType.labelFr : t.equipmentType.labelEn}</span>
                  <span className="tabular-nums shrink-0">
                    {[t.make, t.model].filter(Boolean).join(' ') || '—'}
                    {t.odometerKm ? ` · ${t.odometerKm.toLocaleString()} km` : ''}
                  </span>
                </div>
              </div>
            ))}
            {filteredTrucks.length === 0 && (
              <p className="text-xs text-[var(--text-muted)] text-center py-4">
                {isFr ? 'Aucun véhicule trouvé.' : 'No vehicles found.'}
              </p>
            )}
          </div>

          {/* Desktop Vehicle Table (untouched) */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] text-left text-[var(--text-muted)]">
                  <th className="py-2 pr-3 font-medium">{isFr ? 'Unité' : 'Unit'}</th>
                  <th className="py-2 pr-3 font-medium">{isFr ? 'Plaque' : 'Plate'}</th>
                  <th className="py-2 pr-3 font-medium">{isFr ? 'Équipement' : 'Equipment'}</th>
                  <th className="py-2 pr-3 font-medium">{isFr ? 'Modèle / Km' : 'Model / Km'}</th>
                  <th className="py-2 font-medium">{isFr ? 'Statut' : 'Status'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filteredTrucks.map((t) => (
                  <tr key={t.id} className="hover:bg-[var(--bg)]/60">
                    <td className="py-2.5 pr-3 font-semibold">{t.unitNumber}</td>
                    <td className="py-2.5 pr-3 font-mono">{t.plate}</td>
                    <td className="py-2.5 pr-3">{isFr ? t.equipmentType.labelFr : t.equipmentType.labelEn}</td>
                    <td className="py-2.5 pr-3 text-[var(--text-muted)] tabular-nums">
                      {[t.make, t.model].filter(Boolean).join(' ') || '—'}
                      {t.odometerKm ? ` · ${t.odometerKm.toLocaleString()} km` : ''}
                    </td>
                    <td className="py-2.5">
                      <StatusBadge status={t.status} locale={locale} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Jobs by Status Chart */}
          <div className="pt-4 border-t border-[var(--border)]">
            <h3 className="text-xs font-semibold mb-3">{isFr ? 'Répartition des travaux par statut' : 'Jobs Distribution by Status'}</h3>
            {jobChartData.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-4 text-center">{isFr ? 'Aucun travail.' : 'No jobs yet.'}</p>
            ) : (
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={jobChartData}>
                    <XAxis dataKey="status" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#2563EB" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>

        {/* Right Operations Column: Active Jobs Map + Live Activity Feed */}
        <div className="min-w-0 space-y-4 sm:space-y-6">
          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5 space-y-3 overflow-hidden">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-sm flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-[var(--accent)]" />
                {isFr ? 'Travaux actifs (Carte)' : 'Active Jobs on Map'}
              </h2>
              <button type="button" onClick={() => navigate(`${base}/map`)} className="text-[11px] text-[var(--primary)] hover:underline cursor-pointer">
                {isFr ? 'Ouvrir carte' : 'Open map'}
              </button>
            </div>
            {activeJobs.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-2">
                {isFr
                  ? 'Aucun travail actif actuellement. Créez ou assignez un travail dans Répartition.'
                  : 'No active jobs right now. Create or assign a job on the Dispatch Board.'}
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                {activeJobs.map((g) => (
                  <div key={g.id} className="p-2.5 rounded-lg border border-[var(--border)] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium truncate">{g.driver?.fullName ?? '—'} · {g.vehicle?.unitNumber ?? '—'}</div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">{g.jobNumber} · {g.clientName ?? g.title ?? '—'}</div>
                    </div>
                    <StatusBadge status={(g.status ?? 'assigned').toUpperCase()} locale={locale} />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-sm flex items-center gap-1.5">
                <Activity className="h-4 w-4 text-[var(--primary)]" />
                {isFr ? 'Activité récente (MySQL)' : 'Recent Activity (MySQL)'}
              </h2>
              <button type="button" onClick={() => navigate(`${base}/settings`)} className="text-[11px] text-[var(--primary)] hover:underline cursor-pointer">
                {isFr ? 'Tout voir' : 'View all'}
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {activity.map((a) => (
                <div key={a.id} className="p-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)]/40">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[11px]">{a.action}</span>
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">{a.at.slice(11, 19)} UTC</span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                    {a.entityType}{a.reason ? ` — ${a.reason}` : ''}
                  </div>
                </div>
              ))}
              {activity.length === 0 && (
                <p className="text-xs text-[var(--text-muted)]">{isFr ? 'Aucune activité enregistrée.' : 'No recent audit activity.'}</p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
