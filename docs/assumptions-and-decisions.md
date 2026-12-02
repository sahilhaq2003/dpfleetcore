# Assumptions, Provisional Defaults and Decisions Required

Nothing below is company policy. Each item is stored as a `system_settings` row with `provisional = true`, or as editable master data, until the company confirms it. Changing a value needs `settings.manage` and is audited.

| ID | Decision (source) | Provisional default implemented | Where |
|---|---|---|---|
| D-01 | Actual Excel column order (doc §05, §07) | Suggested 19-column order from the doc; templates are editable | `export/tabular.ts` `DEFAULT_TICKET_TEMPLATE`; `export_templates` |
| D-02 | Truck/equipment labels (§07) | Seed: 10 roues, 12 roues, Semi 2/3/4 essieux, 3 essieux hybride, Flow Boy, toile option. **"3ESS" is mapped to "3 essieux (3-axle)"; whether that means a semi-trailer 3SS needs office confirmation** | `sms/dictionaries.ts`; `equipment_types` |
| D-03 | Client master list (§07) | Roxboro, Demix, Dash, Darche, Loiselle as initial entries | `clients` seed |
| D-04 | Paid-time rules (§07) | Paid = net work time + office-approved other paid time; **travel not paid** unless the setting is enabled | `PROVISIONAL_PAID_TIME_POLICY` |
| D-05 | Break rules (§07) | Only **recorded** breaks are deducted. No automatic lunch. No overtime rules | time engine |
| D-06 | Billing rates (§07) | Blank. Revenue estimates appear only for approved rates; otherwise "unavailable" | `estimateRevenue()` |
| D-07 | Office edit rights (§07) | Office staff may correct and verify tickets and expenses and approve timesheets; they may **not** approve driver time-correction requests, reopen approved timesheets, or manage users | `DEFAULT_ROLE_PERMISSIONS` |
| D-08 | GPS update frequency (§07) | 60 s while a job is active; none otherwise | `GPS_UPDATE_INTERVAL_SECONDS` |
| D-09 | GPS and document retention (§07, R-SEC-06) | **No default.** Purge jobs stay disabled until values are entered, and the settings page flags it | `GPS_RETENTION_DAYS`, `DOCUMENT_RETENTION_DAYS` |
| D-10 | Map provider (§07) | MapLibre with a configurable tile URL. Public OSM tiles and Nominatim are for development only (usage policy) | `MAP_*` |
| D-11 | Local LLM model (MDP §3) | **None selected.** Candidates to benchmark with `backend/local-ai/benchmark.ts`: Qwen2.5-7B-Instruct (Apache-2.0) and Mistral-7B-Instruct-v0.3 (Apache-2.0); check for newer releases at implementation time. Llama-family models need a licence review. The system runs on rules alone until then | `backend/.env` `OLLAMA_MODEL` |
| D-12 | OCR engine (§07) | Tesseract 5 for print. Handwriting engine undecided (see `ocr-benchmark.md`). Needs 30–50 representative tickets and receipts | `backend/ocr-service` |
| D-13 | Mobile platform (§07) | Installable PWA first. Capacitor shell for background GPS, pending device tests | — |
| D-14 | Hosting (§07, R-SEC-07) | Docker Compose. A Canadian region is recommended pending a cross-border hosting review | — |
| D-15 | Week definition (§06) | Sunday–Saturday; configurable | `timesheet.weekStartDay` |
| D-16 | Default time zone | `America/Toronto` (same IANA rules as Montréal) | `DEFAULT_TIMEZONE` |
| D-17 | Ticket-number uniqueness scope | Per **issuer** (the ticket-book printer, e.g. FMJ), because the supplied ticket is pre-numbered by the carrier. Configurable per client | `ticketDuplicateKey()` |
| D-18 | "VIDE AU" semantics (Example B) | Read as "report empty at" → pickup/loading location, flagged with the reason `reportEmptyAt` | `extract.ts` |
| D-19 | Date order in numeric dates | DD/MM (Quebec usage, as on the FMJ ticket). When both parts are ≤ 12 the date is flagged ambiguous | `extract.ts`, `receipt.py` |
| D-20 | Truck status on cancellation | A truck returns to Available only when it has no other live assignment | API service (to implement) |
| D-21 | Paste dispatch message → job form truck category (task 2026-12-02) | **Provisional.** "3 ess hybride" → "3 essieux hybride"; "3ESS" / "2X3ESS" / "semi 3ss" → "3 essieux (3ESS)" and raises a "confirm truck category" warning; "toile" → "Toile". Edit `TRUCK_CATEGORY_BY_EQUIPMENT` once the office confirms (see D-02) | `dispatch-message/parse.ts` |
| D-22 | Columns for the pasted-message fields (task 2026-12-02 §5) | **Provisional.** Reuse existing `jobs` columns instead of adding duplicates: client_job_ref → `clientReference`, site_contact_name → `foremanName`, material → `materialText`, source_message → `originalSms`. Only `pickupLocation` and `dumpLocation` are new. API field names match the columns | migration `20261202090000_dispatch_message_fields` |
| D-23 | Inferred values in the paste box (task 2026-12-02) | **Provisional.** Missing year → nearest future date and "demain"/"aujourd'hui" → relative to today, both pre-filled as "à vérifier". DD/MM ambiguity or a weekday that contradicts the date → "incertain". Weekday-only or several dates/times → left blank. An unlabelled 2-word name (Example B) → site contact, "à vérifier" | `dispatch-message/parse.ts` |
| D-24 | Silent translation of pasted client messages (task 2026-12-02; Google replaced by free providers) | **Provisional, off by default (`TRANSLATION_ENABLED=false`).** Free providers only, no Google. `TRANSLATION_PROVIDER=libretranslate` (default) uses a **self-hosted LibreTranslate** (`LIBRETRANSLATE_URL`), so messages stay on our servers and there is no cross-border transfer. `TRANSLATION_PROVIDER=mymemory` uses the public MyMemory API (no key, ~5,000 chars/day, more with `MYMEMORY_EMAIL`). Client messages are then **sent to a third party outside Quebec**: this is an **exception to the master prompt's "no third-party service at runtime" rule** and **requires a Law 25 / cross-border review before it is enabled**. Only free text is sent for the form (instructions, material, unparsed fragments). The whole message is also translated once for `sourceMessageTranslated` (reference only). Results are cached in memory by SHA-256; on a failure, quota refusal or after 3 s the original text is kept | `services/translation.ts`; `POST /api/v1/translate`; `docker-compose.yml` `libretranslate` |

