import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import 'reflect-metadata';
import { BadRequestException, ValidationPipe } from '@nestjs/common';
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
  EnrollmentStatus,
  Gender,
  FinAllocationChannel,
  FinAllocationStatus,
  FinAllocationType,
  FinPaymentSettlementStatus,
  FinPlatformFeeStatus,
  FinSuspenseReason,
  FinSuspenseStatus,
  FinSuspenseResolutionType,
  FinDisputeType,
  FinDisputeStatus,
  FinManualRemittanceStatus,
  FinGatewayProvider,
  FinPaymentMethodOwnershipType,
} = await import('../../../packages/database/dist/index.js');
const { AppModule } = await import('../dist/app.module.js');
const { PlatformFeeAllocationSubledgerService } = await import(
  '../dist/modules/finance/services/platform-fee-allocation-subledger.service.js'
);
const { PlatformFeeSuspenseService } = await import(
  '../dist/modules/finance/services/platform-fee-suspense.service.js'
);
const { PlatformFeeDisputeService } = await import(
  '../dist/modules/finance/services/platform-fee-dispute.service.js'
);
const { ManualRemittanceService } = await import(
  '../dist/modules/finance/services/manual-remittance.service.js'
);

// Safety gate: strictly target disposable schoolos_v2_test only
const dbCheck = await db.$queryRawUnsafe(`SELECT current_database() AS db, inet_server_port() AS port, session_user, current_user`);
if (dbCheck[0]?.db !== 'schoolos_v2_test') {
  throw new Error(`Refusing to run platform billing security test against '${dbCheck[0]?.db}'; expected 'schoolos_v2_test'.`);
}

