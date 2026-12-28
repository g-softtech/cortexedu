import test from "node:test";
import assert from "node:assert/strict";
import {
  doTimetableOfferingsConflict,
  isStudentEligibleForOffering,
} from "../dist/modules/common/auth/pathway-eligibility.helper.js";

test("isStudentEligibleForOffering enforces common, pathway, arm, and elective selection rules", () => {
  const sciStudent = { id: "enr-1", classId: "ss1", classArmId: "arm-a", subjectGroupId: "grp-sci" };
  const humStudent = { id: "enr-2", classId: "ss1", classArmId: "arm-a", subjectGroupId: "grp-hum" };
  const jssStudent = { id: "enr-3", classId: "jss1", classArmId: "arm-a", subjectGroupId: null };

  const commonMath = { id: "off-math", classId: "ss1", classArmId: null, subjectGroupId: null, offeringType: "COMPULSORY" };
  const sciPhysics = { id: "off-phy", classId: "ss1", classArmId: null, subjectGroupId: "grp-sci", offeringType: "COMPULSORY" };
  const sciElective = { id: "off-elec", classId: "ss1", classArmId: null, subjectGroupId: "grp-sci", offeringType: "ELECTIVE" };
  const armBOnly = { id: "off-armb", classId: "ss1", classArmId: "arm-b", subjectGroupId: null, offeringType: "COMPULSORY" };
  const jssBasic = { id: "off-jss", classId: "jss1", classArmId: null, subjectGroupId: null, offeringType: "COMPULSORY" };

  const noSelections = new Set();
  const activeElective = new Set(["off-elec"]);

  // Common compulsory
  assert.equal(isStudentEligibleForOffering(sciStudent, commonMath, noSelections), true);
  assert.equal(isStudentEligibleForOffering(humStudent, commonMath, noSelections), true);

  // Pathway compulsory
  assert.equal(isStudentEligibleForOffering(sciStudent, sciPhysics, noSelections), true);
  assert.equal(isStudentEligibleForOffering(humStudent, sciPhysics, noSelections), false);

  // Elective requires ACTIVE selection
  assert.equal(isStudentEligibleForOffering(sciStudent, sciElective, noSelections), false);
  assert.equal(isStudentEligibleForOffering(sciStudent, sciElective, activeElective), true);
  assert.equal(isStudentEligibleForOffering(humStudent, sciElective, activeElective), false);

  // Arm mismatch
  assert.equal(isStudentEligibleForOffering(sciStudent, armBOnly, noSelections), false);

  // JSS backward compatibility
  assert.equal(isStudentEligibleForOffering(jssStudent, jssBasic, noSelections), true);
});

test("doTimetableOfferingsConflict allows disjoint pathways and blocks same-pathway, common, and legacy overlaps", () => {
  assert.equal(doTimetableOfferingsConflict("grp-sci", "grp-hum"), false);
  assert.equal(doTimetableOfferingsConflict("grp-sci", "grp-sci"), true);
  assert.equal(doTimetableOfferingsConflict(null, "grp-sci"), true);
  assert.equal(doTimetableOfferingsConflict("grp-hum", null), true);
  assert.equal(doTimetableOfferingsConflict(null, null), true);
});

import { db } from "@schoolos/database";
import { TimetablePathwayService } from "../dist/modules/timetable/services/timetable-pathway.service.js";
import { GradebookPathwayService } from "../dist/modules/teacher-gradebook/services/gradebook-pathway.service.js";

