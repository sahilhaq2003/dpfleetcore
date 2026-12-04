// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/**
 * Role-based + object-level access control (R-ROLE-01..06, R-SEC-01, MDP §8).
 * The API enforces these on every route; the web app only uses them to hide controls.
 * Role → permission grants are seeded defaults and editable in Settings (D-07).
 */

export const ROLES = ['DISPATCHER_ADMIN', 'OFFICE_STAFF', 'DRIVER', 'GARAGE_SUPERVISOR', 'MANAGEMENT'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'jobs.read.all', 'jobs.create', 'jobs.update', 'jobs.cancel', 'jobs.assign', 'jobs.override_conflict',
  'jobs.read.own',
  'sms.extract',
  'masterdata.read', 'masterdata.manage',
  'clients.manage', 'drivers.manage', 'trucks.manage',
  'rates.manage', 'rates.approve',
  'time.record.own', 'time.read.all', 'time.correct', 'time.correction.request.own', 'time.correction.approve',
  'gps.write.own', 'gps.read.all',
  'documents.upload.own', 'documents.read.all', 'documents.read.own',
  'tickets.verify', 'tickets.correct', 'duplicates.resolve',
  'expenses.verify', 'expenses.correct', 'exchange_rates.manage',
  'timesheets.read.own', 'timesheets.submit.own', 'timesheets.read.all', 'timesheets.correct',
  'timesheets.approve', 'timesheets.reopen',
  'fleet.read', 'fleet.status.change', 'maintenance.manage', 'trucks.release',
  'schedule.read',
  'reports.read', 'exports.create', 'export_templates.manage',
  'audit.read',
  'users.manage', 'roles.manage', 'settings.manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/**
 * PROVISIONAL default grants. Office edit rights are an open decision (D-07):
 * defaults give office staff correction + verification rights but not approval
 * of time corrections, timesheet reopen, or user management.
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  DISPATCHER_ADMIN: PERMISSIONS.filter((p) => !p.endsWith('.own')),
  OFFICE_STAFF: [
    'jobs.read.all', 'masterdata.read', 'time.read.all', 'gps.read.all', 'documents.read.all',
    'tickets.verify', 'tickets.correct', 'expenses.verify', 'expenses.correct',
    'timesheets.read.all', 'timesheets.correct', 'timesheets.approve',
    'fleet.read', 'schedule.read', 'reports.read', 'exports.create',
  ],
  DRIVER: [
    'jobs.read.own', 'time.record.own', 'time.correction.request.own', 'gps.write.own',
    'documents.upload.own', 'documents.read.own', 'timesheets.read.own', 'timesheets.submit.own',
  ],
  GARAGE_SUPERVISOR: [
    'fleet.read', 'fleet.status.change', 'maintenance.manage', 'trucks.release', 'trucks.manage', 'schedule.read', 'masterdata.read',
  ],
  MANAGEMENT: ['jobs.read.all', 'reports.read', 'exports.create', 'audit.read', 'fleet.read', 'timesheets.read.all', 'masterdata.read'],
};

export interface Principal {
  userId: string;
  roles: readonly Role[];
  /** Effective permissions resolved from DB role_permissions. */
  permissions: ReadonlySet<Permission>;
  /** Linked driver profile, if the user is a driver. */
  driverId: string | null;
}

export function resolvePermissions(roles: readonly Role[], grants: Record<Role, readonly Permission[]> = DEFAULT_ROLE_PERMISSIONS): Set<Permission> {
  const out = new Set<Permission>();
  for (const r of roles) for (const p of grants[r] ?? []) out.add(p);
  return out;
}

export function can(p: Principal, perm: Permission): boolean {
  return p.permissions.has(perm);
}

/**
 * Object-level check for driver-owned resources (assignments, time events, documents, timesheets).
 * `allPerm` grants office-wide visibility; `ownPerm` grants only resources owned by the principal's driver profile.
 * Prevents ID manipulation (R-ROLE-03, M-ROLE-07).
 */
export function canAccessDriverResource(p: Principal, resourceDriverId: string, allPerm: Permission, ownPerm: Permission): boolean {
  if (can(p, allPerm)) return true;
  return can(p, ownPerm) && p.driverId !== null && p.driverId === resourceDriverId;
}

/** Fields a driver may never change on a job/assignment (R-ROLE-06). */
export const DRIVER_FORBIDDEN_FIELDS = ['clientId', 'truckId', 'driverId', 'rate', 'rateApproved', 'billingBasis'] as const;

export function driverPatchViolations(patch: Record<string, unknown>): string[] {
  return DRIVER_FORBIDDEN_FIELDS.filter((f) => f in patch);
}
