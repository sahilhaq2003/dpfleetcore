-- Truck VIN ("No de série"); NULL allowed. Uniqueness per company is enforced by the API
-- (assertTruckUnique): a DB unique index makes `prisma db push` stop on a data-loss warning in deploy.
ALTER TABLE `trucks` ADD COLUMN `vin` VARCHAR(17) NULL;