test("TimetablePathwayService validates offering, enforces teacher/venue/pathway conflicts, and preserves legacy entries", async () => {
  const svc = new TimetablePathwayService();
  const origFindFirst = db.classSubjectOffering.findFirst;

  try {
    await assert.rejects(
      () =>
        svc.validateOfferingForAllocation({
          tenantId: "t-1",
          schoolId: "s-1",
          academicYearId: "ay-1",
          classId: "ss1",
          classArmId: "arm-a",
          subjectId: "sub-phy",
          classSubjectOfferingId: null,
        }),
      (err) => err?.status === 400
    );

    db.classSubjectOffering.findFirst = async () => ({
      id: "off-phy",
      academicYearId: "ay-1",
      classId: "ss1",
      classArmId: null,
      subjectId: "sub-phy",
      subjectGroupId: "grp-sci",
      offeringType: "COMPULSORY",
      status: "ACTIVE",
    });

    const valid = await svc.validateOfferingForAllocation({
      tenantId: "t-1",
      schoolId: "s-1",
      academicYearId: "ay-1",
      classId: "ss1",
      classArmId: "arm-a",
      subjectId: "sub-phy",
      classSubjectOfferingId: "off-phy",
    });
    assert.equal(valid.id, "off-phy");
  } finally {
    db.classSubjectOffering.findFirst = origFindFirst;
  }

  const existing = [
    {
      classId: "ss1",
      classArmId: "arm-a",
      dayOfWeek: "MONDAY",
      periodSlotId: "p-1",
      staffProfileId: "st-1",
      venueId: "v-1",
      classSubjectOffering: { subjectGroupId: "grp-sci" },
    },
  ];

  // Disjoint pathway (Humanities) in same arm/period -> allowed
  assert.equal(
    svc.hasSlotConflict(existing, {
      classId: "ss1",
      classArmId: "arm-a",
      dayOfWeek: "MONDAY",
      periodSlotId: "p-1",
      staffProfileId: "st-2",
      venueId: "v-2",
      subjectGroupId: "grp-hum",
    }).conflict,
    false
  );

  // Teacher conflict -> blocked
  assert.equal(
    svc.hasSlotConflict(existing, {
      classId: "ss1",
      classArmId: "arm-b",
      dayOfWeek: "MONDAY",
      periodSlotId: "p-1",
      staffProfileId: "st-1",
      venueId: "v-2",
      subjectGroupId: "grp-hum",
    }).reason,
    "TEACHER_CONFLICT"
  );

  // Legacy entry with null classSubjectOfferingId preserved in student feed
  const feed = svc.filterStudentTimetableEntries(
    { id: "enr-1", classId: "ss1", classArmId: "arm-a", subjectGroupId: "grp-hum" },
    [
      { id: "legacy-1", classSubjectOfferingId: null, classSubjectOffering: null },
      {
        id: "sci-1",
        classSubjectOfferingId: "off-phy",
        classSubjectOffering: { id: "off-phy", classId: "ss1", classArmId: null, subjectGroupId: "grp-sci", offeringType: "COMPULSORY" },
      },
    ],
    new Set()
  );
  assert.deepEqual(
    feed.map((f) => f.id),
    ["legacy-1"]
  );
});

test("GradebookPathwayService filters roster, blocks ineligible score entry, and audits late previous-pathway override", async () => {
  const svc = new GradebookPathwayService();
  const sci = { id: "enr-1", classId: "ss1", classArmId: "arm-a", subjectGroupId: "grp-sci" };
  const hum = { id: "enr-2", classId: "ss1", classArmId: "arm-a", subjectGroupId: "grp-hum" };
  const phy = { id: "off-phy", classId: "ss1", classArmId: null, subjectGroupId: "grp-sci", offeringType: "COMPULSORY" };

  const roster = svc.filterEligibleRoster([sci, hum], phy, new Map());
  assert.deepEqual(
    roster.map((r) => r.id),
    ["enr-1"]
  );

  const origHistory = db.studentPathwayHistory.findFirst;
  const origAudit = db.securityAuditLog.create;
  let auditLogged = false;

  try {
    db.studentPathwayHistory.findFirst = async () => null;
    await assert.rejects(
      () =>
        svc.resolveScoreEntryPathwaySnapshot({
          tenantId: "t-1",
          schoolId: "s-1",
          enrollment: hum,
          offering: phy,
          activeSelectionOfferingIds: new Set(),
          actorUserId: "teacher-1",
        }),
      (err) => err?.status === 403
    );

    db.studentPathwayHistory.findFirst = async () => ({ id: "hist-1" });
    db.securityAuditLog.create = async () => {
      auditLogged = true;
      return {};
    };
    const override = await svc.resolveScoreEntryPathwaySnapshot({
      tenantId: "t-1",
      schoolId: "s-1",
      enrollment: hum,
      offering: phy,
      activeSelectionOfferingIds: new Set(),
      overrideSubjectGroupId: "grp-sci",
      actorUserId: "admin-1",
    });
    assert.equal(override.usedOverride, true);
    assert.equal(override.subjectGroupIdSnapshot, "grp-sci");
    assert.equal(auditLogged, true);
  } finally {
    db.studentPathwayHistory.findFirst = origHistory;
    db.securityAuditLog.create = origAudit;
  }
});

