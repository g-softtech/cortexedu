-- =========================================================================
-- Stage 1 Remediation Migration: Timetable Security Hardening & Conflict Elimination
-- Target Database: schoolos_v2_test
-- =========================================================================

-- 1. Hardened Schedule Status Lifecycle Function (PG_CONTEXT Call Stack Diagnostic)
CREATE OR REPLACE FUNCTION public.trg_fn_enforce_schedule_status_lifecycle()
RETURNS TRIGGER AS $$
DECLARE
  v_stack TEXT;
BEGIN
  -- If neither status nor publication/archival audit timestamps are changing, allow update
  IF OLD.status = NEW.status
     AND OLD."publishedAt" IS NOT DISTINCT FROM NEW."publishedAt"
     AND OLD."publishedBy" IS NOT DISTINCT FROM NEW."publishedBy"
     AND OLD."archivedAt" IS NOT DISTINCT FROM NEW."archivedAt" THEN
    RETURN NEW;
  END IF;

  -- Non-forgeable call-stack inspection via PL/pgSQL engine execution diagnostic
  GET DIAGNOSTICS v_stack = PG_CONTEXT;

  IF v_stack NOT LIKE '%sp_publish_timetable_schedule(%' AND v_stack NOT LIKE '%sp_archive_timetable_schedule(%' THEN
    RAISE EXCEPTION 'DIRECT_STATUS_MUTATION_FORBIDDEN: Schedule publication status and lifecycle audit timestamps can only be modified via sp_publish_timetable_schedule or sp_archive_timetable_schedule.'
      USING ERRCODE = '42501';
  END IF;

  -- Legal Transition 1: DRAFT -> PUBLISHED
  IF OLD.status = 'DRAFT' AND NEW.status = 'PUBLISHED' THEN
    IF NEW."publishedAt" IS NULL THEN
      NEW."publishedAt" := clock_timestamp();
    END IF;
    RETURN NEW;
  END IF;

  -- Legal Transition 2: PUBLISHED -> ARCHIVED
  IF OLD.status = 'PUBLISHED' AND NEW.status = 'ARCHIVED' THEN
    IF NEW."archivedAt" IS NULL THEN
      NEW."archivedAt" := clock_timestamp();
    END IF;
    RETURN NEW;
  END IF;

  -- All other transitions are illegal
  RAISE EXCEPTION 'ILLEGAL_STATUS_TRANSITION: Cannot transition schedule status from % to %.', OLD.status, NEW.status
    USING ERRCODE = '22023';
END;
$$ LANGUAGE plpgsql;

-- Recreate trigger to monitor status and all lifecycle audit fields
DROP TRIGGER IF EXISTS "trg_enforce_schedule_status_lifecycle" ON public.timetable_schedules;
CREATE TRIGGER "trg_enforce_schedule_status_lifecycle"
BEFORE UPDATE OF status, "publishedAt", "publishedBy", "archivedAt" ON public.timetable_schedules
FOR EACH ROW
EXECUTE FUNCTION public.trg_fn_enforce_schedule_status_lifecycle();

-- 2. Hardened Entry Immutability on Published/Archived Schedules
CREATE OR REPLACE FUNCTION public.trg_fn_prevent_published_entry_mutation()
RETURNS TRIGGER AS $$
DECLARE
  v_parent_status "TimetableScheduleStatus";
  v_target_schedule_id TEXT;
BEGIN
  v_target_schedule_id := CASE WHEN TG_OP = 'DELETE' THEN OLD."scheduleId" ELSE NEW."scheduleId" END;

  SELECT status INTO v_parent_status
  FROM public.timetable_schedules
  WHERE id = v_target_schedule_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent timetable schedule % not found.', v_target_schedule_id
      USING ERRCODE = 'P0002';
  END IF;

  IF v_parent_status != 'DRAFT' THEN
    RAISE EXCEPTION 'IMMUTABLE_ENTRY: Cannot % entry in non-draft schedule %. Parent schedule status is %.',
      TG_OP, v_target_schedule_id, v_parent_status
      USING ERRCODE = '55000';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD."scheduleId" != NEW."scheduleId" THEN
    SELECT status INTO v_parent_status FROM public.timetable_schedules WHERE id = OLD."scheduleId";
    IF v_parent_status != 'DRAFT' THEN
      RAISE EXCEPTION 'IMMUTABLE_ENTRY: Cannot move entry from non-draft schedule %.', OLD."scheduleId"
        USING ERRCODE = '55000';
    END IF;
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql;

