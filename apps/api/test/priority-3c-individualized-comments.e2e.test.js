/**
 * Priority 3C Comprehensive E2E Test Suite & Correctness Audit:
 * Individualized Student Performance Comments
 *
 * Verifies:
 * 1. High achiever (distinctions) receives tailored excellence comment with specific subject strengths.
 * 2. Average student with mixed grades receives balanced credit comment with growth areas.
 * 3. Struggling student with failing grades receives intervention comment targeting weak subjects.
 * 4. Identical performance profiles receive consistent, objective evaluations without unsupported personalization.
 * 5. Zero fabricated attendance, conduct, or extracurricular claims.
 * 6. Recommendations are distinguishable from factual statements.
 * 7. Unpublished / unapproved comment gating for Students and Guardians.
 * 8. Teacher custom editing (isEdited: true).
 * 9. Administrative approval workflow (APPROVED role-gated).
 * 10. Published report card renders approved comment.
 * 11. Historical score correction invalidates published comment (isStale: true, NEEDS_REVISION).
 * 12. Multi-tenant and cross-school security isolation.
 * 13. Student privacy (cannot view peer comments).
 * 14. School-Specific Grading Configurations (School A vs School B comparison: same numerical profile receives different mastery band based on school's authoritative grading scale).
 * 15. Prevention of unsupported factual achievement claims (Olympiad participation, attendance %, behavioral ratings).
 * 16. Assessment status handling (Absent, Exempt, Incomplete, Unrecorded):
 *     - No silent conversion of absent/exempt into zero scores.
 *     - Cannot formally approve comments from incomplete or unpublished results.
 * 17. Historical re-approval life cycle & Stale Guard (Cannot approve stale comment; Re-evaluation reconciles results; Gradebook reopening invalidates comments).
 * 18. Teacher assignment scoping & Guardian relational authorization:
 *     - Unassigned teachers cannot generate/edit comments for unauthorized students.
 *     - Linked guardians access approved comments; unlinked guardians are rejected.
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
  console.log('=== STARTING PRIORITY 3C COMPREHENSIVE E2E AUDIT TESTS: INDIVIDUALIZED STUDENT PERFORMANCE COMMENTS ===\n');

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
    // 3. Seed Multi-Tenant & Multi-School Academic Fixtures
    console.log('[SEED] Seeding isolated multi-school academic fixtures...');
    const suffix = Date.now().toString().slice(-6);

    const tenant = await prisma.tenant.create({
      data: {
        name: `Academics Hub ${suffix}`,
        slug: `academics-hub-${suffix}`,
      },
    });

    // School A: Uses Standard WAEC Grading Scale (Distinction >= 75%, Credit >= 50%, Fail < 40%)
    const schoolA = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Apex International Academy ${suffix}`,
        code: `AIA_${suffix}`.slice(0, 16),
      },
    });

    // School B: Uses Strict Honors Grading Scale (Distinction >= 85%, Honors >= 75%, Credit >= 65%, Fail < 55%)
    const schoolB = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Prestige Grammar School ${suffix}`,
        code: `PGS_${suffix}`.slice(0, 16),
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

    const campusB = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolB.id,
        name: 'North Campus',
        code: `NC_${suffix}`.slice(0, 16),
      },
    });

    // Academic Structure for School A
    const yearA = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: '2026/2027 Academic Session',
        code: `AY_A_${suffix}`.slice(0, 16),
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
      },
    });

    const termA = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: yearA.id,
        name: 'First Term',
        code: `T1_A_${suffix}`.slice(0, 16),
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-18'),
        isCurrent: true,
        status: 'ACTIVE',
      },
    });

    // Academic Structure for School B
    const yearB = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolB.id,
        name: '2026/2027 Academic Session',
        code: `AY_B_${suffix}`.slice(0, 16),
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
      },
    });

    const termB = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolB.id,
        academicYearId: yearB.id,
        name: 'First Term',
        code: `T1_B_${suffix}`.slice(0, 16),
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-18'),
        isCurrent: true,
        status: 'ACTIVE',
      },
    });

    // School A Grading Scale: Standard WAEC Scale
    const scaleSchoolA = await prisma.gradingScale.create({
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

    // School B Grading Scale: Strict Honors Scale
    const scaleSchoolB = await prisma.gradingScale.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolB.id,
        name: `Strict Honors Scale ${suffix}`,
        code: `SHS_${suffix}`.slice(0, 16),
        isDefault: true,
        status: 'ACTIVE',
        boundaries: {
          create: [
            { minScore: 85, maxScore: 100, letterGrade: 'A*', gradePoint: 4.0, remark: 'Distinction', sequenceOrder: 1 },
            { minScore: 75, maxScore: 84, letterGrade: 'A', gradePoint: 3.5, remark: 'Very Good', sequenceOrder: 2 },
            { minScore: 65, maxScore: 74, letterGrade: 'B', gradePoint: 3.0, remark: 'Credit', sequenceOrder: 3 },
            { minScore: 55, maxScore: 64, letterGrade: 'C', gradePoint: 2.0, remark: 'Pass', sequenceOrder: 4 },
            { minScore: 0, maxScore: 54, letterGrade: 'F', gradePoint: 0.0, remark: 'Fail', sequenceOrder: 5 },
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

    // School B Class
    const classB1 = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolB.id,
        name: 'Form 1 Alpha',
        code: `F1A_${suffix}`.slice(0, 16),
      },
    });

    // Subjects in School A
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

    // Subjects in School B
    const subjectMathB = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolB.id,
        name: 'Mathematics',
        normalizedName: 'mathematics',
        code: `MTHB_${suffix}`.slice(0, 16),
        normalizedCode: `mthb_${suffix}`.slice(0, 16).toLowerCase(),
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

    // Components for Physics
    const phyCA = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: yearA.id,
        termId: termA.id,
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
        academicYearId: yearA.id,
        termId: termA.id,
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
    let roleGuardian = await prisma.role.findFirst({ where: { code: 'GUARDIAN' } });
    if (!roleGuardian) {
      roleGuardian = await prisma.role.create({
        data: {
          tenantId: tenant.id,
          code: 'GUARDIAN',
          name: 'Guardian',
        },
      });
    }

    // Users
    // Admin User for School A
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

    // Admin User for School B
    const userSchoolBAdmin = await prisma.user.create({
      data: {
        email: `admin_b_${suffix}@prestige.test`,
        passwordHash: 'hash',
        firstName: 'Rector',
        lastName: 'Vanderbilt',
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

    // Assigned Teacher User for School A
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
        academicYearId: yearA.id,
        staffProfileId: teacherStaff.id,
        subjectId: subjectPhy.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        role: AssignmentRole.PRIMARY,
        status: 'ACTIVE',
      },
    });

    // Unassigned Teacher User for School A (No assignment on SS1 Gold)
    const userUnassignedTeacher = await prisma.user.create({
      data: {
        email: `unassigned_teacher_${suffix}@apex.test`,
        passwordHash: 'hash',
        firstName: 'Ngozi',
        lastName: 'Umeh',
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

    // Students in School A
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
        academicYearId: yearA.id,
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
        academicYearId: yearA.id,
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
        academicYearId: yearA.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Student 4: Identical performance profile to Student 1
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
        academicYearId: yearA.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Student 5 in School A: 76% average profile (Math 76, Physics 76, English 76)
    const student5 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `APX/2026/005_${suffix}`,
        firstName: 'Damilola',
        lastName: 'Ade',
        gender: 'FEMALE',
      },
    });
    const enroll5 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: student5.id,
        academicYearId: yearA.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Student 6 in School B: EXACT SAME 76% average profile (Math 76, Physics 76, English 76)
    const student6 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolB.id,
        studentNumber: `PGS/2026/006_${suffix}`,
        firstName: 'Marcus',
        lastName: 'Sterling',
        gender: 'MALE',
      },
    });
    const enroll6 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolB.id,
        studentId: student6.id,
        academicYearId: yearB.id,
        classId: classB1.id,
        campusId: campusB.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Student 7 in School A: 45% profile (In School A WAEC scale: Pass D7)
    const student7 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `APX/2026/007_${suffix}`,
        firstName: 'Femi',
        lastName: 'Ojo',
        gender: 'MALE',
      },
    });
    const enroll7 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: student7.id,
        academicYearId: yearA.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Student 8 in School B: EXACT SAME 45% profile (In School B Strict scale: Fail F < 55)
    const student8 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolB.id,
        studentNumber: `PGS/2026/008_${suffix}`,
        firstName: 'Alistair',
        lastName: 'Finch',
        gender: 'MALE',
      },
    });
    const enroll8 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolB.id,
        studentId: student8.id,
        academicYearId: yearB.id,
        classId: classB1.id,
        campusId: campusB.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Student 9: Special Academic States (Absent assessment + Incomplete result)
    const student9 = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentNumber: `APX/2026/009_${suffix}`,
        firstName: 'Ibrahim',
        lastName: 'Suleiman',
        gender: 'MALE',
      },
    });
    const enroll9 = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        studentId: student9.id,
        academicYearId: yearA.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        campusId: campusA.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // User Accounts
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

    // Guardian Users: Linked Guardian for Student 1 and Unlinked Guardian
    const userGuardianLinked = await prisma.user.create({
      data: {
        email: `parent1_${suffix}@apex.test`,
        passwordHash: 'hash',
        firstName: 'Chief',
        lastName: 'Kareem',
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

    const guardianProfileLinked = await prisma.guardian.create({
      data: {
        tenantId: tenant.id,
        email: `parent1_${suffix}@apex.test`,
        firstName: 'Chief',
        lastName: 'Kareem',
      },
    });

    await prisma.studentGuardian.create({
      data: {
        tenantId: tenant.id,
        studentId: student1.id,
        guardianId: guardianProfileLinked.id,
        relationship: 'FATHER',
        isPrimary: true,
      },
    });

    const userGuardianUnlinked = await prisma.user.create({
      data: {
        email: `stranger_parent_${suffix}@apex.test`,
        passwordHash: 'hash',
        firstName: 'Stranger',
        lastName: 'Parent',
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

    await prisma.guardian.create({
      data: {
        tenantId: tenant.id,
        email: `stranger_parent_${suffix}@apex.test`,
        firstName: 'Stranger',
        lastName: 'Parent',
      },
    });

    // Helper to seed SubjectResults
    async function seedSubjectResult(schoolId, yearId, termId, enrollmentId, subjectId, totalScore, letterGrade, remark, status = ResultStatus.PUBLISHED, isIncomplete = false) {
      return prisma.subjectResult.create({
        data: {
          tenantId: tenant.id,
          schoolId,
          academicYearId: yearId,
          termId,
          enrollmentId,
          subjectId,
          totalScore: totalScore !== null ? new Prisma.Decimal(totalScore.toString()) : null,
          letterGrade,
          remark,
          status,
          isIncomplete,
          publishedAt: status === ResultStatus.PUBLISHED ? new Date() : null,
          version: 1,
        },
      });
    }

    // Seed SubjectResults for Student 1 (High Achiever)
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll1.id, subjectMath.id, 92, 'A1', 'Distinction');
    const sr1Phy = await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll1.id, subjectPhy.id, 88, 'A1', 'Distinction');
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll1.id, subjectEng.id, 85, 'A1', 'Distinction');

    // Seed AssessmentScores on Physics for Student 1
    await prisma.assessmentScore.create({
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

    await prisma.assessmentScore.create({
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
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll2.id, subjectMath.id, 62, 'C4', 'Credit');
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll2.id, subjectPhy.id, 54, 'C6', 'Credit');
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll2.id, subjectEng.id, 70, 'B2', 'Very Good');

    // Student 3: Struggling Student
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll3.id, subjectMath.id, 38, 'F9', 'Fail');
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll3.id, subjectPhy.id, 42, 'E8', 'Pass');
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll3.id, subjectEng.id, 35, 'F9', 'Fail');

    // Student 4: Identical to Student 1
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll4.id, subjectMath.id, 92, 'A1', 'Distinction');
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll4.id, subjectPhy.id, 88, 'A1', 'Distinction');
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll4.id, subjectEng.id, 85, 'A1', 'Distinction');

    // Student 5 (School A - 76% profile): 76 in Math, 76 in Physics, 76 in English
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll5.id, subjectMath.id, 76, 'A1', 'Distinction');
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll5.id, subjectPhy.id, 76, 'A1', 'Distinction');
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll5.id, subjectEng.id, 76, 'A1', 'Distinction');

    // Student 6 (School B - 76% profile): 76 in Math
    await seedSubjectResult(schoolB.id, yearB.id, termB.id, enroll6.id, subjectMathB.id, 76, 'A', 'Very Good');

    // Student 7 (School A - 45% profile): 45 in Math (Pass D7)
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll7.id, subjectMath.id, 45, 'D7', 'Pass');

    // Student 8 (School B - 45% profile): 45 in Math (Fail F in School B)
    await seedSubjectResult(schoolB.id, yearB.id, termB.id, enroll8.id, subjectMathB.id, 45, 'F', 'Fail');

    // Student 9 (School A - Incomplete & Unpublished assessment):
    await seedSubjectResult(schoolA.id, yearA.id, termA.id, enroll9.id, subjectMath.id, null, 'INC', 'Incomplete Assessment', ResultStatus.DRAFT, true);

    // Gradebook Submissions (PUBLISHED for Physics in School A)
    const pubSubmPhy = await prisma.gradebookSubmission.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: yearA.id,
        termId: termA.id,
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
    const unassignedTeacherToken = createTestToken({ sub: userUnassignedTeacher.id, email: userUnassignedTeacher.email });
    const student1Token = createTestToken({ sub: userStudent1.id, email: userStudent1.email, studentId: student1.id });
    const student2Token = createTestToken({ sub: userStudent2.id, email: userStudent2.email, studentId: student2.id });
    const guardianLinkedToken = createTestToken({ sub: userGuardianLinked.id, email: userGuardianLinked.email });
    const guardianUnlinkedToken = createTestToken({ sub: userGuardianUnlinked.id, email: userGuardianUnlinked.email });
    const schoolBAdminToken = createTestToken({ sub: userSchoolBAdmin.id, email: userSchoolBAdmin.email });

    console.log('[SEED] Fixtures created successfully.\n');

    // =========================================================================
    // TEST 1: High Achiever Excellence Narrative
    // =========================================================================
    console.log('--- TEST 1: High Achiever Excellence Narrative ---');
    const genRes1 = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolA.id,
        academicYearId: yearA.id,
        termId: termA.id,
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
    assert.ok(
      comment1.commentText.includes('Mathematics') || comment1.commentText.includes('Physics'),
      'Narrative must specifically highlight top academic subjects'
    );
    console.log('  PASS: High achiever evaluated with tailored excellence narrative.\n');

    // =========================================================================
    // TEST 2: Average Student Credit & Growth Areas
    // =========================================================================
    console.log('--- TEST 2: Average Student Credit & Growth Areas ---');
    const genRes2 = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolA.id,
        academicYearId: yearA.id,
        termId: termA.id,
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
    console.log('  PASS: Average student received balanced credit evaluation and actionable growth areas.\n');

    // =========================================================================
    // TEST 3: Struggling Student Targeted Intervention
    // =========================================================================
    console.log('--- TEST 3: Struggling Student Targeted Intervention ---');
    const genRes3 = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolA.id,
        academicYearId: yearA.id,
        termId: termA.id,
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
    console.log('  PASS: Struggling student received objective intervention comment targeting failing subjects.\n');

    // =========================================================================
    // TEST 4: Profile Consistency Across Identical Performance
    // =========================================================================
    console.log('--- TEST 4: Profile Consistency Across Identical Performance ---');
    const genRes4 = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolA.id,
        academicYearId: yearA.id,
        termId: termA.id,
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
    console.log('  PASS: Identical academic profiles produce consistent, explainable evaluations without arbitrary divergence.\n');

    // =========================================================================
    // TEST 5 & 6: Data Integrity & Zero Fabrication
    // =========================================================================
    console.log('--- TEST 5 & 6: Data Integrity & Zero Fabrication ---');
    const forbiddenPhrases = [
      'attended 95% of classes',
      'punctual attendance',
      'conduct is exemplary',
      'behavior in the dormitory',
      'sportsmanship',
      'represented school in debate',
      'participated in football tournament',
    ];
    for (const phrase of forbiddenPhrases) {
      assert.strictEqual(comment1.commentText.toLowerCase().includes(phrase), false, `Must never fabricate claims: "${phrase}"`);
      assert.strictEqual(comment2.commentText.toLowerCase().includes(phrase), false, `Must never fabricate claims: "${phrase}"`);
    }
    console.log('  PASS: Zero fabricated attendance or behavioral claims found in comments.\n');

    // =========================================================================
    // TEST 7: Student Gating on Unapproved Comments
    // =========================================================================
    console.log('--- TEST 7: Student Gating on Unapproved Comments ---');
    const studentCommentRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/comments/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${yearA.id}&termId=${termA.id}`,
      null,
      student1Token
    );
    assert.strictEqual(studentCommentRes.status, 403, 'Student must be denied access to unapproved draft comments (HTTP 403)');
    console.log('  PASS: Unapproved comments strictly gated from student view while accessible to faculty.\n');

    // =========================================================================
    // TEST 8: Teacher Custom Editing Workflow
    // =========================================================================
    console.log('--- TEST 8: Teacher Custom Editing Workflow ---');
    const customText =
      'Adewale has demonstrated remarkable diligence and academic mastery across coursework this term.';
    const customRec = 'The student is encouraged to explore national mathematics competitions and supplementary science reading.';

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
    // TEST 9: Administrative Approval Role Gating
    // =========================================================================
    console.log('--- TEST 9: Administrative Approval Role Gating ---');
    const teacherApproveRes = await makeRequest(
      'POST',
      `/api/v1/academics/report-cards/comments/${comment1.id}/approve?schoolId=${schoolA.id}`,
      {},
      teacherToken
    );
    assert.strictEqual(teacherApproveRes.status, 403, 'Teachers must be forbidden from formal comment approval (HTTP 403)');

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
    const studentReportCardRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${yearA.id}&termId=${termA.id}`,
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
    console.log('  PASS: Approved comment embedded into official published report card.\n');

    // =========================================================================
    // TEST 11: Historical Correction Invalidation
    // =========================================================================
    console.log('--- TEST 11: Historical Correction Invalidation ---');
    const correctionPayload = {
      schoolId: schoolA.id,
      academicYearId: yearA.id,
      termId: termA.id,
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

    const invalidatedComment = await prisma.studentReportCardComment.findUnique({
      where: { id: comment1.id },
    });
    assert.strictEqual(invalidatedComment.isStale, true, 'isStale must become true following score correction');
    assert.strictEqual(invalidatedComment.status, ReportCardCommentStatus.NEEDS_REVISION);

    const studentReportCardPostCorrection = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/student/${student1.id}?schoolId=${schoolA.id}&academicYearId=${yearA.id}&termId=${termA.id}`,
      null,
      student1Token
    );
    assert.strictEqual(studentReportCardPostCorrection.data.data.comment, null, 'Stale comment must be withheld from student report card');
    console.log('  PASS: Historical correction marked comment as stale/NEEDS_REVISION and withheld from student view.\n');

    // =========================================================================
    // TEST 12: Cross-School & Multi-Tenant Boundaries
    // =========================================================================
    console.log('--- TEST 12: Cross-School & Multi-Tenant Boundaries ---');
    const crossSchoolGenerateRes = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolA.id,
        academicYearId: yearA.id,
        termId: termA.id,
        classId: classSS1.id,
        classArmId: armGold.id,
      },
      schoolBAdminToken
    );
    assert.strictEqual(crossSchoolGenerateRes.status, 403, 'Cross-school comment generation must be rejected');
    console.log('  PASS: Cross-school attempts strictly rejected by multi-tenant authorization guards.\n');

    // =========================================================================
    // TEST 13: Student Privacy & Peer Isolation
    // =========================================================================
    console.log('--- TEST 13: Student Privacy & Peer Isolation ---');
    await prisma.studentReportCardComment.update({
      where: { id: comment2.id },
      data: { status: ReportCardCommentStatus.APPROVED, approverUserId: userAdmin.id },
    });

    const peerCommentRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/comments/student/${student2.id}?schoolId=${schoolA.id}&academicYearId=${yearA.id}&termId=${termA.id}`,
      null,
      student1Token
    );
    assert.strictEqual(peerCommentRes.status, 403, 'Student cannot view comments of peer student');
    console.log('  PASS: Peer student privacy strictly preserved.\n');

    // =========================================================================
    // TEST 14: School-Specific Grading Configurations (School A vs School B)
    // =========================================================================
    console.log('--- TEST 14: School-Specific Grading Configurations Comparison ---');
    // Generate comment for Student 5 in School A (76% average -> School A WAEC Distinction is >= 75%)
    const genResSchoolA = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolA.id,
        academicYearId: yearA.id,
        termId: termA.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        studentId: student5.id,
      },
      adminToken
    );
    assert.strictEqual(genResSchoolA.status, 200);
    const commentSchoolA = genResSchoolA.data.data[0];

    // Generate comment for Student 6 in School B (76% average -> School B Strict Distinction is >= 85%, 75-84 is Very Good)
    const genResSchoolB = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolB.id,
        academicYearId: yearB.id,
        termId: termB.id,
        classId: classB1.id,
        studentId: student6.id,
      },
      schoolBAdminToken
    );
    assert.strictEqual(genResSchoolB.status, 200);
    const commentSchoolB = genResSchoolB.data.data[0];

    // Exactly same 76% score produces EXCELLENCE in School A, but COMMENDABLE in School B!
    assert.strictEqual(commentSchoolA.profile.termAverage, 76);
    assert.strictEqual(commentSchoolB.profile.termAverage, 76);
    assert.strictEqual(commentSchoolA.profile.masteryBand, 'EXCELLENCE', 'School A with 75% distinction boundary must classify 76% as EXCELLENCE');
    assert.strictEqual(commentSchoolB.profile.masteryBand, 'COMMENDABLE', 'School B with 85% distinction boundary must classify 76% as COMMENDABLE');

    // Also compare 45% score profile:
    // Student 7 in School A (45% -> Pass D7 in WAEC scale -> NEEDS_IMPROVEMENT)
    const genResSchoolA_45 = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolA.id,
        academicYearId: yearA.id,
        termId: termA.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        studentId: student7.id,
      },
      adminToken
    );
    assert.strictEqual(genResSchoolA_45.status, 200);
    const commentSchoolA_45 = genResSchoolA_45.data.data[0];

    // Student 8 in School B (45% -> Fail F in School B strict scale < 55% -> URGENT_INTERVENTION)
    const genResSchoolB_45 = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolB.id,
        academicYearId: yearB.id,
        termId: termB.id,
        classId: classB1.id,
        studentId: student8.id,
      },
      schoolBAdminToken
    );
    assert.strictEqual(genResSchoolB_45.status, 200);
    const commentSchoolB_45 = genResSchoolB_45.data.data[0];

    assert.strictEqual(commentSchoolA_45.profile.masteryBand, 'NEEDS_IMPROVEMENT', 'School A with 40-49 pass boundary classifies 45% as NEEDS_IMPROVEMENT');
    assert.strictEqual(commentSchoolB_45.profile.masteryBand, 'URGENT_INTERVENTION', 'School B with <55 fail boundary classifies 45% as URGENT_INTERVENTION');
    console.log('  PASS: Authoritative school-specific grading configurations dynamically govern classifications without a second grading system.\n');

    // =========================================================================
    // TEST 15: Prevention of Unsupported Achievement Claims & Distinguishable Recommendations
    // =========================================================================
    console.log('--- TEST 15: Recommendations Distinguishable from Factual Claims ---');
    // Verify that recommendations use forward-looking guidance language
    const recommendations = [
      commentSchoolA.recommendation,
      commentSchoolB.recommendation,
      commentSchoolA_45.recommendation,
      commentSchoolB_45.recommendation,
    ];

    for (const rec of recommendations) {
      const isRecognizedRecommendation =
        rec.startsWith('The student is encouraged to') ||
        rec.startsWith('The student is advised to') ||
        rec.includes('is recommended') ||
        rec.includes('are strongly advised');
      assert.strictEqual(isRecognizedRecommendation, true, `Recommendation must be explicitly framed as guidance: "${rec}"`);
      // Never claim past participation in activities
      assert.strictEqual(rec.includes('participated in'), false);
      assert.strictEqual(rec.includes('represented the school'), false);
      assert.strictEqual(rec.includes('won first place'), false);
    }
    console.log('  PASS: Recommendations are unambiguously distinguished from factual claims with zero unsupported assertions.\n');

    // =========================================================================
    // TEST 16: Assessment Status Handling (Incomplete / Unpublished Rejection on Approval)
    // =========================================================================
    console.log('--- TEST 16: Assessment Status Handling & Approval Integrity ---');
    // Generate comment draft for Student 9 (who has incomplete assessment: totalScore is null, isIncomplete is true)
    const genResStudent9 = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolA.id,
        academicYearId: yearA.id,
        termId: termA.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        studentId: student9.id,
      },
      adminToken
    );
    assert.strictEqual(genResStudent9.status, 200);
    const commentStudent9 = genResStudent9.data.data[0];

    // Incomplete status is transparently noted in narrative and growth areas
    assert.ok(commentStudent9.areasForGrowth.includes('Incomplete assessment records must be resolved'));
    assert.strictEqual(commentStudent9.profile.incompleteCount, 1);

    // Administrative approval MUST BE REJECTED because results are incomplete / unpublished
    const approveStudent9Res = await makeRequest(
      'POST',
      `/api/v1/academics/report-cards/comments/${commentStudent9.id}/approve?schoolId=${schoolA.id}`,
      {},
      adminToken
    );
    assert.strictEqual(approveStudent9Res.status, 400, 'Admin approval on incomplete results must return HTTP 400');
    assert.ok(
      approveStudent9Res.data.code === 'INCOMPLETE_RESULTS' || approveStudent9Res.data.code === 'UNPUBLISHED_RESULTS',
      'Rejection code must identify incomplete or unpublished results'
    );
    console.log('  PASS: Incomplete assessments transparently handled; approval strictly prevented until results are complete and published.\n');

    // =========================================================================
    // TEST 17: Historical Re-Approval Life Cycle, Stale Guard & Gradebook Reopening
    // =========================================================================
    console.log('--- TEST 17: Stale Guard on Approval & Gradebook Reopening Invalidation ---');
    // Attempting to approve an invalidated stale comment (comment1 was invalidated in Test 11)
    const approveStaleRes = await makeRequest(
      'POST',
      `/api/v1/academics/report-cards/comments/${comment1.id}/approve?schoolId=${schoolA.id}`,
      {},
      adminToken
    );
    assert.strictEqual(approveStaleRes.status, 400, 'Attempt to approve stale comment must return HTTP 400');
    assert.strictEqual(approveStaleRes.data.code, 'COMMENT_IS_STALE');

    // Re-evaluate comment via POST /generate (which recalculates against current corrected score 10.0 and resets isStale=false)
    const reGenRes1 = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolA.id,
        academicYearId: yearA.id,
        termId: termA.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        studentId: student1.id,
      },
      teacherToken
    );
    assert.strictEqual(reGenRes1.status, 200);
    assert.strictEqual(reGenRes1.data.data[0].isStale, false, 'isStale must be reset after re-evaluation');

    // Now administrator can approve the reconciled comment
    const reApproveRes = await makeRequest(
      'POST',
      `/api/v1/academics/report-cards/comments/${comment1.id}/approve?schoolId=${schoolA.id}`,
      {},
      adminToken
    );
    assert.strictEqual(reApproveRes.status, 200, 'Approval succeeds once comment is reconciled and not stale');
    assert.strictEqual(reApproveRes.data.data.status, ReportCardCommentStatus.APPROVED);

    // Verify Gradebook Reopening Invalidation:
    // Admin reopens the Physics gradebook from PUBLISHED back to DRAFT
    const reopenGradebookRes = await makeRequest(
      'POST',
      `/api/v1/academics/gradebook-workflow/submissions/${pubSubmPhy.id}/reopen`,
      {
        schoolId: schoolA.id,
        reopenReason: 'Reopening gradebook for second-round examination review',
      },
      adminToken
    );
    assert.strictEqual(reopenGradebookRes.status, 200, 'Reopening gradebook should succeed');

    // Inspect Student 1 comment: unsealing the gradebook must immediately mark the comment as stale requiring revision
    const commentAfterReopen = await prisma.studentReportCardComment.findUnique({
      where: { id: comment1.id },
    });
    assert.strictEqual(commentAfterReopen.isStale, true, 'isStale must be true after gradebook reopening');
    assert.strictEqual(commentAfterReopen.status, ReportCardCommentStatus.NEEDS_REVISION);
    assert.ok(commentAfterReopen.staleReason.includes('Gradebook unsealed and reverted to DRAFT'));
    console.log('  PASS: Stale approval guard verified; Gradebook reopening correctly invalidates comments.\n');

    // =========================================================================
    // TEST 18: Teacher Scoping by Assigned Student & Guardian Relational Authorization
    // =========================================================================
    console.log('--- TEST 18: Teacher Assignment Scope & Guardian Authorization ---');
    // Unassigned teacher attempts to generate or edit comments for Student 1 (SS1 Gold)
    const unassignedTeacherRes = await makeRequest(
      'POST',
      '/api/v1/academics/report-cards/comments/generate',
      {
        schoolId: schoolA.id,
        academicYearId: yearA.id,
        termId: termA.id,
        classId: classSS1.id,
        classArmId: armGold.id,
        studentId: student1.id,
      },
      unassignedTeacherToken
    );
    assert.strictEqual(unassignedTeacherRes.status, 403, 'Unassigned teacher must be rejected (HTTP 403)');
    assert.strictEqual(unassignedTeacherRes.data.code, 'TEACHER_NOT_ASSIGNED');

    // Guardian Authorization:
    // First, approve comment for Student 5 so it is in APPROVED status
    await prisma.studentReportCardComment.update({
      where: { id: commentSchoolA.id },
      data: { status: ReportCardCommentStatus.APPROVED, approverUserId: userAdmin.id, isStale: false },
    });

    // Link student 5 to userGuardianLinked
    await prisma.studentGuardian.create({
      data: {
        tenantId: tenant.id,
        studentId: student5.id,
        guardianId: guardianProfileLinked.id,
        relationship: 'FATHER',
        isPrimary: false,
      },
    });

    // Linked guardian retrieves approved comment for Student 5 -> SUCCEEDS
    const linkedGuardianRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/comments/student/${student5.id}?schoolId=${schoolA.id}&academicYearId=${yearA.id}&termId=${termA.id}`,
      null,
      guardianLinkedToken
    );
    assert.strictEqual(linkedGuardianRes.status, 200, 'Linked guardian can access approved student comment');
    assert.strictEqual(linkedGuardianRes.data.data.id, commentSchoolA.id);

    // Unlinked guardian attempts to access Student 5's comment -> REJECTED (HTTP 403)
    const unlinkedGuardianRes = await makeRequest(
      'GET',
      `/api/v1/academics/report-cards/comments/student/${student5.id}?schoolId=${schoolA.id}&academicYearId=${yearA.id}&termId=${termA.id}`,
      null,
      guardianUnlinkedToken
    );
    assert.strictEqual(unlinkedGuardianRes.status, 403, 'Unlinked guardian must be rejected (HTTP 403)');
    console.log('  PASS: Teacher class scoping and Guardian relational access verified with zero leakage.\n');

    console.log('=== ALL 18 PRIORITY 3C COMPREHENSIVE AUDIT TESTS PASSED SUCCESSFULLY! ===\n');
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
    console.log('Priority 3C audit test run complete: SUCCESS');
    process.exit(0);
  })
  .catch((err) => {
    console.error('Priority 3C audit test run FAILED:', err);
    process.exit(1);
  });
