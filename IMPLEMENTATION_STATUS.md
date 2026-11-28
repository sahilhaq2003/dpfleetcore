# Implementation Status

_Last updated: 2026-11-28 (session 1)_

## Verified this session
| Command | Result |
|---|---|
| `npm run typecheck:shared` (tsc 6.0.2, strict) | 0 errors |
| `npm run test:shared` (node:test, Node 22.23) | **59 / 59 pass** |
| `npm run test:ocr` (pytest 9) | **11 / 11 pass** |
| `npm run bench:ocr` | FMJ ticket: 4/13 fields exact (layout fields pass; handwriting fails). See `docs/ocr-benchmark.md` |
| Prisma structural lint | 68 models, no relation errors (`prisma validate` **not run**) |

## Module status
| Module | Domain logic (`packages/shared` / `services`) | DB schema | API | UI | Overall |
|---|---|---|---|---|---|
| Auth & users | RBAC matrix, object-level checks ✔ tested | ✔ | ✘ | ✘ | In progress |
| i18n | fr-CA/en-CA catalogues, parity test ✔ | ✔ | — | ✘ | In progress |
| Master data | Extraction dictionaries ✔ | ✔ | ✘ | ✘ | In progress |
| Dispatch | State machines, aggregate status, conflicts, overrides, recommendations ✔ | ✔ | ✘ | ✘ | In progress |
| Time engine | UTC/DST, breaks, overnight, travel/paid/billable, corrections ✔ | ✔ | ✘ | ✘ | In progress |
| Offline sync | Idempotent reconciliation, conflicts ✔ | ✔ | ✘ | ✘ | In progress |
| SMS → job | Rule engine (FR/EN), A/B/C + 9 unseen tests, LLM guard rails ✔ | ✔ | ✘ | ✘ | In progress |
| Local LLM | Prompt, schema, grounding merge ✔; benchmark harness written | — | ✘ | — | Blocked (no Ollama) |
| OCR | Preprocessing, template zones, checkboxes, signatures, receipts, dhash, HTTP service ✔ | ✔ | worker ✘ | ✘ | In progress |
| Tickets & verification | Duplicate keys ✔ | ✔ | ✘ | ✘ | In progress |
| Fuel & expenses | Decimal money, FX conversion ✔ | ✔ | ✘ | ✘ | In progress |
| Timesheets | Weekly builder, workflow, lock/reopen ✔ | ✔ | ✘ | ✘ | In progress |
| Exports | Row model, template, CSV/TSV, formula guard ✔ | ✔ | XLSX ✘ | ✘ | In progress |
| Fleet & garage | Truck and work-order machines; release rule ✔ | ✔ | ✘ | ✘ | In progress |
| GPS & maps | — | ✔ | ✘ | ✘ | Not started · Device testing |
| Notifications | — | ✔ | ✘ | ✘ | Not started · Blocked (SMTP/SMS config) |
| Reports & dashboard | Unit-safe totals ✔ | — | ✘ | ✘ | In progress |
| Audit | Append-only design | ✔ | ✘ | ✘ | In progress |

## Resume here (next session, with package installs enabled)
1. `npm install` → commit `package-lock.json`. Fix any version that doesn't resolve.
2. `npx prisma validate && npx prisma migrate dev --name init` against `docker compose up -d mysql redis minio ocr`.
3. Build `apps/api`: app skeleton → auth → master data → jobs/assignments (using `@veloce/shared` conflict and state logic) → time-events sync → documents and OCR worker.
4. Build `apps/web`: shell, design tokens, i18n → login → dispatch board → SMS workspace → driver PWA.
5. Playwright AT-01…AT-11.
