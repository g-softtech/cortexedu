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
  EnrollmentStatus,
  Gender,
  DayOfWeek,
} = await import('../../../packages/database/dist/index.js');
const { AppModule } = await import('../dist/app.module.js');

// Safety gate: strictly target disposable schoolos_v2_test only
const dbCheck = await db.$queryRawUnsafe(`SELECT current_database() AS db`);
if (dbCheck[0]?.db !== 'schoolos_v2_test') {
  throw new Error(`Refusing to run Class/Arm management test against '${dbCheck[0]?.db}'; expected 'schoolos_v2_test'.`);
}

test('Class and ClassArm PATCH, Status, Safe DELETE, Cascade Guard, Isolation & Concurrency on schoolos_v2_test', async () => {
  const suffix = Date.now().toString();
  const adminAId = `ca-admin-a-${suffix}`;
  const inactiveAdminId = `ca-admin-inact-${suffix}`;
  const teacherId = `ca-teacher-${suffix}`;
  const superAdminId = `ca-super-${suffix}`;

  const tenant1Id = `ca-t1-${suffix}`;
  const tenant2Id = `ca-t2-${suffix}`;
  const schoolAId = `ca-sa-${suffix}`;
  const schoolBId = `ca-sb-${suffix}`;
  const schoolCId = `ca-sc-${suffix}`;

  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  try {
    await app.listen(0, '127.0.0.1');
    const port = app.getHttpServer().address().port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const jwtService = app.get(JwtService);

    await db.tenant.createMany({
      data: [
        { id: tenant1Id, name: `CA T1 ${suffix}`, slug: `ca-t1-${suffix}`, status: TenantStatus.ACTIVE },
        { id: tenant2Id, name: `CA T2 ${suffix}`, slug: `ca-t2-${suffix}`, status: TenantStatus.ACTIVE },
      ],
    });
    await db.school.createMany({
      data: [
        { id: schoolAId, tenantId: tenant1Id, name: `CA School A ${suffix}`, code: `CAA${suffix.slice(-4)}`, status: SchoolStatus.ACTIVE },
        { id: schoolBId, tenantId: tenant1Id, name: `CA School B ${suffix}`, code: `CAB${suffix.slice(-4)}`, status: SchoolStatus.ACTIVE },
        { id: schoolCId, tenantId: tenant2Id, name: `CA School C ${suffix}`, code: `CAC${suffix.slice(-4)}`, status: SchoolStatus.ACTIVE },
      ],
    });

    const campusA = await db.campus.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, name: 'Main Campus', code: 'MAIN', status: SchoolStatus.ACTIVE },
    });

    await db.user.createMany({
      data: [
        { id: superAdminId, email: `${superAdminId}@test.local`, passwordHash: 'x', firstName: 'S', lastName: 'A', platformRole: PlatformRole.SUPER_ADMIN, isActive: true, isSuspended: false },
        { id: adminAId, email: `${adminAId}@test.local`, passwordHash: 'x', firstName: 'A', lastName: 'A', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
        { id: inactiveAdminId, email: `${inactiveAdminId}@test.local`, passwordHash: 'x', firstName: 'I', lastName: 'A', platformRole: PlatformRole.USER, isActive: false, isSuspended: false },
        { id: teacherId, email: `${teacherId}@test.local`, passwordHash: 'x', firstName: 'T', lastName: 'U', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
      ],
    });

    const roleAdmin = await db.role.create({ data: { tenantId: tenant1Id, code: 'SCHOOL_ADMIN', name: 'School Admin' } });
    const roleTeacher = await db.role.create({ data: { tenantId: tenant1Id, code: 'TEACHER', name: 'Teacher' } });

    const memAdmin = await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: adminAId, status: MembershipStatus.ACTIVE } });
    const memInact = await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: inactiveAdminId, status: MembershipStatus.ACTIVE } });
    const memTeacher = await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: teacherId, status: MembershipStatus.ACTIVE } });

    await db.memberRoleAssignment.createMany({
      data: [
        { membershipId: memAdmin.id, roleId: roleAdmin.id, schoolId: schoolAId },
        { membershipId: memInact.id, roleId: roleAdmin.id, schoolId: schoolAId },
        { membershipId: memTeacher.id, roleId: roleTeacher.id, schoolId: schoolAId },
      ],
    });

    await db.userSchoolAccess.createMany({
      data: [
        { tenantId: tenant1Id, userId: adminAId, schoolId: schoolAId, campusId: null, status: MembershipStatus.ACTIVE },
        { tenantId: tenant1Id, userId: inactiveAdminId, schoolId: schoolAId, campusId: null, status: MembershipStatus.ACTIVE },
        { tenantId: tenant1Id, userId: teacherId, schoolId: schoolAId, campusId: campusA.id, status: MembershipStatus.ACTIVE },
      ],
    });

    const tokenAdminA = await jwtService.signAsync({ sub: adminAId, platformRole: PlatformRole.USER });
    const tokenInact = await jwtService.signAsync({ sub: inactiveAdminId, platformRole: PlatformRole.USER });
    const tokenTeacher = await jwtService.signAsync({ sub: teacherId, platformRole: PlatformRole.USER });
    const tokenSuper = await jwtService.signAsync({ sub: superAdminId, platformRole: PlatformRole.SUPER_ADMIN });

    // Seed Classes and Arms
    const cls1 = await db.class.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, name: 'Grade 1', code: 'G1', displayOrder: 1 } });
    const cls2 = await db.class.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, name: 'Grade 2', code: 'G2', displayOrder: 2 } });
    const clsB = await db.class.create({ data: { tenantId: tenant1Id, schoolId: schoolBId, name: 'School B Class', code: 'SB1', displayOrder: 1 } });
    const clsC = await db.class.create({ data: { tenantId: tenant2Id, schoolId: schoolCId, name: 'School C Class', code: 'SC1', displayOrder: 1 } });

    const arm1 = await db.classArm.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, classId: cls1.id, campusId: campusA.id, name: 'Gold', code: 'G1-GOLD', capacity: 30 } });
    const arm2 = await db.classArm.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, classId: cls1.id, campusId: campusA.id, name: 'Silver', code: 'G1-SILVER', capacity: 30 } });
    const armUnused = await db.classArm.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, classId: cls2.id, campusId: campusA.id, name: 'Bronze', code: 'G2-BRONZE', capacity: 25 } });

    // 1. Authorization & Cross-School Isolation checks
    const unauth = await fetch(`${baseUrl}/api/v1/academics/classes/${cls1.id}?schoolId=${schoolAId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'X' }),
    });
    assert.equal(unauth.status, 401);

    const inactRes = await fetch(`${baseUrl}/api/v1/academics/classes/${cls1.id}?schoolId=${schoolAId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenInact}` },
      body: JSON.stringify({ name: 'X' }),
    });
    assert.equal(inactRes.status, 403);

    const teacherRes = await fetch(`${baseUrl}/api/v1/academics/classes/${cls1.id}?schoolId=${schoolAId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenTeacher}` },
      body: JSON.stringify({ name: 'X' }),
    });
    assert.equal(teacherRes.status, 403);

    // Same-tenant cross-school isolation (adminAId has no UserSchoolAccess to schoolBId)
    const crossSameTenant = await fetch(`${baseUrl}/api/v1/academics/classes/${clsB.id}?schoolId=${schoolBId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
      body: JSON.stringify({ name: 'Hacked' }),
    });
    assert.equal(crossSameTenant.status, 403);

    // Cross-tenant isolation
    const crossTenant = await fetch(`${baseUrl}/api/v1/academics/classes/${clsC.id}?schoolId=${schoolCId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${tokenAdminA}` },
    });
    assert.equal(crossTenant.status, 403);

    // 2. Successful Class & Arm PATCH updates + Archive/Deactivate/Reactivate
    const patchClsRes = await fetch(`${baseUrl}/api/v1/academics/classes/${cls1.id}?schoolId=${schoolAId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
      body: JSON.stringify({ name: 'Grade 1 Updated', displayOrder: 5, status: AcademicStatus.INACTIVE }),
    });
    assert.equal(patchClsRes.status, 200);
    const patchClsBody = (await patchClsRes.json()).data;
    assert.equal(patchClsBody.name, 'Grade 1 Updated');
    assert.equal(patchClsBody.displayOrder, 5);
    assert.equal(patchClsBody.status, 'INACTIVE');

    // Reactivate Class
    const reactivateCls = await fetch(`${baseUrl}/api/v1/academics/classes/${cls1.id}?schoolId=${schoolAId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
      body: JSON.stringify({ status: AcademicStatus.ACTIVE }),
    });
    assert.equal(reactivateCls.status, 200);
    assert.equal((await reactivateCls.json()).data.status, 'ACTIVE');

    // Update Arm + Archive + Reactivate
    const patchArmRes = await fetch(`${baseUrl}/api/v1/academics/arms/${arm1.id}?schoolId=${schoolAId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
      body: JSON.stringify({ name: 'Gold Elite', capacity: 40, status: AcademicStatus.ARCHIVED }),
    });
    assert.equal(patchArmRes.status, 200);
    const patchArmBody = (await patchArmRes.json()).data;
    assert.equal(patchArmBody.name, 'Gold Elite');
    assert.equal(patchArmBody.capacity, 40);
    assert.equal(patchArmBody.status, 'ARCHIVED');

    // 3. Validation (400) & Duplicate code conflicts (409)
    const emptyName = await fetch(`${baseUrl}/api/v1/academics/classes/${cls1.id}?schoolId=${schoolAId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
      body: JSON.stringify({ name: '   ' }),
    });
    assert.equal(emptyName.status, 400);

    const dupClsCode = await fetch(`${baseUrl}/api/v1/academics/classes/${cls1.id}?schoolId=${schoolAId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
      body: JSON.stringify({ code: 'G2' }),
    });
    assert.equal(dupClsCode.status, 409);

    const dupArmCode = await fetch(`${baseUrl}/api/v1/academics/arms/${arm1.id}?schoolId=${schoolAId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
      body: JSON.stringify({ code: 'G1-SILVER' }),
    });
    assert.equal(dupArmCode.status, 409);

    // 4. Dependency Protection: StudentEnrollment MUST block deletion with 409 and NOT cascade!
    const year = await db.academicYear.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, name: '2026/2027', code: '2026-2027', startDate: new Date('2026-09-01'), endDate: new Date('2027-07-01'), isCurrent: true, status: AcademicStatus.ACTIVE },
    });
    const student = await db.student.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, studentNumber: `STU-${suffix}`, firstName: 'Ada', lastName: 'Obi', gender: Gender.FEMALE },
    });
    const enrollment = await db.studentEnrollment.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, campusId: campusA.id, studentId: student.id, academicYearId: year.id, classId: cls1.id, classArmId: arm1.id, status: EnrollmentStatus.ACTIVE },
    });

    const delBlockedArm = await fetch(`${baseUrl}/api/v1/academics/arms/${arm1.id}?schoolId=${schoolAId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${tokenAdminA}` },
    });
    assert.equal(delBlockedArm.status, 409);
    const armErrBody = await delBlockedArm.json();
    assert.ok(armErrBody.message.includes('student enrollments'));

    const delBlockedClass = await fetch(`${baseUrl}/api/v1/academics/classes/${cls1.id}?schoolId=${schoolAId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${tokenAdminA}` },
    });
    assert.equal(delBlockedClass.status, 409);

    // Confirm StudentEnrollment, Class, and ClassArm are preserved intact!
    assert.ok(await db.studentEnrollment.findUnique({ where: { id: enrollment.id } }));
    assert.ok(await db.class.findUnique({ where: { id: cls1.id } }));
    assert.ok(await db.classArm.findUnique({ where: { id: arm1.id } }));

    // 5. Concurrent deletion on unused ClassArm -> exactly 1 succeeds (200), others 404, no 500
    const concArmDeletes = await Promise.all(
      Array.from({ length: 5 }, () =>
        fetch(`${baseUrl}/api/v1/academics/arms/${armUnused.id}?schoolId=${schoolAId}`, {
          method: 'DELETE',
          headers: { authorization: `Bearer ${tokenAdminA}` },
        })
      )
    );
    const concStatuses = concArmDeletes.map((r) => r.status);
    assert.equal(concStatuses.filter((s) => s === 200).length, 1, `Expected 1 200, got ${concStatuses}`);
    assert.equal(concStatuses.filter((s) => s === 404).length, 4, `Expected 4 404s, got ${concStatuses}`);

    // Now cls2 has 0 arms and 0 dependencies -> hard delete succeeds via SUPER_ADMIN
    const delUnusedClass = await fetch(`${baseUrl}/api/v1/academics/classes/${cls2.id}?schoolId=${schoolAId}`, {
      method: 'DELETE',
      headers: { authorization: `Bearer ${tokenSuper}` },
    });
    assert.equal(delUnusedClass.status, 200);
    assert.equal(await db.class.findUnique({ where: { id: cls2.id } }), null);

    // 6. Isolated per-dependency tests: every Class (14) and ClassArm (11) dependency has its own dedicated target
    const { maintPrisma: step6Maint } = createTestMaintenanceClient('schoolos_v2_test');
    const depMaint = step6Maint || db;
    const clsHost = await db.class.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, name: 'Grade 3 Host', code: 'G3-HOST', displayOrder: 3 },
    });

    try {
      // Supporting shared non-Class/non-Arm fixtures
      const portalCfg = await db.portalSchoolConfig.create({
        data: { tenantId: tenant1Id, schoolId: schoolAId },
      });
      const mktCat = await db.marketCategory.create({
        data: { tenantId: tenant1Id, schoolId: schoolAId, name: 'Uniforms', code: `UNIF-${suffix}` },
      });
      const subject = await db.subject.create({
        data: {
          tenantId: tenant1Id,
          schoolId: schoolAId,
          name: 'Mathematics',
          normalizedName: 'mathematics',
          code: `MATH-${suffix}`,
          normalizedCode: `math-${suffix}`,
        },
      });
      const term = await db.academicTerm.create({
        data: {
          tenantId: tenant1Id,
          schoolId: schoolAId,
          academicYearId: year.id,
          name: 'First Term',
          code: `T1-${suffix}`,
          startDate: new Date('2026-09-01'),
          endDate: new Date('2026-12-15'),
        },
      });
      const staff = await db.staffProfile.create({
        data: {
          tenantId: tenant1Id,
          schoolId: schoolAId,
          primaryCampusId: campusA.id,
          staffNumber: `STF-${suffix}`,
          firstName: 'Tunde',
          lastName: 'Bakare',
          gender: Gender.MALE,
          dateOfBirth: new Date('1990-05-10'),
        },
      });
      const assessType = await db.assessmentType.create({
        data: { tenantId: tenant1Id, schoolId: schoolAId, code: `CA1-${suffix}`, name: 'Continuous Assessment 1' },
      });
      const bellSchedule = await db.bellSchedule.create({
        data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, name: `Bell-${suffix}` },
      });
      const periodSlot = await db.timetablePeriodSlot.create({
        data: {
          tenantId: tenant1Id,
          schoolId: schoolAId,
          bellScheduleId: bellSchedule.id,
          name: 'Period 1',
          periodOrder: 1,
          startTime: '08:00',
          endTime: '08:45',
          startMinute: 480,
          endMinute: 525,
        },
      });
      const ttSchedule = await db.timetableSchedule.create({
        data: {
          tenantId: tenant1Id,
          schoolId: schoolAId,
          academicYearId: year.id,
          academicTermId: term.id,
          bellScheduleId: bellSchedule.id,
          name: `TT-${suffix}`,
        },
      });
      const student2 = await db.student.create({
        data: { tenantId: tenant1Id, schoolId: schoolAId, studentNumber: `STU2-${suffix}`, firstName: 'Bola', lastName: 'Ade', gender: Gender.FEMALE },
      });
      const student3 = await db.student.create({
        data: { tenantId: tenant1Id, schoolId: schoolAId, studentNumber: `STU3-${suffix}`, firstName: 'Kemi', lastName: 'Ojo', gender: Gender.FEMALE },
      });

      let isoSeq = 10;
      const testIsolatedClass = async (label, createDep, delegate, fkField = 'classId') => {
        const seq = isoSeq++;
        const targetClass = await db.class.create({
          data: { tenantId: tenant1Id, schoolId: schoolAId, name: `Iso Class ${seq}`, code: `ISO-C-${seq}`, displayOrder: seq },
        });
        const dep = await createDep(targetClass);
        const res = await fetch(`${baseUrl}/api/v1/academics/classes/${targetClass.id}?schoolId=${schoolAId}`, {
          method: 'DELETE',
          headers: { authorization: `Bearer ${tokenAdminA}` },
        });
        assert.equal(res.status, 409, `Expected 409 for Class blocked solely by ${label}, got ${res.status}`);
        assert.ok(await db.class.findUnique({ where: { id: targetClass.id } }), `Target class for ${label} must survive`);
        const rec = await db[delegate].findUnique({ where: { id: dep.id } });
        assert.equal(rec?.[fkField], targetClass.id, `${label}.${fkField} must remain unchanged`);
      };

      const testIsolatedArm = async (label, createDep, delegate) => {
        const seq = isoSeq++;
        const targetArm = await db.classArm.create({
          data: { tenantId: tenant1Id, schoolId: schoolAId, classId: clsHost.id, name: `Iso Arm ${seq}`, code: `ISO-A-${seq}` },
        });
        const dep = await createDep(targetArm);
        const res = await fetch(`${baseUrl}/api/v1/academics/arms/${targetArm.id}?schoolId=${schoolAId}`, {
          method: 'DELETE',
          headers: { authorization: `Bearer ${tokenAdminA}` },
        });
        assert.equal(res.status, 409, `Expected 409 for ClassArm blocked solely by ${label}, got ${res.status}`);
        assert.ok(await db.classArm.findUnique({ where: { id: targetArm.id } }), `Target arm for ${label} must survive`);
        const rec = await db[delegate].findUnique({ where: { id: dep.id } });
        assert.equal(rec?.classArmId, targetArm.id, `${label}.classArmId must remain unchanged`);
        assert.equal(rec?.classId, clsHost.id, `${label}.classId must remain unchanged`);
      };

      // Isolated Class-only dependencies (14/14; arm1 in section 4 already tests StudentEnrollment on ClassArm)
      await testIsolatedClass('ClassArm(class)', (c) =>
        db.classArm.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, classId: c.id, name: 'Alone', code: `ALONE-${c.code}` } }),
        'classArm'
      );
      await testIsolatedClass('StudentEnrollment(class)', (c) =>
        db.studentEnrollment.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, campusId: campusA.id, studentId: student2.id, academicYearId: year.id, classId: c.id, classArmId: null, status: EnrollmentStatus.ACTIVE } }),
        'studentEnrollment'
      );
      await testIsolatedClass('PortalEligibleClass(class)', (c) =>
        db.portalEligibleClass.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, portalSchoolConfigId: portalCfg.id, classId: c.id } }),
        'portalEligibleClass'
      );
      await testIsolatedClass('MarketProduct(class)', (c) =>
        db.marketProduct.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, categoryId: mktCat.id, title: `Blazer-${c.code}`, slug: `blazer-${c.code}-${suffix}`, basePrice: 15000, targetClassId: c.id } }),
        'marketProduct',
        'targetClassId'
      );
      await testIsolatedClass('ClassSubjectOffering(class)', (c) =>
        db.classSubjectOffering.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, classId: c.id, classArmId: null, subjectId: subject.id, periodsPerWeek: 5 } }),
        'classSubjectOffering'
      );
      await testIsolatedClass('FinFeeStructure(class)', (c) =>
        db.finFeeStructure.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, termId: term.id, classId: c.id, classArmId: null, name: `Tuition-${c.code}`, createdByUserId: adminAId } }),
        'finFeeStructure'
      );
      await testIsolatedClass('TeacherSubjectAssignment(class)', (c) =>
        db.teacherSubjectAssignment.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, staffProfileId: staff.id, subjectId: subject.id, classId: c.id, classArmId: null } }),
        'teacherSubjectAssignment'
      );
      await testIsolatedClass('AssessmentComponent(class)', (c) =>
        db.assessmentComponent.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, termId: term.id, classId: c.id, classArmId: null, subjectId: subject.id, assessmentTypeId: assessType.id, title: `Quiz-${c.code}`, maxScore: 20, weight: 20 } }),
        'assessmentComponent'
      );
      await testIsolatedClass('GradebookSubmission(class)', (c) =>
        db.gradebookSubmission.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, termId: term.id, classId: c.id, classArmId: null, subjectId: subject.id } }),
        'gradebookSubmission'
      );
      await testIsolatedClass('CBTExam(class)', (c) =>
        db.cBTExam.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, termId: term.id, subjectId: subject.id, classId: c.id, classArmId: null, authorId: staff.id, title: `CBT-${c.code}`, durationMinutes: 30, totalMarks: 50, startDateTime: new Date('2026-10-02T09:00:00Z'), endDateTime: new Date('2026-10-02T10:00:00Z') } }),
        'cBTExam'
      );
      await testIsolatedClass('StudentReportCardComment(class)', (c) =>
        db.studentReportCardComment.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, termId: term.id, studentId: student2.id, classId: c.id, classArmId: null, commentText: 'Steady effort' } }),
        'studentReportCardComment'
      );
      await testIsolatedClass('AttendanceRegister(class)', (c) =>
        db.attendanceRegister.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, campusId: campusA.id, academicYearId: year.id, termId: term.id, classId: c.id, classArmId: null, date: new Date('2026-09-11') } }),
        'attendanceRegister'
      );
      await testIsolatedClass('HomeworkAssignment(class)', (c) =>
        db.homeworkAssignment.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, termId: term.id, subjectId: subject.id, classId: c.id, classArmId: null, teacherProfileId: staff.id, title: `HW-${c.code}`, description: 'Read chapter 1', totalMarks: 10, dueDate: new Date('2026-09-21') } }),
        'homeworkAssignment'
      );
      await testIsolatedClass('TimetableAllocationEntry(class)', (c) =>
        db.timetableAllocationEntry.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, scheduleId: ttSchedule.id, academicYearId: year.id, academicTermId: term.id, classId: c.id, classArmId: null, subjectId: subject.id, periodSlotId: periodSlot.id, dayOfWeek: DayOfWeek.TUESDAY, startTime: '08:00', endTime: '08:45', startMinute: 480, endMinute: 525 } }),
        'timetableAllocationEntry'
      );

      // Isolated ClassArm-only dependencies (remaining 10/11; StudentEnrollment on arm1 is in section 4)
      await testIsolatedArm('ClassSubjectOffering(arm)', (a) =>
        db.classSubjectOffering.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, classId: clsHost.id, classArmId: a.id, subjectId: subject.id, periodsPerWeek: 5 } }),
        'classSubjectOffering'
      );
      await testIsolatedArm('FinFeeStructure(arm)', (a) =>
        db.finFeeStructure.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, termId: term.id, classId: clsHost.id, classArmId: a.id, name: `Tuition-${a.code}`, createdByUserId: adminAId } }),
        'finFeeStructure'
      );
      await testIsolatedArm('TeacherSubjectAssignment(arm)', (a) =>
        db.teacherSubjectAssignment.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, staffProfileId: staff.id, subjectId: subject.id, classId: clsHost.id, classArmId: a.id } }),
        'teacherSubjectAssignment'
      );
      await testIsolatedArm('AssessmentComponent(arm)', (a) =>
        db.assessmentComponent.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, termId: term.id, classId: clsHost.id, classArmId: a.id, subjectId: subject.id, assessmentTypeId: assessType.id, title: `Quiz-${a.code}`, maxScore: 20, weight: 20 } }),
        'assessmentComponent'
      );
      await testIsolatedArm('GradebookSubmission(arm)', (a) =>
        db.gradebookSubmission.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, termId: term.id, classId: clsHost.id, classArmId: a.id, subjectId: subject.id } }),
        'gradebookSubmission'
      );
      await testIsolatedArm('CBTExam(arm)', (a) =>
        db.cBTExam.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, termId: term.id, subjectId: subject.id, classId: clsHost.id, classArmId: a.id, authorId: staff.id, title: `CBT-${a.code}`, durationMinutes: 30, totalMarks: 50, startDateTime: new Date('2026-10-01T09:00:00Z'), endDateTime: new Date('2026-10-01T10:00:00Z') } }),
        'cBTExam'
      );
      await testIsolatedArm('StudentReportCardComment(arm)', (a) =>
        db.studentReportCardComment.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, termId: term.id, studentId: student3.id, classId: clsHost.id, classArmId: a.id, commentText: 'Good progress' } }),
        'studentReportCardComment'
      );
      await testIsolatedArm('AttendanceRegister(arm)', (a) =>
        db.attendanceRegister.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, campusId: campusA.id, academicYearId: year.id, termId: term.id, classId: clsHost.id, classArmId: a.id, date: new Date('2026-09-10') } }),
        'attendanceRegister'
      );
      await testIsolatedArm('HomeworkAssignment(arm)', (a) =>
        db.homeworkAssignment.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: year.id, termId: term.id, subjectId: subject.id, classId: clsHost.id, classArmId: a.id, teacherProfileId: staff.id, title: `HW-${a.code}`, description: 'Solve exercises', totalMarks: 10, dueDate: new Date('2026-09-20') } }),
        'homeworkAssignment'
      );
      await testIsolatedArm('TimetableAllocationEntry(arm)', (a) =>
        db.timetableAllocationEntry.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, scheduleId: ttSchedule.id, academicYearId: year.id, academicTermId: term.id, classId: clsHost.id, classArmId: a.id, subjectId: subject.id, periodSlotId: periodSlot.id, dayOfWeek: DayOfWeek.MONDAY, startTime: '08:00', endTime: '08:45', startMinute: 480, endMinute: 525 } }),
        'timetableAllocationEntry'
      );
    } finally {
      if (step6Maint) await step6Maint.$disconnect();
    }

    // 7. Concurrent race: DELETE unused ClassArm vs INSERT StudentEnrollment
    const armRace = await db.classArm.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, classId: clsHost.id, name: 'RaceArm', code: 'G3-RACE' },
    });
    const raceStudent = await db.student.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, studentNumber: `STU-RACE-${suffix}`, firstName: 'Chidi', lastName: 'Eze', gender: Gender.MALE },
    });
    const [raceDelResult, raceInsertResult] = await Promise.allSettled([
      fetch(`${baseUrl}/api/v1/academics/arms/${armRace.id}?schoolId=${schoolAId}`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${tokenAdminA}` },
      }),
      db.studentEnrollment.create({
        data: {
          tenantId: tenant1Id,
          schoolId: schoolAId,
          campusId: campusA.id,
          studentId: raceStudent.id,
          academicYearId: year.id,
          classId: clsHost.id,
          classArmId: armRace.id,
          status: EnrollmentStatus.ACTIVE,
        },
      }),
    ]);

    assert.equal(raceDelResult.status, 'fulfilled');
    const raceDelStatus = raceDelResult.value.status;
    if (raceDelStatus === 200) {
      assert.equal(raceInsertResult.status, 'rejected', 'Concurrent enrollment insert must fail if DELETE won');
      assert.equal(await db.classArm.findUnique({ where: { id: armRace.id } }), null);
    } else {
      assert.equal(raceDelStatus, 409, `Expected 409 when enrollment insert won, got ${raceDelStatus}`);
      assert.equal(raceInsertResult.status, 'fulfilled');
      assert.ok(await db.classArm.findUnique({ where: { id: armRace.id } }));
      assert.ok(await db.studentEnrollment.findUnique({ where: { id: raceInsertResult.value.id } }));
    }

    // 8. Status consistency: GET filtering, ACTIVE operational enforcement, and historical read preservation
    const statusClsActive = await db.class.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, name: 'SS 1 Status', code: `SS1-ST-${suffix}`, displayOrder: 40, status: AcademicStatus.ACTIVE },
    });
    const statusClsArchived = await db.class.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, name: 'Old Class Status', code: `OLD-ST-${suffix}`, displayOrder: 41, status: AcademicStatus.ARCHIVED },
    });
    const statusArmActive = await db.classArm.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, classId: statusClsActive.id, campusId: campusA.id, name: 'Gold', code: `SS1-GOLD-${suffix}`, status: AcademicStatus.ACTIVE },
    });
    const statusArmInactive = await db.classArm.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, classId: statusClsActive.id, campusId: campusA.id, name: 'Silver', code: `SS1-SILV-${suffix}`, status: AcademicStatus.INACTIVE },
    });
    const statusArmArchived = await db.classArm.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, classId: statusClsActive.id, campusId: campusA.id, name: 'Diamond', code: `SS1-DIAM-${suffix}`, status: AcademicStatus.ARCHIVED },
    });

    // 8a. GET filtering: ?status=ACTIVE excludes INACTIVE/ARCHIVED; unfiltered returns all
    const allClassesRes = await fetch(`${baseUrl}/api/v1/academics/classes?schoolId=${schoolAId}`, {
      headers: { authorization: `Bearer ${tokenAdminA}` },
    });
    assert.equal(allClassesRes.status, 200);
    const allClassesJson = await allClassesRes.json();
    const allSs1 = allClassesJson.data.find((c) => c.id === statusClsActive.id);
    assert.ok(allClassesJson.data.some((c) => c.id === statusClsArchived.id));
    assert.equal(allSs1.arms.length, 3);

    const activeClassesRes = await fetch(`${baseUrl}/api/v1/academics/classes?schoolId=${schoolAId}&status=ACTIVE`, {
      headers: { authorization: `Bearer ${tokenAdminA}` },
    });
    assert.equal(activeClassesRes.status, 200);
    const activeClassesJson = await activeClassesRes.json();
    assert.equal(activeClassesJson.data.some((c) => c.id === statusClsArchived.id), false);
    const activeSs1 = activeClassesJson.data.find((c) => c.id === statusClsActive.id);
    assert.deepEqual(activeSs1.arms.map((a) => a.id), [statusArmActive.id]);

    const activeArmsRes = await fetch(`${baseUrl}/api/v1/academics/classes/${statusClsActive.id}/arms?schoolId=${schoolAId}&status=ACTIVE`, {
      headers: { authorization: `Bearer ${tokenAdminA}` },
    });
    assert.equal(activeArmsRes.status, 200);
    const activeArmsJson = await activeArmsRes.json();
    assert.deepEqual(activeArmsJson.data.map((a) => a.id), [statusArmActive.id]);

    const badStatusRes = await fetch(`${baseUrl}/api/v1/academics/classes?schoolId=${schoolAId}&status=BOGUS`, {
      headers: { authorization: `Bearer ${tokenAdminA}` },
    });
    assert.equal(badStatusRes.status, 400);

    // 8b. Creating arm under ARCHIVED class rejected (400), 0 partial arms created
    const armInArchivedClass = await fetch(`${baseUrl}/api/v1/academics/classes/${statusClsArchived.id}/arms?schoolId=${schoolAId}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
      body: JSON.stringify({ name: 'Ghost', code: `GHOST-${suffix}` }),
    });
    assert.equal(armInArchivedClass.status, 400);
    assert.equal(await db.classArm.count({ where: { classId: statusClsArchived.id } }), 0);

    // 8c. Enrollment: INACTIVE/ARCHIVED/wrong-school rejected (400), ACTIVE accepted (201)
    const enrollStudent = await db.student.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, studentNumber: `STU-EN-${suffix}`, firstName: 'Ngozi', lastName: 'Okafor', gender: Gender.FEMALE },
    });
    for (const badTarget of [
      { classId: statusClsActive.id, classArmId: statusArmInactive.id },
      { classId: statusClsActive.id, classArmId: statusArmArchived.id },
      { classId: statusClsArchived.id, classArmId: undefined },
    ]) {
      const badEnroll = await fetch(`${baseUrl}/api/v1/students/${enrollStudent.id}/enrollments?schoolId=${schoolAId}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
        body: JSON.stringify({
          academicYearId: year.id,
          campusId: campusA.id,
          classId: badTarget.classId,
          ...(badTarget.classArmId ? { classArmId: badTarget.classArmId } : {}),
        }),
      });
      assert.equal(badEnroll.status, 400);
    }
    assert.equal(await db.studentEnrollment.count({ where: { studentId: enrollStudent.id } }), 0);

    // Wrong-school class rejected on enrollment
    const wrongSchoolEnroll = await fetch(`${baseUrl}/api/v1/students/${enrollStudent.id}/enrollments?schoolId=${schoolAId}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
      body: JSON.stringify({
        academicYearId: year.id,
        campusId: campusA.id,
        classId: clsB.id,
      }),
    });
    assert.equal(wrongSchoolEnroll.status, 400);

    const goodEnroll = await fetch(`${baseUrl}/api/v1/students/${enrollStudent.id}/enrollments?schoolId=${schoolAId}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
      body: JSON.stringify({
        academicYearId: year.id,
        campusId: campusA.id,
        classId: statusClsActive.id,
        classArmId: statusArmActive.id,
      }),
    });
    assert.equal(goodEnroll.status, 201);

    // 8d. Fee structure creation: ARCHIVED arm rejected (400) with 0 partial records
    const statusTerm = await db.academicTerm.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        academicYearId: year.id,
        name: 'Status Term',
        code: `ST-T-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
      },
    });
    const badFee = await fetch(`${baseUrl}/api/v1/finance/fee-structures?schoolId=${schoolAId}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
      body: JSON.stringify({
        schoolId: schoolAId,
        academicYearId: year.id,
        termId: statusTerm.id,
        classId: statusClsActive.id,
        classArmId: statusArmArchived.id,
        name: 'Archived Arm Fee',
        items: [],
      }),
    });
    assert.equal(badFee.status, 400);
    const badFeeJson = await badFee.json();
    assert.ok(String(badFeeJson.message).includes('ARCHIVED'), `Expected ARCHIVED error, got ${badFeeJson.message}`);
    assert.equal(await db.finFeeStructure.count({ where: { classId: statusClsActive.id } }), 0);

    // 8e. Historical read preservation: archiving arm1 keeps historical roster readable and enrollment intact
    const archiveArm1 = await fetch(`${baseUrl}/api/v1/academics/arms/${arm1.id}?schoolId=${schoolAId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
      body: JSON.stringify({ status: 'ARCHIVED' }),
    });
    assert.equal(archiveArm1.status, 200);

    const rosterRes = await fetch(`${baseUrl}/api/v1/academics/classes/${cls1.id}/roster?schoolId=${schoolAId}&armId=${arm1.id}&academicYearId=${year.id}`, {
      headers: { authorization: `Bearer ${tokenAdminA}` },
    });
    assert.equal(rosterRes.status, 200);
    const rosterJson = await rosterRes.json();
    assert.ok(rosterJson.data.items.some((item) => item.studentId === student.id || item.student?.id === student.id));
    assert.ok(await db.studentEnrollment.findUnique({ where: { id: enrollment.id } }));

    // Reactivating statusArmArchived restores operational availability
    const reactivateDiam = await fetch(`${baseUrl}/api/v1/academics/arms/${statusArmArchived.id}?schoolId=${schoolAId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
      body: JSON.stringify({ status: 'ACTIVE' }),
    });
    assert.equal(reactivateDiam.status, 200);
    const restoredStudent = await db.student.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, studentNumber: `STU-REST-${suffix}`, firstName: 'Emeka', lastName: 'Nwosu', gender: Gender.MALE },
    });
    const restoredEnroll = await fetch(`${baseUrl}/api/v1/students/${restoredStudent.id}/enrollments?schoolId=${schoolAId}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${tokenAdminA}` },
      body: JSON.stringify({
        academicYearId: year.id,
        campusId: campusA.id,
        classId: statusClsActive.id,
        classArmId: statusArmArchived.id,
      }),
    });
    assert.equal(restoredEnroll.status, 201);
  } finally {
    await app.close();

    const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');
    const maint = maintPrisma || db;
    const tenantIds = [tenant1Id, tenant2Id];
    const userIds = [adminAId, inactiveAdminId, teacherId, superAdminId];
    await maint.timetableAllocationEntry.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.timetableSchedule.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.timetablePeriodSlot.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.bellSchedule.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.homeworkAssignment.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.attendanceRegister.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.studentReportCardComment.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.cBTExam.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.gradebookSubmission.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.assessmentComponent.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.assessmentType.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.teacherSubjectAssignment.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.finFeeStructure.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.classSubjectOffering.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.subject.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.staffProfile.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.marketProduct.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.marketCategory.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.portalEligibleClass.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.portalSchoolConfig.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.studentEnrollment.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.student.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.academicTerm.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.academicYear.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.userSchoolAccess.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.memberRoleAssignment.deleteMany({ where: { membership: { tenantId: { in: tenantIds } } } });
    await maint.tenantMembership.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.role.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.classArm.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.class.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.campus.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.school.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await maint.tenant.deleteMany({ where: { id: { in: tenantIds } } });
    await maint.user.deleteMany({ where: { id: { in: userIds } } });
    if (maintPrisma) await maintPrisma.$disconnect();
    await db.$disconnect();
  }
});
