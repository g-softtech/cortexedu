-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED', 'UNMARKED');

-- CreateEnum
CREATE TYPE "AttendanceRegisterStatus" AS ENUM ('DRAFT', 'FINALIZED', 'REOPENED');

-- CreateEnum
CREATE TYPE "AttendanceAuditAction" AS ENUM ('REGISTER_CREATED', 'RECORD_MARKED', 'RECORD_UPDATED', 'REGISTER_FINALIZED', 'REGISTER_REOPENED');

-- CreateEnum
CREATE TYPE "AttendanceExcusedPolicy" AS ENUM ('EXCLUDE_FROM_DENOMINATOR', 'COUNT_AS_PRESENT', 'COUNT_AS_ABSENT');

-- AlterTable
ALTER TABLE "schools_branding" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "student_report_card_comments" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- CreateTable
CREATE TABLE "att_school_policies" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "excusedPolicy" "AttendanceExcusedPolicy" NOT NULL DEFAULT 'EXCLUDE_FROM_DENOMINATOR',
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "att_school_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "att_registers" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "campusId" TEXT,
    "academicYearId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "classArmId" TEXT,
    "date" DATE NOT NULL,
    "status" "AttendanceRegisterStatus" NOT NULL DEFAULT 'DRAFT',
    "isFinalized" BOOLEAN NOT NULL DEFAULT false,
    "finalizedAt" TIMESTAMP(3),
    "finalizedByUserId" TEXT,
    "reopenedAt" TIMESTAMP(3),
    "reopenedByUserId" TEXT,
    "reopenReason" TEXT,
    "createdByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "att_registers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "att_records" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "registerId" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "AttendanceStatus" NOT NULL DEFAULT 'UNMARKED',
    "excuseReason" TEXT,
    "excuseVerifiedByUserId" TEXT,
    "markedByUserId" TEXT,
    "markedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "att_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "att_audit_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "registerId" TEXT NOT NULL,
    "targetRecordId" TEXT,
    "actorUserId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "action" "AttendanceAuditAction" NOT NULL,
    "previousStatus" "AttendanceRegisterStatus",
    "newStatus" "AttendanceRegisterStatus",
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "att_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "att_school_policies_tenantId_idx" ON "att_school_policies"("tenantId");

