/**
 * SchoolOS v2 — Finance Vertical Stage 2 Phase 2D.5
 * Reconciliation & Audit Reports Integration Test Suite
 *
 * Dedicated Test Port: 3043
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
  FinPaymentReconciliationStatus,
  FinInvoiceStatus,
  FinJournalSourceType,
  FinAccountingPeriodStatus,
  FinAccountCategory,
  FinNormalBalance,
  FinFeeCategory,
  StudentStatus,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3043;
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
  console.log('=== STARTING FINANCE STAGE 2 PHASE 2D.5 RECONCILIATION & AUDIT REPORTS TESTS ===\n');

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
    console.log(`[SETUP] Test API server live and responding on port ${TEST_PORT}.\n`);
  }

  let passedTests = 0;
  let totalTests = 0;

  function recordPass(testName) {
    passedTests++;
    totalTests++;
    console.log(`  ✓ PASS: ${testName}`);
  }

  function recordFail(testName, err) {
    totalTests++;
    console.error(`  ✗ FAIL: ${testName}`);
    console.error(err);
    throw err;
  }

  try {
    await startServer();

    // 1. Seed fixtures
    const suffix = Date.now().toString(36) + Math.random().toString(36).substring(2, 6);

    const tenantA = await prisma.tenant.create({
      data: {
        name: `Reconciliation Org ${suffix}`,
        slug: `recon-org-${suffix}`,
      },
    });

    const schoolA = await prisma.school.create({
      data: {
        tenantId: tenantA.id,
        name: `Reconciliation School ${suffix}`,
        code: `RCS_${suffix}`,
      },
    });

    const campusA1 = await prisma.campus.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `Main Campus ${suffix}`,
        code: `MC_${suffix}`,
      },
    });

    const campusA2 = await prisma.campus.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `Annex Campus ${suffix}`,
        code: `AC_${suffix}`,
      },
    });

    // Foreign Tenant
    const tenantB = await prisma.tenant.create({
      data: {
        name: `Foreign Recon Org ${suffix}`,
        slug: `foreign-recon-org-${suffix}`,
      },
    });
    const schoolB = await prisma.school.create({
      data: {
        tenantId: tenantB.id,
        name: `Foreign Recon School ${suffix}`,
        code: `FRS_${suffix}`,
      },
    });
    const campusB = await prisma.campus.create({
      data: {
        tenantId: tenantB.id,
        schoolId: schoolB.id,
        name: `Foreign Campus ${suffix}`,
        code: `FC_${suffix}`,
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

    // Accounting Period
    const periodA = await prisma.finAccountingPeriod.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYearA.id,
        name: `Period 1 - ${currentYear}`,
        startDate: new Date(`${currentYear}-01-01`),
        endDate: new Date(`${currentYear}-12-31`),
        status: FinAccountingPeriodStatus.OPEN,
      },
    });

    // Chart of Accounts for Tenant A
    const coaDefs = [
      { code: '1010', name: 'Cash on Hand', category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT },
      { code: '1020', name: 'Operating Bank Account', category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT },
      { code: '1200', name: 'Accounts Receivable', category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT },
      { code: '2020', name: 'Unapplied Payments Clearing', category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT },
      { code: '2040', name: 'Refund Payable/Clearing', category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT },
      { code: '4010', name: 'Tuition Fee Income', category: FinAccountCategory.REVENUE, normalBalance: FinNormalBalance.CREDIT },
      { code: '4020', name: 'Uniform Income', category: FinAccountCategory.REVENUE, normalBalance: FinNormalBalance.CREDIT },
    ];

    const coaMap = {};
    for (const def of coaDefs) {
      const acct = await prisma.finAccount.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          code: def.code,
          name: def.name,
          category: def.category,
          normalBalance: def.normalBalance,
        },
      });
      coaMap[def.code] = acct;
    }

    // Roles & Memberships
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

    // Bursar User (Scoped to School A, Campus A1)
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
      data: { tenantId: tenantA.id, schoolId: schoolA.id, campusId: campusA1.id, userId: bursarUser.id },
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

    // Tokens
    const bursarToken = createTestToken({ sub: bursarUser.id, email: bursarUser.email });
    const teacherToken = createTestToken({ sub: teacherUser.id, email: teacherUser.email });
    const foreignToken = createTestToken({ sub: foreignBursarUser.id, email: foreignBursarUser.email });

    // Students
    const student1 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        currentCampusId: campusA1.id,
        studentNumber: `STU-01-${suffix}`,
        firstName: 'Chioma',
        lastName: `Adeyemi-${suffix}`,
        dateOfBirth: new Date('2012-05-14'),
        gender: 'FEMALE',
        status: StudentStatus.ACTIVE,
      },
    });

    const student2 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        currentCampusId: campusA1.id,
        studentNumber: `STU-02-${suffix}`,
        firstName: 'Emeka',
        lastName: `Okonkwo-${suffix}`,
        dateOfBirth: new Date('2011-09-22'),
        gender: 'MALE',
        status: StudentStatus.ACTIVE,
      },
    });

    const student3 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        currentCampusId: campusA2.id, // Annex campus
        studentNumber: `STU-03-${suffix}`,
        firstName: 'Amina',
        lastName: `Bello-${suffix}`,
        dateOfBirth: new Date('2013-01-10'),
        gender: 'FEMALE',
        status: StudentStatus.ACTIVE,
      },
    });

    // Today's date calculations
    const today = new Date();
    const todayStr = today.toISOString().split('T')[0];

    // Helper: post balanced journal
    async function postJournal({ date, sourceType, sourceId, lines }) {
      const entryNumber = `JE-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      return prisma.finJournalEntry.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          campusId: campusA1.id,
          periodId: periodA.id,
          entryNumber,
          entryDate: date,
          sourceType,
          sourceId,
          description: `Journal for ${sourceType} ${sourceId}`,
          isPosted: true,
          postedAt: date,
          postedByUserId: bursarUser.id,
          lines: {
            create: lines.map((l) => ({
              tenant: { connect: { id: tenantA.id } },
              school: { connect: { tenantId_id: { tenantId: tenantA.id, id: schoolA.id } } },
              account: { connect: { id: l.accountId } },
              debit: l.debit,
              credit: l.credit,
              description: l.desc || 'Journal Line',
            })),
          },
        },
      });
    }

    // Invoices:
    // Invoice 1 (Current, 10 days old): Total 175,000, Paid 100,000, Balance 75,000
    const inv1DueDate = new Date(Date.now() - 10 * 86400000); // 10 days ago (0-30 bucket)
    const invoice1 = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-1-${suffix}`,
        issueDate: new Date(Date.now() - 15 * 86400000),
        dueDate: inv1DueDate,
        currency: 'NGN',
        subtotalAmount: 175000.0,
        discountAmount: 0.0,
        totalAmount: 175000.0,
        paidAmount: 0.0,
        balanceRemaining: 175000.0,
        status: FinInvoiceStatus.DRAFT,
        createdById: bursarUser.id,
        items: {
          create: [
            {
              revenueAccountId: coaMap['4010'].id,
              revenueAccountCode: '4010',
              category: FinFeeCategory.TUITION,
              name: 'Tuition Fee Term 1',
              quantity: 1,
              unitAmount: 150000.0,
              subtotalAmount: 150000.0,
            },
            {
              revenueAccountId: coaMap['4020'].id,
              revenueAccountCode: '4020',
              category: FinFeeCategory.OTHER,
              name: 'School Uniform Pack',
              quantity: 1,
              unitAmount: 25000.0,
              subtotalAmount: 25000.0,
            },
          ],
        },
      },
    });

    await prisma.finInvoice.update({
      where: { id: invoice1.id },
      data: {
        status: FinInvoiceStatus.ISSUED,
      },
    });

    // Post Invoice 1 Journal: DR 1200 AR (175,000), CR 4010 Tuition (150,000), CR 4020 Uniform (25,000)
    await postJournal({
      date: invoice1.issueDate,
      sourceType: FinJournalSourceType.INVOICE,
      sourceId: invoice1.id,
      lines: [
        { accountId: coaMap['1200'].id, debit: 175000.0, credit: 0.0, desc: 'AR Invoice 1' },
        { accountId: coaMap['4010'].id, debit: 0.0, credit: 150000.0, desc: 'Tuition Revenue' },
        { accountId: coaMap['4020'].id, debit: 0.0, credit: 25000.0, desc: 'Uniform Revenue' },
      ],
    });

    // Invoice 2 (Past due 45 days ago -> 31-60 bucket): Total 150,000, Paid 0, Balance 150,000
    const inv2DueDate = new Date(Date.now() - 45 * 86400000);
    const invoice2 = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student2.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-2-${suffix}`,
        issueDate: new Date(Date.now() - 60 * 86400000),
        dueDate: inv2DueDate,
        currency: 'NGN',
        subtotalAmount: 150000.0,
        discountAmount: 0.0,
        totalAmount: 150000.0,
        paidAmount: 0.0,
        balanceRemaining: 150000.0,
        status: FinInvoiceStatus.DRAFT,
        createdById: bursarUser.id,
        items: {
          create: [
            {
              revenueAccountId: coaMap['4010'].id,
              revenueAccountCode: '4010',
              category: FinFeeCategory.TUITION,
              name: 'Tuition Fee Term 1',
              quantity: 1,
              unitAmount: 150000.0,
              subtotalAmount: 150000.0,
            },
          ],
        },
      },
    });

    await prisma.finInvoice.update({
      where: { id: invoice2.id },
      data: {
        status: FinInvoiceStatus.ISSUED,
      },
    });

    // Post Invoice 2 Journal: DR 1200 AR (150,000), CR 4010 Tuition (150,000)
    await postJournal({
      date: invoice2.issueDate,
      sourceType: FinJournalSourceType.INVOICE,
      sourceId: invoice2.id,
      lines: [
        { accountId: coaMap['1200'].id, debit: 150000.0, credit: 0.0, desc: 'AR Invoice 2' },
        { accountId: coaMap['4010'].id, debit: 0.0, credit: 150000.0, desc: 'Tuition Revenue' },
      ],
    });

    // Payments:
    // Payment 1: BANK_TRANSFER, 100,000, Allocated 100,000 to Inv 1. Confirmed today.
    const payment1 = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student1.id,
        paymentNumber: `PMT-1-${suffix}`,
        amount: 100000.0,
        allocatedAmount: 100000.0,
        unallocatedAmount: 0.0,
        refundedAmount: 0.0,
        currency: 'NGN',
        channel: FinPaymentChannel.BANK_TRANSFER,
        depositedAccountId: coaMap['1020'].id,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        reconciliationStatus: FinPaymentReconciliationStatus.UNRECONCILED,
        transactionReference: `TX-BANK-1-${suffix}`,
        payerName: 'Alhaji Adeyemi',
        paymentDate: today,
        confirmedAt: today,
        receivedById: bursarUser.id,
      },
    });

    // Allocation 1
    await prisma.finPaymentAllocation.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        paymentId: payment1.id,
        invoiceId: invoice1.id,
        allocatedAmount: 100000.0,
        allocatedById: bursarUser.id,
      },
    });

    await prisma.finInvoice.update({
      where: { id: invoice1.id },
      data: {
        status: FinInvoiceStatus.PARTIALLY_PAID,
        paidAmount: 100000.0,
        balanceRemaining: 75000.0,
      },
    });

    // Post Payment 1 Journal: DR 1020 Bank (100,000), CR 1200 AR (100,000)
    await postJournal({
      date: today,
      sourceType: FinJournalSourceType.PAYMENT,
      sourceId: payment1.id,
      lines: [
        { accountId: coaMap['1020'].id, debit: 100000.0, credit: 0.0, desc: 'Bank Deposit' },
        { accountId: coaMap['1200'].id, debit: 0.0, credit: 100000.0, desc: 'AR Relieved' },
      ],
    });

    // Payment 2: CASH, 50,000, Unallocated 50,000 (Advance payment). Confirmed today.
    const payment2 = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student2.id,
        paymentNumber: `PMT-2-${suffix}`,
        amount: 50000.0,
        allocatedAmount: 0.0,
        unallocatedAmount: 50000.0,
        refundedAmount: 0.0,
        currency: 'NGN',
        channel: FinPaymentChannel.CASH,
        depositedAccountId: coaMap['1010'].id,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        reconciliationStatus: FinPaymentReconciliationStatus.UNRECONCILED,
        transactionReference: `TX-CASH-2-${suffix}`,
        payerName: 'Mrs. Okonkwo',
        paymentDate: today,
        confirmedAt: today,
        receivedById: bursarUser.id,
      },
    });

    // Post Payment 2 Journal: DR 1010 Cash (50,000), CR 2020 Unapplied Payments Clearing (50,000)
    await postJournal({
      date: today,
      sourceType: FinJournalSourceType.PAYMENT,
      sourceId: payment2.id,
      lines: [
        { accountId: coaMap['1010'].id, debit: 50000.0, credit: 0.0, desc: 'Cash Collected' },
        { accountId: coaMap['2020'].id, debit: 0.0, credit: 50000.0, desc: 'Unapplied Clearing' },
      ],
    });

    // Payment 3: Unconfirmed payment (PENDING_CLEARANCE) to verify rejection rule
    const payment3 = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student1.id,
        paymentNumber: `PMT-3-${suffix}`,
        amount: 20000.0,
        allocatedAmount: 0.0,
        unallocatedAmount: 20000.0,
        refundedAmount: 0.0,
        currency: 'NGN',
        channel: FinPaymentChannel.ONLINE_GATEWAY,
        depositedAccountId: coaMap['1020'].id,
        settlementStatus: FinPaymentSettlementStatus.PENDING_CLEARANCE,
        reconciliationStatus: FinPaymentReconciliationStatus.UNRECONCILED,
        transactionReference: `TX-ONLINE-3-${suffix}`,
        payerName: 'Online Payer',
        paymentDate: today,
        receivedById: bursarUser.id,
      },
    });

    // Payment 4: Annex campus payment to verify multi-campus isolation
    const payment4 = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA2.id, // Annex campus
        studentId: student3.id,
        paymentNumber: `PMT-4-${suffix}`,
        amount: 40000.0,
        allocatedAmount: 0.0,
        unallocatedAmount: 40000.0,
        refundedAmount: 0.0,
        currency: 'NGN',
        channel: FinPaymentChannel.POS,
        depositedAccountId: coaMap['1020'].id,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        reconciliationStatus: FinPaymentReconciliationStatus.UNRECONCILED,
        transactionReference: `TX-POS-4-${suffix}`,
        payerName: 'Annex Payer',
        paymentDate: today,
        confirmedAt: today,
        receivedById: bursarUser.id,
      },
    });

    console.log('[SETUP] Seeded test fixtures, accounts, invoices, journals, and payments successfully.\n');

    // ----------------------------------------------------
    // TEST CASES
    // ----------------------------------------------------

    // TC01: Daily cashbook aggregation
    try {
      const res = await makeRequest(
        'GET',
        `/api/v1/finance/reports/daily-cashbook?schoolId=${schoolA.id}&startDate=${todayStr}&campusId=${campusA1.id}`,
        null,
        bursarToken
      );
      if (res.status !== 200) {
        console.error('TC05 ERROR BODY:', res.data);
      }
      assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}`);
      const body = res.data;
      assert.strictEqual(body.success, true);
      assert.ok(body.data, 'Expected data object');
      assert.strictEqual(body.data.summary.confirmedTotal, 150000);
      assert.strictEqual(body.data.summary.reconciliation.reconciledAmount, 0);
      assert.strictEqual(body.data.summary.reconciliation.unreconciledAmount, 150000);
      assert.ok(body.data.summary.channelBreakdown, 'Expected channelBreakdown');
      assert.strictEqual(body.data.summary.channelBreakdown.BANK_TRANSFER.total, 100000);
      assert.strictEqual(body.data.summary.channelBreakdown.CASH.total, 50000);
      assert.ok(Array.isArray(body.data.records), 'Expected records array');
      assert.strictEqual(body.data.records.length, 3); // 2 confirmed + 1 pending
      recordPass('TC01: Daily cashbook aggregation across CASH, BANK_TRANSFER, POS, ONLINE channels');
    } catch (e) {
      recordFail('TC01: Daily cashbook aggregation across channels', e);
    }

    // TC02: Single payment reconciliation (POST /reconciliation/payments/:id)
    try {
      const res = await makeRequest(
        'POST',
        `/api/v1/finance/reconciliation/payments/${payment1.id}?schoolId=${schoolA.id}`,
        {
          status: 'RECONCILED',
          statementReference: `STMT-REF-${suffix}-001`,
          statementDate: todayStr,
          notes: 'Matched perfectly against Zenith Bank credit advice',
        },
        bursarToken
      );
      if (res.status !== 200) {
        console.error('TC05 ERROR BODY:', res.data);
      }
      assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}`);
      const body = res.data;
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.id, payment1.id);
      assert.strictEqual(body.data.reconciliationStatus, 'RECONCILED');
      assert.ok(body.data.reconciledAt, 'reconciledAt should be populated');
      assert.strictEqual(body.data.reconciledById, bursarUser.id);
      assert.ok(body.data.reconciliationNotes.includes('Matched perfectly against Zenith Bank credit advice'));
      assert.ok(body.data.reconciliationNotes.includes(`STMT-REF-${suffix}-001`));

      // Verify in DB
      const dbPayment = await prisma.finPayment.findUnique({ where: { id: payment1.id } });
      assert.strictEqual(dbPayment.reconciliationStatus, FinPaymentReconciliationStatus.RECONCILED);
      assert.strictEqual(dbPayment.reconciledById, bursarUser.id);
      assert.ok(dbPayment.reconciliationNotes.includes('Matched perfectly against Zenith Bank credit advice'));
      recordPass('TC02: Single payment reconciliation with statement reference and audit timestamp');
    } catch (e) {
      recordFail('TC02: Single payment reconciliation', e);
    }

    // TC03: Flag reconciliation discrepancy (requires note)
    try {
      const res = await makeRequest(
        'POST',
        `/api/v1/finance/reconciliation/payments/${payment2.id}?schoolId=${schoolA.id}`,
        {
          status: 'DISCREPANCY_FLAGGED',
          statementReference: `DISC-STMT-${suffix}`,
          notes: 'Bank shows N48,000 with N2,000 unexplained variance',
        },
        bursarToken
      );
      if (res.status !== 200) {
        console.error('TC05 ERROR BODY:', res.data);
      }
      assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}`);
      const body = res.data;
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.reconciliationStatus, 'DISCREPANCY_FLAGGED');
      assert.ok(body.data.reconciliationNotes.includes('Bank shows N48,000 with N2,000 unexplained variance'));
      recordPass('TC03: Flag reconciliation discrepancy with mandatory auditor notes');
    } catch (e) {
      recordFail('TC03: Flag reconciliation discrepancy', e);
    }

    // TC04: Unconfirmed payment reconciliation rejection
    try {
      const res = await makeRequest(
        'POST',
        `/api/v1/finance/reconciliation/payments/${payment3.id}?schoolId=${schoolA.id}`,
        {
          status: 'RECONCILED',
          statementReference: 'STMT-PREMATURE',
        },
        bursarToken
      );
      assert.strictEqual(res.status, 400, `Expected 400 Bad Request, got ${res.status}`);
      assert.ok(
        res.data.message.includes('CONFIRMED') || res.data.message.includes('confirmed'),
        `Expected message regarding confirmation, got: ${res.data.message}`
      );
      recordPass('TC04: Unconfirmed payment reconciliation rejected (400 Bad Request)');
    } catch (e) {
      recordFail('TC04: Unconfirmed payment reconciliation rejected', e);
    }

    // TC05: Batch payment reconciliation
    try {
      // Revert payment 2 to UNRECONCILED first, then batch reconcile payment 1 and payment 2
      await prisma.finPayment.update({
        where: { id: payment2.id },
        data: {
          reconciliationStatus: FinPaymentReconciliationStatus.UNRECONCILED,
          reconciledAt: null,
          reconciledById: null,
          reconciliationNotes: null,
        },
      });

      const res = await makeRequest(
        'POST',
        `/api/v1/finance/reconciliation/payments/batch?schoolId=${schoolA.id}`,
        {
          paymentIds: [payment1.id, payment2.id],
          status: 'RECONCILED',
          notes: 'Batch verified against daily consolidated clearing sheet',
        },
        bursarToken
      );
      if (res.status !== 200) {
        console.error('TC05 ERROR BODY:', res.data);
      }
      assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}`);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.count, 2);

      const dbPmt1 = await prisma.finPayment.findUnique({ where: { id: payment1.id } });
      const dbPmt2 = await prisma.finPayment.findUnique({ where: { id: payment2.id } });
      assert.strictEqual(dbPmt1.reconciliationStatus, FinPaymentReconciliationStatus.RECONCILED);
      assert.strictEqual(dbPmt2.reconciliationStatus, FinPaymentReconciliationStatus.RECONCILED);
      recordPass('TC05: Batch payment reconciliation matching multiple payments in one atomic step');
    } catch (e) {
      recordFail('TC05: Batch payment reconciliation', e);
    }

    // TC06: Debtor aging categorization across 0-30d, 31-60d, 61-90d, 91+d buckets
    try {
      const res = await makeRequest(
        'GET',
        `/api/v1/finance/reports/debtor-aging?schoolId=${schoolA.id}&campusId=${campusA1.id}&asOfDate=${todayStr}`,
        null,
        bursarToken
      );
      if (res.status !== 200) {
        console.error('TC05 ERROR BODY:', res.data);
      }
      assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}`);
      const body = res.data;
      assert.strictEqual(body.success, true);
      assert.ok(body.data.summary, 'Expected summary object');
      // Total receivables in campusA1: Inv 1 balance (75,000) + Inv 2 balance (150,000) = 225,000
      assert.strictEqual(body.data.summary.totalReceivables, 225000);
      // Inv 1 is 10 days past due -> current_0_30 bucket = 75,000
      assert.strictEqual(body.data.summary.agingBuckets.current_0_30, 75000);
      // Inv 2 is 45 days past due -> days_31_60 bucket = 150,000
      assert.strictEqual(body.data.summary.agingBuckets.days_31_60, 150000);
      assert.strictEqual(body.data.summary.agingBuckets.days_61_90, 0);
      assert.strictEqual(body.data.summary.agingBuckets.days_91_plus, 0);

      assert.ok(Array.isArray(body.data.debtors), 'Expected debtors array');
      assert.strictEqual(body.data.debtors.length, 2);
      recordPass('TC06: Debtor aging categorization across 0-30d, 31-60d, 61-90d, 91+d buckets');
    } catch (e) {
      recordFail('TC06: Debtor aging categorization across 4 aging buckets', e);
    }

    // TC07: Debtor aging GL Account 1200 cross-reconciliation matching
    try {
      const res = await makeRequest(
        'GET',
        `/api/v1/finance/reports/debtor-aging?schoolId=${schoolA.id}&campusId=${campusA1.id}&asOfDate=${todayStr}`,
        null,
        bursarToken
      );
      assert.strictEqual(res.status, 200);
      const crossRecon = res.data.data.summary.glCrossReconciliation;
      assert.ok(crossRecon, 'Expected glCrossReconciliation object');
      // Subledger: 225,000
      assert.strictEqual(crossRecon.subledgerTotalReceivables, 225000);
      // GL 1200: Inv 1 (+175k) + Inv 2 (+150k) - Pmt 1 (-100k) = +225,000 net debit
      assert.strictEqual(crossRecon.glAccount1200Balance, 225000);
      // Variance must be exactly 0
      assert.strictEqual(crossRecon.variance, 0);
      assert.strictEqual(crossRecon.isMatched, true);
      assert.strictEqual(crossRecon.status, 'MATCHED');
      recordPass('TC07: Debtor aging GL Account 1200 cross-reconciliation ($0.00 variance verified)');
    } catch (e) {
      recordFail('TC07: Debtor aging GL Account 1200 cross-reconciliation', e);
    }

    // TC08: Subledger GL Audit Scorecard (6 controls verification)
    try {
      const res = await makeRequest(
        'GET',
        `/api/v1/finance/reports/subledger-audit?schoolId=${schoolA.id}&campusId=${campusA1.id}`,
        null,
        bursarToken
      );
      if (res.status !== 200) {
        console.error('TC05 ERROR BODY:', res.data);
      }
      assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}`);
      const body = res.data;
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.status, 'ALL_CONTROLS_VERIFIED');
      assert.strictEqual(body.data.allControlsPassed, true);
      assert.ok(Array.isArray(body.data.controls), 'Expected controls array');
      assert.ok(body.data.controls.length >= 6, `Expected at least 6 controls, got ${body.data.controls.length}`);

      const [c1, c2, c3, c4, c5, c6, c7] = body.data.controls;
      // Control 1: AR Control
      assert.strictEqual(c1.id, 'CTRL_01_AR_SUBLEDGER');
      assert.strictEqual(c1.status, 'MATCHED');
      assert.strictEqual(c1.variance, 0);

      // Control 2: Unapplied Payments Clearing Control
      assert.strictEqual(c2.id, 'CTRL_02_UNAPPLIED_CLEARING');
      assert.strictEqual(c2.status, 'MATCHED');
      assert.strictEqual(c2.variance, 0);

      // Control 3: Payment Fund Conservation Invariant
      assert.strictEqual(c3.id, 'CTRL_03_FUND_CONSERVATION');
      assert.strictEqual(c3.status, 'MATCHED');
      assert.strictEqual(c3.violationCount, 0);

      // Control 4: Trial Balance Equality
      assert.strictEqual(c4.id, 'CTRL_04_TRIAL_BALANCE');
      assert.strictEqual(c4.status, 'MATCHED');
      assert.strictEqual(c4.variance, 0);

      // Control 5: Invoice Itemization Integrity
      assert.strictEqual(c5.id, 'CTRL_05_INVOICE_ITEMIZATION');
      assert.strictEqual(c5.status, 'MATCHED');
      assert.strictEqual(c5.violationCount, 0);

      // Control 6: Payment Allocation Traceability
      assert.strictEqual(c6.id, 'CTRL_06_ALLOCATION_TRACEABILITY');
      assert.strictEqual(c6.status, 'MATCHED');
      assert.strictEqual(c6.violationCount, 0);

      // Control 7: Family Wallet Stored-Value Control (Phase 2D.6)
      if (c7) {
        assert.strictEqual(c7.id, 'CTRL_07_FAMILY_WALLET_LIABILITY');
        assert.strictEqual(c7.status, 'MATCHED');
        assert.strictEqual(c7.variance, 0);
      }

      recordPass('TC08: Subledger GL Audit Scorecard (all controls PASSED with 0 variance)');
    } catch (e) {
      recordFail('TC08: Subledger GL Audit Scorecard', e);
    }

    // TC09: Revenue realization by fee category and collection percentage
    try {
      const res = await makeRequest(
        'GET',
        `/api/v1/finance/reports/fee-collection-summary?schoolId=${schoolA.id}&campusId=${campusA1.id}&academicYearId=${academicYearA.id}`,
        null,
        bursarToken
      );
      if (res.status !== 200) {
        console.error('TC05 ERROR BODY:', res.data);
      }
      assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}`);
      const body = res.data;
      assert.strictEqual(body.success, true);
      assert.strictEqual(body.data.summary.totalInvoiced, 325000);
      assert.strictEqual(body.data.summary.totalCollected, 100000);
      assert.strictEqual(body.data.summary.totalOutstanding, 225000);
      assert.ok(Array.isArray(body.data.categories), 'Expected categories array');
      assert.strictEqual(body.data.categories.length, 2);

      const tuitionCat = body.data.categories.find((c) => c.category === 'TUITION');
      assert.ok(tuitionCat, 'Expected Tuition category');
      // Inv 1 tuition (150k) + Inv 2 tuition (150k) = 300,000
      assert.strictEqual(tuitionCat.invoicedAmount, 300000);

      const otherCat = body.data.categories.find((c) => c.category === 'OTHER');
      assert.ok(otherCat, 'Expected Other category');
      // Inv 1 uniform (25k) = 25,000
      assert.strictEqual(otherCat.invoicedAmount, 25000);

      recordPass('TC09: Fee collection & revenue realization summary by category');
    } catch (e) {
      recordFail('TC09: Fee collection & revenue realization summary', e);
    }

    // TC10: Multi-campus isolation enforcement
    try {
      // Payment 4 belongs to campusA2 (Annex). Bursar is scoped to campusA1.
      // Attempting to reconcile payment 4 should return 403 or 404 due to campus mismatch
      const res = await makeRequest(
        'POST',
        `/api/v1/finance/reconciliation/payments/${payment4.id}?schoolId=${schoolA.id}`,
        {
          status: 'RECONCILED',
          statementReference: 'STMT-ANNEX-CROSS',
        },
        bursarToken
      );
      assert.ok(
        res.status === 403 || res.status === 404,
        `Expected 403 or 404 due to campus isolation, got ${res.status}`
      );
      recordPass('TC10: Multi-campus isolation prevents Bursar from reconciling other campus payments');
    } catch (e) {
      recordFail('TC10: Multi-campus isolation', e);
    }

    // TC11: Cross-tenant boundary enforcement
    try {
      // Foreign tenant token attempting to query cashbook for Tenant A school
      const res = await makeRequest(
        'GET',
        `/api/v1/finance/reports/daily-cashbook?schoolId=${schoolA.id}&startDate=${todayStr}&campusId=${campusA1.id}`,
        null,
        foreignToken
      );
      // Because tenant B is in token, attempting to access schoolA throws 403 Forbidden
      assert.strictEqual(res.status, 403, `Expected 403 Forbidden for cross-tenant access, got ${res.status}`);
      recordPass('TC11: Cross-tenant boundary strictly prevents foreign tenant data leakage');
    } catch (e) {
      recordFail('TC11: Cross-tenant boundary enforcement', e);
    }

    // TC12: Teacher role lockout (403 Forbidden)
    try {
      const res1 = await makeRequest(
        'GET',
        `/api/v1/finance/reports/daily-cashbook?schoolId=${schoolA.id}&startDate=${todayStr}&campusId=${campusA1.id}`,
        null,
        teacherToken
      );
      assert.strictEqual(res1.status, 403, `Expected 403 for teacher on cashbook, got ${res1.status}`);

      const res2 = await makeRequest(
        'GET',
        `/api/v1/finance/reports/subledger-audit?schoolId=${schoolA.id}&campusId=${campusA1.id}`,
        null,
        teacherToken
      );
      assert.strictEqual(res2.status, 403, `Expected 403 for teacher on audit, got ${res2.status}`);

      const res3 = await makeRequest(
        'POST',
        `/api/v1/finance/reconciliation/payments/${payment1.id}?schoolId=${schoolA.id}`,
        { status: 'RECONCILED' },
        teacherToken
      );
      assert.strictEqual(res3.status, 403, `Expected 403 for teacher on reconcile action, got ${res3.status}`);

      recordPass('TC12: Teacher role lockout strictly enforced across all reconciliation & report endpoints');
    } catch (e) {
      recordFail('TC12: Teacher role lockout', e);
    }

    console.log(`\n=== TEST SUITE COMPLETED: ${passedTests}/${totalTests} TESTS PASSED ===\n`);
  } finally {
    if (serverProcess) {
      console.log('[TEARDOWN] Stopping test API server...');
      serverProcess.kill('SIGTERM');
    }
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error('CRITICAL TEST RUNNER ERROR:', err);
  process.exit(1);
});
