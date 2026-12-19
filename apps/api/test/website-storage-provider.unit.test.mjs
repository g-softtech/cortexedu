import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("WebsiteModule does not register or export standalone LocalStorageProvider", () => {
  const src = fs.readFileSync(
    path.resolve("apps/api/src/modules/website/website.module.ts"),
    "utf8",
  );
  assert.doesNotMatch(src, /LocalStorageProvider/);
  assert.match(src, /STORAGE_PROVIDER_TOKEN/);
  assert.match(src, /createStorageProvider\(\)/);
});

test("createStorageProvider selects R2 in production without constructing LocalStorageProvider", async () => {
  const { createStorageProvider } = await import(
    "../dist/modules/website/providers/storage.provider.factory.js"
  );
  const { R2StorageProvider } = await import(
    "../dist/modules/website/providers/r2-storage.provider.js"
  );
  const { LocalStorageProvider } = await import(
    "../dist/modules/website/providers/local-storage.provider.js"
  );

  const prevEnv = process.env.NODE_ENV;
  const prevAcc = process.env.R2_ACCOUNT_ID;
  const prevKey = process.env.R2_ACCESS_KEY_ID;
  const prevSec = process.env.R2_SECRET_ACCESS_KEY;
  const prevBucket = process.env.R2_BUCKET_NAME;
  const prevDriver = process.env.STORAGE_DRIVER;

  try {
    process.env.NODE_ENV = "production";
    process.env.STORAGE_DRIVER = "R2";
    process.env.R2_ACCOUNT_ID = "acc-test";
    process.env.R2_ACCESS_KEY_ID = "key-test";
    process.env.R2_SECRET_ACCESS_KEY = "sec-test";
    process.env.R2_BUCKET_NAME = "cortexedu-prod-media";

    const prodProvider = createStorageProvider();
    assert.ok(prodProvider instanceof R2StorageProvider);

    process.env.NODE_ENV = "test";
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
    const devProvider = createStorageProvider();
    assert.ok(devProvider instanceof LocalStorageProvider);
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
    if (prevDriver === undefined) delete process.env.STORAGE_DRIVER;
    else process.env.STORAGE_DRIVER = prevDriver;
  }
});