-- CreateIndex
CREATE INDEX "att_school_policies_schoolId_idx" ON "att_school_policies"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "att_school_policies_tenantId_schoolId_key" ON "att_school_policies"("tenantId", "schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "att_school_policies_tenantId_schoolId_id_key" ON "att_school_policies"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE INDEX "att_registers_tenantId_idx" ON "att_registers"("tenantId");

-- CreateIndex
CREATE INDEX "att_registers_schoolId_idx" ON "att_registers"("schoolId");

-- CreateIndex
CREATE INDEX "att_registers_campusId_idx" ON "att_registers"("campusId");

-- CreateIndex
CREATE INDEX "att_registers_academicYearId_idx" ON "att_registers"("academicYearId");

-- CreateIndex
CREATE INDEX "att_registers_termId_idx" ON "att_registers"("termId");

-- CreateIndex
CREATE INDEX "att_registers_classId_idx" ON "att_registers"("classId");

-- CreateIndex
CREATE INDEX "att_registers_classArmId_idx" ON "att_registers"("classArmId");

-- CreateIndex
CREATE INDEX "att_registers_date_idx" ON "att_registers"("date");

-- CreateIndex
CREATE INDEX "att_registers_status_idx" ON "att_registers"("status");

-- CreateIndex
CREATE INDEX "att_registers_tenantId_schoolId_academicYearId_termId_class_idx" ON "att_registers"("tenantId", "schoolId", "academicYearId", "termId", "classId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "att_registers_tenantId_schoolId_id_key" ON "att_registers"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE INDEX "att_records_tenantId_idx" ON "att_records"("tenantId");

-- CreateIndex
CREATE INDEX "att_records_schoolId_idx" ON "att_records"("schoolId");

-- CreateIndex
CREATE INDEX "att_records_registerId_idx" ON "att_records"("registerId");

-- CreateIndex
CREATE INDEX "att_records_enrollmentId_idx" ON "att_records"("enrollmentId");

-- CreateIndex
CREATE INDEX "att_records_studentId_idx" ON "att_records"("studentId");

-- CreateIndex
CREATE INDEX "att_records_status_idx" ON "att_records"("status");

-- CreateIndex
CREATE INDEX "att_records_tenantId_schoolId_status_idx" ON "att_records"("tenantId", "schoolId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "att_records_tenantId_schoolId_id_key" ON "att_records"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "att_records_registerId_enrollmentId_key" ON "att_records"("registerId", "enrollmentId");

-- CreateIndex
CREATE UNIQUE INDEX "att_records_registerId_studentId_key" ON "att_records"("registerId", "studentId");

-- CreateIndex
CREATE INDEX "att_audit_logs_tenantId_idx" ON "att_audit_logs"("tenantId");

-- CreateIndex
CREATE INDEX "att_audit_logs_schoolId_idx" ON "att_audit_logs"("schoolId");

-- CreateIndex
CREATE INDEX "att_audit_logs_registerId_idx" ON "att_audit_logs"("registerId");

-- CreateIndex
CREATE INDEX "att_audit_logs_action_idx" ON "att_audit_logs"("action");

-- CreateIndex
CREATE INDEX "att_audit_logs_actorUserId_idx" ON "att_audit_logs"("actorUserId");

-- CreateIndex
CREATE INDEX "att_audit_logs_createdAt_idx" ON "att_audit_logs"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "att_audit_logs_tenantId_schoolId_id_key" ON "att_audit_logs"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "academic_terms_tenantId_schoolId_id_key" ON "academic_terms"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "academic_terms_tenantId_schoolId_academicYearId_id_key" ON "academic_terms"("tenantId", "schoolId", "academicYearId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "student_enrollments_tenantId_schoolId_studentId_id_key" ON "student_enrollments"("tenantId", "schoolId", "studentId", "id");

-- AddForeignKey
ALTER TABLE "att_school_policies" ADD CONSTRAINT "att_school_policies_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_school_policies" ADD CONSTRAINT "att_school_policies_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_registers" ADD CONSTRAINT "att_registers_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_registers" ADD CONSTRAINT "att_registers_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_registers" ADD CONSTRAINT "att_registers_tenantId_schoolId_campusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "campusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_registers" ADD CONSTRAINT "att_registers_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_registers" ADD CONSTRAINT "att_registers_tenantId_schoolId_academicYearId_termId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId", "termId") REFERENCES "academic_terms"("tenantId", "schoolId", "academicYearId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_registers" ADD CONSTRAINT "att_registers_tenantId_schoolId_classId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId") REFERENCES "classes"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_registers" ADD CONSTRAINT "att_registers_tenantId_schoolId_classId_classArmId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId", "classArmId") REFERENCES "class_arms"("tenantId", "schoolId", "classId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_records" ADD CONSTRAINT "att_records_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_records" ADD CONSTRAINT "att_records_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_records" ADD CONSTRAINT "att_records_tenantId_schoolId_registerId_fkey" FOREIGN KEY ("tenantId", "schoolId", "registerId") REFERENCES "att_registers"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_records" ADD CONSTRAINT "att_records_tenantId_schoolId_studentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_records" ADD CONSTRAINT "att_records_tenantId_schoolId_studentId_enrollmentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "studentId", "enrollmentId") REFERENCES "student_enrollments"("tenantId", "schoolId", "studentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_audit_logs" ADD CONSTRAINT "att_audit_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_audit_logs" ADD CONSTRAINT "att_audit_logs_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_audit_logs" ADD CONSTRAINT "att_audit_logs_tenantId_schoolId_registerId_fkey" FOREIGN KEY ("tenantId", "schoolId", "registerId") REFERENCES "att_registers"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- =========================================================================
-- STAGE 1 MANDATORY INTEGRITY EXTENSIONS (Partial Indexes, Checks & Triggers)
-- =========================================================================

-- 1. Partial unique index for class-wide registers (where classArmId is NULL)
CREATE UNIQUE INDEX "att_registers_unique_class_wide"
ON "att_registers" ("tenantId", "schoolId", "classId", "date")
WHERE "classArmId" IS NULL;

-- 2. Partial unique index for arm-level registers (where classArmId is NOT NULL)
CREATE UNIQUE INDEX "att_registers_unique_arm"
ON "att_registers" ("tenantId", "schoolId", "classId", "classArmId", "date")
WHERE "classArmId" IS NOT NULL;

-- 3. Trigger function to enforce:
--    a) Class-wide registers cannot be created if active arms exist for the class
--    b) Class-wide and arm-level registers cannot overlap for the same class and date
CREATE OR REPLACE FUNCTION check_attendance_register_overlap()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW."classArmId" IS NULL THEN
    -- A class-wide register is being inserted/updated
    -- Check if active class arms exist for this class
    IF EXISTS (
      SELECT 1 FROM "class_arms"
      WHERE "tenantId" = NEW."tenantId"
        AND "schoolId" = NEW."schoolId"
        AND "classId" = NEW."classId"
        AND "status" = 'ACTIVE'
    ) THEN
      RAISE EXCEPTION 'Class-wide registers are not permitted for classes with active arms. Create arm-level registers instead.';
    END IF;

    -- Check if any arm-level register already exists for this class and date
    IF EXISTS (
      SELECT 1 FROM "att_registers"
      WHERE "tenantId" = NEW."tenantId"
        AND "schoolId" = NEW."schoolId"
        AND "classId" = NEW."classId"
        AND "date" = NEW."date"
        AND "id" != NEW."id"
        AND "classArmId" IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Cannot create class-wide register: arm-level registers already exist for this class and date';
    END IF;
  ELSE
    -- An arm-level register is being inserted/updated
    -- Check if a class-wide register already exists for this class and date
    IF EXISTS (
      SELECT 1 FROM "att_registers"
      WHERE "tenantId" = NEW."tenantId"
        AND "schoolId" = NEW."schoolId"
        AND "classId" = NEW."classId"
        AND "date" = NEW."date"
        AND "id" != NEW."id"
        AND "classArmId" IS NULL
    ) THEN
      RAISE EXCEPTION 'Cannot create arm-level register: a class-wide register already exists for this class and date';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_check_attendance_register_overlap
BEFORE INSERT OR UPDATE ON "att_registers"
FOR EACH ROW EXECUTE FUNCTION check_attendance_register_overlap();

-- 4. Finalization state consistency check constraint
ALTER TABLE "att_registers" ADD CONSTRAINT "att_registers_finalization_check"
CHECK (
  ("isFinalized" = false AND "finalizedAt" IS NULL AND "finalizedByUserId" IS NULL) OR
  ("isFinalized" = true AND "status" = 'FINALIZED' AND "finalizedAt" IS NOT NULL AND "finalizedByUserId" IS NOT NULL)
);

-- 5. Reopen state consistency check constraint (requires authorization, timestamp, and >= 5 char justification)
ALTER TABLE "att_registers" ADD CONSTRAINT "att_registers_reopen_check"
CHECK (
  ("status" != 'REOPENED') OR
  ("status" = 'REOPENED' AND "reopenedAt" IS NOT NULL AND "reopenedByUserId" IS NOT NULL AND "reopenReason" IS NOT NULL AND length(trim("reopenReason")) >= 5)
);

-- 6. Excuse reason consistency check constraint:
--    EXCUSED status requires excuseReason >= 3 chars; non-EXCUSED requires excuseReason IS NULL
ALTER TABLE "att_records" ADD CONSTRAINT "att_records_excuse_reason_check"
CHECK (
  ("status" = 'EXCUSED' AND "excuseReason" IS NOT NULL AND length(trim("excuseReason")) >= 3) OR
  ("status" != 'EXCUSED' AND "excuseReason" IS NULL)
);
