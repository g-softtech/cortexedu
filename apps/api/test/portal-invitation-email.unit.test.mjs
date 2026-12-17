import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const emailServicePath = path.resolve("apps/api/src/modules/common/email/transactional-email.service.ts");
const staffServicePath = path.resolve("apps/api/src/modules/staff/services/staff.service.ts");
const portalIdentityServicePath = path.resolve("apps/api/src/modules/portal/services/portal-identity.service.ts");

test("TransactionalEmailService defaults resendFromName to CortexEdu", () => {
  const src = fs.readFileSync(emailServicePath, "utf8");
  assert.match(src, /RESEND_FROM_NAME\s*\|\|\s*"CortexEdu"/);
  assert.doesNotMatch(src, /SENDER_API_TOKEN|api\.sender\.net/);
});

test("StaffService wires TransactionalEmailService with /activate/staff?token= and deliveryStatus", () => {
  const src = fs.readFileSync(staffServicePath, "utf8");
  assert.match(src, /TransactionalEmailService/);
  assert.match(src, /\/activate\/staff\?token=\$\{rawToken\}/);
  assert.match(src, /deliveryStatus/);
  assert.match(src, /deliveryProvider/);
  assert.match(src, /deliveryFailureReason/);
  assert.match(src, /activationUrl/);
  assert.match(src, /activationToken:\s*rawToken/);
});

test("PortalIdentityService wires TransactionalEmailService with /activate/guardian?token= and deliveryStatus", () => {
  const src = fs.readFileSync(portalIdentityServicePath, "utf8");
  assert.match(src, /TransactionalEmailService/);
  assert.match(src, /\/activate\/guardian\?token=\$\{rawToken\}/);
  assert.match(src, /deliveryStatus/);
  assert.match(src, /deliveryProvider/);
  assert.match(src, /deliveryFailureReason/);
  assert.match(src, /activationUrl/);
  assert.match(src, /invitationToken:\s*rawToken/);
});

test("TransactionalEmailService handles MANUAL_ONLY, SENT, FAILED, and timeout outcomes with mocked Resend fetch", async () => {
  const { TransactionalEmailService } = await import("../dist/modules/common/email/transactional-email.service.js");
  const svc = new TransactionalEmailService();

  const prevKey = process.env.RESEND_API_KEY;
  const prevFrom = process.env.RESEND_FROM_EMAIL;
  const prevFetch = globalThis.fetch;

  try {
    delete process.env.RESEND_API_KEY;
    delete process.env.RESEND_FROM_EMAIL;
    assert.equal(svc.resendFromName, "CortexEdu");

    const manualRes = await svc.send({
      recipient: "staff@example.com",
      subject: "Invite",
      text: "Hello",
    });
    assert.equal(manualRes.deliveryStatus, "MANUAL_ONLY");
    assert.equal(manualRes.provider, "MANUAL_LINK_ONLY");

    process.env.RESEND_API_KEY = "re_test_key";
    process.env.RESEND_FROM_EMAIL = "notifications@thecortexsystems.com";

    globalThis.fetch = async (url, init) => {
      assert.equal(url, "https://api.resend.com/emails");
      const body = JSON.parse(init.body);
      assert.equal(body.from, "CortexEdu <notifications@thecortexsystems.com>");
      assert.deepEqual(body.to, ["guardian@example.com"]);
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ id: "re_msg_123" }),
      };
    };
    const sentRes = await svc.send({
      recipient: "guardian@example.com",
      subject: "Invite",
      text: "Hello",
    });
    assert.equal(sentRes.deliveryStatus, "SENT");
    assert.equal(sentRes.provider, "RESEND");
    assert.equal(sentRes.providerMessageId, "re_msg_123");

    globalThis.fetch = async () => ({
      ok: false,
      status: 422,
      text: async () => JSON.stringify({ message: "Domain not verified" }),
    });
    const failedRes = await svc.send({
      recipient: "guardian@example.com",
      subject: "Invite",
      text: "Hello",
    });
    assert.equal(failedRes.deliveryStatus, "FAILED");
    assert.equal(failedRes.provider, "RESEND");
    assert.match(failedRes.failureReason, /Domain not verified/);

    globalThis.fetch = async () => {
      const err = new Error("The operation was aborted");
      err.name = "AbortError";
      throw err;
    };
    const timeoutRes = await svc.send({
      recipient: "guardian@example.com",
      subject: "Invite",
      text: "Hello",
    });
    assert.equal(timeoutRes.deliveryStatus, "FAILED");
    assert.equal(timeoutRes.provider, "RESEND");
    assert.match(timeoutRes.failureReason, /timed out/i);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevKey;
    if (prevFrom === undefined) delete process.env.RESEND_FROM_EMAIL;
    else process.env.RESEND_FROM_EMAIL = prevFrom;
  }
});
