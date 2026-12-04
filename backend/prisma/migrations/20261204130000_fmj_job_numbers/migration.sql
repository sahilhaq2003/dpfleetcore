-- FMJ uses YY + three-digit yearly sequence numbers. Rename the reported legacy dispatch safely,
-- scoped strictly to the company administered by pro@fmjtransport.ca.
UPDATE `jobs` AS target
INNER JOIN `company_memberships` AS membership
  ON membership.`companyId` = target.`companyId`
INNER JOIN `users` AS admin_user
  ON admin_user.`id` = membership.`userId`
LEFT JOIN `jobs` AS existing
  ON existing.`companyId` = target.`companyId`
  AND existing.`jobNumber` = '26106'
SET target.`jobNumber` = '26106'
WHERE admin_user.`email` = 'pro@fmjtransport.ca'
  AND membership.`status` = 'ACTIVE'
  AND membership.`roleKey` IN ('COMPANY_OWNER', 'COMPANY_ADMIN', 'ADMIN')
  AND target.`jobNumber` = 'VF-20261130-250961'
  AND existing.`id` IS NULL;

-- Keep the denormalized spreadsheet reference synchronized with the renamed dispatch.
UPDATE `bill_receipts` AS bill
INNER JOIN `jobs` AS job
  ON job.`id` = bill.`jobId`
INNER JOIN `company_memberships` AS membership
  ON membership.`companyId` = job.`companyId`
INNER JOIN `users` AS admin_user
  ON admin_user.`id` = membership.`userId`
SET bill.`jobNumberRef` = '26106'
WHERE admin_user.`email` = 'pro@fmjtransport.ca'
  AND membership.`status` = 'ACTIVE'
  AND membership.`roleKey` IN ('COMPANY_OWNER', 'COMPANY_ADMIN', 'ADMIN')
  AND job.`jobNumber` = '26106'
  AND bill.`jobNumberRef` = 'VF-20261130-250961';
