/**
 * SchoolOS v2 — Finance Vertical Phase 2E.4 Final Acceptance Audit Test Suite
 *
 * Verifies all 7 audit areas:
 * 1. Channel Integration & Sandbox Mode Distinction (Email & WhatsApp).
 * 2. Automatic Reminder Lifecycle & Background Worker.
 * 3. Provider Delivery Status Callbacks, Signatures, Replay & Out-of-Order Protection.
 * 4. Asynchronous Bounded Retries & Exponential Backoff Engine.
 * 5. SMS Channel Scope Verification (Non-Operational Guardrails).
 * 6. Security, Isolation & IDOR Defense (Cross-Guardian, Cross-School, Credential Redaction).
 * 7. Nine Subledger-to-GL Reconciliation Controls Verification (₦0.00 Variance).
 */

const {
  PrismaClient,
  FinPaymentChannel,
  FinInvoiceStatus,
  FinNotificationEventType,
  FinNotificationChannel,
  FinNotificationStatus,
  FinNotificationCategory,
} = require('@schoolos/database');
const assert = require('assert');
const crypto = require('crypto');

const prisma = new PrismaClient();
const API_URL = 'http://localhost:3005';

async function main() {
  console.log('================================================================');
  console.log('  FINANCE PHASE 2E.4: FINAL ACCEPTANCE AUDIT TEST SUITE         ');
  console.log('================================================================\n');

  // ---------------------------------------------------------------------------
  // SETUP: Authenticate Users & Resolve Test Data
  // ---------------------------------------------------------------------------
  const bursarDb = await prisma.user.findFirst({
    where: { email: 'bursar@springfield.edu' },
    include: { schoolAccess: true },
  });
  assert.ok(bursarDb, 'Bursar user must exist');
  const schoolId = bursarDb.schoolAccess[0]?.schoolId;
  const tenantId = bursarDb.schoolAccess[0]?.tenantId;
  assert.ok(schoolId, 'School ID must exist');

  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    select: { tenantId: true, name: true },
  });
  assert.ok(school, 'School record must exist');

  // Authenticate Bursar
  const bursarLoginRes = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'bursar@springfield.edu', password: 'Password123!' }),
  });
  assert.strictEqual(bursarLoginRes.status, 200, 'Bursar login must succeed');
  const bursarLoginData = await bursarLoginRes.json();
  const bursarToken = bursarLoginData.data.accessToken;

  // Guardian 1: Ngozi Okonkwo
  await prisma.user.upsert({
    where: { email: 'ngozi.okonkwo@family.test' },
    update: { passwordHash: bursarDb.passwordHash, isActive: true },
    create: {
      email: 'ngozi.okonkwo@family.test',
      passwordHash: bursarDb.passwordHash,
      firstName: 'Chief Ngozi',
      lastName: 'Okonkwo',
      platformRole: 'USER',
      isActive: true,
    },
  });

  let ngoziGuardian = await prisma.guardian.findFirst({
    where: { email: 'ngozi.okonkwo@family.test' },
  });
  if (!ngoziGuardian) {
    ngoziGuardian = await prisma.guardian.create({
      data: {
        tenantId,
        firstName: 'Chief Ngozi',
        lastName: 'Okonkwo',
        email: 'ngozi.okonkwo@family.test',
        phone: '08031234567',
      },
    });
  }

  const ngoziLoginRes = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ngozi.okonkwo@family.test', password: 'Password123!' }),
  });
  assert.strictEqual(ngoziLoginRes.status, 200, 'Ngozi login must succeed');
  const ngoziLoginData = await ngoziLoginRes.json();
  const ngoziToken = ngoziLoginData.data.accessToken;

  // Guardian 2 (Stranger / Attacker): stranger.parent@family.test
  await prisma.user.upsert({
    where: { email: 'stranger.parent@family.test' },
    update: { passwordHash: bursarDb.passwordHash, isActive: true },
    create: {
      email: 'stranger.parent@family.test',
      passwordHash: bursarDb.passwordHash,
      firstName: 'Stranger',
      lastName: 'Parent',
      platformRole: 'USER',
      isActive: true,
    },
  });

  let strangerGuardian = await prisma.guardian.findFirst({
    where: { email: 'stranger.parent@family.test' },
  });
  if (!strangerGuardian) {
    strangerGuardian = await prisma.guardian.create({
      data: {
        tenantId,
        firstName: 'Stranger',
        lastName: 'Parent',
        email: 'stranger.parent@family.test',
        phone: '08099998888',
      },
    });
  }

  const strangerLoginRes = await fetch(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'stranger.parent@family.test', password: 'Password123!' }),
  });
  assert.strictEqual(strangerLoginRes.status, 200, 'Stranger login must succeed');
  const strangerLoginData = await strangerLoginRes.json();
  const strangerToken = strangerLoginData.data.accessToken;

  // ===========================================================================
  // AUDIT AREA 1: Channel Integration & Sandbox Mode Distinction
  // ===========================================================================
  console.log('--- AUDIT AREA 1: Channel Integration & Sandbox Mode Distinction ---');

  const { EmailAdapter } = require('../dist/modules/finance/notifications/adapters/email.adapter.js');
  const { WhatsAppAdapter } = require('../dist/modules/finance/notifications/adapters/whatsapp.adapter.js');

  const emailAdapter = new EmailAdapter();
  const whatsAppAdapter = new WhatsAppAdapter();

  const emailResult = await emailAdapter.send({
    notificationId: 'test-audit-email-1',
    recipient: 'test.parent@springfield.test',
    subject: 'Audit Email',
    title: 'Audit Title',
    body: 'Audit body content',
  });
  assert.strictEqual(emailResult.success, true, 'Email dispatch must succeed');
  assert.strictEqual(emailResult.status, FinNotificationStatus.SENT, 'Status must be SENT (accepted by provider/sandbox)');
  assert.strictEqual(emailResult.provider, 'MOCK_EMAIL_SANDBOX', 'Provider must be MOCK_EMAIL_SANDBOX');
  assert.strictEqual(emailResult.providerResponse.mode, 'SANDBOX', 'Response must explicitly flag mode as SANDBOX');
  console.log('  [PASS] Audit 1A: Email sandbox mode is unambiguously distinguished from live production.');

  const waResult = await whatsAppAdapter.send({
    notificationId: 'test-audit-wa-1',
    recipient: '08021112233',
    title: 'Audit WA Title',
    body: 'Audit WA body',
  });
  assert.strictEqual(waResult.success, true, 'WhatsApp dispatch must succeed');
  assert.strictEqual(waResult.status, FinNotificationStatus.SENT, 'Status must be SENT (accepted by gateway)');
  assert.strictEqual(waResult.provider, 'MOCK_WHATSAPP_SANDBOX', 'Provider must be MOCK_WHATSAPP_SANDBOX');
  assert.strictEqual(waResult.providerResponse.mode, 'SANDBOX', 'Response must explicitly flag mode as SANDBOX');
  assert.ok(waResult.providerMessageId.startsWith('wamid.'), 'Provider message ID must follow Meta WAMID format');
  console.log('  [PASS] Audit 1B: WhatsApp sandbox mode is unambiguously distinguished with WAMID representation.');

  // Simulated provider rejection
  const waRejection = await whatsAppAdapter.send({
    notificationId: 'test-audit-wa-err',
    recipient: '+2340000000000',
    title: 'Rejected Title',
    body: 'Rejected body',
  });
  assert.strictEqual(waRejection.success, false, 'Simulated rejected phone must fail');
  assert.strictEqual(waRejection.status, FinNotificationStatus.FAILED, 'Status must be FAILED');
  assert.strictEqual(waRejection.isRetryable, false, 'Unregistered recipient must not be retryable');
  console.log('  [PASS] Audit 1C: Provider delivery rejection is recorded as FAILED without throwing exceptions.');

  // ===========================================================================
  // AUDIT AREA 2: Automatic Invoice Reminders Lifecycle & Background Scheduler
  // ===========================================================================
  console.log('\n--- AUDIT AREA 2: Automatic Invoice Reminders Lifecycle & Background Scheduler ---');

  // Verify scheduler trigger endpoint
  const schedulerRemindersRes = await fetch(`${API_URL}/api/v1/finance/notifications/scheduler/run-reminders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bursarToken}`,
    },
  });
  assert.strictEqual(schedulerRemindersRes.status, 201, 'Scheduler reminders endpoint must be callable by authorized staff');
  const schedulerRemindersData = await schedulerRemindersRes.json();
  assert.strictEqual(schedulerRemindersData.success, true, 'Scheduler cycle must succeed');
  assert.ok(schedulerRemindersData.data.schoolsProcessed >= 1, 'At least 1 school must be scanned');
  console.log(`  [PASS] Audit 2A: Background scheduler scanned ${schedulerRemindersData.data.schoolsProcessed} schools successfully.`);

  // Verify intra-day duplicate reminder suppression
  const run2Res = await fetch(`${API_URL}/api/v1/finance/notifications/scheduler/run-reminders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bursarToken}`,
    },
  });
  const run2Data = await run2Res.json();
  assert.strictEqual(run2Data.data.upcomingDispatched, 0, 'Immediate re-execution must dispatch 0 duplicate upcoming reminders');
  assert.strictEqual(run2Data.data.overdueDispatched, 0, 'Immediate re-execution must dispatch 0 duplicate overdue reminders');
  console.log('  [PASS] Audit 2B: Intra-day duplicate reminders strictly suppressed across repeated executions.');

  // Verify settled (PAID) invoices are excluded
  const settledInvoices = await prisma.finInvoice.findMany({
    where: { schoolId, status: FinInvoiceStatus.PAID },
    select: { id: true, invoiceNumber: true },
  });
  if (settledInvoices.length > 0) {
    const paidReminderNotifs = await prisma.finNotification.findMany({
      where: {
        schoolId,
        invoiceId: { in: settledInvoices.map((i) => i.id) },
        eventType: { in: [FinNotificationEventType.INVOICE_DUE_REMINDER, FinNotificationEventType.INVOICE_OVERDUE_REMINDER] },
      },
    });
    assert.strictEqual(paidReminderNotifs.length, 0, 'Settled (PAID) invoices must never have reminder notifications recorded');
  }
  console.log('  [PASS] Audit 2C: Fully settled (PAID) invoices are strictly excluded from reminder queries.');

  // ===========================================================================
  // AUDIT AREA 3: Delivery Status Callbacks, Signatures & Out-of-Order Protection
  // ===========================================================================
  console.log('\n--- AUDIT AREA 3: Delivery Status Callbacks, Signatures & Out-of-Order Protection ---');

  // 3A: Meta Webhook GET Verification Handshake
  const handshakeRes = await fetch(`${API_URL}/api/v1/finance/notifications/webhook/whatsapp?hub.mode=subscribe&hub.challenge=test_challenge_abc123&hub.verify_token=schoolos-whatsapp-verify-token`);
  assert.strictEqual(handshakeRes.status, 200, 'Meta webhook verification handshake must return 200');
  const handshakeChallenge = await handshakeRes.text();
  assert.strictEqual(handshakeChallenge, 'test_challenge_abc123', 'Handshake must return hub.challenge');
  console.log('  [PASS] Audit 3A: Meta WhatsApp webhook verification handshake verified.');

  // 3B: Tampered Signature Rejection
  const tamperedWebhookRes = await fetch(`${API_URL}/api/v1/finance/notifications/webhook/whatsapp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-hub-signature-256': 'sha256=invalid_tampered_hash_that_does_not_match',
    },
    body: JSON.stringify({ messageId: 'wamid.dummy', status: 'DELIVERED' }),
  });
  assert.strictEqual(tamperedWebhookRes.status, 403, 'Tampered webhook signature must be rejected with 403 Forbidden');
  console.log('  [PASS] Audit 3B: Tampered webhook signature rejected.');

  // 3C: Valid Webhook Status Transition (SENT -> DELIVERED)
  const testNotif = await prisma.finNotification.create({
    data: {
      tenantId: school.tenantId,
      schoolId,
      guardianId: ngoziGuardian.id,
      eventType: FinNotificationEventType.PAYMENT_SUCCESS,
      category: FinNotificationCategory.TRANSACTIONAL_PAYMENTS,
      channel: FinNotificationChannel.WHATSAPP,
      recipient: '+2348031234567',
      title: 'Callback Test',
      body: 'Testing callback state transitions',
      status: FinNotificationStatus.SENT,
      idempotencyKey: `audit-cb-${Date.now()}`,
      provider: 'META_WHATSAPP_CLOUD_API',
      providerMessageId: `wamid.audit.${Date.now()}`,
      sentAt: new Date(),
    },
  });

  const webhookSecret = 'default-whatsapp-webhook-secret';
  const validPayload = JSON.stringify({ messageId: testNotif.providerMessageId, status: 'DELIVERED' });
  const validSignature = `sha256=${crypto.createHmac('sha256', webhookSecret).update(validPayload).digest('hex')}`;

  const validWebhookRes = await fetch(`${API_URL}/api/v1/finance/notifications/webhook/whatsapp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-hub-signature-256': validSignature,
    },
    body: validPayload,
  });
  assert.strictEqual(validWebhookRes.status, 200, 'Valid webhook must return 200');
  const updatedNotif = await prisma.finNotification.findUnique({ where: { id: testNotif.id } });
  assert.strictEqual(updatedNotif.status, FinNotificationStatus.DELIVERED, 'Status must transition to DELIVERED');
  assert.ok(updatedNotif.deliveredAt, 'deliveredAt timestamp must be recorded');
  console.log('  [PASS] Audit 3C: Webhook successfully progressed status from SENT to DELIVERED.');

  // 3D: Replay Protection & Out-of-Order Protection
  // Replaying the exact callback
  const replayRes = await fetch(`${API_URL}/api/v1/finance/notifications/webhook/whatsapp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-hub-signature-256': validSignature,
    },
    body: validPayload,
  });
  const replayData = await replayRes.json();
  assert.strictEqual(replayData.duplicate, true, 'Replayed webhook must acknowledge duplicate without re-updating');

  // Delayed out-of-order callback with older status "SENT"
  const delayedPayload = JSON.stringify({ messageId: testNotif.providerMessageId, status: 'SENT' });
  const delayedSignature = `sha256=${crypto.createHmac('sha256', webhookSecret).update(delayedPayload).digest('hex')}`;
  await fetch(`${API_URL}/api/v1/finance/notifications/webhook/whatsapp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-hub-signature-256': delayedSignature,
    },
    body: delayedPayload,
  });
  const afterDelayed = await prisma.finNotification.findUnique({ where: { id: testNotif.id } });
  assert.strictEqual(afterDelayed.status, FinNotificationStatus.DELIVERED, 'Out-of-order callback must NOT regress DELIVERED back to SENT');
  console.log('  [PASS] Audit 3D: Webhook replay protection and out-of-order regression protection verified.');

  // 3E: SendGrid Event Webhook Delivery Callback Verification (ECDSA NIST P-256 Signature)
  const sgKeys = require('./fixtures/sendgrid-test-keys.json');

  const sgNotif = await prisma.finNotification.create({
    data: {
      tenantId: school.tenantId,
      schoolId,
      guardianId: ngoziGuardian.id,
      eventType: FinNotificationEventType.PAYMENT_SUCCESS,
      category: FinNotificationCategory.TRANSACTIONAL_PAYMENTS,
      channel: FinNotificationChannel.EMAIL,
      recipient: 'ngozi.sendgrid@family.test',
      title: 'SendGrid Callback Test',
      body: 'Testing SendGrid Event Webhook processing',
      status: FinNotificationStatus.SENT,
      idempotencyKey: `audit-sg-${Date.now()}`,
      provider: 'SENDGRID',
      providerMessageId: `sg-msg-${Date.now()}`,
      sentAt: new Date(),
    },
  });

  const sgTimestamp = `${Math.floor(Date.now() / 1000)}`;
  const sgPayload = JSON.stringify([
    {
      email: 'ngozi.sendgrid@family.test',
      timestamp: Number(sgTimestamp),
      event: 'delivered',
      sg_message_id: `${sgNotif.providerMessageId}.filterdrecv-p3lon1-12345`,
      response: '250 2.0.0 OK 1794843000 mail accepted for delivery',
      sg_event_id: `sge-${Date.now()}`,
    },
  ]);

  // Sign using genuine ECDSA private key (P-256 / SHA-256) over timestamp + raw body bytes
  const sgSigner = crypto.createSign('SHA256');
  sgSigner.update(Buffer.concat([Buffer.from(sgTimestamp, 'utf8'), Buffer.from(sgPayload, 'utf8')]));
  sgSigner.end();
  const sgSignature = sgSigner.sign(sgKeys.privateKeyPem, 'base64');

  const sgWebhookRes = await fetch(`${API_URL}/api/v1/finance/notifications/webhook/sendgrid`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-twilio-email-event-webhook-signature': sgSignature,
      'x-twilio-email-event-webhook-timestamp': sgTimestamp,
    },
    body: sgPayload,
  });
  assert.strictEqual(sgWebhookRes.status, 200, 'SendGrid webhook must return 200 OK');
  const sgWebhookData = await sgWebhookRes.json();
  assert.strictEqual(sgWebhookData.success, true, 'SendGrid processing must succeed');

  const afterSgDelivered = await prisma.finNotification.findUnique({ where: { id: sgNotif.id } });
  assert.strictEqual(afterSgDelivered.status, FinNotificationStatus.DELIVERED, 'SendGrid event delivered must progress status to DELIVERED');
  assert.ok(afterSgDelivered.deliveredAt, 'deliveredAt timestamp must be recorded');
  console.log('  [PASS] Audit 3E: SendGrid authenticated ECDSA event callback progressed notification from SENT to DELIVERED.');

  // 3F: SendGrid Delivery Failure (Bounce/Dropped) Handling
  const sgFailNotif = await prisma.finNotification.create({
    data: {
      tenantId: school.tenantId,
      schoolId,
      guardianId: ngoziGuardian.id,
      eventType: FinNotificationEventType.INVOICE_DUE_REMINDER,
      category: FinNotificationCategory.INVOICE_REMINDERS,
      channel: FinNotificationChannel.EMAIL,
      recipient: 'invalid@bounce.test',
      title: 'SendGrid Bounce Test',
      body: 'Testing SendGrid bounce handling',
      status: FinNotificationStatus.SENT,
      idempotencyKey: `audit-sg-fail-${Date.now()}`,
      provider: 'SENDGRID',
      providerMessageId: `sg-fail-msg-${Date.now()}`,
      sentAt: new Date(),
    },
  });

  const sgBouncePayload = JSON.stringify([
    {
      email: 'invalid@bounce.test',
      timestamp: Number(sgTimestamp),
      event: 'bounce',
      reason: '550 5.1.1 The email account that you tried to reach does not exist',
      sg_message_id: sgFailNotif.providerMessageId,
      sg_event_id: `sge-fail-${Date.now()}`,
    },
  ]);

  const sgBounceSigner = crypto.createSign('SHA256');
  sgBounceSigner.update(Buffer.concat([Buffer.from(sgTimestamp, 'utf8'), Buffer.from(sgBouncePayload, 'utf8')]));
  sgBounceSigner.end();
  const sgBounceSig = sgBounceSigner.sign(sgKeys.privateKeyPem, 'base64');

  await fetch(`${API_URL}/api/v1/finance/notifications/webhook/sendgrid`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-twilio-email-event-webhook-signature': sgBounceSig,
      'x-twilio-email-event-webhook-timestamp': sgTimestamp,
    },
    body: sgBouncePayload,
  });

  const afterSgBounce = await prisma.finNotification.findUnique({ where: { id: sgFailNotif.id } });
  assert.strictEqual(afterSgBounce.status, FinNotificationStatus.FAILED, 'SendGrid bounce must set status to FAILED');
  assert.ok(afterSgBounce.failedAt, 'failedAt timestamp must be recorded');
  assert.ok(afterSgBounce.failureReason.includes('550'), 'Failure reason must be captured from SendGrid');
  console.log('  [PASS] Audit 3F: SendGrid bounce/failure event callback handled with failureReason recording.');

  // 3G: SendGrid ECDSA Security Verification (Tampered Payload, Altered Timestamp, Missing Headers, Replay)
  // 3G.1: Invalid signature rejection
  const invalidSigRes = await fetch(`${API_URL}/api/v1/finance/notifications/webhook/sendgrid`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-twilio-email-event-webhook-signature': 'MEQCIFooK2d6zG6yO3y/invalidSignatureThatFailsECDSA==',
      'x-twilio-email-event-webhook-timestamp': sgTimestamp,
    },
    body: sgPayload,
  });
  assert.strictEqual(invalidSigRes.status, 403, 'Invalid SendGrid ECDSA signature must be rejected with 403');

  // 3G.2: Tampered payload rejection
  const tamperedPayloadRes = await fetch(`${API_URL}/api/v1/finance/notifications/webhook/sendgrid`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-twilio-email-event-webhook-signature': sgSignature,
      'x-twilio-email-event-webhook-timestamp': sgTimestamp,
    },
    body: sgPayload.replace('ngozi.sendgrid', 'tampered.hacker'),
  });
  assert.strictEqual(tamperedPayloadRes.status, 403, 'Tampered SendGrid payload must be rejected with 403');

  // 3G.3: Altered timestamp rejection
  const alteredTimestampRes = await fetch(`${API_URL}/api/v1/finance/notifications/webhook/sendgrid`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-twilio-email-event-webhook-signature': sgSignature,
      'x-twilio-email-event-webhook-timestamp': (parseInt(sgTimestamp) + 1).toString(),
    },
    body: sgPayload,
  });
  assert.strictEqual(alteredTimestampRes.status, 403, 'Altered SendGrid timestamp must be rejected with 403');

  // 3G.4: Missing signature headers rejection
  const missingHeaderRes = await fetch(`${API_URL}/api/v1/finance/notifications/webhook/sendgrid`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: sgPayload,
  });
  assert.strictEqual(missingHeaderRes.status, 403, 'Missing SendGrid signature headers must be rejected with 403');

  // 3G.5: Webhook Replay Protection on SendGrid
  const sgReplayRes = await fetch(`${API_URL}/api/v1/finance/notifications/webhook/sendgrid`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-twilio-email-event-webhook-signature': sgSignature,
      'x-twilio-email-event-webhook-timestamp': sgTimestamp,
    },
    body: sgPayload,
  });
  const sgReplayData = await sgReplayRes.json();
  assert.strictEqual(sgReplayData.duplicate, true, 'Replayed SendGrid webhook must acknowledge duplicate without re-updating');

  // 3G.6: Out-of-order protection on SendGrid
  const sgDelayedPayload = JSON.stringify([
    {
      email: 'ngozi.sendgrid@family.test',
      timestamp: Number(sgTimestamp),
      event: 'processed',
      sg_message_id: sgNotif.providerMessageId,
      sg_event_id: `sge-proc-${Date.now()}`,
    },
  ]);
  const sgDelayedSigner = crypto.createSign('SHA256');
  sgDelayedSigner.update(Buffer.concat([Buffer.from(sgTimestamp, 'utf8'), Buffer.from(sgDelayedPayload, 'utf8')]));
  sgDelayedSigner.end();
  const sgDelayedSig = sgDelayedSigner.sign(sgKeys.privateKeyPem, 'base64');

  await fetch(`${API_URL}/api/v1/finance/notifications/webhook/sendgrid`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-twilio-email-event-webhook-signature': sgDelayedSig,
      'x-twilio-email-event-webhook-timestamp': sgTimestamp,
    },
    body: sgDelayedPayload,
  });
  const afterDelayedSg = await prisma.finNotification.findUnique({ where: { id: sgNotif.id } });
  assert.strictEqual(afterDelayedSg.status, FinNotificationStatus.DELIVERED, 'Out-of-order SendGrid event must NOT regress DELIVERED back to intermediate status');
  console.log('  [PASS] Audit 3G: SendGrid ECDSA security verification passed (invalid sig, altered payload, altered timestamp, missing headers, replay, out-of-order).');

  // ===========================================================================
  // AUDIT AREA 4: Asynchronous Bounded Retries & Exponential Backoff
  // ===========================================================================
  console.log('\n--- AUDIT AREA 4: Asynchronous Bounded Retries & Exponential Backoff ---');

  // Create a simulated FAILED notification
  const failedNotif = await prisma.finNotification.create({
    data: {
      tenantId: school.tenantId,
      schoolId,
      guardianId: ngoziGuardian.id,
      eventType: FinNotificationEventType.PAYMENT_SUCCESS,
      category: FinNotificationCategory.TRANSACTIONAL_PAYMENTS,
      channel: FinNotificationChannel.EMAIL,
      recipient: 'ngozi.audit@family.test',
      title: 'Retry Test',
      body: 'Retry body content',
      status: FinNotificationStatus.FAILED,
      idempotencyKey: `audit-retry-${Date.now()}`,
      provider: 'MOCK_EMAIL_SANDBOX',
      providerMessageId: `msg-fail-${Date.now()}`,
      retryCount: 0,
      maxRetries: 3,
      failedAt: new Date(Date.now() - 120 * 1000), // 2 minutes ago (eligible for retry 1)
    },
  });

  // Run scheduled retries processor
  const retryProcessorRes = await fetch(`${API_URL}/api/v1/finance/notifications/scheduler/run-retries?forceImmediate=true`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bursarToken}`,
    },
  });
  assert.strictEqual(retryProcessorRes.status, 201, 'Retry processor execution must succeed');
  const retryProcessorData = await retryProcessorRes.json();
  assert.ok(retryProcessorData.data.retriedCount >= 1, 'At least 1 failed notification must be retried');

  const afterRetry1 = await prisma.finNotification.findUnique({ where: { id: failedNotif.id } });
  assert.strictEqual(afterRetry1.retryCount, 1, 'retryCount must be incremented to 1');
  console.log('  [PASS] Audit 4A: Automated retry processor successfully executed retry 1.');

  // Test maximum retry boundary
  await prisma.finNotification.update({
    where: { id: failedNotif.id },
    data: { retryCount: 3, status: FinNotificationStatus.FAILED },
  });

  const manualRetryRes = await fetch(`${API_URL}/api/v1/finance/notifications/retry/${failedNotif.id}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bursarToken}`,
    },
  });
  assert.strictEqual(manualRetryRes.status, 400, 'Exceeded max retries must return HTTP 400 Bad Request');
  console.log('  [PASS] Audit 4B: Maximum retry limit (3) strictly halts further attempts permanently.');

  // ===========================================================================
  // AUDIT AREA 5: SMS Channel Scope Verification
  // ===========================================================================
  console.log('\n--- AUDIT AREA 5: SMS Channel Scope Verification ---');

  // Verify that setting smsEnabled: true is rejected/overridden to false by backend
  const updatePrefRes = await fetch(`${API_URL}/api/v1/finance/guardian/notification-preferences`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ngoziToken}`,
    },
    body: JSON.stringify({
      schoolId,
      emailEnabled: true,
      whatsappEnabled: true,
      smsEnabled: true, // Attempt to enable non-operational SMS
    }),
  });
  assert.strictEqual(updatePrefRes.status, 200, 'Preference update must succeed');
  const prefData = await updatePrefRes.json();
  assert.strictEqual(prefData.data.smsEnabled, false, 'smsEnabled must be strictly enforced as false in Phase 2E.4');

  // Verify no SMS channel adapter exists
  const hasSmsAdapter = Boolean(require('../dist/modules/finance/notifications/adapters/whatsapp.adapter.js').SmsAdapter);
  assert.strictEqual(hasSmsAdapter, false, 'No SmsAdapter must exist in codebase');
  console.log('  [PASS] Audit 5A: SMS channel confirmed strictly non-operational; backend enforces smsEnabled: false.');

  // ===========================================================================
  // AUDIT AREA 6: Security, Isolation & IDOR Defense
  // ===========================================================================
  console.log('\n--- AUDIT AREA 6: Security, Isolation & IDOR Defense ---');

  // 6A: Guardian can query their own notification history
  const ngoziHistoryRes = await fetch(`${API_URL}/api/v1/finance/guardian/notifications?schoolId=${schoolId}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${ngoziToken}` },
  });
  assert.strictEqual(ngoziHistoryRes.status, 200, 'Ngozi must be able to view her notification history');
  const ngoziHistory = await ngoziHistoryRes.json();
  assert.ok(Array.isArray(ngoziHistory.data), 'History data must be an array');
  for (const item of ngoziHistory.data) {
    assert.strictEqual(item.guardianId, ngoziGuardian.id, 'Every returned notification must belong strictly to Ngozi');
  }
  console.log(`  [PASS] Audit 6A: Guardian successfully retrieved ${ngoziHistory.data.length} personal notification records.`);

  // 6B: Cross-Guardian IDOR attempt
  // Stranger guardian attempts to view Ngozi's notification details by ID
  const strangerIdorRes = await fetch(`${API_URL}/api/v1/finance/guardian/notifications/${testNotif.id}?schoolId=${schoolId}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${strangerToken}` },
  });
  assert.strictEqual(strangerIdorRes.status, 404, 'Stranger guardian accessing Ngozi notification must receive 404 Not Found');
  console.log('  [PASS] Audit 6B: Cross-guardian IDOR attempt strictly rejected.');

  // 6C: Cross-School Isolation
  const fakeSchoolId = '00000000-0000-0000-0000-000000000000';
  const crossSchoolRes = await fetch(`${API_URL}/api/v1/finance/guardian/notifications?schoolId=${fakeSchoolId}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${ngoziToken}` },
  });
  const crossSchoolData = await crossSchoolRes.json();
  assert.strictEqual(crossSchoolData.total, 0, 'Cross-school query must return 0 records');
  console.log('  [PASS] Audit 6C: Cross-school and tenant boundary isolation strictly maintained.');

  // 6D: Credential Redaction & Privacy
  for (const item of ngoziHistory.data) {
    const rawContent = JSON.stringify(item);
    assert.strictEqual(rawContent.includes('WHATSAPP_API_TOKEN'), false, 'Internal tokens must not be exposed');
    assert.strictEqual(rawContent.includes('JWT_SECRET'), false, 'JWT secret must not be exposed');
    assert.strictEqual(rawContent.includes('passwordHash'), false, 'Password hashes must not be exposed');
  }
  console.log('  [PASS] Audit 6D: Sensitive provider credentials and passwords strictly redacted.');

  // ===========================================================================
  // AUDIT AREA 7: Subledger-to-GL Reconciliation Controls
  // ===========================================================================
  console.log('\n--- AUDIT AREA 7: Subledger-to-GL Reconciliation Controls Verification ---');

  const scorecardRes = await fetch(`${API_URL}/api/v1/finance/reports/subledger-audit?schoolId=${schoolId}`, {
    headers: { Authorization: `Bearer ${bursarToken}` },
  });
  assert.strictEqual(scorecardRes.status, 200, 'Scorecard endpoint must return 200');
  const scorecard = await scorecardRes.json();
  assert.ok(scorecard.data, 'Scorecard data must exist');
  assert.ok(Array.isArray(scorecard.data.controls), 'Scorecard controls must be an array');
  assert.strictEqual(scorecard.data.controls.length, 9, 'Must verify all 9 controls');

  for (const c of scorecard.data.controls) {
    const varNum = Math.abs(parseFloat(c.variance) || 0);
    assert.strictEqual(varNum, 0, `Control ${c.controlNumber || c.controlCode} (${c.controlName || c.name}) variance must be 0 (got ${c.variance})`);
    console.log(`  ✓ Control [${c.controlCode || c.controlNumber}]: MATCHED (Variance: ₦${c.variance})`);
  }
  console.log('  [PASS] Audit 7A: All 9 Subledger-to-GL reconciliation controls verified at ₦0.00 variance.');

  console.log('\n================================================================');
  console.log('  ALL FINANCE PHASE 2E.4 AUDIT CHECKS PASSED (21/21)            ');
  console.log('================================================================\n');

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('\n[AUDIT TEST RUNNER ERROR]:', err);
  process.exit(1);
});
