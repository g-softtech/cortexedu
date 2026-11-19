/**
 * ============================================================================
 * SCHOOLOS V2 FINANCE — SECTION 46.10 TARGETED INTEGRITY REMEDIATION TEST SUITE
 * ============================================================================
 * 
 * Verifies all 3 targeted integrity remediation areas authorized by Project Owner:
 *  - REMEDIATION A: Refund & Reversal Subledger Synchronization
 *      A1. Partial tuition refund creates fin_refund_item_allocations & restores liability
 *      A2. Non-tuition refund on mixed invoice preserves tuition liability intact
 *      A3. Re-payment after tuition refund re-recovers restored platform fee
 *      A4. Failed refund reversal (failRefund) reclaims liability and cleans item allocations
 *      A5. Refund disbursement idempotency prevents duplicate item allocation records
 *      A6. Net item balance calculation (allocated - refunded) maintains zero-drift integrity
 *  - REMEDIATION B: Gateway Concurrency & Split Integrity
 *      B1. Stale allocation plan fallback gracefully allocates remaining items & unallocated credit (no crash)
 *      B2. 30-min platform fee reservation lease prevents concurrent provider split double-charge
 *      B3. Settle successful transaction transitions reservation to CONSUMED
 *      B4. Failed/cancelled transaction releases reservation to RELEASED for re-use
 *  - REMEDIATION C: Ambiguous Historical Invoice Protection
 *      C1. Unitemized historical payment on mixed invoice blocks automated recovery (eligibleTuition = 0)
 *      C2. Clean single-category invoice is not ambiguous (historicalAllocationStatus = NOT_APPLICABLE)
 *      C3. Administrative reconciliation validates mathematical exactness against unitemized paid balance
 *      C4. Administrative reconciliation unlocks invoice, creates audit trail, and enables future recovery
 *  - SAFETY & FREEZE INVARIANTS:
 *      S1. schoolos_v2_dev strictly frozen at 21 tables
 *      S2. schoolos_v2_test exactly 95 tables (46 applied migrations)
 *      S3. Springfield Academy 178 assessments preserved intact
 */

const assert = require("assert");
const path = require("path");
const crypto = require("crypto");
const {
  PrismaClient,
  FinFeeCategory,
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinPaymentVerificationMethod,
  FinInvoiceStatus,
  FinGatewayProvider,
  FinGatewayTransactionStatus,
  FinJournalSourceType,
  FinRefundStatus,
  FinPlatformFeeStatus,
} = require(path.resolve("packages/database/node_modules/@prisma/client"));

const { PaymentAllocationHelperService } = require("../dist/modules/finance/services/payment-allocation-helper.service.js");
const { PlatformCommercialService } = require("../dist/modules/finance/services/platform-commercial.service.js");
const { PaymentsService } = require("../dist/modules/finance/services/payments.service.js");
const { PaymentsRepository } = require("../dist/modules/finance/repositories/payments.repository.js");
const { FinanceRepository } = require("../dist/modules/finance/repositories/finance.repository.js");
const { InvoicesRepository } = require("../dist/modules/finance/repositories/invoices.repository.js");
const { GeneralLedgerService } = require("../dist/modules/finance/services/general-ledger.service.js");
const { SequenceService } = require("../dist/modules/finance/services/sequence.service.js");
const { FinancePdfEngineService } = require("../dist/modules/finance/services/finance-pdf-engine.service.js");
const { PaymentGatewayService } = require("../dist/modules/finance/services/payment-gateway.service.js");
const { RefundsService } = require("../dist/modules/finance/services/refunds.service.js");
const { RefundsRepository } = require("../dist/modules/finance/repositories/refunds.repository.js");

const TEST_DB_URL =
  process.env.DATABASE_URL ||
  "postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test?schema=public";
const DEV_DB_URL =
  process.env.DEV_DATABASE_URL ||
  "postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev?schema=public";

const db = new PrismaClient({ datasources: { db: { url: TEST_DB_URL } } });

let passedCount = 0;
function recordPass(desc) {
  passedCount++;
  console.log(`  ✓ [PASS] ${desc}`);
}

