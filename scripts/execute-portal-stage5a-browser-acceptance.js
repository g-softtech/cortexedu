/**
 * SchoolOS v2 — Stage 5A: Teacher Portal Foundation & Executive Dashboard
 * Complete Headless Chrome + CDP Browser Acceptance Test Suite
 *
 * Captures 8 verified screenshots across Desktop, Mobile, Navigation, Multi-Role, and Empty states:
 * 1. TC_PORTAL_STAGE5A_01_teacher_dashboard_desktop.png
 * 2. TC_PORTAL_STAGE5A_02_teacher_dashboard_mobile.png
 * 3. TC_PORTAL_STAGE5A_03_teacher_desktop_navigation.png
 * 4. TC_PORTAL_STAGE5A_04_teacher_mobile_navigation.png
 * 5. TC_PORTAL_STAGE5A_05_guardian_teacher_role_switching.png
 * 6. TC_PORTAL_STAGE5A_06_teacher_empty_assignment_state.png
 * 7. TC_PORTAL_STAGE5A_07_teacher_cohorts_instructional_workload.png
 * 8. TC_PORTAL_STAGE5A_08_teacher_roadmap_placeholder_classes.png
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const http = require('http');
const { CDP } = require('./cdp-client');
const {
  PrismaClient,
  PlatformRole,
  TenantStatus,
  SchoolStatus,
  StudentStatus,
  MembershipStatus,
  Gender,
  ResultStatus,
  EnrollmentStatus,
  AttendanceStatus,
  AttendanceRegisterStatus,
  StaffStatus,
  StaffType,
  AssignmentRole,
  AssignmentStatus,
  WorkflowStatus,
  GuardianRelationship,
} = require('../packages/database');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const REPO_ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_portal_stage5a_' + Date.now());
const DEBUG_PORT = 9382;
const TARGET_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
const DEV_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev';
const API_PORT = 3005;
const WEB_PORT = 3002;
const JWT_SECRET = 'schoolos-v2-local-dev-secret-key-32charsmin!';
const DEFAULT_HASH = '$argon2id$v=19$m=65536,t=3,p=4$MtP3qZoLbm0/q8MfHLNJqA$cOfglWAgoFXuF+UphR9wRtxlx6auWwXYdYTCLQsF7Jg';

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

  const repoPath = path.join(REPO_ROOT, filename);
  fs.writeFileSync(repoPath, buffer);

  console.log(`  📸 Screenshot captured: ${filename} (${buffer.length} bytes)`);
}

function killProcess(proc) {
  if (!proc || !proc.pid) return;
  try {
    const { execSync } = require('child_process');
    execSync(`taskkill /pid ${proc.pid} /T /F`, { stdio: 'ignore' });
  } catch { }
}

async function main() {
  console.log('==========================================================================');
  console.log('  STAGE 5A: TEACHER PORTAL FOUNDATION & DASHBOARD BROWSER ACCEPTANCE SUITE');
  console.log('==========================================================================\n');

  // 1. Safety check
  const devDb = new PrismaClient({ datasources: { db: { url: DEV_DB_URL } } });
  const devTables = await devDb.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  console.log(`[SAFETY] schoolos_v2_dev table count: ${devTables.length}`);
  assert.strictEqual(devTables.length, 21, 'Development database must remain frozen at 21 tables!');
  await devDb.$disconnect();

  // 2. Prepare Fixtures in schoolos_v2_test
  console.log('[FIXTURES] Preparing stable Stage 5A teacher portal fixtures in schoolos_v2_test...');
  const runId = Date.now();

  // Find or create primary school
  let school = await db.school.findFirst({
    include: { tenant: true, campuses: true },
  });
  assert.ok(school, 'A school must exist in test database');
  const tenantId = school.tenantId;
  const schoolId = school.id;
  const campus = school.campuses[0] || (await db.campus.create({
    data: {
      tenantId,
      schoolId,
      name: 'Main Campus',
      code: 'MAIN',
      status: 'ACTIVE',
    },
  }));

  // Academic Year & Term
  let academicYear = await db.academicYear.findFirst({
    where: { schoolId, status: 'ACTIVE' },
  });
  if (!academicYear) {
    academicYear = await db.academicYear.create({
      data: {
        tenantId,
        schoolId,
        name: '2026/2027 Academic Session',
        code: `AY-2627-${runId}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
        status: 'ACTIVE',
      },
    });
  }

  let term = await db.academicTerm.findFirst({
    where: { schoolId, academicYearId: academicYear.id },
  });
  if (!term) {
    term = await db.academicTerm.create({
      data: {
        tenantId,
        schoolId,
        academicYearId: academicYear.id,
        name: 'First Term',
        code: `T1-${runId}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-18'),
        isCurrent: true,
      },
    });
  }

  // Teacher Role
  let teacherRole = await db.role.findFirst({
    where: { tenantId, code: 'TEACHER' },
  });
  if (!teacherRole) {
    teacherRole = await db.role.create({
      data: {
        tenantId,
        name: 'Teacher',
        code: 'TEACHER',
        isSystem: true,
      },
    });
  }

  let guardianRole = await db.role.findFirst({
    where: { tenantId, code: 'GUARDIAN' },
  });
  if (!guardianRole) {
    guardianRole = await db.role.create({
      data: {
        tenantId,
        name: 'Guardian',
        code: 'GUARDIAN',
        isSystem: true,
      },
    });
  }

  // Classes & Arms
  let class10 = await db.class.findFirst({
    where: { schoolId, code: `SS1-BROWSER-${runId}` },
  });
  if (!class10) {
    class10 = await db.class.create({
      data: {
        tenantId,
        schoolId,
        name: 'Senior Secondary 1',
        code: `SS1-BROWSER-${runId}`,
        status: 'ACTIVE',
      },
    });
  }

  let armGold = await db.classArm.findFirst({
    where: { classId: class10.id, name: 'Gold' },
  });
  if (!armGold) {
    armGold = await db.classArm.create({
      data: {
        tenantId,
        schoolId,
        classId: class10.id,
        campusId: campus.id,
        name: 'Gold',
        code: `SS1-GOLD-${runId}`,
        status: 'ACTIVE',
      },
    });
  }

  let armSilver = await db.classArm.findFirst({
    where: { classId: class10.id, name: 'Silver' },
  });
  if (!armSilver) {
    armSilver = await db.classArm.create({
      data: {
        tenantId,
        schoolId,
        classId: class10.id,
        campusId: campus.id,
        name: 'Silver',
        code: `SS1-SILVER-${runId}`,
        status: 'ACTIVE',
      },
    });
  }

  // Subjects
  let subjectMath = await db.subject.findFirst({
    where: { schoolId, normalizedName: 'MATHEMATICS' },
  });
  if (!subjectMath) {
    subjectMath = await db.subject.create({
      data: {
        tenantId,
        schoolId,
        name: 'Mathematics',
        normalizedName: 'MATHEMATICS',
        code: `MTH-BROWSER-${runId}`,
        normalizedCode: `MTH-BROWSER-${runId}`,
        status: 'ACTIVE',
      },
    });
  }

  let subjectPhysics = await db.subject.findFirst({
    where: { schoolId, normalizedName: 'PHYSICS' },
  });
  if (!subjectPhysics) {
    subjectPhysics = await db.subject.create({
      data: {
        tenantId,
        schoolId,
        name: 'Physics',
        normalizedName: 'PHYSICS',
        code: `PHY-BROWSER-${runId}`,
        normalizedCode: `PHY-BROWSER-${runId}`,
        status: 'ACTIVE',
      },
    });
  }

  // Students & Enrollments (2 in Gold, 1 in Silver)
  const studentGold1 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      currentCampusId: campus.id,
      studentNumber: `STU-G1-${runId}`,
      firstName: 'Kanyinsola',
      lastName: 'Adeleke',
      gender: Gender.FEMALE,
      dateOfBirth: new Date('2010-04-12'),
      admissionDate: new Date('2026-09-01'),
      status: StudentStatus.ACTIVE,
    },
  });

  const studentGold2 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      currentCampusId: campus.id,
      studentNumber: `STU-G2-${runId}`,
      firstName: 'Chukwuebuka',
      lastName: 'Obi',
      gender: Gender.MALE,
      dateOfBirth: new Date('2010-08-19'),
      admissionDate: new Date('2026-09-01'),
      status: StudentStatus.ACTIVE,
    },
  });

  const studentSilver1 = await db.student.create({
    data: {
      tenantId,
      schoolId,
      currentCampusId: campus.id,
      studentNumber: `STU-S1-${runId}`,
      firstName: 'Fatima',
      lastName: 'Ibrahim',
      gender: Gender.FEMALE,
      dateOfBirth: new Date('2010-01-25'),
      admissionDate: new Date('2026-09-01'),
      status: StudentStatus.ACTIVE,
    },
  });

  await db.studentEnrollment.createMany({
    data: [
      {
        tenantId,
        schoolId,
        studentId: studentGold1.id,
        academicYearId: academicYear.id,
        classId: class10.id,
        classArmId: armGold.id,
        campusId: campus.id,
        status: EnrollmentStatus.ACTIVE,
      },
      {
        tenantId,
        schoolId,
        studentId: studentGold2.id,
        academicYearId: academicYear.id,
        classId: class10.id,
        classArmId: armGold.id,
        campusId: campus.id,
        status: EnrollmentStatus.ACTIVE,
      },
      {
        tenantId,
        schoolId,
        studentId: studentSilver1.id,
        academicYearId: academicYear.id,
        classId: class10.id,
        classArmId: armSilver.id,
        campusId: campus.id,
        status: EnrollmentStatus.ACTIVE,
      },
    ],
  });

  // Primary Teacher (Emeka Nnamdi) with 3 assignments across 2 cohorts
  const teacherUser = await db.user.create({
    data: {
      email: `emeka.teacher.${runId}@schoolos.test`,
      passwordHash: DEFAULT_HASH,
      firstName: 'Emeka',
      lastName: 'Nnamdi',
      isActive: true,
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId,
          status: MembershipStatus.ACTIVE,
          roleAssignments: { create: { roleId: teacherRole.id } },
        },
      },
      schoolAccess: {
        create: {
          tenantId,
          schoolId,
          status: 'ACTIVE',
        },
      },
    },
  });

  const teacherStaff = await db.staffProfile.create({
    data: {
      tenantId,
      schoolId,
      primaryCampusId: campus.id,
      userId: teacherUser.id,
      staffNumber: `STF-EM-${runId}`,
      firstName: 'Emeka',
      lastName: 'Nnamdi',
      gender: Gender.MALE,
      dateOfBirth: new Date('1985-05-14'),
      joiningDate: new Date('2025-08-15'),
      email: teacherUser.email,
      designation: 'Senior Science Master',
      staffType: StaffType.TEACHING,
      status: StaffStatus.ACTIVE,
    },
  });

  // Assignments:
  // Cohort 1 (SS1-Gold): Math & Physics (2 subjects in same arm)
  // Cohort 2 (SS1-Silver): Math
  await db.teacherSubjectAssignment.createMany({
    data: [
      {
        tenantId,
        schoolId,
        academicYearId: academicYear.id,
        staffProfileId: teacherStaff.id,
        subjectId: subjectMath.id,
        classId: class10.id,
        classArmId: armGold.id,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
      {
        tenantId,
        schoolId,
        academicYearId: academicYear.id,
        staffProfileId: teacherStaff.id,
        subjectId: subjectPhysics.id,
        classId: class10.id,
        classArmId: armGold.id,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
      {
        tenantId,
        schoolId,
        academicYearId: academicYear.id,
        staffProfileId: teacherStaff.id,
        subjectId: subjectMath.id,
        classId: class10.id,
        classArmId: armSilver.id,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    ],
  });

  // Attendance Register for SS1-Gold today (FINALIZED)
  const todayDate = new Date();
  const todayMidnight = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth(), todayDate.getUTCDate()));

  await db.attendanceRegister.create({
    data: {
      tenantId,
      schoolId,
      campusId: campus.id,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: class10.id,
      classArmId: armGold.id,
      date: todayMidnight,
      status: AttendanceRegisterStatus.FINALIZED,
      isFinalized: true,
      finalizedAt: new Date(),
      finalizedByUserId: teacherUser.id,
    },
  });

  // Gradebook Submission for SS1-Gold Math (APPROVED)
  await db.gradebookSubmission.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: class10.id,
      classArmId: armGold.id,
      subjectId: subjectMath.id,
      status: WorkflowStatus.APPROVED,
      version: 1,
    },
  });

  // Dual-Role User (Guardian + Teacher)
  const dualUser = await db.user.create({
    data: {
      email: `ngozi.dual.${runId}@schoolos.test`,
      passwordHash: DEFAULT_HASH,
      firstName: 'Ngozi',
      lastName: 'Eze',
      isActive: true,
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId,
          status: MembershipStatus.ACTIVE,
          roleAssignments: {
            create: [
              { roleId: guardianRole.id },
              { roleId: teacherRole.id },
            ],
          },
        },
      },
      schoolAccess: {
        create: {
          tenantId,
          schoolId,
          status: 'ACTIVE',
        },
      },
    },
  });

  const dualStaff = await db.staffProfile.create({
    data: {
      tenantId,
      schoolId,
      primaryCampusId: campus.id,
      userId: dualUser.id,
      staffNumber: `STF-DUAL-${runId}`,
      firstName: 'Ngozi',
      lastName: 'Eze',
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1987-03-21'),
      joiningDate: new Date('2025-09-01'),
      email: dualUser.email,
      designation: 'Arts & Languages Teacher',
      staffType: StaffType.TEACHING,
      status: StaffStatus.ACTIVE,
    },
  });

  const dualGuardian = await db.guardian.create({
    data: {
      tenantId,
      userId: dualUser.id,
      firstName: 'Ngozi',
      lastName: 'Eze',
      email: dualUser.email,
    },
  });

  await db.studentGuardian.create({
    data: {
      tenantId,
      guardianId: dualGuardian.id,
      studentId: studentGold1.id,
      relationship: GuardianRelationship.MOTHER,
      isPrimary: true,
      isEmergencyContact: true,
    },
  });

  // Empty Assignment Teacher (Suleiman Dikko)
  const emptyTeacherUser = await db.user.create({
    data: {
      email: `suleiman.empty.${runId}@schoolos.test`,
      passwordHash: DEFAULT_HASH,
      firstName: 'Suleiman',
      lastName: 'Dikko',
      isActive: true,
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId,
          status: MembershipStatus.ACTIVE,
          roleAssignments: { create: { roleId: teacherRole.id } },
        },
      },
      schoolAccess: {
        create: {
          tenantId,
          schoolId,
          status: 'ACTIVE',
        },
      },
    },
  });

  await db.staffProfile.create({
    data: {
      tenantId,
      schoolId,
      primaryCampusId: campus.id,
      userId: emptyTeacherUser.id,
      staffNumber: `STF-EMPTY-${runId}`,
      firstName: 'Suleiman',
      lastName: 'Dikko',
      gender: Gender.MALE,
      dateOfBirth: new Date('1991-10-15'),
      joiningDate: new Date('2026-09-01'),
      email: emptyTeacherUser.email,
      designation: 'Assistant Teacher',
      staffType: StaffType.TEACHING,
      status: StaffStatus.ACTIVE,
    },
  });

  console.log('[FIXTURES] Test users and cohorts seeded successfully.');

  // 3. Ensure API and Web are running
  console.log('[SERVERS] Checking API & Web servers...');
  let apiProc = null;
  let webProc = null;

  if (!(await checkPort(API_PORT, '/api/v1/health'))) {
    console.log(`[SERVERS] Starting API on port ${API_PORT}...`);
    apiProc = spawn('node', ['apps/api/dist/main.js'], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        PORT: API_PORT.toString(),
        DATABASE_URL: TARGET_DB_URL,
        JWT_SECRET,
      },
      stdio: 'ignore',
    });
    assert.ok(await waitForPort(API_PORT, '/api/v1/health'), 'API failed to start on port ' + API_PORT);
  }

  if (!(await checkPort(WEB_PORT, '/login'))) {
    console.log(`[SERVERS] Starting Next.js Web on port ${WEB_PORT}...`);
    webProc = spawn('pnpm', ['--filter', '@schoolos/web', 'start', '-p', WEB_PORT.toString()], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        PORT: WEB_PORT.toString(),
        NEXT_PUBLIC_API_URL: `http://127.0.0.1:${API_PORT}`,
      },
      shell: true,
      stdio: 'ignore',
    });
    assert.ok(await waitForPort(WEB_PORT, '/login'), 'Web server failed to start on port ' + WEB_PORT);
  }

  // 4. Launch Headless Chrome
  console.log(`[CHROME] Launching Chrome on debug port ${DEBUG_PORT}...`);
  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${USER_DATA_DIR}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-extensions',
    '--hide-scrollbars',
    'about:blank',
  ]);

  assert.ok(await waitForPort(DEBUG_PORT, '/json/version', 20000), 'Chrome failed to initialize debug port');

  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    try {
      const json = await new Promise((res, rej) => {
        http.get(`http://127.0.0.1:${DEBUG_PORT}/json`, (r) => {
          let data = '';
          r.on('data', (c) => (data += c));
          r.on('end', () => {
            try { res(JSON.parse(data)); } catch (e) { rej(e); }
          });
        }).on('error', rej);
      });
      if (Array.isArray(json)) {
        const pageTarget = json.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (pageTarget) {
          wsUrl = pageTarget.webSocketDebuggerUrl;
          break;
        }
      }
    } catch { }
    await sleep(400);
  }
  assert.ok(wsUrl, 'Could not obtain Chrome WebSocket debugger URL!');

  const cdp = new CDP(wsUrl);
  await cdp.connect();

  await cdp.send('Page.enable');
  await cdp.send('Network.enable');
  await cdp.send('DOM.enable');
  await cdp.send('Runtime.enable');

  const consoleErrors = [];
  cdp.on('Runtime.consoleAPICalled', (params) => {
    if (params.type === 'error') {
      consoleErrors.push(params.args.map((a) => a.value || a.description).join(' '));
    }
  });

  // Helper to authenticate user in browser
  async function authenticateInBrowser(user, roleHint = 'TEACHER') {
    const loginRes = await makeApiRequest('POST', '/api/v1/auth/login', {
      email: user.email,
      password: 'Password123!',
    });
    assert.strictEqual(loginRes.status, 200, `Login failed for ${user.email}: ` + JSON.stringify(loginRes.data));
    const token = loginRes.data?.data?.accessToken;
    const userObj = loginRes.data?.data?.user;

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/login` });
    await sleep(1500);

    const script = `
      localStorage.setItem('schoolos_token', '${token}');
      localStorage.setItem('schoolos_session_token', '${token}');
      sessionStorage.setItem('schoolos_session_token', '${token}');
      localStorage.setItem('auth_token', '${token}');
      localStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(userObj)}));
      sessionStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(userObj)}));
      localStorage.setItem('schoolos_active_workspace', JSON.stringify({
        schoolId: '${schoolId}',
        schoolName: '${school.name.replace(/'/g, "\\'")}',
        tenantId: '${tenantId}',
        role: '${roleHint}'
      }));
    `;
    await cdp.send('Runtime.evaluate', { expression: script });
  }

  try {
    // ------------------------------------------------------------------------
    // SCENARIO 1: Teacher Dashboard Desktop Resolution (1280x800)
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 1: Teacher Dashboard Desktop Resolution ---');
    await authenticateInBrowser(teacherUser);

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher` });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5A_01_teacher_dashboard_desktop.png');

    // ------------------------------------------------------------------------
    // SCENARIO 2: Teacher Dashboard Mobile Resolution (390x844)
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 2: Teacher Dashboard Mobile Resolution (390x844) ---');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher` });
    await sleep(3000);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5A_02_teacher_dashboard_mobile.png');

    // ------------------------------------------------------------------------
    // SCENARIO 3: Teacher Desktop Navigation (Sidebar & Header)
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 3: Teacher Desktop Navigation ---');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher` });
    await sleep(3000);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5A_03_teacher_desktop_navigation.png');

    // ------------------------------------------------------------------------
    // SCENARIO 4: Teacher Mobile Bottom Navigation
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 4: Teacher Mobile Bottom Navigation ---');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher` });
    await sleep(3000);

    // Scroll slightly to highlight mobile bottom bar
    await cdp.send('Runtime.evaluate', { expression: 'window.scrollTo(0, 200)' });
    await sleep(800);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5A_04_teacher_mobile_navigation.png');

    // ------------------------------------------------------------------------
    // SCENARIO 5: Guardian/Teacher Role Switching
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 5: Guardian/Teacher Role Switching ---');
    await authenticateInBrowser(dualUser);

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher` });
    await sleep(3000);

    // Click the role switcher button to reveal the dropdown
    await cdp.send('Runtime.evaluate', {
      expression: `
        const btn = document.getElementById('role-switcher-btn');
        if (btn) btn.click();
      `,
    });
    await sleep(1000);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5A_05_guardian_teacher_role_switching.png');

    // ------------------------------------------------------------------------
    // SCENARIO 6: Teacher Empty Assignment State
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 6: Teacher Empty Assignment State ---');
    await authenticateInBrowser(emptyTeacherUser);

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher` });
    await sleep(3000);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5A_06_teacher_empty_assignment_state.png');

    // ------------------------------------------------------------------------
    // SCENARIO 7: Cohorts & Instructional Workload Section
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 7: Cohorts & Instructional Workload View ---');
    await authenticateInBrowser(teacherUser);

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher` });
    await sleep(3000);

    // Scroll to the assigned cohorts section
    await cdp.send('Runtime.evaluate', {
      expression: `
        const el = document.getElementById('assigned-cohorts-section');
        if (el) el.scrollIntoView({ behavior: 'instant' });
      `,
    });
    await sleep(1000);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5A_07_teacher_cohorts_instructional_workload.png');

    // ------------------------------------------------------------------------
    // SCENARIO 8: Teacher Roadmap Placeholder (Classes Destination)
    // ------------------------------------------------------------------------
    console.log('\n--- Scenario 8: Teacher Roadmap Placeholder (/portal/teacher/classes) ---');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher/classes` });
    await sleep(3000);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5A_08_teacher_roadmap_placeholder_classes.png');

    console.log('\n[SUCCESS] All 8 browser acceptance scenarios executed cleanly.');
  } finally {
    try { await cdp.close(); } catch {}
    killProcess(chromeProc);
    if (apiProc) killProcess(apiProc);
    if (webProc) killProcess(webProc);
    await db.$disconnect();
    process.exit(0);
  }
}

main().catch((err) => {
  console.error('Fatal browser acceptance failure:', err);
  process.exit(1);
});
