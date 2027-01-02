import test from "node:test";
import assert from "node:assert/strict";
import { db } from "@schoolos/database";
import { AdmissionsService, hashTrackingToken } from "../dist/modules/admissions/services/admissions.service.js";

test("AdmissionsService.submitReview blocks EXAM stage in Phase 1 and advances DOCUMENT_CHECK", async () => {
  const origTx = db.$transaction;
  const svc = new AdmissionsService({ enqueueNotification: async () => null });

  try {
    db.$transaction = async (fn) => {
      const tx = {
        admissionApplication: {
          findFirst: async () => ({
            id: "app-1",
            status: "ACKNOWLEDGED",
            currentStageKey: "EXAM_STAGE",
            publishedForm: {
              workflowStages: [
                { key: "DOC_CHECK", label: "Document Check", type: "DOCUMENT_CHECK" },
                { key: "EXAM_STAGE", label: "Entrance Exam", type: "EXAM" },
              ],
            },
          }),
          updateMany: async () => ({ count: 1 }),
        },
        admissionReview: { create: async () => ({ id: "rev-1" }) },
        securityAuditLog: { create: async () => ({ id: "aud-1" }) },
      };
      return fn(tx);
    };

    await assert.rejects(
      () => svc.submitReview("t-1", "s-1", "app-1", "u-1", {
        schoolId: "s-1",
        stageKey: "EXAM_STAGE",
        decision: "STAGE_PASS",
      }),
      (err) => err?.status === 409
    );

    db.$transaction = async (fn) => {
      const tx = {
        admissionApplication: {
          findFirst: async () => ({
            id: "app-1",
            status: "ACKNOWLEDGED",
            currentStageKey: "DOC_CHECK",
            publishedForm: {
              workflowStages: [
                { key: "DOC_CHECK", label: "Document Check", type: "DOCUMENT_CHECK" },
                { key: "EXAM_STAGE", label: "Entrance Exam", type: "EXAM" },
              ],
            },
          }),
          updateMany: async () => ({ count: 1 }),
        },
        admissionReview: { create: async () => ({ id: "rev-1" }) },
        securityAuditLog: { create: async () => ({ id: "aud-1" }) },
      };
      return fn(tx);
    };

    const res = await svc.submitReview("t-1", "s-1", "app-1", "u-1", {
      schoolId: "s-1",
      stageKey: "DOC_CHECK",
      decision: "STAGE_PASS",
    });
    assert.equal(res.status, "UNDER_REVIEW");
    assert.equal(res.currentStageKey, "EXAM_STAGE");
  } finally {
    db.$transaction = origTx;
  }
});

test("AdmissionsService.acknowledgeApplication enforces SUBMITTED -> ACKNOWLEDGED transition", async () => {
  const origTx = db.$transaction;
  const svc = new AdmissionsService({ enqueueNotification: async () => null });

  try {
    db.$transaction = async (fn) => {
      const tx = {
        admissionApplication: {
          findFirst: async () => ({
            id: "app-1",
            publishedForm: { workflowStages: [{ key: "DOC_CHECK", type: "DOCUMENT_CHECK" }] },
          }),
          updateMany: async () => ({ count: 0 }),
        },
        securityAuditLog: { create: async () => ({ id: "aud-1" }) },
      };
      return fn(tx);
    };

    await assert.rejects(
      () => svc.acknowledgeApplication("t-1", "s-1", "app-1", "u-1"),
      (err) => err?.status === 409
    );
  } finally {
    db.$transaction = origTx;
  }
});

