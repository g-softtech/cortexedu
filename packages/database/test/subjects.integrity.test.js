/**
 * SchoolOS Subjects Curriculum & Department Grouping Integrity Test Suite (Step 5D.1)
 * Targets dedicated disposable test database: schoolos_v2_test
 */

const assert = require('assert');
const { 
  SubjectStatus, 
  DepartmentStatus, 
  TenantStatus, 
  SchoolStatus 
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

async function runSubjectTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting SchoolOS Subject Curriculum Integrity Tests on verified target: ${targetDb}...\n`);

  const tracked = {
    tenantIds: [],
    schoolIds: [],
    departmentIds: [],
    subjectIds: [],
  };

  try {
    // -------------------------------------------------------------
    // Setup Core Fixtures
    // -------------------------------------------------------------
    const tenantA = await prisma.tenant.create({
      data: {
        name: `Test Tenant A ${Date.now()}`,
        slug: `test-tenant-a-${Date.now()}`,
        status: TenantStatus.ACTIVE,
      },
    });
    tracked.tenantIds.push(tenantA.id);

    const schoolA1 = await prisma.school.create({
      data: {
        tenantId: tenantA.id,
        name: 'School Alpha 1',
        code: `SCH-A1-${Date.now()}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.schoolIds.push(schoolA1.id);

    const schoolA2 = await prisma.school.create({
      data: {
        tenantId: tenantA.id,
        name: 'School Alpha 2',
        code: `SCH-A2-${Date.now()}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.schoolIds.push(schoolA2.id);

    const deptSciences = await prisma.department.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        name: 'Sciences Department',
        code: 'SCI',
        status: DepartmentStatus.ACTIVE,
      },
    });
    tracked.departmentIds.push(deptSciences.id);

    // -------------------------------------------------------------
    // Test 1: Subject creation with valid composite keys
    // -------------------------------------------------------------
    await test('Subject creates successfully with tenant, school, and department links', async () => {
      const subject = await prisma.subject.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'General Mathematics',
          normalizedName: 'GENERAL MATHEMATICS',
          code: 'MTH-101',
          normalizedCode: 'MTH-101',
          description: 'Standard Secondary Mathematics curriculum',
          departmentId: deptSciences.id,
          status: SubjectStatus.ACTIVE,
        },
      });
      tracked.subjectIds.push(subject.id);

      assert.strictEqual(subject.tenantId, tenantA.id);
      assert.strictEqual(subject.schoolId, schoolA1.id);
      assert.strictEqual(subject.departmentId, deptSciences.id);
      assert.strictEqual(subject.name, 'General Mathematics');
      assert.strictEqual(subject.normalizedName, 'GENERAL MATHEMATICS');
      assert.strictEqual(subject.code, 'MTH-101');
      assert.strictEqual(subject.normalizedCode, 'MTH-101');
      assert.strictEqual(subject.status, SubjectStatus.ACTIVE);
      assert(subject.createdAt instanceof Date);
    });

    // -------------------------------------------------------------
    // Test 2: Database-enforced uniqueness on normalizedName within school
    // -------------------------------------------------------------
    await test('Reject duplicate normalizedName within the same school (P2002)', async () => {
      let threw = false;
      try {
        await prisma.subject.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA1.id,
            name: 'general mathematics',
            normalizedName: 'GENERAL MATHEMATICS', // Same normalized uppercase
            code: 'MTH-102',
            normalizedCode: 'MTH-102',
          },
        });
      } catch (err) {
        threw = true;
        assert.strictEqual(err.code, 'P2002');
      }
      assert(threw, 'Expected unique constraint violation on normalizedName');
    });

    // -------------------------------------------------------------
    // Test 3: Database-enforced uniqueness on normalizedCode within school
    // -------------------------------------------------------------
    await test('Reject duplicate normalizedCode within the same school (P2002)', async () => {
      let threw = false;
      try {
        await prisma.subject.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA1.id,
            name: 'Advanced Math',
            normalizedName: 'ADVANCED MATH',
            code: 'mth-101',
            normalizedCode: 'MTH-101', // Same normalized uppercase code
          },
        });
      } catch (err) {
        threw = true;
        assert.strictEqual(err.code, 'P2002');
      }
      assert(threw, 'Expected unique constraint violation on normalizedCode');
    });

    // -------------------------------------------------------------
    // Test 4: School isolation for same normalizedName and normalizedCode
    // -------------------------------------------------------------
    await test('Allow identical name and code in a different school (School Isolation)', async () => {
      const subjectOtherSchool = await prisma.subject.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA2.id, // Different school!
          name: 'General Mathematics',
          normalizedName: 'GENERAL MATHEMATICS',
          code: 'MTH-101',
          normalizedCode: 'MTH-101',
          status: SubjectStatus.ACTIVE,
        },
      });
      tracked.subjectIds.push(subjectOtherSchool.id);

      assert.strictEqual(subjectOtherSchool.schoolId, schoolA2.id);
      assert.strictEqual(subjectOtherSchool.normalizedName, 'GENERAL MATHEMATICS');
    });

    // -------------------------------------------------------------
    // Test 5: Rejection of Cross-School Department Foreign Key
    // -------------------------------------------------------------
    await test('Reject assigning a department belonging to a different school', async () => {
      let threw = false;
      try {
        await prisma.subject.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA2.id, // schoolA2
            name: 'Chemistry',
            normalizedName: 'CHEMISTRY',
            code: 'CHM-101',
            normalizedCode: 'CHM-101',
            departmentId: deptSciences.id, // belongs to schoolA1!
          },
        });
      } catch (err) {
        threw = true;
        assert(err.code === 'P2003' || err.message.includes('foreign key'));
      }
      assert(threw, 'Expected foreign key violation for cross-school department link');
    });

    // -------------------------------------------------------------
    // Test 6: Safe Deletion Behavior: Restrict Department Deletion
    // -------------------------------------------------------------
    await test('Reject deleting a Department when subjects are assigned (onDelete: Restrict)', async () => {
      // Use maintenance client to test DB-level FK RESTRICT check
      const deleteClient = maintPrisma || prisma;
      let threw = false;
      try {
        await deleteClient.department.delete({
          where: { id: deptSciences.id },
        });
      } catch (err) {
        threw = true;
        assert(err.code === 'P2003' || err.message.includes('foreign key'));
      }
      assert(threw, 'Expected foreign key restriction when deleting department with subjects');
    });

    // -------------------------------------------------------------
    // Test 7: Explicit clearing of departmentId
    // -------------------------------------------------------------
    await test('Explicitly clear department association (departmentId = null)', async () => {
      const subject = await prisma.subject.findFirst({
        where: { schoolId: schoolA1.id, normalizedCode: 'MTH-101' },
      });
      assert(subject);

      const updated = await prisma.subject.update({
        where: { id: subject.id },
        data: { departmentId: null },
      });

      assert.strictEqual(updated.departmentId, null);

      // Re-assign back for downstream tests
      await prisma.subject.update({
        where: { id: subject.id },
        data: { departmentId: deptSciences.id },
      });
    });

    // -------------------------------------------------------------
    // Test 8: Subject Lifecycle Transitions (ACTIVE <-> ARCHIVED)
    // -------------------------------------------------------------
    await test('Support non-destructive archival and reactivation', async () => {
      const subject = await prisma.subject.findFirst({
        where: { schoolId: schoolA1.id, normalizedCode: 'MTH-101' },
      });
      assert(subject);

      // Archive
      const archived = await prisma.subject.update({
        where: { id: subject.id },
        data: { status: SubjectStatus.ARCHIVED },
      });
      assert.strictEqual(archived.status, SubjectStatus.ARCHIVED);

      // Reactivate
      const unarchived = await prisma.subject.update({
        where: { id: subject.id },
        data: { status: SubjectStatus.ACTIVE },
      });
      assert.strictEqual(unarchived.status, SubjectStatus.ACTIVE);
    });

  } finally {
    // Clean leaf-to-root teardown
    console.log('\nTearing down test fixtures...');
    const cleanupClient = maintPrisma || prisma;
    if (tracked.subjectIds.length > 0) {
      await cleanupClient.subject.deleteMany({ where: { id: { in: tracked.subjectIds } } });
    }
    if (tracked.departmentIds.length > 0) {
      await cleanupClient.department.deleteMany({ where: { id: { in: tracked.departmentIds } } });
    }
    if (tracked.schoolIds.length > 0) {
      await cleanupClient.school.deleteMany({ where: { id: { in: tracked.schoolIds } } });
    }
    if (tracked.tenantIds.length > 0) {
      await cleanupClient.tenant.deleteMany({ where: { id: { in: tracked.tenantIds } } });
    }
    console.log('Teardown complete.');
    if (maintPrisma) {
      await maintPrisma.$disconnect();
    }
    await prisma.$disconnect();
  }

  console.log(`\n======================================================`);
  console.log(`Subject Curriculum Integrity Tests: ${passed}/${total} PASSED`);
  console.log(`======================================================\n`);
}

runSubjectTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Fatal test suite failure:', err);
    process.exit(1);
  });
