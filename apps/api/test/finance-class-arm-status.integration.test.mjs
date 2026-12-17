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
  FinFeeStructureStatus,
  FinBillingTargetType,
  FinAccountingPeriodStatus,
  FinAccountCategory,
  FinNormalBalance,
  FinFeeCategory,
  Gender,
} = await import('../../../packages/database/dist/index.js');
const { AppModule } = await import('../dist/app.module.js');

// Safety gate: strictly target disposable schoolos_v2_test only
const dbCheck = await db.$queryRawUnsafe(`SELECT current_database() AS db`);
if (dbCheck[0]?.db !== 'schoolos_v2_test') {
  throw new Error(`Refusing to run Finance Class/Arm status test against '${dbCheck[0]?.db}'; expected 'schoolos_v2_test'.`);
}

test('Finance cloneFeeStructures and createAndExecuteBillingRun enforce ACTIVE Class/ClassArm status on schoolos_v2_test', async () => {
  const suffix = Date.now().toString();
  const app = await NestFactory.create(AppModule, { logger: false });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  const server = await app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const jwt = app.get(JwtService);

  let tenant1Id;
  let tenant2Id;
  let adminUserId;

  try {
    const t1 = await db.tenant.create({
      data: { name: `FC T1 ${suffix}`, slug: `fc-t1-${suffix}`, status: TenantStatus.ACTIVE },
    });
    const t2 = await db.tenant.create({
      data: { name: `FC T2 ${suffix}`, slug: `fc-t2-${suffix}`, status: TenantStatus.ACTIVE },
    });
    tenant1Id = t1.id;
    tenant2Id = t2.id;

    const school1 = await db.school.create({
      data: { tenantId: tenant1Id, name: 'FC School 1', code: `FCS1-${suffix}`, status: SchoolStatus.ACTIVE },
    });
    const school2 = await db.school.create({
      data: { tenantId: tenant2Id, name: 'FC School 2', code: `FCS2-${suffix}`, status: SchoolStatus.ACTIVE },
    });
    const campus1 = await db.campus.create({
      data: { tenantId: tenant1Id, schoolId: school1.id, name: 'Main Campus', code: 'MAIN' },
    });

    const adminUser = await db.user.create({
      data: {
        email: `fc-admin-${suffix}@test.local`,
        passwordHash: 'hash',
        firstName: 'Finance',
        lastName: 'Admin',
        platformRole: PlatformRole.USER,
        isActive: true,
      },
    });
    adminUserId = adminUser.id;

    const role = await db.role.create({
      data: { tenant: { connect: { id: tenant1Id } }, code: 'TENANT_ADMIN', name: 'Tenant Admin' },
    });
    const mem = await db.tenantMembership.create({
      data: { tenantId: tenant1Id, userId: adminUserId, status: MembershipStatus.ACTIVE },
    });
    await db.memberRoleAssignment.create({ data: { membershipId: mem.id, roleId: role.id } });
    await db.userSchoolAccess.create({
      data: { tenantId: tenant1Id, userId: adminUserId, schoolId: school1.id, status: MembershipStatus.ACTIVE },
    });

    const token = jwt.sign({ sub: adminUserId, email: adminUser.email, platformRole: PlatformRole.USER });

    const year = await db.academicYear.create({
      data: {
        tenantId: tenant1Id,
        schoolId: school1.id,
        name: '2026/2027',
        code: `26-27-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-01'),
        isCurrent: true,
        status: AcademicStatus.ACTIVE,
      },
    });
    const term1 = await db.academicTerm.create({
      data: {
        tenantId: tenant1Id,
        schoolId: school1.id,
        academicYearId: year.id,
        name: 'First Term',
        code: `T1-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
      },
    });
    const term2 = await db.academicTerm.create({
      data: {
        tenantId: tenant1Id,
        schoolId: school1.id,
        academicYearId: year.id,
        name: 'Second Term',
        code: `T2-${suffix}`,
        startDate: new Date('2027-01-10'),
        endDate: new Date('2027-04-10'),
      },
    });

    await db.finAccountingPeriod.create({
      data: {
        tenantId: tenant1Id,
        schoolId: school1.id,
        academicYearId: year.id,
        name: `FY-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-01'),
        status: FinAccountingPeriodStatus.OPEN,
      },
    });
    await db.finAccount.create({
      data: {
        tenantId: tenant1Id,
        schoolId: school1.id,
        code: '1200',
        name: 'Accounts Receivable',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
      },
    });
    const revAccount = await db.finAccount.create({
      data: {
        tenantId: tenant1Id,
        schoolId: school1.id,
        code: '4010',
        name: 'Tuition Revenue',
        category: FinAccountCategory.REVENUE,
        normalBalance: FinNormalBalance.CREDIT,
      },
    });

    // Classes & Arms across ACTIVE, INACTIVE, ARCHIVED
    const clsActive = await db.class.create({
      data: { tenantId: tenant1Id, schoolId: school1.id, name: 'SS 1', code: `SS1-${suffix}`, displayOrder: 1, status: AcademicStatus.ACTIVE },
    });
    const clsInactive = await db.class.create({
      data: { tenantId: tenant1Id, schoolId: school1.id, name: 'SS 2 Inact', code: `SS2-${suffix}`, displayOrder: 2, status: AcademicStatus.INACTIVE },
    });
    const clsArchived = await db.class.create({
      data: { tenantId: tenant1Id, schoolId: school1.id, name: 'SS 3 Arch', code: `SS3-${suffix}`, displayOrder: 3, status: AcademicStatus.ARCHIVED },
    });
    const clsOtherSchool = await db.class.create({
      data: { tenantId: tenant2Id, schoolId: school2.id, name: 'Other School', code: `OTH-${suffix}`, displayOrder: 1, status: AcademicStatus.ACTIVE },
    });

    const armActive = await db.classArm.create({
      data: { tenantId: tenant1Id, schoolId: school1.id, classId: clsActive.id, campusId: campus1.id, name: 'Gold', code: `GOLD-${suffix}`, status: AcademicStatus.ACTIVE },
    });
    const armInactive = await db.classArm.create({
      data: { tenantId: tenant1Id, schoolId: school1.id, classId: clsActive.id, campusId: campus1.id, name: 'Silver', code: `SILV-${suffix}`, status: AcademicStatus.INACTIVE },
    });
    const armArchived = await db.classArm.create({
      data: { tenantId: tenant1Id, schoolId: school1.id, classId: clsActive.id, campusId: campus1.id, name: 'Diamond', code: `DIAM-${suffix}`, status: AcademicStatus.ARCHIVED },
    });

    // ------------------------------------------------------------------
    // 1. Fee Structure Cloning: mixed ACTIVE + INACTIVE + ARCHIVED
    // ------------------------------------------------------------------
    const fsActive = await db.finFeeStructure.create({
      data: {
        tenantId: tenant1Id,
        schoolId: school1.id,
        academicYearId: year.id,
        termId: term1.id,
        classId: clsActive.id,
        classArmId: armActive.id,
        name: 'SS1 Gold Tuition',
        status: FinFeeStructureStatus.PUBLISHED,
        totalAmount: 50000,
        mandatoryAmount: 50000,
        createdByUserId: adminUserId,
        items: {
          create: {
            tenantId: tenant1Id,
            schoolId: school1.id,
            name: 'Tuition',
            category: FinFeeCategory.TUITION,
            amount: 50000,
            isMandatory: true,
            targetAccountId: revAccount.id,
          },
        },
      },
    });
    const fsInactiveCls = await db.finFeeStructure.create({
      data: {
        tenantId: tenant1Id,
        schoolId: school1.id,
        academicYearId: year.id,
        termId: term1.id,
        classId: clsInactive.id,
        name: 'SS2 Inactive Tuition',
        status: FinFeeStructureStatus.PUBLISHED,
        createdByUserId: adminUserId,
      },
    });
    const fsArchivedCls = await db.finFeeStructure.create({
      data: {
        tenantId: tenant1Id,
        schoolId: school1.id,
        academicYearId: year.id,
        termId: term1.id,
        classId: clsArchived.id,
        name: 'SS3 Archived Tuition',
        status: FinFeeStructureStatus.PUBLISHED,
        createdByUserId: adminUserId,
      },
    });
    const fsInactiveArm = await db.finFeeStructure.create({
      data: {
        tenantId: tenant1Id,
        schoolId: school1.id,
        academicYearId: year.id,
        termId: term1.id,
        classId: clsActive.id,
        classArmId: armInactive.id,
        name: 'SS1 Silver Tuition',
        status: FinFeeStructureStatus.PUBLISHED,
        createdByUserId: adminUserId,
      },
    });
    const fsArchivedArm = await db.finFeeStructure.create({
      data: {
        tenantId: tenant1Id,
        schoolId: school1.id,
        academicYearId: year.id,
        termId: term1.id,
        classId: clsActive.id,
        classArmId: armArchived.id,
        name: 'SS1 Diamond Tuition',
        status: FinFeeStructureStatus.PUBLISHED,
        createdByUserId: adminUserId,
      },
    });

    const cloneRes = await fetch(`${baseUrl}/api/v1/finance/fee-structures/clone`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        schoolId: school1.id,
        academicYearId: year.id,
        sourceTermId: term1.id,
        targetTermId: term2.id,
      }),
    });
    assert.equal(cloneRes.status, 200);
    const cloneJson = await cloneRes.json();
    assert.equal(cloneJson.data.clonedCount, 1);
    assert.equal(cloneJson.data.skippedCount, 4);

    const clonedInTerm2 = await db.finFeeStructure.findMany({
      where: { schoolId: school1.id, termId: term2.id },
    });
    assert.equal(clonedInTerm2.length, 1);
    assert.equal(clonedInTerm2[0].classId, clsActive.id);
    assert.equal(clonedInTerm2[0].classArmId, armActive.id);

    // Confirm all 5 source structures remain unchanged
    assert.equal(await db.finFeeStructure.count({ where: { schoolId: school1.id, termId: term1.id } }), 5);

    // ------------------------------------------------------------------
    // 2. Billing Run Validation
    // ------------------------------------------------------------------
    // 2a. Rejected billing runs (INACTIVE/ARCHIVED Class, INACTIVE/ARCHIVED ClassArm, wrong-school)
    const invalidRuns = [
      { feeStructureId: fsInactiveCls.id, targetType: FinBillingTargetType.CLASS, targetScopeId: clsInactive.id },
      { feeStructureId: fsArchivedCls.id, targetType: FinBillingTargetType.CLASS, targetScopeId: clsArchived.id },
      { feeStructureId: fsInactiveArm.id, targetType: FinBillingTargetType.CLASS_ARM, targetScopeId: armInactive.id },
      { feeStructureId: fsArchivedArm.id, targetType: FinBillingTargetType.CLASS_ARM, targetScopeId: armArchived.id },
      { feeStructureId: fsActive.id, targetType: FinBillingTargetType.CLASS, targetScopeId: clsOtherSchool.id },
    ];
    for (const bad of invalidRuns) {
      const res = await fetch(`${baseUrl}/api/v1/finance/billing-runs`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({
          schoolId: school1.id,
          academicYearId: year.id,
          termId: term1.id,
          feeStructureId: bad.feeStructureId,
          targetType: bad.targetType,
          targetScopeId: bad.targetScopeId,
          dueDate: '2026-10-15T00:00:00.000Z',
        }),
      });
      const resBody = await res.text();
      assert.equal(res.status, 400, `Expected 400 for invalid billing run ${bad.targetScopeId}, got ${res.status}: ${resBody}`);
    }
    assert.equal(await db.finBillingRun.count({ where: { schoolId: school1.id } }), 0);
    assert.equal(await db.finInvoice.count({ where: { schoolId: school1.id } }), 0);

    // 2b. Valid billing run on ACTIVE Class & ACTIVE ClassArm proceeds
    const okRun = await fetch(`${baseUrl}/api/v1/finance/billing-runs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({
        schoolId: school1.id,
        academicYearId: year.id,
        termId: term1.id,
        feeStructureId: fsActive.id,
        targetType: FinBillingTargetType.CLASS_ARM,
        targetScopeId: armActive.id,
        dueDate: '2026-10-15T00:00:00.000Z',
      }),
    });
    const okRunBody = await okRun.text();
    assert.equal(okRun.status, 201, `Expected 201 for valid billing run, got ${okRun.status}: ${okRunBody}`);
    assert.equal(await db.finBillingRun.count({ where: { schoolId: school1.id } }), 1);

    // 2c. Archive armActive afterward; historical billing runs & invoices remain readable
    await db.classArm.update({ where: { id: armActive.id }, data: { status: AcademicStatus.ARCHIVED } });
    const runsList = await fetch(`${baseUrl}/api/v1/finance/billing-runs?schoolId=${school1.id}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(runsList.status, 200);
    const invList = await fetch(`${baseUrl}/api/v1/finance/invoices?schoolId=${school1.id}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(invList.status, 200);
  } finally {
    await app.close();

    const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');
    const maint = maintPrisma || db;
    const tenantIds = [tenant1Id, tenant2Id].filter(Boolean);
    if (tenantIds.length > 0) {
      await maint.finBillingRun.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await maint.finAccountingPeriod.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await maint.finFeeStructure.deleteMany({ where: { tenantId: { in: tenantIds } } });
      await maint.finAccount.deleteMany({ where: { tenantId: { in: tenantIds } } });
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
    }
    if (adminUserId) {
      await maint.user.deleteMany({ where: { id: adminUserId } });
    }
    if (maintPrisma) await maintPrisma.$disconnect();
    await db.$disconnect();
  }
});
