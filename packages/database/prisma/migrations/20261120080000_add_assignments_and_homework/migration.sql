-- CreateEnum
CREATE TYPE "HomeworkPublishingPolicy" AS ENUM ('DIRECT_PUBLISH', 'REQUIRE_APPROVAL');

-- CreateEnum
CREATE TYPE "HomeworkStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'RETURNED_FOR_CORRECTION', 'PUBLISHED', 'CLOSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "HomeworkSubmissionStatus" AS ENUM ('PENDING', 'SUBMITTED', 'LATE_SUBMITTED', 'GRADED', 'RESUBMISSION_REQUESTED');

-- CreateEnum
CREATE TYPE "HomeworkAuditAction" AS ENUM ('CONFIG_UPDATED', 'HOMEWORK_CREATED', 'HOMEWORK_UPDATED', 'HOMEWORK_SUBMITTED_FOR_APPROVAL', 'HOMEWORK_APPROVED', 'HOMEWORK_RETURNED_FOR_CORRECTION', 'HOMEWORK_RESUBMITTED', 'HOMEWORK_PUBLISHED', 'HOMEWORK_CLOSED', 'HOMEWORK_ARCHIVED', 'SUBMISSION_CREATED', 'SUBMISSION_UPDATED', 'SUBMISSION_GRADED', 'SUBMISSION_RESUBMIT_REQUESTED', 'ATTACHMENT_UPLOADED', 'ATTACHMENT_DELETED');

-- CreateEnum
CREATE TYPE "AttachmentContextType" AS ENUM ('TEACHER_INSTRUCTION', 'STUDENT_SUBMISSION');

-- CreateTable
CREATE TABLE "acd_homework_school_configs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "publishingPolicy" "HomeworkPublishingPolicy" NOT NULL DEFAULT 'DIRECT_PUBLISH',
    "updatedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_homework_school_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_homework_assignments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "classArmId" TEXT,
    "teacherProfileId" TEXT NOT NULL,
    "assessmentComponentId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "totalMarks" DECIMAL(5,2) NOT NULL,
    "dueDate" TIMESTAMP(3) NOT NULL,
    "allowLateSubmission" BOOLEAN NOT NULL DEFAULT false,
    "status" "HomeworkStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedForReviewAt" TIMESTAMP(3),
    "reviewedByUserId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_homework_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_homework_submissions" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "homeworkAssignmentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "HomeworkSubmissionStatus" NOT NULL DEFAULT 'PENDING',
    "submittedAt" TIMESTAMP(3),
    "isLate" BOOLEAN NOT NULL DEFAULT false,
    "textSubmission" TEXT,
    "score" DECIMAL(5,2),
    "feedback" TEXT,
    "gradedByStaffId" TEXT,
    "gradedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_homework_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_homework_attachments" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "homeworkAssignmentId" TEXT NOT NULL,
    "submissionId" TEXT,
    "contextType" "AttachmentContextType" NOT NULL DEFAULT 'TEACHER_INSTRUCTION',
    "fileName" TEXT NOT NULL,
    "originalFileName" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "uploadedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_homework_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_homework_audit_logs" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "homeworkAssignmentId" TEXT,
    "actorUserId" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "action" "HomeworkAuditAction" NOT NULL,
    "fromStatus" TEXT,
    "toStatus" TEXT,
    "reason" TEXT,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "acd_homework_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "acd_homework_school_configs_tenantId_schoolId_id_key" ON "acd_homework_school_configs"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX "acd_homework_school_configs_tenantId_schoolId_key" ON "acd_homework_school_configs"("tenantId", "schoolId");
CREATE INDEX "acd_homework_school_configs_tenantId_idx" ON "acd_homework_school_configs"("tenantId");
CREATE INDEX "acd_homework_school_configs_schoolId_idx" ON "acd_homework_school_configs"("schoolId");

