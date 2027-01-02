import test from "node:test";
import assert from "node:assert/strict";
import { EmailAdapter } from "../dist/modules/finance/notifications/adapters/email.adapter.js";

test("EmailAdapter detects RESEND_API_KEY, ignores SMTP/Postmark stubs, and sends via Resend API", async () => {
  const prevResend = process.env.RESEND_API_KEY;
  const prevSendgrid = process.env.SENDGRID_API_KEY;
  const prevSmtp = process.env.SMTP_HOST;
  const prevFetch = globalThis.fetch;

  try {
    delete process.env.RESEND_API_KEY;
    delete process.env.SENDGRID_API_KEY;
    process.env.SMTP_HOST = "smtp.example.invalid";

    const adapter = new EmailAdapter();
    assert.equal(adapter.hasProviderCredentials, false);

    process.env.RESEND_API_KEY = "re_test_key_123";
    assert.equal(adapter.hasProviderCredentials, true);

    let capturedUrl = "";
    let capturedInit = null;
    globalThis.fetch = async (url, init) => {
      capturedUrl = url;
      capturedInit = init;
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: "re_msg_001" }),
      };
    };

    const okRes = await adapter.send({
      notificationId: "n1",
      recipient: "guardian@example.invalid",
      subject: "Test Subject",
      title: "Test Subject",
      body: "Hello Guardian",
    });

    assert.equal(okRes.success, true);
    assert.equal(okRes.provider, "RESEND");
    assert.equal(okRes.providerMessageId, "re_msg_001");
    assert.equal(capturedUrl, "https://api.resend.com/emails");
    assert.equal(capturedInit.headers.Authorization, "Bearer re_test_key_123");
    const parsedBody = JSON.parse(capturedInit.body);
    assert.equal(parsedBody.from, "CortexEdu <notifications@thecortexsystems.com>");
    assert.deepEqual(parsedBody.to, ["guardian@example.invalid"]);
    assert.equal(parsedBody.subject, "Test Subject");
    assert.equal(parsedBody.text, "Hello Guardian");

    // HTTP rejection
    globalThis.fetch = async () => ({
      ok: false,
      status: 422,
      text: async () => "Invalid domain",
    });
    const failHttp = await adapter.send({
      notificationId: "n2",
      recipient: "guardian@example.invalid",
      subject: "Test",
      title: "Test",
      body: "Body",
    });
    assert.equal(failHttp.success, false);
    assert.equal(failHttp.provider, "RESEND");
    assert.equal(failHttp.isRetryable, false);

    // Network failure
    globalThis.fetch = async () => {
      throw new Error("Network timeout");
    };
    const failNet = await adapter.send({
      notificationId: "n3",
      recipient: "guardian@example.invalid",
      subject: "Test",
      title: "Test",
      body: "Body",
    });
    assert.equal(failNet.success, false);
    assert.equal(failNet.isRetryable, true);
  } finally {
    globalThis.fetch = prevFetch;
    if (prevResend === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResend;
    if (prevSendgrid === undefined) delete process.env.SENDGRID_API_KEY;
    else process.env.SENDGRID_API_KEY = prevSendgrid;
    if (prevSmtp === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = prevSmtp;
  }
});
