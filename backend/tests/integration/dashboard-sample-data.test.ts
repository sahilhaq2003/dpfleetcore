import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../../src/app.ts';
import { prisma } from '../../src/config/prisma.ts';

/**
 * Whole-dashboard check on a fresh tenant: add sample data from Settings, use every page's API as the
 * company owner and as the sample driver, then remove the sample data and make sure real data survives.
 */
const app = createApp();
const runId = Date.now().toString(36);
const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

let owner = '';
let otherOwner = '';
let driverToken = '';
let driverEmail = '';
let realClientId = '';
let realTruckId = '';
let sampleDriverId = '';
let sampleTruckId = '';
let sampleClientId = '';

async function onboard(name: string): Promise<string> {
  const tag = name.toLowerCase().replaceAll(" ", "-");
  const apply = await request(app).post('/api/v1/public/company-applications').send({
    legalName: `${name} ${runId}`, country: 'CA', provinceOrState: 'QC', city: 'Montréal',
    companyEmail: `info-${tag}-${runId}@sample.test`, companyPhone: '+15145550111',
    fleetInformation: { trucks: 2, drivers: 1, officeStaff: 1, locations: 1 },
    proposedOwnerFirstName: 'Sample', proposedOwnerLastName: 'Owner', proposedOwnerEmail: `owner-${tag}-${runId}@sample.test`,
    proposedOwnerPhone: '+15145550112', preferredLanguage: 'en-CA', consentAccepted: true,
  });
  assert.equal(apply.status, 201, JSON.stringify(apply.body));
  await request(app).post('/api/v1/public/company-applications/verify-email').send({ token: apply.body.devVerificationToken });
  const sa = await request(app).post('/api/v1/auth/login').send({ email: 'superadmin@veloce.local', password: process.env.PLATFORM_ADMIN_PASSWORD ?? 'VeloceAdmin2026!' });
  const list = await request(app).get(`/api/v1/platform/applications?q=${encodeURIComponent(apply.body.applicationReference)}`).set(auth(sa.body.accessToken));
  const approve = await request(app).post(`/api/v1/platform/applications/${list.body.items[0].id}/approve`).set(auth(sa.body.accessToken));
  assert.equal(approve.status, 201, JSON.stringify(approve.body));
  const act = await request(app).post('/api/v1/auth/activate-invitation').send({ token: approve.body.activationToken, password: 'SampleOwnerPass2026!', preferredLanguage: 'en-CA', acceptTerms: true });
  assert.equal(act.status, 200, JSON.stringify(act.body));
  return act.body.accessToken as string;
}

