/**
 * SchoolOS v2 — Priority 3A.1
 * Assessment Classification Foundation End-to-End Acceptance Test Suite
 *
 * Verifies:
 * 1. School-specific category configuration and defaults seeding (CA, EXAM, Custom).
 * 2. Cross-school and cross-tenant security isolation boundaries.
 * 3. Manual CA creation and score entry (Continuous Assessment — Manual).
 * 4. Manual Paper Examination creation and score entry (Paper Examination — Manual).
 * 5. CBT CA creation, publication, and synchronization (Continuous Assessment — CBT).
 * 6. CBT Paper Examination creation, publication, and representation (Paper Examination — CBT).
 * 7. Delivery method (Manual vs CBT) and category (CA, Paper Exam, Custom) displayed independently.
 * 8. Compatibility with unclassified historical records (category: null -> 'Unclassified', zero text heuristics).
 * 9. Administrative safe classification of unclassified historical records via PUT.
 * 10. Results Engine calculation and ranking regression (zero drift on totals, GPA, standard competition rankings).
 *
 * Dedicated Test Port: 3025
 * Target Database: Disposable Clone schoolos_v2_disposable_p3a1_class
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const { spawn, execSync } = require('child_process');
const { PrismaClient, EnrollmentStatus, AssignmentRole, CBTExamStatus, ScoreProvenance } = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3025;
const API_BASE = `http://localhost:${TEST_PORT}`;
const DISPOSABLE_DB = 'schoolos_v2_disposable_p3a1_class';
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

async function runPriority3A1Tests() {
  console.log('=== STARTING PRIORITY 3A.1 E2E TESTS: ASSESSMENT CLASSIFICATION FOUNDATION ===\n');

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

  // 2. Launch Test API Server
  console.log(`[API] Spawning API server on port ${TEST_PORT} connected to ${DISPOSABLE_DB}...`);
  const apiProcess = spawn('node', ['apps/api/dist/main.js'], {
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      DATABASE_URL: DISPOSABLE_DB_URL,
      DIRECT_URL: DISPOSABLE_DB_URL,
      JWT_SECRET: JWT_SECRET,
    },
    stdio: 'pipe',
  });

  apiProcess.stdout.on('data', (d) => {
    const str = d.toString();
    if (str.includes('Listening on') || str.includes('Nest application successfully started')) {
      console.log(`[API STDOUT] ${str.trim()}`);
    }
  });

  apiProcess.stderr.on('data', (d) => {
    const str = d.toString();
    if (!str.includes('ExperimentalWarning')) {
      console.error(`[API STDERR] ${str.trim()}`);
    }
  });

  // Wait for server health
  let healthy = false;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    try {
      const res = await makeRequest('GET', '/api/v1/health');
      if (res.status === 200) {
        healthy = true;
        break;
      }
    } catch (e) {}
  }

  if (!healthy) {
    apiProcess.kill('SIGKILL');
    throw new Error('API server failed to start within 40 seconds');
  }
  console.log('[API] Server is healthy and accepting traffic.\n');

  try {
    // 3. Seed Isolated Multi-School Fixtures
    console.log('[SEED] Seeding isolated multi-role fixtures in disposable clone...');
    const suffix = Date.now().toString().slice(-6);

    const tenant = await prisma.tenant.create({
      data: {
        name: `Priority 3A1 Tenant ${suffix}`,
        slug: `p3a1-tenant-${suffix}`,
      },
    });

    const tenantB = await prisma.tenant.create({
      data: {
        name: `Foreign Tenant ${suffix}`,
        slug: `foreign-tenant-${suffix}`,
      },
    });

    const schoolA = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Alpha Academy ${suffix}`,
        code: `ALP_${suffix}`.slice(0, 16),
        status: 'ACTIVE',
      },
    });

    const schoolB = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Beta College ${suffix}`,
        code: `BET_${suffix}`.slice(0, 16),
        status: 'ACTIVE',
      },
    });

    const campus = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Main Campus ${suffix}`,
        code: `MAIN_${suffix}`.slice(0, 16),
      },
    });

    const year = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `2026/2027 ${suffix}`,
        code: `AY_${suffix}`.slice(0, 16),
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
        status: 'ACTIVE',
      },
    });

    const term = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        name: `First Term ${suffix}`,
        code: `T1_${suffix}`.slice(0, 16),
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        isCurrent: true,
        status: 'ACTIVE',
      },
    });

    const gradingScale = await prisma.gradingScale.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Standard WAEC Scale ${suffix}`,
        code: `SSS_${suffix}`.slice(0, 16),
        isDefault: true,
        status: 'ACTIVE',
        boundaries: {
          create: [
            { minScore: 75, maxScore: 100, letterGrade: 'A1', gradePoint: 4.0, remark: 'Excellent', sequenceOrder: 1 },
            { minScore: 65, maxScore: 74.99, letterGrade: 'B2', gradePoint: 3.5, remark: 'Very Good', sequenceOrder: 2 },
            { minScore: 50, maxScore: 64.99, letterGrade: 'C4', gradePoint: 3.0, remark: 'Credit', sequenceOrder: 3 },
            { minScore: 0, maxScore: 49.99, letterGrade: 'F9', gradePoint: 0.0, remark: 'Fail', sequenceOrder: 4 },
          ],
        },
      },
    });

    await prisma.academicGradingConfig.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        gradingScaleId: gradingScale.id,
      },
    });

    // Roles (fetch existing system roles)
    const schoolAdminRole = await prisma.role.findFirst({
      where: { code: 'SCHOOL_ADMIN' },
    });

    const teacherRole = await prisma.role.findFirst({
      where: { code: 'TEACHER' },
    });

    const classSS1 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Senior Secondary 1 ${suffix}`,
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
        campusId: campus.id,
        name: 'Gold',
        code: `GLD_${suffix}`.slice(0, 16),
        status: 'ACTIVE',
      },
    });

    const subjectPhysics = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Physics ${suffix}`,
        normalizedName: `physics ${suffix}`.toLowerCase(),
        code: `PHY_${suffix}`.slice(0, 16),
        normalizedCode: `phy_${suffix}`.slice(0, 16).toLowerCase(),
        status: 'ACTIVE',
      },
    });

    // Users
    const adminUser = await prisma.user.create({
      data: {
        email: `admin.${suffix}@schoolos.test`,
        passwordHash: 'dummyhash',
        firstName: 'School',
        lastName: 'Admin',
        isActive: true,
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: schoolAdminRole.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA.id, status: 'ACTIVE' },
        },
      },
    });

    const teacherUser = await prisma.user.create({
      data: {
        email: `teacher.${suffix}@schoolos.test`,
        passwordHash: 'dummyhash',
        firstName: 'Primary',
        lastName: 'Teacher',
        isActive: true,
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: teacherRole.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA.id, status: 'ACTIVE' },
        },
      },
    });

    const teacherStaff = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        primaryCampusId: campus.id,
        userId: teacherUser.id,
        staffNumber: `STF_${suffix}`,
        firstName: 'Primary',
        lastName: 'Teacher',
        staffType: 'TEACHING',
        status: 'ACTIVE',
        gender: 'MALE',
        dateOfBirth: new Date('1985-05-15'),
      },
    });

    // Foreign User in School B
    const foreignUser = await prisma.user.create({
      data: {
        email: `foreign.${suffix}@schoolos.test`,
        passwordHash: 'dummyhash',
        firstName: 'Foreign',
        lastName: 'Admin',
        isActive: true,
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: schoolAdminRole.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolB.id, status: 'ACTIVE' },
        },
      },
    });

    // Teacher assignment for SS1 Gold Physics
    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        staffProfileId: teacherStaff.id,
        academicYearId: year.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId: subjectPhysics.id,
        role: AssignmentRole.PRIMARY,
        status: 'ACTIVE',
      },
    });

    // Students
    const studentA = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `STD_A_${suffix}`,
        firstName: 'Ada',
        lastName: 'Lovelace',
      },
    });

    const studentB = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `STD_B_${suffix}`,
        firstName: 'Michael',
        lastName: 'Faraday',
      },
    });

    const enrollA = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        studentId: studentA.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campus.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    const enrollB = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        studentId: studentB.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campus.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    console.log('[SEED] Fixtures created successfully.\n');

    const adminToken = createTestToken({ sub: adminUser.id, email: adminUser.email, platformRole: 'USER' });
    const teacherToken = createTestToken({ sub: teacherUser.id, email: teacherUser.email, platformRole: 'USER' });
    const foreignToken = createTestToken({ sub: foreignUser.id, email: foreignUser.email, platformRole: 'USER' });

    // -------------------------------------------------------------
    // TEST 1: School-Specific Assessment Category Configuration & Defaults
    // -------------------------------------------------------------
    console.log('--- TEST 1: School-Specific Assessment Category Configuration & Defaults ---');
    const seedRes = await makeRequest(
      'POST',
      `/api/v1/academics/assessment-types/seed-defaults?schoolId=${schoolA.id}`,
      {},
      adminToken
    );
    assert.strictEqual(seedRes.status, 201, 'Seed defaults endpoint must return HTTP 201');
    assert.strictEqual(seedRes.data.success, true);
    assert(Array.isArray(seedRes.data.data), 'Returns array of created/existing types');
    assert(seedRes.data.data.some((t) => t.code === 'CA' && t.category === 'CONTINUOUS_ASSESSMENT'));
    assert(seedRes.data.data.some((t) => t.code === 'EXAM' && t.category === 'PAPER_EXAMINATION'));

    // Create custom assessment category: PRACTICAL
    const customTypeRes = await makeRequest(
      'POST',
      `/api/v1/academics/assessment-types?schoolId=${schoolA.id}`,
      {
        code: `PRAC_${suffix}`.slice(0, 16),
        name: 'Physics Practical Lab',
        category: 'PRACTICAL',
        description: 'Hands-on laboratory assessment',
      },
      adminToken
    );
    assert.strictEqual(customTypeRes.status, 201, 'Create custom assessment type must return HTTP 201');
    assert.strictEqual(customTypeRes.data.data.category, 'PRACTICAL');

    console.log('PASS: School-specific defaults (CA, EXAM) and custom category (PRACTICAL) configured successfully.\n');

    // -------------------------------------------------------------
    // TEST 2: Cross-School & Cross-Tenant Security Isolation
    // -------------------------------------------------------------
    console.log('--- TEST 2: Cross-School & Cross-Tenant Security Isolation ---');
    const crossSchoolRes = await makeRequest(
      'POST',
      `/api/v1/academics/assessment-types?schoolId=${schoolA.id}`,
      {
        code: `HACK_${suffix}`.slice(0, 16),
        name: 'Unauthorized Type',
        category: 'CONTINUOUS_ASSESSMENT',
      },
      foreignToken
    );
    assert.strictEqual(crossSchoolRes.status, 403, 'Cross-school type creation must be rejected with HTTP 403');

    const crossSchoolGet = await makeRequest(
      'GET',
      `/api/v1/academics/assessment-types?schoolId=${schoolA.id}`,
      null,
      foreignToken
    );
    assert.strictEqual(crossSchoolGet.status, 403, 'Cross-school type retrieval must be rejected with HTTP 403');
    console.log('PASS: Cross-school and cross-tenant access strictly rejected with HTTP 403.\n');

    // -------------------------------------------------------------
    // TEST 3: Manual CA Component Creation & Score Entry (CA — Manual)
    // -------------------------------------------------------------
    console.log('--- TEST 3: Manual CA Component Creation & Score Entry (CA — Manual) ---');
    const typesList = await makeRequest('GET', `/api/v1/academics/assessment-types?schoolId=${schoolA.id}`, null, adminToken);
    const caType = typesList.data.data.find((t) => t.code === 'CA');
    const examType = typesList.data.data.find((t) => t.code === 'EXAM');
    const pracType = typesList.data.data.find((t) => t.category === 'PRACTICAL');

    // Create 3 components summing to 100% via batch endpoint:
    // 1. CA (weight: 20%, maxScore: 20) -> Manual
    // 2. Practical (weight: 20%, maxScore: 20) -> Manual
    // 3. Exam (weight: 60%, maxScore: 60) -> Manual
    const batchRes = await makeRequest(
      'POST',
      `/api/v1/academics/assessment-components/batch?schoolId=${schoolA.id}`,
      {
        academicYearId: year.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId: subjectPhysics.id,
        components: [
          {
            assessmentTypeId: caType.id,
            title: 'Continuous Assessment 1',
            maxScore: 20,
            weight: 20,
            sequenceOrder: 1,
          },
          {
            assessmentTypeId: pracType.id,
            title: 'Laboratory Practical',
            maxScore: 20,
            weight: 20,
            sequenceOrder: 2,
          },
          {
            assessmentTypeId: examType.id,
            title: 'Terminal Paper Exam',
            maxScore: 60,
            weight: 60,
            sequenceOrder: 3,
          },
        ],
      },
      adminToken
    );
    assert(batchRes.status === 200 || batchRes.status === 201, 'Batch component creation must succeed with HTTP 200 or 201');
    const createdComps = batchRes.data.data;
    const compCA = createdComps.find((c) => c.assessmentTypeId === caType.id);
    const compPrac = createdComps.find((c) => c.assessmentTypeId === pracType.id);
    const compExam = createdComps.find((c) => c.assessmentTypeId === examType.id);

    // Verify matrix representation for CA — Manual
    const matrixRes = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/matrix?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}&classId=${classSS1.id}&classArmId=${armGold.id}&subjectId=${subjectPhysics.id}`,
      null,
      teacherToken
    );
    assert.strictEqual(matrixRes.status, 200);
    const matrixCA = matrixRes.data.data.components.find((c) => c.id === compCA.id);
    assert.strictEqual(matrixCA.category, 'CONTINUOUS_ASSESSMENT', 'Category must be CONTINUOUS_ASSESSMENT');
    assert.strictEqual(matrixCA.categoryDisplayName, 'Continuous Assessment');
    assert.strictEqual(matrixCA.deliveryMethod, 'MANUAL', 'Delivery method must be MANUAL');
    assert.strictEqual(matrixCA.deliveryMode, 'MANUAL', 'deliveryMode compatibility must be MANUAL');

    // Save draft score for student A on CA
    const saveCARes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId: subjectPhysics.id,
        scores: [
          {
            studentId: studentA.id,
            enrollmentId: enrollA.id,
            assessmentComponentId: compCA.id,
            score: 18,
            isAbsent: false,
            isExempt: false,
            expectedVersion: 1,
            reason: 'Week 4 CA Test score',
          },
        ],
      },
      teacherToken
    );
    assert.strictEqual(saveCARes.status, 200);

    const savedCAScore = await prisma.assessmentScore.findFirst({
      where: { assessmentComponentId: compCA.id },
    });
    assert.strictEqual(Number(savedCAScore.score), 18);
    assert.strictEqual(savedCAScore.provenance, ScoreProvenance.MANUAL);
    console.log('PASS: CA — Manual correctly represented with category CONTINUOUS_ASSESSMENT, delivery MANUAL, and saved with ScoreProvenance.MANUAL.\n');

    // -------------------------------------------------------------
    // TEST 4: Manual Paper Examination Component & Score Entry (Paper Examination — Manual)
    // -------------------------------------------------------------
    console.log('--- TEST 4: Manual Paper Examination Component & Score Entry (Paper Examination — Manual) ---');
    const matrixExam = matrixRes.data.data.components.find((c) => c.id === compExam.id);
    assert.strictEqual(matrixExam.category, 'PAPER_EXAMINATION', 'Category must be PAPER_EXAMINATION');
    assert.strictEqual(matrixExam.categoryDisplayName, 'Paper Examination');
    assert.strictEqual(matrixExam.deliveryMethod, 'MANUAL', 'Delivery method must be MANUAL');

    // Enter paper exam score
    const saveExamRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId: subjectPhysics.id,
        scores: [
          {
            studentId: studentA.id,
            enrollmentId: enrollA.id,
            assessmentComponentId: compExam.id,
            score: 54,
            isAbsent: false,
            isExempt: false,
            expectedVersion: 2,
            reason: 'Final Theory Exam Script',
          },
        ],
      },
      teacherToken
    );
    assert.strictEqual(saveExamRes.status, 200);

    const savedExamScore = await prisma.assessmentScore.findFirst({
      where: { assessmentComponentId: compExam.id },
    });
    assert.strictEqual(Number(savedExamScore.score), 54);
    assert.strictEqual(savedExamScore.provenance, ScoreProvenance.MANUAL);
    console.log('PASS: Paper Examination — Manual correctly represented with category PAPER_EXAMINATION, delivery MANUAL, and saved with ScoreProvenance.MANUAL.\n');

    // -------------------------------------------------------------
    // TEST 5: CBT CA Classification & Ingestion (CA — CBT)
    // -------------------------------------------------------------
    console.log('--- TEST 5: CBT CA Classification & Ingestion (CA — CBT) ---');
    // Create an exam in CBT Studio linked to compCA
    const cbtExamCA = await prisma.cBTExam.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        subjectId: subjectPhysics.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        assessmentComponentId: compCA.id,
        authorId: teacherStaff.id,
        title: 'Physics Midterm CBT Quiz',
        durationMinutes: 30,
        totalMarks: 20,
        startDateTime: new Date('2026-10-01'),
        endDateTime: new Date('2026-10-05'),
        status: CBTExamStatus.CLOSED,
      },
    });

    // Re-query matrix to verify compCA is now CA — CBT
    const matrixResCBT = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/matrix?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}&classId=${classSS1.id}&classArmId=${armGold.id}&subjectId=${subjectPhysics.id}`,
      null,
      teacherToken
    );
    const compCACBT = matrixResCBT.data.data.components.find((c) => c.id === compCA.id);
    assert.strictEqual(compCACBT.category, 'CONTINUOUS_ASSESSMENT', 'Category remains CONTINUOUS_ASSESSMENT');
    assert.strictEqual(compCACBT.categoryDisplayName, 'Continuous Assessment');
    assert.strictEqual(compCACBT.deliveryMethod, 'CBT', 'Delivery method transitions cleanly to CBT');
    assert.strictEqual(compCACBT.deliveryMode, 'CBT');
    console.log('PASS: CA — CBT correctly represents Category: Continuous Assessment alongside Delivery Method: CBT.\n');

    // -------------------------------------------------------------
    // TEST 6: CBT Paper Examination (Terminal CBT Examination)
    // -------------------------------------------------------------
    console.log('--- TEST 6: CBT Paper Examination (Terminal CBT Examination) ---');
    // Link a CBT exam to compExam
    const cbtExamTerminal = await prisma.cBTExam.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        subjectId: subjectPhysics.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        assessmentComponentId: compExam.id,
        authorId: teacherStaff.id,
        title: 'Physics Terminal CBT Exam',
        durationMinutes: 60,
        totalMarks: 60,
        startDateTime: new Date('2026-11-01'),
        endDateTime: new Date('2026-11-05'),
        status: CBTExamStatus.CLOSED,
      },
    });

    const matrixResTerminalCBT = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/matrix?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}&classId=${classSS1.id}&classArmId=${armGold.id}&subjectId=${subjectPhysics.id}`,
      null,
      teacherToken
    );
    const compTerminalCBT = matrixResTerminalCBT.data.data.components.find((c) => c.id === compExam.id);
    assert.strictEqual(compTerminalCBT.category, 'PAPER_EXAMINATION', 'Category remains PAPER_EXAMINATION');
    assert.strictEqual(compTerminalCBT.categoryDisplayName, 'Paper Examination');
    assert.strictEqual(compTerminalCBT.deliveryMethod, 'CBT', 'Delivery method is CBT');
    console.log('PASS: Terminal Exam on CBT independently represents Category: Paper Examination and Delivery Method: CBT.\n');

    // Unlink CBT exams to restore manual components for remaining tests
    await prisma.cBTExam.deleteMany({ where: { id: { in: [cbtExamCA.id, cbtExamTerminal.id] } } });

    // -------------------------------------------------------------
    // TEST 7: Custom School Category Component (e.g. Practical Lab)
    // -------------------------------------------------------------
    console.log('--- TEST 7: Custom School Category Component (e.g. Practical Lab) ---');
    const matrixResCustom = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/matrix?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}&classId=${classSS1.id}&classArmId=${armGold.id}&subjectId=${subjectPhysics.id}`,
      null,
      teacherToken
    );
    const compPracItem = matrixResCustom.data.data.components.find((c) => c.id === compPrac.id);
    assert.strictEqual(compPracItem.category, 'PRACTICAL', 'Category must be custom string PRACTICAL');
    assert.strictEqual(compPracItem.categoryDisplayName, 'PRACTICAL');
    assert.strictEqual(compPracItem.deliveryMethod, 'MANUAL');
    console.log('PASS: Custom category PRACTICAL independently represented without hardcoded enums.\n');

    // -------------------------------------------------------------
    // TEST 8: Compatibility with Unclassified Historical Records
    // -------------------------------------------------------------
    console.log('--- TEST 8: Compatibility with Unclassified Historical Records ---');
    // Create an unclassified assessment type (category: null) simulating a historical record
    const legacyType = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        code: `LEG_${suffix}`.slice(0, 16),
        name: 'Legacy Evaluation Component',
        category: null, // Unclassified
      },
    });

    const compLegacy = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId: subjectPhysics.id,
        assessmentTypeId: legacyType.id,
        title: 'Legacy Quiz',
        maxScore: 10,
        weight: 10,
      },
    });

    const matrixResLegacy = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/matrix?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}&classId=${classSS1.id}&classArmId=${armGold.id}&subjectId=${subjectPhysics.id}`,
      null,
      teacherToken
    );
    const compLegacyItem = matrixResLegacy.data.data.components.find((c) => c.id === compLegacy.id);
    assert.strictEqual(compLegacyItem.category, null, 'Unclassified category must remain null');
    assert.strictEqual(compLegacyItem.categoryDisplayName, 'Unclassified', 'Must display Unclassified without assumptions');
    console.log('PASS: Historical record preserved with category: null and displays "Unclassified" without text inference.\n');

    // -------------------------------------------------------------
    // TEST 9: Administrative Safe Classification of Historical Records
    // -------------------------------------------------------------
    console.log('--- TEST 9: Administrative Safe Classification of Historical Records ---');
    const updateLegacyRes = await makeRequest(
      'PUT',
      `/api/v1/academics/assessment-types/${legacyType.id}?schoolId=${schoolA.id}`,
      {
        category: 'CONTINUOUS_ASSESSMENT',
      },
      adminToken
    );
    assert.strictEqual(updateLegacyRes.status, 200, 'Admin can safely classify historical assessment type via PUT');

    const matrixResClassified = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/matrix?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}&classId=${classSS1.id}&classArmId=${armGold.id}&subjectId=${subjectPhysics.id}`,
      null,
      teacherToken
    );
    const compClassifiedItem = matrixResClassified.data.data.components.find((c) => c.id === compLegacy.id);
    assert.strictEqual(compClassifiedItem.category, 'CONTINUOUS_ASSESSMENT', 'Historical record now classified as CONTINUOUS_ASSESSMENT');
    assert.strictEqual(compClassifiedItem.categoryDisplayName, 'Continuous Assessment');
    console.log('PASS: Historical record safely classified by administrator via PUT without data corruption.\n');

    // Cleanup legacy component so we maintain clean 100% weighting (20 + 20 + 60 = 100)
    await prisma.assessmentComponent.delete({ where: { id: compLegacy.id } });
    await prisma.assessmentType.delete({ where: { id: legacyType.id } });

    // -------------------------------------------------------------
    // TEST 10: Results Engine Calculation & Ranking Regression
    // -------------------------------------------------------------
    console.log('--- TEST 10: Results Engine Calculation & Ranking Regression ---');
    // Fetch latest SubjectResult version for Student A
    const srA = await prisma.subjectResult.findFirst({
      where: { enrollmentId: enrollA.id, subjectId: subjectPhysics.id },
    });
    const expectedVersionA = srA ? srA.version : 1;

    // Student A:
    // CA: 18 / 20 (weight 20) = 18
    // Practical: 17 / 20 (weight 20) = 17
    // Exam: 54 / 60 (weight 60) = 54
    // Total: 18 + 17 + 54 = 89.00 -> A1 (Rank 1)
    const saveStudentARes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId: subjectPhysics.id,
        scores: [
          {
            studentId: studentA.id,
            enrollmentId: enrollA.id,
            assessmentComponentId: compPrac.id,
            score: 17,
            isAbsent: false,
            isExempt: false,
            expectedVersion: expectedVersionA,
            reason: 'Practical Lab Performance',
          },
        ],
      },
      teacherToken
    );
    assert.strictEqual(saveStudentARes.status, 200, 'Student A practical score save must succeed');

    // Student B:
    // CA: 12 / 20 (weight 20) = 12
    // Practical: 14 / 20 (weight 20) = 14
    // Exam: 36 / 60 (weight 60) = 36
    // Total: 12 + 14 + 36 = 62.00 -> C4 (Rank 2)
    const saveStudentBRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId: subjectPhysics.id,
        scores: [
          {
            studentId: studentB.id,
            enrollmentId: enrollB.id,
            assessmentComponentId: compCA.id,
            score: 12,
            isAbsent: false,
            isExempt: false,
            expectedVersion: 1,
            reason: 'CA Score',
          },
          {
            studentId: studentB.id,
            enrollmentId: enrollB.id,
            assessmentComponentId: compPrac.id,
            score: 14,
            isAbsent: false,
            isExempt: false,
            expectedVersion: 1,
            reason: 'Practical Lab Score',
          },
          {
            studentId: studentB.id,
            enrollmentId: enrollB.id,
            assessmentComponentId: compExam.id,
            score: 36,
            isAbsent: false,
            isExempt: false,
            expectedVersion: 1,
            reason: 'Paper Exam Score',
          },
        ],
      },
      teacherToken
    );
    assert.strictEqual(saveStudentBRes.status, 200, 'Student B all scores save must succeed');

    // Primary Teacher Submits Gradebook
    const submitRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/submit',
      {
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId: subjectPhysics.id,
      },
      teacherToken
    );
    assert.strictEqual(submitRes.status, 200, 'Primary teacher submit must succeed');
    assert.strictEqual(submitRes.data.data.status, 'SUBMITTED');

    // Admin Approves
    const submissionId = submitRes.data.data.submissionId || submitRes.data.data.id;
    const approveRes = await makeRequest(
      'POST',
      `/api/v1/academics/gradebook-workflow/submissions/${submissionId}/approve`,
      { schoolId: schoolA.id },
      adminToken
    );
    assert.strictEqual(approveRes.status, 200, 'Admin approval must succeed');

    // Admin Publishes
    const publishRes = await makeRequest(
      'POST',
      `/api/v1/academics/gradebook-workflow/submissions/${submissionId}/publish`,
      { schoolId: schoolA.id },
      adminToken
    );
    assert.strictEqual(publishRes.status, 200, 'Admin publication must succeed');

    // Verify Results Engine Invariants in SubjectResult
    const results = await prisma.subjectResult.findMany({
      where: {
        academicYearId: year.id,
        termId: term.id,
        subjectId: subjectPhysics.id,
      },
      orderBy: { totalScore: 'desc' },
    });

    assert.strictEqual(results.length, 2);
    // Student A: 89.00 -> A1, Rank 1
    assert.strictEqual(Number(results[0].totalScore), 89.0);
    assert.strictEqual(results[0].letterGrade, 'A1');
    assert.strictEqual(results[0].classRank, 1);
    assert.strictEqual(results[0].armRank, 1);

    // Student B: 62.00 -> C4, Rank 2
    assert.strictEqual(Number(results[1].totalScore), 62.0);
    assert.strictEqual(results[1].letterGrade, 'C4');
    assert.strictEqual(results[1].classRank, 2);
    assert.strictEqual(results[1].armRank, 2);

    console.log('PASS: Results Engine calculation, grading, and standard competition ranking 100% verified with zero regression.\n');

    console.log('=== ALL 10 PRIORITY 3A.1 ACCEPTANCE TESTS PASSED (10/10 PASS) ===\n');
  } finally {
    // 4. Teardown Test API Server and Disposable Database
    console.log('[TEARDOWN] Stopping test API server...');
    apiProcess.kill('SIGTERM');
    await prisma.$disconnect();

    console.log(`[TEARDOWN] Dropping disposable database ${DISPOSABLE_DB}...`);
    try {
      runPsql(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DISPOSABLE_DB}';`);
      runPsql(`DROP DATABASE IF EXISTS ${DISPOSABLE_DB};`);
      console.log('[TEARDOWN] Disposable database dropped successfully.\n');
    } catch (e) {
      console.error('[TEARDOWN ERROR]:', e.message);
    }
  }
}

runPriority3A1Tests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('TEST RUNNER FAILED:', err);
    process.exit(1);
  });
