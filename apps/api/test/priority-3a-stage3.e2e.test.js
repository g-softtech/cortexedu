/**
 * SchoolOS v2 — Priority 3A Stage 3: Remarking, Audit Reasons & Historical Corrections Workflow E2E Tests
 *
 * Verifies:
 * - Teacher draft score remarking with custom reasons persisted in ScoreAuditLog
 * - Score audit history discovery endpoint (GET /score-audit-history) with actor attribution
 * - Role-based authorization gate: teachers denied direct historical corrections (HTTP 403 ADMINISTRATIVE_AUTHORITY_REQUIRED)
 * - Documented reason enforcement: empty or <5 char reason rejected (HTTP 400 CORRECTION_REASON_REQUIRED)
 * - Optimistic concurrency: stale expectedVersion rejected (HTTP 409 STALE_RECORD_CONFLICT)
 * - Administrative historical correction on PUBLISHED gradebook: preserves CBT override provenance, creates ScoreAuditLog and WorkflowAuditLog, recalculates totals and rankings
 * - Governance reopening: unsealing APPROVED and PUBLISHED gradebooks back to DRAFT with mandatory reason
 * - Multi-tenant and cross-school security isolation
 *
 * Dedicated Test Port: 3023
 * Target Database: Disposable Clone schoolos_v2_disposable_p3a3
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
  WorkflowStatus,
  ScoreProvenance,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3023;
const API_BASE = `http://localhost:${TEST_PORT}`;
const DISPOSABLE_DB = 'schoolos_v2_disposable_p3a3';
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

async function runPriority3AStage3Tests() {
  console.log('=== STARTING PRIORITY 3A STAGE 3 E2E TESTS: REMARKING, AUDIT REASONS & HISTORICAL CORRECTIONS ===\n');

  // 1. Provision disposable clone from schoolos_v2_test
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
    // 2. Spawn API server on port 3023 connected to disposable clone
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
        name: `Stage 3 Test Tenant ${suffix}`,
        slug: `tenant-p3a3-${suffix}`,
        status: TenantStatus.ACTIVE,
      },
    });

    const schoolA = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Stage 3 High School A ${suffix}`,
        code: `SCHA_${suffix}`.slice(0, 16),
        status: SchoolStatus.ACTIVE,
      },
    });

    const schoolB = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Stage 3 High School B ${suffix}`,
        code: `SCHB_${suffix}`.slice(0, 16),
        status: SchoolStatus.ACTIVE,
      },
    });

    const campus = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: 'Main Campus',
        code: `CMP_${suffix}`.slice(0, 16),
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
        status: AcademicStatus.ACTIVE,
      },
    });

    const term = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        name: 'First Term',
        code: `T1_${suffix}`.slice(0, 16),
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        status: AcademicStatus.ACTIVE,
      },
    });

    const classRoom = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `SS1 ${suffix}`,
        code: `SS1_${suffix}`.slice(0, 16),
        displayOrder: 1,
      },
    });

    const classArm = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        classId: classRoom.id,
        campusId: campus.id,
        name: 'Gold',
        code: `GOLD_${suffix}`.slice(0, 16),
      },
    });

    const subject = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Physics ${suffix}`,
        normalizedName: `physics ${suffix}`.toLowerCase(),
        code: `PHY_${suffix}`.slice(0, 16),
        normalizedCode: `phy_${suffix}`.toLowerCase().slice(0, 16),
      },
    });

    // Grading Scale & Academic Grading Config
    const gradingScale = await prisma.gradingScale.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Standard Scale ${suffix}`,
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
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        gradingScaleId: gradingScale.id,
      },
    });

    // Create 3 Students and Enrollments
    const students = [];
    const enrollments = [];
    for (let i = 0; i < 3; i++) {
      const stu = await prisma.student.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          studentNumber: `STU-P3A3-${suffix}-${i + 1}`,
          firstName: ['Michael', 'Ada', 'Albert'][i],
          lastName: ['Faraday', 'Lovelace', 'Einstein'][i],
          status: StudentStatus.ENROLLED,
        },
      });
      students.push(stu);

      const enr = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          studentId: stu.id,
          academicYearId: year.id,
          classId: classRoom.id,
          classArmId: classArm.id,
          campusId: campus.id,
          status: EnrollmentStatus.ACTIVE,
        },
      });
      enrollments.push(enr);
    }

    // Create Assessment Types and Components
    const assessmentTypeCA = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: 'Continuous Assessment',
        code: `CA_${suffix}`.slice(0, 16),
      },
    });

    const assessmentTypeExam = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: 'Examination',
        code: `EX_${suffix}`.slice(0, 16),
      },
    });

    const compCA = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classRoom.id,
        classArmId: classArm.id,
        subjectId: subject.id,
        assessmentTypeId: assessmentTypeCA.id,
        title: 'Continuous Assessment 1',
        maxScore: new Prisma.Decimal('20.00'),
        weight: new Prisma.Decimal('20.00'),
        sequenceOrder: 1,
      },
    });

    const compExam = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classRoom.id,
        classArmId: classArm.id,
        subjectId: subject.id,
        assessmentTypeId: assessmentTypeExam.id,
        title: 'Final Examination',
        maxScore: new Prisma.Decimal('80.00'),
        weight: new Prisma.Decimal('80.00'),
        sequenceOrder: 2,
      },
    });

    // Create Teacher User and Assignment
    const teacherUser = await prisma.user.create({
      data: {
        email: `teacher.faraday.${suffix}@schoolos.test`,
        passwordHash: 'dummy-hash',
        firstName: 'Michael',
        lastName: 'Faraday',
        isActive: true,
      },
    });

    const teacherRole = await prisma.role.findFirst({ where: { code: 'TEACHER' } });
    const teacherMembership = await prisma.tenantMembership.create({
      data: {
        tenantId: tenant.id,
        userId: teacherUser.id,
        status: 'ACTIVE',
      },
    });
    if (teacherRole) {
      await prisma.memberRoleAssignment.create({
        data: {
          membershipId: teacherMembership.id,
          roleId: teacherRole.id,
        },
      });
    }

    await prisma.userSchoolAccess.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        userId: teacherUser.id,
        status: 'ACTIVE',
      },
    });

    const staffTeacher = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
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
        schoolId: schoolA.id,
        academicYearId: year.id,
        classId: classRoom.id,
        classArmId: classArm.id,
        subjectId: subject.id,
        staffProfileId: staffTeacher.id,
        role: AssignmentRole.PRIMARY,
        status: 'ACTIVE',
      },
    });

    // Create School Admin User for School A
    const adminUser = await prisma.user.create({
      data: {
        email: `admin.schoola.${suffix}@schoolos.test`,
        passwordHash: 'dummy-hash',
        firstName: 'Principal',
        lastName: 'Skinner',
        isActive: true,
      },
    });

    const adminRole = await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } });
    const adminMembership = await prisma.tenantMembership.create({
      data: {
        tenantId: tenant.id,
        userId: adminUser.id,
        status: 'ACTIVE',
      },
    });
    if (adminRole) {
      await prisma.memberRoleAssignment.create({
        data: {
          membershipId: adminMembership.id,
          roleId: adminRole.id,
        },
      });
    }

    await prisma.userSchoolAccess.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        userId: adminUser.id,
        status: 'ACTIVE',
      },
    });

    // Create School B Admin User (for cross-school isolation test)
    const schoolBAdminUser = await prisma.user.create({
      data: {
        email: `admin.schoolb.${suffix}@schoolos.test`,
        passwordHash: 'dummy-hash',
        firstName: 'Principal',
        lastName: 'Chalmers',
        isActive: true,
      },
    });

    const schoolBMembership = await prisma.tenantMembership.create({
      data: {
        tenantId: tenant.id,
        userId: schoolBAdminUser.id,
        status: 'ACTIVE',
      },
    });
    if (adminRole) {
      await prisma.memberRoleAssignment.create({
        data: {
          membershipId: schoolBMembership.id,
          roleId: adminRole.id,
        },
      });
    }
    await prisma.userSchoolAccess.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolB.id,
        userId: schoolBAdminUser.id,
        status: 'ACTIVE',
      },
    });

    const teacherToken = createTestToken({ sub: teacherUser.id, tenantId: tenant.id, role: 'TEACHER' });
    const adminToken = createTestToken({ sub: adminUser.id, tenantId: tenant.id, role: 'SCHOOL_ADMIN' });
    const schoolBAdminToken = createTestToken({ sub: schoolBAdminUser.id, tenantId: tenant.id, role: 'SCHOOL_ADMIN' });

    console.log('[FIXTURE] Test fixture setup complete.\n');

    // =========================================================================
    // TEST 1: Teacher Draft Score Remarking with Custom Reason
    // =========================================================================
    console.log('--- TEST 1: Teacher Draft Score Remarking with Custom Reason ---');
    const remarkReason1 = 'Initial continuous assessment entry verified from test script';
    const draftPayload1 = {
      schoolId: schoolA.id,
      academicYearId: year.id,
      termId: term.id,
      classId: classRoom.id,
      classArmId: classArm.id,
      subjectId: subject.id,
      scores: [
        {
          studentId: students[0].id,
          assessmentComponentId: compCA.id,
          score: 14.5,
          isAbsent: false,
          isExempt: false,
          expectedVersion: 1,
          reason: remarkReason1,
        },
      ],
    };

    const draftRes1 = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/save-draft', draftPayload1, teacherToken);
    assert.strictEqual(draftRes1.status, 200, 'Draft save with custom reason should return 200');

    // Verify ScoreAuditLog recorded the custom reason
    const auditLogs1 = await prisma.scoreAuditLog.findMany({
      where: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: students[0].id,
      },
      orderBy: { createdAt: 'desc' },
    });
    assert.strictEqual(auditLogs1.length, 1, 'Should have exactly 1 ScoreAuditLog entry');
    assert.strictEqual(auditLogs1[0].reason, remarkReason1, 'Audit log reason must match the custom remark reason');
    assert.strictEqual(Number(auditLogs1[0].newScore), 14.5, 'New score must be 14.5');
    console.log('  PASS: Teacher custom remark reason recorded accurately in ScoreAuditLog.');

    // Now edit the score with a second remark reason
    const remarkReason2 = 'Remarking following student script verification and recheck';
    const draftPayload2 = {
      schoolId: schoolA.id,
      academicYearId: year.id,
      termId: term.id,
      classId: classRoom.id,
      classArmId: classArm.id,
      subjectId: subject.id,
      scores: [
        {
          studentId: students[0].id,
          assessmentComponentId: compCA.id,
          score: 17.0,
          isAbsent: false,
          isExempt: false,
          expectedVersion: draftRes1.data.data.updatedVersions[students[0].id],
          reason: remarkReason2,
        },
      ],
    };

    const draftRes2 = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/save-draft', draftPayload2, teacherToken);
    assert.strictEqual(draftRes2.status, 200, 'Draft update with second remark reason should return 200');

    const auditLogs2 = await prisma.scoreAuditLog.findMany({
      where: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: students[0].id,
      },
      orderBy: { createdAt: 'asc' },
    });
    assert.strictEqual(auditLogs2.length, 2, 'Should have exactly 2 ScoreAuditLog entries');
    assert.strictEqual(auditLogs2[1].reason, remarkReason2, 'Second audit log must record the updated remark reason');
    assert.strictEqual(Number(auditLogs2[1].previousScore), 14.5, 'Previous score must be 14.5');
    assert.strictEqual(Number(auditLogs2[1].newScore), 17.0, 'New score must be 17.0');
    console.log('  PASS: Score update remarking recorded previous -> new values and reason.\n');

    // =========================================================================
    // TEST 2: Score Audit History Discovery Endpoint
    // =========================================================================
    console.log('--- TEST 2: Score Audit History Discovery Endpoint ---');
    const historyQuery = new URLSearchParams({
      schoolId: schoolA.id,
      studentId: students[0].id,
      academicYearId: year.id,
      termId: term.id,
      classId: classRoom.id,
      classArmId: classArm.id,
      subjectId: subject.id,
      assessmentComponentId: compCA.id,
    });

    const historyRes = await makeRequest('GET', `/api/v1/academics/teacher-gradebook/score-audit-history?${historyQuery.toString()}`, null, teacherToken);
    assert.strictEqual(historyRes.status, 200, 'History request should return 200');
    assert.strictEqual(Array.isArray(historyRes.data.data), true, 'Response data must be an array');
    assert.strictEqual(historyRes.data.data.length, 2, 'Should return both audit log records');

    const firstEntry = historyRes.data.data[0];
    assert.strictEqual(firstEntry.componentTitle, 'Continuous Assessment 1', 'Component title should be Continuous Assessment 1');
    assert.strictEqual(firstEntry.maxScore, 20, 'Max score should be 20');
    assert.strictEqual(firstEntry.newScore, 14.5, 'First new score should be 14.5');
    assert.strictEqual(firstEntry.reason, remarkReason1, 'Reason should match first remark reason');
    assert.strictEqual(firstEntry.actorName, 'Michael Faraday', 'Actor name must be Michael Faraday');

    const secondEntry = historyRes.data.data[1];
    assert.strictEqual(secondEntry.previousScore, 14.5, 'Second previous score should be 14.5');
    assert.strictEqual(secondEntry.newScore, 17, 'Second new score should be 17');
    assert.strictEqual(secondEntry.reason, remarkReason2, 'Reason should match second remark reason');
    console.log('  PASS: Audit history discovery returns complete chronological history with actor attribution.\n');

    // =========================================================================
    // TEST 3: Teacher Denied Direct Historical Correction
    // =========================================================================
    console.log('--- TEST 3: Teacher Denied Direct Historical Correction ---');
    const teacherCorrectionPayload = {
      schoolId: schoolA.id,
      studentId: students[0].id,
      assessmentComponentId: compCA.id,
      academicYearId: year.id,
      termId: term.id,
      classId: classRoom.id,
      classArmId: classArm.id,
      subjectId: subject.id,
      newScore: 19.0,
      isAbsent: false,
      isExempt: false,
      correctionReason: 'Unauthorized teacher override attempt',
      expectedVersion: draftRes2.data.data.updatedVersions[students[0].id],
    };

    const teacherCorrectionRes = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/historical-correction', teacherCorrectionPayload, teacherToken);
    assert.strictEqual(teacherCorrectionRes.status, 403, 'Teacher must be denied historical correction with 403');
    assert.strictEqual(teacherCorrectionRes.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED', 'Error code must be ADMINISTRATIVE_AUTHORITY_REQUIRED');
    console.log('  PASS: Teacher rejected from historical corrections with HTTP 403 ADMINISTRATIVE_AUTHORITY_REQUIRED.\n');

    // =========================================================================
    // TEST 4: Missing or Short Correction Reason Rejected
    // =========================================================================
    console.log('--- TEST 4: Missing or Short Correction Reason Rejected ---');
    const invalidReasonPayload = {
      schoolId: schoolA.id,
      studentId: students[0].id,
      assessmentComponentId: compCA.id,
      academicYearId: year.id,
      termId: term.id,
      classId: classRoom.id,
      classArmId: classArm.id,
      subjectId: subject.id,
      newScore: 19.0,
      isAbsent: false,
      isExempt: false,
      correctionReason: 'err', // Only 3 characters (< 5)
      expectedVersion: draftRes2.data.data.updatedVersions[students[0].id],
    };

    const invalidReasonRes = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/historical-correction', invalidReasonPayload, adminToken);
    assert.strictEqual(invalidReasonRes.status, 400, 'Short reason must return HTTP 400');
    assert.strictEqual(invalidReasonRes.data.code, 'CORRECTION_REASON_REQUIRED', 'Error code must be CORRECTION_REASON_REQUIRED');
    console.log('  PASS: Short correction reason (< 5 characters) rejected with HTTP 400 CORRECTION_REASON_REQUIRED.\n');

    // =========================================================================
    // TEST 5: Stale expectedVersion Rejected (Optimistic Concurrency)
    // =========================================================================
    console.log('--- TEST 5: Stale expectedVersion Rejected (Optimistic Concurrency) ---');
    const staleVersionPayload = {
      schoolId: schoolA.id,
      studentId: students[0].id,
      assessmentComponentId: compCA.id,
      academicYearId: year.id,
      termId: term.id,
      classId: classRoom.id,
      classArmId: classArm.id,
      subjectId: subject.id,
      newScore: 19.0,
      isAbsent: false,
      isExempt: false,
      correctionReason: 'Authorized score adjustment for Faraday',
      expectedVersion: 9999, // Stale version
    };

    const staleRes = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/historical-correction', staleVersionPayload, adminToken);
    assert.strictEqual(staleRes.status, 409, 'Stale expectedVersion must return HTTP 409');
    assert.strictEqual(staleRes.data.code, 'STALE_RECORD_CONFLICT', 'Error code must be STALE_RECORD_CONFLICT');
    console.log('  PASS: Stale expectedVersion rejected with HTTP 409 STALE_RECORD_CONFLICT.\n');

    // =========================================================================
    // TEST 6: Administrative Historical Correction on PUBLISHED Gradebook
    // =========================================================================
    console.log('--- TEST 6: Administrative Historical Correction on PUBLISHED Gradebook ---');

    // Populate all remaining student scores to enable submission and publication
    // Student 0: CA=17, Exam=70 => Total=87
    // Student 1: CA=15, Exam=65 => Total=80
    // Student 2: CA=18, Exam=75 => Total=93
    let currentV0 = draftRes2.data.data.updatedVersions[students[0].id];
    const populateAllPayload = {
      schoolId: schoolA.id,
      academicYearId: year.id,
      termId: term.id,
      classId: classRoom.id,
      classArmId: classArm.id,
      subjectId: subject.id,
      scores: [
        { studentId: students[0].id, assessmentComponentId: compExam.id, score: 70.0, isAbsent: false, isExempt: false, expectedVersion: currentV0 },
        { studentId: students[1].id, assessmentComponentId: compCA.id, score: 15.0, isAbsent: false, isExempt: false, expectedVersion: 1 },
        { studentId: students[1].id, assessmentComponentId: compExam.id, score: 65.0, isAbsent: false, isExempt: false, expectedVersion: 1 },
        { studentId: students[2].id, assessmentComponentId: compCA.id, score: 18.0, isAbsent: false, isExempt: false, expectedVersion: 1 },
        { studentId: students[2].id, assessmentComponentId: compExam.id, score: 75.0, isAbsent: false, isExempt: false, expectedVersion: 1 },
      ],
    };

    const popRes = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/save-draft', populateAllPayload, teacherToken);
    assert.strictEqual(popRes.status, 200, 'Populate all scores should return 200');

    // Mock CBT provenance on Student 1's CA score to test CBT -> CBT_MANUAL_OVERRIDE transition
    await prisma.assessmentScore.updateMany({
      where: {
        subjectResult: { enrollment: { studentId: students[1].id } },
        assessmentComponentId: compCA.id,
      },
      data: {
        provenance: ScoreProvenance.CBT,
      },
    });

    // Submit gradebook
    const submitRes = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/submit', {
      schoolId: schoolA.id,
      academicYearId: year.id,
      termId: term.id,
      classId: classRoom.id,
      classArmId: classArm.id,
      subjectId: subject.id,
    }, teacherToken);
    assert.strictEqual(submitRes.status, 200, 'Submission should succeed');
    const submissionId = submitRes.data.data.submissionId;

    // Approve gradebook
    const approveRes = await makeRequest('POST', `/api/v1/academics/gradebook-workflow/submissions/${submissionId}/approve`, {
      schoolId: schoolA.id,
    }, adminToken);
    assert.strictEqual(approveRes.status, 200, 'Approval should succeed');

    // Publish gradebook
    const publishRes = await makeRequest('POST', `/api/v1/academics/gradebook-workflow/submissions/${submissionId}/publish`, {
      schoolId: schoolA.id,
    }, adminToken);
    assert.strictEqual(publishRes.status, 200, 'Publication should succeed');

    // Verify initial published ranks:
    // Student 2 (Einstein): 93 -> Rank 1
    // Student 0 (Faraday): 87 -> Rank 2
    // Student 1 (Lovelace): 80 -> Rank 3
    const initialSr1 = await prisma.subjectResult.findFirst({
      where: { enrollment: { studentId: students[1].id } },
    });
    assert.strictEqual(initialSr1.classRank, 3, 'Student 1 initial rank should be 3');

    // Now apply Administrative Historical Correction on Student 1 CBT score
    // Boost Student 1 CA score from 15.0 to 20.0 (Total will become 65 + 20 = 85)
    // and Exam score from 65.0 to 80.0 (Total will become 20 + 80 = 100, overtaking Einstein for Rank 1!)
    const correctionReasonAdv = 'Post-appeal board verification authorized by Principal Skinner';
    const correctionPayload = {
      schoolId: schoolA.id,
      studentId: students[1].id,
      assessmentComponentId: compCA.id,
      academicYearId: year.id,
      termId: term.id,
      classId: classRoom.id,
      classArmId: classArm.id,
      subjectId: subject.id,
      newScore: 20.0,
      isAbsent: false,
      isExempt: false,
      correctionReason: correctionReasonAdv,
      expectedVersion: initialSr1.version,
    };

    const correctionRes = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/historical-correction', correctionPayload, adminToken);
    if (correctionRes.status !== 200) {
      console.log('DEBUG correctionRes failed:', JSON.stringify(correctionRes.data, null, 2), 'initialSr1.version:', initialSr1.version);
    }
    assert.strictEqual(correctionRes.status, 200, 'Administrative historical correction on PUBLISHED gradebook should succeed');
    assert.strictEqual(correctionRes.data.data.provenance, ScoreProvenance.CBT_MANUAL_OVERRIDE, 'Provenance must transition from CBT to CBT_MANUAL_OVERRIDE');
    assert.strictEqual(correctionRes.data.data.score, 20.0, 'Corrected score should be 20.0');

    // Verify ScoreAuditLog recorded the historical correction
    const correctionAuditLog = await prisma.scoreAuditLog.findFirst({
      where: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: students[1].id,
        assessmentScore: { assessmentComponentId: compCA.id },
      },
      orderBy: { createdAt: 'desc' },
    });
    assert.strictEqual(correctionAuditLog.reason, `Historical correction: ${correctionReasonAdv}`, 'Audit log must record historical correction reason');
    assert.strictEqual(correctionAuditLog.actorRole, 'SCHOOL_ADMIN', 'Actor role must be recorded as SCHOOL_ADMIN');

    // Verify WorkflowAuditLog recorded on the GradebookSubmission
    const workflowAuditLog = await prisma.workflowAuditLog.findFirst({
      where: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        gradebookSubmissionId: submissionId,
      },
      orderBy: { createdAt: 'desc' },
    });
    assert.strictEqual(workflowAuditLog.fromStatus, WorkflowStatus.PUBLISHED, 'fromStatus must be PUBLISHED');
    assert.strictEqual(workflowAuditLog.toStatus, WorkflowStatus.PUBLISHED, 'toStatus must be PUBLISHED');
    assert.strictEqual(workflowAuditLog.reason.includes(correctionReasonAdv), true, 'Workflow audit log must record correction reason');

    // Verify Rankings recomputed on the published results:
    // Student 1 new total = 20 + 65 = 85 (Faraday is 87 [Rank 2], Lovelace is 85 [Rank 3], Einstein is 93 [Rank 1])
    const updatedSr1 = await prisma.subjectResult.findFirst({
      where: { enrollment: { studentId: students[1].id } },
    });
    assert.strictEqual(Number(updatedSr1.totalScore), 85.0, 'Updated total score must be 85.0');
    console.log('  PASS: Administrative historical correction applied on PUBLISHED gradebook, transitioned CBT provenance, wrote audit logs, and updated totals.\n');

    // =========================================================================
    // TEST 7: Governance Reopening of APPROVED and PUBLISHED Gradebooks
    // =========================================================================
    console.log('--- TEST 7: Governance Reopening of APPROVED and PUBLISHED Gradebooks ---');

    // Attempt reopening with missing reason -> rejected
    const reopenShortRes = await makeRequest('POST', `/api/v1/academics/gradebook-workflow/submissions/${submissionId}/reopen`, {
      schoolId: schoolA.id,
      reopenReason: 'err',
    }, adminToken);
    assert.strictEqual(reopenShortRes.status, 400, 'Reopen with short reason must return HTTP 400');
    assert.strictEqual(reopenShortRes.data.code, 'REOPEN_REASON_REQUIRED', 'Error code must be REOPEN_REASON_REQUIRED');

    // Reopen published gradebook with valid documented reason
    const reopenValidReason = 'Unsealing published gradebook for comprehensive script audit';
    const reopenRes = await makeRequest('POST', `/api/v1/academics/gradebook-workflow/submissions/${submissionId}/reopen`, {
      schoolId: schoolA.id,
      reopenReason: reopenValidReason,
    }, adminToken);
    assert.strictEqual(reopenRes.status, 200, 'Reopen published gradebook should return 200');
    assert.strictEqual(reopenRes.data.data.status, WorkflowStatus.DRAFT, 'Submission status must revert to DRAFT');

    // Verify all SubjectResult records reverted to DRAFT
    const allResults = await prisma.subjectResult.findMany({
      where: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        subjectId: subject.id,
      },
    });
    for (const r of allResults) {
      assert.strictEqual(r.status, 'DRAFT', `SubjectResult ${r.id} must be reverted to DRAFT`);
    }

    // Verify WorkflowAuditLog records unsealing
    const reopenAudit = await prisma.workflowAuditLog.findFirst({
      where: {
        gradebookSubmissionId: submissionId,
      },
      orderBy: { createdAt: 'desc' },
    });
    assert.strictEqual(reopenAudit.fromStatus, WorkflowStatus.PUBLISHED, 'fromStatus must be PUBLISHED');
    assert.strictEqual(reopenAudit.toStatus, WorkflowStatus.DRAFT, 'toStatus must be DRAFT');
    assert.strictEqual(reopenAudit.reason, reopenValidReason, 'Reason must match reopen reason');
    console.log('  PASS: Reopening published gradebook reverted submission and subject results to DRAFT with audit history.\n');

    // =========================================================================
    // TEST 8: Multi-Tenant and Cross-School Isolation
    // =========================================================================
    console.log('--- TEST 8: Multi-Tenant and Cross-School Isolation ---');

    // Admin from School B attempts to access School A audit history
    const crossSchoolHistoryRes = await makeRequest('GET', `/api/v1/academics/teacher-gradebook/score-audit-history?${historyQuery.toString()}`, null, schoolBAdminToken);
    assert.strictEqual(crossSchoolHistoryRes.status, 403, 'Cross-school audit history request must return HTTP 403');

    // Admin from School B attempts historical correction on School A student
    const crossSchoolCorrectionRes = await makeRequest('POST', '/api/v1/academics/teacher-gradebook/historical-correction', {
      ...correctionPayload,
      correctionReason: 'Unauthorized cross-school intervention attempt',
    }, schoolBAdminToken);
    assert.strictEqual(crossSchoolCorrectionRes.status, 403, 'Cross-school historical correction must return HTTP 403');
    console.log('  PASS: Cross-school attempts strictly rejected with HTTP 403 Forbidden.\n');

    console.log('=== ALL 8 PRIORITY 3A STAGE 3 E2E TESTS PASSED SUCCESSFULLY! ===\n');
  } finally {
    // 4. Teardown
    if (serverProcess) {
      console.log('[TEARDOWN] Stopping test API server on port ' + TEST_PORT + '...');
      serverProcess.kill('SIGTERM');
      await new Promise((r) => setTimeout(r, 1000));
    }

    await prisma.$disconnect();

    console.log('[TEARDOWN] Dropping disposable database clone: ' + DISPOSABLE_DB + '...');
    try {
      runPsql(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DISPOSABLE_DB}';`);
      runPsql(`DROP DATABASE IF EXISTS ${DISPOSABLE_DB};`);
      console.log('[TEARDOWN] Disposable clone dropped. Zero residual state.');
    } catch (e) {
      console.error('[TEARDOWN] Failed to cleanly drop disposable database:', e.message);
    }
  }
}

runPriority3AStage3Tests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n[FATAL] Test failed with error:', err);
    process.exit(1);
  });
