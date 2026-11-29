-- DropForeignKey
ALTER TABLE `maintenance_work_orders` DROP FOREIGN KEY `maintenance_work_orders_truckId_fkey`;

-- DropIndex
DROP INDEX `clients_name_key` ON `clients`;

-- DropIndex
DROP INDEX `drivers_employeeNo_key` ON `drivers`;

-- DropIndex
DROP INDEX `job_tickets_issuerKey_ticketNumberNorm_idx` ON `job_tickets`;

-- DropIndex
DROP INDEX `job_tickets_stableId_key` ON `job_tickets`;

-- DropIndex
DROP INDEX `jobs_jobNumber_key` ON `jobs`;

-- DropIndex
DROP INDEX `jobs_serviceDate_status_idx` ON `jobs`;

-- DropIndex
DROP INDEX `maintenance_work_orders_number_key` ON `maintenance_work_orders`;

-- DropIndex
DROP INDEX `maintenance_work_orders_truckId_enteredAt_idx` ON `maintenance_work_orders`;

-- DropIndex
DROP INDEX `trucks_plate_key` ON `trucks`;

-- DropIndex
DROP INDEX `trucks_status_idx` ON `trucks`;

-- DropIndex
DROP INDEX `trucks_unitNumber_key` ON `trucks`;

-- AlterTable
ALTER TABLE `audit_logs` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `clients` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `documents` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `drivers` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `expenses` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `export_history` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `fuel_receipts` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `gps_locations` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `job_assignments` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `job_tickets` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `jobs` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `maintenance_work_orders` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `notifications` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `roles` MODIFY `key` ENUM('COMPANY_OWNER', 'COMPANY_ADMIN', 'DISPATCHER_ADMIN', 'OFFICE_STAFF', 'DRIVER', 'GARAGE_SUPERVISOR', 'MANAGEMENT') NOT NULL;

-- AlterTable
ALTER TABLE `time_events` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `timesheets` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `trucks` ADD COLUMN `companyId` CHAR(26) NULL;

