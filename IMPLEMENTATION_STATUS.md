# Implementation Status

_Last updated: 2026-11-28 (session 2 — separated `backend/` and `frontend/` projects)_

## Verified this session
| Command | Result |
|---|---|
| `cd backend && npm test` (node:test, Node 24.4) | **59 / 59 pass** |
| `cd backend && npm run check:sync` | **Pass** (8 shared modules + 2 locales in sync) |
| `cd backend && node scripts/gen-role-matrix.ts` | **Pass** (49 permissions × 5 roles → `docs/role-permissions.md`) |
| `cd frontend && npm test` (node:test, Node 24.4) | **1 / 1 pass** (fr-CA / en-CA key parity) |
| `cd backend && npm run typecheck` | Pending `npm install` (no local `tsc` binary installed; session 1 passed 0 errors with tsc 6.0.2) |
| `cd backend && npm run test:ocr` | Pending Python deps (`pytest` / Tesseract not installed in Windows host; session 1 passed 11 / 11) |
| `cd frontend && npm run typecheck` | Pending `npm install` (no local `tsc` binary installed) |
| Prisma structural lint | 68 models in `backend/prisma/schema.prisma`, no relation errors (`prisma validate` **not run**) |

## Module status
| Module | Domain logic (`backend/src/domain` / `backend/ocr-service`) | DB schema | API | UI | Overall |
|---|---|---|---|---|---|
| Auth & users | RBAC matrix, object-level checks ✔ tested | ✔ | ✘ | ✘ | In progress |
| i18n | fr-CA/en-CA catalogues, parity test ✔ (synced to `frontend/src/locales`) | ✔ | — | ✘ | In progress |
| Master data | Extraction dictionaries ✔ | ✔ | ✘ | ✘ | In progress |
| Dispatch | State machines, aggregate status, conflicts, overrides, recommendations ✔ | ✔ | ✘ | ✘ | In progress |
| Time engine | UTC/DST, breaks, overnight, travel/paid/billable, corrections ✔ | ✔ | ✘ | ✘ | In progress |
| Offline sync | Idempotent reconciliation, conflicts ✔ | ✔ | ✘ | ✘ | In progress |
| SMS → job | Rule engine (FR/EN), A/B/C + 9 unseen tests, LLM guard rails ✔ | ✔ | ✘ | ✘ | In progress |
| Local LLM | Prompt, schema, grounding merge ✔; benchmark harness in `backend/local-ai/` | — | ✘ | — | Blocked (no Ollama) |
| OCR | Preprocessing, template zones, checkboxes, signatures, receipts, dhash, HTTP service ✔ | ✔ | worker ✘ | ✘ | In progress |
| Tickets & verification | Duplicate keys ✔ | ✔ | ✘ | ✘ | In progress |
| Fuel & expenses | Decimal money, FX conversion ✔ | ✔ | ✘ | ✘ | In progress |
| Timesheets | Weekly builder, workflow, lock/reopen ✔ | ✔ | ✘ | ✘ | In progress |
| Exports | Row model, template, CSV/TSV, formula guard ✔ | ✔ | XLSX ✘ | ✘ | In progress |
| Fleet & garage | Truck and work-order machines; release rule ✔ | ✔ | ✘ | ✘ | In progress |
| GPS & maps | — | ✔ | ✘ | ✘ | Not started · Device testing |
| Notifications | — | ✔ | ✘ | ✘ | Not started · Blocked (SMTP/SMS config) |
| Reports & dashboard | Unit-safe totals ✔ | — | ✘ | ✘ | In progress |
| Audit | Append-only design (`backend/infrastructure/mysql/init`) | ✔ | ✘ | ✘ | In progress |

## Resume here (next session, with package installs enabled)
1. `cd backend && npm install` and `cd frontend && npm install` → commit lockfiles. Fix any version that doesn't resolve.
2. Run `cd backend && npm run check` and `cd frontend && npm run typecheck && npm test`.
3. `cd backend && npx prisma validate && npx prisma migrate dev --name init` against `docker compose up -d mysql redis minio ocr`.
4. Build `backend/src/`: app skeleton → auth → master data → jobs/assignments (using `src/domain` conflict and state logic) → time-events sync → documents and OCR worker.
5. Build `frontend/src/`: shell, design tokens, i18n → login → dispatch board → SMS workspace → driver PWA (using `src/shared` and `src/locales`).
6. Playwright AT-01…AT-11 in `frontend/tests/e2e/`.
