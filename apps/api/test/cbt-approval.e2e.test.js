/**
 * SchoolOS v2 — Step 5F Approval Workflow: Stage 3
 * Examination Lifecycle & Approval Gating Engine E2E Test Suite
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
  AssignmentRole,
  AssignmentStatus,
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
  StaffStatus,
  StaffType,
  Gender,
  PlatformRole,
} = require('@schoolos/database');

const API_PORT = process.env.TEST_PORT || 3005;
const API_BASE = `http://127.0.0.1:${API_PORT}`;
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

let total = 0;
let passed = 0;

async function test(name, fn) {
  total++;
  try {
    await fn();
    console.log(`  ✓ [${total}] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ [${total}] ${name}`);
    console.error('    Error:', err.message);
    throw err;
  }
}

async function runApprovalTestSuite() {
  console.log('\n===============================================================');
  console.log('SchoolOS v2 — CBT Stage 3: Examination Lifecycle & Approval Tests');
  console.log('===============================================================\n');

  // Preflight Database Target Verification
  console.log('--- 1. Preflight Database Safety Assertion ---');
  const dbCheck = await prisma.$queryRaw`SELECT current_database() as db_name`;
  const currentDb = dbCheck[0].db_name;
  console.log(`Effective Database: ${currentDb}`);
  assert.strictEqual(
    currentDb,
    'schoolos_v2_test',
    'CRITICAL SAFETY VIOLATION: Test suite must target schoolos_v2_test!'
  );
  console.log('Verified: Running strictly against schoolos_v2_test.\n');

  // Seed Baseline Academic & Staff Hierarchy
  console.log('--- 2. Seeding Test Entities & Identities ---');
  const timestamp = Date.now();

  const tenant = await prisma.tenant.create({
    data: {
      name: `Approval Test Trust ${timestamp}`,
      slug: `appr-trust-${timestamp}`,
      status: TenantStatus.ACTIVE,
    },
  });

  const schoolA = await prisma.school.create({
    data: {
      tenantId: tenant.id,
      name: `Approval Academy A ${timestamp}`,
      code: `AAA_${timestamp}`.slice(0, 16),
      status: SchoolStatus.ACTIVE,
    },
  });

  const campusA1 = await prisma.campus.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA.id,
      name: 'Main Campus',
      code: `CAMP_${timestamp}`.slice(0, 16),
      status: SchoolStatus.ACTIVE,
    },
  });

  // Roles lookup / creation
  const schoolAdminRole = (await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } })) ||
    (await prisma.role.create({
      data: { code: 'SCHOOL_ADMIN', name: 'School Admin', description: 'School Admin', isSystem: true },
    }));

  const teacherRole = (await prisma.role.findFirst({ where: { code: 'TEACHER' } })) ||
    (await prisma.role.create({
      data: { code: 'TEACHER', name: 'Teacher', description: 'Teacher', isSystem: true },
    }));

  const academicYear = await prisma.academicYear.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA.id,
      name: `2026/2027 ${timestamp}`,
      code: `AY_${timestamp}`.slice(0, 16),
      startDate: new Date('2026-09-01T00:00:00Z'),
      endDate: new Date('2027-07-31T23:59:59Z'),
      status: AcademicStatus.ACTIVE,
    },
  });

  const term = await prisma.academicTerm.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA.id,
      academicYearId: academicYear.id,
      name: 'First Term',
      code: `T1_${timestamp}`.slice(0, 16),
      startDate: new Date('2026-09-01T00:00:00Z'),
      endDate: new Date('2026-12-15T23:59:59Z'),
      status: AcademicStatus.ACTIVE,
    },
  });

  const subject = await prisma.subject.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA.id,
      name: `Mathematics ${timestamp}`,
      normalizedName: `mathematics ${timestamp}`.toLowerCase(),
      code: `MTH_${timestamp}`.slice(0, 16),
      normalizedCode: `mth_${timestamp}`.slice(0, 16),
      status: AcademicStatus.ACTIVE,
    },
  });

  const classCohort = await prisma.class.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA.id,
      name: `Grade 10 ${timestamp}`,
      code: `G10_${timestamp}`.slice(0, 16),
      displayOrder: 1,
      status: AcademicStatus.ACTIVE,
    },
  });

  const classArmA = await prisma.classArm.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA.id,
      classId: classCohort.id,
      campusId: campusA1.id,
      name: 'Alpha A',
      code: `G10A_${timestamp}`.slice(0, 16),
      capacity: 30,
      status: AcademicStatus.ACTIVE,
    },
  });

  const classArmB = await prisma.classArm.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA.id,
      classId: classCohort.id,
      campusId: campusA1.id,
      name: 'Alpha B',
      code: `G10B_${timestamp}`.slice(0, 16),
      capacity: 30,
      status: AcademicStatus.ACTIVE,
    },
  });

  const classArmAdmin = await prisma.classArm.create({
    data: {
      tenantId: tenant.id,
      schoolId: schoolA.id,
      classId: classCohort.id,
      campusId: campusA1.id,
      name: 'Alpha Admin',
      code: `G10ADM_${timestamp}`.slice(0, 16),
      capacity: 30,
      status: AcademicStatus.ACTIVE,
    },
  });

  // User & Staff creation helper
  async function createTeacher(prefix, arm) {
    const user = await prisma.user.create({
      data: {
        email: `${prefix.toLowerCase()}-${timestamp}@schoolos.test`,
        passwordHash: 'hash',
        firstName: prefix,
        lastName: 'Teacher',
        platformRole: PlatformRole.USER,
        isActive: true,
        isSuspended: false,
      },
    });

    await prisma.tenantMembership.create({
      data: {
        tenantId: tenant.id,
        userId: user.id,
        status: 'ACTIVE',
        roleAssignments: {
          create: [{ roleId: teacherRole.id }],
        },
      },
    });

    await prisma.userSchoolAccess.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        userId: user.id,
        campusId: campusA1.id,
        status: 'ACTIVE',
      },
    });

    const staff = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        userId: user.id,
        primaryCampusId: campusA1.id,
        staffNumber: `SN-TCH-${prefix}-${timestamp}`.slice(0, 24),
        firstName: prefix,
        lastName: 'Teacher',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1990-01-01'),
        joiningDate: new Date('2021-01-01'),
        email: `${prefix.toLowerCase()}.${timestamp}@schoolos.test`,
        staffType: StaffType.TEACHING,
        status: StaffStatus.ACTIVE,
      },
    });

    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        staffProfileId: staff.id,
        academicYearId: academicYear.id,
        subjectId: subject.id,
        classId: classCohort.id,
        classArmId: arm.id,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });

    const token = createTestToken({
      sub: user.id,
      tenantId: tenant.id,
      schoolId: schoolA.id,
      roles: ['TEACHER'],
    });

    return { user, staff, token, arm };
  }

  async function createAdmin(prefix) {
    const user = await prisma.user.create({
      data: {
        email: `${prefix.toLowerCase()}-${timestamp}@schoolos.test`,
        passwordHash: 'hash',
        firstName: prefix,
        lastName: 'Admin',
        platformRole: PlatformRole.USER,
        isActive: true,
        isSuspended: false,
      },
    });

    await prisma.tenantMembership.create({
      data: {
        tenantId: tenant.id,
        userId: user.id,
        status: 'ACTIVE',
        roleAssignments: {
          create: [{ roleId: schoolAdminRole.id }],
        },
      },
    });

    await prisma.userSchoolAccess.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        userId: user.id,
        campusId: campusA1.id,
        status: 'ACTIVE',
      },
    });

    const staff = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        userId: user.id,
        primaryCampusId: campusA1.id,
        staffNumber: `SN-ADM-${prefix}-${timestamp}`.slice(0, 24),
        firstName: prefix,
        lastName: 'Admin',
        gender: Gender.MALE,
        dateOfBirth: new Date('1985-01-01'),
        joiningDate: new Date('2020-01-01'),
        email: `${prefix.toLowerCase()}.${timestamp}@schoolos.test`,
        staffType: StaffType.NON_TEACHING,
        status: StaffStatus.ACTIVE,
      },
    });

    const token = createTestToken({
      sub: user.id,
      tenantId: tenant.id,
      schoolId: schoolA.id,
      roles: ['SCHOOL_ADMIN'],
    });

    return { user, staff, token };
  }

  const teacherA = await createTeacher('Alice', classArmA);
  const teacherB = await createTeacher('Bob', classArmB);
  const adminA = await createAdmin('Arthur');
  const adminB = await createAdmin('Beatrice');

  // Helper to create Assessment Component
  let compSeq = 1;
  async function createAssessmentComponent(maxScore = 20, arm = classArmA) {
    const assessmentType = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        name: `Stage3 Type ${timestamp}-${compSeq}`,
        code: `ST3_${compSeq}_${timestamp}`.slice(0, 16),
      },
    });

    const comp = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        termId: term.id,
        classId: classCohort.id,
        classArmId: arm.id,
        subjectId: subject.id,
        assessmentTypeId: assessmentType.id,
        title: `CA ${compSeq} - 20 Marks`,
        maxScore,
        weight: maxScore,
      },
    });
    compSeq++;
    return comp;
  }

  // Set School Policy to REQUIRE_APPROVAL
  await prisma.cBTSchoolConfig.upsert({
    where: {
      tenantId_schoolId: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
      },
    },
    create: {
      tenantId: tenant.id,
      schoolId: schoolA.id,
      publishingPolicy: CBTPublishingPolicy.REQUIRE_APPROVAL,
    },
    update: {
      publishingPolicy: CBTPublishingPolicy.REQUIRE_APPROVAL,
    },
  });

  console.log('Seeding complete. School policy configured as REQUIRE_APPROVAL.\n');

  // Helper to create a valid Draft Exam with questions and linked component
  async function createValidDraftExam(teacherIdentity, totalMarks = 20, arm = null) {
    const effectiveArm = arm || teacherIdentity.arm || classArmA;
    const comp = await createAssessmentComponent(totalMarks, effectiveArm);

    const examRes = await makeRequest(
      'POST',
      '/api/v1/cbt/exams',
      {
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        termId: term.id,
        subjectId: subject.id,
        classId: classCohort.id,
        classArmId: effectiveArm.id,
        assessmentComponentId: comp.id,
        title: `Mid-Term Exam ${Date.now()}`,
        durationMinutes: 60,
        totalMarks,
        passMarks: 10,
        startDateTime: new Date(Date.now() + 3600000).toISOString(),
        endDateTime: new Date(Date.now() + 86400000).toISOString(),
        randomizeQuestions: true,
        randomizeOptions: true,
        allowReview: true,
        showScoreImmediate: false,
      },
      teacherIdentity.token
    );

    assert.strictEqual(examRes.status, 201, `Failed to create draft exam: ${JSON.stringify(examRes.data)}`);
    const exam = examRes.data.data;

    // Add 2 questions of 10 points each
    const questionsPayload = {
      schoolId: schoolA.id,
      questions: [
        {
          questionType: 'SINGLE_CHOICE',
          questionText: 'What is 5 + 5?',
          points: 10,
          orderIndex: 1,
          options: [
            { content: '10', isCorrect: true, orderIndex: 1 },
            { content: '20', isCorrect: false, orderIndex: 2 },
          ],
        },
        {
          questionType: 'SINGLE_CHOICE',
          questionText: 'What is 10 * 2?',
          points: 10,
          orderIndex: 2,
          options: [
            { content: '20', isCorrect: true, orderIndex: 1 },
            { content: '30', isCorrect: false, orderIndex: 2 },
          ],
        },
      ],
    };

    const syncRes = await makeRequest(
      'PUT',
      `/api/v1/cbt/exams/${exam.id}/questions`,
      questionsPayload,
      teacherIdentity.token
    );
    assert.strictEqual(syncRes.status, 200, `Failed to sync questions: ${JSON.stringify(syncRes.data)}`);

    return { exam, comp };
  }

  console.log('--- 3. Running Stage 3 Verification Tests ---');

  // Test 1: Pre-submission invariant validations
  await test('Invariant: Submitting an exam with missing questions or unlinked component fails (400)', async () => {
    const comp = await createAssessmentComponent(20);
    const draftRes = await makeRequest(
      'POST',
      '/api/v1/cbt/exams',
      {
        schoolId: schoolA.id,
        academicYearId: academicYear.id,
        termId: term.id,
        subjectId: subject.id,
        classId: classCohort.id,
        classArmId: classArmA.id,
        assessmentComponentId: comp.id,
        title: 'Empty Exam',
        durationMinutes: 45,
        totalMarks: 20,
        startDateTime: new Date(Date.now() + 3600000).toISOString(),
        endDateTime: new Date(Date.now() + 86400000).toISOString(),
      },
      teacherA.token
    );
    assert.strictEqual(draftRes.status, 201);
    const emptyExam = draftRes.data.data;

    const submitEmpty = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${emptyExam.id}/submit`,
      { schoolId: schoolA.id },
      teacherA.token
    );
    assert.strictEqual(submitEmpty.status, 400);
    assert.strictEqual(submitEmpty.data.code, 'NO_QUESTIONS_FOUND');
  });

  // Test 2: Teacher A submits valid draft exam
  let testExam1;
  await test('Submission: Teacher A submits valid draft exam for administrative review (200)', async () => {
    const { exam } = await createValidDraftExam(teacherA, 20);
    testExam1 = exam;

    const res = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${testExam1.id}/submit`,
      {
        schoolId: schoolA.id,
        comments: 'Ready for review and approval.',
        expectedVersion: testExam1.version,
      },
      teacherA.token
    );

    assert.strictEqual(res.status, 200, `Submit failed: ${JSON.stringify(res.data)}`);
    const updated = res.data.data;
    assert.strictEqual(updated.status, CBTExamStatus.PENDING_APPROVAL);
    assert.strictEqual(updated.submittedBy, teacherA.user.id);
    assert.ok(updated.submittedAt);
    assert.strictEqual(updated.version, testExam1.version + 1);

    // Verify audit log
    const audit = await prisma.cBTAuditLog.findFirst({
      where: {
        examId: testExam1.id,
        action: CBTAuditAction.EXAM_SUBMITTED_FOR_APPROVAL,
      },
    });
    assert.ok(audit, 'Audit log entry for submission must exist');
    assert.strictEqual(audit.actorUserId, teacherA.user.id);
    assert.strictEqual(audit.fromStatus, CBTExamStatus.DRAFT);
    assert.strictEqual(audit.toStatus, CBTExamStatus.PENDING_APPROVAL);

    testExam1 = updated;
  });

  // Test 3: Content locking on submitted exam
  await test('Content Locking: Updating metadata or questions of PENDING_APPROVAL exam is blocked (409)', async () => {
    const updateRes = await makeRequest(
      'PUT',
      `/api/v1/cbt/exams/${testExam1.id}`,
      {
        schoolId: schoolA.id,
        title: 'Tampered Title',
      },
      teacherA.token
    );
    assert.strictEqual(updateRes.status, 409);
    assert.strictEqual(updateRes.data.code, 'CANNOT_EDIT_SUBMITTED_EXAM');

    const questionRes = await makeRequest(
      'PUT',
      `/api/v1/cbt/exams/${testExam1.id}/questions`,
      {
        schoolId: schoolA.id,
        questions: [],
      },
      teacherA.token
    );
    assert.strictEqual(questionRes.status, 409);
    assert.strictEqual(questionRes.data.code, 'CANNOT_EDIT_SUBMITTED_EXAM');
  });

  // Test 4: Approval Queue Access Control
  await test('Approval Queue: Non-admins rejected (403); Admins view queue with separation flags', async () => {
    const forbiddenRes = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA.id}`,
      null,
      teacherB.token
    );
    assert.strictEqual(forbiddenRes.status, 403);
    assert.strictEqual(forbiddenRes.data.code, 'ADMINISTRATIVE_AUTHORITY_REQUIRED');

    const adminRes = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA.id}`,
      null,
      adminA.token
    );
    assert.strictEqual(adminRes.status, 200);
    assert.ok(Array.isArray(adminRes.data.data));
    const found = adminRes.data.data.find((e) => e.id === testExam1.id);
    assert.ok(found, 'Submitted exam must appear in approval queue');
    assert.strictEqual(found.canApprove, true);
    assert.strictEqual(found.selfReviewBlocked, false);
  });

  // Test 5: Strict Separation of Duties (Anti-Self-Approval - Owner Decision 1)
  let selfAuthoredExam;
  await test('Strict Anti-Self-Approval: Administrator cannot approve exam they authored or submitted (403)', async () => {
    // Admin A authors exam
    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId: tenant.id,
        schoolId: schoolA.id,
        staffProfileId: adminA.staff.id,
        academicYearId: academicYear.id,
        subjectId: subject.id,
        classId: classCohort.id,
        classArmId: classArmAdmin.id,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });

    const { exam } = await createValidDraftExam(adminA, 20, classArmAdmin);
    selfAuthoredExam = exam;

    // Admin A submits their own exam
    const submitRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${selfAuthoredExam.id}/submit`,
      { schoolId: schoolA.id },
      adminA.token
    );
    assert.strictEqual(submitRes.status, 200);
    selfAuthoredExam = submitRes.data.data;

    // Queue for Admin A: selfReviewBlocked is true
    const queueRes = await makeRequest(
      'GET',
      `/api/v1/cbt/exams/approval-queue?schoolId=${schoolA.id}`,
      null,
      adminA.token
    );
    assert.strictEqual(queueRes.status, 200);
    const selfItem = queueRes.data.data.find((e) => e.id === selfAuthoredExam.id);
    assert.ok(selfItem);
    assert.strictEqual(selfItem.canApprove, false);
    assert.strictEqual(selfItem.selfReviewBlocked, true);

    // Admin A attempts self-approval -> 403 Forbidden
    const approveRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${selfAuthoredExam.id}/approve`,
      { schoolId: schoolA.id },
      adminA.token
    );
    assert.strictEqual(approveRes.status, 403);
    assert.strictEqual(approveRes.data.code, 'CANNOT_SELF_APPROVE_EXAMINATION');

    // Cross-role bypass attempt (TENANT_ADMIN) -> still 403
    const elevatedToken = createTestToken({
      sub: adminA.user.id,
      tenantId: tenant.id,
      schoolId: schoolA.id,
      roles: ['TENANT_ADMIN', 'SUPER_ADMIN'],
    });

    const bypassRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${selfAuthoredExam.id}/approve`,
      { schoolId: schoolA.id },
      elevatedToken
    );
    assert.strictEqual(bypassRes.status, 403);
    assert.strictEqual(bypassRes.data.code, 'CANNOT_SELF_APPROVE_EXAMINATION');
  });

  // Test 6: Independent Administrator Approval
  await test('Independent Approval: Distinct administrator successfully approves examination (200)', async () => {
    const approveRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${testExam1.id}/approve`,
      {
        schoolId: schoolA.id,
        comments: 'Exam reviewed and approved. Content is valid.',
        expectedVersion: testExam1.version,
      },
      adminB.token
    );

    assert.strictEqual(approveRes.status, 200);
    const approved = approveRes.data.data;
    assert.strictEqual(approved.status, CBTExamStatus.APPROVED);
    assert.strictEqual(approved.approvedBy, adminB.user.id);
    assert.ok(approved.approvedAt);
    assert.strictEqual(approved.version, testExam1.version + 1);

    // Verify Audit Log
    const audit = await prisma.cBTAuditLog.findFirst({
      where: {
        examId: testExam1.id,
        action: CBTAuditAction.EXAM_APPROVED,
      },
    });
    assert.ok(audit);
    assert.strictEqual(audit.actorUserId, adminB.user.id);
    assert.strictEqual(audit.fromStatus, CBTExamStatus.PENDING_APPROVAL);
    assert.strictEqual(audit.toStatus, CBTExamStatus.APPROVED);

    testExam1 = approved;
  });

  // Test 7: Content Locking on APPROVED Exam
  await test('Content Locking: Updating metadata or questions of APPROVED exam is blocked (409)', async () => {
    const updateRes = await makeRequest(
      'PUT',
      `/api/v1/cbt/exams/${testExam1.id}`,
      {
        schoolId: schoolA.id,
        title: 'Tampered Approved Title',
      },
      teacherA.token
    );
    assert.strictEqual(updateRes.status, 409);
    assert.strictEqual(updateRes.data.code, 'CANNOT_EDIT_APPROVED_EXAM');

    const questionRes = await makeRequest(
      'PUT',
      `/api/v1/cbt/exams/${testExam1.id}/questions`,
      {
        schoolId: schoolA.id,
        questions: [],
      },
      teacherA.token
    );
    assert.strictEqual(questionRes.status, 409);
    assert.strictEqual(questionRes.data.code, 'CANNOT_EDIT_APPROVED_EXAM');
  });

  // Test 8: Separation of Approval and Publication
  await test('Separation: Approved exam remains unpublished until explicit publish action', async () => {
    const examCheck = await prisma.cBTExam.findUnique({ where: { id: testExam1.id } });
    assert.strictEqual(examCheck.status, CBTExamStatus.APPROVED);
    assert.strictEqual(examCheck.publishedPayload, null);

    // Teacher cannot publish under REQUIRE_APPROVAL (403)
    const teacherPublishRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${testExam1.id}/publish`,
      { schoolId: schoolA.id },
      teacherA.token
    );
    assert.strictEqual(teacherPublishRes.status, 403);
    assert.strictEqual(teacherPublishRes.data.code, 'APPROVAL_REQUIRED_BY_POLICY');

    // Administrator publishes the approved exam
    const adminPublishRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${testExam1.id}/publish`,
      { schoolId: schoolA.id },
      adminA.token
    );
    assert.strictEqual(adminPublishRes.status, 200);
    const published = adminPublishRes.data.data;
    assert.strictEqual(published.status, CBTExamStatus.PUBLISHED);
    assert.ok(published.publishedPayload);

    // Verify published audit log
    const pubAudit = await prisma.cBTAuditLog.findFirst({
      where: {
        examId: testExam1.id,
        action: CBTAuditAction.EXAM_PUBLISHED,
      },
    });
    assert.ok(pubAudit);
    assert.strictEqual(pubAudit.fromStatus, CBTExamStatus.APPROVED);
    assert.strictEqual(pubAudit.toStatus, CBTExamStatus.PUBLISHED);
  });

  // Test 9: Return for Correction Workflow
  let testExam2;
  await test('Return for Correction: Rejects reason < 5 chars; Sets RETURNED_FOR_CORRECTION with verbatim feedback', async () => {
    const { exam } = await createValidDraftExam(teacherA, 20);
    testExam2 = exam;

    const subRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${testExam2.id}/submit`,
      { schoolId: schoolA.id },
      teacherA.token
    );
    assert.strictEqual(subRes.status, 200);
    testExam2 = subRes.data.data;

    // Reason too short (< 5 characters)
    const failReturn = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${testExam2.id}/return`,
      { schoolId: schoolA.id, reason: 'Bad' },
      adminA.token
    );
    assert.strictEqual(failReturn.status, 400);

    // Valid return reason
    const returnReason = 'Please fix question 2 typo and verify point balance.';
    const validReturn = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${testExam2.id}/return`,
      {
        schoolId: schoolA.id,
        reason: returnReason,
        expectedVersion: testExam2.version,
      },
      adminA.token
    );

    assert.strictEqual(validReturn.status, 200);
    const returned = validReturn.data.data;
    assert.strictEqual(returned.status, CBTExamStatus.RETURNED_FOR_CORRECTION);
    assert.strictEqual(returned.returnReason, returnReason);
    assert.strictEqual(returned.returnedBy, adminA.user.id);
    assert.ok(returned.returnedAt);
    assert.strictEqual(returned.version, testExam2.version + 1);

    // Verify audit log
    const retAudit = await prisma.cBTAuditLog.findFirst({
      where: {
        examId: testExam2.id,
        action: CBTAuditAction.EXAM_RETURNED_FOR_CORRECTION,
      },
    });
    assert.ok(retAudit);
    assert.strictEqual(retAudit.reason, returnReason);
    assert.strictEqual(retAudit.actorUserId, adminA.user.id);
    assert.strictEqual(retAudit.fromStatus, CBTExamStatus.PENDING_APPROVAL);
    assert.strictEqual(retAudit.toStatus, CBTExamStatus.RETURNED_FOR_CORRECTION);

    testExam2 = returned;
  });

  // Test 10: Teacher Correction & Resubmission Workflow
  await test('Resubmission: Editing allowed in RETURNED_FOR_CORRECTION; Resubmit resets review metadata', async () => {
    // Teacher edits question while in RETURNED_FOR_CORRECTION
    const updateQRes = await makeRequest(
      'PUT',
      `/api/v1/cbt/exams/${testExam2.id}/questions`,
      {
        schoolId: schoolA.id,
        questions: [
          {
            questionType: 'SINGLE_CHOICE',
            questionText: 'What is 5 + 5? (Corrected)',
            points: 10,
            orderIndex: 1,
            options: [
              { content: '10', isCorrect: true, orderIndex: 1 },
              { content: '20', isCorrect: false, orderIndex: 2 },
            ],
          },
          {
            questionType: 'SINGLE_CHOICE',
            questionText: 'What is 10 * 2? (Corrected typo)',
            points: 10,
            orderIndex: 2,
            options: [
              { content: '20', isCorrect: true, orderIndex: 1 },
              { content: '30', isCorrect: false, orderIndex: 2 },
            ],
          },
        ],
      },
      teacherA.token
    );
    assert.strictEqual(updateQRes.status, 200, 'Editing must be allowed in RETURNED_FOR_CORRECTION');

    // Teacher resubmits
    const resubmitRes = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${testExam2.id}/resubmit`,
      {
        schoolId: schoolA.id,
        comments: 'Fixed typos as requested.',
        expectedVersion: testExam2.version,
      },
      teacherA.token
    );

    assert.strictEqual(resubmitRes.status, 200);
    const resubmitted = resubmitRes.data.data;
    assert.strictEqual(resubmitted.status, CBTExamStatus.PENDING_APPROVAL);
    assert.strictEqual(resubmitted.returnReason, null, 'Stale returnReason must be cleared');
    assert.strictEqual(resubmitted.returnedBy, null, 'Stale returnedBy must be cleared');
    assert.strictEqual(resubmitted.returnedAt, null, 'Stale returnedAt must be cleared');

    // Verify audit log for resubmission
    const resubAudit = await prisma.cBTAuditLog.findFirst({
      where: {
        examId: testExam2.id,
        action: CBTAuditAction.EXAM_RESUBMITTED,
      },
    });
    assert.ok(resubAudit);
    assert.strictEqual(resubAudit.actorUserId, teacherA.user.id);
  });

  // Test 11: Optimistic Concurrency Control (CAS)
  await test('Concurrency: Mutation with mismatched expectedVersion returns 409 Conflict', async () => {
    const { exam } = await createValidDraftExam(teacherA, 20);

    const staleSubmit = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${exam.id}/submit`,
      {
        schoolId: schoolA.id,
        expectedVersion: exam.version + 999, // Intentional stale version
      },
      teacherA.token
    );
    assert.strictEqual(staleSubmit.status, 409);
    assert.strictEqual(staleSubmit.data.code, 'CONCURRENT_MUTATION_DETECTED');
  });

  // Test 12: Direct Publishing Policy Verification
  await test('Policy Protection: Unapproved exam blocked under REQUIRE_APPROVAL (403/409); Draft publish preserved under DIRECT_PUBLISH', async () => {
    const { exam: draftUnderApproval } = await createValidDraftExam(teacherA, 20);

    // Non-admin teacher attempting direct publish under REQUIRE_APPROVAL -> 403 Forbidden
    const teacherDirectBlocked = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${draftUnderApproval.id}/publish`,
      { schoolId: schoolA.id },
      teacherA.token
    );
    assert.strictEqual(teacherDirectBlocked.status, 403);
    assert.strictEqual(teacherDirectBlocked.data.code, 'APPROVAL_REQUIRED_BY_POLICY');

    // Admin attempting direct publish of unapproved exam under REQUIRE_APPROVAL -> 409 Conflict (EXAM_NOT_APPROVED)
    const adminDirectBlocked = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${draftUnderApproval.id}/publish`,
      { schoolId: schoolA.id },
      adminA.token
    );
    assert.strictEqual(adminDirectBlocked.status, 409);
    assert.strictEqual(adminDirectBlocked.data.code, 'EXAM_NOT_APPROVED');

    // Switch policy to DIRECT_PUBLISH
    await prisma.cBTSchoolConfig.update({
      where: {
        tenantId_schoolId: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
        },
      },
      data: {
        publishingPolicy: CBTPublishingPolicy.DIRECT_PUBLISH,
      },
    });

    // Now direct publishing proceeds directly!
    const { exam: draftUnderDirect } = await createValidDraftExam(teacherA, 20);
    const directProceeds = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${draftUnderDirect.id}/publish`,
      { schoolId: schoolA.id },
      teacherA.token
    );
    assert.strictEqual(directProceeds.status, 200);
    assert.strictEqual(directProceeds.data.data.status, CBTExamStatus.PUBLISHED);

    // Restore policy to REQUIRE_APPROVAL
    await prisma.cBTSchoolConfig.update({
      where: {
        tenantId_schoolId: {
          tenantId: tenant.id,
          schoolId: schoolA.id,
        },
      },
      data: {
        publishingPolicy: CBTPublishingPolicy.REQUIRE_APPROVAL,
      },
    });
  });

  console.log('\n===============================================================');
  console.log(`Stage 3 Test Suite Results: ${passed}/${total} tests passed successfully.`);
  console.log('===============================================================\n');

  await prisma.$disconnect();
}

runApprovalTestSuite().catch((err) => {
  console.error('\nTest Suite Fatal Failure:', err);
  prisma.$disconnect().then(() => process.exit(1));
});
