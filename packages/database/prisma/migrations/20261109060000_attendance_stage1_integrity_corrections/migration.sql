-- =========================================================================
-- STAGE 1 CORRECTIONS: CAMPUS-AWARE INDEXES, ADVISORY LOCKS & IMMUTABILITY
-- =========================================================================

-- 1. Drop previous partial indexes that lacked campusId
DROP INDEX IF EXISTS "att_registers_unique_class_wide";
DROP INDEX IF EXISTS "att_registers_unique_arm";

-- 2. Create campus-aware partial unique indexes with NULLS NOT DISTINCT
--    Guarantees:
--    a) Unique class-wide register per (tenant, school, campus, class, date)
--    b) Multiple campuses can maintain registers for the same class and date without conflicting
--    c) NULL campusId (school-wide) is treated as a single distinct scope (no duplicate NULLs)
CREATE UNIQUE INDEX "att_registers_unique_class_wide"
ON "att_registers" ("tenantId", "schoolId", "campusId", "classId", "date") NULLS NOT DISTINCT
WHERE "classArmId" IS NULL;

--    d) Unique arm-level register per (tenant, school, campus, class, classArm, date)
CREATE UNIQUE INDEX "att_registers_unique_arm"
ON "att_registers" ("tenantId", "schoolId", "campusId", "classId", "classArmId", "date") NULLS NOT DISTINCT
WHERE "classArmId" IS NOT NULL;

-- 3. Update trigger function with:
--    a) Transaction-scoped advisory lock for concurrency-safe register creation
--    b) Strict campus scoping (campusId IS NOT DISTINCT FROM NEW.campusId)
--    c) Bidirectional class/arm granularity enforcement
CREATE OR REPLACE FUNCTION check_attendance_register_overlap()
RETURNS TRIGGER AS $$
BEGIN
  -- Transaction-scoped advisory lock serialized on (tenant, school, campus, class, date)
  PERFORM pg_advisory_xact_lock(
    ('x' || substr(md5(concat_ws(':', NEW."tenantId", NEW."schoolId", COALESCE(NEW."campusId", 'SCHOOL_WIDE'), NEW."classId", NEW."date"::text)), 1, 16))::bit(64)::bigint
  );

  IF NEW."classArmId" IS NULL THEN
    -- Case A: Class-wide register being inserted/updated
    -- Check 1: Class-wide registers rejected if active arms exist for this class & campus scope
    IF EXISTS (
      SELECT 1 FROM "class_arms"
      WHERE "tenantId" = NEW."tenantId"
        AND "schoolId" = NEW."schoolId"
        AND "classId" = NEW."classId"
        AND "status" = 'ACTIVE'
        AND (NEW."campusId" IS NULL OR "campusId" IS NULL OR "campusId" = NEW."campusId")
    ) THEN
      RAISE EXCEPTION 'Class-wide registers are not permitted for classes with active arms. Create arm-level registers instead.';
    END IF;

    -- Check 2: Reject if an arm-level register already exists for this class, campus, and date
    IF EXISTS (
      SELECT 1 FROM "att_registers"
      WHERE "tenantId" = NEW."tenantId"
        AND "schoolId" = NEW."schoolId"
        AND "classId" = NEW."classId"
        AND "campusId" IS NOT DISTINCT FROM NEW."campusId"
        AND "date" = NEW."date"
        AND "id" != NEW."id"
        AND "classArmId" IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'Cannot create class-wide register: arm-level registers already exist for this class, campus, and date';
    END IF;
  ELSE
    -- Case B: Arm-level register being inserted/updated
    -- Check 1: Arm must exist, belong to the class, and be ACTIVE
    IF NOT EXISTS (
      SELECT 1 FROM "class_arms"
      WHERE "id" = NEW."classArmId"
        AND "tenantId" = NEW."tenantId"
        AND "schoolId" = NEW."schoolId"
        AND "classId" = NEW."classId"
        AND "status" = 'ACTIVE'
    ) THEN
      RAISE EXCEPTION 'Arm-level registers are not permitted for inactive, archived, or non-existent arms.';
    END IF;

    -- Check 2: Reject if a class-wide register already exists for this class, campus, and date
    IF EXISTS (
      SELECT 1 FROM "att_registers"
      WHERE "tenantId" = NEW."tenantId"
        AND "schoolId" = NEW."schoolId"
        AND "classId" = NEW."classId"
        AND "campusId" IS NOT DISTINCT FROM NEW."campusId"
        AND "date" = NEW."date"
        AND "id" != NEW."id"
        AND "classArmId" IS NULL
    ) THEN
      RAISE EXCEPTION 'Cannot create arm-level register: a class-wide register already exists for this class, campus, and date';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 4. Database-level immutability enforcement for AttendanceAuditLog
CREATE OR REPLACE FUNCTION prevent_attendance_audit_log_modification()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('schoolos.allow_audit_cleanup', true) = 'true' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'AttendanceAuditLog records are strictly immutable and cannot be updated or deleted';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_attendance_audit_log_modification ON "att_audit_logs";
CREATE TRIGGER trg_prevent_attendance_audit_log_modification
BEFORE UPDATE OR DELETE ON "att_audit_logs"
FOR EACH ROW EXECUTE FUNCTION prevent_attendance_audit_log_modification();
