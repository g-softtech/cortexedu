/**
 * SchoolOS v2 — Step 5G Stage 6 E2E Test Fixture Seed Script (UUID v4 Compliant)
 * 
 * Target: schoolos_v2_disposable_e2e ONLY.
 * Hard abort if run against any other database.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const {
  PrismaClient,
  Prisma,
  CBTExamStatus,
  CBTAttemptStatus,
  CBTQuestionType,
  ScoreProvenance,
  EnrollmentStatus,
  StudentStatus,
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
  Gender,
  PlatformRole,
  StaffStatus,
  AssignmentRole,
  AssignmentStatus,
} = require("../apps/api/node_modules/@schoolos/database");
const argon2 = require("../apps/api/node_modules/argon2");

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: "postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_disposable_e2e",
    },
  },
});

async function main() {
  console.log("=== SEEDING STAGE 6 DISPOSABLE E2E FIXTURES (UUID-COMPLIANT) ===");

  // 1. Mandatory safety check: Verify database identity
  const [dbIdentity] = await prisma.$queryRaw`SELECT current_database() as db;`;
  console.log(`[SAFETY CHECK] Connected to database: '${dbIdentity.db}'`);
  if (dbIdentity.db !== "schoolos_v2_disposable_e2e") {
    throw new Error(
      `CRITICAL ABORT: Script attempted to run against '${dbIdentity.db}'! Expected 'schoolos_v2_disposable_e2e'. Execution cancelled.`
    );
  }


  const ids = {
    tenantId: crypto.randomUUID(),
    schoolId: crypto.randomUUID(),
    campusId: crypto.randomUUID(),
    adminRoleId: crypto.randomUUID(),
    teacherRoleId: crypto.randomUUID(),
    adminUserId: crypto.randomUUID(),
    adminStaffId: crypto.randomUUID(),
    teacherUserId: crypto.randomUUID(),
    teacherStaffId: crypto.randomUUID(),
    academicYearId: crypto.randomUUID(),
    termId: crypto.randomUUID(),
    classId: crypto.randomUUID(),
    classArmId: crypto.randomUUID(),
    subjectId: crypto.randomUUID(),
    assignmentId: crypto.randomUUID(),
    gradingScaleId: crypto.randomUUID(),
    asmtTypeId: crypto.randomUUID(),
    componentId: crypto.randomUUID(),
    examId: crypto.randomUUID(),
    stu1UserId: crypto.randomUUID(),
    stu1EnrollmentId: crypto.randomUUID(),
    stu1AttemptId: crypto.randomUUID(),
    stu2UserId: crypto.randomUUID(),
    stu2EnrollmentId: crypto.randomUUID(),
    stu3UserId: crypto.randomUUID(),
    stu3EnrollmentId: crypto.randomUUID(),
    stu3AttemptId: crypto.randomUUID(),
    stu3SubjectResultId: crypto.randomUUID(),
    stu3ScoreId: crypto.randomUUID(),
    stu4UserId: crypto.randomUUID(),
    stu4EnrollmentAId: crypto.randomUUID(),
    stu4EnrollmentBId: crypto.randomUUID(),
    stu4AttemptId: crypto.randomUUID(),
  };

  const passwordHash = await argon2.hash("Password123!");

  // 2. Tenant & School & Campus
  const tenant = await prisma.tenant.create({
    data: {
      id: ids.tenantId,
      name: "Stage 6 Sync Tenant",
      slug: "stage6-sync-tenant",
      status: TenantStatus.ACTIVE,
    },
  });

  const school = await prisma.school.create({
    data: {
      id: ids.schoolId,
      tenantId: tenant.id,
      name: "Stage 6 Sync School",
      code: "SCH_S6SYNC",
      status: SchoolStatus.ACTIVE,
    },
  });

  const campus = await prisma.campus.create({
    data: {
      id: ids.campusId,
      tenantId: tenant.id,
      schoolId: school.id,
      name: "Main Campus",
      code: "CMP_S6SYNC",
    },
  });

  // 3. Roles
  const adminRole = await prisma.role.create({
    data: {
      id: ids.adminRoleId,
      tenantId: tenant.id,
      name: "School Administrator",
      code: "SCHOOL_ADMIN",
    },
  });

  const teacherRole = await prisma.role.create({
    data: {
      id: ids.teacherRoleId,
      tenantId: tenant.id,
      name: "Subject Teacher",
      code: "TEACHER",
    },
  });

  // 4. Admin User & Staff
  const adminUser = await prisma.user.create({
    data: {
      id: ids.adminUserId,
      email: "sync.admin@schoolos.test",
      passwordHash,
      firstName: "Sync",
      lastName: "Admin",
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: "ACTIVE",
          roleAssignments: { create: { roleId: adminRole.id } },
        },
      },
      schoolAccess: {
        create: {
          tenantId: tenant.id,
          schoolId: school.id,
          campusId: null, // school-wide
          status: "ACTIVE",
        },
      },
    },
  });

  const adminStaff = await prisma.staffProfile.create({
    data: {
      id: ids.adminStaffId,
      tenantId: tenant.id,
      schoolId: school.id,
      primaryCampusId: campus.id,
      userId: adminUser.id,
      staffNumber: "STF-SYNC-ADM",
      status: StaffStatus.ACTIVE,
      firstName: "Sync",
      lastName: "Admin",
      gender: Gender.FEMALE,
      dateOfBirth: new Date("1982-04-12"),
    },
  });

  // 5. Teacher User & Staff
  const teacherUser = await prisma.user.create({
    data: {
      id: ids.teacherUserId,
      email: "sync.teacher@schoolos.test",
      passwordHash,
      firstName: "Sync",
      lastName: "Teacher",
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: "ACTIVE",
          roleAssignments: { create: { roleId: teacherRole.id } },
        },
      },
      schoolAccess: {
        create: {
          tenantId: tenant.id,
          schoolId: school.id,
          campusId: campus.id,
          status: "ACTIVE",
        },
      },
    },
  });

  const teacherStaff = await prisma.staffProfile.create({
    data: {
      id: ids.teacherStaffId,
      tenantId: tenant.id,
      schoolId: school.id,
      primaryCampusId: campus.id,
      userId: teacherUser.id,
      staffNumber: "STF-SYNC-TCH",
      status: StaffStatus.ACTIVE,
      firstName: "Sync",
      lastName: "Teacher",
      gender: Gender.MALE,
      dateOfBirth: new Date("1986-09-24"),
    },
  });

  // 6. Academic Hierarchy
  const academicYear = await prisma.academicYear.create({
    data: {
      id: ids.academicYearId,
      tenantId: tenant.id,
      schoolId: school.id,
      name: "2026/2027 Sync Session",
      code: "AY26_SYNC",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2027-07-31"),
      status: AcademicStatus.ACTIVE,
    },
  });

  const term = await prisma.academicTerm.create({
    data: {
      id: ids.termId,
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      name: "First Term Sync",
      code: "T1_SYNC",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2026-12-15"),
      status: AcademicStatus.ACTIVE,
    },
  });

  const cls = await prisma.class.create({
    data: {
      id: ids.classId,
      tenantId: tenant.id,
      schoolId: school.id,
      name: "SS 1 Sync",
      code: "SS1_SYNC",
    },
  });

  const arm = await prisma.classArm.create({
    data: {
      id: ids.classArmId,
      tenantId: tenant.id,
      schoolId: school.id,
      classId: cls.id,
      campusId: campus.id,
      name: "Gold Arm",
      code: "GLD_SYNC",
    },
  });

  const subject = await prisma.subject.create({
    data: {
      id: ids.subjectId,
      tenantId: tenant.id,
      schoolId: school.id,
      name: "Physics Sync",
      normalizedName: "physics sync",
      code: "PHY_SYNC",
      normalizedCode: "phy_sync",
    },
  });

  const assignment = await prisma.teacherSubjectAssignment.create({
    data: {
      id: ids.assignmentId,
      tenantId: tenant.id,
      schoolId: school.id,
      staffProfileId: teacherStaff.id,
      academicYearId: academicYear.id,
      subjectId: subject.id,
      classId: cls.id,
      classArmId: arm.id,
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  // 7. Grading Scale
  const gradingScale = await prisma.gradingScale.create({
    data: {
      id: ids.gradingScaleId,
      tenantId: tenant.id,
      schoolId: school.id,
      name: "Standard WAEC Scale",
      code: "WAEC_SYNC",
    },
  });

  await prisma.gradeBoundary.createMany({
    data: [
      {
        tenantId: tenant.id,
        schoolId: school.id,
        gradingScaleId: gradingScale.id,
        letterGrade: "A",
        minScore: new Prisma.Decimal("70.00"),
        maxScore: new Prisma.Decimal("100.00"),
        gradePoint: new Prisma.Decimal("5.00"),
        remark: "Distinction",
        sequenceOrder: 1,
      },
      {
        tenantId: tenant.id,
        schoolId: school.id,
        gradingScaleId: gradingScale.id,
        letterGrade: "C",
        minScore: new Prisma.Decimal("50.00"),
        maxScore: new Prisma.Decimal("69.99"),
        gradePoint: new Prisma.Decimal("3.00"),
        remark: "Credit",
        sequenceOrder: 2,
      },
      {
        tenantId: tenant.id,
        schoolId: school.id,
        gradingScaleId: gradingScale.id,
        letterGrade: "F",
        minScore: new Prisma.Decimal("0.00"),
        maxScore: new Prisma.Decimal("49.99"),
        gradePoint: new Prisma.Decimal("0.00"),
        remark: "Fail",
        sequenceOrder: 3,
      },
    ],
  });

  await prisma.academicGradingConfig.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      termId: term.id,
      gradingScaleId: gradingScale.id,
    },
  });

  // 8. Assessment Component
  const asmtType = await prisma.assessmentType.create({
    data: {
      id: ids.asmtTypeId,
      tenantId: tenant.id,
      schoolId: school.id,
      name: "Continuous Assessment",
      code: "CA_SYNC",
    },
  });

  const component = await prisma.assessmentComponent.create({
    data: {
      id: ids.componentId,
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: cls.id,
      classArmId: arm.id,
      subjectId: subject.id,
      assessmentTypeId: asmtType.id,
      title: "CBT CA",
      maxScore: new Prisma.Decimal("20.00"),
      weight: new Prisma.Decimal("100.00"),
      sequenceOrder: 1,
    },
  });

  // 9. CBT Exam
  const exam = await prisma.cBTExam.create({
    data: {
      id: ids.examId,
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      termId: term.id,
      subjectId: subject.id,
      classId: cls.id,
      classArmId: arm.id,
      authorId: teacherStaff.id,
      title: "E2E SYNCHRONIZATION VERIFICATION EXAM",
      instructions: "Answer all 2 questions carefully.",
      durationMinutes: 45,
      totalMarks: new Prisma.Decimal("20.00"),
      passMarks: new Prisma.Decimal("10.00"),
      startDateTime: new Date("2026-10-01T08:00:00Z"),
      endDateTime: new Date("2026-10-15T18:00:00Z"),
      status: CBTExamStatus.CLOSED,
      assessmentComponentId: component.id,
      randomizeQuestions: false,
      randomizeOptions: false,
    },
  });

  await prisma.cBTQuestion.create({
    data: {
      examId: exam.id,
      questionType: CBTQuestionType.SINGLE_CHOICE,
      questionText: "What is velocity?",
      points: new Prisma.Decimal("10.00"),
      orderIndex: 0,
      options: {
        create: [
          { content: "Rate of change of displacement", isCorrect: true },
          { content: "Rate of change of speed", isCorrect: false },
        ],
      },
    },
  });

  await prisma.cBTQuestion.create({
    data: {
      examId: exam.id,
      questionType: CBTQuestionType.SINGLE_CHOICE,
      questionText: "What is acceleration?",
      points: new Prisma.Decimal("10.00"),
      orderIndex: 1,
      options: {
        create: [
          { content: "Rate of change of velocity", isCorrect: true },
          { content: "Total distance divided by time", isCorrect: false },
        ],
      },
    },
  });

  // 10. Students
  async function createCandidate(userId, num, firstName, lastName) {
    const u = await prisma.user.create({
      data: {
        id: userId,
        email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}@schoolos.test`,
        passwordHash,
        firstName,
        lastName,
        platformRole: PlatformRole.USER,
        tenantMemberships: { create: { tenantId: tenant.id, status: "ACTIVE" } },
        schoolAccess: { create: { tenantId: tenant.id, schoolId: school.id, campusId: campus.id, status: "ACTIVE" } },
      },
    });

    const stu = await prisma.student.create({
      data: {
        id: u.id,
        tenantId: tenant.id,
        schoolId: school.id,
        currentCampusId: campus.id,
        studentNumber: num,
        firstName,
        lastName,
        status: StudentStatus.ACTIVE,
      },
    });

    return { user: u, student: stu };
  }

  // Student 1: Ingestion Candidate
  const s1 = await createCandidate(ids.stu1UserId, "STU_SYNC_01", "Isaac", "Newton");
  await prisma.studentEnrollment.create({
    data: {
      id: ids.stu1EnrollmentId,
      tenantId: tenant.id,
      schoolId: school.id,
      studentId: s1.student.id,
      academicYearId: academicYear.id,
      classId: cls.id,
      classArmId: arm.id,
      campusId: campus.id,
      status: EnrollmentStatus.ACTIVE,
      enrollmentDate: new Date("2026-09-01T08:00:00Z"),
    },
  });

  await prisma.cBTAttempt.create({
    data: {
      id: ids.stu1AttemptId,
      tenantId: tenant.id,
      schoolId: school.id,
      examId: exam.id,
      studentId: s1.student.id,
      status: CBTAttemptStatus.SUBMITTED,
      startedAt: new Date("2026-10-01T10:00:00Z"),
      deadline: new Date("2026-10-01T10:45:00Z"),
      submittedAt: new Date("2026-10-01T10:30:00Z"),
      totalScore: new Prisma.Decimal("20.00"),
      percentage: new Prisma.Decimal("100.00"),
      isPassed: true,
      seed: "12345",
    },
  });

  // Student 2: Unattempted Candidate
  const s2 = await createCandidate(ids.stu2UserId, "STU_SYNC_02", "Albert", "Einstein");
  await prisma.studentEnrollment.create({
    data: {
      id: ids.stu2EnrollmentId,
      tenantId: tenant.id,
      schoolId: school.id,
      studentId: s2.student.id,
      academicYearId: academicYear.id,
      classId: cls.id,
      classArmId: arm.id,
      campusId: campus.id,
      status: EnrollmentStatus.ACTIVE,
      enrollmentDate: new Date("2026-09-01T08:00:00Z"),
    },
  });

  // Student 3: Manual Override Candidate
  const s3 = await createCandidate(ids.stu3UserId, "STU_SYNC_03", "Marie", "Curie");
  const enr3 = await prisma.studentEnrollment.create({
    data: {
      id: ids.stu3EnrollmentId,
      tenantId: tenant.id,
      schoolId: school.id,
      studentId: s3.student.id,
      academicYearId: academicYear.id,
      classId: cls.id,
      classArmId: arm.id,
      campusId: campus.id,
      status: EnrollmentStatus.ACTIVE,
      enrollmentDate: new Date("2026-09-01T08:00:00Z"),
    },
  });

  await prisma.cBTAttempt.create({
    data: {
      id: ids.stu3AttemptId,
      tenantId: tenant.id,
      schoolId: school.id,
      examId: exam.id,
      studentId: s3.student.id,
      status: CBTAttemptStatus.SUBMITTED,
      startedAt: new Date("2026-10-01T11:00:00Z"),
      deadline: new Date("2026-10-01T11:45:00Z"),
      submittedAt: new Date("2026-10-01T11:25:00Z"),
      totalScore: new Prisma.Decimal("10.00"),
      percentage: new Prisma.Decimal("50.00"),
      isPassed: true,
      seed: "54321",
    },
  });

  const sr3 = await prisma.subjectResult.create({
    data: {
      id: ids.stu3SubjectResultId,
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      termId: term.id,
      enrollmentId: enr3.id,
      subjectId: subject.id,
      gradingScaleId: gradingScale.id,
      totalScore: new Prisma.Decimal("18.00"),
      letterGrade: "A",
      remark: "Distinction",
    },
  });

  await prisma.assessmentScore.create({
    data: {
      id: ids.stu3ScoreId,
      tenantId: tenant.id,
      schoolId: school.id,
      subjectResultId: sr3.id,
      assessmentComponentId: component.id,
      score: new Prisma.Decimal("18.00"),
      maxScore: new Prisma.Decimal("20.00"),
      weight: new Prisma.Decimal("100.00"),
      provenance: ScoreProvenance.CBT_MANUAL_OVERRIDE,
    },
  });

  // Student 4: Ambiguous Historical Enrollment Candidate
  const s4 = await createCandidate(ids.stu4UserId, "STU_SYNC_04", "Galileo", "Galilei");
  await prisma.studentEnrollment.create({
    data: {
      id: ids.stu4EnrollmentAId,
      tenantId: tenant.id,
      schoolId: school.id,
      studentId: s4.student.id,
      academicYearId: academicYear.id,
      classId: cls.id,
      classArmId: arm.id,
      campusId: campus.id,
      status: EnrollmentStatus.TRANSFERRED,
      enrollmentDate: new Date("2026-09-01T08:00:00Z"),
      exitDate: new Date("2026-10-20T00:00:00Z"),
    },
  });

  await prisma.studentEnrollment.create({
    data: {
      id: ids.stu4EnrollmentBId,
      tenantId: tenant.id,
      schoolId: school.id,
      studentId: s4.student.id,
      academicYearId: academicYear.id,
      classId: cls.id,
      classArmId: arm.id,
      campusId: campus.id,
      status: EnrollmentStatus.ACTIVE,
      enrollmentDate: new Date("2026-09-15T08:00:00Z"),
      exitDate: null,
    },
  });

  await prisma.cBTAttempt.create({
    data: {
      id: ids.stu4AttemptId,
      tenantId: tenant.id,
      schoolId: school.id,
      examId: exam.id,
      studentId: s4.student.id,
      status: CBTAttemptStatus.SUBMITTED,
      startedAt: new Date("2026-10-10T14:00:00Z"),
      deadline: new Date("2026-10-10T14:45:00Z"),
      submittedAt: new Date("2026-10-10T14:35:00Z"),
      totalScore: new Prisma.Decimal("15.00"),
      percentage: new Prisma.Decimal("75.00"),
      isPassed: true,
      seed: "67890",
    },
  });

  fs.writeFileSync(path.join(__dirname, "fixture-ids.json"), JSON.stringify(ids, null, 2));
  console.log("✓ Fixture UUIDs saved to scripts/fixture-ids.json");
  console.log("\n=== FIXTURE SEEDING COMPLETED SUCCESSFULLY ===");
}

main()
  .catch((err) => {
    console.error("FATAL ERROR IN SEED SCRIPT:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
