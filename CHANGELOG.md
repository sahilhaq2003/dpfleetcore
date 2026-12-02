# Changelog

## 0.6.2 — 2026-12-02 (Free translation providers)
### Changed
- Translation of pasted messages no longer uses Google. `TRANSLATION_PROVIDER` selects a free provider: `libretranslate` (default, self-hosted, `LIBRETRANSLATE_URL` / optional `LIBRETRANSLATE_API_KEY`) or `mymemory` (public API, no key, optional `MYMEMORY_EMAIL` for a higher daily quota). `GOOGLE_TRANSLATE_API_KEY` is removed.
- `docker-compose.yml` gains a `libretranslate` service (English + French models only, port 5001).
- Tests for both provider clients (request shape, HTTP errors, MyMemory quota refusal) with a mocked fetch.

## 0.6.1 — 2026-12-02 (Silent translation of pasted messages)
### Added
- The pasted message's language is detected locally (French/English stop-words, `dispatch-message/language.ts`). If it differs from the site language, `POST /api/v1/translate` (dispatch ability) translates only the free-text outputs (instructions, material, unparsed fragments) through Google Cloud Translation v2. Addresses, names, the job ref and truck codes are never translated. There is no UI.
- Parse first, translate after. Fail-safe: disabled, missing key, error or > 3 s keeps the original text. SHA-256 in-memory cache.
- `TRANSLATION_ENABLED` (default `false`) and `GOOGLE_TRANSLATE_API_KEY` env settings. Jobs store `sourceMessageTranslated` and `sourceLanguage`; job details show the translation, with the original on hover. Migration `20261202120000_dispatch_message_translation`.
- 8 tests with a mocked Google client (same language → no call, only notes translated, API failure, timeout, disabled, cache).

## 0.6.0 — 2026-12-02 (Paste client message → New Job form)
### Added
- New Job: "Coller le message du client / Paste client message" panel. It parses SMS / WhatsApp / email text with rules only (no LLM, no network) and pre-fills the form. Badges show "à vérifier" / "incertain", focusing a field highlights its source text, and unused fragments and warnings are listed. Fields the dispatcher already edited are only replaced after confirmation. A client not in master data offers "Créer le client « X »". Nothing is saved automatically.
- Shared domain module `dispatch-message/parse.ts` (`parseDispatchMessage`). It is an adapter over the existing rule engine and is synced to the frontend with `sms/*`.
- `POST /api/v1/jobs/parse-message` (dispatch ability) returns the same `ParseResult`.
- Jobs: client job ref, site contact, pickup, dump, material and the original message are saved, shown in job details, and searchable by client ref. Migration `20261202090000_dispatch_message_fields` adds `pickupLocation` and `dumpLocation`.
- Engine: billing cues "au tonnage" and "à voyage"; truck category "toile".
- Tests: 23 backend parser tests (goldens A/B/C plus synthetic variants), 5 frontend fill-logic tests, and a Playwright spec `frontend/tests/e2e/paste-dispatch-message.spec.ts`.

## 0.5.0 — 2026-12-01 (DP FleetCore UPDATES U-01..U-17)
### Added
- Dispatch Board Recycle Bin: deleting a job moves it to a 30-day bin (restore or delete forever); expired jobs are purged automatically. Migration `20261201120000_job_recycle_bin`.
- Overnight jobs; semi truck sub-types (3 Axle / 4 Axle / Flow Boy); dispatch filters (date, truck, driver, client).
- Driver Break / Resume (`on_break` status, break hours removed from work time); bill edit with audit + "edited" flag; bill list shows job and submit date; weekly timesheet proof photo/PDF.
- Admin bills grouped by driver with filters and totals; timesheets grouped by driver with paid/date filters; client filters + sort; documents filed by driver/truck with custom types.
- Maintenance "Other" requires a description; an open maintenance window marks the truck In Garage and blocks dispatch.
- Reports show the applied period and generation time; printing hides the app chrome.
### Changed
- Client Requests and Snow hidden from navigation (code kept). Sidebar bill and timesheet badges now count the live tables.
- Migration `20261201093000_operational_updates`.

## 0.4.0 — 2026-11-28 (session 2 — multi-tenant SaaS upgrade)
### Added
- **Multi-Tenant Database & Non-Destructive Migration**: Added `Company`, `CompanyMembership`, `CompanyStatusHistory`, `CompanyEntitlement`, `CompanyOnboardingProgress`, `CompanySetting`, `CompanyApplication`, `ApplicationStatusHistory`, `ApplicationReviewNote`, `PlatformAuditLog`, `User.isPlatformAdmin`, and `companyId` tenant ownership across all operational tables (`20261128094000_multi_tenant_saas`). Created `backend/scripts/migrate-existing-to-tenant.ts` to backfill existing records into `veloce-transport` and bootstrap `superadmin@veloce.local`.
- **Three-Level Access Architecture**:
  - **Public SaaS Website**: `/`, `/request-access`, `/application-status`, `/activate-account`, `/login` backed by `public.routes.ts` and `POST /api/v1/auth/activate-invitation`.
  - **Platform Super Admin Portal**: `/platform/{dashboard,applications,companies,audit,system-health}` backed by `platform.routes.ts` and `requirePlatformAdmin` (transactional approval provisioning, reject, request info, internal notes, suspend/reactivate/archive, entitlements, platform audit).
  - **Tenant-Isolated Company Workspaces**: `/app/:companySlug/*` with `requireTenant` middleware enforcing live membership + active company checks on every operational API, tenant-prefixed document storage (`storage/companies/<companyId>/...`), multi-company workspace switching (`/auth/switch-company`), employee invitations (`/company/invitations`), and onboarding wizard (`/app/:companySlug/onboarding`).
