-- Truck VIN ("No de série"); NULL allowed, unique per company when set.
ALTER TABLE `trucks` ADD COLUMN `vin` VARCHAR(17) NULL;
CREATE UNIQUE INDEX `trucks_companyId_vin_key` ON `trucks`(`companyId`, `vin`);
