import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createTestMaintenanceClient } = require('../../../packages/database/test/test-helper.js');

const { db, PlatformRole } = await import('../../../packages/database/dist/index.js');
const { AppModule } = await import('../dist/app.module.js');
const { TransactionalEmailService } = await import('../dist/modules/common/email/transactional-email.service.js');
const { rateLimitMap, checkRateLimit, MAX_RATE_LIMIT_ENTRIES } = await import(
  '../dist/modules/platform-schools/controllers/platform-schools.controller.js'
);

// Safety gate: strictly target disposable schoolos_v2_test only
const dbCheck = await db.$queryRawUnsafe(`SELECT current_database() AS db`);
if (dbCheck[0]?.db !== 'schoolos_v2_test') {
  throw new Error(`Refusing to run HTTP integration test against '${dbCheck[0]?.db}'; expected 'schoolos_v2_test'.`);
}

test('Phase 1 HTTP-level School Onboarding, Idempotency, Concurrent Activation & Authorization on schoolos_v2_test', async () => {
  const suffix = Date.now().toString();
  const superAdminId = `ps-http-super-${suffix}`;
  const superAdminEmail = `ps.http.super.${suffix}@schoolos.test`;
  const tenantSlug = `ps-http-tenant-${suffix}`;
  const schoolCode = `PSH${suffix.slice(-5)}`;
  const adminEmail = `ps.http.admin.${suffix}@schoolos.test`;
  const idempotencyKey = crypto.randomUUID();

  const createdTenantIds = [];
  const createdUserIds = [superAdminId];

  // Ensure Sender env vars are unset during provisioning test so we deterministically verify MANUAL_ONLY
  const prevSenderToken = process.env.SENDER_API_TOKEN;
  const prevSenderFrom = process.env.SENDER_FROM_EMAIL;
  delete process.env.SENDER_API_TOKEN;
  delete process.env.SENDER_FROM_EMAIL;

  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    })
  );

  try {
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    const port = typeof address === 'object' && address ? address.port : 0;
    assert.ok(port > 0, 'Ephemeral HTTP port must bind');
    const baseUrl = `http://127.0.0.1:${port}`;

    // Seed isolated SUPER_ADMIN fixture in schoolos_v2_test
    await db.user.create({
      data: {
        id: superAdminId,
        email: superAdminEmail,
        firstName: 'Platform',
        lastName: 'HttpTester',
        passwordHash: 'not-used-directly',
        platformRole: PlatformRole.SUPER_ADMIN,
        isActive: true,
      },
    });

    const jwtService = app.get(JwtService);
    const superAdminToken = await jwtService.signAsync({
      sub: superAdminId,
      email: superAdminEmail,
      platformRole: PlatformRole.SUPER_ADMIN,
    });

    // 1. Unauthenticated requests rejected with 401
    const unauthList = await fetch(`${baseUrl}/api/v1/platform/schools`);
    assert.equal(unauthList.status, 401);

    const unauthPost = await fetch(`${baseUrl}/api/v1/platform/schools`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(unauthPost.status, 401);

    // 2. Missing idempotencyKey rejected with 400
    const basePayload = {
      tenantName: `HTTP Onboarding Group ${suffix}`,
      tenantSlug,
      schoolName: `HTTP Onboarding Academy ${suffix}`,
      schoolCode,
      primaryCampusName: 'Main Campus',
      primaryCampusCode: 'MAIN',
      adminFirstName: 'Ada',
      adminLastName: 'Okafor',
      adminEmail,
    };

    const missingKeyRes = await fetch(`${baseUrl}/api/v1/platform/schools`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify(basePayload),
    });
    assert.equal(missingKeyRes.status, 400);

    // 3. Valid SUPER_ADMIN provisioning -> 201
    const provisionPayload = { idempotencyKey, ...basePayload };
    const createRes = await fetch(`${baseUrl}/api/v1/platform/schools`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify(provisionPayload),
    });
    assert.equal(createRes.status, 201);
    const createBody = await createRes.json();
    assert.equal(createBody.success, true);
    assert.equal(createBody.data.alreadyProvisioned, false);
    assert.equal(createBody.data.invitation.deliveryStatus, 'MANUAL_ONLY');
    assert.ok(createBody.data.oneTimeActivation?.activationPath.includes('#token='));

    const rawToken = createBody.data.oneTimeActivation.activationPath.split('#token=')[1];
    assert.ok(rawToken && rawToken.length >= 32);

    const schoolId = createBody.data.school.id;
    const tenantId = createBody.data.tenant.id;
    const adminUserId = createBody.data.initialAdmin.id;
    createdTenantIds.push(tenantId);
    createdUserIds.push(adminUserId);

    // 4. Idempotent replay with SAME idempotencyKey + SAME payload -> 201, alreadyProvisioned: true, no raw token
    const replayRes = await fetch(`${baseUrl}/api/v1/platform/schools`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify(provisionPayload),
    });
    assert.equal(replayRes.status, 201);
    const replayBody = await replayRes.json();
    assert.equal(replayBody.data.alreadyProvisioned, true);
    assert.equal(replayBody.data.oneTimeActivation ?? null, null);
    assert.equal(replayBody.data.school.id, schoolId);

    // 5. Same idempotencyKey + DIFFERENT payload -> 409 Conflict
    const conflictRes = await fetch(`${baseUrl}/api/v1/platform/schools`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${superAdminToken}`,
      },
      body: JSON.stringify({
        ...provisionPayload,
        schoolName: `Mutated School Name ${suffix}`,
      }),
    });
    assert.equal(conflictRes.status, 409);

    // 6. Public verify endpoint -> 200 + Cache-Control: no-store
    const verifyRes = await fetch(`${baseUrl}/api/v1/platform/schools/invitations/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: rawToken }),
    });
    assert.equal(verifyRes.status, 200);
    assert.ok((verifyRes.headers.get('cache-control') || '').includes('no-store'));
    const verifyBody = await verifyRes.json();
    assert.equal(verifyBody.data.adminEmail, adminEmail);

    // 7. Concurrent activation attempts -> EXACTLY 1 succeeds (200) and all others fail (400)
    const activationAttempts = await Promise.all(
      Array.from({ length: 5 }, () =>
        fetch(`${baseUrl}/api/v1/platform/schools/invitations/activate`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ token: rawToken, password: 'StrongPassword123!' }),
        })
      )
    );
    const statuses = activationAttempts.map((r) => r.status);
    assert.equal(statuses.filter((s) => s === 200).length, 1, `Expected exactly 1 200 status, got ${statuses}`);
    assert.equal(statuses.filter((s) => s === 400).length, 4, `Expected 4 400 statuses, got ${statuses}`);

    // 8. Subsequent replay after activation -> 400
    const replayActivateRes = await fetch(`${baseUrl}/api/v1/platform/schools/invitations/activate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: rawToken, password: 'StrongPassword123!' }),
    });
    assert.equal(replayActivateRes.status, 400);

    // 9. Activated SCHOOL_ADMIN logs in via HTTP and is verified against both school & platform endpoints
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: 'StrongPassword123!' }),
    });
    assert.equal(loginRes.status, 200);
    const loginBody = await loginRes.json();
    const adminJwt = loginBody.data?.accessToken;
    assert.ok(adminJwt);
    assert.equal(loginBody.data?.user?.platformRole, 'USER');

    // 9a. SCHOOL_ADMIN cannot access Super Admin platform school endpoints -> 403
    const adminListPlatform = await fetch(`${baseUrl}/api/v1/platform/schools`, {
      headers: { authorization: `Bearer ${adminJwt}` },
    });
    assert.equal(adminListPlatform.status, 403);

    const adminProvisionPlatform = await fetch(`${baseUrl}/api/v1/platform/schools`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${adminJwt}`,
      },
      body: JSON.stringify({ idempotencyKey: crypto.randomUUID(), ...basePayload }),
    });
    assert.equal(adminProvisionPlatform.status, 403);

    // 9b. SCHOOL_ADMIN cannot access platform-commercial Super Admin billing endpoint -> 403
    const adminBilling = await fetch(`${baseUrl}/api/v1/finance/commercial/policy`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${adminJwt}`,
      },
      body: JSON.stringify({ feePerStudent: 1000, changeReason: 'HTTP authz test' }),
    });
    assert.equal(adminBilling.status, 403);

    // 9c. SCHOOL_ADMIN CAN access established school-management endpoints -> 200
    const adminDepartments = await fetch(`${baseUrl}/api/v1/departments?schoolId=${schoolId}`, {
      headers: { authorization: `Bearer ${adminJwt}` },
    });
    assert.equal(adminDepartments.status, 200);
    const deptBody = await adminDepartments.json();
    assert.equal(deptBody.success, true);

    // 10. Concurrent provisioning with SAME idempotencyKey + identical payload -> single record set created
    const concKey = crypto.randomUUID();
    const concSlug = `ps-conc-${suffix}`;
    const concCode = `PSC${suffix.slice(-5)}`;
    const concEmail = `ps.conc.admin.${suffix}@schoolos.test`;
    const concPayload = {
      idempotencyKey: concKey,
      tenantName: `Concurrent Group ${suffix}`,
      tenantSlug: concSlug,
      schoolName: `Concurrent Academy ${suffix}`,
      schoolCode: concCode,
      primaryCampusName: 'Main Campus',
      primaryCampusCode: 'MAIN',
      adminFirstName: 'Chidi',
      adminLastName: 'Nwosu',
      adminEmail: concEmail,
    };

    const concResponses = await Promise.all(
      Array.from({ length: 5 }, () =>
        fetch(`${baseUrl}/api/v1/platform/schools`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${superAdminToken}`,
          },
          body: JSON.stringify(concPayload),
        })
      )
    );

    const concStatuses = concResponses.map((r) => r.status);
    const concBodies = await Promise.all(concResponses.map((r) => r.json()));
    const freshCreates = concBodies.filter((b, i) => concStatuses[i] === 201 && b.data?.alreadyProvisioned === false);
    const replays = concBodies.filter((b, i) => concStatuses[i] === 201 && b.data?.alreadyProvisioned === true);
    const conflicts = concStatuses.filter((s) => s === 409);
    console.log(
      '# [CONCURRENT_PROVISIONING_BREAKDOWN]',
      JSON.stringify({ statuses: concStatuses, freshCreates: freshCreates.length, replays: replays.length, conflicts: conflicts.length })
    );
    assert.ok(
      concStatuses.every((s) => s === 201),
      `All 5 concurrent identical requests should resolve as 201 (1 create + 4 replays), got ${concStatuses}`
    );
    assert.equal(freshCreates.length, 1, 'Exactly 1 concurrent request must perform the fresh creation');
    assert.equal(replays.length, 4, 'Remaining 4 concurrent requests must resolve as idempotent replays');
    assert.ok(freshCreates[0].data.oneTimeActivation?.activationPath.includes('#token='));
    for (const r of replays) {
      assert.equal(r.data.oneTimeActivation ?? null, null);
    }

    const concTenantCount = await db.tenant.count({ where: { slug: concSlug } });
    const concSchoolCount = await db.school.count({ where: { code: concCode } });
    const concUserCount = await db.user.count({ where: { email: concEmail } });
    assert.equal(concTenantCount, 1);
    assert.equal(concSchoolCount, 1);
    assert.equal(concUserCount, 1);

    createdTenantIds.push(freshCreates[0].data.tenant.id);
    createdUserIds.push(freshCreates[0].data.initialAdmin.id);

    // 11. Sender failure during provisioning -> FAILED status, manual activation link fallback preserved
    const failSlug = `ps-sfail-${suffix}`;
    const failCode = `PSF${suffix.slice(-5)}`;
    const failEmail = `ps.sfail.admin.${suffix}@schoolos.test`;
    const origFetch = globalThis.fetch;
    process.env.SENDER_API_TOKEN = 'sender-test-token';
    process.env.SENDER_FROM_EMAIL = 'noreply@schoolos.test';
    globalThis.fetch = async (url, init) => {
      if (String(url).startsWith('https://api.sender.net/')) {
        throw new Error('ECONNREFUSED sender.net');
      }
      return origFetch(url, init);
    };

    try {
      const failProvRes = await fetch(`${baseUrl}/api/v1/platform/schools`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${superAdminToken}`,
        },
        body: JSON.stringify({
          idempotencyKey: crypto.randomUUID(),
          tenantName: `Sender Fail Group ${suffix}`,
          tenantSlug: failSlug,
          schoolName: `Sender Fail Academy ${suffix}`,
          schoolCode: failCode,
          primaryCampusName: 'Main Campus',
          primaryCampusCode: 'MAIN',
          adminFirstName: 'Ngozi',
          adminLastName: 'Eze',
          adminEmail: failEmail,
        }),
      });
      assert.equal(failProvRes.status, 201);
      const failProvBody = await failProvRes.json();
      assert.equal(failProvBody.data.invitation.deliveryStatus, 'FAILED');
      assert.ok(failProvBody.data.oneTimeActivation?.activationPath.includes('#token='));
      createdTenantIds.push(failProvBody.data.tenant.id);
      createdUserIds.push(failProvBody.data.initialAdmin.id);
    } finally {
      globalThis.fetch = origFetch;
      delete process.env.SENDER_API_TOKEN;
      delete process.env.SENDER_FROM_EMAIL;
    }

    // 12. HTTP rate limiting: 10 attempts / 15m allowed, 11th returns 429
    rateLimitMap.clear();
    const rlStatuses = [];
    for (let i = 0; i < 11; i++) {
      const rlRes = await fetch(`${baseUrl}/api/v1/platform/schools/invitations/verify`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: 'invalid-token-for-rate-limit-check-000000' }),
      });
      rlStatuses.push(rlRes.status);
    }
    assert.ok(rlStatuses.slice(0, 10).every((s) => s !== 429), `First 10 attempts should not be 429: ${rlStatuses}`);
    assert.equal(rlStatuses[10], 429, `11th attempt must be 429: ${rlStatuses}`);
    rateLimitMap.clear();
  } finally {
    if (prevSenderToken !== undefined) process.env.SENDER_API_TOKEN = prevSenderToken;
    if (prevSenderFrom !== undefined) process.env.SENDER_FROM_EMAIL = prevSenderFrom;

    await app.close();

    const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');
    const maint = maintPrisma || db;
    await maint.securityAuditLog.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.portalInvitation.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.platformProvisioningRequest.deleteMany({ where: { createdByUserId: superAdminId } });
    await maint.userSchoolAccess.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.tenantMembership.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.role.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.campus.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.school.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.tenant.deleteMany({ where: { id: { in: createdTenantIds } } });
    await maint.user.deleteMany({ where: { id: { in: createdUserIds } } });
    if (maintPrisma) await maintPrisma.$disconnect();
    await db.$disconnect();
  }
});

test('TransactionalEmailService Sender REST API v2 primary provider & status semantics', async () => {
  const prevToken = process.env.SENDER_API_TOKEN;
  const prevFromEmail = process.env.SENDER_FROM_EMAIL;
  const prevFromName = process.env.SENDER_FROM_NAME;
  const prevSendGrid = process.env.SENDGRID_API_KEY;
  const prevTimeout = process.env.SENDER_TIMEOUT_MS;
  const origFetch = globalThis.fetch;

  try {
    delete process.env.SENDER_API_TOKEN;
    delete process.env.SENDER_FROM_EMAIL;
    // Even if SENDGRID_API_KEY is present, TransactionalEmailService must NOT fall back to SendGrid
    process.env.SENDGRID_API_KEY = 'sg-should-be-ignored';

    const svc = new TransactionalEmailService();

    // 1. Unconfigured -> MANUAL_ONLY (never SENT, never SendGrid)
    const manualRes = await svc.send({
      recipient: 'admin@school.test',
      subject: 'Test',
      text: 'Hello',
    });
    assert.equal(manualRes.success, true);
    assert.equal(manualRes.deliveryStatus, 'MANUAL_ONLY');
    assert.equal(manualRes.provider, 'MANUAL_LINK_ONLY');

    // 2. Configured Sender API v2 -> 200 SENT
    process.env.SENDER_API_TOKEN = 'sender-test-token';
    process.env.SENDER_FROM_EMAIL = 'noreply@schoolos.test';
    delete process.env.SENDER_FROM_NAME;

    let capturedUrl = '';
    let capturedHeaders = {};
    let capturedBody = null;
    globalThis.fetch = async (url, init) => {
      capturedUrl = String(url);
      capturedHeaders = init?.headers || {};
      capturedBody = JSON.parse(String(init?.body || '{}'));
      return new Response(JSON.stringify({ success: true, message_id: 'snd-msg-999' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const sentRes = await svc.send({
      recipient: 'admin@school.test',
      recipientName: 'Ada Okafor',
      subject: 'Activate',
      text: 'Link',
      html: '<p>Link</p>',
    });
    assert.equal(sentRes.success, true);
    assert.equal(sentRes.deliveryStatus, 'SENT');
    assert.equal(sentRes.provider, 'SENDER');
    assert.equal(sentRes.providerMessageId, 'snd-msg-999');
    assert.equal(capturedUrl, 'https://api.sender.net/v2/message/send');
    assert.equal(capturedHeaders.Authorization, 'Bearer sender-test-token');
    assert.equal(capturedBody.from.email, 'noreply@schoolos.test');
    assert.equal(capturedBody.from.name, 'SchoolOS');

    // 3. Non-2xx responses (401, 429, 500) -> FAILED, never SENT
    for (const status of [401, 429, 500]) {
      globalThis.fetch = async () =>
        new Response(JSON.stringify({ message: `Error ${status}` }), {
          status,
          headers: { 'content-type': 'application/json' },
        });

      const failRes = await svc.send({
        recipient: 'admin@school.test',
        subject: 'Activate',
        text: 'Link',
      });
      assert.equal(failRes.success, false);
      assert.equal(failRes.deliveryStatus, 'FAILED');
      assert.equal(failRes.provider, 'SENDER');
      assert.notEqual(failRes.deliveryStatus, 'SENT');
    }

    // 4. Network error -> FAILED, never SENT
    globalThis.fetch = async () => {
      throw new Error('ECONNRESET');
    };
    const netErrRes = await svc.send({
      recipient: 'admin@school.test',
      subject: 'Activate',
      text: 'Link',
    });
    assert.equal(netErrRes.success, false);
    assert.equal(netErrRes.deliveryStatus, 'FAILED');
    assert.equal(netErrRes.provider, 'SENDER');
    assert.ok(netErrRes.failureReason?.includes('ECONNRESET'));

    // 5. Timeout -> FAILED, never SENT
    process.env.SENDER_TIMEOUT_MS = '25';
    globalThis.fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const abortErr = new Error('The operation was aborted.');
          abortErr.name = 'AbortError';
          reject(abortErr);
        });
      });
    const timeoutRes = await svc.send({
      recipient: 'admin@school.test',
      subject: 'Activate',
      text: 'Link',
    });
    assert.equal(timeoutRes.success, false);
    assert.equal(timeoutRes.deliveryStatus, 'FAILED');
    assert.equal(timeoutRes.provider, 'SENDER');
    assert.ok(timeoutRes.failureReason?.includes('timed out'));
  } finally {
    globalThis.fetch = origFetch;
    if (prevToken === undefined) delete process.env.SENDER_API_TOKEN;
    else process.env.SENDER_API_TOKEN = prevToken;
    if (prevFromEmail === undefined) delete process.env.SENDER_FROM_EMAIL;
    else process.env.SENDER_FROM_EMAIL = prevFromEmail;
    if (prevFromName === undefined) delete process.env.SENDER_FROM_NAME;
    else process.env.SENDER_FROM_NAME = prevFromName;
    if (prevSendGrid === undefined) delete process.env.SENDGRID_API_KEY;
    else process.env.SENDGRID_API_KEY = prevSendGrid;
    if (prevTimeout === undefined) delete process.env.SENDER_TIMEOUT_MS;
    else process.env.SENDER_TIMEOUT_MS = prevTimeout;
  }
});

test('In-memory rate limiter sweeps expired entries when size exceeds MAX_RATE_LIMIT_ENTRIES', () => {
  rateLimitMap.clear();
  try {
    const expiredAt = Date.now() - 1000;
    for (let i = 0; i < MAX_RATE_LIMIT_ENTRIES + 5; i++) {
      rateLimitMap.set(`expired-ip-${i}`, { count: 1, expiresAt: expiredAt });
    }
    assert.equal(rateLimitMap.size, MAX_RATE_LIMIT_ENTRIES + 5);

    checkRateLimit('active-ip');
    assert.equal(rateLimitMap.size, 1);
    assert.equal(rateLimitMap.get('active-ip')?.count, 1);
  } finally {
    rateLimitMap.clear();
  }
});
