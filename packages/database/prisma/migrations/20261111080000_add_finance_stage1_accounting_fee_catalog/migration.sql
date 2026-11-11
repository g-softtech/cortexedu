-- CreateEnum
CREATE TYPE "FinAccountCategory" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE', 'CONTRA_REVENUE');

-- CreateEnum
CREATE TYPE "FinNormalBalance" AS ENUM ('DEBIT', 'CREDIT');

-- CreateEnum
CREATE TYPE "FinAccountingPeriodStatus" AS ENUM ('OPEN', 'CLOSED', 'LOCKED');

-- CreateEnum
CREATE TYPE "FinJournalSourceType" AS ENUM ('MANUAL', 'OPENING_BALANCE', 'INVOICE', 'PAYMENT', 'REFUND', 'WALLET_TRANSACTION', 'CREDIT_NOTE', 'CONCESSION');

-- CreateEnum
CREATE TYPE "FinFeeStructureStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "FinFeeCategory" AS ENUM ('TUITION', 'FACILITY_LEVY', 'DEVELOPMENT_LEVY', 'EXAMINATION', 'ELECTIVE_ACTIVITY', 'MATERIAL', 'BOARDING', 'OTHER');

-- CreateTable: fin_accounts
CREATE TABLE "fin_accounts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "FinAccountCategory" NOT NULL,
    "normalBalance" "FinNormalBalance" NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isSystem" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable: fin_accounting_periods
CREATE TABLE "fin_accounting_periods" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "status" "FinAccountingPeriodStatus" NOT NULL DEFAULT 'OPEN',
    "closedAt" TIMESTAMP(3),
    "closedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_accounting_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable: fin_journal_entries
CREATE TABLE "fin_journal_entries" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "campusId" TEXT,
    "periodId" TEXT NOT NULL,
    "entryNumber" TEXT NOT NULL,
    "entryDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sourceType" "FinJournalSourceType" NOT NULL DEFAULT 'MANUAL',
    "sourceId" TEXT,
    "description" TEXT NOT NULL,
    "postedByUserId" TEXT NOT NULL,
    "isPosted" BOOLEAN NOT NULL DEFAULT true,
    "postedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isReversed" BOOLEAN NOT NULL DEFAULT false,
    "reversalOfEntryId" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable: fin_journal_lines
CREATE TABLE "fin_journal_lines" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "journalEntryId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "description" TEXT,
    "debit" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fin_journal_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable: fin_fee_structures
CREATE TABLE "fin_fee_structures" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "campusId" TEXT,
    "academicYearId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "classArmId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "FinFeeStructureStatus" NOT NULL DEFAULT 'DRAFT',
    "totalAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "mandatoryAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "optionalAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "clonedFromId" TEXT,
    "createdByUserId" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_fee_structures_pkey" PRIMARY KEY ("id")
);

-- CreateTable: fin_fee_structure_items
CREATE TABLE "fin_fee_structure_items" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "feeStructureId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" "FinFeeCategory" NOT NULL DEFAULT 'TUITION',
    "amount" DECIMAL(14,2) NOT NULL,
    "isMandatory" BOOLEAN NOT NULL DEFAULT true,
    "targetAccountId" TEXT,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fin_fee_structure_items_pkey" PRIMARY KEY ("id")
);

-- Unique constraints for fin_accounts
CREATE UNIQUE INDEX "fin_accounts_tenantId_schoolId_id_key" ON "fin_accounts"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX "fin_accounts_schoolId_code_key" ON "fin_accounts"("schoolId", "code");
CREATE INDEX "fin_accounts_tenantId_idx" ON "fin_accounts"("tenantId");
CREATE INDEX "fin_accounts_schoolId_idx" ON "fin_accounts"("schoolId");
CREATE INDEX "fin_accounts_category_idx" ON "fin_accounts"("category");

-- Unique constraints for fin_accounting_periods
CREATE UNIQUE INDEX "fin_accounting_periods_tenantId_schoolId_id_key" ON "fin_accounting_periods"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX "fin_accounting_periods_schoolId_academicYearId_name_key" ON "fin_accounting_periods"("schoolId", "academicYearId", "name");
CREATE INDEX "fin_accounting_periods_tenantId_idx" ON "fin_accounting_periods"("tenantId");
CREATE INDEX "fin_accounting_periods_schoolId_idx" ON "fin_accounting_periods"("schoolId");
CREATE INDEX "fin_accounting_periods_academicYearId_idx" ON "fin_accounting_periods"("academicYearId");
CREATE INDEX "fin_accounting_periods_status_idx" ON "fin_accounting_periods"("status");

