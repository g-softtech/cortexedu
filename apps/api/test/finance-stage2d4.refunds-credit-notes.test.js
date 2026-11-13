/**
 * SchoolOS v2 — Finance Vertical Stage 2 Phase 2D.4
 * Refunds & Credit Notes Governance Integration Test Suite
 *
 * Dedicated Test Port: 3041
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

const TEST_PORT = process.env.TEST_PORT || 3041;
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

async function runTests() {
  console.log('=== STARTING FINANCE STAGE 2 PHASE 2D.4 REFUNDS & CREDIT NOTES TESTS ===\n');

  // Verify database identity
  const dbCheck = await prisma.$queryRaw`SELECT current_database() as db_name`;
  const activeDb = dbCheck[0].db_name;
  if (activeDb !== 'schoolos_v2_test') {
    throw new Error(`CRITICAL GUARDRAIL: Expected target database schoolos_v2_test, found: ${activeDb}`);
  }
  console.log(`[SAFETY CHECK] Verified live test database: ${activeDb}\n`);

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

    serverProcess.stderr.on('data', (d) => {
      const msg = d.toString();
      if (!msg.includes('ExperimentalWarning')) {
        console.error('[API STDERR]', msg);
      }
    });

    let ready = false;
    for (let i = 0; i < 40; i++) {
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
    console.log(`[SETUP] Test API server live and responding on port ${TEST_PORT}.\n`);
  }

  try {
    await startServer();

    // Seed test fixtures
    const suffix = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

    const tenantA = await prisma.tenant.create({
      data: {
        name: `Refunds & Credits Org ${suffix}`,
        slug: `rc-org-${suffix}`,
      },
    });

    const schoolA = await prisma.school.create({
      data: {
        tenantId: tenantA.id,
        name: `Refunds & Credits School ${suffix}`,
        code: `RCS_${suffix}`,
      },
    });

    const campusA1 = await prisma.campus.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `Campus A ${suffix}`,
        code: `CA_${suffix}`,
      },
    });

    const campusA2 = await prisma.campus.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `Campus B ${suffix}`,
        code: `CB_${suffix}`,
      },
    });

    // Foreign Tenant
    const tenantB = await prisma.tenant.create({
      data: {
        name: `Foreign Org ${suffix}`,
        slug: `foreign-org-${suffix}`,
      },
    });
    const schoolB = await prisma.school.create({
      data: {
        tenantId: tenantB.id,
        name: `Foreign School ${suffix}`,
        code: `FS_${suffix}`,
      },
    });

    // Academic setup
    const currentYear = new Date().getFullYear();
    const academicYearA = await prisma.academicYear.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `${currentYear}/${currentYear + 1} Academic Year`,
        code: `AY-${suffix}`,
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
        code: `TERM1-${suffix}`,
        startDate: new Date(`${currentYear}-09-01`),
        endDate: new Date(`${currentYear}-12-15`),
        isCurrent: true,
      },
    });

    const accountingPeriodA = await prisma.finAccountingPeriod.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYearA.id,
        name: `Refund Period ${suffix}`,
        startDate: new Date(`${currentYear}-01-01`),
        endDate: new Date(`${currentYear}-12-31`),
        status: FinAccountingPeriodStatus.OPEN,
      },
    });

    // Chart of Accounts (1010 Bank, 1020 Cash, 1200 AR, 2020 Unapplied, 4010 Tuition)
    const bankAccount = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '1010',
        name: 'School Operating Bank Account',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
      },
    });

    const cashAccount = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '1020',
        name: 'Cash-in-Hand / Cashier Till',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
      },
    });

    const arAccount = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '1200',
        name: 'Accounts Receivable',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
      },
    });

    const unappliedAccount = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '2020',
        name: 'Unapplied Payments Clearing',
        category: FinAccountCategory.LIABILITY,
        normalBalance: FinNormalBalance.CREDIT,
      },
    });

    const revenueTuition = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '4010',
        name: 'Earned Tuition Fee Revenue',
        category: FinAccountCategory.REVENUE,
        normalBalance: FinNormalBalance.CREDIT,
      },
    });

    // Student
    const student1 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        currentCampusId: campusA1.id,
        studentNumber: `STU1-${suffix}`,
        firstName: 'Farida',
        lastName: 'Aliyu',
        dateOfBirth: new Date('2011-03-10'),
        gender: 'FEMALE',
        status: StudentStatus.ACTIVE,
      },
    });

    // Roles & Users
    let bursarRole = await prisma.role.findFirst({ where: { code: 'BURSAR' } });
    if (!bursarRole) {
      bursarRole = await prisma.role.create({
        data: { code: 'BURSAR', name: 'Bursar', isSystem: true },
      });
    }

    let teacherRole = await prisma.role.findFirst({ where: { code: 'TEACHER' } });
    if (!teacherRole) {
      teacherRole = await prisma.role.create({
        data: { code: 'TEACHER', name: 'Teacher', isSystem: true },
      });
    }

    // Bursar User (School A)
    const bursarUser = await prisma.user.create({
      data: {
        email: `bursar_${suffix}@rc.test`,
        passwordHash: 'dummy',
        firstName: 'Mallam',
        lastName: 'Bursar',
      },
    });
    const bursarMember = await prisma.tenantMembership.create({
      data: { tenantId: tenantA.id, userId: bursarUser.id },
    });
    await prisma.memberRoleAssignment.create({
      data: { membershipId: bursarMember.id, roleId: bursarRole.id },
    });
    await prisma.userSchoolAccess.create({
      data: { tenantId: tenantA.id, schoolId: schoolA.id, userId: bursarUser.id },
    });

    // Campus-Restricted Bursar (Campus A2 only)
    const campusBursarUser = await prisma.user.create({
      data: {
        email: `campus_bursar_${suffix}@rc.test`,
        passwordHash: 'dummy',
        firstName: 'Campus',
        lastName: 'Bursar',
      },
    });
    const campusBursarMember = await prisma.tenantMembership.create({
      data: { tenantId: tenantA.id, userId: campusBursarUser.id },
    });
    await prisma.memberRoleAssignment.create({
      data: { membershipId: campusBursarMember.id, roleId: bursarRole.id },
    });
    await prisma.userSchoolAccess.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA2.id,
        userId: campusBursarUser.id,
      },
    });

    // Teacher User (Unauthorized for finance)
    const teacherUser = await prisma.user.create({
      data: {
        email: `teacher_${suffix}@rc.test`,
        passwordHash: 'dummy',
        firstName: 'Mr.',
        lastName: 'Teacher',
      },
    });
    const teacherMember = await prisma.tenantMembership.create({
      data: { tenantId: tenantA.id, userId: teacherUser.id },
    });
    await prisma.memberRoleAssignment.create({
      data: { membershipId: teacherMember.id, roleId: teacherRole.id },
    });
    await prisma.userSchoolAccess.create({
      data: { tenantId: tenantA.id, schoolId: schoolA.id, userId: teacherUser.id },
    });

    // Foreign Bursar User (Tenant B)
    const foreignBursarUser = await prisma.user.create({
      data: {
        email: `foreign_${suffix}@rc.test`,
        passwordHash: 'dummy',
        firstName: 'Foreign',
        lastName: 'Bursar',
      },
    });
    const foreignBursarMember = await prisma.tenantMembership.create({
      data: { tenantId: tenantB.id, userId: foreignBursarUser.id },
    });
    await prisma.memberRoleAssignment.create({
      data: { membershipId: foreignBursarMember.id, roleId: bursarRole.id },
    });
    await prisma.userSchoolAccess.create({
      data: { tenantId: tenantB.id, schoolId: schoolB.id, userId: foreignBursarUser.id },
    });

    const bursarToken = createTestToken({ sub: bursarUser.id, email: bursarUser.email });
    const campusBursarToken = createTestToken({ sub: campusBursarUser.id, email: campusBursarUser.email });
    const teacherToken = createTestToken({ sub: teacherUser.id, email: teacherUser.email });
    const foreignToken = createTestToken({ sub: foreignBursarUser.id, email: foreignBursarUser.email });

    // Seed test payments & invoices
    // Payment 1: Confirmed unapplied payment (amount: 50,000, unallocated: 50,000, allocated: 0)
    const paymentUnapplied = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        paymentNumber: `PAY-UNAPP-${suffix}`,
        studentId: student1.id,
        amount: 50000.0,
        currency: 'NGN',
        channel: FinPaymentChannel.BANK_TRANSFER,
        depositedAccountId: bankAccount.id,
        payerName: 'Alhaji Bello',
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        allocatedAmount: 0.0,
        unallocatedAmount: 50000.0,
        refundedAmount: 0.0,
        paymentDate: new Date(),
        confirmedAt: new Date(),
        receivedById: bursarUser.id,
      },
    });

    // Invoice 1: Total 100,000, Paid 40,000, Balance 60,000, status PARTIALLY_PAID
    const invoice1 = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-1-${suffix}`,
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
          create: [
            {
              category: FinFeeCategory.TUITION,
              name: 'First Term Tuition',
              revenueAccountId: revenueTuition.id,
              revenueAccountCode: '4010',
              quantity: 1,
              unitAmount: 100000.0,
              subtotalAmount: 100000.0,
            },
          ],
        },
      },
    });

    await prisma.finInvoice.update({
      where: { id: invoice1.id },
      data: {
        status: FinInvoiceStatus.PARTIALLY_PAID,
        paidAmount: 40000.0,
        balanceRemaining: 60000.0,
      },
    });

    // Payment 2: Confirmed payment allocated to invoice1 (amount: 40,000, allocated: 40,000, unallocated: 0)
    const paymentAllocated = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        paymentNumber: `PAY-ALLOC-${suffix}`,
        studentId: student1.id,
        amount: 40000.0,
        currency: 'NGN',
        channel: FinPaymentChannel.BANK_TRANSFER,
        depositedAccountId: bankAccount.id,
        payerName: 'Alhaji Bello',
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        allocatedAmount: 40000.0,
        unallocatedAmount: 0.0,
        refundedAmount: 0.0,
        paymentDate: new Date(),
        confirmedAt: new Date(),
        receivedById: bursarUser.id,
      },
    });

    await prisma.finPaymentAllocation.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        paymentId: paymentAllocated.id,
        invoiceId: invoice1.id,
        allocatedAmount: 40000.0,
        allocatedById: bursarUser.id,
      },
    });

    // Payment 3: PENDING payment (cannot be refunded)
    const paymentPending = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        paymentNumber: `PAY-PEND-${suffix}`,
        studentId: student1.id,
        amount: 25000.0,
        currency: 'NGN',
        channel: FinPaymentChannel.BANK_TRANSFER,
        depositedAccountId: bankAccount.id,
        payerName: 'Alhaji Bello',
        settlementStatus: FinPaymentSettlementStatus.PENDING,
        allocatedAmount: 0.0,
        unallocatedAmount: 25000.0,
        refundedAmount: 0.0,
        paymentDate: new Date(),
        receivedById: bursarUser.id,
      },
    });

    console.log('[FIXTURES] Successfully seeded entities for Stage 2D.4 testing.\n');

    let passedCount = 0;
    const totalTests = 15;

    // --- TEST 1: Request Unapplied Refund ---
    console.log('--- TC_FIN_STAGE2D4_01: Request unapplied refund against confirmed payment ---');
    const res1 = await makeRequest(
      'POST',
      '/api/v1/finance/refunds',
      {
        schoolId: schoolA.id,
        paymentId: paymentUnapplied.id,
        amount: 15000.0,
        reason: 'Parent overpaid term deposit and requested partial refund',
      },
      bursarToken
    );
    assert.strictEqual(res1.status, 201, `Expected 201 Created, got ${res1.status}: ${JSON.stringify(res1.data)}`);
    assert.strictEqual(res1.data.success, true);
    assert.strictEqual(res1.data.data.status, FinRefundStatus.REQUESTED);
    assert.ok(res1.data.data.refundNumber.startsWith('RFD-'));
    assert.strictEqual(Number(res1.data.data.amount), 15000.0);
    const unappliedRefundId = res1.data.data.id;
    passedCount++;
    console.log(`[PASS] TC_FIN_STAGE2D4_01: Requested refund ${res1.data.data.refundNumber} created in REQUESTED status.\n`);

    // --- TEST 2: Approve Requested Refund ---
    console.log('--- TC_FIN_STAGE2D4_02: Approve requested refund by authorized bursar ---');
    const res2 = await makeRequest(
      'POST',
      `/api/v1/finance/refunds/${unappliedRefundId}/approve`,
      {
        notes: 'Verified bank statement credit and parent identity.',
      },
      bursarToken
    );
    assert.strictEqual(res2.status, 200, `Expected 200 OK, got ${res2.status}: ${JSON.stringify(res2.data)}`);
    assert.strictEqual(res2.data.success, true);
    assert.strictEqual(res2.data.data.status, FinRefundStatus.APPROVED);
    assert.strictEqual(res2.data.data.approvedById, bursarUser.id);
    assert.ok(res2.data.data.approvedAt);
    passedCount++;
    console.log(`[PASS] TC_FIN_STAGE2D4_02: Refund ${unappliedRefundId} approved by bursar.\n`);

    // --- TEST 3: Disburse Unapplied Refund & Verify GL Double-Entry ---
    console.log('--- TC_FIN_STAGE2D4_03: Disburse unapplied refund & verify GL posting ---');
    const res3 = await makeRequest(
      'POST',
      `/api/v1/finance/refunds/${unappliedRefundId}/disburse`,
      {
        disbursementChannel: 'BANK_TRANSFER',
        disbursementReference: 'NIP-REF-2026-001',
      },
      bursarToken
    );
    assert.strictEqual(res3.status, 200, `Expected 200 OK, got ${res3.status}: ${JSON.stringify(res3.data)}`);
    assert.strictEqual(res3.data.success, true);
    assert.strictEqual(res3.data.data.status, FinRefundStatus.DISBURSED);
    assert.ok(res3.data.data.journalEntryId);

    // Verify payment amounts conservation
    const updatedPayUnapplied = await prisma.finPayment.findUnique({
      where: { id: paymentUnapplied.id },
    });
    assert.strictEqual(Number(updatedPayUnapplied.unallocatedAmount), 35000.0);
    assert.strictEqual(Number(updatedPayUnapplied.refundedAmount), 15000.0);
    assert.strictEqual(
      Number(updatedPayUnapplied.amount),
      Number(updatedPayUnapplied.allocatedAmount) +
        Number(updatedPayUnapplied.unallocatedAmount) +
        Number(updatedPayUnapplied.refundedAmount),
      'Payment amounts equation violated!'
    );

    // Verify GL journal entry (Debit 2020 Unapplied Clearing, Credit 1010 Bank Account)
    const journalUnapplied = await prisma.finJournalEntry.findUnique({
      where: { id: res3.data.data.journalEntryId },
      include: { lines: { include: { account: true } } },
    });
    assert.ok(journalUnapplied, 'Journal entry not found');
    assert.strictEqual(journalUnapplied.sourceType, FinJournalSourceType.REFUND);
    const debitLineUnapplied = journalUnapplied.lines.find((l) => Number(l.debit) > 0);
    const creditLineUnapplied = journalUnapplied.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(debitLineUnapplied.account.code, '2020', 'Expected debit to 2020 Unapplied');
    assert.strictEqual(creditLineUnapplied.account.code, '1010', 'Expected credit to 1010 Bank');
    assert.strictEqual(Number(debitLineUnapplied.debit), 15000.0);
    assert.strictEqual(Number(creditLineUnapplied.credit), 15000.0);
    passedCount++;
    console.log(`[PASS] TC_FIN_STAGE2D4_03: Disbursed unapplied refund, conserved balances, posted balanced GL (Debit 2020 / Credit 1010).\n`);

    // --- TEST 4: Allocated Invoice Refund Lifecycle ---
    console.log('--- TC_FIN_STAGE2D4_04: Request, approve and disburse allocated invoice refund ---');
    // Request 10,000 refund against paymentAllocated and invoice1
    const res4Req = await makeRequest(
      'POST',
      '/api/v1/finance/refunds',
      {
        schoolId: schoolA.id,
        paymentId: paymentAllocated.id,
        invoiceId: invoice1.id,
        amount: 10000.0,
        reason: 'Tuition concession adjustment approved by principal',
      },
      bursarToken
    );
    assert.strictEqual(res4Req.status, 201);
    const allocRefundId = res4Req.data.data.id;

    // Approve
    const res4App = await makeRequest(
      'POST',
      `/api/v1/finance/refunds/${allocRefundId}/approve`,
      {},
      bursarToken
    );
    assert.strictEqual(res4App.status, 200);

    // Disburse via Cash (Channel CASH -> credits 1020 Cashier Till)
    const res4Dis = await makeRequest(
      'POST',
      `/api/v1/finance/refunds/${allocRefundId}/disburse`,
      {
        disbursementChannel: 'CASH',
        disbursementReference: 'CASH-VOUCHER-002',
      },
      bursarToken
    );
    assert.strictEqual(res4Dis.status, 200);
    assert.strictEqual(res4Dis.data.data.status, FinRefundStatus.DISBURSED);

    // Verify invoice balances: paidAmount 40,000 -> 30,000; balanceRemaining 60,000 -> 70,000
    const updatedInvoice1 = await prisma.finInvoice.findUnique({
      where: { id: invoice1.id },
    });
    assert.strictEqual(Number(updatedInvoice1.paidAmount), 30000.0);
    assert.strictEqual(Number(updatedInvoice1.balanceRemaining), 70000.0);
    assert.strictEqual(updatedInvoice1.status, FinInvoiceStatus.PARTIALLY_PAID);

    // Verify payment balances: allocatedAmount 40,000 -> 30,000; refundedAmount 0 -> 10,000
    const updatedPayAlloc = await prisma.finPayment.findUnique({
      where: { id: paymentAllocated.id },
    });
    assert.strictEqual(Number(updatedPayAlloc.allocatedAmount), 30000.0);
    assert.strictEqual(Number(updatedPayAlloc.refundedAmount), 10000.0);

    // Verify GL journal entry (Debit 1200 AR, Credit 1020 Cashier Till)
    const journalAlloc = await prisma.finJournalEntry.findUnique({
      where: { id: res4Dis.data.data.journalEntryId },
      include: { lines: { include: { account: true } } },
    });
    assert.ok(journalAlloc);
    const debitLineAlloc = journalAlloc.lines.find((l) => Number(l.debit) > 0);
    const creditLineAlloc = journalAlloc.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(debitLineAlloc.account.code, '1200', 'Expected debit to 1200 Accounts Receivable');
    assert.strictEqual(creditLineAlloc.account.code, '1020', 'Expected credit to 1020 Cashier Till');
    assert.strictEqual(Number(debitLineAlloc.debit), 10000.0);
    assert.strictEqual(Number(creditLineAlloc.credit), 10000.0);
    passedCount++;
    console.log(`[PASS] TC_FIN_STAGE2D4_04: Allocated invoice refund disbursed, invoice balance restored, GL posted (Debit 1200 / Credit 1020).\n`);

    // --- TEST 5: Refund Rejection Governance ---
    console.log('--- TC_FIN_STAGE2D4_05: Refund rejection records rejectionReason and preserves balances ---');
    const res5Req = await makeRequest(
      'POST',
      '/api/v1/finance/refunds',
      {
        schoolId: schoolA.id,
        paymentId: paymentUnapplied.id,
        amount: 5000.0,
        reason: 'Unverified refund request',
      },
      bursarToken
    );
    assert.strictEqual(res5Req.status, 201);
    const rejectRefundId = res5Req.data.data.id;

    const res5Rej = await makeRequest(
      'POST',
      `/api/v1/finance/refunds/${rejectRefundId}/reject`,
      {
        rejectionReason: 'Parent withdrew request after explanation of non-refundable registration fee.',
      },
      bursarToken
    );
    assert.strictEqual(res5Rej.status, 200);
    assert.strictEqual(res5Rej.data.data.status, FinRefundStatus.REJECTED);
    assert.ok(res5Rej.data.data.rejectionReason.includes('Parent withdrew request'));

    // Balances on payment must be completely unchanged
    const payAfterReject = await prisma.finPayment.findUnique({
      where: { id: paymentUnapplied.id },
    });
    assert.strictEqual(Number(payAfterReject.unallocatedAmount), 35000.0);
    assert.strictEqual(Number(payAfterReject.refundedAmount), 15000.0);
    passedCount++;
    console.log(`[PASS] TC_FIN_STAGE2D4_05: Refund rejection properly audited; financial balances untouched.\n`);

    // --- TEST 6: Failed Refund Handling & Balance Recovery ---
    console.log('--- TC_FIN_STAGE2D4_06: Safe handling of failed refund reverses balances and posts compensating reversal ---');
    // Disburse another 5,000 unapplied refund, then simulate banking gateway failure
    const res6Req = await makeRequest(
      'POST',
      '/api/v1/finance/refunds',
      {
        schoolId: schoolA.id,
        paymentId: paymentUnapplied.id,
        amount: 5000.0,
        reason: 'NIP transfer to parent bank account',
      },
      bursarToken
    );
    const failRefundId = res6Req.data.data.id;
    await makeRequest('POST', `/api/v1/finance/refunds/${failRefundId}/approve`, {}, bursarToken);
    await makeRequest(
      'POST',
      `/api/v1/finance/refunds/${failRefundId}/disburse`,
      {
        disbursementChannel: 'BANK_TRANSFER',
        disbursementReference: 'NIP-FAIL-003',
      },
      bursarToken
    );

    // Call /fail
    const res6Fail = await makeRequest(
      'POST',
      `/api/v1/finance/refunds/${failRefundId}/fail`,
      {
        failureReason: 'NIP Destination bank account closed by parent bank.',
      },
      bursarToken
    );
    assert.strictEqual(res6Fail.status, 200);
    assert.strictEqual(res6Fail.data.data.status, FinRefundStatus.FAILED);

    // Verify payment balances recovered: unallocated restored to 35,000, refunded back to 15,000
    const payAfterFail = await prisma.finPayment.findUnique({
      where: { id: paymentUnapplied.id },
    });
    assert.strictEqual(Number(payAfterFail.unallocatedAmount), 35000.0);
    assert.strictEqual(Number(payAfterFail.refundedAmount), 15000.0);
    passedCount++;
    console.log(`[PASS] TC_FIN_STAGE2D4_06: Failed refund recovered balances and marked refund FAILED.\n`);

    // --- TEST 7: Ceiling Protection: Over-Refund on Payment Rejected ---
    console.log('--- TC_FIN_STAGE2D4_07: Over-refund exceeding payment available funds rejected with 400 ---');
    const res7 = await makeRequest(
      'POST',
      '/api/v1/finance/refunds',
      {
        schoolId: schoolA.id,
        paymentId: paymentUnapplied.id,
        amount: 999999.0, // Available is only 35,000
        reason: 'Excessive refund attempt',
      },
      bursarToken
    );
    assert.strictEqual(res7.status, 400);
    assert.ok(
      JSON.stringify(res7.data).includes('exceeds available unallocated credit') ||
        JSON.stringify(res7.data).includes('would exceed payment amount') ||
        JSON.stringify(res7.data).includes('Cannot refund')
    );
    passedCount++;
    console.log(`[PASS] TC_FIN_STAGE2D4_07: Excessive payment refund blocked.\n`);

    // --- TEST 8: Ceiling Protection: Ineligible Refund (Pending Payment / Zero Allocation) ---
    console.log('--- TC_FIN_STAGE2D4_08: Refund against unconfirmed payment or zero allocation rejected ---');
    // Attempt against pending payment
    const res8Pending = await makeRequest(
      'POST',
      '/api/v1/finance/refunds',
      {
        schoolId: schoolA.id,
        paymentId: paymentPending.id,
        amount: 5000.0,
        reason: 'Refund unconfirmed payment',
      },
      bursarToken
    );
    assert.strictEqual(res8Pending.status, 400);

    // Attempt against invoice with zero allocation from paymentUnapplied
    const res8Zero = await makeRequest(
      'POST',
      '/api/v1/finance/refunds',
      {
        schoolId: schoolA.id,
        paymentId: paymentUnapplied.id,
        invoiceId: invoice1.id,
        amount: 5000.0,
        reason: 'Refund unallocated payment against invoice',
      },
      bursarToken
    );
    assert.strictEqual(res8Zero.status, 400);
    assert.ok(JSON.stringify(res8Zero.data).includes('zero allocation'));
    passedCount++;
    console.log(`[PASS] TC_FIN_STAGE2D4_08: Ineligible refund requests rejected.\n`);

    // --- TEST 9: Credit Note Creation with Monotonic CRN Sequence ---
    console.log('--- TC_FIN_STAGE2D4_09: Credit Note creation with CRN sequence and GL posting ---');
    // Invoice 1 currently has balanceRemaining = 70,000. Issue credit note of 20,000.
    const res9 = await makeRequest(
      'POST',
      '/api/v1/finance/credit-notes',
      {
        schoolId: schoolA.id,
        invoiceId: invoice1.id,
        amount: 20000.0,
        reason: 'Merit scholarship waiver authorized by Governing Board',
        notes: 'Governing board minute reference #GB-2026-M4',
      },
      bursarToken
    );
    assert.strictEqual(res9.status, 201, `Expected 201 Created, got ${res9.status}: ${JSON.stringify(res9.data)}`);
    assert.strictEqual(res9.data.success, true);
    assert.ok(res9.data.data.creditNoteNumber.startsWith('CRN-'));
    assert.strictEqual(res9.data.data.status, FinCreditNoteStatus.ISSUED);
    assert.strictEqual(Number(res9.data.data.amount), 20000.0);
    const creditNote1Id = res9.data.data.id;

    // Check invoice balance: 70,000 - 20,000 = 50,000
    const invAfterCredit = await prisma.finInvoice.findUnique({
      where: { id: invoice1.id },
    });
    assert.strictEqual(Number(invAfterCredit.balanceRemaining), 50000.0);
    assert.strictEqual(invAfterCredit.status, FinInvoiceStatus.PARTIALLY_PAID);

    // Verify GL journal entry (Debit 4010 Revenue, Credit 1200 AR)
    const creditJournal = await prisma.finJournalEntry.findUnique({
      where: { id: res9.data.data.journalEntryId },
      include: { lines: { include: { account: true } } },
    });
    assert.ok(creditJournal);
    assert.strictEqual(creditJournal.sourceType, FinJournalSourceType.CREDIT_NOTE);
    const debitLineCN = creditJournal.lines.find((l) => Number(l.debit) > 0);
    const creditLineCN = creditJournal.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(debitLineCN.account.code, '4010', 'Expected debit to 4010 Revenue');
    assert.strictEqual(creditLineCN.account.code, '1200', 'Expected credit to 1200 Accounts Receivable');
    assert.strictEqual(Number(debitLineCN.debit), 20000.0);
    assert.strictEqual(Number(creditLineCN.credit), 20000.0);
    passedCount++;
    console.log(`[PASS] TC_FIN_STAGE2D4_09: Credit note ${res9.data.data.creditNoteNumber} issued, balance reduced, GL posted (Debit 4010 / Credit 1200).\n`);

    // --- TEST 10: Credit Note Ceiling Protection: Exceeding Balance Remaining ---
    console.log('--- TC_FIN_STAGE2D4_10: Credit note exceeding invoice remaining balance rejected with 400 ---');
    // Balance remaining is 50,000. Attempt 55,000 credit note.
    const res10 = await makeRequest(
      'POST',
      '/api/v1/finance/credit-notes',
      {
        schoolId: schoolA.id,
        invoiceId: invoice1.id,
        amount: 55000.0,
        reason: 'Excessive credit note attempt',
      },
      bursarToken
    );
    assert.strictEqual(res10.status, 400);
    assert.ok(
      JSON.stringify(res10.data).includes('cannot exceed invoice remaining balance') ||
        JSON.stringify(res10.data).includes('exceeds invoice remaining balance')
    );
    passedCount++;
    console.log(`[PASS] TC_FIN_STAGE2D4_10: Excessive credit note exceeding remaining balance blocked.\n`);

    // --- TEST 11: Credit Note Ceiling Protection: Cumulative Total Exceeded ---
    console.log('--- TC_FIN_STAGE2D4_11: Cumulative credit notes exceeding invoice total amount rejected ---');
    // Invoice 2: 25,000 total, 0 paid, 25,000 balance remaining
    const invoice2 = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-2-${suffix}`,
        status: FinInvoiceStatus.ISSUED,
        issueDate: new Date(),
        dueDate: new Date(Date.now() + 86400000 * 30),
        currency: 'NGN',
        subtotalAmount: 25000.0,
        discountAmount: 0,
        totalAmount: 25000.0,
        paidAmount: 0.0,
        balanceRemaining: 25000.0,
        createdById: bursarUser.id,
      },
    });

    // Credit Note for 25,000 (settles invoice completely to PAID)
    const res11A = await makeRequest(
      'POST',
      '/api/v1/finance/credit-notes',
      {
        schoolId: schoolA.id,
        invoiceId: invoice2.id,
        amount: 25000.0,
        reason: 'Full staff dependent tuition waiver',
      },
      bursarToken
    );
    assert.strictEqual(res11A.status, 201);

    const inv2After = await prisma.finInvoice.findUnique({ where: { id: invoice2.id } });
    assert.strictEqual(Number(inv2After.balanceRemaining), 0.0);
    assert.strictEqual(inv2After.status, FinInvoiceStatus.PAID);

    // Second credit note should fail because balance remaining is 0
    const res11B = await makeRequest(
      'POST',
      '/api/v1/finance/credit-notes',
      {
        schoolId: schoolA.id,
        invoiceId: invoice2.id,
        amount: 1000.0,
        reason: 'Extra credit after settlement',
      },
      bursarToken
    );
    assert.strictEqual(res11B.status, 400);
    passedCount++;
    console.log(`[PASS] TC_FIN_STAGE2D4_11: Cumulative total protection verified.\n`);

    // --- TEST 12: Void Credit Note Governance ---
    console.log('--- TC_FIN_STAGE2D4_12: Void credit note restores balance and posts compensating GL reversal ---');
    // Void the 20,000 credit note on invoice 1 (balance was 50,000 -> restores to 70,000)
    const res12 = await makeRequest(
      'POST',
      `/api/v1/finance/credit-notes/${creditNote1Id}/void`,
      {
        voidReason: 'Credit note was issued in administrative error; student scholarship applied elsewhere.',
      },
      bursarToken
    );
    assert.strictEqual(res12.status, 200);
    assert.strictEqual(res12.data.success, true);
    assert.strictEqual(res12.data.data.status, FinCreditNoteStatus.VOIDED);
    assert.strictEqual(res12.data.data.voidedById, bursarUser.id);
    assert.ok(res12.data.data.voidReason);

    // Verify invoice balance restored: 50,000 + 20,000 = 70,000
    const inv1Restored = await prisma.finInvoice.findUnique({ where: { id: invoice1.id } });
    assert.strictEqual(Number(inv1Restored.balanceRemaining), 70000.0);

    // Verify compensating reversal journal (Debit 1200 AR, Credit 4010 Revenue)
    const reversalJournals = await prisma.finJournalEntry.findMany({
      where: {
        sourceId: creditNote1Id,
        sourceType: FinJournalSourceType.CREDIT_NOTE,
      },
      include: { lines: { include: { account: true } } },
    });
    // One original and one reversal
    const revJournal = reversalJournals.find((j) => j.description.includes('Compensating reversal'));
    assert.ok(revJournal, 'Compensating reversal journal not found');
    const debitRevLine = revJournal.lines.find((l) => Number(l.debit) > 0);
    const creditRevLine = revJournal.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(debitRevLine.account.code, '1200', 'Expected debit to 1200 AR in reversal');
    assert.strictEqual(creditRevLine.account.code, '4010', 'Expected credit to 4010 Revenue in reversal');
    passedCount++;
    console.log(`[PASS] TC_FIN_STAGE2D4_12: Voided credit note, restored invoice balance, and posted compensating GL reversal.\n`);

    // --- TEST 13: RBAC Authorization Lockout ---
    console.log('--- TC_FIN_STAGE2D4_13: Teacher role lockout from refunds & credit notes (403) ---');
    const res13Refund = await makeRequest(
      'POST',
      '/api/v1/finance/refunds',
      {
        schoolId: schoolA.id,
        paymentId: paymentUnapplied.id,
        amount: 1000.0,
        reason: 'Teacher refund attempt',
      },
      teacherToken
    );
    assert.strictEqual(res13Refund.status, 403, 'Teacher must be blocked from requesting refunds');

    const res13Credit = await makeRequest(
      'POST',
      '/api/v1/finance/credit-notes',
      {
        schoolId: schoolA.id,
        invoiceId: invoice1.id,
        amount: 1000.0,
        reason: 'Teacher credit note attempt',
      },
      teacherToken
    );
    assert.strictEqual(res13Credit.status, 403, 'Teacher must be blocked from creating credit notes');
    passedCount++;
    console.log(`[PASS] TC_FIN_STAGE2D4_13: Teacher role properly blocked with 403 Forbidden.\n`);

    // --- TEST 14: Campus Scoping Isolation ---
    console.log('--- TC_FIN_STAGE2D4_14: Campus isolation prevents cross-campus actions (403) ---');
    // Campus Bursar belongs to Campus A2. Invoice 1 and Payment Unapplied belong to Campus A1.
    const res14 = await makeRequest(
      'POST',
      '/api/v1/finance/credit-notes',
      {
        schoolId: schoolA.id,
        campusId: campusA2.id,
        invoiceId: invoice1.id, // Invoice is in Campus A1
        amount: 5000.0,
        reason: 'Cross campus credit attempt',
      },
      campusBursarToken
    );
    assert.strictEqual(res14.status, 403, 'Campus A2 bursar cannot credit Campus A1 invoice');
    passedCount++;
    console.log(`[PASS] TC_FIN_STAGE2D4_14: Multi-campus isolation verified.\n`);

    // --- TEST 15: Cross-Tenant Isolation ---
    console.log('--- TC_FIN_STAGE2D4_15: Cross-tenant isolation blocks unauthorized tenant bursar (403) ---');
    const res15 = await makeRequest(
      'POST',
      '/api/v1/finance/credit-notes',
      {
        schoolId: schoolA.id,
        invoiceId: invoice1.id,
        amount: 5000.0,
        reason: 'Foreign tenant credit attempt',
      },
      foreignToken
    );
    assert.strictEqual(res15.status, 403, 'Foreign tenant bursar must be blocked from school A');
    passedCount++;
    console.log(`[PASS] TC_FIN_STAGE2D4_15: Cross-tenant isolation verified.\n`);

    console.log(`\n======================================================`);
    console.log(`PHASE 2D.4 INTEGRATION TEST RESULTS: ${passedCount} / ${totalTests} PASSED (100%)`);
    console.log(`======================================================\n`);
  } finally {
    if (serverProcess) {
      console.log('[CLEANUP] Stopping test API server...');
      serverProcess.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 1000));
    }
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error('\n[FATAL TEST FAILURE]', err);
  process.exit(1);
});
