/**
 * Admin dashboard charts, driven by GET /api/v1/reports/dashboard-trends?days=7|30|90.
 * - Jobs per day (stacked: completed / open)
 * - Billing vs expenses per week (grouped, one money axis)
 * - Top clients by jobs, driver work hours (horizontal bars)
 * Colours: validated categorical slots 1–2 (blue, orange), stepped for light/dark surfaces.
 * Every chart has a legend/total in text and a Table view (orange sits under 3:1 on white).
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BarChart, Bar, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts';
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent';
import { BarChart3, Clock, Loader2, Receipt, Table2, Users } from 'lucide-react';
import { apiFetch } from '../../services/api/client.ts';
import { useAuthStore } from '../../stores/authStore.ts';
import { formatMoney } from '../../utils/currency.ts';

type TipProps = TooltipContentProps<ValueType, NameType>;

export interface DashboardTrends {
  days: 7 | 30 | 90;
  from: string;
  to: string;
  jobsPerDay: Array<{ date: string; completed: number; open: number }>;
  moneyPerWeek: Array<{ weekStart: string; billed: number; expenses: number }>;
  topClients: Array<{ name: string; jobs: number }>;
  driverHours: Array<{ driverId: string; name: string; hours: number; jobs: number }>;
  totals: { jobs: number; completed: number; completionRate: number; billed: number; expenses: number; hours: number };
}

const PALETTE = {
  light: { s1: '#257de0', s2: '#f47230', grid: '#E2E8F0', axis: '#475569', surface: '#FFFFFF', cursor: 'rgba(15,23,42,0.05)' },
  dark: { s1: '#338ced', s2: '#e76624', grid: '#1E293B', axis: '#94A3B8', surface: '#0F172A', cursor: 'rgba(248,250,252,0.06)' },
};

function shortDate(key: string, locale: string): string {
  return new Date(`${key}T12:00:00Z`).toLocaleDateString(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function Swatch({ color }: { color: string }) {
  return <span className="inline-block h-2.5 w-2.5 rounded-[3px] shrink-0" style={{ background: color }} aria-hidden />;
}

function ChartCard({ icon, title, subtitle, legend, table, children, className = '' }: {
  icon: ReactNode; title: string; subtitle?: string; legend?: ReactNode; table: ReactNode; children: ReactNode; className?: string;
}) {
  const [showTable, setShowTable] = useState(false);
  const { locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  return (
    <section className={`min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5 space-y-3 ${className}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold text-sm flex items-center gap-1.5">{icon}{title}</h3>
          {subtitle && <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={() => setShowTable((v) => !v)}
          className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--border)] text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg)] cursor-pointer"
          aria-pressed={showTable}
        >
          {showTable ? <BarChart3 className="h-3.5 w-3.5" /> : <Table2 className="h-3.5 w-3.5" />}
          {showTable ? (isFr ? 'Graphique' : 'Chart') : isFr ? 'Tableau' : 'Table'}
        </button>
      </div>
      {legend && <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--text)]">{legend}</div>}
      {showTable ? <div className="max-h-64 overflow-auto rounded-lg border border-[var(--border)]">{table}</div> : children}
    </section>
  );
}

function DataTable({ head, rows }: { head: string[]; rows: Array<Array<string | number>> }) {
  return (
    <table className="w-full text-xs">
      <thead className="sticky top-0 bg-[var(--bg)]">
        <tr>{head.map((h, i) => <th key={h} className={`px-2.5 py-1.5 font-medium text-[var(--text-muted)] ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-[var(--border)]">
        {rows.map((r, i) => (
          <tr key={i}>{r.map((c, j) => <td key={j} className={`px-2.5 py-1.5 ${j ? 'text-right tabular-nums' : ''}`}>{c}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

/** Tooltip in text tokens; the coloured swatch carries identity. */
function TipBox({ title, lines }: { title: string; lines: Array<{ color?: string; label: string; value: string }> }) {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 shadow-lg text-[11px] text-[var(--text)] min-w-36">
      <div className="font-semibold mb-1">{title}</div>
      {lines.map((l) => (
        <div key={l.label} className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">{l.color && <Swatch color={l.color} />}{l.label}</span>
          <span className="font-semibold tabular-nums">{l.value}</span>
        </div>
      ))}
    </div>
  );
}

const PERIODS = [7, 30, 90] as const;

