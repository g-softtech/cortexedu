/**
 * SchoolOS Academic Structure Database Integrity Tests
 * Targets dedicated local development database: schoolos_v2_dev
 */

const assert = require('assert');
const { PrismaClient, AcademicStatus, SchoolStatus, TenantStatus } = require('../dist/index.js');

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

async function runAcademicTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting SchoolOS Academic Structure Integrity Tests on verified target: ${targetDb}...\n`);

  try {
    // Setup test tenant, 2 schools, and campuses
    const tenant = await prisma.tenant.upsert({
      where: { slug: 'academic-test-trust' },
      update: {},
      create: { name: 'Academic Test Trust', slug: 'academic-test-trust', status: TenantStatus.ACTIVE }
    });

    const schoolA = await prisma.school.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: 'ACAD-A' } },
      update: {},
      create: { tenantId: tenant.id, name: 'Academic School A', code: 'ACAD-A', status: SchoolStatus.ACTIVE }
    });

    const schoolB = await prisma.school.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: 'ACAD-B' } },
      update: {},
      create: { tenantId: tenant.id, name: 'Academic School B', code: 'ACAD-B', status: SchoolStatus.ACTIVE }
    });

    const campusA1 = await prisma.campus.upsert({
      where: { schoolId_code: { schoolId: schoolA.id, code: 'CAMP-A1' } },
      update: {},
      create: { tenantId: tenant.id, schoolId: schoolA.id, name: 'Campus A1', code: 'CAMP-A1', status: SchoolStatus.ACTIVE }
    });

    const campusB1 = await prisma.campus.upsert({
      where: { schoolId_code: { schoolId: schoolB.id, code: 'CAMP-B1' } },
      update: {},
      create: { tenantId: tenant.id, schoolId: schoolB.id, name: 'Campus B1', code: 'CAMP-B1', status: SchoolStatus.ACTIVE }
    });

    // -------------------------------------------------------------------------
    // TEST 1: Academic Year Creation & School Scoping
    // -------------------------------------------------------------------------
    let year2026;
    await test('Academic Year creation scoped to School and Tenant', async () => {
      year2026 = await prisma.academicYear.upsert({
        where: { schoolId_code: { schoolId: schoolA.id, code: '2026-2027' } },
        update: { isCurrent: true },
        create: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          name: '2026/2027 Academic Session',
          code: '2026-2027',
          startDate: new Date('2026-09-01'),
          endDate: new Date('2027-07-20'),
          isCurrent: true,
          status: AcademicStatus.ACTIVE
        }
      });
      assert.ok(year2026.id);
      assert.strictEqual(year2026.schoolId, schoolA.id);
      assert.strictEqual(year2026.isCurrent, true);
    });

    // -------------------------------------------------------------------------
    // TEST 2: Per-School Academic Year Code Uniqueness
    // -------------------------------------------------------------------------
    await test('Duplicate Academic Year code within same school is rejected', async () => {
      let threw = false;
      try {
        await prisma.academicYear.create({
          data: {
            tenantId: tenant.id,
            schoolId: schoolA.id,
            name: 'Conflicting Session',
            code: '2026-2027', // Duplicate code in school A!
            startDate: new Date('2026-09-01'),
            endDate: new Date('2027-07-20')
          }
        });
      } catch (err) {
        threw = true;
      }
      assert.strictEqual(threw, true, 'Unique constraint (schoolId, code) must reject duplicate year code');
    });

    // -------------------------------------------------------------------------
    // TEST 3: Academic Term Creation & Hierarchy
    // -------------------------------------------------------------------------
    let term1, term2;
    await test('Academic Term creation under authorized Academic Year and School', async () => {
      term1 = await prisma.academicTerm.upsert({
        where: { academicYearId_code: { academicYearId: year2026.id, code: 'TERM-1' } },
        update: { isCurrent: true },
        create: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          academicYearId: year2026.id,
          name: 'First Term',
          code: 'TERM-1',
          startDate: new Date('2026-09-01'),
          endDate: new Date('2026-12-15'),
          isCurrent: true,
          status: AcademicStatus.ACTIVE
        }
      });
      assert.ok(term1.id);
      assert.strictEqual(term1.academicYearId, year2026.id);

      term2 = await prisma.academicTerm.upsert({
        where: { academicYearId_code: { academicYearId: year2026.id, code: 'TERM-2' } },
        update: {},
        create: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          academicYearId: year2026.id,
          name: 'Second Term',
          code: 'TERM-2',
          startDate: new Date('2027-01-10'),
          endDate: new Date('2027-04-10'),
          isCurrent: false,
          status: AcademicStatus.ACTIVE
        }
      });
      assert.ok(term2.id);
    });

    // -------------------------------------------------------------------------
    // TEST 4: NEGATIVE TEST - Cross-School Term Assignment Rejection
    // -------------------------------------------------------------------------
    await test('Composite FK rejects Academic Term with mismatched School and Year', async () => {
      // Attempting to create term for School B with Year belonging to School A
      let threw = false;
      try {
        await prisma.academicTerm.create({
          data: {
            tenantId: tenant.id,
            schoolId: schoolB.id, // School B!
            academicYearId: year2026.id, // Belongs to School A!
            name: 'Illicit Term',
            code: 'ILLICIT',
            startDate: new Date('2026-09-01'),
            endDate: new Date('2026-12-15')
          }
        });
      } catch (err) {
        threw = true;
      }
      assert.strictEqual(threw, true, 'Composite FK (tenantId, schoolId, academicYearId) must reject mismatched term');
    });

    // -------------------------------------------------------------------------
    // TEST 5: Class Creation Scoped to School
    // -------------------------------------------------------------------------
    let classSS1;
    await test('Class creation scoped to authorized School', async () => {
      classSS1 = await prisma.class.upsert({
        where: { schoolId_code: { schoolId: schoolA.id, code: 'SS1' } },
        update: {},
        create: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          name: 'Senior Secondary 1',
          code: 'SS1',
          displayOrder: 1,
          status: AcademicStatus.ACTIVE
        }
      });
      assert.ok(classSS1.id);
      assert.strictEqual(classSS1.schoolId, schoolA.id);
    });

    // -------------------------------------------------------------------------
    // TEST 6: Class Arm Creation with Campus Assignment
    // -------------------------------------------------------------------------
    let armGold;
    await test('Class Arm creation under Class and assigned to authorized Campus', async () => {
      armGold = await prisma.classArm.upsert({
        where: { classId_code: { classId: classSS1.id, code: 'SS1-GOLD' } },
        update: {},
        create: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          classId: classSS1.id,
          campusId: campusA1.id, // Campus A1 belongs to School A
          name: 'Gold',
          code: 'SS1-GOLD',
          capacity: 35,
          status: AcademicStatus.ACTIVE
        }
      });
      assert.ok(armGold.id);
      assert.strictEqual(armGold.campusId, campusA1.id);
      assert.strictEqual(armGold.classId, classSS1.id);
    });

    // -------------------------------------------------------------------------
    // TEST 7: NEGATIVE TEST - Cross-School Campus Class Arm Rejection
    // -------------------------------------------------------------------------
    await test('Composite FK rejects Class Arm assigned to Campus belonging to another School', async () => {
      // Attempting to assign Campus B1 (belongs to School B) to Class Arm in School A
      let threw = false;
      try {
        await prisma.classArm.create({
          data: {
            tenantId: tenant.id,
            schoolId: schoolA.id,
            classId: classSS1.id,
            campusId: campusB1.id, // Campus belongs to School B!
            name: 'Illicit Arm',
            code: 'SS1-ILLICIT',
            capacity: 30
          }
        });
      } catch (err) {
        threw = true;
      }
      assert.strictEqual(threw, true, 'Composite FK (tenantId, schoolId, campusId) must reject cross-school campus arm assignment');
    });

    // -------------------------------------------------------------------------
    // TEST 8: NEGATIVE TEST - Cross-School Class Arm Class Mismatch Rejection
    // -------------------------------------------------------------------------
    await test('Composite FK rejects Class Arm pointing to Class from another School', async () => {
      // Create a class in School B
      const classB = await prisma.class.upsert({
        where: { schoolId_code: { schoolId: schoolB.id, code: 'JSS1' } },
        update: {},
        create: {
          tenantId: tenant.id,
          schoolId: schoolB.id,
          name: 'Junior Secondary 1',
          code: 'JSS1'
        }
      });

      // Attempting to create an Arm in School A referencing Class in School B
      let threw = false;
      try {
        await prisma.classArm.create({
          data: {
            tenantId: tenant.id,
            schoolId: schoolA.id, // School A!
            classId: classB.id, // Belongs to School B!
            name: 'Mismatched Arm',
            code: 'MISMATCH-1'
          }
        });
      } catch (err) {
        threw = true;
      }
      assert.strictEqual(threw, true, 'Composite FK (tenantId, schoolId, classId) must reject cross-school class reference');
    });

    console.log(`\n===============================================================`);
    console.log(`ALL ${passed}/${total} ACADEMIC STRUCTURE INTEGRITY TESTS PASSED!`);
    console.log(`===============================================================\n`);

  } finally {
    await prisma.$disconnect();
  }
}

runAcademicTests().then(() => process.exit(0)).catch(err => {
  console.error('\nACADEMIC TEST RUN FAILED:', err);
  process.exit(1);
});
