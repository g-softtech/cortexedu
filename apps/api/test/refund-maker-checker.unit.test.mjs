import test from "node:test";
import assert from "node:assert/strict";
import { ForbiddenException } from "@nestjs/common";
import { db } from "@schoolos/database";
import {
  RefundsService,
  assertRefundMakerCheckerPolicy,
  getFinanceAuthorityRank,
} from "../dist/modules/finance/services/refunds.service.js";

function makeRefundRecord(overrides = {}) {
  return {
    id: "rfd-1",
    refundNumber: "RFD-2026-000001",
    tenantId: "ten-1",
    schoolId: "sch-1",
    campusId: "cmp-1",
    paymentId: "pmt-1",
    invoiceId: "inv-1",
    studentId: "stu-1",
    refundAmount: 40000,
    status: "REQUESTED",
    requestedById: "usr-maker",
    ...overrides,
  };
}

function makeRefundsService({
  refund = makeRefundRecord(),
  callerRoles = ["SCHOOL_ADMIN"],
  makerRolesByUserId = { "usr-maker": ["BURSAR"] },
  authorizeImpl = null,
} = {}) {
  let approveCalled = false;
  let rejectCalled = false;

  const refundsRepo = {
    findRefundById: async () => refund,
    updateRefund: async (id, data) => {
      if (data.status === "APPROVED") approveCalled = true;
      if (data.status === "REJECTED") rejectCalled = true;
      return { ...refund, id, ...data };
    },
  };

  const glService = {
    authorizeFinanceAccess:
      authorizeImpl ??
      (async (userId) => ({
        tenantId: "ten-1",
        schoolId: "sch-1",
        campusIds: ["cmp-1"],
        isCampusScoped: false,
        roleCodes: callerRoles,
        userId,
      })),
  };

  const svc = new RefundsService(refundsRepo, glService);
  svc.resolveUserRoleCodesForTenant = async (userId) => makerRolesByUserId[userId] ?? [];

  return {
    svc,
    wasApproveCalled: () => approveCalled,
    wasRejectCalled: () => rejectCalled,
  };
}

test("1. Maker cannot approve own refund request (HTTP 403 Maker-Checker violation)", async () => {
  const { svc, wasApproveCalled } = makeRefundsService({
    refund: makeRefundRecord({ requestedById: "usr-admin-1" }),
    callerRoles: ["SCHOOL_ADMIN"],
    makerRolesByUserId: { "usr-admin-1": ["SCHOOL_ADMIN"] },
  });

  await assert.rejects(
    () => svc.approveRefund("usr-admin-1", "rfd-1", { approvalNotes: "Self approve" }),
    (err) => err instanceof ForbiddenException && /Maker-Checker/i.test(err.message)
  );
  assert.equal(wasApproveCalled(), false);
});

test("2. Maker cannot reject own refund request (HTTP 403 Maker-Checker violation)", async () => {
  const { svc, wasRejectCalled } = makeRefundsService({
    refund: makeRefundRecord({ requestedById: "usr-bursar-1" }),
    callerRoles: ["SCHOOL_ADMIN"],
    makerRolesByUserId: { "usr-bursar-1": ["BURSAR"] },
  });

  await assert.rejects(
    () => svc.rejectRefund("usr-bursar-1", "rfd-1", { rejectionReason: "Changed mind" }),
    (err) => err instanceof ForbiddenException && /Maker-Checker/i.test(err.message)
  );
  assert.equal(wasRejectCalled(), false);
});

test("3. BURSAR and ACCOUNTANT cannot act as checkers (approve or reject)", async () => {
  for (const role of ["BURSAR", "ACCOUNTANT"]) {
    const { svc, wasApproveCalled, wasRejectCalled } = makeRefundsService({
      refund: makeRefundRecord({ requestedById: "usr-other-bursar" }),
      callerRoles: [role],
      makerRolesByUserId: { "usr-other-bursar": ["BURSAR"] },
    });

    await assert.rejects(
      () => svc.approveRefund("usr-checker", "rfd-1", {}),
      (err) => err instanceof ForbiddenException && /BURSAR|ACCOUNTANT|SCHOOL_ADMIN/i.test(err.message)
    );
    await assert.rejects(
      () => svc.rejectRefund("usr-checker", "rfd-1", { rejectionReason: "Not allowed" }),
      (err) => err instanceof ForbiddenException && /BURSAR|ACCOUNTANT|SCHOOL_ADMIN/i.test(err.message)
    );
    assert.equal(wasApproveCalled(), false);
    assert.equal(wasRejectCalled(), false);
  }
});

