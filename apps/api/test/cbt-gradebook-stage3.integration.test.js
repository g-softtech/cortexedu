/**
 * SchoolOS v2 — Step 5G Stage 3 CBT Integration Controller & Manual Re-sync API Tests
 *
 * Targeted Stage 3 Invariants:
 * 1. Target Database Isolation: Verified strictly against schoolos_v2_test.
 * 2. POST /api/v1/cbt/exams/:id/sync-gradebook endpoint:
 *    - Rejection of non-closed examination (400 EXAM_NOT_CLOSED).
 *    - Authorized Primary Teacher Author manual synchronization succeeds.
 *    - Re-sync idempotency: Zero duplicate AssessmentScore or ScoreAuditLog records.
 *    - Cross-school / cross-tenant isolation: Access denied (404/403).
 *    - Unauthorized teacher / non-author rejection (403 AUTHOR_OR_ADMIN_REQUIRED).
 *    - Principal-only role rejection (PRINCIPAL is not an administrator, 403 AUTHOR_OR_ADMIN_REQUIRED).
 *    - Authorized administrator (SCHOOL_ADMIN & SUPER_ADMIN) synchronization succeeds.
 *    - Default preservation of teacher manual overrides (provenance: CBT_MANUAL_OVERRIDE).
 *    - Explicit override option requires mandatory justification >= 5 chars (400 OVERRIDE_REASON_REQUIRED).
 *    - Explicit override with reason overwrites manual score and records audit trail.
 *    - Gradebook submission lock enforcement (409 GRADEBOOK_LOCKED on SUBMITTED, APPROVED, PUBLISHED).
 *    - Partial synchronization reporting: Ambiguous enrollments fail-closed and surface in candidateResults.
 *    - Phase 1 to Phase 2 auto-trigger on exam closure returns syncResult.
 *    - Concurrent synchronization requests serialized via Parent Class Mutex Lock.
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
  ResultStatus,
} = require("@schoolos/database");

const { GradebookConfigRepository } = require("../dist/modules/gradebook-config/repositories/gradebook-config.repository.js");
const { ResultsEngineService } = require("../dist/modules/gradebook-config/services/results-engine.service.js");
const { CBTGradebookIntegrationService } = require("../dist/modules/cbt/services/cbt-gradebook-integration.service.js");
const { CBTRepository } = require("../dist/modules/cbt/repositories/cbt.repository.js");
const { CBTExamService } = require("../dist/modules/cbt/services/cbt-exam.service.js");
const { CBTAttemptService } = require("../dist/modules/cbt/services/cbt-attempt.service.js");
const { CBTRandomizerService } = require("../dist/modules/cbt/services/cbt-randomizer.service.js");

const prisma = new PrismaClient({
  datasources: {
    db: { url: process.env.DATABASE_URL },
  },
});

async function runStage3IntegrationTests() {
  console.log("=== STARTING STEP 5G STAGE 3 INTEGRATION TESTS ===\n");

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
    componentIds: [],
    typeIds: [],
    gradingScaleIds: [],
    submissionIds: [],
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
    console.log("[SETUP] Seeding isolated Stage 3 fixtures in schoolos_v2_test...");

    const tenant = await prisma.tenant.create({
      data: {
        name: `Tenant-Stage3-${runSuffix}`,
        slug: `tenant-stage3-${runSuffix}`,
        status: TenantStatus.ACTIVE,
      },
    });
    cleanup.tenantIds.push(tenant.id);

    const schoolA = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `SchoolA-Stage3-${runSuffix}`,
        code: `SCHA_${runSuffix}`.slice(0, 16),
        status: SchoolStatus.ACTIVE,
      },
    });
    cleanup.schoolIds.push(schoolA.id);

    const campusA = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Campus A ${runSuffix}`,
        code: `CMPA_${runSuffix}`.slice(0, 16),
      },
    });

    // Foreign School B for cross-school boundary checks
    const schoolB = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `SchoolB-Stage3-${runSuffix}`,
        code: `SCHB_${runSuffix}`.slice(0, 16),
        status: SchoolStatus.ACTIVE,
      },
    });
    cleanup.schoolIds.push(schoolB.id);

    const campusB = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolB.id,
        name: `Campus B ${runSuffix}`,
        code: `CMPB_${runSuffix}`.slice(0, 16),
      },
    });

    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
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
        schoolId: schoolA.id,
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
        schoolId: schoolA.id,
        name: `SS2-${runSuffix}`,
        code: `SS2_${runSuffix}`.slice(0, 16),
      },
    });
    cleanup.classIds.push(cls.id);

    const arm = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        classId: cls.id,
        campusId: campusA.id,
        name: `Diamond-${runSuffix}`,
        code: `DMD_${runSuffix}`.slice(0, 16),
      },
    });
    cleanup.classArmIds.push(arm.id);

    const subject = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Chemistry-${runSuffix}`,
        normalizedName: `chemistry-${runSuffix}`.toLowerCase(),
        code: `CHM_${runSuffix}`.slice(0, 16),
        normalizedCode: `chm_${runSuffix}`.toLowerCase().slice(0, 16),
      },
    });
    cleanup.subjectIds.push(subject.id);

    // 1. Primary Teacher (Author)
    const primaryTeacherUser = await prisma.user.create({
      data: {
        email: `pri-teacher-${runSuffix}@schoolos.test`,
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
            schoolId: schoolA.id,
            campusId: campusA.id,
            status: "ACTIVE",
          },
        },
      },
    });
    cleanup.userIds.push(primaryTeacherUser.id);

    const primaryTeacherProfile = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        primaryCampusId: campusA.id,
        userId: primaryTeacherUser.id,
        staffNumber: `TCH-${runSuffix}-1`.slice(0, 16),
        firstName: "Marie",
        lastName: "Curie",
        gender: Gender.FEMALE,
        dateOfBirth: new Date("1990-11-07"),
        status: StaffStatus.ACTIVE,
      },
    });
    cleanup.staffProfileIds.push(primaryTeacherProfile.id);

    const priAssignment = await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        staffProfileId: primaryTeacherProfile.id,
        academicYearId: academicYear.id,
        subjectId: subject.id,
        classId: cls.id,
        classArmId: arm.id,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });
    cleanup.assignmentIds.push(priAssignment.id);

    // 2. Secondary Teacher (Non-Author, Different Subject/Cohort)
    const secondaryTeacherUser = await prisma.user.create({
      data: {
        email: `sec-teacher-${runSuffix}@schoolos.test`,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
        firstName: "Dmitri",
        lastName: "Mendeleev",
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
            schoolId: schoolA.id,
            campusId: campusA.id,
            status: "ACTIVE",
          },
        },
      },
    });
    cleanup.userIds.push(secondaryTeacherUser.id);

    const secondaryTeacherProfile = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        primaryCampusId: campusA.id,
        userId: secondaryTeacherUser.id,
        staffNumber: `TCH-${runSuffix}-2`.slice(0, 16),
        firstName: "Dmitri",
        lastName: "Mendeleev",
        gender: Gender.MALE,
        dateOfBirth: new Date("1988-02-08"),
        status: StaffStatus.ACTIVE,
      },
    });
    cleanup.staffProfileIds.push(secondaryTeacherProfile.id);

    // 3. School Admin User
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
        email: `admin-${runSuffix}@schoolos.test`,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
        firstName: "Robert",
        lastName: "Boyle",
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
            schoolId: schoolA.id,
            campusId: campusA.id,
            status: "ACTIVE",
          },
        },
      },
    });
    cleanup.userIds.push(schoolAdminUser.id);

    // 4. Super Admin User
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
            schoolId: schoolA.id,
            campusId: campusA.id,
            status: "ACTIVE",
          },
        },
      },
    });
    cleanup.userIds.push(superAdminUser.id);

    // 5. Principal-Only User (Has PRINCIPAL role, NOT SCHOOL_ADMIN or TENANT_ADMIN)
    let principalRole = await prisma.role.findFirst({
      where: { code: "PRINCIPAL" },
    });
    if (!principalRole) {
      principalRole = await prisma.role.create({
        data: {
          code: "PRINCIPAL",
          name: "School Principal",
          description: "Principal leadership role without administrative rights",
          isSystem: true,
        },
      });
      cleanup.roleIds.push(principalRole.id);
    }

    const principalUser = await prisma.user.create({
      data: {
        email: `principal-${runSuffix}@schoolos.test`,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
        firstName: "Albus",
        lastName: "Dumbledore",
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: "ACTIVE",
            roleAssignments: {
              create: {
                roleId: principalRole.id,
              },
            },
          },
        },
        schoolAccess: {
          create: {
            tenantId: tenant.id,
            schoolId: schoolA.id,
            campusId: campusA.id,
            status: "ACTIVE",
          },
        },
      },
    });
    cleanup.userIds.push(principalUser.id);

    const principalProfile = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        primaryCampusId: campusA.id,
        userId: principalUser.id,
        staffNumber: `PRN-${runSuffix}`.slice(0, 16),
        firstName: "Albus",
        lastName: "Dumbledore",
        gender: Gender.MALE,
        dateOfBirth: new Date("1970-01-01"),
        status: StaffStatus.ACTIVE,
      },
    });
    cleanup.staffProfileIds.push(principalProfile.id);

    // 6. Setup Assessment Component & Grading Scale
    const gradingScale = await prisma.gradingScale.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `WASSCE-${runSuffix}`,
        code: `WASSCE_${runSuffix}`.slice(0, 16),
        isDefault: true,
      },
    });
    cleanup.gradingScaleIds.push(gradingScale.id);

    await prisma.gradeBoundary.createMany({
      data: [
        {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          gradingScaleId: gradingScale.id,
          minScore: 75,
          maxScore: 100,
          letterGrade: "A1",
          gradePoint: 4.0,
          remark: "Distinction",
          sequenceOrder: 1,
        },
        {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          gradingScaleId: gradingScale.id,
          minScore: 0,
          maxScore: 75,
          letterGrade: "F9",
          gradePoint: 0.0,
          remark: "Fail",
          sequenceOrder: 2,
        },
      ],
    });

    await prisma.academicGradingConfig.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        termId: term.id,
        gradingScaleId: gradingScale.id,
      },
    });

    // 7. Setup Students & Active Enrollments & SubjectResults
    const students = [];
    for (let i = 1; i <= 3; i++) {
      const studentId = crypto.randomUUID();
      const studentUser = await prisma.user.create({
        data: {
          id: studentId,
          email: `student${i}-${runSuffix}@schoolos.test`,
          passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
          firstName: `Student${i}`,
          lastName: `Stage3`,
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
              schoolId: schoolA.id,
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
          schoolId: schoolA.id,
          studentNumber: `STU-S3-${runSuffix}-${i}`,
          firstName: `Student${i}`,
          lastName: `Stage3`,
          status: StudentStatus.ACTIVE,
        },
      });
      cleanup.studentIds.push(stud.id);

      const enr = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          studentId: stud.id,
          academicYearId: academicYear.id,
          classId: cls.id,
          classArmId: arm.id,
          campusId: campusA.id,
          enrollmentDate: new Date("2026-09-01"),
          status: EnrollmentStatus.ACTIVE,
        },
      });

      const subRes = await prisma.subjectResult.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term.id,
          enrollmentId: enr.id,
          subjectId: subject.id,
          gradingScaleId: gradingScale.id,
          status: ResultStatus.DRAFT,
        },
      });

      students.push({ student: stud, user: studentUser, enrollment: enr, subjectResult: subRes });
    }

    // Helper: Standard Questions
    const standardQuestions = [
      {
        questionType: CBTQuestionType.SINGLE_CHOICE,
        questionText: "What is the atomic number of Hydrogen?",
        points: 50,
        orderIndex: 0,
        options: [
          { content: "1", isCorrect: true, orderIndex: 0 },
          { content: "2", isCorrect: false, orderIndex: 1 },
        ],
      },
      {
        questionType: CBTQuestionType.SINGLE_CHOICE,
        questionText: "What is the symbol for Gold?",
        points: 50,
        orderIndex: 1,
        options: [
          { content: "Au", isCorrect: true, orderIndex: 0 },
          { content: "Ag", isCorrect: false, orderIndex: 1 },
        ],
      },
    ];

    // Helper: Create published exam linked to AssessmentComponent
    async function createLinkedExam(titlePrefix = "Stage3-Exam") {
      const typeCode = `E${cleanup.componentIds.length}_${crypto.randomBytes(3).toString("hex")}`.slice(0, 16);
      const examType = await prisma.assessmentType.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          name: `Type ${titlePrefix} ${cleanup.componentIds.length}`,
          code: typeCode,
        },
      });
      cleanup.typeIds.push(examType.id);

      const comp = await prisma.assessmentComponent.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: cls.id,
          classArmId: arm.id,
          subjectId: subject.id,
          assessmentTypeId: examType.id,
          title: `${titlePrefix} Component`,
          maxScore: new Prisma.Decimal("60"),
          weight: new Prisma.Decimal("60"),
          sequenceOrder: cleanup.componentIds.length + 1,
        },
      });
      cleanup.componentIds.push(comp.id);

      const exam = await cbtRepo.createExam({
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        authorId: primaryTeacherProfile.id,
        title: `${titlePrefix}-${runSuffix}-${crypto.randomBytes(3).toString("hex")}`,
        durationMinutes: 60,
        totalMarks: new Prisma.Decimal("100"),
        passMarks: new Prisma.Decimal("50"),
        assessmentComponentId: comp.id,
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
        actorUserId: primaryTeacherUser.id,
        actorRole: "TEACHER",
      });

      return cbtRepo.findExamById(exam.id);
    }

    async function resetStudentScores(studentIndex = 0) {
      const stud = students[studentIndex];
      await prisma.assessmentScore.deleteMany({
        where: { subjectResultId: stud.subjectResult.id },
      });
      await prisma.subjectResult.update({
        where: { id: stud.subjectResult.id },
        data: { totalScore: null, letterGrade: null, remark: null },
      });
    }

    console.log(`[SETUP] Fixtures seeded: 2 schools, 5 users, 3 students, 1 linked assessment component.\n`);

    // =========================================================================
    // TEST 1: Rejection of non-closed examination (400 EXAM_NOT_CLOSED)
    // =========================================================================
    await test("syncGradebook rejects non-closed examination with 400 EXAM_NOT_CLOSED", async () => {
      const exam = await createLinkedExam("Exam-NonClosed");
      assert.strictEqual(exam.status, CBTExamStatus.PUBLISHED);

      let err;
      try {
        await examService.syncGradebook(primaryTeacherUser.id, schoolA.id, exam.id);
      } catch (e) {
        err = e;
      }

      assert.ok(err, "syncGradebook on published exam must throw");
      assert.strictEqual(err.status, 400);
      assert.strictEqual(err.response?.code, "EXAM_NOT_CLOSED");
    });

    // =========================================================================
    // TEST 2: Authorized Primary Teacher Author manual synchronization succeeds
    // =========================================================================
    await test("Authorized Primary Teacher Author manual sync ingests CBT scores with correct scaling", async () => {
      const exam = await createLinkedExam("Exam-AuthorSync");

      // Student 1 starts and submits attempt (100/100 CBT score)
      const attempt1 = await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        { schoolId: schoolA.id, examId: exam.id, studentId: students[0].student.id }
      );
      const att1Id = attempt1.attemptId || attempt1.id;
      const q1 = exam.questions[0];
      const opt1 = q1.options.find((o) => o.isCorrect);
      const q2 = exam.questions[1];
      const opt2 = q2.options.find((o) => o.isCorrect);

      await attemptService.saveAnswer(
        { sub: students[0].user.id, roles: [] },
        att1Id,
        { schoolId: schoolA.id, questionId: q1.id, answerPayload: { selectedOptionId: opt1.id }, expectedVersion: 1 }
      );
      await attemptService.saveAnswer(
        { sub: students[0].user.id, roles: [] },
        att1Id,
        { schoolId: schoolA.id, questionId: q2.id, answerPayload: { selectedOptionId: opt2.id }, expectedVersion: 1 }
      );
      await attemptService.submitAttempt({ sub: students[0].user.id, roles: [] }, schoolA.id, att1Id);

      // Close the exam
      await examService.closeExam(primaryTeacherUser.id, schoolA.id, exam.id);

      // Primary teacher calls syncGradebook
      const result = await examService.syncGradebook(primaryTeacherUser.id, schoolA.id, exam.id);

      assert.ok(result);
      assert.strictEqual(result.examId, exam.id);
      assert.strictEqual(result.assessmentComponentId, exam.assessmentComponentId);
      assert.strictEqual(result.status, "FULLY_SYNCED");
      assert.strictEqual(result.syncedCount, 1);
      assert.strictEqual(result.unattemptedCount, 2); // Student 2 & 3 unattempted
      assert.strictEqual(result.issueCount, 0);

      // Verify Score in database: 100/100 on CBT scaled to 60/60 max component score = 60.00
      const scoreRow = await prisma.assessmentScore.findFirst({
        where: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          assessmentComponentId: exam.assessmentComponentId,
          subjectResult: { enrollment: { studentId: students[0].student.id } },
        },
      });
      assert.ok(scoreRow);
      assert.strictEqual(Number(scoreRow.score), 60.0);
      assert.strictEqual(scoreRow.provenance, ScoreProvenance.CBT);

      // Verify ScoreAuditLog
      const auditLog = await prisma.scoreAuditLog.findFirst({
        where: { assessmentScoreId: scoreRow.id },
      });
      assert.ok(auditLog);
      assert.strictEqual(auditLog.actorUserId, primaryTeacherUser.id);
      assert.strictEqual(auditLog.actorRole, "TEACHER");
    });

    // =========================================================================
    // TEST 3: Repeated manual synchronization is idempotent
    // =========================================================================
    await test("Repeated manual synchronization is idempotent with zero duplicate scores or audit logs", async () => {
      const exam = await cbtRepo.findExamById(cleanup.examIds[cleanup.examIds.length - 1]);

      const auditCountBefore = await prisma.scoreAuditLog.count({
        where: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          studentId: students[0].student.id,
        },
      });

      // Call syncGradebook second time
      const result2 = await examService.syncGradebook(primaryTeacherUser.id, schoolA.id, exam.id);
      assert.strictEqual(result2.status, "FULLY_SYNCED");

      const auditCountAfter = await prisma.scoreAuditLog.count({
        where: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          studentId: students[0].student.id,
        },
      });
      assert.strictEqual(auditCountAfter, auditCountBefore, "Re-sync must create zero duplicate ScoreAuditLog records");
    });

    // =========================================================================
    // TEST 4: Cross-school, forged school ID, and cross-tenant access rejection
    // =========================================================================
    await test("Cross-school, cross-tenant, and forged schoolId attempts are rejected", async () => {
      const exam = await cbtRepo.findExamById(cleanup.examIds[cleanup.examIds.length - 1]);

      // 4a. Primary teacher attempts to access exam using foreign School B
      let crossSchoolErr;
      try {
        await examService.syncGradebook(primaryTeacherUser.id, schoolB.id, exam.id);
      } catch (e) {
        crossSchoolErr = e;
      }
      assert.ok(crossSchoolErr);
      assert.ok(crossSchoolErr.status === 404 || crossSchoolErr.status === 403);

      // 4b. Forged or mismatched school ID cannot grant access
      let forgedSchoolErr;
      try {
        await examService.syncGradebook(primaryTeacherUser.id, crypto.randomUUID(), exam.id);
      } catch (e) {
        forgedSchoolErr = e;
      }
      assert.ok(forgedSchoolErr);
      assert.strictEqual(forgedSchoolErr.status, 404);
      assert.strictEqual(forgedSchoolErr.response?.code, "CBT_EXAM_NOT_FOUND");

      // 4c. Cross-tenant access: User belonging to completely separate tenant is rejected
      const foreignTenant = await prisma.tenant.create({
        data: {
          name: `Foreign-Tenant-${runSuffix}`,
          slug: `foreign-tenant-${runSuffix}`,
        },
      });
      cleanup.tenantIds.push(foreignTenant.id);

      const foreignUser = await prisma.user.create({
        data: {
          email: `foreign-user-${runSuffix}@schoolos.test`,
          passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
          firstName: "Foreign",
          lastName: "User",
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: {
              tenantId: foreignTenant.id,
              status: "ACTIVE",
            },
          },
        },
      });
      cleanup.userIds.push(foreignUser.id);

      let foreignTenantErr;
      try {
        await examService.syncGradebook(foreignUser.id, undefined, exam.id);
      } catch (e) {
        foreignTenantErr = e;
      }
      assert.ok(foreignTenantErr);
      assert.strictEqual(foreignTenantErr.status, 403);
    });

    // =========================================================================
    // TEST 5: Unauthorized teacher / non-author rejection
    // =========================================================================
    await test("Non-author secondary teacher is rejected with 403 AUTHOR_OR_ADMIN_REQUIRED", async () => {
      const exam = await cbtRepo.findExamById(cleanup.examIds[cleanup.examIds.length - 1]);

      let nonAuthorErr;
      try {
        await examService.syncGradebook(secondaryTeacherUser.id, schoolA.id, exam.id);
      } catch (e) {
        nonAuthorErr = e;
      }

      assert.ok(nonAuthorErr);
      assert.strictEqual(nonAuthorErr.status, 403);
      assert.strictEqual(nonAuthorErr.response?.code, "AUTHOR_OR_ADMIN_REQUIRED");
    });

    // =========================================================================
    // TEST 6: Principal-only user rejected as non-administrator
    // =========================================================================
    await test("Principal-only user (without admin role) is rejected with 403 AUTHOR_OR_ADMIN_REQUIRED", async () => {
      const exam = await cbtRepo.findExamById(cleanup.examIds[cleanup.examIds.length - 1]);

      let principalErr;
      try {
        await examService.syncGradebook(principalUser.id, schoolA.id, exam.id);
      } catch (e) {
        principalErr = e;
      }

      assert.ok(principalErr);
      assert.strictEqual(principalErr.status, 403);
      assert.strictEqual(principalErr.response?.code, "AUTHOR_OR_ADMIN_REQUIRED");
    });

    // =========================================================================
    // TEST 7: Authorized administrator (SCHOOL_ADMIN & SUPER_ADMIN) synchronization
    // =========================================================================
    await test("Authorized School Administrator and Super Admin can synchronize any school exam", async () => {
      const exam = await cbtRepo.findExamById(cleanup.examIds[cleanup.examIds.length - 1]);

      // School Admin sync
      const adminResult = await examService.syncGradebook(schoolAdminUser.id, schoolA.id, exam.id);
      assert.strictEqual(adminResult.status, "FULLY_SYNCED");

      // Super Admin sync
      const superResult = await examService.syncGradebook(superAdminUser.id, schoolA.id, exam.id);
      assert.strictEqual(superResult.status, "FULLY_SYNCED");
    });

    // =========================================================================
    // TEST 8: Manual override preservation by default
    // =========================================================================
    await test("Manual override is preserved by default and surfaces in skippedOverridesCount", async () => {
      const exam = await cbtRepo.findExamById(cleanup.examIds[cleanup.examIds.length - 1]);

      // Teacher manually modifies Student 1's score to 45.00 with provenance CBT_MANUAL_OVERRIDE
      const scoreRow = await prisma.assessmentScore.findFirst({
        where: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          assessmentComponentId: exam.assessmentComponentId,
          subjectResult: { enrollment: { studentId: students[0].student.id } },
        },
      });

      await prisma.assessmentScore.update({
        where: { id: scoreRow.id },
        data: {
          score: new Prisma.Decimal("45.00"),
          provenance: ScoreProvenance.CBT_MANUAL_OVERRIDE,
        },
      });

      // Synchronize without overwriteManualOverrides
      const result = await examService.syncGradebook(primaryTeacherUser.id, schoolA.id, exam.id, {
        overwriteManualOverrides: false,
      });

      assert.strictEqual(result.skippedOverridesCount, 1);
      assert.strictEqual(result.status, "SYNCED_WITH_MANUAL_OVERRIDES");

      // Verify Score was NOT overwritten
      const checkScore = await prisma.assessmentScore.findUnique({ where: { id: scoreRow.id } });
      assert.strictEqual(Number(checkScore.score), 45.0);
      assert.strictEqual(checkScore.provenance, ScoreProvenance.CBT_MANUAL_OVERRIDE);
    });

    // =========================================================================
    // TEST 8b: Teacher-author attempting to overwrite manual override is rejected
    // =========================================================================
    await test("Teacher-author attempting to overwrite manual override is rejected with 403 ADMIN_OVERRIDE_REQUIRED", async () => {
      const exam = await cbtRepo.findExamById(cleanup.examIds[cleanup.examIds.length - 1]);

      let teacherOverwriteErr;
      try {
        await examService.syncGradebook(primaryTeacherUser.id, schoolA.id, exam.id, {
          overwriteManualOverrides: true,
          overrideReason: "Teacher attempting unauthorized overwrite of manual override",
        });
      } catch (e) {
        teacherOverwriteErr = e;
      }

      assert.ok(teacherOverwriteErr, "Teacher author must not be permitted to overwrite manual overrides");
      assert.strictEqual(teacherOverwriteErr.status, 403);
      assert.strictEqual(teacherOverwriteErr.response?.code, "ADMIN_OVERRIDE_REQUIRED");

      // Verify Score remains 45.00 with CBT_MANUAL_OVERRIDE
      const scoreRow = await prisma.assessmentScore.findFirst({
        where: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          assessmentComponentId: exam.assessmentComponentId,
          subjectResult: { enrollment: { studentId: students[0].student.id } },
        },
      });
      assert.strictEqual(Number(scoreRow.score), 45.0);
      assert.strictEqual(scoreRow.provenance, ScoreProvenance.CBT_MANUAL_OVERRIDE);
    });

    // =========================================================================
    // TEST 9: Explicit override requires mandatory justification (reason >= 5 chars)
    // =========================================================================
    await test("Explicit override without adequate reason is rejected with 400 OVERRIDE_REASON_REQUIRED", async () => {
      const exam = await cbtRepo.findExamById(cleanup.examIds[cleanup.examIds.length - 1]);

      let reasonErr;
      try {
        await examService.syncGradebook(schoolAdminUser.id, schoolA.id, exam.id, {
          overwriteManualOverrides: true,
          overrideReason: " bad",
        });
      } catch (e) {
        reasonErr = e;
      }

      assert.ok(reasonErr);
      assert.strictEqual(reasonErr.status, 400);
      assert.strictEqual(reasonErr.response?.code, "OVERRIDE_REASON_REQUIRED");
    });

    // =========================================================================
    // TEST 10: Explicit override with reason overwrites manual score
    // =========================================================================
    await test("Explicit override by administrator with valid reason updates manual override score", async () => {
      const exam = await cbtRepo.findExamById(cleanup.examIds[cleanup.examIds.length - 1]);
      const scoreRow = await prisma.assessmentScore.findFirst({
        where: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          assessmentComponentId: exam.assessmentComponentId,
          subjectResult: { enrollment: { studentId: students[0].student.id } },
        },
      });

      const result = await examService.syncGradebook(schoolAdminUser.id, schoolA.id, exam.id, {
        overwriteManualOverrides: true,
        overrideReason: "Administrative correction of manual override after student regrading",
      });

      assert.strictEqual(result.syncedCount, 1);
      assert.strictEqual(result.skippedOverridesCount, 0);

      // Verify Score was updated back to 60.00
      const checkScore = await prisma.assessmentScore.findUnique({ where: { id: scoreRow.id } });
      assert.strictEqual(Number(checkScore.score), 60.0);

      // Verify ScoreAuditLog records overrideReason
      const latestAudit = await prisma.scoreAuditLog.findFirst({
        where: { assessmentScoreId: scoreRow.id },
        orderBy: { createdAt: "desc" },
      });
      assert.ok(latestAudit);
      assert.ok(latestAudit.reason.includes("Administrative correction of manual override"));
    });

    // =========================================================================
    // TEST 11: Gradebook submission lock enforcement (409 GRADEBOOK_LOCKED)
    // =========================================================================
    await test("syncGradebook rejects synchronization with 409 GRADEBOOK_LOCKED when gradebook is locked", async () => {
      const exam = await cbtRepo.findExamById(cleanup.examIds[cleanup.examIds.length - 1]);

      // Lock Gradebook by creating a SUBMITTED GradebookSubmission
      const sub = await prisma.gradebookSubmission.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: cls.id,
          classArmId: arm.id,
          subjectId: subject.id,
          status: WorkflowStatus.SUBMITTED,
          submittedBy: primaryTeacherUser.id,
          submittedAt: new Date(),
        },
      });
      cleanup.submissionIds.push(sub.id);

      let lockErr;
      try {
        await examService.syncGradebook(primaryTeacherUser.id, schoolA.id, exam.id);
      } catch (e) {
        lockErr = e;
      }

      assert.ok(lockErr);
      assert.strictEqual(lockErr.status, 409);
      assert.strictEqual(lockErr.response?.code, "GRADEBOOK_LOCKED");

      // Reopen submission (delete or set to DRAFT) for subsequent tests
      await prisma.gradebookSubmission.delete({ where: { id: sub.id } });
    });

    // =========================================================================
    // TEST 12: Partial synchronization and candidate-level issue reporting
    // =========================================================================
    await test("syncGradebook reports SYNC_PARTIAL and candidate issue when placement is ambiguous", async () => {
      await resetStudentScores(0);
      const exam = await createLinkedExam("Exam-AmbiguousSync");

      // Student 1 starts and submits attempt (will sync successfully)
      const attempt1 = await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        { schoolId: schoolA.id, examId: exam.id, studentId: students[0].student.id }
      );
      const att1Id = attempt1.attemptId || attempt1.id;
      const q1 = exam.questions[0];
      const opt1 = q1.options.find((o) => o.isCorrect);
      await attemptService.saveAnswer(
        { sub: students[0].user.id, roles: [] },
        att1Id,
        { schoolId: schoolA.id, questionId: q1.id, answerPayload: { selectedOptionId: opt1.id }, expectedVersion: 1 }
      );
      await attemptService.submitAttempt({ sub: students[0].user.id, roles: [] }, schoolA.id, att1Id);

      // Create an expired attempt for Student 2
      const attempt2 = await attemptService.startAttempt(
        { sub: students[1].user.id, roles: [] },
        { schoolId: schoolA.id, examId: exam.id, studentId: students[1].student.id }
      );
      const att2Id = attempt2.attemptId || attempt2.id;
      await prisma.cBTAttempt.update({
        where: { id: att2Id },
        data: { deadline: new Date(Date.now() - 10000) },
      });

      // Close exam (auto-settles attempt2 to TIMED_OUT)
      await examService.closeExam(primaryTeacherUser.id, schoolA.id, exam.id);

      // Create ambiguous overlapping historical enrollment for Student 2
      const enr2b = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          studentId: students[1].student.id,
          academicYearId: academicYear.id,
          classId: cls.id,
          classArmId: arm.id,
          campusId: campusA.id,
          enrollmentDate: new Date("2026-09-01"),
          exitDate: new Date("2027-01-01"),
          status: EnrollmentStatus.TRANSFERRED,
        },
      });

      // Call syncGradebook
      const result = await examService.syncGradebook(primaryTeacherUser.id, schoolA.id, exam.id);

      assert.strictEqual(result.status, "SYNC_PARTIAL");
      assert.strictEqual(result.syncedCount, 1);
      assert.ok(result.issueCount >= 1, "Must report at least 1 issue for ambiguous enrollment");

      const cand2 = result.candidates.find((c) => c.studentId === students[1].student.id);
      assert.ok(cand2);
      assert.strictEqual(cand2.status, "AMBIGUOUS_ENROLLMENT");

      // Cleanup ambiguous enrollment
      await prisma.studentEnrollment.delete({ where: { id: enr2b.id } });
    });

    // =========================================================================
    // TEST 13: Phase 1 to Phase 2 automatic trigger on exam closure
    // =========================================================================
    await test("Exam closure on linked exam automatically invokes Phase 2 and returns syncResult", async () => {
      await resetStudentScores(0);
      const exam = await createLinkedExam("Exam-AutoSyncPhase2");

      // Student 1 starts and completes attempt
      const attempt = await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        { schoolId: schoolA.id, examId: exam.id, studentId: students[0].student.id }
      );
      const attId = attempt.attemptId || attempt.id;
      const q1 = exam.questions[0];
      const opt1 = q1.options.find((o) => o.isCorrect);
      await attemptService.saveAnswer(
        { sub: students[0].user.id, roles: [] },
        attId,
        { schoolId: schoolA.id, questionId: q1.id, answerPayload: { selectedOptionId: opt1.id }, expectedVersion: 1 }
      );
      await attemptService.submitAttempt({ sub: students[0].user.id, roles: [] }, schoolA.id, attId);

      // Close exam
      const closeResult = await examService.closeExam(primaryTeacherUser.id, schoolA.id, exam.id);

      assert.strictEqual(closeResult.status, CBTExamStatus.CLOSED);
      assert.ok(closeResult.syncResult, "closeExam must return syncResult when linked to AssessmentComponent");
      assert.strictEqual(closeResult.syncResult.status, "FULLY_SYNCED");
      assert.strictEqual(closeResult.syncResult.syncedCount, 1);
    });

    // =========================================================================
    // TEST 14: Concurrent synchronization requests serialization
    // =========================================================================
    await test("Concurrent syncGradebook calls serialize safely without race condition or duplicate rows", async () => {
      const exam = await cbtRepo.findExamById(cleanup.examIds[cleanup.examIds.length - 1]);

      // Fire 2 concurrent sync calls
      const [res1, res2] = await Promise.all([
        examService.syncGradebook(schoolAdminUser.id, schoolA.id, exam.id),
        examService.syncGradebook(primaryTeacherUser.id, schoolA.id, exam.id),
      ]);

      assert.strictEqual(res1.status, "FULLY_SYNCED");
      assert.strictEqual(res2.status, "FULLY_SYNCED");

      // Verify student 1 has exactly 1 AssessmentScore
      const scores = await prisma.assessmentScore.findMany({
        where: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          assessmentComponentId: exam.assessmentComponentId,
          subjectResult: { enrollment: { studentId: students[0].student.id } },
        },
      });
      assert.strictEqual(scores.length, 1, "Concurrent sync must not create duplicate AssessmentScore rows");
    });

    console.log(`\n=== STAGE 3 TESTS COMPLETE: ${passedTests}/${totalTests} PASSED ===\n`);
  } finally {
    // -------------------------------------------------------------------------
    // CLEANUP
    // -------------------------------------------------------------------------
    console.log("[CLEANUP] Cleaning up Stage 3 test fixtures...");
    try {
      if (cleanup.submissionIds.length > 0) {
        await prisma.gradebookSubmission.deleteMany({ where: { id: { in: cleanup.submissionIds } } });
      }

      if (cleanup.componentIds.length > 0) {
        await prisma.assessmentScore.deleteMany({ where: { assessmentComponentId: { in: cleanup.componentIds } } });
        await prisma.cBTExam.updateMany({
          where: { assessmentComponentId: { in: cleanup.componentIds } },
          data: { assessmentComponentId: null },
        });
      }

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

      if (cleanup.typeIds?.length > 0) {
        await prisma.assessmentType.deleteMany({ where: { id: { in: cleanup.typeIds } } });
      }

      if (cleanup.gradingScaleIds.length > 0) {
        await prisma.academicGradingConfig.deleteMany({
          where: { gradingScaleId: { in: cleanup.gradingScaleIds } },
        });
        await prisma.gradeBoundary.deleteMany({
          where: { gradingScaleId: { in: cleanup.gradingScaleIds } },
        });
        await prisma.gradingScale.deleteMany({
          where: { id: { in: cleanup.gradingScaleIds } },
        });
      }

      if (cleanup.assignmentIds.length > 0) {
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
        await prisma.assessmentType.deleteMany({ where: { tenantId: { in: cleanup.tenantIds } } });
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

runStage3IntegrationTests().catch((err) => {
  console.error("FATAL TEST FAILURE:", err);
  process.exit(1);
});
