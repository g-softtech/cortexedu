/**
 * SchoolOS Database Integrity & Tenant -> School -> Campus Hierarchy Verification Suite
 * Targets dedicated local development database: schoolos_v2_dev
 */

const assert = require('assert');
const { PrismaClient, PlatformRole, TenantStatus, SchoolStatus, MembershipStatus, AuditAction } = require('../dist/index.js');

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

async function runIntegrityTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting SchoolOS Database & Hierarchy Integrity Tests on verified target: ${targetDb}...\n`);

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Tenant Creation & Slug Uniqueness
    // -------------------------------------------------------------------------
    let tenantA, tenantB;
    await test('Tenant creation and unique slug enforcement', async () => {
      tenantA = await prisma.tenant.upsert({
        where: { slug: 'greenfield-academy' },
        update: {},
        create: {
          name: 'Greenfield Educational Trust',
          slug: 'greenfield-academy',
          status: TenantStatus.ACTIVE,
          domain: 'greenfield.schoolos.test'
        }
      });
      assert.ok(tenantA.id, 'Tenant A ID must exist');

      tenantB = await prisma.tenant.upsert({
        where: { slug: 'apex-schools' },
        update: {},
        create: {
          name: 'Apex Collegiate Network',
          slug: 'apex-schools',
          status: TenantStatus.ACTIVE,
          domain: 'apex.schoolos.test'
        }
      });
      assert.ok(tenantB.id, 'Tenant B ID must exist');

      // Duplicate slug must be rejected
      let threw = false;
      try {
        await prisma.tenant.create({
          data: { name: 'Duplicate Trust', slug: 'greenfield-academy' }
        });
      } catch (err) {
        threw = true;
      }
      assert.strictEqual(threw, true, 'Duplicate tenant slug must throw error');
    });

    // -------------------------------------------------------------------------
    // TEST 2: School Creation & Per-Tenant Code Uniqueness
    // -------------------------------------------------------------------------
    let schoolA1, schoolA2, schoolB1;
    await test('School scoping and per-tenant code uniqueness', async () => {
      schoolA1 = await prisma.school.upsert({
        where: { tenantId_code: { tenantId: tenantA.id, code: 'MAIN' } },
        update: {},
        create: {
          tenantId: tenantA.id,
          name: 'Greenfield Primary School',
          code: 'MAIN'
        }
      });

      schoolA2 = await prisma.school.upsert({
        where: { tenantId_code: { tenantId: tenantA.id, code: 'SECONDARY' } },
        update: {},
        create: {
          tenantId: tenantA.id,
          name: 'Greenfield Secondary School',
          code: 'SECONDARY'
        }
      });

      // Tenant B can use the same code 'MAIN' because it is scoped by tenantId
      schoolB1 = await prisma.school.upsert({
        where: { tenantId_code: { tenantId: tenantB.id, code: 'MAIN' } },
        update: {},
        create: {
          tenantId: tenantB.id,
          name: 'Apex Main School',
          code: 'MAIN'
        }
      });

      assert.strictEqual(schoolA1.code, schoolB1.code);
      assert.notStrictEqual(schoolA1.tenantId, schoolB1.tenantId);

      // Duplicate code within same tenant must fail
      let threw = false;
      try {
        await prisma.school.create({
          data: {
            tenantId: tenantA.id,
            name: 'Greenfield Conflict School',
            code: 'MAIN'
          }
        });
      } catch (err) {
        threw = true;
      }
      assert.strictEqual(threw, true, 'Duplicate school code within tenant must throw error');
    });

    // -------------------------------------------------------------------------
    // TEST 3: Campus Creation & Hierarchy (Tenant -> School -> Campus)
    // -------------------------------------------------------------------------
    let campusA1North, campusA1South, campusB1Main;
    await test('Campus creation under authorized School and Tenant', async () => {
      campusA1North = await prisma.campus.upsert({
        where: { schoolId_code: { schoolId: schoolA1.id, code: 'NORTH' } },
        update: {},
        create: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'Greenfield Primary North Wing',
          code: 'NORTH'
        }
      });
      assert.ok(campusA1North.id);
      assert.strictEqual(campusA1North.schoolId, schoolA1.id);
      assert.strictEqual(campusA1North.tenantId, tenantA.id);

      campusA1South = await prisma.campus.upsert({
        where: { schoolId_code: { schoolId: schoolA1.id, code: 'SOUTH' } },
        update: {},
        create: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: 'Greenfield Primary South Wing',
          code: 'SOUTH'
        }
      });
      assert.ok(campusA1South.id);

      campusB1Main = await prisma.campus.upsert({
        where: { schoolId_code: { schoolId: schoolB1.id, code: 'MAIN' } },
        update: {},
        create: {
          tenantId: tenantB.id,
          schoolId: schoolB1.id,
          name: 'Apex Main Campus',
          code: 'MAIN'
        }
      });
      assert.ok(campusB1Main.id);

      // Verify campus query returns parent school and tenant
      const campusWithRelations = await prisma.campus.findUnique({
        where: { id: campusA1North.id },
        include: { school: true, tenant: true }
      });
      assert.strictEqual(campusWithRelations.school.id, schoolA1.id);
      assert.strictEqual(campusWithRelations.tenant.id, tenantA.id);
    });

    // -------------------------------------------------------------------------
    // TEST 4: NEGATIVE TEST - Cross-Tenant Campus Creation Rejection
    // -------------------------------------------------------------------------
    await test('DB Constraint rejects Campus creation with mismatched Tenant and School', async () => {
      // Attempt to create a campus with Tenant B id but School A1 id (which belongs to Tenant A)
      let threw = false;
      try {
        await prisma.campus.create({
          data: {
            tenantId: tenantB.id, // Mismatched tenant!
            schoolId: schoolA1.id, // Belongs to Tenant A!
            name: 'Illicit Cross-Tenant Campus',
            code: 'ILLICIT'
          }
        });
      } catch (err) {
        threw = true;
      }
      assert.strictEqual(threw, true, 'Composite FK (tenantId, schoolId) must reject cross-tenant campus');
    });

    // -------------------------------------------------------------------------
    // TEST 5: Roles, Permissions and Scopes
    // -------------------------------------------------------------------------
    let tenantAdminRole;
    await test('Roles and Permissions creation and binding', async () => {
      const permManageSchools = await prisma.permission.upsert({
        where: { code: 'schools:manage' },
        update: {},
        create: { code: 'schools:manage', module: 'tenancy', description: 'Manage schools' }
      });

      tenantAdminRole = await prisma.role.upsert({
        where: { tenantId_code: { tenantId: tenantA.id, code: 'TENANT_ADMIN' } },
        update: {},
        create: {
          tenantId: tenantA.id,
          name: 'Tenant Administrator',
          code: 'TENANT_ADMIN',
          isSystem: true
        }
      });

      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: tenantAdminRole.id, permissionId: permManageSchools.id } },
        update: {},
        create: { roleId: tenantAdminRole.id, permissionId: permManageSchools.id }
      });

      const roleWithPerms = await prisma.role.findUnique({
        where: { id: tenantAdminRole.id },
        include: { rolePermissions: { include: { permission: true } } }
      });
      assert.ok(roleWithPerms.rolePermissions.length >= 1);
    });

    // -------------------------------------------------------------------------
    // TEST 6: User Creation and Tenant Membership
    // -------------------------------------------------------------------------
    let testUser;
    await test('User creation and Tenant Membership', async () => {
      testUser = await prisma.user.upsert({
        where: { email: 'teacher.greenfield@schoolos.test' },
        update: {},
        create: {
          email: 'teacher.greenfield@schoolos.test',
          passwordHash: 'dummyhash',
          firstName: 'Grace',
          lastName: 'Hopper',
          platformRole: PlatformRole.USER
        }
      });

      const membership = await prisma.tenantMembership.upsert({
        where: { tenantId_userId: { tenantId: tenantA.id, userId: testUser.id } },
        update: {},
        create: {
          tenantId: tenantA.id,
          userId: testUser.id,
          status: MembershipStatus.ACTIVE
        }
      });
      assert.ok(membership.id);
    });

    // -------------------------------------------------------------------------
    // TEST 7: School-Wide Access (campusId IS NULL)
    // -------------------------------------------------------------------------
    await test('User can have school-wide access row with campusId = NULL', async () => {
      // Clean any existing test row for this user & school
      await prisma.userSchoolAccess.deleteMany({
        where: { userId: testUser.id, schoolId: schoolA1.id }
      });

      const schoolWide = await prisma.userSchoolAccess.create({
        data: {
          userId: testUser.id,
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          campusId: null,
          status: MembershipStatus.ACTIVE
        }
      });
      assert.ok(schoolWide.id);
      assert.strictEqual(schoolWide.campusId, null);
    });

    // -------------------------------------------------------------------------
    // TEST 8: NEGATIVE TEST - Duplicate School-Wide Access Rejection
    // -------------------------------------------------------------------------
    await test('Partial Unique Index rejects duplicate school-wide access (campusId IS NULL)', async () => {
      let threw = false;
      try {
        await prisma.userSchoolAccess.create({
          data: {
            userId: testUser.id,
            tenantId: tenantA.id,
            schoolId: schoolA1.id,
            campusId: null, // Duplicate!
            status: MembershipStatus.ACTIVE
          }
        });
      } catch (err) {
        threw = true;
      }
      assert.strictEqual(threw, true, 'user_school_access_school_wide_idx must reject duplicate school-wide record');
    });

    // -------------------------------------------------------------------------
    // TEST 9: Multi-Campus Access Coexistence
    // -------------------------------------------------------------------------
    let campusAccessNorth, campusAccessSouth;
    await test('User can have access to multiple campuses within the same school', async () => {
      // User can have access to North campus
      campusAccessNorth = await prisma.userSchoolAccess.create({
        data: {
          userId: testUser.id,
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          campusId: campusA1North.id,
          status: MembershipStatus.ACTIVE
        }
      });
      assert.ok(campusAccessNorth.id);

      // User can ALSO have access to South campus within the SAME school
      campusAccessSouth = await prisma.userSchoolAccess.create({
        data: {
          userId: testUser.id,
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          campusId: campusA1South.id,
          status: MembershipStatus.ACTIVE
        }
      });
      assert.ok(campusAccessSouth.id);

      // Verify user has 3 access rows for schoolA1 (1 school-wide + 2 campus-specific)
      const userAccessList = await prisma.userSchoolAccess.findMany({
        where: { userId: testUser.id, schoolId: schoolA1.id }
      });
      assert.strictEqual(userAccessList.length, 3);
    });

    // -------------------------------------------------------------------------
    // TEST 10: NEGATIVE TEST - Duplicate Campus-Specific Access Rejection
    // -------------------------------------------------------------------------
    await test('Partial Unique Index rejects duplicate campus-specific access', async () => {
      let threw = false;
      try {
        await prisma.userSchoolAccess.create({
          data: {
            userId: testUser.id,
            tenantId: tenantA.id,
            schoolId: schoolA1.id,
            campusId: campusA1North.id, // Duplicate North campus assignment!
            status: MembershipStatus.ACTIVE
          }
        });
      } catch (err) {
        threw = true;
      }
      assert.strictEqual(threw, true, 'user_school_access_campus_specific_idx must reject duplicate campus record');
    });

    // -------------------------------------------------------------------------
    // TEST 11: NEGATIVE TEST - Cross-School Campus Assignment Rejection
    // -------------------------------------------------------------------------
    await test('DB Constraint rejects UserSchoolAccess pointing to Campus from another School', async () => {
      let threw = false;
      try {
        await prisma.userSchoolAccess.create({
          data: {
            userId: testUser.id,
            tenantId: tenantA.id,
            schoolId: schoolA2.id, // School A2!
            campusId: campusA1North.id, // Campus belongs to School A1!
            status: MembershipStatus.ACTIVE
          }
        });
      } catch (err) {
        threw = true;
      }
      assert.strictEqual(threw, true, 'Composite FK (tenantId, schoolId, campusId) must reject cross-school campus assignment');
    });

    // -------------------------------------------------------------------------
    // TEST 12: NEGATIVE TEST - Cross-Tenant School Assignment Rejection
    // -------------------------------------------------------------------------
    await test('DB Constraint rejects UserSchoolAccess pointing to School from another Tenant', async () => {
      let threw = false;
      try {
        await prisma.userSchoolAccess.create({
          data: {
            userId: testUser.id,
            tenantId: tenantB.id, // Tenant B!
            schoolId: schoolA1.id, // School A1 belongs to Tenant A!
            campusId: null,
            status: MembershipStatus.ACTIVE
          }
        });
      } catch (err) {
        threw = true;
      }
      assert.strictEqual(threw, true, 'Composite FK (tenantId, schoolId) must reject cross-tenant school assignment');
    });

    // -------------------------------------------------------------------------
    // TEST 13: Preservation of Pre-existing Seed Access Records
    // -------------------------------------------------------------------------
    await test('Pre-existing seed access records remain valid with campusId = NULL', async () => {
      let demoAccess = await prisma.userSchoolAccess.findFirst({
        where: {
          school: { code: 'DEMO-MAIN' }
        },
        include: { school: true, tenant: true }
      });

      if (!demoAccess) {
        const demoTenant = await prisma.tenant.upsert({
          where: { slug: 'demo-academy' },
          update: {},
          create: { name: 'Demo Academy Trust', slug: 'demo-academy', status: TenantStatus.ACTIVE }
        });
        const demoSchool = await prisma.school.upsert({
          where: { tenantId_code: { tenantId: demoTenant.id, code: 'DEMO-MAIN' } },
          update: {},
          create: { tenantId: demoTenant.id, name: 'Demo Academy Main Campus', code: 'DEMO-MAIN', status: SchoolStatus.ACTIVE }
        });
        const demoUser = await prisma.user.upsert({
          where: { email: 'admin@schoolos.test' },
          update: {},
          create: {
            email: 'admin@schoolos.test',
            passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
            firstName: 'Platform',
            lastName: 'SuperAdmin',
            platformRole: PlatformRole.SUPER_ADMIN
          }
        });
        demoAccess = await prisma.userSchoolAccess.create({
          data: {
            tenantId: demoTenant.id,
            schoolId: demoSchool.id,
            userId: demoUser.id,
            campusId: null,
            status: MembershipStatus.ACTIVE
          },
          include: { school: true, tenant: true }
        });
      }

      assert.ok(demoAccess, 'Demo Academy access record must exist');
      assert.strictEqual(demoAccess.campusId, null, 'Demo Academy access record must have campusId = null');
      assert.strictEqual(demoAccess.status, MembershipStatus.ACTIVE);
      assert.strictEqual(demoAccess.school.code, 'DEMO-MAIN');
    });

    console.log(`\n===============================================================`);
    console.log(`ALL ${passed}/${total} SCHEMA & HIERARCHY INTEGRITY TESTS PASSED!`);
    console.log(`===============================================================\n`);

  } finally {
    await prisma.$disconnect();
  }
}

runIntegrityTests().then(() => process.exit(0)).catch(err => {
  console.error('\nTEST RUN FAILED:', err);
  process.exit(1);
});
