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
  StudentStatus,
  GuardianRelationship,
} = await import('../../../packages/database/dist/index.js');
const { AppModule } = await import('../dist/app.module.js');
const { assignMemberRole } = await import('../dist/modules/common/auth/role-resolution.helper.js');
const { ReportCardService } = await import('../dist/modules/gradebook-workflow/services/report-card.service.js');

// Safety gate: strictly target disposable schoolos_v2_test only
const dbCheck = await db.$queryRawUnsafe(`SELECT current_database() AS db`);
if (dbCheck[0]?.db !== 'schoolos_v2_test') {
  throw new Error(`Refusing to run ReportCard authorization test against '${dbCheck[0]?.db}'; expected 'schoolos_v2_test'.`);
}

test('ReportCardService.getAuthorizedStudents requires schoolId and enforces school-scoped Guardian/Student isolation on schoolos_v2_test', async () => {
  const suffix = Date.now().toString();
  const tenant1Id = crypto.randomUUID();
  const tenant2Id = crypto.randomUUID();

  const schoolAId = crypto.randomUUID(); // Tenant 1 - School A
  const schoolBId = crypto.randomUUID(); // Tenant 1 - School B
  const schoolCId = crypto.randomUUID(); // Tenant 2 - School C

  const guardianUserId = crypto.randomUUID();
  const studentUserId = crypto.randomUUID();
  const schoolAdminUserId = crypto.randomUUID();

  const guardianEmail = `rc.guardian.${suffix}@schoolos-isolation.test`;
  const studentEmail = `rc.student.${suffix}@schoolos-isolation.test`;
  const adminEmail = `rc.admin.${suffix}@schoolos-isolation.test`;

  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  try {
    await app.listen(0, '127.0.0.1');
    const port = app.getHttpServer().address().port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const jwtService = app.get(JwtService);

    await db.tenant.createMany({
      data: [
        { id: tenant1Id, name: `RC T1 ${suffix}`, slug: `rc-t1-${suffix}`, status: TenantStatus.ACTIVE },
        { id: tenant2Id, name: `RC T2 ${suffix}`, slug: `rc-t2-${suffix}`, status: TenantStatus.ACTIVE },
      ],
    });

    await db.school.createMany({
      data: [
        { id: schoolAId, tenantId: tenant1Id, name: `RC School A ${suffix}`, code: `RCA${suffix.slice(-5)}`, status: SchoolStatus.ACTIVE },
        { id: schoolBId, tenantId: tenant1Id, name: `RC School B ${suffix}`, code: `RCB${suffix.slice(-5)}`, status: SchoolStatus.ACTIVE },
        { id: schoolCId, tenantId: tenant2Id, name: `RC School C ${suffix}`, code: `RCC${suffix.slice(-5)}`, status: SchoolStatus.ACTIVE },
      ],
    });

    await db.user.createMany({
      data: [
        { id: guardianUserId, email: guardianEmail, passwordHash: 'x', firstName: 'Grace', lastName: 'Guardian', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
        { id: studentUserId, email: studentEmail, passwordHash: 'x', firstName: 'SharedName', lastName: `Student${suffix}`, platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
        { id: schoolAdminUserId, email: adminEmail, passwordHash: 'x', firstName: 'Alice', lastName: 'Admin', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
      ],
    });

    const roleGuardianT1 = await db.role.create({ data: { tenantId: tenant1Id, code: 'GUARDIAN', name: 'Guardian' } });
    const roleTeacherT1 = await db.role.create({ data: { tenantId: tenant1Id, code: 'TEACHER', name: 'Teacher' } });
    const roleStudentT1 = await db.role.create({ data: { tenantId: tenant1Id, code: 'STUDENT', name: 'Student' } });
    const roleAdminT1 = await db.role.create({ data: { tenantId: tenant1Id, code: 'SCHOOL_ADMIN', name: 'School Admin' } });

    const memGuardian = await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: guardianUserId, status: MembershipStatus.ACTIVE } });
    const memStudent = await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: studentUserId, status: MembershipStatus.ACTIVE } });
    const memAdmin = await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: schoolAdminUserId, status: MembershipStatus.ACTIVE } });

    // Guardian user is GUARDIAN in School A and TEACHER in School B (active access to both)
    await assignMemberRole({ membershipId: memGuardian.id, roleId: roleGuardianT1.id, roleCode: 'GUARDIAN', schoolId: schoolAId });
    await assignMemberRole({ membershipId: memGuardian.id, roleId: roleTeacherT1.id, roleCode: 'TEACHER', schoolId: schoolBId });

    // Student user is STUDENT in School A only
    await assignMemberRole({ membershipId: memStudent.id, roleId: roleStudentT1.id, roleCode: 'STUDENT', schoolId: schoolAId });

    // Admin user is SCHOOL_ADMIN in School A only
    await assignMemberRole({ membershipId: memAdmin.id, roleId: roleAdminT1.id, roleCode: 'SCHOOL_ADMIN', schoolId: schoolAId });

    await db.userSchoolAccess.createMany({
      data: [
        { tenantId: tenant1Id, schoolId: schoolAId, userId: guardianUserId, campusId: null, status: MembershipStatus.ACTIVE },
        { tenantId: tenant1Id, schoolId: schoolBId, userId: guardianUserId, campusId: null, status: MembershipStatus.ACTIVE },
        { tenantId: tenant1Id, schoolId: schoolAId, userId: studentUserId, campusId: null, status: MembershipStatus.ACTIVE },
        { tenantId: tenant1Id, schoolId: schoolAId, userId: schoolAdminUserId, campusId: null, status: MembershipStatus.ACTIVE },
      ],
    });

    // Guardian profile in Tenant 1 linked to wards in School A AND School B
    const guardianProfile = await db.guardian.create({
      data: {
        tenantId: tenant1Id,
        email: guardianEmail,
        firstName: 'Grace',
        lastName: 'Guardian',
        phone: '+2348000000001',
      },
    });

    const wardA = await db.student.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        studentNumber: `RCA-${suffix.slice(-5)}-1`,
        firstName: 'Ward',
        lastName: 'SchoolA',
        gender: Gender.FEMALE,
        status: StudentStatus.ACTIVE,
      },
    });
    const wardB = await db.student.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolBId,
        studentNumber: `RCB-${suffix.slice(-5)}-1`,
        firstName: 'Ward',
        lastName: 'SchoolB',
        gender: Gender.MALE,
        status: StudentStatus.ACTIVE,
      },
    });
    await db.studentGuardian.createMany({
      data: [
        { tenantId: tenant1Id, schoolId: schoolAId, studentId: wardA.id, guardianId: guardianProfile.id, relationship: GuardianRelationship.MOTHER },
        { tenantId: tenant1Id, schoolId: schoolBId, studentId: wardB.id, guardianId: guardianProfile.id, relationship: GuardianRelationship.MOTHER },
      ],
    });

    // Students with identical firstName/lastName in School A (Tenant 1) and School C (Tenant 2)
    const studentA = await db.student.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        studentNumber: `STU-A-${suffix.slice(-5)}`,
        firstName: 'SharedName',
        lastName: `Student${suffix}`,
        gender: Gender.MALE,
        status: StudentStatus.ACTIVE,
      },
    });
    await db.student.create({
      data: {
        tenantId: tenant2Id,
        schoolId: schoolCId,
        studentNumber: `STU-C-${suffix.slice(-5)}`,
        firstName: 'SharedName',
        lastName: `Student${suffix}`,
        gender: Gender.MALE,
        status: StudentStatus.ACTIVE,
      },
    });

    const guardianToken = jwtService.sign({ sub: guardianUserId, email: guardianEmail, platformRole: 'USER' });
    const studentToken = jwtService.sign({ sub: studentUserId, email: studentEmail, platformRole: 'USER' });
    const adminToken = jwtService.sign({ sub: schoolAdminUserId, email: adminEmail, platformRole: 'USER' });

    const getJson = async (path, token) => {
      const res = await fetch(`${baseUrl}${path}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => ({}));
      return { status: res.status, json };
    };

    // 1. Missing or invalid schoolId is rejected before querying Guardian or Student records
    const missingSchoolRes = await getJson('/api/v1/academics/report-cards/my-students', guardianToken);
    assert.equal(missingSchoolRes.status, 400, 'Missing schoolId must return 400');

    const blankSchoolRes = await getJson('/api/v1/academics/report-cards/my-students?schoolId=%20%20', studentToken);
    assert.equal(blankSchoolRes.status, 400, 'Blank schoolId must return 400');

    const unknownSchoolRes = await getJson(`/api/v1/academics/report-cards/my-students?schoolId=${crypto.randomUUID()}`, guardianToken);
    assert.equal(unknownSchoolRes.status, 404, 'Non-existent schoolId must return 404');

    // 2. Guardian retrieves ONLY wards authorized in the requested school (School A)
    const guardianSchoolARes = await getJson(`/api/v1/academics/report-cards/my-students?schoolId=${schoolAId}`, guardianToken);
    assert.equal(guardianSchoolARes.status, 200);
    assert.equal(guardianSchoolARes.json.data.length, 1);
    assert.equal(guardianSchoolARes.json.data[0].id, wardA.id, 'Must return only School A ward');

    // 3. Guardian in School A + Teacher in School B does NOT grant Guardian access in School B
    const guardianSchoolBRes = await getJson(`/api/v1/academics/report-cards/my-students?schoolId=${schoolBId}`, guardianToken);
    assert.equal(guardianSchoolBRes.status, 200);
    assert.deepEqual(guardianSchoolBRes.json.data, [], 'Guardian role in School A must not grant Guardian ward access in School B');

    // 4. Student lookup is scoped to requested school and tenant
    const studentSchoolARes = await getJson(`/api/v1/academics/report-cards/my-students?schoolId=${schoolAId}`, studentToken);
    assert.equal(studentSchoolARes.status, 200);
    assert.equal(studentSchoolARes.json.data.length, 1);
    assert.equal(studentSchoolARes.json.data[0].id, studentA.id, 'Must return School A student record only');

    const studentSchoolBRes = await getJson(`/api/v1/academics/report-cards/my-students?schoolId=${schoolBId}`, studentToken);
    assert.equal(studentSchoolBRes.status, 403, 'Student without UserSchoolAccess in School B must be rejected');

    const studentSchoolCRes = await getJson(`/api/v1/academics/report-cards/my-students?schoolId=${schoolCId}`, studentToken);
    assert.equal(studentSchoolCRes.status, 403, 'Student in Tenant 1 must be rejected for Tenant 2 School C');

    // 5. Existing explicit-school authorization continues to work (and cross-school admin remains blocked)
    const adminSchoolARes = await getJson(`/api/v1/academics/report-cards/my-students?schoolId=${schoolAId}`, adminToken);
    assert.equal(adminSchoolARes.status, 200);
    assert.deepEqual(adminSchoolARes.json.data, []);

    const adminSchoolBRes = await getJson(`/api/v1/academics/report-cards/my-students?schoolId=${schoolBId}`, adminToken);
    assert.equal(adminSchoolBRes.status, 403, 'SCHOOL_ADMIN in School A must be rejected on School B report-cards/my-students');

    const reportCardService = app.get(ReportCardService);
    const callerAuthA = await reportCardService.authorizeCaller({ sub: schoolAdminUserId }, schoolAId);
    assert.equal(callerAuthA.role, 'ADMIN');
    assert.equal(callerAuthA.schoolId, schoolAId);
    await assert.rejects(
      () => reportCardService.authorizeCaller({ sub: schoolAdminUserId }, schoolBId),
      /lacks authorization for this school/i,
      'SCHOOL_ADMIN in School A must be rejected by authorizeCaller on School B',
    );
  } finally {
    await app.close();

    const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');
    const maint = maintPrisma || db;

    const tenantIds = [tenant1Id, tenant2Id];
    const userIds = [guardianUserId, studentUserId, schoolAdminUserId];

    await maint.studentGuardian.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.guardian.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.student.deleteMany({ where: { tenantId: { in: tenantIds } } });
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
