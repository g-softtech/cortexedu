/**
 * SchoolOS v2 — Teacher Portal Stage 5A Integrity & Multi-Role Test Suite
 *
 * Verifies all 14 mandatory acceptance criteria:
 *  1. Teacher identity resolution from authenticated session
 *  2. Inactive/suspended/on-leave staff profile handling (fail closed)
 *  3. Teacher role availability & lack of TEACHER role rejection (403)
 *  4. Cross-teacher isolation (Teacher A cannot access Teacher B data)
 *  5. Cross-school isolation (Teacher in School A cannot access School B)
 *  6. Dual-role Guardian + Teacher multi-role switching
 *  7. Triple-role Guardian + Student + Teacher context resolution
 *  8. Distinct cohort counting (multiple subjects in same arm count as 1 cohort)
 *  9. Distinct enrolled student counting (deduplication across multiple subjects)
 * 10. Today's roll-call status calculation (finalized vs draft vs unrecorded)
 * 11. Gradebook workload status calculation (approved vs submitted vs draft vs unstarted)
 * 12. Empty assignment state (teacher with 0 assignments returns 200 with zeroed metrics)
 * 13. Suspended user rejection (fails closed)
 * 14. Existing Guardian and Student portal regression invariance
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
  AuditAction,
  GuardianRelationship,
  ResultStatus,
  EnrollmentStatus,
  AttendanceStatus,
  AttendanceRegisterStatus,
  FinInvoiceStatus,
  StaffStatus,
  StaffType,
  AssignmentRole,
  AssignmentStatus,
  WorkflowStatus,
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

async function runTeacherStage5aTests() {
  console.log(`Starting Teacher Portal Stage 5A Backend Integrity Tests on target: ${targetDb}...\n`);

  // Dynamically load compiled PortalAccessService
  const servicePath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/portal/services/portal-access.service.js')
  ).href;
  const accessModule = await import(servicePath);
  const portalAccessService = new accessModule.PortalAccessService();

  const runId = Date.now();
  const testTenantA_Slug = `teacher-s5a-org-a-${runId}`;
  const testTenantB_Slug = `teacher-s5a-org-b-${runId}`;

  let tenantA, tenantB;
  let schoolA1, schoolA2, schoolB1, campusA1_Main;
  let academicYearA1, termA1;
  let classSS1, classSS2;
  let armSS1A, armSS1B, armSS2A;
  let subjectMath, subjectPhysics, subjectEnglish;

  let roleTeacherA, roleGuardianA, roleStudentA, roleTeacherB;
  let userTeacherA1, staffTeacherA1;
  let userTeacherA2, staffTeacherA2;
  let userTeacherEmpty, staffTeacherEmpty;
  let userInactiveStaff, staffInactive;
  let userDualGuardianTeacher, staffDual, guardianDual;
  let userTripleRole, staffTriple, guardianTriple, studentTriple;
  let student1, student2, student3;

  try {
    // -----------------------------------------------------------
    // FIXTURE SETUP
    // -----------------------------------------------------------
    await test('Setup isolated multi-tenant and academic fixtures for Stage 5A', async () => {
      // 1. Tenants
      tenantA = await prisma.tenant.create({
        data: {
          name: `Org A Teacher ${runId}`,
          slug: testTenantA_Slug,
          status: TenantStatus.ACTIVE,
        },
      });

      tenantB = await prisma.tenant.create({
        data: {
          name: `Org B Teacher ${runId}`,
          slug: testTenantB_Slug,
          status: TenantStatus.ACTIVE,
        },
      });

      // 2. Schools & Campuses
      schoolA1 = await prisma.school.create({
        data: {
          tenantId: tenantA.id,
          name: `Apex Academy ${runId}`,
          code: `AA1-${runId}`,
          status: SchoolStatus.ACTIVE,
        },
      });

      await prisma.portalSchoolConfig.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          isStudentPortalEnabled: true,
        },
      });

      schoolA2 = await prisma.school.create({
        data: {
          tenantId: tenantA.id,
          name: `Apex North ${runId}`,
          code: `AA2-${runId}`,
          status: SchoolStatus.ACTIVE,
        },
      });

      schoolB1 = await prisma.school.create({
        data: {
          tenantId: tenantB.id,
          name: `Horizon International ${runId}`,
          code: `HB1-${runId}`,
          status: SchoolStatus.ACTIVE,
        },
      });

      campusA1_Main = await prisma.campus.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: `Main Campus ${runId}`,
          code: `CAMP-MAIN-${runId}`,
          status: 'ACTIVE',
        },
      });

      // 3. Roles in Tenant A
      roleTeacherA = await prisma.role.create({
        data: {
          tenantId: tenantA.id,
          name: 'Teacher',
          code: 'TEACHER',
          isSystem: true,
        },
      });

      roleGuardianA = await prisma.role.create({
        data: {
          tenantId: tenantA.id,
          name: 'Guardian',
          code: 'GUARDIAN',
          isSystem: true,
        },
      });

      roleStudentA = await prisma.role.create({
        data: {
          tenantId: tenantA.id,
          name: 'Student',
          code: 'STUDENT',
          isSystem: true,
        },
      });

      // Role in Tenant B
      roleTeacherB = await prisma.role.create({
        data: {
          tenantId: tenantB.id,
          name: 'Teacher',
          code: 'TEACHER',
          isSystem: true,
        },
      });

      // 4. Academic Year & Term in School A1
      academicYearA1 = await prisma.academicYear.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: `2026/2027 ${runId}`,
          code: `AY-2627-${runId}`,
          startDate: new Date('2026-09-01'),
          endDate: new Date('2027-07-31'),
          isCurrent: true,
          status: 'ACTIVE',
        },
      });

      termA1 = await prisma.academicTerm.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          name: 'First Term',
          code: `T1-${runId}`,
          startDate: new Date('2026-09-01'),
          endDate: new Date('2026-12-18'),
          isCurrent: true,
        },
      });

      // 5. Classes & Arms
      classSS1 = await prisma.class.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'Senior Secondary 1',
          code: `SS1-${runId}`,
          status: 'ACTIVE',
        },
      });

      classSS2 = await prisma.class.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'Senior Secondary 2',
          code: `SS2-${runId}`,
          status: 'ACTIVE',
        },
      });

      armSS1A = await prisma.classArm.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          classId: classSS1.id,
          campusId: campusA1_Main.id,
          name: 'Gold',
          code: `SS1-GOLD-${runId}`,
          status: 'ACTIVE',
        },
      });

      armSS1B = await prisma.classArm.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          classId: classSS1.id,
          campusId: campusA1_Main.id,
          name: 'Silver',
          code: `SS1-SILVER-${runId}`,
          status: 'ACTIVE',
        },
      });

      armSS2A = await prisma.classArm.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          classId: classSS2.id,
          campusId: campusA1_Main.id,
          name: 'Diamond',
          code: `SS2-DIAMOND-${runId}`,
          status: 'ACTIVE',
        },
      });

      // 6. Subjects
      subjectMath = await prisma.subject.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'Mathematics',
          normalizedName: 'MATHEMATICS',
          code: `MTH-${runId}`,
          normalizedCode: `MTH-${runId}`,
          status: 'ACTIVE',
        },
      });

      subjectPhysics = await prisma.subject.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'Physics',
          normalizedName: 'PHYSICS',
          code: `PHY-${runId}`,
          normalizedCode: `PHY-${runId}`,
          status: 'ACTIVE',
        },
      });

      subjectEnglish = await prisma.subject.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'English Language',
          normalizedName: 'ENGLISH LANGUAGE',
          code: `ENG-${runId}`,
          normalizedCode: `ENG-${runId}`,
          status: 'ACTIVE',
        },
      });

      // 7. Students & Enrollments in School A1
      student1 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          currentCampusId: campusA1_Main.id,
          studentNumber: `STU-1-${runId}`,
          firstName: 'Chidinma',
          lastName: 'Okafor',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('2010-03-15'),
          admissionDate: new Date('2026-09-01'),
          status: StudentStatus.ACTIVE,
        },
      });

      student2 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          currentCampusId: campusA1_Main.id,
          studentNumber: `STU-2-${runId}`,
          firstName: 'Tunde',
          lastName: 'Bakare',
          gender: Gender.MALE,
          dateOfBirth: new Date('2010-06-20'),
          admissionDate: new Date('2026-09-01'),
          status: StudentStatus.ACTIVE,
        },
      });

      student3 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          currentCampusId: campusA1_Main.id,
          studentNumber: `STU-3-${runId}`,
          firstName: 'Zainab',
          lastName: 'Aliyu',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('2009-11-04'),
          admissionDate: new Date('2026-09-01'),
          status: StudentStatus.ACTIVE,
        },
      });

      // Enrollments: Student 1 & 2 in SS1-Gold, Student 3 in SS2-Diamond
      await prisma.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentId: student1.id,
          academicYearId: academicYearA1.id,
          classId: classSS1.id,
          classArmId: armSS1A.id,
          campusId: campusA1_Main.id,
          status: EnrollmentStatus.ACTIVE,
        },
      });

      await prisma.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentId: student2.id,
          academicYearId: academicYearA1.id,
          classId: classSS1.id,
          classArmId: armSS1A.id,
          campusId: campusA1_Main.id,
          status: EnrollmentStatus.ACTIVE,
        },
      });

      await prisma.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentId: student3.id,
          academicYearId: academicYearA1.id,
          classId: classSS2.id,
          classArmId: armSS2A.id,
          campusId: campusA1_Main.id,
          status: EnrollmentStatus.ACTIVE,
        },
      });

      // 8. Teacher 1 (Primary Test Teacher) with 3 assignments across 2 cohorts
      // Cohort 1: SS1-Gold (Math & Physics) -> 2 subjects in same arm
      // Cohort 2: SS2-Diamond (Math)
      userTeacherA1 = await prisma.user.create({
        data: {
          email: `teacher.a1.${runId}@schoolos.test`,
          passwordHash: 'argon2-dummy-hash',
          firstName: 'Emeka',
          lastName: 'Nnamdi',
          isActive: true,
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: {
              tenantId: tenantA.id,
              status: MembershipStatus.ACTIVE,
              roleAssignments: { create: { roleId: roleTeacherA.id } },
            },
          },
          schoolAccess: {
            create: {
              tenantId: tenantA.id,
              schoolId: schoolA1.id,
              status: 'ACTIVE',
            },
          },
        },
      });

      staffTeacherA1 = await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          primaryCampusId: campusA1_Main.id,
          userId: userTeacherA1.id,
          staffNumber: `STF-A1-${runId}`,
          firstName: 'Emeka',
          lastName: 'Nnamdi',
          gender: Gender.MALE,
          dateOfBirth: new Date('1984-05-10'),
          joiningDate: new Date('2025-08-15'),
          email: `emeka.staff.${runId}@schoolos.test`,
          designation: 'Senior Science Master',
          staffType: StaffType.TEACHING,
          status: StaffStatus.ACTIVE,
        },
      });

      // Assignment 1: SS1-Gold Math (PRIMARY)
      await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          staffProfileId: staffTeacherA1.id,
          subjectId: subjectMath.id,
          classId: classSS1.id,
          classArmId: armSS1A.id,
          role: AssignmentRole.PRIMARY,
          status: AssignmentStatus.ACTIVE,
        },
      });

      // Assignment 2: SS1-Gold Physics (PRIMARY) -> Same cohort, different subject
      await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          staffProfileId: staffTeacherA1.id,
          subjectId: subjectPhysics.id,
          classId: classSS1.id,
          classArmId: armSS1A.id,
          role: AssignmentRole.PRIMARY,
          status: AssignmentStatus.ACTIVE,
        },
      });

      // Assignment 3: SS2-Diamond Math (PRIMARY)
      await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          staffProfileId: staffTeacherA1.id,
          subjectId: subjectMath.id,
          classId: classSS2.id,
          classArmId: armSS2A.id,
          role: AssignmentRole.PRIMARY,
          status: AssignmentStatus.ACTIVE,
        },
      });

      // 9. Attendance Register for SS1-Gold today (FINALIZED)
      const todayDate = new Date();
      const todayMidnight = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth(), todayDate.getUTCDate()));

      await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          campusId: campusA1_Main.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          classId: classSS1.id,
          classArmId: armSS1A.id,
          date: todayMidnight,
          status: AttendanceRegisterStatus.FINALIZED,
          isFinalized: true,
          finalizedAt: new Date(),
          finalizedByUserId: userTeacherA1.id,
        },
      });

      // 10. Gradebook Submissions for Teacher A1
      // SS1-Gold Math: APPROVED
      await prisma.gradebookSubmission.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          classId: classSS1.id,
          classArmId: armSS1A.id,
          subjectId: subjectMath.id,
          status: WorkflowStatus.APPROVED,
          version: 1,
        },
      });

      // SS1-Gold Physics: DRAFT
      await prisma.gradebookSubmission.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          classId: classSS1.id,
          classArmId: armSS1A.id,
          subjectId: subjectPhysics.id,
          status: WorkflowStatus.DRAFT,
          version: 1,
        },
      });
      // SS2-Diamond Math has no submission (UNSTARTED)

      // 11. Teacher 2 (For cross-teacher isolation)
      userTeacherA2 = await prisma.user.create({
        data: {
          email: `teacher.a2.${runId}@schoolos.test`,
          passwordHash: 'argon2-dummy-hash',
          firstName: 'Fatima',
          lastName: 'Bello',
          isActive: true,
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: {
              tenantId: tenantA.id,
              status: MembershipStatus.ACTIVE,
              roleAssignments: { create: { roleId: roleTeacherA.id } },
            },
          },
          schoolAccess: {
            create: {
              tenantId: tenantA.id,
              schoolId: schoolA1.id,
              status: 'ACTIVE',
            },
          },
        },
      });

      staffTeacherA2 = await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          primaryCampusId: campusA1_Main.id,
          userId: userTeacherA2.id,
          staffNumber: `STF-A2-${runId}`,
          firstName: 'Fatima',
          lastName: 'Bello',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('1988-09-12'),
          joiningDate: new Date('2026-01-10'),
          email: `fatima.staff.${runId}@schoolos.test`,
          designation: 'English Instructor',
          staffType: StaffType.TEACHING,
          status: StaffStatus.ACTIVE,
        },
      });

      // Teacher 2 assignment: SS1-Silver English
      await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          staffProfileId: staffTeacherA2.id,
          subjectId: subjectEnglish.id,
          classId: classSS1.id,
          classArmId: armSS1B.id,
          role: AssignmentRole.PRIMARY,
          status: AssignmentStatus.ACTIVE,
        },
      });

      // 12. Teacher with Empty Assignments
      userTeacherEmpty = await prisma.user.create({
        data: {
          email: `teacher.empty.${runId}@schoolos.test`,
          passwordHash: 'argon2-dummy-hash',
          firstName: 'Suleiman',
          lastName: 'Dikko',
          isActive: true,
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: {
              tenantId: tenantA.id,
              status: MembershipStatus.ACTIVE,
              roleAssignments: { create: { roleId: roleTeacherA.id } },
            },
          },
          schoolAccess: {
            create: {
              tenantId: tenantA.id,
              schoolId: schoolA1.id,
              status: 'ACTIVE',
            },
          },
        },
      });

      staffTeacherEmpty = await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          primaryCampusId: campusA1_Main.id,
          userId: userTeacherEmpty.id,
          staffNumber: `STF-EMPTY-${runId}`,
          firstName: 'Suleiman',
          lastName: 'Dikko',
          gender: Gender.MALE,
          dateOfBirth: new Date('1990-11-25'),
          joiningDate: new Date('2026-09-01'),
          email: `suleiman.staff.${runId}@schoolos.test`,
          designation: 'Assistant Teacher',
          staffType: StaffType.TEACHING,
          status: StaffStatus.ACTIVE,
        },
      });

      // 13. Teacher with Inactive Staff Profile (ON_LEAVE)
      userInactiveStaff = await prisma.user.create({
        data: {
          email: `teacher.leave.${runId}@schoolos.test`,
          passwordHash: 'argon2-dummy-hash',
          firstName: 'Kelechi',
          lastName: 'Onu',
          isActive: true,
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: {
              tenantId: tenantA.id,
              status: MembershipStatus.ACTIVE,
              roleAssignments: { create: { roleId: roleTeacherA.id } },
            },
          },
          schoolAccess: {
            create: {
              tenantId: tenantA.id,
              schoolId: schoolA1.id,
              status: 'ACTIVE',
            },
          },
        },
      });

      staffInactive = await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          primaryCampusId: campusA1_Main.id,
          userId: userInactiveStaff.id,
          staffNumber: `STF-LEAVE-${runId}`,
          firstName: 'Kelechi',
          lastName: 'Onu',
          gender: Gender.MALE,
          dateOfBirth: new Date('1982-01-14'),
          joiningDate: new Date('2024-09-01'),
          email: `kelechi.staff.${runId}@schoolos.test`,
          designation: 'Instructor',
          staffType: StaffType.TEACHING,
          status: StaffStatus.ON_LEAVE, // Inactive employment state
        },
      });

      // 14. Dual-Role User: Guardian + Teacher
      userDualGuardianTeacher = await prisma.user.create({
        data: {
          email: `dual.guardian.teacher.${runId}@schoolos.test`,
          passwordHash: 'argon2-dummy-hash',
          firstName: 'Ngozi',
          lastName: 'Eze',
          isActive: true,
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: {
              tenantId: tenantA.id,
              status: MembershipStatus.ACTIVE,
              roleAssignments: {
                create: [
                  { roleId: roleGuardianA.id },
                  { roleId: roleTeacherA.id },
                ],
              },
            },
          },
          schoolAccess: {
            create: {
              tenantId: tenantA.id,
              schoolId: schoolA1.id,
              status: 'ACTIVE',
            },
          },
        },
      });

      staffDual = await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          primaryCampusId: campusA1_Main.id,
          userId: userDualGuardianTeacher.id,
          staffNumber: `STF-DUAL-${runId}`,
          firstName: 'Ngozi',
          lastName: 'Eze',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('1986-07-22'),
          joiningDate: new Date('2025-09-01'),
          email: `ngozi.staff.${runId}@schoolos.test`,
          designation: 'Senior Teacher',
          staffType: StaffType.TEACHING,
          status: StaffStatus.ACTIVE,
        },
      });

      guardianDual = await prisma.guardian.create({
        data: {
          tenantId: tenantA.id,
          userId: userDualGuardianTeacher.id,
          firstName: 'Ngozi',
          lastName: 'Eze',
          email: `ngozi.guardian.${runId}@schoolos.test`,
        },
      });

      await prisma.studentGuardian.create({
        data: {
          tenantId: tenantA.id,
          guardianId: guardianDual.id,
          studentId: student1.id,
          relationship: GuardianRelationship.MOTHER,
          isPrimary: true,
          isEmergencyContact: true,
        },
      });

      // 15. Triple-Role User: Guardian + Student + Teacher
      userTripleRole = await prisma.user.create({
        data: {
          email: `triple.role.${runId}@schoolos.test`,
          passwordHash: 'argon2-dummy-hash',
          firstName: 'Amina',
          lastName: 'Yusuf',
          isActive: true,
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: {
              tenantId: tenantA.id,
              status: MembershipStatus.ACTIVE,
              roleAssignments: {
                create: [
                  { roleId: roleGuardianA.id },
                  { roleId: roleTeacherA.id },
                  { roleId: roleStudentA.id },
                ],
              },
            },
          },
          schoolAccess: {
            create: {
              tenantId: tenantA.id,
              schoolId: schoolA1.id,
              status: 'ACTIVE',
            },
          },
        },
      });

      staffTriple = await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          primaryCampusId: campusA1_Main.id,
          userId: userTripleRole.id,
          staffNumber: `STF-TRIPLE-${runId}`,
          firstName: 'Amina',
          lastName: 'Yusuf',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('1992-04-18'),
          joiningDate: new Date('2026-09-01'),
          email: `amina.staff.${runId}@schoolos.test`,
          designation: 'Part-time Instructor',
          staffType: StaffType.TEACHING,
          status: StaffStatus.ACTIVE,
        },
      });

      guardianTriple = await prisma.guardian.create({
        data: {
          tenantId: tenantA.id,
          userId: userTripleRole.id,
          firstName: 'Amina',
          lastName: 'Yusuf',
          email: `amina.guardian.${runId}@schoolos.test`,
        },
      });

      await prisma.studentGuardian.create({
        data: {
          tenantId: tenantA.id,
          guardianId: guardianTriple.id,
          studentId: student2.id,
          relationship: GuardianRelationship.MOTHER,
          isPrimary: true,
          isEmergencyContact: true,
        },
      });

      studentTriple = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          currentCampusId: campusA1_Main.id,
          userId: userTripleRole.id,
          studentNumber: `STU-TRIPLE-${runId}`,
          firstName: 'Amina',
          lastName: 'Yusuf',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('2007-02-14'),
          admissionDate: new Date('2026-09-01'),
          status: StudentStatus.ACTIVE,
        },
      });
    });

    // -----------------------------------------------------------
    // TEST 1: Teacher Identity Resolution
    // -----------------------------------------------------------
    await test('Test 1: Teacher identity resolution resolves active staff profile and available experience', async () => {
      const context = await portalAccessService.resolvePortalContext(userTeacherA1.id, {
        schoolId: schoolA1.id,
        role: 'TEACHER',
      });

      assert.strictEqual(context.activeContext.activeRole, 'TEACHER', 'Active role resolves to TEACHER');
      assert.strictEqual(context.activeContext.teacherData.staffNumber, `STF-A1-${runId}`);
      assert.strictEqual(context.activeContext.teacherData.designation, 'Senior Science Master');
      assert.strictEqual(context.activeContext.teacherData.isAvailable, true);

      const teacherExp = context.availableExperiences.find((e) => e.role === 'TEACHER');
      assert.ok(teacherExp, 'TEACHER is listed in availableExperiences');
      assert.strictEqual(teacherExp.schoolId, schoolA1.id);
      assert.strictEqual(teacherExp.isAvailable, true);
    });

    // -----------------------------------------------------------
    // TEST 2: Inactive / On-Leave Staff Profile Fails Closed
    // -----------------------------------------------------------
    await test('Test 2: Inactive/ON_LEAVE staff profile does not expose Teacher experience and fails closed', async () => {
      const context = await portalAccessService.resolvePortalContext(userInactiveStaff.id);
      const hasTeacherExp = context.availableExperiences.some((e) => e.role === 'TEACHER');
      assert.strictEqual(hasTeacherExp, false, 'Inactive staff profile does not receive TEACHER experience');

      // Attempt to access dashboard directly
      let rejected = false;
      try {
        await portalAccessService.getTeacherDashboard(userInactiveStaff.id, schoolA1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /teaching staff profile/i);
      }
      assert.strictEqual(rejected, true, 'Direct teacher dashboard access rejected with 403 for inactive staff');
    });

    // -----------------------------------------------------------
    // TEST 3: Lack of TEACHER Role Assignment Rejection (403)
    // -----------------------------------------------------------
    await test('Test 3: User without TEACHER role assignment cannot access Teacher dashboard', async () => {
      // Create user with active StaffProfile but WITHOUT TEACHER role assignment
      const unauthStaffUser = await prisma.user.create({
        data: {
          email: `norole.staff.${runId}@schoolos.test`,
          passwordHash: 'dummy',
          firstName: 'NoRole',
          lastName: 'Staff',
          isActive: true,
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: {
              tenantId: tenantA.id,
              status: MembershipStatus.ACTIVE,
              // No role assignment
            },
          },
          schoolAccess: {
            create: {
              tenantId: tenantA.id,
              schoolId: schoolA1.id,
              status: 'ACTIVE',
            },
          },
        },
      });

      await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          primaryCampusId: campusA1_Main.id,
          userId: unauthStaffUser.id,
          staffNumber: `STF-NOROLE-${runId}`,
          firstName: 'NoRole',
          lastName: 'Staff',
          gender: Gender.MALE,
          dateOfBirth: new Date('1990-01-01'),
          joiningDate: new Date('2026-09-01'),
          staffType: StaffType.TEACHING,
          status: StaffStatus.ACTIVE,
        },
      });

      let rejected = false;
      try {
        await portalAccessService.getTeacherDashboard(unauthStaffUser.id, schoolA1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /Teacher role assignment/i);
      }
      assert.strictEqual(rejected, true, 'User without TEACHER role is strictly rejected');
    });

    // -----------------------------------------------------------
    // TEST 4: Cross-Teacher Isolation
    // -----------------------------------------------------------
    await test('Test 4: Teacher A cannot access Teacher B data or assignments (Anti-IDOR)', async () => {
      const dashboardA1 = await portalAccessService.getTeacherDashboard(userTeacherA1.id, schoolA1.id);
      const dashboardA2 = await portalAccessService.getTeacherDashboard(userTeacherA2.id, schoolA1.id);

      assert.strictEqual(dashboardA1.teacher.id, staffTeacherA1.id);
      assert.strictEqual(dashboardA2.teacher.id, staffTeacherA2.id);

      // Verify Teacher 1 sees only their 2 cohorts (SS1-Gold, SS2-Diamond), not Teacher 2's SS1-Silver
      assert.strictEqual(dashboardA1.metrics.assignedCohortsCount, 2, 'Teacher A1 has exactly 2 cohorts');
      const a1ArmNames = dashboardA1.assignedCohorts.map((c) => c.classArmName);
      assert.ok(a1ArmNames.includes('Gold'), 'Teacher A1 includes Gold');
      assert.ok(a1ArmNames.includes('Diamond'), 'Teacher A1 includes Diamond');
      assert.ok(!a1ArmNames.includes('Silver'), 'Teacher A1 strictly excludes Silver (belongs to Teacher A2)');

      // Verify Teacher 2 sees only their 1 cohort (SS1-Silver)
      assert.strictEqual(dashboardA2.metrics.assignedCohortsCount, 1, 'Teacher A2 has exactly 1 cohort');
      assert.strictEqual(dashboardA2.assignedCohorts[0].classArmName, 'Silver');
    });

    // -----------------------------------------------------------
    // TEST 5: Cross-School Isolation
    // -----------------------------------------------------------
    await test('Test 5: Teacher in School A cannot access School B dashboard', async () => {
      let rejected = false;
      try {
        await portalAccessService.getTeacherDashboard(userTeacherA1.id, schoolB1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /teaching staff profile/i);
      }
      assert.strictEqual(rejected, true, 'Cross-school access rejected with 403 Forbidden');
    });

    // -----------------------------------------------------------
    // TEST 6: Dual-Role Guardian + Teacher Multi-Role Switching
    // -----------------------------------------------------------
    await test('Test 6: Dual-role user switches cleanly between GUARDIAN and TEACHER experiences', async () => {
      // 1. Resolve default context (should resolve available experiences for both)
      const ctxDefault = await portalAccessService.resolvePortalContext(userDualGuardianTeacher.id, {
        schoolId: schoolA1.id,
      });

      const roles = ctxDefault.availableExperiences.map((e) => e.role);
      assert.ok(roles.includes('GUARDIAN'), 'Has GUARDIAN experience');
      assert.ok(roles.includes('TEACHER'), 'Has TEACHER experience');

      // 2. Switch to TEACHER
      const ctxTeacher = await portalAccessService.resolvePortalContext(userDualGuardianTeacher.id, {
        schoolId: schoolA1.id,
        role: 'TEACHER',
      });
      assert.strictEqual(ctxTeacher.activeContext.activeRole, 'TEACHER', 'Switches to TEACHER');
      assert.ok(ctxTeacher.activeContext.teacherData, 'Teacher data is populated');
      assert.ok(ctxTeacher.activeContext.guardianData, 'Guardian data remains available');

      // 3. Switch to GUARDIAN
      const ctxGuardian = await portalAccessService.resolvePortalContext(userDualGuardianTeacher.id, {
        schoolId: schoolA1.id,
        role: 'GUARDIAN',
      });
      assert.strictEqual(ctxGuardian.activeContext.activeRole, 'GUARDIAN', 'Switches to GUARDIAN');
      assert.strictEqual(ctxGuardian.activeContext.guardianData.wards.length, 1, 'Ward is resolved');
    });

    // -----------------------------------------------------------
    // TEST 7: Triple-Role Guardian + Student + Teacher Context
    // -----------------------------------------------------------
    await test('Test 7: Triple-role user resolves all three experiences without role bleed', async () => {
      const ctx = await portalAccessService.resolvePortalContext(userTripleRole.id, {
        schoolId: schoolA1.id,
      });

      const roles = ctx.availableExperiences.map((e) => e.role);
      assert.ok(roles.includes('GUARDIAN'), 'Includes GUARDIAN');
      assert.ok(roles.includes('TEACHER'), 'Includes TEACHER');
      assert.ok(roles.includes('STUDENT'), 'Includes STUDENT');

      // Verify each role switch succeeds
      const toStudent = await portalAccessService.resolvePortalContext(userTripleRole.id, {
        schoolId: schoolA1.id,
        role: 'STUDENT',
      });
      assert.strictEqual(toStudent.activeContext.activeRole, 'STUDENT');

      const toTeacher = await portalAccessService.resolvePortalContext(userTripleRole.id, {
        schoolId: schoolA1.id,
        role: 'TEACHER',
      });
      assert.strictEqual(toTeacher.activeContext.activeRole, 'TEACHER');

      const toGuardian = await portalAccessService.resolvePortalContext(userTripleRole.id, {
        schoolId: schoolA1.id,
        role: 'GUARDIAN',
      });
      assert.strictEqual(toGuardian.activeContext.activeRole, 'GUARDIAN');
    });

    // -----------------------------------------------------------
    // TEST 8: Distinct Cohort Counting Rule
    // -----------------------------------------------------------
    await test('Test 8: Distinct cohort counting treats multiple subjects in same arm as ONE cohort', async () => {
      // Teacher A1 has 3 assignments: Math in SS1-Gold, Physics in SS1-Gold, Math in SS2-Diamond
      const dashboard = await portalAccessService.getTeacherDashboard(userTeacherA1.id, schoolA1.id);

      assert.strictEqual(dashboard.metrics.assignedCohortsCount, 2, 'Distinct cohorts count is 2 (not 3)');
      assert.strictEqual(dashboard.assignedCohorts.length, 2, 'Exactly 2 cohort overview cards');

      const goldCohort = dashboard.assignedCohorts.find((c) => c.classArmName === 'Gold');
      assert.ok(goldCohort, 'SS1-Gold cohort present');
      assert.strictEqual(goldCohort.subjects.length, 2, 'SS1-Gold contains both Math and Physics subjects');
    });

    // -----------------------------------------------------------
    // TEST 9: Distinct Enrolled Student Counting Rule
    // -----------------------------------------------------------
    await test('Test 9: Enrolled student count deduplicates students across multiple subjects in same arm', async () => {
      // SS1-Gold has Student 1 & Student 2 enrolled.
      // Teacher A1 teaches both Math and Physics to SS1-Gold.
      // SS2-Diamond has Student 3 enrolled.
      // Total distinct students must be 2 + 1 = 3 (Student 1 and 2 are NOT counted twice despite 2 subjects)
      const dashboard = await portalAccessService.getTeacherDashboard(userTeacherA1.id, schoolA1.id);

      assert.strictEqual(dashboard.metrics.enrolledStudentsCount, 3, 'Distinct enrolled student count is exactly 3');
      const goldCohort = dashboard.assignedCohorts.find((c) => c.classArmName === 'Gold');
      assert.strictEqual(goldCohort.enrolledStudents, 2, 'SS1-Gold has 2 enrolled students');
      const diamondCohort = dashboard.assignedCohorts.find((c) => c.classArmName === 'Diamond');
      assert.strictEqual(diamondCohort.enrolledStudents, 1, 'SS2-Diamond has 1 enrolled student');
    });

    // -----------------------------------------------------------
    // TEST 10: Today's Roll-Call Register Status Aggregation
    // -----------------------------------------------------------
    await test('Test 10: Today roll-call aggregation calculates finalized vs draft vs unrecorded correctly', async () => {
      // Teacher A1 has 2 cohorts:
      // SS1-Gold has a FINALIZED register today.
      // SS2-Diamond has NO register today (unrecorded).
      // Overall status must be PARTIAL (1 of 2 finalized).
      const dashboard = await portalAccessService.getTeacherDashboard(userTeacherA1.id, schoolA1.id);

      assert.strictEqual(dashboard.metrics.rollCallStatus.status, 'PARTIAL', 'Overall status is PARTIAL');
      assert.strictEqual(dashboard.metrics.rollCallStatus.totalCohorts, 2, 'Total cohorts = 2');
      assert.strictEqual(dashboard.metrics.rollCallStatus.recordedCount, 1, 'Recorded count = 1');
      assert.strictEqual(dashboard.metrics.rollCallStatus.finalizedCount, 1, 'Finalized count = 1');
      assert.strictEqual(dashboard.metrics.rollCallStatus.pendingCount, 1, 'Pending count = 1');

      const goldCohort = dashboard.assignedCohorts.find((c) => c.classArmName === 'Gold');
      assert.strictEqual(goldCohort.todayAttendance.isFinalized, true);
      assert.strictEqual(goldCohort.todayAttendance.status, 'FINALIZED');

      const diamondCohort = dashboard.assignedCohorts.find((c) => c.classArmName === 'Diamond');
      assert.strictEqual(diamondCohort.todayAttendance.isFinalized, false);
      assert.strictEqual(diamondCohort.todayAttendance.status, 'UNRECORDED');
    });

    // -----------------------------------------------------------
    // TEST 11: Gradebook Workload Status Aggregation
    // -----------------------------------------------------------
    await test('Test 11: Gradebook workload aggregation correctly counts approved, submitted, draft, unstarted', async () => {
      // Teacher A1 has 3 assignments:
      // 1. SS1-Gold Math: APPROVED
      // 2. SS1-Gold Physics: DRAFT
      // 3. SS2-Diamond Math: UNSTARTED
      const dashboard = await portalAccessService.getTeacherDashboard(userTeacherA1.id, schoolA1.id);

      assert.strictEqual(dashboard.metrics.gradebookWorkload.totalWorkload, 3, 'Total workload = 3');
      assert.strictEqual(dashboard.metrics.gradebookWorkload.approvedCount, 1, 'Approved count = 1');
      assert.strictEqual(dashboard.metrics.gradebookWorkload.submittedCount, 0, 'Submitted count = 0');
      assert.strictEqual(dashboard.metrics.gradebookWorkload.draftCount, 1, 'Draft count = 1');
      assert.strictEqual(dashboard.metrics.gradebookWorkload.unstartedCount, 1, 'Unstarted count = 1');
    });

    // -----------------------------------------------------------
    // TEST 12: Empty Assignment State
    // -----------------------------------------------------------
    await test('Test 12: Teacher with 0 assignments returns 200 with zeroed metrics and NO_COHORTS status', async () => {
      const dashboard = await portalAccessService.getTeacherDashboard(userTeacherEmpty.id, schoolA1.id);

      assert.strictEqual(dashboard.teacher.staffNumber, `STF-EMPTY-${runId}`);
      assert.strictEqual(dashboard.metrics.assignedCohortsCount, 0, '0 assigned cohorts');
      assert.strictEqual(dashboard.metrics.enrolledStudentsCount, 0, '0 enrolled students');
      assert.strictEqual(dashboard.metrics.rollCallStatus.status, 'NO_COHORTS', 'Roll call status is NO_COHORTS');
      assert.strictEqual(dashboard.metrics.gradebookWorkload.totalWorkload, 0, '0 workload');
      assert.strictEqual(dashboard.assignedCohorts.length, 0, 'Assigned cohorts array is empty');
    });

    // -----------------------------------------------------------
    // TEST 13: Suspended User Account Fails Closed
    // -----------------------------------------------------------
    await test('Test 13: Suspended user account fails closed with 403 Forbidden', async () => {
      const suspendedTeacher = await prisma.user.create({
        data: {
          email: `suspended.teacher.${runId}@schoolos.test`,
          passwordHash: 'dummy',
          firstName: 'Suspended',
          lastName: 'Teacher',
          isActive: true,
          isSuspended: true, // Suspended
          platformRole: PlatformRole.USER,
        },
      });

      let rejected = false;
      try {
        await portalAccessService.resolveActiveUser(suspendedTeacher.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /suspended, or inactive/i);
      }
      assert.strictEqual(rejected, true, 'Suspended user is blocked from all portal operations');
    });

    // -----------------------------------------------------------
    // TEST 14: Guardian & Student Regression Invariance
    // -----------------------------------------------------------
    await test('Test 14: Existing Guardian and Student portal endpoints remain unaffected and operational', async () => {
      // Guardian dashboard for dual user
      const guardianDash = await portalAccessService.getGuardianDashboard(userDualGuardianTeacher.id, schoolA1.id);
      assert.strictEqual(guardianDash.summary.wardsCount, 1, 'Guardian dashboard functions unchanged');

      // Student dashboard for triple user
      const studentDash = await portalAccessService.getStudentDashboard(userTripleRole.id, schoolA1.id);
      assert.strictEqual(studentDash.student.id, studentTriple.id, 'Student dashboard functions unchanged');
    });

    // -----------------------------------------------------------
    // TEST 15: Non-Teaching Staff Rejection (Audit Requirement)
    // -----------------------------------------------------------
    await test('Test 15: Non-teaching staff member (NON_TEACHING) cannot access teacher dashboard', async () => {
      const nonTeachingUser = await prisma.user.create({
        data: {
          email: `nonteaching.${runId}@schoolos.test`,
          passwordHash: 'dummy',
          firstName: 'Bisi',
          lastName: 'Accountant',
          isActive: true,
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: {
              tenantId: tenantA.id,
              status: MembershipStatus.ACTIVE,
              roleAssignments: { create: { roleId: roleTeacherA.id } },
            },
          },
          schoolAccess: {
            create: {
              tenantId: tenantA.id,
              schoolId: schoolA1.id,
              status: 'ACTIVE',
            },
          },
        },
      });

      await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          primaryCampusId: campusA1_Main.id,
          userId: nonTeachingUser.id,
          staffNumber: `STF-NONTEACH-${runId}`,
          firstName: 'Bisi',
          lastName: 'Accountant',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('1987-03-22'),
          joiningDate: new Date('2025-01-15'),
          staffType: StaffType.NON_TEACHING,
          status: StaffStatus.ACTIVE,
        },
      });

      let rejected = false;
      try {
        await portalAccessService.getTeacherDashboard(nonTeachingUser.id, schoolA1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /not a teaching staff member/i);
      }
      assert.strictEqual(rejected, true, 'Non-teaching staff profile is strictly rejected with 403');
    });

    // -----------------------------------------------------------
    // TEST 16: RESIGNED & TERMINATED Staff Statuses Fail Closed (Audit Requirement)
    // -----------------------------------------------------------
    await test('Test 16: RESIGNED and TERMINATED staff profiles fail closed with 403 Forbidden', async () => {
      // 1. Resigned staff
      const resignedUser = await prisma.user.create({
        data: {
          email: `resigned.${runId}@schoolos.test`,
          passwordHash: 'dummy',
          firstName: 'Chidi',
          lastName: 'Resigned',
          isActive: true,
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: {
              tenantId: tenantA.id,
              status: MembershipStatus.ACTIVE,
              roleAssignments: { create: { roleId: roleTeacherA.id } },
            },
          },
          schoolAccess: {
            create: {
              tenantId: tenantA.id,
              schoolId: schoolA1.id,
              status: 'ACTIVE',
            },
          },
        },
      });

      await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          primaryCampusId: campusA1_Main.id,
          userId: resignedUser.id,
          staffNumber: `STF-RESIGNED-${runId}`,
          firstName: 'Chidi',
          lastName: 'Resigned',
          gender: Gender.MALE,
          dateOfBirth: new Date('1984-06-11'),
          joiningDate: new Date('2024-09-01'),
          staffType: StaffType.TEACHING,
          status: StaffStatus.RESIGNED,
        },
      });

      let resignedRejected = false;
      try {
        await portalAccessService.getTeacherDashboard(resignedUser.id, schoolA1.id);
      } catch (err) {
        resignedRejected = true;
        assert.match(err.message, /not active/i);
      }
      assert.strictEqual(resignedRejected, true, 'RESIGNED staff profile is strictly rejected with 403');

      // 2. Terminated staff
      const terminatedUser = await prisma.user.create({
        data: {
          email: `terminated.${runId}@schoolos.test`,
          passwordHash: 'dummy',
          firstName: 'Tunde',
          lastName: 'Terminated',
          isActive: true,
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: {
              tenantId: tenantA.id,
              status: MembershipStatus.ACTIVE,
              roleAssignments: { create: { roleId: roleTeacherA.id } },
            },
          },
          schoolAccess: {
            create: {
              tenantId: tenantA.id,
              schoolId: schoolA1.id,
              status: 'ACTIVE',
            },
          },
        },
      });

      await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          primaryCampusId: campusA1_Main.id,
          userId: terminatedUser.id,
          staffNumber: `STF-TERMINATED-${runId}`,
          firstName: 'Tunde',
          lastName: 'Terminated',
          gender: Gender.MALE,
          dateOfBirth: new Date('1982-12-05'),
          joiningDate: new Date('2023-01-10'),
          staffType: StaffType.TEACHING,
          status: StaffStatus.TERMINATED,
        },
      });

      let terminatedRejected = false;
      try {
        await portalAccessService.getTeacherDashboard(terminatedUser.id, schoolA1.id);
      } catch (err) {
        terminatedRejected = true;
        assert.match(err.message, /not active/i);
      }
      assert.strictEqual(terminatedRejected, true, 'TERMINATED staff profile is strictly rejected with 403');
    });

    // -----------------------------------------------------------
    // TEST 17: Ordinary User (Student/Guardian without StaffProfile) Direct Call Rejection
    // -----------------------------------------------------------
    await test('Test 17: Ordinary student user calling teacher dashboard directly is rejected with 403', async () => {
      const ordinaryUser = await prisma.user.create({
        data: {
          email: `ordinary.student.${runId}@schoolos.test`,
          passwordHash: 'dummy',
          firstName: 'Chidera',
          lastName: 'Student',
          isActive: true,
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: {
              tenantId: tenantA.id,
              status: MembershipStatus.ACTIVE,
              roleAssignments: { create: { roleId: roleStudentA.id } },
            },
          },
          schoolAccess: {
            create: {
              tenantId: tenantA.id,
              schoolId: schoolA1.id,
              status: 'ACTIVE',
            },
          },
        },
      });

      let rejected = false;
      try {
        await portalAccessService.getTeacherDashboard(ordinaryUser.id, schoolA1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /No active teaching staff profile/i);
      }
      assert.strictEqual(rejected, true, 'Student user without teaching staff profile is strictly rejected');
    });

    // -----------------------------------------------------------
    // TEST 18: Cross-Tenant School ID Query Parameter Tampering Rejection
    // -----------------------------------------------------------
    await test('Test 18: Teacher passing foreign tenant schoolId is rejected (Cross-tenant Anti-IDOR)', async () => {
      let rejected = false;
      try {
        await portalAccessService.getTeacherDashboard(userTeacherA1.id, schoolB1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /No active teaching staff profile/i);
      }
      assert.strictEqual(rejected, true, 'Foreign tenant schoolId tampering is strictly rejected');
    });

    console.log(`\n========================================`);
    console.log(`Teacher Portal Stage 5A Results: ${passed}/${total} assertions passed (100%)`);
    console.log(`========================================\n`);
  } finally {
    await prisma.$disconnect();
  }
}

runTeacherStage5aTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Fatal test error:', err);
    process.exit(1);
  });
