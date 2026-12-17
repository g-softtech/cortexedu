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
  AcademicStatus,
  StaffStatus,
  EnrollmentStatus,
  Gender,
} = await import('../../../packages/database/dist/index.js');
const { AppModule } = await import('../dist/app.module.js');

// Safety gate: strictly target disposable schoolos_v2_test only
const dbCheck = await db.$queryRawUnsafe(`SELECT current_database() AS db`);
if (dbCheck[0]?.db !== 'schoolos_v2_test') {
  throw new Error(`Refusing to run Phase 2 integration test against '${dbCheck[0]?.db}'; expected 'schoolos_v2_test'.`);
}

test('Phase 2 School Setup Progress, Authorization, Milestones, Portal Conditionals & Regression on schoolos_v2_test', async () => {
  const suffix = Date.now().toString();
  const superAdminId = `p2-super-${suffix}`;
  const inactiveSuperId = `p2-super-inact-${suffix}`;
  const adminAId = `p2-admin-a-${suffix}`;
  const suspendedAdminId = `p2-admin-susp-${suffix}`;
  const teacherId = `p2-teacher-${suffix}`;

  const tenant1Id = `p2-t1-${suffix}`;
  const tenant2Id = `p2-t2-${suffix}`;
  const schoolAId = `p2-sa-${suffix}`;
  const schoolBId = `p2-sb-${suffix}`;
  const schoolCId = `p2-sc-${suffix}`;

  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  try {
    await app.listen(0, '127.0.0.1');
    const port = app.getHttpServer().address().port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const jwtService = app.get(JwtService);

    // Seed isolated tenants, schools, roles & users on schoolos_v2_test
    await db.tenant.createMany({
      data: [
        { id: tenant1Id, name: `P2 Tenant 1 ${suffix}`, slug: `p2-t1-${suffix}`, status: TenantStatus.ACTIVE },
        { id: tenant2Id, name: `P2 Tenant 2 ${suffix}`, slug: `p2-t2-${suffix}`, status: TenantStatus.ACTIVE },
      ],
    });

    await db.school.createMany({
      data: [
        { id: schoolAId, tenantId: tenant1Id, name: `P2 School A ${suffix}`, code: `P2A${suffix.slice(-4)}`, status: SchoolStatus.ACTIVE },
        { id: schoolBId, tenantId: tenant1Id, name: `P2 School B ${suffix}`, code: `P2B${suffix.slice(-4)}`, status: SchoolStatus.ACTIVE },
        { id: schoolCId, tenantId: tenant2Id, name: `P2 School C ${suffix}`, code: `P2C${suffix.slice(-4)}`, status: SchoolStatus.ACTIVE },
      ],
    });

    const campusA = await db.campus.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, name: 'Main Campus', code: 'MAIN', status: SchoolStatus.ACTIVE },
    });

    await db.user.createMany({
      data: [
        { id: superAdminId, email: `${superAdminId}@test.local`, passwordHash: 'x', firstName: 'S', lastName: 'A', platformRole: PlatformRole.SUPER_ADMIN, isActive: true, isSuspended: false },
        { id: inactiveSuperId, email: `${inactiveSuperId}@test.local`, passwordHash: 'x', firstName: 'S', lastName: 'I', platformRole: PlatformRole.SUPER_ADMIN, isActive: false, isSuspended: false },
        { id: adminAId, email: `${adminAId}@test.local`, passwordHash: 'x', firstName: 'A', lastName: 'A', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
        { id: suspendedAdminId, email: `${suspendedAdminId}@test.local`, passwordHash: 'x', firstName: 'A', lastName: 'S', platformRole: PlatformRole.USER, isActive: true, isSuspended: true },
        { id: teacherId, email: `${teacherId}@test.local`, passwordHash: 'x', firstName: 'T', lastName: 'U', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
      ],
    });

    const roleAdmin = await db.role.create({
      data: { tenantId: tenant1Id, code: 'SCHOOL_ADMIN', name: 'School Admin' },
    });
    const roleTeacher = await db.role.create({
      data: { tenantId: tenant1Id, code: 'TEACHER', name: 'Teacher' },
    });

    const memAdmin = await db.tenantMembership.create({
      data: { tenantId: tenant1Id, userId: adminAId, status: MembershipStatus.ACTIVE },
    });
    const memSusp = await db.tenantMembership.create({
      data: { tenantId: tenant1Id, userId: suspendedAdminId, status: MembershipStatus.ACTIVE },
    });
    const memTeacher = await db.tenantMembership.create({
      data: { tenantId: tenant1Id, userId: teacherId, status: MembershipStatus.ACTIVE },
    });

    await db.memberRoleAssignment.createMany({
      data: [
        { membershipId: memAdmin.id, roleId: roleAdmin.id, schoolId: schoolAId },
        { membershipId: memSusp.id, roleId: roleAdmin.id, schoolId: schoolAId },
        { membershipId: memTeacher.id, roleId: roleTeacher.id, schoolId: schoolAId },
      ],
    });

    // adminAId has ACTIVE access ONLY to schoolAId (NOT schoolBId in same tenant, NOT schoolCId in tenant2)
    await db.userSchoolAccess.createMany({
      data: [
        { tenantId: tenant1Id, userId: adminAId, schoolId: schoolAId, campusId: null, status: MembershipStatus.ACTIVE },
        { tenantId: tenant1Id, userId: suspendedAdminId, schoolId: schoolAId, campusId: null, status: MembershipStatus.ACTIVE },
        { tenantId: tenant1Id, userId: teacherId, schoolId: schoolAId, campusId: campusA.id, status: MembershipStatus.ACTIVE },
      ],
    });

    const tokenSuper = await jwtService.signAsync({ sub: superAdminId, platformRole: PlatformRole.SUPER_ADMIN });
    const tokenInactSuper = await jwtService.signAsync({ sub: inactiveSuperId, platformRole: PlatformRole.SUPER_ADMIN });
    const tokenAdminA = await jwtService.signAsync({ sub: adminAId, platformRole: PlatformRole.USER });
    const tokenSuspAdmin = await jwtService.signAsync({ sub: suspendedAdminId, platformRole: PlatformRole.USER });
    const tokenTeacher = await jwtService.signAsync({ sub: teacherId, platformRole: PlatformRole.USER });

    const fetchProgress = (sid, token) =>
      fetch(`${baseUrl}/api/v1/school-setup/progress?schoolId=${encodeURIComponent(sid)}`, {
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });

    // 1. Authorization & Cross-School Isolation checks
    assert.equal((await fetchProgress(schoolAId, null)).status, 401);
    assert.equal((await fetchProgress('', tokenAdminA)).status, 400);
    assert.equal((await fetchProgress(schoolAId, tokenInactSuper)).status, 403);
    assert.equal((await fetchProgress(schoolAId, tokenSuspAdmin)).status, 403);
    assert.equal((await fetchProgress(schoolAId, tokenTeacher)).status, 403);
    // Same tenant, different school without UserSchoolAccess -> 403
    assert.equal((await fetchProgress(schoolBId, tokenAdminA)).status, 403);
    // Different tenant -> 403
    assert.equal((await fetchProgress(schoolCId, tokenAdminA)).status, 403);
    // Active SUPER_ADMIN without tenant membership -> 200
    assert.equal((await fetchProgress(schoolAId, tokenSuper)).status, 200);

    // 2. Initial newly-provisioned state (Campuses only = 1/5 Foundational, IN_PROGRESS, Portal N/A)
    const initRes = await fetchProgress(schoolAId, tokenAdminA);
    assert.equal(initRes.status, 200);
    const initData = (await initRes.json()).data;
    assert.equal(initData.milestone, 'IN_PROGRESS');
    assert.equal(initData.foundational.completed, 1);
    assert.equal(initData.foundational.total, 5);
    assert.equal(initData.recommended.completed, 0);
    assert.equal(initData.recommended.total, 4);
    assert.equal(initData.conditional.status, 'NOT_APPLICABLE');
    assert.equal(initData.operational.ready, false);

    // 3. Complete remaining 4 foundational items (contact email only; no motto/address/logo/color) -> FOUNDATION_READY
    await db.schoolBranding.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, email: 'office@p2a.test' },
    });
    const year = await db.academicYear.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, name: '2026/2027', code: '2026-2027', startDate: new Date('2026-09-01'), endDate: new Date('2027-07-01'), isCurrent: true, status: AcademicStatus.ACTIVE },
    });
    const term = await db.academicTerm.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, name: 'Term 1', code: 'T1', startDate: new Date('2026-09-01'), endDate: new Date('2026-12-15'), isCurrent: true, status: AcademicStatus.ACTIVE },
    });
    const cls = await db.class.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, name: 'Grade 1', code: 'G1', displayOrder: 1 },
    });
    const arm = await db.classArm.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, classId: cls.id, name: 'A', code: 'A' },
    });
    const dept = await db.department.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, name: 'Sciences', code: 'SCI' },
    });
    const subj = await db.subject.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, departmentId: dept.id, name: 'Mathematics', normalizedName: 'mathematics', code: 'MTH', normalizedCode: 'mth' },
    });

    const foundData = (await (await fetchProgress(schoolAId, tokenAdminA)).json()).data;
    assert.equal(foundData.milestone, 'FOUNDATION_READY');
    assert.equal(foundData.foundational.completed, 5);
    assert.equal(foundData.foundational.ready, true);
    assert.equal(foundData.recommended.completed, 0);
    assert.equal(foundData.operational.ready, false);

    // 4. Add Curriculum Offering + Staff + Teacher Assignment (0 students, Portal disabled) -> OPERATIONALLY_READY
    await db.classSubjectOffering.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, classId: cls.id, subjectId: subj.id, periodsPerWeek: 4 },
    });
    const staff = await db.staffProfile.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, primaryCampusId: campusA.id, staffNumber: `STF-${suffix}`, firstName: 'Tunde', lastName: 'Bello', email: `tunde.${suffix}@p2a.test`, gender: Gender.MALE, dateOfBirth: new Date('1990-01-01'), status: StaffStatus.ACTIVE },
    });
    await db.teacherSubjectAssignment.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, staffProfileId: staff.id, subjectId: subj.id, classId: cls.id, classArmId: arm.id },
    });

    const opData = (await (await fetchProgress(schoolAId, tokenAdminA)).json()).data;
    assert.equal(opData.milestone, 'OPERATIONALLY_READY');
    assert.equal(opData.recommended.completed, 2);
    assert.equal(opData.conditional.status, 'NOT_APPLICABLE');
    assert.equal(opData.operational.ready, true);

    // 5. Enable Portal with invalid STAGE_GRADE_FILTER (null min order, 0 eligible classes) -> WARNING + FOUNDATION_READY
    await db.portalSchoolConfig.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, isStudentPortalEnabled: true, studentEligibilityMode: 'STAGE_GRADE_FILTER', minimumClassDisplayOrder: null },
    });
    const warnData = (await (await fetchProgress(schoolAId, tokenAdminA)).json()).data;
    assert.equal(warnData.conditional.status, 'WARNING');
    assert.ok(warnData.conditional.warning);
    assert.equal(warnData.milestone, 'FOUNDATION_READY');
    assert.equal(warnData.operational.ready, false);

    // Fix Portal threshold -> returns to OPERATIONALLY_READY
    await db.portalSchoolConfig.update({
      where: { tenantId_schoolId: { tenantId: tenant1Id, schoolId: schoolAId } },
      data: { minimumClassDisplayOrder: 1 },
    });
    const portalOkData = (await (await fetchProgress(schoolAId, tokenAdminA)).json()).data;
    assert.equal(portalOkData.conditional.status, 'COMPLETE');
    assert.equal(portalOkData.milestone, 'OPERATIONALLY_READY');

    // 6. Add Branding Polish + Student Enrollment -> Recommended 4/4
    await db.schoolBranding.update({
      where: { tenantId_schoolId: { tenantId: tenant1Id, schoolId: schoolAId } },
      data: { address: '10 Test Road', motto: 'Learn Forward' },
    });
    const student = await db.student.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, studentNumber: `STU-${suffix}`, firstName: 'Kemi', lastName: 'Ade', gender: Gender.FEMALE },
    });
    await db.studentEnrollment.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, campusId: campusA.id, studentId: student.id, academicYearId: year.id, classId: cls.id, classArmId: arm.id, status: EnrollmentStatus.ACTIVE },
    });

    const fullRecData = (await (await fetchProgress(schoolAId, tokenAdminA)).json()).data;
    assert.equal(fullRecData.recommended.completed, 4);
    assert.equal(fullRecData.recommended.total, 4);
    assert.equal(fullRecData.milestone, 'OPERATIONALLY_READY');

    // 7. Regression tests: invalidating each foundational requirement reverts milestone to IN_PROGRESS
    // 7a. Deactivate last ACTIVE Campus
    await db.campus.update({ where: { id: campusA.id }, data: { status: SchoolStatus.INACTIVE } });
    assert.equal((await (await fetchProgress(schoolAId, tokenAdminA)).json()).data.milestone, 'IN_PROGRESS');
    await db.campus.update({ where: { id: campusA.id }, data: { status: SchoolStatus.ACTIVE } });
    assert.equal((await (await fetchProgress(schoolAId, tokenAdminA)).json()).data.milestone, 'OPERATIONALLY_READY');

    // 7b. Invalidate School.name (blank) -> invalidates School Identity & Contact
    await db.school.update({ where: { id: schoolAId }, data: { name: '   ' } });
    let regData = (await (await fetchProgress(schoolAId, tokenAdminA)).json()).data;
    assert.equal(regData.milestone, 'IN_PROGRESS');
    assert.equal(regData.items.find((i) => i.key === 'identity_contact').completed, false);
    await db.school.update({ where: { id: schoolAId }, data: { name: `P2 School A ${suffix}` } });

    // 7c. Deactivate current AcademicTerm
    await db.academicTerm.update({ where: { id: term.id }, data: { isCurrent: false } });
    assert.equal((await (await fetchProgress(schoolAId, tokenAdminA)).json()).data.milestone, 'IN_PROGRESS');
    await db.academicTerm.update({ where: { id: term.id }, data: { isCurrent: true } });

    // 7d. Remove last ClassArm (use test maintenance client for Tier 2 cleanup)
    const { maintPrisma: testMaint } = createTestMaintenanceClient('schoolos_v2_test');
    const delClient = testMaint || db;
    try {
      await delClient.studentEnrollment.deleteMany({ where: { schoolId: schoolAId } });
      await delClient.teacherSubjectAssignment.deleteMany({ where: { schoolId: schoolAId } });
      await delClient.classArm.deleteMany({ where: { schoolId: schoolAId } });
      regData = (await (await fetchProgress(schoolAId, tokenAdminA)).json()).data;
      assert.equal(regData.milestone, 'IN_PROGRESS');
      assert.equal(regData.items.find((i) => i.key === 'classes_arms').completed, false);

      // Remove last Class
      await delClient.classSubjectOffering.deleteMany({ where: { schoolId: schoolAId } });
      await delClient.class.deleteMany({ where: { schoolId: schoolAId } });
      regData = (await (await fetchProgress(schoolAId, tokenAdminA)).json()).data;
      assert.equal(regData.milestone, 'IN_PROGRESS');
      assert.equal(regData.items.find((i) => i.key === 'classes_arms').completed, false);
      assert.equal(regData.items.find((i) => i.key === 'classes_arms').metrics.classesCount, 0);

      // 7e. Remove last Subject -> invalidates departments_subjects
      await delClient.subject.deleteMany({ where: { schoolId: schoolAId } });
      regData = (await (await fetchProgress(schoolAId, tokenAdminA)).json()).data;
      assert.equal(regData.milestone, 'IN_PROGRESS');
      assert.equal(regData.items.find((i) => i.key === 'departments_subjects').completed, false);

      // Remove last Department
      await delClient.department.deleteMany({ where: { schoolId: schoolAId } });
      regData = (await (await fetchProgress(schoolAId, tokenAdminA)).json()).data;
      assert.equal(regData.milestone, 'IN_PROGRESS');
      assert.equal(regData.items.find((i) => i.key === 'departments_subjects').completed, false);
      assert.equal(regData.items.find((i) => i.key === 'departments_subjects').metrics.departmentsCount, 0);
    } finally {
      if (testMaint) await testMaint.$disconnect();
    }
  } finally {
    await app.close();

    const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');
    const maint = maintPrisma || db;
    const tenantIds = [tenant1Id, tenant2Id];
    const userIds = [superAdminId, inactiveSuperId, adminAId, suspendedAdminId, teacherId];
    await maint.studentEnrollment.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.student.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.teacherSubjectAssignment.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.staffProfile.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.classSubjectOffering.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.subject.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.department.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.classArm.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.class.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.academicTerm.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.academicYear.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.portalSchoolConfig.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.schoolBranding.deleteMany({ where: { tenantId: { in: tenantIds } } });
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
