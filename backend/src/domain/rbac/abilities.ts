export const VELOCE_ROLES = ['super_admin', 'admin', 'dispatcher', 'supervisor', 'driver', 'client', 'report_viewer'] as const;
export type VeloceRole = (typeof VELOCE_ROLES)[number];

export const ROLE_RANK: Readonly<Record<VeloceRole, number>> = {
  super_admin: 100,
  admin: 50,
  dispatcher: 30,
  supervisor: 20,
  driver: 10,
  client: 10,
  report_viewer: 10,
};

export const ABILITIES = [
  'dashboard', 'dispatch', 'manage_client_requests', 'view_reports', 'live_map',
  'upload_documents', 'upload_own_documents', 'approve_timesheets', 'submit_timesheets',
  'driver_portal', 'client_portal', 'manage_users', 'settings', 'override_locked_jobs',
  'override_financial_records', 'delete_jobs', 'fleet', 'maintenance',
] as const;
export type Ability = (typeof ABILITIES)[number];

const STAFF_BASE: readonly Ability[] = ['dashboard', 'dispatch', 'manage_client_requests', 'view_reports', 'live_map', 'upload_documents', 'approve_timesheets', 'fleet', 'maintenance'];

export const ROLE_ABILITIES: Readonly<Record<VeloceRole, readonly Ability[]>> = {
  super_admin: [...STAFF_BASE, 'manage_users', 'settings', 'override_locked_jobs', 'override_financial_records', 'delete_jobs'],
  admin: [...STAFF_BASE, 'manage_users', 'settings', 'delete_jobs'],
  dispatcher: [...STAFF_BASE],
  /** Fleet & maintenance supervisor: own dashboard, trucks and maintenance only (no jobs, bills, drivers, clients or reports). */
  supervisor: ['dashboard', 'fleet', 'maintenance'],
  driver: ['dashboard', 'upload_own_documents', 'submit_timesheets', 'driver_portal'],
  client: ['dashboard', 'client_portal'],
  report_viewer: ['dashboard', 'view_reports', 'live_map'],
};

export function hasAbility(role: VeloceRole, ability: Ability): boolean {
  return ROLE_ABILITIES[role].includes(ability);
}

export function canManageUser(actor: VeloceRole, actorId: number, target: VeloceRole, targetId: number, nextRole: VeloceRole = target): boolean {
  if (actor === 'super_admin') return true;
  if (actor !== 'admin') return false;
  if (actorId === targetId && nextRole !== target) return false;
  const operational: readonly VeloceRole[] = ['dispatcher', 'supervisor', 'driver', 'client', 'report_viewer'];
  return operational.includes(target) && operational.includes(nextRole);
}

export function mayDeactivateSuperAdmin(activeSuperAdminCount: number, targetRole: VeloceRole): boolean {
  return targetRole !== 'super_admin' || activeSuperAdminCount > 1;
}
