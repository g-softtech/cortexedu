-- CreateTable
CREATE TABLE "scheduler_leases" (
    "job_name" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "scheduler_leases_pkey" PRIMARY KEY ("job_name")
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'schoolos_schema_owner') THEN
    ALTER TABLE "scheduler_leases" OWNER TO schoolos_schema_owner;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'schoolos') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "scheduler_leases" TO schoolos;
  END IF;
END $$;
