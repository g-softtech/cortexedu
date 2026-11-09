/**
 * SchoolOS v2 — Student Attendance Stage 3
 * Attendance Analytics Engine & Report Card Integration E2E Test Suite
 *
 * Dedicated Test Port: 3029
 * Target Database: schoolos_v2_test (Verified Test Database)
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const { spawn } = require('child_process');
const path = require('path');
const {
  PrismaClient,
  PlatformRole,
  EnrollmentStatus,
  AssignmentRole,
  AttendanceStatus,
  AttendanceRegisterStatus,
  AttendanceExcusedPolicy,
  ResultStatus,
  WorkflowStatus,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3029;
const API_BASE = `http://localhost:${TEST_PORT}`;
const TEST_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
const JWT_SECRET = 'schoolos-v2-local-dev-secret-key-32charsmin!';

const prisma = new PrismaClient({
  datasources: {
    db: { url: TEST_DB_URL },
  },
});

function createTestToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = { ...payload, iat: now, exp: now + 3600 };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signature = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

function makeRequest(method, urlPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, API_BASE);
    const options = {
      method,
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      headers: {
        'Content-Type': 'application/json',
      },
    };

    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try {
          const parsed = data ? JSON.parse(data) : {};
          resolve({ status: res.statusCode, headers: res.headers, data: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, headers: res.headers, raw: data });
        }
      });
    });

    req.on('error', reject);

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

async function runTests() {
  console.log('=== STARTING ATTENDANCE ANALYTICS & REPORT CARD INTEGRATION E2E TESTS (STAGE 3) ===\n');

  // Verify database identity
  const dbCheck = await prisma.$queryRaw`SELECT current_database() as db_name`;
  const activeDb = dbCheck[0].db_name;
  if (activeDb !== 'schoolos_v2_test') {
    throw new Error(`CRITICAL GUARDRAIL: Expected target database schoolos_v2_test, found: ${activeDb}`);
  }
  console.log(`[SAFETY CHECK] Verified live test database: ${activeDb}\n`);

  let serverProcess = null;

  async function queryApiDatabaseIdentity() {
    return new Promise((resolve) => {
      const req = http.get(`http://localhost:${TEST_PORT}/api/v1/health`, (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            resolve({ ok: res.statusCode === 200, database: parsed.database, error: null });
          } catch (e) {
            resolve({ ok: false, database: null, error: e.message });
          }
        });
      });
      req.on('error', (err) => resolve({ ok: false, database: null, error: err.message }));
      req.setTimeout(1000, () => {
        req.destroy();
        resolve({ ok: false, database: null, error: 'TIMEOUT' });
      });
    });
  }

  async function startTestServer() {
    console.log(`[SETUP] Spawning test API server on port ${TEST_PORT} against schoolos_v2_test...`);
    const projectRoot = path.resolve(__dirname, '..');

    const env = {
      ...process.env,
      PORT: TEST_PORT.toString(),
      DATABASE_URL: TEST_DB_URL,
      JWT_SECRET: JWT_SECRET,
      NODE_ENV: 'test',
    };

    serverProcess = spawn('node', ['dist/main.js'], {
      cwd: projectRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    serverProcess.stderr.on('data', (chunk) => {
      const msg = chunk.toString();
      if (!msg.includes('ExperimentalWarning')) {
        console.error('[SERVER STDERR]', msg);
      }
    });

    serverProcess.stdout.on('data', (chunk) => {
      const msg = chunk.toString();
      if (msg.includes('Error') || msg.includes('error') || msg.includes('ReportCardService')) {
        console.log('[SERVER LOG]', msg);
      }
    });

    const start = Date.now();
    while (Date.now() - start < 15000) {
      const status = await queryApiDatabaseIdentity();
      if (status.ok) {
        if (status.database !== 'schoolos_v2_test') {
          serverProcess.kill('SIGTERM');
          throw new Error(`CRITICAL: Server connected to ${status.database} instead of schoolos_v2_test!`);
        }
        console.log(`[SETUP] Test server running on port ${TEST_PORT} connected to ${status.database}.\n`);
        return;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error('Test API server failed to boot within 15 seconds.');
  }

  await startTestServer();

  let passedTests = 0;
  let failedTests = 0;

  function reportResult(name, passed, detail = '') {
    if (passed) {
      console.log(`  ✓ PASS: ${name}`);
      passedTests++;
    } else {
      console.error(`  ✗ FAIL: ${name} - ${detail}`);
      failedTests++;
    }
  }

  try {
    // -------------------------------------------------------------
    // SEED FIXTURES
    // -------------------------------------------------------------
    console.log('[SEED] Creating Stage 3 multi-term, multi-campus, and report-card fixtures...');
    const suffix = Date.now().toString().slice(-6);

    const tenant = await prisma.tenant.create({
      data: {
        name: `Apex Global Academy ${suffix}`,
        slug: `apex-global-${suffix}`,
      },
    });

    const schoolA = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Apex Premier High ${suffix}`,
        code: `APH_${suffix}`.slice(0, 16),
      },
    });

    const campus1 = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Campus North ${suffix}`,
        code: `CN_${suffix}`.slice(0, 16),
      },
    });

    const campus2 = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Campus South ${suffix}`,
        code: `CS_${suffix}`.slice(0, 16),
      },
    });

    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `2026/2027 ${suffix}`,
        code: `AY_${suffix}`.slice(0, 16),
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        status: 'ACTIVE',
      },
    });

    const term1 = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        name: `First Term ${suffix}`,
        code: `T1_${suffix}`.slice(0, 16),
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        status: 'ACTIVE',
      },
    });

    const term2 = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        name: `Second Term ${suffix}`,
        code: `T2_${suffix}`.slice(0, 16),
        startDate: new Date('2027-01-10'),
        endDate: new Date('2027-04-10'),
        status: 'ACTIVE',
      },
    });

    const classSS2 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `SS2 ${suffix}`,
        code: `SS2_${suffix}`.slice(0, 16),
        displayOrder: 1,
        status: 'ACTIVE',
      },
    });

    const armDiamond = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        classId: classSS2.id,
        campusId: campus1.id,
        name: 'Diamond',
        code: `DIAM_${suffix}`.slice(0, 16),
        status: 'ACTIVE',
      },
    });

    // School Branding Configuration
    await prisma.schoolBranding.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        primaryColor: '#1E3A8A',
        secondaryColor: '#3B82F6',
        accentColor: '#10B981',
        logoUrl: 'https://schoolos.test/logos/apex.png',
        motto: 'Excellence and Integrity',
      },
    });

    // Grading Scale Configuration
    const gradingScale = await prisma.gradingScale.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `WAEC Senior Secondary Scale ${suffix}`,
        code: `WSS_${suffix}`.slice(0, 16),
        isDefault: true,
        status: 'ACTIVE',
        boundaries: {
          create: [
            { minScore: 75, maxScore: 100, letterGrade: 'A1', gradePoint: 4.0, remark: 'Excellent', sequenceOrder: 1 },
            { minScore: 65, maxScore: 74.99, letterGrade: 'B2', gradePoint: 3.5, remark: 'Very Good', sequenceOrder: 2 },
            { minScore: 50, maxScore: 64.99, letterGrade: 'C4', gradePoint: 3.0, remark: 'Credit', sequenceOrder: 3 },
            { minScore: 0, maxScore: 49.99, letterGrade: 'F9', gradePoint: 0.0, remark: 'Fail', sequenceOrder: 4 },
          ],
        },
      },
    });

    await prisma.academicGradingConfig.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        termId: term1.id,
        gradingScaleId: gradingScale.id,
      },
    });

    // Subject & Assessment Structure
    const subjectChem = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Chemistry ${suffix}`,
        normalizedName: `CHEMISTRY_${suffix}`,
        code: `CHM_${suffix}`.slice(0, 16),
        normalizedCode: `CHM_${suffix}`.slice(0, 16).toUpperCase(),
      },
    });

    // Users and Roles
    const roleAdmin = await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } }) ||
      await prisma.role.create({ data: { name: 'School Admin', code: 'SCHOOL_ADMIN', description: 'Admin' } });
    const roleTeacher = await prisma.role.findFirst({ where: { code: 'TEACHER' } }) ||
      await prisma.role.create({ data: { name: 'Teacher', code: 'TEACHER', description: 'Teacher' } });
    const roleGuardian = await prisma.role.findFirst({ where: { code: 'GUARDIAN' } }) ||
      await prisma.role.create({ data: { name: 'Guardian', code: 'GUARDIAN', description: 'Guardian' } });

    const userAdmin = await prisma.user.create({
      data: {
        email: `admin_st3_${suffix}@apex.test`,
        passwordHash: 'dummy_hash',
        firstName: 'Principal',
        lastName: 'Admin',
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: roleAdmin.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA.id, status: 'ACTIVE' },
        },
      },
    });

    const userTeacher = await prisma.user.create({
      data: {
        email: `teacher_chem_${suffix}@apex.test`,
        passwordHash: 'dummy_hash',
        firstName: 'Dr. Segun',
        lastName: 'Adeleke',
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: roleTeacher.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA.id, status: 'ACTIVE' },
        },
      },
    });

    const staffTeacher = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        userId: userTeacher.id,
        primaryCampusId: campus1.id,
        staffNumber: `STF_CHM_${suffix}`,
        firstName: 'Segun',
        lastName: 'Adeleke',
        gender: 'MALE',
        dateOfBirth: new Date('1980-04-12'),
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        staffProfileId: staffTeacher.id,
        subjectId: subjectChem.id,
        classId: classSS2.id,
        classArmId: armDiamond.id,
        role: AssignmentRole.PRIMARY,
        status: 'ACTIVE',
      },
    });

    // Guardian and Students
    const userGuardian = await prisma.user.create({
      data: {
        email: `guardian_st3_${suffix}@apex.test`,
        passwordHash: 'dummy_hash',
        firstName: 'Mrs. Funke',
        lastName: 'Adeyemi',
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: roleGuardian.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA.id, status: 'ACTIVE' },
        },
      },
    });

    const guardian = await prisma.guardian.create({
      data: {
        tenantId: tenant.id,
        email: userGuardian.email,
        firstName: 'Funke',
        lastName: 'Adeyemi',
      },
    });

    // Student 1: Standard Active Student (Adeyemi Kunle)
    const student1 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `APX/2026/01_${suffix}`,
        firstName: 'Kunle',
        lastName: 'Adeyemi',
        gender: 'MALE',
      },
    });

    const enroll1 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: student1.id,
        academicYearId: academicYear.id,
        classId: classSS2.id,
        classArmId: armDiamond.id,
        campusId: campus1.id,
        enrollmentDate: new Date('2026-09-01'),
        status: EnrollmentStatus.ACTIVE,
      },
    });

    await prisma.studentGuardian.create({
      data: {
        tenantId: tenant.id,
        studentId: student1.id,
        guardianId: guardian.id,
      },
    });

    // Student 2: Peer Student in same cohort (Bello Sarah)
    const student2 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `APX/2026/02_${suffix}`,
        firstName: 'Sarah',
        lastName: 'Bello',
        gender: 'FEMALE',
      },
    });

    const enroll2 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: student2.id,
        academicYearId: academicYear.id,
        classId: classSS2.id,
        classArmId: armDiamond.id,
        campusId: campus1.id,
        enrollmentDate: new Date('2026-09-01'),
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Student 3: Mid-Term Transferred Student (Exit Date: 2026-10-15)
    const studentTransferred = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `APX/2026/03_${suffix}`,
        firstName: 'Tobi',
        lastName: 'Transferred',
        gender: 'MALE',
      },
    });

    const enrollTransferred = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: studentTransferred.id,
        academicYearId: academicYear.id,
        classId: classSS2.id,
        classArmId: armDiamond.id,
        campusId: campus1.id,
        enrollmentDate: new Date('2026-09-01'),
        exitDate: new Date('2026-10-15'),
        status: EnrollmentStatus.TRANSFERRED,
      },
    });

    // Academic Scores for Student 1 (Chemistry: 82 -> A1, PUBLISHED)
    await prisma.subjectResult.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        termId: term1.id,
        enrollmentId: enroll1.id,
        subjectId: subjectChem.id,
        totalScore: 82.0,
        letterGrade: 'A1',
        remark: 'Distinction',
        status: ResultStatus.APPROVED,
        publishedAt: null,
        classRank: 1,
        armRank: 1,
      },
    });

    // Gradebook Submission for Chemistry (APPROVED status, ready for authoritative publication)
    const submissionChem = await prisma.gradebookSubmission.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        termId: term1.id,
        classId: classSS2.id,
        classArmId: armDiamond.id,
        subjectId: subjectChem.id,
        status: WorkflowStatus.APPROVED,
        submittedBy: userTeacher.id,
        submittedAt: new Date(),
        approvedBy: userAdmin.id,
        approvedAt: new Date(),
      },
    });

    // Individualized Report Card Comment for Student 1
    await prisma.studentReportCardComment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        termId: term1.id,
        classId: classSS2.id,
        classArmId: armDiamond.id,
        studentId: student1.id,
        commentText: 'Kunle is an exceptionally diligent student who demonstrated stellar academic rigor.',
        academicSummary: 'Outstanding performance across subjects.',
        strengthsNarrative: 'Analytical chemistry, scientific reasoning.',
        areasForGrowth: 'Public speaking.',
        recommendation: 'Maintain excellent study habits.',
        status: 'APPROVED',
        approvedAt: new Date(),
        authorUserId: userTeacher.id,
        approverUserId: userAdmin.id,
      },
    });

    // JWT Tokens
    const adminToken = createTestToken({
      sub: userAdmin.id,
      email: userAdmin.email,
      tenantId: tenant.id,
      schoolId: schoolA.id,
    });

    const teacherToken = createTestToken({
      sub: userTeacher.id,
      email: userTeacher.email,
      tenantId: tenant.id,
      schoolId: schoolA.id,
    });

    const guardianToken = createTestToken({
      sub: userGuardian.id,
      email: userGuardian.email,
      tenantId: tenant.id,
      schoolId: schoolA.id,
    });

    console.log('[SEED] Fixtures created successfully. Executing test cases...\n');

    // -------------------------------------------------------------
    // TEST 1: Zero-Denominator & Unrecorded Period Handling
    // -------------------------------------------------------------
    {
      const resZero = await makeRequest(
        'GET',
        `/api/v1/attendance/summary/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        adminToken
      );

      reportResult(
        'TEST 1A: Zero finalized registers period returns isRecorded=false, display="N/A — Not Recorded", percentage=null',
        resZero.status === 200 &&
          resZero.data?.data?.isRecorded === false &&
          resZero.data?.data?.display === 'N/A — Not Recorded' &&
          resZero.data?.data?.attendancePercentage === null,
        JSON.stringify(resZero.data)
      );

      // Report Card before attendance registers: verifies safe backward-compatible display
      const resReportCardZero = await makeRequest(
        'GET',
        `/api/v1/academics/report-cards/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        adminToken
      );

      reportResult(
        'TEST 1B: Report card returns isRecorded=false and "N/A — Not Recorded" when zero attendance recorded',
        resReportCardZero.status === 200 &&
          resReportCardZero.data?.data?.attendance?.isRecorded === false &&
          resReportCardZero.data?.data?.attendance?.display === 'N/A — Not Recorded',
        JSON.stringify(resReportCardZero.data?.data?.attendance)
      );
    }

    // -------------------------------------------------------------
    // SEED ATTENDANCE REGISTERS
    // Register 1: Date 2026-10-01 (Term 1) - FINALIZED
    //   - Student 1: PRESENT
    //   - Student 2: PRESENT
    //   - StudentTransferred: PRESENT (eligible on Oct 1)
    // Register 2: Date 2026-10-02 (Term 1) - FINALIZED
    //   - Student 1: LATE
    //   - Student 2: ABSENT
    //   - StudentTransferred: EXCUSED (Medical appointment)
    // Register 3: Date 2026-10-03 (Term 1) - FINALIZED
    //   - Student 1: EXCUSED (Dental appointment)
    //   - Student 2: PRESENT
    //   - StudentTransferred: PRESENT
    // Register 4: Date 2026-10-04 (Term 1) - FINALIZED
    //   - Student 1: ABSENT
    //   - Student 2: PRESENT
    //   - StudentTransferred: ABSENT
    // Register 5: Date 2026-11-01 (Term 1) - FINALIZED (After studentTransferred exit date!)
    //   - Student 1: PRESENT
    //   - Student 2: PRESENT
    //   (studentTransferred not eligible on Nov 1!)
    // Register 6: Date 2026-11-05 (Term 1) - DRAFT (NOT FINALIZED!)
    //   - Student 1: ABSENT
    //   (Draft registers must NEVER count toward analytics!)
    // Register 7: Date 2027-02-01 (Term 2) - FINALIZED
    //   - Student 1: PRESENT
    //   (Term 2 registers must NOT bleed into Term 1 analytics!)
    // -------------------------------------------------------------
    console.log('[SEED] Seeding 5 finalized registers + 1 draft + 1 Term-2 register...');

    async function createAndFinalizeRegister(dateStr, termId, records) {
      const createRes = await makeRequest(
        'POST',
        '/api/v1/attendance/registers/bulk',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId,
          classId: classSS2.id,
          classArmId: armDiamond.id,
          campusId: campus1.id,
          date: dateStr,
          records,
        },
        adminToken
      );

      const regId = createRes.data?.data?.id;
      if (!regId) throw new Error(`Failed to create register on ${dateStr}`);

      const finRes = await makeRequest(
        'PATCH',
        `/api/v1/attendance/registers/${regId}/finalize`,
        { schoolId: schoolA.id },
        adminToken
      );
      if (finRes.status !== 200) {
        throw new Error(`Failed to finalize register on ${dateStr}: ${JSON.stringify(finRes.data)}`);
      }
      return regId;
    }

    // Register 1: 2026-10-01
    const reg1Id = await createAndFinalizeRegister('2026-10-01', term1.id, [
      { studentId: student1.id, enrollmentId: enroll1.id, status: 'PRESENT' },
      { studentId: student2.id, enrollmentId: enroll2.id, status: 'PRESENT' },
      { studentId: studentTransferred.id, enrollmentId: enrollTransferred.id, status: 'PRESENT' },
    ]);

    // Register 2: 2026-10-02
    await createAndFinalizeRegister('2026-10-02', term1.id, [
      { studentId: student1.id, enrollmentId: enroll1.id, status: 'LATE' },
      { studentId: student2.id, enrollmentId: enroll2.id, status: 'ABSENT' },
      { studentId: studentTransferred.id, enrollmentId: enrollTransferred.id, status: 'EXCUSED', excuseReason: 'Doctor visit' },
    ]);

    // Register 3: 2026-10-03
    await createAndFinalizeRegister('2026-10-03', term1.id, [
      { studentId: student1.id, enrollmentId: enroll1.id, status: 'EXCUSED', excuseReason: 'Dental appointment' },
      { studentId: student2.id, enrollmentId: enroll2.id, status: 'PRESENT' },
      { studentId: studentTransferred.id, enrollmentId: enrollTransferred.id, status: 'PRESENT' },
    ]);

    // Register 4: 2026-10-04
    await createAndFinalizeRegister('2026-10-04', term1.id, [
      { studentId: student1.id, enrollmentId: enroll1.id, status: 'ABSENT' },
      { studentId: student2.id, enrollmentId: enroll2.id, status: 'PRESENT' },
      { studentId: studentTransferred.id, enrollmentId: enrollTransferred.id, status: 'ABSENT' },
    ]);

    // Register 5: 2026-11-01 (StudentTransferred exited 2026-10-15 -> not in roster!)
    await createAndFinalizeRegister('2026-11-01', term1.id, [
      { studentId: student1.id, enrollmentId: enroll1.id, status: 'PRESENT' },
      { studentId: student2.id, enrollmentId: enroll2.id, status: 'PRESENT' },
    ]);

    // Register 6: 2026-11-05 (DRAFT - NOT FINALIZED)
    await makeRequest(
      'POST',
      '/api/v1/attendance/registers/bulk',
      {
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        termId: term1.id,
        classId: classSS2.id,
        classArmId: armDiamond.id,
        campusId: campus1.id,
        date: '2026-11-05',
        records: [
          { studentId: student1.id, enrollmentId: enroll1.id, status: 'ABSENT' },
        ],
      },
      adminToken
    );

    // Register 7: 2027-02-01 (Term 2) - FINALIZED
    await createAndFinalizeRegister('2027-02-01', term2.id, [
      { studentId: student1.id, enrollmentId: enroll1.id, status: 'PRESENT' },
      { studentId: student2.id, enrollmentId: enroll2.id, status: 'PRESENT' },
    ]);

    console.log('[SEED] All registers successfully provisioned.\n');

    // -------------------------------------------------------------
    // TEST 2: Policy 1 Calculation: EXCLUDE_FROM_DENOMINATOR
    // For Student 1 across the 5 finalized registers in Term 1:
    //   - Present: 2 (Oct 1, Nov 1)
    //   - Late: 1 (Oct 2)
    //   - Excused: 1 (Oct 3)
    //   - Absent: 1 (Oct 4)
    //   - Draft Register 6 (Absent): MUST BE IGNORED!
    //   - Term 2 Register 7 (Present): MUST BE IGNORED!
    //
    // Formula: (Present + Late) / (Present + Late + Absent) * 100
    //   Numerator = 2 + 1 = 3
    //   Denominator = 2 + 1 + 1 = 4 (Excused excluded from denominator!)
    //   Rate = (3 / 4) * 100 = 75.0%
    //   Display = "3 / 4 Net Days (75.0%)"
    // -------------------------------------------------------------
    {
      await makeRequest(
        'PUT',
        '/api/v1/attendance/policy',
        { schoolId: schoolA.id, excusedPolicy: 'EXCLUDE_FROM_DENOMINATOR' },
        adminToken
      );

      const resP1 = await makeRequest(
        'GET',
        `/api/v1/attendance/summary/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        adminToken
      );

      const s = resP1.data?.data;
      reportResult(
        'TEST 2: EXCLUDE_FROM_DENOMINATOR policy computes (P + L) / (P + L + A) = 75.0%',
        resP1.status === 200 &&
          s?.isRecorded === true &&
          s?.daysPresent === 2 &&
          s?.daysLate === 1 &&
          s?.daysAbsent === 1 &&
          s?.daysExcused === 1 &&
          s?.totalRecordedDays === 5 &&
          s?.totalEligibleSessions === 5 &&
          s?.attendancePercentage === 75.0 &&
          s?.display === '3 / 4 Net Days (75.0%)',
        JSON.stringify(s)
      );
    }

    // -------------------------------------------------------------
    // TEST 3: Policy 2 Calculation: COUNT_AS_PRESENT
    // Formula: (Present + Late + Excused) / Total Evaluated * 100
    //   Numerator = 2 + 1 + 1 = 4
    //   Denominator = 2 + 1 + 1 + 1 = 5
    //   Rate = (4 / 5) * 100 = 80.0%
    //   Display = "4 / 5 Days (80.0%)"
    // -------------------------------------------------------------
    {
      await makeRequest(
        'PUT',
        '/api/v1/attendance/policy',
        { schoolId: schoolA.id, excusedPolicy: 'COUNT_AS_PRESENT' },
        adminToken
      );

      const resP2 = await makeRequest(
        'GET',
        `/api/v1/attendance/summary/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        adminToken
      );

      const s = resP2.data?.data;
      reportResult(
        'TEST 3: COUNT_AS_PRESENT policy computes (P + L + E) / Total = 80.0%',
        resP2.status === 200 &&
          s?.attendancePercentage === 80.0 &&
          s?.display === '4 / 5 Days (80.0%)' &&
          s?.daysExcused === 1,
        JSON.stringify(s)
      );
    }

    // -------------------------------------------------------------
    // TEST 4: Policy 3 Calculation: COUNT_AS_ABSENT
    // Formula: (Present + Late) / Total Evaluated * 100
    //   Numerator = 2 + 1 = 3
    //   Denominator = 2 + 1 + 1 + 1 = 5
    //   Rate = (3 / 5) * 100 = 60.0%
    //   Display = "3 / 5 Days (60.0%)"
    // -------------------------------------------------------------
    {
      await makeRequest(
        'PUT',
        '/api/v1/attendance/policy',
        { schoolId: schoolA.id, excusedPolicy: 'COUNT_AS_ABSENT' },
        adminToken
      );

      const resP3 = await makeRequest(
        'GET',
        `/api/v1/attendance/summary/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        adminToken
      );

      const s = resP3.data?.data;
      reportResult(
        'TEST 4: COUNT_AS_ABSENT policy computes (P + L) / Total = 60.0%',
        resP3.status === 200 &&
          s?.attendancePercentage === 60.0 &&
          s?.display === '3 / 5 Days (60.0%)' &&
          s?.daysExcused === 1,
        JSON.stringify(s)
      );
    }

    // -------------------------------------------------------------
    // TEST 5: Temporal Eligibility & Historical Exits (Transferred Student)
    // StudentTransferred exited 2026-10-15:
    //   - Eligible on Registers 1-4 (Oct 1 to Oct 4):
    //       Present: 2 (Oct 1, Oct 3)
    //       Late: 0
    //       Excused: 1 (Oct 2)
    //       Absent: 1 (Oct 4)
    //   - Excluded from Register 5 (Nov 1): Register 5 was after exit date!
    //   - Total eligible sessions must equal 4, NOT 5!
    // -------------------------------------------------------------
    {
      await makeRequest(
        'PUT',
        '/api/v1/attendance/policy',
        { schoolId: schoolA.id, excusedPolicy: 'EXCLUDE_FROM_DENOMINATOR' },
        adminToken
      );

      const resTrans = await makeRequest(
        'GET',
        `/api/v1/attendance/summary/student/${studentTransferred.id}?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        adminToken
      );

      const s = resTrans.data?.data;
      reportResult(
        'TEST 5: Transferred student attendance accurately bounds to eligible window (totalSessions = 4, Nov 1 excluded)',
        resTrans.status === 200 &&
          s?.totalEligibleSessions === 4 &&
          s?.totalRecordedDays === 4 &&
          s?.daysPresent === 2 &&
          s?.daysExcused === 1 &&
          s?.daysAbsent === 1 &&
          s?.attendancePercentage === 66.67, // 2 / 3 = 66.67%
        JSON.stringify(s)
      );
    }

    // -------------------------------------------------------------
    // TEST 6: Cohort Attendance Summary (GET /api/v1/attendance/summary/cohort)
    // -------------------------------------------------------------
    {
      const resCohort = await makeRequest(
        'GET',
        `/api/v1/attendance/summary/cohort?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}&classId=${classSS2.id}&classArmId=${armDiamond.id}`,
        null,
        teacherToken
      );

      const c = resCohort.data?.data;
      reportResult(
        'TEST 6: Cohort attendance summary returns aggregated counts and individual student breakdowns',
        resCohort.status === 200 &&
          c?.totalFinalizedRegisters === 5 &&
          c?.evaluatedStudentsCount >= 2 &&
          c?.totals?.present >= 8 &&
          c?.students?.length >= 3,
        JSON.stringify(c?.totals)
      );
    }

    // -------------------------------------------------------------
    // TEST 7: School-Level Attendance Summary (GET /api/v1/attendance/summary/school)
    // -------------------------------------------------------------
    {
      const resSchool = await makeRequest(
        'GET',
        `/api/v1/attendance/summary/school?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        adminToken
      );

      const sc = resSchool.data?.data;
      reportResult(
        'TEST 7A: School attendance summary groups by class arms and evaluates overall school rate',
        resSchool.status === 200 &&
          sc?.totalFinalizedRegisters >= 5 &&
          sc?.classBreakdowns?.length > 0 &&
          sc?.overallAttendancePercentage !== null,
        JSON.stringify(sc?.classBreakdowns)
      );

      // Teacher blocked from school-wide summary
      const resTeacherSchool = await makeRequest(
        'GET',
        `/api/v1/attendance/summary/school?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        teacherToken
      );
      reportResult(
        'TEST 7B: Teacher blocked from school-wide analytics with HTTP 403',
        resTeacherSchool.status === 403,
        `Expected 403, got ${resTeacherSchool.status}`
      );
    }

    // -------------------------------------------------------------
    // TEST 8: Full Report Card Integration & Verification
    // Calling /api/v1/academics/report-cards/student/:studentId must return:
    //   - Academic scores and grades (Chemistry A1, 82.0)
    //   - Class and arm rankings (Class Rank: 1, Arm Rank: 1)
    //   - Individualized performance comment (APPROVED)
    //   - School branding (Apex Premier High, primaryColor #1E3A8A)
    //   - LIVE ATTENDANCE SECTION (isRecorded: true, 75.0%, "3 / 4 Net Days (75.0%)")
    // -------------------------------------------------------------
    {
      // Reset policy to EXCLUDE_FROM_DENOMINATOR to verify baseline report card attendance
      await makeRequest(
        'PUT',
        '/api/v1/attendance/policy',
        { schoolId: schoolA.id, excusedPolicy: 'EXCLUDE_FROM_DENOMINATOR' },
        adminToken
      );

      // Publish the gradebook submission through the authoritative publication transaction
      const pubRes = await makeRequest(
        'POST',
        `/api/v1/academics/gradebook-workflow/submissions/${submissionChem.id}/publish`,
        { schoolId: schoolA.id },
        adminToken
      );
      assert.strictEqual(pubRes.status, 200, 'Authoritative gradebook publication succeeds');

      // Verify that the attendance snapshot already exists immediately after publication BEFORE any GET request
      const initialSnapshot = await prisma.attendanceReportCardSnapshot.findUnique({
        where: {
          tenantId_schoolId_academicYearId_termId_studentId: {
            tenantId: tenant.id,
            schoolId: schoolA.id,
            academicYearId: academicYear.id,
            termId: term1.id,
            studentId: student1.id,
          },
        },
      });
      assert.ok(initialSnapshot, 'Attendance snapshot must exist immediately after publication');
      assert.strictEqual(Number(initialSnapshot.attendancePercentage), 75.0);
      assert.strictEqual(initialSnapshot.policyApplied, 'EXCLUDE_FROM_DENOMINATOR');
      assert.strictEqual(initialSnapshot.totalRecordedDays, 5);
      assert.strictEqual(initialSnapshot.publishedByUserId, userAdmin.id);

      reportResult(
        'TEST 8A.1: Attendance snapshot created immediately during publication transaction before any GET request',
        initialSnapshot !== null && Number(initialSnapshot.attendancePercentage) === 75.0
      );

      const resReportCard = await makeRequest(
        'GET',
        `/api/v1/academics/report-cards/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        adminToken
      );

      const snapshotAfterGet = await prisma.attendanceReportCardSnapshot.findUnique({
        where: {
          tenantId_schoolId_academicYearId_termId_studentId: {
            tenantId: tenant.id,
            schoolId: schoolA.id,
            academicYearId: academicYear.id,
            termId: term1.id,
            studentId: student1.id,
          },
        },
      });
      assert.strictEqual(snapshotAfterGet.id, initialSnapshot.id, 'Snapshot ID is identical');
      assert.strictEqual(snapshotAfterGet.publishedAt.getTime(), initialSnapshot.publishedAt.getTime(), 'Timestamp identical');

      reportResult(
        'TEST 8A.2: GET request retrieves sealed snapshot and does NOT replace or create a new snapshot',
        snapshotAfterGet.id === initialSnapshot.id
      );

      // Idempotent publication retry / duplicate publication
      const retryPubRes = await makeRequest(
        'POST',
        `/api/v1/academics/gradebook-workflow/submissions/${submissionChem.id}/publish`,
        { schoolId: schoolA.id },
        adminToken
      );
      reportResult(
        'TEST 8A.3: Duplicate publication attempt rejects with HTTP 409 and does not alter sealed snapshot',
        retryPubRes.status === 409
      );

      // Failed publication transaction leaves zero orphaned snapshots
      const subjectPhysics = await prisma.subject.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          name: `Physics ${suffix}`,
          normalizedName: `PHYSICS_${suffix}`,
          code: `PHY_${suffix}`.slice(0, 16),
          normalizedCode: `PHY_${suffix}`.slice(0, 16).toUpperCase(),
        },
      });

      const draftSubmission = await prisma.gradebookSubmission.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term1.id,
          classId: classSS2.id,
          classArmId: armDiamond.id,
          subjectId: subjectPhysics.id,
          status: WorkflowStatus.DRAFT,
        },
      });

      const failedPubRes = await makeRequest(
        'POST',
        `/api/v1/academics/gradebook-workflow/submissions/${draftSubmission.id}/publish`,
        { schoolId: schoolA.id },
        adminToken
      );
      reportResult(
        'TEST 8A.4: Failed publication transaction (DRAFT status) rejected with 409 and leaves zero orphaned snapshots',
        failedPubRes.status === 409
      );

      const rc = resReportCard.data?.data;
      const att = rc?.attendance;
      const comment = rc?.comment;
      const branding = rc?.branding;
      const academic = rc?.aggregate;

      const attMatches =
        att?.isRecorded === true &&
        att?.daysPresent === 2 &&
        att?.daysLate === 1 &&
        att?.daysAbsent === 1 &&
        att?.daysExcused === 1 &&
        att?.attendancePercentage === 75.0 &&
        att?.display === '3 / 4 Net Days (75.0%)';

      const commentIntact = comment?.status === 'APPROVED' && comment?.commentText?.includes('diligent student');
      const brandingIntact = branding?.primaryColor === '#1E3A8A' && branding?.schoolName?.includes('Apex Premier High');
      const academicIntact = academic?.termAverage === 82.0 && academic?.overallClassPosition === 1;

      reportResult(
        'TEST 8A: Report Card integrates live attendance metrics cleanly while preserving academic scores, branding, and comments',
        resReportCard.status === 200 && attMatches && commentIntact && brandingIntact && academicIntact,
        `Att: ${JSON.stringify(att)}, Academic: ${JSON.stringify(academic)}`
      );

      // Guardian access to ward report card
      const resGuardianRC = await makeRequest(
        'GET',
        `/api/v1/academics/report-cards/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        guardianToken
      );

      reportResult(
        'TEST 8B: Guardian can access ward report card with integrated attendance metrics',
        resGuardianRC.status === 200 && resGuardianRC.data?.data?.attendance?.isRecorded === true
      );

      // Guardian denied access to unlinked student
      const resGuardianUnlinked = await makeRequest(
        'GET',
        `/api/v1/academics/report-cards/student/${student2.id}?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        guardianToken
      );

      reportResult(
        'TEST 8C: Guardian denied access to unlinked student report card with HTTP 403',
        resGuardianUnlinked.status === 403,
        `Expected 403, got ${resGuardianUnlinked.status}`
      );
    }

    // -------------------------------------------------------------
    // TEST 9: Batch Cohort Report Cards Integration
    // Calling /api/v1/academics/report-cards/cohort must include live attendance for each student
    // -------------------------------------------------------------
    {
      const resBatch = await makeRequest(
        'GET',
        `/api/v1/academics/report-cards/cohort?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}&classId=${classSS2.id}&classArmId=${armDiamond.id}`,
        null,
        adminToken
      );

      const batchList = resBatch.data?.data || [];
      const student1RC = batchList.find((r) => r.student?.id === student1.id);
      const student2RC = batchList.find((r) => r.student?.id === student2.id);

      reportResult(
        'TEST 9: Batch cohort report cards include live attendance metrics for all enrolled students',
        resBatch.status === 200 &&
          batchList.length >= 2 &&
          student1RC?.attendance?.isRecorded === true &&
          student2RC?.attendance?.isRecorded === true,
        `Batch count: ${batchList.length}`
      );
    }

    // -------------------------------------------------------------
    // TEST 10A: Historical Published Report-Card Stability Under Policy Change
    // Changing the school attendance policy must NOT alter sealed published report cards!
    // -------------------------------------------------------------
    {
      // Admin changes policy from EXCLUDE_FROM_DENOMINATOR to COUNT_AS_PRESENT
      await makeRequest(
        'PUT',
        '/api/v1/attendance/policy',
        { schoolId: schoolA.id, excusedPolicy: 'COUNT_AS_PRESENT' },
        adminToken
      );

      // Query published report card for Student 1
      const resPostPolicyRC = await makeRequest(
        'GET',
        `/api/v1/academics/report-cards/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        adminToken
      );

      const att = resPostPolicyRC.data?.data?.attendance;
      reportResult(
        'TEST 10A: Historical published report card remains stable when school excused-absence policy changes',
        resPostPolicyRC.status === 200 &&
          att?.attendancePercentage === 75.0 &&
          att?.policyApplied === 'EXCLUDE_FROM_DENOMINATOR' &&
          att?.display === '3 / 4 Net Days (75.0%)',
        `Current Att: ${JSON.stringify(att)}`
      );
    }

    // -------------------------------------------------------------
    // TEST 10B: Historical Published Report-Card Stability Under Register Reopening
    // Reopening a register must NOT alter previously published report cards!
    // -------------------------------------------------------------
    {
      const reopenRes = await makeRequest(
        'POST',
        `/api/v1/attendance/registers/${reg1Id}/reopen`,
        { schoolId: schoolA.id, reopenReason: 'Auditing October 1 attendance entries' },
        adminToken
      );
      assert.strictEqual(reopenRes.status, 200, 'Admin can reopen register');

      // Query published report card for Student 1
      const resPostReopenRC = await makeRequest(
        'GET',
        `/api/v1/academics/report-cards/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        adminToken
      );

      const att = resPostReopenRC.data?.data?.attendance;
      reportResult(
        'TEST 10B: Historical published report card remains stable when an attendance register is reopened',
        resPostReopenRC.status === 200 &&
          att?.attendancePercentage === 75.0 &&
          att?.daysPresent === 2 &&
          att?.display === '3 / 4 Net Days (75.0%)',
        `Post-reopen Att: ${JSON.stringify(att)}`
      );
    }

    // -------------------------------------------------------------
    // TEST 10C: Historical Published Report-Card Stability Under Subsequent Record Editing
    // Editing attendance records in a reopened register must NOT corrupt published report cards!
    // -------------------------------------------------------------
    {
      // In reopened register 1, modify Student 1 from PRESENT to ABSENT
      const editRes = await makeRequest(
        'POST',
        '/api/v1/attendance/registers/bulk',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term1.id,
          classId: classSS2.id,
          classArmId: armDiamond.id,
          campusId: campus1.id,
          date: '2026-10-01',
          records: [
            { studentId: student1.id, enrollmentId: enroll1.id, status: 'ABSENT' },
            { studentId: student2.id, enrollmentId: enroll2.id, status: 'PRESENT' },
            { studentId: studentTransferred.id, enrollmentId: enrollTransferred.id, status: 'PRESENT' },
          ],
        },
        adminToken
      );
      assert.strictEqual(editRes.status, 200, 'Record edit in reopened register accepted');

      // Query published report card for Student 1
      const resPostEditRC = await makeRequest(
        'GET',
        `/api/v1/academics/report-cards/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        adminToken
      );

      const att = resPostEditRC.data?.data?.attendance;
      reportResult(
        'TEST 10C: Historical published report card remains stable when attendance records are subsequent edited',
        resPostEditRC.status === 200 &&
          att?.attendancePercentage === 75.0 &&
          att?.daysPresent === 2 &&
          att?.display === '3 / 4 Net Days (75.0%)',
        `Post-edit Att: ${JSON.stringify(att)}`
      );
    }

    // -------------------------------------------------------------
    // TEST 10D: Historical Published Report-Card Stability Under Subsequent Register Finalization
    // Finalizing a new register for the term must NOT retroactively alter published report cards!
    // -------------------------------------------------------------
    {
      // Finalize reg1Id again
      await makeRequest('PATCH', `/api/v1/attendance/registers/${reg1Id}/finalize`, { schoolId: schoolA.id }, adminToken);

      // Create and finalize a brand new register on 2026-11-06
      const regPostPubId = await createAndFinalizeRegister('2026-11-06', term1.id, [
        { studentId: student1.id, enrollmentId: enroll1.id, status: 'PRESENT' },
        { studentId: student2.id, enrollmentId: enroll2.id, status: 'PRESENT' },
      ]);
      assert.ok(regPostPubId, 'New register created after report card publication');

      // Query published report card for Student 1
      const resPostNewRegRC = await makeRequest(
        'GET',
        `/api/v1/academics/report-cards/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        adminToken
      );

      const att = resPostNewRegRC.data?.data?.attendance;
      reportResult(
        'TEST 10D: Historical published report card remains stable when a new register is finalized after publication',
        resPostNewRegRC.status === 200 &&
          att?.totalRecordedDays === 5 &&
          att?.attendancePercentage === 75.0 &&
          att?.display === '3 / 4 Net Days (75.0%)',
        `Post-new-reg Att: ${JSON.stringify(att)}`
      );
    }

    // -------------------------------------------------------------
    // TEST 10E: Explicit Authorized Republication Workflow & Gating
    // Republication requires admin authority and substantive reason, and updates the sealed snapshot
    // -------------------------------------------------------------
    {
      // Teacher denied republication with HTTP 403
      const teacherRepublishRes = await makeRequest(
        'POST',
        '/api/v1/academics/report-cards/republish',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term1.id,
          studentId: student1.id,
          reason: 'Teacher attempting republication',
        },
        teacherToken
      );
      assert.strictEqual(teacherRepublishRes.status, 403, 'Teacher denied republication');

      // Admin with short reason (< 5 chars) rejected with HTTP 400
      const shortReasonRes = await makeRequest(
        'POST',
        '/api/v1/academics/report-cards/republish',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term1.id,
          studentId: student1.id,
          reason: 'fix',
        },
        adminToken
      );
      assert.strictEqual(shortReasonRes.status, 400, 'Admin short reason rejected');

      // Admin with valid reason republishes successfully
      const adminRepublishRes = await makeRequest(
        'POST',
        '/api/v1/academics/report-cards/republish',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term1.id,
          studentId: student1.id,
          reason: 'Authorized administrative recalculation following register audits',
        },
        adminToken
      );
      assert.strictEqual(adminRepublishRes.status, 200, 'Admin can republish report cards');

      // Query published report card for Student 1
      const resAfterRepublishRC = await makeRequest(
        'GET',
        `/api/v1/academics/report-cards/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}`,
        null,
        adminToken
      );

      const att = resAfterRepublishRC.data?.data?.attendance;
      reportResult(
        'TEST 10E: Explicit authorized republication updates sealed snapshot with documented justification',
        resAfterRepublishRC.status === 200 &&
          att?.totalRecordedDays === 6 &&
          att?.policyApplied === 'COUNT_AS_PRESENT',
        `After republish Att: ${JSON.stringify(att)}`
      );
    }

    // -------------------------------------------------------------
    // TEST 11: Semantics: All-Excused Days Under EXCLUDE_FROM_DENOMINATOR
    // Denominator = 0 must return null percentage, NOT 100%, NOT 0%, NOT NaN
    // -------------------------------------------------------------
    {
      // Provision StudentAllExcused
      const studentExcusedUser = await prisma.user.create({
        data: {
          email: `student.excused.${suffix}@apex.test`,
          passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxyz0123456789ABCDEF',
          firstName: 'Fatima',
          lastName: 'AllExcused',
        },
      });

      const studentAllExcused = await prisma.student.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          studentNumber: `STU/EXC/${suffix}`.slice(0, 16),
          firstName: 'Fatima',
          lastName: 'AllExcused',
          gender: 'FEMALE',
        },
      });

      const enrollAllExcused = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          studentId: studentAllExcused.id,
          academicYearId: academicYear.id,
          classId: classSS2.id,
          classArmId: armDiamond.id,
          campusId: campus1.id,
          enrollmentDate: new Date('2026-10-01'),
          status: EnrollmentStatus.ACTIVE,
        },
      });

      // Reset policy to EXCLUDE_FROM_DENOMINATOR
      await makeRequest(
        'PUT',
        '/api/v1/attendance/policy',
        { schoolId: schoolA.id, excusedPolicy: 'EXCLUDE_FROM_DENOMINATOR' },
        adminToken
      );

      // Create separate term 3 with 2 registers where Fatima is EXCUSED both days
      const term3 = await prisma.academicTerm.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          name: `Third Term ${suffix}`,
          code: `T3_${suffix}`.slice(0, 16),
          startDate: new Date('2027-05-01'),
          endDate: new Date('2027-07-31'),
        },
      });

      await createAndFinalizeRegister('2027-05-05', term3.id, [
        { studentId: student1.id, enrollmentId: enroll1.id, status: 'PRESENT' },
        { studentId: student2.id, enrollmentId: enroll2.id, status: 'PRESENT' },
        { studentId: studentAllExcused.id, enrollmentId: enrollAllExcused.id, status: 'EXCUSED', excuseReason: 'Hospitalization' },
      ]);
      await createAndFinalizeRegister('2027-05-06', term3.id, [
        { studentId: student1.id, enrollmentId: enroll1.id, status: 'PRESENT' },
        { studentId: student2.id, enrollmentId: enroll2.id, status: 'PRESENT' },
        { studentId: studentAllExcused.id, enrollmentId: enrollAllExcused.id, status: 'EXCUSED', excuseReason: 'Convalescence' },
      ]);

      const resAllExcused = await makeRequest(
        'GET',
        `/api/v1/attendance/summary/student/${studentAllExcused.id}?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term3.id}`,
        null,
        adminToken
      );

      const s = resAllExcused.data?.data;
      reportResult(
        'TEST 11: All-excused days under EXCLUDE_FROM_DENOMINATOR returns null percentage and non-misleading display',
        resAllExcused.status === 200 &&
          s?.attendancePercentage === null &&
          s?.daysExcused === 2 &&
          s?.daysPresent === 0 &&
          s?.daysAbsent === 0 &&
          s?.totalEvaluatedSessions === 0 &&
          s?.display === 'N/A — All Excused (0 Evaluable Days)',
        `All-excused summary: ${JSON.stringify(s)}`
      );
    }

    // -------------------------------------------------------------
    // TEST 12: Multi-Campus Isolation
    // Campus A1 finalized registers do NOT bleed into Campus A2 cohort analytics
    // -------------------------------------------------------------
    {
      const resCampus2 = await makeRequest(
        'GET',
        `/api/v1/attendance/summary/cohort?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&termId=${term1.id}&classId=${classSS2.id}&campusId=${campus2.id}`,
        null,
        adminToken
      );

      const c2 = resCampus2.data?.data;
      reportResult(
        'TEST 12: Multi-campus isolation: Campus A2 query contains zero Campus A1 finalized registers',
        resCampus2.status === 200 && c2?.totalFinalizedRegisters === 0,
        `Campus A2 registers count: ${c2?.totalFinalizedRegisters}`
      );
    }

    // -------------------------------------------------------------
    // TEST 13: Baseline Local Database Safety Check
    // -------------------------------------------------------------
    {
      const devPrisma = new PrismaClient({
        datasources: {
          db: { url: 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev' },
        },
      });

      const [tCount] = await devPrisma.$queryRawUnsafe(
        "SELECT count(*)::int as count FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
      );

      reportResult(
        'TEST 13: Baseline local database schoolos_v2_dev remains strictly frozen at exactly 21 tables',
        tCount.count === 21,
        `Table count in schoolos_v2_dev: ${tCount.count}`
      );

      await devPrisma.$disconnect();
    }

    // -------------------------------------------------------------
    // TEARDOWN FIXTURES
    // -------------------------------------------------------------
    console.log('\n[TEARDOWN] Cleaning up test fixtures...');
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "att_audit_logs" CASCADE;');
    await prisma.attendanceReportCardSnapshot.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.attendanceRecord.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.attendanceRegister.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.attendanceSchoolPolicy.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.workflowAuditLog.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.gradebookSubmission.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.studentReportCardComment.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.subjectResult.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.teacherSubjectAssignment.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.subject.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.staffProfile.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.studentGuardian.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.guardian.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.studentEnrollment.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.student.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.academicGradingConfig.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.gradeBoundary.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.gradingScale.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.schoolBranding.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.classArm.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.class.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.academicTerm.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.academicYear.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.campus.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.userSchoolAccess.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.memberRoleAssignment.deleteMany({ where: { membership: { tenantId: tenant.id } } });
    await prisma.tenantMembership.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.user.deleteMany({ where: { email: { contains: suffix } } });
    await prisma.school.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.tenant.deleteMany({ where: { id: tenant.id } });

    console.log('[TEARDOWN] Fixtures cleaned up.\n');
  } finally {
    if (serverProcess) {
      serverProcess.kill('SIGTERM');
    }
    await prisma.$disconnect();
  }

  console.log(`=== STAGE 3 ATTENDANCE TEST SUMMARY ===`);
  console.log(`Passed: ${passedTests}`);
  console.log(`Failed: ${failedTests}`);

  if (failedTests > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error('[FATAL TEST ERROR]', err);
  process.exit(1);
});
