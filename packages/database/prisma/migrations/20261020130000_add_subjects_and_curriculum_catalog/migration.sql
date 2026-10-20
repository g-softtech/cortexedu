-- CreateEnum
CREATE TYPE "SubjectStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateTable
CREATE TABLE "subjects" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "normalizedCode" TEXT NOT NULL,
    "description" TEXT,
    "departmentId" TEXT,
    "status" "SubjectStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subjects_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "subjects_tenantId_schoolId_id_key" ON "subjects"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "subjects_tenantId_schoolId_normalizedName_key" ON "subjects"("tenantId", "schoolId", "normalizedName");

-- CreateIndex
CREATE UNIQUE INDEX "subjects_tenantId_schoolId_normalizedCode_key" ON "subjects"("tenantId", "schoolId", "normalizedCode");

-- CreateIndex
CREATE INDEX "subjects_tenantId_idx" ON "subjects"("tenantId");

-- CreateIndex
CREATE INDEX "subjects_schoolId_idx" ON "subjects"("schoolId");

-- CreateIndex
CREATE INDEX "subjects_departmentId_idx" ON "subjects"("departmentId");

-- CreateIndex
CREATE INDEX "subjects_tenantId_schoolId_departmentId_idx" ON "subjects"("tenantId", "schoolId", "departmentId");

-- CreateIndex
CREATE INDEX "subjects_status_idx" ON "subjects"("status");

-- AddForeignKey
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_tenantId_schoolId_departmentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "departmentId") REFERENCES "departments"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
