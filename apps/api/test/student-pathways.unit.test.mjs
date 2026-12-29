import test from "node:test";
import assert from "node:assert/strict";
import { db } from "@schoolos/database";
import { StudentPathwaysService } from "../dist/modules/students/services/student-pathways.service.js";

test("assignOrTransferPathway updates enrollment, closes prior history, drops incompatible electives, and logs audit", async () => {
  const origTx = db.$transaction;
  let historyClosed = false;
  let historyCreated = null;
  let droppedIds = null;
  let auditCreated = null;

  db.$transaction = async (fn) =>
    fn({
      studentEnrollment: {
        findFirst: async () => ({ id: "enr-1", studentId: "stu-1", subjectGroupId: "grp-sci" }),
        update: async ({ data }) => ({ id: "enr-1", ...data }),
      },
      subjectGroup: {
        findFirst: async () => ({ id: "grp-hum", status: "ACTIVE" }),
      },
      studentPathwayHistory: {
        updateMany: async () => {
          historyClosed = true;
          return { count: 1 };
        },
        create: async ({ data }) => {
          historyCreated = data;
          return data;
        },
      },
      studentSubjectSelection: {
        findMany: async () => [
          { id: "sel-1", offering: { id: "off-phy", subjectGroupId: "grp-sci" } },
          { id: "sel-2", offering: { id: "off-com", subjectGroupId: null } },
        ],
        updateMany: async ({ where }) => {
          droppedIds = where.id.in;
          return { count: 1 };
        },
      },
      securityAuditLog: {
        create: async ({ data }) => {
          auditCreated = data;
          return data;
        },
      },
    });

  try {
    const svc = new StudentPathwaysService();
    const res = await svc.assignOrTransferPathway("t-1", "s-1", "enr-1", "grp-hum", "Student switched", "admin-1");
    assert.equal(res.subjectGroupId, "grp-hum");
    assert.equal(historyClosed, true);
    assert.equal(historyCreated.previousSubjectGroupId, "grp-sci");
    assert.equal(historyCreated.subjectGroupId, "grp-hum");
    assert.deepEqual(droppedIds, ["sel-1"]);
    assert.equal(auditCreated.resource, "student.enrollment.enr-1.pathway");
  } finally {
    db.$transaction = origTx;
  }
});

test("selectElective rejects COMPULSORY offerings and cross-pathway offerings", async () => {
  const origFindEnr = db.studentEnrollment.findFirst;
  const origFindOff = db.classSubjectOffering.findFirst;

  db.studentEnrollment.findFirst = async () => ({
    id: "enr-1",
    academicYearId: "ay-1",
    classId: "cls-1",
    classArmId: "arm-a",
    subjectGroupId: "grp-sci",
  });

  try {
    const svc = new StudentPathwaysService();

    db.classSubjectOffering.findFirst = async () => ({
      id: "off-1",
      offeringType: "COMPULSORY",
      academicYearId: "ay-1",
      classId: "cls-1",
      classArmId: null,
      subjectGroupId: null,
    });
    await assert.rejects(() => svc.selectElective("t-1", "s-1", "enr-1", "off-1", "admin-1"), (err) => err?.status === 400);

    db.classSubjectOffering.findFirst = async () => ({
      id: "off-2",
      offeringType: "ELECTIVE",
      academicYearId: "ay-1",
      classId: "cls-1",
      classArmId: null,
      subjectGroupId: "grp-hum",
    });
    await assert.rejects(() => svc.selectElective("t-1", "s-1", "enr-1", "off-2", "admin-1"), (err) => err?.status === 400);
  } finally {
    db.studentEnrollment.findFirst = origFindEnr;
    db.classSubjectOffering.findFirst = origFindOff;
  }
});


