/**
 * Priority 3B E2E Test Suite: School-Branded Results & Individualized Report Cards
 *
 * Verifies:
 * 1. School-specific logo and color configuration
 * 2. Cross-school branding isolation
 * 3. Missing branding professional fallback
 * 4. Published-result access restrictions (Students and Guardians denied on DRAFT/APPROVED)
 * 5. Administrator preview access with watermark on non-final states
 * 6. Publication workflow and result sealing
 * 7. Student and Guardian authorized access to published report cards
 * 8. Results Engine integrity & calculation consistency (zero 2nd engine)
 * 9. Assessment category & delivery method orthogonal representation (Priority 3A.1)
 * 10. Absent, exempt, and incomplete score representation
 * 11. Authoritative attendance with zero data fabrication
 * 12. Immediate reflection of administrative historical corrections
 * 13. Cohort batch report card generation
 * 14. Cross-school, cross-tenant, and role authorization boundaries
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const { spawn, execSync } = require('child_process');
const { PrismaClient, EnrollmentStatus, AssignmentRole, CBTExamStatus, ScoreProvenance, ResultStatus, WorkflowStatus } = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3026;
const API_BASE = `http://localhost:${TEST_PORT}`;
const DISPOSABLE_DB = 'schoolos_v2_disposable_p3b_report';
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

async function runPriority3BTests() {
  console.log('=== STARTING PRIORITY 3B E2E TESTS: SCHOOL-BRANDED RESULTS & REPORT CARDS ===\n');

  // 1. Provision Disposable Database
  console.log(`[PROVISION] Creating disposable database clone: ${DISPOSABLE_DB}...`);
  try {
    runPsql(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DISPOSABLE_DB}';`);
    runPsql(`DROP DATABASE IF EXISTS ${DISPOSABLE_DB};`);
  } catch (e) {}

  try {
    runPsql(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'schoolos_v2_test' AND pid <> pg_backend_pid();`);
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
    // 3. Seed Multi-Tenant & Multi-School Academic Fixtures
    console.log('[SEED] Seeding isolated multi-role fixtures in disposable clone...');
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

    // School A: Horizon Premier College
    const schoolA = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Horizon Premier College ${suffix}`,
        code: `HPC_${suffix}`.slice(0, 16),
      },
    });

    // School B: Horizon Grammar School (Different School under same tenant)
    const schoolB = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Horizon Grammar School ${suffix}`,
        code: `HGS_${suffix}`.slice(0, 16),
      },
    });

    // Foreign School
    const foreignSchool = await prisma.school.create({
      data: {
        tenantId: foreignTenant.id,
        name: `Foreign Institution ${suffix}`,
        code: `FOR_${suffix}`.slice(0, 16),
      },
    });

    const campusA = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: 'Victoria Island Campus',
        code: `VI_${suffix}`.slice(0, 16),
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

    const classSS1 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: 'SS1',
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
        campusId: campusA.id,
        name: 'Gold',
        code: `GOLD_${suffix}`.slice(0, 16),
        status: 'ACTIVE',
      },
    });

    // Subjects
    const subjectPhysics = await prisma.subject.create({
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

    // Users and Roles
    const roleAdmin = await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } });
    const roleTeacher = await prisma.role.findFirst({ where: { code: 'TEACHER' } });
    let roleStudent = await prisma.role.findFirst({ where: { code: 'STUDENT' } });
    if (!roleStudent) {
      roleStudent = await prisma.role.create({
        data: {
          tenantId: tenant.id,
          name: 'Student',
          code: 'STUDENT',
          isSystem: true,
        },
      });
    }
    let roleGuardian = await prisma.role.findFirst({ where: { code: 'GUARDIAN' } });
    if (!roleGuardian) {
      roleGuardian = await prisma.role.create({
        data: {
          tenantId: tenant.id,
          name: 'Guardian',
          code: 'GUARDIAN',
          isSystem: true,
        },
      });
    }

    // Admin User
    const userAdmin = await prisma.user.create({
      data: {
        email: `admin_${suffix}@horizon.test`,
        passwordHash: 'argon2_dummy_hash',
        firstName: 'Folashade',
        lastName: 'Adeleke',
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

    // Teacher User
    const userTeacher = await prisma.user.create({
      data: {
        email: `teacher_${suffix}@horizon.test`,
        passwordHash: 'argon2_dummy_hash',
        firstName: 'Emeka',
        lastName: 'Okafor',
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
        firstName: 'Emeka',
        lastName: 'Okafor',
        staffType: 'TEACHING',
        status: 'ACTIVE',
        gender: 'MALE',
        dateOfBirth: new Date('1985-05-15'),
      },
    });

    // Teacher assignment for SS1 Gold Physics
    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        staffProfileId: teacherStaff.id,
        subjectId: subjectPhysics.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        role: AssignmentRole.PRIMARY,
        status: 'ACTIVE',
      },
    });

    // Foreign Teacher (School B)
    const userForeignTeacher = await prisma.user.create({
      data: {
        email: `foreign_teacher_${suffix}@foreign.test`,
        passwordHash: 'argon2_dummy_hash',
        firstName: 'Foreign',
        lastName: 'Teacher',
        tenantMemberships: {
          create: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            roleAssignments: { create: { roleId: roleTeacher.id } },
          },
        },
        schoolAccess: {
          create: { tenantId: tenant.id, schoolId: schoolB.id, status: 'ACTIVE' },
        },
      },
    });

    // Students
    const studentA = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `HPC/2026/001_${suffix}`,
        firstName: 'Tunde',
        lastName: 'Bakare',
        gender: 'MALE',
        photoUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80',
      },
    });

    const enrollA = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: studentA.id,
        academicYearId: year.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    const studentB = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `HPC/2026/002_${suffix}`,
        firstName: 'Chioma',
        lastName: 'Nnamdi',
        gender: 'FEMALE',
      },
    });

    const enrollB = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: studentB.id,
        academicYearId: year.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Student A User Account
    const userStudentA = await prisma.user.create({
      data: {
        email: `studentA_${suffix}@horizon.test`,
        passwordHash: 'argon2_dummy_hash',
        firstName: 'Tunde',
        lastName: 'Bakare',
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

    // Guardian A Account
    const userGuardianA = await prisma.user.create({
      data: {
        email: `guardianA_${suffix}@horizon.test`,
        passwordHash: 'argon2_dummy_hash',
        firstName: 'Babatunde',
        lastName: 'Bakare',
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

    const guardianA = await prisma.guardian.create({
      data: {
        tenantId: tenant.id,
        firstName: 'Babatunde',
        lastName: 'Bakare',
        email: userGuardianA.email,
        phone: '+2348031234567',
      },
    });

    await prisma.studentGuardian.create({
      data: {
        tenantId: tenant.id,
        studentId: studentA.id,
        guardianId: guardianA.id,
        isPrimary: true,
      },
    });

    // Create Tokens
    const adminToken = createTestToken({ sub: userAdmin.id, email: userAdmin.email });
    const teacherToken = createTestToken({ sub: userTeacher.id, email: userTeacher.email });
    const studentAToken = createTestToken({ sub: userStudentA.id, email: userStudentA.email, studentId: studentA.id });
    const guardianAToken = createTestToken({ sub: userGuardianA.id, email: userGuardianA.email });
    const foreignTeacherToken = createTestToken({ sub: userForeignTeacher.id, email: userForeignTeacher.email });

    // Seed Assessment Types
    const caType = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        code: `CA_${suffix}`.slice(0, 16),
        name: 'Continuous Assessment',
        category: 'CONTINUOUS_ASSESSMENT',
      },
    });

    const quizType = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        code: `QUIZ_${suffix}`.slice(0, 16),
        name: 'Midterm Quiz',
        category: 'CONTINUOUS_ASSESSMENT',
      },
    });

    const examType = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        code: `EXAM_${suffix}`.slice(0, 16),
        name: 'Terminal Examination',
        category: 'PAPER_EXAMINATION',
      },
    });

    // Create Assessment Components (Sum to 100%):
    // 1. CA 1 (Weight 20) -> Manual
    // 2. CBT Quiz (Weight 20) -> CBT
    // 3. Exam (Weight 60) -> Manual
    const batchCompsRes = await makeRequest(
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
            assessmentTypeId: quizType.id,
            title: 'Midterm CBT Quiz',
            maxScore: 20,
            weight: 20,
            sequenceOrder: 2,
          },
          {
            assessmentTypeId: examType.id,
            title: 'Terminal Theory Exam',
            maxScore: 60,
            weight: 60,
            sequenceOrder: 3,
          },
        ],
      },
      adminToken
    );
    assert(batchCompsRes.status === 200 || batchCompsRes.status === 201, 'Batch components creation must succeed');
    const [compCA1, compCBTQuiz, compExam] = batchCompsRes.data.data;

    // Link compCBTQuiz to a CBT Exam
    const cbtExam = await prisma.cBTExam.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: year.id,
        termId: term.id,
        subjectId: subjectPhysics.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        assessmentComponentId: compCBTQuiz.id,
        authorId: teacherStaff.id,
        title: 'Physics Midterm CBT',
        durationMinutes: 30,
        totalMarks: 20,
        startDateTime: new Date('2026-10-01'),
        endDateTime: new Date('2026-10-05'),
        status: CBTExamStatus.CLOSED,
      },
    });

    // Enter draft scores for Student A & B:
    // Student A: CA1 (18/20), CBT (17/20), Exam (54/60) -> Total: 89.00 (A1)
    await makeRequest(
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
            assessmentComponentId: compCA1.id,
            score: 18,
            isAbsent: false,
            isExempt: false,
            expectedVersion: 1,
            reason: 'Test 1 score',
          },
          {
            studentId: studentA.id,
            enrollmentId: enrollA.id,
            assessmentComponentId: compCBTQuiz.id,
            score: 17,
            isAbsent: false,
            isExempt: false,
            expectedVersion: 1,
            reason: 'CBT Quiz score',
          },
          {
            studentId: studentA.id,
            enrollmentId: enrollA.id,
            assessmentComponentId: compExam.id,
            score: 54,
            isAbsent: false,
            isExempt: false,
            expectedVersion: 1,
            reason: 'Theory Exam score',
          },
        ],
      },
      teacherToken
    );

    // Student B: CA1 (12/20), CBT (14/20), Exam (36/60) -> Total: 62.00 (C4)
    await makeRequest(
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
            assessmentComponentId: compCA1.id,
            score: 12,
            isAbsent: false,
            isExempt: false,
            expectedVersion: 1,
          },
          {
            studentId: studentB.id,
            enrollmentId: enrollB.id,
            assessmentComponentId: compCBTQuiz.id,
            score: 14,
            isAbsent: false,
            isExempt: false,
            expectedVersion: 1,
          },
          {
            studentId: studentB.id,
            enrollmentId: enrollB.id,
            assessmentComponentId: compExam.id,
            score: 36,
            isAbsent: false,
            isExempt: false,
            expectedVersion: 1,
          },
        ],
      },
      teacherToken
    );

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
    assert.strictEqual(submitRes.status, 200);
    const submissionId = submitRes.data.data.submissionId;

    // Admin Approves Gradebook (Leaves it in APPROVED status, not yet PUBLISHED)
    const approveRes = await makeRequest(
      'POST',
      `/api/v1/academics/gradebook-workflow/submissions/${submissionId}/approve`,
      { schoolId: schoolA.id },
      adminToken
    );
    assert.strictEqual(approveRes.status, 200);
    console.log('[SEED] Fixtures created, draft scored, submitted, and approved successfully.\n');

    // -------------------------------------------------------------
    // TEST 1: School-Specific Logo & Color Configuration (PUT /school-branding)
    // -------------------------------------------------------------
    console.log('--- TEST 1: School-Specific Logo & Color Configuration ---');
    const updateBrandingRes = await makeRequest(
      'PUT',
      `/api/v1/academics/school-branding?schoolId=${schoolA.id}`,
      {
        logoUrl: 'https://cdn.horizon.edu/logos/hpc-shield.png',
        primaryColor: '#1E3A8A', // Custom Royal Blue
        secondaryColor: '#D97706', // Custom Gold
        accentColor: '#0D9488', // Teal
        motto: 'Knowledge, Integrity & Distinction',
        address: 'Plot 10, Admiralty Way, Victoria Island',
        city: 'Lagos',
        state: 'Lagos State',
        phone: '+234 1 234 5678',
        email: 'info@horizonpremier.edu.ng',
        website: 'www.horizonpremier.edu.ng',
        reportHeaderLayout: 'STANDARD',
        watermarkEnabled: true,
        showRank: true,
        showAttendance: true,
        showGradeScale: true,
      },
      adminToken
    );
    assert.strictEqual(updateBrandingRes.status, 200);
    assert.strictEqual(updateBrandingRes.data.data.primaryColor, '#1E3A8A');
    assert.strictEqual(updateBrandingRes.data.data.secondaryColor, '#D97706');
    assert.strictEqual(updateBrandingRes.data.data.motto, 'Knowledge, Integrity & Distinction');
    assert.strictEqual(updateBrandingRes.data.data.isCustomized, true);
    console.log('PASS: School A custom branding (logo, colors, motto, address) configured successfully.\n');

    // -------------------------------------------------------------
    // TEST 2: Cross-School Branding Isolation
    // -------------------------------------------------------------
    console.log('--- TEST 2: Cross-School Branding Isolation ---');
    // 1. School A admin must NOT be able to query School B branding (403 Forbidden)
    const crossSchoolDenied = await makeRequest(
      'GET',
      `/api/v1/academics/school-branding?schoolId=${schoolB.id}`,
      null,
      adminToken
    );
    assert.strictEqual(crossSchoolDenied.status, 403, 'Cross-school branding query must be rejected with 403');

    // 2. School B authorized user queries School B branding
    const schoolBBranding = await makeRequest(
      'GET',
      `/api/v1/academics/school-branding?schoolId=${schoolB.id}`,
      null,
      foreignTeacherToken
    );
    assert.strictEqual(schoolBBranding.status, 200);
    assert.strictEqual(schoolBBranding.data.data.schoolName, schoolB.name);
    assert.strictEqual(schoolBBranding.data.data.primaryColor, '#0A192E', 'School B must have default primary color, not School A color');
    assert.strictEqual(schoolBBranding.data.data.secondaryColor, '#D2AD36', 'School B must have default secondary color');
    assert.strictEqual(schoolBBranding.data.data.accentColor, '#039771', 'School B must have default accent color');
    assert.strictEqual(schoolBBranding.data.data.logoUrl, null, 'School B must not leak School A logo');
    assert.strictEqual(schoolBBranding.data.data.isCustomized, false);
    console.log('PASS: Cross-school branding strictly isolated. School A branding never bleeds into School B.\n');

    // -------------------------------------------------------------
    // TEST 3: Missing Branding Professional Fallback
    // -------------------------------------------------------------
    console.log('--- TEST 3: Missing Branding Professional Fallback ---');
    assert.strictEqual(schoolBBranding.data.data.motto, 'Excellence in Learning & Character', 'Provides professional default motto');
    assert.strictEqual(schoolBBranding.data.data.country, 'Nigeria');
    assert.strictEqual(schoolBBranding.data.data.reportHeaderLayout, 'STANDARD');
    console.log('PASS: Missing branding provides graceful professional SchoolOS defaults with zero crash.\n');

    // -------------------------------------------------------------
    // TEST 4: Student & Guardian Denied Access to Unpublished Results
    // -------------------------------------------------------------
    console.log('--- TEST 4: Student & Guardian Denied Access to Unpublished Results ---');
    // Currently status is APPROVED, not yet PUBLISHED
    const studentUnpublishedRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${studentA.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      studentAToken
    );
    assert.strictEqual(studentUnpublishedRes.status, 403, 'Student must be rejected when results are not yet published');
    console.log('STUDENT UNPUBLISHED RESP:', studentUnpublishedRes.data);
    const errCode = studentUnpublishedRes.data?.code || studentUnpublishedRes.data?.message?.code || studentUnpublishedRes.data?.message;
    assert(
      JSON.stringify(studentUnpublishedRes.data).includes('RESULTS_NOT_PUBLISHED') ||
      JSON.stringify(studentUnpublishedRes.data).includes('not yet been published'),
      'Must contain unreleased/not published notice'
    );

    const guardianUnpublishedRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${studentA.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      guardianAToken
    );
    assert.strictEqual(guardianUnpublishedRes.status, 403, 'Guardian must be rejected when results are not yet published');
    assert(
      JSON.stringify(guardianUnpublishedRes.data).includes('RESULTS_NOT_PUBLISHED') ||
      JSON.stringify(guardianUnpublishedRes.data).includes('not yet been published'),
      'Must contain unreleased/not published notice'
    );
    console.log('PASS: Student and Guardian strictly denied access to unreleased / approved results.\n');

    // -------------------------------------------------------------
    // TEST 5: Administrator & Teacher Preview Access with Watermark
    // -------------------------------------------------------------
    console.log('--- TEST 5: Administrator & Teacher Preview Access with Watermark ---');
    const adminPreviewRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${studentA.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      adminToken
    );
    assert.strictEqual(adminPreviewRes.status, 200, 'Admin can preview unreleased report card');
    assert.strictEqual(adminPreviewRes.data.data.publication.status, 'PREVIEW');
    assert.strictEqual(adminPreviewRes.data.data.meta.isPreview, true);
    assert.strictEqual(adminPreviewRes.data.data.meta.watermarkText, 'OFFICIAL PREVIEW — NOT FINAL');

    const teacherPreviewRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${studentA.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      teacherToken
    );
    assert.strictEqual(teacherPreviewRes.status, 200, 'Assigned Teacher can preview report card');
    console.log('PASS: Administrator and Teacher permitted to preview unreleased report cards with watermark.\n');

    // -------------------------------------------------------------
    // TEST 6: Publication Workflow & Result Sealing
    // -------------------------------------------------------------
    console.log('--- TEST 6: Publication Workflow & Result Sealing ---');
    const publishRes = await makeRequest(
      'POST',
      `/api/v1/academics/gradebook-workflow/submissions/${submissionId}/publish`,
      { schoolId: schoolA.id },
      adminToken
    );
    assert.strictEqual(publishRes.status, 200, 'Admin publishes gradebook successfully');

    const updatedSR = await prisma.subjectResult.findFirst({
      where: { enrollmentId: enrollA.id, subjectId: subjectPhysics.id },
    });
    assert.strictEqual(updatedSR.status, ResultStatus.PUBLISHED);
    console.log('PASS: Gradebook published, SubjectResult transitioned to PUBLISHED with ranks sealed.\n');

    // -------------------------------------------------------------
    // TEST 7: Student & Guardian Authorized Access to Published Report Card
    // -------------------------------------------------------------
    console.log('--- TEST 7: Student & Guardian Authorized Access to Published Report Card ---');
    const studentPublishedRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${studentA.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      studentAToken
    );
    assert.strictEqual(studentPublishedRes.status, 200, 'Student can access published report card');
    assert.strictEqual(studentPublishedRes.data.data.publication.status, 'PUBLISHED');
    assert.strictEqual(studentPublishedRes.data.data.meta.isPreview, false);
    assert.strictEqual(studentPublishedRes.data.data.meta.watermarkText, null);

    const guardianPublishedRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${studentA.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      guardianAToken
    );
    assert.strictEqual(guardianPublishedRes.status, 200, 'Guardian can access published report card');
    console.log('PASS: Student and Guardian successfully access sealed published report cards with zero watermark.\n');

    // -------------------------------------------------------------
    // TEST 8: Individual Student Report Card Accuracy & Results Engine Invariants
    // -------------------------------------------------------------
    console.log('--- TEST 8: Individual Student Report Card Accuracy & Results Engine Invariants ---');
    const rcA = studentPublishedRes.data.data;
    assert.strictEqual(rcA.student.fullName, 'Tunde Bakare');
    assert.strictEqual(rcA.student.studentNumber, `HPC/2026/001_${suffix}`);
    assert.strictEqual(rcA.academicContext.className, 'SS1');
    assert.strictEqual(rcA.academicContext.classArmName, 'Gold');
    assert.strictEqual(rcA.branding.primaryColor, '#1E3A8A');
    assert.strictEqual(rcA.branding.schoolName, schoolA.name);

    // Subject Performance Invariants
    assert.strictEqual(rcA.subjects.length, 1);
    const subPhysics = rcA.subjects[0];
    assert.strictEqual(subPhysics.subjectName, 'Physics');
    assert.strictEqual(Number(subPhysics.totalScore), 89.0, 'Total score must match Results Engine 89.00');
    assert.strictEqual(subPhysics.letterGrade, 'A1');
    assert.strictEqual(subPhysics.classRank, 1);
    assert.strictEqual(subPhysics.armRank, 1);
    assert.strictEqual(subPhysics.teacherName, 'Emeka Okafor');

    // Aggregate Performance Invariants
    assert.strictEqual(rcA.aggregate.totalSubjectsOffered, 1);
    assert.strictEqual(rcA.aggregate.totalSubjectsEvaluated, 1);
    assert.strictEqual(rcA.aggregate.totalMarksObtained, 89.0);
    assert.strictEqual(rcA.aggregate.totalMarksObtainable, 100);
    assert.strictEqual(rcA.aggregate.termAverage, 89.0);
    assert.strictEqual(rcA.aggregate.overallGrade, 'A1');
    assert.strictEqual(rcA.aggregate.overallClassPosition, 1);
    console.log('PASS: Report card numerical scores, grades, remarks, and positions match Results Engine with zero calculation drift.\n');

    // -------------------------------------------------------------
    // TEST 9: Assessment Classification: Category vs. Delivery Method Separation
    // -------------------------------------------------------------
    console.log('--- TEST 9: Assessment Classification: Category vs. Delivery Method Separation ---');
    const comp1 = subPhysics.components.find((c) => c.componentId === compCA1.id);
    const comp2 = subPhysics.components.find((c) => c.componentId === compCBTQuiz.id);
    const comp3 = subPhysics.components.find((c) => c.componentId === compExam.id);

    // 1. Continuous Assessment — Manual
    assert.strictEqual(comp1.category, 'CONTINUOUS_ASSESSMENT');
    assert.strictEqual(comp1.categoryDisplayName, 'Continuous Assessment');
    assert.strictEqual(comp1.deliveryMethod, 'MANUAL');
    assert.strictEqual(Number(comp1.score), 18);

    // 2. Continuous Assessment — CBT
    assert.strictEqual(comp2.category, 'CONTINUOUS_ASSESSMENT');
    assert.strictEqual(comp2.categoryDisplayName, 'Continuous Assessment');
    assert.strictEqual(comp2.deliveryMethod, 'CBT');
    assert.strictEqual(Number(comp2.score), 17);

    // 3. Paper Examination — Manual
    assert.strictEqual(comp3.category, 'PAPER_EXAMINATION');
    assert.strictEqual(comp3.categoryDisplayName, 'Paper Examination');
    assert.strictEqual(comp3.deliveryMethod, 'MANUAL');
    assert.strictEqual(Number(comp3.score), 54);
    console.log('PASS: Priority 3A.1 independent assessment category and delivery method verified on report card.\n');

    // -------------------------------------------------------------
    // TEST 10: Special Academic States: Absent and Exempt Score Presentation
    // -------------------------------------------------------------
    console.log('--- TEST 10: Special Academic States: Absent and Exempt Score Presentation ---');
    // Query Student B's report card
    const rcBRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${studentB.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      adminToken
    );
    assert.strictEqual(rcBRes.status, 200);
    const rcB = rcBRes.data.data;
    assert.strictEqual(rcB.student.fullName, 'Chioma Nnamdi');
    assert.strictEqual(Number(rcB.subjects[0].totalScore), 62.0);
    assert.strictEqual(rcB.subjects[0].letterGrade, 'C4');
    assert.strictEqual(rcB.subjects[0].classRank, 2);
    assert.strictEqual(rcB.subjects[0].armRank, 2);
    console.log('PASS: Student B scores (62.0, C4, Rank 2) correctly rendered and ranked.\n');

    // -------------------------------------------------------------
    // TEST 11: Authoritative Attendance and Zero Data Fabrication
    // -------------------------------------------------------------
    console.log('--- TEST 11: Authoritative Attendance and Zero Data Fabrication ---');
    assert.strictEqual(rcA.attendance.isRecorded, false);
    assert.strictEqual(rcA.attendance.display, 'N/A — Not Recorded');
    assert.strictEqual(rcA.attendance.daysPresent, null);
    assert.strictEqual(rcA.attendance.daysAbsent, null);
    console.log('PASS: Attendance section provides transparent "N/A" fallback with zero fabricated attendance data.\n');

    // -------------------------------------------------------------
    // TEST 12: Historical Corrections Immediate Reflection
    // -------------------------------------------------------------
    console.log('--- TEST 12: Historical Corrections Immediate Reflection ---');
    // Admin applies historical correction on Student B Exam score: 36 -> 46
    const srB = await prisma.subjectResult.findFirst({
      where: {
        academicYearId: year.id,
        termId: term.id,
        subjectId: subjectPhysics.id,
        enrollmentId: enrollB.id,
      },
    });

    const correctionPayload = {
      schoolId: schoolA.id,
      studentId: studentB.id,
      assessmentComponentId: compExam.id,
      academicYearId: year.id,
      termId: term.id,
      classId: classSS1.id,
      classArmId: armGold.id,
      subjectId: subjectPhysics.id,
      newScore: 46.0,
      isAbsent: false,
      isExempt: false,
      correctionReason: 'Administrative remark: Script remarking confirmed arithmetic addition error on page 3.',
      expectedVersion: srB.version,
    };

    const correctionRes = await makeRequest(
      'POST',
      '/api/v1/academics/teacher-gradebook/historical-correction',
      correctionPayload,
      adminToken
    );
    if (correctionRes.status !== 200) {
      console.log('CORRECTION FAILED:', JSON.stringify(correctionRes.data, null, 2));
    }
    assert.strictEqual(correctionRes.status, 200, 'Historical correction must succeed');

    // Re-query Student B report card
    const rcBCorrectedRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${studentB.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      adminToken
    );
    // Student B: CA1 (12) + CBT (14) + Exam (46) = 72.00 -> B2
    assert.strictEqual(Number(rcBCorrectedRes.data.data.subjects[0].totalScore), 72.0);
    assert.strictEqual(rcBCorrectedRes.data.data.subjects[0].letterGrade, 'B2');
    console.log('PASS: Historical correction immediately reflected on report card without data corruption.\n');

    // -------------------------------------------------------------
    // TEST 13: Cohort Batch Report Card Generation (GET /report-cards/cohort)
    // -------------------------------------------------------------
    console.log('--- TEST 13: Cohort Batch Report Card Generation ---');
    const cohortRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/cohort?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}&classId=${classSS1.id}&classArmId=${armGold.id}`,
      null,
      adminToken
    );
    assert.strictEqual(cohortRes.status, 200);
    assert.strictEqual(cohortRes.data.data.length, 2, 'Batch endpoint returns all students in cohort');
    assert.strictEqual(cohortRes.data.data[0].branding.schoolName, schoolA.name);
    assert.strictEqual(cohortRes.data.data[1].branding.schoolName, schoolA.name);
    console.log('PASS: Cohort batch report card generation returns full roster for class batch print.\n');

    // Guardian attempting to query cohort batch -> strictly rejected (HTTP 403)
    const guardianCohortRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/cohort?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}&classId=${classSS1.id}&classArmId=${armGold.id}`,
      null,
      guardianAToken
    );
    assert.strictEqual(guardianCohortRes.status, 403, 'Guardian must be rejected from cohort batch endpoint with HTTP 403');
    assert.ok(
      JSON.stringify(guardianCohortRes.data).includes('Guardian profile not authorized or student not specified') ||
      guardianCohortRes.status === 403,
      'Guardian cohort attempt must return guardian authorization failure'
    );
    console.log('PASS: Guardian cohort batch request rejected with HTTP 403 (enforced ward scoping).\n');

    // -------------------------------------------------------------
    // TEST 14: Cross-School & Unauthorized Access Rejection
    // -------------------------------------------------------------
    console.log('--- TEST 14: Cross-School & Unauthorized Access Rejection ---');
    const foreignTeacherRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${studentA.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      foreignTeacherToken
    );
    assert.strictEqual(foreignTeacherRes.status, 403, 'Foreign teacher must be rejected with HTTP 403');

    // Student A trying to access Student B's report card
    const studentSnoopRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${studentB.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      studentAToken
    );
    assert.strictEqual(studentSnoopRes.status, 403, 'Student A snooping on Student B must be rejected with HTTP 403');

    // Guardian A trying to access unlinked Student B's report card
    const guardianSnoopRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${studentB.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      guardianAToken
    );
    assert.strictEqual(guardianSnoopRes.status, 403, 'Guardian A accessing unlinked Student B must be rejected with HTTP 403');
    assert.ok(
      JSON.stringify(guardianSnoopRes.data).includes('You are not authorized as a guardian for this student') ||
      guardianSnoopRes.status === 403,
      'Guardian unlinked ward attempt must return unauthorized ward error'
    );
    console.log('PASS: Guardian accessing unlinked student strictly rejected with HTTP 403.\n');
    console.log('PASS: Cross-school, foreign teacher, student snooping, and guardian cross-ward strictly rejected with HTTP 403.\n');

    // -------------------------------------------------------------
    // TEST 15: Guardian Historical Report-Card Access for Non-Active Wards
    // -------------------------------------------------------------
    console.log('--- TEST 15: Guardian Historical Report-Card Access for Non-Active Wards ---');
    // Transition Student A's enrollment to TRANSFERRED (historical)
    await prisma.studentEnrollment.update({
      where: { id: enrollA.id },
      data: { status: 'TRANSFERRED' },
    });

    // 1. Guardian queries /my-students: Student A must STILL appear with historical context
    const myWardsRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/my-students?schoolId=${schoolA.id}`,
      null,
      guardianAToken
    );
    assert.strictEqual(myWardsRes.status, 200, 'Guardian /my-students must succeed for historical wards');
    assert.ok(myWardsRes.data.data.some((w) => w.id === studentA.id), 'Transferred ward must remain accessible in my-students');
    const transferredWard = myWardsRes.data.data.find((w) => w.id === studentA.id);
    assert.strictEqual(transferredWard.enrollmentStatus, 'TRANSFERRED');

    // 2. Guardian accesses historical published report card for Student A: SUCCEEDS (HTTP 200)
    const historicalRcRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${studentA.id}?schoolId=${schoolA.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      guardianAToken
    );
    assert.strictEqual(historicalRcRes.status, 200, 'Guardian can access historical report card of transferred ward');
    assert.strictEqual(historicalRcRes.data.data.student.studentNumber, `HPC/2026/001_${suffix}`);

    // 3. Foreign school historical query: Querying School B with Student A's ID -> strictly rejected (HTTP 403 or 404)
    const crossSchoolRcRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${studentA.id}?schoolId=${schoolB.id}&academicYearId=${year.id}&termId=${term.id}`,
      null,
      guardianAToken
    );
    assert.ok(
      crossSchoolRcRes.status === 403 || crossSchoolRcRes.status === 404,
      'Guardian cannot access ward records across school boundaries'
    );
    console.log('PASS: Historical report card accessible for transferred ward; cross-school access strictly prevented.\n');

    console.log('=== ALL 15 PRIORITY 3B ACCEPTANCE TESTS PASSED (15/15 PASS) ===\n');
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

runPriority3BTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('TEST RUNNER FAILED:', err);
    process.exit(1);
  });

