// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/**
 * Assignment-level lifecycle (R-STS-01..03) and aggregate job status rules.
 *
 * Each truck assignment of a job is tracked independently (R-JOB-03).
 * The job's displayed status is DERIVED from its assignments (see aggregateJobStatus).
 */

export const ASSIGNMENT_STATUSES = [
  'DRAFT',
  'ASSIGNED',
  'EN_ROUTE',
  'IN_PROGRESS',
  'ON_BREAK',
  'COMPLETED',
  'UNDER_REVIEW',
  'VERIFIED',
  'CANCELLED',
] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

export const TIME_EVENT_TYPES = ['EN_ROUTE', 'START_JOB', 'BREAK_START', 'BREAK_END', 'FINISH_JOB'] as const;
export type TimeEventType = (typeof TIME_EVENT_TYPES)[number];

/** Driver-originated transitions (time events). No accept/reject step exists (R-STS-03). */
const DRIVER_TRANSITIONS: Record<TimeEventType, { from: readonly AssignmentStatus[]; to: AssignmentStatus }> = {
  EN_ROUTE: { from: ['ASSIGNED'], to: 'EN_ROUTE' },
  START_JOB: { from: ['ASSIGNED', 'EN_ROUTE'], to: 'IN_PROGRESS' },
  BREAK_START: { from: ['IN_PROGRESS'], to: 'ON_BREAK' },
  BREAK_END: { from: ['ON_BREAK'], to: 'IN_PROGRESS' },
  FINISH_JOB: { from: ['IN_PROGRESS'], to: 'COMPLETED' },
};

export type OfficeAction = 'ASSIGN' | 'UNASSIGN' | 'SUBMIT_FOR_REVIEW' | 'VERIFY' | 'RETURN_TO_COMPLETED' | 'CANCEL';

const OFFICE_TRANSITIONS: Record<OfficeAction, { from: readonly AssignmentStatus[]; to: AssignmentStatus }> = {
  ASSIGN: { from: ['DRAFT'], to: 'ASSIGNED' },
  UNASSIGN: { from: ['ASSIGNED'], to: 'DRAFT' },
  SUBMIT_FOR_REVIEW: { from: ['COMPLETED'], to: 'UNDER_REVIEW' },
  VERIFY: { from: ['UNDER_REVIEW'], to: 'VERIFIED' },
  RETURN_TO_COMPLETED: { from: ['UNDER_REVIEW'], to: 'COMPLETED' },
  // Cancelling work already started is allowed (job called off on site) but recorded time is kept.
  CANCEL: { from: ['DRAFT', 'ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS', 'ON_BREAK'], to: 'CANCELLED' },
};

export type TransitionResult =
  | { ok: true; to: AssignmentStatus }
  | { ok: false; code: 'INVALID_TRANSITION'; from: AssignmentStatus; action: string };

export function applyTimeEvent(from: AssignmentStatus, event: TimeEventType): TransitionResult {
  const rule = DRIVER_TRANSITIONS[event];
  return rule.from.includes(from) ? { ok: true, to: rule.to } : { ok: false, code: 'INVALID_TRANSITION', from, action: event };
}

export function applyOfficeAction(from: AssignmentStatus, action: OfficeAction): TransitionResult {
  const rule = OFFICE_TRANSITIONS[action];
  return rule.from.includes(from) ? { ok: true, to: rule.to } : { ok: false, code: 'INVALID_TRANSITION', from, action };
}

/** Statuses in which a driver is considered "on an active job" for overlap prevention (R-TIME-05). */
export const ACTIVE_STATUSES: readonly AssignmentStatus[] = ['EN_ROUTE', 'IN_PROGRESS', 'ON_BREAK'];

/** Office may not edit truck/driver once the assignment has been worked on. */
export const REASSIGNABLE_STATUSES: readonly AssignmentStatus[] = ['DRAFT', 'ASSIGNED'];

export type JobStatus = AssignmentStatus;

/**
 * Aggregate job status (documented in docs/system-architecture.md §5):
 *  1. No assignments → DRAFT.
 *  2. All assignments CANCELLED → CANCELLED. Cancelled assignments are otherwise ignored.
 *  3. Otherwise the job shows the LEAST advanced live state, except that any
 *     active work (EN_ROUTE/IN_PROGRESS/ON_BREAK) makes the job IN_PROGRESS
 *     (or ON_BREAK if every active assignment is on break), so the board never hides live work.
 */
export function aggregateJobStatus(statuses: readonly AssignmentStatus[]): JobStatus {
  if (statuses.length === 0) return 'DRAFT';
  const live = statuses.filter((s) => s !== 'CANCELLED');
  if (live.length === 0) return 'CANCELLED';
  const active = live.filter((s) => ACTIVE_STATUSES.includes(s));
  if (active.length > 0) {
    if (active.every((s) => s === 'ON_BREAK')) return 'ON_BREAK';
    if (active.every((s) => s === 'EN_ROUTE') && !live.some((s) => ['COMPLETED', 'UNDER_REVIEW', 'VERIFIED'].includes(s))) {
      return 'EN_ROUTE';
    }
    return 'IN_PROGRESS';
  }
  const order: AssignmentStatus[] = ['DRAFT', 'ASSIGNED', 'COMPLETED', 'UNDER_REVIEW', 'VERIFIED'];
  let min = order.length - 1;
  for (const s of live) min = Math.min(min, order.indexOf(s));
  return order[min]!;
}
