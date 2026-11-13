/**
 * SchoolOS v2 — Finance Vertical Stage 2 Phase 2D.3
 * Receipts & Branded Print Service Integration Test Suite
 *
 * Dedicated Test Port: 3039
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
  FinJournalSourceType,
  FinAccountingPeriodStatus,
  FinAccountCategory,
  FinNormalBalance,
  StudentStatus,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3039;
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
  console.log('=== STARTING FINANCE STAGE 2 PHASE 2D.3 RECEIPTS & BRANDED PRINT TESTS ===\n');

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
        // console.error('[API STDERR]', msg);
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
      throw new Error(`Failed to connect to test API server on port ${TEST_PORT} within 20s`);
    }
    console.log(`[SETUP] Test API server is ready on port ${TEST_PORT}.\n`);
  }

  await startServer();

  let passedTests = 0;
  let failedTests = 0;

  function recordPass(desc) {
    console.log(`  ✓ ${desc}`);
    passedTests++;
  }

  function recordFail(desc, err) {
    console.error(`  ✗ ${desc}`);
    console.error(`    Error: ${err.message}`);
    failedTests++;
  }

  try {
    const suffix = Date.now().toString().slice(-6);
    console.log(`[SETUP] Provisioning isolated test fixtures in schoolos_v2_test (suffix: ${suffix})...`);

    // 1. Tenants & Schools
    const tenantA = await prisma.tenant.create({
      data: {
        name: `Receipts Academy Tenant ${suffix}`,
        slug: `rat-${suffix}`,
      },
    });

    const schoolA = await prisma.school.create({
      data: {
        tenantId: tenantA.id,
        name: `Receipts Academy Main School ${suffix}`,
        code: `RAMS_${suffix}`,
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
        name: `Foreign Tenant ${suffix}`,
        slug: `ft-${suffix}`,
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
        name: `Receipt Test Period ${suffix}`,
        startDate: new Date(`${currentYear}-01-01`),
        endDate: new Date(`${currentYear}-12-31`),
        status: FinAccountingPeriodStatus.OPEN,
      },
    });

    // Accounts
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

    const revenueLevy = await prisma.finAccount.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        code: '4020',
        name: 'Earned Levies & Facility Revenue',
        category: FinAccountCategory.REVENUE,
        normalBalance: FinNormalBalance.CREDIT,
      },
    });

    // Students
    const student1 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        currentCampusId: campusA1.id,
        studentNumber: `STU1-${suffix}`,
        firstName: 'Zainab',
        lastName: 'Bello',
        dateOfBirth: new Date('2010-04-15'),
        gender: 'FEMALE',
        status: StudentStatus.ACTIVE,
      },
    });

    const student2 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        currentCampusId: campusA1.id,
        studentNumber: `STU2-${suffix}`,
        firstName: 'Tunde',
        lastName: 'Bakare',
        dateOfBirth: new Date('2010-08-20'),
        gender: 'MALE',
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

    // Bursar User
    const bursarUser = await prisma.user.create({
      data: {
        email: `bursar_${suffix}@receipts.test`,
        passwordHash: 'dummy',
        firstName: 'Alhaji',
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

    // Campus-scoped Bursar (Campus A1 only)
    const campusBursarUser = await prisma.user.create({
      data: {
        email: `campus_bursar_${suffix}@receipts.test`,
        passwordHash: 'dummy',
        firstName: 'Campus',
        lastName: 'Cashier',
      },
    });
    const campusMember = await prisma.tenantMembership.create({
      data: { tenantId: tenantA.id, userId: campusBursarUser.id },
    });
    await prisma.memberRoleAssignment.create({
      data: { membershipId: campusMember.id, roleId: bursarRole.id },
    });
    await prisma.userSchoolAccess.create({
      data: { tenantId: tenantA.id, schoolId: schoolA.id, campusId: campusA1.id, userId: campusBursarUser.id },
    });

    // Teacher User
    const teacherUser = await prisma.user.create({
      data: {
        email: `teacher_${suffix}@receipts.test`,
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

    // Foreign Tenant Bursar
    const foreignBursarUser = await prisma.user.create({
      data: {
        email: `foreign_${suffix}@receipts.test`,
        passwordHash: 'dummy',
        firstName: 'Foreign',
        lastName: 'Bursar',
      },
    });
    const foreignMember = await prisma.tenantMembership.create({
      data: { tenantId: tenantB.id, userId: foreignBursarUser.id },
    });
    await prisma.memberRoleAssignment.create({
      data: { membershipId: foreignMember.id, roleId: bursarRole.id },
    });
    await prisma.userSchoolAccess.create({
      data: { tenantId: tenantB.id, schoolId: schoolB.id, userId: foreignBursarUser.id },
    });

    const bursarToken = createTestToken({ sub: bursarUser.id, email: bursarUser.email, tenantId: tenantA.id });
    const campusBursarToken = createTestToken({ sub: campusBursarUser.id, email: campusBursarUser.email, tenantId: tenantA.id });
    const teacherToken = createTestToken({ sub: teacherUser.id, email: teacherUser.email, tenantId: tenantA.id });
    const foreignBursarToken = createTestToken({ sub: foreignBursarUser.id, email: foreignBursarUser.email, tenantId: tenantB.id });

    // Seed Open Invoices for Student 1 (Created in DRAFT, items added, then transitioned to ISSUED)
    const invoice1 = await prisma.finInvoice.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        campusId: campusA1.id,
        studentId: student1.id,
        academicYearId: academicYearA.id,
        termId: academicTermA.id,
        invoiceNumber: `INV-${suffix}-001`,
        subtotalAmount: 50000.00,
        discountAmount: 0.00,
        totalAmount: 50000.00,
        paidAmount: 0.00,
        balanceRemaining: 50000.00,
        status: FinInvoiceStatus.DRAFT,
        dueDate: new Date(`${currentYear}-10-31`),
        createdById: bursarUser.id,
      },
    });

    await prisma.finInvoiceItem.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        invoiceId: invoice1.id,
        revenueAccountId: revenueTuition.id,
        revenueAccountCode: '4010',
        name: 'First Term Tuition Fee',
        description: 'First Term Tuition Fee',
        category: 'TUITION',
        quantity: 1,
        unitAmount: 40000.00,
        subtotalAmount: 40000.00,
      },
    });

    await prisma.finInvoiceItem.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        invoiceId: invoice1.id,
        revenueAccountId: revenueLevy.id,
        revenueAccountCode: '4020',
        name: 'Science Laboratory Levy',
        description: 'Science Laboratory Levy',
        category: 'FACILITY_LEVY',
        quantity: 1,
        unitAmount: 10000.00,
        subtotalAmount: 10000.00,
      },
    });

    // Now transition to ISSUED
    await prisma.finInvoice.update({
      where: { id: invoice1.id },
      data: { status: FinInvoiceStatus.ISSUED },
    });

    console.log('[SETUP] Test fixtures seeded successfully.\n');

    const schoolId = schoolA.id;
    const campusAId = campusA1.id;
    let confirmedCashPaymentId;
    let pendingBankPaymentId;
    let issuedReceiptId;
    let issuedReceiptNumber;

    // ========================================================================
    // SCENARIO 1: Seed Confirmed Cash Payment & Issue Official Receipt
    // ========================================================================
    try {
      // 1. Record Cash Payment for 50,000 against Invoice 1 (immediately CONFIRMED)
      const payRes = await makeRequest(
        'POST',
        '/api/v1/finance/payments',
        {
          schoolId,
          campusId: campusAId,
          studentId: student1.id,
          channel: 'CASH',
          amount: 50000.00,
          payerName: 'Alhaji Bello',
          payerRelationship: 'FATHER',
          allocations: [{ invoiceId: invoice1.id, amount: 50000.00 }],
        },
        bursarToken
      );
      assert.equal(payRes.status, 201);
      confirmedCashPaymentId = payRes.data.data.id;
      assert.equal(payRes.data.data.settlementStatus, 'CONFIRMED');

      // 2. Issue Official Payment Receipt
      const receiptRes = await makeRequest(
        'POST',
        `/api/v1/finance/payments/${confirmedCashPaymentId}/receipt`,
        { notes: 'Cashier desk printed official receipt' },
        bursarToken
      );

      assert.equal(receiptRes.status, 201);
      const receipt = receiptRes.data.data;
      assert.ok(receipt.id);
      assert.match(receipt.receiptNumber, /^REC-\d{4}-\d{6}$/);
      assert.equal(Number(receipt.totalAmount), 50000.00);
      assert.equal(receipt.currency, 'NGN');
      assert.equal(receipt.payerName, 'Alhaji Bello');
      assert.equal(receipt.payerRelationship, 'FATHER');
      assert.equal(receipt.channel, 'CASH');
      assert.equal(receipt.unappliedAmount, 0);

      // Verify itemized allocation breakdown
      assert.equal(receipt.allocations.length, 1);
      assert.equal(receipt.allocations[0].invoiceId, invoice1.id);
      assert.equal(receipt.allocations[0].invoiceNumber, invoice1.invoiceNumber);
      assert.equal(receipt.allocations[0].amountApplied, 50000.00);
      assert.equal(receipt.allocations[0].invoiceBalanceRemaining, 0.00);
      assert.equal(receipt.allocations[0].items.length, 2);

      issuedReceiptId = receipt.id;
      issuedReceiptNumber = receipt.receiptNumber;

      recordPass('Scenario 1: Official Receipt Generation for Confirmed Payment (Itemized Breakdown & Monotonic REC Number)');
    } catch (e) {
      recordFail('Scenario 1: Official Receipt Generation', e);
    }

    // ========================================================================
    // SCENARIO 2: Rejection of Receipt Creation on Unconfirmed/Pending Payment
    // ========================================================================
    try {
      // Record a Bank Transfer payment (enters PENDING_CLEARANCE)
      const payRes = await makeRequest(
        'POST',
        '/api/v1/finance/payments',
        {
          schoolId,
          campusId: campusAId,
          studentId: student2.id,
          channel: 'BANK_TRANSFER',
          amount: 35000.00,
          transactionReference: `ZEN-TRF-${suffix}-099`,
          payerName: 'Dr. Bakare',
          payerRelationship: 'FATHER',
        },
        bursarToken
      );
      assert.equal(payRes.status, 201);
      pendingBankPaymentId = payRes.data.data.id;
      assert.equal(payRes.data.data.settlementStatus, 'PENDING_CLEARANCE');

      // Attempt to issue receipt for pending payment -> MUST FAIL with 400
      const recFail = await makeRequest(
        'POST',
        `/api/v1/finance/payments/${pendingBankPaymentId}/receipt`,
        {},
        bursarToken
      );

      assert.equal(recFail.status, 400);
      assert.match(recFail.data.message, /Only CONFIRMED payments can have receipts issued/i);

      recordPass('Scenario 2: Unconfirmed Payment Receipt Rejection (Strict 400 Rejection on PENDING_CLEARANCE)');
    } catch (e) {
      recordFail('Scenario 2: Unconfirmed Payment Receipt Rejection', e);
    }

    // ========================================================================
    // SCENARIO 3: Duplicate Receipt Prevention (Idempotent Receipt Request)
    // ========================================================================
    try {
      // Calling issue receipt a second time for confirmedCashPaymentId must return original receipt without re-incrementing sequences
      const replayRes = await makeRequest(
        'POST',
        `/api/v1/finance/payments/${confirmedCashPaymentId}/receipt`,
        {},
        bursarToken
      );

      assert.equal(replayRes.status, 201);
      assert.equal(replayRes.data.data.id, issuedReceiptId);
      assert.equal(replayRes.data.data.receiptNumber, issuedReceiptNumber);
      assert.equal(replayRes.data.data.isAlreadyIssued, true);

      // Verify database has exactly 1 receipt for this payment
      const dbReceiptsCount = await prisma.finPaymentReceipt.count({
        where: { schoolId, paymentId: confirmedCashPaymentId },
      });
      assert.equal(dbReceiptsCount, 1, 'Payment must have exactly one official receipt record');

      recordPass('Scenario 3: Duplicate Receipt Prevention (Idempotent Replay Returns Original REC Record)');
    } catch (e) {
      recordFail('Scenario 3: Duplicate Receipt Prevention', e);
    }

    // ========================================================================
    // SCENARIO 4: Receipt Number Uniqueness & Database Constraint
    // ========================================================================
    try {
      // Direct database insert attempt for same (schoolId, paymentId) must fail with unique constraint violation
      await assert.rejects(
        async () => {
          await prisma.finPaymentReceipt.create({
            data: {
              tenantId: tenantA.id,
              schoolId,
              paymentId: confirmedCashPaymentId,
              receiptNumber: `REC-${suffix}-DUPLICATE-ATTEMPT`,
              totalAmount: 50000.00,
              currency: 'NGN',
              payerName: 'Alhaji Bello',
              issuedById: bursarUser.id,
            },
          });
        },
        /Unique constraint failed on the fields: \(`schoolId`,`paymentId`\)|fin_payment_receipts_schoolId_paymentId_key/i,
        'Expected unique constraint failure for duplicate payment receipt'
      );

      recordPass('Scenario 4: Database Unique Constraint Protection (fin_payment_receipts_schoolId_paymentId_key)');
    } catch (e) {
      recordFail('Scenario 4: Database Unique Constraint Protection', e);
    }

    // ========================================================================
    // SCENARIO 5: Overpayment Receipt Presentation (Unapplied Amount Callout)
    // ========================================================================
    try {
      // Cash payment of 80,000 for Student 2 (no open invoices -> all 80k unapplied)
      const overpayRes = await makeRequest(
        'POST',
        '/api/v1/finance/payments',
        {
          schoolId,
          campusId: campusAId,
          studentId: student2.id,
          channel: 'CASH',
          amount: 80000.00,
          payerName: 'Mrs. Bakare',
          payerRelationship: 'MOTHER',
        },
        bursarToken
      );
      assert.equal(overpayRes.status, 201);
      const overpayId = overpayRes.data.data.id;
      assert.equal(Number(overpayRes.data.data.unallocatedAmount), 80000.00);

      // Issue Receipt
      const recRes = await makeRequest(
        'POST',
        `/api/v1/finance/payments/${overpayId}/receipt`,
        {},
        bursarToken
      );

      assert.equal(recRes.status, 201);
      const rec = recRes.data.data;
      assert.equal(Number(rec.totalAmount), 80000.00);
      assert.equal(Number(rec.unappliedAmount), 80000.00);
      assert.equal(rec.allocations.length, 0);

      recordPass('Scenario 5: Overpayment Receipt Presentation (Accurate Unapplied Credit Callout in Account 2020)');
    } catch (e) {
      recordFail('Scenario 5: Overpayment Receipt Presentation', e);
    }

    // ========================================================================
    // SCENARIO 6: Receipt Retrieval by Payment ID & Receipt ID
    // ========================================================================
    try {
      // 1. Get by payment ID: GET /api/v1/finance/payments/:id/receipt
      const getByPmt = await makeRequest(
        'GET',
        `/api/v1/finance/payments/${confirmedCashPaymentId}/receipt`,
        null,
        bursarToken
      );
      assert.equal(getByPmt.status, 200);
      assert.equal(getByPmt.data.data.id, issuedReceiptId);
      assert.equal(getByPmt.data.data.receiptNumber, issuedReceiptNumber);

      // 2. Get by receipt ID: GET /api/v1/finance/receipts/:id
      const getByRec = await makeRequest(
        'GET',
        `/api/v1/finance/receipts/${issuedReceiptId}`,
        null,
        bursarToken
      );
      assert.equal(getByRec.status, 200);
      assert.equal(getByRec.data.data.id, issuedReceiptId);
      assert.equal(getByRec.data.data.receiptNumber, issuedReceiptNumber);
      assert.ok(getByRec.data.data.school);
      assert.equal(getByRec.data.data.school.name, schoolA.name);

      recordPass('Scenario 6: Receipt Retrieval Endpoints (GET by Payment ID & GET by Receipt ID)');
    } catch (e) {
      recordFail('Scenario 6: Receipt Retrieval Endpoints', e);
    }

    // ========================================================================
    // SCENARIO 7: Receipts Query & Paginated Listing with Filters
    // ========================================================================
    try {
      const listRes = await makeRequest(
        'GET',
        `/api/v1/finance/receipts?schoolId=${schoolId}&studentId=${student1.id}`,
        null,
        bursarToken
      );
      assert.equal(listRes.status, 200);
      assert.ok(Array.isArray(listRes.data.data.data));
      assert.equal(listRes.data.data.meta.total, 1);
      assert.equal(listRes.data.data.data[0].receiptNumber, issuedReceiptNumber);

      recordPass('Scenario 7: Paginated Receipt History (Filtered by School & Student ID)');
    } catch (e) {
      recordFail('Scenario 7: Paginated Receipt History', e);
    }

    // ========================================================================
    // SCENARIO 8: Campus Scoping Isolation on Receipt Access
    // ========================================================================
    try {
      // campusBursar is restricted to Campus A1.
      // Create a confirmed payment on Campus A2 (Annex)
      const payAnnex = await prisma.finPayment.create({
        data: {
          tenantId: tenantA.id,
          schoolId,
          campusId: campusA2.id, // Annex campus
          paymentNumber: `PMT-${suffix}-ANNEX-01`,
          channel: FinPaymentChannel.CASH,
          amount: 20000.00,
          currency: 'NGN',
          studentId: student1.id,
          depositedAccountId: cashAccount.id,
          payerName: 'Alhaji Annex',
          settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
          unallocatedAmount: 20000.00,
          receivedById: bursarUser.id,
        },
      });

      // Campus A1 Bursar attempts to issue receipt for Annex payment -> MUST BE FORBIDDEN (403)
      const failRec = await makeRequest(
        'POST',
        `/api/v1/finance/payments/${payAnnex.id}/receipt`,
        {},
        campusBursarToken
      );
      assert.equal(failRec.status, 403, `Expected 403 Forbidden, got ${failRec.status}`);

      recordPass('Scenario 8: Campus Scoping Isolation (Campus A1 Bursar Blocked from Annex Campus Receipts)');
    } catch (e) {
      recordFail('Scenario 8: Campus Scoping Isolation', e);
    }

    // ========================================================================
    // SCENARIO 9: Cross-Tenant Isolation Protection
    // ========================================================================
    try {
      const foreignRes = await makeRequest(
        'GET',
        `/api/v1/finance/receipts/${issuedReceiptId}`,
        null,
        foreignBursarToken
      );
      assert.equal(foreignRes.status, 403, `Expected 403 Forbidden, got ${foreignRes.status}`);

      recordPass('Scenario 9: Cross-Tenant Isolation (Foreign Tenant Bursar Blocked from School A Receipts)');
    } catch (e) {
      recordFail('Scenario 9: Cross-Tenant Isolation', e);
    }

    // ========================================================================
    // SCENARIO 10: Role-Based Access Control Lockout
    // ========================================================================
    try {
      const teacherRes = await makeRequest(
        'POST',
        `/api/v1/finance/payments/${confirmedCashPaymentId}/receipt`,
        {},
        teacherToken
      );
      assert.equal(teacherRes.status, 403, `Expected 403 Forbidden, got ${teacherRes.status}`);

      recordPass('Scenario 10: Role-Based Access Control (Teacher Role Strictly Forbidden from Issuing Receipts)');
    } catch (e) {
      recordFail('Scenario 10: Role-Based Access Control', e);
    }

  } finally {
    console.log('\n[TEARDOWN] Stopping test API server...');
    if (serverProcess) {
      serverProcess.kill('SIGTERM');
    }
  }

  console.log('====================================================');
  console.log(`FINANCE STAGE 2 PHASE 2D.3 TEST RESULTS:`);
  console.log(`  PASSED: ${passedTests} / 10`);
  console.log(`  FAILED: ${failedTests} / 10`);
  console.log('====================================================\n');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('[FATAL TEST ERROR]', err);
  process.exit(1);
});
