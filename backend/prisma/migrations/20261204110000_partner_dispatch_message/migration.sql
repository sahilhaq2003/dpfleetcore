-- Partner work: keep the original dispatch message (as sent to / received from the partner) with the record.
ALTER TABLE `bill_receipts` ADD COLUMN `partnerMessage` TEXT NULL;