test("AdmissionsService.trackByToken hashes raw token before querying DB", async () => {
  const origModel = db.admissionApplication;
  const svc = new AdmissionsService({ enqueueNotification: async () => null });
  let queriedHash = null;

  try {
    db.admissionApplication = {
      findUnique: async ({ where }) => {
      queriedHash = where?.trackingTokenHash;
      return {
        applicationRef: "ADM-ORK-2026-123456",
        status: "SUBMITTED",
        currentStageKey: null,
        submittedAt: new Date(),
        acknowledgedAt: null,
        publishedForm: { title: "SS1 Admission", workflowStages: [], school: { name: "Orkridge", code: "ORK" }, targetClass: { name: "SS1", code: "SS1" } },
      };
    }
    };

    const raw = "raw-secret-token-123";
    const res = await svc.trackByToken(raw);
    assert.equal(queriedHash, hashTrackingToken(raw));
    assert.equal(res.applicationRef, "ADM-ORK-2026-123456");
  } finally {
    db.admissionApplication = origModel;
  }
});

test("AdmissionsService.reissueTrackingToken invalidates previous token hash", async () => {
  const origTx = db.$transaction;
  const svc = new AdmissionsService({ enqueueNotification: async () => null });
  let updatedHash = null;

  try {
    db.$transaction = async (fn) => {
      const tx = {
        admissionApplication: {
          findFirst: async () => ({ id: "app-1", applicationRef: "ADM-ORK-2026-111111" }),
          update: async ({ data }) => {
            updatedHash = data.trackingTokenHash;
            return { id: "app-1" };
          },
        },
        securityAuditLog: { create: async () => ({ id: "aud-1" }) },
      };
      return fn(tx);
    };

    const res = await svc.reissueTrackingToken("t-1", "s-1", "app-1", "u-1");
    assert.ok(res.trackingToken);
    assert.equal(updatedHash, hashTrackingToken(res.trackingToken));
    assert.notEqual(updatedHash, hashTrackingToken("old-token"));
  } finally {
    db.$transaction = origTx;
  }
});

test("AdmissionsService.getPublicForm enforces cycle status and open/close dates", async () => {
  const origForm = db.publishedAdmissionForm;
  const svc = new AdmissionsService({ enqueueNotification: async () => null });

  try {
    db.publishedAdmissionForm = {
      findUnique: async () => ({
        id: "f-1",
        publicToken: "pub-1",
        isActive: true,
        tenantId: "t-1",
        schoolId: "s-1",
        academicYearId: "ay-1",
        targetClassId: "c-1",
        cycle: { id: "cyc-1", status: "CLOSED", opensAt: null, closesAt: null },
      }),
    };
    await assert.rejects(() => svc.getPublicForm("pub-1"), (err) => err?.status === 409);

    db.publishedAdmissionForm = {
      findUnique: async () => ({
        id: "f-1",
        publicToken: "pub-1",
        isActive: true,
        tenantId: "t-1",
        schoolId: "s-1",
        academicYearId: "ay-1",
        targetClassId: "c-1",
        cycle: { id: "cyc-1", status: "OPEN", opensAt: new Date(Date.now() + 86400000), closesAt: null },
      }),
    };
    await assert.rejects(() => svc.getPublicForm("pub-1"), (err) => err?.status === 409);
  } finally {
    db.publishedAdmissionForm = origForm;
  }
});

