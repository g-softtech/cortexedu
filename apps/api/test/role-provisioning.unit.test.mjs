import test from "node:test";
import assert from "node:assert/strict";
import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { db } from "@schoolos/database";
import {
  RoleProvisioningService,
  PRIVILEGED_SYSTEM_ROLES,
  validateProvisionableRoleCode,
} from "../dist/modules/identity/services/role-provisioning.service.js";
import { StaffService } from "../dist/modules/staff/services/staff.service.js";

test("1. Authorization and tenant/school/campus isolation", async () => {
  const origSchoolFind = db.school.findUnique;
  const origUserFind = db.user.findUnique;

  try {
    const svc = new RoleProvisioningService();
    db.school.findUnique = async () => ({
      id: "sch-1",
      tenantId: "ten-1",
      name: "SOAT",
      code: "SOAT",
    });

    // Cross-tenant user rejected
    db.user.findUnique = async () => ({
      id: "usr-other",
      platformRole: "USER",
      isActive: true,
      tenantMemberships: [],
      schoolAccess: [],
    });
    await assert.rejects(
      () => svc.authorizeRoleProvisioningAccess("usr-other", "sch-1"),
      ForbiddenException
    );

    // BURSAR / ACCOUNTANT / TEACHER rejected
    for (const nonAdminRole of ["BURSAR", "ACCOUNTANT", "TEACHER"]) {
      db.user.findUnique = async () => ({
        id: "usr-op",
        platformRole: "USER",
        isActive: true,
        tenantMemberships: [{ roleAssignments: [{ role: { code: nonAdminRole } }] }],
        schoolAccess: [{ campusId: null }],
      });
      await assert.rejects(
        () => svc.authorizeRoleProvisioningAccess("usr-op", "sch-1"),
        ForbiddenException
      );
    }

    // Campus-restricted SCHOOL_ADMIN rejected
    db.user.findUnique = async () => ({
      id: "usr-campus-admin",
      platformRole: "USER",
      isActive: true,
      tenantMemberships: [{ roleAssignments: [{ role: { code: "SCHOOL_ADMIN" } }] }],
      schoolAccess: [{ campusId: "cmp-1" }],
    });
    await assert.rejects(
      () => svc.authorizeRoleProvisioningAccess("usr-campus-admin", "sch-1"),
      (err) => err instanceof ForbiddenException && /Campus-restricted/i.test(err.message)
    );

    // School-wide SCHOOL_ADMIN, TENANT_ADMIN, SUPER_ADMIN allowed
    for (const [platformRole, membershipRole] of [
      ["USER", "SCHOOL_ADMIN"],
      ["USER", "TENANT_ADMIN"],
      ["SUPER_ADMIN", null],
    ]) {
      db.user.findUnique = async () => ({
        id: "usr-admin",
        platformRole,
        isActive: true,
        tenantMemberships: membershipRole
          ? [{ roleAssignments: [{ role: { code: membershipRole } }] }]
          : [],
        schoolAccess: [{ campusId: null }],
      });
      const auth = await svc.authorizeRoleProvisioningAccess("usr-admin", "sch-1");
      assert.equal(auth.tenantId, "ten-1");
      assert.equal(auth.schoolId, "sch-1");
    }
  } finally {
    db.school.findUnique = origSchoolFind;
    db.user.findUnique = origUserFind;
  }
});

test("2. Privileged-role rejection and unsupported role rejection", () => {
  for (const adminRole of PRIVILEGED_SYSTEM_ROLES) {
    assert.throws(() => validateProvisionableRoleCode(adminRole), ForbiddenException);
  }
  assert.throws(() => validateProvisionableRoleCode("LIBRARIAN"), BadRequestException);
  assert.throws(() => validateProvisionableRoleCode(""), BadRequestException);
});

