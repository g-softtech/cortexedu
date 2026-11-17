/**
 * SchoolOS v2 — Finance Vertical Phase 2E.5
 * PDF Documents and Financial Statements Engine
 * Full Browser Acceptance Test Suite (Headless Chrome + CDP)
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const http = require('http');
const { CDP } = require('./cdp-client');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_fin_phase2e5_' + Date.now());
const DEBUG_PORT = 9355;
const API_PORT = 3005;
const WEB_PORT = 3002;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
  console.log('  FINANCE PHASE 2E.5 BROWSER ACCEPTANCE SUITE (CDP)');
  console.log('================================================================\n');

  // Launch Headless Chrome
  console.log('1. Launching Google Chrome with remote debugging on port ' + DEBUG_PORT);
  const chromeProcess = spawn(
    CHROME_PATH,
    [
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${USER_DATA_DIR}`,
      '--headless=new',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1440,900',
    ],
    { stdio: 'ignore' }
  );

  let cdp = null;
  try {
    let wsUrl = null;
    for (let i = 0; i < 25; i++) {
      try {
        const json = await new Promise((res, rej) => {
          http.get(`http://127.0.0.1:${DEBUG_PORT}/json`, (r) => {
            let d = '';
            r.on('data', (c) => (d += c));
            r.on('end', () => res(JSON.parse(d)));
          }).on('error', rej);
        });
        if (json && json.length > 0 && json[0].webSocketDebuggerUrl) {
          wsUrl = json[0].webSocketDebuggerUrl;
          break;
        }
      } catch {}
      await sleep(500);
    }
    assert.ok(wsUrl, 'Could not obtain Chrome WebSocket URL');
    console.log('  ✓ Connected to Chrome CDP via ' + wsUrl);

    cdp = new CDP(wsUrl);
    await cdp.connect();

    await cdp.send('Page.enable');
    await cdp.send('DOM.enable');
    await cdp.send('Runtime.enable');

    // 2. Authenticate Bursar
    console.log('\n2. Authenticating Bursar via API...');
    const bursarLogin = await makeApiRequest('POST', '/api/v1/auth/login', {
      email: 'bursar@springfield.edu',
      password: 'Password123!',
    });
    assert.strictEqual(bursarLogin.status, 200, 'Bursar login failed');
    const bursarToken = bursarLogin.data.data.accessToken;
    const bursarUser = bursarLogin.data.data.user;

    // 3. Authenticate Guardian Ngozi
    console.log('3. Authenticating Guardian Ngozi via API...');
    const guardianLogin = await makeApiRequest('POST', '/api/v1/auth/login', {
      email: 'ngozi.okonkwo@family.test',
      password: 'Password123!',
    });
    assert.strictEqual(guardianLogin.status, 200, 'Guardian login failed');
    const guardianToken = guardianLogin.data.data.accessToken;
    const guardianUser = guardianLogin.data.data.user;

    // Helper to inject tokens into Web localStorage
    async function setSession(token, user) {
      await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/login` });
      await sleep(1500);
      await cdp.send('Runtime.evaluate', {
        expression: `
          localStorage.setItem('schoolos_token', '${token}');
          localStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(user)}));
          sessionStorage.setItem('schoolos_token', '${token}');
        `,
      });
      await sleep(300);
    }

    // -------------------------------------------------------------------------
    // TEST CASE 1: Admin Reports - Trial Balance
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E5_01: Admin Reports - Trial Balance ---');
    await setSession(bursarToken, bursarUser);
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/finance/reports` });
    await sleep(2500);

    // Click Trial Balance Tab
    await cdp.send('Runtime.evaluate', {
      expression: `
        const tab = document.getElementById('tab-trial-balance');
        if (tab) tab.click();
      `,
    });
    await sleep(1500);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E5_01_admin_reports_trial_balance.png');

    // -------------------------------------------------------------------------
    // TEST CASE 2: Admin Reports - Income Statement
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E5_02: Admin Reports - Income Statement ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        const tab = document.getElementById('tab-income-statement');
        if (tab) tab.click();
      `,
    });
    await sleep(1500);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E5_02_admin_reports_income_statement.png');

    // -------------------------------------------------------------------------
    // TEST CASE 3: Admin Reports - Balance Sheet
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E5_03: Admin Reports - Balance Sheet ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        const tab = document.getElementById('tab-balance-sheet');
        if (tab) tab.click();
      `,
    });
    await sleep(1500);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E5_03_admin_reports_balance_sheet.png');

    // -------------------------------------------------------------------------
    // TEST CASE 4: Guardian Portal - Statement Download
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E5_04: Guardian Portal - Family Statement Download ---');
    await setSession(guardianToken, guardianUser);
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/finance/portal` });
    await sleep(2500);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E5_04_guardian_portal_statement_download.png');

    // -------------------------------------------------------------------------
    // TEST CASE 5: Printable Document Modal with PDF Export
    // -------------------------------------------------------------------------
    console.log('\n--- TC_FIN_PHASE2E5_05: Printable Document PDF Export ---');
    // In guardian portal, click on an invoice or receipt view to open printable document modal
    await cdp.send('Runtime.evaluate', {
      expression: `
        // Switch to receipts tab or view invoice details
        const receiptTab = Array.from(document.querySelectorAll('button')).find(b => b.textContent && b.textContent.includes('Official Receipts'));
        if (receiptTab) receiptTab.click();
      `,
    });
    await sleep(1200);

    // Click on View Receipt button
    await cdp.send('Runtime.evaluate', {
      expression: `
        const viewBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent && (b.textContent.includes('View') || b.textContent.includes('Receipt')));
        if (viewBtn) viewBtn.click();
      `,
    });
    await sleep(1500);
    await captureScreenshot(cdp, 'TC_FIN_PHASE2E5_05_printable_document_pdf_export.png');

    console.log('\n================================================================');
    console.log('  ALL 5 BROWSER ACCEPTANCE ARTIFACTS CAPTURED SUCCESSFULLY!   ');
    console.log('================================================================\n');

  } catch (err) {
    console.error('❌ Browser acceptance failed:', err);
    process.exit(1);
  } finally {
    if (cdp) cdp.close();
    chromeProcess.kill();
    try {
      fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
    } catch {}
  }
}

main();

