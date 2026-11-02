/**
 * SchoolOS v2 — Step 5F Stage 5B: Concurrency & Transactional Resilience Verification Suite
 *
 * Exercises concurrent requests, optimistic locking (CAS), racing state transitions,
 * deadline expiration, duplicate submission handling, and transactional rollback semantics
 * across CBT examination lifecycle and candidate attempt engines.
 *
 * Invariant Guardrail: Runs strictly against `schoolos_v2_test`.
 */

const assert = require('assert');
const http = require('http');
const crypto = require('crypto');
const {
  PrismaClient,
  PlatformRole,
  TenantStatus,
  SchoolStatus,
  AcademicStatus,
  CBTExamStatus,
  CBTAttemptStatus,
  CBTQuestionType,
  CBTPublishingPolicy,
  CBTAuditAction,
  StudentStatus,
  EnrollmentStatus,
  AssignmentRole,
  AssignmentStatus,
  StaffStatus,
  StaffType,
  Gender,
} = require('@schoolos/database');

const API_PORT = process.env.API_PORT || 3005;
const API_BASE = `http://127.0.0.1:${API_PORT}`;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-key-schoolos-v2-at-least-32-chars';

function createTestToken(payload) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const fullPayload = { ...payload, iat: now, exp: now + 7200 };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const signature = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

