import test from "node:test";
import assert from "node:assert/strict";
import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { db } from "@schoolos/database";
import {
  StaffService,
  ALLOWED_STAFF_ACTIVATION_ROLES,
  PRIVILEGED_STAFF_ACTIVATION_BLOCKED_ROLES,
  validateStaffActivationRole,
} from "../dist/modules/staff/services/staff.service.js";

function makeStaffService({
  staffRecord = {
    id: "stf-1",
    tenantId: "ten-1",
    schoolId: "sch-1",
    primaryCampusId: "cmp-1",
    staffNumber: "SOAT/STF/0009",
    firstName: "Bukola",
    lastName: "Rowaiye",
    designation: "Bursar",
    staffType: "ADMINISTRATIVE",
    userId: null,
    email: null,
    campusAllocations: [],
    school: { name: "SchoolOS Access Test Academy" },
    primaryCampus: { name: "Access Test Main Campus" },
  },
  authorizeImpl = null,
} = {}) {
  const staffRepo = {
    findById: async () => staffRecord,
    create: async (data) => ({ id: "stf-new", ...data }),
    findByEmail: async () => null,
    countBySchool: async () => 5,
  };
  const svc = new StaffService(staffRepo);
  svc.authorizeStaffAccess =
    authorizeImpl ??
    (async () => ({
      tenantId: "ten-1",
      schoolId: "sch-1",
      isCampusRestricted: false,
      authorizedCampusId: null,
    }));
  return svc;
}

test("1. Strict allowlist supports TEACHER, BURSAR, ACCOUNTANT and blocks privileged admin roles", () => {
  assert.deepEqual([...ALLOWED_STAFF_ACTIVATION_ROLES], ["TEACHER", "BURSAR", "ACCOUNTANT"]);
  for (const role of ALLOWED_STAFF_ACTIVATION_ROLES) {
    assert.equal(validateStaffActivationRole(role), role);
  }
  for (const adminRole of PRIVILEGED_STAFF_ACTIVATION_BLOCKED_ROLES) {
    assert.throws(() => validateStaffActivationRole(adminRole), ForbiddenException);
  }
  for (const unsupported of ["LIBRARIAN", "NURSE", "ICT_OFFICER", "", "   "]) {
    assert.throws(() => validateStaffActivationRole(unsupported), BadRequestException);
  }
});

test("2. BURSAR, ACCOUNTANT, and TEACHER invitations store and return exact approved roleCode", async () => {
  for (const roleCode of ["BURSAR", "ACCOUNTANT", "TEACHER"]) {
    let createdAuditRole = null;
    const origUserFind = db.user.findUnique;
    const origStaffFind = db.staffProfile.findFirst;
    const origRoleFind = db.role.findFirst;
    const origInviteUpdateMany = db.portalInvitation.updateMany;
    const origInviteCreate = db.portalInvitation.create;
    const origAuditCreate = db.securityAuditLog.create;

    db.user.findUnique = async () => null;
    db.staffProfile.findFirst = async () => null;
    db.role.findFirst = async ({ where }) =>
      where.tenantId === "ten-1" ? { id: `role-${roleCode}`, code: roleCode } : null;
    db.portalInvitation.updateMany = async () => ({ count: 0 });
    db.portalInvitation.create = async ({ data }) => ({
      id: `inv-${roleCode}`,
      ...data,
    });
    db.securityAuditLog.create = async ({ data }) => {
      createdAuditRole = data.metadata.roleCode;
      return data;
    };

    try {
      const svc = makeStaffService();
      const result = await svc.createStaffInvitation("usr-admin", "sch-1", "stf-1", {
        nominatedEmail: `${roleCode.toLowerCase()}@soat.test`,
        roleCode,
      });
      assert.equal(result.roleCode, roleCode);
      assert.equal(createdAuditRole, roleCode);
    } finally {
      db.user.findUnique = origUserFind;
      db.staffProfile.findFirst = origStaffFind;
      db.role.findFirst = origRoleFind;
      db.portalInvitation.updateMany = origInviteUpdateMany;
      db.portalInvitation.create = origInviteCreate;
      db.securityAuditLog.create = origAuditCreate;
    }
  }
});

test("3. Invitation acceptance assigns exact approved role (BURSAR / ACCOUNTANT / TEACHER) and never silently substitutes", async () => {
  for (const approvedRole of ["BURSAR", "ACCOUNTANT", "TEACHER"]) {
    let assignedRoleId = null;
    let loggedRole = null;

    const origTransaction = db.$transaction;
    db.$transaction = async (cb) => {
      const tx = {
        portalInvitation: {
          findUnique: async () => ({
            id: `inv-${approvedRole}`,
            targetType: "STAFF",
            targetRecordId: "stf-1",
            status: "PENDING",
            expiresAt: new Date(Date.now() + 60_000),
            recipientEmail: "staff@soat.test",
          }),
          update: async () => ({}),
        },
        staffProfile: {
          findUnique: async () => ({
            id: "stf-1",
            tenantId: "ten-1",
            schoolId: "sch-1",
            primaryCampusId: "cmp-1",
            staffNumber: "SOAT/STF/0009",
            firstName: "Bukola",
            lastName: "Rowaiye",
            userId: null,
            school: { name: "SOAT" },
            primaryCampus: { name: "Main Campus" },
          }),
          findFirst: async () => null,
          update: async () => ({}),
        },
        user: {
          findUnique: async () => null,
          create: async ({ data }) => ({ id: "usr-new", ...data }),
        },
        securityAuditLog: {
          findMany: async () => [
            { metadata: { invitationId: `inv-${approvedRole}`, roleCode: approvedRole } },
          ],
          create: async ({ data }) => {
            loggedRole = data.metadata.roleAssigned;
            return data;
          },
        },
        role: {
          findFirst: async ({ where }) =>
            where.tenantId === "ten-1" && where.code === approvedRole
              ? { id: `role-id-${approvedRole}`, code: approvedRole }
              : null,
        },
        tenantMembership: {
          create: async () => ({ id: "mem-1" }),
        },
        memberRoleAssignment: {
          create: async ({ data }) => {
            assignedRoleId = data.roleId;
            return data;
          },
        },
        userSchoolAccess: {
          create: async () => ({}),
        },
      };
      return cb(tx);
    };

    try {
      const svc = makeStaffService();
      const res = await svc.activateStaffInvitation({
        token: "raw-valid-token",
        password: "StrongPassword2026!",
      });
      assert.equal(res.success, true);
      assert.equal(res.roleAssigned, approvedRole);
      assert.equal(assignedRoleId, `role-id-${approvedRole}`);
      assert.equal(loggedRole, approvedRole);
    } finally {
      db.$transaction = origTransaction;
    }
  }
});

