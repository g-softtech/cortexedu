-- CreateEnum
CREATE TYPE "CBTQuestionType" AS ENUM ('SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'SUBJECTIVE');

-- CreateEnum
CREATE TYPE "CBTExamStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ACTIVE', 'CLOSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "CBTAttemptStatus" AS ENUM ('IN_PROGRESS', 'SUBMITTED', 'TIMED_OUT', 'CANCELLED');

-- CreateTable
CREATE TABLE "acd_cbt_exams" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "termId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "classId" TEXT,
    "classArmId" TEXT,
    "assessmentComponentId" TEXT,
    "authorId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT,
    "durationMinutes" INTEGER NOT NULL,
    "totalMarks" DECIMAL(5,2) NOT NULL,
    "passMarks" DECIMAL(5,2),
    "startDateTime" TIMESTAMP(3) NOT NULL,
    "endDateTime" TIMESTAMP(3) NOT NULL,
    "status" "CBTExamStatus" NOT NULL DEFAULT 'DRAFT',
    "randomizeQuestions" BOOLEAN NOT NULL DEFAULT true,
    "randomizeOptions" BOOLEAN NOT NULL DEFAULT true,
    "allowReview" BOOLEAN NOT NULL DEFAULT true,
    "showScoreImmediate" BOOLEAN NOT NULL DEFAULT false,
    "publishedPayload" JSONB,
    "presentationPayload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_cbt_exams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_cbt_questions" (
    "id" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "questionType" "CBTQuestionType" NOT NULL DEFAULT 'SINGLE_CHOICE',
    "questionText" TEXT NOT NULL,
    "explanation" TEXT,
    "points" DECIMAL(5,2) NOT NULL DEFAULT 1.00,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_cbt_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_cbt_options" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL DEFAULT false,
    "orderIndex" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "acd_cbt_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_cbt_attempts" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "examId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "CBTAttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadline" TIMESTAMP(3) NOT NULL,
    "submittedAt" TIMESTAMP(3),
    "totalScore" DECIMAL(5,2),
    "percentage" DECIMAL(5,2),
    "isPassed" BOOLEAN,
    "seed" TEXT NOT NULL,

    CONSTRAINT "acd_cbt_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "acd_cbt_attempt_answers" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "answerPayload" JSONB,
    "isCorrect" BOOLEAN,
    "awardedScore" DECIMAL(5,2),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "acd_cbt_attempt_answers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "acd_cbt_exams_tenantId_schoolId_status_idx" ON "acd_cbt_exams"("tenantId", "schoolId", "status");

-- CreateIndex
CREATE INDEX "acd_cbt_exams_subjectId_academicYearId_termId_idx" ON "acd_cbt_exams"("subjectId", "academicYearId", "termId");

-- CreateIndex
CREATE UNIQUE INDEX "acd_cbt_exams_tenantId_schoolId_id_key" ON "acd_cbt_exams"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "acd_cbt_exams_tenantId_schoolId_assessmentComponentId_key" ON "acd_cbt_exams"("tenantId", "schoolId", "assessmentComponentId");

-- CreateIndex
CREATE INDEX "acd_cbt_questions_examId_orderIndex_idx" ON "acd_cbt_questions"("examId", "orderIndex");

-- CreateIndex
CREATE INDEX "acd_cbt_options_questionId_orderIndex_idx" ON "acd_cbt_options"("questionId", "orderIndex");

-- CreateIndex
CREATE INDEX "acd_cbt_attempts_studentId_status_idx" ON "acd_cbt_attempts"("studentId", "status");

-- CreateIndex
CREATE INDEX "acd_cbt_attempts_tenantId_schoolId_status_idx" ON "acd_cbt_attempts"("tenantId", "schoolId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "acd_cbt_attempts_examId_studentId_key" ON "acd_cbt_attempts"("examId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "acd_cbt_attempts_tenantId_schoolId_id_key" ON "acd_cbt_attempts"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "acd_cbt_attempt_answers_attemptId_questionId_key" ON "acd_cbt_attempt_answers"("attemptId", "questionId");

-- AddForeignKey
ALTER TABLE "acd_cbt_exams" ADD CONSTRAINT "acd_cbt_exams_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_exams" ADD CONSTRAINT "acd_cbt_exams_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_exams" ADD CONSTRAINT "acd_cbt_exams_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_exams" ADD CONSTRAINT "acd_cbt_exams_termId_fkey" FOREIGN KEY ("termId") REFERENCES "academic_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_exams" ADD CONSTRAINT "acd_cbt_exams_tenantId_schoolId_subjectId_fkey" FOREIGN KEY ("tenantId", "schoolId", "subjectId") REFERENCES "subjects"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_exams" ADD CONSTRAINT "acd_cbt_exams_tenantId_schoolId_classId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId") REFERENCES "classes"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_exams" ADD CONSTRAINT "acd_cbt_exams_tenantId_schoolId_classId_classArmId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId", "classArmId") REFERENCES "class_arms"("tenantId", "schoolId", "classId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_exams" ADD CONSTRAINT "acd_cbt_exams_tenantId_schoolId_authorId_fkey" FOREIGN KEY ("tenantId", "schoolId", "authorId") REFERENCES "staff_profiles"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_exams" ADD CONSTRAINT "acd_cbt_exams_tenantId_schoolId_assessmentComponentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "assessmentComponentId") REFERENCES "acd_assessment_components"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_questions" ADD CONSTRAINT "acd_cbt_questions_examId_fkey" FOREIGN KEY ("examId") REFERENCES "acd_cbt_exams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_options" ADD CONSTRAINT "acd_cbt_options_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "acd_cbt_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_attempts" ADD CONSTRAINT "acd_cbt_attempts_examId_fkey" FOREIGN KEY ("examId") REFERENCES "acd_cbt_exams"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_attempts" ADD CONSTRAINT "acd_cbt_attempts_tenantId_schoolId_studentId_fkey" FOREIGN KEY ("tenantId", "schoolId", "studentId") REFERENCES "students"("tenantId", "schoolId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_attempts" ADD CONSTRAINT "acd_cbt_attempts_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_attempts" ADD CONSTRAINT "acd_cbt_attempts_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_attempt_answers" ADD CONSTRAINT "acd_cbt_attempt_answers_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "acd_cbt_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "acd_cbt_attempt_answers" ADD CONSTRAINT "acd_cbt_attempt_answers_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "acd_cbt_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Custom PostgreSQL Check Constraints for CBT Integrity
ALTER TABLE "acd_cbt_exams" ADD CONSTRAINT "chk_cbt_exam_duration" CHECK ("durationMinutes" > 0);
ALTER TABLE "acd_cbt_exams" ADD CONSTRAINT "chk_cbt_exam_marks" CHECK ("totalMarks" > 0.00 AND ("passMarks" IS NULL OR "passMarks" <= "totalMarks"));
ALTER TABLE "acd_cbt_exams" ADD CONSTRAINT "chk_cbt_exam_dates" CHECK ("startDateTime" < "endDateTime");
ALTER TABLE "acd_cbt_questions" ADD CONSTRAINT "chk_cbt_question_points" CHECK ("points" > 0.00);
ALTER TABLE "acd_cbt_attempts" ADD CONSTRAINT "chk_cbt_attempt_scores" CHECK ("totalScore" IS NULL OR "totalScore" >= 0.00);
