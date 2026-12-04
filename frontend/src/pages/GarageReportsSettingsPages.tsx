import { useEffect, useState, type FormEvent } from 'react';
import { Wrench, Plus, CheckCircle2, Download, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../services/api/client.ts';
import { useAuthStore } from '../stores/authStore.ts';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { CARD_ACCENT } from '../components/ui/WorkspacePrimitives.tsx';

// ── 1. Garage & Maintenance Dashboard (Image 5 inspired) ───────────────────
export function GaragePage() {
  const { accessToken, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [workOrders, setWorkOrders] = useState<Array<{ id: string; number: string; reportedIssue: string; status: string; totalCost: string; enteredAt: string; releasedAt: string | null; truck: { id: string; unitNumber: string; plate: string; status: string } }>>([]);
  const [trucks, setTrucks] = useState<Array<{ id: string; unitNumber: string; plate: string; status: string }>>([]);
  const [truckId, setTruckId] = useState('');
  const [reportedIssue, setReportedIssue] = useState('');

  async function load() {
    if (!accessToken) return;
    const [wo, tr] = await Promise.all([
      apiFetch<{ items: typeof workOrders }>('/api/v1/maintenance/work-orders', { token: accessToken }),
      apiFetch<{ items: typeof trucks }>('/api/v1/trucks', { token: accessToken }),
    ]);
    setWorkOrders(wo.items);
    setTrucks(tr.items);
    if (!truckId && tr.items[0]) setTruckId(tr.items[0].id);
  }
  useEffect(() => { void load(); }, [accessToken]);

  async function createWo(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    await apiFetch('/api/v1/maintenance/work-orders', {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({ truckId, reportedIssue }),
    });
    setReportedIssue('');
    await load();
  }

  async function transition(id: string, action: 'START' | 'WAIT_PARTS' | 'RESUME' | 'COMPLETE') {
    if (!accessToken) return;
    await apiFetch(`/api/v1/maintenance/work-orders/${id}/transition`, {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({ action }),
    });
    await load();
  }

  async function releaseTruck(tId: string) {
    if (!accessToken) return;
    await apiFetch(`/api/v1/trucks/${tId}/release`, {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({ reason: 'Supervisor release after maintenance' }),
    });
    await load();
  }

  const totalCost = workOrders.reduce((s, w) => s + Number(w.totalCost ?? 0), 0);

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <div>
        <h1 className="text-xl font-semibold">{isFr ? 'Garage & Entretien' : 'Garage & Maintenance Management'}</h1>
        <p className="text-xs text-[var(--text-muted)]">
          {isFr ? 'La complétion d’un bon de travail ne libère jamais automatiquement un camion : une libération superviseur explicite est requise.' : 'Completing a work order never auto-releases a truck: explicit supervisor release is required.'}
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: isFr ? 'Total bons' : 'Total Work Orders', val: workOrders.length, accent: 'blue' as const },
          { label: isFr ? 'Ouverts' : 'Open', val: workOrders.filter((w) => w.status === 'OPEN').length, accent: 'amber' as const },
          { label: isFr ? 'En cours' : 'In Progress', val: workOrders.filter((w) => w.status === 'IN_PROGRESS').length, accent: 'sky' as const },
          { label: isFr ? 'Attente pièces' : 'Waiting Parts', val: workOrders.filter((w) => w.status === 'WAITING_FOR_PARTS').length, accent: 'orange' as const },
          { label: isFr ? 'Coût total (CAD)' : 'Total Cost (CAD)', val: `$${totalCost.toFixed(2)}`, accent: 'emerald' as const },
        ].map((k) => (
          <div key={k.label} className={`relative overflow-hidden rounded-xl border ${CARD_ACCENT[k.accent].card} p-4 hover:shadow-md transition-shadow`}>
            <span className={`absolute inset-x-0 top-0 h-[3px] ${CARD_ACCENT[k.accent].bar}`} aria-hidden />
            <div className="text-[11px] text-[var(--text-muted)]">{k.label}</div>
            <div className="text-xl font-bold tabular-nums mt-1">{k.val}</div>
          </div>
        ))}
      </div>

      <form onSubmit={createWo} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 grid sm:grid-cols-5 gap-2.5 text-xs items-end">
        <div>
          <label className="block mb-1 font-medium">{isFr ? 'Camion' : 'Truck'}</label>
          <select value={truckId} onChange={(e) => setTruckId(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--surface)]">
            {trucks.map((t) => <option key={t.id} value={t.id}>{t.unitNumber} ({t.status})</option>)}
          </select>
        </div>
        <div className="sm:col-span-3">
          <label className="block mb-1 font-medium">{isFr ? 'Problème signalé' : 'Reported issue'}</label>
          <input required value={reportedIssue} onChange={(e) => setReportedIssue(e.target.value)} placeholder="Inspection freins essieu 2" className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" />
        </div>
        <button type="submit" className="py-1.5 px-3 rounded-lg bg-[var(--primary)] text-white font-medium cursor-pointer"><Plus className="h-3.5 w-3.5 inline mr-1" />{isFr ? 'Ouvrir bon' : 'Open WO'}</button>
      </form>

      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
        <table className="w-full text-xs">
          <thead><tr className="border-b border-[var(--border)] text-left text-[var(--text-muted)]"><th className="p-3">WO #</th><th className="p-3">{isFr ? 'Camion' : 'Truck'}</th><th className="p-3">{isFr ? 'Problème' : 'Issue'}</th><th className="p-3">{isFr ? 'Statut bon' : 'WO Status'}</th><th className="p-3">{isFr ? 'Statut camion' : 'Truck Status'}</th><th className="p-3 text-right">Actions</th></tr></thead>
          <tbody className="divide-y divide-[var(--border)]">
            {workOrders.map((w) => (
              <tr key={w.id}>
                <td className="p-3 font-mono font-semibold">{w.number}</td>
                <td className="p-3 font-medium">{w.truck.unitNumber}</td>
                <td className="p-3">{w.reportedIssue}</td>
                <td className="p-3"><StatusBadge status={w.status} locale={locale} /></td>
                <td className="p-3"><StatusBadge status={w.truck.status} locale={locale} /></td>
                <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                  {w.status === 'OPEN' && <button type="button" onClick={() => void transition(w.id, 'START')} className="px-2 py-1 rounded border border-[var(--border)] cursor-pointer"><Wrench className="h-3 w-3 inline mr-1" />Start</button>}
                  {w.status === 'IN_PROGRESS' && (
                    <>
                      <button type="button" onClick={() => void transition(w.id, 'WAIT_PARTS')} className="px-2 py-1 rounded border border-[var(--border)] cursor-pointer">Parts</button>
                      <button type="button" onClick={() => void transition(w.id, 'COMPLETE')} className="px-2 py-1 rounded bg-[var(--primary)] text-white cursor-pointer">Complete</button>
                    </>
                  )}
                  {w.status === 'WAITING_FOR_PARTS' && <button type="button" onClick={() => void transition(w.id, 'RESUME')} className="px-2 py-1 rounded border border-[var(--border)] cursor-pointer">Resume</button>}
                  {w.status === 'COMPLETED' && w.truck.status === 'IN_GARAGE' && (
                    <button type="button" onClick={() => void releaseTruck(w.truck.id)} className="px-2.5 py-1 rounded bg-[var(--success)] text-white font-medium cursor-pointer">
                      <CheckCircle2 className="h-3 w-3 inline mr-1" />{isFr ? 'Libérer camion' : 'Release Truck'}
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

// ── 2. Reports & Exports Page ──────────────────────────────────────────────
export function ReportsPage() {
  const { accessToken, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [overview, setOverview] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    void apiFetch<Record<string, unknown>>('/api/v1/reports/overview', { token: accessToken }).then(setOverview);
  }, [accessToken]);

  async function download(format: 'XLSX' | 'CSV') {
    if (!accessToken) return;
    const res = await fetch(`${(import.meta.env.VITE_API_URL as string | undefined) || ''}/api/v1/exports`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ kind: 'TICKETS', format, includeUnverified: false }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `veloce-report.${format.toLowerCase()}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{isFr ? 'Rapports & Exportations' : 'Reports & Exports'}</h1>
        <div className="flex gap-2 text-xs">
          <button type="button" onClick={() => void download('CSV')} className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] flex items-center gap-1 cursor-pointer"><Download className="h-3.5 w-3.5" /> CSV</button>
          <button type="button" onClick={() => void download('XLSX')} className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-white flex items-center gap-1 cursor-pointer"><Download className="h-3.5 w-3.5" /> Excel (.xlsx)</button>
        </div>
      </div>
      <pre className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs overflow-auto">
        {overview ? JSON.stringify(overview, null, 2) : (isFr ? 'Chargement…' : 'Loading…')}
      </pre>
    </div>
  );
}

// ── 3. Settings & Audit Logs Page ──────────────────────────────────────────
export function SettingsPage() {
  const { accessToken, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [settings, setSettings] = useState<Array<{ key: string; value: unknown; provisional: boolean }>>([]);
  const [logs, setLogs] = useState<Array<{ id: string; action: string; entityType: string; entityId: string | null; at: string; reason: string | null }>>([]);

  async function load() {
    if (!accessToken) return;
    const [s, l] = await Promise.all([
      apiFetch<{ items: typeof settings }>('/api/v1/settings', { token: accessToken }),
      apiFetch<{ items: typeof logs }>('/api/v1/audit-logs', { token: accessToken }).catch(() => ({ items: [] })),
    ]);
    setSettings(s.items);
    setLogs(l.items);
  }
  useEffect(() => { void load(); }, [accessToken]);

  async function confirmSetting(s: { key: string; value: unknown }) {
    if (!accessToken) return;
    await apiFetch(`/api/v1/settings/${encodeURIComponent(s.key)}`, {
      method: 'PUT',
      token: accessToken,
      body: JSON.stringify({ value: s.value, provisional: false }),
    });
    await load();
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <h1 className="text-xl font-semibold">{isFr ? 'Paramètres & Journal d’audit' : 'Settings & Audit Trail'}</h1>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <h2 className="text-sm font-semibold">{isFr ? 'Paramètres système (valeurs provisoires D-01…D-20)' : 'System Settings (provisional defaults D-01…D-20)'}</h2>
        <div className="divide-y divide-[var(--border)] text-xs">
          {settings.map((s) => (
            <div key={s.key} className="py-2 flex items-center justify-between gap-3">
              <div>
                <span className="font-mono font-medium">{s.key}</span>
                <span className="ml-2 text-[var(--text-muted)] font-mono">{JSON.stringify(s.value)}</span>
              </div>
              <div className="flex items-center gap-2">
                {s.provisional ? (
                  <button type="button" onClick={() => void confirmSetting(s)} className="px-2.5 py-1 rounded border border-[var(--warning)]/50 text-[var(--warning)] cursor-pointer">
                    {isFr ? 'Provisoire — Confirmer' : 'Provisional — Confirm'}
                  </button>
                ) : (
                  <span className="text-[var(--success)] flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5" />{isFr ? 'Confirmé' : 'Confirmed'}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
        <h2 className="text-sm font-semibold">{isFr ? 'Journal d’audit (lecture seule)' : 'Audit Log (append-only)'}</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="border-b border-[var(--border)] text-left text-[var(--text-muted)]"><th className="py-2 pr-3">Date (UTC)</th><th className="py-2 pr-3">Action</th><th className="py-2 pr-3">Entity</th><th className="py-2">Reason</th></tr></thead>
            <tbody className="divide-y divide-[var(--border)]">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2 pr-3 font-mono text-[11px]">{l.at.slice(0, 19).replace('T', ' ')}</td>
                  <td className="py-2 pr-3 font-semibold">{l.action}</td>
                  <td className="py-2 pr-3 font-mono">{l.entityType} {l.entityId?.slice(0, 8) ?? ''}</td>
                  <td className="py-2 text-[var(--text-muted)]">{l.reason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
