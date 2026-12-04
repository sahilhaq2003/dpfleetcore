/**
 * Admin dashboard, built for decisions:
 * 1. Needs attention — what to act on now, each with its action.
 * 2. Performance — KPIs for the chosen period, each compared with the previous period.
 * 3. Today — the job pipeline, jobs on the road, and fleet availability.
 * 4. Trends — jobs per day (lines), billing vs expenses (area), client share (donut), driver hours (bars).
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import {
  AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Briefcase, CalendarClock, CheckCircle2, ClipboardCheck, Clock, Download, FileWarning,
  Fuel, Loader2, Minus, Plus, Receipt, RefreshCw, Truck, UserX, Wallet, Wrench,
} from 'lucide-react';
import { apiFetch } from '../services/api/client.ts';
import { useLiveRefresh } from '../hooks/useLiveRefresh.ts';
import { useAuthStore } from '../stores/authStore.ts';
import { formatMoney } from '../utils/currency.ts';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { CARD_ACCENT, type CardAccent } from '../components/ui/WorkspacePrimitives.tsx';
import { InstallMobileAppBanner } from '../components/ui/InstallMobileApp.tsx';
import { kpiDelta, type Delta } from '../features/dashboard/kpi.ts';
import {
  ChartCard, DataTable, DriverHoursBars, EmptyChart, JobsLineChart, MoneyLineChart, ShareDonut, STATUS, Swatch, shortDate, useChartTheme,
  type DashboardTrends, type ShareSlice,
} from '../features/dashboard/TrendCharts.tsx';

interface Attention {
  today: string;
  unassigned: { today: number; tomorrow: number; items: Array<{ id: string; jobNumber: string; date: string; startTime: string | null; clientName: string | null }> };
  todayPipeline: { planned: number; onTheWay: number; working: number; done: number };
  billsToReview: number;
  timesheetsToReview: number;
  expiring: { expired: number; soon: number; items: Array<{ kind: 'registration' | 'insurance' | 'licence'; who: string; date: string; state: 'expired' | 'soon' }> };
  maintenanceDue: number;
  fleet: { total: number; available: number; assigned: number; garage: number; outOfService: number };
}

interface ActiveMapJob {
  id: string;
  jobNumber: string;
  title: string | null;
  clientName?: string | null;
  status: string;
  driver?: { id: string; fullName: string } | null;
  vehicle?: { id: string; unitNumber: string } | null;
}

type Severity = 'critical' | 'warning' | 'good' | 'info';
const SEVERITY: Record<Severity, { card: string; icon: string; chip: string }> = {
  // Whole-card tint: light wash of the status colour + matching soft border (stronger for problems, quiet for OK).
  critical: { card: 'bg-[#dc3c3d]/[0.06] border-[#dc3c3d]/30 dark:bg-[#dc3c3d]/[0.10] dark:border-[#dc3c3d]/35', icon: 'text-[#dc3c3d] bg-[#dc3c3d]/10', chip: 'bg-[#dc3c3d]/10 text-[#b42324] dark:text-[#f08a8a]' },
  warning: { card: 'bg-[#fbb315]/[0.09] border-[#fbb315]/40 dark:bg-[#fbb315]/[0.08] dark:border-[#fbb315]/30', icon: 'text-[#b7790a] bg-[#fbb315]/15 dark:text-[#fbb315]', chip: 'bg-[#fbb315]/15 text-[#8a5a00] dark:text-[#fbb315]' },
  good: { card: 'bg-[#0aac23]/[0.04] border-[#0aac23]/20 dark:bg-[#0aac23]/[0.06] dark:border-[#0aac23]/25', icon: 'text-[#08841b] bg-[#0aac23]/10 dark:text-[#3ccf55]', chip: 'bg-[#0aac23]/10 text-[#08741a] dark:text-[#3ccf55]' },
  info: { card: 'bg-[#2563EB]/[0.05] border-[#2563EB]/25 dark:bg-[#2563EB]/[0.10] dark:border-[#2563EB]/35', icon: 'text-[#2563EB] bg-[#2563EB]/10', chip: 'bg-[#2563EB]/10 text-[#1d4ed8] dark:text-[#7aa7ff]' },
};

function AttentionCard({ severity, icon, label, value, detail, action, onAction, status }: {
  severity: Severity; icon: ReactNode; label: string; value: ReactNode; detail: ReactNode; action: string; onAction: () => void; status: string;
}) {
  const s = SEVERITY[severity];
  return (
    <button
      type="button"
      onClick={onAction}
      className={`group text-left rounded-xl border ${s.card} p-3.5 flex flex-col gap-2 hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`h-8 w-8 rounded-lg flex items-center justify-center ${s.icon}`}>{icon}</span>
        <span className={`text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded ${s.chip}`}>{status}</span>
      </div>
      <div>
        <div className="text-2xl font-bold tabular-nums leading-none text-[var(--text)]">{value}</div>
        <div className="text-[12px] font-semibold text-[var(--text)] mt-1">{label}</div>
        <div className="text-[11px] text-[var(--text-muted)] mt-0.5 min-h-[2.2em]">{detail}</div>
      </div>
      <span className="mt-auto inline-flex items-center gap-1 text-[11px] font-semibold text-[#2563EB] group-hover:gap-1.5 transition-all">
        {action} <ArrowRight className="h-3.5 w-3.5" />
      </span>
    </button>
  );
}

function DeltaChip({ delta, unit, vsLabel, isFr }: { delta: Delta; unit: '%' | 'pts'; vsLabel: string; isFr: boolean }) {
  if (delta.trend === 'none' || delta.trend === 'new') {
    return <span className="text-[11px] text-[var(--text-muted)]">{isFr ? 'Aucune donnée sur la période précédente' : 'No data for the previous period'}</span>;
  }
  const color = delta.tone === 'good' ? 'text-[#08841b] dark:text-[#3ccf55]' : delta.tone === 'bad' ? 'text-[#c02f30] dark:text-[#f08a8a]' : 'text-[var(--text-muted)]';
  const Icon = delta.trend === 'up' ? ArrowUpRight : delta.trend === 'down' ? ArrowDownRight : Minus;
  const value = delta.value ?? 0;
  return (
    <span className="text-[11px] text-[var(--text-muted)] inline-flex items-center gap-1 flex-wrap">
      <span className={`inline-flex items-center font-semibold ${color}`}>
        <Icon className="h-3.5 w-3.5" />
        {value > 0 ? '+' : ''}{value}{unit === '%' ? '%' : ' pts'}
      </span>
      {vsLabel}
    </span>
  );
}

function KpiTile({ label, value, sub, delta, accent, icon }: { label: string; value: string; sub?: string; delta: ReactNode; accent: CardAccent; icon: ReactNode }) {
  const c = CARD_ACCENT[accent];
  return (
    <div className={`relative overflow-hidden rounded-xl border ${c.card} p-3.5 sm:p-4 flex flex-col gap-1 min-w-0 hover:shadow-md transition-shadow`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)] truncate">{label}</span>
        <span className={`h-7 w-7 shrink-0 rounded-lg flex items-center justify-center ${c.icon}`}>{icon}</span>
      </div>
      <span className="text-[22px] font-bold tabular-nums leading-tight text-[var(--text)] truncate">{value}</span>
      {sub && <span className="text-[11px] text-[var(--text-muted)] truncate">{sub}</span>}
      <div className="mt-auto pt-1">{delta}</div>
    </div>
  );
}

const PERIODS = [7, 30, 90] as const;

export function DashboardPage() {
  const { accessToken, user, locale, currency } = useAuthStore();
  const navigate = useNavigate();
  const t = useChartTheme();
  const slug = user?.activeCompany?.slug ?? 'veloce-transport';
  const base = `/app/${slug}`;
  const isFr = locale === 'fr-CA';

  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [trends, setTrends] = useState<DashboardTrends | null>(null);
  const [attention, setAttention] = useState<Attention | null>(null);
  const [activeJobs, setActiveJobs] = useState<ActiveMapJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [failed, setFailed] = useState(false);

  async function load(silent = false) {
    if (!accessToken) return;
    if (!silent) setRefreshing(true);
    try {
      const [tr, at, mp] = await Promise.all([
        apiFetch<DashboardTrends>(`/api/v1/reports/dashboard-trends?days=${days}`, { token: accessToken }),
        apiFetch<Attention>('/api/v1/reports/dashboard-attention', { token: accessToken }),
        apiFetch<{ items: ActiveMapJob[] }>('/api/v1/live-map', { token: accessToken }).catch(() => ({ items: [] })),
      ]);
      setTrends(tr);
      setAttention(at);
      setActiveJobs(mp.items);
      setUpdatedAt(new Date());
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => { void load(); }, [accessToken, days]);
  useLiveRefresh(() => load(true), 30_000, Boolean(accessToken), true);

  async function exportCsv() {
    if (!accessToken) return;
    const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:5000';
    const res = await fetch(`${apiBase}/api/v1/reports/export/jobs.csv`, { credentials: 'include', headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) return;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dp-fleetcore-jobs.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const money = (n: number) => `${formatMoney(n, currency, 0)} ${currency}`;
  const vs = isFr ? `vs ${days} j précédents` : `vs previous ${days} days`;

  if (loading && !trends) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-3 text-xs text-[var(--text-muted)]">
        <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
        <span>{isFr ? 'Chargement du tableau de bord…' : 'Loading dashboard…'}</span>
      </div>
    );
  }
  if (!trends || !attention) {
    return (
      <div className="max-w-md mx-auto py-20 text-center space-y-3">
        <AlertTriangle className="h-8 w-8 mx-auto text-[#dc3c3d]" />
        <p className="text-sm">{isFr ? 'Impossible de charger le tableau de bord.' : 'The dashboard could not be loaded.'}</p>
        <button type="button" onClick={() => void load()} className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs cursor-pointer">{isFr ? 'Réessayer' : 'Try again'}</button>
      </div>
    );
  }

  const cur = trends.totals;
  const prev = trends.previous.totals;
  const net = cur.billed - cur.expenses;
  const prevNet = prev.billed - prev.expenses;
  const a = attention;
  const unassignedTotal = a.unassigned.today + a.unassigned.tomorrow;
  const toReview = a.billsToReview + a.timesheetsToReview;
  const fleetDown = a.fleet.garage + a.fleet.outOfService;
  const utilization = a.fleet.total ? Math.round((a.fleet.assigned / a.fleet.total) * 100) : 0;
  const pipelineTotal = a.todayPipeline.planned + a.todayPipeline.onTheWay + a.todayPipeline.working + a.todayPipeline.done;
  const allClear = unassignedTotal === 0 && toReview === 0 && a.expiring.expired + a.expiring.soon === 0 && fleetDown === 0 && a.maintenanceDue === 0;
  const kindLabel = (k: 'registration' | 'insurance' | 'licence') =>
    k === 'registration' ? (isFr ? 'Immatriculation' : 'Registration') : k === 'insurance' ? (isFr ? 'Assurance' : 'Insurance') : (isFr ? 'Permis' : 'Licence');

  const clientSlices: ShareSlice[] = trends.topClients.map((c, i) => ({
    key: c.name,
    label: c.name === 'Other' ? (isFr ? 'Autres clients' : 'Other clients') : c.name,
    value: c.jobs,
    color: c.name === 'Other' ? t.other : t.series[i % t.series.length]!,
  }));
  const fleetSlices: ShareSlice[] = [
    { key: 'assigned', label: isFr ? 'En mission' : 'On a job', value: a.fleet.assigned, color: t.series[0]! },
    { key: 'available', label: isFr ? 'Disponibles' : 'Available', value: a.fleet.available, color: STATUS.good },
    { key: 'garage', label: 'Garage', value: a.fleet.garage, color: STATUS.warning },
    { key: 'oos', label: isFr ? 'Hors service' : 'Out of service', value: a.fleet.outOfService, color: STATUS.critical },
  ];
  const stages = [
    { key: 'planned', label: isFr ? 'Planifiés' : 'Planned', value: a.todayPipeline.planned, color: t.other },
    { key: 'onTheWay', label: isFr ? 'En route' : 'On the way', value: a.todayPipeline.onTheWay, color: t.series[3]! },
    { key: 'working', label: isFr ? 'Au travail' : 'Working', value: a.todayPipeline.working, color: t.series[0]! },
    { key: 'done', label: isFr ? 'Terminés' : 'Done', value: a.todayPipeline.done, color: STATUS.good },
  ];

  return (
    <div className="space-y-5 sm:space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{isFr ? 'Tableau de bord' : 'Operations dashboard'}</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {new Date().toLocaleDateString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            {updatedAt && <> · {isFr ? 'Mis à jour à' : 'Updated'} {updatedAt.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</>}
            {failed && <span className="text-[#c02f30]"> · {isFr ? 'Échec de l’actualisation' : 'Refresh failed'}</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px]" role="group" aria-label={isFr ? 'Période' : 'Period'}>
            {PERIODS.map((p) => (
              <button key={p} type="button" onClick={() => setDays(p)} aria-pressed={days === p}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${days === p ? 'bg-[#2563EB] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text)]'}`}>
                {p} {isFr ? 'jours' : 'days'}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => void load()} title={isFr ? 'Actualiser' : 'Refresh'} aria-label={isFr ? 'Actualiser' : 'Refresh'}
            className="h-8 w-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center hover:bg-[var(--bg)] cursor-pointer">
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={() => void exportCsv()}
            className="h-8 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium flex items-center gap-1.5 hover:bg-[var(--bg)] cursor-pointer">
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button type="button" onClick={() => navigate(`${base}/dispatch`, { state: { newJob: Date.now() } })}
            className="h-8 px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
            <Plus className="h-3.5 w-3.5" /> {isFr ? 'Nouveau travail' : 'New job'}
          </button>
        </div>
      </div>

      <InstallMobileAppBanner />

      {/* 1. Needs attention */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">{isFr ? 'À traiter' : 'Needs your attention'}</h2>
          {allClear && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#08841b] dark:text-[#3ccf55]">
              <CheckCircle2 className="h-3.5 w-3.5" /> {isFr ? 'Tout est en ordre' : 'All clear'}
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
          <AttentionCard
            severity={a.unassigned.today ? 'critical' : a.unassigned.tomorrow ? 'warning' : 'good'}
            status={a.unassigned.today ? 'Urgent' : a.unassigned.tomorrow ? (isFr ? 'Demain' : 'Tomorrow') : 'OK'}
            icon={<UserX className="h-4 w-4" />}
            value={unassignedTotal}
            label={isFr ? 'Travaux sans chauffeur' : 'Jobs without a driver'}
            detail={unassignedTotal
              ? <>{a.unassigned.today} {isFr ? "aujourd'hui" : 'today'} · {a.unassigned.tomorrow} {isFr ? 'demain' : 'tomorrow'}</>
              : isFr ? "Aujourd'hui et demain sont couverts." : 'Today and tomorrow are fully staffed.'}
            action={isFr ? 'Assigner' : 'Assign drivers'}
            onAction={() => navigate(`${base}/dispatch`)}
          />
          <AttentionCard
            severity={toReview ? 'warning' : 'good'}
            status={toReview ? (isFr ? 'À valider' : 'To review') : 'OK'}
            icon={<ClipboardCheck className="h-4 w-4" />}
            value={toReview}
            label={isFr ? 'Factures et feuilles à valider' : 'Bills & timesheets to approve'}
            detail={<>{a.billsToReview} {isFr ? 'factures' : 'bills'} · {a.timesheetsToReview} {isFr ? 'feuilles de temps' : 'timesheets'}</>}
            action={isFr ? 'Valider' : 'Review now'}
            onAction={() => navigate(a.billsToReview ? `${base}/bills/job` : `${base}/timesheets`)}
          />
          <AttentionCard
            severity={a.expiring.expired ? 'critical' : a.expiring.soon ? 'warning' : 'good'}
            status={a.expiring.expired ? (isFr ? 'Expiré' : 'Expired') : a.expiring.soon ? (isFr ? '≤ 30 j' : '≤ 30 days') : 'OK'}
            icon={<FileWarning className="h-4 w-4" />}
            value={a.expiring.expired + a.expiring.soon}
            label={isFr ? 'Documents à renouveler' : 'Documents to renew'}
            detail={a.expiring.items[0]
              ? <>{kindLabel(a.expiring.items[0].kind)} · {a.expiring.items[0].who} · {a.expiring.items[0].date}</>
              : isFr ? 'Immatriculations, assurances et permis à jour.' : 'Registrations, insurance and licences up to date.'}
            action={isFr ? 'Voir la flotte' : 'Open fleet'}
            onAction={() => navigate(`${base}/trucks`)}
          />
          <AttentionCard
            severity={a.fleet.outOfService ? 'critical' : a.fleet.garage ? 'warning' : 'good'}
            status={fleetDown ? (isFr ? 'Indisponible' : 'Unavailable') : 'OK'}
            icon={<Truck className="h-4 w-4" />}
            value={fleetDown}
            label={isFr ? 'Camions immobilisés' : 'Trucks off the road'}
            detail={<>{a.fleet.outOfService} {isFr ? 'hors service' : 'out of service'} · {a.fleet.garage} {isFr ? 'au garage' : 'in garage'}</>}
            action={isFr ? 'Voir l’entretien' : 'Open maintenance'}
            onAction={() => navigate(`${base}/maintenance`)}
          />
          <AttentionCard
            severity={a.maintenanceDue ? 'info' : 'good'}
            status={a.maintenanceDue ? (isFr ? 'À planifier' : 'Plan it') : 'OK'}
            icon={<Wrench className="h-4 w-4" />}
            value={a.maintenanceDue}
            label={isFr ? 'Entretiens dans 14 jours' : 'Services due in 14 days'}
            detail={a.maintenanceDue ? (isFr ? 'Bloquez ces camions dans la répartition.' : 'Block these trucks in dispatch ahead of time.') : (isFr ? 'Aucun entretien prévu bientôt.' : 'No service due soon.')}
            action={isFr ? 'Planifier' : 'Schedule'}
            onAction={() => navigate(`${base}/maintenance`)}
          />
        </div>
      </section>

      {/* 2. Performance vs previous period */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">Performance</h2>
          <span className="text-[11px] text-[var(--text-muted)]">
            {shortDate(trends.from, locale)} – {shortDate(trends.to, locale)} · {isFr ? 'comparé à' : 'compared with'} {shortDate(trends.previous.from, locale)} – {shortDate(trends.previous.to, locale)}
          </span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <KpiTile accent="blue" icon={<Briefcase className="h-3.5 w-3.5" />} label={isFr ? 'Travaux' : 'Jobs'} value={String(cur.jobs)} sub={`${cur.completed} ${isFr ? 'terminés' : 'completed'}`}
            delta={<DeltaChip delta={kpiDelta(cur.jobs, prev.jobs)} unit="%" vsLabel={vs} isFr={isFr} />} />
          <KpiTile accent="teal" icon={<CheckCircle2 className="h-3.5 w-3.5" />} label={isFr ? 'Taux de complétion' : 'Completion rate'} value={`${cur.completionRate}%`} sub={isFr ? 'des travaux de la période' : 'of jobs in the period'}
            delta={<DeltaChip delta={kpiDelta(cur.completionRate, prev.completionRate, { points: true })} unit="pts" vsLabel={vs} isFr={isFr} />} />
          <KpiTile accent="indigo" icon={<Receipt className="h-3.5 w-3.5" />} label={isFr ? 'Facturé' : 'Billed'} value={money(cur.billed)} sub={isFr ? 'factures de travaux' : 'job bills'}
            delta={<DeltaChip delta={kpiDelta(cur.billed, prev.billed)} unit="%" vsLabel={vs} isFr={isFr} />} />
          <KpiTile accent="orange" icon={<Fuel className="h-3.5 w-3.5" />} label={isFr ? 'Dépenses' : 'Expenses'} value={money(cur.expenses)} sub={isFr ? 'carburant + autres' : 'gas + other bills'}
            delta={<DeltaChip delta={kpiDelta(cur.expenses, prev.expenses, { goodWhen: 'down' })} unit="%" vsLabel={vs} isFr={isFr} />} />
          <KpiTile accent="emerald" icon={<Wallet className="h-3.5 w-3.5" />} label={isFr ? 'Écart net' : 'Net'} value={money(net)} sub={cur.billed ? `${Math.round((net / cur.billed) * 100)}% ${isFr ? 'du facturé' : 'of billed'}` : (isFr ? 'facturé − dépenses' : 'billed − expenses')}
            delta={<DeltaChip delta={kpiDelta(net, prevNet)} unit="%" vsLabel={vs} isFr={isFr} />} />
          <KpiTile accent="violet" icon={<Clock className="h-3.5 w-3.5" />} label={isFr ? 'Heures chauffeurs' : 'Driver hours'} value={`${cur.hours} h`} sub={isFr ? 'travaux terminés' : 'completed jobs'}
            delta={<DeltaChip delta={kpiDelta(cur.hours, prev.hours)} unit="%" vsLabel={vs} isFr={isFr} />} />
        </div>
      </section>

      {/* 3. Today */}
      <section className="grid lg:grid-cols-3 gap-4 sm:gap-5">
        <ChartCard
          className="lg:col-span-2"
          accent="#2563EB"
          title={isFr ? "Aujourd'hui" : 'Today'}
          subtitle={pipelineTotal ? `${pipelineTotal} ${isFr ? 'travaux prévus aujourd’hui' : 'jobs scheduled today'}` : isFr ? 'Aucun travail prévu aujourd’hui' : 'No jobs scheduled today'}
          action={<button type="button" onClick={() => navigate(`${base}/map`)} className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer">{isFr ? 'Carte en direct' : 'Live map'}</button>}
        >
          <div className="space-y-2">
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--bg)] gap-[2px]">
              {pipelineTotal > 0 && stages.filter((s) => s.value).map((s) => (
                <div key={s.key} style={{ width: `${(s.value / pipelineTotal) * 100}%`, background: s.color }} title={`${s.label}: ${s.value}`} />
              ))}
            </div>
            <div className="grid grid-cols-4 gap-2">
              {stages.map((s) => (
                <div key={s.key} className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]"><Swatch color={s.color} />{s.label}</div>
                  <div className="text-lg font-bold tabular-nums text-[var(--text)]">{s.value}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4 pt-3 border-t border-[var(--border)]">
            <div className="min-w-0">
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-2">{isFr ? 'Sur la route' : 'On the road now'}</h4>
              {activeJobs.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">{isFr ? 'Aucun camion en mission.' : 'No trucks on a job right now.'}</p>
              ) : (
                <ul className="space-y-1.5">
                  {activeJobs.slice(0, 5).map((g) => (
                    <li key={g.id} className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium truncate">{g.driver?.fullName ?? (isFr ? 'Sans chauffeur' : 'No driver')}{g.vehicle ? ` · ${g.vehicle.unitNumber}` : ''}</div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">{g.jobNumber} · {g.clientName ?? g.title ?? '—'}</div>
                      </div>
                      <StatusBadge status={(g.status ?? 'assigned').toUpperCase()} locale={locale} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="min-w-0">
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] mb-2 flex items-center gap-1.5">
                <CalendarClock className="h-3.5 w-3.5" /> {isFr ? 'À assigner' : 'Waiting for a driver'}
              </h4>
              {a.unassigned.items.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">{isFr ? 'Rien à assigner pour aujourd’hui et demain.' : 'Nothing to assign for today or tomorrow.'}</p>
              ) : (
                <ul className="space-y-1.5">
                  {a.unassigned.items.map((j) => (
                    <li key={j.id}>
                      <button type="button" onClick={() => navigate(`${base}/dispatch`)} className="w-full flex items-center justify-between gap-2 text-xs text-left hover:bg-[var(--bg)] rounded-md px-1 -mx-1 py-0.5 cursor-pointer">
                        <span className="min-w-0 truncate">
                          <span className="font-medium">{j.jobNumber}</span>
                          <span className="text-[var(--text-muted)]"> · {j.clientName ?? '—'}</span>
                        </span>
                        <span className={`shrink-0 tabular-nums text-[11px] font-semibold ${j.date === a.today ? 'text-[#c02f30] dark:text-[#f08a8a]' : 'text-[var(--text-muted)]'}`}>
                          {j.date === a.today ? (isFr ? 'Auj.' : 'Today') : isFr ? 'Demain' : 'Tmrw'} {j.startTime ?? ''}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </ChartCard>

        <ChartCard
          accent="#0d9488"
          title={isFr ? 'Disponibilité de la flotte' : 'Fleet availability'}
          subtitle={`${utilization}% ${isFr ? 'des camions en mission' : 'of trucks on a job'}`}
          table={<DataTable head={[isFr ? 'Statut' : 'Status', isFr ? 'Camions' : 'Trucks']} rows={fleetSlices.map((s) => [s.label, s.value])} />}
        >
          <ShareDonut slices={fleetSlices} centerValue={String(a.fleet.total)} centerLabel={isFr ? 'camions actifs' : 'active trucks'} />
        </ChartCard>
      </section>

      {/* 4. Trends */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-semibold">{isFr ? 'Tendances' : 'Trends'} <span className="font-normal text-[var(--text-muted)] text-xs">· {isFr ? `${days} derniers jours` : `last ${days} days`}</span></h2>
        <div className="grid lg:grid-cols-3 gap-4 sm:gap-5">
          <ChartCard
            className="lg:col-span-2"
            accent="#4f46e5"
            title={isFr ? 'Travaux par jour' : 'Jobs per day'}
            subtitle={isFr ? 'Par date de service · annulés exclus' : 'By service date · cancelled excluded'}
            action={<div className="hidden sm:flex items-center gap-3 text-[11px] mr-1">
              <span className="inline-flex items-center gap-1.5"><Swatch color={t.series[0]!} line />{isFr ? 'Terminés' : 'Completed'} <b className="tabular-nums">{cur.completed}</b></span>
              <span className="inline-flex items-center gap-1.5"><Swatch color={t.series[1]!} line />{isFr ? 'Ouverts' : 'Open'} <b className="tabular-nums">{cur.jobs - cur.completed}</b></span>
            </div>}
            table={<DataTable head={['Date', isFr ? 'Terminés' : 'Completed', isFr ? 'Ouverts' : 'Open']} rows={trends.jobsPerDay.filter((d) => d.completed + d.open).map((d) => [d.date, d.completed, d.open])} />}
          >
            {cur.jobs === 0
              ? <EmptyChart text={isFr ? 'Aucun travail sur la période.' : 'No jobs in this period.'} />
              : <JobsLineChart data={trends.jobsPerDay} labels={{ completed: isFr ? 'Terminés' : 'Completed', open: isFr ? 'Ouverts' : 'Open' }} />}
          </ChartCard>

          <ChartCard
            accent="#db2777"
            title={isFr ? 'Répartition par client' : 'Jobs by client'}
            subtitle={isFr ? 'Part des travaux de la période' : 'Share of jobs in the period'}
            table={<DataTable head={['Client', isFr ? 'Travaux' : 'Jobs']} rows={clientSlices.map((s) => [s.label, s.value])} />}
          >
            {clientSlices.length === 0
              ? <EmptyChart text={isFr ? 'Aucun client sur la période.' : 'No clients in this period.'} />
              : <ShareDonut slices={clientSlices} centerValue={String(cur.jobs)} centerLabel={isFr ? 'travaux' : 'jobs'} />}
          </ChartCard>

          <ChartCard
            className="lg:col-span-2"
            accent="#059669"
            title={isFr ? 'Facturation vs dépenses' : 'Billing vs expenses'}
            subtitle={isFr ? 'Par semaine (lundi) · factures refusées exclues' : 'Per week (Monday) · rejected bills excluded'}
            action={<div className="hidden sm:flex items-center gap-3 text-[11px] mr-1">
              <span className="inline-flex items-center gap-1.5"><Swatch color={t.series[0]!} />{isFr ? 'Facturé' : 'Billed'} <b className="tabular-nums">{money(cur.billed)}</b></span>
              <span className="inline-flex items-center gap-1.5"><Swatch color={t.series[1]!} line />{isFr ? 'Dépenses' : 'Expenses'} <b className="tabular-nums">{money(cur.expenses)}</b></span>
            </div>}
            table={<DataTable head={[isFr ? 'Semaine du' : 'Week of', isFr ? 'Facturé' : 'Billed', isFr ? 'Dépenses' : 'Expenses', isFr ? 'Écart' : 'Net']}
              rows={trends.moneyPerWeek.map((w) => [w.weekStart, money(w.billed), money(w.expenses), money(w.billed - w.expenses)])} />}
          >
            {cur.billed + cur.expenses === 0
              ? <EmptyChart text={isFr ? 'Aucune facture sur la période.' : 'No bills in this period.'} />
              : <MoneyLineChart data={trends.moneyPerWeek} money={money}
                  labels={{ billed: isFr ? 'Facturé' : 'Billed', expenses: isFr ? 'Dépenses' : 'Expenses', net: isFr ? 'Écart' : 'Net', weekOf: isFr ? 'Semaine du' : 'Week of' }} />}
          </ChartCard>

          <ChartCard
            accent="#7c3aed"
            title={isFr ? 'Heures par chauffeur' : 'Hours by driver'}
            subtitle={isFr ? `Travaux terminés · ${cur.hours} h au total` : `Completed jobs · ${cur.hours} h total`}
            table={<DataTable head={[isFr ? 'Chauffeur' : 'Driver', isFr ? 'Heures' : 'Hours', isFr ? 'Travaux' : 'Jobs']} rows={trends.driverHours.map((d) => [d.name, d.hours, d.jobs])} />}
          >
            {trends.driverHours.some((d) => d.hours > 0)
              ? <DriverHoursBars data={trends.driverHours} labels={{ hours: isFr ? 'Heures' : 'Hours', jobs: isFr ? 'Travaux terminés' : 'Completed jobs' }} />
              : <EmptyChart text={isFr ? 'Aucune heure enregistrée.' : 'No recorded hours.'} />}
          </ChartCard>
        </div>
      </section>

      <p className="text-center text-[11px] text-[var(--text-muted)] pb-2">
        <Receipt className="inline h-3 w-3 mr-1" />
        {isFr ? 'Montants en' : 'Amounts in'} {currency} · {isFr ? 'actualisation automatique toutes les 30 s' : 'auto-refreshes every 30 s'}
      </p>
    </div>
  );
}
