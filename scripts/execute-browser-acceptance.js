const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const { CDP } = require('./cdp-client');
const { PrismaClient } = require('../apps/api/node_modules/@schoolos/database');

const ids = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixture-ids.json'), 'utf8'));
const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_browser_acceptance_' + Date.now());
const DEBUG_PORT = 9333;

const prisma = new PrismaClient({
  datasources: {
    db: { url: 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_disposable_e2e' },
  },
});

async function main() {
  console.log('=== STEP 5G STAGE 6 BROWSER ACCEPTANCE EXECUTION ===\n');

  // Verify DB connection
  const [db] = await prisma.$queryRaw`SELECT current_database() as db;`;
  console.log(`[SAFETY CHECK] Connected to database: '${db.db}'`);
  assert.strictEqual(db.db, 'schoolos_v2_disposable_e2e', 'Must be connected to disposable clone!');

  // Launch headless Chrome
  console.log(`[BROWSER] Launching Chrome in headless mode with remote debugging on port ${DEBUG_PORT}...`);
  const chromeProc = spawn(CHROME_PATH, [
    '--headless=new',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-extensions',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${USER_DATA_DIR}`,
    '--disable-gpu',
    '--window-size=1440,900',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ], { detached: false });

  let tabs;
  for (let i = 0; i < 30; i++) {
    try {
      tabs = await CDP.getTabs(DEBUG_PORT);
      if (tabs && tabs.length > 0) break;
    } catch (e) {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  assert.ok(tabs && tabs.length > 0, 'Chrome debugging connection failed');

  const cdp = new CDP(tabs[0].webSocketDebuggerUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('DOM.enable');

  const capturedScreenshots = [];
  async function takeScreenshot(name) {
    const filename = `TC_BRW_G6_${name}.png`;
    const targetPath = path.join(ARTIFACT_DIR, filename);
    await cdp.captureScreenshot(targetPath);
    console.log(`  [SCREENSHOT] Saved: ${filename}`);
    capturedScreenshots.push(targetPath);
    return targetPath;
  }

  async function loginAs(email, password) {
    console.log(`\nAuthenticating in browser context as ${email}...`);
    await cdp.send('Page.navigate', { url: 'http://localhost:3002/login' });
    await new Promise((r) => setTimeout(r, 1000));

    await cdp.evaluate(`
      (async () => {
        const res = await fetch('http://localhost:3005/api/v1/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: '${email}', password: '${password}' })
        });
        const data = await res.json();
        sessionStorage.setItem('schoolos_session_token', data.data.accessToken);
        localStorage.setItem('schoolos_session_token', data.data.accessToken);
      })()
    `);
    console.log(`✓ Authenticated session token stored for ${email}`);
  }

  async function clickExamCard() {
    console.log('Selecting exam card...');
    let hasSyncBtn = false;
    for (let attempt = 1; attempt <= 4; attempt++) {
      const cardBox = await cdp.evaluate(`
        (() => {
          const h3 = Array.from(document.querySelectorAll('h3')).find(el => el.innerText.includes('E2E SYNCHRONIZATION VERIFICATION EXAM'));
          if (!h3) return null;
          const card = h3.parentElement.parentElement;
          const r = card.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        })()
      `);
      if (cardBox) {
        await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: cardBox.x, y: cardBox.y, button: 'left', clickCount: 1 });
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cardBox.x, y: cardBox.y, button: 'left', clickCount: 1 });
      }
      await new Promise((r) => setTimeout(r, 1500));
      hasSyncBtn = await cdp.evaluate("!!document.querySelector('#sync-gradebook-btn')");
      if (hasSyncBtn) break;
    }
    assert.ok(hasSyncBtn, 'Exam card selection failed: #sync-gradebook-btn not found');
    console.log('✓ Exam selected, sync button visible');
    await new Promise((r) => setTimeout(r, 1000));
  }

  async function openSyncModal() {
    console.log('Opening synchronization modal...');
    let modalOpened = false;
    for (let i = 1; i <= 5; i++) {
      await cdp.evaluate(`(() => {
        const btn = document.querySelector('#sync-gradebook-btn');
        if (btn) btn.click();
      })()`);
      await new Promise((r) => setTimeout(r, 1000));
      modalOpened = await cdp.evaluate("!!document.querySelector('[data-testid=\"cbt-sync-modal\"]')");
      if (modalOpened) break;
    }
    assert.ok(modalOpened, 'Failed to open synchronization modal');
    console.log('✓ Sync modal opened');
  }

  async function confirmSync() {
    console.log('Confirming synchronization...');
    let modalClosed = false;
    for (let i = 1; i <= 5; i++) {
      await cdp.evaluate(`(() => {
        const btn = document.querySelector('#confirm-sync-btn');
        if (btn && !btn.disabled) btn.click();
      })()`);
      await new Promise((r) => setTimeout(r, 1000));
      modalClosed = await cdp.evaluate("!document.querySelector('[data-testid=\"cbt-sync-modal\"]')");
      if (modalClosed) break;
    }
    assert.ok(modalClosed, 'Sync modal failed to close');
    await cdp.waitFor("document.querySelector('[data-testid=\"cbt-sync-result-banner\"]')", 10000);
    await new Promise((r) => setTimeout(r, 1000));
    console.log('✓ Modal closed and result banner rendered');
  }

  async function openGradebookModal() {
    console.log('\nNavigating to /dashboard/teacher-assignments to verify Gradebook matrix...');
    await cdp.send('Page.navigate', { url: 'http://localhost:3002/dashboard/teacher-assignments' });
    await cdp.waitFor(`document.querySelector('#open-gradebook-btn-${ids.assignmentId}')`, 15000);
    await new Promise((r) => setTimeout(r, 1500));
    console.log('✓ Found Physics assignment Gradebook button');

    let matrixOpened = false;
    for (let i = 1; i <= 4; i++) {
      await cdp.evaluate(`document.querySelector('#open-gradebook-btn-${ids.assignmentId}').click()`);
      await new Promise((r) => setTimeout(r, 1500));
      matrixOpened = await cdp.evaluate("!!document.querySelector('#teacher-gradebook-modal-backdrop table')");
      if (matrixOpened) break;
    }
    assert.ok(matrixOpened, 'Failed to open Gradebook modal table');
    console.log('✓ Gradebook score matrix table rendered');
  }

  try {
    // =========================================================================
    // 1. TEACHER BROWSER WALKTHROUGH (TC-BRW-G6-D(2))
    // =========================================================================
    console.log('\n===============================================================');
    console.log('--- 1. TEACHER BROWSER WALKTHROUGH (TC-BRW-G6-D(2)) ---');
    console.log('===============================================================');

    await loginAs('sync.teacher@schoolos.test', 'Password123!');

    // Navigate to CBT Exams page
    console.log('Navigating to /dashboard/cbt/exams...');
    await cdp.send('Page.navigate', { url: 'http://localhost:3002/dashboard/cbt/exams' });
    await cdp.waitFor("document.body.innerText.includes('E2E SYNCHRONIZATION VERIFICATION EXAM')", 15000);
    console.log('✓ Found exam in list on /dashboard/cbt/exams');
    await new Promise((r) => setTimeout(r, 2000));

    // Click the exam card to select it
    await clickExamCard();
    await takeScreenshot('01_teacher_exam_selected');

    // Open sync modal
    await openSyncModal();

    // Verify boundary: Admin overwrite toggle is ABSENT for teacher
    const hasAdminCheckbox = await cdp.evaluate("!!document.querySelector('#overwrite-overrides-checkbox')");
    assert.strictEqual(hasAdminCheckbox, false, 'Administrative overwrite checkbox must be absent for teacher');
    console.log('✓ Verified boundary: Administrative overwrite checkbox is strictly absent for Teacher');
    await takeScreenshot('02_teacher_modal_no_admin_toggle');

    // Confirm synchronization
    await confirmSync();

    // Extract banner text and metrics
    const bannerText = await cdp.evaluate("document.querySelector('[data-testid=\"cbt-sync-result-banner\"]').innerText");
    console.log(`[BANNER TEXT]:\n${bannerText}`);
    assert.ok(bannerText.includes('Synced: 1'), 'Banner must report Synced: 1');
    assert.ok(bannerText.includes('Overrides Preserved: 1'), 'Banner must report Overrides Preserved: 1');
    assert.ok(bannerText.includes('Unattempted: 1'), 'Banner must report Unattempted: 1');
    assert.ok(bannerText.includes('Total Candidates: 4'), 'Banner must report Total Candidates: 4');
    console.log('✓ Verified banner candidate breakdown metrics (1 Synced, 1 Override Preserved, 1 Unattempted, 4 Total)');

    // Toggle issues list to verify Galileo Galilei
    await cdp.evaluate(`
      const toggle = Array.from(document.querySelectorAll('button')).find(b => b.innerText.toLowerCase().includes('issue'));
      if (toggle) toggle.click();
    `);
    await new Promise((r) => setTimeout(r, 800));
    await cdp.waitFor("document.querySelector('[data-testid=\"cbt-sync-issues-list\"]')", 5000);
    const issuesText = await cdp.evaluate("document.querySelector('[data-testid=\"cbt-sync-issues-list\"]').innerText");
    console.log(`[ISSUES LIST]:\n${issuesText}`);
    assert.ok(issuesText.includes('Galileo Galilei'), 'Issues list must display Galileo Galilei');
    assert.ok(issuesText.includes('AMBIGUOUS_ENROLLMENT'), 'Issue status must be AMBIGUOUS_ENROLLMENT');
    console.log('✓ Verified: Galileo Galilei displayed under reconciliation issues with AMBIGUOUS_ENROLLMENT');
    await takeScreenshot('03_teacher_sync_result_with_issues');

    // Navigate to Gradebook Matrix (/dashboard/teacher-assignments)
    await openGradebookModal();
    await takeScreenshot('04_teacher_gradebook_matrix_scores');

    // Inspect matrix rows and inputs
    const matrixStudents = await cdp.evaluate(`
      Array.from(document.querySelectorAll('#teacher-gradebook-modal-backdrop table tbody tr')).map(r => {
        const nameCell = r.querySelector('td:first-child');
        const nameText = nameCell ? nameCell.innerText.trim() : '';
        const scoreInput = r.querySelector('input[type="number"]');
        const scoreVal = scoreInput ? scoreInput.value : '';
        const provBadge = r.querySelector('span[id^="cell-prov-"]');
        const provenance = provBadge ? provBadge.innerText.trim() : '';
        const cells = Array.from(r.querySelectorAll('td')).map(c => c.innerText.trim());
        return {
          name: nameText,
          score: scoreVal,
          provenance: provenance,
          summary: cells.join(' | ')
        };
      });
    `);
    console.log('[GRADEBOOK MATRIX STUDENTS]:', JSON.stringify(matrixStudents, null, 2));

    // Verify Isaac Newton has 20.00 / CBT / 100.00% / A
    const isaac = matrixStudents.find((s) => s.name.includes('Newton'));
    assert.ok(isaac, 'Isaac Newton must appear in Gold Arm matrix');
    assert.strictEqual(Number(isaac.score), 20, 'Isaac Newton input score must be 20');
    assert.strictEqual(isaac.provenance, 'CBT', 'Isaac Newton provenance badge must be CBT');
    assert.ok(isaac.summary.includes('100.00') && isaac.summary.includes('A'), 'Isaac Newton must have total 100.00 and grade A');
    console.log('✓ Verified: Isaac Newton ingested with score 20.00, provenance CBT, total 100.00% Grade A');

    // Verify Marie Curie manual override 18.00 preserved / CBT (Edited)
    const marie = matrixStudents.find((s) => s.name.includes('Curie'));
    assert.ok(marie, 'Marie Curie must appear in Gold Arm matrix');
    assert.strictEqual(Number(marie.score), 18, 'Marie Curie manual override 18.00 must be preserved');
    assert.strictEqual(marie.provenance, 'CBT (Edited)', 'Marie Curie provenance badge must be CBT (Edited)');
    console.log('✓ Verified: Marie Curie manual override 18.00 preserved with CBT (Edited) badge (not overwritten by CBT attempt 10.00)');

    // Verify Albert Einstein is present with empty/null score
    const albert = matrixStudents.find((s) => s.name.includes('Einstein'));
    assert.ok(albert, 'Albert Einstein must appear in Gold Arm matrix');
    assert.strictEqual(albert.score, '', 'Albert Einstein score must remain empty/unentered');
    console.log('✓ Verified: Albert Einstein remains unattempted with empty score');

    // Verify Galileo Galilei (ambiguous historical enrollment) has NO score written (empty)
    const galileo = matrixStudents.find((s) => s.name.includes('Galilei'));
    assert.ok(galileo, 'Galileo Galilei appears on active roster');
    assert.strictEqual(galileo.score, '', 'Galileo Galilei score must remain empty (CBT sync refused to write score without guessing)');
    console.log('✓ Verified: Galileo Galilei has 0 scores written in Gradebook matrix (ambiguous enrollment safely guarded)');

    // Check database audit record after Teacher sync
    const teacherAuditLogs = await prisma.scoreAuditLog.findMany({
      where: { tenantId: ids.tenantId },
      include: { student: true },
    });
    console.log(`\n[DATABASE AUDIT CHECK]: ${teacherAuditLogs.length} log(s) found`);
    assert.strictEqual(teacherAuditLogs.length, 1, 'Exactly 1 audit log expected after Teacher sync');
    const tLog = teacherAuditLogs[0];
    assert.strictEqual(tLog.student.firstName, 'Isaac', 'Audit log must belong to Isaac Newton');
    assert.strictEqual(tLog.actorRole, 'TEACHER', 'Actor role must be TEACHER');
    assert.strictEqual(tLog.previousScore, null, 'Previous score must be null (distinguished from 0.00!)');
    assert.strictEqual(Number(tLog.newScore), 20, 'New score must be 20.00');
    console.log(`✓ Verified teacher audit log: previousScore = null, newScore = 20.00, actorRole = TEACHER, student = Isaac Newton`);

    // =========================================================================
    // 2. ADMINISTRATOR BROWSER WALKTHROUGH (TC-BRW-G6-B(2))
    // =========================================================================
    console.log('\n===============================================================');
    console.log('--- 2. ADMINISTRATOR BROWSER WALKTHROUGH (TC-BRW-G6-B(2)) ---');
    console.log('===============================================================');

    console.log('Clearing session and switching to Admin...');
    await cdp.evaluate(`
      sessionStorage.clear();
      localStorage.clear();
    `);
    await loginAs('sync.admin@schoolos.test', 'Password123!');

    // Navigate to CBT Exams page
    console.log('Navigating to /dashboard/cbt/exams...');
    await cdp.send('Page.navigate', { url: 'http://localhost:3002/dashboard/cbt/exams' });
    await cdp.waitFor("document.body.innerText.includes('E2E SYNCHRONIZATION VERIFICATION EXAM')", 15000);
    await new Promise((r) => setTimeout(r, 2000));

    // Select the exam
    await clickExamCard();

    // Open sync modal as Admin
    await openSyncModal();

    // Verify Admin override checkbox is PRESENT
    const adminCheckbox = await cdp.evaluate("!!document.querySelector('#overwrite-overrides-checkbox')");
    assert.strictEqual(adminCheckbox, true, 'Administrative overwrite checkbox must be present for Admin');
    console.log('✓ Verified boundary: Administrative overwrite checkbox is available for Administrator');

    // Enable override
    console.log('Enabling overwrite checkbox...');
    await cdp.evaluate("document.querySelector('#overwrite-overrides-checkbox').click()");
    await cdp.waitFor("document.querySelector('#override-reason-textarea')", 5000);

    // Fill justification (< 5 chars initially)
    console.log('Testing validation boundary: justification < 5 characters...');
    await cdp.evaluate(`
      (() => {
        const ta = document.querySelector('#override-reason-textarea');
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
        setter.call(ta, 'Rec');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        ta.dispatchEvent(new Event('change', { bubbles: true }));
      })()
    `);
    const btnDisabled = await cdp.evaluate("document.querySelector('#confirm-sync-btn').disabled");
    assert.strictEqual(btnDisabled, true, 'Confirm button must be disabled when justification < 5 chars');
    console.log('✓ Verified: Submit button is strictly disabled when justification < 5 characters');

    // Fill valid justification (>= 5 chars)
    const validReason = 'Administrative committee recount and score reconciliation';
    console.log(`Entering valid justification: "${validReason}"...`);
    await cdp.evaluate(`
      (() => {
        const ta = document.querySelector('#override-reason-textarea');
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
        setter.call(ta, '${validReason}');
        ta.dispatchEvent(new Event('input', { bubbles: true }));
        ta.dispatchEvent(new Event('change', { bubbles: true }));
      })()
    `);
    const btnEnabled = await cdp.evaluate("!document.querySelector('#confirm-sync-btn').disabled");
    assert.strictEqual(btnEnabled, true, 'Confirm button must be enabled when justification >= 5 chars');
    console.log('✓ Verified: Submit button is reactively enabled with valid justification');
    await takeScreenshot('05_admin_sync_modal_with_justification');

    // Confirm administrative synchronization
    await confirmSync();

    // Extract updated banner text
    const adminBannerText = await cdp.evaluate("document.querySelector('[data-testid=\"cbt-sync-result-banner\"]').innerText");
    console.log(`[UPDATED BANNER TEXT]:\n${adminBannerText}`);
    assert.ok(adminBannerText.includes('Synced: 2'), 'Banner must report Synced: 2');
    assert.ok(adminBannerText.includes('Overrides Preserved: 0'), 'Banner must report Overrides Preserved: 0');
    assert.ok(adminBannerText.includes('Unattempted: 1'), 'Banner must report Unattempted: 1');
    assert.ok(adminBannerText.includes('Total Candidates: 4'), 'Banner must report Total Candidates: 4');
    console.log('✓ Verified banner: 2 Synced, 0 Overrides Preserved, 1 Unattempted, 4 Total');
    await takeScreenshot('06_admin_sync_completed_banner');

    // Verify Gradebook Matrix after Admin sync
    await openGradebookModal();
    await takeScreenshot('07_admin_gradebook_matrix_recalculated');

    const updatedStudents = await cdp.evaluate(`
      Array.from(document.querySelectorAll('#teacher-gradebook-modal-backdrop table tbody tr')).map(r => {
        const nameCell = r.querySelector('td:first-child');
        const nameText = nameCell ? nameCell.innerText.trim() : '';
        const scoreInput = r.querySelector('input[type="number"]');
        const scoreVal = scoreInput ? scoreInput.value : '';
        const provBadge = r.querySelector('span[id^="cell-prov-"]');
        const provenance = provBadge ? provBadge.innerText.trim() : '';
        const cells = Array.from(r.querySelectorAll('td')).map(c => c.innerText.trim());
        return {
          name: nameText,
          score: scoreVal,
          provenance: provenance,
          summary: cells.join(' | ')
        };
      });
    `);
    console.log('[UPDATED GRADEBOOK MATRIX STUDENTS]:', JSON.stringify(updatedStudents, null, 2));

    // Verify Marie Curie is now 10.00 / CBT / 50.00% / C
    const updatedMarie = updatedStudents.find((s) => s.name.includes('Curie'));
    assert.ok(updatedMarie, 'Marie Curie must appear in updated matrix');
    assert.strictEqual(Number(updatedMarie.score), 10, 'Marie Curie score must be updated to 10.00');
    assert.strictEqual(updatedMarie.provenance, 'CBT', 'Marie Curie provenance badge must be reset to CBT');
    assert.ok(updatedMarie.summary.includes('50.00') && updatedMarie.summary.includes('C'), 'Marie Curie total must be 50.00 and grade C');
    console.log('✓ Verified: Marie Curie successfully reset to 10.00, provenance CBT, recalculated to 50.00% Grade C');

    // Verify audit logs in database
    const allAuditLogs = await prisma.scoreAuditLog.findMany({
      where: { tenantId: ids.tenantId },
      include: { student: true },
      orderBy: { createdAt: 'asc' },
    });
    console.log(`\n[DATABASE AUDIT LOGS (${allAuditLogs.length})]:`);
    for (const a of allAuditLogs) {
      console.log(`  - Student: ${a.student.firstName} ${a.student.lastName} | Role: ${a.actorRole} | Prev: ${a.previousScore} | New: ${a.newScore} | Reason: ${a.reason}`);
    }
    assert.strictEqual(allAuditLogs.length, 2, 'Exactly 2 audit logs expected');

    const adminLog = allAuditLogs[1];
    assert.strictEqual(adminLog.student.firstName, 'Marie', 'Second log must belong to Marie Curie');
    assert.strictEqual(adminLog.actorRole, 'SCHOOL_ADMIN', 'Actor role must be SCHOOL_ADMIN');
    assert.strictEqual(Number(adminLog.previousScore), 18, 'Previous score must be 18.00');
    assert.strictEqual(Number(adminLog.newScore), 10, 'New score must be 10.00');
    assert.ok(adminLog.reason.includes(validReason), 'Reason must include the entered justification');
    console.log('✓ Verified admin audit log: previousScore = 18.00, newScore = 10.00, actorRole = SCHOOL_ADMIN, reason verified');

    console.log('\n=== BOTH BROWSER ACCEPTANCE CHECKS PASSED WITH FULL EVIDENCE ===\n');
  } finally {
    try { await cdp.close(); } catch (_) {}
    try { chromeProc.kill(); } catch (_) {}
    try { await prisma.$disconnect(); } catch (_) {}
  }
}

main().catch((err) => {
  console.error('FATAL BROWSER ACCEPTANCE ERROR:', err);
  process.exit(1);
});
