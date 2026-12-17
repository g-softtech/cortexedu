-- =========================================================================
-- ROLLBACK SAFEGUARD & TEARDOWN FOR STEP 4.4 MIGRATION
-- =========================================================================

-- =========================================================================
-- STEP 1: VERIFY POST-MIGRATION INTEGRITY BEFORE PERMISSION REMOVAL
-- =========================================================================
DO $$
DECLARE
    v_modified_cnt INT;
    v_untracked_assoc_cnt INT;
BEGIN
    -- 1. Verify manifest-owned permissions have not had their code, module, or description altered
    SELECT count(*) INTO v_modified_cnt
    FROM "permissions" p
    JOIN "_migration_step_4_4_created_records" m ON m."tableName" = 'permissions' AND p."id" = m."recordId"
    WHERE p."module" != 'portal'
       OR p."code" NOT IN (
           'portal:student_access:manage_policy',
           'portal:student_access:decide_approval',
           'portal:student_access:deprovision',
           'portal:student_access:read',
           'portal:student_access:request',
           'portal:student_access:activate',
           'portal:student_access:hold',
           'portal:student_access:recovery'
       )
       OR (p."code" = 'portal:student_access:manage_policy' AND p."description" != 'Manage school student portal policy, activation pathways, and class eligibility')
       OR (p."code" = 'portal:student_access:decide_approval' AND p."description" != 'Approve or decline student portal access requests in the school queue')
       OR (p."code" = 'portal:student_access:deprovision' AND p."description" != 'Deprovision student portal accounts and revoke credentials')
       OR (p."code" = 'portal:student_access:read' AND p."description" != 'View student portal governance configuration and access statuses')
       OR (p."code" = 'portal:student_access:request' AND p."description" != 'Request student portal access for linked ward')
       OR (p."code" = 'portal:student_access:activate' AND p."description" != 'Directly activate or issue activation slips for linked ward')
       OR (p."code" = 'portal:student_access:hold' AND p."description" != 'Apply or release parental holds on linked ward portal access')
       OR (p."code" = 'portal:student_access:recovery' AND p."description" != 'Issue password recovery slips for linked ward');

    IF v_modified_cnt > 0 THEN
        RAISE EXCEPTION 'Rollback halted: % manifest-owned permission(s) have been modified post-migration (code, module, or description changed). Preserving permission records.', v_modified_cnt;
    END IF;

    -- 2. Verify manifest-owned permissions have zero untracked role associations created post-migration
    SELECT count(*) INTO v_untracked_assoc_cnt
    FROM "role_permissions" rp
    JOIN "_migration_step_4_4_created_records" m ON m."tableName" = 'permissions' AND rp."permissionId" = m."recordId"
    WHERE rp."id" NOT IN (
        SELECT "recordId" FROM "_migration_step_4_4_created_records" WHERE "tableName" = 'role_permissions'
    );

    IF v_untracked_assoc_cnt > 0 THEN
        RAISE EXCEPTION 'Rollback halted: Manifest-owned permissions have % untracked active role association(s) created post-migration. Preserving permission records.', v_untracked_assoc_cnt;
    END IF;

    RAISE NOTICE 'Rollback safeguard verified: Permissions have not been modified and have no untracked role associations.';
END $$;

-- =========================================================================
-- STEP 2: DETERMINISTIC DATA PRESERVATION & ARCHIVAL (IF ROWS EXIST)
-- =========================================================================
DO $$
DECLARE
    v_ts TEXT := to_char(NOW(), 'YYYYMMDD_HH24MISS');
    v_audit_tbl TEXT := 'archive_audit_logs_' || v_ts;
    v_access_tbl TEXT := 'archive_portal_accesses_' || v_ts;
    v_slip_tbl TEXT := 'archive_access_slips_' || v_ts;
    v_class_tbl TEXT := 'archive_eligible_classes_' || v_ts;
    v_guardian_tbl TEXT := 'archive_guardian_custody_' || v_ts;
    
    v_live_cnt INT;
    v_arch_cnt INT;
