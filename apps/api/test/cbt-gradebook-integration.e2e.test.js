/**
 * SchoolOS v2 — Step 5G Stage 5 Comprehensive Automated Integration & Concurrency Test Suite
 * File: apps/api/test/cbt-gradebook-integration.e2e.test.js
 *
 * Full 24-Test Matrix as mandated by Section 14 of
 * docs/STEP_5G_CBT_GRADEBOOK_INTEGRATION_DESIGN_CONTRACT.md:
 *
 * 1. Closed-Examination Enforcement (4 tests):
 *    - Test 1: saveAnswer rejected with 409 EXAM_NOT_ACTIVE when exam status is CLOSED.
 *    - Test 2: submitAttempt returns stored score idempotently (200 OK) if already settled.
 *    - Test 3: submitAttempt rejected with 409 EXAM_CLOSED if attempt unfinalized on closed exam.
 *    - Test 4: Atomic CAS predicate in saveAnswerCAS and finalizeAttemptCAS blocks mutation if exam status changes concurrently.
 *
 * 2. Active-Attempt Settlement (3 tests):
 *    - Test 5: Automatic settlement of deadline-expired in-progress attempts on closure (grades saved answers, transitions to TIMED_OUT).
 *    - Test 6: Ordinary closure rejected with 409 ACTIVE_ATTEMPTS_RUNNING when active unexpired attempts exist.
 *    - Test 7: Administrative forced closure (forceClose: true) finalizes unexpired attempts at serverNow with CBTAuditLog.
 *
 * 3. Forced-Closure RBAC (2 tests):
 *    - Test 8: Non-admin teacher attempting forceClose: true is rejected with 403 ADMINISTRATIVE_AUTHORITY_REQUIRED.
 *    - Test 9: Administrator with active access succeeds with forceClose: true when providing adequate justification (>= 5 chars).
 *
 * 4. Functional Ingestion (5 tests):
 *    - Test 10: Proportional score scaling (raw / total) * maxScore.
 *    - Test 11: Zero score (0.00 / total -> 0.00 scaled).
 *    - Test 12: Perfect score (total / total -> maxScore).
 *    - Test 13: Fractional half-up rounding (ROUND_HALF_UP to 2 decimal places).
 *    - Test 14: Unattempted candidate handling (score: null, zero penalty, isAbsent: false).
 *
 * 5. Eligibility & Locks (3 tests):
 *    - Test 15: Missing assessment component configuration rejects ingestion.
 *    - Test 16: Locked gradebook rejection (409 GRADEBOOK_LOCKED on SUBMITTED, APPROVED, PUBLISHED).
 *    - Test 17: Component scope mismatch rejection (422 COMPONENT_SCOPE_MISMATCH).
 *
 * 6. Idempotency, Retries & Concurrency (3 tests):
 *    - Test 18: Repeated sync execution without exam reopening creates zero duplicate score rows and zero duplicate audit logs.
 *    - Test 19: Simultaneous sync and draft save serialized via parent Class mutex lock (lockParentClass).
 *    - Test 20: Atomic transaction rollback on simulated fault with zero partial score persistence.
 *
 * 7. Override Protection & Cancellation (2 tests):
 *    - Test 21: Subsequent CBT sync preserves CBT_MANUAL_OVERRIDE score and status SKIPPED_OVERRIDE.
 *    - Test 22: Attempt cancellation resets Gradebook score to null while strictly preserving provenance = CBT.
 *
 * 8. Recalculation & Security (2 tests):
 *    - Test 23: Automatic SubjectResult recalculation (total score, letter grade, remark, rankings).
 *    - Test 24: Cross-tenant and cross-school synchronization access strictly rejected.
 */

process.env.DATABASE_URL = "postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test";
process.env.DIRECT_URL = "postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test";

const assert = require("assert");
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
  WorkflowStatus,
  CBTAuditAction,
} = require("@schoolos/database");

const { GradebookConfigRepository } = require("../dist/modules/gradebook-config/repositories/gradebook-config.repository.js");
const { ResultsEngineService } = require("../dist/modules/gradebook-config/services/results-engine.service.js");
const { CBTGradebookIntegrationService } = require("../dist/modules/cbt/services/cbt-gradebook-integration.service.js");
const { CBTRepository } = require("../dist/modules/cbt/repositories/cbt.repository.js");
const { CBTExamService } = require("../dist/modules/cbt/services/cbt-exam.service.js");
const { CBTAttemptService } = require("../dist/modules/cbt/services/cbt-attempt.service.js");
const { CBTRandomizerService } = require("../dist/modules/cbt/services/cbt-randomizer.service.js");
const { TeacherGradebookRepository } = require("../dist/modules/teacher-gradebook/repositories/teacher-gradebook.repository.js");
const { TeacherGradebookService } = require("../dist/modules/teacher-gradebook/services/teacher-gradebook.service.js");

const prisma = new PrismaClient({
  datasources: {
    db: { url: process.env.DATABASE_URL },
  },
});

