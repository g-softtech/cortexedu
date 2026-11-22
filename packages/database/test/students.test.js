/**
 * SchoolOS Student Directory & Guardian Linking Integrity Test Suite (Step 5A)
 * Targets dedicated local development database: schoolos_v2_dev
 */

const assert = require('assert');
const { 
  PrismaClient, 
  PlatformRole, 
  TenantStatus, 
  SchoolStatus, 
  StudentStatus, 
  Gender, 
  GuardianRelationship 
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

async function runStudentTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting SchoolOS Student & Guardian Integrity Tests on verified target: ${targetDb}...\n`);

  try {
    // Setup test tenant, 2 schools, and campuses
    const tenant = await prisma.tenant.upsert({
      where: { slug: 'test-student-tenant' },
      update: {},
      create: {
        name: 'Test Student Org',
        slug: 'test-student-tenant',
        status: TenantStatus.ACTIVE,
      }
    });

    const otherTenant = await prisma.tenant.upsert({
      where: { slug: 'other-student-tenant' },
      update: {},
      create: {
        name: 'Other Student Org',
        slug: 'other-student-tenant',
        status: TenantStatus.ACTIVE,
      }
    });

    const schoolA = await prisma.school.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: 'SCH-A' } },
      update: {},
      create: {
        tenantId: tenant.id,
        name: 'Student High School A',
        code: 'SCH-A',
        status: SchoolStatus.ACTIVE,
      }
    });

    const schoolB = await prisma.school.upsert({
      where: { tenantId_code: { tenantId: tenant.id, code: 'SCH-B' } },
      update: {},
      create: {
        tenantId: tenant.id,
        name: 'Student Elementary School B',
        code: 'SCH-B',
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

    // Clean previous test runs for these schools using maintenance client for privileged cleanup
    const cleanupClient = maintPrisma || prisma;
    await cleanupClient.studentGuardian.deleteMany({ where: { tenantId: tenant.id } });
    await cleanupClient.student.deleteMany({ where: { tenantId: tenant.id } });
    await cleanupClient.guardian.deleteMany({ where: { tenantId: tenant.id } });
    await cleanupClient.schoolSequence.deleteMany({ where: { tenantId: tenant.id } });

    // -------------------------------------------------------------------------
    // TEST 1: Student Creation Scoped to Tenant & School
    // -------------------------------------------------------------------------
    let studentA1;
    await test('Student creation scoped to School and Tenant with valid studentNumber', async () => {
      studentA1 = await prisma.student.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          currentCampusId: campusA.id,
          studentNumber: 'SCH-A/2026/0001',
          firstName: 'Emeka',
          lastName: 'Okonkwo',
          middleName: 'Chidi',
          gender: Gender.MALE,
          admissionDate: new Date('2026-09-01T00:00:00.000Z'),
          status: StudentStatus.ACTIVE,
        }
      });

      assert.strictEqual(studentA1.studentNumber, 'SCH-A/2026/0001');
      assert.strictEqual(studentA1.schoolId, schoolA.id);
      assert.strictEqual(studentA1.currentCampusId, campusA.id);
    });

    // -------------------------------------------------------------------------
    // TEST 2: Unique Student Number within School
    // -------------------------------------------------------------------------
    await test('Duplicate studentNumber in the same school is rejected', async () => {
      let threw = false;
      try {
        await prisma.student.create({
          data: {
            tenantId: tenant.id,
            schoolId: schoolA.id,
            studentNumber: 'SCH-A/2026/0001', // duplicate in School A
            firstName: 'Amara',
            lastName: 'Eze',
            gender: Gender.FEMALE,
            admissionDate: new Date('2026-09-01T00:00:00.000Z'),
            status: StudentStatus.ACTIVE,
          }
        });
      } catch (err) {
        threw = true;
        assert.ok(err.message.includes('Unique constraint failed') || err.code === 'P2002');
      }
      assert.ok(threw, 'Must reject duplicate studentNumber in same school');
    });

    // -------------------------------------------------------------------------
    // TEST 3: Same Student Number Allowed in Different School
    // -------------------------------------------------------------------------
    await test('Same studentNumber is permitted in a different school', async () => {
      const studentB1 = await prisma.student.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolB.id,
          studentNumber: 'SCH-A/2026/0001', // same number, but in School B
          firstName: 'Fatima',
          lastName: 'Abubakar',
          gender: Gender.FEMALE,
          admissionDate: new Date('2026-09-01T00:00:00.000Z'),
          status: StudentStatus.ACTIVE,
        }
      });
      assert.strictEqual(studentB1.schoolId, schoolB.id);
      assert.strictEqual(studentB1.studentNumber, 'SCH-A/2026/0001');
    });

    // -------------------------------------------------------------------------
    // TEST 4: Composite FK Rejects Mismatched School and Campus
    // -------------------------------------------------------------------------
    await test('Composite FK rejects Student assigned to Campus belonging to another School', async () => {
      let threw = false;
      try {
        await prisma.student.create({
          data: {
            tenantId: tenant.id,
            schoolId: schoolA.id,
            currentCampusId: campusB.id, // Campus Beta belongs to School B!
            studentNumber: 'SCH-A/2026/0002',
            firstName: 'Zainab',
            lastName: 'Bello',
            gender: Gender.FEMALE,
            admissionDate: new Date('2026-09-01T00:00:00.000Z'),
            status: StudentStatus.ACTIVE,
          }
        });
      } catch (err) {
        threw = true;
        assert.ok(err.message.includes('Foreign key constraint failed') || err.code === 'P2003');
      }
      assert.ok(threw, 'Must reject campus mismatch via composite foreign key');
    });

    // -------------------------------------------------------------------------
    // TEST 5: Guardian Creation Scoped to Tenant
    // -------------------------------------------------------------------------
    let guardianA, guardianB;
    await test('Guardian creation scoped to Tenant', async () => {
      guardianA = await prisma.guardian.create({
        data: {
          tenantId: tenant.id,
          firstName: 'Chief Ngozi',
          lastName: 'Okonkwo',
          email: 'ngozi.okonkwo@family.test',
          phone: '+2348030001111',
          occupation: 'Civil Engineer',
          address: '14 Victoria Island, Lagos'
        }
      });

      guardianB = await prisma.guardian.create({
        data: {
          tenantId: tenant.id,
          firstName: 'Dr. Ifeanyi',
          lastName: 'Okonkwo',
          email: 'ifeanyi.okonkwo@family.test',
          phone: '+2348030002222',
          occupation: 'Medical Doctor'
        }
      });

      assert.strictEqual(guardianA.tenantId, tenant.id);
      assert.strictEqual(guardianB.tenantId, tenant.id);
    });

    // -------------------------------------------------------------------------
    // TEST 6: Student-Guardian Linking with Primary Designation
    // -------------------------------------------------------------------------
    await test('Link primary guardian to student', async () => {
      const linkA = await prisma.studentGuardian.create({
        data: {
          tenantId: tenant.id,
          studentId: studentA1.id,
          guardianId: guardianA.id,
          relationship: GuardianRelationship.FATHER,
          isPrimary: true,
          isEmergencyContact: true,
        }
      });

      assert.strictEqual(linkA.isPrimary, true);
      assert.strictEqual(linkA.relationship, GuardianRelationship.FATHER);
    });

    // -------------------------------------------------------------------------
    // TEST 7: Partial Unique Index Rejects Duplicate Primary Guardian
    // -------------------------------------------------------------------------
    await test('Partial Unique Index rejects second primary guardian for same student', async () => {
      let threw = false;
      try {
        await prisma.studentGuardian.create({
          data: {
            tenantId: tenant.id,
            studentId: studentA1.id,
            guardianId: guardianB.id,
            relationship: GuardianRelationship.MOTHER,
            isPrimary: true, // Second primary guardian for studentA1!
            isEmergencyContact: true,
          }
        });
      } catch (err) {
        threw = true;
        assert.ok(err.message.includes('student_guardians_primary_idx') || err.message.includes('Unique constraint failed') || err.code === 'P2002');
      }
      assert.ok(threw, 'Must reject multiple primary guardians via partial unique index');
    });

    // -------------------------------------------------------------------------
    // TEST 8: Multiple Non-Primary Guardians Allowed
    // -------------------------------------------------------------------------
    await test('Non-primary guardian linking succeeds for the same student', async () => {
      const linkB = await prisma.studentGuardian.create({
        data: {
          tenantId: tenant.id,
          studentId: studentA1.id,
          guardianId: guardianB.id,
          relationship: GuardianRelationship.MOTHER,
          isPrimary: false,
          isEmergencyContact: true,
        }
      });
      assert.strictEqual(linkB.isPrimary, false);
      assert.strictEqual(linkB.relationship, GuardianRelationship.MOTHER);
    });

    // -------------------------------------------------------------------------
    // TEST 9: Concurrency-Safe Sequence Generation via Atomic DB Query
    // -------------------------------------------------------------------------
    await test('Concurrency-safe sequence generation via SchoolSequence table', async () => {
      const prefix = 'STUDENT';
      const year = 2026;
      const schoolId = schoolA.id;
      const tenantId = tenant.id;

      const generatedNumbers = [];
      for (let i = 0; i < 5; i++) {
        const result = await prisma.$queryRawUnsafe(`
          INSERT INTO "school_sequences" ("id", "tenantId", "schoolId", "prefix", "year", "currentValue", "createdAt", "updatedAt")
          VALUES (gen_random_uuid(), '${tenantId}', '${schoolId}', '${prefix}', ${year}, 1, NOW(), NOW())
          ON CONFLICT ("schoolId", "prefix", "year")
          DO UPDATE SET "currentValue" = "school_sequences"."currentValue" + 1, "updatedAt" = NOW()
          RETURNING "currentValue";
        `);
        const nextVal = result[0].currentValue;
        const studentNumber = `DHS/${year}/${String(nextVal).padStart(4, '0')}`;
        generatedNumbers.push(studentNumber);
      }

      assert.deepStrictEqual(generatedNumbers, [
        'DHS/2026/0001',
        'DHS/2026/0002',
        'DHS/2026/0003',
        'DHS/2026/0004',
        'DHS/2026/0005',
      ]);
    });

    // -------------------------------------------------------------------------
    // TEST 10: Composite FK Rejects Cross-Tenant Student Creation
    // -------------------------------------------------------------------------
    await test('Composite FK rejects Student with mismatched Tenant and School', async () => {
      let threw = false;
      try {
        await prisma.student.create({
          data: {
            tenantId: otherTenant.id, // Mismatched tenant!
            schoolId: schoolA.id,
            studentNumber: 'SCH-A/2026/9999',
            firstName: 'Hassan',
            lastName: 'Musa',
            gender: Gender.MALE,
            admissionDate: new Date('2026-09-01T00:00:00.000Z'),
            status: StudentStatus.ACTIVE,
          }
        });
      } catch (err) {
        threw = true;
        assert.ok(err.message.includes('Foreign key constraint failed') || err.code === 'P2003');
      }
      assert.ok(threw, 'Must reject cross-tenant student assignment');
    });

    console.log(`\n===============================================================`);
    console.log(`ALL ${passed}/${total} STUDENT & GUARDIAN INTEGRITY TESTS PASSED!`);
    console.log(`===============================================================\n`);

  } finally {
    if (maintPrisma) {
      await maintPrisma.$disconnect();
    }
    await prisma.$disconnect();
  }
}

runStudentTests().catch(err => {
  console.error('\nSTUDENT INTEGRITY TEST RUN FAILED:', err);
  process.exit(1);
});
