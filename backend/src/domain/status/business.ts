export type ClientRequestStatus = 'new' | 'reviewed' | 'converted' | 'closed';
export type BillStatus = 'submitted' | 'approved' | 'rejected';
export type WeeklyTimesheetStatus = 'draft' | 'submitted' | 'under_review' | 'adjusted' | 'approved' | 'rejected' | 'paid' | 'closed';

const REQUEST_NEXT: Readonly<Record<ClientRequestStatus, readonly ClientRequestStatus[]>> = {
  new: ['reviewed'], reviewed: ['converted', 'closed'], converted: ['closed'], closed: [],
};
const BILL_NEXT: Readonly<Record<BillStatus, readonly BillStatus[]>> = {
  submitted: ['approved', 'rejected'], approved: [], rejected: [],
};
const WEEK_NEXT: Readonly<Record<WeeklyTimesheetStatus, readonly WeeklyTimesheetStatus[]>> = {
  draft: ['submitted'], submitted: ['under_review'], under_review: ['adjusted', 'approved', 'rejected'],
  adjusted: ['approved', 'rejected'], approved: ['paid'], rejected: ['draft', 'submitted'], paid: ['closed'], closed: [],
};

export function canTransitionRequest(from: ClientRequestStatus, to: ClientRequestStatus): boolean { return REQUEST_NEXT[from].includes(to); }
export function canTransitionBill(from: BillStatus, to: BillStatus, hasOverride = false, reason?: string | null): boolean {
  return BILL_NEXT[from].includes(to) || (hasOverride && Boolean(reason?.trim()));
}
export function canTransitionWeek(from: WeeklyTimesheetStatus, to: WeeklyTimesheetStatus, hasOverride = false, reason?: string | null): boolean {
  return WEEK_NEXT[from].includes(to) || (hasOverride && Boolean(reason?.trim()));
}
export function financialPeriodLocked(status: WeeklyTimesheetStatus): boolean {
  return ['under_review', 'adjusted', 'approved', 'paid', 'closed'].includes(status);
}
export function weeklyEditableByDriver(status: WeeklyTimesheetStatus): boolean {
  // Draft, submitted (until the office starts reviewing) and rejected (to correct and resubmit).
  return status === 'draft' || status === 'submitted' || status === 'rejected';
}
