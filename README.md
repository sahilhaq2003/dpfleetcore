# DP FleetCore (Veloce Fleet)

A bilingual (fr-CA / en-CA), multi-tenant SaaS for trucking companies: dispatch, drivers and their phones (PWA), fleet and maintenance, job / gas / other bills, weekly timesheets, live GPS map, reports and exports.

- Production web: **https://www.dpfleetcore.com** · API: **https://api.dpfleetcore.com**
- Not a certified ELD / hours-of-service system.

---

## 1. How the system fits together

```
 Browser / phone (PWA)                     Server (CloudPanel VPS, pm2)
 ┌───────────────────────────┐   HTTPS    ┌──────────────────────────────┐
 │ frontend/  React 19 + Vite│ ─────────▶ │ backend/  Express 5 + Prisma  │──▶ MySQL 8
 │  public site, company app,│  /api/v1   │  REST + Socket.IO (live map)  │──▶ SMTP (email)
 │  platform admin, driver   │ ◀───────── │  JWT access + refresh cookie  │──▶ Web push (VAPID)
 │  PWA                      │  websocket │                               │──▶ OCR service (Python, optional)
 └───────────────────────────┘            └──────────────────────────────┘
        │ Google Maps JS + Places (optional, VITE_GOOGLE_MAPS_API_KEY; falls back to OpenStreetMap/MapLibre)
```

Two independent projects live in one repo:

| Folder | What it is |
|---|---|
| `backend/` | Node 22+/24 TypeScript API (run directly with `tsx`), Prisma schema, domain rules, scripts, Python OCR service (`ocr-service/`) |
| `frontend/` | React 19 + Vite + Tailwind 4 single-page app and installable PWA. Never imports from `backend/` |
| `docs/` | Requirements, architecture, DB design, API spec, role matrix, decisions, roadmap |
| `infrastructure/nginx/`, `docker-compose.yml` | Local/dev stack (MySQL, Redis, MinIO, OCR, optional Ollama, Nginx) |
| `.github/workflows/deploy.yml` | Production deployment (see §7) |

### Shared domain code
Business rules that both sides need (time zones, country → time zone list, status workflows, RBAC permissions, money, SMS/dispatch-message parsing, exports) are written **once** in `backend/src/domain/` and copied to `frontend/src/shared/` by:

```bash
cd backend && npm run sync:frontend     # never edit frontend/src/shared/* by hand
npm run check:sync                      # CI-style check that copies are up to date
```

---

## 2. Multi-tenancy (companies)

Every business record belongs to a **Company** (tenant) through `companyId`.

1. A company submits **Request access** on the public site (`/request-access`) → a `CompanyApplication`.
2. A platform admin reviews it in the **Platform portal** (`/platform/applications`) and approves it.
3. Approval creates the `Company` (country + its main time zone), the owner `User`, a `CompanyMembership`, onboarding progress and default settings, then emails an activation link.
4. The owner activates at `/activate-account` (sets a password) and works in `/app/<company-slug>/…`.

On the API, `requireAuth` validates the JWT and `requireTenant` loads the caller's **live, ACTIVE membership** for the active company — the company id is never trusted from the request body. Every query must filter by `req.tenant.companyId`.

### Roles
Company membership roles (`COMPANY_OWNER`, `COMPANY_ADMIN`, `DISPATCHER_ADMIN`, `OFFICE_STAFF`, `DRIVER`, `GARAGE_SUPERVISOR`, `MANAGEMENT`, …) map to two layers (`backend/src/middleware/auth.ts`):

- **Abilities** (UI-level, `domain/rbac/abilities.ts`): `super_admin`, `admin`, `dispatcher`, `driver`, `client`, `report_viewer` → e.g. `dispatch`, `settings`, `live_map`, `delete_jobs`. The sidebar and most operations routes use `requireAbility(...)`.
- **Permissions** (fine-grained, `domain/rbac/permissions.ts`): e.g. `settings.manage`, `users.manage`, `timesheets.approve`. Used by `requirePermission(...)`.

Platform admins (`isPlatformAdmin`) use `/platform/*` and are separate from company roles. Full matrix: `docs/role-permissions.md`.

---

## 3. What users see (frontend routes)

