/**
 * SchoolOS v2 — Finance Phase 2E.9
 * Dual Financial Portals (School Owner & Platform Owner)
 * Headless Chrome + CDP Browser Acceptance Test Suite
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const http = require('http');
const { CDP } = require('./cdp-client');
const {
  PrismaClient,
  FinGatewayProvider,
  FinPaymentMethodOwnershipType,
  FinPaymentMethodStatus,
  FinPaymentMethodVerificationStatus,
  FinAllocationChannel,
  FinAllocationType,
  FinAllocationStatus,
  FinPaymentSettlementStatus,
  FinPlatformFeeStatus,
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
} = require('../packages/database');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const REPO_ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_fin_phase2e9_' + Date.now());
const DEBUG_PORT = 9370;
const TARGET_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
const DEV_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev';
const API_PORT = 3005;
const WEB_PORT = 3002;
const JWT_SECRET = 'schoolos-v2-local-dev-secret-key-32charsmin!';

const db = new PrismaClient({
  datasources: { db: { url: TARGET_DB_URL } },
});

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function checkPort(port, path = '/') {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}${path}`, (res) => {
      resolve(res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1500, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForPort(port, path = '/', timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await checkPort(port, path)) return true;
    await sleep(800);
  }
  return false;
}

function makeApiRequest(method, urlPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, `http://127.0.0.1:${API_PORT}`);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: { 'Content-Type': 'application/json' },
    };
    if (token) options.headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          const parsed = data ? JSON.parse(data) : {};
          resolve({ status: res.statusCode, headers: res.headers, data: parsed });
        } catch {
          resolve({ status: res.statusCode, headers: res.headers, raw: data });
        }
      });
    });
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

async function captureScreenshot(cdp, filename) {
  const result = await cdp.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: false,
  });
  const buffer = Buffer.from(result.data, 'base64');
  const artifactPath = path.join(ARTIFACT_DIR, filename);
  fs.writeFileSync(artifactPath, buffer);

  const repoPath = path.join(REPO_ROOT, filename);
  fs.writeFileSync(repoPath, buffer);

  console.log(`  📸 Screenshot captured: ${filename} (${buffer.length} bytes)`);
}

function killProcess(proc) {
  if (!proc || !proc.pid) return;
  try {
    spawn('taskkill', ['/pid', proc.pid.toString(), '/T', '/F'], { stdio: 'ignore' });
  } catch {}
}

async function main() {
  console.log('==========================================================================');
  console.log('  FINANCE PHASE 2E.9 — DUAL FINANCIAL PORTALS BROWSER ACCEPTANCE SUITE    ');
  console.log('==========================================================================\n');

  // 1. Safety check
  const devDb = new PrismaClient({ datasources: { db: { url: DEV_DB_URL } } });
  const devTables = await devDb.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  console.log(`[SAFETY] schoolos_v2_dev table count: ${devTables.length}`);
  assert.strictEqual(devTables.length, 21, 'Development database must remain frozen at 21 tables!');
  await devDb.$disconnect();

  // 2. Identify School & User
  const bursarUser = await db.user.findFirst({
    where: { email: 'bursar@springfield.edu' },
    include: { schoolAccess: true },
  });
  assert.ok(bursarUser, 'Bursar user must exist');
  const schoolId = bursarUser.schoolAccess[0]?.schoolId;
  const school = await db.school.findUnique({ where: { id: schoolId } });
  const tenantId = school.tenantId;

  const adminUser = await db.user.findFirst({
    where: { platformRole: { in: ['SUPER_ADMIN', 'PLATFORM_OPERATOR'] } },
  });
  assert.ok(adminUser, 'Admin user must exist');
  await db.user.update({
    where: { id: adminUser.id },
    data: { passwordHash: bursarUser.passwordHash },
  });

  let term = await db.academicTerm.findFirst({ where: { schoolId } });
  if (!term) {
    let year = await db.academicYear.findFirst({ where: { schoolId } });
    if (!year) {
      year = await db.academicYear.create({
        data: {
          tenantId,
          schoolId,
          name: '2026/2027',
          code: `AY-P9-${Date.now()}`,
          startDate: new Date('2026-09-01'),
          endDate: new Date('2027-07-31'),
          isCurrent: true,
        },
      });
    }
    term = await db.academicTerm.create({
      data: {
        tenantId,
        schoolId,
        academicYearId: year.id,
        name: 'First Term 2026/2027',
        code: `TERM-P9-${Date.now()}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        isCurrent: true,
      },
    });
  }

  // 3. Seed Students & Assessments if needed
  console.log('[FIXTURES] Ensuring active student assessments and payment methods for Springfield High...');
  let student1 = await db.student.findFirst({ where: { schoolId, firstName: 'Bart' } });
  if (!student1) {
    student1 = await db.student.create({
      data: {
        tenantId,
        schoolId,
        firstName: 'Bart',
        lastName: 'Simpson',
        studentNumber: `STU-SP-001`,
        status: 'ACTIVE',
      },
    });
  }

  let student2 = await db.student.findFirst({ where: { schoolId, firstName: 'Lisa' } });
  if (!student2) {
    student2 = await db.student.create({
      data: {
        tenantId,
        schoolId,
        firstName: 'Lisa',
        lastName: 'Simpson',
        studentNumber: `STU-SP-002`,
        status: 'ACTIVE',
      },
    });
  }

  let ass1 = await db.finPlatformFeeAssessment.findFirst({
    where: { schoolId, studentId: student1.id },
  });
  if (!ass1) {
    ass1 = await db.finPlatformFeeAssessment.create({
      data: {
        tenantId,
        schoolId,
        academicTermId: term.id,
        studentId: student1.id,
        policyVersion: 1,
        assessedAmount: 1000.0,
        recoveredAmount: 1000.0,
        outstandingAmount: 0.0,
        status: FinPlatformFeeStatus.FULLY_RECOVERED,
      },
    });
  }

  let ass2 = await db.finPlatformFeeAssessment.findFirst({
    where: { schoolId, studentId: student2.id },
  });
  if (!ass2) {
    ass2 = await db.finPlatformFeeAssessment.create({
      data: {
        tenantId,
        schoolId,
        academicTermId: term.id,
        studentId: student2.id,
        policyVersion: 1,
        assessedAmount: 1000.0,
        recoveredAmount: 400.0,
        outstandingAmount: 600.0,
        status: FinPlatformFeeStatus.PARTIALLY_RECOVERED,
      },
    });
  }

  // Seed allocation for student 1
  let alloc1 = await db.finPlatformFeeAllocation.findFirst({
    where: { schoolId, assessmentId: ass1.id },
  });
  if (!alloc1) {
    alloc1 = await db.finPlatformFeeAllocation.create({
      data: {
        tenantId,
        schoolId,
        assessmentId: ass1.id,
        studentId: student1.id,
        academicTermId: term.id,
        clientReference: `CLIENT-REF-P9-${Date.now()}`,
        allocatedAmount: 1000.0,
        assessmentAssessedAmount: 1000.0,
        assessmentBalanceBefore: 1000.0,
        assessmentBalanceAfter: 0.0,
        channel: FinAllocationChannel.GATEWAY_SPLIT,
        providerReference: `PAY-P9-REC-001`,
        allocationType: FinAllocationType.RECOVERY,
        status: FinAllocationStatus.SETTLEMENT_CONFIRMED,
        settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
        actorId: bursarUser.id,
      },
    });
  }

  // Ensure an active payment method exists
  let pm = await db.finSchoolPaymentMethod.findFirst({
    where: { schoolId, status: 'ACTIVE' },
    include: { mandates: true },
  });
  if (!pm) {
    pm = await db.finSchoolPaymentMethod.create({
      data: {
        tenantId,
        schoolId,
        provider: FinGatewayProvider.PAYSTACK,
        ownershipType: FinPaymentMethodOwnershipType.SCHOOL_OWNED,
        maskedPan: '4081********1192',
        cardBrand: 'VISA',
        expiryMonth: 12,
        expiryYear: 2029,
        last4: '1192',
        tokenEncrypted: 'enc_token_fake_for_browser_test',
        authTag: 'auth_tag_fake',
        initialVector: 'iv_fake',
        keyId: 'k1',
        status: FinPaymentMethodStatus.ACTIVE,
        verificationStatus: FinPaymentMethodVerificationStatus.VERIFIED,
        isChargeEligible: true,
        registeredBy: bursarUser.id,
        mandates: {
          create: {
            tenantId,
            schoolId,
            mandateReference: `MANDATE-P9-${Date.now()}`,
            termsVersion: '2026.1',
            termsTextSnapshot: 'Institutional platform recovery authorization snapshot.',
            termsAccepted: true,
            isSchoolAuthorized: true,
            isRevoked: false,
          },
        },
      },
      include: { mandates: true },
    });
  }

  // 4. Start API Server if not running
  let apiProc = null;
  const isApiUp = await checkPort(API_PORT, '/api/v1/health');
  if (isApiUp) {
    console.log(`\n[API] Reusing running API server on port ${API_PORT}`);
  } else {
    console.log(`\n[API] Spawning API server on port ${API_PORT}...`);
    apiProc = spawn('node', ['apps/api/dist/main.js'], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        PORT: API_PORT.toString(),
        DATABASE_URL: TARGET_DB_URL,
        JWT_SECRET,
        NODE_ENV: 'test',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    apiProc.stderr.on('data', (d) => console.error(`[API STDERR]: ${d.toString()}`));
    const ready = await waitForPort(API_PORT, '/api/v1/health', 40000);
    assert.ok(ready, 'API server failed to start on port ' + API_PORT);
    console.log(`✓ API server ready on port ${API_PORT}`);
  }

  // 5. Start Web Server if not running
  let webProc = null;
  const isWebUp = await checkPort(WEB_PORT, '/');
  if (isWebUp) {
    console.log(`[WEB] Reusing running Web server on port ${WEB_PORT}`);
  } else {
    console.log(`[WEB] Spawning Web server on port ${WEB_PORT}...`);
    webProc = spawn('cmd.exe', ['/c', 'npx next dev -p 3002'], {
      cwd: path.resolve(REPO_ROOT, 'apps/web'),
      env: {
        ...process.env,
        PORT: WEB_PORT.toString(),
        NEXT_PUBLIC_API_URL: `http://localhost:${API_PORT}`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    webProc.stderr.on('data', (d) => console.error(`[WEB STDERR]: ${d.toString()}`));
    const ready = await waitForPort(WEB_PORT, '/', 45000);
    assert.ok(ready, 'Web server failed to start on port ' + WEB_PORT);
    console.log(`✓ Web server ready on port ${WEB_PORT}`);
  }

  // 6. Launch Headless Chrome
  console.log(`\n[CHROME] Launching Chrome on debug port ${DEBUG_PORT}...`);
  const chromeProcess = spawn(
    CHROME_PATH,
    [
      `--remote-debugging-port=${DEBUG_PORT}`,
      '--remote-debugging-address=127.0.0.1',
      `--user-data-dir=${USER_DATA_DIR}`,
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1440,960',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );
  chromeProcess.stderr.on('data', (d) => {
    const s = d.toString();
    if (s.includes('DevTools listening')) {
      console.log(`[CHROME STDERR]: ${s.trim()}`);
    }
  });

  let cdp = null;
  try {
    let wsUrl = null;
    for (let i = 0; i < 40; i++) {
      try {
        const json = await new Promise((res, rej) => {
          http.get(`http://127.0.0.1:${DEBUG_PORT}/json`, (r) => {
            let data = '';
            r.on('data', (c) => (data += c));
            r.on('end', () => {
              try { res(JSON.parse(data)); } catch (e) { rej(e); }
            });
          }).on('error', rej);
        });
        if (Array.isArray(json)) {
          const pageTarget = json.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
          if (pageTarget) {
            wsUrl = pageTarget.webSocketDebuggerUrl;
            break;
          }
        }
      } catch {}
      await sleep(400);
    }
    assert.ok(wsUrl, 'Could not obtain Chrome WebSocket debugger URL!');

    cdp = new CDP(wsUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('DOM.enable');
    await cdp.send('Runtime.enable');
    console.log(`✓ Connected to Chrome CDP via ${wsUrl}`);

    // 7. Login as Bursar
    console.log(`\n[AUTH] Logging in as bursar@springfield.edu...`);
    const bursarLogin = await makeApiRequest('POST', '/api/v1/auth/login', {
      email: 'bursar@springfield.edu',
      password: 'Password123!',
    });
    assert.strictEqual(bursarLogin.status, 200, 'Bursar login failed: ' + JSON.stringify(bursarLogin.data));
    const token = bursarLogin.data.data.accessToken;
    const bursarSessionUser = bursarLogin.data.data.user;
    bursarSessionUser.platformRole = null; // Strictly school-level role
    bursarSessionUser.schoolRole = 'BURSAR';
    bursarSessionUser.schoolId = schoolId;

    // Navigate to /login to establish session storage
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/login` });
    await sleep(2000);
    await cdp.send('Runtime.evaluate', {
      expression: `
        localStorage.setItem('schoolos_token', '${token}');
        localStorage.setItem('schoolos_session_token', '${token}');
        sessionStorage.setItem('schoolos_session_token', '${token}');
        localStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(bursarSessionUser)}));
        sessionStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(bursarSessionUser)}));
      `,
    });
    await sleep(500);

    // -------------------------------------------------------------------------
    // SCREENSHOT 1: School Owner Financial Portal — Overview & Liabilities
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E9_01: School Owner Financial Portal — Overview ---');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/finance/school-billing` });
    await sleep(4000);
    await cdp.waitFor("Boolean(document.querySelector('h1'))", 15000);
    await sleep(1500);

    await captureScreenshot(cdp, 'TC_FIN_PHASE2E9_01_school_owner_overview_and_liabilities.png');

    // -------------------------------------------------------------------------
    // SCREENSHOT 2: School Owner — Child Assessments & Allocations Modal
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E9_02: School Owner — Child Assessments Tab & Modal ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        const tabs = Array.from(document.querySelectorAll('button'));
        const assessTab = tabs.find(b => b.textContent && b.textContent.includes('Child Assessments'));
        if (assessTab) assessTab.click();
      `,
    });
    await sleep(2500);

    // Click "View Allocations" button on first student row
    await cdp.send('Runtime.evaluate', {
      expression: `
        const buttons = Array.from(document.querySelectorAll('button'));
        const viewBtn = buttons.find(b => b.textContent && b.textContent.includes('View Allocations'));
        if (viewBtn) viewBtn.click();
      `,
    });
    await sleep(2000);

    await captureScreenshot(cdp, 'TC_FIN_PHASE2E9_02_school_owner_child_assessments_modal.png');

    // Close modal if open
    await cdp.send('Runtime.evaluate', {
      expression: `
        const closeBtns = Array.from(document.querySelectorAll('button'));
        const closeBtn = closeBtns.find(b => b.textContent && (b.textContent.includes('Close') || b.textContent.includes('✕')));
        if (closeBtn) closeBtn.click();
      `,
    });
    await sleep(800);

    // -------------------------------------------------------------------------
    // SCREENSHOT 3: School Owner — Card & Mandate Transparency Tab
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E9_03: School Owner — Card & Mandate Transparency ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        const tabs = Array.from(document.querySelectorAll('button'));
        const cardTab = tabs.find(b => b.textContent && b.textContent.includes('Card & Mandate Transparency'));
        if (cardTab) cardTab.click();
      `,
    });
    await sleep(2500);

    await captureScreenshot(cdp, 'TC_FIN_PHASE2E9_03_school_owner_remittance_and_card_transparency.png');

    // -------------------------------------------------------------------------
    // NON-PLATFORM ACCESS RESTRICTION VERIFICATION
    // -------------------------------------------------------------------------
    console.log('\n--- VERIFYING NON-PLATFORM ACCESS RESTRICTION ---');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/finance/platform-billing` });
    await sleep(3500);
    const isRestrictedBannerVisible = await cdp.evaluate(`
      Boolean(
        document.querySelector('h2') && 
        document.querySelector('h2').textContent.includes('Platform Owner Console') &&
        document.body.textContent.includes('reserved for SchoolOS Platform Operators')
      )
    `);
    console.log(`✓ Non-platform school user access restriction verified: ${isRestrictedBannerVisible}`);
    assert.ok(isRestrictedBannerVisible, "Non-platform user must see Platform Owner Console access restriction banner");

    // -------------------------------------------------------------------------
    // SCREENSHOT 4: Platform Owner Financial Portal — Global Overview
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E9_04: Platform Owner Financial Portal — Global Overview ---');
    console.log(`[AUTH] Logging in as platform operator (${adminUser.email})...`);
    const adminLogin = await makeApiRequest('POST', '/api/v1/auth/login', {
      email: adminUser.email,
      password: 'Password123!',
    });
    assert.strictEqual(adminLogin.status, 200, 'Admin login failed: ' + JSON.stringify(adminLogin.data));
    const adminToken = adminLogin.data.data.accessToken;
    const adminSessionUser = adminLogin.data.data.user;

    await cdp.send('Runtime.evaluate', {
      expression: `
        localStorage.setItem('schoolos_token', '${adminToken}');
        localStorage.setItem('schoolos_session_token', '${adminToken}');
        sessionStorage.setItem('schoolos_session_token', '${adminToken}');
        localStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(adminSessionUser)}));
        sessionStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(adminSessionUser)}));
      `,
    });
    await sleep(500);

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/finance/platform-billing` });
    await sleep(4000);
    await cdp.waitFor("Boolean(document.querySelector('h1'))", 15000);
    await sleep(1500);

    await captureScreenshot(cdp, 'TC_FIN_PHASE2E9_04_platform_owner_global_overview.png');

    // -------------------------------------------------------------------------
    // SCREENSHOT 5: Platform Owner — Schools Directory & Actions
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E9_05: Platform Owner — Schools Directory Tab ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        const tabs = Array.from(document.querySelectorAll('button'));
        const dirTab = tabs.find(b => b.textContent && b.textContent.includes('Schools Directory'));
        if (dirTab) dirTab.click();
      `,
    });
    await sleep(2500);

    await captureScreenshot(cdp, 'TC_FIN_PHASE2E9_05_platform_owner_schools_directory_and_actions.png');

    // -------------------------------------------------------------------------
    // SCREENSHOT 6: Platform Owner — Reconciliation, Disputes & Sweeper
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E9_06: Platform Owner — Suspense & Disputes Tab ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        const tabs = Array.from(document.querySelectorAll('button'));
        const suspTab = tabs.find(b => b.textContent && b.textContent.includes('Suspense & Disputes'));
        if (suspTab) suspTab.click();
      `,
    });
    await sleep(2500);

    await captureScreenshot(cdp, 'TC_FIN_PHASE2E9_06_platform_owner_reconciliation_and_reporting.png');

    console.log('\n==========================================================================');
    console.log('  ALL 6 BROWSER ACCEPTANCE SCREENSHOTS SUCCESSFULLY CAPTURED (100%)       ');
    console.log('==========================================================================\n');
  } finally {
    if (cdp) {
      try { await cdp.close(); } catch {}
    }
    killProcess(chromeProcess);
    killProcess(apiProc);
    killProcess(webProc);
    await db.$disconnect();
    try {
      fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('\nFATAL ACCEPTANCE HARNESS ERROR:', err);
  process.exit(1);
});
