import test from 'node:test';
import assert from 'node:assert/strict';
import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createTestMaintenanceClient } = require('../../../packages/database/test/test-helper.js');

const {
  db,
  PlatformRole,
  TenantStatus,
  SchoolStatus,
  MembershipStatus,
} = await import('../../../packages/database/dist/index.js');
const { AppModule } = await import('../dist/app.module.js');

// Safety gate: strictly target disposable schoolos_v2_test only
const dbCheck = await db.$queryRawUnsafe(`SELECT current_database() AS db`);
if (dbCheck[0]?.db !== 'schoolos_v2_test') {
  throw new Error(`Refusing to run school-setup auth test against '${dbCheck[0]?.db}'; expected 'schoolos_v2_test'.`);
}

test('School Setup Authorization: school-scoped SCHOOL_ADMIN, UserSchoolAccess, TENANT_ADMIN & isolation on schoolos_v2_test', async () => {
  const suffix = Date.now().toString();
  const schoolAdminAId = `ssa-admin-a-${suffix}`;
  const schoolAdminNoAccessId = `ssa-admin-noacc-${suffix}`;
  const tenantAdminId = `ssa-tenant-admin-${suffix}`;
  const legacyNullAdminId = `ssa-legacy-null-${suffix}`;
  const teacherId = `ssa-teacher-${suffix}`;

  const tenant1Id = `ssa-t1-${suffix}`;
  const tenant2Id = `ssa-t2-${suffix}`;
  const schoolAId = `ssa-sa-${suffix}`;
  const schoolBId = `ssa-sb-${suffix}`;
  const schoolCId = `ssa-sc-${suffix}`;

  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  try {
    await app.listen(0, '127.0.0.1');
    const port = app.getHttpServer().address().port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const jwtService = app.get(JwtService);

    await db.tenant.createMany({
      data: [
        { id: tenant1Id, name: `SSA Tenant 1 ${suffix}`, slug: `ssa-t1-${suffix}`, status: TenantStatus.ACTIVE },
        { id: tenant2Id, name: `SSA Tenant 2 ${suffix}`, slug: `ssa-t2-${suffix}`, status: TenantStatus.ACTIVE },
      ],
    });

    await db.school.createMany({
      data: [
        { id: schoolAId, tenantId: tenant1Id, name: `SSA School A ${suffix}`, code: `SSAA${suffix.slice(-4)}`, status: SchoolStatus.ACTIVE },
        { id: schoolBId, tenantId: tenant1Id, name: `SSA School B ${suffix}`, code: `SSAB${suffix.slice(-4)}`, status: SchoolStatus.ACTIVE },
        { id: schoolCId, tenantId: tenant2Id, name: `SSA School C ${suffix}`, code: `SSAC${suffix.slice(-4)}`, status: SchoolStatus.ACTIVE },
      ],
    });

    await db.user.createMany({
      data: [
        { id: schoolAdminAId, email: `${schoolAdminAId}@test.local`, passwordHash: 'x', firstName: 'School', lastName: 'AdminA', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
        { id: schoolAdminNoAccessId, email: `${schoolAdminNoAccessId}@test.local`, passwordHash: 'x', firstName: 'No', lastName: 'Access', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
        { id: tenantAdminId, email: `${tenantAdminId}@test.local`, passwordHash: 'x', firstName: 'Tenant', lastName: 'Admin', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
        { id: legacyNullAdminId, email: `${legacyNullAdminId}@test.local`, passwordHash: 'x', firstName: 'Legacy', lastName: 'Null', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
        { id: teacherId, email: `${teacherId}@test.local`, passwordHash: 'x', firstName: 'School', lastName: 'Teacher', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
      ],
    });

    const roleSchoolAdmin = await db.role.create({
      data: { tenantId: tenant1Id, code: 'SCHOOL_ADMIN', name: 'School Admin' },
    });
    const roleTenantAdmin = await db.role.create({
      data: { tenantId: tenant1Id, code: 'TENANT_ADMIN', name: 'Tenant Admin' },
    });
    const roleTeacher = await db.role.create({
      data: { tenantId: tenant1Id, code: 'TEACHER', name: 'Teacher' },
    });

    const memSchoolAdminA = await db.tenantMembership.create({
      data: { tenantId: tenant1Id, userId: schoolAdminAId, status: MembershipStatus.ACTIVE },
    });
    const memNoAccess = await db.tenantMembership.create({
      data: { tenantId: tenant1Id, userId: schoolAdminNoAccessId, status: MembershipStatus.ACTIVE },
    });
    const memTenantAdmin = await db.tenantMembership.create({
      data: { tenantId: tenant1Id, userId: tenantAdminId, status: MembershipStatus.ACTIVE },
    });
    const memLegacyNull = await db.tenantMembership.create({
      data: { tenantId: tenant1Id, userId: legacyNullAdminId, status: MembershipStatus.ACTIVE },
    });
    const memTeacher = await db.tenantMembership.create({
      data: { tenantId: tenant1Id, userId: teacherId, status: MembershipStatus.ACTIVE },
    });

    await db.memberRoleAssignment.createMany({
      data: [
        // Valid school-scoped SCHOOL_ADMIN for School A
        { membershipId: memSchoolAdminA.id, roleId: roleSchoolAdmin.id, schoolId: schoolAId },
        // Valid school-scoped SCHOOL_ADMIN for School A, but user has NO active UserSchoolAccess
        { membershipId: memNoAccess.id, roleId: roleSchoolAdmin.id, schoolId: schoolAId },
        // Valid tenant-wide TENANT_ADMIN (schoolId = null)
        { membershipId: memTenantAdmin.id, roleId: roleTenantAdmin.id, schoolId: null },
        // Legacy null schoolId SCHOOL_ADMIN (must NEVER grant access)
        { membershipId: memLegacyNull.id, roleId: roleSchoolAdmin.id, schoolId: null },
        // School-scoped TEACHER for School A (must NOT grant setup access)
        { membershipId: memTeacher.id, roleId: roleTeacher.id, schoolId: schoolAId },
      ],
    });

    await db.userSchoolAccess.createMany({
      data: [
        // Give schoolAdminAId ACTIVE access to BOTH School A and School B so School B denial proves role isolation, not missing access
        { tenantId: tenant1Id, userId: schoolAdminAId, schoolId: schoolAId, campusId: null, status: MembershipStatus.ACTIVE },
        { tenantId: tenant1Id, userId: schoolAdminAId, schoolId: schoolBId, campusId: null, status: MembershipStatus.ACTIVE },
        // schoolAdminNoAccessId has SUSPENDED access to School A
        { tenantId: tenant1Id, userId: schoolAdminNoAccessId, schoolId: schoolAId, campusId: null, status: MembershipStatus.SUSPENDED },
        // tenantAdminId has ACTIVE access to School A only
        { tenantId: tenant1Id, userId: tenantAdminId, schoolId: schoolAId, campusId: null, status: MembershipStatus.ACTIVE },
        // legacyNullAdminId has ACTIVE access to School A
        { tenantId: tenant1Id, userId: legacyNullAdminId, schoolId: schoolAId, campusId: null, status: MembershipStatus.ACTIVE },
        // teacherId has ACTIVE access to School A
        { tenantId: tenant1Id, userId: teacherId, schoolId: schoolAId, campusId: null, status: MembershipStatus.ACTIVE },
      ],
    });

    const tokenSchoolAdminA = await jwtService.signAsync({ sub: schoolAdminAId, platformRole: PlatformRole.USER });
    const tokenNoAccess = await jwtService.signAsync({ sub: schoolAdminNoAccessId, platformRole: PlatformRole.USER });
    const tokenTenantAdmin = await jwtService.signAsync({ sub: tenantAdminId, platformRole: PlatformRole.USER });
    const tokenLegacyNull = await jwtService.signAsync({ sub: legacyNullAdminId, platformRole: PlatformRole.USER });
    const tokenTeacher = await jwtService.signAsync({ sub: teacherId, platformRole: PlatformRole.USER });

    const fetchProgress = (sid, token) =>
      fetch(`${baseUrl}/api/v1/school-setup/progress?schoolId=${encodeURIComponent(sid)}`, {
        headers: { authorization: `Bearer ${token}` },
      });

    // 1. Active SCHOOL_ADMIN scoped to requested school + active UserSchoolAccess -> 200
    const res1 = await fetchProgress(schoolAId, tokenSchoolAdminA);
    assert.equal(res1.status, 200);
    const body1 = await res1.json();
    assert.equal(body1.success, true);
    assert.equal(body1.data.school.id, schoolAId);

    // 2. SCHOOL_ADMIN scoped to School A requesting School B (even with active School B UserSchoolAccess) -> 403
    const res2 = await fetchProgress(schoolBId, tokenSchoolAdminA);
    assert.equal(res2.status, 403);
    const body2 = await res2.json();
    assert.equal(body2.message, 'Active School Administrator or Tenant Administrator membership is required.');

    // 3. SCHOOL_ADMIN scoped to School A without active UserSchoolAccess -> 403
    const res3 = await fetchProgress(schoolAId, tokenNoAccess);
    assert.equal(res3.status, 403);
    const body3 = await res3.json();
    assert.equal(body3.message, 'Active school-level access to the requested school is required.');

    // 4. Valid TENANT_ADMIN (schoolId = null) with active UserSchoolAccess -> 200
    const res4 = await fetchProgress(schoolAId, tokenTenantAdmin);
    assert.equal(res4.status, 200);
    const body4 = await res4.json();
    assert.equal(body4.success, true);
    assert.equal(body4.data.school.id, schoolAId);

    // 5. Existing school & tenant isolation intact
    // 5a. Cross-tenant school rejected -> 403
    assert.equal((await fetchProgress(schoolCId, tokenSchoolAdminA)).status, 403);
    assert.equal((await fetchProgress(schoolCId, tokenTenantAdmin)).status, 403);
    // 5b. Legacy null-schoolId SCHOOL_ADMIN rejected -> 403
    assert.equal((await fetchProgress(schoolAId, tokenLegacyNull)).status, 403);
    // 5c. TEACHER role rejected -> 403
    assert.equal((await fetchProgress(schoolAId, tokenTeacher)).status, 403);
  } finally {
    await app.close();

    const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');
    const maint = maintPrisma || db;
    const tenantIds = [tenant1Id, tenant2Id];
    const userIds = [schoolAdminAId, schoolAdminNoAccessId, tenantAdminId, legacyNullAdminId, teacherId];
    await maint.userSchoolAccess.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.memberRoleAssignment.deleteMany({ where: { membership: { tenantId: { in: tenantIds } } } });
    await maint.tenantMembership.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.role.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.school.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.tenant.deleteMany({ where: { id: { in: tenantIds } } });
    await maint.user.deleteMany({ where: { id: { in: userIds } } });
    if (maintPrisma) await maintPrisma.$disconnect();
    await db.$disconnect();
  }
});
