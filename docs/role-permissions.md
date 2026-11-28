# Role Permissions (generated)

Generated from `backend/src/domain/rbac/permissions.ts` by `cd backend && node scripts/gen-role-matrix.ts`. These are **provisional defaults** (D-07): the grants are seeded into `role_permissions` and editable by users with `roles.manage`. The API enforces them on every route. `*.own` permissions also require that the resource belongs to the caller's driver profile (object-level check).

| Permission | DISPATCHER_ADMIN | OFFICE_STAFF | DRIVER | GARAGE_SUPERVISOR | MANAGEMENT |
|---|:-:|:-:|:-:|:-:|:-:|
| `jobs.read.all` | ✓ | ✓ |  |  | ✓ |
| `jobs.create` | ✓ |  |  |  |  |
| `jobs.update` | ✓ |  |  |  |  |
| `jobs.cancel` | ✓ |  |  |  |  |
| `jobs.assign` | ✓ |  |  |  |  |
| `jobs.override_conflict` | ✓ |  |  |  |  |
| `jobs.read.own` |  |  | ✓ |  |  |
| `sms.extract` | ✓ |  |  |  |  |
| `masterdata.read` | ✓ | ✓ |  | ✓ | ✓ |
| `masterdata.manage` | ✓ |  |  |  |  |
| `clients.manage` | ✓ |  |  |  |  |
| `drivers.manage` | ✓ |  |  |  |  |
| `trucks.manage` | ✓ |  |  |  |  |
| `rates.manage` | ✓ |  |  |  |  |
| `rates.approve` | ✓ |  |  |  |  |
| `time.record.own` |  |  | ✓ |  |  |
| `time.read.all` | ✓ | ✓ |  |  |  |
| `time.correct` | ✓ |  |  |  |  |
| `time.correction.request.own` |  |  | ✓ |  |  |
| `time.correction.approve` | ✓ |  |  |  |  |
| `gps.write.own` |  |  | ✓ |  |  |
| `gps.read.all` | ✓ | ✓ |  |  |  |
| `documents.upload.own` |  |  | ✓ |  |  |
| `documents.read.all` | ✓ | ✓ |  |  |  |
| `documents.read.own` |  |  | ✓ |  |  |
| `tickets.verify` | ✓ | ✓ |  |  |  |
| `tickets.correct` | ✓ | ✓ |  |  |  |
| `duplicates.resolve` | ✓ |  |  |  |  |
| `expenses.verify` | ✓ | ✓ |  |  |  |
| `expenses.correct` | ✓ | ✓ |  |  |  |
| `exchange_rates.manage` | ✓ |  |  |  |  |
| `timesheets.read.own` |  |  | ✓ |  |  |
| `timesheets.submit.own` |  |  | ✓ |  |  |
| `timesheets.read.all` | ✓ | ✓ |  |  | ✓ |
| `timesheets.correct` | ✓ | ✓ |  |  |  |
| `timesheets.approve` | ✓ | ✓ |  |  |  |
| `timesheets.reopen` | ✓ |  |  |  |  |
| `fleet.read` | ✓ | ✓ |  | ✓ | ✓ |
| `fleet.status.change` | ✓ |  |  | ✓ |  |
| `maintenance.manage` | ✓ |  |  | ✓ |  |
| `trucks.release` | ✓ |  |  | ✓ |  |
| `schedule.read` | ✓ | ✓ |  | ✓ |  |
| `reports.read` | ✓ | ✓ |  |  | ✓ |
| `exports.create` | ✓ | ✓ |  |  | ✓ |
| `export_templates.manage` | ✓ |  |  |  |  |
| `audit.read` | ✓ |  |  |  | ✓ |
| `users.manage` | ✓ |  |  |  |  |
| `roles.manage` | ✓ |  |  |  |  |
| `settings.manage` | ✓ |  |  |  |  |
