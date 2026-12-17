-- Phase 3: Public School Application & Approval

-- 1. Extend AuditAction enum
ALTER TYPE "public"."AuditAction" ADD VALUE IF NOT EXISTS 'SCHOOL_APPLICATION_SUBMITTED';
ALTER TYPE "public"."AuditAction" ADD VALUE IF NOT EXISTS 'SCHOOL_APPLICATION_INFO_REQUESTED';
ALTER TYPE "public"."AuditAction" ADD VALUE IF NOT EXISTS 'SCHOOL_APPLICATION_RESPONSE_SUBMITTED';
ALTER TYPE "public"."AuditAction" ADD VALUE IF NOT EXISTS 'SCHOOL_APPLICATION_WITHDRAWN';
ALTER TYPE "public"."AuditAction" ADD VALUE IF NOT EXISTS 'SCHOOL_APPLICATION_STATUS_TOKEN_REISSUED';
ALTER TYPE "public"."AuditAction" ADD VALUE IF NOT EXISTS 'SCHOOL_APPLICATION_APPROVED';
ALTER TYPE "public"."AuditAction" ADD VALUE IF NOT EXISTS 'SCHOOL_APPLICATION_REJECTED';
ALTER TYPE "public"."AuditAction" ADD VALUE IF NOT EXISTS 'SCHOOL_APPLICATION_PROVISION_FAILED';
ALTER TYPE "public"."AuditAction" ADD VALUE IF NOT EXISTS 'SCHOOL_APPLICATION_IP_CLEARED';
ALTER TYPE "public"."AuditAction" ADD VALUE IF NOT EXISTS 'SCHOOL_APPLICATION_EXPIRED_WITHDRAWN';
ALTER TYPE "public"."AuditAction" ADD VALUE IF NOT EXISTS 'SCHOOL_APPLICATION_PII_ANONYMISED';

-- 2. Create SchoolApplicationStatus enum
DO $$ BEGIN
  CREATE TYPE "public"."SchoolApplicationStatus" AS ENUM (
    'PENDING_REVIEW',
    'INFO_REQUESTED',
    'APPROVED',
    'REJECTED',
    'WITHDRAWN'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 3. Create SchoolApplicationRejectionCode enum
DO $$ BEGIN
  CREATE TYPE "public"."SchoolApplicationRejectionCode" AS ENUM (
    'INCOMPLETE_OR_UNVERIFIED_INFO',
    'DUPLICATE_OR_EXISTING_SCHOOL',
    'INELIGIBLE_INSTITUTION',
    'APPLICANT_NON_RESPONSE',
    'POLICY_OR_COMPLIANCE',
    'OTHER'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 4. Create concurrency-safe application number sequence
CREATE SEQUENCE IF NOT EXISTS "public"."school_application_number_seq"
  START WITH 1
  INCREMENT BY 1
  NO CYCLE;

-- 5. Create school_applications table (Tier 2: SELECT, INSERT, UPDATE)
CREATE TABLE IF NOT EXISTS "public"."school_applications" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
  "applicationNumber" TEXT NOT NULL,
  "statusTokenHash" TEXT,
  "statusTokenExpiresAt" TIMESTAMP(3),
  "organizationName" TEXT,
  "schoolName" TEXT NOT NULL,
  "schoolType" TEXT,
  "primaryCampusName" TEXT NOT NULL,
  "estimatedStudentCount" INTEGER,
  "countryState" TEXT NOT NULL,
  "websiteUrl" TEXT,
  "applicantFirstName" TEXT NOT NULL,
  "applicantLastName" TEXT NOT NULL,
  "applicantEmail" TEXT NOT NULL,
  "applicantPhone" TEXT NOT NULL,
  "applicantRoleTitle" TEXT NOT NULL,
  "applicantNotes" TEXT,
  "proposedAdminSameAsApplicant" BOOLEAN NOT NULL DEFAULT false,
  "proposedAdminFirstName" TEXT NOT NULL,
  "proposedAdminLastName" TEXT NOT NULL,
  "proposedAdminEmail" TEXT NOT NULL,
  "proposedAdminPhone" TEXT,
  "status" "public"."SchoolApplicationStatus" NOT NULL DEFAULT 'PENDING_REVIEW',
  "assignedTenantSlug" TEXT,
  "assignedSchoolCode" TEXT,
  "assignedCampusCode" TEXT,
  "reviewerPrompt" TEXT,
  "applicantResponse" TEXT,
  "rejectionCode" "public"."SchoolApplicationRejectionCode",
  "publicRejectionDetail" TEXT,
  "withdrawalReason" TEXT,
  "internalNotes" TEXT,
  "reviewedByUserId" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "closedAt" TIMESTAMP(3),
  "approvedAt" TIMESTAMP(3),
  "piiAnonymisedAt" TIMESTAMP(3),
  "ackDeliveryStatus" "public"."InvitationDeliveryStatus" NOT NULL DEFAULT 'PENDING',
  "ackDeliveryAttempts" INTEGER NOT NULL DEFAULT 0,
  "ackLastDeliveryError" TEXT,
  "outcomeDeliveryStatus" "public"."InvitationDeliveryStatus",
  "outcomeLastDeliveryError" TEXT,
  "provisioningIdempotencyKey" TEXT NOT NULL,
  "provisioningAttemptCount" INTEGER NOT NULL DEFAULT 0,
  "lastProvisioningAttemptAt" TIMESTAMP(3),
  "lastProvisioningError" TEXT,
  "provisionedTenantId" TEXT,
  "provisionedSchoolId" TEXT,
  "provisionedCampusId" TEXT,
  "provisionedAdminUserId" TEXT,
  "provisionedInvitationId" TEXT,
  "submittedIp" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "school_applications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "school_applications_applicationNumber_key" UNIQUE ("applicationNumber"),
  CONSTRAINT "school_applications_statusTokenHash_key" UNIQUE ("statusTokenHash"),
  CONSTRAINT "school_applications_provisioningIdempotencyKey_key" UNIQUE ("provisioningIdempotencyKey")
);

CREATE INDEX IF NOT EXISTS "school_applications_status_idx" ON "public"."school_applications"("status");
CREATE INDEX IF NOT EXISTS "school_applications_applicantEmail_idx" ON "public"."school_applications"("applicantEmail");
CREATE INDEX IF NOT EXISTS "school_applications_proposedAdminEmail_idx" ON "public"."school_applications"("proposedAdminEmail");
CREATE INDEX IF NOT EXISTS "school_applications_createdAt_idx" ON "public"."school_applications"("createdAt");
CREATE INDEX IF NOT EXISTS "school_applications_closedAt_idx" ON "public"."school_applications"("closedAt");
CREATE INDEX IF NOT EXISTS "school_applications_approvedAt_idx" ON "public"."school_applications"("approvedAt");
CREATE INDEX IF NOT EXISTS "school_applications_statusTokenExpiresAt_idx" ON "public"."school_applications"("statusTokenExpiresAt");

-- 6. Runtime privileges for least-privilege app role (schoolos)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'schoolos') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE "public"."school_applications" TO "schoolos";
    GRANT USAGE ON SEQUENCE "public"."school_application_number_seq" TO "schoolos";
  END IF;
END $$;