test('Platform Billing Security Findings 1 & 2: DB-backed PlatformRole, Strict School Scoping, and PII-free Platform Queues on schoolos_v2_test', async () => {
  const suffix = Date.now().toString();
  const superAdminId = `pb-super-${suffix}`;
  const operatorId = `pb-oper-${suffix}`;
  const deactivatedAdminId = `pb-deact-${suffix}`;
  const suspendedAdminId = `pb-susp-${suffix}`;
  const demotedAdminId = `pb-demote-${suffix}`;
  const bursarAId = `pb-bursar-a-${suffix}`;

  const tenant1Id = `pb-t1-${suffix}`;
  const tenant2Id = `pb-t2-${suffix}`;
  const schoolAId = crypto.randomUUID();
  const schoolBId = crypto.randomUUID();
  const schoolCId = crypto.randomUUID();

  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  try {
    await app.listen(0, '127.0.0.1');
    const port = app.getHttpServer().address().port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const jwtService = app.get(JwtService);

    await db.tenant.createMany({
      data: [
        { id: tenant1Id, name: `PB T1 ${suffix}`, slug: `pb-t1-${suffix}`, status: TenantStatus.ACTIVE },
        { id: tenant2Id, name: `PB T2 ${suffix}`, slug: `pb-t2-${suffix}`, status: TenantStatus.ACTIVE },
      ],
    });
    await db.school.createMany({
      data: [
        { id: schoolAId, tenantId: tenant1Id, name: `PB School A ${suffix}`, code: `PBSA-${suffix}`, status: SchoolStatus.ACTIVE },
        { id: schoolBId, tenantId: tenant1Id, name: `PB School B ${suffix}`, code: `PBSB-${suffix}`, status: SchoolStatus.ACTIVE },
        { id: schoolCId, tenantId: tenant2Id, name: `PB School C ${suffix}`, code: `PBSC-${suffix}`, status: SchoolStatus.ACTIVE },
      ],
    });
    const campusA = await db.campus.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, name: `Campus A ${suffix}`, code: `PBCMP-${suffix}` },
    });

    await db.user.createMany({
      data: [
        { id: superAdminId, email: `${superAdminId}@test.local`, firstName: 'Super', lastName: 'Admin', passwordHash: 'x', platformRole: PlatformRole.SUPER_ADMIN, isActive: true, isSuspended: false },
        { id: operatorId, email: `${operatorId}@test.local`, firstName: 'Platform', lastName: 'Op', passwordHash: 'x', platformRole: PlatformRole.PLATFORM_OPERATOR, isActive: true, isSuspended: false },
        { id: deactivatedAdminId, email: `${deactivatedAdminId}@test.local`, firstName: 'Deact', lastName: 'Admin', passwordHash: 'x', platformRole: PlatformRole.SUPER_ADMIN, isActive: true, isSuspended: false },
        { id: suspendedAdminId, email: `${suspendedAdminId}@test.local`, firstName: 'Susp', lastName: 'Admin', passwordHash: 'x', platformRole: PlatformRole.PLATFORM_OPERATOR, isActive: true, isSuspended: false },
        { id: demotedAdminId, email: `${demotedAdminId}@test.local`, firstName: 'Demote', lastName: 'Admin', passwordHash: 'x', platformRole: PlatformRole.SUPER_ADMIN, isActive: true, isSuspended: false },
        { id: bursarAId, email: `${bursarAId}@test.local`, firstName: 'Bursar', lastName: 'A', passwordHash: 'x', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
      ],
    });

    const roleBursar = await db.role.create({ data: { tenantId: tenant1Id, code: 'BURSAR', name: 'Bursar' } });
    const mBursarA = await db.tenantMembership.create({ data: { tenantId: tenant1Id, userId: bursarAId, status: MembershipStatus.ACTIVE } });
    await db.memberRoleAssignment.create({ data: { membershipId: mBursarA.id, roleId: roleBursar.id, schoolId: schoolAId } });
    await db.userSchoolAccess.create({ data: { tenantId: tenant1Id, userId: bursarAId, schoolId: schoolAId, status: MembershipStatus.ACTIVE } });

    // Seed academic context + student + assessment + allocation + suspense + dispute + remittance claim
    const yearA = await db.academicYear.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, name: '2026/2027', code: `PB-Y-${suffix}`, startDate: new Date('2026-09-01'), endDate: new Date('2027-07-31'), isCurrent: true },
    });
    const termA = await db.academicTerm.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, academicYearId: yearA.id, name: 'First Term', code: `PB-T1-${suffix}`, startDate: new Date('2026-09-07'), endDate: new Date('2026-12-18'), isCurrent: true },
    });
    const secretFirstName = 'ConfidentialStudentFirst';
    const secretLastName = 'ConfidentialStudentLast';
    const secretStudentNumber = `SECRET-STU-${suffix}`;
    const studentA = await db.student.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, studentNumber: secretStudentNumber, firstName: secretFirstName, lastName: secretLastName, gender: Gender.FEMALE },
    });
    const assessmentA = await db.finPlatformFeeAssessment.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, academicTermId: termA.id, studentId: studentA.id, policyVersion: 1, assessedAmount: 1000, recoveredAmount: 0, outstandingAmount: 1000, status: FinPlatformFeeStatus.ASSESSED },
    });
    const pmA = await db.finSchoolPaymentMethod.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        provider: FinGatewayProvider.PAYSTACK,
        ownershipType: FinPaymentMethodOwnershipType.SCHOOL_OWNED,
        cardholderName: 'Proprietor Secret Cardholder',
        cardholderRole: 'PROPRIETOR',
        tokenEncrypted: 'v1:test:iv:tag:cipher',
        last4: '4242',
        cardBrand: 'VISA',
        registeredByUserId: bursarAId,
      },
    });
    const allocA = await db.finPlatformFeeAllocation.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        assessmentId: assessmentA.id,
        studentId: studentA.id,
        academicTermId: termA.id,
        paymentMethodId: pmA.id,
        channel: FinAllocationChannel.GATEWAY_SPLIT,
        allocationType: FinAllocationType.RECOVERY,
        clientReference: `PB-CLI-${suffix}`,
        providerReference: `PB-PRV-${suffix}`,
        allocatedAmount: 500,
        assessmentAssessedAmount: 1000,
        assessmentBalanceBefore: 1000,
        assessmentBalanceAfter: 500,
        status: FinAllocationStatus.TRANSACTION_SUCCEEDED,
        settlementStatus: FinPaymentSettlementStatus.INITIATED,
      },
    });
    const suspenseA = await db.finPlatformFeeSuspenseEntry.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        academicTermId: termA.id,
        originatingAllocationId: allocA.id,
        assessmentId: assessmentA.id,
        suspenseReference: `PB-SUSP-${suffix}`,
        channel: FinAllocationChannel.GATEWAY_SPLIT,
        amount: 200,
        reason: FinSuspenseReason.OVER_RECOVERY_EXCESS,
        status: FinSuspenseStatus.OPEN_PENDING_INVESTIGATION,
      },
    });
    const suspenseRefundA = await db.finPlatformFeeSuspenseEntry.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        academicTermId: termA.id,
        originatingAllocationId: allocA.id,
        assessmentId: assessmentA.id,
        suspenseReference: `PB-SUSP-REF-${suffix}`,
        channel: FinAllocationChannel.GATEWAY_SPLIT,
        amount: 120,
        reason: FinSuspenseReason.UNMATCHED_PAYMENT,
        status: FinSuspenseStatus.OPEN_PENDING_INVESTIGATION,
      },
    });
    const suspenseReallocA = await db.finPlatformFeeSuspenseEntry.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        academicTermId: termA.id,
        originatingAllocationId: allocA.id,
        assessmentId: assessmentA.id,
        suspenseReference: `PB-SUSP-REAL-${suffix}`,
        channel: FinAllocationChannel.GATEWAY_SPLIT,
        amount: 150,
        reason: FinSuspenseReason.OVER_RECOVERY_EXCESS,
        status: FinSuspenseStatus.OPEN_PENDING_INVESTIGATION,
      },
    });
    const studentB = await db.student.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, studentNumber: `REALLOC-STU-${suffix}`, firstName: 'ReallocFirst', lastName: 'ReallocLast', gender: Gender.MALE },
    });
    const assessmentB = await db.finPlatformFeeAssessment.create({
      data: { tenantId: tenant1Id, schoolId: schoolAId, academicTermId: termA.id, studentId: studentB.id, policyVersion: 1, assessedAmount: 1000, recoveredAmount: 0, outstandingAmount: 1000, status: FinPlatformFeeStatus.ASSESSED },
    });
    const disputeA = await db.finPlatformFeeDispute.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        allocationId: allocA.id,
        assessmentId: assessmentA.id,
        disputeReference: `PB-DSP-${suffix}`,
        disputeType: FinDisputeType.CHARGEBACK,
        disputedAmount: 500,
        status: FinDisputeStatus.OPEN_UNDER_REVIEW,
      },
    });
    const claimA = await db.finManualRemittanceClaim.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        assessmentId: assessmentA.id,
        academicTermId: termA.id,
        claimReference: `PB-CLM-${suffix}`,
        claimedAmount: 500,
        depositorName: 'School Bursar',
        bankName: 'GTBank',
        tellerOrTransactionRef: `PB-TLR-${suffix}`,
        paymentDate: new Date('2026-10-01'),
        status: FinManualRemittanceStatus.PENDING_VERIFICATION,
        submittedBy: bursarAId,
      },
    });
    const claimRejectA = await db.finManualRemittanceClaim.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        assessmentId: assessmentA.id,
        academicTermId: termA.id,
        claimReference: `PB-CLM-REJ-${suffix}`,
        claimedAmount: 250,
        depositorName: 'School Bursar',
        bankName: 'Zenith',
        tellerOrTransactionRef: `PB-TLR-REJ-${suffix}`,
        paymentDate: new Date('2026-10-02'),
        status: FinManualRemittanceStatus.PENDING_VERIFICATION,
        submittedBy: bursarAId,
      },
    });

    // Sign JWTs BEFORE mutating DB status for deactivated/suspended/demoted users (stale valid JWT simulation)
    const tokenSuper = await jwtService.signAsync({ sub: superAdminId, email: `${superAdminId}@test.local`, platformRole: PlatformRole.SUPER_ADMIN });
    const tokenOperator = await jwtService.signAsync({ sub: operatorId, email: `${operatorId}@test.local`, platformRole: PlatformRole.PLATFORM_OPERATOR });
    const tokenDeact = await jwtService.signAsync({ sub: deactivatedAdminId, email: `${deactivatedAdminId}@test.local`, platformRole: PlatformRole.SUPER_ADMIN });
    const tokenSusp = await jwtService.signAsync({ sub: suspendedAdminId, email: `${suspendedAdminId}@test.local`, platformRole: PlatformRole.PLATFORM_OPERATOR });
    const tokenDemoted = await jwtService.signAsync({ sub: demotedAdminId, email: `${demotedAdminId}@test.local`, platformRole: PlatformRole.SUPER_ADMIN });
    const tokenBursarA = await jwtService.signAsync({ sub: bursarAId, email: `${bursarAId}@test.local`, platformRole: PlatformRole.USER });

    // Apply DB mutations so JWTs become stale relative to PostgreSQL user records
    await db.user.update({ where: { id: deactivatedAdminId }, data: { isActive: false } });
    await db.user.update({ where: { id: suspendedAdminId }, data: { isSuspended: true } });
    await db.user.update({ where: { id: demotedAdminId }, data: { platformRole: PlatformRole.USER } });

    const req = async (method, urlPath, token, body) => {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch {}
      return { status: res.status, json, text };
    };

    // =========================================================================
    // FINDING 1: DB-BACKED PLATFORM ADMINISTRATOR AUTHORIZATION
    // =========================================================================

    // 1. Unauthenticated access rejected with 401
    for (const p of [
      '/api/v1/finance/platform-billing/platform/overview',
      '/api/v1/finance/platform-billing/platform/allocations',
      '/api/v1/finance/platform-billing/platform/suspense',
      '/api/v1/finance/platform-billing/platform/disputes',
      '/api/v1/finance/platform-billing/platform/manual-remittance',
      '/api/v1/finance/commercial/policy/audits',
      `/api/v1/finance/platform-billing/liability?schoolId=${schoolAId}`,
    ]) {
      assert.equal((await req('GET', p, null)).status, 401, `Expected 401 unauthenticated for ${p}`);
    }

    // 2. Active non-suspended SUPER_ADMIN retains permitted platform access
    assert.equal((await req('GET', '/api/v1/finance/platform-billing/platform/overview', tokenSuper)).status, 200);
    assert.equal((await req('GET', '/api/v1/finance/platform-billing/platform/allocations', tokenSuper)).status, 200);
    assert.equal((await req('GET', '/api/v1/finance/commercial/policy/audits', tokenSuper)).status, 200);
    assert.equal((await req('GET', `/api/v1/finance/platform-billing/liability?schoolId=${schoolAId}`, tokenSuper)).status, 200);

    // 3. Active non-suspended PLATFORM_OPERATOR retains platform-billing access, but NOT SUPER_ADMIN-only routes
    assert.equal((await req('GET', '/api/v1/finance/platform-billing/platform/overview', tokenOperator)).status, 200);
    assert.equal((await req('GET', '/api/v1/finance/platform-billing/platform/allocations', tokenOperator)).status, 200);
    assert.equal((await req('GET', '/api/v1/finance/commercial/policy/audits', tokenOperator)).status, 200);
    assert.equal((await req('GET', `/api/v1/finance/platform-billing/liability?schoolId=${schoolAId}`, tokenOperator)).status, 200);
    assert.equal((await req('GET', '/api/v1/platform/schools', tokenOperator)).status, 403, 'PLATFORM_OPERATOR must not gain /platform/schools access');
    assert.equal((await req('GET', `/api/v1/students?schoolId=${schoolAId}`, tokenOperator)).status, 403, 'PLATFORM_OPERATOR must not gain student directory access');
    assert.equal((await req('GET', `/api/v1/finance/invoices/student/${studentA.id}/summary?schoolId=${schoolAId}`, tokenOperator)).status, 403, 'PLATFORM_OPERATOR must not gain school invoice GL access');

    // 4. Stale valid JWTs for deactivated, suspended, and demoted platform admins are DENIED (403)
    const staleEndpoints = [
      ['GET', '/api/v1/finance/platform-billing/platform/overview'],
      ['GET', '/api/v1/finance/platform-billing/platform/schools'],
      ['GET', '/api/v1/finance/platform-billing/platform/allocations'],
      ['GET', '/api/v1/finance/platform-billing/platform/suspense'],
      ['GET', '/api/v1/finance/platform-billing/platform/disputes'],
      ['GET', '/api/v1/finance/platform-billing/platform/manual-remittance'],
      ['GET', '/api/v1/finance/platform-billing/reconciliation/exceptions'],
      ['GET', '/api/v1/finance/platform-billing/reconciliation/summary'],
      ['POST', '/api/v1/finance/platform-billing/sweeper/run'],
      ['GET', '/api/v1/finance/commercial/policy/audits'],
      ['GET', `/api/v1/finance/platform-billing/liability?schoolId=${schoolAId}`],
      ['GET', `/api/v1/finance/platform-billing/reports/statement?schoolId=${schoolAId}`],
    ];
    for (const [label, tok] of [['deactivated', tokenDeact], ['suspended', tokenSusp], ['demoted', tokenDemoted]]) {
      for (const [m, p] of staleEndpoints) {
        const res = await req(m, p, tok);
        assert.equal(res.status, 403, `Expected 403 for ${label} admin with stale JWT on ${m} ${p}, got ${res.status}`);
      }
    }

    // 5. Existing School Bursar access unchanged on own school, denied on platform queues & policy audits
    assert.equal((await req('GET', `/api/v1/finance/platform-billing/liability?schoolId=${schoolAId}`, tokenBursarA)).status, 200);
    assert.equal((await req('GET', `/api/v1/finance/platform-billing/assessments?schoolId=${schoolAId}`, tokenBursarA)).status, 200);
    assert.equal((await req('GET', `/api/v1/finance/platform-billing/allocations?schoolId=${schoolAId}`, tokenBursarA)).status, 200);
    assert.equal((await req('GET', `/api/v1/finance/platform-billing/suspense?schoolId=${schoolAId}`, tokenBursarA)).status, 200);
    assert.equal((await req('GET', `/api/v1/finance/platform-billing/disputes?schoolId=${schoolAId}`, tokenBursarA)).status, 200);
    assert.equal((await req('GET', `/api/v1/finance/platform-billing/manual-remittance?schoolId=${schoolAId}`, tokenBursarA)).status, 200);
    assert.equal((await req('GET', `/api/v1/finance/platform-billing/reports/statement?schoolId=${schoolAId}`, tokenBursarA)).status, 200);
    assert.equal((await req('GET', '/api/v1/finance/platform-billing/platform/allocations', tokenBursarA)).status, 403);
    assert.equal((await req('GET', '/api/v1/finance/commercial/policy/audits', tokenBursarA)).status, 403);

    // =========================================================================
    // FINDING 2: STRICT SCHOOL SCOPING & PII-FREE PLATFORM QUEUES
    // =========================================================================

    // 6. Missing or blank schoolId rejected (400) on ALL school-specific endpoints — INCLUDING for SUPER_ADMIN & PLATFORM_OPERATOR
    const schoolScopedRoutes = [
      ['GET', '/api/v1/finance/platform-billing/liability'],
      ['GET', '/api/v1/finance/platform-billing/assessments'],
      ['GET', `/api/v1/finance/platform-billing/assessments/${assessmentA.id}/allocations`],
      ['GET', '/api/v1/finance/platform-billing/allocations'],
      ['GET', '/api/v1/finance/platform-billing/suspense'],
      ['GET', '/api/v1/finance/platform-billing/suspense/summary'],
      ['GET', '/api/v1/finance/platform-billing/disputes'],
      ['GET', '/api/v1/finance/platform-billing/manual-remittance'],
      ['GET', '/api/v1/finance/platform-billing/school-payment-methods'],
      ['GET', '/api/v1/finance/platform-billing/reports/statement'],
      ['GET', '/api/v1/finance/platform-billing/compliance/grace-status'],
      ['POST', `/api/v1/finance/platform-billing/suspense/${suspenseA.id}/credit`],
      ['POST', `/api/v1/finance/platform-billing/disputes/${disputeA.id}/resolve`],
      ['POST', `/api/v1/finance/platform-billing/manual-remittance/${claimA.id}/verify`],
    ];
    for (const tok of [tokenSuper, tokenOperator, tokenBursarA]) {
      for (const [m, base] of schoolScopedRoutes) {
        assert.equal((await req(m, base, tok, m === 'POST' ? {} : undefined)).status, 400, `Expected 400 missing schoolId on ${m} ${base}`);
        assert.equal((await req(m, `${base}?schoolId=`, tok, m === 'POST' ? {} : undefined)).status, 400, `Expected 400 empty schoolId on ${m} ${base}`);
        assert.equal((await req(m, `${base}?schoolId=%20%20%20`, tok, m === 'POST' ? {} : undefined)).status, 400, `Expected 400 blank schoolId on ${m} ${base}`);
      }
    }
    assert.equal((await req('GET', '/api/v1/finance/platform-billing/reconciliation/exceptions?schoolId=', tokenOperator)).status, 400);
    assert.equal((await req('GET', '/api/v1/finance/platform-billing/reconciliation/summary?schoolId=%20%20', tokenOperator)).status, 400);

    // 7. Nonexistent & cross-tenant / cross-school IDs rejected
    assert.equal((await req('GET', '/api/v1/finance/platform-billing/allocations?schoolId=nonexistent-school-id', tokenOperator)).status, 404);
    assert.equal((await req('GET', '/api/v1/finance/platform-billing/allocations?schoolId=nonexistent-school-id', tokenBursarA)).status, 404);
    assert.equal((await req('GET', `/api/v1/finance/platform-billing/allocations?schoolId=${schoolBId}`, tokenBursarA)).status, 403);
    assert.equal((await req('GET', `/api/v1/finance/platform-billing/allocations?schoolId=${schoolCId}`, tokenBursarA)).status, 403);

    // 8. Dedicated platform-wide queues work without schoolId and expose ZERO student/parent/cardholder/depositor/paymentMethod PII
    const pAllocs = await req('GET', '/api/v1/finance/platform-billing/platform/allocations', tokenOperator);
    assert.equal(pAllocs.status, 200);
    assert.ok(!pAllocs.text.includes(secretFirstName) && !pAllocs.text.includes(secretLastName) && !pAllocs.text.includes(secretStudentNumber), 'platform/allocations must not leak student PII');
    assert.ok(!pAllocs.text.includes('"student"') && !pAllocs.text.includes('"cardholderName"'), 'platform/allocations must omit student and cardholderName fields');
    assert.ok(!pAllocs.text.includes('"paymentMethod"') && !pAllocs.text.includes('"cardBrand"') && !pAllocs.text.includes('"last4"') && !pAllocs.text.includes('"ownershipType"'), 'platform/allocations must omit paymentMethod card metadata');
    const foundAlloc = pAllocs.json.items.find((i) => i.id === allocA.id);
    assert.ok(foundAlloc && foundAlloc.school?.code === `PBSA-${suffix}`, 'platform/allocations must include school identity');

    const pSusp = await req('GET', '/api/v1/finance/platform-billing/platform/suspense', tokenOperator);
    assert.equal(pSusp.status, 200);
    assert.ok(!pSusp.text.includes(secretFirstName) && !pSusp.text.includes(secretLastName) && !pSusp.text.includes(secretStudentNumber) && !pSusp.text.includes('"student"'), 'platform/suspense must not leak student PII');

    const pSuspSum = await req('GET', '/api/v1/finance/platform-billing/platform/suspense/summary', tokenOperator);
    assert.equal(pSuspSum.status, 200);
    assert.ok(pSuspSum.json.openCount >= 1);

    const pDisp = await req('GET', '/api/v1/finance/platform-billing/platform/disputes', tokenOperator);
    assert.equal(pDisp.status, 200);
    assert.ok(!pDisp.text.includes(secretFirstName) && !pDisp.text.includes(secretLastName) && !pDisp.text.includes(secretStudentNumber) && !pDisp.text.includes('"student"'), 'platform/disputes must not leak student PII');

    const pClaims = await req('GET', '/api/v1/finance/platform-billing/platform/manual-remittance', tokenOperator);
    assert.equal(pClaims.status, 200);
    assert.ok(!pClaims.text.includes(secretFirstName) && !pClaims.text.includes(secretLastName) && !pClaims.text.includes(secretStudentNumber) && !pClaims.text.includes('"student"'), 'platform/manual-remittance must not leak student PII');
    assert.ok(!pClaims.text.includes('"depositorName"') && !pClaims.text.includes('School Bursar'), 'platform/manual-remittance must omit depositorName');
    const foundClaim = pClaims.json.claims.find((c) => c.id === claimA.id);
    assert.ok(foundClaim && foundClaim.school?.code === `PBSA-${suffix}`, 'platform/manual-remittance must preserve school identity');

    // School-scoped workflows preserve legitimate school details for authorized Bursar
    const schoolClaims = await req('GET', `/api/v1/finance/platform-billing/manual-remittance?schoolId=${schoolAId}`, tokenBursarA);
    assert.equal(schoolClaims.status, 200);
    const schoolClaimA = schoolClaims.json.claims.find((c) => c.id === claimA.id);
    assert.equal(schoolClaimA?.depositorName, 'School Bursar');
    assert.equal(schoolClaimA?.assessment?.student?.studentNumber, secretStudentNumber);

    const schoolAllocs = await req('GET', `/api/v1/finance/platform-billing/allocations?schoolId=${schoolAId}`, tokenBursarA);
    assert.equal(schoolAllocs.status, 200);
    const schoolAllocA = schoolAllocs.json.items.find((a) => a.id === allocA.id);
    assert.equal(schoolAllocA?.assessment?.student?.studentNumber, secretStudentNumber);
    assert.equal(schoolAllocA?.paymentMethod?.cardBrand, 'VISA');
    assert.equal(schoolAllocA?.paymentMethod?.last4, '4242');
    assert.equal(schoolAllocA?.paymentMethod?.ownershipType, FinPaymentMethodOwnershipType.SCHOOL_OWNED);

    // 9. Exact DTO validation: legacy wrong payload rejected, corrected Verify/Reject and all 3 Suspense modes succeed with explicit schoolId
    const legacyBadVerify = await req('POST', `/api/v1/finance/platform-billing/manual-remittance/${claimA.id}/verify?schoolId=${schoolAId}`, tokenOperator, {
      bankStatementCreditReference: `BANK-CR-${suffix}`,
      targetAssessmentId: assessmentA.id,
    });
    assert.equal(legacyBadVerify.status, 400, 'Legacy bankStatementCreditReference field must be rejected by ValidationPipe');

    const verifyRes = await req('POST', `/api/v1/finance/platform-billing/manual-remittance/${claimA.id}/verify?schoolId=${schoolAId}`, tokenOperator, {
      verificationEvidence: `BANK-CR-${suffix}`,
      targetAssessmentId: assessmentA.id,
      notes: 'Verified in bank statement',
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.json.claim.status, FinManualRemittanceStatus.ALLOCATED);

    const rejectRes = await req('POST', `/api/v1/finance/platform-billing/manual-remittance/${claimRejectA.id}/reject?schoolId=${schoolAId}`, tokenOperator, {
      rejectionReason: 'Credit not found in bank statement',
    });
    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.json.claim.status, FinManualRemittanceStatus.REJECTED);

    const creditSuspRes = await req('POST', `/api/v1/finance/platform-billing/suspense/${suspenseA.id}/credit?schoolId=${schoolAId}`, tokenOperator, {
      resolutionType: FinSuspenseResolutionType.CREDIT_BALANCE,
      creditAmount: 200,
      creditReference: `CRED-REF-${suffix}`,
      reasonNotes: 'Applied school credit balance',
    });
    assert.equal(creditSuspRes.status, 200);
    assert.equal(creditSuspRes.json.status, FinSuspenseStatus.RESOLVED_CREDIT_APPLIED);

    const refundSuspRes = await req('POST', `/api/v1/finance/platform-billing/suspense/${suspenseRefundA.id}/refund?schoolId=${schoolAId}`, tokenOperator, {
      resolutionType: FinSuspenseResolutionType.REFUND,
      refundAmount: 120,
      refundReference: `REF-BANK-${suffix}`,
      reasonNotes: 'Refunded excess payment',
    });
    assert.equal(refundSuspRes.status, 200);
    assert.equal(refundSuspRes.json.status, FinSuspenseStatus.RESOLVED_REFUNDED);

    const reallocSuspRes = await req('POST', `/api/v1/finance/platform-billing/suspense/${suspenseReallocA.id}/reallocate?schoolId=${schoolAId}`, tokenOperator, {
      resolutionType: FinSuspenseResolutionType.REALLOCATE_ASSESSMENT,
      targetAssessmentId: assessmentB.id,
      reallocateAmount: 150,
      clientReference: `CLI-REALLOC-${suffix}`,
      reasonNotes: 'Reallocated to term assessment B',
    });
    assert.equal(reallocSuspRes.status, 200);
    assert.equal(reallocSuspRes.json.suspenseEntry.status, FinSuspenseStatus.RESOLVED_REALLOCATED);
    assert.equal(reallocSuspRes.json.allocation.assessmentId, assessmentB.id);

    const sweeperRes = await req('POST', '/api/v1/finance/platform-billing/sweeper/run', tokenOperator, {});
    assert.equal(sweeperRes.status, 200);

    // 10. Defensive service-level check: blank/empty schoolId never executes unfiltered Prisma query
    const subledgerSvc = app.get(PlatformFeeAllocationSubledgerService);
    const suspenseSvc = app.get(PlatformFeeSuspenseService);
    const disputeSvc = app.get(PlatformFeeDisputeService);
    const manualSvc = app.get(ManualRemittanceService);
    await assert.rejects(() => subledgerSvc.getSchoolAllocations(''), BadRequestException);
    await assert.rejects(() => suspenseSvc.getSchoolSuspenseEntries('   '), BadRequestException);
    await assert.rejects(() => suspenseSvc.getSchoolSuspenseSummary(''), BadRequestException);
    await assert.rejects(() => disputeSvc.getDisputes(''), BadRequestException);
    await assert.rejects(() => manualSvc.getClaims(''), BadRequestException);

    // 11. Platform Schools Directory: separate enrolledStudentCount vs assessedChildCount, same-tenant separation, zero PII
    const campusB = await db.campus.create({
      data: { tenantId: tenant1Id, schoolId: schoolBId, name: `Campus B ${suffix}`, code: `PBCMPB-${suffix}` },
    });
    const classA = await db.class.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        name: `PB Class A ${suffix}`,
        code: `PBCA-${suffix}`,
      },
    });
    const classB = await db.class.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolBId,
        name: `PB Class B ${suffix}`,
        code: `PBCB-${suffix}`,
      },
    });
    const studentA2 = await db.student.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolAId,
        studentNumber: `PB-STUA2-${suffix}`,
        firstName: 'Withdrawn',
        lastName: 'Student',
        gender: 'FEMALE',
        dateOfBirth: new Date('2012-01-01'),
      },
    });
    const yearB = await db.academicYear.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolBId,
        name: `PB Year B ${suffix}`,
        code: `PBYB-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
      },
    });
    const studentB2 = await db.student.create({
      data: {
        tenantId: tenant1Id,
        schoolId: schoolBId,
        studentNumber: `PB-STUB2-${suffix}`,
        firstName: 'ActiveB',
        lastName: 'Student',
        gender: 'MALE',
        dateOfBirth: new Date('2012-01-01'),
      },
    });
    await db.studentEnrollment.createMany({
      data: [
        {
          tenantId: tenant1Id,
          schoolId: schoolAId,
          campusId: campusA.id,
          studentId: studentA.id,
          classId: classA.id,
          academicYearId: termA.academicYearId,
          status: 'ACTIVE',
        },
        {
          tenantId: tenant1Id,
          schoolId: schoolAId,
          campusId: campusA.id,
          studentId: studentA2.id,
          classId: classA.id,
          academicYearId: termA.academicYearId,
          status: 'WITHDRAWN',
        },
        {
          tenantId: tenant1Id,
          schoolId: schoolBId,
          campusId: campusB.id,
          studentId: studentB2.id,
          classId: classB.id,
          academicYearId: yearB.id,
          status: 'ACTIVE',
        },
      ],
    });

    const dirRes = await req('GET', '/api/v1/finance/platform-billing/platform/schools', tokenOperator);
    assert.equal(dirRes.status, 200);
    const dirSchools = Array.isArray(dirRes.json)
      ? dirRes.json
      : dirRes.json?.schools || dirRes.json?.items || dirRes.json?.data || dirRes.json?.rows || [];
    assert.ok(dirSchools.length > 0, 'Platform schools directory must return schools');
    for (const s of dirSchools.slice(0, 5)) {
      assert.equal(typeof s.enrolledStudentCount, 'number');
      assert.equal(typeof s.assessedChildCount, 'number');
      assert.equal('billableChildCount' in s, false);
      for (const piiKey of ['studentName', 'guardianName', 'firstName', 'lastName', 'email', 'phone', 'depositorName']) {
        assert.equal(piiKey in s, false, `Directory item must not expose ${piiKey}`);
      }
    }
    const schoolAEntry = dirSchools.find((s) => s.schoolId === schoolAId || s.id === schoolAId);
    const schoolBEntry = dirSchools.find((s) => s.schoolId === schoolBId || s.id === schoolBId);
    if (schoolAEntry) {
      assert.equal(schoolAEntry.enrolledStudentCount, 1);
      assert.ok(schoolAEntry.assessedChildCount >= 1);
    }
    if (schoolBEntry) {
      assert.equal(schoolBEntry.enrolledStudentCount, 1);
      assert.equal(schoolBEntry.assessedChildCount, 0);
    }
  } finally {
    await app.close();
    const { maintPrisma } = createTestMaintenanceClient({ expectedDbName: 'schoolos_v2_test' });
    const cleaner = maintPrisma || db;
    const tenantIds = [tenant1Id, tenant2Id];
    await cleaner.finReconciliationException.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.finPlatformFeeDispute.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.finPlatformFeeSuspenseEntry.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.finManualRemittanceClaim.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.finPlatformFeeAllocation.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.finSchoolPaymentMethod.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.finPlatformFeeAssessment.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.studentEnrollment.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.class.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.academicTerm.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.academicYear.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.student.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.campus.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.userSchoolAccess.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.memberRoleAssignment.deleteMany({ where: { membership: { tenantId: { in: tenantIds } } } });
    await cleaner.role.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.tenantMembership.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.school.deleteMany({ where: { tenantId: { in: tenantIds } } });
    await cleaner.tenant.deleteMany({ where: { id: { in: tenantIds } } });
    await cleaner.user.deleteMany({
      where: {
        id: { in: [superAdminId, operatorId, deactivatedAdminId, suspendedAdminId, demotedAdminId, bursarAId] },
      },
    });
    if (maintPrisma) await maintPrisma.$disconnect();
    await db.$disconnect();
  }
});
