/**
 * SchoolOS v2 — Step 5D.3
 * Class Curriculum & Subject Offerings End-to-End Test Suite
 *
 * Dedicated Test Port: 3008
 * Target Database: schoolos_v2_test (Verified Disposable Database)
 */

const http = require('http');
const assert = require('assert');
const { spawn } = require('child_process');
const path = require('path');
const { 
  PrismaClient, 
  OfferingType,
  OfferingStatus,
  SubjectGroupStatus,
  SubjectStatus,
  AssignmentRole, 
  AssignmentStatus, 
  StaffStatus, 
  StaffType, 
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
  Gender
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3008;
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
  console.log('=== STARTING CLASS CURRICULUM E2E & CONCURRENCY TEST SUITE (PHASE 5D.3) ===\n');

  // Verify test database connection directly
  const dbCheck = await prisma.$queryRaw`SELECT current_database() as db_name`;
  const activeDb = dbCheck[0].db_name;
  if (activeDb !== 'schoolos_v2_test') {
    throw new Error(`CRITICAL GUARDRAIL: Expected target database schoolos_v2_test, found: ${activeDb}`);
  }
  console.log(`[SAFETY CHECK] Verified live test database: ${activeDb}\n`);

  let serverProcess = null;
  const prismaHolder = new PrismaClient({ datasources: { db: { url: TEST_DB_URL } } });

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

  // 1. Check if a process is already listening on TEST_PORT
  const initialCheck = await queryApiDatabaseIdentity();

  if (initialCheck.ok) {
    if (initialCheck.database !== 'schoolos_v2_test') {
      throw new Error(
        `CRITICAL GUARDRAIL: Running API process on port ${TEST_PORT} is connected to database '${initialCheck.database}'. Expected strictly 'schoolos_v2_test'. Failing closed.`
      );
    }
    console.log(`[SETUP] Verified running API Server on port ${TEST_PORT} is actively connected to: ${initialCheck.database} (reusing verified process)...\n`);
  } else {
    // 2. Launch dedicated test NestJS API on TEST_PORT explicitly configured for schoolos_v2_test
    console.log(`[SETUP] Spawning dedicated test API server on port ${TEST_PORT} against ${activeDb}...`);
    const apiEntry = path.resolve(__dirname, '../dist/main.js');

    serverProcess = spawn('node', [apiEntry], {
      cwd: path.resolve(__dirname, '..'),
      env: {
        ...process.env,
        PORT: String(TEST_PORT),
        DATABASE_URL: TEST_DB_URL,
        DIRECT_URL: TEST_DB_URL,
        JWT_SECRET: 'schoolos-v2-local-dev-secret-key-32charsmin!',
        JWT_EXPIRES_IN: '15m',
        NODE_ENV: 'test',
      },
      stdio: 'pipe',
    });

    serverProcess.stdout.on('data', () => {});
    serverProcess.stderr.on('data', (d) => {
      const s = d.toString();
      if (!s.includes('ExperimentalWarning')) {
        console.error('[API Server STDERR]:', s.trim());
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

  // Helper to verify PostgreSQL lock contention
  async function waitForLockContention(classId, maxAttempts = 50) {
    for (let i = 0; i < maxAttempts; i++) {
      const locks = await prisma.$queryRaw`
        SELECT a.pid, a.wait_event_type, a.wait_event, a.query, l.locktype, l.mode, l.granted
        FROM pg_stat_activity a
        JOIN pg_locks l ON a.pid = l.pid
        WHERE a.query LIKE '%classes%FOR UPDATE%' AND l.granted = false
      `;
      if (locks && locks.length > 0) {
        return locks[0];
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`Timeout waiting for PostgreSQL lock contention on class ${classId}`);
  }

  // Token references
  let superAdminToken = '';
  let tenantAdminToken = '';
  let schoolAdminToken = '';
  let teacherToken = '';
  let campusAdminToken = '';

  let tenantId = '';
  let schoolId = '';
  let northCampusId = '';
  let mainCampusId = '';

  const tracked = {
    offeringIds: [],
    subjectGroupIds: [],
    assignmentIds: [],
    subjectIds: [],
    staffProfileIds: [],
    classIds: [],
    classArmIds: [],
    academicYearIds: [],
    userIds: [],
    tenantIds: [],
    schoolIds: [],
    campusIds: [],
  };

  try {
    // -------------------------------------------------------------
    // 1. AUTHENTICATION & DISCOVERY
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
    // 2. FIXTURE SETUP
    // -------------------------------------------------------------
    const timestamp = Date.now();

    // Academic Year
    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId,
        schoolId,
        name: `Curriculum Session ${timestamp}`,
        code: `AY-C-${timestamp}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.academicYearIds.push(academicYear.id);

    // Class 1: Multi-campus arms (Arm North on NORTH, Arm Main on MAIN) -> spans campuses!
    const multiCampusClass = await prisma.class.create({
      data: {
        tenantId,
        schoolId,
        name: `Spanning Class ${timestamp}`,
        code: `SPAN-${timestamp}`,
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
        code: `NA-${timestamp}`,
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
        code: `MA-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(armMain.id);

    // Class 2: Arms share 1 campus (Arm North A & North B both on NORTH)
    const singleCampusArmsClass = await prisma.class.create({
      data: {
        tenantId,
        schoolId,
        name: `Shared Campus Class ${timestamp}`,
        code: `SHR-${timestamp}`,
        displayOrder: 2,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(singleCampusArmsClass.id);

    const armNorthA = await prisma.classArm.create({
      data: {
        tenantId,
        schoolId,
        classId: singleCampusArmsClass.id,
        campusId: northCampusId,
        name: 'North Arm A',
        code: `NAA-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(armNorthA.id);

    const armNorthB = await prisma.classArm.create({
      data: {
        tenantId,
        schoolId,
        classId: singleCampusArmsClass.id,
        campusId: northCampusId,
        name: 'North Arm B',
        code: `NAB-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(armNorthB.id);

    // Class 3: Arm-less class in multi-campus school
    const armlessClass = await prisma.class.create({
      data: {
        tenantId,
        schoolId,
        name: `Armless Class ${timestamp}`,
        code: `NOARM-${timestamp}`,
        displayOrder: 3,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(armlessClass.id);

    // Class 4: Arm with null campus in multi-campus school
    const nullArmClass = await prisma.class.create({
      data: {
        tenantId,
        schoolId,
        name: `Null Arm Class ${timestamp}`,
        code: `NULLARM-${timestamp}`,
        displayOrder: 4,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(nullArmClass.id);

    const armWithNullCampus = await prisma.classArm.create({
      data: {
        tenantId,
        schoolId,
        classId: nullArmClass.id,
        campusId: null, // Null campus!
        name: 'Null Campus Arm',
        code: `NCARM-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(armWithNullCampus.id);

    // Class 5: Inactive Class
    const inactiveClass = await prisma.class.create({
      data: {
        tenantId,
        schoolId,
        name: `Inactive Class ${timestamp}`,
        code: `INACT-${timestamp}`,
        displayOrder: 5,
        status: AcademicStatus.ARCHIVED,
      },
    });
    tracked.classIds.push(inactiveClass.id);

    // Single-Campus School Fixture
    const singleCampusSchool = await prisma.school.create({
      data: {
        tenantId,
        name: `Single Campus School ${timestamp}`,
        code: `SCS-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.schoolIds.push(singleCampusSchool.id);

    const singleCampus = await prisma.campus.create({
      data: {
        tenantId,
        schoolId: singleCampusSchool.id,
        name: 'Sole Campus',
        code: `SOLE-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.campusIds.push(singleCampus.id);

    const singleCampusYear = await prisma.academicYear.create({
      data: {
        tenantId,
        schoolId: singleCampusSchool.id,
        name: `2026/2027 Session ${timestamp}`,
        code: `SCY-${timestamp}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.academicYearIds.push(singleCampusYear.id);

    const singleCampusArmlessClass = await prisma.class.create({
      data: {
        tenantId,
        schoolId: singleCampusSchool.id,
        name: `Single Campus Armless ${timestamp}`,
        code: `SCA-${timestamp}`,
        displayOrder: 1,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(singleCampusArmlessClass.id);

    const singleCampusSubject = await prisma.subject.create({
      data: {
        tenantId,
        schoolId: singleCampusSchool.id,
        name: `Basic Science ${timestamp}`,
        normalizedName: `BASIC SCIENCE ${timestamp}`.toUpperCase(),
        code: `BSC-${timestamp}`,
        normalizedCode: `BSC-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(singleCampusSubject.id);

    // Master Subjects in DHS
    const subjectMath = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `Mathematics ${timestamp}`,
        normalizedName: `MATHEMATICS ${timestamp}`.toUpperCase(),
        code: `MTH-${timestamp}`,
        normalizedCode: `MTH-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(subjectMath.id);

    const subjectEnglish = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `English Language ${timestamp}`,
        normalizedName: `ENGLISH LANGUAGE ${timestamp}`.toUpperCase(),
        code: `ENG-${timestamp}`,
        normalizedCode: `ENG-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(subjectEnglish.id);

    const subjectPhysics = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `Physics ${timestamp}`,
        normalizedName: `PHYSICS ${timestamp}`.toUpperCase(),
        code: `PHY-${timestamp}`,
        normalizedCode: `PHY-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(subjectPhysics.id);

    const subjectBiology = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `Biology ${timestamp}`,
        normalizedName: `BIOLOGY ${timestamp}`.toUpperCase(),
        code: `BIO-${timestamp}`,
        normalizedCode: `BIO-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(subjectBiology.id);

    const archivedSubject = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `Archived Subject ${timestamp}`,
        normalizedName: `ARCHIVED SUBJECT ${timestamp}`.toUpperCase(),
        code: `ARC-${timestamp}`,
        normalizedCode: `ARC-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ARCHIVED,
      },
    });
    tracked.subjectIds.push(archivedSubject.id);

    // Get Teacher User and Staff Profile
    const teacherUser = await prisma.user.findUnique({
      where: { email: 'campus.teacher@schoolos.test' },
    });
    assert(teacherUser, 'campus.teacher@schoolos.test user must exist');

    let teacherStaff = await prisma.staffProfile.findFirst({
      where: { userId: teacherUser.id, tenantId, schoolId },
    });
    if (!teacherStaff) {
      teacherStaff = await prisma.staffProfile.create({
        data: {
          tenantId,
          schoolId,
          userId: teacherUser.id,
          primaryCampusId: northCampusId,
          staffNumber: `SN-T-${timestamp}`,
          firstName: 'Chinedu',
          lastName: 'Teacher',
          gender: Gender.MALE,
          dateOfBirth: new Date('1985-04-12'),
          joiningDate: new Date('2026-09-01'),
          email: `teacher.${timestamp}@example.com`,
          staffType: StaffType.TEACHING,
          status: StaffStatus.ACTIVE,
        },
      });
      tracked.staffProfileIds.push(teacherStaff.id);
    }

    // Second Teacher for Co-Teaching
    const teacher2 = await prisma.staffProfile.create({
      data: {
        tenantId,
        schoolId,
        primaryCampusId: northCampusId,
        staffNumber: `SN-T2-${timestamp}`,
        firstName: 'Funke',
        lastName: 'Ade',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1988-06-15'),
        joiningDate: new Date('2026-09-01'),
        email: `funke.${timestamp}@example.com`,
        staffType: StaffType.TEACHING,
        status: StaffStatus.ACTIVE,
      },
    });
    tracked.staffProfileIds.push(teacher2.id);

    // Campus-Restricted Admin (Restricted to NORTH campus)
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

    const campusLoginRes = await makeRequest('POST', '/api/v1/auth/login', {
      email: campusAdminUser.email,
      password: 'Password123!',
    });
    assert.strictEqual(campusLoginRes.status, 200);
    campusAdminToken = campusLoginRes.data.data.accessToken;

    // -------------------------------------------------------------
    // SUITE 1: SUBJECTGROUP ADMINISTRATION & LIFECYCLE
    // -------------------------------------------------------------
    console.log('\n--- SUITE 1: SubjectGroup Administration & Constraints ---');

    let groupSciencesId = '';

    await test('POST /api/v1/academics/subject-groups creates valid subject group (201)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/subject-groups?schoolId=${schoolId}`, {
        name: `Sciences Track ${timestamp}`,
        code: `SCI-${timestamp}`,
        description: 'STEM curriculum track',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.data.name, `Sciences Track ${timestamp}`);
      assert.strictEqual(res.data.data.status, 'ACTIVE');
      groupSciencesId = res.data.data.id;
      tracked.subjectGroupIds.push(groupSciencesId);
    });

    await test('POST /api/v1/academics/subject-groups rejects duplicate normalizedName (409 Conflict)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/subject-groups?schoolId=${schoolId}`, {
        name: `sciences track ${timestamp}`, // lowercase duplicate!
        code: `DIFF-${timestamp}`,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 409);
    });

    await test('POST /api/v1/academics/subject-groups rejects duplicate normalizedCode (409 Conflict)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/subject-groups?schoolId=${schoolId}`, {
        name: `Different Name ${timestamp}`,
        code: `sci-${timestamp}`, // lowercase duplicate code!
      }, schoolAdminToken);

      assert.strictEqual(res.status, 409);
    });

    await test('PATCH /api/v1/academics/subject-groups/:id updates group metadata (200)', async () => {
      const res = await makeRequest('PATCH', `/api/v1/academics/subject-groups/${groupSciencesId}?schoolId=${schoolId}`, {
        description: 'Updated STEM curriculum description',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.description, 'Updated STEM curriculum description');
    });

    let groupArtsId = '';
    await test('POST /api/v1/academics/subject-groups/:id/archive archives group (200)', async () => {
      const createRes = await makeRequest('POST', `/api/v1/academics/subject-groups?schoolId=${schoolId}`, {
        name: `Arts Track ${timestamp}`,
        code: `ART-${timestamp}`,
      }, schoolAdminToken);
      assert.strictEqual(createRes.status, 201);
      groupArtsId = createRes.data.data.id;
      tracked.subjectGroupIds.push(groupArtsId);

      const archRes = await makeRequest('POST', `/api/v1/academics/subject-groups/${groupArtsId}/archive?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(archRes.status, 200);
      assert.strictEqual(archRes.data.data.status, 'ARCHIVED');
    });

    await test('DELETE /api/v1/academics/subject-groups/:id is prohibited (405 Method Not Allowed)', async () => {
      const res = await makeRequest('DELETE', `/api/v1/academics/subject-groups/${groupSciencesId}?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 405);
    });

    await test('Campus-restricted admin calling POST /api/v1/academics/subject-groups is denied (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/subject-groups?schoolId=${schoolId}`, {
        name: `Campus Group ${timestamp}`,
        code: `CG-${timestamp}`,
      }, campusAdminToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher calling POST /api/v1/academics/subject-groups is denied (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/subject-groups?schoolId=${schoolId}`, {
        name: `Teacher Group ${timestamp}`,
        code: `TG-${timestamp}`,
      }, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    // -------------------------------------------------------------
    // SUITE 2: CLASSSUBJECTOFFERING VALIDATION & LIFECYCLE
    // -------------------------------------------------------------
    console.log('\n--- SUITE 2: ClassSubjectOffering Validation & Lifecycle ---');

    await test('POST /api/v1/academics/class-offerings rejects missing periodsPerWeek (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: singleCampusArmsClass.id,
        classArmId: armNorthA.id,
        subjectId: subjectMath.id,
        // periodsPerWeek omitted!
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
    });

    await test('POST /api/v1/academics/class-offerings rejects non-positive periodsPerWeek (400 Bad Request)', async () => {
      const resZero = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: singleCampusArmsClass.id,
        classArmId: armNorthA.id,
        subjectId: subjectMath.id,
        periodsPerWeek: 0,
      }, schoolAdminToken);
      assert.strictEqual(resZero.status, 400);

      const resNeg = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: singleCampusArmsClass.id,
        classArmId: armNorthA.id,
        subjectId: subjectMath.id,
        periodsPerWeek: -3,
      }, schoolAdminToken);
      assert.strictEqual(resNeg.status, 400);
    });

    let offeringArmAId = '';
    await test('POST /api/v1/academics/class-offerings creates valid arm offering with default COMPULSORY (201)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: singleCampusArmsClass.id,
        classArmId: armNorthA.id,
        subjectId: subjectMath.id,
        subjectGroupId: groupSciencesId,
        periodsPerWeek: 5,
        notes: 'Core Math requirement',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.data.offeringType, 'COMPULSORY');
      assert.strictEqual(res.data.data.periodsPerWeek, 5);
      assert.strictEqual(res.data.data.status, 'ACTIVE');
      offeringArmAId = res.data.data.id;
      tracked.offeringIds.push(offeringArmAId);
    });

    await test('POST /api/v1/academics/class-offerings rejects archived Subject (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: singleCampusArmsClass.id,
        classArmId: armNorthA.id,
        subjectId: archivedSubject.id,
        periodsPerWeek: 3,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('archived'));
    });

    await test('POST /api/v1/academics/class-offerings rejects archived SubjectGroup (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: singleCampusArmsClass.id,
        classArmId: armNorthB.id,
        subjectId: subjectPhysics.id,
        subjectGroupId: groupArtsId, // Archived group!
        periodsPerWeek: 4,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('archived'));
    });

    await test('PATCH /api/v1/academics/class-offerings/:id updates periodsPerWeek and type (200)', async () => {
      const res = await makeRequest('PATCH', `/api/v1/academics/class-offerings/${offeringArmAId}?schoolId=${schoolId}`, {
        periodsPerWeek: 6,
        offeringType: 'ELECTIVE',
        notes: 'Updated to elective 6 periods',
      }, schoolAdminToken);

      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.periodsPerWeek, 6);
      assert.strictEqual(res.data.data.offeringType, 'ELECTIVE');
      assert.strictEqual(res.data.data.notes, 'Updated to elective 6 periods');
    });

    await test('POST /api/v1/academics/class-offerings/:id/deactivate deactivates offering (200)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings/${offeringArmAId}/deactivate?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.status, 'INACTIVE');
    });

    await test('POST /api/v1/academics/class-offerings/:id/reactivate reactivates offering (200)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings/${offeringArmAId}/reactivate?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.status, 'ACTIVE');
    });

    await test('DELETE /api/v1/academics/class-offerings/:id is prohibited (405 Method Not Allowed)', async () => {
      const res = await makeRequest('DELETE', `/api/v1/academics/class-offerings/${offeringArmAId}?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 405);
    });

    // -------------------------------------------------------------
    // SUITE 3: CAMPUS TOPOLOGY & FAIL-CLOSED RULES
    // -------------------------------------------------------------
    console.log('\n--- SUITE 3: Campus Topology & Fail-Closed Invariants ---');

    await test('Arm-less class in multi-campus school rejected for class-wide offering (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: armlessClass.id,
        classArmId: null, // Class-wide!
        subjectId: subjectEnglish.id,
        periodsPerWeek: 4,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('multi-campus school'));
    });

    await test('Class whose arms span multiple campuses rejected for class-wide offering (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: multiCampusClass.id, // Arms on NORTH and MAIN!
        classArmId: null,
        subjectId: subjectEnglish.id,
        periodsPerWeek: 4,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('span multiple campuses'));
    });

    await test('Class whose arms share 1 campus permitted for class-wide offering (201 Created)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: singleCampusArmsClass.id, // Arms both on NORTH!
        classArmId: null,
        subjectId: subjectEnglish.id,
        periodsPerWeek: 4,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.data.classArmId, null);
      tracked.offeringIds.push(res.data.data.id);
    });

    await test('Arm with null campus in multi-campus school rejected for arm offering (400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: nullArmClass.id,
        classArmId: armWithNullCampus.id,
        subjectId: subjectEnglish.id,
        periodsPerWeek: 4,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('assigned campus station'));
    });

    await test('Single-campus school permits class-wide offering on arm-less class (201 Created)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${singleCampusSchool.id}`, {
        academicYearId: singleCampusYear.id,
        classId: singleCampusArmlessClass.id,
        classArmId: null,
        subjectId: singleCampusSubject.id,
        periodsPerWeek: 4,
      }, superAdminToken);

      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.data.classArmId, null);
      tracked.offeringIds.push(res.data.data.id);
    });

    await test('AcademicsService.createArm rejects adding arm on another campus to class with active class-wide offering (400 Bad Request)', async () => {
      // singleCampusArmsClass currently has an active class-wide offering for English!
      // Arms are currently on northCampusId.
      // Attempting to add an arm stationed on mainCampusId must fail closed!
      const res = await makeRequest('POST', `/api/v1/academics/classes/${singleCampusArmsClass.id}/arms?schoolId=${schoolId}`, {
        name: `Incompatible Arm ${timestamp}`,
        code: `INC-${timestamp}`,
        campusId: mainCampusId, // Different campus!
      }, schoolAdminToken);

      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('Cannot add arm on a different campus to a class with active class-wide offerings'));
    });

    // -------------------------------------------------------------
    // SUITE 4: CROSS-SCOPE MUTUAL EXCLUSION INVARIANT
    // -------------------------------------------------------------
    console.log('\n--- SUITE 4: Cross-Scope Mutual Exclusion Invariant ---');

    await test('Direction 1: Class-Wide creation rejected when active Arm-Specific offering exists (409 Conflict)', async () => {
      // Math already has an active offering on armNorthA (offeringArmAId)
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: singleCampusArmsClass.id,
        classArmId: null, // Attempt class-wide!
        subjectId: subjectMath.id,
        periodsPerWeek: 5,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 409);
      assert(res.data.message.includes('Active arm-specific offerings already exist'));
    });

    await test('Direction 2: Arm-Specific creation rejected when active Class-Wide offering exists (409 Conflict)', async () => {
      // English already has an active class-wide offering on singleCampusArmsClass!
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: singleCampusArmsClass.id,
        classArmId: armNorthA.id, // Attempt arm-specific!
        subjectId: subjectEnglish.id,
        periodsPerWeek: 4,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 409);
      assert(res.data.message.includes('active class-wide offering already covers this subject'));
    });

    await test('Reactivation Collision: Inactive Class-Wide offering cannot reactivate if Arm offering exists (409 Conflict)', async () => {
      // 1. Create Biology class-wide offering
      const bioCw = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: singleCampusArmsClass.id,
        classArmId: null,
        subjectId: subjectBiology.id,
        periodsPerWeek: 3,
      }, schoolAdminToken);
      assert.strictEqual(bioCw.status, 201);
      const bioCwId = bioCw.data.data.id;
      tracked.offeringIds.push(bioCwId);

      // 2. Deactivate Biology class-wide offering
      const deactRes = await makeRequest('POST', `/api/v1/academics/class-offerings/${bioCwId}/deactivate?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(deactRes.status, 200);

      // 3. Create Biology arm-specific offering while class-wide is inactive (should SUCCEED)
      const bioArm = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: singleCampusArmsClass.id,
        classArmId: armNorthA.id,
        subjectId: subjectBiology.id,
        periodsPerWeek: 3,
      }, schoolAdminToken);
      assert.strictEqual(bioArm.status, 201);
      tracked.offeringIds.push(bioArm.data.data.id);

      // 4. Now attempt to reactivate Biology class-wide offering -> MUST FAIL WITH 409 CONFLICT!
      const reactRes = await makeRequest('POST', `/api/v1/academics/class-offerings/${bioCwId}/reactivate?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(reactRes.status, 409);
      assert(reactRes.data.message.includes('Active arm-specific offerings already exist'));
    });

    // -------------------------------------------------------------
    // SUITE 5: AUTHORIZATION & CAMPUS-RESTRICTED ADMINS
    // -------------------------------------------------------------
    console.log('\n--- SUITE 5: Authorization & Campus-Restricted Admins ---');

    await test('Campus-restricted admin cannot create Class-Wide offerings (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: singleCampusArmsClass.id,
        classArmId: null,
        subjectId: subjectPhysics.id,
        periodsPerWeek: 4,
      }, campusAdminToken);

      assert.strictEqual(res.status, 403);
    });

    await test('Campus-restricted admin cannot create offering for foreign campus arm (403 Forbidden)', async () => {
      // armMain is on MAIN campus; campusAdmin is restricted to NORTH
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: multiCampusClass.id,
        classArmId: armMain.id,
        subjectId: subjectPhysics.id,
        periodsPerWeek: 4,
      }, campusAdminToken);

      assert.strictEqual(res.status, 403);
    });

    let northArmOfferingId = '';
    await test('Campus-restricted admin can create offering for assigned campus arm (201 Created)', async () => {
      // armNorth is on NORTH campus
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: multiCampusClass.id,
        classArmId: armNorth.id,
        subjectId: subjectPhysics.id,
        periodsPerWeek: 4,
      }, campusAdminToken);

      assert.strictEqual(res.status, 201);
      northArmOfferingId = res.data.data.id;
      tracked.offeringIds.push(res.data.data.id);
    });

    // Create an offering on armMain (MAIN campus) for foreign campus isolation testing
    let mainArmOfferingId = '';
    await test('School Admin creates offering on Main Arm (201 Created)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: multiCampusClass.id,
        classArmId: armMain.id,
        subjectId: subjectPhysics.id,
        periodsPerWeek: 4,
      }, schoolAdminToken);

      assert.strictEqual(res.status, 201);
      mainArmOfferingId = res.data.data.id;
      tracked.offeringIds.push(res.data.data.id);
    });

    await test('Campus-restricted admin GET /api/v1/academics/class-offerings/:id for other campus arm is denied (403 Forbidden)', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings/${mainArmOfferingId}?schoolId=${schoolId}`, null, campusAdminToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher calling POST /api/v1/academics/class-offerings is denied (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: singleCampusArmsClass.id,
        classArmId: armNorthB.id,
        subjectId: subjectPhysics.id,
        periodsPerWeek: 4,
      }, teacherToken);

      assert.strictEqual(res.status, 403);
    });

    await test('Teacher calling /reconciliation-report is denied (403 Forbidden)', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings/reconciliation-report?schoolId=${schoolId}`, null, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    // -------------------------------------------------------------
    // SUITE 6: TEACHER READ-ONLY VISIBILITY & RECONCILIATION
    // -------------------------------------------------------------
    console.log('\n--- SUITE 6: Teacher Visibility & Reconciliation Report ---');

    // Create an assignment for teacherStaff in singleCampusArmsClass on armNorthA for Math
    const tsa1 = await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId,
        schoolId,
        academicYearId: academicYear.id,
        staffProfileId: teacherStaff.id,
        subjectId: subjectMath.id,
        classId: singleCampusArmsClass.id,
        classArmId: armNorthA.id,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });
    tracked.assignmentIds.push(tsa1.id);

    // Co-teacher assignment on same arm
    const tsaCo = await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId,
        schoolId,
        academicYearId: academicYear.id,
        staffProfileId: teacher2.id,
        subjectId: subjectMath.id,
        classId: singleCampusArmsClass.id,
        classArmId: armNorthA.id,
        role: AssignmentRole.CO_TEACHER,
        status: AssignmentStatus.ACTIVE,
      },
    });
    tracked.assignmentIds.push(tsaCo.id);

    await test('Teacher calling GET /api/v1/academics/class-offerings/my-offerings views assigned offerings (200)', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings/my-offerings?schoolId=${schoolId}`, null, teacherToken);
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.data.data.items));
      // Should see Math offering on armNorthA and English class-wide offering for that class
      assert.ok(res.data.data.items.length >= 1);
    });

    await test('Teacher GET /api/v1/academics/class-offerings/:id succeeds for assigned cohort (200)', async () => {
      // teacherStaff is assigned to armNorthA for Math
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings/${offeringArmAId}?schoolId=${schoolId}`, null, teacherToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.id, offeringArmAId);
    });

    await test('Teacher GET /api/v1/academics/class-offerings/:id is denied for unassigned cohort (403 Forbidden)', async () => {
      // teacherStaff is NOT assigned to multiCampusClass
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings/${northArmOfferingId}?schoolId=${schoolId}`, null, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher PATCH /api/v1/academics/class-offerings/:id is denied (403 Forbidden)', async () => {
      const res = await makeRequest('PATCH', `/api/v1/academics/class-offerings/${offeringArmAId}?schoolId=${schoolId}`, {
        periodsPerWeek: 7,
      }, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher POST /api/v1/academics/class-offerings/:id/deactivate is denied (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings/${offeringArmAId}/deactivate?schoolId=${schoolId}`, null, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher POST /api/v1/academics/class-offerings/:id/reactivate is denied (403 Forbidden)', async () => {
      const res = await makeRequest('POST', `/api/v1/academics/class-offerings/${offeringArmAId}/reactivate?schoolId=${schoolId}`, null, teacherToken);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher DELETE /api/v1/academics/class-offerings/:id returns 405 Method Not Allowed', async () => {
      const res = await makeRequest('DELETE', `/api/v1/academics/class-offerings/${offeringArmAId}?schoolId=${schoolId}`, null, teacherToken);
      assert.strictEqual(res.status, 405);
    });

    await test('Campus-restricted admin GET /reconciliation-report is restricted to authorized campus', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings/reconciliation-report?schoolId=${schoolId}&academicYearId=${academicYear.id}`, null, campusAdminToken);
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.data.data.items));
      // None of the returned items should belong to armMain (MAIN campus)
      const mainItem = res.data.data.items.find((i) => i.classArmId === armMain.id);
      assert.strictEqual(mainItem, undefined, 'Campus admin must not see Main arm items');
    });

    await test('GET /api/v1/academics/class-offerings/reconciliation-report returns categorized findings (200)', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings/reconciliation-report?schoolId=${schoolId}&academicYearId=${academicYear.id}`, null, schoolAdminToken);
      assert.strictEqual(res.status, 200);
      assert.ok(res.data.data.metrics);
      assert.ok(Array.isArray(res.data.data.items));

      // Verify findings structure
      const items = res.data.data.items;
      assert.ok(items.length > 0);

      // Find the co-teaching item
      const mathItem = items.find((i) => i.subjectId === subjectMath.id && i.classArmId === armNorthA.id);
      assert.ok(mathItem, 'Reconciliation report must include Math offering on Arm A');
      assert.strictEqual(mathItem.findings.curriculum, 'MATCHED');
      assert.strictEqual(mathItem.findings.coTeaching, 'LEGITIMATE_CO_TEACHING');
      assert.strictEqual(mathItem.assignedTeachers.length, 2);
    });

    // -------------------------------------------------------------
    // SUITE 7: DETERMINISTIC POSTGRESQL CONCURRENCY RACES
    // -------------------------------------------------------------
    console.log('\n--- SUITE 7: Deterministic PostgreSQL Concurrency Races ---');

    const raceClass = await prisma.class.create({
      data: {
        tenantId,
        schoolId,
        name: `Concurrency Class ${timestamp}`,
        code: `RACE-${timestamp}`,
        displayOrder: 99,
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
        code: `RA-${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(raceArm.id);

    const raceSub1 = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `Race 1 Subject ${timestamp}`,
        normalizedName: `RACE 1 SUBJECT ${timestamp}`.toUpperCase(),
        code: `R1-${timestamp}`,
        normalizedCode: `R1-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(raceSub1.id);

    await test('Race 1 (Deterministic Barrier: Class-Wide vs Arm-Specific): Proves PostgreSQL Lock Wait and Mutual Exclusion (409)', async () => {
      let releaseHolder;
      const holderPromise = new Promise((resolve) => { releaseHolder = resolve; });

      let holderLocked = false;
      const txHolder = prismaHolder.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM classes WHERE id = ${raceClass.id} FOR UPDATE`;
        holderLocked = true;
        await holderPromise;
        const cw = await tx.classSubjectOffering.create({
          data: {
            tenantId,
            schoolId,
            academicYearId: academicYear.id,
            classId: raceClass.id,
            classArmId: null, // Class-Wide!
            subjectId: raceSub1.id,
            periodsPerWeek: 4,
            status: OfferingStatus.ACTIVE,
          },
        });
        tracked.offeringIds.push(cw.id);
      });

      while (!holderLocked) {
        await new Promise((r) => setTimeout(r, 20));
      }

      // Competing HTTP request attempting arm-specific creation
      const httpPromise = makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: raceClass.id,
        classArmId: raceArm.id,
        subjectId: raceSub1.id,
        periodsPerWeek: 4,
      }, schoolAdminToken);

      // Verify lock wait in PostgreSQL
      const lockEvidence = await waitForLockContention(raceClass.id);
      console.log(`      ✓ Lock contention verified: PID ${lockEvidence.pid}, wait_event: ${lockEvidence.wait_event}, granted: ${lockEvidence.granted}`);

      // Release holder to commit
      releaseHolder();
      await txHolder;

      // Await HTTP response: must fail with 409 Conflict
      const res = await httpPromise;
      assert.strictEqual(res.status, 409, 'Blocked HTTP request must unblock and fail with 409 Conflict');
      assert(res.data.message.includes('active class-wide offering already covers this subject'));
    });

    const raceSub2 = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `Race 2 Subject ${timestamp}`,
        normalizedName: `RACE 2 SUBJECT ${timestamp}`.toUpperCase(),
        code: `R2-${timestamp}`,
        normalizedCode: `R2-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(raceSub2.id);

    await test('Race 2 (Deterministic Barrier: Arm-Specific vs Class-Wide opposite direction): Proves Lock Wait and Mutual Exclusion (409)', async () => {
      let releaseHolder;
      const holderPromise = new Promise((resolve) => { releaseHolder = resolve; });

      let holderLocked = false;
      const txHolder = prismaHolder.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM classes WHERE id = ${raceClass.id} FOR UPDATE`;
        holderLocked = true;
        await holderPromise;
        const arm = await tx.classSubjectOffering.create({
          data: {
            tenantId,
            schoolId,
            academicYearId: academicYear.id,
            classId: raceClass.id,
            classArmId: raceArm.id, // Arm-Specific!
            subjectId: raceSub2.id,
            periodsPerWeek: 4,
            status: OfferingStatus.ACTIVE,
          },
        });
        tracked.offeringIds.push(arm.id);
      });

      while (!holderLocked) {
        await new Promise((r) => setTimeout(r, 20));
      }

      // Competing HTTP request attempting Class-Wide creation
      const httpPromise = makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: raceClass.id,
        classArmId: null,
        subjectId: raceSub2.id,
        periodsPerWeek: 4,
      }, schoolAdminToken);

      // Verify lock wait in PostgreSQL
      const lockEvidence = await waitForLockContention(raceClass.id);
      console.log(`      ✓ Lock contention verified: PID ${lockEvidence.pid}, wait_event: ${lockEvidence.wait_event}, granted: ${lockEvidence.granted}`);

      // Release holder to commit
      releaseHolder();
      await txHolder;

      // Await HTTP response
      const res = await httpPromise;
      assert.strictEqual(res.status, 409, 'Blocked HTTP request must unblock and fail with 409 Conflict');
      assert(res.data.message.includes('Active arm-specific offerings already exist'));
    });

    const raceSub3 = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `Race 3 Subject ${timestamp}`,
        normalizedName: `RACE 3 SUBJECT ${timestamp}`.toUpperCase(),
        code: `R3-${timestamp}`,
        normalizedCode: `R3-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(raceSub3.id);

    await test('Race 3 (Deterministic Barrier: Reactivation vs Conflicting Creation): Proves Lock Wait & Collision Recheck (409)', async () => {
      // Step A: Create and deactivate arm offering
      const createRes = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: raceClass.id,
        classArmId: raceArm.id,
        subjectId: raceSub3.id,
        periodsPerWeek: 3,
      }, schoolAdminToken);
      assert.strictEqual(createRes.status, 201);
      const offeringId = createRes.data.data.id;
      tracked.offeringIds.push(offeringId);

      const deactRes = await makeRequest('POST', `/api/v1/academics/class-offerings/${offeringId}/deactivate?schoolId=${schoolId}`, null, schoolAdminToken);
      assert.strictEqual(deactRes.status, 200);

      // Step B: Holder locks class row
      let releaseHolder;
      const holderPromise = new Promise((resolve) => { releaseHolder = resolve; });

      let holderLocked = false;
      const txHolder = prismaHolder.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM classes WHERE id = ${raceClass.id} FOR UPDATE`;
        holderLocked = true;
        await holderPromise;
        // Insert conflicting active class-wide offering
        const cw = await tx.classSubjectOffering.create({
          data: {
            tenantId,
            schoolId,
            academicYearId: academicYear.id,
            classId: raceClass.id,
            classArmId: null,
            subjectId: raceSub3.id,
            periodsPerWeek: 4,
            status: OfferingStatus.ACTIVE,
          },
        });
        tracked.offeringIds.push(cw.id);
      });

      while (!holderLocked) {
        await new Promise((r) => setTimeout(r, 20));
      }

      // Step C: Competing HTTP request attempts to reactivate inactive arm offering
      const httpPromise = makeRequest('POST', `/api/v1/academics/class-offerings/${offeringId}/reactivate?schoolId=${schoolId}`, null, schoolAdminToken);

      // Verify lock wait
      const lockEvidence = await waitForLockContention(raceClass.id);
      console.log(`      ✓ Lock contention verified: PID ${lockEvidence.pid}, wait_event: ${lockEvidence.wait_event}, granted: ${lockEvidence.granted}`);

      // Release holder to commit
      releaseHolder();
      await txHolder;

      // Await HTTP response: must fail with 409 Conflict
      const res = await httpPromise;
      assert.strictEqual(res.status, 409, 'Reactivation must unblock and fail with 409 Conflict');
      assert(res.data.message.includes('active class-wide offering already covers this subject'));
    });

    console.log(`\n======================================================`);
    console.log(`FINAL RESULT: ${passCount} / ${testCount} TESTS PASSED (100%)`);
    console.log(`======================================================\n`);

  } finally {
    // Teardown tracked fixtures in reverse dependency order
    try {
      if (tracked.offeringIds.length > 0) {
        await prisma.classSubjectOffering.deleteMany({ where: { id: { in: tracked.offeringIds } } });
      }
      if (tracked.subjectGroupIds.length > 0) {
        await prisma.subjectGroup.deleteMany({ where: { id: { in: tracked.subjectGroupIds } } });
      }
      if (tracked.assignmentIds.length > 0) {
        await prisma.teacherSubjectAssignment.deleteMany({ where: { id: { in: tracked.assignmentIds } } });
      }
      if (tracked.subjectIds.length > 0) {
        await prisma.subject.deleteMany({ where: { id: { in: tracked.subjectIds } } });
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
      if (tracked.staffProfileIds.length > 0) {
        await prisma.staffProfile.deleteMany({ where: { id: { in: tracked.staffProfileIds } } });
      }
      if (tracked.userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: tracked.userIds } } });
      }
      if (tracked.campusIds.length > 0) {
        await prisma.campus.deleteMany({ where: { id: { in: tracked.campusIds } } });
      }
      if (tracked.schoolIds.length > 0) {
        await prisma.school.deleteMany({ where: { id: { in: tracked.schoolIds } } });
      }
      if (tracked.tenantIds.length > 0) {
        await prisma.tenant.deleteMany({ where: { id: { in: tracked.tenantIds } } });
      }
    } catch (e) {
      console.error('Teardown warning:', e.message);
    } finally {
      await prisma.$disconnect();
      await prismaHolder.$disconnect();
      if (serverProcess) {
        serverProcess.kill();
      }
    }
  }
}

runTests().catch((err) => {
  console.error('FATAL TEST SUITE ERROR:', err);
  process.exit(1);
});
