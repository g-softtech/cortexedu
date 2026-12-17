import test from "node:test";
import assert from "node:assert/strict";

test("resolveCorsOrigins supports CORS_ORIGINS, FRONTEND_URL, WEB_APP_URL, localhost defaults, and rejects wildcard", async () => {
  const { resolveCorsOrigins, isCorsOriginAllowed } = await import(
    "../dist/modules/common/cors.helper.js"
  );

  const origins = resolveCorsOrigins({
    CORS_ORIGINS: "https://cortexedu-web.onrender.com/, https://app.thecortexsystems.com, *",
    FRONTEND_URL: "https://portal.thecortexsystems.com/",
    WEB_APP_URL: "https://cortexedu-web.onrender.com",
  });

  assert.ok(origins.includes("https://cortexedu-web.onrender.com"));
  assert.ok(origins.includes("https://app.thecortexsystems.com"));
  assert.ok(origins.includes("https://portal.thecortexsystems.com"));
  assert.ok(origins.includes("http://localhost:3002"));
  assert.ok(origins.includes("http://127.0.0.1:3002"));
  assert.equal(origins.includes("*"), false);

  assert.equal(isCorsOriginAllowed("https://cortexedu-web.onrender.com", origins), true);
  assert.equal(isCorsOriginAllowed("https://app.thecortexsystems.com/", origins), true);
  assert.equal(isCorsOriginAllowed(undefined, origins), true);
  assert.equal(isCorsOriginAllowed("https://evil.example.com", origins), false);
});
