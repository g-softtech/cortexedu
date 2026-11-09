-- CreateTable
CREATE TABLE "att_report_card_snapshots" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "isRecorded" BOOLEAN NOT NULL DEFAULT false,
    "daysPresent" INTEGER,
    "daysAbsent" INTEGER,
    "daysLate" INTEGER,
    "daysExcused" INTEGER,
    "daysUnmarked" INTEGER,
    "totalRecordedDays" INTEGER,
    "totalEligibleSessions" INTEGER,
    "attendancePercentage" DECIMAL(5,2),
    "policyApplied" "AttendanceExcusedPolicy",
    "calculationBasis" TEXT,
    "display" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "att_report_card_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "att_report_card_snapshots_tenantId_schoolId_id_key" ON "att_report_card_snapshots"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "att_report_card_snapshots_tenantId_schoolId_academicYearId_termId_studentId_key" ON "att_report_card_snapshots"("tenantId", "schoolId", "academicYearId", "termId", "studentId");

-- CreateIndex
CREATE INDEX "att_report_card_snapshots_tenantId_idx" ON "att_report_card_snapshots"("tenantId");

-- CreateIndex
CREATE INDEX "att_report_card_snapshots_schoolId_idx" ON "att_report_card_snapshots"("schoolId");

-- CreateIndex
CREATE INDEX "att_report_card_snapshots_studentId_idx" ON "att_report_card_snapshots"("studentId");

-- CreateIndex
CREATE INDEX "att_report_card_snapshots_enrollmentId_idx" ON "att_report_card_snapshots"("enrollmentId");

-- AddForeignKey
ALTER TABLE "att_report_card_snapshots" ADD CONSTRAINT "att_report_card_snapshots_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_report_card_snapshots" ADD CONSTRAINT "att_report_card_snapshots_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_report_card_snapshots" ADD CONSTRAINT "att_report_card_snapshots_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_report_card_snapshots" ADD CONSTRAINT "att_report_card_snapshots_termId_fkey" FOREIGN KEY ("termId") REFERENCES "academic_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_report_card_snapshots" ADD CONSTRAINT "att_report_card_snapshots_tenantId_schoolId_studentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "att_report_card_snapshots" ADD CONSTRAINT "att_report_card_snapshots_tenantId_schoolId_studentId_enrollmentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "studentId", "enrollmentId") REFERENCES "student_enrollments"("tenantId", "schoolId", "studentId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

