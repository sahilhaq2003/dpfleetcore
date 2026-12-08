import { appConfirm, appPrompt } from '../components/ui/AppDialog';
import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { io } from 'socket.io-client';
import { Download, Printer, ExternalLink, Upload, CheckCircle2, FileText, ShieldCheck, Users, LogOut, Globe, Truck, Eye, X, Loader2, Percent, Pencil, Trash2, Route as RouteIcon, MapPin as MapPinIcon, UserRound } from 'lucide-react';
import { ProfilePage } from './ProfilePage.tsx';
import { apiFetch, ApiClientError } from '../services/api/client.ts';
import { useLiveRefresh } from '../hooks/useLiveRefresh.ts';
import { useAuthStore } from '../stores/authStore.ts';
import { CURRENCIES, formatMoney } from '../utils/currency.ts';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { LocationSearchInput } from '../components/ui/LocationSearchInput.tsx';
import { NotificationPreferencesCard } from '../components/ui/NotificationPreferencesCard.tsx';
import { loadGoogleMaps } from '../utils/googleMaps.ts';
import { mapViewForCountry, useCompanyRegion } from '../features/settings/companyRegion.ts';
import { RegionSettingsCard } from '../features/settings/RegionSettingsCard.tsx';
import { SampleDataCard } from '../features/settings/SampleDataCard.tsx';
import { JobBillsSheetTable, type JobBillPatch } from '../features/bills/JobBillsSheetTable.tsx';
import { signOut } from '../components/ui/LoadingDots.tsx';
import { JobBillTaxSettingsDialog, type JobBillTaxState } from '../features/bills/JobBillTaxSettingsDialog.tsx';
import { parseFuelCardHint } from '../features/fleet/fleetHelpers.ts';
import { useFleetPartners } from '../features/fleet/useFleetPartners.ts';
import { applySuggestions, endOfMonth, invoiceNumberFor, suggestFromJob, suggestRate, supplierFor } from '../features/bills/jobBillAutofill.ts';
import {
  CollapsibleFormPanel,
  DataLoadingCard,
  fieldInput,
  fieldLabel,
  fieldSelect,
  FileUploadPicker,
  KpiStrip,
  PageHeader,
  primaryBtn,
  SearchFilterBar,
  SearchableSelect,
  secondaryBtn,
  ACCENT_CYCLE,
  CARD_ACCENT,
  PasswordInput,
} from '../components/ui/WorkspacePrimitives.tsx';
import { optimizeUpload } from '../utils/optimizeUpload.ts';

const apiBase =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
  (import.meta.env.VITE_API_URL as string | undefined) ||
  '';
const SERVICE_TYPES = ['Excavation', 'Asphalte/Planage', 'Béton liquide', 'Gros calibre', 'Double', 'Neige', 'Transport général'];
const MAINTENANCE_TYPES = [
  'Preventive Inspection (SAAQ)',
  'Brake Service',
  'Engine / Transmission',
  'Tire Replacement',
  'Hydraulic System',
  'Electrical',
  'Body / Frame',
  'Other',
];
const WEATHER_CONDITIONS = ['Snowfall / Chute de neige', 'Freezing Rain / Verglas', 'Blizzard / Tempête', 'Black Ice / Glace noire', 'Clear / Follow-up'];

// ── 1. Client Portal & Client Requests (§9) ────────────────────────────────
interface ClientRequestItem {
  id: string;
  companyName: string;
  contactName: string;
  serviceType: string;
  requestedDate: string;
  requestedTime: string | null;
  location: string;
  details: string | null;
  status: string;
  availabilityNote: string | null;
  dispatcherResponse: string | null;
}

