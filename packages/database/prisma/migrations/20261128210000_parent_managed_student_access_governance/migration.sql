-- ============================================================================
-- Migration: 20261128210000_parent_managed_student_access_governance
-- Target Schema: public
-- Feature: Parent-Managed Student Access & Optional Independent Student Login
-- ============================================================================

BEGIN;

-- ============================================================================
-- PRECONDITION 1: FAIL-FAST CANONICAL ROLE VERIFICATION
-- ============================================================================
DO $$
DECLARE
    v_school_cnt INT;
BEGIN
    SELECT count(*) INTO v_school_cnt FROM "roles" WHERE "code" = 'SCHOOL_ADMIN';

    IF v_school_cnt = 0 THEN
        RAISE EXCEPTION 'Migration aborted: Required canonical role SCHOOL_ADMIN is missing from database.';
    END IF;

    RAISE NOTICE 'Role mapping precondition passed: Found % SCHOOL_ADMIN role records.', v_school_cnt;
END $$;

-- ============================================================================
-- 1. CREATE ENUMERATIONS
-- ============================================================================
CREATE TYPE "StudentAccessStatus" AS ENUM (
    'NOT_INVITED',
    'PENDING_APPROVAL',
    'DECLINED',
    'ACTIVE',
    'PARENT_HOLD',
    'SUSPENDED',
    'DEPROVISIONED'
);

CREATE TYPE "StudentAccessApprovalPolicy" AS ENUM (
    'DIRECT_AUTHORIZATION',
    'MANDATORY_ADMIN_APPROVAL'
);

CREATE TYPE "StudentEligibilityMode" AS ENUM (
    'ALL_CURRENT_ENROLLED',
    'STAGE_GRADE_FILTER',
    'MANUAL_ADMIN_DESIGNATION'
);

CREATE TYPE "StudentAuthorizationSource" AS ENUM (
    'DIRECT_PARENT_AUTHORIZED',
    'SLIP_ACTIVATION',
    'ADMIN_DIRECT'
);

CREATE TYPE "GuardianAuthorityBasis" AS ENUM (
    'COURT_ORDER_LEGAL_GUARDIAN',
    'ENROLLMENT_AUTHORIZED_PARENT',
    'ADMINISTRATIVE_EXPLICIT_DELEGATION',
    'POWER_OF_ATTORNEY_ON_FILE'
);

CREATE TYPE "SlipPurpose" AS ENUM (
    'INITIAL_ACTIVATION',
    'PASSWORD_RECOVERY'
);

CREATE TYPE "SlipStatus" AS ENUM (
    'ISSUED',
    'USED',
    'EXPIRED',
    'REVOKED',
    'LOCKED'
);

CREATE TYPE "StudentAccessAuditEventType" AS ENUM (
    'ACCESS_REQUESTED',
    'ADMIN_APPROVED',
    'ADMIN_DECLINED',
    'DIRECT_ACTIVATED',
    'SLIP_ISSUED',
    'SLIP_PIN_ATTEMPT_FAILED',
    'SLIP_PIN_LOCKED',
    'SLIP_ACTIVATED',
    'PARENT_HOLD_APPLIED',
    'PARENT_HOLD_RELEASED',
    'ADMIN_SUSPENDED',
    'ADMIN_REINSTATED',
    'PASSWORD_RECOVERY_ISSUED',
    'PASSWORD_RECOVERY_COMPLETED',
    'STUDENT_ACCOUNT_DEPROVISIONED'
);

-- ============================================================================
-- 2. ALTER portal_school_configs WITH SAFE DISABLED DEFAULTS
-- ============================================================================
ALTER TABLE "portal_school_configs"
    ADD COLUMN "allowGuardianManagedAccess" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "allowStudentSelfServiceAccess" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "approvalPolicy" "StudentAccessApprovalPolicy" NOT NULL DEFAULT 'MANDATORY_ADMIN_APPROVAL',
    ADD COLUMN "studentEligibilityMode" "StudentEligibilityMode" NOT NULL DEFAULT 'STAGE_GRADE_FILTER',
    ADD COLUMN "minimumClassDisplayOrder" INTEGER DEFAULT NULL,
    ADD COLUMN "requireGuardianEmailForIndependent" BOOLEAN NOT NULL DEFAULT true;

