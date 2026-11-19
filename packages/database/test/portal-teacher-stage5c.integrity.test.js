/**
 * SchoolOS v2 — Teacher Portal Stage 5C Integrity Test Suite
 *
 * Verifies all Stage 5C functional areas:
 *  1. Report Card Remarks Workflow:
 *     - Teacher authorization and anti-IDOR cohort access
 *     - Performance profile evaluation & draft generation
 *     - Manual remark authoring & upserting
 *     - PRIMARY vs CO_TEACHER submission permissions (PRIMARY_TEACHER_REQUIRED)
 *     - Cohort-level bulk remark submission
 *     - Immutability of APPROVED remarks (COMMENT_LOCKED)
 *  2. CBT Assessment Studio Workflow:
 *     - Authoring draft CBT exams scoped to teacher assignments
 *     - Question bank authoring, options, points & synchronization
 *     - Submission for administrative approval & status transitions
 *     - Immutability locking during pending approval
 *     - Administrative exam approval & publication
 *     - Concluding / closing examination window
 *     - Synchronization of scores to gradebook
 *
 * Targets dedicated test database: schoolos_v2_test
 */

const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');
const {
  PrismaClient,
  PlatformRole,
  TenantStatus,
  SchoolStatus,
  StudentStatus,
  MembershipStatus,
  Gender,
  EnrollmentStatus,
  StaffStatus,
  StaffType,
  AssignmentRole,
  AssignmentStatus,
  ReportCardCommentStatus,
  CBTExamStatus,
  CBTQuestionType,
  CBTPublishingPolicy,
  ResultStatus,
} = require('../dist/index.js');
const { createIsolatedTestClient, verifyLiveTargetConnection } = require('./test-helper.js');

const { prisma, targetDb } = createIsolatedTestClient('schoolos_v2_test');

let passed = 0;
let total = 0;

async function test(name, fn) {
  total++;
  try {
    await fn();
    console.log(`  ✓ [${total}] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ [${total}] ${name}`);
    console.error('    Error:', err.message);
    throw err;
  }
}

