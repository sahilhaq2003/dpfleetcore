# System Architecture

## 1. Context

```
 Drivers (PWA / Capacitor)        Office, dispatch, garage, management (web)
          │  HTTPS + WSS                          │
          └──────────────► Nginx (TLS, headers) ◄─┘
                              │
                 ┌────────────┴────────────┐
                 │  API — Node 22 / Express │  REST /api/v1 + Socket.IO
                 │  TypeScript, Prisma, Zod │  RBAC + object-level checks
                 └──┬──────┬───────┬───────┘
         MySQL 8 ◄──┘      │       └──► MinIO/S3 (private bucket, signed URLs)
                      Redis + BullMQ workers
                   ┌───────┼──────────────┬──────────────┐
                   ▼       ▼              ▼              ▼
             OCR service  Ollama     Notifications   Scheduled jobs
             (Python,     (optional,  (SMTP / SMS /   (retention purge,
             internal)    internal)    Web Push)       maintenance reminders)
```

Every authoritative business rule lives in `backend/src/domain`: pure TypeScript with no dependencies and unit-tested in `backend/tests/domain`. A browser-safe subset of eight modules plus the `fr-CA`/`en-CA` locale files is copied into `frontend/src/shared` and `frontend/src/locales` via `cd backend && npm run sync:frontend` (verified by `npm run check:sync`) so `backend/` and `frontend/` remain completely independent projects with zero cross-folder imports. The frontend uses those copies to preview results, compute live timers, and hide unauthorized controls. **The API is authoritative.** It re-runs every rule inside the database transaction that writes the change.

## 2. Repository layout

| Path | Contents | State |
|---|---|---|
| `backend/src/domain` & `backend/src/i18n` | Authoritative domain rules: time engine, state machines, RBAC, decimal money and currency, billing totals, dispatch conflicts and recommendations, weekly timesheets, export serialization, duplicate keys, SMS extraction, LLM guard rails, fr-CA/en-CA catalogues | **Implemented and tested** (59 tests) |
| `backend/ocr-service` | Flask service: preprocessing (OpenCV), Tesseract fra+eng, form-template zones, checkbox and signature detection, receipt parser, perceptual hash | **Implemented and tested** (11 tests, real benchmark) |
| `backend/local-ai` | Ollama benchmark harness | Written, not run (no Ollama available) |
| `backend/prisma/schema.prisma` | 68 tables | Written; structural lint passes; `prisma validate` not yet run |
| `backend/src/{modules,services,...}` | Express API modules, workers, sockets | Not started (placeholder folders) |
| `frontend/src/shared` & `frontend/src/locales` | Browser-safe copies of 8 domain modules + fr-CA/en-CA locales (synced from `backend/`) | **Synced and verified** (`check:sync` + locale parity test) |
| `frontend/src/{app,pages,features,...}` | React app, driver PWA | Not started (placeholder folders) |

## 3. Request pipeline (API)

`helmet` → CORS allow-list → `pino-http` with a correlation ID → rate limit (stricter on `/auth/*`) → cookie/JWT auth → `requirePermission(perm)` → Zod validation → controller → service (Prisma `$transaction`, with optimistic `version` checks) → audit log → domain event (Socket.IO room plus notification queue) → consistent error envelope `{ error: { code, messageKey, details, correlationId } }`.

## 4. Key flows

### 4.1 Paste-to-job (R-AI-01..08)
1. `POST /api/v1/ai/sms-extractions` runs `extractSms()` synchronously (milliseconds), so the result is available even with Ollama down.
2. If `LOCAL_AI_ENABLED`, a BullMQ job asks Ollama for the fields that are still **missing**. `validateLlmOutput` + `mergeLlmOutput` accept only grounded values into empty fields, and those are always marked *to confirm*. The result is pushed to the browser over Socket.IO.
3. The dispatcher edits and confirms. Each confirmation or edit is written to `extraction_review_history`. Only then does `POST /jobs` create a **Draft** job. The model has no route to create jobs, assignments or rates.

