/**
 * SchoolOS v2 — Finance Vertical Stage 2 Phase 2D.4
 * Comprehensive Financial-Integrity Audit & Acceptance Test Suite
 *
 * Dedicated Test Port: 3042
 * Target Database: schoolos_v2_test
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const { spawn } = require('child_process');
const path = require('path');
const {
  PrismaClient,
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinInvoiceStatus,
  FinRefundStatus,
  FinCreditNoteStatus,
  FinJournalSourceType,
  FinAccountingPeriodStatus,
  FinAccountCategory,
  FinNormalBalance,
  FinFeeCategory,
  StudentStatus,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3042;
const API_BASE = `http://localhost:${TEST_PORT}`;
const TEST_DB_URL = process.env.DATABASE_URL || 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test?schema=public';
const JWT_SECRET = 'schoolos-v2-local-dev-secret-key-32charsmin!';

const prisma = new PrismaClient({
  datasources: {
    db: { url: TEST_DB_URL },
  },
});

function createTestToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = { ...payload, iat: now, exp: now + 3600 };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signature = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

function makeRequest(method, urlPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, API_BASE);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
      },
    };

    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          const parsed = data ? JSON.parse(data) : {};
          resolve({ status: res.statusCode, headers: res.headers, data: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, headers: res.headers, raw: data });
        }
      });
    });

    req.on('error', reject);

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

async function runAudit() {
  console.log('=== STARTING FINANCE STAGE 2 PHASE 2D.4 FINANCIAL-INTEGRITY AUDIT SUITE ===\n');

  // Verify database identity
  const dbCheck = await prisma.$queryRaw`SELECT current_database() as db_name`;
  const activeDb = dbCheck[0].db_name;
  if (activeDb !== 'schoolos_v2_test') {
    throw new Error(`CRITICAL GUARDRAIL: Expected target database schoolos_v2_test, found: ${activeDb}`);
  }
  console.log(`[SAFETY CHECK] Target Test Database: ${activeDb}\n`);

  let serverProcess = null;

  async function startServer() {
    console.log(`[SETUP] Spawning test API server on port ${TEST_PORT} against schoolos_v2_test...`);
    const apiDist = path.resolve(__dirname, '../dist/main.js');
    serverProcess = spawn('node', [apiDist], {
      env: {
        ...process.env,
        PORT: String(TEST_PORT),
        DATABASE_URL: TEST_DB_URL,
        JWT_SECRET,
        NODE_ENV: 'test',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    serverProcess.stdout.on('data', (d) => {
      const msg = d.toString();
      if (msg.includes('Listening on') || msg.includes('Nest application successfully started')) {
        console.log('[API STDOUT]', msg.trim());
      }
    });

    serverProcess.stderr.on('data', (d) => {
      const msg = d.toString();
      if (!msg.includes('ExperimentalWarning')) {
        console.error('[API STDERR]', msg);
      }
    });

    let ready = false;
    for (let i = 0; i < 60; i++) {
      try {
        const res = await makeRequest('GET', '/api/v1/health');
        if (res.status === 200) {
          ready = true;
          break;
        }
      } catch (e) {
        // wait
      }
      await new Promise((r) => setTimeout(r, 500));
    }

    if (!ready) {
      throw new Error(`Test server failed to start within timeout on port ${TEST_PORT}`);
    }
    console.log(`[SETUP] Test API server ready on port ${TEST_PORT}.\n`);
  }

  try {
    await startServer();

    const suffix = Date.now().toString().slice(-6);

    // 1. Provision Test Hierarchy
    const tenantA = await prisma.tenant.create({
      data: {
        name: `Audit Tenant ${suffix}`,
        slug: `audit-tenant-${suffix}`,
      },
    });

    const schoolA = await prisma.school.create({
      data: {
        tenantId: tenantA.id,
        name: `Audit High School ${suffix}`,
        code: `AHS_${suffix}`,
      },
    });

    const campusA1 = await prisma.campus.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `Campus Main ${suffix}`,
        code: `CM_${suffix}`,
      },
    });

    const campusA2 = await prisma.campus.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `Campus Annex ${suffix}`,
        code: `CA_${suffix}`,
      },
    });

    // Foreign Tenant B
    const tenantB = await prisma.tenant.create({
      data: {
        name: `Foreign Tenant ${suffix}`,
        slug: `foreign-tenant-${suffix}`,
      },
    });

    const schoolB = await prisma.school.create({
      data: {
        tenantId: tenantB.id,
        name: `Foreign School ${suffix}`,
        code: `FS_${suffix}`,
      },
    });

    // Academic Structure
    const currentYear = new Date().getFullYear();
    const academicYearA = await prisma.academicYear.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `${currentYear}/${currentYear + 1} Academic Year`,
        code: `AY-AUD-${suffix}`,
        startDate: new Date(`${currentYear}-09-01`),
        endDate: new Date(`${currentYear + 1}-07-31`),
        isCurrent: true,
      },
    });

    const academicTermA = await prisma.academicTerm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYearA.id,
        name: 'First Term',
        code: `T1-AUD-${suffix}`,
        startDate: new Date(`${currentYear}-09-01`),
        endDate: new Date(`${currentYear}-12-15`),
        isCurrent: true,
      },
    });

    const periodA = await prisma.finAccountingPeriod.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYearA.id,
        name: `FY ${currentYear} Audit`,
        startDate: new Date(`${currentYear}-01-01`),
        endDate: new Date(`${currentYear}-12-31`),
        status: FinAccountingPeriodStatus.OPEN,
      },
    });

    // Chart of Accounts
    const acctBank = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '1010',
        name: 'First Bank Operating Account',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
        isSystem: true,
      },
    });

    const acctCash = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '1020',
        name: 'Bursary Cash Till',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
        isSystem: true,
      },
    });

    const acctAR = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '1200',
        name: 'Accounts Receivable (Students)',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
        isSystem: true,
      },
    });

    const acctUnapplied = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '2020',
        name: 'Unapplied Payments Clearing',
        category: FinAccountCategory.LIABILITY,
        normalBalance: FinNormalBalance.CREDIT,
        isSystem: true,
      },
    });

    const acctRevenue = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '4010',
        name: 'Tuition Fee Revenue',
        category: FinAccountCategory.REVENUE,
        normalBalance: FinNormalBalance.CREDIT,
        isSystem: true,
      },
    });

    // Student
    const student1 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentNumber: `STU-AUD-${suffix}-01`,
        firstName: 'Zainab',
        lastName: 'Ahmed',
        dateOfBirth: new Date('2012-05-14'),
        gender: 'FEMALE',
        status: StudentStatus.ACTIVE,
      },
    });

    // Roles & Users
    let bursarRole = await prisma.role.findFirst({ where: { code: 'BURSAR' } });
    if (!bursarRole) {
      bursarRole = await prisma.role.create({ data: { code: 'BURSAR', name: 'Bursar', isSystem: true } });
    }
    let teacherRole = await prisma.role.findFirst({ where: { code: 'TEACHER' } });
    if (!teacherRole) {
      teacherRole = await prisma.role.create({ data: { code: 'TEACHER', name: 'Teacher', isSystem: true } });
    }

    const bursarUser = await prisma.user.create({
      data: { email: `bursar_${suffix}@audit.test`, passwordHash: 'hash', firstName: 'Auditor', lastName: 'Bursar' },
    });
    const bursarMember = await prisma.tenantMembership.create({ data: { tenantId: tenantA.id, userId: bursarUser.id } });
    await prisma.memberRoleAssignment.create({ data: { membershipId: bursarMember.id, roleId: bursarRole.id } });
    await prisma.userSchoolAccess.create({ data: { tenantId: tenantA.id, schoolId: schoolA.id, userId: bursarUser.id } });

    const campusBursarUser = await prisma.user.create({
      data: { email: `cbursar_${suffix}@audit.test`, passwordHash: 'hash', firstName: 'Campus', lastName: 'Bursar' },
    });
    const campusBursarMember = await prisma.tenantMembership.create({ data: { tenantId: tenantA.id, userId: campusBursarUser.id } });
    await prisma.memberRoleAssignment.create({ data: { membershipId: campusBursarMember.id, roleId: bursarRole.id } });
    await prisma.userSchoolAccess.create({ data: { tenantId: tenantA.id, schoolId: schoolA.id, campusId: campusA2.id, userId: campusBursarUser.id } });

    const teacherUser = await prisma.user.create({
      data: { email: `teacher_${suffix}@audit.test`, passwordHash: 'hash', firstName: 'John', lastName: 'Teacher' },
    });
    const teacherMember = await prisma.tenantMembership.create({ data: { tenantId: tenantA.id, userId: teacherUser.id } });
    await prisma.memberRoleAssignment.create({ data: { membershipId: teacherMember.id, roleId: teacherRole.id } });
    await prisma.userSchoolAccess.create({ data: { tenantId: tenantA.id, schoolId: schoolA.id, userId: teacherUser.id } });

    const foreignBursarUser = await prisma.user.create({
      data: { email: `fbursar_${suffix}@audit.test`, passwordHash: 'hash', firstName: 'Foreign', lastName: 'Bursar' },
    });
    const foreignBursarMember = await prisma.tenantMembership.create({ data: { tenantId: tenantB.id, userId: foreignBursarUser.id } });
    await prisma.memberRoleAssignment.create({ data: { membershipId: foreignBursarMember.id, roleId: bursarRole.id } });
    await prisma.userSchoolAccess.create({ data: { tenantId: tenantB.id, schoolId: schoolB.id, userId: foreignBursarUser.id } });

    const bursarToken = createTestToken({ sub: bursarUser.id, email: bursarUser.email });
    const campusBursarToken = createTestToken({ sub: campusBursarUser.id, email: campusBursarUser.email });
    const teacherToken = createTestToken({ sub: teacherUser.id, email: teacherUser.email });
    const foreignToken = createTestToken({ sub: foreignBursarUser.id, email: foreignBursarUser.email });

    console.log('[SETUP] Test environment hierarchy and users ready.\n');

    let passedTests = 0;
    const totalAuditTests = 21;

    // =======================================================================================================
    // PART 1: PAYMENT CONSERVATION FOR EVERY REFUND PATH
    // =======================================================================================================

    // Scenario 1: Partial refund of unapplied payment
    console.log('--- AUDIT 01: Partial refund of an unapplied payment ---');
    const pmt1 = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student1.id,
        paymentNumber: `PMT-${suffix}-UNAPP-1`,
        channel: FinPaymentChannel.BANK_TRANSFER,
        depositedAccountId: acctBank.id,
        payerName: 'Alhaji Ahmed',
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 50000.0,
        allocatedAmount: 0.0,
        unallocatedAmount: 50000.0,
        refundedAmount: 0.0,
        receivedById: bursarUser.id,
        confirmedAt: new Date(),
      },
    });

    const rfd1Req = await makeRequest('POST', '/api/v1/finance/refunds', {
      schoolId: schoolA.id,
      paymentId: pmt1.id,
      amount: 15000.0,
      reason: 'Partial unapplied refund claim',
    }, bursarToken);
    assert.strictEqual(rfd1Req.status, 201);
    const rfd1Id = rfd1Req.data.data.id;

    await makeRequest('POST', `/api/v1/finance/refunds/${rfd1Id}/approve`, {}, bursarToken);
    const rfd1Dis = await makeRequest('POST', `/api/v1/finance/refunds/${rfd1Id}/disburse`, {
      disbursementChannel: 'BANK_TRANSFER',
      disbursementReference: `REF-TRF-${suffix}-01`,
    }, bursarToken);
    assert.strictEqual(rfd1Dis.status, 200);

    const pmt1After = await prisma.finPayment.findUnique({ where: { id: pmt1.id } });
    assert.strictEqual(Number(pmt1After.unallocatedAmount), 35000.0);
    assert.strictEqual(Number(pmt1After.refundedAmount), 15000.0);
    assert.strictEqual(
      Number(pmt1After.amount),
      Number(pmt1After.allocatedAmount) + Number(pmt1After.unallocatedAmount) + Number(pmt1After.refundedAmount),
      'Conservation equation violated in partial unapplied refund'
    );
    passedTests++;
    console.log('[PASS] AUDIT 01: Partial unapplied refund successfully disbursed; 50k = 0k alloc + 35k unalloc + 15k ref.\n');

    // Scenario 2: Full refund of an unapplied payment (remaining 35k)
    console.log('--- AUDIT 02: Full refund of remaining unapplied payment ---');
    const rfd2Req = await makeRequest('POST', '/api/v1/finance/refunds', {
      schoolId: schoolA.id,
      paymentId: pmt1.id,
      amount: 35000.0,
      reason: 'Full remaining unapplied refund claim',
    }, bursarToken);
    assert.strictEqual(rfd2Req.status, 201);
    const rfd2Id = rfd2Req.data.data.id;

    await makeRequest('POST', `/api/v1/finance/refunds/${rfd2Id}/approve`, {}, bursarToken);
    const rfd2Dis = await makeRequest('POST', `/api/v1/finance/refunds/${rfd2Id}/disburse`, {
      disbursementChannel: 'BANK_TRANSFER',
      disbursementReference: `REF-TRF-${suffix}-02`,
    }, bursarToken);
    assert.strictEqual(rfd2Dis.status, 200);

    const pmt1Final = await prisma.finPayment.findUnique({ where: { id: pmt1.id } });
    assert.strictEqual(Number(pmt1Final.unallocatedAmount), 0.0);
    assert.strictEqual(Number(pmt1Final.refundedAmount), 50000.0);
    assert.strictEqual(
      Number(pmt1Final.amount),
      Number(pmt1Final.allocatedAmount) + Number(pmt1Final.unallocatedAmount) + Number(pmt1Final.refundedAmount),
      'Conservation equation violated in full unapplied refund'
    );
    passedTests++;
    console.log('[PASS] AUDIT 02: Full unapplied refund completed; 50k = 0k alloc + 0k unalloc + 50k ref.\n');

    // Scenario 3: Partial refund of an allocated payment
    console.log('--- AUDIT 03: Partial refund of an allocated payment ---');
    const invA = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-AUD-A-${suffix}`,
        status: FinInvoiceStatus.DRAFT,
        issueDate: new Date(),
        dueDate: new Date(Date.now() + 86400000 * 30),
        currency: 'NGN',
        subtotalAmount: 100000.0,
        discountAmount: 0,
        totalAmount: 100000.0,
        paidAmount: 0.0,
        balanceRemaining: 100000.0,
        createdById: bursarUser.id,
        items: {
          create: [{
            category: FinFeeCategory.TUITION,
            name: 'Tuition Fee Term 1',
            revenueAccountId: acctRevenue.id,
            revenueAccountCode: '4010',
            quantity: 1,
            unitAmount: 100000.0,
            subtotalAmount: 100000.0,
          }],
        },
      },
    });

    const pmtAlloc = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student1.id,
        paymentNumber: `PMT-${suffix}-ALLOC-1`,
        channel: FinPaymentChannel.BANK_TRANSFER,
        depositedAccountId: acctBank.id,
        payerName: 'Alhaji Ahmed',
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 100000.0,
        allocatedAmount: 60000.0,
        unallocatedAmount: 40000.0,
        refundedAmount: 0.0,
        receivedById: bursarUser.id,
        confirmedAt: new Date(),
      },
    });

    await prisma.finPaymentAllocation.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        paymentId: pmtAlloc.id,
        invoiceId: invA.id,
        allocatedAmount: 60000.0,
        allocatedById: bursarUser.id,
      },
    });

    await prisma.finInvoice.update({
      where: { id: invA.id },
      data: { status: FinInvoiceStatus.PARTIALLY_PAID, paidAmount: 60000.0, balanceRemaining: 40000.0 },
    });

    const rfd3Req = await makeRequest('POST', '/api/v1/finance/refunds', {
      schoolId: schoolA.id,
      paymentId: pmtAlloc.id,
      invoiceId: invA.id,
      amount: 25000.0,
      reason: 'Partial tuition concession refund',
    }, bursarToken);
    assert.strictEqual(rfd3Req.status, 201);
    const rfd3Id = rfd3Req.data.data.id;

    await makeRequest('POST', `/api/v1/finance/refunds/${rfd3Id}/approve`, {}, bursarToken);
    const rfd3Dis = await makeRequest('POST', `/api/v1/finance/refunds/${rfd3Id}/disburse`, {
      disbursementChannel: 'BANK_TRANSFER',
      disbursementReference: `REF-TRF-${suffix}-03`,
    }, bursarToken);
    assert.strictEqual(rfd3Dis.status, 200);

    const pmtAllocAfter = await prisma.finPayment.findUnique({ where: { id: pmtAlloc.id } });
    assert.strictEqual(Number(pmtAllocAfter.allocatedAmount), 35000.0);
    assert.strictEqual(Number(pmtAllocAfter.unallocatedAmount), 40000.0);
    assert.strictEqual(Number(pmtAllocAfter.refundedAmount), 25000.0);
    assert.strictEqual(
      Number(pmtAllocAfter.amount),
      Number(pmtAllocAfter.allocatedAmount) + Number(pmtAllocAfter.unallocatedAmount) + Number(pmtAllocAfter.refundedAmount),
      'Conservation equation violated in partial allocated refund'
    );

    const invAAfter = await prisma.finInvoice.findUnique({ where: { id: invA.id } });
    assert.strictEqual(Number(invAAfter.paidAmount), 35000.0);
    assert.strictEqual(Number(invAAfter.balanceRemaining), 65000.0);
    assert.strictEqual(
      Number(invAAfter.balanceRemaining),
      Number(invAAfter.totalAmount) - Number(invAAfter.paidAmount),
      'chk_fin_invoice_balance violated after allocated refund'
    );
    passedTests++;
    console.log('[PASS] AUDIT 03: Partial allocated refund disbursed; invoice paidAmount restored to 35k, balance to 65k.\n');

    // Scenario 4: Full refund of remaining allocated payment (35k)
    console.log('--- AUDIT 04: Full refund of remaining allocated payment ---');
    const rfd4Req = await makeRequest('POST', '/api/v1/finance/refunds', {
      schoolId: schoolA.id,
      paymentId: pmtAlloc.id,
      invoiceId: invA.id,
      amount: 35000.0,
      reason: 'Full remaining allocated refund claim',
    }, bursarToken);
    assert.strictEqual(rfd4Req.status, 201);
    const rfd4Id = rfd4Req.data.data.id;

    await makeRequest('POST', `/api/v1/finance/refunds/${rfd4Id}/approve`, {}, bursarToken);
    const rfd4Dis = await makeRequest('POST', `/api/v1/finance/refunds/${rfd4Id}/disburse`, {
      disbursementChannel: 'BANK_TRANSFER',
      disbursementReference: `REF-TRF-${suffix}-04`,
    }, bursarToken);
    assert.strictEqual(rfd4Dis.status, 200);

    const pmtAllocFull = await prisma.finPayment.findUnique({ where: { id: pmtAlloc.id } });
    assert.strictEqual(Number(pmtAllocFull.allocatedAmount), 0.0);
    assert.strictEqual(Number(pmtAllocFull.unallocatedAmount), 40000.0);
    assert.strictEqual(Number(pmtAllocFull.refundedAmount), 60000.0);
    assert.strictEqual(
      Number(pmtAllocFull.amount),
      Number(pmtAllocFull.allocatedAmount) + Number(pmtAllocFull.unallocatedAmount) + Number(pmtAllocFull.refundedAmount)
    );

    const invAFull = await prisma.finInvoice.findUnique({ where: { id: invA.id } });
    assert.strictEqual(Number(invAFull.paidAmount), 0.0);
    assert.strictEqual(Number(invAFull.balanceRemaining), 100000.0);
    assert.strictEqual(invAFull.status, FinInvoiceStatus.ISSUED);
    passedTests++;
    console.log('[PASS] AUDIT 04: Full allocated refund completed; invoice fully reopened to 100k balance and ISSUED status.\n');

    // Scenario 5: Multiple invoice allocations refund
    console.log('--- AUDIT 05: Refund across multiple invoice allocations ---');
    const invB = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-AUD-B-${suffix}`,
        status: FinInvoiceStatus.DRAFT,
        issueDate: new Date(),
        dueDate: new Date(Date.now() + 86400000 * 30),
        currency: 'NGN',
        subtotalAmount: 50000.0,
        discountAmount: 0,
        totalAmount: 50000.0,
        paidAmount: 0.0,
        balanceRemaining: 50000.0,
        createdById: bursarUser.id,
        items: {
          create: [{
            category: FinFeeCategory.TUITION,
            name: 'Books and Uniform',
            revenueAccountId: acctRevenue.id,
            revenueAccountCode: '4010',
            quantity: 1,
            unitAmount: 50000.0,
            subtotalAmount: 50000.0,
          }],
        },
      },
    });

    // Re-allocate 40k from pmtAlloc to invB
    await prisma.finPaymentAllocation.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        paymentId: pmtAlloc.id,
        invoiceId: invB.id,
        allocatedAmount: 40000.0,
        allocatedById: bursarUser.id,
      },
    });

    await prisma.finInvoice.update({
      where: { id: invB.id },
      data: { status: FinInvoiceStatus.PARTIALLY_PAID, paidAmount: 40000.0, balanceRemaining: 10000.0 },
    });

    await prisma.finPayment.update({
      where: { id: pmtAlloc.id },
      data: { allocatedAmount: 40000.0, unallocatedAmount: 0.0 },
    });

    // Refund 15,000 against invB
    const rfd5Req = await makeRequest('POST', '/api/v1/finance/refunds', {
      schoolId: schoolA.id,
      paymentId: pmtAlloc.id,
      invoiceId: invB.id,
      amount: 15000.0,
      reason: 'Books fee partial rebate',
    }, bursarToken);
    assert.strictEqual(rfd5Req.status, 201);
    const rfd5Id = rfd5Req.data.data.id;

    await makeRequest('POST', `/api/v1/finance/refunds/${rfd5Id}/approve`, {}, bursarToken);
    await makeRequest('POST', `/api/v1/finance/refunds/${rfd5Id}/disburse`, {
      disbursementChannel: 'BANK_TRANSFER',
      disbursementReference: `REF-TRF-${suffix}-05`,
    }, bursarToken);

    const pmtAllocMulti = await prisma.finPayment.findUnique({ where: { id: pmtAlloc.id } });
    assert.strictEqual(Number(pmtAllocMulti.allocatedAmount), 25000.0);
    assert.strictEqual(Number(pmtAllocMulti.refundedAmount), 75000.0);
    assert.strictEqual(Number(pmtAllocMulti.unallocatedAmount), 0.0);
    assert.strictEqual(
      Number(pmtAllocMulti.amount),
      Number(pmtAllocMulti.allocatedAmount) + Number(pmtAllocMulti.unallocatedAmount) + Number(pmtAllocMulti.refundedAmount)
    );

    const invBAfter = await prisma.finInvoice.findUnique({ where: { id: invB.id } });
    assert.strictEqual(Number(invBAfter.paidAmount), 25000.0);
    assert.strictEqual(Number(invBAfter.balanceRemaining), 25000.0);
    passedTests++;
    console.log('[PASS] AUDIT 05: Multi-allocation refund correctly partitioned across invoices and payment balances.\n');

    // Scenario 6: Rejected refund preserves balances
    console.log('--- AUDIT 06: Rejected refund records reason and preserves financial balances ---');
    const rfd6Req = await makeRequest('POST', '/api/v1/finance/refunds', {
      schoolId: schoolA.id,
      paymentId: pmtAlloc.id,
      invoiceId: invB.id,
      amount: 10000.0,
      reason: 'Fraudulent refund claim attempt',
    }, bursarToken);
    assert.strictEqual(rfd6Req.status, 201);
    const rfd6Id = rfd6Req.data.data.id;

    const rfd6Rej = await makeRequest('POST', `/api/v1/finance/refunds/${rfd6Id}/reject`, {
      rejectionReason: 'Parent did not provide valid receipt voucher #ERR-09',
    }, bursarToken);
    assert.strictEqual(rfd6Rej.status, 200);
    assert.strictEqual(rfd6Rej.data.data.status, FinRefundStatus.REJECTED);
    assert.strictEqual(rfd6Rej.data.data.rejectionReason, 'Parent did not provide valid receipt voucher #ERR-09');

    // Payment and Invoice untouched
    const pmtAllocRej = await prisma.finPayment.findUnique({ where: { id: pmtAlloc.id } });
    assert.strictEqual(Number(pmtAllocRej.allocatedAmount), 25000.0);
    assert.strictEqual(Number(pmtAllocRej.refundedAmount), 75000.0);

    const invBRej = await prisma.finInvoice.findUnique({ where: { id: invB.id } });
    assert.strictEqual(Number(invBRej.paidAmount), 25000.0);
    assert.strictEqual(Number(invBRej.balanceRemaining), 25000.0);
    passedTests++;
    console.log('[PASS] AUDIT 06: Rejected refund audited with mandatory reason; financial facts untouched.\n');

    // Scenario 7: Failed refund after disbursement initiation with compensating reversal
    console.log('--- AUDIT 07: Failed refund recovery with compensating reversal ---');
    const rfd7Req = await makeRequest('POST', '/api/v1/finance/refunds', {
      schoolId: schoolA.id,
      paymentId: pmtAlloc.id,
      invoiceId: invB.id,
      amount: 10000.0,
      reason: 'Bank transfer refund will fail',
    }, bursarToken);
    assert.strictEqual(rfd7Req.status, 201);
    const rfd7Id = rfd7Req.data.data.id;

    await makeRequest('POST', `/api/v1/finance/refunds/${rfd7Id}/approve`, {}, bursarToken);
    const rfd7Dis = await makeRequest('POST', `/api/v1/finance/refunds/${rfd7Id}/disburse`, {
      disbursementChannel: 'BANK_TRANSFER',
      disbursementReference: `REF-FAIL-${suffix}`,
    }, bursarToken);
    assert.strictEqual(rfd7Dis.status, 200);
    const origJournalId = rfd7Dis.data.data.journalEntryId;

    // Fail the refund (Bank NIP transmission failure)
    const rfd7Fail = await makeRequest('POST', `/api/v1/finance/refunds/${rfd7Id}/fail`, {
      notes: 'NIP session timeout; beneficiary account closed',
    }, bursarToken);
    assert.strictEqual(rfd7Fail.status, 200);
    assert.strictEqual(rfd7Fail.data.data.status, FinRefundStatus.FAILED);

    // Assert balances were reversed and restored
    const pmtAllocFail = await prisma.finPayment.findUnique({ where: { id: pmtAlloc.id } });
    assert.strictEqual(Number(pmtAllocFail.allocatedAmount), 25000.0, 'Payment allocated amount not restored');
    assert.strictEqual(Number(pmtAllocFail.refundedAmount), 75000.0, 'Payment refunded amount not restored');

    const invBFail = await prisma.finInvoice.findUnique({ where: { id: invB.id } });
    assert.strictEqual(Number(invBFail.paidAmount), 25000.0, 'Invoice paid amount not restored');
    assert.strictEqual(Number(invBFail.balanceRemaining), 25000.0, 'Invoice balance remaining not restored');

    // Verify compensating reversal journal
    const origJournal = await prisma.finJournalEntry.findUnique({ where: { id: origJournalId } });
    assert.strictEqual(origJournal.isReversed, true, 'Original journal should be marked reversed');
    const reversalJournal = await prisma.finJournalEntry.findFirst({
      where: {
        reversalOfEntryId: origJournalId,
        isPosted: true,
      },
    });
    assert.ok(reversalJournal, 'Compensating reversal journal entry should exist and reference original');
    passedTests++;
    console.log('[PASS] AUDIT 07: Failed refund recovery successfully restored balances and posted compensating reversal.\n');

    // Scenario 8: Duplicate submission, repeated approval, repeated disbursement, repeated failure
    console.log('--- AUDIT 08: Duplicate submissions & repeated lifecycle operations rejected ---');
    // Repeated approve on already approved/disbursed/failed refund
    const dupApprove = await makeRequest('POST', `/api/v1/finance/refunds/${rfd1Id}/approve`, {}, bursarToken);
    assert.strictEqual(dupApprove.status, 400, 'Expected 400 Bad Request on approving non-REQUESTED refund');

    // Repeated disbursement on already disbursed refund
    const dupDisburse = await makeRequest('POST', `/api/v1/finance/refunds/${rfd1Id}/disburse`, {
      disbursementChannel: 'BANK_TRANSFER',
      disbursementReference: 'DUP-REF',
    }, bursarToken);
    assert.strictEqual(dupDisburse.status, 400, 'Expected 400 Bad Request on disbursing non-APPROVED refund');

    // Repeated failure on already failed refund
    const dupFail = await makeRequest('POST', `/api/v1/finance/refunds/${rfd7Id}/fail`, {
      notes: 'Repeated fail attempt',
    }, bursarToken);
    assert.strictEqual(dupFail.status, 400, 'Expected 400 Bad Request on failing already FAILED refund');
    passedTests++;
    console.log('[PASS] AUDIT 08: State-machine guards reject repeated approvals, disbursements, and failures.\n');

    // Scenario 9: Concurrent refund requests against the same payment
    console.log('--- AUDIT 09: Concurrent refund requests against same payment row ---');
    const pmtConc = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student1.id,
        paymentNumber: `PMT-${suffix}-CONC`,
        channel: FinPaymentChannel.CASH,
        depositedAccountId: acctCash.id,
        payerName: 'Alhaji Ahmed',
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        amount: 40000.0,
        allocatedAmount: 0.0,
        unallocatedAmount: 40000.0,
        refundedAmount: 0.0,
        receivedById: bursarUser.id,
        confirmedAt: new Date(),
      },
    });

    // Fire 2 concurrent refund requests for 30,000 each (Total 60k > 40k payment)
    const [concRes1, concRes2] = await Promise.all([
      makeRequest('POST', '/api/v1/finance/refunds', {
        schoolId: schoolA.id,
        paymentId: pmtConc.id,
        amount: 30000.0,
        reason: 'Concurrent claim 1',
      }, bursarToken),
      makeRequest('POST', '/api/v1/finance/refunds', {
        schoolId: schoolA.id,
        paymentId: pmtConc.id,
        amount: 30000.0,
        reason: 'Concurrent claim 2',
      }, bursarToken),
    ]);

    // Exactly one must succeed (201) and one must be rejected (400)
    const statuses = [concRes1.status, concRes2.status].sort();
    assert.deepStrictEqual(statuses, [201, 400], `Expected [201, 400] on concurrent refund over-allocation, got ${JSON.stringify(statuses)}`);
    passedTests++;
    console.log('[PASS] AUDIT 09: Concurrency-safe payment locking serializes requests; exactly one succeeded and one rejected.\n');

    // Scenario 10: Refund ceiling protection
    console.log('--- AUDIT 10: Refund ceiling strictly enforces net available balances ---');
    const overRefundRes = await makeRequest('POST', '/api/v1/finance/refunds', {
      schoolId: schoolA.id,
      paymentId: pmtConc.id,
      amount: 25000.0, // Remaining unreserved is 10,000
      reason: 'Excessive refund claim',
    }, bursarToken);
    assert.strictEqual(overRefundRes.status, 400);
    assert.match(overRefundRes.data.message, /exceeds available unallocated credit/i);
    passedTests++;
    console.log('[PASS] AUDIT 10: Active reservation ceiling blocks excessive refund requests.\n');

    // =======================================================================================================
    // PART 2: CREDIT NOTE FINANCIAL CORRECTNESS & FULLY PAID INVOICE BEHAVIOR
    // =======================================================================================================

    // Scenario 11: Credit note against unpaid invoice
    console.log('--- AUDIT 11: Credit note against unpaid invoice ---');
    const invUnpaid = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-AUD-UNPAID-${suffix}`,
        status: FinInvoiceStatus.DRAFT,
        issueDate: new Date(),
        dueDate: new Date(Date.now() + 86400000 * 30),
        currency: 'NGN',
        subtotalAmount: 80000.0,
        discountAmount: 0,
        totalAmount: 80000.0,
        paidAmount: 0.0,
        balanceRemaining: 80000.0,
        createdById: bursarUser.id,
        items: {
          create: [{
            category: FinFeeCategory.TUITION,
            name: 'Tuition Fee Unpaid',
            revenueAccountId: acctRevenue.id,
            revenueAccountCode: '4010',
            quantity: 1,
            unitAmount: 80000.0,
            subtotalAmount: 80000.0,
          }],
        },
      },
    });
    await prisma.finInvoice.update({
      where: { id: invUnpaid.id },
      data: { status: FinInvoiceStatus.ISSUED },
    });

    const crn1Res = await makeRequest('POST', '/api/v1/finance/credit-notes', {
      schoolId: schoolA.id,
      campusId: campusA1.id,
      invoiceId: invUnpaid.id,
      amount: 20000.0,
      reason: 'Hardship bursary rebate granted by board',
    }, bursarToken);
    assert.strictEqual(crn1Res.status, 201);
    assert.ok(crn1Res.data.data.creditNoteNumber.startsWith('CRN-'));

    const invUnpaidAfter = await prisma.finInvoice.findUnique({ where: { id: invUnpaid.id } });
    assert.strictEqual(Number(invUnpaidAfter.totalAmount), 60000.0);
    assert.strictEqual(Number(invUnpaidAfter.balanceRemaining), 60000.0);
    assert.strictEqual(Number(invUnpaidAfter.paidAmount), 0.0);

    // Verify GL: Debit 4010 Revenue, Credit 1200 AR
    const crn1Journal = await prisma.finJournalEntry.findUnique({
      where: { id: crn1Res.data.data.journalEntryId },
      include: { lines: { include: { account: true } } },
    });
    const crn1Debit = crn1Journal.lines.find((l) => Number(l.debit) > 0);
    const crn1Credit = crn1Journal.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(crn1Debit.account.code, '4010', 'Expected debit to 4010 Tuition Revenue');
    assert.strictEqual(crn1Credit.account.code, '1200', 'Expected credit to 1200 AR');
    passedTests++;
    console.log('[PASS] AUDIT 11: Credit note on unpaid invoice issued, total & balance reduced by 20k, GL posted.\n');

    // Scenario 12: Credit note against partially paid invoice
    console.log('--- AUDIT 12: Credit note against partially paid invoice ---');
    const invPart = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-AUD-PART-${suffix}`,
        status: FinInvoiceStatus.DRAFT,
        issueDate: new Date(),
        dueDate: new Date(Date.now() + 86400000 * 30),
        currency: 'NGN',
        subtotalAmount: 100000.0,
        discountAmount: 0,
        totalAmount: 100000.0,
        paidAmount: 0.0,
        balanceRemaining: 100000.0,
        createdById: bursarUser.id,
        items: {
          create: [{
            category: FinFeeCategory.TUITION,
            name: 'Tuition Fee Partially Paid',
            revenueAccountId: acctRevenue.id,
            revenueAccountCode: '4010',
            quantity: 1,
            unitAmount: 100000.0,
            subtotalAmount: 100000.0,
          }],
        },
      },
    });
    await prisma.finInvoice.update({
      where: { id: invPart.id },
      data: { status: FinInvoiceStatus.PARTIALLY_PAID, paidAmount: 40000.0, balanceRemaining: 60000.0 },
    });

    const crn2Res = await makeRequest('POST', '/api/v1/finance/credit-notes', {
      schoolId: schoolA.id,
      campusId: campusA1.id,
      invoiceId: invPart.id,
      amount: 25000.0,
      reason: 'Academic excellence partial fee rebate',
    }, bursarToken);
    assert.strictEqual(crn2Res.status, 201);

    const invPartAfter = await prisma.finInvoice.findUnique({ where: { id: invPart.id } });
    assert.strictEqual(Number(invPartAfter.totalAmount), 75000.0);
    assert.strictEqual(Number(invPartAfter.paidAmount), 40000.0);
    assert.strictEqual(Number(invPartAfter.balanceRemaining), 35000.0);
    assert.strictEqual(
      Number(invPartAfter.balanceRemaining),
      Number(invPartAfter.totalAmount) - Number(invPartAfter.paidAmount),
      'chk_fin_invoice_balance holds on partially paid invoice credit note'
    );
    passedTests++;
    console.log('[PASS] AUDIT 12: Credit note on partially paid invoice issued; 75k total - 40k paid = 35k balance.\n');

    // Scenario 13: The Fully Paid Invoice Case (Owner Audit Requirement)
    console.log('--- AUDIT 13: Fully Paid Invoice Case (₦100,000 paid in full, credit note of ₦20,000 requested) ---');
    const invFullPaid = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-AUD-FULLPAID-${suffix}`,
        status: FinInvoiceStatus.DRAFT,
        issueDate: new Date(),
        dueDate: new Date(Date.now() + 86400000 * 30),
        currency: 'NGN',
        subtotalAmount: 100000.0,
        discountAmount: 0,
        totalAmount: 100000.0,
        paidAmount: 0.0,
        balanceRemaining: 100000.0,
        createdById: bursarUser.id,
        items: {
          create: [{
            category: FinFeeCategory.TUITION,
            name: 'Tuition Fee Fully Paid',
            revenueAccountId: acctRevenue.id,
            revenueAccountCode: '4010',
            quantity: 1,
            unitAmount: 100000.0,
            subtotalAmount: 100000.0,
          }],
        },
      },
    });
    await prisma.finInvoice.update({
      where: { id: invFullPaid.id },
      data: { status: FinInvoiceStatus.PAID, paidAmount: 100000.0, balanceRemaining: 0.0 },
    });

    const crnFullRes = await makeRequest('POST', '/api/v1/finance/credit-notes', {
      schoolId: schoolA.id,
      campusId: campusA1.id,
      invoiceId: invFullPaid.id,
      amount: 20000.0,
      reason: 'Late rebate request on fully settled invoice',
    }, bursarToken);

    // Verify it is strictly rejected with 400 Bad Request
    assert.strictEqual(crnFullRes.status, 400, 'Expected 400 Bad Request when crediting a fully paid invoice');
    assert.match(crnFullRes.data.message, /has no outstanding balance remaining to credit/i);

    // Assert database integrity: invoice remains 100k total, 100k paid, 0 balance
    const invFullCheck = await prisma.finInvoice.findUnique({ where: { id: invFullPaid.id } });
    assert.strictEqual(Number(invFullCheck.totalAmount), 100000.0);
    assert.strictEqual(Number(invFullCheck.paidAmount), 100000.0);
    assert.strictEqual(Number(invFullCheck.balanceRemaining), 0.0);
    assert.strictEqual(invFullCheck.status, FinInvoiceStatus.PAID);
    passedTests++;
    console.log('[PASS] AUDIT 13: Credit note on fully paid invoice strictly blocked with 400; negative balance prevented.\n');

    // Scenario 14: Cumulative credit notes policy enforcement
    console.log('--- AUDIT 14: Cumulative credit notes cannot exceed invoice balance remaining ---');
    // invPart currently has balanceRemaining 35,000. Attempt credit note of 40,000
    const overCrnRes = await makeRequest('POST', '/api/v1/finance/credit-notes', {
      schoolId: schoolA.id,
      campusId: campusA1.id,
      invoiceId: invPart.id,
      amount: 40000.0,
      reason: 'Excessive credit note attempt',
    }, bursarToken);
    assert.strictEqual(overCrnRes.status, 400);
    assert.match(overCrnRes.data.message, /cannot exceed invoice remaining balance/i);
    passedTests++;
    console.log('[PASS] AUDIT 14: Cumulative credit notes ceiling strictly enforced at invoice remaining balance.\n');

    // Scenario 15: Concurrent credit note requests against one invoice
    console.log('--- AUDIT 15: Concurrent credit note requests on single invoice ---');
    // invPart has 35,000 balance remaining. Two concurrent requests for 25,000 each (Total 50k > 35k)
    const [crnConc1, crnConc2] = await Promise.all([
      makeRequest('POST', '/api/v1/finance/credit-notes', {
        schoolId: schoolA.id,
        campusId: campusA1.id,
        invoiceId: invPart.id,
        amount: 25000.0,
        reason: 'Concurrent credit 1',
      }, bursarToken),
      makeRequest('POST', '/api/v1/finance/credit-notes', {
        schoolId: schoolA.id,
        campusId: campusA1.id,
        invoiceId: invPart.id,
        amount: 25000.0,
        reason: 'Concurrent credit 2',
      }, bursarToken),
    ]);

    const crnStatuses = [crnConc1.status, crnConc2.status].sort();
    assert.deepStrictEqual(crnStatuses, [201, 400], `Expected [201, 400] on concurrent credit notes, got ${JSON.stringify(crnStatuses)}`);
    passedTests++;
    console.log('[PASS] AUDIT 15: Invoice row mutex serializes credit note creation; exactly one succeeded, one rejected.\n');

    // Scenario 16: Voiding credit note as compensating operation
    console.log('--- AUDIT 16: Voiding credit note executes compensating financial reversal ---');
    const successfulCrn = crnConc1.status === 201 ? crnConc1.data.data : crnConc2.data.data;
    const invBeforeVoid = await prisma.finInvoice.findUnique({ where: { id: invPart.id } });
    assert.strictEqual(Number(invBeforeVoid.balanceRemaining), 10000.0);
    assert.strictEqual(Number(invBeforeVoid.totalAmount), 50000.0);

    const voidRes = await makeRequest('POST', `/api/v1/finance/credit-notes/${successfulCrn.id}/void`, {
      voidReason: 'Rebate voucher revoked by board minute #GB-2026-REVOKE',
    }, bursarToken);
    assert.strictEqual(voidRes.status, 200);
    assert.strictEqual(voidRes.data.data.status, FinCreditNoteStatus.VOIDED);
    assert.strictEqual(voidRes.data.data.voidReason, 'Rebate voucher revoked by board minute #GB-2026-REVOKE');

    // Invoice restored
    const invAfterVoid = await prisma.finInvoice.findUnique({ where: { id: invPart.id } });
    assert.strictEqual(Number(invAfterVoid.totalAmount), 75000.0);
    assert.strictEqual(Number(invAfterVoid.balanceRemaining), 35000.0);
    assert.strictEqual(Number(invAfterVoid.paidAmount), 40000.0);

    // Repeated void on already voided credit note rejected
    const dupVoid = await makeRequest('POST', `/api/v1/finance/credit-notes/${successfulCrn.id}/void`, {
      voidReason: 'Repeated void attempt',
    }, bursarToken);
    assert.strictEqual(dupVoid.status, 400);
    passedTests++;
    console.log('[PASS] AUDIT 16: Credit note voiding is compensating and auditable; balances restored, duplicate void rejected.\n');

    // =======================================================================================================
    // PART 3: IDEMPOTENCY, CONCURRENCY & AUTHORIZATION
    // =======================================================================================================

    // Scenario 17: Multi-campus isolation
    console.log('--- AUDIT 17: Multi-campus boundary enforcement ---');
    const crossCampusRefund = await makeRequest('POST', `/api/v1/finance/refunds/${rfd1Id}/approve`, {}, campusBursarToken);
    assert.strictEqual(crossCampusRefund.status, 403, 'Campus A2 bursar should be forbidden from Campus A1 refund');

    const crossCampusCrn = await makeRequest('POST', '/api/v1/finance/credit-notes', {
      schoolId: schoolA.id,
      campusId: campusA1.id,
      invoiceId: invUnpaid.id,
      amount: 5000.0,
      reason: 'Cross campus credit attempt',
    }, campusBursarToken);
    assert.strictEqual(crossCampusCrn.status, 403, 'Campus A2 bursar should be forbidden from Campus A1 credit note');
    passedTests++;
    console.log('[PASS] AUDIT 17: Campus-scoped users strictly blocked across campus boundaries.\n');

    // Scenario 18: Cross-tenant isolation
    console.log('--- AUDIT 18: Cross-tenant isolation ---');
    const foreignRefund = await makeRequest('POST', '/api/v1/finance/refunds', {
      schoolId: schoolA.id,
      paymentId: pmtConc.id,
      amount: 5000.0,
      reason: 'Foreign tenant intrusion attempt',
    }, foreignToken);
    assert.strictEqual(foreignRefund.status, 403);

    const foreignCrn = await makeRequest('POST', '/api/v1/finance/credit-notes', {
      schoolId: schoolA.id,
      invoiceId: invUnpaid.id,
      amount: 5000.0,
      reason: 'Foreign tenant intrusion attempt',
    }, foreignToken);
    assert.strictEqual(foreignCrn.status, 403);
    passedTests++;
    console.log('[PASS] AUDIT 18: Cross-tenant boundaries impenetrable; foreign tenant bursar rejected with 403.\n');

    // Scenario 19: Teacher role lockout
    console.log('--- AUDIT 19: Teacher role lockout ---');
    const teacherRefund = await makeRequest('POST', '/api/v1/finance/refunds', {
      schoolId: schoolA.id,
      paymentId: pmtConc.id,
      amount: 5000.0,
      reason: 'Teacher refund attempt',
    }, teacherToken);
    assert.strictEqual(teacherRefund.status, 403);

    const teacherCrn = await makeRequest('POST', '/api/v1/finance/credit-notes', {
      schoolId: schoolA.id,
      invoiceId: invUnpaid.id,
      amount: 5000.0,
      reason: 'Teacher credit note attempt',
    }, teacherToken);
    assert.strictEqual(teacherCrn.status, 403);
    passedTests++;
    console.log('[PASS] AUDIT 19: Teacher role strictly locked out from financial governance endpoints.\n');

    // Scenario 20: Database trigger immutability & safeguards
    console.log('--- AUDIT 20: Database trigger safeguards against illegal mutations ---');
    // Trigger fn_fin_refund_guard prevents excessive refund via raw SQL
    await assert.rejects(
      async () => {
        await prisma.finRefund.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            refundNumber: `RFD-${suffix}-TRIG-OVER`,
            paymentId: pmtConc.id,
            amount: 999999.0, // Exceeds payment amount
            reason: 'Trigger test over-refund',
            status: FinRefundStatus.REQUESTED,
            requestedById: bursarUser.id,
          },
        });
      },
      /would exceed payment unrefunded total amount/i
    );

    // Trigger fn_fin_credit_note_guard prevents excessive credit note via raw SQL
    await assert.rejects(
      async () => {
        await prisma.finCreditNote.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            campusId: campusA1.id,
            creditNoteNumber: `CRN-${suffix}-TRIG-OVER`,
            invoiceId: invUnpaid.id,
            studentId: student1.id,
            amount: 999999.0, // Exceeds invoice total
            reason: 'Trigger test over-credit',
            status: FinCreditNoteStatus.ISSUED,
            issuedById: bursarUser.id,
          },
        });
      },
      /exceed invoice total amount/i
    );
    passedTests++;
    console.log('[PASS] AUDIT 20: PostgreSQL database triggers actively protect financial records at engine level.\n');

    // Scenario 21: Querying, filtering & pagination
    console.log('--- AUDIT 21: Paginated query and filtering verification ---');
    const refundsList = await makeRequest('GET', `/api/v1/finance/refunds?schoolId=${schoolA.id}&page=1&limit=5`, null, bursarToken);
    assert.strictEqual(refundsList.status, 200);
    assert.ok(refundsList.data.data.length > 0);
    assert.ok(refundsList.data.meta.total >= 5);

    const creditNotesList = await makeRequest('GET', `/api/v1/finance/credit-notes?schoolId=${schoolA.id}&page=1&limit=5`, null, bursarToken);
    assert.strictEqual(creditNotesList.status, 200);
    assert.ok(creditNotesList.data.data.length > 0);
    assert.ok(creditNotesList.data.meta.total >= 2);
    passedTests++;
    console.log('[PASS] AUDIT 21: Paginated registry endpoints return filtered records and accurate metadata.\n');

    console.log('========================================================================');
    console.log(`   FINANCIAL-INTEGRITY AUDIT COMPLETED: ${passedTests} / ${totalAuditTests} PASSED (100%)`);
    console.log('========================================================================\n');
  } finally {
    if (serverProcess) {
      serverProcess.kill('SIGTERM');
    }
    await prisma.$disconnect();
  }
}

runAudit().catch((err) => {
  console.error('\n[AUDIT FAILURE]', err);
  process.exit(1);
});