export function ClientRequestsPage({ portal = false }: { portal?: boolean }) {
  const { accessToken, user, locale, setLocale, clearSession } = useAuthStore();
  const fr = locale === 'fr-CA';
  const [items, setItems] = useState<ClientRequestItem[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [clients, setClients] = useState<Array<{ id: string; name: string }>>([]);
  const [formOpen, setFormOpen] = useState(portal);
  const [profileOpen, setProfileOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const [reqSearchQ, setReqSearchQ] = useState('');
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [form, setForm] = useState({
    companyName: '',
    contactName: '',
    phone: '',
    email: '',
    serviceType: SERVICE_TYPES[0]!,
    requestedDate: new Date().toISOString().slice(0, 10),
    requestedTime: '07:00',
    location: '',
    googleMapsUrl: '',
    details: '',
  });
  const [notesById, setNotesById] = useState<Record<string, { availabilityNote: string; dispatcherResponse: string }>>({});

  const staff = Boolean(user?.abilities?.includes('manage_client_requests'));

  const load = () => {
    if (!accessToken) return;
    void apiFetch<{ items: ClientRequestItem[] }>('/api/v1/client-requests', { token: accessToken })
      .then((r) => setItems(r.items))
      .catch((e: Error) => setError(e.message))
      .finally(() => setInitialLoading(false));
    if (staff) {
      void apiFetch<{ items: Array<{ id: string; name: string }> }>('/api/v1/clients', { token: accessToken })
        .then((r) => setClients(r.items))
        .catch(() => undefined);
    }
  };
  useEffect(() => { load(); }, [accessToken]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setError('');
    try {
      await apiFetch('/api/v1/client-requests', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          ...form,
          phone: form.phone || null,
          email: form.email || null,
          requestedTime: form.requestedTime || null,
          googleMapsUrl: form.googleMapsUrl || null,
          details: form.details || null,
        }),
      });
      setForm({ ...form, location: '', googleMapsUrl: '', details: '' });
      setToast(fr ? 'Demande soumise.' : 'Service request submitted.');
      if (!portal) setFormOpen(false);
      load();
    } catch (x) {
      setError(x instanceof Error ? x.message : 'Submit failed');
    }
  }

  async function updateReq(item: ClientRequestItem, status?: string) {
    if (!accessToken) return;
    const notes = notesById[item.id];
    await apiFetch(`/api/v1/client-requests/${item.id}`, {
      method: 'PATCH',
      token: accessToken,
      body: JSON.stringify({
        ...(status ? { status } : {}),
        ...(notes ? { availabilityNote: notes.availabilityNote || null, dispatcherResponse: notes.dispatcherResponse || null } : {}),
      }),
    });
    setToast(fr ? 'Demande mise à jour.' : 'Request updated.');
    load();
  }

  async function convertToJob(item: ClientRequestItem) {
    if (!accessToken) return;
    setError('');
    try {
      const job = await apiFetch<{ jobNumber: string }>(`/api/v1/client-requests/${item.id}/convert`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          title: `${item.companyName} - ${item.serviceType}`,
          jobType: item.serviceType || 'Excavation',
          priority: 'medium',
          truckQuantity: 1,
          billingMethod: 'by_hour',
          instructions: item.details,
        }),
      });
      setToast(fr ? `Converti en travail ${job.jobNumber}.` : `Converted to job ${job.jobNumber}.`);
      load();
    } catch (x) {
      setError(x instanceof Error ? x.message : 'Convert failed');
    }
  }

  const filtered = items.filter((i) => !statusFilter || i.status === statusFilter);

  return (
    <div className={portal ? 'min-h-screen bg-[#F8FAFC]' : ''}>
      {portal && (
        <header className="sticky top-0 z-30 bg-[#0F172A] text-white px-6 h-14 flex items-center justify-between border-b border-white/10 shadow-sm">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-black border border-white/15 flex items-center justify-center">
              <Truck className="h-4 w-4 text-white" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-extrabold tracking-wide">DP <span className="text-[#60A5FA]">FLEETCORE</span></div>
              <div className="text-[10px] text-slate-400">{fr ? 'Portail Client' : 'Client Portal'} · {user?.displayName}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setProfileOpen((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${profileOpen ? 'bg-white text-[#0F172A]' : 'bg-white/10 hover:bg-white/15'}`}
            >
              {profileOpen ? <FileText className="h-3.5 w-3.5" /> : <UserRound className="h-3.5 w-3.5" />}
              {profileOpen ? (fr ? 'Mes demandes' : 'My requests') : fr ? 'Profil' : 'Profile'}
            </button>
            <button type="button" onClick={() => setLocale(fr ? 'en-CA' : 'fr-CA')} className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center gap-1 cursor-pointer">
              <Globe className="h-3.5 w-3.5" /> {fr ? 'EN' : 'FR'}
            </button>
            <button type="button" onClick={() => void signOut(accessToken)} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-red-500/25 text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
              <LogOut className="h-3.5 w-3.5" /> {fr ? 'Déconnexion' : 'Sign out'}
            </button>
          </div>
        </header>
      )}
    {portal && profileOpen ? (
      <div className="p-6">
        <ProfilePage showInstall={false} />
      </div>
    ) : (
    <div className={`space-y-5 max-w-7xl mx-auto ${portal ? 'p-6' : ''}`}>
      <PageHeader
        title={portal ? (fr ? 'Portail client' : 'Client Portal') : fr ? 'Demandes clients' : 'Client Requests'}
        subtitle={fr ? 'Réception, réponse du répartiteur et conversion directe en travail.' : 'Review incoming service requests, respond, and convert directly into dispatch jobs.'}
        actionLabel={fr ? 'Nouvelle demande' : 'New Request'}
        formOpen={formOpen}
        onToggleForm={() => setFormOpen((v) => !v)}
      />

      <KpiStrip
        items={[
          { label: fr ? 'Total' : 'Total Requests', value: items.length },
          { label: fr ? 'Nouvelles' : 'New', value: items.filter((i) => i.status === 'new').length },
          { label: fr ? 'Révisées' : 'Reviewed', value: items.filter((i) => i.status === 'reviewed').length },
          { label: fr ? 'Converties en travail' : 'Converted to Jobs', value: items.filter((i) => i.status === 'converted').length },
        ]}
      />

      <CollapsibleFormPanel
        open={formOpen}
        title={fr ? 'Soumettre une demande de service' : 'Submit Service Request'}
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={submit} className="grid gap-3.5 sm:grid-cols-3">
          {staff && clients.length > 0 && (
            <div>
              <label className={fieldLabel}>{fr ? 'Remplissage rapide client' : 'Quick-fill from Client'}</label>
              <SearchableSelect
                value=""
                allowClear={false}
                onChange={(id) => {
                  const cl = clients.find((c) => c.id === id);
                  if (cl) setForm({ ...form, companyName: cl.name });
                }}
                placeholder={fr ? '— Sélectionner client existant —' : '— Select existing client —'}
                searchPlaceholder={fr ? 'Rechercher…' : 'Search…'} emptyLabel={fr ? 'Aucun résultat' : 'No matches found'}
                options={clients.map((c) => ({ value: c.id, label: c.name }))}
              />
            </div>
          )}
          <div>
            <label className={fieldLabel}>{fr ? 'Entreprise *' : 'Company *'}</label>
            <input required className={fieldInput} value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Nom du contact *' : 'Contact name *'}</label>
            <input required className={fieldInput} value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Type de service *' : 'Service type *'}</label>
            <select className={fieldSelect} value={form.serviceType} onChange={(e) => setForm({ ...form, serviceType: e.target.value })}>
              {SERVICE_TYPES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Téléphone' : 'Phone'}</label>
            <input className={fieldInput} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Courriel' : 'Email'}</label>
            <input type="email" className={fieldInput} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Date demandée *' : 'Requested date *'}</label>
            <input type="date" required className={fieldInput} value={form.requestedDate} onChange={(e) => setForm({ ...form, requestedDate: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Heure' : 'Time'}</label>
            <input type="time" className={fieldInput} value={form.requestedTime} onChange={(e) => setForm({ ...form, requestedTime: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Lieu / Chantier * (recherche Google)' : 'Location / Site * (Google Search)'}</label>
            <LocationSearchInput
              required
              value={form.location}
              googleMapsUrl={form.googleMapsUrl}
              onChange={(val) => setForm({ ...form, location: val })}
              onSelectPlace={(p) => setForm((prev) => ({ ...prev, location: p.address || prev.location, googleMapsUrl: p.googleMapsUrl || prev.googleMapsUrl }))}
              placeholder={fr ? 'Rechercher une adresse…' : 'Search site address…'}
              className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/50 py-2 text-xs text-[var(--text)] placeholder:text-[var(--text-muted)] focus:bg-[var(--surface)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20 focus:border-[var(--primary)] transition"
            />
          </div>
          <div className="sm:col-span-3">
            <label className={fieldLabel}>Google Maps URL</label>
            <input type="url" className={fieldInput} value={form.googleMapsUrl} onChange={(e) => setForm({ ...form, googleMapsUrl: e.target.value })} placeholder="https://maps.google.com/..." />
          </div>
          <div className="sm:col-span-3">
            <label className={fieldLabel}>{fr ? 'Détails & instructions' : 'Details & instructions'}</label>
            <textarea className={fieldInput} rows={2} value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} />
          </div>
          <div className="sm:col-span-3 flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
            <button type="button" onClick={() => setFormOpen(false)} className={secondaryBtn}>{fr ? 'Annuler' : 'Cancel'}</button>
            <button type="submit" className={primaryBtn}>{fr ? 'Envoyer la demande' : 'Submit Request'}</button>
          </div>
        </form>
      </CollapsibleFormPanel>

      {toast && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-800">{toast}</div>}
      {error && <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs text-red-700">{error}</div>}

      <SearchFilterBar
        query={reqSearchQ}
        onQueryChange={setReqSearchQ}
        placeholder={fr ? 'Rechercher client, lieu, service…' : 'Search client, location, service…'}
        category={statusFilter}
        onCategoryChange={setStatusFilter}
        categories={[
          { value: '', label: fr ? 'Tous les statuts' : 'All statuses' },
          { value: 'new', label: 'new' },
          { value: 'reviewed', label: 'reviewed' },
          { value: 'converted', label: 'converted' },
          { value: 'closed', label: 'closed' },
        ]}
        countLabel={`${filtered.filter((item) => !reqSearchQ.trim() || `${item.companyName} ${item.contactName} ${item.serviceType} ${item.location}`.toLowerCase().includes(reqSearchQ.toLowerCase())).length} ${fr ? 'demandes' : 'requests'}`}
      />

      {initialLoading ? (
        <DataLoadingCard label={fr ? 'Chargement des demandes…' : 'Loading client requests…'} />
      ) : (
      <div className="space-y-3">
        {filtered
          .filter((item) => !reqSearchQ.trim() || `${item.companyName} ${item.contactName} ${item.serviceType} ${item.location}`.toLowerCase().includes(reqSearchQ.toLowerCase()))
          .map((item) => {
          const curNotes = notesById[item.id] ?? { availabilityNote: item.availabilityNote ?? '', dispatcherResponse: item.dispatcherResponse ?? '' };
          return (
            <article key={item.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs space-y-3 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="text-sm">{item.companyName} · {item.serviceType}</strong>
                  <div className="text-[var(--text-muted)]">{item.contactName} · {item.requestedDate.slice(0, 10)} {item.requestedTime ?? ''} · {item.location}</div>
                </div>
                <StatusBadge status={(item.status ?? 'new').toUpperCase()} locale={locale} />
              </div>
              {item.details && <p className="text-[var(--text-muted)]">{item.details}</p>}
              {staff && (
                <div className="grid sm:grid-cols-2 gap-2.5 pt-2.5 border-t border-[var(--border)]">
                  <input className={fieldInput} placeholder={fr ? 'Note de disponibilité' : 'Availability note'} value={curNotes.availabilityNote} onChange={(e) => setNotesById({ ...notesById, [item.id]: { ...curNotes, availabilityNote: e.target.value } })} />
                  <input className={fieldInput} placeholder={fr ? 'Réponse du répartiteur' : 'Dispatcher response'} value={curNotes.dispatcherResponse} onChange={(e) => setNotesById({ ...notesById, [item.id]: { ...curNotes, dispatcherResponse: e.target.value } })} />
                  <div className="sm:col-span-2 flex flex-wrap gap-2">
                    <button type="button" className={secondaryBtn} onClick={() => void updateReq(item)}>{fr ? 'Sauver notes' : 'Save Notes'}</button>
                    {item.status === 'new' && <button type="button" className={primaryBtn} onClick={() => void updateReq(item, 'reviewed')}>{fr ? 'Marquer révisée' : 'Mark Reviewed'}</button>}
                    {['new', 'reviewed'].includes(item.status) && (
                      <button type="button" className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer" onClick={() => void convertToJob(item)}>
                        {fr ? 'Convertir en travail' : 'Convert to Job'}
                      </button>
                    )}
                    {item.status === 'reviewed' && <button type="button" className="px-3 py-2 rounded-xl border border-red-300 text-red-600 cursor-pointer" onClick={() => void updateReq(item, 'closed')}>{fr ? 'Fermer' : 'Close'}</button>}
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
      )}
    </div>
    )}
    </div>
  );
}

// ── 2. Bills Management — Job / Gas / Other (§8) ───────────────────────────
interface BillItem {
  jobBillMode?: string | null;
  customBillType?: string | null;
  id: string;
  billDate: string;
  vendor: string | null;
  billNumber: string | null;
  billType: string;
  amount: string | null;
  litres: string | null;
  quantityValue: string | null;
  quantityUnit: string | null;
  entryDate: string | null;
  supplierInvoiceDate: string | null;
  supplierInvoiceNumber: string | null;
  supplierName: string | null;
  customerName: string | null;
  workTime: string | null;
  workPlace: string | null;
  jobNumberRef: string | null;
  productComment: string | null;
  rate: string | null;
  customerInvoiceNumber: string | null;
  customerInvoiceDate: string | null;
  notes: string | null;
  /** Partner work record (fleet partners on): the partner who did the job; their vehicles/drivers are not tracked. */
  partnerName?: string | null;
  status: string;
  rejectionReason: string | null;
  filePath: string | null;
  attachments?: Array<{ id: string; originalName: string; mimeType: string; fileSize: number; createdAt: string }>;
  driverId: string | null;
  jobId: string | null;
  driver: { id: string; fullName: string } | null;
  job: { id: string; jobNumber: string; title: string | null; serviceDate: string } | null;
  vehicle: { id: string; unitNumber: string; plate: string } | null;
  createdAt: string;
  updatedAt: string;
  wasEdited: boolean;
}

export function BillsPage({ category }: { category: 'job' | 'gas' | 'other' }) {
  const { accessToken, locale, currency } = useAuthStore();
  const fr = locale === 'fr-CA';
  const [items, setItems] = useState<BillItem[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [jobs, setJobs] = useState<Array<{ id: string; jobNumber: string; title: string | null; clientNameSnapshot?: string | null; client?: { name?: string | null } | null; startTime?: string | null; endTime?: string | null; location?: string | null; jobType?: string | null; materialText?: string | null; assignedDriverId?: string | null; assignedVehicleId?: string | null; agreedRate?: string | number | null; workHours?: string | number | null }>>([]);
  const [drivers, setDrivers] = useState<Array<{ id: string; fullName: string }>>([]);
  const [trucks, setTrucks] = useState<Array<{ id: string; unitNumber: string; plate: string; cardHint?: string | null; ownershipType?: string | null; businessPartnerName?: string | null }>>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [billCatFilter, setBillCatFilter] = useState('');
  const [billDriverFilter, setBillDriverFilter] = useState('');
  const [billJobFilter, setBillJobFilter] = useState('');
  const [billStatusFilter, setBillStatusFilter] = useState('');
  const [billFrom, setBillFrom] = useState('');
  const [billTo, setBillTo] = useState('');
  const companySlug = useAuthStore((s) => s.user?.activeCompany?.slug ?? 'company');
  const fleetPartners = useFleetPartners(accessToken);
  const [jobView, setJobView] = useState<'sheet' | 'list'>('sheet');
  const [downloading, setDownloading] = useState(false);
  const [taxes, setTaxes] = useState<JobBillTaxState | null>(null);
  const [taxDialogOpen, setTaxDialogOpen] = useState(false);
  useEffect(() => {
    if (!accessToken || category !== 'job') return;
    apiFetch<JobBillTaxState>('/api/v1/bills/tax-settings', { token: accessToken }).then(setTaxes).catch(() => setTaxes(null));
  }, [accessToken, category]);
  /** Values the form filled in automatically; a field still equal to its entry here is "auto". */
  const autoFilled = useRef<Record<string, string>>({});

  /**
   * Re-run the auto-fill after a change: job → client/time/place/job #/product/driver/truck/hours,
   * driver → SUPPLIER ("DRIVER - NAME"), job/client/mode → Taux/H. Only empty or still-auto fields change.
   */
  function withAutofill(next: typeof form): typeof form {
    let out = next;
    const job = jobs.find((j) => j.id === out.jobId) ?? null;
    if (job) {
      const fromJob = suggestFromJob(job, out.jobBillMode);
      out = applySuggestions(out, category === 'job' ? fromJob : { driverId: fromJob.driverId ?? null, vehicleId: fromJob.vehicleId ?? null }, autoFilled.current);
    }
    if (category === 'job') {
      const driver = drivers.find((d) => d.id === out.driverId);
      const truck = trucks.find((t) => t.id === out.vehicleId);
      const supplier = supplierFor({ truck, driverName: driver?.fullName, partners: fleetPartners });
      out = applySuggestions(out, {
        // SUPPLIER from the dispatched truck/driver; the general Vendor field follows it.
        supplierName: supplier,
        vendor: supplier,
        // INVOICE NO. "DRIVER" for driver work; INVOICE DATE = last day of the bill's month.
        supplierInvoiceNumber: invoiceNumberFor(supplier, driver?.fullName),
        supplierInvoiceDate: endOfMonth(out.billDate),
        rate: suggestRate({ job, customer: out.customerName, mode: out.jobBillMode, bills: items }),
      }, autoFilled.current);
    }
    return out;
  }
  const isAuto = (key: string) => {
    const value = String((form as Record<string, unknown>)[key] ?? '');
    return value !== '' && autoFilled.current[key] === value;
  };
  const autoTag = (key: string) => isAuto(key)
    ? <span className="ml-1 rounded bg-emerald-100 px-1 py-px text-[9px] font-semibold uppercase tracking-wide text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200" title={fr ? 'Rempli automatiquement — modifiable' : 'Filled automatically — you can change it'}>auto</span>
    : null;

  /** Save one edited spreadsheet cell; the row updates in place (keeps filters, search and scroll). */
  /** Delete a spreadsheet row — asks twice, then removes the bill and its receipt files. */
  async function deleteBillRow(billId: string) {
    if (!accessToken) return;
    const bill = items.find((b) => b.id === billId);
    const label = [bill?.billDate?.slice(0, 10), bill?.customerName || bill?.vendor, bill?.billNumber ? `#${bill.billNumber}` : null, bill?.job?.jobNumber]
      .filter(Boolean).join(' · ') || billId;
    const first = await appConfirm({
      title: fr ? 'Supprimer cette facture ?' : 'Delete this bill?',
      message: fr ? `La ligne suivante sera retirée de la feuille de facturation :\n${label}` : `This row will be removed from the billing spreadsheet:\n${label}`,
      tone: 'danger',
      confirmLabel: fr ? 'Continuer' : 'Continue',
      cancelLabel: fr ? 'Annuler' : 'Cancel',
    });
    if (!first) return;
    const second = await appConfirm({
      title: fr ? 'Êtes-vous vraiment sûr ?' : 'Are you absolutely sure?',
      message: fr
        ? `Cette action est définitive : la facture ${label} et ses reçus seront supprimés et ne pourront pas être récupérés.`
        : `This can’t be undone: bill ${label} and its receipt files will be permanently deleted.`,
      tone: 'danger',
      confirmLabel: fr ? 'Oui, supprimer définitivement' : 'Yes, delete permanently',
      cancelLabel: fr ? 'Non, garder' : 'No, keep it',
    });
    if (!second) return;
    try {
      await apiFetch(`/api/v1/bills/${billId}`, { method: 'DELETE', token: accessToken });
      setItems((prev) => prev.filter((b) => b.id !== billId));
      setError(fr ? `Facture supprimée : ${label}` : `Bill deleted: ${label}`);
    } catch (x) {
      setError(x instanceof ApiClientError ? `${x.code}: ${x.messageKey}` : (fr ? 'Suppression impossible.' : 'Could not delete the bill.'));
    }
  }

  async function updateBillCell(billId: string, patch: JobBillPatch) {
    if (!accessToken) throw new Error(fr ? 'Session expirée' : 'Session expired');
    try {
      const updated = await apiFetch<Partial<BillItem>>(`/api/v1/bills/${billId}`, {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify(patch),
      });
      setItems((prev) => prev.map((b) => (b.id === billId
        ? { ...b, ...updated, driver: b.driver, job: b.job, vehicle: b.vehicle, wasEdited: true }
        : b)));
    } catch (x) {
      throw new Error(x instanceof ApiClientError ? `${x.code}: ${x.messageKey}` : (fr ? 'Non enregistré' : 'Not saved'));
    }
  }

  /** Download the .xlsx with exactly the filters shown on screen (server-side, not capped at the 500 rows listed). */
  async function downloadSpreadsheet() {
    if (!accessToken) return;
    setError('');
    setDownloading(true);
    try {
      const params = new URLSearchParams();
      if (billFrom) params.set('from', billFrom);
      if (billTo) params.set('to', billTo);
      if (billDriverFilter) params.set('driverId', billDriverFilter);
      if (billJobFilter) params.set('jobId', billJobFilter);
      if (billStatusFilter) params.set('status', billStatusFilter);
      if (billCatFilter) params.set('billType', billCatFilter);
      if (searchQ.trim()) params.set('q', searchQ.trim());
      const response = await fetch(`${apiBase}/api/v1/bills/export.xlsx?${params}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!response.ok) throw new Error(fr ? 'Échec du téléchargement Excel.' : 'Excel download failed.');
      const url = URL.createObjectURL(await response.blob());
      const range = [billFrom, billTo].filter(Boolean).join('_to_');
      const link = document.createElement('a');
      link.href = url;
      link.download = `${companySlug}-job-bills${range ? `-${range}` : ''}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : 'Excel download failed');
    } finally {
      setDownloading(false);
    }
  }
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [docPreview, setDocPreview] = useState<{
    bill: BillItem;
    attachmentIndex: number;
    url: string | null;
    mime: string;
    loading: boolean;
    error?: string;
  } | null>(null);
  const [form, setForm] = useState({
    jobId: '',
    driverId: '',
    vehicleId: '',
    billType: category === 'job' ? 'by_hour' : category === 'gas' ? 'gas' : 'toll',
    jobBillMode: category === 'job' ? 'by_hour' : '',
    billNumber: '',
    billDate: new Date().toISOString().slice(0, 10),
    vendor: '',
    amount: '',
    quantityValue: '',
    quantityUnit: category === 'job' ? 'hours' : '',
    litres: '',
    cardType: 'SuperPass',
    cardNumber: '',
    paidBridge: false,
    notes: '',
    entryDate: new Date().toISOString().slice(0, 10),
    supplierInvoiceDate: '',
    supplierInvoiceNumber: '',
    supplierName: '',
    customerName: '',
    workTime: '',
    workPlace: '',
    jobNumberRef: '',
    productComment: '',
    rate: '',
    customerInvoiceNumber: '',
    customerInvoiceDate: '',
  });

  const load = () => {
    if (!accessToken) return;
    void Promise.all([
      apiFetch<{ items: BillItem[] }>(`/api/v1/bills?category=${category}`, { token: accessToken }),
      apiFetch<{ items: typeof jobs }>('/api/v1/jobs', { token: accessToken }),
      apiFetch<{ items: typeof drivers }>('/api/v1/drivers', { token: accessToken }),
      apiFetch<{ items: typeof trucks }>('/api/v1/trucks', { token: accessToken }),
    ])
      .then(([b, j, d, t]) => {
        setItems(b.items);
        setJobs(j.items);
        setDrivers(d.items);
        setTrucks(t.items);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setInitialLoading(false));
  };
  useEffect(() => {
    setForm((f) => {
      const next = {
        ...f,
        billType: category === 'job' ? 'by_hour' : category === 'gas' ? 'gas' : 'toll',
        jobBillMode: category === 'job' ? 'by_hour' : '',
        quantityUnit: category === 'job' ? 'hours' : '',
      };
      // INVOICE DATE starts at the end of the bill date's month (still editable, tagged "auto").
      return category === 'job' ? applySuggestions(next, { supplierInvoiceDate: endOfMonth(next.billDate) }, autoFilled.current) : next;
    });
    load();
  }, [accessToken, category]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setError('');
    const nullable = (v: string) => v || null;
    try {
      const created = await apiFetch<{ id: string }>('/api/v1/bills', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          receiptCategory: category,
          billType: form.billType,
          jobBillMode: category === 'job' ? form.jobBillMode : null,
          jobId: nullable(form.jobId),
          driverId: nullable(form.driverId),
          vehicleId: nullable(form.vehicleId),
          billNumber: nullable(form.billNumber),
          billDate: form.billDate,
          vendor: nullable(form.vendor),
          amount: nullable(form.amount),
          quantityValue: nullable(form.quantityValue),
          quantityUnit: nullable(form.quantityUnit),
          litres: nullable(form.litres),
          cardType: category === 'gas' ? nullable(form.cardType) : null,
          cardNumber: category === 'gas' ? nullable(form.cardNumber) : null,
          paidBridge: category === 'other' ? form.paidBridge : false,
          notes: nullable(form.notes),
          entryDate: category === 'job' ? nullable(form.entryDate) : null,
          supplierInvoiceDate: category === 'job' ? nullable(form.supplierInvoiceDate) : null,
          supplierInvoiceNumber: category === 'job' ? nullable(form.supplierInvoiceNumber) : null,
          supplierName: category === 'job' ? nullable(form.supplierName) : null,
          customerName: category === 'job' ? nullable(form.customerName) : null,
          workTime: category === 'job' ? nullable(form.workTime) : null,
          workPlace: category === 'job' ? nullable(form.workPlace) : null,
          jobNumberRef: category === 'job' ? nullable(form.jobNumberRef) : null,
          productComment: category === 'job' ? nullable(form.productComment) : null,
          rate: category === 'job' ? nullable(form.rate) : null,
          customerInvoiceNumber: category === 'job' ? nullable(form.customerInvoiceNumber) : null,
          customerInvoiceDate: category === 'job' ? nullable(form.customerInvoiceDate) : null,
        }),
      });
      if (file) {
        const fd = new FormData();
        fd.append('file', await optimizeUpload(file));
        await fetch(`${apiBase}/api/v1/bills/${created.id}/upload`, {
          method: 'POST',
          credentials: 'include',
          headers: { Authorization: `Bearer ${accessToken}` },
          body: fd,
        });
        setFile(null);
      }
      setFormOpen(false);
      load();
    } catch (x) {
      setError(x instanceof Error ? x.message : 'Save failed');
    }
  }

  function closePreview() {
    setDocPreview((cur) => {
      if (cur?.url) URL.revokeObjectURL(cur.url);
      return null;
    });
  }

  useEffect(() => {
    if (!docPreview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePreview();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [Boolean(docPreview)]);

  async function viewReceipt(bill: BillItem, attachmentIndex = 0) {
    if (!accessToken) return;
    setDocPreview((cur) => {
      if (cur?.url) URL.revokeObjectURL(cur.url);
      return { bill, attachmentIndex, url: null, mime: '', loading: true };
    });
    try {
      const attachment = bill.attachments?.[attachmentIndex];
      const endpoint = attachment
        ? `/api/v1/bills/${bill.id}/attachments/${attachment.id}/file`
        : `/api/v1/bills/${bill.id}/file`;
      const res = await fetch(`${apiBase}${endpoint}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) {
        setDocPreview({ bill, attachmentIndex, url: null, mime: '', loading: false, error: fr ? 'Impossible de charger le document.' : 'Could not load document.' });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setDocPreview({ bill, attachmentIndex, url, mime: blob.type || res.headers.get('content-type') || '', loading: false });
    } catch {
      setDocPreview({ bill, attachmentIndex, url: null, mime: '', loading: false, error: fr ? 'Erreur réseau lors du chargement.' : 'Network error loading document.' });
    }
  }

  const totalAmount = items.reduce((s, b) => s + Number(b.amount ?? 0), 0);
  const totalLitres = items.reduce((s, b) => s + Number(b.litres ?? 0), 0);
  const withReceiptCount = items.filter((b) => Boolean(b.filePath)).length;
  const filtered = items.filter((b) => {
    if (billCatFilter === 'with_doc' && !b.filePath) return false;
    if (billCatFilter === 'no_doc' && b.filePath) return false;
    if (billCatFilter === 'partner_work' && !b.partnerName) return false;
    if (billCatFilter === 'own_fleet' && b.partnerName) return false;
    if (billCatFilter && !['with_doc', 'no_doc', 'partner_work', 'own_fleet'].includes(billCatFilter) && b.billType !== billCatFilter) return false;
    if (billDriverFilter && b.driverId !== billDriverFilter) return false;
    if (billJobFilter && b.jobId !== billJobFilter) return false;
    if (billStatusFilter && b.status !== billStatusFilter) return false;
    if (billFrom && b.billDate.slice(0, 10) < billFrom) return false;
    if (billTo && b.billDate.slice(0, 10) > billTo) return false;
    const q = searchQ.trim().toLowerCase();
    if (!q) return true;
    return `${b.billDate} ${b.billType} ${b.vendor ?? ''} ${b.billNumber ?? ''} ${b.amount ?? ''} ${b.driver?.fullName ?? ''} ${b.job?.jobNumber ?? ''} ${b.job?.title ?? ''} ${b.supplierName ?? ''} ${b.customerName ?? ''} ${b.workPlace ?? ''} ${b.jobNumberRef ?? ''} ${b.productComment ?? ''} ${b.supplierInvoiceNumber ?? ''} ${b.customerInvoiceNumber ?? ''} ${b.notes ?? ''} ${b.partnerName ?? ''}`.toLowerCase().includes(q);
  });
  const groupedBills = Array.from(filtered.reduce((groups, bill) => {
    const key = bill.driver?.fullName ?? (fr ? 'Sans chauffeur' : 'Unassigned driver');
    const group = groups.get(key) ?? [];
    group.push(bill);
    groups.set(key, group);
    return groups;
  }, new Map<string, BillItem[]>()).entries())
    .map(([name, bills]) => [name, [...bills].sort((a, b) => b.billDate.localeCompare(a.billDate))] as [string, BillItem[]])
    .sort((a, b) => a[0].localeCompare(b[0]));
  const [dayBreakdownOpen, setDayBreakdownOpen] = useState<Record<string, boolean>>({});
  const billTotals = (bills: BillItem[]) => ({
    count: bills.length,
    amount: bills.reduce((sum, b) => sum + Number(b.amount ?? 0), 0),
    litres: bills.reduce((sum, b) => sum + Number(b.litres ?? 0), 0),
    quantity: bills.reduce((sum, b) => sum + Number(b.quantityValue ?? 0), 0),
  });
  const billsByDay = (bills: BillItem[]) => Array.from(bills.reduce((days, b) => {
    const day = b.billDate.slice(0, 10);
    days.set(day, [...(days.get(day) ?? []), b]);
    return days;
  }, new Map<string, BillItem[]>()).entries()).map(([day, dayBills]) => ({ day, ...billTotals(dayBills) }));
  const totalsLabel = (t: ReturnType<typeof billTotals>) => [
    `${t.count} ${fr ? 'facture(s)' : 'bill(s)'}`,
    t.amount > 0 ? formatMoney(String(t.amount.toFixed(2)), currency) : null,
    t.litres > 0 ? `${t.litres.toFixed(1)} L` : null,
    t.quantity > 0 ? `${t.quantity.toFixed(2)} ${fr ? 'qté' : 'qty'}` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <PageHeader
        title={category === 'job' ? (fr ? 'Factures de travail' : 'Job Bills') : category === 'gas' ? (fr ? 'Factures de carburant' : 'Gas Bills') : fr ? 'Autres factures' : 'Other Bills'}
        subtitle={fr ? 'Registre des factures et pièces jointes (reçus consultables en aperçu).' : 'Recorded bills with instant in-app receipt document viewer.'}
        actionLabel={fr ? 'Nouvelle facture' : 'Record Bill'}
        formOpen={formOpen}
        onToggleForm={() => setFormOpen((v) => !v)}
      />

      <KpiStrip
        items={[
          { label: fr ? 'Total dossiers' : 'Total Records', value: items.length },
          { label: fr ? 'Avec reçu' : 'With Document', value: withReceiptCount },
          category === 'gas'
            ? { label: fr ? 'Total litres' : 'Total Litres', value: `${totalLitres.toFixed(1)} L` }
            : { label: fr ? 'Dernière date' : 'Latest Record', value: items[0]?.billDate?.slice(0, 10) ?? '—' },
          { label: fr ? 'Montant total' : 'Total Amount', value: formatMoney(totalAmount, currency) },
        ]}
      />

      <CollapsibleFormPanel
        open={formOpen}
        title={fr ? 'Enregistrer une facture' : 'Record New Bill'}
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={submit} className="grid gap-3.5 sm:grid-cols-4">
          <div>
            <label className={fieldLabel}>{fr ? 'Travail' : 'Job'}</label>
            <SearchableSelect value={form.jobId} placeholder="—" searchPlaceholder={fr ? 'Rechercher…' : 'Search…'} emptyLabel={fr ? 'Aucun résultat' : 'No matches found'} onChange={(jobId) => {
              const job = jobs.find((item) => item.id === jobId);
              setForm(withAutofill({ ...form, jobId: job ? jobId : '' }));
            }}
              options={jobs.map((j) => ({ value: j.id, label: j.jobNumber, sublabel: j.title ?? undefined }))} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Chauffeur' : 'Driver'}{autoTag('driverId')}</label>
            <SearchableSelect value={form.driverId} placeholder="—" searchPlaceholder={fr ? 'Rechercher…' : 'Search…'} emptyLabel={fr ? 'Aucun résultat' : 'No matches found'} onChange={(driverId) => setForm(withAutofill({ ...form, driverId }))}
              options={drivers.map((d) => ({ value: d.id, label: d.fullName }))} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Véhicule' : 'Vehicle'}{autoTag('vehicleId')}</label>
            <SearchableSelect value={form.vehicleId} placeholder="—" searchPlaceholder={fr ? 'Rechercher…' : 'Search…'} emptyLabel={fr ? 'Aucun résultat' : 'No matches found'} onChange={(vehicleId) => {
              const vehicle = trucks.find((truck) => truck.id === vehicleId);
              // Gas bills: prefill the truck's saved fuel card; the fields stay editable below.
              const card = category === 'gas' ? parseFuelCardHint(vehicle?.cardHint) : null;
              setForm(withAutofill({ ...form, vehicleId, ...(card ?? {}) }));
            }}
              options={trucks.map((t) => ({ value: t.id, label: t.unitNumber, sublabel: t.plate }))} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Date *' : 'Bill Date *'}</label>
            <input type="date" required className={fieldInput} value={form.billDate} onChange={(e) => setForm(withAutofill({ ...form, billDate: e.target.value }))} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? '# Facture' : 'Bill #'}</label>
            <input className={fieldInput} value={form.billNumber} onChange={(e) => setForm({ ...form, billNumber: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Fournisseur / Client' : 'Vendor / Client'}{autoTag('vendor')}</label>
            <input className={fieldInput} value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? `Montant (${currency})` : `Amount (${currency})`}</label>
            <input className={fieldInput} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" />
          </div>
          {category === 'job' && (
            <>
              <div><label className={fieldLabel}>{fr ? 'Date d’entrée' : 'Date of Entry'}</label><input type="date" className={fieldInput} value={form.entryDate} onChange={(e) => setForm({ ...form, entryDate: e.target.value })} /></div>
              <div><label className={fieldLabel}>{fr ? 'Date facture fournisseur' : 'Supplier Invoice Date'}{autoTag('supplierInvoiceDate')}</label><input type="date" className={fieldInput} value={form.supplierInvoiceDate} onChange={(e) => setForm({ ...form, supplierInvoiceDate: e.target.value })} /></div>
              <div><label className={fieldLabel}>{fr ? 'No facture fournisseur' : 'Supplier Invoice No.'}{autoTag('supplierInvoiceNumber')}</label><input className={fieldInput} value={form.supplierInvoiceNumber} onChange={(e) => setForm({ ...form, supplierInvoiceNumber: e.target.value })} /></div>
              <div><label className={fieldLabel}>{fr ? 'Fournisseur' : 'Supplier'}{autoTag('supplierName')}</label><input className={fieldInput} value={form.supplierName} onChange={(e) => setForm({ ...form, supplierName: e.target.value })} /></div>
              <div><label className={fieldLabel}>{fr ? 'Client' : 'Client'}{autoTag('customerName')}</label><input className={fieldInput} value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} onBlur={() => setForm((f) => withAutofill(f))} /></div>
              <div><label className={fieldLabel}>{fr ? 'Heures (de - à)' : 'Time'}{autoTag('workTime')}</label><input className={fieldInput} placeholder="7:00 - 15:00" value={form.workTime} onChange={(e) => setForm({ ...form, workTime: e.target.value })} /></div>
              <div><label className={fieldLabel}>{fr ? 'Lieu' : 'Place'}{autoTag('workPlace')}</label><input className={fieldInput} value={form.workPlace} onChange={(e) => setForm({ ...form, workPlace: e.target.value })} /></div>
              <div><label className={fieldLabel}>{fr ? 'No de travail' : 'Job Num.'}{autoTag('jobNumberRef')}</label><input className={fieldInput} value={form.jobNumberRef} onChange={(e) => setForm({ ...form, jobNumberRef: e.target.value })} /></div>
              <div><label className={fieldLabel}>{fr ? 'Produit / commentaire' : 'Product / Comment'}{autoTag('productComment')}</label><input className={fieldInput} value={form.productComment} onChange={(e) => setForm({ ...form, productComment: e.target.value })} /></div>
              <div>
                <label className={fieldLabel}>Mode</label>
                <select className={fieldSelect} value={form.jobBillMode} onChange={(e) => setForm(withAutofill({ ...form, jobBillMode: e.target.value, billType: e.target.value, quantityUnit: e.target.value === 'by_hour' ? 'hours' : e.target.value === 'by_ton' ? 'tons' : 'voyages' }))}>
                  <option value="by_hour">By Hour</option>
                  <option value="by_ton">By Ton</option>
                  <option value="voyage">A Voyage</option>
                </select>
              </div>
              <div>
                <label className={fieldLabel}>{fr ? 'Quantité' : 'Quantity'}{autoTag('quantityValue')}</label>
                <input className={fieldInput} value={form.quantityValue} onChange={(e) => setForm({ ...form, quantityValue: e.target.value })} />
              </div>
              <div><label className={fieldLabel}>{fr ? 'Taux' : 'Rate / Taux'}{autoTag('rate')}</label><input className={fieldInput} inputMode="decimal" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} /></div>
              <div><label className={fieldLabel}>{fr ? 'No facture client' : 'Customer Invoice Number'}</label><input className={fieldInput} value={form.customerInvoiceNumber} onChange={(e) => setForm({ ...form, customerInvoiceNumber: e.target.value })} /></div>
              <div><label className={fieldLabel}>{fr ? 'Date facture client' : 'Customer Invoice Date'}</label><input type="date" className={fieldInput} value={form.customerInvoiceDate} onChange={(e) => setForm({ ...form, customerInvoiceDate: e.target.value })} /></div>
            </>
          )}
          {category === 'gas' && (
            <>
              <div>
                <label className={fieldLabel}>Litres</label>
                <input className={fieldInput} value={form.litres} onChange={(e) => setForm({ ...form, litres: e.target.value })} />
              </div>
              <div>
                <label className={fieldLabel}>{fr ? 'Carte' : 'Card Type'}</label>
                <select className={fieldSelect} value={form.cardType} onChange={(e) => setForm({ ...form, cardType: e.target.value })}>
                  {['SuperPass', 'PETRO', 'AMEX', 'VISA', 'TD VISA', 'MasterCard', 'Cash', 'Other'].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className={fieldLabel}>{fr ? '# Carte' : 'Card #'}</label>
                <input className={fieldInput} value={form.cardNumber} onChange={(e) => setForm({ ...form, cardNumber: e.target.value })} />
              </div>
            </>
          )}
          {category === 'other' && (
            <>
              <div>
                <label className={fieldLabel}>Type</label>
                <select className={fieldSelect} value={form.billType} onChange={(e) => setForm({ ...form, billType: e.target.value })}>
                  <option value="toll">Pont / Péage</option>
                  <option value="parking">Parking</option>
                  <option value="repair">Repair</option>
                  <option value="material">Material</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <label className="flex items-center gap-2 pt-5 text-xs">
                <input type="checkbox" checked={form.paidBridge} onChange={(e) => setForm({ ...form, paidBridge: e.target.checked })} />
                <span>Pont / Péage</span>
              </label>
            </>
          )}
          <div className="sm:col-span-2">
            <label className={fieldLabel}>{fr ? 'Reçu (Image/PDF)' : 'Receipt (Image/PDF)'}</label>
            <FileUploadPicker
              file={file}
              onChange={setFile}
              placeholder={fr ? 'Téléverser un reçu (Image ou PDF)' : 'Upload Receipt (Image or PDF)'}
              hint={fr ? 'PNG, JPG, PDF · max 12 Mo' : 'PNG, JPG, PDF · max 12 MB'}
            />
          </div>
          <div className="sm:col-span-4 flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
            <button type="button" onClick={() => setFormOpen(false)} className={secondaryBtn}>{fr ? 'Annuler' : 'Cancel'}</button>
            <button type="submit" className={primaryBtn}>{fr ? 'Enregistrer la facture' : 'Save Bill'}</button>
          </div>
        </form>
      </CollapsibleFormPanel>

      {error && <p className="text-xs text-red-600">{error}</p>}

      <SearchFilterBar
        query={searchQ}
        onQueryChange={setSearchQ}
        placeholder={fr ? 'Rechercher par fournisseur, #, date, montant…' : 'Search vendor, bill #, date, amount…'}
        category={billCatFilter}
        onCategoryChange={setBillCatFilter}
        categories={[
          { value: '', label: fr ? 'Toutes catégories' : 'All categories' },
          { value: 'with_doc', label: fr ? 'Avec document' : 'With Document' },
          { value: 'no_doc', label: fr ? 'Sans document' : 'No Document' },
          ...(category === 'job' && fleetPartners.enabled
            ? [
                { value: 'partner_work', label: fr ? 'Travaux des partenaires' : 'Partner work' },
                { value: 'own_fleet', label: fr ? 'Notre flotte seulement' : 'Our own fleet only' },
              ]
            : []),
          ...Array.from(new Set(items.map((b) => b.billType))).map((t) => ({ value: t, label: t })),
        ]}
        countLabel={`${filtered.length} ${fr ? 'dossiers' : 'records'}`}
      />
      <div className="grid sm:grid-cols-5 gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs">
        <SearchableSelect value={billDriverFilter} onChange={setBillDriverFilter} placeholder={fr ? 'Tous les chauffeurs' : 'All drivers'} searchPlaceholder={fr ? 'Rechercher…' : 'Search…'} emptyLabel={fr ? 'Aucun résultat' : 'No matches found'}
          options={drivers.map((driver) => ({ value: driver.id, label: driver.fullName }))} />
        <SearchableSelect value={billJobFilter} onChange={setBillJobFilter} placeholder={fr ? 'Tous les numéros de travail' : 'All job numbers'} searchPlaceholder={fr ? 'Rechercher un numéro de travail…' : 'Search job number…'} emptyLabel={fr ? 'Aucun numéro trouvé' : 'No job number found'}
          options={jobs.map((job) => ({ value: job.id, label: job.jobNumber, sublabel: job.title ?? undefined }))} />
        <select className={fieldSelect} value={billStatusFilter} onChange={(e) => setBillStatusFilter(e.target.value)}>
          <option value="">{fr ? 'Tous les statuts' : 'All statuses'}</option>
          {['submitted', 'approved', 'rejected'].map((status) => <option key={status} value={status}>{status}</option>)}
        </select>
        <input type="date" className={fieldInput} value={billFrom} onChange={(e) => setBillFrom(e.target.value)} aria-label="From date" />
        <input type="date" className={fieldInput} value={billTo} onChange={(e) => setBillTo(e.target.value)} aria-label="To date" />
      </div>

      {category === 'job' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold">{fr ? 'Feuille de facturation' : 'Billing spreadsheet'}</h2>
          </div>
          <div className="flex items-center gap-2 max-lg:flex-wrap">
            <div className="inline-flex rounded-lg border border-[var(--border)] p-0.5 text-xs" role="group" aria-label={fr ? 'Affichage' : 'View'}>
              {(['sheet', 'list'] as const).map((view) => (
                <button
                  key={view}
                  type="button"
                  aria-pressed={jobView === view}
                  onClick={() => setJobView(view)}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${jobView === view ? 'bg-[var(--primary)] text-white' : 'text-[var(--text-muted)]'}`}
                >
                  {view === 'sheet' ? (fr ? 'Tableur' : 'Spreadsheet') : (fr ? 'Par chauffeur' : 'By driver')}
                </button>
              ))}
            </div>
            {taxes && (
              <button
                type="button"
                onClick={() => setTaxDialogOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-semibold hover:bg-[var(--bg)] cursor-pointer"
                title={fr ? 'Déduction et taxes (TPS / TVQ)' : 'Deduction & taxes (GST / QST)'}
              >
                <Percent className="h-3.5 w-3.5" />
                {fr ? 'Déduction et taxes' : 'Deduction & taxes'}
                <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${taxes.enabled ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'}`}>
                  {taxes.enabled ? (fr ? 'Actif' : 'On') : (fr ? 'Inactif' : 'Off')}
                </span>
              </button>
            )}
            <button
              type="button"
              disabled={downloading}
              onClick={async () => {
                if (!accessToken) return;
                // Without a job filter this also adds rows for every completed job that has no bill yet.
                const okToRun = await appConfirm({
                  title: fr ? 'Remplir depuis la répartition ?' : 'Fill from dispatch?',
                  message: billJobFilter
                    ? (fr ? 'La facture de ce travail est complétée depuis la répartition (créée si elle n’existe pas). Rien de ce qui a été saisi n’est remplacé.' : 'This job’s bill is filled from dispatch (created if it doesn’t exist). Nothing anyone typed is replaced.')
                    : (fr ? 'Toutes les factures sont reliées à leur travail et leurs champs vides complétés. Chaque travail terminé sans facture reçoit une nouvelle ligne dans la feuille. Rien de ce qui a été saisi n’est remplacé.' : 'All bills are linked to their job and their empty fields filled. Every completed job without a bill gets a new row in the spreadsheet. Nothing anyone typed is replaced.'),
                  confirmLabel: fr ? 'Remplir' : 'Fill',
                  cancelLabel: fr ? 'Annuler' : 'Cancel',
                });
                if (!okToRun) return;
                try {
                  const r = await apiFetch<{ checked: number; filled: number; linked: number; created: number }>('/api/v1/bills/fill-from-dispatch', {
                    method: 'POST',
                    token: accessToken,
                    body: JSON.stringify(billJobFilter ? { jobIds: [billJobFilter] } : {}),
                  });
                  setError(fr
                    ? `Rempli depuis la répartition : ${r.created} facture(s) créée(s), ${r.filled} complétée(s), ${r.linked} reliée(s) à un travail.`
                    : `Filled from dispatch: ${r.created} bill(s) created, ${r.filled} completed, ${r.linked} linked to a job.`);
                  await load();
                } catch (x) {
                  setError(x instanceof ApiClientError ? `${x.code}: ${x.messageKey}` : 'Failed');
                }
              }}
              className={secondaryBtn}
              title={fr
                ? (billJobFilter ? 'Créer ou remplir la facture du travail sélectionné depuis sa répartition' : 'Créer les factures manquantes et compléter les champs depuis chaque répartition')
                : (billJobFilter ? 'Create or fill the selected job bill from its dispatch' : 'Create missing bills and fill fields from each dispatch')}
            >
              {fr ? 'Remplir depuis la répartition' : 'Fill from dispatch'}
            </button>
            <button type="button" onClick={() => void downloadSpreadsheet()} disabled={downloading} className={primaryBtn}>
              {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} {fr ? 'Télécharger Excel' : 'Download Excel'}
            </button>
          </div>
        </div>
      )}

      {initialLoading ? (
        <DataLoadingCard label={fr ? 'Chargement des factures…' : 'Loading bill records…'} />
      ) : category === 'job' && jobView === 'sheet' ? (
        <JobBillsSheetTable
          bills={filtered}
          fr={fr}
          currency={currency}
          onViewDocument={(billId) => { const bill = filtered.find((b) => b.id === billId); if (bill) void viewReceipt(bill); }}
          taxes={taxes}
          onUpdateBill={updateBillCell}
          onDeleteBill={deleteBillRow}
        />
      ) : (
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg)]/50 text-left text-[var(--text-muted)]">
                <th className="p-3 font-semibold">Date</th>
                <th className="p-3 font-semibold">{fr ? 'Travail / Camion' : 'Job / Truck'}</th>
                <th className="p-3 font-semibold">Type</th>
                <th className="p-3 font-semibold">{fr ? 'Fournisseur' : 'Vendor'}</th>
                <th className="p-3 font-semibold">#</th>
                <th className="p-3 font-semibold">{fr ? 'Montant / Qté' : 'Amount / Qty'}</th>
                <th className="p-3 font-semibold">Status</th>
                <th className="p-3 text-right font-semibold">{fr ? 'Document' : 'Document'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {groupedBills.map(([driverName, driverBills]) => (
                <Fragment key={driverName}>
                <tr className="bg-blue-50/70 dark:bg-blue-950/20">
                  <td colSpan={8} className="px-3 py-2 text-blue-800 dark:text-blue-300">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span><strong>{driverName}</strong> <span className="font-mono">· {totalsLabel(billTotals(driverBills))}</span></span>
                      <button type="button" onClick={() => setDayBreakdownOpen((open) => ({ ...open, [driverName]: !open[driverName] }))} className="text-[11px] font-semibold underline cursor-pointer">
                        {dayBreakdownOpen[driverName] ? (fr ? 'Masquer le détail par jour' : 'Hide day-by-day') : (fr ? 'Détail jour par jour' : 'Day-by-day totals')}
                      </button>
                    </div>
                    {dayBreakdownOpen[driverName] && (
                      <table className="mt-2 w-full max-w-xl text-[11px] font-mono">
                        <thead><tr className="text-left text-[var(--text-muted)]"><th className="py-1 pr-3">{fr ? 'Jour' : 'Day'}</th><th className="py-1 pr-3">{fr ? 'Factures' : 'Bills'}</th><th className="py-1 pr-3">{fr ? 'Montant' : 'Amount'}</th><th className="py-1 pr-3">{fr ? 'Litres' : 'Litres'}</th><th className="py-1">{fr ? 'Qté' : 'Qty'}</th></tr></thead>
                        <tbody>
                          {billsByDay(driverBills).map((d) => (
                            <tr key={d.day} className="border-t border-blue-200/60 dark:border-blue-900/40">
                              <td className="py-1 pr-3">{d.day}</td>
                              <td className="py-1 pr-3">{d.count}</td>
                              <td className="py-1 pr-3">{d.amount > 0 ? formatMoney(String(d.amount.toFixed(2)), currency) : '—'}</td>
                              <td className="py-1 pr-3">{d.litres > 0 ? `${d.litres.toFixed(1)} L` : '—'}</td>
                              <td className="py-1">{d.quantity > 0 ? d.quantity.toFixed(2) : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </td>
                </tr>
                {driverBills.map((item) => (
                <tr key={item.id} className="hover:bg-[var(--bg)]/40">
                  <td className="p-3 font-mono whitespace-nowrap">{item.billDate.slice(0, 10)}</td>
                  <td className="p-3"><div className="font-semibold">{item.job?.jobNumber ?? '—'}</div><div className="text-[10px] text-[var(--text-muted)]">{item.job?.title ?? ''}{item.vehicle ? ` · ${item.vehicle.unitNumber}` : ''}</div></td>
                  <td className="p-3">{item.billType}</td>
                  <td className="p-3">{item.vendor ?? '—'}</td>
                  <td className="p-3 font-mono">{item.billNumber ?? '—'}</td>
                  <td className="p-3 font-mono break-words">
                    {item.amount ? formatMoney(item.amount, currency) : '—'}
                    {item.litres ? ` · ${item.litres} L` : ''}
                    {item.quantityValue ? ` · ${item.quantityValue} ${item.quantityUnit ?? ''}` : ''}
                  </td>
                  <td className="p-3"><StatusBadge status={item.status.toUpperCase()} locale={locale} />{item.wasEdited && <div className="text-[10px] text-amber-700 mt-1">{fr ? 'Modifiée après soumission' : 'Edited after submission'}</div>}</td>
                  <td className="p-3 text-right whitespace-nowrap">
                    {item.filePath ? (
                      <button
                        type="button"
                        onClick={() => void viewReceipt(item)}
                        title={fr ? 'Voir document' : 'View Document'}
                        aria-label={fr ? 'Voir document' : 'View Document'}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold cursor-pointer shadow-2xs"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span className="hidden xl:inline">{fr ? 'Voir document' : 'View Document'}</span>
                      </button>
                    ) : (
                      <span className="text-[var(--text-muted)]">—</span>
                    )}
                  </td>
                </tr>
                ))}
                </Fragment>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-[var(--text-muted)]">
                    {fr ? 'Aucun dossier trouvé.' : 'No bill records found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {taxDialogOpen && taxes && accessToken && (
        <JobBillTaxSettingsDialog
          token={accessToken}
          fr={fr}
          currency={currency}
          value={taxes}
          onClose={() => setTaxDialogOpen(false)}
          onSaved={setTaxes}
        />
      )}

      {/* Document Viewer Popup Modal */}
      {docPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6"
          onClick={closePreview}
        >
          <div
            className="w-full max-w-3xl max-h-[90dvh] rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-3 bg-[var(--bg)]/60">
              <div className="min-w-0">
                <div className="text-sm font-bold truncate flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[#2563EB] shrink-0" />
                  <span>
                    {docPreview.bill.billNumber ? `#${docPreview.bill.billNumber}` : (fr ? 'Reçu' : 'Bill Receipt')}
                    {' · '}
                    {docPreview.bill.billDate.slice(0, 10)}
                    {docPreview.bill.amount ? ` · ${formatMoney(docPreview.bill.amount, currency)}` : ''}
                  </span>
                </div>
                {docPreview.bill.vendor && (
                  <div className="text-[11px] text-[var(--text-muted)] truncate">{docPreview.bill.vendor}</div>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {(docPreview.bill.attachments?.length ?? 0) > 1 && (
                  <div className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-1 py-0.5 text-xs font-semibold">
                    <button type="button" disabled={docPreview.attachmentIndex <= 0 || docPreview.loading}
                      onClick={() => void viewReceipt(docPreview.bill, docPreview.attachmentIndex - 1)}
                      aria-label={fr ? 'Fichier précédent' : 'Previous file'}
                      className="px-2 py-1 rounded-md hover:bg-[var(--bg)] disabled:opacity-40 cursor-pointer">‹</button>
                    <span className="tabular-nums">{docPreview.attachmentIndex + 1} / {docPreview.bill.attachments!.length}</span>
                    <button type="button" disabled={docPreview.attachmentIndex >= docPreview.bill.attachments!.length - 1 || docPreview.loading}
                      onClick={() => void viewReceipt(docPreview.bill, docPreview.attachmentIndex + 1)}
                      aria-label={fr ? 'Fichier suivant' : 'Next file'}
                      className="px-2 py-1 rounded-md hover:bg-[var(--bg)] disabled:opacity-40 cursor-pointer">›</button>
                  </div>
                )}
                {docPreview.url && (
                  <a
                    href={docPreview.url}
                    download={docPreview.bill.attachments?.[docPreview.attachmentIndex]?.originalName ?? `bill-${docPreview.bill.billNumber || docPreview.bill.id}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold hover:bg-[var(--bg)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{fr ? 'Télécharger' : 'Download'}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={closePreview}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>{fr ? 'Fermer' : 'Close'}</span>
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto p-3 sm:p-4 bg-slate-100/70 dark:bg-slate-950/40 flex items-center justify-center min-h-[260px]">
              {docPreview.loading ? (
                <div className="flex flex-col items-center gap-2 text-xs text-[var(--text-muted)] py-12">
                  <Loader2 className="h-6 w-6 animate-spin text-[#2563EB]" />
                  <span>{fr ? 'Chargement du document…' : 'Loading document…'}</span>
                </div>
              ) : docPreview.error ? (
                <div className="text-xs text-red-600 font-medium py-10">{docPreview.error}</div>
              ) : docPreview.url && docPreview.mime.startsWith('image/') ? (
                <img
                  src={docPreview.url}
                  alt={docPreview.bill.billNumber || 'Receipt'}
                  className="max-h-[72dvh] max-w-full rounded-xl object-contain shadow-sm bg-white"
                />
              ) : docPreview.url && docPreview.mime.includes('pdf') ? (
                <iframe
                  src={docPreview.url}
                  title="Bill Document PDF"
                  className="w-full h-[72dvh] rounded-xl border border-[var(--border)] bg-white"
                />
              ) : docPreview.url ? (
                <div className="text-center space-y-3 py-10">
                  <FileText className="h-10 w-10 mx-auto text-[var(--text-muted)]" />
                  <p className="text-xs text-[var(--text-muted)]">
                    {fr ? 'Aperçu direct non pris en charge pour ce format.' : 'Inline preview is not supported for this file format.'}
                  </p>
                  <a
                    href={docPreview.url}
                    target="_blank"
                    rel="noreferrer"
                    className={primaryBtn}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>{fr ? 'Ouvrir le fichier' : 'Open File'}</span>
                  </a>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── 3. Weekly Timesheets Staff Review (§7) ─────────────────────────────────
interface WeeklySheetRow {
  id: string;
  driverId: string;
  weekStart: string;
  weekEnd: string;
  status: string;
  totalNetWorkSec: number;
  totalTravelSec: number;
  adjustmentNotes: string | null;
  driver: { id: string; fullName: string };
  proofDocuments?: Array<{ id: string; originalName: string; mimeType: string; uploadedAt: string }>;
  days: Array<{ id: string; date: string; dayName: string | null; firstStart: string | null; lastFinish: string | null; breakSec: number; netWorkSec: number; travelSec: number; observations: string | null }>;
}

export function WeeklyTimesheetsPage() {
  const { accessToken, user, locale } = useAuthStore();
  const fr = locale === 'fr-CA';
  const canOverride = Boolean(user?.abilities?.includes('override_financial_records'));
  const [items, setItems] = useState<WeeklySheetRow[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [drivers, setDrivers] = useState<Array<{ id: string; fullName: string }>>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [tsQ, setTsQ] = useState('');
  const [tsCategory, setTsCategory] = useState('');
  const [tsDriver, setTsDriver] = useState('');
  const [tsFrom, setTsFrom] = useState('');
  const [tsTo, setTsTo] = useState('');
  const [tsPaid, setTsPaid] = useState<'' | 'paid' | 'unpaid'>('');
  const sheetVisible = (w: WeeklySheetRow) => {
    const st = (w.status ?? 'draft').toLowerCase();
    if (tsCategory && st !== tsCategory) return false;
    if (tsQ.trim() && !`${w.driver.fullName} ${w.weekStart} ${w.weekEnd}`.toLowerCase().includes(tsQ.toLowerCase())) return false;
    if (tsDriver && w.driverId !== tsDriver) return false;
    if (tsFrom && w.weekEnd.slice(0, 10) < tsFrom) return false;
    if (tsTo && w.weekStart.slice(0, 10) > tsTo) return false;
    if (tsPaid === 'paid' && !['paid', 'closed'].includes(st)) return false;
    if (tsPaid === 'unpaid' && ['paid', 'closed'].includes(st)) return false;
    return true;
  };
  const visibleSheets = items.filter(sheetVisible).sort((a, b) => a.driver.fullName.localeCompare(b.driver.fullName) || b.weekStart.localeCompare(a.weekStart));
  const [buildDriverId, setBuildDriverId] = useState('');
  const [buildDate, setBuildDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [error, setError] = useState('');

  const load = () => {
    if (!accessToken) return;
    void Promise.all([
      apiFetch<{ items: WeeklySheetRow[] }>('/api/v1/weekly-timesheets', { token: accessToken }),
      apiFetch<{ items: typeof drivers }>('/api/v1/drivers', { token: accessToken }),
    ])
      .then(([w, d]) => {
        setItems(w.items);
        setDrivers(d.items);
        if (!buildDriverId && d.items[0]) setBuildDriverId(d.items[0].id);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setInitialLoading(false));
  };
  useEffect(() => { load(); }, [accessToken]);

  async function buildWeek(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !buildDriverId) return;
    await apiFetch('/api/v1/weekly-timesheets/build', { method: 'POST', token: accessToken, body: JSON.stringify({ driverId: buildDriverId, date: buildDate }) });
    setFormOpen(false);
    load();
  }

  async function act(id: string, action: 'review' | 'adjust' | 'approve' | 'reject' | 'paid' | 'close' | 'reopen') {
    if (!accessToken) return;
    const needsNote = ['adjust', 'reject', 'reopen'].includes(action);
    const notes = needsNote ? await appPrompt({
      title: action === 'reject' ? (fr ? 'Rejeter la feuille de temps' : 'Reject timesheet') : action === 'reopen' ? (fr ? 'Rouvrir la feuille de temps' : 'Reopen timesheet') : (fr ? 'Ajuster la feuille de temps' : 'Adjust timesheet'),
      tone: action === 'reject' ? 'danger' : 'warning',
      confirmLabel: fr ? 'Confirmer' : 'Confirm',
      cancelLabel: fr ? 'Annuler' : 'Cancel',
      input: { label: fr ? 'Notes / raison' : 'Notes / reason', required: true, multiline: true },
    }) : null;
    if (needsNote && !notes) return;
    try {
      await apiFetch(`/api/v1/weekly-timesheets/${id}/${action}`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ notes, adjustmentNotes: action === 'adjust' ? notes : null }),
      });
      load();
    } catch (x) {
      setError(x instanceof ApiClientError ? `${x.code}: ${x.messageKey}` : 'Transition failed');
    }
  }

  async function openTimesheetProof(documentId: string) {
    if (!accessToken) return;
    const response = await fetch(`${apiBase}/api/v1/documents/${documentId}/file`, { credentials: 'include', headers: { Authorization: `Bearer ${accessToken}` } });
    if (!response.ok) return;
    const url = URL.createObjectURL(await response.blob());
    window.open(url, '_blank', 'noopener,noreferrer');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <PageHeader
        title={fr ? 'Feuilles de temps hebdomadaires' : 'Weekly Timesheets'}
        subtitle={fr ? 'Révision, ajustements, approbation et paiement (cycle 8 états).' : 'Review, adjust, approve, mark paid, and close weekly driver timesheets.'}
        actionLabel={fr ? 'Générer semaine' : 'Build Week'}
        formOpen={formOpen}
        onToggleForm={() => setFormOpen((v) => !v)}
      />

      <CollapsibleFormPanel
        open={formOpen}
        title={fr ? 'Générer / Reconstruire une feuille hebdomadaire' : 'Build / Refresh Weekly Timesheet'}
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={buildWeek} className="grid sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className={fieldLabel}>{fr ? 'Chauffeur *' : 'Driver *'}</label>
            <SearchableSelect value={buildDriverId} onChange={setBuildDriverId} allowClear={false} placeholder={fr ? 'Choisir un chauffeur' : 'Select a driver'} searchPlaceholder={fr ? 'Rechercher…' : 'Search…'} emptyLabel={fr ? 'Aucun résultat' : 'No matches found'}
              options={drivers.map((d) => ({ value: d.id, label: d.fullName }))} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Date de référence' : 'Reference date'}</label>
            <input type="date" className={fieldInput} value={buildDate} onChange={(e) => setBuildDate(e.target.value)} />
          </div>
          <div className="flex gap-2">
            <button type="submit" className={primaryBtn}>{fr ? 'Générer' : 'Build Week'}</button>
            <button type="button" onClick={() => setFormOpen(false)} className={secondaryBtn}>{fr ? 'Annuler' : 'Cancel'}</button>
          </div>
        </form>
      </CollapsibleFormPanel>

      {error && <p className="text-xs text-red-600">{error}</p>}
      <SearchFilterBar
        query={tsQ}
        onQueryChange={setTsQ}
        placeholder={fr ? 'Rechercher chauffeur, semaine…' : 'Search driver name, week dates…'}
        category={tsCategory}
        onCategoryChange={setTsCategory}
        categories={[
          { value: '', label: fr ? 'Tous les statuts' : 'All statuses' },
          { value: 'draft', label: 'draft' },
          { value: 'submitted', label: 'submitted' },
          { value: 'under_review', label: 'under_review' },
          { value: 'approved', label: 'approved' },
          { value: 'paid', label: 'paid' },
          { value: 'closed', label: 'closed' },
        ]}
        countLabel={`${visibleSheets.length} ${fr ? 'feuilles' : 'sheets'}`}
      />
      <div className="grid sm:grid-cols-4 gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs">
        <SearchableSelect value={tsDriver} onChange={setTsDriver} placeholder={fr ? 'Tous les chauffeurs' : 'All drivers'} searchPlaceholder={fr ? 'Rechercher…' : 'Search…'} emptyLabel={fr ? 'Aucun résultat' : 'No matches found'}
          options={drivers.map((driver) => ({ value: driver.id, label: driver.fullName }))} />
        <select className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]" value={tsPaid} onChange={(e) => setTsPaid(e.target.value as '' | 'paid' | 'unpaid')} aria-label={fr ? 'Paiement' : 'Payment'}>
          <option value="">{fr ? 'Payées et non payées' : 'Paid & unpaid'}</option>
          <option value="paid">{fr ? 'Payées' : 'Paid'}</option>
          <option value="unpaid">{fr ? 'Non payées' : 'Not paid'}</option>
        </select>
        <input type="date" className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]" value={tsFrom} onChange={(e) => setTsFrom(e.target.value)} aria-label={fr ? 'Du' : 'From date'} />
        <input type="date" className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]" value={tsTo} onChange={(e) => setTsTo(e.target.value)} aria-label={fr ? 'Au' : 'To date'} />
      </div>
      {initialLoading ? (
        <DataLoadingCard label={fr ? 'Chargement des feuilles de temps…' : 'Loading weekly timesheets…'} />
      ) : (
      <div className="space-y-3">
        {visibleSheets
          .map((w, idx, arr) => {
          const st = (w.status ?? 'draft').toLowerCase();
          const firstOfDriver = idx === 0 || arr[idx - 1]!.driverId !== w.driverId;
          const driverSheets = firstOfDriver ? arr.filter((x) => x.driverId === w.driverId) : [];
          return (
            <Fragment key={w.id}>
            {firstOfDriver && (
              <div className="flex items-center justify-between rounded-xl bg-blue-50/70 dark:bg-blue-950/20 px-3 py-2 text-xs font-bold text-blue-800 dark:text-blue-300">
                <span>{w.driver.fullName} · {driverSheets.length} {fr ? 'semaine(s)' : 'week(s)'}</span>
                <span className="font-mono">{fr ? 'Payées' : 'Paid'}: {driverSheets.filter((x) => ['paid', 'closed'].includes((x.status ?? '').toLowerCase())).length}</span>
              </div>
            )}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs space-y-3 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="text-sm">{w.driver.fullName}</strong> · <span className="font-mono">{w.weekStart.slice(0, 10)} → {w.weekEnd.slice(0, 10)}</span>
                  <div className="font-mono text-[var(--text-muted)]">
                    Work: {(w.totalNetWorkSec / 3600).toFixed(2)}h · Travel: {(w.totalTravelSec / 3600).toFixed(2)}h
                    {' · '}<strong className="text-[var(--text)]">Total: {((w.totalNetWorkSec + w.totalTravelSec) / 3600).toFixed(2)}h</strong>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <StatusBadge status={st.toUpperCase()} locale={locale} />
                  {st === 'submitted' && <button type="button" className={primaryBtn} onClick={() => void act(w.id, 'review')}>{fr ? 'Réviser' : 'Under Review'}</button>}
                  {['under_review', 'adjusted'].includes(st) && (
                    <>
                      <button type="button" className={secondaryBtn} onClick={() => void act(w.id, 'adjust')}>{fr ? 'Ajuster' : 'Adjust'}</button>
                      <button type="button" className="px-3 py-2 rounded-xl bg-emerald-600 text-white font-semibold cursor-pointer" onClick={() => void act(w.id, 'approve')}>{fr ? 'Approuver' : 'Approve'}</button>
                      <button type="button" className="px-3 py-2 rounded-xl border border-red-300 text-red-600 cursor-pointer" onClick={() => void act(w.id, 'reject')}>{fr ? 'Rejeter' : 'Reject'}</button>
                    </>
                  )}
                  {st === 'approved' && <button type="button" className={primaryBtn} onClick={() => void act(w.id, 'paid')}>{fr ? 'Marquer payé' : 'Mark Paid'}</button>}
                  {st === 'paid' && <button type="button" className="px-3 py-2 rounded-xl bg-[#0F172A] text-white cursor-pointer" onClick={() => void act(w.id, 'close')}>{fr ? 'Clôturer' : 'Close'}</button>}
                  {['approved', 'paid', 'closed'].includes(st) && canOverride && (
                    <button type="button" className="px-3 py-2 rounded-xl border border-amber-400 text-amber-600 cursor-pointer" onClick={() => void act(w.id, 'reopen')}>Override Reopen</button>
                  )}
                </div>
              </div>
              {w.adjustmentNotes && <p className="text-[11px] text-amber-700 bg-amber-50 rounded-xl px-3 py-1.5">{w.adjustmentNotes}</p>}
              {(w.proofDocuments?.length ?? 0) > 0 && (
                <div className="flex flex-wrap gap-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5">
                  <span className="text-[11px] font-bold text-emerald-800">{fr ? 'Preuve feuille papier :' : 'Paper timesheet proof:'}</span>
                  {w.proofDocuments!.map((proof) => <button key={proof.id} type="button" onClick={() => void openTimesheetProof(proof.id)} className="text-[11px] font-semibold text-blue-700 underline cursor-pointer">{proof.originalName}</button>)}
                </div>
              )}
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                {w.days.map((d) => (
                  <div key={d.id} className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/40 p-2 sm:p-2.5 text-[11px] min-w-0">
                    {/* phones: 4 compact day tiles per row; sm and up unchanged (7 per row) */}
                    <div className="font-semibold">{d.dayName?.slice(0, 3) ?? d.date.slice(5, 10)}</div>
                    <div className="font-mono font-bold mt-0.5">{(d.netWorkSec / 3600).toFixed(2)}h</div>
                    {d.travelSec > 0 && <div className="font-mono text-[10px] text-[var(--text-muted)]">T:{(d.travelSec / 3600).toFixed(1)}h</div>}
                    {d.travelSec > 0 && <div className="font-mono text-[10px] font-semibold">{fr ? 'Total' : 'Total'}: {((d.netWorkSec + d.travelSec) / 3600).toFixed(2)}h</div>}
                  </div>
                ))}
              </div>
            </div>
            </Fragment>
          );
        })}
      </div>
      )}
    </div>
  );
}

// ── 4. Snow Operations (§11) ───────────────────────────────────────────────
interface SnowItem {
  id: string;
  propertyName: string;
  routeName: string | null;
  serviceType: string;
  snowDepth: string | null;
  weatherCondition: string | null;
  saltUsed: string | null;
  visitCount: number;
  status: string;
}

export function SnowPage() {
  const { accessToken, locale } = useAuthStore();
  const fr = locale === 'fr-CA';
  const [items, setItems] = useState<SnowItem[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [snowQ, setSnowQ] = useState('');
  const [snowCat, setSnowCat] = useState('');
  const [form, setForm] = useState({ propertyName: '', routeName: '', serviceType: 'plowing', snowDepth: '', weatherCondition: WEATHER_CONDITIONS[0]!, saltUsed: '', visitCount: 1, beforeNotes: '' });

  const load = () => accessToken && apiFetch<{ items: SnowItem[] }>('/api/v1/snow-operations', { token: accessToken }).then((r) => setItems(r.items)).finally(() => setInitialLoading(false));
  useEffect(() => { void load(); }, [accessToken]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    await apiFetch('/api/v1/snow-operations', {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({
        propertyName: form.propertyName,
        routeName: form.routeName || null,
        serviceType: form.serviceType,
        snowDepth: form.snowDepth || null,
        weatherCondition: form.weatherCondition || null,
        saltUsed: form.saltUsed || null,
        visitCount: Number(form.visitCount),
        beforeNotes: form.beforeNotes || null,
        status: 'open',
      }),
    });
    setForm({ propertyName: '', routeName: '', serviceType: 'plowing', snowDepth: '', weatherCondition: WEATHER_CONDITIONS[0]!, saltUsed: '', visitCount: 1, beforeNotes: '' });
    setFormOpen(false);
    void load();
  }

  async function complete(id: string) {
    if (!accessToken) return;
    await apiFetch(`/api/v1/snow-operations/${id}`, { method: 'PATCH', token: accessToken, body: JSON.stringify({ status: 'completed' }) });
    void load();
  }

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <PageHeader
        title={fr ? 'Opérations de neige (Hiver Québec)' : 'Snow Operations (Quebec Winter)'}
        subtitle={fr ? 'Suivi des routes, déneigement, épandage de sel et visites hivernales.' : 'Track plowing routes, salting, snow depth, and winter visits.'}
        actionLabel={fr ? 'Nouvelle opération' : 'Add Snow Operation'}
        formOpen={formOpen}
        onToggleForm={() => setFormOpen((v) => !v)}
      />

      <KpiStrip
        items={[
          { label: fr ? 'Total opérations' : 'Total Ops', value: items.length },
          { label: fr ? 'Ouvertes' : 'Open', value: items.filter((i) => i.status === 'open').length },
          { label: fr ? 'Complétées' : 'Completed', value: items.filter((i) => i.status === 'completed').length },
          { label: fr ? 'Total visites' : 'Total Visits', value: items.reduce((s, i) => s + i.visitCount, 0) },
        ]}
      />

      <CollapsibleFormPanel
        open={formOpen}
        title={fr ? 'Enregistrer une opération hivernale' : 'Log Snow Operation'}
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={submit} className="grid gap-3.5 sm:grid-cols-4">
          <div>
            <label className={fieldLabel}>{fr ? 'Propriété / Site *' : 'Property / Site *'}</label>
            <input className={fieldInput} required value={form.propertyName} onChange={(e) => setForm({ ...form, propertyName: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Route' : 'Route name'}</label>
            <input className={fieldInput} value={form.routeName} onChange={(e) => setForm({ ...form, routeName: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Service' : 'Service type'}</label>
            <select className={fieldSelect} value={form.serviceType} onChange={(e) => setForm({ ...form, serviceType: e.target.value })}>
              <option value="plowing">Plowing / Déneigement</option>
              <option value="salting">Salting / Épandage</option>
              <option value="loader">Loader / Chargeuse</option>
              <option value="emergency">Emergency / Urgence</option>
              <option value="other">Other / Autre</option>
            </select>
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Condition météo' : 'Weather condition'}</label>
            <select className={fieldSelect} value={form.weatherCondition} onChange={(e) => setForm({ ...form, weatherCondition: e.target.value })}>
              {WEATHER_CONDITIONS.map((w) => <option key={w} value={w}>{w}</option>)}
            </select>
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Accumulation (cm)' : 'Snow depth (cm)'}</label>
            <input className={fieldInput} value={form.snowDepth} onChange={(e) => setForm({ ...form, snowDepth: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Sel utilisé (kg)' : 'Salt used (kg)'}</label>
            <input className={fieldInput} value={form.saltUsed} onChange={(e) => setForm({ ...form, saltUsed: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Nombre de visites' : 'Visit count'}</label>
            <input type="number" min={1} className={fieldInput} value={form.visitCount} onChange={(e) => setForm({ ...form, visitCount: Number(e.target.value) })} />
          </div>
          <div className="flex items-end gap-2">
            <button type="submit" className={`${primaryBtn} flex-1`}>{fr ? 'Enregistrer' : 'Save'}</button>
          </div>
        </form>
      </CollapsibleFormPanel>

      <SearchFilterBar
        query={snowQ}
        onQueryChange={setSnowQ}
        placeholder={fr ? 'Rechercher propriété, route, météo…' : 'Search property, route, weather…'}
        category={snowCat}
        onCategoryChange={setSnowCat}
        categories={[
          { value: '', label: fr ? 'Toutes catégories' : 'All categories' },
          { value: 'open', label: fr ? 'Ouvert' : 'Open' },
          { value: 'completed', label: fr ? 'Terminé' : 'Completed' },
          { value: 'Plowing', label: 'Plowing' },
          { value: 'Salting', label: 'Salting' },
          { value: 'Hauling', label: 'Hauling' },
        ]}
        countLabel={`${items.filter((x) => (!snowCat || x.status === snowCat || x.serviceType === snowCat) && (!snowQ.trim() || `${x.propertyName} ${x.routeName ?? ''} ${x.serviceType} ${x.weatherCondition ?? ''}`.toLowerCase().includes(snowQ.toLowerCase()))).length}`}
      />

      {initialLoading ? (
        <DataLoadingCard label={fr ? 'Chargement des opérations neige…' : 'Loading snow operations…'} />
      ) : (
      <div className="space-y-2.5">
        {items
          .filter((x) => (!snowCat || x.status === snowCat || x.serviceType === snowCat) && (!snowQ.trim() || `${x.propertyName} ${x.routeName ?? ''} ${x.serviceType} ${x.weatherCondition ?? ''}`.toLowerCase().includes(snowQ.toLowerCase())))
          .map((x) => (
          <div key={x.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs flex flex-wrap items-center justify-between gap-2 shadow-2xs">
            <div>
              <strong className="text-sm">{x.propertyName}</strong> {x.routeName ? `· ${x.routeName}` : ''} · {x.serviceType}
              <div className="text-[var(--text-muted)] mt-0.5">
                {x.snowDepth ? `${x.snowDepth} cm · ` : ''}{x.weatherCondition ? `${x.weatherCondition} · ` : ''}{x.saltUsed ? `Salt: ${x.saltUsed} kg · ` : ''}Visits: {x.visitCount}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={(x.status ?? 'open').toUpperCase()} locale={locale} />
              {x.status === 'open' && (
                <button type="button" onClick={() => void complete(x.id)} className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-semibold cursor-pointer">
                  <CheckCircle2 className="h-3.5 w-3.5 inline mr-1" />{fr ? 'Terminer' : 'Complete'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      )}
    </div>
  );
}

// ── 5. Maintenance Records (§12) ───────────────────────────────────────────
interface MaintenanceItem {
  id: string;
  vehicleId: string;
  serviceType: string;
  serviceDescription: string | null;
  provider: string | null;
  serviceDate: string;
  unavailableStart: string | null;
  unavailableEnd: string | null;
  status: string;
  cost: string | null;
}

export function MaintenancePage() {
  const { accessToken, locale, currency } = useAuthStore();
  const fr = locale === 'fr-CA';
  const [items, setItems] = useState<MaintenanceItem[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [trucks, setTrucks] = useState<Array<{ id: string; unitNumber: string; plate: string }>>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [maintQ, setMaintQ] = useState('');
  const [maintCat, setMaintCat] = useState('');
  const [form, setForm] = useState({ vehicleId: '', serviceType: MAINTENANCE_TYPES[0]!, serviceDescription: '', provider: '', serviceDate: new Date().toISOString().slice(0, 10), unavailableStart: '', unavailableEnd: '', cost: '', notes: '' });

  const load = () => {
    if (!accessToken) return;
    void Promise.all([
      apiFetch<{ items: MaintenanceItem[] }>('/api/v1/maintenance-records', { token: accessToken }),
      apiFetch<{ items: typeof trucks }>('/api/v1/trucks', { token: accessToken }),
    ]).then(([m, t]) => {
      setItems(m.items);
      setTrucks(t.items);
      if (!form.vehicleId && t.items[0]) setForm((f) => ({ ...f, vehicleId: t.items[0]!.id }));
    }).finally(() => setInitialLoading(false));
  };
  useEffect(() => { load(); }, [accessToken]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    await apiFetch('/api/v1/maintenance-records', {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({
        ...form,
        provider: form.provider || null,
        serviceDescription: form.serviceType === 'Other' ? form.serviceDescription.trim() : null,
        unavailableStart: form.unavailableStart ? new Date(form.unavailableStart).toISOString() : null,
        unavailableEnd: form.unavailableEnd ? new Date(form.unavailableEnd).toISOString() : null,
        cost: form.cost || null,
        notes: form.notes || null,
        status: 'open',
      }),
    });
    setForm({ ...form, serviceDescription: '', provider: '', cost: '', notes: '' });
    setFormOpen(false);
    load();
  }

  async function complete(id: string) {
    if (!accessToken) return;
    await apiFetch(`/api/v1/maintenance-records/${id}`, { method: 'PATCH', token: accessToken, body: JSON.stringify({ status: 'completed' }) });
    load();
  }

  const truckLabel = (id: string) => {
    const t = trucks.find((x) => x.id === id);
    return t ? `${t.unitNumber} (${t.plate})` : id;
  };
  const totalCost = items.reduce((s, m) => s + Number(m.cost ?? 0), 0);

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <PageHeader
        title={fr ? 'Entretien des véhicules' : 'Vehicle Maintenance'}
        subtitle={fr ? 'Les fenêtres d’indisponibilité ouvertes bloquent automatiquement la répartition.' : 'Open unavailability windows automatically block dispatch conflicts.'}
        actionLabel={fr ? 'Nouvel entretien' : 'Log Maintenance'}
        formOpen={formOpen}
        onToggleForm={() => setFormOpen((v) => !v)}
      />

      <KpiStrip
        items={[
          { label: fr ? 'Total dossiers' : 'Total Records', value: items.length },
          { label: fr ? 'Ouverts' : 'Open', value: items.filter((m) => m.status === 'open').length },
          { label: fr ? 'Complétés' : 'Completed', value: items.filter((m) => m.status === 'completed').length },
          { label: fr ? 'Coût total (CAD)' : 'Total Cost (CAD)', value: `$${totalCost.toFixed(2)}` },
        ]}
      />

      <CollapsibleFormPanel
        open={formOpen}
        title={fr ? 'Enregistrer un entretien véhicule' : 'Log Vehicle Maintenance'}
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={submit} className="grid gap-3.5 sm:grid-cols-4">
          <div>
            <label className={fieldLabel}>{fr ? 'Véhicule *' : 'Vehicle *'}</label>
            <SearchableSelect value={form.vehicleId} onChange={(vehicleId) => setForm({ ...form, vehicleId })} allowClear={false} placeholder={fr ? 'Choisir un véhicule' : 'Select a vehicle'} searchPlaceholder={fr ? 'Rechercher…' : 'Search…'} emptyLabel={fr ? 'Aucun résultat' : 'No matches found'}
              options={trucks.map((t) => ({ value: t.id, label: t.unitNumber, sublabel: t.plate }))} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Type d’entretien *' : 'Service type *'}</label>
            <select className={fieldSelect} value={form.serviceType} onChange={(e) => setForm({ ...form, serviceType: e.target.value })}>
              {MAINTENANCE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          {form.serviceType === 'Other' && (
            <div className="sm:col-span-2">
              <label className={fieldLabel}>{fr ? 'Description du service *' : 'Service description *'}</label>
              <input required className={fieldInput} value={form.serviceDescription} onChange={(e) => setForm({ ...form, serviceDescription: e.target.value })} placeholder={fr ? 'Décrivez le service requis' : 'Describe the maintenance service'} />
            </div>
          )}
          <div>
            <label className={fieldLabel}>{fr ? 'Fournisseur / Garage' : 'Provider / Shop'}</label>
            <input className={fieldInput} value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Date *' : 'Service date *'}</label>
            <input type="date" required className={fieldInput} value={form.serviceDate} onChange={(e) => setForm({ ...form, serviceDate: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Indisponible du' : 'Unavailable start'}</label>
            <input type="datetime-local" required className={fieldInput} value={form.unavailableStart} onChange={(e) => setForm({ ...form, unavailableStart: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? 'Indisponible au' : 'Unavailable end'}</label>
            <input type="datetime-local" required min={form.unavailableStart || undefined} className={fieldInput} value={form.unavailableEnd} onChange={(e) => setForm({ ...form, unavailableEnd: e.target.value })} />
          </div>
          <div>
            <label className={fieldLabel}>{fr ? `Coût (${currency})` : `Cost (${currency})`}</label>
            <input className={fieldInput} value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} placeholder="450.00" />
          </div>
          <div className="flex items-end">
            <button type="submit" className={`${primaryBtn} w-full`}>{fr ? 'Enregistrer' : 'Save Record'}</button>
          </div>
        </form>
      </CollapsibleFormPanel>

      <SearchFilterBar
        query={maintQ}
        onQueryChange={setMaintQ}
        placeholder={fr ? 'Rechercher véhicule, service, garage…' : 'Search vehicle, service type, provider…'}
        category={maintCat}
        onCategoryChange={setMaintCat}
        categories={[
          { value: '', label: fr ? 'Toutes catégories' : 'All categories' },
          { value: 'open', label: fr ? 'Ouvert' : 'Open' },
          { value: 'completed', label: fr ? 'Complété' : 'Completed' },
          ...MAINTENANCE_TYPES.map((t) => ({ value: t, label: t })),
        ]}
        countLabel={`${items.filter((x) => (!maintCat || x.status === maintCat || x.serviceType === maintCat) && (!maintQ.trim() || `${truckLabel(x.vehicleId)} ${x.serviceType} ${x.provider ?? ''} ${x.serviceDate}`.toLowerCase().includes(maintQ.toLowerCase()))).length}`}
      />

      {initialLoading ? (
        <DataLoadingCard label={fr ? 'Chargement de l’entretien…' : 'Loading maintenance records…'} />
      ) : (
      <div className="space-y-2.5">
        {items
          .filter((x) => (!maintCat || x.status === maintCat || x.serviceType === maintCat) && (!maintQ.trim() || `${truckLabel(x.vehicleId)} ${x.serviceType} ${x.provider ?? ''} ${x.serviceDate}`.toLowerCase().includes(maintQ.toLowerCase())))
          .map((x) => (
          <div key={x.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs flex flex-wrap items-center justify-between gap-2 shadow-2xs">
            <div>
              <strong className="text-sm">{truckLabel(x.vehicleId)}</strong> · {x.serviceType}{x.serviceDescription ? ` — ${x.serviceDescription}` : ''} ({x.serviceDate.slice(0, 10)})
              <div className="text-[var(--text-muted)] mt-0.5">{x.provider ?? '—'} {x.cost ? `· ${formatMoney(x.cost, currency)} ${currency}` : ''}</div>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={(x.status ?? 'open').toUpperCase()} locale={locale} />
              {x.status === 'open' && (
                <button type="button" onClick={() => void complete(x.id)} className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-semibold cursor-pointer">
                  {fr ? 'Compléter' : 'Complete'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      )}
    </div>
  );
}

// ── 6. Live Map — Job Destinations & Yard (§10) ────────────────────────────
interface MapItem {
  id: string;
  jobNumber: string;
  title: string | null;
  clientName?: string | null;
  status: string;
  location: string | null;
  driver?: { fullName: string; phoneE164: string | null } | null;
  vehicle?: { unitNumber: string; plate: string } | null;
  vehicleId?: string | null;
  navigationUrl: string;
  coordinates: { latitude: number; longitude: number } | null;
}

interface LiveDriverPin {
  driverId: string;
  driverName: string;
  phoneE164: string | null;
  truckId: string | null;
  truckUnit: string | null;
  truckPlate: string | null;
  jobId: string | null;
  jobNumber: string | null;
  jobStatus: string | null;
  latitude: number;
  longitude: number;
  accuracyM: number | null;
  updatedAt: string;
  isOnline: boolean;
  googleMapsUrl: string;
}

function timeAgoLabel(iso: string, fr: boolean): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return fr ? `il y a ${diffSec}s` : `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return fr ? `il y a ${diffMin} min` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  return fr ? `il y a ${diffHr} h` : `${diffHr}h ago`;
}

/** Generates a crisp isometric 3D-shaded fleet truck SVG marker icon for Google Maps */
function build3dTruckMarkerUrl(label: string, isOnline: boolean): string {
  const safeLabel = label.replace(/[<>&"']/g, '').slice(0, 7);
  const accent = isOnline ? '#10B981' : '#2563EB';
  const cabTop = isOnline ? '#3B82F6' : '#64748B';
  const cabSide = isOnline ? '#1D4ED8' : '#334155';
  const cabFront = isOnline ? '#2563EB' : '#475569';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 72 72">
    <defs>
      <filter id="sh" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#0F172A" flood-opacity="0.38"/>
      </filter>
    </defs>
    <!-- Live pulse halo under truck -->
    <ellipse cx="36" cy="43" rx="22" ry="9" fill="${accent}" fill-opacity="0.22"/>
    <ellipse cx="36" cy="43" rx="15" ry="6" fill="#0F172A" fill-opacity="0.26"/>
    <g filter="url(#sh)">
      <!-- Isometric 3D Cargo Bed (Dump Body) -->
      <polygon points="14,32 34,22 48,29 28,39" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1"/>
      <polygon points="14,32 28,39 28,46 14,39" fill="#CBD5E1"/>
      <polygon points="28,39 48,29 48,36 28,46" fill="#94A3B8"/>
      <!-- Yellow safety stripe on cargo bed -->
      <polygon points="14,36 28,43 28,45 14,38" fill="#F59E0B"/>
      <!-- Isometric 3D Truck Cab -->
      <polygon points="39,27 49,22 57,26 47,31" fill="${cabTop}"/>
      <polygon points="39,27 47,31 47,42 39,38" fill="${cabSide}"/>
      <polygon points="47,31 57,26 57,37 47,42" fill="${cabFront}"/>
      <!-- 3D Windshield + reflection -->
      <polygon points="48,31.5 55.5,27.8 55.5,33 48,36.7" fill="#BAE6FD"/>
      <polygon points="49,31.8 52,30.3 51,35 48.5,36.2" fill="#FFFFFF" fill-opacity="0.65"/>
      <!-- Headlights -->
      <circle cx="55.5" cy="36.2" r="1.4" fill="#FEF08A"/>
      <circle cx="49.5" cy="39.2" r="1.4" fill="#FEF08A"/>
      <!-- 3D Wheels -->
      <ellipse cx="22" cy="43.5" rx="3.4" ry="4.2" fill="#0F172A"/>
      <ellipse cx="22" cy="43.5" rx="1.4" ry="1.8" fill="#94A3B8"/>
      <ellipse cx="32" cy="47.5" rx="3.4" ry="4.2" fill="#0F172A"/>
      <ellipse cx="32" cy="47.5" rx="1.4" ry="1.8" fill="#94A3B8"/>
      <ellipse cx="45" cy="43" rx="3.4" ry="4.2" fill="#0F172A"/>
      <ellipse cx="45" cy="43" rx="1.4" ry="1.8" fill="#94A3B8"/>
    </g>
    <!-- Live Status Beacon Dot -->
    <circle cx="56" cy="21" r="5" fill="#FFFFFF"/>
    <circle cx="56" cy="21" r="3.5" fill="${accent}"/>
    <!-- Unit Number / Driver Pill Badge -->
    <rect x="13" y="54" width="46" height="15" rx="7.5" fill="#0F172A" stroke="#FFFFFF" stroke-width="1.5"/>
    <text x="36" y="64.5" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="9.5" font-weight="800" fill="#FFFFFF">${safeLabel}</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

export function LiveMapPage() {
  const { accessToken, locale } = useAuthStore();
  const fr = locale === 'fr-CA';
  const container = useRef<HTMLDivElement>(null);
  const mlMap = useRef<maplibregl.Map | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const gMap = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const gMarkers = useRef<Array<{ id: string; marker: any; info: any }>>([]);
  const hasAutoFitRef = useRef(false);
  const companyRegion = useCompanyRegion(accessToken);
  const companyCountryRef = useRef(companyRegion?.country);
  companyCountryRef.current = companyRegion?.country;
  const [mapEngine, setMapEngine] = useState<'google' | 'maplibre'>('google');
  const [mapReady, setMapReady] = useState(false);
  const [items, setItems] = useState<MapItem[]>([]);
  const [liveDrivers, setLiveDrivers] = useState<LiveDriverPin[]>([]);
  const [yardVehicles, setYardVehicles] = useState<Array<{ id: string; unitNumber: string; plate: string; status: string }>>([]);
  const [liveConnected, setLiveConnected] = useState(false);
  const loadSequence = useRef(0);
  // Selected vehicle → road route from its live GPS position to its current job (?vehicle=<truckId> deep link)
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(() => {
    try { return new URLSearchParams(window.location.search).get('vehicle') ?? ''; } catch { return ''; }
  });
  const [routeInfo, setRouteInfo] = useState<{ distance: string; duration: string } | null>(null);
  const [routeNote, setRouteNote] = useState<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const routeRenderer = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const routeFallbackLine = useRef<any>(null);
  const lastRouteKey = useRef('');

  async function loadMap() {
    if (!accessToken) return;
    const sequence = ++loadSequence.current;
    const r = await apiFetch<{ items: MapItem[]; liveDrivers?: LiveDriverPin[]; yardVehicles?: typeof yardVehicles }>('/api/v1/live-map', { token: accessToken });
    if (sequence !== loadSequence.current) return;
    setItems(r.items);
    setLiveDrivers(r.liveDrivers ?? []);
    setYardVehicles(r.yardVehicles ?? []);
  }

  useEffect(() => {
    void loadMap();
  }, [accessToken]);

  // Polling remains as a fallback for proxies or networks that block WebSockets.
  useLiveRefresh(loadMap, 15_000, Boolean(accessToken), true);

  useEffect(() => {
    if (!accessToken) return;
    const socket = io(apiBase, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
      withCredentials: true,
    });
    const refreshLocation = () => { void loadMap(); };
    socket.on('connect', () => setLiveConnected(true));
    socket.on('disconnect', () => setLiveConnected(false));
    socket.on('live-map:location', refreshLocation);
    return () => {
      socket.off('live-map:location', refreshLocation);
      socket.disconnect();
      setLiveConnected(false);
    };
  }, [accessToken]);

  useEffect(() => {
    let cancelled = false;
    void loadGoogleMaps().then((g) => {
      if (cancelled || !container.current) return;
      if (g?.maps) {
        setMapEngine('google');
        const view = mapViewForCountry(companyCountryRef.current);
        gMap.current = new g.maps.Map(container.current, {
          center: view.center,
          zoom: view.zoom,
          mapTypeControl: true,
          streetViewControl: false,
          fullscreenControl: true,
        });
        setMapReady(true);
      } else {
        setMapEngine('maplibre');
        setMapReady(true);
        const view = mapViewForCountry(companyCountryRef.current);
        mlMap.current = new maplibregl.Map({
          container: container.current,
          center: [view.center.lng, view.center.lat],
          zoom: view.zoom - 1,
          style: {
            version: 8,
            sources: { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, attribution: '© OpenStreetMap contributors' } },
            layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
          },
        });
      }
    });
    return () => {
      cancelled = true;
      mlMap.current?.remove();
      mlMap.current = null;
      gMap.current = null;
    };
  }, []);

  // Start the map over the company's country (Settings → Region) until pins take over the view.
  useEffect(() => {
    if (!mapReady || !companyRegion || hasAutoFitRef.current) return;
    const view = mapViewForCountry(companyRegion.country);
    if (gMap.current) {
      gMap.current.setCenter(view.center);
      gMap.current.setZoom(view.zoom);
    } else if (mlMap.current) {
      mlMap.current.jumpTo({ center: [view.center.lng, view.center.lat], zoom: view.zoom - 1 });
    }
  }, [mapReady, companyRegion?.country]);

  useEffect(() => {
    const pinned = items.filter((x) => x.coordinates);
    if (mapEngine === 'google' && gMap.current && window.google?.maps) {
      const g = window.google.maps;
      gMarkers.current.forEach((entry) => entry.marker.setMap(null));
      gMarkers.current = [];
      const bounds = new g.LatLngBounds();
      let pinCount = 0;

      // 1. Live Fleet / Driver 3D Vehicle Pins (Green beacon = LIVE <2m, Blue = Recent)
      for (const d of liveDrivers) {
        const pos = { lat: d.latitude, lng: d.longitude };
        bounds.extend(pos);
        pinCount += 1;
        const badgeText = d.truckUnit || d.driverName.split(' ')[0] || 'TRK';
        const marker = new g.Marker({
          position: pos,
          map: gMap.current,
          zIndex: 1000,
          title: `${d.driverName}${d.truckUnit ? ` · ${d.truckUnit}` : ''} (${d.isOnline ? 'LIVE' : 'Recent'})`,
          icon: {
            url: build3dTruckMarkerUrl(badgeText, d.isOnline),
            scaledSize: new g.Size(64, 64),
            anchor: new g.Point(32, 42),
          },
        });
        const info = new g.InfoWindow({
          content: `<div style="font-family:Inter,sans-serif;font-size:12px;color:#0F172A;max-width:240px;line-height:1.45">
            <div style="display:flex;align-items:center;gap:6px">
              <span style="display:inline-block;width:8px;height:8px;border-radius:9999px;background:${d.isOnline ? '#10B981' : '#2563EB'}"></span>
              <span style="font-weight:800">${d.driverName}</span>
            </div>
            <div style="color:#334155;font-size:11px;margin-top:3px;font-weight:600">${d.truckUnit ? `🚛 ${d.truckUnit}${d.truckPlate ? ` (${d.truckPlate})` : ''}` : '📱 Driver Mobile GPS'}</div>
            ${d.jobNumber ? `<div style="color:#2563EB;font-size:11px;font-family:monospace;margin-top:2px">${d.jobNumber} · ${(d.jobStatus ?? '').toUpperCase()}</div>` : ''}
            <div style="color:#64748B;font-size:10px;margin-top:4px">${d.isOnline ? 'LIVE GPS' : 'Last GPS'} · ${timeAgoLabel(d.updatedAt, fr)}${d.accuracyM ? ` · ±${Math.round(d.accuracyM)}m` : ''}</div>
            <a href="${d.googleMapsUrl}" target="_blank" rel="noreferrer" style="display:inline-block;margin-top:6px;color:#2563EB;font-weight:700;text-decoration:none">Open in Google Maps →</a>
          </div>`,
        });
        marker.addListener('click', () => {
          gMarkers.current.forEach((e) => e.info.close());
          info.open(gMap.current, marker);
          if (d.truckId) setSelectedVehicleId(d.truckId);
        });
        gMarkers.current.push({ id: `driver:${d.driverId}`, marker, info });
      }

      // 2. Active Job Destination Pins
      for (const x of pinned) {
        const pos = { lat: x.coordinates!.latitude, lng: x.coordinates!.longitude };
        bounds.extend(pos);
        pinCount += 1;
        const marker = new g.Marker({
          position: pos,
          map: gMap.current,
          title: `${x.jobNumber} · ${x.title ?? ''}`,
        });
        const info = new g.InfoWindow({
          content: `<div style="font-family:Inter,sans-serif;font-size:12px;color:#0F172A;max-width:220px;line-height:1.45">
            <div style="font-weight:800;font-family:monospace">${x.jobNumber}</div>
            <div style="font-weight:600;margin-top:2px">${x.title ?? ''}</div>
            <div style="color:#475569;font-size:11px;margin-top:2px">${x.location ?? ''}</div>
            <div style="color:#334155;font-size:11px;margin-top:4px">${x.driver?.fullName ?? 'Unassigned'}${x.vehicle ? ` · ${x.vehicle.unitNumber}` : ''}</div>
            <a href="${x.navigationUrl}" target="_blank" rel="noreferrer" style="display:inline-block;margin-top:6px;color:#2563EB;font-weight:700;text-decoration:none">Open in Google Maps →</a>
          </div>`,
        });
        marker.addListener('click', () => {
          gMarkers.current.forEach((e) => e.info.close());
          info.open(gMap.current, marker);
        });
        gMarkers.current.push({ id: x.id, marker, info });
      }

      if (!hasAutoFitRef.current && pinCount > 0) {
        hasAutoFitRef.current = true;
        if (pinCount === 1) {
          const only = liveDrivers[0]
            ? { lat: liveDrivers[0].latitude, lng: liveDrivers[0].longitude }
            : { lat: pinned[0]!.coordinates!.latitude, lng: pinned[0]!.coordinates!.longitude };
          gMap.current.setCenter(only);
          gMap.current.setZoom(14);
        } else {
          gMap.current.fitBounds(bounds, 50);
        }
      }
      return;
    }

    if (mlMap.current) {
      const jobMarkers = pinned.map((x) =>
        new maplibregl.Marker()
          .setLngLat([x.coordinates!.longitude, x.coordinates!.latitude])
          .setPopup(new maplibregl.Popup().setText(`${x.jobNumber} · ${x.status} · ${x.driver?.fullName ?? ''}`))
          .addTo(mlMap.current!),
      );
      const driverMarkers = liveDrivers.map((d) =>
        new maplibregl.Marker({ color: d.isOnline ? '#10B981' : '#2563EB' })
          .setLngLat([d.longitude, d.latitude])
          .setPopup(new maplibregl.Popup().setText(`${d.driverName}${d.truckUnit ? ` · ${d.truckUnit}` : ''}`))
          .addTo(mlMap.current!),
      );
      return () => {
        jobMarkers.forEach((m) => m.remove());
        driverMarkers.forEach((m) => m.remove());
      };
    }
  }, [items, liveDrivers, mapEngine]);

  // Vehicles that can be selected: trucks on active jobs, trucks sharing GPS, and yard trucks.
  const vehicleOptions = (() => {
    const map = new Map<string, string>();
    for (const job of items) if (job.vehicleId && job.vehicle) map.set(job.vehicleId, `${job.vehicle.unitNumber} (${job.vehicle.plate})`);
    for (const d of liveDrivers) if (d.truckId && d.truckUnit) map.set(d.truckId, `${d.truckUnit}${d.truckPlate ? ` (${d.truckPlate})` : ''}`);
    for (const v of yardVehicles) if (!map.has(v.id)) map.set(v.id, `${v.unitNumber} (${v.plate})`);
    return [...map.entries()].map(([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label));
  })();
  const JOB_PRIORITY = ['working', 'on_break', 'en_route', 'arrived', 'accepted', 'assigned'];
  const selectedJob = selectedVehicleId
    ? items
      .filter((job) => job.vehicleId === selectedVehicleId)
      .sort((a, b) => (JOB_PRIORITY.indexOf(a.status) + 99) % 99 - (JOB_PRIORITY.indexOf(b.status) + 99) % 99)[0] ?? null
    : null;
  const selectedLive = selectedVehicleId ? liveDrivers.find((d) => d.truckId === selectedVehicleId) ?? null : null;
  const selectedLabel = vehicleOptions.find((v) => v.id === selectedVehicleId)?.label ?? '';

  function clearRoute() {
    routeRenderer.current?.setMap(null);
    routeRenderer.current = null;
    routeFallbackLine.current?.setMap(null);
    routeFallbackLine.current = null;
    lastRouteKey.current = '';
    setRouteInfo(null);
  }

  useEffect(() => {
    if (!selectedVehicleId) { clearRoute(); setRouteNote(null); return; }
    // Wait for the map to finish loading; this effect re-runs when mapReady flips to true.
    if (!mapReady) { setRouteNote(fr ? 'Chargement de la carte…' : 'Loading map…'); return; }
    if (mapEngine !== 'google' || !gMap.current || !window.google?.maps) {
      setRouteNote(fr ? 'Le tracé routier nécessite Google Maps.' : 'Road routes need Google Maps.');
      return;
    }
    if (!selectedJob) {
      clearRoute();
      setRouteNote(fr ? 'Aucun travail actif pour ce véhicule.' : 'No active job for this vehicle.');
      if (selectedLive) { gMap.current.panTo({ lat: selectedLive.latitude, lng: selectedLive.longitude }); gMap.current.setZoom(14); }
      return;
    }
    const destination = selectedJob.coordinates
      ? { lat: selectedJob.coordinates.latitude, lng: selectedJob.coordinates.longitude }
      : selectedJob.location;
    if (!destination) { clearRoute(); setRouteNote(fr ? 'Adresse du chantier manquante.' : 'Job site address is missing.'); return; }
    if (!selectedLive) {
      clearRoute();
      setRouteNote(fr ? 'Pas de GPS en direct pour ce camion — chantier affiché seulement.' : 'No live GPS for this truck yet — showing the job site only.');
      if (selectedJob.coordinates) { gMap.current.panTo(destination); gMap.current.setZoom(14); }
      return;
    }
    // Re-route only when the vehicle, job, or truck position (~100 m) changes — not on every 8s refresh.
    const key = `${selectedVehicleId}|${selectedJob.id}|${selectedLive.latitude.toFixed(3)},${selectedLive.longitude.toFixed(3)}`;
    if (key === lastRouteKey.current) return;
    lastRouteKey.current = key;
    const g = window.google.maps;
    const origin = { lat: selectedLive.latitude, lng: selectedLive.longitude };
    setRouteNote(null);

    const formatKm = (meters: number) => `${(meters / 1000).toFixed(meters < 10_000 ? 1 : 0)} km`;
    const formatMinutes = (ms: number) => {
      const min = Math.max(1, Math.round(ms / 60_000));
      return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
    };
    const resetDrawnRoute = () => {
      routeRenderer.current?.setMap(null);
      routeRenderer.current = null;
      routeFallbackLine.current?.setMap?.(null);
      routeFallbackLine.current = null;
    };

    // 1) Routes API (Maps JS "routes" library, Route.computeRoutes) — the current Google API.
    const viaRoutesApi = async (): Promise<boolean> => {
      if (typeof g.importLibrary !== 'function') return false;
      const { Route } = await g.importLibrary('routes');
      if (!Route?.computeRoutes) return false;
      const { routes } = await Route.computeRoutes({
        origin,
        destination,
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'localizedValues', 'viewport'],
      });
      const route = routes?.[0];
      if (!route || lastRouteKey.current !== key) return Boolean(route);
      resetDrawnRoute();
      const polylines = route.createPolylines({
        polylineOptions: { strokeColor: '#2563EB', strokeOpacity: 0.9, strokeWeight: 6 },
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      polylines.forEach((line: any) => line.setMap(gMap.current));
      // Keep a single handle that removes every polyline of this route.
      routeFallbackLine.current = { setMap: (m: unknown) => polylines.forEach((line: { setMap: (x: unknown) => void }) => line.setMap(m)) };
      if (route.viewport) gMap.current.fitBounds(route.viewport, 60);
      else {
        const bounds = new g.LatLngBounds();
        bounds.extend(origin);
        if (typeof destination !== 'string') bounds.extend(destination);
        gMap.current.fitBounds(bounds, 60);
      }
      setRouteInfo({
        distance: route.localizedValues?.distance ?? (route.distanceMeters != null ? formatKm(route.distanceMeters) : ''),
        duration: route.localizedValues?.duration ?? (route.durationMillis != null ? formatMinutes(route.durationMillis) : ''),
      });
      return true;
    };

    // 2) Legacy Directions service — only works on projects that still have "Directions API (Legacy)".
    const viaLegacyDirections = () => new Promise<boolean>((resolve) => {
      try {
        new g.DirectionsService().route(
          { origin, destination, travelMode: g.TravelMode.DRIVING },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (result: any, status: string) => {
            if (status !== 'OK' || !result) { resolve(false); return; }
            if (lastRouteKey.current !== key) { resolve(true); return; }
            resetDrawnRoute();
            routeRenderer.current = new g.DirectionsRenderer({
              map: gMap.current,
              suppressMarkers: true,
              polylineOptions: { strokeColor: '#2563EB', strokeOpacity: 0.9, strokeWeight: 6 },
            });
            routeRenderer.current.setDirections(result);
            const leg = result.routes?.[0]?.legs?.[0];
            setRouteInfo(leg ? { distance: leg.distance?.text ?? '', duration: leg.duration?.text ?? '' } : null);
            resolve(true);
          },
        );
      } catch {
        resolve(false);
      }
    });

    // 3) Last resort: dashed straight line so the admin still sees truck → job site.
    const drawStraightLine = () => {
      resetDrawnRoute();
      setRouteInfo(null);
      setRouteNote(fr ? 'Itinéraire routier indisponible — ligne directe affichée.' : 'Road directions unavailable — showing a straight line.');
      if (typeof destination === 'string') return;
      routeFallbackLine.current = new g.Polyline({
        map: gMap.current,
        path: [origin, destination],
        strokeOpacity: 0,
        icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.9, strokeColor: '#2563EB', scale: 3 }, offset: '0', repeat: '14px' }],
      });
      const bounds = new g.LatLngBounds();
      bounds.extend(origin);
      bounds.extend(destination);
      gMap.current.fitBounds(bounds, 60);
    };

    void (async () => {
      let drawn = false;
      let routesError = '';
      try { drawn = await viaRoutesApi(); } catch (err) {
        routesError = err instanceof Error ? err.message : String(err);
        console.warn('[live-map] Routes API route failed', err);
      }
      if (!drawn) drawn = await viaLegacyDirections();
      if (!drawn && lastRouteKey.current === key) {
        drawStraightLine();
        // Show Google's reason on screen so it can be fixed without opening the browser console.
        if (routesError) setRouteNote(`${fr ? 'Itinéraire indisponible' : 'Route unavailable'} — ${routesError.slice(0, 180)}`);
      }
    })();
  }, [selectedVehicleId, selectedJob?.id, selectedLive?.latitude, selectedLive?.longitude, mapEngine, mapReady]);

  function focusDriverOnMap(d: LiveDriverPin) {
    if (mapEngine === 'google' && gMap.current) {
      gMap.current.panTo({ lat: d.latitude, lng: d.longitude });
      gMap.current.setZoom(15);
      const found = gMarkers.current.find((m) => m.id === `driver:${d.driverId}`);
      if (found) {
        gMarkers.current.forEach((e) => e.info.close());
        found.info.open(gMap.current, found.marker);
      }
    } else if (mlMap.current) {
      mlMap.current.flyTo({ center: [d.longitude, d.latitude], zoom: 14 });
    }
  }

  function focusJobOnMap(job: MapItem) {
    if (!job.coordinates) return;
    if (mapEngine === 'google' && gMap.current) {
      gMap.current.panTo({ lat: job.coordinates.latitude, lng: job.coordinates.longitude });
      gMap.current.setZoom(14);
      const found = gMarkers.current.find((m) => m.id === job.id);
      if (found) {
        gMarkers.current.forEach((e) => e.info.close());
        found.info.open(gMap.current, found.marker);
      }
    } else if (mlMap.current) {
      mlMap.current.flyTo({ center: [job.coordinates.longitude, job.coordinates.latitude], zoom: 13 });
    }
  }

  const onlineDriverCount = liveDrivers.filter((d) => d.isOnline).length;

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <PageHeader
        title={fr ? 'Carte en direct — Flotte GPS & Chantiers' : 'Live Fleet Tracking & Job Map'}
        subtitle={
          fr
            ? `${onlineDriverCount} chauffeur(s) GPS en direct · cliquez sur un camion ou chantier pour centrer la carte.`
            : `${onlineDriverCount} live driver(s) sharing GPS · click any truck or job card to focus on the map.`
        }
      />
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center gap-3 text-xs">
        <div className="flex items-center gap-2 lg:w-80 shrink-0">
          <RouteIcon className="h-4 w-4 text-[#2563EB] shrink-0" />
          <div className="flex-1 min-w-0">
            <SearchableSelect
              value={selectedVehicleId}
              onChange={setSelectedVehicleId}
              placeholder={fr ? 'Choisir un véhicule pour voir son trajet…' : 'Select a vehicle to see its route…'}
              searchPlaceholder={fr ? 'Rechercher…' : 'Search…'} emptyLabel={fr ? 'Aucun résultat' : 'No matches found'}
              options={vehicleOptions.map((v) => ({ value: v.id, label: v.label }))}
            />
          </div>
        </div>
        {selectedVehicleId ? (
          <div className="flex-1 min-w-0 flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="font-bold">{selectedLabel}</span>
            {selectedJob ? (
              <>
                <span className="font-mono text-[#2563EB]">{selectedJob.jobNumber}</span>
                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-semibold uppercase text-[10px]">{selectedJob.status.replace('_', ' ')}</span>
                <span className="inline-flex items-center gap-1 text-[var(--text-muted)] min-w-0"><MapPinIcon className="h-3.5 w-3.5 shrink-0" /><span className="truncate max-w-[22rem]">{selectedJob.location ?? '—'}</span></span>
                {routeInfo && (
                  <span className="font-semibold">
                    🛣️ {routeInfo.distance} · ⏱ {routeInfo.duration}
                  </span>
                )}
                {selectedLive && (
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&origin=${selectedLive.latitude},${selectedLive.longitude}&destination=${encodeURIComponent(selectedJob.coordinates ? `${selectedJob.coordinates.latitude},${selectedJob.coordinates.longitude}` : (selectedJob.location ?? ''))}&travelmode=driving`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[var(--primary)] hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />{fr ? 'Ouvrir dans Google Maps' : 'Open in Google Maps'}
                  </a>
                )}
              </>
            ) : null}
            {routeNote && <span className="text-amber-700">{routeNote}</span>}
            <button type="button" onClick={() => setSelectedVehicleId('')} className="ml-auto inline-flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer">
              <X className="h-3.5 w-3.5" />{fr ? 'Effacer' : 'Clear'}
            </button>
          </div>
        ) : (
          <span className="text-[var(--text-muted)]">
            {fr ? 'Ou cliquez sur un camion sur la carte.' : 'Or click a truck on the map.'}
          </span>
        )}
      </div>
      <div className="relative">
        <div ref={container} className="h-[52vh] rounded-2xl border border-[var(--border)] overflow-hidden shadow-2xs" />
        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-wrap items-center gap-2 rounded-xl bg-white/95 dark:bg-slate-900/95 px-3 py-1.5 text-[11px] font-semibold shadow-md border border-[var(--border)]">
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> {fr ? 'Flotte en direct' : 'Live Truck / Driver'}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#2563EB]" /> {fr ? 'Position récente' : 'Recent GPS'}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red-500" /> {fr ? 'Chantier' : 'Job Site'}</span>
        </div>
      </div>

      {/* Live Fleet & Drivers GPS Strip */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            {fr ? 'Flotte & Chauffeurs en direct (GPS mobile)' : 'Live Fleet & Drivers (Mobile GPS)'} ({liveDrivers.length})
          </h2>
          <span className="text-[11px] text-[var(--text-muted)]">
            {liveConnected
              ? (fr ? 'Mise à jour GPS en temps réel' : 'Real-time GPS updates')
              : (fr ? 'Reconnexion · relève 15s' : 'Reconnecting · 15s fallback')}
          </span>
        </div>
        {liveDrivers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] p-4 text-xs text-[var(--text-muted)]">
            {fr
              ? 'Aucune position GPS mobile reçue au cours des dernières 24 heures. Dès qu’un chauffeur ouvre son application mobile avec la localisation activée, son camion apparaît ici en temps réel.'
              : 'No live mobile GPS pings received yet in the last 24 hours. As soon as a driver opens the Driver App with Location enabled, their live truck location appears here automatically.'}
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {liveDrivers.map((d) => (
              <div
                key={d.driverId}
                onClick={() => focusDriverOnMap(d)}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] hover:border-emerald-500/60 p-3.5 text-xs space-y-1.5 shadow-2xs cursor-pointer transition"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${d.isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-blue-500'}`} />
                    <strong className="truncate">{d.driverName}</strong>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${d.isOnline ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                    {d.isOnline ? 'LIVE' : timeAgoLabel(d.updatedAt, fr)}
                  </span>
                </div>
                <div className="text-[11px] font-medium text-[var(--text)]">
                  {d.truckUnit ? `${d.truckUnit}${d.truckPlate ? ` (${d.truckPlate})` : ''}` : (fr ? 'Mobile Chauffeur' : 'Driver Mobile')}
                  {d.jobNumber && (
                    <span className="ml-1.5 font-mono text-[#2563EB]">· {d.jobNumber}</span>
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span className="font-mono">
                    {d.latitude.toFixed(4)}, {d.longitude.toFixed(4)}
                    {d.accuracyM ? ` (±${Math.round(d.accuracyM)}m)` : ''}
                  </span>
                  <a
                    href={d.googleMapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 text-[var(--primary)] font-semibold hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" /> Maps
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-2.5">
          <h2 className="text-sm font-bold">{fr ? 'Chantiers actifs' : 'Active Job Destinations'} ({items.length})</h2>
          <div className="grid sm:grid-cols-2 gap-2.5">
            {items.map((x) => (
              <div
                key={x.id}
                onClick={() => focusJobOnMap(x)}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] hover:border-[#2563EB]/60 p-3.5 text-xs space-y-1 shadow-2xs cursor-pointer transition"
              >
                <div className="flex items-center justify-between">
                  <strong className="font-mono">{x.jobNumber}</strong>
                  <StatusBadge status={(x.status ?? 'assigned').toUpperCase()} locale={locale} />
                </div>
                <div className="font-semibold">{x.title}</div>
                <div className="text-[var(--text-muted)]">{x.location}</div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {x.driver?.fullName ?? '—'} {x.driver?.phoneE164 ? `(${x.driver.phoneE164})` : ''} · {x.vehicle ? `${x.vehicle.unitNumber} (${x.vehicle.plate})` : '—'}
                </div>
                <a href={x.navigationUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 text-[var(--primary)] font-semibold pt-1 hover:underline">
                  <ExternalLink className="h-3 w-3" /> Google Maps
                </a>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-2.5">
          <h2 className="text-sm font-bold">{fr ? 'Véhicules à la cour' : 'Idle / Yard Vehicles'} ({yardVehicles.length})</h2>
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)] text-xs shadow-2xs">
            {yardVehicles.map((v) => (
              <div key={v.id} className="p-3 flex justify-between items-center">
                <span className="font-semibold">{v.unitNumber} <span className="font-mono text-[var(--text-muted)] font-normal">({v.plate})</span></span>
                <StatusBadge status={v.status} locale={locale} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── 7. Secure Documents (§13) ──────────────────────────────────────────────
export function DocumentsPage() {
  const { accessToken, locale } = useAuthStore();
  const fr = locale === 'fr-CA';
  const [docQ, setDocQ] = useState('');
  const [docCat, setDocCat] = useState('');
  const [docOwner, setDocOwner] = useState('');
  const [items, setItems] = useState<Array<{ id: string; originalName: string; documentType: string; mimeType: string; sizeBytes: number; uploadedAt: string; driverId: string | null; truckId: string | null; driver: { id: string; fullName: string } | null; truck: { id: string; unitNumber: string; plate: string } | null }>>([]);
  const [drivers, setDrivers] = useState<Array<{ id: string; fullName: string }>>([]);
  const [trucks, setTrucks] = useState<Array<{ id: string; unitNumber: string; plate: string }>>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [docType, setDocType] = useState('OTHER');
  const [customDocType, setCustomDocType] = useState('');
  const [associationType, setAssociationType] = useState<'general' | 'driver' | 'truck'>('general');
  const [associationId, setAssociationId] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const load = () => accessToken && Promise.all([
    apiFetch<{ items: typeof items }>('/api/v1/documents', { token: accessToken }),
    apiFetch<{ items: typeof drivers }>('/api/v1/drivers', { token: accessToken }),
    apiFetch<{ items: typeof trucks }>('/api/v1/trucks', { token: accessToken }),
  ]).then(([documents, driverRows, truckRows]) => { setItems(documents.items); setDrivers(driverRows.items); setTrucks(truckRows.items); }).finally(() => setInitialLoading(false));
  useEffect(() => { void load(); }, [accessToken]);

  async function upload(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !file) return;
    const fd = new FormData();
    fd.append('file', await optimizeUpload(file));
    fd.append('documentType', docType === 'CUSTOM' ? customDocType.trim() : docType);
    if (associationType === 'driver' && associationId) fd.append('driverId', associationId);
    if (associationType === 'truck' && associationId) fd.append('truckId', associationId);
    await fetch(`${apiBase}/api/v1/documents`, {
      method: 'POST',
      credentials: 'include',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: fd,
    });
    setFile(null);
    setFormOpen(false);
    void load();
  }

  const ownerKey = (d: (typeof items)[number]) => (d.driverId ? `driver:${d.driverId}` : d.truckId ? `truck:${d.truckId}` : 'general');
  const ownerLabel = (d: (typeof items)[number]) => (d.driver ? `${fr ? 'Chauffeur' : 'Driver'} · ${d.driver.fullName}` : d.truck ? `${fr ? 'Camion' : 'Truck'} · ${d.truck.unitNumber} (${d.truck.plate})` : (fr ? 'Documents généraux' : 'General documents'));
  const visibleDocs = items.filter((d) => (!docCat || d.documentType === docCat) && (!docQ.trim() || `${d.originalName} ${d.documentType} ${d.uploadedAt}`.toLowerCase().includes(docQ.toLowerCase()))).filter((d) => !docOwner || (docOwner === 'general' ? ownerKey(d) === 'general' : docOwner === 'driver' ? Boolean(d.driverId) : docOwner === 'truck' ? Boolean(d.truckId) : ownerKey(d) === docOwner));
  const docGroups = Array.from(visibleDocs.reduce((groups, d) => {
    const key = ownerKey(d);
    const group = groups.get(key) ?? { label: ownerLabel(d), docs: [] as typeof items };
    group.docs.push(d);
    groups.set(key, group);
    return groups;
  }, new Map<string, { label: string; docs: typeof items }>()).values()).sort((a, b) => a.label.localeCompare(b.label));

  async function download(id: string) {
    if (!accessToken) return;
    const res = await fetch(`${apiBase}/api/v1/documents/${id}/file`, {
      credentials: 'include',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      <PageHeader
        title={fr ? 'Documents sécurisés' : 'Secure Documents'}
        subtitle={fr ? 'Images et PDF (max 12 Mo) servis uniquement via authentification serveur.' : 'Images and PDFs (max 12 MB) delivered exclusively through authenticated endpoints.'}
        actionLabel={fr ? 'Téléverser document' : 'Upload Document'}
        formOpen={formOpen}
        onToggleForm={() => setFormOpen((v) => !v)}
      />

      <CollapsibleFormPanel
        open={formOpen}
        title={fr ? 'Téléverser un fichier sécurisé' : 'Upload Secure File'}
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={upload} className="grid sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className={fieldLabel}>{fr ? 'Catégorie' : 'Document Type'}</label>
            <select className={fieldSelect} value={docType} onChange={(e) => setDocType(e.target.value)}>
              <option value="JOB_TICKET">Job Ticket / Proof</option>
              <option value="FUEL_RECEIPT">Fuel Receipt</option>
              <option value="MAINTENANCE_INVOICE">Maintenance Invoice</option>
              <option value="OTHER">General Document</option>
              <option value="CUSTOM">Custom document type</option>
            </select>
          </div>
          {docType === 'CUSTOM' && <div><label className={fieldLabel}>{fr ? 'Nom du type *' : 'Custom type name *'}</label><input required maxLength={24} className={fieldInput} value={customDocType} onChange={(e) => setCustomDocType(e.target.value)} /></div>}
          <div>
            <label className={fieldLabel}>{fr ? 'Classer sous' : 'Organize under'}</label>
            <select className={fieldSelect} value={associationType} onChange={(e) => { setAssociationType(e.target.value as 'general' | 'driver' | 'truck'); setAssociationId(''); }}>
              <option value="general">{fr ? 'Documents généraux' : 'General documents'}</option>
              <option value="driver">{fr ? 'Chauffeur' : 'Driver'}</option>
              <option value="truck">{fr ? 'Camion' : 'Truck'}</option>
            </select>
          </div>
          {associationType !== 'general' && <div><label className={fieldLabel}>{associationType === 'driver' ? (fr ? 'Chauffeur *' : 'Driver *') : (fr ? 'Camion *' : 'Truck *')}</label><select required className={fieldSelect} value={associationId} onChange={(e) => setAssociationId(e.target.value)}><option value="">—</option>{associationType === 'driver' ? drivers.map((driver) => <option key={driver.id} value={driver.id}>{driver.fullName}</option>) : trucks.map((truck) => <option key={truck.id} value={truck.id}>{truck.unitNumber} ({truck.plate})</option>)}</select></div>}
          <div>
            <label className={fieldLabel}>{fr ? 'Fichier (Image / PDF, max 12 Mo)' : 'File (Image / PDF, max 12 MB)'}</label>
            <FileUploadPicker
              file={file}
              onChange={setFile}
              required
              placeholder={fr ? 'Choisir un fichier' : 'Choose Document'}
              hint={fr ? 'PNG, JPG, PDF · max 12 Mo' : 'PNG, JPG, PDF · max 12 MB'}
            />
          </div>
          <div>
            <button type="submit" className={`${primaryBtn} w-full`}><Upload className="h-3.5 w-3.5" />{fr ? 'Téléverser' : 'Upload'}</button>
          </div>
        </form>
      </CollapsibleFormPanel>

      <SearchFilterBar
        query={docQ}
        onQueryChange={setDocQ}
        placeholder={fr ? 'Rechercher un nom de fichier, type…' : 'Search filename, document type…'}
        category={docCat}
        onCategoryChange={setDocCat}
        categories={[
          { value: '', label: fr ? 'Tous les types' : 'All document types' },
          ...Array.from(new Set(items.map((d) => d.documentType))).map((t) => ({ value: t, label: t })),
        ]}
        countLabel={`${visibleDocs.length}`}
      />

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs">
        <SearchableSelect
          value={docOwner}
          onChange={setDocOwner}
          placeholder={fr ? 'Tous (chauffeurs, camions, généraux)' : 'All (drivers, trucks, general)'}
          searchPlaceholder={fr ? 'Rechercher…' : 'Search…'} emptyLabel={fr ? 'Aucun résultat' : 'No matches found'}
          options={[
            { value: 'general', label: fr ? 'Documents généraux' : 'General documents' },
            { value: 'driver', label: fr ? 'Tous les chauffeurs' : 'All drivers' },
            ...drivers.map((driver) => ({ value: `driver:${driver.id}`, label: driver.fullName, badge: fr ? 'Chauffeur' : 'Driver', badgeTone: 'blue' as const })),
            { value: 'truck', label: fr ? 'Tous les camions' : 'All trucks' },
            ...trucks.map((truck) => ({ value: `truck:${truck.id}`, label: truck.unitNumber, sublabel: truck.plate, badge: fr ? 'Camion' : 'Truck', badgeTone: 'slate' as const })),
          ]}
        />
      </div>
      {initialLoading ? (
        <DataLoadingCard label={fr ? 'Chargement des documents…' : 'Loading documents…'} />
      ) : (
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] divide-y divide-[var(--border)] text-xs shadow-2xs">
        {docGroups.map((group) => (
          <Fragment key={group.label}>
          <div className="px-3.5 py-2 bg-blue-50/70 dark:bg-blue-950/20 font-bold text-blue-800 dark:text-blue-300">{group.label} · {group.docs.length}</div>
          {group.docs.map((d) => (
          <div key={d.id} className="p-3.5 flex items-center justify-between gap-2 hover:bg-[var(--bg)]/40">
            <div>
              <div className="font-semibold">{d.originalName}</div>
              <div className="text-[11px] text-[var(--text-muted)]">{d.documentType} · {d.driver?.fullName ?? (d.truck ? `${d.truck.unitNumber} (${d.truck.plate})` : (fr ? 'Général' : 'General'))} · {(d.sizeBytes / 1024).toFixed(1)} KB · {d.uploadedAt.slice(0, 10)}</div>
            </div>
            <button type="button" onClick={() => void download(d.id)} className={secondaryBtn}>
              <Download className="h-3.5 w-3.5" />{fr ? 'Ouvrir' : 'View'}
            </button>
          </div>
          ))}
          </Fragment>
        ))}
        {items.length === 0 && <div className="p-8 text-center text-[var(--text-muted)]">{fr ? 'Aucun document.' : 'No documents uploaded yet.'}</div>}
      </div>
      )}
    </div>
  );
}

// ── 9. Settings, Branding & User Hierarchy (§16 + §2) ──────────────────────
export function AppSettingsBrandingPage() {
  const { accessToken, user, locale, setCurrency } = useAuthStore();
  const fr = locale === 'fr-CA';
  const [settings, setSettings] = useState<Record<string, string>>({
    app_name: 'DP FleetCore',
    tagline: 'One Core. Total Control. Fleet Dispatching & Back-Office Unified.',
    currency: 'CAD',
    weekly_start_day: '1',
    support_email: 'info@dpfleetcore.com',
    company_yard: '100 Rue Principale, Montréal, QC',
  });
  const [users, setUsers] = useState<Array<{ id: string; email: string | null; displayName: string; role: string; active: boolean; isOwner?: boolean; isPlatformAdmin?: boolean; isSelf?: boolean }>>([]);
  /** User being edited inline (name, email, role, optional new password). */
  const [editUser, setEditUser] = useState<{ id: string; displayName: string; email: string; role: string; password: string } | null>(null);
  const [userBusy, setUserBusy] = useState<string | null>(null);
  const [userFormOpen, setUserFormOpen] = useState(false);
  const [newUser, setNewUser] = useState({ displayName: '', email: '', password: '', role: 'dispatcher' });
  const [testEmailTo, setTestEmailTo] = useState(user?.email ?? '');
  const [sendingTest, setSendingTest] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    if (!accessToken) return;
    void apiFetch<{ items: Array<{ key: string; value: unknown }> }>('/api/v1/app-settings', { token: accessToken })
      .then((r) => {
        const next = { ...settings };
        // The time zone now lives on the company (Region & time zone card), not in app settings.
        // Structured settings have their own screens (Region card, Job Bills "Deduction & taxes").
        for (const item of r.items) if (item.key !== 'timezone' && item.key !== 'job_bill_taxes') next[item.key] = String(item.value ?? '');
        setSettings(next);
        if (next.currency) setCurrency(next.currency);
      })
      .catch(() => undefined);
    void apiFetch<{ items: typeof users }>('/api/v1/users', { token: accessToken })
      .then((r) => setUsers(r.items))
      .catch(() => undefined);
  };
  useEffect(() => { load(); }, [accessToken]);

  async function saveSetting(key: string) {
    if (!accessToken) return;
    const val = key === 'weekly_start_day' ? Number(settings[key]) : settings[key];
    await apiFetch(`/api/v1/app-settings/${key}`, { method: 'PUT', token: accessToken, body: JSON.stringify({ value: val }) });
    if (key === 'currency' && settings.currency) {
      setCurrency(settings.currency);
    }
    setMsg(fr ? `Enregistré : ${key}` : `Saved ${key}`);
  }

  async function handleSendTestEmail(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !testEmailTo.trim()) return;
    setSendingTest(true);
    setMsg('');
    try {
      await apiFetch('/api/v1/app-settings/test-email', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ to: testEmailTo.trim() }),
      });
      setMsg(fr ? `Courriel test envoyé depuis info@dpfleetcore.com vers ${testEmailTo.trim()}.` : `Test email sent from info@dpfleetcore.com to ${testEmailTo.trim()}.`);
    } catch (x) {
      setMsg(x instanceof ApiClientError ? `${x.code}: ${x.messageKey}` : 'Failed to send test email');
    } finally {
      setSendingTest(false);
    }
  }

  async function createUser(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    try {
      const created = await apiFetch<{ welcomeEmailSent?: boolean | null }>('/api/v1/users', { method: 'POST', token: accessToken, body: JSON.stringify(newUser) });
      const to = newUser.email.trim();
      setNewUser({ displayName: '', email: '', password: '', role: 'dispatcher' });
      setUserFormOpen(false);
      setMsg(created.welcomeEmailSent
        ? (fr ? `Utilisateur créé. Les identifiants ont été envoyés par courriel à ${to}.` : `User created. Login details were emailed to ${to}.`)
        : created.welcomeEmailSent === false
          ? (fr ? `Utilisateur créé, mais le courriel n’a pas pu être envoyé à ${to}. Transmettez-lui ses identifiants vous-même.` : `User created, but the email to ${to} could not be sent. Please share the login details yourself.`)
          : (fr ? 'Utilisateur créé.' : 'User created.'));
      load();
    } catch (x) {
      setMsg(x instanceof ApiClientError ? `${x.code}: ${x.messageKey}` : 'Failed');
    }
  }

  const assignableRoles = user?.role === 'super_admin'
    ? ['super_admin', 'admin', 'dispatcher', 'supervisor', 'driver', 'client', 'report_viewer']
    : ['dispatcher', 'supervisor', 'driver', 'client', 'report_viewer'];
  const roleLabel = (r: string) => ({
    super_admin: fr ? 'Super administrateur' : 'Super admin',
    admin: fr ? 'Administrateur' : 'Admin',
    dispatcher: fr ? 'Répartiteur' : 'Dispatcher',
    supervisor: fr ? 'Superviseur (flotte et entretien)' : 'Supervisor (fleet & maintenance)',
    driver: fr ? 'Chauffeur' : 'Driver',
    client: 'Client',
    report_viewer: fr ? 'Lecteur de rapports' : 'Report viewer',
  } as Record<string, string>)[r] ?? r;

  // ── User management permissions (the server enforces the same rules) ──
  const isSuper = user?.role === 'super_admin';
  type CompanyUser = (typeof users)[number];
  const canEditUser = (u: CompanyUser) => {
    if (isSuper) return true;
    if (u.isOwner || u.isPlatformAdmin) return false;
    return assignableRoles.includes(u.role);
  };
  const canDeactivateUser = (u: CompanyUser) => canEditUser(u) && !u.isSelf && !u.isOwner;
  // Super admins never delete (deactivate only); super admin accounts are never deleted; drivers live on the Drivers page.
  const canDeleteUser = (u: CompanyUser) => !isSuper && canEditUser(u) && !u.isSelf && !u.isOwner && !u.isPlatformAdmin && u.role !== 'driver';
  const userError = (x: unknown) => {
    const code = x instanceof ApiClientError ? x.code : '';
    const map: Record<string, [string, string]> = {
      COMPANY_OWNER_PROTECTED: ['Le compte principal de l’entreprise ne peut pas être modifié ici.', 'The company’s main account can’t be changed here.'],
      CANNOT_DELETE_SELF: ['Vous ne pouvez pas supprimer votre propre compte.', 'You can’t delete your own account.'],
      CANNOT_DEACTIVATE_SELF: ['Vous ne pouvez pas désactiver votre propre compte.', 'You can’t deactivate your own account.'],
      LAST_ADMIN: ['Impossible : c’est le dernier administrateur actif.', 'Not possible: this is the last active admin.'],
      SUPER_ADMIN_DEACTIVATE_ONLY: ['Les super administrateurs peuvent seulement désactiver des comptes.', 'Super admins can only deactivate accounts, not delete them.'],
      SUPER_ADMIN_NOT_DELETABLE: ['Un compte super administrateur ne peut pas être supprimé, seulement désactivé.', 'A super admin account can’t be deleted, only deactivated.'],
      USE_DRIVERS_PAGE: ['Gérez les chauffeurs depuis la page Chauffeurs.', 'Manage drivers from the Drivers page.'],
      EMAIL_ALREADY_IN_USE: ['Ce courriel est déjà utilisé.', 'This email is already in use.'],
      ROLE_HIERARCHY_VIOLATION: ['Vous n’avez pas la permission de gérer ce compte.', 'You don’t have permission to manage this account.'],
    };
    const pair = map[code];
    return pair ? (fr ? pair[0] : pair[1]) : x instanceof ApiClientError ? `${x.code}: ${x.messageKey}` : (fr ? 'Échec.' : 'Failed.');
  };

  async function saveUserEdit(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !editUser) return;
    const original = users.find((u) => u.id === editUser.id);
    const payload: Record<string, string> = {};
    if (editUser.displayName.trim() && editUser.displayName.trim() !== original?.displayName) payload.displayName = editUser.displayName.trim();
    if (editUser.email.trim() && editUser.email.trim().toLowerCase() !== (original?.email ?? '').toLowerCase()) payload.email = editUser.email.trim();
    if (editUser.role !== original?.role) payload.role = editUser.role;
    if (editUser.password) payload.password = editUser.password;
    if (!Object.keys(payload).length) { setEditUser(null); return; }
    setUserBusy(editUser.id);
    try {
      const r = await apiFetch<{ emailSent?: boolean | null }>(`/api/v1/users/${editUser.id}`, { method: 'PATCH', token: accessToken, body: JSON.stringify(payload) });
      const to = payload.email ?? original?.email ?? '';
      setMsg(r.emailSent
        ? (fr ? `Compte mis à jour. Les changements${payload.password ? ' et le nouveau mot de passe' : ''} ont été envoyés par courriel à ${to}.` : `Account updated. The changes${payload.password ? ' and the new password' : ''} were emailed to ${to}.`)
        : r.emailSent === false
          ? (fr ? `Compte mis à jour, mais le courriel n’a pas pu être envoyé à ${to}.${payload.password ? ' Communiquez le nouveau mot de passe vous-même.' : ''}` : `Account updated, but the email to ${to} could not be sent.${payload.password ? ' Please share the new password yourself.' : ''}`)
          : (fr ? 'Compte mis à jour.' : 'Account updated.'));
      setEditUser(null);
      load();
    } catch (x) {
      setMsg(userError(x));
    } finally {
      setUserBusy(null);
    }
  }

  async function setUserActive(u: CompanyUser, active: boolean) {
    if (!accessToken) return;
    if (!active) {
      const ok = await appConfirm({ title: fr ? `Désactiver ${u.displayName} ?` : `Deactivate ${u.displayName}?`, message: fr ? 'La personne sera déconnectée et ne pourra plus se connecter. Vous pourrez réactiver le compte.' : 'They’ll be signed out and can no longer sign in. You can reactivate the account later.', tone: 'danger', confirmLabel: fr ? 'Désactiver' : 'Deactivate', cancelLabel: fr ? 'Annuler' : 'Cancel' });
      if (!ok) return;
    }
    setUserBusy(u.id);
    try {
      const r = await apiFetch<{ emailSent?: boolean | null }>(`/api/v1/users/${u.id}/${active ? 'activate' : 'deactivate'}`, { method: 'POST', token: accessToken });
      const done = active ? (fr ? `${u.displayName} réactivé.` : `${u.displayName} reactivated.`) : (fr ? `${u.displayName} désactivé.` : `${u.displayName} deactivated.`);
      setMsg(`${done} ${r.emailSent ? (fr ? 'Un courriel l’en a informé.' : 'They were notified by email.') : r.emailSent === false ? (fr ? 'Le courriel n’a pas pu être envoyé.' : 'The notification email could not be sent.') : ''}`.trim());
      load();
    } catch (x) {
      setMsg(userError(x));
    } finally {
      setUserBusy(null);
    }
  }

  async function deleteUser(u: CompanyUser) {
    if (!accessToken) return;
    const ok = await appConfirm({ title: fr ? `Supprimer ${u.displayName} ?` : `Delete ${u.displayName}?`, message: fr ? 'Le compte est retiré de l’entreprise et sa connexion fermée. L’historique est conservé.' : 'The account is removed from the company and its login closed. Its history is kept.', tone: 'danger', confirmLabel: fr ? 'Supprimer' : 'Delete', cancelLabel: fr ? 'Annuler' : 'Cancel' });
    if (!ok) return;
    setUserBusy(u.id);
    try {
      await apiFetch(`/api/v1/users/${u.id}`, { method: 'DELETE', token: accessToken });
      setMsg(fr ? `${u.displayName} supprimé. Un courriel l’en informe.` : `${u.displayName} deleted. They’re notified by email.`);
      if (editUser?.id === u.id) setEditUser(null);
      load();
    } catch (x) {
      setMsg(userError(x));
    } finally {
      setUserBusy(null);
    }
  }

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <PageHeader
        title={fr ? 'Paramètres, Image de marque & Utilisateurs' : 'Settings, Branding & Users'}
        subtitle={fr ? 'Configuration entreprise, jour de début de semaine et gestion des rôles.' : 'Company configuration, weekly payroll start day, and role-hierarchy user management.'}
        actionLabel={fr ? 'Nouvel utilisateur' : 'Create User'}
        formOpen={userFormOpen}
        onToggleForm={() => setUserFormOpen((v) => !v)}
      />

      {msg && <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-800">{msg}</div>}

      <CollapsibleFormPanel
        open={userFormOpen}
        title={fr ? 'Créer un compte utilisateur' : 'Create User Account'}
        subtitle={fr ? 'Les rôles disponibles respectent la hiérarchie serveur (§2).' : 'Assignable roles follow strict server-enforced hierarchy (§2).'}
        onClose={() => setUserFormOpen(false)}
      >
        <form onSubmit={createUser} className="grid sm:grid-cols-4 gap-3 items-end">
          <div><label className={fieldLabel}>{fr ? 'Nom complet *' : 'Full name *'}</label><input required className={fieldInput} value={newUser.displayName} onChange={(e) => setNewUser({ ...newUser, displayName: e.target.value })} /></div>
          <div><label className={fieldLabel}>Email *</label><input required type="email" className={fieldInput} value={newUser.email} onChange={(e) => setNewUser({ ...newUser, email: e.target.value })} /></div>
          <div><label className={fieldLabel}>{fr ? 'Mot de passe (min 8) *' : 'Password (min 8) *'}</label><PasswordInput isFr={fr} required minLength={8} autoComplete="new-password" value={newUser.password} onChange={(password) => setNewUser({ ...newUser, password })} /></div>
          <div>
            <label className={fieldLabel}>{fr ? 'Rôle *' : 'Role *'}</label>
            <select className={fieldSelect} value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}>
              {assignableRoles.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
            </select>
            {newUser.role === 'supervisor' && (
              <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                {fr ? 'Accès : tableau de bord flotte, camions et entretien seulement.' : 'Access: fleet dashboard, trucks and maintenance only.'}
              </p>
            )}
          </div>
          <div className="sm:col-span-4 flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
            <button type="button" onClick={() => setUserFormOpen(false)} className={secondaryBtn}>{fr ? 'Annuler' : 'Cancel'}</button>
            <button type="submit" className={primaryBtn}>{fr ? 'Créer utilisateur' : 'Create User'}</button>
          </div>
        </form>
      </CollapsibleFormPanel>

      {accessToken && <RegionSettingsCard token={accessToken} isFr={fr} />}

      {accessToken && <SampleDataCard token={accessToken} isFr={fr} />}

      <NotificationPreferencesCard variant="admin" />

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 text-xs shadow-2xs">
        <h2 className="text-sm font-bold flex items-center gap-1.5"><ShieldCheck className="h-4 w-4" /> {fr ? 'Configuration & Image de marque' : 'Branding & App Configuration'}</h2>
        <div className="grid sm:grid-cols-2 gap-3.5">
          {Object.entries(settings).map(([k, v]) => (
            <div key={k} className="flex gap-2 items-end">
              <div className="flex-1">
                <label className={fieldLabel}>{k}</label>
                {k === 'currency' ? (
                  <select className={fieldSelect} value={v} onChange={(e) => setSettings({ ...settings, [k]: e.target.value })}>
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>{c.label}</option>
                    ))}
                  </select>
                ) : k === 'weekly_start_day' ? (
                  <select className={fieldSelect} value={v} onChange={(e) => setSettings({ ...settings, [k]: e.target.value })}>
                    <option value="0">Sunday (0)</option>
                    <option value="1">Monday (1)</option>
                    <option value="2">Tuesday (2)</option>
                    <option value="3">Wednesday (3)</option>
                    <option value="4">Thursday (4)</option>
                    <option value="5">Friday (5)</option>
                    <option value="6">Saturday (6)</option>
                  </select>
                ) : (
                  <input className={fieldInput} value={v} onChange={(e) => setSettings({ ...settings, [k]: e.target.value })} />
                )}
              </div>
              <button type="button" onClick={() => void saveSetting(k)} className={primaryBtn}>{fr ? 'Sauver' : 'Save'}</button>
            </div>
          ))}
        </div>
        <div className="pt-4 border-t border-[var(--border)] flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="font-bold text-xs">{fr ? 'Courriel système : info@dpfleetcore.com' : 'System Email: info@dpfleetcore.com'}</div>
            <div className="text-[11px] text-[var(--text-muted)]">
              {fr
                ? 'Envoyez un courriel test pour vérifier la livraison SMTP (inscriptions, approbations, accès chauffeurs).'
                : 'Send a live test email to verify delivery for registrations, approvals, and driver credentials.'}
            </div>
          </div>
          <form onSubmit={handleSendTestEmail} className="flex items-center gap-2 w-full sm:w-auto">
            <input
              type="email"
              required
              value={testEmailTo}
              onChange={(e) => setTestEmailTo(e.target.value)}
              placeholder="recipient@example.com"
              className={`${fieldInput} sm:w-64`}
            />
            <button type="submit" disabled={sendingTest} className={primaryBtn}>
              {sendingTest ? (fr ? 'Envoi…' : 'Sending…') : fr ? 'Tester' : 'Send Test'}
            </button>
          </form>
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3 text-xs shadow-2xs">
        <h2 className="text-sm font-bold flex items-center gap-1.5"><Users className="h-4 w-4" /> {fr ? 'Utilisateurs de l’entreprise' : 'Company Users'} ({users.length})</h2>
        <p className="text-[11px] text-[var(--text-muted)]">
          {isSuper
            ? (fr ? 'Super administrateur : vous pouvez modifier et désactiver tous les comptes (pas de suppression).' : 'Super admin: you can edit and deactivate every account (no deleting).')
            : (fr ? 'Vous gérez les comptes de votre entreprise. Le compte principal et votre propre compte sont protégés; les chauffeurs se gèrent depuis la page Chauffeurs.' : 'You manage your company’s accounts. The main account and your own account are protected; drivers are managed on the Drivers page.')}
        </p>
        <div className="divide-y divide-[var(--border)]">
          {users.map((u) => {
            const busy = userBusy === u.id;
            const editing = editUser?.id === u.id;
            const actionBtn = 'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer disabled:opacity-50';
            return (
            <div key={u.id} className="py-2.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <strong className="text-sm">{u.displayName}</strong>
                    {u.isSelf && <span className="rounded-full bg-blue-100 text-blue-800 px-2 py-0.5 text-[10px] font-bold">{fr ? 'Vous' : 'You'}</span>}
                    {u.isOwner && <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">{fr ? 'Compte principal' : 'Main account'}</span>}
                    {u.isPlatformAdmin && <span className="rounded-full bg-violet-100 text-violet-800 px-2 py-0.5 text-[10px] font-bold">{fr ? 'Plateforme' : 'Platform'}</span>}
                  </div>
                  <span className="font-mono text-[var(--text-muted)] break-all">{u.email}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg)] border border-[var(--border)]">{roleLabel(u.role)}</span>
                  <span className={u.active ? 'text-emerald-600 font-semibold' : 'text-red-600 font-semibold'}>{u.active ? (fr ? 'actif' : 'active') : (fr ? 'inactif' : 'inactive')}</span>
                  {canEditUser(u) && u.role !== 'driver' && (
                    <button type="button" disabled={busy} onClick={() => setEditUser(editing ? null : { id: u.id, displayName: u.displayName, email: u.email ?? '', role: u.role, password: '' })}
                      className={`${actionBtn} border-[var(--border)] hover:bg-[var(--bg)]`}>
                      <Pencil className="h-3 w-3" /> {fr ? 'Modifier' : 'Edit'}
                    </button>
                  )}
                  {canDeactivateUser(u) && (
                    <button type="button" disabled={busy} onClick={() => void setUserActive(u, !u.active)}
                      className={`${actionBtn} ${u.active ? 'border-amber-300 text-amber-800 hover:bg-amber-50' : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'}`}>
                      {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                      {u.active ? (fr ? 'Désactiver' : 'Deactivate') : (fr ? 'Réactiver' : 'Reactivate')}
                    </button>
                  )}
                  {canDeleteUser(u) && (
                    <button type="button" disabled={busy} onClick={() => void deleteUser(u)} className={`${actionBtn} border-red-300 text-red-600 hover:bg-red-50`}>
                      <Trash2 className="h-3 w-3" /> {fr ? 'Supprimer' : 'Delete'}
                    </button>
                  )}
                </div>
              </div>
              {editing && editUser && (
                <form onSubmit={saveUserEdit} className="grid sm:grid-cols-4 gap-3 items-end rounded-xl border border-[var(--primary,#2563eb)]/30 bg-[var(--bg)]/50 p-3">
                  <div><label className={fieldLabel}>{fr ? 'Nom complet' : 'Full name'}</label><input required className={fieldInput} value={editUser.displayName} onChange={(e) => setEditUser({ ...editUser, displayName: e.target.value })} /></div>
                  <div><label className={fieldLabel}>Email</label><input required type="email" className={fieldInput} value={editUser.email} onChange={(e) => setEditUser({ ...editUser, email: e.target.value })} /></div>
                  <div>
                    <label className={fieldLabel}>{fr ? 'Rôle' : 'Role'}</label>
                    <select className={fieldSelect} value={editUser.role} disabled={u.isSelf} onChange={(e) => setEditUser({ ...editUser, role: e.target.value })}>
                      {[...new Set([editUser.role, ...assignableRoles.filter((r) => r !== 'driver')])].map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={fieldLabel}>{fr ? 'Nouveau mot de passe (optionnel)' : 'New password (optional)'}</label>
                    <PasswordInput isFr={fr} minLength={8} autoComplete="new-password" placeholder={fr ? 'Laisser vide pour conserver' : 'Leave blank to keep'} value={editUser.password} onChange={(password) => setEditUser({ ...editUser, password })} />
                  </div>
                  <div className="sm:col-span-4 flex justify-end gap-2">
                    <button type="button" onClick={() => setEditUser(null)} className={secondaryBtn}>{fr ? 'Annuler' : 'Cancel'}</button>
                    <button type="submit" disabled={busy} className={primaryBtn}>{busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}{fr ? 'Enregistrer' : 'Save changes'}</button>
                  </div>
                </form>
              )}
            </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
