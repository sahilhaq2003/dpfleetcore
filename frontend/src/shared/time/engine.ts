// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/**
 * Backend time calculation engine (R-TIME-01..10, MDP §16).
 *
 * Durations are integer SECONDS. Instants are UTC epoch milliseconds.
 * Net job duration = Finish − Start − Σ recorded breaks.
 * No automatic lunch deduction, no overtime assumption (R-TIME-10).
 */
import { applyTimeEvent, type AssignmentStatus, type TimeEventType } from '../status/assignment.ts';

export interface TimeEvent {
  id: string;
  idempotencyKey: string;
  assignmentId: string;
  driverId: string;
  type: TimeEventType;
  /** Device-reported instant (UTC ms). Authoritative for durations. */
  deviceAt: number;
  /** Server receipt instant (UTC ms). */
  serverAt: number;
  /** Set when an approved correction supersedes this event. */
  supersededBy?: string | null;
}

export interface AssignmentDurations {
  travelSec: number;
  grossWorkSec: number;
  breakSec: number;
  netWorkSec: number;
  breakCount: number;
  startAt: number | null;
  finishAt: number | null;
  enRouteAt: number | null;
  /** Currently open interval, for live elapsed display. */
  openBreakSince: number | null;
  status: AssignmentStatus;
  complete: boolean;
}

export type SequenceError = {
  code: 'INVALID_TRANSITION' | 'NON_MONOTONIC' | 'CLOCK_SKEW';
  eventId: string;
  detail: string;
};

/** Max tolerated device clock running ahead of the server (configurable). */
export const DEFAULT_CLOCK_SKEW_TOLERANCE_MS = 5 * 60 * 1000;

const toSec = (ms: number): number => Math.round(ms / 1000);

/**
 * Validates and folds an assignment's events (sorted by deviceAt, then serverAt).
 * Invalid events are reported, never silently dropped from storage — the caller decides.
 */
export function computeAssignmentDurations(
  events: readonly TimeEvent[],
  initialStatus: AssignmentStatus = 'ASSIGNED',
  opts: { clockSkewToleranceMs?: number } = {},
): { durations: AssignmentDurations; errors: SequenceError[] } {
  const tolerance = opts.clockSkewToleranceMs ?? DEFAULT_CLOCK_SKEW_TOLERANCE_MS;
  const live = events
    .filter((e) => !e.supersededBy)
    .slice()
    .sort((a, b) => a.deviceAt - b.deviceAt || a.serverAt - b.serverAt);

  const errors: SequenceError[] = [];
  let status = initialStatus;
  let enRouteAt: number | null = null;
  let startAt: number | null = null;
  let finishAt: number | null = null;
  let breakOpen: number | null = null;
  let breakMs = 0;
  let breakCount = 0;
  let last = -Infinity;

  for (const e of live) {
    if (e.deviceAt > e.serverAt + tolerance) {
      errors.push({ code: 'CLOCK_SKEW', eventId: e.id, detail: 'Device time is ahead of server receipt time' });
    }
    if (e.deviceAt < last) {
      errors.push({ code: 'NON_MONOTONIC', eventId: e.id, detail: 'Event earlier than previous event' });
      continue;
    }
    const t = applyTimeEvent(status, e.type);
    if (!t.ok) {
      errors.push({ code: 'INVALID_TRANSITION', eventId: e.id, detail: `${e.type} not allowed from ${status}` });
      continue;
    }
    switch (e.type) {
      case 'EN_ROUTE':
        enRouteAt = e.deviceAt;
        break;
      case 'START_JOB':
        startAt = e.deviceAt;
        break;
      case 'BREAK_START':
        breakOpen = e.deviceAt;
        break;
      case 'BREAK_END':
        breakMs += e.deviceAt - (breakOpen as number);
        breakCount += 1;
        breakOpen = null;
        break;
      case 'FINISH_JOB':
        finishAt = e.deviceAt;
        break;
    }
    status = t.to;
    last = e.deviceAt;
  }

  const travelSec = enRouteAt !== null && startAt !== null ? toSec(startAt - enRouteAt) : 0;
  const grossWorkSec = startAt !== null && finishAt !== null ? toSec(finishAt - startAt) : 0;
  const breakSec = toSec(breakMs);
  return {
    durations: {
      travelSec,
      grossWorkSec,
      breakSec,
      netWorkSec: finishAt !== null ? grossWorkSec - breakSec : 0,
      breakCount,
      startAt,
      finishAt,
      enRouteAt,
      openBreakSince: breakOpen,
      status,
      complete: finishAt !== null,
    },
    errors,
  };
}

/** Live elapsed values for the driver screen (R-TIME-04). */
export function elapsedNow(d: AssignmentDurations, nowMs: number): { workSec: number; breakSec: number } {
  if (d.startAt === null) return { workSec: 0, breakSec: 0 };
  const end = d.finishAt ?? nowMs;
  const openBreak = d.openBreakSince !== null ? nowMs - d.openBreakSince : 0;
  const breakSec = d.breakSec + toSec(openBreak);
  return { workSec: toSec(end - d.startAt) - breakSec, breakSec };
}

/**
 * Paid / billable policy — UNRESOLVED BUSINESS DECISION (D-04, D-05).
 * Values here are provisional defaults loaded from system_settings; the engine
 * never hardcodes company policy.
 */
export interface PaidTimePolicy {
  travelIsPaid: boolean;
  travelIsBillable: boolean;
  /** Break deduction: only RECORDED breaks are ever deducted. */
  deductRecordedBreaks: true;
}

export const PROVISIONAL_PAID_TIME_POLICY: PaidTimePolicy = {
  travelIsPaid: false,
  travelIsBillable: false,
  deductRecordedBreaks: true,
};

export interface PaidBillable {
  paidSec: number;
  billableSec: number;
  otherPaidSec: number;
}

export function paidAndBillable(d: AssignmentDurations, policy: PaidTimePolicy, otherApprovedPaidSec = 0): PaidBillable {
  return {
    paidSec: d.netWorkSec + (policy.travelIsPaid ? d.travelSec : 0) + otherApprovedPaidSec,
    billableSec: d.netWorkSec + (policy.travelIsBillable ? d.travelSec : 0),
    otherPaidSec: otherApprovedPaidSec,
  };
}

/** Seconds → decimal hours string with 2 decimals, exact (no float drift). 41400 → "11.50". */
export function secondsToHours(sec: number, decimals = 2): string {
  const neg = sec < 0;
  const abs = BigInt(Math.abs(Math.round(sec)));
  const scale = 10n ** BigInt(decimals);
  // round half up on (abs * scale / 3600)
  const scaled = (abs * scale * 2n + 3600n) / (3600n * 2n);
  const int = scaled / scale;
  const frac = (scaled % scale).toString().padStart(decimals, '0');
  return `${neg ? '-' : ''}${int}${decimals > 0 ? '.' + frac : ''}`;
}

/** Can the driver start/en-route a new assignment while others are active? (R-TIME-05) */
export function hasOverlappingActiveJob(
  otherAssignmentStatuses: readonly AssignmentStatus[],
): boolean {
  return otherAssignmentStatuses.some((s) => s === 'EN_ROUTE' || s === 'IN_PROGRESS' || s === 'ON_BREAK');
}
