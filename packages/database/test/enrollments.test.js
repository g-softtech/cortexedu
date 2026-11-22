/**
 * SchoolOS Student Enrollments, Class Placements & Rosters Integrity Test Suite (Step 5B)
 * Targets dedicated local development database: schoolos_v2_dev
 */

const assert = require('assert');
const { 
  PrismaClient, 
  TenantStatus, 
  SchoolStatus, 
  AcademicStatus, 
  StudentStatus, 
  Gender, 
  EnrollmentStatus 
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

async function runEnrollmentTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting SchoolOS Student Enrollment & Placement Integrity Tests on verified target: ${targetDb}...\n`);

  try {
    // 1. Setup Test Tenant, 2 Schools, Campuses, Academic Years, Classes, Arms, and Student
    const tenant = await prisma.tenant.upsert({
      where: { slug: 'test-enrollment-tenant' },
      update: {},
      create: {
        name: 'Enrollment Test Organization',
        slug: 'test-enrollment-tenant',
        status: TenantStatus.ACTIVE,
      }
    });

    const otherTenant = await prisma.tenant.upsert({
      where: { slug: 'other-enrollment-tenant' },
      update: {},
      create: {
        name: 'Other Enrollment Org',
        slug: 'other-enrollment-tenant',
        status: TenantStatus.ACTIVE,
      }
    });

    const schoolA = await prisma.school.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: 'ENR-SCH-A' } },
      update: {},
      create: {
        tenantId: tenant.id,
        name: 'Enrollment High School A',
        code: 'ENR-SCH-A',
        status: SchoolStatus.ACTIVE,
      }
    });

    const schoolB = await prisma.school.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: 'ENR-SCH-B' } },
      update: {},
      create: {
        tenantId: tenant.id,
        name: 'Enrollment High School B',
        code: 'ENR-SCH-B',
        status: SchoolStatus.ACTIVE,
      }
    });

    const campusA = await prisma.campus.upsert({
      where: { schoolId_code: { schoolId: schoolA.id, code: 'CAMP-A' } },
      update: {},
      create: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: 'Campus Alpha',
        code: 'CAMP-A',
        status: SchoolStatus.ACTIVE,
      }
    });

    const campusB = await prisma.campus.upsert({
      where: { schoolId_code: { schoolId: schoolB.id, code: 'CAMP-B' } },
      update: {},
      create: {
        tenantId: tenant.id,
        schoolId: schoolB.id,
        name: 'Campus Beta',
        code: 'CAMP-B',
        status: SchoolStatus.ACTIVE,
      }
    });

    const year2026 = await prisma.academicYear.upsert({
      where: { schoolId_code: { schoolId: schoolA.id, code: '2026-2027' } },
      update: {},
      create: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: '2026/2027 Academic Session',
        code: '2026-2027',
        startDate: new Date('2026-09-01T00:00:00.000Z'),
        endDate: new Date('2027-07-31T00:00:00.000Z'),
        isCurrent: true,
        status: AcademicStatus.ACTIVE,
      }
    });

    const year2027 = await prisma.academicYear.upsert({
      where: { schoolId_code: { schoolId: schoolA.id, code: '2027-2028' } },
      update: {},
      create: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: '2027/2028 Academic Session',
        code: '2027-2028',
        startDate: new Date('2027-09-01T00:00:00.000Z'),
        endDate: new Date('2028-07-31T00:00:00.000Z'),
        isCurrent: false,
        status: AcademicStatus.ACTIVE,
      }
    });

    const classSS1 = await prisma.class.upsert({
      where: { schoolId_code: { schoolId: schoolA.id, code: 'SS1' } },
      update: {},
      create: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: 'Senior Secondary 1',
        code: 'SS1',
        displayOrder: 1,
        status: AcademicStatus.ACTIVE,
      }
    });

    const classSS2 = await prisma.class.upsert({
      where: { schoolId_code: { schoolId: schoolA.id, code: 'SS2' } },
      update: {},
      create: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: 'Senior Secondary 2',
        code: 'SS2',
        displayOrder: 2,
        status: AcademicStatus.ACTIVE,
      }
    });

    const armSS1A = await prisma.classArm.upsert({
      where: { classId_code: { classId: classSS1.id, code: 'SS1-GOLD' } },
      update: {},
      create: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        classId: classSS1.id,
        campusId: campusA.id,
        name: 'Gold Arm',
        code: 'SS1-GOLD',
        capacity: 35,
        status: AcademicStatus.ACTIVE,
      }
    });

    const armSS1B = await prisma.classArm.upsert({
      where: { classId_code: { classId: classSS1.id, code: 'SS1-SILVER' } },
      update: {},
      create: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        classId: classSS1.id,
        campusId: campusA.id,
        name: 'Silver Arm',
        code: 'SS1-SILVER',
        capacity: 35,
        status: AcademicStatus.ACTIVE,
      }
    });

    const student = await prisma.student.upsert({
      where: { schoolId_studentNumber: { schoolId: schoolA.id, studentNumber: 'ENR/2026/0001' } },
      update: {},
      create: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: 'ENR/2026/0001',
        firstName: 'Emeka',
        lastName: 'Eze',
        gender: Gender.MALE,
        admissionDate: new Date('2026-09-01T00:00:00.000Z'),
        status: StudentStatus.ACTIVE,
        currentCampusId: campusA.id,
      }
    });

    // Clean up test enrollments from previous runs using maintenance client for privileged cleanup
    const cleanupClient = maintPrisma || prisma;
    await cleanupClient.studentEnrollment.deleteMany({
      where: { studentId: student.id }
    });

    // -------------------------------------------------------------------------
    // TEST 1: Create Valid Student Enrollment
    // -------------------------------------------------------------------------
    let enrollment1;
    await test('Create valid student enrollment scoped to Tenant, School, Year, Class, Arm, Campus', async () => {
      enrollment1 = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          studentId: student.id,
          academicYearId: year2026.id,
          classId: classSS1.id,
          classArmId: armSS1A.id,
          campusId: campusA.id,
          status: EnrollmentStatus.ACTIVE,
          enrollmentDate: new Date('2026-09-01T00:00:00.000Z'),
        }
      });

      assert.ok(enrollment1.id);
      assert.strictEqual(enrollment1.status, EnrollmentStatus.ACTIVE);
      assert.strictEqual(enrollment1.studentId, student.id);
      assert.strictEqual(enrollment1.classId, classSS1.id);
      assert.strictEqual(enrollment1.classArmId, armSS1A.id);
    });

    // -------------------------------------------------------------------------
    // TEST 2: Partial Unique Index Rejects Second ACTIVE Enrollment in Same Year
    // -------------------------------------------------------------------------
    await test('Partial Unique Index rejects second ACTIVE enrollment for same student in same session', async () => {
      let threw = false;
      try {
        await prisma.studentEnrollment.create({
          data: {
            tenantId: tenant.id,
            schoolId: schoolA.id,
            studentId: student.id,
            academicYearId: year2026.id, // Same academic year!
            classId: classSS1.id,
            classArmId: armSS1B.id,
            campusId: campusA.id,
            status: EnrollmentStatus.ACTIVE, // Second active!
            enrollmentDate: new Date('2026-09-05T00:00:00.000Z'),
          }
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.message.includes('student_enrollments_single_active_idx') ||
          err.message.includes('Unique constraint failed') ||
          err.code === 'P2002',
          `Unexpected error: ${err.message}`
        );
      }
      assert.ok(threw, 'Must reject duplicate active enrollment via partial unique index');
    });

    // -------------------------------------------------------------------------
    // TEST 3: Atomic Transfer Lifecycle (Transition to TRANSFERRED, Create new ACTIVE)
    // -------------------------------------------------------------------------
    await test('Atomic transfer transitions old enrollment to TRANSFERRED and creates new ACTIVE enrollment', async () => {
      const transferDate = new Date('2026-10-15T00:00:00.000Z');
      const transferReason = 'Moved to Silver Arm due to track specialization';

      const [updatedOld, newEnrollment] = await prisma.$transaction([
        prisma.studentEnrollment.update({
          where: { id: enrollment1.id },
          data: {
            status: EnrollmentStatus.TRANSFERRED,
            exitDate: transferDate,
            exitReason: transferReason,
          }
        }),
        prisma.studentEnrollment.create({
          data: {
            tenantId: tenant.id,
            schoolId: schoolA.id,
            studentId: student.id,
            academicYearId: year2026.id,
            classId: classSS1.id,
            classArmId: armSS1B.id,
            campusId: campusA.id,
            status: EnrollmentStatus.ACTIVE,
            enrollmentDate: transferDate,
          }
        })
      ]);

      assert.strictEqual(updatedOld.status, EnrollmentStatus.TRANSFERRED);
      assert.strictEqual(updatedOld.exitReason, transferReason);
      assert.strictEqual(newEnrollment.status, EnrollmentStatus.ACTIVE);
      assert.strictEqual(newEnrollment.classArmId, armSS1B.id);

      // Verify two enrollment records now exist for this student in year 2026 (one TRANSFERRED, one ACTIVE)
      const enrollments = await prisma.studentEnrollment.findMany({
        where: { studentId: student.id, academicYearId: year2026.id }
      });
      assert.strictEqual(enrollments.length, 2);
    });

    // -------------------------------------------------------------------------
    // TEST 4: Active Enrollment Allowed in Different Academic Session
    // -------------------------------------------------------------------------
    await test('Active enrollment permitted in a subsequent academic session for same student', async () => {
      const enrollment2027 = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          studentId: student.id,
          academicYearId: year2027.id, // Year 2027/2028
          classId: classSS2.id,
          campusId: campusA.id,
          status: EnrollmentStatus.ACTIVE,
          enrollmentDate: new Date('2027-09-01T00:00:00.000Z'),
        }
      });

      assert.ok(enrollment2027.id);
      assert.strictEqual(enrollment2027.status, EnrollmentStatus.ACTIVE);
      assert.strictEqual(enrollment2027.academicYearId, year2027.id);
    });

    // -------------------------------------------------------------------------
    // TEST 5: Composite FK Rejects Mismatched School & Student
    // -------------------------------------------------------------------------
    await test('Composite FK rejects enrollment pointing to Student from another School', async () => {
      let threw = false;
      try {
        await prisma.studentEnrollment.create({
          data: {
            tenantId: tenant.id,
            schoolId: schoolB.id, // School B
            studentId: student.id, // Student belongs to School A!
            academicYearId: year2026.id,
            classId: classSS1.id,
            campusId: campusB.id,
            status: EnrollmentStatus.ACTIVE,
          }
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.message.includes('Foreign key constraint') || 
          err.message.includes('violated') || 
          err.message.includes('failed') || 
          err.code === 'P2003',
          `Unexpected: code=${err.code}, msg=${err.message}`
        );
      }
      assert.ok(threw, 'Must reject mismatched student/school enrollment via composite FK');
    });

    // -------------------------------------------------------------------------
    // TEST 6: Composite FK Rejects Mismatched School & Class
    // -------------------------------------------------------------------------
    await test('Composite FK rejects enrollment pointing to Class from another School', async () => {
      let threw = false;
      try {
        const yearB = await prisma.academicYear.upsert({
          where: { schoolId_code: { schoolId: schoolB.id, code: '2026-2027-B' } },
          update: {},
          create: {
            tenantId: tenant.id,
            schoolId: schoolB.id,
            name: '2026/2027 Academic Session B',
            code: '2026-2027-B',
            startDate: new Date('2026-09-01T00:00:00.000Z'),
            endDate: new Date('2027-07-31T00:00:00.000Z'),
            isCurrent: true,
            status: AcademicStatus.ACTIVE,
          }
        });

        const studentB = await prisma.student.upsert({
          where: { schoolId_studentNumber: { schoolId: schoolB.id, studentNumber: 'ENR-B/2026/0001' } },
          update: {},
          create: {
            tenantId: tenant.id,
            schoolId: schoolB.id,
            studentNumber: 'ENR-B/2026/0001',
            firstName: 'Zainab',
            lastName: 'Aliyu',
            gender: Gender.FEMALE,
            admissionDate: new Date('2026-09-01T00:00:00.000Z'),
            status: StudentStatus.ACTIVE,
            currentCampusId: campusB.id,
          }
        });

        await prisma.studentEnrollment.create({
          data: {
            tenantId: tenant.id,
            schoolId: schoolB.id,
            studentId: studentB.id,
            academicYearId: yearB.id,
            classId: classSS1.id, // Class belongs to School A!
            campusId: campusB.id,
            status: EnrollmentStatus.COMPLETED,
          }
        });
      } catch (err) {
        threw = true;
        assert.ok(err.message.includes('Foreign key constraint') || err.message.includes('violated') || err.code === 'P2003');
      }
      assert.ok(threw, 'Must reject class from another school via composite FK');
    });

    // -------------------------------------------------------------------------
    // TEST 7: Composite FK Rejects Mismatched School & Campus
    // -------------------------------------------------------------------------
    await test('Composite FK rejects enrollment pointing to Campus from another School', async () => {
      let threw = false;
      try {
        await prisma.studentEnrollment.create({
          data: {
            tenantId: tenant.id,
            schoolId: schoolA.id,
            studentId: student.id,
            academicYearId: year2026.id,
            classId: classSS1.id,
            campusId: campusB.id, // Campus B belongs to School B!
            status: EnrollmentStatus.COMPLETED,
          }
        });
      } catch (err) {
        threw = true;
        assert.ok(err.message.includes('Foreign key constraint') || err.message.includes('violated') || err.code === 'P2003');
      }
      assert.ok(threw, 'Must reject campus from another school via composite FK');
    });

    // -------------------------------------------------------------------------
    // TEST 8: Composite FK Rejects Cross-Tenant Enrollment
    // -------------------------------------------------------------------------
    await test('Composite FK rejects enrollment pointing to Tenant mismatch', async () => {
      let threw = false;
      try {
        await prisma.studentEnrollment.create({
          data: {
            tenantId: otherTenant.id, // Other tenant!
            schoolId: schoolA.id,
            studentId: student.id,
            academicYearId: year2026.id,
            classId: classSS1.id,
            campusId: campusA.id,
            status: EnrollmentStatus.COMPLETED,
          }
        });
      } catch (err) {
        threw = true;
        assert.ok(err.message.includes('Foreign key constraint') || err.message.includes('violated') || err.code === 'P2003');
      }
      assert.ok(threw, 'Must reject cross-tenant enrollment via composite FK');
    });

    // -------------------------------------------------------------------------
    // TEST 9: Withdrawal Lifecycle Transition
    // -------------------------------------------------------------------------
    await test('Withdrawal transitions active enrollment to WITHDRAWN with exit metadata', async () => {
      const exitDate = new Date('2026-11-01T00:00:00.000Z');
      const exitReason = 'Family relocated to another state';

      // Find active enrollment
      const activeEnrollment = await prisma.studentEnrollment.findFirst({
        where: { studentId: student.id, academicYearId: year2026.id, status: EnrollmentStatus.ACTIVE }
      });
      assert.ok(activeEnrollment);

      const withdrawn = await prisma.studentEnrollment.update({
        where: { id: activeEnrollment.id },
        data: {
          status: EnrollmentStatus.WITHDRAWN,
          exitDate,
          exitReason,
          notes: 'Formal clearance completed',
        }
      });

      assert.strictEqual(withdrawn.status, EnrollmentStatus.WITHDRAWN);
      assert.strictEqual(withdrawn.exitReason, exitReason);

      // Verify no ACTIVE enrollment remains for year 2026
      const remainingActive = await prisma.studentEnrollment.findFirst({
        where: { studentId: student.id, academicYearId: year2026.id, status: EnrollmentStatus.ACTIVE }
      });
      assert.strictEqual(remainingActive, null);
    });

    console.log(`\n===============================================================`);
    console.log(`ALL ${passed}/${total} STUDENT ENROLLMENT INTEGRITY TESTS PASSED!`);
    console.log(`===============================================================\n`);

  } finally {
    if (maintPrisma) {
      await maintPrisma.$disconnect();
    }
    await prisma.$disconnect();
  }
}

runEnrollmentTests().catch(err => {
  console.error('\nENROLLMENT INTEGRITY TEST RUN FAILED:', err);
  process.exit(1);
});
