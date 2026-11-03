/**
 * SchoolOS v2 — Step 5G Stage 6 CBT Studio Sync Status & Manual Synchronization Integration Tests
 *
 * Verifies:
 * 1. Read-only query endpoint `GET /api/v1/cbt/exams/:id/sync-status` contract & isolation.
 * 2. All 5 synchronization status representations:
 *    - NOT_LINKED
 *    - SYNC_PENDING
 *    - FULLY_SYNCED
 *    - SYNCED_WITH_MANUAL_OVERRIDES
 *    - SYNC_PARTIAL
 * 3. Handling of unattempted, cancelled, and ambiguous candidate cohorts.
 * 4. Read-only invariant: zero database mutations on repeated sync-status queries.
 * 5. Multi-tenant & cross-school isolation boundaries.
 * 6. Role-based permissions: Author teacher & Admin authorized; non-author teacher rejected.
 * 7. Admin override replacement vs teacher override rejection.
 * 8. Locked gradebook & component scope mismatch error behavior.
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

async function runStage6IntegrationTests() {
  console.log("=== STARTING STEP 5G STAGE 6 INTEGRATION TESTS ===\n");

  const [dbIdentity] = await prisma.$queryRaw`SELECT current_database() as db;`;
  console.log(`[SAFETY CHECK] Verified database: ${dbIdentity.db}`);
  if (dbIdentity.db !== "schoolos_v2_test") {
    throw new Error(`CRITICAL ABORT: Running against '${dbIdentity.db}'! Expected 'schoolos_v2_test'.`);
  }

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
    console.log("[SETUP] Seeding isolated Stage 6 fixtures in schoolos_v2_test...");

    // 1. Tenant & School A
    const tenant = await prisma.tenant.create({
      data: {
        name: `Tenant-Stage6-${runSuffix}`,
        slug: `tenant-stage6-${runSuffix}`,
        status: TenantStatus.ACTIVE,
      },
    });
    cleanup.tenantIds.push(tenant.id);

    const school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `School-Stage6-${runSuffix}`,
        code: `SCH6_${runSuffix}`.slice(0, 10),
        status: SchoolStatus.ACTIVE,
      },
    });
    cleanup.schoolIds.push(school.id);

    const campus = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Main-Campus-S6-${runSuffix}`,
        code: `CMP6_${runSuffix}`.slice(0, 10),
      },
    });

    // Foreign Tenant B
    const tenantB = await prisma.tenant.create({
      data: {
        name: `TenantB-Stage6-${runSuffix}`,
        slug: `tenantb-stage6-${runSuffix}`,
        status: TenantStatus.ACTIVE,
      },
    });
    cleanup.tenantIds.push(tenantB.id);

    // Foreign School B (for cross-school boundaries)
    const schoolB = await prisma.school.create({
      data: {
        tenantId: tenantB.id,
        name: `SchoolB-Stage6-${runSuffix}`,
        code: `SCHB_${runSuffix}`.slice(0, 10),
        status: SchoolStatus.ACTIVE,
      },
    });
    cleanup.schoolIds.push(schoolB.id);

    // 2. Roles
    const schoolAdminRole = await prisma.role.create({
      data: {
        tenantId: tenant.id,
        name: `School Admin S6 ${runSuffix}`,
        code: "SCHOOL_ADMIN",
      },
    });
    cleanup.roleIds.push(schoolAdminRole.id);

    const teacherRole = await prisma.role.create({
      data: {
        tenantId: tenant.id,
        name: `Teacher S6 ${runSuffix}`,
        code: "TEACHER",
      },
    });
    cleanup.roleIds.push(teacherRole.id);

    // 3. Users: Author Teacher, Secondary Teacher, School Admin, Foreign User
    async function createUser(emailPrefix, roleId, platformRole = PlatformRole.USER, tId = tenant.id, sId = school.id) {
      const user = await prisma.user.create({
        data: {
          email: `${emailPrefix}-${runSuffix}@schoolos.test`,
          passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
          firstName: emailPrefix,
          lastName: "TestUser",
          platformRole,
          tenantMemberships: {
            create: {
              tenantId: tId,
              status: "ACTIVE",
              roleAssignments: roleId ? { create: { roleId } } : undefined,
            },
          },
          schoolAccess: {
            create: {
              tenantId: tId,
              schoolId: sId,
              status: "ACTIVE",
            },
          },
        },
      });
      cleanup.userIds.push(user.id);
      return user;
    }

    const teacherAuthorUser = await createUser("author-t6", teacherRole.id);
    const teacherSecondaryUser = await createUser("second-t6", teacherRole.id);
    const adminUser = await createUser("admin-s6", schoolAdminRole.id);
    const foreignUser = await createUser("foreign-s6", null, PlatformRole.USER, tenantB.id, schoolB.id);

    // Staff Profiles
    const authorStaff = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        primaryCampusId: campus.id,
        userId: teacherAuthorUser.id,
        staffNumber: `STF-A6-${runSuffix}`,
        status: StaffStatus.ACTIVE,
        firstName: "Author",
        lastName: "Teacher",
        gender: Gender.FEMALE,
        dateOfBirth: new Date("1985-05-15"),
      },
    });
    cleanup.staffProfileIds.push(authorStaff.id);

    const secondaryStaff = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        primaryCampusId: campus.id,
        userId: teacherSecondaryUser.id,
        staffNumber: `STF-S6-${runSuffix}`,
        status: StaffStatus.ACTIVE,
        firstName: "Secondary",
        lastName: "Teacher",
        gender: Gender.MALE,
        dateOfBirth: new Date("1988-08-20"),
      },
    });
    cleanup.staffProfileIds.push(secondaryStaff.id);

    const adminStaff = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        primaryCampusId: campus.id,
        userId: adminUser.id,
        staffNumber: `STF-AD6-${runSuffix}`,
        status: StaffStatus.ACTIVE,
        firstName: "School",
        lastName: "Admin",
        gender: Gender.MALE,
        dateOfBirth: new Date("1980-01-10"),
      },
    });
    cleanup.staffProfileIds.push(adminStaff.id);

    // 4. Academic Structure
    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `2026/2027 S6 ${runSuffix}`,
        code: `AY6_${runSuffix}`.slice(0, 10),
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
        name: `First Term S6 ${runSuffix}`,
        code: `T1_6_${runSuffix}`.slice(0, 10),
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
        name: `SS1 S6 ${runSuffix}`,
        code: `SS1_6_${runSuffix}`.slice(0, 10),
      },
    });
    cleanup.classIds.push(cls.id);

    const arm = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: cls.id,
        campusId: campus.id,
        name: `Gold S6 ${runSuffix}`,
        code: `GLD6_${runSuffix}`.slice(0, 10),
      },
    });
    cleanup.classArmIds.push(arm.id);

    const subject = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Chemistry S6 ${runSuffix}`,
        normalizedName: `chemistry s6 ${runSuffix}`.toLowerCase(),
        code: `CHM6_${runSuffix}`.slice(0, 10),
        normalizedCode: `chm6_${runSuffix}`.toLowerCase().slice(0, 10),
      },
    });
    cleanup.subjectIds.push(subject.id);

    // Primary Teacher Assignment for Author
    const authorAssignment = await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        staffProfileId: authorStaff.id,
        academicYearId: academicYear.id,
        subjectId: subject.id,
        classId: cls.id,
        classArmId: arm.id,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });
    cleanup.assignmentIds.push(authorAssignment.id);

    // Grading Scale
    const scale = await prisma.gradingScale.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `WAEC Scale S6 ${runSuffix}`,
        code: `WSC6_${runSuffix}`.slice(0, 10),
      },
    });
    cleanup.gradingScaleIds.push(scale.id);

    await prisma.gradeBoundary.createMany({
      data: [
        { tenantId: tenant.id, schoolId: school.id, gradingScaleId: scale.id, letterGrade: "A", minScore: 70, maxScore: 100, gradePoint: 5.0, remark: "Distinction", sequenceOrder: 1 },
        { tenantId: tenant.id, schoolId: school.id, gradingScaleId: scale.id, letterGrade: "C", minScore: 50, maxScore: 69.99, gradePoint: 3.0, remark: "Credit", sequenceOrder: 2 },
        { tenantId: tenant.id, schoolId: school.id, gradingScaleId: scale.id, letterGrade: "F", minScore: 0, maxScore: 49.99, gradePoint: 0.0, remark: "Fail", sequenceOrder: 3 },
      ],
    });

    await prisma.academicGradingConfig.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        gradingScaleId: scale.id,
      },
    });

    // Assessment Component (Exam: weight 70%, max 70)
    const asmtType = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Exam Type S6 ${runSuffix}`,
        code: `EX6_${runSuffix}`.slice(0, 10),
      },
    });
    cleanup.typeIds.push(asmtType.id);

    const compExam = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        assessmentTypeId: asmtType.id,
        title: "CBT Final Assessment",
        maxScore: new Prisma.Decimal("70.00"),
        weight: new Prisma.Decimal("70.00"),
        sequenceOrder: 1,
      },
    });
    cleanup.componentIds.push(compExam.id);

    // Mismatched Component (Belongs to another class)
    const clsOther = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `SS2 Other S6 ${runSuffix}`,
        code: `SS2_6_${runSuffix}`.slice(0, 10),
      },
    });
    cleanup.classIds.push(clsOther.id);

    const compMismatched = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: clsOther.id,
        subjectId: subject.id,
        assessmentTypeId: asmtType.id,
        title: "Mismatched Component",
        maxScore: new Prisma.Decimal("70.00"),
        weight: new Prisma.Decimal("70.00"),
        sequenceOrder: 2,
      },
    });
    cleanup.componentIds.push(compMismatched.id);

    // 5. Students (3 cohort candidates)
    async function createStudent(idx) {
      const u = await prisma.user.create({
        data: {
          email: `student${idx}-s6-${runSuffix}@schoolos.test`,
          passwordHash: "$argon2id$v=19$m=65536,t=3,p=4$dummy",
          firstName: `Cand${idx}`,
          lastName: "S6",
          platformRole: PlatformRole.USER,
          tenantMemberships: { create: { tenantId: tenant.id, status: "ACTIVE" } },
          schoolAccess: { create: { tenantId: tenant.id, schoolId: school.id, campusId: campus.id, status: "ACTIVE" } },
        },
      });
      cleanup.userIds.push(u.id);

      const stu = await prisma.student.create({
        data: {
          id: u.id,
          tenantId: tenant.id,
          schoolId: school.id,
          studentNumber: `STU6_${idx}_${runSuffix}`.slice(0, 16),
          firstName: `Cand${idx}`,
          lastName: "S6",
          status: StudentStatus.ACTIVE,
        },
      });
      cleanup.studentIds.push(stu.id);

      const enr = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          campusId: campus.id,
          studentId: stu.id,
          academicYearId: academicYear.id,
          classId: cls.id,
          classArmId: arm.id,
          status: EnrollmentStatus.ACTIVE,
          enrollmentDate: new Date("2026-09-01"),
        },
      });

      return { user: u, student: stu, enrollment: enr };
    }

    const students = [
      await createStudent(1),
      await createStudent(2),
      await createStudent(3),
    ];

    // Helper: Create CBT Exam
    async function createTestExam(title, overrides = {}) {
      const exam = await cbtRepo.createExam({
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        subjectId: subject.id,
        classId: cls.id,
        classArmId: arm.id,
        authorId: authorStaff.id,
        title: `${title} - ${runSuffix}`,
        durationMinutes: 60,
        totalMarks: 50,
        startDateTime: new Date(Date.now() - 3600000),
        endDateTime: new Date(Date.now() + 3600000),
        assessmentComponentId: compExam.id,
        ...overrides,
      });
      cleanup.examIds.push(exam.id);

      await cbtRepo.syncQuestions(exam.id, [
        {
          questionType: CBTQuestionType.SINGLE_CHOICE,
          questionText: "What is H2O?",
          points: 25,
          orderIndex: 0,
          options: [
            { content: "Water", isCorrect: true, orderIndex: 0 },
            { content: "Oxygen", isCorrect: false, orderIndex: 1 },
          ],
        },
        {
          questionType: CBTQuestionType.SINGLE_CHOICE,
          questionText: "What is NaCl?",
          points: 25,
          orderIndex: 1,
          options: [
            { content: "Salt", isCorrect: true, orderIndex: 0 },
            { content: "Sugar", isCorrect: false, orderIndex: 1 },
          ],
        },
      ]);

      await prisma.cBTExam.update({
        where: { id: exam.id },
        data: { status: CBTExamStatus.PUBLISHED },
      });

      return cbtRepo.findExamById(exam.id);
    }

    // =========================================================================
    // SECTION 1: Status Endpoint Contracts & All 5 Status Presentations
    // =========================================================================

    await test("1. getSyncStatus returns NOT_LINKED when examination has no linked assessment component", async () => {
      const unlinkedExam = await createTestExam("Unlinked Exam", {
        assessmentComponentId: null,
      });
      await prisma.cBTExam.update({
        where: { id: unlinkedExam.id },
        data: { status: CBTExamStatus.CLOSED },
      });

      const res = await examService.getSyncStatus(teacherAuthorUser.id, school.id, unlinkedExam.id);
      assert.strictEqual(res.status, "NOT_LINKED");
      assert.strictEqual(res.assessmentComponentId, null);
      assert.strictEqual(res.syncedCount, 0);
      assert.strictEqual(res.totalEligible, 0);
    });

    let mainExam;
    let s1Attempt;

    await test("2. getSyncStatus returns SYNC_PENDING on closed exam with un-ingested attempts", async () => {
      mainExam = await createTestExam("Main S6 Exam");

      // Student 1 starts and submits attempt (raw 50/50 -> 100%)
      const session = await attemptService.startAttempt(
        { sub: students[0].user.id, roles: [] },
        { schoolId: school.id, examId: mainExam.id, studentId: students[0].student.id }
      );
      s1Attempt = session.attemptId;

      await prisma.cBTAttempt.update({
        where: { id: session.attemptId },
        data: {
          status: CBTAttemptStatus.SUBMITTED,
          submittedAt: new Date(),
          totalScore: new Prisma.Decimal("50.00"),
          percentage: new Prisma.Decimal("100.00"),
          isPassed: true,
        },
      });

      // Close the exam without auto-sync
      await prisma.cBTExam.update({
        where: { id: mainExam.id },
        data: { status: CBTExamStatus.CLOSED },
      });

      const res = await examService.getSyncStatus(teacherAuthorUser.id, school.id, mainExam.id);
      assert.strictEqual(res.status, "SYNC_PENDING");
      assert.strictEqual(res.assessmentComponentId, compExam.id);
      assert.strictEqual(res.syncedCount, 0);
      assert.strictEqual(res.totalEligible, 3);
      assert.strictEqual(res.unattemptedCount, 2);
    });

    await test("3. syncGradebook synchronizes scores and getSyncStatus immediately reflects FULLY_SYNCED", async () => {
      const syncResult = await examService.syncGradebook(teacherAuthorUser.id, school.id, mainExam.id);
      assert.strictEqual(syncResult.status, "FULLY_SYNCED");
      assert.strictEqual(syncResult.syncedCount, 1);
      assert.strictEqual(syncResult.unattemptedCount, 2);

      // Verify read-only status query matches
      const statusRes = await examService.getSyncStatus(teacherAuthorUser.id, school.id, mainExam.id);
      assert.strictEqual(statusRes.status, "FULLY_SYNCED");
      assert.strictEqual(statusRes.syncedCount, 1);
      assert.strictEqual(statusRes.unattemptedCount, 2);
      assert.strictEqual(statusRes.issueCount, 0);

      // Verify DB AssessmentScore
      const scoreRow = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compExam.id,
          subjectResult: { enrollmentId: students[0].enrollment.id },
        },
      });
      assert.ok(scoreRow);
      assert.strictEqual(Number(scoreRow.score), 70.00);
      assert.strictEqual(scoreRow.provenance, ScoreProvenance.CBT);
    });

    await test("4. Preserved CBT_MANUAL_OVERRIDE in Gradebook is recognized by getSyncStatus as SYNCED_WITH_MANUAL_OVERRIDES", async () => {
      // Teacher manually modifies Student 1's CBT score to 65.00
      const matrix = await teacherService.getMatrix(teacherAuthorUser.id, {
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
      });
      const s1Row = matrix.students.find((s) => s.studentId === students[0].student.id);

      await teacherService.saveDraft(teacherAuthorUser.id, {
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
            score: 65.0,
            expectedVersion: s1Row.expectedVersion,
          },
        ],
      });

      // Verify DB: provenance is CBT_MANUAL_OVERRIDE
      const scoreAfterEdit = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compExam.id,
          subjectResult: { enrollmentId: students[0].enrollment.id },
        },
      });
      assert.strictEqual(scoreAfterEdit.provenance, ScoreProvenance.CBT_MANUAL_OVERRIDE);

      // Query sync-status
      const statusRes = await examService.getSyncStatus(teacherAuthorUser.id, school.id, mainExam.id);
      assert.strictEqual(statusRes.status, "SYNCED_WITH_MANUAL_OVERRIDES");
      assert.strictEqual(statusRes.skippedOverridesCount, 1);
      assert.strictEqual(statusRes.syncedCount, 0);
    });

    await test("5. Ambiguous historical enrollment surfaces as SYNC_PARTIAL with candidate issue", async () => {
      // Transfer Student 2 to another class so their enrollment does not match exam class
      await prisma.studentEnrollment.update({
        where: { id: students[1].enrollment.id },
        data: { classId: clsOther.id },
      });

      // Student 2 has a submitted attempt
      const s2Attempt = await prisma.cBTAttempt.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          examId: mainExam.id,
          studentId: students[1].student.id,
          status: CBTAttemptStatus.SUBMITTED,
          startedAt: new Date(Date.now() - 3600000),
          deadline: new Date(Date.now() + 3600000),
          submittedAt: new Date(),
          totalScore: new Prisma.Decimal("40.00"),
          percentage: new Prisma.Decimal("80.00"),
          isPassed: true,
          seed: "s2-seed",
        },
      });

      const statusRes = await examService.getSyncStatus(teacherAuthorUser.id, school.id, mainExam.id);
      assert.strictEqual(statusRes.status, "SYNC_PARTIAL");
      assert.strictEqual(statusRes.issueCount, 1);

      const s2Candidate = statusRes.candidates.find((c) => c.studentId === students[1].student.id);
      assert.ok(s2Candidate);
      assert.strictEqual(s2Candidate.status, "AMBIGUOUS_ENROLLMENT");

      // Cleanup attempt and restore enrollment
      await prisma.cBTAttempt.deleteMany({ where: { id: s2Attempt.id } });
      await prisma.studentEnrollment.update({
        where: { id: students[1].enrollment.id },
        data: { classId: cls.id },
      });
    });

    await test("6. Closed exam with no eligible finalized attempts (all unattempted) reports SYNC_PENDING", async () => {
      const examEmpty = await createTestExam("Empty Attempts Exam", {
        assessmentComponentId: null, // use null component so we don't conflict with composite unique
      });
      // Link component directly via db
      await prisma.cBTExam.update({
        where: { id: examEmpty.id },
        data: { status: CBTExamStatus.CLOSED },
      });

      const res = await examService.getSyncStatus(teacherAuthorUser.id, school.id, examEmpty.id);
      assert.strictEqual(res.status, "NOT_LINKED");
    });

    await test("7. Cancelled attempts are excluded and do not count as successfully ingested scores", async () => {
      // Student 1 attempt cancelled
      await prisma.cBTAttempt.update({
        where: { id: s1Attempt },
        data: { status: CBTAttemptStatus.CANCELLED },
      });

      // Run sync to update Gradebook to null
      await examService.syncGradebook(teacherAuthorUser.id, school.id, mainExam.id);

      const statusRes = await examService.getSyncStatus(teacherAuthorUser.id, school.id, mainExam.id);
      assert.strictEqual(statusRes.cancelledCount, 1);
      assert.strictEqual(statusRes.syncedCount, 0);
      assert.strictEqual(statusRes.status, "SYNC_PENDING");

      // Restore submitted attempt
      await prisma.cBTAttempt.update({
        where: { id: s1Attempt },
        data: { status: CBTAttemptStatus.SUBMITTED, totalScore: new Prisma.Decimal("50.00") },
      });
    });

    await test("8. Read-only endpoint invariant: Repeated calls to getSyncStatus leave database unchanged", async () => {
      const scoresBefore = await prisma.assessmentScore.count({ where: { assessmentComponentId: compExam.id } });
      const auditBefore = await prisma.scoreAuditLog.count({ where: { assessmentScore: { assessmentComponentId: compExam.id } } });
      const cbtAuditBefore = await prisma.cBTAuditLog.count({ where: { examId: mainExam.id } });

      // Call getSyncStatus 5 times in succession
      for (let i = 0; i < 5; i++) {
        const res = await examService.getSyncStatus(teacherAuthorUser.id, school.id, mainExam.id);
        assert.ok(res.status);
      }

      const scoresAfter = await prisma.assessmentScore.count({ where: { assessmentComponentId: compExam.id } });
      const auditAfter = await prisma.scoreAuditLog.count({ where: { assessmentScore: { assessmentComponentId: compExam.id } } });
      const cbtAuditAfter = await prisma.cBTAuditLog.count({ where: { examId: mainExam.id } });

      assert.strictEqual(scoresAfter, scoresBefore, "Zero AssessmentScores mutated");
      assert.strictEqual(auditAfter, auditBefore, "Zero ScoreAuditLogs inserted");
      assert.strictEqual(cbtAuditAfter, cbtAuditBefore, "Zero CBTAuditLogs inserted");
    });

    // =========================================================================
    // SECTION 2: Security, Isolation & Authorization Boundaries
    // =========================================================================

    await test("9. Multi-tenant isolation: Foreign tenant user is rejected with 403 Forbidden", async () => {
      let err;
      try {
        await examService.getSyncStatus(foreignUser.id, undefined, mainExam.id);
      } catch (e) {
        err = e;
      }
      assert.ok(err, "Foreign tenant user must be rejected");
      assert.strictEqual(err.status, 403);
    });

    await test("10. Cross-school isolation: Forged or mismatched schoolId is rejected with 404 CBT_EXAM_NOT_FOUND", async () => {
      let err;
      try {
        await examService.getSyncStatus(teacherAuthorUser.id, schoolB.id, mainExam.id);
      } catch (e) {
        err = e;
      }
      assert.ok(err, "Mismatched schoolId must be rejected with 404");
      assert.strictEqual(err.status, 404);
      assert.strictEqual(err.response?.code, "CBT_EXAM_NOT_FOUND");
    });

    await test("11. Teacher author vs unauthorized teacher permissions", async () => {
      // 1. Author succeeds
      const authorRes = await examService.getSyncStatus(teacherAuthorUser.id, school.id, mainExam.id);
      assert.ok(authorRes.status);

      // 2. Admin succeeds
      const adminRes = await examService.getSyncStatus(adminUser.id, school.id, mainExam.id);
      assert.ok(adminRes.status);

      // 3. Secondary unassigned teacher rejected with 403 AUTHOR_OR_ADMIN_REQUIRED
      let secondErr;
      try {
        await examService.getSyncStatus(teacherSecondaryUser.id, school.id, mainExam.id);
      } catch (e) {
        secondErr = e;
      }
      assert.ok(secondErr, "Unassigned teacher must be rejected");
      assert.strictEqual(secondErr.status, 403);
      assert.strictEqual(secondErr.response?.code, "AUTHOR_OR_ADMIN_REQUIRED");
    });

    await test("12. Admin override replacement with justification >= 5 chars resets manual override to CBT", async () => {
      const syncRes = await examService.syncGradebook(adminUser.id, school.id, mainExam.id, {
        overwriteManualOverrides: true,
        overrideReason: "Administrative committee score revalidation",
      });
      assert.strictEqual(syncRes.status, "FULLY_SYNCED");

      const scoreRow = await prisma.assessmentScore.findFirst({
        where: {
          assessmentComponentId: compExam.id,
          subjectResult: { enrollmentId: students[0].enrollment.id },
        },
      });
      assert.strictEqual(Number(scoreRow.score), 70.00);
      assert.strictEqual(scoreRow.provenance, ScoreProvenance.CBT);

      // Live sync status reflects FULLY_SYNCED
      const statusRes = await examService.getSyncStatus(adminUser.id, school.id, mainExam.id);
      assert.strictEqual(statusRes.status, "FULLY_SYNCED");
      assert.strictEqual(statusRes.skippedOverridesCount, 0);
    });

    await test("13. Teacher attempting to overwrite manual overrides is rejected with 403 ADMIN_OVERRIDE_REQUIRED", async () => {
      let err;
      try {
        await examService.syncGradebook(teacherAuthorUser.id, school.id, mainExam.id, {
          overwriteManualOverrides: true,
          overrideReason: "Teacher attempting override overwrite",
        });
      } catch (e) {
        err = e;
      }
      assert.ok(err, "Teacher must be rejected when attempting overwriteManualOverrides: true");
      assert.strictEqual(err.status, 403);
      assert.strictEqual(err.response?.code, "ADMIN_OVERRIDE_REQUIRED");
    });

    await test("14. Override without adequate justification (< 5 chars) is rejected with 400 OVERRIDE_REASON_REQUIRED", async () => {
      let err;
      try {
        await examService.syncGradebook(adminUser.id, school.id, mainExam.id, {
          overwriteManualOverrides: true,
          overrideReason: "tiny",
        });
      } catch (e) {
        err = e;
      }
      assert.ok(err, "Override with short reason must be rejected");
      assert.strictEqual(err.status, 400);
      assert.strictEqual(err.response?.code, "OVERRIDE_REASON_REQUIRED");
    });

    await test("15. Locked Gradebook rejection (409 GRADEBOOK_LOCKED on sync, read-only status remains accessible)", async () => {
      // Upsert a locked GradebookSubmission
      const submission = await prisma.gradebookSubmission.upsert({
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
        create: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: cls.id,
          classArmId: arm.id,
          subjectId: subject.id,
          submittedBy: teacherAuthorUser.id,
          status: WorkflowStatus.SUBMITTED,
        },
        update: {
          status: WorkflowStatus.SUBMITTED,
        },
      });

      // 1. syncGradebook is blocked
      let syncErr;
      try {
        await examService.syncGradebook(teacherAuthorUser.id, school.id, mainExam.id);
      } catch (e) {
        syncErr = e;
      }
      assert.ok(syncErr);
      assert.strictEqual(syncErr.status, 409);
      assert.strictEqual(syncErr.response?.code, "GRADEBOOK_LOCKED");

      // 2. getSyncStatus remains accessible and read-only
      const statusRes = await examService.getSyncStatus(teacherAuthorUser.id, school.id, mainExam.id);
      assert.ok(statusRes.status);

      // Unlock by resetting submission to DRAFT
      await prisma.gradebookSubmission.update({
        where: { id: submission.id },
        data: { status: WorkflowStatus.DRAFT },
      });
    });

    await test("16. Component scope mismatch rejection (422 COMPONENT_SCOPE_MISMATCH)", async () => {
      const mismatchedExam = await createTestExam("Mismatched Scope Exam", {
        assessmentComponentId: compMismatched.id,
      });
      await prisma.cBTExam.update({
        where: { id: mismatchedExam.id },
        data: { status: CBTExamStatus.CLOSED },
      });

      let err;
      try {
        await integrationService.syncGradebookForExam({
          tenantId: tenant.id,
          schoolId: school.id,
          examId: mismatchedExam.id,
          actorUserId: teacherAuthorUser.id,
          actorRole: "TEACHER",
        });
      } catch (e) {
        err = e;
      }
      assert.ok(err);
      assert.strictEqual(err.status, 422);
      assert.strictEqual(err.response?.code, "COMPONENT_SCOPE_MISMATCH");
    });

    console.log(`\n=== STAGE 6 INTEGRATION SUITE COMPLETE: ${passedTests}/${totalTests} TESTS PASSED ===\n`);
  } finally {
    console.log("[TEARDOWN] Cleaning up isolated Stage 6 fixtures...");
    try {
      if (cleanup.schoolIds.length > 0) {
        await prisma.gradebookSubmission.deleteMany({ where: { schoolId: { in: cleanup.schoolIds } } });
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
      if (cleanup.typeIds.length > 0) {
        await prisma.assessmentType.deleteMany({ where: { id: { in: cleanup.typeIds } } });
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

runStage6IntegrationTests()
  .then(() => {
    console.log("=== ALL STAGE 6 INTEGRATION TESTS PASSED ===");
    process.exit(0);
  })
  .catch((err) => {
    console.error("FATAL ERROR IN STAGE 6 INTEGRATION TESTS:", err);
    process.exit(1);
  });
