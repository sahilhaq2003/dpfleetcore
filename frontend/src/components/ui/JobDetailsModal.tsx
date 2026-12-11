import { useEffect, useRef, useState } from 'react';
import { tr } from '../../features/dispatch-message/fill.ts';
import {
  X,
  MapPin,
  Clock,
  Truck,
  UserCheck,
  Navigation,
  Receipt,
  History,
  ExternalLink,
  Loader2,
  Edit3,
  Phone,
  Mail,
} from 'lucide-react';
import { apiFetch } from '../../services/api/client.ts';
import { useLiveRefresh } from '../../hooks/useLiveRefresh.ts';
import { hasGoogleMapsKey, loadGoogleMaps } from '../../utils/googleMaps.ts';
import { formatMoney } from '../../utils/currency.ts';
import { useAuthStore } from '../../stores/authStore.ts';
import { StatusBadge } from './StatusBadge.tsx';

interface JobDetailsPayload {
  job: {
    id: string;
    jobNumber: string;
    title: string | null;
    clientNameSnapshot: string | null;
    client?: { id: string; name: string; phone: string | null; email: string | null } | null;
    jobType: string | null;
    serviceDate: string;
    startTime: string | null;
    endTime: string | null;
    status: string;
    location: string | null;
    googleMapsUrl: string | null;
    navigationUrl: string;
    destinationCoords: { latitude: number; longitude: number } | null;
    truckType: string | null;
    truckQuantity: number;
    billingMethod: string | null;
    instructions: string | null;
    clientReference?: string | null;
    foremanName?: string | null;
    pickupLocation?: string | null;
    dumpLocation?: string | null;
    materialText?: string | null;
    originalSms?: string | null;
    sourceMessageTranslated?: string | null;
    sourceLanguage?: string | null;
    travelHours: string | null;
    workHours: string | null;
    enRouteAt?: string | null;
    arrivedAt?: string | null;
    workStartedAt?: string | null;
    completedAt?: string | null;
    lockVersion: number;
  };
  driver: { id: string; fullName: string; phoneE164: string | null; status: string } | null;
  vehicle: { id: string; unitNumber: string; plate: string; status: string } | null;
  liveLocation: {
    latitude: number;
    longitude: number;
    accuracyM: number | null;
    updatedAt: string;
    isOnline: boolean;
    googleMapsUrl: string;
  } | null;
  timeline: Array<{
    id: string;
    oldStatus: string;
    newStatus: string;
    notes: string | null;
    createdAt: string;
    actorName: string | null;
  }>;
  bills: Array<{
    id: string;
    receiptCategory: string;
    billType: string;
    billNumber: string | null;
    billDate: string;
    vendor: string | null;
    amount: string | null;
    litres: string | null;
    filePath: string | null;
  }>;
}

