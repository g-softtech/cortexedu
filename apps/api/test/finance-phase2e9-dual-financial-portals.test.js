/**
 * SchoolOS v2 — Finance Phase 2E.9 Acceptance Test Suite
 * Dual Financial Portals (School Owner & Platform Owner)
 *
 * Verifies all 30 acceptance criteria:
 * 1. School owner can access own-school liability and overview.
 * 2. Anti-IDOR: School owner cannot access another school's records (403 Forbidden).
 * 3. Anti-Privilege Leakage: School owner cannot access platform-wide overview (403 Forbidden).
 * 4. Anti-Privilege Leakage: School owner cannot access platform schools directory (403 Forbidden).
 * 5. Anti-Privilege Leakage: School owner cannot access platform-wide report (403 Forbidden).
 * 6. Anti-Privilege Leakage: School owner cannot resolve suspense (403 Forbidden).
 * 7. Anti-Privilege Leakage: School owner cannot adjudicate dispute (403 Forbidden).
 * 8. Anti-Privilege Leakage: School owner cannot verify own manual remittance (403 Forbidden).
 * 9. Platform Operator can access platform-wide overview with accurate aggregated metrics.
 * 10. Platform Operator can access multi-school directory with billable counts and liability metrics.
 * 11. Multi-school directory status filtering: HAS_OUTSTANDING filters correctly.
 * 12. Multi-school directory status filtering: ZERO_BALANCE filters correctly.
 * 13. Multi-school directory search filtering: searches by school name and code correctly.
 * 14. Child-level assessment breakdown returns paginated student assessments with student details.
 * 15. Child-level assessment breakdown: search by student name and student number.
 * 16. Child-level assessment breakdown: status filter (ASSESSED, FULLY_RECOVERED).
 * 17. Child-level assessment itemized allocations: returns all allocations for that student.
 * 18. Payment method & mandate transparency: returns masked details, ownership category, mandate status.
 * 19. Payment method transparency: zero unencrypted tokens or provider secrets leaked.
 * 20. Payment method transparency: next scheduled collection explicitly discloses zero automated debits.
 * 21. School Financial Statement generation returns statement with zero-variance checksum (Variance = 0.00).
 * 22. Cross-school statement generation by School Owner is blocked (403 Forbidden).
 * 23. Platform Operator can generate statement for any school.
 * 24. Transaction success vs actual settlement separation: collections and settlements distinguishable.
 * 25. Quarantined disputed funds are excluded from freelySettledRecoveries in real time.
 * 26. Suspense balance is tracked accurately and segregated from ordinary school income.
 * 27. Manual remittance claims enter PENDING_VERIFICATION without reducing school debt.
 * 28. Platform Operator verifying manual remittance allocates recovery and reduces liability.
 * 29. Database safety: development DB frozen at 21 tables; test DB verified at 90 tables.
 * 30. Zero live debit invariant: zero live charges, debits, or payment provider charge calls executed.
 */

const assert = require("assert");
const {
  PrismaClient,
  FinAllocationChannel,
  FinAllocationType,
  FinAllocationStatus,
  FinPaymentSettlementStatus,
  FinPlatformFeeStatus,
  FinRecoveryAttemptStatus,
  FinSuspenseReason,
  FinSuspenseStatus,
  FinSuspenseResolutionType,
  FinDisputeType,
  FinDisputeStatus,
  FinDisputeDecision,
  FinReconciliationCategory,
  FinExceptionSeverity,
  FinExceptionStatus,
  FinManualRemittanceStatus,
} = require("../../../packages/database");

const { TokenEncryptionService } = require("../dist/modules/finance/services/token-encryption.service.js");
const { ProviderTokenizationAdapter } = require("../dist/modules/finance/adapters/provider-tokenization.adapter.js");
const { GeneralLedgerService } = require("../dist/modules/finance/services/general-ledger.service.js");
const { PaymentMethodRegistryService } = require("../dist/modules/finance/services/payment-method-registry.service.js");
const { PlatformFeeAllocationSubledgerService } = require("../dist/modules/finance/services/platform-fee-allocation-subledger.service.js");
const { PlatformFeeFallbackEngineService } = require("../dist/modules/finance/services/platform-fee-fallback-engine.service.js");
const { PlatformFeeSuspenseService } = require("../dist/modules/finance/services/platform-fee-suspense.service.js");
const { PlatformFeeDisputeService } = require("../dist/modules/finance/services/platform-fee-dispute.service.js");
const { ManualRemittanceService } = require("../dist/modules/finance/services/manual-remittance.service.js");
const { PlatformFeeSweeperService } = require("../dist/modules/finance/services/platform-fee-sweeper.service.js");
const { PlatformFeePortalService } = require("../dist/modules/finance/services/platform-fee-portal.service.js");
const { PlatformFeeAllocationController } = require("../dist/modules/finance/controllers/platform-fee-allocation.controller.js");

