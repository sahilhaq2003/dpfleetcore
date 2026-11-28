# Database Design (MySQL 8)

The source of truth is `apps/api/prisma/schema.prisma`: 68 tables in 10 groups.

**Validation status:** a structural lint passes (every relation has its back-relation, every foreign key column exists, no duplicate fields). `prisma validate` and `prisma migrate dev` have **not** been run, because the Prisma CLI could not be installed. Run both first in the next session.

## Conventions
- **IDs:** CHAR(26) ULIDs. They sort by time and are not guessable, which helps against ID manipulation. The append-only `audit_logs` uses BIGINT auto-increment.
- **Time:** instants are `DATETIME(3)` in UTC (the server runs with `--default-time-zone=+00:00`). Calendar dates use `DATE`. Durations are `INT` seconds.
- **Precision:** money `DECIMAL(12,2)`, unit prices and rates `DECIMAL(10,4)`, litres and tonnes `DECIMAL(12,3)`, FX `DECIMAL(12,6)`, coordinates `DECIMAL(9,6)`.
- **Soft delete:** master data uses `active` and `deactivatedAt`. Referenced rows are never deleted.
- **History:** status-history tables for assignments, trucks and timesheets. OCR output is immutable (`document_extractions`). Corrections are a log (`document_corrections`, `time_correction_history`). Jobs snapshot master-data labels.
- **Concurrency:** a `version` column on jobs, assignments, trucks, tickets, receipts, expenses, timesheets and work orders. Assignment writes use `SELECT … FOR UPDATE` on the truck row and on overlapping bookings.

## Integrity rules enforced by the database
| Risk | Guard |
|---|---|
| Duplicate time event from offline retry | `time_events.idempotency_key` UNIQUE |
| Duplicate GPS fix | `gps_locations.idempotency_key` UNIQUE |
| Same driver or truck twice on one job | checked in-transaction (`DUPLICATE_ASSIGNMENT`); `(job_id, sequence)` UNIQUE |
| Two timesheets for one driver-week | `(driver_id, week_start)` UNIQUE |
| Duplicate FX rate for a day | `(from, to, effective_date)` UNIQUE |
| Duplicate flags | `(kind, entity_id, other_id)` UNIQUE |
| Audit tampering | INSERT/SELECT-only grant plus BEFORE UPDATE/DELETE triggers |

Duplicate tickets and receipts are **flagged** rather than rejected. Office staff resolve them through `duplicate_flags`, because a re-photographed ticket is a legitimate second image of the same ticket (R-XLS-03: one row per ticket).

## Indexes for the hot paths
Board by date: `jobs(service_date, status)`, `job_assignments(driver_id, planned_start_at)`, `(truck_id, planned_start_at)`. Driver timeline: `time_events(assignment_id, device_at)`, `(driver_id, device_at)`. Inbox: `documents(status, document_type)`. Retention purge: `gps_locations(server_at)`. Audit search: `audit_logs(entity_type, entity_id, at)`.

## Seeding
`prisma/seed.ts` (to write) seeds roles, permissions, billing methods, expense categories and the master-data examples in **all** environments. Demo users, jobs and documents are seeded **only** when `NODE_ENV=development` and `SEED_DEMO=true`. Production never gets fabricated operational data.
