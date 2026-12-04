/**
 * Partner work — a separate record of jobs done through business partners (companies with fleet
 * partners switched on, e.g. FMJ). Partners' vehicles and drivers are NOT registered or tracked:
 * a record only names the partner plus the job and billing details. Each record is a job bill,
 * so it also appears in the Job Bills billing spreadsheet and its Excel download.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { FileSpreadsheet, Handshake, Loader2, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { apiFetch, ApiClientError } from '../services/api/client.ts';
import { appConfirm } from '../components/ui/AppDialog';
import { useAuthStore } from '../stores/authStore.ts';
import { formatMoney } from '../utils/currency.ts';
import { useFleetPartners } from '../features/fleet/useFleetPartners.ts';
import { OWNERSHIP_BADGE_CLASS } from '../features/fleet/fleetHelpers.ts';
import { partnerKey } from '../shared/fleet/partners.ts';
import {
  CARD_ACCENT, CollapsibleFormPanel, DataLoadingCard, PageHeader, fieldInput, fieldLabel, fieldSelect, primaryBtn, secondaryBtn,
  type CardAccent,
} from '../components/ui/WorkspacePrimitives.tsx';

interface PartnerBill {
  id: string;
  partnerName: string | null;
  billDate: string;
  billNumber: string | null;
  customerName: string | null;
  workPlace: string | null;
  workTime: string | null;
  jobNumberRef: string | null;
  productComment: string | null;
  jobBillMode: string | null;
  billType: string;
  quantityValue: string | null;
  quantityUnit: string | null;
  rate: string | null;
  amount: string | null;
  supplierInvoiceNumber: string | null;
  supplierInvoiceDate: string | null;
  customerInvoiceNumber: string | null;
  customerInvoiceDate: string | null;
  notes: string | null;
  status: string;
}

const MODES = [
  { value: 'by_hour', en: 'By hour', fr: 'À l’heure', unit: 'hours' },
  { value: 'by_ton', en: 'By ton', fr: 'À la tonne', unit: 'tons' },
  { value: 'voyage', en: 'Per trip', fr: 'Au voyage', unit: 'voyages' },
];

const today = () => new Date().toISOString().slice(0, 10);
const emptyForm = (partner = '') => ({
  partnerName: partner, billDate: today(), customerName: '', workPlace: '', workTime: '', jobNumberRef: '', billNumber: '',
  jobBillMode: 'by_hour', quantityValue: '', rate: '', productComment: '',
  supplierInvoiceNumber: '', supplierInvoiceDate: '', customerInvoiceNumber: '', customerInvoiceDate: '', notes: '',
});

const ACCENTS: CardAccent[] = ['violet', 'rose', 'amber', 'sky', 'teal', 'indigo'];

/** Line total as in the workbook: quantity × rate, else the recorded amount. */
function totalOf(b: Pick<PartnerBill, 'quantityValue' | 'rate' | 'amount'>): number {
  const q = Number(b.quantityValue ?? NaN);
  const r = Number(b.rate ?? NaN);
  if (Number.isFinite(q) && Number.isFinite(r)) return Math.round(q * r * 100) / 100;
  return Number(b.amount ?? 0) || 0;
}

