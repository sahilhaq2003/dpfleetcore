/**
 * Turns a job save error from the API into a sentence that says exactly what is wrong
 * (which driver/truck, which other job, when) instead of a bare "SCHEDULE_CONFLICT".
 * Pure (no React) so it can be unit-tested.
 */
export interface JobApiError {
  code: string;
  messageKey: string;
  details?: unknown;
}

type Details = Record<string, unknown>;
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

function timeRange(start: unknown, end: unknown): string {
  const s = str(start);
  const e = str(end);
  return s && e ? `${s}–${e}` : s ?? '';
}

/** "2026-12-03T13:00:00.000Z" → "2026-12-03 13:00" in the viewer's clock. */
function localStamp(iso: unknown): string | null {
  const v = str(iso);
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const STATUS_FR: Record<string, string> = {
  inactive: 'inactif', suspended: 'suspendu', on_leave: 'en congé', off_duty: 'hors service',
  MAINTENANCE: 'en entretien', OUT_OF_SERVICE: 'hors service', INACTIVE: 'inactif', RETIRED: 'retiré',
};
const statusLabel = (status: unknown, fr: boolean): string => {
  const s = str(status) ?? '';
  return fr ? STATUS_FR[s] ?? s.toLowerCase().replace(/_/g, ' ') : s.toLowerCase().replace(/_/g, ' ');
};

export function describeJobError(err: JobApiError, fr: boolean): string {
  const d = (err.details && typeof err.details === 'object' ? err.details : {}) as Details;

  switch (err.code) {
    case 'SCHEDULE_CONFLICT': {
      const resources = Array.isArray(d.resources) ? (d.resources as string[]) : [];
      const who: string[] = [];
      if (resources.includes('driver')) who.push(fr ? `Le chauffeur ${str(d.driverName) ?? ''}`.trim() : `Driver ${str(d.driverName) ?? ''}`.trim());
      if (resources.includes('vehicle')) who.push(fr ? `le camion ${str(d.unitNumber) ?? ''}`.trim() : `truck ${str(d.unitNumber) ?? ''}`.trim());
      const subject = who.length
        ? who.join(fr ? ' et ' : ' and ')
        : fr ? 'Ce chauffeur ou ce camion' : 'This driver or truck';
      const plural = who.length > 1;
      const other = [
        str(d.jobNumber),
        str(d.clientName) ?? str(d.title),
        [str(d.date), timeRange(d.startTime, d.endTime)].filter(Boolean).join(' '),
        str(d.location),
      ].filter(Boolean).join(' · ');
      const head = subject.charAt(0).toUpperCase() + subject.slice(1);
      return fr
        ? `Conflit d’horaire : ${head} ${plural ? 'sont déjà réservés' : 'est déjà réservé'} sur le travail ${other}. Changez l’heure, ou choisissez un autre chauffeur / camion.`
        : `Schedule conflict: ${head} ${plural ? 'are' : 'is'} already booked on job ${other}. Change the time, or pick another driver / truck.`;
    }
    case 'VEHICLE_MAINTENANCE_CONFLICT': {
      const from = localStamp(d.unavailableStart);
      const to = localStamp(d.unavailableEnd);
      const span = from && to ? (fr ? ` du ${from} au ${to}` : ` from ${from} to ${to}`) : '';
      const what = str(d.serviceType) ? ` (${str(d.serviceType)})` : '';
      return fr
        ? `Conflit d’entretien : le camion ${str(d.unitNumber) ?? ''} est en entretien${what}${span}. Choisissez un autre camion ou une autre heure.`
        : `Maintenance conflict: truck ${str(d.unitNumber) ?? ''} is in maintenance${what}${span}. Pick another truck or another time.`;
    }
    case 'DRIVER_UNAVAILABLE':
      return fr
        ? `Le chauffeur ${str(d.driverName) ?? ''} n’est pas disponible (statut : ${statusLabel(d.status, fr)}).`
        : `Driver ${str(d.driverName) ?? ''} is not available (status: ${statusLabel(d.status, fr)}).`;
    case 'VEHICLE_UNAVAILABLE':
      return fr
        ? `Le camion ${str(d.unitNumber) ?? ''} n’est pas disponible (statut : ${statusLabel(d.status, fr)}).`
        : `Truck ${str(d.unitNumber) ?? ''} is not available (status: ${statusLabel(d.status, fr)}).`;
    case 'STALE_JOB':
      return fr
        ? 'Ce travail a été modifié par quelqu’un d’autre entre-temps. Fermez et rouvrez-le pour voir la dernière version.'
        : 'Someone else changed this job in the meantime. Close and reopen it to get the latest version.';
    case 'ASSIGNMENT_LOCKED':
      return fr
        ? 'Le chauffeur a déjà commencé ce travail : changer le chauffeur ou le camion demande une raison de dérogation.'
        : 'The driver has already started this job: changing the driver or truck needs an override reason.';
    case 'INVALID_TIME_RANGE':
      return fr ? 'L’heure de fin doit être différente de l’heure de début.' : 'End time must be different from start time.';
    default:
      return `${err.code}: ${err.messageKey}`;
  }
}