test("4. Distinct SCHOOL_ADMIN can approve and reject a BURSAR or ACCOUNTANT refund request", async () => {
  for (const makerRole of ["BURSAR", "ACCOUNTANT"]) {
    const approveSetup = makeRefundsService({
      refund: makeRefundRecord({ requestedById: "usr-maker-1" }),
      callerRoles: ["SCHOOL_ADMIN"],
      makerRolesByUserId: { "usr-maker-1": [makerRole] },
    });
    const approved = await approveSetup.svc.approveRefund("usr-admin-2", "rfd-1", {});
    assert.equal(approved.status, "APPROVED");
    assert.equal(approveSetup.wasApproveCalled(), true);

    const rejectSetup = makeRefundsService({
      refund: makeRefundRecord({ requestedById: "usr-maker-1" }),
      callerRoles: ["SCHOOL_ADMIN"],
      makerRolesByUserId: { "usr-maker-1": [makerRole] },
    });
    const rejected = await rejectSetup.svc.rejectRefund("usr-admin-2", "rfd-1", {
      rejectionReason: "Duplicate request",
    });
    assert.equal(rejected.status, "REJECTED");
    assert.equal(rejectSetup.wasRejectCalled(), true);
  }
});

test("5. SCHOOL_ADMIN maker requires higher-authority checker (TENANT_ADMIN or SUPER_ADMIN)", async () => {
  const peerAdminSetup = makeRefundsService({
    refund: makeRefundRecord({ requestedById: "usr-school-admin-1" }),
    callerRoles: ["SCHOOL_ADMIN"],
    makerRolesByUserId: { "usr-school-admin-1": ["SCHOOL_ADMIN"] },
  });

  await assert.rejects(
    () => peerAdminSetup.svc.approveRefund("usr-school-admin-2", "rfd-1", {}),
    (err) => err instanceof ForbiddenException && /higher-authority/i.test(err.message)
  );
  assert.equal(peerAdminSetup.wasApproveCalled(), false);

  for (const higherRole of ["TENANT_ADMIN", "SUPER_ADMIN"]) {
    const higherSetup = makeRefundsService({
      refund: makeRefundRecord({ requestedById: "usr-school-admin-1" }),
      callerRoles: [higherRole],
      makerRolesByUserId: { "usr-school-admin-1": ["SCHOOL_ADMIN"] },
    });
    const approved = await higherSetup.svc.approveRefund("usr-higher-admin", "rfd-1", {});
    assert.equal(approved.status, "APPROVED");
    assert.equal(higherSetup.wasApproveCalled(), true);
  }
});

test("6. Cross-school / cross-tenant authorization remains enforced", async () => {
  const { svc, wasApproveCalled, wasRejectCalled } = makeRefundsService({
    refund: makeRefundRecord({ schoolId: "sch-other", tenantId: "ten-other" }),
    authorizeImpl: async () => {
      throw new ForbiddenException("Access denied: user does not belong to this school");
    },
  });

  await assert.rejects(
    () => svc.approveRefund("usr-super", "rfd-1", {}),
    (err) => err instanceof ForbiddenException
  );
  await assert.rejects(
    () => svc.rejectRefund("usr-super", "rfd-1", { rejectionReason: "Cross tenant" }),
    (err) => err instanceof ForbiddenException
  );
  assert.equal(wasApproveCalled(), false);
  assert.equal(wasRejectCalled(), false);
});

test("7. Policy helper rank ordering and db role resolution sanity", async () => {
  assert.ok(getFinanceAuthorityRank(["BURSAR"]) < getFinanceAuthorityRank(["SCHOOL_ADMIN"]));
  assert.ok(getFinanceAuthorityRank(["SCHOOL_ADMIN"]) < getFinanceAuthorityRank(["TENANT_ADMIN"]));
  assert.ok(getFinanceAuthorityRank(["TENANT_ADMIN"]) < getFinanceAuthorityRank(["SUPER_ADMIN"]));

  assert.throws(
    () =>
      assertRefundMakerCheckerPolicy({
        callerUserId: "u1",
        callerRoleCodes: ["SUPER_ADMIN"],
        makerUserId: "u1",
        makerRoleCodes: ["SCHOOL_ADMIN"],
        action: "approve",
      }),
    ForbiddenException
  );

  // Verify resolveUserRoleCodesForTenant queries db safely
  const origUserFind = db.user.findUnique;
  db.user.findUnique = async () => ({
    platformRole: "NONE",
    tenantMemberships: [
      {
        roleAssignments: [{ role: { code: "SCHOOL_ADMIN" } }],
      },
    ],
  });
  try {
    const svc = new RefundsService({}, {});
    const roles = await svc.resolveUserRoleCodesForTenant("u-test", "ten-1");
    assert.deepEqual(roles, ["SCHOOL_ADMIN"]);
  } finally {
    db.user.findUnique = origUserFind;
  }
});
