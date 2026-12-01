# DP FleetCore UPDATES — checklist
Format: `U-xx | title | source | files | acceptance`

## Dispatch
- [ ] U-01 | Overnight jobs (end < start ⇒ next day) | p2-3 text+img | DispatchPage.tsx, operations.routes.ts | 20:00→05:00 accepted, duration 9h
- [ ] U-02 | Truck type auto from vehicle; Semi sub-type 3 Axle/4 Axle/Flow Boy | p4-5 | operations.routes.ts, DispatchPage.tsx | non-semi hides picker; semi shows 3 options
- [ ] U-03 | Dispatch board filters (date, truck, driver, client, job) | p5-6 | DispatchPage.tsx | each filter narrows list

## Driver PWA
- [ ] U-04 | Break / Resume during Working (repeatable, break time excluded) | p7-8 | job.ts, operations.routes.ts, DriverPwaPage.tsx | working→on_break→working; breakHours computed
- [ ] U-05 | Bill list shows submitted date + job/bill details; driver can edit; admin sees "edited" | p9-12 | operations.routes.ts, DriverPwaPage.tsx, OperationsPages.tsx | PATCH /bills/:id audited, wasEdited flag
- [ ] U-06 | Timesheet Break field: leading 0 deletable | p17-19 | DriverPwaPage.tsx | string-state numeric input
- [ ] U-07 | Weekly timesheet proof photo/PDF upload | p20 | operations.routes.ts, DriverPwaPage.tsx | POST /weekly-timesheets/:id/proof stores document

## Admin bills
- [ ] U-08 | Job/Gas/Other bills grouped by driver with driver/job/truck columns, per-driver totals (records, litres, amount) | p12-16 | operations.routes.ts, OperationsPages.tsx | driver header + totals
- [ ] U-09 | Bills filters (driver, job, date, status) | p12-13 | OperationsPages.tsx | filters narrow list
- [ ] U-10 | Sidebar Job Bills badge counts new bills | p14-15 | AppShell.tsx | badge = bills submitted in last 7 days

## Timesheets / Maintenance / Fleet / Clients
- [ ] U-11 | Admin timesheets grouped by driver + filters (date, paid/unpaid) | p20 | OperationsPages.tsx | grouping + filters
- [ ] U-12 | Maintenance "Other" service type requires description | p21-22 | operations.routes.ts, OperationsPages.tsx | Other w/o description → 400
- [ ] U-13 | Open maintenance makes truck unavailable for the window (fleet + dispatch) | p23 | masterData.routes.ts, operations.routes.ts | fleet shows IN_GARAGE; job conflict 409
- [ ] U-14 | Clients tab filters | p24 | OperationsPages/Clients page | filters work

## Navigation / Documents / Reports
- [ ] U-15 | Disable (hide) Client Requests and Snow | p25-26 | App.tsx, AppShell.tsx | not in nav/routes; code kept
- [ ] U-16 | Documents organised by Driver/Truck + custom document type | p26 | office.routes.ts, documents page | upload with driverId/truckId/custom type; grouped list
- [ ] U-17 | Reports: show period, better print layout, selectable sections | p27-28 | Reports page | period header; checkboxes hide sections in print
