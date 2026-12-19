import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

test("Homework StorageService uses private R2 in production without mkdirSync", async () => {
  const { StorageService } = await import(
    "../dist/modules/homework/services/storage.service.js"
  );

  const prevEnv = process.env.NODE_ENV;
  const prevAcc = process.env.R2_ACCOUNT_ID;
  const prevKey = process.env.R2_ACCESS_KEY_ID;
  const prevSec = process.env.R2_SECRET_ACCESS_KEY;
  const prevBucket = process.env.R2_BUCKET_NAME;

  const objects = new Map();
  const mockS3 = {
    send: async (cmd) => {
      const name = cmd.constructor?.name;
      if (name === "PutObjectCommand") {
        objects.set(cmd.input.Key, cmd.input.Body);
        return {};
      }
      if (name === "GetObjectCommand") {
        if (!objects.has(cmd.input.Key)) {
          const err = new Error("Not found");
          err.name = "NoSuchKey";
          throw err;
        }
        const buf = objects.get(cmd.input.Key);
        return { Body: { transformToByteArray: async () => new Uint8Array(buf) } };
      }
      if (name === "DeleteObjectCommand") {
        objects.delete(cmd.input.Key);
        return {};
      }
      return {};
    },
  };

  try {
    process.env.NODE_ENV = "production";
    process.env.R2_ACCOUNT_ID = "acc-test";
    process.env.R2_ACCESS_KEY_ID = "key-test";
    process.env.R2_SECRET_ACCESS_KEY = "sec-test";
    process.env.R2_BUCKET_NAME = "cortexedu-prod-media";

    const svc = new StorageService(mockS3);
    const pdfBytes = Buffer.from("%PDF-1.4\nhello", "utf8");

    const stored = await svc.saveBinaryFile({
      tenantId: "tenant-1",
      schoolId: "school-1",
      contextType: "SUBMISSION",
      originalFileName: "homework.pdf",
      declaredMimeType: "application/pdf",
      buffer: pdfBytes,
    });

    assert.match(stored.storageKey, /^tenants\/tenant-1\/schools\/school-1\/submission\/.+\.pdf$/);
    assert.match(stored.fileUrl, /^\/api\/v1\/homework\/attachments\/download\?key=/);

    const fetched = await svc.getBinaryFile(stored.storageKey);
    assert.equal(fetched.exists, true);
    assert.equal(fetched.buffer.toString("utf8"), "%PDF-1.4\nhello");

    assert.equal(await svc.deleteBinaryFile(stored.storageKey), true);
    const missing = await svc.getBinaryFile(stored.storageKey);
    assert.equal(missing.exists, false);
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    if (prevAcc === undefined) delete process.env.R2_ACCOUNT_ID;
    else process.env.R2_ACCOUNT_ID = prevAcc;
    if (prevKey === undefined) delete process.env.R2_ACCESS_KEY_ID;
    else process.env.R2_ACCESS_KEY_ID = prevKey;
    if (prevSec === undefined) delete process.env.R2_SECRET_ACCESS_KEY;
    else process.env.R2_SECRET_ACCESS_KEY = prevSec;
    if (prevBucket === undefined) delete process.env.R2_BUCKET_NAME;
    else process.env.R2_BUCKET_NAME = prevBucket;
  }
});

test("Homework StorageService preserves local filesystem behavior in test mode", async () => {
  const { StorageService } = await import(
    "../dist/modules/homework/services/storage.service.js"
  );

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hw-storage-test-"));
  const prevDir = process.env.STORAGE_LOCAL_DIR;
  const prevEnv = process.env.NODE_ENV;
  try {
    process.env.NODE_ENV = "test";
    process.env.STORAGE_LOCAL_DIR = tmpDir;

    const svc = new StorageService();
    const pdfBytes = Buffer.from("%PDF-1.4\nlocal", "utf8");
    const stored = await svc.saveBinaryFile({
      tenantId: "t1",
      schoolId: "s1",
      contextType: "ASSIGNMENT",
      originalFileName: "sheet.pdf",
      declaredMimeType: "application/pdf",
      buffer: pdfBytes,
    });

    const fetched = await svc.getBinaryFile(stored.storageKey);
    assert.equal(fetched.exists, true);
    assert.equal(await svc.deleteBinaryFile(stored.storageKey), true);
  } finally {
    if (prevDir === undefined) delete process.env.STORAGE_LOCAL_DIR;
    else process.env.STORAGE_LOCAL_DIR = prevDir;
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
