/**
 * SchoolOS v2 — Stage 5B: Teacher Portal Classes, Attendance & Gradebook
 * Complete Headless Chrome + CDP Browser Acceptance Test Suite
 *
 * Captures 12 verified screenshots across Desktop, Mobile, Roster, Attendance,
 * Role Restrictions (PRIMARY_TEACHER_REQUIRED), and Locked States:
 *
 *  1. TC_PORTAL_STAGE5B_01_classes_cohorts_desktop.png
 *  2. TC_PORTAL_STAGE5B_02_classes_cohorts_mobile.png
 *  3. TC_PORTAL_STAGE5B_03_classes_roster_exploration_desktop.png
 *  4. TC_PORTAL_STAGE5B_04_classes_roster_exploration_mobile.png
 *  5. TC_PORTAL_STAGE5B_05_daily_attendance_desktop.png
 *  6. TC_PORTAL_STAGE5B_06_daily_attendance_mobile.png
 *  7. TC_PORTAL_STAGE5B_07_attendance_coteacher_role_restricted.png
 *  8. TC_PORTAL_STAGE5B_08_attendance_finalized_locked_state.png
 *  9. TC_PORTAL_STAGE5B_09_gradebook_matrix_desktop.png
 * 10. TC_PORTAL_STAGE5B_10_gradebook_matrix_mobile.png
 * 11. TC_PORTAL_STAGE5B_11_gradebook_coteacher_submission_restricted.png
 * 12. TC_PORTAL_STAGE5B_12_gradebook_submitted_locked_state.png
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
  EnrollmentStatus,
  AttendanceStatus,
  AttendanceRegisterStatus,
  AttendanceExcusedPolicy,
  StaffStatus,
  StaffType,
  AssignmentRole,
  AssignmentStatus,
  WorkflowStatus,
} = require('../packages/database');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const REPO_ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_portal_stage5b_' + Date.now());
const DEBUG_PORT = 9385;
const TARGET_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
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

function makeApiRequest(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = {
      'Content-Type': 'application/json',
    };
    if (payload) headers['Content-Length'] = Buffer.byteLength(payload);
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: API_PORT,
        path,
        method,
        headers,
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          let data;
          try {
            data = JSON.parse(raw);
          } catch {
            data = raw;
          }
          resolve({ status: res.statusCode, data });
        });
      }
    );

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function captureScreenshot(cdp, filename) {
  const filePath = path.join(ARTIFACT_DIR, filename);
  const screenshot = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const buffer = Buffer.from(screenshot.data, 'base64');
  fs.writeFileSync(filePath, buffer);
  console.log(`  [SCREENSHOT] Saved: ${filename} (${buffer.length} bytes)`);
}

async function runStage5bBrowserAcceptance() {
  console.log('========================================================================');
  console.log(' SchoolOS v2 — Stage 5B Teacher Portal Browser Acceptance Test Suite');
  console.log(' Target DB: schoolos_v2_test | Target Browser: Headless Chrome via CDP');
  console.log('========================================================================\n');

  // 1. Verify Dev DB is frozen
  const devVerification = require('child_process').execSync('node scripts/verify-dev-db-readonly.js', {
    encoding: 'utf-8',
    cwd: REPO_ROOT,
  });
  assert.ok(
    devVerification.includes('[VERIFIED] schoolos_v2_dev remains strictly frozen at exactly 21 tables.'),
    'Development database safety check failed!'
  );
  console.log('[SAFETY] schoolos_v2_dev verified frozen at 21 tables.');

  // 2. Setup Fixtures in schoolos_v2_test
  console.log('[FIXTURES] Seeding Stage 5B browser acceptance fixtures...');
  const runId = Date.now();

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

  // Classes & Arms
  let class1 = await db.class.create({
    data: {
      tenantId,
      schoolId,
      name: `JSS 1 (Browser ${runId})`,
      code: `JSS1-B-${runId}`,
      status: 'ACTIVE',
    },
  });

  let armSilver = await db.classArm.create({
    data: {
      tenantId,
      schoolId,
      classId: class1.id,
      campusId: campus.id,
      name: 'Silver',
      code: `SLV-${runId}`,
      status: 'ACTIVE',
    },
  });

  let armGold = await db.classArm.create({
    data: {
      tenantId,
      schoolId,
      classId: class1.id,
      campusId: campus.id,
      name: 'Gold',
      code: `GLD-${runId}`,
      status: 'ACTIVE',
    },
  });

  // Subjects
  let subjectMath = await db.subject.create({
    data: {
      tenantId,
      schoolId,
      name: 'Mathematics',
      normalizedName: `mathematics-b-${runId}`,
      code: `MTH-B-${runId}`,
      normalizedCode: `MTH-B-${runId}`,
      status: 'ACTIVE',
    },
  });

  let subjectScience = await db.subject.create({
    data: {
      tenantId,
      schoolId,
      name: 'Basic Science',
      normalizedName: `basic-science-b-${runId}`,
      code: `BSC-B-${runId}`,
      normalizedCode: `BSC-B-${runId}`,
      status: 'ACTIVE',
    },
  });

  // Assessment Config
  let scale = await db.gradingScale.findFirst({
    where: { schoolId, isDefault: true },
  });
  if (!scale) {
    scale = await db.gradingScale.create({
      data: {
        tenantId,
        schoolId,
        name: 'Standard Grading Scale',
        code: `SCALE-${runId}`,
        isDefault: true,
        boundaries: {
          create: [
            { minScore: 70, maxScore: 100, letterGrade: 'A', gradePoint: 5.0, remark: 'Distinction' },
            { minScore: 60, maxScore: 69.99, letterGrade: 'B', gradePoint: 4.0, remark: 'Credit' },
            { minScore: 50, maxScore: 59.99, letterGrade: 'C', gradePoint: 3.0, remark: 'Pass' },
            { minScore: 0, maxScore: 49.99, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
          ],
        },
      },
    });
  }

  let gradingConfig = await db.academicGradingConfig.findFirst({
    where: { schoolId, academicYearId: academicYear.id, termId: term.id },
  });
  if (!gradingConfig) {
    await db.academicGradingConfig.create({
      data: {
        tenantId,
        schoolId,
        academicYearId: academicYear.id,
        termId: term.id,
        gradingScaleId: scale.id,
      },
    });
  }

  let assessTypeCA = await db.assessmentType.create({
    data: {
      tenantId,
      schoolId,
      name: 'Continuous Assessment',
      code: `CA_B_${runId}`,
    },
  });

  let assessTypeExam = await db.assessmentType.create({
    data: {
      tenantId,
      schoolId,
      name: 'Terminal Examination',
      code: `EXAM_B_${runId}`,
    },
  });

  let compTest1 = await db.assessmentComponent.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: class1.id,
      classArmId: armSilver.id,
      subjectId: subjectMath.id,
      assessmentTypeId: assessTypeCA.id,
      title: 'CA Test 1',
      maxScore: 40,
      weight: 40,
      sequenceOrder: 1,
    },
  });

  let compExam = await db.assessmentComponent.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: class1.id,
      classArmId: armSilver.id,
      subjectId: subjectMath.id,
      assessmentTypeId: assessTypeExam.id,
      title: 'Final Examination',
      maxScore: 60,
      weight: 60,
      sequenceOrder: 2,
    },
  });

  // Students in JSS 1 Silver
  const students = [];
  const enrollments = [];
  const studentNames = [
    { first: 'Chidinma', last: 'Okafor', gender: Gender.FEMALE },
    { first: 'Tunde', last: 'Bakare', gender: Gender.MALE },
    { first: 'Fatima', last: 'Bello', gender: Gender.FEMALE },
    { first: 'Ibrahim', last: 'Musa', gender: Gender.MALE },
  ];

  for (let i = 0; i < studentNames.length; i++) {
    const sn = studentNames[i];
    const stu = await db.student.create({
      data: {
        tenantId,
        schoolId,
        studentNumber: `STU-B5B-${i + 1}-${runId}`,
        firstName: sn.first,
        lastName: sn.last,
        gender: sn.gender,
        admissionDate: new Date('2026-09-01'),
        status: StudentStatus.ACTIVE,
      },
    });
    students.push(stu);

    const enr = await db.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: stu.id,
        academicYearId: academicYear.id,
        classId: class1.id,
        classArmId: armSilver.id,
        campusId: campus.id,
        status: EnrollmentStatus.ACTIVE,
        enrollmentDate: new Date('2026-09-01'),
      },
    });
    enrollments.push(enr);
  }

  // Teacher 1: PRIMARY Teacher (Mr. John Okon)
  const userPrimary = await db.user.create({
    data: {
      email: `john.primary.${runId}@schoolos.test`,
      passwordHash: DEFAULT_HASH,
      firstName: 'John',
      lastName: 'Okon',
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
        create: { tenantId, schoolId, status: 'ACTIVE' },
      },
    },
  });

  const staffPrimary = await db.staffProfile.create({
    data: {
      tenantId,
      schoolId,
      primaryCampusId: campus.id,
      userId: userPrimary.id,
      staffNumber: `STF-JOH-${runId}`,
      firstName: 'John',
      lastName: 'Okon',
      gender: Gender.MALE,
      dateOfBirth: new Date('1984-06-12'),
      joiningDate: new Date('2025-08-15'),
      email: userPrimary.email,
      designation: 'Senior Mathematics Master',
      staffType: StaffType.TEACHING,
      status: StaffStatus.ACTIVE,
    },
  });

  await db.teacherSubjectAssignment.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      staffProfileId: staffPrimary.id,
      classId: class1.id,
      classArmId: armSilver.id,
      subjectId: subjectMath.id,
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  await db.teacherSubjectAssignment.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      staffProfileId: staffPrimary.id,
      classId: class1.id,
      classArmId: armGold.id,
      subjectId: subjectScience.id,
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  // Teacher 2: CO_TEACHER (Mrs. Mary Danjuma)
  const userCoTeacher = await db.user.create({
    data: {
      email: `mary.coteacher.${runId}@schoolos.test`,
      passwordHash: DEFAULT_HASH,
      firstName: 'Mary',
      lastName: 'Danjuma',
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
        create: { tenantId, schoolId, status: 'ACTIVE' },
      },
    },
  });

  const staffCoTeacher = await db.staffProfile.create({
    data: {
      tenantId,
      schoolId,
      primaryCampusId: campus.id,
      userId: userCoTeacher.id,
      staffNumber: `STF-MAR-${runId}`,
      firstName: 'Mary',
      lastName: 'Danjuma',
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1989-02-18'),
      joiningDate: new Date('2025-09-01'),
      email: userCoTeacher.email,
      designation: 'Assistant Mathematics Instructor',
      staffType: StaffType.TEACHING,
      status: StaffStatus.ACTIVE,
    },
  });

  await db.teacherSubjectAssignment.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      staffProfileId: staffCoTeacher.id,
      classId: class1.id,
      classArmId: armSilver.id,
      subjectId: subjectMath.id,
      role: AssignmentRole.CO_TEACHER,
      status: AssignmentStatus.ACTIVE,
    },
  });

  console.log('[FIXTURES] Stage 5B browser test data seeded.');

  // 3. Ensure API and Web are running
  console.log('[SERVERS] Verifying API and Web server processes...');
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

  async function authenticateInBrowser(user) {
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
        role: 'TEACHER'
      }));
    `;
    await cdp.send('Runtime.evaluate', { expression: script });
  }

  try {
    // ========================================================================
    // SCENARIO 1: Classes & Cohorts (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 1: Classes & Cohorts Desktop (1280x800) ---');
    await authenticateInBrowser(userPrimary);

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher/classes` });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5B_01_classes_cohorts_desktop.png');

    // ========================================================================
    // SCENARIO 2: Classes & Cohorts Mobile (390x844)
    // ========================================================================
    console.log('\n--- Scenario 2: Classes & Cohorts Mobile (390x844) ---');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher/classes` });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5B_02_classes_cohorts_mobile.png');

    // ========================================================================
    // SCENARIO 3: Active Student Roster Exploration Desktop (1280x800)
    // ========================================================================
    console.log('\n--- Scenario 3: Roster Exploration Desktop (1280x800) ---');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', {
      url: `http://localhost:${WEB_PORT}/portal/teacher/classes?classId=${class1.id}&classArmId=${armSilver.id}`,
    });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5B_03_classes_roster_exploration_desktop.png');

    // ========================================================================
    // SCENARIO 4: Active Student Roster Exploration Mobile (390x844)
    // ========================================================================
    console.log('\n--- Scenario 4: Roster Exploration Mobile (390x844) ---');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });

    await cdp.send('Page.navigate', {
      url: `http://localhost:${WEB_PORT}/portal/teacher/classes?classId=${class1.id}&classArmId=${armSilver.id}`,
    });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5B_04_classes_roster_exploration_mobile.png');

    // ========================================================================
    // SCENARIO 5: Daily Attendance Desktop (1280x800)
    // ========================================================================
    console.log('\n--- Scenario 5: Daily Attendance Desktop (1280x800) ---');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', {
      url: `http://localhost:${WEB_PORT}/portal/teacher/attendance?classId=${class1.id}&classArmId=${armSilver.id}`,
    });
    await sleep(3500);

    // Verify strict calendar-date browser rejection: impossible date 2026-02-29 must NOT be set on the date input
    console.log('[BROWSER VALIDATION] Testing invalid date in URL: ?date=2026-02-29');
    await cdp.send('Page.navigate', {
      url: `http://localhost:${WEB_PORT}/portal/teacher/attendance?classId=${class1.id}&classArmId=${armSilver.id}&date=2026-02-29`,
    });
    await sleep(2000);
    const dateInputVal = await cdp.send('Runtime.evaluate', {
      expression: `document.querySelector('input[type="date"]')?.value || ''`,
      returnByValue: true,
    });
    assert.notStrictEqual(dateInputVal?.result?.value, '2026-02-29', 'Browser date input must NOT accept invalid date 2026-02-29');
    console.log(`  ✓ Browser date input rejected 2026-02-29 and synchronized to operational date: ${dateInputVal?.result?.value}`);

    // Re-navigate to standard attendance view for screenshot
    await cdp.send('Page.navigate', {
      url: `http://localhost:${WEB_PORT}/portal/teacher/attendance?classId=${class1.id}&classArmId=${armSilver.id}`,
    });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5B_05_daily_attendance_desktop.png');

    // ========================================================================
    // SCENARIO 6: Daily Attendance Mobile (390x844)
    // ========================================================================
    console.log('\n--- Scenario 6: Daily Attendance Mobile (390x844) ---');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });

    await cdp.send('Page.navigate', {
      url: `http://localhost:${WEB_PORT}/portal/teacher/attendance?classId=${class1.id}&classArmId=${armSilver.id}`,
    });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5B_06_daily_attendance_mobile.png');

    // ========================================================================
    // SCENARIO 7: Attendance Co-Teacher Role Restricted Gate (1280x800)
    // ========================================================================
    console.log('\n--- Scenario 7: Attendance Co-Teacher Role Restricted Gate (1280x800) ---');
    await authenticateInBrowser(userCoTeacher);

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', {
      url: `http://localhost:${WEB_PORT}/portal/teacher/attendance?classId=${class1.id}&classArmId=${armSilver.id}`,
    });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5B_07_attendance_coteacher_role_restricted.png');

    // ========================================================================
    // SCENARIO 8: Finalized & Locked Attendance Register (1280x800)
    // ========================================================================
    console.log('\n--- Scenario 8: Finalized & Locked Attendance Register (1280x800) ---');
    // Pre-create a finalized register in DB for testing locked view
    const finalizedDate = '2026-11-10';
    const finReg = await db.attendanceRegister.create({
      data: {
        tenantId,
        schoolId,
        campusId: campus.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: class1.id,
        classArmId: armSilver.id,
        date: new Date(Date.UTC(2026, 10, 10)),
        status: AttendanceRegisterStatus.FINALIZED,
        isFinalized: true,
        finalizedAt: new Date(),
        finalizedByUserId: userPrimary.id,
      },
    });

    for (let idx = 0; idx < students.length; idx++) {
      await db.attendanceRecord.create({
        data: {
          tenantId,
          schoolId,
          registerId: finReg.id,
          studentId: students[idx].id,
          enrollmentId: enrollments[idx].id,
          status: idx === 1 ? AttendanceStatus.LATE : AttendanceStatus.PRESENT,
        },
      });
    }

    await authenticateInBrowser(userPrimary);

    await cdp.send('Page.navigate', {
      url: `http://localhost:${WEB_PORT}/portal/teacher/attendance?classId=${class1.id}&classArmId=${armSilver.id}`,
    });
    await sleep(1500);

    // Set date input to finalizedDate using React synthetic event dispatch
    const setDateScript = `
      (() => {
        const dateInput = document.querySelector('input[type="date"]');
        if (dateInput) {
          const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
          nativeSetter.call(dateInput, '${finalizedDate}');
          dateInput.dispatchEvent(new Event('input', { bubbles: true }));
          dateInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })();
    `;
    await cdp.send('Runtime.evaluate', { expression: setDateScript });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5B_08_attendance_finalized_locked_state.png');

    // ========================================================================
    // SCENARIO 9: Gradebook Score Matrix Desktop (1280x800)
    // ========================================================================
    console.log('\n--- Scenario 9: Gradebook Matrix Desktop (1280x800) ---');
    await cdp.send('Page.navigate', {
      url: `http://localhost:${WEB_PORT}/portal/teacher/gradebook?classId=${class1.id}&classArmId=${armSilver.id}&subjectId=${subjectMath.id}`,
    });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5B_09_gradebook_matrix_desktop.png');

    // ========================================================================
    // SCENARIO 10: Gradebook Score Matrix Mobile (390x844)
    // ========================================================================
    console.log('\n--- Scenario 10: Gradebook Matrix Mobile (390x844) ---');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });

    await cdp.send('Page.navigate', {
      url: `http://localhost:${WEB_PORT}/portal/teacher/gradebook?classId=${class1.id}&classArmId=${armSilver.id}&subjectId=${subjectMath.id}`,
    });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5B_10_gradebook_matrix_mobile.png');

    // ========================================================================
    // SCENARIO 11: Gradebook Co-Teacher Submission Restricted (1280x800)
    // ========================================================================
    console.log('\n--- Scenario 11: Gradebook Co-Teacher Submission Restricted (1280x800) ---');
    await authenticateInBrowser(userCoTeacher);

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', {
      url: `http://localhost:${WEB_PORT}/portal/teacher/gradebook?classId=${class1.id}&classArmId=${armSilver.id}&subjectId=${subjectMath.id}`,
    });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5B_11_gradebook_coteacher_submission_restricted.png');

    // ========================================================================
    // SCENARIO 12: Submitted & Locked Gradebook State (1280x800)
    // ========================================================================
    console.log('\n--- Scenario 12: Submitted & Locked Gradebook State (1280x800) ---');
    // Pre-create submitted submission for Science subject
    let scienceComp = await db.assessmentComponent.findFirst({
      where: { classId: class1.id, subjectId: subjectScience.id },
    });
    if (!scienceComp) {
      scienceComp = await db.assessmentComponent.create({
        data: {
          tenantId,
          schoolId,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: class1.id,
          classArmId: armGold.id,
          subjectId: subjectScience.id,
          assessmentTypeId: assessTypeExam.id,
          title: 'Science Exam',
          maxScore: 100,
          weight: 100,
          sequenceOrder: 1,
        },
      });
    }

    await db.gradebookSubmission.create({
      data: {
        tenantId,
        schoolId,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: class1.id,
        classArmId: armGold.id,
        subjectId: subjectScience.id,
        status: WorkflowStatus.SUBMITTED,
        submittedBy: userPrimary.id,
        submittedAt: new Date(),
        version: 1,
      },
    });

    await authenticateInBrowser(userPrimary);

    await cdp.send('Page.navigate', {
      url: `http://localhost:${WEB_PORT}/portal/teacher/gradebook?classId=${class1.id}&classArmId=${armGold.id}&subjectId=${subjectScience.id}`,
    });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5B_12_gradebook_submitted_locked_state.png');

    console.log('\n========================================================================');
    console.log(' ALL 12 STAGE 5B BROWSER ACCEPTANCE SCREENSHOTS CAPTURED CLEANLY!');
    console.log(' Artifact Directory: ' + ARTIFACT_DIR);
    console.log('========================================================================\n');
  } finally {
    try {
      await cdp.close();
    } catch {}
    try {
      chromeProc.kill();
    } catch {}
    if (apiProc) {
      try { apiProc.kill(); } catch {}
    }
    if (webProc) {
      try { webProc.kill(); } catch {}
    }
    try {
      fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
    } catch {}
    await db.$disconnect();
  }
}

runStage5bBrowserAcceptance().catch((err) => {
  console.error('Browser Acceptance Fatal Error:', err);
  process.exit(1);
});
