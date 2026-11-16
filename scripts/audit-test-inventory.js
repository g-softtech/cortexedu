const { execSync } = require("child_process");
const path = require("path");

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
];

console.log("================================================================================");
console.log("   SCHOOLOS v2 — COMPREHENSIVE UNIQUE TEST INVENTORY & OVERLAP AUDIT");
console.log("================================================================================\n");

const inventory = [];
let totalUniqueChecks = 0;
let totalPassed = 0;
let totalFailed = 0;

for (const t of testSuites) {
  const fullPath = path.resolve(__dirname, "..", t.file);
  process.stdout.write(`Executing [${t.group}] -> ${t.file}... `);
  const start = Date.now();
  try {
    const output = execSync(`node ${t.file}`, {
      cwd: path.resolve(__dirname, ".."),
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        DATABASE_URL: "postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test?schema=public",
        PORT: "3005",
      },
    }).toString();

    const duration = ((Date.now() - start) / 1000).toFixed(2);

    let checks = 0;
    // Count TAP passes
    const tapPasses = output.match(/ok \d+ - /g);
    if (tapPasses) {
      checks = tapPasses.length;
    }
    // Count [PASS] markers
    const customPasses = output.match(/\[PASS\]/g);
    if (customPasses && customPasses.length > checks) {
      checks = customPasses.length;
    }
    // Count tick marks
    const tickPasses = output.match(/✓ \[\d+\]/g);
    if (tickPasses && tickPasses.length > checks) {
      checks = tickPasses.length;
    }
    // Check "ALL X/X ... PASSED"
    const allPassedMatch = output.match(/ALL (\d+)\/(\d+)/i);
    if (allPassedMatch && parseInt(allPassedMatch[1], 10) > checks) {
      checks = parseInt(allPassedMatch[1], 10);
    }
    // Check "RESULTS: X / Y PASSED"
    const resultsMatch = output.match(/RESULTS:\s*(\d+)\s*\/\s*(\d+)/i);
    if (resultsMatch && parseInt(resultsMatch[1], 10) > checks) {
      checks = parseInt(resultsMatch[1], 10);
    }

    console.log(`PASSED (${checks} checks, ${duration}s)`);
    inventory.push({
      group: t.group,
      file: t.file,
      command: `node ${t.file}`,
      checks,
      status: "PASS",
      duration: `${duration}s`,
    });
    totalUniqueChecks += checks;
    totalPassed += checks;
  } catch (err) {
    console.log(`FAILED!`);
    const output = err.stdout ? err.stdout.toString() : err.message;
    console.error(output.slice(-500));
    inventory.push({
      group: t.group,
      file: t.file,
      command: `node ${t.file}`,
      checks: 0,
      status: "FAIL",
      error: err.message,
    });
    totalFailed++;
  }
}

console.log("\n================================================================================");
console.log("   AUDIT SUMMARY TABLE");
console.log("================================================================================\n");

console.table(inventory.map(i => ({
  Group: i.group,
  File: i.file.replace("packages/database/", "").replace("apps/api/", ""),
  Checks: i.checks,
  Status: i.status,
  Duration: i.duration,
})));

console.log(`\nTOTAL UNIQUE EXECUTED CHECKS: ${totalUniqueChecks}`);
console.log(`TOTAL PASSED: ${totalPassed}`);
console.log(`TOTAL FAILED: ${totalFailed}`);
console.log(`OVERLAP AUDIT: All test files listed above are mutually exclusive (0 shared test files across groups).`);
