import { appConfirm, appPrompt } from '../components/ui/AppDialog';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { PasteMessagePanel, FillBadge } from '../features/dispatch-message/PasteMessagePanel.tsx';
import { dirtyFields, planFill, tr, withoutConflicts, type FillPlan, type FormField, type FormValues } from '../features/dispatch-message/fill.ts';
import { TRUCK_CATEGORIES, type ParseResult } from '../shared/dispatch-message/parse.ts';
import type { Span } from '../shared/sms/text.ts';
import { detectMessageLanguage, needsTranslation } from '../shared/dispatch-message/language.ts';
import { useLocation, useNavigate } from 'react-router';
import { SearchableSelect } from '../components/ui/WorkspacePrimitives.tsx';
import { LocationSearchInput } from '../components/ui/LocationSearchInput.tsx';
import { JobDetailsModal } from '../components/ui/JobDetailsModal.tsx';
import { useFleetPartners } from '../features/fleet/useFleetPartners.ts';
import {
  Plus,
  Truck,
  UserCheck,
  AlertTriangle,
  CalendarRange,
  MapPin,
  Clock,
  ShieldAlert,
  History,
  Trash2,
  RotateCcw,
  Search,
  X,
  Loader2,
} from 'lucide-react';
import { apiFetch, ApiClientError } from '../services/api/client.ts';
import { useLiveRefresh } from '../hooks/useLiveRefresh.ts';
import { useAuthStore } from '../stores/authStore.ts';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { describeJobError } from '../features/dispatch/jobErrorMessage.ts';

/** Today as YYYY-MM-DD on the dispatcher’s own calendar (toISOString() is UTC and gives tomorrow in the evening). */
function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const JOB_TYPES = ['Excavation', 'Asphalte/Planage', 'Béton liquide', 'Gros calibre', 'Double', 'Neige'];
const SEMI_TRUCK_TYPES = ['Semi 3 Axle', 'Semi 4 Axle', 'Flow Boy'];
const ALL_TRUCK_TYPES = [...new Set([...SEMI_TRUCK_TYPES, ...TRUCK_CATEGORIES])];
const ALL_STATUSES = [
  'requested',
  'scheduled',
  'assigned',
  'accepted',
  'en_route',
  'arrived',
  'working',
  'on_break',
  'completed',
  'approved',
  'closed',
  'cancelled',
] as const;

interface JobItem {
  id: string;
  jobNumber: string;
  title: string | null;
  clientId: string | null;
  clientNameSnapshot: string | null;
  jobType: string | null;
  serviceDate: string;
  startTime: string | null;
  endTime: string | null;
  priority: string;
  status: string;
  location: string | null;
  googleMapsUrl: string | null;
  truckType: string | null;
  truckQuantity: number;
  billingMethod: string | null;
  assignedDriverId: string | null;
  assignedVehicleId: string | null;
  assignedDriver?: { id: string; fullName: string; phoneE164: string | null } | null;
  assignedVehicle?: { id: string; unitNumber: string; plate: string; status: string; vehicleType?: string | null; equipmentType?: { labelEn: string; labelFr: string } } | null;
  instructions: string | null;
  clientReference?: string | null;
  foremanName?: string | null;
  pickupLocation?: string | null;
  dumpLocation?: string | null;
  materialText?: string | null;
  originalSms?: string | null;
  travelHours: string | null;
  workHours: string | null;
  navigationUrl?: string;
  lockVersion: number;
}

interface TimelineEntry {
  id: string;
  oldStatus: string;
  newStatus: string;
  notes: string | null;
  createdAt: string;
}

type DriverEmailResult = { sent: true; to: string } | { sent: false; reason: string; to?: string };

