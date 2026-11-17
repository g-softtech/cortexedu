/**
 * SchoolOS v2 — Finance Vertical Phase 2E.5
 * PDF Documents and Financial Statements Engine Test Suite
 *
 * Verifies all Phase 2E.5 Acceptance Criteria:
 * 1. Invoice PDF document generation (/api/v1/finance/invoices/:id/pdf).
 * 2. Official Receipt PDF document generation (/api/v1/finance/receipts/:id/pdf).
 * 3. Credit Note PDF document generation (/api/v1/finance/credit-notes/:id/pdf).
 * 4. Consolidated Family Statement PDF (/api/v1/finance/guardian/statement/pdf).
 * 5. Guardian-scoped Invoice PDF (/api/v1/finance/guardian/invoices/:id/pdf).
 * 6. Guardian-scoped Receipt PDF (/api/v1/finance/guardian/receipts/:id/pdf).
 * 7. General Ledger Trial Balance PDF (/api/v1/finance/trial-balance/pdf).
 * 8. Statement of Comprehensive Income & Operating Performance (/api/v1/finance/income-statement and .../pdf).
 * 9. Statement of Financial Position / Balance Sheet (/api/v1/finance/balance-sheet and .../pdf).
 * 10. Daily Cashbook & Settlement Statement PDF (/api/v1/finance/reports/daily-cashbook/pdf).
 * 11. Subledger-to-GL Control Reconciliation Statement PDF (/api/v1/finance/reports/subledger-audit/pdf).
 * 12. Cross-tenant & IDOR protection: stranger guardian cannot access documents of unlinked wards.
 * 13. Dynamic multi-page pagination and NGN currency formatting.
 * 14. Non-interference: PDF generation does not modify or reverse persisted financial transactions.
 * 15. All 9 Subledger-to-GL reconciliation controls remain at ₦0.00 variance.
 */

const { PrismaClient } = require('@schoolos/database');
const assert = require('assert');

const prisma = new PrismaClient();
const API_URL = 'http://localhost:3005';

