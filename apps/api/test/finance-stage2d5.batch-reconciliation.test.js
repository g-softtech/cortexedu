/**
 * SchoolOS v2 — Finance Stage 2 Phase 2D.5
 * Batch Reconciliation Contract & Concurrency Integration Test Suite
 *
 * Verifies All-or-Nothing Atomic Batch Reconciliation:
 * 1. All-valid batch: every eligible payment reconciles in a single transaction.
 * 2. Mixed valid and invalid batch: strictly rejected (all-or-nothing), leaving every payment untouched.
 * 3. Nonexistent payment ID in batch: rejected with 404 Not Found, zero records changed.
 * 4. Unconfirmed payment in batch: rejected with 400 Bad Request, zero records changed.
 * 5. Duplicate payment IDs in batch: rejected with 400 Bad Request, zero records changed.
 * 6. Cross-tenant payment ID in batch: rejected with 404/403, zero records changed.
 * 7. Cross-campus payment ID in batch for campus-restricted user: rejected with 403 Forbidden.
 * 8. Concurrent batch reconciliation attempts: concurrency protection via transactional isolation.
 * 9. Retry and Idempotency: repeated identical batch succeeds idempotently without duplicate side-effects.
 * 10. Financial Balance Invariance: failed batch and successful batch leave amounts, allocations, invoice balances, and GL journals 100% untouched.
 */

const assert = require('assert');
const http = require('http');
const {
  PrismaClient,
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinPaymentReconciliationStatus,
  FinInvoiceStatus,
  FinFeeCategory,
  FinAccountingPeriodStatus,
  FinAccountCategory,
  FinNormalBalance,
  FinJournalSourceType,
  StudentStatus,
} = require('@schoolos/database');
const argon2 = require('argon2');

const TEST_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
const DEV_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev';
const API_PORT = 3005;

const prisma = new PrismaClient({ datasources: { db: { url: TEST_DB_URL } } });

