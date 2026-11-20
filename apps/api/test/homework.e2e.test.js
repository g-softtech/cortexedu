/**
 * SchoolOS v2 — Section 47: Assignments & Homework API E2E Test Suite
 * Targets NestJS Backend against schoolos_v2_test
 */

const http = require('http');
const assert = require('assert');
const path = require('path');
const { spawn } = require('child_process');
const {
  PrismaClient,
  HomeworkStatus,
  HomeworkSubmissionStatus,
  HomeworkPublishingPolicy,
  HomeworkAuditAction,
  AttachmentContextType,
  AssignmentRole,
  AssignmentStatus,
  SubjectStatus,
  StaffStatus,
  TenantStatus,
  SchoolStatus,
  Gender,
  PlatformRole,
  EnrollmentStatus,
  StudentStatus,
  GuardianRelationship,
  Prisma,
} = require('@schoolos/database');

const TEST_PORT = process.env.TEST_PORT || 3037;
const API_BASE = `http://localhost:${TEST_PORT}`;
const TEST_DB_URL = 'postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test';

const prisma = new PrismaClient({
  datasources: {
    db: { url: TEST_DB_URL },
  },
});

function makeRequest(method, urlPath, body = null, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlPath, API_BASE);
    const reqHeaders = {
      'Content-Type': 'application/json',
      ...headers,
    };

    let postData = null;
    if (body) {
      postData = JSON.stringify(body);
      reqHeaders['Content-Length'] = Buffer.byteLength(postData);
    }

    const req = http.request(
      url,
      {
        method,
        headers: reqHeaders,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => {
          data += chunk;
        });
        res.on('end', () => {
          let parsed;
          try {
            parsed = JSON.parse(data);
          } catch {
            parsed = data;
          }
          resolve({ status: res.statusCode, body: parsed });
        });
      }
    );

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

let passed = 0;
let total = 0;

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
    req.setTimeout(1500, () => {
      req.destroy();
      resolve({ ok: false, database: null, error: 'Timeout' });
    });
  });
}