test("3. Idempotency, custom-role conflict detection, and no modification of existing TEACHER", async () => {
  const origTx = db.$transaction;
  const origAuditCreate = db.securityAuditLog.create;
  let updateCalled = false;
  const createdRoles = [];
  const txAuditWrites = [];
  const outsideAuditWrites = [];

  db.securityAuditLog.create = async ({ data }) => {
    outsideAuditWrites.push(data);
    return data;
  };

  try {
    const svc = new RoleProvisioningService();
    svc.authorizeRoleProvisioningAccess = async () => ({
      userId: "usr-admin",
      tenantId: "ten-1",
      schoolId: "sch-1",
      schoolName: "SOAT",
      roleCodes: ["SCHOOL_ADMIN"],
      isCampusRestricted: false,
    });

    // Idempotent: TEACHER already exists as isSystem: true, BURSAR does not exist
    db.$transaction = async (cb) =>
      cb({
        role: {
          findFirst: async ({ where }) =>
            where.code === "TEACHER"
              ? { id: "role-teacher", code: "TEACHER", isSystem: true }
              : null,
          create: async ({ data }) => {
            createdRoles.push(data.code);
            return { id: `role-${data.code}`, ...data };
          },
          update: async () => {
            updateCalled = true;
            return {};
          },
        },
        securityAuditLog: {
          create: async ({ data }) => {
            txAuditWrites.push(data);
            return data;
          },
        },
      });

    const res = await svc.provisionOperationalRoles("usr-admin", "sch-1", [
      "TEACHER",
      "BURSAR",
      "BURSAR", // duplicate in payload
    ]);
    assert.equal(updateCalled, false);
    assert.deepEqual(createdRoles, ["BURSAR"]);
    assert.equal(res.results[0].outcome, "ALREADY_PROVISIONED");
    assert.equal(res.results[1].outcome, "PROVISIONED");
    assert.equal(txAuditWrites.length, 2);
    assert.equal(txAuditWrites[0].action, "ROLE_PROVISIONED");
    assert.equal(txAuditWrites[0].metadata.outcome, "ALREADY_PROVISIONED");
    assert.equal(txAuditWrites[1].action, "ROLE_PROVISIONED");
    assert.equal(txAuditWrites[1].metadata.outcome, "PROVISIONED");

    // Custom role conflict: BURSAR exists with isSystem: false -> persists CONFLICT outside rolled-back tx
    db.$transaction = async (cb) =>
      cb({
        role: {
          findFirst: async () => ({ id: "custom-bursar", code: "BURSAR", isSystem: false }),
          create: async () => {
            throw new Error("Must not create over custom role");
          },
        },
        securityAuditLog: {
          create: async () => ({}),
        },
      });

    await assert.rejects(
      () => svc.provisionOperationalRoles("usr-admin", "sch-1", ["BURSAR"]),
      ConflictException
    );
    assert.equal(outsideAuditWrites.length, 1);
    assert.equal(outsideAuditWrites[0].action, "ROLE_PROVISIONED");
    assert.equal(outsideAuditWrites[0].metadata.outcome, "CONFLICT");
    assert.equal(outsideAuditWrites[0].metadata.roleId, null);

    // Rejected privileged role attempt -> persists REJECTED and audit error never conceals ForbiddenException
    db.securityAuditLog.create = async () => {
      throw new Error("Transient audit failure");
    };
    await assert.rejects(
      () => svc.provisionOperationalRoles("usr-admin", "sch-1", ["SCHOOL_ADMIN"]),
      ForbiddenException
    );
  } finally {
    db.$transaction = origTx;
    db.securityAuditLog.create = origAuditCreate;
  }
});

