-- CreateEnum
CREATE TYPE "SubjectGroupStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "OfferingType" AS ENUM ('COMPULSORY', 'ELECTIVE', 'REMEDIAL');

-- CreateEnum
CREATE TYPE "OfferingStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateTable
CREATE TABLE "subject_groups" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "normalizedCode" TEXT NOT NULL,
    "description" TEXT,
    "status" "SubjectGroupStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "subject_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "class_subject_offerings" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "classArmId" TEXT,
    "subjectId" TEXT NOT NULL,
    "subjectGroupId" TEXT,
    "offeringType" "OfferingType" NOT NULL DEFAULT 'COMPULSORY',
    "periodsPerWeek" INTEGER NOT NULL,
    "status" "OfferingStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "class_subject_offerings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "subject_groups_tenantId_idx" ON "subject_groups"("tenantId");

-- CreateIndex
CREATE INDEX "subject_groups_schoolId_idx" ON "subject_groups"("schoolId");

-- CreateIndex
CREATE INDEX "subject_groups_status_idx" ON "subject_groups"("status");

-- CreateIndex
CREATE UNIQUE INDEX "subject_groups_tenantId_schoolId_id_key" ON "subject_groups"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "subject_groups_tenantId_schoolId_normalizedName_key" ON "subject_groups"("tenantId", "schoolId", "normalizedName");

-- CreateIndex
CREATE UNIQUE INDEX "subject_groups_tenantId_schoolId_normalizedCode_key" ON "subject_groups"("tenantId", "schoolId", "normalizedCode");

-- CreateIndex
CREATE INDEX "class_subject_offerings_tenantId_idx" ON "class_subject_offerings"("tenantId");

-- CreateIndex
CREATE INDEX "class_subject_offerings_schoolId_idx" ON "class_subject_offerings"("schoolId");

-- CreateIndex
CREATE INDEX "class_subject_offerings_academicYearId_idx" ON "class_subject_offerings"("academicYearId");

-- CreateIndex
CREATE INDEX "class_subject_offerings_classId_idx" ON "class_subject_offerings"("classId");

-- CreateIndex
CREATE INDEX "class_subject_offerings_classArmId_idx" ON "class_subject_offerings"("classArmId");

-- CreateIndex
CREATE INDEX "class_subject_offerings_subjectId_idx" ON "class_subject_offerings"("subjectId");

-- CreateIndex
CREATE INDEX "class_subject_offerings_subjectGroupId_idx" ON "class_subject_offerings"("subjectGroupId");

-- CreateIndex
CREATE INDEX "class_subject_offerings_status_idx" ON "class_subject_offerings"("status");

-- CreateIndex
CREATE INDEX "class_subject_offerings_cohort_lookup_idx" ON "class_subject_offerings"("tenantId", "schoolId", "academicYearId", "classId", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "class_subject_offerings_tenantId_schoolId_id_key" ON "class_subject_offerings"("tenantId", "schoolId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "class_arms_tenantId_schoolId_classId_id_key" ON "class_arms"("tenantId", "schoolId", "classId", "id");

-- Two Approved Partial Unique Indexes for Storage Engine Invariant Backstop
-- 1. Active arm-specific offering uniqueness
CREATE UNIQUE INDEX "idx_active_arm_subject_offering" ON "class_subject_offerings"("tenantId", "schoolId", "academicYearId", "classId", "classArmId", "subjectId") WHERE "status" = 'ACTIVE' AND "classArmId" IS NOT NULL;

-- 2. Active class-wide offering uniqueness
CREATE UNIQUE INDEX "idx_active_class_wide_subject_offering" ON "class_subject_offerings"("tenantId", "schoolId", "academicYearId", "classId", "subjectId") WHERE "status" = 'ACTIVE' AND "classArmId" IS NULL;

-- AddForeignKey
ALTER TABLE "subject_groups" ADD CONSTRAINT "subject_groups_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subject_groups" ADD CONSTRAINT "subject_groups_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_subject_offerings" ADD CONSTRAINT "class_subject_offerings_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_subject_offerings" ADD CONSTRAINT "class_subject_offerings_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_subject_offerings" ADD CONSTRAINT "class_subject_offerings_tenantId_schoolId_academicYearId_fkey" FOREIGN KEY ("tenantId", "schoolId", "academicYearId") REFERENCES "academic_years"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_subject_offerings" ADD CONSTRAINT "class_subject_offerings_tenantId_schoolId_classId_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId") REFERENCES "classes"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_subject_offerings" ADD CONSTRAINT "class_subject_offerings_tenantId_schoolId_classId_classArm_fkey" FOREIGN KEY ("tenantId", "schoolId", "classId", "classArmId") REFERENCES "class_arms"("tenantId", "schoolId", "classId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_subject_offerings" ADD CONSTRAINT "class_subject_offerings_tenantId_schoolId_subjectId_fkey" FOREIGN KEY ("tenantId", "schoolId", "subjectId") REFERENCES "subjects"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "class_subject_offerings" ADD CONSTRAINT "class_subject_offerings_tenantId_schoolId_subjectGroupId_fkey" FOREIGN KEY ("tenantId", "schoolId", "subjectGroupId") REFERENCES "subject_groups"("tenantId", "schoolId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
