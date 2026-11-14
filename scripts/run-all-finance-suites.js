/**
 * Complete Finance Stage 2 Integrated Test Suite Runner & Exact Inventory
 */
const { execSync } = require('child_process');
const path = require('path');

const suites = [
  // Packages/Database
  { pkg: 'database', file: 'packages/database/test/finance-stage1.integrity.test.js', name: 'Stage 1 Core DB Integrity' },
  { pkg: 'database', file: 'packages/database/test/finance-stage2.integrity.test.js', name: 'Stage 2 Invoicing DB Integrity' },
  { pkg: 'database', file: 'packages/database/test/finance-stage2.lease.test.js', name: 'Stage 2 Invoicing Distributed Lease & Concurrency' },
  { pkg: 'database', file: 'packages/database/test/finance-stage2d.integrity.test.js', name: 'Stage 2D Payments/Receipts DB Integrity' },
  { pkg: 'database', file: 'packages/database/test/finance-stage2d6.wallets.integrity.test.js', name: 'Stage 2D.6 Wallets DB Integrity & 5-Term Conservation' },

  // Apps/API
  { pkg: 'api', file: 'apps/api/test/finance-stage1.e2e.test.js', name: 'Stage 1 Accounts & General Ledger E2E' },
  { pkg: 'api', file: 'apps/api/test/finance-stage2.e2e.test.js', name: 'Stage 2 Fee Structures & Invoicing E2E' },
  { pkg: 'api', file: 'apps/api/test/finance-invoice-atomicity.test.js', name: 'Stage 2 Invoicing Atomicity & Idempotency' },
  { pkg: 'api', file: 'apps/api/test/finance-stage2d.payments.test.js', name: 'Stage 2D Payments & Allocations E2E' },
  { pkg: 'api', file: 'apps/api/test/finance-stage2d.receipts.test.js', name: 'Stage 2D Receipts & Branded Printing E2E' },
  { pkg: 'api', file: 'apps/api/test/finance-stage2d4.refunds-credit-notes.test.js', name: 'Stage 2D.4 Refunds & Credit Notes E2E' },
  { pkg: 'api', file: 'apps/api/test/finance-stage2d4.audit-integrity.test.js', name: 'Stage 2D.4 Audit Integrity & Anti-Tampering' },
  { pkg: 'api', file: 'apps/api/test/finance-stage2d5.reconciliation-reports.test.js', name: 'Stage 2D.5 Reconciliation & Subledger Audit Reports E2E' },
  { pkg: 'api', file: 'apps/api/test/finance-stage2d5.batch-reconciliation.test.js', name: 'Stage 2D.5 All-or-Nothing Batch Reconciliation' },
  { pkg: 'api', file: 'apps/api/test/finance-stage2d6.wallets.test.js', name: 'Stage 2D.6 Family Wallets E2E & Scenarios A & B' },

  // Apps/Web
  { pkg: 'web', file: 'apps/web/test/finance-fee-structures.frontend.test.mjs', name: 'Web Fee Structures Frontend Unit Tests' },
  { pkg: 'web', file: 'apps/web/test/finance-invoicing.frontend.test.mjs', name: 'Web Invoicing Frontend Unit Tests' },
  { pkg: 'web', file: 'apps/web/test/finance-receipts.frontend.test.mjs', name: 'Web Receipts Frontend Unit Tests' },
  { pkg: 'web', file: 'apps/web/test/finance-refunds-credit-notes.frontend.test.mjs', name: 'Web Refunds & Credit Notes Frontend Unit Tests' },
  { pkg: 'web', file: 'apps/web/test/finance-reconciliation-reports.frontend.test.mjs', name: 'Web Reconciliation & Audit Frontend Unit Tests' },
  { pkg: 'web', file: 'apps/web/test/finance-wallets.frontend.test.mjs', name: 'Web Family Wallets Frontend Unit Tests' },
];

console.log('=============================================================================');
console.log('   SCHOOLOS v2 — FINANCE STAGE 2 INTEGRATED TEST SUITE EXECUTION & INVENTORY');
console.log('=============================================================================\n');

const results = [];
let totalPassed = 0;
let totalFailed = 0;

