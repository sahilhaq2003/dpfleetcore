/**
 * Links the billing spreadsheet (Job Bills) to the dispatch job:
 * - when a job is completed, its job bill is created from the dispatch details (or, if the driver
 *   already submitted one, its empty fields are filled);
 * - "Fill from dispatch" fills the missing details of existing job bills linked to a job.
 * Never overwrites what a person typed: only empty fields, or fields still holding the value
 * auto-fill wrote last time (tracked in the bill's audit log), are written.
 */
import { Prisma } from '@prisma/client';
import { ulid } from 'ulid';
import { prisma } from '../config/prisma.ts';
import { fieldsToWrite, jobBillFromJob, type DispatchJobForBill } from '../domain/billing/jobBillFromJob.ts';
import { FLEET_PARTNERS_KEY, normalizeFleetPartners } from '../domain/fleet/partners.ts';

const AUTO_ACTIONS = ['auto_created', 'auto_filled'];
const DATE_FIELDS = new Set(['billDate', 'supplierInvoiceDate', 'entryDate']);
const dayKey = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

/** The bill's current values in the same string form as the suggestions. */
function currentOf(bill: Prisma.BillReceiptGetPayload<object>): Record<string, string | null> {
  const s = (v: unknown) => (v === null || v === undefined ? null : String(v));
  return {
    billDate: dayKey(bill.billDate), customerName: bill.customerName, workTime: bill.workTime, workPlace: bill.workPlace,
    jobNumberRef: bill.jobNumberRef, productComment: bill.productComment, jobBillMode: bill.jobBillMode, billType: bill.billType,
    quantityUnit: bill.quantityUnit,
    quantityValue: bill.quantityValue === null ? null : String(Number(bill.quantityValue)),
    rate: bill.rate === null ? null : Number(bill.rate).toFixed(2),
    driverId: bill.driverId, vehicleId: bill.vehicleId, supplierName: bill.supplierName, vendor: bill.vendor,
    supplierInvoiceNumber: bill.supplierInvoiceNumber, supplierInvoiceDate: dayKey(bill.supplierInvoiceDate),
    entryDate: dayKey(bill.entryDate), partnerName: s(bill.partnerName),
  };
}

function toData(fields: Record<string, string>): Prisma.BillReceiptUncheckedUpdateInput {
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) data[k] = DATE_FIELDS.has(k) ? new Date(`${v}T00:00:00.000Z`) : v;
  return data as Prisma.BillReceiptUncheckedUpdateInput;
}

/** Everything the suggestion needs about one job. */
async function suggestionFor(companyId: string, jobId: string) {
  const job = await prisma.job.findFirst({ where: { id: jobId, companyId }, include: { client: { select: { name: true } } } });
  if (!job) return null;
  const [driver, truck, partnersRow] = await Promise.all([
    job.assignedDriverId ? prisma.driver.findFirst({ where: { id: job.assignedDriverId, companyId }, select: { fullName: true } }) : null,
    job.assignedVehicleId ? prisma.truck.findFirst({ where: { id: job.assignedVehicleId, companyId }, select: { ownershipType: true, businessPartnerName: true } }) : null,
    prisma.appSetting.findUnique({ where: { companyId_key: { companyId, key: FLEET_PARTNERS_KEY } } }),
  ]);
  const clientName = job.clientNameSnapshot?.trim() || job.client?.name?.trim() || null;
  const previous = clientName
    ? await prisma.billReceipt.findMany({
        where: { companyId, receiptCategory: 'job', customerName: clientName, rate: { not: null }, status: { not: 'rejected' } },
        select: { customerName: true, jobBillMode: true, billType: true, rate: true, billDate: true },
        orderBy: { billDate: 'desc' },
        take: 20,
      })
    : [];
  const input: DispatchJobForBill = {
    jobNumber: job.jobNumber, clientReference: job.clientReference, clientName,
    serviceDate: dayKey(job.serviceDate)!, startTime: job.startTime, endTime: job.endTime, location: job.location,
    materialText: job.materialText, jobType: job.jobType, billingMethod: job.billingMethod,
    workHours: job.workHours === null ? null : String(job.workHours), agreedRate: job.agreedRate === null ? null : String(job.agreedRate),
    assignedDriverId: job.assignedDriverId, assignedVehicleId: job.assignedVehicleId,
  };
  return {
    job,
    suggested: jobBillFromJob({
      job: input,
      driverName: driver?.fullName,
      truck,
      partners: normalizeFleetPartners(partnersRow?.value),
      previousRates: previous.map((p) => ({ customerName: p.customerName, mode: p.jobBillMode || p.billType, rate: p.rate === null ? null : String(p.rate), billDate: dayKey(p.billDate)! })),
    }),
  };
}

