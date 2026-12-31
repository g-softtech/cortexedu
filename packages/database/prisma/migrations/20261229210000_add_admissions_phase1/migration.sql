-- Admissions Phase 1: Additive schema only
DO $$ BEGIN
  CREATE TYPE "public"."AdmissionCycleStatus" AS ENUM ('DRAFT', 'OPEN', 'CLOSED', 'ARCHIVED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."AdmissionApplicationStatus" AS ENUM ('SUBMITTED', 'ACKNOWLEDGED', 'UNDER_REVIEW', 'WAITLISTED', 'REJECTED', 'WITHDRAWN');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "public"."AdmissionReviewDecision" AS ENUM ('STAGE_PASS', 'STAGE_FAIL', 'WAITLIST');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "public"."adm_cycles" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "academicYearId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "status" "public"."AdmissionCycleStatus" NOT NULL DEFAULT 'DRAFT',
  "opensAt" TIMESTAMP(3),
  "closesAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "adm_cycles_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "adm_cycles_tenantId_schoolId_id_key" ON "public"."adm_cycles"("tenantId", "schoolId", "id");
CREATE INDEX IF NOT EXISTS "adm_cycles_tenantId_schoolId_status_idx" ON "public"."adm_cycles"("tenantId", "schoolId", "status");
ALTER TABLE "public"."adm_cycles" ADD CONSTRAINT "adm_cycles_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."adm_cycles" ADD CONSTRAINT "adm_cycles_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "public"."academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "public"."adm_published_forms" (
  "id" TEXT NOT NULL,
  "publicToken" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "cycleId" TEXT NOT NULL,
  "academicYearId" TEXT NOT NULL,
  "targetClassId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "fieldsSchema" JSONB NOT NULL,
  "workflowStages" JSONB NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "adm_published_forms_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "adm_published_forms_publicToken_key" ON "public"."adm_published_forms"("publicToken");
CREATE UNIQUE INDEX IF NOT EXISTS "adm_published_forms_tenantId_schoolId_id_key" ON "public"."adm_published_forms"("tenantId", "schoolId", "id");
CREATE INDEX IF NOT EXISTS "adm_published_forms_tenantId_schoolId_cycleId_idx" ON "public"."adm_published_forms"("tenantId", "schoolId", "cycleId");
ALTER TABLE "public"."adm_published_forms" ADD CONSTRAINT "adm_published_forms_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."adm_published_forms" ADD CONSTRAINT "adm_published_forms_tenantId_schoolId_cycleId_fkey" FOREIGN KEY ("tenantId", "schoolId", "cycleId") REFERENCES "public"."adm_cycles"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."adm_published_forms" ADD CONSTRAINT "adm_published_forms_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "public"."academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "public"."adm_published_forms" ADD CONSTRAINT "adm_published_forms_tenantId_schoolId_targetClassId_fkey" FOREIGN KEY ("tenantId", "schoolId", "targetClassId") REFERENCES "public"."classes"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "public"."adm_applicants" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "firstName" TEXT NOT NULL,
  "lastName" TEXT NOT NULL,
  "dateOfBirth" TIMESTAMP(3),
  "gender" TEXT,
  "guardianName" TEXT NOT NULL,
  "guardianEmail" TEXT NOT NULL,
  "guardianPhone" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "adm_applicants_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "adm_applicants_tenantId_schoolId_id_key" ON "public"."adm_applicants"("tenantId", "schoolId", "id");
CREATE INDEX IF NOT EXISTS "adm_applicants_tenantId_schoolId_guardianEmail_idx" ON "public"."adm_applicants"("tenantId", "schoolId", "guardianEmail");
ALTER TABLE "public"."adm_applicants" ADD CONSTRAINT "adm_applicants_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "public"."adm_applications" (
  "id" TEXT NOT NULL,
  "applicationRef" TEXT NOT NULL,
  "trackingTokenHash" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "publishedFormId" TEXT NOT NULL,
  "applicantId" TEXT NOT NULL,
  "intendedSubjectGroupId" TEXT,
  "status" "public"."AdmissionApplicationStatus" NOT NULL DEFAULT 'SUBMITTED',
  "currentStageKey" TEXT,
  "formData" JSONB NOT NULL,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "acknowledgedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "adm_applications_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "adm_applications_applicationRef_key" ON "public"."adm_applications"("applicationRef");
CREATE UNIQUE INDEX IF NOT EXISTS "adm_applications_trackingTokenHash_key" ON "public"."adm_applications"("trackingTokenHash");
CREATE UNIQUE INDEX IF NOT EXISTS "adm_applications_tenantId_schoolId_id_key" ON "public"."adm_applications"("tenantId", "schoolId", "id");
CREATE INDEX IF NOT EXISTS "adm_applications_tenantId_schoolId_status_idx" ON "public"."adm_applications"("tenantId", "schoolId", "status");
CREATE INDEX IF NOT EXISTS "adm_applications_publishedFormId_status_idx" ON "public"."adm_applications"("publishedFormId", "status");
ALTER TABLE "public"."adm_applications" ADD CONSTRAINT "adm_applications_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."adm_applications" ADD CONSTRAINT "adm_applications_tenantId_schoolId_publishedFormId_fkey" FOREIGN KEY ("tenantId", "schoolId", "publishedFormId") REFERENCES "public"."adm_published_forms"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "public"."adm_applications" ADD CONSTRAINT "adm_applications_tenantId_schoolId_applicantId_fkey" FOREIGN KEY ("tenantId", "schoolId", "applicantId") REFERENCES "public"."adm_applicants"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."adm_applications" ADD CONSTRAINT "adm_applications_tenantId_schoolId_intendedSubjectGroupId_fkey" FOREIGN KEY ("tenantId", "schoolId", "intendedSubjectGroupId") REFERENCES "public"."subject_groups"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "public"."adm_reviews" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "schoolId" TEXT NOT NULL,
  "applicationId" TEXT NOT NULL,
  "stageKey" TEXT NOT NULL,
  "decision" "public"."AdmissionReviewDecision" NOT NULL,
  "comments" TEXT,
  "reviewerUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "adm_reviews_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "adm_reviews_applicationId_createdAt_idx" ON "public"."adm_reviews"("applicationId", "createdAt");
ALTER TABLE "public"."adm_reviews" ADD CONSTRAINT "adm_reviews_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "public"."adm_reviews" ADD CONSTRAINT "adm_reviews_tenantId_schoolId_applicationId_fkey" FOREIGN KEY ("tenantId", "schoolId", "applicationId") REFERENCES "public"."adm_applications"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
