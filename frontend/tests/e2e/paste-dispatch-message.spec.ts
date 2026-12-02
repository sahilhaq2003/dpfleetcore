/**
 * Dispatcher pastes client message Example B, reviews the pre-filled form, saves.
 * The job appears in the list under client ref 26-076 and the raw message is stored.
 * Needs the seeded demo tenant (admin@veloce.local, client "Roxboro").
 */
import { test, expect } from '@playwright/test';

const EXAMPLE_B = "LUNDI 30 NOVEMBRE 2026  26-076  ADM-STAT CHARLIE BOUL STUART GRAHAM SUD,DORVAL  ALEXIS GRAVEL  2X3ESS 6H00 VIDE AU 8 MONTÉE ST-ISIDORE, MERCIER POUR EXCAVATION DE AB / TRACÉ QUEBEC / DOMPER À DJL CARIGNAN  À L'Heure\n\nROXBORO";

test('paste Example B → review → save → listed with ref 26-076 and source message stored', async ({ page }) => {
  await page.goto('/login');
  await page.locator('input[type="email"]:visible').first().fill(process.env.E2E_EMAIL ?? 'admin@veloce.local');
  await page.locator('input[type="password"]:visible').first().fill(process.env.E2E_PASSWORD ?? 'Veloce2026!');
  await page.locator('button[type="submit"]:visible').first().click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));

  await page.goto('/dispatch');
  await page.getByRole('button', { name: /^(New Job|Nouveau travail)$/ }).first().click();

  const panel = page.getByTestId('paste-message-panel');
  await panel.locator('textarea').fill(EXAMPLE_B);
  await panel.getByRole('button', { name: /^(Fill|Remplir)$/ }).click();

  // Review: the filled values are on the form.
  await expect(page.locator('#job-clientReference')).toHaveValue('26-076');
  await expect(page.locator('#job-foremanName')).toHaveValue('Alexis Gravel');
  await expect(page.locator('#job-dumpLocation')).toHaveValue(/DJL Carignan/i);
  await expect(page.locator('input[type="date"]').first()).toHaveValue('2026-11-30');
  await expect(page.locator('input[type="time"]').first()).toHaveValue('06:00');

  const created = page.waitForResponse((r) => r.url().endsWith('/api/v1/jobs') && r.request().method() === 'POST');
  await page.locator('form button[type="submit"]').first().click();
  const res = await created;
  expect(res.status()).toBe(201);
  const job = (await res.json()) as { clientReference: string; originalSms: string; clientNameSnapshot: string; foremanName: string };
  expect(job.clientReference).toBe('26-076');
  expect(job.clientNameSnapshot).toBe('Roxboro');
  expect(job.foremanName).toBe('Alexis Gravel');
  expect(job.originalSms).toBe(EXAMPLE_B);

  // Listed and searchable by the client's ref.
  await page.getByPlaceholder(/search|rechercher/i).first().fill('26-076');
  await expect(page.getByText(/ADM-STAT|Excavation/i).first()).toBeVisible();
});
