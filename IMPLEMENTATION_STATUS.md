# Implementation Status

_Last updated: 2026-11-28 (session 2 — full-stack end-to-end backend + frontend wired to MySQL 8)_

## Verified this session
| Command | Result |
|---|---|
| `cd backend && npx prisma validate` | **Valid** (68 models) |
| `cd backend && npx prisma migrate dev --name init` | **Applied** (`20261128061826_init` on MySQL 8.0.46 `veloce_fleet`) |
| `cd backend && SEED_DEMO=true npm run db:seed` | **Pass** (roles, 49 permissions, master data, provisional settings, demo accounts/trucks) |
| `cd backend && npm run typecheck` | **0 errors** |
| `cd backend && npm test` (node:test, Node 24.4) | **59 / 59 pass** |
| `cd backend && npm run check:sync` | **Pass** (8 shared modules + 2 locales in sync) |
| `cd frontend && npm run typecheck` | **0 errors** |
| `cd frontend && npm test` (node:test, Node 24.4) | **1 / 1 pass** |
| `cd frontend && npx vite build` | **Built cleanly** (2,281 modules) |
| `cd backend && npm run test:ocr` | Pending Python deps (`pytest` / Tesseract not installed in Windows host; session 1 passed 11 / 11) |

## Module status
| Module | Domain logic | DB schema | Backend API | Frontend UI | Overall |
|---|---|---|---|---|---|
| Auth & users | RBAC matrix, object-level checks ✔ | ✔ | ✔ Argon2id login, JWT + rotating refresh cookie, RBAC, users CRUD | ✔ Login, profile, theme, FR/EN | Implemented |
| i18n | fr-CA/en-CA catalogues, parity test ✔ | ✔ | ✔ User preferences | ✔ Live FR/EN switch across all screens | Implemented |
| Master data | Extraction dictionaries ✔ | ✔ | ✔ Clients, drivers, trucks, catalogues | ✔ Trucks, Drivers, Clients CRUD pages | Implemented |
| Dispatch | State machines, aggregate status, conflicts, recommendations ✔ | ✔ | ✔ Jobs, multi-truck assignments, dry-run conflicts, override, board, recommendations | ✔ Planboard (Truck/Driver lanes), List, Create Job, Assign with conflicts/recs | Implemented |
| Time engine | UTC/DST, breaks, overnight, corrections ✔ | ✔ | ✔ `/time-events`, `/time-events:sync`, `/time-corrections` | ✔ Driver PWA large 64px time buttons + net/break display | Implemented |
| Offline sync | Idempotent reconciliation, conflicts ✔ | ✔ | ✔ `reconcileOfflineBatch` + `synchronization_events` | ✔ Dexie IndexedDB queue + online/offline/pending sync | Implemented |
| SMS → job | Rule engine (FR/EN), LLM guard rails ✔ | ✔ | ✔ `POST /api/v1/ai/sms-extractions` | ✔ Split-screen SMS workspace → Create Draft Job | Implemented |
| Local LLM | Prompt, schema, grounding merge ✔ | — | Fallback active (rules-only) | — | Blocked (no Ollama) |
| OCR | Flask/OpenCV/Tesseract service ✔ | ✔ | Document upload + SHA-256 duplicate flags; BullMQ worker planned | ✔ Split-screen viewer (zoom/rotate/upload) | In progress |
| Tickets & verification | Duplicate keys ✔ | ✔ | ✔ Create, correct (logged), verify/return/unreadable | ✔ Split-screen verification workspace | Implemented |
| Fuel & expenses | Decimal money, FX conversion ✔ | ✔ | ✔ Fuel & expenses CRUD + verify (CAD/USD preserved) | ✔ Fuel & Expenses page | Implemented |
| Timesheets | Weekly builder, workflow, lock/reopen ✔ | ✔ | ✔ Generate (`buildWeek`), submit/approve/return/reopen | ✔ 7-day Timesheets page with lock/reopen | Implemented |
| Exports | Row model, CSV/TSV, formula guard ✔ | ✔ | ✔ Real downloadable ExcelJS `.xlsx` and CSV + audit | ✔ Export CSV & Excel buttons on Dashboard, Tickets, Reports | Implemented |
| Fleet & garage | Truck & work-order machines; release rule ✔ | ✔ | ✔ Work orders, transitions, explicit `trucks/:id/release` | ✔ Garage Dashboard + explicit supervisor Release Truck | Implemented |
| GPS & maps | — | ✔ | ✔ `/gps` (authorized periods only) + `/gps/latest` freshness | ✔ Live GPS freshness panel & Driver browser geolocation | In progress · Device testing |
| Notifications | — | ✔ | ✔ DB notifications + read/read-all; SMTP/SMS truthful not-configured state | ✔ Topbar badge | In progress · Blocked (SMTP/SMS config) |
| Reports & dashboard | Unit-safe totals ✔ | — | ✔ `/reports/overview` + `/dashboard` | ✔ Fleet Overview KPIs, Recharts, Fleet table, Reports page | Implemented |
| Audit & search | Append-only design | ✔ | ✔ `writeAudit` on mutations, `/audit-logs`, `/search`, `/settings` | ✔ Ctrl+K Command Palette, Settings & Audit Trail page | Implemented |

