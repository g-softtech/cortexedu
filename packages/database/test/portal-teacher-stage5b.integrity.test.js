/**
 * SchoolOS v2 — Teacher Portal Stage 5B Integrity Test Suite
 *
 * Verifies all 3 Stage 5B functional areas:
 *  1. Classes & Cohorts (assigned cohorts, student roster exploration, Anti-IDOR)
 *  2. Daily Attendance (draft roll call, excuse validation, PRIMARY_TEACHER_REQUIRED finalization gate, locked registers)
 *  3. Gradebook (Continuous Assessment score matrix, draft saving, PRIMARY_TEACHER_REQUIRED submission gate, score validation, locked submissions)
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
  AttendanceStatus,
  AttendanceRegisterStatus,
  AttendanceExcusedPolicy,
  StaffStatus,
  StaffType,
  AssignmentRole,
  AssignmentStatus,
  WorkflowStatus,
  Prisma,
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

async function runTeacherStage5bTests() {
  console.log(`Starting Teacher Portal Stage 5B Backend Integrity Tests on target: ${targetDb}...\n`);

  // Dynamically import compiled services from @schoolos/api
  const portalAccessPath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/portal/services/portal-access.service.js')
  ).href;
  const portalAccessModule = await import(portalAccessPath);
  const portalAccessService = new portalAccessModule.PortalAccessService();

  const portalAccessDtoPath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/portal/dto/portal-access.dto.js')
  ).href;
  const portalAccessDtoModule = await import(portalAccessDtoPath);
  const isValidGregorianDate = portalAccessDtoModule.isValidGregorianDate;

  const attendanceRepoPath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/attendance/repositories/attendance.repository.js')
  ).href;
  const attendanceRepoModule = await import(attendanceRepoPath);
  const attendanceRepo = new attendanceRepoModule.AttendanceRepository();

  const attendanceRosterPath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/attendance/services/attendance-roster.service.js')
  ).href;
  const attendanceRosterModule = await import(attendanceRosterPath);
  const attendanceRoster = new attendanceRosterModule.AttendanceRosterService();

  const attendanceAnalyticsPath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/attendance/services/attendance-analytics.service.js')
  ).href;
  const attendanceAnalyticsModule = await import(attendanceAnalyticsPath);
  const attendanceAnalytics = new attendanceAnalyticsModule.AttendanceAnalyticsService(attendanceRepo, attendanceRoster);

  const attendanceServicePath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/attendance/services/attendance.service.js')
  ).href;
  const attendanceServiceModule = await import(attendanceServicePath);
  const attendanceService = new attendanceServiceModule.AttendanceService(attendanceRepo, attendanceRoster, attendanceAnalytics);

  const teacherGradebookRepoPath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/teacher-gradebook/repositories/teacher-gradebook.repository.js')
  ).href;
  const teacherGradebookRepoModule = await import(teacherGradebookRepoPath);
  const teacherGradebookRepo = new teacherGradebookRepoModule.TeacherGradebookRepository();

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

  const teacherGradebookPath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/teacher-gradebook/services/teacher-gradebook.service.js')
  ).href;
  const teacherGradebookModule = await import(teacherGradebookPath);
  const teacherGradebookService = new teacherGradebookModule.TeacherGradebookService(teacherGradebookRepo, resultsEngine);

  const runId = Date.now();
  const testTenantA_Slug = `teacher-s5b-org-a-${runId}`;
  const testTenantB_Slug = `teacher-s5b-org-b-${runId}`;

  let tenantA, tenantB;
  let schoolA1, schoolB1, campusA1;
  let academicYearA1, termA1;
  let classJSS1, classJSS2;
  let armSilver, armGold;
  let subjectMath, subjectScience;
  let gradingScaleA1, assessmentTypeCA, assessmentCompTest1, assessmentCompExam;

  let roleTeacherA, roleTeacherB;
  let userPrimary, staffPrimary;
  let userCoTeacher, staffCoTeacher;
  let userAssistant, staffAssistant;
  let userForeign, staffForeign;
  let student1, student2, student3;
  let enroll1, enroll2, enroll3;

  try {
    // -----------------------------------------------------------
    // FIXTURE SETUP
    // -----------------------------------------------------------
    await test('Setup isolated multi-tenant and academic fixtures for Stage 5B', async () => {
      // 1. Tenants
      tenantA = await prisma.tenant.create({
        data: { name: `Tenant A Stage 5B ${runId}`, slug: testTenantA_Slug, status: TenantStatus.ACTIVE },
      });
      tenantB = await prisma.tenant.create({
        data: { name: `Tenant B Stage 5B ${runId}`, slug: testTenantB_Slug, status: TenantStatus.ACTIVE },
      });

      // 2. Schools
      schoolA1 = await prisma.school.create({
        data: { tenantId: tenantA.id, name: `School A1 ${runId}`, code: `SCH-A1-${runId}`, status: SchoolStatus.ACTIVE },
      });
      schoolB1 = await prisma.school.create({
        data: { tenantId: tenantB.id, name: `School B1 ${runId}`, code: `SCH-B1-${runId}`, status: SchoolStatus.ACTIVE },
      });

      // 3. Campuses
      campusA1 = await prisma.campus.create({
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, name: 'Main Campus', code: 'MAIN' },
      });
      const campusB1 = await prisma.campus.create({
        data: { tenantId: tenantB.id, schoolId: schoolB1.id, name: 'Campus B', code: 'CAMP-B' },
      });

      // 4. Academic Session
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
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, classId: classJSS1.id, campusId: campusA1.id, name: 'Silver', code: 'SLV', status: 'ACTIVE' },
      });
      armGold = await prisma.classArm.create({
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, classId: classJSS1.id, campusId: campusA1.id, name: 'Gold', code: 'GLD', status: 'ACTIVE' },
      });

      // 6. Subjects
      subjectMath = await prisma.subject.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'Mathematics',
          normalizedName: `mathematics-${runId}`,
          code: `MTH-${runId}`,
          normalizedCode: `MTH-${runId}`,
          status: 'ACTIVE',
        },
      });
      subjectScience = await prisma.subject.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'Basic Science',
          normalizedName: `basic-science-${runId}`,
          code: `BSC-${runId}`,
          normalizedCode: `BSC-${runId}`,
          status: 'ACTIVE',
        },
      });

      // 7. Attendance School Policy
      await prisma.attendanceSchoolPolicy.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          excusedPolicy: AttendanceExcusedPolicy.EXCLUDE_FROM_DENOMINATOR,
        },
      });

      // 8. Grading Scale & Assessment Components
      gradingScaleA1 = await prisma.gradingScale.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'Standard Secondary Scale',
          code: `SCALE-${runId}`,
          isDefault: true,
          boundaries: {
            create: [
              { minScore: 70, maxScore: 100, letterGrade: 'A', gradePoint: 5.0, remark: 'Excellent' },
              { minScore: 60, maxScore: 69.99, letterGrade: 'B', gradePoint: 4.0, remark: 'Very Good' },
              { minScore: 50, maxScore: 59.99, letterGrade: 'C', gradePoint: 3.0, remark: 'Good' },
              { minScore: 0, maxScore: 49.99, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
            ],
          },
        },
      });

      await prisma.academicGradingConfig.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          gradingScaleId: gradingScaleA1.id,
        },
      });

      assessmentTypeCA = await prisma.assessmentType.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'Continuous Assessment',
          code: `CA_${runId}`,
        },
      });

      const assessmentTypeExam = await prisma.assessmentType.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'Examination',
          code: `EXAM_${runId}`,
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
          title: 'Test 1',
          weight: 40,
          maxScore: 40,
          sequenceOrder: 1,
        },
      });

      assessmentCompExam = await prisma.assessmentComponent.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          assessmentTypeId: assessmentTypeExam.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          classId: classJSS1.id,
          classArmId: armSilver.id,
          subjectId: subjectMath.id,
          title: 'Examination',
          weight: 60,
          maxScore: 60,
          sequenceOrder: 2,
        },
      });

      // 9. Roles
      roleTeacherA = await prisma.role.create({
        data: { tenantId: tenantA.id, code: 'TEACHER', name: 'Teacher', isSystem: true },
      });
      roleTeacherB = await prisma.role.create({
        data: { tenantId: tenantB.id, code: 'TEACHER', name: 'Teacher', isSystem: true },
      });

      // 10. Staff Users & Assignments
      // Teacher 1: PRIMARY for JSS 1 Silver Mathematics
      userPrimary = await prisma.user.create({
        data: {
          email: `teacher.primary.${runId}@schoolos.test`,
          passwordHash: 'hash',
          firstName: 'John',
          lastName: 'Primary',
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
          firstName: 'John',
          lastName: 'Primary',
          gender: Gender.MALE,
          dateOfBirth: new Date('1985-01-01'),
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
          academicYearId: academicYearA1.id,
          staffProfileId: staffPrimary.id,
          classId: classJSS1.id,
          classArmId: armSilver.id,
          subjectId: subjectMath.id,
          role: AssignmentRole.PRIMARY,
          status: AssignmentStatus.ACTIVE,
        },
      });

      // Teacher 2: CO_TEACHER for JSS 1 Silver Mathematics
      userCoTeacher = await prisma.user.create({
        data: {
          email: `teacher.coteacher.${runId}@schoolos.test`,
          passwordHash: 'hash',
          firstName: 'Jane',
          lastName: 'CoTeacher',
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
          staffNumber: `STF-CO-${runId}`,
          firstName: 'Jane',
          lastName: 'CoTeacher',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('1988-03-20'),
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
          academicYearId: academicYearA1.id,
          staffProfileId: staffCoTeacher.id,
          classId: classJSS1.id,
          classArmId: armSilver.id,
          subjectId: subjectMath.id,
          role: AssignmentRole.CO_TEACHER,
          status: AssignmentStatus.ACTIVE,
        },
      });

      // Teacher 3: ASSISTANT for JSS 1 Silver Mathematics
      userAssistant = await prisma.user.create({
        data: {
          email: `teacher.assistant.${runId}@schoolos.test`,
          passwordHash: 'hash',
          firstName: 'Bob',
          lastName: 'Assistant',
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
      staffAssistant = await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          userId: userAssistant.id,
          staffNumber: `STF-AST-${runId}`,
          firstName: 'Bob',
          lastName: 'Assistant',
          gender: Gender.MALE,
          dateOfBirth: new Date('1990-07-12'),
          joiningDate: new Date('2025-08-15'),
          email: userAssistant.email,
          status: StaffStatus.ACTIVE,
          staffType: StaffType.TEACHING,
          primaryCampusId: campusA1.id,
        },
      });
      await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          staffProfileId: staffAssistant.id,
          classId: classJSS1.id,
          classArmId: armSilver.id,
          subjectId: subjectMath.id,
          role: AssignmentRole.ASSISTANT,
          status: AssignmentStatus.ACTIVE,
        },
      });

      // Teacher 4: Foreign Teacher in School B
      userForeign = await prisma.user.create({
        data: {
          email: `teacher.foreign.${runId}@schoolos.test`,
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
          gender: Gender.MALE,
          dateOfBirth: new Date('1982-11-05'),
          joiningDate: new Date('2025-08-15'),
          email: userForeign.email,
          status: StaffStatus.ACTIVE,
          staffType: StaffType.TEACHING,
          primaryCampusId: campusB1.id,
        },
      });

      // 11. Students & Active Enrollments in JSS 1 Silver
      student1 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `STU-001-${runId}`,
          firstName: 'Ada',
          lastName: 'Okonkwo',
          gender: Gender.FEMALE,
          admissionDate: new Date('2026-09-01'),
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
          studentNumber: `STU-002-${runId}`,
          firstName: 'Emeka',
          lastName: 'Adeyemi',
          gender: Gender.MALE,
          admissionDate: new Date('2026-09-01'),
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

      student3 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `STU-003-${runId}`,
          firstName: 'Fatima',
          lastName: 'Bello',
          gender: Gender.FEMALE,
          admissionDate: new Date('2026-09-01'),
          status: StudentStatus.ACTIVE,
        },
      });
      enroll3 = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentId: student3.id,
          academicYearId: academicYearA1.id,
          classId: classJSS1.id,
          classArmId: armSilver.id,
          campusId: campusA1.id,
          status: EnrollmentStatus.ACTIVE,
          enrollmentDate: new Date('2026-09-01'),
        },
      });
    });

    // -----------------------------------------------------------
    // PART 1: CLASSES & COHORTS ROSTER EXPLORATION
    // -----------------------------------------------------------
    await test('Test 1: getTeacherCohorts returns assigned cohorts with enrolled student counts and subjects', async () => {
      const res = await portalAccessService.getTeacherCohorts(userPrimary.id, schoolA1.id);
      assert.strictEqual(res.cohorts.length, 1);
      const cohort = res.cohorts[0];
      assert.strictEqual(cohort.classId, classJSS1.id);
      assert.strictEqual(cohort.classArmId, armSilver.id);
      assert.strictEqual(cohort.enrolledStudents, 3);
      assert.strictEqual(cohort.subjects.length, 1);
      assert.strictEqual(cohort.subjects[0].subjectId, subjectMath.id);
      assert.strictEqual(cohort.subjects[0].role, 'PRIMARY');
    });

    await test('Test 2: getTeacherCohortRoster returns active enrolled students with student numbers, names, gender', async () => {
      const roster = await portalAccessService.getTeacherCohortRoster(
        userPrimary.id,
        classJSS1.id,
        armSilver.id,
        schoolA1.id
      );
      assert.strictEqual(roster.cohort.classId, classJSS1.id);
      assert.strictEqual(roster.cohort.myRole, 'PRIMARY');
      assert.strictEqual(roster.students.length, 3);

      const studentNumbers = roster.students.map((s) => s.studentNumber).sort();
      assert.deepStrictEqual(studentNumbers, [
        `STU-001-${runId}`,
        `STU-002-${runId}`,
        `STU-003-${runId}`,
      ]);
    });

    await test('Test 3: Anti-IDOR: Teacher 1 attempting to query roster for unassigned Class JSS 2 is rejected (403)', async () => {
      await assert.rejects(
        async () => {
          await portalAccessService.getTeacherCohortRoster(
            userPrimary.id,
            classJSS2.id,
            undefined,
            schoolA1.id
          );
        },
        (err) => {
          assert.strictEqual(err.status, 403);
          assert(err.response?.code === 'UNAUTHORIZED_COHORT_ACCESS');
          return true;
        }
      );
    });

    await test('Test 4: Anti-IDOR: Foreign teacher from School B attempting to query School A cohort roster is rejected (403)', async () => {
      await assert.rejects(
        async () => {
          await portalAccessService.getTeacherCohortRoster(
            userForeign.id,
            classJSS1.id,
            armSilver.id,
            schoolA1.id
          );
        },
        (err) => {
          assert.strictEqual(err.status, 403);
          return true;
        }
      );
    });

    // -----------------------------------------------------------
    // PART 2: DAILY ATTENDANCE & PRIMARY_TEACHER_REQUIRED GATE
    // -----------------------------------------------------------
    const testDate = '2026-10-15';
    let createdRegisterId;

    await test('Test 5: Attendance draft saving: Co-teacher (Teacher 2) can save draft attendance via bulkSaveRegister', async () => {
      const reg = await attendanceService.bulkSaveRegister(userCoTeacher.id, {
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: termA1.id,
        classId: classJSS1.id,
        classArmId: armSilver.id,
        date: testDate,
        status: AttendanceRegisterStatus.DRAFT,
        records: [
          { studentId: student1.id, enrollmentId: enroll1.id, status: AttendanceStatus.PRESENT },
          { studentId: student2.id, enrollmentId: enroll2.id, status: AttendanceStatus.LATE },
          { studentId: student3.id, enrollmentId: enroll3.id, status: AttendanceStatus.EXCUSED, excuseReason: 'Medical appointment' },
        ],
      });

      assert(reg);
      assert.strictEqual(reg.status, AttendanceRegisterStatus.DRAFT);
      assert.strictEqual(reg.isFinalized, false);
      assert.strictEqual(reg.records.length, 3);
      createdRegisterId = reg.id;
    });

    await test('Test 6: Attendance finalization: Co-teacher (Teacher 2) is strictly REJECTED with PRIMARY_TEACHER_REQUIRED (403)', async () => {
      await assert.rejects(
        async () => {
          await attendanceService.finalizeRegister(userCoTeacher.id, schoolA1.id, createdRegisterId);
        },
        (err) => {
          assert.strictEqual(err.status, 403);
          assert.strictEqual(err.response?.code, 'PRIMARY_TEACHER_REQUIRED');
          return true;
        }
      );
    });

    await test('Test 7: Attendance finalization: Assistant (Teacher 3) is strictly REJECTED with PRIMARY_TEACHER_REQUIRED (403)', async () => {
      await assert.rejects(
        async () => {
          await attendanceService.finalizeRegister(userAssistant.id, schoolA1.id, createdRegisterId);
        },
        (err) => {
          assert.strictEqual(err.status, 403);
          assert.strictEqual(err.response?.code, 'PRIMARY_TEACHER_REQUIRED');
          return true;
        }
      );
    });

    await test('Test 8: Attendance finalization: Primary teacher (Teacher 1) successfully finalizes register', async () => {
      const finalized = await attendanceService.finalizeRegister(userPrimary.id, schoolA1.id, createdRegisterId);
      assert.strictEqual(finalized.isFinalized, true);
      assert.strictEqual(finalized.status, AttendanceRegisterStatus.FINALIZED);
      assert(finalized.finalizedAt !== null);
      assert.strictEqual(finalized.finalizedByUserId, userPrimary.id);
    });

    await test('Test 9: Locked register mutation: Attempting to modify a finalized register is rejected with REGISTER_LOCKED (409)', async () => {
      await assert.rejects(
        async () => {
          await attendanceService.bulkSaveRegister(userPrimary.id, {
            schoolId: schoolA1.id,
            academicYearId: academicYearA1.id,
            termId: termA1.id,
            classId: classJSS1.id,
            classArmId: armSilver.id,
            date: testDate,
            records: [
              { studentId: student1.id, enrollmentId: enroll1.id, status: AttendanceStatus.ABSENT },
            ],
          });
        },
        (err) => {
          assert.strictEqual(err.status, 409);
          assert.strictEqual(err.response?.code, 'REGISTER_LOCKED');
          return true;
        }
      );
    });

    await test('Test 10: Excuse reason validation: Student marked EXCUSED without excuse reason is rejected by check constraint', async () => {
      const date2 = '2026-10-16';
      await assert.rejects(
        async () => {
          await attendanceService.bulkSaveRegister(userPrimary.id, {
            schoolId: schoolA1.id,
            academicYearId: academicYearA1.id,
            termId: termA1.id,
            classId: classJSS1.id,
            classArmId: armSilver.id,
            date: date2,
            records: [
              { studentId: student1.id, enrollmentId: enroll1.id, status: AttendanceStatus.EXCUSED, excuseReason: null },
            ],
          });
        },
        (err) => {
          return true; // DB check constraint rejects NULL or too short excuse reason
        }
      );
    });

    await test('Test 11: Date normalization & strict Gregorian calendar-date validation', async () => {
      const normalized = attendanceRoster.normalizeDate('2026-11-20');
      assert.strictEqual(normalized.getUTCFullYear(), 2026);
      assert.strictEqual(normalized.getUTCMonth(), 10); // 0-indexed November is 10
      assert.strictEqual(normalized.getUTCDate(), 20);
      assert.strictEqual(normalized.toISOString().split('T')[0], '2026-11-20');

      // Strict Gregorian calendar validity checks
      assert.strictEqual(isValidGregorianDate('2026-11-20'), true);
      assert.strictEqual(isValidGregorianDate('2024-02-29'), true); // leap year
      assert.strictEqual(isValidGregorianDate('2026-02-29'), false); // non-leap year
      assert.strictEqual(isValidGregorianDate('2026-02-31'), false);
      assert.strictEqual(isValidGregorianDate('2026-04-31'), false);
      assert.strictEqual(isValidGregorianDate('2026-13-01'), false);
      assert.strictEqual(isValidGregorianDate('2026-00-10'), false);
      assert.strictEqual(isValidGregorianDate('20-11-2026'), false);

      // Verify getTeacherDashboard & getTeacherCohorts reject invalid dates with BadRequestException (400)
      for (const inv of ['2026-02-29', '2026-02-31', '2026-04-31', '2026-13-01', '2026-00-10', '20-11-2026']) {
        await assert.rejects(
          async () => {
            await portalAccessService.getTeacherDashboard(userPrimary.id, schoolA1.id, inv);
          },
          (err) => err.status === 400
        );
        await assert.rejects(
          async () => {
            await portalAccessService.getTeacherCohorts(userPrimary.id, schoolA1.id, inv);
          },
          (err) => err.status === 400
        );
      }

      // Valid dates accepted
      const dash = await portalAccessService.getTeacherDashboard(userPrimary.id, schoolA1.id, '2026-11-20');
      assert.strictEqual(dash.metrics.rollCallStatus.date, '2026-11-20');

      const cohorts = await portalAccessService.getTeacherCohorts(userPrimary.id, schoolA1.id, '2026-11-20');
      assert.strictEqual(cohorts.operationalDate, '2026-11-20');
    });

    // -----------------------------------------------------------
    // PART 3: GRADEBOOK & PRIMARY_TEACHER_REQUIRED GATE
    // -----------------------------------------------------------
    await test('Test 12: Gradebook context options: getContextOptions returns scoped classes and subjects for teacher', async () => {
      const options = await teacherGradebookService.getContextOptions(userPrimary.id, schoolA1.id);
      assert.strictEqual(options.isAdmin, false);
      assert.strictEqual(options.classes.length, 1);
      assert.strictEqual(options.classes[0].id, classJSS1.id);
      assert.strictEqual(options.subjects.length, 1);
      assert.strictEqual(options.subjects[0].id, subjectMath.id);
    });

    await test('Test 13: Gradebook score draft saving: Both Primary and Co-teacher can save draft scores', async () => {
      // Co-teacher saves draft
      const draftRes = await teacherGradebookService.saveDraft(userCoTeacher.id, {
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: termA1.id,
        classId: classJSS1.id,
        classArmId: armSilver.id,
        subjectId: subjectMath.id,
        scores: [
          {
            studentId: student1.id,
            assessmentComponentId: assessmentCompTest1.id,
            score: 32,
            isAbsent: false,
            isExempt: false,
          },
          {
            studentId: student1.id,
            assessmentComponentId: assessmentCompExam.id,
            score: 50,
            isAbsent: false,
            isExempt: false,
          },
          {
            studentId: student2.id,
            assessmentComponentId: assessmentCompTest1.id,
            score: 28,
            isAbsent: false,
            isExempt: false,
          },
          {
            studentId: student2.id,
            assessmentComponentId: assessmentCompExam.id,
            score: 44,
            isAbsent: false,
            isExempt: false,
          },
        ],
      });

      assert(draftRes);
      assert.strictEqual(draftRes.success, true);
      assert.strictEqual(draftRes.scores.length, 4);

      // Verify matrix reads saved scores
      const matrix = await teacherGradebookService.getMatrix(userPrimary.id, {
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: termA1.id,
        classId: classJSS1.id,
        classArmId: armSilver.id,
        subjectId: subjectMath.id,
      });

      assert.strictEqual(matrix.permissions.isPrimaryTeacher, true);
      assert.strictEqual(matrix.students.length, 3);
      const row1 = matrix.students.find((r) => r.studentId === student1.id);
      assert.strictEqual(row1.scores[assessmentCompTest1.id].score, 32);
      assert.strictEqual(row1.scores[assessmentCompExam.id].score, 50);
      assert.strictEqual(row1.totalScore, 82);
      assert.strictEqual(row1.letterGrade, 'A');
    });

    await test('Test 14: Gradebook submission: Co-teacher (Teacher 2) is strictly REJECTED with PRIMARY_TEACHER_REQUIRED (403)', async () => {
      await assert.rejects(
        async () => {
          await teacherGradebookService.submitGradebook(userCoTeacher.id, {
            schoolId: schoolA1.id,
            academicYearId: academicYearA1.id,
            termId: termA1.id,
            classId: classJSS1.id,
            classArmId: armSilver.id,
            subjectId: subjectMath.id,
          });
        },
        (err) => {
          assert.strictEqual(err.status, 403);
          assert.strictEqual(err.response?.code, 'PRIMARY_TEACHER_REQUIRED');
          return true;
        }
      );
    });

    await test('Test 15: Gradebook submission: Assistant (Teacher 3) is strictly REJECTED with PRIMARY_TEACHER_REQUIRED (403)', async () => {
      await assert.rejects(
        async () => {
          await teacherGradebookService.submitGradebook(userAssistant.id, {
            schoolId: schoolA1.id,
            academicYearId: academicYearA1.id,
            termId: termA1.id,
            classId: classJSS1.id,
            classArmId: armSilver.id,
            subjectId: subjectMath.id,
          });
        },
        (err) => {
          assert.strictEqual(err.status, 403);
          assert.strictEqual(err.response?.code, 'PRIMARY_TEACHER_REQUIRED');
          return true;
        }
      );
    });

    await test('Test 16: Gradebook score bounds validation: Score exceeding maxScore is rejected', async () => {
      await assert.rejects(
        async () => {
          await teacherGradebookService.saveDraft(userPrimary.id, {
            schoolId: schoolA1.id,
            academicYearId: academicYearA1.id,
            termId: termA1.id,
            classId: classJSS1.id,
            classArmId: armSilver.id,
            subjectId: subjectMath.id,
            scores: [
              {
                studentId: student1.id,
                assessmentComponentId: assessmentCompTest1.id,
                score: 999, // Max is 40
                isAbsent: false,
                isExempt: false,
              },
            ],
          });
        },
        (err) => {
          assert.strictEqual(err.status, 400);
          assert.strictEqual(err.response?.code, 'SCORE_OUT_OF_RANGE');
          return true;
        }
      );
    });

    await test('Test 17: Gradebook submission: Primary teacher (Teacher 1) successfully submits gradebook', async () => {
      // First ensure all students have scores entered
      await teacherGradebookService.saveDraft(userPrimary.id, {
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: termA1.id,
        classId: classJSS1.id,
        classArmId: armSilver.id,
        subjectId: subjectMath.id,
        scores: [
          {
            studentId: student3.id,
            assessmentComponentId: assessmentCompTest1.id,
            score: 35,
            isAbsent: false,
            isExempt: false,
          },
          {
            studentId: student3.id,
            assessmentComponentId: assessmentCompExam.id,
            score: 52,
            isAbsent: false,
            isExempt: false,
          },
        ],
      });

      const submission = await teacherGradebookService.submitGradebook(userPrimary.id, {
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: termA1.id,
        classId: classJSS1.id,
        classArmId: armSilver.id,
        subjectId: subjectMath.id,
      });

      assert(submission);
      assert.strictEqual(submission.success, true);
      assert.strictEqual(submission.status, WorkflowStatus.SUBMITTED);
      assert(submission.submissionId !== null);
    });

    await test('Test 18: Locked gradebook mutation: Attempting to edit scores after submission is rejected with GRADEBOOK_LOCKED (409)', async () => {
      await assert.rejects(
        async () => {
          await teacherGradebookService.saveDraft(userPrimary.id, {
            schoolId: schoolA1.id,
            academicYearId: academicYearA1.id,
            termId: termA1.id,
            classId: classJSS1.id,
            classArmId: armSilver.id,
            subjectId: subjectMath.id,
            scores: [
              {
                studentId: student1.id,
                assessmentComponentId: assessmentCompTest1.id,
                score: 30,
                isAbsent: false,
                isExempt: false,
              },
            ],
          });
        },
        (err) => {
          assert.strictEqual(err.status, 409);
          assert.strictEqual(err.response?.code, 'GRADEBOOK_LOCKED');
          return true;
        }
      );
    });

    await test('Test 19: Anti-IDOR: Teacher 1 attempting to enter scores for unassigned class is rejected (403)', async () => {
      await assert.rejects(
        async () => {
          await teacherGradebookService.saveDraft(userPrimary.id, {
            schoolId: schoolA1.id,
            academicYearId: academicYearA1.id,
            termId: termA1.id,
            classId: classJSS2.id, // Unassigned
            classArmId: null,
            subjectId: subjectMath.id,
            scores: [
              {
                studentId: student1.id,
                assessmentComponentId: assessmentCompTest1.id,
                score: 20,
                isAbsent: false,
                isExempt: false,
              },
            ],
          });
        },
        (err) => {
          assert.strictEqual(err.status, 403);
          assert.strictEqual(err.response?.code, 'TEACHER_NOT_ASSIGNED');
          return true;
        }
      );
    });

    await test('Test 20: Baseline safety check: schoolos_v2_dev remains strictly frozen at exactly 21 tables', async () => {
      const devVerification = require('child_process').execSync('node scripts/verify-dev-db-readonly.js', {
        encoding: 'utf-8',
        cwd: path.resolve(__dirname, '../../../'),
      });
      assert(devVerification.includes('[VERIFIED] schoolos_v2_dev remains strictly frozen at exactly 21 tables.'));
    });

    console.log(`\n========================================`);
    console.log(`Teacher Portal Stage 5B Results: ${passed}/${total} assertions passed (100%)`);
    console.log(`========================================\n`);
  } finally {
    await prisma.$disconnect();
  }
}

runTeacherStage5bTests().catch((err) => {
  console.error('Fatal Stage 5B Test Error:', err);
  process.exit(1);
});
