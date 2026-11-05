/**
 * SchoolOS v2 — Priority 2 Test Fixture Seed Script
 * 
 * Five Deferred Step 5D Browser Acceptance Obligations:
 * 1. TC-BRW-A7: Second teacher with different subject allocation (Authoring Permissions & Cohort Scoping)
 * 2. TC-BRW-B3: Principal-only and multi-role approval boundaries (Policy Mutation Role Boundary)
 * 3. TC-BRW-E3: Ineligible student cohort (Ineligible Student Access Rejection)
 * 4. TC-BRW-F1: School-specific admin queue (UserSchoolAccess scoping)
 * 5. TC-BRW-F3: Principal-only security boundary (Unauthorized Role Lifecycle Action Rejection)
 * 
 * Target: schoolos_v2_disposable_p2 ONLY.
 * Hard abort if run against any other database.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const {
  PrismaClient,
  Prisma,
  CBTExamStatus,
  CBTQuestionType,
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

const TARGET_DB = "schoolos_v2_disposable_p2";
const prisma = new PrismaClient({
  datasources: {
    db: {
      url: `postgresql://schoolos:schoolos_password@localhost:5432/${TARGET_DB}`,
    },
  },
});

async function main() {
  console.log(`=== SEEDING PRIORITY 2 FIXTURES ON '${TARGET_DB}' ===\n`);

  // 1. Mandatory safety check: Verify database identity
  const [dbIdentity] = await prisma.$queryRaw`SELECT current_database() as db;`;
  console.log(`[SAFETY CHECK] Connected to database: '${dbIdentity.db}'`);
  if (dbIdentity.db !== TARGET_DB) {
    throw new Error(
      `CRITICAL ABORT: Script attempted to run against '${dbIdentity.db}'! Expected '${TARGET_DB}'. Execution cancelled.`
    );
  }

  const ids = {
    tenantId: crypto.randomUUID(),
    schoolId: crypto.randomUUID(),
    campusId: crypto.randomUUID(),
    schoolAdminRoleId: crypto.randomUUID(),
    teacherRoleId: crypto.randomUUID(),
    principalRoleId: crypto.randomUUID(),
    studentRoleId: crypto.randomUUID(),
    
    // Teacher A (assigned to Physics SS1 Gold)
    teacherAUserId: crypto.randomUUID(),
    teacherAStaffId: crypto.randomUUID(),
    teacherAAssignmentId: crypto.randomUUID(),

    // Teacher B (assigned to Chemistry SS1 Gold, unassigned to Physics)
    teacherBUserId: crypto.randomUUID(),
    teacherBStaffId: crypto.randomUUID(),
    teacherBAssignmentId: crypto.randomUUID(),

    // Principal (Principal-only role, no admin)
    principalUserId: crypto.randomUUID(),
    principalStaffId: crypto.randomUUID(),

    // School Admin A1
    adminUserId: crypto.randomUUID(),
    adminStaffId: crypto.randomUUID(),

    // Academic hierarchy
    academicYearId: crypto.randomUUID(),
    termId: crypto.randomUUID(),
    class1Id: crypto.randomUUID(), // SS1
    arm1Id: crypto.randomUUID(),   // Gold Arm
    class2Id: crypto.randomUUID(), // SS2
    arm2Id: crypto.randomUUID(),   // Silver Arm
    subject1Id: crypto.randomUUID(), // Physics
    subject2Id: crypto.randomUUID(), // Chemistry

    // Students
    stuAUserId: crypto.randomUUID(), // Ada Eligible (SS1 Gold)
    stuAEnrollmentId: crypto.randomUUID(),

    stuBUserId: crypto.randomUUID(), // Charles Ineligible (SS2 Silver)
    stuBEnrollmentId: crypto.randomUUID(),

    // Assessment structure
    gradingScaleId: crypto.randomUUID(),
    asmtTypeId: crypto.randomUUID(),
    component1Id: crypto.randomUUID(),
    component2Id: crypto.randomUUID(),
    component3Id: crypto.randomUUID(),

    // Exams
    exam1DraftId: crypto.randomUUID(),     // Teacher A draft Physics (for TC-BRW-A7)
    exam2PublishedId: crypto.randomUUID(), // Published SS1 Physics (for TC-BRW-E3)
    exam3PendingId: crypto.randomUUID(),   // Submitted SS1 Physics (for TC-BRW-F1, TC-BRW-F3)
  };

  const passwordHash = await argon2.hash("Password123!");

  // 2. Tenant & School & Campus
  console.log("Creating Tenant, School, and Campus...");
  const tenant = await prisma.tenant.create({
    data: {
      id: ids.tenantId,
      name: "Priority 2 Tenant",
      slug: "priority2-tenant",
      status: TenantStatus.ACTIVE,
    },
  });

  const school = await prisma.school.create({
    data: {
      id: ids.schoolId,
      tenantId: tenant.id,
      name: "Priority 2 Academy",
      code: "SCH_P2A1",
      status: SchoolStatus.ACTIVE,
    },
  });

  const campus = await prisma.campus.create({
    data: {
      id: ids.campusId,
      tenantId: tenant.id,
      schoolId: school.id,
      name: "Main Campus",
      code: "CMP_P2A1",
    },
  });

  // 3. Roles
  console.log("Creating Roles...");
  const adminRole = await prisma.role.create({
    data: {
      id: ids.schoolAdminRoleId,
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

  const principalRole = await prisma.role.create({
    data: {
      id: ids.principalRoleId,
      tenantId: tenant.id,
      name: "School Principal",
      code: "PRINCIPAL",
    },
  });

  const studentRole = await prisma.role.create({
    data: {
      id: ids.studentRoleId,
      tenantId: tenant.id,
      name: "Student Candidate",
      code: "STUDENT",
    },
  });

  // 4. Academic Structure
  console.log("Creating Academic Structure...");
  const academicYear = await prisma.academicYear.create({
    data: {
      id: ids.academicYearId,
      tenantId: tenant.id,
      schoolId: school.id,
      name: "2026/2027 Academic Year",
      code: "AY26_P2",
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
      name: "First Term",
      code: "T1_P2",
      startDate: new Date("2026-09-01"),
      endDate: new Date("2026-12-15"),
      status: AcademicStatus.ACTIVE,
    },
  });

  const class1 = await prisma.class.create({
    data: {
      id: ids.class1Id,
      tenantId: tenant.id,
      schoolId: school.id,
      name: "SS 1",
      code: "SS1_P2",
    },
  });

  const arm1 = await prisma.classArm.create({
    data: {
      id: ids.arm1Id,
      tenantId: tenant.id,
      schoolId: school.id,
      classId: class1.id,
      campusId: campus.id,
      name: "Gold Arm",
      code: "GLD_P2A1",
    },
  });

  const class2 = await prisma.class.create({
    data: {
      id: ids.class2Id,
      tenantId: tenant.id,
      schoolId: school.id,
      name: "SS 2",
      code: "SS2_P2",
    },
  });

  const arm2 = await prisma.classArm.create({
    data: {
      id: ids.arm2Id,
      tenantId: tenant.id,
      schoolId: school.id,
      classId: class2.id,
      campusId: campus.id,
      name: "Silver Arm",
      code: "SLV_P2A1",
    },
  });

  const subject1 = await prisma.subject.create({
    data: {
      id: ids.subject1Id,
      tenantId: tenant.id,
      schoolId: school.id,
      name: "Physics",
      normalizedName: "physics",
      code: "PHY_P2",
      normalizedCode: "phy_p2",
    },
  });

  const subject2 = await prisma.subject.create({
    data: {
      id: ids.subject2Id,
      tenantId: tenant.id,
      schoolId: school.id,
      name: "Chemistry",
      normalizedName: "chemistry",
      code: "CHM_P2",
      normalizedCode: "chm_p2",
    },
  });

  // 5. Staff Profiles and Users
  console.log("Creating Users and Staff Profiles...");

  // Teacher A (Physics teacher)
  const teacherAUser = await prisma.user.create({
    data: {
      id: ids.teacherAUserId,
      email: "teacher.a@schoolos.test",
      passwordHash,
      firstName: "Albert",
      lastName: "TeacherA",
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

  const teacherAStaff = await prisma.staffProfile.create({
    data: {
      id: ids.teacherAStaffId,
      tenantId: tenant.id,
      schoolId: school.id,
      primaryCampusId: campus.id,
      userId: teacherAUser.id,
      staffNumber: "STF-TCH-A",
      status: StaffStatus.ACTIVE,
      firstName: "Albert",
      lastName: "TeacherA",
      gender: Gender.MALE,
      dateOfBirth: new Date("1985-05-15"),
    },
  });

  await prisma.teacherSubjectAssignment.create({
    data: {
      id: ids.teacherAAssignmentId,
      tenantId: tenant.id,
      schoolId: school.id,
      staffProfileId: teacherAStaff.id,
      academicYearId: academicYear.id,
      subjectId: subject1.id, // Physics
      classId: class1.id,     // SS1
      classArmId: arm1.id,    // Gold Arm
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  // Teacher B (Chemistry teacher, NOT assigned to Physics)
  const teacherBUser = await prisma.user.create({
    data: {
      id: ids.teacherBUserId,
      email: "teacher.b@schoolos.test",
      passwordHash,
      firstName: "Beatrice",
      lastName: "TeacherB",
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

  const teacherBStaff = await prisma.staffProfile.create({
    data: {
      id: ids.teacherBStaffId,
      tenantId: tenant.id,
      schoolId: school.id,
      primaryCampusId: campus.id,
      userId: teacherBUser.id,
      staffNumber: "STF-TCH-B",
      status: StaffStatus.ACTIVE,
      firstName: "Beatrice",
      lastName: "TeacherB",
      gender: Gender.FEMALE,
      dateOfBirth: new Date("1988-08-20"),
    },
  });

  await prisma.teacherSubjectAssignment.create({
    data: {
      id: ids.teacherBAssignmentId,
      tenantId: tenant.id,
      schoolId: school.id,
      staffProfileId: teacherBStaff.id,
      academicYearId: academicYear.id,
      subjectId: subject2.id, // Chemistry
      classId: class1.id,     // SS1
      classArmId: arm1.id,    // Gold Arm
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  // Principal (holds PRINCIPAL role strictly, NO administrative delegations)
  const principalUser = await prisma.user.create({
    data: {
      id: ids.principalUserId,
      email: "principal@schoolos.test",
      passwordHash,
      firstName: "Percy",
      lastName: "Principal",
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: "ACTIVE",
          roleAssignments: { create: { roleId: principalRole.id } },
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

  const principalStaff = await prisma.staffProfile.create({
    data: {
      id: ids.principalStaffId,
      tenantId: tenant.id,
      schoolId: school.id,
      primaryCampusId: campus.id,
      userId: principalUser.id,
      staffNumber: "STF-PRIN",
      status: StaffStatus.ACTIVE,
      firstName: "Percy",
      lastName: "Principal",
      gender: Gender.MALE,
      dateOfBirth: new Date("1975-03-10"),
    },
  });

  // School Administrator A1 (holds SCHOOL_ADMIN role)
  const adminUser = await prisma.user.create({
    data: {
      id: ids.adminUserId,
      email: "admin.a1@schoolos.test",
      passwordHash,
      firstName: "Sarah",
      lastName: "AdminA1",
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
      staffNumber: "STF-ADM-A1",
      status: StaffStatus.ACTIVE,
      firstName: "Sarah",
      lastName: "AdminA1",
      gender: Gender.FEMALE,
      dateOfBirth: new Date("1982-11-14"),
    },
  });

  // 6. Students (Eligible SS1 Gold and Ineligible SS2 Silver)
  console.log("Creating Student Candidates...");

  // Student A: Ada Eligible (SS1 Gold)
  const stuAUser = await prisma.user.create({
    data: {
      id: ids.stuAUserId,
      email: "student.eligible@schoolos.test",
      passwordHash,
      firstName: "Ada",
      lastName: "Eligible",
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: "ACTIVE",
          roleAssignments: { create: { roleId: studentRole.id } },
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

  const stuA = await prisma.student.create({
    data: {
      id: stuAUser.id,
      tenantId: tenant.id,
      schoolId: school.id,
      currentCampusId: campus.id,
      studentNumber: "STU-P2-ELIGIBLE",
      firstName: "Ada",
      lastName: "Eligible",
      status: StudentStatus.ACTIVE,
    },
  });

  await prisma.studentEnrollment.create({
    data: {
      id: ids.stuAEnrollmentId,
      tenantId: tenant.id,
      schoolId: school.id,
      studentId: stuA.id,
      academicYearId: academicYear.id,
      campusId: campus.id,
      classId: class1.id, // SS1
      classArmId: arm1.id, // Gold Arm
      status: EnrollmentStatus.ACTIVE,
      enrollmentDate: new Date("2026-09-01"),
    },
  });

  // Student B: Charles Ineligible (SS2 Silver)
  const stuBUser = await prisma.user.create({
    data: {
      id: ids.stuBUserId,
      email: "student.ineligible@schoolos.test",
      passwordHash,
      firstName: "Charles",
      lastName: "Ineligible",
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: "ACTIVE",
          roleAssignments: { create: { roleId: studentRole.id } },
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

  const stuB = await prisma.student.create({
    data: {
      id: stuBUser.id,
      tenantId: tenant.id,
      schoolId: school.id,
      currentCampusId: campus.id,
      studentNumber: "STU-P2-INELIGIBLE",
      firstName: "Charles",
      lastName: "Ineligible",
      status: StudentStatus.ACTIVE,
    },
  });

  await prisma.studentEnrollment.create({
    data: {
      id: ids.stuBEnrollmentId,
      tenantId: tenant.id,
      schoolId: school.id,
      studentId: stuB.id,
      academicYearId: academicYear.id,
      campusId: campus.id,
      classId: class2.id, // SS2
      classArmId: arm2.id, // Silver Arm
      status: EnrollmentStatus.ACTIVE,
      enrollmentDate: new Date("2026-09-01"),
    },
  });

  // 7. Assessment Component (for Gradebook linking)
  console.log("Creating Assessment Component...");
  const gradingScale = await prisma.gradingScale.create({
    data: {
      id: ids.gradingScaleId,
      tenantId: tenant.id,
      schoolId: school.id,
      name: "Standard WAEC Scale",
      code: "WAEC_P2",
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

  const asmtType = await prisma.assessmentType.create({
    data: {
      id: ids.asmtTypeId,
      tenantId: tenant.id,
      schoolId: school.id,
      name: "Continuous Assessment",
      code: "CA_P2",
    },
  });

  const component1 = await prisma.assessmentComponent.create({
    data: {
      id: ids.component1Id,
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: class1.id,
      classArmId: arm1.id,
      subjectId: subject1.id,
      assessmentTypeId: asmtType.id,
      title: "CBT Objective Test 1",
      maxScore: new Prisma.Decimal("20.00"),
      weight: new Prisma.Decimal("100.00"),
      sequenceOrder: 1,
    },
  });

  // 8. Examinations
  console.log("Creating Examinations...");

  // Exam 1: DRAFT (Authored by Teacher A for Physics SS1 Gold) — For TC-BRW-A7
  const exam1Questions = [
    {
      id: crypto.randomUUID(),
      questionType: CBTQuestionType.SINGLE_CHOICE,
      questionText: "What is the SI unit of force?",
      points: new Prisma.Decimal("10.00"),
      orderIndex: 0,
      options: {
        create: [
          { id: crypto.randomUUID(), content: "Newton", isCorrect: true, orderIndex: 0 },
          { id: crypto.randomUUID(), content: "Joule", isCorrect: false, orderIndex: 1 },
          { id: crypto.randomUUID(), content: "Watt", isCorrect: false, orderIndex: 2 },
          { id: crypto.randomUUID(), content: "Pascal", isCorrect: false, orderIndex: 3 },
        ],
      },
    },
    {
      id: crypto.randomUUID(),
      questionType: CBTQuestionType.SINGLE_CHOICE,
      questionText: "Which instrument measures electric current?",
      points: new Prisma.Decimal("10.00"),
      orderIndex: 1,
      options: {
        create: [
          { id: crypto.randomUUID(), content: "Ammeter", isCorrect: true, orderIndex: 0 },
          { id: crypto.randomUUID(), content: "Voltmeter", isCorrect: false, orderIndex: 1 },
          { id: crypto.randomUUID(), content: "Barometer", isCorrect: false, orderIndex: 2 },
          { id: crypto.randomUUID(), content: "Ohmmeter", isCorrect: false, orderIndex: 3 },
        ],
      },
    },
  ];

  const exam1 = await prisma.cBTExam.create({
    data: {
      id: ids.exam1DraftId,
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: class1.id,
      classArmId: arm1.id,
      subjectId: subject1.id,
      assessmentComponentId: component1.id,
      authorId: teacherAStaff.id,
      title: "SS1 Physics Test 1 (Teacher A Draft)",
      instructions: "Answer all questions carefully.",
      durationMinutes: 45,
      totalMarks: new Prisma.Decimal("20.00"),
      passMarks: new Prisma.Decimal("10.00"),
      startDateTime: new Date("2026-11-05T09:00:00Z"),
      endDateTime: new Date("2026-11-05T18:00:00Z"),
      status: CBTExamStatus.DRAFT,
      version: 1,
      questions: { create: exam1Questions },
    },
  });

  // Exam 2: PUBLISHED (Physics SS1 Gold, starts now, ends future) — For TC-BRW-E3
  const exam2QuestionData = [
    {
      id: crypto.randomUUID(),
      questionType: CBTQuestionType.SINGLE_CHOICE,
      questionText: "What is the speed of light in vacuum?",
      points: 10,
      orderIndex: 0,
      options: [
        { id: crypto.randomUUID(), content: "3.0 x 10^8 m/s", isCorrect: true, orderIndex: 0 },
        { id: crypto.randomUUID(), content: "3.0 x 10^6 m/s", isCorrect: false, orderIndex: 1 },
      ],
    },
    {
      id: crypto.randomUUID(),
      questionType: CBTQuestionType.SINGLE_CHOICE,
      questionText: "Which law states that force equals mass times acceleration?",
      points: 10,
      orderIndex: 1,
      options: [
        { id: crypto.randomUUID(), content: "Newton's Second Law", isCorrect: true, orderIndex: 0 },
        { id: crypto.randomUUID(), content: "Newton's First Law", isCorrect: false, orderIndex: 1 },
      ],
    },
  ];

  const exam2 = await prisma.cBTExam.create({
    data: {
      id: ids.exam2PublishedId,
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: class1.id,
      classArmId: arm1.id,
      subjectId: subject1.id,
      assessmentComponentId: null,
      authorId: teacherAStaff.id,
      title: "SS1 Physics Term Examination (Published)",
      instructions: "Official CBT examination for SS1 Gold Arm candidates.",
      durationMinutes: 45,
      totalMarks: new Prisma.Decimal("20.00"),
      passMarks: new Prisma.Decimal("10.00"),
      startDateTime: new Date(Date.now() - 3600000), // Started 1h ago
      endDateTime: new Date(Date.now() + 10800000),  // Ends in 3h
      status: CBTExamStatus.PUBLISHED,
      publishedPayload: { questions: exam2QuestionData },
      version: 2,
      questions: {
        create: exam2QuestionData.map((q) => ({
          id: q.id,
          questionType: q.questionType,
          questionText: q.questionText,
          points: new Prisma.Decimal(q.points),
          orderIndex: q.orderIndex,
          options: {
            create: q.options.map((o) => ({
              id: o.id,
              content: o.content,
              isCorrect: o.isCorrect,
              orderIndex: o.orderIndex,
            })),
          },
        })),
      },
    },
  });

  // Exam 3: PENDING_APPROVAL (Authored by Teacher A, submitted) — For TC-BRW-F1, TC-BRW-F3
  const exam3 = await prisma.cBTExam.create({
    data: {
      id: ids.exam3PendingId,
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: class1.id,
      classArmId: arm1.id,
      subjectId: subject1.id,
      assessmentComponentId: null,
      authorId: teacherAStaff.id,
      title: "SS1 Physics Mid-Term Examination (Pending Approval)",
      instructions: "Submitted for administrative review and publication.",
      durationMinutes: 45,
      totalMarks: new Prisma.Decimal("20.00"),
      passMarks: new Prisma.Decimal("10.00"),
      startDateTime: new Date(Date.now() + 86400000),  // Tomorrow
      endDateTime: new Date(Date.now() + 172800000), // Day after
      status: CBTExamStatus.PENDING_APPROVAL,
      submittedBy: teacherAUser.id,
      submittedAt: new Date(),
      version: 1,
      questions: {
        create: [
          {
            id: crypto.randomUUID(),
            questionType: CBTQuestionType.SINGLE_CHOICE,
            questionText: "What is acceleration due to gravity on Earth roughly?",
            points: new Prisma.Decimal("20.00"),
            orderIndex: 0,
            options: {
              create: [
                { id: crypto.randomUUID(), content: "9.8 m/s^2", isCorrect: true, orderIndex: 0 },
                { id: crypto.randomUUID(), content: "15 m/s^2", isCorrect: false, orderIndex: 1 },
              ],
            },
          },
        ],
      },
    },
  });

  // 9. Persist IDs for the test execution harness
  fs.writeFileSync(
    path.join(__dirname, "priority2-fixture-ids.json"),
    JSON.stringify(ids, null, 2)
  );
  console.log(`\n✓ Fixture IDs written to scripts/priority2-fixture-ids.json`);
  console.log("=== FIXTURE PROVISIONING COMPLETED SUCCESSFULLY ===");
}

main()
  .catch((e) => {
    console.error("Fixture provisioning error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