-- CreateIndex
CREATE UNIQUE INDEX "acd_homework_assignments_tenantId_schoolId_id_key" ON "acd_homework_assignments"("tenantId", "schoolId", "id");
CREATE INDEX "acd_homework_assignments_tenantId_idx" ON "acd_homework_assignments"("tenantId");
CREATE INDEX "acd_homework_assignments_schoolId_idx" ON "acd_homework_assignments"("schoolId");
CREATE INDEX "acd_homework_assignments_academicYearId_idx" ON "acd_homework_assignments"("academicYearId");
CREATE INDEX "acd_homework_assignments_termId_idx" ON "acd_homework_assignments"("termId");
CREATE INDEX "acd_homework_assignments_subjectId_idx" ON "acd_homework_assignments"("subjectId");
CREATE INDEX "acd_homework_assignments_classId_idx" ON "acd_homework_assignments"("classId");
CREATE INDEX "acd_homework_assignments_classArmId_idx" ON "acd_homework_assignments"("classArmId");
CREATE INDEX "acd_homework_assignments_teacherProfileId_idx" ON "acd_homework_assignments"("teacherProfileId");
CREATE INDEX "acd_homework_assignments_status_idx" ON "acd_homework_assignments"("status");
CREATE INDEX "acd_homework_assignments_dueDate_idx" ON "acd_homework_assignments"("dueDate");
CREATE INDEX "acd_homework_assignments_assessmentComponentId_idx" ON "acd_homework_assignments"("assessmentComponentId");
CREATE INDEX "acd_homework_assignments_tenantId_schoolId_academicYearId_termId_classId_subjectId_idx" ON "acd_homework_assignments"("tenantId", "schoolId", "academicYearId", "termId", "classId", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "acd_homework_submissions_tenantId_schoolId_id_key" ON "acd_homework_submissions"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX "acd_homework_submissions_tenantId_schoolId_homeworkAssignmentId_studentId_key" ON "acd_homework_submissions"("tenantId", "schoolId", "homeworkAssignmentId", "studentId");
CREATE INDEX "acd_homework_submissions_tenantId_idx" ON "acd_homework_submissions"("tenantId");
CREATE INDEX "acd_homework_submissions_schoolId_idx" ON "acd_homework_submissions"("schoolId");
CREATE INDEX "acd_homework_submissions_homeworkAssignmentId_idx" ON "acd_homework_submissions"("homeworkAssignmentId");
CREATE INDEX "acd_homework_submissions_studentId_idx" ON "acd_homework_submissions"("studentId");
CREATE INDEX "acd_homework_submissions_status_idx" ON "acd_homework_submissions"("status");
CREATE INDEX "acd_homework_submissions_gradedByStaffId_idx" ON "acd_homework_submissions"("gradedByStaffId");

-- CreateIndex
CREATE UNIQUE INDEX "acd_homework_attachments_tenantId_schoolId_id_key" ON "acd_homework_attachments"("tenantId", "schoolId", "id");
CREATE INDEX "acd_homework_attachments_tenantId_idx" ON "acd_homework_attachments"("tenantId");
CREATE INDEX "acd_homework_attachments_schoolId_idx" ON "acd_homework_attachments"("schoolId");
CREATE INDEX "acd_homework_attachments_homeworkAssignmentId_idx" ON "acd_homework_attachments"("homeworkAssignmentId");
CREATE INDEX "acd_homework_attachments_submissionId_idx" ON "acd_homework_attachments"("submissionId");
CREATE INDEX "acd_homework_attachments_contextType_idx" ON "acd_homework_attachments"("contextType");
CREATE INDEX "acd_homework_attachments_uploadedByUserId_idx" ON "acd_homework_attachments"("uploadedByUserId");

-- CreateIndex
CREATE UNIQUE INDEX "acd_homework_audit_logs_tenantId_schoolId_id_key" ON "acd_homework_audit_logs"("tenantId", "schoolId", "id");
CREATE INDEX "acd_homework_audit_logs_tenantId_idx" ON "acd_homework_audit_logs"("tenantId");
CREATE INDEX "acd_homework_audit_logs_schoolId_idx" ON "acd_homework_audit_logs"("schoolId");
CREATE INDEX "acd_homework_audit_logs_homeworkAssignmentId_idx" ON "acd_homework_audit_logs"("homeworkAssignmentId");
CREATE INDEX "acd_homework_audit_logs_actorUserId_idx" ON "acd_homework_audit_logs"("actorUserId");
CREATE INDEX "acd_homework_audit_logs_action_idx" ON "acd_homework_audit_logs"("action");
CREATE INDEX "acd_homework_audit_logs_createdAt_idx" ON "acd_homework_audit_logs"("createdAt");

-- AddForeignKey
ALTER TABLE "acd_homework_school_configs" ADD CONSTRAINT "acd_homework_school_configs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "acd_homework_school_configs" ADD CONSTRAINT "acd_homework_school_configs_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_homework_assignments" ADD CONSTRAINT "acd_homework_assignments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "acd_homework_assignments" ADD CONSTRAINT "acd_homework_assignments_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "acd_homework_assignments" ADD CONSTRAINT "acd_homework_assignments_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "acd_homework_assignments" ADD CONSTRAINT "acd_homework_assignments_termId_fkey" FOREIGN KEY ("termId") REFERENCES "academic_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "acd_homework_assignments" ADD CONSTRAINT "acd_homework_assignments_tenantId_schoolId_subjectId_fkey" FOREIGN KEY ("tenantId", "schoolId", "subjectId") REFERENCES "subjects"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "acd_homework_assignments" ADD CONSTRAINT "acd_homework_assignments_tenantId_schoolId_classId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId") REFERENCES "classes"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "acd_homework_assignments" ADD CONSTRAINT "acd_homework_assignments_tenantId_schoolId_classId_classArmId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId", "classArmId") REFERENCES "class_arms"("tenantId", "schoolId", "classId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "acd_homework_assignments" ADD CONSTRAINT "acd_homework_assignments_tenantId_schoolId_teacherProfileId_fkey" FOREIGN KEY ("tenantId", "schoolId", "teacherProfileId") REFERENCES "staff_profiles"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "acd_homework_assignments" ADD CONSTRAINT "acd_homework_assignments_tenantId_schoolId_assessmentComponentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "assessmentComponentId") REFERENCES "acd_assessment_components"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_homework_submissions" ADD CONSTRAINT "acd_homework_submissions_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "acd_homework_submissions" ADD CONSTRAINT "acd_homework_submissions_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "acd_homework_submissions" ADD CONSTRAINT "acd_homework_submissions_tenantId_schoolId_homeworkAssignmentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "homeworkAssignmentId") REFERENCES "acd_homework_assignments"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "acd_homework_submissions" ADD CONSTRAINT "acd_homework_submissions_tenantId_schoolId_studentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "acd_homework_submissions" ADD CONSTRAINT "acd_homework_submissions_tenantId_schoolId_gradedByStaffId_fkey" FOREIGN KEY ("tenantId", "schoolId", "gradedByStaffId") REFERENCES "staff_profiles"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_homework_attachments" ADD CONSTRAINT "acd_homework_attachments_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "acd_homework_attachments" ADD CONSTRAINT "acd_homework_attachments_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "acd_homework_attachments" ADD CONSTRAINT "acd_homework_attachments_tenantId_schoolId_homeworkAssignmentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "homeworkAssignmentId") REFERENCES "acd_homework_assignments"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "acd_homework_attachments" ADD CONSTRAINT "acd_homework_attachments_tenantId_schoolId_submissionId_fkey" FOREIGN KEY ("tenantId", "schoolId", "submissionId") REFERENCES "acd_homework_submissions"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_homework_audit_logs" ADD CONSTRAINT "acd_homework_audit_logs_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "acd_homework_audit_logs" ADD CONSTRAINT "acd_homework_audit_logs_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "acd_homework_audit_logs" ADD CONSTRAINT "acd_homework_audit_logs_tenantId_schoolId_homeworkAssignmentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "homeworkAssignmentId") REFERENCES "acd_homework_assignments"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
