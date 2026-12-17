-- Phase B: Super Admin Support Access Mode & Append-Only Audit Foundation

CREATE TYPE "SupportAccessStatus" AS ENUM ('ACTIVE', 'ENDED', 'REVOKED', 'EXPIRED', 'SUPERSEDED');
CREATE TYPE "SupportAccessMode" AS ENUM ('READ_ONLY');
CREATE TYPE "SupportAccessAuditEventType" AS ENUM (
  'SUPPORT_ACCESS_STARTED',
  'SUPPORT_ACCESS_ENDED',
  'SUPPORT_ACCESS_REVOKED',
  'SUPPORT_ACCESS_EXPIRED',
  'SUPPORT_ACCESS_SUPERSEDED',
  'SUPPORT_ACCESS_SENSITIVE_READ',
  'SUPPORT_ACCESS_WRITE_BLOCKED'
);

CREATE TABLE "support_access_sessions" (
  "id" TEXT NOT NULL,
  "operatorUserId" TEXT,
  "tenantId" TEXT,
  "schoolId" TEXT,
  "revokedByUserId" TEXT,
  "operatorEmailSnapshot" TEXT NOT NULL,
  "operatorNameSnapshot" TEXT NOT NULL,
  "tenantNameSnapshot" TEXT NOT NULL,
  "schoolNameSnapshot" TEXT NOT NULL,
  "schoolCodeSnapshot" TEXT NOT NULL,
  "revokedByEmailSnapshot" TEXT,
  "reason" TEXT NOT NULL,
  "accessMode" "SupportAccessMode" NOT NULL DEFAULT 'READ_ONLY',
  "status" "SupportAccessStatus" NOT NULL DEFAULT 'ACTIVE',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "endedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "ipAddress" TEXT,
  "userAgent" TEXT,

  CONSTRAINT "support_access_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "support_access_audit_logs" (
  "id" TEXT NOT NULL,
  "sessionId" TEXT,
  "operatorUserId" TEXT,
  "tenantId" TEXT,
  "schoolId" TEXT,
  "eventType" "SupportAccessAuditEventType" NOT NULL,
  "resource" TEXT NOT NULL,
  "httpMethod" TEXT,
  "reasonSnapshot" TEXT,
  "operatorEmailSnapshot" TEXT,
  "schoolNameSnapshot" TEXT,
  "schoolCodeSnapshot" TEXT,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "support_access_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "support_access_sessions_operatorUserId_status_idx" ON "support_access_sessions"("operatorUserId", "status");
CREATE INDEX "support_access_sessions_schoolId_status_idx" ON "support_access_sessions"("schoolId", "status");
CREATE INDEX "support_access_sessions_expiresAt_idx" ON "support_access_sessions"("expiresAt");

-- Enforce at most one ACTIVE support session per operator at the database level
CREATE UNIQUE INDEX "uq_support_access_one_active_per_operator"
  ON "support_access_sessions"("operatorUserId")
  WHERE "status" = 'ACTIVE';

CREATE INDEX "support_access_audit_logs_sessionId_idx" ON "support_access_audit_logs"("sessionId");
CREATE INDEX "support_access_audit_logs_operatorUserId_idx" ON "support_access_audit_logs"("operatorUserId");
CREATE INDEX "support_access_audit_logs_schoolId_idx" ON "support_access_audit_logs"("schoolId");
CREATE INDEX "support_access_audit_logs_eventType_idx" ON "support_access_audit_logs"("eventType");
CREATE INDEX "support_access_audit_logs_createdAt_idx" ON "support_access_audit_logs"("createdAt");

ALTER TABLE "support_access_sessions"
  ADD CONSTRAINT "support_access_sessions_operatorUserId_fkey"
  FOREIGN KEY ("operatorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "support_access_sessions"
  ADD CONSTRAINT "support_access_sessions_revokedByUserId_fkey"
  FOREIGN KEY ("revokedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "support_access_sessions"
  ADD CONSTRAINT "support_access_sessions_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "support_access_sessions"
  ADD CONSTRAINT "support_access_sessions_tenantId_schoolId_fkey"
  FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "support_access_audit_logs"
  ADD CONSTRAINT "support_access_audit_logs_sessionId_fkey"
  FOREIGN KEY ("sessionId") REFERENCES "support_access_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "support_access_audit_logs"
  ADD CONSTRAINT "support_access_audit_logs_operatorUserId_fkey"
  FOREIGN KEY ("operatorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "support_access_audit_logs"
  ADD CONSTRAINT "support_access_audit_logs_tenantId_fkey"
  FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "support_access_audit_logs"
  ADD CONSTRAINT "support_access_audit_logs_tenantId_schoolId_fkey"
  FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Append-only protection for support_access_audit_logs
CREATE OR REPLACE FUNCTION "fn_prevent_support_access_audit_log_mutation"()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'support_access_audit_logs is append-only; UPDATE and DELETE are prohibited';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_support_access_audit_logs_append_only"
  BEFORE UPDATE OR DELETE ON "support_access_audit_logs"
  FOR EACH ROW
  EXECUTE FUNCTION "fn_prevent_support_access_audit_log_mutation"();

-- Runtime role grants
GRANT SELECT, INSERT, UPDATE ON TABLE "support_access_sessions" TO "schoolos";
GRANT SELECT, INSERT ON TABLE "support_access_audit_logs" TO "schoolos";
REVOKE UPDATE, DELETE ON TABLE "support_access_audit_logs" FROM "schoolos";
