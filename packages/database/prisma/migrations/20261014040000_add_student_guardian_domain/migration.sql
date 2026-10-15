-- Step 5A: Student Directory, Guardians & School Sequences Migration

-- CreateEnums
CREATE TYPE "StudentStatus" AS ENUM ('APPLIED', 'ACTIVE', 'INACTIVE', 'SUSPENDED', 'EXPELLED', 'GRADUATED', 'WITHDRAWN');
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE', 'OTHER');
CREATE TYPE "GuardianRelationship" AS ENUM ('FATHER', 'MOTHER', 'GUARDIAN', 'STEP_FATHER', 'STEP_MOTHER', 'UNCLE', 'AUNT', 'SIBLING', 'OTHER');

-- CreateTable students
CREATE TABLE "students" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "currentCampusId" TEXT,
    "studentNumber" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "middleName" TEXT,
    "gender" "Gender" NOT NULL DEFAULT 'MALE',
    "dateOfBirth" TIMESTAMP(3),
    "admissionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "nationality" TEXT,
    "status" "StudentStatus" NOT NULL DEFAULT 'ACTIVE',
    "photoUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "students_pkey" PRIMARY KEY ("id")
);

-- CreateTable guardians
CREATE TABLE "guardians" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "occupation" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "guardians_pkey" PRIMARY KEY ("id")
);

-- CreateTable student_guardians
CREATE TABLE "student_guardians" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "guardianId" TEXT NOT NULL,
    "relationship" "GuardianRelationship" NOT NULL DEFAULT 'GUARDIAN',
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isEmergencyContact" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "student_guardians_pkey" PRIMARY KEY ("id")
);

-- CreateTable school_sequences
CREATE TABLE "school_sequences" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "currentValue" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "school_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateIndexes on students
CREATE INDEX "students_tenantId_idx" ON "students"("tenantId");
CREATE INDEX "students_schoolId_idx" ON "students"("schoolId");
CREATE INDEX "students_currentCampusId_idx" ON "students"("currentCampusId");
CREATE INDEX "students_status_idx" ON "students"("status");
CREATE UNIQUE INDEX "students_tenantId_schoolId_id_key" ON "students"("tenantId", "schoolId", "id");
CREATE UNIQUE INDEX "students_schoolId_studentNumber_key" ON "students"("schoolId", "studentNumber");

-- CreateIndexes on guardians
CREATE INDEX "guardians_tenantId_idx" ON "guardians"("tenantId");
CREATE INDEX "guardians_email_idx" ON "guardians"("email");
CREATE INDEX "guardians_phone_idx" ON "guardians"("phone");

-- CreateIndexes on student_guardians
CREATE INDEX "student_guardians_tenantId_idx" ON "student_guardians"("tenantId");
CREATE INDEX "student_guardians_studentId_idx" ON "student_guardians"("studentId");
CREATE INDEX "student_guardians_guardianId_idx" ON "student_guardians"("guardianId");
CREATE UNIQUE INDEX "student_guardians_studentId_guardianId_key" ON "student_guardians"("studentId", "guardianId");

-- Partial Unique Index for Single Primary Guardian per student
CREATE UNIQUE INDEX "student_guardians_primary_idx" ON "student_guardians"("studentId") WHERE "isPrimary" = true;

-- CreateIndexes on school_sequences
CREATE INDEX "school_sequences_tenantId_idx" ON "school_sequences"("tenantId");
CREATE INDEX "school_sequences_schoolId_idx" ON "school_sequences"("schoolId");
CREATE UNIQUE INDEX "school_sequences_schoolId_prefix_year_key" ON "school_sequences"("schoolId", "prefix", "year");

-- AddForeignKeys
ALTER TABLE "students" ADD CONSTRAINT "students_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "students" ADD CONSTRAINT "students_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "students" ADD CONSTRAINT "students_tenantId_schoolId_currentCampusId_fkey" FOREIGN KEY ("tenantId", "schoolId", "currentCampusId") REFERENCES "campuses"("tenantId", "schoolId", "id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "guardians" ADD CONSTRAINT "guardians_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "student_guardians" ADD CONSTRAINT "student_guardians_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_guardians" ADD CONSTRAINT "student_guardians_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "student_guardians" ADD CONSTRAINT "student_guardians_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "guardians"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "school_sequences" ADD CONSTRAINT "school_sequences_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "school_sequences" ADD CONSTRAINT "school_sequences_tenantId_schoolId_fkey" FOREIGN KEY ("tenantId", "schoolId") REFERENCES "schools"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
