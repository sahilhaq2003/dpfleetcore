import { appConfirm, appPrompt } from '../components/ui/AppDialog';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Truck,
  MapPin,
  Clock,
  Navigation,
  CheckCircle2,
  LogOut,
  Globe,
  ArrowLeft,
  Receipt,
  FilePlus2,
  Calendar,
  Send,
  User,
  Camera,
  ChevronDown,
  Search,
  Check,
  RefreshCw,
  Download,
  Smartphone,
  Share,
  Image as ImageIcon,
  X,
  Undo2,
  Bell,
  AlertTriangle,
  ArrowUpDown,
  Trash2,
  PauseCircle,
  PlayCircle,
  MessageSquare,
  Package,
  Lock,
  SlidersHorizontal,
} from 'lucide-react';
import { apiFetch, ApiClientError } from '../services/api/client.ts';
import { useLiveRefresh } from '../hooks/useLiveRefresh.ts';
import { subscribeToWebPush } from '../utils/pushNotifications.ts';
import { useAuthStore } from '../stores/authStore.ts';
import { currencySymbol, formatMoney } from '../utils/currency.ts';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { JobMapPreview } from '../components/ui/JobMapPreview.tsx';
import { signOut } from '../components/ui/LoadingDots.tsx';
import { NotificationCenter } from '../components/ui/NotificationCenter.tsx';
import { NotificationPreferencesCard } from '../components/ui/NotificationPreferencesCard.tsx';
import { ChangePasswordCard, ChangePasswordPrompt } from '../components/driver/ChangePassword.tsx';
import { DevicePermissionsSheet } from '../components/driver/DevicePermissionsSheet.tsx';
import { promptInstall, useInstallPrompt } from '../utils/installPrompt.ts';
import { InstallAppSheet } from '../components/driver/InstallAppSheet.tsx';
import { GpsSharingCard, LIVE_WINDOW_MS, type GpsShareState } from '../components/driver/GpsSharingCard.tsx';
import {
  geoFailureMessage,
  isGeolocationSupported,
  queryGeoPermission,
  requestCurrentPosition,
  type GeoFailure,
  type GeoPermission,
  type GeoResult,
} from '../utils/geolocation.ts';
import { browserLabel, detectBrowser, installSteps } from '../utils/browserDetect.ts';

const PW_PROMPT_DISMISSED_KEY = 'dpfc_pw_prompt_dismissed';
const PERM_PROMPT_SNOOZED_KEY = 'dpfc_perm_prompt_snoozed';
const PERM_PROMPT_DONE_KEY = 'dpfc.driver.permPromptDone';
/** Job statuses where the driver is on the road or on site, so location must be shared. */
const ACTIVE_TRIP_STATUSES = ['en_route', 'arrived', 'working', 'on_break'];
let pendingAcceptJobId: string | null = (() => {
  try { return typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('acceptJob'); } catch { return null; }
})();
const INSTALL_PROMPT_SNOOZED_KEY = 'dpfc_install_prompt_snoozed';
const INSTALL_PROMPT_NEVER_KEY = 'dpfc_install_prompt_never';
import { buildGoogleMapsDirectionsUrl } from '../utils/googleMaps.ts';
import { optimizeUpload } from '../utils/optimizeUpload.ts';

type DriverTab = 'jobs' | 'bills' | 'timesheet' | 'profile';

/** Text compared ignoring case, accents, punctuation and spacing. */
const looseText = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * True when every line of the instructions comes from the client's message (original or its
 * translation) — i.e. it was auto-filled from it and is already shown in the Client message box.
 */
function repeatsClientMessage(instructions: string, ...messages: Array<string | null | undefined>): boolean {
  const sources = messages.map((m) => looseText(m ?? '')).filter(Boolean);
  const lines = instructions.split(/\r?\n/).map(looseText).filter(Boolean);
  return sources.length > 0 && lines.length > 0 && lines.every((line) => sources.some((src) => src.includes(line)));
}

interface DriverJob {
  id: string;
  jobNumber: string;
  title: string | null;
  clientNameSnapshot: string | null;
  jobType: string | null;
  serviceDate: string;
  startTime: string | null;
  endTime: string | null;
  status: string;
  nextDriverStatus: string | null;
  prevDriverStatus?: string | null;
  /** Completed job: minutes left for the driver to undo (server time); null when not applicable. */
  driverUndoMinutesLeft?: number | null;
  /** Completed more than 30 minutes ago: only the office can undo now. */
  driverUndoExpired?: boolean;
  location: string | null;
  googleMapsUrl?: string | null;
  navigationUrl?: string;
  instructions: string | null;
  /** Product / material to haul, entered at dispatch. */
  materialText?: string | null;
  /** The client's dispatch message as pasted by dispatch (verbatim) and its translation, if any. */
  originalSms?: string | null;
  sourceMessageTranslated?: string | null;
  travelHours: string | null;
  workHours: string | null;
  assignedVehicle?: { id: string; unitNumber: string; plate: string } | null;
  lockVersion: number;
}

interface WeeklySheet {
  id: string;
  weekStart: string;
  weekEnd: string;
  status: string;
  totalNetWorkSec: number;
  totalTravelSec: number;
  proofDocuments?: Array<{ id: string; originalName: string; mimeType: string; uploadedAt: string }>;
  days: Array<{
    id: string;
    date: string;
    dayName: string | null;
    firstStart: string | null;
    lastFinish: string | null;
    breakSec: number;
    netWorkSec: number;
    travelSec: number;
    observations: string | null;
    manuallyEdited?: boolean;
  }>;
}

interface BillRow {
  id: string;
  receiptCategory: string;
  billType: string;
  billNumber: string | null;
  billDate: string;
  vendor: string | null;
  amount: string | null;
  litres: string | null;
  status: string;
  jobId?: string | null;
  job?: { id: string; jobNumber: string; title: string | null; serviceDate: string } | null;
  createdAt?: string;
  updatedAt?: string;
  wasEdited?: boolean;
  attachments?: Array<{ id: string; originalName: string; mimeType: string; fileSize: number; createdAt: string }>;
}

type DatePreset = 'all' | 'today' | 'tomorrow' | 'week' | 'month' | 'last30' | 'custom';
type DateFilter = { preset: DatePreset; from: string; to: string };
const NO_DATE_FILTER: DateFilter = { preset: 'all', from: '', to: '' };
function dayKeyLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** Does a YYYY-MM-DD day fall inside the chosen period (weeks run Monday → Sunday)? */
function inDateFilter(day: string, f: DateFilter): boolean {
  if (f.preset === 'all') return true;
  const d = day.slice(0, 10);
  const now = new Date();
  const today = dayKeyLocal(now);
  if (f.preset === 'today') return d === today;
  if (f.preset === 'tomorrow') { const t = new Date(now); t.setDate(t.getDate() + 1); return d === dayKeyLocal(t); }
  if (f.preset === 'week') {
    const start = new Date(now); start.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const end = new Date(start); end.setDate(start.getDate() + 6);
    return d >= dayKeyLocal(start) && d <= dayKeyLocal(end);
  }
  if (f.preset === 'month') return d.slice(0, 7) === today.slice(0, 7);
  if (f.preset === 'last30') { const start = new Date(now); start.setDate(now.getDate() - 29); return d >= dayKeyLocal(start) && d <= today; }
  return (!f.from || d >= f.from) && (!f.to || d <= f.to);
}

const GAS_CARDS = ['SuperPass', 'PETRO', 'AMEX', 'VISA', 'TD VISA', 'MasterCard', 'Cash', 'Other'];
const SIMPLE_DRIVER_STEPS = [
  { key: 'en_route', en: 'On the Way', fr: 'En route' },
  { key: 'working', en: 'Working', fr: 'En travail' },
  { key: 'completed', en: 'Done', fr: 'Terminé' },
] as const;

function simpleStepIndex(status: string): number {
  if (['completed', 'approved', 'closed'].includes(status)) return 2;
  if (['working', 'on_break'].includes(status)) return 1;
  if (['en_route', 'arrived'].includes(status)) return 0;
  return -1;
}

const mobileInput =
  'block w-full min-w-0 max-w-full appearance-none rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] transition';
const mobileSelect =
  'block w-full min-w-0 max-w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] transition';