## DP FleetCore UPDATES — 2026-12-01
All 17 items (U-01..U-17) are implemented. See docs/UPDATES-CHECKLIST.md.
- Backend domain tests: 66 run, 64 pass, 2 fail. Both failures were already there at HEAD and come from earlier commits:
  `driver owns accepted through completion` (db05ddd changed assigned→en_route) and `supports all production Google Maps coordinate patterns` (maps URL format change). The tests were not changed.
- Backend tsc: 3 errors that were already there (scripts/seed-full-demo.ts null check, missing @types/nodemailer, avatar `req.file` typing).
- Frontend typecheck + build: pass. Frontend unit tests: 1/1 pass.
- OCR pytest: NOT run (pytest is not installed in local Python 3.14).
- Not done: Playwright and UI screenshots (no running DB/app). DB migration still needs `npm run db:deploy`.
### Resume here
- Fix or update the 2 failing domain tests, install pytest and run the OCR tests, apply the migration, then do the visual check against docs/updates/image-notes.md.

## Paste client message → New Job — 2026-12-02
- Backend domain tests: **99 / 99 pass** (76 existing + 23 new). Frontend unit tests: **6 / 6 pass**. `check:sync` passes (12 modules + 2 locales). Locale key-parity passes.
- Frontend `tsc`: 0 errors. Backend `tsc`: only the 3 errors that were already there (seed-full-demo null check, @types/nodemailer, `req.file`).
- Migration applied to the local DB. The two 2026-12-01 migrations were already present in the DB, applied outside Prisma, so they were marked applied with `prisma migrate resolve`. `migrate status`: up to date.
- **Not verified:** `vite build` and the Playwright E2E. Both crashed with out-of-memory: C: had 0.17 GB free, so the page file could not grow. esbuild transpiles every changed file without error. Once disk space is freed, re-run `npx vite build` and `npx playwright test` (uses system Edge, needs API :5000 + `npm run dev`).
- Client Requests "convert to job" screen: still hidden (U-updates). It can call `POST /api/v1/jobs/parse-message` when it is re-enabled. No UI was added there.
- No lint script exists in either package.

## Silent translation of pasted messages — 2026-12-02
- Free providers, no Google (D-24). Off until `TRANSLATION_ENABLED=true`. Then use either `TRANSLATION_PROVIDER=libretranslate` + `LIBRETRANSLATE_URL` (self-hosted, data stays in-house), or `TRANSLATION_PROVIDER=mymemory` (public API, Law 25 review first).
- Tested with a mocked provider client and mocked fetch only. No real LibreTranslate or MyMemory call has been made. The production server (CloudPanel + pm2) does not run LibreTranslate yet: install it (Docker or `pip install libretranslate`) before choosing that provider.
- The paste panel's "not used" list stays in the original language: only form fields are replaced.
- The earlier paste-message deploy (commit c2766a7) passed CI: backend and frontend built and deployed.

## Next steps
1. Add Vitest + Supertest API integration test suite against `veloce_fleet_test` and Playwright E2E tests (AT-01…AT-11).
2. Wire BullMQ + Redis worker for asynchronous OCR calls to `backend/ocr-service` and optional Ollama enrichment once Docker/Ollama are running.
3. Configure SMTP/SMS providers and run physical-device GPS tests before production rollout.