-- Unique constraints for fin_journal_entries
CREATE UNIQUE INDEX "fin_journal_entries_tenantId_schoolId_id_key" ON "fin_journal_entries"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX "fin_journal_entries_schoolId_entryNumber_key" ON "fin_journal_entries"("schoolId", "entryNumber");
CREATE UNIQUE INDEX "fin_journal_entries_schoolId_idempotencyKey_key" ON "fin_journal_entries"("schoolId", "idempotencyKey") WHERE "idempotencyKey" IS NOT NULL;
CREATE INDEX "fin_journal_entries_tenantId_idx" ON "fin_journal_entries"("tenantId");
CREATE INDEX "fin_journal_entries_schoolId_idx" ON "fin_journal_entries"("schoolId");
CREATE INDEX "fin_journal_entries_campusId_idx" ON "fin_journal_entries"("campusId");
CREATE INDEX "fin_journal_entries_periodId_idx" ON "fin_journal_entries"("periodId");
CREATE INDEX "fin_journal_entries_sourceType_sourceId_idx" ON "fin_journal_entries"("sourceType", "sourceId");
CREATE INDEX "fin_journal_entries_entryDate_idx" ON "fin_journal_entries"("entryDate");

-- Unique constraints for fin_journal_lines
CREATE UNIQUE INDEX "fin_journal_lines_tenantId_schoolId_id_key" ON "fin_journal_lines"("tenantId", "schoolId", "id");
CREATE INDEX "fin_journal_lines_tenantId_idx" ON "fin_journal_lines"("tenantId");
CREATE INDEX "fin_journal_lines_schoolId_idx" ON "fin_journal_lines"("schoolId");
CREATE INDEX "fin_journal_lines_journalEntryId_idx" ON "fin_journal_lines"("journalEntryId");
CREATE INDEX "fin_journal_lines_accountId_idx" ON "fin_journal_lines"("accountId");

-- Unique constraints for fin_fee_structures
CREATE UNIQUE INDEX "fin_fee_structures_tenantId_schoolId_id_key" ON "fin_fee_structures"("tenantId", "schoolId", "id");
CREATE INDEX "fin_fee_structures_tenantId_idx" ON "fin_fee_structures"("tenantId");
CREATE INDEX "fin_fee_structures_schoolId_idx" ON "fin_fee_structures"("schoolId");
CREATE INDEX "fin_fee_structures_campusId_idx" ON "fin_fee_structures"("campusId");
CREATE INDEX "fin_fee_structures_academicYearId_idx" ON "fin_fee_structures"("academicYearId");
CREATE INDEX "fin_fee_structures_termId_idx" ON "fin_fee_structures"("termId");
CREATE INDEX "fin_fee_structures_classId_idx" ON "fin_fee_structures"("classId");
CREATE INDEX "fin_fee_structures_classArmId_idx" ON "fin_fee_structures"("classArmId");
CREATE INDEX "fin_fee_structures_status_idx" ON "fin_fee_structures"("status");

-- Partial unique indexes on fin_fee_structures for duplicate prevention
CREATE UNIQUE INDEX "fin_fee_structures_school_year_term_class_null_null_key" 
ON "fin_fee_structures"("schoolId", "academicYearId", "termId", "classId") 
WHERE "classArmId" IS NULL AND "campusId" IS NULL;

CREATE UNIQUE INDEX "fin_fee_structures_school_year_term_class_campus_key" 
ON "fin_fee_structures"("schoolId", "academicYearId", "termId", "classId", "campusId") 
WHERE "classArmId" IS NULL AND "campusId" IS NOT NULL;

CREATE UNIQUE INDEX "fin_fee_structures_school_year_term_arm_key" 
ON "fin_fee_structures"("schoolId", "academicYearId", "termId", "classArmId") 
WHERE "classArmId" IS NOT NULL;

-- Unique constraints for fin_fee_structure_items
CREATE UNIQUE INDEX "fin_fee_structure_items_tenantId_schoolId_id_key" ON "fin_fee_structure_items"("tenantId", "schoolId", "id");
CREATE INDEX "fin_fee_structure_items_tenantId_idx" ON "fin_fee_structure_items"("tenantId");
CREATE INDEX "fin_fee_structure_items_schoolId_idx" ON "fin_fee_structure_items"("schoolId");
CREATE INDEX "fin_fee_structure_items_feeStructureId_idx" ON "fin_fee_structure_items"("feeStructureId");
CREATE INDEX "fin_fee_structure_items_category_idx" ON "fin_fee_structure_items"("category");
CREATE INDEX "fin_fee_structure_items_targetAccountId_idx" ON "fin_fee_structure_items"("targetAccountId");

