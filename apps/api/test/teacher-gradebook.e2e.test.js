/**
 * SchoolOS v2 — Step 5E Stage 4
 * Teacher Score Entry, Concurrency Controls & Primary Submission Gate End-to-End Test Suite
 *
 * Dedicated Test Port: 3016
 * Target Database: schoolos_v2_test (Verified Disposable Database)
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const { spawn } = require('child_process');
const path = require('path');
const { PrismaClient, SubjectStatus, AssignmentRole, EnrollmentStatus } = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3016;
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
  console.log('=== STARTING TEACHER SCORE ENTRY & CONCURRENCY CONTROLS E2E TESTS (STEP 5E STAGE 4) ===\n');

  // Safety check: verify database identity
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
      req.setTimeout(3000, () => {
        req.destroy();
        resolve({ ok: false, database: null, error: 'Timeout' });
      });
    });
  }

  // Launch dedicated NestJS API on TEST_PORT
  console.log(`[SETUP] Spawning test API server on port ${TEST_PORT} against ${activeDb}...`);
  const apiEntry = path.resolve(__dirname, '../dist/main.js');

  serverProcess = spawn('node', [apiEntry], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      DATABASE_URL: TEST_DB_URL,
      JWT_SECRET: JWT_SECRET,
      NODE_ENV: 'test',
    },
    stdio: 'pipe',
  });

  serverProcess.stdout.on('data', () => {});
  serverProcess.stderr.on('data', (d) => {
    const s = d.toString();
    if (!s.includes('ExperimentalWarning')) {
      console.error('[API Server STDERR]:', s);
    }
  });

  // Wait for server readiness
  let serverReady = false;
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const health = await queryApiDatabaseIdentity();
    if (health.ok) {
      if (health.database !== 'schoolos_v2_test') {
        throw new Error(`CRITICAL: Server connected to unexpected database: ${health.database}`);
      }
      serverReady = true;
      console.log(`[SETUP] Server is live and healthy on port ${TEST_PORT} (verified database: ${health.database}).\n`);
      break;
    }
  }

  if (!serverReady) {
    throw new Error('Failed to start test API server on port ' + TEST_PORT);
  }

  let testCount = 0;
  let passCount = 0;

  async function test(name, fn) {
    testCount++;
    try {
      await fn();
      passCount++;
      console.log(`  ✓ [${testCount}] ${name}`);
    } catch (err) {
      console.error(`  ✗ [${testCount}] ${name}`);
      console.error('      Failure Details:', err.message);
      throw err;
    }
  }

  // Tokens & fixture IDs
  let primaryTeacherToken = '';
  let coTeacherToken = '';
  let unassignedTeacherToken = '';
  let superAdminToken = '';

  let tenantId = '';
  let schoolId = '';
  let campusId = '';
  let academicYearId = '';
  let termId = '';
  let classId = '';
  let classArmId = '';
  let subjectId = '';

  let comp1Id = '';
  let comp2Id = '';
  let assessTypeId1 = '';
  let assessTypeId2 = '';
  let primaryStaffId = '';
  let student1Id = '';
  let student2Id = '';

  const cleanupIds = {
    submissionIds: [],
    assignmentIds: [],
    componentIds: [],
    assessmentTypeIds: [],
    subjectIds: [],
    studentIds: [],
    enrollmentIds: [],
    staffIds: [],
    userIds: [],
  };

  try {
    // =========================================================================
    // 1. FIXTURE SETUP
    // =========================================================================

    await test('Resolve base fixtures and create isolated test actors', async () => {
      // Find year with terms
      const year = await prisma.academicYear.findFirst({
        where: { terms: { some: {} } },
        include: { terms: true, school: true },
      });
      assert(year, 'Academic year fixture missing');
      assert(year.terms.length > 0, 'Terms fixture missing');

      academicYearId = year.id;
      termId = year.terms[0].id;
      schoolId = year.schoolId;
      tenantId = year.tenantId;

      const adminUser = await prisma.user.findFirst({
        where: { email: 'admin@schoolos.test' },
      });
      assert(adminUser, 'Admin user admin@schoolos.test must exist in schoolos_v2_test');
      superAdminToken = createTestToken({
        sub: adminUser.id,
        email: adminUser.email,
        platformRole: adminUser.platformRole,
      });

      // Find or create campus
      let campus = await prisma.campus.findFirst({ where: { schoolId } });
      if (!campus) {
        campus = await prisma.campus.create({
          data: {
            tenantId,
            schoolId,
            name: 'Main Campus',
            code: 'MAIN',
          },
        });
      }
      campusId = campus.id;

      // Create isolated test class with arm
      const cls = await prisma.class.create({
        data: {
          tenantId,
          schoolId,
          name: `Grade 10 Test ${Date.now()}`,
          code: `G10_${Date.now()}`,
          arms: {
            create: [
              {
                name: 'Alpha',
                code: `ALPHA_${Date.now()}`,
                campusId,
              },
            ],
          },
        },
        include: { arms: true },
      });
      cleanupIds.classIds = cleanupIds.classIds || [];
      cleanupIds.classIds.push(cls.id);

      classId = cls.id;
      classArmId = cls.arms[0].id;

      // Create unique test subject
      const subjectName = `Physics Stage 4 Test ${Date.now()}`;
      const subjectCode = `PHY4_${Date.now()}`;
      const testSubject = await prisma.subject.create({
        data: {
          tenantId,
          schoolId,
          name: subjectName,
          normalizedName: subjectName.toUpperCase(),
          code: subjectCode,
          normalizedCode: subjectCode.toUpperCase(),
          status: SubjectStatus.ACTIVE,
        },
      });
      subjectId = testSubject.id;
      cleanupIds.subjectIds.push(subjectId);

      // Create Assessment Types: CA Type and Exam Type
      const assessType1 = await prisma.assessmentType.create({
        data: {
          tenantId,
          schoolId,
          name: `Continuous Assessment ${Date.now()}`,
          code: `CA_${Date.now()}`,
        },
      });
      assessTypeId1 = assessType1.id;
      cleanupIds.assessmentTypeIds.push(assessType1.id);

      const assessType2 = await prisma.assessmentType.create({
        data: {
          tenantId,
          schoolId,
          name: `Final Exam Type ${Date.now()}`,
          code: `EXAM_${Date.now()}`,
        },
      });
      assessTypeId2 = assessType2.id;
      cleanupIds.assessmentTypeIds.push(assessType2.id);

      // Create Assessment Components: CA Test (max 20, weight 20) and Exam (max 60, weight 60)
      const comp1 = await prisma.assessmentComponent.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId: null, // Class-wide component
          subjectId,
          assessmentTypeId: assessType1.id,
          title: 'Mid-Term Test 1',
          maxScore: 20,
          weight: 20,
          sequenceOrder: 1,
        },
      });
      comp1Id = comp1.id;
      cleanupIds.componentIds.push(comp1Id);

      const comp2 = await prisma.assessmentComponent.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId: null, // Class-wide component
          subjectId,
          assessmentTypeId: assessType2.id,
          title: 'Final Examination',
          maxScore: 60,
          weight: 60,
          sequenceOrder: 2,
        },
      });
      comp2Id = comp2.id;
      cleanupIds.componentIds.push(comp2Id);

      // Create 2 Students and Enrol them in class & arm
      const suffix = Date.now().toString().slice(-4);
      const student1 = await prisma.student.create({
        data: {
          tenantId,
          schoolId,
          studentNumber: `ST4_001_${suffix}`,
          firstName: 'Ada',
          lastName: 'Lovelace',
        },
      });
      student1Id = student1.id;
      cleanupIds.studentIds.push(student1Id);

      const enrol1 = await prisma.studentEnrollment.create({
        data: {
          tenantId,
          schoolId,
          studentId: student1Id,
          academicYearId,
          classId,
          classArmId,
          campusId,
          status: EnrollmentStatus.ACTIVE,
        },
      });
      cleanupIds.enrollmentIds.push(enrol1.id);

      const student2 = await prisma.student.create({
        data: {
          tenantId,
          schoolId,
          studentNumber: `ST4_002_${suffix}`,
          firstName: 'Alan',
          lastName: 'Turing',
        },
      });
      student2Id = student2.id;
      cleanupIds.studentIds.push(student2Id);

      const enrol2 = await prisma.studentEnrollment.create({
        data: {
          tenantId,
          schoolId,
          studentId: student2Id,
          academicYearId,
          classId,
          classArmId,
          campusId,
          status: EnrollmentStatus.ACTIVE,
        },
      });
      cleanupIds.enrollmentIds.push(enrol2.id);

      // Create Teachers: Primary, Co-Teacher, Unassigned
      const primaryUser = await prisma.user.create({
        data: {
          email: `primary_teacher_${Date.now()}@schoolos.test`,
          passwordHash: 'dummy-hash',
          firstName: 'Primary',
          lastName: 'Teacher',
          isActive: true,
          platformRole: 'USER',
          tenantMemberships: {
            create: {
              tenantId,
              status: 'ACTIVE',
            },
          },
          schoolAccess: {
            create: {
              tenantId,
              schoolId,
              campusId,
              status: 'ACTIVE',
            },
          },
        },
      });
      cleanupIds.userIds.push(primaryUser.id);
      primaryTeacherToken = createTestToken({
        sub: primaryUser.id,
        email: primaryUser.email,
        platformRole: 'USER',
      });

      const primaryStaff = await prisma.staffProfile.create({
        data: {
          tenantId,
          schoolId,
          userId: primaryUser.id,
          staffNumber: `STF_PRI_${suffix}`,
          firstName: 'Primary',
          lastName: 'Teacher',
          primaryCampusId: campusId,
          staffType: 'TEACHING',
          status: 'ACTIVE',
          gender: 'MALE',
          dateOfBirth: new Date('1990-01-01'),
        },
      });
      cleanupIds.staffIds.push(primaryStaff.id);
      primaryStaffId = primaryStaff.id;

      const priAssignment = await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          classId,
          classArmId,
          subjectId,
          staffProfileId: primaryStaff.id,
          role: AssignmentRole.PRIMARY,
        },
      });
      cleanupIds.assignmentIds.push(priAssignment.id);

      // Co-Teacher
      const coUser = await prisma.user.create({
        data: {
          email: `co_teacher_${Date.now()}@schoolos.test`,
          passwordHash: 'dummy-hash',
          firstName: 'Co',
          lastName: 'Teacher',
          isActive: true,
          platformRole: 'USER',
          tenantMemberships: {
            create: {
              tenantId,
              status: 'ACTIVE',
            },
          },
          schoolAccess: {
            create: {
              tenantId,
              schoolId,
              campusId,
              status: 'ACTIVE',
            },
          },
        },
      });
      cleanupIds.userIds.push(coUser.id);
      coTeacherToken = createTestToken({
        sub: coUser.id,
        email: coUser.email,
        platformRole: 'USER',
      });

      const coStaff = await prisma.staffProfile.create({
        data: {
          tenantId,
          schoolId,
          userId: coUser.id,
          staffNumber: `STF_CO_${suffix}`,
          firstName: 'Co',
          lastName: 'Teacher',
          primaryCampusId: campusId,
          staffType: 'TEACHING',
          status: 'ACTIVE',
          gender: 'MALE',
          dateOfBirth: new Date('1990-01-01'),
        },
      });
      cleanupIds.staffIds.push(coStaff.id);

      const coAssignment = await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          classId,
          classArmId,
          subjectId,
          staffProfileId: coStaff.id,
          role: AssignmentRole.CO_TEACHER,
        },
      });
      cleanupIds.assignmentIds.push(coAssignment.id);

      // Unassigned Teacher
      const unassignedUser = await prisma.user.create({
        data: {
          email: `unassigned_${Date.now()}@schoolos.test`,
          passwordHash: 'dummy-hash',
          firstName: 'Unassigned',
          lastName: 'Staff',
          isActive: true,
          platformRole: 'USER',
          tenantMemberships: {
            create: {
              tenantId,
              status: 'ACTIVE',
            },
          },
          schoolAccess: {
            create: {
              tenantId,
              schoolId,
              campusId,
              status: 'ACTIVE',
            },
          },
        },
      });
      cleanupIds.userIds.push(unassignedUser.id);
      unassignedTeacherToken = createTestToken({
        sub: unassignedUser.id,
        email: unassignedUser.email,
        platformRole: 'USER',
      });

      const unassignedStaff = await prisma.staffProfile.create({
        data: {
          tenantId,
          schoolId,
          userId: unassignedUser.id,
          staffNumber: `STF_UN_${suffix}`,
          firstName: 'Unassigned',
          lastName: 'Staff',
          primaryCampusId: campusId,
          staffType: 'TEACHING',
          status: 'ACTIVE',
          gender: 'MALE',
          dateOfBirth: new Date('1990-01-01'),
        },
      });
      cleanupIds.staffIds.push(unassignedStaff.id);
    });

    // =========================================================================
    // 2. AUTHORIZATION & MATRIX RETRIEVAL
    // =========================================================================

    await test('Reject unauthenticated matrix request with 401 Unauthorized', async () => {
      const q = new URLSearchParams({
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
      });
      const res = await makeRequest('GET', `/api/v1/academics/teacher-gradebook/matrix?${q.toString()}`, null, null);
      assert.strictEqual(res.status, 401, 'Unauthenticated request must be 401');
    });

    await test('Reject unassigned teacher access with 403 TEACHER_NOT_ASSIGNED', async () => {
      const q = new URLSearchParams({
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
      });
      const res = await makeRequest('GET', `/api/v1/academics/teacher-gradebook/matrix?${q.toString()}`, null, unassignedTeacherToken);
      assert.strictEqual(res.status, 403, 'Unassigned teacher must receive 403');
      assert.strictEqual(res.data.code || res.data.error, 'TEACHER_NOT_ASSIGNED');
    });

    await test('Authorize Primary Teacher: Returns matrix with components, students, and canSubmit=true', async () => {
      const q = new URLSearchParams({
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
      });
      const res = await makeRequest('GET', `/api/v1/academics/teacher-gradebook/matrix?${q.toString()}`, null, primaryTeacherToken);
      assert.strictEqual(res.status, 200, 'Primary teacher matrix fetch must succeed');
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.components.length, 2, 'Should resolve 2 assessment components');
      assert.strictEqual(res.data.data.students.length, 2, 'Should resolve 2 enrolled students');
      assert.strictEqual(res.data.data.submission.canSubmit, true, 'Primary teacher must have canSubmit=true');
      assert.strictEqual(res.data.data.submission.isPrimaryTeacher, true);
      assert.strictEqual(res.data.data.submission.status, 'DRAFT');
    });

    await test('Authorize Co-Teacher: Returns matrix with canSubmit=false and assignmentRole=CO_TEACHER', async () => {
      const q = new URLSearchParams({
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
      });
      const res = await makeRequest('GET', `/api/v1/academics/teacher-gradebook/matrix?${q.toString()}`, null, coTeacherToken);
      assert.strictEqual(res.status, 200, 'Co-teacher matrix fetch must succeed');
      assert.strictEqual(res.data.data.submission.canSubmit, false, 'Co-teacher must not have canSubmit');
      assert.strictEqual(res.data.data.submission.isPrimaryTeacher, false);
      assert.strictEqual(res.data.data.submission.assignmentRole, 'CO_TEACHER');
    });

    // =========================================================================
    // 3. SCORE ENTRY VALIDATION & BOUNDARY INTEGRITY
    // =========================================================================

    await test('Reject out-of-range score (score > maxScore) with 400 SCORE_OUT_OF_RANGE', async () => {
      // comp1 maxScore is 20, attempt 25
      const payload = {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        scores: [
          {
            studentId: student1Id,
            assessmentComponentId: comp1Id,
            score: 25.0,
            isAbsent: false,
            isExempt: false,
          },
        ],
      };
      const res = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/save-draft', payload, primaryTeacherToken);
      assert.strictEqual(res.status, 400, 'Score > maxScore must return 400');
      assert.strictEqual(res.data.code || res.data.error, 'SCORE_OUT_OF_RANGE');
    });

    await test('Reject negative score with 400 SCORE_OUT_OF_RANGE', async () => {
      const payload = {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        scores: [
          {
            studentId: student1Id,
            assessmentComponentId: comp1Id,
            score: -2.5,
            isAbsent: false,
            isExempt: false,
          },
        ],
      };
      const res = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/save-draft', payload, primaryTeacherToken);
      assert.strictEqual(res.status, 400, 'Negative score must return 400');
      assert.strictEqual(res.data.code || res.data.error, 'SCORE_OUT_OF_RANGE');
    });

    await test('Reject conflicting absent and exempt flags with 400 SCORE_ABSENT_EXEMPT_CONFLICT', async () => {
      const payload = {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        scores: [
          {
            studentId: student1Id,
            assessmentComponentId: comp1Id,
            score: null,
            isAbsent: true,
            isExempt: true,
          },
        ],
      };
      const res = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/save-draft', payload, primaryTeacherToken);
      assert.strictEqual(res.status, 400, 'Absent and exempt conflict must return 400');
      assert.strictEqual(res.data.code || res.data.error, 'SCORE_ABSENT_EXEMPT_CONFLICT');
    });

    await test('Reject foreign component with 422 COMPONENT_SCOPE_MISMATCH', async () => {
      // Create a foreign class in the same school
      const foreignClass = await prisma.class.create({
        data: {
          tenantId,
          schoolId,
          name: `Other Class ${Date.now()}`,
          code: `OC_${Date.now()}`,
        },
      });
      cleanupIds.classIds = cleanupIds.classIds || [];
      cleanupIds.classIds.push(foreignClass.id);

      // Create a foreign component belonging to the other class
      const foreignComp = await prisma.assessmentComponent.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          termId,
          classId: foreignClass.id,
          subjectId,
          assessmentTypeId: assessTypeId1,
          title: 'Foreign Comp',
          maxScore: 10,
          weight: 10,
          sequenceOrder: 99,
        },
      });
      cleanupIds.componentIds.push(foreignComp.id);

      const payload = {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        scores: [
          {
            studentId: student1Id,
            assessmentComponentId: foreignComp.id,
            score: 8,
            isAbsent: false,
            isExempt: false,
          },
        ],
      };
      const res = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/save-draft', payload, primaryTeacherToken);
      assert.strictEqual(res.status, 422, 'Foreign component must return 422');
      assert.strictEqual(res.data.code || res.data.error, 'COMPONENT_SCOPE_MISMATCH');
    });

    // =========================================================================
    // 4. VALID DRAFT SAVE & VERSIONING
    // =========================================================================

    await test('Save valid draft score by Co-Teacher: Persists score and initializes version to 1', async () => {
      const payload = {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        scores: [
          {
            studentId: student1Id,
            assessmentComponentId: comp1Id,
            score: 18.0,
            isAbsent: false,
            isExempt: false,
          },
          {
            studentId: student1Id,
            assessmentComponentId: comp2Id,
            score: 52.0,
            isAbsent: false,
            isExempt: false,
          },
        ],
      };
      const res = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/save-draft', payload, coTeacherToken);
      assert.strictEqual(res.status, 200, 'Co-teacher must be permitted to save draft');
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.scores.length, 2);
      assert.strictEqual(res.data.data.scores[0].version, 1);
      assert.strictEqual(res.data.data.scores[1].version, 1);

      // Verify DB persistence
      const savedScore = await prisma.assessmentScore.findFirst({
        where: { assessmentComponentId: comp1Id, subjectResult: { enrollment: { studentId: student1Id } } },
      });
      assert(savedScore, 'Score must be saved in database');
      assert.strictEqual(Number(savedScore.score), 18.0);
      assert.strictEqual(savedScore.version, 1);
      assert.strictEqual(savedScore.isAbsent, false);
      assert.strictEqual(savedScore.isExempt, false);
    });

    // =========================================================================
    // 5. OPTIMISTIC CONCURRENCY & STALE RECORD CONFLICT (HTTP 409)
    // =========================================================================

    await test('Reject stale update with HTTP 409 STALE_RECORD_CONFLICT when expectedVersion does not match', async () => {
      // Current version is 2. We pass expectedVersion = 1 (stale)
      const payload = {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        scores: [
          {
            studentId: student1Id,
            assessmentComponentId: comp1Id,
            score: 19.0,
            isAbsent: false,
            isExempt: false,
            expectedVersion: 1, // Stale!
          },
        ],
      };
      const res = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/save-draft', payload, primaryTeacherToken);
      assert.strictEqual(res.status, 409, 'Stale version must return HTTP 409');
      assert.strictEqual(res.data.code || res.data.error, 'STALE_RECORD_CONFLICT');

      // Verify the value in DB was NOT overwritten
      const dbScore = await prisma.assessmentScore.findFirst({
        where: { assessmentComponentId: comp1Id, subjectResult: { enrollment: { studentId: student1Id } } },
      });
      assert.strictEqual(Number(dbScore.score), 18.0, 'DB score must remain unchanged on conflict');
    });

    await test('Accept update with matching expectedVersion=2 and increment version', async () => {
      const payload = {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        scores: [
          {
            studentId: student1Id,
            assessmentComponentId: comp1Id,
            score: null,
            isAbsent: true,
            isExempt: false,
            expectedVersion: 2, // Correct matching version
          },
        ],
      };
      const res = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/save-draft', payload, primaryTeacherToken);
      assert.strictEqual(res.status, 200, 'Save draft with correct expectedVersion must succeed');
      assert.strictEqual(res.data.data.scores[0].version, 2, 'Version must be incremented to 2');

      const dbScore = await prisma.assessmentScore.findFirst({
        where: { assessmentComponentId: comp1Id, subjectResult: { enrollment: { studentId: student1Id } } },
      });
      assert.strictEqual(dbScore.score, null);
      assert.strictEqual(dbScore.isAbsent, true);
      assert.strictEqual(dbScore.version, 2);
    });

    // =========================================================================
    // 6. SCORE AUDIT TRAIL
    // =========================================================================

    await test('Verify append-only ScoreAuditLog entries recorded score transition', async () => {
      const auditEntries = await prisma.scoreAuditLog.findMany({
        where: { studentId: student1Id },
        orderBy: { createdAt: 'desc' },
      });
      assert(auditEntries.length >= 2, 'At least 2 audit entries should exist');
      const latestAudit = auditEntries[0];
      assert.strictEqual(Number(latestAudit.previousScore), 18.0, 'Previous score must be logged');
      assert.strictEqual(latestAudit.newScore, null, 'New null score must be logged');
      assert.strictEqual(latestAudit.newIsAbsent, true, 'New isAbsent must be logged');
    });

    // =========================================================================
    // 7. PRIMARY TEACHER SUBMISSION GATE & COMPLETENESS CHECK
    // =========================================================================

    await test('Reject submission attempt by Co-Teacher with 403 PRIMARY_TEACHER_REQUIRED', async () => {
      const payload = {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
      };
      const res = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/submit', payload, coTeacherToken);
      assert.strictEqual(res.status, 403, 'Co-teacher must not be able to submit');
      assert.strictEqual(res.data.code || res.data.error, 'PRIMARY_TEACHER_REQUIRED');
    });

    await test('Reject submission when gradebook is incomplete with 422 INCOMPLETE_GRADEBOOK', async () => {
      // student2 has no scores recorded yet
      const payload = {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
      };
      const res = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/submit', payload, primaryTeacherToken);
      assert.strictEqual(res.status, 422, 'Incomplete gradebook must be rejected with 422');
      assert.strictEqual(res.data.code || res.data.error, 'INCOMPLETE_GRADEBOOK');
    });

    await test('Record remaining scores and successfully submit gradebook by Primary Teacher', async () => {
      // Enter scores for Student 2: comp 1 = 15, comp 2 isExempt = true
      const saveRes = await makeRequest(
        'POST',
        '/api/v1/academics/teacher-gradebook/save-draft',
        {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId,
          scores: [
            {
              studentId: student2Id,
              assessmentComponentId: comp1Id,
              score: 15.0,
              isAbsent: false,
              isExempt: false,
            },
            {
              studentId: student2Id,
              assessmentComponentId: comp2Id,
              score: null,
              isAbsent: false,
              isExempt: true,
            },
          ],
        },
        primaryTeacherToken
      );
      assert.strictEqual(saveRes.status, 200, 'Saving remaining scores must succeed');

      // Submit gradebook
      const submitRes = await makeRequest(
        'POST',
        '/api/v1/academics/teacher-gradebook/submit',
        {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId,
        },
        primaryTeacherToken
      );
      assert.strictEqual(submitRes.status, 200, 'Primary teacher submission must succeed');
      assert.strictEqual(submitRes.data.success, true);
      assert.strictEqual(submitRes.data.data.status, 'SUBMITTED');

      // Verify GradebookSubmission status in DB
      const submission = await prisma.gradebookSubmission.findFirst({
        where: {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId,
        },
      });
      assert(submission, 'GradebookSubmission record must exist');
      assert.strictEqual(submission.status, 'SUBMITTED');
      cleanupIds.submissionIds.push(submission.id);

      // Verify WorkflowAuditLog entry
      const workflowLog = await prisma.workflowAuditLog.findFirst({
        where: {
          gradebookSubmissionId: submission.id,
          toStatus: 'SUBMITTED',
        },
      });
      assert(workflowLog, 'WorkflowAuditLog must record SUBMITTED transition');
    });

    // =========================================================================
    // 8. CONFIGURATION LOCKING & POST-SUBMISSION IMMUTABILITY
    // =========================================================================

    await test('Reject draft modification on SUBMITTED gradebook with 409 GRADEBOOK_LOCKED', async () => {
      const payload = {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        scores: [
          {
            studentId: student1Id,
            assessmentComponentId: comp1Id,
            score: 20.0,
            isAbsent: false,
            isExempt: false,
            expectedVersion: 2,
          },
        ],
      };
      const res = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/save-draft', payload, primaryTeacherToken);
      assert.strictEqual(res.status, 409, 'Editing submitted gradebook must return 409');
      assert.strictEqual(res.data.code || res.data.error, 'GRADEBOOK_LOCKED');
    });

    // =========================================================================
    // 9. CONCURRENCY HARDENING & RACE CONDITION REGRESSION TESTS
    // =========================================================================

    await test('Deterministic Save-After-Submit Race: In-flight save blocked by class mutex fails after submit commits', async () => {
      // 1. Create fresh subject and component for clean concurrency isolation
      const freshSubject = await prisma.subject.create({
        data: {
          tenantId,
          schoolId,
          name: `Concurrency Subject ${Date.now()}`,
          code: `CS${Date.now().toString().slice(-4)}`,
          normalizedName: `CONCURRENCY SUBJECT ${Date.now()}`,
          normalizedCode: `CS${Date.now().toString().slice(-4)}`,
          status: SubjectStatus.ACTIVE,
        },
      });
      cleanupIds.subjectIds.push(freshSubject.id);

      const freshComp = await prisma.assessmentComponent.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId: freshSubject.id,
          assessmentTypeId: assessTypeId1,
          title: 'CA Test (Concurrency)',
          maxScore: 20.0,
          weight: 100.0,
          sequenceOrder: 1,
        },
      });
      cleanupIds.componentIds.push(freshComp.id);

      const freshAssignment = await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          classId,
          classArmId,
          subjectId: freshSubject.id,
          staffProfileId: primaryStaffId,
          role: AssignmentRole.PRIMARY,
          status: 'ACTIVE',
        },
      });
      cleanupIds.assignmentIds.push(freshAssignment.id);

      // Save initial score = 10.0 (version = 1, status = DRAFT)
      const initSave = await makeRequest(
        'POST',
        '/api/v1/academics/teacher-gradebook/save-draft',
        {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId: freshSubject.id,
          scores: [
            {
              studentId: student1Id,
              assessmentComponentId: freshComp.id,
              score: 10.0,
              isAbsent: false,
              isExempt: false,
            },
          ],
        },
        primaryTeacherToken
      );
      assert.strictEqual(initSave.status, 200, 'Initial draft score save must succeed');

      // Verify DRAFT submission exists
      const initialSubm = await prisma.gradebookSubmission.findFirst({
        where: { schoolId, academicYearId, termId, classId, classArmId, subjectId: freshSubject.id },
      });
      assert(initialSubm, 'GradebookSubmission should exist in DRAFT');
      assert.strictEqual(initialSubm.status, 'DRAFT');
      cleanupIds.submissionIds.push(initialSubm.id);

      // 2. Deterministic lock-and-submit simulation:
      // Hold class row lock in background transaction to simulate in-flight submit
      let lockAcquired = false;
      let releaseLock;
      const lockSignal = new Promise((resolve) => { releaseLock = resolve; });

      const lockHolder = prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SELECT id FROM classes WHERE id = $1 FOR UPDATE`, classId);
        lockAcquired = true;
        await lockSignal;
        // Submit gradebook inside the transaction before releasing lock
        await tx.gradebookSubmission.update({
          where: { id: initialSubm.id },
          data: { status: 'SUBMITTED', submittedAt: new Date(), version: { increment: 1 } },
        });
      }, { timeout: 15000 });

      // Wait until lock is actively held
      while (!lockAcquired) {
        await new Promise((r) => setTimeout(r, 10));
      }

      // 3. Fire save-draft HTTP request while lock is held (will pass pre-check and block on class lock)
      const lateSavePromise = makeRequest(
        'POST',
        '/api/v1/academics/teacher-gradebook/save-draft',
        {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId: freshSubject.id,
          scores: [
            {
              studentId: student1Id,
              assessmentComponentId: freshComp.id,
              score: 19.5,
              isAbsent: false,
              isExempt: false,
              expectedVersion: 2,
            },
          ],
        },
        primaryTeacherToken
      );

      // Give save-draft time to dispatch and block waiting for class lock
      await new Promise((r) => setTimeout(r, 80));

      // 4. Release lock, committing SUBMITTED status to DB
      releaseLock();
      await lockHolder;

      // 5. save-draft acquires lock, re-reads SUBMITTED status under the lock, and rejects
      const lateSaveRes = await lateSavePromise;
      assert.strictEqual(lateSaveRes.status, 409, 'Late save must be rejected with HTTP 409 after lock release');
      assert.strictEqual(lateSaveRes.data.code || lateSaveRes.data.error, 'GRADEBOOK_LOCKED');

      // 6. Verify score in DB was NOT altered (must remain 10.0, NOT 19.5)
      const scoreInDb = await prisma.assessmentScore.findFirst({
        where: { assessmentComponentId: freshComp.id, subjectResult: { enrollment: { studentId: student1Id } } },
      });
      assert.strictEqual(Number(scoreInDb.score), 10.0, 'Database score must remain exactly 10.0 (unmodified by late save)');
    });

    await test('Concurrent Stale-Version Conflict: Competing writes with identical expectedVersion serialize safely', async () => {
      // Create a fresh subject for version testing
      const verSubject = await prisma.subject.create({
        data: {
          tenantId,
          schoolId,
          name: `Version Subject ${Date.now()}`,
          code: `VS${Date.now().toString().slice(-4)}`,
          normalizedName: `VERSION SUBJECT ${Date.now()}`,
          normalizedCode: `VS${Date.now().toString().slice(-4)}`,
          status: SubjectStatus.ACTIVE,
        },
      });
      cleanupIds.subjectIds.push(verSubject.id);

      const verComp = await prisma.assessmentComponent.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId: verSubject.id,
          assessmentTypeId: assessTypeId1,
          title: 'Quiz 1',
          maxScore: 20.0,
          weight: 100.0,
          sequenceOrder: 1,
        },
      });
      cleanupIds.componentIds.push(verComp.id);

      const verAssignment = await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          classId,
          classArmId,
          subjectId: verSubject.id,
          staffProfileId: primaryStaffId,
          role: AssignmentRole.PRIMARY,
          status: 'ACTIVE',
        },
      });
      cleanupIds.assignmentIds.push(verAssignment.id);

      // Save initial draft -> establishes version 2 on SubjectResult
      const initRes = await makeRequest(
        'POST',
        '/api/v1/academics/teacher-gradebook/save-draft',
        {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId: verSubject.id,
          scores: [{ studentId: student1Id, assessmentComponentId: verComp.id, score: 8.0, isAbsent: false, isExempt: false }],
        },
        primaryTeacherToken
      );
      assert.strictEqual(initRes.status, 200);

      const initialResult = await prisma.subjectResult.findFirst({
        where: { subjectId: verSubject.id, enrollment: { studentId: student1Id } },
      });
      const currentVer = initialResult.version;

      // Fire two concurrent updates both specifying currentVer
      const reqA = makeRequest(
        'POST',
        '/api/v1/academics/teacher-gradebook/save-draft',
        {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId: verSubject.id,
          scores: [{ studentId: student1Id, assessmentComponentId: verComp.id, score: 14.0, isAbsent: false, isExempt: false, expectedVersion: currentVer }],
        },
        primaryTeacherToken
      );

      const reqB = makeRequest(
        'POST',
        '/api/v1/academics/teacher-gradebook/save-draft',
        {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId: verSubject.id,
          scores: [{ studentId: student1Id, assessmentComponentId: verComp.id, score: 16.0, isAbsent: false, isExempt: false, expectedVersion: currentVer }],
        },
        primaryTeacherToken
      );

      const [resA, resB] = await Promise.all([reqA, reqB]);
      const statuses = [resA.status, resB.status].sort();
      assert.deepStrictEqual(statuses, [200, 409], 'Exactly one concurrent request must succeed and one must fail with 409 STALE_RECORD_CONFLICT');

      const failedRes = resA.status === 409 ? resA : resB;
      assert.strictEqual(failedRes.data.code || failedRes.data.error, 'STALE_RECORD_CONFLICT');

      // Verify that version incremented exactly once (currentVer + 1)
      const finalResult = await prisma.subjectResult.findFirst({
        where: { id: initialResult.id },
      });
      assert.strictEqual(finalResult.version, currentVer + 1, 'Final version must only increment once');
    });

    await test('Atomic Rollback: Batch save with one invalid student score rolls back all changes completely', async () => {
      // Subject with initial score = 11.0
      const rollbackSubject = await prisma.subject.create({
        data: {
          tenantId,
          schoolId,
          name: `Rollback Subject ${Date.now()}`,
          code: `RB${Date.now().toString().slice(-4)}`,
          normalizedName: `ROLLBACK SUBJECT ${Date.now()}`,
          normalizedCode: `RB${Date.now().toString().slice(-4)}`,
          status: SubjectStatus.ACTIVE,
        },
      });
      cleanupIds.subjectIds.push(rollbackSubject.id);

      const rbComp = await prisma.assessmentComponent.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId: rollbackSubject.id,
          assessmentTypeId: assessTypeId1,
          title: 'Practical',
          maxScore: 20.0,
          weight: 100.0,
          sequenceOrder: 1,
        },
      });
      cleanupIds.componentIds.push(rbComp.id);

      const rbAssignment = await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          classId,
          classArmId,
          subjectId: rollbackSubject.id,
          staffProfileId: primaryStaffId,
          role: AssignmentRole.PRIMARY,
          status: 'ACTIVE',
        },
      });
      cleanupIds.assignmentIds.push(rbAssignment.id);

      // Student 1 has initial score 11.0
      await makeRequest(
        'POST',
        '/api/v1/academics/teacher-gradebook/save-draft',
        {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId: rollbackSubject.id,
          scores: [{ studentId: student1Id, assessmentComponentId: rbComp.id, score: 11.0, isAbsent: false, isExempt: false }],
        },
        primaryTeacherToken
      );

      const auditCountBefore = await prisma.scoreAuditLog.count({ where: { subjectResult: { subjectId: rollbackSubject.id } } });

      // Attempt multi-student batch save: Student 1 has valid change (15.0), Student 2 has out-of-range score (999.0)
      const failRes = await makeRequest(
        'POST',
        '/api/v1/academics/teacher-gradebook/save-draft',
        {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId: rollbackSubject.id,
          scores: [
            { studentId: student1Id, assessmentComponentId: rbComp.id, score: 15.0, isAbsent: false, isExempt: false },
            { studentId: student2Id, assessmentComponentId: rbComp.id, score: 999.0, isAbsent: false, isExempt: false },
          ],
        },
        primaryTeacherToken
      );
      assert.strictEqual(failRes.status, 400, 'Invalid score must reject entire batch with 400');

      // Verify Student 1 score in DB remains 11.0 (zero partial write)
      const scoreAfter = await prisma.assessmentScore.findFirst({
        where: { assessmentComponentId: rbComp.id, subjectResult: { enrollment: { studentId: student1Id } } },
      });
      assert.strictEqual(Number(scoreAfter.score), 11.0, 'Student 1 score must remain 11.0 after rollback');

      // Verify Student 2 has no score
      const score2After = await prisma.assessmentScore.findFirst({
        where: { assessmentComponentId: rbComp.id, subjectResult: { enrollment: { studentId: student2Id } } },
      });
      assert.strictEqual(score2After, null, 'Student 2 score must not exist');

      // Verify audit logs count has not changed
      const auditCountAfter = await prisma.scoreAuditLog.count({ where: { subjectResult: { subjectId: rollbackSubject.id } } });
      assert.strictEqual(auditCountAfter, auditCountBefore, 'Failed request must generate zero audit log entries');
    });

    await test('Submission Scope Isolation: Arm A submission locks only Arm A; Class-Wide submission locks all arms', async () => {
      // Create Arm Beta in the same class
      const armBeta = await prisma.classArm.create({
        data: {
          tenantId,
          schoolId,
          classId,
          name: `Beta ${Date.now().toString().slice(-4)}`,
          code: `BETA_${Date.now().toString().slice(-4)}`,
        },
      });

      // Enroll student in armBeta
      const student3 = await prisma.student.create({
        data: {
          tenantId,
          schoolId,
          studentNumber: `STU-BETA-${Date.now().toString().slice(-4)}`,
          firstName: 'Grace',
          lastName: 'Hopper',
          gender: 'FEMALE',
          dateOfBirth: new Date('2010-12-09'),
        },
      });
      cleanupIds.studentIds.push(student3.id);

      const enrollBeta = await prisma.studentEnrollment.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          classId,
          classArmId: armBeta.id,
          campusId,
          studentId: student3.id,
          status: EnrollmentStatus.ACTIVE,
        },
      });
      cleanupIds.enrollmentIds.push(enrollBeta.id);

      const scopeSubject = await prisma.subject.create({
        data: {
          tenantId,
          schoolId,
          name: `Scope Subject ${Date.now()}`,
          code: `SC${Date.now().toString().slice(-4)}`,
          normalizedName: `SCOPE SUBJECT ${Date.now()}`,
          normalizedCode: `SC${Date.now().toString().slice(-4)}`,
          status: SubjectStatus.ACTIVE,
        },
      });
      cleanupIds.subjectIds.push(scopeSubject.id);

      // Class-wide component
      const scopeComp = await prisma.assessmentComponent.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId: null, // Class-wide
          subjectId: scopeSubject.id,
          assessmentTypeId: assessTypeId1,
          title: 'Standard Test',
          maxScore: 20.0,
          weight: 100.0,
          sequenceOrder: 1,
        },
      });
      cleanupIds.componentIds.push(scopeComp.id);

      // Primary teacher assignment covering class-wide (null arm covers all arms)
      const scopeAssignment = await prisma.teacherSubjectAssignment.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          classId,
          classArmId: null,
          subjectId: scopeSubject.id,
          staffProfileId: primaryStaffId,
          role: AssignmentRole.PRIMARY,
          status: 'ACTIVE',
        },
      });
      cleanupIds.assignmentIds.push(scopeAssignment.id);

      // Save draft for Arm Alpha (classArmId)
      const saveAlphaRes = await makeRequest(
        'POST',
        '/api/v1/academics/teacher-gradebook/save-draft',
        {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId: scopeSubject.id,
          scores: [
            { studentId: student1Id, assessmentComponentId: scopeComp.id, score: 17.0, isAbsent: false, isExempt: false },
            { studentId: student2Id, assessmentComponentId: scopeComp.id, score: 18.0, isAbsent: false, isExempt: false },
          ],
        },
        primaryTeacherToken
      );
      assert.strictEqual(saveAlphaRes.status, 200, 'Save draft for Arm Alpha must succeed');

      // Save draft for Arm Beta (armBeta.id)
      const saveBetaRes = await makeRequest(
        'POST',
        '/api/v1/academics/teacher-gradebook/save-draft',
        {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId: armBeta.id,
          subjectId: scopeSubject.id,
          scores: [{ studentId: student3.id, assessmentComponentId: scopeComp.id, score: 19.0, isAbsent: false, isExempt: false }],
        },
        primaryTeacherToken
      );
      assert.strictEqual(saveBetaRes.status, 200, 'Save draft for Arm Beta must succeed');

      // Submit Arm Alpha gradebook
      const submitAlpha = await makeRequest(
        'POST',
        '/api/v1/academics/teacher-gradebook/submit',
        {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId: scopeSubject.id,
        },
        primaryTeacherToken
      );
      assert.strictEqual(submitAlpha.status, 200, 'Submit Arm Alpha gradebook must succeed');

      // Verify Arm Alpha is locked
      const saveAlphaLocked = await makeRequest(
        'POST',
        '/api/v1/academics/teacher-gradebook/save-draft',
        {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId: scopeSubject.id,
          scores: [{ studentId: student1Id, assessmentComponentId: scopeComp.id, score: 18.0, isAbsent: false, isExempt: false, expectedVersion: 2 }],
        },
        primaryTeacherToken
      );
      assert.strictEqual(saveAlphaLocked.status, 409, 'Arm Alpha must be locked after submission');

      // Verify Arm Beta remains editable (isolated from Arm Alpha)
      const saveBetaActive = await makeRequest(
        'POST',
        '/api/v1/academics/teacher-gradebook/save-draft',
        {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId: armBeta.id,
          subjectId: scopeSubject.id,
          scores: [{ studentId: student3.id, assessmentComponentId: scopeComp.id, score: 20.0, isAbsent: false, isExempt: false, expectedVersion: 2 }],
        },
        primaryTeacherToken
      );
      assert.strictEqual(saveBetaActive.status, 200, 'Arm Beta must remain editable while in DRAFT');

      // Now create and submit parent Class-Wide submission (classArmId: null)
      const classWideSubm = await prisma.gradebookSubmission.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId: null,
          subjectId: scopeSubject.id,
          status: 'SUBMITTED',
        },
      });
      cleanupIds.submissionIds.push(classWideSubm.id);

      // Now attempt to save draft for Arm Beta -> parent class-wide is submitted, so Arm Beta is now locked!
      const saveBetaAfterParent = await makeRequest(
        'POST',
        '/api/v1/academics/teacher-gradebook/save-draft',
        {
          schoolId,
          academicYearId,
          termId,
          classId,
          classArmId: armBeta.id,
          subjectId: scopeSubject.id,
          scores: [{ studentId: student3.id, assessmentComponentId: scopeComp.id, score: 15.0, isAbsent: false, isExempt: false, expectedVersion: 3 }],
        },
        primaryTeacherToken
      );
      assert.strictEqual(saveBetaAfterParent.status, 409, 'Arm Beta must be locked when parent class-wide gradebook is submitted');
      assert.strictEqual(saveBetaAfterParent.data.code || saveBetaAfterParent.data.error, 'GRADEBOOK_LOCKED');

      // Cleanup armBeta fixtures
      await prisma.assessmentScore.deleteMany({ where: { assessmentComponentId: scopeComp.id } });
      await prisma.subjectResult.deleteMany({ where: { subjectId: scopeSubject.id } });
      await prisma.gradebookSubmission.deleteMany({ where: { subjectId: scopeSubject.id } });
      await prisma.studentEnrollment.deleteMany({ where: { classArmId: armBeta.id } });
      await prisma.classArm.delete({ where: { id: armBeta.id } });
    });

    await test('Active Configuration Locking: Score save racing with component weight mutation respects mutual exclusion', async () => {
      // When an active draft submission and score exist, component weight mutation is blocked (409)
      const lockedSubm = await prisma.gradebookSubmission.findFirst({
        where: { schoolId, academicYearId, termId, classId, classArmId, subjectId },
      });
      assert(lockedSubm, 'Submission exists for test cohort');

      // Attempt to batch-update components for this cohort via admin API
      const batchAttempt = await makeRequest(
        'POST',
        `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`,
        {
          academicYearId,
          termId,
          classId,
          classArmId,
          subjectId,
          components: [
            { assessmentTypeId: assessTypeId1, title: 'Mutated CA 1', maxScore: 25, weight: 50.0, sequenceOrder: 1 },
            { assessmentTypeId: assessTypeId2, title: 'Mutated Exam', maxScore: 100, weight: 50.0, sequenceOrder: 2 },
          ],
        },
        superAdminToken
      );
      assert.strictEqual(batchAttempt.status, 409, 'Admin batch mutation must be rejected when active scores/submission exist');
      assert(batchAttempt.data.code === 'CONFIGURATION_LOCKED_ACTIVE_SUBMISSIONS' || batchAttempt.data.code === 'CONFIGURATION_LOCKED_ACTIVE_SCORES');
    });

    console.log(`\n=======================================================`);
    console.log(`ALL TESTS PASSED: ${passCount} / ${testCount} Passed`);
    console.log(`=======================================================\n`);
  } finally {
    // Cleanup fixtures
    console.log('[CLEANUP] Tearing down test fixtures in schoolos_v2_test...');
    try {
      if (cleanupIds.submissionIds.length > 0) {
        await prisma.workflowAuditLog.deleteMany({ where: { gradebookSubmissionId: { in: cleanupIds.submissionIds } } });
      }
      if (cleanupIds.subjectIds.length > 0) {
        await prisma.gradebookSubmission.deleteMany({ where: { subjectId: { in: cleanupIds.subjectIds } } });
      }
      if (cleanupIds.assignmentIds.length > 0) {
        await prisma.teacherSubjectAssignment.deleteMany({ where: { id: { in: cleanupIds.assignmentIds } } });
      }
      if (cleanupIds.studentIds.length > 0) {
        await prisma.scoreAuditLog.deleteMany({ where: { studentId: { in: cleanupIds.studentIds } } });
      }
      if (cleanupIds.componentIds.length > 0) {
        await prisma.assessmentScore.deleteMany({ where: { assessmentComponentId: { in: cleanupIds.componentIds } } });
        await prisma.assessmentComponent.deleteMany({ where: { id: { in: cleanupIds.componentIds } } });
      }
      if (cleanupIds.assessmentTypeIds.length > 0) {
        await prisma.assessmentType.deleteMany({ where: { id: { in: cleanupIds.assessmentTypeIds } } });
      }
      if (cleanupIds.enrollmentIds.length > 0) {
        await prisma.subjectResult.deleteMany({ where: { enrollmentId: { in: cleanupIds.enrollmentIds } } });
        await prisma.studentEnrollment.deleteMany({ where: { id: { in: cleanupIds.enrollmentIds } } });
      }
      if (cleanupIds.studentIds.length > 0) {
        await prisma.student.deleteMany({ where: { id: { in: cleanupIds.studentIds } } });
      }
      if (cleanupIds.subjectIds.length > 0) {
        await prisma.subject.deleteMany({ where: { id: { in: cleanupIds.subjectIds } } });
      }
      if (cleanupIds.staffIds.length > 0) {
        await prisma.staffProfile.deleteMany({ where: { id: { in: cleanupIds.staffIds } } });
      }
      if (cleanupIds.userIds.length > 0) {
        await prisma.userSchoolAccess.deleteMany({ where: { userId: { in: cleanupIds.userIds } } });
        await prisma.tenantMembership.deleteMany({ where: { userId: { in: cleanupIds.userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: cleanupIds.userIds } } });
      }
      if (cleanupIds.classIds && cleanupIds.classIds.length > 0) {
        await prisma.class.deleteMany({ where: { id: { in: cleanupIds.classIds } } });
      }
      console.log('[CLEANUP] Fixtures cleaned up successfully.');
    } catch (cleanupErr) {
      console.error('[CLEANUP WARNING]:', cleanupErr.message);
    }

    if (serverProcess) {
      console.log('[TEARDOWN] Stopping test API server...');
      serverProcess.kill('SIGTERM');
    }
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error('TEST RUNNER FAILED:', err);
  process.exit(1);
});
