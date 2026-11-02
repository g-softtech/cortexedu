/**
 * SchoolOS v2 — DEF-CBT-05 & DEF-CBT-06 Security Regression Test Suite
 *
 * Targeted Verification:
 * 1. DEF-CBT-05: Attempt-start student impersonation prevention (fail-closed on studentId mismatch).
 * 2. DEF-CBT-06: CBT attempt ownership validation (getAttemptSession, saveAnswer, submitAttempt, getAttemptResult).
 * 3. Administrative isolation: Staff/admin accounts blocked from candidate runner endpoints.
 * 4. Production JWT authenticity: Uses standard claims { sub, email, platformRole } WITHOUT synthetic studentId.
 *
 * Dedicated Port: 3033
 * Target Database: schoolos_v2_test
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
const { spawn } = require('child_process');
const {
  PrismaClient,
  CBTExamStatus,
  CBTAttemptStatus,
  CBTQuestionType,
  EnrollmentStatus,
  StudentStatus,
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
  Gender,
  PlatformRole,
  StaffStatus,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3033;
const API_BASE = `http://localhost:${TEST_PORT}`;
const TEST_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
const JWT_SECRET = 'schoolos-v2-local-dev-secret-key-32charsmin!';

const prisma = new PrismaClient({
  datasources: {
    db: { url: TEST_DB_URL },
  },
});

/**
 * Generates realistic JWT tokens matching production AuthService.login claims:
 * { sub: userId, email: userEmail, platformRole: userRole }
 * Note: Never injects synthetic studentId claim.
 */
