import test from "node:test";
import assert from "node:assert/strict";
import { AdmissionsDocumentsService } from "../dist/modules/admissions/services/admissions-documents.service.js";

function createMockStorage(overrides = {}) {
  const deleted = [];
  return {
    deleted,
    driver: "MOCK_R2",
    async generatePresignedUploadUrl({ storageKey, ttlSeconds }) {
      return {
        uploadUrl: `https://r2.example.invalid/put/${storageKey}`,
        storageKey,
        storageDriver: "MOCK_R2",
        expiresInSeconds: ttlSeconds || 300,
      };
    },
    async headObject() {
      return { contentLength: 1024, contentType: "application/pdf" };
    },
    async getByteRange() {
      return Buffer.from("%PDF-1.4\n%...");
    },
    async deleteObject(key) {
      deleted.push(key);
    },
    async generatePresignedDownloadUrl(key, ttl) {
      return `https://r2.example.invalid/get/${key}?ttl=${ttl}`;
    },
    getPublicUrl(key) {
      return `https://r2.example.invalid/public/${key}`;
    },
    ...overrides,
  };
}

test("AdmissionsDocumentsService creates upload intent, confirms valid PDF, and blocks intent reuse", async () => {
  const storage = createMockStorage();
  const service = new AdmissionsDocumentsService(storage, { enqueueNotification: async () => null });

  const mockDb = {
    admissionApplication: {
      findUnique: async () => ({
        id: "app-1",
        tenantId: "t1",
        schoolId: "s1",
        publishedForm: { requiredDocuments: [{ key: "birth_cert", label: "Birth Certificate", maxSizeBytes: 5_000_000 }] },
      }),
    },
    $transaction: async (fn) =>
      fn({
        admApplicationDocument: {
          create: async ({ data }) => ({ id: "doc-1", ...data, createdAt: new Date() }),
        },
        securityAuditLog: { create: async () => ({}) },
      }),
  };

  const intent = await service.createUploadIntent(
    "raw-token-1",
    { documentKey: "birth_cert", originalFilename: "birth.pdf", mimeType: "application/pdf", sizeBytes: 1024 },
    mockDb
  );
  assert.ok(intent.uploadUrl.includes("admissions/t1/s1/app-1/"));

  const doc = await service.confirmUpload("raw-token-1", { intentToken: intent.intentToken }, mockDb);
  assert.equal(doc.status, "PENDING_REVIEW");

  // Reuse must be rejected
  await assert.rejects(() => service.confirmUpload("raw-token-1", { intentToken: intent.intentToken }, mockDb), /already been used/);
});

test("AdmissionsDocumentsService rejects invalid MIME, extension, oversized file, and bad magic bytes (deleting R2 object)", async () => {
  const storage = createMockStorage({
    async getByteRange() {
      return Buffer.from("MZ\x90\x00not-a-pdf");
    },
  });
  const service = new AdmissionsDocumentsService(storage);
  const mockDb = {
    admissionApplication: {
      findUnique: async () => ({ id: "app-1", tenantId: "t1", schoolId: "s1", publishedForm: { requiredDocuments: [] } }),
    },
  };

  await assert.rejects(
    () => service.createUploadIntent("tok", { documentKey: "doc", originalFilename: "x.exe", mimeType: "application/x-msdownload", sizeBytes: 100 }, mockDb),
    /Unsupported document MIME type/
  );

  await assert.rejects(
    () => service.createUploadIntent("tok", { documentKey: "doc", originalFilename: "x.jpg", mimeType: "application/pdf", sizeBytes: 100 }, mockDb),
    /extension does not match/
  );

  await assert.rejects(
    () => service.createUploadIntent("tok", { documentKey: "doc", originalFilename: "x.pdf", mimeType: "application/pdf", sizeBytes: 10_000_000 }, mockDb),
    /exceeds maximum/
  );

  const intent = await service.createUploadIntent("tok", { documentKey: "doc", originalFilename: "x.pdf", mimeType: "application/pdf", sizeBytes: 500 }, mockDb);
  await assert.rejects(() => service.confirmUpload("tok", { intentToken: intent.intentToken }, mockDb));
  assert.equal(storage.deleted.length, 1);
});

