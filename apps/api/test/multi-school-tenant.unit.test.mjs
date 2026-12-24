import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import { db } from "@schoolos/database";
import { ProvisionSchoolInTenantDto } from "../dist/modules/platform-schools/dto/platform-schools.dto.js";
import { PlatformSchoolsService } from "../dist/modules/platform-schools/services/platform-schools.service.js";

function createService(emailCalls = []) {
  const emailService = {
    sendEmail: async (payload) => {
      emailCalls.push(payload);
      return { provider: "mock", messageId: "msg-1" };
    },
  };
  return new PlatformSchoolsService(emailService);
}

const baseDto = {
  schoolName: "Orkridge Secondary School",
  schoolCode: "OSS",
  primaryCampusName: "Main Campus",
  primaryCampusCode: "OSS-MAIN",
  adminFirstName: "Ada",
  adminLastName: "Obi",
  adminEmail: "ada@orkridge.edu",
};

function computeHash(tenantId, dto) {
  return crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        tenantId,
        schoolName: dto.schoolName.trim(),
        schoolCode: dto.schoolCode.trim().toUpperCase(),
        primaryCampusName: dto.primaryCampusName.trim(),
        primaryCampusCode: dto.primaryCampusCode.trim().toUpperCase(),
        adminEmail: dto.adminEmail.trim().toLowerCase(),
        adminFirstName: dto.adminFirstName.trim(),
        adminLastName: dto.adminLastName.trim(),
      })
    )
    .digest("hex");
}

test("renameTenant rejects non-SUPER_ADMIN callers", async () => {
  const origFindUser = db.user.findUnique;
  db.user.findUnique = async () => ({ id: "u-1", platformRole: "USER", isActive: true, isSuspended: false });
  try {
    const svc = createService();
    await assert.rejects(
      () => svc.renameTenant("u-1", "t-1", { tenantName: "Orkridge Education Group" }),
      (err) => err?.status === 403
    );
  } finally {
    db.user.findUnique = origFindUser;
  }
});

test("renameTenant validates name, updates tenant, and writes SecurityAuditLog", async () => {
  const origFindUser = db.user.findUnique;
  const origFindTenant = db.tenant.findUnique;
  const origTx = db.$transaction;
  let auditCreated = null;

  db.user.findUnique = async () => ({ id: "sa-1", platformRole: "SUPER_ADMIN", isActive: true, isSuspended: false });
  db.tenant.findUnique = async () => ({ id: "t-1", name: "Orkridge International Academy", slug: "orkridge", status: "ACTIVE" });
  db.$transaction = async (fn) =>
    fn({
      tenant: {
        update: async ({ data }) => ({ id: "t-1", name: data.name, slug: "orkridge", status: "ACTIVE", updatedAt: new Date() }),
      },
      securityAuditLog: {
        create: async ({ data }) => {
          auditCreated = data;
          return data;
        },
      },
    });

  try {
    const svc = createService();
    await assert.rejects(() => svc.renameTenant("sa-1", "t-1", { tenantName: "A" }), (err) => err?.status === 400);
    const res = await svc.renameTenant("sa-1", "t-1", { tenantName: "Orkridge Education Group" });
    assert.equal(res.name, "Orkridge Education Group");
    assert.equal(auditCreated.resource, "platform.tenant.t-1.rename");
    assert.equal(auditCreated.metadata.previousName, "Orkridge International Academy");
    assert.equal(auditCreated.metadata.newName, "Orkridge Education Group");
  } finally {
    db.user.findUnique = origFindUser;
    db.tenant.findUnique = origFindTenant;
    db.$transaction = origTx;
  }
});

test("provisionSchoolInTenant rejects nonexistent or inactive tenant and duplicate schoolCode", async () => {
  const origFindUser = db.user.findUnique;
  const origTx = db.$transaction;

  db.user.findUnique = async () => ({ id: "sa-1", platformRole: "SUPER_ADMIN", isActive: true, isSuspended: false });
  const svc = createService();

  try {
    db.$transaction = async (fn) => fn({ tenant: { findUnique: async () => null } });
    await assert.rejects(() => svc.provisionSchoolInTenant("sa-1", "missing-t", baseDto), (err) => err?.status === 404);

    db.$transaction = async (fn) =>
      fn({ tenant: { findUnique: async () => ({ id: "t-1", name: "Orkridge", slug: "orkridge", status: "SUSPENDED" }) } });
    await assert.rejects(() => svc.provisionSchoolInTenant("sa-1", "t-1", baseDto), (err) => err?.status === 409);

    db.$transaction = async (fn) =>
      fn({
        tenant: { findUnique: async () => ({ id: "t-1", name: "Orkridge", slug: "orkridge", status: "ACTIVE" }) },
        school: { findUnique: async () => ({ id: "existing-s" }) },
      });
    await assert.rejects(() => svc.provisionSchoolInTenant("sa-1", "t-1", baseDto), (err) => err?.status === 409);
  } finally {
    db.user.findUnique = origFindUser;
    db.$transaction = origTx;
  }
});

