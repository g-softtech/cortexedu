import test from 'node:test';
import assert from 'node:assert/strict';
import 'reflect-metadata';
import crypto from 'node:crypto';
import * as argon2 from 'argon2';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createTestMaintenanceClient } = require('../../../packages/database/test/test-helper.js');

const {
  db,
  PlatformRole,
  SchoolApplicationRejectionCode,
  SchoolApplicationStatus,
  TenantStatus,
  SchoolStatus,
  MembershipStatus,
} = await import('../../../packages/database/dist/index.js');
const { AppModule } = await import('../dist/app.module.js');
const { SchoolApplicationRetentionService } = await import(
  '../dist/modules/platform-schools/services/school-application-retention.service.js'
);
const { applicationRateLimitMap } = await import(
  '../dist/modules/platform-schools/services/school-applications.service.js'
);

const dbCheck = await db.$queryRawUnsafe(`SELECT current_database() AS db, session_user, current_user`);
if (dbCheck[0]?.db !== 'schoolos_v2_test') {
  throw new Error(`Refusing to run Phase 3 test against '${dbCheck[0]?.db}'; expected 'schoolos_v2_test'.`);
}

test('School Onboarding Phase 3: Public Application, Security, Concurrency, Existing/New Admin, Sequence Permissions & Retention on schoolos_v2_test', async () => {
  const suffix = Date.now().toString();
  const superAdminId = `p3-super-${suffix}`;
  const schoolAdminOtherId = `p3-other-admin-${suffix}`;
  const existingGlobalUserId = `p3-existing-global-${suffix}`;
  const existingTenantId = `p3-exist-t-${suffix}`;
  const existingSchoolId = `p3-exist-s-${suffix}`;
  const existingPassword = 'ExistingGlobalPassword#2026';
  const existingPasswordHash = await argon2.hash(existingPassword, { type: argon2.argon2id });

  const createdAppIds = [];
  const createdTenantIds = [existingTenantId];
  const createdUserIds = [superAdminId, schoolAdminOtherId, existingGlobalUserId];

  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  try {
    await app.listen(0, '127.0.0.1');
    const port = app.getHttpServer().address().port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const jwtService = app.get(JwtService);
    const retentionService = app.get(SchoolApplicationRetentionService);

    await db.tenant.create({
      data: { id: existingTenantId, name: `P3 Existing Trust ${suffix}`, slug: `p3-exist-slug-${suffix}`, status: TenantStatus.ACTIVE },
    });
    await db.school.create({
      data: { id: existingSchoolId, tenantId: existingTenantId, name: `P3 Existing School ${suffix}`, code: `P3EX${suffix.slice(-3)}`, status: SchoolStatus.ACTIVE },
    });
    await db.user.createMany({
      data: [
        { id: superAdminId, email: `${superAdminId}@test.local`, passwordHash: 'x', firstName: 'Sade', lastName: 'Awodiya', platformRole: PlatformRole.SUPER_ADMIN, isActive: true, isSuspended: false },
        { id: schoolAdminOtherId, email: `${schoolAdminOtherId}@test.local`, passwordHash: 'x', firstName: 'Other', lastName: 'Admin', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
        { id: existingGlobalUserId, email: `existing.global.${suffix}@test.local`, passwordHash: existingPasswordHash, firstName: 'Existing', lastName: 'Global', platformRole: PlatformRole.USER, isActive: true, isSuspended: false },
      ],
    });
    const existMembership = await db.tenantMembership.create({
      data: { tenantId: existingTenantId, userId: existingGlobalUserId, status: MembershipStatus.ACTIVE },
    });
    await db.userSchoolAccess.create({
      data: { tenantId: existingTenantId, userId: existingGlobalUserId, schoolId: existingSchoolId, campusId: null, status: MembershipStatus.ACTIVE },
    });

    const superToken = await jwtService.signAsync({ sub: superAdminId, platformRole: PlatformRole.SUPER_ADMIN });
    const otherAdminToken = await jwtService.signAsync({ sub: schoolAdminOtherId, platformRole: PlatformRole.USER });

    // 8. Runtime sequence permission check as actual 'schoolos' role
    assert.equal(dbCheck[0].current_user, 'schoolos');
    const seqRes = await db.$queryRawUnsafe(`SELECT nextval('public.school_application_number_seq') AS seq`);
    assert.ok(Number(seqRes[0].seq) >= 1);
    await assert.rejects(
      () => db.$queryRawUnsafe(`SELECT setval('public.school_application_number_seq', 999999)`),
      /permission denied/i
    );

    // 1a. Honeypot silent drop -> zero DB rows
    const hpRes = await fetch(`${baseUrl}/api/v1/public/school-applications`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        schoolName: `Bot School ${suffix}`,
        primaryCampusName: 'Main',
        countryState: 'Lagos',
        applicantFirstName: 'Bot',
        applicantLastName: 'Spam',
        applicantEmail: `bot.${suffix}@test.local`,
        applicantPhone: '08000000000',
        applicantRoleTitle: 'Bot',
        proposedAdminSameAsApplicant: true,
        website_hp: 'http://spam.example',
      }),
    });
    assert.equal(hpRes.status, 201);
    assert.equal(await db.schoolApplication.count({ where: { applicantEmail: `bot.${suffix}@test.local` } }), 0);

    // 1b. Real public submission (separate applicant & proposed new admin) -> zero premature Tenant/School/User; NO token in response
    const newAdminEmail = `new.admin.${suffix}@test.local`;
    const subRes = await fetch(`${baseUrl}/api/v1/public/school-applications`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        schoolName: `Oakridge Academy ${suffix}`,
        organizationName: `Oakridge Trust ${suffix}`,
        primaryCampusName: 'Main Campus',
        countryState: 'Abuja, Nigeria',
        applicantFirstName: 'Ada',
        applicantLastName: 'Okafor',
        applicantEmail: `applicant.${suffix}@test.local`,
        applicantPhone: '+2348011112222',
        applicantRoleTitle: 'Proprietor',
        proposedAdminSameAsApplicant: false,
        proposedAdminFirstName: 'Chidi',
        proposedAdminLastName: 'Nwosu',
        proposedAdminEmail: newAdminEmail,
      }),
    });
    assert.equal(subRes.status, 201);
    const subBody = await subRes.json();
    assert.ok(subBody.data.applicationNumber.startsWith('APP-'));
    assert.equal(subBody.data.status, 'PENDING_REVIEW');
    assert.equal(JSON.stringify(subBody).includes('#token='), false, 'Submit response must NEVER contain token URL');
    assert.equal(subBody.data.rawToken, undefined);
    assert.equal(subBody.data.statusToken, undefined);

    const app1 = await db.schoolApplication.findUnique({ where: { applicationNumber: subBody.data.applicationNumber } });
    assert.ok(app1);
    createdAppIds.push(app1.id);
    assert.ok(app1.statusTokenHash && app1.statusTokenHash.length === 64);
    assert.equal(await db.user.count({ where: { email: newAdminEmail } }), 0, 'No User created at submission');

    // 2. Application number alone grants no access; SUPER_ADMIN gate rejects non-SUPER_ADMIN
    const badStatus = await fetch(`${baseUrl}/api/v1/public/school-applications/status`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ applicationNumber: app1.applicationNumber, token: 'wrong-token' }),
    });
    assert.equal(badStatus.status, 403);
    assert.equal((await fetch(`${baseUrl}/api/v1/platform/school-applications`, { headers: { authorization: `Bearer ${otherAdminToken}` } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/v1/platform/school-applications`)).status, 401);

    // 2b. Request info -> rotates token & returns oneTimeStatusLink; applicant responds -> PENDING_REVIEW
    const reqInfoRes = await fetch(`${baseUrl}/api/v1/platform/school-applications/${app1.id}/request-info`, {
      method: 'POST',
      headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ reviewerPrompt: 'Please confirm school registration number.', internalNotes: 'Private reviewer note PII-secret' }),
    });
    assert.equal(reqInfoRes.status, 200);
    const reqInfoData = (await reqInfoRes.json()).data;
    const statusToken1 = reqInfoData.oneTimeStatusLink.statusPath.split('#token=')[1];
    assert.ok(statusToken1);

    // Force token expired and verify SUPER_ADMIN status-token/reissue still works + concurrent reissue leaves 1 valid token
    await db.schoolApplication.update({
      where: { id: app1.id },
      data: { statusTokenExpiresAt: new Date(Date.now() - 1000) },
    });
    const [reissueA, reissueB] = await Promise.all([
      fetch(`${baseUrl}/api/v1/platform/school-applications/${app1.id}/status-token/reissue`, {
        method: 'POST',
        headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({}),
      }),
      fetch(`${baseUrl}/api/v1/platform/school-applications/${app1.id}/status-token/reissue`, {
        method: 'POST',
        headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({}),
      }),
    ]);
    assert.equal(reissueA.status, 200);
    assert.equal(reissueB.status, 200);
    const tokA = (await reissueA.json()).data.oneTimeStatusLink.statusPath.split('#token=')[1];
    const tokB = (await reissueB.json()).data.oneTimeStatusLink.statusPath.split('#token=')[1];
    const [chkA, chkB] = await Promise.all([
      fetch(`${baseUrl}/api/v1/public/school-applications/status`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ applicationNumber: app1.applicationNumber, token: tokA }),
      }),
      fetch(`${baseUrl}/api/v1/public/school-applications/status`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ applicationNumber: app1.applicationNumber, token: tokB }),
      }),
    ]);
    assert.equal([chkA.status, chkB.status].filter((s) => s === 200).length, 1, 'Exactly one reissued token must be valid');
    const winningTok = chkA.status === 200 ? tokA : tokB;
    const statusJson = await (chkA.status === 200 ? chkA : chkB).json();
    assert.equal(statusJson.data.internalNotes, undefined, 'internalNotes must NEVER be returned publicly');

    // Old token invalidated immediately
    const oldChk = await fetch(`${baseUrl}/api/v1/public/school-applications/status`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ applicationNumber: app1.applicationNumber, token: statusToken1 }),
    });
    assert.equal(oldChk.status, 403);

    // Applicant responds
    const respRes = await fetch(`${baseUrl}/api/v1/public/school-applications/respond`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ applicationNumber: app1.applicationNumber, token: winningTok, responseText: 'Reg #RC-12345' }),
    });
    assert.equal(respRes.status, 200);
    assert.equal((await respRes.json()).data.status, 'PENDING_REVIEW');

    // 7. Slug collision rolls back cleanly and retry succeeds with same stable provisioningIdempotencyKey
    const failApprove = await fetch(`${baseUrl}/api/v1/platform/school-applications/${app1.id}/approve`, {
      method: 'POST',
      headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        assignedTenantSlug: `p3-exist-slug-${suffix}`,
        assignedSchoolCode: `OAK${suffix.slice(-4)}`,
        assignedCampusCode: 'MAIN',
      }),
    });
    assert.equal(failApprove.status, 409);
    const afterFailApp = await db.schoolApplication.findUnique({ where: { id: app1.id } });
    assert.equal(afterFailApp.status, 'PENDING_REVIEW');
    assert.equal(afterFailApp.provisioningAttemptCount, 1);
    assert.equal(afterFailApp.provisioningIdempotencyKey, app1.provisioningIdempotencyKey);

    // 7b. 5-way concurrent approve -> exactly 1 tenant/school/invitation
    const approvePayload = {
      assignedTenantSlug: `oakridge-${suffix}`,
      assignedSchoolCode: `OAK${suffix.slice(-4)}`,
      assignedCampusCode: 'MAIN',
    };
    const fiveApprovals = await Promise.all(
      Array.from({ length: 5 }, () =>
        fetch(`${baseUrl}/api/v1/platform/school-applications/${app1.id}/approve`, {
          method: 'POST',
          headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
          body: JSON.stringify(approvePayload),
        })
      )
    );
    const approveBodies = await Promise.all(fiveApprovals.map(async (r) => ({ status: r.status, body: await r.json() })));
    assert.equal(approveBodies.filter((x) => x.status === 200).length, 5);
    assert.equal(approveBodies.filter((x) => x.body.data.alreadyProvisioned === false).length, 1);
    assert.equal(approveBodies.filter((x) => x.body.data.alreadyProvisioned === true).length, 4);

    const freshWinner = approveBodies.find((x) => x.body.data.alreadyProvisioned === false).body.data;
    createdTenantIds.push(freshWinner.application.provisionedTenantId);
    const invToken1 = freshWinner.oneTimeActivation.activationPath.split('#token=')[1];

    // 6. Invitation reissue vs activation concurrency
    const [reissueInvRes, actOldRes] = await Promise.all([
      fetch(`${baseUrl}/api/v1/platform/school-applications/${app1.id}/invitation/reissue`, {
        method: 'POST',
        headers: { authorization: `Bearer ${superToken}` },
      }),
      fetch(`${baseUrl}/api/v1/platform/schools/invitations/activate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: invToken1, password: 'NewAdminPassword#2026' }),
      }),
    ]);
    // Either reissue won (200 + old activation 400) or activation won (200 + reissue 409)
    assert.ok(
      (reissueInvRes.status === 200 && actOldRes.status === 400) ||
        (actOldRes.status === 200 && reissueInvRes.status === 409)
    );
    if (reissueInvRes.status === 200) {
      const reissueInvData = (await reissueInvRes.json()).data;
      const invToken2 = reissueInvData.oneTimeActivation.activationPath.split('#token=')[1];
      const act2 = await fetch(`${baseUrl}/api/v1/platform/schools/invitations/activate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: invToken2, password: 'NewAdminPassword#2026' }),
      });
      assert.equal(act2.status, 200);
    }

    // 5b. Existing global user application, approval confirmation, ownership verification & isolation
    const subExistRes = await fetch(`${baseUrl}/api/v1/public/school-applications`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        schoolName: `Riverdale Academy ${suffix}`,
        primaryCampusName: 'Main Campus',
        countryState: 'Lagos',
        applicantFirstName: 'Tunde',
        applicantLastName: 'Ade',
        applicantEmail: `tunde.${suffix}@test.local`,
        applicantPhone: '08022223333',
        applicantRoleTitle: 'Director',
        proposedAdminSameAsApplicant: false,
        proposedAdminFirstName: 'Existing',
        proposedAdminLastName: 'Global',
        proposedAdminEmail: `existing.global.${suffix}@test.local`,
      }),
    });
    const appExistNum = (await subExistRes.json()).data.applicationNumber;
    const appExist = await db.schoolApplication.findUnique({ where: { applicationNumber: appExistNum } });
    createdAppIds.push(appExist.id);

    // Must require explicit confirmExistingAdminAppointment
    const unconfirmed = await fetch(`${baseUrl}/api/v1/platform/school-applications/${appExist.id}/approve`, {
      method: 'POST',
      headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        assignedTenantSlug: `riverdale-${suffix}`,
        assignedSchoolCode: `RIV${suffix.slice(-4)}`,
        assignedCampusCode: 'MAIN',
      }),
    });
    assert.equal(unconfirmed.status, 400);

    const confirmed = await fetch(`${baseUrl}/api/v1/platform/school-applications/${appExist.id}/approve`, {
      method: 'POST',
      headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        assignedTenantSlug: `riverdale-${suffix}`,
        assignedSchoolCode: `RIV${suffix.slice(-4)}`,
        assignedCampusCode: 'MAIN',
        confirmExistingAdminAppointment: true,
      }),
    });
    assert.equal(confirmed.status, 200);
    const confirmedData = (await confirmed.json()).data;
    createdTenantIds.push(confirmedData.application.provisionedTenantId);
    const existInvToken = confirmedData.oneTimeActivation.activationPath.split('#token=')[1];

    // Verify existing user flag & wrong password rejection & passwordHash preservation
    const verExist = await fetch(`${baseUrl}/api/v1/platform/schools/invitations/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: existInvToken }),
    });
    assert.equal(verExist.status, 200);
    const verExistData = (await verExist.json()).data;
    assert.equal(verExistData.requiresExistingPasswordVerification, true);
    assert.equal(JSON.stringify(verExistData).includes(existingSchoolId), false);

    const wrongPwd = await fetch(`${baseUrl}/api/v1/platform/schools/invitations/activate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: existInvToken, password: 'WrongPassword123' }),
    });
    assert.equal(wrongPwd.status, 400);

    const rightPwd = await fetch(`${baseUrl}/api/v1/platform/schools/invitations/activate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: existInvToken, password: existingPassword }),
    });
    assert.equal(rightPwd.status, 200);
    const userAfter = await db.user.findUnique({ where: { id: existingGlobalUserId } });
    assert.equal(userAfter.passwordHash, existingPasswordHash, 'Existing global passwordHash must NEVER be overwritten');
    const origMem = await db.tenantMembership.findUnique({ where: { id: existMembership.id } });
    assert.equal(origMem.status, MembershipStatus.ACTIVE);

    // 4. Concurrent approve vs withdraw & reject
    const sub3 = await fetch(`${baseUrl}/api/v1/public/school-applications`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        schoolName: `Concurrent School ${suffix}`,
        primaryCampusName: 'Main',
        countryState: 'Lagos',
        applicantFirstName: 'Kemi',
        applicantLastName: 'Balogun',
        applicantEmail: `kemi.${suffix}@test.local`,
        applicantPhone: '08033334444',
        applicantRoleTitle: 'Principal',
        proposedAdminSameAsApplicant: true,
      }),
    });
    const app3Num = (await sub3.json()).data.applicationNumber;
    const app3 = await db.schoolApplication.findUnique({ where: { applicationNumber: app3Num } });
    createdAppIds.push(app3.id);
    const reissue3 = await (
      await fetch(`${baseUrl}/api/v1/platform/school-applications/${app3.id}/status-token/reissue`, {
        method: 'POST',
        headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({}),
      })
    ).json();
    const tok3 = reissue3.data.oneTimeStatusLink.statusPath.split('#token=')[1];

    const [cApprove, cWithdraw] = await Promise.all([
      fetch(`${baseUrl}/api/v1/platform/school-applications/${app3.id}/approve`, {
        method: 'POST',
        headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          assignedTenantSlug: `conc-${suffix}`,
          assignedSchoolCode: `CNC${suffix.slice(-4)}`,
          assignedCampusCode: 'MAIN',
        }),
      }),
      fetch(`${baseUrl}/api/v1/public/school-applications/withdraw`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ applicationNumber: app3Num, token: tok3, withdrawalReason: 'Changed plans' }),
      }),
    ]);
    assert.equal([cApprove.status, cWithdraw.status].filter((s) => s === 200).length, 1);
    assert.equal([cApprove.status, cWithdraw.status].filter((s) => s === 409).length, 1);
    const app3Final = await db.schoolApplication.findUnique({ where: { id: app3.id } });
    if (app3Final.provisionedTenantId) createdTenantIds.push(app3Final.provisionedTenantId);

    // 4b. Rejection with controlled code
    const sub4 = await fetch(`${baseUrl}/api/v1/public/school-applications`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        schoolName: `Reject School ${suffix}`,
        primaryCampusName: 'Main',
        countryState: 'Oyo',
        applicantFirstName: 'Bola',
        applicantLastName: 'Sanni',
        applicantEmail: `bola.${suffix}@test.local`,
        applicantPhone: '08044445555',
        applicantRoleTitle: 'Admin',
        proposedAdminSameAsApplicant: true,
      }),
    });
    const app4Num = (await sub4.json()).data.applicationNumber;
    const app4 = await db.schoolApplication.findUnique({ where: { applicationNumber: app4Num } });
    createdAppIds.push(app4.id);
    const rejRes = await fetch(`${baseUrl}/api/v1/platform/school-applications/${app4.id}/reject`, {
      method: 'POST',
      headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        rejectionCode: SchoolApplicationRejectionCode.INELIGIBLE_INSTITUTION,
        publicRejectionDetail: 'Missing accreditation reference.',
        internalNotes: 'Confidential internal note',
      }),
    });
    assert.equal(rejRes.status, 200);

    // 4c. Additional competing status transitions: approve+reject, requestInfo+withdraw, applicantRespond+reject
    const submitFresh = async (tag) => {
      applicationRateLimitMap.clear();
      const r = await fetch(`${baseUrl}/api/v1/public/school-applications`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          schoolName: `Race ${tag} ${suffix}`,
          primaryCampusName: 'Main',
          countryState: 'Lagos',
          applicantFirstName: 'Race',
          applicantLastName: tag,
          applicantEmail: `race.${tag}.${suffix}@test.local`,
          applicantPhone: '08055556666',
          applicantRoleTitle: 'Director',
          proposedAdminSameAsApplicant: true,
        }),
      });
      assert.equal(r.status, 201);
      const num = (await r.json()).data.applicationNumber;
      const rec = await db.schoolApplication.findUnique({ where: { applicationNumber: num } });
      createdAppIds.push(rec.id);
      return rec;
    };

    // approve + reject
    const app5 = await submitFresh('AppRej');
    const [r5Approve, r5Reject] = await Promise.all([
      fetch(`${baseUrl}/api/v1/platform/school-applications/${app5.id}/approve`, {
        method: 'POST',
        headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          assignedTenantSlug: `race-ar-${suffix}`,
          assignedSchoolCode: `RAR${suffix.slice(-3)}`,
          assignedCampusCode: 'MAIN',
        }),
      }),
      fetch(`${baseUrl}/api/v1/platform/school-applications/${app5.id}/reject`, {
        method: 'POST',
        headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ rejectionCode: SchoolApplicationRejectionCode.OTHER }),
      }),
    ]);
    assert.equal([r5Approve.status, r5Reject.status].filter((s) => s === 200).length, 1);
    assert.equal([r5Approve.status, r5Reject.status].filter((s) => s === 409).length, 1);
    const app5Final = await db.schoolApplication.findUnique({ where: { id: app5.id } });
    if (app5Final.provisionedTenantId) {
      createdTenantIds.push(app5Final.provisionedTenantId);
      assert.equal(app5Final.status, SchoolApplicationStatus.APPROVED);
    } else {
      assert.equal(app5Final.status, SchoolApplicationStatus.REJECTED);
    }

    // requestInfo + withdraw
    const app6 = await submitFresh('ReqWdr');
    const re6 = await (
      await fetch(`${baseUrl}/api/v1/platform/school-applications/${app6.id}/status-token/reissue`, {
        method: 'POST',
        headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({}),
      })
    ).json();
    const tok6 = re6.data.oneTimeStatusLink.statusPath.split('#token=')[1];
    const [r6Req, r6Wdr] = await Promise.all([
      fetch(`${baseUrl}/api/v1/platform/school-applications/${app6.id}/request-info`, {
        method: 'POST',
        headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ reviewerPrompt: 'Need CAC certificate.' }),
      }),
      fetch(`${baseUrl}/api/v1/public/school-applications/withdraw`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ applicationNumber: app6.applicationNumber, token: tok6 }),
      }),
    ]);
    const app6Final = await db.schoolApplication.findUnique({ where: { id: app6.id } });
    if (app6Final.status === SchoolApplicationStatus.WITHDRAWN) {
      assert.equal(r6Wdr.status, 200);
      assert.equal(r6Req.status, 409);
    } else {
      assert.equal(app6Final.status, SchoolApplicationStatus.INFO_REQUESTED);
      assert.equal(r6Req.status, 200);
      assert.ok(r6Wdr.status === 403 || r6Wdr.status === 409);
    }

    // applicantRespond + reject
    const app7 = await submitFresh('RespRej');
    const req7 = await (
      await fetch(`${baseUrl}/api/v1/platform/school-applications/${app7.id}/request-info`, {
        method: 'POST',
        headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ reviewerPrompt: 'Provide school address.' }),
      })
    ).json();
    const tok7 = req7.data.oneTimeStatusLink.statusPath.split('#token=')[1];
    const [r7Resp, r7Rej] = await Promise.all([
      fetch(`${baseUrl}/api/v1/public/school-applications/respond`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ applicationNumber: app7.applicationNumber, token: tok7, responseText: '12 Broad St' }),
      }),
      fetch(`${baseUrl}/api/v1/platform/school-applications/${app7.id}/reject`, {
        method: 'POST',
        headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ rejectionCode: SchoolApplicationRejectionCode.POLICY_OR_COMPLIANCE }),
      }),
    ]);
    assert.equal(r7Rej.status, 200);
    assert.ok(r7Resp.status === 200 || r7Resp.status === 403 || r7Resp.status === 409);
    const app7Final = await db.schoolApplication.findUnique({ where: { id: app7.id } });
    assert.equal(app7Final.status, SchoolApplicationStatus.REJECTED);

    // 6b. Deterministic Invitation Reissue vs Activation in BOTH orders
    // Order 1: Reissue first -> old token rejected, only 1 PENDING invitation, new token activates
    const appOrd1 = await submitFresh('OrdReissueFirst');
    const apprOrd1 = await fetch(`${baseUrl}/api/v1/platform/school-applications/${appOrd1.id}/approve`, {
      method: 'POST',
      headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        assignedTenantSlug: `ord1-${suffix}`,
        assignedSchoolCode: `OR1${suffix.slice(-3)}`,
        assignedCampusCode: 'MAIN',
      }),
    });
    assert.equal(apprOrd1.status, 200);
    const apprOrd1Data = (await apprOrd1.json()).data;
    createdTenantIds.push(apprOrd1Data.application.provisionedTenantId);
    const oldInvTok = apprOrd1Data.oneTimeActivation.activationPath.split('#token=')[1];

    const reissueOrd1 = await fetch(`${baseUrl}/api/v1/platform/school-applications/${appOrd1.id}/invitation/reissue`, {
      method: 'POST',
      headers: { authorization: `Bearer ${superToken}` },
    });
    assert.equal(reissueOrd1.status, 200);
    const newInvTok = (await reissueOrd1.json()).data.oneTimeActivation.activationPath.split('#token=')[1];
    assert.equal(
      await db.portalInvitation.count({ where: { schoolId: apprOrd1Data.application.provisionedSchoolId, status: 'PENDING' } }),
      1
    );
    const oldActAttempt = await fetch(`${baseUrl}/api/v1/platform/schools/invitations/activate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: oldInvTok, password: 'Order1Password#2026' }),
    });
    assert.equal(oldActAttempt.status, 400);
    const newActSuccess = await fetch(`${baseUrl}/api/v1/platform/schools/invitations/activate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: newInvTok, password: 'Order1Password#2026' }),
    });
    assert.equal(newActSuccess.status, 200);

    // Order 2: Activation first -> reissue rejected (409), 0 PENDING invitations
    const appOrd2 = await submitFresh('OrdActFirst');
    const apprOrd2 = await fetch(`${baseUrl}/api/v1/platform/school-applications/${appOrd2.id}/approve`, {
      method: 'POST',
      headers: { authorization: `Bearer ${superToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        assignedTenantSlug: `ord2-${suffix}`,
        assignedSchoolCode: `OR2${suffix.slice(-3)}`,
        assignedCampusCode: 'MAIN',
      }),
    });
    assert.equal(apprOrd2.status, 200);
    const apprOrd2Data = (await apprOrd2.json()).data;
    createdTenantIds.push(apprOrd2Data.application.provisionedTenantId);
    const ord2Tok = apprOrd2Data.oneTimeActivation.activationPath.split('#token=')[1];

    const actOrd2 = await fetch(`${baseUrl}/api/v1/platform/schools/invitations/activate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: ord2Tok, password: 'Order2Password#2026' }),
    });
    assert.equal(actOrd2.status, 200);
    const reissueAfterAct = await fetch(`${baseUrl}/api/v1/platform/school-applications/${appOrd2.id}/invitation/reissue`, {
      method: 'POST',
      headers: { authorization: `Bearer ${superToken}` },
    });
    assert.equal(reissueAfterAct.status, 409);
    assert.equal(
      await db.portalInvitation.count({ where: { schoolId: apprOrd2Data.application.provisionedSchoolId, status: 'PENDING' } }),
      0
    );

    // 9. Retention & anonymisation sweep (31d IP, 90d+30d=120d abandoned, 90d rejected, 180d approved)
    const appAbandonPending = await submitFresh('AbandonPending');
    const appAbandonInfo = await submitFresh('AbandonInfo');
    const appNotYetDue = await submitFresh('NotYetDue');
    const baseNow = new Date();
    const expiredOver90d = new Date(baseNow.getTime() - 91 * 24 * 60 * 60 * 1000);
    const expiredOnly30d = new Date(baseNow.getTime() - 30 * 24 * 60 * 60 * 1000);

    await db.schoolApplication.update({
      where: { id: appAbandonPending.id },
      data: { status: SchoolApplicationStatus.PENDING_REVIEW, statusTokenExpiresAt: expiredOver90d, applicantNotes: 'Pending note' },
    });
    await db.schoolApplication.update({
      where: { id: appAbandonInfo.id },
      data: { status: SchoolApplicationStatus.INFO_REQUESTED, statusTokenExpiresAt: expiredOver90d, reviewerPrompt: 'Old prompt' },
    });
    await db.schoolApplication.update({
      where: { id: appNotYetDue.id },
      data: { status: SchoolApplicationStatus.PENDING_REVIEW, statusTokenExpiresAt: expiredOnly30d },
    });

    const abandonSweep = await retentionService.runRetentionSweep(baseNow);
    assert.ok(abandonSweep.abandonedClosed >= 2);
    const abPendAfter = await db.schoolApplication.findUnique({ where: { id: appAbandonPending.id } });
    const abInfoAfter = await db.schoolApplication.findUnique({ where: { id: appAbandonInfo.id } });
    const notDueAfter = await db.schoolApplication.findUnique({ where: { id: appNotYetDue.id } });

    assert.equal(abPendAfter.status, SchoolApplicationStatus.WITHDRAWN);
    assert.equal(abPendAfter.statusTokenHash, null);
    assert.ok(abPendAfter.closedAt);
    assert.equal(abPendAfter.piiAnonymisedAt, null);

    assert.equal(abInfoAfter.status, SchoolApplicationStatus.WITHDRAWN);
    assert.equal(abInfoAfter.statusTokenHash, null);
    assert.ok(abInfoAfter.closedAt);
    assert.equal(abInfoAfter.piiAnonymisedAt, null);

    assert.equal(notDueAfter.status, SchoolApplicationStatus.PENDING_REVIEW);
    assert.ok(notDueAfter.statusTokenHash);
    assert.equal(notDueAfter.closedAt, null);

    const sweep1 = await retentionService.runRetentionSweep(new Date(baseNow.getTime() + 31 * 24 * 60 * 60 * 1000));
    assert.ok(sweep1.ipCleared >= 1);
    const app4IpCleared = await db.schoolApplication.findUnique({ where: { id: app4.id } });
    assert.equal(app4IpCleared.submittedIp, null);

    const sweep2 = await retentionService.runRetentionSweep(new Date(baseNow.getTime() + 185 * 24 * 60 * 60 * 1000));
    assert.ok(sweep2.closedAnonymised >= 3);
    assert.ok(sweep2.approvedMasked >= 1);
    const abPendAnon = await db.schoolApplication.findUnique({ where: { id: appAbandonPending.id } });
    const abInfoAnon = await db.schoolApplication.findUnique({ where: { id: appAbandonInfo.id } });
    assert.ok(abPendAnon.piiAnonymisedAt);
    assert.equal(abPendAnon.applicantEmail, 'redacted@anonymised.invalid');
    assert.equal(abPendAnon.applicantNotes, null);
    assert.ok(abInfoAnon.piiAnonymisedAt);
    assert.equal(abInfoAnon.reviewerPrompt, null);

    const app4Anon = await db.schoolApplication.findUnique({ where: { id: app4.id } });
    assert.equal(app4Anon.applicantEmail, 'redacted@anonymised.invalid');
    assert.equal(app4Anon.publicRejectionDetail, null);
    assert.equal(app4Anon.internalNotes, null);
    assert.equal(app4Anon.rejectionCode, SchoolApplicationRejectionCode.INELIGIBLE_INSTITUTION);
    const app1Masked = await db.schoolApplication.findUnique({ where: { id: app1.id } });
    assert.equal(app1Masked.applicantEmail, 'redacted@anonymised.invalid');
    assert.ok(app1Masked.provisionedSchoolId);

    // Idempotent re-run
    const sweep3 = await retentionService.runRetentionSweep(new Date(baseNow.getTime() + 185 * 24 * 60 * 60 * 1000));
    assert.equal(sweep3.ipCleared, 0);
    assert.equal(sweep3.abandonedClosed, 0);
    assert.equal(sweep3.closedAnonymised, 0);
    assert.equal(sweep3.approvedMasked, 0);
  } finally {
    await app.close();

    const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');
    const maint = maintPrisma || db;
    await maint.schoolApplication.deleteMany({ where: { id: { in: createdAppIds } } });
    await maint.portalInvitation.deleteMany({
      where: { OR: [{ tenantId: { in: createdTenantIds } }, { createdByUserId: { in: createdUserIds } }] },
    });
    await maint.platformProvisioningRequest.deleteMany({ where: { createdByUserId: { in: createdUserIds } } });
    await maint.userSchoolAccess.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.memberRoleAssignment.deleteMany({ where: { membership: { tenantId: { in: createdTenantIds } } } });
    await maint.tenantMembership.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.rolePermission.deleteMany({ where: { role: { tenantId: { in: createdTenantIds } } } });
    await maint.role.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.campus.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.school.deleteMany({ where: { tenantId: { in: createdTenantIds } } });
    await maint.tenant.deleteMany({ where: { id: { in: createdTenantIds } } });
    await maint.securityAuditLog.deleteMany({
      where: {
        OR: [
          { tenantId: { in: createdTenantIds } },
          { userId: { in: createdUserIds } },
          { resource: { in: createdAppIds.map((id) => `platform.school_application.${id}`) } },
        ],
      },
    });
    await maint.user.deleteMany({
      where: {
        OR: [
          { id: { in: createdUserIds } },
          { email: { endsWith: `${suffix}@test.local` } },
        ],
      },
    });
    if (maintPrisma) await maintPrisma.$disconnect();
    await db.$disconnect();
  }
});
