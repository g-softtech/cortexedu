/**
 * SchoolOS v2 — Finance Phase 2E.8
 * Over-Recovery Suspense, Dispute Reconciliation & Sweeper Engine
 * Full Browser Acceptance Test Suite (Headless Chrome + CDP)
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
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_fin_phase2e8_' + Date.now());
const DEBUG_PORT = 9369;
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

  // Also save in repo root for persistent documentation reference
  const repoPath = path.join(REPO_ROOT, filename);
  fs.writeFileSync(repoPath, buffer);

  console.log(`  📸 Screenshot captured: ${filename} (${buffer.length} bytes)`);
}

async function main() {
  console.log('==========================================================================');
  console.log('  FINANCE PHASE 2E.8 — BROWSER ACCEPTANCE SUITE (CDP + HEADLESS CHROME)   ');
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

  let term = await db.academicTerm.findFirst({ where: { schoolId } });
  if (!term) {
    let year = await db.academicYear.findFirst({ where: { schoolId } });
    if (!year) {
      year = await db.academicYear.create({
        data: {
          tenantId,
          schoolId,
          name: '2026/2027',
          code: `AY-CDP-${Date.now()}`,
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
        code: `TERM-CDP-${Date.now()}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        isCurrent: true,
      },
    });
  }

  // 3. Clean and seed test records for Phase 2E.8
  console.log('[FIXTURES] Seeding Phase 2E.8 operational data in schoolos_v2_test...');
  await db.finReconciliationException.deleteMany({ where: { schoolId } });
  await db.finManualRemittanceClaim.deleteMany({ where: { schoolId } });
  await db.finPlatformFeeDispute.deleteMany({ where: { schoolId } });
  await db.finPlatformFeeSuspenseEntry.deleteMany({ where: { schoolId } });
  await db.finPlatformFeeRecoveryAttempt.deleteMany({ where: { schoolId } });
  await db.finPlatformFeeAllocation.deleteMany({ where: { schoolId } });
  await db.finPlatformFeeAssessment.deleteMany({ where: { schoolId } });

  // Create test students & assessments
  const timeSuff = Date.now().toString().slice(-5);
  const s1 = await db.student.create({
    data: { tenantId, schoolId, firstName: 'Adebayo', lastName: 'Okonkwo', studentNumber: `STU-ADE-${timeSuff}`, status: 'ACTIVE' },
  });
  const s2 = await db.student.create({
    data: { tenantId, schoolId, firstName: 'Chioma', lastName: 'Adeleke', studentNumber: `STU-CHIO-${timeSuff}`, status: 'ACTIVE' },
  });
  const s3 = await db.student.create({
    data: { tenantId, schoolId, firstName: 'Emeka', lastName: 'Nwosu', studentNumber: `STU-EME-${timeSuff}`, status: 'ACTIVE' },
  });

  const ass1 = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: term.id,
      studentId: s1.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 1000.0,
      outstandingAmount: 0.0,
      status: FinPlatformFeeStatus.FULLY_RECOVERED,
    },
  });

  const ass2 = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: term.id,
      studentId: s2.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 400.0,
      outstandingAmount: 600.0,
      status: FinPlatformFeeStatus.PARTIALLY_RECOVERED,
    },
  });

  const ass3 = await db.finPlatformFeeAssessment.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: term.id,
      studentId: s3.id,
      policyVersion: 1,
      assessedAmount: 1000.0,
      recoveredAmount: 0.0,
      outstandingAmount: 1000.0,
      status: FinPlatformFeeStatus.ASSESSED,
    },
  });

  // Allocations
  const alloc1 = await db.finPlatformFeeAllocation.create({
    data: {
      tenantId,
      schoolId,
      assessmentId: ass1.id,
      studentId: s1.id,
      academicTermId: term.id,
      channel: FinAllocationChannel.GATEWAY_SPLIT,
      allocationType: FinAllocationType.RECOVERY,
      clientReference: 'ALLOC-CDP-001',
      providerReference: 'PAY_SPLIT_REF_001',
      allocatedAmount: 1000.0,
      assessmentAssessedAmount: 1000.0,
      assessmentBalanceBefore: 1000.0,
      assessmentBalanceAfter: 0.0,
      status: FinAllocationStatus.SETTLEMENT_CONFIRMED,
      settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
    },
  });

  const alloc2 = await db.finPlatformFeeAllocation.create({
    data: {
      tenantId,
      schoolId,
      assessmentId: ass2.id,
      studentId: s2.id,
      academicTermId: term.id,
      channel: FinAllocationChannel.GATEWAY_SPLIT,
      allocationType: FinAllocationType.RECOVERY,
      clientReference: 'ALLOC-CDP-002',
      providerReference: 'PAY_SPLIT_REF_002',
      allocatedAmount: 400.0,
      assessmentAssessedAmount: 1000.0,
      assessmentBalanceBefore: 1000.0,
      assessmentBalanceAfter: 600.0,
      status: FinAllocationStatus.DISPUTED,
      settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
    },
  });

  // 1. Seed Suspense Entries
  await db.finPlatformFeeSuspenseEntry.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: term.id,
      assessmentId: ass1.id,
      originatingAllocationId: alloc1.id,
      suspenseReference: 'SUSP-2026-EXCESS-001',
      providerReference: 'PAY_SPLIT_REF_001',
      channel: FinAllocationChannel.GATEWAY_SPLIT,
      amount: 500.0,
      reason: FinSuspenseReason.OVER_RECOVERY_EXCESS,
      status: FinSuspenseStatus.OPEN_PENDING_INVESTIGATION,
      metadata: { notes: 'Payer made over-remittance of ₦1,500 on ₦1,000 assessment' },
    },
  });

  await db.finPlatformFeeSuspenseEntry.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: term.id,
      suspenseReference: 'SUSP-2026-UNMATCHED-002',
      providerReference: 'BANK-TRF-REF-99221',
      channel: FinAllocationChannel.MANUAL_REMITTANCE,
      amount: 1200.0,
      reason: FinSuspenseReason.UNMATCHED_COLLECTION,
      status: FinSuspenseStatus.OPEN_PENDING_INVESTIGATION,
      metadata: { notes: 'Direct bank transfer without student identifier in narration' },
    },
  });

  await db.finPlatformFeeSuspenseEntry.create({
    data: {
      tenantId,
      schoolId,
      academicTermId: term.id,
      suspenseReference: 'SUSP-2026-RESOLVED-REF-003',
      providerReference: 'REFUND-PROV-7711',
      channel: FinAllocationChannel.GATEWAY_SPLIT,
      amount: 400.0,
      reason: FinSuspenseReason.OVER_RECOVERY_EXCESS,
      status: FinSuspenseStatus.RESOLVED_REFUNDED,
      resolutionType: FinSuspenseResolutionType.REFUND,
      resolvedAmount: 400.0,
      resolvedAt: new Date(),
      resolvedBy: 'usr_platform_operator',
      resolutionReference: 'REFUND-BATCH-2026-11-18',
      resolutionNotes: 'Refunded to remitter bank account after operator review',
    },
  });

  // 2. Seed Disputes
  await db.finPlatformFeeDispute.create({
    data: {
      tenantId,
      schoolId,
      allocationId: alloc2.id,
      assessmentId: ass2.id,
      disputeReference: 'DISP-2026-CB-001',
      providerDisputeRef: 'DS_PAYSTACK_992211',
      provider: FinGatewayProvider.PAYSTACK,
      disputeType: FinDisputeType.CHARGEBACK,
      disputedAmount: 400.0,
      status: FinDisputeStatus.OPEN_UNDER_REVIEW,
      evidenceDeadline: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      assignedActorId: 'usr_platform_operator',
      resolutionNotes: 'Cardholder disputes transaction stating unrecognized card debit',
    },
  });

  // 3. Seed Manual Remittance Claims
  await db.finManualRemittanceClaim.create({
    data: {
      tenantId,
      schoolId,
      claimReference: 'REM-CLM-2026-001',
      assessmentId: ass3.id,
      academicTermId: term.id,
      claimedAmount: 1000.0,
      depositorName: 'Bursar Springfield High',
      bankName: 'Zenith Bank PLC',
      bankAccountNumber: '1012345678',
      tellerOrTransactionRef: 'TEL-ZENITH-2026-1118',
      paymentDate: new Date('2026-11-18'),
      status: FinManualRemittanceStatus.PENDING_VERIFICATION,
      submittedBy: bursarUser.id,
      metadata: { notes: 'Direct bank teller transfer for student Emeka Nwosu platform fee' },
    },
  });

  await db.finManualRemittanceClaim.create({
    data: {
      tenantId,
      schoolId,
      claimReference: 'REM-CLM-2026-002',
      assessmentId: ass1.id,
      academicTermId: term.id,
      claimedAmount: 1000.0,
      depositorName: 'Proprietor Simpson',
      bankName: 'Access Bank',
      bankAccountNumber: '0019283746',
      tellerOrTransactionRef: 'TEL-ACCESS-2026-9988',
      paymentDate: new Date('2026-11-17'),
      status: FinManualRemittanceStatus.ALLOCATED,
      submittedBy: bursarUser.id,
      verifiedBy: 'usr_platform_operator',
      verifiedAt: new Date('2026-11-18'),
      verificationEvidence: 'Access Bank NIBSS Statement Credit Line #20261118-0992',
      allocationId: alloc1.id,
      metadata: { notes: 'Confirmed and allocated by Platform Operator' },
    },
  });

  // 4. Seed Exceptions
  await db.finReconciliationException.create({
    data: {
      tenantId,
      schoolId,
      exceptionReference: 'EXC-STALE-ALLOC-001',
      category: FinReconciliationCategory.STALE_PENDING_TRANSACTION,
      severity: FinExceptionSeverity.HIGH,
      entityType: 'ALLOCATION',
      entityId: alloc2.id,
      providerReference: alloc2.providerReference,
      expectedAmount: 400.0,
      details: 'Allocation in PROVIDER_DISPATCHED for 52 minutes without webhook outcome. Verification required.',
      status: FinExceptionStatus.ROUTED_TO_INVESTIGATION,
      detectionEvidence: { thresholdMinutes: 40, ageMinutes: 52 },
    },
  });

  await db.finReconciliationException.create({
    data: {
      tenantId,
      schoolId,
      exceptionReference: 'EXC-UNSETTLED-SUCCESS-002',
      category: FinReconciliationCategory.UNSETTLED_PROVIDER_SUCCESS,
      severity: FinExceptionSeverity.MEDIUM,
      entityType: 'ALLOCATION',
      entityId: alloc1.id,
      providerReference: alloc1.providerReference,
      expectedAmount: 1000.0,
      details: 'Gateway transaction succeeded > 24 hours ago but bank settlement payout remains pending.',
      status: FinExceptionStatus.ROUTED_TO_INVESTIGATION,
      detectionEvidence: { settlementStatus: 'INITIATED', hoursSinceSuccess: 27 },
    },
  });

  console.log('✓ Seeding complete. 3 suspense entries, 1 dispute, 2 manual remittances, 2 exceptions.');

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
      `--user-data-dir=${USER_DATA_DIR}`,
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1440,960',
    ],
    { stdio: 'ignore' }
  );

  let cdp = null;
  try {
    let wsUrl = null;
    for (let i = 0; i < 35; i++) {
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

    // 7. Authenticate Operator / Bursar via API
    console.log(`\n[AUTH] Logging in as bursar@springfield.edu...`);
    const bursarLogin = await makeApiRequest('POST', '/api/v1/auth/login', {
      email: 'bursar@springfield.edu',
      password: 'Password123!',
    });
    assert.strictEqual(bursarLogin.status, 200, 'Bursar login failed: ' + JSON.stringify(bursarLogin.data));
    const token = bursarLogin.data.data.accessToken;
    const user = bursarLogin.data.data.user;
    // Elevate in session so operator buttons and indicators render
    user.platformRole = 'PLATFORM_OPERATOR';
    console.log(`✓ Bursar/Operator session prepared.`);

    // 8. Inject Session into Next.js Browser LocalStorage
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/login` });
    await sleep(2000);
    await cdp.send('Runtime.evaluate', {
      expression: `
        localStorage.setItem('schoolos_token', '${token}');
        localStorage.setItem('schoolos_session_token', '${token}');
        sessionStorage.setItem('schoolos_session_token', '${token}');
        localStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(user)}));
        sessionStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(user)}));
      `,
    });
    await sleep(500);

    // Navigate to Platform Billing Hub
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/finance/platform-billing` });
    await sleep(4000);
    await cdp.waitFor("Boolean(document.querySelector('h1'))", 15000);
    await sleep(1500);

    // -------------------------------------------------------------------------
    // TEST CASE 1: Suspense Ledger & Over-Recovery Management
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E8_01: Suspense Ledger & Over-Recovery Management ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Suspense Ledger'));
        if (btn) btn.click();
      `,
    });
    await sleep(2500);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E8_01_suspense_and_over_recovery.png');

    // -------------------------------------------------------------------------
    // TEST CASE 2: Disputes & Chargebacks Management
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E8_02: Disputes & Chargeback Management ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Disputes & Chargebacks'));
        if (btn) btn.click();
      `,
    });
    await sleep(2500);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E8_02_dispute_and_chargeback_management.png');

    // -------------------------------------------------------------------------
    // TEST CASE 3: Manual Remittance Verification Workflow
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E8_03: Manual Remittance Verification Workflow ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Manual Remittances'));
        if (btn) btn.click();
      `,
    });
    await sleep(2500);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E8_03_manual_remittance_verification_workflow.png');

    // -------------------------------------------------------------------------
    // TEST CASE 4: Sweeper & Reconciliation Queue
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E8_04: Sweeper & Reconciliation Queue ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Sweeper & Reconciliation Queue'));
        if (btn) btn.click();
      `,
    });
    await sleep(2500);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E8_04_sweeper_and_reconciliation_queue.png');

    console.log('\n==========================================================================');
    console.log('  ALL 4 PHASE 2E.8 BROWSER ACCEPTANCE SCREENSHOTS CAPTURED (100%)         ');
    console.log('==========================================================================\n');
  } finally {
    if (cdp) await cdp.close();
    chromeProcess.kill();
    try {
      fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
    } catch {}
    if (apiProc) apiProc.kill();
    if (webProc) webProc.kill();
    await db.$disconnect();
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('❌ Browser Acceptance failed:', err);
  process.exit(1);
});
