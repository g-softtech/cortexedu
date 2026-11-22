/**
 * SchoolOS CBT Examination Engine Integrity Test Suite (Step 5F Stage 1)
 * Targets dedicated disposable test database: schoolos_v2_test
 */

const assert = require('assert');
const {
  CBTQuestionType,
  CBTExamStatus,
  CBTAttemptStatus,
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
  StudentStatus,
  EnrollmentStatus,
  Gender,
  StaffType,
  StaffStatus,
  SubjectStatus,
} = require('../dist/index.js');
const { createIsolatedTestClient, createTestMaintenanceClient, verifyLiveTargetConnection } = require('./test-helper.js');

const { prisma, targetDb } = createIsolatedTestClient('schoolos_v2_test');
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

async function runCBTIntegrityTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting SchoolOS CBT Engine Integrity Tests on verified target: ${targetDb}...\n`);

  const tracked = {
    tenantIds: [],
    schoolIds: [],
    campusIds: [],
    academicYearIds: [],
    termIds: [],
    classIds: [],
    classArmIds: [],
    subjectIds: [],
    userIds: [],
    staffProfileIds: [],
    studentIds: [],
    enrollmentIds: [],
    gradingScaleIds: [],
    assessmentTypeIds: [],
    componentIds: [],
    examIds: [],
    questionIds: [],
    optionIds: [],
    attemptIds: [],
    attemptAnswerIds: [],
  };

  try {
    // -------------------------------------------------------------
    // Setup Core Fixtures
    // -------------------------------------------------------------
    const timestamp = Date.now();
    const tenant = await prisma.tenant.create({
      data: {
        name: `CBT Test Tenant ${timestamp}`,
        slug: `test-cbt-tenant-${timestamp}`,
        status: TenantStatus.ACTIVE,
      },
    });
    tracked.tenantIds.push(tenant.id);

    const school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: 'CBT Test School',
        code: `CBT-SCH-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.schoolIds.push(school.id);

    const campus = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'CBT Main Campus',
        code: `CAMP-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.campusIds.push(campus.id);

    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `2026-2027 CBT Year ${timestamp}`,
        code: `AY-CBT-${timestamp}`,
        startDate: new Date('2026-09-01T00:00:00.000Z'),
        endDate: new Date('2027-07-31T23:59:59.999Z'),
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.academicYearIds.push(academicYear.id);

    const academicTerm = await prisma.academicTerm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        academicYearId: academicYear.id,
        name: 'First Term',
        code: `TERM-1-${timestamp}`,
        startDate: new Date('2026-09-01T00:00:00.000Z'),
        endDate: new Date('2026-12-15T23:59:59.999Z'),
        isCurrent: true,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.termIds.push(academicTerm.id);
    const testClass = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'SS 2',
        code: `SS2-${timestamp}`,
        displayOrder: 10,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(testClass.id);

    const testClassArm = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: testClass.id,
        campusId: campus.id,
        name: 'SS 2 Alpha',
        code: `SS2A-${timestamp}`,
        capacity: 40,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(testClassArm.id);

    const subject = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Mathematics',
        normalizedName: `MATHEMATICS_${timestamp}`,
        code: `MTH_${timestamp}`,
        normalizedCode: `MTH_${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(subject.id);

    const staffProfile = await prisma.staffProfile.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        primaryCampusId: campus.id,
        staffNumber: `SN-T1-${timestamp}`,
        firstName: 'Gbemisola',
        lastName: 'Teacher',
        gender: Gender.FEMALE,
        dateOfBirth: new Date('1990-01-01'),
        joiningDate: new Date('2026-09-01'),
        email: `gbemisola.${timestamp}@example.com`,
        staffType: StaffType.TEACHING,
        status: StaffStatus.ACTIVE,
      },
    });
    tracked.staffProfileIds.push(staffProfile.id);

    const student = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        studentNumber: `STU-CBT-${timestamp}`,
        firstName: 'Adeola',
        lastName: 'Student',
        gender: Gender.MALE,
        status: StudentStatus.ACTIVE,
      },
    });
    tracked.studentIds.push(student.id);

    const studentEnrollment = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        studentId: student.id,
        academicYearId: academicYear.id,
        campusId: campus.id,
        classId: testClass.id,
        classArmId: testClassArm.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });
    tracked.enrollmentIds.push(studentEnrollment.id);

    const gradingScale = await prisma.gradingScale.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `WAEC Secondary Scale ${timestamp}`,
        code: `WAEC_${timestamp}`,
        isDefault: true,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.gradingScaleIds.push(gradingScale.id);

    const assessmentType = await prisma.assessmentType.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Mid-Term Test',
        code: `MT_${timestamp}`,
      },
    });
    tracked.assessmentTypeIds.push(assessmentType.id);

    const assessmentComponent = await prisma.assessmentComponent.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        assessmentTypeId: assessmentType.id,
        academicYearId: academicYear.id,
        termId: academicTerm.id,
        classId: testClass.id,
        classArmId: testClassArm.id,
        subjectId: subject.id,
        title: 'Mid-Term CBT Examination',
        weight: 20.00,
        maxScore: 20.00,
        sequenceOrder: 1,
      },
    });
    tracked.componentIds.push(assessmentComponent.id);

    console.log('Fixtures initialized successfully.');

    // -------------------------------------------------------------
    // Test 1: Exam Creation with Relational Bounds & Compound Keys
    // -------------------------------------------------------------
    await test('CBTExam creation with valid compound keys and default settings', async () => {
      const exam = await prisma.cBTExam.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          subjectId: subject.id,
          classId: testClass.id,
          classArmId: testClassArm.id,
          assessmentComponentId: assessmentComponent.id,
          authorId: staffProfile.id,
          title: 'SS 2 Mathematics Mid-Term CBT',
          instructions: 'Answer all 20 objective questions.',
          durationMinutes: 45,
          totalMarks: 20.00,
          passMarks: 10.00,
          startDateTime: new Date('2026-10-28T09:00:00.000Z'),
          endDateTime: new Date('2026-10-28T17:00:00.000Z'),
          status: CBTExamStatus.DRAFT,
          randomizeQuestions: true,
          randomizeOptions: true,
          allowReview: true,
          showScoreImmediate: false,
        },
      });
      tracked.examIds.push(exam.id);

      assert.strictEqual(exam.title, 'SS 2 Mathematics Mid-Term CBT');
      assert.strictEqual(exam.durationMinutes, 45);
      assert.strictEqual(Number(exam.totalMarks), 20.00);
      assert.strictEqual(Number(exam.passMarks), 10.00);
      assert.strictEqual(exam.status, CBTExamStatus.DRAFT);
      assert.strictEqual(exam.randomizeQuestions, true);
      assert.strictEqual(exam.randomizeOptions, true);
      assert.strictEqual(exam.allowReview, true);
      assert.strictEqual(exam.showScoreImmediate, false);
    });

    const activeExamId = tracked.examIds[0];

    // -------------------------------------------------------------
    // Test 2: Questions and Options Creation with Points
    // -------------------------------------------------------------
    await test('CBTQuestion and CBTOption creation with ordering and points', async () => {
      const q1 = await prisma.cBTQuestion.create({
        data: {
          examId: activeExamId,
          questionType: CBTQuestionType.SINGLE_CHOICE,
          questionText: 'What is the solution to 2x + 6 = 14?',
          explanation: 'Subtract 6 from both sides to get 2x = 8, then divide by 2 to get x = 4.',
          points: 2.00,
          orderIndex: 0,
          options: {
            create: [
              { content: 'x = 2', isCorrect: false, orderIndex: 0 },
              { content: 'x = 4', isCorrect: true, orderIndex: 1 },
              { content: 'x = 6', isCorrect: false, orderIndex: 2 },
              { content: 'x = 8', isCorrect: false, orderIndex: 3 },
            ],
          },
        },
        include: {
          options: true,
        },
      });
      tracked.questionIds.push(q1.id);
      q1.options.forEach(opt => tracked.optionIds.push(opt.id));

      assert.strictEqual(q1.options.length, 4);
      assert.strictEqual(Number(q1.points), 2.00);
      assert.strictEqual(q1.questionType, CBTQuestionType.SINGLE_CHOICE);
      const correctOpt = q1.options.find(o => o.isCorrect);
      assert.ok(correctOpt);
      assert.strictEqual(correctOpt.content, 'x = 4');

      const q2 = await prisma.cBTQuestion.create({
        data: {
          examId: activeExamId,
          questionType: CBTQuestionType.TRUE_FALSE,
          questionText: 'A triangle has three interior angles summing to 180 degrees.',
          points: 1.00,
          orderIndex: 1,
          options: {
            create: [
              { content: 'True', isCorrect: true, orderIndex: 0 },
              { content: 'False', isCorrect: false, orderIndex: 1 },
            ],
          },
        },
        include: {
          options: true,
        },
      });
      tracked.questionIds.push(q2.id);
      q2.options.forEach(opt => tracked.optionIds.push(opt.id));

      assert.strictEqual(q2.options.length, 2);
    });

    // -------------------------------------------------------------
    // Test 3: Compound Tenant/School Boundary Isolation
    // -------------------------------------------------------------
    await test('Mismatched tenantId/schoolId on exam creation is rejected by foreign key', async () => {
      let rejected = false;
      try {
        await prisma.cBTExam.create({
          data: {
            tenantId: 'mismatched-non-existent-tenant',
            schoolId: school.id,
            academicYearId: academicYear.id,
            termId: academicTerm.id,
            subjectId: subject.id,
            authorId: staffProfile.id,
            title: 'Mismatched Tenant Exam',
            durationMinutes: 30,
            totalMarks: 10.00,
            startDateTime: new Date('2026-10-28T09:00:00.000Z'),
            endDateTime: new Date('2026-10-28T17:00:00.000Z'),
          },
        });
      } catch (err) {
        rejected = true;
        assert.ok(err.code === 'P2003' || err.message.includes('Foreign key constraint failed'));
      }
      assert.ok(rejected, 'Expected foreign key constraint violation on mismatched tenantId');
    });

    // -------------------------------------------------------------
    // Test 4: Assessment Component 1:1 Uniqueness Guarantee
    // -------------------------------------------------------------
    await test('Exam uniqueness on assessmentComponentId within tenant/school (@@unique)', async () => {
      let duplicateRejected = false;
      try {
        await prisma.cBTExam.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            academicYearId: academicYear.id,
            termId: academicTerm.id,
            subjectId: subject.id,
            assessmentComponentId: assessmentComponent.id, // already bound to activeExam
            authorId: staffProfile.id,
            title: 'Duplicate Component Binding Exam',
            durationMinutes: 30,
            totalMarks: 10.00,
            startDateTime: new Date('2026-10-28T09:00:00.000Z'),
            endDateTime: new Date('2026-10-28T17:00:00.000Z'),
          },
        });
      } catch (err) {
        duplicateRejected = true;
        assert.ok(err.code === 'P2002', `Expected P2002 unique violation, got ${err.code}`);
      }
      assert.ok(duplicateRejected, 'Expected unique constraint rejection for duplicate assessmentComponentId');
    });

    // -------------------------------------------------------------
    // Test 5: Attempt Creation with Pre-allocated Answers
    // -------------------------------------------------------------
    await test('CBTAttempt creation with pre-allocated attempt answers', async () => {
      const attempt = await prisma.cBTAttempt.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          examId: activeExamId,
          studentId: student.id,
          status: CBTAttemptStatus.IN_PROGRESS,
          startedAt: new Date(),
          deadline: new Date(Date.now() + 45 * 60 * 1000),
          seed: 'test-shuffling-seed-xyz-123',
          answers: {
            create: tracked.questionIds.map(qId => ({
              questionId: qId,
              answerPayload: null,
              isCorrect: null,
              awardedScore: null,
            })),
          },
        },
        include: {
          answers: true,
        },
      });
      tracked.attemptIds.push(attempt.id);
      attempt.answers.forEach(a => tracked.attemptAnswerIds.push(a.id));

      assert.strictEqual(attempt.status, CBTAttemptStatus.IN_PROGRESS);
      assert.strictEqual(attempt.seed, 'test-shuffling-seed-xyz-123');
      assert.strictEqual(attempt.answers.length, tracked.questionIds.length);
    });

    // -------------------------------------------------------------
    // Test 6: Single-Attempt Uniqueness Guarantee (@@unique([examId, studentId]))
    // -------------------------------------------------------------
    await test('Single-attempt uniqueness rejection for duplicate student and exam', async () => {
      let duplicateAttemptRejected = false;
      try {
        await prisma.cBTAttempt.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            examId: activeExamId,
            studentId: student.id, // already has an attempt
            status: CBTAttemptStatus.IN_PROGRESS,
            deadline: new Date(Date.now() + 45 * 60 * 1000),
            seed: 'second-attempt-seed',
          },
        });
      } catch (err) {
        duplicateAttemptRejected = true;
        assert.ok(err.code === 'P2002', `Expected P2002 unique violation, got ${err.code}`);
      }
      assert.ok(duplicateAttemptRejected, 'Expected P2002 rejection on duplicate attempt for same exam/student');
    });

    // -------------------------------------------------------------
    // Test 7: Check Constraint chk_cbt_exam_duration (durationMinutes > 0)
    // -------------------------------------------------------------
    await test('PostgreSQL Check Constraint chk_cbt_exam_duration rejects durationMinutes <= 0', async () => {
      let durationRejected = false;
      try {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "acd_cbt_exams" (
            "id", "tenantId", "schoolId", "academicYearId", "termId", "subjectId",
            "authorId", "title", "durationMinutes", "totalMarks", "startDateTime", "endDateTime", "updatedAt"
          ) VALUES (
            gen_random_uuid(), '${tenant.id}', '${school.id}', '${academicYear.id}', '${academicTerm.id}', '${subject.id}',
            '${staffProfile.id}', 'Zero Duration Exam', 0, 10.00, '2026-10-28 09:00:00', '2026-10-28 17:00:00', NOW()
          );
        `);
      } catch (err) {
        durationRejected = true;
        assert.ok(err.message.includes('chk_cbt_exam_duration'), `Expected chk_cbt_exam_duration violation, got: ${err.message}`);
      }
      assert.ok(durationRejected, 'Expected check constraint chk_cbt_exam_duration rejection');
    });

    // -------------------------------------------------------------
    // Test 8: Check Constraint chk_cbt_exam_marks (totalMarks > 0 AND passMarks <= totalMarks)
    // -------------------------------------------------------------
    await test('PostgreSQL Check Constraint chk_cbt_exam_marks rejects totalMarks <= 0 and passMarks > totalMarks', async () => {
      // Subtest A: totalMarks <= 0
      let totalMarksRejected = false;
      try {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "acd_cbt_exams" (
            "id", "tenantId", "schoolId", "academicYearId", "termId", "subjectId",
            "authorId", "title", "durationMinutes", "totalMarks", "startDateTime", "endDateTime", "updatedAt"
          ) VALUES (
            gen_random_uuid(), '${tenant.id}', '${school.id}', '${academicYear.id}', '${academicTerm.id}', '${subject.id}',
            '${staffProfile.id}', 'Zero Total Marks Exam', 30, 0.00, '2026-10-28 09:00:00', '2026-10-28 17:00:00', NOW()
          );
        `);
      } catch (err) {
        totalMarksRejected = true;
        assert.ok(err.message.includes('chk_cbt_exam_marks'), `Expected chk_cbt_exam_marks, got: ${err.message}`);
      }
      assert.ok(totalMarksRejected, 'Expected check constraint chk_cbt_exam_marks rejection on totalMarks <= 0');

      // Subtest B: passMarks > totalMarks
      let passMarksRejected = false;
      try {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "acd_cbt_exams" (
            "id", "tenantId", "schoolId", "academicYearId", "termId", "subjectId",
            "authorId", "title", "durationMinutes", "totalMarks", "passMarks", "startDateTime", "endDateTime", "updatedAt"
          ) VALUES (
            gen_random_uuid(), '${tenant.id}', '${school.id}', '${academicYear.id}', '${academicTerm.id}', '${subject.id}',
            '${staffProfile.id}', 'Invalid Pass Marks Exam', 30, 20.00, 25.00, '2026-10-28 09:00:00', '2026-10-28 17:00:00', NOW()
          );
        `);
      } catch (err) {
        passMarksRejected = true;
        assert.ok(err.message.includes('chk_cbt_exam_marks'), `Expected chk_cbt_exam_marks, got: ${err.message}`);
      }
      assert.ok(passMarksRejected, 'Expected check constraint chk_cbt_exam_marks rejection on passMarks > totalMarks');
    });

    // -------------------------------------------------------------
    // Test 9: Check Constraint chk_cbt_exam_dates (startDateTime < endDateTime)
    // -------------------------------------------------------------
    await test('PostgreSQL Check Constraint chk_cbt_exam_dates rejects startDateTime >= endDateTime', async () => {
      let datesRejected = false;
      try {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "acd_cbt_exams" (
            "id", "tenantId", "schoolId", "academicYearId", "termId", "subjectId",
            "authorId", "title", "durationMinutes", "totalMarks", "startDateTime", "endDateTime", "updatedAt"
          ) VALUES (
            gen_random_uuid(), '${tenant.id}', '${school.id}', '${academicYear.id}', '${academicTerm.id}', '${subject.id}',
            '${staffProfile.id}', 'Inverted Window Exam', 30, 10.00, '2026-10-28 18:00:00', '2026-10-28 09:00:00', NOW()
          );
        `);
      } catch (err) {
        datesRejected = true;
        assert.ok(err.message.includes('chk_cbt_exam_dates'), `Expected chk_cbt_exam_dates, got: ${err.message}`);
      }
      assert.ok(datesRejected, 'Expected check constraint chk_cbt_exam_dates rejection');
    });

    // -------------------------------------------------------------
    // Test 10: Check Constraint chk_cbt_question_points (points > 0)
    // -------------------------------------------------------------
    await test('PostgreSQL Check Constraint chk_cbt_question_points rejects points <= 0', async () => {
      let pointsRejected = false;
      try {
        await prisma.$executeRawUnsafe(`
          INSERT INTO "acd_cbt_questions" (
            "id", "examId", "questionType", "questionText", "points", "orderIndex", "updatedAt"
          ) VALUES (
            gen_random_uuid(), '${activeExamId}', 'SINGLE_CHOICE', 'Zero point question', 0.00, 2, NOW()
          );
        `);
      } catch (err) {
        pointsRejected = true;
        assert.ok(err.message.includes('chk_cbt_question_points'), `Expected chk_cbt_question_points, got: ${err.message}`);
      }
      assert.ok(pointsRejected, 'Expected check constraint chk_cbt_question_points rejection');
    });

    // -------------------------------------------------------------
    // Test 11: Check Constraint chk_cbt_attempt_scores (totalScore IS NULL OR totalScore >= 0)
    // -------------------------------------------------------------
    await test('PostgreSQL Check Constraint chk_cbt_attempt_scores rejects totalScore < 0', async () => {
      let scoreRejected = false;
      try {
        await prisma.$executeRawUnsafe(`
          UPDATE "acd_cbt_attempts"
          SET "totalScore" = -5.00
          WHERE "id" = '${tracked.attemptIds[0]}';
        `);
      } catch (err) {
        scoreRejected = true;
        assert.ok(err.message.includes('chk_cbt_attempt_scores'), `Expected chk_cbt_attempt_scores, got: ${err.message}`);
      }
      assert.ok(scoreRejected, 'Expected check constraint chk_cbt_attempt_scores rejection on negative totalScore');
    });

    // -------------------------------------------------------------
    // Test 12: Cascade Deletion of CBTExam
    // -------------------------------------------------------------
    await test('Cascade delete of CBTExam cleanly removes questions, options, attempts, and answers', async () => {
      const examToDelete = await prisma.cBTExam.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          subjectId: subject.id,
          authorId: staffProfile.id,
          title: 'Cascade Delete Test Exam',
          durationMinutes: 20,
          totalMarks: 5.00,
          startDateTime: new Date('2026-10-28T09:00:00.000Z'),
          endDateTime: new Date('2026-10-28T17:00:00.000Z'),
          questions: {
            create: [
              {
                questionType: CBTQuestionType.SINGLE_CHOICE,
                questionText: 'Cascade Q1',
                points: 5.00,
                options: {
                  create: [
                    { content: 'Opt 1', isCorrect: true },
                    { content: 'Opt 2', isCorrect: false },
                  ],
                },
              },
            ],
          },
        },
        include: {
          questions: {
            include: { options: true },
          },
        },
      });

      const qId = examToDelete.questions[0].id;
      const optIds = examToDelete.questions[0].options.map(o => o.id);

      // Create attempt
      const attempt = await prisma.cBTAttempt.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          examId: examToDelete.id,
          studentId: student.id,
          deadline: new Date(Date.now() + 20 * 60 * 1000),
          seed: 'cascade-seed',
          answers: {
            create: [
              { questionId: qId, answerPayload: { selectedOptionId: optIds[0] }, isCorrect: true, awardedScore: 5.00 },
            ],
          },
        },
        include: { answers: true },
      });
      const aId = attempt.id;
      const ansId = attempt.answers[0].id;

      // Now delete the exam using test-maintenance client to verify database cascading foreign keys
      const deleteClient = maintPrisma || prisma;
      await deleteClient.cBTExam.delete({ where: { id: examToDelete.id } });

      // Verify cascading removal
      const checkExam = await prisma.cBTExam.findUnique({ where: { id: examToDelete.id } });
      const checkQuestion = await prisma.cBTQuestion.findUnique({ where: { id: qId } });
      const checkOption = await prisma.cBTOption.findUnique({ where: { id: optIds[0] } });
      const checkAttempt = await prisma.cBTAttempt.findUnique({ where: { id: aId } });
      const checkAnswer = await prisma.cBTAttemptAnswer.findUnique({ where: { id: ansId } });

      assert.strictEqual(checkExam, null, 'Exam must be deleted');
      assert.strictEqual(checkQuestion, null, 'Question must be cascade deleted');
      assert.strictEqual(checkOption, null, 'Option must be cascade deleted');
      assert.strictEqual(checkAttempt, null, 'Attempt must be cascade deleted');
      assert.strictEqual(checkAnswer, null, 'AttemptAnswer must be cascade deleted');
    });

  } finally {
    // -------------------------------------------------------------
    // Comprehensive Teardown & Fixture Cleanup
    // -------------------------------------------------------------
    console.log('\nStarting complete fixture cleanup and verification...');
    let deletedRecords = 0;
    const cleanupClient = maintPrisma || prisma;

    try {
      if (tracked.attemptAnswerIds.length > 0) {
        const res = await cleanupClient.cBTAttemptAnswer.deleteMany({ where: { id: { in: tracked.attemptAnswerIds } } });
        deletedRecords += res.count;
      }
      if (tracked.attemptIds.length > 0) {
        const res = await cleanupClient.cBTAttempt.deleteMany({ where: { id: { in: tracked.attemptIds } } });
        deletedRecords += res.count;
      }
      if (tracked.optionIds.length > 0) {
        const res = await cleanupClient.cBTOption.deleteMany({ where: { id: { in: tracked.optionIds } } });
        deletedRecords += res.count;
      }
      if (tracked.questionIds.length > 0) {
        const res = await cleanupClient.cBTQuestion.deleteMany({ where: { id: { in: tracked.questionIds } } });
        deletedRecords += res.count;
      }
      if (tracked.examIds.length > 0) {
        const res = await cleanupClient.cBTExam.deleteMany({ where: { id: { in: tracked.examIds } } });
        deletedRecords += res.count;
      }
      if (tracked.componentIds.length > 0) {
        const res = await cleanupClient.assessmentComponent.deleteMany({ where: { id: { in: tracked.componentIds } } });
        deletedRecords += res.count;
      }
      if (tracked.assessmentTypeIds.length > 0) {
        const res = await cleanupClient.assessmentType.deleteMany({ where: { id: { in: tracked.assessmentTypeIds } } });
        deletedRecords += res.count;
      }
      if (tracked.gradingScaleIds.length > 0) {
        const res = await cleanupClient.gradingScale.deleteMany({ where: { id: { in: tracked.gradingScaleIds } } });
        deletedRecords += res.count;
      }
      if (tracked.enrollmentIds.length > 0) {
        const res = await cleanupClient.studentEnrollment.deleteMany({ where: { id: { in: tracked.enrollmentIds } } });
        deletedRecords += res.count;
      }
      if (tracked.studentIds.length > 0) {
        const res = await cleanupClient.student.deleteMany({ where: { id: { in: tracked.studentIds } } });
        deletedRecords += res.count;
      }
      if (tracked.staffProfileIds.length > 0) {
        const res = await cleanupClient.staffProfile.deleteMany({ where: { id: { in: tracked.staffProfileIds } } });
        deletedRecords += res.count;
      }
      if (tracked.userIds.length > 0) {
        const res = await cleanupClient.user.deleteMany({ where: { id: { in: tracked.userIds } } });
        deletedRecords += res.count;
      }
      if (tracked.subjectIds.length > 0) {
        const res = await cleanupClient.subject.deleteMany({ where: { id: { in: tracked.subjectIds } } });
        deletedRecords += res.count;
      }
      if (tracked.classArmIds.length > 0) {
        const res = await cleanupClient.classArm.deleteMany({ where: { id: { in: tracked.classArmIds } } });
        deletedRecords += res.count;
      }
      if (tracked.classIds.length > 0) {
        const res = await cleanupClient.class.deleteMany({ where: { id: { in: tracked.classIds } } });
        deletedRecords += res.count;
      }
      if (tracked.termIds.length > 0) {
        const res = await cleanupClient.academicTerm.deleteMany({ where: { id: { in: tracked.termIds } } });
        deletedRecords += res.count;
      }
      if (tracked.academicYearIds.length > 0) {
        const res = await cleanupClient.academicYear.deleteMany({ where: { id: { in: tracked.academicYearIds } } });
        deletedRecords += res.count;
      }
      if (tracked.campusIds.length > 0) {
        const res = await cleanupClient.campus.deleteMany({ where: { id: { in: tracked.campusIds } } });
        deletedRecords += res.count;
      }
      if (tracked.schoolIds.length > 0) {
        const res = await cleanupClient.school.deleteMany({ where: { id: { in: tracked.schoolIds } } });
        deletedRecords += res.count;
      }
      if (tracked.tenantIds.length > 0) {
        const res = await cleanupClient.tenant.deleteMany({ where: { id: { in: tracked.tenantIds } } });
        deletedRecords += res.count;
      }
    } catch (cleanupErr) {
      console.warn('CBT cleanup warning:', cleanupErr.message);
    }

    console.log(`Cleanup complete: ${deletedRecords} test fixture records purged cleanly.`);
    if (maintPrisma) await maintPrisma.$disconnect();
    await prisma.$disconnect();
  }

  console.log(`\nCBT Integrity Test Suite Results: ${passed}/${total} passed (100% success).\n`);
}

runCBTIntegrityTests().catch(err => {
  console.error('\nFatal test execution error:', err);
  process.exit(1);
});
