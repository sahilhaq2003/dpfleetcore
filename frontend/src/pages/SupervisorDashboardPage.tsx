/**
 * Fleet & Maintenance dashboard — the home page of a company supervisor (GARAGE_SUPERVISOR).
 * Only fleet data: truck availability, trucks off the road, truck documents to renew,
 * maintenance due and work orders. Fed by GET /reports/fleet-dashboard.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import {
  AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, ClipboardList, DollarSign, FileWarning, Loader2,
  PauseCircle, RefreshCw, Truck, Wrench, XCircle,
} from 'lucide-react';
import { apiFetch } from '../services/api/client.ts';
import { useLiveRefresh } from '../hooks/useLiveRefresh.ts';
import { useAuthStore } from '../stores/authStore.ts';
import { formatMoney } from '../utils/currency.ts';
import { CARD_ACCENT, type CardAccent } from '../components/ui/WorkspacePrimitives.tsx';
import { InstallMobileAppBanner } from '../components/ui/InstallMobileApp.tsx';
import { ChartCard, DataTable, ShareDonut, STATUS, useChartTheme, type ShareSlice } from '../features/dashboard/TrendCharts.tsx';

interface FleetDashboard {
  today: string;
  fleet: { total: number; available: number; assigned: number; garage: number; outOfService: number };
  offRoad: Array<{ id: string; unitNumber: string; plate: string; status: string; make: string | null; model: string | null }>;
  expiring: { expired: number; soon: number; items: Array<{ kind: 'registration' | 'insurance'; truckId: string; unitNumber: string; plate: string; date: string; state: 'expired' | 'soon' }> };
  workOrders: {
    open: number; inProgress: number; waitingParts: number; completedThisMonth: number;
    items: Array<{ id: string; number: string; status: string; reportedIssue: string; enteredAt: string; expectedReturnAt: string | null; truck: { id: string; unitNumber: string; plate: string } }>;
  };
  maintenance: { openRecords: number; overdue: number; dueSoon: number; due: Array<{ id: string; truckId: string; unitNumber: string; service: string; date: string; overdue: boolean }> };
  costThisMonth: number;
}

function StatTile({ accent, icon, label, value, sub }: { accent: CardAccent; icon: ReactNode; label: string; value: ReactNode; sub?: string }) {
  const c = CARD_ACCENT[accent];
  return (
    <div className={`relative overflow-hidden rounded-xl border ${c.card} p-3.5 sm:p-4 flex flex-col gap-1 min-w-0 hover:shadow-md transition-shadow`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)] truncate">{label}</span>
        <span className={`h-7 w-7 shrink-0 rounded-lg flex items-center justify-center ${c.icon}`}>{icon}</span>
      </div>
      <span className="text-[22px] font-bold tabular-nums leading-tight text-[var(--text)] truncate">{value}</span>
      {sub && <span className="text-[11px] text-[var(--text-muted)] truncate">{sub}</span>}
    </div>
  );
}

type Severity = 'critical' | 'warning' | 'good';
const SEVERITY: Record<Severity, { card: string; icon: string; chip: string }> = {
  critical: { card: 'bg-[#dc3c3d]/[0.06] border-[#dc3c3d]/30 dark:bg-[#dc3c3d]/[0.10]', icon: 'text-[#dc3c3d] bg-[#dc3c3d]/10', chip: 'bg-[#dc3c3d]/10 text-[#b42324] dark:text-[#f08a8a]' },
  warning: { card: 'bg-[#fbb315]/[0.09] border-[#fbb315]/40 dark:bg-[#fbb315]/[0.08]', icon: 'text-[#b7790a] bg-[#fbb315]/15 dark:text-[#fbb315]', chip: 'bg-[#fbb315]/15 text-[#8a5a00] dark:text-[#fbb315]' },
  good: { card: 'bg-[#0aac23]/[0.04] border-[#0aac23]/20 dark:bg-[#0aac23]/[0.06]', icon: 'text-[#08841b] bg-[#0aac23]/10 dark:text-[#3ccf55]', chip: 'bg-[#0aac23]/10 text-[#08741a] dark:text-[#3ccf55]' },
};

function AttentionCard({ severity, status, icon, value, label, detail, action, onAction }: {
  severity: Severity; status: string; icon: ReactNode; value: number; label: string; detail: ReactNode; action: string; onAction: () => void;
}) {
  const s = SEVERITY[severity];
  return (
    <button type="button" onClick={onAction} className={`group text-left rounded-xl border ${s.card} p-3.5 flex flex-col gap-2 hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer`}>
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

const WO_STATUS: Record<string, { en: string; fr: string; cls: string }> = {
  OPEN: { en: 'Open', fr: 'Ouvert', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200' },
  IN_PROGRESS: { en: 'In progress', fr: 'En cours', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200' },
  WAITING_FOR_PARTS: { en: 'Waiting parts', fr: 'Attente pièces', cls: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200' },
};

export function SupervisorDashboardPage() {
  const { accessToken, locale, currency, user } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const navigate = useNavigate();
  const t = useChartTheme();
  const base = `/app/${user?.activeCompany?.slug ?? ''}`;
  const [data, setData] = useState<FleetDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  async function load(silent = false) {
    if (!accessToken) return;
    if (!silent) setRefreshing(true);
    try {
      setData(await apiFetch<FleetDashboard>('/api/v1/reports/fleet-dashboard', { token: accessToken }));
      setFailed(false);
      setUpdatedAt(new Date());
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }
  useEffect(() => { void load(); }, [accessToken]);
  useLiveRefresh(() => load(true), 30_000, Boolean(accessToken), true);

  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-3 text-xs text-[var(--text-muted)]">
        <Loader2 className="h-7 w-7 animate-spin text-[#2563EB]" />
        <span>{isFr ? 'Chargement du tableau de bord…' : 'Loading dashboard…'}</span>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="max-w-md mx-auto py-20 text-center space-y-3">
        <AlertTriangle className="h-8 w-8 mx-auto text-[#dc3c3d]" />
        <p className="text-sm">{isFr ? 'Impossible de charger le tableau de bord.' : 'The dashboard could not be loaded.'}</p>
        <button type="button" onClick={() => void load()} className="px-3 py-1.5 rounded-lg border border-[var(--border)] text-xs cursor-pointer">{isFr ? 'Réessayer' : 'Try again'}</button>
      </div>
    );
  }

  const f = data.fleet;
  const offRoad = f.garage + f.outOfService;
  const readyPct = f.total ? Math.round(((f.available + f.assigned) / f.total) * 100) : 0;
  const docs = data.expiring.expired + data.expiring.soon;
  const dueTotal = data.maintenance.overdue + data.maintenance.dueSoon;
  const activeWo = data.workOrders.open + data.workOrders.inProgress + data.workOrders.waitingParts;
  const fleetSlices: ShareSlice[] = [
    { key: 'available', label: isFr ? 'Disponibles' : 'Available', value: f.available, color: STATUS.good },
    { key: 'assigned', label: isFr ? 'En mission' : 'On a job', value: f.assigned, color: t.series[0]! },
    { key: 'garage', label: 'Garage', value: f.garage, color: STATUS.warning },
    { key: 'oos', label: isFr ? 'Hors service' : 'Out of service', value: f.outOfService, color: STATUS.critical },
  ];
  const kind = (k: 'registration' | 'insurance') => (k === 'registration' ? (isFr ? 'Immatriculation' : 'Registration') : (isFr ? 'Assurance' : 'Insurance'));
  const fmtDate = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' });

  return (
    <div className="space-y-5 sm:space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{isFr ? 'Flotte et entretien' : 'Fleet & Maintenance'}</h1>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            {isFr ? 'Bonjour' : 'Welcome'}{user?.displayName ? `, ${user.displayName}` : ''} · {new Date().toLocaleDateString(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
            {updatedAt && <> · {isFr ? 'Mis à jour à' : 'Updated'} {updatedAt.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}</>}
            {failed && <span className="text-[#c02f30]"> · {isFr ? 'Échec de l’actualisation' : 'Refresh failed'}</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void load()} title={isFr ? 'Actualiser' : 'Refresh'} aria-label={isFr ? 'Actualiser' : 'Refresh'}
            className="h-8 w-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center hover:bg-[var(--bg)] cursor-pointer">
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          </button>
          <button type="button" onClick={() => navigate(`${base}/trucks`)}
            className="h-8 px-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-medium flex items-center gap-1.5 hover:bg-[var(--bg)] cursor-pointer">
            <Truck className="h-3.5 w-3.5" /> {isFr ? 'Flotte' : 'Fleet'}
          </button>
          <button type="button" onClick={() => navigate(`${base}/maintenance`)}
            className="h-8 px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
            <Wrench className="h-3.5 w-3.5" /> {isFr ? 'Enregistrer un entretien' : 'Log maintenance'}
          </button>
        </div>
      </div>

      <InstallMobileAppBanner />

      {/* KPI tiles */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <StatTile accent="blue" icon={<Truck className="h-3.5 w-3.5" />} label={isFr ? 'Camions actifs' : 'Active trucks'} value={f.total} sub={`${readyPct}% ${isFr ? 'prêts à rouler' : 'ready to run'}`} />
        <StatTile accent="emerald" icon={<CheckCircle2 className="h-3.5 w-3.5" />} label={isFr ? 'Disponibles' : 'Available'} value={f.available} sub={isFr ? 'libres maintenant' : 'free right now'} />
        <StatTile accent="indigo" icon={<CalendarClock className="h-3.5 w-3.5" />} label={isFr ? 'En mission' : 'On a job'} value={f.assigned} sub={isFr ? 'assignés' : 'assigned'} />
        <StatTile accent="amber" icon={<Wrench className="h-3.5 w-3.5" />} label={isFr ? 'Au garage' : 'In garage'} value={f.garage} sub={isFr ? 'en réparation' : 'being repaired'} />
        <StatTile accent="rose" icon={<XCircle className="h-3.5 w-3.5" />} label={isFr ? 'Hors service' : 'Out of service'} value={f.outOfService} sub={isFr ? 'immobilisés' : 'parked'} />
        <StatTile accent="teal" icon={<DollarSign className="h-3.5 w-3.5" />} label={isFr ? 'Coût du mois' : 'Cost this month'} value={formatMoney(String(data.costThisMonth.toFixed(2)), currency)} sub={isFr ? 'entretiens + bons' : 'maintenance + work orders'} />
      </div>

      {/* Needs attention */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-semibold">{isFr ? 'À traiter' : 'Needs your attention'}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <AttentionCard
            severity={f.outOfService ? 'critical' : f.garage ? 'warning' : 'good'}
            status={offRoad ? (isFr ? 'Indisponible' : 'Unavailable') : 'OK'}
            icon={<Truck className="h-4 w-4" />}
            value={offRoad}
            label={isFr ? 'Camions immobilisés' : 'Trucks off the road'}
            detail={<>{f.outOfService} {isFr ? 'hors service' : 'out of service'} · {f.garage} {isFr ? 'au garage' : 'in garage'}</>}
            action={isFr ? 'Voir la flotte' : 'Open fleet'}
            onAction={() => navigate(`${base}/trucks`)}
          />
          <AttentionCard
            severity={data.maintenance.overdue ? 'critical' : data.maintenance.dueSoon ? 'warning' : 'good'}
            status={data.maintenance.overdue ? (isFr ? 'En retard' : 'Overdue') : data.maintenance.dueSoon ? (isFr ? '≤ 14 j' : '≤ 14 days') : 'OK'}
            icon={<CalendarClock className="h-4 w-4" />}
            value={dueTotal}
            label={isFr ? 'Entretiens à prévoir' : 'Services due'}
            detail={<>{data.maintenance.overdue} {isFr ? 'en retard' : 'overdue'} · {data.maintenance.dueSoon} {isFr ? 'dans 14 jours' : 'in 14 days'}</>}
            action={isFr ? 'Planifier' : 'Schedule'}
            onAction={() => navigate(`${base}/maintenance`)}
          />
          <AttentionCard
            severity={data.expiring.expired ? 'critical' : data.expiring.soon ? 'warning' : 'good'}
            status={data.expiring.expired ? (isFr ? 'Expiré' : 'Expired') : data.expiring.soon ? (isFr ? '≤ 30 j' : '≤ 30 days') : 'OK'}
            icon={<FileWarning className="h-4 w-4" />}
            value={docs}
            label={isFr ? 'Documents camions à renouveler' : 'Truck documents to renew'}
            detail={data.expiring.items[0]
              ? <>{kind(data.expiring.items[0].kind)} · {data.expiring.items[0].unitNumber} · {data.expiring.items[0].date}</>
              : isFr ? 'Immatriculations et assurances à jour.' : 'Registrations and insurance up to date.'}
            action={isFr ? 'Voir la flotte' : 'Open fleet'}
            onAction={() => navigate(`${base}/trucks`)}
          />
          <AttentionCard
            severity={data.workOrders.waitingParts ? 'warning' : activeWo ? 'warning' : 'good'}
            status={activeWo ? (isFr ? 'Actifs' : 'Active') : 'OK'}
            icon={<ClipboardList className="h-4 w-4" />}
            value={activeWo}
            label={isFr ? 'Bons de travail ouverts' : 'Open work orders'}
            detail={<>{data.workOrders.inProgress} {isFr ? 'en cours' : 'in progress'} · {data.workOrders.waitingParts} {isFr ? 'attente pièces' : 'waiting parts'}</>}
            action={isFr ? 'Voir l’entretien' : 'Open maintenance'}
            onAction={() => navigate(`${base}/maintenance`)}
          />
        </div>
      </section>

      {/* Availability + off-road + due */}
      <section className="grid lg:grid-cols-3 gap-4 sm:gap-5">
        <ChartCard
          accent="#0d9488"
          title={isFr ? 'Disponibilité de la flotte' : 'Fleet availability'}
          subtitle={`${readyPct}% ${isFr ? 'des camions prêts à rouler' : 'of trucks ready to run'}`}
          table={<DataTable head={[isFr ? 'Statut' : 'Status', isFr ? 'Camions' : 'Trucks']} rows={fleetSlices.map((s) => [s.label, s.value])} />}
        >
          <ShareDonut slices={fleetSlices} centerValue={String(f.total)} centerLabel={isFr ? 'camions actifs' : 'active trucks'} />
        </ChartCard>

        <ChartCard
          accent="#d97706"
          title={isFr ? 'Camions immobilisés' : 'Trucks off the road'}
          subtitle={offRoad ? `${offRoad} ${isFr ? 'camion(s) indisponible(s)' : 'truck(s) unavailable'}` : (isFr ? 'Tous les camions roulent' : 'Every truck is on the road')}
          action={<button type="button" onClick={() => navigate(`${base}/trucks`)} className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer">{isFr ? 'Flotte' : 'Fleet'}</button>}
        >
          {data.offRoad.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)]"><CheckCircle2 className="h-6 w-6 mx-auto mb-1.5 text-[#0aac23]" />{isFr ? 'Aucun camion immobilisé.' : 'No trucks off the road.'}</div>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {data.offRoad.map((tr) => (
                <li key={tr.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{tr.unitNumber} <span className="font-normal text-[var(--text-muted)]">· {tr.plate}</span></div>
                    {(tr.make || tr.model) && <div className="text-[11px] text-[var(--text-muted)] truncate">{[tr.make, tr.model].filter(Boolean).join(' ')}</div>}
                  </div>
                  <span className={`shrink-0 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${tr.status === 'OUT_OF_SERVICE' ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'}`}>
                    {tr.status === 'OUT_OF_SERVICE' ? <XCircle className="h-3 w-3" /> : <PauseCircle className="h-3 w-3" />}
                    {tr.status === 'OUT_OF_SERVICE' ? (isFr ? 'Hors service' : 'Out of service') : 'Garage'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>

        <ChartCard
          accent="#7c3aed"
          title={isFr ? 'Entretiens à venir' : 'Upcoming services'}
          subtitle={isFr ? 'En retard et dans les 14 prochains jours' : 'Overdue and next 14 days'}
          action={<button type="button" onClick={() => navigate(`${base}/maintenance`)} className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer">{isFr ? 'Entretien' : 'Maintenance'}</button>}
        >
          {data.maintenance.due.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)]"><CheckCircle2 className="h-6 w-6 mx-auto mb-1.5 text-[#0aac23]" />{isFr ? 'Aucun entretien prévu bientôt.' : 'No service due soon.'}</div>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {data.maintenance.due.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{d.unitNumber}</div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">{d.service}</div>
                  </div>
                  <span className={`shrink-0 tabular-nums text-[11px] font-semibold ${d.overdue ? 'text-[#c02f30] dark:text-[#f08a8a]' : 'text-[var(--text-muted)]'}`}>
                    {d.overdue ? `${isFr ? 'En retard' : 'Overdue'} · ` : ''}{fmtDate(d.date)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
      </section>

      {/* Work orders + documents */}
      <section className="grid lg:grid-cols-3 gap-4 sm:gap-5">
        <ChartCard
          className="lg:col-span-2"
          accent="#2563EB"
          title={isFr ? 'Bons de travail en cours' : 'Active work orders'}
          subtitle={`${activeWo} ${isFr ? 'ouverts' : 'open'} · ${data.workOrders.completedThisMonth} ${isFr ? 'terminés ce mois-ci' : 'completed this month'}`}
        >
          {data.workOrders.items.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)]"><CheckCircle2 className="h-6 w-6 mx-auto mb-1.5 text-[#0aac23]" />{isFr ? 'Aucun bon de travail ouvert.' : 'No open work orders.'}</div>
          ) : (
            <div className="overflow-x-auto -mx-1">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[11px] text-[var(--text-muted)] border-b border-[var(--border)]">
                    <th className="px-1 py-1.5 font-medium">#</th>
                    <th className="px-1 py-1.5 font-medium">{isFr ? 'Camion' : 'Truck'}</th>
                    <th className="px-1 py-1.5 font-medium">{isFr ? 'Problème signalé' : 'Reported issue'}</th>
                    <th className="px-1 py-1.5 font-medium">{isFr ? 'Entré le' : 'Entered'}</th>
                    <th className="px-1 py-1.5 font-medium text-right">{isFr ? 'Statut' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {data.workOrders.items.map((w) => {
                    const st = WO_STATUS[w.status];
                    return (
                      <tr key={w.id}>
                        <td className="px-1 py-2 font-mono text-[11px] whitespace-nowrap">{w.number}</td>
                        <td className="px-1 py-2 whitespace-nowrap font-semibold">{w.truck.unitNumber}</td>
                        <td className="px-1 py-2 max-w-[260px] truncate" title={w.reportedIssue}>{w.reportedIssue}</td>
                        <td className="px-1 py-2 whitespace-nowrap text-[var(--text-muted)]">{fmtDate(w.enteredAt)}</td>
                        <td className="px-1 py-2 text-right">
                          <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${st?.cls ?? 'bg-zinc-100 text-zinc-700'}`}>{st ? (isFr ? st.fr : st.en) : w.status}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </ChartCard>

        <ChartCard
          accent="#e11d48"
          title={isFr ? 'Documents à renouveler' : 'Documents to renew'}
          subtitle={isFr ? 'Immatriculation et assurance · 30 jours' : 'Registration & insurance · 30 days'}
        >
          {data.expiring.items.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--text-muted)]"><CheckCircle2 className="h-6 w-6 mx-auto mb-1.5 text-[#0aac23]" />{isFr ? 'Tout est à jour.' : 'Everything is up to date.'}</div>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {data.expiring.items.map((e) => (
                <li key={`${e.truckId}-${e.kind}`} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{e.unitNumber} <span className="font-normal text-[var(--text-muted)]">· {e.plate}</span></div>
                    <div className="text-[11px] text-[var(--text-muted)]">{kind(e.kind)}</div>
                  </div>
                  <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${e.state === 'expired' ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200' : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'}`}>
                    {e.state === 'expired' ? (isFr ? 'Expiré' : 'Expired') : (isFr ? 'Bientôt' : 'Soon')} · {fmtDate(e.date)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
      </section>

      <p className="text-center text-[11px] text-[var(--text-muted)] pb-2">
        {isFr ? 'Actualisation automatique toutes les 30 s' : 'Auto-refreshes every 30 s'}
      </p>
    </div>
  );
}
