/**
 * SchoolOS v2 — Multi-Campus Scope Integrity End-to-End Test Suite
 *
 * Verifies:
 * 1. Class Curriculum Offerings campus scoping & filtering across Cluster 5, Main, and North Wing.
 * 2. Teacher Assignments campus filtering, eligibility, and secondary-campus allocations.
 * 3. Departments dual-scope visibility, filtering, uniqueness enforcement, and campus-school consistency.
 * 4. Campus-restricted access control and cross-campus / cross-tenant authorization rejection.
 * 5. School-wide subject catalogue integrity.
 *
 * Target Database: schoolos_v2_test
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
  Gender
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

async function runTests() {
  console.log('=== STARTING MULTI-CAMPUS SCOPE INTEGRITY E2E TEST SUITE ===\n');

  // Safety Check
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

  // Tracking for cleanup
  const cleanup = {
    offeringIds: [],
    assignmentIds: [],
    departmentIds: [],
    subjectIds: [],
    classArmIds: [],
    classIds: [],
    staffProfileIds: [],
    userIds: [],
    userSchoolAccessIds: [],
    campusAllocationIds: [],
  };

  try {
    let superAdminToken = '';
    let tenantId = '';
    let schoolId = '';
    let otherSchoolId = '';
    let mainCampusId = '';
    let northCampusId = '';
    let cluster5CampusId = '';
    let academicYearId = '';

    // -------------------------------------------------------------
    // 1. DISCOVERY & AUTHENTICATION
    // -------------------------------------------------------------
    await test('Authenticate Super Admin and discover multi-campus context', async () => {
      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'admin@schoolos.test',
        password: 'Password123!',
      });
      assert.strictEqual(loginRes.status, 200, 'Super admin login must succeed');
      superAdminToken = loginRes.data.data.accessToken;

      const wsRes = await makeRequest('GET', '/api/v1/auth/workspaces', null, superAdminToken);
      assert.strictEqual(wsRes.status, 200);
      const tenantWs = wsRes.data.data.find((w) => w.slug === 'demo-academy');
      assert(tenantWs, 'demo-academy workspace must exist');
      tenantId = tenantWs.tenantId;

      const dhs = tenantWs.schools.find((s) => s.schoolCode === 'DHS');
      assert(dhs, 'Demo High School (DHS) must exist');
      schoolId = dhs.schoolId;

      // Campuses: MAIN, NORTH, CLUSTER5
      const main = dhs.campuses.find((c) => c.campusCode === 'MAIN');
      const north = dhs.campuses.find((c) => c.campusCode === 'NORTH');
      const c5 = dhs.campuses.find((c) => c.campusCode === 'CLUSTER5' || c.campusName?.includes('Cluster 5'));
      assert(main && north && c5, 'DHS must have Main, North, and Cluster 5 campuses');
      mainCampusId = main.campusId;
      northCampusId = north.campusId;
      cluster5CampusId = c5.campusId;

      const otherSchool = tenantWs.schools.find((s) => s.schoolId !== schoolId);
      if (otherSchool) otherSchoolId = otherSchool.schoolId;

      // Get current academic session
      const year = await prisma.academicYear.findFirst({
        where: { tenantId, schoolId, isCurrent: true },
      });
      assert(year, 'Active academic year must exist');
      academicYearId = year.id;
    });

    // -------------------------------------------------------------
    // 2. SETUP SHARED FIXTURES (Class, Arms on different campuses, Subject)
    // -------------------------------------------------------------
    let testSubjectId = '';
    let testClassId = '';
    let armCluster5Id = '';
    let armMainId = '';
    let armNorthId = '';

    await test('Create school-wide subject and multi-campus partitioned class arms', async () => {
      // Create a test subject (catalogue)
      const subRes = await makeRequest('POST', `/api/v1/subjects?schoolId=${schoolId}`, {
        name: `Multi-Campus Testing Subject ${Date.now()}`,
        code: `MCS${Date.now().toString().slice(-4)}`,
        description: 'Multi-campus test subject',
      }, superAdminToken);
      assert.strictEqual(subRes.status, 201);
      testSubjectId = subRes.data.data.id;
      cleanup.subjectIds.push(testSubjectId);

      // Create a class
      const cls = await prisma.class.create({
        data: {
          tenantId,
          schoolId,
          name: `MCS Grade ${Date.now().toString().slice(-4)}`,
          code: `MCSG${Date.now().toString().slice(-4)}`,
          displayOrder: 1,
        },
      });
      testClassId = cls.id;
      cleanup.classIds.push(testClassId);

      // Create arms for Cluster 5, Main, North Wing
      const aC5 = await prisma.classArm.create({
        data: {
          tenantId,
          schoolId,
          classId: testClassId,
          name: 'Cluster 5 Arm',
          code: `C5A${Date.now().toString().slice(-3)}`,
          campusId: cluster5CampusId,
          capacity: 35,
        },
      });
      armCluster5Id = aC5.id;
      cleanup.classArmIds.push(armCluster5Id);

      const aMain = await prisma.classArm.create({
        data: {
          tenantId,
          schoolId,
          classId: testClassId,
          name: 'Main Campus Arm',
          code: `MMA${Date.now().toString().slice(-3)}`,
          campusId: mainCampusId,
          capacity: 35,
        },
      });
      armMainId = aMain.id;
      cleanup.classArmIds.push(armMainId);

      const aNorth = await prisma.classArm.create({
        data: {
          tenantId,
          schoolId,
          classId: testClassId,
          name: 'North Wing Arm',
          code: `NWA${Date.now().toString().slice(-3)}`,
          campusId: northCampusId,
          capacity: 35,
        },
      });
      armNorthId = aNorth.id;
      cleanup.classArmIds.push(armNorthId);
    });

    // -------------------------------------------------------------
    // 3. CLASS CURRICULUM OFFERINGS SCOPE INTEGRITY
    // -------------------------------------------------------------
    let c5OfferingId = '';
    let mainOfferingId = '';

    await test('Create arm-specific curriculum offerings stationed at Cluster 5 and Main Campus', async () => {
      // Cluster 5 arm offering
      const c5Res = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId,
        classId: testClassId,
        classArmId: armCluster5Id,
        subjectId: testSubjectId,
        offeringType: 'COMPULSORY',
        periodsPerWeek: 4,
      }, superAdminToken);
      assert.strictEqual(c5Res.status, 201);
      c5OfferingId = c5Res.data.data.id;
      cleanup.offeringIds.push(c5OfferingId);

      // Main Campus arm offering
      const mainRes = await makeRequest('POST', `/api/v1/academics/class-offerings?schoolId=${schoolId}`, {
        academicYearId,
        classId: testClassId,
        classArmId: armMainId,
        subjectId: testSubjectId,
        offeringType: 'COMPULSORY',
        periodsPerWeek: 4,
      }, superAdminToken);
      assert.strictEqual(mainRes.status, 201);
      mainOfferingId = mainRes.data.data.id;
      cleanup.offeringIds.push(mainOfferingId);
    });

    await test('Curriculum visibility: Cluster 5 view contains Cluster 5 offering and excludes Main & North Wing', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings?schoolId=${schoolId}&academicYearId=${academicYearId}&campusId=${cluster5CampusId}`, null, superAdminToken);
      assert.strictEqual(res.status, 200);
      const items = res.data.data.items || [];
      const foundC5 = items.some((o) => o.id === c5OfferingId);
      const foundMain = items.some((o) => o.id === mainOfferingId);
      assert(foundC5, 'Cluster 5 view must contain Cluster 5 arm offering');
      assert(!foundMain, 'Cluster 5 view must NOT contain Main Campus arm offering');
    });

    await test('Curriculum visibility: Main Campus view contains Main Campus offering and excludes Cluster 5', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings?schoolId=${schoolId}&academicYearId=${academicYearId}&campusId=${mainCampusId}`, null, superAdminToken);
      assert.strictEqual(res.status, 200);
      const items = res.data.data.items || [];
      const foundC5 = items.some((o) => o.id === c5OfferingId);
      const foundMain = items.some((o) => o.id === mainOfferingId);
      assert(!foundC5, 'Main Campus view must NOT contain Cluster 5 offering');
      assert(foundMain, 'Main Campus view must contain Main Campus offering');
    });

    await test('Curriculum visibility: North Wing view excludes both Cluster 5 and Main Campus offerings', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings?schoolId=${schoolId}&academicYearId=${academicYearId}&campusId=${northCampusId}`, null, superAdminToken);
      assert.strictEqual(res.status, 200);
      const items = res.data.data.items || [];
      const foundC5 = items.some((o) => o.id === c5OfferingId);
      const foundMain = items.some((o) => o.id === mainOfferingId);
      assert(!foundC5, 'North Wing view must NOT contain Cluster 5 offering');
      assert(!foundMain, 'North Wing view must NOT contain Main Campus offering');
    });

    await test('Curriculum visibility: All Campuses view contains both Cluster 5 and Main Campus offerings', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings?schoolId=${schoolId}&academicYearId=${academicYearId}`, null, superAdminToken);
      assert.strictEqual(res.status, 200);
      const items = res.data.data.items || [];
      const foundC5 = items.some((o) => o.id === c5OfferingId);
      const foundMain = items.some((o) => o.id === mainOfferingId);
      assert(foundC5 && foundMain, 'All Campuses view must contain all school offerings');
    });

    // -------------------------------------------------------------
    // 4. TEACHER ASSIGNMENTS & TEACHER SELECTOR ELIGIBILITY
    // -------------------------------------------------------------
    let teacherCluster5StaffId = '';
    let teacherMainStaffId = '';

    await test('Create teaching staff for Cluster 5 and Main Campus', async () => {
      // Teacher stationed on Cluster 5
      const stC5 = await prisma.staffProfile.create({
        data: {
          tenantId,
          schoolId,
          primaryCampusId: cluster5CampusId,
          staffNumber: `STC5${Date.now().toString().slice(-4)}`,
          firstName: 'Amara',
          lastName: 'Cluster5Teacher',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('1988-03-15'),
          joiningDate: new Date('2022-09-01'),
          staffType: StaffType.TEACHING,
          status: StaffStatus.ACTIVE,
        },
      });
      teacherCluster5StaffId = stC5.id;
      cleanup.staffProfileIds.push(teacherCluster5StaffId);

      // Teacher stationed on Main Campus
      const stMain = await prisma.staffProfile.create({
        data: {
          tenantId,
          schoolId,
          primaryCampusId: mainCampusId,
          staffNumber: `STMN${Date.now().toString().slice(-4)}`,
          firstName: 'Emeka',
          lastName: 'MainCampusTeacher',
          gender: Gender.MALE,
          dateOfBirth: new Date('1985-07-20'),
          joiningDate: new Date('2021-09-01'),
          staffType: StaffType.TEACHING,
          status: StaffStatus.ACTIVE,
        },
      });
      teacherMainStaffId = stMain.id;
      cleanup.staffProfileIds.push(teacherMainStaffId);
    });

    let assignC5AlignedId = '';
    let assignC5CrossCampusId = '';

    await test('Assign aligned teacher to Cluster 5 arm -> campusAllocationMismatch is false', async () => {
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId,
        subjectId: testSubjectId,
        classId: testClassId,
        classArmId: armCluster5Id,
        staffProfileId: teacherCluster5StaffId,
        role: 'PRIMARY',
      }, superAdminToken);
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.data.campusAllocationMismatch, false, 'Aligned teacher must have campusAllocationMismatch: false');
      assignC5AlignedId = res.data.data.id;
      cleanup.assignmentIds.push(assignC5AlignedId);
    });

    await test('Assign Main Campus teacher to Cluster 5 arm without allocation is rejected (Decision C: 400 Bad Request)', async () => {
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId,
        subjectId: testSubjectId,
        classId: testClassId,
        classArmId: armCluster5Id,
        staffProfileId: teacherMainStaffId,
        role: 'CO_TEACHER',
      }, superAdminToken);
      assert.strictEqual(res.status, 400);
      assert(res.data.message.includes('Assigned teacher is not allocated to the campus where this class arm is located'));
    });

    let allocCluster5Id = '';

    await test('Grant secondary-campus allocation to Main Campus teacher for Cluster 5 -> assignment creation succeeds', async () => {
      // Allocate teacher to Cluster 5 via Staff API
      const allocRes = await makeRequest('POST', `/api/v1/staff/${teacherMainStaffId}/campuses?schoolId=${schoolId}`, {
        campusId: cluster5CampusId,
        roleTitle: 'Visiting Specialist',
      }, superAdminToken);
      assert.strictEqual(allocRes.status, 201);
      cleanup.campusAllocationIds.push(allocRes.data.data.id);

      // Now create assignment
      const res = await makeRequest('POST', `/api/v1/teacher-assignments?schoolId=${schoolId}`, {
        academicYearId,
        subjectId: testSubjectId,
        classId: testClassId,
        classArmId: armCluster5Id,
        staffProfileId: teacherMainStaffId,
        role: 'CO_TEACHER',
      }, superAdminToken);
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.data.campusAllocationMismatch, false, 'With secondary allocation, mismatch is false');
      assignC5CrossCampusId = res.data.data.id;
      cleanup.assignmentIds.push(assignC5CrossCampusId);
    });

    await test('Removing secondary allocation flags existing assignment with campusAllocationMismatch: true', async () => {
      // Remove secondary allocation via Staff API
      const delRes = await makeRequest('DELETE', `/api/v1/staff/${teacherMainStaffId}/campuses/${cluster5CampusId}?schoolId=${schoolId}`, null, superAdminToken);
      assert.strictEqual(delRes.status, 200);

      // Re-fetch assignments
      const res = await makeRequest('GET', `/api/v1/teacher-assignments?schoolId=${schoolId}&academicYearId=${academicYearId}&campusId=${cluster5CampusId}`, null, superAdminToken);
      assert.strictEqual(res.status, 200);
      const items = res.data.data.items || [];
      const crossAssignment = items.find((a) => a.id === assignC5CrossCampusId);
      assert(crossAssignment, 'Assignment must appear in Cluster 5 query');
      assert.strictEqual(crossAssignment.campusAllocationMismatch, true, 'Without secondary allocation, existing assignment must flag campusAllocationMismatch: true');

      // Restore allocation for cleanup integrity
      const restoreRes = await makeRequest('POST', `/api/v1/staff/${teacherMainStaffId}/campuses?schoolId=${schoolId}`, {
        campusId: cluster5CampusId,
        roleTitle: 'Visiting Specialist',
      }, superAdminToken);
      assert.strictEqual(restoreRes.status, 201);
      cleanup.campusAllocationIds.push(restoreRes.data.data.id);
    });

    await test('Teacher assignment table campus filter returns only matching campus assignments', async () => {
      // Query Cluster 5
      const c5Res = await makeRequest('GET', `/api/v1/teacher-assignments?schoolId=${schoolId}&academicYearId=${academicYearId}&campusId=${cluster5CampusId}`, null, superAdminToken);
      assert.strictEqual(c5Res.status, 200);
      const c5Items = c5Res.data.data.items || [];
      assert(c5Items.some((a) => a.id === assignC5AlignedId), 'Cluster 5 query must return Cluster 5 assignment');

      // Query North Wing
      const northRes = await makeRequest('GET', `/api/v1/teacher-assignments?schoolId=${schoolId}&academicYearId=${academicYearId}&campusId=${northCampusId}`, null, superAdminToken);
      assert.strictEqual(northRes.status, 200);
      const northItems = northRes.data.data.items || [];
      assert(!northItems.some((a) => a.id === assignC5AlignedId), 'North Wing query must NOT return Cluster 5 assignment');
    });

    // -------------------------------------------------------------
    // 5. DEPARTMENTS DUAL-SCOPE INTEGRITY
    // -------------------------------------------------------------
    let schoolWideDeptId = '';
    let c5DeptId = '';
    let mainDeptId = '';
    const uniqueSuffix = Date.now().toString().slice(-4);

    await test('Create school-wide department (campusId = null) -> visible in all campus views', async () => {
      const res = await makeRequest('POST', `/api/v1/departments?schoolId=${schoolId}`, {
        name: `Humanities Division ${uniqueSuffix}`,
        code: `HUM${uniqueSuffix}`,
        campusId: null,
      }, superAdminToken);
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.data.campusId, null);
      schoolWideDeptId = res.data.data.id;
      cleanup.departmentIds.push(schoolWideDeptId);

      // Verify visible in Cluster 5 view
      const c5Res = await makeRequest('GET', `/api/v1/departments?schoolId=${schoolId}&campusId=${cluster5CampusId}`, null, superAdminToken);
      assert.strictEqual(c5Res.status, 200);
      assert(c5Res.data.data.items.some((d) => d.id === schoolWideDeptId), 'School-wide department must appear in Cluster 5 view');

      // Verify visible in Main Campus view
      const mainRes = await makeRequest('GET', `/api/v1/departments?schoolId=${schoolId}&campusId=${mainCampusId}`, null, superAdminToken);
      assert.strictEqual(mainRes.status, 200);
      assert(mainRes.data.data.items.some((d) => d.id === schoolWideDeptId), 'School-wide department must appear in Main Campus view');

      // Verify visible in All Campuses view
      const allRes = await makeRequest('GET', `/api/v1/departments?schoolId=${schoolId}`, null, superAdminToken);
      assert.strictEqual(allRes.status, 200);
      assert(allRes.data.data.items.some((d) => d.id === schoolWideDeptId), 'School-wide department must appear in All Campuses view');
    });

    await test('Create campus-specific department for Cluster 5 -> visible only in Cluster 5 and All Campuses views', async () => {
      const res = await makeRequest('POST', `/api/v1/departments?schoolId=${schoolId}`, {
        name: `Cluster 5 Robotics ${uniqueSuffix}`,
        code: `C5R${uniqueSuffix}`,
        campusId: cluster5CampusId,
      }, superAdminToken);
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.data.data.campusId, cluster5CampusId);
      c5DeptId = res.data.data.id;
      cleanup.departmentIds.push(c5DeptId);

      // Cluster 5 view: MUST appear
      const c5Res = await makeRequest('GET', `/api/v1/departments?schoolId=${schoolId}&campusId=${cluster5CampusId}`, null, superAdminToken);
      assert.strictEqual(c5Res.status, 200);
      assert(c5Res.data.data.items.some((d) => d.id === c5DeptId), 'Cluster 5 department must appear in Cluster 5 view');

      // Main Campus view: MUST NOT appear
      const mainRes = await makeRequest('GET', `/api/v1/departments?schoolId=${schoolId}&campusId=${mainCampusId}`, null, superAdminToken);
      assert.strictEqual(mainRes.status, 200);
      assert(!mainRes.data.data.items.some((d) => d.id === c5DeptId), 'Cluster 5 department must NOT appear in Main Campus view');

      // All Campuses view: MUST appear
      const allRes = await makeRequest('GET', `/api/v1/departments?schoolId=${schoolId}`, null, superAdminToken);
      assert.strictEqual(allRes.status, 200);
      assert(allRes.data.data.items.some((d) => d.id === c5DeptId), 'Cluster 5 department must appear in All Campuses view');
    });

    await test('Department uniqueness: Reject duplicate school-wide department name (case-insensitive)', async () => {
      const res = await makeRequest('POST', `/api/v1/departments?schoolId=${schoolId}`, {
        name: `humanities division ${uniqueSuffix}`, // Lowercase duplicate
        code: `HUM2${uniqueSuffix}`,
        campusId: null,
      }, superAdminToken);
      assert(res.status === 400 || res.status === 409, `Expected duplicate error 400 or 409, got ${res.status}`);
    });

    await test('Department uniqueness: Reject duplicate campus-specific department name on the same campus', async () => {
      const res = await makeRequest('POST', `/api/v1/departments?schoolId=${schoolId}`, {
        name: `cluster 5 robotics ${uniqueSuffix}`, // Lowercase duplicate on same campus
        code: `C5R2${uniqueSuffix}`,
        campusId: cluster5CampusId,
      }, superAdminToken);
      assert(res.status === 400 || res.status === 409, `Expected duplicate error 400 or 409, got ${res.status}`);
    });

    await test('Department uniqueness: Allow same department name on different campuses', async () => {
      const res = await makeRequest('POST', `/api/v1/departments?schoolId=${schoolId}`, {
        name: `Cluster 5 Robotics ${uniqueSuffix}`, // Same name as Cluster 5, but on Main Campus
        code: `MNR${uniqueSuffix}`,
        campusId: mainCampusId,
      }, superAdminToken);
      assert.strictEqual(res.status, 201, `Same name must be allowed across different campuses, got ${res.status}`);
      mainDeptId = res.data.data.id;
      cleanup.departmentIds.push(mainDeptId);
    });

    await test('Department consistency: Reject department with campus belonging to a different school', async () => {
      if (otherSchoolId) {
        // Find a campus belonging to the other school
        const otherCampus = await prisma.campus.findFirst({
          where: { schoolId: otherSchoolId },
        });
        if (otherCampus) {
          const res = await makeRequest('POST', `/api/v1/departments?schoolId=${schoolId}`, {
            name: `Illegal Campus Department ${uniqueSuffix}`,
            code: `ICD${uniqueSuffix}`,
            campusId: otherCampus.id,
          }, superAdminToken);
          assert.strictEqual(res.status, 400, `Must reject campus from different school with 400, got ${res.status}`);
        }
      }
    });

    // -------------------------------------------------------------
    // 6. CAMPUS-RESTRICTED ACCESS CONTROL & SECURITY ENFORCEMENT
    // -------------------------------------------------------------
    let campusAdminToken = '';
    let campusAdminUserId = '';

    await test('Create and authenticate campus-restricted administrator for Cluster 5', async () => {
      const email = `cluster5.admin.${Date.now()}@schoolos.test`;
      const password = 'Password123!';
      const argon2 = require('argon2');
      const passwordHash = await argon2.hash(password);

      const schoolAdminRole = await prisma.role.findFirst({
        where: { code: 'SCHOOL_ADMIN', tenantId },
      });

      const user = await prisma.user.create({
        data: {
          email,
          passwordHash,
          firstName: 'CampusAdmin',
          lastName: 'Cluster5',
          isActive: true,
          platformRole: 'USER',
          tenantMemberships: {
            create: {
              tenantId,
              status: 'ACTIVE',
              roleAssignments: {
                create: {
                  roleId: schoolAdminRole.id,
                },
              },
            },
          },
          schoolAccess: {
            create: {
              tenantId,
              schoolId,
              campusId: cluster5CampusId, // Strictly restricted to Cluster 5!
              status: 'ACTIVE',
            },
          },
        },
      });
      campusAdminUserId = user.id;
      cleanup.userIds.push(campusAdminUserId);

      const loginRes = await makeRequest('POST', '/api/v1/auth/login', {
        email,
        password,
      });
      assert.strictEqual(loginRes.status, 200);
      campusAdminToken = loginRes.data.data.accessToken;
    });

    await test('Security: Campus-restricted user cannot query curriculum with foreign campusId', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings?schoolId=${schoolId}&academicYearId=${academicYearId}&campusId=${mainCampusId}`, null, campusAdminToken);
      assert.strictEqual(res.status, 403, `Must reject unauthorized campus query with 403 Forbidden, got ${res.status}`);
    });

    await test('Security: Campus-restricted user querying curriculum without campusId is scoped automatically to their campus', async () => {
      const res = await makeRequest('GET', `/api/v1/academics/class-offerings?schoolId=${schoolId}&academicYearId=${academicYearId}`, null, campusAdminToken);
      assert.strictEqual(res.status, 200);
      const items = res.data.data.items || [];
      const foundMain = items.some((o) => o.id === mainOfferingId);
      assert(!foundMain, 'Campus-restricted user must NOT see Main Campus offerings even when omitting campusId');
    });

    await test('Security: Campus-restricted user cannot query teacher assignments with foreign campusId', async () => {
      const res = await makeRequest('GET', `/api/v1/teacher-assignments?schoolId=${schoolId}&academicYearId=${academicYearId}&campusId=${mainCampusId}`, null, campusAdminToken);
      assert.strictEqual(res.status, 403, `Must reject unauthorized teacher assignments query with 403 Forbidden, got ${res.status}`);
    });

    await test('Security: Campus-restricted user cannot create department on another campus or school-wide', async () => {
      // Attempt school-wide creation
      const swRes = await makeRequest('POST', `/api/v1/departments?schoolId=${schoolId}`, {
        name: `Restricted Schoolwide Hack ${uniqueSuffix}`,
        code: `RSH${uniqueSuffix}`,
        campusId: null,
      }, campusAdminToken);
      assert.strictEqual(swRes.status, 403, `Campus-restricted user must not create school-wide department, got ${swRes.status}`);

      // Attempt Main Campus creation
      const mcRes = await makeRequest('POST', `/api/v1/departments?schoolId=${schoolId}`, {
        name: `Restricted Main Campus Hack ${uniqueSuffix}`,
        code: `RMH${uniqueSuffix}`,
        campusId: mainCampusId,
      }, campusAdminToken);
      assert.strictEqual(mcRes.status, 403, `Campus-restricted user must not create department on foreign campus, got ${mcRes.status}`);
    });

    await test('Security: Campus-restricted user CAN create department on their authorized campus', async () => {
      const res = await makeRequest('POST', `/api/v1/departments?schoolId=${schoolId}`, {
        name: `Cluster 5 Visual Arts ${uniqueSuffix}`,
        code: `C5VA${uniqueSuffix}`,
        campusId: cluster5CampusId,
      }, campusAdminToken);
      assert.strictEqual(res.status, 201, `Campus-restricted user must be permitted to create on authorized campus, got ${res.status}`);
      cleanup.departmentIds.push(res.data.data.id);
    });

    // -------------------------------------------------------------
    // 7. SUBJECT CATALOGUE PRESERVATION
    // -------------------------------------------------------------
    await test('Subject catalogue remains school-wide and shared', async () => {
      const res = await makeRequest('GET', `/api/v1/subjects?schoolId=${schoolId}&status=ACTIVE&limit=100`, null, superAdminToken);
      assert.strictEqual(res.status, 200);
      assert(res.data.data.items.some((s) => s.id === testSubjectId), 'Subject must be present in school-wide catalogue');
    });

  } finally {
    // -------------------------------------------------------------
    // CLEANUP FIXTURES
    // -------------------------------------------------------------
    console.log('\n[TEARDOWN] Cleaning up test fixtures...');
    try {
      if (cleanup.assignmentIds.length > 0) {
        await prisma.teacherSubjectAssignment.deleteMany({ where: { id: { in: cleanup.assignmentIds } } });
      }
      if (cleanup.offeringIds.length > 0) {
        await prisma.classSubjectOffering.deleteMany({ where: { id: { in: cleanup.offeringIds } } });
      }
      if (cleanup.departmentIds.length > 0) {
        await prisma.department.deleteMany({ where: { id: { in: cleanup.departmentIds } } });
      }
      if (cleanup.subjectIds.length > 0) {
        await prisma.subject.deleteMany({ where: { id: { in: cleanup.subjectIds } } });
      }
      if (cleanup.classArmIds.length > 0) {
        await prisma.classArm.deleteMany({ where: { id: { in: cleanup.classArmIds } } });
      }
      if (cleanup.classIds.length > 0) {
        await prisma.class.deleteMany({ where: { id: { in: cleanup.classIds } } });
      }
      if (cleanup.campusAllocationIds.length > 0) {
        await prisma.staffCampusAllocation.deleteMany({ where: { id: { in: cleanup.campusAllocationIds } } });
      }
      if (cleanup.staffProfileIds.length > 0) {
        await prisma.staffProfile.deleteMany({ where: { id: { in: cleanup.staffProfileIds } } });
      }
      if (cleanup.userSchoolAccessIds.length > 0) {
        await prisma.userSchoolAccess.deleteMany({ where: { id: { in: cleanup.userSchoolAccessIds } } });
      }
      if (cleanup.userIds.length > 0) {
        await prisma.user.deleteMany({ where: { id: { in: cleanup.userIds } } });
      }
      console.log('✓ Teardown complete.\n');
    } catch (e) {
      console.error('Teardown warning:', e.message);
    }

    await prisma.$disconnect();
  }

  console.log(`=== TEST SUMMARY: ${passCount} / ${testCount} PASSED ===\n`);
  if (passCount !== testCount) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error('Fatal error during test run:', err);
  process.exit(1);
});
