/**
 * Full workflow walkthrough (also used to build docs/DP-FleetCore-Workflow-Guide.pdf).
 * Drives the real UI end to end on a fresh company and screenshots every step:
 * request access → platform approval → activation → setup → dispatch → driver app → billing →
 * timesheets → maintenance/documents/map/reports → sample-data removal.
 * Any page crash, uncaught error, 5xx or broken step is collected and fails the run.
 *
 *   GUIDE_OUT=<folder> npx playwright test workflow-guide
 */
import fs from 'node:fs';
import { test, expect, type Page, type APIRequestContext } from '@playwright/test';

const OUT = process.env.GUIDE_OUT ?? 'test-results/workflow-guide';
const API = process.env.E2E_API ?? 'http://localhost:5000/api/v1';
const SUPER = { email: process.env.PLATFORM_EMAIL ?? 'superadmin@veloce.local', password: process.env.PLATFORM_ADMIN_PASSWORD ?? 'VeloceAdmin2026!' };
const run = Date.now().toString(36);
const OWNER = { email: `owner-${run}@guide.test`, password: 'GuideOwner2026!' };

// A broken step should fail in seconds (and be reported), not hang until the 15-minute test timeout.
test.use({ actionTimeout: 20_000, navigationTimeout: 30_000 });

type Shot ={ section: string; title: string; caption: string; file: string; mobile?: boolean };
const shots: Shot[] = [];
const problems: string[] = [];

function watch(page: Page, who: string) {
  page.on('pageerror', (e) => problems.push(`[${who}] page error: ${e.message}`));
  page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 500) problems.push(`[${who}] ${r.status()} ${r.request().method()} ${new URL(r.url()).pathname}`); });
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|WebSocket|sw\.js|manifest|geolocation/i.test(m.text())) problems.push(`[${who}] console: ${m.text().slice(0, 200)}`); });
}
async function shot(page: Page, section: string, title: string, caption: string, opts: { full?: boolean; mobile?: boolean } = {}) {
  await page.waitForTimeout(1200);
  const file = `${String(shots.length + 1).padStart(2, '0')}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.png`;
  await page.screenshot({ path: `${OUT}/${file}`, fullPage: opts.full ?? false });
  shots.push({ section, title, caption, file, mobile: opts.mobile });
}
async function step(name: string, fn: () => Promise<void>) {
  try { await fn(); } catch (e) { problems.push(`STEP FAILED — ${name}: ${(e as Error).message.split('\n')[0]}`); }
}
async function uiLogin(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.locator('input[type="email"]:visible').first().fill(email);
  await page.locator('input[type="password"]:visible').first().fill(password);
  await page.locator('button[type="submit"]:visible').first().click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 20_000 });
}
async function apiLogin(request: APIRequestContext, email: string, password: string) {
  const res = await request.post(`${API}/auth/login`, { data: { email, password } });
  return (await res.json()).accessToken as string;
}

