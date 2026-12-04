-- Partner work records (companies with fleet partners switched on, e.g. FMJ): job bills for work
-- done through a business partner. The partner's vehicles and drivers are NOT registered or tracked
-- in the system; the record only names the partner.
ALTER TABLE `bill_receipts`
  ADD COLUMN `partnerName` VARCHAR(120) NULL;

CREATE INDEX `bill_receipts_companyId_partnerName_idx` ON `bill_receipts`(`companyId`, `partnerName`);
