/**
 * Offline event reconciliation (R-OFF-01, MDP §29).
 *
 * The device queues events with a client-generated idempotency key. On reconnect
 * the server merges the batch against what it already has:
 *   - same idempotency key already stored  → DUPLICATE (acknowledged, not re-applied)
 *   - assignment cancelled / reassigned     → CONFLICT  (kept for review, not applied)
 *   - sequence invalid after merge          → REJECTED  (kept for review, not applied)
 *   - otherwise                             → ACCEPTED  (original device time preserved)
 */
import type { AssignmentStatus } from '../status/assignment.ts';
import { computeAssignmentDurations, type TimeEvent } from '../time/engine.ts';

export type SyncOutcome = 'ACCEPTED' | 'DUPLICATE' | 'CONFLICT' | 'REJECTED';

export interface SyncResult {
  idempotencyKey: string;
  outcome: SyncOutcome;
  reason?: string;
}

export interface AssignmentContext {
  assignmentId: string;
  driverId: string;
  /** Current server-side status BEFORE any time events (DRAFT/ASSIGNED/CANCELLED). */
  baseStatus: AssignmentStatus;
  /** Driver currently assigned on the server. */
  currentDriverId: string;
}

export function reconcileOfflineBatch(
  ctx: AssignmentContext,
  stored: readonly TimeEvent[],
  incoming: readonly TimeEvent[],
): { results: SyncResult[]; accepted: TimeEvent[] } {
  const seen = new Set(stored.map((e) => e.idempotencyKey));
  const results: SyncResult[] = [];
  const candidates: TimeEvent[] = [];

  for (const e of incoming) {
    if (seen.has(e.idempotencyKey)) {
      results.push({ idempotencyKey: e.idempotencyKey, outcome: 'DUPLICATE' });
      continue;
    }
    seen.add(e.idempotencyKey);
    if (e.assignmentId !== ctx.assignmentId) {
      results.push({ idempotencyKey: e.idempotencyKey, outcome: 'REJECTED', reason: 'ASSIGNMENT_MISMATCH' });
      continue;
    }
    if (ctx.baseStatus === 'CANCELLED') {
      results.push({ idempotencyKey: e.idempotencyKey, outcome: 'CONFLICT', reason: 'ASSIGNMENT_CANCELLED' });
      continue;
    }
    if (e.driverId !== ctx.currentDriverId) {
      results.push({ idempotencyKey: e.idempotencyKey, outcome: 'CONFLICT', reason: 'ASSIGNMENT_REASSIGNED' });
      continue;
    }
    candidates.push(e);
  }

  // Validate the merged timeline; events that break it are rejected individually.
  const merged = [...stored, ...candidates];
  const { errors } = computeAssignmentDurations(merged, ctx.baseStatus);
  const badIds = new Set(errors.filter((x) => x.code !== 'CLOCK_SKEW').map((x) => x.eventId));
  const accepted: TimeEvent[] = [];
  for (const e of candidates) {
    if (badIds.has(e.id)) {
      const err = errors.find((x) => x.eventId === e.id)!;
      results.push({ idempotencyKey: e.idempotencyKey, outcome: 'REJECTED', reason: err.code });
    } else {
      accepted.push(e);
      results.push({ idempotencyKey: e.idempotencyKey, outcome: 'ACCEPTED' });
    }
  }
  return { results, accepted };
}
