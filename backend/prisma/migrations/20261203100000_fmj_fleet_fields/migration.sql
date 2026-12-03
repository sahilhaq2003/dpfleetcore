ALTER TABLE `trucks`
  ADD COLUMN `ownershipType` VARCHAR(16) NOT NULL DEFAULT 'COMPANY',
  ADD COLUMN `businessPartnerName` VARCHAR(120) NULL;

ALTER TABLE `bill_receipts`
  ADD COLUMN `entryDate` DATE NULL,
  ADD COLUMN `supplierInvoiceDate` DATE NULL,
  ADD COLUMN `supplierInvoiceNumber` VARCHAR(64) NULL,
  ADD COLUMN `supplierName` VARCHAR(160) NULL,
  ADD COLUMN `customerName` VARCHAR(160) NULL,
  ADD COLUMN `workTime` VARCHAR(64) NULL,
  ADD COLUMN `workPlace` VARCHAR(500) NULL,
  ADD COLUMN `jobNumberRef` VARCHAR(64) NULL,
  ADD COLUMN `productComment` VARCHAR(255) NULL,
  ADD COLUMN `rate` DECIMAL(12, 2) NULL,
  ADD COLUMN `customerInvoiceNumber` VARCHAR(64) NULL,
  ADD COLUMN `customerInvoiceDate` DATE NULL;