async function runStage5ComprehensiveIntegrationTests() {
  console.log("=== STARTING STEP 5G STAGE 5 COMPREHENSIVE INTEGRATION & CONCURRENCY TEST SUITE ===\n");

  // 1. Safety Check: Verify live test database identity
  const [dbIdentity] = await prisma.$queryRaw`SELECT current_database() as db;`;
  console.log(`[SAFETY CHECK] Verified database: ${dbIdentity.db}`);
  if (dbIdentity.db !== "schoolos_v2_test") {
    throw new Error(`CRITICAL ABORT: Running against '${dbIdentity.db}'! Expected 'schoolos_v2_test'.`);
  }

  // Instantiate services
  const configRepo = new GradebookConfigRepository();
  const resultsEngine = new ResultsEngineService(configRepo);
  const integrationService = new CBTGradebookIntegrationService(resultsEngine);
  const cbtRepo = new CBTRepository();
  const examService = new CBTExamService(cbtRepo, integrationService);
  const randomizer = new CBTRandomizerService();
  const attemptService = new CBTAttemptService(cbtRepo, randomizer);
  const teacherRepo = new TeacherGradebookRepository();
  const teacherService = new TeacherGradebookService(teacherRepo, resultsEngine);

  const runSuffix = Math.floor(Math.random() * 89999 + 10000).toString();
  const cleanup = {
    tenantIds: [],
    schoolIds: [],
    academicYearIds: [],
    academicTermIds: [],
    classIds: [],
    classArmIds: [],
    subjectIds: [],
    staffProfileIds: [],
    studentIds: [],
    userIds: [],
    examIds: [],
    assignmentIds: [],
    componentIds: [],
    typeIds: [],
    gradingScaleIds: [],
    roleIds: [],
  };

  let totalTests = 0;
  let passedTests = 0;

  async function test(name, fn) {
    totalTests++;
    try {
      await fn();
      console.log(`  ✓ [${totalTests}/24] ${name}`);
      passedTests++;
    } catch (err) {
      console.error(`  ✗ [${totalTests}/24] ${name}`);
      console.error(err);
      throw err;
    }
  }

  try {
    // -------------------------------------------------------------------------
    // SEED FIXTURES
    // -------------------------------------------------------------------------
    console.log("[SETUP] Seeding isolated Stage 5 fixtures in schoolos_v2_test...");

    // Tenant A (Main)
    const tenant = await prisma.tenant.create({
      data: {
        name: `Tenant-Stage5-${runSuffix}`,
        slug: `tenant-stage5-${runSuffix}`,
        status: TenantStatus.ACTIVE,
      },
    });
    cleanup.tenantIds.push(tenant.id);

    // School A (Main)
    const school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `School-Stage5-${runSuffix}`,
        code: `SCH5_${runSuffix}`.slice(0, 16),
        status: SchoolStatus.ACTIVE,
      },
    });
    cleanup.schoolIds.push(school.id);

    // Foreign Tenant B (for cross-tenant security test)
    const tenantForeign = await prisma.tenant.create({
      data: {
        name: `Tenant-Foreign5-${runSuffix}`,
        slug: `tenant-foreign5-${runSuffix}`,
        status: TenantStatus.ACTIVE,
      },
    });
    cleanup.tenantIds.push(tenantForeign.id);

    // Foreign School B (for cross-school security test)
    const schoolForeign = await prisma.school.create({
      data: {
        tenantId: tenantForeign.id,
        name: `School-Foreign5-${runSuffix}`,
        code: `SCH5F_${runSuffix}`.slice(0, 16),
        status: SchoolStatus.ACTIVE,
      },
    });
    cleanup.schoolIds.push(schoolForeign.id);

    const campus = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Campus 5 ${runSuffix}`,
        code: `CMP5_${runSuffix}`.slice(0, 16),
      },
    });

    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `2026/2027-S5-${runSuffix}`,
        code: `AY5_${runSuffix}`.slice(0, 16),
        startDate: new Date("2026-09-01"),
        endDate: new Date("2027-07-31"),
        status: AcademicStatus.ACTIVE,
      },
    });
    cleanup.academicYearIds.push(academicYear.id);

    const term = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        name: `First Term S5 ${runSuffix}`,
        code: `T15_${runSuffix}`.slice(0, 16),
        startDate: new Date("2026-09-01"),
        endDate: new Date("2026-12-15"),
        status: AcademicStatus.ACTIVE,
      },
    });
    cleanup.academicTermIds.push(term.id);

    // Class SS1
    const cls = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `SS1-S5-${runSuffix}`,
        code: `SS15_${runSuffix}`.slice(0, 16),
      },
    });
    cleanup.classIds.push(cls.id);

    // Class SS2 (for scope mismatch test)
    const clsOther = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `SS2-S5-${runSuffix}`,
        code: `SS25_${runSuffix}`.slice(0, 16),
      },
    });
    cleanup.classIds.push(clsOther.id);

    const arm = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: cls.id,
        campusId: campus.id,
        name: `Diamond-S5-${runSuffix}`,
        code: `DMD5_${runSuffix}`.slice(0, 16),
      },
    });
    cleanup.classArmIds.push(arm.id);

    const subject = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Chemistry-S5-${runSuffix}`,
        normalizedName: `chemistry-s5-${runSuffix}`.toLowerCase(),
        code: `CHM5_${runSuffix}`.slice(0, 16),
        normalizedCode: `chm5_${runSuffix}`.toLowerCase().slice(0, 16),
      },
    });
    cleanup.subjectIds.push(subject.id);

    // Foreign Subject (for scope mismatch test)
    const subjectOther = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Biology-S5-${runSuffix}`,
        normalizedName: `biology-s5-${runSuffix}`.toLowerCase(),
        code: `BIO5_${runSuffix}`.slice(0, 16),
        normalizedCode: `bio5_${runSuffix}`.toLowerCase().slice(0, 16),
      },
    });
    cleanup.subjectIds.push(subjectOther.id);

    // Users and Roles
    // 1. Primary Teacher (Author)
    const teacherUser = await prisma.user.create({
      data: {
        email: `teacher5-${runSuffix}@schoolos.test`,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
        firstName: "Marie",
        lastName: "Curie",
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: "ACTIVE",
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
    cleanup.userIds.push(teacherUser.id);

    const teacherProfile = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        primaryCampusId: campus.id,
        userId: teacherUser.id,
        staffNumber: `STF5-${runSuffix}`.slice(0, 16),
        firstName: "Marie",
        lastName: "Curie",
        gender: Gender.FEMALE,
        dateOfBirth: new Date("1995-11-07"),
        status: StaffStatus.ACTIVE,
      },
    });
    cleanup.staffProfileIds.push(teacherProfile.id);

    const teacherAssignment = await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        staffProfileId: teacherProfile.id,
        subjectId: subject.id,
        classId: cls.id,
        classArmId: arm.id,
        academicYearId: academicYear.id,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });
    cleanup.assignmentIds.push(teacherAssignment.id);

    // 2. School Admin User
    let schoolAdminRole = await prisma.role.findFirst({
      where: { code: "SCHOOL_ADMIN" },
    });
    if (!schoolAdminRole) {
      schoolAdminRole = await prisma.role.create({
        data: {
          code: "SCHOOL_ADMIN",
          name: "School Administrator",
          description: "Admin access for school",
          isSystem: true,
        },
      });
      cleanup.roleIds.push(schoolAdminRole.id);
    }

    const schoolAdminUser = await prisma.user.create({
      data: {
        email: `admin5-${runSuffix}@schoolos.test`,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
        firstName: "Admin",
        lastName: "School5",
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: "ACTIVE",
            roleAssignments: {
              create: {
                roleId: schoolAdminRole.id,
              },
            },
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
    cleanup.userIds.push(schoolAdminUser.id);

    // 3. Foreign User (Tenant B / School B)
    const foreignUser = await prisma.user.create({
      data: {
        email: `foreign5-${runSuffix}@schoolos.test`,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
        firstName: "Foreign",
        lastName: "Attacker",
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId: tenantForeign.id,
            status: "ACTIVE",
          },
        },
        schoolAccess: {
          create: {
            tenantId: tenantForeign.id,
            schoolId: schoolForeign.id,
            status: "ACTIVE",
          },
        },
      },
    });
    cleanup.userIds.push(foreignUser.id);

    // Grading Scale Configuration (A=70-100, B=60-69, C=50-59, F=0-49)
    const gradingScale = await prisma.gradingScale.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Standard Secondary Scale 5 ${runSuffix}`,
        code: `SC5_${runSuffix}`.slice(0, 16),
        isDefault: true,
        status: "ACTIVE",
      },
    });
    cleanup.gradingScaleIds.push(gradingScale.id);

    await prisma.gradeBoundary.createMany({
      data: [
        {
          tenantId: tenant.id,
          schoolId: school.id,
          gradingScaleId: gradingScale.id,
          letterGrade: "A",
          minScore: 70,
          maxScore: 100,
          gradePoint: 5.0,
          remark: "Distinction",
          sequenceOrder: 1,
        },
        {
          tenantId: tenant.id,
          schoolId: school.id,
          gradingScaleId: gradingScale.id,
          letterGrade: "B",
          minScore: 60,
          maxScore: 70,
          gradePoint: 4.0,
          remark: "Very Good",
          sequenceOrder: 2,
        },
        {
          tenantId: tenant.id,
          schoolId: school.id,
          gradingScaleId: gradingScale.id,
          letterGrade: "C",
          minScore: 50,
          maxScore: 60,
          gradePoint: 3.0,
          remark: "Credit",
          sequenceOrder: 3,
        },
        {
          tenantId: tenant.id,
          schoolId: school.id,
          gradingScaleId: gradingScale.id,
          letterGrade: "F",
          minScore: 0,
          maxScore: 50,
          gradePoint: 0.0,
          remark: "Fail",
          sequenceOrder: 4,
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

    // Assessment Types & Components
    // 1. Continuous Assessment Component (CA: maxScore 30.00, weight 30.00%)
    const typeCA = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Continuous Assessment 5 ${runSuffix}`,
        code: `CA5_${runSuffix}`.slice(0, 16),
      },
    });
    cleanup.typeIds.push(typeCA.id);

    const compCA = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        subjectId: subject.id,
        assessmentTypeId: typeCA.id,
        title: "Test / Homework",
        maxScore: new Prisma.Decimal("30.00"),
        weight: new Prisma.Decimal("30.00"),
        sequenceOrder: 1,
      },
    });
    cleanup.componentIds.push(compCA.id);

    // 2. CBT Terminal Examination Component (maxScore 70.00, weight 70.00%)
    const typeExam = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Terminal Exam 5 ${runSuffix}`,
        code: `EXM5_${runSuffix}`.slice(0, 16),
      },
    });
    cleanup.typeIds.push(typeExam.id);

    const compExam = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        subjectId: subject.id,
        assessmentTypeId: typeExam.id,
        title: "CBT Chemistry Exam",
        maxScore: new Prisma.Decimal("70.00"),
        weight: new Prisma.Decimal("70.00"),
        sequenceOrder: 2,
      },
    });
    cleanup.componentIds.push(compExam.id);

    // 3. Mismatched Scope Component (belongs to class SS2)
    const compMismatched = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: clsOther.id, // Mismatched class!
        subjectId: subject.id,
        assessmentTypeId: typeExam.id,
        title: "SS2 Exam Component",
        maxScore: new Prisma.Decimal("100.00"),
        weight: new Prisma.Decimal("100.00"),
        sequenceOrder: 1,
      },
    });
    cleanup.componentIds.push(compMismatched.id);

    // Create 4 Cohort Students
    const students = [];
    for (let i = 1; i <= 4; i++) {
      const studentUser = await prisma.user.create({
        data: {
          email: `student5-${i}-${runSuffix}@schoolos.test`,
          passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
          firstName: `Candidate5_${i}`,
          lastName: "Student",
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: { tenantId: tenant.id, status: "ACTIVE" },
          },
          schoolAccess: {
            create: { tenantId: tenant.id, schoolId: school.id, campusId: campus.id, status: "ACTIVE" },
          },
        },
      });
      cleanup.userIds.push(studentUser.id);

      const stu = await prisma.student.create({
        data: {
          id: studentUser.id,
          tenantId: tenant.id,
          schoolId: school.id,
          studentNumber: `STU-S5-${i}-${runSuffix}`.slice(0, 20),
          firstName: `Candidate5_${i}`,
          lastName: "Student",
          gender: i % 2 === 0 ? Gender.FEMALE : Gender.MALE,
          status: StudentStatus.ACTIVE,
        },
      });
      cleanup.studentIds.push(stu.id);

      const enr = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          studentId: stu.id,
          academicYearId: academicYear.id,
          classId: cls.id,
          classArmId: arm.id,
          campusId: campus.id,
          status: EnrollmentStatus.ACTIVE,
          enrollmentDate: new Date("2026-09-01"),
        },
      });

      students.push({ user: studentUser, student: stu, enrollment: enr });
    }

    console.log(`[SETUP] Seeded 4 cohort students in Arm Diamond-S5-${runSuffix}`);

    // Helper: Create an isolated CBT Exam with 2 questions (Question 1: 30 marks, Question 2: 20 marks; total: 50.00)
    async function createTestExam(name, overrides = {}) {
      const standardQuestions = [
        {
          questionType: CBTQuestionType.SINGLE_CHOICE,
          questionText: "What is the atomic number of Carbon?",
          points: 30,
          orderIndex: 0,
          options: [
            { content: "6", isCorrect: true, orderIndex: 0 },
            { content: "12", isCorrect: false, orderIndex: 1 },
          ],
        },
        {
          questionType: CBTQuestionType.SINGLE_CHOICE,
          questionText: "What is the pH of pure water?",
          points: 20,
          orderIndex: 1,
          options: [
            { content: "7", isCorrect: true, orderIndex: 0 },
            { content: "1", isCorrect: false, orderIndex: 1 },
          ],
        },
      ];

      const exam = await cbtRepo.createExam({
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        authorId: teacherProfile.id,
        title: `${name} ${runSuffix}`,
        totalMarks: new Prisma.Decimal("50.00"),
        passMarks: new Prisma.Decimal("25.00"),
        durationMinutes: 60,
        startDateTime: new Date("2026-09-01T08:00:00Z"),
        endDateTime: new Date("2026-12-30T18:00:00Z"),
        publishedPayload: {},
        ...overrides,
      });
      cleanup.examIds.push(exam.id);

      const synced = await cbtRepo.syncQuestions(exam.id, standardQuestions);

      const publishedPayload = {
        exam: {
          title: exam.title,
          totalMarks: 50,
          passMarks: 25,
          durationMinutes: 60,
        },
        questions: synced.questions,
      };

      const presentationPayload = {
        exam: {
          title: exam.title,
          durationMinutes: 60,
        },
        questions: synced.questions.map((q) => ({
          id: q.id,
          questionType: q.questionType,
          questionText: q.questionText,
          points: Number(q.points),
          orderIndex: q.orderIndex,
          options: q.options.map((o) => ({ id: o.id, content: o.content, orderIndex: o.orderIndex })),
        })),
      };

      const published = await prisma.cBTExam.update({
        where: { id: exam.id },
        data: {
          status: CBTExamStatus.PUBLISHED,
          publishedPayload,
          presentationPayload,
        },
        include: { questions: { include: { options: true } } },
      });

      return published;
    }

    // =========================================================================
    // SECTION 1: CLOSED-EXAMINATION ENFORCEMENT (TESTS 1 - 4)
    // =========================================================================
    console.log("\n--- SECTION 1: Closed-Examination Enforcement (Tests 1-4) ---");

    let closedExam1;
    let attempt1;

    await test("1. saveAnswer rejected with 409 EXAM_NOT_ACTIVE when exam status is CLOSED", async () => {
      closedExam1 = await createTestExam("ClosedEnforcement-Exam1", {
        assessmentComponentId: null,
      });

      // Student 1 starts attempt while published
      const session = await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: closedExam1.id,
          studentId: students[0].student.id,
        }
      );
      attempt1 = await cbtRepo.findAttemptById(session.attemptId);
      assert.strictEqual(attempt1.status, CBTAttemptStatus.IN_PROGRESS);

      // Exam is transitioned to CLOSED
      await prisma.cBTExam.update({
        where: { id: closedExam1.id },
        data: { status: CBTExamStatus.CLOSED },
      });

      // Student 1 attempts to save an answer on the closed exam
      let caughtErr = null;
      try {
        await attemptService.saveAnswer(
          { sub: students[0].user.id, roles: [] },
          attempt1.id,
          {
            schoolId: school.id,
            questionId: closedExam1.questions[0].id,
            answerPayload: { selectedOptionId: "opt-1a" },
            expectedVersion: 1,
          }
        );
      } catch (e) {
        caughtErr = e;
      }

      assert.ok(caughtErr, "saveAnswer must throw on closed exam");
      assert.strictEqual(caughtErr.status, 409);
      assert.strictEqual(caughtErr.response?.code, "EXAM_NOT_ACTIVE");
    });

    await test("2. submitAttempt returns stored score idempotently (200 OK) if already settled", async () => {
      // Artificially settle attempt1 as SUBMITTED with totalScore = 30.00
      await prisma.cBTAttempt.update({
        where: { id: attempt1.id },
        data: {
          status: CBTAttemptStatus.SUBMITTED,
          submittedAt: new Date(),
          totalScore: new Prisma.Decimal("30.00"),
          percentage: new Prisma.Decimal("60.00"),
          isPassed: true,
        },
      });

      // Calling submitAttempt on already settled attempt on closed exam must return 200 OK idempotently
      const res = await attemptService.submitAttempt(
        { sub: students[0].user.id, roles: [] },
        school.id,
        attempt1.id
      );

      assert.strictEqual(res.success, true);
      assert.strictEqual(res.status, CBTAttemptStatus.SUBMITTED);
      assert.strictEqual(res.totalScore, 30);
      assert.strictEqual(res.isFinalized, true);
    });

    await test("3. submitAttempt rejected with 409 EXAM_CLOSED if attempt unfinalized on closed exam", async () => {
      // Student 2 starts an attempt on a new exam that gets closed while attempt is unfinalized
      const exam2 = await createTestExam("Unfinalized-Exam2", {
        assessmentComponentId: null,
      });

      const session2 = await attemptService.startAttempt(
        { sub: students[1].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: exam2.id,
          studentId: students[1].student.id,
        }
      );

      // Close the exam directly in DB while attempt is IN_PROGRESS
      await prisma.cBTExam.update({
        where: { id: exam2.id },
        data: { status: CBTExamStatus.CLOSED },
      });

      let caughtErr = null;
      try {
        await attemptService.submitAttempt(
          { sub: students[1].user.id, roles: [] },
          school.id,
          session2.attemptId
        );
      } catch (e) {
        caughtErr = e;
      }

      assert.ok(caughtErr, "submitAttempt must throw 409 EXAM_CLOSED on unfinalized attempt for closed exam");
      assert.strictEqual(caughtErr.status, 409);
      assert.strictEqual(caughtErr.response?.code, "EXAM_CLOSED");
    });

    await test("4. Atomic CAS predicate in saveAnswerCAS and finalizeAttemptCAS blocks mutation if exam status changes concurrently", async () => {
      // Direct repository CAS tests against a CLOSED exam
      const examCAS = await createTestExam("CAS-Exam", {
        assessmentComponentId: null,
      });

      const sessionCAS = await attemptService.startAttempt(
        { sub: students[2].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: examCAS.id,
          studentId: students[2].student.id,
        }
      );

      // Exam transitions to CLOSED
      await prisma.cBTExam.update({
        where: { id: examCAS.id },
        data: { status: CBTExamStatus.CLOSED },
      });

      // 1. saveAnswerCAS must fail atomically
      const casSave = await cbtRepo.saveAnswerCAS({
        attemptId: sessionCAS.attemptId,
        questionId: examCAS.questions[0].id,
        answerPayload: { selectedOptionId: "opt-1a" },
        expectedVersion: 1,
      });
      assert.strictEqual(casSave.success, false, "saveAnswerCAS must return success=false when parent exam is CLOSED");

      // 2. finalizeAttemptCAS must fail atomically when allowClosedExam is false
      const casFinalize = await cbtRepo.finalizeAttemptCAS({
        attemptId: sessionCAS.attemptId,
        targetStatus: CBTAttemptStatus.SUBMITTED,
        submittedAt: new Date(),
        totalScore: new Prisma.Decimal("30.00"),
        percentage: new Prisma.Decimal("60.00"),
        isPassed: true,
        questionScores: [],
        allowClosedExam: false,
      });
      assert.strictEqual(casFinalize.won, false, "finalizeAttemptCAS must return won=false when parent exam is CLOSED");

      // Verify in DB: Attempt is still IN_PROGRESS and score is NOT modified
      const attemptDb = await prisma.cBTAttempt.findUnique({ where: { id: sessionCAS.attemptId } });
      assert.strictEqual(attemptDb.status, CBTAttemptStatus.IN_PROGRESS);
      assert.strictEqual(attemptDb.totalScore, null);
    });

    // =========================================================================
    // SECTION 2: ACTIVE-ATTEMPT SETTLEMENT (TESTS 5 - 7)
    // =========================================================================
    console.log("\n--- SECTION 2: Active-Attempt Settlement (Tests 5-7) ---");

    await test("5. Automatic settlement of deadline-expired in-progress attempts on closure", async () => {
      const examSettle = await createTestExam("ExpiredSettlement-Exam", {
        assessmentComponentId: null,
      });

      // Candidate 1 starts attempt
      const session = await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: examSettle.id,
          studentId: students[0].student.id,
        }
      );

      // Save correct answer for Question 1 (30 marks)
      const q1 = examSettle.questions[0];
      const correctOpt1 = q1.options.find((o) => o.isCorrect) || q1.options[0];

      await attemptService.saveAnswer(
        { sub: students[0].user.id, roles: [] },
        session.attemptId,
        {
          schoolId: school.id,
          questionId: q1.id,
          answerPayload: { selectedOptionId: correctOpt1.id },
          expectedVersion: 1,
        }
      );

      // Expire deadline into the past (5 minutes ago)
      const pastDeadline = new Date(Date.now() - 5 * 60 * 1000);
      await prisma.cBTAttempt.update({
        where: { id: session.attemptId },
        data: { deadline: pastDeadline },
      });

      // Ordinary closure by teacher
      const closeResult = await examService.closeExam(teacherUser.id, school.id, examSettle.id);
      assert.strictEqual(closeResult.status, CBTExamStatus.CLOSED);
      assert.strictEqual(closeResult.settledAttemptsCount, 1);
      assert.strictEqual(closeResult.forcedSettledCount, 0);

      const auditLog = await prisma.cBTAuditLog.findFirst({
        where: { examId: examSettle.id, action: CBTAuditAction.EXAM_CLOSED },
        orderBy: { createdAt: "desc" },
      });
      assert.ok(auditLog);
      assert.strictEqual(auditLog.metadata.expiredSettledCount, 1);

      // Database assertion on attempt
      const attemptSettled = await prisma.cBTAttempt.findUnique({ where: { id: session.attemptId } });
      assert.strictEqual(attemptSettled.status, CBTAttemptStatus.TIMED_OUT);
      assert.strictEqual(Number(attemptSettled.totalScore), 30.00);
      assert.strictEqual(Number(attemptSettled.percentage), 60.00);
      assert.strictEqual(attemptSettled.isPassed, true);
    });

    let examActiveAttempts;
    let unexpiredAttemptId;

    await test("6. Ordinary closure rejected with 409 ACTIVE_ATTEMPTS_RUNNING when active unexpired attempts exist", async () => {
      examActiveAttempts = await createTestExam("ActiveAttempts-Exam", {
        assessmentComponentId: null,
      });

      // Candidate 1 starts an active unexpired attempt (deadline in 60 mins)
      const session = await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: examActiveAttempts.id,
          studentId: students[0].student.id,
        }
      );
      unexpiredAttemptId = session.attemptId;

      let caughtErr = null;
      try {
        await examService.closeExam(teacherUser.id, school.id, examActiveAttempts.id);
      } catch (e) {
        caughtErr = e;
      }

      assert.ok(caughtErr, "closeExam must throw 409 ACTIVE_ATTEMPTS_RUNNING when unexpired attempts run");
      assert.strictEqual(caughtErr.status, 409);
      assert.strictEqual(caughtErr.response?.code, "ACTIVE_ATTEMPTS_RUNNING");
      assert.strictEqual(caughtErr.response?.activeAttemptsCount, 1);

      // DB check: Exam remains PUBLISHED
      const examCheck = await prisma.cBTExam.findUnique({ where: { id: examActiveAttempts.id } });
      assert.strictEqual(examCheck.status, CBTExamStatus.PUBLISHED);
    });

    await test("7. Administrative forced closure (forceClose: true) finalizes unexpired attempts at serverNow with CBTAuditLog", async () => {
      // Admin forces closure on the exam with the running attempt
      const closeResult = await examService.closeExam(
        schoolAdminUser.id,
        school.id,
        examActiveAttempts.id,
        {
          forceClose: true,
          reason: "Emergency campus storm cutoff",
        }
      );

      assert.strictEqual(closeResult.status, CBTExamStatus.CLOSED);
      assert.strictEqual(closeResult.settledAttemptsCount, 1);
      assert.strictEqual(closeResult.forcedSettledCount, 1);

      // DB verification of attempt
      const attemptSettled = await prisma.cBTAttempt.findUnique({ where: { id: unexpiredAttemptId } });
      assert.strictEqual(attemptSettled.status, CBTAttemptStatus.TIMED_OUT);
      assert.ok(attemptSettled.submittedAt, "Must have submittedAt set");

      // DB verification of CBTAuditLog
      const auditLog = await prisma.cBTAuditLog.findFirst({
        where: {
          examId: examActiveAttempts.id,
          action: CBTAuditAction.EXAM_CLOSED,
        },
        orderBy: { createdAt: "desc" },
      });
      assert.ok(auditLog, "CBTAuditLog for EXAM_CLOSED must be recorded");
      assert.strictEqual(auditLog.actorUserId, schoolAdminUser.id);
      assert.ok(auditLog.reason.includes("Emergency campus storm cutoff"));
    });

    // =========================================================================
    // SECTION 3: FORCED-CLOSURE RBAC (TESTS 8 - 9)
    // =========================================================================
    console.log("\n--- SECTION 3: Forced-Closure RBAC (Tests 8-9) ---");

    let examRBAC;

    await test("8. Non-admin teacher attempting forceClose: true is rejected with 403 ADMINISTRATIVE_AUTHORITY_REQUIRED", async () => {
      examRBAC = await createTestExam("RBAC-Exam", {
        assessmentComponentId: null,
      });

      // Active unexpired attempt
      await attemptService.startAttempt(
        { sub: students[1].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: examRBAC.id,
          studentId: students[1].student.id,
        }
      );

      let caughtErr = null;
      try {
        await examService.closeExam(teacherUser.id, school.id, examRBAC.id, {
          forceClose: true,
          reason: "Teacher attempting early shutdown",
        });
      } catch (e) {
        caughtErr = e;
      }

      assert.ok(caughtErr, "Teacher must be rejected when attempting forceClose: true");
      assert.strictEqual(caughtErr.status, 403);
      assert.strictEqual(caughtErr.response?.code, "ADMINISTRATIVE_AUTHORITY_REQUIRED");

      // Exam remains PUBLISHED
      const examCheck = await prisma.cBTExam.findUnique({ where: { id: examRBAC.id } });
      assert.strictEqual(examCheck.status, CBTExamStatus.PUBLISHED);
    });

    await test("9. Administrator with active access succeeds with forceClose: true when providing adequate justification (>= 5 chars)", async () => {
      // 1. Rejection when reason < 5 chars
      let shortReasonErr = null;
      try {
        await examService.closeExam(schoolAdminUser.id, school.id, examRBAC.id, {
          forceClose: true,
          reason: "tiny",
        });
      } catch (e) {
        shortReasonErr = e;
      }
      assert.ok(shortReasonErr, "Must reject forceClose with short reason");
      assert.strictEqual(shortReasonErr.status, 400);
      assert.strictEqual(shortReasonErr.response?.code, "FORCED_CLOSURE_REASON_REQUIRED");

      // 2. Success with adequate reason
      const closeResult = await examService.closeExam(schoolAdminUser.id, school.id, examRBAC.id, {
        forceClose: true,
        reason: "Administrative end of testing period",
      });
      assert.strictEqual(closeResult.status, CBTExamStatus.CLOSED);

      const examCheck = await prisma.cBTExam.findUnique({ where: { id: examRBAC.id } });
      assert.strictEqual(examCheck.status, CBTExamStatus.CLOSED);
    });

    // =========================================================================
    // SECTION 4: FUNCTIONAL INGESTION & SCALING (TESTS 10 - 14)
    // =========================================================================
    console.log("\n--- SECTION 4: Functional Ingestion & Scaling (Tests 10-14) ---");

    // Pure mathematical scaling test and full integration ingestion pipeline:
    // CBT totalMarks = 50.00, Component maxScore = 70.00
    // Formula: round((raw / 50.00) * 70.00, 2)
    let scalingExam;

    await test("10. Proportional score scaling (raw / total) * maxScore", async () => {
      scalingExam = await createTestExam("Scaling-Exam", {
        assessmentComponentId: compExam.id,
      });

      // Student 1: scores 25.00 out of 50.00 -> expected scaled: (25 / 50) * 70 = 35.00
      const session1 = await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: scalingExam.id,
          studentId: students[0].student.id,
        }
      );
      await prisma.cBTAttempt.update({
        where: { id: session1.attemptId },
        data: {
          status: CBTAttemptStatus.SUBMITTED,
          submittedAt: new Date(),
          totalScore: new Prisma.Decimal("25.00"),
          percentage: new Prisma.Decimal("50.00"),
          isPassed: true,
        },
      });

      // Student 2: scores 0.00 out of 50.00 -> expected scaled: 0.00
      const session2 = await attemptService.startAttempt(
        { sub: students[1].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: scalingExam.id,
          studentId: students[1].student.id,
        }
      );
      await prisma.cBTAttempt.update({
        where: { id: session2.attemptId },
        data: {
          status: CBTAttemptStatus.SUBMITTED,
          submittedAt: new Date(),
          totalScore: new Prisma.Decimal("0.00"),
          percentage: new Prisma.Decimal("0.00"),
          isPassed: false,
        },
      });

      // Student 3: scores 50.00 out of 50.00 -> expected scaled: 70.00
      const session3 = await attemptService.startAttempt(
        { sub: students[2].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: scalingExam.id,
          studentId: students[2].student.id,
        }
      );
      await prisma.cBTAttempt.update({
        where: { id: session3.attemptId },
        data: {
          status: CBTAttemptStatus.SUBMITTED,
          submittedAt: new Date(),
          totalScore: new Prisma.Decimal("50.00"),
          percentage: new Prisma.Decimal("100.00"),
          isPassed: true,
        },
      });

      // Close and sync
      await examService.closeExam(teacherUser.id, school.id, scalingExam.id);
      const syncResult = await examService.syncGradebook(teacherUser.id, school.id, scalingExam.id);
      assert.strictEqual(syncResult.status, "FULLY_SYNCED");

      // Verify PostgreSQL AssessmentScore for Student 1
      const scoreRow = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compExam.id,
          subjectResult: { enrollmentId: students[0].enrollment.id },
        },
      });
      assert.ok(scoreRow, "AssessmentScore must be persisted");
      assert.strictEqual(Number(scoreRow.score), 35.00);
      assert.strictEqual(scoreRow.provenance, ScoreProvenance.CBT);
    });

    await test("11. Zero score (0.00 / total -> 0.00 scaled)", async () => {
      // Verify PostgreSQL AssessmentScore for Student 2
      const scoreRow = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compExam.id,
          subjectResult: { enrollmentId: students[1].enrollment.id },
        },
      });
      assert.ok(scoreRow, "AssessmentScore for zero score must be persisted");
      assert.strictEqual(Number(scoreRow.score), 0.00);
      assert.strictEqual(scoreRow.isAbsent, false);
      assert.strictEqual(scoreRow.provenance, ScoreProvenance.CBT);
    });

    await test("12. Perfect score (total / total -> maxScore)", async () => {
      // Verify PostgreSQL AssessmentScore for Student 3
      const scoreRow = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compExam.id,
          subjectResult: { enrollmentId: students[2].enrollment.id },
        },
      });
      assert.ok(scoreRow, "AssessmentScore for perfect score must be persisted");
      assert.strictEqual(Number(scoreRow.score), 70.00);
      assert.strictEqual(scoreRow.provenance, ScoreProvenance.CBT);
    });

    await test("13. Fractional half-up rounding (ROUND_HALF_UP to 2 decimal places)", async () => {
      // Scale calculation formula verification across edge cases:
      // totalMarks = 60.00, maxScore = 20.00
      // raw = 23.00: (23 / 60) * 20 = 7.66666... -> 7.67
      // raw = 17.00: (17 / 60) * 20 = 5.66666... -> 5.67
      // raw = 1.00:  (1 / 60) * 20  = 0.33333... -> 0.33
      const s1 = integrationService.scaleScore(
        new Prisma.Decimal("23.00"),
        new Prisma.Decimal("60.00"),
        new Prisma.Decimal("20.00")
      );
      assert.strictEqual(s1.toString(), "7.67");

      const s2 = integrationService.scaleScore(
        new Prisma.Decimal("17.00"),
        new Prisma.Decimal("60.00"),
        new Prisma.Decimal("20.00")
      );
      assert.strictEqual(s2.toString(), "5.67");

      const s3 = integrationService.scaleScore(
        new Prisma.Decimal("1.00"),
        new Prisma.Decimal("60.00"),
        new Prisma.Decimal("20.00")
      );
      assert.strictEqual(s3.toString(), "0.33");
    });

    await test("14. Unattempted candidate handling (score: null, zero penalty, isAbsent: false)", async () => {
      // Student 4 has no attempt for scalingExam
      const candidate4Attempt = await prisma.cBTAttempt.findFirst({
        where: { examId: scalingExam.id, studentId: students[3].student.id },
      });
      assert.strictEqual(candidate4Attempt, null, "Candidate 4 must not have an attempt");

      // Verify that syncGradebook preserves Student 4 with score = null, isAbsent = false
      const syncRes = await examService.syncGradebook(teacherUser.id, school.id, scalingExam.id);
      assert.ok(syncRes.unattemptedCount >= 1);

      const unattemptedCandidate = syncRes.candidates.find(
        (c) => c.studentId === students[3].student.id
      );
      assert.ok(unattemptedCandidate);
      assert.strictEqual(unattemptedCandidate.status, "UNATTEMPTED");
      assert.strictEqual(unattemptedCandidate.rawAttemptScore, null);
      assert.strictEqual(unattemptedCandidate.scaledScore, null);

      // Verify DB: No score entered, isAbsent false
      const scoreDb = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compExam.id,
          subjectResult: { enrollmentId: students[3].enrollment.id },
        },
      });
      if (scoreDb) {
        assert.strictEqual(scoreDb.score, null);
        assert.strictEqual(scoreDb.isAbsent, false);
      }
    });

    // =========================================================================
    // SECTION 5: ELIGIBILITY & LOCKS (TESTS 15 - 17)
    // =========================================================================
    console.log("\n--- SECTION 5: Eligibility & Locks (Tests 15-17) ---");

    await test("15. Missing assessment component configuration rejects ingestion", async () => {
      // Create exam without linked component
      const unlinkedExam = await createTestExam("Unlinked-Exam", {
        assessmentComponentId: null,
      });
      await prisma.cBTExam.update({
        where: { id: unlinkedExam.id },
        data: { status: CBTExamStatus.CLOSED },
      });

      let caughtErr = null;
      try {
        await integrationService.syncGradebookForExam({
          tenantId: tenant.id,
          schoolId: school.id,
          examId: unlinkedExam.id,
          actorUserId: teacherUser.id,
          actorRole: "TEACHER",
        });
      } catch (e) {
        caughtErr = e;
      }

      assert.ok(caughtErr, "Unlinked exam sync must reject");
      assert.strictEqual(caughtErr.status, 400);
      assert.strictEqual(caughtErr.response?.code, "ASSESSMENT_COMPONENT_NOT_LINKED");
    });

    await test("16. Locked gradebook rejection (409 GRADEBOOK_LOCKED on SUBMITTED, APPROVED, PUBLISHED)", async () => {
      // Create a locked GradebookSubmission for Arm Diamond
      const submission = await prisma.gradebookSubmission.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: cls.id,
          classArmId: arm.id,
          subjectId: subject.id,
          submittedBy: teacherUser.id,
          status: WorkflowStatus.SUBMITTED,
        },
      });

      let lockErr = null;
      try {
        await examService.syncGradebook(teacherUser.id, school.id, scalingExam.id);
      } catch (e) {
        lockErr = e;
      }

      assert.ok(lockErr, "Must throw 409 GRADEBOOK_LOCKED when gradebook is SUBMITTED");
      assert.strictEqual(lockErr.status, 409);
      assert.strictEqual(lockErr.response?.code, "GRADEBOOK_LOCKED");

      // Test with APPROVED
      await prisma.gradebookSubmission.update({
        where: { id: submission.id },
        data: { status: WorkflowStatus.APPROVED },
      });
      let approvedErr = null;
      try {
        await examService.syncGradebook(teacherUser.id, school.id, scalingExam.id);
      } catch (e) {
        approvedErr = e;
      }
      assert.strictEqual(approvedErr?.response?.code, "GRADEBOOK_LOCKED");

      // Test with PUBLISHED
      await prisma.gradebookSubmission.update({
        where: { id: submission.id },
        data: { status: WorkflowStatus.PUBLISHED },
      });
      let publishedErr = null;
      try {
        await examService.syncGradebook(teacherUser.id, school.id, scalingExam.id);
      } catch (e) {
        publishedErr = e;
      }
      assert.strictEqual(publishedErr?.response?.code, "GRADEBOOK_LOCKED");

      // Unlock by setting to DRAFT (or deleting)
      await prisma.gradebookSubmission.delete({ where: { id: submission.id } });
    });

    await test("17. Component scope mismatch rejection (422 COMPONENT_SCOPE_MISMATCH)", async () => {
      // Create closed exam linked to compMismatched (belongs to class SS2 while exam is SS1)
      const mismatchedExam = await createTestExam("MismatchedScope-Exam", {
        assessmentComponentId: compMismatched.id,
      });
      await prisma.cBTExam.update({
        where: { id: mismatchedExam.id },
        data: { status: CBTExamStatus.CLOSED },
      });

      let caughtErr = null;
      try {
        await integrationService.syncGradebookForExam({
          tenantId: tenant.id,
          schoolId: school.id,
          examId: mismatchedExam.id,
          actorUserId: teacherUser.id,
          actorRole: "TEACHER",
        });
      } catch (e) {
        caughtErr = e;
      }

      assert.ok(caughtErr, "Component scope mismatch must throw 422 COMPONENT_SCOPE_MISMATCH");
      assert.strictEqual(caughtErr.status, 422);
      assert.strictEqual(caughtErr.response?.code, "COMPONENT_SCOPE_MISMATCH");
    });

    // =========================================================================
    // SECTION 6: IDEMPOTENCY, RETRIES & CONCURRENCY (TESTS 18 - 20)
    // =========================================================================
    console.log("\n--- SECTION 6: Idempotency, Retries & Concurrency (Tests 18-20) ---");

    await test("18. Repeated sync execution without exam reopening creates zero duplicate score rows and zero duplicate audit logs", async () => {
      // scalingExam is already fully synced
      const scoresBefore = await prisma.assessmentScore.count({
        where: { assessmentComponentId: compExam.id },
      });
      const auditBefore = await prisma.scoreAuditLog.count({
        where: { assessmentScore: { assessmentComponentId: compExam.id } },
      });

      // Execute sync a second time
      const secondSync = await examService.syncGradebook(teacherUser.id, school.id, scalingExam.id);
      assert.strictEqual(secondSync.status, "FULLY_SYNCED");

      const scoresAfter = await prisma.assessmentScore.count({
        where: { assessmentComponentId: compExam.id },
      });
      const auditAfter = await prisma.scoreAuditLog.count({
        where: { assessmentScore: { assessmentComponentId: compExam.id } },
      });

      assert.strictEqual(scoresAfter, scoresBefore, "Zero duplicate score rows must be created");
      assert.strictEqual(auditAfter, auditBefore, "Zero duplicate score audit logs must be created");
    });

    await test("19. Simultaneous sync and draft save serialized via parent Class mutex lock (lockParentClass)", async () => {
      // Concurrently execute CBT sync and teacher saveDraft for another student
      // Teacher edits CA component for Student 2
      const matrix = await teacherService.getMatrix(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
      });

      const s2Row = matrix.students.find((s) => s.studentId === students[1].student.id);
      const expectedVer = s2Row ? s2Row.expectedVersion : 1;

      // Fire simultaneous sync and saveDraft
      const [syncRes, draftRes] = await Promise.all([
        examService.syncGradebook(schoolAdminUser.id, school.id, scalingExam.id),
        teacherService.saveDraft(teacherUser.id, {
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: cls.id,
          classArmId: arm.id,
          subjectId: subject.id,
          scores: [
            {
              studentId: students[1].student.id,
              enrollmentId: students[1].enrollment.id,
              assessmentComponentId: compCA.id,
              score: 28.0,
              expectedVersion: expectedVer,
            },
          ],
        }),
      ]);

      assert.ok(syncRes, "Concurrent sync must succeed");
      assert.ok(draftRes, "Concurrent saveDraft must succeed");

      // Verify DB: CA score for Student 2 is saved as 28.00 with MANUAL provenance
      const caScore = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compCA.id,
          subjectResult: { enrollmentId: students[1].enrollment.id },
        },
      });
      assert.strictEqual(Number(caScore.score), 28.00);
      assert.strictEqual(caScore.provenance, ScoreProvenance.MANUAL);
    });

    await test("20. Atomic transaction rollback on simulated fault with zero partial score persistence", async () => {
      // Create new assessment type, component, and exam for rollback test
      const typeRollback = await prisma.assessmentType.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          name: `Rollback Type ${runSuffix}`,
          code: `RBK5_${runSuffix}`.slice(0, 16),
        },
      });
      cleanup.typeIds.push(typeRollback.id);

      const compRollback = await prisma.assessmentComponent.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: cls.id,
          subjectId: subject.id,
          assessmentTypeId: typeRollback.id,
          title: "Rollback Test Component",
          maxScore: new Prisma.Decimal("100.00"),
          weight: new Prisma.Decimal("100.00"),
          sequenceOrder: 5,
        },
      });
      cleanup.componentIds.push(compRollback.id);

      const rollbackExam = await createTestExam("Rollback-Exam", {
        assessmentComponentId: compRollback.id,
      });

      // Student 1 starts attempt and submits
      const s = await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: rollbackExam.id,
          studentId: students[0].student.id,
        }
      );
      await prisma.cBTAttempt.update({
        where: { id: s.attemptId },
        data: {
          status: CBTAttemptStatus.SUBMITTED,
          submittedAt: new Date(),
          totalScore: new Prisma.Decimal("45.00"),
          percentage: new Prisma.Decimal("90.00"),
          isPassed: true,
        },
      });

      // Close the exam
      await prisma.cBTExam.update({
        where: { id: rollbackExam.id },
        data: { status: CBTExamStatus.CLOSED },
      });

      // Instantiate a service with a faulty resultsEngine that throws during recalculateSubjectResult
      const faultyResultsEngine = {
        recalculateSubjectResult: async () => {
          throw new Error("SIMULATED_DATABASE_CALCULATION_FAULT");
        },
      };
      const faultyService = new CBTGradebookIntegrationService(faultyResultsEngine);

      let caughtErr = null;
      try {
        await faultyService.syncGradebookForExam({
          tenantId: tenant.id,
          schoolId: school.id,
          examId: rollbackExam.id,
          actorUserId: teacherUser.id,
          actorRole: "TEACHER",
        });
      } catch (e) {
        caughtErr = e;
      }

      assert.ok(caughtErr, "Faulty service must throw error");
      assert.ok(caughtErr.message.includes("SIMULATED_DATABASE_CALCULATION_FAULT"));

      // Verify PostgreSQL: Zero partial scores persisted!
      const scoreCheck = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compRollback.id,
          subjectResult: { enrollmentId: students[0].enrollment.id },
        },
      });
      assert.strictEqual(scoreCheck, null, "Score row must have rolled back completely");

      // Clean up rollback fixtures so they do not pollute subsequent recalculation tests
      await prisma.cBTAttemptAnswer.deleteMany({ where: { attemptId: s.attemptId } });
      await prisma.cBTAttempt.deleteMany({ where: { id: s.attemptId } });
      await prisma.cBTQuestion.deleteMany({ where: { examId: rollbackExam.id } });
      await prisma.cBTExam.deleteMany({ where: { id: rollbackExam.id } });
      await prisma.assessmentComponent.delete({ where: { id: compRollback.id } });
      await prisma.assessmentType.delete({ where: { id: typeRollback.id } });
    });

    // =========================================================================
    // SECTION 7: OVERRIDE PROTECTION & CANCELLATION (TESTS 21 - 22)
    // =========================================================================
    console.log("\n--- SECTION 7: Override Protection & Cancellation (Tests 21-22) ---");

    await test("21. Subsequent CBT sync preserves CBT_MANUAL_OVERRIDE score and status SKIPPED_OVERRIDE", async () => {
      // First, re-sync scalingExam to ensure Student 1 has CBT score = 35.00
      await examService.syncGradebook(teacherUser.id, school.id, scalingExam.id);

      const matrixBefore = await teacherService.getMatrix(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
      });
      const s1Row = matrixBefore.students.find((s) => s.studentId === students[0].student.id);

      // Teacher manually modifies Student 1's CBT score to 42.00
      await teacherService.saveDraft(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          {
            studentId: students[0].student.id,
            enrollmentId: students[0].enrollment.id,
            assessmentComponentId: compExam.id,
            score: 42.0,
            expectedVersion: s1Row.expectedVersion,
          },
        ],
      });

      // Verify DB: Provenance is now CBT_MANUAL_OVERRIDE and score is 42.00
      const scoreAfterEdit = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compExam.id,
          subjectResult: { enrollmentId: students[0].enrollment.id },
        },
      });
      assert.strictEqual(Number(scoreAfterEdit.score), 42.00);
      assert.strictEqual(scoreAfterEdit.provenance, ScoreProvenance.CBT_MANUAL_OVERRIDE);

      // Subsequent syncGradebook with default overwriteManualOverrides: false
      const syncResult = await examService.syncGradebook(teacherUser.id, school.id, scalingExam.id, {
        overwriteManualOverrides: false,
      });

      assert.strictEqual(syncResult.status, "SYNCED_WITH_MANUAL_OVERRIDES");
      assert.strictEqual(syncResult.skippedOverridesCount, 1);

      const s1Candidate = syncResult.candidates.find((c) => c.studentId === students[0].student.id);
      assert.strictEqual(s1Candidate.status, "SKIPPED_OVERRIDE");

      // Verify DB: Score is strictly preserved at 42.00 and provenance is CBT_MANUAL_OVERRIDE
      const scorePreserved = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compExam.id,
          subjectResult: { enrollmentId: students[0].enrollment.id },
        },
      });
      assert.strictEqual(Number(scorePreserved.score), 42.00);
      assert.strictEqual(scorePreserved.provenance, ScoreProvenance.CBT_MANUAL_OVERRIDE);
    });

    await test("22. Attempt cancellation resets Gradebook score to null while strictly preserving provenance = CBT", async () => {
      // Student 3's attempt was perfect score (70.00). Now administrator voids attempt for malpractice.
      const s3Attempt = await prisma.cBTAttempt.findFirst({
        where: { examId: scalingExam.id, studentId: students[2].student.id },
      });
      assert.ok(s3Attempt);

      // Cancel attempt
      await prisma.cBTAttempt.update({
        where: { id: s3Attempt.id },
        data: { status: CBTAttemptStatus.CANCELLED },
      });

      // Run syncGradebook
      const syncResult = await examService.syncGradebook(teacherUser.id, school.id, scalingExam.id);

      const s3Candidate = syncResult.candidates.find((c) => c.studentId === students[2].student.id);
      assert.strictEqual(s3Candidate.status, "SKIPPED_CANCELLED");

      // DB Verification: Score is reset to null while provenance remains CBT
      const scoreRow = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compExam.id,
          subjectResult: { enrollmentId: students[2].enrollment.id },
        },
      });
      assert.ok(scoreRow, "AssessmentScore record must remain");
      assert.strictEqual(scoreRow.score, null, "Score must be reset to null");
      assert.strictEqual(scoreRow.provenance, ScoreProvenance.CBT, "Provenance must remain CBT");
    });

    // =========================================================================
    // SECTION 8: RECALCULATION & SECURITY (TESTS 23 - 24)
    // =========================================================================
    console.log("\n--- SECTION 8: Recalculation & Security (Tests 23-24) ---");

    await test("23. Automatic SubjectResult recalculation (total score, letter grade, remark, rankings)", async () => {
      // For Student 2:
      // compCA (weight 30%): has score 28.00 / 30.00
      // compExam (weight 70%): set score to 56.00 / 70.00
      // Total score = 28.00 + 56.00 = 84.00 (>= 70 -> Letter Grade "A", Distinction)
      const s2Attempt = await prisma.cBTAttempt.findFirst({
        where: { examId: scalingExam.id, studentId: students[1].student.id },
      });

      // Update attempt to raw 40/50 -> scaled (40/50)*70 = 56.00
      await prisma.cBTAttempt.update({
        where: { id: s2Attempt.id },
        data: {
          status: CBTAttemptStatus.SUBMITTED,
          totalScore: new Prisma.Decimal("40.00"),
        },
      });

      // Synchronize
      await examService.syncGradebook(teacherUser.id, school.id, scalingExam.id);

      // Verify PostgreSQL SubjectResult
      const subjResult = await prisma.subjectResult.findFirst({
        where: {
          academicYearId: academicYear.id,
          termId: term.id,
          subjectId: subject.id,
          enrollmentId: students[1].enrollment.id,
        },
      });

      assert.ok(subjResult, "SubjectResult must exist");
      assert.strictEqual(Number(subjResult.totalScore), 84.00);
      assert.strictEqual(subjResult.letterGrade, "A");
      assert.strictEqual(subjResult.remark, "Distinction");
      assert.strictEqual(subjResult.isIncomplete, false);
      assert.ok(subjResult.version >= 2);
    });

    await test("24. Cross-tenant and cross-school synchronization access strictly rejected", async () => {
      // 1. Foreign user from Tenant B / School B attempts sync on School A exam
      let crossTenantErr = null;
      try {
        await examService.syncGradebook(foreignUser.id, undefined, scalingExam.id);
      } catch (e) {
        crossTenantErr = e;
      }
      assert.ok(crossTenantErr, "Foreign tenant user must be rejected");
      assert.strictEqual(crossTenantErr.status, 403);

      // 2. Caller claims foreign schoolId (rejected as 404 to avoid ID enumeration or 403)
      let crossSchoolErr = null;
      try {
        await examService.syncGradebook(teacherUser.id, schoolForeign.id, scalingExam.id);
      } catch (e) {
        crossSchoolErr = e;
      }
      assert.ok(crossSchoolErr, "Foreign schoolId must be rejected");
      assert.ok(
        crossSchoolErr.status === 404 || crossSchoolErr.status === 403,
        `Expected 404 or 403 but got ${crossSchoolErr.status}`
      );
    });

    console.log(`\n=== STAGE 5 INTEGRATION SUITE FINISHED: ${passedTests}/${totalTests} TESTS PASSED ===\n`);
  } finally {
    console.log("[TEARDOWN] Cleaning up isolated Stage 5 fixtures...");
    try {
      if (cleanup.examIds.length > 0) {
        const attempts = await prisma.cBTAttempt.findMany({
          where: { examId: { in: cleanup.examIds } },
          select: { id: true },
        });
        const attemptIds = attempts.map((a) => a.id);
        if (attemptIds.length > 0) {
          await prisma.cBTAttemptAnswer.deleteMany({ where: { attemptId: { in: attemptIds } } });
          await prisma.cBTAttempt.deleteMany({ where: { id: { in: attemptIds } } });
        }
        await prisma.cBTAuditLog.deleteMany({ where: { examId: { in: cleanup.examIds } } });
        await prisma.cBTQuestion.deleteMany({ where: { examId: { in: cleanup.examIds } } });
        await prisma.cBTExam.deleteMany({ where: { id: { in: cleanup.examIds } } });
      }

      if (cleanup.studentIds.length > 0) {
        await prisma.scoreAuditLog.deleteMany({ where: { studentId: { in: cleanup.studentIds } } });
        await prisma.assessmentScore.deleteMany({
          where: { subjectResult: { enrollment: { studentId: { in: cleanup.studentIds } } } },
        });
        await prisma.subjectResult.deleteMany({
          where: { enrollment: { studentId: { in: cleanup.studentIds } } },
        });
        await prisma.studentEnrollment.deleteMany({ where: { studentId: { in: cleanup.studentIds } } });
        await prisma.student.deleteMany({ where: { id: { in: cleanup.studentIds } } });
      }

      if (cleanup.componentIds.length > 0) {
        await prisma.assessmentComponent.deleteMany({ where: { id: { in: cleanup.componentIds } } });
      }
      if (cleanup.assignmentIds.length > 0) {
        await prisma.teacherSubjectAssignment.deleteMany({ where: { id: { in: cleanup.assignmentIds } } });
      }
      if (cleanup.staffProfileIds.length > 0) {
        await prisma.staffProfile.deleteMany({ where: { id: { in: cleanup.staffProfileIds } } });
      }
      if (cleanup.gradingScaleIds.length > 0) {
        await prisma.academicGradingConfig.deleteMany({ where: { gradingScaleId: { in: cleanup.gradingScaleIds } } });
        await prisma.gradeBoundary.deleteMany({ where: { gradingScaleId: { in: cleanup.gradingScaleIds } } });
        await prisma.gradingScale.deleteMany({ where: { id: { in: cleanup.gradingScaleIds } } });
      }
      if (cleanup.classIds.length > 0) {
        await prisma.gradebookSubmission.deleteMany({ where: { classId: { in: cleanup.classIds } } });
      }
      if (cleanup.classArmIds.length > 0) {
        await prisma.classArm.deleteMany({ where: { id: { in: cleanup.classArmIds } } });
      }
      if (cleanup.classIds.length > 0) {
        await prisma.class.deleteMany({ where: { id: { in: cleanup.classIds } } });
      }
      if (cleanup.subjectIds.length > 0) {
        await prisma.subject.deleteMany({ where: { id: { in: cleanup.subjectIds } } });
      }
      if (cleanup.academicTermIds.length > 0) {
        await prisma.academicTerm.deleteMany({ where: { id: { in: cleanup.academicTermIds } } });
      }
      if (cleanup.academicYearIds.length > 0) {
        await prisma.academicYear.deleteMany({ where: { id: { in: cleanup.academicYearIds } } });
      }
      if (cleanup.userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: cleanup.userIds } } });
      }
      if (cleanup.roleIds.length > 0) {
        await prisma.role.deleteMany({ where: { id: { in: cleanup.roleIds } } });
      }
      if (cleanup.schoolIds.length > 0) {
        await prisma.campus.deleteMany({ where: { schoolId: { in: cleanup.schoolIds } } });
        await prisma.school.deleteMany({ where: { id: { in: cleanup.schoolIds } } });
      }
      if (cleanup.tenantIds.length > 0) {
        await prisma.tenant.deleteMany({ where: { id: { in: cleanup.tenantIds } } });
      }
      console.log("[TEARDOWN] Cleanup completed.\n");
    } catch (e) {
      console.error("[TEARDOWN ERROR]", e);
    } finally {
      await prisma.$disconnect();
    }
  }
}

runStage5ComprehensiveIntegrationTests()
  .then(() => {
    console.log("=== ALL STAGE 5 INTEGRATION TESTS PASSED ===");
    process.exit(0);
  })
  .catch((err) => {
    console.error("FATAL ERROR IN STAGE 5 INTEGRATION TESTS:", err);
    process.exit(1);
  });
