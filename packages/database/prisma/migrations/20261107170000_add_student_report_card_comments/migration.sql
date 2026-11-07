-- CreateEnum
DO $$ BEGIN
    CREATE TYPE "ReportCardCommentStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'NEEDS_REVISION');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- CreateTable
CREATE TABLE IF NOT EXISTS "student_report_card_comments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "classArmId" TEXT,
    "commentText" TEXT NOT NULL,
    "academicSummary" TEXT,
    "strengthsNarrative" TEXT,
    "areasForGrowth" TEXT,
    "recommendation" TEXT,
    "status" "ReportCardCommentStatus" NOT NULL DEFAULT 'DRAFT',
    "isEdited" BOOLEAN NOT NULL DEFAULT false,
    "isStale" BOOLEAN NOT NULL DEFAULT false,
    "staleReason" TEXT,
    "authorUserId" TEXT,
    "approverUserId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "student_report_card_comments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "student_report_card_comments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "student_report_card_comments_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "student_report_card_comments_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "student_report_card_comments_termId_fkey" FOREIGN KEY ("termId") REFERENCES "academic_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "student_report_card_comments_tenantId_schoolId_studentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "student_report_card_comments_tenantId_schoolId_classId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId") REFERENCES "classes"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "student_report_card_comments_tenantId_schoolId_classArmId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classArmId") REFERENCES "class_arms"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "student_report_card_comments_tenantId_schoolId_academicYea_key" ON "student_report_card_comments"("tenantId", "schoolId", "academicYearId", "termId", "studentId");
CREATE INDEX IF NOT EXISTS "student_report_card_comments_tenantId_idx" ON "student_report_card_comments"("tenantId");
CREATE INDEX IF NOT EXISTS "student_report_card_comments_schoolId_idx" ON "student_report_card_comments"("schoolId");
CREATE INDEX IF NOT EXISTS "student_report_card_comments_studentId_idx" ON "student_report_card_comments"("studentId");
CREATE INDEX IF NOT EXISTS "student_report_card_comments_tenantId_schoolId_academicYea_idx" ON "student_report_card_comments"("tenantId", "schoolId", "academicYearId", "termId", "classId");
CREATE INDEX IF NOT EXISTS "student_report_card_comments_status_idx" ON "student_report_card_comments"("status");
