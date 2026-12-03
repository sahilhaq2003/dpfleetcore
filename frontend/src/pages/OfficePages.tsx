import { appPrompt } from '../components/ui/AppDialog';
import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, RotateCw, ZoomIn, ZoomOut, Download, Upload, Plus, Lock, Unlock } from 'lucide-react';
import { apiFetch } from '../services/api/client.ts';
import { useAuthStore } from '../stores/authStore.ts';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { secondsToHours } from '../shared/time/engine.ts';
import { optimizeUpload } from '../utils/optimizeUpload.ts';

// ── 1. Job Tickets Split-Screen Verification Workspace (Image 3 inspired) ──
interface TicketItem {
  id: string;
  stableId: string;
  ticketNumber: string | null;
  ticketDate: string | null;
  startLocal: string | null;
  endLocal: string | null;
  ticketHours: string | null;
  tonnes: string | null;
  totalTrips: number | null;
  plate: string | null;
  status: string;
  documentIds: string[];
  assignment: {
    id: string;
    netWorkSec: number;
    job: { jobNumber: string; clientNameSnapshot: string | null };
    driver: { fullName: string } | null;
    truck: { unitNumber: string; plate: string } | null;
  };
}

export function TicketsPage() {
  const { accessToken, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [selected, setSelected] = useState<TicketItem | null>(null);
  const [zoom, setZoom] = useState(100);
  const [rotate, setRotate] = useState(0);
  const [editTicketNo, setEditTicketNo] = useState('');
  const [editHours, setEditHours] = useState('');
  const [editTonnes, setEditTonnes] = useState('');
  const [editTrips, setEditTrips] = useState('');
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);

  async function load() {
    if (!accessToken) return;
    const res = await apiFetch<{ items: TicketItem[] }>('/api/v1/tickets', { token: accessToken });
    setTickets(res.items);
    if (!selected && res.items[0]) pick(res.items[0]);
  }

  function pick(t: TicketItem) {
    setSelected(t);
    setEditTicketNo(t.ticketNumber ?? '');
    setEditHours(t.ticketHours ?? '');
    setEditTonnes(t.tonnes ?? '');
    setEditTrips(t.totalTrips != null ? String(t.totalTrips) : '');
    setZoom(100);
    setRotate(0);
  }

  useEffect(() => { void load(); }, [accessToken]);

  async function saveCorrection(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !selected) return;
    await apiFetch(`/api/v1/tickets/${selected.id}`, {
      method: 'PATCH',
      token: accessToken,
      body: JSON.stringify({
        ticketNumber: editTicketNo || null,
        ticketHours: editHours ? Number(editHours) : null,
        tonnes: editTonnes ? Number(editTonnes) : null,
        totalTrips: editTrips ? Number(editTrips) : null,
        reason: 'Office verification edit',
      }),
    });
    await load();
  }

  async function runAction(action: 'verify' | 'return' | 'unreadable') {
    if (!accessToken || !selected) return;
    await apiFetch(`/api/v1/tickets/${selected.id}/${action}`, { method: 'POST', token: accessToken, body: JSON.stringify({}) });
    await load();
  }

  async function exportFile(format: 'CSV' | 'XLSX') {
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
    a.download = `veloce-tickets.${format.toLowerCase()}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleUploadDoc(file: File | undefined) {
    if (!file || !accessToken) return;
    const fd = new FormData();
    fd.append('file', await optimizeUpload(file));
    fd.append('documentType', 'JOB_TICKET');
    const res = await fetch(`${(import.meta.env.VITE_API_URL as string | undefined) || ''}/api/v1/documents`, {
      method: 'POST',
      credentials: 'include',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: fd,
    });
    if (res.ok) {
      setUploadMsg(isFr ? `Document téléversé : ${file.name}` : `Uploaded: ${file.name}`);
    }
  }

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">{isFr ? 'Vérification des billets de travail' : 'Job Ticket Verification Workspace'}</h1>
          <p className="text-xs text-[var(--text-muted)]">
            {isFr ? 'Source à gauche, champs vérifiables à droite — seuls les billets vérifiés entrent dans les totaux.' : 'Source document on left, editable fields on right — verified tickets only enter official totals.'}
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <label className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] flex items-center gap-1.5 cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            {isFr ? 'Téléverser billet' : 'Upload Ticket'}
            <input type="file" accept="image/*,.pdf" className="hidden" onChange={(e) => void handleUploadDoc(e.target.files?.[0])} />
          </label>
          <button type="button" onClick={() => void exportFile('CSV')} className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] flex items-center gap-1 cursor-pointer">
            <Download className="h-3.5 w-3.5" /> CSV
          </button>
          <button type="button" onClick={() => void exportFile('XLSX')} className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-white flex items-center gap-1 cursor-pointer">
            <Download className="h-3.5 w-3.5" /> Excel (.xlsx)
          </button>
        </div>
      </div>
      {uploadMsg && <div className="text-xs text-[var(--success)] font-medium">{uploadMsg}</div>}

      <div className="grid lg:grid-cols-12 gap-5">
        {/* Queue */}
        <div className="lg:col-span-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-1.5 max-h-[540px] overflow-y-auto">
          <div className="text-xs font-semibold px-1 pb-1">{isFr ? `File (${tickets.length})` : `Queue (${tickets.length})`}</div>
          {tickets.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => pick(t)}
              className={`w-full text-left p-2.5 rounded-lg border text-xs cursor-pointer ${
                selected?.id === t.id ? 'border-[var(--primary)] bg-[var(--primary)]/8' : 'border-[var(--border)]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold">{t.stableId}</span>
                <StatusBadge status={t.status} locale={locale} />
              </div>
              <div className="text-[11px] text-[var(--text-muted)] mt-1">
                {t.assignment.job.jobNumber} · {t.assignment.job.clientNameSnapshot ?? '—'}
              </div>
            </button>
          ))}
          {tickets.length === 0 && (
            <p className="text-xs text-[var(--text-muted)] p-3 text-center">
              {isFr ? 'Aucun billet à vérifier.' : 'No tickets in queue.'}
            </p>
          )}
        </div>

        {/* Split Screen: Left Viewer + Right Form */}
        <div className="lg:col-span-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] flex flex-col overflow-hidden">
          <div className="px-3 py-2 border-b border-[var(--border)] flex items-center justify-between text-xs bg-[var(--bg)]/50">
            <span className="font-medium">{isFr ? 'Document source' : 'Source Document'}</span>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => setZoom((z) => Math.max(50, z - 20))} className="p-1 rounded hover:bg-[var(--bg)] cursor-pointer"><ZoomOut className="h-3.5 w-3.5" /></button>
              <span className="tabular-nums w-10 text-center">{zoom}%</span>
              <button type="button" onClick={() => setZoom((z) => Math.min(200, z + 20))} className="p-1 rounded hover:bg-[var(--bg)] cursor-pointer"><ZoomIn className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => setRotate((r) => (r + 90) % 360)} className="p-1 rounded hover:bg-[var(--bg)] cursor-pointer"><RotateCw className="h-3.5 w-3.5" /></button>
            </div>
          </div>
          <div className="flex-1 min-h-[380px] flex items-center justify-center p-4 bg-slate-900/5 overflow-auto">
            {selected?.documentIds?.[0] ? (
              <img
                src={`${(import.meta.env.VITE_API_URL as string | undefined) || ''}/api/v1/documents/${selected.documentIds[0]}/file`}
                alt="Ticket"
                style={{ transform: `scale(${zoom / 100}) rotate(${rotate}deg)` }}
                className="max-w-full rounded shadow transition-transform"
              />
            ) : (
              <p className="text-xs text-[var(--text-muted)] text-center">
                {isFr ? 'Aucune image liée à ce billet.' : 'No image attached to this ticket.'}
              </p>
            )}
          </div>
        </div>

        <form onSubmit={saveCorrection} className="lg:col-span-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">{selected ? `${selected.stableId} · ${selected.assignment.job.jobNumber}` : (isFr ? 'Sélectionnez un billet' : 'Select a ticket')}</h2>
            {selected && <StatusBadge status={selected.status} locale={locale} />}
          </div>
          {selected && (
            <>
              <div className="p-2.5 rounded-lg bg-[var(--bg)] text-[11px] flex justify-between">
                <span>{isFr ? 'Heures app (moteur temps) :' : 'App recorded hours:'}</span>
                <span className="font-mono font-semibold">{secondsToHours(selected.assignment.netWorkSec)} h</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="block mb-1 font-medium">{isFr ? 'No billet' : 'Ticket #'}</label><input value={editTicketNo} onChange={(e) => setEditTicketNo(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" /></div>
                <div><label className="block mb-1 font-medium">{isFr ? 'Heures billet' : 'Ticket hours'}</label><input type="number" step="0.01" value={editHours} onChange={(e) => setEditHours(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" /></div>
                <div><label className="block mb-1 font-medium">{isFr ? 'Tonnes' : 'Tonnes'}</label><input type="number" step="0.001" value={editTonnes} onChange={(e) => setEditTonnes(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" /></div>
                <div><label className="block mb-1 font-medium">{isFr ? 'Voyages' : 'Trips'}</label><input type="number" value={editTrips} onChange={(e) => setEditTrips(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" /></div>
              </div>
              <div className="flex flex-wrap gap-2 pt-3 border-t border-[var(--border)]">
                <button type="submit" className="px-3 py-1.5 rounded-lg border border-[var(--border)] font-medium cursor-pointer">{isFr ? 'Enregistrer corrections' : 'Save Corrections'}</button>
                <button type="button" onClick={() => void runAction('verify')} className="px-3 py-1.5 rounded-lg bg-[var(--success)] text-white font-medium flex items-center gap-1 cursor-pointer"><CheckCircle2 className="h-3.5 w-3.5" />{isFr ? 'Vérifier' : 'Verify'}</button>
                <button type="button" onClick={() => void runAction('return')} className="px-3 py-1.5 rounded-lg border border-orange-500/40 text-orange-600 cursor-pointer">{isFr ? 'Retourner' : 'Return'}</button>
                <button type="button" onClick={() => void runAction('unreadable')} className="px-3 py-1.5 rounded-lg border border-[var(--danger)]/40 text-[var(--danger)] cursor-pointer">{isFr ? 'Illisible' : 'Unreadable'}</button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}

// ── 2. Fuel & Expenses Page ────────────────────────────────────────────────
export function ExpensesPage() {
  const { accessToken, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [fuel, setFuel] = useState<Array<{ id: string; supplier: string | null; litres: string | null; total: string | null; currency: string | null; status: string; truck: { unitNumber: string } }>>([]);
  const [trucks, setTrucks] = useState<Array<{ id: string; unitNumber: string }>>([]);
  const [truckId, setTruckId] = useState('');
  const [supplier, setSupplier] = useState('');
  const [litres, setLitres] = useState('');
  const [total, setTotal] = useState('');
  const [currency, setCurrency] = useState<'CAD' | 'USD'>('CAD');

  async function load() {
    if (!accessToken) return;
    const [f, t] = await Promise.all([
      apiFetch<{ items: typeof fuel }>('/api/v1/fuel', { token: accessToken }),
      apiFetch<{ items: typeof trucks }>('/api/v1/trucks', { token: accessToken }),
    ]);
    setFuel(f.items);
    setTrucks(t.items);
    if (!truckId && t.items[0]) setTruckId(t.items[0].id);
  }
  useEffect(() => { void load(); }, [accessToken]);

  async function addFuel(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    await apiFetch('/api/v1/fuel', {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({
        truckId,
        supplier: supplier || null,
        litres: litres ? Number(litres) : null,
        total: total ? Number(total) : null,
        currency,
        transactionDate: new Date().toISOString().slice(0, 10),
      }),
    });
    setSupplier(''); setLitres(''); setTotal('');
    await load();
  }

  async function verifyFuel(id: string) {
    if (!accessToken) return;
    await apiFetch(`/api/v1/fuel/${id}/verify`, { method: 'POST', token: accessToken });
    await load();
  }

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      <div>
        <h1 className="text-xl font-semibold">{isFr ? 'Carburant & Dépenses' : 'Fuel & Expenses'}</h1>
        <p className="text-xs text-[var(--text-muted)]">
          {isFr ? 'Devise d’origine préservée (CAD/USD — jamais de conversion implicite).' : 'Original currency preserved (CAD/USD — never assumed CAD).'}
        </p>
      </div>
      <form onSubmit={addFuel} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 grid sm:grid-cols-6 gap-2.5 text-xs items-end">
        <div><label className="block mb-1 font-medium">{isFr ? 'Camion' : 'Truck'}</label><select value={truckId} onChange={(e) => setTruckId(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--surface)]">{trucks.map((t) => <option key={t.id} value={t.id}>{t.unitNumber}</option>)}</select></div>
        <div><label className="block mb-1 font-medium">{isFr ? 'Fournisseur' : 'Supplier'}</label><input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="Petro-Pass" className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" /></div>
        <div><label className="block mb-1 font-medium">Litres</label><input type="number" step="0.01" value={litres} onChange={(e) => setLitres(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" /></div>
        <div><label className="block mb-1 font-medium">Total</label><input type="number" step="0.01" value={total} onChange={(e) => setTotal(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" /></div>
        <div><label className="block mb-1 font-medium">{isFr ? 'Devise' : 'Currency'}</label><select value={currency} onChange={(e) => setCurrency(e.target.value as 'CAD' | 'USD')} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--surface)]"><option value="CAD">CAD</option><option value="USD">USD</option></select></div>
        <button type="submit" className="py-1.5 px-3 rounded-lg bg-[var(--primary)] text-white font-medium cursor-pointer"><Plus className="h-3.5 w-3.5 inline mr-1" />{isFr ? 'Ajouter' : 'Add'}</button>
      </form>
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
        <table className="w-full text-xs">
          <thead><tr className="border-b border-[var(--border)] text-left text-[var(--text-muted)]"><th className="p-3">Truck</th><th className="p-3">Supplier</th><th className="p-3">Litres</th><th className="p-3">Total</th><th className="p-3">Status</th><th className="p-3 text-right">Action</th></tr></thead>
          <tbody className="divide-y divide-[var(--border)]">
            {fuel.map((f) => (
              <tr key={f.id}>
                <td className="p-3 font-semibold">{f.truck.unitNumber}</td>
                <td className="p-3">{f.supplier ?? '—'}</td>
                <td className="p-3 tabular-nums">{f.litres ?? '—'} L</td>
                <td className="p-3 tabular-nums font-medium">{f.total ?? '—'} {f.currency ?? '—'}</td>
                <td className="p-3"><StatusBadge status={f.status} locale={locale} /></td>
                <td className="p-3 text-right">
                  {f.status !== 'VERIFIED' && <button type="button" onClick={() => void verifyFuel(f.id)} className="px-2.5 py-1 rounded bg-[var(--success)] text-white cursor-pointer">{isFr ? 'Vérifier' : 'Verify'}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── 3. Weekly Timesheets Page ──────────────────────────────────────────────
export function TimesheetsPage() {
  const { accessToken, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [items, setItems] = useState<Array<{ id: string; weekStart: string; status: string; totalNetWorkSec: number; totalPaidSec: number; driver: { id: string; fullName: string }; days: Array<{ id: string; date: string; firstStart: string | null; lastFinish: string | null; netWorkSec: number; breakSec: number }> }>>([]);
  const [drivers, setDrivers] = useState<Array<{ id: string; fullName: string }>>([]);
  const [driverId, setDriverId] = useState('');

  async function load() {
    if (!accessToken) return;
    const [ts, dr] = await Promise.all([
      apiFetch<{ items: typeof items }>('/api/v1/timesheets', { token: accessToken }),
      apiFetch<{ items: typeof drivers }>('/api/v1/drivers', { token: accessToken }),
    ]);
    setItems(ts.items);
    setDrivers(dr.items);
    if (!driverId && dr.items[0]) setDriverId(dr.items[0].id);
  }
  useEffect(() => { void load(); }, [accessToken]);

  async function generate() {
    if (!accessToken || !driverId) return;
    await apiFetch('/api/v1/timesheets:generate', { method: 'POST', token: accessToken, body: JSON.stringify({ driverId }) });
    await load();
  }

  async function step(id: string, action: 'submit' | 'approve' | 'return' | 'reopen') {
    if (!accessToken) return;
    let reason = '';
    if (action === 'return' || action === 'reopen') {
      reason = (await appPrompt({
        title: action === 'return' ? (isFr ? 'Retourner la feuille de temps' : 'Return timesheet') : (isFr ? 'Rouvrir la feuille de temps' : 'Reopen timesheet'),
        tone: 'warning',
        confirmLabel: isFr ? 'Confirmer' : 'Confirm',
        cancelLabel: isFr ? 'Annuler' : 'Cancel',
        input: { label: isFr ? 'Raison' : 'Reason', required: true, multiline: true },
      })) ?? '';
      if (!reason.trim()) return;
    }
    await apiFetch(`/api/v1/timesheets/${id}/${action}`, { method: 'POST', token: accessToken, body: JSON.stringify({ reason }) });
    await load();
  }

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">{isFr ? 'Feuilles de temps hebdomadaires' : 'Weekly Timesheets'}</h1>
        <div className="flex items-center gap-2 text-xs">
          <select value={driverId} onChange={(e) => setDriverId(e.target.value)} className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]">
            {drivers.map((d) => <option key={d.id} value={d.id}>{d.fullName}</option>)}
          </select>
          <button type="button" onClick={() => void generate()} className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-white font-medium cursor-pointer">
            {isFr ? 'Générer cette semaine' : 'Generate This Week'}
          </button>
        </div>
      </div>

      <div className="space-y-4">
        {items.map((ts) => (
          <div key={ts.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm">{ts.driver.fullName}</span>
                <span className="text-[var(--text-muted)] font-mono">{ts.weekStart.slice(0, 10)}</span>
                <StatusBadge status={ts.status} locale={locale} />
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-semibold">{secondsToHours(ts.totalPaidSec)} h</span>
                {ts.status === 'DRAFT' && <button type="button" onClick={() => void step(ts.id, 'submit')} className="px-2.5 py-1 rounded bg-[var(--primary)] text-white cursor-pointer">{isFr ? 'Soumettre' : 'Submit'}</button>}
                {ts.status === 'SUBMITTED' && (
                  <>
                    <button type="button" onClick={() => void step(ts.id, 'approve')} className="px-2.5 py-1 rounded bg-[var(--success)] text-white cursor-pointer"><Lock className="h-3 w-3 inline mr-1" />{isFr ? 'Approuver' : 'Approve'}</button>
                    <button type="button" onClick={() => void step(ts.id, 'return')} className="px-2.5 py-1 rounded border border-orange-500/40 text-orange-600 cursor-pointer">{isFr ? 'Retourner' : 'Return'}</button>
                  </>
                )}
                {ts.status === 'APPROVED' && <button type="button" onClick={() => void step(ts.id, 'reopen')} className="px-2.5 py-1 rounded border border-[var(--border)] cursor-pointer"><Unlock className="h-3 w-3 inline mr-1" />{isFr ? 'Rouvrir' : 'Reopen'}</button>}
              </div>
            </div>
            <div className="grid grid-cols-7 gap-2">
              {ts.days.map((d) => (
                <div key={d.id} className="rounded-lg border border-[var(--border)] p-2 bg-[var(--bg)]/40">
                  <div className="font-mono text-[10px] text-[var(--text-muted)]">{d.date.slice(5, 10)}</div>
                  <div className="font-semibold tabular-nums mt-0.5">{secondsToHours(d.netWorkSec)} h</div>
                  <div className="text-[10px] text-[var(--text-muted)]">{d.firstStart ?? '—'}–{d.lastFinish ?? '—'}</div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
