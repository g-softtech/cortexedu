/**
 * SchoolOS Department Dual Scope Database Integrity Tests
 * Targets dedicated local test database: schoolos_v2_test
 */

const assert = require('assert');
const { PrismaClient, DepartmentStatus, SchoolStatus, TenantStatus } = require('../dist/index.js');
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

async function runDepartmentTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting SchoolOS Department Dual Scope Integrity Tests on verified target: ${targetDb}...\n`);

  try {
    // 1. Setup test fixture: 2 Tenants, 2 Schools, 2 Campuses
    const tenant1 = await prisma.tenant.upsert({
      where: { slug: 'dept-scope-trust-1' },
      update: {},
      create: { name: 'Dept Scope Trust 1', slug: 'dept-scope-trust-1', status: TenantStatus.ACTIVE }
    });

    const tenant2 = await prisma.tenant.upsert({
      where: { slug: 'dept-scope-trust-2' },
      update: {},
      create: { name: 'Dept Scope Trust 2', slug: 'dept-scope-trust-2', status: TenantStatus.ACTIVE }
    });

    const school1 = await prisma.school.upsert({
      where: { tenantId_code: { tenantId: tenant1.id, code: 'SCH-D1' } },
      update: {},
      create: { tenantId: tenant1.id, name: 'Scope School 1', code: 'SCH-D1', status: SchoolStatus.ACTIVE }
    });

    const school2 = await prisma.school.upsert({
      where: { tenantId_code: { tenantId: tenant1.id, code: 'SCH-D2' } },
      update: {},
      create: { tenantId: tenant1.id, name: 'Scope School 2', code: 'SCH-D2', status: SchoolStatus.ACTIVE }
    });

    const campus1A = await prisma.campus.upsert({
      where: { schoolId_code: { schoolId: school1.id, code: 'CAMP-D1A' } },
      update: {},
      create: { tenantId: tenant1.id, schoolId: school1.id, name: 'Campus 1A', code: 'CAMP-D1A', status: SchoolStatus.ACTIVE }
    });

    const campus1B = await prisma.campus.upsert({
      where: { schoolId_code: { schoolId: school1.id, code: 'CAMP-D1B' } },
      update: {},
      create: { tenantId: tenant1.id, schoolId: school1.id, name: 'Campus 1B', code: 'CAMP-D1B', status: SchoolStatus.ACTIVE }
    });

    const campus2A = await prisma.campus.upsert({
      where: { schoolId_code: { schoolId: school2.id, code: 'CAMP-D2A' } },
      update: {},
      create: { tenantId: tenant1.id, schoolId: school2.id, name: 'Campus 2A', code: 'CAMP-D2A', status: SchoolStatus.ACTIVE }
    });

    // Clean any prior fixture departments using maintenance client for privileged cleanup
    const cleanupClient = maintPrisma || prisma;
    await cleanupClient.department.deleteMany({
      where: { schoolId: { in: [school1.id, school2.id] } }
    });

    // Test 1: School-wide department creation (campusId = null)
    await test('School-wide department creation with campusId = null', async () => {
      const dept = await prisma.department.create({
        data: {
          tenantId: tenant1.id,
          schoolId: school1.id,
          campusId: null,
          name: 'Humanities',
          code: 'HUM'
        }
      });
      assert.strictEqual(dept.name, 'Humanities');
      assert.strictEqual(dept.campusId, null);
    });

    // Test 2: Reject duplicate school-wide department (exact match)
    await test('Reject duplicate school-wide department with exact name in same school', async () => {
      await assert.rejects(
        async () => {
          await prisma.department.create({
            data: {
              tenantId: tenant1.id,
              schoolId: school1.id,
              campusId: null,
              name: 'Humanities',
              code: 'HUM-DUP'
            }
          });
        },
        /departments_schoolwide_name_unique|Unique constraint failed/i
      );
    });

    // Test 3: Reject duplicate school-wide department with case-insensitive name ("humanities")
    await test('Reject duplicate school-wide department with case-insensitive name ("humanities")', async () => {
      await assert.rejects(
        async () => {
          await prisma.department.create({
            data: {
              tenantId: tenant1.id,
              schoolId: school1.id,
              campusId: null,
              name: 'humanities',
              code: 'HUM-LOWER'
            }
          });
        },
        /departments_schoolwide_name_unique|Unique constraint failed/i
      );
    });

    // Test 4: Allow same school-wide department name in a different school (School Isolation)
    await test('Allow same school-wide department name in a different school', async () => {
      const deptSchool2 = await prisma.department.create({
        data: {
          tenantId: tenant1.id,
          schoolId: school2.id,
          campusId: null,
          name: 'Humanities',
          code: 'HUM-S2'
        }
      });
      assert.strictEqual(deptSchool2.name, 'Humanities');
      assert.strictEqual(deptSchool2.schoolId, school2.id);
    });

    // Test 5: Create campus-specific department
    let campusDept1;
    await test('Create campus-specific department with valid campusId', async () => {
      campusDept1 = await prisma.department.create({
        data: {
          tenantId: tenant1.id,
          schoolId: school1.id,
          campusId: campus1A.id,
          name: 'Applied Vocational Arts',
          code: 'AVA'
        }
      });
      assert.strictEqual(campusDept1.name, 'Applied Vocational Arts');
      assert.strictEqual(campusDept1.campusId, campus1A.id);
    });

    // Test 6: Reject duplicate campus-specific department within the same campus
    await test('Reject duplicate campus-specific department in same campus (case-insensitive)', async () => {
      await assert.rejects(
        async () => {
          await prisma.department.create({
            data: {
              tenantId: tenant1.id,
              schoolId: school1.id,
              campusId: campus1A.id,
              name: 'applied vocational arts',
              code: 'AVA-DUP'
            }
          });
        },
        /departments_campus_name_unique|Unique constraint failed/i
      );
    });

    // Test 7: Allow campus-specific department with identical name in a DIFFERENT campus of same school
    await test('Allow campus-specific department with same name in another campus of same school', async () => {
      const dept1B = await prisma.department.create({
        data: {
          tenantId: tenant1.id,
          schoolId: school1.id,
          campusId: campus1B.id,
          name: 'Applied Vocational Arts',
          code: 'AVA-1B'
        }
      });
      assert.strictEqual(dept1B.name, 'Applied Vocational Arts');
      assert.strictEqual(dept1B.campusId, campus1B.id);
    });

    // Test 8: Composite FK rejects campus belonging to another school
    await test('Composite FK rejects department referencing campus from another school', async () => {
      await assert.rejects(
        async () => {
          await prisma.department.create({
            data: {
              tenantId: tenant1.id,
              schoolId: school1.id,
              campusId: campus2A.id, // belongs to school2, not school1
              name: 'Cross School Dept',
              code: 'CROSS'
            }
          });
        },
        /Foreign key constraint (failed|violated)|departments_tenantId_schoolId_campusId_fkey/i
      );
    });

    // Test 9: Composite FK rejects campus with mismatched tenant
    await test('Composite FK rejects department referencing mismatched tenant', async () => {
      await assert.rejects(
        async () => {
          await prisma.department.create({
            data: {
              tenantId: tenant2.id, // tenant 2
              schoolId: school1.id, // school belongs to tenant 1
              campusId: campus1A.id,
              name: 'Cross Tenant Dept',
              code: 'CT'
            }
          });
        },
        /Foreign key constraint (failed|violated)|departments_tenantId_schoolId/i
      );
    });

    // Test 10: Multi-Campus View Filter Simulation (Campus view shows school-wide + active campus)
    await test('Campus view query retrieves school-wide departments plus active campus departments only', async () => {
      // Create another school-wide dept
      await prisma.department.create({
        data: {
          tenantId: tenant1.id,
          schoolId: school1.id,
          campusId: null,
          name: 'Sciences',
          code: 'SCI'
        }
      });

      // Query for campus1A: should get Humanities (SW), Sciences (SW), Applied Vocational Arts (1A)
      // Should NOT get Applied Vocational Arts (1B)
      const campus1ADepts = await prisma.department.findMany({
        where: {
          schoolId: school1.id,
          OR: [
            { campusId: null },
            { campusId: campus1A.id }
          ]
        },
        orderBy: { name: 'asc' }
      });

      const names = campus1ADepts.map(d => d.name);
      assert.strictEqual(names.length, 3);
      assert.deepStrictEqual(names, ['Applied Vocational Arts', 'Humanities', 'Sciences']);

      // Check scope flags
      const swCount = campus1ADepts.filter(d => d.campusId === null).length;
      const campusCount = campus1ADepts.filter(d => d.campusId === campus1A.id).length;
      assert.strictEqual(swCount, 2);
      assert.strictEqual(campusCount, 1);
    });

    // Cleanup fixtures
    await cleanupClient.department.deleteMany({
      where: { schoolId: { in: [school1.id, school2.id] } }
    });

    console.log(`\n======================================================`);
    console.log(`ALL ${passed}/${total} DEPARTMENT DUAL SCOPE INTEGRITY TESTS PASSED!`);
    console.log(`======================================================\n`);
  } finally {
    if (maintPrisma) {
      await maintPrisma.$disconnect();
    }
    await prisma.$disconnect();
  }
}

runDepartmentTests().catch(err => {
  console.error('Fatal Department Integrity Test Failure:', err);
  process.exit(1);
});
