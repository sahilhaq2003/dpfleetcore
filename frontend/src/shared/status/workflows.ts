// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/**
 * Secondary state machines: timesheets (R-TS-06/08), work orders (R-GAR-02/03),
 * truck status (R-FLT-02), OCR document processing (MDP §20).
 */

type Machine<S extends string, A extends string> = Record<A, { from: readonly S[]; to: S; requires?: string }>;

function step<S extends string, A extends string>(m: Machine<S, A>, from: S, action: A): { ok: true; to: S; requires?: string } | { ok: false; from: S; action: A } {
  const r = m[action];
  return r.from.includes(from) ? { ok: true, to: r.to, ...(r.requires ? { requires: r.requires } : {}) } : { ok: false, from, action };
}

// ── Timesheets ────────────────────────────────────────────────────────────
export type TimesheetStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'RETURNED';
export type TimesheetAction = 'SUBMIT' | 'APPROVE' | 'RETURN' | 'REOPEN';
export const TIMESHEET_MACHINE: Machine<TimesheetStatus, TimesheetAction> = {
  SUBMIT: { from: ['DRAFT', 'RETURNED'], to: 'SUBMITTED' },
  APPROVE: { from: ['SUBMITTED'], to: 'APPROVED' },
  RETURN: { from: ['SUBMITTED'], to: 'RETURNED', requires: 'reason' },
  REOPEN: { from: ['APPROVED'], to: 'RETURNED', requires: 'reason+timesheets.reopen' },
};
export const timesheetStep = (from: TimesheetStatus, a: TimesheetAction) => step(TIMESHEET_MACHINE, from, a);
/** Approved weeks are locked (R-TS-08). Submitted weeks are locked for the driver. */
export function timesheetEditableBy(status: TimesheetStatus, actor: 'DRIVER' | 'OFFICE'): boolean {
  if (status === 'APPROVED') return false;
  if (actor === 'DRIVER') return status === 'DRAFT' || status === 'RETURNED';
  return status === 'SUBMITTED' || status === 'DRAFT' || status === 'RETURNED';
}

// ── Truck status ─────────────────────────────────────────────────────────
export type TruckStatus = 'AVAILABLE' | 'ASSIGNED' | 'IN_GARAGE' | 'OUT_OF_SERVICE';
export type TruckAction = 'ASSIGN' | 'UNASSIGN' | 'ENTER_GARAGE' | 'RELEASE' | 'MARK_OUT_OF_SERVICE';
export const TRUCK_MACHINE: Machine<TruckStatus, TruckAction> = {
  ASSIGN: { from: ['AVAILABLE', 'ASSIGNED'], to: 'ASSIGNED' },
  UNASSIGN: { from: ['ASSIGNED'], to: 'AVAILABLE' },
  ENTER_GARAGE: { from: ['AVAILABLE', 'ASSIGNED', 'OUT_OF_SERVICE'], to: 'IN_GARAGE' },
  // Release is an explicit supervisor action, never automatic on work-order completion (R-GAR-03).
  RELEASE: { from: ['IN_GARAGE', 'OUT_OF_SERVICE'], to: 'AVAILABLE', requires: 'trucks.release' },
  MARK_OUT_OF_SERVICE: { from: ['AVAILABLE', 'ASSIGNED', 'IN_GARAGE'], to: 'OUT_OF_SERVICE' },
};
export const truckStep = (from: TruckStatus, a: TruckAction) => step(TRUCK_MACHINE, from, a);
export const DISPATCHABLE_TRUCK_STATUSES: readonly TruckStatus[] = ['AVAILABLE', 'ASSIGNED'];

// ── Work orders ──────────────────────────────────────────────────────────
export type WorkOrderStatus = 'OPEN' | 'IN_PROGRESS' | 'WAITING_FOR_PARTS' | 'COMPLETED';
export type WorkOrderAction = 'START' | 'WAIT_PARTS' | 'RESUME' | 'COMPLETE' | 'REOPEN';
export const WORK_ORDER_MACHINE: Machine<WorkOrderStatus, WorkOrderAction> = {
  START: { from: ['OPEN'], to: 'IN_PROGRESS' },
  WAIT_PARTS: { from: ['OPEN', 'IN_PROGRESS'], to: 'WAITING_FOR_PARTS' },
  RESUME: { from: ['WAITING_FOR_PARTS'], to: 'IN_PROGRESS' },
  COMPLETE: { from: ['IN_PROGRESS'], to: 'COMPLETED' },
  REOPEN: { from: ['COMPLETED'], to: 'IN_PROGRESS', requires: 'reason' },
};
export const workOrderStep = (from: WorkOrderStatus, a: WorkOrderAction) => step(WORK_ORDER_MACHINE, from, a);

// ── Document / OCR processing ─────────────────────────────────────────────
export type DocumentStatus =
  | 'UPLOADED' | 'QUEUED' | 'PROCESSING' | 'EXTRACTION_COMPLETED' | 'REVIEW_REQUIRED'
  | 'PROCESSING_FAILED' | 'VERIFIED' | 'RETURNED_FOR_CORRECTION';
export type DocumentAction = 'ENQUEUE' | 'START' | 'SUCCEED' | 'NEEDS_REVIEW' | 'FAIL' | 'RETRY' | 'VERIFY' | 'RETURN' | 'RESUBMIT';
export const DOCUMENT_MACHINE: Machine<DocumentStatus, DocumentAction> = {
  ENQUEUE: { from: ['UPLOADED'], to: 'QUEUED' },
  START: { from: ['QUEUED'], to: 'PROCESSING' },
  SUCCEED: { from: ['PROCESSING'], to: 'EXTRACTION_COMPLETED' },
  NEEDS_REVIEW: { from: ['PROCESSING', 'EXTRACTION_COMPLETED'], to: 'REVIEW_REQUIRED' },
  FAIL: { from: ['PROCESSING'], to: 'PROCESSING_FAILED' },
  RETRY: { from: ['PROCESSING_FAILED'], to: 'QUEUED' },
  // Office may verify from any reviewable state, including failed OCR with manual entry.
  VERIFY: { from: ['EXTRACTION_COMPLETED', 'REVIEW_REQUIRED', 'PROCESSING_FAILED', 'UPLOADED'], to: 'VERIFIED' },
  RETURN: { from: ['EXTRACTION_COMPLETED', 'REVIEW_REQUIRED', 'PROCESSING_FAILED', 'UPLOADED', 'VERIFIED'], to: 'RETURNED_FOR_CORRECTION', requires: 'reason' },
  RESUBMIT: { from: ['RETURNED_FOR_CORRECTION'], to: 'UPLOADED' },
};
export const documentStep = (from: DocumentStatus, a: DocumentAction) => step(DOCUMENT_MACHINE, from, a);
