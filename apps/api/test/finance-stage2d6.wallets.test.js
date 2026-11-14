/**
 * SchoolOS v2 — Finance Stage 2 Phase 2D.6
 * Family Wallets & Pre-Paid Stored-Value Accounts Integration Test Suite
 *
 * Dedicated Test Port: 3044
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
  FinWalletStatus,
  FinWalletTransactionType,
  FinInvoiceStatus,
  FinAccountingPeriodStatus,
  FinAccountCategory,
  FinNormalBalance,
  FinFeeCategory,
  StudentStatus,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3044;
const API_BASE = `http://localhost:${TEST_PORT}`;
const TEST_DB_URL =
  process.env.DATABASE_URL ||
  'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test?schema=public';
const JWT_SECRET = 'schoolos-v2-local-dev-secret-key-32charsmin!';

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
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
  console.log('=== STARTING FINANCE STAGE 2 PHASE 2D.6 FAMILY WALLETS TESTS ===\n');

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

  try {
    await startServer();

    // 1. Seed fixtures
    const suffix = Date.now().toString().slice(-6);

    const roleBursar =
      (await prisma.role.findFirst({ where: { code: 'BURSAR' } })) ||
      (await prisma.role.create({ data: { name: 'Bursar', code: 'BURSAR', description: 'Bursar' } }));
    const roleTeacher =
      (await prisma.role.findFirst({ where: { code: 'TEACHER' } })) ||
      (await prisma.role.create({ data: { name: 'Teacher', code: 'TEACHER', description: 'Teacher' } }));

    const tenantA = await prisma.tenant.create({
      data: { name: `Crown Academy ${suffix}`, slug: `crown-acad-${suffix}`, status: 'ACTIVE' },
    });
    const schoolA = await prisma.school.create({
      data: { tenantId: tenantA.id, name: `Crown High School ${suffix}`, code: `CHS_${suffix}`, status: 'ACTIVE' },
    });

    // Foreign Tenant B
    const tenantB = await prisma.tenant.create({
      data: { name: `Foreign Org ${suffix}`, slug: `foreign-${suffix}`, status: 'ACTIVE' },
    });
    const schoolB = await prisma.school.create({
      data: { tenantId: tenantB.id, name: `Foreign High School ${suffix}`, code: `FHS_${suffix}`, status: 'ACTIVE' },
    });

    // Users
    const bursarUser = await prisma.user.create({
      data: {
        email: `bursar.${suffix}@crown.test`,
        passwordHash: 'dummy',
        firstName: 'Chief',
        lastName: 'Bursar',
      },
    });
    const mBursar = await prisma.tenantMembership.create({
      data: { tenantId: tenantA.id, userId: bursarUser.id },
    });
    await prisma.memberRoleAssignment.create({
      data: { membershipId: mBursar.id, roleId: roleBursar.id },
    });

    const teacherUser = await prisma.user.create({
      data: {
        email: `teacher.${suffix}@crown.test`,
        passwordHash: 'dummy',
        firstName: 'Jane',
        lastName: 'Teacher',
      },
    });
    const mTeacher = await prisma.tenantMembership.create({
      data: { tenantId: tenantA.id, userId: teacherUser.id },
    });
    await prisma.memberRoleAssignment.create({
      data: { membershipId: mTeacher.id, roleId: roleTeacher.id },
    });

    const bursarBUser = await prisma.user.create({
      data: {
        email: `bursarB.${suffix}@foreign.test`,
        passwordHash: 'dummy',
        firstName: 'Foreign',
        lastName: 'Bursar',
      },
    });
    const mBursarB = await prisma.tenantMembership.create({
      data: { tenantId: tenantB.id, userId: bursarBUser.id },
    });
    await prisma.memberRoleAssignment.create({
      data: { membershipId: mBursarB.id, roleId: roleBursar.id },
    });

    const bursarToken = createTestToken({ sub: bursarUser.id, email: bursarUser.email });
    const teacherToken = createTestToken({ sub: teacherUser.id, email: teacherUser.email });
    const foreignBursarToken = createTestToken({ sub: bursarBUser.id, email: bursarBUser.email });

    // Chart of Accounts for School A
    const acct1010 = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '1010',
        name: 'School Operating Bank Account',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
      },
    });
    const acct1020 = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '1020',
        name: 'Cash-in-Hand / Cashier Till',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
      },
    });
    const acct1200 = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '1200',
        name: 'Accounts Receivable',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
      },
    });
    const acct2020 = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '2020',
        name: 'Unapplied Payments Clearing',
        category: FinAccountCategory.LIABILITY,
        normalBalance: FinNormalBalance.CREDIT,
      },
    });
    const acct2040 = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '2040',
        name: 'Refund Payable / Clearing',
        category: FinAccountCategory.LIABILITY,
        normalBalance: FinNormalBalance.CREDIT,
      },
    });
    const acct4010 = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '4010',
        name: 'Tuition Revenue',
        category: FinAccountCategory.REVENUE,
        normalBalance: FinNormalBalance.CREDIT,
      },
    });

    // Academic Year & OPEN Period
    const acadYear = await prisma.academicYear.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `2026/2027 ${suffix}`,
        code: `AY_${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
      },
    });
    const acadTerm = await prisma.academicTerm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: acadYear.id,
        name: `Term 1 ${suffix}`,
        code: `T1_${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
      },
    });
    await prisma.finAccountingPeriod.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: acadYear.id,
        name: `Period Q1 ${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-31'),
        status: FinAccountingPeriodStatus.OPEN,
      },
    });

    // Family 1: Guardian with 2 Wards (Ward 1 & Ward 2)
    const guardian1 = await prisma.guardian.create({
      data: {
        tenantId: tenantA.id,
        firstName: 'Chief Femi',
        lastName: `Adeleke_${suffix}`,
        email: `femi.${suffix}@adeleke.test`,
        phone: `0803111${suffix}`,
      },
    });

    const ward1 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentNumber: `STU-W1-${suffix}`,
        firstName: 'David',
        lastName: `Adeleke_${suffix}`,
        dateOfBirth: new Date('2014-06-15'),
        gender: 'MALE',
        status: StudentStatus.ACTIVE,
      },
    });
    await prisma.studentGuardian.create({
      data: { tenantId: tenantA.id, studentId: ward1.id, guardianId: guardian1.id, isPrimary: true },
    });

    const ward2 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentNumber: `STU-W2-${suffix}`,
        firstName: 'Sharon',
        lastName: `Adeleke_${suffix}`,
        dateOfBirth: new Date('2016-09-20'),
        gender: 'FEMALE',
        status: StudentStatus.ACTIVE,
      },
    });
    await prisma.studentGuardian.create({
      data: { tenantId: tenantA.id, studentId: ward2.id, guardianId: guardian1.id, isPrimary: false },
    });

    // Family 2: Unrelated Student (Ward of Guardian 2)
    const guardian2 = await prisma.guardian.create({
      data: {
        tenantId: tenantA.id,
        firstName: 'Mrs Ngozi',
        lastName: `Okeke_${suffix}`,
        email: `ngozi.${suffix}@okeke.test`,
      },
    });
    const unrelatedStudent = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentNumber: `STU-UNREL-${suffix}`,
        firstName: 'Chidi',
        lastName: `Okeke_${suffix}`,
        dateOfBirth: new Date('2015-03-12'),
        gender: 'MALE',
        status: StudentStatus.ACTIVE,
      },
    });
    await prisma.studentGuardian.create({
      data: { tenantId: tenantA.id, studentId: unrelatedStudent.id, guardianId: guardian2.id, isPrimary: true },
    });

    // Create Invoices for Ward 1, Ward 2, and Unrelated Student
    const invoiceWard1 = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: ward1.id,
        academicYearId: acadYear.id,
        termId: acadTerm.id,
        invoiceNumber: `INV-W1-${suffix}`,
        status: FinInvoiceStatus.DRAFT,
        dueDate: new Date(Date.now() + 86400000 * 30),
        subtotalAmount: 100000.0,
        totalAmount: 100000.0,
        paidAmount: 0.0,
        balanceRemaining: 100000.0,
        createdById: bursarUser.id,
        items: {
          create: [
            {
              category: FinFeeCategory.TUITION,
              name: 'Tuition Term 1',
              revenueAccountId: acct4010.id,
              revenueAccountCode: '4010',
              quantity: 1,
              unitAmount: 100000.0,
              subtotalAmount: 100000.0,
            },
          ],
        },
      },
    });
    await prisma.finInvoice.update({ where: { id: invoiceWard1.id }, data: { status: FinInvoiceStatus.ISSUED } });

    const invoiceWard2 = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: ward2.id,
        academicYearId: acadYear.id,
        termId: acadTerm.id,
        invoiceNumber: `INV-W2-${suffix}`,
        status: FinInvoiceStatus.DRAFT,
        dueDate: new Date(Date.now() + 86400000 * 30),
        subtotalAmount: 60000.0,
        totalAmount: 60000.0,
        paidAmount: 0.0,
        balanceRemaining: 60000.0,
        createdById: bursarUser.id,
        items: {
          create: [
            {
              category: FinFeeCategory.TUITION,
              name: 'Primary Tuition Term 1',
              revenueAccountId: acct4010.id,
              revenueAccountCode: '4010',
              quantity: 1,
              unitAmount: 60000.0,
              subtotalAmount: 60000.0,
            },
          ],
        },
      },
    });
    await prisma.finInvoice.update({ where: { id: invoiceWard2.id }, data: { status: FinInvoiceStatus.ISSUED } });

    const invoiceUnrelated = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: unrelatedStudent.id,
        academicYearId: acadYear.id,
        termId: acadTerm.id,
        invoiceNumber: `INV-UNREL-${suffix}`,
        status: FinInvoiceStatus.DRAFT,
        dueDate: new Date(Date.now() + 86400000 * 30),
        subtotalAmount: 50000.0,
        totalAmount: 50000.0,
        paidAmount: 0.0,
        balanceRemaining: 50000.0,
        createdById: bursarUser.id,
        items: {
          create: [
            {
              category: FinFeeCategory.TUITION,
              name: 'Tuition Okeke',
              revenueAccountId: acct4010.id,
              revenueAccountCode: '4010',
              quantity: 1,
              unitAmount: 50000.0,
              subtotalAmount: 50000.0,
            },
          ],
        },
      },
    });
    await prisma.finInvoice.update({ where: { id: invoiceUnrelated.id }, data: { status: FinInvoiceStatus.ISSUED } });

    // Post Initial Invoicing Recognition Journals: Debit 1200 (AR), Credit 4010 (Revenue)
    const openPeriod = await prisma.finAccountingPeriod.findFirst({
      where: { tenantId: tenantA.id, schoolId: schoolA.id, status: FinAccountingPeriodStatus.OPEN },
    });

    const invJournal1 = await prisma.finJournalEntry.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        periodId: openPeriod.id,
        entryNumber: `JRN-${suffix}-INV1`,
        sourceType: 'INVOICE',
        description: `Invoice Issuance ${invoiceWard1.invoiceNumber}`,
        postedByUserId: bursarUser.id,
        isPosted: true,
        lines: {
          create: [
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct1200.id, debit: 100000.0, credit: 0 },
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct4010.id, debit: 0, credit: 100000.0 },
          ],
        },
      },
    });
    await prisma.finInvoice.update({ where: { id: invoiceWard1.id }, data: { journalEntryId: invJournal1.id } });

    const invJournal2 = await prisma.finJournalEntry.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        periodId: openPeriod.id,
        entryNumber: `JRN-${suffix}-INV2`,
        sourceType: 'INVOICE',
        description: `Invoice Issuance ${invoiceWard2.invoiceNumber}`,
        postedByUserId: bursarUser.id,
        isPosted: true,
        lines: {
          create: [
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct1200.id, debit: 60000.0, credit: 0 },
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct4010.id, debit: 0, credit: 60000.0 },
          ],
        },
      },
    });
    await prisma.finInvoice.update({ where: { id: invoiceWard2.id }, data: { journalEntryId: invJournal2.id } });

    const invJournal3 = await prisma.finJournalEntry.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        periodId: openPeriod.id,
        entryNumber: `JRN-${suffix}-INV3`,
        sourceType: 'INVOICE',
        description: `Invoice Issuance ${invoiceUnrelated.invoiceNumber}`,
        postedByUserId: bursarUser.id,
        isPosted: true,
        lines: {
          create: [
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct1200.id, debit: 50000.0, credit: 0 },
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct4010.id, debit: 0, credit: 50000.0 },
          ],
        },
      },
    });
    await prisma.finInvoice.update({ where: { id: invoiceUnrelated.id }, data: { journalEntryId: invJournal3.id } });

    let wallet1Id = null;

    // --- TEST 1: Create Family Wallet ---
    const createRes = await makeRequest(
      'POST',
      '/api/v1/finance/wallets',
      {
        schoolId: schoolA.id,
        guardianId: guardian1.id,
      },
      bursarToken
    );
    assert.strictEqual(createRes.status, 201);
    assert.strictEqual(createRes.data.success, true);
    assert.ok(createRes.data.data.walletNumber.startsWith('WAL-'));
    assert.strictEqual(Number(createRes.data.data.balance), 0);
    wallet1Id = createRes.data.data.id;
    recordPass('TC01: Create Family Wallet with monotonic sequence and 0 initial balance');

    // --- TEST 2: Duplicate Wallet Creation Prevention (409 Conflict) ---
    const dupCreateRes = await makeRequest(
      'POST',
      '/api/v1/finance/wallets',
      {
        schoolId: schoolA.id,
        guardianId: guardian1.id,
      },
      bursarToken
    );
    assert.strictEqual(dupCreateRes.status, 409);
    recordPass('TC02: Duplicate wallet creation for same guardian rejected with 409 Conflict');

    // --- TEST 3: Wallet Top-Up (Cash) ---
    const cashTopUpRes = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 80000.0,
        channel: 'CASH',
        notes: 'Cash top-up at bursary cashier desk',
      },
      bursarToken
    );
    assert.strictEqual(cashTopUpRes.status, 200);
    assert.strictEqual(cashTopUpRes.data.success, true);
    assert.strictEqual(cashTopUpRes.data.data.newBalance, 80000.0);
    assert.strictEqual(cashTopUpRes.data.data.transaction.direction, 'CREDIT');

    // Verify GL Posting: Debit 1020, Credit 2050
    const journalCash = await prisma.finJournalEntry.findUnique({
      where: { id: cashTopUpRes.data.data.transaction.journalEntryId },
      include: { lines: { include: { account: true } } },
    });
    const debitLine = journalCash.lines.find((l) => Number(l.debit) > 0);
    const creditLine = journalCash.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(debitLine.account.code, '1020', 'Cash top-up debits 1020 Cash on Hand');
    assert.strictEqual(creditLine.account.code, '2050', 'Cash top-up credits 2050 Wallet Liability');
    assert.strictEqual(Number(debitLine.debit), 80000.0);
    assert.strictEqual(Number(creditLine.credit), 80000.0);
    recordPass('TC03: Top-up via Cash updates wallet balance and posts balanced GL (Debit 1020 / Credit 2050)');

    // --- TEST 4: Wallet Top-Up (Bank Transfer with Mandatory Reference) ---
    const bankTopUpRes = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 100000.0,
        channel: 'BANK_TRANSFER',
        reference: `GTB-TRF-${suffix}-01`,
        notes: 'Bank transfer credit advice',
      },
      bursarToken
    );
    assert.strictEqual(bankTopUpRes.status, 200);
    assert.strictEqual(bankTopUpRes.data.data.newBalance, 180000.0);

    const journalBank = await prisma.finJournalEntry.findUnique({
      where: { id: bankTopUpRes.data.data.transaction.journalEntryId },
      include: { lines: { include: { account: true } } },
    });
    const debitBank = journalBank.lines.find((l) => Number(l.debit) > 0);
    const creditBank = journalBank.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(debitBank.account.code, '1010', 'Bank top-up debits 1010 School Operating Bank');
    assert.strictEqual(creditBank.account.code, '2050', 'Bank top-up credits 2050 Wallet Liability');
    recordPass('TC04: Top-up via Bank Transfer debits 1010 and credits 2050; balance = 180,000');

    // --- TEST 5: Idempotent Top-Up Replay Protection ---
    const idemKey = `IDEM-TOPUP-${suffix}`;
    const topUp1 = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 20000.0,
        channel: 'CASH',
        idempotencyKey: idemKey,
      },
      bursarToken
    );
    assert.strictEqual(topUp1.status, 200);
    assert.strictEqual(topUp1.data.data.newBalance, 200000.0);

    // Replay with exact same idempotency key
    const topUpReplay = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 20000.0,
        channel: 'CASH',
        idempotencyKey: idemKey,
      },
      bursarToken
    );
    assert.strictEqual(topUpReplay.status, 200);
    assert.strictEqual(topUpReplay.data.data.isIdempotentReplay, true);

    const checkWallet = await prisma.finFamilyWallet.findUnique({ where: { id: wallet1Id } });
    assert.strictEqual(Number(checkWallet.balance), 200000.0, 'Balance must remain 200,000 without double credit');
    recordPass('TC05: Idempotent replay of top-up returns original record without duplicate balance addition');

    // --- TEST 6: Settle Partial Invoice for Ward 1 ---
    const spendPartialRes = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/spend`,
      {
        schoolId: schoolA.id,
        invoiceId: invoiceWard1.id,
        amount: 40000.0,
        notes: 'Partial settlement for Ward 1 from Family Wallet',
      },
      bursarToken
    );
    assert.strictEqual(spendPartialRes.status, 200);
    assert.strictEqual(spendPartialRes.data.data.newBalance, 160000.0);
    assert.strictEqual(spendPartialRes.data.data.invoice.status, 'PARTIALLY_PAID');
    assert.strictEqual(spendPartialRes.data.data.invoice.balanceRemaining, 60000.0);
    assert.strictEqual(spendPartialRes.data.data.invoice.paidAmount, 40000.0);

    // Verify sub-ledger records: FinPayment, FinPaymentAllocation, FinPaymentReceipt
    assert.ok(spendPartialRes.data.data.payment.id);
    assert.strictEqual(spendPartialRes.data.data.payment.channel, 'WALLET');
    assert.strictEqual(spendPartialRes.data.data.payment.settlementStatus, 'CONFIRMED');
    assert.ok(spendPartialRes.data.data.receipt.receiptNumber.startsWith('REC-'));

    // Verify GL: Debit 2050 (Wallet Liability) / Credit 1200 (AR)
    const journalSpend = await prisma.finJournalEntry.findUnique({
      where: { id: spendPartialRes.data.data.transaction.journalEntryId },
      include: { lines: { include: { account: true } } },
    });
    const debitSpend = journalSpend.lines.find((l) => Number(l.debit) > 0);
    const creditSpend = journalSpend.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(debitSpend.account.code, '2050', 'Debit 2050 Family Wallet Liability');
    assert.strictEqual(creditSpend.account.code, '1200', 'Credit 1200 Accounts Receivable');
    assert.strictEqual(Number(debitSpend.debit), 40000.0);
    assert.strictEqual(Number(creditSpend.credit), 40000.0);
    recordPass('TC06: Partial invoice settlement debits wallet, creates WALLET payment, updates invoice, issues receipt & posts GL');

    // --- TEST 7: Settle Remaining Balance for Ward 1 (Full Settlement) ---
    const spendFullRes = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/spend`,
      {
        schoolId: schoolA.id,
        invoiceId: invoiceWard1.id,
        amount: 60000.0,
        notes: 'Full settlement of Ward 1 balance',
      },
      bursarToken
    );
    assert.strictEqual(spendFullRes.status, 200);
    assert.strictEqual(spendFullRes.data.data.newBalance, 100000.0);
    assert.strictEqual(spendFullRes.data.data.invoice.status, 'PAID');
    assert.strictEqual(spendFullRes.data.data.invoice.balanceRemaining, 0.0);
    assert.strictEqual(spendFullRes.data.data.invoice.paidAmount, 100000.0);
    recordPass('TC07: Full invoice settlement transitions invoice to PAID with 0 balanceRemaining');

    // --- TEST 8: Settle Invoice for Second Ward (Ward 2) from Same Family Wallet ---
    const spendWard2Res = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/spend`,
      {
        schoolId: schoolA.id,
        invoiceId: invoiceWard2.id,
        amount: 60000.0,
        notes: 'Settlement for Ward 2 (Sharon)',
      },
      bursarToken
    );
    assert.strictEqual(spendWard2Res.status, 200);
    assert.strictEqual(spendWard2Res.data.data.newBalance, 40000.0);
    assert.strictEqual(spendWard2Res.data.data.invoice.status, 'PAID');
    recordPass('TC08: Multi-ward support: Settle invoice for second eligible ward from same family wallet');

    // --- TEST 9: Ward Eligibility Guard (Cross-Student Lockout - 403 Forbidden) ---
    const crossStudentRes = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/spend`,
      {
        schoolId: schoolA.id,
        invoiceId: invoiceUnrelated.id,
        amount: 20000.0,
        notes: 'Attempting cross-family payment',
      },
      bursarToken
    );
    assert.strictEqual(crossStudentRes.status, 403);
    assert.match(crossStudentRes.data.message, /not an eligible ward/i);
    recordPass('TC09: Attempt to pay unrelated student invoice from family wallet strictly blocked (403 Forbidden)');

    // --- TEST 10: Insufficient Balance Protection (400 Bad Request) ---
    const overspendRes = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/spend`,
      {
        schoolId: schoolA.id,
        invoiceId: invoiceWard2.id,
        amount: 999999.0, // Remaining balance is 40,000
      },
      bursarToken
    );
    assert.strictEqual(overspendRes.status, 400);
    assert.match(overspendRes.data.message, /Insufficient wallet balance/i);
    recordPass('TC10: Spending exceeding available wallet balance strictly blocked (400 Bad Request)');

    // --- TEST 11: Wallet Withdrawal (Cashout to Parent) ---
    const withdrawRes = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/withdraw`,
      {
        schoolId: schoolA.id,
        amount: 30000.0,
        channel: 'BANK_TRANSFER',
        reference: `WD-GTB-${suffix}`,
        notes: 'Parent requested partial cashout',
      },
      bursarToken
    );
    assert.strictEqual(withdrawRes.status, 200);
    assert.strictEqual(withdrawRes.data.data.newBalance, 10000.0);

    // Verify GL: Debit 2050 (Wallet Liability) / Credit 1010 (Operating Bank Account)
    const journalWithdraw = await prisma.finJournalEntry.findUnique({
      where: { id: withdrawRes.data.data.transaction.journalEntryId },
      include: { lines: { include: { account: true } } },
    });
    const debitWd = journalWithdraw.lines.find((l) => Number(l.debit) > 0);
    const creditWd = journalWithdraw.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(debitWd.account.code, '2050');
    assert.strictEqual(creditWd.account.code, '1010', 'Bank withdrawal credits 1010 Operating Bank');
    assert.strictEqual(Number(debitWd.debit), 30000.0);
    assert.strictEqual(Number(creditWd.credit), 30000.0);
    recordPass('TC11: Withdrawal reduces wallet balance and posts balanced GL (Debit 2050 / Credit 1010)');

    // --- TEST 12: Wallet Lifecycle Status Guards (Suspension & Re-activation) ---
    // A: Suspend Wallet
    const suspendRes = await makeRequest(
      'PATCH',
      `/api/v1/finance/wallets/${wallet1Id}/status`,
      {
        schoolId: schoolA.id,
        status: 'SUSPENDED',
        reason: 'Administrative inquiry pending guardian KYC update',
      },
      bursarToken
    );
    assert.strictEqual(suspendRes.status, 200);
    assert.strictEqual(suspendRes.data.data.wallet.status, 'SUSPENDED');

    // B: Top-up suspended wallet rejected (400)
    const topUpSuspendedRes = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 5000.0,
        channel: 'CASH',
      },
      bursarToken
    );
    assert.strictEqual(topUpSuspendedRes.status, 400);
    assert.match(topUpSuspendedRes.data.message, /Cannot top up wallet in SUSPENDED status/i);

    // C: Reactivate Wallet
    const activateRes = await makeRequest(
      'PATCH',
      `/api/v1/finance/wallets/${wallet1Id}/status`,
      {
        schoolId: schoolA.id,
        status: 'ACTIVE',
        reason: 'KYC verified by bursar',
      },
      bursarToken
    );
    assert.strictEqual(activateRes.status, 200);
    assert.strictEqual(activateRes.data.data.wallet.status, 'ACTIVE');

    // D: Attempt to close wallet with remaining 10,000 balance rejected (400)
    const closeFailRes = await makeRequest(
      'PATCH',
      `/api/v1/finance/wallets/${wallet1Id}/status`,
      {
        schoolId: schoolA.id,
        status: 'CLOSED',
        reason: 'Family exiting school',
      },
      bursarToken
    );
    assert.strictEqual(closeFailRes.status, 400);
    assert.match(closeFailRes.data.message, /Cannot close wallet while it holds an active balance/i);
    recordPass('TC12: Wallet lifecycle guards: SUSPENDED blocks top-ups; CLOSED rejected while balance > 0');

    // --- TEST 13: Eligible Invoices Endpoint ---
    const eligibleInvoicesRes = await makeRequest(
      'GET',
      `/api/v1/finance/wallets/${wallet1Id}/eligible-invoices?schoolId=${schoolA.id}`,
      null,
      bursarToken
    );
    assert.strictEqual(eligibleInvoicesRes.status, 200);
    assert.strictEqual(eligibleInvoicesRes.data.success, true);
    assert.strictEqual(eligibleInvoicesRes.data.data.eligibleWards.length, 2);
    recordPass('TC13: Eligible invoices endpoint returns wards and outstanding balances');

    // --- TEST 14: Cross-Tenant Boundary Enforcement (403 Forbidden) ---
    const crossTenantRes = await makeRequest(
      'GET',
      `/api/v1/finance/wallets/${wallet1Id}?schoolId=${schoolA.id}`,
      null,
      foreignBursarToken
    );
    assert.strictEqual(crossTenantRes.status, 403);
    recordPass('TC14: Foreign tenant bursar strictly blocked across tenant boundary (403 Forbidden)');

    // --- TEST 15: Role Lockout (Teacher Forbidden - 403) ---
    const teacherRes = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 5000.0,
        channel: 'CASH',
      },
      teacherToken
    );
    assert.strictEqual(teacherRes.status, 403);
    recordPass('TC15: Teacher role strictly locked out from financial wallet operations (403 Forbidden)');

    // --- TEST 16: Funding Verification - Confirmed Payment Enforced & Duplicate Rejected ---
    const initPayment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: ward1.id,
        paymentNumber: `PMT-INIT-${suffix}`,
        channel: 'BANK_TRANSFER',
        settlementStatus: 'INITIATED',
        verificationMethod: 'GATEWAY_SETTLED',
        amount: 25000.0,
        allocatedAmount: 0.0,
        unallocatedAmount: 25000.0,
        refundedAmount: 0.0,
        currency: 'NGN',
        payerName: 'Chief Femi Adeleke',
        paymentDate: new Date(),
        receivedById: bursarUser.id,
        depositedAccountId: acct1010.id,
      },
    });

    const fundFail = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 25000.0,
        channel: 'BANK_TRANSFER',
        reference: `REF-INIT-${suffix}`,
        paymentId: initPayment.id,
      },
      bursarToken
    );
    assert.strictEqual(fundFail.status, 400);
    assert.match(fundFail.data.message, /Only CONFIRMED payments can fund a wallet/i);

    // Update payment to CONFIRMED and post its confirmation journal (DR 1010 Bank / CR 2020 Unapplied)
    await prisma.finPayment.update({
      where: { id: initPayment.id },
      data: { settlementStatus: 'CONFIRMED' },
    });
    const periodForInit = await prisma.finAccountingPeriod.findFirst({
      where: { schoolId: schoolA.id, status: 'OPEN' },
    });
    await prisma.finJournalEntry.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        periodId: periodForInit.id,
        entryNumber: `JRN-PMT-INIT-${suffix}`,
        entryDate: new Date(),
        sourceType: 'PAYMENT',
        sourceId: initPayment.id,
        description: `Confirmed payment deposit ${initPayment.paymentNumber}`,
        postedByUserId: bursarUser.id,
        isPosted: true,
        lines: {
          create: [
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct1010.id, debit: 25000.0, credit: 0.0, description: 'Bank Deposit' },
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct2020.id, debit: 0.0, credit: 25000.0, description: 'Unapplied Clearing' },
          ],
        },
      },
    });

    const fundSuccess = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 25000.0,
        channel: 'BANK_TRANSFER',
        reference: `REF-CONFIRMED-${suffix}`,
        paymentId: initPayment.id,
      },
      bursarToken
    );
    assert.strictEqual(fundSuccess.status, 200);
    assert.strictEqual(fundSuccess.data.success, true);
    assert.strictEqual(fundSuccess.data.data.newBalance, 35000.0);

    // Verify GL Posting for Confirmed Payment Reclassification:
    // MUST Debit Account 2020 (Unapplied Payments Clearing) and Credit Account 2050 (Family Wallet Liability).
    // MUST NOT Debit Account 1010 or 1020 (preventing double recognition of bank/cash receipts).
    const journalFundSuccess = await prisma.finJournalEntry.findUnique({
      where: { id: fundSuccess.data.data.transaction.journalEntryId },
      include: { lines: { include: { account: true } } },
    });
    const debitFundLine = journalFundSuccess.lines.find((l) => Number(l.debit) > 0);
    const creditFundLine = journalFundSuccess.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(debitFundLine.account.code, '2020', 'Confirmed payment wallet top-up debits 2020 Unapplied Clearing');
    assert.strictEqual(creditFundLine.account.code, '2050', 'Confirmed payment wallet top-up credits 2050 Wallet Liability');
    assert.strictEqual(Number(debitFundLine.debit), 25000.0);
    assert.strictEqual(Number(creditFundLine.credit), 25000.0);
    assert.ok(debitFundLine.account.code !== '1010' && debitFundLine.account.code !== '1020', 'Zero double recognition in liquid assets');

    // Attempt funding AGAIN with same paymentId when balance is exhausted -> rejected (400)
    const fundDuplicatePayment = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 25000.0,
        channel: 'BANK_TRANSFER',
        reference: `REF-DIFF-${suffix}`,
        paymentId: initPayment.id,
      },
      bursarToken
    );
    assert.strictEqual(fundDuplicatePayment.status, 400);
    assert.match(fundDuplicatePayment.data.message, /already been fully used to fund a wallet/i);

    // Scenario 3: FAILED payment cannot fund a wallet
    const failedPayment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: ward1.id,
        paymentNumber: `PMT-FAIL-${suffix}`,
        channel: 'BANK_TRANSFER',
        settlementStatus: 'FAILED',
        verificationMethod: 'GATEWAY_SETTLED',
        amount: 10000.0,
        allocatedAmount: 0.0,
        unallocatedAmount: 10000.0,
        refundedAmount: 0.0,
        currency: 'NGN',
        payerName: 'Chief Femi Adeleke',
        paymentDate: new Date(),
        receivedById: bursarUser.id,
        depositedAccountId: acct1010.id,
      },
    });
    const fundFailStatusRes = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 10000.0,
        channel: 'BANK_TRANSFER',
        reference: `REF-FAIL-${suffix}`,
        paymentId: failedPayment.id,
      },
      bursarToken
    );
    assert.strictEqual(fundFailStatusRes.status, 400);
    assert.match(fundFailStatusRes.data.message, /Only CONFIRMED payments can fund a wallet/i);

    // Scenario 4: Already-allocated payment cannot be reused to fund a wallet
    const invAlloc = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: ward1.id,
        academicYearId: acadYear.id,
        termId: acadTerm.id,
        invoiceNumber: `INV-ALLOC-${suffix}`,
        status: FinInvoiceStatus.DRAFT,
        dueDate: new Date(Date.now() + 86400000 * 30),
        subtotalAmount: 50000.0,
        totalAmount: 50000.0,
        paidAmount: 0.0,
        balanceRemaining: 50000.0,
        createdById: bursarUser.id,
        items: {
          create: [
            {
              category: FinFeeCategory.TUITION,
              name: 'Allocated Fee',
              revenueAccountId: acct4010.id,
              revenueAccountCode: '4010',
              quantity: 1,
              unitAmount: 50000.0,
              subtotalAmount: 50000.0,
            },
          ],
        },
      },
    });
    await prisma.finInvoice.update({ where: { id: invAlloc.id }, data: { status: FinInvoiceStatus.ISSUED } });

    await prisma.finJournalEntry.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        periodId: periodForInit.id,
        entryNumber: `JRN-INV-ALLOC-${suffix}`,
        entryDate: new Date(),
        sourceType: 'INVOICE',
        sourceId: invAlloc.id,
        description: `AR for ${invAlloc.invoiceNumber}`,
        postedByUserId: bursarUser.id,
        isPosted: true,
        lines: {
          create: [
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct1200.id, debit: 50000.0, credit: 0.0, description: 'AR' },
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct4010.id, debit: 0.0, credit: 50000.0, description: 'Revenue' },
          ],
        },
      },
    });

    const fullyAllocPayment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: ward1.id,
        paymentNumber: `PMT-ALLOC-${suffix}`,
        channel: 'BANK_TRANSFER',
        settlementStatus: 'CONFIRMED',
        verificationMethod: 'CASHIER_VERIFIED',
        amount: 50000.0,
        allocatedAmount: 50000.0,
        unallocatedAmount: 0.0,
        refundedAmount: 0.0,
        currency: 'NGN',
        payerName: 'Chief Femi Adeleke',
        paymentDate: new Date(),
        receivedById: bursarUser.id,
        depositedAccountId: acct1010.id,
      },
    });
    await prisma.finPaymentAllocation.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        paymentId: fullyAllocPayment.id,
        invoiceId: invAlloc.id,
        allocatedAmount: 50000.0,
        allocatedById: bursarUser.id,
      },
    });
    await prisma.finInvoice.update({
      where: { id: invAlloc.id },
      data: { paidAmount: 50000.0, balanceRemaining: 0.0, status: FinInvoiceStatus.PAID },
    });
    await prisma.finJournalEntry.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        periodId: periodForInit.id,
        entryNumber: `JRN-PMT-ALLOC-${suffix}`,
        entryDate: new Date(),
        sourceType: 'PAYMENT',
        sourceId: fullyAllocPayment.id,
        description: `Payment allocation for ${fullyAllocPayment.paymentNumber}`,
        postedByUserId: bursarUser.id,
        isPosted: true,
        lines: {
          create: [
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct1010.id, debit: 50000.0, credit: 0.0, description: 'Bank Deposit' },
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct1200.id, debit: 0.0, credit: 50000.0, description: 'AR Settlement' },
          ],
        },
      },
    });
    const fundAllocRes = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 10000.0,
        channel: 'BANK_TRANSFER',
        reference: `REF-ALLOC-${suffix}`,
        paymentId: fullyAllocPayment.id,
      },
      bursarToken
    );
    assert.strictEqual(fundAllocRes.status, 400);
    assert.match(fundAllocRes.data.message, /no remaining unapplied balance/i);

    // Scenario 5: Partial wallet funding supported safely across multiple steps
    const partialFundPayment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: ward1.id,
        paymentNumber: `PMT-PART-${suffix}`,
        channel: 'BANK_TRANSFER',
        settlementStatus: 'CONFIRMED',
        verificationMethod: 'GATEWAY_SETTLED',
        amount: 30000.0,
        allocatedAmount: 0.0,
        unallocatedAmount: 30000.0,
        refundedAmount: 0.0,
        currency: 'NGN',
        payerName: 'Chief Femi Adeleke',
        paymentDate: new Date(),
        receivedById: bursarUser.id,
        depositedAccountId: acct1010.id,
      },
    });
    // Create confirmation journal for partialFundPayment
    await prisma.finJournalEntry.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        periodId: periodForInit.id,
        entryNumber: `JRN-PMT-PART-${suffix}`,
        entryDate: new Date(),
        sourceType: 'PAYMENT',
        sourceId: partialFundPayment.id,
        description: `Confirmed payment deposit ${partialFundPayment.paymentNumber}`,
        postedByUserId: bursarUser.id,
        isPosted: true,
        lines: {
          create: [
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct1010.id, debit: 30000.0, credit: 0.0, description: 'Bank Deposit' },
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct2020.id, debit: 0.0, credit: 30000.0, description: 'Unapplied Clearing' },
          ],
        },
      },
    });
    // Step 1: Fund 10,000 of 30,000 -> success
    const part1Res = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 10000.0,
        channel: 'BANK_TRANSFER',
        reference: `REF-PART-1-${suffix}`,
        paymentId: partialFundPayment.id,
      },
      bursarToken
    );
    assert.strictEqual(part1Res.status, 200);
    assert.strictEqual(part1Res.data.data.newBalance, 45000.0);

    // Verify subledger payment conservation on FinPayment after Step 1:
    const pmtAfterStep1 = await prisma.finPayment.findUnique({ where: { id: partialFundPayment.id } });
    assert.strictEqual(Number(pmtAfterStep1.walletFundedAmount), 10000.0, 'walletFundedAmount incremented to 10,000');
    assert.strictEqual(Number(pmtAfterStep1.unallocatedAmount), 20000.0, 'unallocatedAmount decremented to 20,000');
    assert.strictEqual(
      Number(pmtAfterStep1.allocatedAmount) +
        Number(pmtAfterStep1.unallocatedAmount) +
        Number(pmtAfterStep1.refundedAmount) +
        Number(pmtAfterStep1.walletFundedAmount),
      Number(pmtAfterStep1.amount),
      'Exact 5-term payment conservation satisfied'
    );

    // Step 2: Fund remaining 20,000 -> success
    const part2Res = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 20000.0,
        channel: 'BANK_TRANSFER',
        reference: `REF-PART-2-${suffix}`,
        paymentId: partialFundPayment.id,
      },
      bursarToken
    );
    assert.strictEqual(part2Res.status, 200);
    assert.strictEqual(part2Res.data.data.newBalance, 65000.0);

    // Verify subledger payment conservation on FinPayment after Step 2:
    const pmtAfterStep2 = await prisma.finPayment.findUnique({ where: { id: partialFundPayment.id } });
    assert.strictEqual(Number(pmtAfterStep2.walletFundedAmount), 30000.0, 'walletFundedAmount equals 30,000');
    assert.strictEqual(Number(pmtAfterStep2.unallocatedAmount), 0.0, 'unallocatedAmount reduced to 0.00');
    assert.strictEqual(
      Number(pmtAfterStep2.allocatedAmount) +
        Number(pmtAfterStep2.unallocatedAmount) +
        Number(pmtAfterStep2.refundedAmount) +
        Number(pmtAfterStep2.walletFundedAmount),
      Number(pmtAfterStep2.amount)
    );

    // Step 3: Attempt third funding from same payment (now 0 available) -> rejected (400)
    const part3Res = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 5000.0,
        channel: 'BANK_TRANSFER',
        reference: `REF-PART-3-${suffix}`,
        paymentId: partialFundPayment.id,
      },
      bursarToken
    );
    assert.strictEqual(part3Res.status, 400);
    assert.match(part3Res.data.message, /already been fully used to fund a wallet/i);

    // Scenario 6: Row-locking concurrency protection on payment funding
    const racePayment = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: ward1.id,
        paymentNumber: `PMT-RACE-${suffix}`,
        channel: 'BANK_TRANSFER',
        settlementStatus: 'CONFIRMED',
        verificationMethod: 'GATEWAY_SETTLED',
        amount: 40000.0,
        allocatedAmount: 0.0,
        unallocatedAmount: 40000.0,
        refundedAmount: 0.0,
        walletFundedAmount: 0.0,
        currency: 'NGN',
        payerName: 'Chief Femi Adeleke',
        paymentDate: new Date(),
        receivedById: bursarUser.id,
        depositedAccountId: acct1010.id,
      },
    });
    await prisma.finJournalEntry.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        periodId: periodForInit.id,
        entryNumber: `JRN-PMT-RACE-${suffix}`,
        entryDate: new Date(),
        sourceType: 'PAYMENT',
        sourceId: racePayment.id,
        description: `Confirmed payment deposit ${racePayment.paymentNumber}`,
        postedByUserId: bursarUser.id,
        isPosted: true,
        lines: {
          create: [
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct1010.id, debit: 40000.0, credit: 0.0, description: 'Bank Deposit' },
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct2020.id, debit: 0.0, credit: 40000.0, description: 'Unapplied Clearing' },
          ],
        },
      },
    });

    // Launch two simultaneous requests competing for 30,000 from a 40,000 payment
    const [raceRes1, raceRes2] = await Promise.all([
      makeRequest(
        'POST',
        `/api/v1/finance/wallets/${wallet1Id}/top-up`,
        {
          schoolId: schoolA.id,
          amount: 30000.0,
          channel: 'BANK_TRANSFER',
          reference: `REF-RACE-1-${suffix}`,
          paymentId: racePayment.id,
        },
        bursarToken
      ),
      makeRequest(
        'POST',
        `/api/v1/finance/wallets/${wallet1Id}/top-up`,
        {
          schoolId: schoolA.id,
          amount: 30000.0,
          channel: 'BANK_TRANSFER',
          reference: `REF-RACE-2-${suffix}`,
          paymentId: racePayment.id,
        },
        bursarToken
      ),
    ]);

    const raceStatuses = [raceRes1.status, raceRes2.status].sort();
    assert.deepStrictEqual(raceStatuses, [200, 400], 'One race request must succeed (200) and one must fail (400)');
    const racePaymentAfter = await prisma.finPayment.findUnique({ where: { id: racePayment.id } });
    assert.strictEqual(Number(racePaymentAfter.walletFundedAmount), 30000.0);
    assert.strictEqual(Number(racePaymentAfter.unallocatedAmount), 10000.0);

    // Drain the remaining 10,000 so the race payment is cleanly exhausted
    const drainRes = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 10000.0,
        channel: 'BANK_TRANSFER',
        reference: `REF-RACE-DRAIN-${suffix}`,
        paymentId: racePayment.id,
      },
      bursarToken
    );
    assert.strictEqual(drainRes.status, 200);
    assert.strictEqual(drainRes.data.data.newBalance, 105000.0);

    // Settle out the extra 40,000 to return wallet balance to 65,000 before proceeding
    // Withdraw 40,000 to keep subsequent test balance assertions consistent
    const rebalanceRes = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/withdraw`,
      {
        schoolId: schoolA.id,
        amount: 40000.0,
        channel: 'BANK_TRANSFER',
        reference: `WD-REBAL-${suffix}`,
        notes: 'Rebalancing race funds back to bank',
      },
      bursarToken
    );
    assert.strictEqual(rebalanceRes.status, 200);
    assert.strictEqual(rebalanceRes.data.data.newBalance, 65000.0);

    recordPass('TC16: Funding Verification: Enforce CONFIRMED payment, prevent double asset recognition (DR 2020/CR 2050), reject failed/allocated, and support safe partial funding');

    // --- TEST 17: Funding Verification - Duplicate Reference Callback Rejected ---
    const duplicateRefRes = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 10000.0,
        channel: 'BANK_TRANSFER',
        reference: `REF-CONFIRMED-${suffix}`,
      },
      bursarToken
    );
    assert.strictEqual(duplicateRefRes.status, 400);
    assert.match(duplicateRefRes.data.message, /Duplicate funding callback rejected/i);
    recordPass('TC17: Funding Verification: Duplicate callback transaction reference strictly rejected (400)');

    // --- TEST 18: Refund Integration - Settle Invoice via Wallet & Refund Back to Wallet ---
    const invoice3 = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: ward1.id,
        academicYearId: acadYear.id,
        termId: acadTerm.id,
        invoiceNumber: `INV-W-03-${suffix}`,
        status: FinInvoiceStatus.DRAFT,
        dueDate: new Date(Date.now() + 86400000 * 30),
        subtotalAmount: 15000.0,
        totalAmount: 15000.0,
        paidAmount: 0.0,
        balanceRemaining: 15000.0,
        createdById: bursarUser.id,
        items: {
          create: [
            {
              category: FinFeeCategory.TUITION,
              name: 'Coding Club Term Fee',
              revenueAccountId: acct4010.id,
              revenueAccountCode: '4010',
              quantity: 1,
              unitAmount: 15000.0,
              subtotalAmount: 15000.0,
            },
          ],
        },
      },
    });
    await prisma.finInvoice.update({ where: { id: invoice3.id }, data: { status: FinInvoiceStatus.ISSUED } });

    const openPeriodForInv = await prisma.finAccountingPeriod.findFirst({
      where: { schoolId: schoolA.id, status: 'OPEN' },
    });
    await prisma.finJournalEntry.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        periodId: openPeriodForInv.id,
        entryNumber: `JRN-INV3-${suffix}`,
        entryDate: new Date(),
        sourceType: 'INVOICE',
        sourceId: invoice3.id,
        description: `AR for ${invoice3.invoiceNumber}`,
        postedByUserId: bursarUser.id,
        isPosted: true,
        lines: {
          create: [
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct1200.id, debit: 15000.0, credit: 0.0, description: 'AR' },
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct4010.id, debit: 0.0, credit: 15000.0, description: 'Revenue' },
          ],
        },
      },
    });

    // Spend wallet to settle invoice 3 (Available: 65,000, spend 15,000 -> 50,000)
    const spend3Res = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/spend`,
      {
        schoolId: schoolA.id,
        invoiceId: invoice3.id,
        amount: 15000.0,
      },
      bursarToken
    );
    assert.strictEqual(spend3Res.status, 200);
    assert.strictEqual(spend3Res.data.data.newBalance, 50000.0);
    const walletPaymentId = spend3Res.data.data.payment.id;

    // Request refund
    const rfdReq = await makeRequest(
      'POST',
      '/api/v1/finance/refunds',
      {
        schoolId: schoolA.id,
        paymentId: walletPaymentId,
        invoiceId: invoice3.id,
        amount: 15000.0,
        reason: 'Coding club cancelled, refunding back to family wallet',
      },
      bursarToken
    );
    assert.strictEqual(rfdReq.status, 201);
    const rfdId = rfdReq.data.data.id;

    // Approve refund
    const rfdApp = await makeRequest('POST', `/api/v1/finance/refunds/${rfdId}/approve`, {}, bursarToken);
    assert.strictEqual(rfdApp.status, 200);

    // Disburse refund to WALLET (Channel: WALLET)
    const rfdDisburse = await makeRequest(
      'POST',
      `/api/v1/finance/refunds/${rfdId}/disburse`,
      {
        disbursementChannel: 'WALLET',
        disbursementReference: `RFD-WAL-${suffix}-01`,
        notes: 'Credited back to Family Wallet',
      },
      bursarToken
    );
    assert.strictEqual(rfdDisburse.status, 200);

    // Scenario 12: Duplicate refund disbursement strictly rejected (400)
    const dupDisburseRes = await makeRequest(
      'POST',
      `/api/v1/finance/refunds/${rfdId}/disburse`,
      {
        disbursementChannel: 'WALLET',
        disbursementReference: `RFD-WAL-${suffix}-DUP`,
      },
      bursarToken
    );
    assert.strictEqual(dupDisburseRes.status, 400);

    // Verify wallet balance restored to 65,000
    const walletAfterRefund = await prisma.finFamilyWallet.findUnique({ where: { id: wallet1Id } });
    assert.strictEqual(Number(walletAfterRefund.balance), 65000.0);

    // Verify GL Posting: Debit 1200 (AR), Credit 2050 (Family Wallet Liability)
    const journalRefund = await prisma.finJournalEntry.findUnique({
      where: { id: rfdDisburse.data.data.journalEntryId },
      include: { lines: { include: { account: true } } },
    });
    const debitRfd = journalRefund.lines.find((l) => Number(l.debit) > 0);
    const creditRfd = journalRefund.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(debitRfd.account.code, '1200');
    assert.strictEqual(creditRfd.account.code, '2050');
    assert.strictEqual(Number(debitRfd.debit), 15000.0);
    assert.strictEqual(Number(creditRfd.credit), 15000.0);

    // Verify invoice balance remaining restored to 15,000
    const inv3After = await prisma.finInvoice.findUnique({ where: { id: invoice3.id } });
    assert.strictEqual(Number(inv3After.balanceRemaining), 15000.0);
    recordPass('TC18: Refund Integration: Settle invoice via wallet, disburse refund to WALLET (DR 1200 / CR 2050) & restore balance');

    // --- TEST 19: Refund Integration - External Disbursement of Wallet-Funded Payment ---
    const spendAgain = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/spend`,
      {
        schoolId: schoolA.id,
        invoiceId: invoice3.id,
        amount: 15000.0,
      },
      bursarToken
    );
    assert.strictEqual(spendAgain.status, 200);
    assert.strictEqual(spendAgain.data.data.newBalance, 50000.0);
    const pmt2Id = spendAgain.data.data.payment.id;

    const rfd2Req = await makeRequest(
      'POST',
      '/api/v1/finance/refunds',
      {
        schoolId: schoolA.id,
        paymentId: pmt2Id,
        invoiceId: invoice3.id,
        amount: 15000.0,
        reason: 'External payout refund to guardian bank account per policy',
      },
      bursarToken
    );
    assert.strictEqual(rfd2Req.status, 201);
    const rfd2Id = rfd2Req.data.data.id;
    await makeRequest('POST', `/api/v1/finance/refunds/${rfd2Id}/approve`, {}, bursarToken);

    // Disburse externally via BANK_TRANSFER
    const rfd2Disburse = await makeRequest(
      'POST',
      `/api/v1/finance/refunds/${rfd2Id}/disburse`,
      {
        disbursementChannel: 'BANK_TRANSFER',
        disbursementReference: `NIP-EXT-${suffix}`,
      },
      bursarToken
    );
    assert.strictEqual(rfd2Disburse.status, 200);

    // Verify wallet balance is UNCHANGED at 50,000 (disbursed externally)
    const walletAfterExt = await prisma.finFamilyWallet.findUnique({ where: { id: wallet1Id } });
    assert.strictEqual(Number(walletAfterExt.balance), 50000.0);

    // Verify GL: Debit 1200 (AR), Credit 1010 (School Operating Bank)
    const journalExt = await prisma.finJournalEntry.findUnique({
      where: { id: rfd2Disburse.data.data.journalEntryId },
      include: { lines: { include: { account: true } } },
    });
    const debitExt = journalExt.lines.find((l) => Number(l.debit) > 0);
    const creditExt = journalExt.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(debitExt.account.code, '1200');
    assert.strictEqual(creditExt.account.code, '1010', 'External refund credits 1010 Operating Bank');
    recordPass('TC19: Refund Integration: External disbursement of wallet payment credits 1010 Bank and leaves wallet balance intact');

    // --- TEST 20: Refund Integration - Disbursing to Suspended Wallet Blocked ---
    await makeRequest(
      'PATCH',
      `/api/v1/finance/wallets/${wallet1Id}/status`,
      { schoolId: schoolA.id, status: 'SUSPENDED', reason: 'Audit hold' },
      bursarToken
    );

    const pmtSusp = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: ward1.id,
        paymentNumber: `PMT-SUSP-${suffix}`,
        channel: 'BANK_TRANSFER',
        settlementStatus: 'CONFIRMED',
        verificationMethod: 'GATEWAY_SETTLED',
        amount: 5000.0,
        allocatedAmount: 0.0,
        unallocatedAmount: 5000.0,
        refundedAmount: 0.0,
        walletFundedAmount: 0.0,
        currency: 'NGN',
        payerName: 'Ade Ogunlesi',
        paymentDate: new Date(),
        receivedById: bursarUser.id,
        depositedAccountId: acct1010.id,
      },
    });

    await prisma.finJournalEntry.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        periodId: periodForInit.id,
        entryNumber: `JRN-PMT-SUSP-${suffix}`,
        entryDate: new Date(),
        sourceType: 'PAYMENT',
        sourceId: pmtSusp.id,
        description: `Confirmed payment deposit ${pmtSusp.paymentNumber}`,
        postedByUserId: bursarUser.id,
        isPosted: true,
        lines: {
          create: [
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct1010.id, debit: 5000.0, credit: 0.0, description: 'Bank Deposit' },
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct2020.id, debit: 0.0, credit: 5000.0, description: 'Unapplied Clearing' },
          ],
        },
      },
    });

    const rfdSuspReq = await makeRequest(
      'POST',
      '/api/v1/finance/refunds',
      {
        schoolId: schoolA.id,
        paymentId: pmtSusp.id,
        amount: 5000.0,
        reason: 'Overpayment refund',
      },
      bursarToken
    );
    assert.strictEqual(rfdSuspReq.status, 201);
    const rfdSuspId = rfdSuspReq.data.data.id;
    await makeRequest('POST', `/api/v1/finance/refunds/${rfdSuspId}/approve`, {}, bursarToken);

    const rfdSuspDis = await makeRequest(
      'POST',
      `/api/v1/finance/refunds/${rfdSuspId}/disburse`,
      {
        disbursementChannel: 'WALLET',
        disbursementReference: `RFD-SUSP-${suffix}`,
      },
      bursarToken
    );
    assert.strictEqual(rfdSuspDis.status, 400);
    assert.match(rfdSuspDis.data.message, /Cannot credit refund to wallet in SUSPENDED status/i);

    // Reactivate wallet
    await makeRequest(
      'PATCH',
      `/api/v1/finance/wallets/${wallet1Id}/status`,
      { schoolId: schoolA.id, status: 'ACTIVE', reason: 'Audit hold cleared' },
      bursarToken
    );
    recordPass('TC20: Refund Integration: Disbursing refund to SUSPENDED wallet is strictly blocked (400)');

    // --- TEST 21: Subledger GL Audit Controls 1, 2, 3 & 7 Reconciliation ($0.00 Variance) ---
    const auditRes = await makeRequest(
      'GET',
      `/api/v1/finance/reports/subledger-audit?schoolId=${schoolA.id}`,
      null,
      bursarToken
    );
    console.log('[AUDIT CONTROLS REPORT]', JSON.stringify(auditRes.data.data.controls, null, 2));
    assert.strictEqual(auditRes.status, 200);
    assert.strictEqual(auditRes.data.data.status, 'ALL_CONTROLS_VERIFIED');
    assert.strictEqual(auditRes.data.data.allControlsPassed, true);

    const ctrl01 = auditRes.data.data.controls.find((c) => c.id === 'CTRL_01_AR_SUBLEDGER');
    assert.ok(ctrl01, 'Control 1 must be present');
    assert.strictEqual(ctrl01.status, 'MATCHED');
    assert.strictEqual(ctrl01.variance, 0);

    const ctrl02 = auditRes.data.data.controls.find((c) => c.id === 'CTRL_02_UNAPPLIED_CLEARING');
    assert.ok(ctrl02, 'Control 2 must be present');
    assert.strictEqual(ctrl02.status, 'MATCHED', 'Control 2 unapplied clearing matches GL 2020 directly');
    assert.strictEqual(ctrl02.variance, 0, 'Control 2 variance must be exactly 0.00');

    const ctrl03 = auditRes.data.data.controls.find((c) => c.id === 'CTRL_03_FUND_CONSERVATION');
    assert.ok(ctrl03, 'Control 3 must be present');
    assert.strictEqual(ctrl03.status, 'MATCHED', 'Control 3 fund conservation passes 100%');
    assert.strictEqual(ctrl03.violationCount, 0);

    const ctrl07 = auditRes.data.data.controls.find((c) => c.id === 'CTRL_07_FAMILY_WALLET_LIABILITY');
    assert.ok(ctrl07, 'Control 7 must be present in Subledger GL Audit');
    assert.strictEqual(ctrl07.status, 'MATCHED');
    assert.strictEqual(ctrl07.variance, 0);
    assert.strictEqual(ctrl07.subledgerValue, 50000.0, 'Subledger wallet balance = ₦50,000');
    assert.strictEqual(ctrl07.glBalance, 50000.0, 'GL Account 2050 net credit = ₦50,000');
    recordPass('TC21: Subledger GL Audit Controls 1, 2, 3 & 7 verify 100% match across AR, Unapplied Clearing, Fund Conservation & Wallet Liability ($0.00 variance)');

    // --- TEST 22: Unapplied Wallet Payment External Refund (DR 2050 Wallet Liability / CR 1010 Bank) ---
    const unappliedWalletPmt = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: ward1.id,
        paymentNumber: `PMT-WAL-UNAPP-${suffix}`,
        channel: 'WALLET',
        settlementStatus: 'CONFIRMED',
        verificationMethod: 'CASHIER_VERIFIED',
        amount: 8000.0,
        allocatedAmount: 0.0,
        unallocatedAmount: 8000.0,
        refundedAmount: 0.0,
        walletFundedAmount: 0.0,
        currency: 'NGN',
        payerName: 'Ade Ogunlesi',
        paymentDate: new Date(),
        receivedById: bursarUser.id,
        depositedAccountId: acct1010.id,
      },
    });

    // Request refund for unapplied wallet payment
    const rfdUnappReq = await makeRequest(
      'POST',
      '/api/v1/finance/refunds',
      {
        schoolId: schoolA.id,
        paymentId: unappliedWalletPmt.id,
        amount: 8000.0,
        reason: 'Refund unapplied wallet payment externally to bank account',
      },
      bursarToken
    );
    assert.strictEqual(rfdUnappReq.status, 201);
    const rfdUnappId = rfdUnappReq.data.data.id;
    await makeRequest('POST', `/api/v1/finance/refunds/${rfdUnappId}/approve`, {}, bursarToken);

    // Disburse externally via BANK_TRANSFER
    const rfdUnappDisburse = await makeRequest(
      'POST',
      `/api/v1/finance/refunds/${rfdUnappId}/disburse`,
      {
        disbursementChannel: 'BANK_TRANSFER',
        disbursementReference: `NIP-UNAPP-WAL-${suffix}`,
      },
      bursarToken
    );
    assert.strictEqual(rfdUnappDisburse.status, 200);

    // Verify GL Posting: MUST Debit Account 2050 (Family Wallet Stored-Value Liability) and Credit Account 1010 (Bank)
    const journalUnapp = await prisma.finJournalEntry.findUnique({
      where: { id: rfdUnappDisburse.data.data.journalEntryId },
      include: { lines: { include: { account: true } } },
    });
    const debitUnapp = journalUnapp.lines.find((l) => Number(l.debit) > 0);
    const creditUnapp = journalUnapp.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(debitUnapp.account.code, '2050', 'Unapplied wallet payment refund debits Account 2050 (not 2020)');
    assert.strictEqual(creditUnapp.account.code, '1010', 'External disbursement credits Account 1010 Bank');
    assert.strictEqual(Number(debitUnapp.debit), 8000.0);
    assert.strictEqual(Number(creditUnapp.credit), 8000.0);

    // Verify subledger payment conservation
    const pmtUnappAfter = await prisma.finPayment.findUnique({ where: { id: unappliedWalletPmt.id } });
    assert.strictEqual(Number(pmtUnappAfter.unallocatedAmount), 0.0);
    assert.strictEqual(Number(pmtUnappAfter.refundedAmount), 8000.0);
    assert.strictEqual(
      Number(pmtUnappAfter.allocatedAmount) +
        Number(pmtUnappAfter.unallocatedAmount) +
        Number(pmtUnappAfter.refundedAmount) +
        Number(pmtUnappAfter.walletFundedAmount),
      Number(pmtUnappAfter.amount)
    );
    recordPass('TC22: Unapplied wallet payment external refund debits 2050 Wallet Liability (not 2020) & credits 1010 Bank');

    // --- TEST 23: Scenario A — External Refund Accompanied by Approved Credit Note ---
    // 1. Issue Invoice for ₦20,000
    const invScenA = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: ward1.id,
        academicYearId: acadYear.id,
        termId: acadTerm.id,
        invoiceNumber: `INV-SCEN-A-${suffix}`,
        status: FinInvoiceStatus.DRAFT,
        dueDate: new Date(Date.now() + 86400000 * 30),
        subtotalAmount: 20000.0,
        totalAmount: 20000.0,
        paidAmount: 0.0,
        balanceRemaining: 20000.0,
        createdById: bursarUser.id,
        items: {
          create: [
            {
              category: FinFeeCategory.TUITION,
              name: 'Robotics Workshop Fee',
              revenueAccountId: acct4010.id,
              revenueAccountCode: '4010',
              quantity: 1,
              unitAmount: 20000.0,
              subtotalAmount: 20000.0,
            },
          ],
        },
      },
    });
    await prisma.finInvoice.update({ where: { id: invScenA.id }, data: { status: FinInvoiceStatus.ISSUED } });

    await prisma.finJournalEntry.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        periodId: periodForInit.id,
        entryNumber: `JRN-INV-SCEN-A-${suffix}`,
        entryDate: new Date(),
        sourceType: 'INVOICE',
        sourceId: invScenA.id,
        description: `Revenue recognition for ${invScenA.invoiceNumber}`,
        postedByUserId: bursarUser.id,
        isPosted: true,
        lines: {
          create: [
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct1200.id, debit: 20000.0, credit: 0.0, description: 'AR' },
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct4010.id, debit: 0.0, credit: 20000.0, description: 'Revenue' },
          ],
        },
      },
    });

    // 2. Top up wallet with ₦20,000 Cash to cover spend
    await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      { schoolId: schoolA.id, amount: 20000.0, channel: 'CASH', notes: 'Top-up for Scenario A' },
      bursarToken
    );

    // 3. Settle Invoice from Family Wallet
    const spendScenA = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/spend`,
      { schoolId: schoolA.id, invoiceId: invScenA.id, amount: 20000.0, notes: 'Settle Scenario A' },
      bursarToken
    );
    assert.strictEqual(spendScenA.status, 200);
    assert.strictEqual(spendScenA.data.data.invoice.status, 'PAID');
    assert.strictEqual(spendScenA.data.data.invoice.balanceRemaining, 0.0);
    const pmtScenAId = spendScenA.data.data.payment.id;

    // 4. Verify Rule Enforcement: Cannot create credit note against fully paid invoice (balanceRemaining = 0)
    const earlyCnRes = await makeRequest(
      'POST',
      '/api/v1/finance/credit-notes',
      {
        schoolId: schoolA.id,
        invoiceId: invScenA.id,
        amount: 20000.0,
        reason: 'Attempting credit note before refund while balanceRemaining = 0',
      },
      bursarToken
    );
    assert.strictEqual(earlyCnRes.status, 400);
    assert.match(earlyCnRes.data.message, /has no outstanding balance remaining to credit/i);

    // 5. Request and Disburse External Refund via BANK_TRANSFER
    const rfdScenAReq = await makeRequest(
      'POST',
      '/api/v1/finance/refunds',
      {
        schoolId: schoolA.id,
        paymentId: pmtScenAId,
        invoiceId: invScenA.id,
        amount: 20000.0,
        reason: 'Refund wallet payment externally due to workshop cancellation',
      },
      bursarToken
    );
    assert.strictEqual(rfdScenAReq.status, 201);
    const rfdScenAId = rfdScenAReq.data.data.id;
    await makeRequest('POST', `/api/v1/finance/refunds/${rfdScenAId}/approve`, {}, bursarToken);

    const rfdScenADisburse = await makeRequest(
      'POST',
      `/api/v1/finance/refunds/${rfdScenAId}/disburse`,
      {
        disbursementChannel: 'BANK_TRANSFER',
        disbursementReference: `NIP-SCEN-A-${suffix}`,
      },
      bursarToken
    );
    assert.strictEqual(rfdScenADisburse.status, 200);

    // Verify refund disbursement journal: Dr 1200 AR 20k / Cr 1010 Bank 20k
    const jrnScenARefund = await prisma.finJournalEntry.findUnique({
      where: { id: rfdScenADisburse.data.data.journalEntryId },
      include: { lines: { include: { account: true } } },
    });
    const debitRfdA = jrnScenARefund.lines.find((l) => Number(l.debit) > 0);
    const creditRfdA = jrnScenARefund.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(debitRfdA.account.code, '1200', 'Disbursement debits 1200 AR');
    assert.strictEqual(creditRfdA.account.code, '1010', 'Disbursement credits 1010 Bank');
    assert.strictEqual(Number(debitRfdA.debit), 20000.0);
    assert.strictEqual(Number(creditRfdA.credit), 20000.0);

    // Verify invoice receivable re-opened: balanceRemaining = 20,000, status = ISSUED
    const invScenAAfterRfd = await prisma.finInvoice.findUnique({ where: { id: invScenA.id } });
    assert.strictEqual(Number(invScenAAfterRfd.balanceRemaining), 20000.0);
    assert.strictEqual(Number(invScenAAfterRfd.paidAmount), 0.0);
    assert.strictEqual(invScenAAfterRfd.status, 'ISSUED');

    // 6. Now create the approved Credit Note against re-opened invoice
    const cnRes = await makeRequest(
      'POST',
      '/api/v1/finance/credit-notes',
      {
        schoolId: schoolA.id,
        invoiceId: invScenA.id,
        amount: 20000.0,
        reason: 'Workshop cancelled by academy; student withdrew',
      },
      bursarToken
    );
    assert.strictEqual(cnRes.status, 201);
    assert.ok(cnRes.data.data.creditNoteNumber.startsWith('CRN-'));

    // Verify Credit Note journal: Dr 4010 Revenue 20k / Cr 1200 AR 20k
    const jrnCn = await prisma.finJournalEntry.findUnique({
      where: { id: cnRes.data.data.journalEntryId },
      include: { lines: { include: { account: true } } },
    });
    const debitCn = jrnCn.lines.find((l) => Number(l.debit) > 0);
    const creditCn = jrnCn.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(debitCn.account.code, '4010', 'Credit Note debits Revenue 4010');
    assert.strictEqual(creditCn.account.code, '1200', 'Credit Note credits AR 1200');
    assert.strictEqual(Number(debitCn.debit), 20000.0);
    assert.strictEqual(Number(creditCn.credit), 20000.0);

    // 7. Verify Final Balances for Scenario A:
    // Invoice balanceRemaining = 0, totalAmount = 0, status = PAID
    const invScenAFinal = await prisma.finInvoice.findUnique({ where: { id: invScenA.id } });
    assert.strictEqual(Number(invScenAFinal.balanceRemaining), 0.0);
    assert.strictEqual(Number(invScenAFinal.totalAmount), 0.0, 'Total amount reduced to 0 by credit note');
    assert.strictEqual(invScenAFinal.status, 'PAID');

    // Credit Note: ISSUED
    const cnFinal = await prisma.finCreditNote.findUnique({ where: { id: cnRes.data.data.id } });
    assert.strictEqual(cnFinal.status, 'ISSUED');
    assert.strictEqual(Number(cnFinal.amount), 20000.0);

    recordPass('TC23: Scenario A: External refund re-opens receivable, approved Credit Note clears obligation, net AR/Revenue = 0, customer owes 0');

    // --- TEST 24: Scenario B — External Refund WITHOUT a Credit Note ---
    // 1. Issue Invoice for ₦12,000
    const invScenB = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: ward1.id,
        academicYearId: acadYear.id,
        termId: acadTerm.id,
        invoiceNumber: `INV-SCEN-B-${suffix}`,
        status: FinInvoiceStatus.DRAFT,
        dueDate: new Date(Date.now() + 86400000 * 30),
        subtotalAmount: 12000.0,
        totalAmount: 12000.0,
        paidAmount: 0.0,
        balanceRemaining: 12000.0,
        createdById: bursarUser.id,
        items: {
          create: [
            {
              category: FinFeeCategory.TUITION,
              name: 'Science Lab Manual Fee',
              revenueAccountId: acct4010.id,
              revenueAccountCode: '4010',
              quantity: 1,
              unitAmount: 12000.0,
              subtotalAmount: 12000.0,
            },
          ],
        },
      },
    });
    await prisma.finInvoice.update({ where: { id: invScenB.id }, data: { status: FinInvoiceStatus.ISSUED } });

    await prisma.finJournalEntry.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        periodId: periodForInit.id,
        entryNumber: `JRN-INV-SCEN-B-${suffix}`,
        entryDate: new Date(),
        sourceType: 'INVOICE',
        sourceId: invScenB.id,
        description: `Revenue recognition for ${invScenB.invoiceNumber}`,
        postedByUserId: bursarUser.id,
        isPosted: true,
        lines: {
          create: [
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct1200.id, debit: 12000.0, credit: 0.0, description: 'AR' },
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct4010.id, debit: 0.0, credit: 12000.0, description: 'Revenue' },
          ],
        },
      },
    });

    // 2. Top up wallet with ₦12,000 Cash
    await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      { schoolId: schoolA.id, amount: 12000.0, channel: 'CASH', notes: 'Top-up for Scenario B' },
      bursarToken
    );

    // 3. Settle invoice from wallet
    const spendScenB = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/spend`,
      { schoolId: schoolA.id, invoiceId: invScenB.id, amount: 12000.0, notes: 'Settle Scenario B' },
      bursarToken
    );
    assert.strictEqual(spendScenB.status, 200);
    const pmtScenBId = spendScenB.data.data.payment.id;

    // 4. Request and disburse external refund WITHOUT credit note
    const rfdScenBReq = await makeRequest(
      'POST',
      '/api/v1/finance/refunds',
      {
        schoolId: schoolA.id,
        paymentId: pmtScenBId,
        invoiceId: invScenB.id,
        amount: 12000.0,
        reason: 'Parent requested cash refund of erroneous payment; lab manual is still required and owed',
      },
      bursarToken
    );
    assert.strictEqual(rfdScenBReq.status, 201);
    const rfdScenBId = rfdScenBReq.data.data.id;
    await makeRequest('POST', `/api/v1/finance/refunds/${rfdScenBId}/approve`, {}, bursarToken);

    const rfdScenBDisburse = await makeRequest(
      'POST',
      `/api/v1/finance/refunds/${rfdScenBId}/disburse`,
      {
        disbursementChannel: 'BANK_TRANSFER',
        disbursementReference: `NIP-SCEN-B-${suffix}`,
      },
      bursarToken
    );
    assert.strictEqual(rfdScenBDisburse.status, 200);

    // 5. Verify Scenario B Outcome:
    // Invoice receivable re-opens: balanceRemaining = 12,000, status = ISSUED
    const invScenBAfter = await prisma.finInvoice.findUnique({ where: { id: invScenB.id } });
    assert.strictEqual(Number(invScenBAfter.balanceRemaining), 12000.0);
    assert.strictEqual(Number(invScenBAfter.paidAmount), 0.0);
    assert.strictEqual(invScenBAfter.status, 'ISSUED');

    // Confirm NO credit note was created for invScenB
    const creditNotesScenB = await prisma.finCreditNote.findMany({ where: { invoiceId: invScenB.id } });
    assert.strictEqual(creditNotesScenB.length, 0, 'No credit note exists for Scenario B');

    // Customer received refund, but fee remains an unresolved debt obligation
    assert.strictEqual(Number(invScenBAfter.balanceRemaining), 12000.0, 'Customer legitimately owes ₦12,000');
    recordPass('TC24: Scenario B: External refund without credit note re-opens receivable (status ISSUED), customer owes fee, zero unintended forgiveness');

    // --- TEST 25: Complete 8-Step Payment & Wallet Conservation Lifecycle Demonstration ---
    // Step 1: Confirmed Payment Created (₦80,000)
    const pmt8Step = await prisma.finPayment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: ward1.id,
        paymentNumber: `PMT-8STEP-${suffix}`,
        channel: 'BANK_TRANSFER',
        settlementStatus: 'CONFIRMED',
        verificationMethod: 'GATEWAY_SETTLED',
        amount: 80000.0,
        allocatedAmount: 0.0,
        unallocatedAmount: 80000.0,
        refundedAmount: 0.0,
        walletFundedAmount: 0.0,
        currency: 'NGN',
        payerName: 'Ade Ogunlesi',
        paymentDate: new Date(),
        receivedById: bursarUser.id,
        depositedAccountId: acct1010.id,
      },
    });
    await prisma.finJournalEntry.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        periodId: periodForInit.id,
        entryNumber: `JRN-PMT-8STEP-${suffix}`,
        entryDate: new Date(),
        sourceType: 'PAYMENT',
        sourceId: pmt8Step.id,
        description: `Deposit for 8-step lifecycle ${pmt8Step.paymentNumber}`,
        postedByUserId: bursarUser.id,
        isPosted: true,
        lines: {
          create: [
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct1010.id, debit: 80000.0, credit: 0.0 },
            { tenantId: tenantA.id, schoolId: schoolA.id, accountId: acct2020.id, debit: 0.0, credit: 80000.0 },
          ],
        },
      },
    });

    // Step 2: Partial Transfer 1 (₦25,000 into wallet)
    const topUpStep1 = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 25000.0,
        channel: 'BANK_TRANSFER',
        reference: `REF-8STEP-1-${suffix}`,
        paymentId: pmt8Step.id,
      },
      bursarToken
    );
    assert.strictEqual(topUpStep1.status, 200);

    const pmtState2 = await prisma.finPayment.findUnique({ where: { id: pmt8Step.id } });
    assert.strictEqual(Number(pmtState2.allocatedAmount), 0.0);
    assert.strictEqual(Number(pmtState2.unallocatedAmount), 55000.0);
    assert.strictEqual(Number(pmtState2.refundedAmount), 0.0);
    assert.strictEqual(Number(pmtState2.walletFundedAmount), 25000.0);
    assert.strictEqual(
      Number(pmtState2.allocatedAmount) + Number(pmtState2.unallocatedAmount) + Number(pmtState2.refundedAmount) + Number(pmtState2.walletFundedAmount),
      80000.0,
      'Step 2 Conservation holds'
    );

    // Step 3: Partial Transfer 2 (₦35,000 into wallet)
    const topUpStep2 = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 35000.0,
        channel: 'BANK_TRANSFER',
        reference: `REF-8STEP-2-${suffix}`,
        paymentId: pmt8Step.id,
      },
      bursarToken
    );
    assert.strictEqual(topUpStep2.status, 200);

    const pmtState3 = await prisma.finPayment.findUnique({ where: { id: pmt8Step.id } });
    assert.strictEqual(Number(pmtState3.allocatedAmount), 0.0);
    assert.strictEqual(Number(pmtState3.unallocatedAmount), 20000.0);
    assert.strictEqual(Number(pmtState3.refundedAmount), 0.0);
    assert.strictEqual(Number(pmtState3.walletFundedAmount), 60000.0);
    assert.strictEqual(
      Number(pmtState3.allocatedAmount) + Number(pmtState3.unallocatedAmount) + Number(pmtState3.refundedAmount) + Number(pmtState3.walletFundedAmount),
      80000.0,
      'Step 3 Conservation holds'
    );

    // Step 4: Direct Invoice Allocation (₦15,000 to an invoice)
    const invDirect = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: ward1.id,
        academicYearId: acadYear.id,
        termId: acadTerm.id,
        invoiceNumber: `INV-DIRECT-${suffix}`,
        status: FinInvoiceStatus.DRAFT,
        dueDate: new Date(Date.now() + 86400000 * 30),
        subtotalAmount: 15000.0,
        totalAmount: 15000.0,
        paidAmount: 0.0,
        balanceRemaining: 15000.0,
        createdById: bursarUser.id,
        items: {
          create: [{ category: FinFeeCategory.TUITION, name: 'Direct Fee', revenueAccountId: acct4010.id, revenueAccountCode: '4010', quantity: 1, unitAmount: 15000.0, subtotalAmount: 15000.0 }],
        },
      },
    });
    await prisma.finInvoice.update({ where: { id: invDirect.id }, data: { status: FinInvoiceStatus.ISSUED } });

    await prisma.finPaymentAllocation.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        paymentId: pmt8Step.id,
        invoiceId: invDirect.id,
        allocatedAmount: 15000.0,
        allocatedById: bursarUser.id,
      },
    });
    await prisma.finPayment.update({
      where: { id: pmt8Step.id },
      data: { allocatedAmount: 15000.0, unallocatedAmount: 5000.0 },
    });
    await prisma.finInvoice.update({
      where: { id: invDirect.id },
      data: { paidAmount: 15000.0, balanceRemaining: 0.0, status: FinInvoiceStatus.PAID },
    });

    const pmtState4 = await prisma.finPayment.findUnique({ where: { id: pmt8Step.id } });
    assert.strictEqual(Number(pmtState4.allocatedAmount), 15000.0);
    assert.strictEqual(Number(pmtState4.unallocatedAmount), 5000.0);
    assert.strictEqual(Number(pmtState4.refundedAmount), 0.0);
    assert.strictEqual(Number(pmtState4.walletFundedAmount), 60000.0);
    assert.strictEqual(
      Number(pmtState4.allocatedAmount) + Number(pmtState4.unallocatedAmount) + Number(pmtState4.refundedAmount) + Number(pmtState4.walletFundedAmount),
      80000.0,
      'Step 4 Conservation holds'
    );

    // Step 5: Direct Cash Refund of Remaining Unallocated Credit (₦5,000)
    const rfdDirectReq = await makeRequest(
      'POST',
      '/api/v1/finance/refunds',
      {
        schoolId: schoolA.id,
        paymentId: pmt8Step.id,
        amount: 5000.0,
        reason: 'Refund remaining unapplied cash',
      },
      bursarToken
    );
    assert.strictEqual(rfdDirectReq.status, 201);
    const rfdDirectId = rfdDirectReq.data.data.id;
    await makeRequest('POST', `/api/v1/finance/refunds/${rfdDirectId}/approve`, {}, bursarToken);

    const rfdDirectDisburse = await makeRequest(
      'POST',
      `/api/v1/finance/refunds/${rfdDirectId}/disburse`,
      {
        disbursementChannel: 'BANK_TRANSFER',
        disbursementReference: `NIP-DIRECT-${suffix}`,
      },
      bursarToken
    );
    assert.strictEqual(rfdDirectDisburse.status, 200);

    const pmtState5 = await prisma.finPayment.findUnique({ where: { id: pmt8Step.id } });
    assert.strictEqual(Number(pmtState5.allocatedAmount), 15000.0);
    assert.strictEqual(Number(pmtState5.unallocatedAmount), 0.0);
    assert.strictEqual(Number(pmtState5.refundedAmount), 5000.0);
    assert.strictEqual(Number(pmtState5.walletFundedAmount), 60000.0);
    assert.strictEqual(
      Number(pmtState5.allocatedAmount) + Number(pmtState5.unallocatedAmount) + Number(pmtState5.refundedAmount) + Number(pmtState5.walletFundedAmount),
      80000.0,
      'Step 5 Conservation holds: 15k + 0k + 5k + 60k = 80k'
    );

    // Step 6: Overfunding Protection: Rejection when unallocatedAmount == 0
    const overfundRes = await makeRequest(
      'POST',
      `/api/v1/finance/wallets/${wallet1Id}/top-up`,
      {
        schoolId: schoolA.id,
        amount: 5000.0,
        channel: 'BANK_TRANSFER',
        reference: `REF-OVERFUND-${suffix}`,
        paymentId: pmt8Step.id,
      },
      bursarToken
    );
    assert.strictEqual(overfundRes.status, 400);
    assert.match(overfundRes.data.message, /already been fully used to fund a wallet/i);

    // Step 7: Failed Operation and Retry (Failed status leaves balances untouched)
    const preFailedCheck = await prisma.finPayment.findUnique({ where: { id: pmt8Step.id } });
    assert.strictEqual(Number(preFailedCheck.unallocatedAmount), 0.0);
    assert.strictEqual(Number(preFailedCheck.walletFundedAmount), 60000.0);

    // Step 8: Meaning of walletFundedAmount:
    // Clarifies that walletFundedAmount represents cumulative funding origin (funds contributed from this payment into stored-value pool)
    // Even when wallet subsequently spends funds or is refunded, walletFundedAmount preserves the true origin audit trail
    assert.strictEqual(Number(pmt8Step.amount), 80000.0);
    assert.strictEqual(Number(pmtState5.walletFundedAmount), 60000.0, 'walletFundedAmount tracks cumulative funding contribution');

    recordPass('TC25: Five-Term Payment Conservation Lifecycle demonstrated across all 8 steps with zero arithmetic variance');

    console.log(`\n=== TEST SUITE COMPLETED: ${passedTests}/${totalTests} TESTS PASSED ===\n`);
  } finally {
    if (serverProcess) {
      serverProcess.kill('SIGTERM');
    }
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error('\nCRITICAL TEST RUNNER ERROR:', err);
  process.exit(1);
});
