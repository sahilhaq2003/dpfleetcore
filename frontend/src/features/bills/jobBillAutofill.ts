import { findPartner, type FleetPartnersSetting } from '../../shared/fleet/partners.ts';

/**
 * Auto-fill for the Job Bills form (manual workbook fields). Suggestions only: the page applies a
 * suggestion to a field that is empty or still holds the previous suggestion, so anything the user
 * typed is never overwritten — and every field stays editable.
 */

export interface AutofillJob {
  jobNumber: string;
  clientNameSnapshot?: string | null;
  client?: { name?: string | null } | null;
  startTime?: string | null;
  endTime?: string | null;
  location?: string | null;
  jobType?: string | null;
  /** Product / material entered at dispatch. */
  materialText?: string | null;
  assignedDriverId?: string | null;
  assignedVehicleId?: string | null;
  agreedRate?: string | number | null;
  workHours?: string | number | null;
}

export interface AutofillBill {
  customerName?: string | null;
  jobBillMode?: string | null;
  billType: string;
  rate?: string | null;
  billDate: string;
  createdAt: string;
}

const norm = (s: string | null | undefined) =>
  (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

function money(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n.toFixed(2) : null;
}

function quantity(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? String(Number(n.toFixed(3))) : null;
}

/** Workbook convention for work done by a driver: "DRIVER - NAME". */
export function supplierForDriver(fullName: string | null | undefined): string | null {
  const name = fullName?.trim();
  return name ? `DRIVER - ${name.toUpperCase()}` : null;
}

/**
 * SUPPLIER = who did the work. A partner's truck (Abdul, Elie…) is billed under the partner;
 * a company truck under its driver ("DRIVER - NAME").
 */
export function supplierFor(opts: {
  truck?: { ownershipType?: string | null; businessPartnerName?: string | null } | null;
  driverName?: string | null;
  /** The company's fleet-partner setting; without it (all companies but FMJ) it's always the driver. */
  partners?: FleetPartnersSetting | null;
}): string | null {
  const partner = opts.truck?.ownershipType === 'PARTNER' ? findPartner(opts.partners, opts.truck.businessPartnerName)?.name : undefined;
  return partner || supplierForDriver(opts.driverName);
}

/** INVOICE DATE: the last day of the bill's month ("2026-02-10" → "2026-02-28"). */
export function endOfMonth(date: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(date ?? '');
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (month < 1 || month > 12) return null;
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${m[1]}-${m[2]}-${String(lastDay).padStart(2, '0')}`;
}

/**
 * INVOICE NO.: "DRIVER" when the work is billed under a driver. A partner's truck has the
 * partner's own invoice number, so it gets '' (clears a previous auto "DRIVER"); nobody yet → null.
 */
export function invoiceNumberFor(supplier: string | null, driverName: string | null | undefined): string | null {
  if (!supplier) return null;
  return supplier === supplierForDriver(driverName) ? 'DRIVER' : '';
}

/** Fields that come straight from the selected job. */
export function suggestFromJob(job: AutofillJob, mode: string): Record<string, string | null> {
  return {
    customerName: job.clientNameSnapshot?.trim() || job.client?.name?.trim() || null,
    workTime: job.startTime && job.endTime ? `${job.startTime} - ${job.endTime}` : null,
    workPlace: job.location?.trim() || null,
    jobNumberRef: job.jobNumber || null,
    // PRODUIT: the product entered at dispatch; older jobs without one fall back to the job type.
    productComment: job.materialText?.trim() || job.jobType?.trim() || null,
    driverId: job.assignedDriverId || null,
    vehicleId: job.assignedVehicleId || null,
    quantityValue: mode === 'by_hour' ? quantity(job.workHours) : null,
  };
}

/**
 * Taux/H: the job's agreed rate when there is one, otherwise the rate on the most recent bill
 * for the same client and billing mode (how the workbook is filled in practice).
 */
export function suggestRate(opts: { job?: AutofillJob | null; customer: string; mode: string; bills: readonly AutofillBill[] }): string | null {
  const agreed = money(opts.job?.agreedRate);
  if (agreed) return agreed;
  const customer = norm(opts.customer);
  if (!customer) return null;
  const previous = opts.bills
    .filter((b) => norm(b.customerName) === customer && (b.jobBillMode || b.billType) === opts.mode && money(b.rate))
    .sort((a, b) => b.billDate.localeCompare(a.billDate) || b.createdAt.localeCompare(a.createdAt))[0];
  return previous ? money(previous.rate) : null;
}

/**
 * Apply suggestions to a form. A field is filled only if it is empty or still equals what was
 * auto-filled before (`auto` tracks those values and is updated in place).
 */
export function applySuggestions<T extends Record<string, unknown>>(
  form: T,
  suggestions: Record<string, string | null>,
  auto: Record<string, string>,
): T {
  const next: Record<string, unknown> = { ...form };
  for (const [key, value] of Object.entries(suggestions)) {
    if (value === null || !(key in next)) continue;
    const current = String(next[key] ?? '');
    if (current === '' || current === auto[key]) {
      next[key] = value;
      auto[key] = value;
    }
  }
  return next as T;
}
