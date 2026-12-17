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
  FinBillingTargetType,
} = await import('../../../packages/database/dist/index.js');
const { AppModule } = await import('../dist/app.module.js');

// Safety gate: strictly target disposable schoolos_v2_test only
const dbCheck = await db.$queryRawUnsafe(`SELECT current_database() AS db`);
if (dbCheck[0]?.db !== 'schoolos_v2_test') {
  throw new Error(`Refusing to run Year/Term management test against '${dbCheck[0]?.db}'; expected 'schoolos_v2_test'.`);
}

test('AcademicYear and AcademicTerm PATCH, Archive/Reactivate, Safe DELETE, Isolation, Permissions & Concurrency on schoolos_v2_test', async () => {
  const suffix = Date.now().toString();
  const adminAId = `yt-admin-a-${suffix}`;
  const teacherId = `yt-teacher-${suffix}`;
  const adminBId = `yt-admin-b-${suffix}`;

  const tenant1Id = `yt-t1-${suffix}`;
  const tenant2Id = `yt-t2-${suffix}`;
  const schoolAId = `yt-sa-${suffix}`;
  const schoolBId = `yt-sb-${suffix}`;
  const schoolCId = `yt-sc-${suffix}`;

  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  try {
    await app.listen(0, '127.0.0.1');
    const port = app.getHttpServer().address().port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const jwtService = app.get(JwtService);

    await db.tenant.createMany({
      data: [
        { id: tenant1Id, name: `YT T1 ${suffix}`, slug: `yt-t1-${suffix}`, status: TenantStatus.ACTIVE },
        { id: tenant2Id, name: `YT T2 ${suffix}`, slug: `yt-t2-${suffix}`, status: TenantStatus.ACTIVE },
      ],
    });
    await db.school.createMany({
      data: [
        { id: schoolAId, tenantId: tenant1Id, name: `YT SA ${suffix}`, code: `YTSA-${suffix}`, status: SchoolStatus.ACTIVE },
        { id: schoolBId, tenantId: tenant1Id, name: `YT SB ${suffix}`, code: `YTSB-${suffix}`, status: SchoolStatus.ACTIVE },
        { id: schoolCId, tenantId: tenant2Id, name: `YT SC ${suffix}`, code: `YTSC-${suffix}`, status: SchoolStatus.ACTIVE },
      ],
    });

    const campusA = await db.campus.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, name: `Main ${suffix}`, code: `YTCMP-${suffix}` },
    });

    await db.user.createMany({
      data: [
        { id: adminAId, email: `${adminAId}@test.local`, firstName: 'Admin', lastName: 'A', passwordHash: 'x', platformRole: PlatformRole.USER, isActive: true },
        { id: teacherId, email: `${teacherId}@test.local`, firstName: 'Teach', lastName: 'A', passwordHash: 'x', platformRole: PlatformRole.USER, isActive: true },
        { id: adminBId, email: `${adminBId}@test.local`, firstName: 'Admin', lastName: 'B', passwordHash: 'x', platformRole: PlatformRole.USER, isActive: true },
      ],
    });

    const schoolAdminRole = await db.role.create({ data: { tenantId: tenant1Id, code: 'SCHOOL_ADMIN', name: 'School Admin' } });
    const teacherRole = await db.role.create({ data: { tenantId: tenant1Id, code: 'TEACHER', name: 'Teacher' } });
    const schoolAdminRoleB = await db.role.create({ data: { tenantId: tenant2Id, code: 'SCHOOL_ADMIN', name: 'School Admin' } });

    const mAdminA = await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: adminAId, status: MembershipStatus.ACTIVE } });
    const mTeacher = await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: teacherId, status: MembershipStatus.ACTIVE } });
    const mAdminB = await db.tenantMembership.create({ data: { tenantId: tenant2Id, userId: adminBId, status: MembershipStatus.ACTIVE } });

    await db.memberRoleAssignment.createMany({
      data: [
        { membershipId: mAdminA.id, roleId: schoolAdminRole.id, schoolId: schoolAId },
        { membershipId: mTeacher.id, roleId: teacherRole.id, schoolId: schoolAId },
        { membershipId: mAdminB.id, roleId: schoolAdminRoleB.id, schoolId: schoolCId },
      ],
    });

    await db.userSchoolAccess.createMany({
      data: [
        { tenantId: tenant1Id, userId: adminAId, schoolId: schoolAId, status: MembershipStatus.ACTIVE },
        { tenantId: tenant1Id, userId: teacherId, schoolId: schoolAId, status: MembershipStatus.ACTIVE },
        { tenantId: tenant2Id, userId: adminBId, schoolId: schoolCId, status: MembershipStatus.ACTIVE },
      ],
    });

    const tokenAdminA = await jwtService.signAsync({ sub: adminAId, email: `${adminAId}@test.local` });
    const tokenTeacher = await jwtService.signAsync({ sub: teacherId, email: `${teacherId}@test.local` });
    const tokenAdminB = await jwtService.signAsync({ sub: adminBId, email: `${adminBId}@test.local` });

    const req = async (method, urlPath, token, body) => {
      const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = await res.json().catch(() => ({}));
      return { status: res.status, json };
    };

    // 1. Runtime DB permission boundary check
    const privs = await db.$queryRawUnsafe(`
      SELECT relname,
             has_table_privilege('schoolos', oid, 'DELETE') AS del
      FROM pg_class
      WHERE relname IN ('academic_years', 'academic_terms')
      ORDER BY relname
    `);
    assert.deepEqual(privs, [
      { relname: 'academic_terms', del: false },
      { relname: 'academic_years', del: false },
    ]);

    // 2. Create two Academic Years in School A
    const y1Res = await req('POST', `/api/v1/academics/years?schoolId=${schoolAId}`, tokenAdminA, {
      name: '2026/2027 Session',
      code: `2026-27-${suffix}`,
      startDate: '2026-09-01',
      endDate: '2027-07-31',
      isCurrent: true,
    });
    assert.equal(y1Res.status, 201);
    const y1 = y1Res.json.data;

    const y2Res = await req('POST', `/api/v1/academics/years?schoolId=${schoolAId}`, tokenAdminA, {
      name: '2027/2028 Session',
      code: `2027-28-${suffix}`,
      startDate: '2027-09-01',
      endDate: '2028-07-31',
      isCurrent: false,
    });
    assert.equal(y2Res.status, 201);
    const y2 = y2Res.json.data;

    // 3. Invalid dates & duplicate code on Edit Year
    const badDateEdit = await req('PATCH', `/api/v1/academics/years/${y2.id}?schoolId=${schoolAId}`, tokenAdminA, {
      startDate: '2028-09-01',
      endDate: '2027-09-01',
    });
    assert.equal(badDateEdit.status, 400);

    const dupCodeEdit = await req('PATCH', `/api/v1/academics/years/${y2.id}?schoolId=${schoolAId}`, tokenAdminA, {
      code: y1.code,
    });
    assert.equal(dupCodeEdit.status, 409);

    // 4. Valid Edit Year
    const editY2 = await req('PATCH', `/api/v1/academics/years/${y2.id}?schoolId=${schoolAId}`, tokenAdminA, {
      name: '2027/2028 Updated',
    });
    assert.equal(editY2.status, 200);
    assert.equal(editY2.json.data.name, '2027/2028 Updated');

    // 5. Current Year cannot be archived or deleted
    const archCurrY1 = await req('PATCH', `/api/v1/academics/years/${y1.id}?schoolId=${schoolAId}`, tokenAdminA, {
      status: AcademicStatus.ARCHIVED,
    });
    assert.equal(archCurrY1.status, 409);

    const delCurrY1 = await req('DELETE', `/api/v1/academics/years/${y1.id}?schoolId=${schoolAId}`, tokenAdminA);
    assert.equal(delCurrY1.status, 409);

    // 6. Archive & Reactivate non-current Year; archived year cannot be set current
    const archY2 = await req('PATCH', `/api/v1/academics/years/${y2.id}?schoolId=${schoolAId}`, tokenAdminA, {
      status: AcademicStatus.ARCHIVED,
    });
    assert.equal(archY2.status, 200);
    assert.equal(archY2.json.data.status, AcademicStatus.ARCHIVED);

    const activateArchY2 = await req('POST', `/api/v1/academics/years/${y2.id}/set-current?schoolId=${schoolAId}`, tokenAdminA);
    assert.equal(activateArchY2.status, 400);

    const reactivateY2 = await req('PATCH', `/api/v1/academics/years/${y2.id}?schoolId=${schoolAId}`, tokenAdminA, {
      status: AcademicStatus.ACTIVE,
    });
    assert.equal(reactivateY2.status, 200);
    assert.equal(reactivateY2.json.data.status, AcademicStatus.ACTIVE);

    // 7. Create Terms in Y1
    const t1Res = await req('POST', `/api/v1/academics/terms?schoolId=${schoolAId}`, tokenAdminA, {
      academicYearId: y1.id,
      name: 'First Term',
      code: `T1-${suffix}`,
      startDate: '2026-09-07',
      endDate: '2026-12-18',
      isCurrent: true,
    });
    assert.equal(t1Res.status, 201);
    const t1 = t1Res.json.data;

    const t2Res = await req('POST', `/api/v1/academics/terms?schoolId=${schoolAId}`, tokenAdminA, {
      academicYearId: y1.id,
      name: 'Second Term',
      code: `T2-${suffix}`,
      startDate: '2027-01-11',
      endDate: '2027-04-02',
      isCurrent: false,
    });
    assert.equal(t2Res.status, 201);
    const t2 = t2Res.json.data;

    // 8. Term edit validation (invalid dates 400, dup code 409), Current Term protection, and Parent-Year archived guard
    const badTermDateEdit = await req('PATCH', `/api/v1/academics/terms/${t2.id}?schoolId=${schoolAId}`, tokenAdminA, {
      startDate: '2027-05-01',
      endDate: '2027-01-01',
    });
    assert.equal(badTermDateEdit.status, 400);

    const dupTermCodeEdit = await req('PATCH', `/api/v1/academics/terms/${t2.id}?schoolId=${schoolAId}`, tokenAdminA, {
      code: t1.code,
    });
    assert.equal(dupTermCodeEdit.status, 409);

    assert.equal((await req('PATCH', `/api/v1/academics/terms/${t1.id}?schoolId=${schoolAId}`, tokenAdminA, { status: AcademicStatus.ARCHIVED })).status, 409);
    assert.equal((await req('DELETE', `/api/v1/academics/terms/${t1.id}?schoolId=${schoolAId}`, tokenAdminA)).status, 409);

    assert.equal((await req('PATCH', `/api/v1/academics/terms/${t2.id}?schoolId=${schoolAId}`, tokenAdminA, { status: AcademicStatus.ARCHIVED })).status, 200);
    assert.equal((await req('POST', `/api/v1/academics/terms/${t2.id}/set-current?schoolId=${schoolAId}`, tokenAdminA)).status, 400);
    assert.equal((await req('PATCH', `/api/v1/academics/terms/${t2.id}?schoolId=${schoolAId}`, tokenAdminA, { status: AcademicStatus.ACTIVE })).status, 200);

    // Parent year archived guard: archive y2, create/have archived term under y2, verify reactivate & set-current are rejected
    const tY2Res = await req('POST', `/api/v1/academics/terms?schoolId=${schoolAId}`, tokenAdminA, {
      academicYearId: y2.id,
      name: 'Y2 Term 1',
      code: `Y2T1-${suffix}`,
      startDate: '2027-09-07',
      endDate: '2027-12-18',
      isCurrent: false,
    });
    assert.equal(tY2Res.status, 201);
    const tY2 = tY2Res.json.data;
    assert.equal((await req('PATCH', `/api/v1/academics/terms/${tY2.id}?schoolId=${schoolAId}`, tokenAdminA, { status: AcademicStatus.ARCHIVED })).status, 200);
    assert.equal((await req('PATCH', `/api/v1/academics/years/${y2.id}?schoolId=${schoolAId}`, tokenAdminA, { status: AcademicStatus.ARCHIVED })).status, 200);
    const reactivateUnderArchParent = await req('PATCH', `/api/v1/academics/terms/${tY2.id}?schoolId=${schoolAId}`, tokenAdminA, { status: AcademicStatus.ACTIVE });
    assert.equal(reactivateUnderArchParent.status, 400);
    assert.equal((await req('POST', `/api/v1/academics/terms/${tY2.id}/set-current?schoolId=${schoolAId}`, tokenAdminA)).status, 400);
    assert.equal((await req('PATCH', `/api/v1/academics/years/${y2.id}?schoolId=${schoolAId}`, tokenAdminA, { status: AcademicStatus.ACTIVE })).status, 200);
    assert.equal((await req('PATCH', `/api/v1/academics/terms/${tY2.id}?schoolId=${schoolAId}`, tokenAdminA, { status: AcademicStatus.ACTIVE })).status, 200);

    // 9. Authorization & Tenant/School Isolation
    assert.equal((await req('PATCH', `/api/v1/academics/years/${y2.id}?schoolId=${schoolAId}`, tokenTeacher, { name: 'Hack' })).status, 403);
    assert.equal((await req('DELETE', `/api/v1/academics/years/${y2.id}?schoolId=${schoolAId}`, tokenTeacher)).status, 403);
    assert.equal((await req('PATCH', `/api/v1/academics/years/${y2.id}?schoolId=${schoolAId}`, tokenAdminB, { name: 'Cross' })).status, 403);
    assert.equal((await req('PATCH', `/api/v1/academics/years/${y2.id}?schoolId=${schoolBId}`, tokenAdminA, { name: 'OtherSchool' })).status, 403);

    // 10. Deletion blocked by dependent records (Year blocked by terms + enrollment; Term blocked by fee structure)
    const delY1HasTerms = await req('DELETE', `/api/v1/academics/years/${y1.id}?schoolId=${schoolAId}`, tokenAdminA);
    // Switch current year to y2 first so y1 is non-current and hits dependency check
    assert.equal((await req('POST', `/api/v1/academics/years/${y2.id}/set-current?schoolId=${schoolAId}`, tokenAdminA)).status, 200);
    // Clear t1 current by creating/activating a term in y2? Or test y1 deletion directly now that y1 is non-current:
    const delY1Blocked = await req('DELETE', `/api/v1/academics/years/${y1.id}?schoolId=${schoolAId}`, tokenAdminA);
    assert.equal(delY1Blocked.status, 409);
    assert.match(delY1Blocked.json.message, /academic terms/i);

    const cls = await db.class.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, name: `Grade ${suffix}`, code: `YT-G-${suffix}`, displayOrder: 1 },
    });
    const feeRes = await db.finFeeStructure.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        academicYearId: y1.id,
        termId: t2.id,
        classId: cls.id,
        classArmId: null,
        name: `Tuition-${suffix}`,
        createdByUserId: adminAId,
      },
    });
    const delT2Blocked = await req('DELETE', `/api/v1/academics/terms/${t2.id}?schoolId=${schoolAId}`, tokenAdminA);
    assert.equal(delT2Blocked.status, 409);
    assert.match(delT2Blocked.json.message, /fee structures/i);

    // Create genuinely unused term and delete it cleanly
    const t2UnusedRes = await req('POST', `/api/v1/academics/terms?schoolId=${schoolAId}`, tokenAdminA, {
      academicYearId: y1.id,
      name: 'Unused Term',
      code: `TU-${suffix}`,
      startDate: '2027-04-05',
      endDate: '2027-04-15',
      isCurrent: false,
    });
    assert.equal(t2UnusedRes.status, 201);
    const t2Unused = t2UnusedRes.json.data;

    const delT2Unused = await req('DELETE', `/api/v1/academics/terms/${t2Unused.id}?schoolId=${schoolAId}`, tokenAdminA);
    assert.equal(delT2Unused.status, 200);
    assert.equal(delT2Unused.json.data.deleted, true);

    // Delete unused year y3
    const y3Res = await req('POST', `/api/v1/academics/years?schoolId=${schoolAId}`, tokenAdminA, {
      name: '2028/2029 Unused',
      code: `2028-29-${suffix}`,
      startDate: '2028-09-01',
      endDate: '2029-07-31',
      isCurrent: false,
    });
    assert.equal(y3Res.status, 201);
    const y3 = y3Res.json.data;

    const delY3Unused = await req('DELETE', `/api/v1/academics/years/${y3.id}?schoolId=${schoolAId}`, tokenAdminA);
    assert.equal(delY3Unused.status, 200);
    assert.equal(delY3Unused.json.data.deleted, true);

    // 11. Concurrency: parallel set-current on years leaves strictly 1 current year
    const [c1, c2] = await Promise.all([
      req('POST', `/api/v1/academics/years/${y1.id}/set-current?schoolId=${schoolAId}`, tokenAdminA),
      req('POST', `/api/v1/academics/years/${y2.id}/set-current?schoolId=${schoolAId}`, tokenAdminA),
    ]);
    assert.equal(c1.status, 200);
    assert.equal(c2.status, 200);
    const currentYears = await db.academicYear.findMany({
      where: { tenantId: tenant1Id, schoolId: schoolAId, isCurrent: true },
    });
    assert.equal(currentYears.length, 1);

    // Concurrency: parallel set-current on two terms in same year/school -> strictly 1 current term
    const tConcARes = await req('POST', `/api/v1/academics/terms?schoolId=${schoolAId}`, tokenAdminA, {
      academicYearId: y1.id,
      name: 'Concurrent Term A',
      code: `TCA-${suffix}`,
      startDate: '2027-04-16',
      endDate: '2027-05-15',
      isCurrent: false,
    });
    const tConcBRes = await req('POST', `/api/v1/academics/terms?schoolId=${schoolAId}`, tokenAdminA, {
      academicYearId: y1.id,
      name: 'Concurrent Term B',
      code: `TCB-${suffix}`,
      startDate: '2027-05-16',
      endDate: '2027-06-15',
      isCurrent: false,
    });
    assert.equal(tConcARes.status, 201);
    assert.equal(tConcBRes.status, 201);
    const [tc1, tc2] = await Promise.all([
      req('POST', `/api/v1/academics/terms/${tConcARes.json.data.id}/set-current?schoolId=${schoolAId}`, tokenAdminA),
      req('POST', `/api/v1/academics/terms/${tConcBRes.json.data.id}/set-current?schoolId=${schoolAId}`, tokenAdminA),
    ]);
    assert.equal(tc1.status, 200);
    assert.equal(tc2.status, 200);
    const currentTermsAfterRace = await db.academicTerm.findMany({
      where: { tenantId: tenant1Id, schoolId: schoolAId, isCurrent: true },
    });
    assert.equal(currentTermsAfterRace.length, 1);

    // Concurrency: parallel set-current & delete on unused term t3 -> either deleted cleanly or activated, never corrupt
    const t3Res = await req('POST', `/api/v1/academics/terms?schoolId=${schoolAId}`, tokenAdminA, {
      academicYearId: y1.id,
      name: 'Third Term',
      code: `T3-${suffix}`,
      startDate: '2027-04-20',
      endDate: '2027-07-25',
      isCurrent: false,
    });
    assert.equal(t3Res.status, 201);
    const t3 = t3Res.json.data;

    const [actRes, delRes] = await Promise.all([
      req('POST', `/api/v1/academics/terms/${t3.id}/set-current?schoolId=${schoolAId}`, tokenAdminA),
      req('DELETE', `/api/v1/academics/terms/${t3.id}?schoolId=${schoolAId}`, tokenAdminA),
    ]);
    assert.ok([200, 404].includes(actRes.status));
    assert.ok([200, 409].includes(delRes.status));
    const currentTerms = await db.academicTerm.findMany({
      where: { tenantId: tenant1Id, schoolId: schoolAId, isCurrent: true },
    });
    assert.ok(currentTerms.length <= 1);

    // 12. Parameterized per-dependency safe-delete checks across ALL remaining AcademicYear (19) & AcademicTerm (15) dependencies
    const { maintPrisma: depMaintClient } = createTestMaintenanceClient({ expectedDbName: 'schoolos_v2_test' });
    const depMaint = depMaintClient || db;
    try {
      const depSubject = await db.subject.create({
        data: {
          tenantId: tenant1Id,
          schoolId: schoolAId,
          name: `Subj ${suffix}`,
          normalizedName: `subj ${suffix}`,
          code: `SUB-${suffix}`,
          normalizedCode: `sub-${suffix}`,
        },
      });
      const depStaff = await db.staffProfile.create({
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
      const depStudent = await db.student.create({
        data: {
          tenantId: tenant1Id,
          schoolId: schoolAId,
          studentNumber: `STU-${suffix}`,
          firstName: 'Ada',
          lastName: 'Obi',
          gender: Gender.FEMALE,
        },
      });
      const depScale = await db.gradingScale.create({
        data: { tenantId: tenant1Id, schoolId: schoolAId, name: `Scale-${suffix}`, code: `SC-${suffix}`, isDefault: false },
      });
      const depAssessType = await db.assessmentType.create({
        data: { tenantId: tenant1Id, schoolId: schoolAId, code: `CA-${suffix}`, name: 'CA' },
      });
      const depHostYear = await db.academicYear.create({
        data: {
          tenantId: tenant1Id,
          schoolId: schoolAId,
          name: `HostYear-${suffix}`,
          code: `HY-${suffix}`,
          startDate: new Date('2024-09-01'),
          endDate: new Date('2025-07-31'),
          isCurrent: false,
        },
      });
      const depHostTerm = await db.academicTerm.create({
        data: {
          tenantId: tenant1Id,
          schoolId: schoolAId,
          academicYearId: depHostYear.id,
          name: `HostTerm-${suffix}`,
          code: `HT-${suffix}`,
          startDate: new Date('2024-09-05'),
          endDate: new Date('2024-12-15'),
          isCurrent: false,
        },
      });
      const depEnrollment = await db.studentEnrollment.create({
        data: {
          tenantId: tenant1Id,
          schoolId: schoolAId,
          campusId: campusA.id,
          studentId: depStudent.id,
          academicYearId: depHostYear.id,
          classId: cls.id,
          status: EnrollmentStatus.ACTIVE,
        },
      });
      const depBell = await db.bellSchedule.create({
        data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: depHostYear.id, name: `HostBell-${suffix}` },
      });
      const depSlot = await db.timetablePeriodSlot.create({
        data: {
          tenantId: tenant1Id,
          schoolId: schoolAId,
          bellScheduleId: depBell.id,
          name: 'P1',
          periodOrder: 1,
          startTime: '08:00',
          endTime: '08:45',
          startMinute: 480,
          endMinute: 525,
        },
      });
      const depSchedule = await db.timetableSchedule.create({
        data: {
          tenantId: tenant1Id,
          schoolId: schoolAId,
          academicYearId: depHostYear.id,
          academicTermId: depHostTerm.id,
          bellScheduleId: depBell.id,
          name: `HostTT-${suffix}`,
        },
      });

      let seq = 1;
      const testIsolatedYearDep = async (label, createDep, delegate) => {
        const idx = seq++;
        const targetYear = await db.academicYear.create({
          data: {
            tenantId: tenant1Id,
            schoolId: schoolAId,
            name: `IsoYear-${idx}-${suffix}`,
            code: `IY-${idx}-${suffix}`,
            startDate: new Date('2025-09-01'),
            endDate: new Date('2026-07-31'),
            isCurrent: false,
          },
        });
        const dep = await createDep(targetYear.id);
        const res = await req('DELETE', `/api/v1/academics/years/${targetYear.id}?schoolId=${schoolAId}`, tokenAdminA);
        assert.equal(res.status, 409, `Expected 409 for Year blocker '${label}', got ${res.status}: ${JSON.stringify(res.json)}`);
        assert.ok(res.json.message.toLowerCase().includes(label.toLowerCase()), `Expected '${label}' in '${res.json.message}'`);
        assert.ok(await db.academicYear.findUnique({ where: { id: targetYear.id } }), `Year must remain intact after '${label}' block`);
        assert.ok(await delegate.findUnique({ where: { id: dep.id } }), `Dependent '${label}' must remain intact`);
        await delegate.delete({ where: { id: dep.id } });
        assert.equal((await req('DELETE', `/api/v1/academics/years/${targetYear.id}?schoolId=${schoolAId}`, tokenAdminA)).status, 200);
      };

      const testIsolatedTermDep = async (label, createDep, delegate) => {
        const idx = seq++;
        const targetTerm = await db.academicTerm.create({
          data: {
            tenantId: tenant1Id,
            schoolId: schoolAId,
            academicYearId: depHostYear.id,
            name: `IsoTerm-${idx}-${suffix}`,
            code: `IT-${idx}-${suffix}`,
            startDate: new Date('2025-01-10'),
            endDate: new Date('2025-04-01'),
            isCurrent: false,
          },
        });
        const dep = await createDep(targetTerm.id);
        const res = await req('DELETE', `/api/v1/academics/terms/${targetTerm.id}?schoolId=${schoolAId}`, tokenAdminA);
        assert.equal(res.status, 409, `Expected 409 for Term blocker '${label}', got ${res.status}: ${JSON.stringify(res.json)}`);
        assert.ok(res.json.message.toLowerCase().includes(label.toLowerCase()), `Expected '${label}' in '${res.json.message}'`);
        assert.ok(await db.academicTerm.findUnique({ where: { id: targetTerm.id } }), `Term must remain intact after '${label}' block`);
        assert.ok(await delegate.findUnique({ where: { id: dep.id } }), `Dependent '${label}' must remain intact`);
        await delegate.delete({ where: { id: dep.id } });
        assert.equal((await req('DELETE', `/api/v1/academics/terms/${targetTerm.id}?schoolId=${schoolAId}`, tokenAdminA)).status, 200);
      };

      // Remaining 19 AcademicYear dependency categories
      await testIsolatedYearDep('student enrollments', (yid) => db.studentEnrollment.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, campusId: campusA.id, studentId: depStudent.id, academicYearId: yid, classId: cls.id, status: EnrollmentStatus.ACTIVE } }), depMaint.studentEnrollment);
      await testIsolatedYearDep('teacher assignments', (yid) => db.teacherSubjectAssignment.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, staffProfileId: depStaff.id, subjectId: depSubject.id, classId: cls.id } }), depMaint.teacherSubjectAssignment);
      await testIsolatedYearDep('curriculum offerings', (yid) => db.classSubjectOffering.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, classId: cls.id, subjectId: depSubject.id, periodsPerWeek: 4 } }), depMaint.classSubjectOffering);
      await testIsolatedYearDep('grading configurations', (yid) => db.academicGradingConfig.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, termId: depHostTerm.id, gradingScaleId: depScale.id } }), depMaint.academicGradingConfig);
      await testIsolatedYearDep('assessment components', (yid) => db.assessmentComponent.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, termId: depHostTerm.id, classId: cls.id, subjectId: depSubject.id, assessmentTypeId: depAssessType.id, title: `AC-Y-${seq}`, maxScore: 20, weight: 20 } }), depMaint.assessmentComponent);
      await testIsolatedYearDep('subject results', (yid) => db.subjectResult.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, termId: depHostTerm.id, enrollmentId: depEnrollment.id, subjectId: depSubject.id } }), depMaint.subjectResult);
      await testIsolatedYearDep('gradebook submissions', (yid) => db.gradebookSubmission.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, termId: depHostTerm.id, classId: cls.id, subjectId: depSubject.id } }), depMaint.gradebookSubmission);
      await testIsolatedYearDep('CBT exams', (yid) => db.cBTExam.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, termId: depHostTerm.id, subjectId: depSubject.id, classId: cls.id, authorId: depStaff.id, title: `CBT-Y-${seq}`, durationMinutes: 30, totalMarks: 50, startDateTime: new Date('2025-10-01T09:00:00Z'), endDateTime: new Date('2025-10-01T10:00:00Z') } }), depMaint.cBTExam);
      await testIsolatedYearDep('report card comments', (yid) => db.studentReportCardComment.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, termId: depHostTerm.id, studentId: depStudent.id, classId: cls.id, commentText: 'Good' } }), depMaint.studentReportCardComment);
      await testIsolatedYearDep('attendance registers', async (yid) => {
        const ct = await db.academicTerm.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, name: `CT-${seq}`, code: `CT-${seq}`, startDate: new Date('2025-09-05'), endDate: new Date('2025-12-15') } });
        const reg = await db.attendanceRegister.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, campusId: campusA.id, academicYearId: yid, termId: ct.id, classId: cls.id, date: new Date('2025-09-10') } });
        return { id: reg.id, ctId: ct.id };
      }, {
        findUnique: (q) => depMaint.attendanceRegister.findUnique(q),
        delete: async ({ where }) => {
          const r = await depMaint.attendanceRegister.findUnique({ where, select: { termId: true } });
          await depMaint.attendanceRegister.delete({ where });
          if (r?.termId) await depMaint.academicTerm.delete({ where: { id: r.termId } });
        },
      });
      await testIsolatedYearDep('attendance snapshots', (yid) => db.attendanceReportCardSnapshot.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, termId: depHostTerm.id, studentId: depStudent.id, enrollmentId: depEnrollment.id, display: 'Not recorded' } }), depMaint.attendanceReportCardSnapshot);
      await testIsolatedYearDep('accounting periods', (yid) => db.finAccountingPeriod.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, name: `AP-${seq}`, startDate: new Date('2025-09-01'), endDate: new Date('2025-12-15') } }), depMaint.finAccountingPeriod);
      await testIsolatedYearDep('fee structures', (yid) => db.finFeeStructure.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, termId: depHostTerm.id, classId: cls.id, name: `FS-Y-${seq}`, createdByUserId: adminAId } }), depMaint.finFeeStructure);
      await testIsolatedYearDep('billing runs', (yid) => db.finBillingRun.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, termId: depHostTerm.id, feeStructureId: feeRes.id, targetType: FinBillingTargetType.SCHOOL_WIDE, targetScopeId: 'SCHOOL_WIDE', runNumber: `RUN-Y-${seq}-${suffix}`, executedById: adminAId } }), depMaint.finBillingRun);
      await testIsolatedYearDep('invoices', (yid) => db.finInvoice.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, studentId: depStudent.id, academicYearId: yid, termId: depHostTerm.id, invoiceNumber: `INV-Y-${seq}-${suffix}`, dueDate: new Date('2025-10-01'), subtotalAmount: 1000, totalAmount: 1000, balanceRemaining: 1000, createdById: adminAId } }), depMaint.finInvoice);
      await testIsolatedYearDep('homework assignments', (yid) => db.homeworkAssignment.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, termId: depHostTerm.id, subjectId: depSubject.id, classId: cls.id, teacherProfileId: depStaff.id, title: `HW-Y-${seq}`, description: 'Read', totalMarks: 10, dueDate: new Date('2025-09-20') } }), depMaint.homeworkAssignment);
      await testIsolatedYearDep('bell schedules', (yid) => db.bellSchedule.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, name: `Bell-Y-${seq}` } }), depMaint.bellSchedule);
      await testIsolatedYearDep('timetable schedules', async (yid) => {
        const ct = await db.academicTerm.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, name: `CT-${seq}`, code: `CT-${seq}`, startDate: new Date('2025-09-05'), endDate: new Date('2025-12-15') } });
        const b = await db.bellSchedule.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, name: `Bell-TTS-${seq}` } });
        return db.timetableSchedule.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, academicTermId: ct.id, bellScheduleId: b.id, name: `TT-Y-${seq}` } });
      }, {
        findUnique: (q) => depMaint.timetableSchedule.findUnique(q),
        delete: async ({ where }) => {
          const s = await depMaint.timetableSchedule.findUnique({ where, select: { academicTermId: true, bellScheduleId: true } });
          await depMaint.timetableSchedule.delete({ where });
          if (s?.academicTermId) await depMaint.academicTerm.delete({ where: { id: s.academicTermId } });
          if (s?.bellScheduleId) await depMaint.bellSchedule.delete({ where: { id: s.bellScheduleId } });
        },
      });
      await testIsolatedYearDep('timetable entries', async (yid) => {
        const ct = await db.academicTerm.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, name: `CT-${seq}`, code: `CT-${seq}`, startDate: new Date('2025-09-05'), endDate: new Date('2025-12-15') } });
        const b = await db.bellSchedule.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, name: `Bell-TTE-${seq}` } });
        const slot = await db.timetablePeriodSlot.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, bellScheduleId: b.id, name: 'P1', periodOrder: 1, startTime: '08:00', endTime: '08:45', startMinute: 480, endMinute: 525 } });
        const s = await db.timetableSchedule.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yid, academicTermId: ct.id, bellScheduleId: b.id, name: `TT-YE-${seq}` } });
        return db.timetableAllocationEntry.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, scheduleId: s.id, academicYearId: yid, academicTermId: ct.id, classId: cls.id, subjectId: depSubject.id, periodSlotId: slot.id, dayOfWeek: DayOfWeek.MONDAY, startTime: '08:00', endTime: '08:45', startMinute: 480, endMinute: 525 } });
      }, {
        findUnique: (q) => depMaint.timetableAllocationEntry.findUnique(q),
        delete: async ({ where }) => {
          const e = await depMaint.timetableAllocationEntry.findUnique({ where, select: { scheduleId: true, academicTermId: true, periodSlotId: true } });
          await depMaint.timetableAllocationEntry.delete({ where });
          if (e?.scheduleId) {
            const s = await depMaint.timetableSchedule.findUnique({ where: { id: e.scheduleId }, select: { bellScheduleId: true } });
            await depMaint.timetableSchedule.delete({ where: { id: e.scheduleId } });
            if (e.periodSlotId) await depMaint.timetablePeriodSlot.delete({ where: { id: e.periodSlotId } });
            if (s?.bellScheduleId) await depMaint.bellSchedule.delete({ where: { id: s.bellScheduleId } });
          }
          if (e?.academicTermId) await depMaint.academicTerm.delete({ where: { id: e.academicTermId } });
        },
      });

      // Remaining 15 AcademicTerm dependency categories
      await testIsolatedTermDep('grading configurations', (tid) => db.academicGradingConfig.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: depHostYear.id, termId: tid, gradingScaleId: depScale.id } }), depMaint.academicGradingConfig);
      await testIsolatedTermDep('assessment components', (tid) => db.assessmentComponent.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: depHostYear.id, termId: tid, classId: cls.id, subjectId: depSubject.id, assessmentTypeId: depAssessType.id, title: `AC-T-${seq}`, maxScore: 20, weight: 20 } }), depMaint.assessmentComponent);
      await testIsolatedTermDep('subject results', (tid) => db.subjectResult.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: depHostYear.id, termId: tid, enrollmentId: depEnrollment.id, subjectId: depSubject.id } }), depMaint.subjectResult);
      await testIsolatedTermDep('gradebook submissions', (tid) => db.gradebookSubmission.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: depHostYear.id, termId: tid, classId: cls.id, subjectId: depSubject.id } }), depMaint.gradebookSubmission);
      await testIsolatedTermDep('CBT exams', (tid) => db.cBTExam.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: depHostYear.id, termId: tid, subjectId: depSubject.id, classId: cls.id, authorId: depStaff.id, title: `CBT-T-${seq}`, durationMinutes: 30, totalMarks: 50, startDateTime: new Date('2025-02-01T09:00:00Z'), endDateTime: new Date('2025-02-01T10:00:00Z') } }), depMaint.cBTExam);
      await testIsolatedTermDep('report card comments', (tid) => db.studentReportCardComment.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: depHostYear.id, termId: tid, studentId: depStudent.id, classId: cls.id, commentText: 'Great' } }), depMaint.studentReportCardComment);
      await testIsolatedTermDep('attendance registers', (tid) => db.attendanceRegister.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, campusId: campusA.id, academicYearId: depHostYear.id, termId: tid, classId: cls.id, date: new Date('2025-02-10') } }), depMaint.attendanceRegister);
      await testIsolatedTermDep('attendance snapshots', (tid) => db.attendanceReportCardSnapshot.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: depHostYear.id, termId: tid, studentId: depStudent.id, enrollmentId: depEnrollment.id, display: 'Not recorded' } }), depMaint.attendanceReportCardSnapshot);
      await testIsolatedTermDep('billing runs', (tid) => db.finBillingRun.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: depHostYear.id, termId: tid, feeStructureId: feeRes.id, targetType: FinBillingTargetType.SCHOOL_WIDE, targetScopeId: 'SCHOOL_WIDE', runNumber: `RUN-T-${seq}-${suffix}`, executedById: adminAId } }), depMaint.finBillingRun);
      await testIsolatedTermDep('invoices', (tid) => db.finInvoice.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, studentId: depStudent.id, academicYearId: depHostYear.id, termId: tid, invoiceNumber: `INV-T-${seq}-${suffix}`, dueDate: new Date('2025-02-15'), subtotalAmount: 1000, totalAmount: 1000, balanceRemaining: 1000, createdById: adminAId } }), depMaint.finInvoice);
      await testIsolatedTermDep('platform fee assessments', (tid) => db.finPlatformFeeAssessment.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicTermId: tid, studentId: depStudent.id, policyVersion: 1, assessedAmount: 500, outstandingAmount: 500 } }), depMaint.finPlatformFeeAssessment);
      await testIsolatedTermDep('platform fee statements', (tid) => db.finPlatformFeeStatement.create({ data: { statementNumber: `PFS-T-${seq}-${suffix}`, tenantId: tenant1Id, schoolId: schoolAId, academicTermId: tid, policyVersion: 1, billableStudentCount: 1, ratePerStudent: 500, totalAssessed: 500, totalRecovered: 0, totalOutstanding: 500, generatedById: adminAId } }), depMaint.finPlatformFeeStatement);
      await testIsolatedTermDep('homework assignments', (tid) => db.homeworkAssignment.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: depHostYear.id, termId: tid, subjectId: depSubject.id, classId: cls.id, teacherProfileId: depStaff.id, title: `HW-T-${seq}`, description: 'Read', totalMarks: 10, dueDate: new Date('2025-02-20') } }), depMaint.homeworkAssignment);
      await testIsolatedTermDep('timetable schedules', (tid) => db.timetableSchedule.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: depHostYear.id, academicTermId: tid, bellScheduleId: depBell.id, name: `TT-T-${seq}` } }), depMaint.timetableSchedule);
      await testIsolatedTermDep('timetable entries', (tid) => db.timetableAllocationEntry.create({ data: { tenantId: tenant1Id, schoolId: schoolAId, scheduleId: depSchedule.id, academicYearId: depHostYear.id, academicTermId: tid, classId: cls.id, subjectId: depSubject.id, periodSlotId: depSlot.id, dayOfWeek: DayOfWeek.TUESDAY, startTime: '08:00', endTime: '08:45', startMinute: 480, endMinute: 525 } }), depMaint.timetableAllocationEntry);
    } finally {
      if (depMaintClient) await depMaintClient.$disconnect();
    }
  } finally {
    await app.close();
    const { maintPrisma } = createTestMaintenanceClient({ expectedDbName: 'schoolos_v2_test' });
    const cleaner = maintPrisma || db;
    const tenantIds = [tenant1Id, tenant2Id];
    await cleaner.timetableAllocationEntry.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.timetableSchedule.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.timetablePeriodSlot.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.bellSchedule.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.studentEnrollment.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.finFeeStructure.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.student.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.staffProfile.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.subject.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.gradingScale.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.assessmentType.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.class.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.academicTerm.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.academicYear.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.campus.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.userSchoolAccess.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.memberRoleAssignment.deleteMany({ where: { membership: { tenantId: { in: tenantIds } } } });
    await cleaner.role.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.tenantMembership.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.school.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.tenant.deleteMany({ where: { id: { in: tenantIds } } });
    await cleaner.user.deleteMany({ where: { id: { in: [adminAId, teacherId, adminBId] } } });
    if (maintPrisma) await maintPrisma.$disconnect();
    await db.$disconnect();
  }
});
