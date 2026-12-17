/**
 * SchoolOS Business Login & Tenant -> School -> Campus E2E Test Suite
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
  console.log('=== STARTING BUSINESS LOGIN & HIERARCHY E2E TESTS ===\n');

  // Launch local API server in child process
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
    let superAdminToken = '';
    let tenantAdminToken = '';
    let schoolAdminToken = '';
    let campusTeacherToken = '';

    // Cached hierarchy IDs
    let tenantId = '';
    let highSchoolId = '';
    let elemSchoolId = '';
    let campusNorthId = '';
    let campusMainId = '';

    // -------------------------------------------------------------------------
    // TEST 1: Super Admin Login (Business Login)
    // -------------------------------------------------------------------------
    await test('Valid Super Admin Login returns JWT & User metadata', async () => {
      const res = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'admin@schoolos.test',
        password: 'Password123!'
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.ok(res.data.data.accessToken);
      assert.strictEqual(res.data.data.user.email, 'admin@schoolos.test');
      assert.strictEqual(res.data.data.user.platformRole, 'SUPER_ADMIN');
      superAdminToken = res.data.data.accessToken;
    });

    // -------------------------------------------------------------------------
    // TEST 2: Super Admin /me Context & Routing
    // -------------------------------------------------------------------------
    await test('Super Admin GET /me returns SUPER_ADMIN portal routing', async () => {
      const res = await makeRequest('GET', '/api/v1/auth/me', null, superAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.platformRole, 'SUPER_ADMIN');
      assert.strictEqual(res.data.data.portalType, 'SUPER_ADMIN');
      assert.strictEqual(res.data.data.redirectUrl, '/dashboard/platform');
    });

    // -------------------------------------------------------------------------
    // TEST 3: Super Admin Workspaces Discovery (Hierarchy & Global Root)
    // -------------------------------------------------------------------------
    await test('Super Admin GET /workspaces discovers platform root and tenant hierarchies', async () => {
      const res = await makeRequest('GET', '/api/v1/auth/workspaces', null, superAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      const workspaces = res.data.data;
      assert.ok(Array.isArray(workspaces));
      assert.ok(workspaces.some(w => w.type === 'PLATFORM' && w.role === 'SUPER_ADMIN'));

      // Verify Demo Academy tenant exists in hierarchy
      const tenantWs = workspaces.find(w => w.slug === 'demo-academy');
      assert.ok(tenantWs, 'Super admin discovers demo-academy tenant');
      assert.strictEqual(tenantWs.isOrganizationWide, true);
      tenantId = tenantWs.tenantId;

      // Verify schools under tenant
      const hs = tenantWs.schools.find(s => s.schoolCode === 'DHS');
      const es = tenantWs.schools.find(s => s.schoolCode === 'DES');
      assert.ok(hs, 'High school found');
      assert.ok(es, 'Elementary school found');
      highSchoolId = hs.schoolId;
      elemSchoolId = es.schoolId;

      // Verify campuses under high school
      assert.ok(hs.campuses.length >= 2, "High school has at least 2 campuses");
      const mainCampus = hs.campuses.find(c => c.campusCode === 'MAIN');
      const northCampus = hs.campuses.find(c => c.campusCode === 'NORTH');
      assert.ok(mainCampus);
      assert.ok(northCampus);
      campusMainId = mainCampus.campusId;
      campusNorthId = northCampus.campusId;
    });

    // -------------------------------------------------------------------------
    // TEST 4: Tenant Admin Login & Organization-Wide Discovery
    // -------------------------------------------------------------------------
    await test('Tenant Admin discovers Organization-Wide access across all schools & campuses', async () => {
      const res = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'tenant.admin@schoolos.test',
        password: 'Password123!'
      });
      assert.strictEqual(res.status, 200);
      tenantAdminToken = res.data.data.accessToken;

      const wsRes = await makeRequest('GET', '/api/v1/auth/workspaces', null, tenantAdminToken);
      assert.strictEqual(wsRes.status, 200);
      const workspaces = wsRes.data.data;

      // Tenant admin has NO platform workspace
      assert.ok(!workspaces.some(w => w.type === 'PLATFORM'));

      const tWs = workspaces.find(w => w.slug === 'demo-academy');
      assert.ok(tWs);
      assert.strictEqual(tWs.isOrganizationWide, true);
      assert.strictEqual(tWs.accessLevel, 'ORGANIZATION_WIDE');
      assert.ok(tWs.schools.length >= 2, 'Tenant admin sees all schools in tenant');
      assert.ok(tWs.schools.some(s => s.schoolCode === 'DHS'));
      assert.ok(tWs.schools.some(s => s.schoolCode === 'DES'));
    });

    // -------------------------------------------------------------------------
    // TEST 5: School Admin Login & School-Wide Discovery
    // -------------------------------------------------------------------------
    await test('School Admin discovers School-Wide access to Demo High School, NO access to Elementary', async () => {
      const res = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'school.admin@schoolos.test',
        password: 'Password123!'
      });
      assert.strictEqual(res.status, 200);
      schoolAdminToken = res.data.data.accessToken;

      const wsRes = await makeRequest('GET', '/api/v1/auth/workspaces', null, schoolAdminToken);
      assert.strictEqual(wsRes.status, 200);
      const workspaces = wsRes.data.data;
      const tWs = workspaces.find(w => w.slug === 'demo-academy');
      assert.ok(tWs);
      assert.strictEqual(tWs.isOrganizationWide, false);

      // School Admin sees ONLY Demo High School
      assert.strictEqual(tWs.schools.length, 1);
      assert.strictEqual(tWs.schools[0].schoolCode, 'DHS');
      assert.strictEqual(tWs.schools[0].accessType, 'SCHOOL_WIDE');
      // Has access to ALL campuses under Demo High School
      assert.ok(tWs.schools[0].campuses.length >= 2, "School admin sees all campuses");
    });

    // -------------------------------------------------------------------------
    // TEST 6: Campus Teacher Login & Campus-Specific Discovery
    // -------------------------------------------------------------------------
    await test('Campus Teacher discovers Campus-Restricted access ONLY to North Wing', async () => {
      const res = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'campus.teacher@schoolos.test',
        password: 'Password123!'
      });
      assert.strictEqual(res.status, 200);
      campusTeacherToken = res.data.data.accessToken;

      const wsRes = await makeRequest('GET', '/api/v1/auth/workspaces', null, campusTeacherToken);
      assert.strictEqual(wsRes.status, 200);
      const workspaces = wsRes.data.data;
      const tWs = workspaces.find(w => w.slug === 'demo-academy');
      assert.ok(tWs);
      assert.strictEqual(tWs.isOrganizationWide, false);

      // Campus Teacher sees Demo High School with accessType: CAMPUS_RESTRICTED
      assert.strictEqual(tWs.schools.length, 1);
      assert.strictEqual(tWs.schools[0].schoolCode, 'DHS');
      assert.strictEqual(tWs.schools[0].accessType, 'CAMPUS_RESTRICTED');
      // Discovers ONLY North Wing campus
      assert.strictEqual(tWs.schools[0].campuses.length, 1);
      assert.strictEqual(tWs.schools[0].campuses[0].campusCode, 'NORTH');
    });

    // -------------------------------------------------------------------------
    // TEST 7: Authorized Workspace Selection
    // -------------------------------------------------------------------------
    await test('Authorized workspace selection succeeds and returns active scope', async () => {
      // Tenant Admin selects High School Main Campus
      const res1 = await makeRequest('POST', '/api/v1/auth/select-workspace', {
        tenantId,
        schoolId: highSchoolId,
        campusId: campusMainId,
      }, tenantAdminToken);
      assert.strictEqual(res1.status, 200);
      assert.strictEqual(res1.data.data.activeWorkspace.schoolCode, 'DHS');
      assert.strictEqual(res1.data.data.activeWorkspace.campusCode, 'MAIN');
      assert.strictEqual(res1.data.data.activeWorkspace.accessLevel, 'ORGANIZATION_WIDE');

      // Campus Teacher selects North Wing (authorized campus)
      const res2 = await makeRequest('POST', '/api/v1/auth/select-workspace', {
        tenantId,
        schoolId: highSchoolId,
        campusId: campusNorthId,
      }, campusTeacherToken);
      assert.strictEqual(res2.status, 200);
      assert.strictEqual(res2.data.data.activeWorkspace.campusCode, 'NORTH');
      assert.strictEqual(res2.data.data.activeWorkspace.accessLevel, 'CAMPUS_SPECIFIC');
    });

    // -------------------------------------------------------------------------
    // TEST 8: Server-Side Unauthorized Workspace Selection Rejection
    // -------------------------------------------------------------------------
    await test('Server rejects unauthorized workspace selection (403 Forbidden)', async () => {
      // 1. Campus Teacher attempts to select Main Campus (only authorized for North Wing)
      const res1 = await makeRequest('POST', '/api/v1/auth/select-workspace', {
        tenantId,
        schoolId: highSchoolId,
        campusId: campusMainId,
      }, campusTeacherToken);
      assert.strictEqual(res1.status, 403, 'Unauthorized campus selection must be 403');

      // 2. School Admin attempts to select Demo Elementary School (not authorized)
      const res2 = await makeRequest('POST', '/api/v1/auth/select-workspace', {
        tenantId,
        schoolId: elemSchoolId,
      }, schoolAdminToken);
      assert.strictEqual(res2.status, 403, 'Unauthorized school selection must be 403');
    });

    // -------------------------------------------------------------------------
    // TEST 9: Cross-School Relational Violation Selection Rejection
    // -------------------------------------------------------------------------
    await test('Server rejects cross-school campus selection (Relational Violation)', async () => {
      // Attempting to select Demo Elementary School with High School North Wing campus
      const res = await makeRequest('POST', '/api/v1/auth/select-workspace', {
        tenantId,
        schoolId: elemSchoolId,
        campusId: campusNorthId, // Belongs to High School, not Elementary!
      }, tenantAdminToken);
      assert.strictEqual(res.status, 403, 'Cross-school campus mismatch must be rejected with 403');
    });

    // -------------------------------------------------------------------------
    // TEST 10: Invalid Credentials & Suspended Account Rejection
    // -------------------------------------------------------------------------
    await test('Invalid password and suspended user are rejected with HTTP 401', async () => {
      const resBadPass = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'admin@schoolos.test',
        password: 'WrongPassword999!'
      });
      assert.strictEqual(resBadPass.status, 401);
      assert.strictEqual(resBadPass.data.message, 'Invalid email or password');

      const resSuspended = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'suspended@schoolos.test',
        password: 'Password123!'
      });
      assert.strictEqual(resSuspended.status, 401);
      assert.ok(resSuspended.data.message.includes('suspended'));
    });

    // -------------------------------------------------------------------------
    // TEST 11: Route Protection & Logout Invalidation
    // -------------------------------------------------------------------------
    await test('Unauthenticated access blocked (401) and logout succeeds (200)', async () => {
      const resUnauth = await makeRequest('GET', '/api/v1/auth/me');
      assert.strictEqual(resUnauth.status, 401);

      const resLogout = await makeRequest('POST', '/api/v1/auth/logout', null, superAdminToken);
      assert.strictEqual(resLogout.status, 200);
      assert.strictEqual(resLogout.data.success, true);
    });

    console.log(`\n===============================================================`);
    console.log(`ALL ${passed}/${total} BUSINESS LOGIN & HIERARCHY E2E TESTS PASSED!`);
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
