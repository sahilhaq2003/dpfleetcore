/**
 * Handover walkthrough: as a company admin, add sample data from Settings, open every dashboard page,
 * open the driver app as the sample driver, then remove the sample data again.
 * Fails on any page crash, uncaught error or failed (5xx) API call.
 *
 *   E2E_EMAIL=<company admin> E2E_PASSWORD=<password> npx playwright test dashboard-walkthrough
 * Screenshots go to E2E_SHOTS (default test-results/walkthrough).
 */
import { test, expect, type Page } from '@playwright/test';

const SHOTS = process.env.E2E_SHOTS ?? 'test-results/walkthrough';
const PAGES = ['dashboard', 'dispatch', 'recycle-bin', 'trucks', 'drivers', 'clients', 'bills/job', 'bills/gas', 'bills/other', 'timesheets', 'maintenance', 'documents', 'map', 'reports', 'settings'];

function watch(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 500) problems.push(`${r.status()} ${r.request().method()} ${r.url()}`); });
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource|WebSocket|sw\.js|manifest/i.test(m.text())) problems.push(`console: ${m.text().slice(0, 200)}`); });
  return problems;
}

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.locator('input[type="email"]:visible').first().fill(email);
  await page.locator('input[type="password"]:visible').first().fill(password);
  await page.locator('button[type="submit"]:visible').first().click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20_000 });
}

test('admin: sample data → every page → driver app → remove', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const problems = watch(page);
  await login(page, process.env.E2E_EMAIL ?? 'admin@veloce.local', process.env.E2E_PASSWORD ?? 'Veloce2026!');
  const appBase = new URL(page.url()).pathname.replace(/\/[^/]+$/, '');

  // Settings → Add sample data
  await page.goto(`${appBase}/settings`);
  const card = page.locator('section', { hasText: /Sample data|Données d’exemple/ });
  await expect(card).toBeVisible({ timeout: 20_000 });
  const remove = card.getByRole('button', { name: /Remove sample data|Supprimer les données/ });
  if (await remove.isVisible()) { // leftovers from an earlier run
    await remove.click();
    await page.getByRole('button', { name: /^(Remove|Supprimer)$/ }).last().click();
    await expect(card.getByRole('button', { name: /Add sample data|Ajouter des données/ })).toBeVisible({ timeout: 30_000 });
  }
  await card.getByRole('button', { name: /Add sample data|Ajouter des données/ }).click();
  await expect(card.getByText(/Sample driver login|Connexion chauffeur/)).toBeVisible({ timeout: 60_000 });
  const loginBox = card.locator('.font-mono');
  const driverEmail = (await loginBox.nth(0).innerText()).trim();
  const driverPassword = (await loginBox.nth(1).innerText()).trim();
  await page.screenshot({ path: `${SHOTS}/settings-sample-added.png`, fullPage: true });

  // Every page
  for (const p of PAGES) {
    await page.goto(`${appBase}/${p}`, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(2500); // pages poll, so the network never goes fully idle
    await expect(page.getByText(/Something went wrong|Une erreur est survenue/i)).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/${p.replace('/', '-')}.png`, fullPage: true });
  }
  // Sample records are visible where expected
  await page.goto(`${appBase}/trucks`);
  await expect(page.getByText('SMP-01').first()).toBeVisible({ timeout: 20_000 });
  await page.goto(`${appBase}/drivers`);
  await expect(page.getByText(/SAMPLE · Driver One/).first()).toBeVisible({ timeout: 20_000 });
  await page.goto(`${appBase}/bills/job`);
  await expect(page.locator('td', { hasText: 'SAMPLE · ' }).first()).toBeVisible({ timeout: 20_000 });

  // Driver app as the sample driver
  const driverCtx = await browser.newContext();
  const driverPage = await driverCtx.newPage();
  const driverProblems = watch(driverPage);
  await login(driverPage, driverEmail, driverPassword);
  await driverPage.waitForTimeout(2500);
  await expect(driverPage.getByText(/SAMPLE|SMP-/).first()).toBeVisible({ timeout: 20_000 });
  await driverPage.screenshot({ path: `${SHOTS}/driver-app.png`, fullPage: true });
  await driverCtx.close();

  // Remove sample data
  await page.goto(`${appBase}/settings`);
  await card.getByRole('button', { name: /Remove sample data|Supprimer les données/ }).click();
  await page.getByRole('button', { name: /^(Remove|Supprimer)$/ }).last().click();
  await expect(card.getByRole('button', { name: /Add sample data|Ajouter des données/ })).toBeVisible({ timeout: 60_000 });
  await page.goto(`${appBase}/trucks`);
  await page.waitForTimeout(2500);
  await expect(page.getByText('SMP-01')).toHaveCount(0);

  expect([...problems, ...driverProblems]).toEqual([]);
});