-- Foreign Keys: fin_accounts
ALTER TABLE "fin_accounts" ADD CONSTRAINT "fin_accounts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_accounts" ADD CONSTRAINT "fin_accounts_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Foreign Keys: fin_accounting_periods
ALTER TABLE "fin_accounting_periods" ADD CONSTRAINT "fin_accounting_periods_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_accounting_periods" ADD CONSTRAINT "fin_accounting_periods_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_accounting_periods" ADD CONSTRAINT "fin_accounting_periods_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Foreign Keys: fin_journal_entries
ALTER TABLE "fin_journal_entries" ADD CONSTRAINT "fin_journal_entries_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_journal_entries" ADD CONSTRAINT "fin_journal_entries_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_journal_entries" ADD CONSTRAINT "fin_journal_entries_tenantId_schoolId_campusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "campusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_journal_entries" ADD CONSTRAINT "fin_journal_entries_tenantId_schoolId_periodId_fkey" FOREIGN KEY ("tenantId", "schoolId", "periodId") REFERENCES "fin_accounting_periods"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Foreign Keys: fin_journal_lines
ALTER TABLE "fin_journal_lines" ADD CONSTRAINT "fin_journal_lines_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_journal_lines" ADD CONSTRAINT "fin_journal_lines_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_journal_lines" ADD CONSTRAINT "fin_journal_lines_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "fin_journal_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_journal_lines" ADD CONSTRAINT "fin_journal_lines_tenantId_schoolId_accountId_fkey" FOREIGN KEY ("tenantId", "schoolId", "accountId") REFERENCES "fin_accounts"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Foreign Keys: fin_fee_structures
ALTER TABLE "fin_fee_structures" ADD CONSTRAINT "fin_fee_structures_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_fee_structures" ADD CONSTRAINT "fin_fee_structures_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_fee_structures" ADD CONSTRAINT "fin_fee_structures_tenantId_schoolId_campusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "campusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fin_fee_structures" ADD CONSTRAINT "fin_fee_structures_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_fee_structures" ADD CONSTRAINT "fin_fee_structures_tenantId_schoolId_termId_fkey" FOREIGN KEY ("tenantId", "schoolId", "termId") REFERENCES "academic_terms"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_fee_structures" ADD CONSTRAINT "fin_fee_structures_tenantId_schoolId_classId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId") REFERENCES "classes"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fin_fee_structures" ADD CONSTRAINT "fin_fee_structures_tenantId_schoolId_classArmId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classArmId") REFERENCES "class_arms"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Foreign Keys: fin_fee_structure_items
ALTER TABLE "fin_fee_structure_items" ADD CONSTRAINT "fin_fee_structure_items_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_fee_structure_items" ADD CONSTRAINT "fin_fee_structure_items_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_fee_structure_items" ADD CONSTRAINT "fin_fee_structure_items_feeStructureId_fkey" FOREIGN KEY ("feeStructureId") REFERENCES "fin_fee_structures"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fin_fee_structure_items" ADD CONSTRAINT "fin_fee_structure_items_tenantId_schoolId_targetAccountId_fkey" FOREIGN KEY ("tenantId", "schoolId", "targetAccountId") REFERENCES "fin_accounts"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- -------------------------------------------------------------
-- SAFEGUARD 1: Balanced Journal Constraint Triggers (DEFERRED)
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION check_journal_entry_balanced()
RETURNS TRIGGER AS $$
DECLARE
    total_debit NUMERIC(14,2);
    total_credit NUMERIC(14,2);
    line_count INT;
BEGIN
    IF (TG_OP = 'DELETE') THEN
        RETURN OLD;
    END IF;

    IF NEW."isPosted" = true THEN
        SELECT COALESCE(SUM("debit"), 0), COALESCE(SUM("credit"), 0), COUNT(*)
        INTO total_debit, total_credit, line_count
        FROM "fin_journal_lines"
        WHERE "journalEntryId" = NEW."id";

        IF line_count < 2 THEN
            RAISE EXCEPTION 'JOURNAL_UNBALANCED: Journal entry % must have at least two journal lines.', NEW."entryNumber";
        END IF;

        IF total_debit <> total_credit THEN
            RAISE EXCEPTION 'JOURNAL_UNBALANCED: Debits (%) must equal Credits (%) for journal entry %.', total_debit, total_credit, NEW."entryNumber";
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_fin_journal_entry_balanced
AFTER INSERT OR UPDATE ON "fin_journal_entries"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION check_journal_entry_balanced();

CREATE OR REPLACE FUNCTION check_journal_line_balanced()
RETURNS TRIGGER AS $$
DECLARE
    target_entry_id TEXT;
    target_entry_number TEXT;
    target_entry_posted BOOLEAN;
    total_debit NUMERIC(14,2);
    total_credit NUMERIC(14,2);
    line_count INT;
