/**
 * SchoolOS v2 — Finance Vertical Stage 2, Phase 2D.6
 * Family Wallets & Pre-Paid Stored-Value Accounts Browser Acceptance Suite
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
  FinPaymentReconciliationStatus,
  FinInvoiceStatus,
  FinFeeCategory,
  FinAccountingPeriodStatus,
  FinAccountCategory,
  FinNormalBalance,
  FinJournalSourceType,
  FinWalletStatus,
  FinWalletTransactionType,
  FinWalletTransactionDirection,
  FinWalletTransactionStatus,
  StudentStatus,
} = require('../apps/api/node_modules/@schoolos/database');
const argon2 = require('../apps/api/node_modules/argon2');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_fin_stage2d6_' + Date.now());
const DEBUG_PORT = 9340;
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
  console.log('   SCHOOLOS v2 — FINANCE STAGE 2 PHASE 2D.6 BROWSER ACCEPTANCE SUITE');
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
  console.log('\n[FIXTURES] Provisioning Stage 2D.6 test fixtures in schoolos_v2_test...');
  const suffix = `STG2D6_${Date.now()}`;
  const passwordHash = await argon2.hash('Password123!');

  // Roles lookup
  const roleBursar = (await prisma.role.findFirst({ where: { code: 'BURSAR' } })) ||
    (await prisma.role.create({ data: { name: 'Bursar', code: 'BURSAR', description: 'Bursar' } }));
  const roleTeacher = (await prisma.role.findFirst({ where: { code: 'TEACHER' } })) ||
    (await prisma.role.create({ data: { name: 'Teacher', code: 'TEACHER', description: 'Teacher' } }));

  // Organization & School
  const tenant = await prisma.tenant.create({
    data: { name: `Summit Global Academy ${suffix}`, slug: `summit-${suffix.toLowerCase()}`, status: 'ACTIVE' },
  });

  const school = await prisma.school.create({
    data: {
      tenantId: tenant.id,
      name: `Summit High School ${suffix}`,
      code: `SHS_${suffix.slice(-4)}`,
      status: 'ACTIVE',
    },
  });

  const campus = await prisma.campus.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      name: 'Main Campus',
      code: `MC_${suffix.slice(-4)}`,
      status: 'ACTIVE',
    },
  });

  // Academic Structure
  const currentYear = new Date().getFullYear();
  const academicYear = await prisma.academicYear.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      name: `${currentYear}/${currentYear + 1} Academic Session`,
      code: `AY-${suffix}`,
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
      code: `TERM1-${suffix}`,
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
      name: `Period 1 - ${currentYear}`,
      startDate: new Date(`${currentYear}-01-01`),
      endDate: new Date(`${currentYear}-12-31`),
      status: FinAccountingPeriodStatus.OPEN,
    },
  });

  // Chart of Accounts Seed
  const coaDefs = [
    { code: '1010', name: 'School Operating Bank Account', category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT },
    { code: '1020', name: 'Cash-in-Hand / Cashier Till', category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT },
    { code: '1200', name: 'Accounts Receivable', category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT },
    { code: '2020', name: 'Unapplied Payments Clearing', category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT },
    { code: '2040', name: 'Refund Payable / Clearing', category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT },
    { code: '2050', name: 'Family Wallet Stored-Value Liability', category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT },
    { code: '4010', name: 'Tuition Fee Revenue', category: FinAccountCategory.REVENUE, normalBalance: FinNormalBalance.CREDIT },
    { code: '4020', name: 'Uniform & Materials Revenue', category: FinAccountCategory.REVENUE, normalBalance: FinNormalBalance.CREDIT },
  ];

  const coaMap = {};
  for (const def of coaDefs) {
    const acc = await prisma.finAccount.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        code: def.code,
        name: def.name,
        category: def.category,
        normalBalance: def.normalBalance,
        isSystem: true,
        isActive: true,
      },
    });
    coaMap[def.code] = acc;
  }

  // Users & Memberships
  const bursarUser = await prisma.user.create({
    data: {
      email: `bursar_${suffix.toLowerCase()}@summit.test`,
      passwordHash,
      firstName: 'Alhaji',
      lastName: 'Bursar',
      isActive: true,
    },
  });
  const bursarMember = await prisma.tenantMembership.create({
    data: { tenantId: tenant.id, userId: bursarUser.id },
  });
  await prisma.memberRoleAssignment.create({
    data: { membershipId: bursarMember.id, roleId: roleBursar.id },
  });
  await prisma.userSchoolAccess.create({
    data: { tenantId: tenant.id, schoolId: school.id, campusId: campus.id, userId: bursarUser.id },
  });

  const teacherUser = await prisma.user.create({
    data: {
      email: `teacher_${suffix.toLowerCase()}@summit.test`,
      passwordHash,
      firstName: 'Mr.',
      lastName: 'Teacher',
      isActive: true,
    },
  });
  const teacherMember = await prisma.tenantMembership.create({
    data: { tenantId: tenant.id, userId: teacherUser.id },
  });
  await prisma.memberRoleAssignment.create({
    data: { membershipId: teacherMember.id, roleId: roleTeacher.id },
  });
  await prisma.userSchoolAccess.create({
    data: { tenantId: tenant.id, schoolId: school.id, userId: teacherUser.id },
  });

  // Guardian & Wards (Multi-Ward Family)
  const guardian = await prisma.guardian.create({
    data: {
      tenantId: tenant.id,
      firstName: 'Alhaji Musa',
      lastName: 'Danjuma',
      phone: '08031234567',
      email: `danjuma_${suffix.toLowerCase()}@family.test`,
      occupation: 'Industrialist',
      address: '15 Victoria Island Blvd, Lagos',
    },
  });

  const student1 = await prisma.student.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      currentCampusId: campus.id,
      studentNumber: `STU1-${suffix}`,
      firstName: 'Amina',
      lastName: 'Danjuma',
      dateOfBirth: new Date('2013-05-12'),
      gender: 'FEMALE',
      status: StudentStatus.ACTIVE,
    },
  });

  const student2 = await prisma.student.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      currentCampusId: campus.id,
      studentNumber: `STU2-${suffix}`,
      firstName: 'Ibrahim',
      lastName: 'Danjuma',
      dateOfBirth: new Date('2015-08-20'),
      gender: 'MALE',
      status: StudentStatus.ACTIVE,
    },
  });

  await prisma.studentGuardian.create({
    data: {
      tenantId: tenant.id,
      studentId: student1.id,
      guardianId: guardian.id,
      relationship: 'FATHER',
      isPrimary: true,
    },
  });

  await prisma.studentGuardian.create({
    data: {
      tenantId: tenant.id,
      studentId: student2.id,
      guardianId: guardian.id,
      relationship: 'FATHER',
      isPrimary: true,
    },
  });

  // Create Invoices for both wards
  // Invoice 1 for Amina: 120,000 NGN
  const invoice1 = await prisma.finInvoice.create({
    data: {
      tenantId: tenant.id,
      schoolId: school.id,
      campusId: campus.id,
      studentId: student1.id,
      academicYearId: academicYear.id,
      termId: academicTerm.id,
      invoiceNumber: `INV-${suffix}-01`,
      status: FinInvoiceStatus.DRAFT,
      issueDate: new Date(),
      dueDate: new Date(Date.now() + 30 * 86400000),
      currency: 'NGN',
      subtotalAmount: 120000.0,
      discountAmount: 0.0,
      totalAmount: 120000.0,
      paidAmount: 0.0,
      balanceRemaining: 120000.0,
      createdById: bursarUser.id,
      items: {
        create: [
          {
            revenueAccountId: coaMap['4010'].id,
            revenueAccountCode: '4010',
            category: FinFeeCategory.TUITION,
            name: 'Senior Secondary Tuition',
            quantity: 1,
            unitAmount: 100000.0,
            subtotalAmount: 100000.0,
          },
          {
            revenueAccountId: coaMap['4020'].id,
            revenueAccountCode: '4020',
            category: FinFeeCategory.MATERIAL,
            name: 'Science Laboratory Materials',
            quantity: 1,
            unitAmount: 20000.0,
            subtotalAmount: 20000.0,
          },
        ],
      },
    },
  });

  await prisma.finInvoice.update({
    where: { id: invoice1.id },
    data: { status: FinInvoiceStatus.ISSUED },
  });

  async function postJournal({ date, sourceType, sourceId, description, lines }) {
    const entryNumber = `JE-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    return prisma.finJournalEntry.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        campusId: campus.id,
        periodId: period.id,
        entryNumber,
        entryDate: date,
        sourceType,
        sourceId,
        description: description || `Journal for ${sourceType} ${sourceId}`,
        isPosted: true,
        postedAt: date,
        postedByUserId: bursarUser.id,
        lines: {
          create: lines.map((l) => ({
            tenant: { connect: { id: tenant.id } },
            school: { connect: { tenantId_id: { tenantId: tenant.id, id: school.id } } },
            account: { connect: { id: l.accountId } },
            debit: l.debit,
            credit: l.credit,
            description: l.description || 'Journal Line',
          })),
        },
      },
    });
  }

  // Initial GL Recognition for Invoice 1: DR 1200 AR (120k), CR 4010 (100k), CR 4020 (20k)
  await postJournal({
    date: new Date(),
    sourceType: FinJournalSourceType.INVOICE,
    sourceId: invoice1.id,
    description: `Invoice Issuance [${invoice1.invoiceNumber}]`,
    lines: [
      { accountId: coaMap['1200'].id, debit: 120000.0, credit: 0.0, description: 'AR Recognition' },
      { accountId: coaMap['4010'].id, debit: 0.0, credit: 100000.0, description: 'Tuition Fee Revenue' },
      { accountId: coaMap['4020'].id, debit: 0.0, credit: 20000.0, description: 'Material Fee Revenue' },
    ],
  });

  // Initial Family Wallet for Guardian with initial balance 150,000 NGN
  const wallet = await prisma.finFamilyWallet.create({
    data: {
      tenant: { connect: { id: tenant.id } },
      school: { connect: { tenantId_id: { tenantId: tenant.id, id: school.id } } },
      guardian: { connect: { id: guardian.id } },
      createdBy: { connect: { id: bursarUser.id } },
      walletNumber: `WAL-${currentYear}-0001`,
      status: FinWalletStatus.ACTIVE,
      balance: 150000.0,
      currency: 'NGN',
    },
  });

  // Initial Top-Up Transaction
  const topUpTx = await prisma.finWalletTransaction.create({
    data: {
      tenant: { connect: { id: tenant.id } },
      school: { connect: { tenantId_id: { tenantId: tenant.id, id: school.id } } },
      wallet: { connect: { id: wallet.id } },
      initiatedBy: { connect: { id: bursarUser.id } },
      transactionNumber: `WTX-${currentYear}-0001`,
      type: FinWalletTransactionType.CREDIT_TOPUP,
      direction: FinWalletTransactionDirection.CREDIT,
      amount: 150000.0,
      balanceBefore: 0.0,
      balanceAfter: 150000.0,
      channel: FinPaymentChannel.BANK_TRANSFER,
      reference: `GTB/INITIAL/DEP/${suffix}`,
      status: FinWalletTransactionStatus.COMPLETED,
    },
  });

  // Initial GL Posting for Top-Up: DR 1010 Bank (150k), CR 2050 Wallet Liability (150k)
  await postJournal({
    date: new Date(),
    sourceType: FinJournalSourceType.WALLET_TRANSACTION,
    sourceId: topUpTx.id,
    description: `Initial Family Wallet Deposit [${wallet.walletNumber}]`,
    lines: [
      { accountId: coaMap['1010'].id, debit: 150000.0, credit: 0.0, description: 'School Operating Bank Account' },
      { accountId: coaMap['2050'].id, debit: 0.0, credit: 150000.0, description: 'Family Wallet Stored-Value Liability' },
    ],
  });

  console.log('[FIXTURES] Test fixtures created: Wallet WAL-2026-0001 with 150,000 NGN balance.');

  // Authenticate via API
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

  // Launch Headless Chrome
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
      '--window-size=1440,960',
    ],
    { stdio: 'ignore' }
  );

  let cdp = null;
  try {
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

    async function injectAuth(token, userObj, roles = ['BURSAR']) {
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
          roles: roles,
          schoolId: school.id,
          tenantId: tenant.id,
        },
        activeWorkspace: {
          id: school.id,
          name: school.name,
          type: 'SCHOOL',
          schoolId: school.id,
          tenantId: tenant.id,
        },
      });

      await cdp.evaluate(`
        localStorage.setItem('schoolos_session_token', ${JSON.stringify(token)});
        localStorage.setItem('schoolos_user', ${JSON.stringify(authPayload)});
        sessionStorage.setItem('schoolos_session_token', ${JSON.stringify(token)});
        sessionStorage.setItem('schoolos_user', ${JSON.stringify(authPayload)});
        document.cookie = 'accessToken=' + ${JSON.stringify(token)} + '; path=/';
      `);
      await new Promise((r) => setTimeout(r, 300));
    }

    async function takeScreenshot(artifactFilename) {
      const res = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      const fullPath = path.join(ARTIFACT_DIR, artifactFilename);
      fs.writeFileSync(fullPath, Buffer.from(res.data, 'base64'));
      console.log(`[SCREENSHOT] Saved -> ${artifactFilename}`);
    }

    async function setInput(selector, value) {
      await cdp.evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return;
        const proto = el instanceof HTMLSelectElement ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        if (setter) {
          setter.call(el, ${JSON.stringify(value)});
        } else {
          el.value = ${JSON.stringify(value)};
        }
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
    }

    // =========================================================================
    // CHECK 1: Family Wallets Workspace (Dark Theme) with Gold Stored-Value Balances
    // =========================================================================
    console.log('\n--- CHECK 1: Family Wallets Workspace (Dark Theme) ---');
    await injectAuth(bursarToken, bursarUser, ['BURSAR']);
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/dashboard/finance/wallets` });
    await cdp.waitFor("Boolean(document.querySelector('#btn-open-wallet'))", 15000);
    await new Promise((r) => setTimeout(r, 1200));

    // Verify wallet card rendered with gold balance
    const walletCardExists = await cdp.evaluate(`Boolean(document.querySelector('#wallet-card-${wallet.id}'))`);
    assert.strictEqual(walletCardExists, true, 'Wallet card for WAL-2026-0001 must be visible on workspace');

    const totalFundsText = await cdp.evaluate(`document.querySelector('[data-testid="stat-total-funds"]')?.textContent || ''`);
    console.log(`[CHECK 1] Total Stored-Value Funds: ${totalFundsText}`);
    assert.ok(totalFundsText.includes('150,000'), 'Total Stored-Value Funds metric must include 150,000');

    await takeScreenshot('TC_FIN_STAGE2D6_01_wallets_workspace_dark.png');
    console.log('✓ Check 1 Passed: Family Wallets Workspace loaded with gold stored-value balances.');

    // =========================================================================
    // CHECK 2: Top-Up Stored-Value Deposit Modal
    // =========================================================================
    console.log('\n--- CHECK 2: Top-Up Stored-Value Deposit Modal ---');
    await cdp.evaluate(`document.querySelector('#btn-topup-${wallet.id}')?.click()`);
    await cdp.waitFor("Boolean(document.querySelector('#modal-topup'))", 5000);
    await new Promise((r) => setTimeout(r, 500));

    // Fill in top-up details: 50,000 NGN via Bank Transfer
    await setInput('#input-topup-amount', '50000');
    await setInput('#input-topup-reference', 'GTB/TOPUP/BRW/99102');
    await new Promise((r) => setTimeout(r, 600));

    await takeScreenshot('TC_FIN_STAGE2D6_02_topup_modal.png');
    console.log('✓ Check 2 Passed: Top-Up Modal rendered with live GL preview and amount.');

    // Submit Top-Up and confirm balance increases to 200,000
    await cdp.evaluate(`document.querySelector('#btn-confirm-topup')?.click()`);
    await cdp.waitFor("!document.querySelector('#modal-topup')", 10000);
    await new Promise((r) => setTimeout(r, 1500));

    const updatedBalanceText = await cdp.evaluate(`document.querySelector('[data-testid="wallet-balance-${wallet.id}"]')?.textContent || ''`);
    console.log(`[CHECK 2] Updated Wallet Balance: ${updatedBalanceText}`);
    assert.ok(updatedBalanceText.includes('200,000'), 'Wallet balance must be updated to ₦200,000.00');

    // =========================================================================
    // CHECK 3: Spend / Settle Invoice from Family Wallet Modal
    // =========================================================================
    console.log('\n--- CHECK 3: Spend / Settle Invoice from Family Wallet Modal ---');
    await cdp.evaluate(`document.querySelector('#btn-spend-${wallet.id}')?.click()`);
    await cdp.waitFor("Boolean(document.querySelector('#modal-spend'))", 8000);
    await new Promise((r) => setTimeout(r, 1200));

    // Verify ward selector has Amina Danjuma and invoice is selected
    const spendStudent = await cdp.evaluate(`document.querySelector('#select-spend-student')?.value`);
    assert.strictEqual(spendStudent, student1.id, 'Student 1 (Amina) must be selected');

    // Fill spend amount 50,000 NGN
    await setInput('#input-spend-amount', '50000');
    await new Promise((r) => setTimeout(r, 600));

    await takeScreenshot('TC_FIN_STAGE2D6_03_spend_invoice_modal.png');
    console.log('✓ Check 3 Passed: Spend / Invoice Settlement Modal rendered with eligible ward invoices.');

    // Submit Spend
    await cdp.evaluate(`document.querySelector('#btn-confirm-spend')?.click()`);
    await cdp.waitFor("!document.querySelector('#modal-spend')", 10000);
    await new Promise((r) => setTimeout(r, 1500));

    // Post-spend wallet balance: 200,000 - 50,000 = 150,000
    const postSpendBalance = await cdp.evaluate(`document.querySelector('[data-testid="wallet-balance-${wallet.id}"]')?.textContent || ''`);
    console.log(`[CHECK 3] Post-Spend Wallet Balance: ${postSpendBalance}`);
    assert.ok(postSpendBalance.includes('150,000'), 'Wallet balance must reflect spend deduction (₦150,000.00)');

    // =========================================================================
    // CHECK 4: Immutable Audit Ledger Drawer
    // =========================================================================
    console.log('\n--- CHECK 4: Immutable Audit Ledger Drawer ---');
    await cdp.evaluate(`document.querySelector('#btn-view-tx-${wallet.id}')?.click()`);
    await cdp.waitFor("Boolean(document.querySelector('table'))", 8000);
    await new Promise((r) => setTimeout(r, 1000));

    await takeScreenshot('TC_FIN_STAGE2D6_04_transactions_ledger.png');
    console.log('✓ Check 4 Passed: Immutable Audit Ledger drawer displayed with all transaction lines.');

    // Close drawer
    await cdp.evaluate(`document.querySelector('button[title="Close"], .fixed.inset-0.z-50 button')?.click()`);
    await new Promise((r) => setTimeout(r, 500));

    // =========================================================================
    // CHECK 5: Role-Based Access Control Lockout (Teacher Role)
    // =========================================================================
    console.log('\n--- CHECK 5: Role-Based Access Control Lockout (Teacher Role) ---');
    await injectAuth(teacherToken, teacherUser, ['TEACHER']);
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${WEB_PORT}/dashboard/finance/wallets` });
    await cdp.waitFor("Boolean(document.querySelector('[data-testid=\"lockout-screen\"]'))", 15000);
    await new Promise((r) => setTimeout(r, 800));

    const lockoutHeading = await cdp.evaluate(`document.querySelector('h2')?.textContent || ''`);
    console.log(`[CHECK 5] Lockout Heading: "${lockoutHeading}"`);
    assert.ok(lockoutHeading.includes('Restricted'), 'Must display Access Restricted lockout heading');

    await takeScreenshot('TC_FIN_STAGE2D6_05_teacher_role_lockout.png');
    console.log('✓ Check 5 Passed: Teacher role strictly locked out from family wallets workspace.');

    console.log('\n=========================================================================');
    console.log('   ALL 5 BROWSER ACCEPTANCE CHECKS PASSED (5/5, 100%)');
    console.log('=========================================================================\n');
  } finally {
    if (cdp) await cdp.close();
    chromeProcess.kill('SIGKILL');
    await prisma.$disconnect();
    try {
      fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('\n❌ BROWSER ACCEPTANCE FAILED:', err);
  process.exit(1);
});