test("AdmissionsService.submitPublicApplication enforces SS1-3 pathway, allows JSS1-3 null, and retries P2002", async () => {
  const origForm = db.publishedAdmissionForm;
  const origCfg = db.classPathwayConfig;
  const origGrp = db.subjectGroup;
  const origApp = db.admissionApplication;
  const origTx = db.$transaction;
  const svc = new AdmissionsService({ enqueueNotification: async () => null });

  try {
    db.publishedAdmissionForm = {
      findUnique: async () => ({
        id: "f-1",
        publicToken: "pub-1",
        isActive: true,
        tenantId: "t-1",
        schoolId: "s-1",
        academicYearId: "ay-1",
        targetClassId: "c-ss1",
        school: { id: "s-1", name: "Orkridge", code: "ORK" },
        cycle: { id: "cyc-1", status: "OPEN", opensAt: null, closesAt: null },
        targetClass: { id: "c-ss1", name: "SS1", code: "SS1" },
        academicYear: { id: "ay-1", name: "2026/2027" },
      }),
    };
    db.classPathwayConfig = { findUnique: async () => ({ requiresPathway: true }) };
    db.subjectGroup = {
      findMany: async () => [{ id: "grp-sci", name: "Sciences", code: "SCI" }],
      findFirst: async () => null,
    };

    // Missing pathway for SS1 rejected
    await assert.rejects(
      () => svc.submitPublicApplication("pub-1", {
        firstName: "Ada",
        lastName: "Okafor",
        guardianName: "Chidi Okafor",
        guardianEmail: "chidi@example.com",
        guardianPhone: "08012345678",
        formData: {},
      }),
      (err) => err?.status === 400
    );

    // JSS1 (requiresPathway = false) + P2002 retry succeeds on 2nd attempt
    db.classPathwayConfig = { findUnique: async () => ({ requiresPathway: false }) };
    db.admissionApplication = { findFirst: async () => null };
    let attempts = 0;
    db.$transaction = async (fn) => {
      attempts++;
      if (attempts === 1) {
        const err = new Error("Unique constraint");
        err.code = "P2002";
        throw err;
      }
      const tx = {
        admissionApplicant: { create: async () => ({ id: "appl-1" }) },
        admissionApplication: { create: async ({ data }) => ({ id: "app-2", applicationRef: data.applicationRef, status: "SUBMITTED" }) },
        securityAuditLog: { create: async () => ({ id: "aud-1" }) },
      };
      return fn(tx);
    };

    const res = await svc.submitPublicApplication("pub-1", {
      firstName: "Ada",
      lastName: "Okafor",
      guardianName: "Chidi Okafor",
      guardianEmail: "chidi@example.com",
      guardianPhone: "08012345678",
      formData: {},
    });
    assert.equal(attempts, 2);
    assert.equal(res.status, "SUBMITTED");
    assert.ok(res.trackingToken);
  } finally {
    db.publishedAdmissionForm = origForm;
    db.classPathwayConfig = origCfg;
    db.subjectGroup = origGrp;
    db.admissionApplication = origApp;
    db.$transaction = origTx;
  }
});

test("AdmissionsService.validateFormData enforces required fields, types, SELECT options, and rejects unknown keys", () => {
  const svc = new AdmissionsService({ enqueueNotification: async () => null });
  const schema = [
    { key: "prevSchool", label: "Previous School", type: "TEXT", required: true },
    { key: "age", label: "Age", type: "NUMBER", required: false },
    { key: "dob", label: "Date", type: "DATE", required: false },
    { key: "house", label: "House", type: "SELECT", required: true, options: ["Red", "Blue"] },
    { key: "agree", label: "Agree", type: "BOOLEAN", required: true },
  ];

  assert.throws(() => svc.validateFormData(schema, { house: "Red", agree: true }), (err) => err?.status === 400);
  assert.throws(() => svc.validateFormData(schema, { prevSchool: "A", house: "Green", agree: true }), (err) => err?.status === 400);
  assert.throws(() => svc.validateFormData(schema, { prevSchool: "A", house: "Red", agree: true, age: "ten" }), (err) => err?.status === 400);
  assert.throws(() => svc.validateFormData(schema, { prevSchool: "A", house: "Red", agree: true, extra: "x" }), (err) => err?.status === 400);

  assert.doesNotThrow(() =>
    svc.validateFormData(schema, { prevSchool: "St. Test", age: 11, dob: "2015-05-01", house: "Red", agree: true })
  );
});