### 4.2 Assignment (R-STS-04..06, AT-02, AT-07)
Inside one transaction: `SELECT … FOR UPDATE` on the truck and on the driver's overlapping bookings, then `checkAssignment()`, then `resolveConflicts()` (blocks always stop; warnings need `jobs.override_conflict` plus a reason, which is audited). Then the assignment and status history are written, followed by the truck status (`ASSIGNED`), the aggregate job status, and the audit record. After commit, a `JOB_ASSIGNED` notification goes to each driver. There is no acceptance step.

### 4.3 Time events and offline sync (R-TIME-*, R-OFF-01, AT-03/04)
The driver PWA writes every tap to IndexedDB (Dexie) with a UUID idempotency key, the device time and any GPS fix, then posts batches to `POST /time-events:sync`. The server runs `reconcileOfflineBatch()`. The unique index on `time_events.idempotency_key` guarantees no double-processing even under concurrent retries. The server then recomputes durations with `computeAssignmentDurations()` and stores `travelSec`, `netWorkSec` and `breakSec` on the assignment. Every queued event gets an outcome: ACCEPTED, DUPLICATE, CONFLICT or REJECTED. The device keeps "pending" separate from "saved".

### 4.4 Documents and OCR (R-OCR-*, R-VER-*, AT-05)
Upload (multipart, size and magic-byte checks) → SHA-256 → private object storage → `documents` row → malware scan hook → BullMQ `ocr` queue → OCR service → immutable `document_extractions` row → structured draft (ticket or receipt) → review workspace → corrections in `document_corrections` → verification. Duplicates are flagged in `duplicate_flags` and never auto-deleted.

### 4.5 Garage (R-GAR-*, AT-08)
Opening a work order sets the truck to `IN_GARAGE` (history and audit), and dispatch now warns. Completing the work order does **not** release the truck. `POST /trucks/:id/release` requires `trucks.release`, writes history, and notifies dispatch.

## 5. Aggregate job status rule
Implemented in `aggregateJobStatus()`:
1. No assignments → Draft.
2. All cancelled → Cancelled. Otherwise cancelled assignments are ignored.
3. Any active assignment → In progress, or On break if every active assignment is on break, or En route if all active are en route and none has finished.
4. Otherwise the least-advanced status of Draft < Assigned < Completed < Under review < Verified.

## 6. Time handling
- Instants: UTC `DATETIME(3)`. Durations: integer seconds. Displayed hours: `secondsToHours()` (exact, half-up).
- Day grouping and display use the IANA zone of the job or driver (default `America/Toronto`).
- An overnight shift belongs to its start day, as on the *Registre allégé*.
- DST: durations come from UTC instants, so a fall-back night correctly adds an hour and a spring-forward night loses one (tested). Ambiguous or non-existent local times typed during corrections are flagged by `localToUtc()` for confirmation.

## 7. Security architecture
See `role-permissions.md` and MDP §33. Highlights:
- Argon2id passwords. Short-lived access JWT in memory plus a rotating refresh token in an httpOnly SameSite=strict cookie, hashed in `authentication_sessions` so sessions can be revoked.
- OTP: 6 digits, stored hashed, 5-minute TTL, 5 attempts, per-phone and per-IP rate limits. When no SMS provider is configured, OTP login is disabled and the UI shows "configuration required".
- Object-level checks via `canAccessDriverResource()` on every driver-owned resource.
- Documents are only reachable through 5-minute signed URLs. Buckets are private.
- `audit_logs` is append-only (grants plus triggers, see `backend/infrastructure/mysql/init`).
- OCR and Ollama are reachable only on the internal Docker network. OCR also requires a shared token.

## 8. GPS and background location
The browser Geolocation API only works while the PWA is in the foreground. iOS Safari PWAs cannot track location in the background, and Android Chrome stops after a short period. Continuous background tracking therefore needs the Capacitor shell with a native background-geolocation plugin. That must be verified on physical iOS and Android devices before it is marked complete (R-GPS-05). Tracking runs only between Start job / En route and Finish job (`authorized periods`). Every fix carries accuracy and timestamp. The office map labels a fix as fresh, stale, unavailable or permission-denied, and never interpolates.
