const assert = require("assert");
const { Prisma } = require("@schoolos/database");
const { ResultsEngineService } = require("../dist/modules/gradebook-config/services/results-engine.service.js");

function runUnitTests() {
  console.log("=== STARTING RESULTS ENGINE CALCULATION UNIT TESTS ===\n");

  const sampleBoundaries = [
    { minScore: new Prisma.Decimal(75), maxScore: new Prisma.Decimal(100), letterGrade: "A1", gradePoint: new Prisma.Decimal(4.0), remark: "Excellent" },
    { minScore: new Prisma.Decimal(70), maxScore: new Prisma.Decimal(75), letterGrade: "B2", gradePoint: new Prisma.Decimal(3.5), remark: "Very Good" },
    { minScore: new Prisma.Decimal(65), maxScore: new Prisma.Decimal(70), letterGrade: "B3", gradePoint: new Prisma.Decimal(3.0), remark: "Good" },
    { minScore: new Prisma.Decimal(60), maxScore: new Prisma.Decimal(65), letterGrade: "C4", gradePoint: new Prisma.Decimal(2.5), remark: "Credit" },
    { minScore: new Prisma.Decimal(55), maxScore: new Prisma.Decimal(60), letterGrade: "C5", gradePoint: new Prisma.Decimal(2.0), remark: "Credit" },
    { minScore: new Prisma.Decimal(50), maxScore: new Prisma.Decimal(55), letterGrade: "C6", gradePoint: new Prisma.Decimal(1.5), remark: "Credit" },
    { minScore: new Prisma.Decimal(45), maxScore: new Prisma.Decimal(50), letterGrade: "D7", gradePoint: new Prisma.Decimal(1.0), remark: "Pass" },
    { minScore: new Prisma.Decimal(40), maxScore: new Prisma.Decimal(45), letterGrade: "E8", gradePoint: new Prisma.Decimal(0.5), remark: "Pass" },
    { minScore: new Prisma.Decimal(0), maxScore: new Prisma.Decimal(40), letterGrade: "F9", gradePoint: new Prisma.Decimal(0.0), remark: "Fail" },
  ];

  const mockRepo = {};
  const engine = new ResultsEngineService(mockRepo);

  let passed = 0;

  // Test 1: Arbitrary components, max marks, and weights
  console.log("Test 1: Arbitrary components, max marks, and weights computed accurately");
  {
    const components = [
      { id: "comp-1", assessmentTypeId: "type-prac", title: "Practical", maxScore: new Prisma.Decimal(50), weight: new Prisma.Decimal(30), classArmId: null },
      { id: "comp-2", assessmentTypeId: "type-test", title: "Mid-Term", maxScore: new Prisma.Decimal(20), weight: new Prisma.Decimal(20), classArmId: null },
      { id: "comp-3", assessmentTypeId: "type-exam", title: "Exam", maxScore: new Prisma.Decimal(80), weight: new Prisma.Decimal(50), classArmId: null },
    ];

    const scores = [
      { assessmentComponentId: "comp-1", score: new Prisma.Decimal(40), maxScore: new Prisma.Decimal(50), weight: new Prisma.Decimal(30), isAbsent: false, isExempt: false },
      { assessmentComponentId: "comp-2", score: new Prisma.Decimal(15), maxScore: new Prisma.Decimal(20), weight: new Prisma.Decimal(20), isAbsent: false, isExempt: false },
      { assessmentComponentId: "comp-3", score: new Prisma.Decimal(60), maxScore: new Prisma.Decimal(80), weight: new Prisma.Decimal(50), isAbsent: false, isExempt: false },
    ];

    const res = engine.computeSubjectTotal({ components, scores, boundaries: sampleBoundaries });

    assert.strictEqual(res.isIncomplete, false);
    assert.strictEqual(res.isAllExempt, false);
    assert.strictEqual(res.totalScore.toString(), "76.5");
    assert.strictEqual(res.letterGrade, "A1");
    assert.strictEqual(res.remark, "Excellent");
    assert.strictEqual(res.breakdown[0].weightedContribution, 24);
    assert.strictEqual(res.breakdown[1].weightedContribution, 15);
    assert.strictEqual(res.breakdown[2].weightedContribution, 37.5);
    console.log("  ✓ (40/50)*30 + (15/20)*20 + (60/80)*50 = 76.50 -> A1 (Excellent)");
    passed++;
  }

  // Test 2: Half-up rounding
  console.log("\nTest 2: Round half-up to 2 decimal places");
  {
    const components = [
      { id: "c1", assessmentTypeId: "t1", title: "Test", maxScore: new Prisma.Decimal(30), weight: new Prisma.Decimal("33.33"), classArmId: null },
      { id: "c2", assessmentTypeId: "t2", title: "Exam", maxScore: new Prisma.Decimal(70), weight: new Prisma.Decimal("66.67"), classArmId: null },
    ];

    const scores = [
      { assessmentComponentId: "c1", score: new Prisma.Decimal(19), maxScore: new Prisma.Decimal(30), weight: new Prisma.Decimal("33.33"), isAbsent: false, isExempt: false },
      { assessmentComponentId: "c2", score: new Prisma.Decimal(49), maxScore: new Prisma.Decimal(70), weight: new Prisma.Decimal("66.67"), isAbsent: false, isExempt: false },
    ];

    const res = engine.computeSubjectTotal({ components, scores, boundaries: sampleBoundaries });

    assert.strictEqual(res.isIncomplete, false);
    assert.strictEqual(res.totalScore.toString(), "67.78");
    assert.strictEqual(res.letterGrade, "B3");
    assert.strictEqual(res.remark, "Good");
    console.log("  ✓ Half-up rounded total: 67.78 -> B3 (Good)");
    passed++;
  }

  // Test 3: Absence contributes 0.00
  console.log("\nTest 3: Absence contributes 0.00 and is treated as evaluated");
  {
    const components = [
      { id: "c1", assessmentTypeId: "t1", title: "CA", maxScore: new Prisma.Decimal(20), weight: new Prisma.Decimal(20), classArmId: null },
      { id: "c2", assessmentTypeId: "t2", title: "Exam", maxScore: new Prisma.Decimal(80), weight: new Prisma.Decimal(80), classArmId: null },
    ];

    const scores = [
      { assessmentComponentId: "c1", score: null, maxScore: new Prisma.Decimal(20), weight: new Prisma.Decimal(20), isAbsent: true, isExempt: false },
      { assessmentComponentId: "c2", score: new Prisma.Decimal(60), maxScore: new Prisma.Decimal(80), weight: new Prisma.Decimal(80), isAbsent: false, isExempt: false },
    ];

    const res = engine.computeSubjectTotal({ components, scores, boundaries: sampleBoundaries });

    assert.strictEqual(res.isIncomplete, false);
    assert.strictEqual(res.totalScore.toString(), "60");
    assert.strictEqual(res.letterGrade, "C4");
    assert.strictEqual(res.remark, "Credit");
    assert.strictEqual(res.breakdown[0].isAbsent, true);
    assert.strictEqual(res.breakdown[0].weightedContribution, 0);
    console.log("  ✓ Absent component yields 0.00 contribution; total = 60.00 -> C4");
    passed++;
  }

  // Test 4: Exemption renormalizes remaining weights
  console.log("\nTest 4: Exemption renormalizes remaining weights to 100%");
  {
    const components = [
      { id: "c1", assessmentTypeId: "t1", title: "Practical", maxScore: new Prisma.Decimal(40), weight: new Prisma.Decimal(20), classArmId: null },
      { id: "c2", assessmentTypeId: "t2", title: "Mid-Term", maxScore: new Prisma.Decimal(20), weight: new Prisma.Decimal(20), classArmId: null },
      { id: "c3", assessmentTypeId: "t3", title: "Exam", maxScore: new Prisma.Decimal(60), weight: new Prisma.Decimal(60), classArmId: null },
    ];

    const scores = [
      { assessmentComponentId: "c1", score: null, maxScore: new Prisma.Decimal(40), weight: new Prisma.Decimal(20), isAbsent: false, isExempt: true },
      { assessmentComponentId: "c2", score: new Prisma.Decimal(16), maxScore: new Prisma.Decimal(20), weight: new Prisma.Decimal(20), isAbsent: false, isExempt: false },
      { assessmentComponentId: "c3", score: new Prisma.Decimal(48), maxScore: new Prisma.Decimal(60), weight: new Prisma.Decimal(60), isAbsent: false, isExempt: false },
    ];

    const res = engine.computeSubjectTotal({ components, scores, boundaries: sampleBoundaries });

    assert.strictEqual(res.isIncomplete, false);
    assert.strictEqual(res.isAllExempt, false);
    assert.strictEqual(res.totalScore.toString(), "80");
    assert.strictEqual(res.letterGrade, "A1");
    assert.strictEqual(res.breakdown[0].isExempt, true);
    assert.strictEqual(res.breakdown[1].effectiveWeight, 25);
    assert.strictEqual(res.breakdown[2].effectiveWeight, 75);
    console.log("  ✓ Exempt practical excluded; 20% & 60% renormalized to 25% & 75%; total = 80.00 -> A1");
    passed++;
  }

  // Test 5: All-Exempt edge case
  console.log("\nTest 5: All-Exempt edge case returns null total and 'EXM' grade");
  {
    const components = [
      { id: "c1", assessmentTypeId: "t1", title: "CA", maxScore: new Prisma.Decimal(30), weight: new Prisma.Decimal(30), classArmId: null },
      { id: "c2", assessmentTypeId: "t2", title: "Exam", maxScore: new Prisma.Decimal(70), weight: new Prisma.Decimal(70), classArmId: null },
    ];

    const scores = [
      { assessmentComponentId: "c1", score: null, maxScore: new Prisma.Decimal(30), weight: new Prisma.Decimal(30), isAbsent: false, isExempt: true },
      { assessmentComponentId: "c2", score: null, maxScore: new Prisma.Decimal(70), weight: new Prisma.Decimal(70), isAbsent: false, isExempt: true },
    ];

    const res = engine.computeSubjectTotal({ components, scores, boundaries: sampleBoundaries });

    assert.strictEqual(res.isIncomplete, false);
    assert.strictEqual(res.isAllExempt, true);
    assert.strictEqual(res.totalScore, null);
    assert.strictEqual(res.letterGrade, "EXM");
    assert.strictEqual(res.remark, "Fully Exempt");
    console.log("  ✓ All components exempt -> totalScore: null, letterGrade: 'EXM', remark: 'Fully Exempt'");
    passed++;
  }

  // Test 6: Unrecorded scores mark student incomplete
  console.log("\nTest 6: Unrecorded scores mark student incomplete");
  {
    const components = [
      { id: "c1", assessmentTypeId: "t1", title: "CA", maxScore: new Prisma.Decimal(40), weight: new Prisma.Decimal(40), classArmId: null },
      { id: "c2", assessmentTypeId: "t2", title: "Exam", maxScore: new Prisma.Decimal(60), weight: new Prisma.Decimal(60), classArmId: null },
    ];

    const scores = [
      { assessmentComponentId: "c1", score: new Prisma.Decimal(35), maxScore: new Prisma.Decimal(40), weight: new Prisma.Decimal(40), isAbsent: false, isExempt: false },
    ];

    const res = engine.computeSubjectTotal({ components, scores, boundaries: sampleBoundaries });

    assert.strictEqual(res.isIncomplete, true);
    assert.strictEqual(res.letterGrade, "INC");
    assert.strictEqual(res.remark, "Incomplete Assessment");
    console.log("  ✓ Missing exam score -> isIncomplete: true, letterGrade: 'INC'");
    passed++;
  }

  // Test 7: Boundary transition precision
  console.log("\nTest 7: Boundary transitions at 74.99 -> B2, 75.00 -> A1, 100.00 -> A1, 0.00 -> F9");
  {
    const comp = [{ id: "c1", assessmentTypeId: "t1", title: "Total", maxScore: new Prisma.Decimal(100), weight: new Prisma.Decimal(100), classArmId: null }];

    let res = engine.computeSubjectTotal({
      components: comp,
      scores: [{ assessmentComponentId: "c1", score: new Prisma.Decimal("74.99"), maxScore: new Prisma.Decimal(100), weight: new Prisma.Decimal(100), isAbsent: false, isExempt: false }],
      boundaries: sampleBoundaries,
    });
    assert.strictEqual(res.totalScore.toString(), "74.99");
    assert.strictEqual(res.letterGrade, "B2");

    res = engine.computeSubjectTotal({
      components: comp,
      scores: [{ assessmentComponentId: "c1", score: new Prisma.Decimal("75.00"), maxScore: new Prisma.Decimal(100), weight: new Prisma.Decimal(100), isAbsent: false, isExempt: false }],
      boundaries: sampleBoundaries,
    });
    assert.strictEqual(res.totalScore.toString(), "75");
    assert.strictEqual(res.letterGrade, "A1");

    res = engine.computeSubjectTotal({
      components: comp,
      scores: [{ assessmentComponentId: "c1", score: new Prisma.Decimal(100), maxScore: new Prisma.Decimal(100), weight: new Prisma.Decimal(100), isAbsent: false, isExempt: false }],
      boundaries: sampleBoundaries,
    });
    assert.strictEqual(res.totalScore.toString(), "100");
    assert.strictEqual(res.letterGrade, "A1");

    res = engine.computeSubjectTotal({
      components: comp,
      scores: [{ assessmentComponentId: "c1", score: new Prisma.Decimal(0), maxScore: new Prisma.Decimal(100), weight: new Prisma.Decimal(100), isAbsent: false, isExempt: false }],
      boundaries: sampleBoundaries,
    });
    assert.strictEqual(res.totalScore.toString(), "0");
    assert.strictEqual(res.letterGrade, "F9");
    console.log("  ✓ Half-open interval boundary transitions strictly verified");
    passed++;
  }

  // Test 8: Absence on component A does NOT mark result complete when component B is missing
  console.log("\nTest 8: Absence on component A does NOT mark result complete when component B is missing");
  {
    const components = [
      { id: "c1", assessmentTypeId: "t1", title: "CA1", maxScore: new Prisma.Decimal(20), weight: new Prisma.Decimal(20), classArmId: null },
      { id: "c2", assessmentTypeId: "t2", title: "CA2", maxScore: new Prisma.Decimal(20), weight: new Prisma.Decimal(20), classArmId: null },
      { id: "c3", assessmentTypeId: "t3", title: "Exam", maxScore: new Prisma.Decimal(60), weight: new Prisma.Decimal(60), classArmId: null },
    ];

    // c1 is Absent (evaluated as 0.00), c2 is scored (15/20), but c3 is completely missing (unentered)
    const scores = [
      { assessmentComponentId: "c1", score: null, maxScore: new Prisma.Decimal(20), weight: new Prisma.Decimal(20), isAbsent: true, isExempt: false },
      { assessmentComponentId: "c2", score: new Prisma.Decimal(15), maxScore: new Prisma.Decimal(20), weight: new Prisma.Decimal(20), isAbsent: false, isExempt: false },
    ];

    const res = engine.computeSubjectTotal({ components, scores, boundaries: sampleBoundaries });

    assert.strictEqual(res.isIncomplete, true, "Result must be marked incomplete because c3 has no score");
    assert.strictEqual(res.letterGrade, "INC", "Letter grade must be INC");
    assert.strictEqual(res.remark, "Incomplete Assessment");
    assert.strictEqual(res.breakdown[0].isAbsent, true);
    assert.strictEqual(res.breakdown[0].weightedContribution, 0);
    assert.strictEqual(res.breakdown[1].weightedContribution, 15);
    console.log("  ✓ Absence on c1 contributes 0.00 but c3 missing keeps result strictly incomplete (INC)");
    passed++;
  }

  // Test 9: Standard competition ranking algorithm verification (1, 2, 2, 4 vs dense 1, 2, 2, 3)
  console.log("\nTest 9: Standard competition ranking algorithm verification (1, 2, 2, 4 vs dense 1, 2, 2, 3)");
  {
    const studentResults = [
      { id: "student-1", totalScore: 92.5, isIncomplete: false },
      { id: "student-2", totalScore: 84.0, isIncomplete: false },
      { id: "student-3", totalScore: 84.0, isIncomplete: false }, // Tie with student-2
      { id: "student-4", totalScore: 71.0, isIncomplete: false },
      { id: "student-5", totalScore: 65.5, isIncomplete: false },
      { id: "student-6", totalScore: null, isIncomplete: true },   // Incomplete - unranked
    ];

    const ranks = engine.computeCompetitionRanks(studentResults);

    assert.strictEqual(ranks.get("student-1"), 1, "Top score receives rank 1");
    assert.strictEqual(ranks.get("student-2"), 2, "Tied score receives rank 2");
    assert.strictEqual(ranks.get("student-3"), 2, "Tied score receives rank 2");
    assert.strictEqual(
      ranks.get("student-4"),
      4,
      "Standard Competition Ranking must skip to rank 4 after 2-way tie at rank 2 (1, 2, 2, 4; NOT dense 1, 2, 2, 3)"
    );
    assert.strictEqual(ranks.get("student-5"), 5, "Fifth student receives rank 5");
    assert.strictEqual(ranks.has("student-6"), false, "Incomplete student must not be ranked");

    console.log("  ✓ Competition ranking strictly produces 1, 2, 2, 4 (skipping rank 3); incomplete unranked");
    passed++;
  }

  console.log(`\n=======================================================`);
  console.log(`ALL RESULTS ENGINE UNIT TESTS PASSED: ${passed} / 9 Passed`);
  console.log(`=======================================================\n`);
}

runUnitTests();

