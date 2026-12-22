import test from "node:test";
import assert from "node:assert/strict";

test("resolveTermIdsForPeriod handles All-Time, session, empty session, specific term, and mismatch", async () => {
  const { PlatformFeePortalService } = await import(
    "../dist/modules/finance/services/platform-fee-portal.service.js"
  );
  const { db } = await import("@schoolos/database");

  const svc = new PlatformFeePortalService({});
  const prevFindMany = db.academicTerm.findMany;
  const prevFindFirst = db.academicTerm.findFirst;

  try {
    assert.equal(await svc.resolveTermIdsForPeriod(undefined, undefined), undefined);

    db.academicTerm.findMany = async () => [{ id: "t1" }, { id: "t2" }];
    assert.deepEqual(await svc.resolveTermIdsForPeriod("yr-1", undefined), ["t1", "t2"]);

    db.academicTerm.findMany = async () => [];
    assert.deepEqual(await svc.resolveTermIdsForPeriod("yr-empty", undefined), []);

    assert.deepEqual(await svc.resolveTermIdsForPeriod(undefined, "t1"), ["t1"]);

    db.academicTerm.findFirst = async () => null;
    await assert.rejects(
      () => svc.resolveTermIdsForPeriod("yr-1", "t-other"),
      /does not belong to the specified academicYearId/,
    );
  } finally {
    db.academicTerm.findMany = prevFindMany;
    db.academicTerm.findFirst = prevFindFirst;
  }
});
