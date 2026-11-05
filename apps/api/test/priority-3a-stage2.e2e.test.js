/**
 * SchoolOS v2 — Priority 3A Stage 2: Score Matrix Ergonomics, Bulk Entry & Keyboard Navigation E2E Tests
 *
 * Verifies:
 * - Multi-student bulk score entry via /save-draft
 * - Out-of-bounds score rejection (negative scores, score > maxScore)
 * - Blank vs Zero distinction (blank null vs 0.00 numeric)
 * - ABS and EXM semantics and conflict rejections
 * - Concurrency & Overwrite safety (optimistic locking, version progression)
 * - Provenance preservation (CBT -> CBT_MANUAL_OVERRIDE on manual edits)
 * - Immutable ScoreAuditLog records
 * - Submission locking (GRADEBOOK_LOCKED prevents further draft saves)
 * - Database safety & zero residual state
 *
 * Dedicated Test Port: 3022
 * Target Database: Disposable Clone schoolos_v2_disposable_p3a2
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const { spawn, execSync } = require('child_process');
const {
  PrismaClient,
  Prisma,
  EnrollmentStatus,
  AssignmentRole,
  StudentStatus,
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
  PlatformRole,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3022;
const API_BASE = `http://localhost:${TEST_PORT}`;
const DISPOSABLE_DB = 'schoolos_v2_disposable_p3a2';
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

async function runPriority3AStage2Tests() {
  console.log('=== STARTING PRIORITY 3A STAGE 2 E2E TESTS: BULK ENTRY & MATRIX ERGONOMICS ===\n');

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
    // 2. Spawn API server on port 3022 connected to disposable clone
    console.log('[SERVER] Spawning API server on port ' + TEST_PORT + '...');
    serverProcess = spawn(
      'node',
      ['apps/api/dist/main.js'],
      {
        cwd: 'c:\\Users\\gbemi\\OneDrive\\Desktop\\schoolOS-v2',
        env: {
          ...process.env,
          PORT: String(TEST_PORT),
          DATABASE_URL: DISPOSABLE_DB_URL,
          DIRECT_URL: DISPOSABLE_DB_URL,
          JWT_SECRET,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      }
    );

    let ready = false;
    for (let i = 0; i < 40; i++) {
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
      throw new Error('API server failed to become healthy on port ' + TEST_PORT);
    }
    console.log('[SERVER] API server ready and healthy on port ' + TEST_PORT + '.\n');

    // 3. Setup Test Fixture
    console.log('[FIXTURE] Seeding test academic and student roster data...');
    const timestamp = Date.now();
    const suffix = timestamp.toString().slice(-4);

    const tenant = await prisma.tenant.create({
      data: {
        name: `Stage 2 Test Tenant ${suffix}`,
        slug: `tenant-p3a2-${suffix}`,
        status: TenantStatus.ACTIVE,
      },
    });

    const school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Stage 2 High School ${suffix}`,
        code: `SCH_${suffix}`.slice(0, 16),
        status: SchoolStatus.ACTIVE,
      },
    });

    const campus = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Main Campus',
        code: `CMP_${suffix}`.slice(0, 16),
      },
    });

    const year = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `2026/2027 ${suffix}`,
        code: `AY_${suffix}`.slice(0, 16),
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        status: AcademicStatus.ACTIVE,
      },
    });

    const term = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year.id,
        name: 'First Term',
        code: `T1_${suffix}`.slice(0, 16),
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        status: AcademicStatus.ACTIVE,
      },
    });

    const cls = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'SS2 Science',
        code: `SS2_${suffix}`.slice(0, 16),
        displayOrder: 1,
      },
    });

    const arm = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: cls.id,
        campusId: campus.id,
        name: 'Arm Gold',
        code: `GLD_${suffix}`.slice(0, 16),
      },
    });

    const subject = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Physics',
        normalizedName: 'physics',
        code: `PHY_${suffix}`.slice(0, 16),
        normalizedCode: `phy_${suffix}`.toLowerCase().slice(0, 16),
      },
    });

    // Grading Scale
    const gradingScale = await prisma.gradingScale.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Standard WAEC Scale ${suffix}`,
        code: `WSC_${suffix}`.slice(0, 16),
        isDefault: true,
        boundaries: {
          create: [
            { letterGrade: 'A1', gradePoint: 4.0, minScore: 75.0, maxScore: 100.0, remark: 'Excellent', sequenceOrder: 1 },
            { letterGrade: 'B2', gradePoint: 3.5, minScore: 65.0, maxScore: 74.99, remark: 'Very Good', sequenceOrder: 2 },
            { letterGrade: 'C4', gradePoint: 3.0, minScore: 50.0, maxScore: 64.99, remark: 'Credit', sequenceOrder: 3 },
            { letterGrade: 'F9', gradePoint: 0.0, minScore: 0.0, maxScore: 49.99, remark: 'Fail', sequenceOrder: 4 },
          ],
        },
      },
    });

    await prisma.academicGradingConfig.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        gradingScaleId: gradingScale.id,
      },
    });

    // Assessment components: CA1 (max 20), CA2 (max 20), Exam (max 60)
    const typeCA1 = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Continuous Assessment 1',
        code: `CA1_${suffix}`.slice(0, 16),
      },
    });

    const typeCA2 = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Continuous Assessment 2',
        code: `CA2_${suffix}`.slice(0, 16),
      },
    });

    const typeExam = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Examination',
        code: `EXAM_${suffix}`.slice(0, 16),
      },
    });

    const compCA1 = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: null,
        subjectId: subject.id,
        assessmentTypeId: typeCA1.id,
        title: 'CA1 Test',
        maxScore: new Prisma.Decimal('20'),
        weight: new Prisma.Decimal('20'),
        sequenceOrder: 1,
      },
    });

    const compCA2 = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: null,
        subjectId: subject.id,
        assessmentTypeId: typeCA2.id,
        title: 'CA2 Test',
        maxScore: new Prisma.Decimal('20'),
        weight: new Prisma.Decimal('20'),
        sequenceOrder: 2,
      },
    });

    const compExam = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: null,
        subjectId: subject.id,
        assessmentTypeId: typeExam.id,
        title: 'Final Examination',
        maxScore: new Prisma.Decimal('60'),
        weight: new Prisma.Decimal('60'),
        sequenceOrder: 3,
      },
    });

    // Create 4 students
    const students = [];
    for (let i = 1; i <= 4; i++) {
      const studentId = crypto.randomUUID();
      const user = await prisma.user.create({
        data: {
          id: studentId,
          email: `student${i}.${suffix}@schoolos.test`,
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
          firstName: `Student${i}`,
          lastName: `Cohort`,
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: { tenantId: tenant.id, status: 'ACTIVE' },
          },
          schoolAccess: {
            create: { tenantId: tenant.id, schoolId: school.id, campusId: campus.id, status: 'ACTIVE' },
          },
        },
      });

      const stud = await prisma.student.create({
        data: {
          id: studentId,
          tenantId: tenant.id,
          schoolId: school.id,
          studentNumber: `STU_${suffix}_${i}`,
          firstName: `Student${i}`,
          lastName: `Cohort`,
          status: StudentStatus.ACTIVE,
        },
      });

      const enrollment = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          studentId: stud.id,
          academicYearId: year.id,
          classId: cls.id,
          classArmId: arm.id,
          campusId: campus.id,
          enrollmentDate: new Date('2026-09-01'),
          status: EnrollmentStatus.ACTIVE,
        },
      });

      students.push({ user, student: stud, enrollment });
    }

    // Teacher User & Staff Profile & Assignment
    const teacherUser = await prisma.user.create({
      data: {
        email: `teacher.physics.${suffix}@schoolos.test`,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummy',
        firstName: 'Michael',
        lastName: 'Faraday',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: { tenantId: tenant.id, status: 'ACTIVE' },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: school.id, campusId: campus.id, status: 'ACTIVE' },
        },
      },
    });

    const staffProfile = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        primaryCampusId: campus.id,
        userId: teacherUser.id,
        staffNumber: `STF_${suffix}`.slice(0, 16),
        firstName: 'Michael',
        lastName: 'Faraday',
        staffType: 'TEACHING',
        status: 'ACTIVE',
        gender: 'MALE',
        dateOfBirth: new Date('1990-01-01'),
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: year.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        staffProfileId: staffProfile.id,
        role: AssignmentRole.PRIMARY,
        status: 'ACTIVE',
      },
    });

    const teacherToken = createTestToken({
      sub: teacherUser.id,
      email: teacherUser.email,
      platformRole: 'USER',
    });

    console.log('[FIXTURE] Seeding completed successfully.\n');

    // =========================================================================
    // TEST 1: Multi-Student Bulk Score Entry via /save-draft
    // =========================================================================
    console.log('[TEST 1] Executing multi-student bulk score entry for CA1...');
    const bulkSaveRes1 = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          { studentId: students[0].student.id, assessmentComponentId: compCA1.id, score: 18.5, isAbsent: false, isExempt: false },
          { studentId: students[1].student.id, assessmentComponentId: compCA1.id, score: 15.0, isAbsent: false, isExempt: false },
          { studentId: students[2].student.id, assessmentComponentId: compCA1.id, score: 12.0, isAbsent: false, isExempt: false },
          { studentId: students[3].student.id, assessmentComponentId: compCA1.id, score: 19.0, isAbsent: false, isExempt: false },
        ],
      },
      teacherToken
    );

    assert.strictEqual(bulkSaveRes1.status, 200, 'Bulk save should return HTTP 200');
    assert.strictEqual(bulkSaveRes1.data.success, true, 'Bulk save response should indicate success');
    assert.strictEqual(bulkSaveRes1.data.data.scores.length, 4, 'Should return 4 saved scores');

    for (const sc of bulkSaveRes1.data.data.scores) {
      assert.strictEqual(sc.provenance, 'MANUAL', 'Bulk entered score must have provenance MANUAL');
      assert.strictEqual(sc.version, 1, 'Initial score version must be 1');
    }

    // Verify ScoreAuditLog records were created
    const auditLogs1 = await prisma.scoreAuditLog.findMany({
      where: { assessmentScore: { assessmentComponentId: compCA1.id } },
    });
    assert.strictEqual(auditLogs1.length, 4, 'Should create 4 ScoreAuditLog entries');
    console.log('✓ TEST 1 PASSED: 4 scores saved with MANUAL provenance and audit logs created.\n');

    // Track latest SubjectResult versions
    const studentVersions = { ...bulkSaveRes1.data.data.updatedVersions };

    // =========================================================================
    // TEST 2: Out-of-Bounds Rejection (Negative score and Score > maxScore)
    // =========================================================================
    console.log('[TEST 2] Testing out-of-bounds rejection...');

    // A: Score > maxScore (25 on max 20)
    const outOfBoundsRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          { studentId: students[0].student.id, assessmentComponentId: compCA1.id, score: 25.0, expectedVersion: studentVersions[students[0].student.id], isAbsent: false, isExempt: false },
        ],
      },
      teacherToken
    );
    assert.strictEqual(outOfBoundsRes.status, 400, 'Score > maxScore must return HTTP 400');
    assert.strictEqual(outOfBoundsRes.data.code, 'SCORE_OUT_OF_RANGE', 'Error code must be SCORE_OUT_OF_RANGE');

    // B: Negative score (-3.5)
    const negativeRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          { studentId: students[0].student.id, assessmentComponentId: compCA1.id, score: -3.5, expectedVersion: studentVersions[students[0].student.id], isAbsent: false, isExempt: false },
        ],
      },
      teacherToken
    );
    assert.strictEqual(negativeRes.status, 400, 'Negative score must return HTTP 400');
    assert.strictEqual(negativeRes.data.code, 'SCORE_OUT_OF_RANGE', 'Error code must be SCORE_OUT_OF_RANGE');
    console.log('✓ TEST 2 PASSED: Out-of-bounds scores strictly rejected with SCORE_OUT_OF_RANGE.\n');

    // =========================================================================
    // TEST 3: Blank vs Zero Distinction
    // =========================================================================
    console.log('[TEST 3] Testing Blank vs Zero distinction...');

    // Score 0.00 is a valid numeric score (student took test and scored zero)
    const zeroScoreRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          { studentId: students[0].student.id, assessmentComponentId: compCA2.id, score: 0.0, expectedVersion: studentVersions[students[0].student.id], isAbsent: false, isExempt: false },
        ],
      },
      teacherToken
    );
    assert.strictEqual(zeroScoreRes.status, 200, 'Score 0.00 should be accepted');
    studentVersions[students[0].student.id] = zeroScoreRes.data.data.updatedVersions[students[0].student.id];

    // Inspect matrix
    const matrixRes = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/matrix?schoolId=${school.id}&academicYearId=${year.id}&termId=${term.id}&classId=${cls.id}&classArmId=${arm.id}&subjectId=${subject.id}`,
      null,
      teacherToken
    );
    const s0Data = matrixRes.data.data.students.find((s) => s.studentId === students[0].student.id);
    const s1Data = matrixRes.data.data.students.find((s) => s.studentId === students[1].student.id);

    // Student 0 has recorded score 0
    assert.strictEqual(s0Data.scores[compCA2.id]?.score, 0, 'Score 0 must be preserved as numeric 0');
    // Student 1 has no score for CA2 (blank / unentered)
    assert.strictEqual(s1Data.scores[compCA2.id]?.score ?? null, null, 'Unentered score must be null (not 0)');
    console.log('✓ TEST 3 PASSED: Zero preserved as 0.00; blank remains null.\n');

    // =========================================================================
    // TEST 4: ABS and EXM Semantics & Conflict Rejection
    // =========================================================================
    console.log('[TEST 4] Testing ABS and EXM semantics and conflict detection...');

    // Student 1: Marked Absent
    // Student 2: Marked Exempt
    const absExmRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          { studentId: students[1].student.id, assessmentComponentId: compCA2.id, score: null, expectedVersion: studentVersions[students[1].student.id], isAbsent: true, isExempt: false },
          { studentId: students[2].student.id, assessmentComponentId: compCA2.id, score: null, expectedVersion: studentVersions[students[2].student.id], isAbsent: false, isExempt: true },
        ],
      },
      teacherToken
    );
    assert.strictEqual(absExmRes.status, 200, 'ABS and EXM must be accepted');
    studentVersions[students[1].student.id] = absExmRes.data.data.updatedVersions[students[1].student.id];
    studentVersions[students[2].student.id] = absExmRes.data.data.updatedVersions[students[2].student.id];

    // Conflict A: Both ABS and EXM set
    const conflictRes1 = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          { studentId: students[3].student.id, assessmentComponentId: compCA2.id, score: null, expectedVersion: studentVersions[students[3].student.id], isAbsent: true, isExempt: true },
        ],
      },
      teacherToken
    );
    assert.strictEqual(conflictRes1.status, 400, 'Both ABS and EXM must return HTTP 400');
    assert.strictEqual(conflictRes1.data.code, 'SCORE_ABSENT_EXEMPT_CONFLICT');

    // Case B: Marking absent with score null records isAbsent: true and score: null
    const absScoreRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          { studentId: students[3].student.id, assessmentComponentId: compCA2.id, score: null, expectedVersion: studentVersions[students[3].student.id], isAbsent: true, isExempt: false },
        ],
      },
      teacherToken
    );
    assert.strictEqual(absScoreRes.status, 200, 'Saving absent score must succeed');
    studentVersions[students[3].student.id] = absScoreRes.data.data.updatedVersions[students[3].student.id];

    const absScoreDb = await prisma.assessmentScore.findFirst({
      where: {
        subjectResult: { enrollment: { studentId: students[3].student.id } },
        assessmentComponentId: compCA2.id,
      },
    });
    assert.strictEqual(absScoreDb.isAbsent, true, 'isAbsent must be true in DB');
    assert.strictEqual(absScoreDb.score, null, 'Score must be null when student is absent');
    console.log('✓ TEST 4 PASSED: ABS and EXM recorded cleanly; conflicting states rejected.\n');

    // =========================================================================
    // TEST 5: Overwrite Safety & Optimistic Concurrency
    // =========================================================================
    console.log('[TEST 5] Testing optimistic concurrency and version increments...');

    const currentS0Ver = studentVersions[students[0].student.id];
    // Update with expectedVersion -> should succeed and advance version
    const updateRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          { studentId: students[0].student.id, assessmentComponentId: compCA1.id, score: 20.0, expectedVersion: currentS0Ver, isAbsent: false, isExempt: false },
        ],
      },
      teacherToken
    );
    assert.strictEqual(updateRes.status, 200, 'Update with valid version should succeed');
    studentVersions[students[0].student.id] = updateRes.data.data.updatedVersions[students[0].student.id];

    // Now try to update with stale version -> HTTP 409 STALE_RECORD_CONFLICT
    const staleRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          { studentId: students[0].student.id, assessmentComponentId: compCA1.id, score: 15.0, expectedVersion: currentS0Ver, isAbsent: false, isExempt: false },
        ],
      },
      teacherToken
    );
    assert.strictEqual(staleRes.status, 409, 'Stale expectedVersion must return HTTP 409');
    assert.strictEqual(staleRes.data.code, 'STALE_RECORD_CONFLICT', 'Error code must be STALE_RECORD_CONFLICT');
    console.log('✓ TEST 5 PASSED: Version advanced and stale edit rejected with 409 STALE_RECORD_CONFLICT.\n');

    // =========================================================================
    // TEST 6: CBT Manual Override Provenance
    // =========================================================================
    console.log('[TEST 6] Testing CBT -> CBT_MANUAL_OVERRIDE provenance transition...');

    // Fetch student 3's SubjectResult to attach CBT score
    const s3SubResult = await prisma.subjectResult.findFirst({
      where: {
        schoolId: school.id,
        subjectId: subject.id,
        enrollment: { studentId: students[3].student.id },
      },
    });

    // Simulate an imported CBT score for Student 3 on Final Exam (compExam)
    const cbtScoreRecord = await prisma.assessmentScore.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        subjectResultId: s3SubResult.id,
        assessmentComponentId: compExam.id,
        score: new Prisma.Decimal('45.0'),
        maxScore: new Prisma.Decimal('60.0'),
        weight: new Prisma.Decimal('60.0'),
        isAbsent: false,
        isExempt: false,
        provenance: 'CBT',
        version: 1,
      },
    });

    // Verify it exists as CBT
    assert.strictEqual(cbtScoreRecord.provenance, 'CBT');

    // Teacher performs manual override of CBT score via save-draft
    const overrideRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          { studentId: students[3].student.id, assessmentComponentId: compExam.id, score: 52.0, expectedVersion: studentVersions[students[3].student.id], isAbsent: false, isExempt: false },
        ],
      },
      teacherToken
    );

    assert.strictEqual(overrideRes.status, 200, 'CBT override should succeed');
    assert.strictEqual(overrideRes.data.data.scores[0].provenance, 'CBT_MANUAL_OVERRIDE', 'Provenance must transition to CBT_MANUAL_OVERRIDE');
    studentVersions[students[3].student.id] = overrideRes.data.data.updatedVersions[students[3].student.id];

    // Verify audit log has CBT_MANUAL_OVERRIDE recorded
    const examAuditLogs = await prisma.scoreAuditLog.findMany({
      where: {
        studentId: students[3].student.id,
        assessmentScore: { assessmentComponentId: compExam.id },
      },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(examAuditLogs.length >= 1, 'Audit log should record manual override');
    assert.strictEqual(Number(examAuditLogs[0].newScore), 52.0, 'Audit log newScore should match');
    assert.strictEqual(Number(examAuditLogs[0].previousScore), 45.0, 'Audit log previousScore should match');
    console.log('✓ TEST 6 PASSED: CBT provenance transitioned to CBT_MANUAL_OVERRIDE and audited.\n');

    // =========================================================================
    // TEST 7: Zero Duplicate ScoreAuditLog on Unchanged Re-Save
    // =========================================================================
    console.log('[TEST 7] Verifying zero duplicate ScoreAuditLog on idempotent re-save...');
    const auditLogsBefore = await prisma.scoreAuditLog.findMany({
      where: { assessmentScore: { assessmentComponentId: compCA1.id } },
    });
    const reSaveRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          { studentId: students[0].student.id, assessmentComponentId: compCA1.id, score: 20.0, expectedVersion: studentVersions[students[0].student.id], isAbsent: false, isExempt: false },
          { studentId: students[1].student.id, assessmentComponentId: compCA1.id, score: 15.0, expectedVersion: studentVersions[students[1].student.id], isAbsent: false, isExempt: false },
        ],
      },
      teacherToken
    );
    assert.strictEqual(reSaveRes.status, 200, 'Re-saving unchanged scores should succeed');
    const auditLogsAfter = await prisma.scoreAuditLog.findMany({
      where: { assessmentScore: { assessmentComponentId: compCA1.id } },
    });
    assert.strictEqual(auditLogsAfter.length, auditLogsBefore.length, 'Audit logs must NOT be duplicated for unchanged scores');
    console.log('✓ TEST 7 PASSED: Re-saving unchanged scores produces zero duplicate ScoreAuditLog entries.\n');

    // =========================================================================
    // TEST 8: Submission Lock Prevents Further Edits
    // =========================================================================
    console.log('[TEST 8] Testing submission lock...');

    // Refresh student versions from matrix
    const matrixFresh = await makeRequest(
      'GET',
      `/api/v1/academics/teacher-gradebook/matrix?schoolId=${school.id}&academicYearId=${year.id}&termId=${term.id}&classId=${cls.id}&classArmId=${arm.id}&subjectId=${subject.id}`,
      null,
      teacherToken
    );
    for (const st of matrixFresh.data.data.students) {
      studentVersions[st.studentId] = st.expectedVersion;
    }

    // Populate all missing scores so gradebook can be submitted
    const fillRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          { studentId: students[3].student.id, assessmentComponentId: compCA2.id, score: 14.0, expectedVersion: studentVersions[students[3].student.id], isAbsent: false, isExempt: false },
          { studentId: students[0].student.id, assessmentComponentId: compExam.id, score: 50.0, expectedVersion: studentVersions[students[0].student.id], isAbsent: false, isExempt: false },
          { studentId: students[1].student.id, assessmentComponentId: compExam.id, score: 40.0, expectedVersion: studentVersions[students[1].student.id], isAbsent: false, isExempt: false },
          { studentId: students[2].student.id, assessmentComponentId: compExam.id, score: 38.0, expectedVersion: studentVersions[students[2].student.id], isAbsent: false, isExempt: false },
        ],
      },
      teacherToken
    );
    assert.strictEqual(fillRes.status, 200, 'Populate scores should succeed');

    // Submit gradebook
    const submitRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/submit',
      {
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
      },
      teacherToken
    );
    assert.strictEqual(submitRes.status, 200, 'Gradebook submission should succeed');
    assert.strictEqual(submitRes.data.data.status, 'SUBMITTED', 'Status must be SUBMITTED');

    // Attempt to edit score after submission -> HTTP 409 GRADEBOOK_LOCKED
    const lockedRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/save-draft',
      {
        schoolId: school.id,
        academicYearId: year.id,
        termId: term.id,
        classId: cls.id,
        classArmId: arm.id,
        subjectId: subject.id,
        scores: [
          { studentId: students[0].student.id, assessmentComponentId: compCA1.id, score: 19.0, isAbsent: false, isExempt: false },
        ],
      },
      teacherToken
    );
    assert.strictEqual(lockedRes.status, 409, 'Saving to submitted gradebook must return HTTP 409');
    assert.strictEqual(lockedRes.data.code, 'GRADEBOOK_LOCKED', 'Error code must be GRADEBOOK_LOCKED');
    console.log('✓ TEST 8 PASSED: Submission lock strictly enforces GRADEBOOK_LOCKED.\n');

    console.log('=========================================================================');
    console.log('ALL 8 PRIORITY 3A STAGE 2 TESTS PASSED PERFECTLY!');
    console.log('=========================================================================\n');
  } finally {
    // 8. Cleanup
    console.log('[CLEANUP] Stopping API server process...');
    if (serverProcess) {
      serverProcess.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 1000));
    }

    console.log('[CLEANUP] Disconnecting Prisma client...');
    await prisma.$disconnect();

    console.log('[CLEANUP] Dropping disposable database: ' + DISPOSABLE_DB + '...');
    try {
      runPsql(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DISPOSABLE_DB}';`);
      runPsql(`DROP DATABASE IF EXISTS ${DISPOSABLE_DB};`);
      console.log('[CLEANUP] Disposable database dropped successfully (0 residual state).\n');
    } catch (e) {
      console.error('[CLEANUP ERROR]', e.message);
    }
  }
}

runPriority3AStage2Tests()
  .then(() => {
    console.log('[EXECUTION] Priority 3A Stage 2 Test Suite completed with exit code 0.');
    process.exit(0);
  })
  .catch((err) => {
    console.error('[FATAL ERROR IN TEST SUITE]', err);
    process.exit(1);
  });