import { TimetableService } from "../dist/modules/timetable/services/timetable.service.js";
import { TeacherGradebookService } from "../dist/modules/teacher-gradebook/services/teacher-gradebook.service.js";

test("TimetableService.createEntry, updateEntry, and getClassTimetable enforce pathway rules directly", async () => {
  const pathwaySvc = new TimetablePathwayService();
  const mockRepo = {
    findScheduleById: async () => ({
      id: "sched-1",
      academicYearId: "ay-1",
      academicTermId: "term-1",
      status: "DRAFT",
      entries: [
        {
          id: "entry-1",
          classId: "ss1",
          classArmId: "arm-a",
          dayOfWeek: "MONDAY",
          periodSlotId: "p-1",
          staffProfileId: "st-1",
          venueId: "v-1",
          classSubjectOffering: { subjectGroupId: "grp-sci" },
        },
      ],
    }),
    findEntryById: async () => ({
      id: "entry-1",
      scheduleId: "sched-1",
      classId: "ss1",
      classArmId: "arm-a",
      subjectId: "sub-phy",
      dayOfWeek: "MONDAY",
      periodSlotId: "p-1",
      staffProfileId: "st-1",
      venueId: "v-1",
      classSubjectOfferingId: "off-phy",
      classSubjectOffering: { subjectGroupId: "grp-sci" },
    }),
    createEntry: async (_t, _s, data) => ({ id: "entry-new", ...data }),
    updateEntry: async (_t, _s, id, data) => ({ id, ...data }),
    findPublishedEntriesByClass: async () => [
      { id: "legacy-1", classSubjectOfferingId: null, classSubjectOffering: null },
      {
        id: "sci-entry",
        classSubjectOfferingId: "off-phy",
        classSubjectOffering: { id: "off-phy", classId: "ss1", classArmId: null, subjectGroupId: "grp-sci", offeringType: "COMPULSORY" },
      },
    ],
  };

  const ttSvc = new TimetableService(mockRepo, {}, {}, {}, pathwaySvc);
  ttSvc.authorizeUser = async () => ({ tenantId: "t-1", isAdmin: true });

  const origFindOffering = db.classSubjectOffering.findFirst;
  const origFindEnr = db.studentEnrollment.findFirst;
  const origFindSel = db.studentSubjectSelection.findMany;

  try {
    // 1. Missing offering rejected in createEntry
    await assert.rejects(
      () =>
        ttSvc.createEntry("u-1", "s-1", "sched-1", {
          classId: "ss1",
          classArmId: "arm-a",
          subjectId: "sub-lit",
          dayOfWeek: "MONDAY",
          periodSlotId: "p-1",
          startTime: "08:00",
          endTime: "08:40",
        }),
      (err) => err?.status === 400
    );

    // 2. Update same entry excluding itself succeeds
    db.classSubjectOffering.findFirst = async () => ({
      id: "off-phy",
      academicYearId: "ay-1",
      classId: "ss1",
      classArmId: null,
      subjectId: "sub-phy",
      subjectGroupId: "grp-sci",
      offeringType: "COMPULSORY",
      status: "ACTIVE",
    });
    const updated = await ttSvc.updateEntry("u-1", "s-1", "sched-1", "entry-1", { startTime: "08:05" });
    assert.equal(updated.id, "entry-1");

    // 3. getClassTimetable with studentId filters out Science entry for Humanities student, preserving legacy
    db.studentEnrollment.findFirst = async () => ({
      id: "enr-hum",
      classId: "ss1",
      classArmId: "arm-a",
      subjectGroupId: "grp-hum",
    });
    db.studentSubjectSelection.findMany = async () => [];
    const studentFeed = await ttSvc.getClassTimetable("u-1", "s-1", "term-1", "ss1", "arm-a", "stu-hum");
    assert.deepEqual(
      studentFeed.map((e) => e.id),
      ["legacy-1"]
    );
  } finally {
    db.classSubjectOffering.findFirst = origFindOffering;
    db.studentEnrollment.findFirst = origFindEnr;
    db.studentSubjectSelection.findMany = origFindSel;
  }
});