test("assertAuthorizedSchoolAccess rejects cross-school access and non-admin write attempts, and allows SCHOOL_ADMIN", async () => {
  const origSchool = db.school.findUnique;
  const origAccess = db.userSchoolAccess.findFirst;
  const origMembership = db.tenantMembership.findUnique;

  try {
    db.school.findUnique = async ({ where }) => ({ id: where?.id, tenantId: "t-1" });
    const svc = new StudentPathwaysService();

    // 1. Cross-school access rejected
    db.userSchoolAccess.findFirst = async () => null;
    await assert.rejects(
      () => svc.assertAuthorizedSchoolAccess({ userId: "u-1", tenantId: "t-1", platformRole: "USER" }, "other-school", false),
      (err) => err?.status === 403
    );

    // 2. Non-admin write rejected
    db.userSchoolAccess.findFirst = async () => ({ id: "acc-1" });
    db.tenantMembership.findUnique = async () => ({
      status: "ACTIVE",
      roleAssignments: [{ schoolId: "s-1", role: { code: "TEACHER" } }],
    });
    await assert.rejects(
      () => svc.assertAuthorizedSchoolAccess({ userId: "u-1", tenantId: "t-1", platformRole: "USER" }, "s-1", true),
      (err) => err?.status === 403
    );

    // 3. SCHOOL_ADMIN write allowed
    db.tenantMembership.findUnique = async () => ({
      status: "ACTIVE",
      roleAssignments: [{ schoolId: "s-1", role: { code: "SCHOOL_ADMIN" } }],
    });
    const ok = await svc.assertAuthorizedSchoolAccess({ userId: "u-1", tenantId: "t-1", platformRole: "USER" }, "s-1", true);
    assert.equal(ok.schoolId, "s-1");
  } finally {
    db.school.findUnique = origSchool;
    db.userSchoolAccess.findFirst = origAccess;
    db.tenantMembership.findUnique = origMembership;
  }
});

import { StudentsService } from "../dist/modules/students/services/students.service.js";

test("StudentsService.createEnrollment & transferEnrollment validate required pathway and persist subjectGroupId + history", async () => {
  const mockRepo = {
    findStudentById: async () => ({ id: "stu-1", schoolId: "s-1" }),
    findActiveEnrollment: async () => null,
    createEnrollment: async () => ({ id: "enr-new" }),
    findCurrentActiveEnrollmentForStudent: async () => ({
      id: "enr-old",
      academicYearId: "ay-1",
      classId: "jss3",
      classArmId: "arm-a",
      campusId: "c-1",
      subjectGroupId: null,
    }),
    transferEnrollment: async () => ({ id: "enr-xfer" }),
  };

  const svc = new StudentsService(mockRepo);
  svc.authorizeSchoolAccess = async () => ({ tenantId: "t-1" });

  const origYear = db.academicYear.findFirst;
  const origClass = db.class.findFirst;
  const origCampus = db.campus.findFirst;
  const origConfig = db.classPathwayConfig.findUnique;
  const origGroup = db.subjectGroup.findFirst;
  const origTx = db.$transaction;

  let persistedPathway = null;
  let historyRecord = null;

  db.academicYear.findFirst = async () => ({ id: "ay-1", status: "ACTIVE" });
  db.class.findFirst = async () => ({ id: "ss1", name: "SS1", status: "ACTIVE" });
  db.campus.findFirst = async () => ({ id: "c-1" });
  db.classPathwayConfig.findUnique = async () => ({ requiresPathway: true });
  db.subjectGroup.findFirst = async () => ({ id: "grp-sci", status: "ACTIVE" });
  db.$transaction = async (fn) =>
    fn({
      studentEnrollment: {
        update: async ({ data }) => {
          persistedPathway = data.subjectGroupId;
          return {};
        },
      },
      studentPathwayHistory: {
        create: async ({ data }) => {
          historyRecord = data;
          return data;
        },
      },
    });

  try {
    // Missing required pathway -> 400
    await assert.rejects(
      () =>
        svc.transferEnrollment("u-1", "s-1", "stu-1", {
          destinationClassId: "ss1",
          destinationCampusId: "c-1",
        }),
      (err) => err?.status === 400
    );

    // Valid pathway -> persisted + history created
    const res = await svc.transferEnrollment("u-1", "s-1", "stu-1", {
      destinationClassId: "ss1",
      destinationCampusId: "c-1",
      subjectGroupId: "grp-sci",
      reason: "Promoted to SS1 Science",
    });
    assert.equal(res.id, "enr-xfer");
    assert.equal(persistedPathway, "grp-sci");
    assert.equal(historyRecord.subjectGroupId, "grp-sci");
  } finally {
    db.academicYear.findFirst = origYear;
    db.class.findFirst = origClass;
    db.campus.findFirst = origCampus;
    db.classPathwayConfig.findUnique = origConfig;
    db.subjectGroup.findFirst = origGroup;
    db.$transaction = origTx;
  }
});

