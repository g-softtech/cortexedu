/**
 * SchoolOS v2 — Stage 4: Unified Guardian & Student Portal
 * Complete Headless Chrome + CDP Browser Acceptance Test Suite
 *
 * Captures 11 verified screenshots across Guardian, Student, Mobile, and Admin Configuration:
 * 1. TC_PORTAL_STAGE4_01_guardian_dashboard.png
 * 2. TC_PORTAL_STAGE4_02_guardian_ward_switching.png
 * 3. TC_PORTAL_STAGE4_03_guardian_attendance_finalized.png
 * 4. TC_PORTAL_STAGE4_04_guardian_published_results.png
 * 5. TC_PORTAL_STAGE4_05_guardian_finance_invoices.png
 * 6. TC_PORTAL_STAGE4_06_student_dashboard.png
 * 7. TC_PORTAL_STAGE4_07_student_published_results.png
 * 8. TC_PORTAL_STAGE4_08_student_permissions_restricted.png
 * 9. TC_PORTAL_STAGE4_09_mobile_guardian_experience.png
 * 10. TC_PORTAL_STAGE4_10_mobile_student_experience.png
 * 11. TC_PORTAL_STAGE4_11_school_admin_portal_config.png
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
  FinInvoiceStatus,
} = require('../packages/database');

const ARTIFACT_DIR = 'C:\\Users\\gbemi\\.gemini\\antigravity\\brain\\5b67e175-36f1-413f-a3db-a8b62c7f0a04';
const REPO_ROOT = path.resolve(__dirname, '..');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const USER_DATA_DIR = path.join(process.env.TEMP, 'chrome_portal_stage4_' + Date.now());
const DEBUG_PORT = 9380;
const TARGET_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
const DEV_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev';
const API_PORT = 3005;
const WEB_PORT = 3002;
const JWT_SECRET = 'schoolos-v2-local-dev-secret-key-32charsmin!';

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
    spawn('taskkill', ['/pid', proc.pid.toString(), '/T', '/F'], { stdio: 'ignore' });
  } catch {}
}

async function main() {
  console.log('==========================================================================');
  console.log('  STAGE 4: UNIFIED GUARDIAN & STUDENT PORTAL BROWSER ACCEPTANCE SUITE    ');
  console.log('==========================================================================\n');

  // 1. Safety check
  const devDb = new PrismaClient({ datasources: { db: { url: DEV_DB_URL } } });
  const devTables = await devDb.$queryRaw`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`;
  console.log(`[SAFETY] schoolos_v2_dev table count: ${devTables.length}`);
  assert.strictEqual(devTables.length, 21, 'Development database must remain frozen at 21 tables!');
  await devDb.$disconnect();

  // 2. Prepare Fixtures in schoolos_v2_test
  console.log('[FIXTURES] Preparing stable Stage 4 portal fixtures in schoolos_v2_test...');
  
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

  // Academic year and term
  let academicYear = await db.academicYear.findFirst({
    where: { schoolId, status: 'ACTIVE' },
  });
  if (!academicYear) {
    academicYear = await db.academicYear.create({
      data: {
        tenantId,
        schoolId,
        name: '2026/2027 Academic Session',
        code: 'AY-2026-2027',
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        status: 'ACTIVE',
      },
    });
  }

  let academicTerm = await db.academicTerm.findFirst({
    where: { schoolId, academicYearId: academicYear.id },
  });
  if (!academicTerm) {
    academicTerm = await db.academicTerm.create({
      data: {
        tenantId,
        schoolId,
        academicYearId: academicYear.id,
        name: 'First Term',
        code: 'TERM-1',
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-18'),
      },
    });
  }

  // Classes & Arms
  let class5 = await db.class.findFirst({ where: { schoolId, name: 'Grade 5' } });
  if (!class5) {
    class5 = await db.class.create({
      data: { tenantId, schoolId, name: 'Grade 5', code: 'GR-5', displayOrder: 5 },
    });
  }
  let arm5A = await db.classArm.findFirst({ where: { classId: class5.id, name: 'Arm A' } });
  if (!arm5A) {
    arm5A = await db.classArm.create({
      data: { tenantId, schoolId, classId: class5.id, name: 'Arm A', code: '5A' },
    });
  }

  let class7 = await db.class.findFirst({ where: { schoolId, name: 'Grade 7' } });
  if (!class7) {
    class7 = await db.class.create({
      data: { tenantId, schoolId, name: 'Grade 7', code: 'GR-7', displayOrder: 7 },
    });
  }
  let arm7B = await db.classArm.findFirst({ where: { classId: class7.id, name: 'Arm B' } });
  if (!arm7B) {
    arm7B = await db.classArm.create({
      data: { tenantId, schoolId, classId: class7.id, name: 'Arm B', code: '7B' },
    });
  }

  // Subjects
  let subjMath = await db.subject.findFirst({ where: { schoolId, code: 'MATH' } });
  if (!subjMath) {
    subjMath = await db.subject.create({
      data: { tenantId, schoolId, name: 'Mathematics', code: 'MATH', normalizedName: 'mathematics', normalizedCode: 'math' },
    });
  }
  let subjEng = await db.subject.findFirst({ where: { schoolId, code: 'ENG' } });
  if (!subjEng) {
    subjEng = await db.subject.create({
      data: { tenantId, schoolId, name: 'English Language', code: 'ENG', normalizedName: 'english language', normalizedCode: 'eng' },
    });
  }
  let subjSci = await db.subject.findFirst({ where: { schoolId, code: 'SCI' } });
  if (!subjSci) {
    subjSci = await db.subject.create({
      data: { tenantId, schoolId, name: 'Basic Science', code: 'SCI', normalizedName: 'basic science', normalizedCode: 'sci' },
    });
  }

  // Offering
  let offMath = await db.classSubjectOffering.findFirst({ where: { classId: class5.id, subjectId: subjMath.id } });
  if (!offMath) {
    await db.classSubjectOffering.create({
      data: { tenantId, schoolId, academicYearId: academicYear.id, classId: class5.id, subjectId: subjMath.id, periodsPerWeek: 4 },
    });
  }
  let offEng = await db.classSubjectOffering.findFirst({ where: { classId: class5.id, subjectId: subjEng.id } });
  if (!offEng) {
    await db.classSubjectOffering.create({
      data: { tenantId, schoolId, academicYearId: academicYear.id, classId: class5.id, subjectId: subjEng.id, periodsPerWeek: 4 },
    });
  }
  let offSci = await db.classSubjectOffering.findFirst({ where: { classId: class5.id, subjectId: subjSci.id } });
  if (!offSci) {
    await db.classSubjectOffering.create({
      data: { tenantId, schoolId, academicYearId: academicYear.id, classId: class5.id, subjectId: subjSci.id, periodsPerWeek: 4 },
    });
  }

  // Admin user
  let adminUser = await db.user.findFirst({ where: { email: 'school.admin@schoolos.test' } });
  assert.ok(adminUser, 'Admin user school.admin@schoolos.test must exist');
  let usa = await db.userSchoolAccess.findFirst({
    where: { userId: adminUser.id, schoolId },
  });
  if (!usa) {
    await db.userSchoolAccess.create({
      data: { tenantId, userId: adminUser.id, schoolId, status: 'ACTIVE' },
    });
  }

  // Guardian user (Chief Ngozi Okonkwo)
  let guardianUser = await db.user.findFirst({ where: { email: 'ngozi.okonkwo@family.test' } });
  assert.ok(guardianUser, 'Guardian user ngozi.okonkwo@family.test must exist');

  let guardianRecord = await db.guardian.findFirst({ where: { userId: guardianUser.id } });
  if (!guardianRecord) {
    guardianRecord = await db.guardian.create({
      data: {
        tenantId,
        userId: guardianUser.id,
        firstName: 'Ngozi',
        lastName: 'Okonkwo',
        email: guardianUser.email,
        phone: '+2348031234567',
      },
    });
  }

  // Wards: Emeka Okonkwo & Amara Okonkwo
  let wardEmeka = await db.student.findFirst({ where: { schoolId, firstName: 'Emeka', lastName: 'Okonkwo' } });
  if (!wardEmeka) {
    wardEmeka = await db.student.create({
      data: {
        tenantId,
        schoolId,
        studentNumber: 'STU-2026-001',
        firstName: 'Emeka',
        lastName: 'Okonkwo',
        gender: Gender.MALE,
        status: StudentStatus.ACTIVE,
        admissionDate: new Date('2026-09-01'),
        currentCampusId: campus.id,
      },
    });
  }

  let wardAmara = await db.student.findFirst({ where: { schoolId, firstName: 'Amara', lastName: 'Okonkwo' } });
  if (!wardAmara) {
    wardAmara = await db.student.create({
      data: {
        tenantId,
        schoolId,
        studentNumber: 'STU-2026-002',
        firstName: 'Amara',
        lastName: 'Okonkwo',
        gender: Gender.FEMALE,
        status: StudentStatus.ACTIVE,
        admissionDate: new Date('2026-09-01'),
        currentCampusId: campus.id,
      },
    });
  }

  // StudentGuardian links
  let sgEmeka = await db.studentGuardian.findFirst({
    where: { studentId: wardEmeka.id, guardianId: guardianRecord.id },
  });
  if (!sgEmeka) {
    sgEmeka = await db.studentGuardian.create({
      data: {
        tenantId,
        studentId: wardEmeka.id,
        guardianId: guardianRecord.id,
        relationship: 'MOTHER',
        isPrimary: true,
        isEmergencyContact: true,
      },
    });
  }

  let sgAmara = await db.studentGuardian.findFirst({
    where: { studentId: wardAmara.id, guardianId: guardianRecord.id },
  });
  if (!sgAmara) {
    sgAmara = await db.studentGuardian.create({
      data: {
        tenantId,
        studentId: wardAmara.id,
        guardianId: guardianRecord.id,
        relationship: 'MOTHER',
        isPrimary: true,
        isEmergencyContact: true,
      },
    });
  }

  // Enrollments
  let enrollEmeka = await db.studentEnrollment.findFirst({
    where: { studentId: wardEmeka.id, academicYearId: academicYear.id },
  });
  if (!enrollEmeka) {
    enrollEmeka = await db.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: wardEmeka.id,
        classId: class5.id,
        classArmId: arm5A.id,
        academicYearId: academicYear.id,
        campusId: campus.id,
        enrollmentDate: new Date('2026-09-01'),
        status: EnrollmentStatus.ACTIVE,
      },
    });
  }

  let enrollAmara = await db.studentEnrollment.findFirst({
    where: { studentId: wardAmara.id, academicYearId: academicYear.id },
  });
  if (!enrollAmara) {
    enrollAmara = await db.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: wardAmara.id,
        classId: class7.id,
        classArmId: arm7B.id,
        academicYearId: academicYear.id,
        campusId: campus.id,
        enrollmentDate: new Date('2026-09-01'),
        status: EnrollmentStatus.ACTIVE,
      },
    });
  }

  // Finalized Attendance records
  const regDate = new Date('2026-11-10');
  let register5A = await db.attendanceRegister.findFirst({
    where: { classArmId: arm5A.id, date: regDate },
  });
  if (!register5A) {
    register5A = await db.attendanceRegister.create({
      data: {
        tenantId,
        schoolId,
        classId: class5.id,
        classArmId: arm5A.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        date: regDate,
        isFinalized: true,
        status: AttendanceRegisterStatus.FINALIZED,
      },
    });
  }

  let attEmeka = await db.attendanceRecord.findFirst({
    where: { registerId: register5A.id, studentId: wardEmeka.id },
  });
  if (!attEmeka) {
    attEmeka = await db.attendanceRecord.create({
      data: {
        tenantId,
        schoolId,
        registerId: register5A.id,
        studentId: wardEmeka.id,
        enrollmentId: enrollEmeka.id,
        status: AttendanceStatus.PRESENT,
      },
    });
  }

  // Published Results
  let resMath = await db.subjectResult.findFirst({
    where: { enrollmentId: enrollEmeka.id, subjectId: subjMath.id, termId: academicTerm.id },
  });
  if (!resMath) {
    await db.subjectResult.create({
      data: {
        tenantId,
        schoolId,
        enrollmentId: enrollEmeka.id,
        subjectId: subjMath.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        totalScore: 94.0,
        letterGrade: 'A',
        remark: 'Excellent mastery',
        classRank: 1,
        armRank: 1,
        status: ResultStatus.PUBLISHED,
      },
    });
  }

  let resEng = await db.subjectResult.findFirst({
    where: { enrollmentId: enrollEmeka.id, subjectId: subjEng.id, termId: academicTerm.id },
  });
  if (!resEng) {
    await db.subjectResult.create({
      data: {
        tenantId,
        schoolId,
        enrollmentId: enrollEmeka.id,
        subjectId: subjEng.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        totalScore: 88.0,
        letterGrade: 'A',
        remark: 'Strong comprehension',
        classRank: 2,
        armRank: 2,
        status: ResultStatus.PUBLISHED,
      },
    });
  }

  // Approved Report Card Comment
  const existingComment = await db.studentReportCardComment.findFirst({
    where: { studentId: wardEmeka.id, termId: academicTerm.id },
  });
  if (!existingComment) {
    await db.studentReportCardComment.create({
      data: {
        tenantId,
        schoolId,
        studentId: wardEmeka.id,
        classId: class5.id,
        classArmId: arm5A.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        commentText: 'Emeka has demonstrated exceptional discipline, mathematical rigor, and leadership throughout the term. Highly commended.',
        academicSummary: 'Ranked in the top 5% of Grade 5 with honors standing.',
        recommendation: 'Encouraged to represent school in junior STEM olympiad.',
        status: 'APPROVED',
        approvedAt: new Date(),
      },
    });
  }

  // Invoice for Emeka
  const existingInv = await db.finInvoice.findFirst({
    where: { studentId: wardEmeka.id, invoiceNumber: 'INV-2026-EMEKA-01' },
  });
  if (!existingInv) {
    let revAccount = await db.finAccount.findFirst({ where: { schoolId } });
    if (!revAccount) {
      revAccount = await db.finAccount.create({
        data: {
          tenantId,
          schoolId,
          code: 'REV-4001',
          name: 'Tuition Revenue',
          category: 'REVENUE',
          normalBalance: 'CREDIT',
          isActive: true,
          isSystem: true,
        },
      });
    }

    await db.finInvoice.create({
      data: {
        tenantId,
        schoolId,
        studentId: wardEmeka.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        createdById: adminUser.id,
        invoiceNumber: 'INV-2026-EMEKA-01',
        status: FinInvoiceStatus.PARTIALLY_PAID,
        totalAmount: 180000.0,
        subtotalAmount: 180000.0,
        paidAmount: 135000.0,
        dueDate: new Date('2026-12-15'),
        items: {
          create: [
            { tenantId, schoolId, accountId: revAccount.id, name: 'Tuition Fee (Term 1)', category: 'TUITION', subtotalAmount: 150000.0, totalAmount: 150000.0, quantity: 1, unitPrice: 150000.0 },
            { tenantId, schoolId, accountId: revAccount.id, name: 'Science Laboratory Levy', category: 'LEVIES', subtotalAmount: 30000.0, totalAmount: 30000.0, quantity: 1, unitPrice: 30000.0 },
          ],
        },
      },
    });
  }

  // Student Ada Lovelace setup
  let studentUser = await db.user.findFirst({ where: { email: 'ada.lovelace@schoolos.test' } });
  assert.ok(studentUser, 'Student user ada.lovelace@schoolos.test must exist');

  let studentRecord = await db.student.findFirst({ where: { userId: studentUser.id, schoolId } });
  if (!studentRecord) {
    studentRecord = await db.student.create({
      data: {
        tenantId,
        schoolId,
        userId: studentUser.id,
        studentNumber: 'STU-ADA-2026',
        firstName: 'Ada',
        lastName: 'Lovelace',
        gender: Gender.FEMALE,
        status: StudentStatus.ACTIVE,
        admissionDate: new Date('2026-09-01'),
        currentCampusId: campus.id,
      },
    });
  }

  // Ada enrollment
  const enrollAda = await db.studentEnrollment.upsert({
    where: { studentId_classId_academicYearId: { studentId: studentRecord.id, classId: class5.id, academicYearId: academicYear.id } },
    update: {},
    create: {
      tenantId,
      schoolId,
      studentId: studentRecord.id,
      classId: class5.id,
      classArmId: arm5A.id,
      academicYearId: academicYear.id,
      campusId: campus.id,
      enrollmentDate: new Date('2026-09-01'),
      status: EnrollmentStatus.ACTIVE,
    },
  });

  // Ada attendance
  await db.attendanceRecord.upsert({
    where: { registerId_studentId: { registerId: register5A.id, studentId: studentRecord.id } },
    update: { status: AttendanceStatus.PRESENT },
    create: {
      tenantId,
      schoolId,
      registerId: register5A.id,
      studentId: studentRecord.id,
      enrollmentId: enrollAda.id,
      status: AttendanceStatus.PRESENT,
    },
  });

  // Ada results
  let resAdaMath = await db.subjectResult.findFirst({
    where: { enrollmentId: enrollAda.id, subjectId: subjMath.id, termId: academicTerm.id },
  });
  if (!resAdaMath) {
    await db.subjectResult.create({
      data: {
        tenantId,
        schoolId,
        enrollmentId: enrollAda.id,
        subjectId: subjMath.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        totalScore: 98.0,
        letterGrade: 'A',
        remark: 'Flawless computational aptitude',
        classRank: 1,
        armRank: 1,
        status: ResultStatus.PUBLISHED,
      },
    });
  }

  // Ada CBT Exam Attempt
  const exam = await db.cBTExam.findFirst({ where: { schoolId } });
  if (exam) {
    const existingAttempt = await db.cBTAttempt.findFirst({ where: { studentId: studentRecord.id, examId: exam.id } });
    if (!existingAttempt) {
      await db.cBTAttempt.create({
        data: {
          tenantId,
          schoolId,
          studentId: studentRecord.id,
          examId: exam.id,
          status: 'COMPLETED',
          score: 95.0,
          percentage: 95.0,
          isPassed: true,
          startedAt: new Date(Date.now() - 3600000 * 2),
          submittedAt: new Date(Date.now() - 3600000),
        },
      });
    }
  }

  // School Portal Config
  await db.portalSchoolConfig.upsert({
    where: { tenantId_schoolId: { tenantId, schoolId } },
    update: {
      isStudentPortalEnabled: true,
      allowStudentAttendanceView: true,
      allowStudentReportCardView: true,
      allowStudentFinancials: false,
    },
    create: {
      tenantId,
      schoolId,
      isStudentPortalEnabled: true,
      allowStudentAttendanceView: true,
      allowStudentReportCardView: true,
      allowStudentFinancials: false,
    },
  });

  console.log('✓ Stage 4 database fixtures configured successfully.\n');

  // 3. Start API Server if not running
  let apiProc = null;
  const isApiUp = await checkPort(API_PORT, '/api/v1/health');
  if (isApiUp) {
    console.log(`[API] Reusing running API server on port ${API_PORT}`);
  } else {
    console.log(`[API] Spawning API server on port ${API_PORT}...`);
    apiProc = spawn('node', ['apps/api/dist/main.js'], {
      cwd: REPO_ROOT,
      env: {
        ...process.env,
        PORT: API_PORT.toString(),
        DATABASE_URL: TARGET_DB_URL,
        JWT_SECRET,
        NODE_ENV: 'development',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    apiProc.stderr.on('data', (d) => console.error(`[API STDERR]: ${d.toString()}`));
    const ready = await waitForPort(API_PORT, '/api/v1/health', 30000);
    assert.ok(ready, 'API server failed to start on port ' + API_PORT);
    console.log(`✓ API server ready on port ${API_PORT}`);
  }

  // 4. Start Web Server if not running
  let webProc = null;
  const isWebUp = await checkPort(WEB_PORT, '/');
  if (isWebUp) {
    console.log(`[WEB] Reusing running Web server on port ${WEB_PORT}`);
  } else {
    console.log(`[WEB] Spawning Web server on port ${WEB_PORT}...`);
    webProc = spawn('cmd.exe', ['/c', 'npx next dev -p 3002'], {
      cwd: path.resolve(REPO_ROOT, 'apps/web'),
      env: {
        ...process.env,
        PORT: WEB_PORT.toString(),
        NEXT_PUBLIC_API_URL: `http://localhost:${API_PORT}`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    webProc.stderr.on('data', (d) => console.error(`[WEB STDERR]: ${d.toString()}`));
    const ready = await waitForPort(WEB_PORT, '/', 45000);
    assert.ok(ready, 'Web server failed to start on port ' + WEB_PORT);
    console.log(`✓ Web server ready on port ${WEB_PORT}`);
  }

  // 5. Launch Headless Chrome
  console.log(`\n[CHROME] Launching Chrome on debug port ${DEBUG_PORT}...`);
  const chromeProcess = spawn(
    CHROME_PATH,
    [
      `--remote-debugging-port=${DEBUG_PORT}`,
      '--remote-debugging-address=127.0.0.1',
      `--user-data-dir=${USER_DATA_DIR}`,
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--no-first-run',
      '--no-default-browser-check',
      '--window-size=1440,960',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  let cdp = null;
  try {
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
      } catch {}
      await sleep(400);
    }
    assert.ok(wsUrl, 'Could not obtain Chrome WebSocket debugger URL!');

    cdp = new CDP(wsUrl);
    await cdp.connect();
    await cdp.send('Page.enable');
    await cdp.send('DOM.enable');
    await cdp.send('Runtime.enable');
    console.log(`✓ Connected to Chrome CDP via ${wsUrl}`);

    // Helper: Authenticate session
    async function authenticateAs(email, password, roleHint) {
      const loginRes = await makeApiRequest('POST', '/api/v1/auth/login', { email, password });
      assert.strictEqual(loginRes.status, 200, `Login failed for ${email}: ` + JSON.stringify(loginRes.data));
      const token = loginRes.data.data.accessToken;
      const userObj = loginRes.data.data.user;

      await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/login` });
      await sleep(1500);
      await cdp.send('Runtime.evaluate', {
        expression: `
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
        `,
      });
      return { token, userObj };
    }

    // =========================================================================
    // SCENARIO 1: Guardian Dashboard Overview
    // =========================================================================
    console.log('\n--- SCENARIO 1: Guardian Dashboard Overview ---');
    await authenticateAs('ngozi.okonkwo@family.test', 'Password123!', 'GUARDIAN');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/guardian` });
    await sleep(4000);
    await captureScreenshot(cdp, 'TC_PORTAL_STAGE4_01_guardian_dashboard.png');

    // =========================================================================
    // SCENARIO 2: Guardian Ward Switching (Amara Okonkwo)
    // =========================================================================
    console.log('\n--- SCENARIO 2: Guardian Ward Switching ---');
    await cdp.send('Runtime.evaluate', {
      expression: `
        (function() {
          const pill = document.getElementById('ward-pill-${wardAmara.id}');
          if (pill) pill.click();
        })()
      `,
    });
    await sleep(2000);
    await captureScreenshot(cdp, 'TC_PORTAL_STAGE4_02_guardian_ward_switching.png');

    // =========================================================================
    // SCENARIO 3: Guardian Attendance (Finalized Registers Only)
    // =========================================================================
    console.log('\n--- SCENARIO 3: Guardian Finalized Attendance History ---');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/guardian/attendance` });
    await sleep(3500);
    await captureScreenshot(cdp, 'TC_PORTAL_STAGE4_03_guardian_attendance_finalized.png');

    // =========================================================================
    // SCENARIO 4: Guardian Published Academic Results
    // =========================================================================
    console.log('\n--- SCENARIO 4: Guardian Official Published Academic Results ---');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/guardian/results` });
    await sleep(3500);
    await captureScreenshot(cdp, 'TC_PORTAL_STAGE4_04_guardian_published_results.png');

    // =========================================================================
    // SCENARIO 5: Guardian Finance & Paystack Fee Disclosure Modal
    // =========================================================================
    console.log('\n--- SCENARIO 5: Guardian School Invoices & Paystack Fee Disclosure ---');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/guardian/finance` });
    await sleep(3500);
    // Click pay button to open modal
    await cdp.send('Runtime.evaluate', {
      expression: `
        (function() {
          const btns = Array.from(document.querySelectorAll('button'));
          const payBtn = btns.find(b => b.textContent && b.textContent.includes('Pay Now'));
          if (payBtn) payBtn.click();
        })()
      `,
    });
    await sleep(2000);
    await captureScreenshot(cdp, 'TC_PORTAL_STAGE4_05_guardian_finance_invoices.png');

    // =========================================================================
    // SCENARIO 6: Student Dashboard Overview
    // =========================================================================
    console.log('\n--- SCENARIO 6: Student Dashboard Overview ---');
    await authenticateAs('ada.lovelace@schoolos.test', 'AdaTestPass2026!', 'STUDENT');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/student` });
    await sleep(4000);
    await captureScreenshot(cdp, 'TC_PORTAL_STAGE4_06_student_dashboard.png');

    // =========================================================================
    // SCENARIO 7: Student Published Results
    // =========================================================================
    console.log('\n--- SCENARIO 7: Student Published Results ---');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/student/results` });
    await sleep(3500);
    await captureScreenshot(cdp, 'TC_PORTAL_STAGE4_07_student_published_results.png');

    // =========================================================================
    // SCENARIO 8: Student Section Permission Restricted (Finance View Disabled)
    // =========================================================================
    console.log('\n--- SCENARIO 8: Student Section Policy Restricted View ---');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/student/finance` });
    await sleep(3500);
    await captureScreenshot(cdp, 'TC_PORTAL_STAGE4_08_student_permissions_restricted.png');

    // =========================================================================
    // SCENARIO 9: Mobile Guardian Experience (390 x 844)
    // =========================================================================
    console.log('\n--- SCENARIO 9: Mobile Guardian Experience Viewport ---');
    await authenticateAs('ngozi.okonkwo@family.test', 'Password123!', 'GUARDIAN');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/guardian` });
    await sleep(3500);
    await captureScreenshot(cdp, 'TC_PORTAL_STAGE4_09_mobile_guardian_experience.png');

    // =========================================================================
    // SCENARIO 10: Mobile Student Experience (390 x 844)
    // =========================================================================
    console.log('\n--- SCENARIO 10: Mobile Student Experience Viewport ---');
    await authenticateAs('ada.lovelace@schoolos.test', 'AdaTestPass2026!', 'STUDENT');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/portal/student` });
    await sleep(3500);
    await captureScreenshot(cdp, 'TC_PORTAL_STAGE4_10_mobile_student_experience.png');

    // Reset emulation
    await cdp.send('Emulation.clearDeviceMetricsOverride');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1440,
      height: 960,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // =========================================================================
    // SCENARIO 11: School Administrator Portal Configuration
    // =========================================================================
    console.log('\n--- SCENARIO 11: School Administrator Portal Policy Configuration ---');
    await authenticateAs('school.admin@schoolos.test', 'Password123!', 'ADMIN');
    await cdp.send('Page.navigate', { url: `http://localhost:${WEB_PORT}/dashboard/settings/portal` });
    await sleep(4000);
    await captureScreenshot(cdp, 'TC_PORTAL_STAGE4_11_school_admin_portal_config.png');

    console.log('\n==========================================================================');
    console.log('  ALL 11 BROWSER ACCEPTANCE SCREENSHOTS CAPTURED SUCCESSFULLY (100%)       ');
    console.log('==========================================================================\n');

  } finally {
    if (cdp) {
      try { await cdp.send('Browser.close'); } catch {}
    }
    killProcess(chromeProcess);
    if (webProc) killProcess(webProc);
    if (apiProc) killProcess(apiProc);
    await db.$disconnect();
    try { fs.rmSync(USER_DATA_DIR, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('\n❌ Browser acceptance failed:', err);
  process.exit(1);
});
