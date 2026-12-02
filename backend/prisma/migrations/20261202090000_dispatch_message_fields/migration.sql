-- Paste dispatch message: loading and dump locations from the client message.
-- client_job_ref, site contact, material and source message reuse the existing
-- clientReference, foremanName, materialText and originalSms columns (D-31).
ALTER TABLE `jobs`
  ADD COLUMN `pickupLocation` VARCHAR(500) NULL,
  ADD COLUMN `dumpLocation` VARCHAR(500) NULL;
