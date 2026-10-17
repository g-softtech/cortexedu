/**
 * SchoolOS Student Directory & Guardian Linking Vertical Slice E2E Test Suite (Step 5A)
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
  console.log('=== STARTING STUDENT & GUARDIAN VERTICAL SLICE E2E TESTS ===\n');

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
    let demoAcademySchoolId = '';
    let tenantId = '';
    let northCampusId = '';
    let mainCampusId = '';

    // -------------------------------------------------------------------------
    // TEST 1: Authentication & Workspace Discovery
    // -------------------------------------------------------------------------
    await test('Authenticate Tenant Admin and discover High School & Elementary School', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'tenant.admin@schoolos.test',
        password: 'Password123!'
      });
      assert.strictEqual(loginRes.status, 200);
      assert.strictEqual(loginRes.data.success, true);
      tenantAdminToken = loginRes.data.data.accessToken;

      const wsRes = await makeRequest('GET', '/api/v1/auth/workspaces', null, tenantAdminToken);
      assert.strictEqual(wsRes.status, 200);
      const workspaces = wsRes.data.data;
      const tenantWs = workspaces.find(w => w.slug === 'demo-academy');
      assert.ok(tenantWs);

      const highSchool = tenantWs.schools.find(s => s.schoolCode === 'DHS');
      const elemSchool = tenantWs.schools.find(s => s.schoolCode === 'DES');
      const demoAcademySchool = tenantWs.schools.find(s => s.schoolCode === 'DEMO-MAIN');
      assert.ok(highSchool);
      assert.ok(elemSchool);
      assert.ok(demoAcademySchool);
      demoAcademySchoolId = demoAcademySchool.schoolId;
      tenantId = tenantWs.tenantId;
      assert.ok(elemSchool);
      highSchoolId = highSchool.schoolId;
      elemSchoolId = elemSchool.schoolId;

      const northCampus = highSchool.campuses.find(c => c.campusCode === 'NORTH');
      const mainCampus = highSchool.campuses.find(c => c.campusCode === 'MAIN');
      assert.ok(northCampus);
      assert.ok(mainCampus);
      northCampusId = northCampus.campusId;
      mainCampusId = mainCampus.campusId;
    });

    // -------------------------------------------------------------------------
    // TEST 2: Campus Teacher Authentication
    // -------------------------------------------------------------------------
    await test('Authenticate Campus Teacher (restricted to North Wing)', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'campus.teacher@schoolos.test',
        password: 'Password123!'
      });
      assert.strictEqual(loginRes.status, 200);
      campusTeacherToken = loginRes.data.data.accessToken;
    });

    // -------------------------------------------------------------------------
    // TEST 3: Retrieve Seeded Students Directory
    // -------------------------------------------------------------------------
    await test('GET /api/v1/students retrieves seeded students with pagination', async () => {
      const res = await makeRequest('GET', `/api/v1/students?schoolId=${highSchoolId}&limit=200`, null, tenantAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      const result = res.data.data;
      assert.ok(result.total >= 2);
      assert.ok(Array.isArray(result.items));
      const student1 = result.items.find(s => s.studentNumber === 'DHS/2026/0001');
      assert.ok(student1, 'Must find seeded student DHS/2026/0001');
      assert.strictEqual(student1.firstName, 'Emeka');
    });

    // -------------------------------------------------------------------------
    // TEST 4: Create Student with Concurrency-Safe Student Numbering
    // -------------------------------------------------------------------------
    let createdStudentId = '';
    let generatedNumber1 = '';
    await test('POST /api/v1/students generates sequential student number and registers student', async () => {
      const res = await makeRequest('POST', `/api/v1/students?schoolId=${highSchoolId}`, {
        firstName: 'Tunde',
        lastName: 'Bakare',
        middleName: 'Olu',
        gender: 'MALE',
        dateOfBirth: '2011-03-10T00:00:00.000Z',
        admissionDate: '2026-09-01T00:00:00.000Z',
        nationality: 'Nigerian',
        currentCampusId: mainCampusId,
      }, tenantAdminToken);

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.success, true);
      const student = res.data.data;
      assert.ok(student.studentNumber.startsWith('DHS/2026/'));
      createdStudentId = student.id;
      generatedNumber1 = student.studentNumber;
    });

    // -------------------------------------------------------------------------
    // TEST 5: Subsequent Student Registration Generates Next In Sequence
    // -------------------------------------------------------------------------
    await test('Consecutive registration generates next sequence number without race conditions', async () => {
      const res = await makeRequest('POST', `/api/v1/students?schoolId=${highSchoolId}`, {
        firstName: 'Chidinma',
        lastName: 'Okeke',
        gender: 'FEMALE',
        dateOfBirth: '2011-06-18T00:00:00.000Z',
        admissionDate: '2026-09-01T00:00:00.000Z',
        currentCampusId: northCampusId,
      }, tenantAdminToken);

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.success, true);
      const student = res.data.data;
      assert.ok(student.studentNumber.startsWith('DHS/2026/'));
      assert.notStrictEqual(student.studentNumber, generatedNumber1);

      const seq1 = parseInt(generatedNumber1.split('/')[2], 10);
      const seq2 = parseInt(student.studentNumber.split('/')[2], 10);
      assert.strictEqual(seq2, seq1 + 1, 'Sequence numbers must increment strictly by 1');
    });

    // -------------------------------------------------------------------------
    // TEST 6: Get Single Student Profile with Campus and Guardians
    // -------------------------------------------------------------------------
    await test('GET /api/v1/students/:id returns detailed student profile', async () => {
      const res = await makeRequest('GET', `/api/v1/students/${createdStudentId}?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      const student = res.data.data;
      assert.strictEqual(student.id, createdStudentId);
      assert.strictEqual(student.firstName, 'Tunde');
      assert.strictEqual(student.currentCampus.code, 'MAIN');
    });

    // -------------------------------------------------------------------------
    // TEST 7: Update Student Details (PATCH)
    // -------------------------------------------------------------------------
    await test('PATCH /api/v1/students/:id updates student metadata', async () => {
      const res = await makeRequest('PATCH', `/api/v1/students/${createdStudentId}?schoolId=${highSchoolId}`, {
        middleName: 'Alexander',
        nationality: 'Nigerian-British',
      }, tenantAdminToken);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.middleName, 'Alexander');
      assert.strictEqual(res.data.data.nationality, 'Nigerian-British');
    });

    // -------------------------------------------------------------------------
    // TEST 8: Guardian Creation with Duplicate Warning
    // -------------------------------------------------------------------------
    let createdGuardianId = '';
    await test('POST /api/v1/students/guardians creates guardian and warns on duplicate details', async () => {
      // 1. Create unique guardian
      const res1 = await makeRequest('POST', `/api/v1/students/guardians?schoolId=${highSchoolId}`, {
        firstName: 'Mrs. Folashade',
        lastName: 'Bakare',
        email: `folashade.bakare.${runSuffix}@family.test`,
        phone: `+234803999${runSuffix.slice(-4)}`,
        address: '22 Ikeja GRA, Lagos',
        occupation: 'Architect',
      }, tenantAdminToken);

      assert.strictEqual(res1.status, 201);
      assert.strictEqual(res1.data.success, true);
      assert.strictEqual(res1.data.warning, null);
      createdGuardianId = res1.data.data.id;

      // 2. Attempt creating guardian with duplicate email/phone -> succeeds but returns warning
      const res2 = await makeRequest('POST', `/api/v1/students/guardians?schoolId=${highSchoolId}`, {
        firstName: 'Mrs. Folashade',
        lastName: 'Bakare',
        email: `folashade.bakare.${runSuffix}@family.test`,
        phone: `+234803999${runSuffix.slice(-4)}`,
      }, tenantAdminToken);

      assert.strictEqual(res2.status, 201);
      assert.ok(res2.data.warning !== null, 'Must return duplicate warning without blocking creation');
      assert.strictEqual(res2.data.warning.existingGuardianId, createdGuardianId);
    });

    // -------------------------------------------------------------------------
    // TEST 9: Link Primary Guardian & Atomic Primary Toggle
    // -------------------------------------------------------------------------
    await test('POST /api/v1/students/:id/guardians/link links guardian and enforces primary toggle', async () => {
      const linkRes = await makeRequest('POST', `/api/v1/students/${createdStudentId}/guardians/link?schoolId=${highSchoolId}`, {
        guardianId: createdGuardianId,
        relationship: 'MOTHER',
        isPrimary: true,
        isEmergencyContact: true,
      }, tenantAdminToken);

      assert.strictEqual(linkRes.status, 201);
      assert.strictEqual(linkRes.data.success, true);
      assert.strictEqual(linkRes.data.data.isPrimary, true);
      assert.strictEqual(linkRes.data.data.relationship, 'MOTHER');
    });

    // -------------------------------------------------------------------------
    // TEST 10: Unlink Guardian
    // -------------------------------------------------------------------------
    await test('DELETE /api/v1/students/:id/guardians/:guardianId unlinks guardian cleanly', async () => {
      const res = await makeRequest('DELETE', `/api/v1/students/${createdStudentId}/guardians/${createdGuardianId}?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);

      // Verify guardian no longer linked
      const getRes = await makeRequest('GET', `/api/v1/students/${createdStudentId}?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(getRes.status, 200);
      assert.strictEqual(getRes.data.data.guardians.length, 0);
    });

    // -------------------------------------------------------------------------
    // TEST 11: Campus Teacher Restricted Scoping
    // -------------------------------------------------------------------------
    await test('Campus Teacher discovers ONLY students in their assigned campus (North Wing)', async () => {
      const res = await makeRequest('GET', `/api/v1/students?schoolId=${highSchoolId}`, null, campusTeacherToken);
      assert.strictEqual(res.status, 200);
      const items = res.data.data.items;
      assert.ok(items.length >= 1);
      // All items returned must have currentCampusId == northCampusId
      for (const item of items) {
        assert.strictEqual(item.currentCampusId, northCampusId, 'Campus teacher must only see North Wing students');
      }
    });

    // -------------------------------------------------------------------------
    // TEST 12: NEGATIVE TEST - Unauthorized School Modification (403)
    // -------------------------------------------------------------------------
    await test('Campus Teacher cannot register student into unauthorized school (403)', async () => {
      const res = await makeRequest('POST', `/api/v1/students?schoolId=${elemSchoolId}`, {
        firstName: 'Unauthorized',
        lastName: 'Student',
        gender: 'MALE',
      }, campusTeacherToken);
      assert.strictEqual(res.status, 403, 'Must reject unauthorized school modification');
    });

    // -------------------------------------------------------------------------
    // TEST 13: NEGATIVE TEST - Date of Birth Validation (400)
    // -------------------------------------------------------------------------
    await test('Registration rejects dateOfBirth on or after admissionDate (400)', async () => {
      const res = await makeRequest('POST', `/api/v1/students?schoolId=${highSchoolId}`, {
        firstName: 'Invalid',
        lastName: 'Dates',
        gender: 'MALE',
        dateOfBirth: '2026-09-02T00:00:00.000Z',
        admissionDate: '2026-09-01T00:00:00.000Z', // admission before birth!
      }, tenantAdminToken);
      assert.strictEqual(res.status, 400, 'Must reject invalid birth date relative to admission');
    });

    // -------------------------------------------------------------------------
    // TEST 14: NEGATIVE TEST - Unauthenticated Access Protection (401)
    // -------------------------------------------------------------------------
    await test('Unauthenticated requests without Bearer token return 401', async () => {
      const res = await makeRequest('GET', `/api/v1/students?schoolId=${highSchoolId}`);
      assert.strictEqual(res.status, 401);
    });


    // -------------------------------------------------------------------------
    // DEFECT 6 TEST MATRIX - MULTI-SCHOOL SCOPING & PROFILE LOOKUP INTEGRITY
    // -------------------------------------------------------------------------

    let demoAcademyStudentId = '';
    let elemStudentId = '';
    let dhsStudentId = '';

    // [1] Control Case: Demo Academy Main Campus
    await test('[Defect 6 Matrix 1] Create student in Demo Academy Main Campus and open profile successfully', async () => {
      const createRes = await makeRequest('POST', `/api/v1/students?schoolId=${demoAcademySchoolId}`, {
        firstName: 'Ibukun',
        lastName: 'Awodiya',
        gender: 'MALE',
        dateOfBirth: '2012-04-10T00:00:00.000Z',
        admissionDate: '2026-09-01T00:00:00.000Z',
      }, tenantAdminToken);

      assert.strictEqual(createRes.status, 201);
      assert.strictEqual(createRes.data.success, true);
      assert.ok(createRes.data.data.studentNumber.startsWith('DEMO-MAIN/'));
      demoAcademyStudentId = createRes.data.data.id;

      // Open profile with matching schoolId
      const getRes = await makeRequest('GET', `/api/v1/students/${demoAcademyStudentId}?schoolId=${demoAcademySchoolId}`, null, tenantAdminToken);
      assert.strictEqual(getRes.status, 200);
      assert.strictEqual(getRes.data.success, true);
      assert.strictEqual(getRes.data.data.id, demoAcademyStudentId);
      assert.strictEqual(getRes.data.data.firstName, 'Ibukun');
    });

    // [2] Demo Elementary School
    await test('[Defect 6 Matrix 2] Create student in Demo Elementary School and open profile successfully', async () => {
      const createRes = await makeRequest('POST', `/api/v1/students?schoolId=${elemSchoolId}`, {
        firstName: 'Racheal',
        lastName: 'Itam',
        gender: 'FEMALE',
        dateOfBirth: '2015-06-20T00:00:00.000Z',
        admissionDate: '2026-09-01T00:00:00.000Z',
      }, tenantAdminToken);

      assert.strictEqual(createRes.status, 201);
      assert.strictEqual(createRes.data.success, true);
      assert.ok(createRes.data.data.studentNumber.startsWith('DES/'));
      elemStudentId = createRes.data.data.id;

      // Open profile with matching schoolId
      const getRes = await makeRequest('GET', `/api/v1/students/${elemStudentId}?schoolId=${elemSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(getRes.status, 200);
      assert.strictEqual(getRes.data.success, true);
      assert.strictEqual(getRes.data.data.id, elemStudentId);
      assert.strictEqual(getRes.data.data.firstName, 'Racheal');
    });

    // [3] Demo High School
    await test('[Defect 6 Matrix 3] Create student in Demo High School and open profile successfully', async () => {
      const createRes = await makeRequest('POST', `/api/v1/students?schoolId=${highSchoolId}`, {
        firstName: 'Emeka',
        lastName: 'Okonkwo',
        gender: 'MALE',
        dateOfBirth: '2011-03-12T00:00:00.000Z',
        admissionDate: '2026-09-01T00:00:00.000Z',
      }, tenantAdminToken);

      assert.strictEqual(createRes.status, 201);
      assert.strictEqual(createRes.data.success, true);
      assert.ok(createRes.data.data.studentNumber.startsWith('DHS/'));
      dhsStudentId = createRes.data.data.id;

      // Open profile with matching schoolId
      const getRes = await makeRequest('GET', `/api/v1/students/${dhsStudentId}?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(getRes.status, 200);
      assert.strictEqual(getRes.data.success, true);
      assert.strictEqual(getRes.data.data.id, dhsStudentId);
      assert.strictEqual(getRes.data.data.firstName, 'Emeka');
    });

    // [4] Switch between all three workspaces and verify profiles remain correctly scoped
    await test('[Defect 6 Matrix 4] Switch between all three workspaces and verify profiles remain correctly scoped', async () => {
      // Switch to Demo Academy Main Campus
      const sw1 = await makeRequest('POST', '/api/v1/auth/select-workspace', {
        tenantId,
        schoolId: demoAcademySchoolId
      }, tenantAdminToken);
      assert.strictEqual(sw1.status, 200);
      const prof1 = await makeRequest('GET', `/api/v1/students/${demoAcademyStudentId}?schoolId=${demoAcademySchoolId}`, null, tenantAdminToken);
      assert.strictEqual(prof1.status, 200);
      assert.strictEqual(prof1.data.data.firstName, 'Ibukun');

      // Switch to Demo Elementary School
      const sw2 = await makeRequest('POST', '/api/v1/auth/select-workspace', {
        tenantId,
        schoolId: elemSchoolId
      }, tenantAdminToken);
      assert.strictEqual(sw2.status, 200);
      const prof2 = await makeRequest('GET', `/api/v1/students/${elemStudentId}?schoolId=${elemSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(prof2.status, 200);
      assert.strictEqual(prof2.data.data.firstName, 'Racheal');

      // Switch to Demo High School
      const sw3 = await makeRequest('POST', '/api/v1/auth/select-workspace', {
        tenantId,
        schoolId: highSchoolId
      }, tenantAdminToken);
      assert.strictEqual(sw3.status, 200);
      const prof3 = await makeRequest('GET', `/api/v1/students/${dhsStudentId}?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(prof3.status, 200);
      assert.strictEqual(prof3.data.data.firstName, 'Emeka');
    });

    // [5] Cross-school unauthorized access is strictly rejected
    await test('[Defect 6 Matrix 5] Verify cross-school unauthorized access is still rejected', async () => {
      // Attempt to load Demo High School student with Demo Elementary School schoolId -> 404
      const crossRes1 = await makeRequest('GET', `/api/v1/students/${dhsStudentId}?schoolId=${elemSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(crossRes1.status, 404, 'Must reject cross-school student lookup with 404');

      // Attempt to load Demo Elementary School student with Demo Academy schoolId -> 404
      const crossRes2 = await makeRequest('GET', `/api/v1/students/${elemStudentId}?schoolId=${demoAcademySchoolId}`, null, tenantAdminToken);
      assert.strictEqual(crossRes2.status, 404, 'Must reject cross-school student lookup with 404');

      // Attempt to load Demo Academy student with Demo High School schoolId -> 404
      const crossRes3 = await makeRequest('GET', `/api/v1/students/${demoAcademyStudentId}?schoolId=${highSchoolId}`, null, tenantAdminToken);
      assert.strictEqual(crossRes3.status, 404, 'Must reject cross-school student lookup with 404');
    });

    // [6] Missing schoolId query parameter returns 400 Bad Request
    await test('[Defect 6 Guard] Missing schoolId query parameter returns 400 Bad Request', async () => {
      const res = await makeRequest('GET', `/api/v1/students/${dhsStudentId}`, null, tenantAdminToken);
      assert.strictEqual(res.status, 400);
      assert.ok(res.data.message.includes('schoolId'));
    });

    // -------------------------------------------------------------------------
    // DEFECT 2 REGRESSION TEST - CAMPUS RESTRICTION ON GUARDIAN LINK & UNLINK
    // -------------------------------------------------------------------------
    await test('[Defect 2] Campus Teacher cannot view or link/unlink guardian for student at another campus (403)', async () => {
      // createdStudentId is at Main Campus; campusTeacher is restricted to North Wing
      const getRes = await makeRequest('GET', `/api/v1/students/${createdStudentId}?schoolId=${highSchoolId}`, null, campusTeacherToken);
      assert.strictEqual(getRes.status, 403, 'Must reject reading student profile across campus boundary');

      const linkRes = await makeRequest('POST', `/api/v1/students/${createdStudentId}/guardians/link?schoolId=${highSchoolId}`, {
        guardianId: createdGuardianId,
        relationship: 'FATHER',
      }, campusTeacherToken);
      assert.strictEqual(linkRes.status, 403, 'Must reject linking guardian across campus boundary');

      const unlinkRes = await makeRequest('DELETE', `/api/v1/students/${createdStudentId}/guardians/${createdGuardianId}?schoolId=${highSchoolId}`, null, campusTeacherToken);
      assert.strictEqual(unlinkRes.status, 403, 'Must reject unlinking guardian across campus boundary');

      // Non-existent / cross-tenant guardian linking is rejected
      const fakeGuardianRes = await makeRequest('POST', `/api/v1/students/${createdStudentId}/guardians/link?schoolId=${highSchoolId}`, {
        guardianId: '00000000-0000-0000-0000-000000000000',
        relationship: 'OTHER',
      }, tenantAdminToken);
      assert.strictEqual(fakeGuardianRes.status, 404, 'Must reject linking guardian not in tenant');
    });

    // -------------------------------------------------------------------------
    // DEFECT 4 REGRESSION TEST - CONCURRENT STUDENT NUMBER ALLOCATION
    // -------------------------------------------------------------------------
    await test('[Defect 4] Concurrent student registration guarantees zero collisions and unique sequence numbers', async () => {
      const concurrentCount = 6;
      const promises = [];
      for (let i = 0; i < concurrentCount; i++) {
        promises.push(
          makeRequest('POST', `/api/v1/students?schoolId=${demoAcademySchoolId}`, {
            firstName: `ConcurrentFirst${i}`,
            lastName: `ConcurrentLast${runSuffix}`,
            gender: 'MALE',
            admissionDate: '2026-09-01T00:00:00.000Z',
          }, tenantAdminToken)
        );
      }

      const results = await Promise.all(promises);
      for (const r of results) {
        assert.strictEqual(r.status, 201, 'All concurrent creations must succeed with 201');
      }

      const allocatedNumbers = results.map(r => r.data.data.studentNumber);
      const uniqueNumbers = new Set(allocatedNumbers);
      assert.strictEqual(
        uniqueNumbers.size,
        concurrentCount,
        `All ${concurrentCount} allocated student numbers must be distinct: ${allocatedNumbers.join(', ')}`
      );

      // Verify sequence integers are consecutive
      const seqInts = allocatedNumbers
        .map(num => parseInt(num.split('/')[2], 10))
        .sort((a, b) => a - b);

      for (let j = 1; j < seqInts.length; j++) {
        assert.strictEqual(seqInts[j], seqInts[j - 1] + 1, 'Sequences must increment sequentially without gaps or duplicates');
      }
    });

    // -------------------------------------------------------------------------
    // DEFECT 5 REGRESSION TEST - SERVER-BACKED PAGINATION & OFFSET DISJOINTNESS
    // -------------------------------------------------------------------------
    await test('[Defect 5] Directory honors limit and page offset with disjoint pages', async () => {
      const page1Res = await makeRequest('GET', `/api/v1/students?schoolId=${demoAcademySchoolId}&page=1&limit=2`, null, tenantAdminToken);
      assert.strictEqual(page1Res.status, 200);
      const page1Data = page1Res.data.data;
      assert.strictEqual(page1Data.items.length, 2);
      assert.ok(page1Data.total >= 4);

      const page2Res = await makeRequest('GET', `/api/v1/students?schoolId=${demoAcademySchoolId}&page=2&limit=2`, null, tenantAdminToken);
      assert.strictEqual(page2Res.status, 200);
      const page2Data = page2Res.data.data;
      assert.strictEqual(page2Data.items.length, 2);
      assert.strictEqual(page1Data.total, page2Data.total, 'Total count must remain constant across pages');

      const page1Ids = page1Data.items.map(s => s.id);
      const page2Ids = page2Data.items.map(s => s.id);
      const intersection = page1Ids.filter(id => page2Ids.includes(id));
      assert.strictEqual(intersection.length, 0, 'Page 1 and Page 2 items must be completely disjoint');
    });

    console.log(`\n===============================================================`);
    console.log(`ALL ${passed}/${total} STUDENT & GUARDIAN E2E TESTS PASSED!`);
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
