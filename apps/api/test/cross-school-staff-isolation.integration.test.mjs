import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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
  Gender,
  StaffType,
  StaffStatus,
} = await import('../../../packages/database/dist/index.js');
const { AppModule } = await import('../dist/app.module.js');
const {
  extractRolesForSchool,
  assertValidMemberRoleScope,
  assignMemberRole,
} = await import('../dist/modules/common/auth/role-resolution.helper.js');
const { StaffService } = await import('../dist/modules/staff/services/staff.service.js');
const { GradebookAuthService } = await import('../dist/modules/gradebook-config/services/gradebook-auth.service.js');
const { GradebookWorkflowService } = await import('../dist/modules/gradebook-workflow/services/gradebook-workflow.service.js');
const { HomeworkService } = await import('../dist/modules/homework/services/homework.service.js');

// Safety gate: strictly target disposable schoolos_v2_test only
const dbCheck = await db.$queryRawUnsafe(`SELECT current_database() AS db`);
if (dbCheck[0]?.db !== 'schoolos_v2_test') {
  throw new Error(`Refusing to run cross-school staff isolation test against '${dbCheck[0]?.db}'; expected 'schoolos_v2_test'.`);
}

test('Cross-school staff identity, email uniqueness, role isolation, finance access & lifecycle on schoolos_v2_test', async () => {
  const suffix = Date.now().toString();
  const tenant1Id = crypto.randomUUID();
  const tenant2Id = crypto.randomUUID();

  const schoolAId = crypto.randomUUID(); // Tenant 1 - School A
  const schoolBId = crypto.randomUUID(); // Tenant 1 - School B (same tenant)
  const schoolCId = crypto.randomUUID(); // Tenant 2 - School C (separate tenant)

  const campusA1Id = crypto.randomUUID();
  const campusB1Id = crypto.randomUUID();
  const campusC1Id = crypto.randomUUID();
  const campusC2Id = crypto.randomUUID();

  const adminAUserId = crypto.randomUUID();
  const adminBUserId = crypto.randomUUID();
  const adminCUserId = crypto.randomUUID();
  const noAccessAdminId = crypto.randomUUID();

  const sharedEmail = `cross.staff.${suffix}@schoolos-isolation.test`;
  const passwordA = 'SecurePassA!123';
  const wrongPassword = 'WrongPass!999';

  const createdUserIds = new Set([adminAUserId, adminBUserId, adminCUserId, noAccessAdminId]);

  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  try {
    await app.listen(0, '127.0.0.1');
    const port = app.getHttpServer().address().port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const jwtService = app.get(JwtService);

    // -------------------------------------------------------------------------
    // Setup Tenants, Schools, Campuses, Admins & Roles
    // -------------------------------------------------------------------------
    await db.tenant.createMany({
      data: [
        { id: tenant1Id, name: `Iso T1 ${suffix}`, slug: `iso-t1-${suffix}`, status: TenantStatus.ACTIVE },
        { id: tenant2Id, name: `Iso T2 ${suffix}`, slug: `iso-t2-${suffix}`, status: TenantStatus.ACTIVE },
      ],
    });

    await db.school.createMany({
      data: [
        { id: schoolAId, tenantId: tenant1Id, name: `Iso School A ${suffix}`, code: `ISA${suffix.slice(-5)}`, status: SchoolStatus.ACTIVE },
        { id: schoolBId, tenantId: tenant1Id, name: `Iso School B ${suffix}`, code: `ISB${suffix.slice(-5)}`, status: SchoolStatus.ACTIVE },
        { id: schoolCId, tenantId: tenant2Id, name: `Iso School C ${suffix}`, code: `ISC${suffix.slice(-5)}`, status: SchoolStatus.ACTIVE },
      ],
    });

    await db.campus.createMany({
      data: [
        { id: campusA1Id, tenantId: tenant1Id, schoolId: schoolAId, name: 'Campus A1', code: 'A1', status: SchoolStatus.ACTIVE },
        { id: campusB1Id, tenantId: tenant1Id, schoolId: schoolBId, name: 'Campus B1', code: 'B1', status: SchoolStatus.ACTIVE },
        { id: campusC1Id, tenantId: tenant2Id, schoolId: schoolCId, name: 'Campus C1', code: 'C1', status: SchoolStatus.ACTIVE },
        { id: campusC2Id, tenantId: tenant2Id, schoolId: schoolCId, name: 'Campus C2', code: 'C2', status: SchoolStatus.ACTIVE },
      ],
    });

    await db.user.createMany({
      data: [
        { id: adminAUserId, email: `admin.a.${suffix}@test.local`, passwordHash: 'x', firstName: 'Admin', lastName: 'A', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
        { id: adminBUserId, email: `admin.b.${suffix}@test.local`, passwordHash: 'x', firstName: 'Admin', lastName: 'B', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
        { id: adminCUserId, email: `admin.c.${suffix}@test.local`, passwordHash: 'x', firstName: 'Admin', lastName: 'C', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
        { id: noAccessAdminId, email: `noadmin.${suffix}@test.local`, passwordHash: 'x', firstName: 'No', lastName: 'Access', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
      ],
    });

    const roleAdminT1 = await db.role.create({ data: { tenantId: tenant1Id, code: 'SCHOOL_ADMIN', name: 'School Admin' } });
    const roleTeacherT1 = await db.role.create({ data: { tenantId: tenant1Id, code: 'TEACHER', name: 'Teacher' } });
    const roleTenantAdminT1 = await db.role.create({ data: { tenantId: tenant1Id, code: 'TENANT_ADMIN', name: 'Tenant Admin' } });

    const roleAdminT2 = await db.role.create({ data: { tenantId: tenant2Id, code: 'SCHOOL_ADMIN', name: 'School Admin' } });
    const roleTeacherT2 = await db.role.create({ data: { tenantId: tenant2Id, code: 'TEACHER', name: 'Teacher' } });

    const memAdminA = await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: adminAUserId, status: MembershipStatus.ACTIVE } });
    const memAdminB = await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: adminBUserId, status: MembershipStatus.ACTIVE } });
    const memNoAccess = await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: noAccessAdminId, status: MembershipStatus.ACTIVE } });
    const memAdminC = await db.tenantMembership.create({ data: { tenantId: tenant2Id, userId: adminCUserId, status: MembershipStatus.ACTIVE } });

    await db.memberRoleAssignment.createMany({
      data: [
        { membershipId: memAdminA.id, roleId: roleAdminT1.id, schoolId: schoolAId },
        { membershipId: memAdminB.id, roleId: roleAdminT1.id, schoolId: schoolBId },
        { membershipId: memNoAccess.id, roleId: roleAdminT1.id, schoolId: schoolAId },
        { membershipId: memAdminC.id, roleId: roleAdminT2.id, schoolId: schoolCId },
      ],
    });

    await db.userSchoolAccess.createMany({
      data: [
        { tenantId: tenant1Id, schoolId: schoolAId, userId: adminAUserId, campusId: null, status: MembershipStatus.ACTIVE },
        { tenantId: tenant1Id, schoolId: schoolBId, userId: adminBUserId, campusId: null, status: MembershipStatus.ACTIVE },
        { tenantId: tenant2Id, schoolId: schoolCId, userId: adminCUserId, campusId: null, status: MembershipStatus.ACTIVE },
        // Note: noAccessAdminId intentionally has ZERO UserSchoolAccess rows!
      ],
    });

    const tokenAdminA = jwtService.sign({ sub: adminAUserId, email: `admin.a.${suffix}@test.local`, platformRole: 'USER' });
    const tokenAdminB = jwtService.sign({ sub: adminBUserId, email: `admin.b.${suffix}@test.local`, platformRole: 'USER' });
    const tokenAdminC = jwtService.sign({ sub: adminCUserId, email: `admin.c.${suffix}@test.local`, platformRole: 'USER' });
    const tokenNoAccess = jwtService.sign({ sub: noAccessAdminId, email: `noadmin.${suffix}@test.local`, platformRole: 'USER' });

    const reqJson = async (path, method, token, body) => {
      const headers = { 'content-type': 'application/json' };
      if (token) headers.authorization = `Bearer ${token}`;
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      return { status: res.status, json };
    };

    // -------------------------------------------------------------------------
    // 1. Role-Scope Invariants (extractRolesForSchool, assertValidMemberRoleScope, assignMemberRole)
    // -------------------------------------------------------------------------
    const extractedNullSchoolRole = extractRolesForSchool(
      [
        { schoolId: null, role: { code: 'TEACHER' } },
        { schoolId: null, role: { code: 'SCHOOL_ADMIN' } },
      ],
      schoolAId,
      tenant1Id,
    );
    assert.deepEqual(extractedNullSchoolRole, [], 'Legacy NULL schoolId school-level roles must NEVER grant access');

    const extractedMalformedTenantAdmin = extractRolesForSchool(
      [{ schoolId: schoolAId, role: { code: 'TENANT_ADMIN' } }],
      schoolAId,
      tenant1Id,
    );
    assert.deepEqual(extractedMalformedTenantAdmin, [], 'Malformed TENANT_ADMIN with non-null schoolId must be rejected');

    const extractedValidTenantAdmin = extractRolesForSchool(
      [{ schoolId: null, role: { code: 'TENANT_ADMIN' } }],
      schoolBId,
      tenant1Id,
    );
    assert.deepEqual(extractedValidTenantAdmin, ['TENANT_ADMIN'], 'Valid TENANT_ADMIN (schoolId: null) applies across schools in its tenant');

    await assert.rejects(
      () => assertValidMemberRoleScope({ membershipId: memAdminA.id, roleCode: 'TEACHER', schoolId: null }),
      /School-level role 'TEACHER' requires a valid schoolId/,
    );
    await assert.rejects(
      () => assertValidMemberRoleScope({ membershipId: memAdminA.id, roleCode: 'TENANT_ADMIN', schoolId: schoolAId }),
      /TENANT_ADMIN role assignment must be tenant-wide/,
    );
    await assert.rejects(
      () => assertValidMemberRoleScope({ membershipId: memAdminA.id, roleCode: 'TEACHER', schoolId: schoolCId }),
      /does not belong to the membership's tenant/,
    );
    await assert.rejects(
      () => assignMemberRole({ membershipId: memAdminA.id, roleId: roleTenantAdminT1.id, roleCode: 'TENANT_ADMIN', schoolId: schoolAId }),
      /TENANT_ADMIN role assignment must be tenant-wide/,
    );

    // -------------------------------------------------------------------------
    // 2. Finance UserSchoolAccess Bypass Regression
    // -------------------------------------------------------------------------
    const finBypassRes = await reqJson(`/api/v1/finance/accounts?schoolId=${schoolAId}`, 'GET', tokenNoAccess);
    assert.equal(finBypassRes.status, 403, 'Finance GL endpoint must return 403 when user has 0 UserSchoolAccess rows');

    // -------------------------------------------------------------------------
    // 3. School-Scoped Staff Email Registration (Same Tenant & Separate Tenant)
    // -------------------------------------------------------------------------
    const baseStaffPayload = (campusId) => ({
      firstName: 'Ada',
      lastName: 'Lovelace',
      gender: Gender.FEMALE,
      dateOfBirth: '1990-01-01',
      joiningDate: '2025-09-01',
      email: sharedEmail,
      staffType: StaffType.ACADEMIC,
      primaryCampusId: campusId,
      designation: 'Senior Teacher',
    });

    const regARes = await reqJson(`/api/v1/staff?schoolId=${schoolAId}`, 'POST', tokenAdminA, baseStaffPayload(campusA1Id));
    assert.equal(regARes.status, 201, `Expected 201 creating staff in School A, got ${JSON.stringify(regARes)}`);
    const staffAId = regARes.json.data.id;

    // Same email in School B (same tenant) must succeed
    const regBRes = await reqJson(`/api/v1/staff?schoolId=${schoolBId}`, 'POST', tokenAdminB, baseStaffPayload(campusB1Id));
    assert.equal(regBRes.status, 201, `Expected 201 creating same-email staff in School B (same tenant), got ${JSON.stringify(regBRes)}`);
    const staffBId = regBRes.json.data.id;

    // Same email in School C (different tenant) must succeed
    const regCRes = await reqJson(`/api/v1/staff?schoolId=${schoolCId}`, 'POST', tokenAdminC, baseStaffPayload(campusC1Id));
    assert.equal(regCRes.status, 201, `Expected 201 creating same-email staff in School C (different tenant), got ${JSON.stringify(regCRes)}`);
    const staffCId = regCRes.json.data.id;

    // Duplicate email within the SAME school (School A) must fail with 400
    const dupARes = await reqJson(`/api/v1/staff?schoolId=${schoolAId}`, 'POST', tokenAdminA, baseStaffPayload(campusA1Id));
    assert.equal(dupARes.status, 400, 'Duplicate email in same school must be rejected');

    // -------------------------------------------------------------------------
    // 4. Invitation & Activation (New User -> Existing User Ownership & Non-Disclosure)
    // -------------------------------------------------------------------------
    const invARes = await reqJson(`/api/v1/staff/${staffAId}/invitations?schoolId=${schoolAId}`, 'POST', tokenAdminA, {
      nominatedEmail: sharedEmail,
      roleCode: 'TEACHER',
    });
    assert.equal(invARes.status, 201);
    assert.equal(invARes.json.data.existingAccountAssociation, false);
    const tokenA = invARes.json.data.activationToken;

    const actARes = await reqJson('/api/v1/staff/invitations/activate', 'POST', null, {
      token: tokenA,
      password: passwordA,
    });
    assert.equal(actARes.status, 200, `Activation A failed: ${JSON.stringify(actARes)}`);
    const globalUserId = actARes.json.data.userId;
    createdUserIds.add(globalUserId);

    const userAfterA = await db.user.findUnique({ where: { id: globalUserId } });
    assert.ok(userAfterA);
    const initialPasswordHash = userAfterA.passwordHash;

    // Replay of already-accepted token A must fail
    const replayARes = await reqJson('/api/v1/staff/invitations/activate', 'POST', null, {
      token: tokenA,
      password: passwordA,
    });
    assert.ok(replayARes.status >= 400 && replayARes.status < 500, 'Replay of accepted invitation must fail');

    // Invite Staff B in School B with same email -> generic response, NO School A info leaked
    const invBRes = await reqJson(`/api/v1/staff/${staffBId}/invitations?schoolId=${schoolBId}`, 'POST', tokenAdminB, {
      nominatedEmail: sharedEmail,
      roleCode: 'TEACHER',
    });
    assert.equal(invBRes.status, 201);
    assert.equal(invBRes.json.data.existingAccountAssociation, true);
    const invBStr = JSON.stringify(invBRes.json);
    assert.ok(!invBStr.includes(`Iso School A ${suffix}`), 'Must not disclose other school name');
    assert.ok(!invBStr.includes(schoolAId), 'Must not disclose other schoolId');
    assert.ok(!invBStr.includes(staffAId), 'Must not disclose other school staffId');
    const tokenB = invBRes.json.data.activationToken;

    // Wrong password must fail ownership check (401)
    const wrongPassRes = await reqJson('/api/v1/staff/invitations/activate', 'POST', null, {
      token: tokenB,
      password: wrongPassword,
    });
    assert.equal(wrongPassRes.status, 401, 'Wrong password for existing global User must return 401');

    // Correct password links existing global User without creating duplicate or changing passwordHash
    const actBRes = await reqJson('/api/v1/staff/invitations/activate', 'POST', null, {
      token: tokenB,
      password: passwordA,
    });
    assert.equal(actBRes.status, 200, `Activation B failed: ${JSON.stringify(actBRes)}`);
    assert.equal(actBRes.json.data.userId, globalUserId, 'Must reuse existing global User ID');

    const userCount = await db.user.count({ where: { email: sharedEmail } });
    assert.equal(userCount, 1, 'Must never create a duplicate User for the same email');

    const userAfterB = await db.user.findUnique({ where: { id: globalUserId } });
    assert.equal(userAfterB.passwordHash, initialPasswordHash, 'Must never overwrite existing User passwordHash');

    // -------------------------------------------------------------------------
    // 5. Preserve Existing UserSchoolAccess & Campus Scope on Link + Concurrent Activation
    // -------------------------------------------------------------------------
    // Pre-create UserSchoolAccess in School C scoped to Campus C2 (whereas Staff C has primaryCampusId = Campus C1)
    await db.userSchoolAccess.create({
      data: {
        tenantId: tenant2Id,
        schoolId: schoolCId,
        userId: globalUserId,
        campusId: campusC2Id,
        status: MembershipStatus.ACTIVE,
      },
    });

    const invCRes = await reqJson(`/api/v1/staff/${staffCId}/invitations?schoolId=${schoolCId}`, 'POST', tokenAdminC, {
      nominatedEmail: sharedEmail,
      roleCode: 'TEACHER',
    });
    assert.equal(invCRes.status, 201);
    const tokenC = invCRes.json.data.activationToken;

    // Concurrent activation attempts for tokenC: exactly 1 succeeds, 1 fails
    const [conc1, conc2] = await Promise.all([
      reqJson('/api/v1/staff/invitations/activate', 'POST', null, { token: tokenC, password: passwordA }),
      reqJson('/api/v1/staff/invitations/activate', 'POST', null, { token: tokenC, password: passwordA }),
    ]);
    const concStatuses = [conc1.status, conc2.status].sort();
    assert.equal(concStatuses.filter((s) => s === 200).length, 1, `Exactly one concurrent activation should succeed: ${JSON.stringify([conc1, conc2])}`);

    const schoolCAccessRows = await db.userSchoolAccess.findMany({
      where: { tenantId: tenant2Id, schoolId: schoolCId, userId: globalUserId },
      orderBy: { campusId: 'asc' },
    });
    assert.equal(schoolCAccessRows.length, 2, 'Must preserve different campus (C2) and add required primary campus (C1)');
    assert.deepEqual(
      schoolCAccessRows.map((r) => r.campusId).sort(),
      [campusC1Id, campusC2Id].sort(),
      'Must preserve C2 and add C1 without broadening either to null',
    );

    // Additional campus-access preservation cases via StaffService.activateStaffInvitation
    const staffService = app.get(StaffService);
    const campusTestUserEmail = (tag) => `campus.${tag}.${suffix}@schoolos-isolation.test`;

    // Case A: Existing school-wide access (campusId: null) -> preserved, no redundant campus row added
    const schoolWideEmail = campusTestUserEmail('wide');
    const schoolWideUser = await db.user.create({
      data: {
        email: schoolWideEmail,
        passwordHash: userAfterA.passwordHash,
        firstName: 'Wide',
        lastName: 'User',
        platformRole: PlatformRole.USER,
        isActive: true,
        isSuspended: false,
      },
    });
    createdUserIds.add(schoolWideUser.id);
    await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: schoolWideUser.id, status: MembershipStatus.ACTIVE } });
    await db.userSchoolAccess.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, userId: schoolWideUser.id, campusId: null, status: MembershipStatus.ACTIVE },
    });
    const regWide = await reqJson(`/api/v1/staff?schoolId=${schoolAId}`, 'POST', tokenAdminA, {
      ...baseStaffPayload(campusA1Id),
      email: schoolWideEmail,
    });
    assert.equal(regWide.status, 201);
    const invWide = await reqJson(`/api/v1/staff/${regWide.json.data.id}/invitations?schoolId=${schoolAId}`, 'POST', tokenAdminA, {
      nominatedEmail: schoolWideEmail,
      roleCode: 'TEACHER',
    });
    assert.equal(invWide.status, 201);
    await staffService.activateStaffInvitation({ token: invWide.json.data.activationToken, password: passwordA });
    const wideRows = await db.userSchoolAccess.findMany({ where: { tenantId: tenant1Id, schoolId: schoolAId, userId: schoolWideUser.id } });
    assert.equal(wideRows.length, 1);
    assert.equal(wideRows[0].campusId, null, 'Existing school-wide access must be preserved without adding redundant campus row');

    // Case B: Existing access to the same campus -> preserved, no duplicate row added
    const sameCampusEmail = campusTestUserEmail('same');
    const sameCampusUser = await db.user.create({
      data: {
        email: sameCampusEmail,
        passwordHash: userAfterA.passwordHash,
        firstName: 'Same',
        lastName: 'Campus',
        platformRole: PlatformRole.USER,
        isActive: true,
        isSuspended: false,
      },
    });
    createdUserIds.add(sameCampusUser.id);
    await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: sameCampusUser.id, status: MembershipStatus.ACTIVE } });
    await db.userSchoolAccess.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, userId: sameCampusUser.id, campusId: campusA1Id, status: MembershipStatus.ACTIVE },
    });
    const regSame = await reqJson(`/api/v1/staff?schoolId=${schoolAId}`, 'POST', tokenAdminA, {
      ...baseStaffPayload(campusA1Id),
      email: sameCampusEmail,
    });
    assert.equal(regSame.status, 201);
    const invSame = await reqJson(`/api/v1/staff/${regSame.json.data.id}/invitations?schoolId=${schoolAId}`, 'POST', tokenAdminA, {
      nominatedEmail: sameCampusEmail,
      roleCode: 'TEACHER',
    });
    assert.equal(invSame.status, 201);
    await staffService.activateStaffInvitation({ token: invSame.json.data.activationToken, password: passwordA });
    const sameRows = await db.userSchoolAccess.findMany({ where: { tenantId: tenant1Id, schoolId: schoolAId, userId: sameCampusUser.id } });
    assert.equal(sameRows.length, 1);
    assert.equal(sameRows[0].campusId, campusA1Id, 'Existing same-campus access must be preserved without duplication');

    // Case C: Multiple existing campus-specific access records -> all preserved, only missing primaryCampusId added
    const multiCampus2Id = crypto.randomUUID();
    const multiCampus3Id = crypto.randomUUID();
    await db.campus.createMany({
      data: [
        { id: multiCampus2Id, tenantId: tenant1Id, schoolId: schoolAId, name: 'Campus A2', code: 'A2', status: SchoolStatus.ACTIVE },
        { id: multiCampus3Id, tenantId: tenant1Id, schoolId: schoolAId, name: 'Campus A3', code: 'A3', status: SchoolStatus.ACTIVE },
      ],
    });
    const multiCampusEmail = campusTestUserEmail('multi');
    const multiCampusUser = await db.user.create({
      data: {
        email: multiCampusEmail,
        passwordHash: userAfterA.passwordHash,
        firstName: 'Multi',
        lastName: 'Campus',
        platformRole: PlatformRole.USER,
        isActive: true,
        isSuspended: false,
      },
    });
    createdUserIds.add(multiCampusUser.id);
    await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: multiCampusUser.id, status: MembershipStatus.ACTIVE } });
    await db.userSchoolAccess.createMany({
      data: [
        { tenantId: tenant1Id, schoolId: schoolAId, userId: multiCampusUser.id, campusId: multiCampus2Id, status: MembershipStatus.ACTIVE },
        { tenantId: tenant1Id, schoolId: schoolAId, userId: multiCampusUser.id, campusId: multiCampus3Id, status: MembershipStatus.ACTIVE },
      ],
    });
    const regMulti = await reqJson(`/api/v1/staff?schoolId=${schoolAId}`, 'POST', tokenAdminA, {
      ...baseStaffPayload(campusA1Id),
      email: multiCampusEmail,
    });
    assert.equal(regMulti.status, 201);
    const invMulti = await reqJson(`/api/v1/staff/${regMulti.json.data.id}/invitations?schoolId=${schoolAId}`, 'POST', tokenAdminA, {
      nominatedEmail: multiCampusEmail,
      roleCode: 'TEACHER',
    });
    assert.equal(invMulti.status, 201);
    await staffService.activateStaffInvitation({ token: invMulti.json.data.activationToken, password: passwordA });
    const multiRows = await db.userSchoolAccess.findMany({ where: { tenantId: tenant1Id, schoolId: schoolAId, userId: multiCampusUser.id } });
    assert.equal(multiRows.length, 3, 'Must preserve both existing campus records and add only A1');
    assert.deepEqual(
      multiRows.map((r) => r.campusId).sort(),
      [campusA1Id, multiCampus2Id, multiCampus3Id].sort(),
      'Must preserve multiple existing campus-specific records without broadening to school-wide',
    );

    // -------------------------------------------------------------------------
    // 6. Same-Tenant School-Role Isolation (SCHOOL_ADMIN in School A, TEACHER in School B)
    // -------------------------------------------------------------------------
    const globalMemT1 = await db.tenantMembership.findUnique({
      where: { tenantId_userId: { tenantId: tenant1Id, userId: globalUserId } },
    });
    await assignMemberRole({
      membershipId: globalMemT1.id,
      roleId: roleAdminT1.id,
      roleCode: 'SCHOOL_ADMIN',
      schoolId: schoolAId,
    });

    const globalUserToken = jwtService.sign({ sub: globalUserId, email: sharedEmail, platformRole: 'USER' });

    // Allowed in School A (where user has SCHOOL_ADMIN)
    const dirARes = await reqJson(`/api/v1/staff?schoolId=${schoolAId}`, 'GET', globalUserToken);
    assert.equal(dirARes.status, 200, 'SCHOOL_ADMIN in School A must be able to view School A staff directory');

    // Forbidden in School B (same tenant, where user is only TEACHER, NOT SCHOOL_ADMIN)
    const dirBRes = await reqJson(`/api/v1/staff?schoolId=${schoolBId}`, 'GET', globalUserToken);
    assert.equal(dirBRes.status, 403, 'TEACHER in School B must NOT inherit SCHOOL_ADMIN from School A in same tenant');

    const finBRes = await reqJson(`/api/v1/finance/accounts?schoolId=${schoolBId}`, 'GET', globalUserToken);
    assert.equal(finBRes.status, 403, 'TEACHER in School B must receive 403 on School B finance endpoints');

    // Gradebook & Homework read-path school-role isolation checks
    const gradebookAuth = app.get(GradebookAuthService);
    const gradebookWorkflow = app.get(GradebookWorkflowService);
    const homeworkService = app.get(HomeworkService);

    await assert.rejects(
      () => gradebookWorkflow.authorizeAdmin(noAccessAdminId, schoolAId),
      /lacks active school access/i,
      'GradebookWorkflow SCHOOL_ADMIN without UserSchoolAccess must be rejected',
    );
    await assert.rejects(
      () => gradebookWorkflow.authorizeAdmin(globalUserId, schoolBId),
      /Only administrators/i,
      'TEACHER in School B must NOT inherit SCHOOL_ADMIN from School A in GradebookWorkflow',
    );
    await assert.rejects(
      () => gradebookAuth.authorizeAdminAccess(globalUserId, schoolBId),
      /lacks required administrative authority/i,
      'TEACHER in School B must NOT inherit SCHOOL_ADMIN from School A in GradebookAuthService',
    );
    const hwAuthB = await homeworkService.authorizeUser(globalUserId, schoolBId);
    assert.equal(hwAuthB.isAdmin, false, 'TEACHER in School B must not have isAdmin=true in HomeworkService');
    assert.equal(hwAuthB.isTeacher, true, 'TEACHER in School B must have isTeacher=true in HomeworkService');

    // -------------------------------------------------------------------------
    // 7. Independent Employment Lifecycle (RESIGNED, SUSPENDED, TERMINATED & Unlink in School A)
    // -------------------------------------------------------------------------
    // 7a. Suspend in School A -> School B & C remain ACTIVE, global User not suspended
    const suspendARes = await reqJson(`/api/v1/staff/${staffAId}/status?schoolId=${schoolAId}`, 'PATCH', tokenAdminA, {
      status: StaffStatus.SUSPENDED,
      reason: 'Suspended in School A only',
    });
    assert.equal(suspendARes.status, 200, `Expected 200 suspending staff in School A, got ${JSON.stringify(suspendARes)}`);
    assert.equal((await db.staffProfile.findUnique({ where: { id: staffAId } })).status, StaffStatus.SUSPENDED);
    assert.equal((await db.staffProfile.findUnique({ where: { id: staffBId } })).status, StaffStatus.ACTIVE);
    assert.equal((await db.user.findUnique({ where: { id: globalUserId } })).isSuspended, false);

    // 7b. Terminate in School A -> School B & C remain ACTIVE, global User remains active
    const terminateARes = await reqJson(`/api/v1/staff/${staffAId}/status?schoolId=${schoolAId}`, 'PATCH', tokenAdminA, {
      status: StaffStatus.TERMINATED,
      exitDate: '2026-12-08',
      reason: 'Terminated in School A only',
    });
    assert.equal(terminateARes.status, 200, `Expected 200 terminating staff in School A, got ${JSON.stringify(terminateARes)}`);

    // 7c. Resign separate staff profile (regWide) in School A -> School B & C remain ACTIVE
    const resignWideRes = await reqJson(`/api/v1/staff/${regWide.json.data.id}/status?schoolId=${schoolAId}`, 'PATCH', tokenAdminA, {
      status: StaffStatus.RESIGNED,
      exitDate: '2026-12-08',
      reason: 'Resigned from School A only',
    });
    assert.equal(resignWideRes.status, 200, `Expected 200 resigning staff in School A, got ${JSON.stringify(resignWideRes)}`);

    // 7c-bis. Staff list and detail responses must NOT expose global User name, email, or ID
    const listBRes = await reqJson(`/api/v1/staff?schoolId=${schoolBId}`, 'GET', tokenAdminB);
    assert.equal(listBRes.status, 200);
    const listBItem = listBRes.json.data.items.find((i) => i.id === staffBId);
    assert.ok(listBItem);
    assert.equal(listBItem.hasLinkedAccount, true);
    assert.equal(listBItem.userId, undefined, 'Staff list must not expose global userId');
    assert.deepEqual(listBItem.user, { isActive: true }, 'Staff list user must expose only isActive');
    assert.equal(listBItem.user?.email, undefined);
    assert.equal(listBItem.user?.firstName, undefined);
    assert.equal(listBItem.user?.lastName, undefined);

    const detailBRes = await reqJson(`/api/v1/staff/${staffBId}?schoolId=${schoolBId}`, 'GET', tokenAdminB);
    assert.equal(detailBRes.status, 200);
    assert.equal(detailBRes.json.data.hasLinkedAccount, true);
    assert.equal(detailBRes.json.data.userId, undefined, 'Staff detail must not expose global userId');
    assert.deepEqual(detailBRes.json.data.user, { isActive: true }, 'Staff detail user must expose only isActive');
    assert.equal(detailBRes.json.data.user?.email, undefined);
    assert.equal(detailBRes.json.data.user?.firstName, undefined);
    assert.equal(detailBRes.json.data.user?.lastName, undefined);

    // 7d. Unlink & re-link user account on School A staff profile -> response sanitized, School B & C remain linked
    const unlinkARes = await reqJson(`/api/v1/staff/${staffAId}/link-user?schoolId=${schoolAId}`, 'DELETE', tokenAdminA);
    assert.equal(unlinkARes.status, 200, `Expected 200 unlinking staff in School A, got ${JSON.stringify(unlinkARes)}`);
    assert.equal(unlinkARes.json.data.hasLinkedAccount, false);
    assert.equal(unlinkARes.json.data.userId, undefined, 'Unlink response must not expose global userId');
    assert.equal(unlinkARes.json.data.user, null);

    const linkARes = await reqJson(`/api/v1/staff/${staffAId}/link-user?schoolId=${schoolAId}`, 'POST', tokenAdminA, {
      userId: globalUserId,
    });
    assert.equal(linkARes.status, 201, `Expected 201 linking staff in School A, got ${JSON.stringify(linkARes)}`);
    assert.equal(linkARes.json.data.hasLinkedAccount, true);
    assert.equal(linkARes.json.data.userId, undefined, 'Link response must not expose global userId');
    assert.deepEqual(linkARes.json.data.user, { isActive: true }, 'Link response user must expose only isActive');
    assert.equal(linkARes.json.data.user?.id, undefined);
    assert.equal(linkARes.json.data.user?.email, undefined);
    assert.equal(linkARes.json.data.user?.firstName, undefined);
    assert.equal(linkARes.json.data.user?.lastName, undefined);

    // Unlink School A again and confirm only School A is affected
    const unlinkA2Res = await reqJson(`/api/v1/staff/${staffAId}/link-user?schoolId=${schoolAId}`, 'DELETE', tokenAdminA);
    assert.equal(unlinkA2Res.status, 200);
    assert.equal(unlinkA2Res.json.data.hasLinkedAccount, false);
    assert.equal(unlinkA2Res.json.data.userId, undefined);

    const staffAAfter = await db.staffProfile.findUnique({ where: { id: staffAId } });
    const staffBAfter = await db.staffProfile.findUnique({ where: { id: staffBId } });
    const staffCAfter = await db.staffProfile.findUnique({ where: { id: staffCId } });
    const userFinal = await db.user.findUnique({ where: { id: globalUserId } });

    assert.equal(staffAAfter.status, StaffStatus.TERMINATED);
    assert.equal(staffAAfter.userId, null, 'School A StaffProfile should be unlinked');
    assert.equal(staffBAfter.status, StaffStatus.ACTIVE, 'School B employment must remain ACTIVE');
    assert.equal(staffBAfter.userId, globalUserId, 'School B StaffProfile must remain linked to global User');
    assert.equal(staffCAfter.status, StaffStatus.ACTIVE, 'School C employment must remain ACTIVE');
    assert.equal(staffCAfter.userId, globalUserId, 'School C StaffProfile must remain linked to global User');
    assert.equal(userFinal.isActive, true, 'Global User must remain active');
    assert.equal(userFinal.isSuspended, false, 'Global User must remain unsuspended');

    // User can still log in and operate in School B/C
    const loginRes = await reqJson('/api/v1/auth/login', 'POST', null, {
      email: sharedEmail,
      password: passwordA,
    });
    assert.equal(loginRes.status, 200, `Global User login should still succeed after School A termination/unlink: ${JSON.stringify(loginRes)}`);
  } finally {
    await app.close();

    const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');
    const maint = maintPrisma || db;

    const tenantIds = [tenant1Id, tenant2Id];
    const userIds = Array.from(createdUserIds);

    await maint.securityAuditLog.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.portalInvitation.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.staffStatusHistory.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.staffCampusAllocation.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.staffProfile.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.userSchoolAccess.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.memberRoleAssignment.deleteMany({ where: { membership: { tenantId: { in: tenantIds } } } });
    await maint.tenantMembership.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.role.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.campus.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.school.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.tenant.deleteMany({ where: { id: { in: tenantIds } } });
    await maint.user.deleteMany({ where: { id: { in: userIds } } });

    if (maintPrisma) await maintPrisma.$disconnect();
    await db.$disconnect();
  }
});
