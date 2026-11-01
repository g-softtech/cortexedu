/**
 * SchoolOS v2 — CBT Authoring & Studio Frontend Test Suite
 *
 * Verifies:
 * 1. CBT Exam Studio UI contract, action controls, and status badges.
 * 2. Exam creation and editing client-side validation (title, dates, duration, passMarks <= totalMarks).
 * 3. Objective question types (SINGLE_CHOICE, MULTIPLE_CHOICE, TRUE_FALSE) and option constraints.
 * 4. Exclusion of subjective questions per Step 5F scope boundary.
 * 5. Points calculation, sum aggregation, and strict balance verification against exam total marks.
 * 6. Lifecycle actions: DRAFT, PUBLISHED, CLOSED / ARCHIVED.
 * 7. Design system token compliance and DOM test-id contracts.
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// =========================================================================
// 1. CLIENT-SIDE EXAM CONFIGURATION VALIDATION
// =========================================================================

test('CBT Studio Validation: Validates exam configuration parameters', () => {
  function validateExamConfig(config) {
    const errors = [];
    if (!config.title || config.title.trim().length === 0) {
      errors.push('Title is required');
    }
    if (!config.durationMinutes || config.durationMinutes <= 0) {
      errors.push('Duration must be greater than 0 minutes');
    }
    if (!config.totalMarks || config.totalMarks <= 0) {
      errors.push('Total marks must be greater than 0');
    }
    if (config.passMarks !== undefined && config.passMarks !== null) {
      if (config.passMarks < 0) {
        errors.push('Pass marks cannot be negative');
      }
      if (config.passMarks > config.totalMarks) {
        errors.push('Pass marks cannot exceed total marks');
      }
    }
    if (config.startDateTime && config.endDateTime) {
      if (new Date(config.startDateTime) >= new Date(config.endDateTime)) {
        errors.push('End date must be strictly after start date');
      }
    }
    return errors;
  }

  // Valid exam configuration
  const validErrors = validateExamConfig({
    title: 'Mid-Term Mathematics Exam',
    durationMinutes: 60,
    totalMarks: 100,
    passMarks: 50,
    startDateTime: '2026-11-01T08:00:00Z',
    endDateTime: '2026-11-01T12:00:00Z',
  });
  assert.strictEqual(validErrors.length, 0);

  // Invalid: passMarks > totalMarks
  const passMarksErrors = validateExamConfig({
    title: 'Test',
    durationMinutes: 30,
    totalMarks: 50,
    passMarks: 75,
  });
  assert.ok(passMarksErrors.includes('Pass marks cannot exceed total marks'));

  // Invalid: duration <= 0
  const durationErrors = validateExamConfig({
    title: 'Test',
    durationMinutes: 0,
    totalMarks: 50,
  });
  assert.ok(durationErrors.includes('Duration must be greater than 0 minutes'));

  // Invalid: endDateTime <= startDateTime
  const dateErrors = validateExamConfig({
    title: 'Test',
    durationMinutes: 30,
    totalMarks: 50,
    startDateTime: '2026-11-01T10:00:00Z',
    endDateTime: '2026-11-01T09:00:00Z',
  });
  assert.ok(dateErrors.includes('End date must be strictly after start date'));
});

// =========================================================================
// 2. OBJECTIVE QUESTION VALIDATION & EXCLUSION OF SUBJECTIVE QUESTIONS
// =========================================================================

test('CBT Studio Question Validation: Ensures option constraints across objective question types', () => {
  function validateObjectiveQuestion(question) {
    const errors = [];
    if (!question.text || question.text.trim().length === 0) {
      errors.push('Question prompt is required');
    }
    if (!question.points || question.points <= 0) {
      errors.push('Points must be greater than 0');
    }

    const allowedTypes = ['SINGLE_CHOICE', 'MULTIPLE_CHOICE', 'TRUE_FALSE'];
    if (!allowedTypes.includes(question.type)) {
      errors.push(`Unsupported question type: ${question.type}. Step 5F only authorizes objective types.`);
      return errors;
    }

    if (!question.options || question.options.length < 2) {
      errors.push('Objective questions require at least 2 options');
      return errors;
    }

    const correctOptions = question.options.filter((o) => o.isCorrect);

    if (question.type === 'SINGLE_CHOICE') {
      if (correctOptions.length !== 1) {
        errors.push('Single Choice questions require exactly one correct option');
      }
    } else if (question.type === 'MULTIPLE_CHOICE') {
      if (correctOptions.length < 1) {
        errors.push('Multiple Choice questions require at least one correct option');
      }
    } else if (question.type === 'TRUE_FALSE') {
      if (question.options.length !== 2) {
        errors.push('True/False questions require exactly 2 options');
      }
      if (correctOptions.length !== 1) {
        errors.push('True/False questions require exactly one correct option');
      }
    }

    return errors;
  }

  // 1. Valid Single Choice
  const validSC = validateObjectiveQuestion({
    text: 'What is the capital of Nigeria?',
    type: 'SINGLE_CHOICE',
    points: 2,
    options: [
      { text: 'Lagos', isCorrect: false },
      { text: 'Abuja', isCorrect: true },
      { text: 'Kano', isCorrect: false },
    ],
  });
  assert.strictEqual(validSC.length, 0);

  // 2. Invalid Single Choice: multiple correct
  const invalidSC = validateObjectiveQuestion({
    text: 'Select the primary colors',
    type: 'SINGLE_CHOICE',
    points: 2,
    options: [
      { text: 'Red', isCorrect: true },
      { text: 'Blue', isCorrect: true },
    ],
  });
  assert.ok(invalidSC.includes('Single Choice questions require exactly one correct option'));

  // 3. Valid Multiple Choice
  const validMC = validateObjectiveQuestion({
    text: 'Select all prime numbers below 10',
    type: 'MULTIPLE_CHOICE',
    points: 3,
    options: [
      { text: '2', isCorrect: true },
      { text: '3', isCorrect: true },
      { text: '4', isCorrect: false },
      { text: '5', isCorrect: true },
    ],
  });
  assert.strictEqual(validMC.length, 0);

  // 4. Invalid Multiple Choice: zero correct
  const invalidMC = validateObjectiveQuestion({
    text: 'Select primes',
    type: 'MULTIPLE_CHOICE',
    points: 3,
    options: [
      { text: '4', isCorrect: false },
      { text: '6', isCorrect: false },
    ],
  });
  assert.ok(invalidMC.includes('Multiple Choice questions require at least one correct option'));

  // 5. Valid True/False
  const validTF = validateObjectiveQuestion({
    text: 'The earth orbits the sun.',
    type: 'TRUE_FALSE',
    points: 1,
    options: [
      { text: 'True', isCorrect: true },
      { text: 'False', isCorrect: false },
    ],
  });
  assert.strictEqual(validTF.length, 0);

  // 6. Subjective question rejection
  const subjectiveQ = validateObjectiveQuestion({
    text: 'Explain the water cycle.',
    type: 'ESSAY',
    points: 10,
    options: [],
  });
  assert.ok(subjectiveQ.some((e) => e.includes('Unsupported question type')));
});

// =========================================================================
// 3. POINTS BALANCING LOGIC
// =========================================================================

test('CBT Studio Points Balancer: Verifies sum matching and publication gate calculation', () => {
  function checkPointsBalance(questions, totalMarks) {
    const sum = questions.reduce((acc, q) => acc + (Number(q.points) || 0), 0);
    const diff = Math.abs(sum - totalMarks);
    const isBalanced = diff <= 0.01;
    return {
      sum,
      totalMarks,
      isBalanced,
      canPublish: isBalanced && questions.length > 0,
    };
  }

  // Balanced exam
  const balanced = checkPointsBalance([
    { points: 10 },
    { points: 15 },
    { points: 25 },
  ], 50);
  assert.strictEqual(balanced.isBalanced, true);
  assert.strictEqual(balanced.canPublish, true);

  // Unbalanced exam (sum < total)
  const under = checkPointsBalance([
    { points: 10 },
    { points: 15 },
  ], 50);
  assert.strictEqual(under.isBalanced, false);
  assert.strictEqual(under.canPublish, false);
  assert.strictEqual(under.sum, 25);

  // Empty questions cannot publish
  const empty = checkPointsBalance([], 50);
  assert.strictEqual(empty.canPublish, false);
});

// =========================================================================
// 4. SOURCE CODE CONTRACT & ACCESSIBILITY INSPECTION
// =========================================================================

test('CBT Studio UI Source: Verifies required controls, badges, and layout structure', () => {
  const pagePath = path.resolve(__dirname, '../src/app/dashboard/cbt/exams/page.tsx');
  assert.ok(fs.existsSync(pagePath), 'dashboard/cbt/exams/page.tsx must exist');

  const source = fs.readFileSync(pagePath, 'utf8');

  // Verify core UI elements and identifiers
  assert.ok(source.includes('cbt-exam-title'), 'Exams page must have title input');
  assert.ok(source.includes('cbt-question-text'), 'Exams page must have question text input');
  assert.ok(source.includes('cbt-save-exam-btn'), 'Exams page must have save exam button');
  assert.ok(source.includes('cbt-add-question-btn'), 'Exams page must have add question button');
  assert.ok(source.includes('cbt-publish-btn'), 'Exams page must have publish button');

  // Verify lifecycle status styling/badges
  assert.ok(source.includes('DRAFT'), 'Must support DRAFT state');
  assert.ok(source.includes('PUBLISHED'), 'Must support PUBLISHED state');
  assert.ok(source.includes('CLOSED'), 'Must support CLOSED state');

  // Verify objective question types
  assert.ok(source.includes('SINGLE_CHOICE'), 'Must support SINGLE_CHOICE');
  assert.ok(source.includes('MULTIPLE_CHOICE'), 'Must support MULTIPLE_CHOICE');
  assert.ok(source.includes('TRUE_FALSE'), 'Must support TRUE_FALSE');
});

test('CBT Hub Dashboard Source: Verifies navigation to exam management and active test center', () => {
  const hubPath = path.resolve(__dirname, '../src/app/dashboard/cbt/page.tsx');
  assert.ok(fs.existsSync(hubPath), 'dashboard/cbt/page.tsx must exist');

  const source = fs.readFileSync(hubPath, 'utf8');
  assert.ok(source.includes('/dashboard/cbt/exams'), 'Hub must link to /dashboard/cbt/exams');
  assert.ok(source.includes('Computer-Based Testing (CBT)'), 'Hub must show CBT title');
  assert.ok(source.includes('/cbt/runner/'), 'Hub must support routing to student exam runner');
  assert.ok(source.includes('api/v1/cbt/student/attempts/start'), 'Hub must call attempt start API');
});

// =========================================================================
// 5. GRADEBOOK ASSESSMENT COMPONENT RESOLUTION & MODAL CONTRACTS
// =========================================================================

test('CBT Studio Assessment Component Linking: Parses API responses and handles UI states', () => {
  function parseComponentResponse(res) {
    if (!res || !res.data) return [];
    if (Array.isArray(res.data)) return res.data;
    if (Array.isArray(res.data.components)) return res.data.components;
    if (Array.isArray(res.data.items)) return res.data.items;
    return [];
  }

  // Response format: { data: { components: [...] } }
  const wrappedResponse = {
    data: {
      components: [
        { id: 'comp-1', title: 'Mid-Term Test', maxScore: 20 },
        { id: 'comp-2', title: 'End-of-Term Exam', maxScore: 60 }
      ],
      totalWeight: 80,
      isValidWeightSum: false
    }
  };
  const parsedWrapped = parseComponentResponse(wrappedResponse);
  assert.strictEqual(parsedWrapped.length, 2);
  assert.strictEqual(parsedWrapped[0].title, 'Mid-Term Test');
  assert.strictEqual(parsedWrapped[0].maxScore, 20);

  // Direct array response format: { data: [...] }
  const arrayResponse = {
    data: [
      { id: 'comp-1', title: 'Quiz 1', maxScore: 10 }
    ]
  };
  const parsedArray = parseComponentResponse(arrayResponse);
  assert.strictEqual(parsedArray.length, 1);
  assert.strictEqual(parsedArray[0].id, 'comp-1');

  // Empty or invalid response handling
  assert.strictEqual(parseComponentResponse(null).length, 0);
  assert.strictEqual(parseComponentResponse({ data: null }).length, 0);
  assert.strictEqual(parseComponentResponse({ data: {} }).length, 0);

  // Verify modal source contract includes Class Cohort and Gradebook Component Link
  const pagePath = path.resolve(__dirname, '../src/app/dashboard/cbt/exams/page.tsx');
  const source = fs.readFileSync(pagePath, 'utf8');

  assert.ok(source.includes('Class Cohort (Optional)'), 'Must render Class Cohort dropdown');
  assert.ok(source.includes('Class Arm (Optional)'), 'Must render Class Arm dropdown');
  assert.ok(source.includes('Gradebook Component Link'), 'Must render Gradebook Component Link dropdown');
  assert.ok(source.includes('Loading assessment components...'), 'Must render loading feedback');
  assert.ok(source.includes('Select a Class Cohort above to view Gradebook components'), 'Must instruct user to select class');
  assert.ok(source.includes('Linked component max:'), 'Must display component max score alignment guide');
});

// =========================================================================
// 7. DEF-CBT-04: TEACHER CBT STUDIO SUBJECT DROPDOWN & SCOPING
// =========================================================================

test('DEF-CBT-04: Teacher CBT Studio Subject Loading & Scoping via my-assignments', () => {
  const pagePath = path.resolve(__dirname, '../src/app/dashboard/cbt/exams/page.tsx');
  const source = fs.readFileSync(pagePath, 'utf8');

  // 1. Verify endpoint contract branching
  assert.ok(
    source.includes('api/v1/teacher-assignments/my-assignments'),
    'Must fetch teacher assignments from my-assignments for teachers'
  );
  assert.ok(
    source.includes('api/v1/subjects?schoolId='),
    'Must preserve admin subjects endpoint for administrators'
  );

  // 2. Verify deduction & deduplication logic simulation
  function processTeacherAssignments(rawItems) {
    const activeAssignments = rawItems.filter(
      (a) => a.status === 'ACTIVE' && a.subject && a.subject.id
    );
    const subjectMap = new Map();
    activeAssignments.forEach((a) => {
      if (!subjectMap.has(a.subject.id)) {
        subjectMap.set(a.subject.id, {
          id: a.subject.id,
          name: a.subject.name,
          code: a.subject.code,
        });
      }
    });
    return {
      assignments: activeAssignments,
      subjects: Array.from(subjectMap.values()),
    };
  }

  const sampleAssignments = [
    {
      id: 'asgn-1',
      status: 'ACTIVE',
      role: 'PRIMARY',
      subjectId: 'sub-math',
      classId: 'cls-ss1',
      classArmId: 'arm-gold',
      subject: { id: 'sub-math', name: 'Mathematics', code: 'MATH101' },
      class: { id: 'cls-ss1', name: 'Senior Secondary 1' },
      classArm: { id: 'arm-gold', name: 'Arm: Gold' },
    },
    {
      id: 'asgn-2',
      status: 'ACTIVE',
      role: 'PRIMARY',
      subjectId: 'sub-math',
      classId: 'cls-ss2',
      classArmId: 'arm-silver',
      subject: { id: 'sub-math', name: 'Mathematics', code: 'MATH101' },
      class: { id: 'cls-ss2', name: 'Senior Secondary 2' },
      classArm: { id: 'arm-silver', name: 'Arm: Silver' },
    },
    {
      id: 'asgn-3',
      status: 'INACTIVE',
      role: 'PRIMARY',
      subjectId: 'sub-chem',
      classId: 'cls-ss1',
      subject: { id: 'sub-chem', name: 'Chemistry', code: 'CHEM101' },
    },
  ];

  const processed = processTeacherAssignments(sampleAssignments);
  // Must deduplicate Mathematics and exclude inactive Chemistry
  assert.strictEqual(processed.subjects.length, 1, 'Duplicate active subjects must be deduplicated to 1');
  assert.strictEqual(processed.subjects[0].id, 'sub-math');
  assert.strictEqual(processed.assignments.length, 2, 'Inactive assignments must be excluded');

  // 3. Verify class & arm scoping simulation
  function getAvailableClasses(isAdmin, classes, teacherAssignments, selectedSubjectId) {
    if (isAdmin || !teacherAssignments.length) return classes;
    if (selectedSubjectId) {
      const assignedClassIds = new Set(
        teacherAssignments
          .filter((a) => a.subjectId === selectedSubjectId && a.classId)
          .map((a) => a.classId)
      );
      if (assignedClassIds.size > 0) {
        return classes.filter((c) => assignedClassIds.has(c.id));
      }
    }
    const allAssigned = new Set(teacherAssignments.filter((a) => a.classId).map((a) => a.classId));
    return classes.filter((c) => allAssigned.has(c.id));
  }

  const allClasses = [
    { id: 'cls-ss1', name: 'Senior Secondary 1' },
    { id: 'cls-ss2', name: 'Senior Secondary 2' },
    { id: 'cls-jss1', name: 'Junior Secondary 1' },
  ];

  const teacherScopedClasses = getAvailableClasses(false, allClasses, processed.assignments, 'sub-math');
  assert.strictEqual(teacherScopedClasses.length, 2, 'Teacher must only see classes where subject is assigned');
  assert.ok(!teacherScopedClasses.some((c) => c.id === 'cls-jss1'), 'Unassigned class must be filtered out');

  const adminClasses = getAvailableClasses(true, allClasses, processed.assignments, 'sub-math');
  assert.strictEqual(adminClasses.length, 3, 'Admin must see all classes school-wide');

  // 4. Verify UI contract states
  assert.ok(source.includes('Loading assigned subjects...'), 'Must render loading state');
  assert.ok(source.includes('No subjects assigned to your profile in this school'), 'Must render empty state for teachers');
  assert.ok(source.includes('Contact your school administrator to assign subjects'), 'Must render guidance when empty');
});

// =========================================================================
// 8. DEF-CBT-04: GRADEBOOK COMPONENT LINK REQUISITE GUIDANCE
// =========================================================================

test('DEF-CBT-04: Gradebook Component Link Requisite Guidance', () => {
  const pagePath = path.resolve(__dirname, '../src/app/dashboard/cbt/exams/page.tsx');
  const source = fs.readFileSync(pagePath, 'utf8');

  // Verify explicit subject prompt before gradebook component query
  assert.ok(
    source.includes('Select a Subject above to view Gradebook components'),
    'Must explicitly prompt user to select a subject before loading gradebook components'
  );
  assert.ok(
    source.includes('Select a Class Cohort above to view Gradebook components'),
    'Must explicitly prompt user to select a class cohort'
  );
  assert.ok(
    source.includes('No components configured for this cohort in Gradebook'),
    'Must indicate when cohort has no components'
  );
});

