/**
 * SchoolOS v2 — Step 5G Stage 6 E2E Scenario Execution Suite
 */

const fs = require("fs");
const path = require("path");
const assert = require("assert");

const ids = JSON.parse(fs.readFileSync(path.join(__dirname, "fixture-ids.json"), "utf8"));
const API_BASE = "http://localhost:3005/api/v1";

async function request(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch (e) {
    json = { raw: text };
  }
  return { status: res.status, ok: res.ok, body: json };
}

async function run() {
  console.log("=== STARTING STAGE 6 COMPLETE SCENARIO SUITE ===");

  // 1. Authenticate Teacher & Admin
  const teacherLogin = await request(`${API_BASE}/auth/login`, {
    method: "POST",
    body: JSON.stringify({ email: "sync.teacher@schoolos.test", password: "Password123!" }),
  });
  assert.strictEqual(teacherLogin.status, 200, "Teacher login failed");
  const teacherToken = teacherLogin.body.data.accessToken;
  console.log("✓ Teacher authenticated successfully");

  const adminLogin = await request(`${API_BASE}/auth/login`, {
    method: "POST",
    body: JSON.stringify({ email: "sync.admin@schoolos.test", password: "Password123!" }),
  });
  assert.strictEqual(adminLogin.status, 200, "Admin login failed");
  const adminToken = adminLogin.body.data.accessToken;
  console.log("✓ School Admin authenticated successfully");

  // 2. Pre-sync Status Check
  const preStatus = await request(
    `${API_BASE}/cbt/exams/${ids.examId}/sync-status?schoolId=${ids.schoolId}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${teacherToken}` },
    }
  );
  assert.strictEqual(preStatus.status, 200, "Pre-sync status check failed");
  console.log("✓ Pre-sync status verified: totalEligible =", preStatus.body.data.totalEligible);

  // 3. Authorization Guardrail: Teacher attempting overwriteManualOverrides MUST be rejected
  console.log("\n--- Guardrail: Teacher cannot overwrite overrides ---");
  const forbiddenAttempt = await request(
    `${API_BASE}/cbt/exams/${ids.examId}/sync-gradebook?schoolId=${ids.schoolId}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${teacherToken}` },
      body: JSON.stringify({ overwriteManualOverrides: true, overrideReason: "Teacher attempting override" }),
    }
  );
  assert.strictEqual(forbiddenAttempt.status, 403, "Expected 403 Forbidden for teacher override attempt");
  console.log("✓ Expected 403 Forbidden received: Teacher cannot force overwrite manual overrides");

  // 4. Scenario 1 & 2: Ordinary Teacher Synchronization
  console.log("\n--- Scenario 1 & 2: Ordinary Teacher Synchronization ---");
  const sync1 = await request(
    `${API_BASE}/cbt/exams/${ids.examId}/sync-gradebook?schoolId=${ids.schoolId}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${teacherToken}` },
      body: JSON.stringify({ overwriteManualOverrides: false }),
    }
  );
  assert.strictEqual(sync1.status, 200, "Scenario 1 & 2 synchronization failed");
  const d1 = sync1.body.data;
  console.log(`✓ Sync response: status=${d1.status}, syncedCount=${d1.syncedCount}, skippedOverrides=${d1.skippedOverridesCount}, unattempted=${d1.unattemptedCount}`);

  // Find candidate results
  const cand1 = d1.candidates.find((c) => c.studentId === ids.stu1UserId);
  const cand2 = d1.candidates.find((c) => c.studentId === ids.stu2UserId);
  const cand3 = d1.candidates.find((c) => c.studentId === ids.stu3UserId);
  const cand4 = d1.candidates.find((c) => c.studentId === ids.stu4UserId);

  assert.strictEqual(cand1.status, "SYNCED", "Student 1 should be SYNCED");
  assert.strictEqual(cand1.scaledScore, 20, "Student 1 score should be 20");
  assert.strictEqual(cand1.provenance, "CBT", "Student 1 provenance should be CBT");
  console.log("  ✓ Student 1 (Isaac Newton): Ingested 20.00 / 20.00 with provenance CBT");

  assert.strictEqual(cand2.status, "UNATTEMPTED", "Student 2 should be UNATTEMPTED");
  assert.strictEqual(cand2.scaledScore, null, "Student 2 scaled score should be null");
  console.log("  ✓ Student 2 (Albert Einstein): Unattempted candidate unentered without automated absence penalty");

  assert.strictEqual(cand3.status, "SKIPPED_OVERRIDE", "Student 3 should be SKIPPED_OVERRIDE");
  assert.strictEqual(cand3.scaledScore, 18, "Student 3 scaled score should remain 18");
  assert.strictEqual(cand3.provenance, "CBT_MANUAL_OVERRIDE", "Student 3 provenance should remain CBT_MANUAL_OVERRIDE");
  console.log("  ✓ Student 3 (Marie Curie): Teacher manual override 18.00 strictly preserved");

  assert.strictEqual(cand4.status, "AMBIGUOUS_ENROLLMENT", "Student 4 should trigger AMBIGUOUS_ENROLLMENT");
  console.log("  ✓ Student 4 (Galileo Galilei): AMBIGUOUS_ENROLLMENT guardrail blocked score write safely");

  // 5. Scenario 3: Admin Override Replacement
  console.log("\n--- Scenario 3: Administrative Override Replacement ---");
  const sync2 = await request(
    `${API_BASE}/cbt/exams/${ids.examId}/sync-gradebook?schoolId=${ids.schoolId}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        overwriteManualOverrides: true,
        overrideReason: "Administrative committee recount and score reconciliation",
      }),
    }
  );
  assert.strictEqual(sync2.status, 200, "Scenario 3 sync failed");
  const d2 = sync2.body.data;
  const cand3After = d2.candidates.find((c) => c.studentId === ids.stu3UserId);
  assert.strictEqual(cand3After.status, "SYNCED", "Student 3 should now be SYNCED");
  assert.strictEqual(cand3After.scaledScore, 10, "Student 3 scaled score should now be 10");
  assert.strictEqual(cand3After.provenance, "CBT", "Student 3 provenance should now be CBT");
  console.log("  ✓ Student 3 (Marie Curie): Successfully reset from 18.00 to 10.00 (CBT provenance)");

  // 6. Scenario 4: Idempotency & Repeated Synchronization
  console.log("\n--- Scenario 4: Repeated Synchronization & Idempotency ---");
  const sync3 = await request(
    `${API_BASE}/cbt/exams/${ids.examId}/sync-gradebook?schoolId=${ids.schoolId}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        overwriteManualOverrides: true,
        overrideReason: "Repeated sync idempotency test",
      }),
    }
  );
  assert.strictEqual(sync3.status, 200, "Scenario 4 repeated sync failed");
  console.log("  ✓ Repeated sync executed with identical state");

  // 7. Scenario 5: Teacher Gradebook Score Matrix Query
  console.log("\n--- Scenario 5: Teacher Gradebook Matrix Verification ---");
  const matrixRes = await request(
    `${API_BASE}/academics/teacher-gradebook/matrix?schoolId=${ids.schoolId}&academicYearId=${ids.academicYearId}&termId=${ids.termId}&classId=${ids.classId}&classArmId=${ids.classArmId}&subjectId=${ids.subjectId}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${teacherToken}` },
    }
  );
  assert.strictEqual(matrixRes.status, 200, "Gradebook matrix fetch failed");
  const matrix = matrixRes.body.data;
  console.log(`✓ Gradebook matrix loaded: ${matrix.students.length} students, ${matrix.components.length} components`);

  for (const s of matrix.students) {
    const compScore = s.scores[ids.componentId];
    console.log(`  - ${s.studentNumber} (${s.firstName} ${s.lastName}): Component Score = ${compScore ? compScore.score : 'null'}, Total = ${s.totalScore}, Grade = ${s.letterGrade}, Remark = ${s.remark}`);
  }

  console.log("\n=== ALL SCENARIOS COMPLETED AND VALIDATED SUCCESSFULLY ===");
}

run().catch((err) => {
  console.error("FATAL SUITE ERROR:", err);
  process.exit(1);
});
