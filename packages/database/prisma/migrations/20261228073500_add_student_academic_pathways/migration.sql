-- 1. Enum
DO $$ BEGIN
  CREATE TYPE "public"."StudentSubjectSelectionStatus" AS ENUM ('ACTIVE', 'DROPPED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Nullable columns on existing tables
ALTER TABLE "public"."student_enrollments" ADD COLUMN IF NOT EXISTS "subjectGroupId" TEXT;
ALTER TABLE "public"."timetable_entries" ADD COLUMN IF NOT EXISTS "classSubjectOfferingId" TEXT;
ALTER TABLE "public"."acd_subject_results" ADD COLUMN IF NOT EXISTS "subjectGroupId" TEXT;

-- 3. class_pathway_configs
CREATE TABLE IF NOT EXISTS "public"."class_pathway_configs" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "academicYearId" TEXT NOT NULL,
  "classId" TEXT NOT NULL,
  "requiresPathway" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "class_pathway_configs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "class_pathway_configs_tenantId_schoolId_academicYearId_classId_key"
  ON "public"."class_pathway_configs"("tenantId", "schoolId", "academicYearId", "classId");
CREATE INDEX IF NOT EXISTS "class_pathway_configs_tenantId_schoolId_idx"
  ON "public"."class_pathway_configs"("tenantId", "schoolId");

ALTER TABLE "public"."class_pathway_configs"
  ADD CONSTRAINT "class_pathway_configs_tenantId_schoolId_fkey"
  FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."class_pathway_configs"
  ADD CONSTRAINT "class_pathway_configs_tenantId_schoolId_academicYearId_fkey"
  FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "public"."academic_years"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."class_pathway_configs"
  ADD CONSTRAINT "class_pathway_configs_tenantId_schoolId_classId_fkey"
  FOREIGN KEY ("tenantId", "schoolId", "classId") REFERENCES "public"."classes"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 4. student_pathway_histories
CREATE TABLE IF NOT EXISTS "public"."student_pathway_histories" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "enrollmentId" TEXT NOT NULL,
  "subjectGroupId" TEXT,
  "previousSubjectGroupId" TEXT,
  "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "effectiveTo" TIMESTAMP(3),
  "reason" TEXT,
  "assignedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "student_pathway_histories_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "student_pathway_histories_enrollmentId_effectiveFrom_idx"
  ON "public"."student_pathway_histories"("enrollmentId", "effectiveFrom");
CREATE INDEX IF NOT EXISTS "student_pathway_histories_tenantId_schoolId_studentId_idx"
  ON "public"."student_pathway_histories"("tenantId", "schoolId", "studentId");

ALTER TABLE "public"."student_pathway_histories"
  ADD CONSTRAINT "student_pathway_histories_tenantId_schoolId_fkey"
  FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."student_pathway_histories"
  ADD CONSTRAINT "student_pathway_histories_tenantId_schoolId_studentId_fkey"
  FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "public"."students"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."student_pathway_histories"
  ADD CONSTRAINT "student_pathway_histories_tenantId_schoolId_enrollmentId_fkey"
  FOREIGN KEY ("tenantId", "schoolId", "enrollmentId") REFERENCES "public"."student_enrollments"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."student_pathway_histories"
  ADD CONSTRAINT "student_pathway_histories_tenantId_schoolId_subjectGroupId_fkey"
  FOREIGN KEY ("tenantId", "schoolId", "subjectGroupId") REFERENCES "public"."subject_groups"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "public"."student_pathway_histories"
  ADD CONSTRAINT "student_pathway_histories_tenantId_schoolId_previousSubjectGroupId_fkey"
  FOREIGN KEY ("tenantId", "schoolId", "previousSubjectGroupId") REFERENCES "public"."subject_groups"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 5. student_subject_selections
CREATE TABLE IF NOT EXISTS "public"."student_subject_selections" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "enrollmentId" TEXT NOT NULL,
  "classSubjectOfferingId" TEXT NOT NULL,
  "status" "public"."StudentSubjectSelectionStatus" NOT NULL DEFAULT 'ACTIVE',
  "selectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "droppedAt" TIMESTAMP(3),
  "selectedByUserId" TEXT NOT NULL,
  CONSTRAINT "student_subject_selections_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "student_subject_selections_enrollmentId_classSubjectOfferingId_status_idx"
  ON "public"."student_subject_selections"("enrollmentId", "classSubjectOfferingId", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "student_subject_selections_active_uq"
  ON "public"."student_subject_selections"("enrollmentId", "classSubjectOfferingId")
  WHERE "status" = 'ACTIVE';

ALTER TABLE "public"."student_subject_selections"
  ADD CONSTRAINT "student_subject_selections_tenantId_schoolId_fkey"
  FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."student_subject_selections"
  ADD CONSTRAINT "student_subject_selections_tenantId_schoolId_enrollmentId_fkey"
  FOREIGN KEY ("tenantId", "schoolId", "enrollmentId") REFERENCES "public"."student_enrollments"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."student_subject_selections"
  ADD CONSTRAINT "student_subject_selections_tenantId_schoolId_classSubjectOfferingId_fkey"
  FOREIGN KEY ("tenantId", "schoolId", "classSubjectOfferingId") REFERENCES "public"."class_subject_offerings"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 6. Composite FKs & indexes on existing tables
CREATE INDEX IF NOT EXISTS "student_enrollments_tenantId_schoolId_academicYearId_subjectGroupId_idx"
  ON "public"."student_enrollments"("tenantId", "schoolId", "academicYearId", "subjectGroupId");
ALTER TABLE "public"."student_enrollments"
  ADD CONSTRAINT "student_enrollments_tenantId_schoolId_subjectGroupId_fkey"
  FOREIGN KEY ("tenantId", "schoolId", "subjectGroupId") REFERENCES "public"."subject_groups"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "timetable_entries_classSubjectOfferingId_idx"
  ON "public"."timetable_entries"("classSubjectOfferingId");
ALTER TABLE "public"."timetable_entries"
  ADD CONSTRAINT "timetable_entries_tenantId_schoolId_classSubjectOfferingId_fkey"
  FOREIGN KEY ("tenantId", "schoolId", "classSubjectOfferingId") REFERENCES "public"."class_subject_offerings"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "acd_subject_results_tenantId_schoolId_subjectGroupId_idx"
  ON "public"."acd_subject_results"("tenantId", "schoolId", "subjectGroupId");
ALTER TABLE "public"."acd_subject_results"
  ADD CONSTRAINT "acd_subject_results_tenantId_schoolId_subjectGroupId_fkey"
  FOREIGN KEY ("tenantId", "schoolId", "subjectGroupId") REFERENCES "public"."subject_groups"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