test("AdmissionsService.updatePublishedForm edits schema, locks targetClassId when applications exist, and deactivates", async () => {
  const origTx = db.$transaction;
  const svc = new AdmissionsService({ enqueueNotification: async () => null });

  try {
    db.$transaction = async (fn) => {
      const tx = {
        publishedAdmissionForm: {
          findFirst: async () => ({ id: "f-1", targetClassId: "c-1", isActive: true }),
          update: async ({ data }) => ({ id: "f-1", ...data }),
        },
        admissionApplication: { count: async () => 1 },
        securityAuditLog: { create: async () => ({ id: "aud-1" }) },
      };
      return fn(tx);
    };

    await assert.rejects(
      () => svc.updatePublishedForm("t-1", "s-1", "f-1", "u-1", { schoolId: "s-1", targetClassId: "c-2" }),
      (err) => err?.status === 409
    );

    const deactivated = await svc.updatePublishedForm("t-1", "s-1", "f-1", "u-1", {
      schoolId: "s-1",
      title: "Updated Form",
      isActive: false,
    });
    assert.equal(deactivated.title, "Updated Form");
    assert.equal(deactivated.isActive, false);
  } finally {
    db.$transaction = origTx;
  }
});

test("AdmissionsService.updatePublishedForm and publishForm reject duplicate and reserved fieldsSchema keys", async () => {
  const service = new AdmissionsService({ enqueueNotification: async () => null });

  await assert.rejects(
    () =>
      service.publishForm("tenant-1", "user-1", {
        schoolId: "school-1",
        cycleId: "cycle-1",
        targetClassId: "class-1",
        title: "Form",
        workflowStages: [{ key: "DOC_CHECK", label: "Doc Check", type: "DOCUMENT_CHECK", order: 1 }],
        fieldsSchema: [
          { key: "date_of_birth", label: "Date of Birth", type: "DATE", required: true },
          { key: "dateOfBirth", label: "DOB", type: "DATE", required: false },
        ],
      }),
    /Duplicate field key/
  );

  await assert.rejects(
    () =>
      service.updatePublishedForm("tenant-1", "school-1", "form-1", "user-1", {
        schoolId: "school-1",
        fieldsSchema: [{ key: "guardian_phone", label: "Guardian Phone", type: "TEXT", required: true }],
      }),
    /reserved/
  );

  await assert.rejects(
    () =>
      service.updatePublishedForm("tenant-1", "school-1", "form-1", "user-1", {
        schoolId: "school-1",
        fieldsSchema: [{ key: "applicantFullName", label: "Applicant Full Name", type: "TEXT", required: true }],
      }),
    /reserved/
  );

  for (const reservedKey of ["guardian_full_name", "applicant_first_name", "applicant_last_name"]) {
    await assert.rejects(
      () =>
        service.publishForm("tenant-1", "user-1", {
          schoolId: "school-1",
          cycleId: "cycle-1",
          targetClassId: "class-1",
          title: "Form",
          workflowStages: [{ key: "DOC_CHECK", label: "Doc Check", type: "DOCUMENT_CHECK", order: 1 }],
          fieldsSchema: [{ key: reservedKey, label: reservedKey, type: "TEXT", required: true }],
        }),
      /reserved/
    );
    await assert.rejects(
      () =>
        service.updatePublishedForm("tenant-1", "school-1", "form-1", "user-1", {
          schoolId: "school-1",
          fieldsSchema: [{ key: reservedKey, label: reservedKey, type: "TEXT", required: true }],
        }),
      /reserved/
    );
  }
});