test("provisionSchoolInTenant reuses tenant role & active membership without creating duplicate invitation", async () => {
  const origFindUser = db.user.findUnique;
  const origTx = db.$transaction;
  let invitationCreated = false;
  let memberRoleAssigned = null;
  let schoolAccessCreated = null;

  db.user.findUnique = async () => ({ id: "sa-1", platformRole: "SUPER_ADMIN", isActive: true, isSuspended: false });
  db.$transaction = async (fn) =>
    fn({
      tenant: { findUnique: async () => ({ id: "t-1", name: "Orkridge Education Group", slug: "orkridge", status: "ACTIVE" }) },
      school: {
        findUnique: async () => null,
        findFirst: async () => ({ id: "s-2", tenantId: "t-1" }),
        create: async ({ data }) => ({ id: "s-2", ...data }),
      },
      campus: { create: async ({ data }) => ({ id: "c-2", ...data }) },
      role: { findUnique: async () => ({ id: "role-sa" }) },
      user: { findUnique: async () => ({ id: "u-admin", email: "ada@orkridge.edu", passwordHash: "hash", isActive: true, isSuspended: false }) },
      tenantMembership: { findUnique: async () => ({ id: "mem-1", status: "ACTIVE" }) },
      memberRoleAssignment: {
        findFirst: async () => null,
        create: async ({ data }) => {
          memberRoleAssigned = data;
          return data;
        },
      },
      userSchoolAccess: {
        create: async ({ data }) => {
          schoolAccessCreated = data;
          return data;
        },
      },
      portalInvitation: {
        create: async () => {
          invitationCreated = true;
          return { id: "inv-1" };
        },
      },
      securityAuditLog: { create: async ({ data }) => data },
    });

  try {
    const svc = createService();
    const res = await svc.provisionSchoolInTenant("sa-1", "t-1", baseDto);
    assert.equal(res.school.id, "s-2");
    assert.equal(res.invitationSent, false);
    assert.equal(invitationCreated, false);
    assert.equal(memberRoleAssigned.schoolId, "s-2");
    assert.equal(schoolAccessCreated.schoolId, "s-2");
    assert.equal(schoolAccessCreated.tenantId, "t-1");
  } finally {
    db.user.findUnique = origFindUser;
    db.$transaction = origTx;
  }
});

test("provisionSchoolInTenant creates invitation for inactive membership and delivers email only after commit", async () => {
  const origFindUser = db.user.findUnique;
  const origTx = db.$transaction;
  const origInvUpdate = db.portalInvitation.update;
  const origAuditCreate = db.securityAuditLog.create;
  const emailCalls = [];
  let txCommitted = false;

  db.user.findUnique = async () => ({ id: "sa-1", platformRole: "SUPER_ADMIN", isActive: true, isSuspended: false });
  db.portalInvitation.update = async () => ({});
  db.securityAuditLog.create = async () => ({});
  db.$transaction = async (fn) => {
    const res = await fn({
      tenant: { findUnique: async () => ({ id: "t-1", name: "Orkridge Education Group", slug: "orkridge", status: "ACTIVE" }) },
      school: {
        findUnique: async () => null,
        findFirst: async () => ({ id: "s-2", tenantId: "t-1" }),
        create: async ({ data }) => ({ id: "s-2", ...data }),
      },
      campus: { create: async ({ data }) => ({ id: "c-2", ...data }) },
      role: { findUnique: async () => ({ id: "role-sa" }) },
      user: { findUnique: async () => ({ id: "u-inv", email: "ada@orkridge.edu", passwordHash: "", isActive: false, isSuspended: false }) },
      tenantMembership: { findUnique: async () => ({ id: "mem-1", status: "INVITED" }) },
      memberRoleAssignment: { findFirst: async () => null, create: async ({ data }) => data },
      userSchoolAccess: { create: async ({ data }) => data },
      portalInvitation: { create: async () => ({ id: "inv-1" }) },
      securityAuditLog: { create: async ({ data }) => data },
    });
    assert.equal(emailCalls.length, 0);
    txCommitted = true;
    return res;
  };

  try {
    const svc = createService(emailCalls);
    const deliveryCalls = [];
    svc.deliverSchoolAdminInvitation = async (...args) => {
      assert.equal(txCommitted, true);
      deliveryCalls.push(args);
    };
    const res = await svc.provisionSchoolInTenant("sa-1", "t-1", baseDto);
    assert.equal(txCommitted, true);
    assert.equal(res.invitationSent, true);
    assert.equal(deliveryCalls.length, 1);
  } finally {
    db.user.findUnique = origFindUser;
    db.$transaction = origTx;
    db.portalInvitation.update = origInvUpdate;
    db.securityAuditLog.create = origAuditCreate;
  }
});