export function DispatchPage() {
  const { accessToken, user, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const canOverride = Boolean(user?.abilities?.includes('override_locked_jobs'));
  const canDeleteJobs = Boolean(user?.abilities?.includes('delete_jobs'));

  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [clients, setClients] = useState<Array<{ id: string; name: string; aliases?: unknown }>>([]);
  const [drivers, setDrivers] = useState<Array<{ id: string; fullName: string; status?: string }>>([]);
  const [trucks, setTrucks] = useState<Array<{ id: string; unitNumber: string; plate: string; status: string; assignedDriverId?: string | null; cardHint?: string | null; businessPartnerName?: string | null; vehicleType?: string | null; equipmentType?: { labelEn: string; labelFr: string } }>>([]);
  const [savedJobTypes, setSavedJobTypes] = useState<string[]>(JOB_TYPES);
  const [statusFilter, setStatusFilter] = useState('');
  const [jobTypeFilter, setJobTypeFilter] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [recycleOpen, setRecycleOpen] = useState(false);
  const [recycleItems, setRecycleItems] = useState<Array<JobItem & { deletedAt: string; deleteReason: string | null; daysLeft: number; client?: { name: string } | null }>>([]);
  const [recycleLoading, setRecycleLoading] = useState(false);
  const [clientFilter, setClientFilter] = useState('');
  const [driverFilter, setDriverFilter] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editJob, setEditJob] = useState<JobItem | null>(null);
  const [detailJob, setDetailJob] = useState<JobItem | null>(null);
  const [reassignJob, setReassignJob] = useState<JobItem | null>(null);
  const [reassignDriverId, setReassignDriverId] = useState('');
  const [reassignVehicleId, setReassignVehicleId] = useState('');
  const [reassignReason, setReassignReason] = useState('');
  const [reassignError, setReassignError] = useState<string | null>(null);
  const [reassignBusy, setReassignBusy] = useState(false);
  const [timelineJob, setTimelineJob] = useState<JobItem | null>(null);
  const [timeline, setTimeline] = useState<TimelineEntry[]>([]);
  const [overrideTarget, setOverrideTarget] = useState<JobItem | null>(null);
  const [overrideStatus, setOverrideStatus] = useState('scheduled');
  const [overrideReason, setOverrideReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const fleetPartners = useFleetPartners(accessToken);
  const [initialLoading, setInitialLoading] = useState(true);

  // Create/Edit job form state
  const [title, setTitle] = useState('');
  const [clientId, setClientId] = useState('');
  const [jobType, setJobType] = useState(JOB_TYPES[0]!);
  const [jobDate, setJobDate] = useState(() => todayLocal());
  const [startTime, setStartTime] = useState('07:00');
  const [endTime, setEndTime] = useState('16:00');
  const [location, setLocation] = useState('');
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [truckType, setTruckType] = useState(SEMI_TRUCK_TYPES[0]!);
  const [truckQuantity, setTruckQuantity] = useState(1);
  const [billingMethod, setBillingMethod] = useState('by_hour');
  const [assignedDriverId, setAssignedDriverId] = useState('');
  const [assignedVehicleId, setAssignedVehicleId] = useState('');
  const [instructions, setInstructions] = useState('');
  const [editOverrideReason, setEditOverrideReason] = useState('');
  // Fields filled from a pasted client message
  const [clientReference, setClientReference] = useState('');
  const [foremanName, setForemanName] = useState('');
  const [pickupLocation, setPickupLocation] = useState('');
  const [dumpLocation, setDumpLocation] = useState('');
  const [materialText, setMaterialText] = useState('');
  const [originalSms, setOriginalSms] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [sourceMessageTranslated, setSourceMessageTranslated] = useState('');
  const [translating, setTranslating] = useState(false);
  const [sourceLanguage, setSourceLanguage] = useState<'fr' | 'en' | 'unknown' | ''>('');
  const [fillMeta, setFillMeta] = useState<Pick<FillPlan, 'confidence' | 'sources'>>({ confidence: {}, sources: {} });
  const [highlight, setHighlight] = useState<Span | null>(null);
  /** Form values right after open / last fill: anything different since then was edited by the dispatcher. */
  const baselineRef = useRef<FormValues | null>(null);

  const formValues = (): FormValues => ({
    clientId, clientReference, jobDate, startTime, truckQuantity, truckType, location, foremanName,
    pickupLocation, materialText, dumpLocation, jobType, billingMethod, instructions,
  });
  /** Latest form values, read by the async translation callback. */
  const latestRef = useRef<FormValues | null>(null);
  latestRef.current = formValues();
  const setters: Record<FormField, (v: string | number) => void> = {
    clientId: (v) => setClientId(String(v)), clientReference: (v) => setClientReference(String(v)), jobDate: (v) => setJobDate(String(v)),
    startTime: (v) => setStartTime(String(v)), truckQuantity: (v) => setTruckQuantity(Number(v)), truckType: (v) => setTruckType(String(v)),
    location: (v) => setLocation(String(v)), foremanName: (v) => setForemanName(String(v)), pickupLocation: (v) => setPickupLocation(String(v)),
    materialText: (v) => setMaterialText(String(v)), dumpLocation: (v) => setDumpLocation(String(v)), jobType: (v) => setJobType(String(v)),
    billingMethod: (v) => setBillingMethod(String(v)), instructions: (v) => setInstructions(String(v)),
  };
  const FIELD_LABEL: Record<FormField, string> = {
    clientId: 'Client', clientReference: tr(locale, 'dispatchMessage.field.clientJobRef'), jobDate: 'Date', startTime: isFr ? 'Début' : 'Start',
    truckQuantity: isFr ? 'Qté' : 'Qty', truckType: isFr ? 'Catégorie camion' : 'Truck type', location: isFr ? 'Adresse' : 'Location',
    foremanName: tr(locale, 'dispatchMessage.field.siteContact'), pickupLocation: tr(locale, 'dispatchMessage.field.pickupLocation'),
    materialText: tr(locale, 'dispatchMessage.field.material'), dumpLocation: tr(locale, 'dispatchMessage.field.dumpLocation'),
    jobType: isFr ? 'Type de travail' : 'Job type', billingMethod: isFr ? 'Facturation' : 'Billing', instructions: 'Instructions',
  };

  async function handleParsed(result: ParseResult, text: string) {
    const current = formValues();
    const dirty = dirtyFields(current, baselineRef.current ?? current);
    let plan = planFill(result, current, dirty, { jobTypes: JOB_TYPES });
    if (plan.conflicts.length) {
      const ok = await appConfirm({
        title: tr(locale, 'dispatchMessage.panelTitle'),
        message: tr(locale, 'dispatchMessage.confirmOverwrite', { fields: plan.conflicts.map((f) => FIELD_LABEL[f]).join(', ') }),
        tone: 'warning',
      });
      if (!ok) plan = withoutConflicts(plan);
    }
    for (const [f, v] of Object.entries(plan.values) as [FormField, string | number][]) setters[f](v);
    baselineRef.current = { ...current, ...plan.values };
    setFillMeta({ confidence: plan.confidence, sources: plan.sources });
    setOriginalSms(text);
    setSourceMessageTranslated('');
    setSourceLanguage(detectMessageLanguage(text));
    setFormError(null);
    if (needsTranslation(text, locale)) void translateFilled(text, { ...current, ...plan.values });
  }

  /** Silent translation of the free-text fields (D-24). Never blocks saving; failures keep the original. */
  async function translateFilled(text: string, filled: FormValues) {
    if (!accessToken) return;
    setTranslating(true);
    try {
      const t = await apiFetch<{ translated: boolean; instructions: string | null; material: string | null; messageTranslated: string | null }>(
        '/api/v1/translate', { method: 'POST', token: accessToken, body: JSON.stringify({ text, locale }) });
      if (!t.translated) return;
      const now = latestRef.current;
      // Replace only what the dispatcher has not touched since the fill.
      if (t.instructions && now?.instructions === filled.instructions) setInstructions(t.instructions);
      if (t.material && now?.materialText === filled.materialText) setMaterialText(t.material);
      setSourceMessageTranslated(t.messageTranslated ?? '');
    } catch (err) {
      console.warn('translation skipped', err);
    } finally {
      setTranslating(false);
    }
  }

  async function createClientFromMessage(name: string) {
    if (!accessToken) return;
    const finalName = await appPrompt({ title: tr(locale, 'dispatchMessage.createClient', { name }), input: { label: 'Client', required: true, defaultValue: name } });
    if (!finalName?.trim()) return;
    try {
      const created = await apiFetch<{ id?: string }>('/api/v1/clients', { method: 'POST', token: accessToken, body: JSON.stringify({ name: finalName.trim() }) });
      const cRes = await apiFetch<{ items: Array<{ id: string; name: string; aliases?: unknown }> }>('/api/v1/clients', { token: accessToken });
      setClients(cRes.items);
      const newId = created.id ?? cRes.items.find((c) => c.name === finalName.trim())?.id;
      if (newId) setClientId(newId);
    } catch (err) {
      setFormError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Failed to create client');
    }
  }

  /** Focus/hover on a filled field highlights where it came from in the pasted text. */
  const srcProps = (f: FormField) => ({
    onFocusCapture: () => setHighlight(fillMeta.sources[f] ?? null),
    onMouseEnter: () => setHighlight(fillMeta.sources[f] ?? null),
  });
  const badge = (f: FormField) => (
    <>
      <FillBadge confidence={fillMeta.confidence[f]} locale={locale} />
      {translating && (f === 'instructions' || f === 'materialText') && (fillMeta.confidence[f] !== undefined) && (
        <span role="status" className="ml-1.5 inline-flex items-center gap-1 text-[10px] font-medium text-[var(--text-muted)]">
          <Loader2 className="h-3 w-3 animate-spin" />{tr(locale, 'dispatchMessage.translating')}
        </span>
      )}
    </>
  );

  function notify(msg: string, ms = 3500) {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), ms);
  }

  /** One line telling the dispatcher whether the driver got the job by email. */
  function driverEmailNote(result: DriverEmailResult | null | undefined): string {
    if (!result) return '';
    if (result.sent) return isFr ? ` Envoyé par courriel au chauffeur (${result.to}).` : ` Emailed to the driver (${result.to}).`;
    const reasons: Record<string, [string, string]> = {
      NO_EMAIL: ['Le chauffeur n’a pas d’adresse courriel — non envoyé.', 'The driver has no email address — not emailed.'],
      EMAIL_OPT_OUT: ['Le chauffeur a désactivé les courriels.', 'The driver turned email notifications off.'],
      SMTP_NOT_CONFIGURED: ['Courriel non configuré sur le serveur.', 'Email is not configured on the server.'],
      SEND_FAILED: ['Échec de l’envoi du courriel au chauffeur.', 'Sending the email to the driver failed.'],
    };
    const pair = reasons[result.reason];
    return pair ? ` ${isFr ? pair[0] : pair[1]}` : '';
  }

  async function load() {
    if (!accessToken) return;
    const [jRes, cRes, dRes, tRes, jtRes] = await Promise.all([
      apiFetch<{ items: JobItem[] }>('/api/v1/jobs', { token: accessToken }),
      apiFetch<{ items: Array<{ id: string; name: string; aliases?: unknown }> }>('/api/v1/clients', { token: accessToken }),
      apiFetch<{ items: Array<{ id: string; fullName: string; status?: string }> }>('/api/v1/drivers', { token: accessToken }),
      apiFetch<{ items: Array<{ id: string; unitNumber: string; plate: string; status: string; assignedDriverId?: string | null; cardHint?: string | null; businessPartnerName?: string | null; vehicleType?: string | null; equipmentType?: { labelEn: string; labelFr: string } }> }>('/api/v1/trucks', { token: accessToken }),
      apiFetch<{ items: string[] }>('/api/v1/job-types', { token: accessToken }).catch(() => ({ items: [...JOB_TYPES] })),
    ]);
    setJobs(jRes.items);
    setClients(cRes.items);
    setDrivers(dRes.items);
    setTrucks(tRes.items);
    setSavedJobTypes(jtRes.items);
    if (!clientId && cRes.items[0]) setClientId(cRes.items[0].id);
    setInitialLoading(false);
  }

  useEffect(() => {
    void load();
  }, [accessToken]);

  const { pathname, state: routeState } = useLocation();
  const navigate = useNavigate();
  // Quick Actions “New Job” (sidebar / mobile) lands here with { newJob } in the route state → open the form.
  const newJobRequest = (routeState as { newJob?: number } | null)?.newJob;
  useEffect(() => {
    if (!newJobRequest) return;
    openCreate();
    navigate(pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newJobRequest]);
  const recycleRoute = pathname.endsWith('/recycle-bin');
  useEffect(() => {
    if (!recycleRoute || !canDeleteJobs) return;
    setRecycleOpen(true);
    void loadRecycleBin();
  }, [recycleRoute, canDeleteJobs, accessToken]);

  useLiveRefresh(load, 10_000, Boolean(accessToken) && !createOpen, true);

  useEffect(() => {
    if (!createOpen) return;
    const previousOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.body.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.overscrollBehavior = previousOverscroll;
    };
  }, [createOpen]);

  async function createJobType(value: string) {
    const name = value.trim();
    if (!accessToken || name.length < 2) return;
    try {
      const result = await apiFetch<{ name: string; items: string[] }>('/api/v1/job-types', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ name }),
      });
      setSavedJobTypes(result.items);
      setJobType(result.name);
      setFormError(null);
    } catch (err) {
      setFormError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : (isFr ? 'Impossible d’ajouter ce type.' : 'Unable to add this job type.'));
    }
  }

  function openCreate() {
    setEditJob(null);
    setTitle('');
    setJobType(JOB_TYPES[0]!);
    setJobDate(todayLocal());
    setStartTime('07:00');
    setEndTime('16:00');
    setLocation('');
    setGoogleMapsUrl('');
    setTruckType(SEMI_TRUCK_TYPES[0]!);
    setTruckQuantity(1);
    setBillingMethod('by_hour');
    setAssignedDriverId('');
    setAssignedVehicleId('');
    setInstructions('');
    setEditOverrideReason('');
    setClientReference('');
    setForemanName('');
    setPickupLocation('');
    setDumpLocation('');
    setMaterialText('');
    setOriginalSms('');
    setPasteText('');
    setSourceMessageTranslated('');
    setSourceLanguage('');
    setTranslating(false);
    setFillMeta({ confidence: {}, sources: {} });
    setHighlight(null);
    baselineRef.current = {
      clientId, clientReference: '', jobDate: todayLocal(), startTime: '07:00', truckQuantity: 1,
      truckType: SEMI_TRUCK_TYPES[0]!, location: '', foremanName: '', pickupLocation: '', materialText: '', dumpLocation: '',
      jobType: JOB_TYPES[0]!, billingMethod: 'by_hour', instructions: '',
    };
    setError(null);
    setFormError(null);
    setCreateOpen(true);
  }

  function openEdit(job: JobItem) {
    setEditJob(job);
    setTitle(job.title ?? '');
    setClientId(job.clientId ?? clients[0]?.id ?? '');
    setJobType(job.jobType ?? JOB_TYPES[0]!);
    setJobDate(job.serviceDate.slice(0, 10));
    setStartTime(job.startTime ?? '07:00');
    setEndTime(job.endTime ?? '16:00');
    setLocation(job.location ?? '');
    setGoogleMapsUrl(job.googleMapsUrl ?? '');
    setTruckType(job.truckType ?? SEMI_TRUCK_TYPES[0]!);
    setTruckQuantity(job.truckQuantity || 1);
    setBillingMethod(job.billingMethod || 'by_hour');
    setAssignedDriverId(job.assignedDriverId ?? '');
    setAssignedVehicleId(job.assignedVehicleId ?? '');
    setInstructions(job.instructions ?? '');
    setClientReference(job.clientReference ?? '');
    setForemanName(job.foremanName ?? '');
    setPickupLocation(job.pickupLocation ?? '');
    setDumpLocation(job.dumpLocation ?? '');
    setMaterialText(job.materialText ?? '');
    setOriginalSms(job.originalSms ?? '');
    setFillMeta({ confidence: {}, sources: {} });
    setHighlight(null);
    setEditOverrideReason('');
    setError(null);
    setFormError(null);
    setCreateOpen(true);
  }

  async function handleSaveJob(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    setError(null);
    setFormError(null);

    // Client-side form validations
    if (!clientId) {
      setFormError(isFr ? 'Veuillez sélectionner un client.' : 'Please select a client.');
      return;
    }
    if (!jobDate) {
      setFormError(isFr ? 'Veuillez choisir une date.' : 'Please select a date.');
      return;
    }
    if (!startTime || !endTime) {
      setFormError(isFr ? 'Veuillez indiquer les heures de début et de fin.' : 'Please enter both start and end times.');
      return;
    }
    if (endTime === startTime) {
      setFormError(isFr ? 'L’heure de fin doit être postérieure à l’heure de début.' : 'End time must be after start time.');
      return;
    }
    if (hasScheduleConflict) {
      setFormError(
        isFr
          ? 'Conflit d’horaire détecté pour le chauffeur ou le véhicule sélectionné. Veuillez choisir une autre date/heure ou une autre ressource.'
          : 'Schedule conflict detected for the selected driver or vehicle. Please pick a different date/time or resource.',
      );
      return;
    }
    if (!location.trim()) {
      setFormError(isFr ? 'Veuillez entrer ou rechercher une adresse / un chantier.' : 'Please enter or search a job location.');
      return;
    }
    if (!Number.isInteger(Number(truckQuantity)) || Number(truckQuantity) < 1 || Number(truckQuantity) > 99) {
      setFormError(isFr ? 'La quantité de camions doit être comprise entre 1 et 99.' : 'Truck quantity must be between 1 and 99.');
      return;
    }
    if (googleMapsUrl.trim()) {
      try {
        const parsed = new URL(googleMapsUrl.trim());
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          throw new Error('bad protocol');
        }
      } catch {
        setFormError(isFr ? 'L’URL Google Maps doit être un lien valide (https://...).' : 'Google Maps URL must be a valid link (https://...).');
        return;
      }
    }

    const payload = {
      title: title.trim() || null,
      clientId,
      jobType,
      jobDate,
      startTime,
      endTime,
      location: location.trim(),
      googleMapsUrl: googleMapsUrl.trim() || null,
      truckType,
      truckQuantity: Number(truckQuantity),
      billingMethod,
      assignedDriverId: assignedDriverId || null,
      assignedVehicleId: assignedVehicleId || null,
      instructions: instructions.trim() || null,
      clientReference: clientReference.trim() || null,
      foremanName: foremanName.trim() || null,
      pickupLocation: pickupLocation.trim() || null,
      dumpLocation: dumpLocation.trim() || null,
      materialText: materialText.trim() || null,
      ...(editJob ? {} : {
        originalSms: originalSms.trim() || null,
        sourceMessageTranslated: sourceMessageTranslated.trim() || null,
        sourceLanguage: sourceLanguage || null,
      }),
    };
    try {
      if (editJob) {
        const updatedJob = await apiFetch<{ driverEmail?: DriverEmailResult | null }>(`/api/v1/jobs/${editJob.id}`, {
          method: 'PATCH',
          token: accessToken,
          body: JSON.stringify({
            ...payload,
            lockVersion: editJob.lockVersion,
            ...(editOverrideReason.trim() ? { overrideReason: editOverrideReason.trim() } : {}),
          }),
        });
        notify((isFr ? 'Travail mis à jour.' : 'Job updated.') + driverEmailNote(updatedJob.driverEmail), 6000);
      } else {
        const createdJob = await apiFetch<{ driverEmail?: DriverEmailResult | null }>('/api/v1/jobs', {
          method: 'POST',
          token: accessToken,
          body: JSON.stringify(payload),
        });
        notify((isFr ? 'Travail créé.' : 'Job created.') + driverEmailNote(createdJob.driverEmail), 6000);
      }
      setCreateOpen(false);
      await load();
    } catch (err) {
      const msg = err instanceof ApiClientError ? describeJobError(err, isFr) : (isFr ? 'Impossible d’enregistrer le travail.' : 'Failed to save job');
      setFormError(msg);
      setError(msg);
    }
  }

  async function transitionStatus(job: JobItem, status: string, note?: string, override?: string) {
    if (!accessToken) return;
    if (job.status === 'completed' && status === 'working' && !(await appConfirm({
      title: isFr ? `Rouvrir ${job.jobNumber} ?` : `Reopen ${job.jobNumber}?`,
      message: isFr
        ? 'Le travail revient « en cours ». La ligne de facturation de ce travail est mise à jour (pas de nouvelle ligne).'
        : 'The job goes back to "working". Its billing spreadsheet row is updated (no new row is added).',
      tone: 'warning',
      confirmLabel: isFr ? 'Rouvrir' : 'Reopen',
      cancelLabel: isFr ? 'Annuler' : 'Cancel',
    }))) return;
    setError(null);
    try {
      await apiFetch(`/api/v1/jobs/${job.id}/status`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          status,
          note: note || null,
          overrideReason: override || null,
          lockVersion: job.lockVersion,
        }),
      });
      notify(`${job.jobNumber} → ${status}`);
      await load();
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Status transition rejected');
    }
  }

  /** Hand the job to another driver (the first one said they can't do it) — allowed until driving starts. */
  const canReassignJob = (job: JobItem) => ['scheduled', 'assigned', 'accepted'].includes(job.status) && Boolean(job.assignedDriverId);
  function openReassign(job: JobItem) {
    setReassignJob(job);
    setReassignDriverId('');
    setReassignVehicleId(job.assignedVehicleId ?? '');
    setReassignReason('');
    setReassignError(null);
  }
  async function submitReassign(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !reassignJob) return;
    if (!reassignDriverId) {
      setReassignError(isFr ? 'Choisissez le nouveau chauffeur.' : 'Choose the new driver.');
      return;
    }
    setReassignBusy(true);
    setReassignError(null);
    try {
      const result = await apiFetch<{ driverEmail?: DriverEmailResult | null }>(`/api/v1/jobs/${reassignJob.id}/reassign`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          driverId: reassignDriverId,
          vehicleId: reassignVehicleId || null,
          reason: reassignReason.trim() || null,
          lockVersion: reassignJob.lockVersion,
        }),
      });
      const name = drivers.find((d) => d.id === reassignDriverId)?.fullName ?? '';
      notify(`${reassignJob.jobNumber} → ${name}.` + driverEmailNote(result.driverEmail), 6000);
      setReassignJob(null);
      await load();
    } catch (err) {
      setReassignError(err instanceof ApiClientError
        ? err.code === 'REASSIGN_NOT_ALLOWED'
          ? (isFr ? 'Le chauffeur a déjà commencé ce travail — utilisez Éditer.' : 'The driver has already started this job — use Edit instead.')
          : describeJobError(err, isFr)
        : (isFr ? 'Réassignation impossible.' : 'Could not reassign the job.'));
    } finally {
      setReassignBusy(false);
    }
  }

  async function openTimeline(job: JobItem) {
    setTimelineJob(job);
    if (!accessToken) return;
    const res = await apiFetch<{ items: TimelineEntry[] }>(`/api/v1/jobs/${job.id}/timeline`, { token: accessToken });
    setTimeline(res.items);
  }

  async function loadRecycleBin() {
    if (!accessToken || !canDeleteJobs) return;
    setRecycleLoading(true);
    try {
      const res = await apiFetch<{ items: typeof recycleItems }>('/api/v1/jobs-recycle-bin', { token: accessToken });
      setRecycleItems(res.items);
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Recycle bin unavailable');
    } finally {
      setRecycleLoading(false);
    }
  }

  async function restoreJob(job: JobItem) {
    if (!accessToken) return;
    try {
      await apiFetch(`/api/v1/jobs/${job.id}/restore`, { method: 'POST', token: accessToken });
      notify(isFr ? `${job.jobNumber} restauré.` : `${job.jobNumber} restored.`);
      await Promise.all([load(), loadRecycleBin()]);
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Restore failed');
    }
  }

  async function deleteJobForever(job: JobItem) {
    if (!accessToken) return;
    const question = isFr
      ? `Supprimer définitivement ${job.jobNumber} ? Cette action est irréversible.`
      : `Permanently delete ${job.jobNumber}? This cannot be undone.`;
    if (!(await appConfirm({
      title: isFr ? 'Supprimer définitivement ?' : 'Delete permanently?',
      message: question,
      tone: 'danger',
      confirmLabel: isFr ? 'Supprimer définitivement' : 'Delete forever',
      cancelLabel: isFr ? 'Annuler' : 'Cancel',
    }))) return;
    try {
      await apiFetch(`/api/v1/jobs/${job.id}/permanent`, { method: 'DELETE', token: accessToken });
      notify(isFr ? 'Travail supprimé définitivement.' : 'Job permanently deleted.');
      await loadRecycleBin();
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Delete failed');
    }
  }

  async function handleDeleteJob(job: JobItem) {
    if (!accessToken || !canDeleteJobs) return;
    const reason = await appPrompt({
      title: isFr ? `Supprimer ${job.jobNumber} ?` : `Delete ${job.jobNumber}?`,
      message: isFr
        ? 'Le travail sera déplacé vers la corbeille. Vous pourrez le restaurer pendant 30 jours.'
        : 'The job will be moved to the Recycle Bin. You can restore it for 30 days.',
      tone: 'danger',
      confirmLabel: isFr ? 'Déplacer vers la corbeille' : 'Move to Recycle Bin',
      cancelLabel: isFr ? 'Annuler' : 'Cancel',
      input: { label: isFr ? 'Raison (optionnelle)' : 'Reason (optional)', placeholder: isFr ? 'ex. doublon' : 'e.g. duplicate' },
    });
    if (reason === null) return;
    try {
      await apiFetch(`/api/v1/jobs/${job.id}`, {
        method: 'DELETE',
        token: accessToken,
        body: JSON.stringify({ reason: reason.trim() || undefined }),
      });
      notify(isFr ? 'Travail déplacé vers la corbeille (30 jours).' : 'Job moved to the Recycle Bin (30 days).');
      await load();
      if (recycleOpen) await loadRecycleBin();
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Delete failed');
    }
  }

  async function submitOverride(e: FormEvent) {
    e.preventDefault();
    if (!overrideTarget || !overrideReason.trim()) return;
    await transitionStatus(overrideTarget, overrideStatus, undefined, overrideReason.trim());
    setOverrideTarget(null);
    setOverrideReason('');
  }

  const filtered = jobs.filter((j) => {
    if (statusFilter && j.status !== statusFilter) return false;
    if (jobTypeFilter && j.jobType !== jobTypeFilter) return false;
    if (dateFilter && j.serviceDate.slice(0, 10) !== dateFilter) return false;
    if (clientFilter && j.clientId !== clientFilter) return false;
    if (driverFilter && j.assignedDriverId !== driverFilter) return false;
    if (vehicleFilter && j.assignedVehicleId !== vehicleFilter) return false;
    if (!searchQ.trim()) return true;
    const q = searchQ.toLowerCase();
    return (
      j.jobNumber.toLowerCase().includes(q) ||
      (j.clientReference ?? '').toLowerCase().includes(q) ||
      (j.title ?? '').toLowerCase().includes(q) ||
      (j.clientNameSnapshot ?? '').toLowerCase().includes(q) ||
      (j.location ?? '').toLowerCase().includes(q) ||
      (j.assignedDriver?.fullName ?? '').toLowerCase().includes(q)
    );
  });

  const activeScheduleJobs = jobs.filter(
    (j) => !['completed', 'approved', 'cancelled', 'closed'].includes(j.status) && j.id !== editJob?.id,
  );
  const scheduleRange = (date: string, start: string, end: string) => {
    const from = new Date(`${date}T${start}:00`).getTime();
    let to = new Date(`${date}T${end}:00`).getTime();
    if (to <= from) to += 24 * 60 * 60 * 1000;
    return { from, to };
  };
  const timesOverlap = (aDate: string, aStart: string, aEnd: string, bDate: string, bStart: string, bEnd: string) => {
    const a = scheduleRange(aDate, aStart, aEnd);
    const b = scheduleRange(bDate, bStart, bEnd);
    return a.from < b.to && b.from < a.to;
  };
  const conflictsForDriver = (dId: string) =>
    activeScheduleJobs.filter(
      (j) =>
        j.assignedDriverId === dId &&
        j.startTime &&
        j.endTime &&
        timesOverlap(jobDate, startTime, endTime, j.serviceDate.slice(0, 10), j.startTime, j.endTime),
    );
  const conflictsForVehicle = (vId: string) =>
    activeScheduleJobs.filter(
      (j) =>
        j.assignedVehicleId === vId &&
        j.startTime &&
        j.endTime &&
        timesOverlap(jobDate, startTime, endTime, j.serviceDate.slice(0, 10), j.startTime, j.endTime),
    );
  const selectedDriverBookings = assignedDriverId
    ? activeScheduleJobs
        .filter((j) => j.assignedDriverId === assignedDriverId)
        .sort((a, b) => `${a.serviceDate}${a.startTime ?? ''}`.localeCompare(`${b.serviceDate}${b.startTime ?? ''}`))
    : [];
  const selectedVehicleBookings = assignedVehicleId
    ? activeScheduleJobs
        .filter((j) => j.assignedVehicleId === assignedVehicleId)
        .sort((a, b) => `${a.serviceDate}${a.startTime ?? ''}`.localeCompare(`${b.serviceDate}${b.startTime ?? ''}`))
    : [];
  const selectedDriverConflicts = assignedDriverId ? conflictsForDriver(assignedDriverId) : [];
  const selectedVehicleConflicts = assignedVehicleId ? conflictsForVehicle(assignedVehicleId) : [];
  const hasScheduleConflict = selectedDriverConflicts.length > 0 || selectedVehicleConflicts.length > 0;
  const scheduleConflictDetails = (() => {
    const byJob = new Map<string, { job: JobItem; resources: string[] }>();
    for (const job of selectedDriverConflicts) {
      byJob.set(job.id, { job, resources: [isFr ? 'chauffeur' : 'driver'] });
    }
    for (const job of selectedVehicleConflicts) {
      const current = byJob.get(job.id);
      if (current) current.resources.push(isFr ? 'vehicule' : 'vehicle');
      else byJob.set(job.id, { job, resources: [isFr ? 'vehicule' : 'vehicle'] });
    }
    return [...byJob.values()];
  })();

  const recommendedSlots = (() => {
    if (!hasScheduleConflict || !jobDate || !startTime || !endTime) return [];
    const requested = scheduleRange(jobDate, startTime, endTime);
    const duration = requested.to - requested.from;
    if (!Number.isFinite(duration) || duration <= 0) return [];

    const resourceJobs = new Map<string, JobItem>();
    for (const job of [...selectedDriverBookings, ...selectedVehicleBookings]) resourceJobs.set(job.id, job);
    const bookedRanges = [...resourceJobs.values()]
      .filter((job) => Boolean(job.startTime && job.endTime))
      .map((job) => scheduleRange(job.serviceDate.slice(0, 10), job.startTime!, job.endTime!));
    const isAvailable = (from: number) => {
      const to = from + duration;
      return !bookedRanges.some((booked) => from < booked.to && booked.from < to);
    };
    const dateKey = (value: number) => {
      const date = new Date(value);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    };
    const timeKey = (value: number) => {
      const date = new Date(value);
      return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    };
    const makeSlot = (from: number, kind: 'next' | 'same-time') => ({
      date: dateKey(from),
      start: timeKey(from),
      end: timeKey(from + duration),
      kind,
    });

    const suggestions: Array<ReturnType<typeof makeSlot>> = [];
    const step = 15 * 60 * 1000;
    const searchLimit = requested.from + 14 * 24 * 60 * 60 * 1000;
    for (let candidate = requested.from + step; candidate <= searchLimit; candidate += step) {
      if (isAvailable(candidate)) {
        suggestions.push(makeSlot(candidate, 'next'));
        break;
      }
    }

    for (let day = 1; day <= 30; day += 1) {
      const candidateDate = new Date(requested.from);
      candidateDate.setDate(candidateDate.getDate() + day);
      const candidate = candidateDate.getTime();
      if (isAvailable(candidate)) {
        const sameTime = makeSlot(candidate, 'same-time');
        if (!suggestions.some((slot) => slot.date === sameTime.date && slot.start === sameTime.start)) {
          suggestions.push(sameTime);
        }
        break;
      }
    }
    return suggestions;
  })();

  const applyRecommendedSlot = (slot: (typeof recommendedSlots)[number]) => {
    setJobDate(slot.date);
    setStartTime(slot.start);
    setEndTime(slot.end);
    setFormError(null);
  };
  const selectedVehicle = trucks.find((truck) => truck.id === assignedVehicleId);
  const selectedVehicleType = selectedVehicle?.vehicleType || selectedVehicle?.equipmentType?.labelEn || '';
  const selectedVehicleIsSemi = /semi/i.test(selectedVehicleType);
  const jobTypeValues = [...new Set([
    ...savedJobTypes,
    ...jobs.map((job) => job.jobType).filter((value): value is string => Boolean(value)),
    jobType,
  ])];
  const standardBillingLabels: Record<string, string> = {
    by_hour: isFr ? 'À l’heure (By Hour)' : 'By Hour',
    by_ton: isFr ? 'À la tonne (By Ton)' : 'By Ton',
    voyage: isFr ? 'Au voyage (A Voyage)' : 'A Voyage',
  };
  const billingMethodValues = [...new Set([
    ...Object.keys(standardBillingLabels),
    ...jobs.map((job) => job.billingMethod).filter((value): value is string => Boolean(value)),
    billingMethod,
  ])];

  function staffActionsFor(job: JobItem): Array<{ label: string; to: string; tone?: string }> {
    const out: Array<{ label: string; to: string; tone?: string }> = [];
    if (job.status === 'requested') out.push({ label: isFr ? 'Planifier' : 'Schedule', to: 'scheduled' });
    // New and edited jobs are assigned automatically once they have a driver; this only catches
    // older jobs still left "scheduled" with a driver.
    if (job.status === 'scheduled' && job.assignedDriverId) {
      out.push({ label: isFr ? 'Assigner' : 'Assign', to: 'assigned' });
    }
    if (['requested', 'scheduled', 'assigned'].includes(job.status)) {
      out.push({ label: isFr ? 'Annuler' : 'Cancel', to: 'cancelled', tone: 'danger' });
    }
    // Drivers can undo "completed" for 30 minutes; after that the office reopens it here.
    if (job.status === 'completed') out.push({ label: isFr ? 'Rouvrir (en cours)' : 'Reopen (back to working)', to: 'working' });
    return out;
  }

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold flex items-center gap-2">
            <CalendarRange className="h-5 w-5 text-[var(--primary)]" />
            {isFr ? 'Travaux & Répartition (Cycle 11 états)' : 'Jobs & Dispatch Board (11-State Lifecycle)'}
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            {isFr
              ? 'Verrouillage optimiste, détection de conflits chauffeur/véhicule/entretien et séparation stricte bureau / terrain.'
              : 'Optimistic concurrency locks, driver/vehicle/maintenance conflict safeguards, and strict staff vs. driver stage ownership.'}
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="px-3.5 py-2 rounded-lg bg-[var(--primary)] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          {isFr ? 'Nouveau travail' : 'New Job'}
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 flex flex-wrap items-center gap-2.5 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-3 top-2.5" />
          <input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder={isFr ? 'Rechercher # travail, client, lieu, chauffeur…' : 'Search job #, client, location, driver…'}
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--border)] bg-transparent"
          />
        </div>
        <select
          value={jobTypeFilter}
          onChange={(e) => setJobTypeFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]"
        >
          <option value="">{isFr ? 'Toutes catégories' : 'All categories'}</option>
          {jobTypeValues.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]"
        >
          <option value="">{isFr ? 'Tous les statuts' : 'All statuses'}</option>
          {ALL_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} aria-label="Filter by date" className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]" />
        <div className="w-full sm:w-52">
          <SearchableSelect value={clientFilter} onChange={setClientFilter} placeholder={isFr ? 'Tous les clients' : 'All clients'} searchPlaceholder={isFr ? 'Rechercher…' : 'Search…'} emptyLabel={isFr ? 'Aucun résultat' : 'No matches found'}
            options={clients.map((client) => ({ value: client.id, label: client.name }))} />
        </div>
        <div className="w-full sm:w-52">
          <SearchableSelect value={driverFilter} onChange={setDriverFilter} placeholder={isFr ? 'Tous les chauffeurs' : 'All drivers'} searchPlaceholder={isFr ? 'Rechercher…' : 'Search…'} emptyLabel={isFr ? 'Aucun résultat' : 'No matches found'}
            options={drivers.map((driver) => ({ value: driver.id, label: driver.fullName }))} />
        </div>
        <div className="w-full sm:w-52">
          <SearchableSelect value={vehicleFilter} onChange={setVehicleFilter} placeholder={isFr ? 'Tous les camions' : 'All trucks'} searchPlaceholder={isFr ? 'Rechercher…' : 'Search…'} emptyLabel={isFr ? 'Aucun résultat' : 'No matches found'}
            options={trucks.map((truck) => ({ value: truck.id, label: truck.unitNumber, sublabel: truck.plate }))} />
        </div>
        <span className="text-[var(--text-muted)] ml-auto">{filtered.length} {isFr ? 'travaux' : 'jobs'}</span>
        {canDeleteJobs && (
          <button
            type="button"
            onClick={() => { const next = !recycleOpen; setRecycleOpen(next); if (next) void loadRecycleBin(); }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${recycleOpen ? 'border-red-300 bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-300' : 'border-[var(--border)] bg-[var(--surface)]'}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            {isFr ? 'Corbeille' : 'Recycle Bin'}{recycleItems.length > 0 ? ` (${recycleItems.length})` : ''}
          </button>
        )}
      </div>

      {recycleOpen && canDeleteJobs && (
        <div className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-[var(--surface)] p-4 text-xs space-y-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-bold text-sm">{isFr ? 'Corbeille des travaux' : 'Job Recycle Bin'}</h2>
              <p className="text-[var(--text-muted)]">{isFr ? 'Les travaux supprimés sont conservés 30 jours, puis supprimés automatiquement.' : 'Deleted jobs are kept for 30 days, then deleted automatically.'}</p>
            </div>
            <button type="button" onClick={() => setRecycleOpen(false)} className="p-1.5 rounded-lg hover:bg-[var(--bg)] cursor-pointer" aria-label={isFr ? 'Fermer' : 'Close'}><X className="h-4 w-4" /></button>
          </div>
          {recycleLoading ? (
            <div className="flex items-center gap-2 text-[var(--text-muted)]"><Loader2 className="h-4 w-4 animate-spin" />{isFr ? 'Chargement…' : 'Loading…'}</div>
          ) : recycleItems.length === 0 ? (
            <div className="p-6 text-center text-[var(--text-muted)]">{isFr ? 'La corbeille est vide.' : 'The Recycle Bin is empty.'}</div>
          ) : (
            <div className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
              {recycleItems.map((job) => (
                <div key={job.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <div className="font-mono font-bold">{job.jobNumber}</div>
                    <div>{job.title ?? job.jobType ?? '—'} · {job.client?.name ?? job.clientNameSnapshot ?? '—'} · {job.serviceDate.slice(0, 10)}</div>
                    <div className="text-[10px] text-[var(--text-muted)]">
                      {isFr ? 'Supprimé le' : 'Deleted'} {new Date(job.deletedAt).toLocaleString(isFr ? 'fr-CA' : 'en-CA')}
                      {job.deleteReason ? ` · ${job.deleteReason}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full font-semibold ${job.daysLeft <= 3 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                      {isFr ? `${job.daysLeft} j restants` : `${job.daysLeft} day${job.daysLeft === 1 ? '' : 's'} left`}
                    </span>
                    <button type="button" onClick={() => void restoreJob(job)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer">
                      <RotateCcw className="h-3.5 w-3.5" />{isFr ? 'Restaurer' : 'Restore'}
                    </button>
                    <button type="button" onClick={() => void deleteJobForever(job)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 font-semibold cursor-pointer">
                      <Trash2 className="h-3.5 w-3.5" />{isFr ? 'Supprimer définitivement' : 'Delete forever'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {toast}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Mobile Job Cards (hidden on md+ desktop) */}
      {initialLoading ? (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-12 flex flex-col items-center justify-center gap-2.5 text-xs text-[var(--text-muted)]">
          <Loader2 className="h-6 w-6 animate-spin text-[#2563EB]" />
          <span>{isFr ? 'Chargement des travaux…' : 'Loading jobs…'}</span>
        </div>
      ) : (
      <>
      <div className="md:hidden space-y-3">
        {filtered.map((job) => {
          const actions = staffActionsFor(job);
          return (
            <div
              key={job.id}
              onClick={() => setDetailJob(job)}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[#2563EB]/60 p-3.5 space-y-2.5 text-xs shadow-2xs cursor-pointer transition"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-mono font-bold text-[var(--text)]">{job.jobNumber}</div>
                  {job.title && <div className="font-semibold text-sm text-[var(--text)] truncate">{job.title}</div>}
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {job.jobType} · {job.billingMethod} · {job.truckQuantity}× {job.truckType ?? ''}
                  </div>
                </div>
                <StatusBadge status={(job.status ?? 'requested').toUpperCase()} locale={locale} />
              </div>

              <div className="rounded-lg bg-[var(--bg)]/60 p-2.5 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--text)] truncate">{job.clientNameSnapshot ?? '—'}</span>
                  <span className="font-mono text-[var(--text-muted)] shrink-0">
                    {job.serviceDate.slice(0, 10)} · {job.startTime ?? '--:--'}–{job.endTime ?? '--:--'}
                  </span>
                </div>
                <div className="text-[var(--text-muted)] flex items-start gap-1.5">
                  <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[var(--primary)]" />
                  <span className="line-clamp-2">{job.location ?? '—'}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1">
                    <UserCheck className="h-3.5 w-3.5" />
                    <span className="text-[var(--text)] font-medium">{job.assignedDriver?.fullName ?? (isFr ? 'Non assigné' : 'Unassigned')}</span>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Truck className="h-3.5 w-3.5" />
                    <span>{job.assignedVehicle ? `${job.assignedVehicle.unitNumber} (${job.assignedVehicle.plate})` : '—'}</span>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--border)]" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => openEdit(job)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--bg)] font-medium cursor-pointer"
                >
                  {isFr ? 'Éditer' : 'Edit'}
                </button>
                {actions.map((a) => (
                  <button
                    key={a.to}
                    type="button"
                    onClick={() => void transitionStatus(job, a.to)}
                    className={`px-2.5 py-1.5 rounded-lg cursor-pointer font-medium ${
                      a.tone === 'danger'
                        ? 'border border-red-300 text-red-600'
                        : a.tone === 'success'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[var(--primary)] text-white'
                    }`}
                  >
                    {a.label}
                  </button>
                ))}
                {canReassignJob(job) && (
                  <button
                    type="button"
                    onClick={() => openReassign(job)}
                    className="px-2.5 py-1.5 rounded-lg border border-amber-400 text-amber-700 font-medium cursor-pointer inline-flex items-center gap-1"
                  >
                    <UserCheck className="h-3.5 w-3.5" /> {isFr ? 'Réassigner' : 'Reassign'}
                  </button>
                )}
                <div className="ml-auto flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void openTimeline(job)}
                    title="Timeline"
                    className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--bg)] cursor-pointer"
                  >
                    <History className="h-3.5 w-3.5" />
                  </button>
                  {canOverride && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setOverrideTarget(job);
                          setOverrideStatus(job.status);
                          setOverrideReason('');
                        }}
                        title="Super Admin Override"
                        className="p-1.5 rounded-lg border border-amber-400 text-amber-600 cursor-pointer"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  {canDeleteJobs && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleDeleteJob(job)}
                        title="Delete Job"
                        className="p-1.5 rounded-lg border border-red-300 text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-xs text-[var(--text-muted)]">
            {isFr ? 'Aucun travail trouvé.' : 'No jobs found.'}
          </div>
        )}
      </div>

      {/* Jobs Table (Desktop — untouched) */}
      <div className="hidden md:block rounded-xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[var(--border)] text-left text-[var(--text-muted)]">
              <th className="p-3">{isFr ? 'Travail' : 'Job'}</th>
              <th className="p-3">{isFr ? 'Client & Lieu' : 'Client & Location'}</th>
              <th className="p-3">{isFr ? 'Date / Horaire' : 'Schedule'}</th>
              <th className="p-3">{isFr ? 'Ressources' : 'Resources'}</th>
              <th className="p-3">{isFr ? 'Statut' : 'Status'}</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {filtered.map((job) => {
              const actions = staffActionsFor(job);
              return (
                <tr key={job.id} onClick={() => setDetailJob(job)} className="hover:bg-[var(--bg)]/60 cursor-pointer">
                  <td className="p-3">
                    <div className="font-mono font-semibold">{job.jobNumber}</div>
                    <div className="font-medium">{job.title}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {job.jobType} · {job.billingMethod} · {job.truckQuantity}× {job.truckType ?? ''}
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{job.clientNameSnapshot ?? '—'}</div>
                    <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate max-w-[200px]">{job.location ?? '—'}</span>
                    </div>
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    <div className="font-mono">{job.serviceDate.slice(0, 10)}</div>
                    <div className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {job.startTime ?? '--:--'} – {job.endTime ?? '--:--'}
                    </div>
                    {(job.travelHours || job.workHours) && (
                      <div className="text-[10px] font-mono text-emerald-700 mt-0.5">
                        T:{job.travelHours ?? '0'}h · W:{job.workHours ?? '0'}h
                      </div>
                    )}
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-1">
                      <UserCheck className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      <span>{job.assignedDriver?.fullName ?? (isFr ? 'Non assigné' : 'Unassigned')}</span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                      <Truck className="h-3 w-3" />
                      <span>{job.assignedVehicle ? `${job.assignedVehicle.unitNumber} (${job.assignedVehicle.plate})` : '—'}</span>
                    </div>
                  </td>
                  <td className="p-3">
                    <StatusBadge status={(job.status ?? 'requested').toUpperCase()} locale={locale} />
                    <div className="text-[10px] text-[var(--text-muted)] mt-0.5">v{job.lockVersion ?? 0}</div>
                  </td>
                  <td className="p-3 text-right space-x-1 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => openEdit(job)}
                      className="px-2 py-1 rounded border border-[var(--border)] hover:bg-[var(--bg)] cursor-pointer"
                    >
                      {isFr ? 'Éditer' : 'Edit'}
                    </button>
                    {actions.map((a) => (
                      <button
                        key={a.to}
                        type="button"
                        onClick={() => void transitionStatus(job, a.to)}
                        className={`px-2 py-1 rounded cursor-pointer font-medium ${
                          a.tone === 'danger'
                            ? 'border border-red-300 text-red-600'
                            : a.tone === 'success'
                              ? 'bg-emerald-600 text-white'
                              : 'bg-[var(--primary)] text-white'
                        }`}
                      >
                        {a.label}
                      </button>
                    ))}
                    {canReassignJob(job) && (
                      <button
                        type="button"
                        onClick={() => openReassign(job)}
                        className="px-2 py-1 rounded border border-amber-400 text-amber-700 font-medium cursor-pointer"
                      >
                        {isFr ? 'Réassigner' : 'Reassign'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void openTimeline(job)}
                      title="Timeline"
                      className="p-1.5 rounded border border-[var(--border)] hover:bg-[var(--bg)] cursor-pointer align-middle"
                    >
                      <History className="h-3.5 w-3.5" />
                    </button>
                    {canOverride && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setOverrideTarget(job);
                            setOverrideStatus(job.status);
                            setOverrideReason('');
                          }}
                          title="Super Admin Override"
                          className="p-1.5 rounded border border-amber-400 text-amber-600 cursor-pointer align-middle"
                        >
                          <ShieldAlert className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                    {canDeleteJobs && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleDeleteJob(job)}
                          title="Delete Job"
                          className="p-1.5 rounded border border-red-300 text-red-600 cursor-pointer align-middle"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[var(--text-muted)]">
                  {isFr ? 'Aucun travail trouvé.' : 'No jobs found.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      </>
      )}

      {/* Create / Edit Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4 overscroll-none">
          <form
            noValidate
            onSubmit={handleSaveJob}
            style={{ scrollbarGutter: 'stable' }}
            className="w-full max-w-2xl max-h-[92dvh] sm:max-h-[90vh] overflow-y-auto overflow-x-hidden overscroll-contain rounded-t-2xl sm:rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">
                {editJob ? `${isFr ? 'Modifier' : 'Edit'} ${editJob.jobNumber}` : isFr ? 'Nouveau travail' : 'Create New Job'}
              </h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="p-1 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              {!editJob && (
                <PasteMessagePanel
                  locale={locale}
                  clients={clients}
                  text={pasteText}
                  onTextChange={setPasteText}
                  onParsed={handleParsed}
                  onCreateClient={(name) => void createClientFromMessage(name)}
                  highlight={highlight}
                />
              )}
              {/* 1. Driver & Vehicle at Top */}
              <div>
                <label className="block mb-1 font-medium">{isFr ? 'Chauffeur assigné' : 'Assigned driver'}</label>
                <SearchableSelect
                  value={assignedDriverId}
                  onChange={(v) => { setAssignedDriverId(v); setFormError(null); }}
                  placeholder={isFr ? '— Aucun —' : '— None —'}
                  searchPlaceholder={isFr ? 'Rechercher un chauffeur...' : 'Search driver name...'}
                  emptyLabel={isFr ? 'Aucun chauffeur trouvé' : 'No drivers found'}
                  options={drivers.map((d) => {
                    const c = conflictsForDriver(d.id)[0];
                    return {
                      value: d.id,
                      label: d.fullName,
                      badge: c
                        ? `${isFr ? 'Conflit' : 'Conflict'} ${c.startTime}–${c.endTime}`
                        : d.status
                          ? d.status.replace(/_/g, ' ')
                          : undefined,
                      badgeTone: c
                        ? 'red'
                        : d.status?.toLowerCase() === 'available'
                          ? 'green'
                          : d.status?.toLowerCase() === 'assigned'
                            ? 'blue'
                            : d.status?.toLowerCase() === 'suspended'
                              ? 'red'
                              : 'amber',
                    };
                  })}
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">{isFr ? 'Véhicule assigné' : 'Assigned vehicle'}</label>
                <SearchableSelect
                  value={assignedVehicleId}
                  onChange={(v) => {
                    setAssignedVehicleId(v);
                    const selected = trucks.find((truck) => truck.id === v);
                    const vehicleType = selected?.vehicleType || selected?.equipmentType?.labelEn || '';
                    setTruckType(/semi/i.test(vehicleType) ? SEMI_TRUCK_TYPES[0]! : vehicleType);
                    // Prefill the truck's usual driver; the Driver field stays editable for a one-off change.
                    if (selected?.assignedDriverId && drivers.some((d) => d.id === selected.assignedDriverId)) {
                      setAssignedDriverId(selected.assignedDriverId);
                    }
                    setFormError(null);
                  }}
                  placeholder={isFr ? '— Aucun —' : '— None —'}
                  searchPlaceholder={isFr ? 'Rechercher unité, plaque, statut...' : 'Search unit, plate, status...'}
                  emptyLabel={isFr ? 'Aucun véhicule trouvé' : 'No vehicles found'}
                  options={trucks.map((t) => {
                    const c = conflictsForVehicle(t.id)[0];
                    return {
                      value: t.id,
                      label: t.unitNumber,
                      sublabel: `${t.plate}${fleetPartners.enabled && t.businessPartnerName ? ` · ${t.businessPartnerName}` : ''}`,
                      badge: c ? `${isFr ? 'Conflit' : 'Conflict'} ${c.startTime}–${c.endTime}` : t.status.replace(/_/g, ' '),
                      badgeTone: c
                        ? 'red'
                        : t.status === 'AVAILABLE'
                          ? 'green'
                          : t.status === 'ASSIGNED'
                            ? 'blue'
                            : t.status === 'IN_GARAGE'
                              ? 'amber'
                              : 'red',
                      searchText: `${t.unitNumber} ${t.plate} ${t.status} ${fleetPartners.enabled ? t.businessPartnerName ?? '' : ''}`,
                    };
                  })}
                />
                {(() => {
                  const usualId = trucks.find((t) => t.id === assignedVehicleId)?.assignedDriverId;
                  const usual = usualId ? drivers.find((d) => d.id === usualId) : undefined;
                  if (!usual) return null;
                  return (
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {usual.id === assignedDriverId
                        ? (isFr ? `Chauffeur habituel présélectionné : ${usual.fullName} — modifiable.` : `Usual driver prefilled: ${usual.fullName} — you can change it.`)
                        : (isFr ? `Chauffeur habituel : ${usual.fullName}` : `Usual driver: ${usual.fullName}`)}
                    </p>
                  );
                })()}
              </div>

              {/* Live Driver & Vehicle Schedule Conflict / Booked Dates & Times Preview */}
              {(selectedDriverBookings.length > 0 || selectedVehicleBookings.length > 0) && (
                <div
                  className={`sm:col-span-2 rounded-xl border p-3 space-y-2 text-[11px] ${
                    hasScheduleConflict
                      ? 'border-red-300 bg-red-50/90 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200'
                      : 'border-amber-200 bg-amber-50/70 text-slate-800 dark:border-amber-800/60 dark:bg-amber-950/25 dark:text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold">
                    <AlertTriangle className={`h-3.5 w-3.5 shrink-0 ${hasScheduleConflict ? 'text-red-600' : 'text-amber-600'}`} />
                    <span>
                      {hasScheduleConflict
                        ? isFr
                          ? 'Conflit d’horaire détecté sur la date / heure sélectionnée'
                          : 'Schedule conflict on selected date & time'
                        : isFr
                          ? 'Horaires déjà réservés (aucun conflit avec votre créneau)'
                          : 'Existing booked dates & times (no overlap with selected slot)'}
                    </span>
                  </div>

                  {hasScheduleConflict && scheduleConflictDetails.length > 0 && (
                    <div className="rounded-lg border border-red-300 bg-white/80 p-2.5 dark:border-red-800 dark:bg-slate-950/50">
                      <div className="mb-1.5 font-bold text-red-700 dark:text-red-300">
                        {isFr ? 'Travaux en conflit' : 'Conflicting jobs'}
                      </div>
                      <div className="space-y-1.5">
                        {scheduleConflictDetails.map(({ job, resources }) => (
                          <div key={`conflict-${job.id}`} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md bg-red-50 px-2 py-1.5 dark:bg-red-950/40">
                            <span className="rounded bg-red-600 px-1.5 py-0.5 font-bold text-white">
                              {resources.join(' + ')}
                            </span>
                            <span className="font-mono font-bold">{job.jobNumber}</span>
                            <span className="font-semibold">{job.clientNameSnapshot ?? job.title ?? '—'}</span>
                            <span className="font-mono">
                              {job.serviceDate.slice(0, 10)} {job.startTime ?? '--:--'}–{job.endTime ?? '--:--'}
                            </span>
                            {job.location && <span className="min-w-0 truncate opacity-75">{job.location}</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedDriverBookings.length > 0 && (
                    <div className="space-y-1">
                      <div className="font-semibold flex items-center gap-1 text-[10px] uppercase tracking-wide opacity-80">
                        <UserCheck className="h-3 w-3" />
                        <span>
                          {isFr ? 'Chauffeur :' : 'Driver:'}{' '}
                          {drivers.find((d) => d.id === assignedDriverId)?.fullName ?? ''}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedDriverBookings.slice(0, 6).map((b) => {
                          const isConflict = selectedDriverConflicts.some((c) => c.id === b.id);
                          return (
                            <span
                              key={`drv-${b.id}`}
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-[10px] border ${
                                isConflict
                                  ? 'bg-red-600 text-white border-red-700 font-bold'
                                  : 'bg-white/90 text-slate-700 border-slate-200 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-700'
                              }`}
                            >
                              <span>{b.serviceDate.slice(0, 10)}</span>
                              <span>·</span>
                              <span>{b.startTime ?? '--:--'}–{b.endTime ?? '--:--'}</span>
                              <span className="opacity-80">({b.jobNumber})</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {selectedVehicleBookings.length > 0 && (
                    <div className="space-y-1">
                      <div className="font-semibold flex items-center gap-1 text-[10px] uppercase tracking-wide opacity-80">
                        <Truck className="h-3 w-3" />
                        <span>
                          {isFr ? 'Véhicule :' : 'Vehicle:'}{' '}
                          {(() => {
                            const v = trucks.find((t) => t.id === assignedVehicleId);
                            return v ? `${v.unitNumber} (${v.plate})` : '';
                          })()}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedVehicleBookings.slice(0, 6).map((b) => {
                          const isConflict = selectedVehicleConflicts.some((c) => c.id === b.id);
                          return (
                            <span
                              key={`veh-${b.id}`}
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-[10px] border ${
                                isConflict
                                  ? 'bg-red-600 text-white border-red-700 font-bold'
                                  : 'bg-white/90 text-slate-700 border-slate-200 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-700'
                              }`}
                            >
                              <span>{b.serviceDate.slice(0, 10)}</span>
                              <span>·</span>
                              <span>{b.startTime ?? '--:--'}–{b.endTime ?? '--:--'}</span>
                              <span className="opacity-80">({b.jobNumber})</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {hasScheduleConflict && recommendedSlots.length > 0 && (
                    <div className="rounded-lg border border-emerald-300 bg-emerald-50/90 p-2.5 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/35 dark:text-emerald-100">
                      <div className="mb-1.5 flex items-center gap-1.5 font-bold">
                        <Clock className="h-3.5 w-3.5" />
                        <span>{isFr ? 'Créneaux disponibles recommandés' : 'Recommended conflict-free slots'}</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {recommendedSlots.map((slot) => (
                          <button
                            key={`${slot.kind}-${slot.date}-${slot.start}`}
                            type="button"
                            onClick={() => applyRecommendedSlot(slot)}
                            className="rounded-lg border border-emerald-400 bg-white px-2.5 py-1.5 text-left shadow-sm transition hover:bg-emerald-100 dark:bg-slate-950 dark:hover:bg-emerald-950 cursor-pointer"
                          >
                            <span className="block text-[9px] font-bold uppercase tracking-wide opacity-70">
                              {slot.kind === 'next'
                                ? isFr ? 'Prochain disponible' : 'Next available'
                                : isFr ? 'Même heure, prochain jour' : 'Same time, nearest day'}
                            </span>
                            <span className="font-mono font-bold">{slot.date} · {slot.start}–{slot.end}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* 2. Date & Time right below Driver/Vehicle */}
              <div {...srcProps('jobDate')}>
                <label className="block mb-1 font-medium">{isFr ? 'Date *' : 'Date *'}{badge('jobDate')}</label>
                <input type="date" required value={jobDate} onChange={(e) => { setJobDate(e.target.value); setFormError(null); }} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div {...srcProps('startTime')}>
                  <label className="block mb-1 font-medium">{isFr ? 'Début *' : 'Start *'}{badge('startTime')}</label>
                  <input type="time" required value={startTime} onChange={(e) => { setStartTime(e.target.value); setFormError(null); }} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" />
                </div>
                <div>
                  <label className="block mb-1 font-medium">{isFr ? 'Fin *' : 'End *'}</label>
                  <input
                    type="time"
                    required
                    value={endTime}
                    onChange={(e) => { setEndTime(e.target.value); setFormError(null); }}
                    className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent"
                  />
                </div>
                {startTime && endTime && endTime < startTime && (
                  <p className="col-span-2 text-[11px] text-emerald-700 font-medium">
                    {isFr ? 'Le travail se termine le jour suivant.' : 'This job ends the following day.'}
                  </p>
                )}
              </div>

              {/* 3. Client & Optional Job Title */}
              <div {...srcProps('clientId')}>
                <label className="block mb-1 font-medium">{isFr ? 'Client *' : 'Client *'}{badge('clientId')}</label>
                <SearchableSelect
                  value={clientId}
                  onChange={(v) => { setClientId(v); setFormError(null); }}
                  allowClear={false}
                  placeholder={isFr ? 'Sélectionner un client...' : 'Select client...'}
                  searchPlaceholder={isFr ? 'Rechercher un client...' : 'Search client...'}
                  emptyLabel={isFr ? 'Aucun client trouvé' : 'No clients found'}
                  options={clients.map((c) => ({ value: c.id, label: c.name }))}
                />
              </div>
              <div>
                <label className="block mb-1 font-medium">{isFr ? 'Titre du travail (optionnel)' : 'Job title (optional)'}</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={isFr ? 'Optionnel' : 'Optional'} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" />
              </div>

              {/* 4. Job Type & Billing Method */}
              <div {...srcProps('jobType')}>
                <label className="block mb-1 font-medium">{isFr ? 'Type de travail' : 'Job type'}{badge('jobType')}</label>
                <SearchableSelect
                  value={jobType}
                  onChange={setJobType}
                  allowClear={false}
                  options={jobTypeValues.map((type) => ({ value: type, label: type }))}
                  placeholder={isFr ? 'Choisir un type...' : 'Select a type...'}
                  searchPlaceholder={isFr ? 'Rechercher ou créer un type...' : 'Search or create a type...'}
                  emptyLabel={isFr ? 'Aucun type trouvé' : 'No job type found'}
                  onCreateOption={(value) => void createJobType(value)}
                  createLabel={(value) => isFr ? `Créer « ${value} »` : `Create “${value}”`}
                />
              </div>
              <div {...srcProps('billingMethod')}>
                <label className="block mb-1 font-medium">{isFr ? 'Méthode de facturation' : 'Billing method'}{badge('billingMethod')}</label>
                <SearchableSelect
                  value={billingMethod}
                  onChange={setBillingMethod}
                  allowClear={false}
                  options={billingMethodValues.map((method) => ({ value: method, label: standardBillingLabels[method] ?? method }))}
                  placeholder={isFr ? 'Choisir une méthode...' : 'Select a method...'}
                  searchPlaceholder={isFr ? 'Rechercher ou créer une méthode...' : 'Search or create a method...'}
                  emptyLabel={isFr ? 'Aucune méthode trouvée' : 'No billing method found'}
                  onCreateOption={setBillingMethod}
                  createLabel={(value) => isFr ? `Créer « ${value} »` : `Create “${value}”`}
                />
              </div>

              {/* 5. Truck Type & Qty */}
              <div className="sm:col-span-2 grid grid-cols-3 gap-3">
                <div className="col-span-2" {...srcProps('truckType')}>
                  <label className="block mb-1 font-medium">{isFr ? 'Catégorie camion' : 'Truck type'}{badge('truckType')}</label>
                  {selectedVehicleIsSemi ? (
                    <select value={truckType} onChange={(e) => setTruckType(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--surface)]">
                      {SEMI_TRUCK_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  ) : !assignedVehicleId ? (
                    <select value={truckType} onChange={(e) => setTruckType(e.target.value)} aria-label={isFr ? 'Catégorie camion' : 'Truck type'} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--surface)]">
                      {(ALL_TRUCK_TYPES.includes(truckType) ? ALL_TRUCK_TYPES : [truckType, ...ALL_TRUCK_TYPES]).map((t) => <option key={t} value={t}>{t}</option>)}
                    </select>
                  ) : (
                    <div className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)]">
                      {selectedVehicleType || (isFr ? 'Sélectionnez un véhicule' : 'Select a vehicle')}
                    </div>
                  )}
                </div>
                <div {...srcProps('truckQuantity')}>
                  <label className="block mb-1 font-medium">{isFr ? 'Qté' : 'Qty'}{badge('truckQuantity')}</label>
                  <input type="number" min={1} max={99} value={truckQuantity} onChange={(e) => { setTruckQuantity(Number(e.target.value)); setFormError(null); }} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" />
                </div>
              </div>

              {/* 6. Location & Google Maps URL */}
              <div className="sm:col-span-2" {...srcProps('location')}>
                <label className="block mb-1 font-medium">{isFr ? 'Adresse / Lieu * (recherche Google Maps)' : 'Location * (Google Maps search)'}{badge('location')}</label>
                <LocationSearchInput
                  required
                  value={location}
                  googleMapsUrl={googleMapsUrl}
                  onChange={(v) => { setLocation(v); setFormError(null); }}
                  onSelectPlace={(p) => {
                    if (p.googleMapsUrl) setGoogleMapsUrl(p.googleMapsUrl);
                    setFormError(null);
                  }}
                  placeholder={isFr ? 'Rechercher une adresse ou un chantier…' : 'Search address or job site…'}
                  className="py-1.5 rounded border border-[var(--border)] bg-transparent"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block mb-1 font-medium">Google Maps URL</label>
                <input type="url" value={googleMapsUrl} onChange={(e) => { setGoogleMapsUrl(e.target.value); setFormError(null); }} placeholder="https://maps.google.com/@45.5017,-73.5673,15z" className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" />
              </div>

              {/* 6b. Details from the client's message */}
              {([
                ['clientReference', clientReference, setClientReference, 'clientJobRef', 64],
                ['foremanName', foremanName, setForemanName, 'siteContact', 160],
                ['pickupLocation', pickupLocation, setPickupLocation, 'pickupLocation', 500],
                ['dumpLocation', dumpLocation, setDumpLocation, 'dumpLocation', 500],
                ['materialText', materialText, setMaterialText, 'material', 160],
              ] as const).map(([field, value, set, labelKey, max]) => (
                <div key={field} {...srcProps(field)}>
                  <label htmlFor={`job-${field}`} className="block mb-1 font-medium">{tr(locale, `dispatchMessage.field.${labelKey}`)}{badge(field)}</label>
                  <input id={`job-${field}`} value={value} maxLength={max} onChange={(e) => set(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" />
                </div>
              ))}

              {/* 7. Instructions */}
              <div className="sm:col-span-2" {...srcProps('instructions')}>
                <label className="block mb-1 font-medium">{isFr ? 'Instructions' : 'Instructions'}{badge('instructions')}</label>
                <textarea rows={2} value={instructions} onChange={(e) => setInstructions(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" />
              </div>
              {editJob && canOverride && (
                <div className="sm:col-span-2">
                  <label className="block mb-1 font-medium text-amber-600">{isFr ? 'Raison de dérogation (super_admin, si verrouillé)' : 'Super Admin override reason (if locked)'}</label>
                  <input value={editOverrideReason} onChange={(e) => setEditOverrideReason(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-amber-400 bg-transparent" />
                </div>
              )}
            </div>

            {formError && (
              <div className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-lg border border-[var(--border)] cursor-pointer">
                {isFr ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={hasScheduleConflict || (Boolean(startTime && endTime) && endTime === startTime)}
                className="px-4 py-2 rounded-lg bg-[var(--primary)] text-white font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {editJob ? (isFr ? 'Enregistrer' : 'Save Changes') : isFr ? 'Créer le travail' : 'Create Job'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Job Details & Live Tracking Popup Modal */}
      {detailJob && (
        <JobDetailsModal
          jobId={detailJob.id}
          accessToken={accessToken}
          locale={locale}
          onClose={() => setDetailJob(null)}
          onEdit={() => openEdit(detailJob)}
        />
      )}

      {/* Timeline Drawer */}
      {timelineJob && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">{timelineJob.jobNumber} · {isFr ? 'Historique des statuts' : 'Status Timeline'}</h3>
              <button type="button" onClick={() => setTimelineJob(null)} className="p-1 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {timeline.map((t) => (
                <div key={t.id} className="rounded-lg border border-[var(--border)] p-2.5 flex justify-between gap-2">
                  <div>
                    <div className="font-mono font-semibold">{t.oldStatus} → {t.newStatus}</div>
                    {t.notes && <div className="text-[var(--text-muted)] mt-0.5">{t.notes}</div>}
                  </div>
                  <span className="text-[10px] font-mono text-[var(--text-muted)]">{t.createdAt.slice(0, 19).replace('T', ' ')}</span>
                </div>
              ))}
              {timeline.length === 0 && <p className="text-[var(--text-muted)]">{isFr ? 'Aucune entrée.' : 'No entries.'}</p>}
            </div>
          </div>
        </div>
      )}

      {/* Reassign: the driver said they can't do the job */}
      {reassignJob && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={submitReassign} className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm">{isFr ? 'Réassigner' : 'Reassign'} · {reassignJob.jobNumber}</h3>
              <button type="button" onClick={() => setReassignJob(null)} className="p-1 cursor-pointer" aria-label={isFr ? 'Fermer' : 'Close'}><X className="h-4 w-4" /></button>
            </div>
            <p className="text-[var(--text-muted)]">
              {isFr ? 'Chauffeur actuel : ' : 'Current driver: '}
              <strong className="text-[var(--text)]">{reassignJob.assignedDriver?.fullName ?? '—'}</strong>
            </p>
            <div>
              <label className="block mb-1 font-medium">{isFr ? 'Nouveau chauffeur *' : 'New driver *'}</label>
              <SearchableSelect
                value={reassignDriverId}
                onChange={(v) => { setReassignDriverId(v); setReassignError(null); }}
                placeholder={isFr ? 'Choisir un chauffeur…' : 'Choose a driver…'}
                searchPlaceholder={isFr ? 'Rechercher…' : 'Search…'}
                emptyLabel={isFr ? 'Aucun résultat' : 'No matches found'}
                options={drivers.filter((d) => d.id !== reassignJob.assignedDriverId).map((d) => ({ value: d.id, label: d.fullName }))}
              />
            </div>
            <div>
              <label className="block mb-1 font-medium">{isFr ? 'Camion' : 'Truck'}</label>
              <SearchableSelect
                value={reassignVehicleId}
                onChange={(v) => { setReassignVehicleId(v); setReassignError(null); }}
                placeholder={isFr ? 'Aucun camion' : 'No truck'}
                searchPlaceholder={isFr ? 'Rechercher…' : 'Search…'}
                emptyLabel={isFr ? 'Aucun résultat' : 'No matches found'}
                options={trucks.map((t) => ({ value: t.id, label: `${t.unitNumber} (${t.plate})` }))}
              />
            </div>
            <div>
              <label className="block mb-1 font-medium">{isFr ? 'Raison (optionnel)' : 'Reason (optional)'}</label>
              <input
                value={reassignReason}
                maxLength={500}
                onChange={(e) => setReassignReason(e.target.value)}
                placeholder={isFr ? 'Ex. : le chauffeur ne peut pas faire ce travail' : "e.g. driver can't do this job"}
                className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent"
              />
            </div>
            {reassignError && <p className="rounded-lg border border-red-300 bg-red-50 px-3 py-2 font-medium text-red-700">{reassignError}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setReassignJob(null)} className="px-3 py-1.5 rounded border border-[var(--border)] cursor-pointer">{isFr ? 'Annuler' : 'Cancel'}</button>
              <button type="submit" disabled={reassignBusy} className="px-3 py-1.5 rounded bg-[var(--primary)] text-white font-semibold cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5">
                {reassignBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {isFr ? 'Réassigner' : 'Reassign'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Super Admin Override Modal */}
      {overrideTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={submitOverride} className="w-full max-w-md rounded-2xl border border-amber-400 bg-[var(--surface)] p-5 space-y-3 text-xs">
            <h3 className="font-bold text-sm text-amber-600">Super Admin Override · {overrideTarget.jobNumber}</h3>
            <div>
              <label className="block mb-1 font-medium">{isFr ? 'Nouveau statut forcé' : 'Target status'}</label>
              <select value={overrideStatus} onChange={(e) => setOverrideStatus(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-[var(--surface)]">
                {ALL_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="block mb-1 font-medium">{isFr ? 'Raison obligatoire (journal d’audit) *' : 'Typed override reason (audited) *'}</label>
              <textarea required minLength={3} rows={2} value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOverrideTarget(null)} className="px-3 py-1.5 rounded border border-[var(--border)] cursor-pointer">{isFr ? 'Annuler' : 'Cancel'}</button>
              <button type="submit" className="px-3 py-1.5 rounded bg-amber-600 text-white font-semibold cursor-pointer">{isFr ? 'Forcer la transition' : 'Apply Override'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
