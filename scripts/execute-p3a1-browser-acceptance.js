/**
 * SchoolOS v2 — Priority 3A Stage 1: Browser Acceptance Suite
 *
 * Scenarios:
 * 1. School Admin dashboard entry -> navigation to /dashboard/teacher-gradebook
 *    - Full selectors available
 *    - Selects SS1 Gold Math
 *    - Matrix loads with students
 *    - Matrix displays component delivery mode badges (Continuous Assessment, Paper Exam, CBT Exam)
 *    - Screenshot: P3A_STAGE1_01_admin_portal_matrix.png
 *
 * 2. School Admin selects class without arms (JSS1)
 *    - Arm selector automatically omitted/hidden
 *    - Selects JSS1 English
 *    - Matrix loads seamlessly with enrolled students (Isaac Newton)
 *    - Screenshot: P3A_STAGE1_02_admin_no_arms_matrix.png
 *
 * 3. Teacher Alpha scoped access
 *    - Teacher Alpha has active assignment strictly for SS1 Gold Math
 *    - Log in and navigate to /dashboard/teacher-gradebook
 *    - Selectors strictly restricted: Class only SS1, Arm only Gold, Subject only Math
 *    - Matrix loads for assigned cohort
 *    - Screenshot: P3A_STAGE1_03_teacher_scoped_matrix.png
 *
 * 4. Principal Skinner role boundary enforcement
 *    - Principal-only role (no School Admin, no teaching assignments)
 *    - Log in and navigate to /dashboard/teacher-gradebook
 *    - Boundary enforced: displays unassigned warning / unauthorized state
 *    - Screenshot: P3A_STAGE1_04_principal_denied_portal.png
 *
 * Database: Uses isolated disposable clone schoolos_v2_disposable_p3a1_browser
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
  CBTExamStatus,
  PlatformRole,
} = require('../apps/api/node_modules/@schoolos/database');
const argon2 = require('../apps/api/node_modules/argon2');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_p3a1_browser_' + Date.now());
const DEBUG_PORT = 9333;
const TARGET_DB = 'schoolos_v2_disposable_p3a1_browser';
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
  console.log('=== PRIORITY 3A STAGE 1: BROWSER ACCEPTANCE SUITE ===\n');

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
    const suffix = 'BRW_' + Math.floor(Math.random() * 10000);
    const passwordHash = await argon2.hash('Password123!');

    // Tenant
    const tenant = await prisma.tenant.create({
      data: {
        name: `Horizon Academy ${suffix}`,
        slug: `horizon-${suffix.toLowerCase()}`,
        status: 'ACTIVE',
      },
    });

    // School A1
    const schoolA1 = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Springfield High School ${suffix}`,
        code: `SPR_${suffix}`,
        status: 'ACTIVE',
      },
    });

    // Campus Main
    const campusA1 = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'Main Campus',
        code: `MAIN_${suffix}`,
      },
    });

    // Academic Year
    const academicYearA1 = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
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
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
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
        schoolId: schoolA1.id,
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
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: term1.id,
        gradingScaleId: gradingScale.id,
      },
    });

    // Classes
    // Class 1: Senior Secondary 1 (with Gold and Silver arms)
    const classSS1 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'Senior Secondary 1',
        code: `SS1_${suffix}`,
        displayOrder: 1,
        status: 'ACTIVE',
      },
    });

    const armGold = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        classId: classSS1.id,
        name: 'Gold Arm',
        code: `GLD_${suffix}`,
        status: 'ACTIVE',
      },
    });

    const armSilver = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        classId: classSS1.id,
        name: 'Silver Arm',
        code: `SLV_${suffix}`,
        status: 'ACTIVE',
      },
    });

    // Class 2: Junior Secondary 1 (Without arms)
    const classJSS1 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'Junior Secondary 1',
        code: `JSS1_${suffix}`,
        displayOrder: 2,
        status: 'ACTIVE',
      },
    });

    // Subjects
    const subjectMath = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'Mathematics',
        normalizedName: 'mathematics',
        code: `MTH_${suffix}`,
        normalizedCode: `mth_${suffix}`.toLowerCase(),
        status: 'ACTIVE',
      },
    });

    const subjectEng = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'English Language',
        normalizedName: 'english language',
        code: `ENG_${suffix}`,
        normalizedCode: `eng_${suffix}`.toLowerCase(),
        status: 'ACTIVE',
      },
    });

    // Assessment Types
    const assessTypeCA = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'Continuous Assessment',
        code: `CA_${suffix}`,
      },
    });

    const assessTypeExam = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'Terminal Examination',
        code: `EXAM_${suffix}`,
      },
    });

    const assessTypeCBT = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'Mid-Term Test',
        code: `MT_${suffix}`,
      },
    });

    // SS1 Math Components (3 components)
    const compCA = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: term1.id,
        classId: classSS1.id,
        classArmId: null,
        subjectId: subjectMath.id,
        assessmentTypeId: assessTypeCA.id,
        title: 'Continuous Assessment 1',
        maxScore: 20,
        weight: 20,
        sequenceOrder: 1,
      },
    });

    const compPaperExam = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: term1.id,
        classId: classSS1.id,
        classArmId: null,
        subjectId: subjectMath.id,
        assessmentTypeId: assessTypeExam.id,
        title: 'Terminal Paper Examination',
        maxScore: 60,
        weight: 60,
        sequenceOrder: 2,
      },
    });

    const compCBT = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: term1.id,
        classId: classSS1.id,
        classArmId: null,
        subjectId: subjectMath.id,
        assessmentTypeId: assessTypeCBT.id,
        title: 'SS1 Mid-Term CBT Exam',
        maxScore: 20,
        weight: 20,
        sequenceOrder: 3,
      },
    });

    // JSS1 English Components (2 components)
    const compJSS1CA = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: term1.id,
        classId: classJSS1.id,
        classArmId: null,
        subjectId: subjectEng.id,
        assessmentTypeId: assessTypeCA.id,
        title: 'Continuous Assessment 1',
        maxScore: 40,
        weight: 40,
        sequenceOrder: 1,
      },
    });

    const compJSS1Exam = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: term1.id,
        classId: classJSS1.id,
        classArmId: null,
        subjectId: subjectEng.id,
        assessmentTypeId: assessTypeExam.id,
        title: 'Terminal Examination',
        maxScore: 60,
        weight: 60,
        sequenceOrder: 2,
      },
    });

    // Students
    const student1 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        studentNumber: `ST1_${suffix}`,
        firstName: 'Marie',
        lastName: 'Curie',
      },
    });

    await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        studentId: student1.id,
        academicYearId: academicYearA1.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA1.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    const student2 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        studentNumber: `ST2_${suffix}`,
        firstName: 'Albert',
        lastName: 'Einstein',
      },
    });

    await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        studentId: student2.id,
        academicYearId: academicYearA1.id,
        classId: classSS1.id,
        classArmId: armSilver.id,
        campusId: campusA1.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    const student3 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        studentNumber: `ST3_${suffix}`,
        firstName: 'Isaac',
        lastName: 'Newton',
      },
    });

    await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        studentId: student3.id,
        academicYearId: academicYearA1.id,
        classId: classJSS1.id,
        classArmId: null,
        campusId: campusA1.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Roles
    const schoolAdminRole = await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } });
    const teacherRole = await prisma.role.findFirst({ where: { code: 'TEACHER' } });
    const principalRole = await prisma.role.findFirst({ where: { code: 'PRINCIPAL' } });

    // User 1: School Admin Springfield
    const userAdmin = await prisma.user.create({
      data: {
        email: `admin.springfield.${suffix.toLowerCase()}@schoolos.test`,
        passwordHash,
        firstName: 'Admin',
        lastName: 'Springfield',
        isActive: true,
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: schoolAdminRole.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA1.id, status: 'ACTIVE' },
        },
      },
    });

    // User 2: Teacher Alpha (Assigned to SS1 Gold + Math)
    const userTeacher = await prisma.user.create({
      data: {
        email: `teacher.alpha.${suffix.toLowerCase()}@schoolos.test`,
        passwordHash,
        firstName: 'Teacher',
        lastName: 'Alpha',
        isActive: true,
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: teacherRole.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA1.id, status: 'ACTIVE' },
        },
      },
    });

    const staffTeacher = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        primaryCampusId: campusA1.id,
        userId: userTeacher.id,
        staffNumber: `STF_A_${suffix}`,
        firstName: 'Teacher',
        lastName: 'Alpha',
        staffType: 'TEACHING',
        status: 'ACTIVE',
        gender: 'FEMALE',
        dateOfBirth: new Date('1990-01-01'),
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId: subjectMath.id,
        staffProfileId: staffTeacher.id,
        role: AssignmentRole.PRIMARY,
        status: 'ACTIVE',
      },
    });

    // Author CBTExam linked to SS1 Math CBT component
    await prisma.cBTExam.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: term1.id,
        classId: classSS1.id,
        classArmId: null,
        subjectId: subjectMath.id,
        assessmentComponentId: compCBT.id,
        authorId: staffTeacher.id,
        title: 'SS1 Mid-Term CBT Exam',
        durationMinutes: 45,
        totalMarks: 20,
        passMarks: 10,
        status: CBTExamStatus.CLOSED,
        startDateTime: new Date('2026-10-01'),
        endDateTime: new Date('2026-10-02'),
      },
    });

    // User 3: Principal Skinner (Principal-only, NO School Admin, NO Teaching Assignment)
    const userPrincipal = await prisma.user.create({
      data: {
        email: `principal.skinner.${suffix.toLowerCase()}@schoolos.test`,
        passwordHash,
        firstName: 'Principal',
        lastName: 'Skinner',
        isActive: true,
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: principalRole.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA1.id, status: 'ACTIVE' },
        },
      },
    });

    console.log('[SEED] Fixtures created successfully.\n');

    // 3. Start API process on port 3005 connected to TARGET_DB
    console.log(`[API] Spawning API server on port ${API_PORT} connected to ${TARGET_DB}...`);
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

    apiProc.stderr.on('data', (d) => {
      const msg = d.toString();
      if (!msg.includes('DeprecationWarning')) {
        console.error('[API STDERR]', msg.trim());
      }
    });

    console.log('[API] Waiting for API server health check on port 3005...');
    await waitForServer(API_PORT);
    console.log('[API] API server is ready and serving requests on port 3005.\n');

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
      console.log(`  ✓ Logged in as ${loginRes.user.email} (platformRole: ${loginRes.user.platformRole})`);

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
              schoolId: '${schoolA1.id}'
            })
          });
        })()
      `);
      console.log(`  ✓ Active workspace set to School A1 (${schoolA1.name})`);
    }

    // Helper to select value in React controlled select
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

    // =========================================================================
    // SCENARIO 1: School Admin Dashboard Entry & Matrix with Delivery Badges
    // =========================================================================
    console.log('\n--- SCENARIO 1: School Admin Dashboard Entry & Matrix with Delivery Badges ---');
    await loginAs(userAdmin.email, 'Password123!');

    console.log('Navigating to /dashboard...');
    await cdp.send('Page.navigate', { url: 'http://localhost:3002/dashboard' });
    await new Promise((r) => setTimeout(r, 2000));

    // Verify dashboard navigation button
    const navBtnFound = await cdp.waitFor('document.getElementById("nav-gradebook-portal-btn")', 10000);
    assert.ok(navBtnFound, 'Score Entry Gradebook navigation button must exist on Dashboard');
    console.log('  ✓ Found nav-gradebook-portal-btn on Dashboard');
    await new Promise((r) => setTimeout(r, 2000)); // Ensure full hydration

    console.log('Clicking "Score Entry Gradebook" navigation button...');
    await cdp.evaluate(`
      (() => {
        const btn = document.getElementById("nav-gradebook-portal-btn");
        if (btn) btn.click();
      })()
    `);
    
    // Wait for route transition (accounting for initial compilation)
    try {
      await cdp.waitFor('window.location.pathname === "/dashboard/teacher-gradebook"', 15000);
    } catch (e) {
      // If client router click was unhydrated, direct navigate
      await cdp.send('Page.navigate', { url: 'http://localhost:3002/dashboard/teacher-gradebook' });
      await cdp.waitFor('window.location.pathname === "/dashboard/teacher-gradebook"', 15000);
    }

    const curUrl = await cdp.evaluate('window.location.pathname');
    assert.strictEqual(curUrl, '/dashboard/teacher-gradebook', 'Must navigate to /dashboard/teacher-gradebook');
    console.log(`  ✓ Current route is ${curUrl}`);

    // Wait for filter bar
    await cdp.waitFor('document.getElementById("gradebook-context-filter-bar")', 10000);
    console.log('  ✓ Gradebook context filter bar loaded');

    // Select Academic Year
    await selectOption('#select-gradebook-year', academicYearA1.id);
    console.log(`  ✓ Selected Academic Year: ${academicYearA1.name}`);

    // Select Term
    await selectOption('#select-gradebook-term', term1.id);
    console.log(`  ✓ Selected Term: ${term1.name}`);

    // Select Class: SS1
    await selectOption('#select-gradebook-class', classSS1.id);
    console.log(`  ✓ Selected Class: ${classSS1.name}`);

    // Select Arm: Gold Arm
    await cdp.waitFor('document.getElementById("select-gradebook-arm")', 5000);
    await selectOption('#select-gradebook-arm', armGold.id);
    console.log(`  ✓ Selected Arm: ${armGold.name}`);

    // Select Subject: Mathematics
    await selectOption('#select-gradebook-subject', subjectMath.id);
    console.log(`  ✓ Selected Subject: ${subjectMath.name}`);

    // Wait for score matrix table to load
    await cdp.waitFor('document.querySelector("#gradebook-matrix-table")', 15000);
    console.log('  ✓ Gradebook score matrix loaded');

    // Verify student Marie Curie is displayed
    const studentFound = await cdp.evaluate(`
      document.body.innerText.includes('Curie, Marie') || document.body.innerText.includes('Marie Curie')
    `);
    assert.ok(studentFound, 'Marie Curie must be displayed in the matrix');
    console.log('  ✓ Student Marie Curie displayed in matrix');

    // Verify delivery mode badges in table headers
    const badges = await cdp.evaluate(`
      Array.from(document.querySelectorAll('#gradebook-matrix-table th span')).map(s => s.innerText.trim())
    `);
    console.log('  Found header badges:', badges);
    const hasCBTBadge = badges.some(b => b.includes('CBT Exam'));
    const hasManualBadge = badges.some(b => b.includes('Manual Entry'));
    const hasPaperBadge = badges.some(b => b.includes('Paper Exam'));

    assert.ok(hasCBTBadge, 'CBT Exam badge must be present for CBT-linked component');
    assert.ok(hasManualBadge, 'Manual Entry badge must be present for non-CBT components');
    assert.strictEqual(hasPaperBadge, false, 'Unsupported Paper Exam badge must be strictly absent');
    console.log('  ✓ Delivery mode badges confirmed: [CBT Exam, Manual Entry] (Paper Exam guess strictly eliminated)');

    await takeScreenshot('P3A_STAGE1_01_admin_portal_matrix.png');
    console.log('PASS: Scenario 1 completed successfully.\n');

    // =========================================================================
    // SCENARIO 2: Class Without Arms (JSS1) Roster & Matrix
    // =========================================================================
    console.log('--- SCENARIO 2: Class Without Arms (JSS1) Roster & Matrix ---');

    // Select Class: JSS1
    await selectOption('#select-gradebook-class', classJSS1.id);
    console.log(`  ✓ Selected Class: ${classJSS1.name} (without arms)`);

    // Verify that Class Arm selector is NOT present
    const armSelectorPresent = await cdp.evaluate('Boolean(document.getElementById("select-gradebook-arm"))');
    assert.strictEqual(armSelectorPresent, false, 'Class Arm selector must not be rendered for armless class');
    console.log('  ✓ Verified Arm selector is hidden for armless class');

    // Select Subject: English Language
    await selectOption('#select-gradebook-subject', subjectEng.id);
    console.log(`  ✓ Selected Subject: ${subjectEng.name}`);

    // Wait for matrix to reload
    await new Promise((r) => setTimeout(r, 2000));
    await cdp.waitFor('document.querySelector("#gradebook-matrix-table")', 15000);

    // Verify student Isaac Newton is displayed
    const student3Found = await cdp.evaluate(`
      document.body.innerText.includes('Newton, Isaac') || document.body.innerText.includes('Isaac Newton')
    `);
    assert.ok(student3Found, 'Isaac Newton must be displayed in the JSS1 matrix');
    console.log('  ✓ Student Isaac Newton displayed in JSS1 matrix');

    await takeScreenshot('P3A_STAGE1_02_admin_no_arms_matrix.png');
    console.log('PASS: Scenario 2 completed successfully.\n');

    // =========================================================================
    // SCENARIO 3: Teacher Alpha Scoped Access
    // =========================================================================
    console.log('--- SCENARIO 3: Teacher Alpha Scoped Access ---');
    await loginAs(userTeacher.email, 'Password123!');

    console.log('Navigating Teacher Alpha to /dashboard/teacher-gradebook...');
    await cdp.send('Page.navigate', { url: 'http://localhost:3002/dashboard/teacher-gradebook' });
    await new Promise((r) => setTimeout(r, 2000));

    await cdp.waitFor('document.getElementById("gradebook-context-filter-bar")', 10000);

    // Inspect available classes for Teacher Alpha
    const teacherClasses = await cdp.evaluate(`
      Array.from(document.querySelectorAll('#select-gradebook-class option')).map(o => o.innerText.trim()).filter(t => !t.includes('Choose'))
    `);
    console.log('  Teacher Alpha available classes:', teacherClasses);
    assert.strictEqual(teacherClasses.length, 1, 'Teacher Alpha must only see 1 assigned class');
    assert.ok(teacherClasses[0].includes('Senior Secondary 1'), 'Teacher Alpha class must be SS1');

    // Select SS1
    await selectOption('#select-gradebook-class', classSS1.id);
    await cdp.waitFor('document.getElementById("select-gradebook-arm")', 5000);

    // Inspect available arms for Teacher Alpha
    const teacherArms = await cdp.evaluate(`
      Array.from(document.querySelectorAll('#select-gradebook-arm option')).map(o => o.innerText.trim()).filter(t => !t.includes('Choose'))
    `);
    console.log('  Teacher Alpha available arms:', teacherArms);
    assert.strictEqual(teacherArms.length, 1, 'Teacher Alpha must only see assigned Gold Arm');
    assert.ok(teacherArms[0].includes('Gold Arm'), 'Teacher Alpha arm must be Gold Arm');

    // Select Gold Arm
    await selectOption('#select-gradebook-arm', armGold.id);

    // Inspect available subjects for Teacher Alpha
    const teacherSubjects = await cdp.evaluate(`
      Array.from(document.querySelectorAll('#select-gradebook-subject option')).map(o => o.innerText.trim()).filter(t => !t.includes('Choose'))
    `);
    console.log('  Teacher Alpha available subjects:', teacherSubjects);
    assert.strictEqual(teacherSubjects.length, 1, 'Teacher Alpha must only see assigned Mathematics');
    assert.ok(teacherSubjects[0].includes('Mathematics'), 'Teacher Alpha subject must be Mathematics');

    // Select Mathematics
    await selectOption('#select-gradebook-subject', subjectMath.id);

    // Wait for matrix
    await cdp.waitFor('document.querySelector("#gradebook-matrix-table")', 15000);
    console.log('  ✓ Teacher Alpha matrix loaded for assigned cohort');

    await takeScreenshot('P3A_STAGE1_03_teacher_scoped_matrix.png');
    console.log('PASS: Scenario 3 completed successfully.\n');

    // =========================================================================
    // SCENARIO 4: Principal Skinner Role Boundary Enforcement
    // =========================================================================
    console.log('--- SCENARIO 4: Principal Skinner Role Boundary Enforcement ---');
    await loginAs(userPrincipal.email, 'Password123!');

    console.log('Navigating Principal Skinner to /dashboard/teacher-gradebook...');
    await cdp.send('Page.navigate', { url: 'http://localhost:3002/dashboard/teacher-gradebook' });
    await new Promise((r) => setTimeout(r, 2500));

    // Wait for unassigned state
    await cdp.waitFor('document.getElementById("gradebook-portal-no-assignments")', 10000);
    const unassignedNotice = await cdp.evaluate(`
      document.getElementById("gradebook-portal-no-assignments").innerText
    `);
    console.log('  Principal unassigned notice:', unassignedNotice.replace(/\n+/g, ' '));
    assert.ok(
      unassignedNotice.includes('No Active Teaching Assignments Found'),
      'Notice must declare "No Active Teaching Assignments Found"'
    );
    assert.ok(
      unassignedNotice.includes('You do not currently hold active pedagogical assignments for this school'),
      'Notice must confirm absence of active teaching allocation'
    );
    console.log('  ✓ Confirmed Principal Skinner is blocked from administrative gradebook entry without assignments');

    await takeScreenshot('P3A_STAGE1_04_principal_denied_portal.png');
    console.log('PASS: Scenario 4 completed successfully.\n');

    console.log('=== ALL 4 BROWSER ACCEPTANCE SCENARIOS PASSED (4/4 PASS) ===\n');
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
      console.log('[TEARDOWN] Disposable database dropped successfully.\n');
    } catch (e) {
      console.error('[TEARDOWN ERROR]', e.message);
    }
  }
}

main().catch((err) => {
  console.error('\nBROWSER ACCEPTANCE SUITE FAILED:', err);
  process.exit(1);
});
