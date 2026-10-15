-- Step 5B: Student Academic Enrollments, Class Placements & Rosters Migration

-- CreateEnum
CREATE TYPE "EnrollmentStatus" AS ENUM ('ACTIVE', 'TRANSFERRED', 'WITHDRAWN', 'COMPLETED', 'PROMOTED', 'REPEATING');

-- CreateIndex on class_arms for composite foreign key targeting
CREATE UNIQUE INDEX "class_arms_tenantId_schoolId_id_key" ON "class_arms"("tenantId", "schoolId", "id");

-- CreateTable student_enrollments
CREATE TABLE "student_enrollments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "classArmId" TEXT,
    "campusId" TEXT NOT NULL,
    "enrollmentDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "EnrollmentStatus" NOT NULL DEFAULT 'ACTIVE',
    "exitDate" TIMESTAMP(3),
    "exitReason" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_enrollments_pkey" PRIMARY KEY ("id")
);

-- Indexes for student_enrollments
CREATE INDEX "student_enrollments_tenantId_idx" ON "student_enrollments"("tenantId");
CREATE INDEX "student_enrollments_schoolId_idx" ON "student_enrollments"("schoolId");
CREATE INDEX "student_enrollments_studentId_idx" ON "student_enrollments"("studentId");
CREATE INDEX "student_enrollments_academicYearId_idx" ON "student_enrollments"("academicYearId");
CREATE INDEX "student_enrollments_classId_idx" ON "student_enrollments"("classId");
CREATE INDEX "student_enrollments_classArmId_idx" ON "student_enrollments"("classArmId");
CREATE INDEX "student_enrollments_campusId_idx" ON "student_enrollments"("campusId");
CREATE INDEX "student_enrollments_status_idx" ON "student_enrollments"("status");

-- Unique constraint for composite containment
CREATE UNIQUE INDEX "student_enrollments_tenantId_schoolId_id_key" ON "student_enrollments"("tenantId", "schoolId", "id");

-- Partial Unique Index: At most ONE ACTIVE enrollment per student per academic session
CREATE UNIQUE INDEX "student_enrollments_single_active_idx" ON "student_enrollments"("studentId", "academicYearId") WHERE ("status" = 'ACTIVE');

-- Composite Foreign Key Constraints
ALTER TABLE "student_enrollments" ADD CONSTRAINT "student_enrollments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "student_enrollments" ADD CONSTRAINT "student_enrollments_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "student_enrollments" ADD CONSTRAINT "student_enrollments_tenantId_schoolId_studentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "student_enrollments" ADD CONSTRAINT "student_enrollments_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "student_enrollments" ADD CONSTRAINT "student_enrollments_tenantId_schoolId_classId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId") REFERENCES "classes"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "student_enrollments" ADD CONSTRAINT "student_enrollments_tenantId_schoolId_classArmId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classArmId") REFERENCES "class_arms"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "student_enrollments" ADD CONSTRAINT "student_enrollments_tenantId_schoolId_campusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "campusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
