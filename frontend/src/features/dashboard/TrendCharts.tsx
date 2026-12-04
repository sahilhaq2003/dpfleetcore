/**
 * Admin dashboard chart pieces (Recharts), fed by /reports/dashboard-trends and /reports/dashboard-attention.
 * - JobsLineChart: completed vs open jobs per day (lines)
 * - MoneyLineChart: job billing vs expenses per week (area + line, one money axis)
 * - ShareDonut: part-to-whole (client share, fleet status) with a value/% legend beside it
 * - DriverHoursBars: ranked horizontal bars
 * Colours: validated categorical slots, stepped for light/dark; status colours only for states, always labelled.
 * Every chart has its numbers in text (legend/tooltip) and a Table view.
 */
import { useMemo, useState, type ReactNode } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
  type TooltipContentProps,
} from 'recharts';
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent';
import { BarChart3, Table2 } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore.ts';

type TipProps = TooltipContentProps<ValueType, NameType>;

export interface DashboardTotals { jobs: number; completed: number; completionRate: number; billed: number; expenses: number; hours: number }
export interface DashboardTrends {
  days: 7 | 30 | 90;
  from: string;
  to: string;
  jobsPerDay: Array<{ date: string; completed: number; open: number }>;
  moneyPerWeek: Array<{ weekStart: string; billed: number; expenses: number }>;
  topClients: Array<{ name: string; jobs: number }>;
  driverHours: Array<{ driverId: string; name: string; hours: number; jobs: number }>;
  totals: DashboardTotals;
  previous: { from: string; to: string; totals: DashboardTotals };
}

const THEME = {
  light: {
    series: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#6a4ce2'],
    other: '#94A3B8', grid: '#E2E8F0', axis: '#475569', surface: '#FFFFFF', cursor: '#CBD5E1',
  },
  dark: {
    series: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#9887ef'],
    other: '#64748B', grid: '#1E293B', axis: '#94A3B8', surface: '#0F172A', cursor: '#334155',
  },
};
export const STATUS = { good: '#0aac23', warning: '#fbb315', serious: '#f18a59', critical: '#dc3c3d' };

export function useChartTheme() {
  const dark = useAuthStore((s) => s.dark);
  return dark ? THEME.dark : THEME.light;
}