export function DriverPwaPage({ standalone = false }: { standalone?: boolean }) {
  const { user, accessToken, clearSession, locale, setLocale, currency, setCurrency } = useAuthStore();
  const navigate = useNavigate();
  const isFr = locale === 'fr-CA';

  const [tab, setTab] = useState<DriverTab>('jobs');
  const [passwordCardOpen, setPasswordCardOpen] = useState(false);
  const [pwPromptDismissed, setPwPromptDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(PW_PROMPT_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const dismissPwPrompt = () => {
    setPwPromptDismissed(true);
    try {
      sessionStorage.setItem(PW_PROMPT_DISMISSED_KEY, '1');
    } catch {
      /* ignore */
    }
  };
  const openChangePassword = () => {
    dismissPwPrompt();
    setTab('profile');
    setPasswordCardOpen(true);
    window.setTimeout(() => {
      document.getElementById('driver-change-password')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
  };
  const [jobScope, setJobScope] = useState<'active' | 'completed' | 'all'>('active');
  const [activeSort, setActiveSort] = useState<'soonest' | 'latest' | 'status' | 'client'>('soonest');
  const [jobSearch, setJobSearch] = useState('');
  const [jobDateFilter, setJobDateFilter] = useState<DateFilter>(NO_DATE_FILTER);
  const [jobClientFilter, setJobClientFilter] = useState('');
  const [jobStatusFilter, setJobStatusFilter] = useState('');
  const [jobFiltersOpen, setJobFiltersOpen] = useState(false);
  const [billSearch, setBillSearch] = useState('');
  const [billCategoryFilter, setBillCategoryFilter] = useState<'' | 'job' | 'gas' | 'other'>('');
  const [billStatusFilter, setBillStatusFilter] = useState('');
  const [billDateFilter, setBillDateFilter] = useState<DateFilter>(NO_DATE_FILTER);
  const [sheetStatusFilter, setSheetStatusFilter] = useState('');
  const [sheetMonthFilter, setSheetMonthFilter] = useState('');
  const [jobs, setJobs] = useState<DriverJob[]>([]);
  const [bills, setBills] = useState<BillRow[]>([]);
  const [sheets, setSheets] = useState<WeeklySheet[]>([]);
  const [loading, setLoading] = useState(false);
  const [noteOpenId, setNoteOpenId] = useState<string | null>(null);
  const [stepNote, setStepNote] = useState<Record<string, string>>({});

  // Bill form state
  const [billFormOpen, setBillFormOpen] = useState(false);
  const [billJobId, setBillJobId] = useState('');
  const [billCategory, setBillCategory] = useState<'job' | 'gas' | 'other'>('job');
  const [billType, setBillType] = useState('by_hour');
  const [billDate, setBillDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [billNumber, setBillNumber] = useState('');
  const [vendor, setVendor] = useState('');
  const [amount, setAmount] = useState('');
  const [quantityValue, setQuantityValue] = useState('');
  /** Jobs are created with a start time only; the driver enters the end time on the job bill. */
  const [billEndTime, setBillEndTime] = useState('');
  /** Filters for the "Assigned job" picker (finding a job among many). */
  const [billJobDate, setBillJobDate] = useState('');
  const [billJobClient, setBillJobClient] = useState('');
  const billJob = jobs.find((j) => j.id === billJobId);
  useEffect(() => { setBillEndTime(billJob?.endTime ?? ''); }, [billJob?.id, billJob?.endTime]);
  const [litres, setLitres] = useState('');
  const [cardType, setCardType] = useState(GAS_CARDS[0]!);
  const [cardNumber, setCardNumber] = useState('');
  const [paidBridge, setPaidBridge] = useState(false);
  const [billNotes, setBillNotes] = useState('');
  const [billFiles, setBillFiles] = useState<File[]>([]);
  const addBillFiles = (files: File[]) => setBillFiles((current) => [...current, ...files].slice(0, 20));
  const [editBillId, setEditBillId] = useState<string | null>(null);
  const [confirmDeleteBillId, setConfirmDeleteBillId] = useState<string | null>(null);
  const [deletingBillId, setDeletingBillId] = useState<string | null>(null);
  const [editLine, setEditLine] = useState<{ sheetId: string; lineId: string; label: string; startTime: string; endTime: string; breakMinutes: string; travelHours: string; observations: string } | null>(null);
  const editLineFormRef = useRef<HTMLFormElement>(null);
  // Tapping “Edit” on a day scrolls the edit form into view (it opens below the week’s day list).
  useEffect(() => {
    if (!editLine) return;
    const t = window.setTimeout(() => editLineFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
    return () => window.clearTimeout(t);
  }, [editLine?.sheetId, editLine?.lineId]);
  const [timesheetProofs, setTimesheetProofs] = useState<Record<string, File | null>>({});
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const [sosBusy, setSosBusy] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  async function triggerSos() {
    if (!accessToken || sosBusy) return;
    const note = await appPrompt({
      title: isFr ? 'Alerte SOS urgence' : 'Emergency SOS alert',
      message: isFr ? 'Votre répartiteur sera averti immédiatement.' : 'Your dispatcher will be alerted immediately.',
      tone: 'danger',
      confirmLabel: isFr ? 'Envoyer le SOS' : 'Send SOS',
      cancelLabel: isFr ? 'Annuler' : 'Cancel',
      input: { label: isFr ? 'Détails (ex : panne, accident)' : 'Details (e.g. breakdown, accident)', multiline: true, defaultValue: isFr ? 'Assistance urgente demandée' : 'Urgent assistance needed' },
    });
    if (note === null) return;
    setSosBusy(true);
    try {
      await apiFetch('/api/v1/notifications/sos', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          message: note.trim() || 'Emergency SOS triggered by driver',
          latitude: lastCoordsRef.current?.lat ?? null,
          longitude: lastCoordsRef.current?.lng ?? null,
        }),
      });
      showToast(isFr ? 'Alerte SOS envoyée à l’équipe de répartition !' : 'Emergency SOS alert sent to Dispatch & Management!');
    } catch {
      setError(isFr ? 'Échec de l’envoi SOS.' : 'Failed to send SOS alert.');
    } finally {
      setSosBusy(false);
    }
  }

  useEffect(() => {
    const isTextInput = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (tag === 'INPUT') {
        const type = (el as HTMLInputElement).type?.toLowerCase();
        return !['checkbox', 'radio', 'file', 'button', 'submit', 'reset'].includes(type);
      }
      return false;
    };
    let blurTimer: number | null = null;
    const onFocusIn = (e: FocusEvent) => {
      if (isTextInput(e.target)) {
        if (blurTimer !== null) {
          window.clearTimeout(blurTimer);
          blurTimer = null;
        }
        setKeyboardOpen(true);
      }
    };
    const onFocusOut = () => {
      blurTimer = window.setTimeout(() => {
        if (!isTextInput(document.activeElement)) {
          setKeyboardOpen(false);
        }
      }, 120);
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      if (blurTimer !== null) window.clearTimeout(blurTimer);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
    };
  }, []);

  async function loadAvatar() {
    if (!accessToken) return;
    const apiBase =
      (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
      (import.meta.env.VITE_API_URL as string | undefined) ||
      '';
    try {
      const res = await fetch(`${apiBase}/api/v1/profile/avatar?t=${Date.now()}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setAvatarUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    } catch {
      /* ignore if no avatar uploaded yet */
    }
  }

  async function handleAvatarUpload(file: File | null) {
    if (!file || !accessToken) return;
    setAvatarUploading(true);
    setError(null);
    const apiBase =
      (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
      (import.meta.env.VITE_API_URL as string | undefined) ||
      '';
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${apiBase}/api/v1/profile/avatar`, {
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: fd,
      });
      if (!res.ok) {
        setError(isFr ? 'Impossible de téléverser la photo (JPG/PNG/WEBP, max 5 Mo).' : 'Could not upload photo (JPG/PNG/WEBP, max 5 MB).');
        return;
      }
      await loadAvatar();
      showToast(isFr ? 'Photo de profil mise à jour.' : 'Profile photo updated.');
    } catch {
      setError(isFr ? 'Erreur réseau lors du téléversement.' : 'Network error uploading photo.');
    } finally {
      setAvatarUploading(false);
    }
  }

  useEffect(() => {
    void loadAvatar();
  }, [accessToken]);
  const lastPingAtRef = useRef(0);
  const lastCoordsRef = useRef<{ lat: number; lng: number; accuracy?: number } | null>(null);
  // GPS sharing status for the Profile card: when the phone last found a position, and when a
  // position last reached the server (dispatch shows LIVE for 2 min after that).
  const gpsFixAtRef = useRef<number | null>(null);
  const gpsSentAtRef = useRef<number | null>(null);
  const gpsSendFailedRef = useRef(false);
  const jobsRef = useRef<DriverJob[]>([]);
  jobsRef.current = jobs;

  async function sendGpsPing(lat: number, lng: number, accuracyM?: number, source: 'BROWSER' | 'TIME_EVENT' = 'BROWSER', jobIdOverride?: string) {
    if (!accessToken) return;
    const apiBase =
      (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
      (import.meta.env.VITE_API_URL as string | undefined) ||
      '';
    const activeJob =
      (jobIdOverride ? jobsRef.current.find((j) => j.id === jobIdOverride) : null) ??
      jobsRef.current.find((j) => ['working', 'on_break', 'en_route', 'arrived', 'accepted', 'assigned'].includes(j.status));
    try {
      const res = await fetch(`${apiBase}/api/v1/live-map/ping`, {
        method: 'POST',
        keepalive: true,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          latitude: lat,
          longitude: lng,
          accuracyM: accuracyM ?? null,
          jobId: activeJob?.id ?? null,
          truckId: activeJob?.assignedVehicle?.id ?? null,
          source,
        }),
      });
      if (res.ok) {
        gpsSentAtRef.current = Date.now();
        gpsSendFailedRef.current = false;
      } else {
        gpsSendFailedRef.current = true;
      }
    } catch {
      /* transient offline GPS ping errors: shown as "Offline" on the Profile card */
      gpsSendFailedRef.current = true;
    }
  }

  // ── Device permissions: ask once, remember the driver's choice, never re-prompt on every launch ──
  const LOCATION_OPT_IN_KEY = 'dpfc.driver.locationOptIn';
  const [locationPerm, setLocationPerm] = useState<GeoPermission>(() =>
    !isGeolocationSupported() ? 'unsupported' : typeof navigator !== 'undefined' && typeof navigator.permissions?.query === 'function' ? 'loading' : 'prompt',
  );
  // Answer from the Geolocation API itself in this page ('granted' / 'denied'), which always wins
  // over the Permissions API: iOS can keep reporting a stale 'denied' after Settings change.
  const geoVerifiedRef = useRef<'granted' | 'denied' | null>(null);
  const [locationIssue, setLocationIssue] = useState<GeoFailure | null>(null);
  const [locationChecking, setLocationChecking] = useState(false);
  const gpsErrorShownRef = useRef<string | null>(null);
  const lastSilentGeoCheckRef = useRef(0);
  const applyPermissionHint = (state: 'granted' | 'prompt' | 'denied') => {
    if (geoVerifiedRef.current === 'granted' && state !== 'granted') return; // a real fix beats a stale hint
    if (state === 'granted') geoVerifiedRef.current = null;
    setLocationPerm(state);
  };
  const [locationOptIn, setLocationOptIn] = useState(() => {
    try { return localStorage.getItem(LOCATION_OPT_IN_KEY) === '1'; } catch { return false; }
  });
  const [notifPerm, setNotifPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );
  // "Later" hides the permissions popup only until the app is opened again (or the next sign-in).
  const [permCardHidden, setPermCardHiddenState] = useState(() => {
    try { return sessionStorage.getItem(PERM_PROMPT_SNOOZED_KEY) === '1'; } catch { return false; }
  });
  const setPermCardHidden = (hidden: boolean) => {
    setPermCardHiddenState(hidden);
    try {
      if (hidden) sessionStorage.setItem(PERM_PROMPT_SNOOZED_KEY, '1');
      else sessionStorage.removeItem(PERM_PROMPT_SNOOZED_KEY);
    } catch { /* private mode */ }
  };
  const [permBusy, setPermBusy] = useState(false);
  // The permissions popup opens by itself only once per device. After the driver answers it (Allow or
  // Later) it stays closed; they can reopen it from Profile → GPS sharing. Drivers who already opted in
  // before this change count as answered.
  const [permPromptDone, setPermPromptDone] = useState(() => {
    try { return localStorage.getItem(PERM_PROMPT_DONE_KEY) === '1' || localStorage.getItem(LOCATION_OPT_IN_KEY) === '1'; } catch { return false; }
  });
  const markPermPromptDone = () => {
    setPermPromptDone(true);
    try { localStorage.setItem(PERM_PROMPT_DONE_KEY, '1'); } catch { /* private mode */ }
  };
  // Opened on purpose (Profile → "How to turn it on", or a refusal that needs the steps shown).
  const [permSheetManual, setPermSheetManual] = useState(false);

  /**
   * Asks the Geolocation API for a real position and records the outcome. TIMEOUT and
   * POSITION_UNAVAILABLE mean permission IS granted (the browser only reports them after access is
   * allowed), so tracking starts and recovers on its own once a signal is available.
   */
  async function verifyLocationAccess(): Promise<GeoResult> {
    const result = await requestCurrentPosition({ enableHighAccuracy: false, timeout: 15_000, maximumAge: 0 });
    if (result.ok) {
      geoVerifiedRef.current = 'granted';
      setLocationPerm('granted');
      setLocationIssue(null);
      const { latitude, longitude, accuracy } = result.position.coords;
      gpsFixAtRef.current = Date.now();
      lastCoordsRef.current = { lat: latitude, lng: longitude, accuracy: Number.isFinite(accuracy) ? accuracy : undefined };
    } else if (result.reason === 'denied') {
      geoVerifiedRef.current = 'denied';
      setLocationPerm('denied');
      setLocationIssue('denied');
    } else if (result.reason === 'unavailable' || result.reason === 'timeout') {
      geoVerifiedRef.current = 'granted';
      setLocationPerm('granted');
      setLocationIssue(result.reason);
    } else {
      setLocationIssue(result.reason); // no-response / unsupported: state unknown, keep it as is
    }
    return result;
  }

  // Re-read permissions (e.g. after the driver changed them in phone Settings). Notifications and the
  // Permissions API hint are read without prompting. If location is blocked, also ask the Geolocation
  // API itself (a blocked site is never shown a prompt), at most once every 10 s.
  const recheckPermissions = () => {
    if (typeof window !== 'undefined' && 'Notification' in window) setNotifPerm(Notification.permission);
    void queryGeoPermission().then((state) => {
      if (state) applyPermissionHint(state);
    });
    if (locationPermRef.current === 'denied' && Date.now() - lastSilentGeoCheckRef.current > 10_000) {
      lastSilentGeoCheckRef.current = Date.now();
      void verifyLocationAccess();
    }
  };
  const locationPermRef = useRef(locationPerm);
  locationPermRef.current = locationPerm;

  // "I've turned it on — check again": always asks for a real position instead of trusting cached state.
  async function checkLocationAgain() {
    if (locationChecking) return;
    setLocationChecking(true);
    try {
      if (typeof window !== 'undefined' && 'Notification' in window) setNotifPerm(Notification.permission);
      if (locationPerm !== 'granted' && locationPerm !== 'unsupported') {
        lastSilentGeoCheckRef.current = Date.now();
        const result = await verifyLocationAccess();
        if (result.ok) {
          try { localStorage.setItem(LOCATION_OPT_IN_KEY, '1'); } catch { /* private mode */ }
          setLocationOptIn(true);
          showToast(isFr ? 'Localisation activée.' : 'Location is on.');
        } else if (result.reason === 'timeout' || result.reason === 'unavailable') {
          showGpsWarning(geoFailureMessage(result.reason, isFr, isIos));
        }
      }
    } finally {
      setLocationChecking(false);
    }
  }

  function showGpsWarning(text: string) {
    gpsErrorShownRef.current = text;
    setError(text);
  }
  function clearGpsWarning() {
    if (!gpsErrorShownRef.current) return;
    setError((cur) => (cur === gpsErrorShownRef.current ? null : cur));
    gpsErrorShownRef.current = null;
  }

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') recheckPermissions();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  useEffect(() => {
    let status: PermissionStatus | null = null;
    let cancelled = false;
    if (!isGeolocationSupported()) return;
    // Browsers without a geolocation Permissions API (or that never answer) start in 'prompt'.
    const fallback = window.setTimeout(() => setLocationPerm((p) => (p === 'loading' ? 'prompt' : p)), 3_000);
    if (typeof navigator.permissions?.query !== 'function') {
      setLocationPerm((p) => (p === 'loading' ? 'prompt' : p));
    } else {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((s) => {
          if (cancelled) return;
          status = s;
          applyPermissionHint(s.state);
          s.onchange = () => applyPermissionHint(s.state);
        })
        .catch(() => setLocationPerm((p) => (p === 'loading' ? 'prompt' : p)));
    }
    return () => {
      cancelled = true;
      window.clearTimeout(fallback);
      if (status) status.onchange = null;
    };
  }, []);

  // A job is being driven or worked: location sharing must be on.
  const hasActiveTrip = jobs.some((j) => ACTIVE_TRIP_STATUSES.includes(j.status));
  // GPS runs whenever the phone has already granted access. When the phone would ask again (iOS
  // home-screen apps often forget the answer), it only starts once the driver has opted in AND a job
  // is under way — so drivers aren't asked at every app launch, and sharing starts with the job.
  // Location is shared only from "On the way" until the job is done — never outside a job.
  const trackingAllowed = hasActiveTrip && (locationPerm === 'granted' || (locationOptIn && locationPerm === 'prompt'));

  // Re-render the Profile GPS card every 5 s while it is visible, so "Live" / "x s ago" stay current.
  const [gpsNow, setGpsNow] = useState(() => Date.now());
  useEffect(() => {
    if (tab !== 'profile') return;
    setGpsNow(Date.now());
    const id = window.setInterval(() => setGpsNow(Date.now()), 5_000);
    return () => window.clearInterval(id);
  }, [tab]);
  const gpsShareState: GpsShareState = (() => {
    if (locationPerm === 'unsupported') return 'unsupported';
    if (locationPerm === 'loading') return 'checking';
    if (locationPerm === 'denied') return 'blocked';
    if (!trackingAllowed) return locationPerm === 'granted' || (locationOptIn && locationPerm === 'prompt') ? 'standby' : 'off';
    const sentAt = gpsSentAtRef.current;
    const fixAt = gpsFixAtRef.current;
    if (sentAt && gpsNow - sentAt < LIVE_WINDOW_MS) return 'live';
    const offline = gpsSendFailedRef.current || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (offline && fixAt && gpsNow - fixAt < LIVE_WINDOW_MS) return 'offline';
    if (!sentAt) return 'searching';
    return 'stale';
  })();

  async function enableDevicePermissions() {
    setPermBusy(true);
    markPermPromptDone();
    setPermSheetManual(false);
    try {
      try { localStorage.setItem(LOCATION_OPT_IN_KEY, '1'); } catch { /* private mode */ }
      setLocationOptIn(true);
      if (locationPerm !== 'granted' && locationPerm !== 'unsupported') {
        const result = await verifyLocationAccess();
        if (!result.ok && (result.reason === 'timeout' || result.reason === 'unavailable')) {
          showGpsWarning(geoFailureMessage(result.reason, isFr, isIos));
        }
        // Refused: keep the popup open so the driver sees how to turn it on.
        if (!result.ok && (result.reason === 'denied' || result.reason === 'no-response')) setPermSheetManual(true);
      }
      if (notifPerm === 'default') {
        if (accessToken) await subscribeToWebPush(accessToken).catch(() => undefined);
        else await Notification.requestPermission().catch(() => undefined);
        setNotifPerm(Notification.permission);
      }
    } finally {
      setPermBusy(false);
    }
  }

  const needsLocation = locationPerm === 'prompt' || locationPerm === 'denied';
  const needsNotifications = notifPerm === 'default' || notifPerm === 'denied';
  const blocked = locationPerm === 'denied' || notifPerm === 'denied';
  const showPermissionCard =
    permSheetManual ||
    (!permPromptDone && !permCardHidden && (needsLocation || needsNotifications) && !(locationOptIn && !blocked && notifPerm !== 'default'));
  const closePermissionSheet = () => {
    markPermPromptDone();
    setPermSheetManual(false);
    setPermCardHidden(true);
  };

  useEffect(() => {
    if (!accessToken || !trackingAllowed) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        geoVerifiedRef.current = 'granted';
        setLocationPerm('granted');
        setLocationIssue(null);
        clearGpsWarning();
        gpsFixAtRef.current = Date.now();
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : undefined;
        lastCoordsRef.current = { lat, lng, accuracy: acc };
        const now = Date.now();
        if (now - lastPingAtRef.current >= 3_000) {
          lastPingAtRef.current = now;
          void sendGpsPing(lat, lng, acc, 'BROWSER');
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          // Access revoked while the app is running (e.g. changed in Settings).
          geoVerifiedRef.current = 'denied';
          setLocationPerm('denied');
          setLocationIssue('denied');
        }
        /* other geolocation errors (timeout / no signal) are transient while driving; the watch keeps retrying */
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 },
    );

    const heartbeat = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const cur = lastCoordsRef.current;
      if (cur && Date.now() - lastPingAtRef.current >= 10_000) {
        lastPingAtRef.current = Date.now();
        void sendGpsPing(cur.lat, cur.lng, cur.accuracy, 'BROWSER');
      }
    }, 10_000);

    let wakeLock: { release: () => Promise<void> } | null = null;
    const requestWakeLock = async () => {
      try {
        const wl = (navigator as unknown as { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        if (wl && document.visibilityState === 'visible') wakeLock = await wl.request('screen');
      } catch { /* not supported / battery saver */ }
    };
    void requestWakeLock();
    const sendNow = () => {
      const cur = lastCoordsRef.current;
      if (!cur) return;
      lastPingAtRef.current = Date.now();
      void sendGpsPing(cur.lat, cur.lng, cur.accuracy, 'BROWSER');
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void requestWakeLock();
        // Fresh fix as soon as the driver is back in the app.
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            lastCoordsRef.current = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : undefined };
            gpsFixAtRef.current = Date.now();
            sendNow();
          },
          () => sendNow(),
          { enableHighAccuracy: true, maximumAge: 30_000, timeout: 10_000 },
        );
      } else {
        sendNow();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', sendNow);

    return () => {
      navigator.geolocation.clearWatch(watchId);
      window.clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', sendNow);
      void wakeLock?.release().catch(() => undefined);
    };
  }, [accessToken, trackingAllowed]);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3500);
  }

  /** Google Maps opens only after the driver taps "Start driving" (job is en route or later). */
  async function promptStartDriveForMaps(job: DriverJob) {
    if (job.nextDriverStatus === 'en_route') {
      const ok = await appConfirm({
        title: isFr ? 'Commencez le trajet d’abord' : 'Start the drive first',
        message: isFr
          ? 'Appuyez sur « Commencer à conduire » avant d’ouvrir Google Maps. Votre temps de trajet commencera et le répartiteur verra que vous êtes en route.'
          : 'Tap "Start Driving" before opening Google Maps. Your travel time will start and dispatch will see that you are on the way.',
        tone: 'primary',
        confirmLabel: isFr ? 'Commencer à conduire' : 'Start driving',
        cancelLabel: isFr ? 'Pas encore' : 'Not yet',
      });
      if (ok) await advanceJob(job, true);
      return;
    }
    showToast(
      isFr
        ? 'Acceptez le travail puis commencez le trajet pour ouvrir Google Maps.'
        : 'Accept the job, then start the drive to open Google Maps.',
    );
  }

  async function loadAll(silent = false) {
    if (!accessToken) return;
    if (!silent) setLoading(true);
    try {
      const [jRes, bRes, sRes, prefRes] = await Promise.all([
        apiFetch<{ items: DriverJob[] }>('/api/v1/jobs', { token: accessToken }).catch(() => ({ items: [] })),
        apiFetch<{ items: BillRow[] }>('/api/v1/bills', { token: accessToken }).catch(() => ({ items: [] })),
        apiFetch<{ items: WeeklySheet[] }>('/api/v1/weekly-timesheets', { token: accessToken }).catch(() => ({ items: [] })),
        apiFetch<{ currency?: string }>('/api/v1/company/preferences', { token: accessToken }).catch(() => ({ currency: undefined })),
      ]);
      if (prefRes.currency) setCurrency(prefRes.currency);
      setJobs(jRes.items);
      setBills(bRes.items);
      setSheets(sRes.items);
      const billable = jRes.items.find((j) => ['accepted', 'en_route', 'arrived', 'working', 'on_break', 'completed'].includes(j.status));
      if (!billJobId && billable) setBillJobId(billable.id);
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, [accessToken]);

  useLiveRefresh(() => loadAll(true), 10_000, Boolean(accessToken));

  // "Accept" tapped on the phone notification: accept that job once the job list is loaded.
  useEffect(() => {
    const jobId = pendingAcceptJobId;
    if (!accessToken || !jobId) return;
    const job = jobs.find((j) => j.id === jobId);
    if (!job) return;
    pendingAcceptJobId = null;
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('acceptJob');
      window.history.replaceState(window.history.state, '', url.toString());
    } catch { /* ignore */ }
    if (job.status !== 'assigned') {
      if (job.status === 'accepted') showToast(isFr ? `${job.jobNumber} déjà accepté.` : `${job.jobNumber} already accepted.`);
      return;
    }
    void apiFetch(`/api/v1/jobs/${job.id}/status`, {
      method: 'POST', token: accessToken,
      body: JSON.stringify({ status: 'accepted', note: 'Accepted from notification', lockVersion: job.lockVersion }),
    })
      .then(() => { showToast(isFr ? `Travail ${job.jobNumber} accepté.` : `Job ${job.jobNumber} accepted.`); return loadAll(true); })
      .catch((err) => setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Accept failed'));
  }, [accessToken, jobs]);

  /**
   * Starting a job turns location sharing on by itself — no separate "turn on" tap. The GPS watch
   * starts as soon as the job list shows the trip under way. If the phone blocks location, the
   * driver gets one short notice instead of a popup.
   */
  function ensureLocationSharingForTrip() {
    if (!locationOptIn) {
      try { localStorage.setItem(LOCATION_OPT_IN_KEY, '1'); } catch { /* private mode */ }
      setLocationOptIn(true);
    }
    if (locationPerm === 'denied') {
      showGpsWarning(
        isFr
          ? 'La localisation est bloquée sur ce téléphone : le répartiteur ne voit pas votre position. Profil → Partage GPS pour l’activer.'
          : 'Location is blocked on this phone, so dispatch can’t see you. Go to Profile → GPS sharing to turn it on.',
      );
    }
  }

  async function advanceJob(job: DriverJob, alreadyConfirmed = false) {
    if (!accessToken || !job.nextDriverStatus) return;
    if (job.nextDriverStatus === 'en_route' && !alreadyConfirmed) {
      const jobName = job.title ?? job.clientNameSnapshot ?? job.jobNumber;
      const startsAt = `${job.serviceDate.slice(0, 10)}${job.startTime ? ` · ${job.startTime}` : ''}`;
      const ok = await appConfirm({
        title: isFr ? 'Commencer à conduire vers ce travail ?' : 'Start driving to this job?',
        message: [
          `${job.jobNumber} — ${jobName}`,
          job.location ? `📍 ${job.location}` : null,
          job.materialText?.trim() ? `📦 ${job.materialText}` : null,
          `🕒 ${startsAt}`,
          '',
          isFr
            ? 'Votre temps de trajet commencera maintenant et le répartiteur verra que vous êtes en route.'
            : 'Your travel time starts now and dispatch will see that you are on the way.',
        ].filter((line) => line !== null).join('\n'),
        tone: 'primary',
        confirmLabel: isFr ? 'Oui, commencer' : 'Yes, start driving',
        cancelLabel: isFr ? 'Pas encore' : 'Not yet',
      });
      if (!ok) return;
    }
    setError(null);
    try {
      await apiFetch(`/api/v1/jobs/${job.id}/status`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          status: job.nextDriverStatus,
          note: stepNote[job.id]?.trim() || null,
          lockVersion: job.lockVersion,
        }),
      });
      setStepNote((prev) => ({ ...prev, [job.id]: '' }));
      setNoteOpenId(null);
      if (ACTIVE_TRIP_STATUSES.includes(job.nextDriverStatus)) ensureLocationSharingForTrip();
      if (lastCoordsRef.current) {
        lastPingAtRef.current = Date.now();
        void sendGpsPing(lastCoordsRef.current.lat, lastCoordsRef.current.lng, lastCoordsRef.current.accuracy, 'TIME_EVENT', job.id);
      }
      showToast(`${job.jobNumber} → ${job.nextDriverStatus.replace('_', ' ')}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Update failed');
    }
  }

  async function toggleBreak(job: DriverJob) {
    if (!accessToken || !['working', 'on_break'].includes(job.status)) return;
    const nextStatus = job.status === 'on_break' ? 'working' : 'on_break';
    setError(null);
    try {
      await apiFetch(`/api/v1/jobs/${job.id}/status`, {
        method: 'POST', token: accessToken,
        body: JSON.stringify({ status: nextStatus, note: nextStatus === 'on_break' ? 'Driver started break' : 'Driver resumed work', lockVersion: job.lockVersion }),
      });
      showToast(nextStatus === 'on_break' ? (isFr ? 'Pause démarrée.' : 'Break started.') : (isFr ? 'Travail repris.' : 'Work resumed.'));
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Break update failed');
    }
  }

  async function revertJob(job: DriverJob) {
    if (!accessToken || !job.prevDriverStatus) return;
    const label = prevLabel(job.prevDriverStatus);
    if (!(await appConfirm({
      title: isFr ? `Revenir à « ${label} » ?` : `Go back to "${label}"?`,
      message: isFr ? 'Le statut du travail reviendra à l’étape précédente.' : 'The job status will move back to the previous step.',
      tone: 'warning',
      confirmLabel: isFr ? 'Revenir' : 'Go back',
      cancelLabel: isFr ? 'Annuler' : 'Cancel',
    }))) return;
    setError(null);
    try {
      await apiFetch(`/api/v1/jobs/${job.id}/status`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({
          status: job.prevDriverStatus,
          note: 'Driver stepped back',
          lockVersion: job.lockVersion,
        }),
      });
      showToast(`${job.jobNumber} ← ${label}`);
      await loadAll();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'UNDO_WINDOW_EXPIRED') {
        setError(isFr ? 'Les 30 minutes pour annuler sont écoulées. Contactez le bureau pour revenir en arrière.' : 'The 30 minutes to undo have passed. Contact the office to go back.');
        await loadAll();
        return;
      }
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Step back failed');
    }
  }

  async function submitBill(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !billJobId) return;
    setError(null);
    try {
      const selectedJob = jobs.find((j) => j.id === billJobId);
      const created = await apiFetch<{ id: string }>(editBillId ? `/api/v1/bills/${editBillId}` : '/api/v1/bills', {
        method: editBillId ? 'PATCH' : 'POST',
        token: accessToken,
        body: JSON.stringify({
          jobId: billJobId,
          vehicleId: selectedJob?.assignedVehicle?.id ?? null,
          receiptCategory: billCategory,
          billType: billCategory === 'gas' ? 'gas' : billType,
          jobBillMode: billCategory === 'job' ? billType : null,
          billNumber: billNumber.trim() || null,
          billDate,
          vendor: vendor.trim() || null,
          amount: amount.trim() || null,
          endTime: billCategory === 'job' && billEndTime ? billEndTime : undefined,
          quantityValue: billCategory === 'job' && quantityValue.trim() ? quantityValue.trim() : null,
          quantityUnit: billCategory === 'job' ? (billType === 'by_hour' ? 'hours' : billType === 'by_ton' ? 'tons' : 'voyages') : null,
          litres: billCategory === 'gas' && litres.trim() ? litres.trim() : null,
          cardType: billCategory === 'gas' ? cardType : null,
          cardNumber: billCategory === 'gas' && cardNumber.trim() ? cardNumber.trim() : null,
          paidBridge: billCategory === 'other' ? paidBridge : false,
          notes: billNotes.trim() || null,
        }),
      });

      if (billFiles.length) {
        const fd = new FormData();
        const optimized = await Promise.all(billFiles.map((file) => optimizeUpload(file)));
        for (const file of optimized) fd.append('files', file);
        const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:5000';
        const upload = await fetch(`${apiBase}/api/v1/bills/${created.id}/upload`, {
          method: 'POST',
          credentials: 'include',
          headers: { Authorization: `Bearer ${accessToken}` },
          body: fd,
        });
        if (!upload.ok) throw new Error(`Receipt upload failed (${upload.status})`);
      }

      setBillNumber('');
      setVendor('');
      setAmount('');
      setQuantityValue('');
      setLitres('');
      setBillNotes('');
      setBillFiles([]);
      setEditBillId(null);
      setBillFormOpen(false);
      showToast(editBillId ? (isFr ? 'Facture modifiée; la révision est visible au bureau.' : 'Bill updated; the revision is visible to the office.') : (isFr ? 'Facture ajoutée avec succès !' : 'Bill submitted successfully!'));
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Bill submission failed');
    }
  }

  function editBill(bill: BillRow) {
    setEditBillId(bill.id);
    setBillJobId(bill.jobId ?? '');
    setBillCategory(bill.receiptCategory as 'job' | 'gas' | 'other');
    setBillType(bill.billType);
    setBillDate(bill.billDate.slice(0, 10));
    setBillNumber(bill.billNumber ?? '');
    setVendor(bill.vendor ?? '');
    setAmount(bill.amount ?? '');
    setLitres(bill.litres ?? '');
    setBillFormOpen(true);
  }

  async function deleteBill(billId: string) {
    if (!accessToken || deletingBillId) return;
    if (!(await appConfirm({
      title: isFr ? 'Supprimer cette facture ?' : 'Delete this bill?',
      message: isFr ? 'La facture et son reçu seront supprimés.' : 'The bill and its receipt will be removed.',
      tone: 'danger',
      confirmLabel: isFr ? 'Oui, supprimer' : 'Yes, delete',
      cancelLabel: isFr ? 'Annuler' : 'Cancel',
    }))) return;
    setDeletingBillId(billId);
    setError(null);
    try {
      await apiFetch(`/api/v1/bills/${billId}`, { method: 'DELETE', token: accessToken });
      setBills((prev) => prev.filter((b) => b.id !== billId));
      setConfirmDeleteBillId(null);
      showToast(isFr ? 'Facture supprimée.' : 'Bill deleted.');
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Failed to delete bill');
    } finally {
      setDeletingBillId(null);
    }
  }

  const [autoBuiltWeek, setAutoBuiltWeek] = useState(false);
  // One-tap install on Android/desktop browsers; iPhone needs Share → Add to Home Screen (no API).
  const { canInstall, installed: isInstalled } = useInstallPrompt();
  const installPrompt = canInstall;
  const isIos =
    typeof navigator !== 'undefined' &&
    (/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const [showIosGuide, setShowIosGuide] = useState(false);
  const browserInfo = detectBrowser();

  // Post-login install popup (phones only). "Later" = until the app is reopened / next sign-in;
  // "I already installed it" = never again on this browser.
  const isAndroid = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
  const [installSheetHidden, setInstallSheetHidden] = useState(() => {
    try {
      return sessionStorage.getItem(INSTALL_PROMPT_SNOOZED_KEY) === '1' || localStorage.getItem(INSTALL_PROMPT_NEVER_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [installBusy, setInstallBusy] = useState(false);
  const hideInstallSheet = (forever: boolean) => {
    setInstallSheetHidden(true);
    try {
      if (forever) localStorage.setItem(INSTALL_PROMPT_NEVER_KEY, '1');
      else sessionStorage.setItem(INSTALL_PROMPT_SNOOZED_KEY, '1');
    } catch {
      /* private mode */
    }
  };
  const showInstallSheet = !isInstalled && !installSheetHidden && (isIos || isAndroid);

  async function installFromSheet() {
    setInstallBusy(true);
    try {
      const outcome = await promptInstall();
      if (outcome === 'accepted') {
        hideInstallSheet(true);
        showToast(isFr ? 'Application installée ! Ouvrez-la depuis l’écran d’accueil.' : 'App installed! Open it from your home screen.');
      }
    } finally {
      setInstallBusy(false);
    }
  }

  async function triggerInstallApp() {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      showToast(isFr ? 'Application installée !' : 'App installed on your phone!');
      return;
    }
    if (outcome === 'unavailable') setShowIosGuide((v) => !v);
  }

  async function buildCurrentWeek(silent = false) {
    if (!accessToken) return;
    if (!silent) setError(null);
    try {
      await apiFetch('/api/v1/weekly-timesheets/build', { method: 'POST', token: accessToken, body: JSON.stringify({}) });
      if (!silent) showToast(isFr ? 'Feuille hebdomadaire synchronisée.' : 'Weekly timesheet synced from jobs.');
      await loadAll();
    } catch (err) {
      if (!silent) setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Failed to build week');
    }
  }

  // Automatically create the current week's timesheet whenever a new week begins (no manual button needed)
  useEffect(() => {
    if (tab !== 'timesheet' || !accessToken || loading || autoBuiltWeek) return;
    const today = new Date().toISOString().slice(0, 10);
    const hasCurrentWeek = sheets.some((s) => today >= s.weekStart.slice(0, 10) && today <= s.weekEnd.slice(0, 10));
    if (!hasCurrentWeek) {
      setAutoBuiltWeek(true);
      void buildCurrentWeek(true);
    }
  }, [tab, accessToken, loading, sheets, autoBuiltWeek]);

  async function submitWeek(sheetId: string) {
    if (!accessToken) return;
    const sheet = sheets.find((x) => x.id === sheetId);
    if (sheet) {
      const hours = (sheet.totalNetWorkSec / 3600).toFixed(2);
      const ok = await appConfirm({
        title: isFr ? 'Soumettre la feuille de temps ?' : 'Submit this timesheet?',
        message: isFr
          ? `Semaine du ${sheet.weekStart.slice(0, 10)} : ${hours} h de travail. Vous pourrez encore la modifier jusqu’à ce que le bureau commence la vérification.`
          : `Week of ${sheet.weekStart.slice(0, 10)}: ${hours} h of work. You can still edit it until the office starts reviewing.`,
        confirmLabel: isFr ? 'Soumettre' : 'Submit',
        cancelLabel: isFr ? 'Annuler' : 'Cancel',
        tone: 'primary',
      });
      if (!ok) return;
    }
    setError(null);
    try {
      const proof = timesheetProofs[sheetId];
      if (proof) {
        const formData = new FormData();
        formData.append('file', await optimizeUpload(proof));
        const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:5000';
        const response = await fetch(`${apiBase}/api/v1/weekly-timesheets/${sheetId}/proof`, { method: 'POST', credentials: 'include', headers: { Authorization: `Bearer ${accessToken}` }, body: formData });
        if (!response.ok) throw new Error('Proof upload failed');
      }
      await apiFetch(`/api/v1/weekly-timesheets/${sheetId}/submit`, { method: 'POST', token: accessToken, body: JSON.stringify({}) });
      setTimesheetProofs((current) => ({ ...current, [sheetId]: null }));
      showToast(isFr ? 'Feuille soumise pour approbation.' : 'Weekly timesheet submitted.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Submission failed');
    }
  }

  /** Day off (0 h) or back to the completed jobs' hours, for the day being edited. */
  async function quickDayAction(kind: 'dayOff' | 'useJobHours') {
    if (!accessToken || !editLine) return;
    setError(null);
    try {
      await apiFetch(`/api/v1/weekly-timesheets/${editLine.sheetId}/lines/${editLine.lineId}`, {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify(kind === 'dayOff' ? { dayOff: true, observations: editLine.observations.trim() || null } : { useJobHours: true }),
      });
      setEditLine(null);
      showToast(kind === 'dayOff' ? (isFr ? 'Journée marquée sans travail.' : 'Marked as day off.') : (isFr ? 'Heures des travaux rétablies.' : 'Job hours restored.'));
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Save failed');
    }
  }

  async function saveDayLine(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !editLine) return;
    setError(null);
    try {
      await apiFetch(`/api/v1/weekly-timesheets/${editLine.sheetId}/lines/${editLine.lineId}`, {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify({
          startTime: editLine.startTime,
          endTime: editLine.endTime,
          breakMinutes: Number(editLine.breakMinutes),
          travelHours: Number(editLine.travelHours || 0),
          observations: editLine.observations.trim() || null,
        }),
      });
      setEditLine(null);
      showToast(isFr ? 'Journée mise à jour.' : 'Day hours saved.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Save failed');
    }
  }

  const nextLabel = (next: string) => {
    const map: Record<string, [string, string]> = {
      accepted: ['Accepter le travail', 'Accept Job'],
      en_route: ['1 · En route (Départ)', '1 · Start Driving (On the Way)'],
      arrived: ['Arrivé au chantier', 'Mark Arrived'],
      working: ['2 · Démarrer le travail', '2 · Arrived — Start Work'],
      completed: ['3 · Terminer le travail', '3 · Complete Job'],
    };
    const pair = map[next];
    return pair ? (isFr ? pair[0] : pair[1]) : next;
  };

  const prevLabel = (prev: string) => {
    const map: Record<string, [string, string]> = {
      assigned: ['Non démarré', 'Not Started'],
      en_route: ['En route', 'On the Way'],
      working: ['En travail', 'Working'],
    };
    const pair = map[prev];
    return pair ? (isFr ? pair[0] : pair[1]) : prev.replace('_', ' ');
  };

  const nextButtonTone = (next: string) => {
    if (next === 'completed') return 'bg-emerald-600 hover:bg-emerald-700';
    if (next === 'working') return 'bg-amber-600 hover:bg-amber-700';
    return 'bg-[#2563EB] hover:bg-[#1D4ED8]';
  };

  const isCompletedStatus = (status: string) => ['completed', 'approved', 'closed'].includes(status);
  const isActiveStatus = (status: string) => !['completed', 'approved', 'closed', 'cancelled'].includes(status);

  const statusOrder: Record<string, number> = {
    working: 0,
    arrived: 1,
    en_route: 2,
    accepted: 3,
    assigned: 4,
    scheduled: 5,
    requested: 6,
  };

  const filteredJobs = jobs
    .filter((j) => {
      if (jobScope === 'active' && !isActiveStatus(j.status)) return false;
      if (jobScope === 'completed' && !isCompletedStatus(j.status)) return false;
      if (!inDateFilter(j.serviceDate, jobDateFilter)) return false;
      if (jobClientFilter && (j.clientNameSnapshot?.trim() || '—') !== jobClientFilter) return false;
      if (jobStatusFilter && (jobStatusFilter === 'working' ? !['working', 'on_break'].includes(j.status) : j.status !== jobStatusFilter)) return false;
      if (jobSearch.trim()) {
        const q = jobSearch.toLowerCase();
        return (
          j.jobNumber.toLowerCase().includes(q) ||
          (j.title ?? '').toLowerCase().includes(q) ||
          (j.clientNameSnapshot ?? '').toLowerCase().includes(q) ||
          (j.location ?? '').toLowerCase().includes(q) ||
          (j.materialText ?? '').toLowerCase().includes(q) ||
          (j.assignedVehicle?.unitNumber ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      const aKey = `${a.serviceDate.slice(0, 10)} ${a.startTime ?? '00:00'}`;
      const bKey = `${b.serviceDate.slice(0, 10)} ${b.startTime ?? '00:00'}`;
      {
        if (activeSort === 'soonest') return aKey.localeCompare(bKey);
        if (activeSort === 'latest') return bKey.localeCompare(aKey);
        if (activeSort === 'status') {
          const diff = (statusOrder[a.status] ?? 99) - (statusOrder[b.status] ?? 99);
          return diff !== 0 ? diff : aKey.localeCompare(bKey);
        }
        if (activeSort === 'client') {
          return (a.clientNameSnapshot ?? '').localeCompare(b.clientNameSnapshot ?? '');
        }
      }
      return bKey.localeCompare(aKey);
    });

  const billableJobs = jobs.filter((j) => ['accepted', 'en_route', 'arrived', 'working', 'on_break', 'completed'].includes(j.status));
  const jobClientName = (j: DriverJob) => j.clientNameSnapshot?.trim() || '—';
  const billJobClients = [...new Set(billableJobs.map(jobClientName))].sort((a, b) => a.localeCompare(b));
  // The selected job always stays in the list, even when a filter would hide it.
  const filteredBillJobs = billableJobs
    .filter((j) => j.id === billJobId || ((!billJobDate || j.serviceDate.slice(0, 10) === billJobDate) && (!billJobClient || jobClientName(j) === billJobClient)))
    .sort((a, b) => b.serviceDate.localeCompare(a.serviceDate) || b.jobNumber.localeCompare(a.jobNumber));
  /** Reference shown for a job: date – client – job number. */
  const jobRef = (j: DriverJob) => `${j.serviceDate.slice(0, 10)} – ${jobClientName(j)} – ${j.jobNumber}`;
  const jobsInScope = jobs.filter((j) => (jobScope === 'active' ? isActiveStatus(j.status) : jobScope === 'completed' ? isCompletedStatus(j.status) : true));
  const jobClientOptions = [...new Set(jobsInScope.map((j) => j.clientNameSnapshot?.trim() || '—'))].sort((a, b) => a.localeCompare(b));
  const jobStatusOptions: Array<[string, string, string]> = (
    jobScope === 'active'
      ? [['assigned', 'À accepter', 'To accept'], ['accepted', 'Accepté', 'Accepted'], ['en_route', 'En route', 'On the way'], ['working', 'En travail', 'Working']]
      : jobScope === 'completed'
        ? [['completed', 'Terminé', 'Completed'], ['approved', 'Approuvé', 'Approved'], ['closed', 'Fermé', 'Closed']]
        : [['assigned', 'À accepter', 'To accept'], ['accepted', 'Accepté', 'Accepted'], ['en_route', 'En route', 'On the way'], ['working', 'En travail', 'Working'], ['completed', 'Terminé', 'Completed'], ['approved', 'Approuvé', 'Approved'], ['closed', 'Fermé', 'Closed'], ['cancelled', 'Annulé', 'Cancelled']]
  ) as Array<[string, string, string]>;
  const jobFilterCount = (jobDateFilter.preset !== 'all' ? 1 : 0) + (jobClientFilter ? 1 : 0) + (jobStatusFilter ? 1 : 0);
  const clearJobFilters = () => { setJobDateFilter(NO_DATE_FILTER); setJobClientFilter(''); setJobStatusFilter(''); setJobSearch(''); };

  const filteredBills = bills
    .filter((b) => {
      if (billCategoryFilter && b.receiptCategory !== billCategoryFilter) return false;
      if (billStatusFilter && b.status !== billStatusFilter) return false;
      if (!inDateFilter(b.billDate, billDateFilter)) return false;
      const q = billSearch.trim().toLowerCase();
      if (!q) return true;
      return [b.job?.jobNumber, b.job?.title, b.billNumber, b.vendor, b.billType, b.amount].some((v) => (v ?? '').toLowerCase().includes(q));
    });
  const billStatusOptions = [...new Set(bills.map((b) => b.status))].sort();
  const billFilterCount = (billCategoryFilter ? 1 : 0) + (billStatusFilter ? 1 : 0) + (billDateFilter.preset !== 'all' ? 1 : 0) + (billSearch.trim() ? 1 : 0);
  const clearBillFilters = () => { setBillCategoryFilter(''); setBillStatusFilter(''); setBillDateFilter(NO_DATE_FILTER); setBillSearch(''); };

  const filteredSheets = sheets.filter((sh) =>
    (!sheetStatusFilter || (sh.status ?? 'draft').toLowerCase() === sheetStatusFilter) &&
    (!sheetMonthFilter || sh.weekStart.slice(0, 7) === sheetMonthFilter || sh.weekEnd.slice(0, 7) === sheetMonthFilter));
  const sheetStatusOptions = [...new Set(sheets.map((sh) => (sh.status ?? 'draft').toLowerCase()))].sort();
  const sheetMonthOptions = [...new Set(sheets.flatMap((sh) => [sh.weekStart.slice(0, 7), sh.weekEnd.slice(0, 7)]))].sort().reverse();
  const statusText = (st: string) => st.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

  const filterSelect = 'w-full text-xs font-semibold text-slate-900 bg-white border border-zinc-200 rounded-xl px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]';
  /** Period picker used by every list: presets plus a custom from → to range. */
  const renderDateFilter = (f: DateFilter, set: (next: DateFilter) => void, label: string) => (
    <div className="space-y-1.5">
      <select aria-label={label} value={f.preset} onChange={(e) => set({ ...f, preset: e.target.value as DatePreset })} className={filterSelect}>
        <option value="all">{isFr ? 'Toutes les dates' : 'All dates'}</option>
        <option value="today">{isFr ? 'Aujourd’hui' : 'Today'}</option>
        <option value="tomorrow">{isFr ? 'Demain' : 'Tomorrow'}</option>
        <option value="week">{isFr ? 'Cette semaine' : 'This week'}</option>
        <option value="month">{isFr ? 'Ce mois-ci' : 'This month'}</option>
        <option value="last30">{isFr ? '30 derniers jours' : 'Last 30 days'}</option>
        <option value="custom">{isFr ? 'Période…' : 'Date range…'}</option>
      </select>
      {f.preset === 'custom' && (
        <div className="grid grid-cols-2 gap-1.5">
          <input type="date" aria-label={isFr ? 'Du' : 'From'} value={f.from} onChange={(e) => set({ ...f, from: e.target.value })} className={filterSelect} />
          <input type="date" aria-label={isFr ? 'Au' : 'To'} value={f.to} onChange={(e) => set({ ...f, to: e.target.value })} className={filterSelect} />
        </div>
      )}
    </div>
  );
  const renderResultLine = (shown: number, total: number, active: number, clear: () => void) => (
    <div className="flex items-center justify-between px-1 text-[11px] text-slate-500">
      <span>{isFr ? `${shown} sur ${total}` : `Showing ${shown} of ${total}`}</span>
      {active > 0 && (
        <button type="button" onClick={clear} className="font-semibold text-[#2563EB] cursor-pointer">
          {isFr ? 'Effacer les filtres' : 'Clear filters'}
        </button>
      )}
    </div>
  );

  const activeCount = jobs.filter((j) => isActiveStatus(j.status)).length;
  const completedCount = jobs.filter((j) => isCompletedStatus(j.status)).length;
  const currentWeekHours = sheets[0] ? (sheets[0].totalNetWorkSec / 3600).toFixed(1) : '0.0';

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#E9ECEF] flex justify-center">
      {/* Native Mobile App Container (Top header locked, only middle content scrolls) */}
      <div className="w-full max-w-md h-full overflow-hidden bg-[#F8FAFC] text-[#0F172A] flex flex-col relative shadow-2xl">
        {/* Locked Mobile App Top Bar (Deep Royal Navy with iOS Safe-Area Top Inset) */}
        <header
          className="shrink-0 z-30 bg-[#0F172A] text-white px-4 pb-4 rounded-b-3xl shadow-md"
          style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 14px)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {!standalone && (
                <button type="button" onClick={() => navigate(-1)} className="p-2 rounded-xl bg-white/10 hover:bg-white/15 cursor-pointer">
                  <ArrowLeft className="h-4 w-4" />
                </button>
              )}
              <div className="h-10 w-10 rounded-2xl bg-white text-zinc-900 font-extrabold text-sm flex items-center justify-center shrink-0 overflow-hidden ring-1 ring-white/25">
                {avatarUrl ? (
                  <img src={avatarUrl} alt={user?.displayName ?? 'Driver'} className="h-full w-full object-cover" />
                ) : (
                  (user?.displayName ?? 'DR').slice(0, 2).toUpperCase()
                )}
              </div>
              <div className="min-w-0">
                <div className="font-bold text-sm truncate">{user?.displayName ?? 'Driver'}</div>
                <div className="text-[11px] text-zinc-300 flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span>{isFr ? 'Portail Chauffeur' : 'Driver Portal'}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                className="relative p-2 rounded-xl bg-white/10 hover:bg-white/15 cursor-pointer"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifs > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadNotifs}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/15 cursor-pointer"
                aria-label="Refresh"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setLocale(isFr ? 'en-CA' : 'fr-CA')}
                className="px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold cursor-pointer flex items-center gap-1"
              >
                <Globe className="h-3.5 w-3.5" /> {isFr ? 'EN' : 'FR'}
              </button>
            </div>
          </div>

          {/* Quick Cab Status Strip */}
          <div className="grid grid-cols-3 gap-2 mt-3.5">
            <div className="rounded-2xl bg-white/10 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-zinc-300">{isFr ? 'Actifs' : 'Active'}</div>
              <div className="text-base font-extrabold font-mono">{activeCount}</div>
            </div>
            <div className="rounded-2xl bg-white/10 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-zinc-300">{isFr ? 'Semaine' : 'Week Hrs'}</div>
              <div className="text-base font-extrabold font-mono">{currentWeekHours}h</div>
            </div>
            <div className="rounded-2xl bg-white/10 px-3 py-2">
              <div className="text-[10px] uppercase tracking-wider text-zinc-300">{isFr ? 'Factures' : 'Bills'}</div>
              <div className="text-base font-extrabold font-mono">{bills.length}</div>
            </div>
          </div>
        </header>

        {/* Floating Toast / Error Banner (always visible below locked header regardless of scroll) */}
        <AnimatePresence>
          {(toast || error) && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="px-4 pt-2.5 shrink-0 z-20"
            >
              {toast && (
                <div className="rounded-2xl bg-emerald-600 text-white px-4 py-3 text-xs font-bold shadow-md flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{toast}</span>
                </div>
              )}
              {error && (
                <div className="rounded-2xl bg-red-50 border border-red-200 text-red-700 px-4 py-3 text-xs font-semibold">
                  {error}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Scrollable Middle Content */}
        {/* Vertical scrolling only: overflow-y alone makes the browser allow sideways scrolling too, so a
            wide native field (long job name in a select, iOS date picker) let the page slide left/right.
            touch-pan-y also stops sideways swipes; fields and grid cells may shrink to the screen.
            Phone / tablet widths only (max-lg:) — the desktop view is unchanged. */}
        <main className="flex-1 min-h-0 px-4 pt-4 pb-36 space-y-4 overflow-y-auto overscroll-y-contain no-scrollbar max-lg:min-w-0 max-lg:overflow-x-hidden max-lg:overscroll-contain max-lg:touch-pan-y max-lg:[&_input]:min-w-0 max-lg:[&_input]:max-w-full max-lg:[&_select]:min-w-0 max-lg:[&_select]:max-w-full max-lg:[&_textarea]:max-w-full max-lg:[&_.grid>*]:min-w-0">
          {/* TAB 1: JOBS */}
          {tab === 'jobs' && (
            <div className="space-y-3.5">
              {/* Filter Pills: Active / Completed / All */}
              <div className="flex items-center gap-1.5 bg-white p-1 rounded-2xl border border-zinc-200">
                {(
                  [
                    { id: 'active', label: isFr ? 'Actifs' : 'Active', count: activeCount },
                    { id: 'completed', label: isFr ? 'Terminés' : 'Completed', count: completedCount },
                    { id: 'all', label: isFr ? 'Tous' : 'All', count: jobs.length },
                  ] as const
                ).map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => { setJobScope(sc.id); setJobStatusFilter(''); setJobClientFilter(''); }}
                    className={`flex-1 py-2 px-1.5 rounded-xl text-xs font-semibold cursor-pointer transition inline-flex items-center justify-center gap-1.5 ${
                      jobScope === sc.id ? 'bg-[#0F172A] text-white shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    <span>{sc.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${
                        jobScope === sc.id ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {sc.count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="space-y-2">
                <div className="relative">
                  <Search className="h-4 w-4 text-zinc-400 absolute left-3.5 top-3.5" />
                  <input
                    value={jobSearch}
                    onChange={(e) => setJobSearch(e.target.value)}
                    placeholder={isFr ? 'Rechercher travail, client, lieu, camion…' : 'Search job, client, site, truck…'}
                    className={`${mobileInput} pl-10 pr-24 bg-white`}
                  />
                  <button
                    type="button"
                    onClick={() => setJobFiltersOpen((v) => !v)}
                    aria-expanded={jobFiltersOpen}
                    className={`absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${jobFilterCount ? 'bg-[#2563EB] text-white' : 'bg-slate-100 text-slate-700'}`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    {isFr ? 'Filtres' : 'Filters'}{jobFilterCount ? ` · ${jobFilterCount}` : ''}
                  </button>
                </div>

                {jobFiltersOpen && (
                  <div className="grid grid-cols-2 gap-2 bg-white rounded-2xl border border-zinc-200 p-2.5">
                    <div className="col-span-2">{renderDateFilter(jobDateFilter, setJobDateFilter, isFr ? 'Filtrer par date' : 'Filter by date')}</div>
                    <select aria-label={isFr ? 'Filtrer par client' : 'Filter by client'} value={jobClientFilter} onChange={(e) => setJobClientFilter(e.target.value)} className={filterSelect}>
                      <option value="">{isFr ? 'Tous les clients' : 'All clients'}</option>
                      {jobClientOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                    <select aria-label={isFr ? 'Filtrer par statut' : 'Filter by status'} value={jobStatusFilter} onChange={(e) => setJobStatusFilter(e.target.value)} className={filterSelect}>
                      <option value="">{isFr ? 'Tous les statuts' : 'All statuses'}</option>
                      {jobStatusOptions.map(([v, fr, en]) => <option key={v} value={v}>{isFr ? fr : en}</option>)}
                    </select>
                  </div>
                )}

                {(jobFilterCount > 0 || jobSearch.trim()) && renderResultLine(filteredJobs.length, jobsInScope.length, jobFilterCount + (jobSearch.trim() ? 1 : 0), clearJobFilters)}

                {(
                  <div className="flex items-center justify-between gap-2 bg-white rounded-2xl border border-zinc-200 px-3 py-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 shrink-0">
                      <ArrowUpDown className="h-3.5 w-3.5 text-[#2563EB]" />
                      <span>{isFr ? 'Trier par' : 'Sort by'}</span>
                    </div>
                    <select
                      aria-label={isFr ? 'Trier les travaux' : 'Sort jobs'}
                      value={activeSort}
                      onChange={(e) => setActiveSort(e.target.value as 'soonest' | 'latest' | 'status' | 'client')}
                      className="text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
                    >
                      <option value="soonest">{isFr ? 'Plus proche (Date/Heure)' : 'Soonest (Date & Time)'}</option>
                      <option value="latest">{isFr ? 'Plus récent d’abord' : 'Latest First'}</option>
                      <option value="status">{isFr ? 'En cours d’abord' : 'In Progress First'}</option>
                      <option value="client">{isFr ? 'Client (A → Z)' : 'Client (A → Z)'}</option>
                    </select>
                  </div>
                )}
              </div>

              {filteredJobs.map((job) => {
                const stepIdx = simpleStepIndex(job.status);
                const canBill = ['accepted', 'en_route', 'arrived', 'working', 'on_break', 'completed'].includes(job.status);
                const mapsAppUrl = buildGoogleMapsDirectionsUrl(job.location, job.googleMapsUrl, job.navigationUrl);
                const mapsLocked = !['en_route', 'arrived', 'working', 'on_break', 'completed', 'approved', 'closed'].includes(job.status);
                return (
                  <div
                    key={job.id}
                    className="rounded-3xl border border-zinc-200 bg-white p-4 space-y-3.5 shadow-sm hover:shadow-md transition-shadow"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-[11px] font-semibold text-zinc-500">
                          {job.jobNumber} · {job.serviceDate.slice(0, 10)} {job.startTime ?? ''}
                        </div>
                        <h3 className="font-extrabold text-base text-zinc-900 mt-0.5 leading-snug">{job.title}</h3>
                        <div className="text-xs text-zinc-500 font-medium">{job.clientNameSnapshot}</div>
                      </div>
                      <StatusBadge status={(job.status ?? 'assigned').toUpperCase()} locale={locale} />
                    </div>

                    {/* Simple 3-Step Mobile Progress Bar */}
                    <div className="grid grid-cols-3 gap-2 pt-0.5">
                      {SIMPLE_DRIVER_STEPS.map((st, idx) => {
                        const done = stepIdx >= idx;
                        return (
                          <div key={st.key} className="space-y-1">
                            <div className={`h-1.5 rounded-full transition-colors ${done ? (idx === 2 ? 'bg-emerald-600' : idx === 1 ? 'bg-amber-500' : 'bg-[#2563EB]') : 'bg-slate-200'}`} />
                            <div className={`text-[10px] text-center truncate font-semibold ${done ? 'text-zinc-900' : 'text-zinc-400'}`}>
                              {idx + 1}. {isFr ? st.fr : st.en}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Info Chips */}
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {job.materialText?.trim() && (
                        <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 font-semibold">
                          <Package className="h-3 w-3 inline mr-1" /> {isFr ? 'Produit' : 'Product'}: {job.materialText}
                        </span>
                      )}
                      {job.assignedVehicle && (
                        <span className="px-2.5 py-1 rounded-full bg-zinc-100 text-zinc-800 font-semibold">
                          <Truck className="h-3 w-3 inline mr-1" /> {job.assignedVehicle.unitNumber} ({job.assignedVehicle.plate})
                        </span>
                      )}
                      <span className="px-2.5 py-1 rounded-full bg-zinc-100 text-zinc-700 font-mono">
                        {isFr ? 'Dépl' : 'Travel'}: {job.travelHours ?? '0'}h
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-zinc-100 text-zinc-700 font-mono">
                        {isFr ? 'Travail' : 'Work'}: {job.workHours ?? '0'}h
                      </span>
                    </div>

                    {/* Location Map Preview & Open Google Maps App / Bill Row */}
                    {(job.location || job.googleMapsUrl || job.navigationUrl) && (
                      <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-3 space-y-2.5">
                        <JobMapPreview
                          location={job.location}
                          googleMapsUrl={job.googleMapsUrl}
                          navigationUrl={job.navigationUrl}
                          isFr={isFr}
                          locked={mapsLocked}
                          onLockedClick={() => void promptStartDriveForMaps(job)}
                        />
                        {job.location && (
                          <div className="flex items-start gap-2 text-xs text-zinc-700">
                            <MapPin className="h-4 w-4 text-[#2563EB] shrink-0 mt-0.5" />
                            <span className="leading-snug font-medium">{job.location}</span>
                          </div>
                        )}
                        <div className={`grid gap-2 ${mapsAppUrl && canBill ? 'grid-cols-2' : 'grid-cols-1'}`}>
                          {mapsAppUrl && mapsLocked && (
                            <button
                              type="button"
                              onClick={() => void promptStartDriveForMaps(job)}
                              className="py-2.5 px-3 rounded-xl bg-zinc-200 text-zinc-600 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
                            >
                              <Lock className="h-3.5 w-3.5" />
                              <span>{isFr ? 'Google Maps' : 'Open Google Maps'}</span>
                            </button>
                          )}
                          {mapsAppUrl && !mapsLocked && (
                            <a
                              href={mapsAppUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="py-2.5 px-3 rounded-xl bg-[#0F172A] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs active:scale-[0.98]"
                            >
                              <Navigation className="h-3.5 w-3.5 text-[#F59E0B]" />
                              <span>{isFr ? 'Google Maps' : 'Open Google Maps'}</span>
                            </a>
                          )}
                          {canBill && (
                            <button
                              type="button"
                              onClick={() => {
                                setBillJobId(job.id);
                                setBillFormOpen(true);
                                setTab('bills');
                              }}
                              className="py-2.5 px-3 rounded-xl bg-white border border-zinc-200 text-zinc-900 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Receipt className="h-3.5 w-3.5" /> {isFr ? 'Facturer' : 'Add Bill'}
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Instructions copied from the client's message are shown once, inside the Client message box. */}
                    {job.instructions?.trim() && !repeatsClientMessage(job.instructions, job.originalSms, job.sourceMessageTranslated) && (
                      <p className="text-xs text-zinc-600 bg-amber-50/70 border border-amber-200 rounded-xl px-3 py-2">{job.instructions}</p>
                    )}

                    {job.originalSms?.trim() && (
                      <details open className="group rounded-xl border border-blue-200 bg-blue-50/60 text-xs">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 font-bold text-blue-900">
                          <span className="inline-flex items-center gap-1.5"><MessageSquare className="h-3.5 w-3.5" />{isFr ? 'Message du client' : 'Client message'}</span>
                          <span className="text-[10px] font-semibold text-blue-700 group-open:hidden">{isFr ? 'Afficher' : 'Show'}</span>
                        </summary>
                        <div className="space-y-2 px-3 pb-3">
                          <pre className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-blue-100 bg-white p-2.5 font-sans text-[12px] leading-relaxed text-zinc-800">{job.originalSms}</pre>
                        </div>
                      </details>
                    )}

                    {/* Oversized 56px Outdoor Touch Button + Undo / Step Back */}
                    {(job.nextDriverStatus || job.prevDriverStatus) && (
                      <div className="space-y-2 pt-1">
                        {job.nextDriverStatus && job.status !== 'on_break' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setNoteOpenId(noteOpenId === job.id ? null : job.id)}
                              className="text-[11px] font-semibold text-zinc-500 flex items-center gap-1 cursor-pointer"
                            >
                              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${noteOpenId === job.id ? 'rotate-180' : ''}`} />
                              {isFr ? 'Ajouter une note (optionnel)' : 'Add step note (optional)'}
                            </button>
                            {noteOpenId === job.id && (
                              <input
                                value={stepNote[job.id] ?? ''}
                                onChange={(e) => setStepNote((prev) => ({ ...prev, [job.id]: e.target.value }))}
                                placeholder={isFr ? 'Ex: Arrivé porte nord…' : 'e.g. Arrived at north gate…'}
                                className={mobileInput}
                              />
                            )}
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.97 }}
                              onClick={() => void advanceJob(job)}
                              className={`w-full h-14 rounded-2xl ${nextButtonTone(job.nextDriverStatus)} hover:-translate-y-0.5 hover:shadow-lg text-white text-base font-bold flex items-center justify-center gap-2 cursor-pointer shadow-md transition-colors`}
                            >
                              <CheckCircle2 className="h-5 w-5" />
                              {nextLabel(job.nextDriverStatus)}
                            </motion.button>
                          </>
                        )}
                        {['working', 'on_break'].includes(job.status) && (
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.97 }}
                            onClick={() => void toggleBreak(job)}
                            className={`w-full h-12 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-sm ${job.status === 'on_break' ? 'bg-emerald-600 text-white' : 'bg-amber-100 border border-amber-300 text-amber-900'}`}
                          >
                            {job.status === 'on_break' ? <PlayCircle className="h-5 w-5" /> : <PauseCircle className="h-5 w-5" />}
                            {job.status === 'on_break' ? (isFr ? 'Reprendre le travail' : 'Resume Work') : (isFr ? 'Commencer une pause' : 'Start Break')}
                          </motion.button>
                        )}
                        {job.prevDriverStatus && (
                          <button
                            type="button"
                            onClick={() => void revertJob(job)}
                            className="w-full py-2.5 px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
                          >
                            <Undo2 className="h-3.5 w-3.5" />
                            <span>
                              {isFr ? `Annuler · Revenir à « ${prevLabel(job.prevDriverStatus)} »` : `Undo · Go Back to ${prevLabel(job.prevDriverStatus)}`}
                              {job.status === 'completed' && job.driverUndoMinutesLeft
                                ? (isFr ? ` (encore ${job.driverUndoMinutesLeft} min)` : ` (${job.driverUndoMinutesLeft} min left)`)
                                : ''}
                            </span>
                          </button>
                        )}
                        {job.status === 'completed' && job.driverUndoExpired && (
                          <p className="w-full rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800 text-center">
                            {isFr
                              ? 'Annulation possible pendant 30 minutes seulement. Contactez le bureau pour revenir en arrière.'
                              : 'Undo is only possible for 30 minutes. Contact the office to go back.'}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {filteredJobs.length === 0 && (
                <div className="rounded-3xl border border-zinc-200 bg-white p-10 text-center space-y-2">
                  <Truck className="h-8 w-8 mx-auto text-zinc-300" />
                  <div className="font-bold text-sm text-zinc-700">{isFr ? 'Aucun travail trouvé' : 'No jobs in this view'}</div>
                  {jobFilterCount > 0 || jobSearch.trim() ? (
                    <button type="button" onClick={clearJobFilters} className="text-xs font-semibold text-[#2563EB] cursor-pointer">
                      {isFr ? 'Aucun résultat pour ces filtres — effacer les filtres' : 'Nothing matches these filters — clear filters'}
                    </button>
                  ) : (
                    <p className="text-xs text-zinc-500">{isFr ? 'Les travaux assignés par votre répartiteur apparaîtront ici.' : 'Jobs assigned by your dispatcher will appear here.'}</p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: ON-SITE BILLS */}
          {tab === 'bills' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setBillFormOpen((v) => !v)}
                className="w-full h-13 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-sm"
              >
                <FilePlus2 className="h-4 w-4" />
                <span>{billFormOpen ? (isFr ? 'Fermer le formulaire' : 'Hide Bill Form') : isFr ? 'Nouvelle facture sur place' : 'New On-Site Bill'}</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${billFormOpen ? 'rotate-180' : ''}`} />
              </button>

              <AnimatePresence initial={false}>
                {billFormOpen && (
                  <motion.form
                    id="driver-bill-form"
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    onSubmit={submitBill}
                    className="rounded-3xl border border-zinc-200 bg-white p-4 space-y-3.5 shadow-sm"
                  >
                    <div className="grid grid-cols-3 gap-1.5 bg-zinc-100 p-1 rounded-2xl">
                      {(['job', 'gas', 'other'] as const).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => {
                            setBillCategory(cat);
                            setBillType(cat === 'job' ? 'by_hour' : cat === 'gas' ? 'gas' : 'toll');
                          }}
                          className={`py-2.5 rounded-xl text-xs font-bold cursor-pointer transition ${
                            billCategory === cat ? 'bg-[#0F172A] text-white shadow-xs' : 'text-slate-600'
                          }`}
                        >
                          {cat === 'job' ? (isFr ? 'Travail' : 'Job') : cat === 'gas' ? (isFr ? 'Carburant' : 'Gas') : isFr ? 'Autre' : 'Other'}
                        </button>
                      ))}
                    </div>

                    <div>
                      <label className="block mb-1 text-xs font-semibold text-zinc-600">{isFr ? 'Travail assigné *' : 'Assigned Job *'}</label>
                      <div className="grid grid-cols-2 gap-2.5 mb-2">
                        <input type="date" value={billJobDate} onChange={(e) => setBillJobDate(e.target.value)} aria-label={isFr ? 'Filtrer par date' : 'Filter by date'} className={mobileInput} />
                        <select value={billJobClient} onChange={(e) => setBillJobClient(e.target.value)} aria-label={isFr ? 'Filtrer par client' : 'Filter by client'} className={mobileSelect}>
                          <option value="">{isFr ? 'Tous les clients' : 'All clients'}</option>
                          {billJobClients.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </div>
                      <select required value={billJobId} onChange={(e) => setBillJobId(e.target.value)} className={mobileSelect}>
                        <option value="">{filteredBillJobs.length ? (isFr ? '— Choisir un travail —' : '— Select Job —') : (isFr ? 'Aucun travail pour ce filtre' : 'No job matches the filter')}</option>
                        {filteredBillJobs.map((j) => <option key={j.id} value={j.id}>{jobRef(j)}</option>)}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block mb-1 text-xs font-semibold text-zinc-600">{isFr ? 'Date *' : 'Date *'}</label>
                        <input type="date" required value={billDate} onChange={(e) => setBillDate(e.target.value)} className={mobileInput} />
                      </div>
                      <div>
                        <label className="block mb-1 text-xs font-semibold text-zinc-600">{isFr ? '# Billet' : 'Bill #'}</label>
                        <input value={billNumber} onChange={(e) => setBillNumber(e.target.value)} placeholder="1042" className={mobileInput} />
                      </div>
                    </div>

                    {billCategory === 'job' && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block mb-1 text-xs font-semibold text-zinc-600">{isFr ? 'Début' : 'Start'}</label>
                          <input type="time" value={billJob?.startTime ?? ''} disabled className={`${mobileInput} opacity-60`} />
                        </div>
                        <div>
                          <label className="block mb-1 text-xs font-semibold text-zinc-600">{isFr ? 'Heure de fin *' : 'End time *'}</label>
                          <input type="time" required value={billEndTime} onChange={(e) => setBillEndTime(e.target.value)} className={mobileInput} />
                        </div>
                      </div>
                    )}

                    {billCategory === 'job' && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block mb-1 text-xs font-semibold text-zinc-600">Mode</label>
                          <select value={billType} onChange={(e) => setBillType(e.target.value)} className={mobileSelect}>
                            <option value="by_hour">By Hour</option>
                            <option value="by_ton">By Ton</option>
                            <option value="voyage">A Voyage</option>
                          </select>
                        </div>
                        <div>
                          <label className="block mb-1 text-xs font-semibold text-zinc-600">{isFr ? 'Quantité' : 'Quantity'}</label>
                          <input value={quantityValue} onChange={(e) => setQuantityValue(e.target.value)} placeholder="8.5" className={mobileInput} />
                        </div>
                      </div>
                    )}

                    {billCategory === 'gas' && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block mb-1 text-xs font-semibold text-zinc-600">{isFr ? 'Carte' : 'Card'}</label>
                          <select value={cardType} onChange={(e) => setCardType(e.target.value)} className={mobileSelect}>
                            {GAS_CARDS.map((c) => <option key={c} value={c}>{c}</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block mb-1 text-xs font-semibold text-zinc-600">{isFr ? '# Carte' : 'Card #'}</label>
                          <input value={cardNumber} onChange={(e) => setCardNumber(e.target.value)} className={mobileInput} />
                        </div>
                        <div>
                          <label className="block mb-1 text-xs font-semibold text-zinc-600">Litres</label>
                          <input value={litres} onChange={(e) => setLitres(e.target.value)} placeholder="145.5" className={mobileInput} />
                        </div>
                        <div>
                          <label className="block mb-1 text-xs font-semibold text-zinc-600">{isFr ? 'Montant ($)' : 'Amount ($)'}</label>
                          <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="250.00" className={mobileInput} />
                        </div>
                      </div>
                    )}

                    {billCategory === 'other' && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block mb-1 text-xs font-semibold text-zinc-600">Type</label>
                          <select value={billType} onChange={(e) => setBillType(e.target.value)} className={mobileSelect}>
                            <option value="toll">Pont / Péage</option>
                            <option value="parking">Parking</option>
                            <option value="repair">Repair</option>
                            <option value="material">Material</option>
                            <option value="other">Other</option>
                          </select>
                        </div>
                        <div>
                          <label className="block mb-1 text-xs font-semibold text-zinc-600">{isFr ? `Montant (${currency})` : `Amount (${currencySymbol(currency).trim()})`}</label>
                          <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="35.00" className={mobileInput} />
                        </div>
                        <label className="col-span-2 flex items-center gap-2 text-xs font-medium text-zinc-700 py-1">
                          <input type="checkbox" checked={paidBridge} onChange={(e) => setPaidBridge(e.target.checked)} className="h-4 w-4 accent-zinc-800" />
                          <span>Pont / Péage (Paid Bridge)</span>
                        </label>
                      </div>
                    )}

                    <div>
                      <label className="block mb-1 text-xs font-semibold text-zinc-600">{isFr ? 'Fournisseur / Client' : 'Vendor / Client'}</label>
                      <input value={vendor} onChange={(e) => setVendor(e.target.value)} className={mobileInput} />
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-zinc-600">
                        {isFr ? 'Reçus (jusqu’à 20 images / PDF)' : 'Receipts (up to 20 images / PDFs)'}
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-zinc-300 bg-zinc-50 hover:bg-zinc-100 py-3 px-3 text-xs font-semibold text-zinc-800 cursor-pointer">
                          <Camera className="h-4 w-4 text-[#2563EB] shrink-0" />
                          <span>{isFr ? 'Caméra' : 'Take Photo'}</span>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            onChange={(e) => { addBillFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }}
                          />
                        </label>
                        <label className="flex items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-zinc-300 bg-zinc-50 hover:bg-zinc-100 py-3 px-3 text-xs font-semibold text-zinc-800 cursor-pointer">
                          <ImageIcon className="h-4 w-4 text-[#2563EB] shrink-0" />
                          <span>{isFr ? 'Galerie / PDF' : 'Gallery / PDF'}</span>
                          <input
                            type="file"
                            accept="image/*,application/pdf"
                            multiple
                            className="hidden"
                            onChange={(e) => { addBillFiles(Array.from(e.target.files ?? [])); e.target.value = ''; }}
                          />
                        </label>
                      </div>
                      {billFiles.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-[10px] font-bold text-emerald-700">
                            <span>{isFr ? `${billFiles.length} fichier(s) sélectionné(s)` : `${billFiles.length} file(s) selected`}</span>
                            <span>{billFiles.length}/20</span>
                          </div>
                          {billFiles.map((file, index) => (
                            <div key={`${file.name}-${file.lastModified}-${index}`} className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                              <span className="truncate font-medium">{index + 1}. {file.name}</span>
                              <button
                                type="button"
                                onClick={() => setBillFiles((current) => current.filter((_, i) => i !== index))}
                                aria-label={isFr ? 'Retirer le fichier' : 'Remove file'}
                                className="p-1 rounded-lg hover:bg-emerald-100 text-emerald-700 cursor-pointer shrink-0"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <button type="submit" className="w-full h-13 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold cursor-pointer shadow">
                      {editBillId ? (isFr ? 'Enregistrer la correction' : 'Save Bill Correction') : (isFr ? 'Envoyer la facture' : 'Submit Bill')}
                    </button>
                  </motion.form>
                )}
              </AnimatePresence>

              {bills.length > 0 && (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="h-4 w-4 text-zinc-400 absolute left-3.5 top-3.5" />
                    <input
                      value={billSearch}
                      onChange={(e) => setBillSearch(e.target.value)}
                      placeholder={isFr ? 'Rechercher travail, # billet, fournisseur…' : 'Search job, bill #, vendor…'}
                      className={`${mobileInput} pl-10 bg-white`}
                    />
                  </div>
                  <div className="flex items-center gap-1.5 bg-white p-1 rounded-2xl border border-zinc-200">
                    {([['', isFr ? 'Toutes' : 'All'], ['job', isFr ? 'Travail' : 'Job'], ['gas', isFr ? 'Carburant' : 'Gas'], ['other', isFr ? 'Autres' : 'Other']] as const).map(([v, label]) => (
                      <button
                        key={v || 'all'}
                        type="button"
                        onClick={() => setBillCategoryFilter(v)}
                        className={`flex-1 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition inline-flex items-center justify-center gap-1 ${billCategoryFilter === v ? 'bg-[#0F172A] text-white' : 'text-slate-600'}`}
                      >
                        {label}
                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none ${billCategoryFilter === v ? 'bg-white/20' : 'bg-slate-100'}`}>
                          {v ? bills.filter((b) => b.receiptCategory === v).length : bills.length}
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {renderDateFilter(billDateFilter, setBillDateFilter, isFr ? 'Filtrer par date' : 'Filter by date')}
                    <select aria-label={isFr ? 'Filtrer par statut' : 'Filter by status'} value={billStatusFilter} onChange={(e) => setBillStatusFilter(e.target.value)} className={`${filterSelect} self-start`}>
                      <option value="">{isFr ? 'Tous les statuts' : 'All statuses'}</option>
                      {billStatusOptions.map((st) => <option key={st} value={st}>{statusText(st)}</option>)}
                    </select>
                  </div>
                  {billFilterCount > 0 && renderResultLine(filteredBills.length, bills.length, billFilterCount, clearBillFilters)}
                </div>
              )}

              <div className="space-y-2.5">
                {filteredBills.map((b) => (
                  <div key={b.id} className="rounded-2xl border border-zinc-200 bg-white p-3.5 text-xs space-y-2.5 shadow-2xs">
                    <div className="flex justify-between items-center gap-2">
                      <div className="min-w-0">
                        <div className="font-bold uppercase text-zinc-900 truncate">{b.job?.jobNumber ? `${b.job.jobNumber} · ` : ''}{b.receiptCategory} · {b.billType}</div>
                        <div className="text-zinc-500 mt-0.5 truncate">{b.billDate.slice(0, 10)} · {b.vendor ?? '—'} {b.amount ? `· ${formatMoney(b.amount, currency)}` : b.litres ? `· ${b.litres} L` : ''}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                          <CheckCircle2 className="h-3 w-3" />
                          <span>{b.status}{b.wasEdited ? (isFr ? ' · modifiée' : ' · edited') : ''}</span>
                        </span>
                        {['submitted', 'rejected'].includes(b.status) && (
                          <button type="button" onClick={() => editBill(b)} aria-label={isFr ? 'Modifier la facture' : 'Edit bill'} className="p-1.5 rounded-xl border border-blue-200 text-blue-600 hover:bg-blue-50 cursor-pointer">
                            <FilePlus2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteBillId(confirmDeleteBillId === b.id ? null : b.id)}
                          aria-label={isFr ? 'Supprimer la facture' : 'Delete bill'}
                          className="p-1.5 rounded-xl border border-zinc-200 text-zinc-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50 transition cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    {b.createdAt && <div className="text-[10px] text-zinc-500">{isFr ? 'Soumise' : 'Submitted'}: {new Date(b.createdAt).toLocaleString(locale)}{b.wasEdited && b.updatedAt ? ` · ${isFr ? 'Dernière modification' : 'Last edited'}: ${new Date(b.updatedAt).toLocaleString(locale)}` : ''}</div>}
                    {confirmDeleteBillId === b.id && (
                      <div className="pt-2 border-t border-zinc-100 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-red-700">
                          {isFr ? 'Supprimer cette facture ?' : 'Delete this bill?'}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteBillId(null)}
                            className="px-2.5 py-1 rounded-lg border border-zinc-200 text-zinc-700 font-semibold text-[11px] cursor-pointer"
                          >
                            {isFr ? 'Annuler' : 'Cancel'}
                          </button>
                          <button
                            type="button"
                            disabled={deletingBillId === b.id}
                            onClick={() => void deleteBill(b.id)}
                            className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] cursor-pointer disabled:opacity-50"
                          >
                            {deletingBillId === b.id ? '…' : isFr ? 'Supprimer' : 'Delete'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                {bills.length === 0 && (
                  <div className="rounded-3xl border border-zinc-200 bg-white p-8 text-center text-xs text-zinc-500">
                    {isFr ? 'Aucune facture soumise.' : 'No bills submitted yet.'}
                  </div>
                )}
                {bills.length > 0 && filteredBills.length === 0 && (
                  <button type="button" onClick={clearBillFilters} className="w-full rounded-3xl border border-zinc-200 bg-white p-8 text-center text-xs font-semibold text-[#2563EB] cursor-pointer">
                    {isFr ? 'Aucune facture pour ces filtres — effacer les filtres' : 'No bills match these filters — clear filters'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: WEEKLY TIMESHEET */}
          {tab === 'timesheet' && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                  <Calendar className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span>{isFr ? 'Feuilles de temps hebdomadaires' : 'Weekly Timesheets'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void buildCurrentWeek(false)}
                  title={isFr ? 'Synchroniser les heures des tâches' : 'Sync hours from completed jobs'}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-600 cursor-pointer transition"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{isFr ? 'Sync tâches' : 'Sync jobs'}</span>
                </button>
              </div>

              <p className="px-1 text-[11px] text-slate-500">
                {isFr
                  ? 'Les heures viennent de vos travaux terminés. Modifiez une journée si besoin, puis soumettez la semaine vous-même.'
                  : 'Hours come from your completed jobs. Edit any day if needed, then submit the week yourself.'}
              </p>

              {sheets.length > 1 && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <select aria-label={isFr ? 'Filtrer par mois' : 'Filter by month'} value={sheetMonthFilter} onChange={(e) => setSheetMonthFilter(e.target.value)} className={filterSelect}>
                      <option value="">{isFr ? 'Tous les mois' : 'All months'}</option>
                      {sheetMonthOptions.map((m) => (
                        <option key={m} value={m}>{new Date(`${m}-01T12:00:00`).toLocaleDateString(locale, { month: 'long', year: 'numeric' })}</option>
                      ))}
                    </select>
                    <select aria-label={isFr ? 'Filtrer par statut' : 'Filter by status'} value={sheetStatusFilter} onChange={(e) => setSheetStatusFilter(e.target.value)} className={filterSelect}>
                      <option value="">{isFr ? 'Tous les statuts' : 'All statuses'}</option>
                      {sheetStatusOptions.map((st) => <option key={st} value={st}>{statusText(st)}</option>)}
                    </select>
                  </div>
                  {(sheetMonthFilter || sheetStatusFilter) && renderResultLine(filteredSheets.length, sheets.length, (sheetMonthFilter ? 1 : 0) + (sheetStatusFilter ? 1 : 0), () => { setSheetMonthFilter(''); setSheetStatusFilter(''); })}
                </div>
              )}

              {filteredSheets.map((s) => (
                <div key={s.id} className="rounded-3xl border border-zinc-200 bg-white p-4 space-y-3.5 shadow-sm text-xs">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-extrabold text-sm text-zinc-900">{s.weekStart.slice(0, 10)} → {s.weekEnd.slice(0, 10)}</div>
                      <div className="font-mono text-zinc-500 mt-0.5">
                        Work: {(s.totalNetWorkSec / 3600).toFixed(2)}h · Travel: {(s.totalTravelSec / 3600).toFixed(2)}h
                        {' · '}<strong className="text-zinc-900">Total: {((s.totalNetWorkSec + s.totalTravelSec) / 3600).toFixed(2)}h</strong>
                      </div>
                    </div>
                    <StatusBadge status={(s.status ?? 'draft').toUpperCase()} locale={locale} />
                  </div>

                  <div className="divide-y divide-zinc-100 rounded-2xl border border-zinc-200 bg-zinc-50/70 px-3">
                    {s.days.map((d) => {
                      const canEdit = ['draft', 'submitted', 'rejected'].includes((s.status ?? 'draft').toLowerCase());
                      return (
                        <div key={d.id} className="py-2.5 flex justify-between items-center gap-2">
                          <div>
                            <span className="font-semibold text-zinc-700">{d.dayName ?? d.date.slice(0, 10)}</span>
                            {d.manuallyEdited && (
                              <span className="ml-1.5 rounded bg-amber-100 px-1 py-px text-[9px] font-bold uppercase text-amber-800">{isFr ? 'modifié' : 'edited'}</span>
                            )}
                            {d.firstStart && d.lastFinish && (
                              <div className="text-[10px] font-mono text-zinc-400">{d.firstStart}–{d.lastFinish}</div>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-zinc-900">{(d.netWorkSec / 3600).toFixed(2)} h</span>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditLine({
                                    sheetId: s.id,
                                    lineId: d.id,
                                    label: d.dayName ?? d.date.slice(0, 10),
                                    startTime: d.firstStart ?? '07:00',
                                    endTime: d.lastFinish ?? '15:30',
                                    breakMinutes: String(Math.round((d.breakSec ?? 0) / 60)),
                                    travelHours: String(Number(((d.travelSec ?? 0) / 3600).toFixed(2))),
                                    observations: d.observations ?? '',
                                  })
                                }
                                className="px-2 py-1 rounded-lg bg-white border border-zinc-200 text-[10px] font-semibold text-[#2563EB] cursor-pointer"
                              >
                                {isFr ? 'Éditer' : 'Edit'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {editLine && editLine.sheetId === s.id && (
                    <form ref={editLineFormRef} onSubmit={saveDayLine} className="scroll-mt-24 scroll-mb-28 rounded-2xl border border-[#2563EB]/30 bg-slate-50/90 p-4 space-y-3 overflow-hidden">
                      <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                        <div className="font-bold text-xs text-[#0F172A]">{isFr ? 'Modifier' : 'Edit'} · {editLine.label}</div>
                        <span className="text-[10px] font-medium text-slate-500">
                          {isFr ? '(Fin − Début) − Pause' : '(End − Start) − Break'}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <label className="block min-w-0 text-[11px] font-semibold text-slate-600">
                          <span className="block mb-1">{isFr ? 'Début' : 'Start'}</span>
                          <input type="time" required value={editLine.startTime} onChange={(e) => setEditLine({ ...editLine, startTime: e.target.value })} className={`${mobileInput} h-10`} />
                        </label>
                        <label className="block min-w-0 text-[11px] font-semibold text-slate-600">
                          <span className="block mb-1">{isFr ? 'Fin' : 'End'}</span>
                          <input type="time" required value={editLine.endTime} onChange={(e) => setEditLine({ ...editLine, endTime: e.target.value })} className={`${mobileInput} h-10`} />
                        </label>
                        <label className="block min-w-0 text-[11px] font-semibold text-slate-600">
                          <span className="block mb-1">{isFr ? 'Pause (min)' : 'Break (min)'}</span>
                          <input type="number" min={0} max={240} value={editLine.breakMinutes} onChange={(e) => setEditLine({ ...editLine, breakMinutes: e.target.value })} className={`${mobileInput} h-10`} />
                        </label>
                        <label className="block min-w-0 text-[11px] font-semibold text-slate-600">
                          <span className="block mb-1">{isFr ? 'Dépl. (h)' : 'Travel (h)'}</span>
                          <input type="number" step="0.25" min={0} max={24} value={editLine.travelHours} onChange={(e) => setEditLine({ ...editLine, travelHours: e.target.value })} className={`${mobileInput} h-10`} />
                        </label>
                      </div>
                      <div className="min-w-0">
                        <label className="block mb-1 text-[11px] font-semibold text-slate-600">
                          {isFr ? 'Observations' : 'Observations'}
                        </label>
                        <input
                          value={editLine.observations}
                          onChange={(e) => setEditLine({ ...editLine, observations: e.target.value })}
                          placeholder={isFr ? 'Notes sur la journée…' : 'Daily notes…'}
                          className={`${mobileInput} h-10`}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button type="button" onClick={() => void quickDayAction('dayOff')} className="h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer">
                          {isFr ? 'Journée sans travail' : 'Day off (0 h)'}
                        </button>
                        <button type="button" onClick={() => void quickDayAction('useJobHours')} className="h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer">
                          {isFr ? 'Heures des travaux' : 'Use job hours'}
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5 pt-1">
                        <button type="button" onClick={() => setEditLine(null)} className="h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
                          {isFr ? 'Annuler' : 'Cancel'}
                        </button>
                        <button type="submit" className="h-10 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer shadow-xs">
                          {isFr ? 'Enregistrer' : 'Save Day'}
                        </button>
                      </div>
                    </form>
                  )}

                  {(s.status ?? 'draft').toLowerCase() === 'submitted' && (
                    <div className="rounded-2xl bg-blue-50 border border-blue-100 px-3 py-2 text-[11px] text-blue-800">
                      {isFr ? 'Soumise. Vous pouvez encore modifier une journée jusqu’à ce que le bureau commence la vérification.' : 'Submitted. You can still edit a day until the office starts reviewing it.'}
                    </div>
                  )}

                  {['draft', 'rejected'].includes((s.status ?? 'draft').toLowerCase()) && (
                    <div className="space-y-2.5">
                      {(s.status ?? '').toLowerCase() === 'rejected' && (
                        <div className="rounded-2xl bg-red-50 border border-red-100 px-3 py-2 text-[11px] text-red-800">
                          {isFr ? 'Renvoyée par le bureau. Corrigez les journées puis soumettez de nouveau.' : 'Returned by the office. Correct the days, then submit again.'}
                        </div>
                      )}
                      <div className="text-[11px] font-semibold text-zinc-600">
                        {isFr ? 'Photo de la feuille papier (optionnel)' : 'Paper timesheet photo (optional)'}
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-zinc-300 bg-zinc-50 hover:bg-zinc-100 p-3 text-xs font-semibold text-zinc-700 cursor-pointer">
                          <Camera className="h-4 w-4 text-[#2563EB] shrink-0" />
                          <span>{isFr ? 'Caméra' : 'Take Photo'}</span>
                          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { setTimesheetProofs((current) => ({ ...current, [s.id]: e.target.files?.[0] ?? null })); e.target.value = ''; }} />
                        </label>
                        <label className="flex items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-zinc-300 bg-zinc-50 hover:bg-zinc-100 p-3 text-xs font-semibold text-zinc-700 cursor-pointer">
                          <ImageIcon className="h-4 w-4 text-[#2563EB] shrink-0" />
                          <span>{isFr ? 'Galerie / PDF' : 'Upload File'}</span>
                          <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { setTimesheetProofs((current) => ({ ...current, [s.id]: e.target.files?.[0] ?? null })); e.target.value = ''; }} />
                        </label>
                      </div>
                      {timesheetProofs[s.id] && (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                          <span className="truncate font-medium">{timesheetProofs[s.id]!.name}</span>
                          <button type="button" onClick={() => setTimesheetProofs((current) => ({ ...current, [s.id]: null }))} className="shrink-0 font-semibold text-emerald-900 cursor-pointer">
                            {isFr ? 'Retirer' : 'Remove'}
                          </button>
                        </div>
                      )}
                      {(s.proofDocuments?.length ?? 0) > 0 && <div className="text-[11px] text-emerald-700 font-semibold">{s.proofDocuments!.length} {isFr ? 'preuve(s) déjà jointe(s)' : 'proof file(s) already attached'}</div>}
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.98 }}
                        onClick={() => void submitWeek(s.id)}
                        className="w-full h-13 rounded-2xl bg-emerald-600 text-white text-sm font-bold cursor-pointer flex items-center justify-center gap-2 shadow"
                      >
                        <Send className="h-4 w-4" /> {(s.status ?? '').toLowerCase() === 'rejected' ? (isFr ? 'Soumettre de nouveau' : 'Resubmit Timesheet') : isFr ? 'Soumettre pour approbation' : 'Submit Weekly Timesheet'}
                      </motion.button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* TAB 4: PROFILE */}
          {tab === 'profile' && (
            <div className="space-y-3.5">
              <div className="rounded-3xl border border-zinc-200 bg-white p-5 space-y-4 shadow-sm">
                <div className="flex items-center gap-3.5">
                  <div className="h-16 w-16 rounded-2xl bg-[#0F172A] text-white font-extrabold text-lg flex items-center justify-center ring-2 ring-[#F59E0B]/40 overflow-hidden shrink-0">
                    {avatarUrl ? (
                      <img src={avatarUrl} alt={user?.displayName ?? 'Driver'} className="h-full w-full object-cover" />
                    ) : (
                      (user?.displayName ?? 'DR').slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-base text-zinc-900 truncate">{user?.displayName}</div>
                    <div className="text-xs text-zinc-500 font-mono truncate">{user?.email}</div>
                    <div className="text-[11px] text-zinc-500 mt-0.5 truncate">{user?.activeCompany?.tradingName || user?.activeCompany?.legalName}</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className={`flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 py-2.5 px-3 text-xs font-bold text-zinc-800 cursor-pointer ${avatarUploading ? 'opacity-60 pointer-events-none' : ''}`}>
                    <Camera className="h-3.5 w-3.5 text-[#2563EB]" />
                    <span>{avatarUploading ? (isFr ? 'Envoi…' : 'Uploading…') : isFr ? 'Caméra' : 'Take Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="user"
                      className="hidden"
                      onChange={(e) => {
                        void handleAvatarUpload(e.target.files?.[0] ?? null);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <label className={`flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 py-2.5 px-3 text-xs font-bold text-zinc-800 cursor-pointer ${avatarUploading ? 'opacity-60 pointer-events-none' : ''}`}>
                    <ImageIcon className="h-3.5 w-3.5 text-[#2563EB]" />
                    <span>{isFr ? 'Galerie' : 'Choose Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleAvatarUpload(e.target.files?.[0] ?? null);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                <div className="pt-3 border-t border-zinc-100 space-y-2">
                  <button
                    type="button"
                    onClick={() => setLocale(isFr ? 'en-CA' : 'fr-CA')}
                    className="w-full py-3 px-4 rounded-2xl border border-zinc-200 bg-zinc-50 text-xs font-bold text-zinc-800 flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2"><Globe className="h-4 w-4" /> {isFr ? 'Langue d’affichage' : 'Display Language'}</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-white border border-zinc-200">{isFr ? 'Français (CA)' : 'English (CA)'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={sosBusy}
                    onClick={() => void triggerSos()}
                    className="w-full py-3 px-4 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer shadow-sm disabled:opacity-60"
                  >
                    <AlertTriangle className="h-4 w-4" />
                    <span>{sosBusy ? '…' : isFr ? 'Alerte SOS Urgence (avec GPS)' : 'Trigger Emergency SOS (with GPS)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void signOut(accessToken)}
                    className="w-full py-3 px-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" /> {isFr ? 'Déconnexion' : 'Sign Out'}
                  </button>
                </div>
              </div>

              <GpsSharingCard
                isFr={isFr}
                state={gpsShareState}
                lastSentAt={gpsSentAtRef.current}
                accuracyM={lastCoordsRef.current?.accuracy ?? null}
                jobNumber={
                  jobs.find((j) => ['working', 'on_break', 'en_route', 'arrived', 'accepted', 'assigned'].includes(j.status))?.jobNumber ?? null
                }
                now={gpsNow}
                onTurnOn={() => {
                  if (gpsShareState === 'blocked') setPermSheetManual(true);
                  else void enableDevicePermissions();
                }}
              />

              <ChangePasswordCard isFr={isFr} open={passwordCardOpen} onOpenChange={setPasswordCardOpen} />

              <NotificationPreferencesCard variant="driver" />

              {!isInstalled && (
                <div className="rounded-3xl border border-[#2563EB]/25 bg-gradient-to-br from-[#0F172A] to-[#1E293B] text-white p-4 space-y-3 shadow-md">
                  <div className="flex items-center gap-3">
                    <div className="h-11 w-11 rounded-2xl bg-[#F59E0B] text-[#0F172A] flex items-center justify-center shrink-0 shadow">
                      <Smartphone className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-extrabold text-sm">
                        {isFr ? 'Installer l’app DP FleetCore' : 'Install DP FleetCore App'}
                      </div>
                      <div className="text-[11px] text-slate-300">
                        {isFr
                          ? 'Accès plein écran sur votre écran d’accueil iOS ou Android.'
                          : 'Add to your iOS or Android home screen for full-screen cab access.'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void triggerInstallApp()}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0F172A] text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer transition"
                  >
                    {installPrompt ? <Download className="h-4 w-4" /> : <Share className="h-4 w-4" />}
                    <span>
                      {installPrompt
                        ? isFr ? 'Télécharger / Installer sur Android' : 'Download / Install App'
                        : isIos
                          ? isFr ? 'Comment installer sur iPhone (iOS)' : 'How to Install on iPhone (iOS)'
                          : isFr ? 'Ajouter à l’écran d’accueil' : 'Add to Home Screen'}
                    </span>
                  </button>
                  {showIosGuide && !installPrompt && (
                    <div className="rounded-2xl bg-white/10 border border-white/15 p-3 text-[11px] text-slate-200 space-y-1.5">
                      <div className="text-slate-400 font-semibold">
                        {isFr ? `Instructions pour ${browserLabel(browserInfo, true)}` : `Instructions for ${browserInfo.label}`}
                      </div>
                      {installSteps(browserInfo, isFr).steps.map((step, i) => (
                        <div key={step}><strong>{i + 1}.</strong> {step}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-2xl bg-white border border-zinc-200 p-4 text-[11px] text-zinc-500 flex items-center gap-2">
                <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>{isFr ? 'Votre préférence de langue est enregistrée automatiquement sur votre compte.' : 'Your language preference is saved automatically to your account.'}</span>
              </div>
            </div>
          )}
        </main>

        {/* Fixed Floating Bottom Pill Navigation Bar (hidden while iOS/Android keyboard is open so it never floats above the keyboard) */}
        {!keyboardOpen && (
        <div
          className="fixed bottom-0 inset-x-0 z-30 flex justify-center px-3 pt-0 pointer-events-none"
          style={{ paddingBottom: 'max(6px, calc(env(safe-area-inset-bottom, 0px) * 0.4))' }}
        >
          <nav className="pointer-events-auto w-full max-w-md rounded-full bg-[#0F172A]/95 backdrop-blur-md border border-white/15 shadow-[0_12px_36px_rgba(15,23,42,0.35)] p-1 grid grid-cols-4 gap-1">
            {[
              { id: 'jobs' as const, icon: Truck, label: isFr ? 'Travaux' : 'Jobs' },
              { id: 'bills' as const, icon: Receipt, label: isFr ? 'Factures' : 'Bills' },
              { id: 'timesheet' as const, icon: Clock, label: isFr ? 'Semaine' : 'Week' },
              { id: 'profile' as const, icon: User, label: isFr ? 'Profil' : 'Profile' },
            ].map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`relative py-2 rounded-full flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                    active ? 'text-zinc-900' : 'text-zinc-300'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="driver-tab-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-white shadow-sm"
                    />
                  )}
                  <t.icon className="h-4 w-4 relative z-10" />
                  <span className="relative z-10">{t.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
        )}

        {user?.mustChangePassword && !pwPromptDismissed ? (
          <ChangePasswordPrompt isFr={isFr} onChangeNow={openChangePassword} onLater={dismissPwPrompt} />
        ) : showInstallSheet ? (
          <InstallAppSheet
            isFr={isFr}
            canInstall={canInstall}
            busy={installBusy}
            onInstall={() => void installFromSheet()}
            onLater={() => hideInstallSheet(false)}
            onAlreadyInstalled={() => hideInstallSheet(true)}
          />
        ) : (
          showPermissionCard && (
            <DevicePermissionsSheet
              isFr={isFr}
              locationPerm={locationPerm}
              notifPerm={notifPerm}
              installed={isInstalled}
              busy={permBusy}
              checking={locationChecking}
              locationMessage={locationIssue === 'denied' || locationIssue === 'no-response' || locationIssue === 'unsupported' ? geoFailureMessage(locationIssue, isFr, isIos) : null}
              onEnable={() => void enableDevicePermissions()}
              onRecheck={() => void checkLocationAgain()}
              onReload={() => window.location.reload()}
              onLater={closePermissionSheet}
            />
          )
        )}

        <NotificationCenter
          open={notifOpen}
          onClose={() => setNotifOpen(false)}
          onUnreadChange={setUnreadNotifs}
          onActionComplete={() => void loadAll(true)}
        />
      </div>
    </div>
  );
}
