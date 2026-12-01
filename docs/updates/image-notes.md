# DP FleetCore UPDATES — image notes (28 pages, rendered at 110 dpi in docs/updates/pages/)

| Page | Screen / feature | Changes shown |
|---|---|---|
| 1 | Title page | — |
| 2–3 | Dispatch › Create Job modal, time picker | Start 08:00 PM, End 05:00 AM (next day) → End field red: "End time must be after start time". Must accept overnight (end < start ⇒ ends next day). |
| 4–5 | Dispatch › Create New Job modal | Fields: Assigned driver, Assigned vehicle (T-103 ASSIGNED), Date, Start, End, Client, Job title, Job type, Billing method, Truck type (12 roues) + Qty, Location, Maps URL, Instructions. Truck type must be auto-derived from vehicle; only Semi vehicles show a sub-type picker: 3 Axle / 4 Axle / Flow Boy. |
| 5–6 | Jobs & Dispatch Board list | Only search + "All categories" + "All statuses". Add filters: date, truck, driver, client, job. |
| 7–8 | Driver PWA › Jobs card (WORKING) | Steps On the Way / Working / Done; Travel/Work chips. Add a Break button: pauses Working, times break, Resume returns to Working; repeatable. |
| 9–10 | Driver PWA › Bills (Job form + list) | List rows "JOB · BY_HOUR / date · client / Recorded". Show submitted date, what bill (job #, bill #, qty/amount). Allow driver to edit a bill; admin sees it was edited. |
| 11–12 | Driver PWA › Bills (Other: Pont/Péage 35.00) | Same: rows "OTHER · TOLL", "GAS · GAS $245" don't say which job/bill. Need job ref + bill details. |
| 12–13 | Admin › Job Bills table | Columns Date/Type/Vendor/#/Amount/Document; no driver, no job, no truck. Group by driver (driver header, bills in order); add filters (driver, job, date). |
| 14–15 | Sidebar badges | Job Bills badge shows 0 even with new bills — must count recent/new bills. |
| 15 | Admin › Gas Bills | Same: group by driver; per-driver totals: records, day-by-day, total litres, total amount. |
| 16 | Admin › Other Bills | Same organisation by driver. |
| 17–19 | Driver PWA › Timesheet day editor | Break (min) field: can't delete the leading 0 (Travel field OK). Fix numeric input. |
| 20 | Driver PWA › Submit Weekly Timesheet | Add optional photo/PDF of the paper timesheet as proof. |
| 20 | Admin › Weekly Timesheets | Organise by driver; filters: date range, paid / not paid status. |
| 21–22 | Maintenance › Service type select | Options list ends with "Other": when Other, require free-text description. |
| 23 | Fleet Register | T-103 shows "Available" while open maintenance window covers today → must show unavailable (In garage) for that period and block dispatch. |
| 24 | Clients & Accounts | Only search + "All clients" → add filters. |
| 25–26 | Sidebar | Hide (disable, don't delete) Client Requests and Snow. |
| 26 | Secure Documents upload | Types: Job Ticket, Fuel Receipt, Maintenance Invoice, General. Organise by Driver / Truck (select which), allow custom document type. |
| 27–28 | Reports & Analytics print view | Show the report period; better print layout (not a screenshot); all system data available as sections with checkboxes to include/exclude. |