## Legal and privacy confirmations required before production (R-SEC-07)
- Quebec *Law 25* obligations: privacy officer, privacy impact assessment for GPS tracking, and the employee tracking notice text.
- Cross-border hosting and transfer assessment, if any provider is outside Quebec or Canada.
- Approved retention periods for GPS, documents and logs.
- **The platform is not a certified ELD or hours-of-service system. It claims no regulatory certification.**

## DP FleetCore UPDATES (2026-12-01)
- Overnight job: end ≤ start time means the job ends the next day (equal times rejected).
- Semi sub-types: "Semi 3 Axle" (default) / "Semi 4 Axle" / "Flow Boy"; non-semi vehicles get truck type from the vehicle type.
- Sidebar bill badges = bills submitted in the last 7 days per category; timesheet badge counts `submitted` weekly sheets.
- Client filters = billing-notes presence + sort (name/jobs). Clients have no date/status fields to filter on.
- Client Requests and Snow are hidden from routes and nav. Their code and APIs are kept so they can be turned back on.
- Timesheet "paid" filter treats `paid` and `closed` as paid.
- Client activity: 'Active' = a job in the last 90 days.
- Dispatch delete = soft delete into a 30-day Recycle Bin (admin + super_admin via new `delete_jobs` ability; sidebar "Recycle Bin" link). Deleted jobs are hidden from all job reads by a Prisma query extension, restorable, and purged every 6h once older than 30 days.
- Driver app permissions: GPS starts silently only when already allowed or after a one-time opt-in; a single in-app card requests location + notifications; 'Later' snoozes 7 days. Browsers/OS own the final permission, so 'Ask every time' / 'Allow once' settings can still re-prompt.
