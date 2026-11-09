-- =========================================================================
-- STAGE 1 ADVANCED INTEGRITY CORRECTIONS:
-- 1. Unconditional audit-log immutability (removed bypass setting)
-- 2. ClassArm structural coordination trigger & dual advisory locks
-- 3. Enrollment context integrity verification trigger on att_records
-- =========================================================================

-- 1. Unconditional audit-log immutability (no bypass backdoors)
CREATE OR REPLACE FUNCTION prevent_attendance_audit_log_modification()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'AUDIT_LOG_IMMUTABLE: AttendanceAuditLog records are strictly immutable and cannot be updated or deleted';
END;
$$ LANGUAGE plpgsql;

-- 2. ClassArm structural coordination trigger
-- Serializes class arm modifications (creation, status update, deletion) with register creation
CREATE OR REPLACE FUNCTION coordinate_class_arm_structural_change()
RETURNS TRIGGER AS $$
DECLARE
  v_tenant_id TEXT;
  v_school_id TEXT;
  v_class_id TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_tenant_id := OLD."tenantId";
    v_school_id := OLD."schoolId";
    v_class_id := OLD."classId";
  ELSE
    v_tenant_id := NEW."tenantId";
    v_school_id := NEW."schoolId";
    v_class_id := NEW."classId";
  END IF;

  -- Acquire class-level transaction advisory lock
  PERFORM pg_advisory_xact_lock(
    ('x' || substr(md5(concat_ws(':', v_tenant_id, v_school_id, v_class_id)), 1, 16))::bit(64)::bigint
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_coordinate_class_arm_structural_change ON "class_arms";
CREATE TRIGGER trg_coordinate_class_arm_structural_change
BEFORE INSERT OR UPDATE OR DELETE ON "class_arms"
FOR EACH ROW EXECUTE FUNCTION coordinate_class_arm_structural_change();

-- 3. Update check_attendance_register_overlap with dual-level advisory locks
CREATE OR REPLACE FUNCTION check_attendance_register_overlap()
RETURNS TRIGGER AS $$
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
      RAISE EXCEPTION 'ACTIVE_ARMS_EXIST_USE_ARM_REGISTER: Class has active arms; registers must be created at arm level';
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
      IF NOT EXISTS (
        SELECT 1 FROM "class_arms"
        WHERE "tenantId" = NEW."tenantId"
          AND "schoolId" = NEW."schoolId"
          AND "classId" = NEW."classId"
          AND "status" = 'ACTIVE'
      ) THEN
        RAISE EXCEPTION 'NO_ACTIVE_ARMS_USE_CLASS_REGISTER: Class has no active arms; register must be class-wide';
      ELSE
        RAISE EXCEPTION 'ARM_INACTIVE: Specified arm is archived, inactive, or belongs to another class';
      END IF;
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
      RAISE EXCEPTION 'CROSS_GRANULARITY_REGISTER_EXISTS: Cannot create arm-level register: a class-wide register already exists for this class, campus, and date';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 4. Enrollment context verification trigger on att_records
CREATE OR REPLACE FUNCTION check_attendance_record_context()
RETURNS TRIGGER AS $$
DECLARE
  v_reg RECORD;
  v_enr RECORD;
BEGIN
  -- 1. Fetch register context
  SELECT "academicYearId", "classId", "classArmId", "campusId", "date"
  INTO v_reg
  FROM "att_registers"
  WHERE "id" = NEW."registerId";

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RECORD_REGISTER_NOT_FOUND: Referenced register does not exist';
  END IF;

  -- 2. Fetch enrollment context
  SELECT "academicYearId", "classId", "classArmId", "campusId", "enrollmentDate", "exitDate", "status"
  INTO v_enr
  FROM "student_enrollments"
  WHERE "id" = NEW."enrollmentId";

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RECORD_ENROLLMENT_NOT_FOUND: Referenced enrollment does not exist';
  END IF;

  -- 3. Academic Year alignment
  IF v_enr."academicYearId" != v_reg."academicYearId" THEN
    RAISE EXCEPTION 'ENROLLMENT_ACADEMIC_YEAR_MISMATCH: Student enrollment academic year does not match register academic year';
  END IF;

  -- 4. Class alignment
  IF v_enr."classId" != v_reg."classId" THEN
    RAISE EXCEPTION 'ENROLLMENT_CLASS_MISMATCH: Student enrollment class does not match register class';
  END IF;

  -- 5. Arm alignment (if register is arm-level, enrollment must belong to that arm)
  IF v_reg."classArmId" IS NOT NULL AND (v_enr."classArmId" IS NULL OR v_enr."classArmId" != v_reg."classArmId") THEN
    RAISE EXCEPTION 'ENROLLMENT_ARM_MISMATCH: Student enrollment arm does not match arm-level register';
  END IF;

  -- 6. Campus alignment (if register is campus-specific, enrollment must belong to that campus)
  IF v_reg."campusId" IS NOT NULL AND v_enr."campusId" != v_reg."campusId" THEN
    RAISE EXCEPTION 'ENROLLMENT_CAMPUS_MISMATCH: Student enrollment campus does not match register campus';
  END IF;

  -- 7. Effective date validation: enrollment must have started on or before register date
  IF v_enr."enrollmentDate"::date > v_reg."date"::date THEN
    RAISE EXCEPTION 'ENROLLMENT_DATE_FUTURE: Student enrollment date is after register attendance date';
  END IF;

  -- 8. If student exited/withdrew/transferred before register date, reject
  IF v_enr."exitDate" IS NOT NULL AND v_enr."exitDate"::date < v_reg."date"::date THEN
    RAISE EXCEPTION 'ENROLLMENT_EXITED_BEFORE_DATE: Student exited prior to register attendance date';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_check_attendance_record_context ON "att_records";
CREATE TRIGGER trg_check_attendance_record_context
BEFORE INSERT OR UPDATE ON "att_records"
FOR EACH ROW EXECUTE FUNCTION check_attendance_record_context();
