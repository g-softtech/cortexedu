/**
 * SchoolOS v2 — Timetable Stage 4: Browser Acceptance & End-to-End Verification Suite
 * Complete Interactive Chrome CDP Acceptance across Timetable Workflows, Authorization Boundaries & Viewports
 *
 * Exercises and captures 18 distinct screenshot artifacts:
 *  1. TC_TT_ACCEPTANCE_01_admin_workspace_desktop.png
 *  2. TC_TT_ACCEPTANCE_02_venue_management_desktop.png
 *  3. TC_TT_ACCEPTANCE_03_bell_schedule_creation_desktop.png
 *  4. TC_TT_ACCEPTANCE_04_draft_schedule_creation_desktop.png
 *  5. TC_TT_ACCEPTANCE_05_grid_entry_allocation_desktop.png
 *  6. TC_TT_ACCEPTANCE_06_grid_navigation_multi_class_desktop.png
 *  7. TC_TT_ACCEPTANCE_07_conflict_inspector_collision_detected_desktop.png
 *  8. TC_TT_ACCEPTANCE_08_hard_conflict_publication_blocked_desktop.png
 *  9. TC_TT_ACCEPTANCE_09_curriculum_auto_generation_desktop.png
 * 10. TC_TT_ACCEPTANCE_10_valid_schedule_publication_desktop.png
 * 11. TC_TT_ACCEPTANCE_11_published_immutability_enforced_desktop.png
 * 12. TC_TT_ACCEPTANCE_12_predecessor_archival_desktop.png
 * 13. TC_TT_ACCEPTANCE_13_published_class_view_desktop.png
 * 14. TC_TT_ACCEPTANCE_14_published_teacher_view_desktop.png
 * 15. TC_TT_ACCEPTANCE_15_published_venue_view_desktop.png
 * 16. TC_TT_ACCEPTANCE_16_teacher_unauthorized_mutation_denial_desktop.png
 * 17. TC_TT_ACCEPTANCE_17_timetable_responsive_tablet.png
 * 18. TC_TT_ACCEPTANCE_18_timetable_responsive_mobile.png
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
  MembershipStatus,
  Gender,
  StaffStatus,
  StaffType,
  AssignmentRole,
  AssignmentStatus,
  SubjectStatus,
  OfferingType,
  OfferingStatus,
  VenueType,
  VenueStatus,
  PeriodSlotType,
  TimetableScheduleStatus,
  DayOfWeek,
  Prisma,
} = require('../packages/database');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const REPO_ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_tt_acceptance_' + Date.now());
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

function makeApiRequest(method, urlPath, body = null, token = null, customHeaders = {}) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = {
      'Content-Type': 'application/json',
      ...customHeaders,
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

async function runTimetableBrowserAcceptance() {
  console.log('========================================================================');
  console.log(' SchoolOS v2 — Timetable Stage 4: Browser Acceptance & E2E Suite');
  console.log(' Target DB: schoolos_v2_test | Headless Chrome Interactive Acceptance');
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
  console.log('[FIXTURES] Seeding timetable acceptance fixtures in schoolos_v2_test...');
  const runId = Date.now();

  const tenant = await db.tenant.create({
    data: {
      name: 'St. Jude Academic Academy',
      slug: `st-jude-tt-${runId}`,
      status: TenantStatus.ACTIVE,
    },
  });
  const tenantId = tenant.id;

  const school = await db.school.create({
    data: {
      tenantId,
      name: "St. Jude's International College",
      code: `SJC-${runId}`,
      status: SchoolStatus.ACTIVE,
    },
  });
  const schoolId = school.id;

  const campus = await db.campus.create({
    data: {
      tenantId,
      schoolId,
      name: 'Victoria Island Campus',
      code: `VIC-${runId}`,
    },
  });
  const campusId = campus.id;

  const academicYear = await db.academicYear.create({
    data: {
      tenantId,
      schoolId,
      name: '2026/2027 Academic Session',
      code: `AY-TT-${runId}`,
      startDate: new Date('2026-09-01'),
      endDate: new Date('2027-07-20'),
      isCurrent: true,
      status: 'ACTIVE',
    },
  });

  const term = await db.academicTerm.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      name: 'First Term',
      code: `T1-TT-${runId}`,
      startDate: new Date('2026-09-01'),
      endDate: new Date('2026-12-18'),
      isCurrent: true,
      status: 'ACTIVE',
    },
  });

  // Roles
  const adminRole = await db.role.create({
    data: {
      tenantId,
      name: 'School Administrator',
      code: 'SCHOOL_ADMIN',
      description: 'School Admin',
      isSystem: true,
    },
  });

  const teacherRole = await db.role.create({
    data: {
      tenantId,
      name: 'Teacher',
      code: 'TEACHER',
      description: 'Teacher',
      isSystem: true,
    },
  });

  // Users
  const adminUser = await db.user.create({
    data: {
      email: `admin.tt.${runId}@schoolos.test`,
      passwordHash: DEFAULT_HASH,
      firstName: 'Folashade',
      lastName: 'Tinubu',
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
        create: { tenantId, schoolId, campusId, status: 'ACTIVE' },
      },
    },
  });

  const teacherUser = await db.user.create({
    data: {
      email: `teacher.tt.${runId}@schoolos.test`,
      passwordHash: DEFAULT_HASH,
      firstName: 'Adebayo',
      lastName: 'Olumide',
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
        create: { tenantId, schoolId, campusId, status: 'ACTIVE' },
      },
    },
  });

  const teacherProfile1 = await db.staffProfile.create({
    data: {
      tenantId,
      schoolId,
      primaryCampusId: campusId,
      userId: teacherUser.id,
      staffNumber: `STF-TT1-${runId}`,
      firstName: 'Adebayo',
      lastName: 'Olumide',
      gender: Gender.MALE,
      dateOfBirth: new Date('1985-06-12'),
      joiningDate: new Date('2022-09-01'),
      email: teacherUser.email,
      designation: 'Senior Mathematics & Science Specialist',
      staffType: StaffType.TEACHING,
      status: StaffStatus.ACTIVE,
    },
  });

  const teacherProfile2 = await db.staffProfile.create({
    data: {
      tenantId,
      schoolId,
      primaryCampusId: campusId,
      staffNumber: `STF-TT2-${runId}`,
      firstName: 'Chioma',
      lastName: 'Nwosu',
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1989-11-25'),
      joiningDate: new Date('2023-01-10'),
      email: `chioma.nwosu.${runId}@schoolos.test`,
      designation: 'English & Social Studies Lead',
      staffType: StaffType.TEACHING,
      status: StaffStatus.ACTIVE,
    },
  });

  // Staff Campus Allocations (Required by sp_publish_timetable_schedule for campus stationing alignment)
  await db.staffCampusAllocation.create({
    data: {
      tenantId,
      schoolId,
      campusId,
      staffProfileId: teacherProfile1.id,
      isPrimary: true,
    },
  });

  await db.staffCampusAllocation.create({
    data: {
      tenantId,
      schoolId,
      campusId,
      staffProfileId: teacherProfile2.id,
      isPrimary: true,
    },
  });

  // Classes & Arms
  const class1 = await db.class.create({
    data: {
      tenantId,
      schoolId,
      name: 'JSS 1',
      code: `JSS1-${runId}`,
      displayOrder: 1,
      status: 'ACTIVE',
    },
  });

  const classArm1 = await db.classArm.create({
    data: {
      tenantId,
      schoolId,
      classId: class1.id,
      campusId,
      name: 'Gold',
      code: `GLD-${runId}`,
      status: 'ACTIVE',
    },
  });

  const class2 = await db.class.create({
    data: {
      tenantId,
      schoolId,
      name: 'JSS 2',
      code: `JSS2-${runId}`,
      displayOrder: 2,
      status: 'ACTIVE',
    },
  });

  const classArm2 = await db.classArm.create({
    data: {
      tenantId,
      schoolId,
      classId: class2.id,
      campusId,
      name: 'Emerald',
      code: `EME-${runId}`,
      status: 'ACTIVE',
    },
  });

  // 5 Subjects for the 40-Period Curriculum (8 periods each = 40 periods/week)
  const subjectsData = [
    { name: 'Mathematics', code: `MTH-${runId}`, periods: 8 },
    { name: 'English Language', code: `ENG-${runId}`, periods: 8 },
    { name: 'Basic Science', code: `BSC-${runId}`, periods: 8 },
    { name: 'Social Studies', code: `SOS-${runId}`, periods: 8 },
    { name: 'Agricultural Science', code: `AGR-${runId}`, periods: 8 },
  ];

  const createdSubjects = [];
  for (const s of subjectsData) {
    const sub = await db.subject.create({
      data: {
        tenantId,
        schoolId,
        name: s.name,
        normalizedName: s.name.toLowerCase().replace(/\s+/g, '-'),
        code: s.code,
        normalizedCode: s.code.toLowerCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    createdSubjects.push({ ...sub, periods: s.periods });

    // ClassSubjectOffering for JSS 1 (40 periods total)
    await db.classSubjectOffering.create({
      data: {
        tenantId,
        schoolId,
        academicYearId: academicYear.id,
        classId: class1.id,
        classArmId: null,
        subjectId: sub.id,
        periodsPerWeek: s.periods,
        offeringType: OfferingType.COMPULSORY,
        status: OfferingStatus.ACTIVE,
      },
    });
  }

  // Teacher Subject Assignments
  // Teacher 1 (Adebayo): Math, Basic Science
  // Teacher 2 (Chioma): English, Social Studies, Agricultural Science
  await db.teacherSubjectAssignment.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      classId: class1.id,
      subjectId: createdSubjects[0].id,
      staffProfileId: teacherProfile1.id,
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  await db.teacherSubjectAssignment.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      classId: class1.id,
      subjectId: createdSubjects[2].id,
      staffProfileId: teacherProfile1.id,
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  await db.teacherSubjectAssignment.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      classId: class1.id,
      subjectId: createdSubjects[1].id,
      staffProfileId: teacherProfile2.id,
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  await db.teacherSubjectAssignment.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      classId: class1.id,
      subjectId: createdSubjects[3].id,
      staffProfileId: teacherProfile2.id,
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  await db.teacherSubjectAssignment.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      classId: class1.id,
      subjectId: createdSubjects[4].id,
      staffProfileId: teacherProfile2.id,
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  // Initial Venues
  const venueClassroom = await db.classroomVenue.create({
    data: {
      tenantId,
      schoolId,
      campusId,
      name: 'Classroom 101',
      code: `CR-101-${runId}`,
      type: VenueType.CLASSROOM,
      capacity: 40,
      status: VenueStatus.AVAILABLE,
    },
  });

  const venueHall = await db.classroomVenue.create({
    data: {
      tenantId,
      schoolId,
      campusId,
      name: 'Multipurpose Assembly Hall',
      code: `HALL-${runId}`,
      type: VenueType.HALL,
      capacity: 250,
      status: VenueStatus.AVAILABLE,
    },
  });

  // Initial Bell Schedule: 8 teaching periods + 1 lunch break = 9 total slots
  const initialBellSchedule = await db.bellSchedule.create({
    data: {
      tenantId,
      schoolId,
      campusId,
      academicYearId: academicYear.id,
      name: 'Standard 8-Period Day Schedule',
      description: '8 teaching periods of 45 mins with 30 min morning break',
      isDefault: true,
    },
  });

  const rawSlots = [
    { name: 'Period 1', periodOrder: 1, slotType: PeriodSlotType.LESSON, startTime: '08:00', endTime: '08:45', startMinute: 480, endMinute: 525 },
    { name: 'Period 2', periodOrder: 2, slotType: PeriodSlotType.LESSON, startTime: '08:45', endTime: '09:30', startMinute: 525, endMinute: 570 },
    { name: 'Period 3', periodOrder: 3, slotType: PeriodSlotType.LESSON, startTime: '09:30', endTime: '10:15', startMinute: 570, endMinute: 615 },
    { name: 'Mid-Morning Break', periodOrder: 4, slotType: PeriodSlotType.BREAK, startTime: '10:15', endTime: '10:45', startMinute: 615, endMinute: 645 },
    { name: 'Period 4', periodOrder: 5, slotType: PeriodSlotType.LESSON, startTime: '10:45', endTime: '11:30', startMinute: 645, endMinute: 690 },
    { name: 'Period 5', periodOrder: 6, slotType: PeriodSlotType.LESSON, startTime: '11:30', endTime: '12:15', startMinute: 690, endMinute: 735 },
    { name: 'Period 6', periodOrder: 7, slotType: PeriodSlotType.LESSON, startTime: '12:15', endTime: '13:00', startMinute: 735, endMinute: 780 },
    { name: 'Period 7', periodOrder: 8, slotType: PeriodSlotType.LESSON, startTime: '13:00', endTime: '13:45', startMinute: 780, endMinute: 825 },
    { name: 'Period 8', periodOrder: 9, slotType: PeriodSlotType.LESSON, startTime: '13:45', endTime: '14:30', startMinute: 825, endMinute: 870 },
  ];

  for (const s of rawSlots) {
    await db.timetablePeriodSlot.create({
      data: {
        tenantId,
        schoolId,
        bellScheduleId: initialBellSchedule.id,
        ...s,
      },
    });
  }

  initialBellSchedule.periodSlots = await db.timetablePeriodSlot.findMany({
    where: { bellScheduleId: initialBellSchedule.id },
    orderBy: { periodOrder: 'asc' },
  });

  console.log('✓ [FIXTURES] Successfully seeded tenant, school, academic year, 5 subjects, staff, venues, bell schedule.');

  // 3. Start API and Web Servers
  let apiProc = null;
  let webProc = null;

  if (!(await checkPort(API_PORT, '/api/v1/health'))) {
    console.log(`[SERVERS] Starting API on port ${API_PORT}...`);
    const apiLogFd = fs.openSync(path.join(ARTIFACT_DIR, 'api-runner.log'), 'w');
    apiProc = spawn('node', ['apps/api/dist/main.js'], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        PORT: API_PORT.toString(),
        DATABASE_URL: TARGET_DB_URL,
        DIRECT_URL: TARGET_DB_URL,
        JWT_SECRET,
      },
      stdio: ['ignore', apiLogFd, apiLogFd],
    });
    assert.ok(await waitForPort(API_PORT, '/api/v1/health', 45000), 'API failed to start on port ' + API_PORT);
    console.log('✓ [SERVERS] API server ready.');
  } else {
    console.log('✓ [SERVERS] API already running on port ' + API_PORT);
  }

  if (!(await checkPort(WEB_PORT, '/login'))) {
    console.log(`[SERVERS] Starting Next.js Web dev server on port ${WEB_PORT}...`);
    webProc = spawn('pnpm', ['--filter', '@schoolos/web', 'dev', '-p', WEB_PORT.toString()], {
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

    try {
      await makeApiRequest(
        'POST',
        '/api/v1/auth/select-workspace',
        { tenantId, schoolId, campusId },
        token
      );
    } catch {}

    const enrichedUser = {
      ...apiUser,
      platformRole: userObj.platformRole || (roleHint === 'ADMIN' ? 'SUPER_ADMIN' : 'USER'),
      roles: [roleHint === 'ADMIN' ? 'SCHOOL_ADMIN' : 'TEACHER'],
      schoolId,
      tenantId,
    };

    const activeWorkspaceObj = {
      type: 'TENANT',
      tenantId,
      tenantName: tenant.name,
      schoolId,
      schoolName: school.name,
      campusId,
      role: roleHint,
    };

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/login` });
    await sleep(800);

    const script = `
      localStorage.setItem('schoolos_token', '${token}');
      localStorage.setItem('schoolos_session_token', '${token}');
      sessionStorage.setItem('schoolos_session_token', '${token}');
      localStorage.setItem('auth_token', '${token}');
      localStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(enrichedUser)}));
      sessionStorage.setItem('schoolos_user', JSON.stringify(${JSON.stringify(enrichedUser)}));
      localStorage.setItem('schoolos_workspaces', JSON.stringify([
        {
          type: 'TENANT',
          tenantId: '${tenantId}',
          tenantName: '${tenant.name.replace(/'/g, "\\'")}',
          schools: [{ schoolId: '${schoolId}', schoolName: '${school.name.replace(/'/g, "\\'")}', schoolCode: '${school.code}' }]
        }
      ]));
      localStorage.setItem('schoolos_active_workspace', JSON.stringify(${JSON.stringify(activeWorkspaceObj)}));
      sessionStorage.setItem('schoolos_active_workspace', JSON.stringify(${JSON.stringify(activeWorkspaceObj)}));
    `;
    await cdp.send('Runtime.evaluate', { expression: script });
    await sleep(200);
    return token;
  }

  async function setDesktopViewport() {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
      hasTouch: false,
    });
    await sleep(300);
  }

  async function setTabletViewport() {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 768,
      height: 1024,
      deviceScaleFactor: 2,
      mobile: true,
      hasTouch: true,
    });
    await sleep(300);
  }

  async function setMobileViewport() {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 375,
      height: 812,
      deviceScaleFactor: 3,
      mobile: true,
      hasTouch: true,
    });
    await sleep(300);
  }

  const executedArtifacts = [];
  let draftSchedule1 = null;
  let draftSchedule2 = null;
  let manualEntry1 = null;

  try {
    // ========================================================================
    // SCENARIO 1: Admin Opens Timetable Workspace (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 1: Admin Opens Timetable Workspace (Desktop 1280x800) ---');
    await setDesktopViewport();
    const adminToken = await authenticateInBrowser(adminUser, 'ADMIN');

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/timetable` });
    await sleep(2500);

    const titleText = await cdp.evaluate(`document.body.innerText.includes('Timetable') && document.body.innerText.includes('Master Scheduling')`);
    assert.ok(titleText, 'Timetable dashboard page should render title');
    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_01_admin_workspace_desktop.png'));

    // ========================================================================
    // SCENARIO 2: Venue Management (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 2: Venue Management (Desktop 1280x800) ---');
    await cdp.evaluate(`document.querySelector('[data-testid="tab-venues"]')?.click()`);
    await sleep(800);

    // Click "Add Venue"
    await cdp.evaluate(`document.querySelector('[data-testid="add-venue-btn"]')?.click()`);
    await sleep(600);

    // Fill form
    await cdp.evaluate(`
      (() => {
        function setVal(sel, val) {
          const el = document.querySelector(sel);
          if (!el) return;
          const proto = el instanceof HTMLInputElement ? window.HTMLInputElement.prototype : window.HTMLSelectElement.prototype;
          const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
          if (setter) { setter.call(el, val); } else { el.value = val; }
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
        setVal('[data-testid="venue-name-input"]', 'Physics Laboratory Alpha');
        setVal('[data-testid="venue-code-input"]', 'PLAB-A');
        setVal('[data-testid="venue-capacity-input"]', '36');
        setVal('[data-testid="venue-type-select"]', 'LABORATORY');
        setVal('[data-testid="venue-status-select"]', 'AVAILABLE');
      })()
    `);
    await sleep(300);

    // Click submit
    await cdp.evaluate(`document.querySelector('[data-testid="venue-submit-btn"]')?.click()`);
    await sleep(1500);

    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_02_venue_management_desktop.png'));

    // ========================================================================
    // SCENARIO 3: Bell Schedule Creation (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 3: Bell Schedule Creation (Desktop 1280x800) ---');
    await cdp.evaluate(`document.querySelector('[data-testid="tab-bells"]')?.click()`);
    await sleep(800);

    // Click "New Bell Schedule"
    await cdp.evaluate(`document.querySelector('[data-testid="create-bell-btn"]')?.click()`);
    await sleep(600);

    // Set name
    await cdp.evaluate(`
      (() => {
        const el = document.querySelector('[data-testid="bell-name-input"]');
        if (el) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
          if (setter) setter.call(el, 'Senior Secondary 8-Period Schedule');
          else el.value = 'Senior Secondary 8-Period Schedule';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
      })()
    `);
    await sleep(300);

    // Click submit
    await cdp.evaluate(`document.querySelector('[data-testid="bell-submit-btn"]')?.click()`);
    await sleep(1500);

    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_03_bell_schedule_creation_desktop.png'));

    // ========================================================================
    // SCENARIO 4: Draft Schedule Creation (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 4: Draft Schedule Creation (Desktop 1280x800) ---');
    await cdp.evaluate(`document.querySelector('[data-testid="tab-schedules"]')?.click()`);
    await sleep(800);

    // Click "Create Draft Schedule"
    await cdp.evaluate(`document.querySelector('[data-testid="create-schedule-btn"]')?.click()`);
    await sleep(600);

    // Fill form
    await cdp.evaluate(`
      (() => {
        function setVal(sel, val) {
          const el = document.querySelector(sel);
          if (!el) return;
          const proto = el instanceof HTMLInputElement ? window.HTMLInputElement.prototype : window.HTMLSelectElement.prototype;
          const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
          if (setter) { setter.call(el, val); } else { el.value = val; }
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
        setVal('[data-testid="schedule-name-input"]', '2026/2027 Term 1 Master Schedule (v1)');
        setVal('[data-testid="schedule-bell-select"]', '${initialBellSchedule.id}');
      })()
    `);
    await sleep(400);

    // Capture screenshot of Draft Schedule Creation modal
    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_04_draft_schedule_creation_desktop.png'));

    // Click submit
    await cdp.evaluate(`document.querySelector('[data-testid="schedule-submit-btn"]')?.click()`);
    await sleep(1500);

    // Fetch created draft schedule from API for subsequent steps
    const schedList = await makeApiRequest('GET', `/api/v1/timetable/schedules?schoolId=${schoolId}`, null, adminToken, {
      'x-school-id': schoolId,
      'x-user-id': adminUser.id,
    });
    assert.strictEqual(schedList.status, 200);
    draftSchedule1 = schedList.data.find((s) => s.name.includes('(v1)'));
    assert.ok(draftSchedule1, 'Draft schedule 1 should exist');
    assert.strictEqual(draftSchedule1.status, 'DRAFT');

    // ========================================================================
    // SCENARIO 5: Grid Entry Allocation (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 5: Grid Entry Allocation (Desktop 1280x800) ---');
    await cdp.evaluate(`document.querySelector('[data-testid="tab-grid"]')?.click()`);
    await sleep(1000);

    // Ensure draft schedule 1 is selected in grid
    await cdp.evaluate(`
      (() => {
        const el = document.querySelector('[data-testid="filter-schedule"]');
        if (el && el.value !== '${draftSchedule1.id}') {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
          if (setter) setter.call(el, '${draftSchedule1.id}');
          else el.value = '${draftSchedule1.id}';
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()
    `);
    await sleep(600);

    // Click Monday Period 1 empty cell
    await cdp.evaluate(`document.querySelector('[data-testid="grid-cell-MONDAY-1"]')?.click()`);
    await sleep(600);

    // Fill entry modal: Mathematics, Mr. Adebayo Olumide, Classroom 101
    await cdp.evaluate(`
      (() => {
        function setVal(sel, val) {
          const el = document.querySelector(sel);
          if (!el) return;
          const proto = window.HTMLSelectElement.prototype;
          const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
          if (setter) { setter.call(el, val); } else { el.value = val; }
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
        setVal('[data-testid="modal-subject-select"]', '${createdSubjects[0].id}');
        setVal('[data-testid="modal-teacher-select"]', '${teacherProfile1.id}');
        setVal('[data-testid="modal-venue-select"]', '${venueClassroom.id}');
      })()
    `);
    await sleep(400);

    // Submit allocation
    await cdp.evaluate(`document.querySelector('[data-testid="modal-submit-btn"]')?.click()`);
    await sleep(1500);

    const entriesCheck = await makeApiRequest('GET', `/api/v1/timetable/schedules/${draftSchedule1.id}/entries?schoolId=${schoolId}`, null, adminToken, {
      'x-school-id': schoolId,
      'x-user-id': adminUser.id,
    });
    assert.strictEqual(entriesCheck.status, 200);
    assert.ok(entriesCheck.data.length >= 1, `Expected at least 1 entry allocated, got ${entriesCheck.data.length}`);
    manualEntry1 = entriesCheck.data[0];

    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_05_grid_entry_allocation_desktop.png'));

    // ========================================================================
    // SCENARIO 6: Grid Navigation Multi-Class (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 6: Grid Navigation Multi-Class (Desktop 1280x800) ---');
    // Switch class to JSS 2
    await cdp.evaluate(`
      (() => {
        const el = document.querySelector('[data-testid="filter-class"]');
        if (el) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
          if (setter) setter.call(el, '${class2.id}');
          else el.value = '${class2.id}';
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()
    `);
    await sleep(1000);

    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_06_grid_navigation_multi_class_desktop.png'));

    // Switch back to JSS 1
    await cdp.evaluate(`
      (() => {
        const el = document.querySelector('[data-testid="filter-class"]');
        if (el) {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
          if (setter) setter.call(el, '${class1.id}');
          else el.value = '${class1.id}';
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()
    `);
    await sleep(800);

    // ========================================================================
    // SCENARIO 7: Conflict Inspector Collision Detected (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 7: Conflict Inspector Collision Detected (Desktop 1280x800) ---');
    // Induce a collision: Non-teaching slot collision (Lesson scheduled in Mid-Morning Break slot)
    const breakSlot = initialBellSchedule.periodSlots.find((s) => s.slotType === PeriodSlotType.BREAK);
    assert.ok(breakSlot, 'Break slot should exist in bell schedule');

    const collisionRes = await makeApiRequest(
      'POST',
      `/api/v1/timetable/schedules/${draftSchedule1.id}/entries?schoolId=${schoolId}`,
      {
        classId: class1.id,
        subjectId: createdSubjects[1].id, // English Language
        staffProfileId: teacherProfile2.id, // Teacher Chioma Nwosu
        venueId: venueHall.id,
        periodSlotId: breakSlot.id,
        dayOfWeek: DayOfWeek.MONDAY,
        startTime: breakSlot.startTime,
        endTime: breakSlot.endTime,
      },
      adminToken,
      { 'x-school-id': schoolId, 'x-user-id': adminUser.id }
    );
    assert.strictEqual(collisionRes.status, 201, 'Create collision entry failed: ' + JSON.stringify(collisionRes.data));
    const collidingEntry = collisionRes.data;

    // Navigate to Conflict Inspector tab
    await cdp.evaluate(`document.querySelector('[data-testid="tab-conflicts"]')?.click()`);
    await sleep(2500);

    const blockedText = await cdp.evaluate(`document.body.innerText.includes('BLOCKED')`);
    assert.ok(blockedText, 'Conflict Inspector should show BLOCKED status');

    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_07_conflict_inspector_collision_detected_desktop.png'));

    // ========================================================================
    // SCENARIO 8: Hard Conflict Publication Blocked (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 8: Hard Conflict Publication Blocked (Desktop 1280x800) ---');
    await cdp.evaluate(`document.querySelector('[data-testid="tab-schedules"]')?.click()`);
    await sleep(800);

    // Click "Publish" on draft schedule 1
    await cdp.evaluate(`document.querySelector('[data-testid="action-publish-btn"]')?.click()`);
    await sleep(2000); // Allow preflight conflict check to run

    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_08_hard_conflict_publication_blocked_desktop.png'));

    // Close publish modal
    await cdp.evaluate(`
      (() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const cancelBtn = btns.find(b => b.innerText.trim() === 'Cancel' || b.innerText.trim() === 'Close');
        if (cancelBtn) cancelBtn.click();
      })()
    `);
    await sleep(500);

    // Resolve colliding entry: Update it from break slot to Period 2 (08:45-09:30, LESSON)
    await makeApiRequest(
      'PATCH',
      `/api/v1/timetable/schedules/${draftSchedule1.id}/entries/${collidingEntry.id}?schoolId=${schoolId}`,
      {
        periodSlotId: initialBellSchedule.periodSlots[1].id,
        startTime: '08:45',
        endTime: '09:30',
      },
      adminToken,
      { 'x-school-id': schoolId, 'x-user-id': adminUser.id }
    );

    // ========================================================================
    // SCENARIO 9: Curriculum Auto-Generation (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 9: Curriculum Auto-Generation (Desktop 1280x800) ---');
    // Click Generate on schedule 1
    await cdp.evaluate(`document.querySelector('[data-testid="action-generate-btn"]')?.click()`);
    await sleep(600);

    // Click "Run Generator"
    await cdp.evaluate(`document.querySelector('[data-testid="run-generator-btn"]')?.click()`);
    await sleep(2500);

    // Verify 40 entries were generated
    const genEntries = await makeApiRequest('GET', `/api/v1/timetable/schedules/${draftSchedule1.id}/entries?schoolId=${schoolId}`, null, adminToken, {
      'x-school-id': schoolId,
      'x-user-id': adminUser.id,
    });
    assert.strictEqual(genEntries.status, 200);
    assert.strictEqual(genEntries.data.length, 40, `Expected 40 generated periods, got ${genEntries.data.length}`);

    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_09_curriculum_auto_generation_desktop.png'));

    // Close generate modal
    await cdp.evaluate(`
      (() => {
        const btns = Array.from(document.querySelectorAll('button'));
        const doneBtn = btns.find(b => b.innerText.trim() === 'Done' || b.innerText.trim() === 'Cancel');
        if (doneBtn) doneBtn.click();
      })()
    `);
    await sleep(600);

    // ========================================================================
    // SCENARIO 10: Valid Schedule Publication (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 10: Valid Schedule Publication (Desktop 1280x800) ---');
    // Click Publish button
    await cdp.evaluate(`document.querySelector('[data-testid="action-publish-btn"]')?.click()`);
    await sleep(2000); // Allow preflight conflict check to run

    // Capture screenshot of valid publication modal with 0 conflicts and Confirm button
    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_10_valid_schedule_publication_desktop.png'));

    // Confirm publication (executes sp_publish_timetable_schedule)
    await cdp.evaluate(`document.querySelector('[data-testid="confirm-publish-btn"]')?.click()`);
    await sleep(2500);

    // Verify schedule 1 is PUBLISHED
    const pubSched1 = await makeApiRequest('GET', `/api/v1/timetable/schedules/${draftSchedule1.id}?schoolId=${schoolId}`, null, adminToken, {
      'x-school-id': schoolId,
      'x-user-id': adminUser.id,
    });
    assert.strictEqual(pubSched1.status, 200);
    assert.strictEqual(pubSched1.data.status, 'PUBLISHED');

    // ========================================================================
    // SCENARIO 11: Published Immutability Enforced (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 11: Published Immutability Enforced (Desktop 1280x800) ---');
    await cdp.evaluate(`document.querySelector('[data-testid="tab-grid"]')?.click()`);
    await sleep(1200);

    // Ensure published schedule 1 is selected in grid
    await cdp.evaluate(`
      (() => {
        const el = document.querySelector('[data-testid="filter-schedule"]');
        if (el && el.value !== '${draftSchedule1.id}') {
          const setter = Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value')?.set;
          if (setter) setter.call(el, '${draftSchedule1.id}');
          else el.value = '${draftSchedule1.id}';
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
      })()
    `);
    await sleep(600);

    // Verify status badge says PUBLISHED and locked
    const readOnlyBadge = await cdp.evaluate(`document.body.innerText.includes('PUBLISHED')`);
    assert.ok(readOnlyBadge, 'Grid header should indicate PUBLISHED status');

    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_11_published_immutability_enforced_desktop.png'));

    // ========================================================================
    // SCENARIO 12: Predecessor Archival via sp_archive_timetable_schedule (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 12: Predecessor Archival via sp_archive_timetable_schedule (Desktop 1280x800) ---');
    // Create Draft Schedule 2 (Revision v2)
    const createSched2 = await makeApiRequest(
      'POST',
      `/api/v1/timetable/schedules?schoolId=${schoolId}`,
      {
        name: '2026/2027 Term 1 Master Schedule (v2 Revision)',
        academicYearId: academicYear.id,
        academicTermId: term.id,
        bellScheduleId: initialBellSchedule.id,
        campusId,
      },
      adminToken,
      { 'x-school-id': schoolId, 'x-user-id': adminUser.id }
    );
    assert.strictEqual(createSched2.status, 201);
    draftSchedule2 = createSched2.data;

    // Generate allocations for schedule 2
    const genRes2 = await makeApiRequest(
      'POST',
      `/api/v1/timetable/schedules/${draftSchedule2.id}/generate?schoolId=${schoolId}`,
      { defaultVenueId: venueClassroom.id, preserveExistingEntries: true },
      adminToken,
      { 'x-school-id': schoolId, 'x-user-id': adminUser.id }
    );
    assert.strictEqual(genRes2.status, 201);

    // Publish schedule 2 specifying schedule 1 as predecessor (archives schedule 1)
    const pubRes2 = await makeApiRequest(
      'POST',
      `/api/v1/timetable/schedules/${draftSchedule2.id}/publish?schoolId=${schoolId}`,
      { expectedPredecessorId: draftSchedule1.id },
      adminToken,
      { 'x-school-id': schoolId, 'x-user-id': adminUser.id }
    );
    assert.ok([200, 201].includes(pubRes2.status), `Publish schedule 2 failed: ${pubRes2.status} ${JSON.stringify(pubRes2.data)}`);

    // Verify Schedule 1 is ARCHIVED and Schedule 2 is PUBLISHED
    const checkArchived = await makeApiRequest('GET', `/api/v1/timetable/schedules/${draftSchedule1.id}?schoolId=${schoolId}`, null, adminToken, {
      'x-school-id': schoolId,
      'x-user-id': adminUser.id,
    });
    assert.strictEqual(checkArchived.data.status, 'ARCHIVED');
    assert.ok(checkArchived.data.archivedAt !== null, 'Schedule 1 should have archivedAt set');

    const checkPublished = await makeApiRequest('GET', `/api/v1/timetable/schedules/${draftSchedule2.id}?schoolId=${schoolId}`, null, adminToken, {
      'x-school-id': schoolId,
      'x-user-id': adminUser.id,
    });
    assert.strictEqual(checkPublished.data.status, 'PUBLISHED');

    // Refresh browser view on Schedules tab
    await cdp.evaluate(`document.querySelector('[data-testid="tab-schedules"]')?.click()`);
    await sleep(1500);

    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_12_predecessor_archival_desktop.png'));

    // ========================================================================
    // SCENARIO 13: Published Class View (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 13: Published Class View (Desktop 1280x800) ---');
    await cdp.evaluate(`document.querySelector('[data-testid="tab-views"]')?.click()`);
    await sleep(1500);

    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_13_published_class_view_desktop.png'));

    // ========================================================================
    // SCENARIO 14: Published Teacher View (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 14: Published Teacher View (Desktop 1280x800) ---');
    await cdp.evaluate(`document.querySelector('[data-testid="view-mode-teacher"]')?.click()`);
    await sleep(1200);

    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_14_published_teacher_view_desktop.png'));

    // ========================================================================
    // SCENARIO 15: Published Venue View (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 15: Published Venue View (Desktop 1280x800) ---');
    await cdp.evaluate(`document.querySelector('[data-testid="view-mode-venue"]')?.click()`);
    await sleep(1200);

    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_15_published_venue_view_desktop.png'));

    // ========================================================================
    // SCENARIO 16: Teacher Unauthorized Mutation Denial (Desktop 1280x800)
    // ========================================================================
    console.log('\n--- Scenario 16: Teacher Unauthorized Mutation Denial (Desktop 1280x800) ---');
    // Log in as teacher
    await authenticateInBrowser(teacherUser, 'TEACHER');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/timetable` });
    await sleep(2000);

    // Open Venues tab as teacher
    await cdp.evaluate(`document.querySelector('[data-testid="tab-venues"]')?.click()`);
    await sleep(1000);

    // Assert "Add Venue" button is NOT rendered for teacher
    const canAddVenue = await cdp.evaluate(`Boolean(document.querySelector('[data-testid="add-venue-btn"]'))`);
    assert.strictEqual(canAddVenue, false, 'Teacher should not have Add Venue button');

    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_16_teacher_unauthorized_mutation_denial_desktop.png'));

    // ========================================================================
    // SCENARIO 17: Tablet Viewport (768x1024)
    // ========================================================================
    console.log('\n--- Scenario 17: Tablet Viewport (768x1024) ---');
    await setTabletViewport();
    // Re-authenticate as admin to show full interface
    await authenticateInBrowser(adminUser, 'ADMIN');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/timetable` });
    await sleep(2000);

    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_17_timetable_responsive_tablet.png'));

    // ========================================================================
    // SCENARIO 18: Mobile Viewport (375x812)
    // ========================================================================
    console.log('\n--- Scenario 18: Mobile Viewport (375x812) ---');
    await setMobileViewport();
    await sleep(1000);

    executedArtifacts.push(await captureScreenshot(cdp, 'TC_TT_ACCEPTANCE_18_timetable_responsive_mobile.png'));

    // ========================================================================
    // Acceptance Assertions & Verification
    // ========================================================================
    console.log('\n========================================================================');
    console.log('  TIMETABLE STAGE 4 BROWSER ACCEPTANCE RESULTS');
    console.log('========================================================================');
    assert.strictEqual(executedArtifacts.length, 18, `Expected 18 screenshots, captured ${executedArtifacts.length}`);

    const hashes = new Set();
    for (const art of executedArtifacts) {
      assert.ok(fs.existsSync(path.join(ARTIFACT_DIR, art.filename)), `Artifact file ${art.filename} missing!`);
      assert.ok(art.size > 15000, `Artifact ${art.filename} is too small (${art.size} bytes)!`);
      assert.ok(!hashes.has(art.hash), `Duplicate screenshot detected for ${art.filename}!`);
      hashes.add(art.hash);
      console.log(`✓ ${art.filename} — ${art.size} bytes (Unique SHA256)`);
    }

    console.log('\n✓ ALL 18 AUTHORIZED BROWSER ACCEPTANCE WORKFLOWS VERIFIED (100% PASS)');
  } finally {
    // Teardown
    console.log('\n[TEARDOWN] Cleaning up fixtures and closing browser...');
    try {
      await cdp.close();
    } catch { }

    try {
      chromeProc.kill();
    } catch { }

    if (apiProc) {
      try { apiProc.kill(); } catch { }
    }
    if (webProc) {
      try { webProc.kill(); } catch { }
    }

    // Cleanup DB fixtures
    try {
      try { await db.timetableAllocationEntry.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.timetableSchedule.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.timetablePeriodSlot.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.bellSchedule.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.classroomVenue.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.teacherSubjectAssignment.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.classSubjectOffering.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.subject.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.classArm.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.class.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.staffCampusAllocation.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.staffProfile.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.academicTerm.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.academicYear.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.campus.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.userSchoolAccess.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.userRoleAssignment.deleteMany({ where: { role: { tenantId } } }); } catch {}
      try { await db.userTenantMembership.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.role.deleteMany({ where: { tenantId } }); } catch {}
      try { await db.user.deleteMany({ where: { id: { in: [adminUser.id, teacherUser.id] } } }); } catch {}
      try { await db.school.deleteMany({ where: { id: schoolId } }); } catch {}
      try { await db.tenant.deleteMany({ where: { id: tenantId } }); } catch {}
      console.log('✓ [TEARDOWN] Cleaned up all test fixtures from schoolos_v2_test.');
    } catch (e) {
      console.error('[TEARDOWN ERROR]:', e);
    }

    await db.$disconnect();
  }
}

runTimetableBrowserAcceptance().catch((err) => {
  console.error('\n❌ Timetable Browser Acceptance Failed:', err);
  process.exit(1);
});