test("AdmissionsService rejects aliased reserved keys, built-in labels, and duplicate labels across publishForm and updatePublishedForm", async () => {
  const service = new AdmissionsService({ enqueueNotification: async () => null });

  for (const alias of [
    "guardian_phone_number",
    "guardians_phone_number",
    "parent_phone",
    "guardian_email_address",
    "guardians_email",
    "parent_email",
    "parent_name",
  ]) {
    await assert.rejects(
      () =>
        service.publishForm("tenant-1", "user-1", {
          schoolId: "school-1",
          cycleId: "cycle-1",
          targetClassId: "class-1",
          title: "Form",
          workflowStages: [{ key: "DOC_CHECK", label: "Doc Check", type: "DOCUMENT_CHECK", order: 1 }],
          fieldsSchema: [{ key: alias, label: "Custom Label", type: "TEXT", required: true }],
        }),
      /reserved/
    );
  }

  await assert.rejects(
    () =>
      service.updatePublishedForm("tenant-1", "school-1", "form-1", "user-1", {
        schoolId: "school-1",
        fieldsSchema: [{ key: "custom_contact_1", label: "Guardian's Phone Number", type: "TEXT", required: true }],
      }),
    /reserved/
  );

  await assert.rejects(
    () =>
      service.updatePublishedForm("tenant-1", "school-1", "form-1", "user-1", {
        schoolId: "school-1",
        fieldsSchema: [
          { key: "prev_school_1", label: "Previous School", type: "TEXT", required: false },
          { key: "prev_school_2", label: "previous-school", type: "TEXT", required: false },
        ],
      }),
    /Duplicate field label/
  );
});

test("AdmissionsNotificationsService enqueues idempotently and processes pending/retryable emails", async () => {
  const { AdmissionsNotificationsService } = await import("../dist/modules/admissions/services/admissions-notifications.service.js");
  const { buildAdmissionsEmailTemplate } = await import("../dist/modules/admissions/notifications/admissions-email-templates.js");

  const tpl = buildAdmissionsEmailTemplate("APPLICATION_SUBMITTED", {
    schoolName: "Greenfield Academy",
    applicantName: "Ada Lovelace",
    guardianName: "Anne Lovelace",
    applicationRef: "ADM-GFA-2027-0001",
  });
  assert.match(tpl.subject, /ADM-GFA-2027-0001/);
  assert.match(tpl.body, /Ada Lovelace/);

  let sendCount = 0;
  const mockAdapter = {
    async send(payload) {
      sendCount += 1;
      if (payload.recipient.endsWith("@fail.test")) {
        return {
          success: false,
          provider: "MOCK_EMAIL_SANDBOX",
          providerMessageId: "err-1",
          failureReason: "Simulated 550",
          isRetryable: true,
        };
      }
      return {
        success: true,
        provider: "MOCK_EMAIL_SANDBOX",
        providerMessageId: "msg-1",
      };
    },
  };

  const notifService = new AdmissionsNotificationsService(mockAdapter);

  // Duplicate P2002 should return null without throwing
  const dupResult = await notifService.enqueueNotification(
    {
      admNotificationOutbox: {
        create: async () => {
          const err = new Error("Unique constraint");
          err.code = "P2002";
          throw err;
        },
      },
    },
    {
      tenantId: "t1",
      schoolId: "s1",
      applicationId: "a1",
      recipientEmail: "guardian@example.invalid",
      eventType: "APPLICATION_SUBMITTED",
      idempotencyKey: "a1:APPLICATION_SUBMITTED",
      templateContext: {
        schoolName: "Greenfield Academy",
        applicantName: "Ada Lovelace",
        guardianName: "Anne Lovelace",
        applicationRef: "ADM-GFA-2027-0001",
      },
    }
  );
  assert.equal(dupResult, null);

  const updates = [];
  const summary = await notifService.processPendingNotifications(10, {
    admNotificationOutbox: {
      findMany: async () => [
        { id: "n1", recipientEmail: "ok@example.invalid", subject: "Subj 1", body: "Body 1", attemptCount: 0, maxAttempts: 3 },
        { id: "n2", recipientEmail: "bounce@fail.test", subject: "Subj 2", body: "Body 2", attemptCount: 0, maxAttempts: 3 },
      ],
      update: async ({ where, data }) => {
        updates.push({ id: where.id, ...data });
      },
    },
  });

  assert.equal(sendCount, 2);
  assert.deepEqual(summary, { processed: 2, sent: 1, failed: 1 });
  assert.equal(updates[0].status, "SENT");
  assert.equal(updates[1].status, "FAILED");
  assert.equal(updates[1].attemptCount, 1);
  assert.ok(updates[1].nextRetryAt instanceof Date);
});