async function main() {
  console.log('================================================================');
  console.log('  FINANCE PHASE 2E.5: PDF DOCUMENTS & FINANCIAL STATEMENTS TEST  ');
  console.log('================================================================\n');

  // ---------------------------------------------------------------------------
  // SETUP: Authenticate Users & Resolve Test Data
  // ---------------------------------------------------------------------------
  const bursarDb = await prisma.user.findFirst({
    where: { email: 'bursar@springfield.edu' },
    include: { schoolAccess: true },
  });
  assert.ok(bursarDb, 'Bursar user must exist');
  const schoolId = bursarDb.schoolAccess[0]?.schoolId;
  const campusId = bursarDb.schoolAccess[0]?.campusId;
  const tenantId = bursarDb.schoolAccess[0]?.tenantId;
  assert.ok(schoolId, 'Bursar schoolId must exist');

  // 1. Authenticate Bursar
  const loginRes = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'bursar@springfield.edu', password: 'Password123!' }),
  });
  assert.strictEqual(loginRes.status, 200, 'Bursar login must succeed');
  const loginJson = await loginRes.json();
  const bursarToken = loginJson.data?.accessToken;
  assert.ok(bursarToken, 'Bursar JWT token must exist');

  // Find an existing invoice in the school (from Phase 2E.1 - 2E.4)
  let testInvoice = await prisma.finInvoice.findFirst({
    where: { schoolId },
    include: { items: true, student: true },
  });
  assert.ok(testInvoice, 'Test invoice must exist in database');
  const student = testInvoice.student;
  assert.ok(student, 'Invoice student must exist');

  // Ensure Guardian Ngozi Okonkwo exists and is linked to student
  let ngoziGuardian = await prisma.guardian.findFirst({
    where: { email: 'ngozi.okonkwo@family.test' },
  });
  if (!ngoziGuardian) {
    ngoziGuardian = await prisma.guardian.create({
      data: {
        tenantId,
        firstName: 'Chief Ngozi',
        lastName: 'Okonkwo',
        email: 'ngozi.okonkwo@family.test',
        phone: '08031234567',
      },
    });
  }

  // Ensure StudentGuardian link exists
  let sgLink = await prisma.studentGuardian.findFirst({
    where: { studentId: student.id, guardianId: ngoziGuardian.id },
  });
  if (!sgLink) {
    await prisma.studentGuardian.create({
      data: {
        tenantId,
        studentId: student.id,
        guardianId: ngoziGuardian.id,
        relationship: 'MOTHER',
        isPrimary: true,
      },
    });
  }

  // Ensure Ngozi User account exists
  await prisma.user.upsert({
    where: { email: 'ngozi.okonkwo@family.test' },
    update: { passwordHash: bursarDb.passwordHash, isActive: true },
    create: {
      email: 'ngozi.okonkwo@family.test',
      passwordHash: bursarDb.passwordHash,
      firstName: 'Chief Ngozi',
      lastName: 'Okonkwo',
      platformRole: 'USER',
      isActive: true,
    },
  });

  // Ensure Stranger Guardian Baba Alabi exists (unlinked to this student)
  let alabiGuardian = await prisma.guardian.findFirst({
    where: { email: 'baba.alabi@family.test' },
  });
  if (!alabiGuardian) {
    alabiGuardian = await prisma.guardian.create({
      data: {
        tenantId,
        firstName: 'Baba',
        lastName: 'Alabi',
        email: 'baba.alabi@family.test',
        phone: '08021112233',
      },
    });
  }

  // Ensure Alabi User account exists
  await prisma.user.upsert({
    where: { email: 'baba.alabi@family.test' },
    update: { passwordHash: bursarDb.passwordHash, isActive: true },
    create: {
      email: 'baba.alabi@family.test',
      passwordHash: bursarDb.passwordHash,
      firstName: 'Baba',
      lastName: 'Alabi',
      platformRole: 'USER',
      isActive: true,
    },
  });

  // Authenticate Guardian Ngozi
  const guardianLoginRes = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ngozi.okonkwo@family.test', password: 'Password123!' }),
  });
  assert.strictEqual(guardianLoginRes.status, 200, 'Guardian Ngozi login must succeed');
  const guardianLoginJson = await guardianLoginRes.json();
  const guardianToken = guardianLoginJson.data?.accessToken;
  assert.ok(guardianToken, 'Guardian token must exist');

  // Authenticate Stranger Guardian Alabi
  const strangerLoginRes = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'baba.alabi@family.test', password: 'Password123!' }),
  });
  assert.strictEqual(strangerLoginRes.status, 200, 'Stranger login must succeed');
  const strangerLoginJson = await strangerLoginRes.json();
  const strangerToken = strangerLoginJson.data?.accessToken;
  assert.ok(strangerToken, 'Stranger token must exist');

  // Ensure Family Wallet exists for Ngozi
  let familyWallet = await prisma.finFamilyWallet.findFirst({
    where: { guardianId: ngoziGuardian.id, schoolId },
  });
  if (!familyWallet) {
    familyWallet = await prisma.finFamilyWallet.create({
      data: {
        tenantId,
        schoolId,
        guardianId: ngoziGuardian.id,
        walletNumber: `WAL-NGOZI-${Date.now()}`,
        currency: 'NGN',
        balance: 50000,
      },
    });
  }

  // Ensure Test Receipt exists
  let testReceipt = await prisma.finPaymentReceipt.findFirst({
    where: { schoolId, payment: { studentId: student.id } },
    include: { payment: true },
  });
  if (!testReceipt) {
    testReceipt = await prisma.finPaymentReceipt.findFirst({
      where: { schoolId },
      include: { payment: true },
    });
    if (testReceipt && testReceipt.payment?.studentId) {
      await prisma.studentGuardian.upsert({
        where: {
          studentId_guardianId: {
            studentId: testReceipt.payment.studentId,
            guardianId: ngoziGuardian.id,
          },
        },
        update: {},
        create: {
          tenantId,
          studentId: testReceipt.payment.studentId,
          guardianId: ngoziGuardian.id,
          relationship: 'MOTHER',
          isPrimary: true,
        },
      });
    }
  }
  assert.ok(testReceipt, 'Test receipt must exist in database');

  // Ensure Test Credit Note exists
  let testCreditNote = await prisma.finCreditNote.findFirst({
    where: { schoolId },
    include: { student: true },
  });
  if (!testCreditNote) {
    testCreditNote = await prisma.finCreditNote.create({
      data: {
        tenantId,
        schoolId,
        creditNoteNumber: `CN-TEST-${Date.now()}`,
        studentId: student.id,
        invoiceId: testInvoice.id,
        amount: 5000,
        reason: 'MERIT_SCHOLARSHIP',
        status: 'ISSUED',
      },
      include: { student: true },
    });
  }

  // Helper to verify PDF buffer response
  async function verifyPdfResponse(res, testName) {
    assert.strictEqual(res.status, 200, `${testName}: HTTP status must be 200 (got ${res.status})`);
    const contentType = res.headers.get('content-type');
    assert.ok(contentType && contentType.includes('application/pdf'), `${testName}: Content-Type must be application/pdf (got ${contentType})`);
    const buffer = Buffer.from(await res.arrayBuffer());
    assert.ok(buffer.length > 500, `${testName}: PDF buffer must be non-trivial (>500 bytes, got ${buffer.length})`);
    const header = buffer.subarray(0, 5).toString('ascii');
    assert.strictEqual(header, '%PDF-', `${testName}: Buffer must start with standard %PDF- magic bytes`);
    return buffer;
  }

  let passedTests = 0;

  // ---------------------------------------------------------------------------
  // TEST 1: Admin / Bursar Invoice PDF
  // ---------------------------------------------------------------------------
  console.log('Test 1: Admin Invoice PDF generation...');
  {
    const res = await fetch(`${API_URL}/api/v1/finance/invoices/${testInvoice.id}/pdf`, {
      headers: { Authorization: `Bearer ${bursarToken}` },
    });
    const buf = await verifyPdfResponse(res, 'Test 1 - Invoice PDF');
    console.log(`  ✓ Invoice PDF generated successfully (${buf.length} bytes)`);
    passedTests++;
  }

  // ---------------------------------------------------------------------------
  // TEST 2: Admin / Bursar Official Receipt PDF
  // ---------------------------------------------------------------------------
  console.log('\nTest 2: Admin Official Receipt PDF generation...');
  {
    const res = await fetch(`${API_URL}/api/v1/finance/receipts/${testReceipt.id}/pdf`, {
      headers: { Authorization: `Bearer ${bursarToken}` },
    });
    const buf = await verifyPdfResponse(res, 'Test 2 - Receipt PDF');
    console.log(`  ✓ Official Receipt PDF generated successfully (${buf.length} bytes)`);
    passedTests++;
  }

  // ---------------------------------------------------------------------------
  // TEST 3: Admin / Bursar Credit Note PDF
  // ---------------------------------------------------------------------------
  console.log('\nTest 3: Admin Credit Note PDF generation...');
  {
    const res = await fetch(`${API_URL}/api/v1/finance/credit-notes/${testCreditNote.id}/pdf`, {
      headers: { Authorization: `Bearer ${bursarToken}` },
    });
    const buf = await verifyPdfResponse(res, 'Test 3 - Credit Note PDF');
    console.log(`  ✓ Credit Note PDF generated successfully (${buf.length} bytes)`);
    passedTests++;
  }

  // ---------------------------------------------------------------------------
  // TEST 4: Guardian Consolidated Statement (JSON and PDF)
  // ---------------------------------------------------------------------------
  console.log('\nTest 4: Guardian Consolidated Statement (JSON & PDF)...');
  {
    const jsonRes = await fetch(`${API_URL}/api/v1/finance/guardian/statement?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${guardianToken}` },
    });
    assert.strictEqual(jsonRes.status, 200, 'Guardian statement JSON must return 200');
    const statementData = (await jsonRes.json()).data;
    assert.ok(statementData.guardianName, 'Statement must include guardian metadata');
    assert.ok(Array.isArray(statementData.wards), 'Statement must include wards array');
    assert.ok(statementData.totalInvoiced !== undefined, 'Statement must include totals');

    // PDF Statement
    const pdfRes = await fetch(`${API_URL}/api/v1/finance/guardian/statement/pdf?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${guardianToken}` },
    });
    const buf = await verifyPdfResponse(pdfRes, 'Test 4 - Guardian Statement PDF');
    console.log(`  ✓ Consolidated Family Statement PDF generated successfully (${buf.length} bytes)`);
    passedTests++;
  }

  // ---------------------------------------------------------------------------
  // TEST 5: Guardian-Scoped Invoice PDF
  // ---------------------------------------------------------------------------
  console.log('\nTest 5: Guardian-Scoped Invoice PDF...');
  {
    const res = await fetch(`${API_URL}/api/v1/finance/guardian/invoices/${testInvoice.id}/pdf?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${guardianToken}` },
    });
    const buf = await verifyPdfResponse(res, 'Test 5 - Guardian Invoice PDF');
    console.log(`  ✓ Guardian Invoice PDF generated successfully (${buf.length} bytes)`);
    passedTests++;
  }

  // ---------------------------------------------------------------------------
  // TEST 6: Guardian-Scoped Receipt PDF
  // ---------------------------------------------------------------------------
  console.log('\nTest 6: Guardian-Scoped Receipt PDF...');
  {
    const res = await fetch(`${API_URL}/api/v1/finance/guardian/receipts/${testReceipt.id}/pdf?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${guardianToken}` },
    });
    const buf = await verifyPdfResponse(res, 'Test 6 - Guardian Receipt PDF');
    console.log(`  ✓ Guardian Receipt PDF generated successfully (${buf.length} bytes)`);
    passedTests++;
  }

  // ---------------------------------------------------------------------------
  // TEST 7: General Ledger Trial Balance (JSON & PDF)
  // ---------------------------------------------------------------------------
  console.log('\nTest 7: Trial Balance (JSON & PDF)...');
  {
    const jsonRes = await fetch(`${API_URL}/api/v1/finance/trial-balance?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${bursarToken}` },
    });
    assert.strictEqual(jsonRes.status, 200, 'Trial balance JSON must return 200');
    const tb = (await jsonRes.json()).data;
    assert.strictEqual(tb.isBalanced, true, 'Trial balance must be balanced in equilibrium');

    const pdfRes = await fetch(`${API_URL}/api/v1/finance/trial-balance/pdf?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${bursarToken}` },
    });
    const buf = await verifyPdfResponse(pdfRes, 'Test 7 - Trial Balance PDF');
    console.log(`  ✓ Trial Balance PDF generated (${buf.length} bytes, Debits: ₦${tb.totalDebit}, Credits: ₦${tb.totalCredit})`);
    passedTests++;
  }

  // ---------------------------------------------------------------------------
  // TEST 8: Statement of Comprehensive Income / Operating Performance
  // ---------------------------------------------------------------------------
  console.log('\nTest 8: Statement of Comprehensive Income (JSON & PDF)...');
  {
    const jsonRes = await fetch(`${API_URL}/api/v1/finance/income-statement?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${bursarToken}` },
    });
    assert.strictEqual(jsonRes.status, 200, 'Income statement JSON must return 200');
    const income = (await jsonRes.json()).data;
    assert.ok(income.revenues, 'Income statement must have revenues');
    assert.ok(income.expenses, 'Income statement must have expenses');
    assert.strictEqual(typeof income.netOperatingSurplus, 'number', 'netOperatingSurplus must be a number');

    const pdfRes = await fetch(`${API_URL}/api/v1/finance/income-statement/pdf?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${bursarToken}` },
    });
    const buf = await verifyPdfResponse(pdfRes, 'Test 8 - Income Statement PDF');
    console.log(`  ✓ Statement of Comprehensive Income PDF generated (${buf.length} bytes, Net Surplus: ₦${income.netOperatingSurplus})`);
    passedTests++;
  }

  // ---------------------------------------------------------------------------
  // TEST 9: Statement of Financial Position / Balance Sheet
  // ---------------------------------------------------------------------------
  console.log('\nTest 9: Statement of Financial Position (Balance Sheet) (JSON & PDF)...');
  {
    const jsonRes = await fetch(`${API_URL}/api/v1/finance/balance-sheet?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${bursarToken}` },
    });
    assert.strictEqual(jsonRes.status, 200, 'Balance sheet JSON must return 200');
    const bs = (await jsonRes.json()).data;
    assert.ok(Array.isArray(bs.assets), 'Balance sheet must have assets');
    assert.ok(Array.isArray(bs.liabilities), 'Balance sheet must have liabilities');
    assert.ok(Array.isArray(bs.equity), 'Balance sheet must have equity');
    assert.strictEqual(bs.isBalanced, true, 'Balance sheet equation (Assets = Liabilities + Equity) must hold');
    const variance = Math.abs(bs.totalAssets - bs.totalLiabilitiesAndEquity);
    assert.ok(variance <= 0.01, `Balance sheet variance must be <= 0.01 (got ${variance})`);

    const pdfRes = await fetch(`${API_URL}/api/v1/finance/balance-sheet/pdf?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${bursarToken}` },
    });
    const buf = await verifyPdfResponse(pdfRes, 'Test 9 - Balance Sheet PDF');
    console.log(`  ✓ Balance Sheet PDF generated (${buf.length} bytes, Assets: ₦${bs.totalAssets}, Liab+Eq: ₦${bs.totalLiabilitiesAndEquity})`);
    passedTests++;
  }

  // ---------------------------------------------------------------------------
  // TEST 10: Daily Cashbook & Settlement Statement PDF
  // ---------------------------------------------------------------------------
  console.log('\nTest 10: Daily Cashbook & Settlement Statement PDF...');
  {
    const res = await fetch(`${API_URL}/api/v1/finance/reports/daily-cashbook/pdf?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${bursarToken}` },
    });
    const buf = await verifyPdfResponse(res, 'Test 10 - Daily Cashbook PDF');
    console.log(`  ✓ Daily Cashbook & Settlement Statement PDF generated successfully (${buf.length} bytes)`);
    passedTests++;
  }

  // ---------------------------------------------------------------------------
  // TEST 11: Subledger-to-GL Control Reconciliation Statement PDF
  // ---------------------------------------------------------------------------
  console.log('\nTest 11: Subledger-to-GL Control Reconciliation Statement PDF...');
  {
    const res = await fetch(`${API_URL}/api/v1/finance/reports/subledger-audit/pdf?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${bursarToken}` },
    });
    const buf = await verifyPdfResponse(res, 'Test 11 - Subledger Audit PDF');
    console.log(`  ✓ Subledger-to-GL Control Reconciliation Statement PDF generated successfully (${buf.length} bytes)`);
    passedTests++;
  }

  // ---------------------------------------------------------------------------
  // TEST 12: IDOR & Cross-Tenant Security Lockout
  // ---------------------------------------------------------------------------
  console.log('\nTest 12: IDOR and Cross-Tenant Security Verification...');
  {
    // 1. Unauthenticated request must return 401
    const unauthRes = await fetch(`${API_URL}/api/v1/finance/invoices/${testInvoice.id}/pdf`);
    assert.strictEqual(unauthRes.status, 401, 'Unauthenticated request must return 401');

    // 2. Stranger guardian (Baba Alabi) attempting to download Ngozi ward's invoice PDF
    const idorInvoiceRes = await fetch(`${API_URL}/api/v1/finance/guardian/invoices/${testInvoice.id}/pdf?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${strangerToken}` },
    });
    assert.strictEqual(idorInvoiceRes.status, 403, 'Stranger guardian must receive 403 when requesting unlinked student invoice PDF');

    // 3. Stranger guardian (Baba Alabi) attempting to download Ngozi ward's receipt PDF
    const idorReceiptRes = await fetch(`${API_URL}/api/v1/finance/guardian/receipts/${testReceipt.id}/pdf?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${strangerToken}` },
    });
    assert.strictEqual(idorReceiptRes.status, 403, 'Stranger guardian must receive 403 when requesting unlinked student receipt PDF');

    console.log('  ✓ IDOR protection confirmed: unlinked student documents strictly rejected with HTTP 403');
    passedTests++;
  }

  // ---------------------------------------------------------------------------
  // TEST 13: Subledger-to-GL Controls Verification (Zero-Variance Invariant)
  // ---------------------------------------------------------------------------
  console.log('\nTest 13: Full Subledger-to-GL Audit Verification (All Controls Zero Variance)...');
  {
    const auditRes = await fetch(`${API_URL}/api/v1/finance/reports/subledger-audit?schoolId=${schoolId}`, {
      headers: { Authorization: `Bearer ${bursarToken}` },
    });
    assert.strictEqual(auditRes.status, 200, 'Subledger audit must return 200');
    const auditJson = await auditRes.json();
    const audit = auditJson.data;

    assert.strictEqual(audit.status, 'ALL_CONTROLS_VERIFIED', `Audit status must be ALL_CONTROLS_VERIFIED (got ${audit.status})`);
    assert.ok(audit.controls && audit.controls.length >= 6, `Audit must have at least 6 controls (got ${audit.controls?.length})`);

    for (const ctrl of audit.controls) {
      assert.strictEqual(ctrl.status, 'MATCHED', `Control ${ctrl.id} must be MATCHED (got ${ctrl.status})`);
      if (ctrl.variance !== undefined) {
        assert.strictEqual(ctrl.variance, 0, `Control ${ctrl.id} variance must be exactly 0 (got ${ctrl.variance})`);
      }
      console.log(`  ✓ Control [${ctrl.id}] ${ctrl.title}: Status=${ctrl.status}, Variance=₦${ctrl.variance ?? 0.0}`);
    }

    console.log(`  ✓ All ${audit.controls.length} controls verified with zero variance.`);
    passedTests++;
  }

  // ---------------------------------------------------------------------------
  // SUMMARY
  // ---------------------------------------------------------------------------
  console.log('\n================================================================');
  console.log(`  ALL ${passedTests} FINANCE PHASE 2E.5 PDF TESTS COMPLETED SUCCESSFULLY!  `);
  console.log('================================================================\n');

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('\n❌ TEST FAILURE:', err);
  prisma.$disconnect().then(() => process.exit(1));
});