function createStandardToken(payload) {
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
        } catch {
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
  console.log('=== STARTING CBT ATTEMPT AUTHORIZATION & OWNERSHIP SECURITY TESTS (DEF-CBT-05 & DEF-CBT-06) ===\n');

  // 1. Safety Check: Verify live test database identity
  const [dbIdentity] = await prisma.$queryRaw`SELECT current_database() as db;`;
  console.log(`[SAFETY CHECK] Verified live test database: ${dbIdentity.db}`);
  if (dbIdentity.db !== 'schoolos_v2_test') {
    throw new Error(`CRITICAL ABORT: Attempting to run tests against '${dbIdentity.db}'! Expected 'schoolos_v2_test'.`);
  }

  // 2. Launch Dedicated Test API Server on dedicated port 3033
  console.log(`\n[SETUP] Spawning test API server on port ${TEST_PORT} against schoolos_v2_test...`);
  const serverProcess = spawn('node', ['dist/main.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      PORT: TEST_PORT.toString(),
      DATABASE_URL: TEST_DB_URL,
      DIRECT_URL: TEST_DB_URL,
      JWT_SECRET: JWT_SECRET,
      JWT_EXPIRES_IN: '1h',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  serverProcess.stderr.on('data', () => {});

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      serverProcess.kill();
      reject(new Error('Server start timed out after 30 seconds'));
    }, 30000);

    const checkServer = () => {
      const probe = http.get(`${API_BASE}/api/v1/auth/me`, () => {
        clearTimeout(timeout);
        console.log(`[SETUP] Server is live and healthy on port ${TEST_PORT}.\n`);
        resolve();
      });
      probe.on('error', () => {
        setTimeout(checkServer, 500);
      });
    };
    checkServer();
  });

  const runSuffix = Math.floor(Math.random() * 89999 + 10000).toString();
  const cleanup = {
    tenantIds: [],
    schoolIds: [],
    academicYearIds: [],
    academicTermIds: [],
    classIds: [],
    classArmIds: [],
    subjectIds: [],
    staffProfileIds: [],
    studentIds: [],
    userIds: [],
    examIds: [],
    attemptIds: [],
  };

  let totalTests = 0;
  let passedTests = 0;

  async function test(name, fn) {
    totalTests++;
    try {
      await fn();
      console.log(`  ✓ [${totalTests}] ${name}`);
      passedTests++;
    } catch (err) {
      console.error(`  ✗ [${totalTests}] ${name}`);
      console.error(err);
      throw err;
    }
  }

  try {
    // -------------------------------------------------------------------------
    // SEED FIXTURES
    // -------------------------------------------------------------------------

    // Tenants & Schools
    const tenantA = await prisma.tenant.create({
      data: {
        name: `Tenant AuthSec A ${runSuffix}`,
        slug: `tenant-authsec-a-${runSuffix}`,
        status: TenantStatus.ACTIVE,
      },
    });
    cleanup.tenantIds.push(tenantA.id);

    const schoolA1 = await prisma.school.create({
      data: {
        tenantId: tenantA.id,
        name: `School A1 ${runSuffix}`,
        code: `SCH-A1-${runSuffix}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    cleanup.schoolIds.push(schoolA1.id);

    const campusA1 = await prisma.campus.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        name: `Main Campus ${runSuffix}`,
        code: `CMP-A1-${runSuffix}`,
      },
    });

    const schoolA2 = await prisma.school.create({
      data: {
        tenantId: tenantA.id,
        name: `School A2 (Sibling) ${runSuffix}`,
        code: `SCH-A2-${runSuffix}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    cleanup.schoolIds.push(schoolA2.id);

    const tenantB = await prisma.tenant.create({
      data: {
        name: `Tenant Foreign B ${runSuffix}`,
        slug: `tenant-foreign-b-${runSuffix}`,
        status: TenantStatus.ACTIVE,
      },
    });
    cleanup.tenantIds.push(tenantB.id);

    const schoolB1 = await prisma.school.create({
      data: {
        tenantId: tenantB.id,
        name: `School B1 ${runSuffix}`,
        code: `SCH-B1-${runSuffix}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    cleanup.schoolIds.push(schoolB1.id);

    // Academic Structure for School A1
    const academicYearA1 = await prisma.academicYear.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        name: `AY 2026/2027 ${runSuffix}`,
        code: `AY_${runSuffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        status: AcademicStatus.ACTIVE,
      },
    });
    cleanup.academicYearIds.push(academicYearA1.id);

    const academicTermA1 = await prisma.academicTerm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        name: `First Term ${runSuffix}`,
        code: `T1_${runSuffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        status: AcademicStatus.ACTIVE,
      },
    });
    cleanup.academicTermIds.push(academicTermA1.id);

    const classSS1 = await prisma.class.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        name: `Senior Secondary 1 ${runSuffix}`,
        code: `SS1_${runSuffix}`,
      },
    });
    cleanup.classIds.push(classSS1.id);

    const armGold = await prisma.classArm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        classId: classSS1.id,
        name: `Gold ${runSuffix}`,
        code: `GLD_${runSuffix}`,
        campusId: campusA1.id,
      },
    });
    cleanup.classArmIds.push(armGold.id);

    const subjectMath = await prisma.subject.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        name: `Mathematics ${runSuffix}`,
        normalizedName: `mathematics ${runSuffix}`.toLowerCase(),
        code: `MTH_${runSuffix}`.slice(0, 16),
        normalizedCode: `mth_${runSuffix}`.toLowerCase().slice(0, 16),
      },
    });
    cleanup.subjectIds.push(subjectMath.id);

    // Students in School A1 (SS1 Gold)
    // Note: Using testing convention User.id === Student.id without synthetic studentId JWT claims
    const student1Id = crypto.randomUUID();
    const userStudent1 = await prisma.user.create({
      data: {
        id: student1Id,
        email: `student1.${runSuffix}@schoolos.test`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
        firstName: 'Emeka',
        lastName: 'Okonkwo',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: { tenantId: tenantA.id, status: 'ACTIVE' },
        },
      },
    });
    cleanup.userIds.push(userStudent1.id);

    const student1 = await prisma.student.create({
      data: {
        id: student1Id,
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        studentNumber: `STU-1-${runSuffix}`,
        firstName: 'Emeka',
        lastName: 'Okonkwo',
        status: StudentStatus.ACTIVE,
      },
    });
    cleanup.studentIds.push(student1.id);

    await prisma.studentEnrollment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        studentId: student1.id,
        academicYearId: academicYearA1.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA1.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    const student2Id = crypto.randomUUID();
    const userStudent2 = await prisma.user.create({
      data: {
        id: student2Id,
        email: `student2.${runSuffix}@schoolos.test`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
        firstName: 'Chidi',
        lastName: 'Eze',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: { tenantId: tenantA.id, status: 'ACTIVE' },
        },
      },
    });
    cleanup.userIds.push(userStudent2.id);

    const student2 = await prisma.student.create({
      data: {
        id: student2Id,
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        studentNumber: `STU-2-${runSuffix}`,
        firstName: 'Chidi',
        lastName: 'Eze',
        status: StudentStatus.ACTIVE,
      },
    });
    cleanup.studentIds.push(student2.id);

    await prisma.studentEnrollment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        studentId: student2.id,
        academicYearId: academicYearA1.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA1.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Staff in School A1
    const teacherId = crypto.randomUUID();
    const userTeacher = await prisma.user.create({
      data: {
        id: teacherId,
        email: `teacher.${runSuffix}@schoolos.test`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
        firstName: 'Gbemisola',
        lastName: 'Teacher',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: { tenantId: tenantA.id, status: 'ACTIVE' },
        },
      },
    });
    cleanup.userIds.push(userTeacher.id);

    const staffTeacher = await prisma.staffProfile.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        primaryCampusId: campusA1.id,
        userId: userTeacher.id,
        staffNumber: `STF-TCH-${runSuffix}`,
        firstName: 'Gbemisola',
        lastName: 'Teacher',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1990-01-01'),
        status: StaffStatus.ACTIVE,
      },
    });
    cleanup.staffProfileIds.push(staffTeacher.id);

    const adminId = crypto.randomUUID();
    const userAdmin = await prisma.user.create({
      data: {
        id: adminId,
        email: `admin.${runSuffix}@schoolos.test`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
        firstName: 'School',
        lastName: 'Admin',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: { tenantId: tenantA.id, status: 'ACTIVE' },
        },
      },
    });
    cleanup.userIds.push(userAdmin.id);

    // Cross-School Student in School A2
    const studentA2Id = crypto.randomUUID();
    const userStudentA2 = await prisma.user.create({
      data: {
        id: studentA2Id,
        email: `studentA2.${runSuffix}@schoolos.test`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
        firstName: 'Sibling',
        lastName: 'Student',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: { tenantId: tenantA.id, status: 'ACTIVE' },
        },
      },
    });
    cleanup.userIds.push(userStudentA2.id);

    const studentA2 = await prisma.student.create({
      data: {
        id: studentA2Id,
        tenantId: tenantA.id,
        schoolId: schoolA2.id,
        studentNumber: `STU-A2-${runSuffix}`,
        firstName: 'Sibling',
        lastName: 'Student',
        status: StudentStatus.ACTIVE,
      },
    });
    cleanup.studentIds.push(studentA2.id);

    // Cross-Tenant Student in Tenant B
    const studentBId = crypto.randomUUID();
    const userStudentB = await prisma.user.create({
      data: {
        id: studentBId,
        email: `studentB.${runSuffix}@schoolos.test`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
        firstName: 'Foreign',
        lastName: 'Student',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: { tenantId: tenantB.id, status: 'ACTIVE' },
        },
      },
    });
    cleanup.userIds.push(userStudentB.id);

    const studentB = await prisma.student.create({
      data: {
        id: studentBId,
        tenantId: tenantB.id,
        schoolId: schoolB1.id,
        studentNumber: `STU-B-${runSuffix}`,
        firstName: 'Foreign',
        lastName: 'Student',
        status: StudentStatus.ACTIVE,
      },
    });
    cleanup.studentIds.push(studentB.id);

    // Published CBT Exam with 2 Questions
    const exam = await prisma.cBTExam.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: academicTermA1.id,
        subjectId: subjectMath.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        authorId: staffTeacher.id,
        title: `Mathematics Security Exam ${runSuffix}`,
        durationMinutes: 30,
        totalMarks: 20.0,
        passMarks: 10.0,
        status: CBTExamStatus.PUBLISHED,
        startDateTime: new Date(Date.now() - 3600000), // open 1 hour ago
        endDateTime: new Date(Date.now() + 86400000), // closes tomorrow
        showScoreImmediate: true,
      },
    });
    cleanup.examIds.push(exam.id);

    const q1 = await prisma.cBTQuestion.create({
      data: {
        examId: exam.id,
        questionType: CBTQuestionType.SINGLE_CHOICE,
        questionText: 'What is 5 + 5?',
        points: 10.0,
        orderIndex: 0,
        options: {
          create: [
            { content: '8', isCorrect: false, orderIndex: 0 },
            { content: '10', isCorrect: true, orderIndex: 1 },
          ],
        },
      },
      include: { options: true },
    });

    const q2 = await prisma.cBTQuestion.create({
      data: {
        examId: exam.id,
        questionType: CBTQuestionType.SINGLE_CHOICE,
        questionText: 'What is 12 / 3?',
        points: 10.0,
        orderIndex: 1,
        options: {
          create: [
            { content: '4', isCorrect: true, orderIndex: 0 },
            { content: '6', isCorrect: false, orderIndex: 1 },
          ],
        },
      },
      include: { options: true },
    });

    const q1OptCorrect = q1.options.find((o) => o.isCorrect);
    const q1OptWrong = q1.options.find((o) => !o.isCorrect);
    const q2OptCorrect = q2.options.find((o) => o.isCorrect);

    // Update publishedPayload and presentationPayload for auto-grading
    const publishedPayload = {
      examId: exam.id,
      title: exam.title,
      totalMarks: 20.0,
      passMarks: 10.0,
      questions: [
        {
          id: q1.id,
          questionType: 'SINGLE_CHOICE',
          questionText: q1.questionText,
          points: 10.0,
          options: q1.options.map((o) => ({ id: o.id, content: o.content, isCorrect: o.isCorrect })),
        },
        {
          id: q2.id,
          questionType: 'SINGLE_CHOICE',
          questionText: q2.questionText,
          points: 10.0,
          options: q2.options.map((o) => ({ id: o.id, content: o.content, isCorrect: o.isCorrect })),
        },
      ],
    };

    const presentationPayload = {
      examId: exam.id,
      title: exam.title,
      totalMarks: 20.0,
      passMarks: 10.0,
      questions: [
        {
          id: q1.id,
          questionType: 'SINGLE_CHOICE',
          questionText: q1.questionText,
          points: 10.0,
          options: q1.options.map((o) => ({ id: o.id, content: o.content })),
        },
        {
          id: q2.id,
          questionType: 'SINGLE_CHOICE',
          questionText: q2.questionText,
          points: 10.0,
          options: q2.options.map((o) => ({ id: o.id, content: o.content })),
        },
      ],
    };

    await prisma.cBTExam.update({
      where: { id: exam.id },
      data: { publishedPayload, presentationPayload },
    });

    // Production-Realistic Standard JWT Tokens (NO synthetic studentId claim)
    const tokenStudent1 = createStandardToken({
      sub: student1Id,
      email: userStudent1.email,
      platformRole: PlatformRole.USER,
    });
    const tokenStudent2 = createStandardToken({
      sub: student2Id,
      email: userStudent2.email,
      platformRole: PlatformRole.USER,
    });
    const tokenTeacher = createStandardToken({
      sub: teacherId,
      email: userTeacher.email,
      platformRole: PlatformRole.USER,
    });
    const tokenAdmin = createStandardToken({
      sub: adminId,
      email: userAdmin.email,
      platformRole: PlatformRole.USER,
    });
    const tokenStudentA2 = createStandardToken({
      sub: studentA2Id,
      email: userStudentA2.email,
      platformRole: PlatformRole.USER,
    });
    const tokenStudentB = createStandardToken({
      sub: studentBId,
      email: userStudentB.email,
      platformRole: PlatformRole.USER,
    });

    let attempt1Id = '';

    // =========================================================================
    // TEST 1: POSITIVE — Eligible student starts their own examination
    // =========================================================================
    await test('1. Positive: Eligible student (Student 1) starts their own examination', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/student/attempts/start',
        {
          schoolId: schoolA1.id,
          examId: exam.id,
        },
        tokenStudent1
      );

      assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}: ${JSON.stringify(res.data)}`);
      assert.strictEqual(res.data.success, true);
      assert.ok(res.data.data.attemptId, 'Must return attemptId');
      assert.strictEqual(res.data.data.status, 'IN_PROGRESS');

      attempt1Id = res.data.data.attemptId;
      cleanup.attemptIds.push(attempt1Id);

      // Verify in DB that attempt is owned by student1
      const dbAttempt = await prisma.cBTAttempt.findUnique({
        where: { id: attempt1Id },
      });
      assert.strictEqual(dbAttempt.studentId, student1.id);
      assert.strictEqual(dbAttempt.status, CBTAttemptStatus.IN_PROGRESS);
    });

    // =========================================================================
    // TEST 2: DEF-CBT-05 — Student 2 attempts to start another student's exam
    // =========================================================================
    await test('2. DEF-CBT-05: Student 2 cannot supply Student 1 id to start an attempt (403 STUDENT_ID_MISMATCH)', async () => {
      const countBefore = await prisma.cBTAttempt.count();

      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/student/attempts/start',
        {
          schoolId: schoolA1.id,
          examId: exam.id,
          studentId: student1.id, // Hostile override attempt
        },
        tokenStudent2 // Authenticated as Student 2
      );

      assert.strictEqual(res.status, 403, `Expected 403, got ${res.status}: ${JSON.stringify(res.data)}`);
      assert.strictEqual(res.data.code, 'STUDENT_ID_MISMATCH');

      // State check: No new attempt record created in DB
      const countAfter = await prisma.cBTAttempt.count();
      assert.strictEqual(countAfter, countBefore, 'Zero database attempts must be created on impersonation rejection');

      // Student 2 has zero attempts
      const student2Attempts = await prisma.cBTAttempt.count({
        where: { studentId: student2.id },
      });
      assert.strictEqual(student2Attempts, 0);
    });

    // =========================================================================
    // TEST 3: DEF-CBT-06 — Student 2 attempts to view Student 1 active attempt
    // =========================================================================
    await test('3. DEF-CBT-06: Student 2 cannot read Student 1 active attempt session (403 STUDENT_ID_MISMATCH)', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${attempt1Id}?schoolId=${schoolA1.id}`,
        null,
        tokenStudent2
      );

      assert.strictEqual(res.status, 403, `Expected 403, got ${res.status}: ${JSON.stringify(res.data)}`);
      assert.strictEqual(res.data.code, 'STUDENT_ID_MISMATCH');
      assert.strictEqual(res.data.data, undefined, 'Zero examination content or questions disclosed');
    });

    // =========================================================================
    // TEST 4: DEF-CBT-06 — Student 2 attempts to save answer to Student 1 attempt
    // =========================================================================
    await test('4. DEF-CBT-06: Student 2 cannot save answers to Student 1 attempt (403 STUDENT_ID_MISMATCH)', async () => {
      // Capture pre-attack answer state
      const preAnswer = await prisma.cBTAttemptAnswer.findFirst({
        where: { attemptId: attempt1Id, questionId: q1.id },
      });

      const res = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt1Id}/save-answer`,
        {
          schoolId: schoolA1.id,
          questionId: q1.id,
          answerPayload: { selectedOptionId: q1OptWrong.id },
          expectedVersion: preAnswer.version,
        },
        tokenStudent2 // Attacker
      );

      assert.strictEqual(res.status, 403, `Expected 403, got ${res.status}: ${JSON.stringify(res.data)}`);
      assert.strictEqual(res.data.code, 'STUDENT_ID_MISMATCH');

      // State check: DB answer row unchanged
      const postAnswer = await prisma.cBTAttemptAnswer.findFirst({
        where: { attemptId: attempt1Id, questionId: q1.id },
      });
      assert.strictEqual(postAnswer.version, preAnswer.version, 'Answer version must not increment');
      assert.deepStrictEqual(postAnswer.answerPayload, preAnswer.answerPayload, 'Answer payload must remain untouched');
    });

    // =========================================================================
    // TEST 5: DEF-CBT-06 — Student 2 attempts to submit Student 1 attempt
    // =========================================================================
    await test('5. DEF-CBT-06: Student 2 cannot submit Student 1 attempt (403 STUDENT_ID_MISMATCH)', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt1Id}/submit`,
        {
          schoolId: schoolA1.id,
        },
        tokenStudent2 // Attacker
      );

      assert.strictEqual(res.status, 403, `Expected 403, got ${res.status}: ${JSON.stringify(res.data)}`);
      assert.strictEqual(res.data.code, 'STUDENT_ID_MISMATCH');

      // State check: Attempt status must remain IN_PROGRESS, not finalized or scored
      const postAttempt = await prisma.cBTAttempt.findUnique({
        where: { id: attempt1Id },
      });
      assert.strictEqual(postAttempt.status, CBTAttemptStatus.IN_PROGRESS, 'Attempt must remain IN_PROGRESS');
      assert.strictEqual(postAttempt.totalScore, null, 'Attempt totalScore must remain null');
      assert.strictEqual(postAttempt.percentage, null, 'Attempt percentage must remain null');
    });

    // =========================================================================
    // TEST 6: DEF-CBT-06 — Student 2 attempts to retrieve Student 1 finalized result
    // =========================================================================
    await test('6. DEF-CBT-06: Student 2 cannot retrieve Student 1 exam result (403 STUDENT_ID_MISMATCH)', async () => {
      // Step A: Student 1 legitimately saves answers and submits their exam
      const ans1 = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt1Id}/save-answer`,
        {
          schoolId: schoolA1.id,
          questionId: q1.id,
          answerPayload: { selectedOptionId: q1OptCorrect.id }, // Correct: 10 marks
          expectedVersion: 1,
        },
        tokenStudent1
      );
      assert.strictEqual(ans1.status, 200, `Expected 200 on save answer 1, got ${ans1.status}: ${JSON.stringify(ans1.data)}`);

      const ans2 = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt1Id}/save-answer`,
        {
          schoolId: schoolA1.id,
          questionId: q2.id,
          answerPayload: { selectedOptionId: q2OptCorrect.id }, // Correct: 10 marks
          expectedVersion: 1,
        },
        tokenStudent1
      );
      assert.strictEqual(ans2.status, 200, `Expected 200 on save answer 2, got ${ans2.status}: ${JSON.stringify(ans2.data)}`);

      const submitRes = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt1Id}/submit`,
        { schoolId: schoolA1.id },
        tokenStudent1
      );
      assert.strictEqual(submitRes.status, 200);
      assert.strictEqual(submitRes.data.data.status, 'SUBMITTED');
      assert.strictEqual(submitRes.data.data.totalScore, 20);

      // Step B: Student 2 attempts to spy on Student 1's result
      const spyRes = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${attempt1Id}/result?schoolId=${schoolA1.id}`,
        null,
        tokenStudent2
      );

      assert.strictEqual(spyRes.status, 403, `Expected 403, got ${spyRes.status}: ${JSON.stringify(spyRes.data)}`);
      assert.strictEqual(spyRes.data.code, 'STUDENT_ID_MISMATCH');
      assert.strictEqual(spyRes.data.totalScore, undefined);
      assert.strictEqual(spyRes.data.percentage, undefined);

      // Step C: Student 1 can legitimately view their own result
      const ownerRes = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${attempt1Id}/result?schoolId=${schoolA1.id}`,
        null,
        tokenStudent1
      );
      assert.strictEqual(ownerRes.status, 200);
      assert.strictEqual(ownerRes.data.data.totalScore, 20);
      assert.strictEqual(ownerRes.data.data.percentage, 100);
      assert.strictEqual(ownerRes.data.data.isPassed, true);
    });

    // =========================================================================
    // TEST 7: Staff and Administrators blocked from candidate runner endpoints
    // =========================================================================
    await test('7. Staff/Admin Isolation: Teacher and Admin cannot access student runner endpoints', async () => {
      // 7a. Teacher cannot read student attempt session
      const teacherSession = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${attempt1Id}?schoolId=${schoolA1.id}`,
        null,
        tokenTeacher
      );
      assert.strictEqual(teacherSession.status, 403);
      assert.strictEqual(teacherSession.data.code, 'STUDENT_ID_MISMATCH');

      // 7b. School Admin cannot read student attempt session
      const adminSession = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${attempt1Id}?schoolId=${schoolA1.id}`,
        null,
        tokenAdmin
      );
      assert.strictEqual(adminSession.status, 403);
      assert.strictEqual(adminSession.data.code, 'STUDENT_ID_MISMATCH');

      // 7c. Teacher cannot start an attempt on student attempt-start endpoint
      const teacherStart = await makeRequest(
        'POST',
        '/api/v1/cbt/student/attempts/start',
        { schoolId: schoolA1.id, examId: exam.id },
        tokenTeacher
      );
      assert.strictEqual(teacherStart.status, 403);
      assert.strictEqual(teacherStart.data.code, 'STUDENT_NOT_FOUND');

      // 7d. Admin cannot start an attempt on student attempt-start endpoint
      const adminStart = await makeRequest(
        'POST',
        '/api/v1/cbt/student/attempts/start',
        { schoolId: schoolA1.id, examId: exam.id },
        tokenAdmin
      );
      assert.strictEqual(adminStart.status, 403);
      assert.strictEqual(adminStart.data.code, 'STUDENT_NOT_FOUND');
    });

    // =========================================================================
    // TEST 8: Cross-School and Cross-Tenant Attempt Access Isolation
    // =========================================================================
    await test('8. Isolation: Cross-school and cross-tenant attempts rejected with 403', async () => {
      // 8a. Tenant B student cannot start attempt in School A1
      const foreignStart = await makeRequest(
        'POST',
        '/api/v1/cbt/student/attempts/start',
        { schoolId: schoolA1.id, examId: exam.id },
        tokenStudentB
      );
      assert.strictEqual(foreignStart.status, 403);

      // 8b. Tenant B student cannot read attempt in School A1
      const foreignSession = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${attempt1Id}?schoolId=${schoolA1.id}`,
        null,
        tokenStudentB
      );
      assert.strictEqual(foreignSession.status, 403);

      // 8c. Sibling School A2 student cannot read attempt in School A1
      const siblingSession = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${attempt1Id}?schoolId=${schoolA1.id}`,
        null,
        tokenStudentA2
      );
      assert.strictEqual(siblingSession.status, 403);
    });

    console.log(`\n=== ALL ${passedTests}/${totalTests} SECURITY TESTS PASSED SUCCESSFULLY ===\n`);
  } finally {
    // Teardown Database Fixtures in Reverse Topological Order
    try {
      if (cleanup.attemptIds.length > 0) {
        await prisma.cBTAttempt.deleteMany({
          where: { id: { in: cleanup.attemptIds } },
        });
      }
      if (cleanup.examIds.length > 0) {
        await prisma.cBTExam.deleteMany({
          where: { id: { in: cleanup.examIds } },
        });
      }
      if (cleanup.studentIds.length > 0) {
        await prisma.student.deleteMany({
          where: { id: { in: cleanup.studentIds } },
        });
      }
      if (cleanup.staffProfileIds.length > 0) {
        await prisma.staffProfile.deleteMany({
          where: { id: { in: cleanup.staffProfileIds } },
        });
      }
      if (cleanup.userIds.length > 0) {
        await prisma.user.deleteMany({
          where: { id: { in: cleanup.userIds } },
        });
      }
      if (cleanup.subjectIds.length > 0) {
        await prisma.subject.deleteMany({
          where: { id: { in: cleanup.subjectIds } },
        });
      }
      if (cleanup.classArmIds.length > 0) {
        await prisma.classArm.deleteMany({
          where: { id: { in: cleanup.classArmIds } },
        });
      }
      if (cleanup.classIds.length > 0) {
        await prisma.class.deleteMany({
          where: { id: { in: cleanup.classIds } },
        });
      }
      if (cleanup.academicTermIds.length > 0) {
        await prisma.academicTerm.deleteMany({
          where: { id: { in: cleanup.academicTermIds } },
        });
      }
      if (cleanup.academicYearIds.length > 0) {
        await prisma.academicYear.deleteMany({
          where: { id: { in: cleanup.academicYearIds } },
        });
      }
      if (cleanup.schoolIds.length > 0) {
        await prisma.school.deleteMany({
          where: { id: { in: cleanup.schoolIds } },
        });
      }
      if (cleanup.tenantIds.length > 0) {
        await prisma.tenant.deleteMany({
          where: { id: { in: cleanup.tenantIds } },
        });
      }
    } catch (cleanupErr) {
      console.error('[CLEANUP WARNING] Error tearing down test fixtures:', cleanupErr.message);
    } finally {
      // Teardown API server process
      try {
        if (process.platform === 'win32' && serverProcess.pid) {
          const { execSync } = require('child_process');
          execSync(`taskkill /F /T /PID ${serverProcess.pid}`, { stdio: 'ignore' });
        } else {
          serverProcess.kill();
        }
      } catch {}
      await prisma.$disconnect();
      process.exit(0);
    }
  }
}

runTests().catch((err) => {
  console.error('\nSECURITY TEST FAILURE:', err);
  process.exit(1);
});
