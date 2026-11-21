-- =========================================================================
-- Stage 1 Final Acceptance Migration: Adversarial PG_CONTEXT & Search-Path Hardening
-- Target Database: schoolos_v2_test
-- =========================================================================

CREATE OR REPLACE FUNCTION public.trg_fn_enforce_schedule_status_lifecycle()
RETURNS TRIGGER AS $$
DECLARE
  v_stack TEXT;
  v_is_authorized BOOLEAN := false;
  v_path TEXT;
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
  v_path := current_setting('search_path');

  -- Strict line-anchored regular expression + canonical search_path validation:
  -- 1. Must execute from canonical public schema (search_path must lead with public or pg_catalog, public)
  -- 2. Stack frame must strictly match the canonical 6-parameter public procedure signature
  --    with line anchor (^...$) preventing prefix/wrapper/overloaded function spoofing.
  IF (v_path = 'public, pg_temp' OR v_path LIKE 'public, pg_temp,%' OR v_path = 'pg_catalog, public, pg_temp') THEN
    IF regexp_like(v_stack, '^PL/pgSQL (?:function|procedure) sp_publish_timetable_schedule\(text,text,text,text,text,text\) line [0-9]+ at SQL statement$', 'n')
       OR regexp_like(v_stack, '^PL/pgSQL (?:function|procedure) sp_archive_timetable_schedule\(text,text,text,text\) line [0-9]+ at SQL statement$', 'n') THEN
      v_is_authorized := true;
    END IF;
  END IF;

  IF NOT v_is_authorized THEN
    RAISE EXCEPTION 'DIRECT_STATUS_MUTATION_FORBIDDEN: Schedule publication status and lifecycle audit timestamps can only be modified via public.sp_publish_timetable_schedule or public.sp_archive_timetable_schedule.'
      USING ERRCODE = '42501';
  END IF;

  -- Legal Transition 1: DRAFT -> PUBLISHED
  IF OLD.status = 'DRAFT' AND NEW.status = 'PUBLISHED' THEN
    IF NEW."publishedAt" IS NULL THEN
      NEW."publishedAt" := clock_timestamp();
    END IF;
    IF NEW."publishedBy" IS NULL THEN
      RAISE EXCEPTION 'INVALID_LIFECYCLE_AUDIT: publishedBy actor required.'
        USING ERRCODE = '42501';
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

-- Recreate lifecycle trigger to monitor status and all lifecycle audit fields
DROP TRIGGER IF EXISTS "trg_enforce_schedule_status_lifecycle" ON public.timetable_schedules;
CREATE TRIGGER "trg_enforce_schedule_status_lifecycle"
BEFORE UPDATE OF status, "publishedAt", "publishedBy", "archivedAt" ON public.timetable_schedules
FOR EACH ROW
EXECUTE FUNCTION public.trg_fn_enforce_schedule_status_lifecycle();
