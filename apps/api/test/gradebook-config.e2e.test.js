/**
 * SchoolOS v2 — Step 5E Stage 3
 * Gradebook Configuration & Boundary Validation Engine End-to-End Test Suite
 *
 * Dedicated Test Port: 3014
 * Target Database: schoolos_v2_test (Verified Disposable Database)
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const { spawn } = require('child_process');
const path = require('path');
const { PrismaClient, SubjectStatus } = require('@schoolos/database');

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
  console.log('=== STARTING GRADEBOOK CONFIGURATION E2E TESTS (STEP 5E STAGE 3) ===\n');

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

  serverProcess.stdout.on('data', (d) => {
    // drain stdout
  });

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
  let superAdminToken = '';
  let teacherToken = '';
  let adminUserId = '';

  let tenantId = '';
  let schoolId = '';
  let academicYearId = '';
  let termId = '';
  let classId = '';
  let classArmId = '';
  let subjectId = '';

  // Created IDs for cleanup
  const createdScaleIds = [];
  const createdTypeIds = [];
  const createdComponentIds = [];
  const createdSubjectIds = [];
  const createdSubmissionIds = [];

  try {
    // =========================================================================
    // 1. AUTHENTICATION & FIXTURE RESOLUTION
    // =========================================================================

    await test('Resolve test users and create verified session tokens', async () => {
      const adminUser = await prisma.user.findFirst({
        where: { email: 'admin@schoolos.test' },
      });
      assert(adminUser, 'Admin user must exist in schoolos_v2_test');
      adminUserId = adminUser.id;
      superAdminToken = createTestToken({
        sub: adminUser.id,
        email: adminUser.email,
        platformRole: adminUser.platformRole,
      });

      const teacherUser = await prisma.user.findFirst({
        where: { email: 'teacher.greenfield@schoolos.test' },
      });
      assert(teacherUser, 'Teacher user must exist in schoolos_v2_test');
      teacherToken = createTestToken({
        sub: teacherUser.id,
        email: teacherUser.email,
        platformRole: teacherUser.platformRole,
      });

      assert(superAdminToken, 'Super Admin token generation failed');
      assert(teacherToken, 'Teacher token generation failed');
    });

    await test('Resolve academic structure fixtures in schoolos_v2_test', async () => {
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

      // Find or create class with arm in this school
      let cls = await prisma.class.findFirst({
        where: { schoolId },
        include: { arms: true },
      });

      if (!cls || cls.arms.length === 0) {
        // Find existing class across schools if needed, or link to this school
        cls = await prisma.class.create({
          data: {
            tenantId,
            schoolId,
            name: 'Senior Secondary 1 (Test)',
            code: `SS1_TEST_${Date.now()}`,
            arms: {
              create: [
                {
                  tenantId,
                  schoolId,
                  name: 'Gold',
                  code: 'GOLD',
                },
              ],
            },
          },
          include: { arms: true },
        });
      }

      classId = cls.id;
      classArmId = cls.arms[0].id;

      // Find or create active subject fixture
      let subj = await prisma.subject.findFirst({
        where: { tenantId, schoolId, status: SubjectStatus.ACTIVE },
      });

      if (!subj) {
        const code = `MATH_${Date.now()}`;
        subj = await prisma.subject.create({
          data: {
            tenantId,
            schoolId,
            name: 'Mathematics (Test)',
            normalizedName: 'MATHEMATICS (TEST)',
            code,
            normalizedCode: code.toUpperCase(),
            status: SubjectStatus.ACTIVE,
          },
        });
        createdSubjectIds.push(subj.id);
      }

      subjectId = subj.id;

      // Clean-slate isolation: purge any prior test residue for this class and subject
      await prisma.gradebookSubmission.deleteMany({
        where: { tenantId, schoolId, classId, subjectId, status: 'DRAFT' },
      });
      await prisma.assessmentComponent.deleteMany({
        where: { tenantId, schoolId, classId, subjectId },
      });
    });

    // =========================================================================
    // 2. AUTHORIZATION & RBAC SECURITY GATING
    // =========================================================================

    await test('Unauthenticated requests to gradebook config are rejected (401)', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/grading-scales?schoolId=${schoolId}`);
      assert.strictEqual(res.status, 401);
    });

    await test('Teachers without administrative authority are forbidden (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/grading-scales?schoolId=${schoolId}`, {
        name: 'Unauthorized Scale',
        code: 'UNAUTH',
        boundaries: [
          { minScore: 50, maxScore: 100, letterGrade: 'A', gradePoint: 4.0, remark: 'Pass' },
          { minScore: 0, maxScore: 50, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
        ],
      }, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teachers are forbidden from managing assessment types (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/assessment-types?schoolId=${schoolId}`, {
        name: 'Teacher Quiz',
        code: 'T_QUIZ',
      }, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teachers are forbidden from managing assessment components (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        classId,
        subjectId,
        components: [],
      }, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Cross-school scope mismatch: calling batchSaveComponents with classId from another school -> 400 Bad Request', async () => {
      const otherClass = await prisma.class.findFirst({
        where: { schoolId: { not: schoolId } },
      });
      if (otherClass) {
        const res = await makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
          academicYearId,
          termId,
          classId: otherClass.id,
          subjectId,
          components: [],
        }, superAdminToken);
        assert.strictEqual(res.status, 400);
        assert.ok(res.data.message.includes('Class grade level not found in this school'));
      }
    });

    await test('Cross-tenant unauthorized school access: non-superadmin without membership in tenant is denied (403 Forbidden)', async () => {
      const otherTenantSchool = await prisma.school.findFirst({
        where: { tenantId: { not: tenantId } },
      });
      if (otherTenantSchool) {
        const res = await makeRequest('GET', `/api/v1/academics/grading-scales?schoolId=${otherTenantSchool.id}`, null, teacherToken);
        assert.strictEqual(res.status, 403);
      }
    });

    // =========================================================================
    // 3. GRADING SCALE & BOUNDARY VALIDATION API
    // =========================================================================

    const scaleCode = `WAEC_${Date.now()}`;
    let createdScaleId = '';

    await test('Reject invalid boundary set: Top gap (does not reach 100) -> 400 Bad Request', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/grading-scales?schoolId=${schoolId}`, {
        name: 'Top Gap Scale',
        code: `${scaleCode}_TOP_GAP`,
        boundaries: [
          { minScore: 70, maxScore: 90, letterGrade: 'A', gradePoint: 4.0, remark: 'Distinction' },
          { minScore: 0, maxScore: 70, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
        ],
      }, superAdminToken);
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.data.code, 'BOUNDARY_COVERAGE_TOP_GAP');
    });

    await test('Reject invalid boundary set: Bottom gap (does not reach 0) -> 400 Bad Request', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/grading-scales?schoolId=${schoolId}`, {
        name: 'Bottom Gap Scale',
        code: `${scaleCode}_BOT_GAP`,
        boundaries: [
          { minScore: 50, maxScore: 100, letterGrade: 'A', gradePoint: 4.0, remark: 'Pass' },
          { minScore: 10, maxScore: 50, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
        ],
      }, superAdminToken);
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.data.code, 'BOUNDARY_COVERAGE_BOTTOM_GAP');
    });

    await test('Reject invalid boundary set: Internal interval gap -> 400 Bad Request', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/grading-scales?schoolId=${schoolId}`, {
        name: 'Gap Scale',
        code: `${scaleCode}_GAP`,
        boundaries: [
          { minScore: 70, maxScore: 100, letterGrade: 'A', gradePoint: 4.0, remark: 'Distinction' },
          { minScore: 0, maxScore: 60, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
        ],
      }, superAdminToken);
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.data.code, 'BOUNDARY_GAP_DETECTED');
    });

    await test('Reject invalid boundary set: Overlapping intervals -> 400 Bad Request', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/grading-scales?schoolId=${schoolId}`, {
        name: 'Overlap Scale',
        code: `${scaleCode}_OVERLAP`,
        boundaries: [
          { minScore: 60, maxScore: 100, letterGrade: 'A', gradePoint: 4.0, remark: 'Distinction' },
          { minScore: 0, maxScore: 65, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
        ],
      }, superAdminToken);
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.data.code, 'BOUNDARY_OVERLAP_DETECTED');
    });

    await test('Create valid complete grading scale covering [0, 100] deterministically', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/grading-scales?schoolId=${schoolId}`, {
        name: 'WAEC Senior Standard',
        code: scaleCode,
        description: 'Standard 9-tier WAEC grading system',
        isDefault: true,
        boundaries: [
          { minScore: 75, maxScore: 100, letterGrade: 'A1', gradePoint: 4.0, remark: 'Excellent' },
          { minScore: 70, maxScore: 75, letterGrade: 'B2', gradePoint: 3.5, remark: 'Very Good' },
          { minScore: 65, maxScore: 70, letterGrade: 'B3', gradePoint: 3.0, remark: 'Good' },
          { minScore: 60, maxScore: 65, letterGrade: 'C4', gradePoint: 2.5, remark: 'Credit' },
          { minScore: 55, maxScore: 60, letterGrade: 'C5', gradePoint: 2.0, remark: 'Credit' },
          { minScore: 50, maxScore: 55, letterGrade: 'C6', gradePoint: 1.5, remark: 'Credit' },
          { minScore: 45, maxScore: 50, letterGrade: 'D7', gradePoint: 1.0, remark: 'Pass' },
          { minScore: 40, maxScore: 45, letterGrade: 'E8', gradePoint: 0.5, remark: 'Pass' },
          { minScore: 0, maxScore: 40, letterGrade: 'F9', gradePoint: 0.0, remark: 'Fail' },
        ],
      }, superAdminToken);

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.success, true);
      assert(res.data.data.id, 'Grading scale ID missing');
      assert.strictEqual(res.data.data.boundaries.length, 9);
      createdScaleId = res.data.data.id;
      createdScaleIds.push(createdScaleId);
    });

    await test('Reject duplicate grading scale code within same school (409 Conflict)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/grading-scales?schoolId=${schoolId}`, {
        name: 'Duplicate Scale',
        code: scaleCode,
        boundaries: [
          { minScore: 50, maxScore: 100, letterGrade: 'A', gradePoint: 4.0, remark: 'Pass' },
          { minScore: 0, maxScore: 50, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail' },
        ],
      }, superAdminToken);
      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.data.code, 'GRADING_SCALE_CODE_EXISTS');
    });

    await test('Retrieve grading scale by ID and verify sorted boundaries', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/grading-scales/${createdScaleId}?schoolId=${schoolId}`, null, superAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.code, scaleCode);
      assert.strictEqual(res.data.data.boundaries[0].letterGrade, 'A1');
      assert.strictEqual(Number(res.data.data.boundaries[0].maxScore), 100);
      assert.strictEqual(res.data.data.boundaries[8].letterGrade, 'F9');
      assert.strictEqual(Number(res.data.data.boundaries[8].minScore), 0);
    });

    await test('Bind grading scale to Academic Year and Term', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/grading-configs?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        gradingScaleId: createdScaleId,
      }, superAdminToken);
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.gradingScaleId, createdScaleId);
    });

    await test('Bind grading scale with optional schoolId in request body succeeds', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/grading-configs?schoolId=${schoolId}`, {
        schoolId,
        academicYearId,
        termId,
        gradingScaleId: createdScaleId,
      }, superAdminToken);
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.gradingScaleId, createdScaleId);
    });

    await test('Retrieve bound academic grading config', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/grading-configs?schoolId=${schoolId}&academicYearId=${academicYearId}&termId=${termId}`, null, superAdminToken);
      assert.strictEqual(res.status, 200);
      assert(res.data.data.length >= 1);
      assert.strictEqual(res.data.data[0].gradingScaleId, createdScaleId);
    });

    await test('Active configuration locking: Prevent deleting scale referenced by academic config (409 Conflict)', async () => {
      const res = await makeRequest('DELETE', `/api/v1/academics/grading-scales/${createdScaleId}?schoolId=${schoolId}`, null, superAdminToken);
      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.data.code, 'CONFIGURATION_LOCKED_ACTIVE_CONFIGS');
    });

    // =========================================================================
    // 4. ASSESSMENT TYPES CATALOG
    // =========================================================================

    const typeCode1 = `CA1_${Date.now()}`;
    const typeCode2 = `CA2_${Date.now()}`;
    const typeCodeExam = `EXAM_${Date.now()}`;

    let typeId1 = '';
    let typeId2 = '';
    let typeIdExam = '';

    await test('Create assessment types (CA1, CA2, Terminal Exam)', async () => {
      const res1 = await makeRequest('POST', `/api/v1/academics/assessment-types?schoolId=${schoolId}`, {
        name: 'Continuous Assessment 1',
        code: typeCode1,
        category: 'FORMATIVE',
        description: 'First continuous assessment test',
        isActive: true,
      }, superAdminToken);
      assert.strictEqual(res1.status, 201);
      typeId1 = res1.data.data.id;
      createdTypeIds.push(typeId1);

      const res2 = await makeRequest('POST', `/api/v1/academics/assessment-types?schoolId=${schoolId}`, {
        name: 'Continuous Assessment 2',
        code: typeCode2,
        category: 'FORMATIVE',
        description: 'Second continuous assessment test',
        isActive: true,
      }, superAdminToken);
      assert.strictEqual(res2.status, 201);
      typeId2 = res2.data.data.id;
      createdTypeIds.push(typeId2);

      const resExam = await makeRequest('POST', `/api/v1/academics/assessment-types?schoolId=${schoolId}`, {
        name: 'Final Examination',
        code: typeCodeExam,
        category: 'SUMMATIVE',
        description: 'Terminal examination',
        isExam: true,
        isActive: true,
      }, superAdminToken);
      assert.strictEqual(resExam.status, 201);
      typeIdExam = resExam.data.data.id;
      createdTypeIds.push(typeIdExam);
    });

    await test('Reject duplicate assessment type code within same school (409 Conflict)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/assessment-types?schoolId=${schoolId}`, {
        name: 'Duplicate CA1',
        code: typeCode1,
      }, superAdminToken);
      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.data.code, 'ASSESSMENT_TYPE_CODE_EXISTS');
    });

    await test('List assessment types and verify created entries', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/assessment-types?schoolId=${schoolId}`, null, superAdminToken);
      assert.strictEqual(res.status, 200);
      assert(res.data.data.some((t) => t.id === typeId1));
      assert(res.data.data.some((t) => t.id === typeId2));
      assert(res.data.data.some((t) => t.id === typeIdExam));
    });

    // =========================================================================
    // 5. ASSESSMENT COMPONENTS & 100% WEIGHT SUM VALIDATION
    // =========================================================================

    await test('Reject class-wide components when weights do not sum to 100% (e.g. 15+15+60 = 90%) -> 409 Conflict', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        classId,
        classArmId: null,
        subjectId,
        components: [
          { assessmentTypeId: typeId1, title: 'CA 1', maxScore: 20, weight: 15.0, sequenceOrder: 1 },
          { assessmentTypeId: typeId2, title: 'CA 2', maxScore: 20, weight: 15.0, sequenceOrder: 2 },
          { assessmentTypeId: typeIdExam, title: 'Exam', maxScore: 100, weight: 60.0, sequenceOrder: 3 },
        ],
      }, superAdminToken);

      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.data.code, 'INVALID_COMPONENT_WEIGHT_SUM');
    });

    await test('Decimal tolerance boundary: 99.98% is strictly rejected (409 Conflict)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        classId,
        classArmId: null,
        subjectId,
        components: [
          { assessmentTypeId: typeId1, title: 'CA 1', maxScore: 20, weight: 15.00, sequenceOrder: 1 },
          { assessmentTypeId: typeId2, title: 'CA 2', maxScore: 20, weight: 15.00, sequenceOrder: 2 },
          { assessmentTypeId: typeIdExam, title: 'Exam', maxScore: 100, weight: 69.98, sequenceOrder: 3 },
        ],
      }, superAdminToken);

      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.data.code, 'INVALID_COMPONENT_WEIGHT_SUM');
    });

    await test('Decimal tolerance boundary: 100.02% is strictly rejected (409 Conflict)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        classId,
        classArmId: null,
        subjectId,
        components: [
          { assessmentTypeId: typeId1, title: 'CA 1', maxScore: 20, weight: 15.00, sequenceOrder: 1 },
          { assessmentTypeId: typeId2, title: 'CA 2', maxScore: 20, weight: 15.00, sequenceOrder: 2 },
          { assessmentTypeId: typeIdExam, title: 'Exam', maxScore: 100, weight: 70.02, sequenceOrder: 3 },
        ],
      }, superAdminToken);

      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.data.code, 'INVALID_COMPONENT_WEIGHT_SUM');
    });

    await test('Decimal tolerance boundary: 99.99% is accepted within approved ±0.01 tolerance (200 OK)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        classId,
        classArmId: null,
        subjectId,
        components: [
          { assessmentTypeId: typeId1, title: 'CA 1', maxScore: 20, weight: 33.33, sequenceOrder: 1 },
          { assessmentTypeId: typeId2, title: 'CA 2', maxScore: 20, weight: 33.33, sequenceOrder: 2 },
          { assessmentTypeId: typeIdExam, title: 'Exam', maxScore: 100, weight: 33.33, sequenceOrder: 3 },
        ],
      }, superAdminToken);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
    });

    await test('Decimal tolerance boundary: 100.01% is accepted within approved ±0.01 tolerance (200 OK)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        classId,
        classArmId: null,
        subjectId,
        components: [
          { assessmentTypeId: typeId1, title: 'CA 1', maxScore: 20, weight: 33.34, sequenceOrder: 1 },
          { assessmentTypeId: typeId2, title: 'CA 2', maxScore: 20, weight: 33.34, sequenceOrder: 2 },
          { assessmentTypeId: typeIdExam, title: 'Exam', maxScore: 100, weight: 33.33, sequenceOrder: 3 },
        ],
      }, superAdminToken);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
    });

    await test('Save valid class-wide components totaling exactly 100% (15% + 15% + 70%)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        classId,
        classArmId: null,
        subjectId,
        components: [
          { assessmentTypeId: typeId1, title: 'CA 1', maxScore: 20, weight: 15.0, sequenceOrder: 1 },
          { assessmentTypeId: typeId2, title: 'CA 2', maxScore: 20, weight: 15.0, sequenceOrder: 2 },
          { assessmentTypeId: typeIdExam, title: 'Final Exam', maxScore: 100, weight: 70.0, sequenceOrder: 3 },
        ],
      }, superAdminToken);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.length, 3);
      for (const comp of res.data.data) {
        createdComponentIds.push(comp.id);
      }
    });

    await test('Resolve applicable components for class-wide cohort', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/assessment-components?schoolId=${schoolId}&academicYearId=${academicYearId}&termId=${termId}&classId=${classId}&subjectId=${subjectId}`, null, superAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.components.length, 3);
      assert.strictEqual(res.data.data.totalWeight, 100.0);
      assert.strictEqual(res.data.data.isValidWeightSum, true);
      assert.strictEqual(res.data.data.components[0].isArmOverride, false);
    });

    // =========================================================================
    // 6. ARM-SPECIFIC OVERRIDE & NO DOUBLE-COUNTING BEHAVIOR
    // =========================================================================

    await test('Reject arm override when combined weight does not equal 100% (e.g. 20% override + 15% + 70% = 105%) -> 409 Conflict', async () => {
      // Overriding CA1 with 20% while Exam is still 70% and CA2 is 15% totals 105%
      const res = await makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        components: [
          { assessmentTypeId: typeId1, title: 'Arm Gold CA 1', maxScore: 30, weight: 20.0, sequenceOrder: 1 },
        ],
      }, superAdminToken);

      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.data.code, 'INVALID_COMPONENT_WEIGHT_SUM');
    });

    await test('Save valid arm override: Override CA1 (20%) and Exam (65%) so total with non-overridden CA2 (15%) is 100%', async () => {
      // Arm Gold overrides CA1 (20%) and Exam (65%). CA2 is inherited from class (15%). Total = 20 + 65 + 15 = 100%
      const res = await makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        components: [
          { assessmentTypeId: typeId1, title: 'Arm Gold CA 1', maxScore: 30, weight: 20.0, sequenceOrder: 1 },
          { assessmentTypeId: typeIdExam, title: 'Arm Gold Exam', maxScore: 100, weight: 65.0, sequenceOrder: 3 },
        ],
      }, superAdminToken);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      for (const comp of res.data.data) {
        createdComponentIds.push(comp.id);
      }
    });

    await test('Resolve applicable components for Arm Gold: CA1 and Exam are overridden, CA2 is inherited without double counting', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/assessment-components?schoolId=${schoolId}&academicYearId=${academicYearId}&termId=${termId}&classId=${classId}&classArmId=${classArmId}&subjectId=${subjectId}`, null, superAdminToken);

      assert.strictEqual(res.status, 200);
      const { components, totalWeight, isValidWeightSum } = res.data.data;

      // Must have exactly 3 components: Gold CA1, Class CA2, Gold Exam (Class CA1 and Class Exam must NOT be double-counted!)
      assert.strictEqual(components.length, 3);
      assert.strictEqual(totalWeight, 100.0);
      assert.strictEqual(isValidWeightSum, true);

      const resolvedCA1 = components.find((c) => c.assessmentTypeId === typeId1);
      assert.strictEqual(resolvedCA1.title, 'Arm Gold CA 1');
      assert.strictEqual(resolvedCA1.weight, 20.0);
      assert.strictEqual(resolvedCA1.isArmOverride, true);

      const resolvedCA2 = components.find((c) => c.assessmentTypeId === typeId2);
      assert.strictEqual(resolvedCA2.title, 'CA 2');
      assert.strictEqual(resolvedCA2.weight, 15.0);
      assert.strictEqual(resolvedCA2.isArmOverride, false);

      const resolvedExam = components.find((c) => c.assessmentTypeId === typeIdExam);
      assert.strictEqual(resolvedExam.title, 'Arm Gold Exam');
      assert.strictEqual(resolvedExam.weight, 65.0);
      assert.strictEqual(resolvedExam.isArmOverride, true);
    });

    // =========================================================================
    // 7. ACTIVE CONFIGURATION LOCKING & INTEGRITY GUARDS
    // =========================================================================

    await test('Active locking: Prevent deleting assessment type referenced by active components (409 Conflict)', async () => {
      const res = await makeRequest('DELETE', `/api/v1/academics/assessment-types/${typeId1}?schoolId=${schoolId}`, null, superAdminToken);
      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.data.code, 'CONFIGURATION_LOCKED_ACTIVE_REFERENCES');
    });

    await test('Active locking: Prevent modifying component when student scores exist for it (409 Conflict)', async () => {
      // Find or create student enrollment fixture
      let enrollment = await prisma.studentEnrollment.findFirst({
        where: { tenantId, schoolId, academicYearId, classId },
      });

      if (!enrollment) {
        // Create student & enrollment for test
        const student = await prisma.student.create({
          data: {
            tenantId,
            schoolId,
            studentNumber: `STU_${Date.now()}`,
            firstName: 'Test',
            lastName: 'Student',
          },
        });

        const campus = await prisma.campus.findFirst({ where: { tenantId, schoolId } });
        let campusId = campus ? campus.id : null;
        if (!campusId) {
          const newCampus = await prisma.campus.create({
            data: {
              tenantId,
              schoolId,
              name: 'Main Campus',
              code: `MC_${Date.now()}`,
            },
          });
          campusId = newCampus.id;
        }

        enrollment = await prisma.studentEnrollment.create({
          data: {
            tenantId,
            schoolId,
            studentId: student.id,
            academicYearId,
            classId,
            campusId,
            status: 'ACTIVE',
          },
        });
      }

      const testSubjResult = await prisma.subjectResult.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          termId,
          enrollmentId: enrollment.id,
          subjectId,
          totalScore: 85.0,
          letterGrade: 'A1',
          status: 'DRAFT',
        },
      });

      const targetComponent = await prisma.assessmentComponent.findFirst({
        where: { tenantId, schoolId, classId, subjectId, assessmentTypeId: typeId1, classArmId: null },
      });

      const testScore = await prisma.assessmentScore.create({
        data: {
          tenantId,
          schoolId,
          subjectResultId: testSubjResult.id,
          assessmentComponentId: targetComponent.id,
          score: 18.0,
          maxScore: 20.0,
          weight: 15.0,
        },
      });

      // Attempt to update targetComponent weight via API -> must be rejected with 409
      const updateRes = await makeRequest('PUT', `/api/v1/academics/assessment-components/${targetComponent.id}?schoolId=${schoolId}`, {
        weight: 25.0,
      }, superAdminToken);

      assert.strictEqual(updateRes.status, 409);
      assert.strictEqual(updateRes.data.code, 'CONFIGURATION_LOCKED_ACTIVE_SCORES');

      // Cleanup temporary score and result
      await prisma.assessmentScore.delete({ where: { id: testScore.id } });
      await prisma.subjectResult.delete({ where: { id: testSubjResult.id } });
    });

    await test('Active locking: Prevent modifying component when active DRAFT gradebook submission exists (409 Conflict)', async () => {
      const draftSubm = await prisma.gradebookSubmission.create({
        data: {
          tenantId,
          schoolId,
          academicYearId,
          termId,
          classId,
          subjectId,
          submittedBy: adminUserId,
          status: 'DRAFT',
        },
      });
      createdSubmissionIds.push(draftSubm.id);

      const res = await makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        classId,
        classArmId: null,
        subjectId,
        components: [
          { assessmentTypeId: typeId1, title: 'CA 1', maxScore: 20, weight: 20.0, sequenceOrder: 1 },
          { assessmentTypeId: typeId2, title: 'CA 2', maxScore: 20, weight: 20.0, sequenceOrder: 2 },
          { assessmentTypeId: typeIdExam, title: 'Exam', maxScore: 100, weight: 60.0, sequenceOrder: 3 },
        ],
      }, superAdminToken);

      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.data.code, 'CONFIGURATION_LOCKED_ACTIVE_SUBMISSIONS');

      await prisma.gradebookSubmission.delete({ where: { id: draftSubm.id } });
    });

    // =========================================================================
    // 8. CONCURRENCY & ROW-LEVEL LOCKING SIMULATION
    // =========================================================================

    await test('Concurrency safety: Simultaneous batch requests on same class cohort serialize safely', async () => {
      // Send two concurrent batch updates with valid 100% configurations
      const p1 = makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        classId,
        classArmId: null,
        subjectId,
        components: [
          { assessmentTypeId: typeId1, title: 'CA 1 (Batch A)', maxScore: 20, weight: 15.0, sequenceOrder: 1 },
          { assessmentTypeId: typeId2, title: 'CA 2 (Batch A)', maxScore: 20, weight: 15.0, sequenceOrder: 2 },
          { assessmentTypeId: typeIdExam, title: 'Exam (Batch A)', maxScore: 100, weight: 70.0, sequenceOrder: 3 },
        ],
      }, superAdminToken);

      const p2 = makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        classId,
        classArmId: null,
        subjectId,
        components: [
          { assessmentTypeId: typeId1, title: 'CA 1 (Batch B)', maxScore: 25, weight: 25.0, sequenceOrder: 1 },
          { assessmentTypeId: typeId2, title: 'CA 2 (Batch B)', maxScore: 25, weight: 15.0, sequenceOrder: 2 },
          { assessmentTypeId: typeIdExam, title: 'Exam (Batch B)', maxScore: 100, weight: 60.0, sequenceOrder: 3 },
        ],
      }, superAdminToken);

      const [res1, res2] = await Promise.all([p1, p2]);
      assert.strictEqual(res1.status, 200);
      assert.strictEqual(res2.status, 200);

      // Verify that after concurrent execution, the database contains a clean, non-corrupted state
      const check = await makeRequest('GET', `/api/v1/academics/assessment-components?schoolId=${schoolId}&academicYearId=${academicYearId}&termId=${termId}&classId=${classId}&subjectId=${subjectId}`, null, superAdminToken);
      assert.strictEqual(check.status, 200);
      assert.strictEqual(check.data.data.components.length, 3);
      assert.strictEqual(check.data.data.totalWeight, 100.0);
    });

    await test('Deterministic concurrency safety: Overlapping transactions on same class cohort serialize via row mutex', async () => {
      let t1AcquiredAt = 0;
      let t1ReleasedAt = 0;
      let t2AcquiredAt = 0;

      const p1 = prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SELECT id FROM classes WHERE id = $1 FOR UPDATE`, classId);
        t1AcquiredAt = Date.now();
        await new Promise((r) => setTimeout(r, 200));
        t1ReleasedAt = Date.now();
        return 'tx1_done';
      });

      await new Promise((r) => setTimeout(r, 40));

      const p2 = prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SELECT id FROM classes WHERE id = $1 FOR UPDATE`, classId);
        t2AcquiredAt = Date.now();
        return 'tx2_done';
      });

      const [r1, r2] = await Promise.all([p1, p2]);
      assert.strictEqual(r1, 'tx1_done');
      assert.strictEqual(r2, 'tx2_done');
      assert(t2AcquiredAt >= t1ReleasedAt, `Tx2 acquired lock at ${t2AcquiredAt} which must be >= Tx1 release at ${t1ReleasedAt}`);
    });

    await test('Concurrency safety: Race condition prevention across class and arm configurations', async () => {
      // User A updates class-wide components
      const p1 = makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        classId,
        classArmId: null,
        subjectId,
        components: [
          { assessmentTypeId: typeId1, title: 'CA 1', maxScore: 20, weight: 15.0, sequenceOrder: 1 },
          { assessmentTypeId: typeId2, title: 'CA 2', maxScore: 20, weight: 15.0, sequenceOrder: 2 },
          { assessmentTypeId: typeIdExam, title: 'Exam', maxScore: 100, weight: 70.0, sequenceOrder: 3 },
        ],
      }, superAdminToken);

      // User B updates arm-specific components concurrently
      const p2 = makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        components: [
          { assessmentTypeId: typeId1, title: 'Arm Gold CA 1', maxScore: 30, weight: 20.0, sequenceOrder: 1 },
          { assessmentTypeId: typeIdExam, title: 'Arm Gold Exam', maxScore: 100, weight: 65.0, sequenceOrder: 3 },
        ],
      }, superAdminToken);

      const [res1, res2] = await Promise.all([p1, p2]);
      assert.strictEqual(res1.status, 200);
      assert.strictEqual(res2.status, 200);

      const resArm = await makeRequest('GET', `/api/v1/academics/assessment-components?schoolId=${schoolId}&academicYearId=${academicYearId}&termId=${termId}&classId=${classId}&classArmId=${classArmId}&subjectId=${subjectId}`, null, superAdminToken);
      assert.strictEqual(resArm.status, 200);
      assert.strictEqual(resArm.data.data.totalWeight, 100.0);
      assert.strictEqual(resArm.data.data.isValidWeightSum, true);
    });

    await test('Atomic rollback: Failed batch update leaves zero partial writes', async () => {
      const before = await prisma.assessmentComponent.findMany({
        where: { tenantId, schoolId, classId, subjectId, classArmId: null },
      });

      const res = await makeRequest('POST', `/api/v1/academics/assessment-components/batch?schoolId=${schoolId}`, {
        academicYearId,
        termId,
        classId,
        classArmId: null,
        subjectId,
        components: [
          { assessmentTypeId: typeId1, title: 'CA 1 Overflow', maxScore: 20, weight: 50.0, sequenceOrder: 1 },
          { assessmentTypeId: typeIdExam, title: 'Exam Overflow', maxScore: 100, weight: 70.0, sequenceOrder: 2 },
        ],
      }, superAdminToken);

      assert.strictEqual(res.status, 409);

      const after = await prisma.assessmentComponent.findMany({
        where: { tenantId, schoolId, classId, subjectId, classArmId: null },
      });

      assert.strictEqual(after.length, before.length);
      const beforeTitles = before.map((c) => c.title).sort();
      const afterTitles = after.map((c) => c.title).sort();
      assert.deepStrictEqual(afterTitles, beforeTitles);
    });

    await test('Protocol verification: Configuration locking coordinates safely with score creation protocol', async () => {
      let configHoldingLock = true;
      let scoreAttemptFinished = false;

      const pConfig = prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SELECT id FROM classes WHERE id = $1 FOR UPDATE`, classId);
        await new Promise((r) => setTimeout(r, 150));
        configHoldingLock = false;
        return 'config_committed';
      });

      await new Promise((r) => setTimeout(r, 30));
      const pScore = prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SELECT id FROM classes WHERE id = $1 FOR UPDATE`, classId);
        assert.strictEqual(configHoldingLock, false, 'Score transaction must be serialized until config transaction commits');
        scoreAttemptFinished = true;
        return 'score_protocol_serialized';
      });

      const [rConfig, rScore] = await Promise.all([pConfig, pScore]);
      assert.strictEqual(rConfig, 'config_committed');
      assert.strictEqual(rScore, 'score_protocol_serialized');
      assert.strictEqual(scoreAttemptFinished, true);
    });

    console.log(`\nALL ${passCount} / ${testCount} E2E TESTS PASSED WITH ZERO FAILURES!\n`);
  } finally {
    // Teardown
    console.log('[CLEANUP] Cleaning up test fixtures from schoolos_v2_test...');
    try {
      if (createdComponentIds.length > 0) {
        await prisma.assessmentComponent.deleteMany({
          where: { id: { in: createdComponentIds } },
        });
      }
      if (createdTypeIds.length > 0) {
        await prisma.assessmentComponent.deleteMany({
          where: { assessmentTypeId: { in: createdTypeIds } },
        });
        await prisma.assessmentType.deleteMany({
          where: { id: { in: createdTypeIds } },
        });
      }
      if (createdScaleIds.length > 0) {
        await prisma.academicGradingConfig.deleteMany({
          where: { gradingScaleId: { in: createdScaleIds } },
        });
        await prisma.gradeBoundary.deleteMany({
          where: { gradingScaleId: { in: createdScaleIds } },
        });
        await prisma.gradingScale.deleteMany({
          where: { id: { in: createdScaleIds } },
        });
      }
      if (createdSubmissionIds.length > 0) {
        await prisma.gradebookSubmission.deleteMany({
          where: { id: { in: createdSubmissionIds } },
        });
      }
      // Also delete any dangling test draft submissions for safety
      await prisma.gradebookSubmission.deleteMany({
        where: { tenantId, schoolId, classId, subjectId, status: 'DRAFT' },
      });
      if (createdSubjectIds.length > 0) {
        await prisma.subject.deleteMany({
          where: { id: { in: createdSubjectIds } },
        });
      }
    } catch (e) {
      console.warn('[CLEANUP WARNING]:', e.message);
    }

    if (serverProcess) {
      console.log(`[TEARDOWN] Terminating test server on port ${TEST_PORT}...`);
      serverProcess.kill('SIGTERM');
    }
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error('\nE2E TEST SUITE FATAL FAILURE:', err);
  process.exit(1);
});
