-- Safe deletion SECURITY DEFINER functions for unused Academic Years and Academic Terms
-- Keeps academic_years and academic_terms at Tier 2 (no direct DELETE privilege for runtime role schoolos).

CREATE OR REPLACE FUNCTION public.fn_delete_unused_academic_year(
  p_tenant_id TEXT,
  p_school_id TEXT,
  p_year_id TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_is_current BOOLEAN;
  v_cnt BIGINT;
  v_blockers TEXT[] := ARRAY[]::TEXT[];
BEGIN
  SELECT y."isCurrent"
    INTO v_is_current
    FROM public.academic_years y
   WHERE y."id" = p_year_id
     AND y."tenantId" = p_tenant_id
     AND y."schoolId" = p_school_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 'NOT_FOUND';
  END IF;

  IF v_is_current THEN
    RETURN 'CURRENT_ACTIVE';
  END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.academic_terms WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'academic terms (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.student_enrollments WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'student enrollments (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.teacher_subject_assignments WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'teacher assignments (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.class_subject_offerings WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'curriculum offerings (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.acd_academic_grading_configs WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'grading configurations (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.acd_assessment_components WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'assessment components (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.acd_subject_results WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'subject results (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.acd_gradebook_submissions WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'gradebook submissions (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.acd_cbt_exams WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'CBT exams (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.student_report_card_comments WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'report card comments (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.att_registers WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'attendance registers (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.att_report_card_snapshots WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'attendance snapshots (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.fin_accounting_periods WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'accounting periods (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.fin_fee_structures WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'fee structures (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.fin_billing_runs WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'billing runs (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.fin_invoices WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'invoices (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.acd_homework_assignments WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'homework assignments (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.bell_schedules WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'bell schedules (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.timetable_schedules WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'timetable schedules (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.timetable_entries WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicYearId" = p_year_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'timetable entries (' || v_cnt || ')'); END IF;

  IF cardinality(v_blockers) > 0 THEN
    RETURN 'CONFLICT:' || pg_catalog.array_to_string(v_blockers, ', ');
  END IF;

  DELETE FROM public.academic_years
   WHERE "id" = p_year_id
     AND "tenantId" = p_tenant_id
     AND "schoolId" = p_school_id;

  RETURN 'DELETED';
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_delete_unused_academic_term(
  p_tenant_id TEXT,
  p_school_id TEXT,
  p_term_id TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $function$
DECLARE
  v_is_current BOOLEAN;
  v_cnt BIGINT;
  v_blockers TEXT[] := ARRAY[]::TEXT[];
BEGIN
  SELECT t."isCurrent"
    INTO v_is_current
    FROM public.academic_terms t
   WHERE t."id" = p_term_id
     AND t."tenantId" = p_tenant_id
     AND t."schoolId" = p_school_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RETURN 'NOT_FOUND';
  END IF;

  IF v_is_current THEN
    RETURN 'CURRENT_ACTIVE';
  END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.acd_academic_grading_configs WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "termId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'grading configurations (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.acd_assessment_components WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "termId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'assessment components (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.acd_subject_results WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "termId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'subject results (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.acd_gradebook_submissions WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "termId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'gradebook submissions (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.acd_cbt_exams WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "termId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'CBT exams (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.student_report_card_comments WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "termId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'report card comments (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.att_registers WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "termId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'attendance registers (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.att_report_card_snapshots WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "termId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'attendance snapshots (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.fin_fee_structures WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "termId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'fee structures (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.fin_billing_runs WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "termId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'billing runs (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.fin_invoices WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "termId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'invoices (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.fin_platform_fee_assessments WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicTermId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'platform fee assessments (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.fin_platform_fee_statements WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicTermId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'platform fee statements (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.acd_homework_assignments WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "termId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'homework assignments (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.timetable_schedules WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicTermId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'timetable schedules (' || v_cnt || ')'); END IF;

  SELECT COUNT(*) INTO v_cnt FROM public.timetable_entries WHERE "tenantId" = p_tenant_id AND "schoolId" = p_school_id AND "academicTermId" = p_term_id;
  IF v_cnt > 0 THEN v_blockers := array_append(v_blockers, 'timetable entries (' || v_cnt || ')'); END IF;

  IF cardinality(v_blockers) > 0 THEN
    RETURN 'CONFLICT:' || pg_catalog.array_to_string(v_blockers, ', ');
  END IF;

  DELETE FROM public.academic_terms
   WHERE "id" = p_term_id
     AND "tenantId" = p_tenant_id
     AND "schoolId" = p_school_id;

  RETURN 'DELETED';
END;
$function$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'schoolos_schema_owner') THEN
    ALTER FUNCTION public.fn_delete_unused_academic_year(TEXT, TEXT, TEXT) OWNER TO schoolos_schema_owner;
    ALTER FUNCTION public.fn_delete_unused_academic_term(TEXT, TEXT, TEXT) OWNER TO schoolos_schema_owner;
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.fn_delete_unused_academic_year(TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.fn_delete_unused_academic_term(TEXT, TEXT, TEXT) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'schoolos') THEN
    GRANT EXECUTE ON FUNCTION public.fn_delete_unused_academic_year(TEXT, TEXT, TEXT) TO schoolos;
    GRANT EXECUTE ON FUNCTION public.fn_delete_unused_academic_term(TEXT, TEXT, TEXT) TO schoolos;
  END IF;
END $$;
