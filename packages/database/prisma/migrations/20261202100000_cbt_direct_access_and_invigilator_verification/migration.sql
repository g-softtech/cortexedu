-- ============================================================================
-- Migration: 20261202100000_cbt_direct_access_and_invigilator_verification
-- Target Database: schoolos_v2_staging (schema: public)
-- Purpose: Standalone direct-browser CBT access credentials & sitting-scoped
--          invigilator identity verification
-- ============================================================================

-- 1. Extend CBTAuditAction enum (additive DDL; no DML uses new values here)
ALTER TYPE "CBTAuditAction" ADD VALUE IF NOT EXISTS 'EXAM_CREDENTIALS_ISSUED';
ALTER TYPE "CBTAuditAction" ADD VALUE IF NOT EXISTS 'EXAM_CREDENTIAL_REVOKED';
ALTER TYPE "CBTAuditAction" ADD VALUE IF NOT EXISTS 'EXAM_CANDIDATE_VERIFIED';

-- 2. Add school-level default & nullable exam-level override for invigilator verification
ALTER TABLE "acd_cbt_school_configs"
ADD COLUMN "requireInvigilatorVerification" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "acd_cbt_exams"
ADD COLUMN "requireInvigilatorVerification" BOOLEAN;

-- 3. Create exam-specific student credentials table (linked to existing StudentProfile)
CREATE TABLE "acd_cbt_exam_credentials" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "accessUsername" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "issuedByUserId" TEXT NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "revokedByUserId" TEXT,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_cbt_exam_credentials_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "acd_cbt_exam_credentials_examId_studentId_key"
    ON "acd_cbt_exam_credentials"("examId", "studentId");

CREATE UNIQUE INDEX "acd_cbt_exam_credentials_examId_accessUsername_key"
    ON "acd_cbt_exam_credentials"("examId", "accessUsername");

CREATE INDEX "acd_cbt_exam_credentials_tenantId_schoolId_examId_idx"
    ON "acd_cbt_exam_credentials"("tenantId", "schoolId", "examId");

CREATE INDEX "acd_cbt_exam_credentials_studentId_idx"
    ON "acd_cbt_exam_credentials"("studentId");

ALTER TABLE "acd_cbt_exam_credentials"
    ADD CONSTRAINT "acd_cbt_exam_credentials_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "acd_cbt_exam_credentials"
    ADD CONSTRAINT "acd_cbt_exam_credentials_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "acd_cbt_exam_credentials"
    ADD CONSTRAINT "acd_cbt_exam_credentials_tenantId_schoolId_examId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "examId") REFERENCES "acd_cbt_exams"("tenantId", "schoolId", "id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "acd_cbt_exam_credentials"
    ADD CONSTRAINT "acd_cbt_exam_credentials_tenantId_schoolId_studentId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "acd_cbt_exam_credentials"
    ADD CONSTRAINT "acd_cbt_exam_credentials_issuedByUserId_fkey"
    FOREIGN KEY ("issuedByUserId") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "acd_cbt_exam_credentials"
    ADD CONSTRAINT "acd_cbt_exam_credentials_revokedByUserId_fkey"
    FOREIGN KEY ("revokedByUserId") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

-- 4. Create sitting/attempt-scoped invigilator verification table
CREATE TABLE "acd_cbt_attempt_verifications" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "attemptId" TEXT,
    "verifiedByUserId" TEXT NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consumedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_cbt_attempt_verifications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "acd_cbt_attempt_verifications_attemptId_key"
    ON "acd_cbt_attempt_verifications"("attemptId");

CREATE UNIQUE INDEX "acd_cbt_attempt_verifications_tenantId_schoolId_attemptId_key"
    ON "acd_cbt_attempt_verifications"("tenantId", "schoolId", "attemptId");

CREATE UNIQUE INDEX "acd_cbt_attempt_verifications_active_unbound_key"
    ON "acd_cbt_attempt_verifications"("examId", "studentId")
    WHERE "attemptId" IS NULL AND "revokedAt" IS NULL AND "consumedAt" IS NULL;

CREATE INDEX "acd_cbt_attempt_verifications_tenantId_schoolId_examId_stud_idx"
    ON "acd_cbt_attempt_verifications"("tenantId", "schoolId", "examId", "studentId");

CREATE INDEX "acd_cbt_attempt_verifications_expiresAt_idx"
    ON "acd_cbt_attempt_verifications"("expiresAt");

ALTER TABLE "acd_cbt_attempt_verifications"
    ADD CONSTRAINT "acd_cbt_attempt_verifications_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "tenants"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "acd_cbt_attempt_verifications"
    ADD CONSTRAINT "acd_cbt_attempt_verifications_tenantId_schoolId_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "acd_cbt_attempt_verifications"
    ADD CONSTRAINT "acd_cbt_attempt_verifications_tenantId_schoolId_examId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "examId") REFERENCES "acd_cbt_exams"("tenantId", "schoolId", "id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "acd_cbt_attempt_verifications"
    ADD CONSTRAINT "acd_cbt_attempt_verifications_tenantId_schoolId_studentId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "acd_cbt_attempt_verifications"
    ADD CONSTRAINT "acd_cbt_attempt_verifications_tenantId_schoolId_attemptId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "attemptId") REFERENCES "acd_cbt_attempts"("tenantId", "schoolId", "id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "acd_cbt_attempt_verifications"
    ADD CONSTRAINT "acd_cbt_attempt_verifications_verifiedByUserId_fkey"
    FOREIGN KEY ("verifiedByUserId") REFERENCES "users"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
