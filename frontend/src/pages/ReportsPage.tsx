/**
 * Reports & Analytics — a printable management report for a chosen period:
 * 1. Overview KPIs   2. Operations (jobs over time, status, types, clients)
 * 3. Finance (billed vs expenses, spending mix, revenue by client, vendors, partner work)
 * 4. Fleet & maintenance (utilization, fuel, maintenance cost)   5. Drivers (finalized hours, timesheets)
 * 6. Detail tables. Every chart has a Table view; CSV exports and Print / PDF use the same filters.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BarChart3, Briefcase, CalendarRange, CheckCircle2, ChevronDown, Clock, Download, Fuel, Loader2, Printer, Receipt, Search,
  TrendingDown, TrendingUp, Wallet, Wrench, X,
} from 'lucide-react';
import { API_BASE, apiFetch } from '../services/api/client.ts';
import { useAuthStore } from '../stores/authStore.ts';
import { formatMoney } from '../utils/currency.ts';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { CARD_ACCENT, fieldInput, primaryBtn, secondaryBtn, type CardAccent } from '../components/ui/WorkspacePrimitives.tsx';
import {
  ChartCard, DataTable, EmptyChart, JobsLineChart, MoneyLineChart, RankedBars, ShareDonut, STATUS, StackedColumns, shortDate, useChartTheme,
  type ShareSlice,
} from '../features/dashboard/TrendCharts.tsx';

interface AnalyticsData {
  kpis: {
    totalJobs: number; completedJobs: number; billReceiptsCount: number; approvedGasOtherTotal: number;
    gasBillsCount: number; gasBillsAmount: number; gasLitres: number; jobBillsCount: number; jobBillsTotal?: number;
    otherBillsCount: number; otherBillsAmount: number; finalizedDriverWorkHours: number; finalizedTravelHours: number;
  };
  jobsByType: Array<{ jobType: string; count: number }>;
  finalizedDriverHours: Array<{ driver: string; workHours: number; travelHours: number; weeks: number }>;
  vehicleUtilization: Array<{ vehicle: string; jobs: number; workHours: number }>;
  jobDetails: Array<{ id: string; jobNumber: string; serviceDate: string; client: string; title: string; jobType: string; status: string; driver: string; vehicle: string; workHours: number }>;
  billDetails: Array<{ id: string; billDate: string; category: string; billType: string; billNumber: string; vendor: string; amount: number; total?: number; rate?: number; customer?: string; partner?: string; litres: number; status: string; driver?: string; vehicle?: string }>;
  maintenanceDetails?: Array<{ id: string; serviceDate: string; vehicle: string; serviceType: string; provider: string; cost: number; status: string }>;
  timesheetDetails?: Array<{ id: string; driver: string; weekStart: string; weekEnd: string; status: string; workHours: number; travelHours: number }>;
  documentsByType?: Array<{ documentType: string; count: number }>;
}

type Preset = 'this_month' | 'last_month' | 'last_30' | 'last_90' | 'this_year' | 'all' | 'custom';
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function presetRange(p: Preset): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  switch (p) {
    case 'this_month': return { from: iso(new Date(y, m, 1)), to: iso(now) };
    case 'last_month': return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
    case 'last_30': return { from: iso(new Date(y, m, now.getDate() - 29)), to: iso(now) };
    case 'last_90': return { from: iso(new Date(y, m, now.getDate() - 89)), to: iso(now) };
    case 'this_year': return { from: iso(new Date(y, 0, 1)), to: iso(now) };
    default: return { from: '', to: '' };
  }
}

const DONE = new Set(['completed', 'approved', 'closed']);
const CANCELLED = new Set(['cancelled', 'canceled', 'rejected']);

type Bucket = 'day' | 'week' | 'month';
function bucketOf(date: string, b: Bucket): string {
  if (b === 'day') return date;
  if (b === 'month') return `${date.slice(0, 7)}-01`;
  const d = new Date(`${date}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}
function bucketKeys(from: string, to: string, b: Bucket): string[] {
  if (!from || !to || from > to) return [];
  const out: string[] = [];
  const cur = new Date(`${bucketOf(from, b)}T12:00:00Z`);
  const end = new Date(`${to}T12:00:00Z`);
  while (cur <= end && out.length < 400) {
    out.push(cur.toISOString().slice(0, 10));
    if (b === 'day') cur.setUTCDate(cur.getUTCDate() + 1);
    else if (b === 'week') cur.setUTCDate(cur.getUTCDate() + 7);
    else cur.setUTCMonth(cur.getUTCMonth() + 1);
  }
  return out;
}

function Kpi({ accent, icon, label, value, sub }: { accent: CardAccent; icon: ReactNode; label: string; value: ReactNode; sub?: ReactNode }) {
  const c = CARD_ACCENT[accent];
  return (
    <div className={`relative overflow-hidden rounded-xl border ${c.card} p-3.5 sm:p-4 flex flex-col gap-1 min-w-0 print-avoid-break`}>
      <span className={`absolute inset-x-0 top-0 h-[3px] ${c.bar}`} aria-hidden />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)] truncate">{label}</span>
        <span className={`h-7 w-7 shrink-0 rounded-lg flex items-center justify-center ${c.icon}`}>{icon}</span>
      </div>
      <span className="text-[22px] font-bold tabular-nums leading-tight text-[var(--text)] truncate">{value}</span>
      {sub && <span className="text-[11px] text-[var(--text-muted)] truncate">{sub}</span>}
    </div>
  );
}

function SectionTitle({ n, title, subtitle }: { n: number; title: string; subtitle?: string }) {
  return (
    <div className="flex items-end justify-between gap-2 pt-2 print-avoid-break">
      <div className="flex items-center gap-2.5">
        <span className="h-6 w-6 rounded-md bg-[#0F172A] text-white text-[11px] font-bold flex items-center justify-center dark:bg-white dark:text-[#0F172A]">{n}</span>
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
      </div>
      {subtitle && <span className="text-[11px] text-[var(--text-muted)]">{subtitle}</span>}
    </div>
  );
}

/** Detail table with a row cap on screen ("Show all"); print always shows every row. */
function DetailTable({ title, count, head, rows, footer, fr }: {
  title: string; count: number; head: Array<{ label: string; right?: boolean }>; rows: ReactNode[][]; footer?: ReactNode; fr: boolean;
}) {
  const [open, setOpen] = useState(true);
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 25);
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-xs overflow-hidden print-avoid-break">
      <button type="button" onClick={() => setOpen((v) => !v)} className="w-full flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border)] cursor-pointer print:cursor-default">
        <span className="font-semibold text-[13px]">{title} <span className="ml-1 rounded-full bg-[var(--bg)] px-2 py-0.5 text-[10px] font-bold text-[var(--text-muted)]">{count}</span></span>
        <ChevronDown className={`h-4 w-4 text-[var(--text-muted)] transition-transform print:hidden ${open ? 'rotate-180' : ''}`} />
      </button>
      <div className={open ? '' : 'hidden print:block'}>
        {rows.length === 0 ? (
          <p className="p-6 text-center text-[var(--text-muted)]">{fr ? 'Aucune donnée pour cette période.' : 'No data for this period.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-[var(--bg)]/60">
                <tr>{head.map((h) => <th key={h.label} className={`px-3 py-2 font-semibold text-[11px] text-[var(--text-muted)] whitespace-nowrap ${h.right ? 'text-right' : 'text-left'}`}>{h.label}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {shown.map((r, i) => (
                  <tr key={i} className="hover:bg-[var(--bg)]/40">
                    {r.map((c, j) => <td key={j} className={`px-3 py-1.5 ${head[j]?.right ? 'text-right tabular-nums' : ''}`}>{c}</td>)}
                  </tr>
                ))}
                {/* Print: the rows hidden on screen. */}
                {!all && rows.slice(25).map((r, i) => (
                  <tr key={`p${i}`} className="hidden print:table-row">
                    {r.map((c, j) => <td key={j} className={`px-3 py-1.5 ${head[j]?.right ? 'text-right tabular-nums' : ''}`}>{c}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(rows.length > 25 || footer) && (
          <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-t border-[var(--border)] bg-[var(--bg)]/40">
            {rows.length > 25 ? (
              <button type="button" onClick={() => setAll((v) => !v)} className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer print:hidden">
                {all ? (fr ? 'Afficher moins' : 'Show less') : (fr ? `Afficher les ${rows.length} lignes` : `Show all ${rows.length} rows`)}
              </button>
            ) : <span />}
            {footer && <div className="font-semibold tabular-nums">{footer}</div>}
          </div>
        )}
      </div>
    </section>
  );
}

export function ReportsAnalyticsPage() {
  const { accessToken, locale, currency, user } = useAuthStore();
  const fr = locale === 'fr-CA';
  const t = useChartTheme();
  const [preset, setPreset] = useState<Preset>('this_month');
  const [from, setFrom] = useState(() => presetRange('this_month').from);
  const [to, setTo] = useState(() => presetRange('this_month').to);
  const [q, setQ] = useState('');
  const [applied, setApplied] = useState({ from: presetRange('this_month').from, to: presetRange('this_month').to, q: '' });
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [generatedAt, setGeneratedAt] = useState<Date>(new Date());

  async function load(range = { from, to, q }) {
    if (!accessToken) return;
    setLoading(true);
    const params = new URLSearchParams();
    if (range.from) params.set('from', range.from);
    if (range.to) params.set('to', range.to);
    if (range.q.trim()) params.set('q', range.q.trim());
    try {
      setData(await apiFetch<AnalyticsData>(`/api/v1/reports/analytics?${params}`, { token: accessToken }));
      setApplied({ ...range, q: range.q.trim() });
      setGeneratedAt(new Date());
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); }, [accessToken]);

  function choosePreset(p: Preset) {
    setPreset(p);
    if (p === 'custom') return;
    const r = presetRange(p);
    setFrom(r.from);
    setTo(r.to);
    void load({ ...r, q });
  }

  async function downloadCsv(kind: 'jobs' | 'bills') {
    if (!accessToken) return;
    const params = new URLSearchParams();
    if (applied.from) params.set('from', applied.from);
    if (applied.to) params.set('to', applied.to);
    if (applied.q) params.set('q', applied.q);
    const res = await fetch(`${API_BASE}/api/v1/reports/export/${kind}.csv?${params}`, { credentials: 'include', headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) return;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = `report-${kind}-${applied.from || 'all'}_${applied.to || 'all'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const money = (n: number) => formatMoney(String((Math.round(n * 100) / 100).toFixed(2)), currency);
  const num = (n: number, d = 1) => n.toLocaleString(locale, { maximumFractionDigits: d });

  const m = useMemo(() => {
    if (!data) return null;
    const jobs = data.jobDetails;
    const bills = data.billDetails.filter((b) => b.status !== 'rejected');
    const maint = data.maintenanceDetails ?? [];
    const valueOf = (b: AnalyticsData['billDetails'][number]) => b.total ?? b.amount ?? 0;
    const jobBills = bills.filter((b) => b.category === 'job');
    const gas = bills.filter((b) => b.category === 'gas');
    const other = bills.filter((b) => b.category === 'other');

    // Period actually covered (for "All dates", from the data itself).
    const dates = [...jobs.map((j) => j.serviceDate), ...bills.map((b) => b.billDate), ...maint.map((x) => x.serviceDate)].filter(Boolean).sort();
    const start = applied.from || dates[0] || '';
    const end = applied.to || dates[dates.length - 1] || '';
    const spanDays = start && end ? Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1 : 0;
    const jobBucket: Bucket = spanDays <= 45 ? 'day' : spanDays <= 200 ? 'week' : 'month';
    const moneyBucket: Bucket = spanDays <= 120 ? 'week' : 'month';

    const jobsSeries = (() => {
      const keys = bucketKeys(start, end, jobBucket);
      const map = new Map(keys.map((k) => [k, { date: k, completed: 0, open: 0 }]));
      for (const j of jobs) {
        if (CANCELLED.has(j.status)) continue;
        const k = bucketOf(j.serviceDate, jobBucket);
        const row = map.get(k) ?? { date: k, completed: 0, open: 0 };
        if (DONE.has(j.status)) row.completed += 1; else row.open += 1;
        map.set(k, row);
      }
      return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
    })();

    const moneySeries = (() => {
      const keys = bucketKeys(start, end, moneyBucket);
      const map = new Map(keys.map((k) => [k, { weekStart: k, billed: 0, expenses: 0, gas: 0, other: 0, maintenance: 0 }]));
      const row = (d: string) => {
        const k = bucketOf(d, moneyBucket);
        const r = map.get(k) ?? { weekStart: k, billed: 0, expenses: 0, gas: 0, other: 0, maintenance: 0 };
        map.set(k, r);
        return r;
      };
      for (const b of jobBills) row(b.billDate).billed += valueOf(b);
      for (const b of gas) { const r = row(b.billDate); r.gas += b.amount; r.expenses += b.amount; }
      for (const b of other) { const r = row(b.billDate); r.other += b.amount; r.expenses += b.amount; }
      for (const x of maint) { const r = row(x.serviceDate); r.maintenance += x.cost; r.expenses += x.cost; }
      return [...map.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart))
        .map((r) => ({ ...r, billed: Math.round(r.billed * 100) / 100, expenses: Math.round(r.expenses * 100) / 100 }));
    })();

    const group = <T,>(rows: T[], key: (r: T) => string, value: (r: T) => number) => {
      const out = new Map<string, number>();
      for (const r of rows) { const k = key(r) || '—'; out.set(k, (out.get(k) ?? 0) + value(r)); }
      return [...out.entries()].map(([name, v]) => ({ name, value: Math.round(v * 100) / 100 }));
    };

    const statusCount = new Map<string, number>();
    for (const j of jobs) statusCount.set(j.status, (statusCount.get(j.status) ?? 0) + 1);

    const billed = jobBills.reduce((s, b) => s + valueOf(b), 0);
    const gasTotal = gas.reduce((s, b) => s + b.amount, 0);
    const otherTotal = other.reduce((s, b) => s + b.amount, 0);
    const maintTotal = maint.reduce((s, x) => s + x.cost, 0);
    const expenses = gasTotal + otherTotal + maintTotal;
    const activeJobs = jobs.filter((j) => !CANCELLED.has(j.status));
    const completed = activeJobs.filter((j) => DONE.has(j.status)).length;
    const partnerBilled = jobBills.filter((b) => b.partner).reduce((s, b) => s + valueOf(b), 0);

    return {
      start, end, spanDays, jobBucket, moneyBucket, jobsSeries, moneySeries,
      billed, gasTotal, otherTotal, maintTotal, expenses, net: billed - expenses,
      completed, activeJobs: activeJobs.length, cancelled: jobs.length - activeJobs.length,
      completionRate: activeJobs.length ? Math.round((completed / activeJobs.length) * 100) : 0,
      partnerBilled, ownBilled: billed - partnerBilled,
      statusCount,
      clientsByJobs: group(activeJobs, (j) => j.client, () => 1),
      revenueByClient: group(jobBills, (b) => b.customer ?? '', valueOf),
      revenueByPartner: group(jobBills.filter((b) => b.partner), (b) => b.partner ?? '', valueOf),
      vendors: group([...gas, ...other], (b) => b.vendor, (b) => b.amount),
      fuelByVehicle: group(gas.filter((b) => b.vehicle), (b) => b.vehicle ?? '', (b) => b.litres),
      maintByVehicle: group(maint, (x) => x.vehicle, (x) => x.cost),
      maintByType: group(maint, (x) => x.serviceType, (x) => x.cost),
      jobTypes: (data.jobsByType ?? []).map((x) => ({ name: x.jobType, value: x.count })),
    };
  }, [data, applied.from, applied.to]);

  const periodText = applied.from || applied.to
    ? `${applied.from ? new Date(`${applied.from}T12:00:00`).toLocaleDateString(locale, { dateStyle: 'medium' }) : '…'} – ${applied.to ? new Date(`${applied.to}T12:00:00`).toLocaleDateString(locale, { dateStyle: 'medium' }) : '…'}`
    : (fr ? 'Toutes les dates' : 'All dates');
  const bucketWord = (b: Bucket) => (b === 'day' ? (fr ? 'par jour' : 'per day') : b === 'week' ? (fr ? 'par semaine' : 'per week') : (fr ? 'par mois' : 'per month'));
  const companyName = user?.activeCompany?.tradingName || user?.activeCompany?.legalName || '';

  const presets: Array<{ key: Preset; label: string }> = [
    { key: 'this_month', label: fr ? 'Ce mois-ci' : 'This month' },
    { key: 'last_month', label: fr ? 'Mois dernier' : 'Last month' },
    { key: 'last_30', label: fr ? '30 jours' : 'Last 30 days' },
    { key: 'last_90', label: fr ? '90 jours' : 'Last 90 days' },
    { key: 'this_year', label: fr ? 'Cette année' : 'This year' },
    { key: 'all', label: fr ? 'Tout' : 'All time' },
    { key: 'custom', label: fr ? 'Personnalisé' : 'Custom' },
  ];

  const STATUS_COLORS: Record<string, string> = {
    completed: STATUS.good, approved: '#059669', closed: '#64748B', working: t.series[0]!, on_break: t.series[3]!,
    en_route: t.series[5]!, arrived: t.series[2]!, accepted: '#0284c7', assigned: '#6366f1', requested: t.other, cancelled: STATUS.critical,
  };
  const statusSlices: ShareSlice[] = m
    ? [...m.statusCount.entries()].sort((a, b) => b[1] - a[1]).map(([k, v], i) => ({
        key: k, label: k.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()), value: v, color: STATUS_COLORS[k] ?? t.series[i % t.series.length]!,
      }))
    : [];
  const spendSlices: ShareSlice[] = m ? [
    { key: 'gas', label: fr ? 'Carburant' : 'Fuel', value: m.gasTotal, color: t.series[3]! },
    { key: 'other', label: fr ? 'Autres factures' : 'Other bills', value: m.otherTotal, color: t.series[4]! },
    { key: 'maint', label: fr ? 'Entretien' : 'Maintenance', value: m.maintTotal, color: t.series[5]! },
  ] : [];

  return (
    <div className="space-y-5 sm:space-y-6 max-w-7xl mx-auto report-page">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{fr ? 'Rapports et analytique' : 'Reports & Analytics'}</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">{fr ? 'Rapport de gestion par période : opérations, finances, flotte et chauffeurs.' : 'Management report by period: operations, finance, fleet and drivers.'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void downloadCsv('jobs')} className={secondaryBtn}><Download className="h-3.5 w-3.5" />{fr ? 'Travaux CSV' : 'Jobs CSV'}</button>
          <button type="button" onClick={() => void downloadCsv('bills')} className={secondaryBtn}><Download className="h-3.5 w-3.5" />{fr ? 'Factures CSV' : 'Bills CSV'}</button>
          <button type="button" onClick={() => window.print()} className={primaryBtn}><Printer className="h-3.5 w-3.5" />{fr ? 'Imprimer / PDF' : 'Print / PDF'}</button>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-4 space-y-3 shadow-2xs print:hidden">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={fr ? 'Période' : 'Period'}>
          {presets.map((p) => (
            <button key={p.key} type="button" onClick={() => choosePreset(p.key)} aria-pressed={preset === p.key}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${preset === p.key ? 'bg-[#2563EB] text-white' : 'border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--bg)]'}`}>
              {p.label}
            </button>
          ))}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); setPreset(from || to ? 'custom' : 'all'); void load(); }} className="grid sm:grid-cols-[1fr_1fr_2fr_auto] gap-2 items-end">
          <label className="text-[11px] font-semibold text-[var(--text-muted)]">{fr ? 'Du' : 'From'}<input type="date" className={`${fieldInput} mt-1`} value={from} onChange={(e) => { setFrom(e.target.value); setPreset('custom'); }} /></label>
          <label className="text-[11px] font-semibold text-[var(--text-muted)]">{fr ? 'Au' : 'To'}<input type="date" className={`${fieldInput} mt-1`} value={to} onChange={(e) => { setTo(e.target.value); setPreset('custom'); }} /></label>
          <label className="text-[11px] font-semibold text-[var(--text-muted)] relative">{fr ? 'Recherche' : 'Search'}
            <Search className="h-3.5 w-3.5 absolute left-3 bottom-2.5 text-[var(--text-muted)] pointer-events-none" />
            <input className={`${fieldInput} mt-1 pl-8`} value={q} onChange={(e) => setQ(e.target.value)} placeholder={fr ? 'No de travail, client, fournisseur…' : 'Job #, client, vendor…'} />
            {q && <button type="button" onClick={() => setQ('')} className="absolute right-2.5 bottom-2.5 text-[var(--text-muted)] cursor-pointer" aria-label="Clear"><X className="h-3.5 w-3.5" /></button>}
          </label>
          <button type="submit" className={primaryBtn}>{loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarRange className="h-3.5 w-3.5" />}{fr ? 'Générer' : 'Generate'}</button>
        </form>
      </div>

      {/* Report cover (also the print header) */}
      <div className="rounded-2xl border border-[var(--border)] bg-gradient-to-br from-[#0F172A] to-[#1E3A8A] text-white p-5 sm:p-6 print:bg-none print:text-black print:border-black/20 print-avoid-break">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-[11px] uppercase tracking-[0.14em] text-white/70 print:text-black/60">{fr ? 'Rapport de gestion' : 'Management report'}{companyName ? ` · ${companyName}` : ''}</div>
            <div className="text-2xl font-bold mt-1 tracking-tight">{periodText}</div>
            <div className="text-[11px] text-white/70 mt-1 print:text-black/60">
              {fr ? 'Généré le' : 'Generated'} {generatedAt.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
              {applied.q ? ` · ${fr ? 'Filtre' : 'Filter'} « ${applied.q} »` : ''}
            </div>
          </div>
          {m && (
            <div className="grid grid-cols-3 gap-4 text-right">
              <div><div className="text-[10px] uppercase tracking-wide text-white/60 print:text-black/60">{fr ? 'Facturé' : 'Billed'}</div><div className="text-lg font-bold tabular-nums">{money(m.billed)}</div></div>
              <div><div className="text-[10px] uppercase tracking-wide text-white/60 print:text-black/60">{fr ? 'Dépenses' : 'Expenses'}</div><div className="text-lg font-bold tabular-nums">{money(m.expenses)}</div></div>
              <div><div className="text-[10px] uppercase tracking-wide text-white/60 print:text-black/60">{fr ? 'Net' : 'Net'}</div><div className={`text-lg font-bold tabular-nums ${m.net < 0 ? 'text-red-300 print:text-red-700' : 'text-emerald-300 print:text-emerald-700'}`}>{money(m.net)}</div></div>
            </div>
          )}
        </div>
      </div>

      {failed && <p className="text-xs text-red-600">{fr ? 'Impossible de charger le rapport.' : 'The report could not be loaded.'}</p>}
      {loading && !data && (
        <div className="flex flex-col items-center justify-center py-20 gap-3 text-xs text-[var(--text-muted)]">
          <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />{fr ? 'Préparation du rapport…' : 'Preparing report…'}
        </div>
      )}

      {data && m && (
        <div className={`space-y-5 sm:space-y-6 transition-opacity ${loading ? 'opacity-60' : ''}`}>
          {/* 1. Overview */}
          <SectionTitle n={1} title={fr ? 'Vue d’ensemble' : 'Overview'} subtitle={m.spanDays ? `${m.spanDays} ${fr ? 'jours' : 'days'}` : undefined} />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Kpi accent="blue" icon={<Briefcase className="h-3.5 w-3.5" />} label={fr ? 'Travaux' : 'Jobs'} value={num(m.activeJobs, 0)} sub={`${m.completed} ${fr ? 'terminés' : 'completed'}${m.cancelled ? ` · ${m.cancelled} ${fr ? 'annulés' : 'cancelled'}` : ''}`} />
            <Kpi accent="teal" icon={<CheckCircle2 className="h-3.5 w-3.5" />} label={fr ? 'Taux de complétion' : 'Completion rate'} value={`${m.completionRate}%`} sub={fr ? 'des travaux non annulés' : 'of non-cancelled jobs'} />
            <Kpi accent="indigo" icon={<Receipt className="h-3.5 w-3.5" />} label={fr ? 'Facturé' : 'Billed'} value={money(m.billed)} sub={`${data.kpis.jobBillsCount} ${fr ? 'factures de travail' : 'job bills'}`} />
            <Kpi accent="orange" icon={<TrendingDown className="h-3.5 w-3.5" />} label={fr ? 'Dépenses' : 'Expenses'} value={money(m.expenses)} sub={fr ? 'carburant + autres + entretien' : 'fuel + other + maintenance'} />
            <Kpi accent={m.net < 0 ? 'rose' : 'emerald'} icon={<Wallet className="h-3.5 w-3.5" />} label={fr ? 'Écart net' : 'Net'} value={money(m.net)} sub={m.billed ? `${Math.round((m.net / m.billed) * 100)}% ${fr ? 'du facturé' : 'of billed'}` : (fr ? 'facturé − dépenses' : 'billed − expenses')} />
            <Kpi accent="amber" icon={<Fuel className="h-3.5 w-3.5" />} label={fr ? 'Carburant' : 'Fuel'} value={`${num(data.kpis.gasLitres, 0)} L`} sub={`${money(m.gasTotal)} · ${data.kpis.gasBillsCount} ${fr ? 'factures' : 'bills'}`} />
            <Kpi accent="violet" icon={<Clock className="h-3.5 w-3.5" />} label={fr ? 'Heures chauffeurs' : 'Driver hours'} value={`${num(data.kpis.finalizedDriverWorkHours)} h`} sub={`${num(data.kpis.finalizedTravelHours)} h ${fr ? 'de trajet · finalisées' : 'travel · finalized'}`} />
            <Kpi accent="sky" icon={<Wrench className="h-3.5 w-3.5" />} label={fr ? 'Entretien' : 'Maintenance'} value={money(m.maintTotal)} sub={`${(data.maintenanceDetails ?? []).length} ${fr ? 'interventions' : 'services'}`} />
          </div>

          {/* 2. Operations */}
          <SectionTitle n={2} title={fr ? 'Opérations' : 'Operations'} />
          <div className="grid lg:grid-cols-3 gap-4 sm:gap-5">
            <ChartCard className="lg:col-span-2" accent="#2563EB"
              title={fr ? 'Travaux dans le temps' : 'Jobs over time'}
              subtitle={`${bucketWord(m.jobBucket)} · ${fr ? 'annulés exclus' : 'cancelled excluded'}`}
              table={<DataTable head={[fr ? 'Période' : 'Period', fr ? 'Terminés' : 'Completed', fr ? 'Ouverts' : 'Open']} rows={m.jobsSeries.filter((r) => r.completed + r.open).map((r) => [r.date, r.completed, r.open])} />}>
              {m.activeJobs === 0 ? <EmptyChart text={fr ? 'Aucun travail sur la période.' : 'No jobs in this period.'} />
                : <JobsLineChart data={m.jobsSeries} labels={{ completed: fr ? 'Terminés' : 'Completed', open: fr ? 'Ouverts' : 'Open' }} />}
            </ChartCard>
            <ChartCard accent="#0d9488" title={fr ? 'Statut des travaux' : 'Job status'} subtitle={`${data.jobDetails.length} ${fr ? 'travaux' : 'jobs'}`}
              table={<DataTable head={[fr ? 'Statut' : 'Status', fr ? 'Travaux' : 'Jobs']} rows={statusSlices.map((s) => [s.label, s.value])} />}>
              {statusSlices.length === 0 ? <EmptyChart text={fr ? 'Aucun travail.' : 'No jobs.'} />
                : <ShareDonut slices={statusSlices} centerValue={String(data.jobDetails.length)} centerLabel={fr ? 'travaux' : 'jobs'} />}
            </ChartCard>
            <ChartCard accent="#4f46e5" title={fr ? 'Clients les plus actifs' : 'Top clients'} subtitle={fr ? 'Nombre de travaux' : 'Number of jobs'}
              table={<DataTable head={['Client', fr ? 'Travaux' : 'Jobs']} rows={[...m.clientsByJobs].sort((a, b) => b.value - a.value).map((r) => [r.name, r.value])} />}>
              {m.clientsByJobs.length === 0 ? <EmptyChart text={fr ? 'Aucun client.' : 'No clients.'} height="h-32" />
                : <RankedBars data={m.clientsByJobs} valueLabel={fr ? 'Travaux' : 'Jobs'} color={t.series[0]} max={8} />}
            </ChartCard>
            <ChartCard accent="#7c3aed" title={fr ? 'Travaux par type' : 'Jobs by type'}
              table={<DataTable head={['Type', fr ? 'Travaux' : 'Jobs']} rows={m.jobTypes.map((r) => [r.name, r.value])} />}>
              {m.jobTypes.length === 0 ? <EmptyChart text={fr ? 'Aucun type.' : 'No job types.'} height="h-32" />
                : <RankedBars data={m.jobTypes} valueLabel={fr ? 'Travaux' : 'Jobs'} color={t.series[5]} max={8} />}
            </ChartCard>
            <ChartCard accent="#d97706" title={fr ? 'Utilisation des camions' : 'Truck utilization'} subtitle={fr ? 'Travaux assignés par camion' : 'Jobs assigned per truck'}
              table={<DataTable head={[fr ? 'Camion' : 'Truck', fr ? 'Travaux' : 'Jobs', fr ? 'Heures' : 'Hours']} rows={data.vehicleUtilization.map((v) => [v.vehicle, v.jobs, v.workHours])} />}>
              {data.vehicleUtilization.length === 0 ? <EmptyChart text={fr ? 'Aucun camion assigné.' : 'No trucks assigned.'} height="h-32" />
                : <RankedBars data={data.vehicleUtilization.map((v) => ({ name: v.vehicle, value: v.jobs, hint: `${v.workHours} h` }))} valueLabel={fr ? 'Travaux' : 'Jobs'} color={t.series[3]} max={8} />}
            </ChartCard>
          </div>

          {/* 3. Finance */}
          <SectionTitle n={3} title={fr ? 'Finances' : 'Finance'} subtitle={fr ? 'Factures refusées exclues' : 'Rejected bills excluded'} />
          <div className="grid lg:grid-cols-3 gap-4 sm:gap-5">
            <ChartCard className="lg:col-span-2" accent="#059669" title={fr ? 'Facturé vs dépenses' : 'Billed vs expenses'} subtitle={bucketWord(m.moneyBucket)}
              table={<DataTable head={[fr ? 'Période' : 'Period', fr ? 'Facturé' : 'Billed', fr ? 'Dépenses' : 'Expenses', 'Net']} rows={m.moneySeries.map((r) => [r.weekStart, money(r.billed), money(r.expenses), money(r.billed - r.expenses)])} />}>
              {m.billed + m.expenses === 0 ? <EmptyChart text={fr ? 'Aucune donnée financière.' : 'No financial data.'} />
                : <MoneyLineChart data={m.moneySeries} money={money} labels={{ billed: fr ? 'Facturé' : 'Billed', expenses: fr ? 'Dépenses' : 'Expenses', net: 'Net', weekOf: fr ? 'Période du' : 'Period of' }} />}
            </ChartCard>
            <ChartCard accent="#ea580c" title={fr ? 'Répartition des dépenses' : 'Where the money goes'}
              table={<DataTable head={[fr ? 'Catégorie' : 'Category', fr ? 'Montant' : 'Amount']} rows={spendSlices.map((s) => [s.label, money(s.value)])} />}>
              {m.expenses === 0 ? <EmptyChart text={fr ? 'Aucune dépense.' : 'No expenses.'} />
                : <ShareDonut slices={spendSlices} centerValue={money(m.expenses)} centerLabel={fr ? 'dépenses' : 'expenses'} format={money} />}
            </ChartCard>
            <ChartCard className="lg:col-span-2" accent="#e11d48" title={fr ? 'Dépenses par catégorie' : 'Spending by category'} subtitle={bucketWord(m.moneyBucket)}
              table={<DataTable head={[fr ? 'Période' : 'Period', fr ? 'Carburant' : 'Fuel', fr ? 'Autres' : 'Other', fr ? 'Entretien' : 'Maintenance']} rows={m.moneySeries.map((r) => [r.weekStart, money(r.gas), money(r.other), money(r.maintenance)])} />}>
              {m.expenses === 0 ? <EmptyChart text={fr ? 'Aucune dépense.' : 'No expenses.'} />
                : <StackedColumns
                    data={m.moneySeries.map((r) => ({ period: r.weekStart, label: m.moneyBucket === 'month' ? new Date(`${r.weekStart}T12:00:00Z`).toLocaleDateString(locale, { month: 'short', year: '2-digit', timeZone: 'UTC' }) : shortDate(r.weekStart, locale), gas: r.gas, other: r.other, maintenance: r.maintenance }))}
                    series={[
                      { key: 'gas', label: fr ? 'Carburant' : 'Fuel', color: t.series[3]! },
                      { key: 'other', label: fr ? 'Autres' : 'Other', color: t.series[4]! },
                      { key: 'maintenance', label: fr ? 'Entretien' : 'Maintenance', color: t.series[5]! },
                    ]}
                    format={money} periodLabel={fr ? 'Période du' : 'Period of'} />}
            </ChartCard>
            <ChartCard accent="#4f46e5" title={fr ? 'Facturé par client' : 'Billed by client'} subtitle={fr ? 'Factures de travail' : 'Job bills'}
              table={<DataTable head={['Client', fr ? 'Facturé' : 'Billed']} rows={[...m.revenueByClient].sort((a, b) => b.value - a.value).map((r) => [r.name, money(r.value)])} />}>
              {m.revenueByClient.length === 0 ? <EmptyChart text={fr ? 'Aucune facture de travail.' : 'No job bills.'} height="h-32" />
                : <RankedBars data={m.revenueByClient} valueLabel={fr ? 'Facturé' : 'Billed'} format={money} color={t.series[0]} max={8} />}
            </ChartCard>
            <ChartCard className={m.revenueByPartner.length ? '' : 'lg:col-span-3'} accent="#d97706" title={fr ? 'Principaux fournisseurs' : 'Top vendors'} subtitle={fr ? 'Carburant et autres factures' : 'Fuel and other bills'}
              table={<DataTable head={[fr ? 'Fournisseur' : 'Vendor', fr ? 'Montant' : 'Amount']} rows={[...m.vendors].sort((a, b) => b.value - a.value).map((r) => [r.name, money(r.value)])} />}>
              {m.vendors.length === 0 ? <EmptyChart text={fr ? 'Aucune facture.' : 'No bills.'} height="h-32" />
                : <RankedBars data={m.vendors} valueLabel={fr ? 'Montant' : 'Amount'} format={money} color={t.series[1]} max={8} />}
            </ChartCard>
            {m.revenueByPartner.length > 0 && (
              <ChartCard className="lg:col-span-2" accent="#7c3aed" title={fr ? 'Travaux des partenaires' : 'Partner work'}
                subtitle={`${money(m.partnerBilled)} ${fr ? 'via partenaires' : 'through partners'} · ${money(m.ownBilled)} ${fr ? 'notre flotte' : 'own fleet'}`}
                table={<DataTable head={[fr ? 'Partenaire' : 'Partner', fr ? 'Facturé' : 'Billed']} rows={m.revenueByPartner.map((r) => [r.name, money(r.value)])} />}>
                <RankedBars data={[{ name: fr ? 'Notre flotte' : 'Own fleet', value: m.ownBilled }, ...m.revenueByPartner]} valueLabel={fr ? 'Facturé' : 'Billed'} format={money} color={t.series[5]} />
              </ChartCard>
            )}
          </div>

          {/* 4. Fleet & maintenance */}
          <SectionTitle n={4} title={fr ? 'Flotte et entretien' : 'Fleet & maintenance'} />
          <div className="grid lg:grid-cols-3 gap-4 sm:gap-5">
            <ChartCard accent="#d97706" title={fr ? 'Carburant par camion' : 'Fuel by truck'} subtitle={fr ? 'Litres' : 'Litres'}
              table={<DataTable head={[fr ? 'Camion' : 'Truck', 'L']} rows={[...m.fuelByVehicle].sort((a, b) => b.value - a.value).map((r) => [r.name, r.value])} />}>
              {m.fuelByVehicle.length === 0 ? <EmptyChart text={fr ? 'Aucun carburant lié à un camion.' : 'No fuel linked to a truck.'} height="h-32" />
                : <RankedBars data={m.fuelByVehicle} valueLabel="L" format={(n) => `${num(n, 0)} L`} color={t.series[3]} max={8} />}
            </ChartCard>
            <ChartCard accent="#0284c7" title={fr ? 'Coût d’entretien par camion' : 'Maintenance cost by truck'}
              table={<DataTable head={[fr ? 'Camion' : 'Truck', fr ? 'Coût' : 'Cost']} rows={[...m.maintByVehicle].sort((a, b) => b.value - a.value).map((r) => [r.name, money(r.value)])} />}>
              {m.maintByVehicle.length === 0 ? <EmptyChart text={fr ? 'Aucun entretien.' : 'No maintenance.'} height="h-32" />
                : <RankedBars data={m.maintByVehicle} valueLabel={fr ? 'Coût' : 'Cost'} format={money} color={t.series[5]} max={8} />}
            </ChartCard>
            <ChartCard accent="#64748b" title={fr ? 'Entretien par type' : 'Maintenance by type'}
              table={<DataTable head={['Type', fr ? 'Coût' : 'Cost']} rows={[...m.maintByType].sort((a, b) => b.value - a.value).map((r) => [r.name, money(r.value)])} />}>
              {m.maintByType.length === 0 ? <EmptyChart text={fr ? 'Aucun entretien.' : 'No maintenance.'} height="h-32" />
                : <RankedBars data={m.maintByType} valueLabel={fr ? 'Coût' : 'Cost'} format={money} color={t.other} max={8} />}
            </ChartCard>
          </div>

          {/* 5. Drivers */}
          <SectionTitle n={5} title={fr ? 'Chauffeurs' : 'Drivers'} subtitle={fr ? 'Feuilles de temps approuvées' : 'Approved timesheets'} />
          <div className="grid lg:grid-cols-3 gap-4 sm:gap-5">
            <ChartCard className="lg:col-span-2" accent="#7c3aed" title={fr ? 'Heures finalisées par chauffeur' : 'Finalized hours by driver'}
              subtitle={`${num(data.kpis.finalizedDriverWorkHours)} h ${fr ? 'de travail' : 'work'} · ${num(data.kpis.finalizedTravelHours)} h ${fr ? 'de trajet' : 'travel'}`}
              table={<DataTable head={[fr ? 'Chauffeur' : 'Driver', fr ? 'Travail (h)' : 'Work (h)', fr ? 'Trajet (h)' : 'Travel (h)', fr ? 'Semaines' : 'Weeks']} rows={data.finalizedDriverHours.map((d) => [d.driver, d.workHours, d.travelHours, d.weeks])} />}>
              {data.finalizedDriverHours.length === 0 ? <EmptyChart text={fr ? 'Aucune feuille de temps approuvée.' : 'No approved timesheets.'} height="h-32" />
                : <RankedBars data={data.finalizedDriverHours.map((d) => ({ name: d.driver, value: d.workHours, hint: `${d.travelHours} h ${fr ? 'trajet' : 'travel'} · ${d.weeks} ${fr ? 'sem.' : 'wk'}` }))} valueLabel={fr ? 'Travail' : 'Work'} format={(n) => `${num(n)} h`} color={t.series[5]} max={12} />}
            </ChartCard>
            <ChartCard accent="#2563EB" title={fr ? 'Feuilles de temps' : 'Timesheets'} subtitle={`${(data.timesheetDetails ?? []).length} ${fr ? 'semaines' : 'weeks'}`}
              table={<DataTable head={[fr ? 'Statut' : 'Status', fr ? 'Semaines' : 'Weeks']} rows={Object.entries((data.timesheetDetails ?? []).reduce<Record<string, number>>((a, x) => { a[x.status] = (a[x.status] ?? 0) + 1; return a; }, {}))} />}>
              {(data.timesheetDetails ?? []).length === 0 ? <EmptyChart text={fr ? 'Aucune feuille de temps.' : 'No timesheets.'} />
                : (() => {
                    const counts = (data.timesheetDetails ?? []).reduce<Record<string, number>>((a, x) => { a[x.status] = (a[x.status] ?? 0) + 1; return a; }, {});
                    const colors: Record<string, string> = { approved: STATUS.good, submitted: t.series[0]!, draft: t.other, returned: STATUS.warning, reopened: STATUS.serious, paid: '#059669', closed: '#64748B' };
                    const slices = Object.entries(counts).map(([k, v], i) => ({ key: k, label: k.replace(/^\w/, (c) => c.toUpperCase()), value: v, color: colors[k] ?? t.series[i % t.series.length]! }));
                    return <ShareDonut slices={slices} centerValue={String((data.timesheetDetails ?? []).length)} centerLabel={fr ? 'semaines' : 'weeks'} />;
                  })()}
            </ChartCard>
          </div>

          {/* 6. Details */}
          <SectionTitle n={6} title={fr ? 'Détails' : 'Details'} />
          <DetailTable fr={fr} title={fr ? 'Travaux' : 'Jobs'} count={data.jobDetails.length}
            head={[{ label: 'Date' }, { label: fr ? 'No' : 'Job #' }, { label: 'Client' }, { label: fr ? 'Chauffeur' : 'Driver' }, { label: fr ? 'Camion' : 'Truck' }, { label: fr ? 'Statut' : 'Status' }, { label: fr ? 'Heures' : 'Hours', right: true }]}
            rows={data.jobDetails.map((r) => [r.serviceDate.slice(0, 10), <span className="font-mono">{r.jobNumber}</span>, r.client || '—', r.driver || '—', r.vehicle || '—', <StatusBadge status={r.status.toUpperCase()} locale={locale} />, num(r.workHours, 2)])}
            footer={`${num(data.jobDetails.reduce((s, r) => s + r.workHours, 0), 2)} h`} />
          <DetailTable fr={fr} title={fr ? 'Factures' : 'Bills'} count={data.billDetails.length}
            head={[{ label: 'Date' }, { label: fr ? 'Catégorie' : 'Category' }, { label: 'Type' }, { label: fr ? 'Fournisseur / client' : 'Vendor / client' }, { label: 'No' }, { label: fr ? 'Statut' : 'Status' }, { label: 'L', right: true }, { label: fr ? 'Montant' : 'Amount', right: true }]}
            rows={data.billDetails.map((r) => [r.billDate, r.category, r.billType, (r.category === 'job' ? r.customer : r.vendor) || r.vendor || '—', r.billNumber || '—',
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${r.status === 'approved' ? 'bg-emerald-100 text-emerald-800' : r.status === 'rejected' ? 'bg-red-100 text-red-800' : 'bg-blue-100 text-blue-800'}`}>{r.status}</span>,
              r.litres ? num(r.litres) : '', money(r.total ?? r.amount)])}
            footer={money(data.billDetails.filter((b) => b.status !== 'rejected').reduce((s, b) => s + (b.total ?? b.amount), 0))} />
          <DetailTable fr={fr} title={fr ? 'Entretien' : 'Maintenance'} count={(data.maintenanceDetails ?? []).length}
            head={[{ label: 'Date' }, { label: fr ? 'Camion' : 'Truck' }, { label: 'Service' }, { label: fr ? 'Fournisseur' : 'Provider' }, { label: fr ? 'Statut' : 'Status' }, { label: fr ? 'Coût' : 'Cost', right: true }]}
            rows={(data.maintenanceDetails ?? []).map((r) => [r.serviceDate, r.vehicle, r.serviceType, r.provider, r.status, money(r.cost)])}
            footer={money(m.maintTotal)} />
          <DetailTable fr={fr} title={fr ? 'Feuilles de temps' : 'Weekly timesheets'} count={(data.timesheetDetails ?? []).length}
            head={[{ label: fr ? 'Chauffeur' : 'Driver' }, { label: fr ? 'Semaine' : 'Week' }, { label: fr ? 'Statut' : 'Status' }, { label: fr ? 'Travail (h)' : 'Work (h)', right: true }, { label: fr ? 'Trajet (h)' : 'Travel (h)', right: true }]}
            rows={(data.timesheetDetails ?? []).map((r) => [r.driver, `${r.weekStart} → ${r.weekEnd}`, r.status, num(r.workHours, 2), num(r.travelHours, 2)])} />
          {(data.documentsByType ?? []).length > 0 && (
            <DetailTable fr={fr} title={fr ? 'Documents téléversés' : 'Documents uploaded'} count={(data.documentsByType ?? []).reduce((s, d) => s + d.count, 0)}
              head={[{ label: 'Type' }, { label: fr ? 'Nombre' : 'Count', right: true }]}
              rows={(data.documentsByType ?? []).map((d) => [d.documentType.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase()), d.count])} />
          )}

          <p className="text-center text-[11px] text-[var(--text-muted)] pb-2 flex items-center justify-center gap-1.5">
            <BarChart3 className="h-3 w-3" />
            {fr ? 'Montants en' : 'Amounts in'} {currency} · {fr ? 'Chaque graphique a une vue Tableau' : 'Every chart has a Table view'} · <TrendingUp className="h-3 w-3" /> {periodText}
          </p>
        </div>
      )}
    </div>
  );
}
