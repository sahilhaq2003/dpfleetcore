-- CreateTable
CREATE TABLE `users` (
    `id` CHAR(26) NOT NULL,
    `email` VARCHAR(254) NULL,
    `emailVerifiedAt` DATETIME(3) NULL,
    `phoneE164` VARCHAR(20) NULL,
    `phoneVerifiedAt` DATETIME(3) NULL,
    `passwordHash` VARCHAR(255) NULL,
    `displayName` VARCHAR(120) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `deactivatedAt` DATETIME(3) NULL,
    `failedLoginCount` INTEGER NOT NULL DEFAULT 0,
    `lockedUntil` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `users_email_key`(`email`),
    UNIQUE INDEX `users_phoneE164_key`(`phoneE164`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `roles` (
    `id` CHAR(26) NOT NULL,
    `key` ENUM('DISPATCHER_ADMIN', 'OFFICE_STAFF', 'DRIVER', 'GARAGE_SUPERVISOR', 'MANAGEMENT') NOT NULL,

    UNIQUE INDEX `roles_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `permissions` (
    `id` CHAR(26) NOT NULL,
    `key` VARCHAR(64) NOT NULL,

    UNIQUE INDEX `permissions_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_roles` (
    `userId` CHAR(26) NOT NULL,
    `roleId` CHAR(26) NOT NULL,

    PRIMARY KEY (`userId`, `roleId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `role_permissions` (
    `roleId` CHAR(26) NOT NULL,
    `permissionId` CHAR(26) NOT NULL,

    PRIMARY KEY (`roleId`, `permissionId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `invitations` (
    `id` CHAR(26) NOT NULL,
    `email` VARCHAR(254) NULL,
    `phoneE164` VARCHAR(20) NULL,
    `roleKeys` JSON NOT NULL,
    `tokenHash` CHAR(64) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `acceptedAt` DATETIME(3) NULL,
    `revokedAt` DATETIME(3) NULL,
    `invitedById` CHAR(26) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `invitations_tokenHash_key`(`tokenHash`),
    INDEX `invitations_email_idx`(`email`),
    INDEX `invitations_phoneE164_idx`(`phoneE164`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `otp_challenges` (
    `id` CHAR(26) NOT NULL,
    `userId` CHAR(26) NOT NULL,
    `purpose` VARCHAR(24) NOT NULL,
    `codeHash` CHAR(64) NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `expiresAt` DATETIME(3) NOT NULL,
    `consumedAt` DATETIME(3) NULL,
    `deliveryId` CHAR(26) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `otp_challenges_userId_purpose_createdAt_idx`(`userId`, `purpose`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `authentication_sessions` (
    `id` CHAR(26) NOT NULL,
    `userId` CHAR(26) NOT NULL,
    `refreshTokenHash` CHAR(64) NOT NULL,
    `userAgent` VARCHAR(255) NULL,
    `ipHash` CHAR(64) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastUsedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expiresAt` DATETIME(3) NOT NULL,
    `revokedAt` DATETIME(3) NULL,
    `revokedReason` VARCHAR(64) NULL,

    UNIQUE INDEX `authentication_sessions_refreshTokenHash_key`(`refreshTokenHash`),
    INDEX `authentication_sessions_userId_revokedAt_idx`(`userId`, `revokedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `user_preferences` (
    `userId` CHAR(26) NOT NULL,
    `locale` ENUM('fr_CA', 'en_CA') NOT NULL DEFAULT 'fr_CA',
    `timeZone` VARCHAR(64) NOT NULL DEFAULT 'America/Toronto',
    `theme` VARCHAR(8) NOT NULL DEFAULT 'system',
    `notifyEmail` BOOLEAN NOT NULL DEFAULT true,
    `notifySms` BOOLEAN NOT NULL DEFAULT false,
    `notifyPush` BOOLEAN NOT NULL DEFAULT true,

    PRIMARY KEY (`userId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `clients` (
    `id` CHAR(26) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `aliases` JSON NOT NULL,
    `billingNotes` TEXT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `deactivatedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `clients_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `client_rates` (
    `id` CHAR(26) NOT NULL,
    `clientId` CHAR(26) NOT NULL,
    `billingMethodId` CHAR(26) NOT NULL,
    `equipmentTypeId` CHAR(26) NULL,
    `rate` DECIMAL(10, 4) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'CAD',
    `effectiveFrom` DATE NOT NULL,
    `effectiveTo` DATE NULL,
    `approvedById` CHAR(26) NULL,
    `approvedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `client_rates_clientId_billingMethodId_effectiveFrom_idx`(`clientId`, `billingMethodId`, `effectiveFrom`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `drivers` (
    `id` CHAR(26) NOT NULL,
    `userId` CHAR(26) NULL,
    `employeeNo` VARCHAR(32) NULL,
    `fullName` VARCHAR(160) NOT NULL,
    `phoneE164` VARCHAR(20) NULL,
    `licenceClass` VARCHAR(16) NULL,
    `homeTimeZone` VARCHAR(64) NOT NULL DEFAULT 'America/Toronto',
    `active` BOOLEAN NOT NULL DEFAULT true,
    `deactivatedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `drivers_userId_key`(`userId`),
    UNIQUE INDEX `drivers_employeeNo_key`(`employeeNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `equipment_types` (
    `id` CHAR(26) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `labelFr` VARCHAR(120) NOT NULL,
    `labelEn` VARCHAR(120) NOT NULL,
    `aliases` JSON NOT NULL,
    `compatibleWith` JSON NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `deactivatedAt` DATETIME(3) NULL,

    UNIQUE INDEX `equipment_types_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `work_types` (
    `id` CHAR(26) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `labelFr` VARCHAR(120) NOT NULL,
    `labelEn` VARCHAR(120) NOT NULL,
    `aliases` JSON NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `deactivatedAt` DATETIME(3) NULL,

    UNIQUE INDEX `work_types_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `materials` (
    `id` CHAR(26) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `aliases` JSON NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `deactivatedAt` DATETIME(3) NULL,

    UNIQUE INDEX `materials_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `billing_methods` (
    `id` CHAR(26) NOT NULL,
    `code` VARCHAR(16) NOT NULL,
    `labelFr` VARCHAR(64) NOT NULL,
    `labelEn` VARCHAR(64) NOT NULL,
    `unit` VARCHAR(8) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `billing_methods_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `expense_categories` (
    `id` CHAR(26) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `labelFr` VARCHAR(64) NOT NULL,
    `labelEn` VARCHAR(64) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `expense_categories_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_categories` (
    `id` CHAR(26) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `labelFr` VARCHAR(64) NOT NULL,
    `labelEn` VARCHAR(64) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `maintenance_categories_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `technicians` (
    `id` CHAR(26) NOT NULL,
    `fullName` VARCHAR(160) NOT NULL,
    `external` BOOLEAN NOT NULL DEFAULT false,
    `active` BOOLEAN NOT NULL DEFAULT true,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `locations` (
    `id` CHAR(26) NOT NULL,
    `name` VARCHAR(160) NOT NULL,
    `aliases` JSON NOT NULL,
    `kind` VARCHAR(16) NOT NULL,
    `addressLine` VARCHAR(255) NULL,
    `city` VARCHAR(120) NULL,
    `province` VARCHAR(8) NULL,
    `country` CHAR(2) NOT NULL DEFAULT 'CA',
    `latitude` DECIMAL(9, 6) NULL,
    `longitude` DECIMAL(9, 6) NULL,
    `geocodeConfirmedById` CHAR(26) NULL,
    `geocodeConfirmedAt` DATETIME(3) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    INDEX `locations_name_idx`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `trucks` (
    `id` CHAR(26) NOT NULL,
    `unitNumber` VARCHAR(32) NOT NULL,
    `plate` VARCHAR(16) NOT NULL,
    `equipmentTypeId` CHAR(26) NOT NULL,
    `make` VARCHAR(64) NULL,
    `model` VARCHAR(64) NULL,
    `year` SMALLINT NULL,
    `odometerKm` INTEGER NULL,
    `status` ENUM('AVAILABLE', 'ASSIGNED', 'IN_GARAGE', 'OUT_OF_SERVICE') NOT NULL DEFAULT 'AVAILABLE',
    `notes` TEXT NULL,
    `trailerId` CHAR(26) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `version` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `trucks_unitNumber_key`(`unitNumber`),
    UNIQUE INDEX `trucks_plate_key`(`plate`),
    UNIQUE INDEX `trucks_trailerId_key`(`trailerId`),
    INDEX `trucks_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `trailers` (
    `id` CHAR(26) NOT NULL,
    `unitNumber` VARCHAR(32) NOT NULL,
    `plate` VARCHAR(16) NULL,
    `equipmentTypeId` CHAR(26) NULL,
    `hasSlidingTarp` BOOLEAN NOT NULL DEFAULT false,
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `trailers_unitNumber_key`(`unitNumber`),
    UNIQUE INDEX `trailers_plate_key`(`plate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `fleet_status_history` (
    `id` CHAR(26) NOT NULL,
    `truckId` CHAR(26) NOT NULL,
    `fromStatus` ENUM('AVAILABLE', 'ASSIGNED', 'IN_GARAGE', 'OUT_OF_SERVICE') NULL,
    `toStatus` ENUM('AVAILABLE', 'ASSIGNED', 'IN_GARAGE', 'OUT_OF_SERVICE') NOT NULL,
    `reason` VARCHAR(500) NULL,
    `workOrderId` CHAR(26) NULL,
    `actorId` CHAR(26) NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `fleet_status_history_truckId_at_idx`(`truckId`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `odometer_records` (
    `id` CHAR(26) NOT NULL,
    `truckId` CHAR(26) NOT NULL,
    `km` INTEGER NOT NULL,
    `source` VARCHAR(16) NOT NULL,
    `sourceId` CHAR(26) NULL,
    `recordedAt` DATETIME(3) NOT NULL,
    `actorId` CHAR(26) NOT NULL,

    INDEX `odometer_records_truckId_recordedAt_idx`(`truckId`, `recordedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `jobs` (
    `id` CHAR(26) NOT NULL,
    `jobNumber` VARCHAR(20) NOT NULL,
    `clientReference` VARCHAR(64) NULL,
    `clientId` CHAR(26) NULL,
    `clientNameSnapshot` VARCHAR(160) NULL,
    `projectName` VARCHAR(160) NULL,
    `serviceDate` DATE NOT NULL,
    `requestedStartAt` DATETIME(3) NULL,
    `timeZone` VARCHAR(64) NOT NULL DEFAULT 'America/Toronto',
    `materialId` CHAR(26) NULL,
    `materialText` VARCHAR(160) NULL,
    `workTypeId` CHAR(26) NULL,
    `workTypeLabelSnapshot` VARCHAR(120) NULL,
    `equipmentTypeId` CHAR(26) NULL,
    `equipmentLabelSnapshot` VARCHAR(120) NULL,
    `trucksRequested` SMALLINT NULL,
    `billingMethodId` CHAR(26) NULL,
    `agreedRate` DECIMAL(10, 4) NULL,
    `agreedRateApprovedById` CHAR(26) NULL,
    `foremanName` VARCHAR(160) NULL,
    `foremanContact` VARCHAR(64) NULL,
    `safetyInstructions` TEXT NULL,
    `notes` TEXT NULL,
    `originalSms` TEXT NULL,
    `aiExtractionId` CHAR(26) NULL,
    `status` ENUM('DRAFT', 'ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS', 'ON_BREAK', 'COMPLETED', 'UNDER_REVIEW', 'VERIFIED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `duplicatedFromId` CHAR(26) NULL,
    `cancelledAt` DATETIME(3) NULL,
    `cancelReason` VARCHAR(500) NULL,
    `version` INTEGER NOT NULL DEFAULT 0,
    `createdById` CHAR(26) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `jobs_jobNumber_key`(`jobNumber`),
    INDEX `jobs_serviceDate_status_idx`(`serviceDate`, `status`),
    INDEX `jobs_clientId_serviceDate_idx`(`clientId`, `serviceDate`),
    INDEX `jobs_clientReference_idx`(`clientReference`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_stops` (
    `id` CHAR(26) NOT NULL,
    `jobId` CHAR(26) NOT NULL,
    `sequence` SMALLINT NOT NULL,
    `kind` VARCHAR(16) NOT NULL,
    `locationId` CHAR(26) NULL,
    `addressText` VARCHAR(255) NULL,
    `latitude` DECIMAL(9, 6) NULL,
    `longitude` DECIMAL(9, 6) NULL,
    `geocodeConfirmed` BOOLEAN NOT NULL DEFAULT false,
    `instructions` TEXT NULL,

    UNIQUE INDEX `job_stops_jobId_sequence_key`(`jobId`, `sequence`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_assignments` (
    `id` CHAR(26) NOT NULL,
    `jobId` CHAR(26) NOT NULL,
    `sequence` SMALLINT NOT NULL,
    `driverId` CHAR(26) NULL,
    `truckId` CHAR(26) NULL,
    `plannedStartAt` DATETIME(3) NULL,
    `plannedEndAt` DATETIME(3) NULL,
    `status` ENUM('DRAFT', 'ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS', 'ON_BREAK', 'COMPLETED', 'UNDER_REVIEW', 'VERIFIED', 'CANCELLED') NOT NULL DEFAULT 'DRAFT',
    `travelSec` INTEGER NOT NULL DEFAULT 0,
    `netWorkSec` INTEGER NOT NULL DEFAULT 0,
    `breakSec` INTEGER NOT NULL DEFAULT 0,
    `actualTrips` SMALLINT NULL,
    `actualTonnes` DECIMAL(12, 3) NULL,
    `completionNotes` TEXT NULL,
    `pendingDocuments` BOOLEAN NOT NULL DEFAULT false,
    `overrideReason` VARCHAR(500) NULL,
    `overrideById` CHAR(26) NULL,
    `version` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `job_assignments_driverId_plannedStartAt_idx`(`driverId`, `plannedStartAt`),
    INDEX `job_assignments_truckId_plannedStartAt_idx`(`truckId`, `plannedStartAt`),
    INDEX `job_assignments_status_idx`(`status`),
    UNIQUE INDEX `job_assignments_jobId_sequence_key`(`jobId`, `sequence`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `assignment_status_history` (
    `id` CHAR(26) NOT NULL,
    `assignmentId` CHAR(26) NOT NULL,
    `fromStatus` ENUM('DRAFT', 'ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS', 'ON_BREAK', 'COMPLETED', 'UNDER_REVIEW', 'VERIFIED', 'CANCELLED') NULL,
    `toStatus` ENUM('DRAFT', 'ASSIGNED', 'EN_ROUTE', 'IN_PROGRESS', 'ON_BREAK', 'COMPLETED', 'UNDER_REVIEW', 'VERIFIED', 'CANCELLED') NOT NULL,
    `cause` VARCHAR(32) NOT NULL,
    `causeId` CHAR(26) NULL,
    `actorId` CHAR(26) NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `assignment_status_history_assignmentId_at_idx`(`assignmentId`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_notes` (
    `id` CHAR(26) NOT NULL,
    `jobId` CHAR(26) NOT NULL,
    `authorId` CHAR(26) NOT NULL,
    `body` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_attachments` (
    `id` CHAR(26) NOT NULL,
    `jobId` CHAR(26) NOT NULL,
    `documentId` CHAR(26) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `job_attachments_jobId_documentId_key`(`jobId`, `documentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_billing_items` (
    `id` CHAR(26) NOT NULL,
    `jobId` CHAR(26) NOT NULL,
    `description` VARCHAR(255) NOT NULL,
    `billingMethodId` CHAR(26) NULL,
    `quantity` DECIMAL(12, 3) NOT NULL,
    `rate` DECIMAL(10, 4) NULL,
    `approvedById` CHAR(26) NULL,
    `approvedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `time_events` (
    `id` CHAR(26) NOT NULL,
    `idempotencyKey` VARCHAR(64) NOT NULL,
    `assignmentId` CHAR(26) NOT NULL,
    `driverId` CHAR(26) NOT NULL,
    `type` ENUM('EN_ROUTE', 'START_JOB', 'BREAK_START', 'BREAK_END', 'FINISH_JOB') NOT NULL,
    `deviceAt` DATETIME(3) NOT NULL,
    `serverAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `latitude` DECIMAL(9, 6) NULL,
    `longitude` DECIMAL(9, 6) NULL,
    `accuracyM` DECIMAL(8, 2) NULL,
    `permissionState` VARCHAR(16) NOT NULL,
    `syncStatus` VARCHAR(16) NOT NULL,
    `syncOutcome` VARCHAR(16) NOT NULL DEFAULT 'ACCEPTED',
    `supersededById` CHAR(26) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `time_events_idempotencyKey_key`(`idempotencyKey`),
    INDEX `time_events_assignmentId_deviceAt_idx`(`assignmentId`, `deviceAt`),
    INDEX `time_events_driverId_deviceAt_idx`(`driverId`, `deviceAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `time_correction_requests` (
    `id` CHAR(26) NOT NULL,
    `assignmentId` CHAR(26) NULL,
    `driverId` CHAR(26) NOT NULL,
    `kind` VARCHAR(24) NOT NULL,
    `targetEventId` CHAR(26) NULL,
    `proposed` JSON NOT NULL,
    `reason` VARCHAR(1000) NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    `requestedById` CHAR(26) NOT NULL,
    `reviewedById` CHAR(26) NULL,
    `reviewedAt` DATETIME(3) NULL,
    `reviewNote` VARCHAR(1000) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `time_correction_requests_driverId_status_idx`(`driverId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `time_correction_history` (
    `id` CHAR(26) NOT NULL,
    `requestId` CHAR(26) NULL,
    `originalEventId` CHAR(26) NULL,
    `newEventId` CHAR(26) NULL,
    `before` JSON NULL,
    `after` JSON NULL,
    `reason` VARCHAR(1000) NOT NULL,
    `actorId` CHAR(26) NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `gps_locations` (
    `id` CHAR(26) NOT NULL,
    `driverId` CHAR(26) NOT NULL,
    `assignmentId` CHAR(26) NULL,
    `truckId` CHAR(26) NULL,
    `latitude` DECIMAL(9, 6) NOT NULL,
    `longitude` DECIMAL(9, 6) NOT NULL,
    `accuracyM` DECIMAL(8, 2) NULL,
    `deviceAt` DATETIME(3) NOT NULL,
    `serverAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `source` VARCHAR(16) NOT NULL,
    `idempotencyKey` VARCHAR(64) NOT NULL,

    UNIQUE INDEX `gps_locations_idempotencyKey_key`(`idempotencyKey`),
    INDEX `gps_locations_driverId_deviceAt_idx`(`driverId`, `deviceAt`),
    INDEX `gps_locations_serverAt_idx`(`serverAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `synchronization_events` (
    `id` CHAR(26) NOT NULL,
    `userId` CHAR(26) NOT NULL,
    `deviceId` VARCHAR(64) NOT NULL,
    `batchSize` INTEGER NOT NULL,
    `accepted` INTEGER NOT NULL,
    `duplicates` INTEGER NOT NULL,
    `conflicts` INTEGER NOT NULL,
    `rejected` INTEGER NOT NULL,
    `details` JSON NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `synchronization_events_userId_at_idx`(`userId`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `idempotency_records` (
    `key` VARCHAR(64) NOT NULL,
    `userId` CHAR(26) NOT NULL,
    `route` VARCHAR(128) NOT NULL,
    `requestHash` CHAR(64) NOT NULL,
    `responseCode` SMALLINT NOT NULL,
    `responseBody` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idempotency_records_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `documents` (
    `id` CHAR(26) NOT NULL,
    `storageKey` VARCHAR(255) NOT NULL,
    `originalName` VARCHAR(255) NOT NULL,
    `mimeType` VARCHAR(64) NOT NULL,
    `sizeBytes` INTEGER NOT NULL,
    `sha256` CHAR(64) NOT NULL,
    `dhash` CHAR(16) NULL,
    `documentType` VARCHAR(24) NOT NULL,
    `status` ENUM('UPLOADED', 'QUEUED', 'PROCESSING', 'EXTRACTION_COMPLETED', 'REVIEW_REQUIRED', 'PROCESSING_FAILED', 'VERIFIED', 'RETURNED_FOR_CORRECTION') NOT NULL DEFAULT 'UPLOADED',
    `unreadable` BOOLEAN NOT NULL DEFAULT false,
    `malwareScan` VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    `uploadedById` CHAR(26) NOT NULL,
    `assignmentId` CHAR(26) NULL,
    `truckId` CHAR(26) NULL,
    `uploadedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `retainUntil` DATETIME(3) NULL,

    UNIQUE INDEX `documents_storageKey_key`(`storageKey`),
    INDEX `documents_sha256_idx`(`sha256`),
    INDEX `documents_dhash_idx`(`dhash`),
    INDEX `documents_assignmentId_idx`(`assignmentId`),
    INDEX `documents_status_documentType_idx`(`status`, `documentType`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ocr_processing_jobs` (
    `id` CHAR(26) NOT NULL,
    `documentId` CHAR(26) NOT NULL,
    `queueJobId` VARCHAR(64) NULL,
    `attempt` INTEGER NOT NULL DEFAULT 1,
    `state` VARCHAR(16) NOT NULL,
    `error` VARCHAR(1000) NULL,
    `startedAt` DATETIME(3) NULL,
    `finishedAt` DATETIME(3) NULL,

    INDEX `ocr_processing_jobs_documentId_idx`(`documentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_extractions` (
    `id` CHAR(26) NOT NULL,
    `documentId` CHAR(26) NOT NULL,
    `engine` VARCHAR(64) NOT NULL,
    `engineVersion` VARCHAR(32) NOT NULL,
    `templateId` VARCHAR(64) NULL,
    `result` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `document_extractions_documentId_createdAt_idx`(`documentId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `job_tickets` (
    `id` CHAR(26) NOT NULL,
    `stableId` VARCHAR(20) NOT NULL,
    `assignmentId` CHAR(26) NOT NULL,
    `issuerKey` VARCHAR(64) NOT NULL,
    `ticketNumber` VARCHAR(32) NULL,
    `ticketNumberNorm` VARCHAR(32) NULL,
    `documentIds` JSON NOT NULL,
    `ticketDate` DATE NULL,
    `startLocal` CHAR(5) NULL,
    `endLocal` CHAR(5) NULL,
    `ticketHours` DECIMAL(6, 2) NULL,
    `breakHours` DECIMAL(6, 2) NULL,
    `totalTrips` SMALLINT NULL,
    `doubleTrips` SMALLINT NULL,
    `tonnes` DECIMAL(12, 3) NULL,
    `tollAmount` DECIMAL(12, 2) NULL,
    `plate` VARCHAR(16) NULL,
    `driverNameOnTicket` VARCHAR(160) NULL,
    `signaturePresent` BOOLEAN NULL,
    `status` VARCHAR(24) NOT NULL DEFAULT 'DRAFT',
    `verifiedById` CHAR(26) NULL,
    `verifiedAt` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `job_tickets_stableId_key`(`stableId`),
    INDEX `job_tickets_issuerKey_ticketNumberNorm_idx`(`issuerKey`, `ticketNumberNorm`),
    INDEX `job_tickets_status_ticketDate_idx`(`status`, `ticketDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ticket_verifications` (
    `id` CHAR(26) NOT NULL,
    `ticketId` CHAR(26) NOT NULL,
    `action` VARCHAR(24) NOT NULL,
    `note` VARCHAR(1000) NULL,
    `actorId` CHAR(26) NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_corrections` (
    `id` CHAR(26) NOT NULL,
    `entityType` VARCHAR(24) NOT NULL,
    `entityId` CHAR(26) NOT NULL,
    `field` VARCHAR(64) NOT NULL,
    `ocrValue` VARCHAR(500) NULL,
    `previousValue` VARCHAR(500) NULL,
    `newValue` VARCHAR(500) NULL,
    `ocrConfidence` DECIMAL(5, 1) NULL,
    `reason` VARCHAR(500) NULL,
    `actorId` CHAR(26) NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `document_corrections_entityType_entityId_idx`(`entityType`, `entityId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `duplicate_flags` (
    `id` CHAR(26) NOT NULL,
    `kind` VARCHAR(24) NOT NULL,
    `entityType` VARCHAR(24) NOT NULL,
    `entityId` CHAR(26) NOT NULL,
    `otherId` CHAR(26) NOT NULL,
    `evidence` JSON NOT NULL,
    `resolution` VARCHAR(24) NULL,
    `resolvedById` CHAR(26) NULL,
    `resolvedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `duplicate_flags_kind_entityId_otherId_key`(`kind`, `entityId`, `otherId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `fuel_receipts` (
    `id` CHAR(26) NOT NULL,
    `documentId` CHAR(26) NULL,
    `truckId` CHAR(26) NOT NULL,
    `driverId` CHAR(26) NULL,
    `assignmentId` CHAR(26) NULL,
    `supplier` VARCHAR(120) NULL,
    `station` VARCHAR(160) NULL,
    `receiptNumber` VARCHAR(64) NULL,
    `transactionDate` DATE NULL,
    `fuelType` VARCHAR(24) NULL,
    `litres` DECIMAL(12, 3) NULL,
    `unitPrice` DECIMAL(10, 4) NULL,
    `subtotal` DECIMAL(12, 2) NULL,
    `gst` DECIMAL(12, 2) NULL,
    `qst` DECIMAL(12, 2) NULL,
    `otherTax` DECIMAL(12, 2) NULL,
    `total` DECIMAL(12, 2) NULL,
    `currency` CHAR(3) NULL,
    `odometerKm` INTEGER NULL,
    `duplicateKey` VARCHAR(191) NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'DRAFT',
    `verifiedById` CHAR(26) NULL,
    `verifiedAt` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `fuel_receipts_truckId_transactionDate_idx`(`truckId`, `transactionDate`),
    INDEX `fuel_receipts_duplicateKey_idx`(`duplicateKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `expenses` (
    `id` CHAR(26) NOT NULL,
    `categoryId` CHAR(26) NOT NULL,
    `documentId` CHAR(26) NULL,
    `truckId` CHAR(26) NULL,
    `driverId` CHAR(26) NULL,
    `assignmentId` CHAR(26) NULL,
    `vendor` VARCHAR(160) NULL,
    `receiptNumber` VARCHAR(64) NULL,
    `transactionDate` DATE NULL,
    `amount` DECIMAL(12, 2) NULL,
    `taxes` JSON NULL,
    `currency` CHAR(3) NULL,
    `description` VARCHAR(500) NULL,
    `duplicateKey` VARCHAR(191) NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'DRAFT',
    `verifiedById` CHAR(26) NULL,
    `verifiedAt` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `expenses_categoryId_transactionDate_idx`(`categoryId`, `transactionDate`),
    INDEX `expenses_duplicateKey_idx`(`duplicateKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `expense_verifications` (
    `id` CHAR(26) NOT NULL,
    `expenseId` CHAR(26) NOT NULL,
    `action` VARCHAR(16) NOT NULL,
    `note` VARCHAR(1000) NULL,
    `actorId` CHAR(26) NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `exchange_rates` (
    `id` CHAR(26) NOT NULL,
    `fromCurrency` CHAR(3) NOT NULL,
    `toCurrency` CHAR(3) NOT NULL,
    `effectiveDate` DATE NOT NULL,
    `rate` DECIMAL(12, 6) NOT NULL,
    `source` VARCHAR(64) NOT NULL,
    `approvedById` CHAR(26) NULL,
    `approvedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `exchange_rates_fromCurrency_toCurrency_effectiveDate_key`(`fromCurrency`, `toCurrency`, `effectiveDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `timesheets` (
    `id` CHAR(26) NOT NULL,
    `driverId` CHAR(26) NOT NULL,
    `weekStart` DATE NOT NULL,
    `timeZone` VARCHAR(64) NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'DRAFT',
    `totalNetWorkSec` INTEGER NOT NULL DEFAULT 0,
    `totalTravelSec` INTEGER NOT NULL DEFAULT 0,
    `totalOtherPaidSec` INTEGER NOT NULL DEFAULT 0,
    `totalPaidSec` INTEGER NOT NULL DEFAULT 0,
    `driverComment` VARCHAR(2000) NULL,
    `version` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `timesheets_status_weekStart_idx`(`status`, `weekStart`),
    UNIQUE INDEX `timesheets_driverId_weekStart_key`(`driverId`, `weekStart`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `timesheet_days` (
    `id` CHAR(26) NOT NULL,
    `timesheetId` CHAR(26) NOT NULL,
    `date` DATE NOT NULL,
    `firstStart` CHAR(5) NULL,
    `lastFinish` CHAR(5) NULL,
    `breakSec` INTEGER NOT NULL DEFAULT 0,
    `netWorkSec` INTEGER NOT NULL DEFAULT 0,
    `travelSec` INTEGER NOT NULL DEFAULT 0,
    `otherPaidSec` INTEGER NOT NULL DEFAULT 0,
    `otherPaidReason` VARCHAR(500) NULL,
    `totalPaidSec` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `timesheet_days_timesheetId_date_key`(`timesheetId`, `date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `timesheet_job_links` (
    `id` CHAR(26) NOT NULL,
    `timesheetDayId` CHAR(26) NOT NULL,
    `assignmentId` CHAR(26) NOT NULL,

    UNIQUE INDEX `timesheet_job_links_timesheetDayId_assignmentId_key`(`timesheetDayId`, `assignmentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `timesheet_approvals` (
    `id` CHAR(26) NOT NULL,
    `timesheetId` CHAR(26) NOT NULL,
    `action` VARCHAR(16) NOT NULL,
    `reason` VARCHAR(1000) NULL,
    `snapshot` JSON NOT NULL,
    `actorId` CHAR(26) NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `timesheet_approvals_timesheetId_at_idx`(`timesheetId`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_work_orders` (
    `id` CHAR(26) NOT NULL,
    `number` VARCHAR(20) NOT NULL,
    `truckId` CHAR(26) NOT NULL,
    `enteredAt` DATETIME(3) NOT NULL,
    `odometerKm` INTEGER NULL,
    `reportedIssue` TEXT NOT NULL,
    `categoryId` CHAR(26) NULL,
    `technicianId` CHAR(26) NULL,
    `workPerformed` TEXT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    `expectedReturnAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,
    `releasedAt` DATETIME(3) NULL,
    `releasedById` CHAR(26) NULL,
    `totalCost` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `notes` TEXT NULL,
    `version` INTEGER NOT NULL DEFAULT 0,
    `createdById` CHAR(26) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `maintenance_work_orders_number_key`(`number`),
    INDEX `maintenance_work_orders_truckId_enteredAt_idx`(`truckId`, `enteredAt`),
    INDEX `maintenance_work_orders_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_parts` (
    `id` CHAR(26) NOT NULL,
    `workOrderId` CHAR(26) NOT NULL,
    `partNumber` VARCHAR(64) NULL,
    `description` VARCHAR(255) NOT NULL,
    `quantity` DECIMAL(10, 3) NOT NULL,
    `unitCost` DECIMAL(12, 2) NOT NULL,
    `currency` CHAR(3) NOT NULL DEFAULT 'CAD',

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_labour` (
    `id` CHAR(26) NOT NULL,
    `workOrderId` CHAR(26) NOT NULL,
    `technicianId` CHAR(26) NULL,
    `durationSec` INTEGER NOT NULL,
    `hourlyCost` DECIMAL(10, 2) NULL,
    `description` VARCHAR(255) NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_attachments` (
    `id` CHAR(26) NOT NULL,
    `workOrderId` CHAR(26) NOT NULL,
    `documentId` CHAR(26) NOT NULL,

    UNIQUE INDEX `maintenance_attachments_workOrderId_documentId_key`(`workOrderId`, `documentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `maintenance_schedules` (
    `id` CHAR(26) NOT NULL,
    `truckId` CHAR(26) NOT NULL,
    `categoryId` CHAR(26) NULL,
    `description` VARCHAR(255) NOT NULL,
    `intervalDays` INTEGER NULL,
    `intervalKm` INTEGER NULL,
    `lastDoneAt` DATE NULL,
    `lastDoneKm` INTEGER NULL,
    `nextDueAt` DATE NULL,
    `nextDueKm` INTEGER NULL,
    `reminderLeadDays` INTEGER NOT NULL DEFAULT 7,
    `reminderLeadKm` INTEGER NOT NULL DEFAULT 1000,
    `active` BOOLEAN NOT NULL DEFAULT true,

    INDEX `maintenance_schedules_nextDueAt_idx`(`nextDueAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ai_extraction_records` (
    `id` CHAR(26) NOT NULL,
    `sourceText` TEXT NOT NULL,
    `engineVersion` VARCHAR(32) NOT NULL,
    `ruleResult` JSON NOT NULL,
    `llmModel` VARCHAR(64) NULL,
    `llmRawOutput` JSON NULL,
    `llmRejected` JSON NULL,
    `finalDraft` JSON NOT NULL,
    `durationMs` INTEGER NOT NULL,
    `createdById` CHAR(26) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `extraction_rule_configurations` (
    `id` CHAR(26) NOT NULL,
    `kind` VARCHAR(32) NOT NULL,
    `key` VARCHAR(120) NOT NULL,
    `value` JSON NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `updatedById` CHAR(26) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `extraction_rule_configurations_kind_key_key`(`kind`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `extraction_review_history` (
    `id` CHAR(26) NOT NULL,
    `extractionId` CHAR(26) NOT NULL,
    `field` VARCHAR(64) NOT NULL,
    `extractedValue` JSON NULL,
    `confirmedValue` JSON NULL,
    `action` VARCHAR(16) NOT NULL,
    `actorId` CHAR(26) NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `extraction_review_history_extractionId_idx`(`extractionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notifications` (
    `id` CHAR(26) NOT NULL,
    `userId` CHAR(26) NOT NULL,
    `eventType` VARCHAR(48) NOT NULL,
    `entityType` VARCHAR(32) NOT NULL,
    `entityId` CHAR(26) NOT NULL,
    `payload` JSON NOT NULL,
    `readAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notifications_userId_readAt_createdAt_idx`(`userId`, `readAt`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_deliveries` (
    `id` CHAR(26) NOT NULL,
    `notificationId` CHAR(26) NOT NULL,
    `channel` VARCHAR(8) NOT NULL,
    `status` VARCHAR(16) NOT NULL,
    `providerMessageId` VARCHAR(128) NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `lastError` VARCHAR(1000) NULL,
    `sentAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notification_deliveries_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `actorId` CHAR(26) NULL,
    `action` VARCHAR(64) NOT NULL,
    `entityType` VARCHAR(48) NOT NULL,
    `entityId` VARCHAR(64) NULL,
    `previousValue` JSON NULL,
    `newValue` JSON NULL,
    `reason` VARCHAR(1000) NULL,
    `correlationId` VARCHAR(64) NOT NULL,
    `ipHash` CHAR(64) NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `audit_logs_entityType_entityId_at_idx`(`entityType`, `entityId`, `at`),
    INDEX `audit_logs_actorId_at_idx`(`actorId`, `at`),
    INDEX `audit_logs_action_at_idx`(`action`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `export_history` (
    `id` CHAR(26) NOT NULL,
    `kind` VARCHAR(24) NOT NULL,
    `format` VARCHAR(8) NOT NULL,
    `filters` JSON NOT NULL,
    `templateId` CHAR(26) NULL,
    `rowCount` INTEGER NOT NULL,
    `sha256` CHAR(64) NULL,
    `actorId` CHAR(26) NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `export_history_actorId_at_idx`(`actorId`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `export_templates` (
    `id` CHAR(26) NOT NULL,
    `kind` VARCHAR(24) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `columns` JSON NOT NULL,
    `isDefault` BOOLEAN NOT NULL DEFAULT false,
    `updatedById` CHAR(26) NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `export_templates_kind_name_key`(`kind`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `system_settings` (
    `key` VARCHAR(96) NOT NULL,
    `value` JSON NOT NULL,
    `provisional` BOOLEAN NOT NULL DEFAULT true,
    `updatedById` CHAR(26) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `background_job_records` (
    `id` CHAR(26) NOT NULL,
    `queue` VARCHAR(48) NOT NULL,
    `jobName` VARCHAR(64) NOT NULL,
    `externalId` VARCHAR(64) NULL,
    `state` VARCHAR(16) NOT NULL,
    `payload` JSON NULL,
    `error` VARCHAR(1000) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `finishedAt` DATETIME(3) NULL,

    INDEX `background_job_records_queue_state_idx`(`queue`, `state`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `integration_configurations` (
    `key` VARCHAR(64) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `settings` JSON NOT NULL,
    `lastCheckAt` DATETIME(3) NULL,
    `lastCheckOk` BOOLEAN NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `role_permissions` ADD CONSTRAINT `role_permissions_permissionId_fkey` FOREIGN KEY (`permissionId`) REFERENCES `permissions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `invitations` ADD CONSTRAINT `invitations_invitedById_fkey` FOREIGN KEY (`invitedById`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `otp_challenges` ADD CONSTRAINT `otp_challenges_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `authentication_sessions` ADD CONSTRAINT `authentication_sessions_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_preferences` ADD CONSTRAINT `user_preferences_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_rates` ADD CONSTRAINT `client_rates_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `clients`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `client_rates` ADD CONSTRAINT `client_rates_billingMethodId_fkey` FOREIGN KEY (`billingMethodId`) REFERENCES `billing_methods`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `drivers` ADD CONSTRAINT `drivers_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `trucks` ADD CONSTRAINT `trucks_equipmentTypeId_fkey` FOREIGN KEY (`equipmentTypeId`) REFERENCES `equipment_types`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `trucks` ADD CONSTRAINT `trucks_trailerId_fkey` FOREIGN KEY (`trailerId`) REFERENCES `trailers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `trailers` ADD CONSTRAINT `trailers_equipmentTypeId_fkey` FOREIGN KEY (`equipmentTypeId`) REFERENCES `equipment_types`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `fleet_status_history` ADD CONSTRAINT `fleet_status_history_truckId_fkey` FOREIGN KEY (`truckId`) REFERENCES `trucks`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `odometer_records` ADD CONSTRAINT `odometer_records_truckId_fkey` FOREIGN KEY (`truckId`) REFERENCES `trucks`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `jobs` ADD CONSTRAINT `jobs_clientId_fkey` FOREIGN KEY (`clientId`) REFERENCES `clients`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_stops` ADD CONSTRAINT `job_stops_jobId_fkey` FOREIGN KEY (`jobId`) REFERENCES `jobs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_assignments` ADD CONSTRAINT `job_assignments_jobId_fkey` FOREIGN KEY (`jobId`) REFERENCES `jobs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_assignments` ADD CONSTRAINT `job_assignments_driverId_fkey` FOREIGN KEY (`driverId`) REFERENCES `drivers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_assignments` ADD CONSTRAINT `job_assignments_truckId_fkey` FOREIGN KEY (`truckId`) REFERENCES `trucks`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assignment_status_history` ADD CONSTRAINT `assignment_status_history_assignmentId_fkey` FOREIGN KEY (`assignmentId`) REFERENCES `job_assignments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_notes` ADD CONSTRAINT `job_notes_jobId_fkey` FOREIGN KEY (`jobId`) REFERENCES `jobs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_attachments` ADD CONSTRAINT `job_attachments_jobId_fkey` FOREIGN KEY (`jobId`) REFERENCES `jobs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_billing_items` ADD CONSTRAINT `job_billing_items_jobId_fkey` FOREIGN KEY (`jobId`) REFERENCES `jobs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `time_events` ADD CONSTRAINT `time_events_assignmentId_fkey` FOREIGN KEY (`assignmentId`) REFERENCES `job_assignments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `time_events` ADD CONSTRAINT `time_events_driverId_fkey` FOREIGN KEY (`driverId`) REFERENCES `drivers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `gps_locations` ADD CONSTRAINT `gps_locations_driverId_fkey` FOREIGN KEY (`driverId`) REFERENCES `drivers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `documents` ADD CONSTRAINT `documents_assignmentId_fkey` FOREIGN KEY (`assignmentId`) REFERENCES `job_assignments`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ocr_processing_jobs` ADD CONSTRAINT `ocr_processing_jobs_documentId_fkey` FOREIGN KEY (`documentId`) REFERENCES `documents`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_extractions` ADD CONSTRAINT `document_extractions_documentId_fkey` FOREIGN KEY (`documentId`) REFERENCES `documents`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_tickets` ADD CONSTRAINT `job_tickets_assignmentId_fkey` FOREIGN KEY (`assignmentId`) REFERENCES `job_assignments`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ticket_verifications` ADD CONSTRAINT `ticket_verifications_ticketId_fkey` FOREIGN KEY (`ticketId`) REFERENCES `job_tickets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `fuel_receipts` ADD CONSTRAINT `fuel_receipts_truckId_fkey` FOREIGN KEY (`truckId`) REFERENCES `trucks`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expenses` ADD CONSTRAINT `expenses_truckId_fkey` FOREIGN KEY (`truckId`) REFERENCES `trucks`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `expense_verifications` ADD CONSTRAINT `expense_verifications_expenseId_fkey` FOREIGN KEY (`expenseId`) REFERENCES `expenses`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timesheets` ADD CONSTRAINT `timesheets_driverId_fkey` FOREIGN KEY (`driverId`) REFERENCES `drivers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timesheet_days` ADD CONSTRAINT `timesheet_days_timesheetId_fkey` FOREIGN KEY (`timesheetId`) REFERENCES `timesheets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timesheet_job_links` ADD CONSTRAINT `timesheet_job_links_timesheetDayId_fkey` FOREIGN KEY (`timesheetDayId`) REFERENCES `timesheet_days`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `timesheet_approvals` ADD CONSTRAINT `timesheet_approvals_timesheetId_fkey` FOREIGN KEY (`timesheetId`) REFERENCES `timesheets`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_work_orders` ADD CONSTRAINT `maintenance_work_orders_truckId_fkey` FOREIGN KEY (`truckId`) REFERENCES `trucks`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_parts` ADD CONSTRAINT `maintenance_parts_workOrderId_fkey` FOREIGN KEY (`workOrderId`) REFERENCES `maintenance_work_orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_labour` ADD CONSTRAINT `maintenance_labour_workOrderId_fkey` FOREIGN KEY (`workOrderId`) REFERENCES `maintenance_work_orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_attachments` ADD CONSTRAINT `maintenance_attachments_workOrderId_fkey` FOREIGN KEY (`workOrderId`) REFERENCES `maintenance_work_orders`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `maintenance_schedules` ADD CONSTRAINT `maintenance_schedules_truckId_fkey` FOREIGN KEY (`truckId`) REFERENCES `trucks`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notification_deliveries` ADD CONSTRAINT `notification_deliveries_notificationId_fkey` FOREIGN KEY (`notificationId`) REFERENCES `notifications`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