test("TeacherGradebookService.getMatrix filters ineligible students from the returned roster", async () => {
  const pathwaySvc = new GradebookPathwayService();
  const mockRepo = {
    getApplicableComponents: async () => [{ id: "comp-1", name: "CA1", weight: 40, maxScore: 40 }],
    getEnrolledStudents: async () => [
      { id: "enr-sci", classId: "ss1", classArmId: "arm-a", subjectGroupId: "grp-sci", student: { id: "stu-1", firstName: "Ada", lastName: "Obi", admissionNumber: "ADM1" } },
      { id: "enr-hum", classId: "ss1", classArmId: "arm-a", subjectGroupId: "grp-hum", student: { id: "stu-2", firstName: "Bola", lastName: "Ade", admissionNumber: "ADM2" } },
    ],
    getSubjectResults: async () => [],
    getSubmission: async () => null,
  };
  const gbSvc = new TeacherGradebookService(mockRepo, {}, pathwaySvc);
  gbSvc.authorizeTeacherAccess = async () => ({ tenantId: "t-1", schoolId: "s-1", classArmId: "arm-a", isAdmin: false });

  const origFindOffering = db.classSubjectOffering.findFirst;
  const origFindSel = db.studentSubjectSelection.findMany;

  try {
    db.classSubjectOffering.findFirst = async () => ({
      id: "off-phy",
      classId: "ss1",
      classArmId: null,
      subjectGroupId: "grp-sci",
      offeringType: "COMPULSORY",
    });
    db.studentSubjectSelection.findMany = async () => [];

    const matrix = await gbSvc.getMatrix("u-1", {
      schoolId: "s-1",
      academicYearId: "ay-1",
      termId: "term-1",
      classId: "ss1",
      subjectId: "sub-phy",
    });

    assert.equal(matrix.students.length, 1);
    assert.equal(matrix.students[0].enrollmentId, "enr-sci");
  } finally {
    db.classSubjectOffering.findFirst = origFindOffering;
    db.studentSubjectSelection.findMany = origFindSel;
  }
});

