export const VELOCE_ROLES = ['super_admin', 'admin', 'dispatcher', 'supervisor', 'driver', 'client', 'report_viewer'] as const;
export type VeloceRole = (typeof VELOCE_ROLES)[number];
export const ABILITIES = [
  'dashboard', 'dispatch', 'manage_client_requests', 'view_reports', 'live_map', 'upload_documents',
  'upload_own_documents', 'approve_timesheets', 'submit_timesheets', 'driver_portal', 'client_portal',
  'manage_users', 'settings', 'override_locked_jobs', 'override_financial_records', 'delete_jobs',
  'fleet', 'maintenance',
] as const;
export type Ability = (typeof ABILITIES)[number];
