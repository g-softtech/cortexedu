-- Step 1: Correct StaffType Enum: Rename 'SUPPORT' to 'MANAGEMENT'
ALTER TYPE "StaffType" RENAME VALUE 'SUPPORT' TO 'MANAGEMENT';

-- Step 2: Correct AuditAction Enum: Align with Approved 7-Action Staff Audit Contract
-- Convert column to text temporarily
ALTER TABLE "security_audit_logs" ALTER COLUMN "action" TYPE TEXT;

-- Drop previous AuditAction type
DROP TYPE "AuditAction";

-- Recreate AuditAction with exactly 13 base actions and the approved 7 staff actions
CREATE TYPE "AuditAction" AS ENUM (
    'AUTH_LOGIN_SUCCESS',
    'AUTH_LOGIN_FAILED',
    'AUTH_LOGOUT',
    'USER_REGISTERED',
    'USER_SUSPENDED',
    'USER_ACTIVATED',
    'PASSWORD_RESET_REQUESTED',
    'PASSWORD_RESET_COMPLETED',
    'MEMBERSHIP_CREATED',
    'MEMBERSHIP_REVOKED',
    'ROLE_ASSIGNED',
    'ROLE_REVOKED',
    'WORKSPACE_SWITCHED',
    'STAFF_REGISTERED',
    'STAFF_PROFILE_UPDATED',
    'STAFF_CAMPUS_REASSIGNED',
    'STAFF_STATUS_CHANGED',
    'STAFF_REACTIVATED',
    'STAFF_ACCOUNT_LINKED',
    'STAFF_ACCOUNT_UNLINKED'
);

-- Remap any divergent staff actions in security_audit_logs if present
UPDATE "security_audit_logs" SET "action" = 'STAFF_REGISTERED' WHERE "action" = 'STAFF_PROFILE_CREATED';
UPDATE "security_audit_logs" SET "action" = 'STAFF_STATUS_CHANGED' WHERE "action" = 'STAFF_STATUS_UPDATED';
UPDATE "security_audit_logs" SET "action" = 'STAFF_ACCOUNT_LINKED' WHERE "action" = 'STAFF_USER_LINKED';
UPDATE "security_audit_logs" SET "action" = 'STAFF_ACCOUNT_UNLINKED' WHERE "action" = 'STAFF_USER_UNLINKED';

-- Convert column back to AuditAction enum
ALTER TABLE "security_audit_logs" ALTER COLUMN "action" TYPE "AuditAction" USING ("action"::"AuditAction");

-- Step 3: Correct Tenant Hard-Delete Retention on StaffProfile:
-- Drop existing CASCADE foreign key and replace with RESTRICT
ALTER TABLE "staff_profiles" DROP CONSTRAINT "staff_profiles_tenantId_fkey";
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
