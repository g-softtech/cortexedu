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

const {
  db,
  PlatformRole,
  TenantStatus,
  SchoolStatus,
  SupportAccessStatus,
  SupportAccessAuditEventType,
} = await import('../../../packages/database/dist/index.js');
const { AppModule } = await import('../dist/app.module.js');

// Safety gate: strictly target disposable schoolos_v2_test only
const dbCheck = await db.$queryRawUnsafe(`SELECT current_database() AS db, inet_server_port() AS port, session_user, current_user`);
if (dbCheck[0]?.db !== 'schoolos_v2_test') {
  throw new Error(`Refusing to run Phase B test against '${dbCheck[0]?.db}'; expected 'schoolos_v2_test'.`);
}

test('Phase B: Super Admin Support Access Mode & Backend Access-Control Restrictions on schoolos_v2_test', async () => {
  const suffix = Date.now().toString();
  const tenantId = `pb-phaseb-t-${suffix}`;
  const schoolAId = crypto.randomUUID();
  const schoolBId = crypto.randomUUID();
  const superAdminId = crypto.randomUUID();
  const schoolAdminId = crypto.randomUUID();

  await db.tenant.create({
    data: { id: tenantId, name: `Phase B Tenant ${suffix}`, slug: `pb-phaseb-${suffix}`, status: TenantStatus.ACTIVE },
  });
  await db.school.createMany({
    data: [
      { id: schoolAId, tenantId, name: `Phase B School A ${suffix}`, code: `PBSA-${suffix}`, status: SchoolStatus.ACTIVE },
      { id: schoolBId, tenantId, name: `Phase B School B ${suffix}`, code: `PBSB-${suffix}`, status: SchoolStatus.ACTIVE },
    ],
  });
  await db.user.createMany({
    data: [
      {
        id: superAdminId,
        email: `phaseb-super-${suffix}@test.local`,
        passwordHash: 'hash',
        firstName: 'Super',
        lastName: 'Admin',
        platformRole: PlatformRole.SUPER_ADMIN,
        isActive: true,
        isSuspended: false,
      },
      {
        id: schoolAdminId,
        email: `phaseb-sch-${suffix}@test.local`,
        passwordHash: 'hash',
        firstName: 'School',
        lastName: 'Admin',
        platformRole: PlatformRole.USER,
        isActive: true,
        isSuspended: false,
      },
    ],
  });

  const app = await NestFactory.create(AppModule, { logger: false });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  const server = app.getHttpServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const jwtService = app.get(JwtService);

  const tokenSuper = jwtService.sign({ sub: superAdminId, email: `phaseb-super-${suffix}@test.local`, platformRole: 'SUPER_ADMIN' });
  const tokenSchoolAdmin = jwtService.sign({ sub: schoolAdminId, email: `phaseb-sch-${suffix}@test.local`, platformRole: 'USER' });

  async function req(method, path, token, body) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, json, text };
  }

  try {
    // 1. No support session: school-scoped access denied (403) to SUPER_ADMIN
    assert.equal((await req('GET', `/api/v1/students?schoolId=${schoolAId}`, tokenSuper)).status, 403);

    // 2. Platform-only endpoints remain accessible to SUPER_ADMIN without support session, denied to USER
    assert.equal((await req('GET', '/api/v1/platform/support-access/current', tokenSuper)).status, 200);
    assert.equal((await req('GET', '/api/v1/platform/support-access/current', tokenSchoolAdmin)).status, 403);

    // 2b. DTO validation: reject missing schoolId or short reason
    assert.equal((await req('POST', '/api/v1/platform/support-access/start', tokenSuper, { schoolId: '', reason: 'Valid reason 123' })).status, 400);
    assert.equal((await req('POST', '/api/v1/platform/support-access/start', tokenSuper, { schoolId: schoolAId, reason: 'short' })).status, 400);

    // 3. Concurrent starts: at most one ACTIVE session per operator
    const [start1, start2] = await Promise.all([
      req('POST', '/api/v1/platform/support-access/start', tokenSuper, {
        schoolId: schoolAId,
        reason: 'Concurrent test start 1 for School A',
      }),
      req('POST', '/api/v1/platform/support-access/start', tokenSuper, {
        schoolId: schoolAId,
        reason: 'Concurrent test start 2 for School A',
      }),
    ]);
    assert.equal(start1.status, 201);
    assert.equal(start2.status, 201);
    const activeCount = await db.supportAccessSession.count({
      where: { operatorUserId: superAdminId, status: SupportAccessStatus.ACTIVE },
    });
    assert.equal(activeCount, 1, 'Exactly one ACTIVE support session must exist per operator');

    // 4. Valid session: permitted reads for School A, denied (403) for School B (same tenant)
    const studentsRes = await req('GET', `/api/v1/students?schoolId=${schoolAId}`, tokenSuper);
    assert.equal(studentsRes.status, 200);
    assert.equal((await req('GET', `/api/v1/students?schoolId=${schoolBId}`, tokenSuper)).status, 403);

    // Additional module checks: timetable, homework, portal-access, cbt
    assert.equal((await req('GET', `/api/v1/timetable/venues?schoolId=${schoolAId}`, tokenSuper)).status, 200);
    assert.equal((await req('GET', `/api/v1/timetable/venues?schoolId=${schoolBId}`, tokenSuper)).status, 403);
    assert.equal((await req('GET', `/api/v1/cbt/exams?schoolId=${schoolAId}`, tokenSuper)).status, 200);
    assert.equal((await req('GET', `/api/v1/cbt/exams?schoolId=${schoolBId}`, tokenSuper)).status, 403);

    // 5. Sensitive-read audit persisted
    const sensitiveAudits = await db.supportAccessAuditLog.count({
      where: {
        operatorUserId: superAdminId,
        schoolId: schoolAId,
        eventType: SupportAccessAuditEventType.SUPPORT_ACCESS_SENSITIVE_READ,
      },
    });
    assert.ok(sensitiveAudits >= 1, 'Sensitive read must be audited');

    // 6. Writes blocked (403) in Support Access Mode + audit recorded
    const writeRes = await req('POST', `/api/v1/students?schoolId=${schoolAId}`, tokenSuper, { firstName: 'Blocked' });
    assert.equal(writeRes.status, 403);
    const blockedAudits = await db.supportAccessAuditLog.count({
      where: {
        operatorUserId: superAdminId,
        eventType: SupportAccessAuditEventType.SUPPORT_ACCESS_WRITE_BLOCKED,
      },
    });
    assert.ok(blockedAudits >= 1, 'Blocked write must be audited');

    // 7. Append-only audit protection: runtime role cannot UPDATE or DELETE support_access_audit_logs
    await assert.rejects(() =>
      db.$executeRawUnsafe(`UPDATE support_access_audit_logs SET resource = 'tampered' WHERE "operatorUserId" = $1`, superAdminId),
    );
    await assert.rejects(() =>
      db.$executeRawUnsafe(`DELETE FROM support_access_audit_logs WHERE "operatorUserId" = $1`, superAdminId),
    );

    // 8. Operator suspension immediately blocks support access
    await db.user.update({ where: { id: superAdminId }, data: { isSuspended: true } });
    assert.equal((await req('GET', `/api/v1/students?schoolId=${schoolAId}`, tokenSuper)).status, 403);
    await db.user.update({ where: { id: superAdminId }, data: { isSuspended: false } });

    // 9. Explicit end terminates session
    const endRes = await req('POST', '/api/v1/platform/support-access/end', tokenSuper, {});
    assert.equal(endRes.status, 200);
    assert.equal(endRes.json?.ended, true);
    assert.equal((await req('GET', `/api/v1/students?schoolId=${schoolAId}`, tokenSuper)).status, 403);

    // 10. Revocation and Super Admin demotion immediately block access
    const startForRevoke = await req('POST', '/api/v1/platform/support-access/start', tokenSuper, {
      schoolId: schoolAId,
      reason: 'Testing revocation and demotion',
    });
    assert.equal(startForRevoke.status, 201);
    const revokeRes = await req('POST', `/api/v1/platform/support-access/${startForRevoke.json.id}/revoke`, tokenSuper, {});
    assert.equal(revokeRes.status, 200);
    assert.equal(revokeRes.json?.revoked, true);
    assert.equal((await req('GET', `/api/v1/students?schoolId=${schoolAId}`, tokenSuper)).status, 403);

    // 11. Expired session is rejected (403)
    const startForExpiry = await req('POST', '/api/v1/platform/support-access/start', tokenSuper, {
      schoolId: schoolAId,
      reason: 'Testing session expiry enforcement',
    });
    assert.equal(startForExpiry.status, 201);
    await db.supportAccessSession.update({
      where: { id: startForExpiry.json.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    assert.equal((await req('GET', `/api/v1/students?schoolId=${schoolAId}`, tokenSuper)).status, 403);

    // 12. Super Admin demotion blocks access even with active session
    const startForDemote = await req('POST', '/api/v1/platform/support-access/start', tokenSuper, {
      schoolId: schoolAId,
      reason: 'Testing super admin demotion',
    });
    assert.equal(startForDemote.status, 201);
    await db.user.update({ where: { id: superAdminId }, data: { platformRole: PlatformRole.USER } });
    assert.equal((await req('GET', `/api/v1/students?schoolId=${schoolAId}`, tokenSuper)).status, 403);
    await db.user.update({ where: { id: superAdminId }, data: { platformRole: PlatformRole.SUPER_ADMIN } });

    // 13. Fail-closed sensitive read: if audit write fails, return 503 and no sensitive data
    const origCreate = db.supportAccessAuditLog.create;
    db.supportAccessAuditLog.create = async () => {
      throw new Error('Simulated audit DB failure');
    };
    try {
      const failClosedRes = await req('GET', `/api/v1/students?schoolId=${schoolAId}`, tokenSuper);
      assert.equal(failClosedRes.status, 503);
    } finally {
      db.supportAccessAuditLog.create = origCreate;
    }
  } finally {
    await app.close();
    const { maintPrisma } = createTestMaintenanceClient({ expectedDbName: 'schoolos_v2_test' });
    const cleaner = maintPrisma || db;
    // Clean up test fixtures (audit logs are append-only for runtime role, so only delete if maintPrisma is available)
    if (maintPrisma) {
      await maintPrisma.$executeRawUnsafe(`ALTER TABLE support_access_audit_logs DISABLE TRIGGER trg_support_access_audit_logs_append_only`);
      await maintPrisma.supportAccessAuditLog.deleteMany({ where: { tenantId } });
      await maintPrisma.$executeRawUnsafe(`ALTER TABLE support_access_audit_logs ENABLE TRIGGER trg_support_access_audit_logs_append_only`);
    }
    await cleaner.supportAccessSession.deleteMany({ where: { tenantId } });
    await cleaner.school.deleteMany({ where: { tenantId } });
    await cleaner.tenant.deleteMany({ where: { id: tenantId } });
    await cleaner.user.deleteMany({ where: { id: { in: [superAdminId, schoolAdminId] } } });
    if (maintPrisma) await maintPrisma.$disconnect();
    await db.$disconnect();
  }
});
