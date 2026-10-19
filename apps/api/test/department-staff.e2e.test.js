/**
 * SchoolOS v2 — Phase 5C.1 Stage 3
 * Department & Staff API Integration End-to-End Test Suite
 *
 * Dedicated Test Port: 3009
 * Target Database: schoolos_v2_test (Verified Disposable Database)
 */

const http = require('http');
const assert = require('assert');
const { spawn } = require('child_process');
const path = require('path');
const { PrismaClient, DepartmentStatus, StaffStatus, StaffType } = require('@schoolos/database');

const TEST_PORT = 3009;
const API_BASE = `http://localhost:${TEST_PORT}`;
const TEST_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';

const prisma = new PrismaClient({
  datasources: {
    db: { url: TEST_DB_URL }
  }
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
  console.log('=== STARTING DEPARTMENT & STAFF API E2E TESTS (PHASE 5C.1 STAGE 3) ===\n');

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
  for (let i = 0; i < 40; i++) {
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
  let campusTeacherToken = '';

  let tenantId = '';
  let highSchoolId = '';
  let elemSchoolId = '';
  let highSchoolCode = '';
  let northCampusId = '';

  // Entities created during tests for cleanup
  const createdDepartmentIds = [];
  const createdStaffProfileIds = [];

  try {
    // =========================================================================
    // 1. AUTHENTICATION & WORKSPACE CONTEXT
    // =========================================================================

    await test('Authenticate Super Admin and discover organizations and schools', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'admin@schoolos.test',
        password: 'Password123!',
      });
      assert.strictEqual(loginRes.status, 200);
      assert.strictEqual(loginRes.data.success, true);
      superAdminToken = loginRes.data.data.accessToken;

      const wsRes = await makeRequest('GET', '/api/v1/auth/workspaces', null, superAdminToken);
      assert.strictEqual(wsRes.status, 200);
      const workspaces = wsRes.data.data;
      const tenantWs = workspaces.find((w) => w.slug === 'demo-academy');
      assert.ok(tenantWs, 'demo-academy workspace must exist');

      const highSchool = tenantWs.schools.find((s) => s.schoolCode === 'DHS');
      const elemSchool = tenantWs.schools.find((s) => s.schoolCode === 'DES');
      assert.ok(highSchool, 'High School DHS must exist');
      assert.ok(elemSchool, 'Elementary School DES must exist');

      tenantId = tenantWs.tenantId;
      highSchoolId = highSchool.schoolId;
      highSchoolCode = highSchool.schoolCode;
      elemSchoolId = elemSchool.schoolId;

      const northCampus = highSchool.campuses.find((c) => c.campusCode === 'NORTH');
      assert.ok(northCampus, 'North campus must exist');
      northCampusId = northCampus.campusId;
    });

    await test('Authenticate Tenant Admin', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'tenant.admin@schoolos.test',
        password: 'Password123!',
      });
      assert.strictEqual(loginRes.status, 200);
      tenantAdminToken = loginRes.data.data.accessToken;
    });

    await test('Authenticate School Admin', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'school.admin@schoolos.test',
        password: 'Password123!',
      });
      assert.strictEqual(loginRes.status, 200);
      schoolAdminToken = loginRes.data.data.accessToken;
    });

    await test('Authenticate Campus Teacher', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'campus.teacher@schoolos.test',
        password: 'Password123!',
      });
      assert.strictEqual(loginRes.status, 200);
      campusTeacherToken = loginRes.data.data.accessToken;
    });

    // =========================================================================
    // 2. DEPARTMENT AUTHORIZATION & VALIDATION BOUNDARIES
    // =========================================================================

    await test('Unauthenticated request to create department is rejected (401)', async () => {
      const res = await makeRequest('POST', `/api/v1/departments?schoolId=${highSchoolId}`, {
        name: 'Unauth Department',
      });
      assert.strictEqual(res.status, 401);
    });

    await test('Teacher attempting to create department is rejected (403 Forbidden)', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/departments?schoolId=${highSchoolId}`,
        { name: 'Teacher Department' },
        campusTeacherToken,
      );
      assert.strictEqual(res.status, 403);
    });

    await test('Missing schoolId query parameter is rejected (400 Bad Request)', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/departments',
        { name: 'No School Dept' },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 400);
    });

    await test('School Admin attempting to access unauthorized school is rejected (403 Forbidden)', async () => {
      // schoolAdmin is assigned to DHS, trying to access DES
      const res = await makeRequest(
        'POST',
        `/api/v1/departments?schoolId=${elemSchoolId}`,
        { name: 'Cross School Dept' },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 403);
    });

    await test('Empty department name is rejected (400 Bad Request)', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/departments?schoolId=${highSchoolId}`,
        { name: '   ' },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 400);
    });

    // =========================================================================
    // 3. DEPARTMENT CRUD, UNIQUENESS & ARCHIVAL
    // =========================================================================

    let scienceDeptId = '';
    let humanitiesDeptId = '';
    let elemScienceDeptId = '';

    await test('School Admin creates department with valid name, code, and description', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/departments?schoolId=${highSchoolId}`,
        {
          name: '  Natural Sciences  ',
          code: 'SCI',
          description: 'Department of Natural Sciences',
        },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.name, 'Natural Sciences'); // Trimmed
      assert.strictEqual(res.data.data.code, 'SCI');
      assert.strictEqual(res.data.data.status, DepartmentStatus.ACTIVE);
      assert.strictEqual(res.data.data.schoolId, highSchoolId);
      assert.strictEqual(res.data.data.tenantId, tenantId);
      scienceDeptId = res.data.data.id;
      createdDepartmentIds.push(scienceDeptId);
    });

    await test('Duplicate department name (case-insensitive) in same school is rejected (409 Conflict)', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/departments?schoolId=${highSchoolId}`,
        {
          name: 'natural sciences', // Lowercase variant of 'Natural Sciences'
          code: 'SCI2',
        },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 409);
      assert.ok(
        res.data.message && res.data.message.includes('already exists'),
        'Must report duplicate name conflict',
      );
    });

    await test('Same department name in different school of same tenant is permitted', async () => {
      // Super Admin or Tenant Admin creates 'Natural Sciences' in Elementary School DES
      const res = await makeRequest(
        'POST',
        `/api/v1/departments?schoolId=${elemSchoolId}`,
        {
          name: 'Natural Sciences',
          code: 'ES-SCI',
        },
        tenantAdminToken,
      );
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.data.schoolId, elemSchoolId);
      elemScienceDeptId = res.data.data.id;
      createdDepartmentIds.push(elemScienceDeptId);
    });

    await test('School Admin creates second department (Humanities)', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/departments?schoolId=${highSchoolId}`,
        {
          name: 'Humanities & Social Sciences',
          code: 'HUM',
          description: 'History, Geography, and Social Studies',
        },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 201);
      humanitiesDeptId = res.data.data.id;
      createdDepartmentIds.push(humanitiesDeptId);
    });

    await test('List departments scoped to school with pagination and search', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/departments?schoolId=${highSchoolId}&search=Natural`,
        null,
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.total, 1);
      assert.strictEqual(res.data.data.items[0].name, 'Natural Sciences');
      assert.strictEqual(typeof res.data.data.items[0]._count.staffProfiles, 'number');
    });

    await test('Retrieve department by ID with staff count', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/departments/${scienceDeptId}?schoolId=${highSchoolId}`,
        null,
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.id, scienceDeptId);
      assert.strictEqual(res.data.data.name, 'Natural Sciences');
      assert.strictEqual(res.data.data._count.staffProfiles, 0);
    });

    await test('Retrieve department with invalid ID returns 404 Not Found', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/departments/00000000-0000-0000-0000-000000000000?schoolId=${highSchoolId}`,
        null,
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 404);
    });

    await test('Update department permitted fields with validation', async () => {
      const res = await makeRequest(
        'PATCH',
        `/api/v1/departments/${scienceDeptId}?schoolId=${highSchoolId}`,
        {
          description: 'Updated Description for Sciences',
          code: 'NAT-SCI',
        },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.code, 'NAT-SCI');
      assert.strictEqual(res.data.data.description, 'Updated Description for Sciences');
    });

    await test('Updating department name to existing department name is rejected (409 Conflict)', async () => {
      const res = await makeRequest(
        'PATCH',
        `/api/v1/departments/${humanitiesDeptId}?schoolId=${highSchoolId}`,
        {
          name: 'Natural Sciences', // Conflicts with scienceDept
        },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 409);
    });

    await test('Archive department transitions status to ARCHIVED', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/departments/${humanitiesDeptId}/archive?schoolId=${highSchoolId}`,
        null,
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.status, DepartmentStatus.ARCHIVED);
    });

    await test('Archiving an already archived department returns 400 Bad Request', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/departments/${humanitiesDeptId}/archive?schoolId=${highSchoolId}`,
        null,
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 400);
    });

    await test('Unarchive department reactivates status to ACTIVE', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/departments/${humanitiesDeptId}/unarchive?schoolId=${highSchoolId}`,
        null,
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.status, DepartmentStatus.ACTIVE);
    });

    await test('Physical deletion of department is rejected (400 Bad Request)', async () => {
      const res = await makeRequest(
        'DELETE',
        `/api/v1/departments/${humanitiesDeptId}?schoolId=${highSchoolId}`,
        null,
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 400);
      assert.ok(
        res.data.message && res.data.message.includes('Physical deletion of departments is not permitted'),
      );
    });

    // Re-archive humanitiesDept to test staff assignment rejection
    await makeRequest(
      'POST',
      `/api/v1/departments/${humanitiesDeptId}/archive?schoolId=${highSchoolId}`,
      null,
      schoolAdminToken,
    );

    // =========================================================================
    // 4. STAFF REGISTRATION & PROFILE METADATA INTEGRATION
    // =========================================================================

    let staffWithoutDeptId = '';
    let staffWithDeptId = '';

    await test('Register staff without department succeeds (backward compatibility)', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/staff?schoolId=${highSchoolId}`,
        {
          firstName: 'Alan',
          lastName: 'Turing',
          gender: 'MALE',
          dateOfBirth: '1992-06-23T00:00:00.000Z',
          joiningDate: '2024-09-01T00:00:00.000Z',
          primaryCampusId: northCampusId,
          staffType: StaffType.TEACHING,
        },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.designation, null);
      assert.strictEqual(res.data.data.departmentId, null);
      assert.strictEqual(res.data.data.department, null);
      staffWithoutDeptId = res.data.data.id;
      createdStaffProfileIds.push(staffWithoutDeptId);
    });

    await test('Register staff with valid designation and active department succeeds', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/staff?schoolId=${highSchoolId}`,
        {
          firstName: 'Marie',
          lastName: 'Curie',
          gender: 'FEMALE',
          dateOfBirth: '1991-11-07T00:00:00.000Z',
          joiningDate: '2024-09-01T00:00:00.000Z',
          primaryCampusId: northCampusId,
          staffType: StaffType.TEACHING,
          designation: 'Senior Science Lecturer',
          departmentId: scienceDeptId,
        },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.designation, 'Senior Science Lecturer');
      assert.strictEqual(res.data.data.departmentId, scienceDeptId);
      assert.ok(res.data.data.department, 'department relation must be included');
      assert.strictEqual(res.data.data.department.name, 'Natural Sciences');
      staffWithDeptId = res.data.data.id;
      createdStaffProfileIds.push(staffWithDeptId);
    });

    await test('Register staff with nonexistent department is rejected (400 Bad Request)', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/staff?schoolId=${highSchoolId}`,
        {
          firstName: 'Invalid',
          lastName: 'DeptStaff',
          gender: 'MALE',
          dateOfBirth: '1990-01-01T00:00:00.000Z',
          joiningDate: '2024-09-01T00:00:00.000Z',
          primaryCampusId: northCampusId,
          departmentId: '00000000-0000-0000-0000-000000000000',
        },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 400);
      assert.ok(res.data.message.includes('Selected department does not exist'));
    });

    await test('Register staff with cross-school department is rejected (400 Bad Request)', async () => {
      // Trying to assign elemScienceDeptId (DES) to high school staff (DHS)
      const res = await makeRequest(
        'POST',
        `/api/v1/staff?schoolId=${highSchoolId}`,
        {
          firstName: 'CrossSchool',
          lastName: 'Staff',
          gender: 'MALE',
          dateOfBirth: '1990-01-01T00:00:00.000Z',
          joiningDate: '2024-09-01T00:00:00.000Z',
          primaryCampusId: northCampusId,
          departmentId: elemScienceDeptId,
        },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 400);
      assert.ok(res.data.message.includes('Selected department does not exist or does not belong to this school'));
    });

    await test('Register staff with archived department is rejected (400 Bad Request)', async () => {
      // humanitiesDeptId is currently ARCHIVED
      const res = await makeRequest(
        'POST',
        `/api/v1/staff?schoolId=${highSchoolId}`,
        {
          firstName: 'ArchivedDept',
          lastName: 'Staff',
          gender: 'FEMALE',
          dateOfBirth: '1990-01-01T00:00:00.000Z',
          joiningDate: '2024-09-01T00:00:00.000Z',
          primaryCampusId: northCampusId,
          departmentId: humanitiesDeptId,
        },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 400);
      assert.ok(res.data.message.includes('Cannot assign staff to an archived department'));
    });

    // =========================================================================
    // 5. STAFF PROFILE EDITING & DEPARTMENT TRANSITIONS
    // =========================================================================

    await test('Update staff profile to assign designation and department', async () => {
      const res = await makeRequest(
        'PATCH',
        `/api/v1/staff/${staffWithoutDeptId}?schoolId=${highSchoolId}`,
        {
          designation: 'Head of Computing',
          departmentId: scienceDeptId,
        },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.designation, 'Head of Computing');
      assert.strictEqual(res.data.data.departmentId, scienceDeptId);
      assert.strictEqual(res.data.data.department.name, 'Natural Sciences');
    });

    await test('Updating unrelated staff profile field preserves existing department assignment', async () => {
      const res = await makeRequest(
        'PATCH',
        `/api/v1/staff/${staffWithoutDeptId}?schoolId=${highSchoolId}`,
        {
          phone: '+1-555-0199',
        },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.phone, '+1-555-0199');
      assert.strictEqual(res.data.data.departmentId, scienceDeptId);
      assert.strictEqual(res.data.data.designation, 'Head of Computing');
    });

    await test('Update staff profile to clear department assignment (departmentId = null)', async () => {
      const res = await makeRequest(
        'PATCH',
        `/api/v1/staff/${staffWithoutDeptId}?schoolId=${highSchoolId}`,
        {
          departmentId: null,
        },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.departmentId, null);
      assert.strictEqual(res.data.data.department, null);
      assert.strictEqual(res.data.data.designation, 'Head of Computing'); // Designation preserved
    });

    await test('Updating staff to an archived department is rejected (400 Bad Request)', async () => {
      const res = await makeRequest(
        'PATCH',
        `/api/v1/staff/${staffWithDeptId}?schoolId=${highSchoolId}`,
        {
          departmentId: humanitiesDeptId, // ARCHIVED
        },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 400);
      assert.ok(res.data.message.includes('Cannot assign staff to an archived department'));
    });

    await test('Updating staff to cross-school department is rejected (400 Bad Request)', async () => {
      const res = await makeRequest(
        'PATCH',
        `/api/v1/staff/${staffWithDeptId}?schoolId=${highSchoolId}`,
        {
          departmentId: elemScienceDeptId, // belongs to DES
        },
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 400);
      assert.ok(res.data.message.includes('Selected department does not exist or does not belong to this school'));
    });

    await test('Filter staff directory by departmentId returns only matching staff', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/staff?schoolId=${highSchoolId}&departmentId=${scienceDeptId}`,
        null,
        schoolAdminToken,
      );
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.ok(res.data.data.items.length >= 1);
      const match = res.data.data.items.find((s) => s.id === staffWithDeptId);
      assert.ok(match, 'staffWithDeptId must be in the department results');
      assert.strictEqual(match.departmentId, scienceDeptId);
    });

    await test('Archiving a department with existing staff retains historical link', async () => {
      // Archive scienceDeptId which currently has staffWithDeptId assigned
      const archiveRes = await makeRequest(
        'POST',
        `/api/v1/departments/${scienceDeptId}/archive?schoolId=${highSchoolId}`,
        null,
        schoolAdminToken,
      );
      assert.strictEqual(archiveRes.status, 200);
      assert.strictEqual(archiveRes.data.data.status, DepartmentStatus.ARCHIVED);

      // Verify staff profile still retains departmentId and department details
      const staffRes = await makeRequest(
        'GET',
        `/api/v1/staff/${staffWithDeptId}?schoolId=${highSchoolId}`,
        null,
        schoolAdminToken,
      );
      assert.strictEqual(staffRes.status, 200);
      assert.strictEqual(staffRes.data.data.departmentId, scienceDeptId);
      assert.ok(staffRes.data.data.department);
      assert.strictEqual(staffRes.data.data.department.status, DepartmentStatus.ARCHIVED);
    });

    console.log(`\n===============================================================`);
    console.log(`ALL ${passCount}/${testCount} DEPARTMENT & STAFF API E2E TESTS PASSED!`);
    console.log(`===============================================================\n`);

  } finally {
    // Clean up test entities created
    console.log('[CLEANUP] Cleaning up test entities...');
    try {
      if (createdStaffProfileIds.length > 0) {
        // Delete allocations, histories, then staff profiles
        await prisma.staffCampusAllocation.deleteMany({
          where: { staffProfileId: { in: createdStaffProfileIds } },
        });
        await prisma.staffStatusHistory.deleteMany({
          where: { staffProfileId: { in: createdStaffProfileIds } },
        });
        await prisma.securityAuditLog.deleteMany({
          where: { resource: { in: createdStaffProfileIds } },
        });
        await prisma.staffProfile.deleteMany({
          where: { id: { in: createdStaffProfileIds } },
        });
        console.log(`[CLEANUP] Cleaned up ${createdStaffProfileIds.length} test staff profiles.`);
      }

      if (createdDepartmentIds.length > 0) {
        await prisma.department.deleteMany({
          where: { id: { in: createdDepartmentIds } },
        });
        console.log(`[CLEANUP] Cleaned up ${createdDepartmentIds.length} test departments.`);
      }
    } catch (cleanupErr) {
      console.error('[CLEANUP ERROR]:', cleanupErr.message);
    }

    // Kill test server process
    if (serverProcess) {
      console.log(`[CLEANUP] Stopping dedicated test API server (PID: ${serverProcess.pid})...`);
      serverProcess.kill('SIGTERM');
    }

    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error('\n[SUITE FAILED]:', err);
  process.exit(1);
});