test("getEnrollmentElectives returns ACTIVE and DROPPED records and rejects cross-school enrollment", async () => {
  const origFindEnr = db.studentEnrollment.findFirst;
  const origFindSel = db.studentSubjectSelection.findMany;
  const svc = new StudentPathwaysService();

  try {
    db.studentEnrollment.findFirst = async () => null;
    await assert.rejects(() => svc.getEnrollmentElectives("t-1", "other-s", "enr-1"), (err) => err?.status === 404);

    db.studentEnrollment.findFirst = async () => ({ id: "enr-1" });
    db.studentSubjectSelection.findMany = async () => [
      { id: "sel-1", classSubjectOfferingId: "off-1", status: "ACTIVE" },
      { id: "sel-2", classSubjectOfferingId: "off-2", status: "DROPPED" },
    ];
    const list = await svc.getEnrollmentElectives("t-1", "s-1", "enr-1");
    assert.equal(list.length, 2);
    assert.equal(list[0].status, "ACTIVE");
    assert.equal(list[1].status, "DROPPED");
  } finally {
    db.studentEnrollment.findFirst = origFindEnr;
    db.studentSubjectSelection.findMany = origFindSel;
  }
});

test("assertAuthorizedSchoolAccess resolves tenantId for SUPER_ADMIN without JWT tenantId and enforces tenant/school isolation", async () => {
  const origSchool = db.school.findUnique;
  const origAccess = db.userSchoolAccess.findFirst;
  const origMembership = db.tenantMembership.findUnique;
  const svc = new StudentPathwaysService();

  try {
    db.school.findUnique = async ({ where }) => (where?.id === "s-1" ? { id: "s-1", tenantId: "t-1" } : null);
    db.userSchoolAccess.findFirst = async () => null;
    db.tenantMembership.findUnique = async () => null;

    // Missing userId or schoolId rejected
    await assert.rejects(() => svc.assertAuthorizedSchoolAccess({}, "s-1"), (err) => err?.status === 403);
    await assert.rejects(() => svc.assertAuthorizedSchoolAccess({ userId: "u-1" }, ""), (err) => err?.status === 400);

    // SUPER_ADMIN with no JWT tenantId succeeds and resolves school's tenantId
    const saAuth = await svc.assertAuthorizedSchoolAccess({ userId: "sa-1", platformRole: "SUPER_ADMIN" }, "s-1");
    assert.deepEqual(saAuth, { userId: "sa-1", tenantId: "t-1", schoolId: "s-1" });

    // SUPER_ADMIN with mismatched JWT tenantId is rejected
    await assert.rejects(
      () => svc.assertAuthorizedSchoolAccess({ userId: "sa-1", tenantId: "t-other", platformRole: "SUPER_ADMIN" }, "s-1"),
      (err) => err?.status === 403
    );

    // Regular user without school access or cross-tenant is rejected
    await assert.rejects(
      () => svc.assertAuthorizedSchoolAccess({ userId: "u-1", tenantId: "t-1" }, "s-1"),
      (err) => err?.status === 403
    );
    await assert.rejects(
      () => svc.assertAuthorizedSchoolAccess({ userId: "u-1", tenantId: "t-other" }, "s-1"),
      (err) => err?.status === 403
    );
  } finally {
    db.school.findUnique = origSchool;
    db.userSchoolAccess.findFirst = origAccess;
    db.tenantMembership.findUnique = origMembership;
  }
});
