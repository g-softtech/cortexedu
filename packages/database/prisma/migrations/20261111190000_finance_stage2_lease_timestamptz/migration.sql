-- =====================================================================
-- SchoolOS v2 — Finance Vertical Stage 2 Phase 2A
-- Forward Migration: 20261111190000_finance_stage2_lease_timestamptz
-- Purpose: Convert worker lease/heartbeat and run execution timestamps
--          from TIMESTAMP WITHOUT TIME ZONE to TIMESTAMPTZ(3) to guarantee
--          universal timezone invariance across PostgreSQL session timezones.
-- =====================================================================

ALTER TABLE "fin_billing_runs" 
  ALTER COLUMN "leaseExpiresAt" TYPE TIMESTAMPTZ(3) USING "leaseExpiresAt" AT TIME ZONE 'UTC',
  ALTER COLUMN "heartbeatAt" TYPE TIMESTAMPTZ(3) USING "heartbeatAt" AT TIME ZONE 'UTC',
  ALTER COLUMN "startedAt" TYPE TIMESTAMPTZ(3) USING "startedAt" AT TIME ZONE 'UTC',
  ALTER COLUMN "completedAt" TYPE TIMESTAMPTZ(3) USING "completedAt" AT TIME ZONE 'UTC';
