import test from "node:test";
import assert from "node:assert/strict";

test("InternalCronController enforces CRON_SECRET and invokes finance & retention jobs", async () => {
  const { InternalCronController } = await import(
    "../dist/modules/common/cron/internal-cron.controller.js"
  );

  let financeCalled = 0;
  let retentionCalled = 0;
  const controller = new InternalCronController(
    { runScheduledCycle: async () => ({ ok: true, count: ++financeCalled }) },
    { runRetentionSweep: async () => ({ ok: true, count: ++retentionCalled }) },
  );

  const prevSecret = process.env.CRON_SECRET;
  try {
    process.env.CRON_SECRET = "super-secret-cron-token";

    await assert.rejects(() => controller.runFinanceNotifications(undefined), /Invalid cron/);
    await assert.rejects(() => controller.runFinanceNotifications("Bearer wrong"), /Invalid cron/);

    const finRes = await controller.runFinanceNotifications("Bearer super-secret-cron-token");
    assert.equal(finRes.ok, true);
    assert.equal(financeCalled, 1);

    const retRes = await controller.runApplicationRetention("Bearer super-secret-cron-token");
    assert.equal(retRes.ok, true);
    assert.equal(retentionCalled, 1);
  } finally {
    if (prevSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevSecret;
  }
});

test("VERCEL=1 disables setInterval in FinanceNotificationSchedulerService and SchoolApplicationRetentionService", async () => {
  const { FinanceNotificationSchedulerService } = await import(
    "../dist/modules/finance/services/finance-notification-scheduler.service.js"
  );
  const { SchoolApplicationRetentionService } = await import(
    "../dist/modules/platform-schools/services/school-application-retention.service.js"
  );

  const prevVercel = process.env.VERCEL;
  try {
    process.env.VERCEL = "1";
    const finSvc = new FinanceNotificationSchedulerService({});
    finSvc.onModuleInit();
    assert.equal(finSvc.timer, null);

    const retSvc = new SchoolApplicationRetentionService();
    retSvc.onModuleInit();
    assert.equal(retSvc.timer, null);
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  }
});

test("FinanceNotificationSchedulerService lease acquisition, expiry takeover, renewal, and owner-only release", async () => {
  const { FinanceNotificationSchedulerService } = await import(
    "../dist/modules/finance/services/finance-notification-scheduler.service.js"
  );

  let leaseRow = null;
  const mockPrisma = {
    $executeRaw: async (strings, ...values) => {
      const sql = strings.join(" ");
      if (sql.includes("INSERT INTO")) {
        const [jobName, ownerId, expiresAt] = values;
        if (!leaseRow || leaseRow.expiresAt < new Date()) {
          leaseRow = { jobName, ownerId, expiresAt };
          return 1;
        }
        return 0;
      }
      if (sql.includes("UPDATE")) {
        const [expiresAt, jobName, ownerId] = values;
        if (leaseRow && leaseRow.jobName === jobName && leaseRow.ownerId === ownerId && leaseRow.expiresAt >= new Date()) {
          leaseRow.expiresAt = expiresAt;
          return 1;
        }
        return 0;
      }
      if (sql.includes("DELETE")) {
        const [jobName, ownerId] = values;
        if (leaseRow && leaseRow.jobName === jobName && leaseRow.ownerId === ownerId) {
          leaseRow = null;
          return 1;
        }
        return 0;
      }
      return 0;
    },
  };

  const svc = new FinanceNotificationSchedulerService({});
  Object.defineProperty(svc, "prisma", { get: () => mockPrisma });

  assert.equal(await svc.acquireLease("finance_notification_cycle", "owner-1", 60_000), true);
  assert.equal(await svc.acquireLease("finance_notification_cycle", "owner-2", 60_000), false);
  assert.equal(await svc.renewLease("finance_notification_cycle", "owner-2", 60_000), false);
  assert.equal(await svc.renewLease("finance_notification_cycle", "owner-1", 60_000), true);
  assert.equal(await svc.releaseLease("finance_notification_cycle", "owner-2"), false);
  assert.equal(await svc.releaseLease("finance_notification_cycle", "owner-1"), true);

  // Expired lease takeover
  leaseRow = { jobName: "finance_notification_cycle", ownerId: "crashed-owner", expiresAt: new Date(Date.now() - 1000) };
  assert.equal(await svc.acquireLease("finance_notification_cycle", "owner-3", 60_000), true);
  assert.equal(leaseRow.ownerId, "owner-3");
});

test("processFailedNotificationRetries recovers stale PROCESSING claims and enforces atomic claim", async () => {
  const { FinanceNotificationSchedulerService } = await import(
    "../dist/modules/finance/services/finance-notification-scheduler.service.js"
  );

  let staleRecovered = false;
  let claimCalls = 0;
  let dispatchedIds = [];

  const mockPrisma = {
    finNotification: {
      updateMany: async ({ where, data }) => {
        if (where.status === "PROCESSING" && data.status === "RETRYING") {
          staleRecovered = true;
          return { count: 1 };
        }
        claimCalls++;
        return { count: claimCalls === 1 ? 1 : 0 };
      },
      findMany: async () => [
        { id: "n-1", status: "RETRYING", retryCount: 0, maxRetries: 3, failedAt: new Date(Date.now() - 120_000) },
        { id: "n-2", status: "FAILED", retryCount: 0, maxRetries: 3, failedAt: new Date(Date.now() - 120_000) },
      ],
    },
  };

  const svc = new FinanceNotificationSchedulerService({
    retryNotification: async (id, opts) => {
      assert.equal(opts?.fromClaimedScheduler, true);
      dispatchedIds.push(id);
      return { id, status: "SENT" };
    },
  });
  Object.defineProperty(svc, "prisma", { get: () => mockPrisma });

  const res = await svc.processFailedNotificationRetries(true);
  assert.equal(staleRecovered, true);
  assert.deepEqual(dispatchedIds, ["n-1"]);
  assert.equal(res.retriedCount, 1);
});

test("retryNotification allows PROCESSING only when fromClaimedScheduler is true", async () => {
  const { FinanceNotificationsService } = await import(
    "../dist/modules/finance/services/finance-notifications.service.js"
  );

  const svc = new FinanceNotificationsService(
    { send: async () => ({ deliveryStatus: "SENT", providerMessageId: "m-1" }) },
    { send: async () => ({ deliveryStatus: "SENT" }) },
  );
  Object.defineProperty(svc, "prisma", {
    get: () => ({
      finNotification: {
        findUnique: async () => ({
          id: "n-proc",
          status: "PROCESSING",
          channel: "EMAIL",
          recipient: "parent@example.com",
          subject: "Fee Reminder",
          title: "Fee Reminder",
          body: "Body",
          retryCount: 0,
          maxRetries: 3,
        }),
        update: async ({ data }) => ({ id: "n-proc", ...data }),
      },
    }),
  });

  await assert.rejects(() => svc.retryNotification("n-proc"), /PROCESSING status and cannot be retried/);
  const claimed = await svc.retryNotification("n-proc", { fromClaimedScheduler: true });
  assert.equal(claimed.retryCount, 1);
});