test("AdmissionsNotificationSchedulerService prevents overlap and AdmissionsNotificationsService enforces prod provider safety & atomic claiming", async () => {
  const { AdmissionsNotificationsService } = await import("../dist/modules/admissions/services/admissions-notifications.service.js");
  const { AdmissionsNotificationSchedulerService } = await import("../dist/modules/admissions/services/admissions-notification-scheduler.service.js");

  // 1. Scheduler overlap guard
  let calls = 0;
  const scheduler = new AdmissionsNotificationSchedulerService({
    async processPendingNotifications() {
      calls += 1;
      await new Promise((r) => setTimeout(r, 20));
    },
  });
  await Promise.all([scheduler.runScheduledCycle(), scheduler.runScheduledCycle()]);
  assert.equal(calls, 1);

  // 2. Atomic claiming via $transaction + $queryRawUnsafe (FOR UPDATE SKIP LOCKED + 15m recovery)
  let capturedSql = "";
  const notifService = new AdmissionsNotificationsService({
    hasProviderCredentials: false,
    async send() {
      throw new Error("Should not be called in production without credentials");
    },
  });
  const claimed = await notifService.claimPendingNotifications(10, {
    $transaction: async (fn) =>
      fn({
        $queryRawUnsafe: async (sql) => {
          capturedSql = sql;
          return [{ id: "n-claimed", recipientEmail: "a@example.invalid", subject: "S", body: "B", attemptCount: 0, maxAttempts: 3 }];
        },
      }),
  });
  assert.equal(claimed.length, 1);
  assert.match(capturedSql, /FOR UPDATE SKIP LOCKED/);
  assert.match(capturedSql, /INTERVAL '15 minutes'/);

  // 3. Production mock-delivery safety
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  const prodUpdates = [];
  try {
    const prodRes = await notifService.processPendingNotifications(10, {
      admNotificationOutbox: {
        findMany: async () => [
          { id: "n-prod", recipientEmail: "a@example.invalid", subject: "S", body: "B", attemptCount: 0, maxAttempts: 3 },
        ],
        update: async ({ data }) => prodUpdates.push(data),
      },
    });
    assert.deepEqual(prodRes, { processed: 1, sent: 0, failed: 1 });
    assert.equal(prodUpdates[0].status, "FAILED");
    assert.match(prodUpdates[0].lastError, /No email provider credentials configured in production/);
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
  }
});

test("InternalAdmissionsNotificationsController enforces CRON_SECRET Bearer auth and invokes processPendingNotifications(25)", async () => {
  const { InternalAdmissionsNotificationsController } = await import(
    "../dist/modules/admissions/controllers/internal-admissions-notifications.controller.js"
  );

  let invokedWith = null;
  const controller = new InternalAdmissionsNotificationsController({
    async processPendingNotifications(limit) {
      invokedWith = limit;
      return { processed: 2, sent: 2, failed: 0 };
    },
  });

  const prevSecret = process.env.CRON_SECRET;
  try {
    delete process.env.CRON_SECRET;
    await assert.rejects(() => controller.processNotifications("Bearer anything"), /Unauthorized/);

    process.env.CRON_SECRET = "test-cron-secret-value";
    await assert.rejects(() => controller.processNotifications(undefined), /Unauthorized/);
    await assert.rejects(() => controller.processNotifications("Bearer wrong-secret"), /Unauthorized/);

    const res = await controller.processNotifications("Bearer test-cron-secret-value");
    assert.equal(invokedWith, 25);
    assert.deepEqual(res, {
      success: true,
      data: { processed: 2, sent: 2, failed: 0 },
    });
  } finally {
    if (prevSecret === undefined) {
      delete process.env.CRON_SECRET;
    } else {
      process.env.CRON_SECRET = prevSecret;
    }
  }
});

