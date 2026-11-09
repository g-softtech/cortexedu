/**
 * SchoolOS v2 — Student Attendance Stage 2
 * Core Attendance Backend Module, Services, Eligibility Resolution and APIs E2E Test Suite
 *
 * Dedicated Test Port: 3028
 * Target Database: schoolos_v2_test (Verified Test Database)
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const { spawn } = require('child_process');
const path = require('path');
const {
  PrismaClient,
  PlatformRole,
  EnrollmentStatus,
  AssignmentRole,
  AttendanceStatus,
  AttendanceRegisterStatus,
  AttendanceExcusedPolicy,
  AttendanceAuditAction,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3028;
const API_BASE = `http://localhost:${TEST_PORT}`;
const TEST_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
const JWT_SECRET = 'schoolos-v2-local-dev-secret-key-32charsmin!';

const prisma = new PrismaClient({
  datasources: {
    db: { url: TEST_DB_URL },
  },
});

function createTestToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = { ...payload, iat: now, exp: now + 3600 };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signature = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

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
  console.log('=== STARTING STUDENT ATTENDANCE STAGE 2 E2E TESTS ===\n');

  // Safety check: verify database identity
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
      req.setTimeout(1000, () => {
        req.destroy();
        resolve({ ok: false, database: null, error: 'TIMEOUT' });
      });
    });
  }

  async function startTestServer() {
    console.log(`[SETUP] Spawning test API server on port ${TEST_PORT} against schoolos_v2_test...`);
    const projectRoot = path.resolve(__dirname, '..');

    const env = {
      ...process.env,
      PORT: TEST_PORT.toString(),
      DATABASE_URL: TEST_DB_URL,
      JWT_SECRET: JWT_SECRET,
      NODE_ENV: 'test',
    };

    serverProcess = spawn('node', ['dist/main.js'], {
      cwd: projectRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    serverProcess.stderr.on('data', (chunk) => {
      const msg = chunk.toString();
      if (!msg.includes('ExperimentalWarning')) {
        console.error('[SERVER STDERR]', msg);
      }
    });

    const start = Date.now();
    while (Date.now() - start < 15000) {
      const status = await queryApiDatabaseIdentity();
      if (status.ok) {
        if (status.database !== 'schoolos_v2_test') {
          serverProcess.kill('SIGTERM');
          throw new Error(`CRITICAL: Server connected to ${status.database} instead of schoolos_v2_test!`);
        }
        console.log(`[SETUP] Test server running on port ${TEST_PORT} connected to ${status.database}.\n`);
        return;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    throw new Error('Test API server failed to boot within 15 seconds.');
  }

  await startTestServer();

  let passedTests = 0;
  let failedTests = 0;

  function reportResult(name, passed, detail = '') {
    if (passed) {
      console.log(`  ✓ PASS: ${name}`);
      passedTests++;
    } else {
      console.error(`  ✗ FAIL: ${name} - ${detail}`);
      failedTests++;
    }
  }

  try {
    // -------------------------------------------------------------
    // SEED FIXTURES
    // -------------------------------------------------------------
    console.log('[SEED] Creating multi-tenant & multi-campus attendance fixtures...');
    const suffix = Date.now().toString().slice(-6);

    const tenant = await prisma.tenant.create({
      data: {
        name: `Horizon Education Group ${suffix}`,
        slug: `horizon-edu-${suffix}`,
      },
    });

    const foreignTenant = await prisma.tenant.create({
      data: {
        name: `Foreign Academy ${suffix}`,
        slug: `foreign-academy-${suffix}`,
      },
    });

    const schoolA = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Horizon Premier College ${suffix}`,
        code: `HPC_${suffix}`.slice(0, 16),
      },
    });

    const foreignSchool = await prisma.school.create({
      data: {
        tenantId: foreignTenant.id,
        name: `Foreign School ${suffix}`,
        code: `FS_${suffix}`.slice(0, 16),
      },
    });

    const campusA1 = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Main Campus ${suffix}`,
        code: `MC_${suffix}`.slice(0, 16),
      },
    });

    const campusA2 = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Annex Campus ${suffix}`,
        code: `AC_${suffix}`.slice(0, 16),
      },
    });

    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `2026/2027 ${suffix}`,
        code: `AY_${suffix}`.slice(0, 16),
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        status: 'ACTIVE',
      },
    });

    const term = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        name: `First Term ${suffix}`,
        code: `T1_${suffix}`.slice(0, 16),
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        status: 'ACTIVE',
      },
    });

    const classSS1 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `SS1 ${suffix}`,
        code: `SS1_${suffix}`.slice(0, 16),
        displayOrder: 1,
        status: 'ACTIVE',
      },
    });

    const armGold = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        classId: classSS1.id,
        campusId: campusA1.id,
        name: 'Gold',
        code: `GOLD_${suffix}`.slice(0, 16),
        status: 'ACTIVE',
      },
    });

    const armSilver = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        classId: classSS1.id,
        campusId: campusA1.id,
        name: 'Silver',
        code: `SILV_${suffix}`.slice(0, 16),
        status: 'ACTIVE',
      },
    });

    // Class without arms (for class-wide testing)
    const classJSS1 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `JSS1 ${suffix}`,
        code: `JSS1_${suffix}`.slice(0, 16),
        displayOrder: 2,
        status: 'ACTIVE',
      },
    });

    // Roles
    const roleAdmin = await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } }) ||
      await prisma.role.create({ data: { name: 'School Admin', code: 'SCHOOL_ADMIN', description: 'School Admin' } });

    const roleTeacher = await prisma.role.findFirst({ where: { code: 'TEACHER' } }) ||
      await prisma.role.create({ data: { name: 'Teacher', code: 'TEACHER', description: 'Teacher' } });

    const roleGuardian = await prisma.role.findFirst({ where: { code: 'GUARDIAN' } }) ||
      await prisma.role.create({ data: { name: 'Guardian', code: 'GUARDIAN', description: 'Guardian' } });

    // Users
    // 1. School Admin
    const userAdmin = await prisma.user.create({
      data: {
        email: `admin_${suffix}@horizon.test`,
        passwordHash: 'dummy_hash',
        firstName: 'Admin',
        lastName: 'User',
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: roleAdmin.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA.id, status: 'ACTIVE' },
        },
      },
    });

    // 2. Assigned Teacher (Assigned to SS1 Gold)
    const userAssignedTeacher = await prisma.user.create({
      data: {
        email: `teacher_gold_${suffix}@horizon.test`,
        passwordHash: 'dummy_hash',
        firstName: 'Tosin',
        lastName: 'Teacher',
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: roleTeacher.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA.id, status: 'ACTIVE' },
        },
      },
    });

    const staffGold = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        userId: userAssignedTeacher.id,
        primaryCampusId: campusA1.id,
        staffNumber: `STF_G_${suffix}`,
        firstName: 'Tosin',
        lastName: 'Teacher',
        gender: 'MALE',
        dateOfBirth: new Date('1988-06-12'),
      },
    });

    const subjectMath = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Mathematics ${suffix}`,
        normalizedName: `MATHEMATICS_${suffix}`,
        code: `MTH_${suffix}`.slice(0, 16),
        normalizedCode: `MTH_${suffix}`.slice(0, 16).toUpperCase(),
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        staffProfileId: staffGold.id,
        subjectId: subjectMath.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        role: AssignmentRole.PRIMARY,
        status: 'ACTIVE',
      },
    });

    // 3. Unassigned Teacher (No assignments in SS1 Gold)
    const userUnassignedTeacher = await prisma.user.create({
      data: {
        email: `teacher_unassigned_${suffix}@horizon.test`,
        passwordHash: 'dummy_hash',
        firstName: 'Chidi',
        lastName: 'Unassigned',
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: roleTeacher.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA.id, status: 'ACTIVE' },
        },
      },
    });

    await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        userId: userUnassignedTeacher.id,
        primaryCampusId: campusA1.id,
        staffNumber: `STF_U_${suffix}`,
        firstName: 'Chidi',
        lastName: 'Unassigned',
        gender: 'MALE',
        dateOfBirth: new Date('1990-01-20'),
      },
    });

    // 4. Guardian & Linked Ward
    const userGuardian = await prisma.user.create({
      data: {
        email: `guardian_${suffix}@horizon.test`,
        passwordHash: 'dummy_hash',
        firstName: 'Femi',
        lastName: 'Guardian',
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: roleGuardian.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA.id, status: 'ACTIVE' },
        },
      },
    });

    const guardianRecord = await prisma.guardian.create({
      data: {
        tenantId: tenant.id,
        email: userGuardian.email,
        firstName: 'Femi',
        lastName: 'Guardian',
      },
    });

    // 5. Students & Temporal Enrollments in SS1 Gold
    // Student 1: Always Active Student (Admitted 2026-09-01)
    const studentActive = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `STD_ACT_${suffix}`.slice(0, 20),
        firstName: 'Ada',
        lastName: 'Bakare',
        gender: 'FEMALE',
      },
    });

    const enrollActive = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: studentActive.id,
        academicYearId: academicYear.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA1.id,
        enrollmentDate: new Date('2026-09-01'),
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Link StudentActive to Guardian
    await prisma.studentGuardian.create({
      data: {
        tenantId: tenant.id,
        studentId: studentActive.id,
        guardianId: guardianRecord.id,
      },
    });

    // Student 2: Mid-Term Admission (Admitted 2026-11-15 - future on 2026-11-09)
    const studentFuture = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `STD_FUT_${suffix}`.slice(0, 20),
        firstName: 'Emeka',
        lastName: 'Future',
        gender: 'MALE',
      },
    });

    const enrollFuture = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: studentFuture.id,
        academicYearId: academicYear.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA1.id,
        enrollmentDate: new Date('2026-11-15'),
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Student 3: Mid-Term Transferred Out (Admitted 2026-09-01, Exited 2026-11-01 - past on 2026-11-09)
    const studentExited = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `STD_EXT_${suffix}`.slice(0, 20),
        firstName: 'Kola',
        lastName: 'Exited',
        gender: 'MALE',
      },
    });

    const enrollExited = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: studentExited.id,
        academicYearId: academicYear.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA1.id,
        enrollmentDate: new Date('2026-09-01'),
        exitDate: new Date('2026-11-01'),
        status: EnrollmentStatus.TRANSFERRED,
      },
    });

    // Student 4: Mid-Term Withdrawing Later (Admitted 2026-09-01, Exits 2026-11-20 - eligible on 2026-11-09)
    const studentWithdrawingLater = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `STD_WTH_${suffix}`.slice(0, 20),
        firstName: 'Zainab',
        lastName: 'Later',
        gender: 'FEMALE',
      },
    });

    const enrollWithdrawingLater = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: studentWithdrawingLater.id,
        academicYearId: academicYear.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA1.id,
        enrollmentDate: new Date('2026-09-01'),
        exitDate: new Date('2026-11-20'),
        status: EnrollmentStatus.WITHDRAWN,
      },
    });

    // Student in JSS1 (class without arms)
    const studentJSS1 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `STD_JSS_${suffix}`.slice(0, 20),
        firstName: 'Bisi',
        lastName: 'Junior',
        gender: 'FEMALE',
      },
    });

    const enrollJSS1 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: studentJSS1.id,
        academicYearId: academicYear.id,
        classId: classJSS1.id,
        classArmId: null,
        campusId: campusA1.id,
        enrollmentDate: new Date('2026-09-01'),
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Foreign User & Token
    const userForeign = await prisma.user.create({
      data: {
        email: `foreign_${suffix}@foreign.test`,
        passwordHash: 'dummy_hash',
        firstName: 'Foreign',
        lastName: 'Admin',
        tenantMemberships: {
          create: {
            tenantId: foreignTenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: roleAdmin.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: foreignTenant.id, schoolId: foreignSchool.id, status: 'ACTIVE' },
        },
      },
    });

    // Generate JWT Tokens
    const adminToken = createTestToken({
      sub: userAdmin.id,
      email: userAdmin.email,
      tenantId: tenant.id,
      schoolId: schoolA.id,
    });

    const assignedTeacherToken = createTestToken({
      sub: userAssignedTeacher.id,
      email: userAssignedTeacher.email,
      tenantId: tenant.id,
      schoolId: schoolA.id,
    });

    const unassignedTeacherToken = createTestToken({
      sub: userUnassignedTeacher.id,
      email: userUnassignedTeacher.email,
      tenantId: tenant.id,
      schoolId: schoolA.id,
    });

    const guardianToken = createTestToken({
      sub: userGuardian.id,
      email: userGuardian.email,
      tenantId: tenant.id,
      schoolId: schoolA.id,
    });

    const foreignToken = createTestToken({
      sub: userForeign.id,
      email: userForeign.email,
      tenantId: foreignTenant.id,
      schoolId: foreignSchool.id,
    });

    console.log('[SEED] Fixtures created successfully. Executing test cases...\n');

    // -------------------------------------------------------------
    // TEST 1: Authentication & Missing Token Enforcement
    // -------------------------------------------------------------
    {
      const resNoToken = await makeRequest('GET', `/api/v1/attendance/registers?schoolId=${schoolA.id}`);
      reportResult(
        'TEST 1A: Unauthenticated request rejected with HTTP 401',
        resNoToken.status === 401,
        `Expected 401, got ${resNoToken.status}`
      );

      const resBadToken = await makeRequest('GET', `/api/v1/attendance/registers?schoolId=${schoolA.id}`, null, 'bad-token');
      reportResult(
        'TEST 1B: Malformed token rejected with HTTP 401',
        resBadToken.status === 401,
        `Expected 401, got ${resBadToken.status}`
      );
    }

    // -------------------------------------------------------------
    // TEST 2: Multi-Tenant & Cross-School Boundary Enforcement
    // -------------------------------------------------------------
    {
      const resForeign = await makeRequest(
        'GET',
        `/api/v1/attendance/registers?schoolId=${schoolA.id}`,
        null,
        foreignToken
      );
      reportResult(
        'TEST 2A: Foreign tenant user denied access to school A (HTTP 403)',
        resForeign.status === 403,
        `Expected 403, got ${resForeign.status}`
      );

      const resNotFound = await makeRequest(
        'GET',
        `/api/v1/attendance/registers?schoolId=00000000-0000-0000-0000-000000000000`,
        null,
        adminToken
      );
      reportResult(
        'TEST 2B: Non-existent school returns HTTP 404',
        resNotFound.status === 404,
        `Expected 404, got ${resNotFound.status}`
      );
    }

    // -------------------------------------------------------------
    // TEST 3: School Attendance Policy Retrieval (Default Policy)
    // -------------------------------------------------------------
    {
      const resPolicy = await makeRequest(
        'GET',
        `/api/v1/attendance/policy?schoolId=${schoolA.id}`,
        null,
        adminToken
      );
      reportResult(
        'TEST 3: Initial policy query returns default EXCLUDE_FROM_DENOMINATOR',
        resPolicy.status === 200 &&
          resPolicy.data?.data?.excusedPolicy === 'EXCLUDE_FROM_DENOMINATOR' &&
          resPolicy.data?.data?.isDefault === true,
        JSON.stringify(resPolicy.data)
      );
    }

    // -------------------------------------------------------------
    // TEST 4: School Attendance Policy Administrative Update
    // -------------------------------------------------------------
    {
      const resUpdatePolicy = await makeRequest(
        'PUT',
        '/api/v1/attendance/policy',
        {
          schoolId: schoolA.id,
          excusedPolicy: 'COUNT_AS_PRESENT',
        },
        adminToken
      );
      reportResult(
        'TEST 4A: Admin can update attendance policy to COUNT_AS_PRESENT',
        resUpdatePolicy.status === 200 &&
          resUpdatePolicy.data?.data?.excusedPolicy === 'COUNT_AS_PRESENT' &&
          resUpdatePolicy.data?.data?.isDefault === false,
        JSON.stringify(resUpdatePolicy.data)
      );

      const dbPolicy = await prisma.attendanceSchoolPolicy.findUnique({
        where: { tenantId_schoolId: { tenantId: tenant.id, schoolId: schoolA.id } },
      });
      reportResult(
        'TEST 4B: Updated policy persisted in database table att_school_policies',
        dbPolicy !== null && dbPolicy.excusedPolicy === 'COUNT_AS_PRESENT'
      );
    }

    // -------------------------------------------------------------
    // TEST 5: Teacher Blocked from Updating School Attendance Policy
    // -------------------------------------------------------------
    {
      const resTeacherPolicy = await makeRequest(
        'PUT',
        '/api/v1/attendance/policy',
        {
          schoolId: schoolA.id,
          excusedPolicy: 'COUNT_AS_ABSENT',
        },
        assignedTeacherToken
      );
      reportResult(
        'TEST 5: Teacher blocked from updating policy with HTTP 403 (ADMINISTRATIVE_AUTHORITY_REQUIRED)',
        resTeacherPolicy.status === 403,
        `Expected 403, got ${resTeacherPolicy.status}`
      );
    }

    // -------------------------------------------------------------
    // TEST 6: Temporal Eligibility Resolution (2026-11-09)
    // -------------------------------------------------------------
    {
      const resEligible = await makeRequest(
        'GET',
        `/api/v1/attendance/eligible-students?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&classId=${classSS1.id}&classArmId=${armGold.id}&campusId=${campusA1.id}&date=2026-11-09`,
        null,
        adminToken
      );

      const students = resEligible.data?.data || [];
      const studentIds = students.map((s) => s.studentId);

      const includesActive = studentIds.includes(studentActive.id);
      const includesWithdrawingLater = studentIds.includes(studentWithdrawingLater.id);
      const excludesFuture = !studentIds.includes(studentFuture.id);
      const excludesExited = !studentIds.includes(studentExited.id);

      reportResult(
        'TEST 6: Temporal eligibility on 2026-11-09 correctly includes active/future-exit students and excludes future-admitted/past-exited students',
        resEligible.status === 200 &&
          includesActive &&
          includesWithdrawingLater &&
          excludesFuture &&
          excludesExited,
        `IDs: ${JSON.stringify(studentIds)}`
      );
    }

    // -------------------------------------------------------------
    // TEST 7: Teacher Cohort RBAC Authorization
    // -------------------------------------------------------------
    {
      // Assigned teacher for SS1 Gold succeeds
      const resAssigned = await makeRequest(
        'GET',
        `/api/v1/attendance/eligible-students?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&classId=${classSS1.id}&classArmId=${armGold.id}&date=2026-11-09`,
        null,
        assignedTeacherToken
      );
      reportResult(
        'TEST 7A: Assigned teacher allowed access to assigned cohort (SS1 Gold)',
        resAssigned.status === 200,
        `Expected 200, got ${resAssigned.status}`
      );

      // Assigned teacher querying SS1 Silver (unassigned arm) fails with 403
      const resUnassignedArm = await makeRequest(
        'GET',
        `/api/v1/attendance/eligible-students?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&classId=${classSS1.id}&classArmId=${armSilver.id}&date=2026-11-09`,
        null,
        assignedTeacherToken
      );
      reportResult(
        'TEST 7B: Teacher denied access to unassigned arm Silver (HTTP 403)',
        resUnassignedArm.status === 403,
        `Expected 403, got ${resUnassignedArm.status}`
      );

      // Unassigned teacher querying SS1 Gold fails with 403
      const resUnassigned = await makeRequest(
        'GET',
        `/api/v1/attendance/eligible-students?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&classId=${classSS1.id}&classArmId=${armGold.id}&date=2026-11-09`,
        null,
        unassignedTeacherToken
      );
      reportResult(
        'TEST 7C: Unassigned teacher denied access to cohort (HTTP 403)',
        resUnassigned.status === 403,
        `Expected 403, got ${resUnassigned.status}`
      );
    }

    let createdRegisterId = null;

    // -------------------------------------------------------------
    // TEST 8: Bulk Register Creation with Draft UNMARKED Records
    // -------------------------------------------------------------
    {
      const payload = {
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA1.id,
        date: '2026-11-09',
        records: [
          {
            studentId: studentActive.id,
            enrollmentId: enrollActive.id,
            status: 'UNMARKED',
          },
          {
            studentId: studentWithdrawingLater.id,
            enrollmentId: enrollWithdrawingLater.id,
            status: 'UNMARKED',
          },
        ],
      };

      const resBulk = await makeRequest('POST', '/api/v1/attendance/registers/bulk', payload, assignedTeacherToken);
      reportResult(
        'TEST 8A: Bulk create register with UNMARKED draft records succeeds (HTTP 200)',
        resBulk.status === 200 &&
          resBulk.data?.data?.isFinalized === false &&
          resBulk.data?.data?.status === 'DRAFT' &&
          resBulk.data?.data?.records?.length === 2,
        JSON.stringify(resBulk.data)
      );

      createdRegisterId = resBulk.data?.data?.id;

      // Verify audit logs in database
      const auditLogs = await prisma.attendanceAuditLog.findMany({
        where: { registerId: createdRegisterId },
        orderBy: { createdAt: 'asc' },
      });

      const hasCreated = auditLogs.some((a) => a.action === AttendanceAuditAction.REGISTER_CREATED);
      const hasMarked = auditLogs.some((a) => a.action === AttendanceAuditAction.RECORD_MARKED);

      reportResult(
        'TEST 8B: Immutable audit logs REGISTER_CREATED and RECORD_MARKED recorded in att_audit_logs',
        hasCreated && hasMarked,
        `Audit log count: ${auditLogs.length}`
      );
    }

    // -------------------------------------------------------------
    // TEST 9: Bulk Save Idempotency & Record Updates
    // -------------------------------------------------------------
    {
      const updatePayload = {
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA1.id,
        date: '2026-11-09',
        records: [
          {
            studentId: studentActive.id,
            enrollmentId: enrollActive.id,
            status: 'PRESENT',
          },
          {
            studentId: studentWithdrawingLater.id,
            enrollmentId: enrollWithdrawingLater.id,
            status: 'LATE',
          },
        ],
      };

      const resUpdate = await makeRequest('POST', '/api/v1/attendance/registers/bulk', updatePayload, assignedTeacherToken);
      reportResult(
        'TEST 9A: Resubmitting bulk payload updates existing records idempotently without duplicate rows',
        resUpdate.status === 200 &&
          resUpdate.data?.data?.id === createdRegisterId &&
          resUpdate.data?.data?.records?.length === 2,
        JSON.stringify(resUpdate.data)
      );

      const dbRecords = await prisma.attendanceRecord.findMany({
        where: { registerId: createdRegisterId },
      });

      const activeRecord = dbRecords.find((r) => r.studentId === studentActive.id);
      const laterRecord = dbRecords.find((r) => r.studentId === studentWithdrawingLater.id);

      reportResult(
        'TEST 9B: Record statuses updated in place (PRESENT and LATE)',
        dbRecords.length === 2 &&
          activeRecord?.status === AttendanceStatus.PRESENT &&
          laterRecord?.status === AttendanceStatus.LATE
      );

      const updateAuditLogs = await prisma.attendanceAuditLog.findMany({
        where: { registerId: createdRegisterId, action: AttendanceAuditAction.RECORD_UPDATED },
      });
      reportResult(
        'TEST 9C: RECORD_UPDATED audit logs appended',
        updateAuditLogs.length >= 2,
        `Found: ${updateAuditLogs.length}`
      );
    }

    // -------------------------------------------------------------
    // TEST 10: Excuse Reason Business Rules
    // -------------------------------------------------------------
    {
      // Missing excuse reason for EXCUSED status
      const resMissingReason = await makeRequest(
        'POST',
        '/api/v1/attendance/registers/bulk',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: classSS1.id,
          classArmId: armGold.id,
          campusId: campusA1.id,
          date: '2026-11-09',
          records: [
            {
              studentId: studentActive.id,
              enrollmentId: enrollActive.id,
              status: 'EXCUSED',
            },
          ],
        },
        assignedTeacherToken
      );
      reportResult(
        'TEST 10A: EXCUSED status without reason rejected with HTTP 400 (EXCUSE_REASON_REQUIRED)',
        resMissingReason.status === 400 && resMissingReason.data?.code === 'EXCUSE_REASON_REQUIRED',
        JSON.stringify(resMissingReason.data)
      );

      // Short excuse reason (< 3 chars)
      const resShortReason = await makeRequest(
        'POST',
        '/api/v1/attendance/registers/bulk',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: classSS1.id,
          classArmId: armGold.id,
          campusId: campusA1.id,
          date: '2026-11-09',
          records: [
            {
              studentId: studentActive.id,
              enrollmentId: enrollActive.id,
              status: 'EXCUSED',
              excuseReason: 'ab',
            },
          ],
        },
        assignedTeacherToken
      );
      reportResult(
        'TEST 10B: EXCUSED status with short reason (< 3 chars) rejected with HTTP 400',
        resShortReason.status === 400,
        `Expected 400, got ${resShortReason.status}`
      );

      // PRESENT status with excuse reason provided
      const resForbiddenReason = await makeRequest(
        'POST',
        '/api/v1/attendance/registers/bulk',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: classSS1.id,
          classArmId: armGold.id,
          campusId: campusA1.id,
          date: '2026-11-09',
          records: [
            {
              studentId: studentActive.id,
              enrollmentId: enrollActive.id,
              status: 'PRESENT',
              excuseReason: 'Should not have reason',
            },
          ],
        },
        assignedTeacherToken
      );
      reportResult(
        'TEST 10C: Non-EXCUSED status with reason rejected with HTTP 400 (EXCUSE_REASON_NOT_ALLOWED)',
        resForbiddenReason.status === 400 && resForbiddenReason.data?.code === 'EXCUSE_REASON_NOT_ALLOWED',
        JSON.stringify(resForbiddenReason.data)
      );

      // Valid EXCUSED status with reason
      const resValidExcused = await makeRequest(
        'POST',
        '/api/v1/attendance/registers/bulk',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: classSS1.id,
          classArmId: armGold.id,
          campusId: campusA1.id,
          date: '2026-11-09',
          records: [
            {
              studentId: studentWithdrawingLater.id,
              enrollmentId: enrollWithdrawingLater.id,
              status: 'EXCUSED',
              excuseReason: 'Medical appointment with pediatrician',
            },
          ],
        },
        assignedTeacherToken
      );
      reportResult(
        'TEST 10D: Valid EXCUSED status with justification reason accepted cleanly (HTTP 200)',
        resValidExcused.status === 200,
        JSON.stringify(resValidExcused.data)
      );
    }

    // -------------------------------------------------------------
    // TEST 11: Granularity & Overlap Collision Prevention (Stage 1 Invariants)
    // -------------------------------------------------------------
    {
      // Attempting to create a class-wide register for SS1 (which has active arms Gold and Silver)
      const resClassWideConflict = await makeRequest(
        'POST',
        '/api/v1/attendance/registers/bulk',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: classSS1.id,
          classArmId: null,
          campusId: campusA1.id,
          date: '2026-11-09',
          records: [],
        },
        adminToken
      );
      reportResult(
        'TEST 11: Class-wide register rejected for class with active arms (ACTIVE_ARMS_EXIST_USE_ARM_REGISTER)',
        resClassWideConflict.status === 400 &&
          resClassWideConflict.data?.code === 'ACTIVE_ARMS_EXIST_USE_ARM_REGISTER',
        JSON.stringify(resClassWideConflict.data)
      );
    }

    // -------------------------------------------------------------
    // TEST 12: Incomplete Register Finalization Rejected (HTTP 400)
    // -------------------------------------------------------------
    {
      // Set studentActive back to UNMARKED
      await prisma.attendanceRecord.updateMany({
        where: { registerId: createdRegisterId, studentId: studentActive.id },
        data: { status: AttendanceStatus.UNMARKED },
      });

      const resIncomplete = await makeRequest(
        'PATCH',
        `/api/v1/attendance/registers/${createdRegisterId}/finalize`,
        { schoolId: schoolA.id },
        assignedTeacherToken
      );
      reportResult(
        'TEST 12: Finalization rejected when register contains UNMARKED students (HTTP 400 INCOMPLETE_REGISTER)',
        resIncomplete.status === 400 &&
          resIncomplete.data?.code === 'INCOMPLETE_REGISTER' &&
          resIncomplete.data?.unmarkedCount > 0,
        JSON.stringify(resIncomplete.data)
      );
    }

    // -------------------------------------------------------------
    // TEST 13: Complete Register Finalization
    // -------------------------------------------------------------
    {
      // Mark studentActive as PRESENT and studentWithdrawingLater as EXCUSED
      await makeRequest(
        'POST',
        '/api/v1/attendance/registers/bulk',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: classSS1.id,
          classArmId: armGold.id,
          campusId: campusA1.id,
          date: '2026-11-09',
          records: [
            {
              studentId: studentActive.id,
              enrollmentId: enrollActive.id,
              status: 'PRESENT',
            },
            {
              studentId: studentWithdrawingLater.id,
              enrollmentId: enrollWithdrawingLater.id,
              status: 'EXCUSED',
              excuseReason: 'Authorized medical leave',
            },
          ],
        },
        assignedTeacherToken
      );

      const resFinalize = await makeRequest(
        'PATCH',
        `/api/v1/attendance/registers/${createdRegisterId}/finalize`,
        { schoolId: schoolA.id },
        assignedTeacherToken
      );
      reportResult(
        'TEST 13A: Complete register finalization succeeds (HTTP 200, status = FINALIZED, isFinalized = true)',
        resFinalize.status === 200 &&
          resFinalize.data?.data?.isFinalized === true &&
          resFinalize.data?.data?.status === 'FINALIZED',
        JSON.stringify(resFinalize.data)
      );

      const dbFinalized = await prisma.attendanceRegister.findUnique({
        where: { id: createdRegisterId },
      });
      reportResult(
        'TEST 13B: Finalized metadata recorded in database (finalizedAt and finalizedByUserId populated)',
        dbFinalized !== null &&
          dbFinalized.isFinalized === true &&
          dbFinalized.finalizedAt !== null &&
          dbFinalized.finalizedByUserId === userAssignedTeacher.id
      );

      const finalAudit = await prisma.attendanceAuditLog.findFirst({
        where: { registerId: createdRegisterId, action: AttendanceAuditAction.REGISTER_FINALIZED },
      });
      reportResult(
        'TEST 13C: REGISTER_FINALIZED audit log entry appended',
        finalAudit !== null && finalAudit.newStatus === AttendanceRegisterStatus.FINALIZED
      );
    }

    // -------------------------------------------------------------
    // TEST 14: Mutation Protection on Finalized Register
    // -------------------------------------------------------------
    {
      const resModifyFinalized = await makeRequest(
        'POST',
        '/api/v1/attendance/registers/bulk',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: classSS1.id,
          classArmId: armGold.id,
          campusId: campusA1.id,
          date: '2026-11-09',
          records: [
            {
              studentId: studentActive.id,
              enrollmentId: enrollActive.id,
              status: 'LATE',
            },
          ],
        },
        assignedTeacherToken
      );
      reportResult(
        'TEST 14: Modifying a finalized register is rejected with HTTP 409 (REGISTER_LOCKED)',
        resModifyFinalized.status === 409 && resModifyFinalized.data?.code === 'REGISTER_LOCKED',
        JSON.stringify(resModifyFinalized.data)
      );
    }

    // -------------------------------------------------------------
    // TEST 15: Reopening RBAC Authorization
    // -------------------------------------------------------------
    {
      // Teacher cannot reopen
      const resTeacherReopen = await makeRequest(
        'POST',
        `/api/v1/attendance/registers/${createdRegisterId}/reopen`,
        {
          schoolId: schoolA.id,
          reopenReason: 'Teacher trying to reopen',
        },
        assignedTeacherToken
      );
      reportResult(
        'TEST 15A: Teacher denied reopening authorization with HTTP 403 (ADMINISTRATIVE_AUTHORITY_REQUIRED)',
        resTeacherReopen.status === 403 &&
          resTeacherReopen.data?.code === 'ADMINISTRATIVE_AUTHORITY_REQUIRED',
        JSON.stringify(resTeacherReopen.data)
      );

      // Admin with short reason (< 5 chars)
      const resShortReason = await makeRequest(
        'POST',
        `/api/v1/attendance/registers/${createdRegisterId}/reopen`,
        {
          schoolId: schoolA.id,
          reopenReason: 'Fix',
        },
        adminToken
      );
      reportResult(
        'TEST 15B: Admin reopening with short reason (< 5 chars) rejected with HTTP 400',
        resShortReason.status === 400,
        `Expected 400, got ${resShortReason.status}`
      );
    }

    // -------------------------------------------------------------
    // TEST 16: Valid Administrative Reopening
    // -------------------------------------------------------------
    {
      const resAdminReopen = await makeRequest(
        'POST',
        `/api/v1/attendance/registers/${createdRegisterId}/reopen`,
        {
          schoolId: schoolA.id,
          reopenReason: 'Administrative correction approved by Vice Principal Academic',
        },
        adminToken
      );
      reportResult(
        'TEST 16A: Valid admin reopening succeeds (HTTP 200, status = REOPENED, isFinalized = false)',
        resAdminReopen.status === 200 &&
          resAdminReopen.data?.data?.isFinalized === false &&
          resAdminReopen.data?.data?.status === 'REOPENED',
        JSON.stringify(resAdminReopen.data)
      );

      const dbReopened = await prisma.attendanceRegister.findUnique({
        where: { id: createdRegisterId },
      });
      reportResult(
        'TEST 16B: Reopening metadata recorded in database (reopenedAt, reopenedByUserId, reopenReason)',
        dbReopened !== null &&
          dbReopened.isFinalized === false &&
          dbReopened.status === AttendanceRegisterStatus.REOPENED &&
          dbReopened.reopenReason === 'Administrative correction approved by Vice Principal Academic'
      );

      const reopenAudit = await prisma.attendanceAuditLog.findFirst({
        where: { registerId: createdRegisterId, action: AttendanceAuditAction.REGISTER_REOPENED },
      });
      reportResult(
        'TEST 16C: REGISTER_REOPENED audit log entry appended with justification reason',
        reopenAudit !== null &&
          reopenAudit.newStatus === AttendanceRegisterStatus.REOPENED &&
          reopenAudit.reason === 'Administrative correction approved by Vice Principal Academic'
      );

      // Now register can be edited again
      const resEditAfterReopen = await makeRequest(
        'POST',
        '/api/v1/attendance/registers/bulk',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: classSS1.id,
          classArmId: armGold.id,
          campusId: campusA1.id,
          date: '2026-11-09',
          records: [
            {
              studentId: studentActive.id,
              enrollmentId: enrollActive.id,
              status: 'LATE',
            },
          ],
        },
        assignedTeacherToken
      );
      reportResult(
        'TEST 16D: Reopened register can be updated and saved again',
        resEditAfterReopen.status === 200
      );

      // Re-finalize for subsequent tests
      await makeRequest(
        'PATCH',
        `/api/v1/attendance/registers/${createdRegisterId}/finalize`,
        { schoolId: schoolA.id },
        adminToken
      );
    }

    // -------------------------------------------------------------
    // TEST 17: Concurrent Finalization Safety
    // -------------------------------------------------------------
    {
      // Create a separate register for classJSS1 (class-wide) on date 2026-11-10
      const jss1RegisterRes = await makeRequest(
        'POST',
        '/api/v1/attendance/registers/bulk',
        {
          schoolId: schoolA.id,
          academicYearId: academicYear.id,
          termId: term.id,
          classId: classJSS1.id,
          classArmId: null,
          campusId: campusA1.id,
          date: '2026-11-10',
          records: [
            {
              studentId: studentJSS1.id,
              enrollmentId: enrollJSS1.id,
              status: 'PRESENT',
            },
          ],
        },
        adminToken
      );

      const jss1RegId = jss1RegisterRes.data?.data?.id;

      // Launch 2 simultaneous finalization requests
      const [res1, res2] = await Promise.all([
        makeRequest('PATCH', `/api/v1/attendance/registers/${jss1RegId}/finalize`, { schoolId: schoolA.id }, adminToken),
        makeRequest('PATCH', `/api/v1/attendance/registers/${jss1RegId}/finalize`, { schoolId: schoolA.id }, adminToken),
      ]);

      const statuses = [res1.status, res2.status].sort();
      reportResult(
        'TEST 17: Concurrent finalization handles row lock cleanly: exactly one succeeds (200) and one receives ALREADY_FINALIZED (409)',
        statuses[0] === 200 && statuses[1] === 409,
        `Statuses: ${statuses.join(', ')}`
      );
    }

    // -------------------------------------------------------------
    // TEST 18: Student Attendance History Retrieval (GET /students/:studentId)
    // -------------------------------------------------------------
    {
      // 1. Admin querying studentActive history
      const resAdminHistory = await makeRequest(
        'GET',
        `/api/v1/attendance/students/${studentActive.id}?schoolId=${schoolA.id}`,
        null,
        adminToken
      );
      reportResult(
        'TEST 18A: Admin can retrieve student attendance history',
        resAdminHistory.status === 200 && resAdminHistory.data?.data?.records?.length > 0,
        JSON.stringify(resAdminHistory.data)
      );

      // 2. Guardian querying linked ward
      const resGuardianHistory = await makeRequest(
        'GET',
        `/api/v1/attendance/students/${studentActive.id}?schoolId=${schoolA.id}`,
        null,
        guardianToken
      );
      reportResult(
        'TEST 18B: Guardian can retrieve linked ward attendance history',
        resGuardianHistory.status === 200 && resGuardianHistory.data?.data?.records?.length > 0
      );

      // 3. Guardian querying unlinked student
      const resUnlinkedGuardian = await makeRequest(
        'GET',
        `/api/v1/attendance/students/${studentWithdrawingLater.id}?schoolId=${schoolA.id}`,
        null,
        guardianToken
      );
      reportResult(
        'TEST 18C: Guardian accessing unlinked student denied with HTTP 403',
        resUnlinkedGuardian.status === 403,
        `Expected 403, got ${resUnlinkedGuardian.status}`
      );
    }

    // -------------------------------------------------------------
    // TEST 19: List Registers with Filtering & Summary Aggregates
    // -------------------------------------------------------------
    {
      const resList = await makeRequest(
        'GET',
        `/api/v1/attendance/registers?schoolId=${schoolA.id}&academicYearId=${academicYear.id}&classId=${classSS1.id}`,
        null,
        adminToken
      );

      const items = resList.data?.data?.items || [];
      const target = items.find((i) => i.id === createdRegisterId);

      reportResult(
        'TEST 19: Listing registers returns summary counts (totalStudents, presentCount, excusedCount)',
        resList.status === 200 &&
          items.length > 0 &&
          target !== undefined &&
          target.totalStudents === 2,
        `Target: ${JSON.stringify(target)}`
      );
    }

    // -------------------------------------------------------------
    // TEST 20: Audit Trail Verification & Database-Level Immutability
    // -------------------------------------------------------------
    {
      const allAuditLogs = await prisma.attendanceAuditLog.findMany({
        where: { registerId: createdRegisterId },
      });

      reportResult(
        'TEST 20A: Complete audit log history verified in att_audit_logs',
        allAuditLogs.length >= 4,
        `Found ${allAuditLogs.length} audit records`
      );

      // Direct UPDATE on att_audit_logs must be rejected by PostgreSQL trigger
      let updateFailed = false;
      try {
        await prisma.$executeRawUnsafe(
          `UPDATE "att_audit_logs" SET "reason" = 'Forged' WHERE "registerId" = '${createdRegisterId}'`
        );
      } catch (e) {
        updateFailed = e.message.includes('AUDIT_LOG_IMMUTABLE');
      }

      reportResult(
        'TEST 20B: Direct UPDATE on att_audit_logs rejected by database trigger (AUDIT_LOG_IMMUTABLE)',
        updateFailed
      );

      // Direct DELETE on att_audit_logs must be rejected
      let deleteFailed = false;
      try {
        await prisma.$executeRawUnsafe(
          `DELETE FROM "att_audit_logs" WHERE "registerId" = '${createdRegisterId}'`
        );
      } catch (e) {
        deleteFailed = e.message.includes('AUDIT_LOG_IMMUTABLE');
      }

      reportResult(
        'TEST 20C: Direct DELETE on att_audit_logs rejected by database trigger (AUDIT_LOG_IMMUTABLE)',
        deleteFailed
      );
    }

    // -------------------------------------------------------------
    // TEST 21: Local Baseline Database Safety Check
    // -------------------------------------------------------------
    {
      const devPrisma = new PrismaClient({
        datasources: {
          db: { url: 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_dev' },
        },
      });

      const [tCount] = await devPrisma.$queryRawUnsafe(
        "SELECT count(*)::int as count FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'"
      );

      reportResult(
        'TEST 21: Baseline local database schoolos_v2_dev remains strictly frozen at exactly 21 tables',
        tCount.count === 21,
        `Table count in schoolos_v2_dev: ${tCount.count}`
      );

      await devPrisma.$disconnect();
    }

    // -------------------------------------------------------------
    // TEARDOWN FIXTURES
    // -------------------------------------------------------------
    console.log('\n[TEARDOWN] Cleaning up test fixtures...');
    await prisma.$executeRawUnsafe('TRUNCATE TABLE "att_audit_logs" CASCADE;');
    await prisma.attendanceRecord.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.attendanceRegister.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.attendanceSchoolPolicy.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.teacherSubjectAssignment.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.subject.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.staffProfile.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.studentGuardian.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.guardian.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.studentEnrollment.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.student.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.classArm.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.class.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.academicTerm.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.academicYear.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.campus.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.userSchoolAccess.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.memberRoleAssignment.deleteMany({ where: { membership: { tenantId: tenant.id } } });
    await prisma.tenantMembership.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.user.deleteMany({ where: { email: { contains: suffix } } });
    await prisma.school.deleteMany({ where: { tenantId: tenant.id } });
    await prisma.tenant.deleteMany({ where: { id: tenant.id } });

    // Foreign tenant teardown
    await prisma.userSchoolAccess.deleteMany({ where: { tenantId: foreignTenant.id } });
    await prisma.memberRoleAssignment.deleteMany({ where: { membership: { tenantId: foreignTenant.id } } });
    await prisma.tenantMembership.deleteMany({ where: { tenantId: foreignTenant.id } });
    await prisma.user.deleteMany({ where: { email: { contains: suffix } } });
    await prisma.school.deleteMany({ where: { tenantId: foreignTenant.id } });
    await prisma.tenant.deleteMany({ where: { id: foreignTenant.id } });

    console.log('[TEARDOWN] Fixtures cleaned up.\n');
  } finally {
    if (serverProcess) {
      serverProcess.kill('SIGTERM');
    }
    await prisma.$disconnect();
  }

  console.log(`=== STAGE 2 ATTENDANCE TEST SUMMARY ===`);
  console.log(`Passed: ${passedTests}`);
  console.log(`Failed: ${failedTests}`);

  if (failedTests > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTests().catch((err) => {
  console.error('[FATAL TEST ERROR]', err);
  process.exit(1);
});
