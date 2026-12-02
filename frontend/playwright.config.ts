import { defineConfig } from '@playwright/test';

/**
 * E2E against a running stack: backend on :5000 and `npm run dev` on :5173 (proxying /api).
 * PW_CHANNEL=msedge (default) or chrome uses the installed browser, so no Playwright download is needed.
 */
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  retries: 0,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    channel: process.env.PW_CHANNEL ?? 'msedge',
    headless: true,
    trace: 'retain-on-failure',
  },
});