test("Tracking token AES-256-GCM encryption, decryption, outbox clearing on SENT, and retention on FAILED", async () => {
  const { encryptTrackingToken, decryptTrackingToken } = await import(
    "../dist/modules/admissions/notifications/tracking-token-crypto.js"
  );
  const { AdmissionsNotificationsService } = await import(
    "../dist/modules/admissions/services/admissions-notifications.service.js"
  );

  const prevKey = process.env.ADMISSIONS_TOKEN_ENCRYPTION_KEY;
  process.env.ADMISSIONS_TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");

  try {
    const rawToken = "secret-raw-tracking-token-123";
    const encrypted = encryptTrackingToken(rawToken);
    assert.equal(encrypted.includes(rawToken), false);
    assert.equal(decryptTrackingToken(encrypted), rawToken);

    // Tampered ciphertext must throw
    const parsed = JSON.parse(encrypted);
    parsed.ct = Buffer.from("tampered").toString("base64");
    assert.throws(() => decryptTrackingToken(JSON.stringify(parsed)));

    // Wrong key must throw
    process.env.ADMISSIONS_TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
    assert.throws(() => decryptTrackingToken(encrypted));
    process.env.ADMISSIONS_TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");

    // Enqueue stores encryptedTrackingToken, never plaintext
    let createdData = null;
    const sentBodies = [];
    const notifService = new AdmissionsNotificationsService({
      hasProviderCredentials: true,
      async send(payload) {
        sentBodies.push(payload.body);
        if (payload.recipient.endsWith("@fail.test")) {
          return { success: false, provider: "MOCK", providerMessageId: "e1", failureReason: "550", isRetryable: true };
        }
        return { success: true, provider: "MOCK", providerMessageId: "m1" };
      },
    });

    await notifService.enqueueNotification(
      { admNotificationOutbox: { create: async ({ data }) => { createdData = data; return data; } } },
      {
        tenantId: "t1",
        schoolId: "s1",
        applicationId: "a1",
        recipientEmail: "ok@example.invalid",
        eventType: "APPLICATION_SUBMITTED",
        idempotencyKey: "a1:SUBMITTED",
        rawTrackingToken: rawToken,
        templateContext: {
          schoolName: "Greenfield Academy",
          applicantName: "Ada Lovelace",
          guardianName: "Anne Lovelace",
          applicationRef: "ADM-GFA-2027-0001",
        },
      }
    );
    assert.equal(createdData.body.includes(rawToken), false);
    assert.ok(createdData.encryptedTrackingToken);

    // Process: SENT clears encryptedTrackingToken, FAILED retains it
    const updates = [];
    await notifService.processPendingNotifications(10, {
      admNotificationOutbox: {
        findMany: async () => [
          { id: "n1", recipientEmail: "ok@example.invalid", subject: "S1", body: "B1", encryptedTrackingToken: encrypted, attemptCount: 0, maxAttempts: 3 },
          { id: "n2", recipientEmail: "bad@fail.test", subject: "S2", body: "B2", encryptedTrackingToken: encrypted, attemptCount: 0, maxAttempts: 3 },
        ],
        update: async ({ where, data }) => updates.push({ id: where.id, ...data }),
      },
    });

    assert.match(sentBodies[0], /\/admissions\/track\/secret-raw-tracking-token-123/);
    assert.equal(updates[0].status, "SENT");
    assert.equal(updates[0].encryptedTrackingToken, null);
    assert.equal(updates[1].status, "FAILED");
    assert.equal(updates[1].encryptedTrackingToken, undefined);
  } finally {
    if (prevKey === undefined) {
      delete process.env.ADMISSIONS_TOKEN_ENCRYPTION_KEY;
    } else {
      process.env.ADMISSIONS_TOKEN_ENCRYPTION_KEY = prevKey;
    }
  }
});
