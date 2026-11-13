/**
 * SchoolOS v2 — Finance Vertical Stage 2 Phase 2D.2
 * Cashier Payment Engine & Allocation Services Integration Test Suite
 *
 * Dedicated Test Port: 3038
 * Target Database: schoolos_v2_test
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const { spawn } = require('child_process');
const path = require('path');
const {
  PrismaClient,
  PlatformRole,
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinPaymentVerificationMethod,
  FinPaymentReconciliationStatus,
  FinInvoiceStatus,
  FinJournalSourceType,
  FinAccountingPeriodStatus,
  FinAccountCategory,
  FinNormalBalance,
  StudentStatus,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3038;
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
  console.log('=== STARTING FINANCE STAGE 2 PHASE 2D.2 PAYMENTS & ALLOCATIONS TESTS ===\n');

  // Verify database identity
  const dbCheck = await prisma.$queryRaw`SELECT current_database() as db_name`;
  const activeDb = dbCheck[0].db_name;
  if (activeDb !== 'schoolos_v2_test') {
    throw new Error(`CRITICAL GUARDRAIL: Expected target database schoolos_v2_test, found: ${activeDb}`);
  }
  console.log(`[SAFETY CHECK] Verified live test database: ${activeDb}\n`);

  let serverProcess = null;

  async function startTestServer() {
    console.log(`[SETUP] Spawning test API server on port ${TEST_PORT} against schoolos_v2_test...`);
    const projectRoot = path.resolve(__dirname, '..');

    const env = {
      ...process.env,
      PORT: TEST_PORT.toString(),
      DATABASE_URL: TEST_DB_URL,
      JWT_SECRET: JWT_SECRET,
      NODE_ENV: 'test',
    };

    serverProcess = spawn('node', ['dist/main.js'], {
      cwd: projectRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    serverProcess.stderr.on('data', (chunk) => {
      const msg = chunk.toString();
      if (!msg.includes('ExperimentalWarning')) {
        console.error(`[API STDERR] ${msg}`);
      }
    });

    let attempts = 0;
    while (attempts < 30) {
      try {
        const res = await makeRequest('GET', '/api/v1/health');
        if (res.status === 200) {
          console.log(`[SETUP] Test API server is ready on port ${TEST_PORT}.\n`);
          return;
        }
      } catch (err) {
        // Retry
      }
      await new Promise((r) => setTimeout(r, 1000));
      attempts++;
    }
    throw new Error('Timed out waiting for test API server to start.');
  }

  await startTestServer();

  let passedTests = 0;
  let failedTests = 0;

  function recordPass(testName) {
    passedTests++;
    console.log(`  ✓ ${testName}`);
  }

  function recordFail(testName, error) {
    failedTests++;
    console.error(`  ✗ ${testName}`);
    console.error(`    Error: ${error.message}\n`);
  }

  const suffix = Date.now().toString().slice(-6);
  let tenantId, schoolId, campusAId, campusBId;
  let academicYearId, termId;
  let bursarUser, bursarToken;
  let campusABursarUser, campusABursarToken;
  let teacherUser, teacherToken;
  let foreignTenantId, foreignSchoolId, foreignBursarUser, foreignBursarToken;
  let student1, student2;
  let bankAccount, cashAccount, arAccount, unappliedAccount;
  let openPeriod;
  let invoice1, invoice2, invoiceCampusB;

  try {
    console.log('[SETUP] Provisioning isolated test fixtures in schoolos_v2_test...');

    // 1. Primary Tenant & School
    const tenant = await prisma.tenant.create({
      data: {
        name: `Stage 2D Tenant ${suffix}`,
        slug: `ten-2d-${suffix}`,
      },
    });
    tenantId = tenant.id;

    const school = await prisma.school.create({
      data: {
        tenantId,
        name: `Bursary Academy ${suffix}`,
        code: `BURS_${suffix}`,
      },
    });
    schoolId = school.id;

    // 2. Campuses
    const campusA = await prisma.campus.create({
      data: { tenantId, schoolId, name: `Main Campus ${suffix}`, code: `MAIN_${suffix}` },
    });
    campusAId = campusA.id;

    const campusB = await prisma.campus.create({
      data: { tenantId, schoolId, name: `Annex Campus ${suffix}`, code: `ANNEX_${suffix}` },
    });
    campusBId = campusB.id;

    // 3. Foreign Tenant & School (for isolation tests)
    const foreignTenant = await prisma.tenant.create({
      data: { name: `Foreign Tenant ${suffix}`, slug: `for-ten-${suffix}` },
    });
    foreignTenantId = foreignTenant.id;

    const foreignSchool = await prisma.school.create({
      data: { tenantId: foreignTenantId, name: `Foreign School ${suffix}`, code: `FOR_${suffix}` },
    });
    foreignSchoolId = foreignSchool.id;

    // 4. Chart of Accounts for School
    bankAccount = await prisma.finAccount.create({
      data: {
        tenantId,
        schoolId,
        code: '1010',
        name: 'School Operating Bank Account',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
      },
    });

    cashAccount = await prisma.finAccount.create({
      data: {
        tenantId,
        schoolId,
        code: '1020',
        name: 'Cash-in-Hand / Cashier Till',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
      },
    });

    arAccount = await prisma.finAccount.create({
      data: {
        tenantId,
        schoolId,
        code: '1200',
        name: 'Accounts Receivable',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
      },
    });

    unappliedAccount = await prisma.finAccount.create({
      data: {
        tenantId,
        schoolId,
        code: '2020',
        name: 'Unapplied Payments Clearing',
        category: FinAccountCategory.LIABILITY,
        normalBalance: FinNormalBalance.CREDIT,
      },
    });

    // 5. Academic Year, Term & Open Period
    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId,
        schoolId,
        name: `2026/2027 ${suffix}`,
        code: `AY-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
      },
    });
    academicYearId = academicYear.id;

    const term = await prisma.academicTerm.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        name: `Term 1 ${suffix}`,
        code: `T1-${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
      },
    });
    termId = term.id;

    openPeriod = await prisma.finAccountingPeriod.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        name: `Term 1 Period ${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        status: FinAccountingPeriodStatus.OPEN,
      },
    });

    // 6. Users & Roles
    const bursarRole =
      (await prisma.role.findFirst({ where: { code: 'BURSAR' } })) ||
      (await prisma.role.create({ data: { code: 'BURSAR', name: 'Bursar', isSystem: true } }));
    const teacherRole =
      (await prisma.role.findFirst({ where: { code: 'TEACHER' } })) ||
      (await prisma.role.create({ data: { code: 'TEACHER', name: 'Teacher', isSystem: true } }));

    bursarUser = await prisma.user.create({
      data: {
        email: `bursar-${suffix}@test.schoolos.ng`,
        passwordHash: 'hash',
        firstName: 'Head',
        lastName: 'Bursar',
        platformRole: PlatformRole.USER,
      },
    });
    const bursarMembership = await prisma.tenantMembership.create({
      data: { tenantId, userId: bursarUser.id },
    });
    await prisma.memberRoleAssignment.create({
      data: { membershipId: bursarMembership.id, roleId: bursarRole.id },
    });
    await prisma.userSchoolAccess.create({
      data: { tenantId, schoolId, userId: bursarUser.id },
    });
    bursarToken = createTestToken({ sub: bursarUser.id, email: bursarUser.email, tenantId });

    // Campus A Restricted Bursar
    campusABursarUser = await prisma.user.create({
      data: {
        email: `bursar-campusa-${suffix}@test.schoolos.ng`,
        passwordHash: 'hash',
        firstName: 'Campus A',
        lastName: 'Cashier',
        platformRole: PlatformRole.USER,
      },
    });
    const cABursarMembership = await prisma.tenantMembership.create({
      data: { tenantId, userId: campusABursarUser.id },
    });
    await prisma.memberRoleAssignment.create({
      data: { membershipId: cABursarMembership.id, roleId: bursarRole.id },
    });
    await prisma.userSchoolAccess.create({
      data: { tenantId, schoolId, campusId: campusAId, userId: campusABursarUser.id },
    });
    campusABursarToken = createTestToken({ sub: campusABursarUser.id, email: campusABursarUser.email, tenantId });

    // Teacher
    teacherUser = await prisma.user.create({
      data: {
        email: `teacher-${suffix}@test.schoolos.ng`,
        passwordHash: 'hash',
        firstName: 'Class',
        lastName: 'Teacher',
        platformRole: PlatformRole.USER,
      },
    });
    const teacherMembership = await prisma.tenantMembership.create({
      data: { tenantId, userId: teacherUser.id },
    });
    await prisma.memberRoleAssignment.create({
      data: { membershipId: teacherMembership.id, roleId: teacherRole.id },
    });
    await prisma.userSchoolAccess.create({
      data: { tenantId, schoolId, userId: teacherUser.id },
    });
    teacherToken = createTestToken({ sub: teacherUser.id, email: teacherUser.email, tenantId });

    // Foreign Bursar
    foreignBursarUser = await prisma.user.create({
      data: {
        email: `foreign-bursar-${suffix}@test.schoolos.ng`,
        passwordHash: 'hash',
        firstName: 'Foreign',
        lastName: 'Bursar',
        platformRole: PlatformRole.USER,
      },
    });
    const foreignMembership = await prisma.tenantMembership.create({
      data: { tenantId: foreignTenantId, userId: foreignBursarUser.id },
    });
    await prisma.memberRoleAssignment.create({
      data: { membershipId: foreignMembership.id, roleId: bursarRole.id },
    });
    await prisma.userSchoolAccess.create({
      data: { tenantId: foreignTenantId, schoolId: foreignSchoolId, userId: foreignBursarUser.id },
    });
    foreignBursarToken = createTestToken({ sub: foreignBursarUser.id, email: foreignBursarUser.email, tenantId: foreignTenantId });

    // 7. Students
    student1 = await prisma.student.create({
      data: {
        tenantId,
        schoolId,
        currentCampusId: campusAId,
        studentNumber: `STU1-${suffix}`,
        firstName: 'Chioma',
        lastName: 'Adeyemi',
        status: StudentStatus.ACTIVE,
      },
    });

    student2 = await prisma.student.create({
      data: {
        tenantId,
        schoolId,
        currentCampusId: campusAId,
        studentNumber: `STU2-${suffix}`,
        firstName: 'Emeka',
        lastName: 'Okafor',
        status: StudentStatus.ACTIVE,
      },
    });

    // 8. Open Invoices for Student 1
    invoice1 = await prisma.finInvoice.create({
      data: {
        tenantId,
        schoolId,
        campusId: campusAId,
        studentId: student1.id,
        academicYearId,
        termId,
        invoiceNumber: `INV-${suffix}-0001`,
        status: FinInvoiceStatus.ISSUED,
        dueDate: new Date('2026-10-15'),
        subtotalAmount: 100000.00,
        discountAmount: 0.00,
        totalAmount: 100000.00,
        paidAmount: 0.00,
        balanceRemaining: 100000.00,
        createdById: bursarUser.id,
      },
    });

    invoice2 = await prisma.finInvoice.create({
      data: {
        tenantId,
        schoolId,
        campusId: campusAId,
        studentId: student1.id,
        academicYearId,
        termId,
        invoiceNumber: `INV-${suffix}-0002`,
        status: FinInvoiceStatus.ISSUED,
        dueDate: new Date('2026-11-15'),
        subtotalAmount: 50000.00,
        discountAmount: 0.00,
        totalAmount: 50000.00,
        paidAmount: 0.00,
        balanceRemaining: 50000.00,
        createdById: bursarUser.id,
      },
    });

    invoiceCampusB = await prisma.finInvoice.create({
      data: {
        tenantId,
        schoolId,
        campusId: campusBId,
        studentId: student2.id,
        academicYearId,
        termId,
        invoiceNumber: `INV-${suffix}-0003`,
        status: FinInvoiceStatus.ISSUED,
        dueDate: new Date('2026-10-31'),
        subtotalAmount: 80000.00,
        discountAmount: 0.00,
        totalAmount: 80000.00,
        paidAmount: 0.00,
        balanceRemaining: 80000.00,
        createdById: bursarUser.id,
      },
    });

    console.log('[SETUP] Test fixtures seeded successfully.\n');

    // ========================================================================
    // SCENARIO 1: Cash Payment Recording & Immediate Confirmation
    // ========================================================================
    try {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/payments',
        {
          schoolId,
          campusId: campusAId,
          studentId: student1.id,
          channel: 'CASH',
          amount: 60000.00,
          payerName: 'Chief Adeyemi',
          payerRelationship: 'FATHER',
          allocations: [
            { invoiceId: invoice1.id, amount: 60000.00 },
          ],
        },
        bursarToken
      );

      assert.equal(res.status, 201, `Expected 201 Created, got ${res.status}`);
      assert.equal(res.data.success, true);
      const payment = res.data.data;
      assert.match(payment.paymentNumber, /^PMT-\d{4}-\d{6}$/);
      assert.equal(payment.settlementStatus, 'CONFIRMED');
      assert.equal(payment.verificationMethod, 'CASHIER_VERIFIED');
      assert.equal(Number(payment.amount), 60000.00);
      assert.equal(Number(payment.allocatedAmount), 60000.00);
      assert.equal(Number(payment.unallocatedAmount), 0.00);
      assert.ok(payment.journalEntryId, 'Expected journalEntryId to be linked');

      // Verify Invoice status update
      const updatedInv = await prisma.finInvoice.findUnique({ where: { id: invoice1.id } });
      assert.equal(Number(updatedInv.paidAmount), 60000.00);
      assert.equal(Number(updatedInv.balanceRemaining), 40000.00);
      assert.equal(updatedInv.status, 'PARTIALLY_PAID');

      // Verify GL Double Entry: Debit 1020 (60k), Credit 1200 (60k)
      const journal = await prisma.finJournalEntry.findUnique({
        where: { id: payment.journalEntryId },
        include: { lines: true },
      });
      assert.equal(journal.lines.length, 2);
      const debitLine = journal.lines.find((l) => Number(l.debit) > 0);
      const creditLine = journal.lines.find((l) => Number(l.credit) > 0);
      assert.equal(Number(debitLine.debit), 60000.00);
      assert.equal(debitLine.accountId, cashAccount.id);
      assert.equal(Number(creditLine.credit), 60000.00);
      assert.equal(creditLine.accountId, arAccount.id);

      recordPass('Scenario 1: Multi-Channel Cash Payment (Immediately Confirmed, Invoice Partially Settled, Balanced GL Entry)');
    } catch (e) {
      recordFail('Scenario 1: Multi-Channel Cash Payment', e);
    }

    // ========================================================================
    // SCENARIO 2: Bank Transfer Payment Recording (Pending Clearance)
    // ========================================================================
    let bankPaymentId;
    try {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/payments',
        {
          schoolId,
          campusId: campusAId,
          studentId: student1.id,
          channel: 'BANK_TRANSFER',
          amount: 80000.00,
          transactionReference: `GTB-TRF-${suffix}-001`,
          payerName: 'Mrs. Adeyemi',
          payerRelationship: 'MOTHER',
          notes: 'Bank transfer credit pending verification',
        },
        bursarToken
      );

      assert.equal(res.status, 201);
      const payment = res.data.data;
      assert.equal(payment.settlementStatus, 'PENDING_CLEARANCE');
      assert.equal(payment.channel, 'BANK_TRANSFER');
      assert.equal(Number(payment.amount), 80000.00);
      assert.equal(Number(payment.allocatedAmount), 0.00);
      assert.equal(Number(payment.unallocatedAmount), 80000.00);
      assert.equal(payment.journalEntryId, null, 'Unconfirmed transfer should not have journal entry yet');
      bankPaymentId = payment.id;

      // Verify that pending payment has NOT prematurely reduced invoice balances
      const checkInv1 = await prisma.finInvoice.findUnique({ where: { id: invoice1.id } });
      assert.equal(Number(checkInv1.paidAmount), 60000.00, 'Pending transfer must not reduce invoice balance');
      assert.equal(Number(checkInv1.balanceRemaining), 40000.00);

      recordPass('Scenario 2: Multi-Channel Bank Transfer (Pending Clearance, Mandatory Reference)');
    } catch (e) {
      recordFail('Scenario 2: Multi-Channel Bank Transfer', e);
    }

    // ========================================================================
    // SCENARIO 3: Idempotency Protection
    // ========================================================================
    try {
      const idempKey = `idemp-test-${suffix}-001`;
      const res1 = await makeRequest(
        'POST',
        '/api/v1/finance/payments',
        {
          schoolId,
          campusId: campusAId,
          studentId: student1.id,
          channel: 'CASH',
          amount: 15000.00,
          idempotencyKey: idempKey,
          payerName: 'Chief Adeyemi',
        },
        bursarToken
      );
      assert.equal(res1.status, 201);
      const p1 = res1.data.data;

      // Replay identical request
      const res2 = await makeRequest(
        'POST',
        '/api/v1/finance/payments',
        {
          schoolId,
          campusId: campusAId,
          studentId: student1.id,
          channel: 'CASH',
          amount: 15000.00,
          idempotencyKey: idempKey,
          payerName: 'Chief Adeyemi',
        },
        bursarToken
      );

      assert.equal(res2.status, 201);
      assert.equal(res2.data.data.id, p1.id);
      assert.equal(res2.data.data.isIdempotentReplay, true);

      // Verify no duplicate sequence or record in DB
      const count = await prisma.finPayment.count({
        where: { schoolId, idempotencyKey: idempKey },
      });
      assert.equal(count, 1);

      // Verify no duplicate journal was posted on idempotent replay
      const journalsCount = await prisma.finJournalEntry.count({
        where: { sourceType: 'PAYMENT', sourceId: p1.id },
      });
      assert.equal(journalsCount, 1, 'Idempotent replay must not post duplicate journal entry');

      recordPass('Scenario 3: Idempotency Protection (Idempotent Replay Prevents Duplicate Payments & Sequences)');
    } catch (e) {
      recordFail('Scenario 3: Idempotency Protection', e);
    }

    // ========================================================================
    // SCENARIO 4: Transaction Reference Duplicate Collision Rejection
    // ========================================================================
    try {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/payments',
        {
          schoolId,
          campusId: campusAId,
          studentId: student2.id,
          channel: 'BANK_TRANSFER',
          amount: 25000.00,
          transactionReference: `GTB-TRF-${suffix}-001`, // Collision with Scenario 2!
          payerName: 'Mr. Okafor',
        },
        bursarToken
      );

      assert.equal(res.status, 409, `Expected 409 Conflict, got ${res.status}`);
      recordPass('Scenario 4: Transaction Reference Collision (Rejects Duplicate Reference per School with 409)');
    } catch (e) {
      recordFail('Scenario 4: Transaction Reference Collision', e);
    }

    // ========================================================================
    // SCENARIO 5: Settlement Confirmation Workflow
    // ========================================================================
    try {
      const res = await makeRequest(
        'POST',
        `/api/v1/finance/payments/${bankPaymentId}/confirm`,
        {
          verificationMethod: 'BURSAR_CLEARED',
          notes: 'Bank statement line matched on page 2',
        },
        bursarToken
      );

      assert.equal(res.status, 200);
      assert.equal(res.data.data.settlementStatus, 'CONFIRMED');
      assert.equal(res.data.data.verificationMethod, 'BURSAR_CLEARED');
      assert.ok(res.data.data.journalEntryId, 'Confirmed payment should now have journalEntryId');

      // Verify GL Entry: Debit 1010 Bank (80k), Credit 2020 Unapplied Clearing (80k)
      const journal = await prisma.finJournalEntry.findUnique({
        where: { id: res.data.data.journalEntryId },
        include: { lines: true },
      });
      assert.equal(journal.lines.length, 2);
      const debitLine = journal.lines.find((l) => Number(l.debit) > 0);
      const creditLine = journal.lines.find((l) => Number(l.credit) > 0);
      assert.equal(Number(debitLine.debit), 80000.00);
      assert.equal(debitLine.accountId, bankAccount.id);
      assert.equal(Number(creditLine.credit), 80000.00);
      assert.equal(creditLine.accountId, unappliedAccount.id);

      // Verify idempotent re-confirmation prevents duplicate journal entries or re-posting
      const resReplay = await makeRequest(
        'POST',
        `/api/v1/finance/payments/${bankPaymentId}/confirm`,
        { verificationMethod: 'BURSAR_CLEARED' },
        bursarToken
      );
      assert.equal(resReplay.status, 200);
      assert.equal(resReplay.data.data.isAlreadyConfirmed, true);
      const bankJournals = await prisma.finJournalEntry.count({
        where: { sourceType: 'PAYMENT', sourceId: bankPaymentId },
      });
      assert.equal(bankJournals, 1, 'Confirmation replay must not create duplicate journal entry');

      recordPass('Scenario 5: Settlement Confirmation (Transitions to CONFIRMED, Credits Account 2020 Unapplied)');
    } catch (e) {
      recordFail('Scenario 5: Settlement Confirmation', e);
    }

    // ========================================================================
    // SCENARIO 6 & 7: Overpayment Handling (Full Amount Preserved, No Wallets)
    // ========================================================================
    let overpaymentId;
    try {
      // Invoice 1 remaining balance is 40,000 (after 60,000 paid in Scenario 1)
      // Customer pays 70,000 cash targeting Invoice 1 -> 40,000 settles invoice, 30,000 is unapplied
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/payments',
        {
          schoolId,
          campusId: campusAId,
          studentId: student1.id,
          channel: 'CASH',
          amount: 70000.00,
          payerName: 'Chief Adeyemi',
          allocations: [
            { invoiceId: invoice1.id, amount: 40000.00 },
          ],
        },
        bursarToken
      );

      assert.equal(res.status, 201);
      const payment = res.data.data;
      assert.equal(Number(payment.amount), 70000.00);
      assert.equal(Number(payment.allocatedAmount), 40000.00);
      assert.equal(Number(payment.unallocatedAmount), 30000.00);
      overpaymentId = payment.id;

      // Invoice 1 is now fully settled (100,000 paid, 0 remaining)
      const settledInv = await prisma.finInvoice.findUnique({ where: { id: invoice1.id } });
      assert.equal(Number(settledInv.paidAmount), 100000.00);
      assert.equal(Number(settledInv.balanceRemaining), 0.00);
      assert.equal(settledInv.status, 'PAID');

      // Verify GL Entry: Debit 1020 (70k), Credit 1200 (40k), Credit 2020 (30k)
      const journal = await prisma.finJournalEntry.findUnique({
        where: { id: payment.journalEntryId },
        include: { lines: true },
      });
      assert.equal(journal.lines.length, 3);
      const debitTotal = journal.lines.reduce((s, l) => s + Number(l.debit), 0);
      const creditTotal = journal.lines.reduce((s, l) => s + Number(l.credit), 0);
      assert.equal(debitTotal, 70000.00);
      assert.equal(creditTotal, 70000.00);

      recordPass('Scenario 6: Overpayment Handling (Invoice Fully Settled, Excess 30k Held in Account 2020, No Wallets)');
    } catch (e) {
      recordFail('Scenario 6: Overpayment Handling', e);
    }

    // ========================================================================
    // SCENARIO 7: Fund Conservation Invariant Verification on Overpayment Record
    // ========================================================================
    try {
      const pmtDb = await prisma.finPayment.findUnique({ where: { id: overpaymentId } });
      assert.ok(pmtDb, 'Expected overpayment record to exist in database');
      const totalAmount = Number(pmtDb.amount);
      const allocated = Number(pmtDb.allocatedAmount);
      const unallocated = Number(pmtDb.unallocatedAmount);
      const refunded = Number(pmtDb.refundedAmount);

      assert.equal(
        totalAmount,
        allocated + unallocated + refunded,
        'Database fund conservation invariant violated: amount must equal allocated + unallocated + refunded'
      );
      assert.equal(allocated, 40000.00);
      assert.equal(unallocated, 30000.00);
      assert.equal(refunded, 0.00);

      recordPass('Scenario 7: Fund Conservation Invariant (amount = allocatedAmount + unallocatedAmount + refundedAmount)');
    } catch (e) {
      recordFail('Scenario 7: Fund Conservation Invariant', e);
    }

    // ========================================================================
    // SCENARIO 8: Auto-Allocation FIFO
    // ========================================================================
    try {
      // Invoice 2 has balance of 50,000
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/payments',
        {
          schoolId,
          campusId: campusAId,
          studentId: student1.id,
          channel: 'CASH',
          amount: 35000.00,
          payerName: 'Chief Adeyemi',
          autoAllocate: true,
        },
        bursarToken
      );

      assert.equal(res.status, 201);
      assert.equal(Number(res.data.data.allocatedAmount), 35000.00);
      assert.equal(Number(res.data.data.unallocatedAmount), 0.00);

      // Invoice 2 should now have 35,000 paid, 15,000 remaining
      const inv2 = await prisma.finInvoice.findUnique({ where: { id: invoice2.id } });
      assert.equal(Number(inv2.paidAmount), 35000.00);
      assert.equal(Number(inv2.balanceRemaining), 15000.00);
      assert.equal(inv2.status, 'PARTIALLY_PAID');

      recordPass('Scenario 8: Auto-Allocation FIFO (Chronologically Allocates Open Invoices Automatically)');
    } catch (e) {
      recordFail('Scenario 8: Auto-Allocation FIFO', e);
    }

    // ========================================================================
    // SCENARIO 9: Post-Settlement Allocation from Unapplied Credit
    // ========================================================================
    try {
      // Overpayment in Scenario 6/7 had 30,000 unallocated
      // Allocate 15,000 to Invoice 2 (remaining balance was 15,000)
      const res = await makeRequest(
        'POST',
        `/api/v1/finance/payments/${overpaymentId}/allocate`,
        {
          allocations: [
            { invoiceId: invoice2.id, amount: 15000.00 },
          ],
          notes: 'Applying unapplied credit to Term 1 fee',
        },
        bursarToken
      );

      assert.equal(res.status, 200);
      assert.equal(Number(res.data.data.allocatedAmount), 55000.00); // 40k initial + 15k
      assert.equal(Number(res.data.data.unallocatedAmount), 15000.00); // 30k initial - 15k

      // Invoice 2 is now fully paid!
      const inv2 = await prisma.finInvoice.findUnique({ where: { id: invoice2.id } });
      assert.equal(Number(inv2.paidAmount), 50000.00);
      assert.equal(Number(inv2.balanceRemaining), 0.00);
      assert.equal(inv2.status, 'PAID');

      // Verify balanced re-allocation GL entry: Debit 2020 (15k), Credit 1200 (15k)
      const reallocJournal = await prisma.finJournalEntry.findFirst({
        where: {
          sourceType: 'PAYMENT',
          sourceId: overpaymentId,
          lines: { some: { accountId: unappliedAccount.id, debit: { gt: 0 } } },
        },
        include: { lines: true },
      });
      assert.ok(reallocJournal, 'Expected re-allocation journal entry to exist');
      assert.equal(reallocJournal.lines.length, 2);
      const drLine = reallocJournal.lines.find((l) => Number(l.debit) > 0);
      const crLine = reallocJournal.lines.find((l) => Number(l.credit) > 0);
      assert.equal(Number(drLine.debit), 15000.00);
      assert.equal(drLine.accountId, unappliedAccount.id);
      assert.equal(Number(crLine.credit), 15000.00);
      assert.equal(crLine.accountId, arAccount.id);

      recordPass('Scenario 9: Post-Settlement Allocation (Discharges Account 2020 to Settle Invoice 2)');
    } catch (e) {
      recordFail('Scenario 9: Post-Settlement Allocation', e);
    }

    // ========================================================================
    // SCENARIO 10: Allocation Ceiling Protection
    // ========================================================================
    try {
      // Overpayment has 15,000 remaining unallocated. Attempt to allocate 20,000.
      const res = await makeRequest(
        'POST',
        `/api/v1/finance/payments/${overpaymentId}/allocate`,
        {
          allocations: [
            { invoiceId: invoice1.id, amount: 20000.00 },
          ],
        },
        bursarToken
      );

      assert.equal(res.status, 400, `Expected 400 Bad Request, got ${res.status}`);
      recordPass('Scenario 10: Allocation Ceiling Protection (Rejects Over-Allocation Exceeding Unapplied Funds)');
    } catch (e) {
      recordFail('Scenario 10: Allocation Ceiling Protection', e);
    }

    // ========================================================================
    // SCENARIO 11: Cross-Student Allocation Guard
    // ========================================================================
    try {
      // Attempt to allocate Student 1's overpayment to Student 2's Invoice (invoiceCampusB)
      const res = await makeRequest(
        'POST',
        `/api/v1/finance/payments/${overpaymentId}/allocate`,
        {
          allocations: [
            { invoiceId: invoiceCampusB.id, amount: 10000.00 },
          ],
        },
        bursarToken
      );

      assert.equal(res.status, 400);
      recordPass('Scenario 11: Cross-Student Allocation Guard (Rejects Allocating to Another Student Invoice)');
    } catch (e) {
      recordFail('Scenario 11: Cross-Student Allocation Guard', e);
    }

    // ========================================================================
    // SCENARIO 12: Cross-Campus Allocation Guard
    // ========================================================================
    try {
      // Create student in Campus B
      const studentCampusB = await prisma.student.create({
        data: {
          tenantId,
          schoolId,
          currentCampusId: campusBId,
          studentNumber: `STU-CB-${suffix}`,
          firstName: 'Campus B',
          lastName: 'Student',
          status: StudentStatus.ACTIVE,
        },
      });

      // Invoice in Campus B
      const invCB = await prisma.finInvoice.create({
        data: {
          tenantId,
          schoolId,
          campusId: campusBId,
          studentId: studentCampusB.id,
          academicYearId,
          termId,
          invoiceNumber: `INV-${suffix}-CB-001`,
          status: FinInvoiceStatus.ISSUED,
          dueDate: new Date('2026-11-30'),
          subtotalAmount: 30000.00,
          discountAmount: 0.00,
          totalAmount: 30000.00,
          paidAmount: 0.00,
          balanceRemaining: 30000.00,
          createdById: bursarUser.id,
        },
      });

      // Attempt to record payment with Campus A targeting Campus B invoice
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/payments',
        {
          schoolId,
          campusId: campusAId,
          studentId: studentCampusB.id,
          channel: 'CASH',
          amount: 20000.00,
          payerName: 'Parent B',
          allocations: [
            { invoiceId: invCB.id, amount: 20000.00 },
          ],
        },
        bursarToken
      );

      assert.equal(res.status, 400);
      recordPass('Scenario 12: Cross-Campus Allocation Guard (Rejects Cross-Campus Payment-to-Invoice Allocation)');
    } catch (e) {
      recordFail('Scenario 12: Cross-Campus Allocation Guard', e);
    }

    // ========================================================================
    // SCENARIO 13: Role-Based Access Control (Teacher Lockout)
    // ========================================================================
    try {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/payments',
        {
          schoolId,
          studentId: student1.id,
          channel: 'CASH',
          amount: 10000.00,
          payerName: 'Parent',
        },
        teacherToken
      );

      assert.equal(res.status, 403, `Expected 403 Forbidden for Teacher, got ${res.status}`);
      recordPass('Scenario 13: Role-Based Access Control (Teacher Role Strictly Forbidden from Recording Payments)');
    } catch (e) {
      recordFail('Scenario 13: Role-Based Access Control', e);
    }

    // ========================================================================
    // SCENARIO 14: Campus Scoping Isolation
    // ========================================================================
    try {
      // Campus A restricted bursar attempts to record payment for Campus B
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/payments',
        {
          schoolId,
          campusId: campusBId, // Foreign campus!
          studentId: student2.id,
          channel: 'CASH',
          amount: 10000.00,
          payerName: 'Parent B',
        },
        campusABursarToken
      );

      assert.equal(res.status, 403, `Expected 403 Forbidden for Campus A Bursar accessing Campus B, got ${res.status}`);
      recordPass('Scenario 14: Campus Scoping Isolation (Rejects Campus-Scoped User Crossing Campus Boundaries)');
    } catch (e) {
      recordFail('Scenario 14: Campus Scoping Isolation', e);
    }

    // ========================================================================
    // SCENARIO 15: Cross-Tenant Isolation
    // ========================================================================
    try {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/payments',
        {
          schoolId,
          studentId: student1.id,
          channel: 'CASH',
          amount: 10000.00,
          payerName: 'Parent',
        },
        foreignBursarToken
      );

      assert.equal(res.status, 403, `Expected 403 Forbidden for Foreign Tenant, got ${res.status}`);
      recordPass('Scenario 15: Cross-Tenant Isolation (Foreign Tenant Bursar Blocked from School A)');
    } catch (e) {
      recordFail('Scenario 15: Cross-Tenant Isolation', e);
    }

    // ========================================================================
    // SCENARIO 16: Payment Query & Filtering
    // ========================================================================
    try {
      const res = await makeRequest(
        'GET',
        `/api/v1/finance/payments?schoolId=${schoolId}&studentId=${student1.id}`,
        null,
        bursarToken
      );

      assert.equal(res.status, 200);
      assert.equal(res.data.success, true);
      assert.ok(Array.isArray(res.data.data.data));
      assert.ok(res.data.data.meta.total >= 4);
      assert.ok(res.data.data.data.every((p) => p.studentId === student1.id));

      recordPass('Scenario 16: Payment Query & Filtering (Paginated Results Scoped to School & Student)');
    } catch (e) {
      recordFail('Scenario 16: Payment Query & Filtering', e);
    }

  } finally {
    console.log('\n[TEARDOWN] Stopping test API server...');
    if (serverProcess) {
      serverProcess.kill('SIGTERM');
    }
  }

  console.log('====================================================');
  console.log(`FINANCE STAGE 2 PHASE 2D.2 TEST RESULTS:`);
  console.log(`  PASSED: ${passedTests} / 16`);
  console.log(`  FAILED: ${failedTests} / 16`);
  console.log('====================================================\n');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('[FATAL TEST ERROR]', err);
  process.exit(1);
});