| Area | Route | Main file |
|---|---|---|
| Public site, request access, application status, activation | `/`, `/request-access`, `/application-status`, `/activate-account` | `pages/public/PublicPages.tsx` |
| Login (staff + drivers) | `/login` | `pages/LoginPage.tsx` |
| Platform admin | `/platform/dashboard`, `applications`, `companies`, `audit` | `pages/platform/PlatformPages.tsx` |
| Company dashboard | `/app/:slug/dashboard` | `pages/DashboardPage.tsx` |
| Dispatch board (+ recycle bin) | `/app/:slug/dispatch` | `pages/DispatchPage.tsx` |
| Fleet (trucks), drivers, clients | `/app/:slug/trucks`, `drivers`, `clients` | `pages/MasterDataPages.tsx` |
| Job / gas / other bills | `/app/:slug/bills/job` · `gas` · `other` | `pages/OperationsPages.tsx` (`BillsPage`) |
| Weekly timesheets, maintenance, documents | `timesheets`, `maintenance`, `documents` | `OperationsPages.tsx`, `OfficePages.tsx` |
| Live map (Google Maps / MapLibre, Socket.IO) | `/app/:slug/map` | `OperationsPages.tsx` (`LiveMapPage`) |
| Reports & exports | `/app/:slug/reports` | `OperationsPages.tsx` |
| **Settings, Branding & Users** (region & time zone, notifications, users) | `/app/:slug/settings` | `OperationsPages.tsx` (`AppSettingsBrandingPage`), `features/settings/*` |
| Driver PWA (jobs, time, GPS, photos/tickets, profile) | `/app/:slug/driver` | `pages/DriverPwaPage.tsx`, `components/driver/*` |

The sidebar (`layouts/AppShell.tsx`) only shows items the user's abilities allow.

---

## 4. Backend map

`backend/src/app.ts` mounts every router under `/api/v1`:

| Router (`src/modules/`) | Responsibility |
|---|---|
| `health.routes.ts` | `/health` (used by deploy health checks) |
| `public.routes.ts` | Company applications, status lookup, activation (rate-limited) |
| `platform.routes.ts` | Platform admin: review/approve applications, companies, platform audit |
| `auth.routes.ts` | Login, refresh, logout, `/users/me`, preferences, password change |
| `company.routes.ts` | Company profile (country, time zone, currency…), invitations, members |
| `dashboard.routes.ts` | Dashboard KPIs |
| `masterData.routes.ts` | Trucks, drivers, clients and other reference data |
| `operations.routes.ts` | Jobs/dispatch, bills, timesheets, live map, app settings, reports/exports (largest module) |
| `office.routes.ts` | Office verification, weekly timesheet building |
| `garageReports.routes.ts` | Maintenance / garage reports |
| `admin.routes.ts` | Company user management |

Supporting code: `middleware/` (auth, tenant, errors), `services/` (audit log, email, notifications/web push, translation, job recycle bin), `domain/` (pure, tested business rules), `config/env.ts` (all environment variables, validated with zod).

**Database:** `backend/prisma/schema.prisma` (~90 models). Key ones: `Company`, `CompanyMembership`, `User`, `Driver`, `Truck`, `Client`, `Job`, `BillReceipt`, `Timesheet`, `GpsLocation`, `AppSetting`, `AuditLog`.

**Time zones:** stored instants are UTC. The company's IANA zone (`Company.timeZone`, set from its country in Settings → Region) is used for "today", dispatch-message dates and weekly timesheets.

---

## 5. Running locally

Requirements: Node ≥ 22.18 (24 in production), MySQL 8, optionally Docker, Python 3.12 + Tesseract (OCR only).

```bash
cp .env.example .env
cp backend/.env.example backend/.env       # DATABASE_URL, AUTH_SECRET, SMTP_*, …
cp frontend/.env.example frontend/.env     # VITE_API_BASE_URL, VITE_GOOGLE_MAPS_API_KEY (optional)

docker compose up -d mysql redis minio     # or point DATABASE_URL at your own MySQL

cd backend
npm install
npx prisma generate
npm run db:migrate                         # dev migrations
npm run db:seed
npm run dev                                # API on PORT (default 5000)

cd ../frontend
npm install
npm run dev                                # Vite dev server
```

## 6. Checks before pushing

```bash
cd backend  && npm run typecheck && npm test && npm run check:sync
cd frontend && npm run typecheck && npm test && npm run build
```
(`backend: npm run check` also runs the Python OCR tests.)

---

## 7. Deployment — read before pushing to `main`

**Every push to `main` deploys to production automatically** (`.github/workflows/deploy.yml`, GitHub Actions → SSH to the CloudPanel server):

1. **Backend** (`api.dpfleetcore.com`): `git reset --hard origin/main` → `npm ci` → `npx prisma generate` → **`npx prisma db push`** → `pm2 reload dpfleetcore-api` → health check.
2. **Frontend** (`www.dpfleetcore.com`): writes `.env.production` (API URL + Google Maps key secret) → `npm ci` → `npm run build` → `pm2 reload dpfleetcore-web`.

Consequences:
- **Schema changes in `schema.prisma` are applied to the production database on push** via `prisma db push` (not via `prisma/migrations`). Make schema changes additive (new nullable / defaulted columns) and review them before pushing; a destructive change can drop production data.
- Work that should not go live yet must stay on a branch.
- One-off data scripts in `backend/scripts/` (e.g. `import-fmj-fleet.ts`) are **not** run by the deploy; run them manually on the server, dry-run first.

---

## 8. Further docs

`docs/system-architecture.md` · `multi-tenant-architecture.md` · `database-design.md` · `api-specification.md` · `role-permissions.md` · `requirements-analysis.md` · `assumptions-and-decisions.md` · `known-limitations.md` · `UPDATES-CHECKLIST.md` · `backend/README.md` · `frontend/README.md`
