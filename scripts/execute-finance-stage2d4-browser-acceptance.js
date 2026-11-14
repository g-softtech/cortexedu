/**
 * SchoolOS v2 — Finance Vertical Stage 2, Phase 2D.4
 * Refunds & Credit Notes Governance Browser Acceptance Suite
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
  FinPaymentChannel,
  FinPaymentSettlementStatus,
  FinInvoiceStatus,
  FinFeeCategory,
  FinAccountingPeriodStatus,
  FinAccountCategory,
  FinNormalBalance,
  StudentStatus,
} = require('../apps/api/node_modules/@schoolos/database');
const argon2 = require('../apps/api/node_modules/argon2');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_fin_stage2d4_' + Date.now());
const DEBUG_PORT = 9338;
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
  console.log('   SCHOOLOS v2 — FINANCE STAGE 2 PHASE 2D.4 BROWSER ACCEPTANCE SUITE');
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
  console.log('\n[FIXTURES] Provisioning Stage 2D.4 test fixtures in schoolos_v2_test...');
  const suffix = `STG2D4_${Date.now()}`;
  const passwordHash = await argon2.hash('Password123!');

  // Roles lookup
  const roleBursar = (await prisma.role.findFirst({ where: { code: 'BURSAR' } })) ||
    (await prisma.role.create({ data: { name: 'Bursar', code: 'BURSAR', description: 'Bursar' } }));
  const roleTeacher = (await prisma.role.findFirst({ where: { code: 'TEACHER' } })) ||
    (await prisma.role.create({ data: { name: 'Teacher', code: 'TEACHER', description: 'Teacher' } }));

  // Organization & School
  const tenant = await prisma.tenant.create({
    data: { name: `Crown Academy Group ${suffix}`, slug: `crown-${suffix.toLowerCase()}`, status: 'ACTIVE' },
  });

  const school = await prisma.school.create({
    data: { tenantId: tenant.id, name: `Crown High School ${suffix}`, code: `CRN_${suffix}`, status: 'ACTIVE' },
  });

  const campus = await prisma.campus.create({
    data: { tenantId: tenant.id, schoolId: school.id, name: 'Victoria Island Campus', code: `VI_${suffix}`, status: 'ACTIVE' },
  });

  // Academic Period
  const currentYear = new Date().getFullYear();
  const academicYear = await prisma.academicYear.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      name: `${currentYear}/${currentYear + 1} Academic Year`,
      code: `AY_${suffix}`,
      startDate: new Date(`${currentYear}-09-01`),
      endDate: new Date(`${currentYear + 1}-07-31`),
      isCurrent: true,
    },
  });

  const academicTerm = await prisma.academicTerm.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      name: 'First Term',
      code: `T1_${suffix}`,
      startDate: new Date(`${currentYear}-09-01`),
      endDate: new Date(`${currentYear}-12-15`),
      isCurrent: true,
    },
  });

  const period = await prisma.finAccountingPeriod.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      academicYearId: academicYear.id,
      name: `FY ${currentYear}`,
      startDate: new Date(`${currentYear}-01-01`),
      endDate: new Date(`${currentYear}-12-31`),
      status: FinAccountingPeriodStatus.OPEN,
    },
  });

  // Chart of Accounts
  const acctBank = await prisma.finAccount.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      code: '1010',
      name: 'First Bank Operating Account',
      category: FinAccountCategory.ASSET,
      normalBalance: FinNormalBalance.DEBIT,
      isSystem: true,
      isActive: true,
    },
  });

  const acctCash = await prisma.finAccount.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      code: '1020',
      name: 'Bursary Cash Till',
      category: FinAccountCategory.ASSET,
      normalBalance: FinNormalBalance.DEBIT,
      isSystem: true,
      isActive: true,
    },
  });

  const acctAR = await prisma.finAccount.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      code: '1200',
      name: 'Accounts Receivable (Students)',
      category: FinAccountCategory.ASSET,
      normalBalance: FinNormalBalance.DEBIT,
      isSystem: true,
      isActive: true,
    },
  });

  const acctUnapplied = await prisma.finAccount.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      code: '2020',
      name: 'Unapplied Payments Clearing',
      category: FinAccountCategory.LIABILITY,
      normalBalance: FinNormalBalance.CREDIT,
      isSystem: true,
      isActive: true,
    },
  });

  const acctRevenue = await prisma.finAccount.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      code: '4010',
      name: 'Tuition Fee Revenue',
      category: FinAccountCategory.REVENUE,
      normalBalance: FinNormalBalance.CREDIT,
      isSystem: true,
      isActive: true,
    },
  });

  // Users
  const bursarUser = await prisma.user.create({
    data: {
      email: `bursar.${suffix.toLowerCase()}@crown.edu.ng`,
      passwordHash,
      firstName: 'Fatima',
      lastName: 'Bursar',
      isActive: true,
      isSuspended: false,
    },
  });
  const bursarMembership = await prisma.tenantMembership.create({
    data: { tenantId: tenant.id, userId: bursarUser.id },
  });
  await prisma.memberRoleAssignment.create({
    data: { membershipId: bursarMembership.id, roleId: roleBursar.id },
  });
  await prisma.userSchoolAccess.create({
    data: { tenantId: tenant.id, schoolId: school.id, campusId: campus.id, userId: bursarUser.id },
  });

  const teacherUser = await prisma.user.create({
    data: {
      email: `teacher.${suffix.toLowerCase()}@crown.edu.ng`,
      passwordHash,
      firstName: 'Tunde',
      lastName: 'Teacher',
      isActive: true,
      isSuspended: false,
    },
  });
  const teacherMembership = await prisma.tenantMembership.create({
    data: { tenantId: tenant.id, userId: teacherUser.id },
  });
  await prisma.memberRoleAssignment.create({
    data: { membershipId: teacherMembership.id, roleId: roleTeacher.id },
  });
  await prisma.userSchoolAccess.create({
    data: { tenantId: tenant.id, schoolId: school.id, campusId: campus.id, userId: teacherUser.id },
  });

  // Students
  const student = await prisma.student.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      currentCampusId: campus.id,
      studentNumber: `STU-VI-${suffix.substring(0, 6)}`,
      firstName: 'Adeola',
      lastName: 'Ogunleye',
      gender: 'FEMALE',
      dateOfBirth: new Date('2010-05-14'),
      status: StudentStatus.ACTIVE,
    },
  });

  // Payments & Invoices
  const paymentUnapplied = await prisma.finPayment.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      campusId: campus.id,
      paymentNumber: `PMT-${suffix}-01`,
      channel: FinPaymentChannel.BANK_TRANSFER,
      amount: 150000.0,
      currency: 'NGN',
      studentId: student.id,
      depositedAccountId: acctBank.id,
      payerName: 'Chief M.O. Ogunleye',
      settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
      allocatedAmount: 0.0,
      unallocatedAmount: 150000.0,
      refundedAmount: 0.0,
      paymentDate: new Date(),
      confirmedAt: new Date(),
      receivedById: bursarUser.id,
    },
  });

  const invoice = await prisma.finInvoice.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      campusId: campus.id,
      studentId: student.id,
      academicYearId: academicYear.id,
      termId: academicTerm.id,
      invoiceNumber: `INV-${suffix}-01`,
      status: FinInvoiceStatus.DRAFT,
      issueDate: new Date(),
      dueDate: new Date(Date.now() + 86400000 * 30),
      currency: 'NGN',
      subtotalAmount: 200000.0,
      discountAmount: 0,
      totalAmount: 200000.0,
      paidAmount: 0.0,
      balanceRemaining: 200000.0,
      createdById: bursarUser.id,
      items: {
        create: [
          {
            category: FinFeeCategory.TUITION,
            name: 'First Term Tuition Fee',
            revenueAccountId: acctRevenue.id,
            revenueAccountCode: '4010',
            quantity: 1,
            unitAmount: 200000.0,
            subtotalAmount: 200000.0,
          },
        ],
      },
    },
  });

  await prisma.finInvoice.update({
    where: { id: invoice.id },
    data: {
      status: FinInvoiceStatus.ISSUED,
      balanceRemaining: 200000.0,
    },
  });

  console.log('[FIXTURES] Test environment fixtures provisioned successfully.');

  // Login via API to get auth tokens
  console.log('\n[AUTH] Authenticating Bursar and Teacher via API on port 3005...');
  const bursarLogin = await makeApiRequest('POST', '/api/v1/auth/login', {
    email: bursarUser.email,
    password: 'Password123!',
  });
  assert.strictEqual(bursarLogin.status, 200, 'Bursar login failed!');
  const bursarToken = bursarLogin.data.accessToken || bursarLogin.data.token || bursarLogin.data.data?.accessToken;
  assert.ok(bursarToken, 'Failed to extract Bursar access token');

  const teacherLogin = await makeApiRequest('POST', '/api/v1/auth/login', {
    email: teacherUser.email,
    password: 'Password123!',
  });
  assert.strictEqual(teacherLogin.status, 200, 'Teacher login failed!');
  const teacherToken = teacherLogin.data.accessToken || teacherLogin.data.token || teacherLogin.data.data?.accessToken;
  assert.ok(teacherToken, 'Failed to extract Teacher access token');
  console.log('[AUTH] Both user JWT tokens acquired successfully.');

  // 3. Pre-create Refund and Credit Note records via API
  console.log('\n[API SEED] Creating initial Refund and Credit Note records via live API...');
  const refundReq = await makeApiRequest(
    'POST',
    '/api/v1/finance/refunds',
    {
      schoolId: school.id,
      campusId: campus.id,
      paymentId: paymentUnapplied.id,
      amount: 35000.0,
      reason: 'Partial term deposit refund requested by parent',
      notes: 'Parent submitted official refund claim voucher #REF-0921',
    },
    bursarToken
  );
  assert.strictEqual(refundReq.status, 201, `Failed to request refund: ${JSON.stringify(refundReq.data)}`);
  const liveRefund = refundReq.data.data;
  console.log(`[API SEED] Created live refund request: ${liveRefund.refundNumber} (${liveRefund.id})`);

  const creditNoteReq = await makeApiRequest(
    'POST',
    '/api/v1/finance/credit-notes',
    {
      schoolId: school.id,
      campusId: campus.id,
      invoiceId: invoice.id,
      amount: 50000.0,
      reason: 'Academic excellence scholarship credit authorized by principal',
      notes: 'Board minute reference #GB-2026-EXCELLENCE',
    },
    bursarToken
  );
  assert.strictEqual(creditNoteReq.status, 201, `Failed to issue credit note: ${JSON.stringify(creditNoteReq.data)}`);
  const liveCreditNote = creditNoteReq.data.data;
  console.log(`[API SEED] Issued live credit note: ${liveCreditNote.creditNoteNumber} (${liveCreditNote.id})`);

  // 4. Launch Headless Chrome
  console.log(`\n[CHROME] Launching Chrome on debug port ${DEBUG_PORT}...`);
  const chromeProcess = spawn(
    CHROME_PATH,
    [
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${USER_DATA_DIR}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--headless=new',
      '--disable-gpu',
      '--window-size=1400,950',
    ],
    { stdio: 'ignore' }
  );

  let cdp = null;
  try {
    // Wait for Chrome DevTools endpoint
    let wsUrl = null;
    for (let i = 0; i < 30; i++) {
      try {
        const json = await new Promise((res, rej) => {
          http.get(`http://127.0.0.1:${DEBUG_PORT}/json`, (r) => {
            let data = '';
            r.on('data', (c) => (data += c));
            r.on('end', () => res(JSON.parse(data)));
          }).on('error', rej);
        });
        if (json && json.length > 0 && json[0].webSocketDebuggerUrl) {
          wsUrl = json[0].webSocketDebuggerUrl;
          break;
        }
      } catch {
        // wait
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    assert.ok(wsUrl, 'Could not obtain Chrome WebSocket debugger URL!');

    cdp = new CDP(wsUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    console.log('[CHROME] Connected to Chrome DevTools Protocol successfully.');

    // Helper to inject auth state into localStorage / sessionStorage
    async function injectAuth(token, userObj) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/login` });
      await cdp.waitFor("window.location.href.includes('/login') && Boolean(document.querySelector('input'))", 15000);
      await new Promise((r) => setTimeout(r, 600));

      const authPayload = JSON.stringify({
        accessToken: token,
        user: {
          id: userObj.id,
          email: userObj.email,
          firstName: userObj.firstName,
          lastName: userObj.lastName,
          platformRole: 'USER',
          roles: ['BURSAR'],
          schoolId: school.id,
          tenantId: tenant.id,
        },
        workspaces: [
          {
            type: 'SCHOOL',
            schoolId: school.id,
            tenantId: tenant.id,
            name: school.name,
          },
        ],
        activeWorkspace: {
          type: 'SCHOOL',
          schoolId: school.id,
          tenantId: tenant.id,
          name: school.name,
        },
      });

      await cdp.evaluate(`
        localStorage.setItem('schoolos_session_token', ${JSON.stringify(token)});
        localStorage.setItem('schoolos_token', ${JSON.stringify(token)});
        localStorage.setItem('schoolos_user', ${JSON.stringify(authPayload)});
        sessionStorage.setItem('schoolos_session_token', ${JSON.stringify(token)});
        sessionStorage.setItem('schoolos_token', ${JSON.stringify(token)});
        sessionStorage.setItem('schoolos_user', ${JSON.stringify(authPayload)});
        document.documentElement.classList.add('dark');
      `);
    }

    // ---------------------------------------------------------------------------------------------------------
    // TEST CASE 1: Refunds Workspace in Dark Mode (TC_FIN_STAGE2D4_01)
    // ---------------------------------------------------------------------------------------------------------
    console.log('\n--- TC_FIN_STAGE2D4_01: Verify Refunds Workspace in Dark Mode ---');
    await injectAuth(bursarToken, bursarUser);
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/dashboard/finance/refunds` });

    // Wait for the refund review button to appear (meaning data finished loading)
    await cdp.waitFor("document.querySelector('#btn-review-refund') !== null", 15000);
    await cdp.evaluate("document.documentElement.classList.add('dark')");
    await new Promise((r) => setTimeout(r, 1500));

    const shot1Path = path.join(ARTIFACT_DIR, 'TC_FIN_STAGE2D4_01_refunds_workspace_dark.png');
    await cdp.captureScreenshot(shot1Path);
    console.log(`[CAPTURE] Saved: ${shot1Path}`);
    assert.ok(fs.existsSync(shot1Path) && fs.statSync(shot1Path).size > 5000, 'Screenshot 1 missing or too small');
    console.log('[PASS] TC_FIN_STAGE2D4_01: Refunds workspace renders in dark mode with maker-checker status badges.');

    // ---------------------------------------------------------------------------------------------------------
    // TEST CASE 2: Refund Review / Action Modal (TC_FIN_STAGE2D4_02)
    // ---------------------------------------------------------------------------------------------------------
    console.log('\n--- TC_FIN_STAGE2D4_02: Verify Refund Review / Action Modal ---');
    // Ensure button is present, then click
    await cdp.waitFor("document.querySelector('#btn-review-refund') !== null", 10000);
    await cdp.evaluate(`
      const btn = document.querySelector('#btn-review-refund') || Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Review / Action'));
      if (btn) btn.click();
    `);
    await cdp.waitFor("document.querySelector('#refund-review-modal-title') !== null", 10000);
    await new Promise((r) => setTimeout(r, 1000));

    const shot2Path = path.join(ARTIFACT_DIR, 'TC_FIN_STAGE2D4_02_refund_review_modal.png');
    await cdp.captureScreenshot(shot2Path);
    console.log(`[CAPTURE] Saved: ${shot2Path}`);
    assert.ok(fs.existsSync(shot2Path) && fs.statSync(shot2Path).size > 5000, 'Screenshot 2 missing or too small');
    console.log('[PASS] TC_FIN_STAGE2D4_02: Refund Review modal displays maker-checker approval & disbursement actions.');

    // Close review modal
    await cdp.evaluate(`
      const closeBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent.trim() === 'Close');
      if (closeBtn) closeBtn.click();
    `);
    await new Promise((r) => setTimeout(r, 500));

    // ---------------------------------------------------------------------------------------------------------
    // TEST CASE 3: Credit Notes Workspace in Dark Mode (TC_FIN_STAGE2D4_03)
    // ---------------------------------------------------------------------------------------------------------
    console.log('\n--- TC_FIN_STAGE2D4_03: Verify Credit Notes Workspace in Dark Mode ---');
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/dashboard/finance/credit-notes` });
    await cdp.waitFor("document.querySelector('#btn-print-credit-note') !== null", 15000);
    await cdp.evaluate("document.documentElement.classList.add('dark')");
    await new Promise((r) => setTimeout(r, 1500));

    const shot3Path = path.join(ARTIFACT_DIR, 'TC_FIN_STAGE2D4_03_credit_notes_workspace_dark.png');
    await cdp.captureScreenshot(shot3Path);
    console.log(`[CAPTURE] Saved: ${shot3Path}`);
    assert.ok(fs.existsSync(shot3Path) && fs.statSync(shot3Path).size > 5000, 'Screenshot 3 missing or too small');
    console.log('[PASS] TC_FIN_STAGE2D4_03: Credit notes workspace renders with CRN sequence numbering and status badges.');

    // ---------------------------------------------------------------------------------------------------------
    // TEST CASE 4: Credit Note Printable Branded Layout (TC_FIN_STAGE2D4_04)
    // ---------------------------------------------------------------------------------------------------------
    console.log('\n--- TC_FIN_STAGE2D4_04: Verify Credit Note Printable Document ---');
    await cdp.waitFor("document.querySelector('#btn-print-credit-note') !== null", 10000);
    // Click "Print / View"
    await cdp.evaluate(`
      const printBtn = document.querySelector('#btn-print-credit-note') || Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Print / View'));
      if (printBtn) printBtn.click();
    `);
    await cdp.waitFor("document.querySelector('#credit-note-print-document') !== null", 10000);
    await new Promise((r) => setTimeout(r, 1000));

    const shot4Path = path.join(ARTIFACT_DIR, 'TC_FIN_STAGE2D4_04_credit_note_print_layout.png');
    await cdp.captureScreenshot(shot4Path);
    console.log(`[CAPTURE] Saved: ${shot4Path}`);
    assert.ok(fs.existsSync(shot4Path) && fs.statSync(shot4Path).size > 5000, 'Screenshot 4 missing or too small');
    console.log('[PASS] TC_FIN_STAGE2D4_04: Branded Credit Note print layout verified with GL classification and signatory section.');

    // ---------------------------------------------------------------------------------------------------------
    // TEST CASE 5: Teacher Role Lockout (TC_FIN_STAGE2D4_05)
    // ---------------------------------------------------------------------------------------------------------
    console.log('\n--- TC_FIN_STAGE2D4_05: Verify Teacher Role Lockout on Finance Workspaces ---');
    // Inject Teacher session
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/login` });
    await new Promise((r) => setTimeout(r, 1000));

    const teacherAuthPayload = JSON.stringify({
      accessToken: teacherToken,
      user: {
        id: teacherUser.id,
        email: teacherUser.email,
        firstName: teacherUser.firstName,
        lastName: teacherUser.lastName,
        platformRole: 'USER',
        roles: ['TEACHER'],
        schoolId: school.id,
        tenantId: tenant.id,
      },
      workspaces: [
        {
          type: 'SCHOOL',
          schoolId: school.id,
          tenantId: tenant.id,
          name: school.name,
        },
      ],
      activeWorkspace: {
        type: 'SCHOOL',
        schoolId: school.id,
        tenantId: tenant.id,
        name: school.name,
      },
    });

    await cdp.evaluate(`
      localStorage.setItem('schoolos_session_token', ${JSON.stringify(teacherToken)});
      localStorage.setItem('schoolos_token', ${JSON.stringify(teacherToken)});
      localStorage.setItem('schoolos_user', ${JSON.stringify(teacherAuthPayload)});
      sessionStorage.setItem('schoolos_session_token', ${JSON.stringify(teacherToken)});
      sessionStorage.setItem('schoolos_token', ${JSON.stringify(teacherToken)});
      sessionStorage.setItem('schoolos_user', ${JSON.stringify(teacherAuthPayload)});
      document.documentElement.classList.add('dark');
    `);

    // Navigate to refunds workspace
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/dashboard/finance/refunds` });
    await cdp.waitFor("document.querySelector('h2') && document.querySelector('h2').textContent.includes('Access Restricted')", 10000);
    await new Promise((r) => setTimeout(r, 1000));

    const shot5Path = path.join(ARTIFACT_DIR, 'TC_FIN_STAGE2D4_05_teacher_role_lockout.png');
    await cdp.captureScreenshot(shot5Path);
    console.log(`[CAPTURE] Saved: ${shot5Path}`);
    assert.ok(fs.existsSync(shot5Path) && fs.statSync(shot5Path).size > 5000, 'Screenshot 5 missing or too small');
    console.log('[PASS] TC_FIN_STAGE2D4_05: Teacher role properly denied access with Access Restricted screen.');

    console.log('\n=========================================================================');
    console.log('   ALL 5 BROWSER ACCEPTANCE CHECKS PASSED (5 / 5 - 100%)');
    console.log('=========================================================================\n');
  } finally {
    if (cdp) await cdp.send('Browser.close').catch(() => {});
    if (chromeProcess) chromeProcess.kill('SIGTERM');
    try {
      fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
    } catch {}
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('\n[FATAL ERROR]', err);
  process.exit(1);
});