test("provisionSchoolInTenant propagates transaction rollback without sending invitation email", async () => {
  const origFindUser = db.user.findUnique;
  const origTx = db.$transaction;
  const emailCalls = [];

  db.user.findUnique = async () => ({ id: "sa-1", platformRole: "SUPER_ADMIN", isActive: true, isSuspended: false });
  db.$transaction = async () => {
    throw new Error("Simulated DB failure");
  };

  try {
    const svc = createService(emailCalls);
    await assert.rejects(() => svc.provisionSchoolInTenant("sa-1", "t-1", baseDto), /Simulated DB failure/);
    assert.equal(emailCalls.length, 0);
  } finally {
    db.user.findUnique = origFindUser;
    db.$transaction = origTx;
  }
});

test("provisionSchoolInTenant honors idempotencyKey replay with campus, rejects changed payload (409), and handles P2002 race", async () => {
  const origFindUser = db.user.findUnique;
  const origFindRecord = db.platformProvisioningRequest.findUnique;
  const origFindTenant = db.tenant.findUnique;
  const origFindSchool = db.school.findUnique;
  const origFindCampus = db.campus.findFirst;
  const origTx = db.$transaction;

  const key = "11111111-1111-4111-8111-111111111111";
  const hash = computeHash("t-1", baseDto);

  db.user.findUnique = async () => ({ id: "sa-1", platformRole: "SUPER_ADMIN", isActive: true, isSuspended: false });
  db.tenant.findUnique = async () => ({ id: "t-1", name: "Orkridge Education Group", slug: "orkridge" });
  db.school.findUnique = async () => ({ id: "s-2", name: "Orkridge Secondary School", code: "OSS" });
  db.campus.findFirst = async () => ({ id: "c-2", name: "Main Campus", code: "OSS-MAIN" });

  try {
    const svc = createService();

    // 1. Same key, same payload -> replay with campus
    db.platformProvisioningRequest.findUnique = async () => ({
      id: "rec-1",
      status: "COMPLETED",
      schoolId: "s-2",
      requestHash: hash,
    });
    const replay = await svc.provisionSchoolInTenant("sa-1", "t-1", { ...baseDto, idempotencyKey: key });
    assert.equal(replay.alreadyProvisioned, true);
    assert.equal(replay.school.id, "s-2");
    assert.equal(replay.campus.id, "c-2");

    // 2. Same key, changed payload -> 409 Conflict
    await assert.rejects(
      () => svc.provisionSchoolInTenant("sa-1", "t-1", { ...baseDto, schoolName: "Changed Name", idempotencyKey: key }),
      (err) => err?.status === 409
    );

    // 3. Concurrent P2002 race -> falls back to completed replay
    let calls = 0;
    db.platformProvisioningRequest.findUnique = async () => {
      calls += 1;
      return calls === 1 ? null : { id: "rec-1", status: "COMPLETED", schoolId: "s-2", requestHash: hash };
    };
    db.$transaction = async () => {
      const e = new Error("Unique constraint failed");
      e.code = "P2002";
      throw e;
    };
    const raceReplay = await svc.provisionSchoolInTenant("sa-1", "t-1", { ...baseDto, idempotencyKey: key });
    assert.equal(raceReplay.alreadyProvisioned, true);
    assert.equal(raceReplay.campus.id, "c-2");
  } finally {
    db.user.findUnique = origFindUser;
    db.platformProvisioningRequest.findUnique = origFindRecord;
    db.tenant.findUnique = origFindTenant;
    db.school.findUnique = origFindSchool;
    db.campus.findFirst = origFindCampus;
    db.$transaction = origTx;
  }
});

test("ProvisionSchoolInTenantDto trims schoolCode & primaryCampusCode and rejects invalid characters", () => {
  const valid = plainToInstance(ProvisionSchoolInTenantDto, {
    ...baseDto,
    schoolCode: "  ORK1-SEC  ",
    primaryCampusCode: " ORK1-SEC-MAIN ",
  });
  assert.equal(valid.schoolCode, "ORK1-SEC");
  assert.equal(valid.primaryCampusCode, "ORK1-SEC-MAIN");
  assert.equal(validateSync(valid).length, 0);

  const invalid = plainToInstance(ProvisionSchoolInTenantDto, {
    ...baseDto,
    schoolCode: "ORK1 SEC!",
    primaryCampusCode: "ORK1–SEC–MAIN",
  });
  const errors = validateSync(invalid);
  assert.equal(errors.length, 2);
});
