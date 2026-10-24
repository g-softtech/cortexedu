-- AlterTable
ALTER TABLE "departments" ADD COLUMN "campusId" TEXT;

-- CreateIndex
CREATE INDEX "departments_campusId_idx" ON "departments"("campusId");

-- DropIndex
DROP INDEX IF EXISTS "departments_tenantId_schoolId_name_key";

-- Create partial unique index for School-Wide departments (campusId IS NULL)
CREATE UNIQUE INDEX "departments_schoolwide_name_unique" 
ON "departments"("tenantId", "schoolId", lower("name")) 
WHERE "campusId" IS NULL;

-- Create partial unique index for Campus-Specific departments (campusId IS NOT NULL)
CREATE UNIQUE INDEX "departments_campus_name_unique" 
ON "departments"("tenantId", "schoolId", "campusId", lower("name")) 
WHERE "campusId" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "departments" ADD CONSTRAINT "departments_tenantId_schoolId_campusId_fkey" 
FOREIGN KEY ("tenantId", "schoolId", "campusId") 
REFERENCES "campuses"("tenantId", "schoolId", "id") 
ON DELETE CASCADE ON UPDATE CASCADE;
