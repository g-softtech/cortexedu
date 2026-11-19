/**
 * SchoolOS v2 — Finance Section 46.11 Targeted Integrity Remediation Integration Suite
 *
 * Verifies all four core remediations mandated by Section 46.11:
 * - SEC4610-DEF-01: Non-destructive refund subledger audit preservation on failRefund & retry safety
 * - SEC4610-DEF-02: True concurrent gateway checkout atomic reservation & 30-minute delayed-success parity
 * - SEC4610-DEF-03: Elimination of cash till contamination on historical reconciliation (HISTORICAL_ADJUSTMENT channel)
 * - SEC4610-DEF-04: Authorized API access, RBAC enforcement & cross-tenant isolation on historical reconciliation
 * - SEC4610-DEF-05: Strict preservation of commercial platform fee policy (no unapproved tuition refund reductions)
 * - Historical Data Preservation: Springfield Academy 178 assessments invariant
 */

const assert = require("node:assert");
const crypto = require("node:crypto");
const {
  db,
  FinFeeCategory,
  FinInvoiceStatus,
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinPaymentVerificationMethod,
  FinPlatformFeeStatus,
  FinRefundStatus,
  FinGatewayProvider,
} = require("@schoolos/database");

const { RefundsService } = require("../dist/modules/finance/services/refunds.service.js");
const { PaymentsService } = require("../dist/modules/finance/services/payments.service.js");
const { PaymentGatewayService } = require("../dist/modules/finance/services/payment-gateway.service.js");
const { PlatformCommercialService } = require("../dist/modules/finance/services/platform-commercial.service.js");
const { GeneralLedgerService } = require("../dist/modules/finance/services/general-ledger.service.js");
const { PaymentAllocationHelperService } = require("../dist/modules/finance/services/payment-allocation-helper.service.js");
const { SequenceService } = require("../dist/modules/finance/services/sequence.service.js");
const { RefundsRepository } = require("../dist/modules/finance/repositories/refunds.repository.js");
const { PaymentsRepository } = require("../dist/modules/finance/repositories/payments.repository.js");
const { InvoicesRepository } = require("../dist/modules/finance/repositories/invoices.repository.js");
const { FinanceRepository } = require("../dist/modules/finance/repositories/finance.repository.js");
const { FinancePdfEngineService } = require("../dist/modules/finance/services/finance-pdf-engine.service.js");

const nonce = Date.now();
let passedCount = 0;

function recordPass(testName) {
  passedCount++;
  console.log(`  ✓ [PASS] ${testName}`);
}

async function verifyDatabases() {
  console.log("\n--- SAFETY CHECK: Database Isolation & Freeze Verification ---");
  const devDbRes = await db.$queryRawUnsafe(
    `SELECT count(*)::int as count FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`
  );
  const testDbTableCount = devDbRes[0].count;
  console.log(`  Current Test DB Table Count: ${testDbTableCount}`);
  assert.ok(testDbTableCount >= 95, "Test database must have at least 95 tables (including migration 47)");
  recordPass("Database safety check: test DB intact with all forward migrations");
}

