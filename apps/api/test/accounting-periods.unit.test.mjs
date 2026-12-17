import test from "node:test";
import assert from "node:assert/strict";
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import { db } from "@schoolos/database";
import { GeneralLedgerService } from "../dist/modules/finance/services/general-ledger.service.js";

function makeService({ periods = [], isCampusRestricted = false } = {}) {
  const store = periods.map((p) => ({ ...p }));

  const repo = {
    findPeriods: async (_tenantId, _schoolId, academicYearId) =>
      academicYearId
        ? store.filter((p) => p.academicYearId === academicYearId)
        : [...store],
    findPeriodById: async (_tenantId, _schoolId, id) =>
      store.find((p) => p.id === id) || null,
    createPeriod: async (data) => {
      const created = {
        id: `period-${store.length + 1}`,
        ...data,
        status: "OPEN",
        closedAt: null,
        closedByUserId: null,
      };
      store.push(created);
      return created;
    },
    updatePeriodStatus: async (_tenantId, _schoolId, id, status, closedByUserId) => {
      const target = store.find((p) => p.id === id);
      target.status = status;
      if (status === "CLOSED") {
        target.closedAt = new Date();
        target.closedByUserId = closedByUserId;
      }
      return { ...target };
    },
  };

  const svc = new GeneralLedgerService(repo, {}, {});
  svc.authorizeFinanceAccess = async () => ({
    tenantId: "ten-1",
    schoolId: "sch-1",
    userId: "usr-admin",
    role: "SCHOOL_ADMIN",
    isAdminOrBursar: true,
    isCampusRestricted,
    authorizedCampusId: isCampusRestricted ? "camp-1" : null,
  });

  return { svc, store };
}

test("1. Lists and creates an OPEN accounting period with valid academic year and dates", async () => {
  const origFindFirst = db.academicYear.findFirst;
  db.academicYear.findFirst = async () => ({ id: "ay-2026" });

  try {
    const { svc } = makeService();
    const created = await svc.createPeriod("usr-admin", {
      schoolId: "sch-1",
      academicYearId: "ay-2026",
      name: "2026/2027 First Term",
      startDate: "2026-09-01",
      endDate: "2026-12-20",
    });

    assert.equal(created.status, "OPEN");
    assert.equal(created.name, "2026/2027 First Term");

    const list = await svc.getPeriods("usr-admin", { schoolId: "sch-1" });
    assert.equal(list.length, 1);
    assert.equal(list[0].status, "OPEN");
  } finally {
    db.academicYear.findFirst = origFindFirst;
  }
});

test("2. Rejects invalid date ranges and overlapping accounting periods", async () => {
  const origFindFirst = db.academicYear.findFirst;
  db.academicYear.findFirst = async () => ({ id: "ay-2026" });

  try {
    const { svc } = makeService({
      periods: [
        {
          id: "period-1",
          tenantId: "ten-1",
          schoolId: "sch-1",
          academicYearId: "ay-2026",
          name: "2026/2027 First Term",
          startDate: new Date("2026-09-01"),
          endDate: new Date("2026-12-20"),
          status: "OPEN",
        },
      ],
    });

    await assert.rejects(
      () =>
        svc.createPeriod("usr-admin", {
          schoolId: "sch-1",
          academicYearId: "ay-2026",
          name: "Invalid Range",
          startDate: "2027-03-01",
          endDate: "2027-01-01",
        }),
      (err) => err instanceof BadRequestException
    );

    await assert.rejects(
      () =>
        svc.createPeriod("usr-admin", {
          schoolId: "sch-1",
          academicYearId: "ay-2026",
          name: "Overlapping Period",
          startDate: "2026-12-01",
          endDate: "2027-03-31",
        }),
      (err) => err instanceof ConflictException
    );
  } finally {
    db.academicYear.findFirst = origFindFirst;
  }
});

test("3. Closes and reopens accounting periods while enforcing status guards", async () => {
  const { svc } = makeService({
    periods: [
      {
        id: "period-1",
        tenantId: "ten-1",
        schoolId: "sch-1",
        academicYearId: "ay-2026",
        name: "2026/2027 First Term",
        startDate: new Date("2026-09-01"),
        endDate: new Date("2026-12-20"),
        status: "OPEN",
        closedAt: null,
        closedByUserId: null,
      },
    ],
  });

  const closed = await svc.closePeriod("usr-admin", "sch-1", "period-1");
  assert.equal(closed.status, "CLOSED");
  assert.equal(closed.closedByUserId, "usr-admin");

  await assert.rejects(
    () => svc.closePeriod("usr-admin", "sch-1", "period-1"),
    (err) => err instanceof BadRequestException
  );

  const reopened = await svc.reopenPeriod("usr-admin", "sch-1", "period-1");
  assert.equal(reopened.status, "OPEN");
  assert.ok(reopened.closedAt instanceof Date, "Historical closedAt audit metadata is preserved");

  await assert.rejects(
    () => svc.reopenPeriod("usr-admin", "sch-1", "period-1"),
    (err) => err instanceof BadRequestException
  );
});

test("4. Rejects campus-restricted callers from creating, closing, or reopening school-wide periods", async () => {
  const { svc } = makeService({
    isCampusRestricted: true,
    periods: [
      {
        id: "period-1",
        tenantId: "ten-1",
        schoolId: "sch-1",
        academicYearId: "ay-2026",
        name: "2026/2027 First Term",
        startDate: new Date("2026-09-01"),
        endDate: new Date("2026-12-20"),
        status: "OPEN",
      },
    ],
  });

  await assert.rejects(
    () =>
      svc.createPeriod("usr-campus", {
        schoolId: "sch-1",
        academicYearId: "ay-2026",
        name: "Unauthorized Period",
        startDate: "2027-01-01",
        endDate: "2027-04-01",
      }),
    (err) => err instanceof ForbiddenException
  );

  await assert.rejects(
    () => svc.closePeriod("usr-campus", "sch-1", "period-1"),
    (err) => err instanceof ForbiddenException
  );

  await assert.rejects(
    () => svc.reopenPeriod("usr-campus", "sch-1", "period-1"),
    (err) => err instanceof ForbiddenException
  );
});
