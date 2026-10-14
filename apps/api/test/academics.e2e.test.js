/**
 * SchoolOS Academic Structure Vertical Slice E2E Test Suite
 * Pinned Port: 3005 (schoolOS-v2 NestJS API)
 * Dedicated Database: schoolos_v2_dev
 */

const http = require('http');
const assert = require('assert');
const { spawn } = require('child_process');
const path = require('path');

const API_BASE = 'http://localhost:3005';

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
  console.log('=== STARTING ACADEMIC STRUCTURE VERTICAL SLICE E2E TESTS ===\n');

  let serverProcess = null;
  const isRunning = await new Promise((resolve) => {
    const req = http.get('http://localhost:3005/api/v1/auth/me', () => resolve(true));
    req.on('error', () => resolve(false));
    req.setTimeout(1000, () => { req.destroy(); resolve(false); });
  });

  if (isRunning) {
    console.log('[SETUP] Reusing existing API Server on http://localhost:3005...\n');
  } else {
    console.log('[SETUP] Launching NestJS API on http://localhost:3005...');
    serverProcess = spawn('node', ['dist/main.js'], {
      cwd: path.resolve(__dirname, '..'),
      env: {
        ...process.env,
        PORT: '3005',
        DATABASE_URL: 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev',
        JWT_SECRET: 'schoolos-v2-local-dev-secret-key-32charsmin!',
        JWT_EXPIRES_IN: '15m',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    serverProcess.stderr.on('data', () => {});

    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Server start timed out')), 25000);
      serverProcess.stdout.on('data', (d) => {
        const msg = d.toString();
        if (msg.includes('Listening on http://localhost:3005') || msg.includes('Nest application successfully started')) {
          clearTimeout(timeout);
          console.log('[SETUP] API Server is ready!\n');
          resolve();
        }
      });
      serverProcess.on('error', reject);
    });
  }

  const runSuffix = Math.floor(Math.random() * 8999 + 1000).toString();
  let passed = 0;
  let total = 0;

  async function test(name, fn) {
    total++;
    try {
      await fn();
      console.log(`  ✓ [${total}] PASS: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ✗ [${total}] FAIL: ${name}`);
      console.error('    Error:', err.message);
      throw err;
    }
  }

  try {
    let tenantAdminToken = '';
    let campusTeacherToken = '';
    let highSchoolId = '';
    let elemSchoolId = '';
    let northCampusId = '';
    let currentYearId = '';

    // -------------------------------------------------------------------------
    // SETUP: Authenticate and Discover IDs
    // -------------------------------------------------------------------------
    await test('Authenticate Tenant Admin and discover High School & Elementary School', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'tenant.admin@schoolos.test',
        password: 'Password123!'
      });
      assert.strictEqual(loginRes.status, 200);
      tenantAdminToken = loginRes.data.data.accessToken;

      const wsRes = await makeRequest('GET', '/api/v1/auth/workspaces', null, tenantAdminToken);
      assert.strictEqual(wsRes.status, 200);
      const tenantWs = wsRes.data.data.find(w => w.slug === 'demo-academy');
      assert.ok(tenantWs);

      const hs = tenantWs.schools.find(s => s.schoolCode === 'DHS');
      const es = tenantWs.schools.find(s => s.schoolCode === 'DES');
      assert.ok(hs, 'High school found');
      assert.ok(es, 'Elementary school found');
      highSchoolId = hs.schoolId;
      elemSchoolId = es.schoolId;

      const north = hs.campuses.find(c => c.campusCode === 'NORTH');
      assert.ok(north, 'North campus found');
      northCampusId = north.campusId;
    });

    await test('Authenticate Campus Teacher (restricted to North Wing)', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'campus.teacher@schoolos.test',
        password: 'Password123!'
      });
      assert.strictEqual(loginRes.status, 200);
      campusTeacherToken = loginRes.data.data.accessToken;
    });

    // -------------------------------------------------------------------------
    // TEST 1: Academic Years Retrieval
    // -------------------------------------------------------------------------
    await test('GET /academics/years retrieves seeded Academic Session', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/years?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      const years = res.data.data;
      assert.ok(Array.isArray(years));
      assert.ok(years.length >= 1);
      const currentYear = years.find(y => y.code === '2026-2027');
      assert.ok(currentYear);
      assert.strictEqual(currentYear.isCurrent, true);
      currentYearId = currentYear.id;
    });

    // -------------------------------------------------------------------------
    // TEST 2: Academic Year Creation
    // -------------------------------------------------------------------------
    let createdYearId = '';
    await test('POST /academics/years creates a new future Academic Year', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/years?schoolId=${highSchoolId}`, {
        name: '2027/2028 Academic Session',
        code: 'YR-' + runSuffix,
        startDate: '2027-09-01T00:00:00.000Z',
        endDate: '2028-07-20T00:00:00.000Z',
        isCurrent: false
      }, tenantAdminToken);
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.code, 'YR-' + runSuffix);
      createdYearId = res.data.data.id;
    });

    // -------------------------------------------------------------------------
    // TEST 3: Switch Current Academic Year
    // -------------------------------------------------------------------------
    await test('POST /academics/years/:id/set-current sets active session', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/years/${createdYearId}/set-current?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.isCurrent, true);

      // Restore 2026-2027 as current
      await makeRequest('POST', `/api/v1/academics/years/${currentYearId}/set-current?schoolId=${highSchoolId}`, null, tenantAdminToken);
    });

    // -------------------------------------------------------------------------
    // TEST 4: Academic Terms Retrieval & Creation
    // -------------------------------------------------------------------------
    await test('GET /academics/terms and POST /academics/terms manage school terms', async () => {
      const listRes = await makeRequest('GET', `/api/v1/academics/terms?schoolId=${highSchoolId}&academicYearId=${currentYearId}`, null, tenantAdminToken);
      assert.strictEqual(listRes.status, 200);
      assert.ok(listRes.data.data.length >= 2);

      // Create Third Term
      const createRes = await makeRequest('POST', `/api/v1/academics/terms?schoolId=${highSchoolId}`, {
        academicYearId: currentYearId,
        name: 'Third Term',
        code: 'T3-' + runSuffix,
        startDate: '2027-04-25T00:00:00.000Z',
        endDate: '2027-07-20T00:00:00.000Z',
        isCurrent: false
      }, tenantAdminToken);
      assert.strictEqual(createRes.status, 201);
      assert.strictEqual(createRes.data.data.code, 'T3-' + runSuffix);
    });

    // -------------------------------------------------------------------------
    // TEST 5: Classes Retrieval & Creation
    // -------------------------------------------------------------------------
    let createdClassId = '';
    await test('GET /academics/classes and POST /academics/classes manage academic grades', async () => {
      const listRes = await makeRequest('GET', `/api/v1/academics/classes?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(listRes.status, 200);
      assert.ok(listRes.data.data.some(c => c.code === 'SS1'));

      // Create new Class
      const createRes = await makeRequest('POST', `/api/v1/academics/classes?schoolId=${highSchoolId}`, {
        name: 'Senior Secondary 3',
        code: 'C3-' + runSuffix,
        displayOrder: 3
      }, tenantAdminToken);
      assert.strictEqual(createRes.status, 201);
      assert.strictEqual(createRes.data.data.code, 'C3-' + runSuffix);
      createdClassId = createRes.data.data.id;
    });

    // -------------------------------------------------------------------------
    // TEST 6: Class Arms Retrieval & Creation with Campus Binding
    // -------------------------------------------------------------------------
    await test('POST /academics/classes/:classId/arms binds arm to specific campus', async () => {
      const armRes = await makeRequest('POST', `/api/v1/academics/classes/${createdClassId}/arms?schoolId=${highSchoolId}`, {
        name: 'Sapphire',
        code: 'ARM-' + runSuffix,
        capacity: 32,
        campusId: northCampusId // High School North Wing
      }, tenantAdminToken);
      assert.strictEqual(armRes.status, 201);
      assert.strictEqual(armRes.data.data.code, 'ARM-' + runSuffix);
      assert.strictEqual(armRes.data.data.campusId, northCampusId);

      // Verify arm list
      const listRes = await makeRequest('GET', `/api/v1/academics/classes/${createdClassId}/arms?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(listRes.status, 200);
      assert.strictEqual(listRes.data.data.length, 1);
      assert.strictEqual(listRes.data.data[0].campus.code, 'NORTH');
    });

    // -------------------------------------------------------------------------
    // TEST 7: Campuses Retrieval & Extension
    // -------------------------------------------------------------------------
    await test('GET /academics/campuses and POST /academics/campuses manage school campuses', async () => {
      const listRes = await makeRequest('GET', `/api/v1/academics/campuses?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(listRes.status, 200);
      assert.ok(listRes.data.data.length >= 2);

      const createRes = await makeRequest('POST', `/api/v1/academics/campuses?schoolId=${highSchoolId}`, {
        name: 'High School East Wing',
        code: 'CMP-' + runSuffix
      }, tenantAdminToken);
      assert.strictEqual(createRes.status, 201);
      assert.strictEqual(createRes.data.data.code, 'CMP-' + runSuffix);
    });

    // -------------------------------------------------------------------------
    // TEST 8: NEGATIVE TEST - Unauthorized School Access Rejection (403)
    // -------------------------------------------------------------------------
    await test('Server rejects mutation on school where user lacks authorization (403)', async () => {
      // Campus teacher is NOT authorized for Demo Elementary School
      const res = await makeRequest('POST', `/api/v1/academics/classes?schoolId=${elemSchoolId}`, {
        name: 'Primary 1',
        code: 'PR1'
      }, campusTeacherToken);
      assert.strictEqual(res.status, 403, 'Must reject unauthorized school modification');
    });

    // -------------------------------------------------------------------------
    // TEST 9: NEGATIVE TEST - Cross-School Relational Violation (400)
    // -------------------------------------------------------------------------
    await test('Server rejects assigning campus from another school to an arm (400)', async () => {
      // Get Elementary School campus
      const elemCampusesRes = await makeRequest('GET', `/api/v1/academics/campuses?schoolId=${elemSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(elemCampusesRes.status, 200);
      const elemCampus = elemCampusesRes.data.data.find(c => c.code === 'PRIMARY');
      assert.ok(elemCampus);

      // Attempt to assign Elementary campus to High School Class Arm
      const badArmRes = await makeRequest('POST', `/api/v1/academics/classes/${createdClassId}/arms?schoolId=${highSchoolId}`, {
        name: 'Mismatched Arm',
        code: 'SS3-BAD',
        campusId: elemCampus.id // Elementary Campus in High School!
      }, tenantAdminToken);
      assert.strictEqual(badArmRes.status, 400, 'Cross-school campus assignment must be rejected with 400');
    });

    // -------------------------------------------------------------------------
    // TEST 10: NEGATIVE TEST - Unauthenticated Route Access (401)
    // -------------------------------------------------------------------------
    await test('Unauthenticated requests without Bearer token return 401', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/years?schoolId=${highSchoolId}`);
      assert.strictEqual(res.status, 401);
    });

    console.log(`\n===============================================================`);
    console.log(`ALL ${passed}/${total} ACADEMIC STRUCTURE E2E TESTS PASSED!`);
    console.log(`===============================================================\n`);

  } finally {
    if (serverProcess) {
      serverProcess.kill();
    }
  }
}

runTests().then(() => process.exit(0)).catch((err) => {
  console.error('\nE2E SUITE FAILED:', err);
  process.exit(1);
});
