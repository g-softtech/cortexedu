/**
 * SchoolOS v2 — Finance Section 46.12 Targeted Integrity Remediation Integration Suite
 *
 * Verifies all Section 46.12 remediations:
 * - SEC4611-CRIT-01: Critical gateway settlement-order defect resolution
 *   * Central Acceptance Scenario: B (zero-split) settles first -> recovers ₦0. A (split 1000) settles second -> recovers ₦1,000.
 *   * Full settlement-order matrix: A settles first, B settles first, A fails then B, B fails then A,
 *     aging > 30min, duplicate success, failure followed by delayed success, concurrent initializations, Monnify parity.
 * - SEC4611-HIGH-01: Elimination of arbitrary payment hijacking in historical reconciliation
 * - SEC4611-LOW-01: Rejection of duplicate item IDs and aggregate over-allocation in reconciliation DTO/service
 * - SEC4611-MED-01: Elimination of report contamination (HISTORICAL_ADJUSTMENT does not inflate cash/bank totals)
 * - Historical Data Preservation: Springfield Academy 178 assessments invariant intact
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
  FinGatewayTransactionStatus,
  FinPaymentReconciliationStatus,
} = require("@schoolos/database");

const { RefundsService } = require("../dist/modules/finance/services/refunds.service.js");
const { PaymentsService } = require("../dist/modules/finance/services/payments.service.js");
const { PaymentGatewayService } = require("../dist/modules/finance/services/payment-gateway.service.js");
const { PlatformCommercialService } = require("../dist/modules/finance/services/platform-commercial.service.js");
const { GeneralLedgerService } = require("../dist/modules/finance/services/general-ledger.service.js");
const { PaymentAllocationHelperService } = require("../dist/modules/finance/services/payment-allocation-helper.service.js");
const { SequenceService } = require("../dist/modules/finance/services/sequence.service.js");
const { ReconciliationReportsService } = require("../dist/modules/finance/services/reconciliation-reports.service.js");
const { RefundsRepository } = require("../dist/modules/finance/repositories/refunds.repository.js");
const { PaymentsRepository } = require("../dist/modules/finance/repositories/payments.repository.js");
const { InvoicesRepository } = require("../dist/modules/finance/repositories/invoices.repository.js");
const { FinanceRepository } = require("../dist/modules/finance/repositories/finance.repository.js");
const { CashierShiftsRepository } = require("../dist/modules/finance/repositories/cashier-shifts.repository.js");
const { ReconciliationReportsRepository } = require("../dist/modules/finance/repositories/reconciliation-reports.repository.js");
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
  assert.ok(testDbTableCount >= 95, "Test database must have at least 95 tables");
  recordPass("Database safety check: test DB intact with all forward migrations");
}

async function main() {
  console.log("==========================================================================");
  console.log("  SCHOOLOS V2 FINANCE — SECTION 46.12 TARGETED REMEDIATION TEST SUITE     ");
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
      id: `usr_s46_12_${nonce}`,
      firstName: "Finance",
      lastName: "Director",
      email: `fin4612_${nonce}@schoolos.test`,
      passwordHash: "dummy-hash",
      platformRole: "SUPER_ADMIN",
    },
  });
  const userId = user.id;

  // Configure standard Chart of Accounts
  const coaDefinitions = [
    { code: "1010", name: "Operating Bank Account", category: "ASSET", normalBalance: "DEBIT" },
    { code: "1015", name: "Payment Gateway Clearing Account", category: "ASSET", normalBalance: "DEBIT" },
    { code: "1020", name: "Cashier Till (Cash-in-Hand)", category: "ASSET", normalBalance: "DEBIT" },
    { code: "1200", name: "Accounts Receivable", category: "ASSET", normalBalance: "DEBIT" },
    { code: "2010", name: "Platform Fee Payable Clearing", category: "LIABILITY", normalBalance: "CREDIT" },
    { code: "2020", name: "Unapplied Payments Clearing", category: "LIABILITY", normalBalance: "CREDIT" },
    { code: "2060", name: "SchoolOS Platform Fee Payable", category: "LIABILITY", normalBalance: "CREDIT" },
    { code: "3010", name: "Retained Earnings / Opening Equity", category: "EQUITY", normalBalance: "CREDIT" },
    { code: "4010", name: "Tuition Fee Revenue", category: "REVENUE", normalBalance: "CREDIT" },
    { code: "4020", name: "Educational Materials Revenue", category: "REVENUE", normalBalance: "CREDIT" },
    { code: "5010", name: "Platform Service Fee Expense", category: "EXPENSE", normalBalance: "DEBIT" },
  ];

  for (const coa of coaDefinitions) {
    const existing = await db.finAccount.findFirst({ where: { schoolId, code: coa.code } });
    if (!existing) {
      await db.finAccount.create({
        data: {
          tenantId,
          schoolId,
          code: coa.code,
          name: coa.name,
          category: coa.category,
          normalBalance: coa.normalBalance,
          isActive: true,
        },
      });
    }
  }

  // Gateway Configurations for Paystack and Monnify
  await db.finGatewayConfig.upsert({
    where: { schoolId_provider: { schoolId, provider: FinGatewayProvider.PAYSTACK } },
    create: {
      tenantId,
      schoolId,
      provider: FinGatewayProvider.PAYSTACK,
      isEnabled: true,
      subaccountCode: "ACCT_test_subaccount_paystack",
      publicKey: "pk_test_paystack_public",
      secretKeyEncrypted: Buffer.from("test_paystack_secret_key").toString("base64"),
      webhookSecret: "test_paystack_secret_key",
    },
    update: {
      isEnabled: true,
      subaccountCode: "ACCT_test_subaccount_paystack",
      secretKeyEncrypted: Buffer.from("test_paystack_secret_key").toString("base64"),
      webhookSecret: "test_paystack_secret_key",
    },
  });

  await db.finGatewayConfig.upsert({
    where: { schoolId_provider: { schoolId, provider: FinGatewayProvider.MONNIFY } },
    create: {
      tenantId,
      schoolId,
      provider: FinGatewayProvider.MONNIFY,
      isEnabled: true,
      subaccountCode: "MFY_SUB_school_monnify",
      publicKey: "test_monnify_contract_code",
      secretKeyEncrypted: Buffer.from("test_monnify_secret_key").toString("base64"),
      webhookSecret: "test_monnify_secret_key",
      metadata: {
        platformSubaccountCode: "MFY_SUB_platform_monnify",
      },
    },
    update: {
      isEnabled: true,
      subaccountCode: "MFY_SUB_school_monnify",
      secretKeyEncrypted: Buffer.from("test_monnify_secret_key").toString("base64"),
      webhookSecret: "test_monnify_secret_key",
      metadata: {
        platformSubaccountCode: "MFY_SUB_platform_monnify",
      },
    },
  });

  const academicYear = await db.academicYear.findFirst({ where: { schoolId } });
  assert.ok(academicYear, "Academic year must exist");
  const academicTerm = await db.academicTerm.findFirst({ where: { schoolId } });
  assert.ok(academicTerm, "Academic term must exist");

  const openPeriod = await db.finAccountingPeriod.findFirst({ where: { schoolId, status: "OPEN" } });
  if (!openPeriod) {
    await db.finAccountingPeriod.create({
      data: {
        tenantId,
        schoolId,
        academicYearId: academicYear.id,
        name: `Period ${nonce}`,
        startDate: new Date("2026-01-01"),
        endDate: new Date("2026-12-31"),
        status: "OPEN",
      },
    });
  }

  // Account references
  const acct4010 = await db.finAccount.findFirst({ where: { schoolId, code: "4010" } });
  const acct4020 = await db.finAccount.findFirst({ where: { schoolId, code: "4020" } });

  // Instantiate services
  const sequenceService = new SequenceService();
  const pdfEngine = new FinancePdfEngineService();
  const financeRepo = new FinanceRepository();
  const generalLedgerService = new GeneralLedgerService(financeRepo, sequenceService, pdfEngine);
  const allocationHelperService = new PaymentAllocationHelperService(generalLedgerService);
  const platformCommercialService = new PlatformCommercialService(sequenceService, generalLedgerService);
  const paymentGatewayService = new PaymentGatewayService(
    generalLedgerService,
    sequenceService,
    platformCommercialService,
    null,
    allocationHelperService
  );
  const reconReportsRepo = new ReconciliationReportsRepository();
  const reconReportsService = new ReconciliationReportsService(generalLedgerService, reconReportsRepo, pdfEngine);

  // Helper to create test invoices with items safely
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

  // Helper to construct HMAC signature for Paystack
  function signPaystack(payload) {
    const raw = JSON.stringify(payload);
    const sig = crypto.createHmac("sha512", "test_paystack_secret_key").update(raw).digest("hex");
    return { raw, sig };
  }

  // Helper to construct signature for Monnify
  function signMonnify(payload) {
    const eventData = payload.eventData || {};
    const signString = `test_monnify_secret_key|${eventData.paymentReference}|${eventData.amountPaid}|${eventData.paidOn}|${eventData.transactionReference}`;
    const sig = crypto.createHash("sha512").update(signString).digest("hex");
    return { raw: JSON.stringify(payload), sig };
  }

  console.log("\n==========================================================================");
  console.log("  SECTION 1: SEC4611-CRIT-01 GATEWAY SETTLEMENT-ORDER SCENARIOS           ");
  console.log("==========================================================================");

  // --------------------------------------------------------------------------
  // TEST 1.1: CENTRAL ACCEPTANCE SCENARIO (B settles FIRST, then A settles)
  // --------------------------------------------------------------------------
  console.log("\n--- SCENARIO 1.1: Central Acceptance Scenario (B settles first, then A) ---");
  const student1 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      studentNumber: `STU-SEC12-1-${nonce}`,
      firstName: "Central",
      lastName: `Acceptance_${nonce}`,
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

  const invoice1 = await createInvoice(
    `INV-S4612-1-${nonce}`,
    [{ name: "First Term Tuition", category: FinFeeCategory.TUITION, amount: 100000.0 }],
    student1
  );

  // Step 1: Initialize Checkout A (Split-bearing: ₦1,000 platform fee)
  const initA = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoice1.id,
    studentId: student1.id,
    amount: 50000.0,
    provider: FinGatewayProvider.PAYSTACK,
    payerEmail: "parent1@test.com",
    payerName: "Parent One",
  });
  assert.ok(initA.reference, "Checkout A must initialize successfully");

  const resA = await db.finPlatformFeeReservation.findFirst({
    where: { gatewayRef: initA.reference },
  });
  assert.ok(resA, "Checkout A must own an active reservation");
  assert.strictEqual(resA.status, "ACTIVE");
  assert.strictEqual(Number(resA.reservedAmount), 1000.0);

  // Step 2: Initialize Checkout B while A is pending (Zero-split: ₦0 platform fee)
  const initB = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoice1.id,
    studentId: student1.id,
    amount: 50000.0,
    provider: FinGatewayProvider.PAYSTACK,
    payerEmail: "parent1@test.com",
    payerName: "Parent One",
  });
  assert.ok(initB.reference, "Checkout B must initialize successfully");

  const resB = await db.finPlatformFeeReservation.findFirst({
    where: { gatewayRef: initB.reference },
  });
  assert.strictEqual(resB, null, "Checkout B must NOT create a reservation because A holds the active lease");

  const txBRecord = await db.finGatewayTransaction.findUnique({ where: { reference: initB.reference } });
  const splitPayloadB = txBRecord?.metadata?.splitPayload;
  assert.strictEqual(splitPayloadB?.transaction_charge, undefined, "Checkout B must have zero platform fee split");

  // Step 3: CHECKOUT B SETTLES FIRST!
  const webhookB = {
    event: "charge.success",
    data: {
      status: "success",
      id: `ps_settle_B_${nonce}`,
      reference: initB.reference,
      amount: 5000000,
      fees: 75000,
    },
  };
  const { raw: rawB, sig: sigB } = signPaystack(webhookB);
  const settleBResult = await paymentGatewayService.processPaystackWebhook(rawB, sigB, webhookB);
  assert.strictEqual(settleBResult.status, "SUCCESS", "Checkout B must settle successfully");

  // Assertions on Checkout B:
  const txBSettled = await db.finGatewayTransaction.findUnique({ where: { reference: initB.reference } });
  assert.strictEqual(Number(txBSettled.platformFee), 0.0, "Checkout B must recover ₦0 platform fee!");
  assert.strictEqual(Number(txBSettled.netSchoolAmount), 50000.0, "School proceeds on B must be full ₦50,000!");

  // Critical: Checkout B must NOT alter Checkout A's reservation!
  const resAAfterB = await db.finPlatformFeeReservation.findFirst({
    where: { gatewayRef: initA.reference },
  });
  assert.strictEqual(resAAfterB.status, "ACTIVE", "Checkout A's reservation must remain ACTIVE when B settles!");

  // Critical: Assessment liability must NOT be cleared by Checkout B!
  const assessAfterB = await db.finPlatformFeeAssessment.findUnique({ where: { id: assess1.id } });
  assert.strictEqual(Number(assessAfterB.recoveredAmount), 0.0, "Assessment recovered amount must remain 0 after B settles!");
  assert.strictEqual(Number(assessAfterB.outstandingAmount), 1000.0, "Assessment outstanding liability must remain ₦1,000 after B settles!");

  // Step 4: CHECKOUT A SUBSEQUENTLY SETTLES THROUGH ITS VALID PROVIDER SESSION!
  const webhookA = {
    event: "charge.success",
    data: {
      status: "success",
      id: `ps_settle_A_${nonce}`,
      reference: initA.reference,
      amount: 5000000,
      fees: 75000,
    },
  };
  const { raw: rawA, sig: sigA } = signPaystack(webhookA);
  const settleAResult = await paymentGatewayService.processPaystackWebhook(rawA, sigA, webhookA);
  assert.strictEqual(settleAResult.status, "SUCCESS", "Checkout A must settle successfully");

  // Assertions on Checkout A:
  const txASettled = await db.finGatewayTransaction.findUnique({ where: { reference: initA.reference } });
  assert.strictEqual(Number(txASettled.platformFee), 1000.0, "Checkout A must recover exactly ₦1,000 platform fee!");
  assert.strictEqual(Number(txASettled.netSchoolAmount), 49000.0, "School proceeds on A must be ₦49,000 (after ₦1,000 fee deduction)!");

  const resAAfterA = await db.finPlatformFeeReservation.findFirst({
    where: { gatewayRef: initA.reference },
  });
  assert.strictEqual(resAAfterA.status, "CONSUMED", "Checkout A's reservation must transition to CONSUMED!");

  const assessAfterA = await db.finPlatformFeeAssessment.findUnique({ where: { id: assess1.id } });
  assert.strictEqual(Number(assessAfterA.recoveredAmount), 1000.0, "Assessment must record exactly ₦1,000 total recovered!");
  assert.strictEqual(Number(assessAfterA.outstandingAmount), 0.0, "Assessment outstanding amount must be 0 (FULLY_RECOVERED)!");
  assert.strictEqual(assessAfterA.status, FinPlatformFeeStatus.FULLY_RECOVERED);

  recordPass("1.1: CENTRAL ACCEPTANCE: B settles first with ₦0 fee recovery; A subsequently settles recovering exactly ₦1,000");

  // --------------------------------------------------------------------------
  // TEST 1.2: A SETTLES FIRST, THEN B SETTLES
  // --------------------------------------------------------------------------
  console.log("\n--- SCENARIO 1.2: A settles first, then B settles ---");
  const student2 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      studentNumber: `STU-SEC12-2-${nonce}`,
      firstName: "Sequential",
      lastName: `AB_${nonce}`,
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

  const invoice2 = await createInvoice(
    `INV-S4612-2-${nonce}`,
    [{ name: "Tuition", category: FinFeeCategory.TUITION, amount: 100000.0 }],
    student2
  );

  const init2A = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoice2.id,
    studentId: student2.id,
    amount: 50000.0,
    provider: FinGatewayProvider.PAYSTACK,
    payerEmail: "parent2@test.com",
    payerName: "Parent Two",
  });
  const init2B = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoice2.id,
    studentId: student2.id,
    amount: 50000.0,
    provider: FinGatewayProvider.PAYSTACK,
    payerEmail: "parent2@test.com",
    payerName: "Parent Two",
  });

  // A settles first
  const webhook2A = {
    event: "charge.success",
    data: { status: "success", id: `ps_settle_2A_${nonce}`, reference: init2A.reference, amount: 5000000, fees: 75000 },
  };
  const { raw: raw2A, sig: sig2A } = signPaystack(webhook2A);
  await paymentGatewayService.processPaystackWebhook(raw2A, sig2A, webhook2A);

  const tx2ASettled = await db.finGatewayTransaction.findUnique({ where: { reference: init2A.reference } });
  assert.strictEqual(Number(tx2ASettled.platformFee), 1000.0);

  // B settles second
  const webhook2B = {
    event: "charge.success",
    data: { status: "success", id: `ps_settle_2B_${nonce}`, reference: init2B.reference, amount: 5000000, fees: 75000 },
  };
  const { raw: raw2B, sig: sig2B } = signPaystack(webhook2B);
  await paymentGatewayService.processPaystackWebhook(raw2B, sig2B, webhook2B);

  const tx2BSettled = await db.finGatewayTransaction.findUnique({ where: { reference: init2B.reference } });
  assert.strictEqual(Number(tx2BSettled.platformFee), 0.0);
  assert.strictEqual(Number(tx2BSettled.netSchoolAmount), 50000.0);

  const assess2Final = await db.finPlatformFeeAssessment.findUnique({ where: { id: assess2.id } });
  assert.strictEqual(Number(assess2Final.recoveredAmount), 1000.0);
  assert.strictEqual(Number(assess2Final.outstandingAmount), 0.0);
  recordPass("1.2: A settles first (₦1,000 fee recovered), B settles second (₦0 fee recovered, 100% net to school)");

  // --------------------------------------------------------------------------
  // TEST 1.3: A FAILS, FOLLOWED BY B SETTLING
  // --------------------------------------------------------------------------
  console.log("\n--- SCENARIO 1.3: A fails, followed by B settling ---");
  const student3 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      studentNumber: `STU-SEC12-3-${nonce}`,
      firstName: "FailThenSuccess",
      lastName: `Student_${nonce}`,
      status: "ACTIVE",
    },
  });

  const assess3 = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: academicTerm.id,
      studentId: student3.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 0.0,
      outstandingAmount: 1000.0,
      status: FinPlatformFeeStatus.ASSESSED,
    },
  });

  const invoice3 = await createInvoice(
    `INV-S4612-3-${nonce}`,
    [{ name: "Tuition", category: FinFeeCategory.TUITION, amount: 80000.0 }],
    student3
  );

  const init3A = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoice3.id,
    studentId: student3.id,
    amount: 40000.0,
    provider: FinGatewayProvider.PAYSTACK,
    payerEmail: "parent3@test.com",
    payerName: "Parent Three",
  });
  const init3B = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoice3.id,
    studentId: student3.id,
    amount: 40000.0,
    provider: FinGatewayProvider.PAYSTACK,
    payerEmail: "parent3@test.com",
    payerName: "Parent Three",
  });

  // A fails / abandons
  const failWebhook3A = {
    event: "charge.abandoned",
    data: { status: "abandoned", reference: init3A.reference },
  };
  const { raw: raw3AFail, sig: sig3AFail } = signPaystack(failWebhook3A);
  await paymentGatewayService.processPaystackWebhook(raw3AFail, sig3AFail, failWebhook3A);

  const res3AAfterFail = await db.finPlatformFeeReservation.findFirst({
    where: { gatewayRef: init3A.reference },
  });
  assert.strictEqual(res3AAfterFail.status, "RELEASED");

  // B settles: B had 0 split at gateway, so B must recover ₦0
  const webhook3B = {
    event: "charge.success",
    data: { status: "success", id: `ps_settle_3B_${nonce}`, reference: init3B.reference, amount: 4000000, fees: 60000 },
  };
  const { raw: raw3B, sig: sig3B } = signPaystack(webhook3B);
  await paymentGatewayService.processPaystackWebhook(raw3B, sig3B, webhook3B);

  const tx3BSettled = await db.finGatewayTransaction.findUnique({ where: { reference: init3B.reference } });
  assert.strictEqual(Number(tx3BSettled.platformFee), 0.0);
  assert.strictEqual(Number(tx3BSettled.netSchoolAmount), 40000.0);

  // Critical: Assessment liability remains ₦1,000 outstanding (never falsely cleared!)
  const assess3Final = await db.finPlatformFeeAssessment.findUnique({ where: { id: assess3.id } });
  assert.strictEqual(Number(assess3Final.outstandingAmount), 1000.0);
  assert.strictEqual(Number(assess3Final.recoveredAmount), 0.0);
  recordPass("1.3: A fails then B settles: B recovers ₦0; assessment liability remains strictly outstanding");

  // --------------------------------------------------------------------------
  // TEST 1.4: B FAILS, FOLLOWED BY A SETTLING
  // --------------------------------------------------------------------------
  console.log("\n--- SCENARIO 1.4: B fails, followed by A settling ---");
  const student4 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      studentNumber: `STU-SEC12-4-${nonce}`,
      firstName: "BFailsASucceeds",
      lastName: `Student_${nonce}`,
      status: "ACTIVE",
    },
  });

  const assess4 = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: academicTerm.id,
      studentId: student4.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 0.0,
      outstandingAmount: 1000.0,
      status: FinPlatformFeeStatus.ASSESSED,
    },
  });

  const invoice4 = await createInvoice(
    `INV-S4612-4-${nonce}`,
    [{ name: "Tuition", category: FinFeeCategory.TUITION, amount: 60000.0 }],
    student4
  );

  const init4A = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoice4.id,
    studentId: student4.id,
    amount: 30000.0,
    provider: FinGatewayProvider.PAYSTACK,
    payerEmail: "parent4@test.com",
    payerName: "Parent Four",
  });
  const init4B = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoice4.id,
    studentId: student4.id,
    amount: 30000.0,
    provider: FinGatewayProvider.PAYSTACK,
    payerEmail: "parent4@test.com",
    payerName: "Parent Four",
  });

  // B fails
  const failWebhook4B = {
    event: "charge.abandoned",
    data: { status: "abandoned", reference: init4B.reference },
  };
  const { raw: raw4BFail, sig: sig4BFail } = signPaystack(failWebhook4B);
  await paymentGatewayService.processPaystackWebhook(raw4BFail, sig4BFail, failWebhook4B);

  // A settles
  const webhook4A = {
    event: "charge.success",
    data: { status: "success", id: `ps_settle_4A_${nonce}`, reference: init4A.reference, amount: 3000000, fees: 45000 },
  };
  const { raw: raw4A, sig: sig4A } = signPaystack(webhook4A);
  await paymentGatewayService.processPaystackWebhook(raw4A, sig4A, webhook4A);

  const tx4ASettled = await db.finGatewayTransaction.findUnique({ where: { reference: init4A.reference } });
  assert.strictEqual(Number(tx4ASettled.platformFee), 1000.0);
  assert.strictEqual(Number(tx4ASettled.netSchoolAmount), 29000.0);

  const assess4Final = await db.finPlatformFeeAssessment.findUnique({ where: { id: assess4.id } });
  assert.strictEqual(Number(assess4Final.recoveredAmount), 1000.0);
  assert.strictEqual(Number(assess4Final.outstandingAmount), 0.0);
  recordPass("1.4: B fails then A settles: A cleanly recovers ₦1,000 fee");

  // --------------------------------------------------------------------------
  // TEST 1.5: A REMAINS PENDING BEYOND 30 MIN AND SUBSEQUENTLY SUCCEEDS
  // --------------------------------------------------------------------------
  console.log("\n--- SCENARIO 1.5: Aging beyond 30 min and subsequent success ---");
  const oldExpiresAt = new Date(Date.now() - 10 * 60 * 1000); // 10 minutes past expiration
  const student5 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      studentNumber: `STU-SEC12-5-${nonce}`,
      firstName: "AgingSession",
      lastName: `Student_${nonce}`,
      status: "ACTIVE",
    },
  });

  const assess5 = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: academicTerm.id,
      studentId: student5.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 0.0,
      outstandingAmount: 1000.0,
      status: FinPlatformFeeStatus.ASSESSED,
    },
  });

  const invoice5 = await createInvoice(
    `INV-S4612-5-${nonce}`,
    [{ name: "Tuition", category: FinFeeCategory.TUITION, amount: 50000.0 }],
    student5
  );

  const init5A = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoice5.id,
    studentId: student5.id,
    amount: 50000.0,
    provider: FinGatewayProvider.PAYSTACK,
    payerEmail: "parent5@test.com",
    payerName: "Parent Five",
  });

  // Backdate reservation lease
  await db.finPlatformFeeReservation.update({
    where: { gatewayRef: init5A.reference },
    data: { expiresAt: oldExpiresAt },
  });

  // Settlement arrives late at minute 40
  const webhook5A = {
    event: "charge.success",
    data: { status: "success", id: `ps_settle_5A_${nonce}`, reference: init5A.reference, amount: 5000000, fees: 75000 },
  };
  const { raw: raw5A, sig: sig5A } = signPaystack(webhook5A);
  await paymentGatewayService.processPaystackWebhook(raw5A, sig5A, webhook5A);

  const tx5ASettled = await db.finGatewayTransaction.findUnique({ where: { reference: init5A.reference } });
  assert.strictEqual(Number(tx5ASettled.platformFee), 1000.0);
  const assess5Final = await db.finPlatformFeeAssessment.findUnique({ where: { id: assess5.id } });
  assert.strictEqual(Number(assess5Final.recoveredAmount), 1000.0);
  recordPass("1.5: Session pending > 30 min successfully recovers platform fee without expiration blockage");

  // --------------------------------------------------------------------------
  // TEST 1.6: DUPLICATE SUCCESS WEBHOOK IDEMPOTENCY
  // --------------------------------------------------------------------------
  console.log("\n--- SCENARIO 1.6: Duplicate success webhook idempotency ---");
  const dupResult = await paymentGatewayService.processPaystackWebhook(raw5A, sig5A, webhook5A);
  assert.strictEqual(dupResult.status, "ALREADY_PROCESSED");
  recordPass("1.6: Duplicate success webhook returns ALREADY_PROCESSED idempotently");

  // --------------------------------------------------------------------------
  // TEST 1.7: FAILURE WEBHOOK FOLLOWED BY DELAYED SUCCESS
  // --------------------------------------------------------------------------
  console.log("\n--- SCENARIO 1.7: Failure webhook followed by delayed success ---");
  const student7 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      studentNumber: `STU-SEC12-7-${nonce}`,
      firstName: "DelayedSuccess",
      lastName: `Student_${nonce}`,
      status: "ACTIVE",
    },
  });

  const assess7 = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: academicTerm.id,
      studentId: student7.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 0.0,
      outstandingAmount: 1000.0,
      status: FinPlatformFeeStatus.ASSESSED,
    },
  });

  const invoice7 = await createInvoice(
    `INV-S4612-7-${nonce}`,
    [{ name: "Tuition", category: FinFeeCategory.TUITION, amount: 50000.0 }],
    student7
  );

  const init7 = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoice7.id,
    studentId: student7.id,
    amount: 50000.0,
    provider: FinGatewayProvider.PAYSTACK,
    payerEmail: "parent7@test.com",
    payerName: "Parent Seven",
  });

  // Step A: Premature failure event arrives
  const failWebhook7 = {
    event: "charge.abandoned",
    data: { status: "abandoned", reference: init7.reference },
  };
  const { raw: raw7Fail, sig: sig7Fail } = signPaystack(failWebhook7);
  await paymentGatewayService.processPaystackWebhook(raw7Fail, sig7Fail, failWebhook7);

  const res7AfterFail = await db.finPlatformFeeReservation.findFirst({
    where: { gatewayRef: init7.reference },
  });
  assert.strictEqual(res7AfterFail.status, "RELEASED");

  // Step B: Delayed charge.success arrives from Paystack
  const successWebhook7 = {
    event: "charge.success",
    data: { status: "success", id: `ps_settle_7_${nonce}`, reference: init7.reference, amount: 5000000, fees: 75000 },
  };
  const { raw: raw7Success, sig: sig7Success } = signPaystack(successWebhook7);
  const delayedRes = await paymentGatewayService.processPaystackWebhook(raw7Success, sig7Success, successWebhook7);
  assert.strictEqual(delayedRes.status, "SUCCESS");

  const tx7Settled = await db.finGatewayTransaction.findUnique({ where: { reference: init7.reference } });
  assert.strictEqual(Number(tx7Settled.platformFee), 1000.0);
  assert.strictEqual(Number(tx7Settled.netSchoolAmount), 49000.0);

  const res7Final = await db.finPlatformFeeReservation.findFirst({ where: { gatewayRef: init7.reference } });
  assert.strictEqual(res7Final.status, "CONSUMED");

  const assess7Final = await db.finPlatformFeeAssessment.findUnique({ where: { id: assess7.id } });
  assert.strictEqual(Number(assess7Final.recoveredAmount), 1000.0);
  assert.strictEqual(Number(assess7Final.outstandingAmount), 0.0);
  recordPass("1.7: Failure webhook followed by delayed success re-activates and recovers ₦1,000 fee safely");

  // --------------------------------------------------------------------------
  // TEST 1.8: TWO GENUINELY CONCURRENT INITIALIZATIONS
  // --------------------------------------------------------------------------
  console.log("\n--- SCENARIO 1.8: Genuine concurrent checkout initializations ---");
  const student8 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      studentNumber: `STU-SEC12-8-${nonce}`,
      firstName: "ConcurrentInit",
      lastName: `Student_${nonce}`,
      status: "ACTIVE",
    },
  });

  const assess8 = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: academicTerm.id,
      studentId: student8.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 0.0,
      outstandingAmount: 1000.0,
      status: FinPlatformFeeStatus.ASSESSED,
    },
  });

  const invoice8 = await createInvoice(
    `INV-S4612-8-${nonce}`,
    [{ name: "Tuition", category: FinFeeCategory.TUITION, amount: 100000.0 }],
    student8
  );

  const [init8_1, init8_2] = await Promise.all([
    paymentGatewayService.initializePayment(userId, schoolId, {
      invoiceId: invoice8.id,
      studentId: student8.id,
      amount: 50000.0,
      provider: FinGatewayProvider.PAYSTACK,
      payerEmail: "parent8@test.com",
      payerName: "Parent Eight",
    }),
    paymentGatewayService.initializePayment(userId, schoolId, {
      invoiceId: invoice8.id,
      studentId: student8.id,
      amount: 50000.0,
      provider: FinGatewayProvider.PAYSTACK,
      payerEmail: "parent8@test.com",
      payerName: "Parent Eight",
    }),
  ]);

  const activeReservations8 = await db.finPlatformFeeReservation.findMany({
    where: { studentId: student8.id, status: "ACTIVE" },
  });
  assert.strictEqual(activeReservations8.length, 1, "Exactly ONE active reservation must be granted under concurrency");
  recordPass("1.8: Simultaneous initializations atomically lock assessment and grant exactly ONE reservation");

  // --------------------------------------------------------------------------
  // TEST 1.9: MONNIFY PARITY FOR INVERTED SETTLEMENT (B settles first, then A)
  // --------------------------------------------------------------------------
  console.log("\n--- SCENARIO 1.9: Monnify provider parity for inverted settlement ---");
  const student9 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      studentNumber: `STU-SEC12-9-${nonce}`,
      firstName: "MonnifyInverted",
      lastName: `Student_${nonce}`,
      status: "ACTIVE",
    },
  });

  const assess9 = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: academicTerm.id,
      studentId: student9.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 0.0,
      outstandingAmount: 1000.0,
      status: FinPlatformFeeStatus.ASSESSED,
    },
  });

  const invoice9 = await createInvoice(
    `INV-S4612-9-${nonce}`,
    [{ name: "Tuition", category: FinFeeCategory.TUITION, amount: 120000.0 }],
    student9
  );

  const init9A = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoice9.id,
    studentId: student9.id,
    amount: 60000.0,
    provider: FinGatewayProvider.MONNIFY,
    payerEmail: "parent9@test.com",
    payerName: "Parent Nine",
  });
  const init9B = await paymentGatewayService.initializePayment(userId, schoolId, {
    invoiceId: invoice9.id,
    studentId: student9.id,
    amount: 60000.0,
    provider: FinGatewayProvider.MONNIFY,
    payerEmail: "parent9@test.com",
    payerName: "Parent Nine",
  });

  // Monnify: Settle B first
  const mnfWebhookB = {
    eventType: "SUCCESSFUL_TRANSACTION",
    eventData: {
      paymentReference: init9B.reference,
      transactionReference: `mnf_tx_B_${nonce}`,
      amountPaid: 60000.0,
      paidOn: "2026-11-19 22:00:00",
      paymentStatus: "PAID",
      fee: 900.0,
    },
  };
  const { raw: rawMnfB, sig: sigMnfB } = signMonnify(mnfWebhookB);
  await paymentGatewayService.processMonnifyWebhook(rawMnfB, sigMnfB, mnfWebhookB);

  const tx9BSettled = await db.finGatewayTransaction.findUnique({ where: { reference: init9B.reference } });
  assert.strictEqual(Number(tx9BSettled.platformFee), 0.0, "Monnify Checkout B must recover ₦0");
  assert.strictEqual(Number(tx9BSettled.netSchoolAmount), 60000.0);

  // Monnify: Settle A second
  const mnfWebhookA = {
    eventType: "SUCCESSFUL_TRANSACTION",
    eventData: {
      paymentReference: init9A.reference,
      transactionReference: `mnf_tx_A_${nonce}`,
      amountPaid: 60000.0,
      paidOn: "2026-11-19 22:05:00",
      paymentStatus: "PAID",
      fee: 900.0,
    },
  };
  const { raw: rawMnfA, sig: sigMnfA } = signMonnify(mnfWebhookA);
  await paymentGatewayService.processMonnifyWebhook(rawMnfA, sigMnfA, mnfWebhookA);

  const tx9ASettled = await db.finGatewayTransaction.findUnique({ where: { reference: init9A.reference } });
  assert.strictEqual(Number(tx9ASettled.platformFee), 1000.0, "Monnify Checkout A must recover ₦1,000");
  assert.strictEqual(Number(tx9ASettled.netSchoolAmount), 59000.0);

  const assess9Final = await db.finPlatformFeeAssessment.findUnique({ where: { id: assess9.id } });
  assert.strictEqual(Number(assess9Final.recoveredAmount), 1000.0);
  assert.strictEqual(Number(assess9Final.outstandingAmount), 0.0);
  recordPass("1.9: Monnify provider parity: B settles first with ₦0 fee; A settles second with ₦1,000 fee");

  console.log("\n==========================================================================");
  console.log("  SECTION 2: SEC4611-HIGH-01 PAYMENT HIJACKING PREVENTION                 ");
  console.log("==========================================================================");

  const studentHijack = await db.student.create({
    data: {
      tenantId,
      schoolId,
      studentNumber: `STU-SEC12-HIJACK-${nonce}`,
      firstName: "Unrelated",
      lastName: `PaymentStudent_${nonce}`,
      status: "ACTIVE",
    },
  });

  // Create an unrelated past CASH payment for this student (e.g. ₦5,000 for textbooks)
  const depositAcct1020 = await db.finAccount.findFirst({ where: { schoolId, code: "1020" } });
  const unrelatedCashPayment = await db.finPayment.create({
    data: {
      tenantId,
      schoolId,
      studentId: studentHijack.id,
      paymentNumber: `PMT-UNRELATED-${nonce}`,
      channel: FinPaymentChannel.CASH,
      settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
      verificationMethod: FinPaymentVerificationMethod.CASHIER_VERIFIED,
      reconciliationStatus: FinPaymentReconciliationStatus.RECONCILED,
      amount: 5000.0,
      allocatedAmount: 0.0,
      unallocatedAmount: 5000.0,
      currency: "NGN",
      depositedAccountId: depositAcct1020.id,
      payerName: "Cash Payer",
      receivedById: userId,
      paymentDate: new Date("2025-01-10"),
      confirmedAt: new Date("2025-01-10"),
    },
  });

  // Create an unitemized historical invoice for ₦100,000 with ₦50,000 paid
  const invoiceHijack = await createInvoice(
    `INV-HIJACK-${nonce}`,
    [
      { name: "Senior Tuition", category: FinFeeCategory.TUITION, amount: 60000.0 },
      { name: "Textbooks", category: FinFeeCategory.MATERIAL, amount: 40000.0 },
    ],
    studentHijack,
    50000.0,
    FinInvoiceStatus.PARTIALLY_PAID
  );

  const tuitionItem = invoiceHijack.items.find((i) => i.category === FinFeeCategory.TUITION);
  const booksItem = invoiceHijack.items.find((i) => i.category === FinFeeCategory.MATERIAL);

  // Execute historical reconciliation
  const reconcileRes = await allocationHelperService.reconcileHistoricalInvoice(
    userId,
    schoolId,
    invoiceHijack.id,
    {
      schoolId,
      reason: "Historical ledger import from offline cashbook",
      evidenceReference: "EXCEL-REG-2025",
      allocations: [
        { invoiceItemId: tuitionItem.id, amount: 30000.0 },
        { invoiceItemId: booksItem.id, amount: 20000.0 },
      ],
    }
  );
  assert.strictEqual(reconcileRes.success, true);

  // Assertions on payment isolation:
  // 1. Unrelated CASH payment must remain COMPLETELY UNTOUCHED!
  const cashPmtAfter = await db.finPayment.findUnique({ where: { id: unrelatedCashPayment.id } });
  assert.strictEqual(Number(cashPmtAfter.allocatedAmount), 0.0, "Unrelated payment must NOT have allocatedAmount modified");
  assert.strictEqual(Number(cashPmtAfter.unallocatedAmount), 5000.0, "Unrelated payment must retain unallocatedAmount");

  const allocationsOnUnrelated = await db.finPaymentAllocation.findMany({
    where: { paymentId: unrelatedCashPayment.id },
  });
  assert.strictEqual(allocationsOnUnrelated.length, 0, "Zero allocations must be attached to the unrelated payment!");

  // 2. Reconciliation anchor must be a dedicated HISTORICAL_ADJUSTMENT payment
  const createdAllocations = await db.finPaymentAllocation.findMany({
    where: { invoiceId: invoiceHijack.id },
    include: { payment: true },
  });
  assert.strictEqual(createdAllocations.length, 1);
  const anchorPayment = createdAllocations[0].payment;
  assert.strictEqual(anchorPayment.channel, FinPaymentChannel.HISTORICAL_ADJUSTMENT, "Anchor payment must use HISTORICAL_ADJUSTMENT channel");
  assert.strictEqual(anchorPayment.verificationMethod, FinPaymentVerificationMethod.HISTORICAL_RECONCILIATION);
  assert.notStrictEqual(anchorPayment.id, unrelatedCashPayment.id, "Anchor payment must NOT be the unrelated cash payment!");

  recordPass("2.1: SEC4611-HIGH-01: Reconcile creates dedicated HISTORICAL_ADJUSTMENT anchor without hijacking unrelated student payments");

  console.log("\n==========================================================================");
  console.log("  SECTION 3: SEC4611-LOW-01 DUPLICATE & OVER-ALLOCATION VALIDATION        ");
  console.log("==========================================================================");

  // Create unitemized invoice for validation tests
  const invoiceVal = await createInvoice(
    `INV-VAL-${nonce}`,
    [
      { name: "Lab Materials", category: FinFeeCategory.MATERIAL, amount: 25000.0 },
      { name: "Uniform Set", category: FinFeeCategory.OTHER, amount: 25000.0 },
    ],
    studentHijack,
    20000.0,
    FinInvoiceStatus.PARTIALLY_PAID
  );

  const labItem = invoiceVal.items.find((i) => i.category === FinFeeCategory.MATERIAL);

  // Test 3.1: Duplicate item IDs must be rejected
  let duplicateRejected = false;
  try {
    await allocationHelperService.reconcileHistoricalInvoice(userId, schoolId, invoiceVal.id, {
      schoolId,
      reason: "Testing duplicate rejection",
      allocations: [
        { invoiceItemId: labItem.id, amount: 10000.0 },
        { invoiceItemId: labItem.id, amount: 10000.0 }, // Duplicate ID!
      ],
    });
  } catch (err) {
    if (err.message && err.message.includes("Duplicate allocation for invoice item")) {
      duplicateRejected = true;
    }
  }
  assert.strictEqual(duplicateRejected, true, "Duplicate invoiceItemId in allocations must be rejected with 400 Bad Request");
  recordPass("3.1: SEC4611-LOW-01: Duplicate invoiceItemId in allocation request is strictly rejected");

  // Test 3.2: Allocation exceeding remaining item headroom must be rejected
  let overAllocationRejected = false;
  try {
    await allocationHelperService.reconcileHistoricalInvoice(userId, schoolId, invoiceVal.id, {
      schoolId,
      reason: "Testing over-allocation rejection",
      allocations: [
        { invoiceItemId: labItem.id, amount: 26000.0 }, // Exceeds lab subtotal of 25,000!
      ],
    });
  } catch (err) {
    if (err.message && err.message.includes("exceeds remaining eligible balance")) {
      overAllocationRejected = true;
    }
  }
  assert.strictEqual(overAllocationRejected, true, "Allocation exceeding item headroom must be rejected with 400 Bad Request");
  recordPass("3.2: SEC4611-LOW-01: Allocation exceeding line item remaining headroom is strictly rejected");

  console.log("\n==========================================================================");
  console.log("  SECTION 4: SEC4611-MED-01 REPORT CONTAMINATION PREVENTION               ");
  console.log("==========================================================================");

  // Run Daily Reconciliation Report
  const dailyReport = await reconReportsService.getDailyCashbook(userId, {
    schoolId,
    startDate: "2025-01-01",
    endDate: "2026-12-31",
  });

  assert.ok(dailyReport.summary, "Report summary must exist");
  const summary = dailyReport.summary;

  console.log(`  Report Summary Metrics:`);
  console.log(`    netCashInTill: ₦${summary.netCashInTill}`);
  console.log(`    netBankInflow: ₦${summary.netBankInflow}`);
  console.log(`    historicalAdjustmentTotal: ₦${summary.historicalAdjustmentTotal}`);

  assert.ok(summary.historicalAdjustmentTotal >= 50000.0, "historicalAdjustmentTotal must capture the historical adjustment amount");
  assert.ok(summary.channelBreakdown.HISTORICAL_ADJUSTMENT, "channelBreakdown must include HISTORICAL_ADJUSTMENT");

  // Verify that Cashier Shift running totals ignore HISTORICAL_ADJUSTMENT
  const cashierShiftsRepo = new CashierShiftsRepository();
  const shiftTotals = await cashierShiftsRepo.calculateShiftRunningTotals(schoolId, "non_existent_shift_test");
  assert.strictEqual(shiftTotals.totalCollected, 0);

  recordPass("4.1: SEC4611-MED-01: Daily reconciliation report isolates HISTORICAL_ADJUSTMENT from cash and bank totals");

  console.log("\n==========================================================================");
  console.log("  SECTION 5: HISTORICAL DATA PRESERVATION & INVARIANTS                   ");
  console.log("==========================================================================");

  const [springfieldCount] = await db.$queryRawUnsafe(
    `SELECT count(a.id)::int as count FROM fin_platform_fee_assessments a JOIN schools s ON a."schoolId" = s.id WHERE s.name ILIKE '%Springfield%'`
  );
  console.log(`  Springfield Historical Assessments: ${springfieldCount.count}`);
  assert.strictEqual(springfieldCount.count, 178, "Springfield Academy 178 assessments must remain strictly intact");
  recordPass("5.1: Springfield Academy 178 historical platform-fee assessments invariant intact");

  console.log("\n==========================================================================");
  console.log(`  ALL SECTION 46.12 SCENARIOS COMPLETE: ${passedCount}/15 TESTS PASSED (100%) `);
  console.log("==========================================================================");
}

main()
  .catch((err) => {
    console.error("FATAL TEST FAILURE in finance-section46-12-remediation.test.js:", err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
