/**
 * SchoolOS Staff Profiles & Campus Allocations Vertical Slice E2E Test Suite (Step 5C Phase 2)
 * Pinned Port: 3007 (Dedicated Test Port)
 * Target Database: schoolos_v2_test (Disposable Test Database)
 */

const http = require('http');
const assert = require('assert');
const { spawn } = require('child_process');
const path = require('path');
const { PrismaClient, AuditAction, StaffStatus, StaffType } = require('@schoolos/database');

const TEST_PORT = 3007;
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

function assertErrorContains(res, str) {
  const msg = Array.isArray(res.data.message)
    ? res.data.message.join(' ')
    : String(res.data.message || res.data.error || '');
  assert.ok(
    msg.toLowerCase().includes(str.toLowerCase()),
    `Expected error message to contain "${str}", but got: "${msg}"`
  );
}

async function runTests() {
  console.log('=== STARTING STAFF PROFILES & CAMPUS ALLOCATIONS E2E TESTS (STEP 5C PHASE 2) ===\n');

  // Verify test database connection
  const dbCheck = await prisma.$queryRaw`SELECT current_database() as db_name`;
  const activeDb = dbCheck[0].db_name;
  if (activeDb !== 'schoolos_v2_test') {
    throw new Error(`CRITICAL GUARDRAIL: Expected target database schoolos_v2_test, found: ${activeDb}`);
  }
  console.log(`[SAFETY CHECK] Verified live test database: ${activeDb}\n`);

  let serverProcess = null;
  const isRunning = await new Promise((resolve) => {
    const req = http.get(`http://localhost:${TEST_PORT}/api/v1/auth/me`, () => resolve(true));
    req.on('error', () => resolve(false));
    req.setTimeout(1000, () => { req.destroy(); resolve(false); });
  });

  if (isRunning) {
    console.log(`[SETUP] Reusing existing API Server on http://localhost:${TEST_PORT}...\n`);
  } else {
    console.log(`[SETUP] Launching NestJS API on http://localhost:${TEST_PORT} against ${activeDb}...`);

    serverProcess = spawn('node', ['dist/main.js'], {
      cwd: path.resolve(__dirname, '..'),
      env: {
        ...process.env,
        PORT: String(TEST_PORT),
        DATABASE_URL: TEST_DB_URL,
        DIRECT_URL: TEST_DB_URL,
        JWT_SECRET: 'schoolos-v2-local-dev-secret-key-32charsmin!',
        JWT_EXPIRES_IN: '15m',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    serverProcess.stderr.on('data', (d) => {
      const errStr = d.toString();
      if (!errStr.includes('ExperimentalWarning')) {
        // console.error('[API STDERR]', errStr);
      }
    });

    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Server start timed out after 30s')), 30000);
      serverProcess.stdout.on('data', (d) => {
        const msg = d.toString();
        if (msg.includes(`Listening on http://localhost:${TEST_PORT}`) || msg.includes('Nest application successfully started')) {
          clearTimeout(timeout);
          console.log(`[SETUP] API Server is ready on port ${TEST_PORT}!\n`);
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

  const runId = Math.floor(Math.random() * 89999 + 10000).toString();

  try {
    let superAdminToken = '';
    let tenantAdminToken = '';
    let schoolAdminToken = '';
    let campusTeacherToken = '';

    let highSchoolId = '';
    let elemSchoolId = '';
    let highSchoolCode = '';
    let tenantId = '';
    let northCampusId = '';
    let mainCampusId = '';

    // =========================================================================
    // 1. AUTHENTICATION & DISCOVERY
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
      const mainCampus = highSchool.campuses.find((c) => c.campusCode === 'MAIN');
      assert.ok(northCampus, 'North campus must exist');
      assert.ok(mainCampus, 'Main campus must exist');
      northCampusId = northCampus.campusId;
      mainCampusId = mainCampus.campusId;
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
    // 2. NEGATIVE AUTHORIZATION BOUNDARIES
    // =========================================================================

    await test('Unauthenticated request returns 401 Unauthorized', async () => {
      const res = await makeRequest('GET', `/api/v1/staff?schoolId=${highSchoolId}`);
      assert.strictEqual(res.status, 401);
    });

    await test('Teacher calling GET /api/v1/staff is denied (403 Forbidden)', async () => {
      const res = await makeRequest('GET', `/api/v1/staff?schoolId=${highSchoolId}`, null, campusTeacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher calling POST /api/v1/staff is denied (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/staff?schoolId=${highSchoolId}`, {
        firstName: 'Unauthorized',
        lastName: 'Teacher',
        gender: 'MALE',
        dateOfBirth: '1990-01-01',
        joiningDate: '2026-01-01',
        primaryCampusId: mainCampusId,
      }, campusTeacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher calling PATCH /api/v1/staff/:id/status is denied (403 Forbidden)', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/00000000-0000-0000-0000-000000000000/status?schoolId=${highSchoolId}`, {
        status: 'ON_LEAVE',
      }, campusTeacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher calling PATCH /api/v1/staff/:id/campus is denied (403 Forbidden)', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/00000000-0000-0000-0000-000000000000/campus?schoolId=${highSchoolId}`, {
        primaryCampusId: northCampusId,
      }, campusTeacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher calling POST /api/v1/staff/:id/reactivate is denied (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/staff/00000000-0000-0000-0000-000000000000/reactivate?schoolId=${highSchoolId}`, {}, campusTeacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher calling POST /api/v1/staff/:id/link-user is denied (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/staff/00000000-0000-0000-0000-000000000000/link-user?schoolId=${highSchoolId}`, {
        userId: '00000000-0000-0000-0000-000000000000',
      }, campusTeacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Missing schoolId query parameter returns 400 Bad Request', async () => {
      const res = await makeRequest('GET', '/api/v1/staff', null, schoolAdminToken);
      assert.strictEqual(res.status, 400);
    });

    await test('Non-existent schoolId returns 404 Not Found', async () => {
      const res = await makeRequest('GET', '/api/v1/staff?schoolId=00000000-0000-0000-0000-000000000000', null, superAdminToken);
      assert.strictEqual(res.status, 404);
    });

    // =========================================================================
    // 3. STATUTORY CALENDAR AGE & DATE VALIDATION
    // =========================================================================

    await test('Register staff with dateOfBirth in the future is rejected (400 Bad Request)', async () => {
      const futureDate = new Date(Date.now() + 86400000 * 30).toISOString().split('T')[0];
      const res = await makeRequest('POST', `/api/v1/staff?schoolId=${highSchoolId}`, {
        firstName: 'Future',
        lastName: 'Person',
        gender: 'MALE',
        dateOfBirth: futureDate,
        joiningDate: '2026-09-01',
        primaryCampusId: mainCampusId,
      }, schoolAdminToken);
      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'future');
    });

    await test('Register staff with dateOfBirth after joiningDate is rejected (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/staff?schoolId=${highSchoolId}`, {
        firstName: 'Chronology',
        lastName: 'Error',
        gender: 'FEMALE',
        dateOfBirth: '2026-05-01',
        joiningDate: '2025-01-01',
        primaryCampusId: mainCampusId,
      }, schoolAdminToken);
      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'after joiningDate');
    });

    await test('Register staff younger than 18 on joiningDate is rejected (400 Bad Request)', async () => {
      // DOB 2008-05-15, joining 2026-05-14 -> exactly 1 day short of 18th birthday
      const res = await makeRequest('POST', `/api/v1/staff?schoolId=${highSchoolId}`, {
        firstName: 'Underage',
        lastName: 'Candidate',
        gender: 'MALE',
        dateOfBirth: '2008-05-15',
        joiningDate: '2026-05-14',
        primaryCampusId: mainCampusId,
      }, schoolAdminToken);
      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'at least 18 years old');
    });

    await test('Register staff with cross-school primary campus is rejected (400 Bad Request)', async () => {
      // Find campus belonging to Elementary school
      const elemCampus = await prisma.campus.findFirst({ where: { schoolId: elemSchoolId } });
      assert.ok(elemCampus);

      const res = await makeRequest('POST', `/api/v1/staff?schoolId=${highSchoolId}`, {
        firstName: 'Cross',
        lastName: 'School',
        gender: 'FEMALE',
        dateOfBirth: '1995-03-20',
        joiningDate: '2026-01-10',
        primaryCampusId: elemCampus.id,
      }, schoolAdminToken);
      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'does not belong to this school');
    });

    // =========================================================================
    // 4. REGISTRATION & ATOMIC SEQUENCE GENERATION
    // =========================================================================

    let staff1Id = '';
    let staff1Number = '';
    const staff1Email = `staff.${runId}.1@schoolos.test`;

    await test('Register valid staff member (statutory age >= 18 on joining date)', async () => {
      // DOB 2008-05-15, joining 2026-05-15 -> exactly 18 years old on joining date
      const res = await makeRequest('POST', `/api/v1/staff?schoolId=${highSchoolId}`, {
        firstName: 'Adeola',
        lastName: 'Ogunlesi',
        middleName: 'Babatunde',
        gender: 'MALE',
        dateOfBirth: '2008-05-15',
        joiningDate: '2026-05-15',
        phone: '+2348011223344',
        email: staff1Email,
        staffType: 'TEACHING',
        primaryCampusId: mainCampusId,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.success, true);
      const staff = res.data.data;
      staff1Id = staff.id;
      staff1Number = staff.staffNumber;

      // Verify sequence format: ${school.code}/STF/${year}/${currentValue}
      assert.match(staff.staffNumber, new RegExp(`^${highSchoolCode}/STF/2026/\\d{4}$`));
      assert.strictEqual(staff.status, 'ACTIVE');
      assert.strictEqual(staff.currentCycle, 1);
      assert.strictEqual(staff.exitDate, null);
      assert.strictEqual(staff.primaryCampusId, mainCampusId);
      assert.ok(staff.primaryCampus);

      // Verify primary allocation was created
      assert.ok(staff.campusAllocations.length >= 1);
      const primaryAlloc = staff.campusAllocations.find((a) => a.campusId === mainCampusId);
      assert.ok(primaryAlloc);
      assert.strictEqual(primaryAlloc.isPrimary, true);
    });

    await test('Register staff with custom joining year derives year from joining date', async () => {
      const res = await makeRequest('POST', `/api/v1/staff?schoolId=${highSchoolId}`, {
        firstName: 'Chidinma',
        lastName: 'Okeke',
        gender: 'FEMALE',
        dateOfBirth: '1995-10-10',
        joiningDate: '2024-09-01',
        email: `staff.${runId}.2@schoolos.test`,
        staffType: 'ADMINISTRATIVE',
        primaryCampusId: mainCampusId,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 201);
      assert.match(res.data.data.staffNumber, new RegExp(`^${highSchoolCode}/STF/2024/\\d{4}$`));
    });

    await test('Concurrent registrations generate unique monotonic sequence numbers without collision', async () => {
      const payloads = [
        { firstName: 'Concurrency1', lastName: 'Test', gender: 'MALE', dateOfBirth: '1990-01-01', joiningDate: '2026-01-01', primaryCampusId: mainCampusId },
        { firstName: 'Concurrency2', lastName: 'Test', gender: 'FEMALE', dateOfBirth: '1991-01-01', joiningDate: '2026-01-01', primaryCampusId: mainCampusId },
        { firstName: 'Concurrency3', lastName: 'Test', gender: 'MALE', dateOfBirth: '1992-01-01', joiningDate: '2026-01-01', primaryCampusId: mainCampusId },
      ];

      const responses = await Promise.all(
        payloads.map((p) => makeRequest('POST', `/api/v1/staff?schoolId=${highSchoolId}`, p, schoolAdminToken))
      );

      responses.forEach((r) => {
        assert.strictEqual(r.status, 201);
      });

      const staffNumbers = responses.map((r) => r.data.data.staffNumber);
      const uniqueNumbers = new Set(staffNumbers);
      assert.strictEqual(uniqueNumbers.size, 3, 'All concurrent staff numbers must be unique');
    });

    await test('Mass assignment rejection: Prohibited system-managed fields are rejected (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/staff?schoolId=${highSchoolId}`, {
        firstName: 'Hacker',
        lastName: 'Attempt',
        gender: 'MALE',
        dateOfBirth: '1990-01-01',
        joiningDate: '2026-01-01',
        primaryCampusId: mainCampusId,
        staffNumber: 'CUSTOM/STF/9999/9999',
        currentCycle: 99,
        exitDate: '2026-01-01',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'should not exist');
    });

    await test('Duplicate email within tenant is rejected (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/staff?schoolId=${highSchoolId}`, {
        firstName: 'Duplicate',
        lastName: 'Email',
        gender: 'MALE',
        dateOfBirth: '1990-01-01',
        joiningDate: '2026-01-01',
        email: staff1Email,
        primaryCampusId: mainCampusId,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'already exists');
    });

    // =========================================================================
    // 5. DIRECTORY, FILTERING, SEARCH & PAGINATION
    // =========================================================================

    await test('GET /api/v1/staff returns consistent pagination envelope', async () => {
      const res = await makeRequest('GET', `/api/v1/staff?schoolId=${highSchoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      const envelope = res.data.data;
      assert.ok(envelope.total >= 4);
      assert.strictEqual(envelope.page, 1);
      assert.strictEqual(envelope.limit, 50);
      assert.ok(Array.isArray(envelope.items));
      assert.ok(envelope.totalPages >= 1);
    });

    await test('Filter by staffType=ADMINISTRATIVE', async () => {
      const res = await makeRequest('GET', `/api/v1/staff?schoolId=${highSchoolId}&staffType=ADMINISTRATIVE`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      const items = res.data.data.items;
      assert.ok(items.length >= 1);
      items.forEach((item) => {
        assert.strictEqual(item.staffType, 'ADMINISTRATIVE');
      });
    });

    await test('Filter by status=ACTIVE', async () => {
      const res = await makeRequest('GET', `/api/v1/staff?schoolId=${highSchoolId}&status=ACTIVE`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      const items = res.data.data.items;
      assert.ok(items.length >= 1);
      items.forEach((item) => {
        assert.strictEqual(item.status, 'ACTIVE');
      });
    });

    await test('Filter by campusId returns records without duplicates', async () => {
      const res = await makeRequest('GET', `/api/v1/staff?schoolId=${highSchoolId}&campusId=${mainCampusId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      const items = res.data.data.items;
      assert.ok(items.length >= 1);

      // Verify no duplicate IDs
      const ids = items.map((i) => i.id);
      const uniqueIds = new Set(ids);
      assert.strictEqual(ids.length, uniqueIds.size, 'No duplicate staff records from campus query');
    });

    await test('Search query q matches first name, last name, or staff number', async () => {
      const res = await makeRequest('GET', `/api/v1/staff?schoolId=${highSchoolId}&q=Adeola`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      const items = res.data.data.items;
      assert.ok(items.length >= 1);
      assert.ok(items.some((i) => i.id === staff1Id), 'Search for Adeola must include registered staff1');

      const resNum = await makeRequest('GET', `/api/v1/staff?schoolId=${highSchoolId}&q=${staff1Number}`, null, schoolAdminToken);
      assert.strictEqual(resNum.status, 200);
      assert.ok(resNum.data.data.items.length >= 1);
      assert.ok(resNum.data.data.items.some((i) => i.id === staff1Id), 'Search by staffNumber must include registered staff1');
    });

    await test('Pagination limit and page parameters work accurately', async () => {
      const page1 = await makeRequest('GET', `/api/v1/staff?schoolId=${highSchoolId}&limit=1&page=1`, null, schoolAdminToken);
      assert.strictEqual(page1.status, 200);
      assert.strictEqual(page1.data.data.items.length, 1);

      const page2 = await makeRequest('GET', `/api/v1/staff?schoolId=${highSchoolId}&limit=1&page=2`, null, schoolAdminToken);
      assert.strictEqual(page2.status, 200);
      assert.strictEqual(page2.data.data.items.length, 1);

      assert.notStrictEqual(page1.data.data.items[0].id, page2.data.data.items[0].id);
    });

    // =========================================================================
    // 6. PROFILE RETRIEVAL & UPDATES
    // =========================================================================

    await test('GET /api/v1/staff/:id returns complete profile with campus allocations', async () => {
      const res = await makeRequest('GET', `/api/v1/staff/${staff1Id}?schoolId=${highSchoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.id, staff1Id);
      assert.strictEqual(res.data.data.staffNumber, staff1Number);
      assert.ok(res.data.data.primaryCampus);
      assert.ok(Array.isArray(res.data.data.campusAllocations));
    });

    await test('PATCH /api/v1/staff/:id updates permitted profile fields', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/${staff1Id}?schoolId=${highSchoolId}`, {
        firstName: 'Adeola-Updated',
        phone: '+2348099887766',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.firstName, 'Adeola-Updated');
      assert.strictEqual(res.data.data.phone, '+2348099887766');
    });

    await test('PATCH /api/v1/staff/:id rejects attempts to mutate immutable system fields', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/${staff1Id}?schoolId=${highSchoolId}`, {
        staffNumber: 'MUTATED/001',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'should not exist');
    });

    // =========================================================================
    // 7. CAMPUS ALLOCATION & REASSIGNMENT
    // =========================================================================

    await test('POST /api/v1/staff/:id/campuses adds secondary campus allocation', async () => {
      const res = await makeRequest('POST', `/api/v1/staff/${staff1Id}/campuses?schoolId=${highSchoolId}`, {
        campusId: northCampusId,
        roleTitle: 'Secondary Campus Lecturer',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.data.campusId, northCampusId);
      assert.strictEqual(res.data.data.isPrimary, false);
      assert.strictEqual(res.data.data.roleTitle, 'Secondary Campus Lecturer');
    });

    await test('POST /api/v1/staff/:id/campuses rejects duplicate allocation', async () => {
      const res = await makeRequest('POST', `/api/v1/staff/${staff1Id}/campuses?schoolId=${highSchoolId}`, {
        campusId: northCampusId,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'already allocated');
    });

    await test('DELETE /api/v1/staff/:id/campuses/:campusId rejects deletion of primary campus', async () => {
      const res = await makeRequest('DELETE', `/api/v1/staff/${staff1Id}/campuses/${mainCampusId}?schoolId=${highSchoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'primary campus allocation');
    });

    await test('PATCH /api/v1/staff/:id/campus atomically reassigns primary campus', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/${staff1Id}/campus?schoolId=${highSchoolId}`, {
        primaryCampusId: northCampusId,
        roleTitle: 'Head of Department',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 200);
      const staff = res.data.data;
      assert.strictEqual(staff.primaryCampusId, northCampusId);

      // Verify north allocation is now primary
      const northAlloc = staff.campusAllocations.find((a) => a.campusId === northCampusId);
      assert.ok(northAlloc);
      assert.strictEqual(northAlloc.isPrimary, true);

      // Verify main allocation was demoted
      const mainAlloc = staff.campusAllocations.find((a) => a.campusId === mainCampusId);
      assert.ok(mainAlloc);
      assert.strictEqual(mainAlloc.isPrimary, false);
    });

    await test('DELETE /api/v1/staff/:id/campuses/:campusId deletes demoted secondary campus', async () => {
      const res = await makeRequest('DELETE', `/api/v1/staff/${staff1Id}/campuses/${mainCampusId}?schoolId=${highSchoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.success, true);

      // Verify allocation no longer exists
      const getRes = await makeRequest('GET', `/api/v1/staff/${staff1Id}?schoolId=${highSchoolId}`, null, schoolAdminToken);
      const allocs = getRes.data.data.campusAllocations;
      assert.strictEqual(allocs.some((a) => a.campusId === mainCampusId), false);
    });

    // =========================================================================
    // 8. EMPLOYMENT LIFECYCLE STATE MACHINE
    // =========================================================================

    await test('Status transition to identical status is rejected (400 Bad Request)', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/${staff1Id}/status?schoolId=${highSchoolId}`, {
        status: 'ACTIVE',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'requires a different status');
    });

    await test('ACTIVE -> SUSPENDED without reason or reason < 5 chars is rejected (400 Bad Request)', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/${staff1Id}/status?schoolId=${highSchoolId}`, {
        status: 'SUSPENDED',
        reason: 'bad',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'at least 5 characters');
    });

    await test('ACTIVE -> SUSPENDED with valid reason succeeds', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/${staff1Id}/status?schoolId=${highSchoolId}`, {
        status: 'SUSPENDED',
        reason: 'Administrative inquiry pending',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.status, 'SUSPENDED');
    });

    await test('SUSPENDED -> ACTIVE with valid reason succeeds', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/${staff1Id}/status?schoolId=${highSchoolId}`, {
        status: 'ACTIVE',
        reason: 'Inquiry cleared completely',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.status, 'ACTIVE');
    });

    await test('ACTIVE -> ON_LEAVE succeeds (reason optional)', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/${staff1Id}/status?schoolId=${highSchoolId}`, {
        status: 'ON_LEAVE',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.status, 'ON_LEAVE');
    });

    await test('ON_LEAVE -> SUSPENDED is an invalid transition (400 Bad Request)', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/${staff1Id}/status?schoolId=${highSchoolId}`, {
        status: 'SUSPENDED',
        reason: 'Suspension attempt',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'Invalid status transition');
    });

    await test('ON_LEAVE -> TERMINATED without exitDate is rejected (400 Bad Request)', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/${staff1Id}/status?schoolId=${highSchoolId}`, {
        status: 'TERMINATED',
        reason: 'Statutory contract termination',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'exitDate is mandatory');
    });

    await test('ON_LEAVE -> TERMINATED with exitDate before joiningDate is rejected (400 Bad Request)', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/${staff1Id}/status?schoolId=${highSchoolId}`, {
        status: 'TERMINATED',
        reason: 'Statutory contract termination',
        exitDate: '2020-01-01',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'before joining date');
    });

    await test('ON_LEAVE -> TERMINATED with valid reason and exitDate succeeds (genre: EXIT)', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/${staff1Id}/status?schoolId=${highSchoolId}`, {
        status: 'TERMINATED',
        reason: 'Statutory contract termination with severance',
        exitDate: '2026-10-15',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 200);
      const staff = res.data.data;
      assert.strictEqual(staff.status, 'TERMINATED');
      assert.ok(staff.exitDate);
    });

    await test('Attempting ordinary status update on TERMINATED staff is rejected (400 Bad Request)', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/${staff1Id}/status?schoolId=${highSchoolId}`, {
        status: 'ACTIVE',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'exited status');
    });

    // =========================================================================
    // 9. STAFF REACTIVATION & EMPLOYMENT CYCLE MANAGEMENT
    // =========================================================================

    await test('Reactivation on ACTIVE staff is rejected (400 Bad Request)', async () => {
      // Create a new active staff
      const activeStaffRes = await makeRequest('POST', `/api/v1/staff?schoolId=${highSchoolId}`, {
        firstName: 'Active',
        lastName: 'Member',
        gender: 'MALE',
        dateOfBirth: '1990-01-01',
        joiningDate: '2026-01-01',
        primaryCampusId: northCampusId,
      }, schoolAdminToken);
      assert.strictEqual(activeStaffRes.status, 201);

      const res = await makeRequest('POST', `/api/v1/staff/${activeStaffRes.data.data.id}/reactivate?schoolId=${highSchoolId}`, {}, schoolAdminToken);
      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'not in an exited status');
    });

    await test('POST /api/v1/staff/:id/reactivate reactivates TERMINATED staff member', async () => {
      const res = await makeRequest('POST', `/api/v1/staff/${staff1Id}/reactivate?schoolId=${highSchoolId}`, {
        reason: 'Rehired under new contract after restructuring',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 201);
      const staff = res.data.data;
      assert.strictEqual(staff.status, 'ACTIVE');
      assert.strictEqual(staff.exitDate, null, 'Profile exitDate must be cleared upon reactivation');
      assert.strictEqual(staff.currentCycle, 2, 'Employment cycle counter must increment to 2');
    });

    await test('Cycle 2 staff can transition to RESIGNED without partial-index conflict', async () => {
      const res = await makeRequest('PATCH', `/api/v1/staff/${staff1Id}/status?schoolId=${highSchoolId}`, {
        status: 'RESIGNED',
        reason: 'Voluntary resignation in cycle 2',
        exitDate: '2026-12-31',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.status, 'RESIGNED');
      assert.ok(res.data.data.exitDate);
    });

    // =========================================================================
    // 10. USER ACCOUNT LINKING & UNLINKING
    // =========================================================================

    let testUserToLink = '';

    await test('POST /api/v1/staff/:id/link-user with non-existent user returns 404 Not Found', async () => {
      const res = await makeRequest('POST', `/api/v1/staff/${staff1Id}/link-user?schoolId=${highSchoolId}`, {
        userId: '00000000-0000-0000-0000-000000000000',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 404);
    });

    await test('POST /api/v1/staff/:id/link-user links valid user account', async () => {
      // Find an unlinked user in database
      const user = await prisma.user.findFirst({
        where: {
          email: 'teacher.greenfield@schoolos.test',
        },
      });
      assert.ok(user);
      testUserToLink = user.id;

      const res = await makeRequest('POST', `/api/v1/staff/${staff1Id}/link-user?schoolId=${highSchoolId}`, {
        userId: testUserToLink,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.data.userId, testUserToLink);
      assert.ok(res.data.data.user);
      assert.strictEqual(res.data.data.user.id, testUserToLink);
    });

    await test('Linking already-linked user to another staff is rejected (400 Bad Request)', async () => {
      // Create another staff member
      const newStaffRes = await makeRequest('POST', `/api/v1/staff?schoolId=${highSchoolId}`, {
        firstName: 'Second',
        lastName: 'Teacher',
        gender: 'FEMALE',
        dateOfBirth: '1992-04-04',
        joiningDate: '2026-02-01',
        primaryCampusId: northCampusId,
      }, schoolAdminToken);
      assert.strictEqual(newStaffRes.status, 201);

      const res = await makeRequest('POST', `/api/v1/staff/${newStaffRes.data.data.id}/link-user?schoolId=${highSchoolId}`, {
        userId: testUserToLink,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'already linked');
    });

    await test('DELETE /api/v1/staff/:id/link-user unlinks user account', async () => {
      const res = await makeRequest('DELETE', `/api/v1/staff/${staff1Id}/link-user?schoolId=${highSchoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.userId, null);
    });

    await test('DELETE /api/v1/staff/:id/link-user when not linked returns 400 Bad Request', async () => {
      const res = await makeRequest('DELETE', `/api/v1/staff/${staff1Id}/link-user?schoolId=${highSchoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 400);
      assertErrorContains(res, 'not linked');
    });

    // =========================================================================
    // 11. LIFECYCLE HISTORY RETRIEVAL & AUDIT LOGS VERIFICATION
    // =========================================================================

    await test('GET /api/v1/staff/:id/history returns complete chronological history', async () => {
      const res = await makeRequest('GET', `/api/v1/staff/${staff1Id}/history?schoolId=${highSchoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      const history = res.data.data;
      assert.ok(Array.isArray(history));
      assert.ok(history.length >= 5, 'History should record genesis, suspension, reinstatement, termination, reactivation, resignation');

      // Verify genres in history metadata
      const genres = history.map((h) => (h.metadata ? h.metadata.genre : null));
      assert.ok(genres.includes('GENESIS'), 'Must contain GENESIS record');
      assert.ok(genres.includes('TRANSITION'), 'Must contain TRANSITION record');
      assert.ok(genres.includes('EXIT'), 'Must contain EXIT record');
      assert.ok(genres.includes('REINSTATEMENT'), 'Must contain REINSTATEMENT record');

      // Verify changedByUser is populated
      history.forEach((h) => {
        if (h.changedByUserId) {
          assert.ok(h.changedByUser, 'changedByUser object should be included');
        }
      });
    });

    await test('Database SecurityAuditLog contains all 7 approved Staff audit actions', async () => {
      const logs = await prisma.securityAuditLog.findMany({
        where: {
          resource: staff1Id,
        },
      });

      const actions = new Set(logs.map((l) => l.action));
      console.log('    Recorded Audit Actions for Staff:', Array.from(actions));

      assert.ok(actions.has(AuditAction.STAFF_REGISTERED), 'Must have logged STAFF_REGISTERED');
      assert.ok(actions.has(AuditAction.STAFF_PROFILE_UPDATED), 'Must have logged STAFF_PROFILE_UPDATED');
      assert.ok(actions.has(AuditAction.STAFF_CAMPUS_REASSIGNED), 'Must have logged STAFF_CAMPUS_REASSIGNED');
      assert.ok(actions.has(AuditAction.STAFF_STATUS_CHANGED), 'Must have logged STAFF_STATUS_CHANGED');
      assert.ok(actions.has(AuditAction.STAFF_REACTIVATED), 'Must have logged STAFF_REACTIVATED');
      assert.ok(actions.has(AuditAction.STAFF_ACCOUNT_LINKED), 'Must have logged STAFF_ACCOUNT_LINKED');
      assert.ok(actions.has(AuditAction.STAFF_ACCOUNT_UNLINKED), 'Must have logged STAFF_ACCOUNT_UNLINKED');
    });

    console.log(`\n=========================================================================`);
    console.log(`ALL TESTS PASSED: ${passed} / ${total} (100% SUCCESS RATE)`);
    console.log(`=========================================================================\n`);
  } finally {
    if (serverProcess) {
      console.log('[TEARDOWN] Terminating dedicated test API server process...');
      serverProcess.kill('SIGINT');
    }
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error('\n[FATAL TEST FAILURE]:', err);
  process.exit(1);
});
