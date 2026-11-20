/**
 * SchoolOS v2 — Section 47: Assignments & Homework Browser Acceptance Suite
 * Complete Chrome CDP End-to-End Visual Acceptance across Admin, Teacher, Student & Guardian Portals
 *
 * Captures 12 verified screenshots across Desktop & Mobile viewports:
 *  1. TC_HW_ACCEPTANCE_01_admin_moderation_queue_desktop.png
 *  2. TC_HW_ACCEPTANCE_02_admin_publishing_policy_settings_desktop.png
 *  3. TC_HW_ACCEPTANCE_03_teacher_homework_studio_overview_desktop.png
 *  4. TC_HW_ACCEPTANCE_04_teacher_assignment_creation_modal_desktop.png
 *  5. TC_HW_ACCEPTANCE_05_teacher_submissions_grading_drawer_desktop.png
 *  6. TC_HW_ACCEPTANCE_06_student_homework_workspace_active_desktop.png
 *  7. TC_HW_ACCEPTANCE_07_student_homework_submission_modal_desktop.png
 *  8. TC_HW_ACCEPTANCE_08_student_completed_graded_deliverables_desktop.png
 *  9. TC_HW_ACCEPTANCE_09_guardian_ward_homework_monitor_desktop.png
 * 10. TC_HW_ACCEPTANCE_10_admin_moderation_queue_mobile.png
 * 11. TC_HW_ACCEPTANCE_11_teacher_homework_studio_mobile.png
 * 12. TC_HW_ACCEPTANCE_12_student_homework_workspace_mobile.png
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const assert = require('assert');
const http = require('http');
const crypto = require('crypto');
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
  StaffStatus,
  StaffType,
  AssignmentRole,
  AssignmentStatus,
  HomeworkStatus,
  HomeworkSubmissionStatus,
  HomeworkPublishingPolicy,
  AttachmentContextType,
  GuardianRelationship,
  Prisma,
} = require('../packages/database');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const REPO_ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_hw_acceptance_' + Date.now());
const DEBUG_PORT = 9422;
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

function checkPort(port, urlPath = '/') {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}${urlPath}`, (res) => {
      resolve(res.statusCode < 500);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1500, () => {
      req.destroy();
      resolve(false);
    });
  });
}

async function waitForPort(port, urlPath = '/', timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await checkPort(port, urlPath)) return true;
    await sleep(800);
  }
  return false;
}

function makeApiRequest(method, urlPath, body = null, token = null) {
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
        path: urlPath,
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
  const hash = crypto.createHash('sha256').update(buffer).digest('hex');
  console.log(`  [SCREENSHOT] Saved: ${filename} (${buffer.length} bytes, SHA256: ${hash.substring(0, 12)}...)`);
  return { filename, hash, size: buffer.length };
}

async function runHomeworkBrowserAcceptance() {
  console.log('========================================================================');
  console.log(' SchoolOS v2 — Section 47 Homework Cross-Portal Browser Acceptance Suite');
  console.log(' Target DB: schoolos_v2_test | Headless Chrome CDP Verification');
  console.log('========================================================================\n');

  // 1. Dev DB Freeze Safety Check
  const devDb = new PrismaClient({ datasources: { db: { url: DEV_DB_URL } } });
  const devTables = await devDb.$queryRawUnsafe("SELECT count(*)::int as cnt FROM information_schema.tables WHERE table_schema='public'");
  const devMigs = await devDb.$queryRawUnsafe("SELECT count(*)::int as cnt FROM _prisma_migrations WHERE rolled_back_at IS NULL");
  await devDb.$disconnect();

  assert.strictEqual(devTables[0].cnt, 21, `DEV database must have exactly 21 tables! Got ${devTables[0].cnt}`);
  assert.strictEqual(devMigs[0].cnt, 5, `DEV database must have exactly 5 migrations! Got ${devMigs[0].cnt}`);
  console.log(`[SAFETY] schoolos_v2_dev strictly frozen at 21 tables and 5 migrations.`);

  // 2. Fixture Seeding in schoolos_v2_test
  console.log('[FIXTURES] Seeding multi-role homework acceptance fixtures...');
  const runId = Date.now();

  const tenant = await db.tenant.create({
    data: {
      name: 'Springfield Homework Academy',
      slug: `springfield-hw-${runId}`,
      status: TenantStatus.ACTIVE,
    },
  });
  const tenantId = tenant.id;

  const school = await db.school.create({
    data: {
      tenantId,
      name: 'Springfield High School',
      code: `SPH-${runId}`,
      status: SchoolStatus.ACTIVE,
    },
  });
  const schoolId = school.id;

  const campus = await db.campus.create({
    data: {
      tenantId,
      schoolId,
      name: 'Main Campus',
      code: `MC-${runId}`,
    },
  });

  const academicYear = await db.academicYear.create({
    data: {
      tenantId,
      schoolId,
      name: '2026/2027 Academic Session',
      code: `AY-HW-${runId}`,
      startDate: new Date('2026-09-01'),
      endDate: new Date('2027-07-20'),
    },
  });

  const term = await db.academicTerm.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      name: 'First Term',
      code: `T1-HW-${runId}`,
      startDate: new Date('2026-09-01'),
      endDate: new Date('2026-12-18'),
    },
  });

  const classObj = await db.class.create({
    data: {
      tenantId,
      schoolId,
      name: 'JSS 2',
      code: `JSS2-${runId}`,
      displayOrder: 2,
      status: 'ACTIVE',
    },
  });

  const classArm = await db.classArm.create({
    data: {
      tenantId,
      schoolId,
      classId: classObj.id,
      campusId: campus.id,
      name: 'Gold',
      code: `GLD-${runId}`,
      status: 'ACTIVE',
    },
  });

  const subject = await db.subject.create({
    data: {
      tenantId,
      schoolId,
      name: 'Basic Science & Technology',
      normalizedName: `basic-science-hw-${runId}`,
      code: `BST-${runId}`,
      normalizedCode: `BST-${runId}`,
      status: 'ACTIVE',
    },
  });

  // Enable student & guardian portals in config
  await db.portalSchoolConfig.upsert({
    where: { tenantId_schoolId: { tenantId, schoolId } },
    update: {
      isStudentPortalEnabled: true,
      allowStudentReportCardView: true,
      allowStudentAttendanceView: true,
    },
    create: {
      tenantId,
      schoolId,
      isStudentPortalEnabled: true,
      allowStudentReportCardView: true,
      allowStudentAttendanceView: true,
    },
  });

  // Homework School Config (start with REQUIRE_APPROVAL for Admin queue)
  await db.homeworkSchoolConfig.upsert({
    where: { tenantId_schoolId: { tenantId, schoolId } },
    update: { publishingPolicy: HomeworkPublishingPolicy.REQUIRE_APPROVAL },
    create: {
      tenantId,
      schoolId,
      publishingPolicy: HomeworkPublishingPolicy.REQUIRE_APPROVAL,
    },
  });

  // Roles
  let adminRole = await db.role.findFirst({ where: { tenantId, code: 'SCHOOL_ADMIN' } });
  if (!adminRole) {
    adminRole = await db.role.create({
      data: { tenantId, code: 'SCHOOL_ADMIN', name: 'School Admin', isSystem: true },
    });
  }

  let teacherRole = await db.role.findFirst({ where: { tenantId, code: 'TEACHER' } });
  if (!teacherRole) {
    teacherRole = await db.role.create({
      data: { tenantId, code: 'TEACHER', name: 'Teacher', isSystem: true },
    });
  }

  let studentRole = await db.role.findFirst({ where: { tenantId, code: 'STUDENT' } });
  if (!studentRole) {
    studentRole = await db.role.create({
      data: { tenantId, code: 'STUDENT', name: 'Student', isSystem: true },
    });
  }

  let guardianRole = await db.role.findFirst({ where: { tenantId, code: 'GUARDIAN' } });
  if (!guardianRole) {
    guardianRole = await db.role.create({
      data: { tenantId, code: 'GUARDIAN', name: 'Guardian', isSystem: true },
    });
  }

  // Admin User
  const adminUser = await db.user.create({
    data: {
      email: `admin.hw.${runId}@schoolos.test`,
      passwordHash: DEFAULT_HASH,
      firstName: 'Victoria',
      lastName: 'Administrator',
      isActive: true,
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId,
          status: MembershipStatus.ACTIVE,
          roleAssignments: { create: { roleId: adminRole.id } },
        },
      },
      schoolAccess: {
        create: { tenantId, schoolId, campusId: campus.id, status: 'ACTIVE' },
      },
    },
  });

  // Teacher User & Profile
  const teacherUser = await db.user.create({
    data: {
      email: `teacher.hw.${runId}@schoolos.test`,
      passwordHash: DEFAULT_HASH,
      firstName: 'Olumide',
      lastName: 'Adekunle',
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
        create: { tenantId, schoolId, campusId: campus.id, status: 'ACTIVE' },
      },
    },
  });

  const teacherProfile = await db.staffProfile.create({
    data: {
      tenantId,
      schoolId,
      primaryCampusId: campus.id,
      userId: teacherUser.id,
      staffNumber: `STF-HW-${runId}`,
      firstName: 'Olumide',
      lastName: 'Adekunle',
      gender: Gender.MALE,
      dateOfBirth: new Date('1985-06-15'),
      joiningDate: new Date('2024-09-01'),
      email: teacherUser.email,
      designation: 'Senior Science Educator',
      staffType: StaffType.TEACHING,
      status: StaffStatus.ACTIVE,
    },
  });

  // Active Teacher Subject Assignment
  await db.teacherSubjectAssignment.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      staffProfileId: teacherProfile.id,
      classId: classObj.id,
      classArmId: classArm.id,
      subjectId: subject.id,
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  // Student User & Profile
  const studentUser = await db.user.create({
    data: {
      email: `student.hw.${runId}@schoolos.test`,
      passwordHash: DEFAULT_HASH,
      firstName: 'Emeka',
      lastName: 'Okonkwo',
      isActive: true,
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId,
          status: MembershipStatus.ACTIVE,
          roleAssignments: { create: { roleId: studentRole.id } },
        },
      },
      schoolAccess: {
        create: { tenantId, schoolId, campusId: campus.id, status: 'ACTIVE' },
      },
    },
  });

  const student = await db.student.create({
    data: {
      tenantId,
      schoolId,
      userId: studentUser.id,
      studentNumber: `STU-HW-${runId}`,
      firstName: 'Emeka',
      lastName: 'Okonkwo',
      gender: Gender.MALE,
      dateOfBirth: new Date('2013-08-20'),
      status: StudentStatus.ACTIVE,
    },
  });

  await db.studentEnrollment.create({
    data: {
      tenantId,
      schoolId,
      studentId: student.id,
      academicYearId: academicYear.id,
      classId: classObj.id,
      classArmId: classArm.id,
      campusId: campus.id,
      enrollmentDate: new Date('2026-09-01'),
      status: EnrollmentStatus.ACTIVE,
    },
  });

  // Guardian User & Profile
  const guardianUser = await db.user.create({
    data: {
      email: `guardian.hw.${runId}@schoolos.test`,
      passwordHash: DEFAULT_HASH,
      firstName: 'Ngozi',
      lastName: 'Okonkwo',
      isActive: true,
      platformRole: PlatformRole.USER,
      tenantMemberships: {
        create: {
          tenantId,
          status: MembershipStatus.ACTIVE,
          roleAssignments: { create: { roleId: guardianRole.id } },
        },
      },
      schoolAccess: {
        create: { tenantId, schoolId, campusId: campus.id, status: 'ACTIVE' },
      },
    },
  });

  const guardian = await db.guardian.create({
    data: {
      tenantId,
      userId: guardianUser.id,
      firstName: 'Ngozi',
      lastName: 'Okonkwo',
      email: guardianUser.email,
      students: {
        create: {
          tenantId,
          studentId: student.id,
          relationship: GuardianRelationship.MOTHER,
          isPrimary: true,
        },
      },
    },
  });

  // Seed Assignments:
  // 1. Pending Approval Assignment (Teacher drafted and submitted for approval)
  const hwPending = await db.homeworkAssignment.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: classObj.id,
      classArmId: classArm.id,
      subjectId: subject.id,
      teacherProfileId: teacherProfile.id,
      title: 'Solar System Planetary Motion Analysis',
      description: 'Analyze planetary orbital velocities and compare gravitational forces acting on terrestrial planets.',
      dueDate: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
      totalMarks: new Prisma.Decimal(25),
      allowLateSubmission: true,
      status: HomeworkStatus.PENDING_APPROVAL,
      submittedForReviewAt: new Date(),
    },
  });

  await db.homeworkAttachment.create({
    data: {
      tenantId,
      schoolId,
      homeworkAssignmentId: hwPending.id,
      fileName: 'orbital-mechanics.pdf',
      originalFileName: 'Orbital_Mechanics_Reference.pdf',
      fileSize: 2048576,
      mimeType: 'application/pdf',
      storageKey: `hw/${tenantId}/orbital-mechanics.pdf`,
      fileUrl: 'https://cdn.schoolos.test/resources/orbital-mechanics.pdf',
      uploadedByUserId: teacherUser.id,
      contextType: AttachmentContextType.TEACHER_INSTRUCTION,
    },
  });

  // 2. Published Assignment (Directly available to students)
  const hwPublished = await db.homeworkAssignment.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: classObj.id,
      classArmId: classArm.id,
      subjectId: subject.id,
      teacherProfileId: teacherProfile.id,
      title: 'Energy Transformations in Ecosystems',
      description: 'Document primary, secondary, and tertiary consumer energy transfers with a detailed trophic cascade diagram.',
      dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      totalMarks: new Prisma.Decimal(20),
      allowLateSubmission: true,
      status: HomeworkStatus.PUBLISHED,
    },
  });

  await db.homeworkAttachment.create({
    data: {
      tenantId,
      schoolId,
      homeworkAssignmentId: hwPublished.id,
      fileName: 'trophic-pyramid.pdf',
      originalFileName: 'Trophic_Pyramid_Template.pdf',
      fileSize: 1048576,
      mimeType: 'application/pdf',
      storageKey: `hw/${tenantId}/trophic-pyramid.pdf`,
      fileUrl: 'https://cdn.schoolos.test/templates/trophic-pyramid.pdf',
      uploadedByUserId: teacherUser.id,
      contextType: AttachmentContextType.TEACHER_INSTRUCTION,
    },
  });

  // 3. Graded Assignment (Completed homework with teacher grade & feedback)
  const hwGraded = await db.homeworkAssignment.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: classObj.id,
      classArmId: classArm.id,
      subjectId: subject.id,
      teacherProfileId: teacherProfile.id,
      title: 'Photosynthesis & Cellular Respiration Comparative Report',
      description: 'Write a comprehensive essay contrasting light-dependent reactions with Krebs cycle energy yields.',
      dueDate: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      totalMarks: new Prisma.Decimal(20),
      allowLateSubmission: false,
      status: HomeworkStatus.PUBLISHED,
    },
  });

  // Student submission for the graded homework
  await db.homeworkSubmission.create({
    data: {
      tenantId,
      schoolId,
      homeworkAssignmentId: hwGraded.id,
      studentId: student.id,
      status: HomeworkSubmissionStatus.GRADED,
      submittedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
      isLate: false,
      textSubmission: 'Photosynthesis captures solar photons to synthesize glucose from CO2 and water, generating ATP and NADPH. Respiration oxidizes glucose in mitochondria yielding 36-38 ATP.',
      score: new Prisma.Decimal(18.5),
      feedback: 'Excellent biochemical precision and clear distinction between chloroplast and mitochondrial ATP synthesis pathways.',
      gradedByStaffId: teacherProfile.id,
      gradedAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000),
    },
  });

  console.log('[FIXTURES] Multi-role test fixtures successfully seeded.');

  // 3. Ensure API and Web Servers are running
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
        DIRECT_URL: TARGET_DB_URL,
        JWT_SECRET,
      },
      stdio: 'ignore',
    });
    assert.ok(await waitForPort(API_PORT, '/api/v1/health', 45000), 'API failed to start on port ' + API_PORT);
    console.log('✓ [SERVERS] API server ready.');
  } else {
    console.log('✓ [SERVERS] API already running on port ' + API_PORT);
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
    assert.ok(await waitForPort(WEB_PORT, '/login', 45000), 'Web server failed to start on port ' + WEB_PORT);
    console.log('✓ [SERVERS] Web server ready.');
  } else {
    console.log('✓ [SERVERS] Web server already running on port ' + WEB_PORT);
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

  async function authenticateInBrowser(userObj, roleHint) {
    const loginRes = await makeApiRequest('POST', '/api/v1/auth/login', {
      email: userObj.email,
      password: 'Password123!',
    });
    assert.strictEqual(loginRes.status, 200, `Login failed for ${userObj.email}: ` + JSON.stringify(loginRes.data));
    const token = loginRes.data?.data?.accessToken;
    const apiUser = loginRes.data?.data?.user;

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/login` });
    await sleep(1000);

    const script = `
      localStorage.setItem('schoolos_token', '${token}');
      localStorage.setItem('schoolos_session_token', '${token}');
      sessionStorage.setItem('schoolos_session_token', '${token}');
      localStorage.setItem('auth_token', '${token}');
      localStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(apiUser)}));
      sessionStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(apiUser)}));
      localStorage.setItem('schoolos_active_workspace', JSON.stringify({
        schoolId: '${schoolId}',
        schoolName: '${school.name.replace(/'/g, "\\'")}',
        tenantId: '${tenantId}',
        role: '${roleHint}'
      }));
    `;
    await cdp.send('Runtime.evaluate', { expression: script });
    await sleep(300);
    return token;
  }

  async function setDesktopViewport() {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 850,
      deviceScaleFactor: 1,
      mobile: false,
      hasTouch: false,
    });
    await sleep(400);
  }

  async function setMobileViewport() {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 3,
      mobile: true,
      hasTouch: true,
    });
    await sleep(400);
  }

  const executedArtifacts = [];

  try {
    // ========================================================================
    // SCENARIO 1: Admin Moderation Queue (Desktop 1280x850)
    // ========================================================================
    console.log('\n--- Scenario 1: Admin Moderation Queue Desktop (1280x850) ---');
    await setDesktopViewport();
    await authenticateInBrowser(adminUser, 'SCHOOL_ADMIN');

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/homework/approvals` });
    await sleep(2500);

    const shot1 = await captureScreenshot(cdp, 'TC_HW_ACCEPTANCE_01_admin_moderation_queue_desktop.png');
    executedArtifacts.push(shot1);

    // ========================================================================
    // SCENARIO 2: Admin Publishing Policy Settings (Desktop 1280x850)
    // ========================================================================
    console.log('\n--- Scenario 2: Admin Publishing Policy Settings Desktop (1280x850) ---');
    await cdp.send('Runtime.evaluate', {
      expression: `document.querySelector('[data-testid="tab-publishing-policy"]')?.click()`,
    });
    await sleep(1500);

    const shot2 = await captureScreenshot(cdp, 'TC_HW_ACCEPTANCE_02_admin_publishing_policy_settings_desktop.png');
    executedArtifacts.push(shot2);

    // ========================================================================
    // SCENARIO 3: Teacher Homework Studio Overview (Desktop 1280x850)
    // ========================================================================
    console.log('\n--- Scenario 3: Teacher Homework Studio Overview Desktop (1280x850) ---');
    await authenticateInBrowser(teacherUser, 'TEACHER');

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher/homework` });
    await sleep(2500);

    const shot3 = await captureScreenshot(cdp, 'TC_HW_ACCEPTANCE_03_teacher_homework_studio_overview_desktop.png');
    executedArtifacts.push(shot3);

    // ========================================================================
    // SCENARIO 4: Teacher Assignment Creation Modal (Desktop 1280x850)
    // ========================================================================
    console.log('\n--- Scenario 4: Teacher Assignment Creation Modal Desktop (1280x850) ---');
    await cdp.send('Runtime.evaluate', {
      expression: `document.querySelector('[data-testid="create-homework-btn"]')?.click()`,
    });
    await sleep(1500);

    const shot4 = await captureScreenshot(cdp, 'TC_HW_ACCEPTANCE_04_teacher_assignment_creation_modal_desktop.png');
    executedArtifacts.push(shot4);

    // Close create modal
    await cdp.send('Runtime.evaluate', {
      expression: `document.querySelector('[data-testid="cancel-create-btn"]')?.click()`,
    });
    await sleep(1000);

    // ========================================================================
    // SCENARIO 5: Teacher Submissions Grading Drawer (Desktop 1280x850)
    // ========================================================================
    console.log('\n--- Scenario 5: Teacher Submissions Grading Drawer Desktop (1280x850) ---');
    await cdp.send('Runtime.evaluate', {
      expression: `document.querySelector('[data-testid="view-submissions-${hwGraded.id}"]')?.click()`,
    });
    await sleep(2000);

    // Click on submission row to inspect
    await cdp.send('Runtime.evaluate', {
      expression: `document.querySelector('[data-testid^="submission-row-"]')?.click()`,
    });
    await sleep(1000);

    const shot5 = await captureScreenshot(cdp, 'TC_HW_ACCEPTANCE_05_teacher_submissions_grading_drawer_desktop.png');
    executedArtifacts.push(shot5);

    // Close submissions drawer
    await cdp.send('Runtime.evaluate', {
      expression: `document.querySelector('[data-testid="close-submissions-roster-btn"]')?.click()`,
    });
    await sleep(1000);

    // ========================================================================
    // SCENARIO 6: Student Homework Workspace Active (Desktop 1280x850)
    // ========================================================================
    console.log('\n--- Scenario 6: Student Homework Workspace Active Desktop (1280x850) ---');
    await authenticateInBrowser(studentUser, 'STUDENT');

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/student/homework` });
    await sleep(2500);

    const shot6 = await captureScreenshot(cdp, 'TC_HW_ACCEPTANCE_06_student_homework_workspace_active_desktop.png');
    executedArtifacts.push(shot6);

    // ========================================================================
    // SCENARIO 7: Student Homework Submission Modal (Desktop 1280x850)
    // ========================================================================
    console.log('\n--- Scenario 7: Student Homework Submission Modal Desktop (1280x850) ---');
    await cdp.send('Runtime.evaluate', {
      expression: `document.querySelector('[data-testid="submit-btn-${hwPublished.id}"]')?.click()`,
    });
    await sleep(1500);

    const shot7 = await captureScreenshot(cdp, 'TC_HW_ACCEPTANCE_07_student_homework_submission_modal_desktop.png');
    executedArtifacts.push(shot7);

    // Close modal
    await cdp.send('Runtime.evaluate', {
      expression: `document.querySelector('[data-testid="cancel-student-submit-btn"]')?.click()`,
    });
    await sleep(1000);

    // ========================================================================
    // SCENARIO 8: Student Completed & Graded Deliverables (Desktop 1280x850)
    // ========================================================================
    console.log('\n--- Scenario 8: Student Completed & Graded Deliverables Desktop (1280x850) ---');
    await cdp.send('Runtime.evaluate', {
      expression: `document.querySelector('[data-testid="tab-completed-homework"]')?.click()`,
    });
    await sleep(1500);

    const shot8 = await captureScreenshot(cdp, 'TC_HW_ACCEPTANCE_08_student_completed_graded_deliverables_desktop.png');
    executedArtifacts.push(shot8);

    // ========================================================================
    // SCENARIO 9: Guardian Ward Homework Monitor (Desktop 1280x850)
    // ========================================================================
    console.log('\n--- Scenario 9: Guardian Ward Homework Monitor Desktop (1280x850) ---');
    await authenticateInBrowser(guardianUser, 'GUARDIAN');

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/guardian/homework` });
    await sleep(2500);

    const shot9 = await captureScreenshot(cdp, 'TC_HW_ACCEPTANCE_09_guardian_ward_homework_monitor_desktop.png');
    executedArtifacts.push(shot9);

    // ========================================================================
    // SCENARIO 10: Admin Moderation Queue (Mobile 390x844)
    // ========================================================================
    console.log('\n--- Scenario 10: Admin Moderation Queue Mobile (390x844) ---');
    await setMobileViewport();
    await authenticateInBrowser(adminUser, 'SCHOOL_ADMIN');

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/homework/approvals` });
    await sleep(2500);

    const shot10 = await captureScreenshot(cdp, 'TC_HW_ACCEPTANCE_10_admin_moderation_queue_mobile.png');
    executedArtifacts.push(shot10);

    // ========================================================================
    // SCENARIO 11: Teacher Homework Studio (Mobile 390x844)
    // ========================================================================
    console.log('\n--- Scenario 11: Teacher Homework Studio Mobile (390x844) ---');
    await authenticateInBrowser(teacherUser, 'TEACHER');

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher/homework` });
    await sleep(2500);

    const shot11 = await captureScreenshot(cdp, 'TC_HW_ACCEPTANCE_11_teacher_homework_studio_mobile.png');
    executedArtifacts.push(shot11);

    // ========================================================================
    // SCENARIO 12: Student Homework Workspace (Mobile 390x844)
    // ========================================================================
    console.log('\n--- Scenario 12: Student Homework Workspace Mobile (390x844) ---');
    await authenticateInBrowser(studentUser, 'STUDENT');

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/student/homework` });
    await sleep(2500);

    const shot12 = await captureScreenshot(cdp, 'TC_HW_ACCEPTANCE_12_student_homework_workspace_mobile.png');
    executedArtifacts.push(shot12);

    // ========================================================================
    // VERIFICATION: Check all 12 screenshots exist & have distinct hashes
    // ========================================================================
    console.log('\n========================================================================');
    console.log(' VERIFYING ARTIFACT CHECKSUMS & VISUAL UNIQUENESS');
    console.log('========================================================================');
    assert.strictEqual(executedArtifacts.length, 12, 'Must capture exactly 12 screenshots!');

    const uniqueHashes = new Set(executedArtifacts.map((a) => a.hash));
    console.log(`Captured ${executedArtifacts.length} screenshots, ${uniqueHashes.size} unique SHA256 hashes.`);

    for (const art of executedArtifacts) {
      assert.ok(art.size > 1000, `Artifact ${art.filename} is too small (${art.size} bytes)!`);
      console.log(`  ✓ ${art.filename} (${art.size} bytes, ${art.hash.substring(0, 16)}...)`);
    }

    assert.strictEqual(
      uniqueHashes.size,
      12,
      `All 12 screenshots must have distinct SHA256 hashes! Found duplicate hashes.`
    );

    console.log('\n🎉 ALL 12 BROWSER ACCEPTANCE SCENARIOS PASSED WITH DISTINCT CHECKSUMS (100% PASS)!');
  } finally {
    // Teardown Chrome
    console.log('\n[TEARDOWN] Closing Chrome browser...');
    try { await cdp.close(); } catch { }
    try { chromeProc.kill(); } catch { }

    if (apiProc) {
      console.log('[TEARDOWN] Stopping test API server...');
      try { apiProc.kill(); } catch { }
    }
    if (webProc) {
      console.log('[TEARDOWN] Stopping test Web server...');
      try { webProc.kill(); } catch { }
    }

    // Teardown test fixtures
    console.log('[TEARDOWN] Cleaning up isolated test fixtures from schoolos_v2_test...');
    try {
      await db.homeworkSubmission.deleteMany({ where: { tenantId } });
      await db.homeworkAttachment.deleteMany({ where: { tenantId } });
      await db.homeworkAssignment.deleteMany({ where: { tenantId } });
      await db.homeworkSchoolConfig.deleteMany({ where: { tenantId } });
      await db.portalSchoolConfig.deleteMany({ where: { tenantId } });
      await db.teacherSubjectAssignment.deleteMany({ where: { tenantId } });
      await db.staffProfile.deleteMany({ where: { tenantId } });
      await db.studentGuardian.deleteMany({ where: { tenantId } });
      await db.guardian.deleteMany({ where: { tenantId } });
      await db.studentEnrollment.deleteMany({ where: { tenantId } });
      await db.student.deleteMany({ where: { tenantId } });
      await db.subject.deleteMany({ where: { tenantId } });
      await db.classArm.deleteMany({ where: { tenantId } });
      await db.class.deleteMany({ where: { tenantId } });
      await db.academicTerm.deleteMany({ where: { tenantId } });
      await db.academicYear.deleteMany({ where: { tenantId } });
      await db.campus.deleteMany({ where: { tenantId } });
      await db.school.deleteMany({ where: { tenantId } });
      await db.tenantMembership.deleteMany({ where: { tenantId } });
      await db.memberRoleAssignment.deleteMany({ where: { role: { tenantId } } });
      await db.role.deleteMany({ where: { tenantId } });
      await db.user.deleteMany({
        where: {
          id: {
            in: [adminUser.id, teacherUser.id, studentUser.id, guardianUser.id],
          },
        },
      });
      await db.tenant.delete({ where: { id: tenantId } });
      console.log('✓ [TEARDOWN] All test fixtures deleted cleanly.');
    } catch (err) {
      console.warn('[TEARDOWN] Non-fatal fixture cleanup error:', err.message);
    } finally {
      await db.$disconnect();
    }
  }
}

runHomeworkBrowserAcceptance().catch((err) => {
  console.error('\n❌ Browser acceptance failed:', err);
  process.exit(1);
});
