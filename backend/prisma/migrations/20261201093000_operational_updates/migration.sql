-- Track recorded driver breaks separately from net work time.
ALTER TABLE `jobs` ADD COLUMN `breakHours` DECIMAL(8, 2) NULL;

-- Organize secure documents by driver, truck, or weekly timesheet.
ALTER TABLE `documents`
  ADD COLUMN `driverId` CHAR(26) NULL,
  ADD COLUMN `timesheetId` CHAR(26) NULL;
CREATE INDEX `documents_driverId_idx` ON `documents`(`driverId`);
CREATE INDEX `documents_truckId_idx` ON `documents`(`truckId`);
CREATE INDEX `documents_timesheetId_idx` ON `documents`(`timesheetId`);

-- Preserve the user-entered description when the maintenance type is Other.
ALTER TABLE `maintenance_records` ADD COLUMN `serviceDescription` VARCHAR(500) NULL;