/** Fill one existing bill from its job. Returns the fields written (empty object = nothing to do). */
async function fillBill(bill: Prisma.BillReceiptGetPayload<object>, suggested: Record<string, string | null>, userId: string) {
  const lastAutoLog = await prisma.billAuditLog.findFirst({
    where: { billReceiptId: bill.id, action: { in: AUTO_ACTIONS } },
    orderBy: { createdAt: 'desc' },
    select: { newValues: true },
  });
  const lastAuto = (lastAutoLog?.newValues ?? {}) as Record<string, string | null>;
  // Partner work is billed under the partner: never switch it to our driver / truck.
  const allowed = bill.partnerName ? Object.fromEntries(Object.entries(suggested).filter(([k]) => !['driverId', 'vehicleId', 'supplierName', 'vendor', 'supplierInvoiceNumber'].includes(k))) : suggested;
  const write = fieldsToWrite(currentOf(bill), allowed, lastAuto);
  if (!Object.keys(write).length) return write;
  await prisma.$transaction([
    prisma.billReceipt.update({ where: { id: bill.id }, data: toData(write) }),
    prisma.billAuditLog.create({ data: { id: ulid(), billReceiptId: bill.id, userId, action: 'auto_filled', oldValues: currentOf(bill) as Prisma.InputJsonValue, newValues: { ...lastAuto, ...write } as Prisma.InputJsonValue, reason: 'Filled from the dispatch job' } }),
  ]);
  return write;
}

/**
 * Job completed: create its job bill from the dispatch details, or fill the empty fields of the
 * bill(s) already submitted for it. Best effort — callers must not fail the status change on error.
 */
export async function syncJobBillOnCompletion(companyId: string, jobId: string, userId: string): Promise<{ created: boolean; filled: number }> {
  const s = await suggestionFor(companyId, jobId);
  if (!s) return { created: false, filled: 0 };
  const bills = await prisma.billReceipt.findMany({ where: { companyId, jobId, receiptCategory: 'job' } });
  if (bills.length === 0) {
    const values = Object.fromEntries(Object.entries(s.suggested).filter(([, v]) => v !== null)) as Record<string, string>;
    const today = new Date().toISOString().slice(0, 10);
    const bill = await prisma.billReceipt.create({
      data: {
        id: ulid(), companyId, jobId, receiptCategory: 'job', status: 'submitted', uploadedById: userId,
        billType: values.billType ?? 'by_hour', billDate: new Date(`${values.billDate}T00:00:00.000Z`),
        ...(toData(Object.fromEntries(Object.entries({ ...values, entryDate: today }).filter(([k]) => !['billType', 'billDate'].includes(k)))) as object),
        notes: 'Created automatically from the dispatch job when it was completed.',
      },
    });
    await prisma.billAuditLog.create({ data: { id: ulid(), billReceiptId: bill.id, userId, action: 'auto_created', newValues: values as Prisma.InputJsonValue, reason: 'Job completed — created from the dispatch job' } });
    return { created: true, filled: 0 };
  }
  let filled = 0;
  for (const bill of bills) if (Object.keys(await fillBill(bill, s.suggested, userId)).length) filled++;
  return { created: false, filled };
}

/**
 * The driver (or dispatch) undid "completed": the job's existing billing row stays the same record —
 * no new row. The worked hours that auto-fill wrote are cleared (the job's hours were reset); when
 * the job is completed again the same row is refilled with the new hours. Values a person typed are kept.
 */
export async function syncJobBillOnReopen(companyId: string, jobId: string, userId: string): Promise<{ updated: number }> {
  const bills = await prisma.billReceipt.findMany({ where: { companyId, jobId, receiptCategory: 'job' } });
  let updated = 0;
  for (const bill of bills) {
    const lastAutoLog = await prisma.billAuditLog.findFirst({
      where: { billReceiptId: bill.id, action: { in: AUTO_ACTIONS } },
      orderBy: { createdAt: 'desc' },
      select: { newValues: true },
    });
    const lastAuto = (lastAutoLog?.newValues ?? {}) as Record<string, string | null>;
    const current = currentOf(bill);
    // Only the hours depend on completing the job; clear them if they're still the auto-filled value.
    if (!lastAuto.quantityValue || current.quantityValue !== lastAuto.quantityValue) continue;
    await prisma.$transaction([
      prisma.billReceipt.update({ where: { id: bill.id }, data: { quantityValue: null } }),
      prisma.billAuditLog.create({
        data: {
          id: ulid(), billReceiptId: bill.id, userId, action: 'auto_filled',
          oldValues: current as Prisma.InputJsonValue,
          newValues: { ...lastAuto, quantityValue: null } as Prisma.InputJsonValue,
          reason: 'Job completion undone — hours cleared until the job is completed again',
        },
      }),
    ]);
    updated++;
  }
  return { updated };
}

