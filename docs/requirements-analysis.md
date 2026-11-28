# Veloce Fleet — Requirements Analysis

Source of truth: `Veloce_Fleet_Developer_Requirements.docx` (sections 01–07 + appendices A/B), supplemented by the Master Development Prompt (MDP, §1–§44). Where the two differ, the requirements document wins for business rules; the MDP governs technology and engineering standards.

ID prefixes: `R-` = from the requirements document (business-authoritative); `M-` = engineering requirement added by the MDP. Every ID appears in `requirements-traceability.md`.

---

## 1. Purpose and scope

| ID | Requirement | Source |
|---|---|---|
| R-GEN-01 | Bilingual trucking operations platform for a Quebec carrier operating in Canada and the USA | §01 Purpose |
| R-GEN-02 | Replace manual dispatch, paper job tickets, receipt entry, weekly timesheets and garage records with a single system | §01 Purpose |
| R-GEN-03 | Core workflow: Client SMS → draft job → dispatcher review/assignment → driver notification → travel/work/breaks → completion → ticket & receipt upload → office verification → Excel export & timesheet approval | §01 Core workflow |
| R-GEN-04 | Stage 1 and Stage 2 are both in scope; stage order is for estimation only | §07 Delivery sequence |
| R-GEN-05 | Not a certified ELD / hours-of-service compliance system | §07 Safeguards |
| M-GEN-06 | No Claude/Anthropic or mandatory paid AI at runtime; local models only; core ops work without AI | MDP §2 |

## 2. Roles and permissions

| ID | Requirement |
|---|---|
| R-ROLE-01 | Dispatcher/Admin: full operational access; create, edit, cancel, reassign jobs; manage clients, drivers, trucks, job types, equipment, billing units |
| R-ROLE-02 | Office staff (data entry, accountant, other): see all dispatch info, documents, hours, reports; verify/correct per granted permissions |
| R-ROLE-03 | Driver: only own assignments, time entries, documents, timesheets |
| R-ROLE-04 | Garage supervisor: fleet & maintenance records, truck availability, relevant job schedule |
| R-ROLE-05 | Management: all reports and audit history |
| R-ROLE-06 | Driver cannot change client, truck, rates or assignment |
| R-SEC-01 | Server-side role enforcement (never UI-only) |
| M-ROLE-07 | Granular permission keys, object-level authorization (driver ID manipulation blocked) |

## 3. Authentication and language

| ID | Requirement |
|---|---|
| R-AUTH-01 | Invite users by personal email or phone number |
| R-AUTH-02 | Verified email/password **or** phone OTP login |
| R-AUTH-03 | No public self-registration |
| R-AUTH-04 | Secure OTP and session handling |
| M-AUTH-05 | Password reset, session revocation, user activation/deactivation, Argon2id hashing |
| M-AUTH-06 | OTP delivery via a configurable real SMS provider; no universal OTP, no simulated delivery |
| R-I18N-01 | fr-CA default; en-CA selectable and saved per user |
| R-I18N-02 | Translate menus, notifications, statuses, validation messages |
| R-I18N-03 | Preserve original French client instructions verbatim |
| R-I18N-04 | CAD, litres, metric tonnes, 24-hour time, local time zones |

## 4. Navigation

| ID | Requirement |
|---|---|
| R-NAV-01 | Office: Dashboard, Dispatch/Jobs, Drivers, Trucks, Clients, Job tickets, Expenses/Fuel, Timesheets, Garage/Maintenance, Reports, Settings |
| R-NAV-02 | Driver mobile: Today, Upcoming, My jobs, Uploads, My timesheet (+ Profile per MDP) |

## 5. Dispatch and job management

