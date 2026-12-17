-- Phase 1: Platform Super Admin School Provisioning & Initial School Admin Activation

-- 1. Extend AuditAction enum
ALTER TYPE "public"."AuditAction" ADD VALUE IF NOT EXISTS 'SCHOOL_PROVISIONED';
ALTER TYPE "public"."AuditAction" ADD VALUE IF NOT EXISTS 'SCHOOL_ADMIN_INVITATION_CREATED';
ALTER TYPE "public"."AuditAction" ADD VALUE IF NOT EXISTS 'SCHOOL_ADMIN_INVITATION_DELIVERY';
ALTER TYPE "public"."AuditAction" ADD VALUE IF NOT EXISTS 'SCHOOL_ADMIN_ACTIVATED';

-- 2. Extend PortalTargetType enum
ALTER TYPE "public"."PortalTargetType" ADD VALUE IF NOT EXISTS 'SCHOOL_ADMIN';

-- 3. Create InvitationDeliveryStatus enum
DO $$ BEGIN
  CREATE TYPE "public"."InvitationDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED', 'MANUAL_ONLY');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 4. Create PlatformProvisioningStatus enum
DO $$ BEGIN
  CREATE TYPE "public"."PlatformProvisioningStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED', 'FAILED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 5. Add mutable delivery tracking columns to portal_invitations
ALTER TABLE "public"."portal_invitations"
  ADD COLUMN IF NOT EXISTS "deliveryStatus" "public"."InvitationDeliveryStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS "deliveryAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "lastDeliveryAttemptAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lastDeliveryError" TEXT,
  ADD COLUMN IF NOT EXISTS "deliveryProvider" TEXT,
  ADD COLUMN IF NOT EXISTS "providerMessageId" TEXT;

-- 6. Create platform_provisioning_requests idempotency & lifecycle table
CREATE TABLE IF NOT EXISTS "public"."platform_provisioning_requests" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "status" "public"."PlatformProvisioningStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "tenantId" TEXT,
    "schoolId" TEXT,
    "campusId" TEXT,
    "adminUserId" TEXT,
    "invitationId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_provisioning_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "platform_provisioning_requests_idempotencyKey_key" UNIQUE ("idempotencyKey")
);

CREATE INDEX IF NOT EXISTS "platform_provisioning_requests_schoolId_idx" ON "public"."platform_provisioning_requests"("schoolId");
CREATE INDEX IF NOT EXISTS "platform_provisioning_requests_status_idx" ON "public"."platform_provisioning_requests"("status");

-- 7. Runtime Privileges for least-privilege app role (Tier 2: SELECT, INSERT, UPDATE)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'schoolos') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE "public"."platform_provisioning_requests" TO "schoolos";
  END IF;
END $$;