/** "Fill from dispatch": fill the missing details of job bills linked to a job (optionally only some). */
export async function fillJobBillsFromDispatch(
  companyId: string,
  userId: string,
  billIds?: string[],
  jobIds?: string[],
): Promise<{ checked: number; filled: number; linked: number; created: number }> {
  const jobScope = jobIds?.length ? { jobId: { in: jobIds } } : {};
  // Connect bills not linked to a job yet: exact job number (or client reference) matching exactly one job.
  let linked = 0;
  const unlinked = await prisma.billReceipt.findMany({
    where: { companyId, receiptCategory: 'job', jobId: null, jobNumberRef: { not: null }, ...(billIds?.length ? { id: { in: billIds } } : {}) },
    select: { id: true, jobNumberRef: true },
    take: 2000,
  });
  for (const b of unlinked) {
    const ref = b.jobNumberRef!.trim();
    if (!ref) continue;
    const jobs = await prisma.job.findMany({
      where: { companyId, deletedAt: null, ...(jobIds?.length ? { id: { in: jobIds } } : {}), OR: [{ jobNumber: ref }, { clientReference: ref }] },
      select: { id: true },
      take: 2,
    });
    if (jobs.length === 1) {
      await prisma.billReceipt.update({ where: { id: b.id }, data: { jobId: jobs[0]!.id } });
      linked++;
    }
  }

  // Older completed dispatches predate completion auto-fill. Create their missing spreadsheet rows
  // when this command runs, but never create unrelated rows for an explicit bill-only selection.
  let created = 0;
  if (!billIds?.length) {
    const completedJobs = await prisma.job.findMany({
      where: {
        companyId,
        deletedAt: null,
        status: { in: ['COMPLETED', 'APPROVED', 'CLOSED'] },
        ...(jobIds?.length ? { id: { in: jobIds } } : {}),
      },
      select: { id: true },
      orderBy: [{ serviceDate: 'desc' }, { createdAt: 'desc' }],
      take: 2000,
    });
    if (completedJobs.length) {
      const existing = await prisma.billReceipt.findMany({
        where: { companyId, receiptCategory: 'job', jobId: { in: completedJobs.map((job) => job.id) } },
        select: { jobId: true },
      });
      const billed = new Set(existing.map((bill) => bill.jobId).filter((value): value is string => Boolean(value)));
      for (const job of completedJobs) {
        if (billed.has(job.id)) continue;
        const result = await syncJobBillOnCompletion(companyId, job.id, userId);
        if (result.created) created++;
      }
    }
  }

  const bills = await prisma.billReceipt.findMany({
    where: { companyId, receiptCategory: 'job', jobId: { not: null }, ...jobScope, ...(billIds?.length ? { id: { in: billIds } } : {}) },
    take: 2000,
  });
  const cache = new Map<string, Awaited<ReturnType<typeof suggestionFor>>>();
  let filled = 0;
  for (const bill of bills) {
    if (!cache.has(bill.jobId!)) cache.set(bill.jobId!, await suggestionFor(companyId, bill.jobId!));
    const s = cache.get(bill.jobId!);
    if (!s) continue;
    if (Object.keys(await fillBill(bill, s.suggested, userId)).length) filled++;
  }
  return { checked: bills.length, filled, linked, created };
}

/**
 * A bill posted for a job that already has the auto-created bill (no document yet): returns that
 * bill's id so the new details are merged into it instead of adding a duplicate row.
 */
export async function autoBillToMerge(companyId: string, jobId: string): Promise<string | null> {
  const bills = await prisma.billReceipt.findMany({ where: { companyId, jobId, receiptCategory: 'job', filePath: null }, select: { id: true } });
  if (!bills.length) return null;
  const auto = await prisma.billAuditLog.findFirst({
    where: { billReceiptId: { in: bills.map((b) => b.id) }, action: 'auto_created' },
    orderBy: { createdAt: 'desc' },
    select: { billReceiptId: true },
  });
  if (!auto) return null;
  // Only while nobody but auto-fill has touched it.
  const touched = await prisma.billAuditLog.count({ where: { billReceiptId: auto.billReceiptId, action: { notIn: AUTO_ACTIONS } } });
  return touched ? null : auto.billReceiptId;
}
