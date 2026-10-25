-- CreateEnum
CREATE TYPE "ResultStatus" AS ENUM ('DRAFT', 'FINALIZED', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "WorkflowStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "ScoreProvenance" AS ENUM ('MANUAL', 'CBT', 'CBT_MANUAL_OVERRIDE');

-- CreateTable
CREATE TABLE "acd_grading_scales" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "status" "AcademicStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_grading_scales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_grade_boundaries" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "gradingScaleId" TEXT NOT NULL,
    "minScore" DECIMAL(5,2) NOT NULL,
    "maxScore" DECIMAL(5,2) NOT NULL,
    "letterGrade" TEXT NOT NULL,
    "gradePoint" DECIMAL(4,2) NOT NULL DEFAULT 0.0,
    "remark" TEXT NOT NULL,
    "sequenceOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_grade_boundaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_academic_grading_configs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "gradingScaleId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_academic_grading_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_assessment_types" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_assessment_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_assessment_components" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "classArmId" TEXT,
    "subjectId" TEXT NOT NULL,
    "assessmentTypeId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "maxScore" DECIMAL(5,2) NOT NULL,
    "weight" DECIMAL(5,2) NOT NULL,
    "sequenceOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_assessment_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_subject_results" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "enrollmentId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "gradingScaleId" TEXT,
    "totalScore" DECIMAL(5,2),
    "letterGrade" TEXT,
    "remark" TEXT,
    "armRank" INTEGER,
    "classRank" INTEGER,
    "isIncomplete" BOOLEAN NOT NULL DEFAULT false,
    "status" "ResultStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_subject_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_assessment_scores" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "subjectResultId" TEXT NOT NULL,
    "assessmentComponentId" TEXT NOT NULL,
    "score" DECIMAL(5,2),
    "maxScore" DECIMAL(5,2) NOT NULL,
    "weight" DECIMAL(5,2) NOT NULL,
    "isAbsent" BOOLEAN NOT NULL DEFAULT false,
    "isExempt" BOOLEAN NOT NULL DEFAULT false,
    "provenance" "ScoreProvenance" NOT NULL DEFAULT 'MANUAL',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_assessment_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_gradebook_submissions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "classArmId" TEXT,
    "subjectId" TEXT NOT NULL,
    "status" "WorkflowStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedBy" TEXT,
    "submittedAt" TIMESTAMP(3),
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedBy" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "reopenedBy" TEXT,
    "reopenedAt" TIMESTAMP(3),
    "reopenReason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_gradebook_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_score_audit_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "subjectResultId" TEXT NOT NULL,
    "assessmentScoreId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "previousScore" DECIMAL(5,2),
    "newScore" DECIMAL(5,2),
    "previousIsAbsent" BOOLEAN NOT NULL DEFAULT false,
    "newIsAbsent" BOOLEAN NOT NULL DEFAULT false,
    "previousIsExempt" BOOLEAN NOT NULL DEFAULT false,
    "newIsExempt" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "acd_score_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_workflow_audit_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "gradebookSubmissionId" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "fromStatus" "WorkflowStatus" NOT NULL,
    "toStatus" "WorkflowStatus" NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "acd_workflow_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "acd_grading_scales_tenantId_idx" ON "acd_grading_scales"("tenantId");

-- CreateIndex
CREATE INDEX "acd_grading_scales_schoolId_idx" ON "acd_grading_scales"("schoolId");

-- CreateIndex
CREATE INDEX "acd_grading_scales_status_idx" ON "acd_grading_scales"("status");

-- CreateIndex
CREATE UNIQUE INDEX "acd_grading_scales_tenantId_schoolId_id_key" ON "acd_grading_scales"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "acd_grading_scales_tenantId_schoolId_code_key" ON "acd_grading_scales"("tenantId", "schoolId", "code");

-- CreateIndex
CREATE INDEX "acd_grade_boundaries_tenantId_idx" ON "acd_grade_boundaries"("tenantId");

-- CreateIndex
CREATE INDEX "acd_grade_boundaries_schoolId_idx" ON "acd_grade_boundaries"("schoolId");

-- CreateIndex
CREATE INDEX "acd_grade_boundaries_gradingScaleId_idx" ON "acd_grade_boundaries"("gradingScaleId");

-- CreateIndex
CREATE UNIQUE INDEX "acd_grade_boundaries_tenantId_schoolId_id_key" ON "acd_grade_boundaries"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "acd_grade_boundaries_tenantId_schoolId_gradingScaleId_lette_key" ON "acd_grade_boundaries"("tenantId", "schoolId", "gradingScaleId", "letterGrade");

-- CreateIndex
CREATE INDEX "acd_academic_grading_configs_tenantId_idx" ON "acd_academic_grading_configs"("tenantId");

-- CreateIndex
CREATE INDEX "acd_academic_grading_configs_schoolId_idx" ON "acd_academic_grading_configs"("schoolId");

-- CreateIndex
CREATE INDEX "acd_academic_grading_configs_academicYearId_idx" ON "acd_academic_grading_configs"("academicYearId");

-- CreateIndex
CREATE INDEX "acd_academic_grading_configs_termId_idx" ON "acd_academic_grading_configs"("termId");

-- CreateIndex
CREATE INDEX "acd_academic_grading_configs_gradingScaleId_idx" ON "acd_academic_grading_configs"("gradingScaleId");

-- CreateIndex
CREATE UNIQUE INDEX "acd_academic_grading_configs_tenantId_schoolId_id_key" ON "acd_academic_grading_configs"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "acd_academic_grading_configs_tenantId_schoolId_academicYear_key" ON "acd_academic_grading_configs"("tenantId", "schoolId", "academicYearId", "termId");

-- CreateIndex
CREATE INDEX "acd_assessment_types_tenantId_idx" ON "acd_assessment_types"("tenantId");

-- CreateIndex
CREATE INDEX "acd_assessment_types_schoolId_idx" ON "acd_assessment_types"("schoolId");

-- CreateIndex
CREATE INDEX "acd_assessment_types_isActive_idx" ON "acd_assessment_types"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "acd_assessment_types_tenantId_schoolId_id_key" ON "acd_assessment_types"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "acd_assessment_types_tenantId_schoolId_code_key" ON "acd_assessment_types"("tenantId", "schoolId", "code");

-- CreateIndex
CREATE INDEX "acd_assessment_components_tenantId_idx" ON "acd_assessment_components"("tenantId");

-- CreateIndex
CREATE INDEX "acd_assessment_components_schoolId_idx" ON "acd_assessment_components"("schoolId");

-- CreateIndex
CREATE INDEX "acd_assessment_components_academicYearId_idx" ON "acd_assessment_components"("academicYearId");

-- CreateIndex
CREATE INDEX "acd_assessment_components_termId_idx" ON "acd_assessment_components"("termId");

-- CreateIndex
CREATE INDEX "acd_assessment_components_classId_idx" ON "acd_assessment_components"("classId");

-- CreateIndex
CREATE INDEX "acd_assessment_components_classArmId_idx" ON "acd_assessment_components"("classArmId");

-- CreateIndex
CREATE INDEX "acd_assessment_components_subjectId_idx" ON "acd_assessment_components"("subjectId");

-- CreateIndex
CREATE INDEX "acd_assessment_components_assessmentTypeId_idx" ON "acd_assessment_components"("assessmentTypeId");

-- CreateIndex
CREATE INDEX "acd_assessment_components_tenantId_schoolId_academicYearId__idx" ON "acd_assessment_components"("tenantId", "schoolId", "academicYearId", "termId", "classId", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "acd_assessment_components_tenantId_schoolId_id_key" ON "acd_assessment_components"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE INDEX "acd_subject_results_tenantId_idx" ON "acd_subject_results"("tenantId");

-- CreateIndex
CREATE INDEX "acd_subject_results_schoolId_idx" ON "acd_subject_results"("schoolId");

-- CreateIndex
CREATE INDEX "acd_subject_results_enrollmentId_idx" ON "acd_subject_results"("enrollmentId");

-- CreateIndex
CREATE INDEX "acd_subject_results_status_idx" ON "acd_subject_results"("status");

-- CreateIndex
CREATE INDEX "acd_subject_results_tenantId_schoolId_status_idx" ON "acd_subject_results"("tenantId", "schoolId", "status");

-- CreateIndex
CREATE INDEX "acd_subject_results_enrollmentId_status_idx" ON "acd_subject_results"("enrollmentId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "acd_subject_results_tenantId_schoolId_id_key" ON "acd_subject_results"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "acd_subject_results_tenantId_schoolId_academicYearId_termId_key" ON "acd_subject_results"("tenantId", "schoolId", "academicYearId", "termId", "enrollmentId", "subjectId");

-- CreateIndex
CREATE INDEX "acd_assessment_scores_tenantId_idx" ON "acd_assessment_scores"("tenantId");

-- CreateIndex
CREATE INDEX "acd_assessment_scores_schoolId_idx" ON "acd_assessment_scores"("schoolId");

-- CreateIndex
CREATE INDEX "acd_assessment_scores_subjectResultId_idx" ON "acd_assessment_scores"("subjectResultId");

-- CreateIndex
CREATE INDEX "acd_assessment_scores_assessmentComponentId_idx" ON "acd_assessment_scores"("assessmentComponentId");

-- CreateIndex
CREATE UNIQUE INDEX "acd_assessment_scores_tenantId_schoolId_id_key" ON "acd_assessment_scores"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "acd_assessment_scores_tenantId_schoolId_subjectResultId_ass_key" ON "acd_assessment_scores"("tenantId", "schoolId", "subjectResultId", "assessmentComponentId");

-- CreateIndex
CREATE INDEX "acd_gradebook_submissions_tenantId_idx" ON "acd_gradebook_submissions"("tenantId");

-- CreateIndex
CREATE INDEX "acd_gradebook_submissions_schoolId_idx" ON "acd_gradebook_submissions"("schoolId");

-- CreateIndex
CREATE INDEX "acd_gradebook_submissions_academicYearId_idx" ON "acd_gradebook_submissions"("academicYearId");

-- CreateIndex
CREATE INDEX "acd_gradebook_submissions_termId_idx" ON "acd_gradebook_submissions"("termId");

-- CreateIndex
CREATE INDEX "acd_gradebook_submissions_classId_idx" ON "acd_gradebook_submissions"("classId");

-- CreateIndex
CREATE INDEX "acd_gradebook_submissions_classArmId_idx" ON "acd_gradebook_submissions"("classArmId");

-- CreateIndex
CREATE INDEX "acd_gradebook_submissions_subjectId_idx" ON "acd_gradebook_submissions"("subjectId");

-- CreateIndex
CREATE INDEX "acd_gradebook_submissions_status_idx" ON "acd_gradebook_submissions"("status");

-- CreateIndex
CREATE INDEX "acd_gradebook_submissions_tenantId_schoolId_status_idx" ON "acd_gradebook_submissions"("tenantId", "schoolId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "acd_gradebook_submissions_tenantId_schoolId_id_key" ON "acd_gradebook_submissions"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "acd_gradebook_submissions_tenantId_schoolId_academicYearId__key" ON "acd_gradebook_submissions"("tenantId", "schoolId", "academicYearId", "termId", "classId", "classArmId", "subjectId");

-- CreateIndex
CREATE INDEX "acd_score_audit_logs_tenantId_idx" ON "acd_score_audit_logs"("tenantId");

-- CreateIndex
CREATE INDEX "acd_score_audit_logs_schoolId_idx" ON "acd_score_audit_logs"("schoolId");

-- CreateIndex
CREATE INDEX "acd_score_audit_logs_subjectResultId_idx" ON "acd_score_audit_logs"("subjectResultId");

-- CreateIndex
CREATE INDEX "acd_score_audit_logs_assessmentScoreId_idx" ON "acd_score_audit_logs"("assessmentScoreId");

-- CreateIndex
CREATE INDEX "acd_score_audit_logs_studentId_idx" ON "acd_score_audit_logs"("studentId");

-- CreateIndex
CREATE INDEX "acd_score_audit_logs_studentId_createdAt_idx" ON "acd_score_audit_logs"("studentId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "acd_score_audit_logs_tenantId_schoolId_id_key" ON "acd_score_audit_logs"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE INDEX "acd_workflow_audit_logs_tenantId_idx" ON "acd_workflow_audit_logs"("tenantId");

-- CreateIndex
CREATE INDEX "acd_workflow_audit_logs_schoolId_idx" ON "acd_workflow_audit_logs"("schoolId");

-- CreateIndex
CREATE INDEX "acd_workflow_audit_logs_gradebookSubmissionId_idx" ON "acd_workflow_audit_logs"("gradebookSubmissionId");

-- CreateIndex
CREATE UNIQUE INDEX "acd_workflow_audit_logs_tenantId_schoolId_id_key" ON "acd_workflow_audit_logs"("tenantId", "schoolId", "id");

-- RenameForeignKey
ALTER TABLE "teacher_subject_assignments" RENAME CONSTRAINT "teacher_subject_assignments_tenantId_schoolId_academicYearId_fk" TO "teacher_subject_assignments_tenantId_schoolId_academicYear_fkey";

-- RenameForeignKey
ALTER TABLE "teacher_subject_assignments" RENAME CONSTRAINT "teacher_subject_assignments_tenantId_schoolId_staffProfileId_fk" TO "teacher_subject_assignments_tenantId_schoolId_staffProfile_fkey";

-- AddForeignKey
ALTER TABLE "acd_grading_scales" ADD CONSTRAINT "acd_grading_scales_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_grading_scales" ADD CONSTRAINT "acd_grading_scales_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_grade_boundaries" ADD CONSTRAINT "acd_grade_boundaries_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_grade_boundaries" ADD CONSTRAINT "acd_grade_boundaries_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_grade_boundaries" ADD CONSTRAINT "acd_grade_boundaries_tenantId_schoolId_gradingScaleId_fkey" FOREIGN KEY ("tenantId", "schoolId", "gradingScaleId") REFERENCES "acd_grading_scales"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_academic_grading_configs" ADD CONSTRAINT "acd_academic_grading_configs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_academic_grading_configs" ADD CONSTRAINT "acd_academic_grading_configs_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_academic_grading_configs" ADD CONSTRAINT "acd_academic_grading_configs_tenantId_schoolId_academicYea_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_academic_grading_configs" ADD CONSTRAINT "acd_academic_grading_configs_termId_fkey" FOREIGN KEY ("termId") REFERENCES "academic_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_academic_grading_configs" ADD CONSTRAINT "acd_academic_grading_configs_tenantId_schoolId_gradingScal_fkey" FOREIGN KEY ("tenantId", "schoolId", "gradingScaleId") REFERENCES "acd_grading_scales"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_assessment_types" ADD CONSTRAINT "acd_assessment_types_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_assessment_types" ADD CONSTRAINT "acd_assessment_types_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_assessment_components" ADD CONSTRAINT "acd_assessment_components_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_assessment_components" ADD CONSTRAINT "acd_assessment_components_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_assessment_components" ADD CONSTRAINT "acd_assessment_components_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_assessment_components" ADD CONSTRAINT "acd_assessment_components_termId_fkey" FOREIGN KEY ("termId") REFERENCES "academic_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_assessment_components" ADD CONSTRAINT "acd_assessment_components_tenantId_schoolId_classId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId") REFERENCES "classes"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_assessment_components" ADD CONSTRAINT "acd_assessment_components_tenantId_schoolId_classId_classA_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId", "classArmId") REFERENCES "class_arms"("tenantId", "schoolId", "classId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_assessment_components" ADD CONSTRAINT "acd_assessment_components_tenantId_schoolId_subjectId_fkey" FOREIGN KEY ("tenantId", "schoolId", "subjectId") REFERENCES "subjects"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_assessment_components" ADD CONSTRAINT "acd_assessment_components_tenantId_schoolId_assessmentType_fkey" FOREIGN KEY ("tenantId", "schoolId", "assessmentTypeId") REFERENCES "acd_assessment_types"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_subject_results" ADD CONSTRAINT "acd_subject_results_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_subject_results" ADD CONSTRAINT "acd_subject_results_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_subject_results" ADD CONSTRAINT "acd_subject_results_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_subject_results" ADD CONSTRAINT "acd_subject_results_termId_fkey" FOREIGN KEY ("termId") REFERENCES "academic_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_subject_results" ADD CONSTRAINT "acd_subject_results_tenantId_schoolId_enrollmentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "enrollmentId") REFERENCES "student_enrollments"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_subject_results" ADD CONSTRAINT "acd_subject_results_tenantId_schoolId_subjectId_fkey" FOREIGN KEY ("tenantId", "schoolId", "subjectId") REFERENCES "subjects"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_subject_results" ADD CONSTRAINT "acd_subject_results_tenantId_schoolId_gradingScaleId_fkey" FOREIGN KEY ("tenantId", "schoolId", "gradingScaleId") REFERENCES "acd_grading_scales"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_assessment_scores" ADD CONSTRAINT "acd_assessment_scores_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_assessment_scores" ADD CONSTRAINT "acd_assessment_scores_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_assessment_scores" ADD CONSTRAINT "acd_assessment_scores_tenantId_schoolId_subjectResultId_fkey" FOREIGN KEY ("tenantId", "schoolId", "subjectResultId") REFERENCES "acd_subject_results"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_assessment_scores" ADD CONSTRAINT "acd_assessment_scores_tenantId_schoolId_assessmentComponen_fkey" FOREIGN KEY ("tenantId", "schoolId", "assessmentComponentId") REFERENCES "acd_assessment_components"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_gradebook_submissions" ADD CONSTRAINT "acd_gradebook_submissions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_gradebook_submissions" ADD CONSTRAINT "acd_gradebook_submissions_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_gradebook_submissions" ADD CONSTRAINT "acd_gradebook_submissions_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_gradebook_submissions" ADD CONSTRAINT "acd_gradebook_submissions_termId_fkey" FOREIGN KEY ("termId") REFERENCES "academic_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_gradebook_submissions" ADD CONSTRAINT "acd_gradebook_submissions_tenantId_schoolId_classId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId") REFERENCES "classes"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_gradebook_submissions" ADD CONSTRAINT "acd_gradebook_submissions_tenantId_schoolId_classId_classA_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId", "classArmId") REFERENCES "class_arms"("tenantId", "schoolId", "classId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_gradebook_submissions" ADD CONSTRAINT "acd_gradebook_submissions_tenantId_schoolId_subjectId_fkey" FOREIGN KEY ("tenantId", "schoolId", "subjectId") REFERENCES "subjects"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_score_audit_logs" ADD CONSTRAINT "acd_score_audit_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_score_audit_logs" ADD CONSTRAINT "acd_score_audit_logs_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_score_audit_logs" ADD CONSTRAINT "acd_score_audit_logs_tenantId_schoolId_subjectResultId_fkey" FOREIGN KEY ("tenantId", "schoolId", "subjectResultId") REFERENCES "acd_subject_results"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_score_audit_logs" ADD CONSTRAINT "acd_score_audit_logs_tenantId_schoolId_assessmentScoreId_fkey" FOREIGN KEY ("tenantId", "schoolId", "assessmentScoreId") REFERENCES "acd_assessment_scores"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_score_audit_logs" ADD CONSTRAINT "acd_score_audit_logs_tenantId_schoolId_studentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_workflow_audit_logs" ADD CONSTRAINT "acd_workflow_audit_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_workflow_audit_logs" ADD CONSTRAINT "acd_workflow_audit_logs_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_workflow_audit_logs" ADD CONSTRAINT "acd_workflow_audit_logs_tenantId_schoolId_gradebookSubmiss_fkey" FOREIGN KEY ("tenantId", "schoolId", "gradebookSubmissionId") REFERENCES "acd_gradebook_submissions"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;



-- Custom PostgreSQL Check Constraints & Storage Invariant Backstops

-- 1. Assessment Scores: Mutual exclusion of absent and exempt
ALTER TABLE "acd_assessment_scores" ADD CONSTRAINT "chk_assessment_scores_absent_exempt" CHECK (NOT ("isAbsent" AND "isExempt"));

-- 2. Assessment Scores: Score numeric range constraint [0.00, maxScore]
ALTER TABLE "acd_assessment_scores" ADD CONSTRAINT "chk_assessment_scores_range" CHECK ("score" IS NULL OR ("score" >= 0.00 AND "score" <= "maxScore"));

-- 3. Assessment Scores & Components: Positive maxScore and valid percentage weight [0.00, 100.00]
ALTER TABLE "acd_assessment_scores" ADD CONSTRAINT "chk_assessment_scores_max" CHECK ("maxScore" > 0.00);
ALTER TABLE "acd_assessment_scores" ADD CONSTRAINT "chk_assessment_scores_weight" CHECK ("weight" >= 0.00 AND "weight" <= 100.00);

ALTER TABLE "acd_assessment_components" ADD CONSTRAINT "chk_assessment_components_max" CHECK ("maxScore" > 0.00);
ALTER TABLE "acd_assessment_components" ADD CONSTRAINT "chk_assessment_components_weight" CHECK ("weight" >= 0.00 AND "weight" <= 100.00);

-- 4. Grade Boundaries: Valid score interval and non-negative grade points
ALTER TABLE "acd_grade_boundaries" ADD CONSTRAINT "chk_grade_boundaries_range" CHECK ("minScore" >= 0.00 AND "maxScore" <= 100.00 AND "minScore" <= "maxScore");
ALTER TABLE "acd_grade_boundaries" ADD CONSTRAINT "chk_grade_boundaries_point" CHECK ("gradePoint" >= 0.00);

-- 5. Subject Results: Total score range constraint [0.00, 100.00]
ALTER TABLE "acd_subject_results" ADD CONSTRAINT "chk_subject_results_total" CHECK ("totalScore" IS NULL OR ("totalScore" >= 0.00 AND "totalScore" <= 100.00));

-- 6. Partial Unique Indexes for class-wide vs arm-specific records
CREATE UNIQUE INDEX "idx_active_class_wide_gradebook_submission" ON "acd_gradebook_submissions"("tenantId", "schoolId", "academicYearId", "termId", "classId", "subjectId") WHERE "classArmId" IS NULL;

CREATE UNIQUE INDEX "idx_active_class_wide_assessment_component" ON "acd_assessment_components"("tenantId", "schoolId", "academicYearId", "termId", "classId", "subjectId", "assessmentTypeId") WHERE "classArmId" IS NULL;
CREATE UNIQUE INDEX "idx_active_arm_assessment_component" ON "acd_assessment_components"("tenantId", "schoolId", "academicYearId", "termId", "classId", "classArmId", "subjectId", "assessmentTypeId") WHERE "classArmId" IS NOT NULL;