- **Automated Multi-Tenant Security Tests**: Added `backend/tests/integration/multi-tenant.test.ts` (6 end-to-end MySQL tests covering public application, email verification, approval & duplicate-approval block, activation, cross-tenant IDOR block, privilege escalation block, and suspension/reactivation — all 6 pass).
- **Documentation**: Added `docs/multi-tenant-architecture.md`.

## 0.3.0 — 2026-11-28 (session 2 — end-to-end full-stack implementation)
### Added
- **Database**: Validated Prisma schema (68 models), added `shadowDatabaseUrl`, ran initial migration `20261128061826_init` against MySQL 8 (`veloce_fleet`), and created `backend/prisma/seed.ts` (roles, 49 permissions, master data, provisional D-01…D-20 settings, and dev demo users/trucks).
- **Backend REST API (Express 5 + Prisma + Zod + Socket.IO)**:
  - Auth & RBAC (`auth.routes.ts`, `middleware/auth.ts`, `utils/jwt.ts`) with Argon2id, HS256 access tokens, rotating httpOnly refresh cookies, and `503 SMS_NOT_CONFIGURED` OTP honesty.
  - Master Data & Admin (`masterData.routes.ts`, `admin.routes.ts`): Clients, Drivers, Trucks (with `truckStep` & `fleet_status_history`), catalogues, Users, Settings, append-only Audit Logs, Notifications, and Global Search (`/api/v1/search`).
  - Dispatch & Time Engine (`dispatch.routes.ts`, `timeGps.routes.ts`): Jobs, multi-truck assignments with `checkAssignment`/`resolveConflicts`/overrides/`aggregateJobStatus`, Planboard & deterministic Recommendations, idempotent `/time-events` & `/time-events:sync` (`reconcileOfflineBatch` + `computeAssignmentDurations`), Time Corrections, and authorized-period GPS.
  - Office, Garage & Reports (`office.routes.ts`, `garageReports.routes.ts`): Document uploads with SHA-256 duplicate flags, Job Tickets verification & correction logs, Fuel/Expenses (CAD/USD preserved), Weekly Timesheets (`buildWeek` + lock/reopen), real ExcelJS `.xlsx` and CSV exports, Maintenance Work Orders with explicit supervisor truck release, and unit-safe Reports overview.
- **Frontend (React 19 + Vite + Tailwind 4 + React Router + Recharts + Dexie)**:
  - Collapsible enterprise `AppShell` with live MySQL status, `Ctrl+K` Command Palette, FR/EN switch, and Light/Dark design tokens.
  - All 13 live routes wired to MySQL APIs: Fleet Overview Dashboard, Dispatch Planboard (Truck/Driver lanes + List + Conflict/Recommendation assignment), SMS → Job Split-Screen Workspace, Trucks, Drivers, Clients, Job Tickets Split-Screen Verification, Fuel & Expenses, Weekly Timesheets, Garage & Maintenance Dashboard, Reports & Exports, Settings & Audit Trail, and Mobile Driver PWA with Dexie IndexedDB offline queue.

## 0.2.0 — 2026-11-28 (session 2 — restructure)
### Changed
- Reorganized repository into two standalone, independent projects: `backend/` and `frontend/`, each with its own `package.json`, `tsconfig.json`, `.env.example`, `Dockerfile`, and `README.md`. Removed npm workspaces and root `package.json` / `tsconfig.base.json`.
- Moved authoritative domain logic (`backend/src/domain`), i18n catalogues (`backend/src/i18n`), domain tests & fixtures (`backend/tests/`), Prisma schema (`backend/prisma/`), OCR service (`backend/ocr-service/`), local-AI benchmark (`backend/local-ai/`), scripts (`backend/scripts/`), and MySQL audit-init SQL (`backend/infrastructure/mysql/init/`) using `git mv` to preserve history.
- Added `backend/scripts/sync-shared-to-frontend.ts` (`npm run sync:frontend` and `npm run check:sync`) to sync the 8 browser-safe domain modules into `frontend/src/shared/` (with generated-file headers) and `fr-CA.json` / `en-CA.json` into `frontend/src/locales/`.
- Added `frontend/tests/unit/locales.test.ts` verifying frontend locale key parity, and fixed Windows URL path resolution (`fileURLToPath`) in `backend/tests/domain/i18n.test.ts`.
- Updated `docker-compose.yml`, `README.md`, `IMPLEMENTATION_STATUS.md`, and all `docs/*.md` path references.

## 0.1.0 — 2026-11-28 (session 1)
### Added
- Requirements analysis with unique IDs, traceability matrix, architecture, DB design, API contract, generated role matrix, UI design system, roadmap, acceptance tests, assumptions/decisions (D-01…D-20), known limitations.
- `packages/shared`: time-zone utilities and time engine (UTC/DST/overnight/breaks), assignment/timesheet/truck/work-order/document state machines, offline sync reconciliation, BigInt decimal money, FX conversion, billing totals, RBAC with object-level checks, dispatch conflicts and recommendations, weekly timesheet builder, export row model and CSV/TSV with formula guarding, duplicate keys, bilingual rule-based SMS extraction, local-LLM guard rails, fr-CA/en-CA catalogues. 59 tests.
- `services/ocr`: Flask OCR service (OpenCV preprocessing, Tesseract fra+eng, FMJ ticket template zones, checkbox and signature detection, receipt parser, dHash), benchmark against the supplied ticket. 11 tests.
- `apps/api/prisma/schema.prisma` (68 tables), docker-compose, nginx, `.env.example`, local-AI benchmark harness.
