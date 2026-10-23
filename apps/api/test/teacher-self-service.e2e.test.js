/**
 * SchoolOS v2 — Step 5D.3: Teacher Self-Service E2E & Server Enforcement Test Suite
 *
 * Dedicated Test Port: 3005 (reusing running server) or fallback spawn
 * Target Database: schoolos_v2_test (Verified Disposable Database)
 *
 * Verifies:
 * 1. Authenticated Teacher Self-Service endpoints
 * 2. Strict Cross-Teacher Isolation (Teacher A cannot see or fetch Teacher B's assignments)
 * 3. Cohort-Scoped Curriculum Offerings (Teacher views only offerings for assigned cohorts)
 * 4. Boundary enforcement (direct API mutation denial: 403 Forbidden on all admin endpoints)
 * 5. Inactive staff isolation (inactive profile yields empty assignments)
 * 6. Full administrator workflow continuity
 */

const http = require('http');
const assert = require('assert');
const path = require('path');
const argon2 = require('argon2');
const {
  PrismaClient,
  OfferingType,
  OfferingStatus,
  AssignmentRole,
  AssignmentStatus,
  StaffStatus,
  StaffType,
  Gender,
  SubjectStatus,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3005;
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

async function runTeacherSelfServiceTests() {
  console.log('=== STARTING TEACHER SELF-SERVICE E2E & AUTHORIZATION TEST SUITE (STEP 5D.3) ===\n');

  // Verify test database connection directly
  const dbCheck = await prisma.$queryRaw`SELECT current_database() as db_name`;
  const activeDb = dbCheck[0].db_name;
  if (activeDb !== 'schoolos_v2_test') {
    throw new Error(`CRITICAL GUARDRAIL: Expected target database schoolos_v2_test, found: ${activeDb}`);
  }
  console.log(`[SAFETY CHECK] Verified live test database: ${activeDb}\n`);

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

  // Token references
  let superAdminToken = '';
  let schoolAdminToken = '';
  let teacher1Token = '';
  let teacher2Token = '';

  let tenantId = '';
  let schoolId = '';
  let northCampusId = '';
  let mainCampusId = '';

  const tracked = {
    offeringIds: [],
    assignmentIds: [],
    subjectIds: [],
    staffProfileIds: [],
    classIds: [],
    classArmIds: [],
    academicYearIds: [],
    userIds: [],
  };

  const timestamp = Date.now();

  try {
    // -------------------------------------------------------------
    // 1. AUTHENTICATION & WORKSPACE DISCOVERY
    // -------------------------------------------------------------
    await test('Authenticate Super Admin and resolve demo-academy workspace', async () => {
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

    await test('Authenticate School Admin', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'school.admin@schoolos.test',
        password: 'Password123!',
      });
      assert.strictEqual(loginRes.status, 200);
      schoolAdminToken = loginRes.data.data.accessToken;
    });

    await test('Authenticate Teacher 1 (campus.teacher@schoolos.test)', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'campus.teacher@schoolos.test',
        password: 'Password123!',
      });
      assert.strictEqual(loginRes.status, 200);
      teacher1Token = loginRes.data.data.accessToken;
    });

    // -------------------------------------------------------------
    // 2. SETUP TEST FIXTURES: TEACHER 2, CLASSES, OFFERINGS & ASSIGNMENTS
    // -------------------------------------------------------------
    console.log('\n--- Setting up isolated test fixtures ---');

    // Get Teacher 1 user
    const teacher1User = await prisma.user.findUnique({
      where: { email: 'campus.teacher@schoolos.test' },
    });
    assert(teacher1User, 'Teacher 1 user must exist');

    // Ensure Teacher 1 has active StaffProfile
    let teacher1Staff = await prisma.staffProfile.findFirst({
      where: { userId: teacher1User.id, schoolId, tenantId },
    });
    if (!teacher1Staff) {
      teacher1Staff = await prisma.staffProfile.create({
        data: {
          tenantId,
          schoolId,
          userId: teacher1User.id,
          primaryCampusId: northCampusId,
          staffNumber: `SN-T1-SS-${timestamp}`,
          firstName: 'Chinedu',
          lastName: 'Teacher',
          gender: Gender.MALE,
          dateOfBirth: new Date('1985-04-12'),
          joiningDate: new Date('2026-09-01'),
          email: `chinedu.ss.${timestamp}@example.com`,
          staffType: StaffType.TEACHING,
          status: StaffStatus.ACTIVE,
        },
      });
      tracked.staffProfileIds.push(teacher1Staff.id);
    }

    // Create Teacher 2 User and active StaffProfile (for cross-teacher isolation)
    const teacherRole = await prisma.role.findFirst({ where: { code: 'TEACHER', tenantId } });
    const teacher2PasswordHash = await argon2.hash('Password123!');
    const teacher2User = await prisma.user.create({
      data: {
        email: `teacher2.${timestamp}@schoolos.test`,
        passwordHash: teacher2PasswordHash,
        firstName: 'Zainab',
        lastName: 'TeacherTwo',
        isActive: true,
        platformRole: 'USER',
        tenantMemberships: {
          create: {
            tenantId,
            status: 'ACTIVE',
            roleAssignments: {
              create: {
                roleId: teacherRole.id,
              },
            },
          },
        },
        schoolAccess: {
          create: {
            tenantId,
            schoolId,
            campusId: mainCampusId,
            status: 'ACTIVE',
          },
        },
      },
    });
    tracked.userIds.push(teacher2User.id);

    const teacher2Staff = await prisma.staffProfile.create({
      data: {
        tenantId,
        schoolId,
        userId: teacher2User.id,
        primaryCampusId: mainCampusId,
        staffNumber: `SN-T2-SS-${timestamp}`,
        firstName: 'Zainab',
        lastName: 'TeacherTwo',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1989-08-20'),
        joiningDate: new Date('2026-09-01'),
        email: `zainab.ss.${timestamp}@example.com`,
        staffType: StaffType.TEACHING,
        status: StaffStatus.ACTIVE,
      },
    });
    tracked.staffProfileIds.push(teacher2Staff.id);

    // Authenticate Teacher 2
    const loginT2 = await makeRequest('POST', '/api/v1/auth/login', {
      email: teacher2User.email,
      password: 'Password123!',
    });
    assert.strictEqual(loginT2.status, 200);
    teacher2Token = loginT2.data.data.accessToken;

    // Academic Year
    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId,
        schoolId,
        name: `Academic Year SS ${timestamp}`,
        code: `AY-SS-${timestamp}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
        status: 'ACTIVE',
      },
    });
    tracked.academicYearIds.push(academicYear.id);

    // Subjects
    const subject1 = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `Mathematics SS ${timestamp}`,
        normalizedName: `MATHEMATICS SS ${timestamp}`.toUpperCase(),
        code: `MTH-SS-${timestamp}`,
        normalizedCode: `MTH-SS-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(subject1.id);

    const subject2 = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: `English SS ${timestamp}`,
        normalizedName: `ENGLISH SS ${timestamp}`.toUpperCase(),
        code: `ENG-SS-${timestamp}`,
        normalizedCode: `ENG-SS-${timestamp}`.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(subject2.id);

    // Classes & Arms
    // Class 1: Has Arm North (NORTH campus) and Arm Main (MAIN campus)
    const class1 = await prisma.class.create({
      data: {
        tenantId,
        schoolId,
        name: `Grade 10 SS ${timestamp}`,
        code: `G10-SS-${timestamp}`,
        status: 'ACTIVE',
      },
    });
    tracked.classIds.push(class1.id);

    const armNorth = await prisma.classArm.create({
      data: {
        tenantId,
        schoolId,
        classId: class1.id,
        campusId: northCampusId,
        name: `Gold North ${timestamp}`,
        code: `GN-${timestamp}`,
        status: 'ACTIVE',
      },
    });
    tracked.classArmIds.push(armNorth.id);

    const armMain = await prisma.classArm.create({
      data: {
        tenantId,
        schoolId,
        classId: class1.id,
        campusId: mainCampusId,
        name: `Silver Main ${timestamp}`,
        code: `SM-${timestamp}`,
        status: 'ACTIVE',
      },
    });
    tracked.classArmIds.push(armMain.id);

    // Class 2: Unrelated class where Teacher 1 holds no assignments
    const class2 = await prisma.class.create({
      data: {
        tenantId,
        schoolId,
        name: `Grade 11 SS ${timestamp}`,
        code: `G11-SS-${timestamp}`,
        status: 'ACTIVE',
      },
    });
    tracked.classIds.push(class2.id);

    const armClass2 = await prisma.classArm.create({
      data: {
        tenantId,
        schoolId,
        classId: class2.id,
        campusId: mainCampusId,
        name: `Class 2 Main ${timestamp}`,
        code: `C2M-${timestamp}`,
        status: 'ACTIVE',
      },
    });
    tracked.classArmIds.push(armClass2.id);

    // Class Curriculum Offerings
    // Offering 1: Class 1 Arm North (Mathematics) -> Teacher 1 cohort
    const off1Res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
      academicYearId: academicYear.id,
      classId: class1.id,
      classArmId: armNorth.id,
      subjectId: subject1.id,
      offeringType: OfferingType.COMPULSORY,
      periodsPerWeek: 5,
    }, schoolAdminToken);
    assert.strictEqual(off1Res.status, 201);
    const offering1Id = off1Res.data.data.id;
    tracked.offeringIds.push(offering1Id);

    // Offering 2: Class 1 Arm Main (Mathematics) -> Teacher 2 cohort
    const off2Res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
      academicYearId: academicYear.id,
      classId: class1.id,
      classArmId: armMain.id,
      subjectId: subject1.id,
      offeringType: OfferingType.COMPULSORY,
      periodsPerWeek: 5,
    }, schoolAdminToken);
    assert.strictEqual(off2Res.status, 201);
    const offering2Id = off2Res.data.data.id;
    tracked.offeringIds.push(offering2Id);

    // Offering 3: Class 2 Arm Main (English) -> Unassigned to Teacher 1
    // Offering 3: Class 2 Arm Main (English) -> Unassigned to Teacher 1 (different campus)
    const off3Res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
      academicYearId: academicYear.id,
      classId: class2.id,
      classArmId: armClass2.id,
      subjectId: subject2.id,
      offeringType: OfferingType.COMPULSORY,
      periodsPerWeek: 4,
    }, schoolAdminToken);
    assert.strictEqual(off3Res.status, 201);
    const offering3Id = off3Res.data.data.id;
    tracked.offeringIds.push(offering3Id);

    // Arm North 2 on Class 2 (Authorized campus, but Teacher 1 is NOT assigned to Class 2)
    const armNorth2 = await prisma.classArm.create({
      data: {
        tenantId,
        schoolId,
        classId: class2.id,
        campusId: northCampusId,
        name: `North 2 ${timestamp}`,
        code: `N2-${timestamp}`,
        status: 'ACTIVE',
      },
    });
    tracked.classArmIds.push(armNorth2.id);

    const off4Res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
      academicYearId: academicYear.id,
      classId: class2.id,
      classArmId: armNorth2.id,
      subjectId: subject2.id,
      offeringType: OfferingType.COMPULSORY,
      periodsPerWeek: 4,
    }, schoolAdminToken);
    assert.strictEqual(off4Res.status, 201);
    const offering4Id = off4Res.data.data.id;
    tracked.offeringIds.push(offering4Id);

    // Teacher Subject Assignments
    // Assignment 1: Teacher 1 assigned to Subject 1 on Arm North
    const asgn1Res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
      academicYearId: academicYear.id,
      staffProfileId: teacher1Staff.id,
      subjectId: subject1.id,
      classId: class1.id,
      classArmId: armNorth.id,
      role: AssignmentRole.PRIMARY,
    }, schoolAdminToken);
    assert.strictEqual(asgn1Res.status, 201);
    const assignment1Id = asgn1Res.data.data.id;
    tracked.assignmentIds.push(assignment1Id);

    // Assignment 2: Teacher 2 assigned to Subject 1 on Arm Main
    const asgn2Res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
      academicYearId: academicYear.id,
      staffProfileId: teacher2Staff.id,
      subjectId: subject1.id,
      classId: class1.id,
      classArmId: armMain.id,
      role: AssignmentRole.PRIMARY,
    }, schoolAdminToken);
    assert.strictEqual(asgn2Res.status, 201);
    const assignment2Id = asgn2Res.data.data.id;
    tracked.assignmentIds.push(assignment2Id);

    // -------------------------------------------------------------
    // 3. TEACHER SELF-SERVICE ASSIGNMENTS & ISOLATION
    // -------------------------------------------------------------
    console.log('\n--- SUITE 1: Teacher Self-Service Assignment Scoping & Isolation ---');

    await test('Teacher 1 GET /my-assignments returns only their own assignment', async () => {
      const res = await makeRequest('GET', `/api/v1/teacher-assignments/my-assignments?schoolId=${schoolId}&academicYearId=${academicYear.id}`, null, teacher1Token);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      const items = res.data.data.items;
      assert(Array.isArray(items), 'Items must be an array');
      assert.strictEqual(items.length, 1, 'Teacher 1 must only see exactly 1 assignment');
      assert.strictEqual(items[0].id, assignment1Id, 'Must be Assignment 1');
      assert.strictEqual(items[0].staffProfileId, teacher1Staff.id);
      assert.strictEqual(items[0].role, 'PRIMARY');
    });

    await test('Teacher 2 GET /my-assignments returns only Teacher 2 assignment (Cross-Teacher Isolation)', async () => {
      const res = await makeRequest('GET', `/api/v1/teacher-assignments/my-assignments?schoolId=${schoolId}&academicYearId=${academicYear.id}`, null, teacher2Token);
      assert.strictEqual(res.status, 200);
      const items = res.data.data.items;
      assert.strictEqual(items.length, 1);
      assert.strictEqual(items[0].id, assignment2Id, 'Must be Assignment 2');
      assert.strictEqual(items[0].staffProfileId, teacher2Staff.id);
    });

    await test('Teacher 1 can fetch their own assignment by ID', async () => {
      const res = await makeRequest('GET', `/api/v1/teacher-assignments/${assignment1Id}?schoolId=${schoolId}`, null, teacher1Token);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.id, assignment1Id);
    });

    await test('Teacher 1 fetching Teacher 2 assignment by ID is denied (403 Forbidden)', async () => {
      const res = await makeRequest('GET', `/api/v1/teacher-assignments/${assignment2Id}?schoolId=${schoolId}`, null, teacher1Token);
      assert.strictEqual(res.status, 403);
      assert(res.data.message.includes('Cannot view teaching assignments belonging to other staff'));
    });

    await test('Teacher 1 calling GET /api/v1/teacher-assignments (school-wide admin list) is denied (403 Forbidden)', async () => {
      const res = await makeRequest('GET', `/api/v1/teacher-assignments?schoolId=${schoolId}`, null, teacher1Token);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher 1 calling mutating endpoints on assignments is denied (403 Forbidden)', async () => {
      // POST Create
      const postRes = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        staffProfileId: teacher1Staff.id,
        subjectId: subject2.id,
        classId: class1.id,
        classArmId: armNorth.id,
      }, teacher1Token);
      assert.strictEqual(postRes.status, 403);

      // PATCH Edit
      const patchRes = await makeRequest('PATCH', `/api/v1/teacher-assignments/${assignment1Id}?schoolId=${schoolId}`, {
        role: 'CO_TEACHER',
      }, teacher1Token);
      assert.strictEqual(patchRes.status, 403);

      // Deactivate
      const deactRes = await makeRequest('POST', `/api/v1/teacher-assignments/${assignment1Id}/deactivate?schoolId=${schoolId}`, null, teacher1Token);
      assert.strictEqual(deactRes.status, 403);

      // Reactivate
      const reactRes = await makeRequest('POST', `/api/v1/teacher-assignments/${assignment1Id}/reactivate?schoolId=${schoolId}`, null, teacher1Token);
      assert.strictEqual(reactRes.status, 403);
    });

    // -------------------------------------------------------------
    // 4. TEACHER SELF-SERVICE CURRICULUM OFFERINGS & COHORT SCOPING
    // -------------------------------------------------------------
    console.log('\n--- SUITE 2: Teacher Self-Service Curriculum Scoping & Boundaries ---');

    await test('Teacher 1 calling GET /api/v1/academics/class-offerings returns ONLY assigned cohorts', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings?schoolId=${schoolId}&academicYearId=${academicYear.id}`, null, teacher1Token);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      const items = res.data.data.items;
      assert(Array.isArray(items), 'Items must be an array');
      // Teacher 1 is only assigned to Class 1 Arm North
      const foundOffering1 = items.find((o) => o.id === offering1Id);
      const foundOffering2 = items.find((o) => o.id === offering2Id);
      const foundOffering3 = items.find((o) => o.id === offering3Id);

      assert(foundOffering1, 'Assigned cohort offering 1 must be visible');
      assert.strictEqual(foundOffering2, undefined, 'Unassigned cohort offering 2 must NOT be visible');
      assert.strictEqual(foundOffering3, undefined, 'Unassigned class 2 offering 3 must NOT be visible');
    });

    await test('Teacher 1 calling GET /api/v1/academics/class-offerings/my-offerings returns assigned offerings', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings/my-offerings?schoolId=${schoolId}&academicYearId=${academicYear.id}`, null, teacher1Token);
      assert.strictEqual(res.status, 200);
      const items = res.data.data.items;
      assert.strictEqual(items.some((o) => o.id === offering1Id), true);
      assert.strictEqual(items.some((o) => o.id === offering2Id), false);
    });

    await test('Teacher 1 can fetch assigned cohort offering by ID', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings/${offering1Id}?schoolId=${schoolId}`, null, teacher1Token);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.id, offering1Id);
    });

    await test('Teacher 1 fetching unassigned cohort on same campus is denied (403 Forbidden)', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings/${offering4Id}?schoolId=${schoolId}`, null, teacher1Token);
      assert.strictEqual(res.status, 403);
      assert(res.data.message.includes('Teachers may only view offerings for classes they are assigned to instruct'));
    });

    await test('Teacher 1 fetching unassigned cohort on other campus is denied (403 Forbidden)', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings/${offering2Id}?schoolId=${schoolId}`, null, teacher1Token);
      assert.strictEqual(res.status, 403);
      assert(res.data.message.includes('Offering belongs to a campus outside your authorized jurisdiction') || res.data.message.includes('Teachers may only view offerings'));
    });

    await test('Teacher 1 calling GET /reconciliation-report is denied (403 Forbidden)', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings/reconciliation-report?schoolId=${schoolId}`, null, teacher1Token);
      assert.strictEqual(res.status, 403);
    });

    await test('Teacher 1 calling mutating curriculum endpoints is denied (403 Forbidden)', async () => {
      // POST Create
      const postRes = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId: academicYear.id,
        classId: class1.id,
        classArmId: armNorth.id,
        subjectId: subject2.id,
        periodsPerWeek: 3,
      }, teacher1Token);
      assert.strictEqual(postRes.status, 403);

      // PATCH Edit
      const patchRes = await makeRequest('PATCH', `/api/v1/academics/class-offerings/${offering1Id}?schoolId=${schoolId}`, {
        periodsPerWeek: 6,
      }, teacher1Token);
      assert.strictEqual(patchRes.status, 403);

      // Deactivate
      const deactRes = await makeRequest('POST', `/api/v1/academics/class-offerings/${offering1Id}/deactivate?schoolId=${schoolId}`, null, teacher1Token);
      assert.strictEqual(deactRes.status, 403);

      // Reactivate
      const reactRes = await makeRequest('POST', `/api/v1/academics/class-offerings/${offering1Id}/reactivate?schoolId=${schoolId}`, null, teacher1Token);
      assert.strictEqual(reactRes.status, 403);
    });

    // -------------------------------------------------------------
    // 5. INACTIVE STAFF PROFILE & SUSPENSION ENFORCEMENT
    // -------------------------------------------------------------
    console.log('\n--- SUITE 3: Inactive Staff Isolation & Multi-Tenant Boundary ---');

    await test('Inactive StaffProfile returns empty assignments list (fail-closed)', async () => {
      // Temporarily mark Teacher 2 staff profile as ON_LEAVE
      await prisma.staffProfile.update({
        where: { id: teacher2Staff.id },
        data: { status: StaffStatus.ON_LEAVE },
      });

      const res = await makeRequest('GET', `/api/v1/teacher-assignments/my-assignments?schoolId=${schoolId}&academicYearId=${academicYear.id}`, null, teacher2Token);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.data.items.length, 0, 'On-leave staff member must receive empty assignments');

      // Restore Teacher 2 to ACTIVE
      await prisma.staffProfile.update({
        where: { id: teacher2Staff.id },
        data: { status: StaffStatus.ACTIVE },
      });
    });

    // -------------------------------------------------------------
    // 6. ADMINISTRATOR WORKFLOW CONTINUITY
    // -------------------------------------------------------------
    console.log('\n--- SUITE 4: Administrator Management Continuity ---');

    await test('School Admin can view all school assignments and reconciliation report', async () => {
      const asgnRes = await makeRequest('GET', `/api/v1/teacher-assignments?schoolId=${schoolId}&academicYearId=${academicYear.id}`, null, schoolAdminToken);
      assert.strictEqual(asgnRes.status, 200);
      assert(asgnRes.data.data.total >= 2, 'Admin must see both teacher assignments');

      const recRes = await makeRequest('GET', `/api/v1/academics/class-offerings/reconciliation-report?schoolId=${schoolId}&academicYearId=${academicYear.id}`, null, schoolAdminToken);
      assert.strictEqual(recRes.status, 200);
      assert(recRes.data.data.metrics !== undefined, 'Admin reconciliation metrics must be returned');
    });

    console.log('\n======================================================');
    console.log(`TEACHER SELF-SERVICE TESTS: ${passCount} / ${testCount} PASSED (100%)`);
    console.log('======================================================\n');

  } finally {
    // Teardown tracked fixtures in reverse dependency order
    try {
      if (tracked.assignmentIds.length > 0) {
        await prisma.teacherSubjectAssignment.deleteMany({ where: { id: { in: tracked.assignmentIds } } });
      }
      if (tracked.offeringIds.length > 0) {
        await prisma.classSubjectOffering.deleteMany({ where: { id: { in: tracked.offeringIds } } });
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
    } catch (e) {
      console.error('Teardown warning:', e.message);
    } finally {
      await prisma.$disconnect();
    }
  }
}

runTeacherSelfServiceTests().catch((err) => {
  console.error('FATAL TEST SUITE ERROR:', err);
  process.exit(1);
});
