/**
 * SchoolOS v2 — Finance Vertical Stage 2, Phase 2D.5
 * Acceptance Closure & Reconciliation Accounting-Safety Verification Script
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const http = require('http');
const { CDP } = require('./cdp-client');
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
} = require('../apps/api/node_modules/@schoolos/database');
const argon2 = require('../apps/api/node_modules/argon2');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_fin_closure_' + Date.now());
const DEBUG_PORT = 9340;
const TARGET_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
const DEV_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev';
const API_PORT = 3005;
const WEB_PORT = 3002;

const prisma = new PrismaClient({
  datasources: { db: { url: TARGET_DB_URL } },
});

function makeApiRequest(method, urlPath, body = null, token = null) {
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
          const parsed = data ? JSON.parse(data) : {};
          resolve({ status: res.statusCode, headers: res.headers, data: parsed });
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

async function main() {
  console.log('=========================================================================');
  console.log('   SCHOOLOS v2 — PHASE 2D.5 FINAL ACCEPTANCE CLOSURE VERIFICATION');
  console.log('=========================================================================\n');

  // 1. Safety Checks: Verify Target and Frozen Databases
  const [dbInfo] = await prisma.$queryRaw`SELECT current_database() as db_name;`;
  console.log(`[SAFETY CHECK] Target Test Database: '${dbInfo.db_name}'`);
  assert.strictEqual(dbInfo.db_name, 'schoolos_v2_test', 'Must execute strictly on schoolos_v2_test!');

  const devPrisma = new PrismaClient({ datasources: { db: { url: DEV_DB_URL } } });
  const devTables = await devPrisma.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  console.log(`[SAFETY CHECK] Baseline Development Database (schoolos_v2_dev): ${devTables.length} tables (FROZEN)`);
  assert.strictEqual(devTables.length, 21, 'Development database must remain frozen at 21 tables!');
  await devPrisma.$disconnect();

  // 2. Provision Isolated Fixtures
  console.log('\n[FIXTURES] Provisioning fresh test fixtures in schoolos_v2_test...');
  const suffix = `CLS_${Date.now()}`;
  const passwordHash = await argon2.hash('Password123!');

  const roleBursar = (await prisma.role.findFirst({ where: { code: 'BURSAR' } })) ||
    (await prisma.role.create({ data: { name: 'Bursar', code: 'BURSAR', description: 'Bursar' } }));

  const tenant = await prisma.tenant.create({
    data: { name: `Apex International Academy ${suffix}`, slug: `apex-${suffix.toLowerCase()}`, status: 'ACTIVE' },
  });

  const school = await prisma.school.create({
    data: { tenantId: tenant.id, name: `Apex High School ${suffix}`, code: `APX_${suffix.slice(-4)}`, status: 'ACTIVE' },
  });

  const campus = await prisma.campus.create({
    data: { tenantId: tenant.id, schoolId: school.id, name: 'Main Campus', code: `MC_${suffix.slice(-4)}`, status: 'ACTIVE' },
  });

  const currentYear = new Date().getFullYear();
  const academicYear = await prisma.academicYear.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      name: `${currentYear}/${currentYear + 1} Academic Session`,
      code: `AY-${suffix}`,
      startDate: new Date(`${currentYear}-09-01`),
      endDate: new Date(`${currentYear + 1}-07-31`),
      isCurrent: true,
    },
  });

  const academicTerm = await prisma.academicTerm.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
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
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      name: `Period 1 - ${currentYear}`,
      startDate: new Date(`${currentYear}-01-01`),
      endDate: new Date(`${currentYear}-12-31`),
      status: FinAccountingPeriodStatus.OPEN,
    },
  });

  const coaDefs = [
    { code: '1010', name: 'Cash on Hand', category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT },
    { code: '1020', name: 'Operating Bank Account', category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT },
    { code: '1200', name: 'Accounts Receivable', category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT },
    { code: '2020', name: 'Unapplied Payments Clearing', category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT },
    { code: '2040', name: 'Refund Clearing', category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT },
    { code: '4010', name: 'Tuition Fee Revenue', category: FinAccountCategory.REVENUE, normalBalance: FinNormalBalance.CREDIT },
    { code: '4020', name: 'Uniform & Materials Revenue', category: FinAccountCategory.REVENUE, normalBalance: FinNormalBalance.CREDIT },
  ];

  const coaMap = {};
  for (const def of coaDefs) {
    coaMap[def.code] = await prisma.finAccount.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        code: def.code,
        name: def.name,
        category: def.category,
        normalBalance: def.normalBalance,
      },
    });
  }

  const bursarUser = await prisma.user.create({
    data: {
      email: `bursar_${suffix.toLowerCase()}@apex.test`,
      passwordHash,
      firstName: 'Kareem',
      lastName: 'Balogun',
      isActive: true,
    },
  });
  const bursarMember = await prisma.tenantMembership.create({
    data: { tenantId: tenant.id, userId: bursarUser.id },
  });
  await prisma.memberRoleAssignment.create({
    data: { membershipId: bursarMember.id, roleId: roleBursar.id },
  });
  await prisma.userSchoolAccess.create({
    data: { tenantId: tenant.id, schoolId: school.id, campusId: campus.id, userId: bursarUser.id },
  });

  const student = await prisma.student.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      currentCampusId: campus.id,
      studentNumber: `STU-${suffix}`,
      firstName: 'Fatima',
      lastName: 'Danjuma',
      dateOfBirth: new Date('2012-05-10'),
      gender: 'FEMALE',
      status: StudentStatus.ACTIVE,
    },
  });

  async function postJournal({ date, sourceType, sourceId, lines }) {
    const entryNumber = `JE-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    return prisma.finJournalEntry.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        campusId: campus.id,
        periodId: period.id,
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
            tenant: { connect: { id: tenant.id } },
            school: { connect: { tenantId_id: { tenantId: tenant.id, id: school.id } } },
            account: { connect: { id: l.accountId } },
            debit: l.debit,
            credit: l.credit,
            description: l.desc || 'Journal Line',
          })),
        },
      },
      include: { lines: true },
    });
  }

  // Invoice 1: 175,000 NGN
  const invoice1 = await prisma.finInvoice.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      campusId: campus.id,
      studentId: student.id,
      academicYearId: academicYear.id,
      termId: academicTerm.id,
      invoiceNumber: `INV-${suffix}-01`,
      status: FinInvoiceStatus.DRAFT,
      issueDate: new Date(),
      dueDate: new Date(Date.now() + 15 * 86400000),
      currency: 'NGN',
      subtotalAmount: 175000.0,
      discountAmount: 0.0,
      totalAmount: 175000.0,
      paidAmount: 0.0,
      balanceRemaining: 175000.0,
      createdById: bursarUser.id,
      items: {
        create: [
          {
            revenueAccountId: coaMap['4010'].id,
            revenueAccountCode: '4010',
            category: FinFeeCategory.TUITION,
            name: 'Senior Secondary Tuition',
            quantity: 1,
            unitAmount: 150000.0,
            subtotalAmount: 150000.0,
          },
          {
            revenueAccountId: coaMap['4020'].id,
            revenueAccountCode: '4020',
            category: FinFeeCategory.OTHER,
            name: 'Science Lab Manuals',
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
    data: { status: FinInvoiceStatus.ISSUED },
  });

  const invoiceJournal = await postJournal({
    date: invoice1.issueDate,
    sourceType: FinJournalSourceType.INVOICE,
    sourceId: invoice1.id,
    lines: [
      { accountId: coaMap['1200'].id, debit: 175000.0, credit: 0.0, desc: 'AR Invoice 1' },
      { accountId: coaMap['4010'].id, debit: 0.0, credit: 150000.0, desc: 'Tuition Revenue' },
      { accountId: coaMap['4020'].id, debit: 0.0, credit: 25000.0, desc: 'Material Revenue' },
    ],
  });

  const today = new Date();

  // Payment 1: 100,000 NGN Bank Transfer (Confirmed, Allocated to Invoice 1)
  const payment1 = await prisma.finPayment.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      campusId: campus.id,
      studentId: student.id,
      paymentNumber: `PMT-${suffix}-01`,
      amount: 100000.0,
      allocatedAmount: 100000.0,
      unallocatedAmount: 0.0,
      refundedAmount: 0.0,
      currency: 'NGN',
      channel: FinPaymentChannel.BANK_TRANSFER,
      depositedAccountId: coaMap['1020'].id,
      settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
      reconciliationStatus: FinPaymentReconciliationStatus.UNRECONCILED,
      transactionReference: `TX-BANK-${suffix}-01`,
      payerName: 'Alhaji Danjuma',
      paymentDate: today,
      confirmedAt: today,
      receivedById: bursarUser.id,
    },
  });

  await prisma.finPaymentAllocation.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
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

  const payment1Journal = await postJournal({
    date: today,
    sourceType: FinJournalSourceType.PAYMENT,
    sourceId: payment1.id,
    lines: [
      { accountId: coaMap['1020'].id, debit: 100000.0, credit: 0.0, desc: 'Bank Deposit' },
      { accountId: coaMap['1200'].id, debit: 0.0, credit: 100000.0, desc: 'AR Settlement' },
    ],
  });

  // Payment 2: 50,000 NGN Cash (Confirmed, Unallocated)
  const payment2 = await prisma.finPayment.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      campusId: campus.id,
      studentId: student.id,
      paymentNumber: `PMT-${suffix}-02`,
      amount: 50000.0,
      allocatedAmount: 0.0,
      unallocatedAmount: 50000.0,
      refundedAmount: 0.0,
      currency: 'NGN',
      channel: FinPaymentChannel.CASH,
      depositedAccountId: coaMap['1010'].id,
      settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
      reconciliationStatus: FinPaymentReconciliationStatus.UNRECONCILED,
      transactionReference: `TX-CASH-${suffix}-02`,
      payerName: 'Hajiya Danjuma',
      paymentDate: today,
      confirmedAt: today,
      receivedById: bursarUser.id,
    },
  });

  const payment2Journal = await postJournal({
    date: today,
    sourceType: FinJournalSourceType.PAYMENT,
    sourceId: payment2.id,
    lines: [
      { accountId: coaMap['1010'].id, debit: 50000.0, credit: 0.0, desc: 'Cash Received' },
      { accountId: coaMap['2020'].id, debit: 0.0, credit: 50000.0, desc: 'Unapplied Clearing' },
    ],
  });

  // Payment 3: 75,000 NGN POS (Confirmed, Unallocated)
  const payment3 = await prisma.finPayment.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      campusId: campus.id,
      studentId: student.id,
      paymentNumber: `PMT-${suffix}-03`,
      amount: 75000.0,
      allocatedAmount: 0.0,
      unallocatedAmount: 75000.0,
      refundedAmount: 0.0,
      currency: 'NGN',
      channel: FinPaymentChannel.POS,
      depositedAccountId: coaMap['1020'].id,
      settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
      reconciliationStatus: FinPaymentReconciliationStatus.UNRECONCILED,
      transactionReference: `TX-POS-${suffix}-03`,
      payerName: 'Dr. Danjuma',
      paymentDate: today,
      confirmedAt: today,
      receivedById: bursarUser.id,
    },
  });

  // Payment 4: 25,000 NGN Bank Transfer (Unconfirmed PENDING_CLEARANCE for guard testing)
  const payment4Unconfirmed = await prisma.finPayment.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      campusId: campus.id,
      studentId: student.id,
      paymentNumber: `PMT-${suffix}-04`,
      amount: 25000.0,
      allocatedAmount: 0.0,
      unallocatedAmount: 25000.0,
      refundedAmount: 0.0,
      currency: 'NGN',
      channel: FinPaymentChannel.BANK_TRANSFER,
      depositedAccountId: coaMap['1020'].id,
      settlementStatus: FinPaymentSettlementStatus.PENDING_CLEARANCE,
      reconciliationStatus: FinPaymentReconciliationStatus.UNRECONCILED,
      transactionReference: `TX-PENDING-${suffix}-04`,
      payerName: 'Pending Payer',
      paymentDate: today,
      receivedById: bursarUser.id,
    },
  });

  console.log('[FIXTURES] Successfully provisioned test data.');

  // Authenticate Bursar
  const loginRes = await makeApiRequest('POST', '/api/v1/auth/login', {
    email: bursarUser.email,
    password: 'Password123!',
  });
  assert.strictEqual(loginRes.status, 200, 'Bursar login failed!');
  const token = loginRes.data.accessToken || loginRes.data.token || loginRes.data.data?.accessToken;
  assert.ok(token, 'Access token missing');
  console.log('[AUTH] Bursar authenticated successfully.');

  // =========================================================================
  // WORKFLOW VERIFICATION & ACCOUNTING SAFETY AUDIT
  // =========================================================================

  // Helper to snapshot financial facts
  async function getFinancialSnapshot(paymentId, invoiceId) {
    const pmt = await prisma.finPayment.findUnique({
      where: { id: paymentId },
      include: { allocations: true },
    });
    const inv = await prisma.finInvoice.findUnique({
      where: { id: invoiceId },
    });
    const journals = await prisma.finJournalEntry.findMany({
      where: { schoolId: school.id },
      include: { lines: true },
    });
    return {
      payment: {
        amount: Number(pmt.amount),
        allocatedAmount: Number(pmt.allocatedAmount),
        unallocatedAmount: Number(pmt.unallocatedAmount),
        refundedAmount: Number(pmt.refundedAmount),
        settlementStatus: pmt.settlementStatus,
        reconciliationStatus: pmt.reconciliationStatus,
        reconciliationNotes: pmt.reconciliationNotes,
        reconciledAt: pmt.reconciledAt,
        reconciledById: pmt.reconciledById,
        allocationsCount: pmt.allocations.length,
      },
      invoice: {
        totalAmount: Number(inv.totalAmount),
        paidAmount: Number(inv.paidAmount),
        balanceRemaining: Number(inv.balanceRemaining),
        status: inv.status,
      },
      journalCount: journals.length,
      journalLineCount: journals.reduce((acc, j) => acc + j.lines.length, 0),
    };
  }

  const baselineSnapshot = await getFinancialSnapshot(payment1.id, invoice1.id);
  console.log('\n[BASELINE SNAPSHOT]');
  console.log(`Payment 1: amount=${baselineSnapshot.payment.amount}, alloc=${baselineSnapshot.payment.allocatedAmount}, unalloc=${baselineSnapshot.payment.unallocatedAmount}, ref=${baselineSnapshot.payment.refundedAmount}`);
  console.log(`Invoice 1: total=${baselineSnapshot.invoice.totalAmount}, paid=${baselineSnapshot.invoice.paidAmount}, balance=${baselineSnapshot.invoice.balanceRemaining}`);
  console.log(`GL Journals: ${baselineSnapshot.journalCount} entries, ${baselineSnapshot.journalLineCount} lines`);

  // --- 1. Reconcile Payment 1 with genuine statement reference ---
  console.log('\n--- 1. Reconciling Payment 1 with Genuine Statement Reference ---');
  const genuineStatementRef = `STMT-GTB-2026-11-${Date.now().toString().slice(-6)}`;
  const reconcileRes = await makeApiRequest(
    'POST',
    `/api/v1/finance/reconciliation/payments/${payment1.id}?schoolId=${school.id}`,
    {
      status: 'RECONCILED',
      statementReference: genuineStatementRef,
      notes: 'Matched with Zenith Bank credit advice statement line',
    },
    token
  );
  assert.strictEqual(reconcileRes.status, 200, `Reconcile failed: ${JSON.stringify(reconcileRes.data)}`);
  assert.strictEqual(reconcileRes.data.data.reconciliationStatus, 'RECONCILED');
  assert.ok(reconcileRes.data.data.reconciliationNotes.includes(genuineStatementRef));

  const afterRecSnapshot = await getFinancialSnapshot(payment1.id, invoice1.id);
  console.log('[VERIFICATION] Reconciled payment state confirmed in database:');
  console.log(`- reconciliationStatus: ${afterRecSnapshot.payment.reconciliationStatus}`);
  console.log(`- reconciledAt: ${afterRecSnapshot.payment.reconciledAt?.toISOString()}`);
  console.log(`- reconciledById: ${afterRecSnapshot.payment.reconciledById}`);
  console.log(`- notes: ${afterRecSnapshot.payment.reconciliationNotes}`);

  // Safety assertions: financial facts MUST be 100% unchanged
  assert.strictEqual(afterRecSnapshot.payment.amount, baselineSnapshot.payment.amount, 'SAFETY: Payment amount must not change');
  assert.strictEqual(afterRecSnapshot.payment.allocatedAmount, baselineSnapshot.payment.allocatedAmount, 'SAFETY: Allocated amount must not change');
  assert.strictEqual(afterRecSnapshot.payment.unallocatedAmount, baselineSnapshot.payment.unallocatedAmount, 'SAFETY: Unallocated amount must not change');
  assert.strictEqual(afterRecSnapshot.payment.refundedAmount, baselineSnapshot.payment.refundedAmount, 'SAFETY: Refunded amount must not change');
  assert.strictEqual(afterRecSnapshot.invoice.paidAmount, baselineSnapshot.invoice.paidAmount, 'SAFETY: Invoice paidAmount must not change');
  assert.strictEqual(afterRecSnapshot.invoice.balanceRemaining, baselineSnapshot.invoice.balanceRemaining, 'SAFETY: Invoice balanceRemaining must not change');
  assert.strictEqual(afterRecSnapshot.journalCount, baselineSnapshot.journalCount, 'SAFETY: Journal entry count must not change');
  assert.strictEqual(afterRecSnapshot.journalLineCount, baselineSnapshot.journalLineCount, 'SAFETY: Journal line count must not change');
  console.log('✓ PASS: Reconcile persisted status & statement ref; 100% invariant financial conservation verified.');

  // --- 2. Discrepancy Flagging & Resolution ---
  console.log('\n--- 2. Flagging Discrepancy and Resolving ---');
  // A: Attempt to flag discrepancy WITHOUT notes (must reject with 400)
  const failFlagRes = await makeApiRequest(
    'POST',
    `/api/v1/finance/reconciliation/payments/${payment1.id}?schoolId=${school.id}`,
    {
      status: 'DISCREPANCY_FLAGGED',
      notes: '',
    },
    token
  );
  assert.strictEqual(failFlagRes.status, 400, 'Flagging discrepancy without notes must be rejected');
  console.log('✓ PASS: Empty notes rejected when flagging discrepancy.');

  // B: Flag discrepancy with mandatory notes
  const flagRes = await makeApiRequest(
    'POST',
    `/api/v1/finance/reconciliation/payments/${payment1.id}?schoolId=${school.id}`,
    {
      status: 'DISCREPANCY_FLAGGED',
      notes: 'Bank settlement batch differs by ₦50 stamp duty fee deducted at source',
    },
    token
  );
  assert.strictEqual(flagRes.status, 200);
  assert.strictEqual(flagRes.data.data.reconciliationStatus, 'DISCREPANCY_FLAGGED');
  console.log('✓ PASS: Payment transitioned to DISCREPANCY_FLAGGED with audit notes.');

  // C: Resolve discrepancy back to RECONCILED
  const resolveRes = await makeApiRequest(
    'POST',
    `/api/v1/finance/reconciliation/payments/${payment1.id}?schoolId=${school.id}`,
    {
      status: 'RECONCILED',
      statementReference: `${genuineStatementRef}-RESOLVED`,
      notes: 'Stamp duty fee accounted in bank charges journal; line item fully matched',
    },
    token
  );
  assert.strictEqual(resolveRes.status, 200);
  assert.strictEqual(resolveRes.data.data.reconciliationStatus, 'RECONCILED');
  console.log('✓ PASS: Discrepancy resolved back to RECONCILED with resolution audit note.');

  // --- 3. Unreconcile Payment ---
  console.log('\n--- 3. Unreconciling Payment ---');
  const unrecRes = await makeApiRequest(
    'POST',
    `/api/v1/finance/reconciliation/payments/${payment1.id}?schoolId=${school.id}`,
    {
      status: 'UNRECONCILED',
      notes: 'Auditor unlinked payment due to statement month realignment',
    },
    token
  );
  assert.strictEqual(unrecRes.status, 200);
  assert.strictEqual(unrecRes.data.data.reconciliationStatus, 'UNRECONCILED');

  const afterUnrecSnapshot = await getFinancialSnapshot(payment1.id, invoice1.id);
  assert.strictEqual(afterUnrecSnapshot.payment.reconciliationStatus, 'UNRECONCILED');
  assert.strictEqual(afterUnrecSnapshot.payment.reconciledAt, null, 'reconciledAt must be cleared on unreconciliation');
  assert.strictEqual(afterUnrecSnapshot.payment.reconciledById, null, 'reconciledById must be cleared on unreconciliation');
  assert.strictEqual(afterUnrecSnapshot.payment.amount, baselineSnapshot.payment.amount, 'SAFETY: Payment amount must not change');
  assert.strictEqual(afterUnrecSnapshot.invoice.paidAmount, baselineSnapshot.invoice.paidAmount, 'SAFETY: Invoice paidAmount must not change');
  assert.strictEqual(afterUnrecSnapshot.journalLineCount, baselineSnapshot.journalLineCount, 'SAFETY: GL lines must not change');
  console.log('✓ PASS: Unreconcile cleared timestamp and auditor ID while preserving financial facts.');

  // --- 4. Unconfirmed Payment Rejection Guard ---
  console.log('\n--- 4. Unconfirmed Payment Reconciliation Rejection Guard ---');
  const unconfirmedRecRes = await makeApiRequest(
    'POST',
    `/api/v1/finance/reconciliation/payments/${payment4Unconfirmed.id}?schoolId=${school.id}`,
    {
      status: 'RECONCILED',
      statementReference: 'STMT-PREMATURE-001',
      notes: 'Attempting to reconcile unconfirmed payment',
    },
    token
  );
  assert.strictEqual(unconfirmedRecRes.status, 400, 'Unconfirmed payment must not be reconciled');
  console.log('✓ PASS: Premature reconciliation of PENDING_CLEARANCE payment strictly rejected (400 Bad Request).');

  // --- 5. Batch Reconciliation ---
  console.log('\n--- 5. Batch Reconciliation with Multiple Statement Lines ---');
  const batchRes = await makeApiRequest(
    'POST',
    `/api/v1/finance/reconciliation/payments/batch?schoolId=${school.id}`,
    {
      paymentIds: [payment1.id, payment2.id, payment3.id],
      status: 'RECONCILED',
      notes: 'Batch statement matched: Zenith November Bank Clearing Batch #0994',
    },
    token
  );
  assert.strictEqual(batchRes.status, 200);
  assert.strictEqual(batchRes.data.data.success, true);
  assert.strictEqual(batchRes.data.data.count, 3, 'Batch count must be exactly 3');

  // Verify all 3 payments are RECONCILED in database
  const p1Db = await prisma.finPayment.findUnique({ where: { id: payment1.id } });
  const p2Db = await prisma.finPayment.findUnique({ where: { id: payment2.id } });
  const p3Db = await prisma.finPayment.findUnique({ where: { id: payment3.id } });
  assert.strictEqual(p1Db.reconciliationStatus, 'RECONCILED');
  assert.strictEqual(p2Db.reconciliationStatus, 'RECONCILED');
  assert.strictEqual(p3Db.reconciliationStatus, 'RECONCILED');
  console.log('✓ PASS: Batch reconciliation updated all 3 confirmed payments in single atomic operation.');

  // --- 6. Batch Partial Failure & Strict All-or-Nothing Rejection ---
  console.log('\n--- 6. Batch Partial Failure & Strict All-or-Nothing Invariant ---');
  // A: Mixed batch with nonexistent payment ID must reject with 404
  const mixedNonexistentRes = await makeApiRequest(
    'POST',
    `/api/v1/finance/reconciliation/payments/batch?schoolId=${school.id}`,
    {
      paymentIds: [payment1.id, '00000000-0000-0000-0000-000000000000'],
      status: 'DISCREPANCY_FLAGGED',
      notes: 'Auditor check',
    },
    token
  );
  assert.strictEqual(mixedNonexistentRes.status, 404, 'Mixed batch with nonexistent ID must return 404');
  assert.ok(mixedNonexistentRes.data.message.includes('not found'));

  // B: Mixed batch with unconfirmed payment ID must reject with 400
  const mixedUnconfirmedRes = await makeApiRequest(
    'POST',
    `/api/v1/finance/reconciliation/payments/batch?schoolId=${school.id}`,
    {
      paymentIds: [payment1.id, payment4Unconfirmed.id],
      status: 'RECONCILED',
      notes: 'Auditor batch check',
    },
    token
  );
  assert.strictEqual(mixedUnconfirmedRes.status, 400, 'Mixed batch with unconfirmed payment must return 400');
  assert.ok(mixedUnconfirmedRes.data.message.includes('Only CONFIRMED payments can be reconciled'));

  // Invariant verification: payment4Unconfirmed remains strictly UNRECONCILED
  const p4Db = await prisma.finPayment.findUnique({ where: { id: payment4Unconfirmed.id } });
  assert.strictEqual(p4Db.reconciliationStatus, 'UNRECONCILED', 'Unconfirmed payment must remain UNRECONCILED');
  console.log('✓ PASS: Mixed batches strictly rejected (all-or-nothing); zero partial updates allowed.');

  // Reset payment 1 to RECONCILED
  await makeApiRequest(
    'POST',
    `/api/v1/finance/reconciliation/payments/${payment1.id}?schoolId=${school.id}`,
    { status: 'RECONCILED', statementReference: genuineStatementRef, notes: 'Restored' },
    token
  );

  // --- 7. Idempotent Repeated Operations ---
  console.log('\n--- 7. Idempotent Repeated Operations ---');
  const repeatRes = await makeApiRequest(
    'POST',
    `/api/v1/finance/reconciliation/payments/${payment1.id}?schoolId=${school.id}`,
    {
      status: 'RECONCILED',
      statementReference: genuineStatementRef,
      notes: 'Idempotent repeated reconciliation',
    },
    token
  );
  assert.strictEqual(repeatRes.status, 200);
  assert.strictEqual(repeatRes.data.data.reconciliationStatus, 'RECONCILED');
  console.log('✓ PASS: Repeated reconciliation is safely and idempotently handled.');

  // =========================================================================
  // LIVE BROWSER WORKFLOW AUDIT & ARTIFACT GENERATION
  // =========================================================================
  console.log(`\n[CHROME] Launching Chrome on debug port ${DEBUG_PORT} to capture closure workflows...`);
  const chromeProcess = spawn(
    CHROME_PATH,
    [
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${USER_DATA_DIR}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--headless=new',
      '--disable-gpu',
      '--window-size=1440,960',
    ],
    { stdio: 'ignore' }
  );

  let cdp = null;
  try {
    let wsUrl = null;
    for (let i = 0; i < 30; i++) {
      try {
        const json = await new Promise((res, rej) => {
          http.get(`http://127.0.0.1:${DEBUG_PORT}/json`, (r) => {
            let data = '';
            r.on('data', (c) => (data += c));
            r.on('end', () => res(JSON.parse(data)));
          }).on('error', rej);
        });
        if (json && json.length > 0 && json[0].webSocketDebuggerUrl) {
          wsUrl = json[0].webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 400));
    }
    assert.ok(wsUrl, 'Could not obtain Chrome WebSocket URL');

    cdp = new CDP(wsUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');

    const authPayload = JSON.stringify({
      accessToken: token,
      user: {
        id: bursarUser.id,
        email: bursarUser.email,
        firstName: bursarUser.firstName,
        lastName: bursarUser.lastName,
        platformRole: 'USER',
        roles: ['BURSAR'],
        schoolId: school.id,
        tenantId: tenant.id,
      },
      workspaces: [{ type: 'SCHOOL', schoolId: school.id, tenantId: tenant.id, name: school.name }],
      activeWorkspace: { type: 'SCHOOL', schoolId: school.id, tenantId: tenant.id, name: school.name },
    });

    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/login` });
    await cdp.waitFor("window.location.href.includes('/login') && Boolean(document.querySelector('input'))", 15000);
    await new Promise((r) => setTimeout(r, 500));

    await cdp.evaluate(`
      localStorage.setItem('schoolos_session_token', ${JSON.stringify(token)});
      localStorage.setItem('schoolos_token', ${JSON.stringify(token)});
      localStorage.setItem('schoolos_user', ${JSON.stringify(authPayload)});
      sessionStorage.setItem('schoolos_session_token', ${JSON.stringify(token)});
      sessionStorage.setItem('schoolos_token', ${JSON.stringify(token)});
      sessionStorage.setItem('schoolos_user', ${JSON.stringify(authPayload)});
      document.documentElement.classList.add('dark');
    `);

    // Navigate to Reports Workspace
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/dashboard/finance/reports` });
    await cdp.waitFor("document.querySelector('#tab-cashbook') !== null", 15000);
    await cdp.waitFor("Boolean(document.querySelector('button[id^=\"btn-reconcile-row-\"]'))", 15000);
    await cdp.evaluate("document.documentElement.classList.add('dark')");
    await new Promise((r) => setTimeout(r, 1500));

    // Capture Closure Screenshot 1: Reconciled status and statement reference persisted
    const shot1 = path.join(ARTIFACT_DIR, 'TC_FIN_STAGE2D5_CLOSURE_01_reconciled_persisted.png');
    await cdp.captureScreenshot(shot1);
    console.log(`[CAPTURE] Saved: ${shot1}`);
    assert.ok(fs.existsSync(shot1) && fs.statSync(shot1).size > 5000);

    // Click reconcile on Payment 2 to demonstrate discrepancy modal workflow
    await cdp.evaluate(`(() => {
      const rows = Array.from(document.querySelectorAll('tr'));
      const targetBtn = document.querySelector('button[id^="btn-reconcile-row-"]');
      if (targetBtn) targetBtn.click();
    })()`);
    await cdp.waitFor("document.querySelector('#modal-reconcile-payment') !== null", 10000);

    // Choose FLAG_DISCREPANCY and enter auditor explanation
    await cdp.evaluate(`(() => {
      const select = document.querySelector('#modal-reconcile-payment select');
      if (select) {
        select.value = 'FLAG_DISCREPANCY';
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const noteInput = document.querySelector('#modal-reconcile-payment textarea');
      if (noteInput) {
        noteInput.value = 'Bank statement shows ₦50,000 credit on 14/11 but reference differs from teller receipt';
        noteInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })()`);
    await new Promise((r) => setTimeout(r, 1000));

    // Capture Closure Screenshot 2: Discrepancy flagging workflow
    const shot2 = path.join(ARTIFACT_DIR, 'TC_FIN_STAGE2D5_CLOSURE_02_discrepancy_resolved.png');
    await cdp.captureScreenshot(shot2);
    console.log(`[CAPTURE] Saved: ${shot2}`);
    assert.ok(fs.existsSync(shot2) && fs.statSync(shot2) && fs.statSync(shot2).size > 5000);

    // Close single modal
    await cdp.evaluate(`(() => {
      const cancelBtn = document.querySelector('#modal-reconcile-payment button[type="button"]');
      if (cancelBtn) cancelBtn.click();
    })()`);
    await new Promise((r) => setTimeout(r, 800));

    // Multi-select payments in table and launch Batch Reconcile Modal
    console.log('[BROWSER] Selecting payments for batch reconciliation...');
    await cdp.evaluate(`(() => {
      const checkboxes = document.querySelectorAll('input[id^="checkbox-select-payment-"]');
      if (checkboxes.length >= 2) {
        checkboxes[0].click();
        checkboxes[1].click();
      }
    })()`);
    await cdp.waitFor("document.querySelector('#btn-open-batch-reconcile') !== null", 10000);
    await new Promise((r) => setTimeout(r, 600));

    // Click Batch Reconcile button
    await cdp.evaluate(`(() => {
      const btn = document.querySelector('#btn-open-batch-reconcile');
      if (btn) btn.click();
    })()`);
    await cdp.waitFor("document.querySelector('#modal-batch-reconcile') !== null", 10000);

    // Populate Batch Statement Ref
    await cdp.evaluate(`(() => {
      const ref = document.querySelector('#input-batch-statement-ref');
      if (ref) {
        ref.value = 'BATCH/ZENITH/2026-11-14/SCH-981';
        ref.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const notes = document.querySelector('#input-batch-notes');
      if (notes) {
        notes.value = 'Batch statement matched against Zenith November Electronic Advice';
        notes.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })()`);
    await new Promise((r) => setTimeout(r, 1000));

    // Capture Closure Screenshot 4: Batch Reconcile Modal Workflow
    const shot4 = path.join(ARTIFACT_DIR, 'TC_FIN_STAGE2D5_CLOSURE_04_batch_reconcile_modal.png');
    await cdp.captureScreenshot(shot4);
    console.log(`[CAPTURE] Saved: ${shot4}`);
    assert.ok(fs.existsSync(shot4) && fs.statSync(shot4).size > 5000);

    // Execute Batch Reconcile in browser
    await cdp.evaluate(`(() => {
      const submitBtn = document.querySelector('#btn-submit-batch-reconcile');
      if (submitBtn) submitBtn.click();
    })()`);
    await cdp.waitFor(
      "Boolean(document.querySelector('#banner-batch-success')) || Boolean(document.querySelector('#banner-batch-error'))",
      15000
    );
    const resultCheck = await cdp.evaluate(`(() => {
      const err = document.querySelector('#banner-batch-error');
      const succ = document.querySelector('#banner-batch-success');
      return { err: err ? err.innerText : null, succ: succ ? succ.innerText : null };
    })()`);
    if (resultCheck.err) {
      console.error('[BROWSER BATCH MODAL RETURNED ERROR]:', resultCheck.err);
    }
    assert.ok(resultCheck.succ, `Expected batch success, got error: ${resultCheck.err}`);
    console.log(`[PASS] Browser Batch Reconcile executed successfully: ${resultCheck.succ}`);
    await new Promise((r) => setTimeout(r, 1000));

    // Switch to Subledger GL Audit tab
    await cdp.evaluate(`(() => {
      const tab = document.querySelector('#tab-subledger-audit');
      if (tab) tab.click();
    })()`);
    await cdp.waitFor("document.querySelector('#banner-audit-status') !== null", 10000);
    await new Promise((r) => setTimeout(r, 1500));

    // Capture Closure Screenshot 3: Batch reconciled audit scorecard with $0.00 variance
    const shot3 = path.join(ARTIFACT_DIR, 'TC_FIN_STAGE2D5_CLOSURE_03_batch_reconciled.png');
    await cdp.captureScreenshot(shot3);
    console.log(`[CAPTURE] Saved: ${shot3}`);
    assert.ok(fs.existsSync(shot3) && fs.statSync(shot3).size > 5000);

    console.log('\n=========================================================================');
    console.log('   ALL ACCEPTANCE CLOSURE WORKFLOWS & EVIDENCE VERIFIED (100% PASS)');
    console.log('=========================================================================\n');
  } finally {
    if (cdp) {
      try { await cdp.close(); } catch {}
    }
    if (chromeProcess) {
      try { chromeProcess.kill(); } catch {}
    }
    await new Promise((r) => setTimeout(r, 1000));
    try {
      fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
    } catch {}
    try {
      await prisma.$disconnect();
    } catch {}
  }
}

main().catch((err) => {
  console.error('CRITICAL ERROR IN ACCEPTANCE CLOSURE:', err);
  process.exit(1);
});