-- 3. Teacher Temporal Interval Overlap Constraint Trigger
CREATE OR REPLACE FUNCTION check_timetable_teacher_temporal_exclusion()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW."staffProfileId" IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM timetable_entries e
      JOIN timetable_schedules s ON e."scheduleId" = s.id
      JOIN timetable_schedules curr_s ON curr_s.id = NEW."scheduleId"
      WHERE e."tenantId" = NEW."tenantId"
        AND e."schoolId" = NEW."schoolId"
        AND e."academicTermId" = NEW."academicTermId"
        AND e."dayOfWeek" = NEW."dayOfWeek"
        AND e."staffProfileId" = NEW."staffProfileId"
        AND e.id != NEW.id
        AND (
          e."scheduleId" = NEW."scheduleId"
          OR (s.status = 'PUBLISHED' AND curr_s.status = 'PUBLISHED')
        )
        AND e."startMinute" < NEW."endMinute"
        AND e."endMinute" > NEW."startMinute"
    ) THEN
      RAISE EXCEPTION 'TEACHER_TIME_OVERLAP: Overlapping lessons detected for teacher % on % (%-% vs existing lesson)',
        NEW."staffProfileId", NEW."dayOfWeek", NEW."startMinute", NEW."endMinute"
        USING ERRCODE = '23P01';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_timetable_teacher_temporal_exclusion" ON "timetable_entries";
CREATE CONSTRAINT TRIGGER "trg_timetable_teacher_temporal_exclusion"
AFTER INSERT OR UPDATE OF "staffProfileId", "startMinute", "endMinute", "dayOfWeek" ON "timetable_entries"
DEFERRABLE INITIALLY IMMEDIATE
FOR EACH ROW
EXECUTE FUNCTION check_timetable_teacher_temporal_exclusion();

-- 4. Venue Temporal Interval Overlap Constraint Trigger
CREATE OR REPLACE FUNCTION check_timetable_venue_temporal_exclusion()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW."venueId" IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
      FROM timetable_entries e
      JOIN timetable_schedules s ON e."scheduleId" = s.id
      JOIN timetable_schedules curr_s ON curr_s.id = NEW."scheduleId"
      WHERE e."tenantId" = NEW."tenantId"
        AND e."schoolId" = NEW."schoolId"
        AND e."academicTermId" = NEW."academicTermId"
        AND e."dayOfWeek" = NEW."dayOfWeek"
        AND e."venueId" = NEW."venueId"
        AND e.id != NEW.id
        AND (
          e."scheduleId" = NEW."scheduleId"
          OR (s.status = 'PUBLISHED' AND curr_s.status = 'PUBLISHED')
        )
        AND e."startMinute" < NEW."endMinute"
        AND e."endMinute" > NEW."startMinute"
    ) THEN
      RAISE EXCEPTION 'VENUE_TIME_OVERLAP: Overlapping lessons detected for venue % on % (%-% vs existing lesson)',
        NEW."venueId", NEW."dayOfWeek", NEW."startMinute", NEW."endMinute"
        USING ERRCODE = '23P01';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_timetable_venue_temporal_exclusion" ON "timetable_entries";
CREATE CONSTRAINT TRIGGER "trg_timetable_venue_temporal_exclusion"
AFTER INSERT OR UPDATE OF "venueId", "startMinute", "endMinute", "dayOfWeek" ON "timetable_entries"
DEFERRABLE INITIALLY IMMEDIATE
FOR EACH ROW
EXECUTE FUNCTION check_timetable_venue_temporal_exclusion();

-- 5. Venue-to-Campus Consistency Trigger
CREATE OR REPLACE FUNCTION check_timetable_entry_venue_campus_consistency()
RETURNS TRIGGER AS $$
DECLARE
  v_sched_campus_id TEXT;
  v_venue_campus_id TEXT;
BEGIN
  IF NEW."venueId" IS NOT NULL THEN
    SELECT "campusId" INTO v_sched_campus_id
    FROM public.timetable_schedules
    WHERE id = NEW."scheduleId";

    IF v_sched_campus_id IS NOT NULL THEN
      SELECT "campusId" INTO v_venue_campus_id
      FROM public.classroom_venues
      WHERE id = NEW."venueId";

      IF v_venue_campus_id IS DISTINCT FROM v_sched_campus_id THEN
        RAISE EXCEPTION 'VENUE_CAMPUS_MISMATCH: Venue % belongs to campus % but schedule % is scoped to campus %',
          NEW."venueId", v_venue_campus_id, NEW."scheduleId", v_sched_campus_id
          USING ERRCODE = '22023';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS "trg_timetable_entry_venue_campus_consistency" ON "timetable_entries";