function build3dTruckIconUrl(label: string, isOnline: boolean): string {
  const safeLabel = label.replace(/[<>&"']/g, '').slice(0, 7);
  const accent = isOnline ? '#10B981' : '#2563EB';
  const cabTop = isOnline ? '#3B82F6' : '#64748B';
  const cabSide = isOnline ? '#1D4ED8' : '#334155';
  const cabFront = isOnline ? '#2563EB' : '#475569';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="68" height="68" viewBox="0 0 72 72">
    <ellipse cx="36" cy="43" rx="22" ry="9" fill="${accent}" fill-opacity="0.22"/>
    <ellipse cx="36" cy="43" rx="15" ry="6" fill="#0F172A" fill-opacity="0.26"/>
    <polygon points="14,32 34,22 48,29 28,39" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1"/>
    <polygon points="14,32 28,39 28,46 14,39" fill="#CBD5E1"/>
    <polygon points="28,39 48,29 48,36 28,46" fill="#94A3B8"/>
    <polygon points="14,36 28,43 28,45 14,38" fill="#F59E0B"/>
    <polygon points="39,27 49,22 57,26 47,31" fill="${cabTop}"/>
    <polygon points="39,27 47,31 47,42 39,38" fill="${cabSide}"/>
    <polygon points="47,31 57,26 57,37 47,42" fill="${cabFront}"/>
    <polygon points="48,31.5 55.5,27.8 55.5,33 48,36.7" fill="#BAE6FD"/>
    <ellipse cx="22" cy="43.5" rx="3.4" ry="4.2" fill="#0F172A"/>
    <ellipse cx="32" cy="47.5" rx="3.4" ry="4.2" fill="#0F172A"/>
    <ellipse cx="45" cy="43" rx="3.4" ry="4.2" fill="#0F172A"/>
    <circle cx="56" cy="21" r="5" fill="#FFFFFF"/>
    <circle cx="56" cy="21" r="3.5" fill="${accent}"/>
    <rect x="13" y="54" width="46" height="15" rx="7.5" fill="#0F172A" stroke="#FFFFFF" stroke-width="1.5"/>
    <text x="36" y="64.5" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="9.5" font-weight="800" fill="#FFFFFF">${safeLabel}</text>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function timeAgo(iso: string, isFr: boolean): string {
  const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return isFr ? `il y a ${sec}s` : `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return isFr ? `il y a ${min} min` : `${min}m ago`;
  const hr = Math.floor(min / 60);
  return isFr ? `il y a ${hr} h` : `${hr}h ago`;
}

export function JobDetailsModal({
  jobId,
  accessToken,
  locale,
  onClose,
  onEdit,
}: {
  jobId: string;
  accessToken: string | null;
  locale: 'fr-CA' | 'en-CA';
  onClose: () => void;
  onEdit?: () => void;
}) {
  const isFr = locale === 'fr-CA';
  const currency = useAuthStore((s) => s.currency);
  const [data, setData] = useState<JobDetailsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mapHostRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const markersRef = useRef<any[]>([]);
  const hasFitRef = useRef(false);
  const [emailing, setEmailing] = useState(false);
  const [emailNote, setEmailNote] = useState<{ ok: boolean; text: string } | null>(null);

  /** Send (again) the job + client message to the assigned driver by email. */
  async function emailDriver() {
    if (!accessToken) return;
    setEmailing(true);
    setEmailNote(null);
    try {
      const r = await apiFetch<{ sent: boolean; to?: string; reason?: string }>(`/api/v1/jobs/${jobId}/email-driver`, { method: 'POST', token: accessToken, body: '{}' });
      if (r.sent) setEmailNote({ ok: true, text: isFr ? `Envoyé à ${r.to}` : `Sent to ${r.to}` });
      else {
        const reasons: Record<string, [string, string]> = {
          NO_DRIVER: ['Aucun chauffeur assigné.', 'No driver assigned.'],
          NO_EMAIL: ['Le chauffeur n’a pas d’adresse courriel.', 'The driver has no email address.'],
          EMAIL_OPT_OUT: ['Le chauffeur a désactivé les courriels.', 'The driver turned email notifications off.'],
          SMTP_NOT_CONFIGURED: ['Courriel non configuré sur le serveur.', 'Email is not configured on the server.'],
        };
        const pair = reasons[r.reason ?? ''] ?? ['Échec de l’envoi.', 'Sending failed.'];
        setEmailNote({ ok: false, text: isFr ? pair[0] : pair[1] });
      }
    } catch {
      setEmailNote({ ok: false, text: isFr ? 'Échec de l’envoi.' : 'Sending failed.' });
    } finally {
      setEmailing(false);
    }
  }

  async function loadDetails(silent = false) {
    if (!accessToken) return;
    if (!silent) setLoading(true);
    try {
      const res = await apiFetch<JobDetailsPayload>(`/api/v1/jobs/${jobId}/details`, { token: accessToken });
      setData(res);
      setError(null);
    } catch {
      if (!silent) setError(isFr ? 'Impossible de charger les détails du travail.' : 'Could not load job details.');
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    hasFitRef.current = false;
    void loadDetails(false);
  }, [jobId, accessToken]);

  const isFinished = data ? ['completed', 'approved', 'closed', 'cancelled'].includes(data.job.status) : false;

  // Keep live GPS & driver logs updated every 10s while popup is open for active jobs
  useLiveRefresh(() => loadDetails(true), 10_000, Boolean(accessToken) && !isFinished);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Render / update Google Map inside modal
  const dest = data?.job.destinationCoords ?? null;
  const live = !isFinished ? (data?.liveLocation ?? null) : null;
  const showMap = hasGoogleMapsKey() && Boolean(dest || live);

  useEffect(() => {
    if (!showMap || !data || !mapHostRef.current) return;
    let active = true;

    void loadGoogleMaps().then(async (g) => {
      if (!active || !g?.maps || !mapHostRef.current) return;
      const mapsLib = (await g.maps.importLibrary('maps')) as {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        Map: new (el: HTMLElement, opts: Record<string, unknown>) => any;
      };
      if (!active || !mapHostRef.current) return;

      if (!mapRef.current) {
        const center = live
          ? { lat: live.latitude, lng: live.longitude }
          : { lat: dest!.latitude, lng: dest!.longitude };
        mapRef.current = new mapsLib.Map(mapHostRef.current, {
          center,
          zoom: 14,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: true,
        });
      }

      markersRef.current.forEach((m) => m.setMap(null));
      markersRef.current = [];
      const bounds = new g.maps.LatLngBounds();
      let count = 0;

      if (dest) {
        const pos = { lat: dest.latitude, lng: dest.longitude };
        bounds.extend(pos);
        count += 1;
        const m = new g.maps.Marker({
          position: pos,
          map: mapRef.current,
          title: data.job.location ?? data.job.jobNumber,
        });
        markersRef.current.push(m);
      }

      if (live) {
        const pos = { lat: live.latitude, lng: live.longitude };
        bounds.extend(pos);
        count += 1;
        const badge = data.vehicle?.unitNumber || data.driver?.fullName.split(' ')[0] || 'TRK';
        const m = new g.maps.Marker({
          position: pos,
          map: mapRef.current,
          zIndex: 1000,
          title: `${data.driver?.fullName ?? 'Driver'} (${live.isOnline ? 'LIVE' : 'Recent GPS'})`,
          icon: {
            url: build3dTruckIconUrl(badge, live.isOnline),
            scaledSize: new g.maps.Size(60, 60),
            anchor: new g.maps.Point(30, 40),
          },
        });
        markersRef.current.push(m);
      }

      if (!hasFitRef.current && count > 0) {
        hasFitRef.current = true;
        if (count === 1) {
          mapRef.current.setCenter(live ? { lat: live.latitude, lng: live.longitude } : { lat: dest!.latitude, lng: dest!.longitude });
          mapRef.current.setZoom(14);
        } else {
          mapRef.current.fitBounds(bounds, 48);
        }
      }
    });

    return () => {
      active = false;
    };
  }, [showMap, dest?.latitude, dest?.longitude, live?.latitude, live?.longitude, live?.isOnline, data?.vehicle?.unitNumber, data?.driver?.fullName]);

  useEffect(() => {
    return () => {
      markersRef.current.forEach((m) => m.setMap(null));
      markersRef.current = [];
      mapRef.current = null;
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92dvh] sm:max-h-[90vh] rounded-t-2xl sm:rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-[var(--border)] bg-[var(--bg)]/60 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold text-[#2563EB]">{data?.job.jobNumber ?? '…'}</span>
              {data && <StatusBadge status={(data.job.status ?? 'assigned').toUpperCase()} locale={locale} />}
            </div>
            <h2 className="text-base font-bold truncate mt-0.5">{data?.job.title || data?.job.jobType || (isFr ? 'Détails du travail' : 'Job Details')}</h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onEdit && data && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--bg)] text-xs font-semibold cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>{isFr ? 'Éditer' : 'Edit'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F172A] text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>{isFr ? 'Fermer' : 'Close'}</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {loading && !data ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-[var(--text-muted)]">
              <Loader2 className="h-6 w-6 animate-spin text-[#2563EB]" />
              <span>{isFr ? 'Chargement des détails…' : 'Loading job details…'}</span>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700 font-medium">{error}</div>
          ) : data ? (
            <>
              {/* Key Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/40 p-3.5 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">{isFr ? 'Client & Horaire' : 'Client & Schedule'}</div>
                  <div className="font-bold text-sm">{data.job.client?.name ?? data.job.clientNameSnapshot ?? '—'}</div>
                  <div className="flex items-center gap-1.5 text-[var(--text-muted)] font-mono">
                    <Clock className="h-3.5 w-3.5" />
                    <span>{data.job.serviceDate.slice(0, 10)} · {data.job.startTime ?? '--:--'}{data.job.endTime ? ` – ${data.job.endTime}` : ''}</span>
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {data.job.jobType ?? '—'} · {data.job.billingMethod ?? '—'} · {data.job.truckQuantity}× {data.job.truckType ?? '—'}
                  </div>
                  {([['clientJobRef', data.job.clientReference], ['siteContact', data.job.foremanName], ['pickupLocation', data.job.pickupLocation], ['dumpLocation', data.job.dumpLocation], ['material', data.job.materialText]] as const)
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div key={k} className="text-[11px]"><span className="text-[var(--text-muted)]">{tr(isFr ? 'fr-CA' : 'en-CA', `dispatchMessage.field.${k}`)}:</span> {v}</div>
                    ))}
                  {data.job.originalSms && (
                    <details className="text-[11px]">
                      <summary className="cursor-pointer text-[var(--text-muted)]">{tr(isFr ? 'fr-CA' : 'en-CA', 'dispatchMessage.field.sourceMessage')}</summary>
                      <pre title={data.job.sourceMessageTranslated ? data.job.originalSms : undefined} className="mt-1 whitespace-pre-wrap font-mono rounded border border-[var(--border)] p-2">{data.job.sourceMessageTranslated || data.job.originalSms}</pre>
                    </details>
                  )}
                  {(data.job.travelHours || data.job.workHours) && (
                    <div className="inline-flex items-center gap-2 pt-1 font-mono text-[11px] font-semibold text-emerald-700">
                      <span>{isFr ? 'Dépl' : 'Travel'}: {data.job.travelHours ?? '0'}h</span>
                      <span>·</span>
                      <span>{isFr ? 'Travail' : 'Work'}: {data.job.workHours ?? '0'}h</span>
                    </div>
                  )}
                </div>

                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/40 p-3.5 space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">{isFr ? 'Chauffeur & Véhicule' : 'Driver & Fleet'}</div>
                  <div className="flex items-center gap-1.5 font-bold text-sm">
                    <UserCheck className="h-4 w-4 text-[#2563EB]" />
                    <span>{data.driver?.fullName ?? (isFr ? 'Non assigné' : 'Unassigned')}</span>
                  </div>
                  {data.driver && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void emailDriver()}
                        disabled={emailing}
                        title={isFr ? 'Envoie le travail et le message du client au chauffeur' : 'Sends the job and the client message to the driver'}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] font-semibold hover:bg-[var(--bg)] cursor-pointer disabled:opacity-60"
                      >
                        {emailing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Mail className="h-3 w-3" />}
                        {isFr ? 'Envoyer par courriel au chauffeur' : 'Email to driver'}
                      </button>
                      {emailNote && <span className={`text-[11px] ${emailNote.ok ? 'text-emerald-600' : 'text-amber-600'}`} role="status">{emailNote.text}</span>}
                    </div>
                  )}
                  {data.driver?.phoneE164 && (
                    <a href={`tel:${data.driver.phoneE164}`} className="inline-flex items-center gap-1 text-[11px] text-[#2563EB] hover:underline font-mono">
                      <Phone className="h-3 w-3" /> {data.driver.phoneE164}
                    </a>
                  )}
                  <div className="flex items-center gap-1.5 text-[var(--text-muted)]">
                    <Truck className="h-3.5 w-3.5" />
                    <span className="font-medium text-[var(--text)]">
                      {data.vehicle ? `${data.vehicle.unitNumber} (${data.vehicle.plate})` : '—'}
                    </span>
                  </div>
                  {!isFinished && live && (
                    <div className="inline-flex items-center gap-1.5 pt-1 text-[11px] font-semibold text-emerald-700">
                      <span className={`h-2 w-2 rounded-full ${live.isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-blue-500'}`} />
                      <span>
                        {live.isOnline ? 'LIVE Fleet GPS' : (isFr ? 'Dernière position GPS' : 'Last Fleet GPS')} · {timeAgo(live.updatedAt, isFr)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Location & Live Fleet Map (Live fleet pin ONLY while job is active!) */}
              {(data.job.location || showMap) && (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)]/40 p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-bold text-xs">
                      <MapPin className="h-4 w-4 text-[#2563EB]" />
                      <span>
                        {!isFinished && live
                          ? (isFr ? 'Carte du chantier & position en direct de la flotte' : 'Job Site & Live Fleet Location Map')
                          : (isFr ? 'Lieu du chantier' : 'Job Site Location')}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {!isFinished && live && (
                        <a
                          href={live.googleMapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700"
                        >
                          <Navigation className="h-3 w-3" /> {isFr ? 'Position flotte' : 'Live Fleet Pin'}
                        </a>
                      )}
                      {data.job.navigationUrl && (
                        <a
                          href={data.job.navigationUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[11px] font-semibold hover:bg-[var(--bg)]"
                        >
                          <ExternalLink className="h-3 w-3" /> Google Maps
                        </a>
                      )}
                    </div>
                  </div>
                  {data.job.location && <div className="text-[var(--text-muted)]">{data.job.location}</div>}
                  {showMap && (
                    <div className="relative">
                      <div ref={mapHostRef} className="h-56 w-full rounded-xl border border-[var(--border)] overflow-hidden" />
                      <div className="pointer-events-none absolute bottom-2 left-2 flex flex-wrap items-center gap-2 rounded-lg bg-white/95 dark:bg-slate-900/95 px-2.5 py-1 text-[10px] font-semibold shadow border border-[var(--border)]">
                        {dest && (
                          <span className="inline-flex items-center gap-1">
                            <span className="h-2 w-2 rounded-full bg-red-500" /> {isFr ? 'Chantier' : 'Job Site'}
                          </span>
                        )}
                        {!isFinished && live && (
                          <span className="inline-flex items-center gap-1">
                            <span className={`h-2 w-2 rounded-full ${live.isOnline ? 'bg-emerald-500' : 'bg-blue-500'}`} /> {isFr ? 'Flotte en direct' : 'Live Vehicle'}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {data.job.instructions && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 dark:bg-amber-950/20 dark:border-amber-800/60 p-3 text-xs">
                  <div className="font-bold text-[11px] text-amber-800 dark:text-amber-300 mb-0.5">{isFr ? 'Instructions' : 'Instructions'}</div>
                  <div>{data.job.instructions}</div>
                </div>
              )}

              {/* Driver & Status Activity Logs */}
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-xs flex items-center gap-1.5">
                    <History className="h-4 w-4 text-[#2563EB]" />
                    <span>{isFr ? 'Journal du chauffeur & historique des statuts' : 'Driver Logs & Status Timeline'}</span>
                  </h3>
                  <span className="text-[11px] text-[var(--text-muted)]">{data.timeline.length} {isFr ? 'entrées' : 'events'}</span>
                </div>
                {data.timeline.length === 0 ? (
                  <p className="text-[var(--text-muted)] py-2">{isFr ? 'Aucun journal enregistré.' : 'No status logs recorded yet.'}</p>
                ) : (
                  <div className="space-y-2">
                    {data.timeline.map((t) => (
                      <div key={t.id} className="rounded-lg border border-[var(--border)] bg-[var(--bg)]/40 p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                        <div>
                          <div className="font-semibold">
                            <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800">{t.oldStatus}</span>
                            <span className="mx-1.5 text-[var(--text-muted)]">→</span>
                            <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-[#2563EB]/15 text-[#2563EB] font-bold">{t.newStatus}</span>
                            {t.actorName && <span className="ml-2 text-[11px] text-[var(--text-muted)] font-normal">by {t.actorName}</span>}
                          </div>
                          {t.notes && <div className="text-[11px] text-[var(--text-muted)] mt-1">{t.notes}</div>}
                        </div>
                        <div className="font-mono text-[10px] text-[var(--text-muted)] shrink-0">
                          {t.createdAt.slice(0, 19).replace('T', ' ')} UTC
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Linked Bills / Receipts */}
              {data.bills.length > 0 && (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-2">
                  <h3 className="font-bold text-xs flex items-center gap-1.5">
                    <Receipt className="h-4 w-4 text-[#2563EB]" />
                    <span>{isFr ? 'Factures & reçus liés' : 'Linked Bills & Receipts'} ({data.bills.length})</span>
                  </h3>
                  <div className="divide-y divide-[var(--border)]">
                    {data.bills.map((b) => (
                      <div key={b.id} className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <span className="font-bold uppercase">{b.receiptCategory}</span> · {b.billType}
                          {b.vendor && <span className="text-[var(--text-muted)]"> · {b.vendor}</span>}
                          {b.billNumber && <span className="font-mono text-[var(--text-muted)]"> (#{b.billNumber})</span>}
                        </div>
                        <div className="font-mono font-semibold shrink-0">
                          {b.billDate.slice(0, 10)} {b.amount ? `· ${formatMoney(b.amount, currency)}` : ''}{b.litres ? ` · ${b.litres} L` : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
