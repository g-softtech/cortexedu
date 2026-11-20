/**
 * SchoolOS v2 — Finance Cross-Portal Browser Acceptance Suite
 * Covers Admin, Parent, and Student Portals with Headless Chrome + CDP
 * Viewports: Desktop (1280x850) & Mobile (390x844)
 * Server Target: Production Next.js (next start)
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const http = require('http');
const crypto = require('crypto');
const { CDP } = require('./cdp-client');
const {
  PrismaClient,
  PlatformRole,
  FinFeeCategory,
  FinInvoiceStatus,
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinPlatformFeeStatus,
} = require('../packages/database');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const REPO_ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_fin_cross_portal_' + Date.now());
const DEBUG_PORT = 9395;
const TARGET_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
const DEV_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev';
const API_PORT = 3005;
const WEB_PORT = 3002;
const DEFAULT_HASH = '$argon2id$v=19$m=65536,t=3,p=4$MtP3qZoLbm0/q8MfHLNJqA$cOfglWAgoFXuF+UphR9wRtxlx6auWwXYdYTCLQsF7Jg'; // Password123!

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

function killProcess(proc) {
  if (!proc || !proc.pid) return;
  try {
    spawn('taskkill', ['/pid', proc.pid.toString(), '/T', '/F'], { stdio: 'ignore' });
  } catch {}
}

async function waitForPort(port, path = '/', timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await checkPort(port, path)) return true;
    await sleep(800);
  }
  return false;
}

function makeApiRequest(method, endpointPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json' };
    if (payload) headers['Content-Length'] = Buffer.byteLength(payload);
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: API_PORT,
        path: endpointPath,
        method,
        headers,
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          let data;
          try {
            data = JSON.parse(raw);
          } catch {
            data = raw;
          }
          resolve({ status: res.statusCode, data });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function getFileHashAndSize(filepath) {
  assert.ok(fs.existsSync(filepath), `File must exist: ${filepath}`);
  const stats = fs.statSync(filepath);
  assert.ok(stats.size > 0, `File must not be empty: ${filepath}`);
  const data = fs.readFileSync(filepath);
  const hash = crypto.createHash('sha256').update(data).digest('hex');
  return { size: stats.size, hash };
}

async function runCrossPortalBrowserAcceptance() {
  console.log('========================================================================');
  console.log(' SchoolOS v2 — Section 46.14 Finance Browser Acceptance Execution');
  console.log(' Portals: Admin Invoicing & Reconciliation | Parent Portal | Student Portal');
  console.log(' Viewports: Desktop (1280x850) & Mobile (390x844)');
  console.log(' Server Target: Next.js Production (next start)');
  console.log(' Target DB: schoolos_v2_test | Target Browser: Headless Chrome via CDP');
  console.log('========================================================================\n');

  // 1. Safety Checks
  const devVerification = require('child_process').execSync('node scripts/verify-dev-db-readonly.js', {
    encoding: 'utf-8',
    cwd: REPO_ROOT,
  });
  assert.ok(
    devVerification.includes('[VERIFIED] schoolos_v2_dev remains strictly frozen at exactly 21 tables.'),
    'Development database safety check failed!'
  );
  console.log('✓ [SAFETY] schoolos_v2_dev verified frozen at 21 tables.');

  const [springfieldCount] = await db.$queryRawUnsafe(
    `SELECT count(a.id)::int as count FROM fin_platform_fee_assessments a JOIN schools s ON a."schoolId" = s.id WHERE s.name ILIKE '%Springfield%'`
  );
  assert.strictEqual(springfieldCount.count, 178, 'Springfield assessments must remain at 178');
  console.log(`✓ [SAFETY] Springfield Academy historical assessments intact: ${springfieldCount.count}`);

  // 2. Fixture Setup
  const nonce = Date.now();
  console.log(`\n[FIXTURES] Initializing cross-portal browser test fixtures (nonce: ${nonce})...`);

  const school = await db.school.findFirst({
    where: { NOT: { name: { contains: 'Springfield' } } },
    include: { tenant: true },
  });
  assert.ok(school, 'A non-Springfield school must exist in test database');
  const tenantId = school.tenantId;
  const schoolId = school.id;

  const academicYear = await db.academicYear.findFirst({
    where: { schoolId },
    orderBy: { createdAt: 'desc' },
  });
  const academicTerm = await db.academicTerm.findFirst({
    where: { schoolId },
    orderBy: { createdAt: 'desc' },
  });

  // GL Accounts
  let acct1010 = await db.finAccount.findFirst({ where: { schoolId, code: '1010' } });
  let acct4010 = await db.finAccount.findFirst({ where: { schoolId, code: '4010' } });
  let acct4020 = await db.finAccount.findFirst({ where: { schoolId, code: '4020' } });

  // Roles
  let bursarRole = await db.role.findFirst({ where: { tenantId, code: 'BURSAR' } });
  if (!bursarRole) {
    bursarRole = await db.role.create({
      data: { tenantId, code: 'BURSAR', name: 'School Bursar', isSystem: true },
    });
  }

  let guardianRole = await db.role.findFirst({ where: { tenantId, code: 'GUARDIAN' } });
  if (!guardianRole) {
    guardianRole = await db.role.create({
      data: { tenantId, code: 'GUARDIAN', name: 'Guardian', isSystem: true },
    });
  }

  // Admin User (Bursar)
  const bursarUser = await db.user.create({
    data: {
      email: `bursar.browser.${nonce}@schoolos.test`,
      passwordHash: DEFAULT_HASH,
      firstName: 'Fatima',
      lastName: 'Bursar',
      isActive: true,
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId,
          status: 'ACTIVE',
          roleAssignments: { create: { roleId: bursarRole.id } },
        },
      },
      schoolAccess: {
        create: { tenantId, schoolId, status: 'ACTIVE' },
      },
    },
  });

  // Students for Portal Testing
  const studentWard1 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      studentNumber: `STU-BRW1-${nonce}`,
      firstName: 'David',
      lastName: 'Adeleke',
      status: 'ACTIVE',
    },
  });

  const studentWard2 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      studentNumber: `STU-BRW2-${nonce}`,
      firstName: 'Grace',
      lastName: 'Adeleke',
      status: 'ACTIVE',
    },
  });

  // Guardian User
  const guardianUser = await db.user.create({
    data: {
      email: `guardian.browser.${nonce}@schoolos.test`,
      passwordHash: DEFAULT_HASH,
      firstName: 'Chief',
      lastName: 'Adeleke',
      isActive: true,
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId,
          status: 'ACTIVE',
          roleAssignments: { create: { roleId: guardianRole.id } },
        },
      },
      schoolAccess: {
        create: { tenantId, schoolId, status: 'ACTIVE' },
      },
    },
  });

  const guardianProfile = await db.guardian.create({
    data: {
      tenantId,
      userId: guardianUser.id,
      firstName: 'Chief',
      lastName: 'Adeleke',
      email: guardianUser.email,
      phone: '+2348039998888',
    },
  });

  await db.studentGuardian.create({
    data: {
      tenantId,
      studentId: studentWard1.id,
      guardianId: guardianProfile.id,
      relationship: 'FATHER',
      isPrimary: true,
    },
  });

  await db.studentGuardian.create({
    data: {
      tenantId,
      studentId: studentWard2.id,
      guardianId: guardianProfile.id,
      relationship: 'FATHER',
      isPrimary: true,
    },
  });

  // Student User (David Adeleke)
  const studentUser = await db.user.create({
    data: {
      email: `student.david.${nonce}@schoolos.test`,
      passwordHash: DEFAULT_HASH,
      firstName: 'David',
      lastName: 'Adeleke',
      isActive: true,
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId,
          status: 'ACTIVE',
        },
      },
      schoolAccess: {
        create: { tenantId, schoolId, status: 'ACTIVE' },
      },
    },
  });

  await db.student.update({
    where: { id: studentWard1.id },
    data: { userId: studentUser.id },
  });

  // Portal School Config: Initially Enable Student Portal & Financials
  await db.portalSchoolConfig.upsert({
    where: { tenantId_schoolId: { tenantId, schoolId } },
    update: { isStudentPortalEnabled: true, allowStudentFinancials: true },
    create: {
      tenantId,
      schoolId,
      isStudentPortalEnabled: true,
      allowStudentFinancials: true,
    },
  });

  // Invoices
  // Invoice 1: Ward 1 (Itemized: Tuition ₦85,000 + Uniform ₦15,000 = ₦100,000)
  const invoiceWard1 = await db.finInvoice.create({
    data: {
      tenantId,
      schoolId,
      studentId: studentWard1.id,
      academicYearId: academicYear.id,
      termId: academicTerm.id,
      invoiceNumber: `INV-BRW-W1-${nonce}`,
      status: FinInvoiceStatus.DRAFT,
      issueDate: new Date(),
      dueDate: new Date(Date.now() + 14 * 86400000),
      subtotalAmount: 100000.0,
      totalAmount: 100000.0,
      paidAmount: 0.0,
      balanceRemaining: 100000.0,
      historicalAllocationStatus: 'NOT_APPLICABLE',
      createdById: bursarUser.id,
    },
  });

  await db.finInvoiceItem.createMany({
    data: [
      {
        tenantId,
        schoolId,
        invoiceId: invoiceWard1.id,
        name: 'First Term Senior Tuition',
        category: FinFeeCategory.TUITION,
        quantity: 1,
        unitAmount: 85000.0,
        subtotalAmount: 85000.0,
        revenueAccountId: acct4010?.id,
        revenueAccountCode: '4010',
      },
      {
        tenantId,
        schoolId,
        invoiceId: invoiceWard1.id,
        name: 'Ceremonial & Sports Uniform Set',
        category: FinFeeCategory.OTHER,
        quantity: 1,
        unitAmount: 15000.0,
        subtotalAmount: 15000.0,
        revenueAccountId: acct4020?.id,
        revenueAccountCode: '4020',
      },
    ],
  });

  await db.finInvoice.update({
    where: { id: invoiceWard1.id },
    data: { status: FinInvoiceStatus.ISSUED },
  });

  // Invoice 2: Ambiguous Historical Invoice for Admin Invoices & Reconciliation testing
  const invAmbiguous = await db.finInvoice.create({
    data: {
      tenantId,
      schoolId,
      studentId: studentWard2.id,
      academicYearId: academicYear.id,
      termId: academicTerm.id,
      invoiceNumber: `INV-HIST-AMB-${nonce}`,
      status: FinInvoiceStatus.DRAFT,
      issueDate: new Date(),
      dueDate: new Date(Date.now() + 14 * 86400000),
      subtotalAmount: 90000.0,
      totalAmount: 90000.0,
      paidAmount: 40000.0,
      balanceRemaining: 50000.0,
      historicalAllocationStatus: 'AMBIGUOUS_HISTORICAL',
      createdById: bursarUser.id,
    },
  });

  await db.finInvoiceItem.createMany({
    data: [
      {
        tenantId,
        schoolId,
        invoiceId: invAmbiguous.id,
        name: 'Tuition Fee',
        category: FinFeeCategory.TUITION,
        quantity: 1,
        unitAmount: 60000.0,
        subtotalAmount: 60000.0,
        revenueAccountId: acct4010?.id,
        revenueAccountCode: '4010',
      },
      {
        tenantId,
        schoolId,
        invoiceId: invAmbiguous.id,
        name: 'Science Laboratory Materials',
        category: FinFeeCategory.MATERIAL,
        quantity: 1,
        unitAmount: 30000.0,
        subtotalAmount: 30000.0,
        revenueAccountId: acct4020?.id,
        revenueAccountCode: '4020',
      },
    ],
  });

  await db.finInvoice.update({
    where: { id: invAmbiguous.id },
    data: { status: FinInvoiceStatus.PARTIALLY_PAID },
  });

  console.log('✓ [FIXTURES] Fixtures successfully generated.');

  // 3. Start Processes
  let apiProc = null;
  let webProc = null;
  let chromeProc = null;
  let cdp = null;

  try {
    const isApiUp = await checkPort(API_PORT, '/api/v1/health');
    if (!isApiUp) {
      console.log('\n[PROCESSES] Launching API server on port ' + API_PORT + '...');
      apiProc = spawn('node', ['apps/api/dist/main.js'], {
        cwd: REPO_ROOT,
        env: {
          ...process.env,
          PORT: API_PORT.toString(),
          DATABASE_URL: TARGET_DB_URL,
        },
        stdio: 'ignore',
      });
      assert.ok(await waitForPort(API_PORT, '/api/v1/health', 30000), 'API server failed to start');
      console.log('✓ [PROCESSES] API server ready.');
    } else {
      console.log('✓ [PROCESSES] API server already running on port ' + API_PORT);
    }

    const isWebUp = await checkPort(WEB_PORT, '/login');
    if (!isWebUp) {
      console.log('[PROCESSES] Launching Production Web server on port ' + WEB_PORT + ' (next start)...');
      webProc = spawn('cmd.exe', ['/c', 'npx next start -p 3002'], {
        cwd: path.resolve(REPO_ROOT, 'apps/web'),
        env: {
          ...process.env,
          NODE_ENV: 'production',
          PORT: WEB_PORT.toString(),
          NEXT_PUBLIC_API_URL: `http://127.0.0.1:${API_PORT}`,
        },
        stdio: 'ignore',
      });
      assert.ok(await waitForPort(WEB_PORT, '/login', 45000), 'Production Web server failed to start on port ' + WEB_PORT);
      console.log('✓ [PROCESSES] Production Web server ready (next start).');
    } else {
      console.log('✓ [PROCESSES] Web server already running on port ' + WEB_PORT);
    }

    // Launch Headless Chrome
    console.log('[PROCESSES] Launching Headless Chrome on port ' + DEBUG_PORT + '...');
    chromeProc = spawn(CHROME_PATH, [
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${USER_DATA_DIR}`,
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--window-size=1280,850',
      'about:blank',
    ]);
    assert.ok(await waitForPort(DEBUG_PORT, '/json/version', 20000), 'Chrome debug port failed to open');

    const tabs = await CDP.getTabs(DEBUG_PORT);
    assert.ok(tabs.length > 0, 'No Chrome tabs found');
    const wsUrl = tabs[0].webSocketDebuggerUrl;

    cdp = new CDP(wsUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Network.enable');
    await cdp.send('DOM.enable');
    await cdp.send('Runtime.enable');
    console.log('✓ [PROCESSES] Chrome CDP session connected.');

    // Authentication Helper
    async function authenticateInBrowser(userObj, roleHint = 'BURSAR') {
      const loginRes = await makeApiRequest('POST', '/api/v1/auth/login', {
        email: userObj.email,
        password: 'Password123!',
      });
      assert.strictEqual(loginRes.status, 200, `Login failed: ${JSON.stringify(loginRes.data)}`);
      const token = loginRes.data?.data?.accessToken;
      const apiUser = loginRes.data?.data?.user;

      await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/login` });
      await sleep(1200);

      const script = `
        localStorage.setItem('schoolos_token', '${token}');
        localStorage.setItem('schoolos_session_token', '${token}');
        sessionStorage.setItem('schoolos_session_token', '${token}');
        localStorage.setItem('auth_token', '${token}');
        localStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(apiUser)}));
        sessionStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(apiUser)}));
        localStorage.setItem('schoolos_active_workspace', JSON.stringify({
          schoolId: '${schoolId}',
          schoolName: '${school.name.replace(/'/g, "\\'")}',
          tenantId: '${tenantId}',
          role: '${roleHint}'
        }));
      `;
      await cdp.send('Runtime.evaluate', { expression: script });
      await sleep(300);
      return token;
    }

    async function setDesktopViewport() {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 1280,
        height: 850,
        deviceScaleFactor: 1,
        mobile: false,
        hasTouch: false,
      });
      await sleep(400);
    }

    async function setMobileViewport() {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 3,
        mobile: true,
        hasTouch: true,
      });
      await sleep(400);
    }

    const executedArtifacts = [];

    // ========================================================================
    // PART 1: DESKTOP ACCEPTANCE SUITE (1280 x 850)
    // ========================================================================
    console.log('\n========================================================================');
    console.log(' PART 1: DESKTOP ACCEPTANCE SUITE (1280 x 850)');
    console.log('========================================================================');
    await setDesktopViewport();

    // ------------------------------------------------------------------------
    // SCENARIO 1: ADMIN INVOICES WORKSPACE DESKTOP
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 1: Admin Finance Invoices Workspace Desktop ---');
    await authenticateInBrowser(bursarUser, 'BURSAR');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/finance/invoices` });
    await sleep(2500);

    const invoiceTableLoaded = await cdp.evaluate(`(() => {
      return document.body.innerText.includes('Invoicing') || document.body.innerText.includes('INV-');
    })()`);
    assert.ok(invoiceTableLoaded, 'Admin invoices table must be rendered');
    console.log(`  Admin invoices workspace rendered: ${invoiceTableLoaded}`);

    const scr1Path = path.join(ARTIFACT_DIR, 'TC_FIN_CROSS_PORTAL_01_admin_invoices_workspace_desktop.png');
    await cdp.captureScreenshot(scr1Path);
    executedArtifacts.push({
      scenario: 'Scenario 1: Admin Invoices Workspace (Desktop)',
      file: 'TC_FIN_CROSS_PORTAL_01_admin_invoices_workspace_desktop.png',
      path: scr1Path,
      viewport: '1280x850 (Desktop)',
    });
    console.log(`✓ [SCREENSHOT 1/14] Saved: TC_FIN_CROSS_PORTAL_01_admin_invoices_workspace_desktop.png`);

    // ------------------------------------------------------------------------
    // SCENARIO 2: ADMIN HISTORICAL RECONCILIATION MODAL DESKTOP (REPAIRED)
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 2: Admin Historical Reconciliation Modal Desktop ---');
    // Step 2.1: Locate ambiguous historical invoice row and open details drawer
    const openedDrawer = await cdp.evaluate(`(() => {
      const rows = Array.from(document.querySelectorAll('#invoices-data-table tbody tr'));
      const targetRow = rows.find(r => r.innerText.includes('${invAmbiguous.invoiceNumber}') || r.innerText.includes('INV-HIST-AMB'));
      if (!targetRow) return false;
      const buttons = Array.from(targetRow.querySelectorAll('button'));
      const viewBtn = buttons.find(b => b.innerText.includes('${invAmbiguous.invoiceNumber}') || b.innerText.includes('View') || (b.getAttribute('data-testid') && b.getAttribute('data-testid').includes('btn-view')));
      if (viewBtn) {
        viewBtn.click();
        return true;
      }
      return false;
    })()`);
    assert.ok(openedDrawer, `Must locate and click ambiguous invoice ${invAmbiguous.invoiceNumber} in invoices table`);

    // Step 2.2: Assert InvoiceDetailsDrawer is open and visible
    await cdp.waitFor(`Boolean(document.querySelector('[data-testid="btn-drawer-reconcile-historical"]'))`, 10000);
    const drawerVisible = await cdp.evaluate(`(() => {
      const btn = document.querySelector('[data-testid="btn-drawer-reconcile-historical"]');
      const text = document.body.innerText;
      return !!btn && text.includes('Official Financial Obligation');
    })()`);
    assert.ok(drawerVisible, 'InvoiceDetailsDrawer must be open with "Reconcile Historical" action available');
    console.log('  Invoice details drawer is open and verified visible.');

    // Step 2.3: Click "Reconcile Historical" button inside the drawer
    const clickedReconcile = await cdp.evaluate(`(() => {
      const btn = document.querySelector('[data-testid="btn-drawer-reconcile-historical"]');
      if (btn) {
        btn.click();
        return true;
      }
      return false;
    })()`);
    assert.ok(clickedReconcile, 'Must successfully click "Reconcile Historical" button inside drawer');

    // Step 2.4: Assert Historical Reconciliation Modal is visible with expected fields
    await cdp.waitFor(`Boolean(document.body.innerText.includes('Historical Invoice Reconciliation'))`, 10000);
    const modalFields = await cdp.evaluate(`(() => {
      const text = document.body.innerText;
      const hasTitle = text.includes('Historical Invoice Reconciliation');
      const hasSubtitle = text.includes('Itemize legacy collected payments');
      const hasItems = text.includes('Tuition Fee') || text.includes('Science Laboratory Materials');
      const inputCount = document.querySelectorAll('input').length;
      return { hasTitle, hasSubtitle, hasItems, inputCount };
    })()`);

    assert.ok(modalFields.hasTitle, 'Historical Reconciliation Modal title must be visible');
    assert.ok(modalFields.hasSubtitle, 'Historical Reconciliation Modal subtitle must be visible');
    assert.ok(modalFields.hasItems, 'Historical invoice fee items must be listed in modal');
    assert.ok(modalFields.inputCount >= 2, 'Allocation inputs must be rendered in modal');
    console.log(`  Historical reconciliation modal rendered: title=${modalFields.hasTitle}, inputs=${modalFields.inputCount}`);

    const scr2Path = path.join(ARTIFACT_DIR, 'TC_FIN_CROSS_PORTAL_02_admin_historical_reconciliation_modal_desktop.png');
    await cdp.captureScreenshot(scr2Path);
    executedArtifacts.push({
      scenario: 'Scenario 2: Admin Historical Reconciliation Modal (Desktop)',
      file: 'TC_FIN_CROSS_PORTAL_02_admin_historical_reconciliation_modal_desktop.png',
      path: scr2Path,
      viewport: '1280x850 (Desktop)',
    });
    console.log(`✓ [SCREENSHOT 2/14] Saved: TC_FIN_CROSS_PORTAL_02_admin_historical_reconciliation_modal_desktop.png`);

    // ------------------------------------------------------------------------
    // SCENARIO 3: PARENT PORTAL WARD 1 FINANCE LEDGER DESKTOP
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 3: Parent Portal Ward 1 Finance Ledger Desktop ---');
    await authenticateInBrowser(guardianUser, 'GUARDIAN');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/guardian/finance` });
    await sleep(2500);

    const parentPageLoaded = await cdp.evaluate(`(() => {
      return document.body.innerText.includes('Tuition') || document.body.innerText.includes('Adeleke');
    })()`);
    assert.ok(parentPageLoaded, 'Parent portal financial ledger must be rendered');
    console.log(`  Parent portal financial ledger rendered: ${parentPageLoaded}`);

    const scr3Path = path.join(ARTIFACT_DIR, 'TC_FIN_CROSS_PORTAL_03_parent_portal_ward1_finance_desktop.png');
    await cdp.captureScreenshot(scr3Path);
    executedArtifacts.push({
      scenario: 'Scenario 3: Parent Portal Ward 1 Finance (Desktop)',
      file: 'TC_FIN_CROSS_PORTAL_03_parent_portal_ward1_finance_desktop.png',
      path: scr3Path,
      viewport: '1280x850 (Desktop)',
    });
    console.log(`✓ [SCREENSHOT 3/14] Saved: TC_FIN_CROSS_PORTAL_03_parent_portal_ward1_finance_desktop.png`);

    // ------------------------------------------------------------------------
    // SCENARIO 4: PARENT PORTAL PAYSTACK MODAL & FEE DISCLOSURE DESKTOP
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 4: Parent Portal Paystack Checkout Initiation Modal ---');
    await cdp.evaluate(`(() => {
      const payButtons = Array.from(document.querySelectorAll('button'));
      const payBtn = payButtons.find(b => b.innerText.includes('Pay Online') || b.innerText.includes('Pay Now') || b.innerText.includes('Paystack') || (b.id && b.id.includes('pay-btn')));
      if (payBtn) payBtn.click();
    })()`);
    await sleep(1500);

    const modalRendered = await cdp.evaluate(`(() => {
      const text = document.body.innerText;
      return text.includes('Invoice Payment Breakdown') && text.includes('1.5%') && text.includes('Included in School Fee');
    })()`);
    assert.ok(modalRendered, 'Paystack payment breakdown modal must be rendered with 1.5% parent fee and platform fee notice');
    console.log(`  Paystack payment modal rendered: ${modalRendered}`);

    const scr4Path = path.join(ARTIFACT_DIR, 'TC_FIN_CROSS_PORTAL_04_parent_portal_paystack_modal_desktop.png');
    await cdp.captureScreenshot(scr4Path);
    executedArtifacts.push({
      scenario: 'Scenario 4: Parent Portal Paystack Modal (Desktop)',
      file: 'TC_FIN_CROSS_PORTAL_04_parent_portal_paystack_modal_desktop.png',
      path: scr4Path,
      viewport: '1280x850 (Desktop)',
    });
    console.log(`✓ [SCREENSHOT 4/14] Saved: TC_FIN_CROSS_PORTAL_04_parent_portal_paystack_modal_desktop.png`);

    // ------------------------------------------------------------------------
    // SCENARIO 5: STUDENT PORTAL PERMITTED READ-ONLY STATEMENT DESKTOP
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 5: Student Portal Permitted Read-Only Statement ---');
    await db.portalSchoolConfig.update({
      where: { tenantId_schoolId: { tenantId, schoolId } },
      data: { isStudentPortalEnabled: true, allowStudentFinancials: true },
    });

    await authenticateInBrowser(studentUser, 'STUDENT');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/student/finance` });
    await sleep(2500);

    const studentLedgerLoaded = await cdp.evaluate(`(() => {
      const text = document.body.innerText;
      const hasFees = text.includes('Financial Overview') || text.includes('Senior Tuition') || text.includes('INV-BRW');
      const hasPaymentButtons = Array.from(document.querySelectorAll('button')).some(b => b.innerText.includes('Pay') || b.innerText.includes('Checkout'));
      return { hasFees, hasPaymentButtons };
    })()`);
    assert.ok(studentLedgerLoaded.hasFees, 'Permitted student must see financial statement overview');
    assert.ok(!studentLedgerLoaded.hasPaymentButtons, 'Permitted student must NOT have payment action controls');
    console.log(`  Student portal financial statement rendered (read-only): hasFees=${studentLedgerLoaded.hasFees}, hasPaymentButtons=${studentLedgerLoaded.hasPaymentButtons}`);

    const scr5Path = path.join(ARTIFACT_DIR, 'TC_FIN_CROSS_PORTAL_05_student_portal_permitted_finance_desktop.png');
    await cdp.captureScreenshot(scr5Path);
    executedArtifacts.push({
      scenario: 'Scenario 5: Student Portal Permitted Finance (Desktop)',
      file: 'TC_FIN_CROSS_PORTAL_05_student_portal_permitted_finance_desktop.png',
      path: scr5Path,
      viewport: '1280x850 (Desktop)',
    });
    console.log(`✓ [SCREENSHOT 5/14] Saved: TC_FIN_CROSS_PORTAL_05_student_portal_permitted_finance_desktop.png`);

    // ------------------------------------------------------------------------
    // SCENARIO 6: STUDENT PORTAL RESTRICTED FINANCIAL VISIBILITY DESKTOP (REPAIRED)
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 6: Student Portal Restricted Financial Policy Banner ---');
    await db.portalSchoolConfig.update({
      where: { tenantId_schoolId: { tenantId, schoolId } },
      data: { allowStudentFinancials: false },
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/student/finance` });
    await sleep(2500);

    // Assert exact rendered restriction text and privacy boundary
    const restrictedVerification = await cdp.evaluate(`(() => {
      const text = document.body.innerText;
      const bannerVisible = text.includes('Student Financial View Restricted');
      const bannerDescription = text.includes('managed exclusively by registered parents and guardians');
      const hasPaymentButtons = Array.from(document.querySelectorAll('button')).some(b =>
        b.innerText.includes('Pay') || b.innerText.includes('Checkout')
      );
      const hasInvoiceTable = !!document.querySelector('.portal-table') || !!document.querySelector('#invoices-data-table');
      const exposesTuition = text.includes('Senior Tuition') || text.includes('INV-BRW');
      return { bannerVisible, bannerDescription, hasPaymentButtons, hasInvoiceTable, exposesTuition };
    })()`);

    assert.ok(restrictedVerification.bannerVisible, 'Restriction banner "Student Financial View Restricted" must be strictly rendered');
    assert.ok(restrictedVerification.bannerDescription, 'Restriction explanatory text must be rendered');
    assert.ok(!restrictedVerification.hasPaymentButtons, 'Restricted student must not see payment buttons');
    assert.ok(!restrictedVerification.hasInvoiceTable, 'Restricted student must not see invoice tables');
    assert.ok(!restrictedVerification.exposesTuition, 'Restricted student must not see confidential tuition fee lines');
    console.log(`  Restricted policy banner strictly verified: bannerVisible=${restrictedVerification.bannerVisible}, exposesTuition=${restrictedVerification.exposesTuition}`);

    const scr6Path = path.join(ARTIFACT_DIR, 'TC_FIN_CROSS_PORTAL_06_student_portal_restricted_policy_desktop.png');
    await cdp.captureScreenshot(scr6Path);
    executedArtifacts.push({
      scenario: 'Scenario 6: Student Portal Restricted Banner (Desktop)',
      file: 'TC_FIN_CROSS_PORTAL_06_student_portal_restricted_policy_desktop.png',
      path: scr6Path,
      viewport: '1280x850 (Desktop)',
    });
    console.log(`✓ [SCREENSHOT 6/14] Saved: TC_FIN_CROSS_PORTAL_06_student_portal_restricted_policy_desktop.png`);

    // ========================================================================
    // PART 2: MOBILE ACCEPTANCE SUITE (390 x 844)
    // ========================================================================
    console.log('\n========================================================================');
    console.log(' PART 2: MOBILE ACCEPTANCE SUITE (390 x 844)');
    console.log('========================================================================');
    await setMobileViewport();

    // ------------------------------------------------------------------------
    // SCENARIO 7: ADMIN INVOICES WORKSPACE MOBILE
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 7: Admin Finance Invoices Workspace Mobile ---');
    await authenticateInBrowser(bursarUser, 'BURSAR');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/finance/invoices` });
    await sleep(2500);

    const adminMobileLoaded = await cdp.evaluate(`(() => {
      const text = document.body.innerText;
      const isLoaded = text.includes('Invoicing') || text.includes('INV-');
      const tableContainer = document.querySelector('#invoices-data-table')?.parentElement;
      const hasHorizontalScroll = tableContainer ? tableContainer.scrollWidth > tableContainer.clientWidth : false;
      return { isLoaded, hasHorizontalScroll };
    })()`);
    assert.ok(adminMobileLoaded.isLoaded, 'Admin invoices workspace must load on mobile');
    console.log(`  Admin invoices workspace mobile rendered: ${adminMobileLoaded.isLoaded} (table responsive scroll: ${adminMobileLoaded.hasHorizontalScroll})`);

    const scr7Path = path.join(ARTIFACT_DIR, 'TC_FIN_CROSS_PORTAL_07_admin_invoices_workspace_mobile.png');
    await cdp.captureScreenshot(scr7Path);
    executedArtifacts.push({
      scenario: 'Scenario 7: Admin Invoices Workspace (Mobile)',
      file: 'TC_FIN_CROSS_PORTAL_07_admin_invoices_workspace_mobile.png',
      path: scr7Path,
      viewport: '390x844 (Mobile)',
    });
    console.log(`✓ [SCREENSHOT 7/14] Saved: TC_FIN_CROSS_PORTAL_07_admin_invoices_workspace_mobile.png`);

    // ------------------------------------------------------------------------
    // SCENARIO 8: ADMIN INVOICE DETAILS DRAWER MOBILE
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 8: Admin Invoice Details Drawer Mobile ---');
    const openedMobileDrawer = await cdp.evaluate(`(() => {
      const rows = Array.from(document.querySelectorAll('#invoices-data-table tbody tr'));
      const targetRow = rows.find(r => r.innerText.includes('${invAmbiguous.invoiceNumber}') || r.innerText.includes('INV-HIST-AMB'));
      if (!targetRow) return false;
      const buttons = Array.from(targetRow.querySelectorAll('button'));
      const viewBtn = buttons.find(b => b.innerText.includes('${invAmbiguous.invoiceNumber}') || b.innerText.includes('View') || (b.getAttribute('data-testid') && b.getAttribute('data-testid').includes('btn-view')));
      if (viewBtn) {
        viewBtn.click();
        return true;
      }
      return false;
    })()`);
    assert.ok(openedMobileDrawer, 'Must click ambiguous invoice to open drawer on mobile');

    await cdp.waitFor(`Boolean(document.querySelector('[data-testid="btn-drawer-reconcile-historical"]'))`, 10000);
    const mobileDrawerVisible = await cdp.evaluate(`(() => {
      const btn = document.querySelector('[data-testid="btn-drawer-reconcile-historical"]');
      const text = document.body.innerText;
      return !!btn && text.includes('Official Financial Obligation');
    })()`);
    assert.ok(mobileDrawerVisible, 'Invoice details drawer must open cleanly on mobile viewport');
    console.log('  Admin invoice details drawer verified visible on mobile.');
    await sleep(1500);

    const scr8Path = path.join(ARTIFACT_DIR, 'TC_FIN_CROSS_PORTAL_08_admin_invoice_details_drawer_mobile.png');
    await cdp.captureScreenshot(scr8Path);
    executedArtifacts.push({
      scenario: 'Scenario 8: Admin Invoice Details Drawer (Mobile)',
      file: 'TC_FIN_CROSS_PORTAL_08_admin_invoice_details_drawer_mobile.png',
      path: scr8Path,
      viewport: '390x844 (Mobile)',
    });
    console.log(`✓ [SCREENSHOT 8/14] Saved: TC_FIN_CROSS_PORTAL_08_admin_invoice_details_drawer_mobile.png`);

    // ------------------------------------------------------------------------
    // SCENARIO 9: ADMIN HISTORICAL RECONCILIATION MODAL MOBILE
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 9: Admin Historical Reconciliation Modal Mobile ---');
    const clickedMobileReconcile = await cdp.evaluate(`(() => {
      const btn = document.querySelector('[data-testid="btn-drawer-reconcile-historical"]');
      if (btn) {
        btn.click();
        return true;
      }
      return false;
    })()`);
    assert.ok(clickedMobileReconcile, 'Must click Reconcile Historical button on mobile');

    await cdp.waitFor(`Boolean(document.body.innerText.includes('Historical Invoice Reconciliation'))`, 10000);
    const mobileModalFields = await cdp.evaluate(`(() => {
      const text = document.body.innerText;
      const hasTitle = text.includes('Historical Invoice Reconciliation');
      const inputCount = document.querySelectorAll('input').length;
      return { hasTitle, inputCount };
    })()`);
    assert.ok(mobileModalFields.hasTitle, 'Historical Reconciliation Modal title must be visible on mobile');
    assert.ok(mobileModalFields.inputCount >= 2, 'Allocation inputs must be accessible on mobile');
    console.log(`  Historical reconciliation modal verified on mobile: hasTitle=${mobileModalFields.hasTitle}`);
    await sleep(1500);

    const scr9Path = path.join(ARTIFACT_DIR, 'TC_FIN_CROSS_PORTAL_09_admin_historical_reconciliation_modal_mobile.png');
    await cdp.captureScreenshot(scr9Path);
    executedArtifacts.push({
      scenario: 'Scenario 9: Admin Historical Reconciliation Modal (Mobile)',
      file: 'TC_FIN_CROSS_PORTAL_09_admin_historical_reconciliation_modal_mobile.png',
      path: scr9Path,
      viewport: '390x844 (Mobile)',
    });
    console.log(`✓ [SCREENSHOT 9/14] Saved: TC_FIN_CROSS_PORTAL_09_admin_historical_reconciliation_modal_mobile.png`);

    // ------------------------------------------------------------------------
    // SCENARIO 10: PARENT PORTAL WARD 1 FINANCE MOBILE
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 10: Parent Portal Ward 1 Finance Mobile ---');
    await authenticateInBrowser(guardianUser, 'GUARDIAN');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/guardian/finance` });
    await sleep(2500);

    // Ensure David Adeleke (Ward 1) is selected if ward switcher is present
    await cdp.evaluate(`(() => {
      const pills = Array.from(document.querySelectorAll('.ward-pill-card'));
      const davidPill = pills.find(p => p.innerText.includes('David'));
      if (davidPill && !davidPill.className.includes('selected')) {
        davidPill.click();
      }
    })()`);
    await sleep(1500);

    const parentMobileLoaded = await cdp.evaluate(`(() => {
      const text = document.body.innerText;
      const isRendered = text.includes('Adeleke') || text.includes('Outstanding');
      const docWidth = document.documentElement.scrollWidth;
      const winWidth = window.innerWidth;
      return { isRendered, docWidth, winWidth, hasOverflow: docWidth > winWidth + 5 };
    })()`);
    assert.ok(parentMobileLoaded.isRendered, 'Parent portal finance view must render on mobile');
    console.log(`  Parent portal mobile rendered: ${parentMobileLoaded.isRendered} (overflow: ${parentMobileLoaded.hasOverflow})`);
    await sleep(1500);

    const scr10Path = path.join(ARTIFACT_DIR, 'TC_FIN_CROSS_PORTAL_10_parent_portal_ward1_finance_mobile.png');
    await cdp.captureScreenshot(scr10Path);
    executedArtifacts.push({
      scenario: 'Scenario 10: Parent Portal Ward 1 Finance (Mobile)',
      file: 'TC_FIN_CROSS_PORTAL_10_parent_portal_ward1_finance_mobile.png',
      path: scr10Path,
      viewport: '390x844 (Mobile)',
    });
    console.log(`✓ [SCREENSHOT 10/14] Saved: TC_FIN_CROSS_PORTAL_10_parent_portal_ward1_finance_mobile.png`);

    // ------------------------------------------------------------------------
    // SCENARIO 11: PARENT PORTAL EXPANDED ITEMIZED LINE ITEMS MOBILE
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 11: Parent Portal Expanded Itemized Line Items Mobile ---');
    // Click the invoice card header to expand accordion
    const expandedAccordion = await cdp.evaluate(`(() => {
      const header = document.querySelector('[data-testid^="invoice-card-header-"]') ||
                     Array.from(document.querySelectorAll('div')).find(d => d.style && d.style.cursor === 'pointer');
      if (header) {
        header.click();
        return true;
      }
      return false;
    })()`);
    assert.ok(expandedAccordion, 'Must click invoice card header to expand itemized line items on mobile');

    await cdp.waitFor(`Boolean(document.querySelector('[data-testid="itemized-invoice-components"]') || document.body.innerText.includes('Itemized Invoice Components'))`, 10000);
    const itemizedDetails = await cdp.evaluate(`(() => {
      const text = document.body.innerText;
      const hasHeading = text.toUpperCase().includes('ITEMIZED INVOICE COMPONENTS');
      const hasTuition = text.includes('Senior Tuition') && text.includes('85,000');
      const hasUniform = text.includes('Uniform Set') && text.includes('15,000');
      return { hasHeading, hasTuition, hasUniform };
    })()`);

    assert.ok(itemizedDetails.hasHeading, 'Itemized Invoice Components header must be visible');
    assert.ok(itemizedDetails.hasTuition, 'Tuition line item (₦85,000) must be rendered in breakdown table');
    assert.ok(itemizedDetails.hasUniform, 'Non-tuition uniform item (₦15,000) must be rendered in breakdown table');
    console.log(`  Parent itemized line items verified on mobile: tuition=${itemizedDetails.hasTuition}, uniform=${itemizedDetails.hasUniform}`);

    // Scroll down to the expanded invoice card so its itemized breakdown is front and center
    await cdp.evaluate(`(() => {
      window.scrollTo(0, 480);
    })()`);
    await sleep(1500);

    const scr11Path = path.join(ARTIFACT_DIR, 'TC_FIN_CROSS_PORTAL_11_parent_portal_invoice_itemized_mobile.png');
    await cdp.captureScreenshot(scr11Path);
    executedArtifacts.push({
      scenario: 'Scenario 11: Parent Portal Itemized Invoice Details (Mobile)',
      file: 'TC_FIN_CROSS_PORTAL_11_parent_portal_invoice_itemized_mobile.png',
      path: scr11Path,
      viewport: '390x844 (Mobile)',
    });
    console.log(`✓ [SCREENSHOT 11/14] Saved: TC_FIN_CROSS_PORTAL_11_parent_portal_invoice_itemized_mobile.png`);

    // ------------------------------------------------------------------------
    // SCENARIO 12: PARENT PORTAL PAYSTACK CHECKOUT MODAL MOBILE
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 12: Parent Portal Paystack Checkout Modal Mobile ---');
    await cdp.evaluate(`(() => {
      const payBtn = document.querySelector('[id^="pay-btn-"]') || Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Pay Now'));
      if (payBtn) payBtn.click();
    })()`);
    await sleep(1500);

    const mobilePaymentModal = await cdp.evaluate(`(() => {
      const text = document.body.innerText;
      const hasHeader = text.includes('Invoice Payment Breakdown');
      const hasGatewayFee = text.includes('1.5%');
      const hasPlatformFeeNote = text.includes('Included in School Fee');
      return { hasHeader, hasGatewayFee, hasPlatformFeeNote };
    })()`);
    assert.ok(mobilePaymentModal.hasHeader, 'Payment breakdown modal must be visible on mobile');
    assert.ok(mobilePaymentModal.hasGatewayFee, '1.5% gateway fee must be disclosed on mobile');
    assert.ok(mobilePaymentModal.hasPlatformFeeNote, 'Platform fee notice must be present on mobile');
    console.log(`  Parent Paystack checkout modal verified on mobile: hasHeader=${mobilePaymentModal.hasHeader}`);

    const scr12Path = path.join(ARTIFACT_DIR, 'TC_FIN_CROSS_PORTAL_12_parent_portal_paystack_modal_mobile.png');
    await cdp.captureScreenshot(scr12Path);
    executedArtifacts.push({
      scenario: 'Scenario 12: Parent Portal Paystack Checkout Modal (Mobile)',
      file: 'TC_FIN_CROSS_PORTAL_12_parent_portal_paystack_modal_mobile.png',
      path: scr12Path,
      viewport: '390x844 (Mobile)',
    });
    console.log(`✓ [SCREENSHOT 12/14] Saved: TC_FIN_CROSS_PORTAL_12_parent_portal_paystack_modal_mobile.png`);

    // ------------------------------------------------------------------------
    // SCENARIO 13: STUDENT PORTAL PERMITTED READ-ONLY MOBILE
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 13: Student Portal Permitted Read-Only Mobile ---');
    await db.portalSchoolConfig.update({
      where: { tenantId_schoolId: { tenantId, schoolId } },
      data: { isStudentPortalEnabled: true, allowStudentFinancials: true },
    });

    await authenticateInBrowser(studentUser, 'STUDENT');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/student/finance` });
    await sleep(2500);

    const mobileStudentPermitted = await cdp.evaluate(`(() => {
      const text = document.body.innerText;
      const hasOverview = text.includes('School Fees') || text.includes('Registered Invoices') || text.includes('INV-BRW') || text.includes('Total Invoiced');
      const hasPaymentButtons = Array.from(document.querySelectorAll('button')).some(b => b.innerText.includes('Pay') || b.innerText.includes('Checkout'));
      return { hasOverview, hasPaymentButtons };
    })()`);
    assert.ok(mobileStudentPermitted.hasOverview, 'Permitted student must see financial overview on mobile');
    assert.ok(!mobileStudentPermitted.hasPaymentButtons, 'Permitted student must not see payment buttons on mobile');
    console.log(`  Student permitted view verified on mobile: hasOverview=${mobileStudentPermitted.hasOverview}, hasPaymentButtons=${mobileStudentPermitted.hasPaymentButtons}`);

    const scr13Path = path.join(ARTIFACT_DIR, 'TC_FIN_CROSS_PORTAL_13_student_portal_permitted_finance_mobile.png');
    await cdp.captureScreenshot(scr13Path);
    executedArtifacts.push({
      scenario: 'Scenario 13: Student Portal Permitted Finance (Mobile)',
      file: 'TC_FIN_CROSS_PORTAL_13_student_portal_permitted_finance_mobile.png',
      path: scr13Path,
      viewport: '390x844 (Mobile)',
    });
    console.log(`✓ [SCREENSHOT 13/14] Saved: TC_FIN_CROSS_PORTAL_13_student_portal_permitted_finance_mobile.png`);

    // ------------------------------------------------------------------------
    // SCENARIO 14: STUDENT PORTAL RESTRICTED POLICY BANNER MOBILE
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 14: Student Portal Restricted Policy Banner Mobile ---');
    await db.portalSchoolConfig.update({
      where: { tenantId_schoolId: { tenantId, schoolId } },
      data: { allowStudentFinancials: false },
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/student/finance` });
    await sleep(2500);

    const mobileRestrictedVerification = await cdp.evaluate(`(() => {
      const text = document.body.innerText;
      const bannerVisible = text.includes('Student Financial View Restricted');
      const bannerDescription = text.includes('managed exclusively by registered parents and guardians');
      const hasPaymentButtons = Array.from(document.querySelectorAll('button')).some(b =>
        b.innerText.includes('Pay') || b.innerText.includes('Checkout')
      );
      const exposesTuition = text.includes('Senior Tuition') || text.includes('INV-BRW');
      return { bannerVisible, bannerDescription, hasPaymentButtons, exposesTuition };
    })()`);

    assert.ok(mobileRestrictedVerification.bannerVisible, 'Restriction banner must be visible on mobile');
    assert.ok(mobileRestrictedVerification.bannerDescription, 'Restriction description must be visible on mobile');
    assert.ok(!mobileRestrictedVerification.hasPaymentButtons, 'Restricted student must not see payment buttons on mobile');
    assert.ok(!mobileRestrictedVerification.exposesTuition, 'Restricted student must not see tuition fee lines on mobile');
    console.log(`  Student restricted banner verified on mobile: bannerVisible=${mobileRestrictedVerification.bannerVisible}`);

    const scr14Path = path.join(ARTIFACT_DIR, 'TC_FIN_CROSS_PORTAL_14_student_portal_restricted_policy_mobile.png');
    await cdp.captureScreenshot(scr14Path);
    executedArtifacts.push({
      scenario: 'Scenario 14: Student Portal Restricted Banner (Mobile)',
      file: 'TC_FIN_CROSS_PORTAL_14_student_portal_restricted_policy_mobile.png',
      path: scr14Path,
      viewport: '390x844 (Mobile)',
    });
    console.log(`✓ [SCREENSHOT 14/14] Saved: TC_FIN_CROSS_PORTAL_14_student_portal_restricted_policy_mobile.png`);

    // ========================================================================
    // CRYPTOGRAPHIC HASH & ARTIFACT UNIQUENESS VERIFICATION
    // ========================================================================
    console.log('\n========================================================================');
    console.log(' ARTIFACT INTEGRITY & CRYPTOGRAPHIC VERIFICATION');
    console.log('========================================================================\n');

    const artifactResults = executedArtifacts.map((art, idx) => {
      const meta = getFileHashAndSize(art.path);
      return {
        index: idx + 1,
        scenario: art.scenario,
        filename: art.file,
        viewport: art.viewport,
        sizeBytes: meta.size,
        sha256: meta.hash,
      };
    });

    console.table(
      artifactResults.map((r) => ({
        '#': r.index,
        Viewport: r.viewport,
        Filename: r.filename,
        Bytes: r.sizeBytes,
        'SHA-256 (first 16)': r.sha256.slice(0, 16) + '...',
      }))
    );

    // Assert that Scenario 1 and Scenario 2 are NOT identical (Admin Workspace vs Admin Modal)
    assert.notStrictEqual(
      artifactResults[0].sha256,
      artifactResults[1].sha256,
      'CRITICAL REGRESSION PREVENTED: Scenario 1 and Scenario 2 screenshots must NOT have identical SHA-256 hashes!'
    );
    console.log('✓ [INTEGRITY] Scenario 1 (Workspace) and Scenario 2 (Modal) hashes are strictly distinct.');

    // Assert that Scenario 7, 8, and 9 are NOT identical (Admin Mobile Workspace vs Drawer vs Modal)
    assert.notStrictEqual(
      artifactResults[6].sha256,
      artifactResults[7].sha256,
      'Scenario 7 and Scenario 8 screenshots must have distinct hashes'
    );
    assert.notStrictEqual(
      artifactResults[7].sha256,
      artifactResults[8].sha256,
      'Scenario 8 and Scenario 9 screenshots must have distinct hashes'
    );
    console.log('✓ [INTEGRITY] Mobile Admin scenarios (Workspace, Drawer, Modal) hashes are strictly distinct.');

    // Assert that Scenario 10 and Scenario 11 are NOT identical (Parent Mobile collapsed vs expanded)
    assert.notStrictEqual(
      artifactResults[9].sha256,
      artifactResults[10].sha256,
      'Scenario 10 and Scenario 11 screenshots must have distinct hashes'
    );
    console.log('✓ [INTEGRITY] Parent mobile collapsed vs expanded itemized hashes are strictly distinct.');

    console.log('\n========================================================================');
    console.log(' ALL 14 BROWSER ACCEPTANCE SCENARIOS (6 DESKTOP + 8 MOBILE) PASSED (100%)');
    console.log('========================================================================\n');
  } finally {
    if (cdp) {
      try { await cdp.close(); } catch {}
    }
    if (chromeProc) {
      killProcess(chromeProc);
    }
    if (apiProc) {
      killProcess(apiProc);
    }
    if (webProc) {
      killProcess(webProc);
    }
    try {
      if (fs.existsSync(USER_DATA_DIR)) {
        fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
      }
    } catch {}
    await db.$disconnect();
  }
}

runCrossPortalBrowserAcceptance()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('FATAL BROWSER ACCEPTANCE ERROR:', err);
    process.exit(1);
  });
