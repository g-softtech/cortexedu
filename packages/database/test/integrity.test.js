const assert = require('assert');
const path = require('path');
const dotenv = require('dotenv');

// Load environment from project root
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const { PrismaClient, PlatformRole, TenantStatus, SchoolStatus, MembershipStatus, AuditAction } = require('@prisma/client');
const prisma = new PrismaClient();

async function runIntegrityTests() {
  console.log('===============================================================');
  console.log('SCHOOL OS V2 — SCHEMA & TENANCY INTEGRITY TEST SUITE');
  console.log('Target Database: schoolos_v2_dev');
  console.log('===============================================================\n');

  let passed = 0;
  let total = 0;

  async function test(name, fn) {
    total++;
    try {
      await fn();
      console.log(`  ✓ [${total}] PASS: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ✗ [${total}] FAIL: ${name}`);
      console.error('    Error:', err.message);
      throw err;
    }
  }

  try {
    // Clean test data before starting
    await prisma.securityAuditLog.deleteMany();
    await prisma.userSchoolAccess.deleteMany();
    await prisma.memberRoleAssignment.deleteMany();
    await prisma.tenantMembership.deleteMany();
    await prisma.rolePermission.deleteMany();
    await prisma.role.deleteMany();
    await prisma.permission.deleteMany();
    await prisma.school.deleteMany();
    await prisma.tenant.deleteMany();
    await prisma.user.deleteMany();

    // -------------------------------------------------------------------------
    // TEST 1: User Account Creation & Platform Roles
    // -------------------------------------------------------------------------
    await test('User Creation with distinct Platform Roles', async () => {
      const superAdmin = await prisma.user.create({
        data: {
          email: 'platform.admin@schoolos.test',
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyhash1',
          firstName: 'Global',
          lastName: 'SuperAdmin',
          platformRole: PlatformRole.SUPER_ADMIN,
        }
      });
      assert.strictEqual(superAdmin.platformRole, PlatformRole.SUPER_ADMIN);

      const standardUser = await prisma.user.create({
        data: {
          email: 'teacher.one@schoolos.test',
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyhash2',
          firstName: 'John',
          lastName: 'Doe',
          platformRole: PlatformRole.USER,
        }
      });
      assert.strictEqual(standardUser.platformRole, PlatformRole.USER);
    });

    // -------------------------------------------------------------------------
    // TEST 2: Email Uniqueness Constraint
    // -------------------------------------------------------------------------
    await test('User Email uniqueness enforced at database level', async () => {
      let threw = false;
      try {
        await prisma.user.create({
          data: {
            email: 'platform.admin@schoolos.test', // duplicate
            passwordHash: 'dummy',
            firstName: 'Duplicate',
            lastName: 'User'
          }
        });
      } catch (err) {
        threw = true;
        assert.ok(err.message.includes('Unique constraint failed') || err.code === 'P2002');
      }
      assert.strictEqual(threw, true, 'Duplicate email should fail with unique constraint');
    });

    // -------------------------------------------------------------------------
    // TEST 3: Tenancy Creation & Slug Uniqueness
    // -------------------------------------------------------------------------
    let tenantA, tenantB;
    await test('Tenant creation with unique slugs', async () => {
      tenantA = await prisma.tenant.create({
        data: {
          name: 'Greenfield Academy',
          slug: 'greenfield-academy',
          status: TenantStatus.ACTIVE
        }
      });

      tenantB = await prisma.tenant.create({
        data: {
          name: 'Apex Collegiate',
          slug: 'apex-collegiate',
          status: TenantStatus.ACTIVE
        }
      });

      assert.ok(tenantA.id);
      assert.ok(tenantB.id);

      // Attempt duplicate slug on tenant
      let duplicateSlugThrew = false;
      try {
        await prisma.tenant.create({
          data: {
            name: 'Another Academy',
            slug: 'greenfield-academy'
          }
        });
      } catch (err) {
        duplicateSlugThrew = true;
      }
      assert.strictEqual(duplicateSlugThrew, true, 'Duplicate tenant slug must fail');
    });

    // -------------------------------------------------------------------------
    // TEST 4: School Hierarchy & Unique (tenantId, code)
    // -------------------------------------------------------------------------
    let schoolA1, schoolA2, schoolB1;
    await test('Schools scoped to tenants with unique codes per tenant', async () => {
      schoolA1 = await prisma.school.create({
        data: {
          tenantId: tenantA.id,
          name: 'Greenfield Primary Campus',
          code: 'MAIN'
        }
      });

      schoolA2 = await prisma.school.create({
        data: {
          tenantId: tenantA.id,
          name: 'Greenfield Secondary Campus',
          code: 'SECONDARY'
        }
      });

      // Same code 'MAIN' in Tenant B is allowed (per-tenant uniqueness)
      schoolB1 = await prisma.school.create({
        data: {
          tenantId: tenantB.id,
          name: 'Apex Main Campus',
          code: 'MAIN'
        }
      });
      assert.ok(schoolB1.id);

      // Same code 'MAIN' in Tenant A again must fail
      let dupSchoolThrew = false;
      try {
        await prisma.school.create({
          data: {
            tenantId: tenantA.id,
            name: 'Greenfield Duplicate Main',
            code: 'MAIN'
          }
        });
      } catch (err) {
        dupSchoolThrew = true;
      }
      assert.strictEqual(dupSchoolThrew, true, 'Duplicate school code within same tenant must fail');
    });

    // -------------------------------------------------------------------------
    // TEST 5: Role & Permission Assignment
    // -------------------------------------------------------------------------
    let tenantAdminRole, schoolAdminRole;
    await test('Roles and Permissions with Tenant Scoping', async () => {
      const permManageSchools = await prisma.permission.create({
        data: { code: 'school:manage', module: 'organization', description: 'Manage schools' }
      });
      const permViewAcademics = await prisma.permission.create({
        data: { code: 'academics:read', module: 'academics', description: 'Read academics' }
      });

      tenantAdminRole = await prisma.role.create({
        data: {
          tenantId: tenantA.id,
          name: 'Tenant Administrator',
          code: 'TENANT_ADMIN',
          isSystem: true
        }
      });

      schoolAdminRole = await prisma.role.create({
        data: {
          tenantId: tenantA.id,
          name: 'School Administrator',
          code: 'SCHOOL_ADMIN',
          isSystem: true
        }
      });

      await prisma.rolePermission.create({
        data: { roleId: tenantAdminRole.id, permissionId: permManageSchools.id }
      });
      await prisma.rolePermission.create({
        data: { roleId: tenantAdminRole.id, permissionId: permViewAcademics.id }
      });
      await prisma.rolePermission.create({
        data: { roleId: schoolAdminRole.id, permissionId: permViewAcademics.id }
      });

      const roleWithPerms = await prisma.role.findUnique({
        where: { id: tenantAdminRole.id },
        include: { rolePermissions: { include: { permission: true } } }
      });
      assert.strictEqual(roleWithPerms.rolePermissions.length, 2);
    });

    // -------------------------------------------------------------------------
    // TEST 6: Tenant Membership & Role Assignment
    // -------------------------------------------------------------------------
    let userA;
    await test('Tenant Memberships and Role Bindings', async () => {
      userA = await prisma.user.create({
        data: {
          email: 'admin.greenfield@schoolos.test',
          passwordHash: 'dummyhash',
          firstName: 'Alice',
          lastName: 'Administrator',
          platformRole: PlatformRole.USER
        }
      });

      const membership = await prisma.tenantMembership.create({
        data: {
          tenantId: tenantA.id,
          userId: userA.id,
          status: MembershipStatus.ACTIVE
        }
      });

      await prisma.memberRoleAssignment.create({
        data: {
          membershipId: membership.id,
          roleId: tenantAdminRole.id
        }
      });

      // Duplicate membership in same tenant must fail
      let dupMemberThrew = false;
      try {
        await prisma.tenantMembership.create({
          data: {
            tenantId: tenantA.id,
            userId: userA.id
          }
        });
      } catch (err) {
        dupMemberThrew = true;
      }
      assert.strictEqual(dupMemberThrew, true, 'User cannot have duplicate membership in same tenant');
    });

    // -------------------------------------------------------------------------
    // TEST 7: Multi-Campus / School Workspace Access
    // -------------------------------------------------------------------------
    await test('UserSchoolAccess binds user to authorized schools in tenancy', async () => {
      const access1 = await prisma.userSchoolAccess.create({
        data: {
          userId: userA.id,
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          status: MembershipStatus.ACTIVE
        }
      });
      assert.ok(access1.id);

      // Verify user's accessible schools query
      const userSchools = await prisma.userSchoolAccess.findMany({
        where: { userId: userA.id, tenantId: tenantA.id, status: MembershipStatus.ACTIVE },
        include: { school: true }
      });
      assert.strictEqual(userSchools.length, 1);
      assert.strictEqual(userSchools[0].school.code, 'MAIN');
    });

    // -------------------------------------------------------------------------
    // TEST 8: Cross-Tenant Data Isolation
    // -------------------------------------------------------------------------
    await test('Strict Cross-Tenant Isolation in database queries', async () => {
      // Query schools for Tenant A must never return Tenant B schools
      const tenantASchools = await prisma.school.findMany({
        where: { tenantId: tenantA.id }
      });
      assert.strictEqual(tenantASchools.length, 2);
      assert.ok(tenantASchools.every(s => s.tenantId === tenantA.id));

      const tenantBSchools = await prisma.school.findMany({
        where: { tenantId: tenantB.id }
      });
      assert.strictEqual(tenantBSchools.length, 1);
      assert.strictEqual(tenantBSchools[0].name, 'Apex Main Campus');

      // User A belongs to Tenant A; querying memberships in Tenant B returns empty
      const tenantBMemberships = await prisma.tenantMembership.findMany({
        where: { tenantId: tenantB.id, userId: userA.id }
      });
      assert.strictEqual(tenantBMemberships.length, 0);
    });

    // -------------------------------------------------------------------------
    // TEST 9: Security Audit Log
    // -------------------------------------------------------------------------
    await test('Security Audit Log recording and non-destructive foreign keys', async () => {
      const log = await prisma.securityAuditLog.create({
        data: {
          userId: userA.id,
          tenantId: tenantA.id,
          action: AuditAction.AUTH_LOGIN_SUCCESS,
          resource: 'auth.login',
          ipAddress: '127.0.0.1',
          userAgent: 'Mozilla/5.0 TestBrowser',
          metadata: { authMethod: 'password', mfaUsed: false }
        }
      });
      assert.ok(log.id);
      assert.strictEqual(log.action, AuditAction.AUTH_LOGIN_SUCCESS);

      const fetchedLog = await prisma.securityAuditLog.findUnique({
        where: { id: log.id },
        include: { user: true, tenant: true }
      });
      assert.strictEqual(fetchedLog.user.email, 'admin.greenfield@schoolos.test');
      assert.strictEqual(fetchedLog.tenant.slug, 'greenfield-academy');
    });

    // -------------------------------------------------------------------------
    // TEST 10: Referential Integrity & Cascade Deletes
    // -------------------------------------------------------------------------
    await test('Referential integrity cascades properly on Tenant deletion', async () => {
      // Create temporary tenant to test clean cascade
      const tempTenant = await prisma.tenant.create({
        data: { name: 'Temp Tenant', slug: 'temp-tenant' }
      });
      const tempSchool = await prisma.school.create({
        data: { tenantId: tempTenant.id, name: 'Temp School', code: 'TEMP' }
      });
      const tempUser = await prisma.user.create({
        data: { email: 'temp@schoolos.test', passwordHash: 'hash', firstName: 'T', lastName: 'U' }
      });
      const tempMembership = await prisma.tenantMembership.create({
        data: { tenantId: tempTenant.id, userId: tempUser.id }
      });

      // Delete tempTenant -> school and membership should be cascaded
      await prisma.tenant.delete({ where: { id: tempTenant.id } });

      const schoolCheck = await prisma.school.findUnique({ where: { id: tempSchool.id } });
      assert.strictEqual(schoolCheck, null, 'School must be cascade deleted with tenant');

      const membershipCheck = await prisma.tenantMembership.findUnique({ where: { id: tempMembership.id } });
      assert.strictEqual(membershipCheck, null, 'Membership must be cascade deleted with tenant');

      // The user itself must remain intact (User is global)
      const userCheck = await prisma.user.findUnique({ where: { id: tempUser.id } });
      assert.ok(userCheck !== null, 'Global User entity must not be deleted when tenant is deleted');
    });

    console.log(`\n===============================================================`);
    console.log(`ALL ${passed}/${total} SCHEMA & TENANCY INTEGRITY TESTS PASSED!`);
    console.log(`===============================================================\n`);

  } finally {
    await prisma.$disconnect();
  }
}

runIntegrityTests().then(() => process.exit(0)).catch(err => {
  console.error('\nTEST RUN FAILED:', err);
  process.exit(1);
});
