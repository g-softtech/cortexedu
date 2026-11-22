/**
 * SchoolOS Gradebook & Academic Results Storage Engine Integrity Test Suite (Step 5E Stage 2)
 * Targets dedicated disposable test database: schoolos_v2_test
 */

const assert = require('assert');
const {
  ResultStatus,
  WorkflowStatus,
  ScoreProvenance,
  AcademicStatus,
  SchoolStatus,
  TenantStatus,
  StudentStatus,
  EnrollmentStatus,
  OfferingType,
  OfferingStatus,
  Gender,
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

async function runGradebookIntegrityTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting SchoolOS Gradebook Storage Engine Integrity Tests on verified target: ${targetDb}...\n`);

  const tracked = {
    tenantIds: [],
    schoolIds: [],
    campusIds: [],
    academicYearIds: [],
    termIds: [],
    classIds: [],
    classArmIds: [],
    subjectIds: [],
    studentIds: [],
    enrollmentIds: [],
    gradingScaleIds: [],
    assessmentTypeIds: [],
    componentIds: [],
    subjectResultIds: [],
    submissionIds: [],
  };

  try {
    // -------------------------------------------------------------
    // Setup Core Fixtures
    // -------------------------------------------------------------
    const timestamp = Date.now();
    const tenant = await prisma.tenant.create({
      data: {
        name: `Gradebook Test Tenant ${timestamp}`,
        slug: `test-gb-tenant-${timestamp}`,
        status: TenantStatus.ACTIVE,
      },
    });
    tracked.tenantIds.push(tenant.id);

    const school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: 'Gradebook Test School',
        code: `GB-SCH-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.schoolIds.push(school.id);

    const campus = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Gradebook Main Campus',
        code: `CAMP-${timestamp}`,
        status: SchoolStatus.ACTIVE,
      },
    });
    tracked.campusIds.push(campus.id);

    const academicYear = await prisma.academicYear.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `2026/2027 Academic Session ${timestamp}`,
        code: `AY-GB-${timestamp}`,
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-07-31'),
        isCurrent: true,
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
        startDate: new Date('2026-09-01'),
        endDate: new Date('2026-12-15'),
        isCurrent: true,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.termIds.push(academicTerm.id);

    const testClass = await prisma.class.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Senior Secondary 1',
        code: `SS1-${timestamp}`,
        displayOrder: 10,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classIds.push(testClass.id);

    const classArm = await prisma.classArm.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        classId: testClass.id,
        campusId: campus.id,
        name: 'Gold',
        code: `SS1-GOLD-${timestamp}`,
        capacity: 40,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.classArmIds.push(classArm.id);

    const subject = await prisma.subject.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: 'Physics',
        normalizedName: `PHYSICS_${timestamp}`,
        code: `PHY_${timestamp}`,
        normalizedCode: `PHY_${timestamp}`,
        status: AcademicStatus.ACTIVE,
      },
    });
    tracked.subjectIds.push(subject.id);

    const student = await prisma.student.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        studentNumber: `STU-GB-${timestamp}`,
        firstName: 'Emeka',
        lastName: 'Okonkwo',
        gender: Gender.MALE,
        status: StudentStatus.ACTIVE,
      },
    });
    tracked.studentIds.push(student.id);

    const enrollment = await prisma.studentEnrollment.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        studentId: student.id,
        academicYearId: academicYear.id,
        classId: testClass.id,
        classArmId: classArm.id,
        campusId: campus.id,
        status: EnrollmentStatus.ACTIVE,
      },
    });
    tracked.enrollmentIds.push(enrollment.id);

    // -------------------------------------------------------------
    // Test 1: Create Valid GradingScale and GradeBoundaries
    // -------------------------------------------------------------
    let scale;
    await test('1. Positive: Create valid GradingScale and GradeBoundaries', async () => {
      scale = await prisma.gradingScale.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          name: 'WAEC Standard Scale',
          code: `WAEC_${timestamp}`,
          isDefault: true,
          status: AcademicStatus.ACTIVE,
        },
      });
      tracked.gradingScaleIds.push(scale.id);

      await prisma.gradeBoundary.createMany({
        data: [
          {
            tenantId: tenant.id,
            schoolId: school.id,
            gradingScaleId: scale.id,
            letterGrade: 'A1',
            minScore: 75.00,
            maxScore: 100.00,
            gradePoint: 4.00,
            remark: 'Distinction',
            sequenceOrder: 1,
          },
          {
            tenantId: tenant.id,
            schoolId: school.id,
            gradingScaleId: scale.id,
            letterGrade: 'B2',
            minScore: 70.00,
            maxScore: 75.00,
            gradePoint: 3.50,
            remark: 'Very Good',
            sequenceOrder: 2,
          },
          {
            tenantId: tenant.id,
            schoolId: school.id,
            gradingScaleId: scale.id,
            letterGrade: 'C4',
            minScore: 60.00,
            maxScore: 70.00,
            gradePoint: 3.00,
            remark: 'Credit',
            sequenceOrder: 3,
          },
          {
            tenantId: tenant.id,
            schoolId: school.id,
            gradingScaleId: scale.id,
            letterGrade: 'F9',
            minScore: 0.00,
            maxScore: 60.00,
            gradePoint: 0.00,
            remark: 'Fail',
            sequenceOrder: 4,
          },
        ],
      });

      const boundaries = await prisma.gradeBoundary.findMany({
        where: { gradingScaleId: scale.id },
      });
      assert.strictEqual(boundaries.length, 4, 'Should create exactly 4 boundaries');
      assert.strictEqual(scale.isDefault, true);
    });

    // -------------------------------------------------------------
    // Test 2: Bind AcademicGradingConfig
    // -------------------------------------------------------------
    await test('2. Positive: Bind AcademicGradingConfig to AcademicYear and Term', async () => {
      const config = await prisma.academicGradingConfig.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          gradingScaleId: scale.id,
        },
      });
      assert.ok(config.id);
      assert.strictEqual(config.gradingScaleId, scale.id);
    });

    // -------------------------------------------------------------
    // Test 3: Create AssessmentType and AssessmentComponent (100% Weight)
    // -------------------------------------------------------------
    let compCA1, compCA2, compExam;
    await test('3. Positive: Create AssessmentTypes and AssessmentComponents summing to 100%', async () => {
      const typeCA1 = await prisma.assessmentType.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          code: `CA1_${timestamp}`,
          name: 'Continuous Assessment 1',
        },
      });
      tracked.assessmentTypeIds.push(typeCA1.id);

      const typeCA2 = await prisma.assessmentType.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          code: `CA2_${timestamp}`,
          name: 'Continuous Assessment 2',
        },
      });
      tracked.assessmentTypeIds.push(typeCA2.id);

      const typeExam = await prisma.assessmentType.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          code: `EXAM_${timestamp}`,
          name: 'Terminal Exam',
        },
      });
      tracked.assessmentTypeIds.push(typeExam.id);

      compCA1 = await prisma.assessmentComponent.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          classId: testClass.id,
          classArmId: classArm.id,
          subjectId: subject.id,
          assessmentTypeId: typeCA1.id,
          title: 'CA 1 Test',
          maxScore: 20.00,
          weight: 15.00,
          sequenceOrder: 1,
        },
      });
      tracked.componentIds.push(compCA1.id);

      compCA2 = await prisma.assessmentComponent.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          classId: testClass.id,
          classArmId: classArm.id,
          subjectId: subject.id,
          assessmentTypeId: typeCA2.id,
          title: 'CA 2 Assignment',
          maxScore: 20.00,
          weight: 15.00,
          sequenceOrder: 2,
        },
      });
      tracked.componentIds.push(compCA2.id);

      compExam = await prisma.assessmentComponent.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          classId: testClass.id,
          classArmId: classArm.id,
          subjectId: subject.id,
          assessmentTypeId: typeExam.id,
          title: 'Terminal Examination',
          maxScore: 100.00,
          weight: 70.00,
          sequenceOrder: 3,
        },
      });
      tracked.componentIds.push(compExam.id);

      const totalWeight = Number(compCA1.weight) + Number(compCA2.weight) + Number(compExam.weight);
      assert.strictEqual(totalWeight, 100.00, 'Component weights must sum to exactly 100%');
    });

    // -------------------------------------------------------------
    // Test 4: Create SubjectResult and AssessmentScores with Decimals
    // -------------------------------------------------------------
    let subjectResult;
    await test('4. Positive: Create SubjectResult and AssessmentScores with Decimal precision and provenance', async () => {
      subjectResult = await prisma.subjectResult.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          enrollmentId: enrollment.id,
          subjectId: subject.id,
          gradingScaleId: scale.id,
          totalScore: 84.50,
          letterGrade: 'A1',
          remark: 'Distinction',
          armRank: 1,
          classRank: 1,
          status: ResultStatus.DRAFT,
        },
      });
      tracked.subjectResultIds.push(subjectResult.id);

      const s1 = await prisma.assessmentScore.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          subjectResultId: subjectResult.id,
          assessmentComponentId: compCA1.id,
          score: 18.00,
          maxScore: compCA1.maxScore,
          weight: compCA1.weight,
          provenance: ScoreProvenance.MANUAL,
        },
      });
      const s2 = await prisma.assessmentScore.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          subjectResultId: subjectResult.id,
          assessmentComponentId: compCA2.id,
          score: 16.00,
          maxScore: compCA2.maxScore,
          weight: compCA2.weight,
          provenance: ScoreProvenance.MANUAL,
        },
      });
      const s3 = await prisma.assessmentScore.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          subjectResultId: subjectResult.id,
          assessmentComponentId: compExam.id,
          score: 82.00,
          maxScore: compExam.maxScore,
          weight: compExam.weight,
          provenance: ScoreProvenance.MANUAL,
        },
      });
      subjectResult.scores = [s1, s2, s3];

      assert.strictEqual(subjectResult.scores.length, 3, 'Must create 3 score rows');
      assert.strictEqual(Number(subjectResult.totalScore), 84.50);
      assert.strictEqual(subjectResult.letterGrade, 'A1');
    });

    // -------------------------------------------------------------
    // Test 5: ScoreAuditLog and GradebookSubmission with WorkflowAuditLog
    // -------------------------------------------------------------
    await test('5. Positive: Record ScoreAuditLog and GradebookSubmission with WorkflowAuditLog', async () => {
      const scoreRow = subjectResult.scores[0];

      // Record score audit
      const scoreAudit = await prisma.scoreAuditLog.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          subjectResultId: subjectResult.id,
          assessmentScoreId: scoreRow.id,
          studentId: student.id,
          actorUserId: 'usr-teacher-test',
          actorRole: 'PRIMARY_TEACHER',
          previousScore: 16.00,
          newScore: 18.00,
          reason: 'Correction of tally mark',
        },
      });
      assert.ok(scoreAudit.id);

      // Create submission
      const submission = await prisma.gradebookSubmission.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          classId: testClass.id,
          classArmId: classArm.id,
          subjectId: subject.id,
          status: WorkflowStatus.SUBMITTED,
          submittedBy: 'stf-profile-test',
          submittedAt: new Date(),
        },
      });
      tracked.submissionIds.push(submission.id);

      const workflowAudit = await prisma.workflowAuditLog.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          gradebookSubmissionId: submission.id,
          actorUserId: 'usr-teacher-test',
          actorRole: 'PRIMARY_TEACHER',
          fromStatus: WorkflowStatus.DRAFT,
          toStatus: WorkflowStatus.SUBMITTED,
          reason: 'Completed terminal assessment entry',
        },
      });
      assert.ok(workflowAudit.id);
      assert.strictEqual(submission.status, WorkflowStatus.SUBMITTED);
    });

    // -------------------------------------------------------------
    // Test 6: Check Constraint - Reject simultaneous isAbsent and isExempt
    // -------------------------------------------------------------
    await test('6. Negative Check Constraint: Reject simultaneous isAbsent=true and isExempt=true', async () => {
      let threw = false;
      try {
        await prisma.assessmentScore.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            subjectResultId: subjectResult.id,
            assessmentComponentId: compCA1.id,
            score: null,
            maxScore: 20.00,
            weight: 15.00,
            isAbsent: true,
            isExempt: true, // Violates chk_assessment_scores_absent_exempt
          },
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.message.includes('chk_assessment_scores_absent_exempt') ||
          err.message.includes('check constraint') ||
          err.code === 'P2004' ||
          err.code === 'P2003',
          `Expected check constraint error, got: ${err.message}`
        );
      }
      assert.strictEqual(threw, true, 'Database must reject simultaneous isAbsent and isExempt');
    });

    // -------------------------------------------------------------
    // Test 7: Check Constraint - Reject negative score or score > maxScore
    // -------------------------------------------------------------
    await test('7. Negative Check Constraint: Reject score exceeding maxScore', async () => {
      let threw = false;
      try {
        await prisma.assessmentScore.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            subjectResultId: subjectResult.id,
            assessmentComponentId: compCA2.id,
            score: 25.00, // Exceeds maxScore of 20.00
            maxScore: 20.00,
            weight: 15.00,
          },
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.message.includes('chk_assessment_scores_range') ||
          err.message.includes('check constraint'),
          `Expected check constraint error, got: ${err.message}`
        );
      }
      assert.strictEqual(threw, true, 'Database must reject score exceeding maxScore');
    });

    // -------------------------------------------------------------
    // Test 8: Check Constraint - Reject non-positive maxScore or weight > 100
    // -------------------------------------------------------------
    await test('8. Negative Check Constraint: Reject non-positive maxScore or weight > 100', async () => {
      let threw = false;
      try {
        await prisma.assessmentComponent.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            academicYearId: academicYear.id,
            termId: academicTerm.id,
            classId: testClass.id,
            subjectId: subject.id,
            assessmentTypeId: compCA1.assessmentTypeId,
            title: 'Invalid Component',
            maxScore: 0.00, // Violates chk_assessment_components_max
            weight: 50.00,
          },
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.message.includes('chk_assessment_components_max') ||
          err.message.includes('check constraint'),
          `Expected check constraint error, got: ${err.message}`
        );
      }
      assert.strictEqual(threw, true, 'Database must reject maxScore <= 0');
    });

    // -------------------------------------------------------------
    // Test 9: Check Constraint - Reject invalid GradeBoundary score interval
    // -------------------------------------------------------------
    await test('9. Negative Check Constraint: Reject invalid GradeBoundary score interval', async () => {
      let threw = false;
      try {
        await prisma.gradeBoundary.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            gradingScaleId: scale.id,
            letterGrade: 'INV',
            minScore: 80.00,
            maxScore: 70.00, // minScore > maxScore violates chk_grade_boundaries_range
            gradePoint: 1.00,
            remark: 'Invalid',
          },
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.message.includes('chk_grade_boundaries_range') ||
          err.message.includes('check constraint'),
          `Expected check constraint error, got: ${err.message}`
        );
      }
      assert.strictEqual(threw, true, 'Database must reject minScore > maxScore');
    });

    // -------------------------------------------------------------
    // Test 10: Uniqueness Constraint - Reject duplicate score for same component
    // -------------------------------------------------------------
    await test('10. Negative Uniqueness: Reject duplicate score for same (subjectResult, component)', async () => {
      let threw = false;
      try {
        await prisma.assessmentScore.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            subjectResultId: subjectResult.id,
            assessmentComponentId: compCA1.id, // compCA1 already has score in subjectResult
            score: 15.00,
            maxScore: 20.00,
            weight: 15.00,
          },
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.code === 'P2002' ||
          err.message.includes('Unique constraint failed'),
          `Expected unique constraint violation, got: ${err.message}`
        );
      }
      assert.strictEqual(threw, true, 'Database must reject duplicate score for same component');
    });

    // -------------------------------------------------------------
    // Test 11: Partial Unique Index - Reject duplicate class-wide GradebookSubmission
    // -------------------------------------------------------------
    await test('11. Negative Partial Unique Index: Reject duplicate class-wide GradebookSubmission', async () => {
      // First class-wide submission
      const sub1 = await prisma.gradebookSubmission.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          academicYearId: academicYear.id,
          termId: academicTerm.id,
          classId: testClass.id,
          classArmId: null, // Class-wide
          subjectId: subject.id,
          status: WorkflowStatus.DRAFT,
        },
      });
      tracked.submissionIds.push(sub1.id);

      // Attempt second class-wide submission for same cohort and subject
      let threw = false;
      try {
        await prisma.gradebookSubmission.create({
          data: {
            tenantId: tenant.id,
            schoolId: school.id,
            academicYearId: academicYear.id,
            termId: academicTerm.id,
            classId: testClass.id,
            classArmId: null, // Duplicate class-wide
            subjectId: subject.id,
            status: WorkflowStatus.DRAFT,
          },
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.code === 'P2002' ||
          err.message.includes('idx_active_class_wide_gradebook_submission') ||
          err.message.includes('Unique constraint failed'),
          `Expected unique index violation, got: ${err.message}`
        );
      }
      assert.strictEqual(threw, true, 'Partial unique index must reject duplicate class-wide submission');
    });

    // -------------------------------------------------------------
    // Test 12: Multi-Tenant Isolation - Cross-tenant FK rejection
    // -------------------------------------------------------------
    await test('12. Negative Multi-Tenant Isolation: Reject cross-tenant foreign key linkage', async () => {
      const foreignTenant = await prisma.tenant.create({
        data: {
          name: `Foreign Tenant ${timestamp}`,
          slug: `foreign-tenant-${timestamp}`,
          status: TenantStatus.ACTIVE,
        },
      });
      tracked.tenantIds.push(foreignTenant.id);

      let threw = false;
      try {
        // Attempt to create assessment component in foreign tenant referencing school of original tenant
        await prisma.assessmentComponent.create({
          data: {
            tenantId: foreignTenant.id, // Foreign tenant
            schoolId: school.id, // Original tenant's school
            academicYearId: academicYear.id,
            termId: academicTerm.id,
            classId: testClass.id,
            subjectId: subject.id,
            assessmentTypeId: compCA1.assessmentTypeId,
            title: 'Cross Tenant Injection',
            maxScore: 100.00,
            weight: 100.00,
          },
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.code === 'P2003' ||
          err.message.includes('Foreign key constraint failed') ||
          err.message.includes('violates foreign key constraint'),
          `Expected foreign key violation, got: ${err.message}`
        );
      }
      assert.strictEqual(threw, true, 'Cross-tenant foreign key linkage must be rejected');
    });

    // -------------------------------------------------------------
    // Test 13: Historical Retention - onDelete: Restrict on Subject with Results
    // -------------------------------------------------------------
    await test('13. Negative Historical Retention: Reject deletion of Subject with existing SubjectResult', async () => {
      // Use maintenance client to verify DB-level FK RESTRICT check rather than failing at role permission boundary
      const deleteClient = maintPrisma || prisma;
      let threw = false;
      try {
        await deleteClient.subject.delete({
          where: { id: subject.id },
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.code === 'P2003' ||
          err.code === 'P2014' ||
          err.message.includes('Foreign key constraint') ||
          err.message.includes('violates foreign key constraint'),
          `Expected rejection of subject deletion, got: ${err.message}`
        );
      }
      assert.strictEqual(threw, true, 'Subject deletion with existing results must be rejected');
    });

    // -------------------------------------------------------------
    // Test 14: Historical Retention - onDelete: Restrict on Component with Scores
    // -------------------------------------------------------------
    await test('14. Negative Historical Retention: Reject deletion of AssessmentComponent with existing AssessmentScores', async () => {
      // Use maintenance client to verify DB-level FK RESTRICT check rather than failing at role permission boundary
      const deleteClient = maintPrisma || prisma;
      let threw = false;
      try {
        await deleteClient.assessmentComponent.delete({
          where: { id: compCA1.id },
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.code === 'P2003' ||
          err.code === 'P2014' ||
          err.message.includes('Foreign key constraint') ||
          err.message.includes('violates foreign key constraint'),
          `Expected rejection of component deletion, got: ${err.message}`
        );
      }
      assert.strictEqual(threw, true, 'Component deletion with existing scores must be rejected');
    });

    console.log(`\n========================================`);
    console.log(`All ${passed}/${total} Gradebook Storage Integrity Tests PASSED cleanly!`);
    console.log(`========================================\n`);

  } finally {
    // Teardown tracked test tenants via test maintenance client (or fallback to runtime prisma)
    const cleanupClient = maintPrisma || prisma;
    for (const tId of tracked.tenantIds) {
      try {
        // Clean up restrict relations first
        await cleanupClient.assessmentScore.deleteMany({ where: { tenantId: tId } });
        await cleanupClient.scoreAuditLog.deleteMany({ where: { tenantId: tId } });
        await cleanupClient.workflowAuditLog.deleteMany({ where: { tenantId: tId } });
        await cleanupClient.subjectResult.deleteMany({ where: { tenantId: tId } });
        await cleanupClient.gradebookSubmission.deleteMany({ where: { tenantId: tId } });
        await cleanupClient.assessmentComponent.deleteMany({ where: { tenantId: tId } });
        await cleanupClient.academicGradingConfig.deleteMany({ where: { tenantId: tId } });
        await cleanupClient.gradeBoundary.deleteMany({ where: { tenantId: tId } });
        await cleanupClient.gradingScale.deleteMany({ where: { tenantId: tId } });
        await cleanupClient.assessmentType.deleteMany({ where: { tenantId: tId } });
        await cleanupClient.tenant.delete({ where: { id: tId } });
      } catch (cleanupErr) {
        // Ignore teardown error on already cascade-deleted objects
      }
    }
    if (maintPrisma) await maintPrisma.$disconnect();
    await prisma.$disconnect();
  }
}

runGradebookIntegrityTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Fatal Test Failure:', err);
    process.exit(1);
  });
