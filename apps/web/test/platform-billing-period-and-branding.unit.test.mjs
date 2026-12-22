import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("Platform Billing page includes Academic Session/Term/All-Time selectors and CortexEdu branding", () => {
  const src = fs.readFileSync(
    path.resolve("apps/web/src/app/dashboard/finance/platform-billing/page.tsx"),
    "utf8",
  );
  assert.match(src, /CortexEdu Platform Billing/);
  assert.match(src, /aria-label="Academic Session"/);
  assert.match(src, /aria-label="Academic Term"/);
  assert.match(src, /All Sessions \(All-Time\)/);
  assert.match(src, /academicTermId=\$\{encodeURIComponent\(selectedAcademicTermId\)\}/);
});

test("Super Admin & Login pages use CortexEdu user-facing branding", () => {
  const platformSrc = fs.readFileSync(
    path.resolve("apps/web/src/app/dashboard/platform/page.tsx"),
    "utf8",
  );
  assert.match(platformSrc, /CortexEdu Platform Overview/);
  assert.match(platformSrc, /CortexEdu Platform Super Administrators/);

  const schoolsSrc = fs.readFileSync(
    path.resolve("apps/web/src/app/dashboard/platform/schools/page.tsx"),
    "utf8",
  );
  assert.match(schoolsSrc, /CortexEdu platform school provisioning/);

  const headerSrc = fs.readFileSync(
    path.resolve("apps/web/src/components/dashboard/dashboard-header.tsx"),
    "utf8",
  );
  assert.match(headerSrc, /CortexEdu Platform Administration/);

  const loginSrc = fs.readFileSync(
    path.resolve("apps/web/src/app/login/page.tsx"),
    "utf8",
  );
  assert.match(loginSrc, /Sign In to CortexEdu/);
  assert.match(loginSrc, /Apply for CortexEdu/);
  assert.match(loginSrc, /name@cortexedu\.com/);
});
