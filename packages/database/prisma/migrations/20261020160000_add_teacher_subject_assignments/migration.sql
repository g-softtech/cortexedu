-- CreateEnum
CREATE TYPE "AssignmentRole" AS ENUM ('PRIMARY', 'CO_TEACHER', 'ASSISTANT');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateTable
CREATE TABLE "teacher_subject_assignments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "staffProfileId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "classArmId" TEXT,
    "role" "AssignmentRole" NOT NULL DEFAULT 'PRIMARY',
    "status" "AssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "teacher_subject_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "teacher_subject_assignments_tenantId_schoolId_id_key" ON "teacher_subject_assignments"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE INDEX "teacher_subject_assignments_tenantId_idx" ON "teacher_subject_assignments"("tenantId");

-- CreateIndex
CREATE INDEX "teacher_subject_assignments_schoolId_idx" ON "teacher_subject_assignments"("schoolId");

-- CreateIndex
CREATE INDEX "teacher_subject_assignments_academicYearId_idx" ON "teacher_subject_assignments"("academicYearId");

-- CreateIndex
CREATE INDEX "teacher_subject_assignments_staffProfileId_idx" ON "teacher_subject_assignments"("staffProfileId");

-- CreateIndex
CREATE INDEX "teacher_subject_assignments_subjectId_idx" ON "teacher_subject_assignments"("subjectId");

-- CreateIndex
CREATE INDEX "teacher_subject_assignments_classId_idx" ON "teacher_subject_assignments"("classId");

-- CreateIndex
CREATE INDEX "teacher_subject_assignments_classArmId_idx" ON "teacher_subject_assignments"("classArmId");

-- CreateIndex
CREATE INDEX "teacher_subject_assignments_status_idx" ON "teacher_subject_assignments"("status");

-- CreateIndex
CREATE INDEX "teacher_subject_assignments_tenantId_schoolId_academicYear_idx" ON "teacher_subject_assignments"("tenantId", "schoolId", "academicYearId", "staffProfileId");

-- CreateIndex
CREATE INDEX "teacher_subject_assignments_tenantId_schoolId_academicYear_subject_class_idx" ON "teacher_subject_assignments"("tenantId", "schoolId", "academicYearId", "subjectId", "classId");

-- Four Approved Partial Unique Indexes for Storage Engine Invariant Backstop
-- 1. Active teacher arm assignment uniqueness
CREATE UNIQUE INDEX "idx_active_teacher_arm_assignment" ON "teacher_subject_assignments"("tenantId", "schoolId", "academicYearId", "staffProfileId", "subjectId", "classId", "classArmId") WHERE "status" = 'ACTIVE' AND "classArmId" IS NOT NULL;

-- 2. Active teacher class-wide assignment uniqueness
CREATE UNIQUE INDEX "idx_active_teacher_class_wide_assignment" ON "teacher_subject_assignments"("tenantId", "schoolId", "academicYearId", "staffProfileId", "subjectId", "classId") WHERE "status" = 'ACTIVE' AND "classArmId" IS NULL;

-- 3. Active primary teacher arm uniqueness
CREATE UNIQUE INDEX "idx_active_primary_arm" ON "teacher_subject_assignments"("tenantId", "schoolId", "academicYearId", "subjectId", "classId", "classArmId") WHERE "status" = 'ACTIVE' AND "role" = 'PRIMARY' AND "classArmId" IS NOT NULL;

-- 4. Active primary teacher class-wide uniqueness
CREATE UNIQUE INDEX "idx_active_primary_class_wide" ON "teacher_subject_assignments"("tenantId", "schoolId", "academicYearId", "subjectId", "classId") WHERE "status" = 'ACTIVE' AND "role" = 'PRIMARY' AND "classArmId" IS NULL;

-- AddForeignKey
ALTER TABLE "teacher_subject_assignments" ADD CONSTRAINT "teacher_subject_assignments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teacher_subject_assignments" ADD CONSTRAINT "teacher_subject_assignments_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teacher_subject_assignments" ADD CONSTRAINT "teacher_subject_assignments_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teacher_subject_assignments" ADD CONSTRAINT "teacher_subject_assignments_tenantId_schoolId_staffProfileId_fkey" FOREIGN KEY ("tenantId", "schoolId", "staffProfileId") REFERENCES "staff_profiles"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teacher_subject_assignments" ADD CONSTRAINT "teacher_subject_assignments_tenantId_schoolId_subjectId_fkey" FOREIGN KEY ("tenantId", "schoolId", "subjectId") REFERENCES "subjects"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teacher_subject_assignments" ADD CONSTRAINT "teacher_subject_assignments_tenantId_schoolId_classId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId") REFERENCES "classes"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "teacher_subject_assignments" ADD CONSTRAINT "teacher_subject_assignments_tenantId_schoolId_classArmId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classArmId") REFERENCES "class_arms"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