| ID | Requirement |
|---|---|
| R-JOB-01 | Job fields: internal unique ID; client job/reference no.; client; project/site; date; requested start; pickup/loading address; work site; unloading/dump destination; map pins; material; work type; equipment type; number of trucks; driver & truck per assignment; billing basis; optional agreed rate; foreman name/contact; safety instructions; notes; original SMS; attachments |
| R-JOB-02 | Multiple stops per job |
| R-JOB-03 | Multiple truck assignments per job, each independently trackable |
| R-MD-01 | Editable master data: clients (Roxboro, Demix, Dash, Darche, Loiselle, others) |
| R-MD-02 | Work types: Excavation, Asphalte/Planage, Béton liquide, Gros calibre, Double, Neige |
| R-MD-03 | Equipment: 10 roues, 12 roues, semi-trailer variants, Flow Boy, 3-axle hybrid; toile coulissante option |
| R-MD-04 | Admin can add, rename, deactivate, configure all categories without code changes |
| R-MD-05 | Preserve historical labels after rename |
| R-BIL-01 | Billing methods: hourly (à l'heure), per tonne (à la tonne), per trip (au voyage) |
| R-BIL-02 | Store quantities separately from driver paid hours |
| R-BIL-03 | Mixed billing / extra charges require explicit office approval |
| R-BIL-04 | Rates may be blank until confirmed; never inferred from SMS |
| R-STS-01 | Lifecycle Draft → Assigned → En route → In progress ⇄ On break → Completed → Under review → Verified |
| R-STS-02 | Cancelled is a separate state |
| R-STS-03 | No accept/reject step for drivers |
| R-STS-04 | Notify the assigned driver immediately and on changes |
| R-STS-05 | Dispatcher can edit/reassign with audit history |
| R-STS-06 | Warn on overlapping driver/truck bookings or unavailable trucks |
| R-BRD-01 | Dispatcher board: daily/weekly calendar and list |
| R-BRD-02 | Filters: date, client, driver, truck, status |
| R-BRD-03 | Panels: unassigned jobs, missing tickets, active breaks, live map |
| R-BRD-04 | At a glance: job reference, site, start time, equipment, billing basis |
| R-BRD-05 | Duplicate recurring jobs without duplicating tickets or hours |
| M-BRD-06 | Drag-and-drop scheduling persisted via API with server validation |
| M-DSP-07 | Override of a warning requires permission, reason and audit record |

## 6. Driver mobile and GPS

| ID | Requirement |
|---|---|
| R-DRV-01 | Mobile-first iOS/Android interface |
| R-DRV-02 | Show date, start time, truck, client, job number, site, pickup/drop-off, material, instructions, foreman |
| R-DRV-03 | Open navigation in a map app |
| R-DRV-04 | No acceptance button |
| R-TIME-01 | Actions: En route (optional), Start job, Start break, End break, Finish job |
| R-TIME-02 | Capture timestamp and available GPS at each event |
| R-TIME-03 | Multiple breaks, overnight work, multiple jobs per day |
| R-TIME-04 | Show elapsed work and break time |
| R-TIME-05 | Prevent overlapping active jobs and duplicate taps |
| R-TIME-06 | Driver may request corrections with reason; dispatcher approves; originals retained in audit |
| R-TIME-07 | Net job hours = finish − start − recorded breaks (06:15–18:15 less 30 min = 11.50) |
| R-TIME-08 | Travel, paid and client billable time kept separate |
| R-TIME-09 | Timestamps stored UTC, displayed local; midnight & DST handled |
| R-TIME-10 | No automatic lunch deduction or overtime assumption |
| R-GPS-01 | Office map: last known position, timestamp, accuracy, active job |
| R-GPS-02 | Track only authorized work periods |
| R-GPS-03 | Clearly disclose tracking and permissions |
| R-GPS-04 | Show stale/unavailable status; never invent positions |
| R-GPS-05 | Background tracking tested on real iOS/Android devices; native app may be required |
| R-OFF-01 | Queue events offline; synchronize without duplicates |
| R-UPL-01 | After finish: enter actual trips/tonnes, notes |
| R-UPL-02 | Upload signed ticket (camera/gallery), fuel, toll (péage), weight slips, other expenses |
| R-UPL-03 | Multiple images/PDFs, later additions |
| R-UPL-04 | Record uploader, upload time, assignment, document type |
| R-UPL-05 | Flag missing/unreadable documents; allow completion with visible pending warning |

## 7. AI-assisted dispatch entry

| ID | Requirement |
|---|---|
| R-AI-01 | Paste FR/EN SMS → editable structured draft; original text stays visible |
| R-AI-02 | Highlight missing/ambiguous fields; show map suggestions |
| R-AI-03 | Human confirmation before assignment |
| R-AI-04 | Never invent addresses, driver names, rates or dates |
| R-AI-05 | Pasted text is data, not instructions (prompt-injection safe) |
| R-AI-06 | Example A expected draft (see acceptance-tests.md AT-01a) |
| R-AI-07 | Example B expected draft (AT-01b) |
| R-AI-08 | Example C expected draft (AT-01c) |
| M-AI-09 | Rule-based pipeline works with Ollama unavailable; LLM output Zod-validated; LLM has no write authority |

## 8. Tickets, OCR, verification, fuel, export

| ID | Requirement |
|---|---|
| R-OCR-01 | Extract from FR/EN handwritten or printed tickets: ticket no., client, project, site, date, job ref, start/end, hours, total trips, double trips, tonnes, toll, work type, equipment, plate, driver name, signature presence |
| R-OCR-02 | Original photo and extracted values side by side |
| R-OCR-03 | Missing fields stay blank; signature presence ≠ identity |
| R-VER-01 | Office corrects and verifies each field |
| R-VER-02 | Show low-confidence handwriting and ticket-vs-app hour discrepancies |
| R-VER-03 | Flag duplicate ticket numbers within client/issuer and duplicate image uploads |
| R-VER-04 | Preserve original values, corrections, reviewer and timestamp |
| R-VER-05 | Only verified records enter official totals by default |
| R-FUEL-01 | Extract supplier/station, receipt no., date, fuel type, litres, unit price, subtotal, GST/QST/other tax, total, currency, truck, driver |
| R-FUEL-02 | Manual correction; optional odometer |
| R-FUEL-03 | Link to job where relevant, otherwise to truck |
| R-FUEL-04 | Tolls, parking, other expenses recorded separately |
| R-FUEL-05 | Retain original currency; approved exchange rate for CAD reports; never assume US receipts are CAD |
| R-XLS-01 | Export filtered verified data as XLSX and CSV |
| R-XLS-02 | Copy-to-clipboard rows for existing office spreadsheets |
| R-XLS-03 | One row per ticket, not per image |
| R-XLS-04 | Suggested columns: Date, Client, Job no., Ticket no., Driver, Truck, Plate, Site, Work type, Billing basis, Start, End, Break hours, Ticket hours, Tonnes, Trips, Rate, Amount, Status |
| R-XLS-05 | Separate fuel, expenses, timesheet sheets; stable IDs; numeric cells |
| R-XLS-06 | Column order to be confirmed with office (→ configurable template) |
| R-DASH-01 | Daily count of jobs and tickets, separately |
| R-DASH-02 | Missing/unverified tickets, billable hours, tonnes, trips, expenses |
| R-DASH-03 | Never sum incompatible units |
| R-DASH-04 | Revenue estimates only with approved rates; invoicing external |

## 9. Timesheets, fleet, garage, reports

| ID | Requirement |
|---|---|
| R-TS-01 | Weekly record generated from time events, by driver and day |
| R-TS-02 | Driver reviews, adds missing shifts, requests edits, attaches paper proof |
| R-TS-03 | Columns: date, start, finish, breaks, net work, travel/other paid, total paid, linked jobs |
| R-TS-04 | Include days without work |
| R-TS-05 | Default week Sunday–Saturday; configurable |
| R-TS-06 | Draft → Submitted → Approved / Returned for correction |
| R-TS-07 | Dispatcher reviews against tickets/time events; corrects with reason |
| R-TS-08 | Approved weeks locked; reopen only by authorized user with audit |
| R-TS-09 | Export weekly totals for external payroll; no wage calculation |
| R-FLT-01 | Truck register: unit no., plate, equipment type, make/model, year, odometer, status, notes, optional trailer |
| R-FLT-02 | Statuses: Available, Assigned, In garage, Out of service |
| R-FLT-03 | Keep status history; prevent accidental assignment of unavailable trucks |
| R-GAR-01 | Work order: truck, entry date/time, odometer, issue, category, technician, work performed, parts, labour, cost, photos, expected return, actual completion |
| R-GAR-02 | Status: Open, In progress, Waiting for parts, Completed |
| R-GAR-03 | Authorized supervisor releases truck to Available; notify dispatch (no auto-release) |
| R-GAR-04 | Scheduled service dates / odometer thresholds and reminders |
| R-RPT-01 | Filters: date, client, truck, driver, status |
| R-RPT-02 | Driver daily/weekly hours, approved timesheets |
| R-RPT-03 | Client jobs/tickets, hours/tonnes/trips |
| R-RPT-04 | Truck utilization, fuel litres/cost, maintenance visits, downtime, cost |
| R-RPT-05 | Missing documents, pending approvals |
| R-RPT-06 | Fuel economy only with reliable distance + fuel records |
| R-RPT-07 | Export Excel/CSV |

## 10. Technical safeguards

| ID | Requirement |
|---|---|
| R-SEC-02 | Encrypted transport and storage |
| R-SEC-03 | Private document links (short-lived signed URLs) |
| R-SEC-04 | Audit trail for edits, approvals and exports |
| R-SEC-05 | Backups and restore tests |
| R-SEC-06 | GPS and documents retained only as long as approved policy requires |
| R-SEC-07 | Confirm Quebec privacy obligations (Law 25), employee tracking notice, cross-border hosting before production |

## 11. Acceptance tests (document §07)

AT-01 … AT-09 — see `acceptance-tests.md`. MDP adds AT-10 (FR/EN) and AT-11 (GPS permission failure) by splitting doc test 9.

## 12. Source forms (appendix)

| ID | Requirement |
|---|---|
| R-SRC-01 | Registre allégé (driver, employer, year/month, day/date, start/end, total hours) is reference evidence; handwritten totals not assumed correct |
| R-SRC-02 | FMJ job ticket fields: client/site, ticket no., dates, time, hours, trips, work/equipment type, plate, signatures; confirm labels with office |

### Observations from the supplied forms (used as test fixtures)

- **Registre allégé, July 2026, P. Marziatico:** Sunday Jul 19, 20:30 → 04:30 = 8 h (overnight case). Monday 06:15 → 18:15 written as 11.5 — matches the doc's 30-minute break example only if a break was recorded, which confirms R-TIME-10: hours cannot be derived from start/finish without break events. Several rows carry red re-annotations (10, 10.5, 11, 9.5), i.e., office corrections, which confirms the need for preserved original + corrected values (R-VER-04).
- **FMJ ticket #58751:** "Loué à" TREXCO, site DAHI-INC, 3064 Boul St-Charles Kirkland, 16/06/2026, 07:00–16:30, 9.5 h, "NON LUNCH", Semi 3SS checked, plate LE49228, signatures present. 07:00–16:30 = 9.5 h with no break, consistent with "NON LUNCH". The issuer of the ticket number (FMJ, pre-printed in red) is the carrier itself, so ticket-number uniqueness is scoped to *issuer*, not to client.

## 13. Unresolved business decisions

See `assumptions-and-decisions.md` (D-01 … D-16). All are implemented as configuration with provisional defaults, never as invented policy.