CREATE CONSTRAINT TRIGGER "trg_timetable_entry_venue_campus_consistency"
AFTER INSERT OR UPDATE OF "venueId", "scheduleId" ON "timetable_entries"
DEFERRABLE INITIALLY IMMEDIATE
FOR EACH ROW
EXECUTE FUNCTION check_timetable_entry_venue_campus_consistency();

-- 6. Check Constraints on Clock Minutes
ALTER TABLE "timetable_period_slots" DROP CONSTRAINT IF EXISTS "chk_period_slots_minutes_valid";
ALTER TABLE "timetable_period_slots" ADD CONSTRAINT "chk_period_slots_minutes_valid"
CHECK ("startMinute" >= 0 AND "endMinute" <= 1440 AND "startMinute" < "endMinute");

ALTER TABLE "timetable_entries" DROP CONSTRAINT IF EXISTS "chk_entries_minutes_valid";
ALTER TABLE "timetable_entries" ADD CONSTRAINT "chk_entries_minutes_valid"
CHECK ("startMinute" >= 0 AND "endMinute" <= 1440 AND "startMinute" < "endMinute");

-- 7. Scope Consistency Foreign Keys
ALTER TABLE "timetable_schedules" DROP CONSTRAINT IF EXISTS "timetable_schedules_tenantId_schoolId_academicYearId_academicTermId_fkey";
ALTER TABLE "timetable_schedules" ADD CONSTRAINT "timetable_schedules_tenantId_schoolId_academicYearId_academicTermId_fkey"
FOREIGN KEY ("tenantId", "schoolId", "academicYearId", "academicTermId")
REFERENCES "academic_terms"("tenantId", "schoolId", "academicYearId", "id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "timetable_entries" DROP CONSTRAINT IF EXISTS "timetable_entries_tenantId_schoolId_academicYearId_academicTermId_fkey";
ALTER TABLE "timetable_entries" ADD CONSTRAINT "timetable_entries_tenantId_schoolId_academicYearId_academicTermId_fkey"
FOREIGN KEY ("tenantId", "schoolId", "academicYearId", "academicTermId")
REFERENCES "academic_terms"("tenantId", "schoolId", "academicYearId", "id")
ON DELETE RESTRICT ON UPDATE CASCADE;

-- 8. Clean Procedures without session GUC dependency
CREATE OR REPLACE PROCEDURE public.sp_publish_timetable_schedule(
  p_tenant_id TEXT,
  p_school_id TEXT,
  p_academic_term_id TEXT,
  p_candidate_id TEXT,
  p_user_id TEXT,
  p_expected_predecessor_id TEXT DEFAULT NULL
)
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_candidate_status "TimetableScheduleStatus";
  v_candidate_campus_id TEXT;
  v_candidate_year_id TEXT;
  v_predecessor_id TEXT;
  v_user_campus_id TEXT;
  v_is_unrestricted_admin BOOLEAN := FALSE;
BEGIN
  -- =========================================================================
  -- 1. AUTHORIZATION CHECK: Caller Identity & Permissions Boundary
  -- =========================================================================
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHORIZATION_FAILURE: Caller user ID must not be null.'
      USING ERRCODE = '42501';
  END IF;

  -- 1.1 Verify caller exists and is ACTIVE in users
  PERFORM 1 FROM public.users
  WHERE id = p_user_id AND "isActive" = TRUE AND "isSuspended" = FALSE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'AUTHORIZATION_FAILURE: Caller user % does not exist, is inactive, or is suspended.', p_user_id
      USING ERRCODE = '42501';
  END IF;

  -- 1.2 Verify caller has an ACTIVE tenant membership
  PERFORM 1 FROM public.tenant_memberships
  WHERE "userId" = p_user_id AND "tenantId" = p_tenant_id AND status = 'ACTIVE';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'AUTHORIZATION_FAILURE: Caller user % is not an active member of tenant %.', p_user_id, p_tenant_id
      USING ERRCODE = '42501';
  END IF;

  -- 1.3 Determine if caller possesses Unrestricted Authority (Platform Super Admin or Tenant Admin)
  SELECT TRUE INTO v_is_unrestricted_admin
  FROM public.users u
  WHERE u.id = p_user_id AND u."platformRole" = 'SUPER_ADMIN'
  UNION
  SELECT TRUE
  FROM public.tenant_memberships tm
  JOIN public.member_role_assignments mra ON mra."membershipId" = tm.id
  JOIN public.roles r ON r.id = mra."roleId"
  WHERE tm."userId" = p_user_id
    AND tm."tenantId" = p_tenant_id
    AND tm.status = 'ACTIVE'
    AND r.code = 'TENANT_ADMIN'
  LIMIT 1;

  -- 1.4 For school-level roles, verify school access and enforce campus scope boundaries
  IF NOT COALESCE(v_is_unrestricted_admin, FALSE) THEN
    -- Verify caller has active school access
    SELECT "campusId" INTO v_user_campus_id
    FROM public.user_school_access
    WHERE "userId" = p_user_id
      AND "tenantId" = p_tenant_id
      AND "schoolId" = p_school_id
      AND status = 'ACTIVE'
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'AUTHORIZATION_FAILURE: Caller user % lacks active access to school %.', p_user_id, p_school_id
        USING ERRCODE = '42501';
    END IF;

    -- Verify caller holds SCHOOL_ADMIN or SCHEDULER role
    PERFORM 1
    FROM public.tenant_memberships tm
    JOIN public.member_role_assignments mra ON mra."membershipId" = tm.id
    JOIN public.roles r ON r.id = mra."roleId"
    WHERE tm."userId" = p_user_id
      AND tm."tenantId" = p_tenant_id
      AND tm.status = 'ACTIVE'
      AND r.code IN ('SCHOOL_ADMIN', 'SCHEDULER');

    IF NOT FOUND THEN
      RAISE EXCEPTION 'AUTHORIZATION_FAILURE: Caller user % lacks administrative timetable publication authority for school %.', p_user_id, p_school_id
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- =========================================================================
  -- 2. CANDIDATE VERIFICATION: Scope, Status & Content Validation
  -- =========================================================================
  SELECT status, "campusId", "academicYearId"
  INTO v_candidate_status, v_candidate_campus_id, v_candidate_year_id
  FROM public.timetable_schedules
  WHERE id = p_candidate_id
    AND "tenantId" = p_tenant_id
    AND "schoolId" = p_school_id
    AND "academicTermId" = p_academic_term_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Candidate schedule % not found or tenant/school/term scope mismatch.', p_candidate_id
      USING ERRCODE = 'P0002';
  END IF;

  IF v_candidate_status != 'DRAFT' THEN
    RAISE EXCEPTION 'INVALID_SCHEDULE_STATUS: Only DRAFT schedules can be published. Candidate status is %.', v_candidate_status
      USING ERRCODE = '22023';
  END IF;

  -- Campus-restricted user cannot publish school-wide or for another campus
  IF NOT COALESCE(v_is_unrestricted_admin, FALSE) AND v_user_campus_id IS NOT NULL THEN
    IF v_candidate_campus_id IS NULL THEN
      RAISE EXCEPTION 'AUTHORIZATION_FAILURE: Caller is restricted to campus % and cannot publish a school-wide timetable.', v_user_campus_id
        USING ERRCODE = '42501';
    ELSIF v_user_campus_id != v_candidate_campus_id THEN
      RAISE EXCEPTION 'AUTHORIZATION_FAILURE: Caller is restricted to campus % and cannot publish for campus %.', v_user_campus_id, v_candidate_campus_id
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Verify candidate schedule is not empty
  PERFORM 1 FROM public.timetable_entries WHERE "scheduleId" = p_candidate_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CANNOT_PUBLISH_EMPTY_SCHEDULE: Candidate timetable schedule % contains zero entries.', p_candidate_id
      USING ERRCODE = '22023';
  END IF;

  -- =========================================================================
  -- 3. HIERARCHICAL LOCK ACQUISITION (L1 -> L2 -> L3 -> L4 -> L5 -> L6a -> L6b -> L6c)
  -- =========================================================================
  -- 3.1 Level 1: Scope Mutex on AcademicTerm (Strict Ascending Order)
  PERFORM 1 FROM public.academic_terms
  WHERE id = p_academic_term_id
    AND "tenantId" = p_tenant_id
    AND "schoolId" = p_school_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Academic term % not found or scope mismatch.', p_academic_term_id
      USING ERRCODE = 'P0002';
  END IF;

  -- 3.2 Discover Predecessor Published Schedule for this Exact Scope
  SELECT id INTO v_predecessor_id
  FROM public.timetable_schedules
  WHERE "academicTermId" = p_academic_term_id
    AND "tenantId" = p_tenant_id
    AND "schoolId" = p_school_id
    AND status = 'PUBLISHED'
    AND "campusId" IS NOT DISTINCT FROM v_candidate_campus_id;

  -- 3.3 Level 2: Lock Schedules in Monotonic Ascending UUID Order
  PERFORM 1 FROM public.timetable_schedules
  WHERE id IN (SELECT unnest(array_remove(ARRAY[v_predecessor_id, p_candidate_id], NULL)))
    AND "tenantId" = p_tenant_id
    AND "schoolId" = p_school_id
  ORDER BY id ASC
  FOR UPDATE;

  -- 3.3.1 Authoritative Stale-Predecessor Revalidation Under Lock
  IF p_expected_predecessor_id IS NOT NULL AND v_predecessor_id IS DISTINCT FROM p_expected_predecessor_id THEN
    RAISE EXCEPTION 'PREDECESSOR_STATE_CHANGED: Expected predecessor % does not match active published schedule %.', p_expected_predecessor_id, v_predecessor_id
      USING ERRCODE = 'P0001';
  ELSIF p_expected_predecessor_id IS NULL AND v_predecessor_id IS NOT NULL THEN
    RAISE EXCEPTION 'PREDECESSOR_STATE_CHANGED: Expected initial publication under STATE 0, but active published schedule % already exists.', v_predecessor_id
      USING ERRCODE = 'P0001';
  END IF;

  -- 3.4 Level 3: Lock Classes (Parent Cohort Mutex, sorted ascending by UUID)
  PERFORM 1 FROM public.classes
  WHERE id IN (
    SELECT DISTINCT "classId"
    FROM public.timetable_entries
    WHERE "scheduleId" = p_candidate_id
  )
  ORDER BY id ASC
  FOR SHARE;

  -- 3.5 Level 4: Lock All Assigned Staff Profiles (FOR SHARE, sorted ascending by UUID)
  PERFORM 1 FROM public.staff_profiles
  WHERE id IN (
    SELECT DISTINCT "staffProfileId"
    FROM public.timetable_entries
    WHERE "scheduleId" = p_candidate_id AND "staffProfileId" IS NOT NULL
  )
  ORDER BY id ASC
  FOR SHARE;

  -- 3.6 Level 5: Lock All Assigned Physical Venues (FOR SHARE, sorted ascending by UUID)
  PERFORM 1 FROM public.classroom_venues
  WHERE id IN (
    SELECT DISTINCT "venueId"
    FROM public.timetable_entries
    WHERE "scheduleId" = p_candidate_id AND "venueId" IS NOT NULL
  )
  ORDER BY id ASC
  FOR SHARE;

  -- 3.7 Level 6a: Lock Candidate Campus (FOR SHARE) to prevent concurrent decommissioning
  IF v_candidate_campus_id IS NOT NULL THEN
    PERFORM 1 FROM public.campuses
    WHERE id = v_candidate_campus_id AND status = 'ACTIVE'
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'CAMPUS_INACTIVE: Cannot publish schedule for inactive or decommissioned campus %.', v_candidate_campus_id
        USING ERRCODE = '22023';
    END IF;
  END IF;

  -- 3.8 Level 6b: Lock Candidate Teacher Subject Assignments (FOR SHARE, sorted ascending by UUID)
  PERFORM 1 FROM public.teacher_subject_assignments
  WHERE "academicYearId" = v_candidate_year_id
  AND id IN (
    SELECT tsa.id
    FROM public.timetable_entries e
    JOIN public.teacher_subject_assignments tsa ON tsa."staffProfileId" = e."staffProfileId"
      AND tsa."tenantId" = e."tenantId" AND tsa."schoolId" = e."schoolId"
      AND tsa."academicYearId" = e."academicYearId" AND tsa."subjectId" = e."subjectId"
      AND tsa."classId" = e."classId"
    WHERE e."scheduleId" = p_candidate_id AND e."staffProfileId" IS NOT NULL
  )
  AND status = 'ACTIVE'
  ORDER BY id ASC
  FOR SHARE;

  -- 3.9 Level 6c: Lock Candidate Staff Campus Allocations (FOR SHARE, sorted ascending by UUID)
  IF v_candidate_campus_id IS NOT NULL THEN
    PERFORM 1 FROM public.staff_campus_allocations
    WHERE "campusId" = v_candidate_campus_id
      AND "staffProfileId" IN (
        SELECT DISTINCT "staffProfileId"
        FROM public.timetable_entries
        WHERE "scheduleId" = p_candidate_id AND "staffProfileId" IS NOT NULL
      )
    ORDER BY id ASC
    FOR SHARE;
  END IF;

  -- =========================================================================
  -- 4. AUTHORITATIVE IN-PROCEDURE PRE-FLIGHT AUDITS (Under Mutex Locks)
  -- =========================================================================

  -- AUDIT 1: School-Wide versus Campus-Specific Published-Scope Exclusivity
  IF v_candidate_campus_id IS NULL THEN
    PERFORM 1 FROM public.timetable_schedules
    WHERE "academicTermId" = p_academic_term_id
      AND "tenantId" = p_tenant_id
      AND "schoolId" = p_school_id
      AND status = 'PUBLISHED'
      AND "campusId" IS NOT NULL
      AND (v_predecessor_id IS NULL OR id != v_predecessor_id);
    IF FOUND THEN
      RAISE EXCEPTION 'SCOPE_COLLISION_SCHOOL_WIDE_OVER_CAMPUS: Cannot publish school-wide timetable because campus-specific published schedules exist for this term.'
        USING ERRCODE = 'P0001';
    END IF;
  ELSE
    PERFORM 1 FROM public.timetable_schedules
    WHERE "academicTermId" = p_academic_term_id
      AND "tenantId" = p_tenant_id
      AND "schoolId" = p_school_id
      AND status = 'PUBLISHED'
      AND "campusId" IS NULL
      AND (v_predecessor_id IS NULL OR id != v_predecessor_id);
    IF FOUND THEN
      RAISE EXCEPTION 'SCOPE_COLLISION_CAMPUS_OVER_SCHOOL_WIDE: Cannot publish campus timetable because a school-wide published timetable exists for this term.'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;

  -- AUDIT 2: Period Slot Eligibility (No instructional lessons in non-teaching slots)
  PERFORM 1
  FROM public.timetable_entries e
  JOIN public.timetable_period_slots ps ON e."periodSlotId" = ps.id
  WHERE e."scheduleId" = p_candidate_id
    AND ps."slotType" IN ('BREAK', 'ASSEMBLY', 'HOMEROOM');
  IF FOUND THEN
    RAISE EXCEPTION 'INSTRUCTIONAL_SLOT_VIOLATION: Candidate schedule contains lessons scheduled during non-instructional slots (BREAK/ASSEMBLY).'
      USING ERRCODE = '22023';
  END IF;

  -- AUDIT 3: Cohort Temporal Conflicts (Class-Wide vs Arm-Specific Overlaps within Candidate)
  PERFORM 1
  FROM public.timetable_entries e1
  JOIN public.timetable_entries e2 ON e1."classId" = e2."classId"
    AND e1."dayOfWeek" = e2."dayOfWeek"
    AND e1.id != e2.id
  WHERE e1."scheduleId" = p_candidate_id
    AND e2."scheduleId" = p_candidate_id
    AND (e1."classArmId" IS NULL OR e2."classArmId" IS NULL OR e1."classArmId" = e2."classArmId")
    AND e1."startMinute" < e2."endMinute"
    AND e1."endMinute" > e2."startMinute";
  IF FOUND THEN
    RAISE EXCEPTION 'COHORT_TEMPORAL_COLLISION: Candidate schedule contains conflicting overlapping lessons for the same class/arm cohort.'
      USING ERRCODE = 'P0001';
  END IF;

  -- AUDIT 4: Teacher Clock-Time Overlaps (Within Candidate & Across Active Published Schedules)
  PERFORM 1
  FROM public.timetable_entries e1
  JOIN public.timetable_entries e2 ON e1."staffProfileId" = e2."staffProfileId"
    AND e1."dayOfWeek" = e2."dayOfWeek"
    AND e1.id != e2.id
  JOIN public.timetable_schedules s2 ON e2."scheduleId" = s2.id
  WHERE e1."scheduleId" = p_candidate_id
    AND e1."staffProfileId" IS NOT NULL
    AND (e2."scheduleId" = p_candidate_id OR (s2.status = 'PUBLISHED' AND (v_predecessor_id IS NULL OR s2.id != v_predecessor_id)))
    AND e1."startMinute" < e2."endMinute"
    AND e1."endMinute" > e2."startMinute";
  IF FOUND THEN
    RAISE EXCEPTION 'TEACHER_TIME_OVERLAP: Candidate schedule contains teacher clock-time double-bookings across published schedules.'
      USING ERRCODE = 'P0001';
  END IF;

  -- AUDIT 5: Classroom Venue Clock-Time Overlaps
  PERFORM 1
  FROM public.timetable_entries e1
  JOIN public.timetable_entries e2 ON e1."venueId" = e2."venueId"
    AND e1."dayOfWeek" = e2."dayOfWeek"
    AND e1.id != e2.id
  JOIN public.timetable_schedules s2 ON e2."scheduleId" = s2.id
  WHERE e1."scheduleId" = p_candidate_id
    AND e1."venueId" IS NOT NULL
    AND (e2."scheduleId" = p_candidate_id OR (s2.status = 'PUBLISHED' AND (v_predecessor_id IS NULL OR s2.id != v_predecessor_id)))
    AND e1."startMinute" < e2."endMinute"
    AND e1."endMinute" > e2."startMinute";
  IF FOUND THEN
    RAISE EXCEPTION 'VENUE_TIME_OVERLAP: Candidate schedule contains physical venue clock-time collisions.'
      USING ERRCODE = 'P0001';
  END IF;

  -- AUDIT 6: Staff & Venue Status and Operational Eligibility
  PERFORM 1
  FROM public.timetable_entries e
  JOIN public.staff_profiles sp ON e."staffProfileId" = sp.id
  WHERE e."scheduleId" = p_candidate_id
    AND e."staffProfileId" IS NOT NULL
    AND sp.status != 'ACTIVE';
  IF FOUND THEN
    RAISE EXCEPTION 'STAFF_INACTIVE_COLLISION: Candidate schedule assigns one or more inactive or suspended teachers.'
      USING ERRCODE = '22023';
  END IF;

  -- Assert assigned venues are AVAILABLE (applies to all schedules)
  PERFORM 1
  FROM public.timetable_entries e
  JOIN public.classroom_venues cv ON e."venueId" = cv.id
  WHERE e."scheduleId" = p_candidate_id
    AND e."venueId" IS NOT NULL
    AND cv.status != 'AVAILABLE';
  IF FOUND THEN
    RAISE EXCEPTION 'VENUE_UNAVAILABLE: Candidate schedule assigns one or more venues that are under maintenance or inactive.'
      USING ERRCODE = '22023';
  END IF;

  -- Assert assigned venues belong to candidate campus (for campus-specific schedules)
  IF v_candidate_campus_id IS NOT NULL THEN
    PERFORM 1
    FROM public.timetable_entries e
    JOIN public.classroom_venues cv ON e."venueId" = cv.id
    WHERE e."scheduleId" = p_candidate_id
      AND e."venueId" IS NOT NULL
      AND cv."campusId" != v_candidate_campus_id;
    IF FOUND THEN
      RAISE EXCEPTION 'VENUE_CAMPUS_MISMATCH: Candidate schedule assigns venues that belong to a different campus.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  -- AUDIT 7: Teacher Subject Assignment Authorization (Step 5D.2 Grounding)
  PERFORM 1
  FROM public.timetable_entries e
  LEFT JOIN public.teacher_subject_assignments tsa ON tsa."staffProfileId" = e."staffProfileId"
    AND tsa."tenantId" = e."tenantId"
    AND tsa."schoolId" = e."schoolId"
    AND tsa."academicYearId" = e."academicYearId"
    AND tsa."subjectId" = e."subjectId"
    AND tsa."classId" = e."classId"
    AND (tsa."classArmId" IS NULL OR e."classArmId" IS NULL OR tsa."classArmId" = e."classArmId")
    AND tsa.status = 'ACTIVE'
  WHERE e."scheduleId" = p_candidate_id
    AND e."staffProfileId" IS NOT NULL
    AND tsa.id IS NULL;
  IF FOUND THEN
    RAISE EXCEPTION 'UNAUTHORIZED_TEACHER_ASSIGNMENT: Candidate schedule assigns a teacher who does not hold an active TeacherSubjectAssignment for that subject and class cohort.'
      USING ERRCODE = '22023';
  END IF;

  -- AUDIT 8: Teacher Campus Stationing Alignment (Step 5C Grounding)
  IF v_candidate_campus_id IS NOT NULL THEN
    PERFORM 1
    FROM public.timetable_entries e
    LEFT JOIN public.staff_campus_allocations sca ON sca."staffProfileId" = e."staffProfileId"
      AND sca."tenantId" = e."tenantId"
      AND sca."schoolId" = e."schoolId"
      AND sca."campusId" = v_candidate_campus_id
    WHERE e."scheduleId" = p_candidate_id
      AND e."staffProfileId" IS NOT NULL
      AND sca.id IS NULL;
    IF FOUND THEN
      RAISE EXCEPTION 'STAFF_CAMPUS_MISMATCH: Candidate schedule assigns a teacher not allocated to this campus.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  -- =========================================================================
  -- 5. ATOMIC STATE TRANSITIONS
  -- =========================================================================
  -- 5.1 Archive Predecessor Schedule (if one exists for this scope)
  IF v_predecessor_id IS NOT NULL THEN
    UPDATE public.timetable_schedules
    SET status = 'ARCHIVED',
        "archivedAt" = clock_timestamp()
    WHERE id = v_predecessor_id;
  END IF;

  -- 5.2 Publish Candidate Schedule
  UPDATE public.timetable_schedules
  SET status = 'PUBLISHED',
      "publishedAt" = clock_timestamp(),
      "publishedBy" = p_user_id
  WHERE id = p_candidate_id;

END;
$$;

CREATE OR REPLACE PROCEDURE public.sp_archive_timetable_schedule(
  p_tenant_id TEXT,
  p_school_id TEXT,
  p_schedule_id TEXT,
  p_user_id TEXT
)
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_term_id TEXT;
  v_status "TimetableScheduleStatus";
  v_user_campus_id TEXT;
  v_sched_campus_id TEXT;
  v_is_unrestricted_admin BOOLEAN := FALSE;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTHORIZATION_FAILURE: Caller user ID must not be null.'
      USING ERRCODE = '42501';
  END IF;

  -- 1. Verify caller exists and is active
  PERFORM 1 FROM public.users
  WHERE id = p_user_id AND "isActive" = TRUE AND "isSuspended" = FALSE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'AUTHORIZATION_FAILURE: Caller user % does not exist or is inactive/suspended.', p_user_id
      USING ERRCODE = '42501';
  END IF;

  -- 2. Verify caller active tenant membership
  PERFORM 1 FROM public.tenant_memberships
  WHERE "userId" = p_user_id AND "tenantId" = p_tenant_id AND status = 'ACTIVE';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'AUTHORIZATION_FAILURE: Caller user % is not an active member of tenant %.', p_user_id, p_tenant_id
      USING ERRCODE = '42501';
  END IF;

  -- 3. Check unrestricted admin
  SELECT TRUE INTO v_is_unrestricted_admin
  FROM public.users u
  WHERE u.id = p_user_id AND u."platformRole" = 'SUPER_ADMIN'
  UNION
  SELECT TRUE
  FROM public.tenant_memberships tm
  JOIN public.member_role_assignments mra ON mra."membershipId" = tm.id
  JOIN public.roles r ON r.id = mra."roleId"
  WHERE tm."userId" = p_user_id
    AND tm."tenantId" = p_tenant_id
    AND tm.status = 'ACTIVE'
    AND r.code = 'TENANT_ADMIN'
  LIMIT 1;

  IF NOT COALESCE(v_is_unrestricted_admin, FALSE) THEN
    SELECT "campusId" INTO v_user_campus_id
    FROM public.user_school_access
    WHERE "userId" = p_user_id
      AND "tenantId" = p_tenant_id
      AND "schoolId" = p_school_id
      AND status = 'ACTIVE'
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'AUTHORIZATION_FAILURE: Caller user % lacks active access to school %.', p_user_id, p_school_id
        USING ERRCODE = '42501';
    END IF;

    PERFORM 1
    FROM public.tenant_memberships tm
    JOIN public.member_role_assignments mra ON mra."membershipId" = tm.id
    JOIN public.roles r ON r.id = mra."roleId"
    WHERE tm."userId" = p_user_id
      AND tm."tenantId" = p_tenant_id
      AND tm.status = 'ACTIVE'
      AND r.code IN ('SCHOOL_ADMIN', 'SCHEDULER');

    IF NOT FOUND THEN
      RAISE EXCEPTION 'AUTHORIZATION_FAILURE: Caller user % lacks administrative authority for school %.', p_user_id, p_school_id
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- 4. Find schedule
  SELECT "academicTermId", status, "campusId"
  INTO v_term_id, v_status, v_sched_campus_id
  FROM public.timetable_schedules
  WHERE id = p_schedule_id
    AND "tenantId" = p_tenant_id
    AND "schoolId" = p_school_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Schedule % not found or scope mismatch.', p_schedule_id
      USING ERRCODE = 'P0002';
  END IF;

  IF v_status != 'PUBLISHED' THEN
    RAISE EXCEPTION 'INVALID_SCHEDULE_STATUS: Only PUBLISHED schedules can be archived. Current status is %.', v_status
      USING ERRCODE = '22023';
  END IF;

  IF NOT COALESCE(v_is_unrestricted_admin, FALSE) AND v_user_campus_id IS NOT NULL THEN
    IF v_sched_campus_id IS NULL OR v_user_campus_id != v_sched_campus_id THEN
      RAISE EXCEPTION 'AUTHORIZATION_FAILURE: Caller is restricted to campus % and cannot archive schedule %.', v_user_campus_id, p_schedule_id
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- 5. Lock L1 and L2
  PERFORM 1 FROM public.academic_terms
  WHERE id = v_term_id AND "tenantId" = p_tenant_id AND "schoolId" = p_school_id
  FOR UPDATE;

  PERFORM 1 FROM public.timetable_schedules
  WHERE id = p_schedule_id
  FOR UPDATE;

  -- 6. Transition status
  UPDATE public.timetable_schedules
  SET status = 'ARCHIVED',
      "archivedAt" = clock_timestamp()
  WHERE id = p_schedule_id;
END;
$$;
