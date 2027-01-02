-- CreateEnum
CREATE TYPE "AdmNotificationEventType" AS ENUM ('APPLICATION_SUBMITTED', 'APPLICATION_ACKNOWLEDGED', 'STAGE_ADVANCED', 'APPLICATION_WAITLISTED', 'APPLICATION_REJECTED', 'TRACKING_TOKEN_REISSUED');

-- CreateEnum
CREATE TYPE "AdmNotificationStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "adm_notification_outbox" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "recipientEmail" TEXT NOT NULL,
    "eventType" "AdmNotificationEventType" NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "encryptedTrackingToken" TEXT,
    "status" "AdmNotificationStatus" NOT NULL DEFAULT 'PENDING',
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 3,
    "nextRetryAt" TIMESTAMP(3),
    "claimedAt" TIMESTAMP(3),
    "claimedBy" TEXT,
    "provider" TEXT,
    "providerMessageId" TEXT,
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "adm_notification_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "adm_notification_outbox_idempotencyKey_key" ON "adm_notification_outbox"("idempotencyKey");

-- CreateIndex
CREATE INDEX "adm_notification_outbox_status_nextRetryAt_idx" ON "adm_notification_outbox"("status", "nextRetryAt");

-- CreateIndex
CREATE INDEX "adm_notification_outbox_applicationId_idx" ON "adm_notification_outbox"("applicationId");

-- AddForeignKey
ALTER TABLE "adm_notification_outbox" ADD CONSTRAINT "adm_notification_outbox_tenantId_schoolId_applicationId_fkey" FOREIGN KEY ("tenantId", "schoolId", "applicationId") REFERENCES "adm_applications"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