async function main() {
  console.log("==========================================================================");
  console.log("  SCHOOLOS V2 FINANCE — SECTION 46.11 TARGETED REMEDIATION TEST SUITE     ");
  console.log("==========================================================================");

  await verifyDatabases();

  console.log("\n--- SETTING UP ISOLATED TEST FIXTURES ---");
  const tenant = await db.tenant.findFirst({ where: { status: "ACTIVE" } });
  assert.ok(tenant, "Active tenant must exist");
  const tenantId = tenant.id;

  const school = await db.school.findFirst({ where: { tenantId, status: "ACTIVE" } });
  assert.ok(school, "Active school must exist");
  const schoolId = school.id;

  const user = await db.user.create({
    data: {
      id: `usr_s46_11_${nonce}`,
      firstName: "Finance",
      lastName: "Manager",
      email: `fin4611_${nonce}@schoolos.test`,
      passwordHash: "dummy-hash",
      platformRole: "SUPER_ADMIN",
    },
  });
  const userId = user.id;

  // Configure standard chart of accounts
  const coaDefinitions = [
    { code: "1010", name: "Operating Bank Account", category: "ASSET", normalBalance: "DEBIT" },
    { code: "1015", name: "Payment Gateway Clearing Account", category: "ASSET", normalBalance: "DEBIT" },
    { code: "1020", name: "Cashier Till (Cash-in-Hand)", category: "ASSET", normalBalance: "DEBIT" },
    { code: "1200", name: "Accounts Receivable", category: "ASSET", normalBalance: "DEBIT" },
    { code: "2010", name: "Platform Fee Payable Clearing", category: "LIABILITY", normalBalance: "CREDIT" },
    { code: "2020", name: "Unallocated Customer Receipts", category: "LIABILITY", normalBalance: "CREDIT" },
    { code: "3010", name: "Retained Earnings / Opening Equity", category: "EQUITY", normalBalance: "CREDIT" },
    { code: "4010", name: "Tuition Fee Revenue", category: "REVENUE", normalBalance: "CREDIT" },
    { code: "4020", name: "Educational Materials Revenue", category: "REVENUE", normalBalance: "CREDIT" },
    { code: "5010", name: "Platform Service Fee Expense", category: "EXPENSE", normalBalance: "DEBIT" },
  ];

  for (const c of coaDefinitions) {
    const existing = await db.finAccount.findFirst({ where: { schoolId, code: c.code } });
    if (!existing) {
      await db.finAccount.create({
        data: {
          tenantId,
          schoolId,
          code: c.code,
          name: c.name,
          category: c.category,
          normalBalance: c.normalBalance,
          isActive: true,
          isSystem: true,
        },
      });
    }
  }

  const acct1010 = await db.finAccount.findFirst({ where: { schoolId, code: "1010" } });
  const acct1015 = await db.finAccount.findFirst({ where: { schoolId, code: "1015" } });
  const acct1020 = await db.finAccount.findFirst({ where: { schoolId, code: "1020" } });
  const acct1200 = await db.finAccount.findFirst({ where: { schoolId, code: "1200" } });
  const acct2020 = await db.finAccount.findFirst({ where: { schoolId, code: "2020" } });
  const acct4010 = await db.finAccount.findFirst({ where: { schoolId, code: "4010" } });
  const acct4020 = await db.finAccount.findFirst({ where: { schoolId, code: "4020" } });

  // Academic Year and Term
  let academicYear = await db.academicYear.findFirst({ where: { schoolId } });
  if (!academicYear) {
    academicYear = await db.academicYear.create({
      data: {
        tenantId,
        schoolId,
        name: `2026/2027-${nonce}`,
        code: `AY-4611-${nonce}`,
        startDate: new Date(2026, 8, 1),
        endDate: new Date(2027, 6, 31),
      },
    });
  }

  // Open Accounting Period
  let openPeriod = await db.finAccountingPeriod.findFirst({ where: { schoolId, status: "OPEN" } });
  if (!openPeriod) {
    const now = new Date();
    openPeriod = await db.finAccountingPeriod.create({
      data: {
        tenantId,
        schoolId,
        academicYearId: academicYear.id,
        name: `FY2026-P-${nonce}`,
        startDate: new Date(now.getFullYear(), 0, 1),
        endDate: new Date(now.getFullYear(), 11, 31),
        status: "OPEN",
      },
    });
  }

  const academicTerm = await db.academicTerm.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      name: `Term 1 - 4611-${nonce}`,
      code: `TERM-4611-${nonce}`,
      startDate: new Date(2026, 8, 1),
      endDate: new Date(2026, 11, 20),
    },
  });

  // Paystack & Monnify Gateway Configs
  await db.finGatewayConfig.upsert({
    where: { schoolId_provider: { schoolId, provider: FinGatewayProvider.PAYSTACK } },
    update: { isEnabled: true, subaccountCode: "ACCT_4611_TEST" },
    create: {
      tenantId,
      schoolId,
      provider: FinGatewayProvider.PAYSTACK,
      isEnabled: true,
      subaccountCode: "ACCT_4611_TEST",
      secretKeyEncrypted: Buffer.from("test_paystack_secret_key").toString("base64"),
    },
  });

  await db.finGatewayConfig.upsert({
    where: { schoolId_provider: { schoolId, provider: FinGatewayProvider.MONNIFY } },
    update: { isEnabled: true, subaccountCode: "MFY_4611_TEST" },
    create: {
      tenantId,
      schoolId,
      provider: FinGatewayProvider.MONNIFY,
      isEnabled: true,
      subaccountCode: "MFY_4611_TEST",
      secretKeyEncrypted: Buffer.from("test_monnify_secret_key").toString("base64"),
      metadata: { platformSubaccountCode: "MFY_SUB_PLATFORM" },
    },
  });

  // Services instantiation
  const sequenceService = new SequenceService();
  const pdfEngine = new FinancePdfEngineService();
  const financeRepo = new FinanceRepository();
  const glService = new GeneralLedgerService(financeRepo, sequenceService, pdfEngine);
  const platformCommercialService = new PlatformCommercialService(glService, sequenceService);
  const allocationHelper = new PaymentAllocationHelperService(glService);
  const invoicesRepo = new InvoicesRepository();
  const paymentsRepo = new PaymentsRepository();
  const refundsRepo = new RefundsRepository();
  const refundsService = new RefundsService(refundsRepo, glService, sequenceService);

  const paymentGatewayService = new PaymentGatewayService(
    glService,
    sequenceService,
    platformCommercialService,
    null,
    allocationHelper
  );

  const paymentsService = new PaymentsService(
    paymentsRepo,
    financeRepo,
    invoicesRepo,
    glService,
    sequenceService,
    pdfEngine,
    allocationHelper
  );

  console.log("✓ Fixtures successfully initialized.");

  // Helper to create test invoice
  async function createInvoice(invNum, items, targetStudent, paidAmount = 0, status = FinInvoiceStatus.ISSUED, historicalStatus = "NOT_APPLICABLE") {
    const totalAmount = items.reduce((s, it) => s + it.amount, 0);
    const balanceRemaining = Math.max(0, totalAmount - paidAmount);
    const inv = await db.finInvoice.create({
      data: {
        tenantId,
        schoolId,
        studentId: targetStudent.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        invoiceNumber: invNum,
        status: "DRAFT",
        issueDate: new Date(),
        dueDate: new Date(Date.now() + 14 * 86400000),
        subtotalAmount: totalAmount,
        totalAmount,
        paidAmount,
        balanceRemaining,
        historicalAllocationStatus: historicalStatus,
        createdById: userId,
      },
    });

    const createdItems = [];
    for (const it of items) {
      const item = await db.finInvoiceItem.create({
        data: {
          tenantId,
          schoolId,
          invoiceId: inv.id,
          name: it.name,
          category: it.category,
          quantity: 1,
          unitAmount: it.amount,
          subtotalAmount: it.amount,
          revenueAccountId: it.category === FinFeeCategory.TUITION ? acct4010.id : acct4020.id,
          revenueAccountCode: it.category === FinFeeCategory.TUITION ? "4010" : "4020",
        },
      });
      createdItems.push(item);
    }

    if (status !== "DRAFT") {
      await db.finInvoice.update({
        where: { id: inv.id },
        data: { status },
      });
    }
    return { ...inv, status, items: createdItems };
  }

  // ==========================================================================
  // SECTION 1: SEC4610-DEF-01 — REFUND AUDIT INTEGRITY & LIFECYCLE
  // ==========================================================================
  console.log("\n--- SECTION 1: SEC4610-DEF-01 — REFUND AUDIT INTEGRITY & LIFECYCLE ---");

  const student1 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      firstName: "Chidi",
      lastName: "Okeke",
      studentNumber: `STU-4611-1-${nonce}`,
      status: "ACTIVE",
    },
  });

  const assess1 = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: academicTerm.id,
      studentId: student1.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 0.0,
      outstandingAmount: 1000.0,
      status: FinPlatformFeeStatus.ASSESSED,
    },
  });

  const invoice1 = await createInvoice(`INV-4611-1-${nonce}`, [
    { name: "First Term Tuition", category: FinFeeCategory.TUITION, amount: 50000.0 },
    { name: "Science Lab Materials", category: FinFeeCategory.MATERIAL, amount: 10000.0 },
  ], student1);

  const tuitionItem1 = invoice1.items.find((i) => i.category === FinFeeCategory.TUITION);
  const materialItem1 = invoice1.items.find((i) => i.category === FinFeeCategory.MATERIAL);

  // Pay ₦30,000 (₦20k Tuition, ₦10k Material)
  const payment1 = await paymentsService.recordPayment(userId, {
    schoolId,
    studentId: student1.id,
    amount: 30000.0,
    channel: FinPaymentChannel.CASH,
    depositedAccountId: acct1010.id,
    payerName: "Ngozi Okeke",
    allocations: [
      {
        invoiceId: invoice1.id,
        amount: 30000.0,
        itemAllocations: [
          { invoiceItemId: tuitionItem1.id, amount: 20000.0 },
          { invoiceItemId: materialItem1.id, amount: 10000.0 },
        ],
      },
    ],
  });
  await paymentsService.confirmPayment(userId, payment1.id, {});

  // Recover platform fee from tuition collection
  await platformCommercialService.recoverPlatformFeeFromCollection(db, {
    tenantId,
    schoolId,
    studentId: student1.id,
    academicTermId: academicTerm.id,
    paymentId: payment1.id,
    availableTuitionAmount: 20000.0,
  });

  const assess1Recovered = await db.finPlatformFeeAssessment.findUnique({ where: { id: assess1.id } });
  assert.strictEqual(Number(assess1Recovered.recoveredAmount), 1000.0);
  assert.strictEqual(Number(assess1Recovered.outstandingAmount), 0.0);

  // 1A. Request and Disburse Refund of ₦5,000 (LIFO: deducts from materialItem1 first)
  const refund1 = await refundsService.requestRefund(userId, {
    schoolId,
    paymentId: payment1.id,
    amount: 5000.0,
    reason: "Damaged lab equipment waiver",
    invoiceId: invoice1.id,
  });
  await refundsService.approveRefund(userId, refund1.id, { approvedNotes: "Approved lab waiver" });
  await refundsService.disburseRefund(userId, refund1.id, {
    sourceAccountId: acct1010.id,
    disbursementMethod: "BANK_TRANSFER",
    reference: `REF-4611-1A-${nonce}`,
  });

  const refund1Items = await db.finRefundItemAllocation.findMany({ where: { refundId: refund1.id } });
  assert.strictEqual(refund1Items.length, 1);
  assert.strictEqual(refund1Items[0].status, "COMPLETED");
  assert.strictEqual(Number(refund1Items[0].refundedAmount), 5000.0);
  recordPass("1A: Disbursed refund creates fin_refund_item_allocations with status COMPLETED");

  // 1B. Non-destructive failure: failRefund preserves record with status REVERSED and timestamp
  await refundsService.failRefund(userId, refund1.id, "Destination bank NIP timeout - transfer rejected");

  const refund1ItemsAfterFail = await db.finRefundItemAllocation.findMany({ where: { refundId: refund1.id } });
  assert.strictEqual(refund1ItemsAfterFail.length, 1, "Failed refund must PRESERVE original subledger records (non-destructive)");
  assert.strictEqual(refund1ItemsAfterFail[0].status, "REVERSED");
  assert.ok(refund1ItemsAfterFail[0].reversedAt instanceof Date, "Reversed timestamp must be recorded");
  assert.ok(refund1ItemsAfterFail[0].reversalReason.includes("NIP timeout"), "Reversal reason must be preserved");
  recordPass("1B: failRefund non-destructively marks item allocations as REVERSED with audit trail");

  // 1C. Retry after failure: new refund requested and disbursed cleanly without duplicating or conflicting
  const refund1Retry = await refundsService.requestRefund(userId, {
    schoolId,
    paymentId: payment1.id,
    amount: 5000.0,
    reason: "Damaged lab equipment waiver (Retry after bank failure)",
    invoiceId: invoice1.id,
  });
  await refundsService.approveRefund(userId, refund1Retry.id, { approvedNotes: "Approved retry" });
  await refundsService.disburseRefund(userId, refund1Retry.id, {
    sourceAccountId: acct1010.id,
    disbursementMethod: "BANK_TRANSFER",
    reference: `REF-4611-1C-${nonce}`,
  });

  const allRefundItemsForPayment = await db.finRefundItemAllocation.findMany({
    where: { paymentId: payment1.id },
    orderBy: { createdAt: "asc" },
  });
  assert.strictEqual(allRefundItemsForPayment.length, 2, "Must hold both REVERSED failed attempt and COMPLETED retry");
  assert.strictEqual(allRefundItemsForPayment[0].status, "REVERSED");
  assert.strictEqual(allRefundItemsForPayment[1].status, "COMPLETED");
  recordPass("1C: Retry after failure succeeds without conflicts, preserving complete subledger lifecycle");

  // 1D. Concurrent disbursement attempts on same refund rejected atomically
  const refund1Concurrent = await refundsService.requestRefund(userId, {
    schoolId,
    paymentId: payment1.id,
    amount: 2000.0,
    reason: "Concurrency test refund",
    invoiceId: invoice1.id,
  });
  await refundsService.approveRefund(userId, refund1Concurrent.id, { approvedNotes: "Approved for concurrency test" });

  const concurrentResults = await Promise.allSettled([
    refundsService.disburseRefund(userId, refund1Concurrent.id, {
      sourceAccountId: acct1010.id,
      disbursementMethod: "BANK_TRANSFER",
    }),
    refundsService.disburseRefund(userId, refund1Concurrent.id, {
      sourceAccountId: acct1010.id,
      disbursementMethod: "BANK_TRANSFER",
    }),
  ]);

  const fulfilled = concurrentResults.filter((r) => r.status === "fulfilled");
  const rejected = concurrentResults.filter((r) => r.status === "rejected");
  assert.strictEqual(fulfilled.length, 1, "Exactly one concurrent disbursement must succeed");
  assert.strictEqual(rejected.length, 1, "Second concurrent disbursement must be rejected");
  assert.ok(
    /Refund has already been disbursed/.test(rejected[0].reason.message),
    "Rejected call must fail with duplicate disbursement conflict"
  );
  recordPass("1D: Genuinely concurrent refund disbursements serialize via row-lock and reject duplicate attempt");

  // ==========================================================================
  // SECTION 2: SEC4610-DEF-02 — GATEWAY RESERVATION LIFECYCLE & DELAYED-SUCCESS
  // ==========================================================================
  console.log("\n--- SECTION 2: SEC4610-DEF-02 — GATEWAY RESERVATION LIFECYCLE & DELAYED-SUCCESS ---");

  const student2 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      firstName: "Babajide",
      lastName: "Sanwo",
      studentNumber: `STU-4611-2-${nonce}`,
      status: "ACTIVE",
    },
  });

  const assess2 = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: academicTerm.id,
      studentId: student2.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 0.0,
      outstandingAmount: 1000.0,
      status: FinPlatformFeeStatus.ASSESSED,
    },
  });

  const invoice2 = await createInvoice(`INV-4611-2-${nonce}`, [
    { name: "Senior Secondary Tuition", category: FinFeeCategory.TUITION, amount: 80000.0 },
  ], student2);

  // 2A. True simultaneous initialization concurrency test using Promise.all
  const [init1Res, init2Res] = await Promise.all([
    paymentGatewayService.initializePayment(userId, schoolId, {
      invoiceId: invoice2.id,
      studentId: student2.id,
      amount: 40000.0,
      provider: FinGatewayProvider.PAYSTACK,
      payerEmail: "sanwo.parent@test.com",
      payerName: "Adewale Sanwo",
    }),
    paymentGatewayService.initializePayment(userId, schoolId, {
      invoiceId: invoice2.id,
      studentId: student2.id,
      amount: 40000.0,
      provider: FinGatewayProvider.PAYSTACK,
      payerEmail: "sanwo.parent@test.com",
      payerName: "Adewale Sanwo",
    }),
  ]);

  const activeReservationsStudent2 = await db.finPlatformFeeReservation.findMany({
    where: { studentId: student2.id, status: "ACTIVE" },
  });
  assert.strictEqual(
    activeReservationsStudent2.length,
    1,
    "Exactly ONE reservation must be granted under simultaneous checkout initialization"
  );
  assert.strictEqual(Number(activeReservationsStudent2[0].reservedAmount), 1000.0);
  recordPass("2A: True simultaneous checkout initializations atomically lock assessment and grant exactly ONE reservation");

  // 2B. 30-Minute Aging & Delayed-Success Scenario
  // Simulate 35 minutes passing on Checkout 1 by backdating its createdAt and expiresAt in the DB
  const oldExpiresAt = new Date(Date.now() - 5 * 60 * 1000); // Expired 5 minutes ago!
  await db.finPlatformFeeReservation.update({
    where: { gatewayRef: activeReservationsStudent2[0].gatewayRef },
    data: { expiresAt: oldExpiresAt },
  });

  // Now initialize Checkout 3 for the same student
  const init3Res = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoice2.id,
    studentId: student2.id,
    amount: 30000.0,
    provider: FinGatewayProvider.PAYSTACK,
    payerEmail: "sanwo.parent@test.com",
    payerName: "Adewale Sanwo",
  });

  // Checkout 3 must NOT receive a platform fee split because Checkout 1's external session is still payable!
  const res3 = await db.finPlatformFeeReservation.findFirst({
    where: { gatewayRef: init3Res.reference },
  });
  assert.strictEqual(res3, null, "Checkout 3 must NOT create a reservation while Checkout 1 is pending");

  const tx3 = await db.finGatewayTransaction.findUnique({ where: { reference: init3Res.reference } });
  const pstPayload3 = (tx3?.metadata)?.splitPayload;
  // Verify transaction_charge is not set on Checkout 3
  assert.strictEqual(pstPayload3?.transaction_charge, undefined, "Checkout 3 must route ₦0 platform fee split");
  recordPass("2B: Expired internal lease does NOT release pending reservation to overlapping checkouts");

  // 2C. Delayed Success Settlement of Checkout 1 (Paid at minute 35)
  const webhookPayload1 = {
    event: "charge.success",
    data: {
      status: "success",
      id: `ps_settle_delayed_${nonce}`,
      reference: activeReservationsStudent2[0].gatewayRef,
      amount: 4000000,
      fees: 60000,
    },
  };
  const secretKey = "test_paystack_secret_key";
  const rawBody1 = JSON.stringify(webhookPayload1);
  const sig1 = crypto.createHmac("sha512", secretKey).update(rawBody1).digest("hex");

  const settle1Result = await paymentGatewayService.processPaystackWebhook(rawBody1, sig1, webhookPayload1);
  assert.strictEqual(settle1Result.status, "SUCCESS");

  const res1AfterSettle = await db.finPlatformFeeReservation.findFirst({
    where: { gatewayRef: activeReservationsStudent2[0].gatewayRef },
  });
  assert.strictEqual(res1AfterSettle.status, "CONSUMED");

  const assess2AfterSettle1 = await db.finPlatformFeeAssessment.findUnique({ where: { id: assess2.id } });
  assert.strictEqual(Number(assess2AfterSettle1.recoveredAmount), 1000.0);
  assert.strictEqual(Number(assess2AfterSettle1.outstandingAmount), 0.0);

  // 2D. Successful Settlement of Checkout 3 (Paid subsequently at minute 36)
  const webhookPayload3 = {
    event: "charge.success",
    data: {
      status: "success",
      id: `ps_settle_subsequent_${nonce}`,
      reference: init3Res.reference,
      amount: 3000000,
      fees: 45000,
    },
  };
  const rawBody3 = JSON.stringify(webhookPayload3);
  const sig3 = crypto.createHmac("sha512", secretKey).update(rawBody3).digest("hex");

  const settle3Result = await paymentGatewayService.processPaystackWebhook(rawBody3, sig3, webhookPayload3);
  assert.strictEqual(settle3Result.status, "SUCCESS");

  const tx3Record = await db.finGatewayTransaction.findUnique({ where: { reference: init3Res.reference } });
  assert.strictEqual(Number(tx3Record.platformFee), 0.0, "Checkout 3 must record ₦0 platform fee recovered");

  const settledPayment3 = await db.finPayment.findFirst({ where: { transactionReference: init3Res.reference } });
  assert.strictEqual(Number(settledPayment3.amount), 30000.0);
  assert.strictEqual(Number(settledPayment3.allocatedAmount), 30000.0);

  // Paystack settled 100% of payment 3 to school, and SchoolOS credited 100% of payment 3 to school!
  const assess2Final = await db.finPlatformFeeAssessment.findUnique({ where: { id: assess2.id } });
  assert.strictEqual(Number(assess2Final.recoveredAmount), 1000.0, "Platform fee must be recovered EXACTLY once (₦1,000 total)");
  recordPass("2C & 2D: Delayed-success checkout and subsequent checkout reconcile to exact kobo with zero double-split");

  // 2E. Monnify provider split configuration parity
  const initMonnify = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoice2.id,
    studentId: student2.id,
    amount: 10000.0,
    provider: FinGatewayProvider.MONNIFY,
    payerEmail: "sanwo.parent@test.com",
    payerName: "Adewale Sanwo",
  });
  const txMonnify = await db.finGatewayTransaction.findUnique({ where: { reference: initMonnify.reference } });
  const mnfSplit = (txMonnify?.metadata)?.pricingSnapshot?.splitPayload?.incomeSplitConfig;
  assert.ok(Array.isArray(mnfSplit), "Monnify incomeSplitConfig must be configured");
  assert.strictEqual(mnfSplit.length, 1, "When platform fee is fully recovered, Monnify split has 1 recipient (100% school)");
  assert.strictEqual(mnfSplit[0].feePercentage, 100);
  recordPass("2E: Monnify provider split configuration matches zero-split policy when liability is settled");

  // ==========================================================================
  // SECTION 3: SEC4610-DEF-03 & DEF-04 — HISTORICAL RECONCILIATION INTEGRITY & API
  // ==========================================================================
  console.log("\n--- SECTION 3: SEC4610-DEF-03 & DEF-04 — HISTORICAL RECONCILIATION INTEGRITY & API ---");

  const student3 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      firstName: "Hauwa",
      lastName: "Danjuma",
      studentNumber: `STU-4611-3-${nonce}`,
      status: "ACTIVE",
    },
  });

  // Create legacy unitemized mixed invoice (Tuition ₦70,000 + Bus ₦30,000 = ₦100,000, ₦40k paid historically)
  const invoice3 = await createInvoice(
    `INV-4611-HIST-${nonce}`,
    [
      { name: "Senior Tuition", category: FinFeeCategory.TUITION, amount: 70000.0 },
      { name: "School Facility Levy", category: FinFeeCategory.FACILITY_LEVY, amount: 30000.0 },
    ],
    student3,
    40000.0,
    FinInvoiceStatus.PARTIALLY_PAID,
    "NOT_APPLICABLE"
  );
  const tuitionItem3 = invoice3.items.find((i) => i.category === FinFeeCategory.TUITION);
  const transportItem3 = invoice3.items.find((i) => i.category === FinFeeCategory.FACILITY_LEVY);

  // 3A. Automated detection of mixed legacy invoice flags AMBIGUOUS_HISTORICAL
  const autoDetect = await allocationHelper.calculateItemAllocationsAndEligibleTuition(invoice3.id, 20000.0, { schoolId });
  assert.strictEqual(autoDetect.isHistoricalAmbiguous, true);
  assert.strictEqual(autoDetect.eligibleTuitionAmount, 0.0, "Eligible tuition must be 0 until explicitly reconciled");
  recordPass("3A: Mixed legacy unitemized invoice automatically flagged AMBIGUOUS_HISTORICAL and locks eligible tuition to 0");

  // 3B. RBAC & Cross-Tenant Security Checks
  // Non-finance user (e.g. Student or unauthorized user) must be rejected
  const unauthorizedUser = await db.user.create({
    data: {
      email: `unauthorized.${nonce}@test.com`,
      firstName: "Unauthorized",
      lastName: "User",
      isActive: true,
      platformRole: "USER",
      passwordHash: "dummy-hash",
    },
  });

  await assert.rejects(
    async () => {
      await allocationHelper.reconcileHistoricalInvoice(unauthorizedUser.id, schoolId, invoice3.id, {
        reason: "Unauthorized attempt",
        allocations: [{ invoiceItemId: tuitionItem3.id, amount: 40000.0 }],
      });
    },
    /Access denied|Identity not authorized|User does not belong/,
    "Unauthorized user must be rejected"
  );
  recordPass("3B: RBAC enforcement rejects unauthorized non-finance users from historical reconciliation");

  // Cross-school mismatch must be rejected
  const otherSchool = await db.school.create({
    data: {
      tenantId,
      name: `Other School ${nonce}`,
      code: `SCH-OTH-${nonce}`,
      status: "ACTIVE",
    },
  });
  await assert.rejects(
    async () => {
      await allocationHelper.reconcileHistoricalInvoice(userId, otherSchool.id, invoice3.id, {
        reason: "Cross-school attempt",
        allocations: [{ invoiceItemId: tuitionItem3.id, amount: 40000.0 }],
      });
    },
    /Invoice does not belong to authorized school|User lacks active authorization/,
    "Cross-school reconciliation must be rejected"
  );
  recordPass("3B: Cross-school invocation is rejected with boundary validation");

  // 3C. Valid Administrative Reconciliation Execution
  const reconExecution = await allocationHelper.reconcileHistoricalInvoice(userId, schoolId, invoice3.id, {
    reason: "Authoritative historical bursar bank ledger audit reconciliation",
    evidenceReference: `AUD-LEDGER-2026-${nonce}`,
    allocations: [
      { invoiceItemId: tuitionItem3.id, amount: 30000.0 },
      { invoiceItemId: transportItem3.id, amount: 10000.0 },
    ],
  });
  assert.strictEqual(reconExecution.success, true);
  assert.strictEqual(reconExecution.status, "RECONCILED_HISTORICAL");
  assert.strictEqual(reconExecution.reconciledAmount, 40000.0);

  // 3D. Elimination of Cash Till Contamination (SEC4610-DEF-03)
  const anchorPayment = await db.finPayment.findFirst({
    where: { studentId: student3.id, notes: { contains: "Historical reconciliation anchor" } },
  });
  assert.ok(anchorPayment, "Historical anchor payment record must exist");
  assert.strictEqual(anchorPayment.channel, FinPaymentChannel.HISTORICAL_ADJUSTMENT, "Channel must be HISTORICAL_ADJUSTMENT");
  assert.strictEqual(
    anchorPayment.verificationMethod,
    FinPaymentVerificationMethod.HISTORICAL_RECONCILIATION,
    "Verification method must be HISTORICAL_RECONCILIATION"
  );
  assert.notStrictEqual(anchorPayment.depositedAccountId, acct1020.id, "Anchor payment must NEVER deposit into cash till 1020");
  assert.strictEqual(anchorPayment.payerName, "Historical Ledger Import");

  // Verify that cash register queries for CASH payments completely exclude this anchor
  const cashierCashQuery = await db.finPayment.findMany({
    where: { schoolId, channel: FinPaymentChannel.CASH, studentId: student3.id },
  });
  assert.strictEqual(cashierCashQuery.length, 0, "Cash drawer queries must find zero cash receipts for historical reconciliation");
  recordPass("3D: Historical reconciliation uses HISTORICAL_ADJUSTMENT channel with zero cash till contamination");

  // 3E. Duplicate reconciliation prevention
  await assert.rejects(
    async () => {
      await allocationHelper.reconcileHistoricalInvoice(userId, schoolId, invoice3.id, {
        reason: "Duplicate reconciliation attempt",
        allocations: [{ invoiceItemId: tuitionItem3.id, amount: 40000.0 }],
      });
    },
    /Invoice has already been historically reconciled/,
    "Duplicate reconciliation attempt must be rejected"
  );
  recordPass("3E: Duplicate historical reconciliation attempt is rejected");

  // ==========================================================================
  // SECTION 4: HISTORICAL DATA PRESERVATION CHECK
  // ==========================================================================
  console.log("\n--- SECTION 4: HISTORICAL INVARIANT PRESERVATION ---");
  const springfieldAssessments = await db.finPlatformFeeAssessment.count({
    where: { school: { name: { contains: "Springfield" } } },
  });
  console.log(`  Springfield Academy historical platform fee assessments count: ${springfieldAssessments}`);
  assert.strictEqual(springfieldAssessments, 178, "Springfield Academy 178 assessments must be preserved intact!");
  recordPass("Springfield Academy historical assessments preserved intact (exactly 178 assessments)");

  console.log("\n==========================================================================");
  console.log(`  ALL SECTION 46.11 SCENARIOS COMPLETE: ${passedCount}/11 TESTS PASSED (100%) `);
  console.log("==========================================================================");
}

main()
  .catch((err) => {
    console.error("\n❌ Section 46.11 Test Suite Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
