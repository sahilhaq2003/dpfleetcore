/**
 * Sub-contractors (companies with business partners switched on, e.g. FMJ):
 * - Contracts: create a contract for a sub-contractor (paste the dispatch message → fields fill in),
 *   follow its status (draft → sent → signed → completed, or cancelled) and print a professional agreement.
 * - Sub-contractors: directory with contact, business/tax numbers, insurance and default rate.
 * Separate from billing: nothing here creates or changes job bills.
 */
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  AlertTriangle, Building2, CheckCircle2, FileSignature, FileText, Handshake, Loader2, Mail, MessageSquare, Pencil, Phone,
  Plus, Printer, Search, Send, Trash2, Users, Wand2, X, XCircle,
} from 'lucide-react';
import { apiFetch, ApiClientError } from '../services/api/client.ts';
import { appConfirm } from '../components/ui/AppDialog';
import { useAuthStore } from '../stores/authStore.ts';
import { formatMoney } from '../utils/currency.ts';
import { useFleetPartners } from '../features/fleet/useFleetPartners.ts';
import { parseDispatchMessage } from '../shared/dispatch-message/parse.ts';
import {
  CARD_ACCENT, CollapsibleFormPanel, DataLoadingCard, PageHeader, fieldInput, fieldLabel, fieldSelect, primaryBtn, secondaryBtn,
  type CardAccent,
} from '../components/ui/WorkspacePrimitives.tsx';
import { MODE_LABEL, contractTotal, defaultTerms, openContractDocument } from '../features/subcontractors/contractDocument.ts';

interface Subcontractor {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  businessNumber: string | null;
  gstNumber: string | null;
  qstNumber: string | null;
  insuranceExpiry: string | null;
  defaultRate: string | null;
  defaultMode: string | null;
  notes: string | null;
  active: boolean;
  contracts?: { total: number; open: number };
}
type Status = 'draft' | 'sent' | 'signed' | 'completed' | 'cancelled';
interface Contract {
  id: string;
  number: string;
  subcontractorId: string;
  status: Status;
  workDate: string;
  workTime: string | null;
  clientName: string | null;
  workPlace: string | null;
  jobNumberRef: string | null;
  productComment: string | null;
  mode: string;
  quantity: string | null;
  rate: string | null;
  terms: string | null;
  dispatchMessage: string | null;
  notes: string | null;
  createdAt: string;
  sentAt: string | null;
  signedAt: string | null;
}

