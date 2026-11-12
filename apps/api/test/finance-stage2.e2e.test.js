/**
 * SchoolOS v2 — Finance Vertical Stage 2
 * Billing Engine & Invoicing Services E2E Test Suite
 *
 * Dedicated Test Port: 3036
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
  FinBillingTargetType,
  FinBillingRunStatus,
  FinInvoiceStatus,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3036;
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
  console.log('=== STARTING FINANCE STAGE 2 PHASE 2B E2E TESTS ===\n');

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

  let passedTests = 0;
  let failedTests = 0;

  function recordPass(testName) {
    passedTests++;
    console.log(`  ✓ ${testName}`);
  }

  function recordFail(testName, error) {
    failedTests++;
    console.error(`  ✗ ${testName}`);
    console.error(`    Error: ${error.message}\n`);
  }

  // Fixture identifiers
  const tenantSlug = `tenant-stage2-${Date.now()}`;
  let tenantId, schoolId, campusAId, campusBId;
  let academicYearId, termId;
  let classAId, classBId, armA1Id;
  let bursarUser, bursarToken;
  let campusABursarUser, campusABursarToken;
  let teacherUser, teacherToken;
  let student1, student2, student3, studentLate, studentWithdrawn, studentTransferred;
  let feeStructureId, tuitionItemId, levyItemId;
  let arAccountId, deferredTuitionAccountId, levyAccountId, bankAccountId, expenseAccountId;
  let openPeriodId;

  try {
    console.log('[SETUP] Provisioning isolated test fixtures in schoolos_v2_test...');

    // 1. Tenant & School
    const tenant = await prisma.tenant.create({
      data: {
        name: `Stage 2 Test Tenant ${Date.now()}`,
        slug: tenantSlug,
      },
    });
    tenantId = tenant.id;

    const school = await prisma.school.create({
      data: {
        tenantId,
        name: 'Stage 2 Invoicing Academy',
        code: `S2-${Date.now().toString().slice(-4)}`,
      },
    });
    schoolId = school.id;

    // 2. Campuses
    const campusA = await prisma.campus.create({
      data: { tenantId, schoolId, name: 'Main Campus A', code: `CA-${Date.now().toString().slice(-4)}` },
    });
    campusAId = campusA.id;

    const campusB = await prisma.campus.create({
      data: { tenantId, schoolId, name: 'North Campus B', code: `CB-${Date.now().toString().slice(-4)}` },
    });
    campusBId = campusB.id;

    // 3. Academic Year & Term
    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId,
        schoolId,
        name: '2026/2027 Academic Year',
        code: `AY-${Date.now()}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
      },
    });
    academicYearId = academicYear.id;

    const term = await prisma.academicTerm.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        name: 'First Term',
        code: `T1-${Date.now()}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-18'),
        isCurrent: true,
      },
    });
    termId = term.id;

    // 4. Classes & Arms
    const classA = await prisma.class.create({
      data: { tenantId, schoolId, name: 'JSS 1', code: `JSS1-${Date.now().toString().slice(-4)}`, displayOrder: 1 },
    });
    classAId = classA.id;

    const classB = await prisma.class.create({
      data: { tenantId, schoolId, name: 'JSS 2', code: `JSS2-${Date.now().toString().slice(-4)}`, displayOrder: 2 },
    });
    classBId = classB.id;

    const armA1 = await prisma.classArm.create({
      data: { tenantId, schoolId, classId: classAId, campusId: campusAId, name: 'JSS 1 Diamond', code: `J1D-${Date.now().toString().slice(-4)}` },
    });
    armA1Id = armA1.id;

    // 5. Open Accounting Period
    const openPeriod = await prisma.finAccountingPeriod.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        name: '2026/2027 Term 1 Accounting Period',
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-31'),
        status: FinAccountingPeriodStatus.OPEN,
      },
    });
    openPeriodId = openPeriod.id;

    // 6. Chart of Accounts Setup
    const accountsData = [
      { code: '1010', name: 'School Operating Bank', category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT },
      { code: '1200', name: 'Accounts Receivable (Student Debtors)', category: FinAccountCategory.ASSET, normalBalance: FinNormalBalance.DEBIT },
      { code: '2030', name: 'Deferred Revenue (Unearned Tuition)', category: FinAccountCategory.LIABILITY, normalBalance: FinNormalBalance.CREDIT },
      { code: '4010', name: 'Earned Tuition Fee Revenue', category: FinAccountCategory.REVENUE, normalBalance: FinNormalBalance.CREDIT },
      { code: '4020', name: 'Earned Levies & Facility Revenue', category: FinAccountCategory.REVENUE, normalBalance: FinNormalBalance.CREDIT },
      { code: '4090', name: 'Other Operating Income', category: FinAccountCategory.REVENUE, normalBalance: FinNormalBalance.CREDIT },
      { code: '5010', name: 'Scholarships & Write-offs', category: FinAccountCategory.EXPENSE, normalBalance: FinNormalBalance.DEBIT },
    ];

    for (const acc of accountsData) {
      const created = await prisma.finAccount.create({
        data: {
          tenantId,
          schoolId,
          code: acc.code,
          name: acc.name,
          category: acc.category,
          normalBalance: acc.normalBalance,
          isActive: true,
        },
      });

      if (acc.code === '1010') bankAccountId = created.id;
      if (acc.code === '1200') arAccountId = created.id;
      if (acc.code === '2030') deferredTuitionAccountId = created.id;
      if (acc.code === '4020') levyAccountId = created.id;
      if (acc.code === '5010') expenseAccountId = created.id;
    }

    // 9. Users & RBAC Setup
    // Bursar (School-Wide)
    const bursarRole = await prisma.role.findFirst({ where: { code: 'BURSAR' } }) ||
      await prisma.role.create({ data: { code: 'BURSAR', name: 'Bursar', isSystem: true } });

    const bursarUserRecord = await prisma.user.create({
      data: {
        email: `bursar-${Date.now()}@schoolos.test`,
        passwordHash: 'dummyhash',
        firstName: 'Chief',
        lastName: 'Bursar',
        platformRole: PlatformRole.USER,
      },
    });
    bursarUser = bursarUserRecord;

    const bursarMembership = await prisma.tenantMembership.create({
      data: {
        tenantId,
        userId: bursarUser.id,
      },
    });
    await prisma.memberRoleAssignment.create({
      data: {
        membershipId: bursarMembership.id,
        roleId: bursarRole.id,
      },
    });
    await prisma.userSchoolAccess.create({
      data: {
        userId: bursarUser.id,
        tenantId,
        schoolId,
      },
    });
    bursarToken = createTestToken({ sub: bursarUser.id, email: bursarUser.email });

    // Campus A Restricted Bursar
    const campusABursarRecord = await prisma.user.create({
      data: {
        email: `bursar-campusA-${Date.now()}@schoolos.test`,
        passwordHash: 'dummyhash',
        firstName: 'CampusA',
        lastName: 'Bursar',
        platformRole: PlatformRole.USER,
      },
    });
    campusABursarUser = campusABursarRecord;

    const campusAMembership = await prisma.tenantMembership.create({
      data: {
        tenantId,
        userId: campusABursarUser.id,
      },
    });
    await prisma.memberRoleAssignment.create({
      data: {
        membershipId: campusAMembership.id,
        roleId: bursarRole.id,
      },
    });
    await prisma.userSchoolAccess.create({
      data: {
        userId: campusABursarUser.id,
        tenantId,
        schoolId,
        campusId: campusAId,
      },
    });
    campusABursarToken = createTestToken({ sub: campusABursarUser.id, email: campusABursarUser.email });

    // Teacher
    const teacherRole = await prisma.role.findFirst({ where: { code: 'TEACHER' } }) ||
      await prisma.role.create({ data: { code: 'TEACHER', name: 'Teacher', isSystem: true } });

    const teacherRecord = await prisma.user.create({
      data: {
        email: `teacher-${Date.now()}@schoolos.test`,
        passwordHash: 'dummyhash',
        firstName: 'Class',
        lastName: 'Teacher',
        platformRole: PlatformRole.USER,
      },
    });
    teacherUser = teacherRecord;

    const teacherMembership = await prisma.tenantMembership.create({
      data: {
        tenantId,
        userId: teacherUser.id,
      },
    });
    await prisma.memberRoleAssignment.create({
      data: {
        membershipId: teacherMembership.id,
        roleId: teacherRole.id,
      },
    });
    await prisma.userSchoolAccess.create({
      data: {
        userId: teacherUser.id,
        tenantId,
        schoolId,
      },
    });
    teacherToken = createTestToken({ sub: teacherUser.id, email: teacherUser.email });

    // 7. Published Fee Structure
    const feeStructure = await prisma.finFeeStructure.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        termId,
        classId: classAId,
        name: 'JSS 1 Standard Term 1 Fees',
        status: FinFeeStructureStatus.PUBLISHED,
        mandatoryAmount: 100000.00,
        optionalAmount: 0,
        totalAmount: 100000.00,
        createdByUserId: bursarUser.id,
      },
    });
    feeStructureId = feeStructure.id;

    // Tuition Item (80,000 NGN)
    const tuitionItem = await prisma.finFeeStructureItem.create({
      data: {
        tenantId,
        schoolId,
        feeStructureId,
        name: 'Term 1 Tuition Fee',
        category: FinFeeCategory.TUITION,
        amount: 80000.00,
        isMandatory: true,
        targetAccountId: deferredTuitionAccountId,
      },
    });
    tuitionItemId = tuitionItem.id;

    // Levy Item (20,000 NGN)
    const levyItem = await prisma.finFeeStructureItem.create({
      data: {
        tenantId,
        schoolId,
        feeStructureId,
        name: 'ICT & Lab Levy',
        category: FinFeeCategory.FACILITY_LEVY,
        amount: 20000.00,
        isMandatory: true,
        targetAccountId: levyAccountId,
      },
    });
    levyItemId = levyItem.id;

    // 8. Students & Historical Enrollments
    // Student 1: Normal active cohort student
    student1 = await prisma.student.create({
      data: {
        tenantId,
        schoolId,
        studentNumber: `STU-001-${Date.now()}`,
        firstName: 'Ada',
        lastName: 'Lovelace',
        currentCampusId: campusAId,
      },
    });
    await prisma.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: student1.id,
        academicYearId,
        classId: classAId,
        classArmId: armA1Id,
        campusId: campusAId,
        enrollmentDate: new Date('2026-09-01'),
        status: 'ACTIVE',
      },
    });

    // Student 2: Normal active cohort student
    student2 = await prisma.student.create({
      data: {
        tenantId,
        schoolId,
        studentNumber: `STU-002-${Date.now()}`,
        firstName: 'Alan',
        lastName: 'Turing',
        currentCampusId: campusAId,
      },
    });
    await prisma.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: student2.id,
        academicYearId,
        classId: classAId,
        classArmId: armA1Id,
        campusId: campusAId,
        enrollmentDate: new Date('2026-09-01'),
        status: 'ACTIVE',
      },
    });

    // Student 3: Normal active cohort student (for voiding test)
    student3 = await prisma.student.create({
      data: {
        tenantId,
        schoolId,
        studentNumber: `STU-003-${Date.now()}`,
        firstName: 'Grace',
        lastName: 'Hopper',
        currentCampusId: campusAId,
      },
    });
    await prisma.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: student3.id,
        academicYearId,
        classId: classAId,
        classArmId: armA1Id,
        campusId: campusAId,
        enrollmentDate: new Date('2026-09-01'),
        status: 'ACTIVE',
      },
    });

    // Student Withdrawn: Enrolled 2026-09-01, Withdrawn on 2026-10-15 (after effective cut-off 2026-10-01)
    studentWithdrawn = await prisma.student.create({
      data: {
        tenantId,
        schoolId,
        studentNumber: `STU-WTH-${Date.now()}`,
        firstName: 'Hedy',
        lastName: 'Lamarr',
        currentCampusId: campusAId,
        status: 'WITHDRAWN',
      },
    });
    await prisma.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: studentWithdrawn.id,
        academicYearId,
        classId: classAId,
        classArmId: armA1Id,
        campusId: campusAId,
        enrollmentDate: new Date('2026-09-01'),
        exitDate: new Date('2026-10-15'),
        exitReason: 'Family relocation',
        status: 'WITHDRAWN',
      },
    });



    console.log('[SETUP] Test fixtures seeded successfully.\n');
  } catch (err) {
    console.error('[SETUP ERROR] Failed to seed fixtures:', err);
    throw err;
  }

  // =========================================================================
  // SCENARIO 1: Sequential Numbering in Cohort Billing Run
  // =========================================================================
  let run1Id = null;
  let run1Invoices = [];

  try {
    const res = await makeRequest('POST', '/api/v1/finance/billing-runs', {
      schoolId,
      academicYearId,
      termId,
      feeStructureId,
      targetType: FinBillingTargetType.CLASS,
      targetScopeId: classAId,
      effectiveDate: '2026-10-01T00:00:00.000Z',
      dueDate: '2026-10-31T00:00:00.000Z',
    }, bursarToken);

    assert.strictEqual(res.status, 201, `Expected 201 Created, got ${res.status}: ${JSON.stringify(res.data)}`);
    assert.strictEqual(res.data.success, true);
    assert.strictEqual(res.data.data.status, 'COMPLETED');
    // Eligible students on 2026-10-01: student1, student2, student3, and studentWithdrawn (exitDate 2026-10-15 > 2026-10-01)
    assert.strictEqual(res.data.data.totalEligible, 4);
    assert.strictEqual(res.data.data.totalGenerated, 4);
    assert.strictEqual(res.data.data.totalSkipped, 0);
    assert.strictEqual(res.data.data.totalFailed, 0);

    run1Id = res.data.data.id;

    // Inspect generated invoices
    const listRes = await makeRequest('GET', `/api/v1/finance/invoices?schoolId=${schoolId}&billingRunId=${run1Id}`, null, bursarToken);
    assert.strictEqual(listRes.status, 200);
    run1Invoices = listRes.data.data.invoices;
    assert.strictEqual(run1Invoices.length, 4);

    // Verify sequential gapless numbering format INV-YYYY-XXXXXX
    const invNumbers = run1Invoices.map((i) => i.invoiceNumber).sort();
    assert.match(invNumbers[0], /^INV-\d{4}-\d{6}$/);
    const num0 = parseInt(invNumbers[0].split('-')[2], 10);
    const num1 = parseInt(invNumbers[1].split('-')[2], 10);
    assert.strictEqual(num1, num0 + 1, 'Invoices must have strictly sequential numbers');

    recordPass('Scenario 1: Sequential Numbering (Cohort run produces gapless INV-YYYY-XXXXXX numbers)');
  } catch (err) {
    recordFail('Scenario 1: Sequential Numbering', err);
  }

  // =========================================================================
  // SCENARIO 2: Revenue Recognition Policy & Balanced GL Accrual
  // =========================================================================
  try {
    const invId = run1Invoices[0].id;
    const detailRes = await makeRequest('GET', `/api/v1/finance/invoices/${invId}?schoolId=${schoolId}`, null, bursarToken);
    assert.strictEqual(detailRes.status, 200);

    const inv = detailRes.data.data;
    assert.strictEqual(inv.status, 'ISSUED');
    assert.strictEqual(parseFloat(inv.totalAmount), 100000.00);
    assert.strictEqual(parseFloat(inv.balanceRemaining), 100000.00);
    assert.strictEqual(parseFloat(inv.paidAmount), 0.00);

    // Check line items
    assert.strictEqual(inv.items.length, 2);
    const tuitionLine = inv.items.find((it) => it.category === 'TUITION');
    const levyLine = inv.items.find((it) => it.category === 'FACILITY_LEVY');
    assert.ok(tuitionLine, 'Tuition line item must exist');
    assert.ok(levyLine, 'Levy line item must exist');
    assert.strictEqual(tuitionLine.revenueAccountCode, '2030');
    assert.strictEqual(levyLine.revenueAccountCode, '4020');

    // Check linked GL Journal Entry
    assert.ok(inv.journalEntry, 'Invoice must link to balanced FinJournalEntry');
    const lines = inv.journalEntry.lines;
    assert.strictEqual(lines.length, 3);

    const arDebit = lines.find((l) => l.account.code === '1200');
    const deferredTuitionCredit = lines.find((l) => l.account.code === '2030');
    const levyCredit = lines.find((l) => l.account.code === '4020');

    assert.ok(arDebit, 'Debit to Accounts Receivable (1200) required');
    assert.strictEqual(parseFloat(arDebit.debit), 100000.00);
    assert.strictEqual(parseFloat(arDebit.credit), 0.00);

    assert.ok(deferredTuitionCredit, 'Credit to Deferred Revenue (2030) required');
    assert.strictEqual(parseFloat(deferredTuitionCredit.credit), 80000.00);

    assert.ok(levyCredit, 'Credit to Levies Revenue (4020) required');
    assert.strictEqual(parseFloat(levyCredit.credit), 20000.00);

    recordPass('Scenario 2: Revenue Recognition Policy (Debit 1200, Credit 2030 Deferred Tuition & 4020 Levy)');
  } catch (err) {
    recordFail('Scenario 2: Revenue Recognition Policy', err);
  }

  // =========================================================================
  // SCENARIO 3: Duplicate Run Protection (Zero Duplicate Invoices)
  // =========================================================================
  try {
    const res = await makeRequest('POST', '/api/v1/finance/billing-runs', {
      schoolId,
      academicYearId,
      termId,
      feeStructureId,
      targetType: FinBillingTargetType.CLASS,
      targetScopeId: classAId,
      effectiveDate: '2026-10-01T00:00:00.000Z',
      dueDate: '2026-10-31T00:00:00.000Z',
    }, bursarToken);

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.data.data.status, 'COMPLETED');
    assert.strictEqual(res.data.data.totalEligible, 4);
    assert.strictEqual(res.data.data.totalGenerated, 0, 'Re-run must generate 0 duplicate invoices');
    assert.strictEqual(res.data.data.totalSkipped, 4, 'All 4 previously billed students must be skipped');
    assert.strictEqual(res.data.data.totalFailed, 0);

    recordPass('Scenario 3: Duplicate Run Protection (Re-running cohort safely skips all billed students)');
  } catch (err) {
    recordFail('Scenario 3: Duplicate Run Protection', err);
  }

  // =========================================================================
  // SCENARIO 4: Controlled Void Replacement Protection
  // =========================================================================
  let voidedInvoiceId = null;
  try {
    // Find Student 3's invoice from run 1
    const s3Invoice = run1Invoices.find((i) => i.studentId === student3.id);
    assert.ok(s3Invoice, 'Student 3 invoice must exist in run 1');

    // Void Student 3's invoice
    const voidRes = await makeRequest('POST', `/api/v1/finance/invoices/${s3Invoice.id}/void`, {
      schoolId,
      reason: 'Billing error: Student granted bilateral merit scholarship exemption',
    }, bursarToken);

    assert.strictEqual(voidRes.status, 200);
    assert.strictEqual(voidRes.data.data.status, 'VOIDED');
    voidedInvoiceId = s3Invoice.id;

    // Re-run cohort billing run
    const reRunRes = await makeRequest('POST', '/api/v1/finance/billing-runs', {
      schoolId,
      academicYearId,
      termId,
      feeStructureId,
      targetType: FinBillingTargetType.CLASS,
      targetScopeId: classAId,
      effectiveDate: '2026-10-01T00:00:00.000Z',
      dueDate: '2026-10-31T00:00:00.000Z',
      allowReplacementOfVoided: false,
    }, bursarToken);

    assert.strictEqual(reRunRes.status, 201);
    assert.strictEqual(reRunRes.data.data.totalGenerated, 0, 'Must NOT re-bill intentionally voided student');
    assert.strictEqual(reRunRes.data.data.totalSkipped, 4, 'Voided student must be skipped under PREVIOUSLY_VOIDED');

    recordPass('Scenario 4: Controlled Void Replacement (Cohort run will not silently re-bill voided student)');
  } catch (err) {
    recordFail('Scenario 4: Controlled Void Replacement', err);
  }

  // =========================================================================
  // SCENARIO 5: Mid-Term Admission Incremental Billing
  // =========================================================================
  try {
    // Enroll Student Late on 2026-10-20
    studentLate = await prisma.student.create({
      data: {
        tenantId,
        schoolId,
        studentNumber: `STU-LTE-${Date.now()}`,
        firstName: 'Katherine',
        lastName: 'Johnson',
        currentCampusId: campusAId,
      },
    });
    await prisma.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: studentLate.id,
        academicYearId,
        classId: classAId,
        classArmId: armA1Id,
        campusId: campusAId,
        enrollmentDate: new Date('2026-10-20'),
        status: 'ACTIVE',
      },
    });

    // Execute run with effectiveDate = 2026-10-25
    const res = await makeRequest('POST', '/api/v1/finance/billing-runs', {
      schoolId,
      academicYearId,
      termId,
      feeStructureId,
      targetType: FinBillingTargetType.CLASS,
      targetScopeId: classAId,
      effectiveDate: '2026-10-25T00:00:00.000Z',
      dueDate: '2026-11-15T00:00:00.000Z',
    }, bursarToken);

    assert.strictEqual(res.status, 201);
    // On 2026-10-25: student1 (active), student2 (active), student3 (active), studentLate (active).
    // studentWithdrawn exited 2026-10-15 < 2026-10-25, so studentWithdrawn is NOT eligible on 2026-10-25.
    // Total eligible: 4. Previously billed/voided: 3. Only studentLate is newly generated!
    assert.strictEqual(res.data.data.totalGenerated, 1, 'Only newly enrolled student should be generated');
    assert.strictEqual(res.data.data.totalSkipped, 3);

    recordPass('Scenario 5: Mid-Term Admission (Incremental billing invoices only the newly admitted student)');
  } catch (err) {
    recordFail('Scenario 5: Mid-Term Admission', err);
  }

  // =========================================================================
  // SCENARIO 6: Class Transfer Continuity
  // =========================================================================
  try {
    // Student 2 transfers from Class A to Class B on 2026-10-28
    await prisma.$transaction(async (tx) => {
      await tx.studentEnrollment.updateMany({
        where: { studentId: student2.id, classId: classAId },
        data: { exitDate: new Date('2026-10-28'), status: 'TRANSFERRED' },
      });
      await tx.studentEnrollment.create({
        data: {
          tenantId,
          schoolId,
          studentId: student2.id,
          academicYearId,
          classId: classBId,
          campusId: campusAId,
          enrollmentDate: new Date('2026-10-28'),
          status: 'ACTIVE',
        },
      });
    });

    // Verify historical Class A invoice for Student 2 remains strictly intact
    const invRes = await makeRequest('GET', `/api/v1/finance/invoices?schoolId=${schoolId}&studentId=${student2.id}`, null, bursarToken);
    assert.strictEqual(invRes.status, 200);
    assert.strictEqual(invRes.data.data.invoices.length, 1);
    assert.strictEqual(invRes.data.data.invoices[0].status, 'ISSUED');
    assert.strictEqual(parseFloat(invRes.data.data.invoices[0].balanceRemaining), 100000.00);

    recordPass('Scenario 6: Class Transfer Continuity (Transfer preserves historical Class A invoices without alteration)');
  } catch (err) {
    recordFail('Scenario 6: Class Transfer Continuity', err);
  }

  // =========================================================================
  // SCENARIO 7: Historical Eligibility Decoupled from Current Status
  // =========================================================================
  try {
    // In Scenario 1, studentWithdrawn had status='WITHDRAWN' at processing time.
    // However, on effectiveDate 2026-10-01, studentWithdrawn was actively enrolled (exitDate: 2026-10-15).
    // The engine evaluated: enrollmentDate <= 2026-10-01 AND exitDate > 2026-10-01 => SATISFIED.
    const withdrawnInvoices = await makeRequest('GET', `/api/v1/finance/invoices?schoolId=${schoolId}&studentId=${studentWithdrawn.id}`, null, bursarToken);
    assert.strictEqual(withdrawnInvoices.status, 200);
    assert.strictEqual(withdrawnInvoices.data.data.invoices.length, 1);
    assert.strictEqual(withdrawnInvoices.data.data.invoices[0].status, 'ISSUED');

    recordPass('Scenario 7: Historical Eligibility Decoupled (Withdrawn student billed based on valid historical date interval)');
  } catch (err) {
    recordFail('Scenario 7: Historical Eligibility Decoupled', err);
  }

  // =========================================================================
  // SCENARIO 8: In-Transaction Worker Fencing
  // =========================================================================
  try {
    // Test the fencing query assertion directly under Prisma transaction
    await prisma.$transaction(async (tx) => {
      // 1. Create a dummy run in PROCESSING status
      const testRun = await tx.finBillingRun.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          termId,
          feeStructureId,
          targetType: FinBillingTargetType.CLASS,
          targetScopeId: `SCOPE-${Date.now()}`,
          runNumber: `RUN-FENCE-${Date.now()}`,
          status: FinBillingRunStatus.PROCESSING,
          workerToken: 'AUTHORITATIVE-WORKER-TOKEN-1',
          leaseExpiresAt: new Date(Date.now() + 60000),
          heartbeatAt: new Date(),
          executedById: bursarUser.id,
        },
      });

      // 2. Stale worker attempts to execute fencing update with wrong workerToken
      const staleAffected = await tx.$executeRawUnsafe(
        `
        UPDATE "fin_billing_runs"
        SET "heartbeatAt" = clock_timestamp(),
            "leaseExpiresAt" = clock_timestamp() + INTERVAL '2 minutes',
            "totalGenerated" = "totalGenerated" + 1
        WHERE "id" = $1
          AND "workerToken" = $2
          AND "status" = 'PROCESSING'::"FinBillingRunStatus"
          AND "leaseExpiresAt" > clock_timestamp();
        `,
        testRun.id,
        'STALE-WORKER-TOKEN-REVOKED'
      );

      assert.strictEqual(staleAffected, 0, 'Stale worker with mismatched token must affect 0 rows');

      // 3. Stale worker with expired lease
      await tx.finBillingRun.update({
        where: { id: testRun.id },
        data: { leaseExpiresAt: new Date(Date.now() - 5000) },
      });

      const expiredAffected = await tx.$executeRawUnsafe(
        `
        UPDATE "fin_billing_runs"
        SET "heartbeatAt" = clock_timestamp(),
            "leaseExpiresAt" = clock_timestamp() + INTERVAL '2 minutes',
            "totalGenerated" = "totalGenerated" + 1
        WHERE "id" = $1
          AND "workerToken" = $2
          AND "status" = 'PROCESSING'::"FinBillingRunStatus"
          AND "leaseExpiresAt" > clock_timestamp();
        `,
        testRun.id,
        'AUTHORITATIVE-WORKER-TOKEN-1'
      );

      assert.strictEqual(expiredAffected, 0, 'Worker with expired lease must affect 0 rows');
    });

    recordPass('Scenario 8: In-Transaction Worker Fencing (Stale/expired worker lease update returns 0 rows)');
  } catch (err) {
    recordFail('Scenario 8: In-Transaction Worker Fencing', err);
  }

  // =========================================================================
  // SCENARIO 9: Concurrency-Safe Tuition Replacement
  // =========================================================================
  try {
    assert.ok(voidedInvoiceId, 'Must have a voided invoice from Scenario 4');

    // Launch two simultaneous replacement requests targeting voidedInvoiceId
    const payload = {
      schoolId,
      studentId: student3.id,
      academicYearId,
      termId,
      dueDate: '2026-11-30T00:00:00.000Z',
      replacedInvoiceId: voidedInvoiceId,
      justification: 'Approved 50% concession tuition adjustment by board decree',
      items: [
        {
          name: 'Concession Tuition Fee',
          category: FinFeeCategory.TUITION,
          quantity: 1,
          unitAmount: 40000.00,
          revenueAccountId: deferredTuitionAccountId,
        },
      ],
    };

    const [res1, res2] = await Promise.all([
      makeRequest('POST', '/api/v1/finance/invoices/ad-hoc', { ...payload, idempotencyKey: `REP-1-${Date.now()}` }, bursarToken),
      makeRequest('POST', '/api/v1/finance/invoices/ad-hoc', { ...payload, idempotencyKey: `REP-2-${Date.now()}` }, bursarToken),
    ]);

    const statuses = [res1.status, res2.status];
    assert.ok(statuses.includes(201), `Exactly one replacement must succeed with 201: got ${statuses}`);
    assert.ok(
      statuses.includes(409),
      `The conflicting simultaneous request must be rejected with 409 Conflict: got ${statuses}`
    );

    recordPass('Scenario 9: Concurrency-Safe Tuition Replacement (Simultaneous replacement attempts resolve to exactly one 201 and one 409)');
  } catch (err) {
    recordFail('Scenario 9: Concurrency-Safe Tuition Replacement', err);
  }

  // =========================================================================
  // SCENARIO 10: Ad-Hoc Unvetted Tuition Rejection
  // =========================================================================
  try {
    const res = await makeRequest('POST', '/api/v1/finance/invoices/ad-hoc', {
      schoolId,
      studentId: student1.id,
      academicYearId,
      termId,
      dueDate: '2026-11-30T00:00:00.000Z',
      items: [
        {
          name: 'Arbitrary Discounted Tuition',
          category: FinFeeCategory.TUITION,
          quantity: 1,
          unitAmount: 50000.00,
          revenueAccountId: deferredTuitionAccountId,
        },
      ],
    }, bursarToken);

    assert.strictEqual(res.status, 400, `Expected 400 Bad Request, got ${res.status}`);
    assert.ok(
      JSON.stringify(res.data).includes('TUITION_REQUIRES_VOIDED_REPLACEMENT'),
      'Must require voided replacement reference to bill TUITION'
    );

    recordPass('Scenario 10: Ad-Hoc Unvetted Tuition Rejection (Unlinked ad-hoc TUITION rejected with 400)');
  } catch (err) {
    recordFail('Scenario 10: Ad-Hoc Unvetted Tuition Rejection', err);
  }

  // =========================================================================
  // SCENARIO 11: Ad-Hoc Revenue Account Guard
  // =========================================================================
  try {
    const res = await makeRequest('POST', '/api/v1/finance/invoices/ad-hoc', {
      schoolId,
      studentId: student1.id,
      academicYearId,
      termId,
      dueDate: '2026-11-30T00:00:00.000Z',
      items: [
        {
          name: 'Invalid Asset Credited Item',
          category: FinFeeCategory.MATERIAL,
          quantity: 1,
          unitAmount: 5000.00,
          revenueAccountId: bankAccountId, // Disallowed: 1010 Asset account
        },
      ],
    }, bursarToken);

    assert.strictEqual(res.status, 400, `Expected 400 Bad Request, got ${res.status}`);
    assert.ok(
      JSON.stringify(res.data).includes('Disallowed invoice account category'),
      'Must reject non-revenue account category'
    );

    recordPass('Scenario 11: Ad-Hoc Revenue Account Guard (Using Asset or Expense account rejected with 400)');
  } catch (err) {
    recordFail('Scenario 11: Ad-Hoc Revenue Account Guard', err);
  }

  // =========================================================================
  // SCENARIO 12: Exact Voiding Reversal
  // =========================================================================
  try {
    // Create an ad-hoc invoice for testing voiding
    const createRes = await makeRequest('POST', '/api/v1/finance/invoices/ad-hoc', {
      schoolId,
      studentId: student1.id,
      academicYearId,
      termId,
      dueDate: '2026-11-30T00:00:00.000Z',
      items: [
        {
          name: 'Robotics Workshop Kit',
          category: FinFeeCategory.MATERIAL,
          quantity: 1,
          unitAmount: 15000.00,
          revenueAccountId: levyAccountId,
        },
      ],
    }, bursarToken);

    assert.strictEqual(createRes.status, 201);
    const invoiceToVoid = createRes.data.data;
    const origJournalId = invoiceToVoid.journalEntryId;
    assert.ok(origJournalId, 'Invoice must have a linked journal entry');

    // Void the invoice
    const voidRes = await makeRequest('POST', `/api/v1/finance/invoices/${invoiceToVoid.id}/void`, {
      schoolId,
      reason: 'Student opted out of robotics workshop prior to commencement',
    }, bursarToken);

    assert.strictEqual(voidRes.status, 200);
    assert.strictEqual(voidRes.data.data.status, 'VOIDED');
    assert.ok(voidRes.data.data.voidedAt);

    // Verify original journal entry is marked reversed
    const origJournal = await prisma.finJournalEntry.findUnique({
      where: { id: origJournalId },
      include: { lines: true },
    });
    assert.strictEqual(origJournal.isReversed, true, 'Original journal must be marked isReversed=true');

    // Verify compensating reversal journal entry exists
    const reversalJournal = await prisma.finJournalEntry.findFirst({
      where: {
        schoolId,
        sourceType: FinJournalSourceType.INVOICE,
        sourceId: invoiceToVoid.id,
        id: { not: origJournalId },
      },
      include: { lines: { include: { account: true } } },
    });

    assert.ok(reversalJournal, 'Compensating reversal journal entry must exist');
    assert.strictEqual(reversalJournal.lines.length, 2);

    const arCredit = reversalJournal.lines.find((l) => l.account.code === '1200');
    const revDebit = reversalJournal.lines.find((l) => l.account.code === '4020');

    assert.ok(arCredit, 'Reversal must credit Accounts Receivable (1200)');
    assert.strictEqual(parseFloat(arCredit.credit), 15000.00);

    assert.ok(revDebit, 'Reversal must debit original revenue account (4020)');
    assert.strictEqual(parseFloat(revDebit.debit), 15000.00);

    recordPass('Scenario 12: Exact Voiding Reversal (Unpaid invoice voiding executes exact GL line-for-line reversal)');
  } catch (err) {
    recordFail('Scenario 12: Exact Voiding Reversal', err);
  }

  // =========================================================================
  // SCENARIO 13: Paid Invoice Void Lock
  // =========================================================================
  try {
    // Create an invoice and simulate a recorded payment directly in DB
    const inv = await prisma.finInvoice.create({
      data: {
        tenantId,
        schoolId,
        studentId: student1.id,
        academicYearId,
        termId,
        invoiceNumber: `INV-PAID-${Date.now()}`,
        status: FinInvoiceStatus.PARTIALLY_PAID,
        issueDate: new Date(),
        dueDate: new Date(),
        subtotalAmount: 50000.00,
        totalAmount: 50000.00,
        paidAmount: 25000.00,
        balanceRemaining: 25000.00,
        createdById: bursarUser.id,
      },
    });

    const voidRes = await makeRequest('POST', `/api/v1/finance/invoices/${inv.id}/void`, {
      schoolId,
      reason: 'Attempted void on partially paid invoice',
    }, bursarToken);

    assert.strictEqual(voidRes.status, 400, `Expected 400 Bad Request, got ${voidRes.status}`);
    assert.ok(
      JSON.stringify(voidRes.data).includes('CANNOT_VOID_PAID_INVOICE_REQUIRES_CREDIT_NOTE'),
      'Must reject voiding paid invoice'
    );

    recordPass('Scenario 13: Paid Invoice Void Lock (Voiding paid invoice rejected with 400)');
  } catch (err) {
    recordFail('Scenario 13: Paid Invoice Void Lock', err);
  }

  // =========================================================================
  // SCENARIO 14: Multi-Campus Boundary Protection
  // =========================================================================
  try {
    // Campus A Bursar attempts to generate a billing run targeting Campus B
    const res = await makeRequest('POST', '/api/v1/finance/billing-runs', {
      schoolId,
      academicYearId,
      termId,
      feeStructureId,
      targetType: FinBillingTargetType.CAMPUS,
      targetScopeId: campusBId,
      campusId: campusBId,
      dueDate: '2026-11-30T00:00:00.000Z',
    }, campusABursarToken);

    assert.strictEqual(res.status, 403, `Expected 403 Forbidden, got ${res.status}`);

    recordPass('Scenario 14: Multi-Campus Boundary (Campus A bursar cannot bill Campus B)');
  } catch (err) {
    recordFail('Scenario 14: Multi-Campus Boundary', err);
  }

  // =========================================================================
  // SCENARIO 15: Teacher RBAC Lockout
  // =========================================================================
  try {
    const resRuns = await makeRequest('GET', `/api/v1/finance/billing-runs?schoolId=${schoolId}`, null, teacherToken);
    assert.strictEqual(resRuns.status, 403, `Expected 403 Forbidden for teacher, got ${resRuns.status}`);

    const resInvoices = await makeRequest('GET', `/api/v1/finance/invoices?schoolId=${schoolId}`, null, teacherToken);
    assert.strictEqual(resInvoices.status, 403, `Expected 403 Forbidden for teacher, got ${resInvoices.status}`);

    recordPass('Scenario 15: Teacher RBAC Lockout (Teacher role strictly forbidden from financial operations)');
  } catch (err) {
    recordFail('Scenario 15: Teacher RBAC Lockout', err);
  }

  // =========================================================================
  // SCENARIO 16: Enrollment Effective-Date Boundary Precision
  // (Transfer & Withdrawal on both sides of effectiveDate boundary)
  // =========================================================================
  try {
    const boundaryEffectiveDate = new Date('2026-10-01T00:00:00.000Z');

    // 1. Student Withdrawn BEFORE boundary (exitDate 2026-09-25 <= 2026-10-01)
    const stuWthBefore = await prisma.student.create({
      data: {
        tenantId,
        schoolId,
        studentNumber: `STU-WB-${Date.now()}`,
        firstName: 'BoundaryWth',
        lastName: 'Before',
        currentCampusId: campusAId,
        status: 'WITHDRAWN',
      },
    });
    await prisma.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: stuWthBefore.id,
        academicYearId,
        classId: classAId,
        campusId: campusAId,
        enrollmentDate: new Date('2026-09-01'),
        exitDate: new Date('2026-09-25'),
        exitReason: 'Early relocation',
        status: 'WITHDRAWN',
      },
    });

    // 2. Student Withdrawn AFTER boundary (exitDate 2026-10-10 > 2026-10-01)
    const stuWthAfter = await prisma.student.create({
      data: {
        tenantId,
        schoolId,
        studentNumber: `STU-WA-${Date.now()}`,
        firstName: 'BoundaryWth',
        lastName: 'After',
        currentCampusId: campusAId,
        status: 'WITHDRAWN',
      },
    });
    await prisma.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: stuWthAfter.id,
        academicYearId,
        classId: classAId,
        campusId: campusAId,
        enrollmentDate: new Date('2026-09-01'),
        exitDate: new Date('2026-10-10'),
        exitReason: 'October relocation',
        status: 'WITHDRAWN',
      },
    });

    // 3. Student Transferred BEFORE boundary: Class A to Class B on 2026-09-20
    const stuTrnBefore = await prisma.student.create({
      data: {
        tenantId,
        schoolId,
        studentNumber: `STU-TB-${Date.now()}`,
        firstName: 'BoundaryTrn',
        lastName: 'Before',
        currentCampusId: campusAId,
        status: 'ACTIVE',
      },
    });
    await prisma.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: stuTrnBefore.id,
        academicYearId,
        classId: classAId,
        campusId: campusAId,
        enrollmentDate: new Date('2026-09-01'),
        exitDate: new Date('2026-09-20'),
        exitReason: 'Transferred to Class B early',
        status: 'TRANSFERRED',
      },
    });
    await prisma.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: stuTrnBefore.id,
        academicYearId,
        classId: classBId,
        campusId: campusAId,
        enrollmentDate: new Date('2026-09-20'),
        status: 'ACTIVE',
      },
    });

    // 4. Student Transferred AFTER boundary: Class A to Class B on 2026-10-15
    const stuTrnAfter = await prisma.student.create({
      data: {
        tenantId,
        schoolId,
        studentNumber: `STU-TA-${Date.now()}`,
        firstName: 'BoundaryTrn',
        lastName: 'After',
        currentCampusId: campusAId,
        status: 'ACTIVE',
      },
    });
    await prisma.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: stuTrnAfter.id,
        academicYearId,
        classId: classAId,
        campusId: campusAId,
        enrollmentDate: new Date('2026-09-01'),
        exitDate: new Date('2026-10-15'),
        exitReason: 'Transferred to Class B mid-term',
        status: 'TRANSFERRED',
      },
    });
    await prisma.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: stuTrnAfter.id,
        academicYearId,
        classId: classBId,
        campusId: campusAId,
        enrollmentDate: new Date('2026-10-15'),
        status: 'ACTIVE',
      },
    });

    // Query Class A cohort on boundaryEffectiveDate (2026-10-01)
    const classAEnrollments = await prisma.studentEnrollment.findMany({
      where: {
        tenantId,
        schoolId,
        academicYearId,
        classId: classAId,
        enrollmentDate: { lte: boundaryEffectiveDate },
        OR: [
          { exitDate: null },
          { exitDate: { gt: boundaryEffectiveDate } },
        ],
      },
      select: { studentId: true },
    });
    const classAStudentIds = new Set(classAEnrollments.map((e) => e.studentId));

    // Assert Class A boundary evaluations
    assert.strictEqual(classAStudentIds.has(stuWthBefore.id), false, 'Withdrawn before boundary must NOT be eligible in Class A');
    assert.strictEqual(classAStudentIds.has(stuWthAfter.id), true, 'Withdrawn after boundary MUST be eligible in Class A');
    assert.strictEqual(classAStudentIds.has(stuTrnBefore.id), false, 'Transferred before boundary must NOT be eligible in Class A');
    assert.strictEqual(classAStudentIds.has(stuTrnAfter.id), true, 'Transferred after boundary MUST be eligible in Class A');

    // Query Class B cohort on boundaryEffectiveDate (2026-10-01)
    const classBEnrollments = await prisma.studentEnrollment.findMany({
      where: {
        tenantId,
        schoolId,
        academicYearId,
        classId: classBId,
        enrollmentDate: { lte: boundaryEffectiveDate },
        OR: [
          { exitDate: null },
          { exitDate: { gt: boundaryEffectiveDate } },
        ],
      },
      select: { studentId: true },
    });
    const classBStudentIds = new Set(classBEnrollments.map((e) => e.studentId));

    // Assert Class B boundary evaluations
    assert.strictEqual(classBStudentIds.has(stuTrnBefore.id), true, 'Transferred to Class B before boundary MUST be eligible in Class B');
    assert.strictEqual(classBStudentIds.has(stuTrnAfter.id), false, 'Transferred to Class B after boundary must NOT be eligible in Class B');

    recordPass('Scenario 16: Enrollment Effective-Date Boundary Precision (Transfer & withdrawal verified on both sides of effectiveDate)');
  } catch (err) {
    recordFail('Scenario 16: Enrollment Effective-Date Boundary Precision', err);
  }

  // =========================================================================
  // TEARDOWN
  // =========================================================================
  console.log('\n[TEARDOWN] Cleaning up test fixtures...');
  if (serverProcess) {
    serverProcess.kill('SIGTERM');
  }

  try {
    // Delete test tenant cascade
    await prisma.tenant.delete({ where: { id: tenantId } });
    console.log('[TEARDOWN] Isolated test fixtures cleaned up cleanly.\n');
  } catch (err) {
    console.warn('[TEARDOWN WARNING] Could not clean up tenant:', err.message);
  }

  await prisma.$disconnect();

  console.log('====================================================');
  console.log(`FINANCE STAGE 2 PHASE 2B TEST RESULTS:`);
  console.log(`  PASSED: ${passedTests} / 16`);
  console.log(`  FAILED: ${failedTests} / 16`);
  console.log('====================================================\n');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('CRITICAL UNHANDLED ERROR IN E2E SUITE:', err);
  process.exit(1);
});