-- Reconciled Actor Foreign Key: references users(id) with ON DELETE SET NULL
ALTER TABLE "portal_school_configs"
    ADD CONSTRAINT "portal_school_configs_updatedByUserId_fkey" 
    FOREIGN KEY ("updatedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ============================================================================
-- 3. EXTEND student_guardians & AUTHORITATIVE schoolId BACKFILL
-- ============================================================================
ALTER TABLE "student_guardians"
    ADD COLUMN "schoolId" TEXT,
    ADD COLUMN "canManageCredentials" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "authorityBasis" "GuardianAuthorityBasis",
    ADD COLUMN "grantingAdminUserId" TEXT,
    ADD COLUMN "grantedAt" TIMESTAMP(3),
    ADD COLUMN "revokingAdminUserId" TEXT,
    ADD COLUMN "revokedAt" TIMESTAMP(3),
    ADD COLUMN "revocationReason" TEXT;

-- Backfill schoolId authoritatively from students
UPDATE "student_guardians" sg
SET "schoolId" = s."schoolId"
FROM "students" s
WHERE sg."studentId" = s."id"
  AND sg."tenantId" = s."tenantId"
  AND sg."schoolId" IS NULL;

-- Safety precondition: assert zero nulls remain before altering column
DO $$
DECLARE
    v_null_count INT;
BEGIN
    SELECT count(*) INTO v_null_count FROM "student_guardians" WHERE "schoolId" IS NULL;
    IF v_null_count > 0 THEN
        RAISE EXCEPTION 'Migration aborted: % student_guardians records could not be resolved to an authoritative student schoolId', v_null_count;
    END IF;
END $$;

ALTER TABLE "student_guardians"
    ALTER COLUMN "schoolId" SET NOT NULL;

-- Composite uniqueness and foreign key constraints
CREATE UNIQUE INDEX "student_guardians_tenantId_schoolId_studentId_guardianId_key"
    ON "student_guardians"("tenantId", "schoolId", "studentId", "guardianId");

CREATE UNIQUE INDEX "student_guardians_tenantId_schoolId_id_key"
    ON "student_guardians"("tenantId", "schoolId", "id");

ALTER TABLE "student_guardians"
    ADD CONSTRAINT "student_guardians_tenant_school_fkey"
    FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    
    ADD CONSTRAINT "student_guardians_tenant_school_student_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    
    ADD CONSTRAINT "student_guardians_grantingAdmin_fkey"
    FOREIGN KEY ("grantingAdminUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    
    ADD CONSTRAINT "student_guardians_revokingAdmin_fkey"
    FOREIGN KEY ("revokingAdminUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ============================================================================
-- 4. CREATE portal_eligible_classes (Relational Junction)
-- ============================================================================
CREATE TABLE "portal_eligible_classes" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "portalSchoolConfigId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "portal_eligible_classes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "portal_eligible_classes_tenant_school_config_fkey" 
        FOREIGN KEY ("tenantId", "schoolId", "portalSchoolConfigId") 
        REFERENCES "portal_school_configs"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "portal_eligible_classes_tenant_school_class_fkey" 
        FOREIGN KEY ("tenantId", "schoolId", "classId") 
        REFERENCES "classes"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "portal_eligible_classes_portalSchoolConfigId_classId_key" 
    ON "portal_eligible_classes"("portalSchoolConfigId", "classId");
CREATE UNIQUE INDEX "portal_eligible_classes_tenantId_schoolId_classId_key" 
    ON "portal_eligible_classes"("tenantId", "schoolId", "classId");
CREATE INDEX "portal_eligible_classes_tenantId_idx" ON "portal_eligible_classes"("tenantId");
CREATE INDEX "portal_eligible_classes_schoolId_idx" ON "portal_eligible_classes"("schoolId");
CREATE INDEX "portal_eligible_classes_classId_idx" ON "portal_eligible_classes"("classId");

-- ============================================================================
-- 5. CREATE student_portal_accesses
-- ============================================================================
CREATE TABLE "student_portal_accesses" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "provisionedUserId" TEXT,
    "status" "StudentAccessStatus" NOT NULL DEFAULT 'NOT_INVITED',
    "authorizationSource" "StudentAuthorizationSource",
    "isParentHold" BOOLEAN NOT NULL DEFAULT false,
    "parentHoldReason" TEXT,
    "parentHoldAt" TIMESTAMP(3),
    "parentHoldByGuardianId" TEXT,
    "isSuspended" BOOLEAN NOT NULL DEFAULT false,
    "suspendedReason" TEXT,
    "suspendedAt" TIMESTAMP(3),
    "suspendedByUserId" TEXT,
    "isManuallyDesignated" BOOLEAN NOT NULL DEFAULT false,
    "manualDesignatedAt" TIMESTAMP(3),
    "manualDesignatedByUserId" TEXT,
    "manualDesignationReason" TEXT,
    "approvalRequestedAt" TIMESTAMP(3),
    "requestedByGuardianId" TEXT,
    "authorizedAt" TIMESTAMP(3),
    "authorizedByUserId" TEXT,
    "activatedAt" TIMESTAMP(3),
    "lastActivatedSlipId" TEXT,
    "deprovisionedAt" TIMESTAMP(3),
    "deprovisionedByUserId" TEXT,
    "deprovisionedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_portal_accesses_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "student_portal_accesses_tenant_school_student_fkey" 
        FOREIGN KEY ("tenantId", "schoolId", "studentId") 
        REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "student_portal_accesses_provisionedUser_fkey" 
        FOREIGN KEY ("provisionedUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "student_portal_accesses_authorizedByUser_fkey" 
        FOREIGN KEY ("authorizedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "student_portal_accesses_deprovisionedByUser_fkey" 
        FOREIGN KEY ("deprovisionedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "student_portal_accesses_requestedGuardian_fkey" 
        FOREIGN KEY ("requestedByGuardianId") REFERENCES "guardians"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "student_portal_accesses_parentHoldGuardian_fkey" 
        FOREIGN KEY ("tenantId", "schoolId", "studentId", "parentHoldByGuardianId") 
        REFERENCES "student_guardians"("tenantId", "schoolId", "studentId", "guardianId") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "student_portal_accesses_tenantId_schoolId_studentId_key" 
    ON "student_portal_accesses"("tenantId", "schoolId", "studentId");
CREATE UNIQUE INDEX "student_portal_accesses_tenantId_schoolId_studentId_id_key" 
    ON "student_portal_accesses"("tenantId", "schoolId", "studentId", "id");
CREATE INDEX "student_portal_accesses_tenantId_idx" ON "student_portal_accesses"("tenantId");
CREATE INDEX "student_portal_accesses_schoolId_idx" ON "student_portal_accesses"("schoolId");
CREATE INDEX "student_portal_accesses_studentId_idx" ON "student_portal_accesses"("studentId");
CREATE INDEX "student_portal_accesses_provisionedUserId_idx" ON "student_portal_accesses"("provisionedUserId");
CREATE INDEX "student_portal_accesses_status_idx" ON "student_portal_accesses"("status");

-- ============================================================================
-- 6. CREATE student_access_slips
-- ============================================================================
CREATE TABLE "student_access_slips" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "accessId" TEXT NOT NULL,
    "referenceCode" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "purpose" "SlipPurpose" NOT NULL DEFAULT 'INITIAL_ACTIVATION',
    "status" "SlipStatus" NOT NULL DEFAULT 'ISSUED',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "pinAttempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "lockoutUntil" TIMESTAMP(3),
    "issuedByGuardianId" TEXT,
    "issuedByAdminUserId" TEXT,
    "usedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revocationReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_access_slips_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "student_access_slips_tenant_school_student_fkey" 
        FOREIGN KEY ("tenantId", "schoolId", "studentId") 
        REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "student_access_slips_access_fkey" 
        FOREIGN KEY ("tenantId", "schoolId", "studentId", "accessId") 
        REFERENCES "student_portal_accesses"("tenantId", "schoolId", "studentId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "student_access_slips_issuingGuardian_fkey" 
        FOREIGN KEY ("tenantId", "schoolId", "studentId", "issuedByGuardianId") 
        REFERENCES "student_guardians"("tenantId", "schoolId", "studentId", "guardianId") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "student_access_slips_issuingAdmin_fkey" 
        FOREIGN KEY ("issuedByAdminUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "student_access_slips_referenceCode_key" ON "student_access_slips"("referenceCode");
CREATE UNIQUE INDEX "student_access_slips_tenantId_schoolId_studentId_id_key" 
    ON "student_access_slips"("tenantId", "schoolId", "studentId", "id");
CREATE INDEX "student_access_slips_tenantId_idx" ON "student_access_slips"("tenantId");
CREATE INDEX "student_access_slips_schoolId_idx" ON "student_access_slips"("schoolId");
CREATE INDEX "student_access_slips_studentId_idx" ON "student_access_slips"("studentId");
CREATE INDEX "student_access_slips_accessId_idx" ON "student_access_slips"("accessId");
CREATE INDEX "student_access_slips_status_idx" ON "student_access_slips"("status");
CREATE INDEX "student_access_slips_expiresAt_idx" ON "student_access_slips"("expiresAt");

-- Column-Specific PostgreSQL 16 ON DELETE SET NULL for lastActivatedSlip
ALTER TABLE "student_portal_accesses"
    ADD CONSTRAINT "student_portal_accesses_lastActivatedSlip_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "studentId", "lastActivatedSlipId")
    REFERENCES "student_access_slips"("tenantId", "schoolId", "studentId", "id")
    ON DELETE SET NULL ("lastActivatedSlipId") ON UPDATE CASCADE;

-- ============================================================================
-- 7. CREATE student_access_audit_logs
-- ============================================================================
CREATE TABLE "student_access_audit_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "accessId" TEXT,
    "slipId" TEXT,
    "eventType" "StudentAccessAuditEventType" NOT NULL,
    "actorUserId" TEXT,
    "actorType" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_access_audit_logs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "student_access_audit_logs_tenant_school_student_fkey" 
        FOREIGN KEY ("tenantId", "schoolId", "studentId") 
        REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "student_access_audit_logs_actorUser_fkey" 
        FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    
    -- PostgreSQL 16 Column-Specific ON DELETE SET NULL
    CONSTRAINT "student_access_audit_logs_access_fkey" 
        FOREIGN KEY ("tenantId", "schoolId", "studentId", "accessId") 
        REFERENCES "student_portal_accesses"("tenantId", "schoolId", "studentId", "id") 
        ON DELETE SET NULL ("accessId") ON UPDATE CASCADE,
        
    CONSTRAINT "student_access_audit_logs_slip_fkey" 
        FOREIGN KEY ("tenantId", "schoolId", "studentId", "slipId") 
        REFERENCES "student_access_slips"("tenantId", "schoolId", "studentId", "id") 
        ON DELETE SET NULL ("slipId") ON UPDATE CASCADE
);

CREATE INDEX "student_access_audit_logs_tenantId_idx" ON "student_access_audit_logs"("tenantId");
CREATE INDEX "student_access_audit_logs_schoolId_idx" ON "student_access_audit_logs"("schoolId");
CREATE INDEX "student_access_audit_logs_studentId_idx" ON "student_access_audit_logs"("studentId");
CREATE INDEX "student_access_audit_logs_accessId_idx" ON "student_access_audit_logs"("accessId");
CREATE INDEX "student_access_audit_logs_slipId_idx" ON "student_access_audit_logs"("slipId");
CREATE INDEX "student_access_audit_logs_eventType_idx" ON "student_access_audit_logs"("eventType");
CREATE INDEX "student_access_audit_logs_createdAt_idx" ON "student_access_audit_logs"("createdAt");

-- ============================================================================
-- 8. TABLE PERMISSION TIERS & RUNTIME ROLE GRANTS
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'schoolos') THEN
    GRANT SELECT, INSERT ON "student_access_audit_logs" TO schoolos;
    GRANT SELECT, INSERT, UPDATE ON "student_portal_accesses" TO schoolos;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "student_access_slips" TO schoolos;
    GRANT SELECT, INSERT, UPDATE, DELETE ON "portal_eligible_classes" TO schoolos;
  END IF;
END $$;

-- ============================================================================
-- 9. OWNERSHIP MANIFEST, PERMISSION REGISTRATION & ADMINISTRATIVE ROLE MAPPING
-- ============================================================================
CREATE TABLE IF NOT EXISTS "_migration_step_4_4_created_records" (
    "tableName" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "_migration_step_4_4_created_records_pkey" PRIMARY KEY ("tableName", "recordId")
);

-- Register permissions and track newly inserted IDs
WITH inserted_perms AS (
    INSERT INTO "permissions" ("id", "code", "module", "description", "createdAt")
    VALUES
        (gen_random_uuid()::text, 'portal:student_access:manage_policy', 'portal', 'Manage school student portal policy, activation pathways, and class eligibility', CURRENT_TIMESTAMP),
        (gen_random_uuid()::text, 'portal:student_access:decide_approval', 'portal', 'Approve or decline student portal access requests in the school queue', CURRENT_TIMESTAMP),
        (gen_random_uuid()::text, 'portal:student_access:deprovision', 'portal', 'Deprovision student portal accounts and revoke credentials', CURRENT_TIMESTAMP),
        (gen_random_uuid()::text, 'portal:student_access:read', 'portal', 'View student portal governance configuration and access statuses', CURRENT_TIMESTAMP),
        (gen_random_uuid()::text, 'portal:student_access:request', 'portal', 'Request student portal access for linked ward', CURRENT_TIMESTAMP),
        (gen_random_uuid()::text, 'portal:student_access:activate', 'portal', 'Directly activate or issue activation slips for linked ward', CURRENT_TIMESTAMP),
        (gen_random_uuid()::text, 'portal:student_access:hold', 'portal', 'Apply or release parental holds on linked ward portal access', CURRENT_TIMESTAMP),
        (gen_random_uuid()::text, 'portal:student_access:recovery', 'portal', 'Issue password recovery slips for linked ward', CURRENT_TIMESTAMP)
    ON CONFLICT ("code") DO NOTHING
    RETURNING "id"
)
INSERT INTO "_migration_step_4_4_created_records" ("tableName", "recordId")
SELECT 'permissions', "id" FROM inserted_perms;

-- Assign administrative permissions to canonical roles and track newly inserted IDs
WITH inserted_role_perms AS (
    INSERT INTO "role_permissions" ("id", "roleId", "permissionId")
    SELECT 
        gen_random_uuid()::text,
        r."id",
        p."id"
    FROM "roles" r
    CROSS JOIN "permissions" p
    WHERE r."code" = 'SCHOOL_ADMIN'
      AND p."code" IN (
          'portal:student_access:manage_policy',
          'portal:student_access:decide_approval',
          'portal:student_access:deprovision',
          'portal:student_access:read'
      )
    ON CONFLICT ("roleId", "permissionId") DO NOTHING
    RETURNING "id"
)
INSERT INTO "_migration_step_4_4_created_records" ("tableName", "recordId")
SELECT 'role_permissions', "id" FROM inserted_role_perms;

-- Postcondition: Verify administrative role assignment for SCHOOL_ADMIN
DO $$
DECLARE
    v_assigned_school INT;
BEGIN
    SELECT count(DISTINCT rp."roleId") INTO v_assigned_school
    FROM "role_permissions" rp
    JOIN "roles" r ON rp."roleId" = r."id"
    JOIN "permissions" p ON rp."permissionId" = p."id"
    WHERE r."code" = 'SCHOOL_ADMIN' AND p."code" LIKE 'portal:student_access:%';

    IF v_assigned_school = 0 THEN
        RAISE EXCEPTION 'Migration aborted: Incomplete administrative role assignment for SCHOOL_ADMIN';
    END IF;

    RAISE NOTICE 'Postcondition verified: Role assignments active for SCHOOL_ADMIN (%).',
        v_assigned_school;
END $$;

COMMIT;

