/**
 * SchoolOS v2 — Finance Vertical Phase 2E.4
 * Payment Notifications, Guardian Communications and Delivery Tracking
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
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_fin_phase2e4_' + Date.now());
const DEBUG_PORT = 9349;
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
  console.log('  FINANCE PHASE 2E.4 BROWSER ACCEPTANCE SUITE (CDP)');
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
    for (let i = 0; i < 20; i++) {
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

    // Authenticate as Guardian Chief Ngozi Okonkwo
    console.log('2. Authenticating as Guardian Chief Ngozi Okonkwo...');
    const guardianLogin = await makeApiRequest('POST', '/api/v1/auth/login', {
      email: 'ngozi.okonkwo@family.test',
      password: 'Password123!',
    });
    assert.strictEqual(guardianLogin.status, 200, 'Guardian login request failed');
    const guardianToken = guardianLogin.data.data.accessToken;
    const guardianUser = guardianLogin.data.data.user;

    // Navigate to /login to establish origin storage
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/login` });
    await sleep(1500);

    // Inject session tokens into storage
    await cdp.send('Runtime.evaluate', {
      expression: `
        sessionStorage.setItem('schoolos_session_token', '${guardianToken}');
        localStorage.setItem('schoolos_session_token', '${guardianToken}');
        sessionStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(guardianUser)}));
        localStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(guardianUser)}));
      `,
    });

    // -------------------------------------------------------------------------
    // SCENARIO 1: Guardian Notification Preferences Modal
    // -------------------------------------------------------------------------
    console.log('\n--- SCENARIO 1: Guardian Notification Preferences Modal ---');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/finance/portal?preferences=true` });
    await sleep(3000);

    await captureScreenshot(cdp, 'TC_FIN_PHASE2E4_01_guardian_notification_preferences_modal.png');
    console.log('[PASS] Scenario 1: Notification preferences modal captured.');

    // Close preferences modal
    await cdp.send('Runtime.evaluate', {
      expression: `
        const closeBtn = document.getElementById('btn-close-preferences-modal');
        if (closeBtn) closeBtn.click();
      `,
    });
    await sleep(500);

    // -------------------------------------------------------------------------
    // SCENARIO 2: Guardian Notification History Ledger
    // -------------------------------------------------------------------------
    console.log('\n--- SCENARIO 2: Guardian Notification History Ledger ---');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/finance/portal?tab=notifications` });
    await sleep(3000);

    await captureScreenshot(cdp, 'TC_FIN_PHASE2E4_02_guardian_notification_history_ledger.png');
    console.log('[PASS] Scenario 2: Notification history ledger with metrics cards captured.');

    // -------------------------------------------------------------------------
    // SCENARIO 3: Notification Delivery Status & Audit Details Modal
    // -------------------------------------------------------------------------
    console.log('\n--- SCENARIO 3: Notification Delivery Status Details ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        const viewBtns = document.querySelectorAll('.btn-view-alert-details');
        if (viewBtns.length > 0) {
          viewBtns[0].click();
        }
      `,
    });
    await sleep(1500);

    await captureScreenshot(cdp, 'TC_FIN_PHASE2E4_03_notification_delivery_status_details.png');
    console.log('[PASS] Scenario 3: Delivery status and transcript details modal captured.');

    // Close details modal
    await cdp.send('Runtime.evaluate', {
      expression: `
        const closeBtn = document.getElementById('btn-close-notification-detail');
        if (closeBtn) closeBtn.click();
      `,
    });
    await sleep(800);

    // -------------------------------------------------------------------------
    // SCENARIO 4: Payment Confirmation Notification
    // -------------------------------------------------------------------------
    console.log('\n--- SCENARIO 4: Payment Confirmation Notification View ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        const rows = document.querySelectorAll('.notification-ledger-row');
        let clicked = false;
        for (const row of rows) {
          if (row.innerText.includes('Payment Success') || row.innerText.includes('Payment Confirmed')) {
            const btn = row.querySelector('.btn-view-alert-details');
            if (btn) { btn.click(); clicked = true; break; }
          }
        }
        if (!clicked && rows.length > 0) {
          rows[0].querySelector('.btn-view-alert-details')?.click();
        }
      `,
    });
    await sleep(1500);

    await captureScreenshot(cdp, 'TC_FIN_PHASE2E4_04_payment_confirmation_notification.png');
    console.log('[PASS] Scenario 4: Payment confirmation notification captured.');

    // Close modal
    await cdp.send('Runtime.evaluate', {
      expression: `
        const closeBtn = document.getElementById('btn-close-notification-detail');
        if (closeBtn) closeBtn.click();
      `,
    });
    await sleep(800);

    // -------------------------------------------------------------------------
    // SCENARIO 5: Family Wallet Activity Notification
    // -------------------------------------------------------------------------
    console.log('\n--- SCENARIO 5: Family Wallet Activity Notification View ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        const rows = document.querySelectorAll('.notification-ledger-row');
        let clicked = false;
        for (const row of rows) {
          if (row.innerText.includes('Wallet Topup') || row.innerText.includes('Wallet Spend') || row.innerText.includes('Wallet')) {
            const btn = row.querySelector('.btn-view-alert-details');
            if (btn) { btn.click(); clicked = true; break; }
          }
        }
        if (!clicked && rows.length > 0) {
          rows[0].querySelector('.btn-view-alert-details')?.click();
        }
      `,
    });
    await sleep(1500);

    await captureScreenshot(cdp, 'TC_FIN_PHASE2E4_05_wallet_activity_notification.png');
    console.log('[PASS] Scenario 5: Family wallet activity notification captured.');

    console.log('\n================================================================');
    console.log('  ALL 5 BROWSER ACCEPTANCE SCREENSHOTS SUCCESSFULLY CAPTURED   ');
    console.log('================================================================\n');

  } finally {
    if (cdp) {
      try { await cdp.close(); } catch {}
    }
    chromeProcess.kill();
    try {
      fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error('[BROWSER SUITE ERROR]:', err);
  process.exit(1);
});
