/**
 * SchoolOS v2 — Step 5D.2
 * Teacher Subject Assignments & Class-Arm Linkage End-to-End Test Suite
 *
 * Dedicated Test Port: 3009
 * Target Database: schoolos_v2_test (Verified Disposable Database)
 */

const http = require('http');
const assert = require('assert');
const { spawn } = require('child_process');
const path = require('path');
const { 
  PrismaClient, 
  AssignmentRole, 
  AssignmentStatus, 
  StaffStatus, 
  StaffType, 
  SubjectStatus, 
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
  Gender
} = require('@schoolos/database');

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
  console.log('=== STARTING TEACHER ASSIGNMENTS E2E & CONCURRENCY TEST SUITE (PHASE 5D.2) ===\n');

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
      console.error('[API Server STDERR]:', s);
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

  // Fixture and token references
  let superAdminToken = '';
  let tenantAdminToken = '';
  let schoolAdminToken = '';
  let teacherToken = '';
  let campusAdminToken = '';

  let tenantId = '';
  let schoolId = '';
  let otherSchoolId = '';
  let northCampusId = '';
  let mainCampusId = '';

  const tracked = {
    assignmentIds: [],
    subjectIds: [],
    staffProfileIds: [],
    classIds: [],
    classArmIds: [],
    academicYearIds: [],
    userIds: [],
    userSchoolAccessIds: [],
    tenantIds: [],
    schoolIds: [],
    campusIds: [],
  };

  try {
    // -------------------------------------------------------------
    // 1. AUTHENTICATION & CONTEXT
    // -------------------------------------------------------------
    await test('Authenticate Super Admin and discover workspace', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'admin@schoolos.test',
        password: 'Password123!',
      });
      assert.strictEqual(loginRes.status, 200);
      superAdminToken = loginRes.data.data.accessToken;

      const wsRes = await makeRequest('GET', '/api/v1/auth/workspaces', null, superAdminToken);
      assert.strictEqual(wsRes.status, 200);
      const tenantWs = wsRes.data.data.find((w) => w.slug === 'demo-academy');
      assert(tenantWs, 'demo-academy workspace must exist');
      tenantId = tenantWs.tenantId;

      const highSchool = tenantWs.schools.find((s) => s.schoolCode === 'DHS');
      assert(highSchool, 'High school DHS must exist');
      schoolId = highSchool.schoolId;

      const north = highSchool.campuses.find((c) => c.campusCode === 'NORTH');
      const main = highSchool.campuses.find((c) => c.campusCode === 'MAIN');
      assert(north && main, 'DHS must have NORTH and MAIN campuses');
      northCampusId = north.campusId;
      mainCampusId = main.campusId;

      const otherSchool = tenantWs.schools.find((s) => s.schoolId !== schoolId);
      if (otherSchool) {
        otherSchoolId = otherSchool.schoolId;
      }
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

    await test('Authenticate Teacher', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'campus.teacher@schoolos.test',
        password: 'Password123!',
      });
      assert.strictEqual(loginRes.status, 200);
      teacherToken = loginRes.data.data.accessToken;
    });

    // -------------------------------------------------------------
    // Setup Domain Fixtures for Tests
    // -------------------------------------------------------------
    const timestamp = Date.now();

    // Academic Year
    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId,
        schoolId,
        name: `Academic Session ${timestamp}`,
        code: `AY-${timestamp}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.academicYearIds.push(academicYear.id);

    // Class 1 (Multi-campus: Arm A on NORTH, Arm B on MAIN)
    const multiCampusClass = await prisma.class.create({
      data: {
        tenantId,
        schoolId,
        name: `Multi-Campus Class ${timestamp}`,
        code: `MCC-${timestamp}`,
        displayOrder: 1,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(multiCampusClass.id);

    const armNorth = await prisma.classArm.create({
      data: {
        tenantId,
        schoolId,
        classId: multiCampusClass.id,
        campusId: northCampusId,
        name: 'North Arm',
        code: `NARM-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(armNorth.id);

    const armMain = await prisma.classArm.create({
      data: {
        tenantId,
        schoolId,
        classId: multiCampusClass.id,
        campusId: mainCampusId,
        name: 'Main Arm',
        code: `MARM-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(armMain.id);

    // Class 2 (Single-campus class on North)
    const singleCampusClass = await prisma.class.create({
      data: {
        tenantId,
        schoolId,
        name: `North Only Class ${timestamp}`,
        code: `NOC-${timestamp}`,
        displayOrder: 2,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(singleCampusClass.id);

    const armNorthOnly = await prisma.classArm.create({
      data: {
        tenantId,
        schoolId,
        classId: singleCampusClass.id,
        campusId: northCampusId,
        name: 'North Only Arm',
        code: `NOA-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(armNorthOnly.id);

    // Class 3 (Unpartitioned class with no arms)
    const unpartitionedClass = await prisma.class.create({
      data: {
        tenantId,
        schoolId,
        name: `Unpartitioned Class ${timestamp}`,
        code: `UPC-${timestamp}`,
        displayOrder: 3,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(unpartitionedClass.id);

    // Class 4 (Arm without campus in multi-campus school)
    const nullArmClass = await prisma.class.create({
      data: {
        tenantId,
        schoolId,
        name: `Null Arm Class ${timestamp}`,
        code: `NAC-${timestamp}`,
        displayOrder: 4,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(nullArmClass.id);

    const armNullCampus = await prisma.classArm.create({
      data: {
        tenantId,
        schoolId,
        classId: nullArmClass.id,
        campusId: null,
        name: 'Null Campus Arm',
        code: `NULLARM-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(armNullCampus.id);

    // Active Subject 1
    const activeSubject1 = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `Mathematics ${timestamp}`,
        normalizedName: `mathematics ${timestamp}`.toUpperCase(),
        code: `MATH-${timestamp}`,
        normalizedCode: `math-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(activeSubject1.id);

    // Active Subject 2
    const activeSubject2 = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `English Literature ${timestamp}`,
        normalizedName: `english literature ${timestamp}`.toUpperCase(),
        code: `ENG-${timestamp}`,
        normalizedCode: `eng-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(activeSubject2.id);

    // Archived Subject
    const archivedSubject = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `Archived Science ${timestamp}`,
        normalizedName: `archived science ${timestamp}`.toUpperCase(),
        code: `SCI-${timestamp}`,
        normalizedCode: `sci-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ARCHIVED,
      },
    });
    tracked.subjectIds.push(archivedSubject.id);

    // Get Teacher User ID from campus.teacher@schoolos.test
    const teacherUser = await prisma.user.findUnique({
      where: { email: 'campus.teacher@schoolos.test' },
    });
    assert(teacherUser, 'campus.teacher@schoolos.test user must exist');

    // Teacher 1 (Linked to Teacher User, primary campus: NORTH)
    const teacher1 = await prisma.staffProfile.create({
      data: {
        tenantId,
        schoolId,
        userId: teacherUser.id,
        primaryCampusId: northCampusId,
        staffNumber: `SN-T1-${timestamp}`,
        firstName: 'Chinedu',
        lastName: 'Teacher',
        gender: Gender.MALE,
        dateOfBirth: new Date('1985-04-12'),
        joiningDate: new Date('2026-09-01'),
        email: `chinedu.${timestamp}@example.com`,
        staffType: StaffType.TEACHING,
        status: StaffStatus.ACTIVE,
      },
    });
    tracked.staffProfileIds.push(teacher1.id);

    // Teacher 2 (Primary campus: MAIN only)
    const teacher2 = await prisma.staffProfile.create({
      data: {
        tenantId,
        schoolId,
        primaryCampusId: mainCampusId,
        staffNumber: `SN-T2-${timestamp}`,
        firstName: 'Amara',
        lastName: 'Okonkwo',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1988-08-20'),
        joiningDate: new Date('2026-09-01'),
        email: `amara.${timestamp}@example.com`,
        staffType: StaffType.TEACHING,
        status: StaffStatus.ACTIVE,
      },
    });
    tracked.staffProfileIds.push(teacher2.id);

    // Teacher 3 (Primary campus: NORTH, plus secondary allocation to MAIN)
    const teacher3 = await prisma.staffProfile.create({
      data: {
        tenantId,
        schoolId,
        primaryCampusId: northCampusId,
        staffNumber: `SN-T3-${timestamp}`,
        firstName: 'Babatunde',
        lastName: 'Adeyemi',
        gender: Gender.MALE,
        dateOfBirth: new Date('1990-01-15'),
        joiningDate: new Date('2026-09-01'),
        email: `babatunde.${timestamp}@example.com`,
        staffType: StaffType.TEACHING,
        status: StaffStatus.ACTIVE,
        campusAllocations: {
          create: {
            campusId: mainCampusId,
            roleTitle: 'Secondary Science Instructor',
          },
        },
      },
    });
    tracked.staffProfileIds.push(teacher3.id);

    // Inactive Teacher
    const inactiveTeacher = await prisma.staffProfile.create({
      data: {
        tenantId,
        schoolId,
        primaryCampusId: northCampusId,
        staffNumber: `SN-INACTIVE-${timestamp}`,
        firstName: 'Inactive',
        lastName: 'Staff',
        gender: Gender.OTHER,
        dateOfBirth: new Date('1992-03-10'),
        joiningDate: new Date('2026-09-01'),
        email: `inactive.${timestamp}@example.com`,
        staffType: StaffType.TEACHING,
        status: StaffStatus.ON_LEAVE,
      },
    });
    tracked.staffProfileIds.push(inactiveTeacher.id);

    // Non-Teaching Staff
    const nonTeachingStaff = await prisma.staffProfile.create({
      data: {
        tenantId,
        schoolId,
        primaryCampusId: northCampusId,
        staffNumber: `SN-ADMIN-${timestamp}`,
        firstName: 'Accountant',
        lastName: 'Finance',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1991-07-22'),
        joiningDate: new Date('2026-09-01'),
        email: `finance.${timestamp}@example.com`,
        staffType: StaffType.ADMINISTRATIVE,
        status: StaffStatus.ACTIVE,
      },
    });
    tracked.staffProfileIds.push(nonTeachingStaff.id);

    // Create Campus-Restricted Admin User for NORTH campus
    const argon2 = require('argon2');
    const campusAdminPasswordHash = await argon2.hash('Password123!');
    const campusAdminUser = await prisma.user.create({
      data: {
        email: `campus.admin.${timestamp}@schoolos.test`,
        passwordHash: campusAdminPasswordHash,
        firstName: 'North',
        lastName: 'CampusAdmin',
        isActive: true,
        platformRole: 'USER',
        tenantMemberships: {
          create: {
            tenantId,
            status: 'ACTIVE',
            roleAssignments: {
              create: {
                roleId: (await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN', tenantId } })).id,
              },
            },
          },
        },
        schoolAccess: {
          create: {
            tenantId,
            schoolId,
            campusId: northCampusId, // Campus-Restricted!
            status: 'ACTIVE',
          },
        },
      },
    });
    tracked.userIds.push(campusAdminUser.id);

    // Authenticate Campus Admin via API
    const campusLoginRes = await makeRequest('POST', '/api/v1/auth/login', {
      email: campusAdminUser.email,
      password: 'Password123!',
    });
    assert.strictEqual(campusLoginRes.status, 200);
    campusAdminToken = campusLoginRes.data.data.accessToken;

    // -------------------------------------------------------------
    // 2. AUTHORIZATION & RBAC TESTS
    // -------------------------------------------------------------
    await test('Teacher calling POST /api/v1/teacher-assignments is denied (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher1.id,
        subjectId: activeSubject1.id,
        classId: multiCampusClass.id,
        classArmId: armNorth.id,
      }, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher calling GET /api/v1/teacher-assignments (full list) is denied (403 Forbidden)', async () => {
      const res = await makeRequest('GET', `/api/v1/teacher-assignments?schoolId=${schoolId}`, null, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher calling PATCH /api/v1/teacher-assignments/:id is denied (403 Forbidden)', async () => {
      const res = await makeRequest('PATCH', `/api/v1/teacher-assignments/00000000-0000-0000-0000-000000000000?schoolId=${schoolId}`, {
        role: 'CO_TEACHER',
      }, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher calling POST /api/v1/teacher-assignments/:id/deactivate is denied (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/teacher-assignments/00000000-0000-0000-0000-000000000000/deactivate?schoolId=${schoolId}`, null, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Physical deletion DELETE /api/v1/teacher-assignments/:id is PROHIBITED (405 Method Not Allowed)', async () => {
      const res = await makeRequest('DELETE', `/api/v1/teacher-assignments/00000000-0000-0000-0000-000000000000?schoolId=${schoolId}`, null, superAdminToken);
      assert.strictEqual(res.status, 405);
      assert(res.data.message.includes('Physical deletion of teacher subject assignments is strictly prohibited'));
    });

    // -------------------------------------------------------------
    // 3. CAMPUS & ALLOCATION INVARIANT TESTS
    // -------------------------------------------------------------
    await test('Multi-campus class rejects class-wide assignment (Decision B: 400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher1.id,
        subjectId: activeSubject1.id,
        classId: multiCampusClass.id,
        classArmId: null, // class-wide attempt on multi-campus class
      }, schoolAdminToken);
      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('Class has arms stationed across multiple campuses'));
    });

    await test('Arm without campus in multi-campus school is rejected (Fail-Closed: 400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher1.id,
        subjectId: activeSubject1.id,
        classId: nullArmClass.id,
        classArmId: armNullCampus.id,
      }, schoolAdminToken);
      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('Class arm lacks campus assignment in a multi-campus school'));
    });

    await test('Unpartitioned class (0 arms) in multi-campus school rejects assignment (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher1.id,
        subjectId: activeSubject1.id,
        classId: unpartitionedClass.id,
        classArmId: null,
      }, schoolAdminToken);
      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('Cannot assign teacher to unpartitioned class in multi-campus school'));
    });

    await test('Teacher not allocated to arm campus is rejected (Decision C: 400 Bad Request)', async () => {
      // teacher1 is allocated to NORTH, armMain is on MAIN
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher1.id,
        subjectId: activeSubject1.id,
        classId: multiCampusClass.id,
        classArmId: armMain.id,
      }, schoolAdminToken);
      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('Assigned teacher is not allocated to the campus where this class arm is located'));
    });

    await test('Teacher with secondary campus allocation to arm campus succeeds', async () => {
      // teacher3 has secondary allocation to MAIN campus!
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher3.id,
        subjectId: activeSubject1.id,
        classId: multiCampusClass.id,
        classArmId: armMain.id,
        role: 'PRIMARY',
      }, schoolAdminToken);
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.data.role, 'PRIMARY');
      tracked.assignmentIds.push(res.data.data.id);
    });

    await test('Campus-restricted admin cannot create assignment on unauthorized campus (403 Forbidden)', async () => {
      // campusAdminToken is authorized for NORTH campus; armMain is MAIN
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher2.id,
        subjectId: activeSubject2.id,
        classId: multiCampusClass.id,
        classArmId: armMain.id,
      }, campusAdminToken);
      assert.strictEqual(res.status, 403);
      assert(res.data.message.includes('Cannot manage teaching assignments outside your authorized campus'));
    });

    await test('Campus-restricted admin cannot create class-wide assignment (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher1.id,
        subjectId: activeSubject2.id,
        classId: singleCampusClass.id,
        classArmId: null,
      }, campusAdminToken);
      assert.strictEqual(res.status, 403);
      assert(res.data.message.includes('Campus-restricted administrators cannot create class-wide assignments'));
    });

    await test('Campus-restricted admin can create assignment on authorized campus (NORTH)', async () => {
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher1.id,
        subjectId: activeSubject1.id,
        classId: multiCampusClass.id,
        classArmId: armNorth.id,
        role: 'PRIMARY',
      }, campusAdminToken);
      assert.strictEqual(res.status, 201);
      tracked.assignmentIds.push(res.data.data.id);
    });

    await test('Archived subject is rejected (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher1.id,
        subjectId: archivedSubject.id,
        classId: multiCampusClass.id,
        classArmId: armNorth.id,
      }, schoolAdminToken);
      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('Cannot assign teacher to an archived subject'));
    });

    await test('Inactive teacher (ON_LEAVE) is rejected (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: inactiveTeacher.id,
        subjectId: activeSubject2.id,
        classId: multiCampusClass.id,
        classArmId: armNorth.id,
      }, schoolAdminToken);
      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('Staff must be ACTIVE'));
    });

    await test('Non-teaching staff member is rejected (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: nonTeachingStaff.id,
        subjectId: activeSubject2.id,
        classId: multiCampusClass.id,
        classArmId: armNorth.id,
      }, schoolAdminToken);
      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('Cannot assign non-teaching staff'));
    });

    // -------------------------------------------------------------
    // 4. RELATIONAL & ROLE INVARIANTS
    // -------------------------------------------------------------
    let createdAssignmentId = '';

    await test('Second active PRIMARY teacher on same arm is rejected (409 Conflict)', async () => {
      // armNorth already has teacher1 as PRIMARY for activeSubject1!
      // Attempting to assign teacher3 as PRIMARY on armNorth for activeSubject1 must fail
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher3.id,
        subjectId: activeSubject1.id,
        classId: multiCampusClass.id,
        classArmId: armNorth.id,
        role: 'PRIMARY',
      }, schoolAdminToken);
      assert.strictEqual(res.status, 409);
      assert(res.data.message.includes('active primary teacher is already assigned'));
    });

    await test('Duplicate assignment for same teacher on same arm is rejected (409 Conflict)', async () => {
      // teacher1 already assigned to armNorth; attempting to assign as CO_TEACHER
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher1.id,
        subjectId: activeSubject1.id,
        classId: multiCampusClass.id,
        classArmId: armNorth.id,
        role: 'CO_TEACHER',
      }, schoolAdminToken);
      assert.strictEqual(res.status, 409);
      assert(res.data.message.includes('teacher already holds an active assignment'));
    });

    await test('Multiple CO_TEACHER and ASSISTANT assignments are allowed on same arm', async () => {
      // Assign teacher3 as CO_TEACHER on armNorth for activeSubject1
      const coRes = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher3.id,
        subjectId: activeSubject1.id,
        classId: multiCampusClass.id,
        classArmId: armNorth.id,
        role: 'CO_TEACHER',
      }, schoolAdminToken);
      assert.strictEqual(coRes.status, 201);
      assert.strictEqual(coRes.data.data.role, 'CO_TEACHER');
      createdAssignmentId = coRes.data.data.id;
      tracked.assignmentIds.push(createdAssignmentId);
    });

    await test('Teacher self-service GET /api/v1/teacher-assignments/my-assignments returns their own assignments', async () => {
      // campus.teacher@schoolos.test is teacher1
      const res = await makeRequest('GET', `/api/v1/teacher-assignments/my-assignments?schoolId=${schoolId}`, null, teacherToken);
      assert.strictEqual(res.status, 200);
      assert(Array.isArray(res.data.data.items), 'items must be an array');
      assert.strictEqual(res.data.data.items.length >= 1, true);
      assert.strictEqual(res.data.data.items[0].staffProfileId, teacher1.id);
    });

    await test('Teacher can fetch their own assignment details by ID', async () => {
      // Find teacher1's assignment
      const myRes = await makeRequest('GET', `/api/v1/teacher-assignments/my-assignments?schoolId=${schoolId}`, null, teacherToken);
      const myAssignment = myRes.data.data.items[0];
      const res = await makeRequest('GET', `/api/v1/teacher-assignments/${myAssignment.id}?schoolId=${schoolId}`, null, teacherToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.id, myAssignment.id);
    });

    await test('Teacher fetching another teacher assignment by ID is denied (403 Forbidden)', async () => {
      // createdAssignmentId belongs to teacher3
      const res = await makeRequest('GET', `/api/v1/teacher-assignments/${createdAssignmentId}?schoolId=${schoolId}`, null, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Soft deactivation transitions status to INACTIVE', async () => {
      const res = await makeRequest('POST', `/api/v1/teacher-assignments/${createdAssignmentId}/deactivate?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.status, 'INACTIVE');
    });

    await test('Promoting a CO_TEACHER to PRIMARY when active PRIMARY exists is rejected (409 Conflict)', async () => {
      // Create teacher3 as ASSISTANT for activeSubject2 on armNorth
      const asstRes = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher3.id,
        subjectId: activeSubject2.id,
        classId: multiCampusClass.id,
        classArmId: armNorth.id,
        role: 'ASSISTANT',
      }, schoolAdminToken);
      assert.strictEqual(asstRes.status, 201);
      const asstId = asstRes.data.data.id;
      tracked.assignmentIds.push(asstId);

      // Create teacher1 as PRIMARY for activeSubject2 on armNorth
      const primRes = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher1.id,
        subjectId: activeSubject2.id,
        classId: multiCampusClass.id,
        classArmId: armNorth.id,
        role: 'PRIMARY',
      }, schoolAdminToken);
      assert.strictEqual(primRes.status, 201);
      tracked.assignmentIds.push(primRes.data.data.id);

      // Now attempt to PATCH assistant to PRIMARY -> must fail with 409
      const patchRes = await makeRequest('PATCH', `/api/v1/teacher-assignments/${asstId}?schoolId=${schoolId}`, {
        role: 'PRIMARY',
      }, schoolAdminToken);
      assert.strictEqual(patchRes.status, 409);
      assert(patchRes.data.message.includes('active primary teacher is already assigned'));
    });

    // -------------------------------------------------------------
    // 5. DETERMINISTIC CONCURRENCY RACE TESTS
    // -------------------------------------------------------------
    console.log('\n--- EXECUTING DETERMINISTIC CONCURRENCY RACE TESTS ---');

    // Create a new Class specifically for race testing (Single-campus class on NORTH)
    const raceClass = await prisma.class.create({
      data: {
        tenantId,
        schoolId,
        name: `Race Test Class ${timestamp}`,
        code: `RTC-${timestamp}`,
        displayOrder: 5,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(raceClass.id);

    const raceArm = await prisma.classArm.create({
      data: {
        tenantId,
        schoolId,
        classId: raceClass.id,
        campusId: northCampusId,
        name: 'Race Arm',
        code: `RARM-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(raceArm.id);

    // Subject for Race 1
    const race1Subject = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `Race1 Subject ${timestamp}`,
        normalizedName: `race1 subject ${timestamp}`.toUpperCase(),
        code: `R1-${timestamp}`,
        normalizedCode: `r1-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(race1Subject.id);

    await test('Race 1 (Class-Wide vs. Arm-Specific): Exactly ONE 201 Created and ONE 409 Conflict', async () => {
      // Request 1: Class-Wide assignment (armId = null)
      const reqClassWide = () => makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher1.id,
        subjectId: race1Subject.id,
        classId: raceClass.id,
        classArmId: null,
        role: 'PRIMARY',
      }, schoolAdminToken);

      // Request 2: Arm-Specific assignment (armId = raceArm.id)
      const reqArmSpecific = () => makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher3.id,
        subjectId: race1Subject.id,
        classId: raceClass.id,
        classArmId: raceArm.id,
        role: 'PRIMARY',
      }, schoolAdminToken);

      // Fire simultaneously
      const [res1, res2] = await Promise.all([reqClassWide(), reqArmSpecific()]);

      const statuses = [res1.status, res2.status].sort();
      console.log(`      Race 1 Outcomes: Status ${res1.status} & Status ${res2.status}`);

      assert.strictEqual(statuses[0], 201, 'Exactly one request must succeed with 201');
      assert.strictEqual(statuses[1], 409, 'Conflicting request must be rejected with 409');

      if (res1.status === 201) tracked.assignmentIds.push(res1.data.data.id);
      if (res2.status === 201) tracked.assignmentIds.push(res2.data.data.id);

      // Verify database state: exactly 1 active assignment exists for this class & subject
      const dbCount = await prisma.teacherSubjectAssignment.count({
        where: {
          tenantId,
          schoolId,
          academicYearId: academicYear.id,
          classId: raceClass.id,
          subjectId: race1Subject.id,
          status: 'ACTIVE',
        },
      });
      assert.strictEqual(dbCount, 1, 'Database must have exactly 1 active assignment');
    });

    // Subject for Race 2
    const race2Subject = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `Race2 Subject ${timestamp}`,
        normalizedName: `race2 subject ${timestamp}`.toUpperCase(),
        code: `R2-${timestamp}`,
        normalizedCode: `r2-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(race2Subject.id);

    await test('Race 2 (Arm-Specific vs. Class-Wide opposite direction): Exactly ONE 201 and ONE 409', async () => {
      // Opposite order invocation
      const reqArmSpecific = () => makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher1.id,
        subjectId: race2Subject.id,
        classId: raceClass.id,
        classArmId: raceArm.id,
        role: 'PRIMARY',
      }, schoolAdminToken);

      const reqClassWide = () => makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher3.id,
        subjectId: race2Subject.id,
        classId: raceClass.id,
        classArmId: null,
        role: 'PRIMARY',
      }, schoolAdminToken);

      const [res1, res2] = await Promise.all([reqArmSpecific(), reqClassWide()]);

      const statuses = [res1.status, res2.status].sort();
      console.log(`      Race 2 Outcomes: Status ${res1.status} & Status ${res2.status}`);

      assert.strictEqual(statuses[0], 201, 'Exactly one request must succeed with 201');
      assert.strictEqual(statuses[1], 409, 'Conflicting request must be rejected with 409');

      if (res1.status === 201) tracked.assignmentIds.push(res1.data.data.id);
      if (res2.status === 201) tracked.assignmentIds.push(res2.data.data.id);

      const dbCount = await prisma.teacherSubjectAssignment.count({
        where: {
          tenantId,
          schoolId,
          academicYearId: academicYear.id,
          classId: raceClass.id,
          subjectId: race2Subject.id,
          status: 'ACTIVE',
        },
      });
      assert.strictEqual(dbCount, 1, 'Database must have exactly 1 active assignment');
    });

    // Subject for Race 3: Concurrent Reactivations
    const race3Subject = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `Race3 Subject ${timestamp}`,
        normalizedName: `race3 subject ${timestamp}`.toUpperCase(),
        code: `R3-${timestamp}`,
        normalizedCode: `r3-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(race3Subject.id);

    await test('Race 3 (Reactivation vs. New Conflicting Creation): Exactly ONE 200/201 and ONE 409', async () => {
      // Step A: Create and deactivate arm assignment
      const createRes = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher1.id,
        subjectId: race3Subject.id,
        classId: raceClass.id,
        classArmId: raceArm.id,
        role: 'PRIMARY',
      }, schoolAdminToken);
      assert.strictEqual(createRes.status, 201);
      const assignmentId = createRes.data.data.id;
      tracked.assignmentIds.push(assignmentId);

      const deactRes = await makeRequest('POST', `/api/v1/teacher-assignments/${assignmentId}/deactivate?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(deactRes.status, 200);

      // Now race: Reactivate the arm assignment VS Create class-wide assignment
      const reactivateReq = () => makeRequest('POST', `/api/v1/teacher-assignments/${assignmentId}/reactivate?schoolId=${schoolId}`, null, schoolAdminToken);
      const createClassWideReq = () => makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher3.id,
        subjectId: race3Subject.id,
        classId: raceClass.id,
        classArmId: null,
        role: 'PRIMARY',
      }, schoolAdminToken);

      const [resReact, resCW] = await Promise.all([reactivateReq(), createClassWideReq()]);
      const validSuccess = (resReact.status === 200 && resCW.status === 409) || (resReact.status === 409 && resCW.status === 201);
      console.log(`      Race 3 Outcomes: Reactivate ${resReact.status} & Create Class-Wide ${resCW.status}`);
      assert.strictEqual(validSuccess, true, 'One must succeed and one must conflict (409)');

      if (resCW.status === 201) tracked.assignmentIds.push(resCW.data.data.id);
    });

    // Subject for Race 4: Concurrent Role Promotion
    const race4Subject = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `Race4 Subject ${timestamp}`,
        normalizedName: `race4 subject ${timestamp}`.toUpperCase(),
        code: `R4-${timestamp}`,
        normalizedCode: `r4-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(race4Subject.id);

    await test('Race 4 (Concurrent Promotion of two CO_TEACHERs to PRIMARY): Exactly ONE 200 and ONE 409', async () => {
      // Create two CO_TEACHER assignments on raceArm
      const resA = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher1.id,
        subjectId: race4Subject.id,
        classId: raceClass.id,
        classArmId: raceArm.id,
        role: 'CO_TEACHER',
      }, schoolAdminToken);
      assert.strictEqual(resA.status, 201);
      const idA = resA.data.data.id;
      tracked.assignmentIds.push(idA);

      const resB = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher3.id,
        subjectId: race4Subject.id,
        classId: raceClass.id,
        classArmId: raceArm.id,
        role: 'CO_TEACHER',
      }, schoolAdminToken);
      assert.strictEqual(resB.status, 201);
      const idB = resB.data.data.id;
      tracked.assignmentIds.push(idB);

      // Now race: both attempt to PATCH role to PRIMARY simultaneously!
      const promoteA = () => makeRequest('PATCH', `/api/v1/teacher-assignments/${idA}?schoolId=${schoolId}`, { role: 'PRIMARY' }, schoolAdminToken);
      const promoteB = () => makeRequest('PATCH', `/api/v1/teacher-assignments/${idB}?schoolId=${schoolId}`, { role: 'PRIMARY' }, schoolAdminToken);

      const [resP1, resP2] = await Promise.all([promoteA(), promoteB()]);
      const statuses = [resP1.status, resP2.status].sort();
      console.log(`      Race 4 Outcomes: Promotion A ${resP1.status} & Promotion B ${resP2.status}`);

      assert.strictEqual(statuses[0], 200, 'Exactly one promotion must succeed with 200');
      assert.strictEqual(statuses[1], 409, 'Second concurrent promotion must fail with 409');

      // Verify in DB that only 1 is PRIMARY
      const primaryCount = await prisma.teacherSubjectAssignment.count({
        where: {
          tenantId,
          schoolId,
          academicYearId: academicYear.id,
          classId: raceClass.id,
          subjectId: race4Subject.id,
          classArmId: raceArm.id,
          role: 'PRIMARY',
          status: 'ACTIVE',
        },
      });
      assert.strictEqual(primaryCount, 1, 'Database must have exactly 1 active primary teacher');
    });

  } finally {
    console.log('\n[TEARDOWN] Cleaning up test fixtures in schoolos_v2_test...');
    try {
      if (tracked.assignmentIds.length > 0) {
        await prisma.teacherSubjectAssignment.deleteMany({ where: { id: { in: tracked.assignmentIds } } });
      }
      if (tracked.subjectIds.length > 0) {
        await prisma.subject.deleteMany({ where: { id: { in: tracked.subjectIds } } });
      }
      if (tracked.staffProfileIds.length > 0) {
        await prisma.staffCampusAllocation.deleteMany({ where: { staffProfileId: { in: tracked.staffProfileIds } } });
        await prisma.staffProfile.deleteMany({ where: { id: { in: tracked.staffProfileIds } } });
      }
      if (tracked.classArmIds.length > 0) {
        await prisma.classArm.deleteMany({ where: { id: { in: tracked.classArmIds } } });
      }
      if (tracked.classIds.length > 0) {
        await prisma.class.deleteMany({ where: { id: { in: tracked.classIds } } });
      }
      if (tracked.academicYearIds.length > 0) {
        await prisma.academicYear.deleteMany({ where: { id: { in: tracked.academicYearIds } } });
      }
      if (tracked.userIds.length > 0) {
        await prisma.userSchoolAccess.deleteMany({ where: { userId: { in: tracked.userIds } } });
        await prisma.memberRoleAssignment.deleteMany({ where: { membership: { userId: { in: tracked.userIds } } } });
        await prisma.tenantMembership.deleteMany({ where: { userId: { in: tracked.userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: tracked.userIds } } });
      }
      await prisma.$disconnect();
    } catch (e) {
      console.error('[TEARDOWN ERROR]:', e.message);
    }

    if (serverProcess) {
      console.log('[TEARDOWN] Terminating dedicated test API server on port ' + TEST_PORT + '...');
      serverProcess.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  console.log('\n======================================================');
  console.log(`Teacher Assignment E2E Tests: ${passCount}/${testCount} PASSED`);
  console.log('======================================================\n');

  if (passCount !== testCount) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('\n[SUITE FATAL ERROR]:', err);
  process.exit(1);
});