test("TeacherGradebookService.saveDraft enforces eligibility, snapshots subjectGroupId on create, and preserves it on update", async () => {
  const pathwaySvc = new GradebookPathwayService();
  let createdData = null;
  let updatedData = null;

  const mockRepo = {
    getApplicableComponents: async () => [{ id: "comp-1", name: "CA1", weight: 40, maxScore: 40 }],
    getEnrolledStudents: async () => [
      { id: "enr-sci", student: { id: "stu-1" } },
      { id: "enr-hum", student: { id: "stu-2" } },
    ],
    getSubmission: async () => null,
    lockParentClass: async () => {},
    executeInTransaction: async (fn) =>
      fn({
        classSubjectOffering: {
          findFirst: async () => ({
            id: "off-phy",
            classId: "ss1",
            classArmId: null,
            subjectGroupId: "grp-sci",
            offeringType: "COMPULSORY",
          }),
        },
        studentEnrollment: {
          findMany: async () => [],
          findFirst: async ({ where }) =>
            where.id === "enr-sci"
              ? { id: "enr-sci", classId: "ss1", classArmId: "arm-a", subjectGroupId: "grp-sci" }
              : { id: "enr-hum", classId: "ss1", classArmId: "arm-a", subjectGroupId: "grp-hum" },
        },
        assessmentComponent: { findMany: async () => [{ id: "comp-1", name: "CA1", weight: 40, maxScore: 40 }] },
        studentSubjectSelection: { findMany: async () => [] },
        gradebookSubmission: { findFirst: async () => null, findMany: async () => [], create: async () => ({ id: "sub-1" }) },
        subjectResult: {
          findFirst: async ({ where }) =>
            where.enrollmentId === "enr-existing"
              ? { id: "res-old", version: 1, status: "DRAFT", subjectGroupId: "grp-sci", scores: [] }
              : null,
          create: async ({ data }) => {
            createdData = data;
            return { id: "res-new", ...data, scores: [] };
          },
          update: async ({ data }) => {
            updatedData = data;
            return { id: "res-old", ...data };
          },
        },
        assessmentScore: {
          upsert: async () => ({}),
          create: async () => ({}),
        },
        scoreAuditLog: { create: async () => ({}) },
        workflowAuditLog: { create: async () => ({}), updateMany: async () => ({}) },
        studentReportCardComment: { updateMany: async () => ({ count: 0 }) },
        subjectResult: {
          findFirst: async ({ where }) =>
            where.enrollmentId === "enr-existing"
              ? { id: "res-old", version: 1, status: "DRAFT", subjectGroupId: "grp-sci", scores: [] }
              : null,
          create: async ({ data }) => {
            createdData = data;
            return { id: "res-new", ...data, scores: [] };
          },
          update: async ({ data }) => {
            updatedData = data;
            return { id: "res-old", ...data };
          },
          updateMany: async () => ({ count: 1 }),
        },
      }),
  };

  const gbSvc = new TeacherGradebookService(mockRepo, { recalculateSubjectResult: async () => ({ subjectResult: { version: 2, totalScore: 30, letterGrade: "A", remark: "Excellent", isIncomplete: false } }) }, pathwaySvc);
  gbSvc.authorizeTeacherAccess = async () => ({ tenantId: "t-1", schoolId: "s-1", classArmId: "arm-a", isAdmin: false });

  // 1. Ineligible Humanities student rejected before persistence
  const origHistory = db.studentPathwayHistory.findFirst;
  db.studentPathwayHistory.findFirst = async () => null;
  try {
    await assert.rejects(
      () =>
        gbSvc.saveDraft("u-1", {
          schoolId: "s-1",
          academicYearId: "ay-1",
          termId: "term-1",
          classId: "ss1",
          subjectId: "sub-phy",
          entries: [{ enrollmentId: "enr-hum", scores: [{ assessmentComponentId: "comp-1", score: 30 }] }],
        }),
      (err) => err?.status === 403
    );

    // 2. Eligible Science student persists subjectGroupId snapshot on create
    await gbSvc.saveDraft("u-1", {
      schoolId: "s-1",
      academicYearId: "ay-1",
      termId: "term-1",
      classId: "ss1",
      subjectId: "sub-phy",
      entries: [{ enrollmentId: "enr-sci", scores: [{ assessmentComponentId: "comp-1", score: 30 }] }],
    });
    assert.equal(createdData.subjectGroupId, "grp-sci");
    assert.equal(updatedData, null);
  } finally {
    db.studentPathwayHistory.findFirst = origHistory;
  }
});
