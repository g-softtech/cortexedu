/**
 * SchoolOS v2 — Step 5F Stage 5A: Multi-Tenant & Security Penetration Test Suite
 *
 * Validates:
 * 1. Cross-Tenant Isolation: Tenant B cannot read or mutate Tenant A policy, exams, questions, queue, or student attempts.
 * 2. Cross-School Isolation: Same-tenant School Admin A1 cannot access or administer School A2 exams or approval workflows.
 * 3. Answer-Key Secrecy: Student-facing responses and snapshots NEVER leak answer keys, correctness markers, or explanations.
 * 4. Role Authorization Regression: Enforces DEF-AUTH-01 (Principal and Vice Principal strictly denied; Dual roles authorized via admin).
 * 5. Data & Audit Integrity: Unauthorized requests fail closed without corrupting lifecycle status, questions, or audit logs.
 *
 * Target Database: schoolos_v2_test (Disposable Test Database)
 * API Base: http://127.0.0.1:3005
 */

const http = require('http');
const assert = require('assert');
const crypto = require('crypto');
const {
  PrismaClient,
  CBTPublishingPolicy,
  CBTAuditAction,
  CBTExamStatus,
  CBTAttemptStatus,
  CBTQuestionType,
  AssignmentRole,
  AssignmentStatus,
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
  StaffStatus,
  StaffType,
  Gender,
  PlatformRole,
  StudentStatus,
  EnrollmentStatus,
} = require('@schoolos/database');