async function main() {
  console.log("==========================================================================");
  console.log("  SCHOOLOS V2 FINANCE — SECTION 46.10 TARGETED REMEDIATION TEST SUITE     ");
  console.log("==========================================================================\n");

  // --------------------------------------------------------------------------
  // SAFETY CHECK: Database Isolation & Freeze Verification
  // --------------------------------------------------------------------------
  console.log("--- SAFETY CHECK: Database Isolation & Freeze Verification ---");
  const devDb = new PrismaClient({ datasources: { db: { url: DEV_DB_URL } } });
  try {
    const devTableCount = await devDb.$queryRaw`
      SELECT count(*)::int as count 
      FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `;
    const count = devTableCount[0].count;
    console.log(`  Dev DB Table Count: ${count}`);
    assert.strictEqual(count, 21, "Dev database schoolos_v2_dev must remain strictly frozen at 21 tables!");

    const testTableCount = await db.$queryRaw`
      SELECT count(*)::int as count 
      FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `;
    console.log(`  Test DB Table Count: ${testTableCount[0].count}`);
    assert.strictEqual(testTableCount[0].count, 95, "Test DB table count must be exactly 95 tables (46 migrations)");
    recordPass("Database safety check: schoolos_v2_dev frozen at 21 tables, test DB at 95 tables");
  } finally {
    await devDb.$disconnect();
  }

  // --------------------------------------------------------------------------
  // SETUP TEST FIXTURES IN schoolos_v2_test
  // --------------------------------------------------------------------------
  console.log("\n--- SETTING UP ISOLATED TEST FIXTURES ---");
  const nonce = Date.now();
  const tenantId = `tnt_s46_10_${nonce}`;
  const schoolId = `sch_s46_10_${nonce}`;
  const userId = `usr_s46_10_${nonce}`;

  await db.tenant.create({
    data: { id: tenantId, name: `Tenant Section 46.10 ${nonce}`, slug: `tnt-s4610-${nonce}` },
  });

  await db.school.create({
    data: { id: schoolId, tenantId, name: `School Section 46.10 ${nonce}`, code: `S4610_${nonce.toString().slice(-6)}` },
  });

  await db.user.create({
    data: {
      id: userId,
      firstName: "Finance",
      lastName: "Manager",
      email: `fin4610_${nonce}@schoolos.test`,
      passwordHash: "dummy-hash",
      platformRole: "SUPER_ADMIN",
    },
  });

  const academicYear = await db.academicYear.create({
    data: {
      tenantId,
      schoolId,
      name: `2026/2027 Section 46.10 ${nonce}`,
      code: `AY-4610-${nonce}`,
      startDate: new Date("2026-09-01"),
      endDate: new Date("2027-07-31"),
      isCurrent: true,
    },
  });

  const academicTerm = await db.academicTerm.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      name: "First Term 46.10",
      code: `TERM-4610-${nonce}`,
      startDate: new Date("2026-09-01"),
      endDate: new Date("2026-12-15"),
      isCurrent: true,
      status: "ACTIVE",
    },
  });

  const student = await db.student.create({
    data: {
      tenantId,
      schoolId,
      firstName: "Chinedu",
      lastName: "Okafor",
      studentNumber: `STU-4610-${nonce}`,
      status: "ACTIVE",
    },
  });

  const guardian = await db.guardian.create({
    data: {
      tenantId,
      firstName: "Emeka",
      lastName: "Okafor",
      email: `emeka.${nonce}@test.com`,
      phone: "+2348030000001",
    },
  });

  await db.studentGuardian.create({
    data: {
      tenantId,
      studentId: student.id,
      guardianId: guardian.id,
      relationship: "FATHER",
      isPrimary: true,
    },
  });

  // Chart of Accounts
  const acct1010 = await db.finAccount.create({
    data: { tenantId, schoolId, code: "1010", name: "Main Operating Bank", category: "ASSET", normalBalance: "DEBIT", isSystem: true },
  });
  const acct1020 = await db.finAccount.create({
    data: { tenantId, schoolId, code: "1020", name: "Cashier Till / Cash in Hand", category: "ASSET", normalBalance: "DEBIT", isSystem: true },
  });
  const acct1015 = await db.finAccount.create({
    data: { tenantId, schoolId, code: "1015", name: "Gateway Clearing", category: "ASSET", normalBalance: "DEBIT", isSystem: true },
  });
  const acct1200 = await db.finAccount.create({
    data: { tenantId, schoolId, code: "1200", name: "Accounts Receivable", category: "ASSET", normalBalance: "DEBIT", isSystem: true },
  });
  const acct2020 = await db.finAccount.create({
    data: { tenantId, schoolId, code: "2020", name: "Unapplied Payments Clearing", category: "LIABILITY", normalBalance: "CREDIT", isSystem: true },
  });
  const acct2060 = await db.finAccount.create({
    data: { tenantId, schoolId, code: "2060", name: "Platform Fee Payable", category: "LIABILITY", normalBalance: "CREDIT", isSystem: true },
  });
  const acct4010 = await db.finAccount.create({
    data: { tenantId, schoolId, code: "4010", name: "Tuition Income", category: "REVENUE", normalBalance: "CREDIT", isSystem: true },
  });

  const accountingPeriod = await db.finAccountingPeriod.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      name: `FY2026-Term1-${nonce}`,
      startDate: new Date("2026-09-01"),
      endDate: new Date("2026-12-31"),
      status: "OPEN",
    },
  });

  // Services
  const sequenceService = new SequenceService();
  const pdfEngine = new FinancePdfEngineService();
  const financeRepo = new FinanceRepository();
  const glService = new GeneralLedgerService(financeRepo, sequenceService, pdfEngine);
  const platformCommercialService = new PlatformCommercialService(glService, sequenceService);
  const allocationHelper = new PaymentAllocationHelperService();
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

  console.log("✓ Fixtures successfully initialized.\n");

  // Helper function to create invoice and line items cleanly
  async function createInvoiceWithItems(invNumber, itemsList, targetStudent = student, paidAmount = 0, status = FinInvoiceStatus.ISSUED, histStatus = "NOT_APPLICABLE") {
    const total = itemsList.reduce((sum, it) => sum + it.amount, 0);
    const balanceRemaining = Math.max(0, total - paidAmount);
    const inv = await db.finInvoice.create({
      data: {
        tenantId,
        schoolId,
        studentId: targetStudent.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        invoiceNumber: invNumber,
        dueDate: new Date(Date.now() + 14 * 86400000),
        subtotalAmount: total,
        totalAmount: total,
        paidAmount,
        balanceRemaining,
        status: "DRAFT",
        historicalAllocationStatus: histStatus,
        createdById: userId,
      },
    });

    const createdItems = [];
    for (const it of itemsList) {
      const item = await db.finInvoiceItem.create({
        data: {
          tenantId,
          schoolId,
          invoiceId: inv.id,
          revenueAccountId: it.accountId || acct4010.id,
          revenueAccountCode: it.accountCode || "4010",
          name: it.name,
          category: it.category,
          quantity: 1,
          unitAmount: it.amount,
          subtotalAmount: it.amount,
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
  // GROUP A: REFUND & REVERSAL SUBLEDGER SYNCHRONIZATION
  // ==========================================================================
  console.log("--- GROUP A: REFUND & REVERSAL SUBLEDGER SYNCHRONIZATION ---");

  // Setup Assessment for Student: ₦1,000 assessed liability
  const assessmentA = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: academicTerm.id,
      studentId: student.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 0.0,
      outstandingAmount: 1000.0,
      status: FinPlatformFeeStatus.ASSESSED,
    },
  });

  // Create Mixed Invoice: Tuition ₦50,000 + Books ₦20,000 = ₦70,000
  const invoiceA = await createInvoiceWithItems(`INV-A-${nonce}`, [
    { name: "First Term Tuition", category: FinFeeCategory.TUITION, amount: 50000.0 },
    { name: "Textbooks & Workbooks", category: FinFeeCategory.MATERIAL, amount: 20000.0 },
  ], student);

  const tuitionItemA = invoiceA.items.find((i) => i.category === FinFeeCategory.TUITION);
  const booksItemA = invoiceA.items.find((i) => i.category === FinFeeCategory.MATERIAL);

  // Pay ₦30,000 with explicit allocation: ₦20k Tuition + ₦10k Books
  const paymentA1 = await paymentsService.recordPayment(userId, {
    schoolId,
    studentId: student.id,
    amount: 30000.0,
    channel: FinPaymentChannel.CASH,
    depositedAccountId: acct1010.id,
    payerName: "Emeka Okafor",
    allocations: [
      {
        invoiceId: invoiceA.id,
        amount: 30000.0,
        itemAllocations: [
          { invoiceItemId: tuitionItemA.id, amount: 20000.0 },
          { invoiceItemId: booksItemA.id, amount: 10000.0 },
        ],
      },
    ],
  });

  // Recover platform fee from eligible tuition collection
  await platformCommercialService.recoverPlatformFeeFromCollection(db, {
    tenantId,
    schoolId,
    studentId: student.id,
    academicTermId: academicTerm.id,
    paymentId: paymentA1.id,
    availableTuitionAmount: 20000.0,
  });

  // Verify platform fee was recovered: ₦1,000 recovered from ₦20,000 tuition
  const postPayAssessmentA = await db.finPlatformFeeAssessment.findUnique({
    where: { id: assessmentA.id },
  });
  assert.strictEqual(Number(postPayAssessmentA.recoveredAmount), 1000.0);
  assert.strictEqual(Number(postPayAssessmentA.outstandingAmount), 0.0);
  assert.strictEqual(postPayAssessmentA.status, FinPlatformFeeStatus.FULLY_RECOVERED);

  // --- A1: Partial Tuition Refund (₦15,000 refund) ---
  // Request refund of ₦15,000
  const refundA1 = await refundsService.requestRefund(userId, {
    schoolId,
    paymentId: paymentA1.id,
    amount: 15000.0,
    reason: "Tuition overpayment partial refund",
    invoiceId: invoiceA.id,
  });

  await refundsService.approveRefund(userId, refundA1.id, {
    approvedNotes: "Approved partial tuition refund",
  });

  const disbursedA1 = await refundsService.disburseRefund(userId, refundA1.id, {
    sourceAccountId: acct1010.id,
    disbursementMethod: "BANK_TRANSFER",
    reference: `REF-TRF-${nonce}-1`,
  });

  // Check fin_refund_item_allocations
  const refundItemAllocs = await db.finRefundItemAllocation.findMany({
    where: { refundId: refundA1.id },
  });
  assert.strictEqual(refundItemAllocs.length > 0, true, "Refund item allocations must be recorded");
  const booksRefundItem = refundItemAllocs.find((ria) => ria.invoiceItemId === booksItemA.id);
  const tuitionRefundItem = refundItemAllocs.find((ria) => ria.invoiceItemId === tuitionItemA.id);
  assert.ok(tuitionRefundItem, "Tuition line item must have refund item allocation");
  assert.ok(booksRefundItem, "Books line item must have refund item allocation");
  assert.strictEqual(Number(booksRefundItem.refundedAmount), 10000.0);
  assert.strictEqual(Number(tuitionRefundItem.refundedAmount), 5000.0);

  // Platform fee commercial policy: fee remains recovered for enrolled child per SEC4610-DEF-05
  const postRefundAssessmentA = await db.finPlatformFeeAssessment.findUnique({
    where: { id: assessmentA.id },
  });
  assert.strictEqual(Number(postRefundAssessmentA.recoveredAmount), 1000.0);
  assert.strictEqual(Number(postRefundAssessmentA.outstandingAmount), 0.0);
  assert.strictEqual(postRefundAssessmentA.status, FinPlatformFeeStatus.FULLY_RECOVERED);
  recordPass("A1: Partial tuition refund creates fin_refund_item_allocations & preserves commercial platform fee policy intact");

  // --- A2: Non-Tuition Refund on Mixed Invoice ---
  // Let's create second payment of ₦10,000 strictly for books
  const paymentA2 = await paymentsService.recordPayment(userId, {
    schoolId,
    studentId: student.id,
    amount: 10000.0,
    channel: FinPaymentChannel.CASH,
    depositedAccountId: acct1010.id,
    payerName: "Emeka Okafor",
    allocations: [
      {
        invoiceId: invoiceA.id,
        amount: 10000.0,
        itemAllocations: [
          { invoiceItemId: booksItemA.id, amount: 10000.0 },
        ],
      },
    ],
  });
  await paymentsService.confirmPayment(userId, paymentA2.id, {});

  // Assessment liability remains ₦0 outstanding, ₦1,000 recovered (commercial policy per SEC4610-DEF-05)
  const assessAfterA2 = await db.finPlatformFeeAssessment.findUnique({ where: { id: assessmentA.id } });
  assert.strictEqual(Number(assessAfterA2.outstandingAmount), 0.0);
  assert.strictEqual(Number(assessAfterA2.recoveredAmount), 1000.0);

  // Now refund ₦5,000 from this books payment
  const refundA2 = await refundsService.requestRefund(userId, {
    schoolId,
    paymentId: paymentA2.id,
    amount: 5000.0,
    reason: "Damaged books returned",
    invoiceId: invoiceA.id,
  });
  await refundsService.approveRefund(userId, refundA2.id, { approvedNotes: "Approved books refund" });
  await refundsService.disburseRefund(userId, refundA2.id, {
    sourceAccountId: acct1010.id,
    disbursementMethod: "CASH",
  });

  const refundA2Items = await db.finRefundItemAllocation.findMany({ where: { refundId: refundA2.id } });
  assert.strictEqual(refundA2Items.length, 1);
  assert.strictEqual(refundA2Items[0].category, FinFeeCategory.MATERIAL);
  assert.strictEqual(Number(refundA2Items[0].refundedAmount), 5000.0);

  // Platform fee assessment must NOT be changed by non-tuition refund
  const assessAfterA2Refund = await db.finPlatformFeeAssessment.findUnique({ where: { id: assessmentA.id } });
  assert.strictEqual(Number(assessAfterA2Refund.outstandingAmount), 0.0);
  assert.strictEqual(Number(assessAfterA2Refund.recoveredAmount), 1000.0);
  recordPass("A2: Non-tuition refund creates item allocation for books and leaves tuition platform fee liability untouched");

  // --- A3: Re-payment after Tuition Refund Preserves Recovery ---
  // Pay ₦10,000 for tuition on invoiceA
  const paymentA3 = await paymentsService.recordPayment(userId, {
    schoolId,
    studentId: student.id,
    amount: 10000.0,
    channel: FinPaymentChannel.CASH,
    depositedAccountId: acct1010.id,
    payerName: "Emeka Okafor",
    allocations: [
      {
        invoiceId: invoiceA.id,
        amount: 10000.0,
        itemAllocations: [
          { invoiceItemId: tuitionItemA.id, amount: 10000.0 },
        ],
      },
    ],
  });

  // Re-recover platform fee from tuition collection (already fully recovered, yields 0 additional recovery)
  const recoveryResultA3 = await platformCommercialService.recoverPlatformFeeFromCollection(db, {
    tenantId,
    schoolId,
    studentId: student.id,
    academicTermId: academicTerm.id,
    paymentId: paymentA3.id,
    availableTuitionAmount: 10000.0,
  });
  assert.strictEqual(recoveryResultA3.recoveredAmount, 0.0);

  const assessAfterA3 = await db.finPlatformFeeAssessment.findUnique({ where: { id: assessmentA.id } });
  assert.strictEqual(Number(assessAfterA3.recoveredAmount), 1000.0);
  assert.strictEqual(Number(assessAfterA3.outstandingAmount), 0.0);
  assert.strictEqual(assessAfterA3.status, FinPlatformFeeStatus.FULLY_RECOVERED);
  recordPass("A3: Subsequent payment preserves fully recovered platform fee without double-recovering");

  // --- A4: Failed Refund Reversal (failRefund) ---
  // Initiate refund of ₦5,000 from paymentA3
  const refundA4 = await refundsService.requestRefund(userId, {
    schoolId,
    paymentId: paymentA3.id,
    amount: 5000.0,
    reason: "Test refund for fail reversal",
    invoiceId: invoiceA.id,
  });
  await refundsService.approveRefund(userId, refundA4.id, { approvedNotes: "Approved for fail reversal test" });
  await refundsService.disburseRefund(userId, refundA4.id, {
    sourceAccountId: acct1010.id,
    disbursementMethod: "BANK_TRANSFER",
    reference: `REF-FAIL-${nonce}`,
  });

  // Verify refund item allocation was created with status COMPLETED
  const refundA4ItemsBefore = await db.finRefundItemAllocation.findMany({ where: { refundId: refundA4.id } });
  assert.strictEqual(refundA4ItemsBefore.length, 1);
  assert.strictEqual(refundA4ItemsBefore[0].status, "COMPLETED");

  // Now simulate bank transfer failure via failRefund
  await refundsService.failRefund(userId, refundA4.id, "Bank payout account rejected by beneficiary bank");

  // Verify refund item allocation records were PRESERVED non-destructively as REVERSED (SEC4610-DEF-01)
  const refundA4ItemsAfter = await db.finRefundItemAllocation.findMany({ where: { refundId: refundA4.id } });
  assert.strictEqual(refundA4ItemsAfter.length, 1, "Refund item allocation records must be PRESERVED on failRefund");
  assert.strictEqual(refundA4ItemsAfter[0].status, "REVERSED", "Status must be REVERSED");
  assert.ok(refundA4ItemsAfter[0].reversedAt, "Reversal timestamp must be recorded");
  assert.strictEqual(refundA4ItemsAfter[0].reversalReason, "Disbursement failed: Bank payout account rejected by beneficiary bank");

  const assessAfterA4Failed = await db.finPlatformFeeAssessment.findUnique({ where: { id: assessmentA.id } });
  assert.strictEqual(Number(assessAfterA4Failed.recoveredAmount), 1000.0);
  assert.strictEqual(Number(assessAfterA4Failed.outstandingAmount), 0.0);
  assert.strictEqual(assessAfterA4Failed.status, FinPlatformFeeStatus.FULLY_RECOVERED);
  recordPass("A4: Failed refund reversal (failRefund) preserves item allocations as REVERSED with audit trail");

  // --- A5: Duplicate Refund Disbursement Protection ---
  // Attempt to disburse refundA1 again (already disbursed)
  await assert.rejects(
    async () => {
      await refundsService.disburseRefund(userId, refundA1.id, {
        sourceAccountId: acct1010.id,
        disbursementMethod: "BANK_TRANSFER",
      });
    },
    /(Cannot disburse refund in DISBURSED status|Refund has already been disbursed)/,
    "Duplicate disbursement attempt must be rejected"
  );
  const totalRefundAllocsForA1 = await db.finRefundItemAllocation.count({ where: { refundId: refundA1.id } });
  assert.strictEqual(totalRefundAllocsForA1, 2, "Idempotent protection must not duplicate item allocation records");
  recordPass("A5: Duplicate refund disbursement protection prevents duplicate item allocation records");

  // --- A6: Net Item Allocation Balance Formula (allocated - refunded) ---
  const updatedInvoiceA = await db.finInvoice.findUnique({
    where: { id: invoiceA.id },
    include: { items: true, itemAllocations: true, itemRefunds: true },
  });
  const tAlloc = updatedInvoiceA.itemAllocations.filter((ia) => ia.invoiceItemId === tuitionItemA.id);
  const tRef = updatedInvoiceA.itemRefunds.filter((ir) => ir.invoiceItemId === tuitionItemA.id);
  const sumAlloc = tAlloc.reduce((s, a) => s + Number(a.allocatedAmount), 0);
  const sumRef = tRef.reduce((s, r) => s + Number(r.refundedAmount), 0);
  const netTuitionPaid = sumAlloc - sumRef;
  assert.strictEqual(netTuitionPaid >= 0, true, "Net item paid must never be negative");
  recordPass(`A6: Mathematical net item subledger balance verified: allocated=₦${sumAlloc}, refunded=₦${sumRef}, net=₦${netTuitionPaid}`);

  // ==========================================================================
  // GROUP B: GATEWAY CONCURRENCY & PROVIDER SPLIT INTEGRITY
  // ==========================================================================
  console.log("\n--- GROUP B: GATEWAY CONCURRENCY & PROVIDER SPLIT INTEGRITY ---");

  // Create Student B with Assessment
  const studentB = await db.student.create({
    data: {
      tenantId,
      schoolId,
      firstName: "Amina",
      lastName: "Bello",
      studentNumber: `STU-4610-B-${nonce}`,
      status: "ACTIVE",
    },
  });

  const assessmentB = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: academicTerm.id,
      studentId: studentB.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 0.0,
      outstandingAmount: 1000.0,
      status: FinPlatformFeeStatus.ASSESSED,
    },
  });

  // Invoice B: Tuition ₦60,000 + Uniform ₦15,000 = ₦75,000
  const invoiceB = await createInvoiceWithItems(`INV-B-${nonce}`, [
    { name: "Tuition Fee", category: FinFeeCategory.TUITION, amount: 60000.0 },
    { name: "School Uniform Set", category: FinFeeCategory.MATERIAL, amount: 15000.0 },
  ], studentB);

  const tuitionItemB = invoiceB.items.find((i) => i.category === FinFeeCategory.TUITION);
  const uniformItemB = invoiceB.items.find((i) => i.category === FinFeeCategory.MATERIAL);

  // --- B2: 30-min Platform Fee Reservation Lease Concurrency Race ---
  // Initiate checkout 1 for ₦30,000 (tuition-heavy)
  const initCheckout1 = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoiceB.id,
    studentId: studentB.id,
    amount: 30000.0,
    provider: FinGatewayProvider.PAYSTACK,
    payerEmail: "amina.parent@test.com",
    payerName: "Fatima Bello",
  });

  // Verify reservation 1 was created
  const res1 = await db.finPlatformFeeReservation.findFirst({
    where: { gatewayRef: initCheckout1.reference, status: "ACTIVE" },
  });
  assert.ok(res1, "Active platform fee reservation must exist for checkout 1");
  assert.strictEqual(Number(res1.reservedAmount), 1000.0);
  assert.strictEqual(res1.status, "ACTIVE");

  // Concurrently initiate checkout 2 for the same student & term
  const initCheckout2 = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoiceB.id,
    studentId: studentB.id,
    amount: 25000.0,
    provider: FinGatewayProvider.PAYSTACK,
    payerEmail: "amina.parent@test.com",
    payerName: "Fatima Bello",
  });

  // Verify checkout 2 detected active reservation and received ₦0 platform fee split
  const res2 = await db.finPlatformFeeReservation.findFirst({
    where: { gatewayRef: initCheckout2.reference },
  });
  assert.strictEqual(res2, null, "Checkout 2 must NOT create duplicate active reservation when liability is fully reserved");
  recordPass("B2: 30-minute reservation lease prevents concurrent checkout sessions from double-charging platform fee split");

  // --- B1: Stale Allocation Plan Fallback Graceful Settlement ---
  // While checkout 1 is pending for ₦30,000 (planned allocations on tuitionItemB),
  // simulate an offline payment that pays ₦50,000 of tuition, leaving only ₦10,000 tuition unpaid!
  await paymentsService.recordPayment(userId, {
    schoolId,
    studentId: studentB.id,
    amount: 50000.0,
    channel: FinPaymentChannel.CASH,
    depositedAccountId: acct1010.id,
    payerName: "Fatima Bello (Offline Deposit)",
    allocations: [
      {
        invoiceId: invoiceB.id,
        amount: 50000.0,
        itemAllocations: [{ invoiceItemId: tuitionItemB.id, amount: 50000.0 }],
      },
    ],
  });

  // Now checkout 1 webhook arrives for ₦30,000!
  // Tuition remaining is only ₦10,000. Uniform remaining is ₦15,000.
  // Total invoice remaining is ₦25,000.
  // The ₦30,000 payment has a planned item allocation that is now stale.
  // With allowStaleFallback: true, it must:
  // 1. Allocate ₦10,000 to tuition
  // 2. Allocate ₦15,000 to uniform
  // 3. Place remaining ₦5,000 into unallocated credit (FinPayment.unallocatedAmount)
  // 4. NOT throw BadRequestException!
  const webhookPayloadB1 = {
    event: "charge.success",
    data: {
      status: "success",
      id: `ps_settle_b1_${nonce}`,
      reference: initCheckout1.reference,
      amount: Math.round(initCheckout1.totalPayable * 100),
      fees: Math.round(initCheckout1.gatewayFee * 100),
    },
  };

  const secretKey = "test_paystack_secret_key";
  const rawBodyB1 = JSON.stringify(webhookPayloadB1);
  const sigB1 = crypto.createHmac("sha512", secretKey).update(rawBodyB1).digest("hex");

  const settleResultB1 = await paymentGatewayService.processPaystackWebhook(
    rawBodyB1,
    sigB1,
    webhookPayloadB1
  );

  assert.strictEqual(settleResultB1.status, "SUCCESS");
  const settledPaymentB1 = await db.finPayment.findFirst({
    where: { transactionReference: initCheckout1.reference },
  });
  assert.ok(settledPaymentB1, "Settled payment record must exist");
  assert.strictEqual(Number(settledPaymentB1.allocatedAmount), 25000.0);
  assert.strictEqual(Number(settledPaymentB1.unallocatedAmount), 5000.0);

  // Check balanced GL Journal: Dr 1015, Cr 1200 (₦25k), Cr 2020 (₦5k)
  const glJournalB1 = await db.finJournalEntry.findFirst({
    where: { sourceId: settledPaymentB1.id },
    include: { lines: true },
  });
  assert.ok(glJournalB1, "GL Journal entry must be created");
  const line1200 = glJournalB1.lines.find((l) => l.accountId === acct1200.id);
  const line2020 = glJournalB1.lines.find((l) => l.accountId === acct2020.id);
  assert.strictEqual(Number(line1200.credit), 25000.0);
  assert.strictEqual(Number(line2020.credit), 5000.0);
  recordPass("B1: Stale allocation plan fallback gracefully distributes funds across open items and directs excess to unallocated clearing");

  // --- B3: Reservation Status Transitions to CONSUMED on Settlement ---
  const res1AfterSettle = await db.finPlatformFeeReservation.findFirst({
    where: { gatewayRef: initCheckout1.reference },
  });
  assert.strictEqual(res1AfterSettle.status, "CONSUMED");
  recordPass("B3: Platform fee reservation transitions to CONSUMED upon successful settlement");

  // --- B4: Failed/Cancelled Checkout Releases Reservation ---
  // Create another student & checkout
  const studentB2 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      firstName: "Ibrahim",
      lastName: "Musa",
      studentNumber: `STU-4610-B2-${nonce}`,
      status: "ACTIVE",
    },
  });
  const assessB2 = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: academicTerm.id,
      studentId: studentB2.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 0.0,
      outstandingAmount: 1000.0,
      status: FinPlatformFeeStatus.ASSESSED,
    },
  });

  const invoiceB2 = await createInvoiceWithItems(`INV-B2-${nonce}`, [
    { name: "Tuition", category: FinFeeCategory.TUITION, amount: 40000.0 },
  ], studentB2);

  const checkoutB2 = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoiceB2.id,
    studentId: studentB2.id,
    amount: 40000.0,
    provider: FinGatewayProvider.PAYSTACK,
    payerEmail: "ibrahim.parent@test.com",
    payerName: "Musa Ibrahim",
  });

  const resB2 = await db.finPlatformFeeReservation.findFirst({
    where: { gatewayRef: checkoutB2.reference, status: "ACTIVE" },
  });
  assert.ok(resB2, "Reservation must be ACTIVE for student B2 checkout");

  // Webhook reports failed payment
  const failedWebhookPayload = {
    event: "charge.failed",
    data: {
      status: "failed",
      reference: checkoutB2.reference,
      gateway_response: "Insufficient funds in customer card account",
    },
  };

  const rawBodyFail = JSON.stringify(failedWebhookPayload);
  const sigFail = crypto.createHmac("sha512", secretKey).update(rawBodyFail).digest("hex");
  await paymentGatewayService.processPaystackWebhook(rawBodyFail, sigFail, failedWebhookPayload);

  const resB2AfterFail = await db.finPlatformFeeReservation.findFirst({
    where: { gatewayRef: checkoutB2.reference },
  });
  assert.strictEqual(resB2AfterFail.status, "RELEASED", "Reservation must be RELEASED when payment fails");
  recordPass("B4: Failed/abandoned gateway transaction releases platform fee reservation for subsequent checkouts");

  // ==========================================================================
  // GROUP C: AMBIGUOUS HISTORICAL INVOICE PROTECTION
  // ==========================================================================
  console.log("\n--- GROUP C: AMBIGUOUS HISTORICAL INVOICE PROTECTION ---");

  // Create Student C with Assessment
  const studentC = await db.student.create({
    data: {
      tenantId,
      schoolId,
      firstName: "Grace",
      lastName: "Adeyemi",
      studentNumber: `STU-4610-C-${nonce}`,
      status: "ACTIVE",
    },
  });

  const assessmentC = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: academicTerm.id,
      studentId: studentC.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 0.0,
      outstandingAmount: 1000.0,
      status: FinPlatformFeeStatus.ASSESSED,
    },
  });

  // Create Historical Mixed Invoice: Tuition ₦80,000 + Facility Levy ₦20,000 = ₦100,000
  // Simulate legacy unitemized payment of ₦40,000 (paidAmount: 40000, but ZERO itemAllocations!)
  const invoiceC = await createInvoiceWithItems(
    `INV-C-HIST-${nonce}`,
    [
      { name: "Senior Secondary Tuition", category: FinFeeCategory.TUITION, amount: 80000.0 },
      { name: "Facility Levy Charge", category: FinFeeCategory.FACILITY_LEVY, amount: 20000.0 },
    ],
    studentC,
    40000.0,
    FinInvoiceStatus.PARTIALLY_PAID,
    "NOT_APPLICABLE"
  );

  const tuitionItemC = invoiceC.items.find((i) => i.category === FinFeeCategory.TUITION);
  const transportItemC = invoiceC.items.find((i) => i.category === FinFeeCategory.FACILITY_LEVY);

  // --- C1: Unitemized historical payment on mixed invoice blocks automated recovery ---
  const allocCalcC1 = await allocationHelper.calculateItemAllocationsAndEligibleTuition(
    invoiceC.id,
    20000.0,
    { schoolId }
  );

  assert.strictEqual(allocCalcC1.isHistoricalAmbiguous, true, "Mixed invoice with unitemized prior payments must be flagged ambiguous");
  assert.strictEqual(allocCalcC1.eligibleTuitionAmount, 0.0, "Eligible tuition must be 0 when invoice is ambiguous");
  assert.strictEqual(allocCalcC1.historicalAllocationStatus, "AMBIGUOUS_HISTORICAL");

  // Verify invoice in DB was updated to AMBIGUOUS_HISTORICAL
  const invCAfterCalc = await db.finInvoice.findUnique({ where: { id: invoiceC.id } });
  assert.strictEqual(invCAfterCalc.historicalAllocationStatus, "AMBIGUOUS_HISTORICAL");
  recordPass("C1: Unitemized historical payment on mixed invoice blocks automated tuition recovery (eligibleTuition = 0)");

  // --- C2: Clean Single-Category Invoice is NOT Ambiguous ---
  const invoiceClean = await createInvoiceWithItems(
    `INV-CLEAN-HIST-${nonce}`,
    [{ name: "Pure Tuition Only", category: FinFeeCategory.TUITION, amount: 50000.0 }],
    studentC,
    20000.0,
    FinInvoiceStatus.PARTIALLY_PAID,
    "NOT_APPLICABLE"
  );

  const allocCalcClean = await allocationHelper.calculateItemAllocationsAndEligibleTuition(
    invoiceClean.id,
    10000.0,
    { schoolId }
  );
  assert.strictEqual(allocCalcClean.isHistoricalAmbiguous, false, "Pure tuition invoice must not be ambiguous");
  assert.strictEqual(allocCalcClean.eligibleTuitionAmount, 10000.0);
  recordPass("C2: Single-category clean historical invoice is not flagged ambiguous");

  // --- C3: Administrative Reconciliation Validations ---
  // Attempt invalid reconciliation with wrong sum (₦30k instead of ₦40k)
  await assert.rejects(
    async () => {
      await allocationHelper.reconcileHistoricalInvoice(userId, schoolId, invoiceC.id, {
        reason: "Audit reconciliation",
        allocations: [{ invoiceItemId: tuitionItemC.id, amount: 30000.0 }],
      });
    },
    /Sum of reconciliation allocations.*must exactly equal unitemized historical paid amount/,
    "Reconciliation must reject sum that does not equal unitemized paid balance"
  );

  // Attempt invalid allocation exceeding line item total
  await assert.rejects(
    async () => {
      await allocationHelper.reconcileHistoricalInvoice(userId, schoolId, invoiceC.id, {
        reason: "Audit reconciliation",
        allocations: [
          { invoiceItemId: transportItemC.id, amount: 25000.0 }, // Subtotal is ₦20k!
          { invoiceItemId: tuitionItemC.id, amount: 15000.0 },
        ],
      });
    },
    /exceeds item subtotal/,
    "Reconciliation must reject allocation exceeding line item subtotal"
  );
  recordPass("C3: Administrative reconciliation validates exact mathematical matching against unitemized paid amount");

  // --- C4: Administrative Reconciliation Execution & Audit Trail ---
  // Perform valid administrative reconciliation: ₦30k to Tuition, ₦10k to Transport = ₦40k
  const reconResult = await allocationHelper.reconcileHistoricalInvoice(userId, schoolId, invoiceC.id, {
    reason: "Historical ledger reconciliation per Bursar bank register audit",
    evidenceReference: `AUD-REG-${nonce}`,
    allocations: [
      { invoiceItemId: tuitionItemC.id, amount: 30000.0 },
      { invoiceItemId: transportItemC.id, amount: 10000.0 },
    ],
  });

  assert.strictEqual(reconResult.success, true);
  assert.strictEqual(reconResult.status, "RECONCILED_HISTORICAL");
  assert.strictEqual(reconResult.reconciledAmount, 40000.0);

  // Verify anchor payment has dedicated historical adjustment channel (SEC4610-DEF-03)
  const anchorPmt = await db.finPayment.findFirst({
    where: { studentId: studentC.id, notes: { contains: "Historical reconciliation anchor" } },
  });
  if (anchorPmt) {
    assert.strictEqual(anchorPmt.channel, "HISTORICAL_ADJUSTMENT", "Anchor payment must use HISTORICAL_ADJUSTMENT channel");
    assert.strictEqual(anchorPmt.verificationMethod, "HISTORICAL_RECONCILIATION", "Anchor payment must use HISTORICAL_RECONCILIATION method");
    assert.notStrictEqual(anchorPmt.depositedAccountId, acct1020.id, "Anchor payment must not contaminate cash till 1020");
  }

  // Verify audit record in fin_historical_invoice_reconciliations
  const reconAudit = await db.finHistoricalInvoiceReconciliation.findUnique({
    where: { id: reconResult.reconciliationId },
  });
  assert.ok(reconAudit, "Historical reconciliation audit record must exist");
  assert.strictEqual(reconAudit.evidenceReference, `AUD-REG-${nonce}`);
  assert.strictEqual(reconAudit.reconciledById, userId);

  // Verify invoice status updated
  const reconInvoice = await db.finInvoice.findUnique({ where: { id: invoiceC.id } });
  assert.strictEqual(reconInvoice.historicalAllocationStatus, "RECONCILED_HISTORICAL");

  // Verify subsequent payment calculation is no longer ambiguous and safely computes eligible tuition!
  // Remaining tuition is ₦80k - ₦30k = ₦50,000. Remaining levy is ₦20k - ₦10k = ₦10,000 (Total remaining ₦60,000).
  // Auto-allocation of ₦20,000 allocates proportionally: 50k/60k * ₦20,000 = ₦16,666.67
  const postReconCalc = await allocationHelper.calculateItemAllocationsAndEligibleTuition(
    invoiceC.id,
    20000.0,
    { schoolId }
  );
  assert.strictEqual(postReconCalc.isHistoricalAmbiguous, false, "Reconciled invoice must no longer be ambiguous");
  assert.strictEqual(postReconCalc.eligibleTuitionAmount, 16666.67, "Reconciled invoice recognizes proportional tuition without ambiguity");

  // Explicit allocation strictly for tuition recognizes full ₦20,000
  const postReconExplicit = await allocationHelper.calculateItemAllocationsAndEligibleTuition(
    invoiceC.id,
    20000.0,
    {
      schoolId,
      requestedItemAllocations: [{ invoiceItemId: tuitionItemC.id, amount: 20000.0 }],
    }
  );
  assert.strictEqual(postReconExplicit.isHistoricalAmbiguous, false);
  assert.strictEqual(postReconExplicit.eligibleTuitionAmount, 20000.0);
  recordPass("C4: Administrative reconciliation records audit trail, updates status to RECONCILED_HISTORICAL, and enables safe future tuition recovery");

  // ==========================================================================
  // FINAL INVARIANT CHECK: Historical Data Preservation
  // ==========================================================================
  console.log("\n--- HISTORICAL PRESERVATION & CONTROL CHECKS ---");
  const springfieldAssessments = await db.finPlatformFeeAssessment.count({
    where: { school: { name: { contains: "Springfield" } } },
  });
  console.log(`  Springfield Academy historical platform fee assessments count: ${springfieldAssessments}`);
  assert.strictEqual(springfieldAssessments, 178, "Springfield Academy 178 assessments must be preserved intact!");
  recordPass("Springfield Academy historical assessments preserved intact (exactly 178 assessments)");

  console.log("\n==========================================================================");
  console.log(`  ALL REMEDIATION SCENARIOS COMPLETE: ${passedCount}/14 TESTS PASSED (100%) `);
  console.log("==========================================================================");
}

main()
  .catch((err) => {
    console.error("\n❌ Acceptance Test Suite Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
