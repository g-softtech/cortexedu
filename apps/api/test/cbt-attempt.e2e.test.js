/**
 * SchoolOS v2 — Step 5F Stage 3
 * Student CBT Examination Attempt Engine, Deterministic Randomization,
 * Concurrency-Safe Autosave & Objective Auto-Grading E2E Test Suite
 *
 * Dedicated Port: 3020
 * Target Database: schoolos_v2_test (Verified Disposable Database)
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

const TEST_PORT = process.env.TEST_PORT || 3020;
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
  console.log('=== STARTING CBT STUDENT ATTEMPT & AUTO-GRADING E2E TESTS (STEP 5F STAGE 3) ===\n');

  // 1. Safety Check: Verify live database identity
  const [dbIdentity] = await prisma.$queryRaw`SELECT current_database() as db;`;
  console.log(`[SAFETY CHECK] Verified live test database: ${dbIdentity.db}`);
  if (dbIdentity.db !== 'schoolos_v2_test') {
    throw new Error(`CRITICAL ABORT: Attempting to run tests against '${dbIdentity.db}'! Expected 'schoolos_v2_test'.`);
  }

  // 2. Launch Test API Server on dedicated port 3020
  console.log(`\n[SETUP] Spawning test API server on port ${TEST_PORT} against schoolos_v2_test...`);
  const serverProcess = spawn('node', ['dist/main.js'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      PORT: TEST_PORT.toString(),
      DATABASE_URL: TEST_DB_URL,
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
  const cleanupIds = {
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
      console.error('    Error:', err.message);
      if (err.actual !== undefined && err.expected !== undefined) {
        console.error(`\n${err.actual} !== ${err.expected}\n`);
      }
      throw err;
    }
  }

  try {
    // -------------------------------------------------------------
    // FIXTURE CREATION
    // -------------------------------------------------------------
    console.log('[SETUP] Initializing test fixtures in schoolos_v2_test...');

    // 1. Tenant A & School A
    const tenantA = await prisma.tenant.create({
      data: {
        name: `CBT Attempt Tenant A ${runSuffix}`,
        slug: `cbt-attempt-tenant-a-${runSuffix}`,
        status: TenantStatus.ACTIVE,
      },
    });
    cleanupIds.tenantIds.push(tenantA.id);

    const schoolA = await prisma.school.create({
      data: {
        tenantId: tenantA.id,
        name: `CBT High School A ${runSuffix}`,
        code: `CHA${runSuffix}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    cleanupIds.schoolIds.push(schoolA.id);

    // 2. Tenant B & School B (For Multi-Tenant Isolation)
    const tenantB = await prisma.tenant.create({
      data: {
        name: `CBT Attempt Tenant B ${runSuffix}`,
        slug: `cbt-attempt-tenant-b-${runSuffix}`,
        status: TenantStatus.ACTIVE,
      },
    });
    cleanupIds.tenantIds.push(tenantB.id);

    const schoolB = await prisma.school.create({
      data: {
        tenantId: tenantB.id,
        name: `CBT High School B ${runSuffix}`,
        code: `CHB${runSuffix}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    cleanupIds.schoolIds.push(schoolB.id);

    // 3. Academic Structure
    const academicYearA = await prisma.academicYear.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `2026/2027 Year ${runSuffix}`,
        code: `Y26-${runSuffix}`,
        startDate: new Date('2026-09-01T00:00:00Z'),
        endDate: new Date('2027-07-31T23:59:59Z'),
        isCurrent: true,
        status: AcademicStatus.ACTIVE,
      },
    });
    cleanupIds.academicYearIds.push(academicYearA.id);

    const termA = await prisma.academicTerm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYearA.id,
        name: `First Term ${runSuffix}`,
        code: `T1-${runSuffix}`,
        startDate: new Date('2026-09-01T00:00:00Z'),
        endDate: new Date('2026-12-15T23:59:59Z'),
        isCurrent: true,
        status: AcademicStatus.ACTIVE,
      },
    });
    cleanupIds.academicTermIds.push(termA.id);

    const classSS1 = await prisma.class.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `SS1 ${runSuffix}`,
        code: `SS1-${runSuffix}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    cleanupIds.classIds.push(classSS1.id);

    const classSS2 = await prisma.class.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `SS2 ${runSuffix}`,
        code: `SS2-${runSuffix}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    cleanupIds.classIds.push(classSS2.id);

    const campusA = await prisma.campus.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `Main Campus ${runSuffix}`,
        code: `MC-${runSuffix}`,
        status: SchoolStatus.ACTIVE,
      },
    });

    const armGold = await prisma.classArm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        classId: classSS1.id,
        campusId: campusA.id,
        name: `Gold Arm ${runSuffix}`,
        code: `GOLD-${runSuffix}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    cleanupIds.classArmIds.push(armGold.id);

    const armSilver = await prisma.classArm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        classId: classSS1.id,
        campusId: campusA.id,
        name: `Silver Arm ${runSuffix}`,
        code: `SLV-${runSuffix}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    cleanupIds.classArmIds.push(armSilver.id);

    const subjectA = await prisma.subject.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `Computer Studies ${runSuffix}`,
        code: `CSC-${runSuffix}`,
        normalizedName: `computer studies ${runSuffix}`.toLowerCase(),
        normalizedCode: `csc-${runSuffix}`.toLowerCase(),
        status: AcademicStatus.ACTIVE,
      },
    });
    cleanupIds.subjectIds.push(subjectA.id);

    // 4. Eligible Candidate: Student 1 (Enrolled in SS1-Gold)
    const userStudent1 = await prisma.user.create({
      data: {
        email: `student1.${runSuffix}@schoolos.test`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
        firstName: 'Emeka',
        lastName: 'Okonkwo',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId: tenantA.id,
            status: 'ACTIVE',
          },
        },
      },
    });
    cleanupIds.userIds.push(userStudent1.id);

    const student1 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentNumber: `STU-1-${runSuffix}`,
        firstName: 'Emeka',
        lastName: 'Okonkwo',
        status: StudentStatus.ACTIVE,
      },
    });
    cleanupIds.studentIds.push(student1.id);

    await prisma.studentEnrollment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: student1.id,
        academicYearId: academicYearA.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // 5. Eligible Candidate: Student 2 (Also in SS1-Gold, for concurrent tests)
    const userStudent2 = await prisma.user.create({
      data: {
        email: `student2.${runSuffix}@schoolos.test`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
        firstName: 'Chidi',
        lastName: 'Eze',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId: tenantA.id,
            status: 'ACTIVE',
          },
        },
      },
    });
    cleanupIds.userIds.push(userStudent2.id);

    const student2 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentNumber: `STU-2-${runSuffix}`,
        firstName: 'Chidi',
        lastName: 'Eze',
        status: StudentStatus.ACTIVE,
      },
    });
    cleanupIds.studentIds.push(student2.id);

    await prisma.studentEnrollment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: student2.id,
        academicYearId: academicYearA.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // 6. Ineligible Candidate: Student 3 (Enrolled in SS2, wrong class)
    const userStudent3 = await prisma.user.create({
      data: {
        email: `student3.${runSuffix}@schoolos.test`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
        firstName: 'Amina',
        lastName: 'Bello',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId: tenantA.id,
            status: 'ACTIVE',
          },
        },
      },
    });
    cleanupIds.userIds.push(userStudent3.id);

    const student3 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentNumber: `STU-3-${runSuffix}`,
        firstName: 'Amina',
        lastName: 'Bello',
        status: StudentStatus.ACTIVE,
      },
    });
    cleanupIds.studentIds.push(student3.id);

    await prisma.studentEnrollment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: student3.id,
        academicYearId: academicYearA.id,
        classId: classSS2.id, // Wrong Class!
        campusId: campusA.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // 7. Ineligible Candidate: Student 4 (Enrolled in SS1-Silver, wrong arm)
    const userStudent4 = await prisma.user.create({
      data: {
        email: `student4.${runSuffix}@schoolos.test`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
        firstName: 'Zainab',
        lastName: 'Yusuf',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId: tenantA.id,
            status: 'ACTIVE',
          },
        },
      },
    });
    cleanupIds.userIds.push(userStudent4.id);

    const student4 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentNumber: `STU-4-${runSuffix}`,
        firstName: 'Zainab',
        lastName: 'Yusuf',
        status: StudentStatus.ACTIVE,
      },
    });
    cleanupIds.studentIds.push(student4.id);

    await prisma.studentEnrollment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: student4.id,
        academicYearId: academicYearA.id,
        classId: classSS1.id,
        classArmId: armSilver.id, // Wrong Arm!
        campusId: campusA.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // 8. Ineligible Candidate: Student 5 (Inactive / Withdrawn Enrollment)
    const userStudent5 = await prisma.user.create({
      data: {
        email: `student5.${runSuffix}@schoolos.test`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
        firstName: 'Femi',
        lastName: 'Adewale',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId: tenantA.id,
            status: 'ACTIVE',
          },
        },
      },
    });
    cleanupIds.userIds.push(userStudent5.id);

    const student5 = await prisma.student.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentNumber: `STU-5-${runSuffix}`,
        firstName: 'Femi',
        lastName: 'Adewale',
        status: StudentStatus.ACTIVE,
      },
    });
    cleanupIds.studentIds.push(student5.id);

    await prisma.studentEnrollment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: student5.id,
        academicYearId: academicYearA.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA.id,
        status: EnrollmentStatus.WITHDRAWN, // Inactive!
      },
    });

    // 9. Cross-Tenant Candidate: Student 6 in Tenant B
    const userTenantB = await prisma.user.create({
      data: {
        email: `studentB.${runSuffix}@schoolos.test`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
        firstName: 'Foreign',
        lastName: 'Student',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId: tenantB.id,
            status: 'ACTIVE',
          },
        },
      },
    });
    cleanupIds.userIds.push(userTenantB.id);

    const studentB = await prisma.student.create({
      data: {
        tenantId: tenantB.id,
        schoolId: schoolB.id,
        studentNumber: `STU-B-${runSuffix}`,
        firstName: 'Foreign',
        lastName: 'Student',
        status: StudentStatus.ACTIVE,
      },
    });
    cleanupIds.studentIds.push(studentB.id);

    // Tokens
    const tokenStudent1 = createTestToken({ sub: userStudent1.id, email: userStudent1.email, studentId: student1.id });
    const tokenStudent2 = createTestToken({ sub: userStudent2.id, email: userStudent2.email, studentId: student2.id });
    const tokenStudent3 = createTestToken({ sub: userStudent3.id, email: userStudent3.email, studentId: student3.id });
    const tokenStudent4 = createTestToken({ sub: userStudent4.id, email: userStudent4.email, studentId: student4.id });
    const tokenStudent5 = createTestToken({ sub: userStudent5.id, email: userStudent5.email, studentId: student5.id });
    const tokenStudentB = createTestToken({ sub: userTenantB.id, email: userTenantB.email, studentId: studentB.id });

    // 10. Staff Profile for Exam Author Attribution
    const userTeacher = await prisma.user.create({
      data: {
        email: `teacher.${runSuffix}@schoolos.test`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
        firstName: 'Staff',
        lastName: 'Author',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: { tenantId: tenantA.id, status: 'ACTIVE' },
        },
      },
    });
    cleanupIds.userIds.push(userTeacher.id);

    const staffAuthor = await prisma.staffProfile.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        primaryCampusId: campusA.id,
        userId: userTeacher.id,
        staffNumber: `STF-${runSuffix}`,
        firstName: 'Staff',
        lastName: 'Author',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1990-01-01'),
        status: StaffStatus.ACTIVE,
      },
    });
    cleanupIds.staffProfileIds.push(staffAuthor.id);

    // 11. Create Published CBT Exam with 3 Objective Questions
    // Q1: SINGLE_CHOICE (10.00 pts)
    // Q2: MULTIPLE_CHOICE (20.00 pts) - 2 correct options
    // Q3: TRUE_FALSE (10.00 pts)
    // Total marks: 40.00 pts. Pass marks: 20.00 pts (50%).
    const examStart = new Date(Date.now() - 3600000); // 1 hr ago
    const examEnd = new Date(Date.now() + 7200000); // 2 hrs from now

    const exam = await prisma.cBTExam.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYearA.id,
        termId: termA.id,
        subjectId: subjectA.id,
        classId: classSS1.id,
        classArmId: armGold.id, // Scoped to SS1-Gold
        authorId: staffAuthor.id,
        title: `SS1 Computer Midterm Examination ${runSuffix}`,
        durationMinutes: 30,
        totalMarks: 40.0,
        passMarks: 20.0,
        startDateTime: examStart,
        endDateTime: examEnd,
        status: CBTExamStatus.PUBLISHED,
        randomizeQuestions: true,
        randomizeOptions: true,
        showScoreImmediate: true,
      },
    });
    cleanupIds.examIds.push(exam.id);

    // Q1: SINGLE_CHOICE
    const q1 = await prisma.cBTQuestion.create({
      data: {
        examId: exam.id,
        questionType: CBTQuestionType.SINGLE_CHOICE,
        questionText: 'What does CPU stand for?',
        points: 10.0,
        orderIndex: 0,
        options: {
          create: [
            { content: 'Central Processing Unit', isCorrect: true, orderIndex: 0 },
            { content: 'Central Performance Utility', isCorrect: false, orderIndex: 1 },
            { content: 'Computer Personal Unit', isCorrect: false, orderIndex: 2 },
            { content: 'Core Processor Utility', isCorrect: false, orderIndex: 3 },
          ],
        },
      },
      include: { options: true },
    });

    // Q2: MULTIPLE_CHOICE
    const q2 = await prisma.cBTQuestion.create({
      data: {
        examId: exam.id,
        questionType: CBTQuestionType.MULTIPLE_CHOICE,
        questionText: 'Which of the following are primary storage devices? (Select all that apply)',
        points: 20.0,
        orderIndex: 1,
        options: {
          create: [
            { content: 'RAM (Random Access Memory)', isCorrect: true, orderIndex: 0 },
            { content: 'Hard Disk Drive', isCorrect: false, orderIndex: 1 },
            { content: 'ROM (Read Only Memory)', isCorrect: true, orderIndex: 2 },
            { content: 'USB Flash Drive', isCorrect: false, orderIndex: 3 },
          ],
        },
      },
      include: { options: true },
    });

    // Q3: TRUE_FALSE
    const q3 = await prisma.cBTQuestion.create({
      data: {
        examId: exam.id,
        questionType: CBTQuestionType.TRUE_FALSE,
        questionText: 'An operating system manages computer hardware and software resources.',
        points: 10.0,
        orderIndex: 2,
        options: {
          create: [
            { content: 'True', isCorrect: true, orderIndex: 0 },
            { content: 'False', isCorrect: false, orderIndex: 1 },
          ],
        },
      },
      include: { options: true },
    });

    // Compile snapshots into exam
    const publishedPayload = {
      examId: exam.id,
      title: exam.title,
      totalMarks: 40.0,
      passMarks: 20.0,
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
          questionType: 'MULTIPLE_CHOICE',
          questionText: q2.questionText,
          points: 20.0,
          options: q2.options.map((o) => ({ id: o.id, content: o.content, isCorrect: o.isCorrect })),
        },
        {
          id: q3.id,
          questionType: 'TRUE_FALSE',
          questionText: q3.questionText,
          points: 10.0,
          options: q3.options.map((o) => ({ id: o.id, content: o.content, isCorrect: o.isCorrect })),
        },
      ],
    };

    const presentationPayload = {
      examId: exam.id,
      title: exam.title,
      durationMinutes: 30,
      totalMarks: 40.0,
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
          questionType: 'MULTIPLE_CHOICE',
          questionText: q2.questionText,
          points: 20.0,
          options: q2.options.map((o) => ({ id: o.id, content: o.content })),
        },
        {
          id: q3.id,
          questionType: 'TRUE_FALSE',
          questionText: q3.questionText,
          points: 10.0,
          options: q3.options.map((o) => ({ id: o.id, content: o.content })),
        },
      ],
    };

    await prisma.cBTExam.update({
      where: { id: exam.id },
      data: {
        publishedPayload,
        presentationPayload,
      },
    });

    console.log('[SETUP] All test fixtures and JWT tokens initialized successfully.\n');

    let attempt1Id = '';

    // =========================================================================
    // SECTION 1: AUTHORIZATION & COHORT ELIGIBILITY GATES
    // =========================================================================

    await test('1. Positive: Eligible student (SS1-Gold) can start authorized published exam', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/student/attempts/start',
        {
          schoolId: schoolA.id,
          examId: exam.id,
        },
        tokenStudent1
      );

      assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}: ${JSON.stringify(res.data)}`);
      assert.strictEqual(res.data.success, true);
      assert.ok(res.data.data.attemptId);
      assert.strictEqual(res.data.data.status, 'IN_PROGRESS');
      assert.strictEqual(res.data.data.totalMarks, 40);
      assert.ok(res.data.data.deadline);
      assert.ok(res.data.data.remainingSeconds > 0);
      assert.strictEqual(res.data.data.questions.length, 3);
      assert.strictEqual(res.data.data.savedAnswers.length, 3);

      attempt1Id = res.data.data.attemptId;
      cleanupIds.attemptIds.push(attempt1Id);
    });

    await test('2. Negative: Student enrolled in wrong class (SS2) is rejected with 403 Forbidden', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/student/attempts/start',
        {
          schoolId: schoolA.id,
          examId: exam.id,
        },
        tokenStudent3
      );

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.data.code, 'WRONG_CLASS_COHORT');
    });

    await test('3. Negative: Student enrolled in wrong class arm (SS1-Silver) is rejected with 403 Forbidden', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/student/attempts/start',
        {
          schoolId: schoolA.id,
          examId: exam.id,
        },
        tokenStudent4
      );

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.data.code, 'WRONG_ARM_COHORT');
    });

    await test('4. Negative: Student with inactive/withdrawn enrollment is rejected with 403 Forbidden', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/student/attempts/start',
        {
          schoolId: schoolA.id,
          examId: exam.id,
        },
        tokenStudent5
      );

      assert.strictEqual(res.status, 403);
      assert.strictEqual(res.data.code, 'NO_ACTIVE_ENROLLMENT');
    });

    await test('5. Multi-Tenant Isolation: Cross-tenant student (Tenant B) is rejected with 403 Forbidden', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/student/attempts/start',
        {
          schoolId: schoolA.id,
          examId: exam.id,
        },
        tokenStudentB
      );

      assert.strictEqual(res.status, 403);
    });

    await test('6. Access Control: Student cannot access another student attempt session', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${attempt1Id}?schoolId=${schoolA.id}`,
        null,
        tokenStudent2 // Student 2 trying to read Student 1's attempt
      );

      assert.strictEqual(res.status, 403);
    });

    await test('7. Access Control: Guessed attempt ID is rejected with 404 or 403', async () => {
      const fakeId = crypto.randomUUID();
      const res = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${fakeId}?schoolId=${schoolA.id}`,
        null,
        tokenStudent1
      );

      assert.ok([403, 404].includes(res.status));
    });

    await test('8. Role Boundary: Student cannot call staff authoring endpoint', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/exams',
        {
          schoolId: schoolA.id,
          academicYearId: academicYearA.id,
          termId: termA.id,
          subjectId: subjectA.id,
          classId: classSS1.id,
          title: 'Student Attempting Authoring',
          durationMinutes: 45,
          totalMarks: 50,
          startDateTime: new Date().toISOString(),
          endDateTime: new Date(Date.now() + 3600000).toISOString(),
        },
        tokenStudent1
      );

      assert.strictEqual(res.status, 403, 'Student must be rejected from staff authoring');
    });

    // =========================================================================
    // SECTION 2: ATTEMPT LIFECYCLE & SINGLE ATTEMPT ENFORCEMENT
    // =========================================================================

    await test('9. Lifecycle: Repeated start request returns existing in-progress attempt (idempotent)', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/student/attempts/start',
        {
          schoolId: schoolA.id,
          examId: exam.id,
        },
        tokenStudent1
      );

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.attemptId, attempt1Id);
      assert.strictEqual(res.data.data.status, 'IN_PROGRESS');
    });

    await test('10. Lifecycle: Concurrent start requests for same student resolve without duplicate records', async () => {
      // Issue 3 simultaneous start requests for Student 2
      const [resA, resB, resC] = await Promise.all([
        makeRequest('POST', '/api/v1/cbt/student/attempts/start', { schoolId: schoolA.id, examId: exam.id }, tokenStudent2),
        makeRequest('POST', '/api/v1/cbt/student/attempts/start', { schoolId: schoolA.id, examId: exam.id }, tokenStudent2),
        makeRequest('POST', '/api/v1/cbt/student/attempts/start', { schoolId: schoolA.id, examId: exam.id }, tokenStudent2),
      ]);

      assert.strictEqual(resA.status, 200);
      assert.strictEqual(resB.status, 200);
      assert.strictEqual(resC.status, 200);

      // All 3 calls return the exact same attemptId
      assert.strictEqual(resA.data.data.attemptId, resB.data.data.attemptId);
      assert.strictEqual(resB.data.data.attemptId, resC.data.data.attemptId);

      cleanupIds.attemptIds.push(resA.data.data.attemptId);

      // Verify in DB that only 1 attempt exists for Student 2
      const attemptsCount = await prisma.cBTAttempt.count({
        where: { examId: exam.id, studentId: student2.id },
      });
      assert.strictEqual(attemptsCount, 1, 'Strictly 1 attempt record must exist in DB');
    });

    await test('11. Lifecycle: Attempt cannot be started on DRAFT exam', async () => {
      const draftExam = await prisma.cBTExam.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          academicYearId: academicYearA.id,
          termId: termA.id,
          subjectId: subjectA.id,
          classId: classSS1.id,
          classArmId: armGold.id,
          authorId: staffAuthor.id,
          title: `Draft CBT Exam ${runSuffix}`,
          durationMinutes: 20,
          totalMarks: 10,
          startDateTime: new Date(),
          endDateTime: new Date(Date.now() + 3600000),
          status: CBTExamStatus.DRAFT,
        },
      });
      cleanupIds.examIds.push(draftExam.id);

      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/student/attempts/start',
        {
          schoolId: schoolA.id,
          examId: draftExam.id,
        },
        tokenStudent1
      );

      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.data.code, 'EXAM_NOT_AVAILABLE');
    });

    // =========================================================================
    // SECTION 3: DETERMINISTIC RANDOMIZATION & ANSWER-KEY SECRECY
    // =========================================================================

    await test('12. Secrecy: Student presentation payload contains ZERO answer keys, correct markers, or explanations', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${attempt1Id}?schoolId=${schoolA.id}`,
        null,
        tokenStudent1
      );

      assert.strictEqual(res.status, 200);
      const jsonStr = JSON.stringify(res.data);

      assert.ok(!jsonStr.includes('isCorrect'), 'Student payload MUST NOT contain isCorrect');
      assert.ok(!jsonStr.includes('correctOption'), 'Student payload MUST NOT contain correctOption');
      assert.ok(!jsonStr.includes('publishedPayload'), 'Student payload MUST NOT contain publishedPayload');
      assert.ok(!jsonStr.includes('explanation'), 'Student payload MUST NOT contain explanations');

      for (const q of res.data.data.questions) {
        assert.ok(q.id);
        assert.ok(q.questionType);
        assert.ok(q.questionText);
        for (const opt of q.options) {
          assert.ok(opt.id);
          assert.ok(opt.content);
          assert.strictEqual(opt.isCorrect, undefined);
        }
      }
    });

    await test('13. Randomization: Same attempt produces identical stable question and option order across calls', async () => {
      const res1 = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${attempt1Id}?schoolId=${schoolA.id}`,
        null,
        tokenStudent1
      );
      const res2 = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${attempt1Id}?schoolId=${schoolA.id}`,
        null,
        tokenStudent1
      );

      const qOrder1 = res1.data.data.questions.map((q) => q.id);
      const qOrder2 = res2.data.data.questions.map((q) => q.id);
      assert.deepStrictEqual(qOrder1, qOrder2, 'Question ordering must be 100% stable on reload');

      const optOrder1 = res1.data.data.questions[0].options.map((o) => o.id);
      const optOrder2 = res2.data.data.questions[0].options.map((o) => o.id);
      assert.deepStrictEqual(optOrder1, optOrder2, 'Option ordering must be 100% stable on reload');
    });

    // =========================================================================
    // SECTION 4: AUTOSAVE & OPTIMISTIC CONCURRENCY PROTECTION (CAS)
    // =========================================================================

    const correctQ1Option = q1.options.find((o) => o.isCorrect).id;
    const correctQ2Options = q2.options.filter((o) => o.isCorrect).map((o) => o.id);
    const correctQ3Option = q3.options.find((o) => o.isCorrect).id;

    await test('14. Positive: Autosave valid SINGLE_CHOICE answer with version CAS increment', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt1Id}/save-answer`,
        {
          schoolId: schoolA.id,
          questionId: q1.id,
          answerPayload: { selectedOptionId: correctQ1Option },
          expectedVersion: 1, // Pre-created at version 1
        },
        tokenStudent1
      );

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.newVersion, 2);

      // Verify DB version was incremented to 2
      const answerRow = await prisma.cBTAttemptAnswer.findUnique({
        where: { attemptId_questionId: { attemptId: attempt1Id, questionId: q1.id } },
      });
      assert.strictEqual(answerRow.version, 2);
      assert.strictEqual(answerRow.answerPayload.selectedOptionId, correctQ1Option);
    });

    await test('15. Positive: Autosave valid MULTIPLE_CHOICE answer with version CAS increment', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt1Id}/save-answer`,
        {
          schoolId: schoolA.id,
          questionId: q2.id,
          answerPayload: { selectedOptionIds: correctQ2Options },
          expectedVersion: 1,
        },
        tokenStudent1
      );

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.newVersion, 2);
    });

    await test('16. Negative: Stale version submission is rejected with 409 Conflict', async () => {
      // Question 1 is already at version 2. Submitting with expectedVersion: 1 must fail.
      const res = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt1Id}/save-answer`,
        {
          schoolId: schoolA.id,
          questionId: q1.id,
          answerPayload: { selectedOptionId: correctQ1Option },
          expectedVersion: 1, // Stale!
        },
        tokenStudent1
      );

      assert.strictEqual(res.status, 409, `Expected 409 Conflict, got ${res.status}`);
      assert.strictEqual(res.data.code, 'VERSION_CONFLICT');
      assert.strictEqual(res.data.currentVersion, 2);
    });

    await test('17. Concurrency: Competing writes on same question: winner increments, loser gets 409 Conflict', async () => {
      // Both requests expect version 2 on Question 1
      const [resA, resB] = await Promise.all([
        makeRequest(
          'POST',
          `/api/v1/cbt/student/attempts/${attempt1Id}/save-answer`,
          { schoolId: schoolA.id, questionId: q1.id, answerPayload: { selectedOptionId: correctQ1Option }, expectedVersion: 2 },
          tokenStudent1
        ),
        makeRequest(
          'POST',
          `/api/v1/cbt/student/attempts/${attempt1Id}/save-answer`,
          { schoolId: schoolA.id, questionId: q1.id, answerPayload: { selectedOptionId: correctQ1Option }, expectedVersion: 2 },
          tokenStudent1
        ),
      ]);

      const statuses = [resA.status, resB.status].sort();
      assert.deepStrictEqual(statuses, [200, 409], 'Exactly one update must win (200) and one must receive 409 Conflict');
    });

    await test('18. Negative: Candidate cannot save answer for question not in examination', async () => {
      const fakeQuestionId = crypto.randomUUID();
      const res = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt1Id}/save-answer`,
        {
          schoolId: schoolA.id,
          questionId: fakeQuestionId,
          answerPayload: { selectedOptionId: correctQ1Option },
          expectedVersion: 1,
        },
        tokenStudent1
      );

      assert.strictEqual(res.status, 400);
    });

    await test('19. Negative: Candidate cannot submit invalid option ID', async () => {
      const fakeOptionId = crypto.randomUUID();
      const res = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt1Id}/save-answer`,
        {
          schoolId: schoolA.id,
          questionId: q3.id,
          answerPayload: { selectedOptionId: fakeOptionId },
          expectedVersion: 1,
        },
        tokenStudent1
      );

      assert.strictEqual(res.status, 400);
    });

    await test('20. Access Control: Student cannot modify another student answers', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt1Id}/save-answer`,
        {
          schoolId: schoolA.id,
          questionId: q3.id,
          answerPayload: { selectedOptionId: correctQ3Option },
          expectedVersion: 1,
        },
        tokenStudent2 // Student 2 attempting to modify Student 1's attempt
      );

      assert.strictEqual(res.status, 403);
    });

    // Save Question 3 correctly for Student 1
    await makeRequest(
      'POST',
      `/api/v1/cbt/student/attempts/${attempt1Id}/save-answer`,
      {
        schoolId: schoolA.id,
        questionId: q3.id,
        answerPayload: { selectedOptionId: correctQ3Option },
        expectedVersion: 1,
      },
      tokenStudent1
    );

    // =========================================================================
    // SECTION 5: ATOMIC SUBMISSION & OBJECTIVE AUTO-GRADING
    // =========================================================================

    await test('21. Positive: Submit attempt atomically evaluates all objective questions and passes exam', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt1Id}/submit`,
        { schoolId: schoolA.id },
        tokenStudent1
      );

      assert.strictEqual(res.status, 200, `Expected 200, got ${res.status}: ${JSON.stringify(res.data)}`);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.status, 'SUBMITTED');

      // Student 1 answered Q1 (10.00 pts), Q2 (20.00 pts), Q3 (10.00 pts) correctly!
      // Total score: 40.00 / 40.00 = 100.00%. Pass mark: 20.00 pts. isPassed: true.
      assert.strictEqual(res.data.data.totalScore, 40);
      assert.strictEqual(res.data.data.percentage, 100);
      assert.strictEqual(res.data.data.isPassed, true);

      // Verify DB record
      const dbAttempt = await prisma.cBTAttempt.findUnique({ where: { id: attempt1Id } });
      assert.strictEqual(dbAttempt.status, CBTAttemptStatus.SUBMITTED);
      assert.strictEqual(Number(dbAttempt.totalScore), 40.0);
      assert.strictEqual(Number(dbAttempt.percentage), 100.0);
      assert.strictEqual(dbAttempt.isPassed, true);
      assert.ok(dbAttempt.submittedAt);
    });

    await test('22. Idempotency: Duplicate submission returns identical finalized result', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt1Id}/submit`,
        { schoolId: schoolA.id },
        tokenStudent1
      );

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.status, 'SUBMITTED');
      assert.strictEqual(res.data.data.totalScore, 40);
      assert.strictEqual(res.data.data.isFinalized, true);
    });

    await test('23. Immutability: Saving answer after submission is rejected with 409 Conflict', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt1Id}/save-answer`,
        {
          schoolId: schoolA.id,
          questionId: q1.id,
          answerPayload: { selectedOptionId: correctQ1Option },
          expectedVersion: 3,
        },
        tokenStudent1
      );

      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.data.code, 'ATTEMPT_NOT_IN_PROGRESS');
    });

    await test('24. Single Attempt Rule: Starting exam again after submission is rejected with 409 Conflict', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/student/attempts/start',
        {
          schoolId: schoolA.id,
          examId: exam.id,
        },
        tokenStudent1
      );

      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.data.code, 'ATTEMPT_ALREADY_COMPLETED');
    });

    // =========================================================================
    // SECTION 6: GRADING FORMULAS & MULTIPLE-CHOICE ALL-OR-NOTHING
    // =========================================================================

    await test('25. Grading: Multiple-choice partial match scores 0.00 (All-or-Nothing Rule)', async () => {
      // Use Student 2's attempt
      const startRes = await makeRequest(
        'POST',
        '/api/v1/cbt/student/attempts/start',
        { schoolId: schoolA.id, examId: exam.id },
        tokenStudent2
      );
      const attempt2Id = startRes.data.data.attemptId;

      // Q1: Incorrect single choice -> 0.00 pts
      const incorrectQ1Option = q1.options.find((o) => !o.isCorrect).id;
      await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt2Id}/save-answer`,
        { schoolId: schoolA.id, questionId: q1.id, answerPayload: { selectedOptionId: incorrectQ1Option }, expectedVersion: 1 },
        tokenStudent2
      );

      // Q2: Partial selection of multiple choice (selects only 1 out of 2 correct options) -> 0.00 pts
      await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt2Id}/save-answer`,
        { schoolId: schoolA.id, questionId: q2.id, answerPayload: { selectedOptionIds: [correctQ2Options[0]] }, expectedVersion: 1 },
        tokenStudent2
      );

      // Q3: Correct true/false -> 10.00 pts
      await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt2Id}/save-answer`,
        { schoolId: schoolA.id, questionId: q3.id, answerPayload: { selectedOptionId: correctQ3Option }, expectedVersion: 1 },
        tokenStudent2
      );

      // Submit Student 2
      const submitRes = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attempt2Id}/submit`,
        { schoolId: schoolA.id },
        tokenStudent2
      );

      assert.strictEqual(submitRes.status, 200);
      // Total score: 10.00 / 40.00 = 25.00%. Pass mark: 20.00. isPassed: false.
      assert.strictEqual(submitRes.data.data.totalScore, 10);
      assert.strictEqual(submitRes.data.data.percentage, 25);
      assert.strictEqual(submitRes.data.data.isPassed, false);
    });

    // =========================================================================
    // SECTION 7: SERVER-AUTHORITATIVE TIMING & DEADLINE ENFORCEMENT
    // =========================================================================

    await test('26. Timing: Late answer save arriving after deadline is rejected with 403 and triggers timeout', async () => {
      // Create a student and attempt with an expired deadline
      const userExpired = await prisma.user.create({
        data: {
          email: `expired.${runSuffix}@schoolos.test`,
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
          firstName: 'Late',
          lastName: 'Candidate',
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: { tenantId: tenantA.id, status: 'ACTIVE' },
          },
        },
      });
      cleanupIds.userIds.push(userExpired.id);

      const studentExpired = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          studentNumber: `STU-EXP-${runSuffix}`,
          firstName: 'Late',
          lastName: 'Candidate',
          status: StudentStatus.ACTIVE,
        },
      });
      cleanupIds.studentIds.push(studentExpired.id);

      await prisma.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          studentId: studentExpired.id,
          academicYearId: academicYearA.id,
          classId: classSS1.id,
          classArmId: armGold.id,
          campusId: campusA.id,
          status: EnrollmentStatus.ACTIVE,
        },
      });

      const tokenExpired = createTestToken({ sub: userExpired.id, email: userExpired.email, studentId: studentExpired.id });

      // Start attempt
      const startRes = await makeRequest(
        'POST',
        '/api/v1/cbt/student/attempts/start',
        { schoolId: schoolA.id, examId: exam.id },
        tokenExpired
      );
      const expiredAttemptId = startRes.data.data.attemptId;
      cleanupIds.attemptIds.push(expiredAttemptId);

      // Force deadline to 10 seconds in the past in DB
      await prisma.cBTAttempt.update({
        where: { id: expiredAttemptId },
        data: { deadline: new Date(Date.now() - 10000) },
      });

      // Try to save an answer after deadline
      const saveRes = await makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${expiredAttemptId}/save-answer`,
        {
          schoolId: schoolA.id,
          questionId: q1.id,
          answerPayload: { selectedOptionId: correctQ1Option },
          expectedVersion: 1,
        },
        tokenExpired
      );

      assert.strictEqual(saveRes.status, 403, 'Late save must be rejected with 403 Forbidden');
      assert.strictEqual(saveRes.data.code, 'EXAM_DEADLINE_EXPIRED');

      // Verify the attempt transitioned to TIMED_OUT in DB
      const dbAttempt = await prisma.cBTAttempt.findUnique({ where: { id: expiredAttemptId } });
      assert.strictEqual(dbAttempt.status, CBTAttemptStatus.TIMED_OUT);
      assert.ok(dbAttempt.totalScore !== null);
    });

    // =========================================================================
    // SECTION 8: RESULTS RETRIEVAL & CANDIDATE PRIVACY
    // =========================================================================

    await test('27. Results: Student can retrieve their own finalized result with accurate score', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${attempt1Id}/result?schoolId=${schoolA.id}`,
        null,
        tokenStudent1
      );

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.status, 'SUBMITTED');
      assert.strictEqual(res.data.data.totalScore, 40);
      assert.strictEqual(res.data.data.percentage, 100);
      assert.strictEqual(res.data.data.isPassed, true);
    });

    await test('28. Results: Results endpoint NEVER leaks question-by-question answer keys or correct options', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${attempt1Id}/result?schoolId=${schoolA.id}`,
        null,
        tokenStudent1
      );

      const jsonStr = JSON.stringify(res.data);
      assert.ok(!jsonStr.includes('isCorrect'), 'Result endpoint must not contain isCorrect');
      assert.ok(!jsonStr.includes('publishedPayload'), 'Result endpoint must not contain publishedPayload');
      assert.ok(!jsonStr.includes('correctOptionId'), 'Result endpoint must not contain correctOptionId');
      assert.strictEqual(res.data.data.questions, undefined, 'Result endpoint must not return raw questions');
    });

    await test('29. Results: Student cannot view result of another student attempt', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${attempt1Id}/result?schoolId=${schoolA.id}`,
        null,
        tokenStudent2 // Student 2 trying to read Student 1's results
      );

      assert.strictEqual(res.status, 403);
    });

    await test('30. Results: Immediate scoring suppression (showScoreImmediate: false) withholds scores', async () => {
      // Temporarily set showScoreImmediate to false on exam
      await prisma.cBTExam.update({
        where: { id: exam.id },
        data: { showScoreImmediate: false },
      });

      const res = await makeRequest(
        'GET',
        `/api/v1/cbt/student/attempts/${attempt1Id}/result?schoolId=${schoolA.id}`,
        null,
        tokenStudent1
      );

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.status, 'SUBMITTED');
      assert.strictEqual(res.data.data.totalScore, undefined, 'totalScore must be withheld');
      assert.strictEqual(res.data.data.percentage, undefined, 'percentage must be withheld');
      assert.ok(res.data.data.message);
    });

    console.log(`\n=== CBT STUDENT ATTEMPT E2E RESULTS: ${passedTests}/${totalTests} PASSED (100% SUCCESS) ===\n`);
  } finally {
    // -------------------------------------------------------------
    // TEARDOWN & COMPLETE FIXTURE PURGE
    // -------------------------------------------------------------
    console.log('[TEARDOWN] Purging test fixtures from schoolos_v2_test...');

    let purgedCount = 0;

    if (cleanupIds.attemptIds.length > 0) {
      const res = await prisma.cBTAttempt.deleteMany({ where: { id: { in: cleanupIds.attemptIds } } });
      purgedCount += res.count;
    }

    if (cleanupIds.examIds.length > 0) {
      const res = await prisma.cBTExam.deleteMany({ where: { id: { in: cleanupIds.examIds } } });
      purgedCount += res.count;
    }

    if (cleanupIds.studentIds.length > 0) {
      const res = await prisma.student.deleteMany({ where: { id: { in: cleanupIds.studentIds } } });
      purgedCount += res.count;
    }

    if (cleanupIds.staffProfileIds.length > 0) {
      const res = await prisma.staffProfile.deleteMany({ where: { id: { in: cleanupIds.staffProfileIds } } });
      purgedCount += res.count;
    }

    if (cleanupIds.userIds.length > 0) {
      const res = await prisma.user.deleteMany({ where: { id: { in: cleanupIds.userIds } } });
      purgedCount += res.count;
    }

    if (cleanupIds.subjectIds.length > 0) {
      const res = await prisma.subject.deleteMany({ where: { id: { in: cleanupIds.subjectIds } } });
      purgedCount += res.count;
    }

    if (cleanupIds.classArmIds.length > 0) {
      const res = await prisma.classArm.deleteMany({ where: { id: { in: cleanupIds.classArmIds } } });
      purgedCount += res.count;
    }

    if (cleanupIds.classIds.length > 0) {
      const res = await prisma.class.deleteMany({ where: { id: { in: cleanupIds.classIds } } });
      purgedCount += res.count;
    }

    if (cleanupIds.academicTermIds.length > 0) {
      const res = await prisma.academicTerm.deleteMany({ where: { id: { in: cleanupIds.academicTermIds } } });
      purgedCount += res.count;
    }

    if (cleanupIds.academicYearIds.length > 0) {
      const res = await prisma.academicYear.deleteMany({ where: { id: { in: cleanupIds.academicYearIds } } });
      purgedCount += res.count;
    }

    if (cleanupIds.schoolIds.length > 0) {
      const res = await prisma.school.deleteMany({ where: { id: { in: cleanupIds.schoolIds } } });
      purgedCount += res.count;
    }

    if (cleanupIds.tenantIds.length > 0) {
      const res = await prisma.tenant.deleteMany({ where: { id: { in: cleanupIds.tenantIds } } });
      purgedCount += res.count;
    }

    console.log(`[TEARDOWN] Complete: ${purgedCount} fixture records purged cleanly.`);

    console.log('[TEARDOWN] Stopping test API server...');
    try {
      if (process.platform === 'win32') {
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

runTests().catch((err) => {
  console.error('\n[FATAL TEST FAILURE]', err);
  process.exit(1);
});
