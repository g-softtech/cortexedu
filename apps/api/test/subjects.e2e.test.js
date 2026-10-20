/**
 * SchoolOS v2 — Phase 5D.1
 * Subject Catalog & Department Association End-to-End Test Suite
 *
 * Dedicated Test Port: 3009
 * Target Database: schoolos_v2_test (Verified Disposable Database)
 */

const http = require('http');
const assert = require('assert');
const { spawn } = require('child_process');
const path = require('path');
const { PrismaClient, SubjectStatus, DepartmentStatus } = require('@schoolos/database');

const TEST_PORT = 3009;
const API_BASE = `http://localhost:${TEST_PORT}`;
const TEST_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';

const prisma = new PrismaClient({
  datasources: {
    db: { url: TEST_DB_URL },
  },
});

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
  console.log('=== STARTING SUBJECT CATALOG & CURRICULUM API E2E TESTS (PHASE 5D.1) ===\n');

  // Verify test database connection directly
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
      req.setTimeout(1500, () => {
        req.destroy();
        resolve({ ok: false, database: null, error: 'Timeout' });
      });
    });
  }

  // Launch dedicated NestJS API on TEST_PORT (3009)
  console.log(`[SETUP] Spawning dedicated test API server on port ${TEST_PORT} against ${activeDb}...`);
  const apiEntry = path.resolve(__dirname, '../dist/main.js');

  serverProcess = spawn('node', [apiEntry], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      DATABASE_URL: TEST_DB_URL,
      NODE_ENV: 'test',
    },
    stdio: 'pipe',
  });

  serverProcess.stderr.on('data', (d) => {
    const s = d.toString();
    if (!s.includes('ExperimentalWarning')) {
      // console.error('[API Server STDERR]:', s);
    }
  });

  // Wait for server readiness
  let serverReady = false;
  for (let i = 0; i < 80; i++) {
    await new Promise((r) => setTimeout(r, 500));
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

  // Tokens & context
  let superAdminToken = '';
  let tenantAdminToken = '';
  let schoolAdminToken = '';
  let teacherToken = '';

  let tenantId = '';
  let schoolId = '';
  let otherSchoolId = '';

  // Tracked IDs for cleanup
  const createdSubjectIds = [];
  const createdDepartmentIds = [];

  try {
    // =========================================================================
    // 1. AUTHENTICATION & WORKSPACE DISCOVERY
    // =========================================================================

    await test('Authenticate Super Admin and retrieve workspaces', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'admin@schoolos.test',
        password: 'Password123!',
      });
      assert.strictEqual(loginRes.status, 200);
      superAdminToken = loginRes.data.data.accessToken;
      assert(superAdminToken, 'Super Admin access token missing');

      const wsRes = await makeRequest('GET', '/api/v1/auth/workspaces', null, superAdminToken);
      assert.strictEqual(wsRes.status, 200);
      const workspaces = wsRes.data.data;
      const tenantWs = workspaces.find((w) => w.slug === 'demo-academy') || workspaces.find((w) => w.type === 'TENANT');
      assert(tenantWs, 'Tenant workspace missing');
      tenantId = tenantWs.tenantId;
      assert(tenantWs.schools.length >= 1, 'At least 1 school required');
      schoolId = tenantWs.schools[0].schoolId;

      if (tenantWs.schools.length > 1) {
        otherSchoolId = tenantWs.schools[1].schoolId;
      }
    });

    await test('Authenticate Tenant Admin', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'tenant.admin@schoolos.test',
        password: 'Password123!',
      });
      assert.strictEqual(loginRes.status, 200);
      tenantAdminToken = loginRes.data.data.accessToken;
      assert(tenantAdminToken, 'Tenant Admin token missing');
    });

    await test('Authenticate School Admin', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'school.admin@schoolos.test',
        password: 'Password123!',
      });
      assert.strictEqual(loginRes.status, 200);
      schoolAdminToken = loginRes.data.data.accessToken;
      assert(schoolAdminToken, 'School Admin token missing');
    });

    await test('Authenticate Teacher for RBAC testing', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'campus.teacher@schoolos.test',
        password: 'Password123!',
      });
      assert.strictEqual(loginRes.status, 200);
      teacherToken = loginRes.data.data.accessToken;
      assert(teacherToken, 'Teacher token missing');
    });

    // Create active department fixture for subject linking
    const deptRes = await makeRequest('POST', `/api/v1/departments?schoolId=${schoolId}`, {
      name: `Science & ICT ${Date.now()}`,
      code: 'SCI',
      description: 'Department of Science and Information Tech',
    }, schoolAdminToken);
    assert.strictEqual(deptRes.status, 201);
    const activeDeptId = deptRes.data.data.id;
    createdDepartmentIds.push(activeDeptId);

    // Create an archived department fixture
    const archivedDeptRes = await makeRequest('POST', `/api/v1/departments?schoolId=${schoolId}`, {
      name: `Old Arts ${Date.now()}`,
      code: 'OART',
    }, schoolAdminToken);
    assert.strictEqual(archivedDeptRes.status, 201);
    const archivedDeptId = archivedDeptRes.data.data.id;
    createdDepartmentIds.push(archivedDeptId);

    const archiveDeptOp = await makeRequest('POST', `/api/v1/departments/${archivedDeptId}/archive?schoolId=${schoolId}`, null, schoolAdminToken);
    assert.strictEqual(archiveDeptOp.status, 200);

    // =========================================================================
    // 2. AUTHORIZATION & RBAC VERIFICATION
    // =========================================================================

    await test('Reject unauthenticated request to /api/v1/subjects (401)', async () => {
      const res = await makeRequest('GET', `/api/v1/subjects?schoolId=${schoolId}`);
      assert.strictEqual(res.status, 401);
    });

    await test('Reject Teacher from creating subject (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/subjects?schoolId=${schoolId}`, {
        name: 'Teacher Forbidden Math',
        code: 'TFM-101',
      }, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Reject Teacher from viewing subjects catalog (403 Forbidden)', async () => {
      const res = await makeRequest('GET', `/api/v1/subjects?schoolId=${schoolId}`, null, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Reject request without schoolId query parameter (400 Bad Request)', async () => {
      const res = await makeRequest('GET', '/api/v1/subjects', null, schoolAdminToken);
      assert.strictEqual(res.status, 400);
    });

    // =========================================================================
    // 3. SUBJECT CREATION & NORMALIZATION
    // =========================================================================

    let testSubjectId = '';

    await test('Create Subject with messy whitespace; verify normalization & department link', async () => {
      const res = await makeRequest('POST', `/api/v1/subjects?schoolId=${schoolId}`, {
        name: '   Further   Mathematics   ',
        code: '  f-mth 201  ',
        description: 'Advanced mathematics for Senior Secondary',
        departmentId: activeDeptId,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 201);
      const data = res.data.data;
      assert(data.id);
      testSubjectId = data.id;
      createdSubjectIds.push(testSubjectId);

      // Verify display and normalized values
      assert.strictEqual(data.name, 'Further Mathematics');
      assert.strictEqual(data.normalizedName, 'FURTHER MATHEMATICS');
      assert.strictEqual(data.code, 'F-MTH201');
      assert.strictEqual(data.normalizedCode, 'F-MTH201');
      assert.strictEqual(data.status, SubjectStatus.ACTIVE);
      assert.strictEqual(data.departmentId, activeDeptId);
      assert(data.department);
      assert.strictEqual(data.department.id, activeDeptId);
      assert.strictEqual(data.department.status, 'ACTIVE');
    });

    await test('Reject creating subject with empty name (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/subjects?schoolId=${schoolId}`, {
        name: '   ',
        code: 'ENG-101',
      }, schoolAdminToken);
      assert.strictEqual(res.status, 400);
    });

    await test('Reject creating subject with empty code (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/subjects?schoolId=${schoolId}`, {
        name: 'English Language',
        code: '   ',
      }, schoolAdminToken);
      assert.strictEqual(res.status, 400);
    });

    // =========================================================================
    // 4. DUPLICATE REJECTION & CONCURRENCY CONFLICT HANDLING (HTTP 409)
    // =========================================================================

    await test('Reject duplicate subject name in same school with consistent 409 Conflict', async () => {
      const res = await makeRequest('POST', `/api/v1/subjects?schoolId=${schoolId}`, {
        name: 'further mathematics', // lowercase variant
        code: 'F-MTH202',
      }, schoolAdminToken);
      assert.strictEqual(res.status, 409);
      assert(res.data.message.includes('name already exists'));
    });

    await test('Reject duplicate subject code in same school with consistent 409 Conflict', async () => {
      const res = await makeRequest('POST', `/api/v1/subjects?schoolId=${schoolId}`, {
        name: 'Additional Math',
        code: 'f-mth201', // lowercase variant
      }, schoolAdminToken);
      assert.strictEqual(res.status, 409);
      assert(res.data.message.includes('code already exists'));
    });

    await test('Concurrency Race Condition: 10 simultaneous duplicate requests produce exactly 1 success and 9 consistent 409s', async () => {
      const concurrentCode = `RACE-${Date.now()}`;
      const requests = Array.from({ length: 10 }, (_, i) =>
        makeRequest('POST', `/api/v1/subjects?schoolId=${schoolId}`, {
          name: `Concurrent Subject ${i} ${Date.now()}`,
          code: concurrentCode, // Identical code on all 10
        }, schoolAdminToken)
      );

      const results = await Promise.all(requests);
      const successes = results.filter((r) => r.status === 201);
      const conflicts = results.filter((r) => r.status === 409);

      assert.strictEqual(successes.length, 1, 'Exactly one concurrent request must succeed with 201');
      assert.strictEqual(conflicts.length, 9, 'All other 9 concurrent requests must return 409 Conflict');
      createdSubjectIds.push(successes[0].data.data.id);
    });

    // =========================================================================
    // 5. DEPARTMENT ASSIGNMENT & LIFECYCLE DECOUPLING
    // =========================================================================

    await test('Reject assigning an archived department to a new subject (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/subjects?schoolId=${schoolId}`, {
        name: `Ancient History ${Date.now()}`,
        code: `HIS-${Date.now()}`,
        departmentId: archivedDeptId,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('archived department'));
    });

    await test('Archiving a department preserves existing subject associations with [Archived] indicator', async () => {
      // 1. Create a dedicated department
      const tempDeptRes = await makeRequest('POST', `/api/v1/departments?schoolId=${schoolId}`, {
        name: `Vocational Studies ${Date.now()}`,
        code: 'VOC',
      }, schoolAdminToken);
      const tempDeptId = tempDeptRes.data.data.id;
      createdDepartmentIds.push(tempDeptId);

      // 2. Create subject linked to this department
      const vocSubRes = await makeRequest('POST', `/api/v1/subjects?schoolId=${schoolId}`, {
        name: `Carpentry & Joinery ${Date.now()}`,
        code: `CRP-${Date.now()}`,
        departmentId: tempDeptId,
      }, schoolAdminToken);
      assert.strictEqual(vocSubRes.status, 201);
      const vocSubjectId = vocSubRes.data.data.id;
      createdSubjectIds.push(vocSubjectId);

      // 3. Archive the department
      const archiveRes = await makeRequest('POST', `/api/v1/departments/${tempDeptId}/archive?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(archiveRes.status, 200);

      // 4. Fetch subject and verify department association is completely intact
      const getRes = await makeRequest('GET', `/api/v1/subjects/${vocSubjectId}?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(getRes.status, 200);
      assert.strictEqual(getRes.data.data.departmentId, tempDeptId);
      assert(getRes.data.data.department);
      assert.strictEqual(getRes.data.data.department.status, 'ARCHIVED');
    });

    await test('Explicitly clear department association using departmentId: null', async () => {
      const res = await makeRequest('PATCH', `/api/v1/subjects/${testSubjectId}?schoolId=${schoolId}`, {
        departmentId: null,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.departmentId, null);
      assert.strictEqual(res.data.data.department, null);

      // Re-assign back to activeDeptId
      const reassign = await makeRequest('PATCH', `/api/v1/subjects/${testSubjectId}?schoolId=${schoolId}`, {
        departmentId: activeDeptId,
      }, schoolAdminToken);
      assert.strictEqual(reassign.status, 200);
      assert.strictEqual(reassign.data.data.departmentId, activeDeptId);
    });

    // =========================================================================
    // 6. SUBJECT LIFECYCLE (ACTIVE <-> ARCHIVED) & FILTERING
    // =========================================================================

    await test('Default listing returns ACTIVE subjects only', async () => {
      const res = await makeRequest('GET', `/api/v1/subjects?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      const items = res.data.data.items;
      assert(items.length > 0);
      assert(items.every((s) => s.status === SubjectStatus.ACTIVE));
    });

    await test('Archive subject transitions status to ARCHIVED (200 OK)', async () => {
      const res = await makeRequest('POST', `/api/v1/subjects/${testSubjectId}/archive?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.status, SubjectStatus.ARCHIVED);
    });

    await test('Default listing now excludes the archived subject', async () => {
      const res = await makeRequest('GET', `/api/v1/subjects?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      const found = res.data.data.items.find((s) => s.id === testSubjectId);
      assert(!found, 'Archived subject must be excluded from default active list');
    });

    await test('Querying ?status=ARCHIVED returns the archived subject', async () => {
      const res = await makeRequest('GET', `/api/v1/subjects?schoolId=${schoolId}&status=ARCHIVED`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      const found = res.data.data.items.find((s) => s.id === testSubjectId);
      assert(found, 'Archived subject must be returned in status=ARCHIVED query');
    });

    await test('Unarchive subject transitions status back to ACTIVE (200 OK)', async () => {
      const res = await makeRequest('POST', `/api/v1/subjects/${testSubjectId}/unarchive?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.status, SubjectStatus.ACTIVE);
    });

    // =========================================================================
    // 7. PHYSICAL DELETION PROHIBITION
    // =========================================================================

    await test('Reject physical subject deletion with 400 Bad Request under DELETE endpoint', async () => {
      const res = await makeRequest('DELETE', `/api/v1/subjects/${testSubjectId}?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('Physical deletion of subjects is not permitted'));

      // Verify subject is still present in database
      const verify = await makeRequest('GET', `/api/v1/subjects/${testSubjectId}?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(verify.status, 200);
      assert.strictEqual(verify.data.data.id, testSubjectId);
    });

    // =========================================================================
    // 8. PAGINATION & SEARCH
    // =========================================================================

    await test('Pagination and search filtering work accurately', async () => {
      const res = await makeRequest('GET', `/api/v1/subjects?schoolId=${schoolId}&q=Further&page=1&limit=10`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      assert(res.data.data.items.length >= 1);
      assert.strictEqual(res.data.data.page, 1);
      assert.strictEqual(res.data.data.limit, 10);
      assert(res.data.data.total >= 1);
    });

  } finally {
    // Teardown API server and test fixtures
    console.log('\n[TEARDOWN] Stopping test API server...');
    if (serverProcess) {
      serverProcess.kill('SIGTERM');
    }

    console.log('[TEARDOWN] Cleaning test database fixtures on schoolos_v2_test...');
    if (createdSubjectIds.length > 0) {
      await prisma.subject.deleteMany({ where: { id: { in: createdSubjectIds } } });
    }
    if (createdDepartmentIds.length > 0) {
      await prisma.department.deleteMany({ where: { id: { in: createdDepartmentIds } } });
    }
    await prisma.$disconnect();
    console.log('[TEARDOWN] Complete.\n');
  }

  console.log(`======================================================`);
  console.log(`Subject API E2E Tests: ${passCount}/${testCount} PASSED`);
  console.log(`======================================================\n`);
}

runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Fatal E2E suite failure:', err);
    process.exit(1);
  });