export function shortDate(key: string, locale: string): string {
  return new Date(`${key}T12:00:00Z`).toLocaleDateString(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

export function Swatch({ color, line }: { color: string; line?: boolean }) {
  return line
    ? <span className="inline-block h-[3px] w-3.5 rounded-full shrink-0" style={{ background: color }} aria-hidden />
    : <span className="inline-block h-2.5 w-2.5 rounded-[3px] shrink-0" style={{ background: color }} aria-hidden />;
}

export function ChartCard({ title, subtitle, action, table, children, className = '', accent }: {
  title: string; subtitle?: string; action?: ReactNode; table?: ReactNode; children: ReactNode; className?: string;
  /** Optional accent colour (hex): soft wash at the top of the card, tinted border and a title marker. */
  accent?: string;
}) {
  const [showTable, setShowTable] = useState(false);
  const isFr = useAuthStore((s) => s.locale) === 'fr-CA';
  const accentStyle = accent
    ? {
        background: `linear-gradient(180deg, color-mix(in srgb, ${accent} 7%, var(--surface)) 0%, var(--surface) 160px)`,
        borderColor: `color-mix(in srgb, ${accent} 22%, var(--border))`,
      }
    : undefined;
  return (
    <section
      className={`min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 flex flex-col gap-3 hover:shadow-md transition-shadow ${className}`}
      style={accentStyle}
    >
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[13px] font-semibold text-[var(--text)] flex items-center gap-2">
            {accent && <span className="inline-block h-3.5 w-1 rounded-full shrink-0" style={{ background: accent }} aria-hidden />}
            {title}
          </h3>
          {subtitle && <p className="text-[11px] text-[var(--text-muted)] mt-0.5">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {action}
          {table && (
            <button
              type="button"
              onClick={() => setShowTable((v) => !v)}
              aria-pressed={showTable}
              title={showTable ? (isFr ? 'Afficher le graphique' : 'Show chart') : isFr ? 'Afficher le tableau' : 'Show table'}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[var(--border)] text-[11px] text-[var(--text-muted)] hover:bg-[var(--bg)] cursor-pointer"
            >
              {showTable ? <BarChart3 className="h-3.5 w-3.5" /> : <Table2 className="h-3.5 w-3.5" />}
              {showTable ? (isFr ? 'Graphique' : 'Chart') : isFr ? 'Tableau' : 'Table'}
            </button>
          )}
        </div>
      </header>
      {showTable && table ? <div className="max-h-72 overflow-auto rounded-lg border border-[var(--border)]">{table}</div> : children}
    </section>
  );
}

export function DataTable({ head, rows }: { head: string[]; rows: Array<Array<string | number>> }) {
  return (
    <table className="w-full text-xs">
      <thead className="sticky top-0 bg-[var(--bg)]">
        <tr>{head.map((h, i) => <th key={h} className={`px-2.5 py-1.5 font-medium text-[var(--text-muted)] ${i ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-[var(--border)]">
        {rows.map((r, i) => (
          <tr key={i}>{r.map((c, j) => <td key={j} className={`px-2.5 py-1.5 ${j ? 'text-right tabular-nums' : ''}`}>{c}</td>)}</tr>
        ))}
        {rows.length === 0 && <tr><td colSpan={head.length} className="px-2.5 py-4 text-center text-[var(--text-muted)]">—</td></tr>}
      </tbody>
    </table>
  );
}

function TipBox({ title, lines }: { title: string; lines: Array<{ color?: string; line?: boolean; label: string; value: string }> }) {
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 shadow-lg text-[11px] text-[var(--text)] min-w-40">
      <div className="font-semibold mb-1">{title}</div>
      {lines.map((l) => (
        <div key={l.label} className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)]">{l.color && <Swatch color={l.color} line={l.line} />}{l.label}</span>
          <span className="font-semibold tabular-nums">{l.value}</span>
        </div>
      ))}
    </div>
  );
}

export function EmptyChart({ text, height = 'h-56' }: { text: string; height?: string }) {
  return <div className={`${height} flex items-center justify-center text-xs text-[var(--text-muted)] rounded-lg bg-[var(--bg)]/50`}>{text}</div>;
}

/* ── Jobs per day: two lines ─────────────────────────────────────────── */
export function JobsLineChart({ data, labels }: { data: DashboardTrends['jobsPerDay']; labels: { completed: string; open: string } }) {
  const t = useChartTheme();
  const locale = useAuthStore((s) => s.locale);
  const rows = useMemo(() => data.map((d) => ({ ...d, label: shortDate(d.date, locale) })), [data, locale]);
  const dots = data.length <= 31;
  return (
    <div className="h-60">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={t.grid} />
          <XAxis dataKey="label" tick={{ fontSize: 10, fill: t.axis }} tickLine={false} axisLine={{ stroke: t.grid }} interval="preserveStartEnd" minTickGap={24} />
          <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: t.axis }} tickLine={false} axisLine={false} />
          <Tooltip
            cursor={{ stroke: t.cursor, strokeWidth: 1 }}
            content={({ active, payload }: TipProps) => {
              const p = active ? (payload?.[0]?.payload as (typeof rows)[number] | undefined) : undefined;
              return p ? <TipBox title={p.date} lines={[
                { color: t.series[0], line: true, label: labels.completed, value: String(p.completed) },
                { color: t.series[1], line: true, label: labels.open, value: String(p.open) },
              ]} /> : null;
            }}
          />
          <Line type="linear" dataKey="completed" stroke={t.series[0]} strokeWidth={2} dot={dots ? { r: 2.5, strokeWidth: 0, fill: t.series[0] } : false} activeDot={{ r: 5, stroke: t.surface, strokeWidth: 2 }} />
          <Line type="linear" dataKey="open" stroke={t.series[1]} strokeWidth={2} strokeDasharray="5 3" dot={dots ? { r: 2.5, strokeWidth: 0, fill: t.series[1] } : false} activeDot={{ r: 5, stroke: t.surface, strokeWidth: 2 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ── Billing vs expenses per week: area (billed) + line (expenses) ───── */
export function MoneyLineChart({ data, labels, money }: {
  data: DashboardTrends['moneyPerWeek']; labels: { billed: string; expenses: string; net: string; weekOf: string }; money: (n: number) => string;
}) {
  const t = useChartTheme();
  const locale = useAuthStore((s) => s.locale);
  const rows = useMemo(() => data.map((w) => ({ ...w, label: shortDate(w.weekStart, locale) })), [data, locale]);
  return (
    <div className="h-60">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="billedFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={t.series[0]} stopOpacity={0.28} />
              <stop offset="100%" stopColor={t.series[0]} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={t.grid} />
          <XAxis dataKey="label" tick={{ fontSize: 10, fill: t.axis }} tickLine={false} axisLine={{ stroke: t.grid }} minTickGap={16} />
          <YAxis tick={{ fontSize: 10, fill: t.axis }} tickLine={false} axisLine={false} width={44}
            tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))} />
          <Tooltip
            cursor={{ stroke: t.cursor, strokeWidth: 1 }}
            content={({ active, payload }: TipProps) => {
              const p = active ? (payload?.[0]?.payload as (typeof rows)[number] | undefined) : undefined;
              return p ? <TipBox title={`${labels.weekOf} ${p.weekStart}`} lines={[
                { color: t.series[0], label: labels.billed, value: money(p.billed) },
                { color: t.series[1], line: true, label: labels.expenses, value: money(p.expenses) },
                { label: labels.net, value: money(p.billed - p.expenses) },
              ]} /> : null;
            }}
          />
          <Area type="linear" dataKey="billed" stroke={t.series[0]} strokeWidth={2} fill="url(#billedFill)" dot={{ r: 3, strokeWidth: 0, fill: t.series[0] }} activeDot={{ r: 5, stroke: t.surface, strokeWidth: 2 }} />
          <Area type="linear" dataKey="expenses" stroke={t.series[1]} strokeWidth={2} fill="none" dot={{ r: 3, strokeWidth: 0, fill: t.series[1] }} activeDot={{ r: 5, stroke: t.surface, strokeWidth: 2 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ── Donut with a value / % legend beside it ─────────────────────────── */
export interface ShareSlice { key: string; label: string; value: number; color: string; hint?: string }
export function ShareDonut({ slices, centerValue, centerLabel, format = String }: {
  slices: ShareSlice[]; centerValue: string; centerLabel: string; format?: (n: number) => string;
}) {
  const t = useChartTheme();
  const total = slices.reduce((a, s) => a + s.value, 0);
  const shown = slices.filter((s) => s.value > 0);
  return (
    <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4">
      <div className="relative h-40 w-40 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={shown} dataKey="value" nameKey="label" innerRadius="64%" outerRadius="100%" paddingAngle={shown.length > 1 ? 1.5 : 0}
              stroke={t.surface} strokeWidth={2} startAngle={90} endAngle={-270} isAnimationActive={false}>
              {shown.map((s) => <Cell key={s.key} fill={s.color} />)}
            </Pie>
            <Tooltip
              content={({ active, payload }: TipProps) => {
                const p = active ? (payload?.[0]?.payload as ShareSlice | undefined) : undefined;
                return p ? <TipBox title={p.label} lines={[{ color: p.color, label: `${total ? Math.round((p.value / total) * 100) : 0}%`, value: format(p.value) }]} /> : null;
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-xl font-bold tabular-nums text-[var(--text)] leading-none">{centerValue}</span>
          <span className="text-[10px] text-[var(--text-muted)] mt-1 max-w-24 leading-tight">{centerLabel}</span>
        </div>
      </div>
      <ul className="w-full min-w-0 space-y-1.5 text-[12px]">
        {slices.map((s) => (
          <li key={s.key} className="flex items-center gap-2 min-w-0">
            <Swatch color={s.color} />
            <span className="truncate text-[var(--text)]" title={s.label}>{s.label}</span>
            {s.hint && <span className="text-[10px] text-[var(--text-muted)] shrink-0">{s.hint}</span>}
            <span className="ml-auto tabular-nums font-semibold text-[var(--text)]">{format(s.value)}</span>
            <span className="w-9 text-right tabular-nums text-[11px] text-[var(--text-muted)]">{total ? Math.round((s.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ── Generic ranked horizontal bars (vehicles, clients, vendors…) ─────── */
export function RankedBars({ data, format = String, color, valueLabel, max = 10 }: {
  data: Array<{ name: string; value: number; hint?: string }>;
  format?: (n: number) => string;
  color?: string;
  valueLabel: string;
  /** Rows shown (largest first); the rest are summed into "Other". */
  max?: number;
}) {
  const t = useChartTheme();
  const fill = color ?? t.series[0]!;
  const rows = useMemo(() => {
    const sorted = data.filter((d) => d.value > 0).sort((a, b) => b.value - a.value);
    if (sorted.length <= max) return sorted;
    const rest = sorted.slice(max - 1);
    return [...sorted.slice(0, max - 1), { name: `Other (${rest.length})`, value: rest.reduce((s, r) => s + r.value, 0) }];
  }, [data, max]);
  return (
    <div style={{ height: Math.max(120, rows.length * 30 + 16) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 64, left: 0, bottom: 0 }} barCategoryGap={8}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11, fill: t.axis }} tickLine={false} axisLine={false}
            tickFormatter={(v: string) => (v.length > 22 ? `${v.slice(0, 21)}…` : v)} />
          <Tooltip
            cursor={{ fill: t.grid, opacity: 0.5 }}
            content={({ active, payload }: TipProps) => {
              const p = active ? (payload?.[0]?.payload as (typeof rows)[number] | undefined) : undefined;
              return p ? <TipBox title={p.name} lines={[
                { color: fill, label: valueLabel, value: format(p.value) },
                ...('hint' in p && p.hint ? [{ label: '', value: p.hint }] : []),
              ]} /> : null;
            }}
          />
          <Bar dataKey="value" fill={fill} radius={[0, 4, 4, 0]} maxBarSize={18}
            label={{ position: 'right', fontSize: 11, fill: t.axis, formatter: (v: unknown) => format(Number(v)) }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ── Stacked columns per period (e.g. spending by category per week) ── */
export function StackedColumns({ data, series, format = String, periodLabel }: {
  data: Array<{ period: string; label: string } & Record<string, number | string>>;
  series: Array<{ key: string; label: string; color: string }>;
  format?: (n: number) => string;
  periodLabel: string;
}) {
  const t = useChartTheme();
  return (
    <div className="h-60">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barCategoryGap="22%">
          <CartesianGrid vertical={false} stroke={t.grid} />
          <XAxis dataKey="label" tick={{ fontSize: 10, fill: t.axis }} tickLine={false} axisLine={{ stroke: t.grid }} minTickGap={12} />
          <YAxis tick={{ fontSize: 10, fill: t.axis }} tickLine={false} axisLine={false} width={44}
            tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))} />
          <Tooltip
            cursor={{ fill: t.grid, opacity: 0.5 }}
            content={({ active, payload }: TipProps) => {
              const p = active ? (payload?.[0]?.payload as (typeof data)[number] | undefined) : undefined;
              if (!p) return null;
              const total = series.reduce((s, x) => s + Number(p[x.key] ?? 0), 0);
              return <TipBox title={`${periodLabel} ${p.period}`} lines={[
                ...series.map((x) => ({ color: x.color, label: x.label, value: format(Number(p[x.key] ?? 0)) })),
                { label: 'Total', value: format(total) },
              ]} />;
            }}
          />
          {series.map((x, i) => (
            <Bar key={x.key} dataKey={x.key} stackId="s" fill={x.color} maxBarSize={36}
              radius={i === series.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ── Ranked horizontal bars (driver hours) ───────────────────────────── */
export function DriverHoursBars({ data, labels }: { data: DashboardTrends['driverHours']; labels: { hours: string; jobs: string } }) {
  const t = useChartTheme();
  const rows = data.filter((d) => d.hours > 0);
  return (
    <div style={{ height: Math.max(140, rows.length * 32 + 16) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 44, left: 0, bottom: 0 }} barCategoryGap={8}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="name" width={160} tick={{ fontSize: 11, fill: t.axis }} tickLine={false} axisLine={false}
            tickFormatter={(v: string) => (v.length > 24 ? `${v.slice(0, 23)}…` : v)} />
          <Tooltip
            cursor={{ fill: t.grid, opacity: 0.5 }}
            content={({ active, payload }: TipProps) => {
              const p = active ? (payload?.[0]?.payload as (typeof rows)[number] | undefined) : undefined;
              return p ? <TipBox title={p.name} lines={[
                { color: t.series[0], label: labels.hours, value: `${p.hours} h` },
                { label: labels.jobs, value: String(p.jobs) },
              ]} /> : null;
            }}
          />
          <Bar dataKey="hours" fill={t.series[0]} radius={[0, 4, 4, 0]} maxBarSize={18}
            label={{ position: 'right', fontSize: 11, fill: t.axis, formatter: (v: unknown) => `${v} h` }} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
