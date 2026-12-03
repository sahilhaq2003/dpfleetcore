import { env } from '../config/env.ts';
import { prisma } from '../config/prisma.ts';
import { sendJobAssignedEmail } from './email.ts';

export type JobEmailResult =
  | { sent: true; to: string }
  | { sent: false; reason: 'NO_DRIVER' | 'NO_EMAIL' | 'EMAIL_OPT_OUT' | 'SMTP_NOT_CONFIGURED' | 'SEND_FAILED' | 'NOT_FOUND'; to?: string };

/**
 * Email a job to its assigned driver, including the client's pasted dispatch message verbatim.
 * Address: the driver's login email, else the email on the driver profile. Skipped when the driver
 * switched email notifications off. Tenant-scoped by companyId.
 */
export async function emailJobToDriver(companyId: string, jobId: string, opts: { reassigned?: boolean } = {}): Promise<JobEmailResult> {
  const job = await prisma.job.findFirst({ where: { id: jobId, companyId } });
  if (!job) return { sent: false, reason: 'NOT_FOUND' };
  if (!job.assignedDriverId) return { sent: false, reason: 'NO_DRIVER' };
  const [driver, company, truck] = await Promise.all([
    prisma.driver.findFirst({
      where: { id: job.assignedDriverId, companyId },
      select: { fullName: true, email: true, user: { select: { email: true, preferences: { select: { locale: true, notifyEmail: true } } } } },
    }),
    prisma.company.findUnique({ where: { id: companyId }, select: { legalName: true, tradingName: true, defaultLanguage: true } }),
    job.assignedVehicleId ? prisma.truck.findFirst({ where: { id: job.assignedVehicleId, companyId }, select: { unitNumber: true, plate: true } }) : null,
  ]);
  if (!driver) return { sent: false, reason: 'NO_DRIVER' };
  const to = driver.user?.email?.trim() || driver.email?.trim();
  if (!to) return { sent: false, reason: 'NO_EMAIL' };
  if (driver.user?.preferences && driver.user.preferences.notifyEmail === false) return { sent: false, reason: 'EMAIL_OPT_OUT', to };
  if (!env.SMTP_HOST) return { sent: false, reason: 'SMTP_NOT_CONFIGURED', to };

  const locale = (driver.user?.preferences?.locale ?? company?.defaultLanguage) === 'en_CA' ? 'en' : 'fr';
  const sent = await sendJobAssignedEmail({
    to,
    locale,
    driverName: driver.fullName,
    companyName: company?.tradingName || company?.legalName || 'DP FleetCore',
    reassigned: opts.reassigned,
    job: {
      jobNumber: job.jobNumber,
      title: job.title,
      serviceDate: job.serviceDate.toISOString().slice(0, 10),
      startTime: job.startTime,
      endTime: job.endTime,
      clientName: job.clientNameSnapshot,
      location: job.location,
      pickupLocation: job.pickupLocation,
      dumpLocation: job.dumpLocation,
      truck: truck ? `${truck.unitNumber} (${truck.plate})` : null,
      instructions: job.instructions,
      googleMapsUrl: job.googleMapsUrl,
    },
    clientMessage: job.originalSms,
    clientMessageTranslated: job.sourceMessageTranslated,
  });
  return sent ? { sent: true, to } : { sent: false, reason: 'SEND_FAILED', to };
}