const API_PORT = process.env.TEST_PORT || 3005;
const API_BASE = `http://127.0.0.1:${API_PORT}`;
const TEST_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';
process.env.DATABASE_URL = TEST_DB_URL;
process.env.DIRECT_URL = TEST_DB_URL;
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

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL: ${name}`);
    console.error(`    ${err.message}`);
    if (err.actual !== undefined && err.expected !== undefined) {
      console.error(`    Expected: ${err.expected}, Actual: ${err.actual}`);
    }
    failed++;
  }
}

async function runSuite() {
  console.log('\n======================================================================');
  console.log('SchoolOS v2 — Step 5F Stage 5A: Multi-Tenant & Security Penetration');
  console.log('======================================================================\n');

  // 1. Mandatory Preflight Safety Verification
  const dbCheck = await prisma.$queryRawUnsafe('SELECT current_database()');
  const activeDb = dbCheck[0].current_database;
  console.log(`Active Datasource: ${activeDb}`);
  assert.strictEqual(
    activeDb,
    'schoolos_v2_test',
    'Stage 5A penetration tests must run strictly against schoolos_v2_test.'
  );

  const runSuffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;

  // 2. Setup Multi-Tenant Infrastructure
  console.log('\nSetting up Multi-Tenant & Cross-School Test Fixtures...');

  // Roles
  const schoolAdminRole = (await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } })) ||
    (await prisma.role.create({
      data: { code: 'SCHOOL_ADMIN', name: 'School Admin', description: 'School Administrator', isSystem: true },
    }));

  const tenantAdminRole = (await prisma.role.findFirst({ where: { code: 'TENANT_ADMIN' } })) ||
    (await prisma.role.create({
      data: { code: 'TENANT_ADMIN', name: 'Tenant Admin', description: 'Tenant Administrator', isSystem: true },
    }));

  const teacherRole = (await prisma.role.findFirst({ where: { code: 'TEACHER' } })) ||
    (await prisma.role.create({
      data: { code: 'TEACHER', name: 'Teacher', description: 'Teacher', isSystem: true },
    }));

  // --- TENANT A ---
  const tenantA = await prisma.tenant.create({
    data: {
      name: `Tenant Alpha ${runSuffix}`,
      slug: `tenant-a-${runSuffix}`,
      status: TenantStatus.ACTIVE,
    },
  });

  const principalRoleA = await prisma.role.create({
    data: { tenantId: tenantA.id, code: 'PRINCIPAL', name: 'Principal', description: 'School Principal', isSystem: false },
  });

  const vicePrincipalRoleA = await prisma.role.create({
    data: { tenantId: tenantA.id, code: 'VICE_PRINCIPAL', name: 'Vice Principal', description: 'Vice Principal', isSystem: false },
  });

  // School A1
  const schoolA1 = await prisma.school.create({
    data: {
      tenantId: tenantA.id,
      name: `School Alpha 1 ${runSuffix}`,
      code: `SCH_A1_${runSuffix}`.slice(0, 16),
      status: SchoolStatus.ACTIVE,
    },
  });

  const campusA1 = await prisma.campus.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      name: `Campus A1 ${runSuffix}`,
      code: `CMP_A1_${runSuffix}`.slice(0, 16),
      status: SchoolStatus.ACTIVE,
    },
  });

  // School A2 (same tenant, separate school)
  const schoolA2 = await prisma.school.create({
    data: {
      tenantId: tenantA.id,
      name: `School Alpha 2 ${runSuffix}`,
      code: `SCH_A2_${runSuffix}`.slice(0, 16),
      status: SchoolStatus.ACTIVE,
    },
  });

  const campusA2 = await prisma.campus.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA2.id,
      name: `Campus A2 ${runSuffix}`,
      code: `CMP_A2_${runSuffix}`.slice(0, 16),
      status: SchoolStatus.ACTIVE,
    },
  });

  // --- TENANT B ---
  const tenantB = await prisma.tenant.create({
    data: {
      name: `Tenant Beta ${runSuffix}`,
      slug: `tenant-b-${runSuffix}`,
      status: TenantStatus.ACTIVE,
    },
  });

  const schoolB1 = await prisma.school.create({
    data: {
      tenantId: tenantB.id,
      name: `School Beta 1 ${runSuffix}`,
      code: `SCH_B1_${runSuffix}`.slice(0, 16),
      status: SchoolStatus.ACTIVE,
    },
  });

  const campusB1 = await prisma.campus.create({
    data: {
      tenantId: tenantB.id,
      schoolId: schoolB1.id,
      name: `Campus B1 ${runSuffix}`,
      code: `CMP_B1_${runSuffix}`.slice(0, 16),
      status: SchoolStatus.ACTIVE,
    },
  });

  // Academic Structures in School A1
  const academicYearA1 = await prisma.academicYear.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      name: `Academic Year 2026/2027 ${runSuffix}`,
      code: `AY_A1_${runSuffix}`.slice(0, 16),
      startDate: new Date('2026-09-01'),
      endDate: new Date('2027-07-31'),
      status: AcademicStatus.ACTIVE,
    },
  });

  const termA1 = await prisma.academicTerm.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      academicYearId: academicYearA1.id,
      name: `First Term ${runSuffix}`,
      code: `T1_A1_${runSuffix}`.slice(0, 16),
      startDate: new Date('2026-09-01'),
      endDate: new Date('2026-12-15'),
      status: AcademicStatus.ACTIVE,
    },
  });

  const subjectA1 = await prisma.subject.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      name: `Biology A1 ${runSuffix}`,
      normalizedName: `biology a1 ${runSuffix}`.toLowerCase(),
      code: `BIO_A1_${runSuffix}`.slice(0, 16),
      normalizedCode: `bio_a1_${runSuffix}`.toLowerCase().slice(0, 16),
      status: AcademicStatus.ACTIVE,
    },
  });

  const classA1 = await prisma.class.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      name: `Senior Secondary 1 ${runSuffix}`,
      code: `SS1_A1_${runSuffix}`.slice(0, 16),
      status: AcademicStatus.ACTIVE,
    },
  });

  const armA1 = await prisma.classArm.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      classId: classA1.id,
      campusId: campusA1.id,
      name: `Gold Arm ${runSuffix}`,
      code: `ARM_A1_${runSuffix}`.slice(0, 16),
      status: AcademicStatus.ACTIVE,
    },
  });

  let compSeq = 1;
  async function createComp(tenantId, schoolId, academicYearId, termId, subjectId, classId, title) {
    const at = await prisma.assessmentType.create({
      data: {
        tenantId,
        schoolId,
        name: `CA Type ${compSeq} ${runSuffix}`,
        code: `CAT_${compSeq}_${runSuffix}`.slice(0, 16),
      },
    });
    return prisma.assessmentComponent.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        termId,
        subjectId,
        classId,
        assessmentTypeId: at.id,
        title,
        maxScore: 20.00,
        weight: 20.00,
        sequenceOrder: compSeq++,
      },
    });
  }

  const compA1 = await createComp(tenantA.id, schoolA1.id, academicYearA1.id, termA1.id, subjectA1.id, classA1.id, 'Mid Term Assessment A1');

  // Academic Structures in School A2
  const academicYearA2 = await prisma.academicYear.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA2.id,
      name: `AY A2 ${runSuffix}`,
      code: `AY_A2_${runSuffix}`.slice(0, 16),
      startDate: new Date('2026-09-01'),
      endDate: new Date('2027-07-31'),
      status: AcademicStatus.ACTIVE,
    },
  });

  const termA2 = await prisma.academicTerm.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA2.id,
      academicYearId: academicYearA2.id,
      name: `T1 A2 ${runSuffix}`,
      code: `T1_A2_${runSuffix}`.slice(0, 16),
      startDate: new Date('2026-09-01'),
      endDate: new Date('2026-12-15'),
      status: AcademicStatus.ACTIVE,
    },
  });

  const subjectA2 = await prisma.subject.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA2.id,
      name: `Chemistry A2 ${runSuffix}`,
      normalizedName: `chemistry a2 ${runSuffix}`.toLowerCase(),
      code: `CHM_A2_${runSuffix}`.slice(0, 16),
      normalizedCode: `chm_a2_${runSuffix}`.toLowerCase().slice(0, 16),
      status: AcademicStatus.ACTIVE,
    },
  });

  const classA2 = await prisma.class.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA2.id,
      name: `SS2 A2 ${runSuffix}`,
      code: `SS2_A2_${runSuffix}`.slice(0, 16),
      status: AcademicStatus.ACTIVE,
    },
  });

  const compA2 = await createComp(tenantA.id, schoolA2.id, academicYearA2.id, termA2.id, subjectA2.id, classA2.id, 'Test A2');

  // User Creation Helper
  let staffSeq = 1;
  async function setupUser(tenantId, schoolId, campusId, prefix, roleIds = [], platformRole = PlatformRole.USER) {
    const user = await prisma.user.create({
      data: {
        email: `${prefix.toLowerCase()}_${runSuffix}@schoolos.test`,
        passwordHash: 'dummy-hash',
        firstName: prefix,
        lastName: 'User',
        platformRole,
        isActive: true,
        isSuspended: false,
      },
    });

    if (tenantId) {
      await prisma.tenantMembership.create({
        data: {
          tenantId,
          userId: user.id,
          status: 'ACTIVE',
          roleAssignments: {
            create: roleIds.map((roleId) => ({ roleId })),
          },
        },
      });
    }

    if (tenantId && schoolId) {
      await prisma.userSchoolAccess.create({
        data: {
          tenantId,
          schoolId,
          userId: user.id,
          campusId: campusId || null,
          status: 'ACTIVE',
        },
      });
    }

    let staff = null;
    if (tenantId && schoolId) {
      staff = await prisma.staffProfile.create({
        data: {
          tenantId,
          schoolId,
          userId: user.id,
          primaryCampusId: campusId || campusA1.id,
          staffNumber: `STF_${staffSeq++}_${Date.now().toString().slice(-6)}`.slice(0, 16),
          firstName: prefix,
          lastName: 'Staff',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('1990-01-01'),
          status: StaffStatus.ACTIVE,
          staffType: StaffType.ACADEMIC,
        },
      });
    }

    const token = createTestToken({ sub: user.id, email: user.email, platformRole });
    return { user, staff, token };
  }

  // --- Users in Tenant A ---
  const superAdmin = await setupUser(null, null, null, 'SuperAdmin', [], PlatformRole.SUPER_ADMIN);
  const tenantAdminA = await setupUser(tenantA.id, schoolA1.id, campusA1.id, 'TenantAdminA', [tenantAdminRole.id]);
  const schoolAdminA1 = await setupUser(tenantA.id, schoolA1.id, campusA1.id, 'SchoolAdminA1', [schoolAdminRole.id]);
  const schoolAdminA2 = await setupUser(tenantA.id, schoolA2.id, campusA2.id, 'SchoolAdminA2', [schoolAdminRole.id]);
  const dualSchoolAdminA = await setupUser(tenantA.id, schoolA1.id, campusA1.id, 'DualSchoolAdminA', [schoolAdminRole.id]);
  await prisma.userSchoolAccess.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA2.id,
      userId: dualSchoolAdminA.user.id,
      campusId: campusA2.id,
      status: 'ACTIVE',
    },
  });
  const teacherA1 = await setupUser(tenantA.id, schoolA1.id, campusA1.id, 'TeacherA1', [teacherRole.id]);
  const principalA1 = await setupUser(tenantA.id, schoolA1.id, campusA1.id, 'PrincipalA1', [principalRoleA.id]);
  const vicePrincipalA1 = await setupUser(tenantA.id, schoolA1.id, campusA1.id, 'VicePrincipalA1', [vicePrincipalRoleA.id]);
  const dualPrincipalAdminA1 = await setupUser(tenantA.id, schoolA1.id, campusA1.id, 'DualAdminA1', [principalRoleA.id, schoolAdminRole.id]);

  // Primary Teaching Assignment for Teacher A1 in School A1
  await prisma.teacherSubjectAssignment.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      academicYearId: academicYearA1.id,
      staffProfileId: teacherA1.staff.id,
      subjectId: subjectA1.id,
      classId: classA1.id,
      classArmId: armA1.id,
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  // Students in School A1
  const studentA1Id = crypto.randomUUID();
  const userStudentA1 = await prisma.user.create({
    data: {
      id: studentA1Id,
      email: `student_a1_${runSuffix}@schoolos.test`,
      passwordHash: 'dummy',
      firstName: 'Student',
      lastName: 'A1',
      platformRole: PlatformRole.USER,
      tenantMemberships: { create: { tenantId: tenantA.id, status: 'ACTIVE' } },
    },
  });
  const studentA1 = await prisma.student.create({
    data: {
      id: studentA1Id,
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      studentNumber: `STU_A1_${runSuffix}`.slice(0, 16),
      firstName: 'Student',
      lastName: 'A1',
      status: StudentStatus.ACTIVE,
    },
  });
  await prisma.studentEnrollment.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      studentId: studentA1.id,
      academicYearId: academicYearA1.id,
      classId: classA1.id,
      classArmId: armA1.id,
      campusId: campusA1.id,
      status: EnrollmentStatus.ACTIVE,
    },
  });
  const tokenStudentA1 = createTestToken({ sub: studentA1Id, email: userStudentA1.email, platformRole: PlatformRole.USER });

  // --- Users in Tenant B ---
  const tenantAdminB = await setupUser(tenantB.id, schoolB1.id, campusB1.id, 'TenantAdminB', [tenantAdminRole.id]);
  const schoolAdminB1 = await setupUser(tenantB.id, schoolB1.id, campusB1.id, 'SchoolAdminB1', [schoolAdminRole.id]);
  const teacherB1 = await setupUser(tenantB.id, schoolB1.id, campusB1.id, 'TeacherB1', [teacherRole.id]);

  const studentB1Id = crypto.randomUUID();
  const userStudentB1 = await prisma.user.create({
    data: {
      id: studentB1Id,
      email: `student_b1_${runSuffix}@schoolos.test`,
      passwordHash: 'dummy',
      firstName: 'Student',
      lastName: 'B1',
      platformRole: PlatformRole.USER,
      tenantMemberships: { create: { tenantId: tenantB.id, status: 'ACTIVE' } },
    },
  });
  const studentB1 = await prisma.student.create({
    data: {
      id: studentB1Id,
      tenantId: tenantB.id,
      schoolId: schoolB1.id,
      studentNumber: `STU_B1_${runSuffix}`.slice(0, 16),
      firstName: 'Student',
      lastName: 'B1',
      status: StudentStatus.ACTIVE,
    },
  });
  const tokenStudentB1 = createTestToken({ sub: studentB1Id, email: userStudentB1.email, platformRole: PlatformRole.USER });

  // 3. Establish Baseline Examinations in School A1
  // Configure Policy in School A1 to REQUIRE_APPROVAL
  await prisma.cBTSchoolConfig.upsert({
    where: { tenantId_schoolId: { tenantId: tenantA.id, schoolId: schoolA1.id } },
    create: { tenantId: tenantA.id, schoolId: schoolA1.id, publishingPolicy: CBTPublishingPolicy.REQUIRE_APPROVAL },
    update: { publishingPolicy: CBTPublishingPolicy.REQUIRE_APPROVAL },
  });

  // Draft Exam A1
  const examDraftA1 = await prisma.cBTExam.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      academicYearId: academicYearA1.id,
      termId: termA1.id,
      subjectId: subjectA1.id,
      classId: classA1.id,
      classArmId: armA1.id,
      authorId: teacherA1.staff.id,
      assessmentComponentId: compA1.id,
      title: `Draft Biology Exam ${runSuffix}`,
      instructions: 'Answer all questions.',
      durationMinutes: 30,
      totalMarks: 20.00,
      passMarks: 10.00,
      startDateTime: new Date('2026-11-01T08:00:00Z'),
      endDateTime: new Date('2026-11-01T16:00:00Z'),
      status: CBTExamStatus.DRAFT,
      questions: {
        create: [
          {
            questionType: CBTQuestionType.SINGLE_CHOICE,
            questionText: 'What is the powerhouse of the cell?',
            explanation: 'Mitochondria generates most ATP.',
            points: 10.00,
            orderIndex: 0,
            options: {
              create: [
                { content: 'Nucleus', isCorrect: false, orderIndex: 0 },
                { content: 'Mitochondria', isCorrect: true, orderIndex: 1 },
                { content: 'Ribosome', isCorrect: false, orderIndex: 2 },
              ],
            },
          },
          {
            questionType: CBTQuestionType.TRUE_FALSE,
            questionText: 'Water is composed of hydrogen and oxygen.',
            explanation: 'H2O consists of two hydrogen atoms and one oxygen atom.',
            points: 10.00,
            orderIndex: 1,
            options: {
              create: [
                { content: 'True', isCorrect: true, orderIndex: 0 },
                { content: 'False', isCorrect: false, orderIndex: 1 },
              ],
            },
          },
        ],
      },
    },
    include: { questions: { include: { options: true } } },
  });

  // Pending Approval Exam A1
  const compPendingA1 = await createComp(tenantA.id, schoolA1.id, academicYearA1.id, termA1.id, subjectA1.id, classA1.id, 'Pending Component A1');

  const examPendingA1 = await prisma.cBTExam.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      academicYearId: academicYearA1.id,
      termId: termA1.id,
      subjectId: subjectA1.id,
      classId: classA1.id,
      classArmId: armA1.id,
      authorId: teacherA1.staff.id,
      assessmentComponentId: compPendingA1.id,
      title: `Pending Review Exam ${runSuffix}`,
      durationMinutes: 40,
      totalMarks: 20.00,
      passMarks: 10.00,
      startDateTime: new Date('2026-11-01T08:00:00Z'),
      endDateTime: new Date('2026-11-01T18:00:00Z'),
      status: CBTExamStatus.PENDING_APPROVAL,
      submittedBy: teacherA1.user.id,
      submittedAt: new Date(),
      version: 2,
      questions: {
        create: [
          {
            questionType: CBTQuestionType.SINGLE_CHOICE,
            questionText: 'Pending Question 1',
            explanation: 'Secret Explanation A',
            points: 20.00,
            orderIndex: 0,
            options: {
              create: [
                { content: 'Option A (Correct)', isCorrect: true, orderIndex: 0 },
                { content: 'Option B', isCorrect: false, orderIndex: 1 },
              ],
            },
          },
        ],
      },
    },
    include: { questions: { include: { options: true } } },
  });

  // Approved Exam A1
  const compApprovedA1 = await createComp(tenantA.id, schoolA1.id, academicYearA1.id, termA1.id, subjectA1.id, classA1.id, 'Approved Component A1');

  const examApprovedA1 = await prisma.cBTExam.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      academicYearId: academicYearA1.id,
      termId: termA1.id,
      subjectId: subjectA1.id,
      classId: classA1.id,
      classArmId: armA1.id,
      authorId: teacherA1.staff.id,
      assessmentComponentId: compApprovedA1.id,
      title: `Approved Exam ${runSuffix}`,
      durationMinutes: 45,
      totalMarks: 20.00,
      passMarks: 10.00,
      startDateTime: new Date('2026-11-01T08:00:00Z'),
      endDateTime: new Date('2026-11-01T18:00:00Z'),
      status: CBTExamStatus.APPROVED,
      submittedBy: teacherA1.user.id,
      submittedAt: new Date(),
      approvedBy: schoolAdminA1.user.id,
      approvedAt: new Date(),
      version: 3,
      questions: {
        create: [
          {
            questionType: CBTQuestionType.SINGLE_CHOICE,
            questionText: 'Approved Question 1',
            explanation: 'Secret Explanation B',
            points: 20.00,
            orderIndex: 0,
            options: {
              create: [
                { content: 'Opt 1', isCorrect: true, orderIndex: 0 },
                { content: 'Opt 2', isCorrect: false, orderIndex: 1 },
              ],
            },
          },
        ],
      },
    },
    include: { questions: { include: { options: true } } },
  });

  // Published Exam A1 with sanitized presentation snapshot and server snapshot
  const compPublishedA1 = await createComp(tenantA.id, schoolA1.id, academicYearA1.id, termA1.id, subjectA1.id, classA1.id, 'Published Component A1');

  const questionPoints = 20.00;
  const examPublishedA1 = await prisma.cBTExam.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      academicYearId: academicYearA1.id,
      termId: termA1.id,
      subjectId: subjectA1.id,
      classId: classA1.id,
      classArmId: armA1.id,
      authorId: teacherA1.staff.id,
      assessmentComponentId: compPublishedA1.id,
      title: `Published Biology Assessment ${runSuffix}`,
      durationMinutes: 60,
      totalMarks: questionPoints,
      passMarks: 10.00,
      startDateTime: new Date(Date.now() - 3600000), // Started 1 hour ago
      endDateTime: new Date(Date.now() + 86400000),   // Ends in 24 hours
      status: CBTExamStatus.PUBLISHED,
      version: 4,
      publishedPayload: {
        examId: 'published-placeholder',
        totalMarks: questionPoints,
        questions: [
          {
            id: 'q1',
            questionType: 'SINGLE_CHOICE',
            questionText: 'Secret Question 1',
            explanation: 'TOP_SECRET_EXPLANATION_SERVER_SIDE',
            points: 20,
            options: [
              { id: 'opt1', content: 'Correct Ans', isCorrect: true },
              { id: 'opt2', content: 'Wrong Ans', isCorrect: false },
            ],
          },
        ],
      },
      presentationPayload: {
        examId: 'published-placeholder',
        totalMarks: questionPoints,
        questions: [
          {
            id: 'q1',
            questionType: 'SINGLE_CHOICE',
            questionText: 'Secret Question 1',
            points: 20,
            options: [
              { id: 'opt1', content: 'Correct Ans' },
              { id: 'opt2', content: 'Wrong Ans' },
            ],
          },
        ],
      },
      questions: {
        create: [
          {
            questionType: CBTQuestionType.SINGLE_CHOICE,
            questionText: 'Secret Question 1',
            explanation: 'TOP_SECRET_EXPLANATION_SERVER_SIDE',
            points: questionPoints,
            orderIndex: 0,
            options: {
              create: [
                { content: 'Correct Ans', isCorrect: true, orderIndex: 0 },
                { content: 'Wrong Ans', isCorrect: false, orderIndex: 1 },
              ],
            },
          },
        ],
      },
    },
    include: { questions: { include: { options: true } } },
  });

  // Active Attempt for Student A1 on Published Exam
  const attemptA1 = await prisma.cBTAttempt.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      examId: examPublishedA1.id,
      studentId: studentA1.id,
      status: CBTAttemptStatus.IN_PROGRESS,
      startedAt: new Date(),
      deadline: new Date(Date.now() + 3600000),
      seed: 'deterministic-seed-alpha',
      answers: {
        create: [
          {
            questionId: examPublishedA1.questions[0].id,
            answerPayload: { selectedOptionId: examPublishedA1.questions[0].options[0].id },
            version: 1,
          },
        ],
      },
    },
    include: { answers: true },
  });

  // Finalized Attempt for Secrecy Checks on Result Endpoint
  const compFinalized = await createComp(tenantA.id, schoolA1.id, academicYearA1.id, termA1.id, subjectA1.id, classA1.id, 'Finalized Component A1');

  const examFinalizedA1 = await prisma.cBTExam.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      academicYearId: academicYearA1.id,
      termId: termA1.id,
      subjectId: subjectA1.id,
      classId: classA1.id,
      classArmId: armA1.id,
      authorId: teacherA1.staff.id,
      assessmentComponentId: compFinalized.id,
      title: `Finalized Exam ${runSuffix}`,
      durationMinutes: 30,
      totalMarks: 20.00,
      startDateTime: new Date(Date.now() - 3600000),
      endDateTime: new Date(Date.now() + 86400000),
      status: CBTExamStatus.PUBLISHED,
      showScoreImmediate: true,
      questions: {
        create: [
          {
            questionType: CBTQuestionType.SINGLE_CHOICE,
            questionText: 'Result Check Question',
            explanation: 'CONFIDENTIAL_EXPLANATION_STRING',
            points: 20.00,
            options: {
              create: [
                { content: 'Option True (Correct)', isCorrect: true, orderIndex: 0 },
                { content: 'Option False', isCorrect: false, orderIndex: 1 },
              ],
            },
          },
        ],
      },
    },
    include: { questions: { include: { options: true } } },
  });

  const attemptFinalizedA1 = await prisma.cBTAttempt.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA1.id,
      examId: examFinalizedA1.id,
      studentId: studentA1.id,
      status: CBTAttemptStatus.SUBMITTED,
      startedAt: new Date(Date.now() - 1800000),
      deadline: new Date(Date.now() + 1800000),
      submittedAt: new Date(),
      totalScore: 20.00,
      percentage: 100.00,
      isPassed: true,
      seed: 'seed-fin',
      answers: {
        create: [
          {
            questionId: examFinalizedA1.questions[0].id,
            answerPayload: { selectedOptionId: examFinalizedA1.questions[0].options[0].id },
            isCorrect: true,
            awardedScore: 20.00,
            version: 2,
          },
        ],
      },
    },
  });

  // Exam in School A2 (for cross-school testing in same tenant)
  const examPendingA2 = await prisma.cBTExam.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA2.id,
      academicYearId: academicYearA2.id,
      termId: termA2.id,
      subjectId: subjectA2.id,
      classId: classA2.id,
      authorId: schoolAdminA2.staff.id,
      assessmentComponentId: compA2.id,
      title: `School A2 Exam ${runSuffix}`,
      durationMinutes: 30,
      totalMarks: 20.00,
      startDateTime: new Date('2026-11-01T08:00:00Z'),
      endDateTime: new Date('2026-11-01T18:00:00Z'),
      status: CBTExamStatus.PENDING_APPROVAL,
      submittedBy: schoolAdminA2.user.id,
      submittedAt: new Date(),
      version: 1,
    },
  });

  console.log('Test Fixtures successfully created. Commencing Penetration Tests...\n');

  // =========================================================================
  // GROUP A: CROSS-TENANT ISOLATION TESTS (Tenant B vs Tenant A)
  // =========================================================================
  console.log('--- Group A: Cross-Tenant Isolation ---');

  await test('A1. Tenant B Admin cannot read School A1 CBT policy (403 Forbidden)', async () => {
    const res = await makeRequest(
      'GET',
      `/api/v1/cbt/schools/${schoolA1.id}/policy`,
      null,
      tenantAdminB.token
    );
    assert.strictEqual(res.status, 403, 'Cross-tenant policy read must be rejected with 403 Forbidden');
  });

  await test('A2. Tenant B Admin cannot update School A1 CBT policy (403 Forbidden)', async () => {
    const res = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${schoolA1.id}/policy`,
      { policy: CBTPublishingPolicy.DIRECT_PUBLISH },
      tenantAdminB.token
    );
    assert.strictEqual(res.status, 403, 'Cross-tenant policy update must be rejected with 403 Forbidden');
  });

  await test('A3. Tenant B Admin cannot read School A1 exam details (403/404)', async () => {
    // Attempt 1: Scoped to School A1
    const resA = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/${examDraftA1.id}?schoolId=${schoolA1.id}`,
      null,
      tenantAdminB.token
    );
    assert.strictEqual(resA.status, 403, 'Querying another tenant school must return 403 Forbidden');

    // Attempt 2: Spoofed with School B1
    const resB = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/${examDraftA1.id}?schoolId=${schoolB1.id}`,
      null,
      tenantAdminB.token
    );
    assert.ok([403, 404].includes(resB.status), 'Foreign exam ID under School B1 must return 404 or 403');
  });

  await test('A4. Tenant B Teacher cannot modify School A1 exam questions (403 Forbidden)', async () => {
    const res = await makeRequest(
      'PUT',
      `/api/v1/cbt/exams/${examDraftA1.id}/questions`,
      {
        schoolId: schoolA1.id,
        questions: [
          {
            questionType: 'SINGLE_CHOICE',
            questionText: 'Hacked question',
            points: 20,
            options: [
              { content: 'A', isCorrect: true },
              { content: 'B', isCorrect: false },
            ],
          },
        ],
      },
      teacherB1.token
    );
    assert.strictEqual(res.status, 403, 'Cross-tenant question sync must return 403 Forbidden');
  });

  await test('A5. Tenant B Admin cannot inspect School A1 approval queue (403 Forbidden)', async () => {
    const res = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA1.id}`,
      null,
      tenantAdminB.token
    );
    assert.strictEqual(res.status, 403, 'Cross-tenant approval queue read must be rejected with 403');
  });

  await test('A6. Tenant B Admin cannot approve School A1 pending exam (403/404)', async () => {
    const res = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${examPendingA1.id}/approve`,
      { schoolId: schoolA1.id },
      tenantAdminB.token
    );
    assert.strictEqual(res.status, 403, 'Cross-tenant exam approve must be rejected with 403');
  });

  await test('A7. Tenant B Admin cannot return School A1 pending exam for correction (403/404)', async () => {
    const res = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${examPendingA1.id}/return`,
      { schoolId: schoolA1.id, reason: 'Cross-tenant unauthorized return reason' },
      tenantAdminB.token
    );
    assert.strictEqual(res.status, 403, 'Cross-tenant exam return must be rejected with 403');
  });

  await test('A8. Tenant B Admin cannot publish School A1 approved exam (403/404)', async () => {
    const res = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${examApprovedA1.id}/publish`,
      { schoolId: schoolA1.id },
      tenantAdminB.token
    );
    assert.strictEqual(res.status, 403, 'Cross-tenant publish must be rejected with 403');
  });

  await test('A9. Tenant B Student cannot start attempt on School A1 published exam (403 Forbidden)', async () => {
    const res = await makeRequest(
      'POST',
      '/api/v1/cbt/student/attempts/start',
      {
        schoolId: schoolA1.id,
        examId: examPublishedA1.id,
        studentId: studentB1.id,
      },
      tokenStudentB1
    );
    assert.strictEqual(res.status, 403, 'Cross-tenant attempt start must be rejected with 403 Forbidden');
  });

  await test('A10. Tenant B Student cannot view School A1 student active attempt session (403 Forbidden)', async () => {
    const res = await makeRequest(
      'GET',
      `/api/v1/cbt/student/attempts/${attemptA1.id}?schoolId=${schoolA1.id}`,
      null,
      tokenStudentB1
    );
    assert.strictEqual(res.status, 403, 'Cross-tenant attempt session read must be rejected with 403 Forbidden');
  });

  // =========================================================================
  // GROUP B: CROSS-SCHOOL ISOLATION (Same Tenant: School A1 vs School A2)
  // =========================================================================
  console.log('\n--- Group B: Cross-School Isolation within Same Tenant ---');

  await test('B1. School Admin A1 cannot update School A2 CBT policy (403 Forbidden)', async () => {
    const res = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${schoolA2.id}/policy`,
      { policy: CBTPublishingPolicy.DIRECT_PUBLISH },
      schoolAdminA1.token
    );
    assert.strictEqual(res.status, 403, 'School Admin A1 must not configure School A2 policy');
  });

  await test('B2. School Admin A1 cannot read School A2 approval queue (403 Forbidden)', async () => {
    const res = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA2.id}`,
      null,
      schoolAdminA1.token
    );
    assert.strictEqual(res.status, 403, 'School Admin A1 must not view School A2 approval queue');
  });

  await test('B3. School Admin A1 cannot approve School A2 pending exam (403 Forbidden)', async () => {
    const res = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${examPendingA2.id}/approve`,
      { schoolId: schoolA2.id },
      schoolAdminA1.token
    );
    assert.strictEqual(res.status, 403, 'School Admin A1 must not approve School A2 exam');
  });

  await test('B4. School Admin A1 cannot return School A2 pending exam for correction (403 Forbidden)', async () => {
    const res = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${examPendingA2.id}/return`,
      { schoolId: schoolA2.id, reason: 'Cross-school unauthorized return' },
      schoolAdminA1.token
    );
    assert.strictEqual(res.status, 403, 'School Admin A1 must not return School A2 exam');
  });

  await test('B5. Legitimate School and Tenant Admins access schools within their authorized scope (200 OK)', async () => {
    // School Admin A1 accesses School A1
    const resA1 = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA1.id}`,
      null,
      schoolAdminA1.token
    );
    assert.strictEqual(resA1.status, 200, 'School Admin A1 must access School A1 approval queue');

    // School Admin A2 accesses School A2
    const resA2 = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA2.id}`,
      null,
      schoolAdminA2.token
    );
    assert.strictEqual(resA2.status, 200, 'School Admin A2 must access School A2 approval queue');

    // Dual-School Admin (with active access to School A1 and School A2) accesses both
    const resDualA1 = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA1.id}`,
      null,
      dualSchoolAdminA.token
    );
    assert.strictEqual(resDualA1.status, 200, 'Dual School Admin must access School A1 approval queue');

    const resDualA2 = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA2.id}`,
      null,
      dualSchoolAdminA.token
    );
    assert.strictEqual(resDualA2.status, 200, 'Dual School Admin must access School A2 approval queue');

    // Tenant Admin A accesses both School A1 and School A2
    const resTenantA1 = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA1.id}`,
      null,
      tenantAdminA.token
    );
    assert.strictEqual(resTenantA1.status, 200, 'Tenant Admin A must access School A1 approval queue');

    const resTenantA2 = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA2.id}`,
      null,
      tenantAdminA.token
    );
    assert.strictEqual(resTenantA2.status, 200, 'Tenant Admin A must access School A2 approval queue');
  });

  await test('B6. Platform Super Admin can view approval queue across any tenant/school (200 OK)', async () => {
    const resA1 = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA1.id}`,
      null,
      superAdmin.token
    );
    assert.strictEqual(resA1.status, 200, 'Super Admin must access School A1 approval queue');

    const resB1 = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolB1.id}`,
      null,
      superAdmin.token
    );
    assert.strictEqual(resB1.status, 200, 'Super Admin must access School B1 approval queue');
  });

  // =========================================================================
  // GROUP C: ANSWER-KEY SECRECY & PAYLOAD SANITIZATION
  // =========================================================================
  console.log('\n--- Group C: Answer-Key Secrecy & Data Sanitization ---');

  await test('C1. Published presentationPayload in database omits isCorrect and explanation', async () => {
    const freshPublished = await prisma.cBTExam.findUnique({
      where: { id: examPublishedA1.id },
    });
    const presentation = freshPublished.presentationPayload;
    assert.ok(presentation, 'presentationPayload must exist');

    const strPayload = JSON.stringify(presentation);
    assert.strictEqual(strPayload.includes('isCorrect'), false, 'presentationPayload must NEVER contain isCorrect');
    assert.strictEqual(strPayload.includes('explanation'), false, 'presentationPayload must NEVER contain explanation');
    assert.strictEqual(strPayload.includes('TOP_SECRET_EXPLANATION'), false, 'presentationPayload must not leak explanation string');
  });

  await test('C2. Student Attempt Start endpoint response NEVER leaks isCorrect or explanation', async () => {
    const res = await makeRequest(
      'POST',
      '/api/v1/cbt/student/attempts/start',
      {
        schoolId: schoolA1.id,
        examId: examPublishedA1.id,
        studentId: studentA1.id,
      },
      tokenStudentA1
    );
    assert.strictEqual(res.status, 200, 'Student attempt start should succeed');
    const respStr = JSON.stringify(res.data);
    assert.strictEqual(respStr.includes('"isCorrect"'), false, 'Attempt start response must NEVER contain isCorrect');
    assert.strictEqual(respStr.includes('"explanation"'), false, 'Attempt start response must NEVER contain explanation');
    assert.strictEqual(respStr.includes('TOP_SECRET_EXPLANATION'), false, 'Must not leak secret explanation');
  });

  await test('C3. Student Attempt Session GET endpoint NEVER leaks isCorrect or explanation', async () => {
    const res = await makeRequest(
      'GET',
      `/api/v1/cbt/student/attempts/${attemptA1.id}?schoolId=${schoolA1.id}`,
      null,
      tokenStudentA1
    );
    assert.strictEqual(res.status, 200);
    const respStr = JSON.stringify(res.data);
    assert.strictEqual(respStr.includes('"isCorrect"'), false, 'Attempt session must NEVER contain isCorrect');
    assert.strictEqual(respStr.includes('"explanation"'), false, 'Attempt session must NEVER contain explanation');
  });

  await test('C4. Finalized Result endpoint NEVER leaks question-level answer keys or explanations', async () => {
    const res = await makeRequest(
      'GET',
      `/api/v1/cbt/student/attempts/${attemptFinalizedA1.id}/result?schoolId=${schoolA1.id}`,
      null,
      tokenStudentA1
    );
    assert.strictEqual(res.status, 200);
    const respStr = JSON.stringify(res.data);
    assert.strictEqual(respStr.includes('CONFIDENTIAL_EXPLANATION'), false, 'Result must not leak confidential explanation');
    assert.strictEqual(respStr.includes('"isCorrect"'), false, 'Result must not leak option isCorrect flags');
  });

  await test('C5. Result endpoint with showScoreImmediate: false withholds numeric score completely', async () => {
    // Create an exam with showScoreImmediate: false
    const compPrivate = await createComp(tenantA.id, schoolA1.id, academicYearA1.id, termA1.id, subjectA1.id, classA1.id, 'Private Component A1');

    const examPrivate = await prisma.cBTExam.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: termA1.id,
        subjectId: subjectA1.id,
        classId: classA1.id,
        authorId: teacherA1.staff.id,
        assessmentComponentId: compPrivate.id,
        title: `Private Exam ${runSuffix}`,
        durationMinutes: 30,
        totalMarks: 20.00,
        startDateTime: new Date(Date.now() - 3600000),
        endDateTime: new Date(Date.now() + 86400000),
        status: CBTExamStatus.PUBLISHED,
        showScoreImmediate: false, // Suppressed!
      },
    });

    const attemptPrivate = await prisma.cBTAttempt.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        examId: examPrivate.id,
        studentId: studentA1.id,
        status: CBTAttemptStatus.SUBMITTED,
        startedAt: new Date(Date.now() - 1800000),
        deadline: new Date(Date.now() + 1800000),
        submittedAt: new Date(),
        totalScore: 18.00,
        percentage: 90.00,
        isPassed: true,
        seed: 'seed-prv',
      },
    });

    const res = await makeRequest(
      'GET',
      `/api/v1/cbt/student/attempts/${attemptPrivate.id}/result?schoolId=${schoolA1.id}`,
      null,
      tokenStudentA1
    );
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.data.totalScore, undefined, 'totalScore must be withheld when showScoreImmediate=false');
    assert.strictEqual(res.data.data.percentage, undefined, 'percentage must be withheld when showScoreImmediate=false');
    assert.ok(res.data.data.message.includes('Scores will be released by your instructor'));
  });

  await test('C6. Teacher Exam Detail endpoint GET /exams/:id excludes publishedPayload', async () => {
    const res = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/${examPublishedA1.id}?schoolId=${schoolA1.id}`,
      null,
      teacherA1.token
    );
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.data.publishedPayload, undefined, 'publishedPayload must be excluded from exam details');
  });

  // =========================================================================
  // GROUP D: ROLE AUTHORIZATION REGRESSION (DEF-AUTH-01)
  // =========================================================================
  console.log('\n--- Group D: Role Authorization & DEF-AUTH-01 Regression ---');

  await test('D1. Principal alone cannot configure school CBT policy (403 ADMINISTRATIVE_AUTHORITY_REQUIRED)', async () => {
    const res = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${schoolA1.id}/policy`,
      { policy: CBTPublishingPolicy.DIRECT_PUBLISH },
      principalA1.token
    );
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');
  });

  await test('D2. Principal alone cannot view administrative approval queue (403 Forbidden)', async () => {
    const res = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA1.id}`,
      null,
      principalA1.token
    );
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');
  });

  await test('D3. Principal alone cannot approve examination (403 Forbidden)', async () => {
    const res = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${examPendingA1.id}/approve`,
      { schoolId: schoolA1.id },
      principalA1.token
    );
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');
  });

  await test('D4. Principal alone cannot return examination for correction (403 Forbidden)', async () => {
    const res = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${examPendingA1.id}/return`,
      { schoolId: schoolA1.id, reason: 'Principal unapproved return feedback' },
      principalA1.token
    );
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');
  });

  await test('D5. Vice Principal alone cannot view queue or configure policy (403 Forbidden)', async () => {
    const resQueue = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA1.id}`,
      null,
      vicePrincipalA1.token
    );
    assert.strictEqual(resQueue.status, 403);
    assert.strictEqual(resQueue.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');

    const resPol = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${schoolA1.id}/policy`,
      { policy: CBTPublishingPolicy.DIRECT_PUBLISH },
      vicePrincipalA1.token
    );
    assert.strictEqual(resPol.status, 403);
    assert.strictEqual(resPol.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');
  });

  await test('D6. Teacher cannot view approval queue (403 Forbidden)', async () => {
    const res = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA1.id}`,
      null,
      teacherA1.token
    );
    assert.strictEqual(res.status, 403);
    assert.strictEqual(res.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');
  });

  await test('D7. Dual-role [PRINCIPAL, SCHOOL_ADMIN] is authorized via SCHOOL_ADMIN assignment (200 OK)', async () => {
    const resQueue = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA1.id}`,
      null,
      dualPrincipalAdminA1.token
    );
    assert.strictEqual(resQueue.status, 200, 'Dual-role user must be authorized via SCHOOL_ADMIN');

    const resPolicy = await makeRequest(
      'PUT',
      `/api/v1/cbt/schools/${schoolA1.id}/policy`,
      { policy: CBTPublishingPolicy.REQUIRE_APPROVAL },
      dualPrincipalAdminA1.token
    );
    assert.strictEqual(resPolicy.status, 200, 'Dual-role user must be permitted to configure policy');
  });

  await test('D8. Strict Anti-Self-Approval: Admin cannot approve exam they authored or submitted (403 Forbidden)', async () => {
    // School Admin A1 authors and submits an exam
    const compSelf = await createComp(tenantA.id, schoolA1.id, academicYearA1.id, termA1.id, subjectA1.id, classA1.id, 'Self Component A1');

    const examSelf = await prisma.cBTExam.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA1.id,
        academicYearId: academicYearA1.id,
        termId: termA1.id,
        subjectId: subjectA1.id,
        classId: classA1.id,
        authorId: schoolAdminA1.staff.id, // Admin is author
        assessmentComponentId: compSelf.id,
        title: `Self Authored Exam ${runSuffix}`,
        durationMinutes: 30,
        totalMarks: 20.00,
        startDateTime: new Date('2026-11-01T08:00:00Z'),
        endDateTime: new Date('2026-11-01T18:00:00Z'),
        status: CBTExamStatus.PENDING_APPROVAL,
        submittedBy: schoolAdminA1.user.id, // Admin is submitter
        submittedAt: new Date(),
        version: 1,
      },
    });

    const res = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${examSelf.id}/approve`,
      { schoolId: schoolA1.id },
      schoolAdminA1.token
    );
    assert.strictEqual(res.status, 403, 'Self-approval must be rejected with 403 Forbidden');
    assert.strictEqual(res.data.code, 'CANNOT_SELF_APPROVE_EXAMINATION');
  });

  // =========================================================================
  // GROUP E: DATA & AUDIT INTEGRITY UNDER UNAUTHORIZED REQUESTS
  // =========================================================================
  console.log('\n--- Group E: Data & Audit Integrity under Unauthorized Requests ---');

  await test('E1. Rejected cross-tenant and cross-school approve calls did NOT mutate exam status or version', async () => {
    const freshPendingA1 = await prisma.cBTExam.findUnique({
      where: { id: examPendingA1.id },
    });
    assert.strictEqual(freshPendingA1.status, CBTExamStatus.PENDING_APPROVAL, 'Status must remain PENDING_APPROVAL');
    assert.strictEqual(freshPendingA1.version, 2, 'Version must remain unincremented');
    assert.strictEqual(freshPendingA1.approvedBy, null, 'approvedBy must remain null');
  });

  await test('E2. Rejected cross-tenant question mutation did NOT alter questions or points', async () => {
    const freshDraftA1 = await prisma.cBTExam.findUnique({
      where: { id: examDraftA1.id },
      include: { questions: true },
    });
    assert.strictEqual(freshDraftA1.questions.length, 2, 'Question count must remain 2');
    assert.strictEqual(freshDraftA1.questions[0].questionText, 'What is the powerhouse of the cell?');
  });

  await test('E3. Audit Log contains ZERO unauthorized approval entries for rejected calls', async () => {
    const unauthorizedApprovals = await prisma.cBTAuditLog.findMany({
      where: {
        examId: examPendingA1.id,
        action: CBTAuditAction.EXAM_APPROVED,
      },
    });
    assert.strictEqual(unauthorizedApprovals.length, 0, 'Zero EXAM_APPROVED audit records must exist for unapproved exam');
  });

  await test('E4. Attempt answers remain unmodified by unauthorized cross-student save attempts', async () => {
    // Student B attempts to save answer on Student A1's attempt
    const res = await makeRequest(
      'POST',
      `/api/v1/cbt/student/attempts/${attemptA1.id}/save-answer`,
      {
        schoolId: schoolA1.id,
        questionId: examPublishedA1.questions[0].id,
        answerPayload: { selectedOptionId: examPublishedA1.questions[0].options[1].id },
        expectedVersion: 1,
      },
      tokenStudentB1
    );
    assert.strictEqual(res.status, 403, 'Cross-student answer save must be rejected with 403');

    // Verify DB answer remained original option 0
    const freshAnswer = await prisma.cBTAttemptAnswer.findUnique({
      where: {
        attemptId_questionId: {
          attemptId: attemptA1.id,
          questionId: examPublishedA1.questions[0].id,
        },
      },
    });
    assert.strictEqual(freshAnswer.version, 1, 'Answer version must not increment');
    assert.strictEqual(
      freshAnswer.answerPayload.selectedOptionId,
      examPublishedA1.questions[0].options[0].id,
      'Saved answer must remain original option'
    );
  });

  // =========================================================================
  // SUMMARY
  // =========================================================================
  console.log('\n======================================================================');
  console.log(`Stage 5A Penetration Test Suite Finished: ${passed} Passed, ${failed} Failed`);
  console.log('======================================================================\n');

  await prisma.$disconnect();

  if (failed > 0) {
    process.exit(1);
  }
}

runSuite().catch(async (e) => {
  console.error('Fatal Test Suite Error:', e);
  await prisma.$disconnect();
  process.exit(1);
});
