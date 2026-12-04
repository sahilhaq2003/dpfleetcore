CREATE TABLE `bill_receipt_attachments` (
  `id` CHAR(26) NOT NULL,
  `billReceiptId` CHAR(26) NOT NULL,
  `originalName` VARCHAR(255) NOT NULL,
  `filePath` VARCHAR(500) NOT NULL,
  `mimeType` VARCHAR(64) NOT NULL,
  `fileSize` INTEGER NOT NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `bill_receipt_attachments_billReceiptId_createdAt_idx` (`billReceiptId`, `createdAt`),
  PRIMARY KEY (`id`),
  CONSTRAINT `bill_receipt_attachments_billReceiptId_fkey`
    FOREIGN KEY (`billReceiptId`) REFERENCES `bill_receipts` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