describe('Dashboard with sample data — every page, then removal', () => {
  after(async () => { await prisma.$disconnect(); });

  test('00. onboard two tenants and add one real client + truck', async () => {
    owner = await onboard('Sample Fleet');
    otherOwner = await onboard('Other Fleet');
    const c = await request(app).post('/api/v1/clients').set(auth(owner)).send({ name: `Real Client ${runId}` });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    realClientId = c.body.id;
    const type = await prisma.equipmentType.findFirstOrThrow({ where: { active: true } });
    const t = await request(app).post('/api/v1/trucks').set(auth(owner)).send({ unitNumber: `R-${runId}`, plate: `R${runId}`.slice(0, 8), equipmentTypeId: type.id });
    assert.equal(t.status, 201, JSON.stringify(t.body));
    realTruckId = t.body.id;
  });

  test('01. sample data: status off → create → second create refused', async () => {
    const before = await request(app).get('/api/v1/sample-data').set(auth(owner));
    assert.equal(before.status, 200);
    assert.equal(before.body.present, false);
    const res = await request(app).post('/api/v1/sample-data').set(auth(owner));
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.present, true);
    assert.equal(res.body.counts.jobs, 8);
    assert.equal(res.body.counts.bills, 7);
    driverEmail = res.body.driverLogin.email;
    const login = await request(app).post('/api/v1/auth/login').send({ email: driverEmail, password: res.body.driverLogin.password });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    driverToken = login.body.accessToken;
    const again = await request(app).post('/api/v1/sample-data').set(auth(owner));
    assert.equal(again.status, 409);
    const other = await request(app).get('/api/v1/sample-data').set(auth(otherOwner));
    assert.equal(other.body.present, false, 'another company must not see this sample data');
  });

  test('02. every dashboard page loads for the owner (GET sweep)', async () => {
    const jobs = await request(app).get('/api/v1/jobs').set(auth(owner));
    const sampleJob = jobs.body.items.find((j: { jobNumber: string }) => j.jobNumber.startsWith('SMP-'));
    assert.ok(sampleJob, 'sample jobs listed');
    const drivers = await request(app).get('/api/v1/drivers').set(auth(owner));
    sampleDriverId = (drivers.body.items ?? drivers.body).find((d: { fullName: string }) => d.fullName.startsWith('SAMPLE'))?.id;
    const trucks = await request(app).get('/api/v1/trucks').set(auth(owner));
    sampleTruckId = (trucks.body.items ?? trucks.body).find((t: { unitNumber: string }) => t.unitNumber === 'SMP-01')?.id;
    const clients = await request(app).get('/api/v1/clients').set(auth(owner));
    sampleClientId = (clients.body.items ?? clients.body).find((c: { name: string }) => c.name.startsWith('SAMPLE'))?.id;
    assert.ok(sampleDriverId && sampleTruckId && sampleClientId, 'sample driver/truck/client listed');

    const today = new Date().toISOString().slice(0, 10);
    const paths = [
      '/api/v1/users/me', '/api/v1/dashboard', '/api/v1/master-data/summary', '/api/v1/jobs', '/api/v1/dispatch-board', '/api/v1/jobs-recycle-bin',
      `/api/v1/jobs/${sampleJob.id}/details`, `/api/v1/jobs/${sampleJob.id}/timeline`, '/api/v1/trucks', `/api/v1/trucks/${sampleTruckId}`,
      '/api/v1/drivers', '/api/v1/clients', '/api/v1/fleet/partners', '/api/v1/master-data/catalogues',
      '/api/v1/bills?category=job', '/api/v1/bills?category=gas', '/api/v1/bills?category=other', '/api/v1/bills/tax-settings',
      `/api/v1/bills/export.xlsx?from=2020-01-01&to=${today}`, '/api/v1/weekly-timesheets', '/api/v1/maintenance-records', '/api/v1/snow-operations',
      '/api/v1/client-requests', '/api/v1/documents', `/api/v1/documents?truckId=${sampleTruckId}`, '/api/v1/live-map',
      '/api/v1/reports/analytics', '/api/v1/reports/overview', '/api/v1/reports/export/jobs.csv', '/api/v1/reports/export/bills.csv',
      '/api/v1/app-settings', '/api/v1/company/profile', '/api/v1/company/preferences', '/api/v1/company/settings', '/api/v1/company/users',
      '/api/v1/company/onboarding', '/api/v1/job-types', '/api/v1/notifications', '/api/v1/notifications/preferences', '/api/v1/audit-logs',
      '/api/v1/users', '/api/v1/settings', '/api/v1/search?q=SAMPLE', '/api/v1/fuel', '/api/v1/expenses', '/api/v1/tickets', '/api/v1/timesheets',
      '/api/v1/maintenance/work-orders', '/api/v1/sample-data',
    ];
    const failures: string[] = [];
    for (const p of paths) {
      const res = await request(app).get(p).set(auth(owner));
      if (res.status !== 200) failures.push(`${p} → ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`);
    }
    assert.deepEqual(failures, []);

    const live = await request(app).get('/api/v1/live-map').set(auth(owner));
    assert.ok(JSON.stringify(live.body).includes('SAMPLE'), 'live map shows the sample drivers');
    const analytics = await request(app).get('/api/v1/reports/analytics').set(auth(owner));
    assert.ok(JSON.stringify(analytics.body).length > 50);
    const sheets = await request(app).get('/api/v1/weekly-timesheets').set(auth(owner));
    assert.ok(sheets.body.items.length >= 1, 'sample weekly timesheet listed');
  });

  test('03. owner CRUD on sample records (dispatch, bills, fleet, maintenance, requests)', async () => {
    const tomorrow = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const job = await request(app).post('/api/v1/jobs').set(auth(owner)).send({
      clientId: sampleClientId, jobType: 'Excavation', jobDate: tomorrow, startTime: '18:00', endTime: '20:00', location: 'Montréal',
      billingMethod: 'by_hour', assignedDriverId: sampleDriverId, assignedVehicleId: sampleTruckId, originalSms: 'Need a truck at 18h',
    });
    assert.equal(job.status, 201, JSON.stringify(job.body));
    const patch = await request(app).patch(`/api/v1/jobs/${job.body.id}`).set(auth(owner)).send({ instructions: 'Edited by test', lockVersion: job.body.lockVersion });
    assert.equal(patch.status, 200, JSON.stringify(patch.body));
    const del = await request(app).delete(`/api/v1/jobs/${job.body.id}`).set(auth(owner)).send({ reason: 'test' });
    assert.ok([200, 204].includes(del.status), JSON.stringify(del.body));
    const restore = await request(app).post(`/api/v1/jobs/${job.body.id}/restore`).set(auth(owner));
    assert.ok([200, 201].includes(restore.status), JSON.stringify(restore.body));

    const bills = await request(app).get('/api/v1/bills?category=job').set(auth(owner));
    const pending = bills.body.items.find((b: { status: string }) => b.status === 'submitted');
    const editBill = await request(app).patch(`/api/v1/bills/${pending.id}`).set(auth(owner)).send({ customerInvoiceNumber: 'FAC-TEST' });
    assert.equal(editBill.status, 200, JSON.stringify(editBill.body));
    const approve = await request(app).post(`/api/v1/bills/${pending.id}/approve`).set(auth(owner)).send({});
    assert.equal(approve.status, 200, JSON.stringify(approve.body));
    const gas = await request(app).post('/api/v1/bills').set(auth(owner)).send({ receiptCategory: 'gas', billType: 'gas', billDate: new Date().toISOString().slice(0, 10), vendor: 'Esso', amount: '50.00', litres: '30.000', driverId: sampleDriverId, vehicleId: sampleTruckId });
    assert.equal(gas.status, 201, JSON.stringify(gas.body));
    const up = await request(app).post(`/api/v1/bills/${gas.body.id}/upload`).set(auth(owner)).attach('file', PNG_1PX, { filename: 'gas.png', contentType: 'image/png' });
    assert.ok([200, 201].includes(up.status), JSON.stringify(up.body));

    const truck = await request(app).patch(`/api/v1/trucks/${sampleTruckId}`).set(auth(owner)).send({ notes: 'Edited sample truck' });
    assert.equal(truck.status, 200, JSON.stringify(truck.body));
    const doc = await request(app).post('/api/v1/documents').set(auth(owner)).field('truckId', sampleTruckId).field('documentType', 'TRUCK_REGISTRATION')
      .attach('file', PNG_1PX, { filename: 'reg.png', contentType: 'image/png' });
    assert.ok([200, 201].includes(doc.status), JSON.stringify(doc.body));

    const m = await request(app).post('/api/v1/maintenance-records').set(auth(owner)).send({ vehicleId: sampleTruckId, serviceType: 'Oil Change', serviceDate: tomorrow });
    assert.equal(m.status, 201, JSON.stringify(m.body));
    const reqs = await request(app).get('/api/v1/client-requests').set(auth(owner));
    const newReq = reqs.body.items.find((r: { status: string; companyName: string }) => r.status === 'new' && r.companyName.startsWith('SAMPLE'));
    assert.ok(newReq, 'sample client request listed');
    const xlsx = await request(app).get('/api/v1/bills/export.xlsx').set(auth(owner)).buffer(true);
    assert.equal(xlsx.status, 200);
  });

  test('04. sample driver uses the driver app', async () => {
    const me = await request(app).get('/api/v1/users/me').set(auth(driverToken));
    assert.equal(me.status, 200);
    const jobs = await request(app).get('/api/v1/jobs').set(auth(driverToken));
    assert.equal(jobs.status, 200);
    const assigned = jobs.body.items.find((j: { status: string }) => j.status === 'assigned');
    assert.ok(assigned, 'driver sees an assigned sample job');
    const accept = await request(app).post(`/api/v1/jobs/${assigned.id}/status`).set(auth(driverToken)).send({ status: 'accepted', lockVersion: assigned.lockVersion });
    assert.equal(accept.status, 200, JSON.stringify(accept.body));
    for (const p of ['/api/v1/bills', '/api/v1/weekly-timesheets', '/api/v1/notifications', '/api/v1/company/preferences']) {
      const res = await request(app).get(p).set(auth(driverToken));
      assert.equal(res.status, 200, `${p}: ${JSON.stringify(res.body)}`);
    }
    const sheets = await request(app).get('/api/v1/weekly-timesheets').set(auth(driverToken));
    const sheet = sheets.body.items[0];
    const line = sheet.days.find((day: { netWorkSec: number }) => day.netWorkSec === 0) ?? sheet.days[0];
    const edit = await request(app).patch(`/api/v1/weekly-timesheets/${sheet.id}/lines/${line.id}`).set(auth(driverToken)).send({ startTime: '07:00', endTime: '12:00', breakMinutes: 30 });
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    const submit = await request(app).post(`/api/v1/weekly-timesheets/${sheet.id}/submit`).set(auth(driverToken)).send({});
    assert.equal(submit.status, 200, JSON.stringify(submit.body));
    const ping = await request(app).post('/api/v1/live-map/ping').set(auth(driverToken)).send({ latitude: 45.5, longitude: -73.6 });
    assert.equal(ping.status, 201, JSON.stringify(ping.body));
    const forbidden = await request(app).get('/api/v1/sample-data').set(auth(driverToken));
    assert.equal(forbidden.status, 403, 'drivers cannot manage sample data');
  });

  test('05. remove sample data: everything sample is gone, real data stays', async () => {
    const status = await request(app).get('/api/v1/sample-data').set(auth(owner));
    assert.equal(status.body.present, true);
    const res = await request(app).delete('/api/v1/sample-data').set(auth(owner));
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const after = await request(app).get('/api/v1/sample-data').set(auth(owner));
    assert.equal(after.body.present, false);

    const text = async (p: string) => JSON.stringify((await request(app).get(p).set(auth(owner))).body);
    for (const p of ['/api/v1/jobs', '/api/v1/drivers', '/api/v1/trucks', '/api/v1/clients', '/api/v1/bills?category=job', '/api/v1/bills?category=gas', '/api/v1/bills?category=other', '/api/v1/maintenance-records', '/api/v1/snow-operations', '/api/v1/client-requests', '/api/v1/weekly-timesheets', '/api/v1/live-map', '/api/v1/jobs-recycle-bin']) {
      const body = await text(p);
      assert.ok(!body.includes('SAMPLE') && !body.includes('SMP-'), `${p} still shows sample data: ${body.slice(0, 300)}`);
    }
    assert.ok((await text('/api/v1/clients')).includes(realClientId), 'real client kept');
    assert.ok((await text('/api/v1/trucks')).includes(realTruckId), 'real truck kept');
    const login = await request(app).post('/api/v1/auth/login').send({ email: driverEmail, password: 'whatever-Wrong1!' });
    assert.notEqual(login.status, 200);
    assert.equal(await prisma.user.count({ where: { email: driverEmail } }), 0, 'sample driver login removed');
    const again = await request(app).delete('/api/v1/sample-data').set(auth(owner));
    assert.equal(again.status, 404);
    // Can be added again after removal.
    const re = await request(app).post('/api/v1/sample-data').set(auth(owner));
    assert.equal(re.status, 201, JSON.stringify(re.body));
    assert.equal((await request(app).delete('/api/v1/sample-data').set(auth(owner))).status, 200);
  });
});
