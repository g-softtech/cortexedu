/**
 * SchoolOS v2 — Step 5G Stage 4 CBT Provenance Exposure & Manual Override Handling Integration Tests
 *
 * Targeted Stage 4 Invariants:
 * 1. Target Database Isolation: Verified strictly against schoolos_v2_test.
 * 2. Matrix cell contracts expose authoritative score provenance:
 *    - Unentered/blank scores: null/undefined score and provenance.
 *    - Manually created scores: provenance = MANUAL.
 *    - CBT imported scores: provenance = CBT.
 *    - Teacher-edited CBT scores: provenance = CBT_MANUAL_OVERRIDE.
 * 3. TeacherGradebookService.saveDraft atomic transition:
 *    - Editing a CBT score transitions provenance atomically to CBT_MANUAL_OVERRIDE.
 *    - Editing a MANUAL score preserves provenance as MANUAL.
 *    - Audit trail logs explicit reason ("Teacher draft score edit (CBT manual override)").
 *    - Client-supplied provenance is ignored (tamper resistance).
 * 4. Subsequent CBT Synchronization:
 *    - Preserves CBT_MANUAL_OVERRIDE by default (skipped, score unmodified).
 *    - Teacher-authors cannot overwrite manual overrides (403 ADMIN_OVERRIDE_REQUIRED).
 *    - Authorized administrators can replace manual overrides with valid justification.
 * 5. Concurrency & Locking:
 *    - Stale expectedVersion rejected with 409 STALE_RECORD_CONFLICT.
 *    - SUBMITTED / locked gradebooks reject saveDraft with 409 GRADEBOOK_LOCKED.
 *    - Concurrent saveDraft calls serialize under parent class mutex lock.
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

async function runStage4IntegrationTests() {
  console.log("=== STARTING STEP 5G STAGE 4 INTEGRATION TESTS ===\n");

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
    console.log("[SETUP] Seeding isolated Stage 4 fixtures in schoolos_v2_test...");

    const tenant = await prisma.tenant.create({
      data: {
        name: `Tenant-Stage4-${runSuffix}`,
        slug: `tenant-stage4-${runSuffix}`,
        status: TenantStatus.ACTIVE,
      },
    });
    cleanup.tenantIds.push(tenant.id);

    const school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `School-Stage4-${runSuffix}`,
        code: `SCH4_${runSuffix}`.slice(0, 16),
        status: SchoolStatus.ACTIVE,
      },
    });
    cleanup.schoolIds.push(school.id);

    const campus = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Campus 4 ${runSuffix}`,
        code: `CMP4_${runSuffix}`.slice(0, 16),
      },
    });

    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `2026/2027-S4-${runSuffix}`,
        code: `AY4_${runSuffix}`.slice(0, 16),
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
        name: `First Term S4 ${runSuffix}`,
        code: `T14_${runSuffix}`.slice(0, 16),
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
        name: `SS1-S4-${runSuffix}`,
        code: `SS14_${runSuffix}`.slice(0, 16),
      },
    });
    cleanup.classIds.push(cls.id);

    const arm = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: cls.id,
        campusId: campus.id,
        name: `Emerald-S4-${runSuffix}`,
        code: `EMD4_${runSuffix}`.slice(0, 16),
      },
    });
    cleanup.classArmIds.push(arm.id);

    const subject = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Physics-S4-${runSuffix}`,
        normalizedName: `physics-s4-${runSuffix}`.toLowerCase(),
        code: `PHY4_${runSuffix}`.slice(0, 16),
        normalizedCode: `phy4_${runSuffix}`.toLowerCase().slice(0, 16),
      },
    });
    cleanup.subjectIds.push(subject.id);

    // Primary Teacher (Author)
    const teacherUser = await prisma.user.create({
      data: {
        email: `teacher4-${runSuffix}@schoolos.test`,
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
        staffNumber: `TCH4-${runSuffix}`.slice(0, 16),
        firstName: "Ada",
        lastName: "Lovelace",
        gender: Gender.FEMALE,
        dateOfBirth: new Date("1995-12-10"),
        status: StaffStatus.ACTIVE,
      },
    });
    cleanup.staffProfileIds.push(teacherProfile.id);

    const teacherAssignment = await prisma.teacherSubjectAssignment.create({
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
    cleanup.assignmentIds.push(teacherAssignment.id);

    // School Administrator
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

    const adminUser = await prisma.user.create({
      data: {
        email: `admin4-${runSuffix}@schoolos.test`,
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
    cleanup.userIds.push(adminUser.id);

    // Grading Scale
    const gradingScale = await prisma.gradingScale.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Scale-S4-${runSuffix}`,
        code: `SC4_${runSuffix}`.slice(0, 16),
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
          minScore: 70,
          maxScore: 100,
          letterGrade: "A",
          gradePoint: 4.0,
          remark: "Excellent",
          sequenceOrder: 1,
        },
        {
          tenantId: tenant.id,
          schoolId: school.id,
          gradingScaleId: gradingScale.id,
          minScore: 0,
          maxScore: 70,
          letterGrade: "F",
          gradePoint: 0.0,
          remark: "Fail",
          sequenceOrder: 2,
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

    // 2 Assessment Types & Components
    // Component 1: Midterm CBT Exam (Max 40, Weight 40)
    const type1 = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `CBT Exam Type ${runSuffix}`,
        code: `CBTT_${runSuffix}`.slice(0, 16),
      },
    });
    cleanup.typeIds.push(type1.id);

    const compCBT = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        assessmentTypeId: type1.id,
        title: "Midterm CBT Examination",
        maxScore: new Prisma.Decimal("40.00"),
        weight: new Prisma.Decimal("40.00"),
        sequenceOrder: 1,
      },
    });
    cleanup.componentIds.push(compCBT.id);

    // Component 2: Continuous Assessment Manual (Max 20, Weight 20)
    const type2 = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `CA Type ${runSuffix}`,
        code: `CAT_${runSuffix}`.slice(0, 16),
      },
    });
    cleanup.typeIds.push(type2.id);

    const compCA = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        assessmentTypeId: type2.id,
        title: "Assignment 1 (Manual CA)",
        maxScore: new Prisma.Decimal("20.00"),
        weight: new Prisma.Decimal("20.00"),
        sequenceOrder: 2,
      },
    });
    cleanup.componentIds.push(compCA.id);

    // Two Enrolled Students with User accounts
    const student1Id = crypto.randomUUID();
    const student1User = await prisma.user.create({
      data: {
        id: student1Id,
        email: `stud1-${runSuffix}@schoolos.test`,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
        firstName: "Katherine",
        lastName: "Johnson",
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
    cleanup.userIds.push(student1User.id);

    const student1 = await prisma.student.create({
      data: {
        id: student1Id,
        tenantId: tenant.id,
        schoolId: school.id,
        studentNumber: `STU-S4-1-${runSuffix}`,
        firstName: "Katherine",
        lastName: "Johnson",
        status: StudentStatus.ACTIVE,
      },
    });
    cleanup.studentIds.push(student1.id);

    const student2Id = crypto.randomUUID();
    const student2User = await prisma.user.create({
      data: {
        id: student2Id,
        email: `stud2-${runSuffix}@schoolos.test`,
        passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
        firstName: "Dorothy",
        lastName: "Vaughan",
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
    cleanup.userIds.push(student2User.id);

    const student2 = await prisma.student.create({
      data: {
        id: student2Id,
        tenantId: tenant.id,
        schoolId: school.id,
        studentNumber: `STU-S4-2-${runSuffix}`,
        firstName: "Dorothy",
        lastName: "Vaughan",
        status: StudentStatus.ACTIVE,
      },
    });
    cleanup.studentIds.push(student2.id);

    const enr1 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        studentId: student1.id,
        academicYearId: academicYear.id,
        classId: cls.id,
        classArmId: arm.id,
        campusId: campus.id,
        enrollmentDate: new Date("2026-09-01"),
        status: EnrollmentStatus.ACTIVE,
      },
    });

    const enr2 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        studentId: student2.id,
        academicYearId: academicYear.id,
        classId: cls.id,
        classArmId: arm.id,
        campusId: campus.id,
        enrollmentDate: new Date("2026-09-01"),
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Create SubjectResult for student 1 & student 2
    const sr1 = await prisma.subjectResult.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        enrollmentId: enr1.id,
        subjectId: subject.id,
        version: 1,
        isIncomplete: true,
      },
    });

    const sr2 = await prisma.subjectResult.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        enrollmentId: enr2.id,
        subjectId: subject.id,
        version: 1,
        isIncomplete: true,
      },
    });

    // Create and publish CBT Exam
    const standardQuestions = [
      {
        questionType: CBTQuestionType.SINGLE_CHOICE,
        questionText: "What is acceleration due to gravity on Earth?",
        points: 50,
        orderIndex: 0,
        options: [
          { content: "9.8 m/s^2", isCorrect: true, orderIndex: 0 },
          { content: "5.0 m/s^2", isCorrect: false, orderIndex: 1 },
        ],
      },
      {
        questionType: CBTQuestionType.SINGLE_CHOICE,
        questionText: "Which law describes action and reaction?",
        points: 50,
        orderIndex: 1,
        options: [
          { content: "Newton's 3rd Law", isCorrect: true, orderIndex: 0 },
          { content: "Ohm's Law", isCorrect: false, orderIndex: 1 },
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
      title: `Physics Midterm Exam ${runSuffix}`,
      durationMinutes: 45,
      totalMarks: new Prisma.Decimal("100.00"),
      passMarks: new Prisma.Decimal("50.00"),
      assessmentComponentId: compCBT.id,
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
        durationMinutes: 45,
      },
      questions: synced.questions,
    };

    const presentationPayload = {
      exam: {
        title: exam.title,
        durationMinutes: 45,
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

    // Student 1 starts and submits attempt (100% score -> 100/100 -> scales to 40.00)
    const att = await attemptService.startAttempt(
      { sub: student1User.id, roles: [] },
      { schoolId: school.id, examId: exam.id, studentId: student1.id }
    );
    const attId = att.attemptId || att.id;
    const q1 = synced.questions[0];
    const opt1 = q1.options.find((o) => o.isCorrect);
    const q2 = synced.questions[1];
    const opt2 = q2.options.find((o) => o.isCorrect);

    await attemptService.saveAnswer(
      { sub: student1User.id, roles: [] },
      attId,
      { schoolId: school.id, questionId: q1.id, answerPayload: { selectedOptionId: opt1.id }, expectedVersion: 1 }
    );
    await attemptService.saveAnswer(
      { sub: student1User.id, roles: [] },
      attId,
      { schoolId: school.id, questionId: q2.id, answerPayload: { selectedOptionId: opt2.id }, expectedVersion: 1 }
    );
    await attemptService.submitAttempt({ sub: student1User.id, roles: [] }, school.id, attId);

    // Close the exam
    await examService.closeExam(teacherUser.id, school.id, exam.id);

    console.log("[SETUP] Fixtures initialized successfully.\n");

    // =========================================================================
    // EXECUTE TESTS
    // =========================================================================

    // Test 1: getMatrix exposes blank/unentered scores safely without provenance distortion
    await test("Test 1: getMatrix handles unentered scores safely without provenance distortion", async () => {
      const matrix = await teacherService.getMatrix(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
      });

      assert.strictEqual(matrix.students.length, 2);
      const s1 = matrix.students.find((s) => s.studentId === student1.id);
      const s2 = matrix.students.find((s) => s.studentId === student2.id);
      assert.ok(s1, "Student 1 found in matrix");
      assert.ok(s2, "Student 2 found in matrix");

      // Student 1 sat CBT exam, so score was ingested on closure with CBT provenance
      assert.ok(s1.scores[compCBT.id], "Student 1 CBT score is present");
      assert.strictEqual(s1.scores[compCBT.id].score, 40.0);
      assert.strictEqual(s1.scores[compCBT.id].provenance, ScoreProvenance.CBT);

      // Student 1 CA is unentered
      assert.strictEqual(s1.scores[compCA.id], undefined, "Unentered CA score for Student 1 must be undefined");

      // Student 2 did not sit CBT exam, neither CBT nor CA is entered
      assert.strictEqual(s2.scores[compCBT.id], undefined, "Unattempted CBT score for Student 2 must be undefined");
      assert.strictEqual(s2.scores[compCA.id], undefined, "Unentered CA score for Student 2 must be undefined");
    });

    // Test 2: Teacher manual score entry persists with provenance: MANUAL and audit log
    await test("Test 2: Teacher manual score entry persists with provenance: MANUAL and audit log", async () => {
      const currentMatrix = await teacherService.getMatrix(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
      });
      const s1 = currentMatrix.students.find((s) => s.studentId === student1.id);

      const saveRes = await teacherService.saveDraft(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          {
            studentId: student1.id,
            enrollmentId: enr1.id,
            expectedVersion: s1.expectedVersion,
            assessmentComponentId: compCA.id,
            score: 18.0,
            isAbsent: false,
            isExempt: false,
          },
        ],
      });

      assert.strictEqual(saveRes.success, true);
      const savedItem = saveRes.scores.find((s) => s.assessmentComponentId === compCA.id);
      assert.ok(savedItem, "Saved item returned");
      assert.strictEqual(savedItem.provenance, ScoreProvenance.MANUAL, "Returned provenance must be MANUAL");

      // Verify in DB
      const dbScore = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compCA.id,
          subjectResult: { enrollmentId: enr1.id },
        },
      });
      assert.ok(dbScore, "AssessmentScore record exists");
      assert.strictEqual(Number(dbScore.score), 18.0);
      assert.strictEqual(dbScore.provenance, ScoreProvenance.MANUAL);

      // Verify audit log
      const audit = await prisma.scoreAuditLog.findFirst({
        where: { assessmentScoreId: dbScore.id },
      });
      assert.ok(audit, "Audit log exists for initial score entry");
      assert.strictEqual(audit.reason, "Initial draft score entry");
    });

    // Test 3: getMatrix cell data contract exposes provenance: MANUAL
    await test("Test 3: getMatrix cell data contract exposes provenance: MANUAL", async () => {
      const matrix = await teacherService.getMatrix(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
      });

      const s1 = matrix.students.find((s) => s.studentId === student1.id);
      assert.ok(s1.scores[compCA.id], "CA score exists");
      assert.strictEqual(s1.scores[compCA.id].score, 18.0);
      assert.strictEqual(s1.scores[compCA.id].provenance, ScoreProvenance.MANUAL);
    });

    // Test 4: Ingest CBT Exam score -> persists AssessmentScore with provenance: CBT
    await test("Test 4: CBT ingestion persists score with provenance: CBT", async () => {
const syncRes = await examService.syncGradebook(teacherUser.id, school.id, exam.id);

      assert.ok(syncRes);
      assert.strictEqual(syncRes.status, "FULLY_SYNCED");
      assert.strictEqual(syncRes.syncedCount, 1);

      // Check DB
      const dbCBTScore = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compCBT.id,
          subjectResult: { enrollmentId: enr1.id },
        },
      });
      assert.ok(dbCBTScore, "CBT score record exists");
      assert.strictEqual(Number(dbCBTScore.score), 40.0); // 100/100 raw scaled to 40 max
      assert.strictEqual(dbCBTScore.provenance, ScoreProvenance.CBT);
    });

    // Test 5: getMatrix cell data contract exposes provenance: CBT
    await test("Test 5: getMatrix cell data contract exposes provenance: CBT", async () => {
      const matrix = await teacherService.getMatrix(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
      });

      const s1 = matrix.students.find((s) => s.studentId === student1.id);
      assert.ok(s1.scores[compCBT.id], "CBT score cell exists in matrix");
      assert.strictEqual(s1.scores[compCBT.id].score, 40.0);
      assert.strictEqual(s1.scores[compCBT.id].provenance, ScoreProvenance.CBT);
    });

    // Test 6: Teacher score edit on CBT score atomically transitions provenance to CBT_MANUAL_OVERRIDE
    await test("Test 6: Teacher score edit on CBT score atomically transitions provenance to CBT_MANUAL_OVERRIDE", async () => {
      const currentMatrix = await teacherService.getMatrix(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
      });
      const s1 = currentMatrix.students.find((s) => s.studentId === student1.id);

      const saveRes = await teacherService.saveDraft(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          {
            studentId: student1.id,
            enrollmentId: enr1.id,
            expectedVersion: s1.expectedVersion,
            assessmentComponentId: compCBT.id,
            score: 35.0, // Modified from 40 to 35
            isAbsent: false,
            isExempt: false,
          },
        ],
      });

      assert.strictEqual(saveRes.success, true);
      const cbtSaved = saveRes.scores.find((s) => s.assessmentComponentId === compCBT.id);
      assert.strictEqual(cbtSaved.provenance, ScoreProvenance.CBT_MANUAL_OVERRIDE);

      // Verify DB persistence
      const dbScore = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compCBT.id,
          subjectResult: { enrollmentId: enr1.id },
        },
      });
      assert.strictEqual(Number(dbScore.score), 35.0);
      assert.strictEqual(dbScore.provenance, ScoreProvenance.CBT_MANUAL_OVERRIDE);

      // Verify audit log reason
      const audit = await prisma.scoreAuditLog.findFirst({
        where: {
          assessmentScoreId: dbScore.id,
          actorUserId: teacherUser.id,
        },
        orderBy: { createdAt: "desc" },
      });
      assert.ok(audit, "Audit log exists for manual override");
      assert.strictEqual(audit.reason, "Teacher draft score edit (CBT manual override)");
      assert.strictEqual(Number(audit.previousScore), 40.0);
      assert.strictEqual(Number(audit.newScore), 35.0);
    });

    // Test 7: getMatrix cell data contract exposes provenance: CBT_MANUAL_OVERRIDE
    await test("Test 7: getMatrix cell data contract exposes provenance: CBT_MANUAL_OVERRIDE", async () => {
      const matrix = await teacherService.getMatrix(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
      });

      const s1 = matrix.students.find((s) => s.studentId === student1.id);
      assert.strictEqual(s1.scores[compCBT.id].score, 35.0);
      assert.strictEqual(s1.scores[compCBT.id].provenance, ScoreProvenance.CBT_MANUAL_OVERRIDE);
    });

    // Test 8: Teacher edit on ordinary MANUAL score keeps provenance as MANUAL
    await test("Test 8: Teacher edit on ordinary MANUAL score keeps provenance as MANUAL", async () => {
      const currentMatrix = await teacherService.getMatrix(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
      });
      const s1 = currentMatrix.students.find((s) => s.studentId === student1.id);

      const saveRes = await teacherService.saveDraft(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          {
            studentId: student1.id,
            enrollmentId: enr1.id,
            expectedVersion: s1.expectedVersion,
            assessmentComponentId: compCA.id,
            score: 19.5, // Changed from 18 to 19.5
            isAbsent: false,
            isExempt: false,
          },
        ],
      });

      assert.strictEqual(saveRes.success, true);
      const caSaved = saveRes.scores.find((s) => s.assessmentComponentId === compCA.id);
      assert.strictEqual(caSaved.provenance, ScoreProvenance.MANUAL);

      const dbScore = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compCA.id,
          subjectResult: { enrollmentId: enr1.id },
        },
      });
      assert.strictEqual(Number(dbScore.score), 19.5);
      assert.strictEqual(dbScore.provenance, ScoreProvenance.MANUAL);

      const audit = await prisma.scoreAuditLog.findFirst({
        where: {
          assessmentScoreId: dbScore.id,
          actorUserId: teacherUser.id,
        },
        orderBy: { createdAt: "desc" },
      });
      assert.strictEqual(audit.reason, "Teacher draft score edit");
    });

    // Test 9: Subsequent CBT sync preserves CBT_MANUAL_OVERRIDE and skips mutation
    await test("Test 9: Subsequent CBT sync preserves CBT_MANUAL_OVERRIDE and skips mutation", async () => {
const syncRes = await examService.syncGradebook(teacherUser.id, school.id, exam.id, {
        overwriteManualOverrides: false,
      });

      assert.ok(syncRes);
      assert.strictEqual(syncRes.skippedOverridesCount, 1, "Must report 1 skipped override");
      assert.strictEqual(syncRes.status, "SYNCED_WITH_MANUAL_OVERRIDES");

      // Verify candidate result
      const cand = syncRes.candidates.find((c) => c.studentId === student1.id);
      assert.ok(cand, "Candidate result found");
      assert.strictEqual(cand.status, "SKIPPED_OVERRIDE");
      assert.strictEqual(cand.provenance, ScoreProvenance.CBT_MANUAL_OVERRIDE);

      // Verify DB remains untouched
      const dbScore = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compCBT.id,
          subjectResult: { enrollmentId: enr1.id },
        },
      });
      assert.strictEqual(Number(dbScore.score), 35.0, "Score remains teacher overridden value");
      assert.strictEqual(dbScore.provenance, ScoreProvenance.CBT_MANUAL_OVERRIDE);
    });

    // Test 10: Teacher author cannot overwrite manual overrides (403 ADMIN_OVERRIDE_REQUIRED)
    await test("Test 10: Teacher author cannot overwrite manual overrides (403 ADMIN_OVERRIDE_REQUIRED)", async () => {
      let err;
      try {
        await examService.syncGradebook(teacherUser.id, school.id, exam.id, {
          overwriteManualOverrides: true,
          overrideReason: "Teacher attempting override",
        });
      } catch (e) {
        err = e;
      }
      assert.ok(err, "Must throw 403");
      assert.strictEqual(err.status, 403);
      assert.strictEqual(err.response?.code, "ADMIN_OVERRIDE_REQUIRED");
    });

    // Test 11: Authorized admin overwrites manual override with justification, setting provenance back to CBT
    await test("Test 11: Authorized admin overwrites manual override with justification, setting provenance back to CBT", async () => {
const syncRes = await examService.syncGradebook(adminUser.id, school.id, exam.id, {
        overwriteManualOverrides: true,
        overrideReason: "Administrative moderation after committee review",
      });

      assert.ok(syncRes);
      assert.strictEqual(syncRes.syncedCount, 1);
      assert.strictEqual(syncRes.skippedOverridesCount, 0);

      // Verify DB score updated back to CBT scaled score (40.0)
      const dbScore = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compCBT.id,
          subjectResult: { enrollmentId: enr1.id },
        },
      });
      assert.strictEqual(Number(dbScore.score), 40.0);
      assert.strictEqual(dbScore.provenance, ScoreProvenance.CBT);

      // Verify audit log
      const audit = await prisma.scoreAuditLog.findFirst({
        where: {
          assessmentScoreId: dbScore.id,
          actorUserId: adminUser.id,
        },
        orderBy: { createdAt: "desc" },
      });
      assert.ok(audit);
      assert.strictEqual(
        audit.reason,
        "CBT manual override replacement: Administrative moderation after committee review"
      );
    });

    // Test 12: Client cannot spoof provenance (backend strictly determines transition)
    await test("Test 12: Client cannot spoof provenance (backend strictly determines transition)", async () => {
      const currentMatrix = await teacherService.getMatrix(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
      });
      const s1 = currentMatrix.students.find((s) => s.studentId === student1.id);

      // Client passes provenance: 'CBT' attempting to trick server
      const saveRes = await teacherService.saveDraft(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          {
            studentId: student1.id,
            enrollmentId: enr1.id,
            expectedVersion: s1.expectedVersion,
            assessmentComponentId: compCA.id,
            score: 16.0,
            isAbsent: false,
            isExempt: false,
            provenance: "CBT", // Spurious client input
          },
        ],
      });

      const caSaved = saveRes.scores.find((s) => s.assessmentComponentId === compCA.id);
      assert.strictEqual(caSaved.provenance, ScoreProvenance.MANUAL, "Must remain MANUAL despite client provenance");

      const dbScore = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compCA.id,
          subjectResult: { enrollmentId: enr1.id },
        },
      });
      assert.strictEqual(dbScore.provenance, ScoreProvenance.MANUAL);
    });

    // Test 13: Stale expectedVersion is rejected with 409 STALE_RECORD_CONFLICT
    await test("Test 13: Stale expectedVersion is rejected with 409 STALE_RECORD_CONFLICT", async () => {
      let err;
      try {
        await teacherService.saveDraft(teacherUser.id, {
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: cls.id,
          classArmId: arm.id,
          subjectId: subject.id,
          scores: [
            {
              studentId: student1.id,
              enrollmentId: enr1.id,
              expectedVersion: 1, // Stale version
              assessmentComponentId: compCA.id,
              score: 17.0,
              isAbsent: false,
              isExempt: false,
            },
          ],
        });
      } catch (e) {
        err = e;
      }
      assert.ok(err, "Must throw 409");
      assert.strictEqual(err.status, 409);
      assert.strictEqual(err.response?.code, "STALE_RECORD_CONFLICT");
    });

    // Test 14: saveDraft rejected on submitted gradebook with 409 GRADEBOOK_LOCKED
    await test("Test 14: saveDraft rejected on submitted gradebook with 409 GRADEBOOK_LOCKED", async () => {
      // Simulate gradebook submission
      await prisma.gradebookSubmission.upsert({
        where: {
          tenantId_schoolId_academicYearId_termId_classId_classArmId_subjectId: {
            tenantId: tenant.id,
            schoolId: school.id,
            academicYearId: academicYear.id,
            termId: term.id,
            classId: cls.id,
            classArmId: arm.id,
            subjectId: subject.id,
          },
        },
        update: {
          status: WorkflowStatus.SUBMITTED,
        },
        create: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: cls.id,
          classArmId: arm.id,
          subjectId: subject.id,
          status: WorkflowStatus.SUBMITTED,
          version: 1,
        },
      });

      const currentMatrix = await teacherService.getMatrix(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
      });
      const s1 = currentMatrix.students.find((s) => s.studentId === student1.id);

      let err;
      try {
        await teacherService.saveDraft(teacherUser.id, {
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: cls.id,
          classArmId: arm.id,
          subjectId: subject.id,
          scores: [
            {
              studentId: student1.id,
              enrollmentId: enr1.id,
              expectedVersion: s1.expectedVersion,
              assessmentComponentId: compCA.id,
              score: 17.5,
              isAbsent: false,
              isExempt: false,
            },
          ],
        });
      } catch (e) {
        err = e;
      }
      assert.ok(err, "Must throw 409");
      assert.strictEqual(err.status, 409);
      assert.strictEqual(err.response?.code, "GRADEBOOK_LOCKED");

      // Reset submission to DRAFT for subsequent tests
      await prisma.gradebookSubmission.updateMany({
        where: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: cls.id,
          subjectId: subject.id,
        },
        data: {
          status: WorkflowStatus.DRAFT,
        },
      });
    });

    // Test 15: Concurrent saveDraft calls serialize safely without deadlock
    await test("Test 15: Concurrent saveDraft calls serialize safely without deadlock", async () => {
      // Re-fetch current expected versions for student 1 and student 2
      const matrix = await teacherService.getMatrix(teacherUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
      });
      const s1 = matrix.students.find((s) => s.studentId === student1.id);
      const s2 = matrix.students.find((s) => s.studentId === student2.id);

      // Execute 2 concurrent saves on different students within the same cohort
      const [res1, res2] = await Promise.all([
        teacherService.saveDraft(teacherUser.id, {
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: cls.id,
          classArmId: arm.id,
          subjectId: subject.id,
          scores: [
            {
              studentId: student1.id,
              enrollmentId: enr1.id,
              expectedVersion: s1.expectedVersion,
              assessmentComponentId: compCA.id,
              score: 15.0,
              isAbsent: false,
              isExempt: false,
            },
          ],
        }),
        teacherService.saveDraft(teacherUser.id, {
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: cls.id,
          classArmId: arm.id,
          subjectId: subject.id,
          scores: [
            {
              studentId: student2.id,
              enrollmentId: enr2.id,
              expectedVersion: s2.expectedVersion,
              assessmentComponentId: compCA.id,
              score: 14.0,
              isAbsent: false,
              isExempt: false,
            },
          ],
        }),
      ]);

      assert.strictEqual(res1.success, true);
      assert.strictEqual(res2.success, true);

      // Verify both scores persisted cleanly
      const s1Score = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compCA.id,
          subjectResult: { enrollmentId: enr1.id },
        },
      });
      const s2Score = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compCA.id,
          subjectResult: { enrollmentId: enr2.id },
        },
      });
      assert.strictEqual(Number(s1Score.score), 15.0);
      assert.strictEqual(Number(s2Score.score), 14.0);
    });

    console.log(`\n=== STAGE 4 INTEGRATION SUITE FINISHED: ${passedTests}/${totalTests} TESTS PASSED ===\n`);
  } finally {
    console.log("[TEARDOWN] Cleaning up isolated Stage 4 fixtures...");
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

runStage4IntegrationTests()
  .then(() => {
    console.log("=== ALL STAGE 4 INTEGRATION TESTS PASSED ===");
    process.exit(0);
  })
  .catch((err) => {
    console.error("FATAL ERROR IN STAGE 4 INTEGRATION TESTS:", err);
    process.exit(1);
  });
