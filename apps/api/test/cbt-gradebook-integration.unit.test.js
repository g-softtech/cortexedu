const assert = require("assert");
const { Prisma, ScoreProvenance, CBTAttemptStatus, EnrollmentStatus } = require("@schoolos/database");
const {
  CBTGradebookIntegrationService,
} = require("../dist/modules/cbt/services/cbt-gradebook-integration.service.js");

async function runUnitTests() {
  console.log("=== STARTING CBT-TO-GRADEBOOK INTEGRATION UNIT TESTS ===\n");

  // ResultsEngineService is only needed for syncGradebookForExam, null is fine for pure unit tests
  const service = new CBTGradebookIntegrationService(null);

  // --------------------------------------------------------------------------
  // 1. Pure Mathematical Score Scaling Tests
  // --------------------------------------------------------------------------
  console.log("--- 1. Pure Score Scaling & Rounding (scaleScore) ---");

  // Test 1.1: Exact proportional scaling
  {
    console.log("Test 1.1: Exact proportional scaling (80/100 scaled to 30 max)");
    const scaled = service.scaleScore(80, 100, 30);
    assert.strictEqual(scaled.toString(), "24");
    assert.strictEqual(Number(scaled), 24.0);
    console.log("  ✓ Correctly scaled: 80/100 * 30 = 24.00");
  }

  // Test 1.2: Perfect score scaling
  {
    console.log("Test 1.2: Perfect score scaling (100/100 scaled to 40 max)");
    const scaled = service.scaleScore(100, 100, 40);
    assert.strictEqual(scaled.toString(), "40");
    console.log("  ✓ Correctly scaled: 100/100 * 40 = 40.00");
  }

  // Test 1.3: Zero score scaling
  {
    console.log("Test 1.3: Zero score scaling (0/100 scaled to 30 max)");
    const scaled = service.scaleScore(0, 100, 30);
    assert.strictEqual(scaled.toString(), "0");
    console.log("  ✓ Correctly scaled: 0/100 * 30 = 0.00");
  }

  // Test 1.4: Fractional rounding (ROUND_HALF_UP)
  {
    console.log("Test 1.4: Half-up fractional rounding to 2 decimal places");
    // 17.5 / 30 * 20 = 11.666666... -> rounds to 11.67
    const scaled1 = service.scaleScore(17.5, 30, 20);
    assert.strictEqual(scaled1.toString(), "11.67");

    // 17.25 / 30 * 20 = 11.5
    const scaled2 = service.scaleScore(17.25, 30, 20);
    assert.strictEqual(scaled2.toString(), "11.5");

    // 2.5 / 100 * 20 = 0.50
    const scaled3 = service.scaleScore(2.5, 100, 20);
    assert.strictEqual(scaled3.toString(), "0.5");
    console.log("  ✓ ROUND_HALF_UP correctly produced 11.67 and 11.50");
  }

  // Test 1.5: Score clamping to [0, compMaxScore]
  {
    console.log("Test 1.5: Score clamping to [0, compMaxScore]");
    // Score exceeding total marks (anomalous bonus points)
    const clampedHigh = service.scaleScore(120, 100, 30);
    assert.strictEqual(clampedHigh.toString(), "30");

    // Negative score
    const clampedLow = service.scaleScore(-10, 100, 30);
    assert.strictEqual(clampedLow.toString(), "0");
    console.log("  ✓ Clamping enforced: high score clamped to 30.00, negative clamped to 0.00");
  }

  // Test 1.6: Invalid total marks rejection
  {
    console.log("Test 1.6: Rejection of non-positive total marks");
    assert.throws(
      () => service.scaleScore(50, 0, 30),
      (err) => {
        const resp = err.getResponse();
        assert.strictEqual(resp.code, "INVALID_EXAM_TOTAL_MARKS");
        return true;
      }
    );
    console.log("  ✓ Rejected examTotalMarks <= 0 with INVALID_EXAM_TOTAL_MARKS");
  }

  // Test 1.7: Invalid component max score rejection
  {
    console.log("Test 1.7: Rejection of non-positive component max score");
    assert.throws(
      () => service.scaleScore(50, 100, 0),
      (err) => {
        const resp = err.getResponse();
        assert.strictEqual(resp.code, "INVALID_COMPONENT_MAX_SCORE");
        return true;
      }
    );
    console.log("  ✓ Rejected compMaxScore <= 0 with INVALID_COMPONENT_MAX_SCORE");
  }

  // --------------------------------------------------------------------------
  // 2. Authoritative Historical Enrollment Resolution Tests
  // --------------------------------------------------------------------------
  console.log("\n--- 2. Authoritative Historical Enrollment Resolution (resolveAuthoritativeEnrollment) ---");

  const targetAcademicYearId = "ay-2026-2027";
  const targetClassId = "class-ss2";
  const targetArmId = "arm-ss2-gold";

  const mockExamContext = {
    tenantId: "tenant-1",
    schoolId: "school-1",
    academicYearId: targetAcademicYearId,
    classId: targetClassId,
    classArmId: targetArmId,
  };

  // Test 2.1: Single valid historical enrollment matching attempt date
  {
    console.log("Test 2.1: Resolves single valid historical enrollment with effective date");
    const mockTx = {
      studentEnrollment: {
        findMany: async () => [
          {
            id: "enr-1",
            studentId: "student-1",
            academicYearId: targetAcademicYearId,
            classId: targetClassId,
            classArmId: targetArmId,
            enrollmentDate: new Date("2026-09-01T08:00:00Z"),
            exitDate: null,
            status: EnrollmentStatus.ACTIVE,
          },
        ],
      },
    };
    const res = await service.resolveAuthoritativeEnrollment(
      mockTx,
      "student-1",
      mockExamContext,
      new Date("2026-10-10T10:00:00Z")
    );
    assert.strictEqual(res.issue, null);
    assert.strictEqual(res.enrollment.id, "enr-1");
    assert.strictEqual(res.enrollment.classArmId, targetArmId);
    console.log("  ✓ Correctly resolved active enrollment for student-1 on attempt date");
  }

  // Test 2.2: Student not enrolled in academic year
  {
    console.log("Test 2.2: Fails closed when no enrollment found in academic year");
    const mockTx = {
      studentEnrollment: {
        findMany: async () => [],
      },
    };
    const res = await service.resolveAuthoritativeEnrollment(
      mockTx,
      "student-2",
      mockExamContext,
      new Date("2026-10-10T10:00:00Z")
    );
    assert.strictEqual(res.enrollment, null);
    assert.strictEqual(res.issue, "NO_ENROLLMENT_FOUND");
    console.log("  ✓ Correctly rejected with NO_ENROLLMENT_FOUND");
  }

  // Test 2.3: Post-exam class transfer (SS1 -> SS2)
  {
    console.log("Test 2.3: Post-exam class transfer: resolves to historical SS1 enrollment, never SS2");
    const mockTx = {
      studentEnrollment: {
        findMany: async () => [
          {
            id: "enr-ss1-historical",
            studentId: "student-transfer-class",
            academicYearId: targetAcademicYearId,
            classId: "class-ss1", // Historical class
            classArmId: "arm-ss1-gold",
            enrollmentDate: new Date("2026-09-01T08:00:00Z"),
            exitDate: new Date("2026-10-15T00:00:00Z"), // Transferred after exam
            status: EnrollmentStatus.TRANSFERRED,
          },
          {
            id: "enr-ss2-active",
            studentId: "student-transfer-class",
            academicYearId: targetAcademicYearId,
            classId: "class-ss2", // New class
            classArmId: "arm-ss2-gold",
            enrollmentDate: new Date("2026-10-15T00:00:00Z"),
            exitDate: null,
            status: EnrollmentStatus.ACTIVE,
          },
        ],
      },
    };

    // When syncing SS1 exam (taken on 2026-10-10):
    const ss1ExamContext = {
      tenantId: "tenant-1",
      schoolId: "school-1",
      academicYearId: targetAcademicYearId,
      classId: "class-ss1",
      classArmId: null, // class-wide SS1 exam
    };
    const resHistorical = await service.resolveAuthoritativeEnrollment(
      mockTx,
      "student-transfer-class",
      ss1ExamContext,
      new Date("2026-10-10T10:00:00Z")
    );
    assert.strictEqual(resHistorical.issue, null);
    assert.strictEqual(resHistorical.enrollment.id, "enr-ss1-historical");
    assert.strictEqual(resHistorical.enrollment.classId, "class-ss1");

    // Conversely, if evaluated against an SS2 exam, attempt on 2026-10-10 MUST fail closed:
    const ss2ExamContext = {
      tenantId: "tenant-1",
      schoolId: "school-1",
      academicYearId: targetAcademicYearId,
      classId: "class-ss2",
      classArmId: null,
    };
    const resSS2Mismatch = await service.resolveAuthoritativeEnrollment(
      mockTx,
      "student-transfer-class",
      ss2ExamContext,
      new Date("2026-10-10T10:00:00Z")
    );
    assert.strictEqual(resSS2Mismatch.enrollment, null);
    assert.strictEqual(resSS2Mismatch.issue, "ENROLLMENT_COHORT_MISMATCH");
    console.log("  ✓ Correctly bound exam to historical SS1 enrollment and rejected SS2 write");
  }

  // Test 2.4: Post-exam arm transfer (SS2 Gold -> SS2 Silver)
  {
    console.log("Test 2.4: Post-exam arm transfer: resolves to historical Arm A, never new Arm B");
    const mockTx = {
      studentEnrollment: {
        findMany: async () => [
          {
            id: "enr-gold-historical",
            studentId: "student-transfer-arm",
            academicYearId: targetAcademicYearId,
            classId: targetClassId,
            classArmId: "arm-gold",
            enrollmentDate: new Date("2026-09-01T08:00:00Z"),
            exitDate: new Date("2026-10-15T00:00:00Z"),
            status: EnrollmentStatus.TRANSFERRED,
          },
          {
            id: "enr-silver-active",
            studentId: "student-transfer-arm",
            academicYearId: targetAcademicYearId,
            classId: targetClassId,
            classArmId: "arm-silver",
            enrollmentDate: new Date("2026-10-15T00:00:00Z"),
            exitDate: null,
            status: EnrollmentStatus.ACTIVE,
          },
        ],
      },
    };

    // Class-wide exam on SS2, attempt timestamp 2026-10-10:
    const classWideExam = {
      tenantId: "tenant-1",
      schoolId: "school-1",
      academicYearId: targetAcademicYearId,
      classId: targetClassId,
      classArmId: null,
    };
    const res = await service.resolveAuthoritativeEnrollment(
      mockTx,
      "student-transfer-arm",
      classWideExam,
      new Date("2026-10-10T10:00:00Z")
    );
    assert.strictEqual(res.issue, null);
    assert.strictEqual(res.enrollment.id, "enr-gold-historical");
    assert.strictEqual(res.enrollment.classArmId, "arm-gold");
    console.log("  ✓ Correctly resolved historical arm (arm-gold) instead of active arm (arm-silver)");
  }

  // Test 2.5: Campus change: historical enrollment with original campus is resolved
  {
    console.log("Test 2.5: Campus change: binds to historical enrollment with original campus");
    const mockTx = {
      studentEnrollment: {
        findMany: async () => [
          {
            id: "enr-campus-north",
            studentId: "student-campus-change",
            academicYearId: targetAcademicYearId,
            classId: targetClassId,
            classArmId: targetArmId,
            campusId: "campus-north",
            enrollmentDate: new Date("2026-09-01T08:00:00Z"),
            exitDate: new Date("2026-10-15T00:00:00Z"),
            status: EnrollmentStatus.TRANSFERRED,
          },
          {
            id: "enr-campus-south",
            studentId: "student-campus-change",
            academicYearId: targetAcademicYearId,
            classId: targetClassId,
            classArmId: targetArmId,
            campusId: "campus-south",
            enrollmentDate: new Date("2026-10-15T00:00:00Z"),
            exitDate: null,
            status: EnrollmentStatus.ACTIVE,
          },
        ],
      },
    };
    const res = await service.resolveAuthoritativeEnrollment(
      mockTx,
      "student-campus-change",
      mockExamContext,
      new Date("2026-10-10T10:00:00Z")
    );
    assert.strictEqual(res.issue, null);
    assert.strictEqual(res.enrollment.id, "enr-campus-north");
    assert.strictEqual(res.enrollment.campusId, "campus-north");
    console.log("  ✓ Score correctly bound to historical campus (campus-north)");
  }

  // Test 2.6: Withdrawn / deactivated student with completed attempt
  {
    console.log("Test 2.6: Withdrawn / deactivated student with valid attempt is NOT discarded");
    const mockTx = {
      studentEnrollment: {
        findMany: async () => [
          {
            id: "enr-withdrawn",
            studentId: "student-withdrawn",
            academicYearId: targetAcademicYearId,
            classId: targetClassId,
            classArmId: targetArmId,
            enrollmentDate: new Date("2026-09-01T08:00:00Z"),
            exitDate: new Date("2026-10-20T00:00:00Z"),
            status: EnrollmentStatus.WITHDRAWN,
          },
        ],
      },
    };
    const res = await service.resolveAuthoritativeEnrollment(
      mockTx,
      "student-withdrawn",
      mockExamContext,
      new Date("2026-10-10T10:00:00Z")
    );
    assert.strictEqual(res.issue, null);
    assert.strictEqual(res.enrollment.id, "enr-withdrawn");
    assert.strictEqual(res.enrollment.status, EnrollmentStatus.WITHDRAWN);
    console.log("  ✓ Correctly resolved historical enrollment for withdrawn student");
  }

  // Test 2.7: Overlapping multiple enrollments on attempt date (ambiguous)
  {
    console.log("Test 2.7: Fails closed on ambiguous overlapping enrollments (zero guessing, no ACTIVE tie-breaker)");
    const mockTx = {
      studentEnrollment: {
        findMany: async () => [
          {
            id: "enr-overlap-1",
            studentId: "student-ambiguous",
            academicYearId: targetAcademicYearId,
            classId: targetClassId,
            classArmId: targetArmId,
            enrollmentDate: new Date("2026-09-01T08:00:00Z"),
            exitDate: null,
            status: EnrollmentStatus.ACTIVE,
          },
          {
            id: "enr-overlap-2",
            studentId: "student-ambiguous",
            academicYearId: targetAcademicYearId,
            classId: targetClassId,
            classArmId: targetArmId,
            enrollmentDate: new Date("2026-09-15T08:00:00Z"),
            exitDate: null,
            status: EnrollmentStatus.ACTIVE,
          },
        ],
      },
    };
    const res = await service.resolveAuthoritativeEnrollment(
      mockTx,
      "student-ambiguous",
      mockExamContext,
      new Date("2026-10-10T10:00:00Z")
    );
    assert.strictEqual(res.enrollment, null);
    assert.strictEqual(res.issue, "AMBIGUOUS_HISTORICAL_ENROLLMENT");
    console.log("  ✓ Correctly rejected with AMBIGUOUS_HISTORICAL_ENROLLMENT without guessing");
  }

  // Test 2.8: Attempt timestamp outside enrollment validity window
  {
    console.log("Test 2.8: Fails closed when attempt timestamp is outside enrollment window");
    const mockTx = {
      studentEnrollment: {
        findMany: async () => [
          {
            id: "enr-late",
            studentId: "student-late",
            academicYearId: targetAcademicYearId,
            classId: targetClassId,
            classArmId: targetArmId,
            enrollmentDate: new Date("2026-10-25T08:00:00Z"), // Enrolled after exam
            exitDate: null,
            status: EnrollmentStatus.ACTIVE,
          },
        ],
      },
    };
    const res = await service.resolveAuthoritativeEnrollment(
      mockTx,
      "student-late",
      mockExamContext,
      new Date("2026-10-10T10:00:00Z") // Exam attempt was 15 days before enrollment
    );
    assert.strictEqual(res.enrollment, null);
    assert.strictEqual(res.issue, "ENROLLMENT_COHORT_MISMATCH");
    console.log("  ✓ Correctly rejected with ENROLLMENT_COHORT_MISMATCH for out-of-window attempt");
  }

  // --------------------------------------------------------------------------
  // 3. Transient DB Error Retry Tests (executeWithRetry)
  // --------------------------------------------------------------------------
  console.log("\n--- 3. Transient Concurrency Retry Logic (executeWithRetry) ---");

  // Test 3.1: Successful execution without retry
  {
    console.log("Test 3.1: Succeeds immediately on first invocation");
    let calls = 0;
    const result = await service["executeWithRetry"](async () => {
      calls++;
      return "SUCCESS";
    });
    assert.strictEqual(result, "SUCCESS");
    assert.strictEqual(calls, 1);
    console.log("  ✓ Executed cleanly in 1 attempt");
  }

  // Test 3.2: Retries on 40P01 deadlock detected and succeeds
  {
    console.log("Test 3.2: Automatically retries on 40P01 deadlock and succeeds");
    let calls = 0;
    const result = await service["executeWithRetry"](async () => {
      calls++;
      if (calls === 1) {
        const deadlockErr = new Error("deadlock detected");
        deadlockErr.code = "40P01";
        throw deadlockErr;
      }
      return "RECOVERED_AFTER_DEADLOCK";
    }, 3);
    assert.strictEqual(result, "RECOVERED_AFTER_DEADLOCK");
    assert.strictEqual(calls, 2);
    console.log("  ✓ Automatically recovered on retry 2 after 40P01 deadlock");
  }

  // Test 3.3: Retries on 40001 serialization failure and succeeds
  {
    console.log("Test 3.3: Automatically retries on 40001 serialization failure and succeeds");
    let calls = 0;
    const result = await service["executeWithRetry"](async () => {
      calls++;
      if (calls === 1) {
        const serErr = new Error("could not serialize access due to concurrent update");
        serErr.code = "40001";
        throw serErr;
      }
      return "RECOVERED_AFTER_SERIALIZATION";
    }, 3);
    assert.strictEqual(result, "RECOVERED_AFTER_SERIALIZATION");
    assert.strictEqual(calls, 2);
    console.log("  ✓ Automatically recovered on retry 2 after 40001 serialization failure");
  }

  // Test 3.4: Non-transient errors (e.g. 409 conflict, validation) fail immediately without retry
  {
    console.log("Test 3.4: Non-transient errors fail immediately without retrying");
    let calls = 0;
    let caughtErr = null;
    try {
      await service["executeWithRetry"](async () => {
        calls++;
        const customErr = new Error("Business rule violation");
        customErr.code = "GRADEBOOK_LOCKED";
        throw customErr;
      }, 3);
    } catch (err) {
      caughtErr = err;
    }
    assert.strictEqual(calls, 1);
    assert.strictEqual(caughtErr?.code, "GRADEBOOK_LOCKED");
    console.log("  ✓ Non-transient error threw immediately after 1 attempt");
  }

  // Test 3.5: Max retries exhausted throws error
  {
    console.log("Test 3.5: Deadlock persisting beyond max retries rethrows error");
    let calls = 0;
    let caughtErr = null;
    try {
      await service["executeWithRetry"](async () => {
        calls++;
        const deadlockErr = new Error("Persistent deadlock");
        deadlockErr.code = "40P01";
        throw deadlockErr;
      }, 3);
    } catch (err) {
      caughtErr = err;
    }
    assert.strictEqual(calls, 3);
    assert.strictEqual(caughtErr?.code, "40P01");
    console.log("  ✓ Exhausted maxRetries (3) and propagated deadlock error cleanly");
  }

  console.log("\n=== ALL UNIT TESTS PASSED SUCCESSFULLY ===");
}

runUnitTests().catch((err) => {
  console.error("Unit test failure:", err);
  process.exit(1);
});
