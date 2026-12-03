-- Hours typed by the driver/office are kept when the week is re-synced from jobs.
ALTER TABLE `timesheet_days` ADD COLUMN `manuallyEdited` BOOLEAN NOT NULL DEFAULT false;