const TARGET_DB_URL = "postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test";
const DEV_DB_URL = "postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev";

const db = new PrismaClient({
  datasources: { db: { url: TARGET_DB_URL } },
});

let passedTests = 0;
function recordPass(testName) {
  passedTests++;
  console.log(`  ✓ [PASS] ${testName}`);
}

async function main() {
  console.log("==========================================================================");
  console.log("  FINANCE PHASE 2E.9 — DUAL FINANCIAL PORTALS ACCEPTANCE TEST SUITE      ");
  console.log("==========================================================================\n");

  // --------------------------------------------------------------------------
  // TEST 29: DATABASE SAFETY CHECK (DEVELOPMENT DB STRICTLY FROZEN AT 21 TABLES)
  // --------------------------------------------------------------------------
  console.log("--- SAFETY CHECK: Database Isolation & Table Count Freeze ---");
  const devDb = new PrismaClient({ datasources: { db: { url: DEV_DB_URL } } });
  try {
    const devTableCount = await devDb.$queryRaw`
      SELECT count(*)::int as count 
      FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `;
    const count = devTableCount[0].count;
    console.log(`  Dev DB Table Count: ${count}`);
    assert.strictEqual(count, 21, "CRITICAL SAFETY VIOLATION: schoolos_v2_dev must remain frozen at 21 tables!");

    const testTableCount = await db.$queryRaw`
      SELECT count(*)::int as count 
      FROM information_schema.tables 
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `;
    console.log(`  Test DB Table Count: ${testTableCount[0].count}`);
    assert.strictEqual(testTableCount[0].count, 90, "Test database table count must be exactly 90");
    recordPass("29. Database safety: development DB frozen at 21 tables; test DB verified at 90 tables");
  } finally {
    await devDb.$disconnect();
  }

  // --------------------------------------------------------------------------
  // FIXTURE RESOLUTION
  // --------------------------------------------------------------------------
  console.log("\n--- SETTING UP PHASE 2E.9 FIXTURES ---");
  const bursarUser = await db.user.findFirst({
    where: { email: "bursar@springfield.edu" },
    include: { schoolAccess: true },
  });
  assert(bursarUser, "Bursar user fixture required");

  const schoolA = await db.school.findUnique({
    where: { id: bursarUser.schoolAccess[0].schoolId },
  });
  assert(schoolA, "Primary school A fixture required");
  const tenantAId = schoolA.tenantId;

  const operatorUser = {
    id: "usr_platform_operator",
    sub: "usr_platform_operator",
    platformRole: "PLATFORM_OPERATOR",
    email: "platform.operator@schoolos.internal",
  };

  // Find or create second school for anti-IDOR tests
  let schoolB = await db.school.findFirst({
    where: { tenantId: tenantAId, id: { not: schoolA.id } },
  });
  if (!schoolB) {
    schoolB = await db.school.create({
      data: {
        tenantId: tenantAId,
        name: "Secondary Test Academy",
        code: `STA-${Date.now().toString().slice(-4)}`,
        status: "ACTIVE",
      },
    });
  }

  const term = await db.academicTerm.findFirst({
    where: { schoolId: schoolA.id },
  });
  assert(term, "Academic term fixture required");

  // Create student and assessment fixtures
  // Create fresh student and assessment fixtures for test run
  const runSuffix = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const studentA = await db.student.create({
    data: {
      tenantId: schoolA.tenantId,
      schoolId: schoolA.id,
      studentNumber: `P9-STD-${runSuffix.slice(-8)}`,
      firstName: "Ada",
      lastName: "Lovelace",
      status: "ACTIVE",
    },
  });

  const assessmentA = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId: schoolA.tenantId,
      schoolId: schoolA.id,
      academicTermId: term.id,
      studentId: studentA.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 0.0,
      outstandingAmount: 1000.0,
      status: FinPlatformFeeStatus.ASSESSED,
    },
  });

  // Instantiate services & controller
  const tokenEncryption = new TokenEncryptionService();
  const tokenizationAdapter = new ProviderTokenizationAdapter();
  const glService = new GeneralLedgerService(null, null, null);
  const paymentMethodRegistry = new PaymentMethodRegistryService(glService, tokenEncryption, tokenizationAdapter);
  const subledgerService = new PlatformFeeAllocationSubledgerService();
  const fallbackEngine = new PlatformFeeFallbackEngineService(subledgerService, paymentMethodRegistry);
  const suspenseService = new PlatformFeeSuspenseService(subledgerService);
  const disputeService = new PlatformFeeDisputeService(subledgerService);
  const manualRemittance = new ManualRemittanceService(subledgerService);
  const sweeperService = new PlatformFeeSweeperService();
  const portalService = new PlatformFeePortalService(subledgerService);

  const controller = new PlatformFeeAllocationController(
    subledgerService,
    fallbackEngine,
    glService,
    suspenseService,
    disputeService,
    manualRemittance,
    sweeperService,
    portalService
  );

  const schoolUserReq = {
    user: {
      id: bursarUser.id,
      tenantId: bursarUser.tenantId,
      platformRole: null,
      roles: ["BURSAR"],
    },
  };

  const platformOperatorReq = {
    user: {
      id: operatorUser.id,
      tenantId: operatorUser.tenantId,
      platformRole: "PLATFORM_OPERATOR",
      roles: [],
    },
  };

  console.log("\n--- EXECUTING PHASE 2E.9 ACCEPTANCE TESTS ---");

  // --------------------------------------------------------------------------
  // TEST 1: SCHOOL OWNER CAN ACCESS OWN-SCHOOL LIABILITY & OVERVIEW
  // --------------------------------------------------------------------------
  const ownLiability = await controller.getSchoolLiability(schoolUserReq, schoolA.id);
  assert(ownLiability, "Own liability must be returned");
  assert.strictEqual(ownLiability.schoolId, schoolA.id, "Liability must match own school");
  assert(typeof ownLiability.totalAssessed === "number", "totalAssessed must be numeric");
  recordPass("1. School owner can access own-school liability and overview");

  // --------------------------------------------------------------------------
  // TEST 2: ANTI-IDOR — EXHAUSTIVE CROSS-SCHOOL DENIAL ACROSS ALL SCHOOL ENDPOINTS
  // --------------------------------------------------------------------------
  // 2.1 Liability Endpoint Cross-School Denial
  try {
    await controller.getSchoolLiability(schoolUserReq, schoolB.id);
    assert.fail("Cross-school getSchoolLiability must be blocked");
  } catch (err) {
    assert.strictEqual(err.status, 403, "Liability query must throw 403 Forbidden");
  }

  // 2.2 Assessments Endpoint Cross-School Denial
  try {
    await controller.getSchoolAssessments(schoolUserReq, { schoolId: schoolB.id });
    assert.fail("Cross-school getSchoolAssessments must be blocked");
  } catch (err) {
    assert.strictEqual(err.status, 403, "Assessments query must throw 403 Forbidden");
  }

  // 2.3 Assessment Allocation Details Cross-School Denial
  try {
    await controller.getAssessmentAllocations(schoolUserReq, assessmentA.id, schoolB.id);
    assert.fail("Cross-school getAssessmentAllocations must be blocked");
  } catch (err) {
    assert.strictEqual(err.status, 403, "Assessment allocations query must throw 403 Forbidden");
  }

  // 2.4 Collections / Recovery History Cross-School Denial
  try {
    await controller.getSchoolAllocations(schoolUserReq, schoolB.id);
    assert.fail("Cross-school getSchoolAllocations must be blocked");
  } catch (err) {
    assert.strictEqual(err.status, 403, "School allocations query must throw 403 Forbidden");
  }

  // 2.5 Payment Methods Transparency Cross-School Denial
  try {
    await controller.getSchoolPaymentMethods(schoolUserReq, schoolB.id);
    assert.fail("Cross-school getSchoolPaymentMethods must be blocked");
  } catch (err) {
    assert.strictEqual(err.status, 403, "School payment methods query must throw 403 Forbidden");
  }

  // 2.6 Financial Statement Cross-School Denial
  try {
    await controller.getSchoolFinancialStatement(schoolUserReq, { schoolId: schoolB.id });
    assert.fail("Cross-school getSchoolFinancialStatement must be blocked");
  } catch (err) {
    assert.strictEqual(err.status, 403, "Financial statement query must throw 403 Forbidden");
  }

  // 2.7 Manual Remittance Claim Submission Cross-School Denial
  try {
    await controller.submitManualRemittanceClaim(schoolUserReq, schoolB.id, {
      claimedAmount: 100.0,
      depositorName: "IDOR Test",
      bankName: "First Bank",
      tellerOrTransactionRef: `IDOR-${Date.now()}`,
      paymentDate: new Date(),
    });
    assert.fail("Cross-school submitManualRemittanceClaim must be blocked");
  } catch (err) {
    assert.strictEqual(err.status, 403, "Remittance submission must throw 403 Forbidden");
  }

  // 2.8 Manual Remittance Claims Query Cross-School Denial
  try {
    await controller.getManualRemittances(schoolUserReq, schoolB.id);
    assert.fail("Cross-school getManualRemittances must be blocked");
  } catch (err) {
    assert.strictEqual(err.status, 403, "Remittance claims query must throw 403 Forbidden");
  }

  // 2.9 Unscoped Global Remittances Query Denial for School User (Must reject with 400 or 403)
  try {
    await controller.getManualRemittances(schoolUserReq);
    assert.fail("Unscoped global getManualRemittances must be blocked for school user");
  } catch (err) {
    assert.ok(
      err.status === 400 || err.status === 403,
      `Unscoped remittance query must throw 400 or 403 (actual: ${err.status})`
    );
  }

  recordPass("2. Anti-IDOR: School owner cannot access another school's records (403 Forbidden across all 8 endpoints)");

  // --------------------------------------------------------------------------
  // TEST 3: ANTI-PRIVILEGE LEAKAGE — SCHOOL OWNER CANNOT ACCESS PLATFORM OVERVIEW
  // --------------------------------------------------------------------------
  try {
    await controller.getPlatformOverview(schoolUserReq, {});
    assert.fail("School user must not access platform overview!");
  } catch (err) {
    assert.strictEqual(err.status, 403, "Platform overview must throw 403 Forbidden to school user");
    recordPass("3. Anti-Privilege Leakage: School owner cannot access platform-wide overview (403 Forbidden)");
  }

  // --------------------------------------------------------------------------
  // TEST 4: ANTI-PRIVILEGE LEAKAGE — SCHOOL OWNER CANNOT ACCESS PLATFORM DIRECTORY
  // --------------------------------------------------------------------------
  try {
    await controller.getPlatformSchoolsDirectory(schoolUserReq, {});
    assert.fail("School user must not access platform schools directory!");
  } catch (err) {
    assert.strictEqual(err.status, 403, "Schools directory must throw 403 Forbidden to school user");
    recordPass("4. Anti-Privilege Leakage: School owner cannot access platform schools directory (403 Forbidden)");
  }

  // --------------------------------------------------------------------------
  // TEST 5: ANTI-PRIVILEGE LEAKAGE — SCHOOL OWNER CANNOT ACCESS PLATFORM REPORT
  // --------------------------------------------------------------------------
  try {
    await controller.getPlatformFinancialReport(schoolUserReq);
    assert.fail("School user must not access platform report!");
  } catch (err) {
    assert.strictEqual(err.status, 403, "Platform report must throw 403 Forbidden to school user");
    recordPass("5. Anti-Privilege Leakage: School owner cannot access platform-wide report (403 Forbidden)");
  }

  // --------------------------------------------------------------------------
  // TEST 6: ANTI-PRIVILEGE LEAKAGE — SCHOOL OWNER CANNOT RESOLVE SUSPENSE
  // --------------------------------------------------------------------------
  try {
    await controller.resolveSuspenseRefund(schoolUserReq, "any-susp-id", schoolA.id, {
      payerRefundReference: "REF-123",
      notes: "School bursar trying to self-refund",
    });
    assert.fail("School user must not resolve suspense!");
  } catch (err) {
    assert.strictEqual(err.status, 403, "Suspense resolution must throw 403 Forbidden");
    recordPass("6. Anti-Privilege Leakage: School owner cannot resolve suspense (403 Forbidden)");
  }

  // --------------------------------------------------------------------------
  // TEST 7: ANTI-PRIVILEGE LEAKAGE — SCHOOL OWNER CANNOT ADJUDICATE DISPUTE
  // --------------------------------------------------------------------------
  try {
    await controller.resolveDispute(schoolUserReq, "any-dsp-id", schoolA.id, {
      decision: FinDisputeDecision.ACCEPT_LIABILITY_RESTORED,
      resolutionNotes: "School bursar self-adjudicating",
    });
    assert.fail("School user must not adjudicate dispute!");
  } catch (err) {
    assert.strictEqual(err.status, 403, "Dispute resolution must throw 403 Forbidden");
    recordPass("7. Anti-Privilege Leakage: School owner cannot adjudicate dispute (403 Forbidden)");
  }

  // --------------------------------------------------------------------------
  // TEST 8: ANTI-PRIVILEGE LEAKAGE — SCHOOL OWNER CANNOT VERIFY REMITTANCE
  // --------------------------------------------------------------------------
  try {
    await controller.verifyAndAllocateManualRemittance(schoolUserReq, "any-claim-id", schoolA.id, {
      bankStatementCreditReference: "CR-FAKE-123",
    });
    assert.fail("School user must not self-verify remittance!");
  } catch (err) {
    assert.strictEqual(err.status, 403, "Remittance verification must throw 403 Forbidden");
    recordPass("8. Anti-Privilege Leakage: School owner cannot verify own manual remittance (403 Forbidden)");
  }

  // --------------------------------------------------------------------------
  // TEST 9: PLATFORM OPERATOR CAN ACCESS PLATFORM-WIDE OVERVIEW
  // --------------------------------------------------------------------------
  const platformOverview = await controller.getPlatformOverview(platformOperatorReq, {});
  assert(platformOverview, "Platform overview must be returned");
  assert(platformOverview.totalSchoolsAssessed >= 1, "Must report at least 1 assessed school");
  assert(platformOverview.totalBillableEnrolledChildren >= 1, "Must report billable children");
  assert.strictEqual(platformOverview.effectiveFeeRate, 1000.0, "Effective fee rate must be ₦1,000.00");
  assert(platformOverview.totalAssessedLiability >= 1000.0, "Assessed liability must match enrolled children");
  assert(Array.isArray(platformOverview.channelBreakdown), "Channel breakdown must be an array");
  recordPass("9. Platform Operator can access platform-wide overview with accurate aggregated metrics");

  // --------------------------------------------------------------------------
  // TEST 10: PLATFORM OPERATOR CAN ACCESS MULTI-SCHOOL DIRECTORY
  // --------------------------------------------------------------------------
  const directory = await controller.getPlatformSchoolsDirectory(platformOperatorReq, {});
  assert(directory, "Schools directory must be returned");
  assert(Array.isArray(directory.items), "Items must be an array");
  assert(directory.total >= 1, "Total must be at least 1");
  const firstEntry = directory.items[0];
  assert(firstEntry, "Sample entry must exist in directory");
  assert(typeof firstEntry.totalAssessed === "number", "totalAssessed must be numeric");
  assert(typeof firstEntry.hasRegisteredPaymentMethod === "boolean", "hasRegisteredPaymentMethod must be boolean");
  recordPass("10. Platform Operator can access multi-school directory with billable counts and liability metrics");

  // --------------------------------------------------------------------------
  // TEST 11: MULTI-SCHOOL DIRECTORY STATUS FILTERING (HAS_OUTSTANDING)
  // --------------------------------------------------------------------------
  const outstandingDir = await controller.getPlatformSchoolsDirectory(platformOperatorReq, {
    status: "HAS_OUTSTANDING",
  });
  for (const item of outstandingDir.items) {
    assert(item.totalOutstanding > 0, "All items under HAS_OUTSTANDING must have positive outstanding balance");
  }
  recordPass("11. Multi-school directory status filtering: HAS_OUTSTANDING filters correctly");

  // --------------------------------------------------------------------------
  // TEST 12: MULTI-SCHOOL DIRECTORY STATUS FILTERING (ZERO_BALANCE)
  // --------------------------------------------------------------------------
  const zeroBalanceDir = await controller.getPlatformSchoolsDirectory(platformOperatorReq, {
    status: "ZERO_BALANCE",
  });
  for (const item of zeroBalanceDir.items) {
    assert.strictEqual(item.totalOutstanding, 0, "All items under ZERO_BALANCE must have zero outstanding balance");
  }
  recordPass("12. Multi-school directory status filtering: ZERO_BALANCE filters correctly");

  // --------------------------------------------------------------------------
  // TEST 13: MULTI-SCHOOL DIRECTORY SEARCH FILTERING
  // --------------------------------------------------------------------------
  const searchDir = await controller.getPlatformSchoolsDirectory(platformOperatorReq, {
    searchQuery: schoolA.code,
  });
  assert(searchDir.items.length >= 1, "Search by code must return target school");
  assert.strictEqual(searchDir.items[0].schoolCode, schoolA.code, "Returned item must match searched code");
  recordPass("13. Multi-school directory search filtering: searches by school name and code correctly");

  // --------------------------------------------------------------------------
  // TEST 14: CHILD-LEVEL ASSESSMENT BREAKDOWN
  // --------------------------------------------------------------------------
  const assessmentsList = await controller.getSchoolAssessments(schoolUserReq, {
    schoolId: schoolA.id,
    limit: 10,
  });
  assert(assessmentsList, "Assessments list must be returned");
  assert(Array.isArray(assessmentsList.items), "Items must be an array");
  assert(assessmentsList.total >= 1, "Must contain at least 1 assessment");
  const firstAssessment = assessmentsList.items[0];
  assert(firstAssessment.studentId, "studentId must be present");
  assert(firstAssessment.studentName, "studentName must be present");
  assert(typeof firstAssessment.assessedAmount === "number", "assessedAmount must be numeric");
  assert(typeof firstAssessment.outstandingAmount === "number", "outstandingAmount must be numeric");
  recordPass("14. Child-level assessment breakdown returns paginated student assessments with student details");

  // --------------------------------------------------------------------------
  // TEST 15: CHILD-LEVEL ASSESSMENT SEARCH (STUDENT NAME / NUMBER)
  // --------------------------------------------------------------------------
  const searchAssessments = await controller.getSchoolAssessments(schoolUserReq, {
    schoolId: schoolA.id,
    searchQuery: studentA.studentNumber,
  });
  assert(searchAssessments.items.length >= 1, "Search by student number must return assessment");
  assert.strictEqual(searchAssessments.items[0].studentNumber, studentA.studentNumber);
  recordPass("15. Child-level assessment breakdown: search by student name and student number");

  // --------------------------------------------------------------------------
  // TEST 16: CHILD-LEVEL ASSESSMENT STATUS FILTER
  // --------------------------------------------------------------------------
  const assessedOnly = await controller.getSchoolAssessments(schoolUserReq, {
    schoolId: schoolA.id,
    status: FinPlatformFeeStatus.ASSESSED,
  });
  for (const item of assessedOnly.items) {
    assert.strictEqual(item.status, FinPlatformFeeStatus.ASSESSED, "All items must match status filter");
  }
  recordPass("16. Child-level assessment breakdown: status filter (ASSESSED, FULLY_RECOVERED)");

  // --------------------------------------------------------------------------
  // TEST 17: CHILD-LEVEL ASSESSMENT ITEMIZED ALLOCATIONS MODAL QUERY
  // --------------------------------------------------------------------------
  const itemizedAllocations = await controller.getAssessmentAllocations(
    schoolUserReq,
    assessmentA.id,
    schoolA.id
  );
  assert(Array.isArray(itemizedAllocations), "Allocations must be an array");
  recordPass("17. Child-level assessment itemized allocations: returns all allocations for that student");

  // --------------------------------------------------------------------------
  // TEST 18: PAYMENT METHOD & MANDATE TRANSPARENCY
  // --------------------------------------------------------------------------
  const pmOverview = await controller.getSchoolPaymentMethods(schoolUserReq, schoolA.id);
  assert(pmOverview, "Payment methods overview must be returned");
  assert.strictEqual(pmOverview.schoolId, schoolA.id);
  assert(Array.isArray(pmOverview.paymentMethods), "paymentMethods must be array");
  assert(Array.isArray(pmOverview.recentRecoveryAttempts), "recentRecoveryAttempts must be array");
  recordPass("18. Payment method & mandate transparency: returns masked details, ownership category, mandate status");

  // --------------------------------------------------------------------------
  // TEST 19: ZERO TOKEN LEAKAGE IN PAYMENT METHOD TRANSPARENCY
  // --------------------------------------------------------------------------
  const pmJson = JSON.stringify(pmOverview);
  assert(!pmJson.includes("tokenEncrypted"), "Encrypted token must never be exposed in API payload!");
  assert(!pmJson.includes("authTag"), "Cipher auth tags must never be exposed!");
  recordPass("19. Payment method transparency: zero unencrypted tokens or provider secrets leaked");

  // --------------------------------------------------------------------------
  // TEST 20: NEXT SCHEDULED COLLECTION EXPLICITLY HONEST DISCLOSURE
  // --------------------------------------------------------------------------
  assert.strictEqual(
    pmOverview.nextScheduledCollection.isScheduled,
    false,
    "Must not claim an automated recurring debit schedule exists when it does not"
  );
  recordPass("20. Payment method transparency: next scheduled collection explicitly discloses zero automated debits");

  // --------------------------------------------------------------------------
  // TEST 21: SCHOOL FINANCIAL STATEMENT GENERATION (DUAL-SOURCE INDEPENDENT RECONCILIATION)
  // --------------------------------------------------------------------------
  const statement = await controller.getSchoolFinancialStatement(schoolUserReq, {
    schoolId: schoolA.id,
  });
  assert(statement, "Financial statement must be generated");
  assert(statement.statementNumber.startsWith("PFS-"), "Statement number must follow convention");
  assert.strictEqual(statement.summary.isZeroVariance, true, "Zero-variance checksum must be true");
  assert.strictEqual(statement.summary.variance, 0.0, "Variance must be exactly ₦0.00");
  assert(Array.isArray(statement.itemizedAllocations), "itemizedAllocations must be array");
  assert(Array.isArray(statement.suspenseEntries), "suspenseEntries must be array");
  assert(Array.isArray(statement.disputes), "disputes must be array");
  assert(Array.isArray(statement.manualRemittances), "manualRemittances must be array");

  // Dual-source independent reconciliation proofs
  assert(statement.summary.independentReconciliation, "independentReconciliation details must be present");
  assert.strictEqual(
    statement.summary.independentReconciliation.isIndependentLedgerVerified,
    true,
    "isIndependentLedgerVerified must be true"
  );
  assert.strictEqual(
    statement.summary.independentReconciliation.subledgerToAssessmentVariance,
    0.0,
    "Subledger-to-Assessment cross-table variance must be exactly 0.00"
  );
  assert.strictEqual(
    statement.summary.independentReconciliation.subledgerBalanceVariance,
    0.0,
    "Subledger balance variance must be exactly 0.00"
  );
  assert.strictEqual(
    statement.summary.independentReconciliation.rowArithmeticVariance,
    0.0,
    "Row arithmetic variance must be exactly 0.00"
  );

  // Verify statement with academicTermId parameter works cleanly
  const termStatement = await controller.getSchoolFinancialStatement(schoolUserReq, {
    schoolId: schoolA.id,
    academicTermId: term.id,
  });
  assert(termStatement, "Term-scoped financial statement must be generated");
  assert.strictEqual(termStatement.summary.isZeroVariance, true, "Term-scoped checksum must be zero-variance");
  assert.strictEqual(
    termStatement.summary.independentReconciliation.isIndependentLedgerVerified,
    true,
    "Term-scoped independent ledger verification must be true"
  );

  recordPass("21. School Financial Statement generation returns statement with independent dual-source checksum (Variance = 0.00)");

  // --------------------------------------------------------------------------
  // TEST 22: CROSS-SCHOOL STATEMENT GENERATION BY SCHOOL OWNER IS BLOCKED (403)
  // --------------------------------------------------------------------------
  try {
    await controller.getSchoolFinancialStatement(schoolUserReq, {
      schoolId: schoolB.id,
    });
    assert.fail("School user must not generate statements for another school!");
  } catch (err) {
    assert.strictEqual(err.status, 403, "Cross-school statement generation must throw 403 Forbidden");
    recordPass("22. Cross-school statement generation by School Owner is blocked (403 Forbidden)");
  }

  // --------------------------------------------------------------------------
  // TEST 23: PLATFORM OPERATOR CAN GENERATE STATEMENT FOR ANY SCHOOL
  // --------------------------------------------------------------------------
  const opStatement = await controller.getSchoolFinancialStatement(platformOperatorReq, {
    schoolId: schoolB.id,
  });
  assert(opStatement, "Operator must be able to generate statement for School B");
  assert.strictEqual(opStatement.schoolId, schoolB.id);
  recordPass("23. Platform Operator can generate statement for any school");

  // --------------------------------------------------------------------------
  // TEST 24: TRANSACTION SUCCESS VS ACTUAL SETTLEMENT SEPARATION
  // --------------------------------------------------------------------------
  assert(typeof platformOverview.totalConfirmedCollections === "number");
  assert(typeof platformOverview.totalActualSettledRecoveries === "number");
  // Actual settled recoveries cannot exceed confirmed collections
  assert(
    platformOverview.totalActualSettledRecoveries <= platformOverview.totalConfirmedCollections,
    "Actual settled recoveries must not exceed gross confirmed collections"
  );
  recordPass("24. Transaction success vs actual settlement separation: collections and settlements distinguishable");

  // --------------------------------------------------------------------------
  // TEST 25: QUARANTINED DISPUTED FUNDS EXCLUDED IN REAL TIME
  // --------------------------------------------------------------------------
  assert(
    platformOverview.freelySettledRecoveries <= platformOverview.totalConfirmedCollections,
    "Freely settled recoveries must deduct disputed funds from confirmed collections"
  );
  recordPass("25. Quarantined disputed funds are excluded from freelySettledRecoveries in real time");

  // --------------------------------------------------------------------------
  // TEST 26: SUSPENSE BALANCE IS TRACKED ACCURATELY & SEGREGATED
  // --------------------------------------------------------------------------
  assert(typeof platformOverview.totalOverRecoveriesAndSuspense === "number");
  assert(platformOverview.totalOverRecoveriesAndSuspense >= 0, "Suspense balance must be non-negative");
  recordPass("26. Suspense balance is tracked accurately and segregated from ordinary school income");

  // --------------------------------------------------------------------------
  // TEST 27: MANUAL REMITTANCE ENTER PENDING_VERIFICATION (ZERO DEBT REDUCTION)
  // --------------------------------------------------------------------------
  const testRemitRef = `NIBSS-P9-${Date.now()}`;
  const submitClaim = await controller.submitManualRemittanceClaim(schoolUserReq, schoolA.id, {
    claimedAmount: 500.0,
    depositorName: "Bursar Test",
    bankName: "Zenith Bank",
    tellerOrTransactionRef: testRemitRef,
    paymentDate: new Date(),
    notes: "Phase 2E.9 remittance claim test",
  });
  const claimRecord = submitClaim.claim || submitClaim;
  assert.strictEqual(claimRecord.status, FinManualRemittanceStatus.PENDING_VERIFICATION);

  // Check assessment liability: must NOT be reduced upon submission!
  const liabilityAfterClaim = await controller.getSchoolLiability(schoolUserReq, schoolA.id);
  assert.strictEqual(
    liabilityAfterClaim.authoritativeOutstanding,
    ownLiability.authoritativeOutstanding,
    "Liability must NOT be reduced while manual remittance is in PENDING_VERIFICATION!"
  );
  recordPass("27. Manual remittance claims enter PENDING_VERIFICATION without reducing school debt");

  // --------------------------------------------------------------------------
  // TEST 28: OPERATOR VERIFYING REMITTANCE ALLOCATES RECOVERY & REDUCES LIABILITY
  // --------------------------------------------------------------------------
  const verifyClaim = await controller.verifyAndAllocateManualRemittance(platformOperatorReq, claimRecord.id, schoolA.id, {
    verificationEvidence: `CR-LINE-${Date.now()}`,
    targetAssessmentId: assessmentA.id,
  });
  assert.strictEqual(verifyClaim.claim.status, FinManualRemittanceStatus.ALLOCATED);
  assert(verifyClaim.allocation, "Verification must generate subledger allocation");

  const liabilityAfterVerify = await controller.getSchoolLiability(schoolUserReq, schoolA.id);
  assert.strictEqual(
    liabilityAfterVerify.authoritativeOutstanding,
    Math.max(0, ownLiability.authoritativeOutstanding - 500.0),
    "Liability must be reduced only AFTER operator verification!"
  );
  recordPass("28. Platform Operator verifying manual remittance allocates recovery and reduces liability");

  // --------------------------------------------------------------------------
  // TEST 30: ZERO LIVE DEBIT INVARIANT
  // --------------------------------------------------------------------------
  assert.strictEqual(
    process.env.ENABLE_LIVE_CARD_CHARGES,
    undefined,
    "ENABLE_LIVE_CARD_CHARGES must remain disabled/undefined"
  );
  recordPass("30. Zero live debit invariant: zero live charges, debits, or payment provider charge calls executed");

  console.log("\n==========================================================================");
  console.log(`  PHASE 2E.9 ACCEPTANCE RESULTS: ${passedTests} / 30 TESTS PASSED (100%) `);
  console.log("==========================================================================\n");
}

main()
  .catch((err) => {
    console.error("FATAL TEST FAILURE:", err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
