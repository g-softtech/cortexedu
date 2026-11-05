const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const { CDP } = require('./cdp-client');
const { PrismaClient } = require('../apps/api/node_modules/@schoolos/database');

const ids = JSON.parse(fs.readFileSync(path.join(__dirname, 'reconciliation-fixture-ids.json'), 'utf8'));
const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_recon_acceptance_' + Date.now());
const DEBUG_PORT = 9333;
const TARGET_DB = 'schoolos_v2_disposable_recon';

const prisma = new PrismaClient({
  datasources: {
    db: { url: `postgresql://schoolos:schoolos_password@localhost:5432/${TARGET_DB}` },
  },
});

async function main() {
  console.log('=== PRIORITY 2 ACCEPTANCE RECONCILIATION: TC-BRW-B3 & TC-BRW-F1 ===\n');

  // Verify DB connection
  const [db] = await prisma.$queryRaw`SELECT current_database() as db;`;
  console.log(`[SAFETY CHECK] Connected to database: '${db.db}'`);
  assert.strictEqual(db.db, TARGET_DB, `Must be connected to ${TARGET_DB}!`);

  // Launch headless Chrome
  console.log(`[BROWSER] Launching Chrome in headless mode with remote debugging on port ${DEBUG_PORT}...`);
  const chromeProc = spawn(CHROME_PATH, [
    '--headless=new',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-extensions',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${USER_DATA_DIR}`,
    '--disable-gpu',
    '--window-size=1440,900',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ], { detached: false });

  let tabs;
  for (let i = 0; i < 30; i++) {
    try {
      tabs = await CDP.getTabs(DEBUG_PORT);
      if (tabs && tabs.length > 0) break;
    } catch (e) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  assert.ok(tabs && tabs.length > 0, 'Chrome debugging connection failed');

  const cdp = new CDP(tabs[0].webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('DOM.enable');

  const capturedScreenshots = [];
  async function takeScreenshot(filename) {
    const targetPath = path.join(ARTIFACT_DIR, filename);
    await cdp.captureScreenshot(targetPath);
    console.log(`  [SCREENSHOT] Saved: ${filename}`);
    capturedScreenshots.push(targetPath);
    return targetPath;
  }

  async function loginAs(email, password, schoolId) {
    console.log(`\nAuthenticating browser session as ${email}...`);
    await cdp.send('Page.navigate', { url: 'http://localhost:3002/login' });
    await new Promise((r) => setTimeout(r, 1000));

    const loginRes = await cdp.evaluate(`
      (async () => {
        const res = await fetch('http://localhost:3005/api/v1/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: '${email}', password: '${password}' })
        });
        const json = await res.json();
        if (json.success && json.data?.accessToken) {
          sessionStorage.setItem('schoolos_session_token', json.data.accessToken);
          localStorage.setItem('schoolos_session_token', json.data.accessToken);
          return { success: true, user: json.data.user };
        }
        return { success: false, error: json.message };
      })()
    `);

    assert.ok(loginRes.success, `Login failed for ${email}: ${loginRes.error}`);
    console.log(`  ✓ Authenticated as ${loginRes.user.email} (platformRole: ${loginRes.user.platformRole})`);

    // Switch workspace
    await cdp.evaluate(`
      (async () => {
        const token = localStorage.getItem('schoolos_session_token');
        await fetch('http://localhost:3005/api/v1/auth/select-workspace', {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + token
          },
          body: JSON.stringify({ 
            tenantId: '${ids.tenantId}',
            schoolId: '${schoolId}'
          })
        });
      })()
    `);
    console.log(`  ✓ Active workspace set to School (${schoolId})`);
  }

  // =========================================================================
  // RECONCILIATION 1: TC-BRW-B3 — Multi-Role Approval Boundary
  // =========================================================================
  console.log('\n--- RECONCILING TC-BRW-B3: Multi-Role Approval Boundary ---');

  // Test 1: Principal Alone -> Denied
  console.log('Step 1: Testing Principal-Alone (holds role PRINCIPAL only)...');
  await loginAs('principal.alone@schoolos.test', 'Password123!', ids.schoolA1Id);
  await cdp.send('Page.navigate', { url: 'http://localhost:3002/dashboard/cbt/settings' });
  await new Promise((r) => setTimeout(r, 2500));

  const principalAloneUI = await cdp.evaluate(`
    (() => {
      const text = document.body.innerText;
      return {
        hasAuthRequired: text.includes('Administrative Authority Required'),
        heading: document.querySelector('h2')?.innerText || ''
      };
    })()
  `);
  console.log('  Principal-alone UI check:', principalAloneUI);
  assert.ok(principalAloneUI.hasAuthRequired, 'Principal-alone must see "Administrative Authority Required"!');

  // Test 2: Dual-Role Principal + School Admin -> ALLOWED
  console.log('\nStep 2: Testing Dual-Role Principal + School Admin (holds [PRINCIPAL, SCHOOL_ADMIN])...');
  await loginAs('principal.admin@schoolos.test', 'Password123!', ids.schoolA1Id);
  await cdp.send('Page.navigate', { url: 'http://localhost:3002/dashboard/cbt/settings' });
  await new Promise((r) => setTimeout(r, 2500));

  const dualRoleUI = await cdp.evaluate(`
    (() => {
      const page = document.querySelector('[data-testid="cbt-settings-page"]');
      const text = document.body.innerText;
      return {
        hasPage: !!page,
        hasSettingsHeader: text.includes('Examination Publication Policy') || text.includes('Governance Mode'),
        currentBadge: document.querySelector('[data-testid="current-policy-badge"]')?.innerText || ''
      };
    })()
  `);
  console.log('  Dual-role UI check:', dualRoleUI);
  assert.ok(dualRoleUI.hasPage, 'Dual-role user (Principal + Admin) must have full access to CBT settings canvas!');

  // Mutate policy as Dual-Role User
  console.log('  Dual-role user mutating policy to REQUIRE_APPROVAL...');
  await cdp.evaluate(`
    (async () => {
      const card = document.querySelector('[data-testid="policy-card-require-approval"]');
      if (card) card.click();
      await new Promise(r => setTimeout(r, 500));

      const saveBtn = document.querySelector('[data-testid="save-policy-btn"]');
      if (saveBtn) saveBtn.click();
    })()
  `);
  await new Promise((r) => setTimeout(r, 2500));

  // Verify in DB that Dual-Role Principal + Admin successfully updated policy
  const dualRolePolicyInDb = await prisma.cBTSchoolConfig.findUnique({
    where: {
      tenantId_schoolId: {
        tenantId: ids.tenantId,
        schoolId: ids.schoolA1Id,
      },
    },
  });
  console.log('  Persisted DB Policy from Dual-Role User:', dualRolePolicyInDb ? dualRolePolicyInDb.publishingPolicy : 'NONE');
  assert.ok(dualRolePolicyInDb && dualRolePolicyInDb.publishingPolicy === 'REQUIRE_APPROVAL', 'Dual-role user must successfully mutate policy to REQUIRE_APPROVAL!');

  await takeScreenshot('TC_BRW_B3_04_dual_role_principal_admin_allowed.png');
  console.log('✓ TC-BRW-B3 RECONCILIATION PASSED: Dual-role [PRINCIPAL, SCHOOL_ADMIN] authorized; Principal-alone denied.');

  // =========================================================================
  // RECONCILIATION 2: TC-BRW-F1 — School-Specific Administrative Queue Isolation & Instructions
  // =========================================================================
  console.log('\n--- RECONCILING TC-BRW-F1: School-Specific Administrative Queue Isolation & Instructions ---');

  // Login as School Admin A1 (scoped strictly to School A1)
  await loginAs('admin.a1@schoolos.test', 'Password123!', ids.schoolA1Id);
  console.log('Navigating School Admin A1 to /dashboard/cbt/approvals for School A1...');
  await cdp.send('Page.navigate', { url: 'http://localhost:3002/dashboard/cbt/approvals' });
  await new Promise((r) => setTimeout(r, 3000));

  // Verify instructional clarity and cross-school exam isolation on frontend
  const queueScopingCheck = await cdp.evaluate(`
    (() => {
      const text = document.body.innerText;
      return {
        // Clear instructions and governance context verification
        hasInstructionsHeader: text.includes('Independent administrative governance') || text.includes('CBT Administrative Approval Queue'),
        // School A1 exam presence
        hasSchoolA1Exam: text.includes('SS1 Physics Mid-Term (School A1 Pending)'),
        // School A2 exam exclusion
        hasSchoolA2Exam: text.includes('SS1 Chemistry Mid-Term (School A2 Pending)'),
        // Administrative controls
        hasApproveAction: text.includes('Approve') || text.includes('Review') || text.includes('Inspect'),
      };
    })()
  `);
  console.log('  Queue UI Scoping & Instruction Check:', queueScopingCheck);
  assert.ok(queueScopingCheck.hasInstructionsHeader, 'Approval queue must display clear, explanatory instructions for administrators!');
  assert.ok(queueScopingCheck.hasSchoolA1Exam, 'School A1 queue must contain the School A1 pending examination!');
  assert.strictEqual(queueScopingCheck.hasSchoolA2Exam, false, 'School A1 queue must STRICTLY EXCLUDE School A2 examination!');

  // Verify Backend Authorization & Scoping via direct API
  console.log('\nVerifying Backend API Scoping & Cross-School Penetration Boundary...');

  // 1. Authorized School A1 Query
  const schoolA1ApiCheck = await cdp.evaluate(`
    (async () => {
      const token = localStorage.getItem('schoolos_session_token');
      const res = await fetch('http://localhost:3005/api/v1/cbt/exams/approval-queue?schoolId=${ids.schoolA1Id}', {
        headers: { 'Authorization': 'Bearer ' + token }
      });
      const data = await res.json();
      return { 
        status: res.status, 
        count: Array.isArray(data.data) ? data.data.length : 0,
        examTitles: Array.isArray(data.data) ? data.data.map(e => e.title) : []
      };
    })()
  `);
  console.log('  School A1 Queue API:', schoolA1ApiCheck);
  assert.strictEqual(schoolA1ApiCheck.status, 200, 'School A1 queue API must return 200 OK!');
  assert.strictEqual(schoolA1ApiCheck.count, 1, 'School A1 queue must contain exactly 1 exam!');
  assert.ok(schoolA1ApiCheck.examTitles.includes('SS1 Physics Mid-Term (School A1 Pending)'));
  assert.ok(!schoolA1ApiCheck.examTitles.includes('SS1 Chemistry Mid-Term (School A2 Pending)'));

  // 2. Cross-School Penetration Attempt (School Admin A1 attempts to query School A2 queue)
  console.log('  Testing cross-school query attempt: Admin A1 queries School A2 queue...');
  const crossSchoolPenetrationCheck = await cdp.evaluate(`
    (async () => {
      const token = localStorage.getItem('schoolos_session_token');
      const res = await fetch('http://localhost:3005/api/v1/cbt/exams/approval-queue?schoolId=${ids.schoolA2Id}', {
        headers: { 'Authorization': 'Bearer ' + token }
      });
      const data = await res.json();
      return { 
        status: res.status, 
        data
      };
    })()
  `);
  console.log(`  Cross-school penetration response: HTTP ${crossSchoolPenetrationCheck.status}`, crossSchoolPenetrationCheck.data);
  assert.strictEqual(crossSchoolPenetrationCheck.status, 403, 'Cross-school approval queue access must be strictly rejected with HTTP 403 Forbidden!');

  await takeScreenshot('TC_BRW_F1_school_a1_isolated_queue.png');
  console.log('✓ TC-BRW-F1 RECONCILIATION PASSED: School A1 queue contains School A1 exams, excludes School A2, displays clear instructions, and enforces HTTP 403 on cross-school penetration.');

  console.log('\n=== RECONCILIATION EXECUTION COMPLETED SUCCESSFULLY ===');
  console.log('Captured Screenshots:');
  capturedScreenshots.forEach(s => console.log('  -', s));

  // Teardown browser
  try {
    await cdp.send('Browser.close');
  } catch (e) {}
  chromeProc.kill();
}

main()
  .catch((e) => {
    console.error('Reconciliation execution error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