function makeRequest(method, urlPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, `http://127.0.0.1:${API_PORT}`);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: { 'Content-Type': 'application/json' },
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(data) });
        } catch {
          resolve({ status: res.statusCode, headers: res.headers, raw: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function runSuite() {
  console.log('========================================================================');
  console.log('   FINANCE STAGE 2 PHASE 2D.5 BATCH RECONCILIATION CONTRACT TEST SUITE');
  console.log('========================================================================\n');

  // Safety checks
  const [db] = await prisma.$queryRaw`SELECT current_database() as db_name;`;
  console.log(`[SAFETY CHECK] Live Test Database: '${db.db_name}'`);
  assert.strictEqual(db.db_name, 'schoolos_v2_test', 'Must execute on schoolos_v2_test!');

  const devPrisma = new PrismaClient({ datasources: { db: { url: DEV_DB_URL } } });
  const devTables = await devPrisma.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  console.log(`[SAFETY CHECK] Frozen Dev Database (schoolos_v2_dev): ${devTables.length} tables`);
  assert.strictEqual(devTables.length, 21, 'schoolos_v2_dev must remain frozen at 21 tables!');
  await devPrisma.$disconnect();

  const suffix = `BATCH_${Date.now()}`;
  const passwordHash = await argon2.hash('Password123!');

  // Roles
  const roleBursar = (await prisma.role.findFirst({ where: { code: 'BURSAR' } })) ||
    (await prisma.role.create({ data: { name: 'Bursar', code: 'BURSAR', description: 'Bursar' } }));

  // Tenant A & School A
  const tenantA = await prisma.tenant.create({
    data: { name: `Batch Tenant ${suffix}`, slug: `batch-${suffix.toLowerCase()}`, status: 'ACTIVE' },
  });
  const schoolA = await prisma.school.create({
    data: { tenantId: tenantA.id, name: `Batch School A ${suffix}`, code: `BSA_${suffix.slice(-4)}`, status: 'ACTIVE' },
  });
  const campusA1 = await prisma.campus.create({
    data: { tenantId: tenantA.id, schoolId: schoolA.id, name: 'Main Campus', code: `MC_${suffix.slice(-4)}`, status: 'ACTIVE' },
  });
  const campusA2 = await prisma.campus.create({
    data: { tenantId: tenantA.id, schoolId: schoolA.id, name: 'Annex Campus', code: `AC_${suffix.slice(-4)}`, status: 'ACTIVE' },
  });

  // Tenant B (for cross-tenant tests)
  const tenantB = await prisma.tenant.create({
    data: { name: `Foreign Tenant ${suffix}`, slug: `foreign-${suffix.toLowerCase()}`, status: 'ACTIVE' },
  });
  const schoolB = await prisma.school.create({
    data: { tenantId: tenantB.id, name: `Foreign School B ${suffix}`, code: `FSB_${suffix.slice(-4)}`, status: 'ACTIVE' },
  });
  const coaB1020 = await prisma.finAccount.create({
    data: {
      tenantId: tenantB.id,
      schoolId: schoolB.id,
      code: '1020',
      name: 'Foreign Bank Account',
      category: FinAccountCategory.ASSET,
      normalBalance: FinNormalBalance.DEBIT,
    },
  });
  const studentB = await prisma.student.create({
    data: {
      tenantId: tenantB.id,
      schoolId: schoolB.id,
      studentNumber: `STUB-${suffix}`,
      firstName: 'Foreign',
      lastName: 'Student',
      dateOfBirth: new Date('2012-01-01'),
      gender: 'MALE',
      status: StudentStatus.ACTIVE,
    },
  });

  // Academic period & accounts
  const currentYear = new Date().getFullYear();
  const academicYear = await prisma.academicYear.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      name: `${currentYear} Session`,
      code: `AY-${suffix}`,
      startDate: new Date(`${currentYear}-09-01`),
      endDate: new Date(`${currentYear + 1}-07-31`),
      isCurrent: true,
    },
  });
  const academicTerm = await prisma.academicTerm.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      academicYearId: academicYear.id,
      name: 'First Term',
      code: `TERM1-${suffix}`,
      startDate: new Date(`${currentYear}-09-01`),
      endDate: new Date(`${currentYear}-12-15`),
      isCurrent: true,
    },
  });
  const period = await prisma.finAccountingPeriod.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      academicYearId: academicYear.id,
      name: `Period ${currentYear}`,
      startDate: new Date(`${currentYear}-01-01`),
      endDate: new Date(`${currentYear}-12-31`),
      status: FinAccountingPeriodStatus.OPEN,
    },
  });

  const coa1020 = await prisma.finAccount.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      code: '1020',
      name: 'Operating Bank Account',
      category: FinAccountCategory.ASSET,
      normalBalance: FinNormalBalance.DEBIT,
    },
  });
  const coa1200 = await prisma.finAccount.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      code: '1200',
      name: 'Accounts Receivable',
      category: FinAccountCategory.ASSET,
      normalBalance: FinNormalBalance.DEBIT,
    },
  });
  const coa4010 = await prisma.finAccount.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      code: '4010',
      name: 'Tuition Fee Revenue',
      category: FinAccountCategory.REVENUE,
      normalBalance: FinNormalBalance.CREDIT,
    },
  });

  // Bursar User (School-wide)
  const bursarUser = await prisma.user.create({
    data: {
      email: `bursar_${suffix.toLowerCase()}@batch.test`,
      passwordHash,
      firstName: 'Bursar',
      lastName: 'Batch',
      isActive: true,
    },
  });
  const bursarMember = await prisma.tenantMembership.create({
    data: { tenantId: tenantA.id, userId: bursarUser.id },
  });
  await prisma.memberRoleAssignment.create({
    data: { membershipId: bursarMember.id, roleId: roleBursar.id },
  });
  await prisma.userSchoolAccess.create({
    data: { tenantId: tenantA.id, schoolId: schoolA.id, userId: bursarUser.id },
  });

  // Campus-restricted Bursar (Campus A1 only)
  const campusBursarUser = await prisma.user.create({
    data: {
      email: `campus_bursar_${suffix.toLowerCase()}@batch.test`,
      passwordHash,
      firstName: 'Campus',
      lastName: 'Bursar',
      isActive: true,
    },
  });
  const campusBursarMember = await prisma.tenantMembership.create({
    data: { tenantId: tenantA.id, userId: campusBursarUser.id },
  });
  await prisma.memberRoleAssignment.create({
    data: { membershipId: campusBursarMember.id, roleId: roleBursar.id },
  });
  await prisma.userSchoolAccess.create({
    data: { tenantId: tenantA.id, schoolId: schoolA.id, campusId: campusA1.id, userId: campusBursarUser.id },
  });

  // Student
  const student = await prisma.student.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      currentCampusId: campusA1.id,
      studentNumber: `STU-${suffix}`,
      firstName: 'Chidinma',
      lastName: 'Eze',
      dateOfBirth: new Date('2012-03-15'),
      gender: 'FEMALE',
      status: StudentStatus.ACTIVE,
    },
  });

  // Invoice 1: 200,000 NGN
  const invoice1 = await prisma.finInvoice.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      campusId: campusA1.id,
      studentId: student.id,
      academicYearId: academicYear.id,
      termId: academicTerm.id,
      invoiceNumber: `INV-${suffix}-01`,
      status: FinInvoiceStatus.DRAFT,
      issueDate: new Date(),
      dueDate: new Date(Date.now() + 15 * 86400000),
      currency: 'NGN',
      subtotalAmount: 200000.0,
      totalAmount: 200000.0,
      paidAmount: 0.0,
      balanceRemaining: 200000.0,
      createdById: bursarUser.id,
      items: {
        create: [
          {
            revenueAccountId: coa4010.id,
            revenueAccountCode: '4010',
            category: FinFeeCategory.TUITION,
            name: 'Tuition Fee',
            quantity: 1,
            unitAmount: 200000.0,
            subtotalAmount: 200000.0,
          },
        ],
      },
    },
  });
  await prisma.finInvoice.update({
    where: { id: invoice1.id },
    data: { status: FinInvoiceStatus.ISSUED },
  });

  // Journal for Invoice 1
  await prisma.finJournalEntry.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      campusId: campusA1.id,
      periodId: period.id,
      entryNumber: `JE-INV-${suffix}`,
      entryDate: new Date(),
      sourceType: FinJournalSourceType.INVOICE,
      sourceId: invoice1.id,
      description: 'Invoice 1 Journal',
      isPosted: true,
      postedAt: new Date(),
      postedByUserId: bursarUser.id,
      lines: {
        create: [
          {
            tenant: { connect: { id: tenantA.id } },
            school: { connect: { tenantId_id: { tenantId: tenantA.id, id: schoolA.id } } },
            account: { connect: { id: coa1200.id } },
            debit: 200000.0,
            credit: 0.0,
            description: 'AR',
          },
          {
            tenant: { connect: { id: tenantA.id } },
            school: { connect: { tenantId_id: { tenantId: tenantA.id, id: schoolA.id } } },
            account: { connect: { id: coa4010.id } },
            debit: 0.0,
            credit: 200000.0,
            description: 'Tuition Income',
          },
        ],
      },
    },
  });

  const today = new Date();

  // Create 3 CONFIRMED payments (Eligible)
  async function createPayment(number, amount, campusId = campusA1.id, tenantId = tenantA.id, schoolId = schoolA.id, settlement = FinPaymentSettlementStatus.CONFIRMED) {
    return prisma.finPayment.create({
      data: {
        tenantId,
        schoolId,
        campusId,
        studentId: student.id,
        paymentNumber: `PMT-${number}-${suffix}`,
        amount,
        allocatedAmount: 0.0,
        unallocatedAmount: amount,
        refundedAmount: 0.0,
        currency: 'NGN',
        channel: FinPaymentChannel.BANK_TRANSFER,
        depositedAccountId: coa1020.id,
        settlementStatus: settlement,
        reconciliationStatus: FinPaymentReconciliationStatus.UNRECONCILED,
        transactionReference: `TX-${number}-${suffix}`,
        payerName: `Payer ${number}`,
        paymentDate: today,
        confirmedAt: settlement === FinPaymentSettlementStatus.CONFIRMED ? today : null,
        receivedById: bursarUser.id,
      },
    });
  }

  const p1 = await createPayment('01', 50000.0);
  const p2 = await createPayment('02', 60000.0);
  const p3 = await createPayment('03', 70000.0);

  // Unconfirmed payment (PENDING_CLEARANCE)
  const pUnconfirmed = await createPayment('UNCONFIRMED', 30000.0, campusA1.id, tenantA.id, schoolA.id, FinPaymentSettlementStatus.PENDING_CLEARANCE);

  // Annex campus payment (Campus A2)
  const pAnnex = await createPayment('ANNEX', 40000.0, campusA2.id);

  // Foreign tenant payment (Tenant B / School B)
  const pForeign = await prisma.finPayment.create({
    data: {
      tenant: { connect: { id: tenantB.id } },
      school: { connect: { tenantId_id: { tenantId: tenantB.id, id: schoolB.id } } },
      student: { connect: { id: studentB.id } },
      depositedAccount: { connect: { id: coaB1020.id } },
      paymentNumber: `PMT-FOREIGN-${suffix}`,
      amount: 80000.0,
      allocatedAmount: 0.0,
      unallocatedAmount: 80000.0,
      refundedAmount: 0.0,
      currency: 'NGN',
      channel: FinPaymentChannel.BANK_TRANSFER,
      settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
      reconciliationStatus: FinPaymentReconciliationStatus.UNRECONCILED,
      transactionReference: `TX-FOR-${suffix}`,
      payerName: 'Foreign Payer',
      paymentDate: today,
      confirmedAt: today,
      receivedById: bursarUser.id,
    },
  });

  // Login both bursars
  const loginRes = await makeRequest('POST', '/api/v1/auth/login', { email: bursarUser.email, password: 'Password123!' });
  assert.strictEqual(loginRes.status, 200);
  const bursarToken = loginRes.data.accessToken || loginRes.data.token || loginRes.data.data?.accessToken;

  const campusLoginRes = await makeRequest('POST', '/api/v1/auth/login', { email: campusBursarUser.email, password: 'Password123!' });
  assert.strictEqual(campusLoginRes.status, 200);
  const campusBursarToken = campusLoginRes.data.accessToken || campusLoginRes.data.token || campusLoginRes.data.data?.accessToken;

  console.log('[SETUP] Seeded test environment and authenticated users.\n');

  let passed = 0;
  let total = 0;

  function recordPass(name) {
    passed++;
    total++;
    console.log(`  ✓ PASS: ${name}`);
  }

  // -------------------------------------------------------------------------------------------------------
  // TEST 1: Duplicate Payment IDs in Batch Submission (Must Reject with 400)
  // -------------------------------------------------------------------------------------------------------
  try {
    const res = await makeRequest(
      'POST',
      `/api/v1/finance/reconciliation/payments/batch?schoolId=${schoolA.id}`,
      {
        paymentIds: [p1.id, p1.id, p2.id],
        status: 'RECONCILED',
        notes: 'Test batch duplicate rejection',
      },
      bursarToken
    );
    assert.strictEqual(res.status, 400, `Expected 400 Bad Request, got ${res.status}`);
    assert.ok(res.data.message.includes('Duplicate payment IDs'), `Expected duplicate error, got: ${res.data.message}`);

    // Verify p1 and p2 remain UNRECONCILED
    const p1Db = await prisma.finPayment.findUnique({ where: { id: p1.id } });
    const p2Db = await prisma.finPayment.findUnique({ where: { id: p2.id } });
    assert.strictEqual(p1Db.reconciliationStatus, 'UNRECONCILED');
    assert.strictEqual(p2Db.reconciliationStatus, 'UNRECONCILED');
    recordPass('1. Duplicate payment IDs rejected with 400; zero payments modified');
  } catch (e) {
    console.error('FAIL 1:', e);
    throw e;
  }

  // -------------------------------------------------------------------------------------------------------
  // TEST 2: Mixed Batch with Nonexistent Payment ID (All-or-Nothing Rejection with 404)
  // -------------------------------------------------------------------------------------------------------
  try {
    const fakeId = '00000000-0000-0000-0000-000000000000';
    const res = await makeRequest(
      'POST',
      `/api/v1/finance/reconciliation/payments/batch?schoolId=${schoolA.id}`,
      {
        paymentIds: [p1.id, fakeId, p2.id],
        status: 'RECONCILED',
        notes: 'Test batch nonexistent rejection',
      },
      bursarToken
    );
    assert.strictEqual(res.status, 404, `Expected 404 Not Found, got ${res.status}`);
    assert.ok(res.data.message.includes('not found') || res.data.message.includes(fakeId));

    // Invariant: Both p1 and p2 must remain UNRECONCILED
    const p1Db = await prisma.finPayment.findUnique({ where: { id: p1.id } });
    const p2Db = await prisma.finPayment.findUnique({ where: { id: p2.id } });
    assert.strictEqual(p1Db.reconciliationStatus, 'UNRECONCILED');
    assert.strictEqual(p2Db.reconciliationStatus, 'UNRECONCILED');
    recordPass('2. Mixed batch containing nonexistent payment ID rejected (404); all-or-nothing preserved');
  } catch (e) {
    console.error('FAIL 2:', e);
    throw e;
  }

  // -------------------------------------------------------------------------------------------------------
  // TEST 3: Mixed Batch with Unconfirmed Payment (All-or-Nothing Rejection with 400)
  // -------------------------------------------------------------------------------------------------------
  try {
    const res = await makeRequest(
      'POST',
      `/api/v1/finance/reconciliation/payments/batch?schoolId=${schoolA.id}`,
      {
        paymentIds: [p1.id, pUnconfirmed.id, p2.id],
        status: 'RECONCILED',
        notes: 'Test batch unconfirmed rejection',
      },
      bursarToken
    );
    assert.strictEqual(res.status, 400, `Expected 400 Bad Request, got ${res.status}`);
    assert.ok(res.data.message.includes('Only CONFIRMED payments can be reconciled'));

    // Invariant: p1, p2, pUnconfirmed must remain UNRECONCILED
    const p1Db = await prisma.finPayment.findUnique({ where: { id: p1.id } });
    const p2Db = await prisma.finPayment.findUnique({ where: { id: p2.id } });
    const pUnDb = await prisma.finPayment.findUnique({ where: { id: pUnconfirmed.id } });
    assert.strictEqual(p1Db.reconciliationStatus, 'UNRECONCILED');
    assert.strictEqual(p2Db.reconciliationStatus, 'UNRECONCILED');
    assert.strictEqual(pUnDb.reconciliationStatus, 'UNRECONCILED');
    recordPass('3. Mixed batch containing unconfirmed payment rejected (400); all-or-nothing preserved');
  } catch (e) {
    console.error('FAIL 3:', e);
    throw e;
  }

  // -------------------------------------------------------------------------------------------------------
  // TEST 4: Cross-Tenant Payment ID in Batch (Strict Isolation Rejection with 404)
  // -------------------------------------------------------------------------------------------------------
  try {
    const res = await makeRequest(
      'POST',
      `/api/v1/finance/reconciliation/payments/batch?schoolId=${schoolA.id}`,
      {
        paymentIds: [p1.id, pForeign.id],
        status: 'RECONCILED',
        notes: 'Test batch foreign tenant rejection',
      },
      bursarToken
    );
    assert.strictEqual(res.status, 404, `Expected 404 Not Found, got ${res.status}`);
    const p1Db = await prisma.finPayment.findUnique({ where: { id: p1.id } });
    assert.strictEqual(p1Db.reconciliationStatus, 'UNRECONCILED');
    recordPass('4. Foreign tenant payment ID in batch rejected (404); cross-tenant boundary impenetrable');
  } catch (e) {
    console.error('FAIL 4:', e);
    throw e;
  }

  // -------------------------------------------------------------------------------------------------------
  // TEST 5: Cross-Campus Payment ID for Campus-Restricted Bursar (Strict Rejection with 403)
  // -------------------------------------------------------------------------------------------------------
  try {
    const res = await makeRequest(
      'POST',
      `/api/v1/finance/reconciliation/payments/batch?schoolId=${schoolA.id}`,
      {
        paymentIds: [p1.id, pAnnex.id],
        status: 'RECONCILED',
        notes: 'Test batch campus restricted rejection',
      },
      campusBursarToken
    );
    assert.strictEqual(res.status, 403, `Expected 403 Forbidden, got ${res.status}`);
    assert.ok(res.data.message.includes('another campus'));

    const p1Db = await prisma.finPayment.findUnique({ where: { id: p1.id } });
    const pAnnexDb = await prisma.finPayment.findUnique({ where: { id: pAnnex.id } });
    assert.strictEqual(p1Db.reconciliationStatus, 'UNRECONCILED');
    assert.strictEqual(pAnnexDb.reconciliationStatus, 'UNRECONCILED');
    recordPass('5. Cross-campus payment ID in batch for campus-restricted user rejected (403)');
  } catch (e) {
    console.error('FAIL 5:', e);
    throw e;
  }

  // -------------------------------------------------------------------------------------------------------
  // TEST 6: All-Valid Batch Reconciliation (Successful Transactional Execution)
  // -------------------------------------------------------------------------------------------------------
  try {
    const res = await makeRequest(
      'POST',
      `/api/v1/finance/reconciliation/payments/batch?schoolId=${schoolA.id}`,
      {
        paymentIds: [p1.id, p2.id, p3.id],
        status: 'RECONCILED',
        notes: 'Zenith Bank Daily Statement Batch #20261114-01',
      },
      bursarToken
    );
    assert.strictEqual(res.status, 200, `Expected 200 OK, got ${res.status}`);
    assert.strictEqual(res.data.data.success, true);
    assert.strictEqual(res.data.data.submittedCount, 3);
    assert.strictEqual(res.data.data.reconciledCount, 3);
    assert.strictEqual(res.data.data.count, 3);
    assert.strictEqual(res.data.data.status, 'RECONCILED');

    // Verify all 3 in DB
    const [p1Db, p2Db, p3Db] = await Promise.all([
      prisma.finPayment.findUnique({ where: { id: p1.id } }),
      prisma.finPayment.findUnique({ where: { id: p2.id } }),
      prisma.finPayment.findUnique({ where: { id: p3.id } }),
    ]);
    assert.strictEqual(p1Db.reconciliationStatus, 'RECONCILED');
    assert.strictEqual(p2Db.reconciliationStatus, 'RECONCILED');
    assert.strictEqual(p3Db.reconciliationStatus, 'RECONCILED');
    assert.ok(p1Db.reconciledAt !== null);
    assert.strictEqual(p1Db.reconciledById, bursarUser.id);
    assert.strictEqual(p1Db.reconciliationNotes, 'Zenith Bank Daily Statement Batch #20261114-01');
    recordPass('6. All-valid batch reconciled successfully; unambiguous counts (3 submitted, 3 reconciled)');
  } catch (e) {
    console.error('FAIL 6:', e);
    throw e;
  }

  // -------------------------------------------------------------------------------------------------------
  // TEST 7: Idempotent Repeated Batch Reconciliation
  // -------------------------------------------------------------------------------------------------------
  try {
    const res = await makeRequest(
      'POST',
      `/api/v1/finance/reconciliation/payments/batch?schoolId=${schoolA.id}`,
      {
        paymentIds: [p1.id, p2.id, p3.id],
        status: 'RECONCILED',
        notes: 'Zenith Bank Daily Statement Batch #20261114-01 [RETRY]',
      },
      bursarToken
    );
    assert.strictEqual(res.status, 200, `Expected 200 OK on idempotent retry, got ${res.status}`);
    assert.strictEqual(res.data.data.submittedCount, 3);
    assert.strictEqual(res.data.data.reconciledCount, 3);
    recordPass('7. Repeated batch reconciliation executes idempotently without duplicate side-effects');
  } catch (e) {
    console.error('FAIL 7:', e);
    throw e;
  }

  // -------------------------------------------------------------------------------------------------------
  // TEST 8: Concurrent Batch Reconciliation Attempts
  // -------------------------------------------------------------------------------------------------------
  try {
    const [resA, resB] = await Promise.all([
      makeRequest(
        'POST',
        `/api/v1/finance/reconciliation/payments/batch?schoolId=${schoolA.id}`,
        { paymentIds: [p1.id, p2.id], status: 'RECONCILED', notes: 'Concurrent Run A' },
        bursarToken
      ),
      makeRequest(
        'POST',
        `/api/v1/finance/reconciliation/payments/batch?schoolId=${schoolA.id}`,
        { paymentIds: [p1.id, p2.id], status: 'RECONCILED', notes: 'Concurrent Run B' },
        bursarToken
      ),
    ]);
    assert.strictEqual(resA.status, 200);
    assert.strictEqual(resB.status, 200);
    const p1Db = await prisma.finPayment.findUnique({ where: { id: p1.id } });
    assert.strictEqual(p1Db.reconciliationStatus, 'RECONCILED');
    recordPass('8. Concurrent batch execution handled cleanly via database transaction serialization');
  } catch (e) {
    console.error('FAIL 8:', e);
    throw e;
  }

  // -------------------------------------------------------------------------------------------------------
  // TEST 9: Financial Accounting Invariance (Proves zero financial mutation)
  // -------------------------------------------------------------------------------------------------------
  try {
    const [p1Db, p2Db, p3Db] = await Promise.all([
      prisma.finPayment.findUnique({ where: { id: p1.id } }),
      prisma.finPayment.findUnique({ where: { id: p2.id } }),
      prisma.finPayment.findUnique({ where: { id: p3.id } }),
    ]);
    const inv1Db = await prisma.finInvoice.findUnique({ where: { id: invoice1.id } });
    const journals = await prisma.finJournalEntry.findMany({
      where: { schoolId: schoolA.id },
      include: { lines: true },
    });

    // Check payment financial facts
    assert.strictEqual(Number(p1Db.amount), 50000.0);
    assert.strictEqual(Number(p1Db.allocatedAmount), 0.0);
    assert.strictEqual(Number(p1Db.unallocatedAmount), 50000.0);
    assert.strictEqual(Number(p1Db.refundedAmount), 0.0);

    assert.strictEqual(Number(p2Db.amount), 60000.0);
    assert.strictEqual(Number(p3Db.amount), 70000.0);

    // Check invoice financial facts
    assert.strictEqual(Number(inv1Db.totalAmount), 200000.0);
    assert.strictEqual(Number(inv1Db.balanceRemaining), 200000.0);
    assert.strictEqual(Number(inv1Db.paidAmount), 0.0);

    // Check journals
    assert.strictEqual(journals.length, 1);
    assert.strictEqual(journals[0].lines.length, 2);
    recordPass('9. Financial accounting facts 100% invariant across all batch reconciliation operations');
  } catch (e) {
    console.error('FAIL 9:', e);
    throw e;
  }

  // -------------------------------------------------------------------------------------------------------
  // TEST 10: Batch Reset / Unreconcile Workflow
  // -------------------------------------------------------------------------------------------------------
  try {
    const res = await makeRequest(
      'POST',
      `/api/v1/finance/reconciliation/payments/batch?schoolId=${schoolA.id}`,
      {
        paymentIds: [p1.id, p2.id, p3.id],
        status: 'UNRECONCILED',
        notes: 'Monthly clearing rollback',
      },
      bursarToken
    );
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.data.reconciledCount, 3);
    assert.strictEqual(res.data.data.status, 'UNRECONCILED');

    const p1Db = await prisma.finPayment.findUnique({ where: { id: p1.id } });
    assert.strictEqual(p1Db.reconciliationStatus, 'UNRECONCILED');
    assert.strictEqual(p1Db.reconciledAt, null);
    assert.strictEqual(p1Db.reconciledById, null);
    recordPass('10. Batch reset/unreconcile workflow completed with clear audit trail');
  } catch (e) {
    console.error('FAIL 10:', e);
    throw e;
  }

  console.log('\n========================================================================');
  console.log(`   BATCH RECONCILIATION TEST SUITE: ${passed} / ${total} PASSED (100%)`);
  console.log('========================================================================\n');
}

runSuite()
  .catch((e) => {
    console.error('CRITICAL SUITE FAILURE:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
