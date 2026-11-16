/**
 * SchoolOS v2 — Finance Vertical Stage 1
 * Accounting Core, Sequences & Fee Catalog E2E Test Suite
 *
 * Dedicated Test Port: 3035
 * Target Database: schoolos_v2_test
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const { spawn } = require('child_process');
const path = require('path');
const {
  PrismaClient,
  PlatformRole,
  FinAccountCategory,
  FinNormalBalance,
  FinAccountingPeriodStatus,
  FinJournalSourceType,
  FinFeeStructureStatus,
  FinFeeCategory,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3035;
const API_BASE = `http://localhost:${TEST_PORT}`;
const TEST_DB_URL = process.env.DATABASE_URL || 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
const JWT_SECRET = 'schoolos-v2-local-dev-secret-key-32charsmin!';

const prisma = new PrismaClient({
  datasources: {
    db: { url: TEST_DB_URL },
  },
});

function createTestToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = { ...payload, iat: now, exp: now + 3600 };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signature = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

function makeRequest(method, urlPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, API_BASE);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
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
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

async function runTests() {
  console.log('=== STARTING FINANCE STAGE 1 E2E TESTS ===\n');

  // Verify database identity
  const dbCheck = await prisma.$queryRaw`SELECT current_database() as db_name`;
  const activeDb = dbCheck[0].db_name;
  if (activeDb !== 'schoolos_v2_test') {
    throw new Error(`CRITICAL GUARDRAIL: Expected target database schoolos_v2_test, found: ${activeDb}`);
  }
  console.log(`[SAFETY CHECK] Verified live test database: ${activeDb}\n`);

  let serverProcess = null;

  async function startTestServer() {
    console.log(`[SETUP] Spawning test API server on port ${TEST_PORT} against schoolos_v2_test...`);
    const projectRoot = path.resolve(__dirname, '..');

    const env = {
      ...process.env,
      PORT: TEST_PORT.toString(),
      DATABASE_URL: TEST_DB_URL,
      JWT_SECRET: JWT_SECRET,
      NODE_ENV: 'test',
    };

    serverProcess = spawn('node', ['dist/main.js'], {
      cwd: projectRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    serverProcess.stderr.on('data', (chunk) => {
      const msg = chunk.toString();
      if (!msg.includes('ExperimentalWarning')) {
        console.error(`[API STDERR] ${msg}`);
      }
    });

    // Wait for server to become healthy
    let attempts = 0;
    while (attempts < 30) {
      try {
        const res = await makeRequest('GET', '/api/v1/health');
        if (res.status === 200) {
          console.log(`[SETUP] Test API server is ready on port ${TEST_PORT}.\n`);
          return;
        }
      } catch (err) {
        // Retry
      }
      await new Promise((r) => setTimeout(r, 1000));
      attempts++;
    }
    throw new Error('Timed out waiting for test API server to start.');
  }

  await startTestServer();

  let testTenant;
  let testSchool;
  let campusMain;
  let campusAnnex;
  let academicYear;
  let term1;
  let term2;
  let classJSS1;
  let classSS1;
  let armGold;

  let bursarUser;
  let teacherUser;
  let bursarToken;
  let teacherToken;

  let campusBursarUser;
  let campusBursarToken;
  let feeStructureAnnexId;

  let otherTenant;
  let otherSchool;
  let otherBursarUser;
  let otherBursarToken;

  const suffix = Date.now().toString().slice(-6);

  try {
    // -------------------------------------------------------------
    // FIXTURE SETUP
    // -------------------------------------------------------------
    console.log('[FIXTURES] Provisioning multi-campus academic test fixtures...');

    testTenant = await prisma.tenant.create({
      data: {
        name: `Finance E2E Tenant ${suffix}`,
        slug: `fin-e2e-${suffix}`,
      },
    });

    testSchool = await prisma.school.create({
      data: {
        tenantId: testTenant.id,
        name: `Finance Academy ${suffix}`,
        code: `FIN_${suffix}`,
      },
    });

    campusMain = await prisma.campus.create({
      data: {
        tenantId: testTenant.id,
        schoolId: testSchool.id,
        name: `Main Campus ${suffix}`,
        code: `MC_${suffix}`,
      },
    });

    campusAnnex = await prisma.campus.create({
      data: {
        tenantId: testTenant.id,
        schoolId: testSchool.id,
        name: `Annex Campus ${suffix}`,
        code: `AC_${suffix}`,
      },
    });

    academicYear = await prisma.academicYear.create({
      data: {
        tenantId: testTenant.id,
        schoolId: testSchool.id,
        name: `2026/2027 Session ${suffix}`,
        code: `AY_${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
      },
    });

    term1 = await prisma.academicTerm.create({
      data: {
        tenantId: testTenant.id,
        schoolId: testSchool.id,
        academicYearId: academicYear.id,
        name: `First Term ${suffix}`,
        code: `T1_${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-18'),
        isCurrent: true,
      },
    });

    term2 = await prisma.academicTerm.create({
      data: {
        tenantId: testTenant.id,
        schoolId: testSchool.id,
        academicYearId: academicYear.id,
        name: `Second Term ${suffix}`,
        code: `T2_${suffix}`,
        startDate: new Date('2027-01-10'),
        endDate: new Date('2027-04-15'),
        isCurrent: false,
      },
    });

    classJSS1 = await prisma.class.create({
      data: {
        tenantId: testTenant.id,
        schoolId: testSchool.id,
        name: `Junior Secondary 1 ${suffix}`,
        code: `JSS1_${suffix}`,
      },
    });

    classSS1 = await prisma.class.create({
      data: {
        tenantId: testTenant.id,
        schoolId: testSchool.id,
        name: `Senior Secondary 1 ${suffix}`,
        code: `SS1_${suffix}`,
      },
    });

    armGold = await prisma.classArm.create({
      data: {
        tenantId: testTenant.id,
        schoolId: testSchool.id,
        classId: classSS1.id,
        campusId: campusMain.id,
        name: `Gold Arm ${suffix}`,
        code: `SS1_GOLD_${suffix}`,
      },
    });

    // Provision Roles and Users
    const bursarRole = await prisma.role.findFirst({ where: { code: 'BURSAR' } }) ||
      await prisma.role.create({
        data: {
          name: 'Bursar',
          code: 'BURSAR',
          description: 'Bursar finance officer',
          isSystem: true,
        },
      });

    const teacherRole = await prisma.role.findFirst({ where: { code: 'TEACHER' } }) ||
      await prisma.role.create({
        data: {
          name: 'Teacher',
          code: 'TEACHER',
          description: 'Class teacher',
          isSystem: true,
        },
      });

    bursarUser = await prisma.user.create({
      data: {
        email: `bursar_${suffix}@finance-academy.test`,
        passwordHash: 'dummy-hash',
        firstName: 'Folake',
        lastName: 'Adeleke',
        tenantMemberships: {
          create: {
            tenantId: testTenant.id,
            roleAssignments: {
              create: { roleId: bursarRole.id },
            },
          },
        },
      },
    });

    teacherUser = await prisma.user.create({
      data: {
        email: `teacher_${suffix}@finance-academy.test`,
        passwordHash: 'dummy-hash',
        firstName: 'Emeka',
        lastName: 'Okafor',
        tenantMemberships: {
          create: {
            tenantId: testTenant.id,
            roleAssignments: {
              create: { roleId: teacherRole.id },
            },
          },
        },
      },
    });

    bursarToken = createTestToken({ sub: bursarUser.id, email: bursarUser.email });
    teacherToken = createTestToken({ sub: teacherUser.id, email: teacherUser.email });

    // Provision a Campus-scoped Bursar user allocated specifically to campusMain
    campusBursarUser = await prisma.user.create({
      data: {
        email: `campus_bursar_${suffix}@finance-academy.test`,
        passwordHash: 'dummy-hash',
        firstName: 'Ngozi',
        lastName: 'Kanu',
        tenantMemberships: {
          create: {
            tenantId: testTenant.id,
            roleAssignments: {
              create: { roleId: bursarRole.id },
            },
          },
        },
        schoolAccess: {
          create: {
            tenantId: testTenant.id,
            schoolId: testSchool.id,
            campusId: campusMain.id,
            status: 'ACTIVE',
          },
        },
      },
    });

    campusBursarToken = createTestToken({ sub: campusBursarUser.id, email: campusBursarUser.email });

    // Provision an independent foreign Tenant and School for cross-tenant isolation testing
    otherTenant = await prisma.tenant.create({
      data: {
        name: `Foreign School Group ${suffix}`,
        slug: `foreign-group-${suffix}`,
      },
    });

    otherSchool = await prisma.school.create({
      data: {
        tenantId: otherTenant.id,
        name: `Foreign Academy ${suffix}`,
        code: `FOR_${suffix}`,
      },
    });

    otherBursarUser = await prisma.user.create({
      data: {
        email: `foreign_bursar_${suffix}@foreign-academy.test`,
        passwordHash: 'dummy-hash',
        firstName: 'Chinedu',
        lastName: 'Eze',
        tenantMemberships: {
          create: {
            tenantId: otherTenant.id,
            roleAssignments: {
              create: { roleId: bursarRole.id },
            },
          },
        },
      },
    });

    otherBursarToken = createTestToken({ sub: otherBursarUser.id, email: otherBursarUser.email });

    console.log('[FIXTURES] Test fixtures ready.\n');

    let passedTests = 0;
    let failedTests = 0;

    async function runTest(name, fn) {
      process.stdout.write(`TEST: ${name} ... `);
      try {
        await fn();
        console.log('PASS');
        passedTests++;
      } catch (err) {
        console.log('FAIL');
        console.error(`  Error: ${err.message}`);
        failedTests++;
      }
    }

    // -------------------------------------------------------------
    // SECTION 1: CHART OF ACCOUNTS & COA SEEDING
    // -------------------------------------------------------------
    let accountTuition;
    let accountAR;
    let accountBank;

    await runTest('1A. Auto-seeds standard Chart of Accounts (COA) matching approved v2.2.0 definitions', async () => {
      const res = await makeRequest('GET', `/api/v1/finance/accounts?schoolId=${testSchool.id}`, null, bursarToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.ok(Array.isArray(res.data.data));
      assert.strictEqual(res.data.data.length, 19); // Exactly 19 approved canonical standard accounts

      const canonicalMap = {
        '1010': { name: 'School Operating Bank Account', category: 'ASSET', normalBalance: 'DEBIT' },
        '1015': { name: 'Payment Gateway Clearing / In-Transit', category: 'ASSET', normalBalance: 'DEBIT' },
        '1020': { name: 'Cash-in-Hand / Cashier Till', category: 'ASSET', normalBalance: 'DEBIT' },
        '1200': { name: 'Accounts Receivable (Student Debtors)', category: 'ASSET', normalBalance: 'DEBIT' },
        '1310': { name: 'Prepaid Software & Platform Expense', category: 'ASSET', normalBalance: 'DEBIT' },
        '2010': { name: 'Stored-Value Wallet Liability (Legacy)', category: 'LIABILITY', normalBalance: 'CREDIT' },
        '2020': { name: 'Unapplied Payments Clearing', category: 'LIABILITY', normalBalance: 'CREDIT' },
        '2030': { name: 'Deferred Revenue (Unearned Term Fees)', category: 'LIABILITY', normalBalance: 'CREDIT' },
        '2040': { name: 'Refund Payable / Pending Disbursal', category: 'LIABILITY', normalBalance: 'CREDIT' },
        '2050': { name: 'Family Wallet Stored-Value Liability', category: 'LIABILITY', normalBalance: 'CREDIT' },
        '2060': { name: 'SchoolOS Platform Fee Payable', category: 'LIABILITY', normalBalance: 'CREDIT' },
        '3010': { name: 'Opening Balance Equity', category: 'EQUITY', normalBalance: 'CREDIT' },
        '4010': { name: 'Earned Tuition Fee Revenue', category: 'REVENUE', normalBalance: 'CREDIT' },
        '4020': { name: 'Earned Levies & Facility Revenue', category: 'REVENUE', normalBalance: 'CREDIT' },
        '4090': { name: 'Earned Point-of-Sale / Direct Revenue', category: 'REVENUE', normalBalance: 'CREDIT' },
        '5010': { name: 'Approved Scholarships & Concessions', category: 'EXPENSE', normalBalance: 'DEBIT' },
        '5020': { name: 'Bad Debt & Write-Off Expense', category: 'EXPENSE', normalBalance: 'DEBIT' },
        '5030': { name: 'Payment Gateway & Processing Expense', category: 'EXPENSE', normalBalance: 'DEBIT' },
        '5040': { name: 'Platform & Software License Expense', category: 'EXPENSE', normalBalance: 'DEBIT' },
      };

      for (const [code, expected] of Object.entries(canonicalMap)) {
        const found = res.data.data.find((a) => a.code === code);
        assert.ok(found, `Expected standard account ${code} was not found in seeded COA`);
        assert.strictEqual(found.name, expected.name, `Account ${code} name mismatch`);
        assert.strictEqual(found.category, expected.category, `Account ${code} category mismatch`);
        assert.strictEqual(found.normalBalance, expected.normalBalance, `Account ${code} normal balance mismatch`);
      }

      accountBank = res.data.data.find((a) => a.code === '1010');
      accountAR = res.data.data.find((a) => a.code === '1200');
      accountTuition = res.data.data.find((a) => a.code === '4010');
      assert.ok(accountAR && accountBank && accountTuition);
    });

    await runTest('1B. Creates custom sub-account and rejects duplicate code', async () => {
      const resCreate = await makeRequest(
        'POST',
        '/api/v1/finance/accounts',
        {
          schoolId: testSchool.id,
          code: '4030',
          name: 'ICT Laboratory Fees',
          category: FinAccountCategory.REVENUE,
          normalBalance: FinNormalBalance.CREDIT,
          description: 'Special fee for senior ICT lab access',
        },
        bursarToken
      );
      assert.strictEqual(resCreate.status, 201);
      assert.strictEqual(resCreate.data.data.code, '4030');

      // Attempt duplicate code in same school -> 409 Conflict
      const resDup = await makeRequest(
        'POST',
        '/api/v1/finance/accounts',
        {
          schoolId: testSchool.id,
          code: '4030',
          name: 'Duplicate ICT Account',
          category: FinAccountCategory.REVENUE,
          normalBalance: FinNormalBalance.CREDIT,
        },
        bursarToken
      );
      assert.strictEqual(resDup.status, 409);
    });

    // -------------------------------------------------------------
    // SECTION 2: ACCOUNTING PERIODS
    // -------------------------------------------------------------
    let period1;

    await runTest('2A. Creates open accounting period tied to academic year', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/periods',
        {
          schoolId: testSchool.id,
          academicYearId: academicYear.id,
          name: `FY26 First Term ${suffix}`,
          startDate: '2026-09-01',
          endDate: '2026-12-18',
        },
        bursarToken
      );
      if (res.status !== 201) {
        console.error('5A FAILED RESPONSE:', JSON.stringify(res.data));
      }
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.data.status, 'OPEN');
      period1 = res.data.data;
    });

    await runTest('2B. Lists accounting periods for school', async () => {
      const res = await makeRequest('GET', `/api/v1/finance/periods?schoolId=${testSchool.id}`, null, bursarToken);
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.data.data));
      assert.ok(res.data.data.some((p) => p.id === period1.id));
    });

    // -------------------------------------------------------------
    // SECTION 3: MONOTONIC SEQUENCE ALLOCATION
    // -------------------------------------------------------------
    await runTest('3A. First-time allocation concurrency: Brand new scope initializes atomically without duplicate numbers or redundant records', async () => {
      const { SequenceService } = require('../dist/modules/finance/services/sequence.service.js');
      const seqService = new SequenceService();

      // Brand new scope: ("INV", 2027) does not exist in DB yet
      const promises = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(() =>
        seqService.nextSequenceNumber(testTenant.id, testSchool.id, 'INV', 2027)
      );
      const results = await Promise.all(promises);

      // Verify all 10 numbers are unique and correctly formatted
      const uniqueResults = new Set(results);
      assert.strictEqual(uniqueResults.size, 10);
      for (const num of results) {
        assert.match(num, /^INV-2027-\d{6}$/);
      }

      // Sort and verify strict consecutive monotonicity from 000001 to 000010
      const sorted = [...results].sort();
      assert.strictEqual(sorted[0], 'INV-2027-000001');
      assert.strictEqual(sorted[9], 'INV-2027-000010');

      // Verify database contains exactly ONE sequence record for this scope with currentValue = 10
      const seqRows = await prisma.schoolSequence.findMany({
        where: { schoolId: testSchool.id, prefix: 'INV', year: 2027 },
      });
      assert.strictEqual(seqRows.length, 1);
      assert.strictEqual(seqRows[0].currentValue, 10);
    });

    await runTest('3B. Subsequent-allocation concurrency: Existing sequence increments atomically under concurrent load', async () => {
      const { SequenceService } = require('../dist/modules/finance/services/sequence.service.js');
      const seqService = new SequenceService();

      // Subsequent 10 allocations on already-initialized ("INV", 2027)
      const promises = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(() =>
        seqService.nextSequenceNumber(testTenant.id, testSchool.id, 'INV', 2027)
      );
      const results = await Promise.all(promises);

      const uniqueResults = new Set(results);
      assert.strictEqual(uniqueResults.size, 10);

      const sorted = [...results].sort();
      assert.strictEqual(sorted[0], 'INV-2027-000011');
      assert.strictEqual(sorted[9], 'INV-2027-000020');

      const seqRows = await prisma.schoolSequence.findMany({
        where: { schoolId: testSchool.id, prefix: 'INV', year: 2027 },
      });
      assert.strictEqual(seqRows.length, 1);
      assert.strictEqual(seqRows[0].currentValue, 20);
    });

    // -------------------------------------------------------------
    // SECTION 4: DOUBLE-ENTRY GENERAL LEDGER POSTING
    // -------------------------------------------------------------
    let postedJournalId;

    await runTest('4A. Posts valid balanced journal entry (Debits == Credits, lines >= 2)', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/journals',
        {
          schoolId: testSchool.id,
          periodId: period1.id,
          campusId: campusMain.id,
          description: 'Term 1 opening balance equity ingestion',
          sourceType: FinJournalSourceType.OPENING_BALANCE,
          lines: [
            {
              accountId: accountAR.id,
              debit: 250000.0,
              credit: 0.0,
              description: 'Initial student debt opening balance',
            },
            {
              accountId: accountTuition.id,
              debit: 0.0,
              credit: 250000.0,
              description: 'Tuition revenue recognition',
            },
          ],
        },
        bursarToken
      );

      if (res.status !== 201) {
        console.error('5A FAILED RESPONSE:', JSON.stringify(res.data));
      }
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.isPosted, true);
      assert.strictEqual(res.data.data.lines.length, 2);
      assert.match(res.data.data.entryNumber, /^JRN-2026-\d{6}$/);
      postedJournalId = res.data.data.id;
    });

    await runTest('4B. Rejects unbalanced journal entry (Debits != Credits) with 400 Bad Request', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/journals',
        {
          schoolId: testSchool.id,
          periodId: period1.id,
          description: 'Illegal unbalanced journal attempt',
          lines: [
            { accountId: accountAR.id, debit: 100000.0, credit: 0.0 },
            { accountId: accountTuition.id, debit: 0.0, credit: 80000.0 }, // 100k != 80k
          ],
        },
        bursarToken
      );
      assert.strictEqual(res.status, 400);
      assert.match(res.data.message, /Journal entry is unbalanced/);
    });

    await runTest('4C. Rejects single-line journal entry (< 2 lines) with 400 Bad Request', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/journals',
        {
          schoolId: testSchool.id,
          periodId: period1.id,
          description: 'Single line attempt',
          lines: [{ accountId: accountAR.id, debit: 50000.0, credit: 0.0 }],
        },
        bursarToken
      );
      assert.strictEqual(res.status, 400);
      assert.match(res.data.message, /at least two valid journal lines/);
    });

    await runTest('4D. Idempotent replay: Returns existing journal without duplicating rows', async () => {
      const idemKey = `idem_e2e_${suffix}_999`;
      const res1 = await makeRequest(
        'POST',
        '/api/v1/finance/journals',
        {
          schoolId: testSchool.id,
          periodId: period1.id,
          description: 'Idempotent billing transaction',
          idempotencyKey: idemKey,
          lines: [
            { accountId: accountAR.id, debit: 35000.0, credit: 0.0 },
            { accountId: accountTuition.id, debit: 0.0, credit: 35000.0 },
          ],
        },
        bursarToken
      );
      assert.strictEqual(res1.status, 201);
      const entry1Id = res1.data.data.id;

      // Replay identical request
      const res2 = await makeRequest(
        'POST',
        '/api/v1/finance/journals',
        {
          schoolId: testSchool.id,
          periodId: period1.id,
          description: 'Idempotent billing transaction',
          idempotencyKey: idemKey,
          lines: [
            { accountId: accountAR.id, debit: 35000.0, credit: 0.0 },
            { accountId: accountTuition.id, debit: 0.0, credit: 35000.0 },
          ],
        },
        bursarToken
      );
      assert.strictEqual(res2.status, 201);
      assert.strictEqual(res2.data.data.id, entry1Id);
      assert.strictEqual(res2.data.data.isIdempotentReplay, true);
    });

    await runTest('4E. Accounting period posting guard: Rejects postings to CLOSED period', async () => {
      // Create closed period
      const closedPeriodRes = await makeRequest(
        'POST',
        '/api/v1/finance/periods',
        {
          schoolId: testSchool.id,
          academicYearId: academicYear.id,
          name: `FY25 Closed Period ${suffix}`,
          startDate: '2025-09-01',
          endDate: '2025-12-18',
        },
        bursarToken
      );
      const closedPeriod = closedPeriodRes.data.data;

      // Close it
      await makeRequest('POST', `/api/v1/finance/periods/${closedPeriod.id}/close`, { schoolId: testSchool.id }, bursarToken);

      // Post attempt to closed period
      const resPost = await makeRequest(
        'POST',
        '/api/v1/finance/journals',
        {
          schoolId: testSchool.id,
          periodId: closedPeriod.id,
          description: 'Posting to closed period attempt',
          lines: [
            { accountId: accountAR.id, debit: 10000.0, credit: 0.0 },
            { accountId: accountTuition.id, debit: 0.0, credit: 10000.0 },
          ],
        },
        bursarToken
      );
      assert.strictEqual(resPost.status, 400);
      assert.match(resPost.data.message, /Cannot post journal entries to a CLOSED accounting period/);
    });

    await runTest('4F. Reverses posted journal via compensating entry without mutating original', async () => {
      const resRev = await makeRequest(
        'POST',
        `/api/v1/finance/journals/${postedJournalId}/reverse?schoolId=${testSchool.id}`,
        { reason: 'Customer disputed charge and billing voided' },
        bursarToken
      );
      assert.strictEqual(resRev.status, 200);
      assert.strictEqual(resRev.data.success, true);
      assert.ok(resRev.data.data.id);
      assert.strictEqual(resRev.data.data.sourceId, postedJournalId);

      // Verify original journal in database has isReversed = true
      const orig = await prisma.finJournalEntry.findUnique({ where: { id: postedJournalId } });
      assert.strictEqual(orig.isReversed, true);
    });

    await runTest('4G. Trial balance verifies balanced double-entry ledger state', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/finance/trial-balance?schoolId=${testSchool.id}&periodId=${period1.id}`,
        null,
        bursarToken
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.isBalanced, true);
      assert.strictEqual(res.data.data.grandDebit, res.data.data.grandCredit);
    });

    // -------------------------------------------------------------
    // SECTION 5: FEE STRUCTURE CATALOG & MULTI-CAMPUS SCOPING
    // -------------------------------------------------------------
    let feeStructureSS1Id;

    await runTest('5A. Creates school-wide fee structure with auto-calculated mandatory vs optional amounts', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/fee-structures',
        {
          schoolId: testSchool.id,
          academicYearId: academicYear.id,
          termId: term1.id,
          classId: classSS1.id,
          campusId: null, // School-wide across all campuses
          name: `SS1 General Tuition & Levies ${suffix}`,
          items: [
            {
              name: 'Academic Tuition',
              category: FinFeeCategory.TUITION,
              amount: 120000.0,
              isMandatory: true,
              targetAccountId: accountTuition.id,
              orderIndex: 0,
            },
            {
              name: 'Development & ICT Levy',
              category: FinFeeCategory.DEVELOPMENT_LEVY,
              amount: 30000.0,
              isMandatory: true,
              orderIndex: 1,
            },
            {
              name: 'School Bus Transportation',
              category: FinFeeCategory.ELECTIVE_ACTIVITY,
              amount: 45000.0,
              isMandatory: false, // Optional
              orderIndex: 2,
            },
            {
              name: 'School Uniform Set',
              category: FinFeeCategory.MATERIAL,
              amount: 25000.0,
              isMandatory: false, // Optional
              orderIndex: 3,
            },
          ],
        },
        bursarToken
      );

      if (res.status !== 201) {
        console.error('5A FAILED RESPONSE:', JSON.stringify(res.data));
      }
      assert.strictEqual(res.status, 201);
      const fs = res.data.data;
      assert.strictEqual(Number(fs.mandatoryAmount), 150000.0); // 120k + 30k
      assert.strictEqual(Number(fs.optionalAmount), 70000.0);   // 45k + 25k
      assert.strictEqual(Number(fs.totalAmount), 220000.0);      // 150k + 70k
      assert.strictEqual(fs.items.length, 4);
      assert.strictEqual(fs.status, FinFeeStructureStatus.DRAFT);
      feeStructureSS1Id = fs.id;
    });

    await runTest('5B. Creates campus-specific fee structure for Annex campus', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/fee-structures',
        {
          schoolId: testSchool.id,
          academicYearId: academicYear.id,
          termId: term1.id,
          classId: classSS1.id,
          campusId: campusAnnex.id, // Annex campus specific override
          name: `SS1 Annex Campus Tuition ${suffix}`,
          items: [
            {
              name: 'Academic Tuition (Annex Subsidized)',
              category: FinFeeCategory.TUITION,
              amount: 95000.0,
              isMandatory: true,
              orderIndex: 0,
            },
          ],
        },
        bursarToken
      );
      if (res.status !== 201) {
        console.error('5A FAILED RESPONSE:', JSON.stringify(res.data));
      }
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.data.campusId, campusAnnex.id);
      feeStructureAnnexId = res.data.data.id;
    });

    await runTest('5C. Rejects duplicate fee structure for exact same academic scope with 409 Conflict', async () => {
      const resDup = await makeRequest(
        'POST',
        '/api/v1/finance/fee-structures',
        {
          schoolId: testSchool.id,
          academicYearId: academicYear.id,
          termId: term1.id,
          classId: classSS1.id,
          campusId: null, // Same school-wide scope as 5A!
          name: `Duplicate SS1 Structure Attempt`,
          items: [
            { name: 'Tuition', category: FinFeeCategory.TUITION, amount: 100000.0, isMandatory: true },
          ],
        },
        bursarToken
      );
      assert.strictEqual(resDup.status, 409);
      assert.match(resDup.data.message, /already exists for this exact academic scope/);
    });

    await runTest('5D. Updates fee structure status and recalculates edited items', async () => {
      const resUpdate = await makeRequest(
        'PUT',
        `/api/v1/finance/fee-structures/${feeStructureSS1Id}?schoolId=${testSchool.id}`,
        {
          status: FinFeeStructureStatus.PUBLISHED,
          items: [
            { name: 'Academic Tuition Updated', category: FinFeeCategory.TUITION, amount: 130000.0, isMandatory: true },
            { name: 'Uniform Updated', category: FinFeeCategory.MATERIAL, amount: 20000.0, isMandatory: false },
          ],
        },
        bursarToken
      );
      assert.strictEqual(resUpdate.status, 200);
      assert.strictEqual(resUpdate.data.data.status, FinFeeStructureStatus.PUBLISHED);
      assert.strictEqual(Number(resUpdate.data.data.mandatoryAmount), 130000.0);
      assert.strictEqual(Number(resUpdate.data.data.optionalAmount), 20000.0);
      assert.strictEqual(Number(resUpdate.data.data.totalAmount), 150000.0);
    });

    await runTest('5E. Clones active fee structures to next term with duplicate protection', async () => {
      const resClone = await makeRequest(
        'POST',
        '/api/v1/finance/fee-structures/clone',
        {
          schoolId: testSchool.id,
          academicYearId: academicYear.id,
          sourceTermId: term1.id,
          targetTermId: term2.id,
        },
        bursarToken
      );
      assert.strictEqual(resClone.status, 200);
      assert.strictEqual(resClone.data.success, true);
      assert.ok(resClone.data.data.clonedCount >= 2); // Cloned both school-wide and annex structures

      // Running clone a second time should safely skip duplicates
      const resClone2 = await makeRequest(
        'POST',
        '/api/v1/finance/fee-structures/clone',
        {
          schoolId: testSchool.id,
          academicYearId: academicYear.id,
          sourceTermId: term1.id,
          targetTermId: term2.id,
        },
        bursarToken
      );
      assert.strictEqual(resClone2.status, 200);
      assert.strictEqual(resClone2.data.data.clonedCount, 0);
      assert.ok(resClone2.data.data.skippedCount >= 2);
    });

    // -------------------------------------------------------------
    // SECTION 6: ROLE-BASED ACCESS CONTROL (RBAC)
    // -------------------------------------------------------------
    await runTest('6A. Strictly blocks Teacher role from creating fee structures (403 Forbidden)', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/fee-structures',
        {
          schoolId: testSchool.id,
          academicYearId: academicYear.id,
          termId: term1.id,
          classId: classJSS1.id,
          name: 'Teacher Illegal Fee Creation',
          items: [{ name: 'Tuition', category: FinFeeCategory.TUITION, amount: 50000, isMandatory: true }],
        },
        teacherToken
      );
      assert.strictEqual(res.status, 403);
    });

    await runTest('6B. Strictly blocks Teacher role from accessing journal entries (403 Forbidden)', async () => {
      const res = await makeRequest('GET', `/api/v1/finance/journals?schoolId=${testSchool.id}`, null, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await runTest('6C. Strictly blocks Teacher role from seeding Chart of Accounts (403 Forbidden)', async () => {
      const res = await makeRequest('POST', '/api/v1/finance/accounts/seed', { schoolId: testSchool.id }, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await runTest('6D. Cross-tenant isolation: Foreign tenant Bursar cannot view School A accounts (403 Forbidden)', async () => {
      const res = await makeRequest('GET', `/api/v1/finance/accounts?schoolId=${testSchool.id}`, null, otherBursarToken);
      assert.strictEqual(res.status, 403);
      assert.match(res.data.message, /User does not belong to this organization/);
    });

    await runTest('6E. Cross-tenant isolation: Foreign tenant Bursar cannot post journals to School A (403 Forbidden)', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/journals',
        {
          schoolId: testSchool.id,
          periodId: period1.id,
          description: 'Malicious cross-tenant posting attempt',
          lines: [
            { accountId: accountAR.id, debit: 1000, credit: 0 },
            { accountId: accountTuition.id, debit: 0, credit: 1000 },
          ],
        },
        otherBursarToken
      );
      assert.strictEqual(res.status, 403);
      assert.match(res.data.message, /User does not belong to this organization/);
    });

    await runTest('6F. Cross-tenant isolation: Foreign tenant Bursar cannot create fee structures for School A (403 Forbidden)', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/fee-structures',
        {
          schoolId: testSchool.id,
          academicYearId: academicYear.id,
          termId: term1.id,
          classId: classSS1.id,
          name: 'Illegal Cross-Tenant Fee Template',
          items: [{ name: 'Tuition', category: FinFeeCategory.TUITION, amount: 20000, isMandatory: true }],
        },
        otherBursarToken
      );
      assert.strictEqual(res.status, 403);
      assert.match(res.data.message, /User does not belong to this organization/);
    });

    await runTest('6G. Campus integrity: Blocks fee structure creation when class arm campus mismatches structure campus (400 Bad Request)', async () => {
      // armGold belongs to campusMain; attempting to scope with campusAnnex must be rejected
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/fee-structures',
        {
          schoolId: testSchool.id,
          academicYearId: academicYear.id,
          termId: term1.id,
          classId: classSS1.id,
          classArmId: armGold.id,
          campusId: campusAnnex.id, // Mismatch: armGold is on campusMain!
          name: 'Arm Campus Mismatch Structure',
          items: [{ name: 'Tuition', category: FinFeeCategory.TUITION, amount: 50000, isMandatory: true }],
        },
        bursarToken
      );
      assert.strictEqual(res.status, 400);
      assert.match(res.data.message, /Class arm does not belong to the specified campus/);
    });

    await runTest('6H. Scope boundary: Term cloning with foreign or invalid source term is rejected (404 Not Found)', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/fee-structures/clone',
        {
          schoolId: testSchool.id,
          academicYearId: academicYear.id,
          sourceTermId: 'non-existent-or-foreign-term-id',
          targetTermId: term2.id,
        },
        bursarToken
      );
      assert.strictEqual(res.status, 404);
    });

    await runTest('6I. Campus isolation: Campus-scoped Bursar cannot read another campus fee structure by ID (403 Forbidden)', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/finance/fee-structures/${feeStructureAnnexId}?schoolId=${testSchool.id}`,
        null,
        campusBursarToken
      );
      assert.strictEqual(res.status, 403);
      assert.match(res.data.message, /not authorized to view fee structures for another campus/i);
    });

    await runTest('6J. Campus scoping: Campus-scoped Bursar CAN read school-wide fee structure by ID (200 OK)', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/finance/fee-structures/${feeStructureSS1Id}?schoolId=${testSchool.id}`,
        null,
        campusBursarToken
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.id, feeStructureSS1Id);
      assert.strictEqual(res.data.data.campusId, null);
    });

    await runTest('6K. Campus isolation: Campus-scoped Bursar cannot update another campus fee structure (403 Forbidden)', async () => {
      const res = await makeRequest(
        'PUT',
        `/api/v1/finance/fee-structures/${feeStructureAnnexId}?schoolId=${testSchool.id}`,
        {
          name: 'Unauthorized Cross-Campus Edit',
        },
        campusBursarToken
      );
      assert.strictEqual(res.status, 403);
      assert.match(res.data.message, /not authorized to modify fee structures for another campus/i);
    });

    await runTest('6L. Campus isolation: Campus-scoped Bursar cannot create fee structure for another campus (403 Forbidden)', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/fee-structures',
        {
          schoolId: testSchool.id,
          academicYearId: academicYear.id,
          termId: term1.id,
          classId: classJSS1.id,
          campusId: campusAnnex.id, // Foreign campus for this user
          name: 'Unauthorized Foreign Campus Fee',
          items: [{ name: 'Tuition', category: FinFeeCategory.TUITION, amount: 40000, isMandatory: true }],
        },
        campusBursarToken
      );
      assert.strictEqual(res.status, 403);
      assert.match(res.data.message, /not authorized to create fee structures for another campus/i);
    });

    await runTest('6M. Campus isolation: Campus-scoped Bursar cannot clone fee structures to another campus (403 Forbidden)', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/fee-structures/clone',
        {
          schoolId: testSchool.id,
          academicYearId: academicYear.id,
          sourceTermId: term1.id,
          targetTermId: term2.id,
          campusId: campusAnnex.id, // Foreign campus
        },
        campusBursarToken
      );
      assert.strictEqual(res.status, 403);
      assert.match(res.data.message, /not authorized to clone fee structures for another campus/i);
    });

    await runTest('6N. Campus isolation: Campus-scoped Bursar cannot post journal entry for another campus (403 Forbidden)', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/finance/journals',
        {
          schoolId: testSchool.id,
          periodId: period1.id,
          campusId: campusAnnex.id, // Foreign campus
          description: 'Unauthorized cross-campus journal',
          sourceType: FinJournalSourceType.MANUAL,
          lines: [
            { accountId: accountAR.id, debit: 10000, credit: 0, description: 'Debit line' },
            { accountId: accountTuition.id, debit: 0, credit: 10000, description: 'Credit line' },
          ],
        },
        campusBursarToken
      );
      assert.strictEqual(res.status, 403);
      assert.match(res.data.message, /not authorized to post journal entries for another campus/i);
    });

    await runTest('6O. Campus isolation: Campus-scoped Bursar cannot query journal entries for another campus (403 Forbidden)', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/finance/journals?schoolId=${testSchool.id}&campusId=${campusAnnex.id}`,
        null,
        campusBursarToken
      );
      assert.strictEqual(res.status, 403);
      assert.match(res.data.message, /not authorized to query journal entries for another campus/i);
    });

    console.log(`\n========================================`);
    console.log(`FINANCE STAGE 1 E2E TEST SUMMARY`);
    console.log(`TOTAL TESTS: ${passedTests + failedTests}`);
    console.log(`PASSED: ${passedTests}`);
    console.log(`FAILED: ${failedTests}`);
    console.log(`========================================\n`);

    if (failedTests > 0) {
      process.exitCode = 1;
    }
  } finally {
    // Teardown
    if (serverProcess) {
      console.log('[TEARDOWN] Stopping test API server...');
      serverProcess.kill('SIGTERM');
    }

    if (testTenant) {
      console.log('[TEARDOWN] Cleaning up test fixtures...');
      try {
        await prisma.$executeRawUnsafe(`ALTER TABLE "fin_journal_entries" DISABLE TRIGGER trg_fin_journal_entry_immutability;`);
        await prisma.$executeRawUnsafe(`ALTER TABLE "fin_journal_lines" DISABLE TRIGGER trg_fin_journal_line_immutability;`);
        await prisma.$executeRawUnsafe(`ALTER TABLE "fin_journal_lines" DISABLE TRIGGER trg_fin_journal_line_balanced;`);
        await prisma.$executeRawUnsafe(`ALTER TABLE "fin_journal_entries" DISABLE TRIGGER trg_fin_journal_entry_balanced;`);
        await prisma.$executeRawUnsafe(`DELETE FROM "fin_journal_lines" WHERE "tenantId" IN ('${testTenant.id}', '${otherTenant?.id || ''}');`);
        await prisma.$executeRawUnsafe(`DELETE FROM "fin_journal_entries" WHERE "tenantId" IN ('${testTenant.id}', '${otherTenant?.id || ''}');`);
        await prisma.$executeRawUnsafe(`ALTER TABLE "fin_journal_entries" ENABLE TRIGGER trg_fin_journal_entry_immutability;`);
        await prisma.$executeRawUnsafe(`ALTER TABLE "fin_journal_lines" ENABLE TRIGGER trg_fin_journal_line_immutability;`);
        await prisma.$executeRawUnsafe(`ALTER TABLE "fin_journal_lines" ENABLE TRIGGER trg_fin_journal_line_balanced;`);
        await prisma.$executeRawUnsafe(`ALTER TABLE "fin_journal_entries" ENABLE TRIGGER trg_fin_journal_entry_balanced;`);
        await prisma.tenant.delete({ where: { id: testTenant.id } });
        if (otherTenant) {
          await prisma.tenant.delete({ where: { id: otherTenant.id } });
        }
      } catch (err) {
        console.warn('Could not clean up test tenant:', err.message);
      }
    }
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error('[FATAL ERROR IN TEST HARNESS]:', err);
  process.exit(1);
});