BEGIN
    EXECUTE format('CREATE TABLE %I AS SELECT * FROM "student_access_audit_logs"', v_audit_tbl);
    EXECUTE format('SELECT count(*) FROM %I', v_audit_tbl) INTO v_arch_cnt;
    SELECT count(*) INTO v_live_cnt FROM "student_access_audit_logs";
    IF v_arch_cnt != v_live_cnt THEN
        RAISE EXCEPTION 'Rollback halted: Audit logs archive count mismatch (% vs %)', v_arch_cnt, v_live_cnt;
    END IF;

    EXECUTE format('CREATE TABLE %I AS SELECT * FROM "student_portal_accesses"', v_access_tbl);
    EXECUTE format('SELECT count(*) FROM %I', v_access_tbl) INTO v_arch_cnt;
    SELECT count(*) INTO v_live_cnt FROM "student_portal_accesses";
    IF v_arch_cnt != v_live_cnt THEN
        RAISE EXCEPTION 'Rollback halted: Portal accesses archive count mismatch (% vs %)', v_arch_cnt, v_live_cnt;
    END IF;

    EXECUTE format('CREATE TABLE %I AS SELECT * FROM "student_access_slips"', v_slip_tbl);
    EXECUTE format('SELECT count(*) FROM %I', v_slip_tbl) INTO v_arch_cnt;
    SELECT count(*) INTO v_live_cnt FROM "student_access_slips";
    IF v_arch_cnt != v_live_cnt THEN
        RAISE EXCEPTION 'Rollback halted: Access slips archive count mismatch (% vs %)', v_arch_cnt, v_live_cnt;
    END IF;

    EXECUTE format('CREATE TABLE %I AS SELECT * FROM "portal_eligible_classes"', v_class_tbl);
    EXECUTE format('SELECT count(*) FROM %I', v_class_tbl) INTO v_arch_cnt;
    SELECT count(*) INTO v_live_cnt FROM "portal_eligible_classes";
    IF v_arch_cnt != v_live_cnt THEN
        RAISE EXCEPTION 'Rollback halted: Eligible classes archive count mismatch (% vs %)', v_arch_cnt, v_live_cnt;
    END IF;

    EXECUTE format('CREATE TABLE %I AS SELECT "id", "tenantId", "schoolId", "studentId", "guardianId", "canManageCredentials", "authorityBasis", "grantingAdminUserId", "grantedAt", "revokingAdminUserId", "revokedAt", "revocationReason" FROM "student_guardians"', v_guardian_tbl);
    EXECUTE format('SELECT count(*) FROM %I', v_guardian_tbl) INTO v_arch_cnt;
    SELECT count(*) INTO v_live_cnt FROM "student_guardians";
    IF v_arch_cnt != v_live_cnt THEN
        RAISE EXCEPTION 'Rollback halted: Guardian custody archive count mismatch (% vs %)', v_arch_cnt, v_live_cnt;
    END IF;

    RAISE NOTICE 'Pre-rollback archival complete. Preserved tables: %, %, %, %, %',
        v_audit_tbl, v_access_tbl, v_slip_tbl, v_class_tbl, v_guardian_tbl;
END $$;

-- =========================================================================
-- STEP 3: SURGICAL CLEANUP OF MANIFEST-TRACKED PERMISSIONS & ASSOCIATIONS
-- =========================================================================
DELETE FROM "role_permissions" rp
USING "_migration_step_4_4_created_records" m
WHERE m."tableName" = 'role_permissions'
  AND rp."id" = m."recordId";

DELETE FROM "permissions" p
USING "_migration_step_4_4_created_records" m
WHERE m."tableName" = 'permissions'
  AND p."id" = m."recordId";

DROP TABLE IF EXISTS "_migration_step_4_4_created_records";

-- =========================================================================
-- STEP 4: TEARDOWN OF DOMAIN TABLES & CONSTRAINTS
-- =========================================================================
DROP TABLE IF EXISTS "student_access_audit_logs" CASCADE;
DROP TABLE IF EXISTS "student_access_slips" CASCADE;
DROP TABLE IF EXISTS "student_portal_accesses" CASCADE;
DROP TABLE IF EXISTS "portal_eligible_classes" CASCADE;

-- Revert student_guardians alterations
ALTER TABLE "student_guardians"
    DROP CONSTRAINT IF EXISTS "student_guardians_tenant_school_student_fkey",
    DROP CONSTRAINT IF EXISTS "student_guardians_tenant_school_fkey",
    DROP CONSTRAINT IF EXISTS "student_guardians_grantingAdmin_fkey",
    DROP CONSTRAINT IF EXISTS "student_guardians_revokingAdmin_fkey";

DROP INDEX IF EXISTS "student_guardians_tenantId_schoolId_studentId_guardianId_key";
DROP INDEX IF EXISTS "student_guardians_tenantId_schoolId_id_key";

ALTER TABLE "student_guardians"
    DROP COLUMN IF EXISTS "canManageCredentials",
    DROP COLUMN IF EXISTS "authorityBasis",
    DROP COLUMN IF EXISTS "grantingAdminUserId",
    DROP COLUMN IF EXISTS "grantedAt",
    DROP COLUMN IF EXISTS "revokingAdminUserId",
    DROP COLUMN IF EXISTS "revokedAt",
    DROP COLUMN IF EXISTS "revocationReason",
    DROP COLUMN IF EXISTS "schoolId";

-- Revert portal_school_configs alterations
ALTER TABLE "portal_school_configs"
    DROP CONSTRAINT IF EXISTS "portal_school_configs_updatedByUserId_fkey";

DROP INDEX IF EXISTS "portal_school_configs_tenantId_schoolId_id_key";

ALTER TABLE "portal_school_configs"
    DROP COLUMN IF EXISTS "allowGuardianManagedAccess",
    DROP COLUMN IF EXISTS "allowStudentSelfServiceAccess",
    DROP COLUMN IF EXISTS "approvalPolicy",
    DROP COLUMN IF EXISTS "studentEligibilityMode",
    DROP COLUMN IF EXISTS "minimumClassDisplayOrder",
    DROP COLUMN IF EXISTS "requireGuardianEmailForIndependent";

-- Drop enums
DROP TYPE IF EXISTS "StudentAccessAuditEventType";
DROP TYPE IF EXISTS "SlipStatus";
DROP TYPE IF EXISTS "SlipPurpose";
DROP TYPE IF EXISTS "GuardianAuthorityBasis";
DROP TYPE IF EXISTS "StudentAuthorizationSource";
DROP TYPE IF EXISTS "StudentEligibilityMode";
DROP TYPE IF EXISTS "StudentAccessApprovalPolicy";
DROP TYPE IF EXISTS "StudentAccessStatus";
