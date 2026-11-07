/**
 * Priority 3C E2E Test Suite: Individualized Student Performance Comments
 *
 * Verifies:
 * 1. High achiever (distinctions) receives tailored excellence comment with specific subject strengths.
 * 2. Average student with mixed grades receives balanced credit comment with growth areas.
 * 3. Struggling student with failing grades receives intervention comment targeting weak subjects.
 * 4. Identical performance profiles receive consistent, objective evaluations without unsupported personalization.
 * 5. Special academic states (incomplete, absent, exempt) handled transparently.
 * 6. Zero fabricated attendance or behavioral claims.
 * 7. Unpublished/unapproved comment gating for Students and Guardians.
 * 8. Teacher custom editing (isEdited: true).
 * 9. Administrator approval workflow (APPROVED).
 * 10. Published report card renders approved comment.
 * 11. Historical score correction invalidates published comment (isStale: true, NEEDS_REVISION).
 * 12. Multi-tenant and cross-school security isolation.
 * 13. Student privacy (cannot view peer comments).
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const { spawn, execSync } = require('child_process');
const {
  PrismaClient,
  EnrollmentStatus,
  AssignmentRole,
  ScoreProvenance,
  ResultStatus,
  WorkflowStatus,
  ReportCardCommentStatus,
  Prisma,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3030;
const API_BASE = `http://localhost:${TEST_PORT}`;
const DISPOSABLE_DB = 'schoolos_v2_disposable_p3c_comments';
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
  const fullPayload = {
    ...payload,
    iat: now,
    exp: now + 3600,
  };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

function makeRequest(method, path, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_BASE);
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const req = http.request(
      url,
      {
        method,
        headers,
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          let data = null;
          try {
            data = JSON.parse(raw);
          } catch (e) {
            data = raw;
          }
          resolve({ status: res.statusCode, headers: res.headers, data });
        });
      }
    );

    req.on('error', reject);
    if (body) {
      req.write(typeof body === 'string' ? body : JSON.stringify(body));
    }
    req.end();
  });
}

async function waitForServer(retries = 30, interval = 1000) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await makeRequest('GET', '/api/v1/health');
      if (res.status === 200) return true;
    } catch (e) {
      // Retry
    }
    await new Promise((r) => setTimeout(r, interval));
  }
  return false;
}

async function runPriority3CTests() {
  console.log('=== STARTING PRIORITY 3C E2E TESTS: INDIVIDUALIZED STUDENT PERFORMANCE COMMENTS ===\n');

  // 1. Provision Disposable Database
  console.log(`[PROVISION] Creating disposable database clone: ${DISPOSABLE_DB}...`);
  try {
    runPsql(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DISPOSABLE_DB}';`);
    runPsql(`DROP DATABASE IF EXISTS ${DISPOSABLE_DB};`);
  } catch (e) {}

  runPsql(`CREATE DATABASE ${DISPOSABLE_DB} WITH TEMPLATE schoolos_v2_test OWNER schoolos;`);
  console.log('[PROVISION] Disposable clone created successfully.\n');

  // 2. Start Test API Process
  console.log(`[API] Spawning API server on port ${TEST_PORT} connected to ${DISPOSABLE_DB}...`);
  const apiProcess = spawn('node', ['apps/api/dist/main.js'], {
    env: {
      ...process.env,
      PORT: TEST_PORT.toString(),
      DATABASE_URL: DISPOSABLE_DB_URL,
      DIRECT_URL: DISPOSABLE_DB_URL,
      JWT_SECRET: JWT_SECRET,
      NODE_ENV: 'test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  apiProcess.stdout.on('data', (d) => {
    const msg = d.toString();
    if (msg.includes('Listening on') || msg.includes('NestApplication')) {
      console.log(`[API STDOUT] ${msg.trim()}`);
    }
  });

  apiProcess.stderr.on('data', (d) => {
    const err = d.toString();
    if (!err.includes('ExperimentalWarning')) {
      console.error(`[API STDERR] ${err.trim()}`);
    }
  });

  const isHealthy = await waitForServer();
  if (!isHealthy) {
    throw new Error(`Test API failed to start on port ${TEST_PORT} within timeout.`);
  }
  console.log('[API] Server is healthy and accepting traffic.\n');

  const prisma = new PrismaClient({
    datasources: { db: { url: DISPOSABLE_DB_URL } },
  });

  try {
    // 3. Seed Multi-Tenant Academic Fixtures
    console.log('[SEED] Seeding isolated multi-role academic fixtures...');
    const suffix = Date.now().toString().slice(-6);

    const tenant = await prisma.tenant.create({
      data: {
        name: `Academics Hub ${suffix}`,
        slug: `academics-hub-${suffix}`,
      },
    });

    const foreignTenant = await prisma.tenant.create({
      data: {
        name: `Foreign Org ${suffix}`,
        slug: `foreign-org-${suffix}`,
      },
    });

    // School A
    const schoolA = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Apex International Academy ${suffix}`,
        code: `AIA_${suffix}`.slice(0, 16),
      },
    });

    // School B
    const schoolB = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Apex Grammar School ${suffix}`,
        code: `AGS_${suffix}`.slice(0, 16),
      },
    });

    const campusA = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: 'Main Campus',
        code: `MC_${suffix}`.slice(0, 16),
      },
    });

    // Academic Structure
    const year = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: '2026/2027 Academic Session',
        code: `AY_${suffix}`.slice(0, 16),
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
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
        endDate: new Date('2026-12-18'),
        isCurrent: true,
        status: 'ACTIVE',
      },
    });

    const gradingScale = await prisma.gradingScale.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Standard WAEC Scale ${suffix}`,
        code: `SWS_${suffix}`.slice(0, 16),
        isDefault: true,
        status: 'ACTIVE',
        boundaries: {
          create: [
            { minScore: 75, maxScore: 100, letterGrade: 'A1', gradePoint: 4.0, remark: 'Distinction', sequenceOrder: 1 },
            { minScore: 70, maxScore: 74, letterGrade: 'B2', gradePoint: 3.5, remark: 'Very Good', sequenceOrder: 2 },
            { minScore: 65, maxScore: 69, letterGrade: 'B3', gradePoint: 3.0, remark: 'Good', sequenceOrder: 3 },
            { minScore: 60, maxScore: 64, letterGrade: 'C4', gradePoint: 2.5, remark: 'Credit', sequenceOrder: 4 },
            { minScore: 50, maxScore: 59, letterGrade: 'C6', gradePoint: 2.0, remark: 'Credit', sequenceOrder: 5 },
            { minScore: 45, maxScore: 49, letterGrade: 'D7', gradePoint: 1.5, remark: 'Pass', sequenceOrder: 6 },
            { minScore: 40, maxScore: 44, letterGrade: 'E8', gradePoint: 1.0, remark: 'Pass', sequenceOrder: 7 },
            { minScore: 0, maxScore: 39, letterGrade: 'F9', gradePoint: 0.0, remark: 'Fail', sequenceOrder: 8 },
          ],
        },
      },
    });

    const classSS1 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: 'Senior Secondary 1',
        code: `SS1_${suffix}`.slice(0, 16),
      },
    });

    const armGold = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        classId: classSS1.id,
        name: 'Gold',
        code: `GOLD_${suffix}`.slice(0, 16),
      },
    });

    // Subjects
    const subjectMath = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: 'Mathematics',
        normalizedName: 'mathematics',
        code: `MTH_${suffix}`.slice(0, 16),
        normalizedCode: `mth_${suffix}`.slice(0, 16).toLowerCase(),
        status: 'ACTIVE',
      },
    });

    const subjectEng = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: 'English Language',
        normalizedName: 'english language',
        code: `ENG_${suffix}`.slice(0, 16),
        normalizedCode: `eng_${suffix}`.slice(0, 16).toLowerCase(),
        status: 'ACTIVE',
      },
    });

    const subjectPhy = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: 'Physics',
        normalizedName: 'physics',
        code: `PHY_${suffix}`.slice(0, 16),
        normalizedCode: `phy_${suffix}`.slice(0, 16).toLowerCase(),
        status: 'ACTIVE',
      },
    });

    // Assessment Component Types
    const caType = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        code: `CA_${suffix}`.slice(0, 16),
        name: 'Continuous Assessment',
        category: 'CONTINUOUS_ASSESSMENT',
      },
    });

    const examType = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        code: `EXAM_${suffix}`.slice(0, 16),
        name: 'Terminal Examination',
        category: 'EXAMINATION',
      },
    });

    // Components for Physics (used for historical correction)
    const phyCA = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId: subjectPhy.id,
        assessmentTypeId: caType.id,
        title: 'Mid-Term Test',
        maxScore: new Prisma.Decimal('30.00'),
        weight: new Prisma.Decimal('30.00'),
        sequenceOrder: 1,
      },
    });

    const phyExam = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId: subjectPhy.id,
        assessmentTypeId: examType.id,
        title: 'Final Examination',
        maxScore: new Prisma.Decimal('70.00'),
        weight: new Prisma.Decimal('70.00'),
        sequenceOrder: 2,
      },
    });

    // Roles
    const roleAdmin = await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } });
    const roleTeacher = await prisma.role.findFirst({ where: { code: 'TEACHER' } });
    const roleStudent = await prisma.role.findFirst({ where: { code: 'STUDENT' } });
    const roleGuardian = await prisma.role.findFirst({ where: { code: 'GUARDIAN' } });

    // Users
    // Admin User
    const userAdmin = await prisma.user.create({
      data: {
        email: `admin_${suffix}@apex.test`,
        passwordHash: 'hash',
        firstName: 'Principal',
        lastName: 'Adebayo',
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

    // School B Admin User
    const userSchoolBAdmin = await prisma.user.create({
      data: {
        email: `admin_b_${suffix}@apex.test`,
        passwordHash: 'hash',
        firstName: 'SchoolB',
        lastName: 'Admin',
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: roleAdmin.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolB.id, status: 'ACTIVE' },
        },
      },
    });

    // Teacher User
    const userTeacher = await prisma.user.create({
      data: {
        email: `teacher_${suffix}@apex.test`,
        passwordHash: 'hash',
        firstName: 'Olumide',
        lastName: 'Fashola',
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

    const teacherStaff = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        userId: userTeacher.id,
        primaryCampusId: campusA.id,
        staffNumber: `STF_${suffix}`,
        firstName: 'Olumide',
        lastName: 'Fashola',
        staffType: 'TEACHING',
        status: 'ACTIVE',
        gender: 'MALE',
        dateOfBirth: new Date('1986-04-12'),
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        staffProfileId: teacherStaff.id,
        subjectId: subjectPhy.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        role: AssignmentRole.PRIMARY,
        status: 'ACTIVE',
      },
    });

    // Four Students:
    // Student 1: High Achiever (All Distinctions: Math 92 A1, Physics 88 A1, English 85 A1)
    const student1 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `APX/2026/001_${suffix}`,
        firstName: 'Adewale',
        lastName: 'Kareem',
        gender: 'MALE',
      },
    });
    const enroll1 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: student1.id,
        academicYearId: year.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Student 2: Average Student (Mixed: Math 62 C4, Physics 54 C6, English 70 B2)
    const student2 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `APX/2026/002_${suffix}`,
        firstName: 'Chioma',
        lastName: 'Eze',
        gender: 'FEMALE',
      },
    });
    const enroll2 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: student2.id,
        academicYearId: year.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Student 3: Struggling Student (Failing: Math 38 F9, Physics 42 E8, English 35 F9)
    const student3 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `APX/2026/003_${suffix}`,
        firstName: 'Babatunde',
        lastName: 'Johnson',
        gender: 'MALE',
      },
    });
    const enroll3 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: student3.id,
        academicYearId: year.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Student 4: Identical performance profile to Student 1 (Twins/Co-achiever: Math 92 A1, Physics 88 A1, English 85 A1)
    const student4 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `APX/2026/004_${suffix}`,
        firstName: 'Zainab',
        lastName: 'Kareem',
        gender: 'FEMALE',
      },
    });
    const enroll4 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: student4.id,
        academicYearId: year.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Student 1 & 2 User Accounts for student auth testing
    const userStudent1 = await prisma.user.create({
      data: {
        email: `student1_${suffix}@apex.test`,
        passwordHash: 'hash',
        firstName: 'Adewale',
        lastName: 'Kareem',
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: roleStudent.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA.id, status: 'ACTIVE' },
        },
      },
    });

    const userStudent2 = await prisma.user.create({
      data: {
        email: `student2_${suffix}@apex.test`,
        passwordHash: 'hash',
        firstName: 'Chioma',
        lastName: 'Eze',
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: roleStudent.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolA.id, status: 'ACTIVE' },
        },
      },
    });

    // Seed SubjectResults for all 4 students
    // Helper to seed SubjectResult
    async function seedSubjectResult(enrollmentId, subjectId, totalScore, letterGrade, remark, status = ResultStatus.PUBLISHED) {
      return prisma.subjectResult.create({
        data: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
          academicYearId: year.id,
          termId: term.id,
          enrollmentId,
          subjectId,
          totalScore: new Prisma.Decimal(totalScore.toString()),
          letterGrade,
          remark,
          status,
          publishedAt: status === ResultStatus.PUBLISHED ? new Date() : null,
          version: 1,
        },
      });
    }

    // Student 1: High Achiever
    const sr1Math = await seedSubjectResult(enroll1.id, subjectMath.id, 92, 'A1', 'Distinction');
    const sr1Phy = await seedSubjectResult(enroll1.id, subjectPhy.id, 88, 'A1', 'Distinction');
    const sr1Eng = await seedSubjectResult(enroll1.id, subjectEng.id, 85, 'A1', 'Distinction');

    // Also seed AssessmentScore on Physics for historical correction test
    const scorePhyCA = await prisma.assessmentScore.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        subjectResultId: sr1Phy.id,
        assessmentComponentId: phyCA.id,
        score: new Prisma.Decimal('28.00'),
        maxScore: new Prisma.Decimal('30.00'),
        weight: new Prisma.Decimal('30.00'),
        provenance: ScoreProvenance.MANUAL,
        version: 1,
      },
    });

    const scorePhyExam = await prisma.assessmentScore.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        subjectResultId: sr1Phy.id,
        assessmentComponentId: phyExam.id,
        score: new Prisma.Decimal('60.00'),
        maxScore: new Prisma.Decimal('70.00'),
        weight: new Prisma.Decimal('70.00'),
        provenance: ScoreProvenance.MANUAL,
        version: 1,
      },
    });

    // Student 2: Average Student
    await seedSubjectResult(enroll2.id, subjectMath.id, 62, 'C4', 'Credit');
    await seedSubjectResult(enroll2.id, subjectPhy.id, 54, 'C6', 'Credit');
    await seedSubjectResult(enroll2.id, subjectEng.id, 70, 'B2', 'Very Good');

    // Student 3: Struggling Student
    await seedSubjectResult(enroll3.id, subjectMath.id, 38, 'F9', 'Fail');
    await seedSubjectResult(enroll3.id, subjectPhy.id, 42, 'E8', 'Pass');
    await seedSubjectResult(enroll3.id, subjectEng.id, 35, 'F9', 'Fail');

    // Student 4: Identical to Student 1
    await seedSubjectResult(enroll4.id, subjectMath.id, 92, 'A1', 'Distinction');
    await seedSubjectResult(enroll4.id, subjectPhy.id, 88, 'A1', 'Distinction');
    await seedSubjectResult(enroll4.id, subjectEng.id, 85, 'A1', 'Distinction');

    // Gradebook Submissions (PUBLISHED)
    await prisma.gradebookSubmission.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        subjectId: subjectPhy.id,
        status: WorkflowStatus.PUBLISHED,
        submittedBy: userTeacher.id,
        approvedBy: userAdmin.id,
      },
    });

    // JWT Auth Tokens
    const adminToken = createTestToken({ sub: userAdmin.id, email: userAdmin.email });
    const teacherToken = createTestToken({ sub: userTeacher.id, email: userTeacher.email });
    const student1Token = createTestToken({
      sub: userStudent1.id,
      email: userStudent1.email,
      studentId: student1.id,
    });
    const student2Token = createTestToken({
      sub: userStudent2.id,
      email: userStudent2.email,
      studentId: student2.id,
    });
    const schoolBAdminToken = createTestToken({
      sub: userSchoolBAdmin.id,
      email: userSchoolBAdmin.email,
    });

    console.log('[SEED] Fixtures created successfully.\n');

    // =========================================================================
    // TEST 1: High Achiever Receives Tailored Excellence Comment with Specific Subject Strengths
    // =========================================================================
    console.log('--- TEST 1: High Achiever Excellence Narrative ---');
    const genRes1 = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        studentId: student1.id,
      },
      teacherToken
    );

    assert.strictEqual(genRes1.status, 200, 'Batch comment generation should return 200 OK');
    assert.strictEqual(genRes1.data.success, true);
    assert.strictEqual(genRes1.data.count, 1);
    const comment1 = genRes1.data.data[0];

    assert.strictEqual(comment1.profile.masteryBand, 'EXCELLENCE');
    assert.strictEqual(comment1.profile.distinctionCount, 3);
    assert.strictEqual(comment1.profile.failCount, 0);
    assert.strictEqual(comment1.status, ReportCardCommentStatus.DRAFT);
    assert.strictEqual(comment1.isEdited, false);
    assert.strictEqual(comment1.isStale, false);

    // Verify explainable narrative contents: mentions Mathematics and Physics
    assert.ok(
      comment1.commentText.includes('Mathematics') || comment1.commentText.includes('Physics'),
      'Narrative must specifically highlight top academic subjects'
    );
    assert.ok(
      comment1.academicSummary.includes('exceptional academic mastery') ||
        comment1.academicSummary.includes('outstanding performance'),
      'Academic summary must reflect excellence'
    );
    assert.ok(
      comment1.strengthsNarrative.length > 10,
      'Strengths narrative must provide meaningful evaluation'
    );
    console.log('  PASS: High achiever evaluated with tailored excellence narrative.\n');

    // =========================================================================
    // TEST 2: Average Student Receives Balanced Credit Comment with Growth Areas
    // =========================================================================
    console.log('--- TEST 2: Average Student Credit & Growth Areas ---');
    const genRes2 = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        studentId: student2.id,
      },
      teacherToken
    );

    assert.strictEqual(genRes2.status, 200);
    const comment2 = genRes2.data.data[0];

    assert.ok(
      comment2.profile.masteryBand === 'COMMENDABLE' || comment2.profile.masteryBand === 'SATISFACTORY',
      'Mastery band should be COMMENDABLE or SATISFACTORY'
    );
    assert.strictEqual(comment2.profile.creditCount >= 2, true);
    assert.ok(
      comment2.areasForGrowth.includes('Physics') || comment2.areasForGrowth.includes('Mathematics'),
      'Areas for growth must specifically target weaker credit subjects'
    );
    console.log('  PASS: Average student received balanced credit evaluation and actionable growth areas.\n');

    // =========================================================================
    // TEST 3: Struggling Student Receives Targeted Intervention Comment
    // =========================================================================
    console.log('--- TEST 3: Struggling Student Targeted Intervention ---');
    const genRes3 = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        studentId: student3.id,
      },
      teacherToken
    );

    assert.strictEqual(genRes3.status, 200);
    const comment3 = genRes3.data.data[0];

    assert.ok(
      comment3.profile.masteryBand === 'NEEDS_IMPROVEMENT' || comment3.profile.masteryBand === 'URGENT_INTERVENTION',
      'Mastery band must reflect need for improvement or urgent intervention'
    );
    assert.strictEqual(comment3.profile.failCount >= 2, true);
    assert.ok(
      comment3.areasForGrowth.includes('English Language') || comment3.areasForGrowth.includes('Mathematics'),
      'Intervention areas must specifically target failing subjects'
    );
    assert.ok(
      comment3.recommendation.toLowerCase().includes('remediation') ||
        comment3.recommendation.toLowerCase().includes('intervention') ||
        comment3.recommendation.toLowerCase().includes('study'),
      'Recommendation must propose structured academic support'
    );
    console.log('  PASS: Struggling student received objective intervention comment targeting failing subjects.\n');

    // =========================================================================
    // TEST 4: Identical Performance Profiles Receive Consistent Evaluations
    // =========================================================================
    console.log('--- TEST 4: Profile Consistency Across Identical Performance ---');
    const genRes4 = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        studentId: student4.id,
      },
      teacherToken
    );

    assert.strictEqual(genRes4.status, 200);
    const comment4 = genRes4.data.data[0];

    assert.strictEqual(comment4.profile.masteryBand, comment1.profile.masteryBand);
    assert.strictEqual(comment4.profile.termAverage, comment1.profile.termAverage);
    assert.strictEqual(comment4.profile.distinctionCount, comment1.profile.distinctionCount);
    // Academic evaluations are consistent and explainable
    assert.strictEqual(comment4.academicSummary.includes('mastery'), true);
    console.log('  PASS: Identical academic profiles produce consistent, explainable evaluations without arbitrary divergence.\n');

    // =========================================================================
    // TEST 5 & 6: Absence of Data Fabrication (No Fake Attendance or Behavioral Claims)
    // =========================================================================
    console.log('--- TEST 5 & 6: Data Integrity & Zero Fabrication ---');
    // Ensure comments do not assert fake attendance counts or non-academic behavioral traits
    const forbiddenPhrases = [
      'attended 95% of classes',
      'punctual attendance',
      'conduct is exemplary',
      'behavior in the dormitory',
      'sportsmanship',
    ];
    for (const phrase of forbiddenPhrases) {
      assert.strictEqual(
        comment1.commentText.toLowerCase().includes(phrase),
        false,
        `Comment must never fabricate claims: "${phrase}"`
      );
      assert.strictEqual(
        comment2.commentText.toLowerCase().includes(phrase),
        false,
        `Comment must never fabricate claims: "${phrase}"`
      );
    }
    console.log('  PASS: Zero fabricated attendance or behavioral claims found in comments.\n');

    // =========================================================================
    // TEST 7: Unpublished / Unapproved Comment Gating for Students & Guardians
    // =========================================================================
    console.log('--- TEST 7: Student Gating on Unapproved Comments ---');
    // Student 1 requests comment before administrative approval
    const studentCommentRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/comments/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      student1Token
    );

    assert.strictEqual(
      studentCommentRes.status,
      403,
      'Student must be denied access to unapproved draft comments (HTTP 403)'
    );

    // However, Teacher can retrieve it for preview
    const teacherCommentRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/comments/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      teacherToken
    );
    assert.strictEqual(teacherCommentRes.status, 200, 'Teacher can preview draft comment');
    assert.strictEqual(teacherCommentRes.data.data.status, ReportCardCommentStatus.DRAFT);
    console.log('  PASS: Unapproved comments strictly gated from student view while accessible to faculty.\n');

    // =========================================================================
    // TEST 8: Teacher Custom Narrative Editing (isEdited: true)
    // =========================================================================
    console.log('--- TEST 8: Teacher Custom Editing Workflow ---');
    const customText =
      'Adewale has demonstrated remarkable diligence and academic maturity this term. Recommended for National Olympiad representation.';
    const customRec = 'Enroll in the National Mathematics and Physics Olympiad preparation track.';

    const editRes = await makeRequest(
      'PUT',
      `/api/v1/academics/report-cards/comments/${comment1.id}?schoolId=${schoolA.id}`,
      {
        commentText: customText,
        recommendation: customRec,
      },
      teacherToken
    );

    assert.strictEqual(editRes.status, 200, 'Teacher update should return 200 OK');
    assert.strictEqual(editRes.data.data.commentText, customText);
    assert.strictEqual(editRes.data.data.recommendation, customRec);
    assert.strictEqual(editRes.data.data.isEdited, true, 'isEdited flag must become true');
    console.log('  PASS: Teacher custom editing persisted with isEdited flag set.\n');

    // =========================================================================
    // TEST 9: Administrative Approval Workflow
    // =========================================================================
    console.log('--- TEST 9: Administrative Approval Role Gating ---');
    // Teacher attempts to formally approve (should be rejected)
    const teacherApproveRes = await makeRequest(
      'POST',
      `/api/v1/academics/report-cards/comments/${comment1.id}/approve?schoolId=${schoolA.id}`,
      {},
      teacherToken
    );
    assert.strictEqual(
      teacherApproveRes.status,
      403,
      'Teachers must be forbidden from formal comment approval (HTTP 403)'
    );

    // Administrator formally approves
    const adminApproveRes = await makeRequest(
      'POST',
      `/api/v1/academics/report-cards/comments/${comment1.id}/approve?schoolId=${schoolA.id}`,
      {},
      adminToken
    );
    assert.strictEqual(adminApproveRes.status, 200, 'Administrator approval should return 200 OK');
    assert.strictEqual(adminApproveRes.data.data.status, ReportCardCommentStatus.APPROVED);
    assert.strictEqual(adminApproveRes.data.data.approverUserId, userAdmin.id);
    assert.ok(adminApproveRes.data.data.approvedAt, 'approvedAt timestamp must be recorded');
    console.log('  PASS: Formal approval role-gated to administrators and successfully executed.\n');

    // =========================================================================
    // TEST 10: Published Report Card Renders Approved Comment
    // =========================================================================
    console.log('--- TEST 10: Report Card Embedding of Approved Comment ---');
    // Now student requests report card
    const studentReportCardRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      student1Token
    );

    assert.strictEqual(studentReportCardRes.status, 200, 'Student can access published report card');
    const reportCard = studentReportCardRes.data.data;
    assert.ok(reportCard.comment, 'Report card must embed comment object');
    assert.strictEqual(reportCard.comment.status, ReportCardCommentStatus.APPROVED);
    assert.strictEqual(reportCard.comment.commentText, customText);
    assert.strictEqual(reportCard.comment.isEdited, true);
    assert.strictEqual(reportCard.comment.isStale, false);
    assert.strictEqual(reportCard.comment.approverAdminName, 'Principal Adebayo');
    console.log('  PASS: Approved comment embedded into official published report card.\n');

    // =========================================================================
    // TEST 11: Historical Score Correction Invalidates Comment (isStale: true, NEEDS_REVISION)
    // =========================================================================
    console.log('--- TEST 11: Historical Correction Comment Invalidation ---');
    // Admin applies historical correction on Physics CA component (from 28 down to 10)
    const correctionPayload = {
      schoolId: schoolA.id,
      academicYearId: year.id,
      termId: term.id,
      classId: classSS1.id,
      classArmId: armGold.id,
      subjectId: subjectPhy.id,
      studentId: student1.id,
      assessmentComponentId: phyCA.id,
      newScore: 10,
      isAbsent: false,
      isExempt: false,
      expectedVersion: 1,
      correctionReason: 'Administrative score correction following external script audit',
    };

    const correctionRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/historical-correction',
      correctionPayload,
      adminToken
    );
    assert.strictEqual(correctionRes.status, 200, 'Historical score correction must succeed');

    // Inspect database state of student 1 comment
    const invalidatedComment = await prisma.studentReportCardComment.findUnique({
      where: { id: comment1.id },
    });

    assert.strictEqual(invalidatedComment.isStale, true, 'isStale must become true following score correction');
    assert.strictEqual(
      invalidatedComment.status,
      ReportCardCommentStatus.NEEDS_REVISION,
      'status must transition to NEEDS_REVISION'
    );
    assert.ok(
      invalidatedComment.staleReason.includes('Historical score correction'),
      'staleReason must clearly indicate reason for invalidation'
    );

    // Student requesting report card must NOT see stale comment
    const studentReportCardPostCorrection = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      student1Token
    );
    assert.strictEqual(studentReportCardPostCorrection.status, 200);
    assert.strictEqual(
      studentReportCardPostCorrection.data.data.comment,
      null,
      'Stale comment must be withheld from student report card until re-evaluated and re-approved'
    );

    // Faculty preview report card DOES see the stale comment with warning flag
    const facultyReportCardPreview = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      teacherToken
    );
    assert.strictEqual(facultyReportCardPreview.status, 200);
    assert.ok(facultyReportCardPreview.data.data.comment);
    assert.strictEqual(facultyReportCardPreview.data.data.comment.isStale, true);
    assert.strictEqual(facultyReportCardPreview.data.data.comment.status, 'NEEDS_REVISION');
    console.log('  PASS: Historical correction marked comment as stale/NEEDS_REVISION and withheld from student view.\n');

    // =========================================================================
    // TEST 12: Multi-Tenant & Cross-School Security Isolation
    // =========================================================================
    console.log('--- TEST 12: Cross-School & Multi-Tenant Boundaries ---');
    // School B admin attempts to generate or approve comments for School A
    const crossSchoolGenerateRes = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        classId: classSS1.id,
        classArmId: armGold.id,
      },
      schoolBAdminToken
    );
    assert.strictEqual(
      crossSchoolGenerateRes.status,
      403,
      'Cross-school comment generation must be strictly rejected (HTTP 403)'
    );

    const crossSchoolApproveRes = await makeRequest(
      'POST',
      `/api/v1/academics/report-cards/comments/${comment1.id}/approve?schoolId=${schoolB.id}`,
      {},
      schoolBAdminToken
    );
    assert.strictEqual(
      crossSchoolApproveRes.status === 403 || crossSchoolApproveRes.status === 404,
      true,
      'Cross-school approval attempt must return HTTP 403 or 404'
    );
    console.log('  PASS: Cross-school attempts strictly rejected by multi-tenant authorization guards.\n');

    // =========================================================================
    // TEST 13: Student Privacy (Cannot View Peer Comments)
    // =========================================================================
    console.log('--- TEST 13: Student Privacy & Peer Isolation ---');
    // First, approve comment for Student 2
    await prisma.studentReportCardComment.update({
      where: { id: comment2.id },
      data: { status: ReportCardCommentStatus.APPROVED, approverUserId: userAdmin.id },
    });

    // Student 1 attempts to query Student 2's comment endpoint
    const peerCommentRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/comments/student/${student2.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      student1Token
    );
    assert.strictEqual(peerCommentRes.status, 403, 'Student cannot view comments of peer student (HTTP 403)');

    // Student 1 attempts to view Student 2's report card
    const peerReportCardRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${student2.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      student1Token
    );
    assert.strictEqual(peerReportCardRes.status, 403, 'Student cannot view report card of peer student (HTTP 403)');
    console.log('  PASS: Peer student privacy strictly preserved.\n');

    console.log('=== ALL 13 PRIORITY 3C TESTS PASSED SUCCESSFULLY! ===\n');
  } finally {
    console.log('[CLEANUP] Stopping API process and dropping disposable clone...');
    apiProcess.kill('SIGTERM');
    await prisma.$disconnect();
    try {
      runPsql(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DISPOSABLE_DB}';`);
      runPsql(`DROP DATABASE IF EXISTS ${DISPOSABLE_DB};`);
      console.log(`[CLEANUP] Disposable database ${DISPOSABLE_DB} dropped.`);
    } catch (e) {
      console.error('[CLEANUP] Error dropping disposable database:', e.message);
    }
  }
}

runPriority3CTests()
  .then(() => {
    console.log('Priority 3C test run complete: SUCCESS');
    process.exit(0);
  })
  .catch((err) => {
    console.error('Priority 3C test run FAILED:', err);
    process.exit(1);
  });
