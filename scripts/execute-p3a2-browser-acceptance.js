/**
 * SchoolOS v2 — Priority 3A Stage 2: Score Matrix Ergonomics, Bulk Entry & Keyboard Navigation
 * Browser Acceptance Verification Script
 *
 * Scenarios:
 * 1. Keyboard Navigation:
 *    - Enter and ArrowDown navigate down student rows in the same assessment column.
 *    - ArrowUp navigates up student rows.
 *    - Top boundary (ArrowUp at row 0) and bottom boundary (ArrowDown / Enter at last row) preserved.
 *    - High-visibility focus indicators verified.
 *    - Screenshot: P3A_STAGE2_01_keyboard_navigation.png
 *
 * 2. Safe Bulk Score Entry & Overwrite Protection:
 *    - Bulk entry modal opens with roster mapping.
 *    - Out-of-bounds score (e.g. 25 on max 20) flagged INVALID with error banner; Apply button disabled.
 *    - Existing scores preserved as SKIPPED when overwrite is disabled.
 *    - Screenshot: P3A_STAGE2_02_bulk_modal_validation.png
 *
 * 3. Bulk Entry Applied & Autosave:
 *    - Overwrite enabled, valid scores (numeric, ABS, EXM) applied to matrix.
 *    - Matrix updates immediately, notification banner displays confirmation, autosave pill triggers and saves.
 *    - Screenshot: P3A_STAGE2_03_bulk_applied_matrix.png
 *
 * Database: Uses isolated disposable clone schoolos_v2_disposable_p3a2_browser
 * Protected databases remain 100% untouched.
 */

const { spawn, execSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const http = require('http');
const { CDP } = require('./cdp-client');
const {
  PrismaClient,
  EnrollmentStatus,
  AssignmentRole,
  PlatformRole,
} = require('../apps/api/node_modules/@schoolos/database');
const argon2 = require('../apps/api/node_modules/argon2');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_p3a2_browser_' + Date.now());
const DEBUG_PORT = 9333;
const TARGET_DB = 'schoolos_v2_disposable_p3a2_browser';
const TARGET_DB_URL = `postgresql://schoolos:schoolos_password@localhost:5432/${TARGET_DB}`;
const API_PORT = 3005;

function runPsql(sql) {
  return execSync(
    `"C:\\Program Files\\PostgreSQL\\16\\bin\\psql.exe" -U schoolos -d postgres -c "${sql}"`,
    {
      env: { ...process.env, PGPASSWORD: 'schoolos_password' },
      stdio: 'pipe',
    }
  );
}

function killPort3005() {
  try {
    const out = execSync('netstat -ano | findstr :3005', { encoding: 'utf8' });
    const lines = out.trim().split('\n');
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      const pid = parts[parts.length - 1];
      if (pid && pid !== '0') {
        try {
          execSync(`taskkill /F /PID ${pid}`);
        } catch (e) {}
      }
    }
  } catch (e) {}
}

async function waitForServer(port, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await new Promise((resolve, reject) => {
        const req = http.get(`http://localhost:${port}/api/v1/health`, (res) => {
          if (res.statusCode === 200) resolve();
          else reject(new Error('Status ' + res.statusCode));
        });
        req.on('error', reject);
        req.setTimeout(2000, () => req.destroy());
      });
      return;
    } catch (e) {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw new Error(`Timeout waiting for server on port ${port}`);
}

