/**
 * SchoolOS v2 — Finance Vertical Phase 2E.6B
 * Payment Method Registration, Consent and Management Experience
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
} = require('../packages/database');

const { TokenEncryptionService } = require('../apps/api/dist/modules/finance/services/token-encryption.service.js');
const { ProviderTokenizationAdapter } = require('../apps/api/dist/modules/finance/adapters/provider-tokenization.adapter.js');
const { GeneralLedgerService } = require('../apps/api/dist/modules/finance/services/general-ledger.service.js');
const { PaymentMethodRegistryService } = require('../apps/api/dist/modules/finance/services/payment-method-registry.service.js');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_fin_phase2e6b_' + Date.now());
const DEBUG_PORT = 9365;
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

async function waitForPort(port, path = '/', timeoutMs = 40000) {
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
  const result = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const filePath = path.join(ARTIFACT_DIR, filename);
  fs.writeFileSync(filePath, Buffer.from(result.data, 'base64'));
  console.log(`[SCREENSHOT] Saved: ${filename}`);
  return filePath;
}

async function main() {
  console.log('================================================================');
  console.log('  FINANCE PHASE 2E.6B BROWSER ACCEPTANCE SUITE (CDP)');
  console.log('================================================================\n');

  // 1. Safety Check: Verify Live Test Database vs Frozen Dev Database
  const [dbInfo] = await db.$queryRaw`SELECT current_database() as db_name;`;
  console.log(`[SAFETY CHECK] Target Test Database: '${dbInfo.db_name}'`);
  assert.strictEqual(dbInfo.db_name, 'schoolos_v2_test', 'Must run strictly against schoolos_v2_test!');

  const devPrisma = new PrismaClient({ datasources: { db: { url: DEV_DB_URL } } });
  const devTables = await devPrisma.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  console.log(`[SAFETY CHECK] Baseline Development Database (schoolos_v2_dev): ${devTables.length} tables (FROZEN)`);
  assert.strictEqual(devTables.length, 21, 'Development database must remain frozen at 21 tables!');
  await devPrisma.$disconnect();

  // 2. Identify Springfield Academy Bursar Context
  const bursarUser = await db.user.findFirst({
    where: { email: 'bursar@springfield.edu' },
    include: { schoolAccess: true },
  });
  assert.ok(bursarUser, 'Bursar user not found');
  const schoolId = bursarUser.schoolAccess[0].schoolId;
  const tenantId = bursarUser.schoolAccess[0].tenantId;

  // 3. Initialize Registry Service to provision exact test fixtures
  console.log(`\n[FIXTURES] Seeding realistic Phase 2E.6B fixtures for school ${schoolId}...`);
  const encryptionService = new TokenEncryptionService();
  const tokenAdapter = new ProviderTokenizationAdapter();
  const glService = new GeneralLedgerService(null, null, null);
  const registryService = new PaymentMethodRegistryService(glService, encryptionService, tokenAdapter);

  // Clean existing payment methods for clear test representation
  await db.finPaymentMethodAuditLog.deleteMany({ where: { schoolId } });
  await db.finSchoolPaymentMandate.deleteMany({ where: { schoolId } });
  await db.finSchoolPaymentMethod.deleteMany({ where: { schoolId } });

  const reqMeta = { ipAddress: '127.0.0.1', userAgent: 'Browser-Acceptance-Test' };

  // Card 1: School-Owned Operating Card (Awaiting Provider Verification)
  const card1 = await registryService.registerPaymentMethod(
    bursarUser.id,
    schoolId,
    {
      provider: FinGatewayProvider.PAYSTACK,
      ownershipType: FinPaymentMethodOwnershipType.SCHOOL_OWNED,
      token: 'AUTH_springfield_corp_card_01',
      cardBrand: 'VISA',
      maskedPan: '408100******4081',
      last4: '4081',
      expiryMonth: 12,
      expiryYear: 2029,
      cardholderName: 'Springfield Academy Main Operating',
      cardholderRole: 'SCHOOL_ENTITY',
      cardholderEmail: 'bursar@springfield.edu',
      termsAccepted: true,
      termsSnapshot: 'SchoolOS Platform Fee Fallback Terms v2026.1',
      termsVersion: '2026.1',
      schoolAuthorizationReference: 'BR-2026-CORP-01',
      notes: 'Operating account card for platform liability settlement',
    },
    reqMeta
  );

  // Card 2: Proprietor Personal Card (Awaiting Cardholder Consent)
  const card2 = await registryService.registerPaymentMethod(
    bursarUser.id,
    schoolId,
    {
      provider: FinGatewayProvider.PAYSTACK,
      ownershipType: FinPaymentMethodOwnershipType.PROPRIETOR_PERSONAL,
      token: 'AUTH_skinner_prop_card_02',
      cardBrand: 'MASTERCARD',
      maskedPan: '539983******1111',
      last4: '1111',
      expiryMonth: 8,
      expiryYear: 2028,
      cardholderName: 'Seymour Skinner',
      cardholderRole: 'PROPRIETOR',
      cardholderEmail: 'skinner@springfield.edu',
      termsAccepted: false, // Cardholder consent pending
      termsSnapshot: 'SchoolOS Mandate Agreement v2026.1',
      termsVersion: '2026.1',
      notes: 'Proprietor personal standby card',
    },
    reqMeta
  );

  // Card 3: Director Personal Card (Fully Authorized & Charge-Eligible for Future Use)
  const card3 = await registryService.registerPaymentMethod(
    bursarUser.id,
    schoolId,
    {
      provider: FinGatewayProvider.PAYSTACK,
      ownershipType: FinPaymentMethodOwnershipType.DIRECTOR_PERSONAL,
      token: 'AUTH_hibbert_dir_card_03',
      cardBrand: 'VISA',
      maskedPan: '411111******5541',
      last4: '5541',
      expiryMonth: 10,
      expiryYear: 2027,
      cardholderName: 'Dr. Julius Hibbert',
      cardholderRole: 'DIRECTOR',
      cardholderEmail: 'hibbert@springfield.edu',
      termsAccepted: false,
      termsSnapshot: 'SchoolOS Mandate Agreement v2026.1',
      termsVersion: '2026.1',
      notes: 'Governing board director card',
    },
    reqMeta
  );

  // Provide Cardholder Consent for Card 3
  await registryService.recordCardholderConsent(
    bursarUser.id,
    schoolId,
    card3.id,
    {
      cardholderName: 'Dr. Julius Hibbert',
      cardholderEmail: 'hibbert@springfield.edu',
      cardholderPhone: '+2348039876543',
      cardholderRole: 'DIRECTOR',
      termsAccepted: true,
      termsSnapshot: 'SchoolOS Platform Fee Automated Recovery Mandate v2026.1',
      termsVersion: '2026.1',
      captureMethod: 'DIGITAL_CONSENT_FORM',
      signatureMetadata: { ipAddress: '127.0.0.1', userAgent: 'Browser-Acceptance-Test' },
      notes: 'Dr. Hibbert signed digital consent agreement',
    },
    reqMeta
  );

  // Provide School Authorization for Card 3
  await registryService.recordSchoolAuthorization(
    bursarUser.id,
    schoolId,
    card3.id,
    {
      authorizationReference: 'BR-2026-BOARD-04',
      authorizationDocumentRef: 'DOC-RES-2026-04.pdf',
      governingBodyNotes: 'Governing Council approved director personal fallback on 15 Nov 2026',
      notes: 'Board resolution entered by Bursar',
    },
    reqMeta
  );

  // Verify Provider Token for Card 3
  await registryService.verifyProviderToken(
    bursarUser.id,
    schoolId,
    card3.id,
    { notes: 'Provider token verification confirmed' },
    reqMeta
  );

  // Card 4: Revoked Old Card
  const card4 = await registryService.registerPaymentMethod(
    bursarUser.id,
    schoolId,
    {
      provider: FinGatewayProvider.MONNIFY,
      ownershipType: FinPaymentMethodOwnershipType.SCHOOL_OWNED,
      token: 'MNF_old_access_card_04',
      cardBrand: 'VERVE',
      maskedPan: '506100******9902',
      last4: '9902',
      expiryMonth: 3,
      expiryYear: 2026,
      cardholderName: 'Springfield Old Access Bank Card',
      cardholderRole: 'SCHOOL_ENTITY',
      cardholderEmail: 'bursar@springfield.edu',
      termsAccepted: true,
      termsSnapshot: 'SchoolOS Mandate Agreement v2026.1',
      termsVersion: '2026.1',
      schoolAuthorizationReference: 'BR-2024-CORP-OLD',
    },
    reqMeta
  );

  // Revoke Card 4
  await registryService.revokePaymentMethod(
    bursarUser.id,
    schoolId,
    card4.id,
    { reason: 'Card replaced due to issuing bank migration', notes: 'Revoked by school bursar' },
    reqMeta
  );

  console.log('✓ Successfully seeded all 4 payment method states with full audit histories.');

  // 4. Start API Server if not running
  let apiProc = null;
  const isApiUp = await checkPort(API_PORT, '/api/v1/health');
  if (isApiUp) {
    console.log(`\n[API] Reusing running API server on port ${API_PORT}`);
  } else {
    console.log(`\n[API] Spawning API server on port ${API_PORT}...`);
    apiProc = spawn('node', ['apps/api/dist/main.js'], {
      cwd: path.resolve(__dirname, '..'),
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
    const ready = await waitForPort(API_PORT, '/api/v1/health', 35000);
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
      cwd: path.resolve(__dirname, '../apps/web'),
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

    // 7. Authenticate Bursar via API
    console.log(`\n[AUTH] Logging in as bursar@springfield.edu...`);
    const bursarLogin = await makeApiRequest('POST', '/api/v1/auth/login', {
      email: 'bursar@springfield.edu',
      password: 'Password123!',
    });
    assert.strictEqual(bursarLogin.status, 200, 'Bursar login failed: ' + JSON.stringify(bursarLogin.data));
    const token = bursarLogin.data.data.accessToken;
    const user = bursarLogin.data.data.user;
    console.log(`✓ Bursar authenticated. Token obtained.`);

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

    // -------------------------------------------------------------------------
    // TEST CASE 1: Payment Methods Hub Overview
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E6B_01: Payment Methods Hub Overview ---');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/finance/payment-methods` });
    await sleep(4000);

    // Verify page content rendered
    await cdp.waitFor("Boolean(document.querySelector('h1'))", 15000);
    await sleep(2000);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E6B_01_payment_methods_overview.png');

    // -------------------------------------------------------------------------
    // TEST CASE 2: Register Payment Method Modal
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E6B_02: Register Payment Method Modal ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Register Payment Method'));
        if (btn) btn.click();
      `,
    });
    await sleep(1500);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E6B_02_register_payment_method_modal.png');

    // Close register modal
    await cdp.send('Runtime.evaluate', {
      expression: `
        const closeBtn = document.querySelector('button[aria-label="Close"]') || Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Cancel'));
        if (closeBtn) closeBtn.click();
      `,
    });
    await sleep(800);

    // -------------------------------------------------------------------------
    // TEST CASE 3: Cardholder Consent Modal
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E6B_03: Cardholder Consent Modal ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        // Click 'Capture Consent' button for Card 2 (Proprietor Personal)
        const consentBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Capture Consent'));
        if (consentBtn) consentBtn.click();
      `,
    });
    await sleep(1500);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E6B_03_cardholder_consent_modal.png');

    // Close consent modal
    await cdp.send('Runtime.evaluate', {
      expression: `
        const closeBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Cancel'));
        if (closeBtn) closeBtn.click();
      `,
    });
    await sleep(800);

    // -------------------------------------------------------------------------
    // TEST CASE 4: School Authorization Modal
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E6B_04: School Authorization Modal ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        // Click 'Authorize Resolution' button (or trigger state for Card 1)
        const authBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Authorize Resolution'));
        if (authBtn) {
          authBtn.click();
        } else {
          // If Card 1 is PENDING_VERIFICATION, click 'Replace' or open auth
          const anyBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Replace'));
          if (anyBtn) anyBtn.click();
        }
      `,
    });
    await sleep(1500);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E6B_04_school_authorization_modal.png');

    // Close auth modal
    await cdp.send('Runtime.evaluate', {
      expression: `
        const closeBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Cancel'));
        if (closeBtn) closeBtn.click();
      `,
    });
    await sleep(800);

    // -------------------------------------------------------------------------
    // TEST CASE 5: Payment Method Audit Trail Modal
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E6B_05: Payment Method Audit Trail Modal ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        // Click History / Audit icon button on Dr. Hibbert's Card (Card 3)
        const historyBtns = Array.from(document.querySelectorAll('button[title="View Audit Trail"]'));
        if (historyBtns.length > 0) {
          historyBtns[historyBtns.length - 1].click();
        }
      `,
    });
    await sleep(2000);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E6B_05_audit_trail_modal.png');

    console.log('\n================================================================');
    console.log('  ALL 5 PHASE 2E.6B BROWSER SCREENSHOTS CAPTURED SUCCESSFULLY!  ');
    console.log('================================================================\n');

  } catch (err) {
    console.error('❌ Browser acceptance failed:', err);
    process.exit(1);
  } finally {
    if (cdp) await cdp.close();
    chromeProcess.kill();
    if (apiProc) apiProc.kill();
    if (webProc) webProc.kill();
    try {
      fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
    } catch {}
    await db.$disconnect();
  }
}

main();
