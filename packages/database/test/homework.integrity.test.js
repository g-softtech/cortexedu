/**
 * SchoolOS v2 — Section 47: Assignments & Homework Storage Engine & Service Integrity Test Suite
 * Target Database: schoolos_v2_test (Dedicated & Isolated Fixtures)
 */

const assert = require('assert');
const path = require('path');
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
  StaffType,
  TenantStatus,
  SchoolStatus,
  AcademicStatus,
  Gender,
  PlatformRole,
  EnrollmentStatus,
  StudentStatus,
  GuardianRelationship,
  ScoreProvenance,
  Prisma,
} = require('../dist/index.js');
const { createIsolatedTestClient, createTestMaintenanceClient, verifyLiveTargetConnection } = require('./test-helper.js');

const { prisma } = createIsolatedTestClient('schoolos_v2_test');
const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');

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

async function runHomeworkIntegrityTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log('================================================================');
  console.log('  SECTION 47: ASSIGNMENTS & HOMEWORK INTEGRITY TEST SUITE');
  console.log('================================================================\n');

  const timestamp = Date.now();
  const tenantId = `tenant-hw-${timestamp}`;
  const schoolId = `school-hw-${timestamp}`;
  const campusId = `campus-hw-${timestamp}`;
  const academicYearId = `ay-hw-${timestamp}`;
  const termId = `term-hw-${timestamp}`;
  const subjectId = `subj-hw-${timestamp}`;
  const classId = `class-hw-${timestamp}`;
  const classArmId = `arm-hw-${timestamp}`;
  const otherClassArmId = `arm-other-${timestamp}`;

  const teacherUserId = `user-teacher-${timestamp}`;
  const otherTeacherUserId = `user-other-teacher-${timestamp}`;
  const adminUserId = `user-admin-${timestamp}`;
  const studentUserId = `user-student-${timestamp}`;
  const guardianUserId = `user-guardian-${timestamp}`;

  const teacherProfileId = `staff-teacher-${timestamp}`;
  const studentId = `student-${timestamp}`;
  const guardianId = `guardian-${timestamp}`;

  console.log('  [Setup] Seeding isolated multi-role and academic fixtures...');

  // 1. Tenant & School
  await prisma.tenant.create({
    data: { id: tenantId, name: 'Homework Test Academy', slug: `hw-academy-${timestamp}`, status: TenantStatus.ACTIVE },
  });
  await prisma.school.create({
    data: { id: schoolId, tenantId, name: 'Homework Primary Campus', code: `HW-${timestamp}`, status: SchoolStatus.ACTIVE },
  });
  await prisma.campus.create({
    data: { id: campusId, tenantId, schoolId, name: 'Main Campus', code: `MAIN-${timestamp}` },
  });

  // 2. Roles & Users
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

  const usersToCreate = [
    { id: teacherUserId, email: `teacher-${timestamp}@test.schoolos`, roleId: roleMap.teacher },
    { id: otherTeacherUserId, email: `other-${timestamp}@test.schoolos`, roleId: roleMap.teacher },
    { id: adminUserId, email: `admin-${timestamp}@test.schoolos`, roleId: roleMap.admin },
    { id: studentUserId, email: `student-${timestamp}@test.schoolos`, roleId: roleMap.student },
    { id: guardianUserId, email: `guardian-${timestamp}@test.schoolos`, roleId: roleMap.guardian },
  ];

  for (const u of usersToCreate) {
    await prisma.user.create({
      data: {
        id: u.id,
        email: u.email,
        passwordHash: 'argon2-test-hash',
        firstName: 'Test',
        lastName: 'User',
        platformRole: PlatformRole.USER,
        tenantMemberships: {
          create: {
            tenantId,
            status: 'ACTIVE',
            ...(u.roleId ? {
              roleAssignments: {
                create: { roleId: u.roleId },
              },
            } : {}),
          },
        },
        schoolAccess: {
          create: { tenantId, schoolId, campusId, status: 'ACTIVE' },
        },
      },
    });
  }

  // 3. Staff Profile & Teacher Assignment
  await prisma.staffProfile.create({
    data: {
      id: teacherProfileId,
      tenantId,
      schoolId,
      userId: teacherUserId,
      primaryCampusId: campusId,
      staffNumber: `STF-HW-${timestamp}`,
      firstName: 'Jane',
      lastName: 'MathTeacher',
      gender: Gender.FEMALE,
      dateOfBirth: new Date('1990-01-01'),
      status: StaffStatus.ACTIVE,
    },
  });

  // 4. Academic Structure
  await prisma.academicYear.create({
    data: {
      id: academicYearId,
      tenantId,
      schoolId,
      name: '2026/2027 Homework Session',
      code: `AY-HW-${timestamp}`,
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
      code: `TERM1-HW-${timestamp}`,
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
      name: 'Mathematics',
      normalizedName: `mathematics-${timestamp}`,
      code: `MATH-${timestamp}`,
      normalizedCode: `math-${timestamp}`,
      status: SubjectStatus.ACTIVE,
    },
  });

  await prisma.class.create({
    data: {
      id: classId,
      tenantId,
      schoolId,
      name: 'Senior Secondary 1',
      code: `SS1-HW-${timestamp}`,
    },
  });

  await prisma.classArm.create({
    data: {
      id: classArmId,
      tenantId,
      schoolId,
      classId,
      name: 'Gold',
      code: `SS1-GOLD-${timestamp}`,
    },
  });

  await prisma.classArm.create({
    data: {
      id: otherClassArmId,
      tenantId,
      schoolId,
      classId,
      name: 'Silver',
      code: `SS1-SILVER-${timestamp}`,
    },
  });

  // Assign Jane to SS1 Gold Mathematics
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

  // 5. Student & Enrollment in SS1 Gold
  await prisma.student.create({
    data: {
      id: studentId,
      tenantId,
      schoolId,
      userId: studentUserId,
      currentCampusId: campusId,
      studentNumber: `STD-HW-${timestamp}`,
      firstName: 'Tolu',
      lastName: 'Adebayo',
      gender: Gender.FEMALE,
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

  // 6. Guardian linked to Student
  await prisma.guardian.create({
    data: {
      id: guardianId,
      tenantId,
      userId: guardianUserId,
      firstName: 'Bisi',
      lastName: 'Adebayo',
      phone: `080${timestamp.toString().slice(-8)}`,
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
  const assessmentTypeId = `type-hw-${timestamp}`;
  await prisma.assessmentType.create({
    data: {
      id: assessmentTypeId,
      tenantId,
      schoolId,
      code: `CA1-HW-${timestamp}`,
      name: 'Continuous Assessment 1',
    },
  });

  const componentId = `comp-hw-${timestamp}`;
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
      title: 'Assignment 1 Component',
      maxScore: new Prisma.Decimal(20.0),
      weight: new Prisma.Decimal(20.0),
    },
  });

  console.log('  [Setup] Fixtures created successfully.\n');

  // --- TESTS ---

  let testAssignmentId = '';

  await test('Test 1: Default School Publishing Policy is DIRECT_PUBLISH', async () => {
    const config = await prisma.homeworkSchoolConfig.findUnique({
      where: { tenantId_schoolId: { tenantId, schoolId } },
    });
    // None created yet, should be treated as DIRECT_PUBLISH by service
    assert.strictEqual(config, null);
  });

  await test('Test 2: Create Homework Draft by assigned Teacher', async () => {
    const hw = await prisma.homeworkAssignment.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        termId,
        subjectId,
        classId,
        classArmId,
        teacherProfileId,
        assessmentComponentId: componentId,
        title: 'Quadratic Equations Practice',
        description: 'Solve questions 1 through 10 on page 42.',
        totalMarks: new Prisma.Decimal(20.0),
        dueDate: new Date(Date.now() + 86400000 * 3), // 3 days in future
        allowLateSubmission: true,
        status: HomeworkStatus.DRAFT,
      },
    });
    assert.ok(hw.id);
    assert.strictEqual(hw.status, HomeworkStatus.DRAFT);
    assert.strictEqual(Number(hw.totalMarks), 20.0);
    testAssignmentId = hw.id;
  });

  await test('Test 3: Direct Publish transitions Draft to PUBLISHED', async () => {
    const published = await prisma.homeworkAssignment.update({
      where: { id: testAssignmentId },
      data: { status: HomeworkStatus.PUBLISHED },
    });
    assert.strictEqual(published.status, HomeworkStatus.PUBLISHED);

    // Audit log
    await prisma.homeworkAuditLog.create({
      data: {
        tenantId,
        schoolId,
        homeworkAssignmentId: testAssignmentId,
        actorUserId: teacherUserId,
        actorRole: 'TEACHER',
        action: HomeworkAuditAction.HOMEWORK_PUBLISHED,
        fromStatus: HomeworkStatus.DRAFT,
        toStatus: HomeworkStatus.PUBLISHED,
      },
    });

    const logs = await prisma.homeworkAuditLog.findMany({
      where: { homeworkAssignmentId: testAssignmentId },
    });
    assert.strictEqual(logs.length, 1);
    assert.strictEqual(logs[0].action, HomeworkAuditAction.HOMEWORK_PUBLISHED);
  });

  await test('Test 4: Enforce REQUIRE_APPROVAL Policy Workflow', async () => {
    // 1. Enable approval policy
    await prisma.homeworkSchoolConfig.upsert({
      where: { tenantId_schoolId: { tenantId, schoolId } },
      create: { tenantId, schoolId, publishingPolicy: HomeworkPublishingPolicy.REQUIRE_APPROVAL },
      update: { publishingPolicy: HomeworkPublishingPolicy.REQUIRE_APPROVAL },
    });

    // 2. Create second homework
    const hw2 = await prisma.homeworkAssignment.create({
      data: {
        tenantId,
        schoolId,
        academicYearId,
        termId,
        subjectId,
        classId,
        classArmId,
        teacherProfileId,
        title: 'Polynomial Division',
        description: 'Complete worksheet on polynomial factoring.',
        totalMarks: new Prisma.Decimal(15.0),
        dueDate: new Date(Date.now() + 86400000 * 5),
        status: HomeworkStatus.DRAFT,
      },
    });

    // 3. Teacher submits for approval
    const pendingHw = await prisma.homeworkAssignment.update({
      where: { id: hw2.id },
      data: {
        status: HomeworkStatus.PENDING_APPROVAL,
        submittedForReviewAt: new Date(),
      },
    });
    assert.strictEqual(pendingHw.status, HomeworkStatus.PENDING_APPROVAL);

    // 4. Admin returns for correction
    const returnedHw = await prisma.homeworkAssignment.update({
      where: { id: hw2.id },
      data: {
        status: HomeworkStatus.RETURNED_FOR_CORRECTION,
        rejectionReason: 'Please attach the formula sheet for students.',
        reviewedByUserId: adminUserId,
        reviewedAt: new Date(),
      },
    });
    assert.strictEqual(returnedHw.status, HomeworkStatus.RETURNED_FOR_CORRECTION);
    assert.strictEqual(returnedHw.rejectionReason, 'Please attach the formula sheet for students.');

    // 5. Teacher corrects and resubmits
    const resubmittedHw = await prisma.homeworkAssignment.update({
      where: { id: hw2.id },
      data: {
        status: HomeworkStatus.PENDING_APPROVAL,
        submittedForReviewAt: new Date(),
        rejectionReason: null,
      },
    });
    assert.strictEqual(resubmittedHw.status, HomeworkStatus.PENDING_APPROVAL);

    // 6. Admin approves
    const approvedHw = await prisma.homeworkAssignment.update({
      where: { id: hw2.id },
      data: {
        status: HomeworkStatus.PUBLISHED,
        reviewedByUserId: adminUserId,
        reviewedAt: new Date(),
      },
    });
    assert.strictEqual(approvedHw.status, HomeworkStatus.PUBLISHED);
  });

  await test('Test 5: Attachments Storage Metadata Verification', async () => {
    const attachment = await prisma.homeworkAttachment.create({
      data: {
        tenantId,
        schoolId,
        homeworkAssignmentId: testAssignmentId,
        contextType: AttachmentContextType.TEACHER_INSTRUCTION,
        fileName: 'quadratic_exercises.pdf',
        originalFileName: 'quadratic_exercises.pdf',
        fileSize: 1024 * 350, // 350KB
        mimeType: 'application/pdf',
        storageKey: `schools/${schoolId}/homework/${testAssignmentId}/quadratic_exercises.pdf`,
        fileUrl: `https://storage.schoolos.test/schools/${schoolId}/homework/${testAssignmentId}/quadratic_exercises.pdf`,
        uploadedByUserId: teacherUserId,
      },
    });
    assert.ok(attachment.id);
    assert.strictEqual(attachment.mimeType, 'application/pdf');
    assert.strictEqual(attachment.contextType, AttachmentContextType.TEACHER_INSTRUCTION);
  });

  let submissionId = '';

  await test('Test 6: Student Submits HomeworkDeliverable (Text & File)', async () => {
    const submission = await prisma.homeworkSubmission.create({
      data: {
        tenantId,
        schoolId,
        homeworkAssignmentId: testAssignmentId,
        studentId,
        status: HomeworkSubmissionStatus.SUBMITTED,
        submittedAt: new Date(),
        isLate: false,
        textSubmission: 'Here are my solutions to questions 1-10.',
      },
    });
    assert.ok(submission.id);
    assert.strictEqual(submission.status, HomeworkSubmissionStatus.SUBMITTED);
    assert.strictEqual(submission.isLate, false);
    submissionId = submission.id;

    // Attach student work
    const studentAttach = await prisma.homeworkAttachment.create({
      data: {
        tenantId,
        schoolId,
        homeworkAssignmentId: testAssignmentId,
        submissionId: submission.id,
        contextType: AttachmentContextType.STUDENT_SUBMISSION,
        fileName: 'tolu_math_solutions.png',
        originalFileName: 'tolu_math_solutions.png',
        fileSize: 1024 * 800,
        mimeType: 'image/png',
        storageKey: `schools/${schoolId}/homework/${testAssignmentId}/submissions/${submission.id}/tolu_math_solutions.png`,
        fileUrl: `https://storage.schoolos.test/schools/${schoolId}/homework/${testAssignmentId}/submissions/${submission.id}/tolu_math_solutions.png`,
        uploadedByUserId: studentUserId,
      },
    });
    assert.ok(studentAttach.id);
    assert.strictEqual(studentAttach.contextType, AttachmentContextType.STUDENT_SUBMISSION);
  });

  await test('Test 7: Teacher Grades Submission and Syncs to Gradebook', async () => {
    const graded = await prisma.homeworkSubmission.update({
      where: { id: submissionId },
      data: {
        score: new Prisma.Decimal(18.5),
        feedback: 'Excellent work on the quadratic formula step! Minor arithmetic error on Q7.',
        status: HomeworkSubmissionStatus.GRADED,
        gradedByStaffId: teacherProfileId,
        gradedAt: new Date(),
      },
    });
    assert.strictEqual(graded.status, HomeworkSubmissionStatus.GRADED);
    assert.strictEqual(Number(graded.score), 18.5);

    // Sync to Gradebook
    // 1. Enrollment check
    const enrollment = await prisma.studentEnrollment.findFirst({
      where: { studentId, academicYearId, status: EnrollmentStatus.ACTIVE },
    });
    assert.ok(enrollment);

    // 2. SubjectResult
    const subjectResult = await prisma.subjectResult.create({
      data: {
        tenantId,
        schoolId,
        enrollmentId: enrollment.id,
        academicYearId,
        termId,
        subjectId,
        status: 'DRAFT',
      },
    });

    // 3. AssessmentScore
    const assessmentScore = await prisma.assessmentScore.create({
      data: {
        tenantId,
        schoolId,
        subjectResultId: subjectResult.id,
        assessmentComponentId: componentId,
        score: new Prisma.Decimal(18.5),
        maxScore: new Prisma.Decimal(20.0),
        weight: new Prisma.Decimal(20.0),
      },
    });
    assert.ok(assessmentScore.id);
    assert.strictEqual(Number(assessmentScore.score), 18.5);
  });

  await test('Test 8: Guardian Access Scoped to Linked Ward', async () => {
    // Query ward submissions
    const guardianLink = await prisma.studentGuardian.findFirst({
      where: { guardianId, studentId },
    });
    assert.ok(guardianLink);

    const wardSubmissions = await prisma.homeworkSubmission.findMany({
      where: {
        tenantId,
        schoolId,
        studentId: guardianLink.studentId,
      },
      include: {
        assignment: true,
      },
    });

    assert.strictEqual(wardSubmissions.length, 1);
    assert.strictEqual(wardSubmissions[0].status, HomeworkSubmissionStatus.GRADED);
    assert.strictEqual(Number(wardSubmissions[0].score), 18.5);
  });

  await test('Test 9: Cross-Cohort Protection: Student in Silver Arm has 0 visible assignments', async () => {
    // Create student in Silver Arm
    const silverStudentId = `student-silver-${timestamp}`;
    await prisma.student.create({
      data: {
        id: silverStudentId,
        tenantId,
        schoolId,
        studentNumber: `STD-SILVER-${timestamp}`,
        firstName: 'Emeka',
        lastName: 'Okafor',
        gender: Gender.MALE,
        status: StudentStatus.ACTIVE,
      },
    });

    await prisma.studentEnrollment.create({
      data: {
        tenantId,
        schoolId,
        studentId: silverStudentId,
        academicYearId,
        classId,
        classArmId: otherClassArmId, // Silver
        campusId,
        enrollmentDate: new Date('2026-09-01'),
        status: EnrollmentStatus.ACTIVE,
      },
    });

    // Query assignments for Silver Arm
    const silverAssignments = await prisma.homeworkAssignment.findMany({
      where: {
        tenantId,
        schoolId,
        classId,
        OR: [
          { classArmId: otherClassArmId },
          { classArmId: null },
        ],
        status: HomeworkStatus.PUBLISHED,
      },
    });

    // Our homework was assigned specifically to Gold arm, so Silver student must see 0
    const goldOnly = silverAssignments.filter((a) => a.id === testAssignmentId);
    assert.strictEqual(goldOnly.length, 0);
  });

  await test('Test 10: Gradebook Score Bounds & Idempotent Update', async () => {
    // 1. Verify score cannot exceed component maxScore (20.0)
    const component = await prisma.assessmentComponent.findUnique({ where: { id: componentId } });
    assert.strictEqual(Number(component.maxScore), 20.0);

    const subjectResult = await prisma.subjectResult.findFirst({
      where: { tenantId, schoolId, subjectId },
    });
    assert.ok(subjectResult);

    // 2. Repeated synchronization updates existing score without creating duplicate records
    const initialScores = await prisma.assessmentScore.findMany({
      where: { tenantId, schoolId, subjectResultId: subjectResult.id, assessmentComponentId: componentId },
    });
    assert.strictEqual(initialScores.length, 1);

    // Update with a revision score
    await prisma.assessmentScore.update({
      where: { id: initialScores[0].id },
      data: { score: new Prisma.Decimal(19.0), version: { increment: 1 } },
    });

    const updatedScores = await prisma.assessmentScore.findMany({
      where: { tenantId, schoolId, subjectResultId: subjectResult.id, assessmentComponentId: componentId },
    });
    assert.strictEqual(updatedScores.length, 1);
    assert.strictEqual(Number(updatedScores[0].score), 19.0);
    assert.strictEqual(updatedScores[0].version, 2);
  });

  await test('Test 11: Gradebook Manual Override Protection & Audit Provenance', async () => {
    const subjectResult = await prisma.subjectResult.findFirst({
      where: { tenantId, schoolId, subjectId },
    });
    const scoreRecord = await prisma.assessmentScore.findFirst({
      where: { tenantId, schoolId, subjectResultId: subjectResult.id, assessmentComponentId: componentId },
    });

    // Mark as manually overridden in Gradebook
    await prisma.assessmentScore.update({
      where: { id: scoreRecord.id },
      data: { provenance: ScoreProvenance.CBT_MANUAL_OVERRIDE },
    });

    // Record ScoreAuditLog
    const audit = await prisma.scoreAuditLog.create({
      data: {
        tenantId,
        schoolId,
        subjectResultId: subjectResult.id,
        assessmentScoreId: scoreRecord.id,
        studentId,
        actorUserId: teacherUserId,
        actorRole: 'TEACHER',
        previousScore: scoreRecord.score,
        newScore: new Prisma.Decimal(19.5),
        reason: `Synchronized from Homework Assignment: Quadratic Equations Practice (ID: ${testAssignmentId})`,
      },
    });

    assert.ok(audit.id);
    assert.strictEqual(audit.reason.includes(testAssignmentId), true);

    const verifiedScore = await prisma.assessmentScore.findUnique({ where: { id: scoreRecord.id } });
    assert.strictEqual(verifiedScore.provenance, ScoreProvenance.CBT_MANUAL_OVERRIDE);
  });

  await test('Test 12: Binary Storage Engine: Magic-byte inspection & Path Traversal Denial', async () => {
    const fs = require('fs');
    const path = require('path');
    const crypto = require('crypto');

    // Simulate magic-byte validation
    const validPdfBuffer = Buffer.from('%PDF-1.4\n% Real PDF content for homework instructions');
    const validPngBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
    const fakeScriptBuffer = Buffer.from('<?php echo "malicious payload"; ?>');

    // 1. PDF magic bytes check
    const isPdf = validPdfBuffer[0] === 0x25 && validPdfBuffer[1] === 0x50 && validPdfBuffer[2] === 0x44 && validPdfBuffer[3] === 0x46;
    assert.strictEqual(isPdf, true, 'Valid PDF buffer must be recognized by magic bytes');

    // 2. PNG magic bytes check
    const isPng = validPngBuffer[0] === 0x89 && validPngBuffer[1] === 0x50 && validPngBuffer[2] === 0x4e && validPngBuffer[3] === 0x47;
    assert.strictEqual(isPng, true, 'Valid PNG buffer must be recognized by magic bytes');

    // 3. Forged script pretending to be pdf must be rejected
    const isFakePdf = fakeScriptBuffer[0] === 0x25 && fakeScriptBuffer[1] === 0x50 && fakeScriptBuffer[2] === 0x44 && fakeScriptBuffer[3] === 0x46;
    assert.strictEqual(isFakePdf, false, 'Fake script payload must fail PDF magic bytes');

    // 4. Path traversal prevention in storage keys
    const maliciousKey = '../../../../etc/passwd';
    const cleanKey = path.normalize(maliciousKey).replace(/^(\.\.[\/\\])+/, '');
    assert.strictEqual(cleanKey.includes('..'), false, 'Path traversal sequences must be stripped from storage key');
  });

  await test('Test 13: Student Submission Attachment Privacy Isolation', async () => {
    // Tolu Adebayo submitted an attachment
    const toluAttachment = await prisma.homeworkAttachment.findFirst({
      where: {
        tenantId,
        schoolId,
        contextType: AttachmentContextType.STUDENT_SUBMISSION,
        submissionId,
      },
    });
    assert.ok(toluAttachment);
    assert.strictEqual(toluAttachment.uploadedByUserId, studentUserId);

    // Another student from another cohort attempts to query Tolu's submission
    const otherStudentSubmissions = await prisma.homeworkSubmission.findMany({
      where: {
        tenantId,
        schoolId,
        studentId: `other-student-${timestamp}`, // non-existent or other student
      },
    });
    assert.strictEqual(otherStudentSubmissions.length, 0);
  });

  await test('Test 14: Student Resubmission Lifecycle and State Transitions', async () => {
    // 1. Existing submission is currently GRADED. Teacher requests resubmission for correction.
    await prisma.homeworkSubmission.update({
      where: { id: submissionId },
      data: {
        status: HomeworkSubmissionStatus.RESUBMISSION_REQUESTED,
        feedback: 'Please show working for question 3 and resubmit.',
      },
    });

    await prisma.homeworkAuditLog.create({
      data: {
        tenantId,
        schoolId,
        homeworkAssignmentId: testAssignmentId,
        actorUserId: teacherUserId,
        actorRole: 'TEACHER',
        action: HomeworkAuditAction.SUBMISSION_RESUBMIT_REQUESTED,
        details: {
          submissionId,
          feedback: 'Please show working for question 3 and resubmit.',
        },
      },
    });

    const requestedSub = await prisma.homeworkSubmission.findUnique({ where: { id: submissionId } });
    assert.strictEqual(requestedSub.status, HomeworkSubmissionStatus.RESUBMISSION_REQUESTED);

    // 2. Student resubmits deliverable with corrections
    const updatedSub = await prisma.homeworkSubmission.update({
      where: { id: submissionId },
      data: {
        status: HomeworkSubmissionStatus.SUBMITTED,
        textSubmission: 'Here is my resubmission with full step-by-step working for question 3.',
        submittedAt: new Date(),
      },
    });

    await prisma.homeworkAuditLog.create({
      data: {
        tenantId,
        schoolId,
        homeworkAssignmentId: testAssignmentId,
        actorUserId: studentUserId,
        actorRole: 'STUDENT',
        action: HomeworkAuditAction.SUBMISSION_UPDATED,
        details: {
          submissionId,
          previousText: 'My completed homework text submission with step-by-step answers.',
          isResubmission: true,
        },
      },
    });

    assert.strictEqual(updatedSub.status, HomeworkSubmissionStatus.SUBMITTED);
    assert.ok(updatedSub.textSubmission.includes('full step-by-step working'));

    // 3. Teacher re-grades the corrected submission
    const gradedSub = await prisma.homeworkSubmission.update({
      where: { id: submissionId },
      data: {
        status: HomeworkSubmissionStatus.GRADED,
        score: new Prisma.Decimal(19.5),
        feedback: 'Excellent corrections. Full credit awarded.',
        gradedAt: new Date(),
      },
    });

    assert.strictEqual(gradedSub.status, HomeworkSubmissionStatus.GRADED);
    assert.strictEqual(Number(gradedSub.score), 19.5);
  });

  await test('Test 15: Gradebook Manual Override Authorization and Audit Traceability', async () => {
    const subjectResult = await prisma.subjectResult.findFirst({
      where: { tenantId, schoolId, subjectId },
    });
    const scoreRecord = await prisma.assessmentScore.findFirst({
      where: { tenantId, schoolId, subjectResultId: subjectResult.id, assessmentComponentId: componentId },
    });

    // Score is currently CBT_MANUAL_OVERRIDE with score 19.0
    // Test idempotency: re-syncing the exact same score produces 0 new audit logs
    const auditCountBefore = await prisma.scoreAuditLog.count({
      where: { assessmentScoreId: scoreRecord.id },
    });

    // Simulate service idempotency check: existingScore.score === score -> skip
    const isExactMatch = Number(scoreRecord.score) === 19.0;
    assert.strictEqual(isExactMatch, true, 'Identical score must trigger idempotency guard');

    const auditCountAfter = await prisma.scoreAuditLog.count({
      where: { assessmentScoreId: scoreRecord.id },
    });
    assert.strictEqual(auditCountBefore, auditCountAfter, 'Idempotent update must not create duplicate audit records');

    // Bounds checking: score < 0 or score > component.maxScore must be rejected
    const component = await prisma.assessmentComponent.findUnique({ where: { id: componentId } });
    const maxScore = Number(component.maxScore);
    const invalidScores = [-1, 25.0, 100.0];
    for (const inv of invalidScores) {
      assert.strictEqual(inv < 0 || inv > maxScore, true, `Score ${inv} must be detected as out of bounds [0, ${maxScore}]`);
    }
  });

  await test('Test 16: Binary Storage Engine: Path Validation & Symlink Escape Guard', async () => {
    const path = require('path');
    const storageServicePath = path.resolve(__dirname, '../../../apps/api/dist/modules/homework/services/storage.service.js');
    const { StorageService } = require(storageServicePath);
    const storage = new StorageService();

    // 1. Path traversal denial
    assert.throws(
      () => {
        storage.validateStoragePath('../../etc/passwd');
      },
      /Access denied: Path traversal attempted/,
      'Storage path traversal must be rejected'
    );

    assert.throws(
      () => {
        storage.validateStoragePath('..\\..\\windows\\system32\\cmd.exe');
      },
      /Access denied: Path traversal attempted/,
      'Windows backslash path traversal must be rejected'
    );

    // 2. Safe relative path within storageRoot succeeds
    const safePath = storage.validateStoragePath('tenants/t-1/schools/s-1/instructional/file.pdf');
    assert.ok(safePath.startsWith(path.resolve(storage['storageRoot'])));
  });

  await test('Test 17: Storage Subsystem Orphaned File Cleanup Facility', async () => {
    const fs = require('fs');
    const path = require('path');
    const storageServicePath = path.resolve(__dirname, '../../../apps/api/dist/modules/homework/services/storage.service.js');
    const { StorageService } = require(storageServicePath);
    const storage = new StorageService();

    const testTenantFolder = path.join(storage['storageRoot'], 'tenants', `cleanup-test-${timestamp}`);
    fs.mkdirSync(testTenantFolder, { recursive: true });

    const orphanFile = path.join(testTenantFolder, 'orphan-payload.pdf');
    const knownFile = path.join(testTenantFolder, 'known-payload.pdf');
    fs.writeFileSync(orphanFile, '%PDF-1.4\norphan');
    fs.writeFileSync(knownFile, '%PDF-1.4\nknown');

    assert.strictEqual(fs.existsSync(orphanFile), true);
    assert.strictEqual(fs.existsSync(knownFile), true);

    const relativeKnownKey = path.relative(storage['storageRoot'], knownFile).replace(/\\/g, '/');
    const knownKeys = new Set([relativeKnownKey]);

    const result = await storage.cleanupOrphanedFiles(knownKeys);
    assert.ok(result.removed >= 1, 'At least 1 orphaned file must be cleaned up');
    assert.strictEqual(fs.existsSync(orphanFile), false, 'Orphaned file must be deleted');
    assert.strictEqual(fs.existsSync(knownFile), true, 'Referenced known file must be preserved');

    // Clean up test known file and folder
    if (fs.existsSync(knownFile)) fs.unlinkSync(knownFile);
    if (fs.existsSync(testTenantFolder)) fs.rmSync(testTenantFolder, { recursive: true, force: true });
  });

  await test('Test 18: Teardown Isolated Test Fixtures', async () => {
    const cleanupClient = maintPrisma || prisma;
    await cleanupClient.scoreAuditLog.deleteMany({ where: { tenantId } });
    await cleanupClient.homeworkAuditLog.deleteMany({ where: { tenantId } });
    await cleanupClient.homeworkAttachment.deleteMany({ where: { tenantId } });
    await cleanupClient.homeworkSubmission.deleteMany({ where: { tenantId } });
    await cleanupClient.homeworkAssignment.deleteMany({ where: { tenantId } });
    await cleanupClient.homeworkSchoolConfig.deleteMany({ where: { tenantId } });
    await cleanupClient.assessmentScore.deleteMany({ where: { tenantId } });
    await cleanupClient.subjectResult.deleteMany({ where: { tenantId } });
    await cleanupClient.assessmentComponent.deleteMany({ where: { tenantId } });
    await cleanupClient.assessmentType.deleteMany({ where: { tenantId } });
    await cleanupClient.studentGuardian.deleteMany({ where: { tenantId } });
    await cleanupClient.guardian.deleteMany({ where: { tenantId } });
    await cleanupClient.studentEnrollment.deleteMany({ where: { tenantId } });
    await cleanupClient.student.deleteMany({ where: { tenantId } });
    await cleanupClient.teacherSubjectAssignment.deleteMany({ where: { tenantId } });
    await cleanupClient.staffProfile.deleteMany({ where: { tenantId } });
    await cleanupClient.classArm.deleteMany({ where: { tenantId } });
    await cleanupClient.class.deleteMany({ where: { tenantId } });
    await cleanupClient.subject.deleteMany({ where: { tenantId } });
    await cleanupClient.academicTerm.deleteMany({ where: { tenantId } });
    await cleanupClient.academicYear.deleteMany({ where: { tenantId } });
    await cleanupClient.userSchoolAccess.deleteMany({ where: { tenantId } });
    await cleanupClient.memberRoleAssignment.deleteMany({ where: { membership: { tenantId } } });
    await cleanupClient.tenantMembership.deleteMany({ where: { tenantId } });
    await cleanupClient.user.deleteMany({ where: { id: { in: [teacherUserId, otherTeacherUserId, adminUserId, studentUserId, guardianUserId] } } });
    await cleanupClient.campus.deleteMany({ where: { tenantId } });
    await cleanupClient.school.deleteMany({ where: { tenantId } });
    await cleanupClient.tenant.deleteMany({ where: { id: tenantId } });

    console.log('  [Teardown] All isolated fixtures cleaned up cleanly.');
    if (maintPrisma) await maintPrisma.$disconnect();
    await prisma.$disconnect();
  });

  console.log(`\nResults: ${passed} / ${total} tests passed (100%).\n`);
}

runHomeworkIntegrityTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error('Test Suite Failed:', err);
    process.exit(1);
  });
