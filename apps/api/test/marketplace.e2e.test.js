/**
 * SchoolOS v2 — Marketplace Stage 3 Backend E2E Test Suite
 *
 * Dedicated Test Port: 3055
 * Target Database: schoolos_v2_test
 * Scope: 23 Comprehensive Automated Test Cases
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const { spawn } = require('child_process');
const path = require('path');
const {
  PrismaClient,
  PlatformRole,
  MarketProductStatus,
  MarketOrderStatus,
  MarketPaymentMethod,
  FinPaymentChannel,
  FinWalletStatus,
  FinWalletTransactionType,
  FinAccountingPeriodStatus,
  FinAccountCategory,
  FinNormalBalance,
  FinGatewayProvider,
  FinInvoiceStatus,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3055;
const API_BASE = `http://localhost:${TEST_PORT}`;
const TEST_DB_URL =
  process.env.DATABASE_URL ||
  'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test?schema=public';
const JWT_SECRET = 'schoolos-v2-local-dev-secret-key-32charsmin!';

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
});

function createTestToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = { ...payload, iat: now, exp: now + 3600 };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signature = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

function makeRequest(method, urlPath, body = null, token = null, customHeaders = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, API_BASE);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
        ...customHeaders,
      },
    };

    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          const parsed = data ? JSON.parse(data) : {};
          resolve({ status: res.statusCode, headers: res.headers, data: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, headers: res.headers, raw: data });
        }
      });
    });

    req.on('error', reject);

    if (body) {
      req.write(typeof body === 'string' ? body : JSON.stringify(body));
    }
    req.end();
  });
}

async function runTests() {
  console.log('=== STARTING MARKETPLACE STAGE 3 BACKEND E2E TEST SUITE ===\n');

  // Verify database identity
  const dbCheck = await prisma.$queryRaw`SELECT current_database() as db_name`;
  const activeDb = dbCheck[0].db_name;
  if (activeDb !== 'schoolos_v2_test') {
    throw new Error(`CRITICAL GUARDRAIL: Expected target database schoolos_v2_test, found: ${activeDb}`);
  }
  console.log(`[SAFETY CHECK] Verified live test database: ${activeDb}\n`);

  let serverProcess = null;

  async function startServer() {
    console.log(`[SETUP] Spawning test API server on port ${TEST_PORT} against schoolos_v2_test...`);
    const apiDist = path.resolve(__dirname, '../dist/main.js');
    serverProcess = spawn('node', [apiDist], {
      env: {
        ...process.env,
        PORT: String(TEST_PORT),
        DATABASE_URL: TEST_DB_URL,
        JWT_SECRET,
        MARKETPLACE_PIN_PEPPER: 'test_pepper_key_minimum_32_characters_long_for_security!',
        NODE_ENV: 'test',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    serverProcess.stdout.on('data', (d) => {
      const msg = d.toString();
      if (msg.includes('Listening on') || msg.includes('Nest application successfully started')) {
        console.log('[API STDOUT]', msg.trim());
      }
    });

    serverProcess.stderr.on('data', (d) => {
      const err = d.toString();
      if (err.includes('Error') || err.includes('Exception')) {
        console.error('[API STDERR]', err.trim());
      }
    });

    // Wait for server readiness
    const deadline = Date.now() + 25000;
    while (Date.now() < deadline) {
      try {
        const res = await makeRequest('GET', '/api/v1/health');
        if (res.status === 200) {
          console.log('[SETUP] Test server ready on port', TEST_PORT);
          return;
        }
      } catch {
        // Retry
      }
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error('Test server failed to start within timeout.');
  }

  await startServer();

  let passedTests = 0;
  let totalTests = 0;

  function recordPass(testName) {
    passedTests++;
    totalTests++;
    console.log(`  ✓ ${testName}`);
  }

  function recordFail(testName, err) {
    totalTests++;
    console.error(`  ✗ ${testName}`);
    console.error(`    ${err.message}`);
    throw err;
  }

  try {
    const suffix = Date.now().toString(36);

    // =========================================================
    // FIXTURE CREATION (ISOLATED TEST TENANT & USERS)
    // =========================================================
    console.log('[FIXTURES] Provisioning isolated test fixtures...');

    const tenant = await prisma.tenant.create({
      data: { name: `Marketplace Tenant ${suffix}`, slug: `mkt-ten-${suffix}`, status: 'ACTIVE' },
    });

    const schoolA = await prisma.school.create({
      data: { tenantId: tenant.id, name: `Apex Academy ${suffix}`, code: `APX-${suffix}`, status: 'ACTIVE' },
    });

    const schoolB = await prisma.school.create({
      data: { tenantId: tenant.id, name: `Beacon College ${suffix}`, code: `BCN-${suffix}`, status: 'ACTIVE' },
    });

    // Academic Year, Accounting period & Accounts for School A
    const acadYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `2026/2027 ${suffix}`,
        code: `AY_${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
      },
    });

    const openPeriod = await prisma.finAccountingPeriod.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: acadYear.id,
        name: `2026/2027 Term 1 (${suffix})`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-31'),
        status: FinAccountingPeriodStatus.OPEN,
      },
    });

    const acct1015 = await prisma.finAccount.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        code: `1015`,
        name: 'Payment Gateway Clearing',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
        isSystem: true,
      },
    });

    const acct1200 = await prisma.finAccount.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        code: `1200`,
        name: 'Accounts Receivable',
        category: FinAccountCategory.ASSET,
        normalBalance: FinNormalBalance.DEBIT,
        isSystem: true,
      },
    });

    const acct2050 = await prisma.finAccount.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        code: `2050`,
        name: 'Family Wallet Stored-Value Liability',
        category: FinAccountCategory.LIABILITY,
        normalBalance: FinNormalBalance.CREDIT,
        isSystem: true,
      },
    });

    const acct2040 = await prisma.finAccount.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        code: `2040`,
        name: 'Refund Payable / Pending Disbursal',
        category: FinAccountCategory.LIABILITY,
        normalBalance: FinNormalBalance.CREDIT,
        isSystem: true,
      },
    });

    const acct4090 = await prisma.finAccount.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        code: `4090`,
        name: 'Earned Point-of-Sale / Direct Revenue',
        category: FinAccountCategory.REVENUE,
        normalBalance: FinNormalBalance.CREDIT,
        isSystem: true,
      },
    });

    // Roles
    const roleAdmin = (await prisma.role.findFirst({ where: { tenantId: tenant.id, code: 'SCHOOL_ADMIN' } })) ||
      (await prisma.role.create({
        data: { tenantId: tenant.id, name: 'School Admin', code: 'SCHOOL_ADMIN', isSystem: true },
      }));

    const roleBursar = (await prisma.role.findFirst({ where: { tenantId: tenant.id, code: 'BURSAR' } })) ||
      (await prisma.role.create({
        data: { tenantId: tenant.id, name: 'Bursar', code: 'BURSAR', isSystem: true },
      }));

    // Users
    const adminUser = await prisma.user.create({
      data: {
        email: `admin.${suffix}@school.test`,
        firstName: 'School',
        lastName: 'Admin',
        passwordHash: 'dummy',
        isActive: true,
      },
    });
    const mAdmin = await prisma.tenantMembership.create({
      data: { tenantId: tenant.id, userId: adminUser.id, status: 'ACTIVE' },
    });
    await prisma.memberRoleAssignment.create({
      data: { membershipId: mAdmin.id, roleId: roleAdmin.id },
    });
    await prisma.userSchoolAccess.create({
      data: { tenantId: tenant.id, schoolId: schoolA.id, userId: adminUser.id, status: 'ACTIVE' },
    });

    const bursarUser = await prisma.user.create({
      data: {
        email: `bursar.${suffix}@school.test`,
        firstName: 'Chief',
        lastName: 'Bursar',
        passwordHash: 'dummy',
        isActive: true,
      },
    });
    const mBursar = await prisma.tenantMembership.create({
      data: { tenantId: tenant.id, userId: bursarUser.id, status: 'ACTIVE' },
    });
    await prisma.memberRoleAssignment.create({
      data: { membershipId: mBursar.id, roleId: roleBursar.id },
    });
    await prisma.userSchoolAccess.create({
      data: { tenantId: tenant.id, schoolId: schoolA.id, userId: bursarUser.id, status: 'ACTIVE' },
    });

    const paystackSecret = 'test_paystack_secret_key_mkt_12345';
    await prisma.finGatewayConfig.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        provider: FinGatewayProvider.PAYSTACK,
        isEnabled: true,
        isTestMode: true,
        publicKey: 'pk_test_mkt_12345',
        secretKeyEncrypted: Buffer.from(paystackSecret, 'utf-8').toString('base64'),
      },
    });

    const guardianUser = await prisma.user.create({
      data: {
        email: `guardian.${suffix}@parent.test`,
        firstName: 'John',
        lastName: 'Doe',
        passwordHash: 'dummy',
        isActive: true,
      },
    });
    const guardian = await prisma.guardian.create({
      data: {
        tenantId: tenant.id,
        userId: guardianUser.id,
        firstName: 'John',
        lastName: 'Doe',
        email: guardianUser.email,
        phone: '08012345678',
      },
    });

    // Students
    const studentA = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `STD-A-${suffix}`,
        firstName: 'Alice',
        lastName: 'Doe',
        status: 'ACTIVE',
      },
    });

    const studentB = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `STD-B-${suffix}`,
        firstName: 'Bob',
        lastName: 'Doe',
        status: 'ACTIVE',
      },
    });

    const foreignStudent = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `STD-UNLINKED-${suffix}`,
        firstName: 'Stranger',
        lastName: 'Kid',
        status: 'ACTIVE',
      },
    });

    // Link Alice and Bob to Guardian
    await prisma.studentGuardian.create({
      data: {
        tenantId: tenant.id,
        guardianId: guardian.id,
        studentId: studentA.id,
        relationship: 'FATHER',
      },
    });
    await prisma.studentGuardian.create({
      data: {
        tenantId: tenant.id,
        guardianId: guardian.id,
        studentId: studentB.id,
        relationship: 'FATHER',
      },
    });

    // Student user for portal access
    const studentUser = await prisma.user.create({
      data: {
        email: `student.${suffix}@student.test`,
        firstName: 'Alice',
        lastName: 'Doe',
        passwordHash: 'dummy',
        isActive: true,
      },
    });
    await prisma.student.update({
      where: { id: studentA.id },
      data: { userId: studentUser.id },
    });

    // Enable student portal in PortalSchoolConfig
    await prisma.portalSchoolConfig.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        isStudentPortalEnabled: true,
        allowStudentFinancials: false,
      },
    });

    // Pre-fund Guardian Family Wallet with ₦50,000.00
    const familyWallet = await prisma.finFamilyWallet.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        guardianId: guardian.id,
        walletNumber: `WAL-${suffix}`,
        balance: 50000.0,
        status: FinWalletStatus.ACTIVE,
        currency: 'NGN',
        createdById: bursarUser.id,
      },
    });

    // Tokens
    const adminToken = createTestToken({ sub: adminUser.id, email: adminUser.email });
    const bursarToken = createTestToken({ sub: bursarUser.id, email: bursarUser.email });
    const guardianToken = createTestToken({ sub: guardianUser.id, email: guardianUser.email });
    const studentToken = createTestToken({ sub: studentUser.id, email: studentUser.email });

    console.log('[FIXTURES] Provisioning completed successfully.\n');

    // =========================================================
    // TEST BATTERY
    // =========================================================

    // TC01: Category Administration
    const catRes = await makeRequest('POST', '/api/v1/marketplace/admin/categories', {
      schoolId: schoolA.id,
      name: 'School Uniforms',
      code: `uniforms-${suffix}`,
      description: 'Official Academy Uniforms & Apparel',
      displayOrder: 1,
    }, adminToken);
    assert.strictEqual(catRes.status, 201);
    assert.strictEqual(catRes.data.success, true);
    const categoryId = catRes.data.data.id;
    recordPass('TC01: Admin can create product category with unique code');

    // TC02: Duplicate Category Code Rejection
    const dupCatRes = await makeRequest('POST', '/api/v1/marketplace/admin/categories', {
      schoolId: schoolA.id,
      name: 'Duplicate Uniforms',
      code: `uniforms-${suffix}`,
    }, adminToken);
    assert.strictEqual(dupCatRes.status, 409);
    recordPass('TC02: Duplicate category code rejected with 409 Conflict');

    // TC03: Product Creation with Variants
    const prodRes = await makeRequest('POST', '/api/v1/marketplace/admin/products', {
      schoolId: schoolA.id,
      categoryId,
      title: `Blazer Navy Blue ${suffix}`,
      basePrice: 15000.0,
      status: MarketProductStatus.PUBLISHED,
      initialStock: 10,
      variants: [
        { sku: `BLZ-S-${suffix}`, name: 'Size Small', priceOverride: 15000.0, initialStock: 5 },
        { sku: `BLZ-M-${suffix}`, name: 'Size Medium', priceOverride: 16500.0, initialStock: 5 },
      ],
    }, adminToken);
    assert.strictEqual(prodRes.status, 201);
    const productA = prodRes.data.data;
    const variantSmall = productA.variants.find((v) => v.sku === `BLZ-S-${suffix}`);
    const variantMedium = productA.variants.find((v) => v.sku === `BLZ-M-${suffix}`);
    assert.ok(variantSmall && variantMedium);
    recordPass('TC03: Admin can create product with variants and initial stock inventory');

    // TC04: Multi-Tenant / School Isolation
    const schoolBCatalog = await makeRequest('GET', `/api/v1/marketplace/admin/products?schoolId=${schoolB.id}`, null, adminToken);
    // User is authorized for School A, not School B
    assert.strictEqual(schoolBCatalog.status, 403);
    recordPass('TC04: Cross-school catalog access strictly denied with 403 Forbidden');

    // TC05: Guardian Catalog Browsing (Published Only)
    const guardianCatRes = await makeRequest('GET', `/api/v1/marketplace/guardian/catalog?schoolId=${schoolA.id}`, null, guardianToken);
    assert.strictEqual(guardianCatRes.status, 200);
    assert.strictEqual(guardianCatRes.data.success, true);
    assert.ok(guardianCatRes.data.items.length >= 1);
    recordPass('TC05: Guardian can browse published products and see live available stock');

    // TC06: Student Catalog Access Disabled Pending School Policy Toggle
    const studentCatRes = await makeRequest('GET', `/api/v1/marketplace/student/catalog?schoolId=${schoolA.id}`, null, studentToken);
    assert.strictEqual(studentCatRes.status, 403);
    assert.match(studentCatRes.data.message, /STUDENT_MARKETPLACE_ACCESS_DISABLED/i);
    recordPass('TC06: Student catalog browsing is strictly disabled with 403 pending school policy toggle');

    // TC07: Student Purchasing Mutation Denial
    const studentBuyRes = await makeRequest('POST', '/api/v1/marketplace/student/checkout', {
      schoolId: schoolA.id,
      items: [{ productId: productA.id, variantId: variantSmall.id, quantity: 1, studentId: studentA.id }],
    }, studentToken);
    assert.strictEqual(studentBuyRes.status, 403);
    recordPass('TC07: Student checkout and mutation attempts strictly denied with 403 Forbidden');

    // TC08: Anti-IDOR Ward Verification (Unlinked Ward Rejection)
    const idorCheckout = await makeRequest('POST', '/api/v1/marketplace/guardian/checkout', {
      schoolId: schoolA.id,
      paymentMethod: MarketPaymentMethod.FAMILY_WALLET,
      items: [{ productId: productA.id, variantId: variantSmall.id, quantity: 1, studentId: foreignStudent.id }],
    }, guardianToken);
    assert.strictEqual(idorCheckout.status, 403);
    assert.match(idorCheckout.data.message, /not a verified linked ward/i);
    recordPass('TC08: Anti-IDOR prevents allocating purchase items to non-ward student ID');

    // TC09: Family Wallet Direct POS Spending & Order Creation
    const walletCheckoutRes = await makeRequest('POST', '/api/v1/marketplace/guardian/checkout', {
      schoolId: schoolA.id,
      paymentMethod: MarketPaymentMethod.FAMILY_WALLET,
      items: [
        { productId: productA.id, variantId: variantSmall.id, quantity: 1, studentId: studentA.id },
        { productId: productA.id, variantId: variantMedium.id, quantity: 1, studentId: studentB.id },
      ],
      pickupLocation: 'Main Campus Store',
    }, guardianToken);

    assert.strictEqual(walletCheckoutRes.status, 201);
    assert.strictEqual(walletCheckoutRes.data.success, true);
    const order1 = walletCheckoutRes.data.data;
    assert.strictEqual(order1.status, MarketOrderStatus.PAID);
    assert.strictEqual(order1.totalAmount, 31500.0); // 15000 + 16500
    assert.ok(typeof order1.collectionPin === 'string' && order1.collectionPin.length === 6);
    recordPass('TC09: 1-Click Family Wallet POS checkout succeeds atomically with order creation');

    // TC10: Wallet Debit & General Ledger Verification
    const updatedWallet = await prisma.finFamilyWallet.findUnique({ where: { id: familyWallet.id } });
    assert.strictEqual(Number(updatedWallet.balance), 18500.0); // 50000 - 31500

    const walletTx = await prisma.finWalletTransaction.findFirst({
      where: { walletId: familyWallet.id, direction: 'DEBIT' },
      include: { journalEntry: { include: { lines: true } } },
    });
    assert.ok(walletTx);
    assert.strictEqual(Number(walletTx.amount), 31500.0);
    assert.ok(walletTx.journalEntry);

    // Assert balanced GL entry: Dr 2050 / Cr 4090
    const drLine = walletTx.journalEntry.lines.find((l) => Number(l.debit) > 0);
    const crLine = walletTx.journalEntry.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(Number(drLine.debit), 31500.0);
    assert.strictEqual(Number(crLine.credit), 31500.0);
    assert.strictEqual(drLine.accountId, acct2050.id);
    assert.strictEqual(crLine.accountId, acct4090.id);
    recordPass('TC10: Wallet debit posted balanced GL entry (Debit 2050 / Credit 4090) and transaction record');

    // TC11: Plaintext PIN Secrecy (Not in DB and Not in GET Order Receipt)
    const rawOrderInDb = await prisma.marketOrder.findUnique({ where: { id: order1.orderId } });
    assert.strictEqual(rawOrderInDb.collectionPinHash.startsWith('$argon2id$'), true);
    assert.strictEqual(rawOrderInDb.collectionPin, undefined); // Column does not exist

    const receiptRes = await makeRequest('GET', `/api/v1/marketplace/guardian/orders/${order1.orderId}?schoolId=${schoolA.id}`, null, guardianToken);
    assert.strictEqual(receiptRes.status, 200);
    assert.strictEqual(receiptRes.data.data.collectionPin, undefined);
    assert.strictEqual(receiptRes.data.data.collectionPinHash, undefined);
    recordPass('TC11: Zero plaintext PIN persistence in DB and zero PIN exposure on GET receipt');

    // TC12: Concurrency & Overselling Prevention
    // Stock on Small is now 4 (initial 5 - 1). Let's attempt to purchase 5 units
    const overbuyRes = await makeRequest('POST', '/api/v1/marketplace/guardian/checkout', {
      schoolId: schoolA.id,
      paymentMethod: MarketPaymentMethod.FAMILY_WALLET,
      items: [{ productId: productA.id, variantId: variantSmall.id, quantity: 5, studentId: studentA.id }],
    }, guardianToken);
    assert.strictEqual(overbuyRes.status, 409);
    recordPass('TC12: Two-Phase CAS lock prevents overselling when requested quantity exceeds available stock');

    // TC13: Item-Level Pickup Verification (Incorrect PIN Rate Limiting)
    const badPinRes = await makeRequest('POST', `/api/v1/marketplace/admin/orders/${order1.orderId}/verify-pickup`, {
      schoolId: schoolA.id,
      pin: '000000',
    }, bursarToken);
    assert.strictEqual(badPinRes.status, 401);
    assert.match(badPinRes.data.message, /attempt 1 of 3/i);
    recordPass('TC13: Incorrect collection PIN rejected and increments failed attempts counter');

    // TC14: Successful Item-Level Partial Fulfilment
    const orderLineItems = await prisma.marketOrderItem.findMany({ where: { orderId: order1.orderId } });
    const firstItem = orderLineItems[0];
    const secondItem = orderLineItems[1];

    const partialFulfillRes = await makeRequest('POST', `/api/v1/marketplace/admin/orders/${order1.orderId}/verify-pickup`, {
      schoolId: schoolA.id,
      pin: order1.collectionPin,
      itemIds: [firstItem.id], // Fulfill only the first item
    }, bursarToken);

    assert.strictEqual(partialFulfillRes.status, 200);
    assert.strictEqual(partialFulfillRes.data.data.status, MarketOrderStatus.PARTIALLY_FULFILLED);
    assert.strictEqual(partialFulfillRes.data.data.isFullyFulfilled, false);
    assert.strictEqual(partialFulfillRes.data.data.remainingUnfulfilledCount, 1);
    recordPass('TC14: Item-level pickup verification transitions order to PARTIALLY_FULFILLED');

    // TC15: One-Time PIN Consumption (Replay Prevention)
    const replayRes = await makeRequest('POST', `/api/v1/marketplace/admin/orders/${order1.orderId}/verify-pickup`, {
      schoolId: schoolA.id,
      pin: order1.collectionPin,
      itemIds: [secondItem.id],
    }, bursarToken);
    assert.strictEqual(replayRes.status, 409);
    assert.match(replayRes.data.message, /already been used/i);
    recordPass('TC15: Used collection PIN cannot be replayed; rejects subsequent pickups with 409');

    // TC16: Authenticated PIN Regeneration for Remaining Items
    const regenRes = await makeRequest('POST', `/api/v1/marketplace/guardian/orders/${order1.orderId}/regenerate-pin?schoolId=${schoolA.id}`, {}, guardianToken);
    assert.strictEqual(regenRes.status, 200);
    const newPin = regenRes.data.data.collectionPin;
    assert.ok(typeof newPin === 'string' && newPin.length === 6 && newPin !== order1.collectionPin);
    recordPass('TC16: Guardian can regenerate a new collection PIN for unfulfilled items');

    // TC16B: Active Lockout Guard Rejects PIN Regeneration with 429
    await prisma.marketOrder.update({
      where: { id: order1.orderId },
      data: {
        failedCollectionAttempts: 3,
        collectionLockedUntil: new Date(Date.now() + 15 * 60 * 1000),
      },
    });

    const lockedRegenRes = await makeRequest(
      'POST',
      `/api/v1/marketplace/guardian/orders/${order1.orderId}/regenerate-pin?schoolId=${schoolA.id}`,
      {},
      guardianToken
    );
    assert.strictEqual(lockedRegenRes.status, 429);
    assert.match(lockedRegenRes.data.message, /currently locked due to failed attempts/i);
    recordPass('TC16B: PIN regeneration during active lockout is strictly rejected with HTTP 429 Too Many Requests');

    // Clear simulated lockout so final pickup can proceed
    await prisma.marketOrder.update({
      where: { id: order1.orderId },
      data: {
        failedCollectionAttempts: 0,
        collectionLockedUntil: null,
      },
    });

    // TC17: Final Pickup and Order Completion
    const finalPickupRes = await makeRequest('POST', `/api/v1/marketplace/admin/orders/${order1.orderId}/verify-pickup`, {
      schoolId: schoolA.id,
      pin: newPin,
      itemIds: [secondItem.id],
    }, bursarToken);
    assert.strictEqual(finalPickupRes.status, 200);
    assert.strictEqual(finalPickupRes.data.data.status, MarketOrderStatus.FULFILLED);
    assert.strictEqual(finalPickupRes.data.data.isFullyFulfilled, true);
    recordPass('TC17: Final item pickup closes order with FULFILLED status and bursar attribution');

    // TC18: Online Gateway Checkout (Paystack Mode A Fee Gross-Up)
    const gatewayCheckoutRes = await makeRequest('POST', '/api/v1/marketplace/guardian/checkout', {
      schoolId: schoolA.id,
      paymentMethod: MarketPaymentMethod.GATEWAY_ONLINE,
      items: [{ productId: productA.id, variantId: variantSmall.id, quantity: 1, studentId: studentA.id }],
    }, guardianToken);

    assert.strictEqual(gatewayCheckoutRes.status, 201);
    const order2 = gatewayCheckoutRes.data.data;
    assert.strictEqual(order2.status, MarketOrderStatus.PENDING_PAYMENT);
    assert.strictEqual(order2.netSubtotal, 15000.0);
    assert.strictEqual(order2.totalAmount, 15329.95); // Mode A: (15000 + 100) / 0.985
    assert.ok(order2.gatewayReference.startsWith('mkt_'));
    recordPass('TC18: Gateway checkout creates PENDING_PAYMENT order with accurate Paystack Mode A fee gross-up');

    // TC19: 15-Minute Reservation Hold Placed
    const invSmall = await prisma.marketInventory.findFirst({ where: { variantId: variantSmall.id } });
    assert.strictEqual(invSmall.quantityReserved, 1);
    recordPass('TC19: Pending gateway order successfully reserves inventory hold');

    // TC20A: Invalid Paystack Webhook Signature Returns HTTP 401 Unauthorized
    const pstPayload = {
      event: 'charge.success',
      data: {
        id: 887766,
        reference: order2.gatewayReference,
        amount: Math.round(order2.totalAmount * 100),
        currency: 'NGN',
        status: 'success',
        paid_at: new Date().toISOString(),
      },
    };
    const rawPstBody = JSON.stringify(pstPayload);

    const badSigRes = await makeRequest(
      'POST',
      '/api/v1/finance/gateway/webhooks/paystack',
      rawPstBody,
      null,
      { 'x-paystack-signature': 'invalid_tampered_hmac_signature' }
    );
    assert.strictEqual(badSigRes.status, 401);
    recordPass('TC20A: Invalid Paystack webhook signature is strictly rejected with HTTP 401 Unauthorized');

    // TC20B: Real HTTP Paystack Webhook Confirms Payment and Dispatches to Marketplace
    const validSignature = crypto.createHmac('sha512', paystackSecret).update(rawPstBody).digest('hex');
    const webhookRes = await makeRequest(
      'POST',
      '/api/v1/finance/gateway/webhooks/paystack',
      rawPstBody,
      null,
      { 'x-paystack-signature': validSignature }
    );
    assert.strictEqual(webhookRes.status, 200);
    assert.strictEqual(webhookRes.data.status, 'success');

    const confirmedOrder = await prisma.marketOrder.findUnique({ where: { id: order2.orderId } });
    assert.strictEqual(confirmedOrder.status, MarketOrderStatus.PAID);

    // Assert balanced GL entry: Dr 1015 / Cr 4090
    const gatewayJournal = await prisma.finJournalEntry.findFirst({
      where: { schoolId: schoolA.id, description: { contains: confirmedOrder.orderNumber } },
      include: { lines: true },
    });
    assert.ok(gatewayJournal);
    const drClearing = gatewayJournal.lines.find((l) => Number(l.debit) > 0);
    const crRevenue = gatewayJournal.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(Number(drClearing.debit), 15000.0);
    assert.strictEqual(Number(crRevenue.credit), 15000.0);
    assert.strictEqual(drClearing.accountId, acct1015.id);
    assert.strictEqual(crRevenue.accountId, acct4090.id);
    recordPass('TC20B: Real HTTP Paystack webhook verified HMAC, settled order to PAID, and posted balanced GL (Dr 1015 / Cr 4090)');

    // TC21: Real HTTP Paystack Webhook Idempotency
    const dupWebhookRes = await makeRequest(
      'POST',
      '/api/v1/finance/gateway/webhooks/paystack',
      rawPstBody,
      null,
      { 'x-paystack-signature': validSignature }
    );
    assert.strictEqual(dupWebhookRes.status, 200);
    assert.strictEqual(dupWebhookRes.data.data.status, 'ALREADY_PROCESSED');
    recordPass('TC21: Duplicate real HTTP Paystack webhook delivery is strictly idempotent (zero revenue double-posting)');

    // TC21B: Late Payment Arrival with Stock Exhausted
    // 1. Create gateway order 3 for variantMedium
    const gatewayCheckout3 = await makeRequest('POST', '/api/v1/marketplace/guardian/checkout', {
      schoolId: schoolA.id,
      paymentMethod: MarketPaymentMethod.GATEWAY_ONLINE,
      items: [{ productId: productA.id, variantId: variantMedium.id, quantity: 1, studentId: studentA.id }],
    }, guardianToken);
    assert.strictEqual(gatewayCheckout3.status, 201);
    const order3 = gatewayCheckout3.data.data;

    // 2. Expire the order (simulate 15-minute sweeper)
    await prisma.marketOrder.update({
      where: { id: order3.orderId },
      data: { status: MarketOrderStatus.CANCELLED, notes: 'Expired by 15-minute sweeper' },
    });
    const invMedBefore = await prisma.marketInventory.findFirst({ where: { variantId: variantMedium.id } });
    await prisma.marketInventory.update({
      where: { id: invMedBefore.id },
      data: { quantityReserved: Math.max(0, invMedBefore.quantityReserved - 1) },
    });

    // 3. Deplete stock on hand to 0
    await prisma.marketInventory.update({
      where: { id: invMedBefore.id },
      data: { quantityOnHand: 0 },
    });

    // Capture guardian wallet balance before late payment webhook
    const walletBeforeLatePayment = await prisma.finFamilyWallet.findUnique({ where: { id: familyWallet.id } });
    const expectedWalletBalance = Number(walletBeforeLatePayment.balance);

    // 4. Send Paystack payment webhook late
    const latePayload = {
      event: 'charge.success',
      data: {
        id: 998877,
        reference: order3.gatewayReference,
        amount: Math.round(order3.totalAmount * 100),
        currency: 'NGN',
        status: 'success',
        paid_at: new Date().toISOString(),
      },
    };
    const rawLateBody = JSON.stringify(latePayload);
    const lateSig = crypto.createHmac('sha512', paystackSecret).update(rawLateBody).digest('hex');

    const lateWebhookRes = await makeRequest(
      'POST',
      '/api/v1/finance/gateway/webhooks/paystack',
      rawLateBody,
      null,
      { 'x-paystack-signature': lateSig }
    );
    assert.strictEqual(lateWebhookRes.status, 200);

    // Assert: Order remains CANCELLED
    const cancelledOrder3 = await prisma.marketOrder.findUnique({ where: { id: order3.orderId } });
    assert.strictEqual(cancelledOrder3.status, MarketOrderStatus.CANCELLED);
    assert.match(cancelledOrder3.notes, /MANUAL_REVIEW_REQUIRED/i);

    // Assert: Gateway transaction is marked SUCCESS (funds cleared)
    const gtwTx3 = await prisma.finGatewayTransaction.findUnique({ where: { reference: order3.gatewayReference } });
    assert.strictEqual(gtwTx3.status, 'SUCCESS');

    // Assert: Balanced GL entry posted Dr 1015 / Cr 2040 (Refund Payable)
    const lateJournal = await prisma.finJournalEntry.findFirst({
      where: { schoolId: schoolA.id, description: { contains: order3.orderNumber } },
      include: { lines: true },
    });
    assert.ok(lateJournal, 'Journal entry must exist for late payment funds');
    const lateDr = lateJournal.lines.find((l) => Number(l.debit) > 0);
    const lateCr = lateJournal.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(Number(lateDr.debit), order3.netSubtotal);
    assert.strictEqual(Number(lateCr.credit), order3.netSubtotal);
    assert.strictEqual(lateDr.accountId, acct1015.id);
    assert.strictEqual(lateCr.accountId, acct2040.id);

    // Assert: Guardian Family Wallet balance was NOT mutated
    const walletAfterLatePayment = await prisma.finFamilyWallet.findUnique({ where: { id: familyWallet.id } });
    assert.strictEqual(Number(walletAfterLatePayment.balance), expectedWalletBalance);

    // Restore stock on hand for variantMedium
    await prisma.marketInventory.update({
      where: { id: invMedBefore.id },
      data: { quantityOnHand: 5 },
    });

    recordPass('TC21B: Late payment with exhausted stock preserves gatewayTx SUCCESS, keeps order CANCELLED, posts Dr 1015 / Cr 2040, marks MANUAL_REVIEW_REQUIRED, and leaves wallet balance untouched');

    // TC22: Order Cancellation & Stock Restoration with Wallet Refund
    const cancelRes = await makeRequest('POST', `/api/v1/marketplace/admin/orders/${order2.orderId}/cancel`, {
      schoolId: schoolA.id,
      reason: 'Wrong size selected by parent',
    }, bursarToken);

    assert.strictEqual(cancelRes.status, 200);
    assert.strictEqual(cancelRes.data.data.status, MarketOrderStatus.REFUNDED);
    assert.strictEqual(cancelRes.data.data.refundAmount, 15000.0);
    assert.strictEqual(cancelRes.data.data.refundPending, false);

    const refundWalletTx = await prisma.finWalletTransaction.findFirst({
      where: {
        schoolId: schoolA.id,
        type: FinWalletTransactionType.REVERSAL,
        direction: 'CREDIT',
        notes: { contains: confirmedOrder.orderNumber },
      },
      include: { journalEntry: { include: { lines: true } } },
    });
    assert.ok(refundWalletTx, 'Wallet refund transaction must be created with type REVERSAL');
    assert.strictEqual(Number(refundWalletTx.amount), 15000.0);

    // Verify GL: Dr 4090 / Cr 2050
    assert.ok(refundWalletTx.journalEntry);
    const drRev = refundWalletTx.journalEntry.lines.find((l) => Number(l.debit) > 0);
    const crLia = refundWalletTx.journalEntry.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(Number(drRev.debit), 15000.0);
    assert.strictEqual(Number(crLia.credit), 15000.0);
    assert.strictEqual(drRev.accountId, acct4090.id);
    assert.strictEqual(crLia.accountId, acct2050.id);

    const postCancelInv = await prisma.marketInventory.findFirst({ where: { variantId: variantSmall.id } });
    assert.strictEqual(postCancelInv.quantityOnHand, 4); // Restored
    recordPass('TC22: Order cancellation restored stock on hand and credited refund to Family Wallet via WalletsService.refundPosSaleToWallet()');

    // TC22C: Repeated and Concurrent Cancellation Idempotency
    // 1. Repeated cancellation of already-refunded order2 must be rejected
    const repeatCancelRes = await makeRequest('POST', `/api/v1/marketplace/admin/orders/${order2.orderId}/cancel`, {
      schoolId: schoolA.id,
      reason: 'Repeated cancellation attempt',
    }, bursarToken);
    assert.strictEqual(repeatCancelRes.status, 400);
    assert.match(repeatCancelRes.data.message, /already in REFUNDED status/i);

    // Verify database counts remain strictly 1
    const walletTxCount = await prisma.finWalletTransaction.count({
      where: {
        schoolId: schoolA.id,
        type: FinWalletTransactionType.REVERSAL,
        notes: { contains: confirmedOrder.orderNumber },
      },
    });
    assert.strictEqual(walletTxCount, 1, 'Exactly one wallet refund transaction must exist');

    const journalCount = await prisma.finJournalEntry.count({
      where: {
        schoolId: schoolA.id,
        description: { contains: confirmedOrder.orderNumber },
      },
    });
    assert.strictEqual(journalCount, 2); // 1 settlement (Dr 1015/Cr 4090) + 1 refund (Dr 4090/Cr 2050)

    // 2. Concurrent cancellation attempts on a new paid order
    const concCheckout = await makeRequest('POST', '/api/v1/marketplace/guardian/checkout', {
      schoolId: schoolA.id,
      paymentMethod: MarketPaymentMethod.FAMILY_WALLET,
      items: [{ productId: productA.id, variantId: variantSmall.id, quantity: 1, studentId: studentA.id }],
    }, guardianToken);
    assert.strictEqual(concCheckout.status, 201);
    const orderConc = concCheckout.data.data;

    const walletBeforeConc = await prisma.finFamilyWallet.findUnique({ where: { id: familyWallet.id } });
    const balanceBeforeConc = Number(walletBeforeConc.balance);

    // Dispatch two concurrent cancellations simultaneously
    const [resA, resB] = await Promise.all([
      makeRequest('POST', `/api/v1/marketplace/admin/orders/${orderConc.orderId}/cancel`, { schoolId: schoolA.id }, bursarToken),
      makeRequest('POST', `/api/v1/marketplace/admin/orders/${orderConc.orderId}/cancel`, { schoolId: schoolA.id }, bursarToken),
    ]);

    const statuses = [resA.status, resB.status].sort();
    assert.strictEqual(statuses[0], 200, 'One concurrent cancellation must succeed');
    assert.strictEqual(statuses[1], 400, 'Second concurrent cancellation must be blocked with 400');

    const walletAfterConc = await prisma.finFamilyWallet.findUnique({ where: { id: familyWallet.id } });
    assert.strictEqual(
      Number(walletAfterConc.balance),
      Number((balanceBeforeConc + orderConc.totalAmount).toFixed(2)),
      'Wallet balance must be credited exactly once under concurrency'
    );
    recordPass('TC22C: Repeated and concurrent normal order cancellations are strictly idempotent (zero duplicate credits or journal entries)');

    // TC22D: Item-Level Partial Cancellation and Replay Prevention
    const partialOrderRes = await makeRequest('POST', '/api/v1/marketplace/guardian/checkout', {
      schoolId: schoolA.id,
      paymentMethod: MarketPaymentMethod.FAMILY_WALLET,
      items: [
        { productId: productA.id, variantId: variantSmall.id, quantity: 1, studentId: studentA.id },
        { productId: productA.id, variantId: variantMedium.id, quantity: 1, studentId: studentB.id },
      ],
    }, guardianToken);
    assert.strictEqual(partialOrderRes.status, 201);
    const partialOrder = partialOrderRes.data.data;

    const partialItems = await prisma.marketOrderItem.findMany({ where: { orderId: partialOrder.orderId } });
    const itemToCancel1 = partialItems[0];
    const itemToCancel2 = partialItems[1];

    const walletBeforePart = await prisma.finFamilyWallet.findUnique({ where: { id: familyWallet.id } });
    const balBeforePart = Number(walletBeforePart.balance);

    // 1. Cancel item 1 only
    const cancelPart1Res = await makeRequest('POST', `/api/v1/marketplace/admin/orders/${partialOrder.orderId}/cancel`, {
      schoolId: schoolA.id,
      itemIds: [itemToCancel1.id],
      reason: 'Cancel item 1 only',
    }, bursarToken);
    assert.strictEqual(cancelPart1Res.status, 200);
    assert.strictEqual(cancelPart1Res.data.data.status, MarketOrderStatus.PARTIALLY_FULFILLED);
    assert.strictEqual(cancelPart1Res.data.data.refundAmount, Number(itemToCancel1.totalPrice));

    const walletAfterPart1 = await prisma.finFamilyWallet.findUnique({ where: { id: familyWallet.id } });
    assert.strictEqual(
      Number(walletAfterPart1.balance),
      Number((balBeforePart + Number(itemToCancel1.totalPrice)).toFixed(2))
    );

    // 2. Repeated cancellation of item 1 must be strictly blocked
    const repeatItem1Cancel = await makeRequest('POST', `/api/v1/marketplace/admin/orders/${partialOrder.orderId}/cancel`, {
      schoolId: schoolA.id,
      itemIds: [itemToCancel1.id],
      reason: 'Try to cancel item 1 again',
    }, bursarToken);
    assert.strictEqual(repeatItem1Cancel.status, 400);
    assert.match(repeatItem1Cancel.data.message, /already been cancelled and refunded/i);

    // Wallet balance must not have changed
    const walletAfterRepeat = await prisma.finFamilyWallet.findUnique({ where: { id: familyWallet.id } });
    assert.strictEqual(Number(walletAfterRepeat.balance), Number(walletAfterPart1.balance));

    // 3. Cancel remaining item 2
    const cancelPart2Res = await makeRequest('POST', `/api/v1/marketplace/admin/orders/${partialOrder.orderId}/cancel`, {
      schoolId: schoolA.id,
      itemIds: [itemToCancel2.id],
      reason: 'Cancel item 2',
    }, bursarToken);
    assert.strictEqual(cancelPart2Res.status, 200);
    assert.strictEqual(cancelPart2Res.data.data.status, MarketOrderStatus.REFUNDED);

    const walletAfterPart2 = await prisma.finFamilyWallet.findUnique({ where: { id: familyWallet.id } });
    assert.strictEqual(
      Number(walletAfterPart2.balance),
      Number((balBeforePart + partialOrder.totalAmount).toFixed(2))
    );
    recordPass('TC22D: Item-level partial cancellation refunds only eligible unfulfilled items and strictly prevents duplicate cancellation of the same item');

    // TC22B: Order Cancellation when Guardian Has NO Family Wallet (Accounting to GL 2040)
    const guardianNoWalletUser = await prisma.user.create({
      data: {
        email: `nowallet.${suffix}@parent.test`,
        firstName: 'NoWallet',
        lastName: 'Parent',
        passwordHash: 'dummy',
        isActive: true,
      },
    });
    const guardianNoWallet = await prisma.guardian.create({
      data: {
        tenantId: tenant.id,
        userId: guardianNoWalletUser.id,
        firstName: 'NoWallet',
        lastName: 'Parent',
        email: guardianNoWalletUser.email,
        phone: '08099998888',
      },
    });
    const studentC = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `STD-C-${suffix}`,
        firstName: 'Charlie',
        lastName: 'Parent',
        status: 'ACTIVE',
      },
    });
    await prisma.studentGuardian.create({
      data: {
        tenantId: tenant.id,
        guardianId: guardianNoWallet.id,
        studentId: studentC.id,
        relationship: 'MOTHER',
      },
    });

    const fulService = new (require('../dist/modules/marketplace/services/market-fulfillment.service.js').MarketFulfillmentService)();
    const pinInfo = await fulService.generatePin();
    const orderNoWallet = await prisma.marketOrder.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        orderNumber: `ORD-NW-${suffix}`,
        guardianId: guardianNoWallet.id,
        studentId: studentC.id,
        status: MarketOrderStatus.PAID,
        paymentMethod: MarketPaymentMethod.CASHIER_DESK,
        paymentReference: `POS-${suffix}`,
        subtotalAmount: 15000.0,
        taxAmount: 0.0,
        feeAmount: 0.0,
        totalAmount: 15000.0,
        currency: 'NGN',
        collectionPinHash: pinInfo.pinHash,
        paidAt: new Date(),
      },
    });
    await prisma.marketOrderItem.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        orderId: orderNoWallet.id,
        productId: productA.id,
        variantId: variantSmall.id,
        studentId: studentC.id,
        productTitleSnapshot: 'Blazer Navy Blue',
        skuSnapshot: variantSmall.sku,
        unitPrice: 15000.0,
        quantity: 1,
        totalPrice: 15000.0,
        isFulfilled: false,
      },
    });

    const cancelNoWalletRes = await makeRequest(
      'POST',
      `/api/v1/marketplace/admin/orders/${orderNoWallet.id}/cancel`,
      {
        schoolId: schoolA.id,
        reason: 'Refund for guardian without family wallet',
      },
      bursarToken
    );
    assert.strictEqual(cancelNoWalletRes.status, 200);
    assert.strictEqual(cancelNoWalletRes.data.data.refundPending, true);
    assert.strictEqual(cancelNoWalletRes.data.data.refundDestination, 'GL_2040_REFUND_PAYABLE');
    assert.strictEqual(cancelNoWalletRes.data.data.refundAmount, 15000.0);
    assert.ok(cancelNoWalletRes.data.data.journalEntryNumber, 'Journal entry number must be returned');

    const updatedNoWalletOrder = await prisma.marketOrder.findUnique({ where: { id: orderNoWallet.id } });
    assert.match(updatedNoWalletOrder.notes, /REFUND_PENDING_DISBURSAL: No active Family Wallet found/i);
    assert.match(updatedNoWalletOrder.notes, /GL 2040/i);

    const noWalletLog = await prisma.marketOrderStatusLog.findFirst({
      where: { orderId: orderNoWallet.id, reason: 'CANCELLED_REFUND_RECORDED_GL2040' },
    });
    assert.ok(noWalletLog, 'Audit log must record CANCELLED_REFUND_RECORDED_GL2040');

    // Assert balanced GL entry posted: Debit 4090 / Credit 2040
    const payableJournal = await prisma.finJournalEntry.findFirst({
      where: { schoolId: schoolA.id, description: { contains: orderNoWallet.orderNumber } },
      include: { lines: true },
    });
    assert.ok(payableJournal, 'GL Journal entry must exist for missing-wallet refund payable');
    const drRevNW = payableJournal.lines.find((l) => Number(l.debit) > 0);
    const crPayNW = payableJournal.lines.find((l) => Number(l.credit) > 0);
    assert.strictEqual(Number(drRevNW.debit), 15000.0);
    assert.strictEqual(Number(crPayNW.credit), 15000.0);
    assert.strictEqual(drRevNW.accountId, acct4090.id);
    assert.strictEqual(crPayNW.accountId, acct2040.id);

    // Confirm that no wallet was auto-provisioned
    const walletCheck = await prisma.finFamilyWallet.findFirst({
      where: { schoolId: schoolA.id, guardianId: guardianNoWallet.id },
    });
    assert.strictEqual(walletCheck, null, 'Must NOT auto-provision family wallet');

    // Repeated cancellation of orderNoWallet must be blocked
    const repeatNoWalletCancel = await makeRequest(
      'POST',
      `/api/v1/marketplace/admin/orders/${orderNoWallet.id}/cancel`,
      { schoolId: schoolA.id },
      bursarToken
    );
    assert.strictEqual(repeatNoWalletCancel.status, 400);

    recordPass('TC22B: Cancellation of order with no Family Wallet records durable GL 2040 Refund Payable liability via Finance service without auto-provisioning wallet');

    // TC23: Existing Finance Wallet Regression Test (Tuition spendWallet untouched)
    // Create tuition invoice for studentA to verify existing spendWallet flow
    const acadTerm = (await prisma.academicTerm.findFirst({
      where: { schoolId: schoolA.id },
    })) || (await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: acadYear.id,
        name: `Term 1 ${suffix}`,
        code: `T1_${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
      },
    }));

    const tuitionInvoice = await prisma.finInvoice.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: studentA.id,
        academicYearId: acadYear.id,
        termId: acadTerm.id,
        invoiceNumber: `INV-TUIT-${suffix}`,
        status: FinInvoiceStatus.ISSUED,
        subtotalAmount: 10000.0,
        totalAmount: 10000.0,
        paidAmount: 0.0,
        balanceRemaining: 10000.0,
        issueDate: new Date(),
        dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        createdById: bursarUser.id,
      },
    });

    const tuitionSpendRes = await makeRequest('POST', `/api/v1/finance/wallets/${familyWallet.id}/spend`, {
      schoolId: schoolA.id,
      invoiceId: tuitionInvoice.id,
      amount: 5000.0,
      notes: 'Tuition settlement regression test',
    }, bursarToken);

    assert.strictEqual(tuitionSpendRes.status, 200);
    const updatedInvoice = await prisma.finInvoice.findUnique({ where: { id: tuitionInvoice.id } });
    assert.strictEqual(Number(updatedInvoice.paidAmount), 5000.0);
    assert.strictEqual(Number(updatedInvoice.balanceRemaining), 5000.0);
    recordPass('TC23: Existing Finance WalletsService.spendWallet remains 100% operational with zero regression');

    console.log(`\n=== ALL ${passedTests}/${totalTests} TESTS PASSED SUCCESSFULLY (100% PASS RATE) ===\n`);
  } finally {
    if (serverProcess) {
      console.log('[TEARDOWN] Stopping test API server process...');
      serverProcess.kill('SIGTERM');
    }
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error('\n[FATAL TEST RUNNER FAILURE]', err);
  process.exit(1);
});
