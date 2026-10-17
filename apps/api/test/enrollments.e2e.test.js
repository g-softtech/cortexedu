/**
 * SchoolOS Student Enrollments, Class Placements & Rosters Vertical Slice E2E Test Suite (Step 5B)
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
  console.log('=== STARTING STUDENT ENROLLMENT & ROSTER VERTICAL SLICE E2E TESTS ===\n');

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
    let mainCampusId = '';
    let academicYearId = '';
    let futureAcademicYearId = '';
    let classSS1Id = '';
    let armGoldId = '';
    let armSilverId = '';
    let createdStudentId = '';

    // -------------------------------------------------------------------------
    // TEST 1: Authentication & Workspace Discovery
    // -------------------------------------------------------------------------
    await test('Authenticate Tenant Admin and discover High School and campuses', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'tenant.admin@schoolos.test',
        password: 'Password123!'
      });
      assert.strictEqual(loginRes.status, 200);
      tenantAdminToken = loginRes.data.data.accessToken;

      const wsRes = await makeRequest('GET', '/api/v1/auth/workspaces', null, tenantAdminToken);
      assert.strictEqual(wsRes.status, 200);
      const workspaces = wsRes.data.data;
      const tenantWs = workspaces.find(w => w.slug === 'demo-academy');
      assert.ok(tenantWs);

      const highSchool = tenantWs.schools.find(s => s.schoolCode === 'DHS');
      assert.ok(highSchool);
      highSchoolId = highSchool.schoolId;

      const elemSchool = tenantWs.schools.find(s => s.schoolCode === 'DES');
      assert.ok(elemSchool);
      elemSchoolId = elemSchool.schoolId;

      const mainCampus = highSchool.campuses.find(c => c.campusCode === 'MAIN');
      assert.ok(mainCampus);
      mainCampusId = mainCampus.campusId;

      const northCampus = highSchool.campuses.find(c => c.campusCode === 'NORTH');
      assert.ok(northCampus);
      northCampusId = northCampus.campusId;
    });

    // -------------------------------------------------------------------------
    // TEST 2: Discover Academic Structure (Years, Classes, Arms)
    // -------------------------------------------------------------------------
    await test('Discover academic session, classes, and arms for Demo High School', async () => {
      const yearsRes = await makeRequest('GET', `/api/v1/academics/years?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(yearsRes.status, 200);
      const years = yearsRes.data.data;
      assert.ok(years.length > 0);
      const currentYear = years.find(y => y.isCurrent) || years[0];
      academicYearId = currentYear.id;

      let futureYear = years.find(y => y.id !== academicYearId);
      if (!futureYear) {
        const createYearRes = await makeRequest('POST', `/api/v1/academics/years?schoolId=${highSchoolId}`, {
          name: '2027/2028 Academic Session',
          code: `YR-${runSuffix}`,
          startDate: '2027-09-01T00:00:00.000Z',
          endDate: '2028-07-20T00:00:00.000Z',
        }, tenantAdminToken);
        futureYear = createYearRes.data.data;
      }
      futureAcademicYearId = futureYear.id;

      const classesRes = await makeRequest('GET', `/api/v1/academics/classes?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(classesRes.status, 200);
      const classes = classesRes.data.data;
      assert.ok(classes.length > 0);
      classSS1Id = classes[0].id;

      // Arms for class
      const arms = classes[0].arms;
      if (arms && arms.length >= 2) {
        armGoldId = arms[0].id;
        armSilverId = arms[1].id;
      } else {
        // Create an arm if needed
        const arm1 = await makeRequest('POST', `/api/v1/academics/classes/${classSS1Id}/arms?schoolId=${highSchoolId}`, {
          name: 'Gold Arm',
          code: `GOLD-${runSuffix}`,
          campusId: mainCampusId,
        }, tenantAdminToken);
        armGoldId = arm1.data.data.id;

        const arm2 = await makeRequest('POST', `/api/v1/academics/classes/${classSS1Id}/arms?schoolId=${highSchoolId}`, {
          name: 'Silver Arm',
          code: `SILV-${runSuffix}`,
          campusId: northCampusId,
        }, tenantAdminToken);
        armSilverId = arm2.data.data.id;
      }
    });

    // -------------------------------------------------------------------------
    // TEST 3: Authenticate Campus Teacher (restricted to North Wing)
    // -------------------------------------------------------------------------
    await test('Authenticate Campus Teacher (assigned strictly to North Wing)', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'campus.teacher@schoolos.test',
        password: 'Password123!'
      });
      assert.strictEqual(loginRes.status, 200);
      campusTeacherToken = loginRes.data.data.accessToken;
    });

    // -------------------------------------------------------------------------
    // TEST 4: Create Student for Enrollment Testing
    // -------------------------------------------------------------------------
    await test('POST /api/v1/students creates unplaced student', async () => {
      const res = await makeRequest('POST', `/api/v1/students?schoolId=${highSchoolId}`, {
        firstName: 'Chidinma',
        lastName: `Okeke${runSuffix}`,
        gender: 'FEMALE',
        dateOfBirth: '2010-04-12T00:00:00.000Z',
        admissionDate: '2026-09-01T00:00:00.000Z',
        currentCampusId: mainCampusId,
      }, tenantAdminToken);

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.success, true);
      createdStudentId = res.data.data.id;
      assert.ok(createdStudentId);
    });

    // -------------------------------------------------------------------------
    // TEST 5: Create Academic Enrollment
    // -------------------------------------------------------------------------
    let createdEnrollmentId = '';
    await test('POST /api/v1/students/:id/enrollments places student in class and arm', async () => {
      const res = await makeRequest('POST', `/api/v1/students/${createdStudentId}/enrollments?schoolId=${highSchoolId}`, {
        academicYearId,
        classId: classSS1Id,
        classArmId: armGoldId,
        campusId: mainCampusId,
        enrollmentDate: '2026-09-01T00:00:00.000Z',
        notes: 'Initial admission placement',
      }, tenantAdminToken);

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.status, 'ACTIVE');
      assert.strictEqual(res.data.data.classId, classSS1Id);
      assert.strictEqual(res.data.data.classArmId, armGoldId);
      createdEnrollmentId = res.data.data.id;
    });

    // -------------------------------------------------------------------------
    // TEST 6: Retrieve Student Enrollment Timeline
    // -------------------------------------------------------------------------
    await test('GET /api/v1/students/:id/enrollments returns complete history', async () => {
      const res = await makeRequest('GET', `/api/v1/students/${createdStudentId}/enrollments?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.length, 1);
      assert.strictEqual(res.data.data[0].id, createdEnrollmentId);
      assert.strictEqual(res.data.data[0].class.id, classSS1Id);
      assert.strictEqual(res.data.data[0].campus.id, mainCampusId);
    });

    // -------------------------------------------------------------------------
    // TEST 7: Single ACTIVE Enrollment Enforced (400 Bad Request)
    // -------------------------------------------------------------------------
    await test('POST /api/v1/students/:id/enrollments rejects duplicate active enrollment (400)', async () => {
      const res = await makeRequest('POST', `/api/v1/students/${createdStudentId}/enrollments?schoolId=${highSchoolId}`, {
        academicYearId,
        classId: classSS1Id,
        classArmId: armGoldId,
        campusId: mainCampusId,
      }, tenantAdminToken);

      assert.strictEqual(res.status, 400);
      assert.ok(res.data.message.includes('already has an active enrollment'));
    });

    // -------------------------------------------------------------------------
    // TEST 8A: No-Op Transfer Rejection (400 Bad Request)
    // -------------------------------------------------------------------------
    await test('POST /api/v1/students/:id/enrollments/transfer rejects no-op transfer to identical placement (400)', async () => {
      const res = await makeRequest('POST', `/api/v1/students/${createdStudentId}/enrollments/transfer?schoolId=${highSchoolId}`, {
        destinationClassId: classSS1Id,
        destinationClassArmId: armGoldId,
        destinationCampusId: mainCampusId,
        reason: 'Identical placement attempt',
      }, tenantAdminToken);

      assert.strictEqual(res.status, 400);
      assert.ok(res.data.message.includes('identical class, arm, and campus'));

      // Verify active enrollment remains completely intact
      const historyRes = await makeRequest('GET', `/api/v1/students/${createdStudentId}/enrollments?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(historyRes.data.data.length, 1);
      assert.strictEqual(historyRes.data.data[0].status, 'ACTIVE');
    });

    // -------------------------------------------------------------------------
    // TEST 8B: Invalid Destination Academic Year Rejection (400 Bad Request)
    // -------------------------------------------------------------------------
    await test('POST /api/v1/students/:id/enrollments/transfer rejects invalid destination academic year (400)', async () => {
      const res = await makeRequest('POST', `/api/v1/students/${createdStudentId}/enrollments/transfer?schoolId=${highSchoolId}`, {
        destinationAcademicYearId: '00000000-0000-0000-0000-000000000000',
        destinationClassId: classSS1Id,
        destinationCampusId: northCampusId,
        reason: 'Invalid year transfer',
      }, tenantAdminToken);

      assert.strictEqual(res.status, 400);
      assert.ok(res.data.message.includes('Destination academic session does not belong to this school'));

      // Verify active enrollment unchanged
      const historyRes = await makeRequest('GET', `/api/v1/students/${createdStudentId}/enrollments?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(historyRes.data.data.length, 1);
      assert.strictEqual(historyRes.data.data[0].status, 'ACTIVE');
    });

    // -------------------------------------------------------------------------
    // TEST 8C: Invalid Destination Class Rejection (400 Bad Request)
    // -------------------------------------------------------------------------
    await test('POST /api/v1/students/:id/enrollments/transfer rejects invalid destination class (400)', async () => {
      const res = await makeRequest('POST', `/api/v1/students/${createdStudentId}/enrollments/transfer?schoolId=${highSchoolId}`, {
        destinationClassId: '00000000-0000-0000-0000-000000000000',
        destinationCampusId: northCampusId,
        reason: 'Invalid class transfer',
      }, tenantAdminToken);

      assert.strictEqual(res.status, 400);
      assert.ok(res.data.message.includes('Destination class does not belong to this school'));

      // Verify active enrollment unchanged
      const historyRes = await makeRequest('GET', `/api/v1/students/${createdStudentId}/enrollments?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(historyRes.data.data.length, 1);
      assert.strictEqual(historyRes.data.data[0].status, 'ACTIVE');
    });

    // -------------------------------------------------------------------------
    // TEST 8D: Atomic Class/Campus Transfer with destinationAcademicYearId
    // -------------------------------------------------------------------------
    await test('POST /api/v1/students/:id/enrollments/transfer with destinationAcademicYearId atomically updates placement', async () => {
      const res = await makeRequest('POST', `/api/v1/students/${createdStudentId}/enrollments/transfer?schoolId=${highSchoolId}`, {
        destinationAcademicYearId: academicYearId,
        destinationClassId: classSS1Id,
        destinationClassArmId: armSilverId,
        destinationCampusId: northCampusId,
        transferDate: '2026-10-15T00:00:00.000Z',
        reason: 'Relocated to North Campus wing',
      }, tenantAdminToken);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.previous.status, 'TRANSFERRED');
      assert.strictEqual(res.data.data.newEnrollment.status, 'ACTIVE');
      assert.strictEqual(res.data.data.newEnrollment.academicYearId, academicYearId);
      assert.strictEqual(res.data.data.newEnrollment.campusId, northCampusId);

      // Verify student's currentCampusId is synchronized to North Campus
      const studentRes = await makeRequest('GET', `/api/v1/students/${createdStudentId}?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(studentRes.status, 200);
      assert.strictEqual(studentRes.data.data.currentCampusId, northCampusId);

      // Verify timeline has 2 enrollments (1 TRANSFERRED, 1 ACTIVE)
      const historyRes = await makeRequest('GET', `/api/v1/students/${createdStudentId}/enrollments?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(historyRes.data.data.length, 2);
    });

    // -------------------------------------------------------------------------
    // TEST 8E: Successful Cross-Academic-Year Transfer (HTTP 200 OK)
    // -------------------------------------------------------------------------
    await test('POST /api/v1/students/:id/enrollments/transfer across distinct academic years atomically promotes placement', async () => {
      // 1. Create a dedicated test-owned student
      const studentRes = await makeRequest('POST', `/api/v1/students?schoolId=${highSchoolId}`, {
        firstName: 'Tariq',
        lastName: `CrossYear${runSuffix}`,
        gender: 'MALE',
        dateOfBirth: '2010-06-15T00:00:00.000Z',
        admissionDate: '2026-09-01T00:00:00.000Z',
        currentCampusId: mainCampusId,
      }, tenantAdminToken);
      assert.strictEqual(studentRes.status, 201);
      const crossStudentId = studentRes.data.data.id;
      assert.ok(crossStudentId);

      // 2. Establish active enrollment in source academic session
      const enrollRes = await makeRequest('POST', `/api/v1/students/${crossStudentId}/enrollments?schoolId=${highSchoolId}`, {
        academicYearId,
        classId: classSS1Id,
        classArmId: armGoldId,
        campusId: mainCampusId,
        enrollmentDate: '2026-09-01T00:00:00.000Z',
        notes: 'Source session initial enrollment',
      }, tenantAdminToken);
      assert.strictEqual(enrollRes.status, 201);
      assert.strictEqual(enrollRes.data.data.status, 'ACTIVE');

      // 3. Execute cross-academic-year transfer to destination session
      const transferRes = await makeRequest('POST', `/api/v1/students/${crossStudentId}/enrollments/transfer?schoolId=${highSchoolId}`, {
        destinationAcademicYearId: futureAcademicYearId,
        destinationClassId: classSS1Id,
        destinationClassArmId: armSilverId,
        destinationCampusId: northCampusId,
        transferDate: '2027-09-01T00:00:00.000Z',
        reason: 'Promoted to subsequent academic year session',
      }, tenantAdminToken);

      assert.strictEqual(transferRes.status, 200);
      assert.strictEqual(transferRes.data.success, true);
      assert.strictEqual(transferRes.data.data.previous.status, 'TRANSFERRED');
      assert.strictEqual(transferRes.data.data.previous.academicYearId, academicYearId);
      assert.strictEqual(transferRes.data.data.newEnrollment.status, 'ACTIVE');
      assert.strictEqual(transferRes.data.data.newEnrollment.academicYearId, futureAcademicYearId);
      assert.strictEqual(transferRes.data.data.newEnrollment.classId, classSS1Id);
      assert.strictEqual(transferRes.data.data.newEnrollment.classArmId, armSilverId);
      assert.strictEqual(transferRes.data.data.newEnrollment.campusId, northCampusId);

      // 4. Verify enrollment history has 2 records: 1 TRANSFERRED in source year, 1 ACTIVE in destination year
      const historyRes = await makeRequest('GET', `/api/v1/students/${crossStudentId}/enrollments?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(historyRes.status, 200);
      assert.strictEqual(historyRes.data.data.length, 2);

      const activeRecord = historyRes.data.data.find(e => e.status === 'ACTIVE');
      assert.ok(activeRecord);
      assert.strictEqual(activeRecord.academicYearId, futureAcademicYearId);
      assert.strictEqual(activeRecord.classId, classSS1Id);
      assert.strictEqual(activeRecord.classArmId, armSilverId);
      assert.strictEqual(activeRecord.campusId, northCampusId);

      const transferredRecord = historyRes.data.data.find(e => e.status === 'TRANSFERRED');
      assert.ok(transferredRecord);
      assert.strictEqual(transferredRecord.academicYearId, academicYearId);
      assert.strictEqual(transferredRecord.exitReason, 'Promoted to subsequent academic year session');

      // 5. Verify exactly one active enrollment in destination academic session
      const activeInTargetYear = historyRes.data.data.filter(e => e.academicYearId === futureAcademicYearId && e.status === 'ACTIVE');
      assert.strictEqual(activeInTargetYear.length, 1);

      // 6. Verify student's top-level currentCampusId synchronized
      const profileRes = await makeRequest('GET', `/api/v1/students/${crossStudentId}?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(profileRes.status, 200);
      assert.strictEqual(profileRes.data.data.currentCampusId, northCampusId);
    });

    // -------------------------------------------------------------------------
    // TEST 9: Class Roster Endpoint
    // -------------------------------------------------------------------------
    await test('GET /api/v1/academics/classes/:classId/roster lists active enrolled students', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/classes/${classSS1Id}/roster?schoolId=${highSchoolId}&academicYearId=${academicYearId}&classArmId=${armSilverId}`, null, tenantAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      const items = res.data.data.items;
      assert.ok(items.length >= 1);
      const studentInRoster = items.find(i => i.studentId === createdStudentId);
      assert.ok(studentInRoster, 'Transferred student must appear in destination arm roster');
      assert.strictEqual(studentInRoster.status, 'ACTIVE');
    });

    // -------------------------------------------------------------------------
    // TEST 10: Campus Restriction on Roster Access
    // -------------------------------------------------------------------------
    await test('Campus Teacher restricted to North Wing sees ONLY North Wing students in roster', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/classes/${classSS1Id}/roster?schoolId=${highSchoolId}&academicYearId=${academicYearId}`, null, campusTeacherToken);
      assert.strictEqual(res.status, 200);
      const items = res.data.data.items;
      for (const item of items) {
        assert.strictEqual(item.campusId, northCampusId, 'Campus teacher must only receive students from North Wing');
      }
    });

    // -------------------------------------------------------------------------
    // TEST 11: Campus Teacher Forbidden from Transferring Student Outside Authorized Scope (403)
    // -------------------------------------------------------------------------
    await test('Campus Teacher cannot transfer student into unauthorized campus (403)', async () => {
      const res = await makeRequest('POST', `/api/v1/students/${createdStudentId}/enrollments/transfer?schoolId=${highSchoolId}`, {
        destinationClassId: classSS1Id,
        destinationClassArmId: armGoldId,
        destinationCampusId: mainCampusId, // Main Campus is unauthorized for Campus Teacher!
        reason: 'Attempted cross-campus transfer',
      }, campusTeacherToken);

      assert.strictEqual(res.status, 403, 'Must reject transfer to unauthorized campus');
    });

    // -------------------------------------------------------------------------
    // TEST 12: Student Withdrawal Lifecycle
    // -------------------------------------------------------------------------
    await test('POST /api/v1/students/:id/enrollments/withdraw transitions student to WITHDRAWN', async () => {
      const res = await makeRequest('POST', `/api/v1/students/${createdStudentId}/enrollments/withdraw?schoolId=${highSchoolId}`, {
        reason: 'Parent relocation abroad',
        notes: 'Full administrative sign-off granted',
        exitDate: '2026-10-31T00:00:00.000Z',
      }, tenantAdminToken);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.status, 'WITHDRAWN');

      // Verify student status is updated to WITHDRAWN
      const studentRes = await makeRequest('GET', `/api/v1/students/${createdStudentId}?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(studentRes.data.data.status, 'WITHDRAWN');

      // Verify withdrawn student is removed from active class roster
      const rosterRes = await makeRequest('GET', `/api/v1/academics/classes/${classSS1Id}/roster?schoolId=${highSchoolId}&academicYearId=${academicYearId}&classArmId=${armSilverId}`, null, tenantAdminToken);
      const foundInRoster = rosterRes.data.data.items.find(i => i.studentId === createdStudentId);
      assert.strictEqual(foundInRoster, undefined, 'Withdrawn student must not appear in active class roster');
    });

    // -------------------------------------------------------------------------
    // TEST 13: Transfer on Withdrawn Student Fails Safely (400)
    // -------------------------------------------------------------------------
    await test('Transfer on withdrawn student without active enrollment is rejected (400)', async () => {
      const res = await makeRequest('POST', `/api/v1/students/${createdStudentId}/enrollments/transfer?schoolId=${highSchoolId}`, {
        destinationClassId: classSS1Id,
        destinationCampusId: northCampusId,
        reason: 'Illegal transfer',
      }, tenantAdminToken);

      assert.strictEqual(res.status, 400);
      assert.ok(res.data.message.includes('no active enrollment'));
    });

    // -------------------------------------------------------------------------
    // TEST 14: Registration with Optional Initial Placement
    // -------------------------------------------------------------------------
    await test('POST /api/v1/students with initial enrollment placements auto-enrolls student', async () => {
      const res = await makeRequest('POST', `/api/v1/students?schoolId=${highSchoolId}`, {
        firstName: 'Babatunde',
        lastName: `Adeleke${runSuffix}`,
        gender: 'MALE',
        dateOfBirth: '2011-02-18T00:00:00.000Z',
        admissionDate: '2026-09-01T00:00:00.000Z',
        currentCampusId: mainCampusId,
        enrollmentAcademicYearId: academicYearId,
        enrollmentClassId: classSS1Id,
        enrollmentClassArmId: armGoldId,
      }, tenantAdminToken);

      assert.strictEqual(res.status, 201);
      const studentId = res.data.data.id;
      assert.ok(studentId);

      // Verify enrollments were created automatically
      const historyRes = await makeRequest('GET', `/api/v1/students/${studentId}/enrollments?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(historyRes.status, 200);
      assert.strictEqual(historyRes.data.data.length, 1);
      assert.strictEqual(historyRes.data.data[0].status, 'ACTIVE');
      assert.strictEqual(historyRes.data.data[0].classId, classSS1Id);
      assert.strictEqual(historyRes.data.data[0].classArmId, armGoldId);
    });

    console.log(`\n===============================================================`);
    console.log(`ALL ${passed}/${total} STUDENT ENROLLMENT & ROSTER E2E TESTS PASSED!`);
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
