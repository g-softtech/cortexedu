import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeReturnTo,
  shouldHandleUnauthorizedRedirect,
} from "../src/lib/api-client.ts";

test("shouldHandleUnauthorizedRedirect exempts public admissions routes and endpoints", () => {
  assert.equal(
    shouldHandleUnauthorizedRedirect("api/v1/auth/me", "/admissions/abc123", true),
    false
  );
  assert.equal(
    shouldHandleUnauthorizedRedirect("api/v1/auth/me", "/admissions/track/tok123", true),
    false
  );
  assert.equal(
    shouldHandleUnauthorizedRedirect("api/v1/public/admissions/forms/abc123", "/dashboard/admissions", true),
    false
  );
});

test("shouldHandleUnauthorizedRedirect still redirects protected dashboard routes on expired session", () => {
  assert.equal(
    shouldHandleUnauthorizedRedirect("api/v1/admissions/applications", "/dashboard/admissions", true),
    true
  );
  assert.equal(
    shouldHandleUnauthorizedRedirect("api/v1/auth/me", "/dashboard/admissions/app-1", true),
    true
  );
});

test("sanitizeReturnTo excludes public admissions routes and unsafe URLs", () => {
  assert.equal(sanitizeReturnTo("/admissions/abc123"), null);
  assert.equal(sanitizeReturnTo("/admissions/track/tok123"), null);
  assert.equal(sanitizeReturnTo("//evil.com"), null);
  assert.equal(sanitizeReturnTo("/dashboard/admissions"), "/dashboard/admissions");
});