test("AdmissionsDocumentsService cleans up R2 object on DB failure and enforces review + notifications", async () => {
  const storage = createMockStorage();
  let enqueued = 0;
  const service = new AdmissionsDocumentsService(storage, {
    async enqueueNotification() {
      enqueued += 1;
      return {};
    },
  });

  const mockDbFail = {
    admissionApplication: {
      findUnique: async () => ({ id: "app-1", tenantId: "t1", schoolId: "s1", publishedForm: { requiredDocuments: [] } }),
    },
    $transaction: async () => {
      throw new Error("DB write failed");
    },
  };

  const intent = await service.createUploadIntent("tok", { documentKey: "doc", originalFilename: "x.pdf", mimeType: "application/pdf", sizeBytes: 500 }, mockDbFail);
  await assert.rejects(() => service.confirmUpload("tok", { intentToken: intent.intentToken }, mockDbFail), /DB write failed/);
  assert.equal(storage.deleted.length, 1);

  const reviewed = await service.reviewDocument(
    "t1",
    "s1",
    "app-1",
    "doc-1",
    "admin-1",
    { schoolId: "s1", decision: "RESUBMISSION_REQUIRED", remarks: "Blurry scan" },
    {
      $transaction: async (fn) =>
        fn({
          admApplicationDocument: {
            findFirst: async () => ({
              id: "doc-1",
              application: {
                applicationRef: "ADM-1",
                applicant: { firstName: "Ada", lastName: "Lovelace", guardianName: "Anne", guardianEmail: "g@example.invalid" },
              },
            }),
            update: async ({ data }) => ({ id: "doc-1", ...data }),
          },
          securityAuditLog: { create: async () => ({}) },
        }),
    }
  );
  assert.equal(reviewed.status, "RESUBMISSION_REQUIRED");
  assert.equal(enqueued, 1);
});

test("R2StorageProvider generates presigned download URL with attachment disposition and fails on missing config", async () => {
  const { R2StorageProvider } = await import("../dist/modules/website/providers/r2-storage.provider.js");

  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    assert.throws(() => new R2StorageProvider({ accountId: "", accessKeyId: "", secretAccessKey: "", bucketName: "" }));
  } finally {
    process.env.NODE_ENV = prevEnv;
  }

  const r2 = new R2StorageProvider({
    accountId: "acc123",
    accessKeyId: "key123",
    secretAccessKey: "sec123",
    bucketName: "admissions-private",
  });
  const url = await r2.generatePresignedDownloadUrl("admissions/t1/s1/app1/doc.pdf", 60, 'my"file.pdf');
  assert.match(url, /admissions-private/);
  assert.match(url, /response-content-disposition=attachment/i);
});

test("LocalStorageProvider generates signed local download URL and PublicAdmissionsController rejects non-dev or invalid tokens", async () => {
  const { LocalStorageProvider } = await import("../dist/modules/website/providers/local-storage.provider.js");
  const { PublicAdmissionsController } = await import(
    "../dist/modules/admissions/controllers/public-admissions.controller.js"
  );

  const local = new LocalStorageProvider();
  const url = await local.generatePresignedDownloadUrl("admissions/t1/s1/app1/doc.pdf", 60, "doc.pdf");
  assert.match(url, /\/api\/v1\/public\/admissions\/local-download\?token=/);

  const ctrl = new PublicAdmissionsController({}, {});
  const prevEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "production";
    await assert.rejects(() => ctrl.localDownload("bad.token", {}), /Not found/);

    process.env.NODE_ENV = "development";
    await assert.rejects(() => ctrl.localDownload("invalid-token", {}), /Invalid download token/);
  } finally {
    process.env.NODE_ENV = prevEnv;
  }
});

test("AdmissionsService validates requiredDocuments on publishForm and updatePublishedForm", async () => {
  const { AdmissionsService } = await import("../dist/modules/admissions/services/admissions.service.js");
  const service = new AdmissionsService({ enqueueNotification: async () => null });

  await assert.rejects(
    () =>
      service.publishForm("t1", "u1", {
        schoolId: "s1",
        cycleId: "c1",
        targetClassId: "cl1",
        title: "Form",
        workflowStages: [{ key: "DOC", label: "Doc", type: "DOCUMENT_CHECK", order: 1 }],
        fieldsSchema: [],
        requiredDocuments: [
          { key: "birth_cert", label: "Birth Cert", required: true, allowedTypes: ["PDF"], maxSizeBytes: 5_000_000 },
          { key: "birth_cert", label: "Dup", required: false, allowedTypes: ["PNG"], maxSizeBytes: 5_000_000 },
        ],
      }),
    /Duplicate document key/
  );

  await assert.rejects(
    () =>
      service.updatePublishedForm("t1", "s1", "f1", "u1", {
        schoolId: "s1",
        requiredDocuments: [
          { key: "bad_doc", label: "Bad", required: true, allowedTypes: ["EXE"], maxSizeBytes: 1000 },
        ],
      }),
    /Unsupported document type/
  );
});

test("AdmissionsService rejects empty requiredDocuments label", async () => {
  const { AdmissionsService } = await import("../dist/modules/admissions/services/admissions.service.js");
  const service = new AdmissionsService({ enqueueNotification: async () => null });

  await assert.rejects(
    () =>
      service.publishForm("t1", "u1", {
        schoolId: "s1",
        cycleId: "c1",
        targetClassId: "cl1",
        title: "Form",
        workflowStages: [{ key: "DOC", label: "Doc", type: "DOCUMENT_CHECK", order: 1 }],
        fieldsSchema: [],
        requiredDocuments: [
          { key: "birth_cert", label: "   ", required: true, allowedTypes: ["PDF"], maxSizeBytes: 5_000_000 },
        ],
      }),
    /non-empty label/
  );
});