const STATUS_META: Record<Status, { en: string; fr: string; cls: string }> = {
  draft: { en: 'Draft', fr: 'Brouillon', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200' },
  sent: { en: 'Sent', fr: 'Envoyé', cls: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200' },
  signed: { en: 'Signed', fr: 'Signé', cls: 'bg-violet-100 text-violet-800 dark:bg-violet-900/40 dark:text-violet-200' },
  completed: { en: 'Completed', fr: 'Terminé', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200' },
  cancelled: { en: 'Cancelled', fr: 'Annulé', cls: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-200' },
};

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const emptyContract = (fr: boolean) => ({
  subcontractorId: '', workDate: localToday(), workTime: '', clientName: '', workPlace: '', jobNumberRef: '', productComment: '',
  mode: 'by_hour', quantity: '', rate: '', terms: defaultTerms(fr), dispatchMessage: '', notes: '',
});
const emptySub = () => ({
  name: '', contactName: '', phone: '', email: '', address: '', businessNumber: '', gstNumber: '', qstNumber: '',
  insuranceExpiry: '', defaultRate: '', defaultMode: 'by_hour', notes: '',
});
type ContractForm = ReturnType<typeof emptyContract>;
type SubForm = ReturnType<typeof emptySub>;

function StatusPill({ status, fr }: { status: Status; fr: boolean }) {
  const m = STATUS_META[status] ?? STATUS_META.draft;
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${m.cls}`}>{fr ? m.fr : m.en}</span>;
}

function Stat({ accent, icon, label, value, sub }: { accent: CardAccent; icon: ReactNode; label: string; value: ReactNode; sub?: string }) {
  const c = CARD_ACCENT[accent];
  return (
    <div className={`rounded-2xl border ${c.card} px-4 py-3.5 shadow-2xs min-w-0`}>
      <div className="flex items-center justify-between gap-2">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] truncate">{label}</div>
        <span className={`h-7 w-7 shrink-0 rounded-lg flex items-center justify-center ${c.icon}`}>{icon}</span>
      </div>
      <div className="text-xl font-extrabold mt-1 tabular-nums text-[var(--text)] truncate">{value}</div>
      {sub && <div className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">{sub}</div>}
    </div>
  );
}

export function SubcontractorsPage() {
  const { accessToken, locale, currency, user } = useAuthStore();
  const fr = locale === 'fr-CA';
  const partners = useFleetPartners(accessToken);
  const [tab, setTab] = useState<'contracts' | 'subcontractors'>('contracts');
  const [subs, setSubs] = useState<Subcontractor[]>([]);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [clients, setClients] = useState<Array<{ id: string; name: string; aliases?: unknown }>>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Contract form
  const [contractOpen, setContractOpen] = useState(false);
  const [contractId, setContractId] = useState<string | null>(null);
  const [cForm, setCForm] = useState<ContractForm>(() => emptyContract(fr));
  const [saving, setSaving] = useState(false);
  const [fillNote, setFillNote] = useState('');
  const cFormRef = useRef(cForm);
  cFormRef.current = cForm;
  const autoFilled = useRef<Partial<Record<keyof ContractForm, string>>>({});
  const autoTimer = useRef<number | null>(null);
  const pasted = useRef(false);

  // Sub-contractor form
  const [subOpen, setSubOpen] = useState(false);
  const [subId, setSubId] = useState<string | null>(null);
  const [sForm, setSForm] = useState<SubForm>(emptySub);

  // Filters
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | Status>('');
  const [subFilter, setSubFilter] = useState('');

  async function load() {
    if (!accessToken) return;
    try {
      const [s, c] = await Promise.all([
        apiFetch<{ items: Subcontractor[] }>('/api/v1/subcontractors', { token: accessToken }),
        apiFetch<{ items: Contract[] }>('/api/v1/subcontractor-contracts', { token: accessToken }),
      ]);
      setSubs(s.items);
      setContracts(c.items);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : (fr ? 'Chargement impossible.' : 'Could not load.') });
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); }, [accessToken]);
  useEffect(() => {
    if (!accessToken) return;
    apiFetch<{ items: typeof clients }>('/api/v1/clients', { token: accessToken }).then((r) => setClients(r.items)).catch(() => setClients([]));
  }, [accessToken]);
  useEffect(() => () => { if (autoTimer.current) window.clearTimeout(autoTimer.current); }, []);

  const subById = useMemo(() => new Map(subs.map((s) => [s.id, s])), [subs]);
  const money = (n: number) => formatMoney(n.toFixed(2), currency);
  const company = { name: user?.activeCompany?.tradingName || user?.activeCompany?.legalName || 'DP FleetCore', legalName: user?.activeCompany?.legalName };
  const today = localToday();
  const soon = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

  // ── Dispatch message → contract fields (only empty or still-auto fields are written) ──
  function fillFromMessage(raw: string, mode: 'auto' | 'manual') {
    const form = cFormRef.current;
    if (!raw.trim()) return;
    const r = parseDispatchMessage(raw, {
      today: localToday(),
      timezone: user?.timeZone || 'America/Toronto',
      clients: clients.map((c) => ({ id: c.id, name: c.name, aliases: Array.isArray(c.aliases) ? c.aliases.filter((a): a is string => typeof a === 'string') : [] })),
    });
    const f = r.fields;
    const clientName = f.clientId.value ? clients.find((c) => c.id === f.clientId.value)?.name ?? null : r.detectedClientName;
    const place = f.siteLocation.value ?? ([f.pickupLocation.value, f.dumpLocation.value].filter(Boolean).join(' → ') || null);
    const auto = autoFilled.current;
    const next = { ...form, dispatchMessage: raw };
    const filled: string[] = [];
    const writable = (k: keyof ContractForm) => !form[k] || auto[k] === form[k] || (k === 'workDate' && form.workDate === localToday());
    const put = (k: keyof ContractForm, v: string | null | undefined, label: string) => {
      if (!v || !writable(k) || form[k] === v) return;
      next[k] = v; auto[k] = v; filled.push(label);
    };
    put('workDate', f.jobDate.value, 'date');
    put('clientName', clientName, 'client');
    put('workPlace', place, fr ? 'lieu' : 'place');
    put('workTime', f.startTime.value, fr ? 'heure' : 'time');
    put('jobNumberRef', f.clientJobRef.value, fr ? 'no de travail' : 'job no.');
    put('productComment', f.material.value, fr ? 'produit' : 'product');
    if (f.billingMethod.value && f.billingMethod.value !== form.mode && (form.mode === 'by_hour' || auto.mode === form.mode)) {
      next.mode = f.billingMethod.value; auto.mode = f.billingMethod.value; filled.push('mode');
    }
    if (filled.length) {
      setCForm(next);
      setFillNote(fr ? `Rempli depuis le message : ${filled.join(', ')}. Vérifiez avant d’enregistrer.` : `Filled from the message: ${filled.join(', ')}. Check before saving.`);
    } else if (mode === 'manual') {
      setFillNote(fr ? 'Rien de nouveau trouvé dans le message.' : 'Nothing new found in the message.');
    }
  }
  function onMessageChange(value: string) {
    setCForm((c) => ({ ...c, dispatchMessage: value }));
    if (autoTimer.current) window.clearTimeout(autoTimer.current);
    const wasPaste = pasted.current;
    pasted.current = false;
    autoTimer.current = window.setTimeout(() => fillFromMessage(value, 'auto'), wasPaste ? 0 : 900);
  }

  // Choosing a sub-contractor fills their default rate / mode when those are still empty or default.
  function chooseSub(id: string) {
    const s = subById.get(id);
    setCForm((c) => ({
      ...c,
      subcontractorId: id,
      ...(s?.defaultRate && (!c.rate || autoFilled.current.rate === c.rate) ? { rate: s.defaultRate } : {}),
      ...(s?.defaultMode && c.mode === 'by_hour' ? { mode: s.defaultMode } : {}),
    }));
    if (s?.defaultRate) autoFilled.current.rate = s.defaultRate;
  }

  function newContract() {
    autoFilled.current = {};
    setContractId(null);
    setCForm({ ...emptyContract(fr), subcontractorId: subFilter || '' });
    if (subFilter) window.setTimeout(() => chooseSub(subFilter), 0);
    setFillNote('');
    setMsg(null);
    setContractOpen(true);
  }
  function editContract(c: Contract) {
    autoFilled.current = {};
    setContractId(c.id);
    setCForm({
      subcontractorId: c.subcontractorId, workDate: c.workDate.slice(0, 10), workTime: c.workTime ?? '', clientName: c.clientName ?? '',
      workPlace: c.workPlace ?? '', jobNumberRef: c.jobNumberRef ?? '', productComment: c.productComment ?? '', mode: c.mode,
      quantity: c.quantity ?? '', rate: c.rate ?? '', terms: c.terms ?? '', dispatchMessage: c.dispatchMessage ?? '', notes: c.notes ?? '',
    });
    setFillNote('');
    setMsg(null);
    setContractOpen(true);
  }

  async function saveContract(e: FormEvent, status?: Status) {
    e.preventDefault();
    if (!accessToken || saving) return;
    if (!cForm.subcontractorId) { setMsg({ ok: false, text: fr ? 'Choisissez un sous-traitant.' : 'Choose a sub-contractor.' }); return; }
    const num = (v: string) => v.trim().replace(/[\s$]/g, '').replace(',', '.');
    const t = (v: string) => v.trim() || null;
    const payload = {
      subcontractorId: cForm.subcontractorId, workDate: cForm.workDate, workTime: t(cForm.workTime), clientName: t(cForm.clientName),
      workPlace: t(cForm.workPlace), jobNumberRef: t(cForm.jobNumberRef), productComment: t(cForm.productComment), mode: cForm.mode,
      quantity: num(cForm.quantity), rate: num(cForm.rate), terms: t(cForm.terms), dispatchMessage: cForm.dispatchMessage.trim() ? cForm.dispatchMessage : null,
      notes: t(cForm.notes), ...(status ? { status } : {}),
    };
    if (payload.quantity && !/^\d{1,9}(?:\.\d{1,3})?$/.test(payload.quantity)) { setMsg({ ok: false, text: fr ? 'Quantité invalide (ex. 8.5).' : 'Enter a valid quantity (e.g. 8.5).' }); return; }
    if (payload.rate && !/^\d{1,10}(?:\.\d{1,2})?$/.test(payload.rate)) { setMsg({ ok: false, text: fr ? 'Tarif invalide (ex. 95.00).' : 'Enter a valid rate (e.g. 95.00).' }); return; }
    setSaving(true);
    try {
      const saved = contractId
        ? await apiFetch<Contract>(`/api/v1/subcontractor-contracts/${contractId}`, { method: 'PATCH', token: accessToken, body: JSON.stringify(payload) })
        : await apiFetch<Contract>('/api/v1/subcontractor-contracts', { method: 'POST', token: accessToken, body: JSON.stringify(payload) });
      setContractOpen(false);
      setMsg({ ok: true, text: fr ? `Contrat ${saved.number} enregistré.` : `Contract ${saved.number} saved.` });
      await load();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : (fr ? 'Échec de l’enregistrement.' : 'Could not save.') });
    } finally {
      setSaving(false);
    }
  }

  async function setStatus(c: Contract, status: Status) {
    if (!accessToken) return;
    if (status === 'cancelled') {
      const ok = await appConfirm({ title: fr ? `Annuler le contrat ${c.number} ?` : `Cancel contract ${c.number}?`, message: fr ? 'Le contrat reste dans l’historique, marqué « Annulé ».' : 'The contract stays on record, marked “Cancelled”.', tone: 'danger', confirmLabel: fr ? 'Annuler le contrat' : 'Cancel contract', cancelLabel: fr ? 'Retour' : 'Back' });
      if (!ok) return;
    }
    try {
      await apiFetch(`/api/v1/subcontractor-contracts/${c.id}`, { method: 'PATCH', token: accessToken, body: JSON.stringify({ status }) });
      await load();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Failed' });
    }
  }

  async function deleteContract(c: Contract) {
    if (!accessToken) return;
    const ok = await appConfirm({ title: fr ? `Supprimer le brouillon ${c.number} ?` : `Delete draft ${c.number}?`, message: fr ? 'Ce brouillon sera supprimé définitivement.' : 'This draft will be permanently deleted.', tone: 'danger', confirmLabel: fr ? 'Supprimer' : 'Delete', cancelLabel: fr ? 'Annuler' : 'Cancel' });
    if (!ok) return;
    try {
      await apiFetch(`/api/v1/subcontractor-contracts/${c.id}`, { method: 'DELETE', token: accessToken });
      await load();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Failed' });
    }
  }

  function printContract(c: Contract) {
    const s = subById.get(c.subcontractorId);
    const ok = openContractDocument({ contract: c, sub: s ?? { name: '—' }, company, fr, locale, currency });
    if (!ok) setMsg({ ok: false, text: fr ? 'Autorisez les fenêtres pop-up pour imprimer le contrat.' : 'Allow pop-ups to print the contract.' });
  }

  // ── Sub-contractor directory ──
  function newSub() { setSubId(null); setSForm(emptySub()); setMsg(null); setSubOpen(true); }
  function editSub(s: Subcontractor) {
    setSubId(s.id);
    setSForm({
      name: s.name, contactName: s.contactName ?? '', phone: s.phone ?? '', email: s.email ?? '', address: s.address ?? '',
      businessNumber: s.businessNumber ?? '', gstNumber: s.gstNumber ?? '', qstNumber: s.qstNumber ?? '',
      insuranceExpiry: s.insuranceExpiry?.slice(0, 10) ?? '', defaultRate: s.defaultRate ?? '', defaultMode: s.defaultMode ?? 'by_hour', notes: s.notes ?? '',
    });
    setMsg(null);
    setSubOpen(true);
  }
  async function saveSub(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || saving) return;
    const t = (v: string) => v.trim() || null;
    const rate = sForm.defaultRate.trim().replace(/[\s$]/g, '').replace(',', '.');
    if (rate && !/^\d{1,10}(?:\.\d{1,2})?$/.test(rate)) { setMsg({ ok: false, text: fr ? 'Tarif invalide (ex. 95.00).' : 'Enter a valid rate (e.g. 95.00).' }); return; }
    const payload = {
      name: sForm.name.trim(), contactName: t(sForm.contactName), phone: t(sForm.phone), email: sForm.email.trim(), address: t(sForm.address),
      businessNumber: t(sForm.businessNumber), gstNumber: t(sForm.gstNumber), qstNumber: t(sForm.qstNumber),
      insuranceExpiry: sForm.insuranceExpiry, defaultRate: rate, defaultMode: sForm.defaultMode || null, notes: t(sForm.notes),
    };
    setSaving(true);
    try {
      const saved = subId
        ? await apiFetch<Subcontractor>(`/api/v1/subcontractors/${subId}`, { method: 'PATCH', token: accessToken, body: JSON.stringify(payload) })
        : await apiFetch<Subcontractor>('/api/v1/subcontractors', { method: 'POST', token: accessToken, body: JSON.stringify(payload) });
      setSubOpen(false);
      setMsg({ ok: true, text: fr ? `Sous-traitant « ${saved.name} » enregistré.` : `Sub-contractor “${saved.name}” saved.` });
      await load();
    } catch (err) {
      const exists = err instanceof ApiClientError && err.code === 'SUBCONTRACTOR_EXISTS';
      setMsg({ ok: false, text: exists ? (fr ? 'Un sous-traitant porte déjà ce nom.' : 'A sub-contractor with this name already exists.') : err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : (fr ? 'Échec de l’enregistrement.' : 'Could not save.') });
    } finally {
      setSaving(false);
    }
  }
  async function toggleActive(s: Subcontractor) {
    if (!accessToken) return;
    if (s.active) {
      const ok = await appConfirm({ title: fr ? `Désactiver ${s.name} ?` : `Deactivate ${s.name}?`, message: fr ? 'Il ne sera plus proposé pour les nouveaux contrats. Les contrats existants sont conservés.' : 'They won’t be offered for new contracts. Existing contracts are kept.', tone: 'danger', confirmLabel: fr ? 'Désactiver' : 'Deactivate', cancelLabel: fr ? 'Annuler' : 'Cancel' });
      if (!ok) return;
    }
    try {
      await apiFetch(`/api/v1/subcontractors/${s.id}`, { method: 'PATCH', token: accessToken, body: JSON.stringify({ active: !s.active }) });
      await load();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Failed' });
    }
  }

  // ── Derived ──
  const filtered = useMemo(() => contracts.filter((c) => {
    if (statusFilter && c.status !== statusFilter) return false;
    if (subFilter && c.subcontractorId !== subFilter) return false;
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return [c.number, subById.get(c.subcontractorId)?.name, c.clientName, c.workPlace, c.jobNumberRef, c.productComment, c.dispatchMessage, c.workDate.slice(0, 10)]
      .some((v) => (v ?? '').toLowerCase().includes(s));
  }), [contracts, statusFilter, subFilter, q, subById]);
  const open = contracts.filter((c) => ['draft', 'sent', 'signed'].includes(c.status));
  const monthStart = `${today.slice(0, 7)}-01`;
  const monthValue = contracts.filter((c) => c.status !== 'cancelled' && c.workDate.slice(0, 10) >= monthStart)
    .reduce((s, c) => s + (contractTotal(c.quantity, c.rate) ?? 0), 0);
  const activeSubs = subs.filter((s) => s.active);
  const insuranceIssues = activeSubs.filter((s) => s.insuranceExpiry && s.insuranceExpiry.slice(0, 10) <= soon).length;

  if (!partners.enabled) {
    return (
      <div className="max-w-md mx-auto py-20 text-center space-y-2 text-sm text-[var(--text-muted)]">
        <Handshake className="h-8 w-8 mx-auto opacity-40" />
        <p>{fr ? 'Les sous-traitants ne sont pas activés pour cette entreprise.' : 'Sub-contractors are not switched on for this company.'}</p>
      </div>
    );
  }

  const setC = (k: keyof ContractForm) => (e: { target: { value: string } }) => setCForm((c) => ({ ...c, [k]: e.target.value }));
  const setS = (k: keyof SubForm) => (e: { target: { value: string } }) => setSForm((c) => ({ ...c, [k]: e.target.value }));
  const total = contractTotal(cForm.quantity.replace(',', '.') || null, cForm.rate.replace(',', '.') || null);
  const iconBtn = 'inline-flex h-8 w-8 items-center justify-center rounded-lg border cursor-pointer';

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <PageHeader
        title={fr ? 'Sous-traitants' : 'Sub-contractors'}
        subtitle={fr
          ? 'Contrats de sous-traitance et répertoire des sous-traitants. Leurs camions et chauffeurs ne sont pas suivis ici.'
          : 'Sub-contracting agreements and your sub-contractor directory. Their trucks and drivers are not tracked here.'}
        extraActions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { setTab('subcontractors'); newSub(); }} className={secondaryBtn}><Users className="h-3.5 w-3.5" />{fr ? 'Nouveau sous-traitant' : 'New sub-contractor'}</button>
            <button type="button" onClick={() => { setTab('contracts'); newContract(); }} className={primaryBtn}><FileSignature className="h-3.5 w-3.5" />{fr ? 'Nouveau contrat' : 'New contract'}</button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat accent="indigo" icon={<FileText className="h-3.5 w-3.5" />} label={fr ? 'Contrats en cours' : 'Open contracts'} value={open.length} sub={`${open.filter((c) => c.status === 'draft').length} ${fr ? 'brouillon(s)' : 'draft(s)'} · ${open.filter((c) => c.status === 'sent').length} ${fr ? 'envoyé(s)' : 'sent'}`} />
        <Stat accent="emerald" icon={<CheckCircle2 className="h-3.5 w-3.5" />} label={fr ? 'Terminés' : 'Completed'} value={contracts.filter((c) => c.status === 'completed').length} sub={`${contracts.length} ${fr ? 'au total' : 'in total'}`} />
        <Stat accent="blue" icon={<FileSignature className="h-3.5 w-3.5" />} label={fr ? 'Valeur du mois' : 'This month'} value={money(monthValue)} sub={fr ? 'estimé, contrats non annulés' : 'estimated, not cancelled'} />
        <Stat accent={insuranceIssues ? 'rose' : 'teal'} icon={<Users className="h-3.5 w-3.5" />} label={fr ? 'Sous-traitants actifs' : 'Active sub-contractors'} value={activeSubs.length} sub={insuranceIssues ? `${insuranceIssues} ${fr ? 'assurance(s) à renouveler' : 'insurance to renew'}` : (fr ? 'assurances à jour' : 'insurance up to date')} />
      </div>

      {msg && (
        <div className={`rounded-xl px-4 py-2.5 text-xs font-medium border flex items-center justify-between gap-2 ${msg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`}>
          <span>{msg.text}</span>
          <button type="button" onClick={() => setMsg(null)} className="cursor-pointer" aria-label="Dismiss"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* Tabs */}
      <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 text-xs font-semibold shadow-2xs" role="tablist">
        {([['contracts', fr ? 'Contrats' : 'Contracts', contracts.length], ['subcontractors', fr ? 'Sous-traitants' : 'Sub-contractors', subs.length]] as const).map(([key, label, count]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
            className={`px-4 py-2 rounded-lg cursor-pointer inline-flex items-center gap-1.5 ${tab === key ? 'bg-[#0F172A] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text)]'}`}>
            {label} <span className={`rounded-full px-1.5 text-[10px] ${tab === key ? 'bg-white/20' : 'bg-[var(--bg)]'}`}>{count}</span>
          </button>
        ))}
      </div>

      {/* ── Contract form ── */}
      <CollapsibleFormPanel
        open={contractOpen}
        focusKey={contractId}
        title={contractId ? (fr ? 'Modifier le contrat' : 'Edit contract') : (fr ? 'Nouveau contrat de sous-traitance' : 'New sub-contracting agreement')}
        subtitle={fr ? 'Collez le message de répartition : les champs se remplissent automatiquement.' : 'Paste the dispatch message: the fields fill in automatically.'}
        onClose={() => setContractOpen(false)}
      >
        <form onSubmit={(e) => void saveContract(e)} className="grid gap-3.5 sm:grid-cols-4">
          <div className="sm:col-span-4 rounded-xl border border-blue-200 bg-blue-50/60 dark:border-blue-900/50 dark:bg-blue-950/20 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="sc-message" className="text-xs font-bold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                <MessageSquare className="h-3.5 w-3.5" /> {fr ? 'Message de répartition' : 'Dispatch message'}
              </label>
              <button type="button" onClick={() => fillFromMessage(cForm.dispatchMessage, 'manual')} disabled={!cForm.dispatchMessage.trim()} className={`${secondaryBtn} !py-1.5 disabled:opacity-50`}>
                <Wand2 className="h-3.5 w-3.5" /> {fr ? 'Remplir depuis le message' : 'Fill from message'}
              </button>
            </div>
            <textarea id="sc-message" rows={4} value={cForm.dispatchMessage}
              onPaste={() => { pasted.current = true; }}
              onChange={(e) => onMessageChange(e.target.value)}
              placeholder={fr ? 'Collez ici le message reçu ou envoyé (SMS, WhatsApp, courriel)…' : 'Paste the message received or sent (SMS, WhatsApp, email)…'}
              className={`${fieldInput} font-mono text-[12px] leading-relaxed`} />
            <p className="text-[11px] text-[var(--text-muted)]">{fillNote || (fr ? 'Le message est conservé avec le contrat.' : 'The message is kept with the contract.')}</p>
          </div>

          <div className="sm:col-span-2">
            <label className={fieldLabel}>{fr ? 'Sous-traitant *' : 'Sub-contractor *'}</label>
            <div className="flex gap-2">
              <select required className={fieldSelect} value={cForm.subcontractorId} onChange={(e) => chooseSub(e.target.value)}>
                <option value="" disabled>{fr ? 'Choisir…' : 'Choose…'}</option>
                {subs.filter((s) => s.active || s.id === cForm.subcontractorId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button type="button" onClick={() => { setTab('subcontractors'); newSub(); }} className={`${secondaryBtn} shrink-0`} title={fr ? 'Nouveau sous-traitant' : 'New sub-contractor'}><Plus className="h-3.5 w-3.5" /></button>
            </div>
            {subs.length === 0 && <p className="mt-1 text-[11px] text-amber-700">{fr ? 'Ajoutez d’abord un sous-traitant.' : 'Add a sub-contractor first.'}</p>}
          </div>
          <div><label className={fieldLabel}>{fr ? 'Date des travaux *' : 'Date of work *'}</label><input required type="date" className={fieldInput} value={cForm.workDate} onChange={setC('workDate')} /></div>
          <div><label className={fieldLabel}>{fr ? 'Heure' : 'Time'}</label><input className={fieldInput} placeholder="7:00 - 15:00" value={cForm.workTime} onChange={setC('workTime')} /></div>
          <div><label className={fieldLabel}>Client</label><input className={fieldInput} value={cForm.clientName} onChange={setC('clientName')} /></div>
          <div className="sm:col-span-2"><label className={fieldLabel}>{fr ? 'Lieu' : 'Place'}</label><input className={fieldInput} value={cForm.workPlace} onChange={setC('workPlace')} /></div>
          <div><label className={fieldLabel}>{fr ? 'No de travail' : 'Job number'}</label><input className={fieldInput} value={cForm.jobNumberRef} onChange={setC('jobNumberRef')} /></div>
          <div><label className={fieldLabel}>{fr ? 'Produit / matériau' : 'Product / material'}</label><input className={fieldInput} value={cForm.productComment} onChange={setC('productComment')} /></div>
          <div>
            <label className={fieldLabel}>{fr ? 'Mode de facturation' : 'Billing basis'}</label>
            <select className={fieldSelect} value={cForm.mode} onChange={setC('mode')}>
              {Object.entries(MODE_LABEL).map(([v, m]) => <option key={v} value={v}>{fr ? m.fr : m.en}</option>)}
            </select>
          </div>
          <div><label className={fieldLabel}>{fr ? 'Quantité estimée' : 'Estimated quantity'}</label><input inputMode="decimal" className={fieldInput} value={cForm.quantity} onChange={setC('quantity')} /></div>
          <div><label className={fieldLabel}>{fr ? `Tarif (${currency})` : `Rate (${currency})`}</label><input inputMode="decimal" className={fieldInput} value={cForm.rate} onChange={setC('rate')} /></div>
          <div className="flex items-end">
            <div className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 px-3 py-2">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{fr ? 'Montant estimé' : 'Estimated amount'}</div>
              <div className="text-sm font-bold tabular-nums">{total !== null ? money(total) : '—'}</div>
            </div>
          </div>
          <div className="sm:col-span-4"><label className={fieldLabel}>{fr ? 'Conditions du contrat' : 'Contract terms'}</label><textarea rows={6} className={`${fieldInput} leading-relaxed`} value={cForm.terms} onChange={setC('terms')} /></div>
          <div className="sm:col-span-4"><label className={fieldLabel}>Notes</label><textarea rows={2} className={fieldInput} value={cForm.notes} onChange={setC('notes')} /></div>
          <div className="sm:col-span-4 flex flex-wrap justify-end gap-2 pt-2 border-t border-[var(--border)]">
            <button type="button" onClick={() => setContractOpen(false)} className={secondaryBtn}>{fr ? 'Annuler' : 'Cancel'}</button>
            <button type="submit" disabled={saving} className={secondaryBtn}>{saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}{contractId ? (fr ? 'Enregistrer' : 'Save') : (fr ? 'Enregistrer le brouillon' : 'Save draft')}</button>
            {!contractId && (
              <button type="button" disabled={saving} onClick={(e) => void saveContract(e as unknown as FormEvent, 'sent')} className={primaryBtn}>
                <Send className="h-3.5 w-3.5" /> {fr ? 'Enregistrer et marquer envoyé' : 'Save & mark sent'}
              </button>
            )}
          </div>
        </form>
      </CollapsibleFormPanel>

      {/* ── Sub-contractor form ── */}
      <CollapsibleFormPanel
        open={subOpen}
        focusKey={subId}
        title={subId ? (fr ? 'Modifier le sous-traitant' : 'Edit sub-contractor') : (fr ? 'Nouveau sous-traitant' : 'New sub-contractor')}
        subtitle={fr ? 'Coordonnées, numéros d’entreprise et de taxes, assurance et tarif par défaut.' : 'Contact, business and tax numbers, insurance and default rate.'}
        onClose={() => setSubOpen(false)}
      >
        <form onSubmit={(e) => void saveSub(e)} className="grid gap-3.5 sm:grid-cols-4">
          <div className="sm:col-span-2"><label className={fieldLabel}>{fr ? 'Nom de l’entreprise / du sous-traitant *' : 'Business / sub-contractor name *'}</label><input required maxLength={120} className={fieldInput} value={sForm.name} onChange={setS('name')} /></div>
          <div><label className={fieldLabel}>{fr ? 'Personne-ressource' : 'Contact person'}</label><input className={fieldInput} value={sForm.contactName} onChange={setS('contactName')} /></div>
          <div><label className={fieldLabel}>{fr ? 'Téléphone' : 'Phone'}</label><input type="tel" className={fieldInput} value={sForm.phone} onChange={setS('phone')} /></div>
          <div><label className={fieldLabel}>{fr ? 'Courriel' : 'Email'}</label><input type="email" className={fieldInput} value={sForm.email} onChange={setS('email')} /></div>
          <div className="sm:col-span-3"><label className={fieldLabel}>{fr ? 'Adresse' : 'Address'}</label><input className={fieldInput} value={sForm.address} onChange={setS('address')} /></div>
          <div><label className={fieldLabel}>{fr ? 'NEQ / no d’entreprise' : 'Business no. (NEQ)'}</label><input className={fieldInput} value={sForm.businessNumber} onChange={setS('businessNumber')} /></div>
          <div><label className={fieldLabel}>{fr ? 'No TPS' : 'GST number'}</label><input className={fieldInput} value={sForm.gstNumber} onChange={setS('gstNumber')} /></div>
          <div><label className={fieldLabel}>{fr ? 'No TVQ' : 'QST number'}</label><input className={fieldInput} value={sForm.qstNumber} onChange={setS('qstNumber')} /></div>
          <div><label className={fieldLabel}>{fr ? 'Échéance assurance' : 'Insurance expiry'}</label><input type="date" className={fieldInput} value={sForm.insuranceExpiry} onChange={setS('insuranceExpiry')} /></div>
          <div>
            <label className={fieldLabel}>{fr ? 'Mode par défaut' : 'Default billing basis'}</label>
            <select className={fieldSelect} value={sForm.defaultMode} onChange={setS('defaultMode')}>
              {Object.entries(MODE_LABEL).map(([v, m]) => <option key={v} value={v}>{fr ? m.fr : m.en}</option>)}
            </select>
          </div>
          <div><label className={fieldLabel}>{fr ? `Tarif par défaut (${currency})` : `Default rate (${currency})`}</label><input inputMode="decimal" className={fieldInput} value={sForm.defaultRate} onChange={setS('defaultRate')} /></div>
          <div className="sm:col-span-4"><label className={fieldLabel}>Notes</label><textarea rows={2} className={fieldInput} value={sForm.notes} onChange={setS('notes')} /></div>
          <div className="sm:col-span-4 flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
            <button type="button" onClick={() => setSubOpen(false)} className={secondaryBtn}>{fr ? 'Annuler' : 'Cancel'}</button>
            <button type="submit" disabled={saving} className={primaryBtn}>{saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}{fr ? 'Enregistrer' : 'Save sub-contractor'}</button>
          </div>
        </form>
      </CollapsibleFormPanel>

      {loading ? (
        <DataLoadingCard label={fr ? 'Chargement…' : 'Loading…'} />
      ) : tab === 'contracts' ? (
        <>
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 grid gap-2 sm:grid-cols-4 text-xs shadow-2xs">
            <div className="relative sm:col-span-2">
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={fr ? 'Rechercher no, client, lieu, message…' : 'Search number, client, place, message…'} className={`${fieldInput} pl-8`} />
            </div>
            <select className={fieldSelect} value={subFilter} onChange={(e) => setSubFilter(e.target.value)} aria-label={fr ? 'Sous-traitant' : 'Sub-contractor'}>
              <option value="">{fr ? 'Tous les sous-traitants' : 'All sub-contractors'}</option>
              {subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select className={fieldSelect} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as '' | Status)} aria-label={fr ? 'Statut' : 'Status'}>
              <option value="">{fr ? 'Tous les statuts' : 'All statuses'}</option>
              {(Object.keys(STATUS_META) as Status[]).map((s) => <option key={s} value={s}>{fr ? STATUS_META[s].fr : STATUS_META[s].en}</option>)}
            </select>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--bg)]/50 text-left text-[var(--text-muted)]">
                    <th className="p-3 font-semibold">{fr ? 'Contrat' : 'Contract'}</th>
                    <th className="p-3 font-semibold">{fr ? 'Sous-traitant' : 'Sub-contractor'}</th>
                    <th className="p-3 font-semibold">{fr ? 'Date' : 'Date'}</th>
                    <th className="p-3 font-semibold">{fr ? 'Client / lieu' : 'Client / place'}</th>
                    <th className="p-3 font-semibold text-right">{fr ? 'Estimé' : 'Estimated'}</th>
                    <th className="p-3 font-semibold">{fr ? 'Statut' : 'Status'}</th>
                    <th className="p-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {filtered.map((c) => {
                    const s = subById.get(c.subcontractorId);
                    const est = contractTotal(c.quantity, c.rate);
                    const mode = MODE_LABEL[c.mode] ?? MODE_LABEL.by_hour!;
                    return (
                      <tr key={c.id} className="hover:bg-[var(--bg)]/40 align-top">
                        <td className="p-3">
                          <div className="font-mono font-bold">{c.number}</div>
                          {c.jobNumberRef && <div className="text-[10px] text-[var(--text-muted)]">{fr ? 'Travail' : 'Job'} {c.jobNumberRef}</div>}
                        </td>
                        <td className="p-3 font-semibold">{s?.name ?? '—'}</td>
                        <td className="p-3 whitespace-nowrap">
                          <div className="font-mono">{c.workDate.slice(0, 10)}</div>
                          {c.workTime && <div className="text-[10px] text-[var(--text-muted)]">{c.workTime}</div>}
                        </td>
                        <td className="p-3 max-w-[280px]">
                          <div className="font-medium truncate">{c.clientName || '—'}</div>
                          <div className="text-[11px] text-[var(--text-muted)] truncate" title={c.workPlace ?? ''}>{c.workPlace || ''}</div>
                        </td>
                        <td className="p-3 text-right tabular-nums">
                          <div className="font-semibold">{est !== null ? money(est) : '—'}</div>
                          {c.quantity && <div className="text-[10px] text-[var(--text-muted)]">{Number(c.quantity).toLocaleString(locale)} {fr ? mode.unitFr : mode.unitEn}{c.rate ? ` × ${money(Number(c.rate))}` : ''}</div>}
                        </td>
                        <td className="p-3"><StatusPill status={c.status} fr={fr} /></td>
                        <td className="p-3">
                          <div className="flex flex-wrap justify-end gap-1">
                            <button type="button" onClick={() => printContract(c)} title={fr ? 'Voir / imprimer le contrat' : 'View / print contract'} className={`${iconBtn} border-blue-200 text-[#2563EB] hover:bg-blue-50`}><Printer className="h-3.5 w-3.5" /></button>
                            {c.status === 'draft' && <button type="button" onClick={() => void setStatus(c, 'sent')} title={fr ? 'Marquer envoyé' : 'Mark sent'} className={`${iconBtn} border-[var(--border)] hover:bg-[var(--bg)]`}><Send className="h-3.5 w-3.5" /></button>}
                            {(c.status === 'draft' || c.status === 'sent') && <button type="button" onClick={() => void setStatus(c, 'signed')} title={fr ? 'Marquer signé' : 'Mark signed'} className={`${iconBtn} border-violet-200 text-violet-700 hover:bg-violet-50`}><FileSignature className="h-3.5 w-3.5" /></button>}
                            {c.status === 'signed' && <button type="button" onClick={() => void setStatus(c, 'completed')} title={fr ? 'Marquer terminé' : 'Mark completed'} className={`${iconBtn} border-emerald-600 bg-emerald-600 text-white`}><CheckCircle2 className="h-3.5 w-3.5" /></button>}
                            {c.status !== 'cancelled' && c.status !== 'completed' && <button type="button" onClick={() => editContract(c)} title={fr ? 'Modifier' : 'Edit'} className={`${iconBtn} border-[var(--border)] hover:bg-[var(--bg)]`}><Pencil className="h-3.5 w-3.5" /></button>}
                            {c.status !== 'cancelled' && c.status !== 'completed' && c.status !== 'draft' && <button type="button" onClick={() => void setStatus(c, 'cancelled')} title={fr ? 'Annuler le contrat' : 'Cancel contract'} className={`${iconBtn} border-red-300 text-red-600 hover:bg-red-50`}><XCircle className="h-3.5 w-3.5" /></button>}
                            {c.status === 'draft' && <button type="button" onClick={() => void deleteContract(c)} title={fr ? 'Supprimer le brouillon' : 'Delete draft'} className={`${iconBtn} border-red-300 text-red-600 hover:bg-red-50`}><Trash2 className="h-3.5 w-3.5" /></button>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-10 text-center text-[var(--text-muted)]">
                        <FileSignature className="h-7 w-7 mx-auto mb-2 opacity-40" />
                        {contracts.length === 0
                          ? (fr ? 'Aucun contrat. Collez un message de répartition pour créer le premier.' : 'No contracts yet. Paste a dispatch message to create the first one.')
                          : (fr ? 'Aucun contrat pour ces filtres.' : 'No contracts match these filters.')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {subs.length === 0 && (
            <div className="sm:col-span-2 xl:col-span-3 rounded-2xl border border-dashed border-[var(--border)] p-10 text-center text-xs text-[var(--text-muted)]">
              <Users className="h-7 w-7 mx-auto mb-2 opacity-40" />
              {fr ? 'Aucun sous-traitant. Ajoutez le premier.' : 'No sub-contractors yet. Add the first one.'}
            </div>
          )}
          {subs.map((s) => {
            const exp = s.insuranceExpiry?.slice(0, 10);
            const insuranceState = exp ? (exp < today ? 'expired' : exp <= soon ? 'soon' : 'ok') : null;
            const mode = s.defaultMode ? MODE_LABEL[s.defaultMode] : null;
            return (
              <article key={s.id} className={`rounded-2xl border bg-[var(--surface)] p-4 shadow-2xs flex flex-col gap-3 ${s.active ? 'border-[var(--border)]' : 'border-dashed border-[var(--border)] opacity-70'}`}>
                <div className="flex items-start gap-3">
                  <span className="h-10 w-10 shrink-0 rounded-xl bg-[#0F172A] text-white flex items-center justify-center"><Building2 className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm truncate">{s.name}</div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">{s.contactName || (fr ? 'Aucune personne-ressource' : 'No contact person')}</div>
                  </div>
                  {!s.active && <span className="rounded-full bg-slate-100 text-slate-600 px-2 py-0.5 text-[10px] font-bold uppercase">{fr ? 'Inactif' : 'Inactive'}</span>}
                </div>
                <div className="space-y-1 text-xs">
                  {s.phone && <a href={`tel:${s.phone}`} className="flex items-center gap-1.5 text-[var(--text)] hover:text-[#2563EB]"><Phone className="h-3.5 w-3.5 text-[var(--text-muted)]" />{s.phone}</a>}
                  {s.email && <a href={`mailto:${s.email}`} className="flex items-center gap-1.5 text-[var(--text)] hover:text-[#2563EB] truncate"><Mail className="h-3.5 w-3.5 text-[var(--text-muted)]" />{s.email}</a>}
                  {s.address && <div className="text-[11px] text-[var(--text-muted)]">{s.address}</div>}
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] rounded-xl bg-[var(--bg)]/60 p-2.5">
                  <div><dt className="text-[var(--text-muted)]">NEQ</dt><dd className="font-mono truncate">{s.businessNumber || '—'}</dd></div>
                  <div><dt className="text-[var(--text-muted)]">{fr ? 'TPS / TVQ' : 'GST / QST'}</dt><dd className="font-mono truncate">{[s.gstNumber, s.qstNumber].filter(Boolean).join(' · ') || '—'}</dd></div>
                  <div><dt className="text-[var(--text-muted)]">{fr ? 'Tarif par défaut' : 'Default rate'}</dt><dd className="font-semibold">{s.defaultRate ? `${money(Number(s.defaultRate))}${mode ? ` · ${fr ? mode.fr : mode.en}` : ''}` : '—'}</dd></div>
                  <div>
                    <dt className="text-[var(--text-muted)]">{fr ? 'Assurance' : 'Insurance'}</dt>
                    <dd className={`font-semibold inline-flex items-center gap-1 ${insuranceState === 'expired' ? 'text-red-600' : insuranceState === 'soon' ? 'text-amber-700' : ''}`}>
                      {insuranceState && insuranceState !== 'ok' && <AlertTriangle className="h-3 w-3" />}{exp ?? '—'}
                    </dd>
                  </div>
                </dl>
                <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                  <span>{s.contracts?.total ?? 0} {fr ? 'contrat(s)' : 'contract(s)'} · {s.contracts?.open ?? 0} {fr ? 'en cours' : 'open'}</span>
                </div>
                <div className="grid grid-cols-3 gap-2 mt-auto">
                  <button type="button" onClick={() => { setTab('contracts'); setSubFilter(s.id); newContract(); window.setTimeout(() => chooseSub(s.id), 0); }} disabled={!s.active}
                    className="col-span-3 sm:col-span-1 h-9 rounded-xl bg-[#2563EB] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50">
                    <FileSignature className="h-3.5 w-3.5" />{fr ? 'Contrat' : 'Contract'}
                  </button>
                  <button type="button" onClick={() => editSub(s)} className="h-9 rounded-xl border border-[var(--border)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"><Pencil className="h-3.5 w-3.5" />{fr ? 'Modifier' : 'Edit'}</button>
                  <button type="button" onClick={() => void toggleActive(s)} className={`h-9 rounded-xl border text-xs font-semibold cursor-pointer ${s.active ? 'border-red-200 text-red-600' : 'border-emerald-300 text-emerald-700'}`}>
                    {s.active ? (fr ? 'Désactiver' : 'Deactivate') : (fr ? 'Réactiver' : 'Reactivate')}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
