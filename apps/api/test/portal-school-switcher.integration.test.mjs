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
  StudentStatus,
  GuardianRelationship,
} = await import('../../../packages/database/dist/index.js');
const { AppModule } = await import('../dist/app.module.js');
const { assignMemberRole } = await import('../dist/modules/common/auth/role-resolution.helper.js');

const dbCheck = await db.$queryRawUnsafe(`SELECT current_database() AS db`);
if (dbCheck[0]?.db !== 'schoolos_v2_test') {
  throw new Error(`Refusing to run portal school-switcher test against '${dbCheck[0]?.db}'; expected 'schoolos_v2_test'.`);
}

test('Portal multi-school switcher context, destination-role resolution, stale selection rejection & unlink isolation on schoolos_v2_test', async () => {
  const suffix = Date.now().toString();
  const tenant1Id = crypto.randomUUID();
  const tenant2Id = crypto.randomUUID();

  const schoolAId = crypto.randomUUID(); // Tenant 1 - School A (GUARDIAN + TEACHER)
  const schoolBId = crypto.randomUUID(); // Tenant 2 - School B (TEACHER only)
  const schoolCId = crypto.randomUUID(); // Tenant 2 - School C (unlinked StaffProfile)

  const campusAId = crypto.randomUUID();
  const campusBId = crypto.randomUUID();
  const campusCId = crypto.randomUUID();

  const multiUserId = crypto.randomUUID();
  const userEmail = `portal.switch.${suffix}@schoolos-isolation.test`;

  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  try {
    await app.listen(0, '127.0.0.1');
    const port = app.getHttpServer().address().port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const jwtService = app.get(JwtService);

    await db.tenant.createMany({
      data: [
        { id: tenant1Id, name: `PS T1 ${suffix}`, slug: `ps-t1-${suffix}`, status: TenantStatus.ACTIVE },
        { id: tenant2Id, name: `PS T2 ${suffix}`, slug: `ps-t2-${suffix}`, status: TenantStatus.ACTIVE },
      ],
    });

    await db.school.createMany({
      data: [
        { id: schoolAId, tenantId: tenant1Id, name: `PS School A ${suffix}`, code: `PSA${suffix.slice(-5)}`, status: SchoolStatus.ACTIVE },
        { id: schoolBId, tenantId: tenant2Id, name: `PS School B ${suffix}`, code: `PSB${suffix.slice(-5)}`, status: SchoolStatus.ACTIVE },
        { id: schoolCId, tenantId: tenant2Id, name: `PS School C ${suffix}`, code: `PSC${suffix.slice(-5)}`, status: SchoolStatus.ACTIVE },
      ],
    });

    await db.campus.createMany({
      data: [
        { id: campusAId, tenantId: tenant1Id, schoolId: schoolAId, name: 'Campus A', code: 'CA', status: SchoolStatus.ACTIVE },
        { id: campusBId, tenantId: tenant2Id, schoolId: schoolBId, name: 'Campus B', code: 'CB', status: SchoolStatus.ACTIVE },
        { id: campusCId, tenantId: tenant2Id, schoolId: schoolCId, name: 'Campus C', code: 'CC', status: SchoolStatus.ACTIVE },
      ],
    });

    await db.user.create({
      data: {
        id: multiUserId,
        email: userEmail,
        passwordHash: 'x',
        firstName: 'Tope',
        lastName: 'Jayeoba',
        platformRole: PlatformRole.USER,
        isActive: true,
        isSuspended: false,
      },
    });

    const roleTeacherT1 = await db.role.create({ data: { tenantId: tenant1Id, code: 'TEACHER', name: 'Teacher' } });
    const roleGuardianT1 = await db.role.create({ data: { tenantId: tenant1Id, code: 'GUARDIAN', name: 'Guardian' } });
    const roleTeacherT2 = await db.role.create({ data: { tenantId: tenant2Id, code: 'TEACHER', name: 'Teacher' } });

    const memT1 = await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: multiUserId, status: MembershipStatus.ACTIVE } });
    const memT2 = await db.tenantMembership.create({ data: { tenantId: tenant2Id, userId: multiUserId, status: MembershipStatus.ACTIVE } });

    await assignMemberRole({ membershipId: memT1.id, roleId: roleTeacherT1.id, roleCode: 'TEACHER', schoolId: schoolAId });
    await assignMemberRole({ membershipId: memT1.id, roleId: roleGuardianT1.id, roleCode: 'GUARDIAN', schoolId: schoolAId });
    await assignMemberRole({ membershipId: memT2.id, roleId: roleTeacherT2.id, roleCode: 'TEACHER', schoolId: schoolBId });

    await db.userSchoolAccess.createMany({
      data: [
        { tenantId: tenant1Id, schoolId: schoolAId, userId: multiUserId, campusId: campusAId, status: MembershipStatus.ACTIVE },
        { tenantId: tenant2Id, schoolId: schoolBId, userId: multiUserId, campusId: campusBId, status: MembershipStatus.ACTIVE },
      ],
    });

    const staffA = await db.staffProfile.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        userId: multiUserId,
        staffNumber: `PSA-${suffix.slice(-5)}-1`,
        firstName: 'Tope',
        lastName: 'Jayeoba',
        email: userEmail,
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1990-01-01'),
        joiningDate: new Date('2025-09-01'),
        staffType: StaffType.TEACHING,
        status: StaffStatus.ACTIVE,
        primaryCampusId: campusAId,
      },
    });

    const staffB = await db.staffProfile.create({
      data: {
        tenantId: tenant2Id,
        schoolId: schoolBId,
        userId: multiUserId,
        staffNumber: `PSB-${suffix.slice(-5)}-1`,
        firstName: 'Tolu',
        lastName: 'Jayeoba',
        email: userEmail,
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1990-01-01'),
        joiningDate: new Date('2025-09-01'),
        staffType: StaffType.TEACHING,
        status: StaffStatus.ACTIVE,
        primaryCampusId: campusBId,
      },
    });

    // Unlinked StaffProfile in School C (must NOT appear in availableExperiences and must return 403)
    await db.staffProfile.create({
      data: {
        tenantId: tenant2Id,
        schoolId: schoolCId,
        userId: null,
        staffNumber: `PSC-${suffix.slice(-5)}-1`,
        firstName: 'Unlinked',
        lastName: 'Jayeoba',
        email: userEmail,
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1990-01-01'),
        joiningDate: new Date('2025-09-01'),
        staffType: StaffType.TEACHING,
        status: StaffStatus.ACTIVE,
        primaryCampusId: campusCId,
      },
    });

    // Guardian + Ward in School A only
    const guardian = await db.guardian.create({
      data: { tenantId: tenant1Id, userId: multiUserId, email: userEmail, firstName: 'Tope', lastName: 'Jayeoba', phone: '+2348000000099' },
    });
    const wardA = await db.student.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        studentNumber: `PSW-${suffix.slice(-5)}-1`,
        firstName: 'Ward',
        lastName: 'Alpha',
        gender: Gender.MALE,
        status: StudentStatus.ACTIVE,
      },
    });
    await db.studentGuardian.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, studentId: wardA.id, guardianId: guardian.id, relationship: GuardianRelationship.MOTHER },
    });

    const token = jwtService.sign({ sub: multiUserId, email: userEmail, platformRole: 'USER' });
    const getContext = async (qs = '') => {
      const res = await fetch(`${baseUrl}/api/v1/portal/context${qs}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      return { status: res.status, json };
    };

    // 1. Lists only authorized schools (School A and School B, NOT unlinked School C)
    const initialRes = await getContext();
    assert.equal(initialRes.status, 200);
    const expSchoolIds = [...new Set(initialRes.json.data.availableExperiences.map((e) => e.schoolId))].sort();
    assert.deepEqual(expSchoolIds, [schoolAId, schoolBId].sort(), 'Must expose only authorized schools');

    // 2. Switching to School B updates activeSchool, primaryCampus, and StaffProfile without mutating School A
    const switchBRes = await getContext(`?schoolId=${schoolBId}&role=GUARDIAN`);
    assert.equal(switchBRes.status, 200);
    assert.equal(switchBRes.json.data.activeContext.activeSchool.id, schoolBId);
    assert.equal(
      switchBRes.json.data.activeContext.activeRole,
      'TEACHER',
      'Must resolve authorized TEACHER role in School B instead of falling back to generic STAFF when query.role=GUARDIAN is invalid there',
    );
    assert.equal(switchBRes.json.data.activeContext.teacherData.staffProfileId, staffB.id);
    assert.equal(switchBRes.json.data.activeContext.teacherData.primaryCampus.id, campusBId);
    assert.equal(switchBRes.json.data.activeContext.guardianData, null, 'Must not expose School A guardian data in School B');

    // 3. Stale/unlinked/unauthorized schoolId is rejected with 403
    const unlinkedCRes = await getContext(`?schoolId=${schoolCId}`);
    assert.equal(unlinkedCRes.status, 403, 'Unlinked School C must be rejected with 403');

    // 4. Verify School A StaffProfile and linkage remained untouched during switch
    const staffAAfterSwitch = await db.staffProfile.findUnique({ where: { id: staffA.id } });
    const staffBAfterSwitch = await db.staffProfile.findUnique({ where: { id: staffB.id } });
    assert.equal(staffAAfterSwitch.userId, multiUserId);
    assert.equal(staffBAfterSwitch.userId, multiUserId);

    // 5. Unlinking School B revokes School B context while preserving School A
    await db.staffProfile.update({ where: { id: staffB.id }, data: { userId: null } });
    const afterUnlinkB = await getContext(`?schoolId=${schoolBId}`);
    assert.equal(afterUnlinkB.status, 403, 'Revoked/unlinked School B selection must be rejected with 403');

    const afterUnlinkA = await getContext(`?schoolId=${schoolAId}`);
    assert.equal(afterUnlinkA.status, 200, 'School A must remain accessible after School B unlink');
    assert.equal(afterUnlinkA.json.data.activeContext.teacherData.staffProfileId, staffA.id);
  } finally {
    await app.close();

    const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');
    const maint = maintPrisma || db;
    const tenantIds = [tenant1Id, tenant2Id];

    await maint.studentGuardian.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.guardian.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.student.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.staffProfile.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.userSchoolAccess.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.memberRoleAssignment.deleteMany({ where: { membership: { tenantId: { in: tenantIds } } } });
    await maint.tenantMembership.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.role.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.campus.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.school.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.tenant.deleteMany({ where: { id: { in: tenantIds } } });
    await maint.user.deleteMany({ where: { id: multiUserId } });

    if (maintPrisma) await maintPrisma.$disconnect();
    await db.$disconnect();
  }
});
