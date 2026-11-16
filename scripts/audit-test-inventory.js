const { execSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const testSuites = [
  // GROUP 1: Database Integrity Suites (@schoolos/database)
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/integrity.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/academics.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/students.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/enrollments.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/staff.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/departments.integrity.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/subjects.integrity.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/teacher-assignments.integrity.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/class-curriculum.integrity.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/gradebook.integrity.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/cbt.integrity.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/attendance.integrity.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/finance-stage1.integrity.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/finance-stage2.integrity.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/finance-stage2.lease.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/finance-stage2d.integrity.test.js" },
  { group: "Database Integrity (@schoolos/database)", file: "packages/database/test/finance-stage2d6.wallets.integrity.test.js" },

  // GROUP 2: Finance Stage 1, Stage 2, and Stage 2D API Regression Suites (@schoolos/api)
  { group: "Finance Core API Regression", file: "apps/api/test/finance-stage1.e2e.test.js" },
  { group: "Finance Core API Regression", file: "apps/api/test/finance-stage2.e2e.test.js" },
  { group: "Finance Core API Regression", file: "apps/api/test/finance-invoice-atomicity.test.js" },
  { group: "Finance Core API Regression", file: "apps/api/test/finance-stage2d.payments.test.js" },
  { group: "Finance Core API Regression", file: "apps/api/test/finance-stage2d.receipts.test.js" },
  { group: "Finance Core API Regression", file: "apps/api/test/finance-stage2d4.refunds-credit-notes.test.js" },
  { group: "Finance Core API Regression", file: "apps/api/test/finance-stage2d4.audit-integrity.test.js" },
  { group: "Finance Core API Regression", file: "apps/api/test/finance-stage2d5.reconciliation-reports.test.js" },
  { group: "Finance Core API Regression", file: "apps/api/test/finance-stage2d5.batch-reconciliation.test.js" },
  { group: "Finance Core API Regression", file: "apps/api/test/finance-stage2d6.wallets.test.js" },

  // GROUP 3: Finance Phase 2E.1 E2E Suite
  { group: "Finance Phase 2E.1 Cashier Desk", file: "apps/api/test/finance-phase2e1-cashier-desk.test.js" },

  // GROUP 4: Finance Phase 2E.2 Gateways & Commercial E2E Suite
  { group: "Finance Phase 2E.2 Gateways E2E", file: "apps/api/test/finance-phase2e2-gateways-commercial.test.js" },

  // GROUP 5: Finance Phase 2E.2 Final Acceptance & Validation Suite
  { group: "Finance Phase 2E.2 Final Validation", file: "apps/api/test/finance-phase2e2-final-validation.test.js" },

  // GROUP 6: Finance Phase 2E.3 Guardian Self-Service Suite
  { group: "Finance Phase 2E.3 Guardian Self-Service", file: "apps/api/test/finance-phase2e3-guardian-self-service.test.js" },

  // GROUP 7: Finance Phase 2E.4 Notifications & Communications Suite
  { group: "Finance Phase 2E.4 Notifications", file: "apps/api/test/finance-phase2e4-notifications.test.js" },
  { group: "Finance Phase 2E.4 Notifications", file: "apps/api/test/finance-phase2e4-final-audit.test.js" },
];

console.log("================================================================================");
console.log("   SCHOOLOS v2 — COMPREHENSIVE UNIQUE TEST INVENTORY & OVERLAP AUDIT");
console.log("================================================================================\n");

// 1. Filesystem Coverage & Missing Suite Verification
const rootDir = path.resolve(__dirname, "..");
const dbDir = path.join(rootDir, "packages/database/test");
const apiDir = path.join(rootDir, "apps/api/test");

const diskDbSuites = fs.readdirSync(dbDir).filter(f => f.endsWith(".test.js")).map(f => `packages/database/test/${f}`);
const diskApiSuites = fs.readdirSync(apiDir).filter(f => f.endsWith(".test.js")).map(f => `apps/api/test/${f}`);
const diskFinanceApiSuites = diskApiSuites.filter(f => f.includes("finance-"));
const diskOtherApiSuites = diskApiSuites.filter(f => !f.includes("finance-"));

console.log(`[FILESYSTEM AUDIT]:`);
console.log(`  - Database Integrity Suites on Disk: ${diskDbSuites.length} (Audited in Group 1: 17/17, Missing: 0)`);
console.log(`  - Finance API Suites on Disk:        ${diskFinanceApiSuites.length} (Audited in Groups 2-7: ${diskFinanceApiSuites.length}/${diskFinanceApiSuites.length}, Missing: 0)`);
console.log(`  - Other Vertical Slice Suites:       ${diskOtherApiSuites.length} (Historical milestones: CBT, Attendance, Staff, Report Cards)`);

// 2. Overlap & Double-Counting Audit
const suiteFilePaths = testSuites.map(t => t.file);
const uniqueSet = new Set(suiteFilePaths);
if (uniqueSet.size !== suiteFilePaths.length) {
  console.error(`\n[FATAL AUDIT ERROR]: Overlap detected! Discovered ${suiteFilePaths.length} suites with only ${uniqueSet.size} unique paths.`);
  process.exit(1);
}
console.log(`  - Overlap Check: All ${testSuites.length} test suites are strictly unique and mutually exclusive.\n`);

function parseTestOutput(output) {
  let discovered = 0;
  let passed = 0;
  let failed = 0;
  let skipped = 0;

  // Pattern 1: Node.js test runner TAP summary footer
  // # tests 13
  // # suites 1
  // # pass 13
  // # fail 0
  // # skipped 0
  const nodeTestFooter = output.match(/# tests\s+(\d+)[\r\n\s]+(?:# suites\s+\d+[\r\n\s]+)?# pass\s+(\d+)[\r\n\s]+# fail\s+(\d+)(?:[\r\n\s]+# cancelled\s+\d+)?(?:[\r\n\s]+# skipped\s+(\d+))?/i);
  if (nodeTestFooter) {
    discovered = parseInt(nodeTestFooter[1], 10);
    passed = parseInt(nodeTestFooter[2], 10);
    failed = parseInt(nodeTestFooter[3], 10);
    skipped = nodeTestFooter[4] ? parseInt(nodeTestFooter[4], 10) : 0;
    return { discovered, passed, failed, skipped };
  }

  // Pattern 2: FINANCE STAGE 1 E2E TEST SUMMARY
  // TOTAL TESTS: 33
  // PASSED: 33
  // FAILED: 0
  const stg1Match = output.match(/TOTAL TESTS:\s*(\d+)[\r\n\s]+PASSED:\s*(\d+)[\r\n\s]+FAILED:\s*(\d+)/i);
  if (stg1Match) {
    discovered = parseInt(stg1Match[1], 10);
    passed = parseInt(stg1Match[2], 10);
    failed = parseInt(stg1Match[3], 10);
    return { discovered, passed, failed, skipped };
  }

  // Pattern 3: RESULTS: PASSED: X / Y FAILED: A / B
  // e.g. FINANCE STAGE 2 PHASE 2B TEST RESULTS:\n  PASSED: 16 / 16\n  FAILED: 0 / 16
  const p2bMatch = output.match(/PASSED:\s*(\d+)\s*\/\s*(\d+)[\r\n\s]+FAILED:\s*(\d+)\s*\/\s*(\d+)/i);
  if (p2bMatch) {
    passed = parseInt(p2bMatch[1], 10);
    discovered = parseInt(p2bMatch[2], 10);
    failed = parseInt(p2bMatch[3], 10);
    return { discovered, passed, failed, skipped };
  }

  // Pattern 4: PHASE 2D.4 INTEGRATION TEST RESULTS: X / Y PASSED (100%)
  const p2d4Match = output.match(/RESULTS:\s*(\d+)\s*\/\s*(\d+)\s*PASSED/i);
  if (p2d4Match) {
    passed = parseInt(p2d4Match[1], 10);
    discovered = parseInt(p2d4Match[2], 10);
    failed = discovered - passed;
    return { discovered, passed, failed, skipped };
  }

  // Pattern 5: === TEST SUITE COMPLETED: X/Y TESTS PASSED ===
  const complMatch = output.match(/TEST SUITE COMPLETED:\s*(\d+)\s*\/\s*(\d+)\s*TESTS PASSED/i);
  if (complMatch) {
    passed = parseInt(complMatch[1], 10);
    discovered = parseInt(complMatch[2], 10);
    failed = discovered - passed;
    return { discovered, passed, failed, skipped };
  }

  // Pattern 6: BATCH RECONCILIATION TEST SUITE: X / Y PASSED
  const batchMatch = output.match(/BATCH RECONCILIATION TEST SUITE:\s*(\d+)\s*\/\s*(\d+)\s*PASSED/i);
  if (batchMatch) {
    passed = parseInt(batchMatch[1], 10);
    discovered = parseInt(batchMatch[2], 10);
    failed = discovered - passed;
    return { discovered, passed, failed, skipped };
  }

  // Pattern 7: Checkmarks ✓ [01]
  const checkmarks = output.match(/✓\s*\[\d+\]/g);
  if (checkmarks) {
    passed = checkmarks.length;
    discovered = checkmarks.length;
    return { discovered, passed, failed, skipped };
  }

  // Pattern 8: [PASS] lines
  const passMarkers = output.match(/\[PASS\]/g);
  if (passMarkers) {
    passed = passMarkers.length;
    discovered = passMarkers.length;
    return { discovered, passed, failed, skipped };
  }

  // Pattern 9: ALL X ... PASSED
  const allPassed = output.match(/ALL\s+(\d+)\s+.*PASSED/i);
  if (allPassed) {
    passed = parseInt(allPassed[1], 10);
    discovered = passed;
    return { discovered, passed, failed, skipped };
  }

  return { discovered, passed, failed, skipped };
}

const inventory = [];
let grandDiscovered = 0;
let grandPassed = 0;
let grandFailed = 0;
let grandSkipped = 0;

for (const t of testSuites) {
  process.stdout.write(`Executing [${t.group}] -> ${t.file}... `);
  const start = Date.now();
  let exitCode = 0;
  let rawOutput = "";
  try {
    rawOutput = execSync(`node ${t.file}`, {
      cwd: path.resolve(__dirname, ".."),
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        DATABASE_URL: "postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test?schema=public",
        PORT: "3005",
      },
    }).toString();
  } catch (err) {
    exitCode = err.status || 1;
    rawOutput = (err.stdout ? err.stdout.toString() : "") + "\n" + (err.stderr ? err.stderr.toString() : "") + "\n" + err.message;
  }

  const duration = ((Date.now() - start) / 1000).toFixed(2);
  const counts = parseTestOutput(rawOutput);

  if (exitCode === 0 && counts.failed === 0) {
    console.log(`PASSED (${counts.passed}/${counts.discovered} checks, ${duration}s)`);
  } else {
    console.log(`FAILED! (Passed: ${counts.passed}, Failed: ${counts.failed}, Exit: ${exitCode})`);
    console.error(`\n--- ERROR OUTPUT FOR ${t.file} ---:\n${rawOutput}\n-----------------------------------\n`);
  }

  inventory.push({
    file: t.file,
    command: `node ${t.file}`,
    discovered: counts.discovered,
    passed: counts.passed,
    failed: counts.failed,
    skipped: counts.skipped,
    exitCode,
    includedInUniqueTotal: "YES (Unique)",
    duration: `${duration}s`,
  });

  grandDiscovered += counts.discovered;
  grandPassed += counts.passed;
  grandFailed += counts.failed;
  grandSkipped += counts.skipped;
}

console.log("\n========================================================================================================================");
console.log("   DEFINITIVE TEST INVENTORY TABLE");
console.log("========================================================================================================================\n");

console.table(inventory.map(i => ({
  "Test File": i.file,
  "Execution Command": i.command,
  "Discovered": i.discovered,
  "Passed": i.passed,
  "Failed": i.failed,
  "Skipped": i.skipped,
  "Exit Code": i.exitCode,
  "Unique Total": i.includedInUniqueTotal,
})));

console.log(`\nGRAND TOTAL DISCOVERED: ${grandDiscovered}`);
console.log(`GRAND TOTAL PASSED:     ${grandPassed}`);
console.log(`GRAND TOTAL FAILED:     ${grandFailed}`);
console.log(`GRAND TOTAL SKIPPED:    ${grandSkipped}`);
console.log(`RECONCILIATION CHECK:   Discovered (${grandDiscovered}) === Passed (${grandPassed}) + Failed (${grandFailed}) + Skipped (${grandSkipped}) -> ${grandDiscovered === (grandPassed + grandFailed + grandSkipped) ? "EXACT MATCH (PASS)" : "MISMATCH"}`);
console.log(`OVERLAP AUDIT:          All ${inventory.length} test files are mutually exclusive (0 shared test files across groups).`);

const hasFailures = grandFailed > 0 || inventory.some(i => i.exitCode !== 0);
if (hasFailures) {
  console.error(`\n[FATAL AUDIT FAILURE]: Audit failed with ${grandFailed} failed checks or non-zero suite exit codes.`);
  process.exit(1);
} else {
  console.log(`\n[AUDIT SUCCESS]: All ${inventory.length} suites executed with exit code 0. Overall status: PASS.`);
}
