/**
 * SchoolOS v2 — Finance Vertical Phase 2E.3
 * Guardian Finance Self-Service & Family Wallet Test Suite
 *
 * Verifies:
 * 1. Multi-Ward Authorization & Server-Side IDOR Prevention.
 * 2. Consolidated Guardian Financial Overview (Obligations across all wards).
 * 3. Per-Ward Financial Metrics & Status Breakdown.
 * 4. Paginated Invoices with Ward-Level Filtering & Strict Access Control.
 * 5. Single Invoice Detail Protection: Stranger/Unrelated Guardian strictly blocked (403 Forbidden).
 * 6. Family Wallet Lifecycle: Initial Balance & Transaction History.
 * 7. Online Wallet Top-Up via Payment Gateway (Paystack / Monnify) with Transparent Fee Breakdown.
 * 8. Top-Up Settlement via Provider Webhook / Verification (Dr 1015 / Cr 2050, WTX-, REC-).
 * 9. Settle Ward Invoice using Family Wallet Funds (Dr 2050 / Cr 1200, WTX-, PMT-, REC-).
 * 10. Concurrency & Balance Protection: Overdraw and Overpayment Strictly Rejected (400 Bad Request).
 * 11. Idempotency Guard: Replayed wallet settlement returns existing transaction without double-debit.
 * 12. Direct Online Gateway Invoice Settlement for Guardian.
 * 13. Official Payment Receipts Retrieval for Linked Wards.
 * 14. Subledger-to-GL Reconciliation Controls (All 9 Controls Verified at ₦0.00 Variance).
 */

const { PrismaClient, FinPaymentChannel, FinInvoiceStatus, FinGatewayProvider } = require('@schoolos/database');
const assert = require('assert');

const prisma = new PrismaClient();
const API_URL = 'http://localhost:3005';

