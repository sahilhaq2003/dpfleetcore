export const JOB_STATUSES = [
  'requested', 'scheduled', 'assigned', 'accepted', 'en_route', 'arrived', 'working',
  'on_break', 'completed', 'approved', 'closed', 'cancelled',
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
export type JobActor = 'staff' | 'driver' | 'management' | 'super_admin';

const NORMAL_TRANSITIONS: Readonly<Record<JobStatus, readonly JobStatus[]>> = {
  requested: ['scheduled', 'cancelled'],
  scheduled: ['assigned', 'cancelled'],
  // The driver must accept a job (so the office knows it reached them) before starting it.
  assigned: ['scheduled', 'cancelled', 'accepted'],
  accepted: ['en_route', 'assigned'],
  en_route: ['arrived', 'working', 'assigned'],
  arrived: ['working', 'en_route'],
  working: ['on_break', 'completed', 'en_route'],
  on_break: ['working'],
  completed: ['approved', 'working'],
  approved: ['closed'],
  closed: [],
  cancelled: [],
};

const DRIVER_ONLY_FROM: readonly JobStatus[] = ['accepted', 'en_route', 'arrived', 'working', 'on_break'];
const MANAGEMENT_FROM: readonly JobStatus[] = ['completed', 'approved'];

export type JobTransitionResult =
  | { ok: true; override: boolean }
  | { ok: false; code: 'INVALID_TRANSITION' | 'ACTOR_NOT_ALLOWED' | 'OVERRIDE_REASON_REQUIRED'; nextAllowed: readonly JobStatus[] };

export function transitionJob(from: JobStatus, to: JobStatus, actor: JobActor, overrideReason?: string | null): JobTransitionResult {
  const isNormal = NORMAL_TRANSITIONS[from].includes(to);
  if (!isNormal) {
    if (actor === 'super_admin') return overrideReason?.trim()
      ? { ok: true, override: true }
      : { ok: false, code: 'OVERRIDE_REASON_REQUIRED', nextAllowed: NORMAL_TRANSITIONS[from] };
    return { ok: false, code: 'INVALID_TRANSITION', nextAllowed: NORMAL_TRANSITIONS[from] };
  }
  // Undo of "completed": the driver (for 30 minutes, checked by the route) or the office at any time.
  if (from === 'completed' && to === 'working' && actor !== 'staff') return { ok: true, override: false };
  const isDriverStep =
    DRIVER_ONLY_FROM.includes(from) ||
    (from === 'assigned' && to === 'accepted');
  const allowedActor = isDriverStep
    ? actor === 'driver'
    : MANAGEMENT_FROM.includes(from)
      ? actor === 'management' || actor === 'super_admin'
      : actor === 'staff' || actor === 'management' || actor === 'super_admin';
  if (allowedActor) return { ok: true, override: false };
  if (actor === 'super_admin') return overrideReason?.trim()
    ? { ok: true, override: true }
    : { ok: false, code: 'OVERRIDE_REASON_REQUIRED', nextAllowed: NORMAL_TRANSITIONS[from] };
  return { ok: false, code: 'ACTOR_NOT_ALLOWED', nextAllowed: NORMAL_TRANSITIONS[from] };
}

export function driverNextStatus(status: JobStatus): JobStatus | null {
  const next: Partial<Record<JobStatus, JobStatus>> = {
    assigned: 'accepted',
    accepted: 'en_route',
    en_route: 'working',
    arrived: 'working',
    working: 'completed',
  };
  return next[status] ?? null;
}

export function driverPrevStatus(status: JobStatus): JobStatus | null {
  const prev: Partial<Record<JobStatus, JobStatus>> = {
    accepted: 'assigned',
    en_route: 'accepted',
    arrived: 'en_route',
    working: 'en_route',
    on_break: 'working',
    completed: 'working',
  };
  return prev[status] ?? null;
}

/**
 * Status that follows from giving a job a driver (no separate "Assign" click): a requested or
 * scheduled job with a driver becomes assigned; an assigned job left without one goes back to
 * scheduled. null = no change.
 */
export function autoAssignStatus(status: JobStatus, driverId: string | null | undefined): JobStatus | null {
  if ((status === 'requested' || status === 'scheduled') && driverId) return 'assigned';
  if (status === 'assigned' && !driverId) return 'scheduled';
  return null;
}

/** A job can be handed to another driver until that driver starts driving (e.g. they said they can't do it). */
export function canReassign(status: JobStatus): boolean {
  return ['scheduled', 'assigned', 'accepted'].includes(status);
}

export function assignmentsLocked(status: JobStatus): boolean {
  return ['accepted', 'en_route', 'arrived', 'working', 'on_break', 'completed', 'approved', 'closed', 'cancelled'].includes(status);
}

export function isActiveJob(status: JobStatus): boolean {
  return ['assigned', 'accepted', 'en_route', 'arrived', 'working', 'on_break'].includes(status);
}
