# Implementation Roadmap

The phases follow MDP §40. A phase is "done" only when it meets the Definition of Done (MDP §42), with passing automated tests.

| Phase | Scope | State | Next concrete step |
|---|---|---|---|
| 1 Requirements & architecture | Traceability, architecture, DB design, repo, Docker, shared schemas | **Mostly done.** Docs, schema, separate `backend/` & `frontend/` projects, and compose are written; domain engine is tested | Run `npm install` in `backend/` and `frontend/`, `npx prisma validate`, `npx prisma migrate dev`, `docker compose config`; commit lockfiles |
| 2 UI foundation & auth | Design system, layouts, auth, invitations, RBAC, i18n, users | i18n catalogues and RBAC model tested; nothing else | Express app skeleton (helmet, pino, error envelope, Zod), auth module with Argon2id, refresh rotation, invitations; React shell with i18next and tokens |
| 3 Core dispatch | Master data, jobs, multi-truck assignment, board, real-time notifications | Conflict engine and state machines tested | `/jobs`, `/assignments` with transactional conflict checks; board UI; Socket.IO rooms |
| 4 Driver operations | PWA, time actions, breaks, completion, uploads, corrections | Time engine and offline reconciliation tested | `/time-events:sync`, Dexie queue, driver screens |
| 5 Office operations | Tickets, expenses, verification, timesheets, exports | Weekly builder, CSV, totals, FX tested | ExcelJS writer from the shared row model; review workspace |
| 6 Intelligent local processing | SMS extraction, Ollama, OCR, duplicates, review workspace | **Rule engine, LLM guard rails and OCR service tested** | BullMQ OCR worker; Ollama benchmark run (D-11); handwriting engine evaluation (D-12) |
| 7 GPS & offline | Maps, tracking, live map, offline queues, native background | Not started | MapLibre map; `/gps`; Capacitor shell plus device test plan |
| 8 Fleet & garage | Register, work orders, schedules, release, reminders | State machines tested | `/maintenance/*`, release endpoint, reminder job |
| 9 Analytics & innovation | Reports, command centre, recommendations, inbox, health, search, palette | Recommendation engine tested | Report queries; command palette |
| 10 Hardening | Security, a11y, performance, E2E, backup/restore, docs | Not started | Playwright suite for AT-01…AT-11; restore drill |

**Session-to-session protocol:** start each session by reading `IMPLEMENTATION_STATUS.md`, run `cd backend && npm run check` (and `cd frontend && npm run typecheck && npm test`), then continue with the first "Next concrete step" that is not done.
