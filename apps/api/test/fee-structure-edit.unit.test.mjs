import test from "node:test";
import assert from "node:assert/strict";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { FeeStructureService } from "../dist/modules/finance/services/fee-structure.service.js";

function makeRepo(status = "DRAFT") {
  let savedUpdate = null;
  return {
    getLastUpdate: () => savedUpdate,
    findFeeStructureById: async () => ({
      id: "fs-1",
      tenantId: "ten-1",
      schoolId: "sch-1",
      campusId: null,
      status,
      name: "Senior Secondary 1 - tuition fee",
      totalAmount: 109000,
      mandatoryAmount: 109000,
      optionalAmount: 0,
    }),
    findAccountById: async () => ({ id: "acc-1" }),
    updateFeeStructure: async (_id, data, items) => {
      savedUpdate = { data, items };
      return { id: "fs-1", ...data, items };
    },
  };
}

const glService = {
  authorizeFinanceAccess: async () => ({
    tenantId: "ten-1",
    schoolId: "sch-1",
    isCampusRestricted: false,
    authorizedCampusId: null,
  }),
};

test("1. Draft editing recalculates Mandatory, Optional, and Total amounts cleanly", async () => {
  const repo = makeRepo("DRAFT");
  const svc = new FeeStructureService(repo, glService);

  const res = await svc.updateFeeStructure("usr-1", "sch-1", "fs-1", {
    name: "SS1 Complete Fees",
    items: [
      { name: "Tuition", category: "TUITION", amount: 100000, isMandatory: true },
      { name: "Exam", category: "EXAM", amount: 5000, isMandatory: true },
      { name: "Excursion Levy", category: "LEVY", amount: 15000, isMandatory: false },
    ],
  });

  assert.equal(res.mandatoryAmount, 105000);
  assert.equal(res.optionalAmount, 15000);
  assert.equal(res.totalAmount, 120000);
  assert.equal(res.items.length, 3);
});

test("2. Rejects content edits on PUBLISHED and ARCHIVED fee structures", async () => {
  for (const status of ["PUBLISHED", "ARCHIVED"]) {
    const svc = new FeeStructureService(makeRepo(status), glService);
    await assert.rejects(
      () =>
        svc.updateFeeStructure("usr-1", "sch-1", "fs-1", {
          items: [{ name: "Hack", category: "OTHER", amount: 100, isMandatory: true }],
        }),
      (err) => err instanceof ConflictException && err.getResponse()?.code === "FEE_STRUCTURE_IMMUTABLE"
    );
  }
});

test("3. Rejects combining content edits with a status transition", async () => {
  const svc = new FeeStructureService(makeRepo("DRAFT"), glService);
  await assert.rejects(
    () =>
      svc.updateFeeStructure("usr-1", "sch-1", "fs-1", {
        status: "PUBLISHED",
        name: "Sneaky Edit + Publish",
      }),
    (err) => err instanceof BadRequestException && err.getResponse()?.code === "STATUS_AND_CONTENT_EDIT_CONFLICT"
  );
});

test("4. Enforces valid status transitions only (allows DRAFT->PUBLISHED & PUBLISHED->ARCHIVED, rejects PUBLISHED->DRAFT & ARCHIVED->PUBLISHED)", async () => {
  const draftSvc = new FeeStructureService(makeRepo("DRAFT"), glService);
  const pubRes = await draftSvc.updateFeeStructure("usr-1", "sch-1", "fs-1", { status: "PUBLISHED" });
  assert.equal(pubRes.status, "PUBLISHED");

  const pubSvc = new FeeStructureService(makeRepo("PUBLISHED"), glService);
  const archRes = await pubSvc.updateFeeStructure("usr-1", "sch-1", "fs-1", { status: "ARCHIVED" });
  assert.equal(archRes.status, "ARCHIVED");

  await assert.rejects(
    () => pubSvc.updateFeeStructure("usr-1", "sch-1", "fs-1", { status: "DRAFT" }),
    (err) => err instanceof BadRequestException && err.getResponse()?.code === "INVALID_STATUS_TRANSITION"
  );

  const archSvc = new FeeStructureService(makeRepo("ARCHIVED"), glService);
  await assert.rejects(
    () => archSvc.updateFeeStructure("usr-1", "sch-1", "fs-1", { status: "PUBLISHED" }),
    (err) => err instanceof BadRequestException && err.getResponse()?.code === "INVALID_STATUS_TRANSITION"
  );
});
