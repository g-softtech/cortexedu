/**
 * SchoolOS v2 — Step 5E Stage D
 * Gradebook Administrative Workflow, Approval, Rejection, Publication, and Reopening E2E Test Suite
 *
 * Dedicated Test Port: 3017
 * Target Database: schoolos_v2_test (Verified Disposable Database)
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const { spawn } = require('child_process');
const path = require('path');
const { PrismaClient, SubjectStatus, AssignmentRole, EnrollmentStatus, WorkflowStatus, ResultStatus } = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3017;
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
  console.log('=== STARTING GRADEBOOK ADMINISTRATIVE WORKFLOW E2E TESTS (STEP 5E STAGE D) ===\n');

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
          throw new Error(`FATAL: Test API server is connected to '${status.database}', NOT 'schoolos_v2_test'!`);
        }
        console.log(`[SETUP] Server is live and healthy on port ${TEST_PORT} (verified database: ${status.database}).\n`);
        return;
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    throw new Error('Test server failed to start within 15 seconds.');
  }

  function stopTestServer() {
    if (serverProcess) {
      console.log('[TEARDOWN] Stopping test API server...');
      serverProcess.kill('SIGTERM');
      serverProcess = null;
    }
  }

  const cleanupIds = {
    userIds: [],
    staffIds: [],
    assignmentIds: [],
    submissionIds: [],
    componentIds: [],
    subjectIds: [],
    studentIds: [],
    enrollmentIds: [],
    subjectResultIds: [],
  };

  try {
    await startTestServer();

    // -------------------------------------------------------------
    // FIXTURE SETUP
    // -------------------------------------------------------------
    console.log('  ✓ [1] Setting up isolated workflow test fixtures');
    const year = await prisma.academicYear.findFirst({
      where: { terms: { some: {} } },
      include: { terms: true, school: true },
    });
    assert(year, 'Academic year fixture missing');
    assert(year.terms.length > 0, 'Terms fixture missing');

    const academicYearId = year.id;
    const termId = year.terms[0].id;
    const schoolId = year.schoolId;
    const tenantId = year.tenantId;

    let campus = await prisma.campus.findFirst({ where: { schoolId } });
    if (!campus) {
      campus = await prisma.campus.create({
        data: { tenantId, schoolId, name: 'Main Campus', code: 'MAIN' },
      });
    }
    const campusId = campus.id;

    const suffix = Date.now().toString().slice(-4);
    const cls = await prisma.class.create({
      data: {
        tenantId,
        schoolId,
        name: `Workflow Class ${suffix}`,
        code: `WCLS_${suffix}`,
        arms: {
          create: [
            {
              name: 'Alpha',
              code: `WALP_${suffix}`,
              campusId,
            },
          ],
        },
      },
      include: { arms: true },
    });
    cleanupIds.classIds = [cls.id];
    const classId = cls.id;
    const classArmId = cls.arms[0].id;

    // Create a new dedicated subject for this test suite
    const subjectName = `Workflow Physics ${suffix}`;
    const subjectCode = `WPHY_${suffix}`;
    const subject = await prisma.subject.create({
      data: {
        tenantId,
        schoolId,
        name: subjectName,
        normalizedName: subjectName.toUpperCase(),
        code: subjectCode,
        normalizedCode: subjectCode.toUpperCase(),
        status: SubjectStatus.ACTIVE,
      },
    });
    const subjectId = subject.id;
    cleanupIds.subjectIds.push(subjectId);

    // Find existing Super Admin User
    const adminUser = await prisma.user.findFirst({
      where: { email: 'admin@schoolos.test' },
    });
    assert(adminUser, 'Admin user admin@schoolos.test must exist in schoolos_v2_test');

    const adminToken = createTestToken({
      sub: adminUser.id,
      email: adminUser.email,
      platformRole: adminUser.platformRole,
    });

    // Create Primary Teacher
    const teacherUser = await prisma.user.create({
      data: {
        email: `primary.teacher.${suffix}@schoolos.test`,
        passwordHash: 'dummy',
        firstName: 'Primary',
        lastName: 'Teacher',
        isActive: true,
        platformRole: 'USER',
        tenantMemberships: {
          create: {
            tenantId,
            status: 'ACTIVE',
          },
        },
        schoolAccess: {
          create: {
            tenantId,
            schoolId,
            campusId,
            status: 'ACTIVE',
          },
        },
      },
    });
    cleanupIds.userIds.push(teacherUser.id);

    const teacherStaff = await prisma.staffProfile.create({
      data: {
        tenantId,
        schoolId,
        userId: teacherUser.id,
        staffNumber: `STF_WF_${suffix}`,
        firstName: 'Primary',
        lastName: 'Teacher',
        primaryCampusId: campusId,
        staffType: 'TEACHING',
        status: 'ACTIVE',
        gender: 'MALE',
        dateOfBirth: new Date('1990-01-01'),
      },
    });
    cleanupIds.staffIds.push(teacherStaff.id);

    const assignment = await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId,
        schoolId,
        staffProfileId: teacherStaff.id,
        subjectId,
        classId,
        classArmId,
        academicYearId,
        role: AssignmentRole.PRIMARY,
        status: 'ACTIVE',
      },
    });
    cleanupIds.assignmentIds.push(assignment.id);

    const teacherToken = createTestToken({
      sub: teacherUser.id,
      email: teacherUser.email,
      tenantId,
      roles: ['TEACHER'],
    });

    // Configure 2 Assessment Components (30% Test + 70% Exam = 100%)
    const assessType1 = await prisma.assessmentType.findFirst({ where: { tenantId, schoolId } });
    const assessType2 = (await prisma.assessmentType.findMany({ where: { tenantId, schoolId } }))[1] || assessType1;

    const comp1 = await prisma.assessmentComponent.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId: null,
        subjectId,
        assessmentTypeId: assessType1.id,
        title: 'Midterm Test',
        maxScore: 30,
        weight: 30,
        sequenceOrder: 1,
      },
    });
    cleanupIds.componentIds.push(comp1.id);

    const comp2 = await prisma.assessmentComponent.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId: null,
        subjectId,
        assessmentTypeId: assessType2.id,
        title: 'End of Term Exam',
        maxScore: 70,
        weight: 70,
        sequenceOrder: 2,
      },
    });
    cleanupIds.componentIds.push(comp2.id);

    // Create 2 Students enrolled in the class & arm
    const student1 = await prisma.student.create({
      data: {
        tenantId,
        schoolId,
        studentNumber: `ST_WF_1_${suffix}`,
        firstName: 'Alice',
        lastName: 'Smith',
      },
    });
    cleanupIds.studentIds.push(student1.id);

    const enrol1 = await prisma.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: student1.id,
        academicYearId,
        classId,
        classArmId,
        campusId,
        status: EnrollmentStatus.ACTIVE,
      },
    });
    cleanupIds.enrollmentIds.push(enrol1.id);

    const student2 = await prisma.student.create({
      data: {
        tenantId,
        schoolId,
        studentNumber: `ST_WF_2_${suffix}`,
        firstName: 'Bob',
        lastName: 'Jones',
      },
    });
    cleanupIds.studentIds.push(student2.id);

    const enrol2 = await prisma.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: student2.id,
        academicYearId,
        classId,
        classArmId,
        campusId,
        status: EnrollmentStatus.ACTIVE,
      },
    });
    cleanupIds.enrollmentIds.push(enrol2.id);

    // -------------------------------------------------------------
    // TEST 2: Unauthenticated / Non-Admin Access Denied
    // -------------------------------------------------------------
    console.log('  ✓ [2] Reject unauthenticated or non-admin calls to workflow endpoints');
    const unauthRes = await makeRequest('GET', `/api/v1/academics/gradebook-workflow/submissions?schoolId=${schoolId}`);
    assert.strictEqual(unauthRes.status, 401, 'Unauthenticated request must return 401');

    const teacherAsAdminRes = await makeRequest(
      'GET',
      `/api/v1/academics/gradebook-workflow/submissions?schoolId=${schoolId}`,
      null,
      teacherToken
    );
    assert.strictEqual(teacherAsAdminRes.status, 403, 'Teacher calling admin workflow must return 403');

    // -------------------------------------------------------------
    // TEST 3: Save Complete Scores and Submit by Primary Teacher
    // -------------------------------------------------------------
    console.log('  ✓ [3] Primary Teacher records complete scores and submits gradebook');

    // Alice: Test=24/30 (80%), Exam=63/70 (90%) -> Total = 24 + 63 = 87.00
    // Bob: Test=15/30 (50%), Exam=42/70 (60%) -> Total = 15 + 42 = 57.00
    const saveRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        entries: [
          {
            studentId: student1.id,
            enrollmentId: enrol1.id,
            expectedVersion: 1,
            scores: [
              { assessmentComponentId: comp1.id, score: 24, isAbsent: false, isExempt: false },
              { assessmentComponentId: comp2.id, score: 63, isAbsent: false, isExempt: false },
            ],
          },
          {
            studentId: student2.id,
            enrollmentId: enrol2.id,
            expectedVersion: 1,
            scores: [
              { assessmentComponentId: comp1.id, score: 15, isAbsent: false, isExempt: false },
              { assessmentComponentId: comp2.id, score: 42, isAbsent: false, isExempt: false },
            ],
          },
        ],
      },
      teacherToken
    );
    assert.strictEqual(saveRes.status, 200, 'Draft score saving must succeed');

    const submitRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/submit',
      {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
      },
      teacherToken
    );
    assert.strictEqual(submitRes.status, 200, 'Submit gradebook must succeed');
    assert.strictEqual(submitRes.data.data.status, 'SUBMITTED');
    const submissionId = submitRes.data.data.submissionId;
    cleanupIds.submissionIds.push(submissionId);

    // -------------------------------------------------------------
    // TEST 4: Admin Queries Submissions and Detail
    // -------------------------------------------------------------
    console.log('  ✓ [4] Admin retrieves submission list and inspects details');
    const listRes = await makeRequest(
      'GET',
      `/api/v1/academics/gradebook-workflow/submissions?schoolId=${schoolId}&status=SUBMITTED`,
      null,
      adminToken
    );
    assert.strictEqual(listRes.status, 200);
    const subItem = listRes.data.data.find((s) => s.id === submissionId);
    assert.ok(subItem, 'Submitted gradebook must appear in submissions query');
    assert.strictEqual(subItem.status, 'SUBMITTED');
    assert.strictEqual(subItem.totalStudents, 2);
    assert.strictEqual(subItem.completedResults, 2);
    assert.strictEqual(subItem.incompleteResults, 0);

    // [4A] Exact Query matching frontend gradebook-workflow page:
    console.log('  ✓ [4A] Admin queries submissions with exact schoolId, academicYearId, and termId');
    const fullFilterRes = await makeRequest(
      'GET',
      `/api/v1/academics/gradebook-workflow/submissions?schoolId=${schoolId}&academicYearId=${academicYearId}&termId=${termId}`,
      null,
      adminToken
    );
    assert.strictEqual(fullFilterRes.status, 200);
    assert.ok(Array.isArray(fullFilterRes.data.data));
    const fullFilteredItem = fullFilterRes.data.data.find((s) => s.id === submissionId);
    assert.ok(fullFilteredItem, 'Submission must be found with schoolId, academicYearId, and termId');

    // [4B] Query with empty strings in optional query parameters does not fail validation
    console.log('  ✓ [4B] Submissions query handles empty string parameters gracefully');
    const emptyParamsRes = await makeRequest(
      'GET',
      `/api/v1/academics/gradebook-workflow/submissions?schoolId=${schoolId}&academicYearId=${academicYearId}&termId=${termId}&classId=&classArmId=&subjectId=&status=`,
      null,
      adminToken
    );
    assert.strictEqual(emptyParamsRes.status, 200, 'Query with empty strings should succeed and filter cleanly');

    // [4C] Cross-school or non-existent academicYearId returns 400
    console.log('  ✓ [4C] Invalid/cross-school academicYearId is rejected with 400');
    const fakeYearId = '00000000-0000-0000-0000-000000000099';
    const invalidYearRes = await makeRequest(
      'GET',
      `/api/v1/academics/gradebook-workflow/submissions?schoolId=${schoolId}&academicYearId=${fakeYearId}`,
      null,
      adminToken
    );
    assert.strictEqual(invalidYearRes.status, 400, 'Invalid or cross-school academicYearId must return 400');

    // [4D] Cross-school or non-existent termId returns 400
    console.log('  ✓ [4D] Invalid/cross-school termId is rejected with 400');
    const fakeTermId = '00000000-0000-0000-0000-000000000088';
    const invalidTermRes = await makeRequest(
      'GET',
      `/api/v1/academics/gradebook-workflow/submissions?schoolId=${schoolId}&academicYearId=${academicYearId}&termId=${fakeTermId}`,
      null,
      adminToken
    );
    assert.strictEqual(invalidTermRes.status, 400, 'Invalid or cross-school termId must return 400');

    // [4E] Unauthenticated request is rejected with 401
    console.log('  ✓ [4E] Unauthenticated submissions query is rejected with 401');
    const unauthSubQueryRes = await makeRequest(
      'GET',
      `/api/v1/academics/gradebook-workflow/submissions?schoolId=${schoolId}`
    );
    assert.strictEqual(unauthSubQueryRes.status, 401, 'Unauthenticated request must return 401');

    // [4F] Teacher (non-admin) querying submissions is rejected with 403
    console.log('  ✓ [4F] Teacher (non-admin) querying submissions is rejected with 403');
    const teacherQueryRes = await makeRequest(
      'GET',
      `/api/v1/academics/gradebook-workflow/submissions?schoolId=${schoolId}`,
      null,
      teacherToken
    );
    assert.strictEqual(teacherQueryRes.status, 403, 'Non-admin user querying submissions must return 403');

    const detailRes = await makeRequest(
      'GET',
      `/api/v1/academics/gradebook-workflow/submissions/${submissionId}?schoolId=${schoolId}`,
      null,
      adminToken
    );
    assert.strictEqual(detailRes.status, 200);
    assert.strictEqual(detailRes.data.data.students.length, 2);
    assert.strictEqual(detailRes.data.data.components.length, 2);
    assert.strictEqual(detailRes.data.data.submission.auditLogs.length, 1);
    assert.strictEqual(detailRes.data.data.submission.auditLogs[0].toStatus, 'SUBMITTED');

    // -------------------------------------------------------------
    // TEST 5: Rejecting Without Reason is Blocked
    // -------------------------------------------------------------
    console.log('  ✓ [5] Rejecting submission without required reason fails with 400');
    const rejectNoReason = await makeRequest(
      'POST',
      `/api/v1/academics/gradebook-workflow/submissions/${submissionId}/reject`,
      { schoolId, rejectionReason: '   ' },
      adminToken
    );
    assert.strictEqual(rejectNoReason.status, 400, 'Rejection with blank reason must return 400');

    // -------------------------------------------------------------
    // TEST 6: Successful Rejection Transitions to REJECTED & Records Audit
    // -------------------------------------------------------------
    console.log('  ✓ [6] Successful rejection transitions to REJECTED and records audit log');
    const rejectRes = await makeRequest(
      'POST',
      `/api/v1/academics/gradebook-workflow/submissions/${submissionId}/reject`,
      { schoolId, rejectionReason: 'Please verify Bob Jones exam score.' },
      adminToken
    );
    assert.strictEqual(rejectRes.status, 200);
    assert.strictEqual(rejectRes.data.data.status, 'REJECTED');
    assert.strictEqual(rejectRes.data.data.rejectionReason, 'Please verify Bob Jones exam score.');

    // -------------------------------------------------------------
    // TEST 7: Teacher Edits and Resubmits
    // -------------------------------------------------------------
    console.log('  ✓ [7] Teacher edits score after rejection and resubmits');
    // Fetch latest versions
    const matrixRes = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/matrix?schoolId=${schoolId}&academicYearId=${academicYearId}&termId=${termId}&classId=${classId}&classArmId=${classArmId}&subjectId=${subjectId}`,
      null,
      teacherToken
    );
    const bobRow = matrixRes.data.data.students.find((s) => s.studentId === student2.id);

    // Update Bob's exam score from 42 to 49 (70%): Total = 15 + 49 = 64.00
    const editRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        entries: [
          {
            studentId: student2.id,
            enrollmentId: enrol2.id,
            expectedVersion: bobRow.expectedVersion,
            scores: [
              { assessmentComponentId: comp1.id, score: 15, isAbsent: false, isExempt: false },
              { assessmentComponentId: comp2.id, score: 49, isAbsent: false, isExempt: false },
            ],
          },
        ],
      },
      teacherToken
    );
    if (editRes.status !== 200) console.error('[DEBUG EDIT_RES]', JSON.stringify(editRes.data, null, 2));
    assert.strictEqual(editRes.status, 200, 'Teacher must be able to edit rejected gradebook');

    const resubmitRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/submit',
      {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
      },
      teacherToken
    );
    assert.strictEqual(resubmitRes.status, 200);
    assert.strictEqual(resubmitRes.data.data.status, 'SUBMITTED');

    // -------------------------------------------------------------
    // TEST 8: Cannot Publish Directly from SUBMITTED State
    // -------------------------------------------------------------
    console.log('  ✓ [8] Direct publication from SUBMITTED state is rejected with 409');
    const directPubRes = await makeRequest(
      'POST',
      `/api/v1/academics/gradebook-workflow/submissions/${submissionId}/publish`,
      { schoolId },
      adminToken
    );
    assert.strictEqual(directPubRes.status, 409, 'Publishing from SUBMITTED must fail with 409 INVALID_WORKFLOW_STATE');

    // -------------------------------------------------------------
    // TEST 9: Admin Approves Gradebook (SUBMITTED -> APPROVED)
    // -------------------------------------------------------------
    console.log('  ✓ [9] Admin approves gradebook (SUBMITTED -> APPROVED)');
    const approveRes = await makeRequest(
      'POST',
      `/api/v1/academics/gradebook-workflow/submissions/${submissionId}/approve`,
      { schoolId },
      adminToken
    );
    assert.strictEqual(approveRes.status, 200);
    assert.strictEqual(approveRes.data.data.status, 'APPROVED');

    // -------------------------------------------------------------
    // TEST 10: Admin Publishes Gradebook (APPROVED -> PUBLISHED)
    // -------------------------------------------------------------
    console.log('  ✓ [10] Admin publishes gradebook: Sets PUBLISHED and calculates ranks');
    const pubRes = await makeRequest(
      'POST',
      `/api/v1/academics/gradebook-workflow/submissions/${submissionId}/publish`,
      { schoolId },
      adminToken
    );
    assert.strictEqual(pubRes.status, 200);
    assert.strictEqual(pubRes.data.data.status, 'PUBLISHED');

    // Verify authoritative database state for SubjectResults
    const publishedDbResults = await prisma.subjectResult.findMany({
      where: {
        tenantId,
        schoolId,
        academicYearId,
        termId,
        subjectId,
      },
      orderBy: { totalScore: 'desc' },
    });
    assert.strictEqual(publishedDbResults.length, 2);
    for (const r of publishedDbResults) {
      assert.strictEqual(r.status, ResultStatus.PUBLISHED, 'SubjectResult must be PUBLISHED');
      assert.ok(r.publishedAt instanceof Date, 'SubjectResult must have publishedAt timestamp');
    }

    // Alice has 87.00 -> Rank 1
    // Bob has 64.00 -> Rank 2
    assert.strictEqual(Number(publishedDbResults[0].totalScore), 87.00);
    assert.strictEqual(publishedDbResults[0].classRank, 1);
    assert.strictEqual(publishedDbResults[0].armRank, 1);

    assert.strictEqual(Number(publishedDbResults[1].totalScore), 64.00);
    assert.strictEqual(publishedDbResults[1].classRank, 2);
    assert.strictEqual(publishedDbResults[1].armRank, 2);

    // -------------------------------------------------------------
    // TEST 11: Teacher Modifying Published Gradebook is Blocked
    // -------------------------------------------------------------
    console.log('  ✓ [11] Modifications to PUBLISHED gradebook are strictly rejected (historical immutability)');
    const postPubEdit = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        entries: [
          {
            studentId: student1.id,
            enrollmentId: enrol1.id,
            expectedVersion: 2,
            scores: [
              { assessmentComponentId: comp1.id, score: 30, isAbsent: false, isExempt: false },
            ],
          },
        ],
      },
      teacherToken
    );
    assert.strictEqual(postPubEdit.status, 409, 'Editing published gradebook must be blocked with 409');

    // -------------------------------------------------------------
    // TEST 12: Student Result Visibility Endpoint
    // -------------------------------------------------------------
    console.log('  ✓ [12] Student published result visibility returns sealed grades and ranks');
    const studentRes = await makeRequest(
      'GET',
      `/api/v1/academics/results/student/${student1.id}?schoolId=${schoolId}&academicYearId=${academicYearId}&termId=${termId}`,
      null,
      adminToken
    );
    assert.strictEqual(studentRes.status, 200);
    assert.strictEqual(studentRes.data.data.length, 1);
    const alicePub = studentRes.data.data[0];
    assert.strictEqual(alicePub.totalScore, 87);
    assert.strictEqual(alicePub.classRank, 1);
    assert.strictEqual(alicePub.armRank, 1);
    assert.strictEqual(alicePub.components.length, 2);

    // -------------------------------------------------------------
    // TEST 13: Controlled Administrative Reopening (PUBLISHED -> DRAFT)
    // -------------------------------------------------------------
    console.log('  ✓ [13] Administrative reopening requires non-empty reason and reverts to DRAFT');
    const reopenNoReason = await makeRequest(
      'POST',
      `/api/v1/academics/gradebook-workflow/submissions/${submissionId}/reopen`,
      { schoolId, reopenReason: '' },
      adminToken
    );
    assert.strictEqual(reopenNoReason.status, 400, 'Reopen without reason must return 400');

    const reopenRes = await makeRequest(
      'POST',
      `/api/v1/academics/gradebook-workflow/submissions/${submissionId}/reopen`,
      { schoolId, reopenReason: 'Official moderation adjustment required.' },
      adminToken
    );
    assert.strictEqual(reopenRes.status, 200);
    assert.strictEqual(reopenRes.data.data.status, 'DRAFT');

    // Verify SubjectResults reverted to DRAFT in database
    const revertedResults = await prisma.subjectResult.findMany({
      where: {
        tenantId,
        schoolId,
        academicYearId,
        termId,
        subjectId,
      },
    });
    for (const r of revertedResults) {
      assert.strictEqual(r.status, ResultStatus.DRAFT, 'SubjectResult must be reverted to DRAFT');
    }

    // Verify teacher is now unlocked to edit draft again
    const postReopenEdit = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        entries: [
          {
            studentId: student1.id,
            enrollmentId: enrol1.id,
            expectedVersion: revertedResults.find((r) => r.enrollmentId === enrol1.id).version,
            scores: [
              { assessmentComponentId: comp1.id, score: 26, isAbsent: false, isExempt: false },
              { assessmentComponentId: comp2.id, score: 63, isAbsent: false, isExempt: false },
            ],
          },
        ],
      },
      teacherToken
    );
    assert.strictEqual(postReopenEdit.status, 200, 'Teacher must be unlocked to edit score after reopening');

    console.log('\n=======================================================');
    console.log('ALL WORKFLOW E2E TESTS PASSED: 13 / 13 Passed');
    console.log('=======================================================\n');
  } finally {
    console.log('[CLEANUP] Tearing down test fixtures in schoolos_v2_test...');
    try {
      if (cleanupIds.submissionIds.length > 0) {
        await prisma.workflowAuditLog.deleteMany({
          where: { gradebookSubmissionId: { in: cleanupIds.submissionIds } },
        });
        await prisma.gradebookSubmission.deleteMany({
          where: { id: { in: cleanupIds.submissionIds } },
        });
      }
      if (cleanupIds.studentIds.length > 0) {
        await prisma.scoreAuditLog.deleteMany({
          where: { studentId: { in: cleanupIds.studentIds } },
        });
      }
      if (cleanupIds.componentIds.length > 0) {
        await prisma.assessmentScore.deleteMany({
          where: { assessmentComponentId: { in: cleanupIds.componentIds } },
        });
        await prisma.assessmentComponent.deleteMany({
          where: { id: { in: cleanupIds.componentIds } },
        });
      }
      if (cleanupIds.enrollmentIds.length > 0) {
        await prisma.subjectResult.deleteMany({
          where: { enrollmentId: { in: cleanupIds.enrollmentIds } },
        });
        await prisma.studentEnrollment.deleteMany({
          where: { id: { in: cleanupIds.enrollmentIds } },
        });
      }
      if (cleanupIds.studentIds.length > 0) {
        await prisma.student.deleteMany({
          where: { id: { in: cleanupIds.studentIds } },
        });
      }
      if (cleanupIds.assignmentIds.length > 0) {
        await prisma.teacherSubjectAssignment.deleteMany({
          where: { id: { in: cleanupIds.assignmentIds } },
        });
      }
      if (cleanupIds.subjectIds.length > 0) {
        await prisma.subject.deleteMany({
          where: { id: { in: cleanupIds.subjectIds } },
        });
      }
      if (cleanupIds.classIds && cleanupIds.classIds.length > 0) {
        await prisma.classArm.deleteMany({
          where: { classId: { in: cleanupIds.classIds } },
        });
        await prisma.class.deleteMany({
          where: { id: { in: cleanupIds.classIds } },
        });
      }
      if (cleanupIds.staffIds.length > 0) {
        await prisma.staffProfile.deleteMany({
          where: { id: { in: cleanupIds.staffIds } },
        });
      }
      if (cleanupIds.userIds.length > 0) {
        await prisma.tenantMembership.deleteMany({
          where: { userId: { in: cleanupIds.userIds } },
        });
        await prisma.user.deleteMany({
          where: { id: { in: cleanupIds.userIds } },
        });
      }
      console.log('[CLEANUP] Fixtures cleaned up successfully.');
    } catch (e) {
      console.error('[CLEANUP WARNING] Fixture cleanup error:', e.message);
    }
    stopTestServer();
  }
}

runTests().catch((err) => {
  console.error('\n❌ TEST RUNNER FATAL ERROR:\n', err);
  process.exit(1);
});