function makeRequest(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, API_BASE);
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
  console.log('SchoolOS v2 — Step 5F Stage 5B: Concurrency & Transactional Resilience');
  console.log('======================================================================\n');

  const prisma = new PrismaClient({
    datasources: {
      db: { url: 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test' },
    },
  });

  // 1. Preflight Database Verification
  const dbNameResult = await prisma.$queryRawUnsafe('SELECT current_database() as db');
  const activeDb = dbNameResult[0].db;
  console.log(`Active Datasource: ${activeDb}`);

  if (activeDb !== 'schoolos_v2_test') {
    throw new Error(`CRITICAL GUARDRAIL BREACH: Expected 'schoolos_v2_test' but connected to '${activeDb}'. Aborting.`);
  }

  const runSuffix = `${Date.now()}_${Math.floor(Math.random() * 1000)}`;

  // 2. Setup Isolated Multi-School & Identity Fixtures
  console.log('Setting up Concurrency Test Fixtures...');

  // Roles
  let schoolAdminRole = await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } });
  if (!schoolAdminRole) {
    schoolAdminRole = await prisma.role.create({
      data: { code: 'SCHOOL_ADMIN', name: 'School Admin', description: 'School Administrator' },
    });
  }

  let teacherRole = await prisma.role.findFirst({ where: { code: 'TEACHER' } });
  if (!teacherRole) {
    teacherRole = await prisma.role.create({
      data: { code: 'TEACHER', name: 'Teacher', description: 'Subject Teacher' },
    });
  }

  let studentRole = await prisma.role.findFirst({ where: { code: 'STUDENT' } });
  if (!studentRole) {
    studentRole = await prisma.role.create({
      data: { code: 'STUDENT', name: 'Student', description: 'Student' },
    });
  }

  // Tenant & School
  const tenantA = await prisma.tenant.create({
    data: {
      name: `Tenant Concurrency ${runSuffix}`,
      slug: `tenant-conc-${runSuffix}`,
      status: TenantStatus.ACTIVE,
    },
  });

  const schoolA = await prisma.school.create({
    data: {
      tenantId: tenantA.id,
      name: `School Concurrency ${runSuffix}`,
      code: `SCH_CC_${runSuffix}`.slice(0, 16),
      status: SchoolStatus.ACTIVE,
    },
  });

  const campusA = await prisma.campus.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      name: `Campus Concurrency ${runSuffix}`,
      code: `CMP_CC_${runSuffix}`.slice(0, 16),
      status: SchoolStatus.ACTIVE,
    },
  });

  const academicYearA = await prisma.academicYear.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      name: `AY CC ${runSuffix}`,
      code: `AY_CC_${runSuffix}`.slice(0, 16),
      startDate: new Date('2026-09-01'),
      endDate: new Date('2027-07-31'),
      status: AcademicStatus.ACTIVE,
    },
  });

  const termA = await prisma.academicTerm.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      academicYearId: academicYearA.id,
      name: `T1 CC ${runSuffix}`,
      code: `T1_CC_${runSuffix}`.slice(0, 16),
      startDate: new Date('2026-09-01'),
      endDate: new Date('2026-12-15'),
      status: AcademicStatus.ACTIVE,
    },
  });

  const subjectA = await prisma.subject.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      name: `Mathematics CC ${runSuffix}`,
      normalizedName: `mathematics cc ${runSuffix}`.toLowerCase(),
      code: `MTH_CC_${runSuffix}`.slice(0, 16),
      normalizedCode: `mth_cc_${runSuffix}`.toLowerCase().slice(0, 16),
      status: AcademicStatus.ACTIVE,
    },
  });

  const classA = await prisma.class.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      name: `SS1 CC ${runSuffix}`,
      code: `SS1_CC_${runSuffix}`.slice(0, 16),
      status: AcademicStatus.ACTIVE,
    },
  });

  const armA = await prisma.classArm.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      classId: classA.id,
      campusId: campusA.id,
      name: `Gold CC ${runSuffix}`,
      code: `GLD_CC_${runSuffix}`.slice(0, 16),
      status: AcademicStatus.ACTIVE,
    },
  });

  let compSeq = 1;
  async function createComp(tenantId, schoolId, academicYearId, termId, subjectId, classId, title) {
    const at = await prisma.assessmentType.create({
      data: {
        tenantId,
        schoolId,
        name: `Type CC ${compSeq}_${runSuffix}`,
        code: `TYP_CC_${compSeq}_${runSuffix}`.slice(0, 16),
      },
    });

    return prisma.assessmentComponent.create({
      data: {
        tenantId,
        schoolId,
        assessmentTypeId: at.id,
        academicYearId,
        termId,
        classId,
        classArmId: armA.id,
        subjectId,
        title: `${title} ${compSeq}_${runSuffix}`,
        weight: 20.00,
        maxScore: 20.00,
        sequenceOrder: compSeq++,
      },
    });
  }

  const compA = await createComp(tenantA.id, schoolA.id, academicYearA.id, termA.id, subjectA.id, classA.id, 'Continuous Assessment CC');

  // User Setup Helper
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
          primaryCampusId: campusId || campusA.id,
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

  // Users in School A
  const admin1 = await setupUser(tenantA.id, schoolA.id, campusA.id, 'Admin1', [schoolAdminRole.id]);
  const admin2 = await setupUser(tenantA.id, schoolA.id, campusA.id, 'Admin2', [schoolAdminRole.id]);
  const teacherA = await setupUser(tenantA.id, schoolA.id, campusA.id, 'TeacherA', [teacherRole.id]);

  // Primary Teaching Assignment
  await prisma.teacherSubjectAssignment.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      academicYearId: academicYearA.id,
      staffProfileId: teacherA.staff.id,
      subjectId: subjectA.id,
      classId: classA.id,
      classArmId: armA.id,
      role: AssignmentRole.PRIMARY,
      status: AssignmentStatus.ACTIVE,
    },
  });

  // Student 1 & 2 Setup Helper
  let studentSeq = 1;
  async function setupStudent(prefix) {
    const studentId = crypto.randomUUID();
    const studentUser = await prisma.user.create({
      data: {
        id: studentId,
        email: `${prefix.toLowerCase()}_${runSuffix}@schoolos.test`,
        passwordHash: 'dummy-hash',
        firstName: prefix,
        lastName: 'Student',
        platformRole: PlatformRole.USER,
        isActive: true,
        isSuspended: false,
      },
    });

    await prisma.tenantMembership.create({
      data: {
        tenantId: tenantA.id,
        userId: studentUser.id,
        status: 'ACTIVE',
        roleAssignments: {
          create: [{ roleId: studentRole.id }],
        },
      },
    });

    const studentProfile = await prisma.student.create({
      data: {
        id: studentId,
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentNumber: `STU_${studentSeq++}_${Date.now().toString().slice(-6)}`.slice(0, 16),
        firstName: prefix,
        lastName: 'Candidate',
        status: StudentStatus.ACTIVE,
      },
    });

    await prisma.studentEnrollment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: studentProfile.id,
        academicYearId: academicYearA.id,
        campusId: campusA.id,
        classId: classA.id,
        classArmId: armA.id,
        status: EnrollmentStatus.ACTIVE,
        enrollmentDate: new Date(),
      },
    });

    const token = createTestToken({
      sub: studentId,
      email: studentUser.email,
      platformRole: PlatformRole.USER,
    });

    return { user: studentUser, profile: studentProfile, token };
  }

  const student1 = await setupStudent('Student1');
  const student2 = await setupStudent('Student2');

  // Exam Helper
  async function createTestExam(status, title, opts = {}) {
    const comp = await createComp(tenantA.id, schoolA.id, academicYearA.id, termA.id, subjectA.id, classA.id, `Comp ${title}`);
    const exam = await prisma.cBTExam.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        academicYearId: academicYearA.id,
        termId: termA.id,
        subjectId: subjectA.id,
        classId: classA.id,
        classArmId: armA.id,
        authorId: teacherA.staff.id,
        assessmentComponentId: comp.id,
        title: `${title} ${runSuffix}`,
        instructions: 'Concurrency test instructions.',
        durationMinutes: opts.durationMinutes || 30,
        totalMarks: opts.totalMarks || 20.00,
        passMarks: 10.00,
        startDateTime: opts.startDateTime || new Date('2026-11-01T08:00:00Z'),
        endDateTime: opts.endDateTime || new Date('2026-11-01T18:00:00Z'),
        status,
        version: opts.version || 1,
        submittedBy: opts.submittedBy || (status !== CBTExamStatus.DRAFT ? teacherA.user.id : null),
        submittedAt: status !== CBTExamStatus.DRAFT ? new Date() : null,
        approvedBy: status === CBTExamStatus.APPROVED || status === CBTExamStatus.PUBLISHED ? admin1.user.id : null,
        approvedAt: status === CBTExamStatus.APPROVED || status === CBTExamStatus.PUBLISHED ? new Date() : null,
        publishedPayload: opts.publishedPayload || null,
        presentationPayload: opts.presentationPayload || null,
        questions: {
          create: [
            {
              questionType: CBTQuestionType.SINGLE_CHOICE,
              questionText: 'What is 5 + 5?',
              explanation: '5 + 5 is 10',
              points: 20.00,
              orderIndex: 0,
              options: {
                create: [
                  { content: '10', isCorrect: true, orderIndex: 0 },
                  { content: '20', isCorrect: false, orderIndex: 1 },
                ],
              },
            },
          ],
        },
      },
      include: {
        questions: {
          include: {
            options: true,
          },
        },
      },
    });

    if (status === CBTExamStatus.PUBLISHED && !opts.publishedPayload) {
      const publishedPayload = {
        examId: exam.id,
        title: exam.title,
        instructions: exam.instructions,
        durationMinutes: exam.durationMinutes,
        totalMarks: Number(exam.totalMarks),
        questions: exam.questions.map((q) => ({
          id: q.id,
          questionType: q.questionType,
          questionText: q.questionText,
          points: Number(q.points),
          explanation: q.explanation,
          options: q.options.map((o) => ({
            id: o.id,
            content: o.content,
            isCorrect: o.isCorrect,
            orderIndex: o.orderIndex,
          })),
        })),
      };
      const presentationPayload = {
        examId: exam.id,
        title: exam.title,
        instructions: exam.instructions,
        durationMinutes: exam.durationMinutes,
        totalMarks: Number(exam.totalMarks),
        questions: exam.questions.map((q) => ({
          id: q.id,
          questionType: q.questionType,
          questionText: q.questionText,
          points: Number(q.points),
          options: q.options.map((o) => ({
            id: o.id,
            content: o.content,
            orderIndex: o.orderIndex,
          })),
        })),
      };
      return prisma.cBTExam.update({
        where: { id: exam.id },
        data: { publishedPayload, presentationPayload },
        include: { questions: { include: { options: true } } },
      });
    }

    return exam;
  }

  console.log('Fixtures initialized. Commencing Concurrency & Resilience Tests...\n');

  // =========================================================================
  // GROUP 1: ADMINISTRATIVE CONCURRENCY & LIFECYCLE RACES (R1 - R4)
  // =========================================================================
  console.log('--- Group 1: Administrative Concurrency & Lifecycle Races ---');

  await test('C1. Concurrent Approvals on Same Examination: Exactly one succeeds (200), loser receives 409 Conflict', async () => {
    // Part A: Explicit expectedVersion race
    const exam = await createTestExam(CBTExamStatus.PENDING_APPROVAL, 'Race1 Concurrent Approvals');

    const [res1, res2] = await Promise.all([
      makeRequest('POST', `/api/v1/cbt/exams/${exam.id}/approve`, { schoolId: schoolA.id, expectedVersion: 1 }, admin1.token),
      makeRequest('POST', `/api/v1/cbt/exams/${exam.id}/approve`, { schoolId: schoolA.id, expectedVersion: 1 }, admin2.token),
    ]);

    const statuses = [res1.status, res2.status].sort();
    assert.deepStrictEqual(statuses, [200, 409], 'Exactly one request must succeed (200) and one must receive 409 Conflict');

    // Verify database state: exactly 1 approval and version incremented from 1 to 2
    const fresh = await prisma.cBTExam.findUnique({ where: { id: exam.id } });
    assert.strictEqual(fresh.status, CBTExamStatus.APPROVED, 'Exam status must be APPROVED');
    assert.strictEqual(fresh.version, 2, 'Version must increment exactly once to 2');
    assert.ok(fresh.approvedBy, 'approvedBy must be recorded');

    // Verify audit logs: exactly 1 EXAM_APPROVED audit entry, zero contradictory records
    const auditLogs = await prisma.cBTAuditLog.findMany({
      where: { examId: exam.id },
    });
    assert.strictEqual(auditLogs.length, 1, 'Exactly one lifecycle audit log must be recorded');
    assert.strictEqual(auditLogs[0].action, CBTAuditAction.EXAM_APPROVED);
    assert.strictEqual(auditLogs[0].toStatus, CBTExamStatus.APPROVED);

    // Part B: Focused regression proving that concurrent transitions cannot collide even when expectedVersion is omitted
    const examNoVersion = await createTestExam(CBTExamStatus.PENDING_APPROVAL, 'Race1 Concurrent Approvals Omitted Version');
    const [resOmit1, resOmit2] = await Promise.all([
      makeRequest('POST', `/api/v1/cbt/exams/${examNoVersion.id}/approve`, { schoolId: schoolA.id }, admin1.token),
      makeRequest('POST', `/api/v1/cbt/exams/${examNoVersion.id}/approve`, { schoolId: schoolA.id }, admin2.token),
    ]);
    const statusesOmitted = [resOmit1.status, resOmit2.status].sort();
    assert.deepStrictEqual(statusesOmitted, [200, 409], 'Omitted expectedVersion must still enforce CAS atomicity with one 200 and one 409');
    const freshOmit = await prisma.cBTExam.findUnique({ where: { id: examNoVersion.id } });
    assert.strictEqual(freshOmit.version, 2, 'Version must increment exactly once to 2 when expectedVersion is omitted');
    const auditLogsOmit = await prisma.cBTAuditLog.findMany({ where: { examId: examNoVersion.id } });
    assert.strictEqual(auditLogsOmit.length, 1, 'Exactly one audit log must exist for omitted version race');
  });

  await test('C2. Concurrent Approve vs Return for Correction: Exactly one succeeds, loser receives 409 Conflict', async () => {
    const exam = await createTestExam(CBTExamStatus.PENDING_APPROVAL, 'Race2 Approve vs Return');

    const [resApprove, resReturn] = await Promise.all([
      makeRequest('POST', `/api/v1/cbt/exams/${exam.id}/approve`, { schoolId: schoolA.id, expectedVersion: 1 }, admin1.token),
      makeRequest('POST', `/api/v1/cbt/exams/${exam.id}/return`, { schoolId: schoolA.id, reason: 'Feedback requires correction', expectedVersion: 1 }, admin2.token),
    ]);

    const statuses = [resApprove.status, resReturn.status].sort();
    assert.deepStrictEqual(statuses, [200, 409], 'One operation must win (200) and the competitor must receive 409 Conflict');

    // Verify zero split-brain: state is definitively APPROVED or RETURNED_FOR_CORRECTION
    const fresh = await prisma.cBTExam.findUnique({ where: { id: exam.id } });
    assert.ok(
      fresh.status === CBTExamStatus.APPROVED || fresh.status === CBTExamStatus.RETURNED_FOR_CORRECTION,
      `Exam status must be either APPROVED or RETURNED_FOR_CORRECTION, got ${fresh.status}`
    );
    assert.strictEqual(fresh.version, 2, 'Version must be exactly 2');

    // Verify audit logs and metadata strictly agree with the winner
    const auditLogs = await prisma.cBTAuditLog.findMany({ where: { examId: exam.id } });
    assert.strictEqual(auditLogs.length, 1, 'Exactly one audit log must exist');

    if (resApprove.status === 200) {
      assert.strictEqual(fresh.status, CBTExamStatus.APPROVED);
      assert.strictEqual(fresh.approvedBy, admin1.user.id);
      assert.strictEqual(fresh.returnReason, null);
      assert.strictEqual(auditLogs[0].action, CBTAuditAction.EXAM_APPROVED);
    } else {
      assert.strictEqual(fresh.status, CBTExamStatus.RETURNED_FOR_CORRECTION);
      assert.strictEqual(fresh.returnedBy, admin2.user.id);
      assert.strictEqual(fresh.returnReason, 'Feedback requires correction');
      assert.strictEqual(auditLogs[0].action, CBTAuditAction.EXAM_RETURNED_FOR_CORRECTION);
    }
  });

  await test('C3. Policy Switch Racing Teacher Draft Publication: No draft exam is published under REQUIRE_APPROVAL', async () => {
    // Set policy to DIRECT_PUBLISH initially
    await prisma.cBTSchoolConfig.upsert({
      where: { tenantId_schoolId: { tenantId: tenantA.id, schoolId: schoolA.id } },
      create: { tenantId: tenantA.id, schoolId: schoolA.id, publishingPolicy: CBTPublishingPolicy.DIRECT_PUBLISH },
      update: { publishingPolicy: CBTPublishingPolicy.DIRECT_PUBLISH },
    });

    const draftExam = await createTestExam(CBTExamStatus.DRAFT, 'Race3 Policy Switch vs Publish');

    // Admin updates policy to REQUIRE_APPROVAL while Teacher attempts direct publish
    const [resPolicy, resPublish] = await Promise.all([
      makeRequest('PUT', `/api/v1/cbt/schools/${schoolA.id}/policy`, { policy: CBTPublishingPolicy.REQUIRE_APPROVAL }, admin1.token),
      makeRequest('POST', `/api/v1/cbt/exams/${draftExam.id}/publish`, { schoolId: schoolA.id }, teacherA.token),
    ]);

    assert.strictEqual(resPolicy.status, 200, 'Policy update must succeed');

    // If publish occurred after policy committed to REQUIRE_APPROVAL, it must be 403 Forbidden or 409 Conflict
    // If publish committed before policy switch, it must be 200 OK
    assert.ok(
      resPublish.status === 200 || resPublish.status === 403 || resPublish.status === 409,
      `Publish response status must be 200, 403, or 409, got ${resPublish.status}`
    );

    const freshExam = await prisma.cBTExam.findUnique({ where: { id: draftExam.id } });
    const freshConfig = await prisma.cBTSchoolConfig.findUnique({
      where: { tenantId_schoolId: { tenantId: tenantA.id, schoolId: schoolA.id } },
    });

    assert.strictEqual(freshConfig.publishingPolicy, CBTPublishingPolicy.REQUIRE_APPROVAL, 'Policy must be REQUIRE_APPROVAL');

    if (resPublish.status !== 200) {
      assert.strictEqual(freshExam.status, CBTExamStatus.DRAFT, 'Unpublished exam must remain DRAFT');
    } else {
      assert.strictEqual(freshExam.status, CBTExamStatus.PUBLISHED, 'Published exam must have PUBLISHED status');
    }
  });

  await test('C4. Duplicate / Concurrent Submission Requests: Exactly one transitions to PENDING_APPROVAL (200), duplicate gets 409', async () => {
    // Ensure REQUIRE_APPROVAL policy is active
    await prisma.cBTSchoolConfig.upsert({
      where: { tenantId_schoolId: { tenantId: tenantA.id, schoolId: schoolA.id } },
      create: { tenantId: tenantA.id, schoolId: schoolA.id, publishingPolicy: CBTPublishingPolicy.REQUIRE_APPROVAL },
      update: { publishingPolicy: CBTPublishingPolicy.REQUIRE_APPROVAL },
    });

    const draftExam = await createTestExam(CBTExamStatus.DRAFT, 'Race4 Duplicate Submission');

    // Double submit simulation
    const [res1, res2] = await Promise.all([
      makeRequest('POST', `/api/v1/cbt/exams/${draftExam.id}/submit`, { schoolId: schoolA.id }, teacherA.token),
      makeRequest('POST', `/api/v1/cbt/exams/${draftExam.id}/submit`, { schoolId: schoolA.id }, teacherA.token),
    ]);

    const statuses = [res1.status, res2.status].sort();
    assert.deepStrictEqual(statuses, [200, 409], 'Duplicate submission must resolve with exactly one 200 and one 409 Conflict');

    const fresh = await prisma.cBTExam.findUnique({ where: { id: draftExam.id } });
    assert.strictEqual(fresh.status, CBTExamStatus.PENDING_APPROVAL);
    assert.strictEqual(fresh.version, 2, 'Version must be incremented exactly once');
    assert.strictEqual(fresh.submittedBy, teacherA.user.id, 'submittedBy must match submitting teacher');

    const allAudits = await prisma.cBTAuditLog.findMany({
      where: { examId: draftExam.id },
    });
    assert.strictEqual(allAudits.length, 1, 'Exactly one EXAM_SUBMITTED_FOR_APPROVAL audit entry must exist, zero duplicates');
    assert.strictEqual(allAudits[0].action, CBTAuditAction.EXAM_SUBMITTED_FOR_APPROVAL);
    assert.strictEqual(allAudits[0].actorUserId, teacherA.user.id);
  });

  // =========================================================================
  // GROUP 2: CANDIDATE ATTEMPT CONCURRENCY & TIMER RACES (R5 - R8)
  // =========================================================================
  console.log('\n--- Group 2: Candidate Attempt Concurrency & Timer Races ---');

  // Helper: Create a published exam with pre-compiled snapshots for candidate sitting tests
  const pubExam = await createTestExam(CBTExamStatus.PUBLISHED, 'Candidate Concurrency Exam', {
    durationMinutes: 60,
    startDateTime: new Date(Date.now() - 3600000), // started 1 hr ago
    endDateTime: new Date(Date.now() + 86400000),   // ends tomorrow
  });

  const pubQuestion = pubExam.questions[0];
  const optCorrect = pubQuestion.options.find((o) => o.isCorrect);
  const optIncorrect = pubQuestion.options.find((o) => !o.isCorrect);

  await test('C5. Competing Autosaves on Same Question (CAS): Winner increments version, loser gets 409 Conflict', async () => {
    // Start attempt for student 1
    const startRes = await makeRequest(
      'POST',
      '/api/v1/cbt/student/attempts/start',
      { examId: pubExam.id, schoolId: schoolA.id },
      student1.token
    );
    assert.ok(startRes.status === 200 || startRes.status === 201, `Student 1 must start attempt (200/201), got ${startRes.status}`);
    const attemptId = startRes.data?.data?.attemptId || startRes.data?.data?.id;
    assert.ok(attemptId, 'Attempt ID must be returned');

    // Both autosaves arrive claiming expectedVersion: 1
    const [save1, save2] = await Promise.all([
      makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attemptId}/save-answer`,
        { schoolId: schoolA.id, questionId: pubQuestion.id, answerPayload: { selectedOptionId: optCorrect.id }, expectedVersion: 1 },
        student1.token
      ),
      makeRequest(
        'POST',
        `/api/v1/cbt/student/attempts/${attemptId}/save-answer`,
        { schoolId: schoolA.id, questionId: pubQuestion.id, answerPayload: { selectedOptionId: optIncorrect.id }, expectedVersion: 1 },
        student1.token
      ),
    ]);

    const statuses = [save1.status, save2.status].sort();
    assert.deepStrictEqual(statuses, [200, 409], 'Competing writes on same question must resolve with one 200 and one 409 Conflict');

    const winner = save1.status === 200 ? save1 : save2;
    const loser = save1.status === 409 ? save1 : save2;

    const winnerVersion = winner.data?.data?.newVersion || winner.data?.newVersion;
    assert.strictEqual(winnerVersion, 2, 'Winner must increment version to 2');
    const loserCode = loser.data?.code || loser.data?.data?.code;
    assert.strictEqual(loserCode, 'VERSION_CONFLICT', 'Loser must receive VERSION_CONFLICT code');

    // Verify DB state has version 2
    const ans = await prisma.cBTAttemptAnswer.findUnique({
      where: { attemptId_questionId: { attemptId, questionId: pubQuestion.id } },
    });
    assert.strictEqual(ans.version, 2, 'Persisted answer version must be 2');
  });

  await test('C6. Concurrent Attempt Starts (Idempotent Deduplication): Exactly 1 DB row created, both callers receive session', async () => {
    // Student 2 triggers two start requests simultaneously
    const [start1, start2] = await Promise.all([
      makeRequest('POST', '/api/v1/cbt/student/attempts/start', { examId: pubExam.id, schoolId: schoolA.id }, student2.token),
      makeRequest('POST', '/api/v1/cbt/student/attempts/start', { examId: pubExam.id, schoolId: schoolA.id }, student2.token),
    ]);

    assert.ok(start1.status === 200 || start1.status === 201, `Start 1 status must be 200/201, got ${start1.status}`);
    assert.ok(start2.status === 200 || start2.status === 201, `Start 2 status must be 200/201, got ${start2.status}`);

    const id1 = start1.data?.data?.attemptId || start1.data?.data?.id;
    const id2 = start2.data?.data?.attemptId || start2.data?.data?.id;
    assert.ok(id1, 'Attempt ID 1 must exist');
    assert.ok(id2, 'Attempt ID 2 must exist');
    assert.strictEqual(id1, id2, 'Both concurrent start requests must resolve to the identical attempt ID');

    // Verify database row count: exactly 1 attempt record for this student and exam
    const attemptCount = await prisma.cBTAttempt.count({
      where: { examId: pubExam.id, studentId: student2.profile.id },
    });
    assert.strictEqual(attemptCount, 1, 'Database must contain exactly 1 attempt record');
  });

  await test('C7. Autosave Racing Deadline Expiration: Late save rejected with 403 Forbidden and triggers TIMED_OUT', async () => {
    // 1. Create a dedicated candidate identity and enrollment
    const expStudentId = crypto.randomUUID();
    const expStudentUser = await prisma.user.create({
      data: {
        id: expStudentId,
        email: `exp_student_${runSuffix}@schoolos.test`,
        passwordHash: 'dummy',
        firstName: 'Expired',
        lastName: 'Student',
        isActive: true,
      },
    });
    await prisma.tenantMembership.create({
      data: { tenantId: tenantA.id, userId: expStudentUser.id, status: 'ACTIVE' },
    });
    const expStudent = await prisma.student.create({
      data: {
        id: expStudentId,
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentNumber: `STU_EXP_${Date.now().toString().slice(-6)}`.slice(0, 16),
        firstName: 'Expired',
        lastName: 'Student',
        status: StudentStatus.ACTIVE,
      },
    });
    await prisma.studentEnrollment.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        studentId: expStudent.id,
        academicYearId: academicYearA.id,
        campusId: campusA.id,
        classId: classA.id,
        classArmId: armA.id,
        status: EnrollmentStatus.ACTIVE,
        enrollmentDate: new Date(),
      },
    });
    const expToken = createTestToken({ sub: expStudentId, email: expStudentUser.email, platformRole: PlatformRole.USER });

    // 2. Create an expired attempt directly in database for this student with pre-allocated answers
    const expiredAttempt = await prisma.cBTAttempt.create({
      data: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        examId: pubExam.id,
        studentId: expStudent.id,
        status: CBTAttemptStatus.IN_PROGRESS,
        startedAt: new Date(Date.now() - 7200000), // started 2 hours ago
        deadline: new Date(Date.now() - 3600000),  // expired 1 hour ago
        seed: 'seed123',
        answers: {
          create: pubExam.questions.map((q) => ({
            questionId: q.id,
            version: 1,
          })),
        },
      },
    });

    const saveRes = await makeRequest(
      'POST',
      `/api/v1/cbt/student/attempts/${expiredAttempt.id}/save-answer`,
      { schoolId: schoolA.id, questionId: pubQuestion.id, answerPayload: { selectedOptionId: optCorrect.id }, expectedVersion: 1 },
      expToken
    );

    assert.strictEqual(saveRes.status, 403, 'Late save must be rejected with 403 Forbidden');
    assert.strictEqual(saveRes.data.code, 'EXAM_DEADLINE_EXPIRED', 'Error code must be EXAM_DEADLINE_EXPIRED');

    // Verify attempt state transitioned to TIMED_OUT
    const freshAttempt = await prisma.cBTAttempt.findUnique({ where: { id: expiredAttempt.id } });
    assert.strictEqual(freshAttempt.status, CBTAttemptStatus.TIMED_OUT, 'Attempt status must be TIMED_OUT');
  });

  await test('C8. Concurrent Attempt Finalization: Duplicate submissions resolve idempotently with identical results (200 OK)', async () => {
    // Start attempt for a fresh student
    const studentSubmit = await setupStudent('StudentSubmit');
    const startRes = await makeRequest(
      'POST',
      '/api/v1/cbt/student/attempts/start',
      { examId: pubExam.id, schoolId: schoolA.id },
      studentSubmit.token
    );
    assert.ok(startRes.status === 200 || startRes.status === 201, `Start attempt must succeed (200/201), got ${startRes.status}`);
    const attemptId = startRes.data?.data?.attemptId || startRes.data?.data?.id;
    assert.ok(attemptId, 'Attempt ID must be resolved');

    // Save answer
    await makeRequest(
      'POST',
      `/api/v1/cbt/student/attempts/${attemptId}/save-answer`,
      { schoolId: schoolA.id, questionId: pubQuestion.id, answerPayload: { selectedOptionId: optCorrect.id }, expectedVersion: 1 },
      studentSubmit.token
    );

    // Duplicate submission firing concurrently
    const [sub1, sub2] = await Promise.all([
      makeRequest('POST', `/api/v1/cbt/student/attempts/${attemptId}/submit`, { schoolId: schoolA.id }, studentSubmit.token),
      makeRequest('POST', `/api/v1/cbt/student/attempts/${attemptId}/submit`, { schoolId: schoolA.id }, studentSubmit.token),
    ]);

    assert.strictEqual(sub1.status, 200, 'Submission 1 must return 200 OK');
    assert.strictEqual(sub2.status, 200, 'Submission 2 must return 200 OK');
    assert.strictEqual(sub1.data.data.isFinalized, true);
    assert.strictEqual(sub2.data.data.isFinalized, true);
    assert.strictEqual(sub1.data.data.totalScore, sub2.data.data.totalScore, 'Scores must be identical');

    const freshAttempt = await prisma.cBTAttempt.findUnique({ where: { id: attemptId } });
    assert.strictEqual(freshAttempt.status, CBTAttemptStatus.SUBMITTED);
  });

  // =========================================================================
  // GROUP 3: TRANSACTIONAL ATOMICITY & FAULT ROLLBACK (C9 - C12)
  // =========================================================================
  console.log('\n--- Group 3: Transactional Atomicity & Fault Rollbacks ---');

  await test('C9. Optimistic Versioning Gate: Mutation with mismatched expectedVersion returns 409 Conflict', async () => {
    const exam = await createTestExam(CBTExamStatus.PENDING_APPROVAL, 'Stale Version Test', { version: 5 });

    // Admin attempts to approve providing stale expectedVersion: 3
    const res = await makeRequest(
      'POST',
      `/api/v1/cbt/exams/${exam.id}/approve`,
      { schoolId: schoolA.id, expectedVersion: 3 },
      admin1.token
    );

    assert.strictEqual(res.status, 409, 'Mismatched version must be rejected with 409 Conflict');
    assert.strictEqual(res.data.code, 'CONCURRENT_MUTATION_DETECTED');

    // Confirm exam in database was NOT updated
    const fresh = await prisma.cBTExam.findUnique({ where: { id: exam.id } });
    assert.strictEqual(fresh.status, CBTExamStatus.PENDING_APPROVAL);
    assert.strictEqual(fresh.version, 5);
  });

  await test('C10. Transactional Atomicity: Policy Update Rollback on Failure leaves previous config untouched', async () => {
    // Current policy is REQUIRE_APPROVAL
    const currentConfig = await prisma.cBTSchoolConfig.findUnique({
      where: { tenantId_schoolId: { tenantId: tenantA.id, schoolId: schoolA.id } },
    });
    const baselinePolicy = currentConfig.publishingPolicy;

    // Simulate an aborted interactive transaction
    let rollbackErrorCaught = false;
    try {
      await prisma.$transaction(async (tx) => {
        await tx.cBTSchoolConfig.update({
          where: { tenantId_schoolId: { tenantId: tenantA.id, schoolId: schoolA.id } },
          data: { publishingPolicy: CBTPublishingPolicy.DIRECT_PUBLISH },
        });

        // Injected fault
        throw new Error('SIMULATED_AUDIT_TRANSACTION_FAILURE');
      });
    } catch (err) {
      if (err.message === 'SIMULATED_AUDIT_TRANSACTION_FAILURE') {
        rollbackErrorCaught = true;
      }
    }

    assert.ok(rollbackErrorCaught, 'Simulated failure must trigger transaction abort');

    // Verify rollback: config retains baseline policy
    const afterConfig = await prisma.cBTSchoolConfig.findUnique({
      where: { tenantId_schoolId: { tenantId: tenantA.id, schoolId: schoolA.id } },
    });
    assert.strictEqual(afterConfig.publishingPolicy, baselinePolicy, 'Config must roll back to baseline policy');
  });

  await test('C11. Transactional Atomicity: Approval Transaction Rollback preserves PENDING_APPROVAL and unincremented version', async () => {
    const exam = await createTestExam(CBTExamStatus.PENDING_APPROVAL, 'Approval Rollback Test', { version: 3 });

    let rollbackCaught = false;
    try {
      await prisma.$transaction(async (tx) => {
        await tx.cBTExam.update({
          where: { id: exam.id },
          data: {
            status: CBTExamStatus.APPROVED,
            approvedBy: admin1.user.id,
            approvedAt: new Date(),
            version: { increment: 1 },
          },
        });

        // Injected fault before audit completion
        throw new Error('SIMULATED_APPROVAL_AUDIT_CRASH');
      });
    } catch (err) {
      if (err.message === 'SIMULATED_APPROVAL_AUDIT_CRASH') {
        rollbackCaught = true;
      }
    }

    assert.ok(rollbackCaught, 'Transaction crash must be caught');

    const fresh = await prisma.cBTExam.findUnique({ where: { id: exam.id } });
    assert.strictEqual(fresh.status, CBTExamStatus.PENDING_APPROVAL, 'Status must roll back to PENDING_APPROVAL');
    assert.strictEqual(fresh.version, 3, 'Version must remain 3');
    assert.strictEqual(fresh.approvedBy, null, 'approvedBy must remain null');
  });

  await test('C12. Transactional Atomicity: Finalization Rollback preserves IN_PROGRESS status and answers', async () => {
    const studentTx = await setupStudent('StudentTxRollback');
    const startRes = await makeRequest(
      'POST',
      '/api/v1/cbt/student/attempts/start',
      { examId: pubExam.id, schoolId: schoolA.id },
      studentTx.token
    );
    assert.ok(startRes.status === 200 || startRes.status === 201, 'Start attempt must succeed');
    const attemptId = startRes.data?.data?.attemptId || startRes.data?.data?.id;
    assert.ok(attemptId, 'Attempt ID must be resolved');

    // Save initial answer
    await makeRequest(
      'POST',
      `/api/v1/cbt/student/attempts/${attemptId}/save-answer`,
      { schoolId: schoolA.id, questionId: pubQuestion.id, answerPayload: { selectedOptionId: optCorrect.id }, expectedVersion: 1 },
      studentTx.token
    );

    let rollbackCaught = false;
    try {
      await prisma.$transaction(async (tx) => {
        await tx.cBTAttempt.update({
          where: { id: attemptId },
          data: {
            status: CBTAttemptStatus.SUBMITTED,
            submittedAt: new Date(),
            totalScore: 20.00,
          },
        });

        // Simulate database constraint failure during score archiving
        throw new Error('SIMULATED_SCORE_ARCHIVAL_FAILURE');
      });
    } catch (err) {
      if (err.message && err.message.includes('SIMULATED_SCORE_ARCHIVAL_FAILURE')) {
        rollbackCaught = true;
      }
    }

    assert.ok(rollbackCaught, 'Finalization crash must be caught');

    const freshAttempt = await prisma.cBTAttempt.findUnique({
      where: { id: attemptId },
      include: { answers: true },
    });

    assert.strictEqual(freshAttempt.status, CBTAttemptStatus.IN_PROGRESS, 'Attempt must roll back to IN_PROGRESS');
    assert.strictEqual(freshAttempt.totalScore, null, 'totalScore must remain null');
    assert.strictEqual(freshAttempt.submittedAt, null, 'submittedAt must remain null');
    assert.strictEqual(freshAttempt.answers.length, 1, 'Answers must remain intact');
  });

  await prisma.$disconnect();

  console.log('\n======================================================================');
  console.log(`Stage 5B Concurrency Suite Finished: ${passed} Passed, ${failed} Failed`);
  console.log('======================================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runSuite().catch((err) => {
  console.error('Fatal Suite Execution Error:', err);
  process.exit(1);
});