export function PartnerWorkPage() {
  const { accessToken, locale, currency, user } = useAuthStore();
  const fr = locale === 'fr-CA';
  const navigate = useNavigate();
  const partners = useFleetPartners(accessToken);
  const base = `/app/${user?.activeCompany?.slug ?? ''}`;

  const [items, setItems] = useState<PartnerBill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [partnerFilter, setPartnerFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');

  async function load() {
    if (!accessToken) return;
    try {
      const r = await apiFetch<{ items: PartnerBill[] }>('/api/v1/bills?category=job', { token: accessToken });
      setItems(r.items.filter((b) => b.partnerName));
    } catch {
      setError(fr ? 'Impossible de charger les travaux des partenaires.' : 'Could not load partner work.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); }, [accessToken]);

  const filtered = useMemo(() => items.filter((b) => {
    if (partnerFilter && partnerKey(b.partnerName) !== partnerKey(partnerFilter)) return false;
    const d = b.billDate.slice(0, 10);
    if (from && d < from) return false;
    if (to && d > to) return false;
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return [b.partnerName, b.customerName, b.workPlace, b.jobNumberRef, b.billNumber, b.productComment, b.notes, b.supplierInvoiceNumber, b.customerInvoiceNumber, d]
      .some((v) => (v ?? '').toLowerCase().includes(s));
  }).sort((a, b) => b.billDate.localeCompare(a.billDate)), [items, partnerFilter, from, to, q]);

  const summary = useMemo(() => partners.partners.map((p, i) => {
    const mine = filtered.filter((b) => partnerKey(b.partnerName) === partnerKey(p.name));
    return {
      partner: p,
      accent: ACCENTS[i % ACCENTS.length]!,
      count: mine.length,
      quantity: mine.reduce((s, b) => s + (Number(b.quantityValue ?? 0) || 0), 0),
      total: mine.reduce((s, b) => s + totalOf(b), 0),
    };
  }), [partners.partners, filtered]);
  const grandTotal = filtered.reduce((s, b) => s + totalOf(b), 0);

  function openNew() {
    setEditId(null);
    setForm(emptyForm(partnerFilter || partners.partners[0]?.name || ''));
    setError('');
    setFormOpen(true);
  }

  function openEdit(b: PartnerBill) {
    setEditId(b.id);
    setForm({
      partnerName: b.partnerName ?? '',
      billDate: b.billDate.slice(0, 10),
      customerName: b.customerName ?? '',
      workPlace: b.workPlace ?? '',
      workTime: b.workTime ?? '',
      jobNumberRef: b.jobNumberRef ?? '',
      billNumber: b.billNumber ?? '',
      jobBillMode: b.jobBillMode || 'by_hour',
      quantityValue: b.quantityValue ?? '',
      rate: b.rate ?? '',
      productComment: b.productComment ?? '',
      supplierInvoiceNumber: b.supplierInvoiceNumber ?? '',
      supplierInvoiceDate: b.supplierInvoiceDate?.slice(0, 10) ?? '',
      customerInvoiceNumber: b.customerInvoiceNumber ?? '',
      customerInvoiceDate: b.customerInvoiceDate?.slice(0, 10) ?? '',
      notes: b.notes ?? '',
    });
    setError('');
    setFormOpen(true);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || saving) return;
    const num = (v: string) => v.trim().replace(/[\s$]/g, '').replace(',', '.') || null;
    const quantity = num(form.quantityValue);
    const rate = num(form.rate);
    if (quantity && !/^\d{1,9}(?:\.\d{1,3})?$/.test(quantity)) { setError(fr ? 'Quantité invalide (ex. 8.5).' : 'Enter a valid quantity (e.g. 8.5).'); return; }
    if (rate && !/^\d{1,10}(?:\.\d{1,2})?$/.test(rate)) { setError(fr ? 'Taux invalide (ex. 95.00).' : 'Enter a valid rate (e.g. 95.00).'); return; }
    const t = (v: string) => v.trim() || null;
    const mode = MODES.find((m) => m.value === form.jobBillMode) ?? MODES[0]!;
    const payload = {
      receiptCategory: 'job',
      billType: mode.value,
      jobBillMode: mode.value,
      quantityUnit: mode.unit,
      partnerName: form.partnerName,
      supplierName: form.partnerName,
      vendor: form.partnerName,
      billDate: form.billDate,
      customerName: t(form.customerName),
      workPlace: t(form.workPlace),
      workTime: t(form.workTime),
      jobNumberRef: t(form.jobNumberRef),
      billNumber: t(form.billNumber),
      productComment: t(form.productComment),
      quantityValue: quantity,
      rate,
      supplierInvoiceNumber: t(form.supplierInvoiceNumber),
      supplierInvoiceDate: form.supplierInvoiceDate || null,
      customerInvoiceNumber: t(form.customerInvoiceNumber),
      customerInvoiceDate: form.customerInvoiceDate || null,
      notes: t(form.notes),
    };
    setSaving(true);
    setError('');
    try {
      if (editId) {
        const { receiptCategory: _c, ...patch } = payload;
        await apiFetch(`/api/v1/bills/${editId}`, { method: 'PATCH', token: accessToken, body: JSON.stringify(patch) });
      } else {
        await apiFetch('/api/v1/bills', { method: 'POST', token: accessToken, body: JSON.stringify(payload) });
      }
      setFormOpen(false);
      setEditId(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : (fr ? 'Échec de l’enregistrement.' : 'Could not save.'));
    } finally {
      setSaving(false);
    }
  }

  async function remove(b: PartnerBill) {
    if (!accessToken) return;
    const ok = await appConfirm({
      title: fr ? 'Supprimer cet enregistrement ?' : 'Delete this record?',
      message: `${b.partnerName} · ${b.billDate.slice(0, 10)}${b.customerName ? ` · ${b.customerName}` : ''}`,
      tone: 'danger',
      confirmLabel: fr ? 'Supprimer' : 'Delete',
      cancelLabel: fr ? 'Annuler' : 'Cancel',
    });
    if (!ok) return;
    try {
      await apiFetch(`/api/v1/bills/${b.id}`, { method: 'DELETE', token: accessToken });
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : (fr ? 'Échec de la suppression.' : 'Could not delete.'));
    }
  }

  if (!partners.enabled) {
    return (
      <div className="max-w-md mx-auto py-20 text-center space-y-2 text-sm text-[var(--text-muted)]">
        <Handshake className="h-8 w-8 mx-auto opacity-40" />
        <p>{fr ? 'Les partenaires ne sont pas activés pour cette entreprise.' : 'Business partners are not switched on for this company.'}</p>
      </div>
    );
  }

  const partnerTone = (name: string | null) => partners.partners.find((p) => partnerKey(p.name) === partnerKey(name))?.color ?? 'partner';
  const set = (k: keyof ReturnType<typeof emptyForm>) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <PageHeader
        title={fr ? 'Travaux des partenaires' : 'Partner work'}
        subtitle={fr
          ? 'Registre séparé des travaux faits par nos partenaires. Leurs camions et chauffeurs ne sont pas suivis ici. Chaque enregistrement apparaît aussi dans la feuille de facturation.'
          : 'A separate record of work done through our partners. Their trucks and drivers are not tracked here. Every record also appears in the billing spreadsheet.'}
        actionLabel={fr ? 'Nouveau travail partenaire' : 'Record partner work'}
        formOpen={formOpen}
        onToggleForm={() => (formOpen ? setFormOpen(false) : openNew())}
        extraActions={
          <button type="button" onClick={() => navigate(`${base}/bills/job`)} className={secondaryBtn}>
            <FileSpreadsheet className="h-3.5 w-3.5" /> {fr ? 'Feuille de facturation' : 'Billing spreadsheet'}
          </button>
        }
      />

      {/* Per-partner totals for the filtered period */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {summary.map((s) => {
          const c = CARD_ACCENT[s.accent];
          const active = partnerKey(partnerFilter) === partnerKey(s.partner.name);
          return (
            <button
              key={s.partner.name}
              type="button"
              onClick={() => setPartnerFilter(active ? '' : s.partner.name)}
              className={`relative overflow-hidden text-left rounded-xl border ${c.card} p-3.5 hover:shadow-md transition cursor-pointer ${active ? 'ring-2 ring-[#2563EB]' : ''}`}
            >
              <span className={`absolute inset-x-0 top-0 h-[3px] ${c.bar}`} aria-hidden />
              <div className="flex items-center justify-between gap-2">
                <span className={`rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${OWNERSHIP_BADGE_CLASS[s.partner.color]}`}>{s.partner.name}</span>
                <span className="text-[11px] text-[var(--text-muted)]">{s.count} {fr ? 'enr.' : 'records'}</span>
              </div>
              <div className="mt-2 text-[20px] font-bold tabular-nums text-[var(--text)]">{formatMoney(s.total.toFixed(2), currency)}</div>
              <div className="text-[11px] text-[var(--text-muted)]">{s.quantity.toLocaleString(locale, { maximumFractionDigits: 2 })} {fr ? 'h / voyages' : 'hours / trips'}</div>
            </button>
          );
        })}
        <div className={`relative overflow-hidden rounded-xl border ${CARD_ACCENT.blue.card} p-3.5`}>
          <span className={`absolute inset-x-0 top-0 h-[3px] ${CARD_ACCENT.blue.bar}`} aria-hidden />
          <div className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">{fr ? 'Total affiché' : 'Total shown'}</div>
          <div className="mt-2 text-[20px] font-bold tabular-nums text-[var(--text)]">{formatMoney(grandTotal.toFixed(2), currency)}</div>
          <div className="text-[11px] text-[var(--text-muted)]">{filtered.length} {fr ? 'enregistrement(s)' : 'record(s)'}</div>
        </div>
      </div>

      <CollapsibleFormPanel
        open={formOpen}
        focusKey={editId}
        title={editId ? (fr ? 'Modifier le travail partenaire' : 'Edit partner work') : (fr ? 'Enregistrer un travail partenaire' : 'Record partner work')}
        subtitle={fr ? 'Aucun camion ni chauffeur à choisir : seul le partenaire est enregistré.' : 'No truck or driver to pick: only the partner is recorded.'}
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={save} className="grid gap-3.5 sm:grid-cols-4">
          <div>
            <label className={fieldLabel}>{fr ? 'Partenaire *' : 'Partner *'}</label>
            <select required className={fieldSelect} value={form.partnerName} onChange={set('partnerName')}>
              <option value="" disabled>—</option>
              {partners.partners.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
            </select>
          </div>
          <div><label className={fieldLabel}>{fr ? 'Date *' : 'Date *'}</label><input required type="date" className={fieldInput} value={form.billDate} onChange={set('billDate')} /></div>
          <div><label className={fieldLabel}>Client</label><input className={fieldInput} value={form.customerName} onChange={set('customerName')} /></div>
          <div><label className={fieldLabel}>{fr ? 'No de travail' : 'Job num.'}</label><input className={fieldInput} value={form.jobNumberRef} onChange={set('jobNumberRef')} /></div>
          <div className="sm:col-span-2"><label className={fieldLabel}>{fr ? 'Lieu' : 'Place'}</label><input className={fieldInput} value={form.workPlace} onChange={set('workPlace')} /></div>
          <div><label className={fieldLabel}>{fr ? 'Heures (de - à)' : 'Time'}</label><input className={fieldInput} placeholder="7:00 - 15:00" value={form.workTime} onChange={set('workTime')} /></div>
          <div><label className={fieldLabel}>{fr ? 'No de facture' : 'Bill no.'}</label><input className={fieldInput} value={form.billNumber} onChange={set('billNumber')} /></div>
          <div>
            <label className={fieldLabel}>Mode</label>
            <select className={fieldSelect} value={form.jobBillMode} onChange={set('jobBillMode')}>
              {MODES.map((m) => <option key={m.value} value={m.value}>{fr ? m.fr : m.en}</option>)}
            </select>
          </div>
          <div><label className={fieldLabel}>{fr ? 'Heures / voyages' : 'Hours / trips'}</label><input inputMode="decimal" className={fieldInput} value={form.quantityValue} onChange={set('quantityValue')} /></div>
          <div><label className={fieldLabel}>{fr ? `Taux (${currency})` : `Rate (${currency})`}</label><input inputMode="decimal" className={fieldInput} value={form.rate} onChange={set('rate')} /></div>
          <div><label className={fieldLabel}>{fr ? 'Produit / commentaire' : 'Product / comment'}</label><input className={fieldInput} value={form.productComment} onChange={set('productComment')} /></div>
          <div><label className={fieldLabel}>{fr ? 'No facture partenaire' : 'Partner invoice no.'}</label><input className={fieldInput} value={form.supplierInvoiceNumber} onChange={set('supplierInvoiceNumber')} /></div>
          <div><label className={fieldLabel}>{fr ? 'Date facture partenaire' : 'Partner invoice date'}</label><input type="date" className={fieldInput} value={form.supplierInvoiceDate} onChange={set('supplierInvoiceDate')} /></div>
          <div><label className={fieldLabel}>{fr ? 'No facture client' : 'Customer invoice no.'}</label><input className={fieldInput} value={form.customerInvoiceNumber} onChange={set('customerInvoiceNumber')} /></div>
          <div><label className={fieldLabel}>{fr ? 'Date facture client' : 'Customer invoice date'}</label><input type="date" className={fieldInput} value={form.customerInvoiceDate} onChange={set('customerInvoiceDate')} /></div>
          <div className="sm:col-span-4"><label className={fieldLabel}>Note</label><textarea rows={2} className={fieldInput} value={form.notes} onChange={set('notes')} /></div>
          {(form.quantityValue && form.rate) ? (
            <div className="sm:col-span-4 text-xs text-[var(--text-muted)]">
              {fr ? 'Total' : 'Total'}: <b className="text-[var(--text)] tabular-nums">{formatMoney(totalOf({ quantityValue: form.quantityValue.replace(',', '.'), rate: form.rate.replace(',', '.'), amount: null }).toFixed(2), currency)}</b>
            </div>
          ) : null}
          {error && <p className="sm:col-span-4 text-xs text-red-600" role="alert">{error}</p>}
          <div className="sm:col-span-4 flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
            <button type="button" onClick={() => setFormOpen(false)} className={secondaryBtn}>{fr ? 'Annuler' : 'Cancel'}</button>
            <button type="submit" disabled={saving} className={primaryBtn}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              {editId ? (fr ? 'Enregistrer les modifications' : 'Save changes') : (fr ? 'Enregistrer' : 'Save record')}
            </button>
          </div>
        </form>
      </CollapsibleFormPanel>

      {/* Filters */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 grid gap-2 sm:grid-cols-4 text-xs shadow-2xs">
        <div className="relative sm:col-span-2">
          <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={fr ? 'Rechercher client, lieu, no de travail, facture…' : 'Search client, place, job no., invoice…'} className={`${fieldInput} pl-8`} />
          {q && <button type="button" onClick={() => setQ('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] cursor-pointer" aria-label="Clear"><X className="h-3.5 w-3.5" /></button>}
        </div>
        <select className={fieldSelect} value={partnerFilter} onChange={(e) => setPartnerFilter(e.target.value)} aria-label={fr ? 'Partenaire' : 'Partner'}>
          <option value="">{fr ? 'Tous les partenaires' : 'All partners'}</option>
          {partners.partners.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
        </select>
        <div className="grid grid-cols-2 gap-2">
          <input type="date" className={fieldInput} value={from} onChange={(e) => setFrom(e.target.value)} aria-label={fr ? 'Du' : 'From'} />
          <input type="date" className={fieldInput} value={to} onChange={(e) => setTo(e.target.value)} aria-label={fr ? 'Au' : 'To'} />
        </div>
      </div>

      {error && !formOpen && <p className="text-xs text-red-600">{error}</p>}

      {loading ? (
        <DataLoadingCard label={fr ? 'Chargement…' : 'Loading partner work…'} />
      ) : (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--bg)]/50 text-left text-[var(--text-muted)]">
                  <th className="p-3 font-semibold">Date</th>
                  <th className="p-3 font-semibold">{fr ? 'Partenaire' : 'Partner'}</th>
                  <th className="p-3 font-semibold">Client</th>
                  <th className="p-3 font-semibold">{fr ? 'Lieu' : 'Place'}</th>
                  <th className="p-3 font-semibold">{fr ? 'No travail / facture' : 'Job / bill no.'}</th>
                  <th className="p-3 font-semibold text-right">{fr ? 'Qté' : 'Qty'}</th>
                  <th className="p-3 font-semibold text-right">{fr ? 'Taux' : 'Rate'}</th>
                  <th className="p-3 font-semibold text-right">Total</th>
                  <th className="p-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {filtered.map((b) => (
                  <tr key={b.id} className="hover:bg-[var(--bg)]/40">
                    <td className="p-3 font-mono whitespace-nowrap">{b.billDate.slice(0, 10)}</td>
                    <td className="p-3"><span className={`rounded-md border px-1.5 py-0.5 text-[11px] font-bold ${OWNERSHIP_BADGE_CLASS[partnerTone(b.partnerName)]}`}>{b.partnerName}</span></td>
                    <td className="p-3">{b.customerName ?? '—'}</td>
                    <td className="p-3 max-w-[260px] truncate" title={b.workPlace ?? ''}>{b.workPlace ?? '—'}</td>
                    <td className="p-3 font-mono text-[11px]">{[b.jobNumberRef, b.billNumber].filter(Boolean).join(' · ') || '—'}</td>
                    <td className="p-3 text-right tabular-nums">{b.quantityValue ? Number(b.quantityValue).toLocaleString(locale, { maximumFractionDigits: 3 }) : '—'}</td>
                    <td className="p-3 text-right tabular-nums">{b.rate ? formatMoney(b.rate, currency) : '—'}</td>
                    <td className="p-3 text-right tabular-nums font-semibold">{formatMoney(totalOf(b).toFixed(2), currency)}</td>
                    <td className="p-3 text-right whitespace-nowrap">
                      <button type="button" onClick={() => openEdit(b)} title={fr ? 'Modifier' : 'Edit'} className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg)] hover:text-[var(--text)] cursor-pointer"><Pencil className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => void remove(b)} title={fr ? 'Supprimer' : 'Delete'} className="rounded p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"><Trash2 className="h-3.5 w-3.5" /></button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={9} className="p-10 text-center text-[var(--text-muted)]">
                      <Handshake className="h-7 w-7 mx-auto mb-2 opacity-40" />
                      {items.length === 0
                        ? (fr ? 'Aucun travail partenaire enregistré pour le moment.' : 'No partner work recorded yet.')
                        : (fr ? 'Aucun enregistrement pour ces filtres.' : 'No records match these filters.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
