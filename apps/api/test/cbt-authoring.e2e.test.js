/**
 * SchoolOS v2 — Step 5F Stage 2
 * CBT Examination Authoring, Validation, Publication & Answer-Key Secrecy E2E Test Suite
 *
 * Reuses running API process on port 3005 or test port.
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
  CBTQuestionType,
  AssignmentRole,
  AssignmentStatus,
  EnrollmentStatus,
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
  StudentStatus,
  StaffType,
  StaffStatus,
  Gender,
  PlatformRole,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3019;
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

let total = 0;
let passed = 0;

async function test(name, fn) {
  total++;
  try {
    await fn();
    console.log(`  ✓ [${total}] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ [${total}] ${name}`);
    console.error('    Error:', err.message);
    throw err;
  }
}

async function runTests() {
  console.log('=== STARTING CBT EXAM AUTHORING & PUBLISHING E2E TESTS (STEP 5F STAGE 2) ===\n');

  // Safety check: verify database identity
  const [dbCheck] = await prisma.$queryRawUnsafe('SELECT current_database() as db_name');
  if (dbCheck.db_name !== 'schoolos_v2_test') {
    throw new Error(`CRITICAL GUARDRAIL: Expected target database schoolos_v2_test, found: ${dbCheck.db_name}`);
  }
  console.log(`[SAFETY CHECK] Verified live test database: ${dbCheck.db_name}\n`);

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
      DIRECT_URL: TEST_DB_URL,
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

    const start = Date.now();
    while (Date.now() - start < 45000) {
      const status = await queryApiDatabaseIdentity();
      if (status.ok) {
        if (status.database !== 'schoolos_v2_test') {
          serverProcess.kill('SIGTERM');
          throw new Error(`FATAL: Test API server is connected to '${status.database}', NOT 'schoolos_v2_test'!`);
        }
        console.log(`[SETUP] Server is live and healthy on port ${TEST_PORT} (verified database: ${status.database}).\n`);
        return;
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    throw new Error('Test server failed to start within 45 seconds.');
  }

  function stopTestServer() {
    if (serverProcess) {
      console.log('[TEARDOWN] Stopping test API server...');
      serverProcess.kill();
      serverProcess = null;
    }
  }

  await startTestServer();

  const tracked = {
    tenantIds: [],
    schoolIds: [],
    campusIds: [],
    academicYearIds: [],
    termIds: [],
    classIds: [],
    classArmIds: [],
    subjectIds: [],
    userIds: [],
    staffProfileIds: [],
    roleIds: [],
    membershipIds: [],
    assignmentIds: [],
    assessmentTypeIds: [],
    componentIds: [],
    examIds: [],
  };

  try {
    // -----------------------------------------------------------------
    // FIXTURE SETUP
    // -----------------------------------------------------------------
    const timestamp = Date.now();

    // 1. Primary Tenant & School
    const tenantA = await prisma.tenant.create({
      data: {
        name: `CBT Tenant A ${timestamp}`,
        slug: `cbt-tenant-a-${timestamp}`,
        status: TenantStatus.ACTIVE,
      },
    });
    tracked.tenantIds.push(tenantA.id);

    const schoolA = await prisma.school.create({
      data: {
        tenantId: tenantA.id,
        name: `CBT School A ${timestamp}`,
        code: `SCH-A-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.schoolIds.push(schoolA.id);

    const campusA = await prisma.campus.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: 'Main Campus',
        code: `CAMP-A-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.campusIds.push(campusA.id);

    // 2. Tenant B & School B (For Isolation Tests)
    const tenantB = await prisma.tenant.create({
      data: {
        name: `CBT Tenant B ${timestamp}`,
        slug: `cbt-tenant-b-${timestamp}`,
        status: TenantStatus.ACTIVE,
      },
    });
    tracked.tenantIds.push(tenantB.id);

    const schoolB = await prisma.school.create({
      data: {
        tenantId: tenantB.id,
        name: `CBT School B ${timestamp}`,
        code: `SCH-B-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.schoolIds.push(schoolB.id);

    // 3. Academic Structure
    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: `2026-2027 Year ${timestamp}`,
        code: `AY-${timestamp}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.academicYearIds.push(academicYear.id);

    const academicTerm = await prisma.academicTerm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        name: 'First Term',
        code: `TERM-1-${timestamp}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        isCurrent: true,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.termIds.push(academicTerm.id);

    const testClass = await prisma.class.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: 'SS 2',
        code: `SS2-${timestamp}`,
        displayOrder: 11,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(testClass.id);

    const testClassArm = await prisma.classArm.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        classId: testClass.id,
        campusId: campusA.id,
        name: 'SS 2 Diamond',
        code: `SS2D-${timestamp}`,
        capacity: 35,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(testClassArm.id);

    const subject = await prisma.subject.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: 'Mathematics',
        normalizedName: `MATH_${timestamp}`,
        code: `MTH_${timestamp}`,
        normalizedCode: `MTH_${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(subject.id);

    // 4. Assessment Component
    const assessmentType = await prisma.assessmentType.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: 'Mid-Term Test',
        code: `MT_${timestamp}`,
      },
    });
    tracked.assessmentTypeIds.push(assessmentType.id);

    const assessmentComponent = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        assessmentTypeId: assessmentType.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        classId: testClass.id,
        classArmId: testClassArm.id,
        subjectId: subject.id,
        title: 'Mid-Term Examination Component',
        weight: 20.00,
        maxScore: 20.00,
        sequenceOrder: 1,
      },
    });
    tracked.componentIds.push(assessmentComponent.id);

    // 5. Roles
    const schoolAdminRole = await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } }) ||
      await prisma.role.create({
        data: {
          code: 'SCHOOL_ADMIN',
          name: 'School Administrator',
          description: 'Full school administration',
          isSystem: true,
        },
      });

    // 6. Users: Admin, Primary Teacher, Unauthorized Teacher, Tenant B User
    // User 1: School Admin
    const adminUser = await prisma.user.create({
      data: {
        email: `admin-${timestamp}@schoola.com`,
        phone: `+234801${String(timestamp).slice(-7)}`,
        passwordHash: 'hash',
        firstName: 'Admin',
        lastName: 'User',
        isActive: true,
        platformRole: 'USER',
      },
    });
    tracked.userIds.push(adminUser.id);

    const adminMembership = await prisma.tenantMembership.create({
      data: {
        tenantId: tenantA.id,
        userId: adminUser.id,
        status: 'ACTIVE',
        roleAssignments: {
          create: [{ roleId: schoolAdminRole.id }],
        },
      },
    });
    tracked.membershipIds.push(adminMembership.id);

    const adminStaff = await prisma.staffProfile.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        userId: adminUser.id,
        primaryCampusId: campusA.id,
        staffNumber: `SN-ADM-${timestamp}`,
        firstName: 'Admin',
        lastName: 'Staff',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1985-01-01'),
        joiningDate: new Date('2020-01-01'),
        email: `admin.staff.${timestamp}@schoola.com`,
        staffType: StaffType.ADMINISTRATIVE,
        status: StaffStatus.ACTIVE,
      },
    });
    tracked.staffProfileIds.push(adminStaff.id);

    await prisma.userSchoolAccess.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        userId: adminUser.id,
        campusId: campusA.id,
        status: 'ACTIVE',
      },
    });

    // User 2: Primary Teacher (Authorized)
    const primaryTeacherUser = await prisma.user.create({
      data: {
        email: `primary-${timestamp}@schoola.com`,
        phone: `+234802${String(timestamp).slice(-7)}`,
        passwordHash: 'hash',
        firstName: 'Primary',
        lastName: 'Teacher',
        isActive: true,
        platformRole: 'USER',
      },
    });
    tracked.userIds.push(primaryTeacherUser.id);

    const primaryMembership = await prisma.tenantMembership.create({
      data: {
        tenantId: tenantA.id,
        userId: primaryTeacherUser.id,
        status: 'ACTIVE',
      },
    });
    tracked.membershipIds.push(primaryMembership.id);

    const primaryStaff = await prisma.staffProfile.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        userId: primaryTeacherUser.id,
        primaryCampusId: campusA.id,
        staffNumber: `SN-PRI-${timestamp}`,
        firstName: 'Primary',
        lastName: 'Teacher',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1990-01-01'),
        joiningDate: new Date('2022-09-01'),
        email: `primary.staff.${timestamp}@schoola.com`,
        staffType: StaffType.TEACHING,
        status: StaffStatus.ACTIVE,
      },
    });
    tracked.staffProfileIds.push(primaryStaff.id);

    const primaryAssignment = await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        staffProfileId: primaryStaff.id,
        academicYearId: academicYear.id,
        subjectId: subject.id,
        classId: testClass.id,
        classArmId: testClassArm.id,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });
    tracked.assignmentIds.push(primaryAssignment.id);

    // User 3: Unauthorized Teacher (No assignment for this subject/class)
    const unauthTeacherUser = await prisma.user.create({
      data: {
        email: `unauth-${timestamp}@schoola.com`,
        phone: `+234803${String(timestamp).slice(-7)}`,
        passwordHash: 'hash',
        firstName: 'Unauth',
        lastName: 'Teacher',
        isActive: true,
        platformRole: 'USER',
      },
    });
    tracked.userIds.push(unauthTeacherUser.id);

    const unauthMembership = await prisma.tenantMembership.create({
      data: {
        tenantId: tenantA.id,
        userId: unauthTeacherUser.id,
        status: 'ACTIVE',
      },
    });
    tracked.membershipIds.push(unauthMembership.id);

    const unauthStaff = await prisma.staffProfile.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        userId: unauthTeacherUser.id,
        primaryCampusId: campusA.id,
        staffNumber: `SN-UNA-${timestamp}`,
        firstName: 'Unauth',
        lastName: 'Teacher',
        gender: Gender.MALE,
        dateOfBirth: new Date('1992-01-01'),
        joiningDate: new Date('2023-01-01'),
        email: `unauth.staff.${timestamp}@schoola.com`,
        staffType: StaffType.TEACHING,
        status: StaffStatus.ACTIVE,
      },
    });
    tracked.staffProfileIds.push(unauthStaff.id);

    // User 4: Tenant B User (Cross-tenant attacker)
    const tenantBUser = await prisma.user.create({
      data: {
        email: `attacker-${timestamp}@schoolb.com`,
        phone: `+234804${String(timestamp).slice(-7)}`,
        passwordHash: 'hash',
        firstName: 'Attacker',
        lastName: 'TenantB',
        isActive: true,
        platformRole: 'USER',
      },
    });
    tracked.userIds.push(tenantBUser.id);

    const tenantBMembership = await prisma.tenantMembership.create({
      data: {
        tenantId: tenantB.id,
        userId: tenantBUser.id,
        status: 'ACTIVE',
      },
    });
    tracked.membershipIds.push(tenantBMembership.id);

    // User 5: Student User (Non-staff in School A)
    const studentUser = await prisma.user.create({
      data: {
        email: `student-${timestamp}@schoola.com`,
        phone: `+234805${String(timestamp).slice(-7)}`,
        passwordHash: 'hash',
        firstName: 'Student',
        lastName: 'One',
        isActive: true,
        platformRole: 'USER',
      },
    });
    tracked.userIds.push(studentUser.id);

    const studentMembership = await prisma.tenantMembership.create({
      data: {
        tenantId: tenantA.id,
        userId: studentUser.id,
        status: 'ACTIVE',
      },
    });
    tracked.membershipIds.push(studentMembership.id);

    // User 6: Super Admin User
    const superAdminUser = await prisma.user.create({
      data: {
        email: `superadmin-${timestamp}@platform.com`,
        phone: `+234806${String(timestamp).slice(-7)}`,
        passwordHash: 'hash',
        firstName: 'Super',
        lastName: 'Admin',
        isActive: true,
        platformRole: PlatformRole.SUPER_ADMIN,
      },
    });
    tracked.userIds.push(superAdminUser.id);

    // JWT Tokens
    const adminToken = createTestToken({ sub: adminUser.id, email: adminUser.email });
    const primaryTeacherToken = createTestToken({ sub: primaryTeacherUser.id, email: primaryTeacherUser.email });
    const unauthTeacherToken = createTestToken({ sub: unauthTeacherUser.id, email: unauthTeacherUser.email });
    const tenantBToken = createTestToken({ sub: tenantBUser.id, email: tenantBUser.email });
    const studentToken = createTestToken({ sub: studentUser.id, email: studentUser.email });
    const superAdminToken = createTestToken({ sub: superAdminUser.id, email: superAdminUser.email });

    console.log('[SETUP] All test fixtures and JWT tokens initialized successfully.\n');

    let createdExamId = null;

    // -----------------------------------------------------------------
    // TEST GROUP 1: EXAM CREATION & AUTHORIZATION GATES
    // -----------------------------------------------------------------
    await test('1. Positive: Primary teacher can create valid CBT draft exam', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/exams',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          subjectId: subject.id,
          classId: testClass.id,
          classArmId: testClassArm.id,
          assessmentComponentId: assessmentComponent.id,
          title: 'SS 2 Mathematics Mid-Term CBT Exam',
          instructions: 'Answer all 3 objective questions within 30 minutes.',
          durationMinutes: 30,
          totalMarks: 20.00,
          passMarks: 10.00,
          startDateTime: new Date('2026-11-01T08:00:00Z').toISOString(),
          endDateTime: new Date('2026-11-01T16:00:00Z').toISOString(),
          randomizeQuestions: true,
          randomizeOptions: true,
          allowReview: true,
          showScoreImmediate: false,
        },
        primaryTeacherToken
      );

      assert.strictEqual(res.status, 201, `Expected 201 Created, got ${res.status}: ${JSON.stringify(res.data)}`);
      assert.strictEqual(res.data.success, true);
      assert.ok(res.data.data.id);
      assert.strictEqual(res.data.data.status, 'DRAFT');
      assert.strictEqual(res.data.data.authorId, primaryStaff.id);
      assert.strictEqual(Number(res.data.data.totalMarks), 20.00);

      createdExamId = res.data.data.id;
      tracked.examIds.push(createdExamId);
    });

    await test('2. Negative: Unauthorized teacher rejected with 403 Forbidden', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/exams',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          subjectId: subject.id,
          classId: testClass.id,
          classArmId: testClassArm.id,
          title: 'Unauthorized Teacher Exam',
          durationMinutes: 30,
          totalMarks: 20.00,
          startDateTime: new Date('2026-11-01T08:00:00Z').toISOString(),
          endDateTime: new Date('2026-11-01T16:00:00Z').toISOString(),
        },
        unauthTeacherToken
      );

      assert.strictEqual(res.status, 403, `Expected 403 Forbidden, got ${res.status}`);
      assert.strictEqual(res.data.code, 'PRIMARY_TEACHER_ASSIGNMENT_REQUIRED');
    });

    await test('3. Negative: Tenant B user cannot create exam in School A (Multi-Tenant Isolation)', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/exams',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          subjectId: subject.id,
          classId: testClass.id,
          title: 'Cross-Tenant Attempt',
          durationMinutes: 30,
          totalMarks: 20.00,
          startDateTime: new Date('2026-11-01T08:00:00Z').toISOString(),
          endDateTime: new Date('2026-11-01T16:00:00Z').toISOString(),
        },
        tenantBToken
      );

      assert.strictEqual(res.status, 403, `Expected 403 Forbidden on cross-tenant access, got ${res.status}`);
    });

    await test('4. Negative: Inverted time window (start >= end) rejected with 400 Bad Request', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/exams',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          subjectId: subject.id,
          classId: testClass.id,
          classArmId: testClassArm.id,
          title: 'Invalid Window Exam',
          durationMinutes: 30,
          totalMarks: 20.00,
          startDateTime: new Date('2026-11-01T16:00:00Z').toISOString(),
          endDateTime: new Date('2026-11-01T08:00:00Z').toISOString(),
        },
        primaryTeacherToken
      );

      assert.strictEqual(res.status, 400, `Expected 400 Bad Request, got ${res.status}`);
    });

    await test('5. Negative: Invalid marks (passMarks > totalMarks or totalMarks <= 0) rejected with 400 Bad Request', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/cbt/exams',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          subjectId: subject.id,
          classId: testClass.id,
          classArmId: testClassArm.id,
          title: 'Invalid Marks Exam',
          durationMinutes: 30,
          totalMarks: 20.00,
          passMarks: 25.00, // Exceeds totalMarks
          startDateTime: new Date('2026-11-01T08:00:00Z').toISOString(),
          endDateTime: new Date('2026-11-01T16:00:00Z').toISOString(),
        },
        primaryTeacherToken
      );

      assert.strictEqual(res.status, 400, `Expected 400 Bad Request, got ${res.status}`);
    });

    // -----------------------------------------------------------------
    // TEST GROUP 2: QUESTION SYNC & OBJECTIVE-ONLY BOUNDARY
    // -----------------------------------------------------------------
    await test('6. Negative: Subjective question rejected with 400 Bad Request (Check A Enforced)', async () => {
      const res = await makeRequest(
        'PUT',
        `/api/v1/cbt/exams/${createdExamId}/questions`,
        {
          schoolId: schoolA.id,
          questions: [
            {
              questionType: 'SUBJECTIVE',
              questionText: 'Write an essay on quadratic equations.',
              points: 5.00,
              orderIndex: 0,
              options: [
                { content: 'Option 1', isCorrect: false },
                { content: 'Option 2', isCorrect: true },
              ],
            },
          ],
        },
        primaryTeacherToken
      );

      assert.strictEqual(res.status, 400, `Expected 400 Bad Request on SUBJECTIVE question, got ${res.status}`);
      assert.strictEqual(res.data.code, 'SUBJECTIVE_NOT_SUPPORTED');
    });

    await test('7. Negative: Single-choice question with 0 or multiple correct options rejected with 400', async () => {
      // 0 correct options
      const resZero = await makeRequest(
        'PUT',
        `/api/v1/cbt/exams/${createdExamId}/questions`,
        {
          schoolId: schoolA.id,
          questions: [
            {
              questionType: 'SINGLE_CHOICE',
              questionText: 'What is 2 + 2?',
              points: 5.00,
              orderIndex: 0,
              options: [
                { content: '3', isCorrect: false },
                { content: '4', isCorrect: false },
              ],
            },
          ],
        },
        primaryTeacherToken
      );
      assert.strictEqual(resZero.status, 400, `Expected 400 on zero correct options, got ${resZero.status}`);

      // 2 correct options on SINGLE_CHOICE
      const resMulti = await makeRequest(
        'PUT',
        `/api/v1/cbt/exams/${createdExamId}/questions`,
        {
          schoolId: schoolA.id,
          questions: [
            {
              questionType: 'SINGLE_CHOICE',
              questionText: 'What is 2 + 2?',
              points: 5.00,
              orderIndex: 0,
              options: [
                { content: '3', isCorrect: true },
                { content: '4', isCorrect: true },
              ],
            },
          ],
        },
        primaryTeacherToken
      );
      assert.strictEqual(resMulti.status, 400, `Expected 400 on multiple correct options for SINGLE_CHOICE, got ${resMulti.status}`);
    });

    await test('8. Positive: Sync valid objective questions (SINGLE_CHOICE, MULTIPLE_CHOICE, TRUE_FALSE)', async () => {
      const res = await makeRequest(
        'PUT',
        `/api/v1/cbt/exams/${createdExamId}/questions`,
        {
          schoolId: schoolA.id,
          questions: [
            {
              questionType: 'SINGLE_CHOICE',
              questionText: 'Solve for x: 3x - 9 = 0',
              explanation: 'Add 9 to both sides to get 3x = 9, so x = 3.',
              points: 5.00,
              orderIndex: 0,
              options: [
                { content: 'x = 1', isCorrect: false, orderIndex: 0 },
                { content: 'x = 3', isCorrect: true, orderIndex: 1 },
                { content: 'x = 9', isCorrect: false, orderIndex: 2 },
              ],
            },
            {
              questionType: 'TRUE_FALSE',
              questionText: 'A prime number has exactly two distinct positive divisors.',
              explanation: 'By definition, a prime number has divisors 1 and itself.',
              points: 5.00,
              orderIndex: 1,
              options: [
                { content: 'True', isCorrect: true, orderIndex: 0 },
                { content: 'False', isCorrect: false, orderIndex: 1 },
              ],
            },
            {
              questionType: 'MULTIPLE_CHOICE',
              questionText: 'Which of the following numbers are even? (Select all that apply)',
              explanation: 'Numbers divisible by 2 with zero remainder are even.',
              points: 10.00,
              orderIndex: 2,
              options: [
                { content: '2', isCorrect: true, orderIndex: 0 },
                { content: '5', isCorrect: false, orderIndex: 1 },
                { content: '8', isCorrect: true, orderIndex: 2 },
                { content: '11', isCorrect: false, orderIndex: 3 },
              ],
            },
          ],
        },
        primaryTeacherToken
      );

      assert.strictEqual(res.status, 200, `Expected 200 OK, got ${res.status}: ${JSON.stringify(res.data)}`);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.questions.length, 3);
      // Total points: 5.00 + 5.00 + 10.00 = 20.00
    });

    // -----------------------------------------------------------------
    // TEST GROUP 3: PUBLICATION INTEGRITY & ANSWER-KEY SECRECY
    // -----------------------------------------------------------------
    await test('9. Negative: Publication rejected when question points sum does not equal totalMarks', async () => {
      // First update exam totalMarks to 25.00 (mismatches question points 20.00)
      await makeRequest(
        'PUT',
        `/api/v1/cbt/exams/${createdExamId}`,
        {
          schoolId: schoolA.id,
          totalMarks: 25.00,
        },
        primaryTeacherToken
      );

      const res = await makeRequest(
        'POST',
        `/api/v1/cbt/exams/${createdExamId}/publish`,
        { schoolId: schoolA.id },
        primaryTeacherToken
      );

      assert.strictEqual(res.status, 400, `Expected 400 on marks mismatch, got ${res.status}`);
      assert.strictEqual(res.data.code, 'MARKS_COMPONENT_MISMATCH');

      // Revert totalMarks back to 20.00
      await makeRequest(
        'PUT',
        `/api/v1/cbt/exams/${createdExamId}`,
        {
          schoolId: schoolA.id,
          totalMarks: 20.00,
        },
        primaryTeacherToken
      );
    });

    await test('10. Positive: Publish exam atomically and compile immutable snapshots', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/cbt/exams/${createdExamId}/publish`,
        { schoolId: schoolA.id },
        primaryTeacherToken
      );

      assert.strictEqual(res.status, 200, `Expected 200 OK on publication, got ${res.status}: ${JSON.stringify(res.data)}`);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.status, 'PUBLISHED');
      assert.ok(res.data.data.publishedPayload);
      assert.ok(res.data.data.presentationPayload);
    });

    await test('11. Security Gate: Verify presentationPayload is completely stripped of answer keys and correctness', async () => {
      const publishedExam = await prisma.cBTExam.findUnique({
        where: { id: createdExamId },
      });

      const presentation = publishedExam.presentationPayload;
      const authoritative = publishedExam.publishedPayload;

      assert.ok(presentation, 'presentationPayload must be populated');
      assert.ok(authoritative, 'publishedPayload must be populated');

      // 1. Authoritative snapshot MUST contain correct answers
      const authQ1 = authoritative.questions[0];
      assert.ok(authQ1.options[1].isCorrect === true, 'Authoritative snapshot must retain isCorrect flag');
      assert.ok(authQ1.explanation, 'Authoritative snapshot must retain explanation');

      // 2. Presentation snapshot MUST NOT contain isCorrect anywhere!
      presentation.questions.forEach((q, qIdx) => {
        assert.strictEqual(q.explanation, undefined, `Question #${qIdx + 1} presentation must not have explanation`);
        q.options.forEach((opt, optIdx) => {
          assert.strictEqual(opt.isCorrect, undefined, `Option #${optIdx + 1} presentation MUST NOT have isCorrect`);
        });
      });

      // JSON string search: assert string '"isCorrect"' does not appear anywhere in presentationPayload
      const presJsonString = JSON.stringify(presentation);
      assert.strictEqual(
        presJsonString.includes('isCorrect'),
        false,
        'CRITICAL SECURITY FAILED: presentationPayload contains "isCorrect" string!'
      );
      assert.strictEqual(
        presJsonString.includes('explanation'),
        false,
        'CRITICAL SECURITY FAILED: presentationPayload contains "explanation" string!'
      );
    });

    // -----------------------------------------------------------------
    // TEST GROUP 4: IMMUTABILITY & CLOSE LIFECYCLE
    // -----------------------------------------------------------------
    await test('12. Immutability: Editing exam metadata after publication is rejected with 409 Conflict', async () => {
      const res = await makeRequest(
        'PUT',
        `/api/v1/cbt/exams/${createdExamId}`,
        {
          schoolId: schoolA.id,
          title: 'Modified Title Post-Publish',
        },
        primaryTeacherToken
      );

      assert.strictEqual(res.status, 409, `Expected 409 Conflict on editing published exam, got ${res.status}`);
      assert.strictEqual(res.data.code, 'CANNOT_EDIT_PUBLISHED_EXAM');
    });

    await test('13. Immutability: Modifying questions after publication is rejected with 409 Conflict', async () => {
      const res = await makeRequest(
        'PUT',
        `/api/v1/cbt/exams/${createdExamId}/questions`,
        {
          schoolId: schoolA.id,
          questions: [
            {
              questionType: 'SINGLE_CHOICE',
              questionText: 'Tampered question',
              points: 20.00,
              options: [
                { content: 'A', isCorrect: true },
                { content: 'B', isCorrect: false },
              ],
            },
          ],
        },
        primaryTeacherToken
      );

      assert.strictEqual(res.status, 409, `Expected 409 Conflict on modifying published questions, got ${res.status}`);
      assert.strictEqual(res.data.code, 'CANNOT_EDIT_PUBLISHED_EXAM');
    });

    await test('14. Positive: Close published exam transitions status to CLOSED', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/cbt/exams/${createdExamId}/close`,
        { schoolId: schoolA.id },
        primaryTeacherToken
      );

      assert.strictEqual(res.status, 200, `Expected 200 OK on close, got ${res.status}`);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.status, 'CLOSED');
    });

    await test('15. Negative: Closing already closed exam is rejected with 409 Conflict', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/cbt/exams/${createdExamId}/close`,
        { schoolId: schoolA.id },
        primaryTeacherToken
      );

      assert.strictEqual(res.status, 409, `Expected 409 Conflict, got ${res.status}`);
    });

    await test('16. Positive: Admin can list exams and filter by status', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/cbt/exams?schoolId=${schoolA.id}&status=CLOSED`,
        null,
        adminToken
      );

      assert.strictEqual(res.status, 200, `Expected 200 OK, got ${res.status}`);
      assert.strictEqual(res.data.success, true);
      assert.ok(Array.isArray(res.data.data));
      const found = res.data.data.find((e) => e.id === createdExamId);
      assert.ok(found, 'Created exam must appear in admin list');
    });

    // -----------------------------------------------------------------
    // TEST GROUP 5: COMPREHENSIVE SECURITY, SECRECY & TENANT ISOLATION
    // -----------------------------------------------------------------
    await test('17. Secrecy: Listing endpoint GET /api/v1/cbt/exams excludes publishedPayload and presentationPayload', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/cbt/exams?schoolId=${schoolA.id}`,
        null,
        adminToken
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.ok(res.data.data.length > 0);
      for (const item of res.data.data) {
        assert.strictEqual(item.publishedPayload, undefined, 'publishedPayload must NOT be exposed in listing');
        assert.strictEqual(item.presentationPayload, undefined, 'presentationPayload must NOT be exposed in listing');
      }
    });

    await test('18. Secrecy: Detail endpoint GET /api/v1/cbt/exams/:id excludes publishedPayload', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/cbt/exams/${createdExamId}?schoolId=${schoolA.id}`,
        null,
        primaryTeacherToken
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.publishedPayload, undefined, 'Authoritative publishedPayload must NOT be leaked via HTTP detail');
    });

    await test('19. Multi-Tenant Isolation: Tenant B user cannot read exam details even with guessed ID', async () => {
      const resA = await makeRequest(
        'GET',
        `/api/v1/cbt/exams/${createdExamId}?schoolId=${schoolA.id}`,
        null,
        tenantBToken
      );
      assert.strictEqual(resA.status, 403, 'Cross-tenant school query must be rejected with 403 Forbidden');

      const resB = await makeRequest(
        'GET',
        `/api/v1/cbt/exams/${createdExamId}?schoolId=${schoolB.id}`,
        null,
        tenantBToken
      );
      assert.ok([403, 404].includes(resB.status), 'Foreign exam ID under another school must return 403 or 404');
    });

    await test('20. Multi-Tenant Isolation: Tenant B user cannot update, sync, publish, or close School A exam', async () => {
      const resUpdate = await makeRequest(
        'PUT',
        `/api/v1/cbt/exams/${createdExamId}`,
        { schoolId: schoolA.id, title: 'Hacked' },
        tenantBToken
      );
      assert.strictEqual(resUpdate.status, 403);

      const resSync = await makeRequest(
        'PUT',
        `/api/v1/cbt/exams/${createdExamId}/questions`,
        { schoolId: schoolA.id, questions: [] },
        tenantBToken
      );
      assert.strictEqual(resSync.status, 403);

      const resPub = await makeRequest(
        'POST',
        `/api/v1/cbt/exams/${createdExamId}/publish`,
        { schoolId: schoolA.id },
        tenantBToken
      );
      assert.strictEqual(resPub.status, 403);

      const resClose = await makeRequest(
        'POST',
        `/api/v1/cbt/exams/${createdExamId}/close`,
        { schoolId: schoolA.id },
        tenantBToken
      );
      assert.strictEqual(resClose.status, 403);
    });

    await test('21. Role Scoping: Student (non-staff) calling list or details is rejected with 403 Forbidden', async () => {
      const resList = await makeRequest(
        'GET',
        `/api/v1/cbt/exams?schoolId=${schoolA.id}`,
        null,
        studentToken
      );
      assert.strictEqual(resList.status, 403);
      assert.strictEqual(resList.data.code, 'STAFF_PROFILE_REQUIRED');

      const resDetail = await makeRequest(
        'GET',
        `/api/v1/cbt/exams/${createdExamId}?schoolId=${schoolA.id}`,
        null,
        studentToken
      );
      assert.strictEqual(resDetail.status, 403);
      assert.strictEqual(resDetail.data.code, 'STAFF_PROFILE_REQUIRED');
    });

    await test('22. Teacher Scoping: Teacher without subject/class assignment calling details is rejected with 403', async () => {
      const resDetail = await makeRequest(
        'GET',
        `/api/v1/cbt/exams/${createdExamId}?schoolId=${schoolA.id}`,
        null,
        unauthTeacherToken
      );
      assert.strictEqual(resDetail.status, 403);
    });

    await test('23. Assignment Lifecycle: Deactivating primary teacher assignment prevents draft update, question sync, publish, and close', async () => {
      // 1. Create a second draft exam while teacher is active
      const resDraft2 = await makeRequest(
        'POST',
        '/api/v1/cbt/exams',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          subjectId: subject.id,
          classId: testClass.id,
          classArmId: testClassArm.id,
          title: 'Draft Exam 2 for Lifecycle Test',
          durationMinutes: 45,
          totalMarks: 30.00,
          startDateTime: new Date('2026-11-05T08:00:00Z').toISOString(),
          endDateTime: new Date('2026-11-05T16:00:00Z').toISOString(),
        },
        primaryTeacherToken
      );
      assert.strictEqual(resDraft2.status, 201);
      const draftExam2Id = resDraft2.data.data.id;
      tracked.examIds.push(draftExam2Id);

      // 2. Soft-deactivate the primary teacher assignment
      await prisma.teacherSubjectAssignment.update({
        where: { id: primaryAssignment.id },
        data: { status: AssignmentStatus.INACTIVE },
      });

      // 3. Attempt update -> 403
      const resUpdate = await makeRequest(
        'PUT',
        `/api/v1/cbt/exams/${draftExam2Id}`,
        { schoolId: schoolA.id, title: 'Updated Title' },
        primaryTeacherToken
      );
      assert.strictEqual(resUpdate.status, 403);
      assert.strictEqual(resUpdate.data.code, 'PRIMARY_TEACHER_ASSIGNMENT_REQUIRED');

      // 4. Attempt sync questions -> 403
      const resSync = await makeRequest(
        'PUT',
        `/api/v1/cbt/exams/${draftExam2Id}/questions`,
        { schoolId: schoolA.id, questions: [] },
        primaryTeacherToken
      );
      assert.strictEqual(resSync.status, 403);
      assert.strictEqual(resSync.data.code, 'PRIMARY_TEACHER_ASSIGNMENT_REQUIRED');

      // 5. Attempt publish -> 403
      const resPub = await makeRequest(
        'POST',
        `/api/v1/cbt/exams/${draftExam2Id}/publish`,
        { schoolId: schoolA.id },
        primaryTeacherToken
      );
      assert.strictEqual(resPub.status, 403);
      assert.strictEqual(resPub.data.code, 'PRIMARY_TEACHER_ASSIGNMENT_REQUIRED');

      // 6. Attempt close -> 403
      const resClose = await makeRequest(
        'POST',
        `/api/v1/cbt/exams/${draftExam2Id}/close`,
        { schoolId: schoolA.id },
        primaryTeacherToken
      );
      assert.strictEqual(resClose.status, 403);
      assert.strictEqual(resClose.data.code, 'PRIMARY_TEACHER_ASSIGNMENT_REQUIRED');

      // Reactivate assignment for clean state
      await prisma.teacherSubjectAssignment.update({
        where: { id: primaryAssignment.id },
        data: { status: AssignmentStatus.ACTIVE },
      });
    });

    await test('24. Published Integrity: Closing an exam preserves publishedPayload and presentationPayload intact', async () => {
      const closedExam = await prisma.cBTExam.findUnique({
        where: { id: createdExamId },
      });
      assert.strictEqual(closedExam.status, 'CLOSED');
      assert.ok(closedExam.publishedPayload, 'publishedPayload must remain populated after closing');
      assert.ok(closedExam.presentationPayload, 'presentationPayload must remain populated after closing');
      assert.strictEqual(closedExam.publishedPayload.questions.length, 3);
      assert.strictEqual(closedExam.presentationPayload.questions.length, 3);
    });

    await test('25. Platform Authorization: Super Admin can list and view exams across schools without teacher assignment', async () => {
      const resList = await makeRequest(
        'GET',
        `/api/v1/cbt/exams?schoolId=${schoolA.id}`,
        null,
        superAdminToken
      );
      assert.strictEqual(resList.status, 200);
      assert.strictEqual(resList.data.success, true);
      assert.ok(resList.data.data.length > 0);

      const resDetail = await makeRequest(
        'GET',
        `/api/v1/cbt/exams/${createdExamId}?schoolId=${schoolA.id}`,
        null,
        superAdminToken
      );
      assert.strictEqual(resDetail.status, 200);
      assert.strictEqual(resDetail.data.success, true);
      assert.strictEqual(resDetail.data.data.id, createdExamId);
    });

  } finally {
    // -----------------------------------------------------------------
    // TEARDOWN & FIXTURE PURGE
    // -----------------------------------------------------------------
    console.log('\n[TEARDOWN] Purging test fixtures from schoolos_v2_test...');
    let purged = 0;

    if (tracked.examIds.length > 0) {
      // Questions and options cascade-deleted on exam removal
      const res = await prisma.cBTExam.deleteMany({ where: { id: { in: tracked.examIds } } });
      purged += res.count;
    }
    if (tracked.componentIds.length > 0) {
      const res = await prisma.assessmentComponent.deleteMany({ where: { id: { in: tracked.componentIds } } });
      purged += res.count;
    }
    if (tracked.assessmentTypeIds.length > 0) {
      const res = await prisma.assessmentType.deleteMany({ where: { id: { in: tracked.assessmentTypeIds } } });
      purged += res.count;
    }
    if (tracked.assignmentIds.length > 0) {
      const res = await prisma.teacherSubjectAssignment.deleteMany({ where: { id: { in: tracked.assignmentIds } } });
      purged += res.count;
    }
    if (tracked.classArmIds.length > 0) {
      const res = await prisma.classArm.deleteMany({ where: { id: { in: tracked.classArmIds } } });
      purged += res.count;
    }
    if (tracked.classIds.length > 0) {
      const res = await prisma.class.deleteMany({ where: { id: { in: tracked.classIds } } });
      purged += res.count;
    }
    if (tracked.subjectIds.length > 0) {
      const res = await prisma.subject.deleteMany({ where: { id: { in: tracked.subjectIds } } });
      purged += res.count;
    }
    if (tracked.termIds.length > 0) {
      const res = await prisma.academicTerm.deleteMany({ where: { id: { in: tracked.termIds } } });
      purged += res.count;
    }
    if (tracked.academicYearIds.length > 0) {
      const res = await prisma.academicYear.deleteMany({ where: { id: { in: tracked.academicYearIds } } });
      purged += res.count;
    }
    if (tracked.membershipIds.length > 0) {
      await prisma.memberRoleAssignment.deleteMany({ where: { membershipId: { in: tracked.membershipIds } } });
      const res = await prisma.tenantMembership.deleteMany({ where: { id: { in: tracked.membershipIds } } });
      purged += res.count;
    }
    if (tracked.staffProfileIds.length > 0) {
      const res = await prisma.staffProfile.deleteMany({ where: { id: { in: tracked.staffProfileIds } } });
      purged += res.count;
    }
    if (tracked.userIds.length > 0) {
      const res = await prisma.user.deleteMany({ where: { id: { in: tracked.userIds } } });
      purged += res.count;
    }
    if (tracked.campusIds.length > 0) {
      const res = await prisma.campus.deleteMany({ where: { id: { in: tracked.campusIds } } });
      purged += res.count;
    }
    if (tracked.schoolIds.length > 0) {
      const res = await prisma.school.deleteMany({ where: { id: { in: tracked.schoolIds } } });
      purged += res.count;
    }
    if (tracked.tenantIds.length > 0) {
      const res = await prisma.tenant.deleteMany({ where: { id: { in: tracked.tenantIds } } });
      purged += res.count;
    }

    console.log(`[TEARDOWN] Complete: ${purged} fixture records purged cleanly.`);
    stopTestServer();
    await prisma.$disconnect();
  }

  console.log(`\n=== CBT AUTHORING E2E TEST RESULTS: ${passed}/${total} PASSED (100% SUCCESS) ===\n`);
}

runTests().catch((err) => {
  console.error('\n[FATAL TEST FAILURE]', err);
  process.exit(1);
});