async function runTeacherStage5cTests() {
  console.log(`Starting Teacher Portal Stage 5C Backend Integrity Tests on target: ${targetDb}...\n`);

  // Dynamically import compiled services from @schoolos/api
  const individualizedCommentsPath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/gradebook-workflow/services/individualized-comments.service.js')
  ).href;
  const individualizedCommentsModule = await import(individualizedCommentsPath);
  const individualizedCommentsService = new individualizedCommentsModule.IndividualizedCommentsService();

  const cbtRepoPath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/cbt/repositories/cbt.repository.js')
  ).href;
  const cbtRepoModule = await import(cbtRepoPath);
  const cbtRepo = new cbtRepoModule.CBTRepository();

  const gradebookConfigRepoPath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/gradebook-config/repositories/gradebook-config.repository.js')
  ).href;
  const gradebookConfigRepoModule = await import(gradebookConfigRepoPath);
  const gradebookConfigRepo = new gradebookConfigRepoModule.GradebookConfigRepository();

  const resultsEnginePath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/gradebook-config/services/results-engine.service.js')
  ).href;
  const resultsEngineModule = await import(resultsEnginePath);
  const resultsEngine = new resultsEngineModule.ResultsEngineService(gradebookConfigRepo);

  const cbtGradebookIntegrationPath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/cbt/services/cbt-gradebook-integration.service.js')
  ).href;
  const cbtGradebookIntegrationModule = await import(cbtGradebookIntegrationPath);
  const cbtGradebookIntegrationService = new cbtGradebookIntegrationModule.CBTGradebookIntegrationService(resultsEngine);

  const cbtExamPath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/cbt/services/cbt-exam.service.js')
  ).href;
  const cbtExamModule = await import(cbtExamPath);
  const cbtExamService = new cbtExamModule.CBTExamService(cbtRepo, cbtGradebookIntegrationService);

  const cbtQuestionPath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/cbt/services/cbt-question.service.js')
  ).href;
  const cbtQuestionModule = await import(cbtQuestionPath);
  const cbtQuestionService = new cbtQuestionModule.CBTQuestionService(cbtRepo, cbtExamService);

  const cbtApprovalPath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/cbt/services/cbt-approval.service.js')
  ).href;
  const cbtApprovalModule = await import(cbtApprovalPath);
  const cbtApprovalService = new cbtApprovalModule.CBTApprovalService(cbtRepo, cbtExamService);

  const cbtPublicationPath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/cbt/services/cbt-publication.service.js')
  ).href;
  const cbtPublicationModule = await import(cbtPublicationPath);
  const cbtPublicationService = new cbtPublicationModule.CBTPublicationService(cbtRepo, cbtExamService);

  const runId = Date.now();
  const testTenantA_Slug = `teacher-s5c-org-a-${runId}`;
  const testTenantB_Slug = `teacher-s5c-org-b-${runId}`;

  let tenantA, tenantB;
  let schoolA1, schoolB1, campusA1;
  let academicYearA1, termA1;
  let classJSS1, classJSS2;
  let armSilver;
  let subjectMath, subjectScience;
  let assessmentCompTest1;
  let roleTeacherA, roleAdminA;
  let userPrimary, staffPrimary;
  let userCoTeacher, staffCoTeacher;
  let userForeign, staffForeign;
  let userAdmin, staffAdmin;
  let student1, student2;
  let enroll1, enroll2;

  try {
    // -----------------------------------------------------------
    // FIXTURE SETUP
    // -----------------------------------------------------------
    await test('Setup multi-tenant and instructional fixtures for Stage 5C', async () => {
      // 1. Tenants
      tenantA = await prisma.tenant.create({
        data: { name: `Tenant A Stage 5C ${runId}`, slug: testTenantA_Slug, status: TenantStatus.ACTIVE },
      });
      tenantB = await prisma.tenant.create({
        data: { name: `Tenant B Stage 5C ${runId}`, slug: testTenantB_Slug, status: TenantStatus.ACTIVE },
      });

      // 2. Schools
      schoolA1 = await prisma.school.create({
        data: { tenantId: tenantA.id, name: `School A1 ${runId}`, code: `SCH-A1-${runId}`, status: SchoolStatus.ACTIVE },
      });
      schoolB1 = await prisma.school.create({
        data: { tenantId: tenantB.id, name: `School B1 ${runId}`, code: `SCH-B1-${runId}`, status: SchoolStatus.ACTIVE },
      });

      // CBT School Policy: REQUIRE_APPROVAL
      await prisma.cBTSchoolConfig.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          publishingPolicy: CBTPublishingPolicy.REQUIRE_APPROVAL,
        },
      });

      // 3. Campus
      campusA1 = await prisma.campus.create({
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, name: 'Main Campus', code: 'MAIN' },
      });
      const campusB1 = await prisma.campus.create({
        data: { tenantId: tenantB.id, schoolId: schoolB1.id, name: 'Campus B', code: 'CAMP-B' },
      });

      // 4. Academic Session & Term
      academicYearA1 = await prisma.academicYear.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: '2026/2027 Session',
          code: `AY-26-${runId}`,
          startDate: new Date('2026-09-01T00:00:00.000Z'),
          endDate: new Date('2027-07-31T23:59:59.999Z'),
          status: 'ACTIVE',
          isCurrent: true,
        },
      });

      termA1 = await prisma.academicTerm.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          name: 'First Term',
          code: `T1-26-${runId}`,
          startDate: new Date('2026-09-01T00:00:00.000Z'),
          endDate: new Date('2026-12-18T23:59:59.999Z'),
          status: 'ACTIVE',
          isCurrent: true,
        },
      });

      // 5. Classes & Arms
      classJSS1 = await prisma.class.create({
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, name: 'JSS 1', code: 'JSS1', displayOrder: 1, status: 'ACTIVE' },
      });
      classJSS2 = await prisma.class.create({
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, name: 'JSS 2', code: 'JSS2', displayOrder: 2, status: 'ACTIVE' },
      });

      armSilver = await prisma.classArm.create({
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, classId: classJSS1.id, name: 'Silver', code: 'SLV' },
      });

      // 6. Subjects
      subjectMath = await prisma.subject.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'Mathematics',
          normalizedName: `mathematics-${runId}`,
          code: `MATH-${runId}`,
          normalizedCode: `MATH-${runId}`,
          status: 'ACTIVE',
        },
      });
      subjectScience = await prisma.subject.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'Basic Science',
          normalizedName: `basic-science-${runId}`,
          code: `SCI-${runId}`,
          normalizedCode: `SCI-${runId}`,
          status: 'ACTIVE',
        },
      });

      // Assessment Component
      const assessmentTypeCA = await prisma.assessmentType.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'Continuous Assessment',
          code: `CA_${runId}`,
        },
      });
      assessmentCompTest1 = await prisma.assessmentComponent.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          assessmentTypeId: assessmentTypeCA.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          classId: classJSS1.id,
          classArmId: armSilver.id,
          subjectId: subjectMath.id,
          title: 'Mid-Term Test',
          weight: 30,
          maxScore: 30,
          sequenceOrder: 1,
        },
      });

      // 7. Roles
      roleTeacherA = await prisma.role.create({
        data: { tenantId: tenantA.id, code: 'TEACHER', name: 'Teacher', isSystem: true },
      });
      roleAdminA = await prisma.role.create({
        data: { tenantId: tenantA.id, code: 'SCHOOL_ADMIN', name: 'School Admin', isSystem: true },
      });

      // 8. Teacher 1 (PRIMARY in JSS 1 Silver)
      userPrimary = await prisma.user.create({
        data: {
          email: `primary-${runId}@school.ng`,
          passwordHash: 'hash',
          firstName: 'Amaka',
          lastName: 'Okeke',
          platformRole: PlatformRole.USER,
          isActive: true,
          tenantMemberships: {
            create: {
              tenantId: tenantA.id,
              status: MembershipStatus.ACTIVE,
              roleAssignments: { create: { roleId: roleTeacherA.id } },
            },
          },
          schoolAccess: {
            create: { tenantId: tenantA.id, schoolId: schoolA1.id, status: 'ACTIVE' },
          },
        },
      });
      staffPrimary = await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          userId: userPrimary.id,
          staffNumber: `STF-PRI-${runId}`,
          firstName: 'Amaka',
          lastName: 'Okeke',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('1985-05-15'),
          joiningDate: new Date('2025-08-15'),
          email: userPrimary.email,
          status: StaffStatus.ACTIVE,
          staffType: StaffType.TEACHING,
          primaryCampusId: campusA1.id,
        },
      });
      await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          staffProfileId: staffPrimary.id,
          academicYearId: academicYearA1.id,
          subjectId: subjectMath.id,
          classId: classJSS1.id,
          classArmId: armSilver.id,
          role: AssignmentRole.PRIMARY,
          status: AssignmentStatus.ACTIVE,
        },
      });

      // 9. Teacher 2 (CO_TEACHER in JSS 1 Silver)
      userCoTeacher = await prisma.user.create({
        data: {
          email: `coteacher-${runId}@school.ng`,
          passwordHash: 'hash',
          firstName: 'Chidi',
          lastName: 'Nnamdi',
          platformRole: PlatformRole.USER,
          isActive: true,
          tenantMemberships: {
            create: {
              tenantId: tenantA.id,
              status: MembershipStatus.ACTIVE,
              roleAssignments: { create: { roleId: roleTeacherA.id } },
            },
          },
          schoolAccess: {
            create: { tenantId: tenantA.id, schoolId: schoolA1.id, status: 'ACTIVE' },
          },
        },
      });
      staffCoTeacher = await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          userId: userCoTeacher.id,
          staffNumber: `STF-COT-${runId}`,
          firstName: 'Chidi',
          lastName: 'Nnamdi',
          gender: Gender.MALE,
          dateOfBirth: new Date('1988-08-20'),
          joiningDate: new Date('2025-08-15'),
          email: userCoTeacher.email,
          status: StaffStatus.ACTIVE,
          staffType: StaffType.TEACHING,
          primaryCampusId: campusA1.id,
        },
      });
      await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          staffProfileId: staffCoTeacher.id,
          academicYearId: academicYearA1.id,
          subjectId: subjectScience.id,
          classId: classJSS1.id,
          classArmId: armSilver.id,
          role: AssignmentRole.CO_TEACHER,
          status: AssignmentStatus.ACTIVE,
        },
      });

      // 10. Teacher 3 (Foreign: School B)
      const roleTeacherB = await prisma.role.create({
        data: { tenantId: tenantB.id, code: 'TEACHER', name: 'Teacher', isSystem: true },
      });
      userForeign = await prisma.user.create({
        data: {
          email: `foreign-${runId}@school.ng`,
          passwordHash: 'hash',
          firstName: 'Foreign',
          lastName: 'Teacher',
          platformRole: PlatformRole.USER,
          isActive: true,
          tenantMemberships: {
            create: {
              tenantId: tenantB.id,
              status: MembershipStatus.ACTIVE,
              roleAssignments: { create: { roleId: roleTeacherB.id } },
            },
          },
          schoolAccess: {
            create: { tenantId: tenantB.id, schoolId: schoolB1.id, status: 'ACTIVE' },
          },
        },
      });
      staffForeign = await prisma.staffProfile.create({
        data: {
          tenantId: tenantB.id,
          schoolId: schoolB1.id,
          userId: userForeign.id,
          staffNumber: `STF-FOR-${runId}`,
          firstName: 'Foreign',
          lastName: 'Teacher',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('1990-01-01'),
          joiningDate: new Date('2025-08-15'),
          email: userForeign.email,
          status: StaffStatus.ACTIVE,
          staffType: StaffType.TEACHING,
          primaryCampusId: campusB1.id,
        },
      });

      // 11. School Admin (School A)
      userAdmin = await prisma.user.create({
        data: {
          email: `admin-${runId}@school.ng`,
          passwordHash: 'hash',
          firstName: 'Principal',
          lastName: 'Bello',
          platformRole: PlatformRole.USER,
          isActive: true,
          tenantMemberships: {
            create: {
              tenantId: tenantA.id,
              status: MembershipStatus.ACTIVE,
              roleAssignments: { create: { roleId: roleAdminA.id } },
            },
          },
          schoolAccess: {
            create: { tenantId: tenantA.id, schoolId: schoolA1.id, status: 'ACTIVE' },
          },
        },
      });
      staffAdmin = await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          userId: userAdmin.id,
          staffNumber: `STF-ADM-${runId}`,
          firstName: 'Principal',
          lastName: 'Bello',
          gender: Gender.MALE,
          dateOfBirth: new Date('1975-03-10'),
          joiningDate: new Date('2024-01-01'),
          email: userAdmin.email,
          status: StaffStatus.ACTIVE,
          staffType: StaffType.ADMINISTRATIVE,
          primaryCampusId: campusA1.id,
        },
      });

      // 12. Students enrolled in JSS 1 Silver
      student1 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `STD-01-${runId}`,
          firstName: 'Emeka',
          lastName: 'Eze',
          gender: Gender.MALE,
          dateOfBirth: new Date('2014-04-12T00:00:00.000Z'),
          status: StudentStatus.ACTIVE,
        },
      });
      enroll1 = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentId: student1.id,
          academicYearId: academicYearA1.id,
          classId: classJSS1.id,
          classArmId: armSilver.id,
          campusId: campusA1.id,
          status: EnrollmentStatus.ACTIVE,
          enrollmentDate: new Date('2026-09-01'),
        },
      });

      student2 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `STD-02-${runId}`,
          firstName: 'Zainab',
          lastName: 'Aliyu',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('2014-08-25T00:00:00.000Z'),
          status: StudentStatus.ACTIVE,
        },
      });
      enroll2 = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentId: student2.id,
          academicYearId: academicYearA1.id,
          classId: classJSS1.id,
          classArmId: armSilver.id,
          campusId: campusA1.id,
          status: EnrollmentStatus.ACTIVE,
          enrollmentDate: new Date('2026-09-01'),
        },
      });

      // 13. Subject results for student1 (so comment generation has academic results)
      await prisma.subjectResult.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          enrollmentId: enroll1.id,
          subjectId: subjectMath.id,
          totalScore: 84.5,
          letterGrade: 'A1',
          remark: 'Distinction',
          status: ResultStatus.PUBLISHED,
        },
      });
      await prisma.subjectResult.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          enrollmentId: enroll1.id,
          subjectId: subjectScience.id,
          totalScore: 78.0,
          letterGrade: 'A1',
          remark: 'Distinction',
          status: ResultStatus.PUBLISHED,
        },
      });
    });

    // -----------------------------------------------------------
    // SECTION 1: REPORT CARD REMARKS WORKFLOW
    // -----------------------------------------------------------
    await test('Remarks Anti-IDOR: Foreign teacher is forbidden from accessing cohort comments', async () => {
      let threw = false;
      try {
        await individualizedCommentsService.getCohortComments(userForeign.id, {
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          classId: classJSS1.id,
          classArmId: armSilver.id,
        });
      } catch (err) {
        threw = true;
        assert.match(err.message, /organization|authorization/i);
      }
      assert.strictEqual(threw, true, 'Foreign teacher must be rejected');
    });

    await test('Remarks Anti-IDOR: Primary teacher forbidden for unassigned class', async () => {
      let threw = false;
      try {
        await individualizedCommentsService.getCohortComments(userPrimary.id, {
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          classId: classJSS2.id, // JSS2 is unassigned
        });
      } catch (err) {
        threw = true;
        assert.strictEqual(err.response?.code, 'TEACHER_NOT_ASSIGNED');
      }
      assert.strictEqual(threw, true, 'Unassigned class access must be rejected');
    });

    await test('Remarks: Primary teacher can generate individualized draft comments', async () => {
      const generated = await individualizedCommentsService.generateComments(userPrimary.id, {
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: termA1.id,
        classId: classJSS1.id,
        classArmId: armSilver.id,
      });

      assert.ok(Array.isArray(generated), 'Generated comments must be an array');
      assert.ok(generated.length > 0, 'Should generate at least 1 comment');
      const student1Comment = generated.find((c) => c.studentId === student1.id);
      assert.ok(student1Comment, 'Comment for student1 should be generated');
      assert.strictEqual(student1Comment.status, ReportCardCommentStatus.DRAFT);
      assert.ok(student1Comment.commentText.length >= 10, 'Comment text must be >= 10 chars');
    });

    await test('Remarks: Co-Teacher can save manual DRAFT remark', async () => {
      const saved = await individualizedCommentsService.createOrUpsertComment(userCoTeacher.id, {
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: termA1.id,
        classId: classJSS1.id,
        classArmId: armSilver.id,
        studentId: student2.id,
        commentText: 'Consistently demonstrates diligence, active class participation, and steady improvement.',
        recommendation: 'Maintain reading consistency.',
        status: ReportCardCommentStatus.DRAFT,
      });

      assert.ok(saved);
      assert.strictEqual(saved.studentId, student2.id);
      assert.strictEqual(saved.status, ReportCardCommentStatus.DRAFT);
    });

    await test('Remarks Gating: Co-Teacher cannot submit comment directly (PRIMARY_TEACHER_REQUIRED)', async () => {
      let threw = false;
      try {
        await individualizedCommentsService.createOrUpsertComment(userCoTeacher.id, {
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          classId: classJSS1.id,
          classArmId: armSilver.id,
          studentId: student2.id,
          commentText: 'Consistently demonstrates diligence and active class participation.',
          status: ReportCardCommentStatus.SUBMITTED,
        });
      } catch (err) {
        threw = true;
        assert.strictEqual(err.response?.code, 'PRIMARY_TEACHER_REQUIRED');
      }
      assert.strictEqual(threw, true, 'Co-teacher submission must throw PRIMARY_TEACHER_REQUIRED');
    });

    await test('Remarks Gating: Co-Teacher cannot submit cohort comments (PRIMARY_TEACHER_REQUIRED)', async () => {
      let threw = false;
      try {
        await individualizedCommentsService.submitCohortComments(userCoTeacher.id, {
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          classId: classJSS1.id,
          classArmId: armSilver.id,
        });
      } catch (err) {
        threw = true;
        assert.strictEqual(err.response?.code, 'PRIMARY_TEACHER_REQUIRED');
      }
      assert.strictEqual(threw, true, 'Co-teacher cohort submit must throw PRIMARY_TEACHER_REQUIRED');
    });

    await test('Remarks: Primary teacher can submit cohort remarks for approval', async () => {
      const result = await individualizedCommentsService.submitCohortComments(userPrimary.id, {
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: termA1.id,
        classId: classJSS1.id,
        classArmId: armSilver.id,
      });

      assert.ok(result);
      assert.ok(result.count > 0, 'Must have submitted at least 1 comment');

      // Verify records are now in SUBMITTED state
      const comments = await individualizedCommentsService.getCohortComments(userPrimary.id, {
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: termA1.id,
        classId: classJSS1.id,
        classArmId: armSilver.id,
      });

      const student1Comment = comments.find((c) => c.studentId === student1.id);
      assert.strictEqual(student1Comment.status, ReportCardCommentStatus.SUBMITTED);
    });

    await test('Remarks Approval & Immutability: Admin approves, then teacher cannot edit (COMMENT_LOCKED)', async () => {
      const student1CommentBefore = await prisma.studentReportCardComment.findFirst({
        where: { studentId: student1.id },
      });

      // Admin approves comment
      const approved = await individualizedCommentsService.approveComment(
        userAdmin.id,
        student1CommentBefore.id,
        schoolA1.id
      );
      assert.strictEqual(approved.status, ReportCardCommentStatus.APPROVED);

      // Primary teacher attempts to modify approved comment
      let threw = false;
      try {
        await individualizedCommentsService.updateComment(
          userPrimary.id,
          student1CommentBefore.id,
          schoolA1.id,
          { commentText: 'Attempting unauthorized modification of locked remark.' }
        );
      } catch (err) {
        threw = true;
        assert.strictEqual(err.response?.code, 'COMMENT_LOCKED');
      }
      assert.strictEqual(threw, true, 'Teacher must be forbidden from modifying approved comment');
    });

    // -----------------------------------------------------------
    // SECTION 2: CBT ASSESSMENT STUDIO WORKFLOW
    // -----------------------------------------------------------
    let createdExamId;

    await test('CBT: Assigned teacher can create draft assessment', async () => {
      const exam = await cbtExamService.createDraftExam(userPrimary.id, {
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: termA1.id,
        subjectId: subjectMath.id,
        classId: classJSS1.id,
        classArmId: armSilver.id,
        assessmentComponentId: assessmentCompTest1.id,
        title: 'JSS 1 Mathematics Mid-Term Test',
        instructions: 'Answer all questions. Each carries equal marks.',
        durationMinutes: 45,
        totalMarks: 30,
        passMarks: 15,
        startDateTime: new Date('2026-10-15T09:00:00Z').toISOString(),
        endDateTime: new Date('2026-10-15T12:00:00Z').toISOString(),
        randomizeQuestions: true,
        randomizeOptions: true,
      });

      assert.ok(exam);
      assert.strictEqual(exam.title, 'JSS 1 Mathematics Mid-Term Test');
      assert.strictEqual(exam.status, CBTExamStatus.DRAFT);
      createdExamId = exam.id;
    });

    await test('CBT: Teacher can author and sync questions and options', async () => {
      const synced = await cbtQuestionService.syncQuestions(userPrimary.id, createdExamId, {
        schoolId: schoolA1.id,
        questions: [
          {
            questionType: CBTQuestionType.SINGLE_CHOICE,
            questionText: 'What is the sum of angles in a triangle?',
            points: 15,
            orderIndex: 1,
            options: [
              { content: '90 degrees', isCorrect: false, orderIndex: 1 },
              { content: '180 degrees', isCorrect: true, orderIndex: 2 },
              { content: '270 degrees', isCorrect: false, orderIndex: 3 },
              { content: '360 degrees', isCorrect: false, orderIndex: 4 },
            ],
          },
          {
            questionType: CBTQuestionType.SINGLE_CHOICE,
            questionText: 'Which of the following is a prime number?',
            points: 15,
            orderIndex: 2,
            options: [
              { content: '4', isCorrect: false, orderIndex: 1 },
              { content: '6', isCorrect: false, orderIndex: 2 },
              { content: '7', isCorrect: true, orderIndex: 3 },
              { content: '9', isCorrect: false, orderIndex: 4 },
            ],
          },
        ],
      });

      assert.ok(synced);
      assert.strictEqual(synced.questions.length, 2);
      assert.strictEqual(synced.questions[0].options.length, 4);
    });

    await test('CBT: Teacher submits assessment for approval -> PENDING_APPROVAL', async () => {
      const submitted = await cbtApprovalService.submitForApproval(
        userPrimary.id,
        schoolA1.id,
        createdExamId,
        { schoolId: schoolA1.id, submissionNotes: 'Draft questions verified and ready for review.' }
      );

      assert.ok(submitted);
      assert.strictEqual(submitted.status, CBTExamStatus.PENDING_APPROVAL);
    });

    await test('CBT Immutability: Question modifications locked during PENDING_APPROVAL', async () => {
      let threw = false;
      try {
        await cbtQuestionService.syncQuestions(userPrimary.id, createdExamId, {
          schoolId: schoolA1.id,
          questions: [
            {
              questionType: CBTQuestionType.SINGLE_CHOICE,
              questionText: 'Unauthorized modification attempt.',
              points: 10,
              options: [
                { content: 'A', isCorrect: true },
                { content: 'B', isCorrect: false },
              ],
            },
          ],
        });
      } catch (err) {
        threw = true;
        assert.strictEqual(err.response?.code, 'CANNOT_EDIT_SUBMITTED_EXAM');
      }
      assert.strictEqual(threw, true, 'Editing pending exam must throw CANNOT_EDIT_SUBMITTED_EXAM');
    });

    await test('CBT Approval: School Admin approves exam -> APPROVED', async () => {
      const approved = await cbtApprovalService.approveExam(
        userAdmin.id,
        schoolA1.id,
        createdExamId,
        { schoolId: schoolA1.id, reviewNotes: 'Exam structure meets curriculum standards.' }
      );

      assert.ok(approved);
      assert.strictEqual(approved.status, CBTExamStatus.APPROVED);
    });

    await test('CBT Publication: Publishing exam transitions status to PUBLISHED', async () => {
      const published = await cbtPublicationService.publishExam(
        userAdmin.id,
        schoolA1.id,
        createdExamId
      );

      assert.ok(published);
      assert.strictEqual(published.status, CBTExamStatus.PUBLISHED);
    });

    await test('CBT Lifecycle: Closing exam transitions status to CLOSED', async () => {
      const closed = await cbtExamService.closeExam(
        userPrimary.id,
        schoolA1.id,
        createdExamId,
        { reason: 'Examination period completed' }
      );

      assert.ok(closed);
      assert.strictEqual(closed.status, CBTExamStatus.CLOSED);
    });

    await test('CBT Gradebook Sync: Syncing concluded exam to gradebook updates sync flag', async () => {
      const syncResult = await cbtExamService.syncGradebook(
        userPrimary.id,
        schoolA1.id,
        createdExamId
      );

      assert.ok(syncResult);
      assert.ok(['SYNC_PENDING', 'FULLY_SYNCED', 'SYNC_PARTIAL'].includes(syncResult.status));
    });

    console.log(`\nAll ${passed} / ${total} Stage 5C Backend Integrity Tests PASSED successfully!`);
  } catch (err) {
    console.error(`\nTest suite failure:`, err);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runTeacherStage5cTests();
