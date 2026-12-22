DROP INDEX IF EXISTS "public"."member_role_assignments_membershipId_roleId_key";

ALTER TABLE "public"."member_role_assignments"
  ADD COLUMN IF NOT EXISTS "schoolId" TEXT;

CREATE INDEX IF NOT EXISTS "member_role_assignments_schoolId_idx"
  ON "public"."member_role_assignments"("schoolId");

CREATE UNIQUE INDEX IF NOT EXISTS "member_role_assignments_membershipId_roleId_schoolId_key"
  ON "public"."member_role_assignments"("membershipId", "roleId", "schoolId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'member_role_assignments_schoolId_fkey'
      AND conrelid = 'public.member_role_assignments'::regclass
  ) THEN
    ALTER TABLE "public"."member_role_assignments"
      ADD CONSTRAINT "member_role_assignments_schoolId_fkey"
      FOREIGN KEY ("schoolId")
      REFERENCES "public"."schools"("id")
      ON DELETE CASCADE
      ON UPDATE CASCADE;
  END IF;
END $$;
