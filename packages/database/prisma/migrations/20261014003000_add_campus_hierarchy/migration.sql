-- DropForeignKey
ALTER TABLE "user_school_access" DROP CONSTRAINT "user_school_access_schoolId_fkey";

-- DropIndex
DROP INDEX "user_school_access_userId_schoolId_key";

-- AlterTable
ALTER TABLE "user_school_access" ADD COLUMN "campusId" TEXT;

-- CreateTable
CREATE TABLE "campuses" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "status" "SchoolStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campuses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "campuses_tenantId_idx" ON "campuses"("tenantId");

-- CreateIndex
CREATE INDEX "campuses_schoolId_idx" ON "campuses"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "campuses_tenantId_schoolId_id_key" ON "campuses"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "campuses_schoolId_code_key" ON "campuses"("schoolId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "schools_tenantId_id_key" ON "schools"("tenantId", "id");

-- CreateIndex
CREATE INDEX "user_school_access_campusId_idx" ON "user_school_access"("campusId");

-- AddForeignKey
ALTER TABLE "campuses" ADD CONSTRAINT "campuses_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campuses" ADD CONSTRAINT "campuses_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_school_access" ADD CONSTRAINT "user_school_access_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_school_access" ADD CONSTRAINT "user_school_access_tenantId_schoolId_campusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "campusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Partial unique index: At most one school-wide access record per (userId, schoolId) where campusId IS NULL
CREATE UNIQUE INDEX "user_school_access_school_wide_idx" ON "user_school_access"("userId", "schoolId") WHERE "campusId" IS NULL;

-- Partial unique index: At most one campus-specific access record per (userId, schoolId, campusId) where campusId IS NOT NULL
CREATE UNIQUE INDEX "user_school_access_campus_specific_idx" ON "user_school_access"("userId", "schoolId", "campusId") WHERE "campusId" IS NOT NULL;