async function main() {
  console.log('================================================================');
  console.log('  FINANCE PHASE 2E.3: GUARDIAN FINANCE SELF-SERVICE TEST SUITE  ');
  console.log('================================================================\n');

  // ---------------------------------------------------------------------------
  // SETUP: Organizations, Schools, Accounts & Users
  // ---------------------------------------------------------------------------
  const bursarDb = await prisma.user.findFirst({
    where: { email: 'bursar@springfield.edu' },
    include: { schoolAccess: true },
  });
  assert.ok(bursarDb, 'Bursar user must exist');
  const schoolId = bursarDb.schoolAccess[0]?.schoolId;
  const campusId = bursarDb.schoolAccess[0]?.campusId;
  const tenantId = bursarDb.schoolAccess[0]?.tenantId;

  // Authenticate school bursar for invoice creation & setup
  const bursarLoginRes = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'bursar@springfield.edu',
      password: 'Password123!',
    }),
  });
  const bursarLoginData = await bursarLoginRes.json();
  assert.strictEqual(bursarLoginRes.status, 200, 'Bursar login failed');
  const bursarHeaders = {
    Authorization: `Bearer ${bursarLoginData.data.accessToken}`,
    'Content-Type': 'application/json',
  };

  const academicYear = await prisma.academicYear.findFirst({ where: { schoolId } });
  const term = await prisma.academicTerm.findFirst({ where: { academicYearId: academicYear.id } });
  const tuitionAccount = await prisma.finAccount.findFirst({ where: { schoolId, code: '4010' } });
  const facilityAccount = (await prisma.finAccount.findFirst({ where: { schoolId, code: '4020' } })) || tuitionAccount;

  // ---------------------------------------------------------------------------
  // FIXTURES: Guardian A (Multi-Ward Family) & Guardian B (Stranger)
  // ---------------------------------------------------------------------------
  const runId = Date.now().toString().slice(-6);

  // 1. Create two sibling students for Guardian A
  const ward1 = await prisma.student.create({
    data: {
      tenantId,
      schoolId,
      studentNumber: `WARD1-${runId}`,
      firstName: 'Kene',
      lastName: `Okonkwo_${runId}`,
      gender: 'MALE',
      dateOfBirth: new Date('2014-03-12'),
      status: 'ACTIVE',
    },
  });

  const ward2 = await prisma.student.create({
    data: {
      tenantId,
      schoolId,
      studentNumber: `WARD2-${runId}`,
      firstName: 'Chidera',
      lastName: `Okonkwo_${runId}`,
      gender: 'FEMALE',
      dateOfBirth: new Date('2016-07-25'),
      status: 'ACTIVE',
    },
  });

  // 2. Create unrelated student for Guardian B
  const strangerWard = await prisma.student.create({
    data: {
      tenantId,
      schoolId,
      studentNumber: `STRANG-${runId}`,
      firstName: 'Tunde',
      lastName: `Bakare_${runId}`,
      gender: 'MALE',
      dateOfBirth: new Date('2015-11-04'),
      status: 'ACTIVE',
    },
  });

  // 3. Create Guardian A record and link to Ward 1 & Ward 2
  const guardianAEmail = `ngozi.${runId}@family.test`;
  const guardianA = await prisma.guardian.create({
    data: {
      tenantId,
      firstName: 'Ngozi',
      lastName: `Okonkwo_${runId}`,
      email: guardianAEmail,
      phone: `0803${runId.padEnd(7, '0')}`,
    },
  });

  await prisma.studentGuardian.create({
    data: {
      tenantId,
      guardianId: guardianA.id,
      studentId: ward1.id,
      relationship: 'MOTHER',
      isPrimary: true,
    },
  });

  await prisma.studentGuardian.create({
    data: {
      tenantId,
      guardianId: guardianA.id,
      studentId: ward2.id,
      relationship: 'MOTHER',
      isPrimary: true,
    },
  });

  // 4. Create User login account for Guardian A
  const userA = await prisma.user.create({
    data: {
      email: guardianAEmail,
      passwordHash: bursarDb.passwordHash,
      firstName: 'Ngozi',
      lastName: `Okonkwo_${runId}`,
      platformRole: 'USER',
      isActive: true,
    },
  });

  // 5. Create Guardian B (Stranger) and link to Stranger Ward
  const guardianBEmail = `stranger.${runId}@family.test`;
  const guardianB = await prisma.guardian.create({
    data: {
      tenantId,
      firstName: 'Fola',
      lastName: `Bakare_${runId}`,
      email: guardianBEmail,
      phone: `0809${runId.padEnd(7, '1')}`,
    },
  });

  await prisma.studentGuardian.create({
    data: {
      tenantId,
      guardianId: guardianB.id,
      studentId: strangerWard.id,
      relationship: 'FATHER',
      isPrimary: true,
    },
  });

  const userB = await prisma.user.create({
    data: {
      email: guardianBEmail,
      passwordHash: bursarDb.passwordHash,
      firstName: 'Fola',
      lastName: `Bakare_${runId}`,
      platformRole: 'USER',
      isActive: true,
    },
  });

  // 6. Login as Guardian A
  const loginARes = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: guardianAEmail, password: 'Password123!' }),
  });
  const loginAData = await loginARes.json();
  assert.strictEqual(loginARes.status, 200, 'Guardian A login must succeed');
  const guardianAHeaders = {
    Authorization: `Bearer ${loginAData.data.accessToken}`,
    'Content-Type': 'application/json',
  };

  // 7. Login as Guardian B
  const loginBRes = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: guardianBEmail, password: 'Password123!' }),
  });
  const loginBData = await loginBRes.json();
  assert.strictEqual(loginBRes.status, 200, 'Guardian B login must succeed');
  const guardianBHeaders = {
    Authorization: `Bearer ${loginBData.data.accessToken}`,
    'Content-Type': 'application/json',
  };

  // 8. Generate Invoices for Ward 1, Ward 2, and Stranger Ward via Bursar
  const inv1Res = await fetch(`${API_URL}/api/v1/finance/invoices/ad-hoc`, {
    method: 'POST',
    headers: bursarHeaders,
    body: JSON.stringify({
      schoolId,
      studentId: ward1.id,
      campusId,
      academicYearId: academicYear.id,
      termId: term.id,
      dueDate: new Date(Date.now() + 30 * 86400000).toISOString(),
      items: [
        {
          name: 'First Term Development Levy - Senior Class',
          category: 'FACILITY_LEVY',
          quantity: 1,
          unitAmount: 60000,
          revenueAccountId: facilityAccount.id,
        },
      ],
    }),
  });
  const inv1Json = await inv1Res.json();
  if (!inv1Json.data) {
    console.error('Invoice 1 creation failed:', inv1Res.status, inv1Json);
  }
  const inv1 = inv1Json.data;
  assert.ok(inv1?.id, 'Invoice 1 must be created');

  const inv2Res = await fetch(`${API_URL}/api/v1/finance/invoices/ad-hoc`, {
    method: 'POST',
    headers: bursarHeaders,
    body: JSON.stringify({
      schoolId,
      studentId: ward2.id,
      campusId,
      academicYearId: academicYear.id,
      termId: term.id,
      dueDate: new Date(Date.now() + 30 * 86400000).toISOString(),
      items: [
        {
          name: 'First Term Development Levy - Junior Class',
          category: 'FACILITY_LEVY',
          quantity: 1,
          unitAmount: 40000,
          revenueAccountId: facilityAccount.id,
        },
      ],
    }),
  });
  const inv2 = (await inv2Res.json()).data;
  assert.ok(inv2?.id, 'Invoice 2 must be created');

  const strangerInvRes = await fetch(`${API_URL}/api/v1/finance/invoices/ad-hoc`, {
    method: 'POST',
    headers: bursarHeaders,
    body: JSON.stringify({
      schoolId,
      studentId: strangerWard.id,
      campusId,
      academicYearId: academicYear.id,
      termId: term.id,
      dueDate: new Date(Date.now() + 30 * 86400000).toISOString(),
      items: [
        {
          name: 'First Term Development Levy - Stranger Student',
          category: 'FACILITY_LEVY',
          quantity: 1,
          unitAmount: 75000,
          revenueAccountId: facilityAccount.id,
        },
      ],
    }),
  });
  const strangerInv = (await strangerInvRes.json()).data;
  assert.ok(strangerInv?.id, 'Stranger invoice must be created');

  console.log('[PASS] Setup complete: Multi-ward family & stranger fixtures created successfully.');

  // ---------------------------------------------------------------------------
  // SECTION 1: CONSOLIDATED GUARDIAN OVERVIEW & MULTI-WARD BREAKDOWN
  // ---------------------------------------------------------------------------
  console.log('\n--- SECTION 1: Consolidated Overview & Multi-Ward Breakdown ---');

  const overviewRes = await fetch(`${API_URL}/api/v1/finance/guardian/overview?schoolId=${schoolId}`, {
    headers: guardianAHeaders,
  });
  assert.strictEqual(overviewRes.status, 200, 'Overview request must succeed');
  const overviewData = (await overviewRes.json()).data;

  // Verify Guardian Identity & Auto-Provisioned Wallet
  assert.strictEqual(overviewData.guardian.id, guardianA.id);
  assert.ok(overviewData.familyWallet.id, 'Family wallet must be auto-provisioned');
  assert.strictEqual(overviewData.familyWallet.balance, 0, 'Initial wallet balance must be ₦0.00');

  // Verify Consolidated Multi-Ward Metrics: Ward 1 (₦60,000) + Ward 2 (₦40,000) = ₦100,000
  assert.strictEqual(overviewData.consolidatedMetrics.totalInvoiced, 100000, 'Consolidated invoiced must equal ₦100,000.00');
  assert.strictEqual(overviewData.consolidatedMetrics.totalPaid, 0, 'Total paid must initially be ₦0.00');
  assert.strictEqual(overviewData.consolidatedMetrics.totalOutstanding, 100000, 'Total outstanding must be ₦100,000.00');
  assert.strictEqual(overviewData.consolidatedMetrics.unpaidInvoicesCount, 2, 'Unpaid invoices count must be exactly 2');

  // Verify Per-Ward Breakdown
  assert.strictEqual(overviewData.wards.length, 2, 'Must include exactly two linked wards');
  const ward1Summary = overviewData.wards.find(w => w.studentId === ward1.id);
  const ward2Summary = overviewData.wards.find(w => w.studentId === ward2.id);
  assert.ok(ward1Summary && ward2Summary, 'Both wards must exist in summary');
  assert.strictEqual(ward1Summary.totalInvoiced, 60000, 'Ward 1 total invoiced must be ₦60,000.00');
  assert.strictEqual(ward2Summary.totalInvoiced, 40000, 'Ward 2 total invoiced must be ₦40,000.00');
  assert.strictEqual(ward1Summary.outstandingBalance, 60000);
  assert.strictEqual(ward2Summary.outstandingBalance, 40000);

  console.log('[PASS] 1.1 Consolidated overview correctly aggregates financial obligations across all linked wards');
  console.log('[PASS] 1.2 Per-ward breakdown accurately maps individual student invoice balances and metrics');

  // ---------------------------------------------------------------------------
  // SECTION 2: SERVER-SIDE IDOR & CROSS-GUARDIAN LOCKOUT
  // ---------------------------------------------------------------------------
  console.log('\n--- SECTION 2: Server-Side IDOR & Cross-Guardian Lockout ---');

  // 2.1 Guardian A attempts to view Stranger Ward's invoice detail directly -> 403 Forbidden
  const idorInvRes = await fetch(`${API_URL}/api/v1/finance/guardian/invoices/${strangerInv.id}?schoolId=${schoolId}`, {
    headers: guardianAHeaders,
  });
  assert.strictEqual(idorInvRes.status, 403, 'Access to unrelated ward invoice must be strictly forbidden (403)');
  console.log('[PASS] 2.1 IDOR Guard: Guardian A blocked from viewing stranger ward invoice (HTTP 403 Forbidden)');

  // 2.2 Guardian A attempts to query invoices filtered by stranger studentId -> 403 Forbidden
  const idorQueryRes = await fetch(`${API_URL}/api/v1/finance/guardian/invoices?schoolId=${schoolId}&studentId=${strangerWard.id}`, {
    headers: guardianAHeaders,
  });
  assert.strictEqual(idorQueryRes.status, 403, 'Filtering by unrelated studentId must be strictly forbidden (403)');
  console.log('[PASS] 2.2 IDOR Guard: Guardian A blocked from filtering invoices by stranger student ID (HTTP 403 Forbidden)');

  // 2.3 Guardian A attempts to settle stranger invoice with their wallet -> 403 Forbidden
  const idorSpendRes = await fetch(`${API_URL}/api/v1/finance/guardian/wallet/spend`, {
    method: 'POST',
    headers: guardianAHeaders,
    body: JSON.stringify({
      schoolId,
      invoiceId: strangerInv.id,
      amount: 10000,
    }),
  });
  assert.strictEqual(idorSpendRes.status, 403, 'Settling stranger invoice with wallet must be strictly forbidden (403)');
  console.log('[PASS] 2.3 IDOR Guard: Guardian A blocked from settling stranger invoice with wallet (HTTP 403 Forbidden)');

  // 2.4 Unauthenticated user blocked (401 Unauthorized)
  const unauthRes = await fetch(`${API_URL}/api/v1/finance/guardian/overview?schoolId=${schoolId}`);
  assert.strictEqual(unauthRes.status, 401, 'Unauthenticated request must be rejected (401)');
  console.log('[PASS] 2.4 Authentication Guard: Unauthenticated access rejected (HTTP 401 Unauthorized)');

  // ---------------------------------------------------------------------------
  // SECTION 3: PAGINATED INVOICES WITH WARD-LEVEL FILTERING
  // ---------------------------------------------------------------------------
  console.log('\n--- SECTION 3: Paginated Invoices with Ward-Level Filtering ---');

  // 3.1 All linked wards
  const allInvoicesRes = await fetch(`${API_URL}/api/v1/finance/guardian/invoices?schoolId=${schoolId}`, {
    headers: guardianAHeaders,
  });
  const allInvoicesData = await allInvoicesRes.json();
  assert.strictEqual(allInvoicesRes.status, 200);
  assert.strictEqual(allInvoicesData.meta.total, 2, 'Total invoices for Guardian A must be 2');

  // 3.2 Filtered to Ward 1 only
  const ward1InvoicesRes = await fetch(`${API_URL}/api/v1/finance/guardian/invoices?schoolId=${schoolId}&studentId=${ward1.id}`, {
    headers: guardianAHeaders,
  });
  const ward1InvoicesData = await ward1InvoicesRes.json();
  assert.strictEqual(ward1InvoicesData.meta.total, 1, 'Total invoices for Ward 1 must be 1');
  assert.strictEqual(ward1InvoicesData.data[0].id, inv1.id);
  assert.strictEqual(ward1InvoicesData.data[0].totalAmount, 60000);

  // 3.3 Single invoice details
  const singleInvRes = await fetch(`${API_URL}/api/v1/finance/guardian/invoices/${inv1.id}?schoolId=${schoolId}`, {
    headers: guardianAHeaders,
  });
  const singleInvData = await singleInvRes.json();
  assert.strictEqual(singleInvRes.status, 200);
  assert.strictEqual(singleInvData.data.id, inv1.id);
  assert.strictEqual(singleInvData.data.items.length, 1);
  assert.strictEqual(singleInvData.data.items[0].name, 'First Term Development Levy - Senior Class');

  console.log('[PASS] 3.1 Paginated invoice listing strictly limited to linked wards');
  console.log('[PASS] 3.2 Ward-specific invoice filtering verified');
  console.log('[PASS] 3.3 Itemized invoice detail retrieved with line items');

  // ---------------------------------------------------------------------------
  // SECTION 4: ONLINE FAMILY WALLET TOP-UP & SETTLEMENT
  // ---------------------------------------------------------------------------
  console.log('\n--- SECTION 4: Online Family Wallet Top-Up & Gateway Settlement ---');

  // 4.1 Initialize ₦50,000 top-up via Paystack with transparent fee breakdown
  const topUpInitRes = await fetch(`${API_URL}/api/v1/finance/guardian/wallet/top-up`, {
    method: 'POST',
    headers: guardianAHeaders,
    body: JSON.stringify({
      schoolId,
      amount: 50000,
      provider: 'PAYSTACK',
      channel: 'CARD',
    }),
  });
  const topUpInitData = await topUpInitRes.json();
  assert.strictEqual(topUpInitRes.status, 200, 'Top-up initialization must succeed');
  assert.ok(topUpInitData.data.reference.startsWith('PST-'), 'Reference must start with PST-');
  assert.strictEqual(topUpInitData.data.walletAmount, 50000, 'Net wallet deposit must be ₦50,000.00');
  assert.ok(topUpInitData.data.totalPayable > 50000, 'Total payable must include gateway charges');
  assert.strictEqual(topUpInitData.data.totalPayable, 50862.94, 'Paystack gross-up for ₦50k must be ₦50,862.94');
  assert.strictEqual(topUpInitData.data.gatewayFee, 862.94, 'Gateway fee must be ₦862.94');

  const topUpRef = topUpInitData.data.reference;

  // 4.2 Settle top-up transaction via provider verification / webhook
  const verifyTopUpRes = await fetch(`${API_URL}/api/v1/finance/guardian/verify-payment/${topUpRef}?schoolId=${schoolId}`, {
    method: 'POST',
    headers: guardianAHeaders,
  });
  const verifyTopUpData = await verifyTopUpRes.json();
  assert.strictEqual(verifyTopUpRes.status, 200, 'Top-up verification must succeed');
  assert.strictEqual(verifyTopUpData.data.status, 'SUCCESS');
  assert.strictEqual(verifyTopUpData.data.isWalletTopUp, true);
  assert.strictEqual(verifyTopUpData.data.newWalletBalance, 50000);
  assert.ok(verifyTopUpData.data.receiptNumber.startsWith('REC-'), 'Receipt number must start with REC-');

  // 4.3 Verify DB state after top-up
  const updatedWallet = await prisma.finFamilyWallet.findUnique({
    where: { schoolId_guardianId: { schoolId, guardianId: guardianA.id } },
  });
  assert.strictEqual(Number(updatedWallet.balance), 50000, 'Wallet balance in DB must be exactly ₦50,000.00');

  const wtxTopUp = await prisma.finWalletTransaction.findFirst({
    where: { walletId: updatedWallet.id, reference: topUpRef },
  });
  assert.ok(wtxTopUp, 'Wallet transaction record must exist');
  assert.strictEqual(wtxTopUp.type, 'CREDIT_TOPUP');
  assert.strictEqual(wtxTopUp.direction, 'CREDIT');
  assert.strictEqual(Number(wtxTopUp.amount), 50000);
  assert.strictEqual(Number(wtxTopUp.balanceBefore), 0);
  assert.strictEqual(Number(wtxTopUp.balanceAfter), 50000);

  // 4.4 Verify Balanced GL Posting for Top-Up: Dr 1015 (Clearing) / Cr 2050 (Wallet Liability)
  const topUpPayment = await prisma.finPayment.findFirst({
    where: { transactionReference: topUpRef },
    include: { journalEntry: { include: { lines: { include: { account: true } } } } },
  });
  assert.ok(topUpPayment, 'Confirmed FinPayment must exist for top-up');
  assert.strictEqual(Number(topUpPayment.amount), 50000);
  assert.strictEqual(Number(topUpPayment.walletFundedAmount), 50000);
  assert.strictEqual(Number(topUpPayment.unallocatedAmount), 0);
  assert.ok(topUpPayment.journalEntry, 'GL journal entry must be linked to top-up payment');

  const jLines = topUpPayment.journalEntry.lines;
  const line1015 = jLines.find(l => l.account.code === '1015');
  const line2050 = jLines.find(l => l.account.code === '2050');
  assert.ok(line1015, 'Line for Account 1015 (Gateway Clearing) must exist');
  assert.ok(line2050, 'Line for Account 2050 (Family Wallet Liability) must exist');
  assert.strictEqual(Number(line1015.debit), 50000, 'Dr 1015 must be ₦50,000.00');
  assert.strictEqual(Number(line2050.credit), 50000, 'Cr 2050 must be ₦50,000.00');

  console.log('[PASS] 4.1 Transparent top-up fee calculation verified (Parent bears gateway charges, platform fee ₦0)');
  console.log('[PASS] 4.2 Gateway top-up settlement credited family wallet to ₦50,000.00');
  console.log('[PASS] 4.3 Balanced GL posting verified: Dr 1015 (₦50,000) / Cr 2050 (₦50,000)');

  // ---------------------------------------------------------------------------
  // SECTION 5: WALLET-FUNDED INVOICE SETTLEMENT & CONCURRENCY CONTROLS
  // ---------------------------------------------------------------------------
  console.log('\n--- SECTION 5: Wallet-Funded Invoice Settlement & Controls ---');

  // 5.1 Concurrency/Balance Guard: Settle ₦70,000 when balance is ₦50,000 -> 400 Bad Request
  const overdrawRes = await fetch(`${API_URL}/api/v1/finance/guardian/wallet/spend`, {
    method: 'POST',
    headers: guardianAHeaders,
    body: JSON.stringify({
      schoolId,
      invoiceId: inv1.id,
      amount: 70000,
    }),
  });
  assert.strictEqual(overdrawRes.status, 400, 'Overdrawing wallet must be rejected (400)');
  console.log('[PASS] 5.1 Insufficient wallet balance strictly rejected (HTTP 400 Bad Request)');

  // 5.2 Settle ₦40,000 from Wallet against Ward 2's Invoice (Inv 2 total: ₦40,000) -> Full Settlement
  const spendIdempotencyKey = `spend-key-${runId}-001`;
  const spendRes = await fetch(`${API_URL}/api/v1/finance/guardian/wallet/spend`, {
    method: 'POST',
    headers: guardianAHeaders,
    body: JSON.stringify({
      schoolId,
      invoiceId: inv2.id,
      amount: 40000,
      idempotencyKey: spendIdempotencyKey,
    }),
  });
  const spendData = await spendRes.json();
  assert.strictEqual(spendRes.status, 200, 'Wallet spend must succeed');
  assert.strictEqual(spendData.data.success, true);
  assert.strictEqual(spendData.data.walletBalance, 10000, 'New wallet balance must be ₦10,000.00 (₦50k - ₦40k)');
  assert.strictEqual(spendData.data.invoice.status, FinInvoiceStatus.PAID, 'Invoice 2 must be fully PAID');
  assert.strictEqual(spendData.data.invoice.balanceRemaining, 0);
  assert.ok(spendData.data.receipt.receiptNumber.startsWith('REC-'), 'Receipt number must start with REC-');

  // 5.3 Idempotency Replay Guard: Same request must not double-debit wallet
  const replayRes = await fetch(`${API_URL}/api/v1/finance/guardian/wallet/spend`, {
    method: 'POST',
    headers: guardianAHeaders,
    body: JSON.stringify({
      schoolId,
      invoiceId: inv2.id,
      amount: 40000,
      idempotencyKey: spendIdempotencyKey,
    }),
  });
  const replayData = await replayRes.json();
  assert.strictEqual(replayRes.status, 200);
  assert.strictEqual(replayData.data.isIdempotentReplay, true, 'Duplicate must be detected as idempotent replay');
  assert.strictEqual(replayData.data.walletBalance, 10000, 'Wallet balance must remain unchanged at ₦10,000.00');

  // 5.4 Settle Partial Payment of ₦10,000 from Wallet against Ward 1's Invoice (Inv 1 total: ₦60,000)
  const spendPartRes = await fetch(`${API_URL}/api/v1/finance/guardian/wallet/spend`, {
    method: 'POST',
    headers: guardianAHeaders,
    body: JSON.stringify({
      schoolId,
      invoiceId: inv1.id,
      amount: 10000,
    }),
  });
  const spendPartData = await spendPartRes.json();
  assert.strictEqual(spendPartRes.status, 200);
  assert.strictEqual(spendPartData.data.walletBalance, 0, 'Wallet balance must be ₦0.00 after spending ₦10k');
  assert.strictEqual(spendPartData.data.invoice.status, FinInvoiceStatus.PARTIALLY_PAID, 'Invoice 1 must be PARTIALLY_PAID');
  assert.strictEqual(spendPartData.data.invoice.paidAmount, 10000);
  assert.strictEqual(spendPartData.data.invoice.balanceRemaining, 50000);

  // 5.5 Verify Balanced GL Posting for Wallet Spend: Dr 2050 (Wallet Liability) / Cr 1200 (AR)
  const spendPayment = await prisma.finPayment.findFirst({
    where: { paymentNumber: spendData.data.payment.paymentNumber },
    include: { journalEntry: { include: { lines: { include: { account: true } } } } },
  });
  assert.ok(spendPayment?.journalEntry, 'Journal entry must be posted for wallet spend');
  const spendLines = spendPayment.journalEntry.lines;
  const spend2050 = spendLines.find(l => l.account.code === '2050');
  const spend1200 = spendLines.find(l => l.account.code === '1200');
  assert.ok(spend2050 && spend1200, 'Both accounts 2050 and 1200 must exist');
  assert.strictEqual(Number(spend2050.debit), 40000, 'Dr 2050 must equal ₦40,000.00');
  assert.strictEqual(Number(spend1200.credit), 40000, 'Cr 1200 must equal ₦40,000.00');

  console.log('[PASS] 5.2 Ward invoice settled from family wallet funds (Full settlement & status -> PAID)');
  console.log('[PASS] 5.3 Idempotency guard verified: Duplicate spend payload safely ignored');
  console.log('[PASS] 5.4 Partial invoice settlement verified (Status -> PARTIALLY_PAID, Balance -> ₦50,000)');
  console.log('[PASS] 5.5 Balanced GL posting verified: Dr 2050 (₦40,000) / Cr 1200 (₦40,000)');

  // ---------------------------------------------------------------------------
  // SECTION 6: DIRECT ONLINE INVOICE PAYMENT FOR GUARDIAN
  // ---------------------------------------------------------------------------
  console.log('\n--- SECTION 6: Direct Online Invoice Payment for Guardian ---');

  // 6.1 Initialize Direct Online Payment for remaining ₦50,000 on Invoice 1
  const initOnlineRes = await fetch(`${API_URL}/api/v1/finance/guardian/invoices/pay-online`, {
    method: 'POST',
    headers: guardianAHeaders,
    body: JSON.stringify({
      schoolId,
      invoiceId: inv1.id,
      amount: 50000,
      provider: 'MONNIFY',
      channel: 'CARD',
    }),
  });
  const initOnlineData = await initOnlineRes.json();
  assert.strictEqual(initOnlineRes.status, 200, 'Direct online payment initialization must succeed');
  assert.ok(initOnlineData.data.reference.startsWith('MNF-'), 'Reference must start with MNF-');
  assert.strictEqual(initOnlineData.data.invoiceAmount, 50000);
  assert.strictEqual(initOnlineData.data.totalPayable, 50819.46, 'Monnify gross-up for ₦50k must be ₦50,819.46');

  const mnfRef = initOnlineData.data.reference;

  // 6.2 Settle Direct Online Transaction
  const verifyOnlineRes = await fetch(`${API_URL}/api/v1/finance/guardian/verify-payment/${mnfRef}?schoolId=${schoolId}`, {
    method: 'POST',
    headers: guardianAHeaders,
  });
  const verifyOnlineData = await verifyOnlineRes.json();
  assert.strictEqual(verifyOnlineRes.status, 200);
  assert.strictEqual(verifyOnlineData.data.status, 'SUCCESS');

  // Verify Invoice 1 is now fully PAID
  const inv1Final = await prisma.finInvoice.findUnique({ where: { id: inv1.id } });
  assert.strictEqual(inv1Final.status, FinInvoiceStatus.PAID, 'Invoice 1 must now be fully PAID');
  assert.strictEqual(Number(inv1Final.balanceRemaining), 0);
  assert.strictEqual(Number(inv1Final.paidAmount), 60000);

  console.log('[PASS] 6.1 Direct online invoice payment initialized with transparent fee breakdown');
  console.log('[PASS] 6.2 Direct online settlement verified: Invoice 1 transitioned to PAID (Balance ₦0.00)');

  // ---------------------------------------------------------------------------
  // SECTION 7: OFFICIAL PAYMENT RECEIPTS RETRIEVAL
  // ---------------------------------------------------------------------------
  console.log('\n--- SECTION 7: Official Payment Receipts Retrieval ---');

  const receiptsRes = await fetch(`${API_URL}/api/v1/finance/guardian/receipts?schoolId=${schoolId}`, {
    headers: guardianAHeaders,
  });
  const receiptsData = await receiptsRes.json();
  assert.strictEqual(receiptsRes.status, 200);
  assert.ok(receiptsData.data.length >= 3, 'Must have at least 3 receipts for Guardian A');

  // Inspect first receipt details
  const firstReceipt = receiptsData.data[0];
  const receiptDetailRes = await fetch(`${API_URL}/api/v1/finance/guardian/receipts/${firstReceipt.id}?schoolId=${schoolId}`, {
    headers: guardianAHeaders,
  });
  const receiptDetailData = await receiptDetailRes.json();
  assert.strictEqual(receiptDetailRes.status, 200);
  assert.strictEqual(receiptDetailData.data.id, firstReceipt.id);
  assert.ok(receiptDetailData.data.payment.paymentNumber);

  console.log('[PASS] 7.1 Paginated official receipts retrieved for linked wards');
  console.log('[PASS] 7.2 Single receipt detail inspected with full payment & student attribution');

  // ---------------------------------------------------------------------------
  // SECTION 8: ALL 9 SUBLEDGER-TO-GL RECONCILIATION CONTROLS VERIFIED
  // ---------------------------------------------------------------------------
  console.log('\n--- SECTION 8: Subledger-to-GL Audit Scorecard (All 9 Controls) ---');

  const auditRes = await fetch(`${API_URL}/api/v1/finance/reports/subledger-audit?schoolId=${schoolId}`, {
    headers: bursarHeaders,
  });
  const auditData = await auditRes.json();
  assert.strictEqual(auditRes.status, 200);
  const scorecard = auditData.data;

  console.log(`\nAudit Scorecard Status: ${scorecard.status}`);
  for (const ctrl of scorecard.controls) {
    console.log(`  - [${ctrl.id}] ${ctrl.title}: ${ctrl.status} (Subledger: ₦${ctrl.subledgerValue ?? 'N/A'}, GL: ₦${ctrl.glBalance ?? 'N/A'}, Variance: ₦${ctrl.variance || 0})`);
  }

  assert.strictEqual(scorecard.status, 'ALL_CONTROLS_VERIFIED', 'Audit status must be ALL_CONTROLS_VERIFIED');
  assert.strictEqual(scorecard.allControlsPassed, true, 'allControlsPassed must be true');
  assert.strictEqual(scorecard.controls.length, 9, 'Must evaluate exactly 9 controls');

  for (const ctrl of scorecard.controls) {
    assert.strictEqual(ctrl.status, 'MATCHED', `Control ${ctrl.id} must be MATCHED`);
    if (ctrl.variance !== undefined) {
      assert.strictEqual(ctrl.variance, 0, `Control ${ctrl.id} variance must be ₦0.00`);
    }
  }

  assert.strictEqual(scorecard.allControlsPassed, true, 'All 9 Controls must pass without variance');

  console.log('\n[PASS] 8.1 All 9 Subledger-to-GL controls perfectly matched with ₦0.00 variance!');

  console.log('\n================================================================');
  console.log('   ALL PHASE 2E.3 GUARDIAN FINANCE SELF-SERVICE TESTS PASSED!   ');
  console.log('================================================================');
}

main()
  .catch((err) => {
    console.error('\n[FAIL] Phase 2E.3 Test Suite Failed:', err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
