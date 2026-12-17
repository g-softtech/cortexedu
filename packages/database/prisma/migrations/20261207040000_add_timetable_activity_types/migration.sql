-- CreateTable
CREATE TABLE IF NOT EXISTS "public"."timetable_activity_types" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "baseSlotType" "PeriodSlotType" NOT NULL DEFAULT 'HOMEROOM',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "timetable_activity_types_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "timetable_activity_types_tenantId_schoolId_id_key" UNIQUE ("tenantId", "schoolId", "id"),
    CONSTRAINT "timetable_activity_types_tenantId_schoolId_name_key" UNIQUE ("tenantId", "schoolId", "name"),
    CONSTRAINT "timetable_activity_types_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "public"."tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "timetable_activity_types_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "public"."schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "timetable_activity_types_tenantId_idx" ON "public"."timetable_activity_types"("tenantId");
CREATE INDEX IF NOT EXISTS "timetable_activity_types_schoolId_idx" ON "public"."timetable_activity_types"("schoolId");
CREATE INDEX IF NOT EXISTS "timetable_activity_types_tenantId_schoolId_isActive_idx" ON "public"."timetable_activity_types"("tenantId", "schoolId", "isActive");

-- Runtime Privileges for least-privilege app role
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'schoolos') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE "public"."timetable_activity_types" TO "schoolos";
  END IF;
END $$;

-- AlterTable
ALTER TABLE "public"."timetable_period_slots" ADD COLUMN IF NOT EXISTS "activityTypeId" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "timetable_period_slots_tenantId_schoolId_activityTypeId_idx" ON "public"."timetable_period_slots"("tenantId", "schoolId", "activityTypeId");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "public"."timetable_period_slots"
    ADD CONSTRAINT "timetable_period_slots_tenantId_schoolId_activityTypeId_fkey"
    FOREIGN KEY ("tenantId", "schoolId", "activityTypeId")
    REFERENCES "public"."timetable_activity_types"("tenantId", "schoolId", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