export function DashboardTrendCharts() {
  const { accessToken, locale, currency, dark } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const c = dark ? PALETTE.dark : PALETTE.light;
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<DashboardTrends | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!accessToken) return;
    let alive = true;
    setLoading(true);
    setError(false);
    apiFetch<DashboardTrends>(`/api/v1/reports/dashboard-trends?days=${days}`, { token: accessToken })
      .then((d) => { if (alive) setData(d); })
      .catch(() => { if (alive) setError(true); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [accessToken, days]);

  const money = (n: number) => `${formatMoney(n, currency, 0)} ${currency}`;
  const L = {
    completed: isFr ? 'Terminés' : 'Completed',
    open: isFr ? 'Ouverts' : 'Open',
    billed: isFr ? 'Facturé (travaux)' : 'Billed (job bills)',
    expenses: isFr ? 'Dépenses (carburant + autres)' : 'Expenses (gas + other)',
  };

  const jobsPerDay = useMemo(() => (data?.jobsPerDay ?? []).map((d) => ({ ...d, label: shortDate(d.date, locale) })), [data, locale]);
  const moneyPerWeek = useMemo(() => (data?.moneyPerWeek ?? []).map((w) => ({ ...w, label: shortDate(w.weekStart, locale) })), [data, locale]);
  const clients = useMemo(() => (data?.topClients ?? []).map((x) => ({ ...x, name: x.name === 'Other' ? (isFr ? 'Autres' : 'Other') : x.name })), [data, isFr]);
  const drivers = data?.driverHours ?? [];
  const driversWithHours = drivers.filter((d) => d.hours > 0); // zero-hour rows stay in the Table view

  const axis = { fontSize: 10, fill: c.axis };
  const emptyNote = (text: string) => <p className="text-xs text-[var(--text-muted)] py-10 text-center">{text}</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-semibold text-sm">{isFr ? 'Tendances' : 'Trends'}</h2>
          {data && (
            <p className="text-[11px] text-[var(--text-muted)]">
              {shortDate(data.from, locale)} – {shortDate(data.to, locale)} · {data.totals.jobs} {isFr ? 'travaux' : 'jobs'} · {data.totals.completionRate}% {isFr ? 'terminés' : 'completed'}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--text-muted)]" />}
          <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--surface)] p-0.5 text-[11px]" role="group" aria-label={isFr ? 'Période' : 'Period'}>
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setDays(p)}
                aria-pressed={days === p}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${days === p ? 'bg-[#2563EB] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text)]'}`}
              >
                {p} {isFr ? 'j' : 'd'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {error && !data && emptyNote(isFr ? 'Tendances indisponibles.' : 'Trends unavailable.')}

      {data && (
        <div className="grid lg:grid-cols-2 gap-4 sm:gap-6">
          {/* Jobs per day */}
          <ChartCard
            className="lg:col-span-2"
            icon={<BarChart3 className="h-4 w-4 text-[#2563EB]" />}
            title={isFr ? 'Travaux par jour' : 'Jobs per day'}
            subtitle={isFr ? 'Par date de service · annulés exclus' : 'By service date · cancelled excluded'}
            legend={<>
              <span className="inline-flex items-center gap-1.5"><Swatch color={c.s1} />{L.completed} <b className="tabular-nums">{data.totals.completed}</b></span>
              <span className="inline-flex items-center gap-1.5"><Swatch color={c.s2} />{L.open} <b className="tabular-nums">{data.totals.jobs - data.totals.completed}</b></span>
            </>}
            table={<DataTable head={[isFr ? 'Date' : 'Date', L.completed, L.open]} rows={jobsPerDay.filter((d) => d.completed + d.open).map((d) => [d.date, d.completed, d.open])} />}
          >
            {data.totals.jobs === 0 ? emptyNote(isFr ? 'Aucun travail sur la période.' : 'No jobs in this period.') : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={jobsPerDay} margin={{ top: 4, right: 4, left: -18, bottom: 0 }} barCategoryGap={days === 90 ? 1 : '20%'}>
                    <CartesianGrid vertical={false} stroke={c.grid} />
                    <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: c.grid }} interval="preserveStartEnd" minTickGap={18} />
                    <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
                    <Tooltip
                      cursor={{ fill: c.cursor }}
                      content={({ active, payload }: TipProps) => {
                        const p = active && payload?.[0]?.payload as (typeof jobsPerDay)[number] | undefined;
                        return p ? <TipBox title={p.date} lines={[
                          { color: c.s1, label: L.completed, value: String(p.completed) },
                          { color: c.s2, label: L.open, value: String(p.open) },
                          { label: 'Total', value: String(p.completed + p.open) },
                        ]} /> : null;
                      }}
                    />
                    <Bar dataKey="completed" stackId="j" fill={c.s1} stroke={c.surface} strokeWidth={days === 90 ? 0 : 1} />
                    <Bar dataKey="open" stackId="j" fill={c.s2} stroke={c.surface} strokeWidth={days === 90 ? 0 : 1} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>

          {/* Billing vs expenses */}
          <ChartCard
            icon={<Receipt className="h-4 w-4 text-[#2563EB]" />}
            title={isFr ? 'Facturation vs dépenses' : 'Billing vs expenses'}
            subtitle={isFr ? 'Par semaine (lundi) · factures refusées exclues' : 'Per week (Monday) · rejected bills excluded'}
            legend={<>
              <span className="inline-flex items-center gap-1.5"><Swatch color={c.s1} />{L.billed} <b className="tabular-nums">{money(data.totals.billed)}</b></span>
              <span className="inline-flex items-center gap-1.5"><Swatch color={c.s2} />{L.expenses} <b className="tabular-nums">{money(data.totals.expenses)}</b></span>
            </>}
            table={<DataTable head={[isFr ? 'Semaine du' : 'Week of', L.billed, L.expenses]} rows={moneyPerWeek.map((w) => [w.weekStart, money(w.billed), money(w.expenses)])} />}
          >
            {data.totals.billed + data.totals.expenses === 0 ? emptyNote(isFr ? 'Aucune facture sur la période.' : 'No bills in this period.') : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={moneyPerWeek} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barGap={2}>
                    <CartesianGrid vertical={false} stroke={c.grid} />
                    <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: c.grid }} minTickGap={12} />
                    <YAxis tick={axis} tickLine={false} axisLine={false} width={48} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))} />
                    <Tooltip
                      cursor={{ fill: c.cursor }}
                      content={({ active, payload }: TipProps) => {
                        const p = active && payload?.[0]?.payload as (typeof moneyPerWeek)[number] | undefined;
                        return p ? <TipBox title={`${isFr ? 'Semaine du' : 'Week of'} ${p.weekStart}`} lines={[
                          { color: c.s1, label: L.billed, value: money(p.billed) },
                          { color: c.s2, label: L.expenses, value: money(p.expenses) },
                          { label: isFr ? 'Écart' : 'Difference', value: money(p.billed - p.expenses) },
                        ]} /> : null;
                      }}
                    />
                    <Bar dataKey="billed" fill={c.s1} radius={[4, 4, 0, 0]} maxBarSize={28} />
                    <Bar dataKey="expenses" fill={c.s2} radius={[4, 4, 0, 0]} maxBarSize={28} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>

          {/* Top clients */}
          <ChartCard
            icon={<Users className="h-4 w-4 text-[#2563EB]" />}
            title={isFr ? 'Principaux clients' : 'Top clients'}
            subtitle={isFr ? 'Nombre de travaux sur la période' : 'Number of jobs in the period'}
            table={<DataTable head={['Client', isFr ? 'Travaux' : 'Jobs']} rows={clients.map((x) => [x.name, x.jobs])} />}
          >
            {clients.length === 0 ? emptyNote(isFr ? 'Aucun client sur la période.' : 'No clients in this period.') : (
              <div style={{ height: Math.max(120, clients.length * 30 + 20) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={clients} layout="vertical" margin={{ top: 0, right: 28, left: 0, bottom: 0 }} barCategoryGap={6}>
                    <XAxis type="number" hide allowDecimals={false} />
                    <YAxis type="category" dataKey="name" width={140} tick={{ ...axis, fill: c.axis }} tickLine={false} axisLine={false}
                      tickFormatter={(v: string) => (v.length > 22 ? `${v.slice(0, 21)}…` : v)} />
                    <Tooltip
                      cursor={{ fill: c.cursor }}
                      content={({ active, payload }: TipProps) => {
                        const p = active && payload?.[0]?.payload as (typeof clients)[number] | undefined;
                        return p ? <TipBox title={p.name} lines={[{ color: c.s1, label: isFr ? 'Travaux' : 'Jobs', value: String(p.jobs) }]} /> : null;
                      }}
                    />
                    <Bar dataKey="jobs" fill={c.s1} radius={[0, 4, 4, 0]} maxBarSize={20}
                      label={{ position: 'right', fontSize: 10, fill: c.axis }} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>

          {/* Driver hours */}
          <ChartCard
            className="lg:col-span-2"
            icon={<Clock className="h-4 w-4 text-[#2563EB]" />}
            title={isFr ? 'Heures de travail par chauffeur' : 'Work hours by driver'}
            subtitle={isFr ? `Travaux terminés · total ${data.totals.hours} h` : `Completed jobs · ${data.totals.hours} h total`}
            table={<DataTable head={[isFr ? 'Chauffeur' : 'Driver', isFr ? 'Heures' : 'Hours', isFr ? 'Travaux' : 'Jobs']} rows={drivers.map((d) => [d.name, d.hours, d.jobs])} />}
          >
            {driversWithHours.length === 0 ? emptyNote(isFr ? 'Aucune heure enregistrée sur la période.' : 'No recorded hours in this period.') : (
              <div style={{ height: Math.max(120, driversWithHours.length * 30 + 20) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={driversWithHours} layout="vertical" margin={{ top: 0, right: 40, left: 0, bottom: 0 }} barCategoryGap={6}>
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="name" width={160} tick={axis} tickLine={false} axisLine={false}
                      tickFormatter={(v: string) => (v.length > 24 ? `${v.slice(0, 23)}…` : v)} />
                    <Tooltip
                      cursor={{ fill: c.cursor }}
                      content={({ active, payload }: TipProps) => {
                        const p = active && payload?.[0]?.payload as (typeof driversWithHours)[number] | undefined;
                        return p ? <TipBox title={p.name} lines={[
                          { color: c.s1, label: isFr ? 'Heures' : 'Hours', value: `${p.hours} h` },
                          { label: isFr ? 'Travaux terminés' : 'Completed jobs', value: String(p.jobs) },
                        ]} /> : null;
                      }}
                    />
                    <Bar dataKey="hours" fill={c.s1} radius={[0, 4, 4, 0]} maxBarSize={20}
                      label={{ position: 'right', fontSize: 10, fill: c.axis, formatter: (v: unknown) => `${v} h` }} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </ChartCard>
        </div>
      )}
    </div>
  );
}
