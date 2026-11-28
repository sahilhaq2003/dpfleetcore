# API Specification (v1). Planned contract, not yet implemented

Base path `/api/v1`. JSON. Auth uses `Authorization: Bearer <access JWT>` plus a refresh cookie. Every list endpoint supports `?page&pageSize(≤100)&sort=field:asc|desc&q=` plus resource filters, all applied server-side. Errors are returned as `{ "error": { "code", "messageKey", "details", "correlationId" } }`. Mutations accept an `Idempotency-Key` header. Optimistic concurrency uses `If-Match: <version>`, and a stale version gets `409 VERSION_CONFLICT`. Once built, the OpenAPI document is served at `/api/docs`.

| Area | Method & path | Permission | Notes |
|---|---|---|---|
| Auth | POST /auth/login | public (rate-limited) | email + password |
| | POST /auth/otp/request · /auth/otp/verify | public (rate-limited) | 503 `SMS_NOT_CONFIGURED` when no provider |
| | POST /auth/refresh · /auth/logout | session | rotates or revokes the refresh token |
| | POST /auth/password/forgot · /auth/password/reset | public | |
| | POST /auth/invitations/:token/accept | public | invite-only registration |
| Users | GET/POST /users · PATCH /users/:id · POST /users/:id/{activate,deactivate} | users.manage | |
| | POST /users/invitations | users.manage | |
| | GET/PATCH /users/me · /users/me/preferences · GET/DELETE /users/me/sessions/:id | self | language, time zone, notifications |
| Roles | GET /roles · PUT /roles/:key/permissions | roles.manage | audited |
| Dashboard | GET /dashboard?date= | reports.read or jobs.read.all | separate units; `unavailable` instead of 0 |
| Master data | CRUD /clients, /drivers, /trucks, /trailers, /master-data/{equipment-types,work-types,materials,billing-methods,expense-categories,maintenance-categories,technicians,locations} | masterdata.manage, clients.manage, … | deactivate instead of delete when referenced (409 `REFERENCED`) |
| Jobs | GET/POST /jobs · GET/PATCH /jobs/:id · POST /jobs/:id/{cancel,duplicate} | jobs.* | duplicate copies the plan only |
| | POST /jobs/:id/assignments · PATCH /assignments/:id | jobs.assign | `?dryRun=true` returns conflicts; overrides need `overrideReason` |
| | GET /dispatch/board?from&to&client&driver&truck&status | jobs.read.all | |
| | GET /dispatch/recommendations?jobId | jobs.assign | explainable ranking |
| Driver | GET /me/assignments?scope=today\|upcoming\|history | jobs.read.own | |
| Time | POST /time-events (single) · POST /time-events:sync (batch) | time.record.own | per-event outcomes |
| | POST /time-corrections · POST /time-corrections/:id/{approve,reject} | request.own / correction.approve | originals superseded, never deleted |
| GPS | POST /gps (batch) | gps.write.own | 409 outside an authorized period |
| | GET /gps/latest | gps.read.all | each fix carries freshness |
| Documents | POST /documents (multipart) · GET /documents/:id/url | documents.upload.own / read | 5-minute signed URL |
| Tickets | GET /tickets · PATCH /tickets/:id · POST /tickets/:id/{verify,return,unreadable,request-documents} | tickets.* | corrections logged per field |
| Duplicates | GET /duplicates · POST /duplicates/:id/resolve | duplicates.resolve | |
| Fuel / expenses | CRUD /fuel · /expenses · POST …/{verify,reject} | expenses.* | |
| FX | GET/POST /settings/exchange-rates · POST …/:id/approve | exchange_rates.manage | |
| Timesheets | POST /timesheets:generate · GET /timesheets · POST /timesheets/:id/{submit,approve,return,reopen} | timesheets.* | reopen needs a reason |
| Maintenance | CRUD /maintenance/work-orders (+ parts, labour, attachments) · POST /trucks/:id/{enter-garage,release,out-of-service} | maintenance.manage / trucks.release | |
| | CRUD /maintenance/schedules | maintenance.manage | |
| Reports | GET /reports/{drivers,clients,fleet,office} | reports.read | |
| Exports | POST /exports {kind, format, filters, templateId} → file · GET /exports/history | exports.create | audited, formula-safe |
| AI | POST /ai/sms-extractions · GET /ai/sms-extractions/:id · POST …/:id/review | sms.extract | never creates jobs |
| Notifications | GET /notifications · POST /notifications/:id/read · POST /notifications/read-all | self | |
| Settings | GET/PUT /settings/:key · GET/PUT /settings/integrations/:key | settings.manage | `provisional` flag shown |
| Audit | GET /audit-logs?entityType&entityId&actor&from&to | audit.read | read-only |
| Health | GET /health · /health/ready | public / internal | reports DB, Redis, OCR and Ollama separately |

**Socket.IO rooms:** `user:<id>`, `driver:<id>`, `office`, `garage`. **Events:** `assignment.changed`, `job.changed`, `time.event`, `gps.fix`, `document.status`, `notification.created`, `truck.status`.
