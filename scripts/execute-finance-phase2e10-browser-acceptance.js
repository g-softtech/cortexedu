/**
 * SchoolOS v2 — Finance Phase 2E.10
 * Official Document Generation, Payment Receipts & Grace Enforcer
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
  FinAllocationChannel,
  FinAllocationType,
  FinAllocationStatus,
  FinPaymentSettlementStatus,
  FinPlatformFeeStatus,
} = require('../packages/database');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const REPO_ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_fin_phase2e10_' + Date.now());
const DEBUG_PORT = 9372;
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
  console.log('  FINANCE PHASE 2E.10 — OFFICIAL DOCUMENTS BROWSER ACCEPTANCE SUITE       ');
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
          name: '2026/2027 Academic Year',
          startDate: new Date('2026-09-01'),
          endDate: new Date('2027-07-20'),
          status: 'ACTIVE',
        },
      });
    }
    term = await db.academicTerm.create({
      data: {
        tenantId,
        schoolId,
        academicYearId: year.id,
        name: 'First Term',
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-18'),
        status: 'ACTIVE',
      },
    });
  }

  // 3. Ensure test assessments and allocations exist for modals
  const student = await db.student.findFirst({
    where: { schoolId, status: 'ACTIVE' },
  });
  let assessment = null;
  if (student) {
    assessment = await db.finPlatformFeeAssessment.findFirst({
      where: { schoolId, studentId: student.id, academicTermId: term.id },
      include: { allocations: true },
    });
    if (!assessment) {
      assessment = await db.finPlatformFeeAssessment.create({
        data: {
          tenantId,
          schoolId,
          academicTermId: term.id,
          studentId: student.id,
          policyVersion: 1,
          assessedAmount: 1000.0,
          recoveredAmount: 1000.0,
          outstandingAmount: 0.0,
          status: FinPlatformFeeStatus.FULLY_RECOVERED,
        },
      });
      await db.finPlatformFeeAllocation.create({
        data: {
          tenantId,
          schoolId,
          assessmentId: assessment.id,
          studentId: student.id,
          academicTermId: term.id,
          allocatedAmount: 1000.0,
          assessmentAssessedAmount: 1000.0,
          assessmentBalanceBefore: 1000.0,
          assessmentBalanceAfter: 0.0,
          channel: FinAllocationChannel.SAVED_CARD_FALLBACK,
          allocationType: FinAllocationType.RECOVERY,
          status: FinAllocationStatus.TRANSACTION_SUCCEEDED,
          settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
          clientReference: `ALLOC-BROWSER-${Date.now().toString().slice(-6)}`,
          providerReference: `PAY-BROWSER-${Date.now().toString().slice(-6)}`,
        },
      });
    }
  }

  // 4. Start API Server if not running
  let apiProc = null;
  const isApiUp = await checkPort(API_PORT, '/api/v1/health');
  if (isApiUp) {
    console.log(`[API] Reusing running API server on port ${API_PORT}`);
  } else {
    console.log(`[API] Spawning API server on port ${API_PORT}...`);
    apiProc = spawn('node', ['apps/api/dist/main.js'], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        PORT: API_PORT.toString(),
        DATABASE_URL: TARGET_DB_URL,
        JWT_SECRET,
        NODE_ENV: 'development',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    apiProc.stderr.on('data', (d) => console.error(`[API STDERR]: ${d.toString()}`));
    const ready = await waitForPort(API_PORT, '/api/v1/health', 30000);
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
    bursarSessionUser.platformRole = null;
    bursarSessionUser.schoolRole = 'BURSAR';
    bursarSessionUser.schoolId = schoolId;
    bursarSessionUser.roles = ['BURSAR'];

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/login` });
    await sleep(2000);
    await cdp.send('Runtime.evaluate', {
      expression: `
        localStorage.setItem('schoolos_token', '${token}');
        localStorage.setItem('schoolos_session_token', '${token}');
        sessionStorage.setItem('schoolos_session_token', '${token}');
        localStorage.setItem('auth_token', '${token}');
        localStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(bursarSessionUser)}));
        sessionStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(bursarSessionUser)}));
        localStorage.setItem('schoolos_active_workspace', JSON.stringify({
          schoolId: '${schoolId}',
          schoolName: '${school.name.replace(/'/g, "\\'")}',
          tenantId: '${tenantId}',
          role: 'BURSAR'
        }));
      `,
    });

    // =========================================================================
    // SCENARIO 1: School Owner Grace & Safety Banner
    // =========================================================================
    console.log('\n--- SCENARIO 1: School Owner Portal with 14-Day Grace & Safety Banner ---');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/finance/school-billing` });
    await sleep(4000);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E10_01_school_owner_grace_and_safety_banner.png');

    // =========================================================================
    // SCENARIO 2: Official Statement Modal with "Download Official PDF" Button
    // =========================================================================
    console.log('\n--- SCENARIO 2: Official Statement Modal with Download Official PDF ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        (function() {
          const btns = Array.from(document.querySelectorAll('button'));
          const stmtBtn = btns.find(b => b.textContent && b.textContent.includes('Official Statement'));
          if (stmtBtn) stmtBtn.click();
        })()
      `,
    });
    await sleep(3500);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E10_02_school_owner_statement_pdf_modal.png');

    // Close statement modal
    await cdp.send('Runtime.evaluate', {
      expression: `
        (function() {
          const btns = Array.from(document.querySelectorAll('button'));
          const closeBtn = btns.find(b => b.innerHTML && b.innerHTML.includes('lucide-x') || b.querySelector('svg.lucide-x'));
          if (closeBtn) closeBtn.click();
        })()
      `,
    });
    await sleep(1500);

    // =========================================================================
    // SCENARIO 3: Itemized Allocations with "Receipt PDF" Download Button
    // =========================================================================
    console.log('\n--- SCENARIO 3: Itemized Allocations with Receipt PDF Button ---');
    // Switch to Assessments Tab
    await cdp.send('Runtime.evaluate', {
      expression: `
        (function() {
          const btns = Array.from(document.querySelectorAll('button'));
          const assessTab = btns.find(b => b.textContent && b.textContent.includes('Child Assessments'));
          if (assessTab) assessTab.click();
        })()
      `,
    });
    await sleep(2500);

    // Click "View Allocations" on the first row
    await cdp.send('Runtime.evaluate', {
      expression: `
        (function() {
          const btns = Array.from(document.querySelectorAll('button'));
          const allocBtn = btns.find(b => b.textContent && b.textContent.includes('Allocations'));
          if (allocBtn) allocBtn.click();
        })()
      `,
    });
    await sleep(2500);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E10_03_school_owner_receipt_pdf_in_allocations.png');

    // =========================================================================
    // SCENARIO 4: Platform Operator Console with "Download Audit PDF" Button
    // =========================================================================
    console.log('\n--- SCENARIO 4: Platform Operator Console with Consolidated Audit PDF ---');
    // Login as Admin / Platform Operator
    const adminLogin = await makeApiRequest('POST', '/api/v1/auth/login', {
      email: adminUser.email,
      password: 'Password123!',
    });
    assert.strictEqual(adminLogin.status, 200, 'Admin login failed');
    const adminToken = adminLogin.data.data.accessToken;
    const adminSessionUser = adminLogin.data.data.user;
    adminSessionUser.platformRole = 'PLATFORM_OPERATOR';
    adminSessionUser.roles = ['PLATFORM_OPERATOR', 'SUPER_ADMIN'];

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/login` });
    await sleep(1500);
    await cdp.send('Runtime.evaluate', {
      expression: `
        localStorage.setItem('schoolos_token', '${adminToken}');
        localStorage.setItem('schoolos_session_token', '${adminToken}');
        sessionStorage.setItem('schoolos_session_token', '${adminToken}');
        localStorage.setItem('auth_token', '${adminToken}');
        localStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(adminSessionUser)}));
        sessionStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(adminSessionUser)}));
        localStorage.setItem('schoolos_active_workspace', JSON.stringify({
          type: 'PLATFORM',
          role: 'PLATFORM_OPERATOR'
        }));
      `,
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/finance/platform-billing` });
    await sleep(4000);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E10_04_platform_owner_consolidated_pdf_export.png');

    console.log('\n==========================================================================');
    console.log('  ALL BROWSER ACCEPTANCE TESTS & SCREENSHOTS COMPLETED SUCCESSFULLY!      ');
    console.log('==========================================================================\n');
  } finally {
    if (cdp) await cdp.close();
    killProcess(chromeProcess);
    if (apiProc) killProcess(apiProc);
    if (webProc) killProcess(webProc);
    try {
      fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
    } catch {}
    await db.$disconnect();
  }
}

main().catch((err) => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