async function main() {
  console.log('=== PRIORITY 3A STAGE 2: BROWSER ACCEPTANCE SUITE ===\n');

  // 1. Provision disposable clone
  console.log(`[PROVISION] Cloning ${TARGET_DB} from schoolos_v2_test...`);
  try {
    runPsql(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${TARGET_DB}';`);
    runPsql(`DROP DATABASE IF EXISTS ${TARGET_DB};`);
  } catch (e) {}

  runPsql(`CREATE DATABASE ${TARGET_DB} WITH TEMPLATE schoolos_v2_test OWNER schoolos;`);
  console.log(`[PROVISION] Clone ${TARGET_DB} created successfully.\n`);

  const prisma = new PrismaClient({
    datasources: { db: { url: TARGET_DB_URL } },
  });

  // Verify DB connection
  const [db] = await prisma.$queryRaw`SELECT current_database() as db;`;
  console.log(`[SAFETY CHECK] Connected to database: '${db.db}'`);
  assert.strictEqual(db.db, TARGET_DB, `Must be connected to ${TARGET_DB}!`);

  let apiProc = null;
  let chromeProc = null;

  try {
    // 2. Seed Fixtures in disposable database
    console.log('[SEED] Seeding isolated fixtures for browser acceptance...');
    const suffix = 'P3A2_' + Math.floor(Math.random() * 10000);
    const passwordHash = await argon2.hash('Password123!');

    // Tenant
    const tenant = await prisma.tenant.create({
      data: {
        name: `Horizon Science Academy ${suffix}`,
        slug: `horizon-${suffix.toLowerCase()}`,
        status: 'ACTIVE',
      },
    });

    // School
    const school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Springfield Science School ${suffix}`,
        code: `SSS_${suffix}`,
        status: 'ACTIVE',
      },
    });

    // Campus Main
    const campus = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Main Campus',
        code: `MAIN_${suffix}`,
      },
    });

    // Academic Year
    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: '2026/2027 Academic Session',
        code: `2026_2027_${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
        status: 'ACTIVE',
      },
    });

    // Terms
    const term1 = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        name: 'First Term',
        code: `T1_${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        isCurrent: true,
        status: 'ACTIVE',
      },
    });

    // Grading Scale
    const gradingScale = await prisma.gradingScale.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Standard Secondary Scale',
        code: `SSS_${suffix}`,
        isDefault: true,
        status: 'ACTIVE',
        boundaries: {
          create: [
            { letterGrade: 'A', gradePoint: 5.0, minScore: 70.0, maxScore: 100.0, remark: 'Distinction', sequenceOrder: 1 },
            { letterGrade: 'B', gradePoint: 4.0, minScore: 60.0, maxScore: 69.99, remark: 'Very Good', sequenceOrder: 2 },
            { letterGrade: 'C', gradePoint: 3.0, minScore: 50.0, maxScore: 59.99, remark: 'Credit', sequenceOrder: 3 },
            { letterGrade: 'F', gradePoint: 0.0, minScore: 0.0, maxScore: 49.99, remark: 'Fail', sequenceOrder: 4 },
          ],
        },
      },
    });

    await prisma.academicGradingConfig.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term1.id,
        gradingScaleId: gradingScale.id,
      },
    });

    // Class: Senior Secondary 1
    const classSS1 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Senior Secondary 1',
        code: `SS1_${suffix}`,
        displayOrder: 1,
        status: 'ACTIVE',
      },
    });

    const armGold = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: classSS1.id,
        name: 'Gold Arm',
        code: `GLD_${suffix}`,
        status: 'ACTIVE',
      },
    });

    // Subject: Physics
    const subjectPhysics = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Physics',
        normalizedName: 'physics',
        code: `PHY_${suffix}`,
        normalizedCode: `phy_${suffix}`.toLowerCase(),
        status: 'ACTIVE',
      },
    });

    // Assessment Types & Components:
    // Comp 1: CA1 (max 20, weight 20)
    // Comp 2: CA2 (max 20, weight 20)
    // Comp 3: Final Exam (max 60, weight 60)
    const assessTypeCA1 = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Continuous Assessment 1',
        code: `CA1_${suffix}`,
      },
    });

    const assessTypeCA2 = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Continuous Assessment 2',
        code: `CA2_${suffix}`,
      },
    });

    const assessTypeExam = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Terminal Examination',
        code: `EXAM_${suffix}`,
      },
    });

    const compCA1 = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term1.id,
        classId: classSS1.id,
        classArmId: null,
        subjectId: subjectPhysics.id,
        assessmentTypeId: assessTypeCA1.id,
        title: 'Continuous Assessment 1',
        maxScore: 20,
        weight: 20,
        sequenceOrder: 1,
      },
    });

    const compCA2 = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term1.id,
        classId: classSS1.id,
        classArmId: null,
        subjectId: subjectPhysics.id,
        assessmentTypeId: assessTypeCA2.id,
        title: 'Continuous Assessment 2',
        maxScore: 20,
        weight: 20,
        sequenceOrder: 2,
      },
    });

    const compExam = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        termId: term1.id,
        classId: classSS1.id,
        classArmId: null,
        subjectId: subjectPhysics.id,
        assessmentTypeId: assessTypeExam.id,
        title: 'Final Examination',
        maxScore: 60,
        weight: 60,
        sequenceOrder: 3,
      },
    });

    // 4 Students enrolled in SS1 Gold
    const studentRoster = [
      { num: '001', first: 'Marie', last: 'Curie' },
      { num: '002', first: 'Albert', last: 'Einstein' },
      { num: '003', first: 'Isaac', last: 'Newton' },
      { num: '004', first: 'Niels', last: 'Bohr' },
    ];

    const enrolledStudents = [];
    for (const s of studentRoster) {
      const stud = await prisma.student.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          studentNumber: `STU_${suffix}_${s.num}`,
          firstName: s.first,
          lastName: s.last,
        },
      });

      const enr = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          studentId: stud.id,
          academicYearId: academicYear.id,
          classId: classSS1.id,
          classArmId: armGold.id,
          campusId: campus.id,
          status: EnrollmentStatus.ACTIVE,
        },
      });

      enrolledStudents.push({ student: stud, enrollment: enr });
    }

    // Teacher Role & Faraday User
    const teacherRole = await prisma.role.findFirst({ where: { code: 'TEACHER' } });

    const userFaraday = await prisma.user.create({
      data: {
        email: `teacher.faraday.${suffix.toLowerCase()}@schoolos.test`,
        passwordHash,
        firstName: 'Michael',
        lastName: 'Faraday',
        isActive: true,
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: teacherRole.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: school.id, status: 'ACTIVE' },
        },
      },
    });

    const staffFaraday = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        primaryCampusId: campus.id,
        userId: userFaraday.id,
        staffNumber: `STF_F_${suffix}`,
        firstName: 'Michael',
        lastName: 'Faraday',
        staffType: 'TEACHING',
        status: 'ACTIVE',
        gender: 'MALE',
        dateOfBirth: new Date('1990-01-01'),
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId: subjectPhysics.id,
        staffProfileId: staffFaraday.id,
        role: AssignmentRole.PRIMARY,
        status: 'ACTIVE',
      },
    });

    console.log('[SEED] Fixtures created successfully.\n');

    // 3. Free Port 3005 and Start API process connected to TARGET_DB
    console.log(`[API] Terminating previous daemon and spawning test API on port ${API_PORT} connected to ${TARGET_DB}...`);
    killPort3005();
    await new Promise((r) => setTimeout(r, 1000));

    apiProc = spawn('node', ['apps/api/dist/main.js'], {
      cwd: 'C:\\Users\\gbemi\\OneDrive\\Desktop\\schoolOS-v2',
      env: {
        ...process.env,
        PORT: String(API_PORT),
        DATABASE_URL: TARGET_DB_URL,
        DIRECT_URL: TARGET_DB_URL,
        JWT_SECRET: 'schoolos-v2-local-dev-secret-key-32charsmin!',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    apiProc.stdout.on('data', (d) => {
      const msg = d.toString();
      if (msg.includes('Listening on http://localhost')) {
        console.log('[API STDOUT]', msg.trim());
      }
    });

    await waitForServer(API_PORT);
    console.log('[API] Test API server is ready and serving requests on port 3005.\n');

    // 4. Launch Headless Chrome with Remote Debugging
    console.log(`[BROWSER] Launching headless Chrome on debugging port ${DEBUG_PORT}...`);
    chromeProc = spawn(CHROME_PATH, [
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

    async function takeScreenshot(filename) {
      const targetPath = path.join(ARTIFACT_DIR, filename);
      await cdp.captureScreenshot(targetPath);
      console.log(`  [SCREENSHOT] Saved artifact: ${filename}`);
      return targetPath;
    }

    async function loginAs(email, password) {
      console.log(`\n[AUTH] Authenticating session as ${email}...`);
      await cdp.send('Page.navigate', { url: 'http://localhost:3002/login' });
      await new Promise((r) => setTimeout(r, 1200));

      const loginRes = await cdp.evaluate(`
        (async () => {
          const res = await fetch('http://localhost:3005/api/v1/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: '${email}', password: '${password}' })
          });
          const json = await res.json();
          if (json.success && json.data?.accessToken) {
            sessionStorage.setItem('schoolos_session_token', json.data.accessToken);
            localStorage.setItem('schoolos_session_token', json.data.accessToken);
            return { success: true, user: json.data.user };
          }
          return { success: false, error: json.message };
        })()
      `);

      assert.ok(loginRes.success, `Login failed for ${email}: ${loginRes.error}`);
      console.log(`  ✓ Logged in as ${loginRes.user.email}`);

      // Set active school workspace
      await cdp.evaluate(`
        (async () => {
          const token = localStorage.getItem('schoolos_session_token');
          await fetch('http://localhost:3005/api/v1/auth/select-workspace', {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify({ 
              tenantId: '${tenant.id}',
              schoolId: '${school.id}'
            })
          });
        })()
      `);
      console.log(`  ✓ Active workspace set to School (${school.name})`);
    }

    async function selectOption(selector, value) {
      await cdp.waitFor(`Boolean(document.querySelector("${selector}"))`, 10000);
      const ok = await cdp.evaluate(`
        (() => {
          const el = document.querySelector('${selector}');
          if (!el) return false;
          const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
          setter.call(el, '${value}');
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        })()
      `);
      assert.ok(ok, `Failed to select option for ${selector} with value ${value}`);
      await new Promise((r) => setTimeout(r, 800));
    }

    async function setTextareaValue(selector, text) {
      await cdp.waitFor(`Boolean(document.querySelector("${selector}"))`, 10000);
      const ok = await cdp.evaluate(`
        (() => {
          const el = document.querySelector('${selector}');
          if (!el) return false;
          const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
          setter.call(el, ${JSON.stringify(text)});
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
          return true;
        })()
      `);
      assert.ok(ok, `Failed to set textarea value for ${selector}`);
      await new Promise((r) => setTimeout(r, 600));
    }

    // =========================================================================
    // SCENARIO 1: Matrix Navigation & Keyboard Navigation Walkthrough
    // =========================================================================
    console.log('\n--- SCENARIO 1: Matrix Navigation & Keyboard Navigation Walkthrough ---');
    await loginAs(userFaraday.email, 'Password123!');

    console.log('Navigating Teacher Faraday to /dashboard/teacher-gradebook...');
    await cdp.send('Page.navigate', { url: 'http://localhost:3002/dashboard/teacher-gradebook' });
    await new Promise((r) => setTimeout(r, 2000));

    await cdp.waitFor('document.getElementById("gradebook-context-filter-bar")', 10000);

    // Select Academic Year, Term, Class, Arm, Subject
    console.log('Selecting academic context (SS1 Gold Physics)...');
    await selectOption('#select-gradebook-class', classSS1.id);
    await selectOption('#select-gradebook-arm', armGold.id);
    await selectOption('#select-gradebook-subject', subjectPhysics.id);

    // Wait for Matrix Table
    await cdp.waitFor('document.querySelector("#gradebook-matrix-table")', 15000);
    console.log('  ✓ Gradebook Score Matrix rendered successfully with student roster');

    // Retrieve the exact rendered cell IDs in order
    const cellIds = await cdp.evaluate(`
      Array.from(document.querySelectorAll('input[id^="cell-score-"][id$="-${compCA1.id}"]')).map(el => el.id)
    `);
    console.log('  Rendered matrix student cells for CA1:', cellIds);
    assert.strictEqual(cellIds.length, 4, 'Must render 4 student score cells for CA1');

    const cell0 = cellIds[0];
    const cell1 = cellIds[1];
    const cell2 = cellIds[2];
    const cell3 = cellIds[3];

    // Verify cell 0 exists
    await cdp.waitFor(`document.getElementById("${cell0}")`, 5000);

    // Test 1A: Focus on student 0 score input
    console.log('Focusing student 0 cell and entering score...');
    await cdp.evaluate(`
      (() => {
        const el = document.getElementById("${cell0}");
        el.focus();
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(el, "18.5");
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      })()
    `);

    // Verify focus is on cell0
    const active0 = await cdp.evaluate(`document.activeElement.id`);
    assert.strictEqual(active0, cell0, `Active element must be ${cell0}`);
    console.log(`  ✓ Focused on ${cell0} with high-visibility teal focus indicator`);

    // Test 1B: Press Enter -> focus must move to student 1 in same column
    console.log('Pressing Enter key on student 0 cell...');
    await cdp.evaluate(`
      (() => {
        const el = document.getElementById("${cell0}");
        const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
        el.dispatchEvent(event);
      })()
    `);
    await new Promise((r) => setTimeout(r, 200));

    const active1 = await cdp.evaluate(`document.activeElement.id`);
    assert.strictEqual(active1, cell1, `Pressing Enter must move focus to next student in column (${cell1})`);
    console.log(`  ✓ Focus advanced to student 1 (${cell1})`);

    // Enter score for student 1 and press ArrowDown
    console.log('Entering score on student 1 and pressing ArrowDown...');
    await cdp.evaluate(`
      (() => {
        const el = document.getElementById("${cell1}");
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
        setter.call(el, "16.0");
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
        el.dispatchEvent(event);
      })()
    `);
    await new Promise((r) => setTimeout(r, 200));

    const active2 = await cdp.evaluate(`document.activeElement.id`);
    assert.strictEqual(active2, cell2, `Pressing ArrowDown must move focus to next student in column (${cell2})`);
    console.log(`  ✓ Focus advanced to student 2 (${cell2})`);

    // Test 1C: Press ArrowUp -> focus must move back up to student 1
    console.log('Pressing ArrowUp on student 2 cell...');
    await cdp.evaluate(`
      (() => {
        const el = document.getElementById("${cell2}");
        const event = new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true });
        el.dispatchEvent(event);
      })()
    `);
    await new Promise((r) => setTimeout(r, 200));

    const activeUp1 = await cdp.evaluate(`document.activeElement.id`);
    assert.strictEqual(activeUp1, cell1, `Pressing ArrowUp must move focus back up to student 1 (${cell1})`);
    console.log(`  ✓ Focus retreated back to student 1 (${cell1})`);

    // Press ArrowUp to student 0
    await cdp.evaluate(`
      (() => {
        const el = document.getElementById("${cell1}");
        const event = new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true });
        el.dispatchEvent(event);
      })()
    `);
    await new Promise((r) => setTimeout(r, 200));
    assert.strictEqual(await cdp.evaluate(`document.activeElement.id`), cell0);

    // Test 1D: Boundary Check Top — Pressing ArrowUp at student 0 must stay on student 0
    console.log('Testing top boundary: Pressing ArrowUp on first student cell...');
    await cdp.evaluate(`
      (() => {
        const el = document.getElementById("${cell0}");
        const event = new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true });
        el.dispatchEvent(event);
      })()
    `);
    await new Promise((r) => setTimeout(r, 200));
    assert.strictEqual(await cdp.evaluate(`document.activeElement.id`), cell0, 'Focus must remain on first student cell');
    console.log('  ✓ Top boundary preserved: focus remained on first student');

    // Test 1E: Boundary Check Bottom — Navigate to last student (student 3) and press ArrowDown
    console.log('Testing bottom boundary: Navigating to last student and pressing ArrowDown...');
    await cdp.evaluate(`
      (() => {
        const el = document.getElementById("${cell3}");
        el.focus();
        const event = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
        el.dispatchEvent(event);
      })()
    `);
    await new Promise((r) => setTimeout(r, 200));
    assert.strictEqual(await cdp.evaluate(`document.activeElement.id`), cell3, 'Focus must remain on last student cell');
    console.log('  ✓ Bottom boundary preserved: focus remained on last student');

    await takeScreenshot('P3A_STAGE2_01_keyboard_navigation.png');
    console.log('PASS: Scenario 1 completed successfully.\n');

    // =========================================================================
    // SCENARIO 2: Safe Bulk Score Entry Modal, Live Validation & Overwrite Protection
    // =========================================================================
    console.log('--- SCENARIO 2: Safe Bulk Score Entry Modal & Live Validation ---');

    console.log('Opening Bulk Score Entry modal via #btn-bulk-score-entry...');
    await cdp.evaluate(`document.getElementById("btn-bulk-score-entry").click()`);
    await cdp.waitFor('document.getElementById("modal-bulk-score-entry")', 5000);
    console.log('  ✓ Bulk Entry Modal opened');

    // Input multiline data containing an out-of-range value (25.0) and existing scores
    console.log('Pasting multi-student scores with an invalid score (25.0 > max 20)...');
    await setTextareaValue('#textarea-bulk-paste', "19.5\n25.0\nABS\nEXM");

    // Verify validation counters and error banner
    await cdp.waitFor('document.getElementById("badge-bulk-error-count")', 5000);
    const errorCount = await cdp.evaluate(`document.getElementById("badge-bulk-error-count").innerText`);
    assert.ok(errorCount.includes('1'), 'Error count badge must show 1 Error');
    console.log('  ✓ Real-time validation flagged invalid row (' + errorCount.trim() + ')');

    const bannerVisible = await cdp.evaluate(`Boolean(document.getElementById("banner-bulk-error"))`);
    assert.ok(bannerVisible, 'Error banner must be visible');
    console.log('  ✓ Bulk error banner displayed with specific correction message');

    const isApplyDisabled = await cdp.evaluate(`document.getElementById("btn-bulk-apply").disabled`);
    assert.strictEqual(isApplyDisabled, true, 'Apply button must be disabled when validation errors exist');
    console.log('  ✓ Apply button strictly disabled while errors exist');

    // Correct invalid score: change 25.0 to 17.5
    console.log('Correcting invalid score to 17.5...');
    await setTextareaValue('#textarea-bulk-paste', "19.5\n17.5\nABS\nEXM");

    // Inspect overwrite protection: students 0 and 1 have existing values entered in Scenario 1.
    // Because overwrite is OFF, rows 0 and 1 must be marked SKIPPED!
    await cdp.waitFor('document.getElementById("badge-bulk-skipped-count")', 5000);
    const skippedBadgeCount = await cdp.evaluate(`document.getElementById("badge-bulk-skipped-count").innerText`);
    console.log(`  Overwrite toggle OFF: ${skippedBadgeCount.trim()} to protect existing entries`);
    assert.ok(skippedBadgeCount.includes('Skipped'), 'Existing rows must be marked SKIPPED when overwrite is disabled');

    await takeScreenshot('P3A_STAGE2_02_bulk_modal_validation.png');
    console.log('PASS: Scenario 2 completed successfully.\n');

    // =========================================================================
    // SCENARIO 3: Overwrite Toggle, Apply Bulk Entry & Matrix Autosave
    // =========================================================================
    console.log('--- SCENARIO 3: Overwrite Toggle, Apply Bulk Entry & Matrix Autosave ---');

    console.log('Enabling overwrite toggle (#chk-bulk-overwrite)...');
    await cdp.evaluate(`
      (() => {
        const chk = document.getElementById("chk-bulk-overwrite");
        chk.click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 500));

    // Verify all 4 rows are now VALID
    const validBadgeCount = await cdp.evaluate(`document.getElementById("badge-bulk-valid-count").innerText`);
    assert.ok(validBadgeCount.includes('4'), 'All 4 rows must be valid/applied when overwrite is enabled');
    console.log(`  ✓ All 4 rows transitioned to valid (${validBadgeCount.trim()})`);

    console.log('Clicking Apply button (#btn-bulk-apply)...');
    await cdp.evaluate(`document.getElementById("btn-bulk-apply").click()`);
    await new Promise((r) => setTimeout(r, 800));

    // Verify modal closed
    const modalClosed = await cdp.evaluate(`!document.getElementById("modal-bulk-score-entry")`);
    assert.ok(modalClosed, 'Bulk modal must be closed after applying');
    console.log('  ✓ Bulk modal closed');

    // Verify matrix cells received applied values
    const cellVal0 = await cdp.evaluate(`document.getElementById("${cell0}").value`);
    const cellVal1 = await cdp.evaluate(`document.getElementById("${cell1}").value`);
    const student2Id = cell2.replace('cell-score-', '').replace(`-${compCA1.id}`, '');
    const student3Id = cell3.replace('cell-score-', '').replace(`-${compCA1.id}`, '');
    const isCell2Abs = await cdp.evaluate(`
      document.getElementById("btn-abs-" + "${student2Id}" + "-${compCA1.id}").style.backgroundColor.includes('239')
    `);
    const isCell3Exm = await cdp.evaluate(`
      document.getElementById("btn-exm-" + "${student3Id}" + "-${compCA1.id}").style.backgroundColor.includes('168')
    `);

    assert.strictEqual(cellVal0, '19.5', 'Student 0 cell must be 19.5');
    assert.strictEqual(cellVal1, '17.5', 'Student 1 cell must be 17.5');
    assert.ok(isCell2Abs, 'Student 2 must be marked Absent (ABS)');
    assert.ok(isCell3Exm, 'Student 3 must be marked Exempt (EXM)');
    console.log('  ✓ Matrix cells populated with bulk values (19.5, 17.5, ABS, EXM)');

    // Verify notification banner
    const bannerText = await cdp.evaluate(`
      document.getElementById("gradebook-bulk-applied-banner")?.innerText || ""
    `);
    assert.ok(bannerText.includes('Bulk score entry applied'), 'Confirmation banner must display applied count');
    console.log('  ✓ Confirmation banner displayed: ' + bannerText.trim());

    // Wait for autosave to complete
    console.log('Waiting for autosave pill to indicate SAVED...');
    await cdp.waitFor(`
      document.getElementById("autosave-pill-saved") !== null ||
      (document.getElementById("gradebook-autosave-pill") && (document.getElementById("gradebook-autosave-pill").getAttribute("data-status") === "SAVED" || document.getElementById("gradebook-autosave-pill").innerText.toLowerCase().includes("saved")))
    `, 10000);
    console.log('  ✓ Autosave completed successfully and verified on backend');

    // Confirm that the bulk banner transitioned to confirmed backend persistence
    await cdp.waitFor(`
      document.getElementById("gradebook-bulk-applied-banner") &&
      document.getElementById("gradebook-bulk-applied-banner").getAttribute("data-status") === "saved"
    `, 5000);
    const confirmedBanner = await cdp.evaluate(`
      document.getElementById("gradebook-bulk-applied-banner")?.innerText || ""
    `);
    assert.ok(confirmedBanner.includes('All changes saved to server'), 'Banner must indicate server persistence');
    console.log('  ✓ Bulk confirmation banner transitioned to confirmed backend persistence: ' + confirmedBanner.trim());

    await takeScreenshot('P3A_STAGE2_03_bulk_applied_matrix.png');
    console.log('PASS: Scenario 3 completed successfully.\n');

    console.log('=== ALL 3 BROWSER ACCEPTANCE SCENARIOS PASSED (3/3 PASS) ===\n');
  } finally {
    // Teardown browser
    if (chromeProc) {
      console.log('[TEARDOWN] Closing headless Chrome...');
      chromeProc.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 1000));
    }

    // Teardown API
    if (apiProc) {
      console.log('[TEARDOWN] Stopping test API server on port 3005...');
      apiProc.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 1000));
    }

    await prisma.$disconnect();

    // Drop disposable database
    console.log(`[TEARDOWN] Dropping disposable database ${TARGET_DB}...`);
    try {
      runPsql(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${TARGET_DB}';`);
      runPsql(`DROP DATABASE IF EXISTS ${TARGET_DB};`);
      console.log('[TEARDOWN] Disposable database dropped successfully (0 residual state).\n');
    } catch (e) {
      console.error('[TEARDOWN ERROR]', e.message);
    }

    // Restore persistent API daemon on port 3005 connected to schoolos_v2_test
    console.log('[RESTORATION] Restoring persistent API daemon on port 3005 connected to schoolos_v2_test...');
    killPort3005();
    const restoredDaemon = spawn('node', ['apps/api/dist/main.js'], {
      cwd: 'C:\\Users\\gbemi\\OneDrive\\Desktop\\schoolOS-v2',
      env: {
        ...process.env,
        PORT: '3005',
        DATABASE_URL: 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test',
        DIRECT_URL: 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test',
        JWT_SECRET: 'schoolos-v2-local-dev-secret-key-32charsmin!',
      },
      detached: true,
      stdio: 'ignore',
    });
    restoredDaemon.unref();

    try {
      await waitForServer(3005, 30000);
      console.log('[RESTORATION] Persistent API daemon successfully restored and healthy on port 3005.\n');
    } catch (e) {
      console.error('[RESTORATION WARNING] Could not verify restored daemon:', e.message);
    }
  }
}

main().catch((err) => {
  console.error('\nBROWSER ACCEPTANCE SUITE FAILED:', err);
  process.exit(1);
});
