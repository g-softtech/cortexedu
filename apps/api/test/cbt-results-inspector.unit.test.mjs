import test from "node:test";
import assert from "node:assert/strict";
import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { CBTExamService } from "../dist/modules/cbt/services/cbt-exam.service.js";

function makeAuthRepo({ isAdmin = false, hasAssignment = true, status = "CLOSED" } = {}) {
  return {
    findExamById: async () => ({
      id: "exm-1",
      tenantId: "ten-1",
      schoolId: "sch-1",
      academicYearId: "ay-1",
      termId: "term-1",
      subjectId: "sub-1",
      classId: "cls-1",
      classArmId: "arm-1",
      assessmentComponentId: "comp-1",
      assessmentComponent: { id: "comp-1", title: "Termly CBT", maxScore: 30 },
      authorId: "stf-other",
      title: "First Term CBT Exam",
      status,
      totalMarks: 30,
      passMarks: 20,
      durationMinutes: 30,
      subject: { name: "English Language", code: "ENG-SS1" },
      class: { name: "Senior Secondary 1" },
      classArm: { name: "Gold" },
      academicYear: { name: "2026/2027" },
      term: { name: "First Term" },
    }),
    findUserWithRoles: async () => ({
      id: "usr-1",
      isActive: true,
      isSuspended: false,
      platformRole: "USER",
      tenantMemberships: [
        {
          tenantId: "ten-1",
          status: "ACTIVE",
          roleAssignments: [{ role: { code: isAdmin ? "SCHOOL_ADMIN" : "TEACHER" } }],
        },
      ],
      schoolAccess: [{ schoolId: "sch-1", status: "ACTIVE" }],
    }),
    findSchool: async () => ({ id: "sch-1", tenantId: "ten-1" }),
    findStaffProfile: async () => ({ id: "stf-1", status: "ACTIVE" }),
    findPrimaryTeacherAssignment: async () => (hasAssignment ? { id: "assign-1" } : null),
    findExamResultsContext: async () => ({
      attempts: [
        {
          id: "att-1",
          studentId: "stu-1",
          status: "SUBMITTED",
          totalScore: 20,
          percentage: 66.67,
          isPassed: true,
          startedAt: new Date(),
          submittedAt: new Date(),
          student: {
            id: "stu-1",
            firstName: "Greatness",
            lastName: "Itam",
            studentNumber: "SOAT/2026/0003",
            enrollments: [
              {
                class: { id: "cls-1", name: "Senior Secondary 1" },
                classArm: { id: "arm-1", name: "Gold" },
                campus: { id: "cmp-1", name: "Access Test Main Campus" },
              },
            ],
          },
        },
      ],
      submissions: [{ id: "subm-1", status: "PUBLISHED", classArmId: "arm-1" }],
    }),
    findEligibleStudentsWithCohort: async () => [
      {
        id: "stu-1",
        firstName: "Greatness",
        lastName: "Itam",
        studentNumber: "SOAT/2026/0003",
        enrollments: [
          {
            class: { id: "cls-1", name: "Senior Secondary 1" },
            classArm: { id: "arm-1", name: "Gold" },
            campus: { id: "cmp-1", name: "Access Test Main Campus" },
          },
        ],
      },
      {
        id: "stu-2",
        firstName: "Racheal",
        lastName: "Itam",
        studentNumber: "SOAT/2026/0002",
        enrollments: [
          {
            class: { id: "cls-1", name: "Senior Secondary 1" },
            classArm: { id: "arm-1", name: "Gold" },
            campus: { id: "cmp-1", name: "Access Test Main Campus" },
          },
        ],
      },
    ],
    findExamAttemptForInspection: async (_ten, _sch, _exm, attId) =>
      attId === "att-1"
        ? {
            id: "att-1",
            status: "SUBMITTED",
            startedAt: new Date(),
            submittedAt: new Date(),
            totalScore: 20,
            percentage: 66.67,
            isPassed: true,
            student: { id: "stu-1", firstName: "Greatness", lastName: "Itam", studentNumber: "SOAT/2026/0003" },
            exam: {
              subject: { name: "English Language" },
              class: { name: "Senior Secondary 1" },
              classArm: { name: "Gold" },
              questions: [
                {
                  id: "q-1",
                  questionType: "SINGLE_CHOICE",
                  questionText: "What is a noun?",
                  explanation: "Naming word",
                  points: 10,
                  options: [
                    { id: "opt-a", content: "A naming word", isCorrect: true },
                    { id: "opt-b", content: "An action word", isCorrect: false },
                  ],
                },
              ],
            },
            answers: [
              {
                questionId: "q-1",
                answerPayload: { selectedOptionId: "opt-a" },
                isCorrect: true,
                awardedScore: 10,
              },
            ],
          }
        : null,
  };
}

test("1. Rejects mismatched schoolId and unpublished DRAFT exam results", async () => {
  const svc = new CBTExamService(makeAuthRepo({ isAdmin: true, status: "CLOSED" }));
  await assert.rejects(
    () => svc.getExamResults("usr-1", "sch-OTHER", "exm-1"),
    (err) => err instanceof NotFoundException
  );

  const draftSvc = new CBTExamService(makeAuthRepo({ isAdmin: true, status: "DRAFT" }));
  await assert.rejects(
    () => draftSvc.getExamResults("usr-1", "sch-1", "exm-1"),
    (err) => err instanceof BadRequestException
  );
});

test("2. Rejects unauthorized teacher without cohort assignment", async () => {
  const svc = new CBTExamService(makeAuthRepo({ isAdmin: false, hasAssignment: false }));
  await assert.rejects(
    () => svc.getExamResults("usr-1", "sch-1", "exm-1"),
    (err) => err instanceof ForbiddenException
  );
  await assert.rejects(
    () => svc.getAttemptInspection("usr-1", "sch-1", "exm-1", "att-1"),
    (err) => err instanceof ForbiddenException
  );
});

test("3. Returns summary, Gradebook lock explanation, and read-only attempt inspection for authorized teacher/admin", async () => {
  const integrationSvc = {
    reconcileCandidates: async () => ({
      status: "SYNC_PENDING",
      candidates: [
        { studentId: "stu-1", status: "UNRECONCILED", message: "Score not yet ingested." },
        { studentId: "stu-2", status: "UNATTEMPTED" },
      ],
    }),
  };

  const svc = new CBTExamService(makeAuthRepo({ isAdmin: false, hasAssignment: true }), integrationSvc);
  const res = await svc.getExamResults("usr-1", "sch-1", "exm-1");

  assert.equal(res.summary.totalEligible, 2);
  assert.equal(res.summary.submittedCount, 1);
  assert.equal(res.summary.notStartedCount, 1);
  assert.equal(res.summary.averageScore, 20);
  assert.equal(res.gradebookSync.lockedStatus, "PUBLISHED");
  assert.equal(res.candidates[0].gradebookSyncStatus, "FAILED");
  assert.equal(res.candidates[1].gradebookSyncStatus, "EXCLUDED");

  const inspect = await svc.getAttemptInspection("usr-1", "sch-1", "exm-1", "att-1");
  assert.equal(inspect.attempt.totalScore, 20);
  assert.equal(inspect.questions.length, 1);
  assert.equal(inspect.questions[0].isCorrect, true);
  assert.equal(inspect.questions[0].options[0].isSelected, true);
});
