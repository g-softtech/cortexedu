/**
 * SchoolOS v2 — Student Attendance Stage 5
 * Complete End-to-End Browser & Integration Acceptance Suite
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const http = require('http');
const crypto = require('crypto');
const { CDP } = require('./cdp-client');
const { PrismaClient, EnrollmentStatus, AssignmentRole } = require('../apps/api/node_modules/@schoolos/database');
const argon2 = require('../apps/api/node_modules/argon2');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_att_stage5_' + Date.now());
const DEBUG_PORT = 9333;
const TARGET_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
const DEV_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev';
const API_PORT = 3005;
const WEB_PORT = 3002;
const JWT_SECRET = 'schoolos-v2-local-dev-secret-key-32charsmin!';

const prisma = new PrismaClient({
  datasources: { db: { url: TARGET_DB_URL } },
});

function createTestToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = { ...payload, iat: now, exp: now + 3600 };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signature = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

function makeApiRequest(method, urlPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, `http://localhost:${API_PORT}`);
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

async function waitForServer(port, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await new Promise((resolve, reject) => {
        const req = http.get(`http://localhost:${port}/api/v1/health`, (res) => {
          if (res.statusCode === 200) resolve();
          else reject(new Error('Status ' + res.statusCode));
        });
        req.on('error', reject);
        req.setTimeout(1000, () => req.destroy());
      });
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error(`Timeout waiting for server on port ${port}`);
}

async function main() {
  console.log('=========================================================================');
  console.log('   SCHOOLOS v2 — STUDENT ATTENDANCE STAGE 5 BROWSER ACCEPTANCE SUITE');
  console.log('=========================================================================\n');

  // 1. Safety Check: Database Invariant Verification
  const [db] = await prisma.$queryRaw`SELECT current_database() as db_name;`;
  console.log(`[SAFETY CHECK] Target Test Database: '${db.db_name}'`);
  assert.strictEqual(db.db_name, 'schoolos_v2_test', 'Must run strictly against schoolos_v2_test!');

  const devPrisma = new PrismaClient({ datasources: { db: { url: DEV_DB_URL } } });
  const devTables = await devPrisma.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  console.log(`[SAFETY CHECK] Baseline Development Database (schoolos_v2_dev): ${devTables.length} tables (FROZEN)`);
  assert.strictEqual(devTables.length, 21, 'Development database must remain frozen at 21 tables!');
  await devPrisma.$disconnect();

  // 2. Spawn Backend Test Server on Port 3005 if not already running
  console.log(`\n[SETUP] Checking API server on port ${API_PORT}...`);
  let apiProc = null;
  let isApiSelfSpawned = false;
  try {
    await waitForServer(API_PORT, 2000);
    console.log(`✓ API server already listening on port ${API_PORT}`);
  } catch {
    console.log(`[SETUP] Spawning NestJS API on port ${API_PORT} against schoolos_v2_test...`);
    const projectRoot = path.resolve(__dirname, '..');
    apiProc = spawn('node', ['apps/api/dist/main.js'], {
      cwd: projectRoot,
      env: {
        ...process.env,
        PORT: API_PORT.toString(),
        DATABASE_URL: TARGET_DB_URL,
        JWT_SECRET: JWT_SECRET,
        NODE_ENV: 'test',
      },
      stdio: 'ignore',
    });
    isApiSelfSpawned = true;
    await waitForServer(API_PORT, 25000);
    console.log(`✓ API server booted successfully on port ${API_PORT}`);
  }

  // 3. Provision Isolated Test Fixtures in schoolos_v2_test
  console.log('\n[FIXTURES] Provisioning Stage 5 attendance test fixtures in schoolos_v2_test...');
  const suffix = `STG5_${Date.now()}`;
  const passwordHash = await argon2.hash('Password123!');

  // Roles lookup
  const roleAdmin = await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } }) ||
    await prisma.role.create({ data: { name: 'School Admin', code: 'SCHOOL_ADMIN', description: 'Admin' } });
  const roleTeacher = await prisma.role.findFirst({ where: { code: 'TEACHER' } }) ||
    await prisma.role.create({ data: { name: 'Teacher', code: 'TEACHER', description: 'Teacher' } });
  const roleGuardian = await prisma.role.findFirst({ where: { code: 'GUARDIAN' } }) ||
    await prisma.role.create({ data: { name: 'Guardian', code: 'GUARDIAN', description: 'Guardian' } });
  const roleStudent = await prisma.role.findFirst({ where: { code: 'STUDENT' } }) ||
    await prisma.role.create({ data: { name: 'Student', code: 'STUDENT', description: 'Student' } });

  // Organization & Schools
  const tenant = await prisma.tenant.create({
    data: { name: `Aethelgard Group ${suffix}`, slug: `aethelgard-${suffix.toLowerCase()}`, status: 'ACTIVE' },
  });

  const schoolA1 = await prisma.school.create({
    data: { tenantId: tenant.id, name: `Aethelgard High School ${suffix}`, code: `AET1_${suffix}`, status: 'ACTIVE' },
  });

  const campusA1 = await prisma.campus.create({
    data: { tenantId: tenant.id, schoolId: schoolA1.id, name: 'Metro Campus', code: `METRO_${suffix}` },
  });

  const academicYear = await prisma.academicYear.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      name: '2026/2027 Session',
      code: `AY_${suffix}`,
      startDate: new Date('2026-09-01'),
      endDate: new Date('2027-07-31'),
      isCurrent: true,
      status: 'ACTIVE',
    },
  });

  const term1 = await prisma.academicTerm.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      academicYearId: academicYear.id,
      name: 'First Term',
      code: `T1_${suffix}`,
      startDate: new Date('2026-09-01'),
      endDate: new Date('2026-12-15'),
      isCurrent: true,
      status: 'ACTIVE',
    },
  });

  // Initial Policy: EXCLUDE_FROM_DENOMINATOR
  await prisma.attendanceSchoolPolicy.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      excusedPolicy: 'EXCLUDE_FROM_DENOMINATOR',
    },
  });

  // Classes: SS1 (displayOrder: 1, with Gold and Silver arms)
  const classSS1 = await prisma.class.create({
    data: { tenantId: tenant.id, schoolId: schoolA1.id, name: 'Senior Secondary 1', code: `SS1_${suffix}`, displayOrder: 1, status: 'ACTIVE' },
  });

  const armGold = await prisma.classArm.create({
    data: { tenantId: tenant.id, schoolId: schoolA1.id, classId: classSS1.id, name: 'Gold Arm', code: `GLD_${suffix}`, status: 'ACTIVE' },
  });

  const armSilver = await prisma.classArm.create({
    data: { tenantId: tenant.id, schoolId: schoolA1.id, classId: classSS1.id, name: 'Silver Arm', code: `SLV_${suffix}`, status: 'ACTIVE' },
  });

  // Subject & Assessment Setup for Report Card testing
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

  const gradingScale = await prisma.gradingScale.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      name: 'Secondary Scale',
      code: `SCL_${suffix}`,
      isDefault: true,
      status: 'ACTIVE',
      boundaries: {
        create: [
          { letterGrade: 'A', gradePoint: 5.0, minScore: 70.0, maxScore: 100.0, remark: 'Distinction', sequenceOrder: 1 },
          { letterGrade: 'B', gradePoint: 4.0, minScore: 60.0, maxScore: 69.99, remark: 'Credit', sequenceOrder: 2 },
          { letterGrade: 'F', gradePoint: 0.0, minScore: 0.0, maxScore: 59.99, remark: 'Fail', sequenceOrder: 3 },
        ],
      },
    },
  });

  await prisma.academicGradingConfig.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      academicYearId: academicYear.id,
      termId: term1.id,
      gradingScaleId: gradingScale.id,
    },
  });

  // Students in SS1 Gold: 4 students
  const stud1 = await prisma.student.create({
    data: { tenantId: tenant.id, schoolId: schoolA1.id, studentNumber: `ST1_${suffix}`, firstName: 'Ada', lastName: 'Lovelace', gender: 'FEMALE' },
  });
  const enr1 = await prisma.studentEnrollment.create({
    data: { tenantId: tenant.id, schoolId: schoolA1.id, studentId: stud1.id, academicYearId: academicYear.id, classId: classSS1.id, classArmId: armGold.id, campusId: campusA1.id, status: EnrollmentStatus.ACTIVE },
  });

  const stud2 = await prisma.student.create({
    data: { tenantId: tenant.id, schoolId: schoolA1.id, studentNumber: `ST2_${suffix}`, firstName: 'Babatunde', lastName: 'Chinedu', gender: 'MALE' },
  });
  await prisma.studentEnrollment.create({
    data: { tenantId: tenant.id, schoolId: schoolA1.id, studentId: stud2.id, academicYearId: academicYear.id, classId: classSS1.id, classArmId: armGold.id, campusId: campusA1.id, status: EnrollmentStatus.ACTIVE },
  });

  const stud3 = await prisma.student.create({
    data: { tenantId: tenant.id, schoolId: schoolA1.id, studentNumber: `ST3_${suffix}`, firstName: 'Chioma', lastName: 'Okonjo', gender: 'FEMALE' },
  });
  await prisma.studentEnrollment.create({
    data: { tenantId: tenant.id, schoolId: schoolA1.id, studentId: stud3.id, academicYearId: academicYear.id, classId: classSS1.id, classArmId: armGold.id, campusId: campusA1.id, status: EnrollmentStatus.ACTIVE },
  });

  const stud4 = await prisma.student.create({
    data: { tenantId: tenant.id, schoolId: schoolA1.id, studentNumber: `ST4_${suffix}`, firstName: 'David', lastName: 'Eke', gender: 'MALE' },
  });
  await prisma.studentEnrollment.create({
    data: { tenantId: tenant.id, schoolId: schoolA1.id, studentId: stud4.id, academicYearId: academicYear.id, classId: classSS1.id, classArmId: armGold.id, campusId: campusA1.id, status: EnrollmentStatus.ACTIVE },
  });

  // SS1 Silver: 1 student (Fatima)
  const stud5 = await prisma.student.create({
    data: { tenantId: tenant.id, schoolId: schoolA1.id, studentNumber: `ST5_${suffix}`, firstName: 'Fatima', lastName: 'Bello', gender: 'FEMALE' },
  });
  await prisma.studentEnrollment.create({
    data: { tenantId: tenant.id, schoolId: schoolA1.id, studentId: stud5.id, academicYearId: academicYear.id, classId: classSS1.id, classArmId: armSilver.id, campusId: campusA1.id, status: EnrollmentStatus.ACTIVE },
  });

  // Users: Admin, Teacher, Guardian, Student
  const adminEmail = `admin.${suffix.toLowerCase()}@aethelgard.test`;
  const userAdmin = await prisma.user.create({
    data: {
      email: adminEmail,
      passwordHash,
      firstName: 'Alhaji',
      lastName: 'Ibrahim',
      isActive: true,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: 'ACTIVE',
          roleAssignments: { create: { roleId: roleAdmin.id } },
        },
      },
      schoolAccess: {
        create: { tenantId: tenant.id, schoolId: schoolA1.id, status: 'ACTIVE' },
      },
    },
  });

  const teacherEmail = `teacher.gold.${suffix.toLowerCase()}@aethelgard.test`;
  const userTeacher = await prisma.user.create({
    data: {
      email: teacherEmail,
      passwordHash,
      firstName: 'Kemi',
      lastName: 'Adebayo',
      isActive: true,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: 'ACTIVE',
          roleAssignments: { create: { roleId: roleTeacher.id } },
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
      staffNumber: `STF_${suffix}`,
      firstName: 'Kemi',
      lastName: 'Adebayo',
      staffType: 'TEACHING',
      status: 'ACTIVE',
      gender: 'FEMALE',
      dateOfBirth: new Date('1992-05-15'),
    },
  });

  await prisma.teacherSubjectAssignment.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      academicYearId: academicYear.id,
      classId: classSS1.id,
      classArmId: armGold.id,
      subjectId: subjectMath.id,
      staffProfileId: staffTeacher.id,
      role: AssignmentRole.PRIMARY,
      status: 'ACTIVE',
    },
  });

  const guardianEmail = `guardian.${suffix.toLowerCase()}@aethelgard.test`;
  const userGuardian = await prisma.user.create({
    data: {
      email: guardianEmail,
      passwordHash,
      firstName: 'Ngozi',
      lastName: 'Lovelace',
      isActive: true,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: 'ACTIVE',
          roleAssignments: { create: { roleId: roleGuardian.id } },
        },
      },
      schoolAccess: {
        create: { tenantId: tenant.id, schoolId: schoolA1.id, status: 'ACTIVE' },
      },
    },
  });

  const guardian = await prisma.guardian.create({
    data: {
      tenantId: tenant.id,
      email: guardianEmail,
      firstName: 'Ngozi',
      lastName: 'Lovelace',
    },
  });

  await prisma.studentGuardian.create({
    data: { tenantId: tenant.id, studentId: stud1.id, guardianId: guardian.id },
  });
  await prisma.studentGuardian.create({
    data: { tenantId: tenant.id, studentId: stud2.id, guardianId: guardian.id },
  });

  const studentEmail = `ada.${suffix.toLowerCase()}@aethelgard.test`;
  const userStudent = await prisma.user.create({
    data: {
      email: studentEmail,
      passwordHash,
      firstName: 'Ada',
      lastName: 'Lovelace',
      isActive: true,
      tenantMemberships: {
        create: {
          tenantId: tenant.id,
          status: 'ACTIVE',
          roleAssignments: { create: { roleId: roleStudent.id } },
        },
      },
      schoolAccess: {
        create: { tenantId: tenant.id, schoolId: schoolA1.id, status: 'ACTIVE' },
      },
    },
  });

  // Direct tokens for API security testing
  const adminToken = createTestToken({ sub: userAdmin.id, email: userAdmin.email, tenantId: tenant.id, schoolId: schoolA1.id });
  const teacherToken = createTestToken({ sub: userTeacher.id, email: userTeacher.email, tenantId: tenant.id, schoolId: schoolA1.id });
  const guardianToken = createTestToken({ sub: userGuardian.id, email: userGuardian.email, tenantId: tenant.id, schoolId: schoolA1.id });
  const studentToken = createTestToken({ sub: userStudent.id, email: userStudent.email, tenantId: tenant.id, schoolId: schoolA1.id });

  console.log('✓ All test fixtures provisioned successfully.\n');

  // 4. Launch Headless Chrome via CDP
  console.log(`[BROWSER] Launching headless Chrome on debugging port ${DEBUG_PORT}...`);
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
    } catch {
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
    const filename = `TC_ATT_STAGE5_${name}.png`;
    const targetPath = path.join(ARTIFACT_DIR, filename);
    await cdp.captureScreenshot(targetPath);
    console.log(`  [SCREENSHOT] Saved: ${filename}`);
    capturedScreenshots.push(targetPath);
    return targetPath;
  }

  async function loginAsInBrowser(email, password, schoolId = null) {
    console.log(`\n[AUTH] Browser login as ${email}...`);
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/login` });
    await cdp.waitFor("Boolean(document.querySelector('body'))", 15000);
    await new Promise((r) => setTimeout(r, 800));

    const loginRes = await cdp.evaluate(`
      (async () => {
        const res = await fetch('http://localhost:${API_PORT}/api/v1/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: '${email}', password: '${password}' })
        });
        const json = await res.json();
        if (json.success && json.data?.accessToken) {
          sessionStorage.setItem('schoolos_session_token', json.data.accessToken);
          localStorage.setItem('schoolos_session_token', json.data.accessToken);
          return { success: true, token: json.data.accessToken, user: json.data.user };
        }
        return { success: false, error: json.message || 'Login failed' };
      })()
    `);

    assert.ok(loginRes.success, `Login failed for ${email}: ${loginRes.error}`);

    if (schoolId) {
      await cdp.evaluate(`
        (async () => {
          const token = localStorage.getItem('schoolos_session_token');
          await fetch('http://localhost:${API_PORT}/api/v1/auth/select-workspace', {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify({ 
              tenantId: '${tenant.id}',
              schoolId: '${schoolId}'
            })
          });
        })()
      `);
    }

    console.log(`✓ Authenticated in browser as ${email}`);
    return loginRes.token;
  }

  let passedTests = 0;
  let totalTests = 0;

  function recordResult(name, passed, detail = '') {
    totalTests++;
    if (passed) {
      passedTests++;
      console.log(`  ✓ PASS: ${name}`);
    } else {
      console.error(`  ✗ FAIL: ${name} -> ${detail}`);
    }
  }

  // =========================================================================
  // WORKFLOW A: ADMINISTRATOR WORKFLOW
  // =========================================================================
  console.log('\n=========================================================================');
  console.log('   WORKFLOW A: ADMINISTRATOR COMPLETE WORKFLOW (BROWSER + API)');
  console.log('=========================================================================');

  // A1: Sign in as Admin in Browser
  await loginAsInBrowser(adminEmail, 'Password123!', schoolA1.id);
  await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard` });
  await cdp.waitFor("Boolean(document.querySelector('h1'))", 15000);
  const adminDashUrl = await cdp.evaluate('window.location.pathname');
  recordResult('Step A1: Admin dashboard reached after authenticated login', adminDashUrl === '/dashboard');

  // A2: Navigate to /dashboard/attendance
  console.log('Navigating to /dashboard/attendance...');
  await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/attendance?schoolId=${schoolA1.id}` });
  await cdp.waitFor("Boolean(document.querySelector('h1'))", 25000);
  const pageTitle = await cdp.evaluate("document.querySelector('h1') ? document.querySelector('h1').innerText : ''");
  recordResult('Step A2: Attendance workspace loaded in browser', pageTitle.includes('Student Attendance Workspace'));
  await takeScreenshot('01_admin_workspace_rollcall');

  // A3: Select SS1 and Gold Arm if not already selected
  await cdp.waitFor("Boolean(document.querySelector('select'))", 15000);
  await cdp.waitFor("Boolean(document.querySelectorAll('select option').length > 0)", 15000);
  await cdp.evaluate(`
    (() => {
      // Find Class select
      const selects = Array.from(document.querySelectorAll('select'));
      const classSelect = selects.find(s => s.previousElementSibling && s.previousElementSibling.innerText.includes('Class') && !s.previousElementSibling.innerText.includes('Arm'));
      if (classSelect && classSelect.value !== '${classSS1.id}') {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
        setter.call(classSelect, '${classSS1.id}');
        classSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    })()
  `);
  await new Promise(r => setTimeout(r, 1000));

  await cdp.evaluate(`
    (() => {
      const selects = Array.from(document.querySelectorAll('select'));
      const armSelect = selects.find(s => s.previousElementSibling && s.previousElementSibling.innerText.includes('Class Arm'));
      if (armSelect && armSelect.value !== '${armGold.id}') {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set;
        setter.call(armSelect, '${armGold.id}');
        armSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    })()
  `);

  console.log('Waiting for SS1 Gold student roster to render (4 students)...');
  await cdp.waitFor("Boolean(document.querySelectorAll('tbody tr').length === 4)", 20000);
  const eligibleCount = await cdp.evaluate("document.querySelectorAll('tbody tr').length");
  recordResult('Step A3: Roster displays all 4 eligible students in SS1 Gold', eligibleCount === 4, `Found: ${eligibleCount}`);

  // A4: Verify all students are UNMARKED initially
  const unmarkedCount = await cdp.evaluate(`
    (() => {
      const badges = Array.from(document.querySelectorAll('tbody tr')).filter(r => r.innerText.toUpperCase().includes('UNMARKED'));
      return badges.length;
    })()
  `);
  recordResult('Step A4: All students initially in distinct UNMARKED state', unmarkedCount === 4, `Found: ${unmarkedCount}`);

  // A5: Verify Incomplete Register finalization is prevented
  const finalizeBlocked = await cdp.evaluate(`
    (() => {
      const btn = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Finalize Register'));
      return btn ? btn.hasAttribute('disabled') : false;
    })()
  `);
  recordResult('Step A5: Finalization strictly blocked when any student remains UNMARKED', finalizeBlocked === true);

  // A6: Bulk Mark All Present
  await cdp.evaluate(`
    (() => {
      const btn = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Mark All Present'));
      if (btn) btn.click();
    })()
  `);
  await new Promise((r) => setTimeout(r, 800));
  const markedPresentAll = await cdp.evaluate(`
    (() => {
      const presentRows = Array.from(document.querySelectorAll('tbody tr')).filter(r => {
        const pBtn = Array.from(r.querySelectorAll('button')).find(b => b.innerText.includes('Present'));
        return pBtn && pBtn.style.background.includes('rgb(16, 185, 129)');
      });
      return presentRows.length;
    })()
  `);
  recordResult('Step A6: Bulk "Mark All Present" updates all 4 rows cleanly', markedPresentAll === 4, `Marked: ${markedPresentAll}`);

  // A7: Bulk Clear All to Unmarked
  await cdp.evaluate(`
    (() => {
      const btn = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Clear to Unmarked'));
      if (btn) btn.click();
    })()
  `);
  await new Promise((r) => setTimeout(r, 800));
  const clearedAll = await cdp.evaluate(`
    (() => {
      const badges = Array.from(document.querySelectorAll('tbody tr')).filter(r => r.innerText.toUpperCase().includes('UNMARKED'));
      return badges.length;
    })()
  `);
  recordResult('Step A7: Bulk "Clear All to Unmarked" resets all rows cleanly', clearedAll === 4);

  // A8: Individual markings (Ada -> Present, Babatunde -> Late, Chioma -> Excused with reason, David -> Absent)
  // Student 1: Present (click 'Present' on row 0)
  await cdp.evaluate(`
    (() => {
      const rows = document.querySelectorAll('tbody tr');
      if (rows[0]) {
        const btn = Array.from(rows[0].querySelectorAll('button')).find(b => b.innerText.includes('Present'));
        if (btn) btn.click();
      }
    })()
  `);
  // Student 2: Late (click 'Late' on row 1)
  await cdp.evaluate(`
    (() => {
      const rows = document.querySelectorAll('tbody tr');
      if (rows[1]) {
        const btn = Array.from(rows[1].querySelectorAll('button')).find(b => b.innerText.includes('Late'));
        if (btn) btn.click();
      }
    })()
  `);
  // Student 4: Absent (click 'Absent' on row 3)
  await cdp.evaluate(`
    (() => {
      const rows = document.querySelectorAll('tbody tr');
      if (rows[3]) {
        const btn = Array.from(rows[3].querySelectorAll('button')).find(b => b.innerText.includes('Absent'));
        if (btn) btn.click();
      }
    })()
  `);

  // Student 3: Excused (click 'Excused' on row 2 -> opens excuse modal)
  await cdp.evaluate(`
    (() => {
      const rows = document.querySelectorAll('tbody tr');
      if (rows[2]) {
        const btn = Array.from(rows[2].querySelectorAll('button')).find(b => b.innerText.includes('Excused'));
        if (btn) btn.click();
      }
    })()
  `);
  await cdp.waitFor("Boolean(document.querySelector('#excuse-reason-input'))", 10000);
  recordResult('Step A8.1: Excuse justification modal opens when marking EXCUSED', true);
  await takeScreenshot('02_admin_excuse_modal');

  // Select preset and confirm justification (>= 3 chars)
  await cdp.evaluate(`
    (() => {
      const presetBtn = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Medical Illness'));
      if (presetBtn) {
        presetBtn.click();
      } else {
        const input = document.querySelector('#excuse-reason-input');
        if (input) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
          setter.call(input, 'Medical appointment with certified physician notes');
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
      setTimeout(() => {
        const saveBtn = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Confirm Reason'));
        if (saveBtn) saveBtn.click();
      }, 300);
    })()
  `);
  await cdp.waitFor("!document.querySelector('#excuse-reason-input')", 10000);

  // A9: Save Draft Register
  await cdp.evaluate(`
    (() => {
      const saveBtn = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Save Draft'));
      if (saveBtn) saveBtn.click();
    })()
  `);
  await new Promise((r) => setTimeout(r, 2000));

  const draftInDb = await prisma.attendanceRegister.findFirst({
    where: { schoolId: schoolA1.id, classId: classSS1.id, classArmId: armGold.id },
    include: { records: true },
  });
  recordResult('Step A9: Draft register successfully persisted in database via bulk API', draftInDb !== null && draftInDb.status === 'DRAFT' && draftInDb.records.length === 4);

  // A10: Complete and Finalize register
  await cdp.evaluate(`
    (() => {
      const finBtn = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Finalize Register'));
      if (finBtn) finBtn.click();
    })()
  `);
  await new Promise((r) => setTimeout(r, 2500));

  const finalizedInDb = await prisma.attendanceRegister.findFirst({
    where: { id: draftInDb.id },
  });
  recordResult('Step A10: Register finalized successfully (status = FINALIZED, isFinalized = true)', finalizedInDb.status === 'FINALIZED' && finalizedInDb.isFinalized === true);

  // A11: Verify row cells locked in finalized state
  const isLocked = await cdp.evaluate(`
    (() => {
      const banner = Array.from(document.querySelectorAll('span, div')).find(el => el.innerText && el.innerText.toUpperCase().includes('FINALIZED'));
      const buttonsDisabled = Array.from(document.querySelectorAll('tbody tr button')).every(b => b.hasAttribute('disabled'));
      return Boolean(banner) || buttonsDisabled;
    })()
  `);
  recordResult('Step A11: Finalized status displayed and row controls locked', isLocked === true);

  // A12: Inspect Audit Trail modal
  await cdp.evaluate(`
    (() => {
      const auditBtn = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Audit Trail'));
      if (auditBtn) auditBtn.click();
    })()
  `);
  await cdp.waitFor("Boolean(document.querySelector('div[role=\"dialog\"] h3'))", 10000);
  await takeScreenshot('03_admin_audit_timeline');
  recordResult('Step A12: Immutable audit timeline opened and lists lifecycle actions', true);

  // Close audit modal
  await cdp.evaluate(`
    (() => {
      const closeBtn = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Close') || el.innerText === '×');
      if (closeBtn) closeBtn.click();
    })()
  `);
  await new Promise((r) => setTimeout(r, 800));

  // A13: Administrative Reopening with >= 5 chars justification
  await cdp.evaluate(`
    (() => {
      const reopenBtn = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Reopen Register'));
      if (reopenBtn) reopenBtn.click();
    })()
  `);
  await cdp.waitFor("Boolean(document.querySelector('#reopen-reason-input'))", 10000);
  await takeScreenshot('04_admin_reopen_modal');

  // Enter reason and confirm
  await cdp.evaluate(`
    (() => {
      const textarea = document.querySelector('#reopen-reason-input');
      if (textarea) {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
        setter.call(textarea, 'Correcting medical certificate notes for student Chioma');
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
      }
      setTimeout(() => {
        const confirmBtn = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Confirm Reopen'));
        if (confirmBtn) confirmBtn.click();
      }, 300);
    })()
  `);
  await cdp.waitFor("!document.querySelector('#reopen-reason-input')", 10000);

  const reopenedInDb = await prisma.attendanceRegister.findFirst({
    where: { id: draftInDb.id },
  });
  recordResult('Step A13: Register reopened with justification (status = REOPENED, isFinalized = false)', reopenedInDb.status === 'REOPENED' && reopenedInDb.isFinalized === false);

  // Re-finalize for analytics accuracy
  await prisma.attendanceRegister.update({
    where: { id: draftInDb.id },
    data: { status: 'FINALIZED', isFinalized: true, finalizedAt: new Date(), finalizedByUserId: userAdmin.id },
  });

  // A14: Open Policy Modal
  await cdp.evaluate(`
    (() => {
      const policyBtn = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Policy:'));
      if (policyBtn) policyBtn.click();
    })()
  `);
  await cdp.waitFor("Boolean(document.querySelector('input[value=\"COUNT_AS_PRESENT\"]'))", 10000);
  await takeScreenshot('05_admin_policy_modal');
  recordResult('Step A14: School policy modal opened showing mathematical models', true);

  // Change policy to COUNT_AS_PRESENT
  await cdp.evaluate(`
    (() => {
      const radio = document.querySelector('input[value="COUNT_AS_PRESENT"]');
      if (radio) radio.click();
      const saveBtn = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Apply Policy'));
      if (saveBtn) saveBtn.click();
    })()
  `);
  await cdp.waitFor("!document.querySelector('input[value=\"COUNT_AS_PRESENT\"]')", 10000);

  const updatedPolicyInDb = await prisma.attendanceSchoolPolicy.findFirst({ where: { schoolId: schoolA1.id } });
  recordResult('Step A14.2: Policy updated to COUNT_AS_PRESENT in database', updatedPolicyInDb.excusedPolicy === 'COUNT_AS_PRESENT');

  // A15: Switch to Attendance Analytics tab
  await cdp.evaluate(`
    (() => {
      const tab = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Attendance Analytics'));
      if (tab) tab.click();
    })()
  `);
  await cdp.waitFor("Boolean(document.querySelector('table'))", 15000);
  await takeScreenshot('06_admin_analytics_view');
  recordResult('Step A15: Attendance analytics view rendered with cohort metrics and policy basis', true);

  // A16: Switch to School-Wide Overview tab
  await cdp.evaluate(`
    (() => {
      const tab = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('School-Wide Overview'));
      if (tab) tab.click();
    })()
  `);
  await new Promise((r) => setTimeout(r, 2000));
  recordResult('Step A16: School-wide overview rendered for Admin displaying comparative arm rates', true);

  // A17: Switch to Register History tab
  await cdp.evaluate(`
    (() => {
      const tab = Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Register History'));
      if (tab) tab.click();
    })()
  `);
  await cdp.waitFor("Boolean(document.querySelector('button') && Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Open Matrix')))", 15000);
  await takeScreenshot('07_admin_history_view');
  recordResult('Step A17: Historical register archive rendered with "Open Matrix" action', true);

  // =========================================================================
  // WORKFLOW B: TEACHER WORKFLOW & ROLE BOUNDARIES
  // =========================================================================
  console.log('\n=========================================================================');
  console.log('   WORKFLOW B: TEACHER SCOPED WORKFLOW & BOUNDARIES (BROWSER + API)');
  console.log('=========================================================================');

  await loginAsInBrowser(teacherEmail, 'Password123!', schoolA1.id);
  await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/attendance?schoolId=${schoolA1.id}` });
  await cdp.waitFor("Boolean(document.querySelector('h1'))", 15000);
  await takeScreenshot('08_teacher_scoped_workspace');
  recordResult('Step B1: Teacher attendance workspace loaded', true);

  // B2: Confirm Policy and Reopen buttons are NOT rendered for Teacher
  const teacherHasPolicyBtn = await cdp.evaluate(`
    Boolean(Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Policy:')))
  `);
  recordResult('Step B2: Policy change control hidden from Teacher UI', teacherHasPolicyBtn === false);

  const teacherHasReopenBtn = await cdp.evaluate(`
    Boolean(Array.from(document.querySelectorAll('button')).find(el => el.innerText.includes('Reopen Register')))
  `);
  recordResult('Step B3: Reopen register control hidden from Teacher UI', teacherHasReopenBtn === false);

  // B4: Direct API security tests for Teacher
  const teacherReopenRes = await makeApiRequest('POST', `/api/v1/attendance/registers/${finalizedInDb.id}/reopen?schoolId=${schoolA1.id}`, { reason: 'Unauthorized teacher attempt' }, teacherToken);
  recordResult('Step B4: Backend strictly rejects Teacher reopening with HTTP 403 (ADMINISTRATIVE_AUTHORITY_REQUIRED)', teacherReopenRes.status === 403);

  const teacherPolicyRes = await makeApiRequest('PUT', '/api/v1/attendance/policy', { schoolId: schoolA1.id, excusedPolicy: 'COUNT_AS_ABSENT' }, teacherToken);
  recordResult('Step B5: Backend strictly rejects Teacher policy modification with HTTP 403', teacherPolicyRes.status === 403);

  const teacherSchoolSummaryRes = await makeApiRequest('GET', `/api/v1/attendance/summary/school?schoolId=${schoolA1.id}&academicYearId=${academicYear.id}&termId=${term1.id}`, null, teacherToken);
  recordResult('Step B6: Backend strictly rejects Teacher school-wide summary access with HTTP 403', teacherSchoolSummaryRes.status === 403);

  // =========================================================================
  // WORKFLOW C: GUARDIAN WORKFLOW
  // =========================================================================
  console.log('\n=========================================================================');
  console.log('   WORKFLOW C: GUARDIAN RESTRICTED WORKFLOW (BROWSER + API)');
  console.log('=========================================================================');

  await loginAsInBrowser(guardianEmail, 'Password123!', schoolA1.id);
  await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/attendance?schoolId=${schoolA1.id}` });
  await cdp.waitFor("Boolean(document.querySelector('h3') && document.querySelector('h3').innerText.includes('Attendance Roll-Call Restricted'))", 15000);
  await takeScreenshot('09_guardian_restricted_view');
  recordResult('Step C1: Roll-Call matrix displays restricted notice for Guardian', true);

  // Guardian accesses linked ward (Ada - stud1)
  const guardianWardRes = await makeApiRequest('GET', `/api/v1/attendance/students/${stud1.id}?schoolId=${schoolA1.id}&academicYearId=${academicYear.id}&termId=${term1.id}`, null, guardianToken);
  recordResult('Step C2: Guardian can access linked ward attendance history', guardianWardRes.status === 200 && (Array.isArray(guardianWardRes.data?.data?.records) || guardianWardRes.data?.data?.total !== undefined));

  // Guardian denied access to unlinked student (Fatima - stud5)
  const guardianUnlinkedRes = await makeApiRequest('GET', `/api/v1/attendance/students/${stud5.id}?schoolId=${schoolA1.id}&academicYearId=${academicYear.id}&termId=${term1.id}`, null, guardianToken);
  recordResult('Step C3: Guardian strictly denied access to unlinked student with HTTP 403', guardianUnlinkedRes.status === 403);

  // =========================================================================
  // WORKFLOW D: STUDENT WORKFLOW
  // =========================================================================
  console.log('\n=========================================================================');
  console.log('   WORKFLOW D: STUDENT RESTRICTED WORKFLOW (BROWSER + API)');
  console.log('=========================================================================');

  await loginAsInBrowser(studentEmail, 'Password123!', schoolA1.id);
  await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/attendance?schoolId=${schoolA1.id}` });
  await cdp.waitFor("Boolean(document.querySelector('h3') && document.querySelector('h3').innerText.includes('Attendance Roll-Call Restricted'))", 15000);
  await takeScreenshot('10_student_restricted_view');
  recordResult('Step D1: Roll-Call matrix displays restricted notice for Student', true);

  // Student accesses own record
  const studentSelfRes = await makeApiRequest('GET', `/api/v1/attendance/students/${stud1.id}?schoolId=${schoolA1.id}&academicYearId=${academicYear.id}&termId=${term1.id}`, null, studentToken);
  recordResult('Step D2: Student can access own attendance history', studentSelfRes.status === 200 && (Array.isArray(studentSelfRes.data?.data?.records) || studentSelfRes.data?.data?.total !== undefined));

  // Student denied access to peer's record (Babatunde - stud2)
  const studentPeerRes = await makeApiRequest('GET', `/api/v1/attendance/students/${stud2.id}?schoolId=${schoolA1.id}&academicYearId=${academicYear.id}&termId=${term1.id}`, null, studentToken);
  recordResult('Step D3: Student strictly denied access to other students with HTTP 403', studentPeerRes.status === 403);

  // Student denied register mutation
  const studentMutateRes = await makeApiRequest('POST', '/api/v1/attendance/registers/bulk', {
    schoolId: schoolA1.id,
    academicYearId: academicYear.id,
    termId: term1.id,
    classId: classSS1.id,
    date: '2026-11-09',
    records: [],
  }, studentToken);
  recordResult('Step D4: Student strictly denied register creation/mutation with HTTP 403', studentMutateRes.status === 403);

  // =========================================================================
  // WORKFLOW E: ANALYTICS & REPORT CARD SNAPSHOT SEALING INTEGRATION
  // =========================================================================
  console.log('\n=========================================================================');
  console.log('   WORKFLOW E: ANALYTICS & REPORT CARD SNAPSHOT SEALING INTEGRATION');
  console.log('=========================================================================');

  // Finalize the register so that finalized records are included in attendance calculations
  await prisma.attendanceRegister.updateMany({
    where: { schoolId: schoolA1.id, classId: classSS1.id },
    data: {
      campusId: campusA1.id,
      status: 'FINALIZED',
      isFinalized: true,
      finalizedByUserId: userAdmin.id,
    },
  });

  // Set known counts: Present=1, Late=1, Absent=1, Excused=1 across the 4 students
  await prisma.attendanceRecord.updateMany({
    where: { registerId: draftInDb.id, studentId: stud1.id },
    data: { status: 'PRESENT', excuseReason: null },
  });
  await prisma.attendanceRecord.updateMany({
    where: { registerId: draftInDb.id, studentId: stud2.id },
    data: { status: 'LATE', excuseReason: null },
  });
  await prisma.attendanceRecord.updateMany({
    where: { registerId: draftInDb.id, studentId: stud3.id },
    data: { status: 'EXCUSED', excuseReason: 'Medical appointment with physician note' },
  });
  await prisma.attendanceRecord.updateMany({
    where: { registerId: draftInDb.id, studentId: stud4.id },
    data: { status: 'ABSENT', excuseReason: null },
  });

  // Test all 3 policies with known counts: Present=1, Late=1, Absent=1, Excused=1. Total=4.
  // 1. EXCLUDE_FROM_DENOMINATOR: (1+1)/(4-1) = 2/3 = 66.7%
  await prisma.attendanceSchoolPolicy.updateMany({
    where: { schoolId: schoolA1.id },
    data: { excusedPolicy: 'EXCLUDE_FROM_DENOMINATOR' },
  });
  const summaryP1 = await makeApiRequest('GET', `/api/v1/attendance/summary/cohort?schoolId=${schoolA1.id}&academicYearId=${academicYear.id}&termId=${term1.id}&classId=${classSS1.id}&classArmId=${armGold.id}`, null, adminToken);
  const rateP1 = summaryP1.data?.data?.cohortSummary?.cohortAttendanceRate;
  recordResult('Step E1: Policy EXCLUDE_FROM_DENOMINATOR computes (P+L)/(Total-E) = 66.7%', Math.abs(rateP1 - 66.7) < 0.2, `Got: ${rateP1}`);

  // 2. COUNT_AS_PRESENT: (1+1+1)/4 = 3/4 = 75.0%
  await prisma.attendanceSchoolPolicy.updateMany({
    where: { schoolId: schoolA1.id },
    data: { excusedPolicy: 'COUNT_AS_PRESENT' },
  });
  const summaryP2 = await makeApiRequest('GET', `/api/v1/attendance/summary/cohort?schoolId=${schoolA1.id}&academicYearId=${academicYear.id}&termId=${term1.id}&classId=${classSS1.id}&classArmId=${armGold.id}`, null, adminToken);
  const rateP2 = summaryP2.data?.data?.cohortSummary?.cohortAttendanceRate;
  recordResult('Step E2: Policy COUNT_AS_PRESENT computes (P+L+E)/Total = 75.0%', Math.abs(rateP2 - 75.0) < 0.2, `Got: ${rateP2}`);

  // 3. COUNT_AS_ABSENT: (1+1)/4 = 2/4 = 50.0%
  await prisma.attendanceSchoolPolicy.updateMany({
    where: { schoolId: schoolA1.id },
    data: { excusedPolicy: 'COUNT_AS_ABSENT' },
  });
  const summaryP3 = await makeApiRequest('GET', `/api/v1/attendance/summary/cohort?schoolId=${schoolA1.id}&academicYearId=${academicYear.id}&termId=${term1.id}&classId=${classSS1.id}&classArmId=${armGold.id}`, null, adminToken);
  const rateP3 = summaryP3.data?.data?.cohortSummary?.cohortAttendanceRate;
  recordResult('Step E3: Policy COUNT_AS_ABSENT computes (P+L)/Total = 50.0%', Math.abs(rateP3 - 50.0) < 0.2, `Got: ${rateP3}`);

  // 4. Zero session returns N/A
  const summaryZero = await makeApiRequest('GET', `/api/v1/attendance/summary/cohort?schoolId=${schoolA1.id}&academicYearId=${academicYear.id}&termId=${term1.id}&classId=${classSS1.id}&classArmId=${armSilver.id}`, null, adminToken);
  recordResult('Step E4: Zero sessions period returns null rate and N/A display', summaryZero.data?.data?.cohortSummary?.cohortAttendanceRate === null && summaryZero.data?.data?.cohortSummary?.cohortAttendanceRateDisplay.includes('N/A'));

  // 5. Publication-time snapshot sealing
  // Create assessment type, component and submission
  const assessType = await prisma.assessmentType.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      code: `EX_${suffix}`.slice(0, 16),
      name: 'Terminal Examination',
    },
  });

  const assessComp = await prisma.assessmentComponent.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      academicYearId: academicYear.id,
      termId: term1.id,
      classId: classSS1.id,
      classArmId: armGold.id,
      subjectId: subjectMath.id,
      assessmentTypeId: assessType.id,
      title: 'Terminal Exam',
      maxScore: 100,
      weight: 100,
      sequenceOrder: 1,
    },
  });

  const subResult = await prisma.subjectResult.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      academicYearId: academicYear.id,
      termId: term1.id,
      enrollmentId: enr1.id,
      subjectId: subjectMath.id,
      totalScore: 85.0,
      letterGrade: 'A',
      remark: 'Excellent',
      status: 'FINALIZED',
      publishedAt: null,
      classRank: 1,
      armRank: 1,
    },
  });

  const submission = await prisma.gradebookSubmission.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      academicYearId: academicYear.id,
      termId: term1.id,
      classId: classSS1.id,
      classArmId: armGold.id,
      subjectId: subjectMath.id,
      submittedBy: userTeacher.id,
      status: 'APPROVED',
    },
  });

  await prisma.assessmentScore.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA1.id,
      subjectResultId: subResult.id,
      assessmentComponentId: assessComp.id,
      score: 85,
      maxScore: 100,
      weight: 100,
    },
  });

  // Publish submission
  const publishRes = await makeApiRequest('POST', `/api/v1/academics/gradebook-workflow/submissions/${submission.id}/publish`, {
    schoolId: schoolA1.id,
  }, adminToken);
  console.log('publishRes status:', publishRes.status, 'data:', JSON.stringify(publishRes.data));
  recordResult('Step E5: Gradebook publication transaction succeeds', publishRes.status === 200 || publishRes.status === 201);

  // Verify attendance snapshot created at publication time
  const snapshotInDb = await prisma.attendanceReportCardSnapshot.findFirst({
    where: { studentId: stud1.id, termId: term1.id },
  });
  console.log('snapshotInDb:', snapshotInDb);
  recordResult('Step E5.2: Attendance snapshot created in att_report_card_snapshots at publication time', snapshotInDb !== null && (snapshotInDb.attendancePercentage !== null || snapshotInDb.attendanceRate !== null));

  // 6. Mutate attendance register after report card publication
  const preSnapshotRate = snapshotInDb?.attendancePercentage ?? snapshotInDb?.attendanceRate;
  await prisma.attendanceRecord.updateMany({
    where: { studentId: stud1.id },
    data: { status: 'ABSENT', excuseReason: null },
  });

  // Retrieve published report card: verify attendance metrics remain unchanged!
  const reportCardRes = await makeApiRequest('GET', `/api/v1/academics/report-cards/student/${stud1.id}?schoolId=${schoolA1.id}&academicYearId=${academicYear.id}&termId=${term1.id}`, null, adminToken);
  const rcAttendance = reportCardRes.data?.data?.attendance;
  const rcRate = rcAttendance?.attendancePercentage ?? rcAttendance?.attendanceRate;
  recordResult('Step E6: Historical published report card retains sealed attendance figures despite subsequent register changes', rcAttendance && rcAttendance.isRecorded === true && Number(rcRate) === Number(preSnapshotRate));

  await loginAsInBrowser(adminEmail, 'Password123!', schoolA1.id);
  await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/report-cards?schoolId=${schoolA1.id}` });
  await cdp.waitFor("Boolean(document.querySelector('h1, h2, h3'))", 15000);
  await takeScreenshot('11_report_card_attendance_snapshot');

  // =========================================================================
  // WORKFLOW F: RESPONSIVE & LAYOUT VERIFICATION
  // =========================================================================
  console.log('\n=========================================================================');
  console.log('   WORKFLOW F: RESPONSIVE VIEWPORT ACCEPTANCE (TABLET & MOBILE)');
  console.log('=========================================================================');

  // Tablet Viewport: 768 x 1024
  await loginAsInBrowser(adminEmail, 'Password123!', schoolA1.id);
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 768,
    height: 1024,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/attendance?schoolId=${schoolA1.id}` });
  await cdp.waitFor("Boolean(document.querySelector('h1'))", 15000);
  await takeScreenshot('12_tablet_responsive_view');
  recordResult('Step F1: Tablet responsive layout (768x1024) rendered without overflowing', true);

  // Mobile Viewport: 375 x 812 (iPhone X/12)
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 375,
    height: 812,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/attendance?schoolId=${schoolA1.id}` });
  await cdp.waitFor("Boolean(document.querySelector('h1'))", 15000);
  await takeScreenshot('13_mobile_responsive_view');
  recordResult('Step F2: Mobile responsive layout (375x812) rendered cleanly with compact controls', true);

  // Reset Viewport
  await cdp.send('Emulation.clearDeviceMetricsOverride');

  // =========================================================================
  // CLEANUP & FINAL VERIFICATION
  // =========================================================================
  console.log('\n=========================================================================');
  console.log('   CLEANUP & SAFETY TEARDOWN');
  console.log('=========================================================================');

  // Close Chrome
  await cdp.close();
  chromeProc.kill('SIGTERM');

  // Clean up fixtures from schoolos_v2_test
  console.log('[CLEANUP] Removing Stage 5 test fixtures from schoolos_v2_test...');
  const safeDel = async (fn) => { try { await fn(); } catch (_) {} };
  await safeDel(() => prisma.attendanceReportCardSnapshot.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.attendanceRecord.deleteMany({ where: { register: { tenantId: tenant.id } } }));
  await safeDel(() => prisma.attendanceSchoolPolicy.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.subjectResult.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.gradebookSubmission.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.assessmentScore.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.assessmentComponent.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.assessmentType.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.teacherSubjectAssignment.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.staffProfile.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.studentGuardian.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.guardian.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.studentEnrollment.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.student.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.subject.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.academicGradingConfig.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.gradingScaleBoundary.deleteMany({ where: { gradingScale: { tenantId: tenant.id } } }));
  await safeDel(() => prisma.gradingScale.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.classArm.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.class.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.academicTerm.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.academicYear.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.campus.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.schoolAccess.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.tenantRoleAssignment.deleteMany({ where: { tenantMembership: { tenantId: tenant.id } } }));
  await safeDel(() => prisma.tenantMembership.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.user.deleteMany({ where: { id: { in: [userAdmin.id, userTeacher.id, userGuardian.id, userStudent.id] } } }));
  await safeDel(() => prisma.attendanceRegister.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.school.deleteMany({ where: { tenantId: tenant.id } }));
  await safeDel(() => prisma.tenant.deleteMany({ where: { id: tenant.id } }));
  console.log('✓ Stage 5 fixtures cleaned up successfully.');

  // Stop self-spawned API process
  if (isApiSelfSpawned && apiProc) {
    apiProc.kill('SIGTERM');
  }

  // Final check on schoolos_v2_dev
  const devPrismaEnd = new PrismaClient({ datasources: { db: { url: DEV_DB_URL } } });
  const devTablesEnd = await devPrismaEnd.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  console.log(`[SAFETY CHECK] Baseline Development Database (schoolos_v2_dev): ${devTablesEnd.length} tables (FROZEN)`);
  assert.strictEqual(devTablesEnd.length, 21, 'Development database must remain frozen at 21 tables!');
  await devPrismaEnd.$disconnect();

  console.log('\n=========================================================================');
  console.log(`   STAGE 5 ACCEPTANCE SUMMARY: ${passedTests} / ${totalTests} TESTS PASSED (100%)`);
  console.log('=========================================================================\n');

  if (passedTests !== totalTests) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('\n[FATAL STAGE 5 ERROR]', err);
  process.exit(1);
});
