# Veloce Fleet — Multi-Tenant SaaS Architecture

## Three Application Access Levels

1. **Level 1 — Public Website (`/`, `/request-access`, `/application-status`, `/activate-account`, `/login`)**
   - Unauthenticated commercial SaaS landing page (bilingual `fr-CA` / `en-CA`).
   - Company Access Request form (`POST /api/v1/public/company-applications`) creates a `CompanyApplication` (`VF-APP-YYYY-NNNNNN`) with hashed single-use email verification token (`emailVerifyTokenHash`). Never grants immediate operational access.
   - Secure Application Status lookup (`GET /api/v1/public/company-applications/status`) requires reference + verified email/token and never exposes internal admin notes.
   - Single-use Account Activation (`POST /api/v1/auth/activate-invitation`) validates hashed invitation token, hashes password with Argon2id, activates membership and company workspace, and launches the onboarding wizard.

2. **Level 2 — Platform Super Administrator Portal (`/platform/*`)**
   - Protected by `requireAuth` + `requirePlatformAdmin` (`User.isPlatformAdmin === true`).
   - Completely separate dark-navy UI (`PlatformShell.tsx`) and `platform_audit_logs` table.
   - Transactional approval (`POST /api/v1/platform/applications/:id/approve`) creates `Company` (unique slug), `CompanyEntitlement`, `CompanyOnboardingProgress`, default `CompanySetting` rows, and an `INVITED` `CompanyMembership` for the proposed owner. Concurrent/duplicate approvals are rejected (`409 ALREADY_APPROVED`).
   - Full lifecycle controls: Start Review, Approve, Reject (reason + applicant explanation), Request Additional Information, Internal Notes, Suspend (revokes active sessions), Reactivate, Archive, and Entitlements.

3. **Level 3 — Tenant-Isolated Company Workspace (`/app/:companySlug/*`)**
   - Protected by `requireAuth` + `requireTenant` + `requirePermission`.
   - `requireTenant` derives `companyId` strictly from the verified JWT + live MySQL `CompanyMembership` (`ACTIVE`) and `Company` (`ACTIVE`) check. Request-body `companyId` is never trusted.
   - All operational tables (`clients`, `drivers`, `trucks`, `jobs`, `job_assignments`, `time_events`, `gps_locations`, `documents`, `job_tickets`, `fuel_receipts`, `expenses`, `timesheets`, `maintenance_work_orders`, `audit_logs`, `export_history`, `notifications`) are scoped by `companyId` with tenant-aware composite unique constraints (`(companyId, unitNumber)`, `(companyId, plate)`, `(companyId, jobNumber)`, `(companyId, name)`, etc.).
   - Uploaded documents are stored under private tenant prefixes `storage/companies/<companyId>/<documentType>/<id><ext>` and served only after tenant ownership verification.

## Bootstrap & Migration Commands

```bash
cd backend
npx prisma migrate deploy
npx tsx scripts/migrate-existing-to-tenant.ts
node --test tests/integration/multi-tenant.test.ts
```

- Default migrated tenant for existing data: `veloce-transport` (`Veloce Transport Inc.`).
- Bootstrapped Platform Super Admin (dev): `superadmin@veloce.local` / `VeloceAdmin2026!` (override with `PLATFORM_ADMIN_PASSWORD`).
