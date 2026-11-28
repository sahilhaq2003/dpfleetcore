/**
 * Dispatch safeguards (R-STS-06, R-FLT-03, MDP §13) and deterministic
 * driver/truck recommendations (MDP §34-B). Pure functions — the API runs them
 * inside the same DB transaction that writes the assignment.
 */
import type { TruckStatus } from '../status/workflows.ts';
import { DISPATCHABLE_TRUCK_STATUSES } from '../status/workflows.ts';

export interface Booking {
  assignmentId: string;
  jobId: string;
  driverId: string | null;
  truckId: string | null;
  /** Planned window, UTC ms. Planned end defaults to start + configured default duration. */
  startAt: number;
  endAt: number;
  cancelled: boolean;
}

export interface TruckInfo {
  id: string;
  status: TruckStatus;
  equipmentTypeId: string | null;
  /** Equipment types this truck may serve (e.g., a 3-axle hybrid can serve "3 essieux"). */
  compatibleEquipmentTypeIds: readonly string[];
  /** Open maintenance windows (UTC ms) — planned services or open work orders. */
  maintenanceWindows: readonly { startAt: number; endAt: number | null }[];
}

export type ConflictCode =
  | 'DRIVER_OVERLAP'
  | 'TRUCK_OVERLAP'
  | 'TRUCK_UNAVAILABLE'
  | 'TRUCK_MAINTENANCE'
  | 'EQUIPMENT_MISMATCH'
  | 'DUPLICATE_ASSIGNMENT'
  | 'DRIVER_INACTIVE';

export interface Conflict {
  code: ConflictCode;
  /** BLOCK = cannot be overridden; WARN = override allowed with permission + reason + audit. */
  severity: 'BLOCK' | 'WARN';
  relatedId?: string;
}

const overlaps = (a: { startAt: number; endAt: number | null }, b: { startAt: number; endAt: number | null }): boolean =>
  a.startAt < (b.endAt ?? Infinity) && b.startAt < (a.endAt ?? Infinity);

export interface ProposedAssignment {
  assignmentId: string | null;
  jobId: string;
  driverId: string | null;
  driverActive: boolean;
  truckId: string | null;
  requiredEquipmentTypeId: string | null;
  startAt: number;
  endAt: number;
}

export function checkAssignment(p: ProposedAssignment, existing: readonly Booking[], truck: TruckInfo | null): Conflict[] {
  const out: Conflict[] = [];
  const others = existing.filter((b) => !b.cancelled && b.assignmentId !== p.assignmentId);

  if (p.driverId && !p.driverActive) out.push({ code: 'DRIVER_INACTIVE', severity: 'BLOCK' });

  for (const b of others) {
    const sameJob = b.jobId === p.jobId;
    if (sameJob && p.driverId && b.driverId === p.driverId) {
      out.push({ code: 'DUPLICATE_ASSIGNMENT', severity: 'BLOCK', relatedId: b.assignmentId });
    } else if (sameJob && p.truckId && b.truckId === p.truckId) {
      out.push({ code: 'DUPLICATE_ASSIGNMENT', severity: 'BLOCK', relatedId: b.assignmentId });
    }
    if (!sameJob && overlaps(p, b)) {
      if (p.driverId && b.driverId === p.driverId) out.push({ code: 'DRIVER_OVERLAP', severity: 'WARN', relatedId: b.assignmentId });
      if (p.truckId && b.truckId === p.truckId) out.push({ code: 'TRUCK_OVERLAP', severity: 'WARN', relatedId: b.assignmentId });
    }
  }

  if (truck) {
    if (!DISPATCHABLE_TRUCK_STATUSES.includes(truck.status)) {
      // Out of service cannot be overridden; in-garage may be (e.g., quick fix finishing early) with reason.
      out.push({ code: 'TRUCK_UNAVAILABLE', severity: truck.status === 'OUT_OF_SERVICE' ? 'BLOCK' : 'WARN', relatedId: truck.id });
    }
    if (truck.maintenanceWindows.some((w) => overlaps(p, w))) {
      out.push({ code: 'TRUCK_MAINTENANCE', severity: 'WARN', relatedId: truck.id });
    }
    if (
      p.requiredEquipmentTypeId &&
      truck.equipmentTypeId !== p.requiredEquipmentTypeId &&
      !truck.compatibleEquipmentTypeIds.includes(p.requiredEquipmentTypeId)
    ) {
      out.push({ code: 'EQUIPMENT_MISMATCH', severity: 'WARN', relatedId: truck.id });
    }
  }
  return out;
}

export interface OverrideRequest {
  hasOverridePermission: boolean;
  reason: string | null;
}

/** Decides whether the write may proceed. Blocks always stop; warnings need permission + reason. */
export function resolveConflicts(conflicts: readonly Conflict[], o: OverrideRequest): { allowed: boolean; requiresAudit: boolean; blocking: Conflict[] } {
  const blocking = conflicts.filter((c) => c.severity === 'BLOCK');
  if (blocking.length) return { allowed: false, requiresAudit: false, blocking };
  const warns = conflicts.filter((c) => c.severity === 'WARN');
  if (warns.length === 0) return { allowed: true, requiresAudit: false, blocking: [] };
  const ok = o.hasOverridePermission && !!o.reason && o.reason.trim().length >= 5;
  return { allowed: ok, requiresAudit: ok, blocking: ok ? [] : warns };
}

// ── Recommendations (explainable, deterministic) ─────────────────────────
export interface Recommendation {
  truckId: string;
  score: number;
  reasons: string[];
  conflicts: Conflict[];
}

/** Ranks trucks for a job slot; reasons are i18n keys. Dispatcher must still confirm. */
export function recommendTrucks(
  p: Omit<ProposedAssignment, 'truckId'>,
  trucks: readonly TruckInfo[],
  existing: readonly Booking[],
): Recommendation[] {
  return trucks
    .map((t) => {
      const conflicts = checkAssignment({ ...p, truckId: t.id }, existing, t);
      const reasons: string[] = [];
      let score = 100;
      if (t.equipmentTypeId === p.requiredEquipmentTypeId) reasons.push('rec.exactEquipment');
      else if (p.requiredEquipmentTypeId && t.compatibleEquipmentTypeIds.includes(p.requiredEquipmentTypeId)) {
        reasons.push('rec.compatibleEquipment');
        score -= 10;
      }
      if (t.status === 'AVAILABLE') reasons.push('rec.available');
      for (const c of conflicts) score -= c.severity === 'BLOCK' ? 1000 : 40;
      if (conflicts.length === 0) reasons.push('rec.noConflicts');
      return { truckId: t.id, score, reasons, conflicts };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.truckId.localeCompare(b.truckId));
}