test('workflow guide', async ({ browser, request }) => {
  test.setTimeout(15 * 60_000);
  fs.mkdirSync(OUT, { recursive: true });
  const admin = await browser.newContext({ viewport: { width: 1366, height: 820 } });
  const page = await admin.newPage();
  watch(page, 'admin');

  // ── 1. Public site & request access ─────────────────────────────────────
  let applicationRef = '';
  let verifyToken = '';
  await step('public pages', async () => {
    await page.goto('/');
    await shot(page, '1. Getting started', 'Public website', 'The public website explains DP FleetCore. Companies click “Request access” to apply.');
    await page.goto('/request-access');
    await shot(page, '1. Getting started', 'Request access form', 'The company fills in its details, fleet size and owner contact. The country list covers every country and is searchable.', { full: true });
  });
  await step('submit application', async () => {
    const res = await request.post(`${API}/public/company-applications`, { data: {
      legalName: `Demo Transport ${run}`, country: 'CA', provinceOrState: 'QC', city: 'Montréal', companyEmail: `office-${run}@guide.test`,
      companyPhone: '+15145550111', fleetInformation: { trucks: 3, drivers: 3, officeStaff: 1, locations: 1 },
      proposedOwnerFirstName: 'Demo', proposedOwnerLastName: 'Owner', proposedOwnerEmail: OWNER.email, proposedOwnerPhone: '+15145550112',
      preferredLanguage: 'en-CA', consentAccepted: true,
    } });
    expect(res.status()).toBe(201);
    const body = await res.json();
    applicationRef = body.applicationReference; verifyToken = body.devVerificationToken;
    expect((await request.post(`${API}/public/company-applications/verify-email`, { data: { token: verifyToken } })).status()).toBe(200);
    await page.goto(`/application-status?ref=${encodeURIComponent(applicationRef)}`);
    await shot(page, '1. Getting started', 'Application status', `After the email is verified the application waits for review. The applicant can follow it with the reference (${applicationRef}).`);
  });

  // ── 2. Platform approval ────────────────────────────────────────────────
  let activationToken = '';
  await step('platform approval', async () => {
    const platform = await browser.newContext({ viewport: { width: 1366, height: 820 } });
    const pp = await platform.newPage();
    watch(pp, 'platform');
    await uiLogin(pp, SUPER.email, SUPER.password);
    await pp.goto('/platform/dashboard');
    await shot(pp, '2. Platform approval', 'Platform dashboard', 'The DP FleetCore platform team sees every company and new applications.');
    await pp.goto('/platform/applications');
    await expect(pp.getByText(applicationRef).first()).toBeVisible({ timeout: 20_000 });
    await shot(pp, '2. Platform approval', 'Applications queue', 'New applications are reviewed here. Approving creates the company and sends the owner an activation link.');
    const token = await apiLogin(request, SUPER.email, SUPER.password);
    const list = await (await request.get(`${API}/platform/applications?q=${encodeURIComponent(applicationRef)}`, { headers: { Authorization: `Bearer ${token}` } })).json();
    const approve = await request.post(`${API}/platform/applications/${list.items[0].id}/approve`, { headers: { Authorization: `Bearer ${token}` } });
    expect(approve.status()).toBe(201);
    activationToken = (await approve.json()).activationToken;
    await pp.goto('/platform/companies');
    await shot(pp, '2. Platform approval', 'Companies', 'Approved companies are listed with their status. The platform can suspend, reactivate or archive a company.');
    await platform.close();
  });

  // ── 3. Activation & first login ─────────────────────────────────────────
  await step('activate account (UI)', async () => {
    await page.goto(`/activate-account?token=${encodeURIComponent(activationToken)}`);
    await page.locator('input[type="password"]:visible').first().fill(OWNER.password);
    await page.locator('input[type="checkbox"]:visible').last().check();
    await shot(page, '3. Activation & setup', 'Activate your workspace', 'The owner opens the emailed link, chooses a password (the eye icon shows it) and accepts the terms.');
    await page.locator('button[type="submit"]:visible').first().click();
    await page.waitForURL((u) => !u.pathname.startsWith('/activate'), { timeout: 20_000 });
  });
  await step('owner login', async () => {
    if (new URL(page.url()).pathname.startsWith('/login') || !page.url().includes('/app/')) await uiLogin(page, OWNER.email, OWNER.password);
    await page.waitForURL((u) => u.pathname.includes('/app/'), { timeout: 20_000 });
  });
  const base = new URL(page.url()).pathname.split('/').slice(0, 3).join('/');
  const ownerToken = await apiLogin(request, OWNER.email, OWNER.password);
  const H = { Authorization: `Bearer ${ownerToken}` };

  await step('settings + sample data', async () => {
    await page.goto(`${base}/settings`);
    await shot(page, '3. Activation & setup', 'Settings', 'Settings: company country and time zone (used for dates, timesheets and maps), notification settings, branding and users.');
    const card = page.locator('section', { hasText: /Sample data/ });
    await card.getByRole('button', { name: /Add sample data/ }).click();
    await expect(card.getByText(/Sample driver login/)).toBeVisible({ timeout: 60_000 });
    await card.scrollIntoViewIfNeeded();
    await shot(page, '3. Activation & setup', 'Sample data', 'Optional: “Add sample data” fills every page with SAMPLE records and gives a driver-app login. “Remove sample data” deletes them all.');
  });
  const card = page.locator('section', { hasText: /Sample data/ });
  const sampleEmail = (await card.locator('.font-mono').nth(0).innerText().catch(() => '')).trim();
  const samplePassword = (await card.locator('.font-mono').nth(1).innerText().catch(() => '')).trim();

  // ── 4. Master data ──────────────────────────────────────────────────────
  await step('fleet', async () => {
    await page.goto(`${base}/trucks`);
    await expect(page.getByText('SMP-01').first()).toBeVisible({ timeout: 20_000 });
    await shot(page, '4. Fleet, drivers & clients', 'Fleet register', 'Every truck with plate, type, VIN, ownership, assigned driver, fuel card and registration/insurance expiry.');
    await page.getByText('SMP-01').first().click();
    await page.waitForTimeout(800);
    await shot(page, '4. Fleet, drivers & clients', 'Truck details & documents', 'Opening a truck: edit any field and add several documents at once (registration, insurance…); each can be opened, renamed or deleted.');
    await page.keyboard.press('Escape');
  });
  await step('drivers', async () => {
    await page.goto(`${base}/drivers`);
    await shot(page, '4. Fleet, drivers & clients', 'Drivers', 'Drivers with licence and contact details. A driver-app login (email + password) can be created for each driver.');
  });
  await step('clients', async () => {
    await page.goto(`${base}/clients`);
    await shot(page, '4. Fleet, drivers & clients', 'Clients', 'Clients (contractors) with contact, address and billing notes. Jobs and bills are linked to them.');
  });

  // ── 5. Dispatch ─────────────────────────────────────────────────────────
  let newJobId = '';
  await step('dispatch board', async () => {
    await page.goto(`${base}/dispatch`);
    await shot(page, '5. Dispatch', 'Dispatch board', 'All jobs by day and status. Filter, search, edit, duplicate, email to the driver, or delete (goes to the recycle bin).');
    await page.getByRole('button', { name: /^(New Job|Nouveau travail)$/ }).first().click();
    const panel = page.getByTestId('paste-message-panel');
    await panel.locator('textarea').fill("Bonjour, besoin d'un 10 roues demain 7h00 au 1200 Rue Sherbrooke O, Montréal. Vide au 45 Boul. Taschereau, Brossard. Excavation à l'heure. Contremaître Marc. PO 4521");
    await panel.getByRole('button', { name: /^(Fill|Remplir)$/ }).click();
    await shot(page, '5. Dispatch', 'New job from a client message', 'Paste the client’s text message and click Fill: date, time, address, dump site, foreman, reference and billing are filled in for review.');
    await page.keyboard.press('Escape');
  });
  await step('create job for sample driver', async () => {
    const drivers = await (await request.get(`${API}/drivers`, { headers: H })).json();
    const trucks = await (await request.get(`${API}/trucks`, { headers: H })).json();
    const clients = await (await request.get(`${API}/clients`, { headers: H })).json();
    const d1 = (drivers.items ?? drivers).find((d: { fullName: string }) => d.fullName === 'SAMPLE · Driver One');
    const t1 = (trucks.items ?? trucks).find((t: { unitNumber: string }) => t.unitNumber === 'SMP-01');
    const c1 = (clients.items ?? clients).find((c: { name: string }) => c.name.startsWith('SAMPLE'));
    const today = new Date().toISOString().slice(0, 10);
    const res = await request.post(`${API}/jobs`, { headers: H, data: {
      clientId: c1.id, jobType: 'Excavation', jobDate: today, startTime: '19:00', endTime: '22:00', location: '1200 Rue Sherbrooke O, Montréal, QC',
      billingMethod: 'by_hour', assignedDriverId: d1.id, assignedVehicleId: t1.id, title: 'Guide demo — evening excavation',
      originalSms: "Besoin d'un camion ce soir 19h, 1200 Sherbrooke O. Merci!",
    } });
    expect(res.status(), await res.text()).toBe(201);
    newJobId = (await res.json()).id;
    await page.goto(`${base}/dispatch`);
    await page.getByText('Guide demo — evening excavation').filter({ visible: true }).first().click();
    await page.waitForTimeout(800);
    await shot(page, '5. Dispatch', 'Job details', 'Job details: client, address with map link, truck, driver, timeline and the client’s original message. “Email to driver” re-sends it.');
    await page.keyboard.press('Escape');
  });

  // ── 6. Driver app ───────────────────────────────────────────────────────
  await step('driver app', async () => {
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, permissions: ['geolocation'], geolocation: { latitude: 45.4985, longitude: -73.5795 } });
    const dp = await phone.newPage();
    watch(dp, 'driver');
    await uiLogin(dp, sampleEmail, samplePassword);
    await dp.waitForTimeout(1500);
    const later = dp.getByRole('button', { name: /^(Later|Plus tard)$/ });
    if (await later.first().isVisible().catch(() => false)) await later.first().click();
    await shot(dp, '6. Driver app (phone)', 'Driver home', 'The driver signs in on the phone and sees today’s jobs, week hours and bills. Location and notifications are asked once.', { mobile: true });
    const jobCard = dp.locator('div', { hasText: 'Guide demo — evening excavation' }).last();
    await jobCard.scrollIntoViewIfNeeded();
    // Assigned jobs go straight to “1 · Start Driving” (no separate accept step).
    const cardButton = (name: string | RegExp) => dp.locator('div', { hasText: 'Guide demo — evening excavation' }).filter({ has: dp.getByRole('button', { name }) }).last().getByRole('button', { name }).first();
    for (const label of ['1 · Start Driving (On the Way)', '2 · Arrived — Start Work']) {
      const btn = cardButton(label);
      await expect(btn, `driver button “${label}”`).toBeVisible({ timeout: 15_000 });
      await btn.click();
      await dp.waitForTimeout(1500);
      const ok = dp.getByRole('button', { name: /^(OK|Confirm|Confirmer|Yes|Oui)$|^(Yes|Oui), / });
      if (await ok.first().isVisible().catch(() => false)) { await ok.first().click(); await dp.waitForTimeout(1500); }
      if (label.startsWith('1')) await shot(dp, '6. Driver app (phone)', 'On the way', 'Step 1 · Start Driving: dispatch sees the truck moving on the live map.', { mobile: true });
    }
    await shot(dp, '6. Driver app (phone)', 'Working', 'Step 2 · Arrived — Start Work. Breaks can be started and resumed; time is recorded automatically.', { mobile: true });
    const complete = cardButton('3 · Complete Job');
    await expect(complete).toBeVisible({ timeout: 15_000 });
    await complete.click();
    await dp.waitForTimeout(1500);
    await shot(dp, '6. Driver app (phone)', 'Complete job', 'Step 3 · Complete Job: the driver confirms hours; the job moves to Completed.', { mobile: true });
    const confirm = dp.getByRole('button', { name: /^(Complete|Confirm|Terminer|Confirmer|Save|Enregistrer|OK)$/ });
    if (await confirm.last().isVisible().catch(() => false)) { await confirm.last().click(); await dp.waitForTimeout(1500); }
    await dp.getByRole('button', { name: /^(Bills|Factures)$/ }).first().click();
    await shot(dp, '6. Driver app (phone)', 'Driver bills', 'Bills tab: the driver adds a job ticket, fuel or other receipt with a photo (camera or upload).', { mobile: true });
    await dp.getByRole('button', { name: /^(Week|Semaine)$/ }).first().click();
    await shot(dp, '6. Driver app (phone)', 'Weekly timesheet', 'Week tab: hours per day from completed jobs. The driver can edit a day manually, then submit the week.', { mobile: true });
    await phone.close();
    const job = await (await request.get(`${API}/jobs/${newJobId}/details`, { headers: H })).json();
    const status = job.status ?? job.job?.status;
    if (status !== 'completed') problems.push(`STEP FAILED — driver flow: job ended as “${status}”, expected completed`);
  });

  // ── 7. Billing ──────────────────────────────────────────────────────────
  await step('billing', async () => {
    await page.goto(`${base}/bills/job`);
    await expect(page.locator('td', { hasText: 'SAMPLE · ' }).first()).toBeVisible({ timeout: 20_000 });
    await shot(page, '7. Billing', 'Job bills spreadsheet', 'Job Bills in the same columns and colours as the Excel workbook. Yellow lines are not yet invoiced to the customer. Arrows and a top scrollbar move sideways.');
    await page.getByRole('button', { name: /Deduction & taxes|Déduction/ }).first().click();
    await shot(page, '7. Billing', 'Deduction & taxes', 'Optional deduction, GST and QST with editable percentages. When on, they appear as calculated columns on screen and in Excel.');
    await page.keyboard.press('Escape');
    const dl = page.waitForEvent('download', { timeout: 30_000 });
    await page.getByRole('button', { name: /Download Excel|Télécharger/ }).first().click();
    const file = await dl;
    expect(file.suggestedFilename()).toMatch(/\.xlsx$/);
    await page.goto(`${base}/bills/gas`);
    await shot(page, '7. Billing', 'Gas bills', 'Fuel receipts: litres, amount, card and station, per driver and truck.');
    await page.goto(`${base}/bills/other`);
    await shot(page, '7. Billing', 'Other bills', 'Tolls, parking, repairs and materials. Every bill can be approved or rejected with a reason; changes are audited.');
  });

  // ── 8. Timesheets & operations ──────────────────────────────────────────
  await step('timesheets', async () => {
    await page.goto(`${base}/timesheets`);
    await shot(page, '8. Timesheets & operations', 'Weekly timesheets', 'Weekly timesheets per driver: review, adjust, approve, mark paid and close. “Build Week” creates a week from completed jobs.');
  });
  await step('maintenance', async () => {
    await page.goto(`${base}/maintenance`);
    await shot(page, '8. Timesheets & operations', 'Maintenance', 'Service records per truck with cost, next service date and unavailability (the truck is blocked from dispatch during that time).');
  });
  await step('documents', async () => {
    await page.goto(`${base}/documents`);
    await shot(page, '8. Timesheets & operations', 'Documents', 'All uploaded documents in one place (truck papers, tickets, timesheet proofs), searchable and viewable in the browser.');
  });
  await step('live map', async () => {
    await page.goto(`${base}/map`);
    await page.waitForTimeout(2500);
    await shot(page, '8. Timesheets & operations', 'Live map', 'Live map of drivers on the road and job sites, centred on the company’s country.');
  });
  await step('reports', async () => {
    await page.goto(`${base}/reports`);
    await shot(page, '8. Timesheets & operations', 'Reports & exports', 'Reports by period: jobs, hours, bills and fuel, with CSV exports.');
  });
  await step('dashboard', async () => {
    await page.goto(`${base}/dashboard`);
    await shot(page, '8. Timesheets & operations', 'Dashboard', 'Daily overview: fleet status, utilisation, alerts, active jobs on the map and recent activity.');
  });
  await step('recycle bin', async () => {
    const del = await request.delete(`${API}/jobs/${newJobId}`, { headers: H, data: { reason: 'Guide: demo of the recycle bin' } });
    expect([200, 204]).toContain(del.status());
    await page.goto(`${base}/recycle-bin`);
    await shot(page, '8. Timesheets & operations', 'Recycle bin', 'Deleted jobs stay here for a retention period and can be restored or deleted permanently.');
  });

  // ── 9. Removing sample data ─────────────────────────────────────────────
  await step('remove sample data', async () => {
    await page.goto(`${base}/settings`);
    const c = page.locator('section', { hasText: /Sample data/ });
    await c.getByRole('button', { name: /Remove sample data/ }).click();
    await shot(page, '9. Before going live', 'Remove sample data', 'Before real use: Settings → Remove sample data. Only SAMPLE records (and what was added to them) are deleted.');
    await page.getByRole('button', { name: /^(Remove|Supprimer)$/ }).last().click();
    await expect(c.getByRole('button', { name: /Add sample data/ })).toBeVisible({ timeout: 60_000 });
  });

  fs.writeFileSync(`${OUT}/manifest.json`, JSON.stringify({ generatedAt: new Date().toISOString(), shots, problems }, null, 2));
  await admin.close();
  expect(problems).toEqual([]);
});
