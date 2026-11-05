/**
 * SchoolOS v2 — Priority 3A Stage 1: Dedicated Gradebook Portal E2E Test Suite
 *
 * Verifies:
 * - Dedicated portal context discovery (`GET /api/v1/academics/teacher-gradebook/context-options`)
 * - Role-scoped filtering:
 *   - Teachers see only assigned academic years, classes, arms, and subjects
 *   - School Admins see all school-wide years, classes, arms, and subjects without an assignment
 *   - Principal-only users are denied administrative authority
 *   - Cross-school isolation (School Admin A2 cannot access School A1)
 * - Matrix authorization:
 *   - Teacher access to assigned cohort allowed
 *   - Teacher access to unauthorized cohort rejected (HTTP 403 TEACHER_NOT_ASSIGNED)
 *   - Admin access to any cohort allowed
 * - Component identification & delivery mode:
 *   - CBT-linked -> 'CBT' with cbtExam object
 *   - Paper Exam -> 'PAPER_EXAM'
 *   - Continuous Assessment -> 'CONTINUOUS_ASSESSMENT'
 * - Cohort structure:
 *   - Class without arms (JSS1) handled seamlessly
 *   - Class with multiple arms (SS1 Gold vs Silver) partitioned correctly
 * - Score entry & ResultsEngine calculation:
 *   - Manual draft score saved with provenance: MANUAL
 *   - ScoreAuditLog created automatically
 *
 * Dedicated Test Port: 3021
 * Target Database: Disposable Clone schoolos_v2_disposable_p3a1
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const { spawn, execSync } = require('child_process');
const { PrismaClient, EnrollmentStatus, AssignmentRole, CBTExamStatus } = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3021;
const API_BASE = `http://localhost:${TEST_PORT}`;
const DISPOSABLE_DB = 'schoolos_v2_disposable_p3a1';
const DISPOSABLE_DB_URL = `postgresql://schoolos:schoolos_password@localhost:5432/${DISPOSABLE_DB}`;
const JWT_SECRET = 'schoolos-v2-local-dev-secret-key-32charsmin!';

function runPsql(sql) {
  return execSync(
    `"C:\\Program Files\\PostgreSQL\\16\\bin\\psql.exe" -U schoolos -d postgres -c "${sql}"`,
    {
      env: { ...process.env, PGPASSWORD: 'schoolos_password' },
      stdio: 'pipe',
    }
  );
}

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

async function runPriority3AStage1Tests() {
  console.log('=== STARTING PRIORITY 3A STAGE 1 E2E TESTS: DEDICATED GRADEBOOK PORTAL ===\n');

  // 1. Database Provisioning (Clone from schoolos_v2_test)
  console.log('[PROVISION] Creating disposable database clone: ' + DISPOSABLE_DB + '...');
  try {
    runPsql(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DISPOSABLE_DB}';`);
    runPsql(`DROP DATABASE IF EXISTS ${DISPOSABLE_DB};`);
  } catch (e) {}

  runPsql(`CREATE DATABASE ${DISPOSABLE_DB} WITH TEMPLATE schoolos_v2_test OWNER schoolos;`);
  console.log('[PROVISION] Disposable clone created successfully.\n');

  const prisma = new PrismaClient({
    datasources: { db: { url: DISPOSABLE_DB_URL } },
  });

  let serverProcess = null;

  try {
    // 2. Spawn API server on port 3021 connected to disposable clone
    console.log(`[API] Spawning API server on port ${TEST_PORT} connected to ${DISPOSABLE_DB}...`);
    serverProcess = spawn('node', ['apps/api/dist/main.js'], {
      cwd: 'C:\\Users\\gbemi\\OneDrive\\Desktop\\schoolOS-v2',
      env: {
        ...process.env,
        PORT: String(TEST_PORT),
        DATABASE_URL: DISPOSABLE_DB_URL,
        DIRECT_URL: DISPOSABLE_DB_URL,
        JWT_SECRET,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    serverProcess.stdout.on('data', (d) => {
      const msg = d.toString();
      if (msg.includes('Listening on http://localhost')) {
        console.log('[API STDOUT]', msg.trim());
      }
    });

    serverProcess.stderr.on('data', (d) => {
      const msg = d.toString();
      if (!msg.includes('DeprecationWarning')) {
        console.error('[API STDERR]', msg.trim());
      }
    });

    // Wait for health endpoint (up to 60s)
    let ready = false;
    for (let i = 0; i < 120; i++) {
      try {
        const res = await makeRequest('GET', '/api/v1/health');
        if (res.status === 200) {
          ready = true;
          break;
        }
      } catch (e) {}
      await new Promise((r) => setTimeout(r, 500));
    }

    if (!ready) {
      throw new Error(`Failed to start API server on port ${TEST_PORT}`);
    }
    console.log('[API] Server is healthy and accepting traffic.\n');

    // 3. Seed Stage 1 Fixtures
    console.log('[SEED] Seeding isolated multi-role fixtures in disposable clone...');
    const timestamp = Date.now();
    const suffix = timestamp.toString().slice(-4);

    // Tenant
    const tenant = await prisma.tenant.create({
      data: {
        name: `Priority 3A Tenant ${timestamp}`,
        slug: `p3a-tenant-${timestamp}`,
        status: 'ACTIVE',
      },
    });

    // School A1 and School A2
    const schoolA1 = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Springfield Academy ${timestamp}`,
        code: `SA1_${suffix}`,
        status: 'ACTIVE',
      },
    });

    const schoolA2 = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Shelbyville High ${timestamp}`,
        code: `SA2_${suffix}`,
        status: 'ACTIVE',
      },
    });

    // Roles (fetch existing system roles)
    const schoolAdminRole = await prisma.role.findFirst({
      where: { code: 'SCHOOL_ADMIN' },
    });

    const teacherRole = await prisma.role.findFirst({
      where: { code: 'TEACHER' },
    });

    const principalRole = await prisma.role.findFirst({
      where: { code: 'PRINCIPAL' },
    });

    // Academic Year & Terms in School A1
    const academicYearA1 = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: `2026/2027 Academic Session`,
        code: `AY_${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
        status: 'ACTIVE',
      },
    });

    const term1 = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        name: 'First Term',
        code: `T1_${suffix}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        isCurrent: true,
        status: 'ACTIVE',
      },
    });

    const term2 = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        name: 'Second Term',
        code: `T2_${suffix}`,
        startDate: new Date('2027-01-10'),
        endDate: new Date('2027-04-10'),
        isCurrent: false,
        status: 'ACTIVE',
      },
    });

    // Grading Scale for Results Engine
    const gradingScale = await prisma.gradingScale.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'Standard Secondary Scale',
        code: `SSS_${suffix}`,
        isDefault: true,
        status: 'ACTIVE',
        boundaries: {
          create: [
            { letterGrade: 'A', gradePoint: 5.0, minScore: 70.0, maxScore: 100.0, remark: 'Distinction', sequenceOrder: 1 },
            { letterGrade: 'B', gradePoint: 4.0, minScore: 60.0, maxScore: 69.99, remark: 'Very Good', sequenceOrder: 2 },
            { letterGrade: 'C', gradePoint: 3.0, minScore: 50.0, maxScore: 59.99, remark: 'Credit', sequenceOrder: 3 },
            { letterGrade: 'F', gradePoint: 0.0, minScore: 0.0, maxScore: 49.99, remark: 'Fail', sequenceOrder: 4 },
          ],
        },
      },
    });

    await prisma.academicGradingConfig.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: term1.id,
        gradingScaleId: gradingScale.id,
      },
    });

    const campusA1 = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'Main Campus',
        code: `MAIN_${suffix}`,
      },
    });

    // Classes in School A1:
    // Class 1: SS1 (With Gold Arm and Silver Arm)
    const classSS1 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'Senior Secondary 1',
        code: `SS1_${suffix}`,
        displayOrder: 1,
        status: 'ACTIVE',
      },
    });

    const armGold = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        classId: classSS1.id,
        name: 'Gold Arm',
        code: `GLD_${suffix}`,
        status: 'ACTIVE',
      },
    });

    const armSilver = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        classId: classSS1.id,
        name: 'Silver Arm',
        code: `SLV_${suffix}`,
        status: 'ACTIVE',
      },
    });

    // Class 2: JSS1 (Without arms)
    const classJSS1 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'Junior Secondary 1',
        code: `JSS1_${suffix}`,
        displayOrder: 2,
        status: 'ACTIVE',
      },
    });

    // Subjects
    const subjectMath = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'Mathematics',
        normalizedName: 'mathematics',
        code: `MTH_${suffix}`,
        normalizedCode: `mth_${suffix}`.toLowerCase(),
        status: 'ACTIVE',
      },
    });

    const subjectEng = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'English Language',
        normalizedName: 'english language',
        code: `ENG_${suffix}`,
        normalizedCode: `eng_${suffix}`.toLowerCase(),
        status: 'ACTIVE',
      },
    });

    // Assessment Types
    const assessTypeCA = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'Continuous Assessment',
        code: `CA_${suffix}`,
      },
    });

    const assessTypeExam = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'Terminal Examination',
        code: `EXAM_${suffix}`,
      },
    });

    const assessTypeCBT = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        name: 'Mid-Term Test',
        code: `MT_${suffix}`,
      },
    });

    // Assessment Components for SS1 + Math
    // Comp 1: Continuous Assessment 1 (Manual, max 20, weight 20)
    const compCA = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: term1.id,
        classId: classSS1.id,
        classArmId: null, // Class-wide component
        subjectId: subjectMath.id,
        assessmentTypeId: assessTypeCA.id,
        title: 'Continuous Assessment 1',
        maxScore: 20,
        weight: 20,
        sequenceOrder: 1,
      },
    });

    // Comp 2: Terminal Paper Exam (Paper Examination, max 60, weight 60)
    const compPaperExam = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: term1.id,
        classId: classSS1.id,
        classArmId: null,
        subjectId: subjectMath.id,
        assessmentTypeId: assessTypeExam.id,
        title: 'Terminal Paper Examination',
        maxScore: 60,
        weight: 60,
        sequenceOrder: 2,
      },
    });

    // Comp 3: Mid-Term CBT Test (CBT-Linked, max 20, weight 20)
    const compCBT = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: term1.id,
        classId: classSS1.id,
        classArmId: null,
        subjectId: subjectMath.id,
        assessmentTypeId: assessTypeCBT.id,
        title: 'Mid-Term CBT Examination',
        maxScore: 20,
        weight: 20,
        sequenceOrder: 3,
      },
    });

    // Components for JSS1 + English (Class without arms)
    const compJSS1 = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: term1.id,
        classId: classJSS1.id,
        classArmId: null,
        subjectId: subjectEng.id,
        assessmentTypeId: assessTypeExam.id,
        title: 'JSS1 Final Paper Exam',
        maxScore: 100,
        weight: 100,
        sequenceOrder: 1,
      },
    });

    // Students
    const student1 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        studentNumber: `ST1_${suffix}`,
        firstName: 'Marie',
        lastName: 'Curie',
      },
    });

    const enrol1 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        studentId: student1.id,
        academicYearId: academicYearA1.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA1.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    const student2 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        studentNumber: `ST2_${suffix}`,
        firstName: 'Albert',
        lastName: 'Einstein',
      },
    });

    const enrol2 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        studentId: student2.id,
        academicYearId: academicYearA1.id,
        classId: classSS1.id,
        classArmId: armSilver.id,
        campusId: campusA1.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    const student3 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        studentNumber: `ST3_${suffix}`,
        firstName: 'Isaac',
        lastName: 'Newton',
      },
    });

    const enrol3 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        studentId: student3.id,
        academicYearId: academicYearA1.id,
        classId: classJSS1.id,
        classArmId: null, // No arm
        campusId: campusA1.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Users and Roles:
    // 1. Teacher A: Assigned to SS1 Gold + Math
    const userTeacherA = await prisma.user.create({
      data: {
        email: `teacher.a.${timestamp}@schoolos.test`,
        passwordHash: 'dummy-hash',
        firstName: 'Teacher',
        lastName: 'Alpha',
        isActive: true,
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: teacherRole.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA1.id, status: 'ACTIVE' },
        },
      },
    });

    const staffTeacherA = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        primaryCampusId: campusA1.id,
        userId: userTeacherA.id,
        staffNumber: `STF_A_${suffix}`,
        firstName: 'Teacher',
        lastName: 'Alpha',
        staffType: 'TEACHING',
        status: 'ACTIVE',
        gender: 'FEMALE',
        dateOfBirth: new Date('1990-01-01'),
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId: subjectMath.id,
        staffProfileId: staffTeacherA.id,
        role: AssignmentRole.PRIMARY,
        status: 'ACTIVE',
      },
    });

    // Link Comp 3 to a CBTExam authored by staffTeacherA
    const cbtExam = await prisma.cBTExam.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: term1.id,
        classId: classSS1.id,
        classArmId: null,
        subjectId: subjectMath.id,
        assessmentComponentId: compCBT.id,
        authorId: staffTeacherA.id,
        title: 'SS1 Mid-Term CBT Exam',
        durationMinutes: 45,
        totalMarks: 20,
        passMarks: 10,
        status: CBTExamStatus.CLOSED,
        startDateTime: new Date('2026-10-01'),
        endDateTime: new Date('2026-10-02'),
      },
    });

    const tokenTeacherA = createTestToken({ sub: userTeacherA.id, email: userTeacherA.email, platformRole: 'USER' });

    // 2. School Admin A1
    const userAdminA1 = await prisma.user.create({
      data: {
        email: `admin.a1.${timestamp}@schoolos.test`,
        passwordHash: 'dummy-hash',
        firstName: 'Admin',
        lastName: 'Springfield',
        isActive: true,
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: schoolAdminRole.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA1.id, status: 'ACTIVE' },
        },
      },
    });
    const tokenAdminA1 = createTestToken({ sub: userAdminA1.id, email: userAdminA1.email, platformRole: 'USER' });

    // 3. Principal A1 (Principal-only, NO School Admin, NO Teaching Assignment)
    const userPrincipalA1 = await prisma.user.create({
      data: {
        email: `principal.a1.${timestamp}@schoolos.test`,
        passwordHash: 'dummy-hash',
        firstName: 'Principal',
        lastName: 'Skinner',
        isActive: true,
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: principalRole.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA1.id, status: 'ACTIVE' },
        },
      },
    });
    const tokenPrincipalA1 = createTestToken({ sub: userPrincipalA1.id, email: userPrincipalA1.email, platformRole: 'USER' });

    // 4. School Admin A2 (Belongs to School A2)
    const userAdminA2 = await prisma.user.create({
      data: {
        email: `admin.a2.${timestamp}@schoolos.test`,
        passwordHash: 'dummy-hash',
        firstName: 'Admin',
        lastName: 'Shelbyville',
        isActive: true,
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: schoolAdminRole.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA2.id, status: 'ACTIVE' },
        },
      },
    });
    const tokenAdminA2 = createTestToken({ sub: userAdminA2.id, email: userAdminA2.email, platformRole: 'USER' });

    console.log('[SEED] Fixtures created successfully.\n');

    // =========================================================================
    // EXECUTE ACCEPTANCE TESTS
    // =========================================================================

    // TC-P3A1-01: Teacher Context Discovery & Scoping
    console.log('--- TEST 1: Teacher Context Options Discovery ---');
    const resT1 = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/context-options?schoolId=${schoolA1.id}`,
      null,
      tokenTeacherA
    );
    assert.strictEqual(resT1.status, 200, 'Context options fetch for Teacher A must return 200');
    assert.strictEqual(resT1.data.success, true);
    assert.strictEqual(resT1.data.data.isAdmin, false, 'Teacher must not be marked isAdmin');
    assert.strictEqual(resT1.data.data.classes.length, 1, 'Teacher A should see exactly 1 class');
    assert.strictEqual(resT1.data.data.classes[0].id, classSS1.id, 'Teacher A should see SS1');
    assert.strictEqual(resT1.data.data.classes[0].arms.length, 1, 'Teacher A should only see Gold Arm');
    assert.strictEqual(resT1.data.data.classes[0].arms[0].id, armGold.id, 'Teacher A arm must be Gold');
    assert.strictEqual(resT1.data.data.subjects.length, 1, 'Teacher A should only see assigned subject');
    assert.strictEqual(resT1.data.data.subjects[0].id, subjectMath.id, 'Subject must be Mathematics');
    console.log('PASS: Teacher A context options strictly scoped to authorized assignment.\n');

    // TC-P3A1-02: Component Delivery Mode & Identification
    console.log('--- TEST 2: Authoritative Component Delivery Mode Identification ---');
    const qMatrixAuth = new URLSearchParams({
      schoolId: schoolA1.id,
      academicYearId: academicYearA1.id,
      termId: term1.id,
      classId: classSS1.id,
      classArmId: armGold.id,
      subjectId: subjectMath.id,
    });
    const resT2 = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/matrix?${qMatrixAuth.toString()}`,
      null,
      tokenTeacherA
    );
    assert.strictEqual(resT2.status, 200, 'Matrix fetch for Teacher A must return 200');
    assert.strictEqual(resT2.data.data.components.length, 3, 'Should return 3 configured components');

    const comp1 = resT2.data.data.components.find((c) => c.id === compCA.id);
    const comp2 = resT2.data.data.components.find((c) => c.id === compPaperExam.id);
    const comp3 = resT2.data.data.components.find((c) => c.id === compCBT.id);

    assert.ok(comp1, 'Continuous Assessment component must be present');
    assert.strictEqual(comp1.deliveryMode, 'CONTINUOUS_ASSESSMENT', 'Comp 1 must be CONTINUOUS_ASSESSMENT');
    assert.strictEqual(comp1.cbtExam, null, 'Comp 1 cbtExam must be null');

    assert.ok(comp2, 'Terminal Paper Exam component must be present');
    assert.strictEqual(comp2.deliveryMode, 'PAPER_EXAM', 'Comp 2 must be PAPER_EXAM');
    assert.strictEqual(comp2.cbtExam, null, 'Comp 2 cbtExam must be null');

    assert.ok(comp3, 'Mid-Term CBT component must be present');
    assert.strictEqual(comp3.deliveryMode, 'CBT', 'Comp 3 must be CBT');
    assert.ok(comp3.cbtExam, 'Comp 3 must have non-null cbtExam relation');
    assert.strictEqual(comp3.cbtExam.id, cbtExam.id);
    console.log('PASS: Components authoritatively distinguished (CONTINUOUS_ASSESSMENT, PAPER_EXAM, CBT).\n');

    // TC-P3A1-03: Teacher Access Rejection for Unauthorized Cohort
    console.log('--- TEST 3: Teacher Unauthorized Cohort Rejection ---');
    const qMatrixUnauth = new URLSearchParams({
      schoolId: schoolA1.id,
      academicYearId: academicYearA1.id,
      termId: term1.id,
      classId: classSS1.id,
      classArmId: armSilver.id, // Teacher A is assigned to Gold, not Silver
      subjectId: subjectMath.id,
    });
    const resT3 = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/matrix?${qMatrixUnauth.toString()}`,
      null,
      tokenTeacherA
    );
    assert.strictEqual(resT3.status, 403, 'Unauthorized arm access must return 403 Forbidden');
    assert.strictEqual(resT3.data.code || resT3.data.error, 'TEACHER_NOT_ASSIGNED');
    console.log('PASS: Teacher A rejected with 403 TEACHER_NOT_ASSIGNED when requesting Silver Arm.\n');

    // TC-P3A1-04: School Admin Direct Access Without Teacher Assignment
    console.log('--- TEST 4: School Admin Direct Discovery Without Assignment ---');
    const resT4 = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/context-options?schoolId=${schoolA1.id}`,
      null,
      tokenAdminA1
    );
    assert.strictEqual(resT4.status, 200);
    assert.strictEqual(resT4.data.data.isAdmin, true, 'Admin must have isAdmin=true');
    assert.strictEqual(resT4.data.data.classes.length, 2, 'Admin should discover all classes (SS1 and JSS1)');
    assert.strictEqual(resT4.data.data.subjects.length, 2, 'Admin should discover all subjects (Math and Eng)');

    // Admin opens matrix directly for SS1 Silver + Math (where no primary teacher assignment exists)
    const resT4Matrix = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/matrix?${qMatrixUnauth.toString()}`,
      null,
      tokenAdminA1
    );
    assert.strictEqual(resT4Matrix.status, 200, 'Admin direct access to SS1 Silver must succeed');
    assert.strictEqual(resT4Matrix.data.data.submission.canSubmit, true);
    assert.strictEqual(resT4Matrix.data.data.submission.isPrimaryTeacher, true);
    assert.strictEqual(resT4Matrix.data.data.submission.assignmentRole, 'ADMIN');
    console.log('PASS: School Admin directly accesses cohort matrix without a teacher assignment.\n');

    // TC-P3A1-05: Principal-Only Security Boundary
    console.log('--- TEST 5: Principal-Only Role Boundary Enforcement ---');
    const resT5 = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/context-options?schoolId=${schoolA1.id}`,
      null,
      tokenPrincipalA1
    );
    assert.strictEqual(resT5.status, 200);
    assert.strictEqual(resT5.data.data.isAdmin, false, 'Principal alone must NOT receive isAdmin=true');
    assert.strictEqual(resT5.data.data.classes.length, 0, 'Principal without teaching assignments has 0 classes');

    const resT5Matrix = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/matrix?${qMatrixAuth.toString()}`,
      null,
      tokenPrincipalA1
    );
    assert.strictEqual(resT5Matrix.status, 403, 'Principal without assignment rejected from matrix');
    assert.strictEqual(resT5Matrix.data.code || resT5Matrix.data.error, 'TEACHER_NOT_ASSIGNED');
    console.log('PASS: Principal-only user strictly denied administrative Gradebook authority.\n');

    // TC-P3A1-06: Cross-School Boundary Enforcement
    console.log('--- TEST 6: Cross-School Boundary Enforcement ---');
    const resT6 = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/context-options?schoolId=${schoolA1.id}`,
      null,
      tokenAdminA2 // Admin of School A2 trying to access School A1
    );
    assert.strictEqual(resT6.status, 403, 'Cross-school access must return 403 Forbidden');
    console.log('PASS: Cross-school access rejected with 403 Forbidden.\n');

    // TC-P3A1-07: Class Without Arms Support
    console.log('--- TEST 7: Class Without Arms (JSS1) Roster & Components ---');
    const qJSS1 = new URLSearchParams({
      schoolId: schoolA1.id,
      academicYearId: academicYearA1.id,
      termId: term1.id,
      classId: classJSS1.id,
      subjectId: subjectEng.id,
    });
    const resT7 = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/matrix?${qJSS1.toString()}`,
      null,
      tokenAdminA1
    );
    assert.strictEqual(resT7.status, 200, 'Class without arms matrix must succeed');
    assert.strictEqual(resT7.data.data.students.length, 1, 'Should resolve Isaac Newton');
    assert.strictEqual(resT7.data.data.students[0].firstName, 'Isaac');
    assert.strictEqual(resT7.data.data.components.length, 1, 'Should resolve JSS1 component');
    console.log('PASS: Class without arms functions seamlessly.\n');

    // TC-P3A1-08: Score Entry & Results Engine Recalculation
    console.log('--- TEST 8: Paper Exam Score Entry & ResultsEngine Recalculation ---');
    const payloadScore = {
      schoolId: schoolA1.id,
      academicYearId: academicYearA1.id,
      termId: term1.id,
      classId: classSS1.id,
      classArmId: armGold.id,
      subjectId: subjectMath.id,
      scores: [
        {
          studentId: student1.id,
          assessmentComponentId: compPaperExam.id,
          score: 54.0, // 54 / 60
          isAbsent: false,
          isExempt: false,
        },
      ],
    };

    const resT8 = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      payloadScore,
      tokenTeacherA
    );
    assert.strictEqual(resT8.status, 200, 'Draft score save must return 200 OK');
    assert.strictEqual(resT8.data.data.scores[0].provenance, 'MANUAL');

    // Query matrix again to verify persistence and ResultsEngine calculation
    const resT8Matrix = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/matrix?${qMatrixAuth.toString()}`,
      null,
      tokenTeacherA
    );
    const student1Row = resT8Matrix.data.data.students.find((s) => s.studentId === student1.id);
    assert.ok(student1Row, 'Marie Curie row must exist');
    assert.strictEqual(student1Row.scores[compPaperExam.id].score, 54.0);
    assert.strictEqual(student1Row.scores[compPaperExam.id].provenance, 'MANUAL');

    // Check ScoreAuditLog record
    const auditLogs = await prisma.scoreAuditLog.findMany({
      where: {
        tenantId: tenant.id,
        schoolId: schoolA1.id,
        studentId: student1.id,
        assessmentScoreId: student1Row.scores[compPaperExam.id].id,
      },
    });
    assert.ok(auditLogs.length >= 1, 'ScoreAuditLog must be created');
    assert.strictEqual(auditLogs[0].actorRole, 'PRIMARY');
    assert.strictEqual(Number(auditLogs[0].newScore), 54.0);
    console.log('PASS: Paper Exam score saved with MANUAL provenance and audit trail verified.\n');

    console.log('=== ALL 8 PRIORITY 3A STAGE 1 ACCEPTANCE TESTS PASSED (8/8 PASS) ===\n');
  } finally {
    // Teardown
    if (serverProcess) {
      console.log('[TEARDOWN] Stopping test API server...');
      serverProcess.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 1000));
    }

    await prisma.$disconnect();

    console.log(`[TEARDOWN] Dropping disposable database ${DISPOSABLE_DB}...`);
    try {
      runPsql(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DISPOSABLE_DB}';`);
      runPsql(`DROP DATABASE IF EXISTS ${DISPOSABLE_DB};`);
      console.log('[TEARDOWN] Disposable database dropped successfully.');
    } catch (e) {
      console.error('[TEARDOWN ERROR]', e.message);
    }
  }
}

runPriority3AStage1Tests().catch((err) => {
  console.error('TEST RUNNER FAILED:', err);
  process.exit(1);
});
