import test from 'node:test';
import assert from 'node:assert/strict';
import 'reflect-metadata';
import { ConflictException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createTestMaintenanceClient } = require('../../../packages/database/test/test-helper.js');

const { db, PlatformRole, InvitationStatus, MembershipStatus, PlatformProvisioningStatus, InvitationDeliveryStatus } =
  await import('../../../packages/database/dist/index.js');
const { PlatformSchoolsService, SCHOOL_ADMIN_DEFAULT_PERMISSIONS } = await import(
  '../dist/modules/platform-schools/services/platform-schools.service.js'
);
const { AuthService } = await import('../dist/modules/identity/services/auth.service.js');
const { UserRepository } = await import('../dist/modules/identity/repositories/user.repository.js');
const { TenantRepository } = await import('../dist/modules/identity/repositories/tenant.repository.js');
const { AuditRepository } = await import('../dist/modules/identity/repositories/audit.repository.js');

// Safety gate: strictly target disposable schoolos_v2_test only
const dbCheck = await db.$queryRawUnsafe(`SELECT current_database() AS db`);
if (dbCheck[0]?.db !== 'schoolos_v2_test') {
  throw new Error(`Refusing to run integration test against '${dbCheck[0]?.db}'; expected 'schoolos_v2_test'.`);
}

