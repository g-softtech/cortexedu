/**
 * SchoolOS v2 — Step 5G Stage 1 CBT-to-Gradebook Integration Tests
 *
 * Targeted Verification:
 * 1. Target Database Isolation: Verified strictly against schoolos_v2_test.
 * 2. Closed-Exam Concurrency Guards:
 *    - Rejection of saveAnswer (409 EXAM_NOT_ACTIVE) when exam is CLOSED.
 *    - Rejection of submitAttempt (409 EXAM_CLOSED) when exam is CLOSED.
 *    - Post-commit timeout settlement on expired deadline: TIMED_OUT committed to DB before 403 EXAM_DEADLINE_EXPIRED thrown.
 *    - Idempotency of submitAttempt on already finalized attempt.
 * 3. CBTGradebookIntegrationService Core Ingestion:
 *    - Scaling: pure decimal arithmetic clamped to [0, compMaxScore], ROUND_HALF_UP to 2 decimal places.
 *    - Rejection of sync on non-closed exam (400 EXAM_NOT_CLOSED).
 *    - Gradebook Submission lock check (409 GRADEBOOK_LOCKED on SUBMITTED, APPROVED, PUBLISHED).
 *    - Ingestion of SUBMITTED attempts with provenance: CBT.
 *    - Ingestion of TIMED_OUT attempts with provenance: CBT.
 *    - Preservation of teacher manual overrides (provenance: CBT_MANUAL_OVERRIDE untouched).
 *    - Exclusion of CANCELLED attempts (score: null, provenance: CBT).
 *    - Keeping unattempted students at null score without marking them absent.
 *    - Re-sync idempotency with zero duplicate ScoreAuditLog records.
 *    - Recalculation of SubjectResult totals via ResultsEngineService.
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
  WorkflowStatus,
  ResultStatus,
} = require("@schoolos/database");

const { GradebookConfigRepository } = require("../dist/modules/gradebook-config/repositories/gradebook-config.repository.js");
const { ResultsEngineService } = require("../dist/modules/gradebook-config/services/results-engine.service.js");
const { CBTGradebookIntegrationService } = require("../dist/modules/cbt/services/cbt-gradebook-integration.service.js");
const { CBTRepository } = require("../dist/modules/cbt/repositories/cbt.repository.js");
const { CBTRandomizerService } = require("../dist/modules/cbt/services/cbt-randomizer.service.js");
const { CBTAttemptService } = require("../dist/modules/cbt/services/cbt-attempt.service.js");

const prisma = new PrismaClient({
  datasources: {
    db: { url: process.env.DATABASE_URL },
  },
});

async function runStage1IntegrationTests() {
  console.log("=== STARTING STEP 5G STAGE 1 INTEGRATION TESTS ===\n");

  // 1. Safety Check: Verify live test database identity
  const [dbIdentity] = await prisma.$queryRaw`SELECT current_database() as db;`;
  console.log(`[SAFETY CHECK] Verified database: ${dbIdentity.db}`);
  if (dbIdentity.db !== "schoolos_v2_test") {
    throw new Error(`CRITICAL ABORT: Attempting to run tests against '${dbIdentity.db}'! Expected 'schoolos_v2_test'.`);
  }

  // Instantiate services
  const configRepo = new GradebookConfigRepository();
  const resultsEngine = new ResultsEngineService(configRepo);
  const integrationService = new CBTGradebookIntegrationService(resultsEngine);
  const cbtRepo = new CBTRepository();
  const randomizer = new CBTRandomizerService();
  const attemptService = new CBTAttemptService(cbtRepo, randomizer);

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
    attemptIds: [],
    componentIds: [],
    gradingScaleIds: [],
  };

  let totalTests = 0;
  let passedTests = 0;

  async function test(name, fn) {
    totalTests++;
    try {
      await fn();
      console.log(`  ✓ [${totalTests}] ${name}`);
      passedTests++;
    } catch (err) {
      console.error(`  ✗ [${totalTests}] ${name}`);
      console.error(err);
      throw err;
    }
  }

  try {
    // -------------------------------------------------------------------------
    // SEED FIXTURES
    // -------------------------------------------------------------------------
    console.log("[SETUP] Seeding isolated Stage 1 fixtures in schoolos_v2_test...");

    const tenant = await prisma.tenant.create({
      data: {
        name: `Tenant-Step5G-${runSuffix}`,
        slug: `tenant-step5g-${runSuffix}`,
        status: TenantStatus.ACTIVE,
      },
    });
    cleanup.tenantIds.push(tenant.id);

    const school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `School-Step5G-${runSuffix}`,
        code: `SCH_${runSuffix}`.slice(0, 16),
        status: SchoolStatus.ACTIVE,
      },
    });
    cleanup.schoolIds.push(school.id);

    const campus = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Main Campus ${runSuffix}`,
        code: `CMP_${runSuffix}`.slice(0, 16),
      },
    });

    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `2026/2027-${runSuffix}`,
        code: `AY_${runSuffix}`.slice(0, 16),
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
        name: `First Term ${runSuffix}`,
        code: `T1_${runSuffix}`.slice(0, 16),
        startDate: new Date("2026-09-01"),
        endDate: new Date("2026-12-15"),
        status: AcademicStatus.ACTIVE,
      },
    });
    cleanup.academicTermIds.push(term.id);

    const cls = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `SS2-${runSuffix}`,
        code: `SS2_${runSuffix}`.slice(0, 16),
      },
    });
    cleanup.classIds.push(cls.id);

    const arm = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: cls.id,
        campusId: campus.id,
        name: `Gold-${runSuffix}`,
        code: `GLD_${runSuffix}`.slice(0, 16),
      },
    });
    cleanup.classArmIds.push(arm.id);

    const subject = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Mathematics-${runSuffix}`,
        normalizedName: `mathematics-${runSuffix}`.toLowerCase(),
        code: `MTH_${runSuffix}`.slice(0, 16),
        normalizedCode: `mth_${runSuffix}`.toLowerCase().slice(0, 16),
      },
    });
    cleanup.subjectIds.push(subject.id);

    // Create Teacher User & Staff Profile
    const teacherUser = await prisma.user.create({
      data: {
        email: `teacher-${runSuffix}@schoolos.test`,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
        firstName: "Teacher",
        lastName: "Math",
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
        staffNumber: `STF-${runSuffix}`.slice(0, 16),
        firstName: "Teacher",
        lastName: "Math",
        gender: Gender.FEMALE,
        dateOfBirth: new Date("1990-01-01"),
        status: StaffStatus.ACTIVE,
      },
    });
    cleanup.staffProfileIds.push(teacherProfile.id);

    // Setup Grading Scale: A1 (75-100), B2 (65-75), C4 (50-65), F9 (0-50)
    const gradingScale = await prisma.gradingScale.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Standard WASSCE-${runSuffix}`,
        code: `WASSCE-${runSuffix}`,
        isDefault: true,
      },
    });
    cleanup.gradingScaleIds.push(gradingScale.id);

    await prisma.gradeBoundary.createMany({
      data: [
        {
          tenantId: tenant.id,
          schoolId: school.id,
          gradingScaleId: gradingScale.id,
          minScore: 75,
          maxScore: 100,
          letterGrade: "A1",
          gradePoint: 4.0,
          remark: "Excellent",
          sequenceOrder: 1,
        },
        {
          tenantId: tenant.id,
          schoolId: school.id,
          gradingScaleId: gradingScale.id,
          minScore: 65,
          maxScore: 75,
          letterGrade: "B2",
          gradePoint: 3.5,
          remark: "Very Good",
          sequenceOrder: 2,
        },
        {
          tenantId: tenant.id,
          schoolId: school.id,
          gradingScaleId: gradingScale.id,
          minScore: 50,
          maxScore: 65,
          letterGrade: "C4",
          gradePoint: 2.5,
          remark: "Credit",
          sequenceOrder: 3,
        },
        {
          tenantId: tenant.id,
          schoolId: school.id,
          gradingScaleId: gradingScale.id,
          minScore: 0,
          maxScore: 50,
          letterGrade: "F9",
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

    // Assessment System Setup:
    // AssessmentType: EXAM
    const examType = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: "Terminal Examination",
        code: `EX_${runSuffix}`.slice(0, 16),
      },
    });

    // AssessmentComponent: Examination (maxScore: 60, weight: 60)
    const examComp = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        assessmentTypeId: examType.id,
        title: "Terminal Examination",
        maxScore: new Prisma.Decimal("60"),
        weight: new Prisma.Decimal("60"),
        sequenceOrder: 3,
      },
    });
    cleanup.componentIds.push(examComp.id);

    // Setup 5 Students & Enrollments & SubjectResults
    const students = [];
    const enrollments = [];
    const subjectResults = [];

    for (let i = 1; i <= 5; i++) {
      const studentId = crypto.randomUUID();
      const studentUser = await prisma.user.create({
        data: {
          id: studentId,
          email: `student${i}-${runSuffix}@schoolos.test`,
          passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
          firstName: `Student${i}`,
          lastName: `Cohort`,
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
              status: "ACTIVE",
            },
          },
        },
      });
      cleanup.userIds.push(studentUser.id);

      const stud = await prisma.student.create({
        data: {
          id: studentId,
          tenantId: tenant.id,
          schoolId: school.id,
          studentNumber: `STU-${runSuffix}-${i}`,
          firstName: `Student${i}`,
          lastName: `Cohort`,
          status: StudentStatus.ACTIVE,
        },
      });
      cleanup.studentIds.push(stud.id);
      students.push({ student: stud, user: studentUser });

      const enr = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          studentId: stud.id,
          academicYearId: academicYear.id,
          classId: cls.id,
          classArmId: arm.id,
          campusId: campus.id,
          enrollmentDate: new Date("2026-09-01"),
          status: EnrollmentStatus.ACTIVE,
        },
      });
      enrollments.push(enr);

      const subRes = await prisma.subjectResult.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: term.id,
          enrollmentId: enr.id,
          subjectId: subject.id,
          gradingScaleId: gradingScale.id,
          status: ResultStatus.DRAFT,
        },
      });
      subjectResults.push(subRes);
    }

    console.log(`[SETUP] Fixtures seeded: 1 school, 1 class arm, 1 grading scale, 5 students & subject results.\n`);

    // =========================================================================
    // PART A: CLOSED-EXAMINATION CONCURRENCY & TIMEOUT INVARIANTS
    // =========================================================================
    console.log("--- PART A: Closed-Exam Concurrency & Timeout Invariants ---");

    const examQuestions = [
      {
        id: crypto.randomUUID(),
        questionType: CBTQuestionType.SINGLE_CHOICE,
        questionText: "What is 7 * 8?",
        points: 50,
        orderIndex: 0,
        options: [
          { id: crypto.randomUUID(), content: "54", isCorrect: false, orderIndex: 0 },
          { id: crypto.randomUUID(), content: "56", isCorrect: true, orderIndex: 1 },
        ],
      },
      {
        id: crypto.randomUUID(),
        questionType: CBTQuestionType.SINGLE_CHOICE,
        questionText: "What is 12 + 15?",
        points: 50,
        orderIndex: 1,
        options: [
          { id: crypto.randomUUID(), content: "27", isCorrect: true, orderIndex: 0 },
          { id: crypto.randomUUID(), content: "29", isCorrect: false, orderIndex: 1 },
        ],
      },
    ];

    const testExam1 = await cbtRepo.createExam({
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: cls.id,
      classArmId: arm.id,
      subjectId: subject.id,
      authorId: teacherProfile.id,
      title: `Test Exam 1-${runSuffix}`,
      durationMinutes: 60,
      totalMarks: new Prisma.Decimal("100"),
      passMarks: new Prisma.Decimal("50"),
      startDateTime: new Date(Date.now() - 3600000),
      endDateTime: new Date(Date.now() + 3600000),
      status: CBTExamStatus.PUBLISHED,
    });
    const updatedExam1 = await cbtRepo.syncQuestions(testExam1.id, examQuestions);
    await prisma.cBTExam.update({
      where: { id: testExam1.id },
      data: { publishedPayload: { questions: updatedExam1.questions } },
    });
    cleanup.examIds.push(testExam1.id);

    // Create an in-progress attempt for Student 1
    const student1 = students[0];
    const attempt1Id = crypto.randomUUID();
    const attempt1 = await cbtRepo.createAttemptWithPreallocatedAnswers({
      id: attempt1Id,
      tenantId: tenant.id,
      schoolId: school.id,
      examId: testExam1.id,
      studentId: student1.student.id,
      startedAt: new Date(),
      deadline: new Date(Date.now() + 3600000),
      seed: "12345",
      questions: updatedExam1.questions,
    });
    cleanup.attemptIds.push(attempt1.id);

    const testQuestion1 = updatedExam1.questions[0];
    const correctOpt1 = testQuestion1.options.find((o) => o.isCorrect) || testQuestion1.options[0];

    // Test 1: saveAnswer fails with 409 EXAM_NOT_ACTIVE when exam is CLOSED
    await test("saveAnswer rejects answer save with 409 EXAM_NOT_ACTIVE when exam is CLOSED", async () => {
      // Transition exam to CLOSED
      await prisma.cBTExam.update({
        where: { id: testExam1.id },
        data: { status: CBTExamStatus.CLOSED },
      });

      let caughtErr = null;
      try {
        await attemptService.saveAnswer(
          { sub: student1.user.id, studentId: student1.student.id },
          attempt1.id,
          {
            schoolId: school.id,
            questionId: testQuestion1.id,
            answerPayload: { selectedOptionId: correctOpt1.id },
            expectedVersion: 1,
          }
        );
      } catch (err) {
        caughtErr = err;
      }

      assert(caughtErr, "Expected saveAnswer to throw");
      const resp = caughtErr.getResponse();
      assert.strictEqual(resp.code, "EXAM_NOT_ACTIVE");
    });

    // Test 2: submitAttempt fails with 409 EXAM_CLOSED when exam is CLOSED
    await test("submitAttempt rejects candidate submission with 409 EXAM_CLOSED when exam is CLOSED", async () => {
      let caughtErr = null;
      try {
        await attemptService.submitAttempt(
          { sub: student1.user.id, studentId: student1.student.id },
          school.id,
          attempt1.id
        );
      } catch (err) {
        caughtErr = err;
      }

      assert(caughtErr, "Expected submitAttempt to throw");
      const resp = caughtErr.getResponse();
      assert.strictEqual(resp.code, "EXAM_CLOSED");
    });

    // Test 3: Post-commit settlement on expired deadline commits TIMED_OUT before throwing 403
    await test("saveAnswer on expired deadline commits TIMED_OUT settlement to DB before throwing 403 EXAM_DEADLINE_EXPIRED", async () => {
      // Reopen exam to PUBLISHED
      await prisma.cBTExam.update({
        where: { id: testExam1.id },
        data: { status: CBTExamStatus.PUBLISHED },
      });

      // Set attempt deadline to 5 minutes ago
      await prisma.cBTAttempt.update({
        where: { id: attempt1.id },
        data: { deadline: new Date(Date.now() - 300000) },
      });

      let caughtErr = null;
      try {
        await attemptService.saveAnswer(
          { sub: student1.user.id, studentId: student1.student.id },
          attempt1.id,
          {
            schoolId: school.id,
            questionId: testQuestion1.id,
            answerPayload: { selectedOptionId: correctOpt1.id },
            expectedVersion: 1,
          }
        );
      } catch (err) {
        caughtErr = err;
      }

      assert(caughtErr, "Expected saveAnswer to throw deadline expiration error");
      const resp = caughtErr.getResponse();
      assert.strictEqual(resp.code, "EXAM_DEADLINE_EXPIRED");
      assert.strictEqual(resp.attemptStatus, CBTAttemptStatus.TIMED_OUT);

      // Verify DB persistence: the rollback contradiction is resolved because TIMED_OUT is committed!
      const settledAttempt = await prisma.cBTAttempt.findUnique({
        where: { id: attempt1.id },
      });
      assert.strictEqual(settledAttempt.status, CBTAttemptStatus.TIMED_OUT);
      assert.notStrictEqual(settledAttempt.totalScore, null);
    });

    // Test 4: Idempotent resubmission of settled attempt returns stored score
    await test("submitAttempt on already-settled TIMED_OUT attempt succeeds idempotently", async () => {
      const res = await attemptService.submitAttempt(
        { sub: student1.user.id, studentId: student1.student.id },
        school.id,
        attempt1.id
      );

      assert.strictEqual(res.success, true);
      assert.strictEqual(res.status, CBTAttemptStatus.TIMED_OUT);
      assert.strictEqual(res.isFinalized, true);
    });

    // =========================================================================
    // PART B: CBT-TO-GRADEBOOK CORE INGESTION FOUNDATION
    // =========================================================================
    console.log("\n--- PART B: CBT-to-Gradebook Ingestion & Settlement ---");

    // Create Exam 2, linked to AssessmentComponent (examComp, maxScore: 60)
    const testExam2 = await cbtRepo.createExam({
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: cls.id,
      classArmId: arm.id,
      subjectId: subject.id,
      assessmentComponentId: examComp.id,
      authorId: teacherProfile.id,
      title: `SS2 Math CBT Examination-${runSuffix}`,
      durationMinutes: 60,
      totalMarks: new Prisma.Decimal("100"),
      passMarks: new Prisma.Decimal("50"),
      startDateTime: new Date(Date.now() - 3600000),
      endDateTime: new Date(Date.now() + 3600000),
      status: CBTExamStatus.PUBLISHED,
      publishedPayload: { questions: examQuestions },
    });
    const updatedExam2 = await cbtRepo.syncQuestions(testExam2.id, examQuestions);
    await prisma.cBTExam.update({
      where: { id: testExam2.id },
      data: { publishedPayload: { questions: updatedExam2.questions } },
    });
    cleanup.examIds.push(testExam2.id);

    // Setup Attempts for the 5 students on Exam 2:
    // Candidate 1: SUBMITTED with raw totalScore 80 (expected scaled: 80/100 * 60 = 48.00)
    const attStud1 = await prisma.cBTAttempt.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        examId: testExam2.id,
        studentId: students[0].student.id,
        status: CBTAttemptStatus.SUBMITTED,
        startedAt: new Date(Date.now() - 1800000),
        submittedAt: new Date(Date.now() - 600000),
        deadline: new Date(Date.now() + 1800000),
        totalScore: new Prisma.Decimal("80.00"),
        percentage: new Prisma.Decimal("80.00"),
        isPassed: true,
        seed: "101",
      },
    });
    cleanup.attemptIds.push(attStud1.id);

    // Candidate 2: TIMED_OUT with raw totalScore 50 (expected scaled: 50/100 * 60 = 30.00)
    const attStud2 = await prisma.cBTAttempt.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        examId: testExam2.id,
        studentId: students[1].student.id,
        status: CBTAttemptStatus.TIMED_OUT,
        startedAt: new Date(Date.now() - 3600000),
        submittedAt: new Date(Date.now() - 10000),
        deadline: new Date(Date.now() - 10000),
        totalScore: new Prisma.Decimal("50.00"),
        percentage: new Prisma.Decimal("50.00"),
        isPassed: true,
        seed: "102",
      },
    });
    cleanup.attemptIds.push(attStud2.id);

    // Candidate 3: Has SUBMITTED attempt (70/100 -> 42.00), BUT has teacher manual override (score 55.00)
    const attStud3 = await prisma.cBTAttempt.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        examId: testExam2.id,
        studentId: students[2].student.id,
        status: CBTAttemptStatus.SUBMITTED,
        startedAt: new Date(Date.now() - 1800000),
        submittedAt: new Date(Date.now() - 600000),
        deadline: new Date(Date.now() + 1800000),
        totalScore: new Prisma.Decimal("70.00"),
        percentage: new Prisma.Decimal("70.00"),
        isPassed: true,
        seed: "103",
      },
    });
    cleanup.attemptIds.push(attStud3.id);

    // Pre-create manual override AssessmentScore for Candidate 3
    await prisma.assessmentScore.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        subjectResultId: subjectResults[2].id,
        assessmentComponentId: examComp.id,
        score: new Prisma.Decimal("55.00"),
        maxScore: new Prisma.Decimal("60.00"),
        weight: new Prisma.Decimal("60.00"),
        isAbsent: false,
        isExempt: false,
        provenance: ScoreProvenance.CBT_MANUAL_OVERRIDE,
        version: 1,
      },
    });

    // Candidate 4: CANCELLED attempt with raw score 90 (must result in null score)
    const attStud4 = await prisma.cBTAttempt.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        examId: testExam2.id,
        studentId: students[3].student.id,
        status: CBTAttemptStatus.CANCELLED,
        startedAt: new Date(Date.now() - 1800000),
        deadline: new Date(Date.now() + 1800000),
        totalScore: new Prisma.Decimal("90.00"),
        percentage: new Prisma.Decimal("90.00"),
        isPassed: true,
        seed: "104",
      },
    });
    cleanup.attemptIds.push(attStud4.id);

    // Candidate 5: No attempt (Unattempted)

    // Test 5: Reject sync on non-closed exam
    await test("syncGradebookForExam rejects sync on non-closed exam with 400 EXAM_NOT_CLOSED", async () => {
      let caughtErr = null;
      try {
        await integrationService.syncGradebookForExam({
          tenantId: tenant.id,
          schoolId: school.id,
          examId: testExam2.id,
          actorUserId: teacherUser.id,
          actorRole: "TEACHER",
        });
      } catch (err) {
        caughtErr = err;
      }

      assert(caughtErr, "Expected sync to throw on PUBLISHED exam");
      const resp = caughtErr.getResponse();
      assert.strictEqual(resp.code, "EXAM_NOT_CLOSED");
    });

    // Mark Exam 2 as CLOSED
    await prisma.cBTExam.update({
      where: { id: testExam2.id },
      data: { status: CBTExamStatus.CLOSED },
    });

    // Test 6: Gradebook Submission Lock Guardrail
    await test("syncGradebookForExam enforces submission lock guardrail (409 GRADEBOOK_LOCKED on SUBMITTED, APPROVED, PUBLISHED)", async () => {
      // Create a SUBMITTED GradebookSubmission
      const submission = await prisma.gradebookSubmission.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: cls.id,
          classArmId: arm.id,
          subjectId: subject.id,
          status: WorkflowStatus.SUBMITTED,
        },
      });

      // Attempt sync: must reject with 409 GRADEBOOK_LOCKED
      let caughtErr = null;
      try {
        await integrationService.syncGradebookForExam({
          tenantId: tenant.id,
          schoolId: school.id,
          examId: testExam2.id,
          actorUserId: teacherUser.id,
          actorRole: "TEACHER",
        });
      } catch (err) {
        caughtErr = err;
      }
      assert(caughtErr, "Expected sync to reject on SUBMITTED gradebook");
      assert.strictEqual(caughtErr.getResponse().code, "GRADEBOOK_LOCKED");

      // Test with APPROVED
      await prisma.gradebookSubmission.update({
        where: { id: submission.id },
        data: { status: WorkflowStatus.APPROVED },
      });
      try {
        await integrationService.syncGradebookForExam({
          tenantId: tenant.id,
          schoolId: school.id,
          examId: testExam2.id,
          actorUserId: teacherUser.id,
          actorRole: "TEACHER",
        });
        assert.fail("Expected sync to reject on APPROVED gradebook");
      } catch (err) {
        assert.strictEqual(err.getResponse().code, "GRADEBOOK_LOCKED");
      }

      // Test with PUBLISHED
      await prisma.gradebookSubmission.update({
        where: { id: submission.id },
        data: { status: WorkflowStatus.PUBLISHED },
      });
      try {
        await integrationService.syncGradebookForExam({
          tenantId: tenant.id,
          schoolId: school.id,
          examId: testExam2.id,
          actorUserId: teacherUser.id,
          actorRole: "TEACHER",
        });
        assert.fail("Expected sync to reject on PUBLISHED gradebook");
      } catch (err) {
        assert.strictEqual(err.getResponse().code, "GRADEBOOK_LOCKED");
      }

      // Transition to REJECTED (unlocked): sync should now be allowed
      await prisma.gradebookSubmission.update({
        where: { id: submission.id },
        data: { status: WorkflowStatus.REJECTED },
      });
    });

    // Test 7: Successful Initial Ingestion with Provenance & Override Preservation
    await test("syncGradebookForExam successfully ingests CBT scores with correct scaling, provenance, and override preservation", async () => {
      const result = await integrationService.syncGradebookForExam({
        tenantId: tenant.id,
        schoolId: school.id,
        examId: testExam2.id,
        actorUserId: teacherUser.id,
        actorRole: "TEACHER",
      });

      // Verify overall ingestion result
      assert.strictEqual(result.examId, testExam2.id);
      assert.strictEqual(result.assessmentComponentId, examComp.id);
      assert.strictEqual(result.totalEligible, 5);
      assert.strictEqual(result.syncedCount, 2); // Student 1 & Student 2
      assert.strictEqual(result.skippedOverridesCount, 1); // Student 3 preserved
      assert.strictEqual(result.cancelledCount, 1); // Student 4
      assert.strictEqual(result.unattemptedCount, 1); // Student 5
      assert.strictEqual(result.status, "SYNCED_WITH_MANUAL_OVERRIDES");

      // Verify Candidate 1 in DB: 80 / 100 * 60 = 48.00, provenance CBT
      const score1 = await prisma.assessmentScore.findUnique({
        where: {
          tenantId_schoolId_subjectResultId_assessmentComponentId: {
            tenantId: tenant.id,
            schoolId: school.id,
            subjectResultId: subjectResults[0].id,
            assessmentComponentId: examComp.id,
          },
        },
      });
      assert(score1, "Score 1 must exist");
      assert.strictEqual(Number(score1.score), 48.0);
      assert.strictEqual(score1.provenance, ScoreProvenance.CBT);
      assert.strictEqual(score1.isAbsent, false);

      // Verify ScoreAuditLog for Candidate 1
      const auditLog1 = await prisma.scoreAuditLog.findFirst({
        where: { assessmentScoreId: score1.id },
      });
      assert(auditLog1, "Audit log 1 must exist");
      assert.strictEqual(Number(auditLog1.newScore), 48.0);
      assert.strictEqual(auditLog1.actorUserId, teacherUser.id);

      // Verify Candidate 2 in DB: 50 / 100 * 60 = 30.00, provenance CBT
      const score2 = await prisma.assessmentScore.findUnique({
        where: {
          tenantId_schoolId_subjectResultId_assessmentComponentId: {
            tenantId: tenant.id,
            schoolId: school.id,
            subjectResultId: subjectResults[1].id,
            assessmentComponentId: examComp.id,
          },
        },
      });
      assert(score2, "Score 2 must exist");
      assert.strictEqual(Number(score2.score), 30.0);
      assert.strictEqual(score2.provenance, ScoreProvenance.CBT);

      // Verify Candidate 3 in DB: Manual override preserved at 55.00 (NOT overwritten by 42.00)
      const score3 = await prisma.assessmentScore.findUnique({
        where: {
          tenantId_schoolId_subjectResultId_assessmentComponentId: {
            tenantId: tenant.id,
            schoolId: school.id,
            subjectResultId: subjectResults[2].id,
            assessmentComponentId: examComp.id,
          },
        },
      });
      assert(score3, "Score 3 must exist");
      assert.strictEqual(Number(score3.score), 55.0);
      assert.strictEqual(score3.provenance, ScoreProvenance.CBT_MANUAL_OVERRIDE);

      // Verify Candidate 4 in DB: Cancelled attempt without prior score -> no score row created
      const score4 = await prisma.assessmentScore.findUnique({
        where: {
          tenantId_schoolId_subjectResultId_assessmentComponentId: {
            tenantId: tenant.id,
            schoolId: school.id,
            subjectResultId: subjectResults[3].id,
            assessmentComponentId: examComp.id,
          },
        },
      });
      assert.strictEqual(score4, null, "Candidate 4 with cancelled attempt has no score row created");

      // Verify Candidate 5: Unattempted candidate has NO score row (or score null), not marked absent
      const score5 = await prisma.assessmentScore.findUnique({
        where: {
          tenantId_schoolId_subjectResultId_assessmentComponentId: {
            tenantId: tenant.id,
            schoolId: school.id,
            subjectResultId: subjectResults[4].id,
            assessmentComponentId: examComp.id,
          },
        },
      });
      assert.strictEqual(score5, null);

      // Verify ResultsEngine recalculation for Candidate 1
      const updatedSubRes1 = await prisma.subjectResult.findUnique({
        where: { id: subjectResults[0].id },
      });
      assert(updatedSubRes1.totalScore !== null, "SubjectResult 1 must have recalculated totalScore");
      assert.strictEqual(Number(updatedSubRes1.totalScore), 48.0);
      assert.strictEqual(updatedSubRes1.letterGrade, "F9"); // 48/100 falls in 0-50 (F9)
    });

    // Test 8: Re-sync Idempotency & Zero Duplicate Audit Logs
    await test("syncGradebookForExam is idempotent and creates zero duplicate ScoreAuditLog rows on re-sync", async () => {
      const initialLogsCount = await prisma.scoreAuditLog.count({
        where: {
          tenantId: tenant.id,
          schoolId: school.id,
        },
      });

      const resyncResult = await integrationService.syncGradebookForExam({
        tenantId: tenant.id,
        schoolId: school.id,
        examId: testExam2.id,
        actorUserId: teacherUser.id,
        actorRole: "TEACHER",
      });

      assert.strictEqual(resyncResult.status, "SYNCED_WITH_MANUAL_OVERRIDES");
      assert.strictEqual(resyncResult.syncedCount, 2);

      const postLogsCount = await prisma.scoreAuditLog.count({
        where: {
          tenantId: tenant.id,
          schoolId: school.id,
        },
      });

      assert.strictEqual(
        postLogsCount,
        initialLogsCount,
        `Expected exactly 0 new audit log entries on identical re-sync (was ${initialLogsCount}, now ${postLogsCount})`
      );
    });

    // Test 9: Forced Override Sync (overwriteManualOverrides: true)
    await test("syncGradebookForExam with overwriteManualOverrides=true updates manual override to scaled CBT score", async () => {
      const overrideResult = await integrationService.syncGradebookForExam({
        tenantId: tenant.id,
        schoolId: school.id,
        examId: testExam2.id,
        actorUserId: teacherUser.id,
        actorRole: "TEACHER",
        overwriteManualOverrides: true,
      });

      // Now Student 3 should be synced to scaled score: 70 / 100 * 60 = 42.00 with provenance CBT
      const updatedScore3 = await prisma.assessmentScore.findUnique({
        where: {
          tenantId_schoolId_subjectResultId_assessmentComponentId: {
            tenantId: tenant.id,
            schoolId: school.id,
            subjectResultId: subjectResults[2].id,
            assessmentComponentId: examComp.id,
          },
        },
      });

      assert.strictEqual(Number(updatedScore3.score), 42.0);
      assert.strictEqual(updatedScore3.provenance, ScoreProvenance.CBT);
      assert.strictEqual(overrideResult.status, "FULLY_SYNCED");
      assert.strictEqual(overrideResult.syncedCount, 3); // Students 1, 2, and 3 now synced
      assert.strictEqual(overrideResult.skippedOverridesCount, 0);
    });

    // Test 10: Cancellation of previously synced attempt resets score to null and logs audit
    await test("syncGradebookForExam clears previously synced score to null when attempt is cancelled", async () => {
      // Cancel Student 1's attempt
      await prisma.cBTAttempt.update({
        where: { id: attStud1.id },
        data: { status: CBTAttemptStatus.CANCELLED },
      });

      await integrationService.syncGradebookForExam({
        tenantId: tenant.id,
        schoolId: school.id,
        examId: testExam2.id,
        actorUserId: teacherUser.id,
        actorRole: "TEACHER",
      });

      const updatedScore1 = await prisma.assessmentScore.findUnique({
        where: {
          tenantId_schoolId_subjectResultId_assessmentComponentId: {
            tenantId: tenant.id,
            schoolId: school.id,
            subjectResultId: subjectResults[0].id,
            assessmentComponentId: examComp.id,
          },
        },
      });

      assert.strictEqual(updatedScore1.score, null, "Cancelled attempt score must be reset to null");
      assert.strictEqual(updatedScore1.provenance, ScoreProvenance.CBT, "Provenance must remain CBT");
    });

    // Test 11: Authoritative Historical Resolution: Post-exam arm transfer persists score strictly to historical arm
    await test("syncGradebookForExam binds post-exam arm transfer candidate score strictly to historical arm", async () => {
      // 1. Create Arm B (Silver)
      const armB = await prisma.classArm.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          classId: cls.id,
          campusId: campus.id,
          name: `Silver-${runSuffix}`,
          code: `SLV_${runSuffix}`.slice(0, 16),
        },
      });
      cleanup.classArmIds.push(armB.id);

      // 2. Create Student 6
      const student6Id = crypto.randomUUID();
      const user6 = await prisma.user.create({
        data: {
          id: student6Id,
          email: `student6-${runSuffix}@schoolos.test`,
          passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
          firstName: "Student6",
          lastName: "ArmTransfer",
          platformRole: PlatformRole.USER,
          tenantMemberships: { create: { tenantId: tenant.id, status: "ACTIVE" } },
          schoolAccess: { create: { tenantId: tenant.id, schoolId: school.id, status: "ACTIVE" } },
        },
      });
      cleanup.userIds.push(user6.id);

      const stud6 = await prisma.student.create({
        data: {
          id: student6Id,
          tenantId: tenant.id,
          schoolId: school.id,
          studentNumber: `STU-${runSuffix}-6`,
          firstName: "Student6",
          lastName: "ArmTransfer",
          status: StudentStatus.ACTIVE,
        },
      });
      cleanup.studentIds.push(stud6.id);

      // Historical enrollment in Arm A (Gold) during exam
      const enr6Historical = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          studentId: stud6.id,
          academicYearId: academicYear.id,
          classId: cls.id,
          classArmId: arm.id, // Gold
          campusId: campus.id,
          enrollmentDate: new Date("2026-09-01T08:00:00Z"),
          exitDate: new Date("2026-10-15T00:00:00Z"), // Transferred to Arm B on Oct 15
          status: EnrollmentStatus.TRANSFERRED,
        },
      });

      // New active enrollment in Arm B (Silver) after exam
      const enr6Active = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          studentId: stud6.id,
          academicYearId: academicYear.id,
          classId: cls.id,
          classArmId: armB.id, // Silver
          campusId: campus.id,
          enrollmentDate: new Date("2026-10-15T00:00:00Z"),
          exitDate: null,
          status: EnrollmentStatus.ACTIVE,
        },
      });

      // Attempt taken on 2026-10-10 while student was in Arm A (Gold)
      const attStud6 = await prisma.cBTAttempt.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          examId: testExam2.id,
          studentId: stud6.id,
          status: CBTAttemptStatus.SUBMITTED,
          startedAt: new Date("2026-10-10T09:00:00Z"),
          deadline: new Date("2026-10-10T10:00:00Z"),
          submittedAt: new Date("2026-10-10T09:40:00Z"),
          totalScore: new Prisma.Decimal("80.00"),
          percentage: new Prisma.Decimal("80.00"),
          isPassed: true,
          seed: "88888",
        },
      });
      cleanup.attemptIds.push(attStud6.id);

      // Run sync across arms
      await integrationService.syncGradebookForExam({
        tenantId: tenant.id,
        schoolId: school.id,
        examId: testExam2.id,
        actorUserId: teacherUser.id,
        actorRole: "TEACHER",
      });

      // Verify score is written ONLY to Arm A's historical enrollment
      const subResHistorical = await prisma.subjectResult.findFirst({
        where: {
          enrollmentId: enr6Historical.id,
          subjectId: subject.id,
        },
        include: { scores: true },
      });
      assert(subResHistorical, "SubjectResult must exist for historical Arm A enrollment");
      const scoreInHistorical = subResHistorical.scores.find(
        (s) => s.assessmentComponentId === examComp.id
      );
      assert(scoreInHistorical, "AssessmentScore must exist on historical Arm A enrollment");
      assert.strictEqual(Number(scoreInHistorical.score), 48.0); // 80/100 * 60 = 48.00
      assert.strictEqual(scoreInHistorical.provenance, ScoreProvenance.CBT);

      // Verify Arm B (new active arm) has NO score written for this exam
      const subResActive = await prisma.subjectResult.findFirst({
        where: {
          enrollmentId: enr6Active.id,
          subjectId: subject.id,
        },
        include: { scores: true },
      });
      if (subResActive) {
        const scoreInActive = subResActive.scores.find(
          (s) => s.assessmentComponentId === examComp.id
        );
        assert.strictEqual(scoreInActive, undefined, "Score must NEVER be written to the new arm");
      }
    });

    // Test 12: Authoritative Historical Resolution: Withdrawn student with valid attempt is ingested into historical gradebook
    await test("syncGradebookForExam ingests score for withdrawn student with valid completed attempt", async () => {
      const student7Id = crypto.randomUUID();
      const user7 = await prisma.user.create({
        data: {
          id: student7Id,
          email: `student7-${runSuffix}@schoolos.test`,
          passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
          firstName: "Student7",
          lastName: "Withdrawn",
          platformRole: PlatformRole.USER,
          tenantMemberships: { create: { tenantId: tenant.id, status: "ACTIVE" } },
          schoolAccess: { create: { tenantId: tenant.id, schoolId: school.id, status: "ACTIVE" } },
        },
      });
      cleanup.userIds.push(user7.id);

      const stud7 = await prisma.student.create({
        data: {
          id: student7Id,
          tenantId: tenant.id,
          schoolId: school.id,
          studentNumber: `STU-${runSuffix}-7`,
          firstName: "Student7",
          lastName: "Withdrawn",
          status: StudentStatus.WITHDRAWN,
        },
      });
      cleanup.studentIds.push(stud7.id);

      // Student was enrolled on Sept 1, completed exam on Oct 10, withdrew on Oct 20
      const enr7 = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          studentId: stud7.id,
          academicYearId: academicYear.id,
          classId: cls.id,
          classArmId: arm.id,
          campusId: campus.id,
          enrollmentDate: new Date("2026-09-01T08:00:00Z"),
          exitDate: new Date("2026-10-20T00:00:00Z"),
          status: EnrollmentStatus.WITHDRAWN,
        },
      });

      const attStud7 = await prisma.cBTAttempt.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          examId: testExam2.id,
          studentId: stud7.id,
          status: CBTAttemptStatus.SUBMITTED,
          startedAt: new Date("2026-10-10T11:00:00Z"),
          deadline: new Date("2026-10-10T12:00:00Z"),
          submittedAt: new Date("2026-10-10T11:45:00Z"),
          totalScore: new Prisma.Decimal("90.00"),
          percentage: new Prisma.Decimal("90.00"),
          isPassed: true,
          seed: "77777",
        },
      });
      cleanup.attemptIds.push(attStud7.id);

      // Run sync
      await integrationService.syncGradebookForExam({
        tenantId: tenant.id,
        schoolId: school.id,
        examId: testExam2.id,
        actorUserId: teacherUser.id,
        actorRole: "TEACHER",
      });

      // Verify score was ingested into historical enrollment: 90 / 100 * 60 = 54.00
      const subRes7 = await prisma.subjectResult.findFirst({
        where: {
          enrollmentId: enr7.id,
          subjectId: subject.id,
        },
        include: { scores: true },
      });
      assert(subRes7, "SubjectResult must exist for withdrawn student's historical enrollment");
      const score7 = subRes7.scores.find((s) => s.assessmentComponentId === examComp.id);
      assert(score7, "AssessmentScore must exist for withdrawn student");
      assert.strictEqual(Number(score7.score), 54.0);
      assert.strictEqual(score7.provenance, ScoreProvenance.CBT);
    });

    // Test 13: Authoritative Historical Resolution: Ambiguous overlapping placement fails closed, preserves CBT attempt/score, and reports SYNC_PARTIAL
    await test("syncGradebookForExam fails closed on ambiguous overlapping enrollments and preserves CBT raw attempt", async () => {
      const student8Id = crypto.randomUUID();
      const user8 = await prisma.user.create({
        data: {
          id: student8Id,
          email: `student8-${runSuffix}@schoolos.test`,
          passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
          firstName: "Student8",
          lastName: "Ambiguous",
          platformRole: PlatformRole.USER,
          tenantMemberships: { create: { tenantId: tenant.id, status: "ACTIVE" } },
          schoolAccess: { create: { tenantId: tenant.id, schoolId: school.id, status: "ACTIVE" } },
        },
      });
      cleanup.userIds.push(user8.id);

      const stud8 = await prisma.student.create({
        data: {
          id: student8Id,
          tenantId: tenant.id,
          schoolId: school.id,
          studentNumber: `STU-${runSuffix}-8`,
          firstName: "Student8",
          lastName: "Ambiguous",
          status: StudentStatus.ACTIVE,
        },
      });
      cleanup.studentIds.push(stud8.id);

      // Two overlapping enrollments covering 2026-10-10 in the same arm:
      // Enrollment A: Sept 1 to Oct 20 (status: TRANSFERRED)
      // Enrollment B: Sept 15 to ongoing (status: ACTIVE)
      // Both windows contain attempt date 2026-10-10, creating an ambiguous historical overlap.
      // System MUST NOT guess using status: ACTIVE, and must fail closed.
      await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          studentId: stud8.id,
          academicYearId: academicYear.id,
          classId: cls.id,
          classArmId: arm.id,
          campusId: campus.id,
          enrollmentDate: new Date("2026-09-01T08:00:00Z"),
          exitDate: new Date("2026-10-20T00:00:00Z"),
          status: EnrollmentStatus.TRANSFERRED,
        },
      });

      await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          studentId: stud8.id,
          academicYearId: academicYear.id,
          classId: cls.id,
          classArmId: arm.id,
          campusId: campus.id,
          enrollmentDate: new Date("2026-09-15T08:00:00Z"),
          exitDate: null,
          status: EnrollmentStatus.ACTIVE,
        },
      });

      const attStud8 = await prisma.cBTAttempt.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          examId: testExam2.id,
          studentId: stud8.id,
          status: CBTAttemptStatus.SUBMITTED,
          startedAt: new Date("2026-10-10T14:00:00Z"),
          deadline: new Date("2026-10-10T15:00:00Z"),
          submittedAt: new Date("2026-10-10T14:35:00Z"),
          totalScore: new Prisma.Decimal("70.00"),
          percentage: new Prisma.Decimal("70.00"),
          isPassed: true,
          seed: "99999",
        },
      });
      cleanup.attemptIds.push(attStud8.id);

      // Run sync
      const result = await integrationService.syncGradebookForExam({
        tenantId: tenant.id,
        schoolId: school.id,
        examId: testExam2.id,
        actorUserId: teacherUser.id,
        actorRole: "TEACHER",
      });

      // 1. Verify CBT raw score and attempt are intact in DB
      const attemptAfter = await prisma.cBTAttempt.findUnique({
        where: { id: attStud8.id },
      });
      assert(attemptAfter, "CBT attempt must remain preserved");
      assert.strictEqual(Number(attemptAfter.totalScore), 70.0);
      assert.strictEqual(attemptAfter.status, CBTAttemptStatus.SUBMITTED);

      // 2. Verify reconcileCandidates identified the ambiguous candidate
      const cand8 = result.candidates.find((c) => c.studentId === stud8.id);
      assert(cand8, "Candidate 8 must be present in candidate results");
      assert.strictEqual(cand8.status, "AMBIGUOUS_ENROLLMENT");
      assert.strictEqual(cand8.rawAttemptScore, 70.0);
      assert.strictEqual(cand8.scaledScore, null);

      // 3. Overall status CANNOT be FULLY_SYNCED
      assert(
        result.status === "SYNC_PARTIAL" || result.status === "SYNC_PENDING",
        `Overall status must be SYNC_PARTIAL or SYNC_PENDING (got ${result.status})`
      );
      assert(result.issueCount > 0, "Issue count must reflect ambiguous placement");
    });

    console.log(`\n=== STAGE 1 INTEGRATION TESTS COMPLETED: ${passedTests}/${totalTests} PASSED ===`);
  } finally {
    console.log("[TEARDOWN] Cleaning up test fixtures in schoolos_v2_test...");
    try {
      if (cleanup.attemptIds.length > 0) {
        await prisma.cBTAttemptAnswer.deleteMany({
          where: { attemptId: { in: cleanup.attemptIds } },
        });
        await prisma.cBTAttempt.deleteMany({
          where: { id: { in: cleanup.attemptIds } },
        });
      }
      if (cleanup.examIds.length > 0) {
        await prisma.cBTOption.deleteMany({
          where: { question: { examId: { in: cleanup.examIds } } },
        });
        await prisma.cBTQuestion.deleteMany({
          where: { examId: { in: cleanup.examIds } },
        });
        await prisma.cBTExam.deleteMany({
          where: { id: { in: cleanup.examIds } },
        });
      }
      if (cleanup.tenantIds.length > 0) {
        await prisma.scoreAuditLog.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.assessmentScore.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.subjectResult.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.gradebookSubmission.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.assessmentComponent.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.academicGradingConfig.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.gradeBoundary.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.gradingScale.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.assessmentType.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.studentEnrollment.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.student.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.staffProfile.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.userSchoolAccess.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.tenantMembership.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.classArm.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.campus.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.class.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.subject.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.academicTerm.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.academicYear.deleteMany({
          where: { tenantId: { in: cleanup.tenantIds } },
        });
        await prisma.user.deleteMany({
          where: { id: { in: cleanup.userIds } },
        });
        await prisma.school.deleteMany({
          where: { id: { in: cleanup.schoolIds } },
        });
        await prisma.tenant.deleteMany({
          where: { id: { in: cleanup.tenantIds } },
        });
      }
    } catch (cleanupErr) {
      console.error("[TEARDOWN ERROR]", cleanupErr);
    }
    await prisma.$disconnect();
  }
}

runStage1IntegrationTests().catch((err) => {
  console.error("FATAL SUITE ERROR:", err);
  process.exit(1);
});
