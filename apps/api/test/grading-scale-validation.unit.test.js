const assert = require("assert");
const { GradingScaleValidationService } = require("../dist/modules/gradebook-config/services/grading-scale-validation.service.js");

function runUnitTests() {
  console.log("=== STARTING GRADING SCALE BOUNDARY VALIDATION UNIT TESTS ===\n");

  const service = new GradingScaleValidationService();

  const standardBoundaries = [
    { minScore: 75, maxScore: 100, letterGrade: "A1", gradePoint: 4.0, remark: "Excellent" },
    { minScore: 70, maxScore: 75, letterGrade: "B2", gradePoint: 3.5, remark: "Very Good" },
    { minScore: 65, maxScore: 70, letterGrade: "B3", gradePoint: 3.0, remark: "Good" },
    { minScore: 60, maxScore: 65, letterGrade: "C4", gradePoint: 2.5, remark: "Credit" },
    { minScore: 55, maxScore: 60, letterGrade: "C5", gradePoint: 2.0, remark: "Credit" },
    { minScore: 50, maxScore: 55, letterGrade: "C6", gradePoint: 1.5, remark: "Credit" },
    { minScore: 45, maxScore: 50, letterGrade: "D7", gradePoint: 1.0, remark: "Pass" },
    { minScore: 40, maxScore: 45, letterGrade: "E8", gradePoint: 0.5, remark: "Pass" },
    { minScore: 0, maxScore: 40, letterGrade: "F9", gradePoint: 0.0, remark: "Fail" },
  ];

  // Test 1: Valid complete scale partitions [0, 100]
  console.log("Test 1: Valid complete scale partitions [0, 100] without error");
  const validated = service.validateBoundaries(standardBoundaries);
  assert.strictEqual(validated.length, 9);
  assert.strictEqual(validated[0].letterGrade, "A1");
  assert.strictEqual(validated[0].maxScore, 100);
  assert.strictEqual(validated[8].letterGrade, "F9");
  assert.strictEqual(validated[8].minScore, 0);
  console.log("  ✓ Valid scale accepted with correct sequence and ordering");

  // Test 2: Unsorted input is sorted descending by minScore
  console.log("Test 2: Unsorted boundaries are automatically normalized to descending order");
  const shuffled = [...standardBoundaries].reverse();
  const sortedResult = service.validateBoundaries(shuffled);
  assert.strictEqual(sortedResult[0].letterGrade, "A1");
  assert.strictEqual(sortedResult[8].letterGrade, "F9");
  console.log("  ✓ Boundaries sorted descending by minScore");

  // Test 3: Top gap (highest interval does not reach 100)
  console.log("Test 3: Top gap rejected with BOUNDARY_COVERAGE_TOP_GAP");
  assert.throws(
    () => {
      service.validateBoundaries([
        { minScore: 70, maxScore: 95, letterGrade: "A", gradePoint: 4.0, remark: "Distinction" },
        { minScore: 0, maxScore: 70, letterGrade: "F", gradePoint: 0.0, remark: "Fail" },
      ]);
    },
    (err) => {
      const resp = err.getResponse();
      assert.strictEqual(resp.code, "BOUNDARY_COVERAGE_TOP_GAP");
      return true;
    }
  );
  console.log("  ✓ Correctly rejected top gap (95 < 100)");

  // Test 4: Bottom gap (lowest interval does not reach 0)
  console.log("Test 4: Bottom gap rejected with BOUNDARY_COVERAGE_BOTTOM_GAP");
  assert.throws(
    () => {
      service.validateBoundaries([
        { minScore: 50, maxScore: 100, letterGrade: "A", gradePoint: 4.0, remark: "Pass" },
        { minScore: 10, maxScore: 50, letterGrade: "F", gradePoint: 0.0, remark: "Fail" },
      ]);
    },
    (err) => {
      const resp = err.getResponse();
      assert.strictEqual(resp.code, "BOUNDARY_COVERAGE_BOTTOM_GAP");
      return true;
    }
  );
  console.log("  ✓ Correctly rejected bottom gap (10 > 0)");

  // Test 5: Internal gap detected
  console.log("Test 5: Internal gap rejected with BOUNDARY_GAP_DETECTED");
  assert.throws(
    () => {
      service.validateBoundaries([
        { minScore: 70, maxScore: 100, letterGrade: "A", gradePoint: 4.0, remark: "Pass" },
        { minScore: 0, maxScore: 65, letterGrade: "F", gradePoint: 0.0, remark: "Fail" },
      ]);
    },
    (err) => {
      const resp = err.getResponse();
      assert.strictEqual(resp.code, "BOUNDARY_GAP_DETECTED");
      return true;
    }
  );
  console.log("  ✓ Correctly rejected interval gap between 65 and 70");

  // Test 6: Overlap detected
  console.log("Test 6: Overlap rejected with BOUNDARY_OVERLAP_DETECTED");
  assert.throws(
    () => {
      service.validateBoundaries([
        { minScore: 60, maxScore: 100, letterGrade: "A", gradePoint: 4.0, remark: "Pass" },
        { minScore: 0, maxScore: 65, letterGrade: "F", gradePoint: 0.0, remark: "Fail" },
      ]);
    },
    (err) => {
      const resp = err.getResponse();
      assert.strictEqual(resp.code, "BOUNDARY_OVERLAP_DETECTED");
      return true;
    }
  );
  console.log("  ✓ Correctly rejected interval overlap [60, 65]");

  // Test 7: Reversed bounds (minScore >= maxScore)
  console.log("Test 7: Reversed interval rejected with BOUNDARY_REVERSED_INTERVAL");
  assert.throws(
    () => {
      service.validateBoundaries([
        { minScore: 80, maxScore: 70, letterGrade: "A", gradePoint: 4.0, remark: "Invalid" },
      ]);
    },
    (err) => {
      const resp = err.getResponse();
      assert.strictEqual(resp.code, "BOUNDARY_REVERSED_INTERVAL");
      return true;
    }
  );
  console.log("  ✓ Correctly rejected minScore >= maxScore");

  // Test 8: Duplicate letter grade rejected
  console.log("Test 8: Duplicate letter grade rejected with BOUNDARY_DUPLICATE_LETTER");
  assert.throws(
    () => {
      service.validateBoundaries([
        { minScore: 50, maxScore: 100, letterGrade: "A", gradePoint: 4.0, remark: "First A" },
        { minScore: 0, maxScore: 50, letterGrade: "A", gradePoint: 0.0, remark: "Second A" },
      ]);
    },
    (err) => {
      const resp = err.getResponse();
      assert.strictEqual(resp.code, "BOUNDARY_DUPLICATE_LETTER");
      return true;
    }
  );
  console.log("  ✓ Correctly rejected duplicate letter grade");

  // Test 9: Empty boundaries rejected
  console.log("Test 9: Empty boundary array rejected with BOUNDARY_EMPTY_SET");
  assert.throws(
    () => {
      service.validateBoundaries([]);
    },
    (err) => {
      const resp = err.getResponse();
      assert.strictEqual(resp.code, "BOUNDARY_EMPTY_SET");
      return true;
    }
  );
  console.log("  ✓ Correctly rejected empty boundary array");

  // Test 10: Half-Open Interval Classification
  console.log("\nTest 10: Score Classification according to Half-Open Interval Convention");
  
  // Score 100 -> A1 (top interval is [75, 100] inclusive)
  const score100 = service.classifyScore(validated, 100.0);
  assert.strictEqual(score100.letterGrade, "A1");

  // Score 75 -> A1 (boundary point is inclusive for [75, 100])
  const score75 = service.classifyScore(validated, 75.0);
  assert.strictEqual(score75.letterGrade, "A1");

  // Score 74.99 -> B2 (interval is [70, 75) so 74.99 is B2)
  const score7499 = service.classifyScore(validated, 74.99);
  assert.strictEqual(score7499.letterGrade, "B2");

  // Score 70.00 -> B2 ([70, 75) includes 70.00)
  const score70 = service.classifyScore(validated, 70.0);
  assert.strictEqual(score70.letterGrade, "B2");

  // Score 69.99 -> B3 ([65, 70) includes 69.99)
  const score6999 = service.classifyScore(validated, 69.99);
  assert.strictEqual(score6999.letterGrade, "B3");

  // Score 40.00 -> E8 ([40, 45) includes 40.00)
  const score40 = service.classifyScore(validated, 40.0);
  assert.strictEqual(score40.letterGrade, "E8");

  // Score 39.99 -> F9 ([0, 40) includes 39.99)
  const score3999 = service.classifyScore(validated, 39.99);
  assert.strictEqual(score3999.letterGrade, "F9");

  // Score 0.00 -> F9
  const score0 = service.classifyScore(validated, 0.0);
  assert.strictEqual(score0.letterGrade, "F9");

  console.log("  ✓ Score 100.00 -> A1 (inclusive top)");
  console.log("  ✓ Score 75.00  -> A1 (boundary point inclusive)");
  console.log("  ✓ Score 74.99  -> B2 (half-open upper bound exclusive)");
  console.log("  ✓ Score 70.00  -> B2 (half-open lower bound inclusive)");
  console.log("  ✓ Score 69.99  -> B3");
  console.log("  ✓ Score 40.00  -> E8");
  console.log("  ✓ Score 39.99  -> F9");
  console.log("  ✓ Score 0.00   -> F9");

  // Test 11: Out of range scores
  console.log("Test 11: Out of range scores rejected");
  assert.throws(() => service.classifyScore(validated, -1));
  assert.throws(() => service.classifyScore(validated, 101));
  console.log("  ✓ Scores < 0 and > 100 correctly rejected");

  // Test 12: Decimal Arithmetic Weight Tolerance Matrix
  console.log("\nTest 12: Decimal Arithmetic Weight Tolerance Matrix [99.98, 99.99, 100.00, 100.01, 100.02]");
  const { Prisma } = require('@schoolos/database');
  const target = new Prisma.Decimal("100.00");
  const maxDiff = new Prisma.Decimal("0.01");

  function validateWeightDecimal(weights) {
    let total = new Prisma.Decimal(0);
    for (const w of weights) {
      total = total.plus(new Prisma.Decimal(w.toFixed(2)));
    }
    const diff = total.minus(target).abs();
    return { total: total.toString(), isValid: diff.lte(maxDiff), diff: diff.toString() };
  }

  // 99.98% -> Invalid (diff 0.02)
  const r9998 = validateWeightDecimal([33.32, 33.33, 33.33]);
  assert.strictEqual(r9998.total, "99.98");
  assert.strictEqual(r9998.isValid, false);
  assert.strictEqual(r9998.diff, "0.02");

  // 99.99% -> Valid (diff 0.01)
  const r9999 = validateWeightDecimal([33.33, 33.33, 33.33]);
  assert.strictEqual(r9999.total, "99.99");
  assert.strictEqual(r9999.isValid, true);
  assert.strictEqual(r9999.diff, "0.01");

  // 100.00% -> Valid (diff 0.00)
  const r10000 = validateWeightDecimal([15.00, 15.00, 70.00]);
  assert.strictEqual(r10000.total, "100");
  assert.strictEqual(r10000.isValid, true);
  assert.strictEqual(r10000.diff, "0");

  // 100.01% -> Valid (diff 0.01)
  const r10001 = validateWeightDecimal([33.34, 33.34, 33.33]);
  assert.strictEqual(r10001.total, "100.01");
  assert.strictEqual(r10001.isValid, true);
  assert.strictEqual(r10001.diff, "0.01");

  // 100.02% -> Invalid (diff 0.02)
  const r10002 = validateWeightDecimal([33.34, 33.34, 33.34]);
  assert.strictEqual(r10002.total, "100.02");
  assert.strictEqual(r10002.isValid, false);
  assert.strictEqual(r10002.diff, "0.02");

  console.log("  ✓ 99.98% rejected (diff: 0.02)");
  console.log("  ✓ 99.99% accepted (diff: 0.01)");
  console.log("  ✓ 100.00% accepted (diff: 0.00)");
  console.log("  ✓ 100.01% accepted (diff: 0.01)");
  console.log("  ✓ 100.02% rejected (diff: 0.02)");

  console.log("\nALL 12 GRADING SCALE & DECIMAL TOLERANCE UNIT TESTS PASSED!\n");
}

runUnitTests();
