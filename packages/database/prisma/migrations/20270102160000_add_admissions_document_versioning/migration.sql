-- Add versioning and current-submission tracking to adm_application_documents
ALTER TABLE "adm_application_documents"
ADD COLUMN "isCurrent" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

-- Backfill sequential version numbers (chronological) and mark only the latest submission per requirement as current
WITH ranked AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "tenantId", "schoolId", "applicationId", "documentKey"
      ORDER BY "createdAt" ASC, "id" ASC
    ) AS seq_version,
    ROW_NUMBER() OVER (
      PARTITION BY "tenantId", "schoolId", "applicationId", "documentKey"
      ORDER BY "createdAt" DESC, "id" DESC
    ) AS rev_rank
  FROM "adm_application_documents"
)
UPDATE "adm_application_documents" AS d
SET
  "version" = r.seq_version,
  "isCurrent" = (r.rev_rank = 1)
FROM ranked AS r
WHERE d."id" = r."id";

-- Index for querying current/historical versions per logical document requirement
CREATE INDEX "adm_application_documents_tenantId_schoolId_applicationId_doc_idx"
ON "adm_application_documents"("tenantId", "schoolId", "applicationId", "documentKey", "isCurrent");

-- Enforce at most one current submission per (tenantId, schoolId, applicationId, documentKey)
CREATE UNIQUE INDEX "adm_application_documents_current_unique"
ON "adm_application_documents"("tenantId", "schoolId", "applicationId", "documentKey")
WHERE "isCurrent" = true;
