-- CreateEnum
CREATE TYPE "CBTPublishingPolicy" AS ENUM ('DIRECT_PUBLISH', 'REQUIRE_APPROVAL');

-- CreateEnum
CREATE TYPE "CBTAuditAction" AS ENUM ('POLICY_UPDATED', 'EXAM_SUBMITTED_FOR_APPROVAL', 'EXAM_APPROVED', 'EXAM_RETURNED_FOR_CORRECTION', 'EXAM_RESUBMITTED', 'EXAM_PUBLISHED', 'EXAM_CLOSED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CBTExamStatus" ADD VALUE 'PENDING_APPROVAL';
ALTER TYPE "CBTExamStatus" ADD VALUE 'RETURNED_FOR_CORRECTION';
ALTER TYPE "CBTExamStatus" ADD VALUE 'APPROVED';

-- AlterTable
ALTER TABLE "acd_cbt_exams" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedBy" TEXT,
ADD COLUMN     "returnReason" TEXT,
ADD COLUMN     "returnedAt" TIMESTAMP(3),
ADD COLUMN     "returnedBy" TEXT,
ADD COLUMN     "submittedAt" TIMESTAMP(3),
ADD COLUMN     "submittedBy" TEXT,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "acd_cbt_school_configs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "publishingPolicy" "CBTPublishingPolicy" NOT NULL DEFAULT 'DIRECT_PUBLISH',
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_cbt_school_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_cbt_audit_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "examId" TEXT,
    "actorUserId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "action" "CBTAuditAction" NOT NULL,
    "fromStatus" "CBTExamStatus",
    "toStatus" "CBTExamStatus",
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "acd_cbt_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "acd_cbt_school_configs_tenantId_idx" ON "acd_cbt_school_configs"("tenantId");

-- CreateIndex
CREATE INDEX "acd_cbt_school_configs_schoolId_idx" ON "acd_cbt_school_configs"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "acd_cbt_school_configs_tenantId_schoolId_id_key" ON "acd_cbt_school_configs"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "acd_cbt_school_configs_tenantId_schoolId_key" ON "acd_cbt_school_configs"("tenantId", "schoolId");

-- CreateIndex
CREATE INDEX "acd_cbt_audit_logs_tenantId_idx" ON "acd_cbt_audit_logs"("tenantId");

-- CreateIndex
CREATE INDEX "acd_cbt_audit_logs_schoolId_idx" ON "acd_cbt_audit_logs"("schoolId");

-- CreateIndex
CREATE INDEX "acd_cbt_audit_logs_examId_idx" ON "acd_cbt_audit_logs"("examId");

-- CreateIndex
CREATE INDEX "acd_cbt_audit_logs_actorUserId_idx" ON "acd_cbt_audit_logs"("actorUserId");

-- CreateIndex
CREATE INDEX "acd_cbt_audit_logs_action_idx" ON "acd_cbt_audit_logs"("action");

-- CreateIndex
CREATE INDEX "acd_cbt_audit_logs_createdAt_idx" ON "acd_cbt_audit_logs"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "acd_cbt_audit_logs_tenantId_schoolId_id_key" ON "acd_cbt_audit_logs"("tenantId", "schoolId", "id");

-- AddForeignKey
ALTER TABLE "acd_cbt_school_configs" ADD CONSTRAINT "acd_cbt_school_configs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_school_configs" ADD CONSTRAINT "acd_cbt_school_configs_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_audit_logs" ADD CONSTRAINT "acd_cbt_audit_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_audit_logs" ADD CONSTRAINT "acd_cbt_audit_logs_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_audit_logs" ADD CONSTRAINT "acd_cbt_audit_logs_tenantId_schoolId_examId_fkey" FOREIGN KEY ("tenantId", "schoolId", "examId") REFERENCES "acd_cbt_exams"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CheckConstraint
ALTER TABLE "acd_cbt_exams" ADD CONSTRAINT "chk_cbt_exam_version" CHECK ("version" > 0);


