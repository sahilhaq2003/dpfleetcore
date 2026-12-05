-- Preserve FMJ's custom job-number behavior independently of its administrator's mutable email.
-- Company features/settings are tenant-owned and must not disappear when login credentials change.
INSERT INTO `company_settings` (`id`, `companyId`, `key`, `value`, `provisional`, `updatedById`, `updatedAt`)
SELECT
  LEFT(REPLACE(UUID(), '-', ''), 26),
  membership.`companyId`,
  'job_number_format',
  JSON_QUOTE('FMJ'),
  false,
  NULL,
  CURRENT_TIMESTAMP(3)
FROM `company_memberships` membership
INNER JOIN `users` account ON account.`id` = membership.`userId`
WHERE LOWER(account.`email`) = 'pro@fmjtransport.ca'
  AND membership.`status` = 'ACTIVE'
  AND membership.`roleKey` IN ('COMPANY_OWNER', 'COMPANY_ADMIN', 'ADMIN')
ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), `provisional` = false;
