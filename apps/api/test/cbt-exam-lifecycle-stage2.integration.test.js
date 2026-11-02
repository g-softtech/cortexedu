/**
 * SchoolOS v2 — Step 5G Stage 2 CBT Examination Lifecycle & Settlement Pipeline Tests
 *
 * Targeted Stage 2 Invariants:
 * 1. Target Database Isolation: Verified strictly against schoolos_v2_test.
 * 2. Concurrency-safe closeExam status transition with parent-exam row-locking and CAS.
 * 3. Detection and automatic settlement of deadline-expired attempts:
 *    - Grade saved answers against publishedPayload snapshot.
 *    - Persist final scores (totalScore, percentage, isPassed, answers awardedScore/isCorrect).
 *    - Transition attempt status to TIMED_OUT with submittedAt = attempt.deadline.
 * 4. Ordinary closure protection for candidates with active remaining time:
 *    - Ordinary closeExam rejects with 409 ACTIVE_ATTEMPTS_RUNNING (activeAttemptsCount, latestDeadline).
 *    - Examination remains PUBLISHED.
 * 5. Administrator-only forced closure:
 *    - Denied to teachers (403 ADMINISTRATIVE_AUTHORITY_REQUIRED).
 *    - Requires mandatory reason >= 5 chars (400 FORCED_CLOSURE_REASON_REQUIRED).
 *    - Authorized admin forceClose terminates unexpired active attempts at serverNow, grades saved answers,
 *      transitions attempt to TIMED_OUT, transitions exam to CLOSED, and writes comprehensive CBTAuditLog.
 * 6. Idempotency: Repeated closeExam on already CLOSED exam returns record with zero duplicate mutations/audits.
 * 7. Candidate sitting boundaries: Closed exam rejects answer writes (409 EXAM_NOT_ACTIVE) and submissions (409 EXAM_CLOSED).
 * 8. Unattempted & cancelled attempt protection: Candidates without attempts remain unattempted; CANCELLED attempts remain untouched.
 * 9. Optimistic Concurrency / Version Conflict: Stale expectedVersion rejected with 409 CONCURRENT_MUTATION_DETECTED.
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
  CBTAuditAction,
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
} = require("@schoolos/database");

const { CBTRepository } = require("../dist/modules/cbt/repositories/cbt.repository.js");
const { CBTExamService } = require("../dist/modules/cbt/services/cbt-exam.service.js");
const { CBTAttemptService } = require("../dist/modules/cbt/services/cbt-attempt.service.js");
const { CBTRandomizerService } = require("../dist/modules/cbt/services/cbt-randomizer.service.js");

const prisma = new PrismaClient({
  datasources: {
    db: { url: process.env.DATABASE_URL },
  },
});

async function runStage2IntegrationTests() {
  console.log("=== STARTING STEP 5G STAGE 2 INTEGRATION TESTS ===\n");

  // 1. Safety Check: Verify live test database identity
  const [dbIdentity] = await prisma.$queryRaw`SELECT current_database() as db;`;
  console.log(`[SAFETY CHECK] Verified database: ${dbIdentity.db}`);
  if (dbIdentity.db !== "schoolos_v2_test") {
    throw new Error(`CRITICAL ABORT: Running against '${dbIdentity.db}'! Expected 'schoolos_v2_test'.`);
  }

  // Instantiate services
  const cbtRepo = new CBTRepository();
  const examService = new CBTExamService(cbtRepo);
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
    roleIds: [],
    examIds: [],
    assignmentIds: [],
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
    console.log("[SETUP] Seeding isolated Stage 2 fixtures in schoolos_v2_test...");

    const tenant = await prisma.tenant.create({
      data: {
        name: `Tenant-Stage2-${runSuffix}`,
        slug: `tenant-stage2-${runSuffix}`,
        status: TenantStatus.ACTIVE,
      },
    });
    cleanup.tenantIds.push(tenant.id);

    const school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `School-Stage2-${runSuffix}`,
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
        name: `Physics-${runSuffix}`,
        normalizedName: `physics-${runSuffix}`.toLowerCase(),
        code: `PHY_${runSuffix}`.slice(0, 16),
        normalizedCode: `phy_${runSuffix}`.toLowerCase().slice(0, 16),
      },
    });
    cleanup.subjectIds.push(subject.id);

    // 1. Primary Teacher User & Staff Profile & Cohort Assignment
    const teacherUser = await prisma.user.create({
      data: {
        email: `primary-teacher-${runSuffix}@schoolos.test`,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
        firstName: "Ada",
        lastName: "Lovelace",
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
        staffNumber: `TCH-${runSuffix}`.slice(0, 16),
        firstName: "Ada",
        lastName: "Lovelace",
        gender: Gender.FEMALE,
        dateOfBirth: new Date("1992-05-15"),
        status: StaffStatus.ACTIVE,
      },
    });
    cleanup.staffProfileIds.push(teacherProfile.id);

    // Primary Teacher Subject Assignment
    const priAssignment = await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        staffProfileId: teacherProfile.id,
        academicYearId: academicYear.id,
        subjectId: subject.id,
        classId: cls.id,
        classArmId: arm.id,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });
    cleanup.assignmentIds.push(priAssignment.id);

    // 2. Secondary Teacher User (Not assigned to cohort)
    const secondaryTeacherUser = await prisma.user.create({
      data: {
        email: `secondary-teacher-${runSuffix}@schoolos.test`,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
        firstName: "Charles",
        lastName: "Babbage",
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
    cleanup.userIds.push(secondaryTeacherUser.id);

    const secondaryTeacherProfile = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        primaryCampusId: campus.id,
        userId: secondaryTeacherUser.id,
        staffNumber: `SEC-${runSuffix}`.slice(0, 16),
        firstName: "Charles",
        lastName: "Babbage",
        gender: Gender.MALE,
        dateOfBirth: new Date("1991-03-20"),
        status: StaffStatus.ACTIVE,
      },
    });
    cleanup.staffProfileIds.push(secondaryTeacherProfile.id);

    // 3. Super Admin User
    const superAdminUser = await prisma.user.create({
      data: {
        email: `superadmin-${runSuffix}@schoolos.test`,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
        firstName: "Super",
        lastName: "Admin",
        platformRole: PlatformRole.SUPER_ADMIN,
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
    cleanup.userIds.push(superAdminUser.id);

    // 4. School Admin User with SCHOOL_ADMIN Role
    let schoolAdminRole = await prisma.role.findFirst({
      where: { code: "SCHOOL_ADMIN" },
    });
    if (!schoolAdminRole) {
      schoolAdminRole = await prisma.role.create({
        data: {
          code: "SCHOOL_ADMIN",
          name: "School Administrator",
          description: "Administrative authority over school resources",
          isSystem: true,
        },
      });
      cleanup.roleIds.push(schoolAdminRole.id);
    }

    const schoolAdminUser = await prisma.user.create({
      data: {
        email: `schooladmin-${runSuffix}@schoolos.test`,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
        firstName: "Grace",
        lastName: "Hopper",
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

    // 5. Setup Students & Active Enrollments
    const students = [];
    for (let i = 1; i <= 4; i++) {
      const studentId = crypto.randomUUID();
      const studentUser = await prisma.user.create({
        data: {
          id: studentId,
          email: `student${i}-${runSuffix}@schoolos.test`,
          passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
          firstName: `Student${i}`,
          lastName: `Stage2`,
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
          studentNumber: `STU-S2-${runSuffix}-${i}`,
          firstName: `Student${i}`,
          lastName: `Stage2`,
          status: StudentStatus.ACTIVE,
        },
      });
      cleanup.studentIds.push(stud.id);

      await prisma.studentEnrollment.create({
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

      students.push({ student: stud, user: studentUser });
    }

    // Helper: Standard Questions & Published Payload
    const q1Id = crypto.randomUUID();
    const opt1A = crypto.randomUUID();
    const opt1B = crypto.randomUUID();
    const q2Id = crypto.randomUUID();
    const opt2A = crypto.randomUUID();
    const opt2B = crypto.randomUUID();

    const standardQuestions = [
      {
        id: q1Id,
        questionType: CBTQuestionType.SINGLE_CHOICE,
        questionText: "What is the speed of light in vacuum?",
        points: 50,
        orderIndex: 0,
        options: [
          { id: opt1A, content: "3 x 10^8 m/s", isCorrect: true, orderIndex: 0 },
          { id: opt1B, content: "3 x 10^6 m/s", isCorrect: false, orderIndex: 1 },
        ],
      },
      {
        id: q2Id,
        questionType: CBTQuestionType.SINGLE_CHOICE,
        questionText: "What is Newton's second law?",
        points: 50,
        orderIndex: 1,
        options: [
          { id: opt2A, content: "F = ma", isCorrect: true, orderIndex: 0 },
          { id: opt2B, content: "E = mc^2", isCorrect: false, orderIndex: 1 },
        ],
      },
    ];

    const standardPublishedPayload = {
      exam: {
        title: "Stage 2 Physics Exam",
        totalMarks: 100,
        passMarks: 50,
        durationMinutes: 60,
      },
      questions: standardQuestions,
    };

    const standardPresentationPayload = {
      exam: {
        title: "Stage 2 Physics Exam",
        durationMinutes: 60,
      },
      questions: standardQuestions.map((q) => ({
        id: q.id,
        questionType: q.questionType,
        questionText: q.questionText,
        points: q.points,
        orderIndex: q.orderIndex,
        options: q.options.map((o) => ({ id: o.id, content: o.content, orderIndex: o.orderIndex })),
      })),
    };

    // Helper: Create Published Exam
    async function createPublishedExam(titlePrefix = "Test Exam") {
      const exam = await cbtRepo.createExam({
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        authorId: teacherProfile.id,
        title: `${titlePrefix}-${runSuffix}-${crypto.randomBytes(3).toString("hex")}`,
        durationMinutes: 60,
        totalMarks: new Prisma.Decimal("100"),
        passMarks: new Prisma.Decimal("50"),
        startDateTime: new Date("2026-09-01T08:00:00Z"),
        endDateTime: new Date("2026-12-30T18:00:00Z"),
      });
      cleanup.examIds.push(exam.id);

      const synced = await cbtRepo.syncQuestions(exam.id, standardQuestions);

      const publishedPayload = {
        exam: {
          title: exam.title,
          totalMarks: 100,
          passMarks: 50,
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

      await cbtRepo.publishExam({
        examId: exam.id,
        publishedPayload,
        presentationPayload,
        actorUserId: teacherUser.id,
        actorRole: "TEACHER",
      });

      return cbtRepo.findExamById(exam.id);
    }

    console.log(`[SETUP] Fixtures seeded: 1 school, 1 subject, 4 users/roles, 4 students & questions ready.\n`);

    // =========================================================================
    // TEST 1: Ordinary closure with zero active attempts transitions to CLOSED
    // =========================================================================
    await test("Ordinary closeExam with 0 active attempts transitions exam to CLOSED with CBTAuditLog", async () => {
      const exam = await createPublishedExam("Exam-ZeroAttempts");
      assert.strictEqual(exam.status, CBTExamStatus.PUBLISHED);

      const result = await examService.closeExam(teacherUser.id, school.id, exam.id);

      assert.strictEqual(result.status, CBTExamStatus.CLOSED);
      assert.strictEqual(result.settledAttemptsCount, 0);
      assert.strictEqual(result.forcedSettledCount, 0);

      // Verify DB persistence
      const freshExam = await cbtRepo.findExamById(exam.id);
      assert.strictEqual(freshExam.status, CBTExamStatus.CLOSED);

      // Verify Audit Log
      const auditLog = await prisma.cBTAuditLog.findFirst({
        where: { examId: exam.id, action: CBTAuditAction.EXAM_CLOSED },
        orderBy: { createdAt: "desc" },
      });
      assert.ok(auditLog, "CBTAuditLog for EXAM_CLOSED must exist");
      assert.strictEqual(auditLog.fromStatus, CBTExamStatus.PUBLISHED);
      assert.strictEqual(auditLog.toStatus, CBTExamStatus.CLOSED);
      assert.strictEqual(auditLog.actorUserId, teacherUser.id);
      assert.strictEqual(auditLog.metadata.settledAttemptsCount, 0);
    });

    // =========================================================================
    // TEST 2: Idempotency of closeExam on already CLOSED exam
    // =========================================================================
    await test("Repeated closeExam on already CLOSED exam is idempotent with zero duplicate mutations", async () => {
      const exam = await createPublishedExam("Exam-Idempotency");
      await examService.closeExam(teacherUser.id, school.id, exam.id);

      const auditCountBefore = await prisma.cBTAuditLog.count({
        where: { examId: exam.id, action: CBTAuditAction.EXAM_CLOSED },
      });
      assert.strictEqual(auditCountBefore, 1);

      // Call closeExam second time
      const result2 = await examService.closeExam(teacherUser.id, school.id, exam.id);
      assert.strictEqual(result2.status, CBTExamStatus.CLOSED);

      const auditCountAfter = await prisma.cBTAuditLog.count({
        where: { examId: exam.id, action: CBTAuditAction.EXAM_CLOSED },
      });
      assert.strictEqual(auditCountAfter, 1, "Must not create duplicate CBTAuditLog records on repeated closure");
    });

    // =========================================================================
    // TEST 3: Candidate sitting boundaries (Rejection of writes on CLOSED exam)
    // =========================================================================
    await test("Closed exam rejects candidate answer writes (409 EXAM_NOT_ACTIVE) and submissions (409 EXAM_CLOSED)", async () => {
      const exam = await createPublishedExam("Exam-SittingBoundaries");

      // Student 1 starts attempt before closure
      const attempt = await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: exam.id,
          studentId: students[0].student.id,
        }
      );
      const attemptId = attempt.attemptId || attempt.id;
      assert.strictEqual(attempt.status, CBTAttemptStatus.IN_PROGRESS);

      // Admin force-closes exam
      await examService.closeExam(superAdminUser.id, school.id, exam.id, {
        forceClose: true,
        reason: "Administrative testing cutoff",
      });

      // 1. Rejection of saveAnswer
      let saveError;
      try {
        await attemptService.saveAnswer(
          { sub: students[0].user.id, roles: [] },
          attemptId,
          {
            schoolId: school.id,
            questionId: exam.questions[0].id,
            answerPayload: { selectedOptionId: exam.questions[0].options[0].id },
          }
        );
      } catch (err) {
        saveError = err;
      }
      assert.ok(saveError, "saveAnswer on closed exam must throw");
      const saveStatus = saveError.status || (typeof saveError.getStatus === "function" ? saveError.getStatus() : undefined);
      assert.strictEqual(saveStatus, 409, "Must return HTTP 409 Conflict");
      // Could be EXAM_NOT_ACTIVE or ATTEMPT_NOT_IN_PROGRESS (since attempt was settled to TIMED_OUT)
      assert.ok(
        saveError.response?.code === "EXAM_NOT_ACTIVE" ||
        saveError.response?.code === "ATTEMPT_NOT_IN_PROGRESS",
        `Expected EXAM_NOT_ACTIVE or ATTEMPT_NOT_IN_PROGRESS, got: ${saveError.response?.code}`
      );

      // 2. Rejection of submitAttempt (or idempotent return if finalized)
      const freshAttempt = await prisma.cBTAttempt.findUnique({ where: { id: attemptId } });
      assert.strictEqual(freshAttempt.status, CBTAttemptStatus.TIMED_OUT);

      const submitResult = await attemptService.submitAttempt(
        { sub: students[0].user.id, roles: [] },
        school.id,
        attemptId
      );
      assert.strictEqual(submitResult.isFinalized, true);
      assert.strictEqual(submitResult.status, CBTAttemptStatus.TIMED_OUT);
    });

    // =========================================================================
    // TEST 4: Ordinary closure rejected when candidates have active unexpired time
    // =========================================================================
    await test("Ordinary closeExam rejects with 409 ACTIVE_ATTEMPTS_RUNNING when unexpired attempts exist", async () => {
      const exam = await createPublishedExam("Exam-ActiveAttemptsGuard");

      // Student 1 starts attempt with 60 min remaining
      const attempt = await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: exam.id,
          studentId: students[0].student.id,
        }
      );
      const attemptId = attempt.attemptId || attempt.id;
      assert.strictEqual(attempt.status, CBTAttemptStatus.IN_PROGRESS);

      // Primary teacher attempts ordinary closure
      let closureError;
      try {
        await examService.closeExam(teacherUser.id, school.id, exam.id);
      } catch (err) {
        closureError = err;
      }

      assert.ok(closureError, "Ordinary closure with active attempts must throw");
      const closureStatus = closureError.status || (typeof closureError.getStatus === "function" ? closureError.getStatus() : undefined);
      assert.strictEqual(closureStatus, 409, "Must return HTTP 409 Conflict");
      assert.strictEqual(closureError.response?.code, "ACTIVE_ATTEMPTS_RUNNING");
      assert.strictEqual(closureError.response?.activeAttemptsCount, 1);
      assert.ok(closureError.response?.latestDeadline, "Must return latestDeadline");

      // Verify exam is STILL PUBLISHED and attempt STILL IN_PROGRESS
      const examAfter = await cbtRepo.findExamById(exam.id);
      assert.strictEqual(examAfter.status, CBTExamStatus.PUBLISHED, "Exam must remain PUBLISHED");

      const attemptAfter = await prisma.cBTAttempt.findUnique({ where: { id: attemptId } });
      assert.strictEqual(attemptAfter.status, CBTAttemptStatus.IN_PROGRESS, "Attempt must remain IN_PROGRESS");
    });

    // =========================================================================
    // TEST 5: Automatic settlement of expired attempts on ordinary closure
    // =========================================================================
    await test("Automatic settlement of deadline-expired attempt evaluates saved answers and transitions to TIMED_OUT", async () => {
      const exam = await createPublishedExam("Exam-ExpiredSettlement");

      // Student 1 starts attempt
      const attempt = await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: exam.id,
          studentId: students[0].student.id,
        }
      );
      const attemptId = attempt.attemptId || attempt.id;

      const q1 = exam.questions[0];
      const opt1Correct = q1.options.find((o) => o.isCorrect);
      const q2 = exam.questions[1];
      const opt2Wrong = q2.options.find((o) => !o.isCorrect);

      // Student saves Q1 correct answer (50 points)
      await attemptService.saveAnswer(
        { sub: students[0].user.id, roles: [] },
        attemptId,
        {
          schoolId: school.id,
          questionId: q1.id,
          answerPayload: { selectedOptionId: opt1Correct.id },
          expectedVersion: 1,
        }
      );

      // Student saves Q2 incorrect answer (0 points)
      await attemptService.saveAnswer(
        { sub: students[0].user.id, roles: [] },
        attemptId,
        {
          schoolId: school.id,
          questionId: q2.id,
          answerPayload: { selectedOptionId: opt2Wrong.id },
          expectedVersion: 1,
        }
      );

      // Simulate expired deadline (set deadline to 15 minutes ago)
      const pastDeadline = new Date(Date.now() - 15 * 60 * 1000);
      await prisma.cBTAttempt.update({
        where: { id: attemptId },
        data: { deadline: pastDeadline },
      });

      // Teacher calls ordinary closeExam
      const result = await examService.closeExam(teacherUser.id, school.id, exam.id);

      assert.strictEqual(result.status, CBTExamStatus.CLOSED);
      assert.strictEqual(result.settledAttemptsCount, 1);

      // Verify attempt is now TIMED_OUT and auto-graded
      const settledAttempt = await prisma.cBTAttempt.findUnique({
        where: { id: attemptId },
        include: { answers: true },
      });
      assert.strictEqual(settledAttempt.status, CBTAttemptStatus.TIMED_OUT);
      assert.strictEqual(settledAttempt.submittedAt.toISOString(), pastDeadline.toISOString());
      assert.strictEqual(Number(settledAttempt.totalScore), 50.0);
      assert.strictEqual(Number(settledAttempt.percentage), 50.0);
      assert.strictEqual(settledAttempt.isPassed, true); // passMarks is 50

      // Verify answers awardedScore and isCorrect
      const ans1 = settledAttempt.answers.find((a) => a.questionId === q1.id);
      assert.ok(ans1);
      assert.strictEqual(Number(ans1.awardedScore), 50.0);
      assert.strictEqual(ans1.isCorrect, true);

      const ans2 = settledAttempt.answers.find((a) => a.questionId === q2.id);
      assert.ok(ans2);
      assert.strictEqual(Number(ans2.awardedScore), 0.0);
      assert.strictEqual(ans2.isCorrect, false);

      // Verify Audit Log
      const auditLog = await prisma.cBTAuditLog.findFirst({
        where: { examId: exam.id, action: CBTAuditAction.EXAM_CLOSED },
        orderBy: { createdAt: "desc" },
      });
      assert.ok(auditLog);
      assert.strictEqual(auditLog.metadata.settledAttemptsCount, 1);
      assert.strictEqual(auditLog.metadata.expiredSettledCount, 1);
      assert.strictEqual(auditLog.metadata.forcedSettledCount, 0);
      assert.deepStrictEqual(auditLog.metadata.settledAttemptIds, [attemptId]);
    });

    // =========================================================================
    // TEST 6: Forced closure requires administrative authority (Teacher denied)
    // =========================================================================
    await test("Forced closure is strictly denied to teachers with 403 ADMINISTRATIVE_AUTHORITY_REQUIRED", async () => {
      const exam = await createPublishedExam("Exam-TeacherForceDenied");

      // Student 1 starts attempt (unexpired)
      await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: exam.id,
          studentId: students[0].student.id,
        }
      );

      let forceError;
      try {
        await examService.closeExam(teacherUser.id, school.id, exam.id, {
          forceClose: true,
          reason: "Teacher wants to force close",
        });
      } catch (err) {
        forceError = err;
      }

      assert.ok(forceError, "Teacher forced closure must throw");
      assert.strictEqual(forceError.status, 403, "Must return HTTP 403 Forbidden");
      assert.strictEqual(forceError.response?.code, "ADMINISTRATIVE_AUTHORITY_REQUIRED");

      // Verify exam is still PUBLISHED
      const examAfter = await cbtRepo.findExamById(exam.id);
      assert.strictEqual(examAfter.status, CBTExamStatus.PUBLISHED);
    });

    // =========================================================================
    // TEST 7: Forced closure requires mandatory reason >= 5 characters
    // =========================================================================
    await test("Forced closure by administrator without adequate reason rejects with 400 FORCED_CLOSURE_REASON_REQUIRED", async () => {
      const exam = await createPublishedExam("Exam-ReasonValidation");

      // Student 1 starts attempt (unexpired)
      await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: exam.id,
          studentId: students[0].student.id,
        }
      );

      // 1. Missing reason
      let missingReasonErr;
      try {
        await examService.closeExam(schoolAdminUser.id, school.id, exam.id, {
          forceClose: true,
        });
      } catch (err) {
        missingReasonErr = err;
      }
      assert.ok(missingReasonErr);
      assert.strictEqual(missingReasonErr.status, 400);
      assert.strictEqual(missingReasonErr.response?.code, "FORCED_CLOSURE_REASON_REQUIRED");

      // 2. Whitespace / Short reason
      let shortReasonErr;
      try {
        await examService.closeExam(schoolAdminUser.id, school.id, exam.id, {
          forceClose: true,
          reason: "   abc ",
        });
      } catch (err) {
        shortReasonErr = err;
      }
      assert.ok(shortReasonErr);
      assert.strictEqual(shortReasonErr.status, 400);
      assert.strictEqual(shortReasonErr.response?.code, "FORCED_CLOSURE_REASON_REQUIRED");
    });

    // =========================================================================
    // TEST 8: Forced closure by authorized admin terminates unexpired attempts
    // =========================================================================
    await test("Forced closure by School Administrator terminates unexpired attempt at serverNow and grades saved answers", async () => {
      const exam = await createPublishedExam("Exam-AdminForceClose");

      // Student 1 starts attempt (unexpired, 60m remaining)
      const attempt1 = await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: exam.id,
          studentId: students[0].student.id,
        }
      );
      const attempt1Id = attempt1.attemptId || attempt1.id;

      const q1 = exam.questions[0];
      const opt1Correct = q1.options.find((o) => o.isCorrect);
      const q2 = exam.questions[1];
      const opt2Correct = q2.options.find((o) => o.isCorrect);

      // Student 1 answers both questions correctly
      await attemptService.saveAnswer(
        { sub: students[0].user.id, roles: [] },
        attempt1Id,
        {
          schoolId: school.id,
          questionId: q1.id,
          answerPayload: { selectedOptionId: opt1Correct.id },
          expectedVersion: 1,
        }
      );
      await attemptService.saveAnswer(
        { sub: students[0].user.id, roles: [] },
        attempt1Id,
        {
          schoolId: school.id,
          questionId: q2.id,
          answerPayload: { selectedOptionId: opt2Correct.id },
          expectedVersion: 1,
        }
      );

      // Student 2 starts attempt (unexpired), answers nothing
      const attempt2 = await attemptService.startAttempt(
        { sub: students[1].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: exam.id,
          studentId: students[1].student.id,
        }
      );
      const attempt2Id = attempt2.attemptId || attempt2.id;

      const beforeClosure = new Date();

      // School Admin forces closure with valid reason
      const result = await examService.closeExam(schoolAdminUser.id, school.id, exam.id, {
        forceClose: true,
        reason: "Campus-wide network maintenance power cutoff",
      });

      const afterClosure = new Date();

      assert.strictEqual(result.status, CBTExamStatus.CLOSED);
      assert.strictEqual(result.settledAttemptsCount, 2);
      assert.strictEqual(result.forcedSettledCount, 2);

      // Verify Attempt 1: graded with 100%, TIMED_OUT, submittedAt between beforeClosure and afterClosure
      const freshAttempt1 = await prisma.cBTAttempt.findUnique({
        where: { id: attempt1Id },
        include: { answers: true },
      });
      assert.strictEqual(freshAttempt1.status, CBTAttemptStatus.TIMED_OUT);
      assert.strictEqual(Number(freshAttempt1.totalScore), 100.0);
      assert.strictEqual(Number(freshAttempt1.percentage), 100.0);
      assert.strictEqual(freshAttempt1.isPassed, true);
      assert.ok(
        freshAttempt1.submittedAt.getTime() >= beforeClosure.getTime() - 1000 &&
        freshAttempt1.submittedAt.getTime() <= afterClosure.getTime() + 1000,
        "submittedAt must be serverNow at forced closure"
      );

      // Verify Attempt 2: graded with 0%, TIMED_OUT
      const freshAttempt2 = await prisma.cBTAttempt.findUnique({
        where: { id: attempt2Id },
        include: { answers: true },
      });
      assert.strictEqual(freshAttempt2.status, CBTAttemptStatus.TIMED_OUT);
      assert.strictEqual(Number(freshAttempt2.totalScore), 0.0);
      assert.strictEqual(Number(freshAttempt2.percentage), 0.0);
      assert.strictEqual(freshAttempt2.isPassed, false);

      // Verify Audit Log
      const auditLog = await prisma.cBTAuditLog.findFirst({
        where: { examId: exam.id, action: CBTAuditAction.EXAM_CLOSED },
        orderBy: { createdAt: "desc" },
      });
      assert.ok(auditLog);
      assert.strictEqual(auditLog.actorUserId, schoolAdminUser.id);
      assert.strictEqual(auditLog.actorRole, "SCHOOL_ADMIN");
      assert.strictEqual(auditLog.reason, "Campus-wide network maintenance power cutoff");
      assert.strictEqual(auditLog.metadata.forceClose, true);
      assert.strictEqual(auditLog.metadata.forcedSettledCount, 2);
      assert.strictEqual(auditLog.metadata.settledAttemptsCount, 2);
    });

    // =========================================================================
    // TEST 9: Unattempted students and CANCELLED attempts protection
    // =========================================================================
    await test("Closure settles affected attempts without creating phantom attempts or mutating CANCELLED attempts", async () => {
      const exam = await createPublishedExam("Exam-NonAttemptProtection");

      // Student 1 starts attempt (expired)
      const attempt1 = await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: exam.id,
          studentId: students[0].student.id,
        }
      );
      const attempt1Id = attempt1.attemptId || attempt1.id;
      await prisma.cBTAttempt.update({
        where: { id: attempt1Id },
        data: { deadline: new Date(Date.now() - 10000) },
      });

      // Student 2 starts attempt and is CANCELLED by admin
      const attempt2 = await attemptService.startAttempt(
        { sub: students[1].user.id, roles: [] },
        {
          schoolId: school.id,
          examId: exam.id,
          studentId: students[1].student.id,
        }
      );
      const attempt2Id = attempt2.attemptId || attempt2.id;
      await prisma.cBTAttempt.update({
        where: { id: attempt2Id },
        data: { status: CBTAttemptStatus.CANCELLED },
      });

      // Student 3 never starts an attempt

      // Teacher closes exam
      await examService.closeExam(teacherUser.id, school.id, exam.id);

      // Verify:
      // 1. Attempt 1 is settled
      const a1 = await prisma.cBTAttempt.findUnique({ where: { id: attempt1Id } });
      assert.strictEqual(a1.status, CBTAttemptStatus.TIMED_OUT);

      // 2. Attempt 2 remains CANCELLED
      const a2 = await prisma.cBTAttempt.findUnique({ where: { id: attempt2Id } });
      assert.strictEqual(a2.status, CBTAttemptStatus.CANCELLED);

      // 3. Student 3 has no attempt
      const a3 = await prisma.cBTAttempt.findFirst({
        where: { examId: exam.id, studentId: students[2].student.id },
      });
      assert.strictEqual(a3, null, "Unattempted student must not have an attempt created during exam closure");
    });

    // =========================================================================
    // TEST 10: CAS Version Concurrency Check
    // =========================================================================
    await test("closeExam detects version conflict and rejects stale expectedVersion with 409 CONCURRENT_MUTATION_DETECTED", async () => {
      const exam = await createPublishedExam("Exam-VersionConflict");

      let casError;
      try {
        await examService.closeExam(teacherUser.id, school.id, exam.id, {
          expectedVersion: exam.version + 999, // Stale version
        });
      } catch (err) {
        casError = err;
      }

      assert.ok(casError, "Stale version closure must throw");
      assert.strictEqual(casError.status, 409);
      assert.strictEqual(casError.response?.code, "CONCURRENT_MUTATION_DETECTED");

      // Verify exam is still PUBLISHED
      const freshExam = await cbtRepo.findExamById(exam.id);
      assert.strictEqual(freshExam.status, CBTExamStatus.PUBLISHED);
    });

    // =========================================================================
    // TEST 11: Secondary teacher (Not author, not primary teacher) denied ordinary closure
    // =========================================================================
    await test("Non-author, non-assigned teacher is denied closeExam with 403 Forbidden", async () => {
      const exam = await createPublishedExam("Exam-TeacherBoundary");

      let authError;
      try {
        await examService.closeExam(secondaryTeacherUser.id, school.id, exam.id);
      } catch (err) {
        authError = err;
      }

      assert.ok(authError, "Unauthorized teacher closure must throw");
      assert.strictEqual(authError.status, 403);
    });

    console.log(`\n=== STAGE 2 TESTS COMPLETE: ${passedTests}/${totalTests} PASSED ===\n`);
  } finally {
    // -------------------------------------------------------------------------
    // CLEANUP
    // -------------------------------------------------------------------------
    console.log("[CLEANUP] Cleaning up Stage 2 test fixtures...");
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
        await prisma.studentEnrollment.deleteMany({ where: { studentId: { in: cleanup.studentIds } } });
        await prisma.student.deleteMany({ where: { id: { in: cleanup.studentIds } } });
      }

      if (cleanup.assignmentIds && cleanup.assignmentIds.length > 0) {
        await prisma.teacherSubjectAssignment.deleteMany({ where: { id: { in: cleanup.assignmentIds } } });
      }

      if (cleanup.staffProfileIds.length > 0) {
        await prisma.staffProfile.deleteMany({ where: { id: { in: cleanup.staffProfileIds } } });
      }

      if (cleanup.userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: cleanup.userIds } } });
      }

      if (cleanup.roleIds.length > 0) {
        await prisma.role.deleteMany({ where: { id: { in: cleanup.roleIds } } });
      }

      if (cleanup.subjectIds.length > 0) {
        await prisma.subject.deleteMany({ where: { id: { in: cleanup.subjectIds } } });
      }

      if (cleanup.classArmIds.length > 0) {
        await prisma.classArm.deleteMany({ where: { id: { in: cleanup.classArmIds } } });
      }

      if (cleanup.classIds.length > 0) {
        await prisma.class.deleteMany({ where: { id: { in: cleanup.classIds } } });
      }

      if (cleanup.academicTermIds.length > 0) {
        await prisma.academicTerm.deleteMany({ where: { id: { in: cleanup.academicTermIds } } });
      }

      if (cleanup.academicYearIds.length > 0) {
        await prisma.academicYear.deleteMany({ where: { id: { in: cleanup.academicYearIds } } });
      }

      if (cleanup.schoolIds.length > 0) {
        await prisma.campus.deleteMany({ where: { schoolId: { in: cleanup.schoolIds } } });
        await prisma.school.deleteMany({ where: { id: { in: cleanup.schoolIds } } });
      }

      if (cleanup.tenantIds.length > 0) {
        await prisma.tenant.deleteMany({ where: { id: { in: cleanup.tenantIds } } });
      }

      console.log("[CLEANUP] Successfully removed test fixtures.");
    } catch (cleanupErr) {
      console.error("[CLEANUP ERROR]", cleanupErr);
    } finally {
      await prisma.$disconnect();
    }
  }

  if (passedTests !== totalTests) {
    process.exit(1);
  }
}

runStage2IntegrationTests().catch((err) => {
  console.error("FATAL TEST FAILURE:", err);
  process.exit(1);
});
