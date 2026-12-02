-- Silent translation of pasted client messages (D-24): translated copy + detected language.
ALTER TABLE `jobs`
  ADD COLUMN `sourceMessageTranslated` TEXT NULL,
  ADD COLUMN `sourceLanguage` VARCHAR(8) NULL;
