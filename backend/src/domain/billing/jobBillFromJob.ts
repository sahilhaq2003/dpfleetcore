/**
 * Job Bills (billing spreadsheet) row filled from the dispatch job when the job is completed.
 * Same conventions as the manual Job Bills form (frontend/features/bills/jobBillAutofill.ts):
 * - SUPPLIER: the partner for a partner-owned truck (fleet partners on), otherwise "DRIVER - NAME"
 * - INVOICE NO.: "DRIVER" when billed under the driver; INVOICE DATE: last day of the bill's month
 * - TIME "start - end", PLACE, JOB NUM., PRODUIT (material, else job type), mode from the job
 * - HEURES/VOYAGES: worked hours for by-hour jobs (trips / tonnes are counted on the ticket)
 * - TAUX/H: the job's agreed rate, else the latest rate for the same client and mode
 */
import { findPartner, type FleetPartnersSetting } from '../fleet/partners.ts';

export const JOB_BILL_MODES = ['by_hour', 'by_ton', 'voyage'] as const;
export type JobBillMode = (typeof JOB_BILL_MODES)[number];
const UNIT: Record<JobBillMode, string> = { by_hour: 'hours', by_ton: 'tons', voyage: 'voyages' };

export interface DispatchJobForBill {
  jobNumber: string;
  clientReference?: string | null;
  clientName?: string | null;
  serviceDate: string; // YYYY-MM-DD
  startTime?: string | null;
  endTime?: string | null;
  location?: string | null;
  materialText?: string | null;
  jobType?: string | null;
  billingMethod?: string | null;
  workHours?: string | number | null;
  agreedRate?: string | number | null;
  assignedDriverId?: string | null;
  assignedVehicleId?: string | null;
}

export interface PreviousRate {
  customerName: string | null;
  mode: string | null;
  rate: string | number | null;
  billDate: string;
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

export function modeOf(billingMethod: string | null | undefined): JobBillMode {
  return (JOB_BILL_MODES as readonly string[]).includes(billingMethod ?? '') ? (billingMethod as JobBillMode) : 'by_hour';
}

export function supplierForDriver(fullName: string | null | undefined): string | null {
  const name = fullName?.trim();
  return name ? `DRIVER - ${name.toUpperCase()}` : null;
}

export function endOfMonth(date: string): string | null {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(date);
  if (!m) return null;
  const last = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
  return `${m[1]}-${m[2]}-${String(last).padStart(2, '0')}`;
}

/** Bill fields (strings; dates as YYYY-MM-DD) suggested from the completed dispatch job. */
export function jobBillFromJob(opts: {
  job: DispatchJobForBill;
  driverName?: string | null;
  truck?: { ownershipType?: string | null; businessPartnerName?: string | null } | null;
  partners?: FleetPartnersSetting | null;
  previousRates?: readonly PreviousRate[];
}): Record<string, string | null> {
  const { job } = opts;
  const mode = modeOf(job.billingMethod);
  const customer = job.clientName?.trim() || null;
  const partner = opts.truck?.ownershipType === 'PARTNER' ? findPartner(opts.partners, opts.truck.businessPartnerName)?.name ?? null : null;
  const supplier = partner ?? supplierForDriver(opts.driverName);
  const rate = money(job.agreedRate) ?? (() => {
    const c = norm(customer);
    if (!c) return null;
    const prev = (opts.previousRates ?? [])
      .filter((b) => norm(b.customerName) === c && (b.mode || 'by_hour') === mode && money(b.rate))
      .sort((a, b) => b.billDate.localeCompare(a.billDate))[0];
    return prev ? money(prev.rate) : null;
  })();
  return {
    billDate: job.serviceDate,
    customerName: customer,
    workTime: job.startTime && job.endTime ? `${job.startTime} - ${job.endTime}` : job.startTime || null,
    workPlace: job.location?.trim() || null,
    // The internal dispatch number is unique per company and always identifies the exact job.
    // Client references can be reused across several dispatches, so they must not replace it.
    jobNumberRef: job.jobNumber,
    productComment: job.materialText?.trim() || job.jobType?.trim() || null,
    jobBillMode: mode,
    billType: mode,
    quantityUnit: UNIT[mode],
    quantityValue: mode === 'by_hour' ? quantity(job.workHours) : null,
    rate,
    driverId: job.assignedDriverId || null,
    vehicleId: job.assignedVehicleId || null,
    supplierName: supplier,
    vendor: supplier,
    supplierInvoiceNumber: supplier && !partner ? 'DRIVER' : null,
    supplierInvoiceDate: endOfMonth(job.serviceDate),
  };
}

/**
 * Which suggested values to write on an existing bill: a field is written only when it is empty
 * or still holds the value auto-fill wrote last time (`lastAuto`) — anything typed by a person is kept.
 */
export function fieldsToWrite(
  current: Record<string, string | null>,
  suggested: Record<string, string | null>,
  lastAuto: Record<string, string | null> = {},
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(suggested)) {
    if (value === null || value === undefined) continue;
    const now = current[key] ?? null;
    const empty = now === null || now === '';
    const stillAuto = lastAuto[key] !== undefined && lastAuto[key] !== null && now === lastAuto[key];
    if ((empty || stillAuto) && now !== value) out[key] = value;
  }
  return out;
}
