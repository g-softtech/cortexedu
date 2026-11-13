/**
 * SchoolOS v2 — Finance Vertical Stage 2, Phase 2D.3
 * Receipts Registry & Branded Print Service Browser Acceptance Suite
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
  EnrollmentStatus,
  FinFeeCategory,
  FinBillingTargetType,
  FinBillingRunStatus,
  FinInvoiceStatus,
  FinAccountCategory,
} = require('../apps/api/node_modules/@schoolos/database');
const argon2 = require('../apps/api/node_modules/argon2');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_fin_stage2d3_' + Date.now());
const DEBUG_PORT = 9336;
const TARGET_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
const DEV_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev';
const API_PORT = 3005;
const WEB_PORT = 3002;

const prisma = new PrismaClient({
  datasources: { db: { url: TARGET_DB_URL } },
});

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

async function main() {
  console.log('=========================================================================');
  console.log('   SCHOOLOS v2 — FINANCE STAGE 2 PHASE 2D.3 BROWSER ACCEPTANCE SUITE');
  console.log('=========================================================================\n');

  // 1. Safety Check: Database Invariant Verification
  const [db] = await prisma.$queryRaw`SELECT current_database() as db_name;`;
  console.log(`[SAFETY CHECK] Target Test Database: '${db.db_name}'`);
  assert.strictEqual(db.db_name, 'schoolos_v2_test', 'Must run strictly against schoolos_v2_test!');

  const devPrisma = new PrismaClient({ datasources: { db: { url: DEV_DB_URL } } });
  const devTables = await devPrisma.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  console.log(`[SAFETY CHECK] Baseline Development Database (schoolos_v2_dev): ${devTables.length} tables (FROZEN)`);
  assert.strictEqual(devTables.length, 21, 'Development database must remain frozen at 21 tables!');
  await devPrisma.$disconnect();

  // 2. Provision Isolated Test Fixtures in schoolos_v2_test
  console.log('\n[FIXTURES] Provisioning Stage 2D.3 test fixtures in schoolos_v2_test...');
  const suffix = `STG2D3_${Date.now()}`;
  const passwordHash = await argon2.hash('Password123!');

  // Roles lookup
  const roleBursar = await prisma.role.findFirst({ where: { code: 'BURSAR' } }) ||
    await prisma.role.create({ data: { name: 'Bursar', code: 'BURSAR', description: 'Bursar' } });
  const roleTeacher = await prisma.role.findFirst({ where: { code: 'TEACHER' } }) ||
    await prisma.role.create({ data: { name: 'Teacher', code: 'TEACHER', description: 'Teacher' } });

  // Organization & School
  const tenant = await prisma.tenant.create({
    data: { name: `Crown Academy Group ${suffix}`, slug: `crown-${suffix.toLowerCase()}`, status: 'ACTIVE' },
  });

  const school = await prisma.school.create({
    data: { tenantId: tenant.id, name: `Crown High School ${suffix}`, code: `CRN_${suffix}`, status: 'ACTIVE' },
  });

  const campus = await prisma.campus.create({
    data: { tenantId: tenant.id, schoolId: school.id, name: 'Victoria Island Campus', code: `VIC_${suffix}` },
  });

  // Chart of accounts
  const coaData = [
    { code: '1010', name: 'School Operating Bank Account', category: FinAccountCategory.ASSET, normalBalance: 'DEBIT' },
    { code: '1020', name: 'Cash-in-Hand / Cashier Till', category: FinAccountCategory.ASSET, normalBalance: 'DEBIT' },
    { code: '1200', name: 'Accounts Receivable (Students)', category: FinAccountCategory.ASSET, normalBalance: 'DEBIT' },
    { code: '2020', name: 'Unapplied Payments Clearing', category: FinAccountCategory.LIABILITY, normalBalance: 'CREDIT' },
    { code: '4010', name: 'Tuition Fee Revenue', category: FinAccountCategory.REVENUE, normalBalance: 'CREDIT' },
  ];

  const accounts = {};
  for (const c of coaData) {
    accounts[c.code] = await prisma.finAccount.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        code: c.code,
        name: c.name,
        category: c.category,
        normalBalance: c.normalBalance,
        isActive: true,
      },
    });
  }

  // Academic structure
  const academicYear = await prisma.academicYear.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      name: `2026/2027 ${suffix}`,
      code: `AY_${suffix}`,
      startDate: new Date('2026-09-01'),
      endDate: new Date('2027-07-31'),
      status: 'ACTIVE',
    },
  });

  const term1 = await prisma.academicTerm.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      name: `Term 1 ${suffix}`,
      code: `T1_${suffix}`,
      startDate: new Date('2026-09-01'),
      endDate: new Date('2026-12-18'),
      status: 'ACTIVE',
    },
  });

  const classSS2 = await prisma.class.create({
    data: { tenantId: tenant.id, schoolId: school.id, name: `SS 2 ${suffix}`, code: `SS2_${suffix}`, status: 'ACTIVE' },
  });

  const student = await prisma.student.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      currentCampusId: campus.id,
      firstName: 'Chidinma',
      lastName: 'Adeyemi',
      studentNumber: `CRN-STU-${suffix}`,
      status: 'ACTIVE',
    },
  });

  // Accounting Period
  const period = await prisma.finAccountingPeriod.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      name: `September 2026 ${suffix}`,
      startDate: new Date('2026-09-01'),
      endDate: new Date('2026-09-30'),
      status: 'OPEN',
    },
  });

  // Bursar User
  const bursarEmail = `bursar.${suffix.toLowerCase()}@crown.test`;
  const userBursar = await prisma.user.create({
    data: {
      email: bursarEmail,
      passwordHash,
      firstName: 'Folashade',
      lastName: 'Ogunlesi',
      isActive: true,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: 'ACTIVE',
          roleAssignments: { create: { roleId: roleBursar.id } },
        },
      },
      schoolAccess: {
        create: { tenantId: tenant.id, schoolId: school.id, status: 'ACTIVE' },
      },
    },
  });

  // Teacher User for lockout verification
  const teacherEmail = `teacher.${suffix.toLowerCase()}@crown.test`;
  const userTeacher = await prisma.user.create({
    data: {
      email: teacherEmail,
      passwordHash,
      firstName: 'Ibrahim',
      lastName: 'Suleiman',
      isActive: true,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: 'ACTIVE',
          roleAssignments: { create: { roleId: roleTeacher.id } },
        },
      },
      schoolAccess: {
        create: { tenantId: tenant.id, schoolId: school.id, status: 'ACTIVE' },
      },
    },
  });

  // Login Bursar to get token
  const bursarLogin = await makeApiRequest('POST', '/api/v1/auth/login', {
    email: bursarEmail,
    password: 'Password123!',
  });
  assert.strictEqual(bursarLogin.status, 200, 'Bursar login must succeed');
  const bursarToken = bursarLogin.data.data.accessToken;

  // Select workspace for Bursar
  await makeApiRequest('POST', '/api/v1/auth/select-workspace', {
    tenantId: tenant.id,
    schoolId: school.id,
  }, bursarToken);

  // Login Teacher to get token
  const teacherLogin = await makeApiRequest('POST', '/api/v1/auth/login', {
    email: teacherEmail,
    password: 'Password123!',
  });
  assert.strictEqual(teacherLogin.status, 200, 'Teacher login must succeed');
  const teacherToken = teacherLogin.data.data.accessToken;

  await makeApiRequest('POST', '/api/v1/auth/select-workspace', {
    tenantId: tenant.id,
    schoolId: school.id,
  }, teacherToken);

  // Create Invoice for student: ₦100,000 tuition
  const invoice = await prisma.finInvoice.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      campusId: campus.id,
      studentId: student.id,
      academicYearId: academicYear.id,
      termId: term1.id,
      invoiceNumber: `INV-2026-${suffix.slice(-6)}`,
      issueDate: new Date('2026-09-05'),
      dueDate: new Date('2026-09-30'),
      subtotalAmount: 100000.0,
      discountAmount: 0.0,
      totalAmount: 100000.0,
      paidAmount: 0.0,
      balanceRemaining: 100000.0,
      status: FinInvoiceStatus.DRAFT,
      createdById: userBursar.id,
    },
  });

  await prisma.finInvoiceItem.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      invoiceId: invoice.id,
      revenueAccountId: accounts['4010'].id,
      revenueAccountCode: '4010',
      name: 'Senior Secondary Tuition (First Term)',
      description: 'Senior Secondary Tuition (First Term)',
      category: 'TUITION',
      quantity: 1,
      unitAmount: 100000.0,
      subtotalAmount: 100000.0,
    },
  });

  await prisma.finInvoice.update({
    where: { id: invoice.id },
    data: { status: FinInvoiceStatus.ISSUED },
  });

  // Post Cash Payment with Overpayment: ₦125,000 (settles ₦100,000 invoice, leaves ₦25,000 unapplied)
  const paymentPayload = {
    schoolId: school.id,
    campusId: campus.id,
    studentId: student.id,
    amount: 125000.0,
    paymentDate: '2026-09-10T10:00:00.000Z',
    channel: 'CASH',
    payerName: 'Chief Olumide Adeyemi',
    payerRelationship: 'Father / Guardian',
    payerPhone: '+234 803 123 4567',
    payerEmail: 'o.adeyemi@family.ng',
    notes: 'First Term Full Settlement + Advance Payment for Next Term',
    idempotencyKey: `PAY-REC-BROWSER-${suffix}`,
    autoAllocate: true,
  };

  const paymentRes = await makeApiRequest('POST', '/api/v1/finance/payments', paymentPayload, bursarToken);
  assert.strictEqual(paymentRes.status, 201, 'Payment creation must succeed');
  const payment = paymentRes.data.data;
  console.log(`✓ Confirmed Payment recorded: ${payment.paymentNumber} (Amount: ₦${payment.amount})`);

  // Issue Official Receipt via API
  const receiptRes = await makeApiRequest('POST', `/api/v1/finance/payments/${payment.id}/receipt`, {}, bursarToken);
  assert.strictEqual(receiptRes.status, 201, 'Receipt issuance must succeed');
  const receipt = receiptRes.data.data;
  console.log(`✓ Official Receipt generated: ${receipt.receiptNumber} (Total: ₦${receipt.totalAmount}, Unapplied: ₦${receipt.unappliedAmount})`);

  console.log('✓ All test fixtures ready for browser acceptance.\n');

  // 3. Launch Headless Chrome via CDP
  console.log(`[BROWSER] Launching headless Chrome on debugging port ${DEBUG_PORT}...`);
  const chromeProc = spawn(CHROME_PATH, [
    '--headless=new',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-extensions',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${USER_DATA_DIR}`,
    '--disable-gpu',
    '--window-size=1440,960',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ], { detached: false });

  let tabs;
  for (let i = 0; i < 30; i++) {
    try {
      tabs = await CDP.getTabs(DEBUG_PORT);
      if (tabs && tabs.length > 0) break;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  assert.ok(tabs && tabs.length > 0, 'Chrome debugging connection failed');

  const cdp = new CDP(tabs[0].webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('DOM.enable');

  // Listen to client console and exceptions
  const originalOnMessage = cdp.ws.onmessage;
  cdp.ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);
      if (msg.method === 'Runtime.exceptionThrown') {
        console.error('  [CLIENT EXCEPTION]', JSON.stringify(msg.params.exceptionDetails));
      }
      if (msg.method === 'Runtime.consoleAPICalled' && (msg.params.type === 'error' || msg.params.type === 'warning')) {
        console.error('  [BROWSER CONSOLE]', msg.params.type, msg.params.args.map(a => a.value || a.description).join(' '));
      }
    } catch {}
    if (originalOnMessage) originalOnMessage(event);
  };

  const capturedScreenshots = [];
  async function takeScreenshot(name) {
    const filename = `TC_FIN_STAGE2D3_${name}.png`;
    const targetPath = path.join(ARTIFACT_DIR, filename);
    await cdp.captureScreenshot(targetPath);
    console.log(`  [SCREENSHOT] Saved: ${filename}`);
    capturedScreenshots.push({ name, filename, path: targetPath });
    return targetPath;
  }

  async function loginAsInBrowser(token, userLabel) {
    console.log(`\n[AUTH] Browser session injection for ${userLabel}...`);
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/login` });
    await cdp.waitFor("window.location.href.includes('/login') && Boolean(document.querySelector('input'))", 15000);
    await new Promise((r) => setTimeout(r, 600));

    await cdp.evaluate(`
      (() => {
        sessionStorage.setItem('schoolos_session_token', '${token}');
        localStorage.setItem('schoolos_session_token', '${token}');
      })()
    `);
    console.log(`✓ Token injected into browser session.`);
  }

  try {
    // A. Login as Bursar
    await loginAsInBrowser(bursarToken, 'Bursar');

    // B. Navigate to Official Receipts Registry
    console.log('\n[TEST 1] Navigating to Official Receipts Registry (/dashboard/finance/receipts)...');
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/dashboard/finance/receipts` });
    await cdp.waitFor("Boolean(document.querySelector('h1'))", 15000);
    await new Promise((r) => setTimeout(r, 1200));

    const bodyText = await cdp.evaluate("document.body.innerText");
    console.log(`  Full Page Body Text:\n${bodyText}\n`);

    // Verify page content
    const pageTitle = await cdp.evaluate("document.querySelector('h1')?.innerText");
    console.log(`  Page Title: "${pageTitle}"`);
    assert.strictEqual(pageTitle, 'Official Payment Receipts');

    // Verify receipt row in table
    const receiptRowText = await cdp.evaluate("document.querySelector('tbody tr')?.innerText");
    console.log(`  First Table Row: ${receiptRowText?.slice(0, 80)}...`);
    assert.ok(receiptRowText?.includes(receipt.receiptNumber), 'Must show issued receipt number');

    // Screenshot 1: Receipts Registry Workspace (Dark theme default)
    await takeScreenshot('01_receipts_registry_workspace_dark');

    // C. Click "View & Print" to open ReceiptPrintModal
    console.log('\n[TEST 2] Opening Official Receipt Modal...');
    await cdp.evaluate(`
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('View & Print'));
      if (btn) btn.click();
    `);
    await cdp.waitFor("Boolean(document.querySelector('#printable-receipt-document'))", 10000);
    await new Promise((r) => setTimeout(r, 800));

    // Verify modal elements
    const modalReceiptNum = await cdp.evaluate("document.querySelector('#receipt-doc-number')?.innerText || document.querySelector('#printable-receipt-document')?.innerText");
    assert.ok(modalReceiptNum?.includes(receipt.receiptNumber), 'Receipt document must show receipt number');

    // Screenshot 2: Branded Receipt Modal Preview in Dark Mode
    await takeScreenshot('02_receipt_preview_dark');

    // D. Switch to Light Mode and verify receipt modal
    console.log('\n[TEST 3] Toggling Light Mode preview...');
    await cdp.evaluate(`
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      document.documentElement.setAttribute('data-theme', 'light');
    `);
    await new Promise((r) => setTimeout(r, 500));

    // Screenshot 3: Branded Receipt Modal Preview in Light Mode
    await takeScreenshot('03_receipt_preview_light');

    // E. Emulate @media print layout
    console.log('\n[TEST 4] Emulating @media print layout...');
    await cdp.send('Emulation.setEmulatedMedia', { media: 'print' });
    await new Promise((r) => setTimeout(r, 500));

    // Screenshot 4: High-contrast @media print layout
    await takeScreenshot('04_receipt_print_layout');

    // Reset media emulation
    await cdp.send('Emulation.setEmulatedMedia', { media: '' });

    // F. Close Modal
    await cdp.evaluate(`
      const closeBtn = document.querySelector('#receipt-modal-backdrop button');
      if (closeBtn) closeBtn.click();
    `);
    await new Promise((r) => setTimeout(r, 500));

    // G. Verify Teacher Role Lockout
    console.log('\n[TEST 5] Testing RBAC: Teacher access lockout on /dashboard/finance/receipts...');
    await loginAsInBrowser(teacherToken, 'Teacher');
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/dashboard/finance/receipts` });
    await cdp.waitFor("Boolean(document.querySelector('h2'))", 15000);
    await new Promise((r) => setTimeout(r, 800));

    const lockoutHeading = await cdp.evaluate("document.querySelector('h2')?.innerText");
    console.log(`  Lockout Heading: "${lockoutHeading}"`);
    assert.strictEqual(lockoutHeading, 'Access Restricted');

    // Screenshot 5: Teacher Lockout
    await takeScreenshot('05_teacher_role_lockout');

    console.log('\n=========================================================================');
    console.log('   ALL FINANCE STAGE 2 PHASE 2D.3 BROWSER ACCEPTANCE TESTS PASSED (100%)');
    console.log('=========================================================================');
    console.log(`Total Artifacts Captured: ${capturedScreenshots.length}`);
    capturedScreenshots.forEach((s) => console.log(` - ${s.filename}`));
  } finally {
    // Teardown browser
    await cdp.close();
    chromeProc.kill('SIGKILL');
    try {
      fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
    } catch {}
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('\n❌ Browser acceptance failed:', err);
  process.exit(1);
});
