# Requirements Traceability Matrix

Status legend: **Tested** = automated tests executed and passing · **In progress** = the domain layer is implemented and tested, but the API/UI layers are not built yet · **Not started** · **Blocked (ext. config)** · **Business confirmation** · **Device testing**.

Test references: `S:core` = `backend/tests/domain/core.test.ts`, `S:sms` = `backend/tests/domain/sms.test.ts`, `S:i18n` = `backend/tests/domain/i18n.test.ts`, `O:` = `backend/ocr-service/tests/test_ocr.py`. API endpoints and screens are the planned design (see `api-specification.md`); none are built yet.

| ID | Requirement (short) | Module | DB table(s) | API endpoint | Screen | Test | Status |
|---|---|---|---|---|---|---|---|
| R-GEN-01 | Bilingual QC/US carrier platform | all | — | — | all | S:i18n | In progress |
| R-GEN-02 | Single system replacing paper | all | — | — | all | — | In progress |
| R-GEN-03 | End-to-end core workflow | all | — | — | all | E2E (planned) | Not started |
| R-GEN-04 | Stage 1 + Stage 2 in scope | roadmap | — | — | — | — | In progress |
| R-GEN-05 | Not an ELD | docs | — | — | Settings/About | — | Implemented (docs) |
| M-GEN-06 | No Claude/paid AI at runtime | ai | — | — | — | repo has no Anthropic deps | Tested (by inspection) |
| R-ROLE-01 | Dispatcher/Admin rights | rbac | roles, role_permissions | all | all | S:core RBAC | In progress |
| R-ROLE-02 | Office staff rights | rbac | " | " | " | S:core RBAC | In progress · Business confirmation (D-07) |
| R-ROLE-03 | Driver sees own data only | rbac | " | " | Driver app | S:core "driver isolation" | In progress |
| R-ROLE-04 | Garage supervisor rights | rbac | " | " | Garage | S:core RBAC | In progress |
| R-ROLE-05 | Management: reports + audit | rbac | " | " | Reports, Audit | S:core RBAC | In progress |
| R-ROLE-06 | Driver can't change client/truck/rate/assignment | rbac | — | PATCH guards | Driver app | S:core `driverPatchViolations` | In progress |
| R-SEC-01 | Server-side enforcement | api middleware | — | all | — | — | Not started |
| M-ROLE-07 | Object-level authorization | rbac | — | all driver-owned | — | S:core | In progress |
| R-AUTH-01 | Invite by email/phone | auth | invitations | POST /users/invitations | Users | — | Not started |
| R-AUTH-02 | Email/password or phone OTP | auth | users, otp_challenges | POST /auth/* | Login | — | Not started · Blocked (SMS provider) |
| R-AUTH-03 | No self-registration | auth | invitations | — | — | — | Not started |
| R-AUTH-04 | Secure OTP/session | auth | authentication_sessions | /auth/* | — | — | Not started |
| M-AUTH-05 | Reset, revoke, (de)activate, Argon2id | auth | users, sessions | /auth, /users | Users, Profile | — | Not started |
| M-AUTH-06 | Real SMS provider, no fake OTP | notifications | notification_deliveries | — | Settings › Integrations | — | Blocked (ext. config) |
| R-I18N-01 | fr-CA default, en-CA per user | i18n | user_preferences | PATCH /users/me/preferences | Profile | S:i18n | In progress |
| R-I18N-02 | Translate statuses/messages | i18n | — | — | all | S:i18n (key parity + coverage) | In progress |
| R-I18N-03 | Preserve original French text | sms, jobs | jobs.original_sms, safety_instructions | — | Job detail | S:sms (verbatim safety, pending text) | In progress |
| R-I18N-04 | CAD, L, t, 24 h, local TZ | shared | — | — | all | S:core (zones, decimals) | In progress |
| R-NAV-01 | Office navigation | web | — | — | Shell | — | Not started |
| R-NAV-02 | Driver navigation | web | — | — | Driver shell | — | Not started |
| R-JOB-01 | Job fields | dispatch | jobs, job_stops | POST/PATCH /jobs | Job form | — | In progress (schema) |
| R-JOB-02 | Multiple stops | dispatch | job_stops | /jobs/:id/stops | Job form | — | In progress (schema) |
| R-JOB-03 | Multiple independent truck assignments | dispatch | job_assignments | /jobs/:id/assignments | Job detail | S:core aggregate status | In progress |
| R-MD-01 | Editable clients | master data | clients | /clients | Clients | — | In progress (schema/seed) · Business confirmation (D-03) |
| R-MD-02 | Work types | master data | work_types | /master-data/work-types | Settings | — | In progress (seed) |
| R-MD-03 | Equipment types | master data | equipment_types, trailers | /master-data/equipment-types | Settings | S:sms | In progress · Business confirmation (D-02) |
| R-MD-04 | Configure without code changes | master data | all master tables, extraction_rule_configurations | /master-data/* | Settings | S:sms "custom dictionaries" | In progress |
| R-MD-05 | Preserve historical labels | dispatch | jobs.*_snapshot | — | — | — | In progress (schema) |
| R-BIL-01 | Hourly / tonne / trip | billing | billing_methods | — | Job form | S:core, S:sms | In progress |
| R-BIL-02 | Quantities apart from paid hours | billing | job_assignments.actual_* | — | — | S:core `totalsByBasis` | In progress |
| R-BIL-03 | Mixed billing needs approval | billing | job_billing_items | POST /jobs/:id/billing-items/:id/approve | Job detail | S:sms mixed billing | In progress |
| R-BIL-04 | Rates blank; never from SMS | billing, sms | client_rates | — | — | S:sms injection test, S:core revenue | In progress · Business confirmation (D-06) |
| R-STS-01 | Lifecycle | dispatch | job_assignments, assignment_status_history | — | Board | S:core status machines | In progress |
| R-STS-02 | Cancelled separate | dispatch | " | POST /jobs/:id/cancel | Job detail | S:core | In progress |
| R-STS-03 | No accept/reject | dispatch | — | — | Driver app | S:core "no accept/reject" | In progress |
| R-STS-04 | Notify driver on assign/change | notifications | notifications | — | Driver app | — | Not started |
| R-STS-05 | Edit/reassign with audit | dispatch | audit_logs | PATCH /assignments/:id | Board | — | Not started |
| R-STS-06 | Overlap / unavailable warnings | dispatch | — | POST /assignments (dry-run) | Board | S:core dispatch safeguards | In progress |
| M-DSP-07 | Override = permission + reason + audit | dispatch | job_assignments.override_* | " | Board | S:core `resolveConflicts` | In progress |
| R-BRD-01..04 | Board views, filters, panels, at-a-glance | web | — | GET /jobs, /dispatch/board | Dispatch board | — | Not started |
| R-BRD-05 | Duplicate without tickets/hours | dispatch | jobs.duplicated_from_id | POST /jobs/:id/duplicate | Job detail | — | Not started |
| M-BRD-06 | Drag-and-drop persisted + validated | web/api | — | PATCH /assignments/:id | Board | — | Not started |
| R-DRV-01..04 | Mobile driver UI, nav link, no accept | web PWA | — | GET /me/assignments | Driver Today | — | Not started |
| R-TIME-01 | Time actions | time | time_events | POST /time-events | Driver job | S:core | In progress |
| R-TIME-02 | Timestamp + GPS per event | time | time_events (lat/lng/accuracy/permission) | " | " | — | In progress (schema) |
| R-TIME-03 | Multiple breaks, overnight, multi-job | time | — | — | — | S:core (multi-break, overnight, DST) | In progress |
| R-TIME-04 | Elapsed work/break display | time | — | — | Driver job | S:core `elapsedNow` | In progress |
| R-TIME-05 | No overlapping jobs / double taps | time | time_events.idempotency_key | — | — | S:core sequences + offline duplicate | In progress |
| R-TIME-06 | Corrections with reason; originals kept | time | time_correction_requests, _history | /time-corrections | Driver + office | S:core superseded events | In progress |
| R-TIME-07 | Net = finish − start − breaks (11.50 example) | time | — | — | — | S:core "document example" | **Tested** |
| R-TIME-08 | Travel/paid/billable separate | time | job_assignments | — | — | S:core `paidAndBillable` | **Tested** · Business confirmation (D-04) |
| R-TIME-09 | UTC storage, local display, DST | time | DATETIME(3) UTC | — | — | S:core zones/DST | **Tested** |
| R-TIME-10 | No auto lunch / overtime | time | — | — | — | S:core "no automatic lunch" | **Tested** |
| R-GPS-01 | Office map last position | gps | gps_locations | GET /gps/latest | Command centre | — | Not started |
| R-GPS-02 | Authorized periods only | gps | — | POST /gps (rejects outside active assignment) | — | — | Not started |
| R-GPS-03 | Disclosure | web | user_preferences | — | Driver onboarding | — | Not started · Business confirmation (notice text) |
| R-GPS-04 | Stale/unavailable, no invented positions | gps/web | — | — | Map | — | Not started |
| R-GPS-05 | Background tracking on devices | mobile | — | — | — | — | Device testing |
| R-OFF-01 | Offline queue, sync w/o duplicates | sync | time_events, idempotency_records, synchronization_events | POST /time-events:sync | Driver app | S:core offline sync | In progress |
| R-UPL-01 | Trips/tonnes/notes on finish | dispatch | job_assignments.actual_* | POST /assignments/:id/completion | Driver finish | — | In progress (schema) |
| R-UPL-02..04 | Uploads with metadata | documents | documents | POST /documents | Driver uploads | O: sniff/size/HTTP | In progress |
| R-UPL-05 | Pending-document warning | documents | job_assignments.pending_documents | — | Driver + board | — | Not started |
| R-AI-01 | SMS → editable draft, original visible | sms | ai_extraction_records | POST /ai/sms-extractions | SMS workspace | S:sms | In progress |
| R-AI-02 | Missing/ambiguous flags; map suggestions | sms | — | " | " | S:sms (missing/ambiguous/geocodeQuery) | In progress |
| R-AI-03 | Human confirmation before assignment | sms/dispatch | extraction_review_history | — | " | — | In progress (design) |
| R-AI-04 | Never invent addresses/names/rates/dates | sms | — | — | — | S:sms (sparse, relative date, year, grounding) | **Tested** |
| R-AI-05 | Text is data (prompt injection) | sms, local-ai | — | — | — | S:sms injection + LLM guard rails | **Tested** |
| R-AI-06 | Example A | sms | — | — | — | S:sms AT-01a | **Tested** |
| R-AI-07 | Example B | sms | — | — | — | S:sms AT-01b | **Tested** |
| R-AI-08 | Example C | sms | — | — | — | S:sms AT-01c | **Tested** |
| M-AI-09 | Works without Ollama; schema-validated LLM; no write authority | sms | — | — | — | S:sms LLM guard rails | **Tested** (Ollama run itself: Blocked (ext. config)) |
| R-OCR-01 | Ticket field extraction | ocr | document_extractions, job_tickets | worker | Review workspace | O: ticket tests; benchmark | In progress (handwriting: see benchmark) |
| R-OCR-02 | Photo + values side by side | web | — | GET /documents/:id/url | Review workspace | — | Not started |
| R-OCR-03 | Blank when missing; signature ≠ identity | ocr | — | — | — | O: never fabricated; identity_verified=false | **Tested** |
| R-VER-01 | Correct and verify each field | tickets | document_corrections, ticket_verifications | PATCH /tickets/:id, POST …/verify | Review workspace | — | Not started |
| R-VER-02 | Low-confidence + hour discrepancies | tickets | — | — | " | O: statuses carry Tesseract conf | In progress |
| R-VER-03 | Duplicate ticket numbers / images | documents | duplicate_flags | — | Document inbox | S:core duplicates, O: dhash | In progress |
| R-VER-04 | Preserve original values + reviewer | tickets | document_extractions (immutable), document_corrections | — | — | — | In progress (schema) |
| R-VER-05 | Verified-only official totals | reports | — | — | — | S:core `totalsByBasis`, `selectRows` | In progress |
| R-FUEL-01 | Receipt fields | ocr/expenses | fuel_receipts | worker | Expenses | O: printed receipt tests | In progress |
| R-FUEL-02 | Manual correction, odometer | expenses | fuel_receipts, odometer_records | PATCH /fuel/:id | Expenses | — | Not started |
| R-FUEL-03 | Link job else truck | expenses | fuel_receipts.assignment_id/truck_id | — | — | — | In progress (schema) |
| R-FUEL-04 | Tolls/parking/other separate | expenses | expenses, expense_categories | /expenses | Expenses | — | In progress (schema) |
| R-FUEL-05 | Original currency; approved FX | expenses | exchange_rates | /settings/exchange-rates | Settings | S:core currency, O: USD/no-currency | **Tested** (domain) |
| R-XLS-01 | XLSX + CSV | exports | export_history | POST /exports | Export menu | S:core CSV | In progress (XLSX needs ExcelJS) |
| R-XLS-02 | Copy-to-clipboard rows | exports | — | — | Export menu | S:core TSV serializer | In progress |
| R-XLS-03 | One row per ticket | exports | job_tickets.document_ids | — | — | S:core `selectRows` | **Tested** |
| R-XLS-04 | Suggested columns | exports | — | — | — | S:core template | **Tested** |
| R-XLS-05 | Separate sheets; stable IDs; numeric cells | exports | job_tickets.stable_id | — | — | S:core numeric guard | In progress |
| R-XLS-06 | Column order configurable | exports | export_templates | /settings/export-templates | Settings | S:core template validation | In progress · Business confirmation (D-01) |
| R-DASH-01..04 | Dashboard counts, units apart, revenue only approved | dashboard | — | GET /dashboard | Dashboard | S:core billing totals | In progress |
| R-TS-01 | Weekly record from events | timesheets | timesheets, timesheet_days | POST /timesheets:generate | Timesheets | S:core weekly | In progress |
| R-TS-02 | Driver review, missing shifts, proof | timesheets | time_correction_requests, documents | /timesheets/:id | My timesheet | — | Not started |
| R-TS-03 | Timesheet columns | timesheets | timesheet_days | — | — | S:core weekly | In progress |
| R-TS-04 | Days without work included | timesheets | — | — | — | S:core "empty days included" | **Tested** |
| R-TS-05 | Sun–Sat, configurable | timesheets | system_settings | — | Settings | S:core Monday start | **Tested** |
| R-TS-06 | Draft→Submitted→Approved/Returned | timesheets | timesheet_approvals | POST /timesheets/:id/{submit,approve,return} | — | S:core machine | In progress |
| R-TS-07 | Review against tickets; correct with reason | timesheets | — | — | — | — | Not started |
| R-TS-08 | Approved locked; reopen audited | timesheets | timesheet_approvals, audit_logs | POST …/reopen | — | S:core lock/reopen | In progress |
| R-TS-09 | Payroll export, no wages | exports | — | POST /exports (TIMESHEETS) | — | — | Not started |
| R-FLT-01..03 | Truck register, statuses, history, guard | fleet | trucks, fleet_status_history | /trucks | Trucks | S:core truck machine + dispatch guard | In progress |
| R-GAR-01..02 | Work orders and statuses | maintenance | maintenance_* | /maintenance/work-orders | Garage | S:core WO machine | In progress |
| R-GAR-03 | Supervisor release, notify, no auto-release | maintenance | fleet_status_history | POST /trucks/:id/release | Garage | S:core "WO completion does not release" | In progress |
| R-GAR-04 | Service dates/odometer thresholds | maintenance | maintenance_schedules | — | Garage calendar | — | Not started |
| R-RPT-01..07 | Reports, filters, fuel economy guard, exports | reports | — | GET /reports/* | Reports | — | Not started |
| R-SEC-02 | Encryption transport/storage | infra | — | — | — | — | Not started |
| R-SEC-03 | Private signed document links | documents | — | GET /documents/:id/url | — | — | Not started |
| R-SEC-04 | Audit trail | audit | audit_logs | GET /audit-logs | Audit | — | In progress (schema + append-only guard) |
| R-SEC-05 | Backups + restore tests | infra | — | — | — | — | Not started |
| R-SEC-06 | Retention per policy | jobs | gps_locations, documents | — | Settings | — | Business confirmation (D-09) |
| R-SEC-07 | Law 25 / tracking notice / hosting | docs | — | — | — | — | Business confirmation |
| R-SRC-01 | Registre allégé as reference evidence | timesheets | — | — | — | S:core overnight fixture | In progress |
| R-SRC-02 | FMJ ticket template, confirm labels | ocr | — | — | — | O: template, benchmark | In progress · Business confirmation |
| AT-01..AT-11 | Acceptance tests | — | — | — | — | see acceptance-tests.md | see acceptance-tests.md |
