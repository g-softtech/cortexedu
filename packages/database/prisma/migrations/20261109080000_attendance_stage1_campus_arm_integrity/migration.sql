-- =========================================================================
-- STAGE 1 FINAL CAMPUS & ARM INTEGRITY:
-- 1. Enforces register-to-class-arm campus consistency
-- 2. Makes active-arm checks consistently campus-aware in both branches
-- =========================================================================

CREATE OR REPLACE FUNCTION check_attendance_register_overlap()
RETURNS TRIGGER AS $$
DECLARE
  v_arm RECORD;
BEGIN
  -- 1. Class-level advisory lock (serializes with structural class_arm changes)
  PERFORM pg_advisory_xact_lock(
    ('x' || substr(md5(concat_ws(':', NEW."tenantId", NEW."schoolId", NEW."classId")), 1, 16))::bit(64)::bigint
  );

  -- 2. Cohort-date transaction advisory lock (serializes concurrent register insertions)
  PERFORM pg_advisory_xact_lock(
    ('x' || substr(md5(concat_ws(':', NEW."tenantId", NEW."schoolId", COALESCE(NEW."campusId", 'SCHOOL_WIDE'), NEW."classId", NEW."date"::text)), 1, 16))::bit(64)::bigint
  );

  IF NEW."classArmId" IS NULL THEN
    -- =======================================================================
    -- Case A: Class-wide register being inserted/updated
    -- =======================================================================
    -- Check 1: Consistent campus-aware active arm check
    -- If register is campus-specific, check if active arms exist for that campus (or school-wide arms)
    -- If register is school-wide, check if ANY active arm exists in the class
    IF EXISTS (
      SELECT 1 FROM "class_arms"
      WHERE "tenantId" = NEW."tenantId"
        AND "schoolId" = NEW."schoolId"
        AND "classId" = NEW."classId"
        AND "status" = 'ACTIVE'
        AND (NEW."campusId" IS NULL OR "campusId" = NEW."campusId" OR "campusId" IS NULL)
    ) THEN
      RAISE EXCEPTION 'ACTIVE_ARMS_EXIST_USE_ARM_REGISTER: Class has active arms for this campus scope; registers must be created at arm level';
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
      RAISE EXCEPTION 'CROSS_GRANULARITY_REGISTER_EXISTS: Cannot create class-wide register: arm-level registers already exist for this class, campus, and date';
    END IF;
  ELSE
    -- =======================================================================
    -- Case B: Arm-level register being inserted/updated
    -- =======================================================================
    -- Check 1: Fetch arm metadata and verify it exists and belongs to the class
    SELECT "id", "campusId", "status"
    INTO v_arm
    FROM "class_arms"
    WHERE "id" = NEW."classArmId"
      AND "tenantId" = NEW."tenantId"
      AND "schoolId" = NEW."schoolId"
      AND "classId" = NEW."classId";

    IF NOT FOUND THEN
      -- Determine whether the class has any arms at all or if the arm belongs elsewhere
      IF NOT EXISTS (
        SELECT 1 FROM "class_arms"
        WHERE "tenantId" = NEW."tenantId"
          AND "schoolId" = NEW."schoolId"
          AND "classId" = NEW."classId"
          AND "status" = 'ACTIVE'
          AND (NEW."campusId" IS NULL OR "campusId" = NEW."campusId" OR "campusId" IS NULL)
      ) THEN
        RAISE EXCEPTION 'NO_ACTIVE_ARMS_USE_CLASS_REGISTER: Class has no active arms for this campus scope; register must be class-wide';
      ELSE
        RAISE EXCEPTION 'ARM_NOT_FOUND: Specified arm does not exist or does not belong to this class';
      END IF;
    END IF;

    -- Check 2: Arm must be ACTIVE
    IF v_arm."status" != 'ACTIVE' THEN
      RAISE EXCEPTION 'ARM_INACTIVE: Specified arm is archived or inactive';
    END IF;

    -- Check 3: Campus consistency between register and class arm
    IF NEW."campusId" IS NOT NULL THEN
      -- Campus-specific register: arm must belong to that campus, or be school-wide (NULL campusId)
      IF v_arm."campusId" IS NOT NULL AND v_arm."campusId" != NEW."campusId" THEN
        RAISE EXCEPTION 'ARM_CAMPUS_MISMATCH: Arm belongs to campus % but register is for campus %', v_arm."campusId", NEW."campusId";
      END IF;
    ELSE
      -- School-wide register: cannot reference a campus-specific arm
      IF v_arm."campusId" IS NOT NULL THEN
        RAISE EXCEPTION 'CAMPUS_ARM_IN_SCHOOLWIDE_REGISTER_PROHIBITED: Cannot use campus-specific arm in a school-wide register';
      END IF;
    END IF;

    -- Check 4: Reject if a class-wide register already exists for this class, campus, and date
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
      RAISE EXCEPTION 'CROSS_GRANULARITY_REGISTER_EXISTS: Cannot create arm-level register: a class-wide register already exists for this class, campus, and date';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