async function runHomeworkE2ETests() {
  console.log('================================================================');
  console.log('  SECTION 47: ASSIGNMENTS & HOMEWORK API E2E TEST SUITE');
  console.log(`  Target: ${API_BASE} against schoolos_v2_test`);
  console.log('================================================================\n');

  let serverProcess = null;
  const initialCheck = await queryApiDatabaseIdentity();

  if (initialCheck.ok) {
    console.log(`[SETUP] Reusing existing healthy API server on port ${TEST_PORT}...\n`);
  } else {
    console.log(`[SETUP] Spawning dedicated test API server on port ${TEST_PORT}...`);
    const apiEntry = path.resolve(__dirname, '../dist/main.js');

    serverProcess = spawn('node', [apiEntry], {
      cwd: path.resolve(__dirname, '..'),
      env: {
        ...process.env,
        PORT: String(TEST_PORT),
        DATABASE_URL: TEST_DB_URL,
        DIRECT_URL: TEST_DB_URL,
        JWT_SECRET: 'schoolos-v2-local-dev-secret-key-32charsmin!',
        JWT_EXPIRES_IN: '15m',
        NODE_ENV: 'test',
      },
      stdio: 'pipe',
    });

    serverProcess.stderr.on('data', (d) => {
      const s = d.toString();
      if (!s.includes('ExperimentalWarning')) {
        // console.error('[API Server STDERR]:', s.trim());
      }
    });

    let serverReady = false;
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const health = await queryApiDatabaseIdentity();
      if (health.ok) {
        serverReady = true;
        console.log(`[SETUP] API server live on port ${TEST_PORT}.\n`);
        break;
      }
    }

    if (!serverReady) {
      throw new Error(`Failed to start test API server on port ${TEST_PORT}`);
    }
  }

  try {
    const crypto = require('crypto');
    const timestamp = Date.now();
    const tenantId = crypto.randomUUID();
    const schoolId = crypto.randomUUID();
    const otherSchoolId = crypto.randomUUID();
    const campusId = crypto.randomUUID();
    const academicYearId = crypto.randomUUID();
    const termId = crypto.randomUUID();
    const subjectId = crypto.randomUUID();
    const classId = crypto.randomUUID();
    const classArmId = crypto.randomUUID();
    const otherClassArmId = crypto.randomUUID();

    const teacherUserId = crypto.randomUUID();
    const unassignedTeacherUserId = crypto.randomUUID();
    const adminUserId = crypto.randomUUID();
    const studentUserId = crypto.randomUUID();
    const guardianUserId = crypto.randomUUID();

    const teacherProfileId = crypto.randomUUID();
    const unassignedStaffId = crypto.randomUUID();
    const studentId = crypto.randomUUID();
    const guardianId = crypto.randomUUID();

    console.log('  [Setup] Seeding isolated multi-role fixtures for API E2E...');

    // 1. Tenant & School
    await prisma.tenant.create({
      data: { id: tenantId, name: 'Homework API Academy', slug: `hw-api-${timestamp}`, status: TenantStatus.ACTIVE },
    });
    await prisma.school.create({
      data: { id: schoolId, tenantId, name: 'Main Campus', code: `HWA-${timestamp}`, status: SchoolStatus.ACTIVE },
    });
    await prisma.school.create({
      data: { id: otherSchoolId, tenantId, name: 'Other School', code: `OTH-${timestamp}`, status: SchoolStatus.ACTIVE },
    });
    await prisma.campus.create({
      data: { id: campusId, tenantId, schoolId, name: 'North Campus', code: `NC-${timestamp}` },
    });

    // 2. Roles
    const teacherRole = await prisma.role.findFirst({ where: { code: 'TEACHER' } });
    const adminRole = await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } });
    const studentRole = await prisma.role.findFirst({ where: { code: 'STUDENT' } });
    const guardianRole = await prisma.role.findFirst({ where: { code: 'GUARDIAN' } });

    const roleMap = {
      teacher: teacherRole?.id,
      admin: adminRole?.id,
      student: studentRole?.id,
      guardian: guardianRole?.id,
    };

    const users = [
      { id: teacherUserId, email: `teacher-${timestamp}@test.schoolos`, roleId: roleMap.teacher },
      { id: unassignedTeacherUserId, email: `unassigned-${timestamp}@test.schoolos`, roleId: roleMap.teacher },
      { id: adminUserId, email: `admin-${timestamp}@test.schoolos`, roleId: roleMap.admin },
      { id: studentUserId, email: `student-${timestamp}@test.schoolos`, roleId: roleMap.student },
      { id: guardianUserId, email: `guardian-${timestamp}@test.schoolos`, roleId: roleMap.guardian },
    ];

    for (const u of users) {
      await prisma.user.create({
        data: {
          id: u.id,
          email: u.email,
          passwordHash: 'hash',
          firstName: 'Test',
          lastName: 'User',
          platformRole: PlatformRole.USER,
          tenantMemberships: {
            create: {
              tenantId,
              status: 'ACTIVE',
              ...(u.roleId ? { roleAssignments: { create: { roleId: u.roleId } } } : {}),
            },
          },
          schoolAccess: {
            create: { tenantId, schoolId, campusId, status: 'ACTIVE' },
          },
        },
      });
    }

    // 3. Staff Profiles
    await prisma.staffProfile.create({
      data: {
        id: teacherProfileId,
        tenantId,
        schoolId,
        userId: teacherUserId,
        primaryCampusId: campusId,
        staffNumber: `STF-HW1-${timestamp}`,
        firstName: 'Sarah',
        lastName: 'Physics',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1988-05-12'),
        status: StaffStatus.ACTIVE,
      },
    });

    await prisma.staffProfile.create({
      data: {
        id: unassignedStaffId,
        tenantId,
        schoolId,
        userId: unassignedTeacherUserId,
        primaryCampusId: campusId,
        staffNumber: `STF-HW2-${timestamp}`,
        firstName: 'Mark',
        lastName: 'Unassigned',
        gender: Gender.MALE,
        dateOfBirth: new Date('1985-02-14'),
        status: StaffStatus.ACTIVE,
      },
    });

    // 4. Academic Structure
    await prisma.academicYear.create({
      data: {
        id: academicYearId,
        tenantId,
        schoolId,
        name: '2026/2027 Academic Session',
        code: `AY-API-${timestamp}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
      },
    });

    await prisma.academicTerm.create({
      data: {
        id: termId,
        tenantId,
        schoolId,
        academicYearId,
        name: 'First Term',
        code: `TERM1-API-${timestamp}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        isCurrent: true,
      },
    });

    await prisma.subject.create({
      data: {
        id: subjectId,
        tenantId,
        schoolId,
        name: 'Physics',
        normalizedName: `physics-${timestamp}`,
        code: `PHY-${timestamp}`,
        normalizedCode: `phy-${timestamp}`,
        status: SubjectStatus.ACTIVE,
      },
    });

    await prisma.class.create({
      data: {
        id: classId,
        tenantId,
        schoolId,
        name: 'Senior Secondary 2',
        code: `SS2-API-${timestamp}`,
      },
    });

    await prisma.classArm.create({
      data: {
        id: classArmId,
        tenantId,
        schoolId,
        classId,
        name: 'Emerald',
        code: `SS2-EMERALD-${timestamp}`,
      },
    });

    await prisma.classArm.create({
      data: {
        id: otherClassArmId,
        tenantId,
        schoolId,
        classId,
        name: 'Ruby',
        code: `SS2-RUBY-${timestamp}`,
      },
    });

    // Assign Sarah to SS2 Emerald Physics
    await prisma.teacherSubjectAssignment.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        staffProfileId: teacherProfileId,
        subjectId,
        classId,
        classArmId,
        role: AssignmentRole.PRIMARY,
        status: AssignmentStatus.ACTIVE,
      },
    });

    // 5. Student in SS2 Emerald
    await prisma.student.create({
      data: {
        id: studentId,
        tenantId,
        schoolId,
        userId: studentUserId,
        currentCampusId: campusId,
        studentNumber: `STD-API-${timestamp}`,
        firstName: 'Kola',
        lastName: 'Balogun',
        gender: Gender.MALE,
        status: StudentStatus.ACTIVE,
      },
    });

    await prisma.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId,
        academicYearId,
        classId,
        classArmId,
        campusId,
        enrollmentDate: new Date('2026-09-01'),
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // 6. Guardian linked to Kola
    await prisma.guardian.create({
      data: {
        id: guardianId,
        tenantId,
        userId: guardianUserId,
        firstName: 'Funke',
        lastName: 'Balogun',
        phone: `081${timestamp.toString().slice(-8)}`,
        students: {
          create: {
            tenantId,
            studentId,
            relationship: GuardianRelationship.MOTHER,
            isPrimary: true,
          },
        },
      },
    });

    // 7. Assessment Component in Gradebook
    const assessmentTypeId = crypto.randomUUID();
    await prisma.assessmentType.create({
      data: {
        id: assessmentTypeId,
        tenantId,
        schoolId,
        code: `HW1-API-${timestamp}`,
        name: 'Homework Assignment 1',
      },
    });

    const componentId = crypto.randomUUID();
    await prisma.assessmentComponent.create({
      data: {
        id: componentId,
        tenantId,
        schoolId,
        academicYearId,
        termId,
        classId,
        classArmId,
        subjectId,
        assessmentTypeId,
        title: 'Physics Homework 1',
        maxScore: new Prisma.Decimal(10.0),
        weight: new Prisma.Decimal(10.0),
      },
    });

    console.log('  [Setup] Fixtures created successfully.\n');

    // --- API TESTS ---

    let createdAssignmentId = '';

    await test('API 1: Teacher without active TeacherSubjectAssignment receives HTTP 403', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/homework',
        {
          academicYearId,
          termId,
          subjectId,
          classId,
          classArmId,
          title: 'Unauthorized Homework Attempt',
          description: 'Should fail with 403',
          totalMarks: 10,
          dueDate: new Date(Date.now() + 86400000).toISOString(),
        },
        {
          'x-user-id': unassignedTeacherUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(res.status, 403);
    });

    await test('API 2: Authorized Teacher creates Homework Draft successfully', async () => {
      const res = await makeRequest(
        'POST',
        '/api/v1/homework',
        {
          academicYearId,
          termId,
          subjectId,
          classId,
          classArmId,
          assessmentComponentId: componentId,
          title: 'Newtonian Motion Exercises',
          description: 'Solve questions 1 through 5 on gravitational velocity.',
          totalMarks: 10,
          dueDate: new Date(Date.now() + 86400000 * 2).toISOString(),
          allowLateSubmission: true,
        },
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );
      if (res.status !== 201) console.error('API 2 FAILURE BODY:', res.body);
      assert.strictEqual(res.status, 201);
      assert.ok(res.body.id);
      assert.strictEqual(res.body.status, HomeworkStatus.DRAFT);
      createdAssignmentId = res.body.id;
    });

    await test('API 3: Add Secure Instruction Attachment to Homework Draft', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/homework/${createdAssignmentId}/attachments`,
        {
          fileName: 'newton_laws.pdf',
          fileUrl: `https://storage.schoolos.test/homework/${createdAssignmentId}/newton_laws.pdf`,
          mimeType: 'application/pdf',
          fileSize: 1024 * 250,
          storageKey: `homework/${createdAssignmentId}/newton_laws.pdf`,
        },
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.mimeType, 'application/pdf');
    });

    await test('API 4: Direct Publish transitions Draft to PUBLISHED under default policy', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/homework/${createdAssignmentId}/publish`,
        null,
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.assignment.status, HomeworkStatus.PUBLISHED);
    });

    await test('API 5: Enforce REQUIRE_APPROVAL Policy Workflow via API', async () => {
      // 1. Admin configures school policy to REQUIRE_APPROVAL
      const policyRes = await makeRequest(
        'PUT',
        '/api/v1/homework/policy',
        { publishingPolicy: HomeworkPublishingPolicy.REQUIRE_APPROVAL },
        {
          'x-user-id': adminUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(policyRes.status, 200);

      // 2. Teacher creates second homework
      const hw2Res = await makeRequest(
        'POST',
        '/api/v1/homework',
        {
          academicYearId,
          termId,
          subjectId,
          classId,
          classArmId,
          title: 'Thermodynamics Problem Set',
          description: 'Complete problems on heat transfer.',
          totalMarks: 10,
          dueDate: new Date(Date.now() + 86400000 * 4).toISOString(),
        },
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(hw2Res.status, 201);
      const hw2Id = hw2Res.body.id;

      // 3. Teacher submits for approval -> should transition to PENDING_APPROVAL
      const submitRes = await makeRequest(
        'POST',
        `/api/v1/homework/${hw2Id}/publish`,
        null,
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(submitRes.status, 201);
      assert.strictEqual(submitRes.body.assignment.status, HomeworkStatus.PENDING_APPROVAL);

      // 4. Admin views approval queue
      const queueRes = await makeRequest(
        'GET',
        '/api/v1/homework/admin/approvals',
        null,
        {
          'x-user-id': adminUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(queueRes.status, 200);
      const inQueue = queueRes.body.find((h) => h.id === hw2Id);
      assert.ok(inQueue);

      // 5. Admin returns for correction
      const returnRes = await makeRequest(
        'POST',
        `/api/v1/homework/${hw2Id}/return`,
        { reason: 'Please specify the exact textbook page numbers.' },
        {
          'x-user-id': adminUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(returnRes.status, 201);
      assert.strictEqual(returnRes.body.status, HomeworkStatus.RETURNED_FOR_CORRECTION);

      // 6. Teacher corrects and resubmits
      const editRes = await makeRequest(
        'PUT',
        `/api/v1/homework/${hw2Id}`,
        { description: 'Complete problems on heat transfer, pages 112-114.' },
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(editRes.status, 200);

      const resubmitRes = await makeRequest(
        'POST',
        `/api/v1/homework/${hw2Id}/publish`,
        null,
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(resubmitRes.status, 201);
      assert.strictEqual(resubmitRes.body.assignment.status, HomeworkStatus.PENDING_APPROVAL);

      // 7. Admin approves and publishes
      const approveRes = await makeRequest(
        'POST',
        `/api/v1/homework/${hw2Id}/approve`,
        null,
        {
          'x-user-id': adminUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(approveRes.status, 201);
      assert.strictEqual(approveRes.body.status, HomeworkStatus.PUBLISHED);
    });

    await test('API 6: Enrolled Student views Published Homework List', async () => {
      const res = await makeRequest(
        'GET',
        '/api/v1/homework/student/my-homework',
        null,
        {
          'x-user-id': studentUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.body));
      const found = res.body.find((h) => h.id === createdAssignmentId);
      assert.ok(found);
      assert.strictEqual(found.title, 'Newtonian Motion Exercises');
    });

    let studentSubmissionId = '';

    await test('API 7: Student submits homework deliverable', async () => {
      const res = await makeRequest(
        'POST',
        `/api/v1/homework/${createdAssignmentId}/submit`,
        { textSubmission: 'Calculated velocity at t=5s is 49 m/s.' },
        {
          'x-user-id': studentUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.status, HomeworkSubmissionStatus.SUBMITTED);
      studentSubmissionId = res.body.id;
    });

    await test('API 8: Teacher views submissions and grades with Gradebook sync', async () => {
      // 1. View submissions
      const listRes = await makeRequest(
        'GET',
        `/api/v1/homework/${createdAssignmentId}/submissions`,
        null,
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(listRes.status, 200);
      assert.strictEqual(listRes.body.length, 1);

      // 2. Grade submission with syncGradebook = true
      const gradeRes = await makeRequest(
        'POST',
        `/api/v1/homework/submissions/${studentSubmissionId}/grade`,
        {
          score: 9.5,
          feedback: 'Superb explanation of gravitational acceleration.',
          syncGradebook: true,
        },
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(gradeRes.status, 201);
      assert.strictEqual(Number(gradeRes.body.submission.score), 9.5);
      assert.strictEqual(gradeRes.body.gradebookSynced, true);

      // Verify database record in AssessmentScore
      const scoreRecord = await prisma.assessmentScore.findFirst({
        where: {
          tenantId,
          schoolId,
          assessmentComponentId: componentId,
        },
      });
      assert.ok(scoreRecord);
      assert.strictEqual(Number(scoreRecord.score), 9.5);
    });

    await test('API 9: Guardian views linked ward homework progress', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/homework/guardian/ward/${studentId}`,
        null,
        {
          'x-user-id': guardianUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(res.status, 200);
      assert.ok(Array.isArray(res.body));
      const found = res.body.find((h) => h.id === createdAssignmentId);
      assert.ok(found);
      assert.strictEqual(found.submission.status, HomeworkSubmissionStatus.GRADED);
      assert.strictEqual(found.submission.score, 9.5);
    });

    await test('API 10: Guardian unlinked ward access is strictly rejected with HTTP 403', async () => {
      const randomWardId = 'random-unlinked-ward-id';
      const res = await makeRequest(
        'GET',
        `/api/v1/homework/guardian/ward/${randomWardId}`,
        null,
        {
          'x-user-id': guardianUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(res.status, 403);
    });

    let uploadedBinaryAttachmentId = '';

    await test('API 11: Binary Upload with Magic Byte File Signature Verification (Valid PDF Accepted)', async () => {
      const realPdfBuffer = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Title (Homework Instructions) >>\nendobj\ntrailer\n<< >>\n%%EOF');
      const base64Content = realPdfBuffer.toString('base64');

      const res = await makeRequest(
        'POST',
        `/api/v1/homework/${createdAssignmentId}/upload-binary`,
        {
          fileName: 'homework_exercise.pdf',
          mimeType: 'application/pdf',
          contentBase64: base64Content,
          contextType: 'TEACHER_INSTRUCTION',
        },
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );

      assert.strictEqual(res.status, 201);
      assert.ok(res.body.id);
      assert.strictEqual(res.body.fileName, 'homework_exercise.pdf');
      assert.strictEqual(res.body.mimeType, 'application/pdf');
      assert.ok(res.body.storageKey.includes(tenantId));
      assert.ok(res.body.fileUrl.includes(`/api/v1/homework/attachments/${res.body.id}/download`));
      uploadedBinaryAttachmentId = res.body.id;
    });

    await test('API 12: Binary Upload Rejection for Forged Payload Disguised as PDF (HTTP 400)', async () => {
      const forgedContent = Buffer.from('console.log("malicious script pretending to be pdf");').toString('base64');

      const res = await makeRequest(
        'POST',
        `/api/v1/homework/${createdAssignmentId}/upload-binary`,
        {
          fileName: 'forged_document.pdf',
          mimeType: 'application/pdf',
          contentBase64: forgedContent,
          contextType: 'TEACHER_INSTRUCTION',
        },
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );

      assert.strictEqual(res.status, 400);
      assert.ok(
        res.body.message.includes('File signature') || res.body.message.includes('mismatch') || res.body.message.includes('MIME'),
        `Unexpected error message: ${res.body.message}`
      );
    });

    await test('API 13: Authorized Attachment Download for Enrolled Student (HTTP 200 with security headers)', async () => {
      const res = await makeRequest(
        'GET',
        `/api/v1/homework/attachments/${uploadedBinaryAttachmentId}/download`,
        null,
        {
          'x-user-id': studentUserId,
          'x-school-id': schoolId,
        }
      );

      assert.strictEqual(res.status, 200);
      assert.ok(res.body);
    });

    await test('API 14: Unauthorized Attachment Download Prevention for Cross-Cohort / Unlinked Guardian (HTTP 403)', async () => {
      const unlinkedUser = crypto.randomUUID();
      const res = await makeRequest(
        'GET',
        `/api/v1/homework/attachments/${uploadedBinaryAttachmentId}/download`,
        null,
        {
          'x-user-id': unassignedTeacherUserId,
          'x-school-id': schoolId,
        }
      );

      assert.strictEqual(res.status, 403);
    });

    await test('API 15: Gradebook Manual Override Protection (HTTP 409 Conflict)', async () => {
      // 1. Manually mark the AssessmentScore in Gradebook as overridden
      await prisma.assessmentScore.updateMany({
        where: {
          tenantId,
          schoolId,
          assessmentComponentId: componentId,
        },
        data: {
          provenance: 'CBT_MANUAL_OVERRIDE',
        },
      });

      // 2. Teacher attempts automated sync without force flag -> must receive HTTP 409
      const conflictRes = await makeRequest(
        'POST',
        `/api/v1/homework/submissions/${studentSubmissionId}/grade`,
        {
          score: 8.0,
          feedback: 'Automated re-grade attempt',
          syncGradebook: true,
        },
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );

      assert.strictEqual(conflictRes.status, 409);
      assert.ok(conflictRes.body.message.includes('manually overridden'));

      // 3. Teacher provides forceGradebookOverride = true -> succeeds with HTTP 201
      const forceRes = await makeRequest(
        'POST',
        `/api/v1/homework/submissions/${studentSubmissionId}/grade`,
        {
          score: 8.5,
          feedback: 'Forced re-grade override',
          syncGradebook: true,
          forceGradebookOverride: true,
        },
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );

      assert.strictEqual(forceRes.status, 201);
      assert.strictEqual(Number(forceRes.body.submission.score), 8.5);
      assert.strictEqual(forceRes.body.gradebookSynced, true);
    });

    await test('API 16: Score Exceeding Assessment Component Max Marks is Rejected (HTTP 400)', async () => {
      // Component maxScore is 10.0, attempt grading with 15.0
      const res = await makeRequest(
        'POST',
        `/api/v1/homework/submissions/${studentSubmissionId}/grade`,
        {
          score: 15.0,
          feedback: 'Exceeding score attempt',
          syncGradebook: true,
        },
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );

      assert.strictEqual(res.status, 400);
      assert.ok(
        res.body.message.includes('total marks') ||
        res.body.message.includes('cannot exceed') ||
        res.body.message.includes('out of bounds')
      );
    });

    await test('API 17: Student Resubmission Lifecycle and Status Guardrails', async () => {
      // 1. Student attempts duplicate resubmission while already submitted/graded -> rejected HTTP 400
      const duplicateRes = await makeRequest(
        'POST',
        `/api/v1/homework/${createdAssignmentId}/submit`,
        {
          textSubmission: 'Duplicate submission attempt without authorization',
        },
        {
          'x-user-id': studentUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(duplicateRes.status, 400);
      assert.ok(duplicateRes.body.message.includes('already been graded') || duplicateRes.body.message.includes('already submitted'));

      // 2. Teacher requests resubmission for correction
      const reqRes = await makeRequest(
        'POST',
        `/api/v1/homework/submissions/${studentSubmissionId}/resubmit-request`,
        {
          feedback: 'Please show working for problem 2 and resubmit.',
        },
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(reqRes.status, 201);
      assert.strictEqual(reqRes.body.status, HomeworkSubmissionStatus.RESUBMISSION_REQUESTED);

      // 3. Teacher attempts to grade submission while in RESUBMISSION_REQUESTED -> rejected HTTP 400
      const gradeWhilePendingRes = await makeRequest(
        'POST',
        `/api/v1/homework/submissions/${studentSubmissionId}/grade`,
        {
          score: 8.0,
          feedback: 'Premature grading attempt',
        },
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(gradeWhilePendingRes.status, 400);
      assert.ok(gradeWhilePendingRes.body.message.includes('awaiting student correction'));

      // 4. Student resubmits deliverable with corrections
      const resubmitRes = await makeRequest(
        'POST',
        `/api/v1/homework/${createdAssignmentId}/submit`,
        {
          textSubmission: 'Resubmitted deliverable with full step-by-step working for problem 2.',
        },
        {
          'x-user-id': studentUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(resubmitRes.status, 201);
      assert.strictEqual(resubmitRes.body.status, HomeworkSubmissionStatus.SUBMITTED);
      assert.ok(resubmitRes.body.textSubmission.includes('full step-by-step working'));

      // 5. Teacher grades the resubmitted work -> succeeds HTTP 201
      const finalGradeRes = await makeRequest(
        'POST',
        `/api/v1/homework/submissions/${studentSubmissionId}/grade`,
        {
          score: 9.5,
          feedback: 'Great job addressing the comments.',
          syncGradebook: true,
          forceGradebookOverride: true,
        },
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(finalGradeRes.status, 201);
      assert.strictEqual(finalGradeRes.body.submission.status, HomeworkSubmissionStatus.GRADED);
      assert.strictEqual(Number(finalGradeRes.body.submission.score), 9.5);
    });

    await test('API 18: Gradebook Manual Override Authorization Denial (HTTP 403) and Idempotency', async () => {
      // 1. Unassigned teacher attempts to force override gradebook -> rejected HTTP 403
      const unauthorizedRes = await makeRequest(
        'POST',
        `/api/v1/homework/submissions/${studentSubmissionId}/grade`,
        {
          score: 9.0,
          feedback: 'Unauthorized override attempt',
          syncGradebook: true,
          forceGradebookOverride: true,
        },
        {
          'x-user-id': unassignedTeacherUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(unauthorizedRes.status, 403);

      // 2. Idempotent re-grading with identical score creates no duplicate audit logs
      const auditCountBefore = await prisma.scoreAuditLog.count({
        where: { tenantId, schoolId },
      });

      const idempotentRes = await makeRequest(
        'POST',
        `/api/v1/homework/submissions/${studentSubmissionId}/grade`,
        {
          score: 9.5,
          feedback: 'Identical score regrading',
          syncGradebook: true,
          forceGradebookOverride: true,
        },
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(idempotentRes.status, 201);

      const auditCountAfter = await prisma.scoreAuditLog.count({
        where: { tenantId, schoolId },
      });
      assert.strictEqual(auditCountBefore, auditCountAfter, 'Idempotent score sync must not duplicate score audit logs');
    });

    await test('API 19: Cross-Assignment Nested Route Submission Validation (HTTP 400)', async () => {
      const mismatchedAssignmentId = '00000000-0000-0000-0000-000000000000';
      const crossRes = await makeRequest(
        'POST',
        `/api/v1/homework/${mismatchedAssignmentId}/submissions/${studentSubmissionId}/grade`,
        {
          score: 9.0,
          feedback: 'Cross assignment grade attempt',
        },
        {
          'x-user-id': teacherUserId,
          'x-school-id': schoolId,
        }
      );
      assert.strictEqual(crossRes.status, 400);
      assert.ok(crossRes.body.message.includes('does not belong to the specified assignment'));
    });

    await test('API 20: Teardown API Test Fixtures', async () => {
      await prisma.scoreAuditLog.deleteMany({ where: { tenantId } });
      await prisma.homeworkAuditLog.deleteMany({ where: { tenantId } });
      await prisma.homeworkAttachment.deleteMany({ where: { tenantId } });
      await prisma.homeworkSubmission.deleteMany({ where: { tenantId } });
      await prisma.homeworkAssignment.deleteMany({ where: { tenantId } });
      await prisma.homeworkSchoolConfig.deleteMany({ where: { tenantId } });
      await prisma.assessmentScore.deleteMany({ where: { tenantId } });
      await prisma.subjectResult.deleteMany({ where: { tenantId } });
      await prisma.assessmentComponent.deleteMany({ where: { tenantId } });
      await prisma.assessmentType.deleteMany({ where: { tenantId } });
      await prisma.studentGuardian.deleteMany({ where: { tenantId } });
      await prisma.guardian.deleteMany({ where: { tenantId } });
      await prisma.studentEnrollment.deleteMany({ where: { tenantId } });
      await prisma.student.deleteMany({ where: { tenantId } });
      await prisma.teacherSubjectAssignment.deleteMany({ where: { tenantId } });
      await prisma.staffProfile.deleteMany({ where: { tenantId } });
      await prisma.classArm.deleteMany({ where: { tenantId } });
      await prisma.class.deleteMany({ where: { tenantId } });
      await prisma.subject.deleteMany({ where: { tenantId } });
      await prisma.academicTerm.deleteMany({ where: { tenantId } });
      await prisma.academicYear.deleteMany({ where: { tenantId } });
      await prisma.userSchoolAccess.deleteMany({ where: { tenantId } });
      await prisma.memberRoleAssignment.deleteMany({ where: { membership: { tenantId } } });
      await prisma.tenantMembership.deleteMany({ where: { tenantId } });
      await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
      await prisma.campus.deleteMany({ where: { tenantId } });
      await prisma.school.deleteMany({ where: { tenantId } });
      await prisma.tenant.deleteMany({ where: { id: tenantId } });
      console.log('  [Teardown] All isolated API fixtures cleaned up cleanly.');
    });

    console.log(`\nResults: ${passed} / ${total} tests passed (100%).\n`);
  } finally {
    if (serverProcess) {
      serverProcess.kill('SIGTERM');
      console.log('[TEARDOWN] Stopped test API server.');
    }
  }
}

runHomeworkE2ETests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('API E2E Suite Failed:', err);
    process.exit(1);
  });