test("4. School, tenant, and campus isolation are enforced on createStaffInvitation", async () => {
  const crossSchoolSvc = makeStaffService({
    authorizeImpl: async () => {
      throw new ForbiddenException("Access denied to school");
    },
  });
  await assert.rejects(
    () =>
      crossSchoolSvc.createStaffInvitation("usr-other-admin", "sch-other", "stf-1", {
        nominatedEmail: "bursar@soat.test",
        roleCode: "BURSAR",
      }),
    ForbiddenException
  );

  const crossCampusSvc = makeStaffService({
    staffRecord: {
      id: "stf-1",
      primaryCampusId: "cmp-2",
      campusAllocations: [],
    },
    authorizeImpl: async () => ({
      tenantId: "ten-1",
      schoolId: "sch-1",
      isCampusRestricted: true,
      authorizedCampusId: "cmp-1",
    }),
  });
  await assert.rejects(
    () =>
      crossCampusSvc.createStaffInvitation("usr-campus-admin", "sch-1", "stf-1", {
        nominatedEmail: "bursar@soat.test",
        roleCode: "BURSAR",
      }),
    ForbiddenException
  );
});

test("5. Staff registration supports any designation without requiring portal activation", async () => {
  const origCampusFind = db.campus.findFirst;
  let createdPayload = null;
  db.campus.findFirst = async () => ({
    id: "cmp-1",
    schoolId: "sch-1",
    tenantId: "ten-1",
    school: { code: "SOAT" },
  });

  try {
    const staffRepo = {
      findByEmailInTenant: async () => null,
      countBySchool: async () => 10,
      generateStaffNumber: async () => "SOAT/STF/0011",
      transaction: async (cb) =>
        cb({
          staffProfile: {
            findFirst: async () => null,
            findUnique: async () => ({ id: "stf-lib", ...createdPayload }),
            count: async () => 10,
            create: async ({ data }) => {
              createdPayload = data;
              return { id: "stf-lib", ...data };
            },
          },
          staffCampusAllocation: { create: async () => ({}) },
          staffStatusHistory: { create: async () => ({}) },
          securityAuditLog: { create: async () => ({}) },
        }),
    };
    const svc = new StaffService(staffRepo);
    svc.authorizeStaffAccess = async () => ({
      tenantId: "ten-1",
      schoolId: "sch-1",
      school: { code: "SOAT" },
      isCampusRestricted: false,
      authorizedCampusId: null,
    });

    const res = await svc.registerStaff("usr-admin", "sch-1", {
      firstName: "Aisha",
      lastName: "Bello",
      staffType: "NON_TEACHING",
      designation: "Librarian",
      primaryCampusId: "cmp-1",
      dateOfBirth: "1990-05-10",
      joiningDate: "2026-10-01",
    });
    assert.equal(createdPayload.designation, "Librarian");
    assert.equal(res.designation, "Librarian");
    assert.equal(res.userId ?? null, null);
  } finally {
    db.campus.findFirst = origCampusFind;
  }
});

test("6. Missing BURSAR or ACCOUNTANT role fails safely without auto-creating roles or falling back to TEACHER", async () => {
  const origUserFind = db.user.findUnique;
  const origStaffFind = db.staffProfile.findFirst;
  const origRoleFind = db.role.findFirst;
  let roleCreateCalled = false;
  const origRoleCreate = db.role.create;

  db.user.findUnique = async () => null;
  db.staffProfile.findFirst = async () => null;
  db.role.findFirst = async ({ where }) =>
    // Simulate TEACHER provisioned, but BURSAR and ACCOUNTANT not provisioned
    where.tenantId === "ten-1" && where.code === "TEACHER"
      ? { id: "role-TEACHER", code: "TEACHER" }
      : null;
  db.role.create = async () => {
    roleCreateCalled = true;
    throw new Error("role.create must never be called during staff invitation");
  };

  try {
    const svc = makeStaffService();
    for (const missingRole of ["BURSAR", "ACCOUNTANT"]) {
      await assert.rejects(
        () =>
          svc.createStaffInvitation("usr-admin", "sch-1", "stf-1", {
            nominatedEmail: `${missingRole.toLowerCase()}@soat.test`,
            roleCode: missingRole,
          }),
        (err) => err instanceof BadRequestException && /not provisioned/i.test(err.message)
      );
    }
    assert.equal(roleCreateCalled, false);
  } finally {
    db.user.findUnique = origUserFind;
    db.staffProfile.findFirst = origStaffFind;
    db.role.findFirst = origRoleFind;
    db.role.create = origRoleCreate;
  }
});
