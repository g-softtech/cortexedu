/**
 * SchoolOS Teacher Subject Assignments Storage Engine Integrity Test Suite (Step 5D.2)
 * Targets dedicated disposable test database: schoolos_v2_test
 */

const assert = require('assert');
const { 
  AssignmentRole, 
  AssignmentStatus, 
  SubjectStatus, 
  StaffStatus, 
  StaffType, 
  TenantStatus, 
  SchoolStatus, 
  AcademicStatus, 
  Gender 
} = require('../dist/index.js');
const { createIsolatedTestClient, createTestMaintenanceClient, verifyLiveTargetConnection } = require('./test-helper.js');

const { prisma, targetDb } = createIsolatedTestClient('schoolos_v2_test');
const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');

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

async function runTeacherAssignmentTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting SchoolOS Teacher Subject Assignment Integrity Tests on verified target: ${targetDb}...\n`);

  const tracked = {
    tenantIds: [],
    schoolIds: [],
    campusIds: [],
    academicYearIds: [],
    classIds: [],
    classArmIds: [],
    subjectIds: [],
    staffProfileIds: [],
    assignmentIds: [],
  };

  try {
    // -------------------------------------------------------------
    // Setup Core Fixtures
    // -------------------------------------------------------------
    const tenant = await prisma.tenant.create({
      data: {
        name: `Assignment Test Tenant ${Date.now()}`,
        slug: `test-tsa-tenant-${Date.now()}`,
        status: TenantStatus.ACTIVE,
      },
    });
    tracked.tenantIds.push(tenant.id);

    const school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: 'Assignment Test School',
        code: `TSA-SCH-${Date.now()}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.schoolIds.push(school.id);

    const campus = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Main Campus',
        code: `MAIN-${Date.now()}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.campusIds.push(campus.id);

    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: '2026/2027 Session',
        code: `AY-${Date.now()}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.academicYearIds.push(academicYear.id);

    const classRoom = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Grade 10',
        code: `G10-${Date.now()}`,
        displayOrder: 1,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(classRoom.id);

    const armA = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: classRoom.id,
        campusId: campus.id,
        name: 'Arm A',
        code: `G10-A-${Date.now()}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(armA.id);

    const subject = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Mathematics',
        normalizedName: 'mathematics',
        code: `MATH-${Date.now()}`,
        normalizedCode: `math-${Date.now()}`.toLowerCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(subject.id);

    const teacher1 = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        primaryCampusId: campus.id,
        staffNumber: `SN-T1-${Date.now()}`,
        firstName: 'Ada',
        lastName: 'Lovelace',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1990-01-01'),
        joiningDate: new Date('2026-09-01'),
        email: `ada.${Date.now()}@example.com`,
        staffType: StaffType.TEACHING,
        status: StaffStatus.ACTIVE,
      },
    });
    tracked.staffProfileIds.push(teacher1.id);

    const teacher2 = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        primaryCampusId: campus.id,
        staffNumber: `SN-T2-${Date.now()}`,
        firstName: 'Alan',
        lastName: 'Turing',
        gender: Gender.MALE,
        dateOfBirth: new Date('1990-01-01'),
        joiningDate: new Date('2026-09-01'),
        email: `alan.${Date.now()}@example.com`,
        staffType: StaffType.TEACHING,
        status: StaffStatus.ACTIVE,
      },
    });
    tracked.staffProfileIds.push(teacher2.id);

    // -------------------------------------------------------------
    // TESTS
    // -------------------------------------------------------------

    await test('1. Create valid active arm-specific assignment', async () => {
      const a = await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          staffProfileId: teacher1.id,
          subjectId: subject.id,
          classId: classRoom.id,
          classArmId: armA.id,
          role: AssignmentRole.PRIMARY,
          status: AssignmentStatus.ACTIVE,
        },
      });
      tracked.assignmentIds.push(a.id);
      assert.strictEqual(a.role, AssignmentRole.PRIMARY);
      assert.strictEqual(a.status, AssignmentStatus.ACTIVE);
      assert.strictEqual(a.classArmId, armA.id);
    });

    await test('2. Reject duplicate active assignment for same teacher on same arm (idx_active_teacher_arm_assignment)', async () => {
      let threw = false;
      try {
        await prisma.teacherSubjectAssignment.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            academicYearId: academicYear.id,
            staffProfileId: teacher1.id,
            subjectId: subject.id,
            classId: classRoom.id,
            classArmId: armA.id,
            role: AssignmentRole.CO_TEACHER, // even different role!
            status: AssignmentStatus.ACTIVE,
          },
        });
      } catch (err) {
        threw = true;
        assert(err.message.includes('Unique constraint failed') || err.message.includes('idx_active_teacher_arm_assignment'));
      }
      assert.strictEqual(threw, true, 'Should reject duplicate teacher on arm');
    });

    await test('3. Reject second active PRIMARY teacher on same arm (idx_active_primary_arm)', async () => {
      let threw = false;
      try {
        await prisma.teacherSubjectAssignment.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            academicYearId: academicYear.id,
            staffProfileId: teacher2.id, // different teacher
            subjectId: subject.id,
            classId: classRoom.id,
            classArmId: armA.id,
            role: AssignmentRole.PRIMARY, // same primary role
            status: AssignmentStatus.ACTIVE,
          },
        });
      } catch (err) {
        threw = true;
        assert(err.message.includes('Unique constraint failed') || err.message.includes('idx_active_primary_arm'));
      }
      assert.strictEqual(threw, true, 'Should reject second active primary teacher on arm');
    });

    await test('4. Allow CO_TEACHER for different teacher on same arm', async () => {
      const co = await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          staffProfileId: teacher2.id,
          subjectId: subject.id,
          classId: classRoom.id,
          classArmId: armA.id,
          role: AssignmentRole.CO_TEACHER,
          status: AssignmentStatus.ACTIVE,
        },
      });
      tracked.assignmentIds.push(co.id);
      assert.strictEqual(co.role, AssignmentRole.CO_TEACHER);
    });

    await test('5. Soft deactivation allows replacement primary teacher', async () => {
      // Deactivate primary assignment
      const primary = await prisma.teacherSubjectAssignment.findFirst({
        where: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          subjectId: subject.id,
          classId: classRoom.id,
          classArmId: armA.id,
          role: AssignmentRole.PRIMARY,
        },
      });
      await prisma.teacherSubjectAssignment.update({
        where: { id: primary.id },
        data: { status: AssignmentStatus.INACTIVE },
      });

      // Now teacher3 can be assigned as PRIMARY without unique index clash
      const teacher3 = await prisma.staffProfile.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          primaryCampusId: campus.id,
          staffNumber: `SN-T3-${Date.now()}`,
          firstName: 'Grace',
          lastName: 'Hopper',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('1990-01-01'),
          joiningDate: new Date('2026-09-01'),
          email: `grace.${Date.now()}@example.com`,
          staffType: StaffType.TEACHING,
          status: StaffStatus.ACTIVE,
        },
      });
      tracked.staffProfileIds.push(teacher3.id);

      const newPrimary = await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          staffProfileId: teacher3.id,
          subjectId: subject.id,
          classId: classRoom.id,
          classArmId: armA.id,
          role: AssignmentRole.PRIMARY,
          status: AssignmentStatus.ACTIVE,
        },
      });
      tracked.assignmentIds.push(newPrimary.id);
      assert.strictEqual(newPrimary.role, AssignmentRole.PRIMARY);
    });

    await test('6. Class-wide assignment partial indexes work (idx_active_teacher_class_wide_assignment, idx_active_primary_class_wide)', async () => {
      const class2 = await prisma.class.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          name: 'Grade 11',
          code: `G11-${Date.now()}`,
          displayOrder: 2,
          status: AcademicStatus.ACTIVE,
        },
      });
      tracked.classIds.push(class2.id);

      // Create class-wide assignment
      const cw = await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          staffProfileId: teacher1.id,
          subjectId: subject.id,
          classId: class2.id,
          classArmId: null,
          role: AssignmentRole.PRIMARY,
          status: AssignmentStatus.ACTIVE,
        },
      });
      tracked.assignmentIds.push(cw.id);
      assert.strictEqual(cw.classArmId, null);

      // Second primary on class-wide fails
      let threwPrimary = false;
      try {
        await prisma.teacherSubjectAssignment.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            academicYearId: academicYear.id,
            staffProfileId: teacher2.id,
            subjectId: subject.id,
            classId: class2.id,
            classArmId: null,
            role: AssignmentRole.PRIMARY,
            status: AssignmentStatus.ACTIVE,
          },
        });
      } catch (err) {
        threwPrimary = true;
        assert(err.message.includes('Unique constraint failed') || err.message.includes('idx_active_primary_class_wide'));
      }
      assert.strictEqual(threwPrimary, true, 'Should reject second active primary teacher on class-wide');

      // Duplicate teacher on class-wide fails
      let threwDup = false;
      try {
        await prisma.teacherSubjectAssignment.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            academicYearId: academicYear.id,
            staffProfileId: teacher1.id,
            subjectId: subject.id,
            classId: class2.id,
            classArmId: null,
            role: AssignmentRole.ASSISTANT,
            status: AssignmentStatus.ACTIVE,
          },
        });
      } catch (err) {
        threwDup = true;
        assert(err.message.includes('Unique constraint failed') || err.message.includes('idx_active_teacher_class_wide_assignment'));
      }
      assert.strictEqual(threwDup, true, 'Should reject duplicate teacher on class-wide');
    });

  } finally {
    console.log('\nTearing down test fixtures...');
    const cleanupClient = maintPrisma || prisma;
    if (tracked.assignmentIds.length > 0) {
      await cleanupClient.teacherSubjectAssignment.deleteMany({ where: { id: { in: tracked.assignmentIds } } });
    }
    if (tracked.subjectIds.length > 0) {
      await cleanupClient.subject.deleteMany({ where: { id: { in: tracked.subjectIds } } });
    }
    if (tracked.staffProfileIds.length > 0) {
      await cleanupClient.staffProfile.deleteMany({ where: { id: { in: tracked.staffProfileIds } } });
    }
    if (tracked.classArmIds.length > 0) {
      await cleanupClient.classArm.deleteMany({ where: { id: { in: tracked.classArmIds } } });
    }
    if (tracked.classIds.length > 0) {
      await cleanupClient.class.deleteMany({ where: { id: { in: tracked.classIds } } });
    }
    if (tracked.academicYearIds.length > 0) {
      await cleanupClient.academicYear.deleteMany({ where: { id: { in: tracked.academicYearIds } } });
    }
    if (tracked.campusIds.length > 0) {
      await cleanupClient.campus.deleteMany({ where: { id: { in: tracked.campusIds } } });
    }
    if (tracked.schoolIds.length > 0) {
      await cleanupClient.school.deleteMany({ where: { id: { in: tracked.schoolIds } } });
    }
    if (tracked.tenantIds.length > 0) {
      await cleanupClient.tenant.deleteMany({ where: { id: { in: tracked.tenantIds } } });
    }
    if (maintPrisma) {
      await maintPrisma.$disconnect();
    }
    await prisma.$disconnect();
    console.log('Teardown complete.\n');
  }

  console.log('======================================================');
  console.log(`Teacher Subject Assignment Integrity Tests: ${passed}/${total} PASSED`);
  console.log('======================================================\n');
  if (passed !== total) {
    process.exit(1);
  }
}

runTeacherAssignmentTests().catch((err) => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});
