# Changelog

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