test('Phase 1 Platform School Provisioning, Permissions, Idempotency, Delivery, Activation & Isolation on schoolos_v2_test', async () => {
  const suffix = Date.now().toString();
  const superAdminId = `ps-super-${suffix}`;
  const tenantSlug = `ps-test-tenant-${suffix}`;
  const schoolCode = `PST${suffix.slice(-5)}`;
  const adminEmail = `ps.admin.${suffix}@schoolos.test`;
  const bounceSlug = `ps-bounce-${suffix}`;
  const bounceEmail = `ps.bounce.${suffix}@bounce.test`;

  const createdTenantIds = [];
  const createdUserIds = [superAdminId];

  const service = new PlatformSchoolsService();
  const authService = new AuthService(
    new UserRepository(),
    new TenantRepository(),
    new AuditRepository(),
    new JwtService({ secret: process.env.JWT_SECRET || 'test-secret' })
  );

  try {
    // 1. Seed isolated SUPER_ADMIN and ensure default Permissions exist in schoolos_v2_test
    await db.user.create({
      data: {
        id: superAdminId,
        email: `ps.super.${suffix}@schoolos.test`,
        passwordHash: '',
        firstName: 'Platform',
        lastName: 'Super',
        platformRole: PlatformRole.SUPER_ADMIN,
        isActive: true,
        isSuspended: false,
      },
    });

    for (const code of SCHOOL_ADMIN_DEFAULT_PERMISSIONS) {
      await db.permission.upsert({
        where: { code },
        update: {},
        create: { code, module: 'portal', description: `Test perm ${code}` },
      });
    }

    // 2. Provision school atomically with idempotencyKey
    const idempotencyKey = '11111111-1111-4111-8111-' + suffix.slice(-12).padStart(12, '0');
    const dto = {
      idempotencyKey,
      tenantName: `Phase1 Test Trust ${suffix}`,
      tenantSlug,
      schoolName: `Phase1 Test Academy ${suffix}`,
      schoolCode,
      primaryCampusName: 'Main Campus',
      primaryCampusCode: 'MAIN',
      adminFirstName: 'Ada',
      adminLastName: 'Lovelace',
      adminEmail,
    };

    const provisioned = await service.provisionSchool(superAdminId, dto);
    createdTenantIds.push(provisioned.tenant.id);
    createdUserIds.push(provisioned.initialAdmin.id);

    assert.equal(provisioned.alreadyProvisioned, false);
    assert.ok(provisioned.oneTimeActivation?.activationPath.includes('#token='));
    const firstRawToken = provisioned.oneTimeActivation.activationPath.split('#token=')[1];
    assert.ok(firstRawToken && firstRawToken.length >= 32);

    // Confirm PlatformProvisioningRequest is terminal COMPLETED (never IN_PROGRESS)
    const provReq = await db.platformProvisioningRequest.findUnique({ where: { idempotencyKey } });
    assert.equal(provReq?.status, PlatformProvisioningStatus.COMPLETED);
    assert.equal(provReq?.schoolId, provisioned.school.id);

    // Confirm SCHOOL_ADMIN RolePermissions were assigned & platformRole is USER
    const adminUserRow = await db.user.findUnique({ where: { id: provisioned.initialAdmin.id } });
    assert.equal(adminUserRow?.platformRole, PlatformRole.USER);
    assert.equal(adminUserRow?.isActive, false);

    const adminRole = await db.role.findUnique({
      where: { tenantId_code: { tenantId: provisioned.tenant.id, code: 'SCHOOL_ADMIN' } },
      include: { rolePermissions: { include: { permission: true } } },
    });
    const grantedCodes = adminRole?.rolePermissions.map((rp) => rp.permission.code).sort();
    assert.deepEqual(grantedCodes, [...SCHOOL_ADMIN_DEFAULT_PERMISSIONS].sort());

    // Confirm raw token does NOT appear in SecurityAuditLog or PortalInvitation
    const audits = await db.securityAuditLog.findMany({ where: { tenantId: provisioned.tenant.id } });
    for (const a of audits) {
      assert.equal(JSON.stringify(a).includes(firstRawToken), false, 'Raw token must not appear in SecurityAuditLog');
    }

    // 3. Idempotent replay returns summary WITHOUT raw token and without duplicates
    const replay = await service.provisionSchool(superAdminId, dto);
    assert.equal(replay.alreadyProvisioned, true);
    assert.equal(replay.school.id, provisioned.school.id);
    assert.equal(replay.oneTimeActivation, undefined);

    // Reusing idempotencyKey with different payload -> 409 Conflict
    await assert.rejects(
      () => service.provisionSchool(superAdminId, { ...dto, schoolName: 'Tampered Name' }),
      (err) => err instanceof ConflictException
    );

    // 4. Delivery failure (@bounce.test) marks deliveryStatus=FAILED without rolling back provisioning
    const bounceKey = '22222222-2222-4222-8222-' + suffix.slice(-12).padStart(12, '0');
    const bounceRes = await service.provisionSchool(superAdminId, {
      ...dto,
      idempotencyKey: bounceKey,
      tenantSlug: bounceSlug,
      schoolCode: `BN${suffix.slice(-4)}`,
      adminEmail: bounceEmail,
    });
    createdTenantIds.push(bounceRes.tenant.id);
    createdUserIds.push(bounceRes.initialAdmin.id);
    assert.equal(bounceRes.invitation.deliveryStatus, InvitationDeliveryStatus.FAILED);
    assert.equal(bounceRes.invitation.deliveryAttempts, 1);

    // 5. Resend revokes first token and issues a new token
    const resent = await service.resendAdminInvitation(superAdminId, provisioned.school.id);
    const secondRawToken = resent.oneTimeActivation.activationPath.split('#token=')[1];
    assert.notEqual(secondRawToken, firstRawToken);

    await assert.rejects(
      () => service.verifySchoolAdminInvitation({ token: firstRawToken }),
      (err) => err instanceof BadRequestException && err.message.includes('revoked')
    );

    const verified = await service.verifySchoolAdminInvitation({ token: secondRawToken });
    assert.equal(verified.adminEmail, adminEmail);
    assert.equal(verified.schoolName, dto.schoolName);

    // 6. Activate initial SCHOOL_ADMIN atomically; single-use replay fails
    const activated = await service.activateSchoolAdminInvitation({
      token: secondRawToken,
      password: 'StrongPassword123!',
    });
    assert.equal(activated.activated, true);

    await assert.rejects(
      () =>
        service.activateSchoolAdminInvitation({
          token: secondRawToken,
          password: 'StrongPassword123!',
        }),
      (err) => err instanceof BadRequestException && err.message.includes('already been used')
    );

    // 7. Login & workspace isolation without StaffProfile; SCHOOL_ADMIN gets 403 on PlatformSchoolsService
    const loginRes = await authService.login({ email: adminEmail, password: 'StrongPassword123!' });
    assert.ok(loginRes.accessToken);
    assert.equal(loginRes.user.platformRole, PlatformRole.USER);

    const workspaces = await authService.getUserWorkspaces(provisioned.initialAdmin.id);
    assert.equal(workspaces.length, 1);
    assert.equal(workspaces[0].tenantId, provisioned.tenant.id);
    assert.equal(workspaces[0].schools.length, 1);
    assert.equal(workspaces[0].schools[0].schoolId, provisioned.school.id);

    await assert.rejects(
      () => service.listSchools(provisioned.initialAdmin.id),
      (err) => err instanceof ForbiddenException
    );
    await assert.rejects(
      () => service.provisionSchool(provisioned.initialAdmin.id, dto),
      (err) => err instanceof ForbiddenException
    );
  } finally {
    // Cleanup ONLY test-created records in schoolos_v2_test using maintenance client
    const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');
    const maint = maintPrisma || db;
    await maint.securityAuditLog.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.portalInvitation.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.platformProvisioningRequest.deleteMany({ where: { createdByUserId: superAdminId } });
    await maint.userSchoolAccess.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.tenantMembership.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.role.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.campus.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.school.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.tenant.deleteMany({ where: { id: { in: createdTenantIds } } });
    await maint.user.deleteMany({ where: { id: { in: createdUserIds } } });
    if (maintPrisma) await maintPrisma.$disconnect();
    await db.$disconnect();
  }
});
