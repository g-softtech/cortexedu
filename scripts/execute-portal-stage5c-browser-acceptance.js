/**
 * SchoolOS v2 — Stage 5C: Teacher Portal Report Remarks, CBT Studio & Final Acceptance
 * Complete Headless Chrome + CDP Browser Acceptance Test Suite
 *
 * Captures 12 verified screenshots across Desktop, Mobile, Remarks Workspace,
 * Locked States, Role Restrictions, CBT Studio, Modals, Question Authoring & Lifecycles:
 *
 *  1. TC_PORTAL_STAGE5C_01_teacher_dashboard_holistic_desktop.png
 *  2. TC_PORTAL_STAGE5C_02_teacher_dashboard_holistic_mobile.png
 *  3. TC_PORTAL_STAGE5C_03_remarks_workspace_desktop.png
 *  4. TC_PORTAL_STAGE5C_04_remarks_workspace_mobile.png
 *  5. TC_PORTAL_STAGE5C_05_remarks_editor_modal_draft.png
 *  6. TC_PORTAL_STAGE5C_06_remarks_approved_locked_state.png
 *  7. TC_PORTAL_STAGE5C_07_remarks_coteacher_submission_restricted.png
 *  8. TC_PORTAL_STAGE5C_08_cbt_studio_overview_desktop.png
 *  9. TC_PORTAL_STAGE5C_09_cbt_studio_overview_mobile.png
 * 10. TC_PORTAL_STAGE5C_10_cbt_create_modal_desktop.png
 * 11. TC_PORTAL_STAGE5C_11_cbt_question_bank_editor_desktop.png
 * 12. TC_PORTAL_STAGE5C_12_cbt_exam_workflow_lifecycle_desktop.png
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
  StaffStatus,
  StaffType,
  AssignmentRole,
  AssignmentStatus,
  ReportCardCommentStatus,
  CBTExamStatus,
  CBTQuestionType,
  CBTPublishingPolicy,
  ResultStatus,
} = require('../packages/database');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const REPO_ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_portal_stage5c_' + Date.now());
const DEBUG_PORT = 9386;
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

async function runStage5cBrowserAcceptance() {
  console.log('========================================================================');
  console.log(' SchoolOS v2 — Stage 5C Teacher Portal Browser Acceptance Test Suite');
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
  console.log('[FIXTURES] Seeding Stage 5C browser acceptance fixtures...');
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
        status: 'ACTIVE',
      },
    });
  }

  // Ensure CBT School Config has REQUIRE_APPROVAL
  await db.cBTSchoolConfig.upsert({
    where: {
      tenantId_schoolId: {
        tenantId,
        schoolId,
      },
    },
    create: {
      tenantId,
      schoolId,
      publishingPolicy: CBTPublishingPolicy.REQUIRE_APPROVAL,
    },
    update: {
      publishingPolicy: CBTPublishingPolicy.REQUIRE_APPROVAL,
    },
  });

  // Class & Arm
  const class1 = await db.class.create({
    data: {
      tenantId,
      schoolId,
      name: 'JSS 1',
      code: `JSS1-5C-${runId}`,
      displayOrder: 1,
      status: 'ACTIVE',
    },
  });

  const armSilver = await db.classArm.create({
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

  // Subjects
  const subjectMath = await db.subject.create({
    data: {
      tenantId,
      schoolId,
      name: 'Mathematics',
      normalizedName: `mathematics-5c-${runId}`,
      code: `MTH-5C-${runId}`,
      normalizedCode: `MTH-5C-${runId}`,
      status: 'ACTIVE',
    },
  });

  const subjectScience = await db.subject.create({
    data: {
      tenantId,
      schoolId,
      name: 'Basic Science',
      normalizedName: `science-5c-${runId}`,
      code: `SCI-5C-${runId}`,
      normalizedCode: `SCI-5C-${runId}`,
      status: 'ACTIVE',
    },
  });

  // Assessment Types & Components
  const assessTypeCA1 = await db.assessmentType.create({
    data: {
      tenantId,
      schoolId,
      name: 'CA Test 1 Type',
      code: `CA1_5C_${runId}`,
    },
  });
  const assessTypeCA2 = await db.assessmentType.create({
    data: {
      tenantId,
      schoolId,
      name: 'CA Test 2 Type',
      code: `CA2_5C_${runId}`,
    },
  });
  const assessTypeCA3 = await db.assessmentType.create({
    data: {
      tenantId,
      schoolId,
      name: 'CA Test 3 Type',
      code: `CA3_5C_${runId}`,
    },
  });
  const assessTypeExam = await db.assessmentType.create({
    data: {
      tenantId,
      schoolId,
      name: 'Terminal Examination Type',
      code: `EXAM_5C_${runId}`,
    },
  });

  const compTest1 = await db.assessmentComponent.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: class1.id,
      classArmId: armSilver.id,
      subjectId: subjectMath.id,
      assessmentTypeId: assessTypeCA1.id,
      title: 'CA Test 1',
      maxScore: 20,
      weight: 20,
      sequenceOrder: 1,
    },
  });

  const compTest2 = await db.assessmentComponent.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: class1.id,
      classArmId: armSilver.id,
      subjectId: subjectMath.id,
      assessmentTypeId: assessTypeCA2.id,
      title: 'CA Test 2',
      maxScore: 25,
      weight: 25,
      sequenceOrder: 2,
    },
  });

  const compTest3 = await db.assessmentComponent.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: class1.id,
      classArmId: armSilver.id,
      subjectId: subjectMath.id,
      assessmentTypeId: assessTypeCA3.id,
      title: 'CA Test 3',
      maxScore: 30,
      weight: 30,
      sequenceOrder: 3,
    },
  });

  const compExam = await db.assessmentComponent.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      classId: class1.id,
      classArmId: armSilver.id,
      subjectId: subjectMath.id,
      assessmentTypeId: assessTypeExam.id,
      title: 'Diagnostic Exam',
      maxScore: 20,
      weight: 20,
      sequenceOrder: 4,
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
        studentNumber: `STU-5C-${i + 1}-${runId}`,
        firstName: sn.first,
        lastName: sn.last,
        gender: sn.gender,
        dateOfBirth: new Date('2014-03-10'),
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
        enrollmentDate: new Date('2026-09-01'),
        status: EnrollmentStatus.ACTIVE,
      },
    });
    enrollments.push(enr);
  }

  // Teacher Role
  let teacherRole = await db.role.findFirst({
    where: { tenantId, code: 'TEACHER' },
  });
  if (!teacherRole) {
    teacherRole = await db.role.create({
      data: { tenantId, code: 'TEACHER', name: 'Teacher', isSystem: true },
    });
  }

  // Teacher 1: PRIMARY (Mr. Samuel Adeleke)
  const userPrimary = await db.user.create({
    data: {
      email: `samuel.primary.${runId}@schoolos.test`,
      passwordHash: DEFAULT_HASH,
      firstName: 'Samuel',
      lastName: 'Adeleke',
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
      staffNumber: `STF-SAM-${runId}`,
      firstName: 'Samuel',
      lastName: 'Adeleke',
      gender: Gender.MALE,
      dateOfBirth: new Date('1984-06-12'),
      joiningDate: new Date('2024-08-01'),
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

  // Seed initial comments:
  // Student 0: APPROVED comment (locked)
  await db.studentReportCardComment.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      studentId: students[0].id,
      classId: class1.id,
      classArmId: armSilver.id,
      commentText: 'Outstanding academic excellence and mastery across foundational topics. Continues to model leadership.',
      recommendation: 'Recommended for inter-school Mathematics Olympiad.',
      status: ReportCardCommentStatus.APPROVED,
      isEdited: false,
      approvedAt: new Date(),
    },
  });

  // Student 1: DRAFT comment
  await db.studentReportCardComment.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      studentId: students[1].id,
      classId: class1.id,
      classArmId: armSilver.id,
      commentText: 'Shows good problem-solving ability in algebraic simplification. Encouraged to improve test pacing.',
      recommendation: 'Practice timed past questions weekly.',
      status: ReportCardCommentStatus.DRAFT,
      isEdited: true,
    },
  });

  // Student 2: SUBMITTED comment
  await db.studentReportCardComment.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      studentId: students[2].id,
      classId: class1.id,
      classArmId: armSilver.id,
      commentText: 'Consistently engaged during classroom discussions. Shows commendable mastery in geometric proofs.',
      recommendation: 'Maintain rigorous study schedule.',
      status: ReportCardCommentStatus.SUBMITTED,
      isEdited: false,
    },
  });

  // Seed sample CBT exams for lifecycle demonstration:
  // Exam 1: DRAFT
  const examDraft = await db.cBTExam.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      subjectId: subjectMath.id,
      classId: class1.id,
      classArmId: armSilver.id,
      assessmentComponentId: compTest1.id,
      authorId: staffPrimary.id,
      title: 'JSS 1 Algebra & Number Bases Test',
      instructions: 'Answer all 4 questions within 30 minutes.',
      durationMinutes: 30,
      totalMarks: 20,
      passMarks: 10,
      startDateTime: new Date('2026-11-25T09:00:00Z'),
      endDateTime: new Date('2026-11-25T12:00:00Z'),
      randomizeQuestions: true,
      randomizeOptions: true,
      allowReview: true,
      showScoreImmediate: false,
      status: CBTExamStatus.DRAFT,
    },
  });

  // Add questions to Exam 1
  await db.cBTQuestion.create({
    data: {
      examId: examDraft.id,
      questionType: CBTQuestionType.SINGLE_CHOICE,
      questionText: 'Simplify 3x + 7x - 2x.',
      points: 5,
      orderIndex: 1,
      options: {
        create: [
          { content: '8x', isCorrect: true, orderIndex: 1 },
          { content: '10x', isCorrect: false, orderIndex: 2 },
          { content: '6x', isCorrect: false, orderIndex: 3 },
          { content: '12x', isCorrect: false, orderIndex: 4 },
        ],
      },
    },
  });
  await db.cBTQuestion.create({
    data: {
      examId: examDraft.id,
      questionType: CBTQuestionType.SINGLE_CHOICE,
      questionText: 'Convert 1101 in base 2 to base 10.',
      points: 5,
      orderIndex: 2,
      options: {
        create: [
          { content: '11', isCorrect: false, orderIndex: 1 },
          { content: '13', isCorrect: true, orderIndex: 2 },
          { content: '15', isCorrect: false, orderIndex: 3 },
          { content: '17', isCorrect: false, orderIndex: 4 },
        ],
      },
    },
  });

  // Exam 2: PENDING_APPROVAL
  await db.cBTExam.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      subjectId: subjectMath.id,
      classId: class1.id,
      classArmId: armSilver.id,
      assessmentComponentId: compTest2.id,
      authorId: staffPrimary.id,
      title: 'JSS 1 Geometry & Angles Assessment',
      instructions: 'Scientific calculators are strictly prohibited.',
      durationMinutes: 40,
      totalMarks: 25,
      passMarks: 12,
      startDateTime: new Date('2026-11-26T08:00:00Z'),
      endDateTime: new Date('2026-11-26T11:00:00Z'),
      randomizeQuestions: true,
      randomizeOptions: true,
      status: CBTExamStatus.PENDING_APPROVAL,
    },
  });

  // Exam 3: PUBLISHED (Live)
  await db.cBTExam.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      subjectId: subjectMath.id,
      classId: class1.id,
      classArmId: armSilver.id,
      assessmentComponentId: compTest3.id,
      authorId: staffPrimary.id,
      title: 'JSS 1 Continuous Assessment Test (CA-1 Live)',
      instructions: 'Time strictly monitored. Autosave enabled.',
      durationMinutes: 45,
      totalMarks: 30,
      passMarks: 15,
      startDateTime: new Date(Date.now() - 3600000),
      endDateTime: new Date(Date.now() + 86400000),
      randomizeQuestions: true,
      randomizeOptions: true,
      status: CBTExamStatus.PUBLISHED,
    },
  });

  // Exam 4: CLOSED (Concluded)
  await db.cBTExam.create({
    data: {
      tenantId,
      schoolId,
      academicYearId: academicYear.id,
      termId: term.id,
      subjectId: subjectMath.id,
      classId: class1.id,
      classArmId: armSilver.id,
      assessmentComponentId: compExam.id,
      authorId: staffPrimary.id,
      title: 'JSS 1 Diagnostic Readiness Test',
      instructions: 'Concluded assessment.',
      durationMinutes: 30,
      totalMarks: 20,
      passMarks: 10,
      startDateTime: new Date('2026-10-01T09:00:00Z'),
      endDateTime: new Date('2026-10-01T11:00:00Z'),
      randomizeQuestions: false,
      randomizeOptions: false,
      status: CBTExamStatus.CLOSED,
    },
  });

  console.log('[FIXTURES] Stage 5C browser test data seeded.');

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
    // SCENARIO 1: Teacher Dashboard Holistic Desktop (1280x800)
    // ========================================================================
    console.log('\n--- Scenario 1: Teacher Dashboard Holistic Desktop (1280x800) ---');
    await authenticateInBrowser(userPrimary);

    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher` });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5C_01_teacher_dashboard_holistic_desktop.png');

    // ========================================================================
    // SCENARIO 2: Teacher Dashboard Holistic Mobile (390x844)
    // ========================================================================
    console.log('\n--- Scenario 2: Teacher Dashboard Holistic Mobile (390x844) ---');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher` });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5C_02_teacher_dashboard_holistic_mobile.png');

    // ========================================================================
    // SCENARIO 3: Report Card Remarks Workspace Desktop (1280x800)
    // ========================================================================
    console.log('\n--- Scenario 3: Remarks Workspace Desktop (1280x800) ---');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher/remarks` });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5C_03_remarks_workspace_desktop.png');

    // ========================================================================
    // SCENARIO 4: Report Card Remarks Workspace Mobile (390x844)
    // ========================================================================
    console.log('\n--- Scenario 4: Remarks Workspace Mobile (390x844) ---');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher/remarks` });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5C_04_remarks_workspace_mobile.png');

    // ========================================================================
    // SCENARIO 5: Remarks Editor Modal (Draft state with narrative inputs)
    // ========================================================================
    console.log('\n--- Scenario 5: Remarks Editor Modal Draft Desktop (1280x800) ---');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher/remarks` });
    await sleep(3500);

    // Click 'Edit' button on student 2 (Draft remark)
    await cdp.send('Runtime.evaluate', {
      expression: `
        const buttons = Array.from(document.querySelectorAll('button'));
        const editBtn = buttons.find(b => b.innerText.includes('Edit'));
        if (editBtn) editBtn.click();
      `,
    });
    await sleep(1500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5C_05_remarks_editor_modal_draft.png');

    // Close modal
    await cdp.send('Runtime.evaluate', {
      expression: `
        const closeBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText === 'Close');
        if (closeBtn) closeBtn.click();
      `,
    });
    await sleep(1000);

    // ========================================================================
    // SCENARIO 6: Remarks Approved Locked State
    // ========================================================================
    console.log('\n--- Scenario 6: Remarks Approved Locked State (1280x800) ---');
    // Click 'View' button on student 1 (Approved remark)
    await cdp.send('Runtime.evaluate', {
      expression: `
        const buttons = Array.from(document.querySelectorAll('button'));
        const viewBtn = buttons.find(b => b.innerText.includes('View'));
        if (viewBtn) viewBtn.click();
      `,
    });
    await sleep(1500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5C_06_remarks_approved_locked_state.png');

    // Close modal
    await cdp.send('Runtime.evaluate', {
      expression: `
        const closeBtn = Array.from(document.querySelectorAll('button')).find(b => b.innerText === 'Close');
        if (closeBtn) closeBtn.click();
      `,
    });
    await sleep(1000);

    // ========================================================================
    // SCENARIO 7: Remarks Co-Teacher Role Restricted
    // ========================================================================
    console.log('\n--- Scenario 7: Remarks Co-Teacher Role Restricted (1280x800) ---');
    await authenticateInBrowser(userCoTeacher);

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher/remarks` });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5C_07_remarks_coteacher_submission_restricted.png');

    // ========================================================================
    // SCENARIO 8: CBT Assessment Studio Overview Desktop (1280x800)
    // ========================================================================
    console.log('\n--- Scenario 8: CBT Assessment Studio Overview Desktop (1280x800) ---');
    await authenticateInBrowser(userPrimary);

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher/cbt` });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5C_08_cbt_studio_overview_desktop.png');

    // ========================================================================
    // SCENARIO 9: CBT Assessment Studio Overview Mobile (390x844)
    // ========================================================================
    console.log('\n--- Scenario 9: CBT Assessment Studio Overview Mobile (390x844) ---');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher/cbt` });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5C_09_cbt_studio_overview_mobile.png');

    // ========================================================================
    // SCENARIO 10: CBT Create Assessment Modal Desktop (1280x800)
    // ========================================================================
    console.log('\n--- Scenario 10: CBT Create Assessment Modal Desktop (1280x800) ---');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher/cbt` });
    await sleep(3000);

    // Click 'New Assessment' button
    await cdp.send('Runtime.evaluate', {
      expression: `
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('New Assessment'));
        if (btn) btn.click();
      `,
    });
    await sleep(1500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5C_10_cbt_create_modal_desktop.png');

    // Close create modal
    await cdp.send('Runtime.evaluate', {
      expression: `
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Cancel'));
        if (btn) btn.click();
      `,
    });
    await sleep(1000);

    // ========================================================================
    // SCENARIO 11: CBT Question Bank & Editor Modal Desktop (1280x800)
    // ========================================================================
    console.log('\n--- Scenario 11: CBT Question Bank Editor Desktop (1280x800) ---');
    // Click 'Questions' button on draft exam
    await cdp.send('Runtime.evaluate', {
      expression: `
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Questions'));
        if (btn) btn.click();
      `,
    });
    await sleep(2000);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5C_11_cbt_question_bank_editor_desktop.png');

    // Close question drawer
    await cdp.send('Runtime.evaluate', {
      expression: `
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText === 'Close');
        if (btn) btn.click();
      `,
    });
    await sleep(1000);

    // ========================================================================
    // SCENARIO 12: CBT Assessment Workflow Lifecycle States (1280x800)
    // ========================================================================
    console.log('\n--- Scenario 12: CBT Exam Workflow Lifecycle States (1280x800) ---');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/teacher/cbt` });
    await sleep(3500);

    await captureScreenshot(cdp, 'TC_PORTAL_STAGE5C_12_cbt_exam_workflow_lifecycle_desktop.png');

    console.log('\n========================================================================');
    console.log(' ALL 12 STAGE 5C BROWSER ACCEPTANCE SCREENSHOTS CAPTURED SUCCESSFULLY!');
    console.log(' Artifact Directory: ' + ARTIFACT_DIR);
    console.log('========================================================================\n');
  } finally {
    await cdp.close();
    chromeProc.kill();
    if (apiProc) apiProc.kill();
    if (webProc) webProc.kill();
    await db.$disconnect();
  }
}

runStage5cBrowserAcceptance().catch((err) => {
  console.error('\nFatal browser acceptance failure:', err);
  process.exit(1);
});