test("4. Distinct ROLE_PROVISIONED audit event, least privilege (no Permission writes), and separation from role assignment", async () => {
  const origTx = db.$transaction;
  const origPermCreate = db.permission.create;
  const origAssignCreate = db.memberRoleAssignment.create;
  let permWriteCalled = false;
  let assignmentCalled = false;
  const emittedEvents = [];
  const txAuditWrites = [];

  db.permission.create = async () => {
    permWriteCalled = true;
    return {};
  };
  db.memberRoleAssignment.create = async () => {
    assignmentCalled = true;
    return {};
  };

  try {
    const svc = new RoleProvisioningService();
    svc.authorizeRoleProvisioningAccess = async () => ({
      userId: "usr-admin-1",
      tenantId: "ten-soat",
      schoolId: "sch-soat",
      schoolName: "SOAT",
      roleCodes: ["SCHOOL_ADMIN"],
      isCampusRestricted: false,
    });
    svc.emitAuditEvent = (evt) => emittedEvents.push(evt);

    db.$transaction = async (cb) =>
      cb({
        role: {
          findFirst: async () => null,
          create: async ({ data }) => ({ id: `role-${data.code}`, ...data }),
        },
        securityAuditLog: {
          create: async ({ data }) => {
            txAuditWrites.push(data);
            return data;
          },
        },
      });

    const res = await svc.provisionOperationalRoles(
      "usr-admin-1",
      "sch-soat",
      ["BURSAR", "ACCOUNTANT"],
      { ip: "127.0.0.1", userAgent: "test-agent" }
    );

    assert.equal(permWriteCalled, false);
    assert.equal(assignmentCalled, false);
    assert.equal(res.auditEvents.length, 2);
    assert.equal(txAuditWrites.length, 2);
    for (const row of txAuditWrites) {
      assert.equal(row.action, "ROLE_PROVISIONED");
      assert.equal(row.userId, "usr-admin-1");
      assert.equal(row.tenantId, "ten-soat");
      assert.equal(row.metadata.outcome, "PROVISIONED");
      assert.deepEqual(row.metadata.permissionLinks, []);
    }
    for (const evt of emittedEvents) {
      assert.equal(evt.eventType, "ROLE_PROVISIONED");
      assert.notEqual(evt.eventType, "ROLE_ASSIGNED");
      assert.notEqual(evt.eventType, "MEMBERSHIP_CREATED");
      assert.equal(evt.actorUserId, "usr-admin-1");
      assert.equal(evt.tenantId, "ten-soat");
      assert.equal(evt.outcome, "PROVISIONED");
      assert.ok(evt.timestamp);
      assert.deepEqual(evt.permissionLinks, []);
    }
  } finally {
    db.$transaction = origTx;
    db.permission.create = origPermCreate;
    db.memberRoleAssignment.create = origAssignCreate;
  }
});

test("5. Staff activation becomes available only after legitimate BURSAR provisioning", async () => {
  const origUserFind = db.user.findUnique;
  const origStaffFind = db.staffProfile.findFirst;
  const origRoleFind = db.role.findFirst;
  const origInviteUpdateMany = db.portalInvitation.updateMany;
  const origInviteCreate = db.portalInvitation.create;
  const origAuditCreate = db.securityAuditLog.create;

  let bursarProvisioned = false;

  db.user.findUnique = async () => null;
  db.staffProfile.findFirst = async () => null;
  db.role.findFirst = async ({ where }) =>
    bursarProvisioned && where.tenantId === "ten-1" && where.code === "BURSAR"
      ? { id: "role-bursar", code: "BURSAR", isSystem: true }
      : null;
  db.portalInvitation.updateMany = async () => ({ count: 0 });
  db.portalInvitation.create = async ({ data }) => ({ id: "inv-1", ...data });
  db.securityAuditLog.create = async ({ data }) => data;

  try {
    const staffSvc = new StaffService({
      findById: async () => ({
        id: "stf-bursar",
        tenantId: "ten-1",
        schoolId: "sch-1",
        primaryCampusId: "cmp-1",
        userId: null,
        campusAllocations: [],
      }),
    });
    staffSvc.authorizeStaffAccess = async () => ({
      tenantId: "ten-1",
      schoolId: "sch-1",
      isCampusRestricted: false,
      authorizedCampusId: null,
    });

    // Before provisioning: blocked
    await assert.rejects(
      () =>
        staffSvc.createStaffInvitation("usr-admin", "sch-1", "stf-bursar", {
          nominatedEmail: "bursar@soat.test",
          roleCode: "BURSAR",
        }),
      BadRequestException
    );

    // After provisioning: allowed
    bursarProvisioned = true;
    const invite = await staffSvc.createStaffInvitation("usr-admin", "sch-1", "stf-bursar", {
      nominatedEmail: "bursar@soat.test",
      roleCode: "BURSAR",
    });
    assert.equal(invite.roleCode, "BURSAR");
  } finally {
    db.user.findUnique = origUserFind;
    db.staffProfile.findFirst = origStaffFind;
    db.role.findFirst = origRoleFind;
    db.portalInvitation.updateMany = origInviteUpdateMany;
    db.portalInvitation.create = origInviteCreate;
    db.securityAuditLog.create = origAuditCreate;
  }
});