-- AlterTable
ALTER TABLE `users` ADD COLUMN `isPlatformAdmin` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `companies` (
    `id` CHAR(26) NOT NULL,
    `applicationId` CHAR(26) NULL,
    `legalName` VARCHAR(180) NOT NULL,
    `tradingName` VARCHAR(180) NULL,
    `slug` VARCHAR(80) NOT NULL,
    `registrationNumber` VARCHAR(64) NULL,
    `businessType` VARCHAR(64) NULL,
    `country` VARCHAR(8) NOT NULL DEFAULT 'CA',
    `provinceOrState` VARCHAR(64) NULL,
    `city` VARCHAR(120) NULL,
    `address` VARCHAR(255) NULL,
    `postalCode` VARCHAR(24) NULL,
    `website` VARCHAR(255) NULL,
    `email` VARCHAR(254) NULL,
    `phone` VARCHAR(32) NULL,
    `logoUrl` VARCHAR(500) NULL,
    `defaultLanguage` ENUM('fr_CA', 'en_CA') NOT NULL DEFAULT 'fr_CA',
    `timeZone` VARCHAR(64) NOT NULL DEFAULT 'America/Toronto',
    `reportingCurrency` CHAR(3) NOT NULL DEFAULT 'CAD',
    `status` ENUM('PROVISIONING', 'PROVISIONING_FAILED', 'AWAITING_ACTIVATION', 'ACTIVE', 'SUSPENDED', 'ARCHIVED') NOT NULL DEFAULT 'AWAITING_ACTIVATION',
    `approvedAt` DATETIME(3) NULL,
    `approvedById` CHAR(26) NULL,
    `activatedAt` DATETIME(3) NULL,
    `archivedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `companies_applicationId_key`(`applicationId`),
    UNIQUE INDEX `companies_slug_key`(`slug`),
    INDEX `companies_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_memberships` (
    `id` CHAR(26) NOT NULL,
    `companyId` CHAR(26) NOT NULL,
    `userId` CHAR(26) NOT NULL,
    `roleKey` ENUM('COMPANY_OWNER', 'COMPANY_ADMIN', 'DISPATCHER_ADMIN', 'OFFICE_STAFF', 'DRIVER', 'GARAGE_SUPERVISOR', 'MANAGEMENT') NOT NULL,
    `status` ENUM('INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED') NOT NULL DEFAULT 'INVITED',
    `invitationTokenHash` CHAR(64) NULL,
    `invitationExpiresAt` DATETIME(3) NULL,
    `invitedById` CHAR(26) NULL,
    `joinedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `company_memberships_invitationTokenHash_key`(`invitationTokenHash`),
    INDEX `company_memberships_userId_status_idx`(`userId`, `status`),
    INDEX `company_memberships_companyId_status_idx`(`companyId`, `status`),
    UNIQUE INDEX `company_memberships_companyId_userId_key`(`companyId`, `userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_status_history` (
    `id` CHAR(26) NOT NULL,
    `companyId` CHAR(26) NOT NULL,
    `fromStatus` ENUM('PROVISIONING', 'PROVISIONING_FAILED', 'AWAITING_ACTIVATION', 'ACTIVE', 'SUSPENDED', 'ARCHIVED') NULL,
    `toStatus` ENUM('PROVISIONING', 'PROVISIONING_FAILED', 'AWAITING_ACTIVATION', 'ACTIVE', 'SUSPENDED', 'ARCHIVED') NOT NULL,
    `reason` VARCHAR(1000) NULL,
    `actorId` CHAR(26) NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `company_status_history_companyId_at_idx`(`companyId`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_entitlements` (
    `id` CHAR(26) NOT NULL,
    `companyId` CHAR(26) NOT NULL,
    `planName` VARCHAR(64) NOT NULL DEFAULT 'Standard',
    `maxTrucks` INTEGER NULL,
    `maxDrivers` INTEGER NULL,
    `maxUsers` INTEGER NULL,
    `maxStorageMb` INTEGER NULL,
    `enabledModules` JSON NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `company_entitlements_companyId_key`(`companyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_onboarding_progress` (
    `id` CHAR(26) NOT NULL,
    `companyId` CHAR(26) NOT NULL,
    `currentStep` INTEGER NOT NULL DEFAULT 1,
    `completedSteps` JSON NOT NULL,
    `completedAt` DATETIME(3) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `company_onboarding_progress_companyId_key`(`companyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_settings` (
    `id` CHAR(26) NOT NULL,
    `companyId` CHAR(26) NOT NULL,
    `key` VARCHAR(96) NOT NULL,
    `value` JSON NOT NULL,
    `provisional` BOOLEAN NOT NULL DEFAULT true,
    `updatedById` CHAR(26) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `company_settings_companyId_key_key`(`companyId`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_applications` (
    `id` CHAR(26) NOT NULL,
    `applicationReference` VARCHAR(32) NOT NULL,
    `legalName` VARCHAR(180) NOT NULL,
    `tradingName` VARCHAR(180) NULL,
    `registrationNumber` VARCHAR(64) NULL,
    `businessType` VARCHAR(64) NULL,
    `country` VARCHAR(8) NOT NULL DEFAULT 'CA',
    `provinceOrState` VARCHAR(64) NULL,
    `city` VARCHAR(120) NULL,
    `address` VARCHAR(255) NULL,
    `postalCode` VARCHAR(24) NULL,
    `website` VARCHAR(255) NULL,
    `companyEmail` VARCHAR(254) NOT NULL,
    `companyPhone` VARCHAR(32) NOT NULL,
    `fleetInformation` JSON NOT NULL,
    `proposedOwnerFirstName` VARCHAR(80) NOT NULL,
    `proposedOwnerLastName` VARCHAR(80) NOT NULL,
    `proposedOwnerTitle` VARCHAR(80) NULL,
    `proposedOwnerEmail` VARCHAR(254) NOT NULL,
    `proposedOwnerPhone` VARCHAR(32) NOT NULL,
    `preferredLanguage` ENUM('fr_CA', 'en_CA') NOT NULL DEFAULT 'fr_CA',
    `emailVerified` BOOLEAN NOT NULL DEFAULT false,
    `emailVerifyTokenHash` CHAR(64) NULL,
    `emailVerifyExpiresAt` DATETIME(3) NULL,
    `statusTokenHash` CHAR(64) NULL,
    `status` ENUM('EMAIL_VERIFICATION_PENDING', 'PENDING_REVIEW', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED', 'APPROVED', 'REJECTED', 'WITHDRAWN') NOT NULL DEFAULT 'EMAIL_VERIFICATION_PENDING',
    `assignedReviewerId` CHAR(26) NULL,
    `rejectionReason` VARCHAR(1000) NULL,
    `applicantMessage` VARCHAR(2000) NULL,
    `additionalInfoRequested` VARCHAR(2000) NULL,
    `additionalInfoResponse` JSON NULL,
    `consentAcceptedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `policyVersion` VARCHAR(32) NOT NULL DEFAULT '2026-01',
    `provisionedCompanyId` CHAR(26) NULL,
    `submittedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reviewedAt` DATETIME(3) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `company_applications_applicationReference_key`(`applicationReference`),
    UNIQUE INDEX `company_applications_emailVerifyTokenHash_key`(`emailVerifyTokenHash`),
    UNIQUE INDEX `company_applications_statusTokenHash_key`(`statusTokenHash`),
    INDEX `company_applications_status_submittedAt_idx`(`status`, `submittedAt`),
    INDEX `company_applications_proposedOwnerEmail_idx`(`proposedOwnerEmail`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `application_status_history` (
    `id` CHAR(26) NOT NULL,
    `applicationId` CHAR(26) NOT NULL,
    `fromStatus` ENUM('EMAIL_VERIFICATION_PENDING', 'PENDING_REVIEW', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED', 'APPROVED', 'REJECTED', 'WITHDRAWN') NULL,
    `toStatus` ENUM('EMAIL_VERIFICATION_PENDING', 'PENDING_REVIEW', 'UNDER_REVIEW', 'ADDITIONAL_INFORMATION_REQUIRED', 'APPROVED', 'REJECTED', 'WITHDRAWN') NOT NULL,
    `note` VARCHAR(1000) NULL,
    `actorId` CHAR(26) NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `application_status_history_applicationId_at_idx`(`applicationId`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `application_review_notes` (
    `id` CHAR(26) NOT NULL,
    `applicationId` CHAR(26) NOT NULL,
    `body` TEXT NOT NULL,
    `authorId` CHAR(26) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `application_review_notes_applicationId_createdAt_idx`(`applicationId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `platform_audit_logs` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `actorId` CHAR(26) NULL,
    `action` VARCHAR(64) NOT NULL,
    `entityType` VARCHAR(48) NOT NULL,
    `entityId` VARCHAR(64) NULL,
    `companyId` CHAR(26) NULL,
    `previousValue` JSON NULL,
    `newValue` JSON NULL,
    `reason` VARCHAR(1000) NULL,
    `correlationId` VARCHAR(64) NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `platform_audit_logs_entityType_entityId_at_idx`(`entityType`, `entityId`, `at`),
    INDEX `platform_audit_logs_companyId_at_idx`(`companyId`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `clients_companyId_idx` ON `clients`(`companyId`);

-- CreateIndex
CREATE UNIQUE INDEX `clients_companyId_name_key` ON `clients`(`companyId`, `name`);

-- CreateIndex
CREATE INDEX `drivers_companyId_idx` ON `drivers`(`companyId`);

-- CreateIndex
CREATE UNIQUE INDEX `drivers_companyId_employeeNo_key` ON `drivers`(`companyId`, `employeeNo`);

-- CreateIndex
CREATE INDEX `job_tickets_companyId_issuerKey_ticketNumberNorm_idx` ON `job_tickets`(`companyId`, `issuerKey`, `ticketNumberNorm`);

-- CreateIndex
CREATE UNIQUE INDEX `job_tickets_companyId_stableId_key` ON `job_tickets`(`companyId`, `stableId`);

-- CreateIndex
CREATE INDEX `jobs_companyId_serviceDate_status_idx` ON `jobs`(`companyId`, `serviceDate`, `status`);

-- CreateIndex
CREATE UNIQUE INDEX `jobs_companyId_jobNumber_key` ON `jobs`(`companyId`, `jobNumber`);

-- CreateIndex
CREATE INDEX `maintenance_work_orders_companyId_truckId_enteredAt_idx` ON `maintenance_work_orders`(`companyId`, `truckId`, `enteredAt`);

-- CreateIndex
CREATE UNIQUE INDEX `maintenance_work_orders_companyId_number_key` ON `maintenance_work_orders`(`companyId`, `number`);

-- CreateIndex
CREATE INDEX `trucks_companyId_status_idx` ON `trucks`(`companyId`, `status`);

-- CreateIndex
CREATE UNIQUE INDEX `trucks_companyId_unitNumber_key` ON `trucks`(`companyId`, `unitNumber`);

-- CreateIndex
CREATE UNIQUE INDEX `trucks_companyId_plate_key` ON `trucks`(`companyId`, `plate`);

-- AddForeignKey
ALTER TABLE `company_memberships` ADD CONSTRAINT `company_memberships_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_memberships` ADD CONSTRAINT `company_memberships_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_status_history` ADD CONSTRAINT `company_status_history_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_entitlements` ADD CONSTRAINT `company_entitlements_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_onboarding_progress` ADD CONSTRAINT `company_onboarding_progress_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_settings` ADD CONSTRAINT `company_settings_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `application_status_history` ADD CONSTRAINT `application_status_history_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `company_applications`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `application_review_notes` ADD CONSTRAINT `application_review_notes_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `company_applications`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `job_assignments` ADD CONSTRAINT `job_assignments_jobId_fkey` FOREIGN KEY (`jobId`) REFERENCES `jobs`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

