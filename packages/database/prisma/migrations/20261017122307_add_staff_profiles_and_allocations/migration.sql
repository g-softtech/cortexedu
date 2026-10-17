-- CreateEnum
CREATE TYPE "StaffStatus" AS ENUM ('ACTIVE', 'ON_LEAVE', 'SUSPENDED', 'RESIGNED', 'TERMINATED');

-- CreateEnum
CREATE TYPE "StaffType" AS ENUM ('TEACHING', 'NON_TEACHING', 'ADMINISTRATIVE', 'SUPPORT');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'STAFF_PROFILE_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'STAFF_STATUS_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'STAFF_CAMPUS_ALLOCATED';
ALTER TYPE "AuditAction" ADD VALUE 'STAFF_CAMPUS_REMOVED';
ALTER TYPE "AuditAction" ADD VALUE 'STAFF_USER_LINKED';
ALTER TYPE "AuditAction" ADD VALUE 'STAFF_USER_UNLINKED';

-- CreateTable
CREATE TABLE "staff_profiles" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "primaryCampusId" TEXT NOT NULL,
    "userId" TEXT,
    "staffNumber" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "middleName" TEXT,
    "gender" "Gender" NOT NULL,
    "dateOfBirth" TIMESTAMP(3) NOT NULL,
    "joiningDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "phone" TEXT,
    "email" TEXT,
    "staffType" "StaffType" NOT NULL DEFAULT 'TEACHING',
    "status" "StaffStatus" NOT NULL DEFAULT 'ACTIVE',
    "currentCycle" INTEGER NOT NULL DEFAULT 1,
    "exitDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_campus_allocations" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "staffProfileId" TEXT NOT NULL,
    "campusId" TEXT NOT NULL,
    "roleTitle" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "allocatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_campus_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_status_histories" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "staffProfileId" TEXT NOT NULL,
    "previousStatus" "StaffStatus",
    "newStatus" "StaffStatus" NOT NULL,
    "cycle" INTEGER NOT NULL DEFAULT 1,
    "exitDate" TIMESTAMP(3),
    "reason" TEXT,
    "metadata" JSONB,
    "changedByUserId" TEXT,
    "effectiveDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "staff_status_histories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "staff_profiles_tenantId_idx" ON "staff_profiles"("tenantId");

-- CreateIndex
CREATE INDEX "staff_profiles_schoolId_idx" ON "staff_profiles"("schoolId");

-- CreateIndex
CREATE INDEX "staff_profiles_primaryCampusId_idx" ON "staff_profiles"("primaryCampusId");

-- CreateIndex
CREATE INDEX "staff_profiles_userId_idx" ON "staff_profiles"("userId");

-- CreateIndex
CREATE INDEX "staff_profiles_status_idx" ON "staff_profiles"("status");

-- CreateIndex
CREATE UNIQUE INDEX "staff_profiles_tenantId_schoolId_id_key" ON "staff_profiles"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "staff_profiles_schoolId_staffNumber_key" ON "staff_profiles"("schoolId", "staffNumber");

-- CreateIndex
CREATE UNIQUE INDEX "staff_profiles_tenantId_email_key" ON "staff_profiles"("tenantId", "email");

-- CreateIndex
CREATE INDEX "staff_campus_allocations_tenantId_idx" ON "staff_campus_allocations"("tenantId");

-- CreateIndex
CREATE INDEX "staff_campus_allocations_schoolId_idx" ON "staff_campus_allocations"("schoolId");

-- CreateIndex
CREATE INDEX "staff_campus_allocations_campusId_idx" ON "staff_campus_allocations"("campusId");

-- CreateIndex
CREATE INDEX "staff_campus_allocations_staffProfileId_idx" ON "staff_campus_allocations"("staffProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "staff_campus_allocations_staffProfileId_campusId_key" ON "staff_campus_allocations"("staffProfileId", "campusId");

-- CreateIndex
CREATE INDEX "staff_status_histories_tenantId_idx" ON "staff_status_histories"("tenantId");

-- CreateIndex
CREATE INDEX "staff_status_histories_schoolId_idx" ON "staff_status_histories"("schoolId");

-- CreateIndex
CREATE INDEX "staff_status_histories_staffProfileId_idx" ON "staff_status_histories"("staffProfileId");

-- CreateIndex
CREATE INDEX "staff_status_histories_newStatus_idx" ON "staff_status_histories"("newStatus");

-- CreateIndex
CREATE INDEX "staff_status_histories_cycle_idx" ON "staff_status_histories"("cycle");

-- AddForeignKey
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_tenantId_schoolId_primaryCampusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "primaryCampusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_campus_allocations" ADD CONSTRAINT "staff_campus_allocations_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_campus_allocations" ADD CONSTRAINT "staff_campus_allocations_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_campus_allocations" ADD CONSTRAINT "staff_campus_allocations_tenantId_schoolId_staffProfileId_fkey" FOREIGN KEY ("tenantId", "schoolId", "staffProfileId") REFERENCES "staff_profiles"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_campus_allocations" ADD CONSTRAINT "staff_campus_allocations_tenantId_schoolId_campusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "campusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_status_histories" ADD CONSTRAINT "staff_status_histories_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_status_histories" ADD CONSTRAINT "staff_status_histories_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_status_histories" ADD CONSTRAINT "staff_status_histories_tenantId_schoolId_staffProfileId_fkey" FOREIGN KEY ("tenantId", "schoolId", "staffProfileId") REFERENCES "staff_profiles"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_status_histories" ADD CONSTRAINT "staff_status_histories_changedByUserId_fkey" FOREIGN KEY ("changedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Partial Unique Index: At most ONE exit event ('TERMINATED' or 'RESIGNED') per staff profile per employment cycle
CREATE UNIQUE INDEX "staff_status_histories_exit_cycle_idx" ON "staff_status_histories"("staffProfileId", "cycle") WHERE ("newStatus" IN ('TERMINATED', 'RESIGNED'));

