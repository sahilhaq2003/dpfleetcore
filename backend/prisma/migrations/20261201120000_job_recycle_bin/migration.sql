-- Soft-delete jobs into a 30-day recycle bin.
ALTER TABLE `jobs`
  ADD COLUMN `deletedAt` DATETIME(3) NULL,
  ADD COLUMN `deletedById` CHAR(26) NULL,
  ADD COLUMN `deleteReason` VARCHAR(1000) NULL;
CREATE INDEX `jobs_companyId_deletedAt_idx` ON `jobs`(`companyId`, `deletedAt`);
