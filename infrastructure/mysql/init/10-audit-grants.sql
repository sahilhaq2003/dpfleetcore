-- Audit log protection (MDP §32): the application account may INSERT and SELECT audit rows
-- but never UPDATE or DELETE them. Migrations run under a separate migration account.
-- Applied after the first migration creates `audit_logs`; see docs/deployment.md.
-- REVOKE UPDATE, DELETE ON veloce_fleet.audit_logs FROM 'veloce'@'%';
-- Trigger-based guard (works even if grants are misconfigured):
-- CREATE TRIGGER audit_logs_no_update BEFORE UPDATE ON audit_logs FOR EACH ROW
--   SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs is append-only';
-- CREATE TRIGGER audit_logs_no_delete BEFORE DELETE ON audit_logs FOR EACH ROW
--   SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'audit_logs is append-only';
SELECT 1;