BEGIN
    IF (TG_OP = 'DELETE') THEN
        target_entry_id := OLD."journalEntryId";
    ELSE
        target_entry_id := NEW."journalEntryId";
    END IF;

    SELECT "entryNumber", "isPosted" INTO target_entry_number, target_entry_posted
    FROM "fin_journal_entries"
    WHERE "id" = target_entry_id;

    IF target_entry_posted = true THEN
        SELECT COALESCE(SUM("debit"), 0), COALESCE(SUM("credit"), 0), COUNT(*)
        INTO total_debit, total_credit, line_count
        FROM "fin_journal_lines"
        WHERE "journalEntryId" = target_entry_id;

        IF line_count < 2 THEN
            RAISE EXCEPTION 'JOURNAL_UNBALANCED: Journal entry % must have at least two journal lines.', target_entry_number;
        END IF;

        IF total_debit <> total_credit THEN
            RAISE EXCEPTION 'JOURNAL_UNBALANCED: Debits (%) must equal Credits (%) for journal entry %.', total_debit, total_credit, target_entry_number;
        END IF;
    END IF;

    IF (TG_OP = 'DELETE') THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER trg_fin_journal_line_balanced
AFTER INSERT OR UPDATE OR DELETE ON "fin_journal_lines"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION check_journal_line_balanced();

-- -------------------------------------------------------------
-- SAFEGUARD 2: Immutable Posted Journals Triggers
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION enforce_journal_immutability()
RETURNS TRIGGER AS $$
BEGIN
    IF (TG_OP = 'UPDATE') THEN
        IF OLD."isPosted" = true THEN
            -- Only allow isReversed and updatedAt to change
            IF (NEW."entryNumber" <> OLD."entryNumber" OR
                NEW."tenantId" <> OLD."tenantId" OR
                NEW."schoolId" <> OLD."schoolId" OR
                NEW."periodId" <> OLD."periodId" OR
                NEW."entryDate" <> OLD."entryDate" OR
                NEW."postedAt" <> OLD."postedAt" OR
                NEW."postedByUserId" <> OLD."postedByUserId" OR
                NEW."sourceType" <> OLD."sourceType" OR
                NEW."description" <> OLD."description" OR
                NEW."isPosted" <> OLD."isPosted" OR
                NEW."sourceId" IS DISTINCT FROM OLD."sourceId") THEN
                RAISE EXCEPTION 'JOURNAL_IMMUTABLE: Posted journal entries cannot be mutated. Post a compensating reversal entry instead.';
            END IF;
        END IF;
        RETURN NEW;
    ELSIF (TG_OP = 'DELETE') THEN
        IF OLD."isPosted" = true THEN
            RAISE EXCEPTION 'JOURNAL_IMMUTABLE: Posted journal entries cannot be deleted. Post a compensating reversal entry instead.';
        END IF;
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fin_journal_entry_immutability
BEFORE UPDATE OR DELETE ON "fin_journal_entries"
FOR EACH ROW
EXECUTE FUNCTION enforce_journal_immutability();

CREATE OR REPLACE FUNCTION enforce_journal_line_immutability()
RETURNS TRIGGER AS $$
DECLARE
    parent_posted BOOLEAN;
BEGIN
    IF (TG_OP = 'DELETE') THEN
        SELECT "isPosted" INTO parent_posted FROM "fin_journal_entries" WHERE "id" = OLD."journalEntryId";
        IF parent_posted = true THEN
            RAISE EXCEPTION 'JOURNAL_IMMUTABLE: Cannot delete lines of a posted journal entry.';
        END IF;
        RETURN OLD;
    ELSIF (TG_OP = 'UPDATE') THEN
        SELECT "isPosted" INTO parent_posted FROM "fin_journal_entries" WHERE "id" = OLD."journalEntryId";
        IF parent_posted = true THEN
            RAISE EXCEPTION 'JOURNAL_IMMUTABLE: Cannot mutate lines of a posted journal entry.';
        END IF;
        RETURN NEW;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fin_journal_line_immutability
BEFORE UPDATE OR DELETE ON "fin_journal_lines"
FOR EACH ROW
EXECUTE FUNCTION enforce_journal_line_immutability();

-- -------------------------------------------------------------
-- SAFEGUARD 3: Accounting Period Status Guard Trigger
-- -------------------------------------------------------------
CREATE OR REPLACE FUNCTION enforce_open_accounting_period()
RETURNS TRIGGER AS $$
DECLARE
    period_status "FinAccountingPeriodStatus";
BEGIN
    IF (NEW."isPosted" = true) THEN
        SELECT "status" INTO period_status FROM "fin_accounting_periods" WHERE "id" = NEW."periodId";
        IF period_status IS NULL THEN
            RAISE EXCEPTION 'PERIOD_INVALID: Accounting period not found.';
        END IF;
        IF period_status <> 'OPEN' THEN
            RAISE EXCEPTION 'PERIOD_CLOSED: Cannot post journal entries to a % accounting period.', period_status;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fin_journal_period_status
BEFORE INSERT OR UPDATE ON "fin_journal_entries"
FOR EACH ROW
EXECUTE FUNCTION enforce_open_accounting_period();