for (const suite of suites) {
  process.stdout.write(`Executing: ${suite.name} (${suite.file})... `);
  const start = Date.now();
  try {
    const output = execSync(`node ${suite.file}`, {
      cwd: path.resolve(__dirname, '..'),
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        DATABASE_URL: 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test',
      },
    }).toString();

    const duration = ((Date.now() - start) / 1000).toFixed(2);

    let passCount = 0;
    let failCount = 0;

    // 1. Check custom "RESULTS: X / Y PASSED" or "AUDIT COMPLETED: X / Y PASSED"
    const slashPassMatch = output.match(/(\d+)\s*\/\s*(\d+)\s*PASSED/i);
    if (slashPassMatch) {
      passCount = parseInt(slashPassMatch[1], 10);
    }

    // 2. Check "TEST SUITE COMPLETED: X/Y TESTS PASSED"
    if (passCount === 0) {
      const completedMatch = output.match(/TEST SUITE COMPLETED:\s*(\d+)\/(\d+)\s*TESTS PASSED/i);
      if (completedMatch) {
        passCount = parseInt(completedMatch[1], 10);
      }
    }

    // 3. Check custom "PASSED: X"
    if (passCount === 0) {
      const customMatch = output.match(/PASSED:\s*(\d+)/i);
      if (customMatch) {
        passCount = parseInt(customMatch[1], 10);
        const failMatch = output.match(/FAILED:\s*(\d+)/i);
        if (failMatch) failCount = parseInt(failMatch[1], 10);
      }
    }

    // 4. Check TAP "# pass X"
    if (passCount === 0) {
      const passMatches = output.match(/# pass (\d+)/g);
      if (passMatches && passMatches.length > 0) {
        const last = passMatches[passMatches.length - 1];
        passCount = parseInt(last.replace('# pass ', ''), 10);
      }
    }

    if (failCount === 0) {
      const failMatches = output.match(/# fail (\d+)/g);
      if (failMatches && failMatches.length > 0) {
        const last = failMatches[failMatches.length - 1];
        failCount = parseInt(last.replace('# fail ', ''), 10);
      }
    }

    // 5. Check "✓ PASS" lines
    if (passCount === 0) {
      const checkPassMatches = output.match(/✓\s+PASS/g);
      if (checkPassMatches) passCount = checkPassMatches.length;
    }

    // 6. Check "ok \d+" lines
    if (passCount === 0) {
      const okLines = output.split('\n').filter(l => l.trim().match(/^ok\s+\d+/));
      if (okLines.length > 0) passCount = okLines.length;
    }

    console.log(`PASS (${passCount} tests, ${duration}s)`);
    results.push({ ...suite, passed: passCount, failed: failCount, duration, status: 'PASS' });
    totalPassed += passCount;
    totalFailed += failCount;
  } catch (err) {
    const duration = ((Date.now() - start) / 1000).toFixed(2);
    console.log(`FAIL (${duration}s)`);
    console.error(err.stdout ? err.stdout.toString() : err.message);
    results.push({ ...suite, passed: 0, failed: 1, duration, status: 'FAIL', error: err.message });
    totalFailed += 1;
  }
}

console.log('\n=============================================================================');
console.log('                           INVENTORY SUMMARY SCORECARD');
console.log('=============================================================================');
console.log(
  'Package'.padEnd(10) +
  ' | ' + 'Suite Name'.padEnd(52) +
  ' | ' + 'Passed'.padStart(7) +
  ' | ' + 'Failed'.padStart(7) +
  ' | ' + 'Time'.padStart(7) +
  ' | Status'
);
console.log('-'.repeat(96));

for (const r of results) {
  console.log(
    r.pkg.padEnd(10) +
    ' | ' + r.name.padEnd(52) +
    ' | ' + String(r.passed).padStart(7) +
    ' | ' + String(r.failed).padStart(7) +
    ' | ' + (r.duration + 's').padStart(7) +
    ' | ' + r.status
  );
}
console.log('-'.repeat(96));
console.log(
  'GRAND TOTAL'.padEnd(10) +
  ' | ' + `${results.length} Test Suites Audited`.padEnd(52) +
  ' | ' + String(totalPassed).padStart(7) +
  ' | ' + String(totalFailed).padStart(7) +
  ' | ' + ''.padStart(7) +
  ' | ' + (totalFailed === 0 ? 'ALL PASS (100%)' : 'FAILURES DETECTED')
);
console.log('=============================================================================\n');
