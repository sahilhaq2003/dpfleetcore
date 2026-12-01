import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../../src/app.ts';
import { prisma } from '../../src/config/prisma.ts';
import { purgeExpiredDeletedJobs } from '../../src/services/jobRecycleBin.ts';

/**
 * End-to-end operational flows for the DP FleetCore UPDATES (U-01..U-17) and the job recycle bin.
 * Runs against the real API + MySQL on a brand-new isolated tenant created through public onboarding.
 */
const app = createApp();
const runId = Date.now().toString(36);
const today = new Date().toISOString().slice(0, 10);
const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

let owner = '';
let driverToken = '';
let clientId = '';
let driverId = '';
let truck12Id = '';
let semiId = '';
let overnightJobId = '';
let semiJobId = '';
let billId = '';

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
async function jobById(jobId: string) {
  const res = await request(app).get('/api/v1/jobs').set(auth(owner));
  assert.equal(res.status, 200);
  return res.body.items.find((j: { id: string }) => j.id === jobId);
}
async function move(jobId: string, status: string, token = driverToken) {
  const job = await jobById(jobId);
  return request(app).post(`/api/v1/jobs/${jobId}/status`).set(auth(token)).send({ status, lockVersion: job.lockVersion });
}

describe('Operational flows (U-01..U-17 + recycle bin) — MySQL', () => {
  after(async () => { await prisma.$disconnect(); });

  test('00. Onboard a fresh tenant and create master data', async () => {
    const apply = await request(app).post('/api/v1/public/company-applications').send({
      legalName: `Flow Test Transport ${runId}`, country: 'CA', provinceOrState: 'QC', city: 'Montréal',
      companyEmail: `info-${runId}@flows.test`, companyPhone: '+15145550111',
      fleetInformation: { trucks: 2, drivers: 1, officeStaff: 1, locations: 1 },
      proposedOwnerFirstName: 'Flow', proposedOwnerLastName: 'Owner', proposedOwnerEmail: `owner-${runId}@flows.test`,
      proposedOwnerPhone: '+15145550112', preferredLanguage: 'en-CA', consentAccepted: true,
    });
    assert.equal(apply.status, 201);
    assert.equal((await request(app).post('/api/v1/public/company-applications/verify-email').send({ token: apply.body.devVerificationToken })).status, 200);
    const sa = await request(app).post('/api/v1/auth/login').send({ email: 'superadmin@veloce.local', password: process.env.PLATFORM_ADMIN_PASSWORD ?? 'VeloceAdmin2026!' });
    assert.equal(sa.status, 200);
    const list = await request(app).get(`/api/v1/platform/applications?q=${encodeURIComponent(apply.body.applicationReference)}`).set(auth(sa.body.accessToken));
    const approve = await request(app).post(`/api/v1/platform/applications/${list.body.items[0].id}/approve`).set(auth(sa.body.accessToken));
    assert.equal(approve.status, 201);
    const act = await request(app).post('/api/v1/auth/activate-invitation').send({ token: approve.body.activationToken, password: 'FlowOwnerPass2026!', preferredLanguage: 'en-CA', acceptTerms: true });
    assert.equal(act.status, 200);
    owner = act.body.accessToken;
    assert.ok(act.body.user.abilities.includes('delete_jobs'), 'company owner must be able to delete jobs');

    const client = await request(app).post('/api/v1/clients').set(auth(owner)).send({ name: `Roxboro ${runId}`, billingNotes: 'Net 30' });
    assert.equal(client.status, 201);
    clientId = client.body.id;

    const types = await prisma.equipmentType.findMany({ select: { id: true, code: true } });
    const typeId = (code: string) => types.find((t) => t.code === code)!.id;
    const t12 = await request(app).post('/api/v1/trucks').set(auth(owner)).send({ unitNumber: `T12-${runId}`, plate: `A${runId}`.slice(0, 8), equipmentTypeId: typeId('12R') });
    const tSemi = await request(app).post('/api/v1/trucks').set(auth(owner)).send({ unitNumber: `SEMI-${runId}`, plate: `B${runId}`.slice(0, 8), equipmentTypeId: typeId('SEMI_3SS') });
    assert.equal(t12.status, 201);
    assert.equal(tSemi.status, 201);
    truck12Id = t12.body.id;
    semiId = tSemi.body.id;

    const driverEmail = `driver-${runId}@flows.test`;
    const drv = await request(app).post('/api/v1/drivers').set(auth(owner)).send({ fullName: 'Dulan Flow', email: driverEmail, password: 'DriverPass2026!' });
    assert.equal(drv.status, 201);
    driverId = drv.body.id;
    const dl = await request(app).post('/api/v1/auth/login').send({ email: driverEmail, password: 'DriverPass2026!' });
    assert.equal(dl.status, 200);
    driverToken = dl.body.accessToken;
  });

  test('U-01 overnight job (20:00 → 05:00 next day) is accepted; equal times rejected', async () => {
    const base = { clientId, jobType: 'Excavation', jobDate: today, location: '265 Rue Authier, Montréal', billingMethod: 'by_hour' };
    const bad = await request(app).post('/api/v1/jobs').set(auth(owner)).send({ ...base, startTime: '20:00', endTime: '20:00' });
    assert.equal(bad.status, 400);
    const res = await request(app).post('/api/v1/jobs').set(auth(owner)).send({ ...base, startTime: '20:00', endTime: '05:00', assignedDriverId: driverId, assignedVehicleId: truck12Id });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    overnightJobId = res.body.id;
  });

  test('U-02 truck type comes from the vehicle; semi accepts 3 Axle / 4 Axle / Flow Boy', async () => {
    const job = await jobById(overnightJobId);
    assert.equal(job.truckType, '12-wheeler');
    const res = await request(app).post('/api/v1/jobs').set(auth(owner)).send({
      clientId, jobType: 'Transport', jobDate: tomorrow, startTime: '08:00', endTime: '12:00', location: 'Laval',
      billingMethod: 'by_hour', assignedVehicleId: semiId, truckType: 'Semi 4 Axle',
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    semiJobId = res.body.id;
    assert.equal((await jobById(semiJobId)).truckType, 'Semi 4 Axle');
  });

  test('Dispatch conflict: same driver in an overlapping window is rejected', async () => {
    const res = await request(app).post('/api/v1/jobs').set(auth(owner)).send({
      clientId, jobType: 'Excavation', jobDate: today, startTime: '22:00', endTime: '23:00', location: 'Montréal',
      billingMethod: 'by_hour', assignedDriverId: driverId,
    });
    assert.equal(res.status, 409);
  });

  test('U-04 driver flow with repeatable Break / Resume; break time recorded', async () => {
    for (const status of ['en_route', 'working', 'on_break', 'working', 'on_break', 'working']) {
      const res = await move(overnightJobId, status);
      assert.equal(res.status, 200, `${status}: ${JSON.stringify(res.body)}`);
    }
    const blocked = await move(overnightJobId, 'completed', owner);
    assert.notEqual(blocked.status, 200, 'staff must not complete a driver-owned job');
    const done = await move(overnightJobId, 'completed');
    assert.equal(done.status, 200, JSON.stringify(done.body));
    const job = await jobById(overnightJobId);
    assert.equal(job.status, 'completed');
    assert.notEqual(job.breakHours, null);
  });

  test('U-05 driver bill: submit, edit, admin sees driver/job and the edited flag', async () => {
    const res = await request(app).post('/api/v1/bills').set(auth(driverToken)).send({
      receiptCategory: 'job', billType: 'by_hour', jobBillMode: 'by_hour', jobId: overnightJobId,
      billDate: today, billNumber: '1042', quantityValue: '8.5', quantityUnit: 'hours',
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    billId = res.body.id;
    const up = await request(app).post(`/api/v1/bills/${billId}/upload`).set(auth(driverToken))
      .attach('file', PNG_1PX, { filename: 'bill.png', contentType: 'image/png' });
    assert.ok([200, 201].includes(up.status), JSON.stringify(up.body));
    const edit = await request(app).patch(`/api/v1/bills/${billId}`).set(auth(driverToken)).send({ billNumber: '1043' });
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    const list = await request(app).get('/api/v1/bills?category=job').set(auth(owner));
    assert.equal(list.status, 200);
    const bill = list.body.items.find((b: { id: string }) => b.id === billId);
    assert.ok(bill, 'admin sees the driver bill');
    assert.equal(bill.driver?.fullName, 'Dulan Flow');
    assert.equal(bill.jobId, overnightJobId);
    assert.equal(bill.wasEdited, true);
    const filtered = await request(app).get(`/api/v1/bills?driverId=${driverId}`).set(auth(owner));
    assert.ok(filtered.body.items.every((b: { driverId: string }) => b.driverId === driverId));
  });

  test('U-10 sidebar counts include recent bills', async () => {
    const res = await request(app).get('/api/v1/reports/overview').set(auth(owner));
    assert.equal(res.status, 200);
    assert.ok(res.body.recentBills.job >= 1);
  });

  test('U-07 weekly timesheet: build, attach paper proof, submit', async () => {
    const built = await request(app).post('/api/v1/weekly-timesheets/build').set(auth(owner)).send({ driverId, date: today });
    assert.ok([200, 201].includes(built.status), JSON.stringify(built.body));
    const sheets = await request(app).get(`/api/v1/weekly-timesheets?driverId=${driverId}`).set(auth(owner));
    const sheet = sheets.body.items[0];
    assert.ok(sheet);
    const proof = await request(app).post(`/api/v1/weekly-timesheets/${sheet.id}/proof`).set(auth(driverToken))
      .attach('file', PNG_1PX, { filename: 'paper-sheet.png', contentType: 'image/png' });
    assert.ok([200, 201].includes(proof.status), JSON.stringify(proof.body));
    const after = await request(app).get(`/api/v1/weekly-timesheets?driverId=${driverId}`).set(auth(owner));
    assert.ok(after.body.items[0].proofDocuments.length >= 1);
  });

  test('U-12 / U-13 maintenance "Other" needs a description and blocks the truck', async () => {
    const start = new Date(Date.now() - 3_600_000).toISOString();
    const end = new Date(Date.now() + 3 * 86_400_000).toISOString();
    const noDesc = await request(app).post('/api/v1/maintenance-records').set(auth(owner)).send({ vehicleId: semiId, serviceType: 'Other', serviceDate: today, unavailableStart: start, unavailableEnd: end });
    assert.equal(noDesc.status, 400);
    const ok = await request(app).post('/api/v1/maintenance-records').set(auth(owner)).send({ vehicleId: semiId, serviceType: 'Other', serviceDescription: 'Hitch weld', serviceDate: today, unavailableStart: start, unavailableEnd: end, cost: '450.00' });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    const trucks = await request(app).get('/api/v1/trucks').set(auth(owner));
    assert.equal(trucks.body.items.find((t: { id: string }) => t.id === semiId).status, 'IN_GARAGE');
    const blocked = await request(app).post('/api/v1/jobs').set(auth(owner)).send({
      clientId, jobType: 'Transport', jobDate: tomorrow, startTime: '14:00', endTime: '16:00', location: 'Laval', billingMethod: 'by_hour', assignedVehicleId: semiId,
    });
    assert.equal(blocked.status, 409);
  });

  test('U-14 client filters: jobs in date range and last job date', async () => {
    const res = await request(app).get(`/api/v1/clients?jobsFrom=${today}&jobsTo=${tomorrow}`).set(auth(owner));
    const client = res.body.items.find((c: { id: string }) => c.id === clientId);
    assert.ok(client.jobsInRange >= 2, JSON.stringify(client));
    assert.ok(client.lastJobDate);
  });

  test('U-16 documents are filed under a driver with a custom type', async () => {
    const up = await request(app).post('/api/v1/documents').set(auth(owner))
      .field('documentType', 'SAAQ_LICENCE').field('driverId', driverId)
      .attach('file', PNG_1PX, { filename: 'licence.png', contentType: 'image/png' });
    assert.ok([200, 201].includes(up.status), JSON.stringify(up.body));
    const docs = await request(app).get('/api/v1/documents').set(auth(owner));
    const doc = docs.body.items.find((d: { documentType: string }) => d.documentType === 'SAAQ_LICENCE');
    assert.equal(doc.driver?.fullName, 'Dulan Flow');
  });

  test('U-17 report includes period and every section', async () => {
    const res = await request(app).get(`/api/v1/reports/analytics?from=${today}&to=${tomorrow}`).set(auth(owner));
    assert.equal(res.status, 200);
    assert.equal(res.body.period.from, today);
    assert.ok(res.body.maintenanceDetails.some((m: { serviceType: string }) => m.serviceType === 'Other: Hitch weld'));
    assert.ok(Array.isArray(res.body.timesheetDetails));
    assert.ok(res.body.documentsByType.some((d: { documentType: string }) => d.documentType === 'SAAQ_LICENCE'));
    const past = await request(app).get('/api/v1/reports/analytics?from=2020-01-01&to=2020-01-31').set(auth(owner));
    assert.equal(past.status, 200);
    assert.equal(past.body.maintenanceDetails.length, 0, 'report period must filter maintenance');
    assert.equal(past.body.documentsByType.length, 0, 'report period must filter documents');
  });

  test('Recycle bin: delete → hidden → restore → permanent delete; driver blocked; 30-day purge', async () => {
    assert.equal((await request(app).delete(`/api/v1/jobs/${semiJobId}`).set(auth(driverToken)).send({})).status, 403);
    assert.equal((await request(app).get('/api/v1/jobs-recycle-bin').set(auth(driverToken))).status, 403);

    assert.equal((await request(app).delete(`/api/v1/jobs/${semiJobId}`).set(auth(owner)).send({ reason: 'duplicate' })).status, 204);
    assert.equal(await jobById(semiJobId), undefined, 'deleted job hidden from board');
    const bin = await request(app).get('/api/v1/jobs-recycle-bin').set(auth(owner));
    const binned = bin.body.items.find((j: { id: string }) => j.id === semiJobId);
    assert.equal(binned.daysLeft, 30);
    assert.equal(binned.deleteReason, 'duplicate');

    assert.equal((await request(app).post(`/api/v1/jobs/${semiJobId}/restore`).set(auth(owner))).status, 200);
    assert.ok(await jobById(semiJobId), 'restored job back on the board');

    await request(app).delete(`/api/v1/jobs/${semiJobId}`).set(auth(owner)).send({});
    assert.equal((await request(app).delete(`/api/v1/jobs/${semiJobId}/permanent`).set(auth(owner))).status, 204);
    assert.equal(await prisma.job.findUnique({ where: { id: semiJobId } }), null);

    const old = await request(app).post('/api/v1/jobs').set(auth(owner)).send({
      clientId, jobType: 'Excavation', jobDate: tomorrow, startTime: '06:00', endTime: '07:00', location: 'Montréal', billingMethod: 'by_hour',
    });
    assert.equal(old.status, 201);
    await prisma.job.update({ where: { id: old.body.id }, data: { deletedAt: new Date(Date.now() - 31 * 86_400_000) } });
    await purgeExpiredDeletedJobs();
    assert.equal(await prisma.job.findUnique({ where: { id: old.body.id } }), null, 'expired job purged');
  });
});
