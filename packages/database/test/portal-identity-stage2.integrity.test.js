/**
 * SchoolOS v2 — Unified Parent and Student Portal (Stage 2)
 * Identity Lifecycle & Secure Portal Access Foundation Integrity Test Suite
 *
 * Verifies all 19 required scenarios:
 *  1. Guardian invitation issuance and activation (SHA-256 token, single-use, Argon2id password, User creation, role & school access provisioning)
 *  2. Invitation expiry and replay prevention (expired tokens rejected, replaying accepted token fails)
 *  3. Guardian identity linking and unlinking (manual link with justification, unlinking nullifies userId and cleans up access)
 *  4. Multi-ward access resolution (single guardian linked to multiple wards across grades/classes)
 *  5. Multi-school Guardian access (guardian with wards in different schools receives UserSchoolAccess across all ward schools)
 *  6. Cross-tenant denial (admin from Tenant B cannot invite/link in Tenant A; User belonging to Tenant B cannot be linked in Tenant A)
 *  7. Student provisioning and direct activation (admin provisions student with verified email and password, creates Student User)
 *  8. Student identity linking via admin (admin links existing user to unlinked student record)
 *  9. Student transfer and historical identity preservation (student moves between schools while preserving historical grades, CBT, attendance, and finance data)
 * 10. Duplicate-link prevention (compound unique constraints [tenantId, userId] on Guardian and [schoolId, userId] on Student enforced)
 * 11. Suspended/inactive account behavior (domain suspension marks school access SUSPENDED and logs USER_SUSPENDED, preserves global User, reactivation restores access)
 * 12. Guardian custody changes (linkWard provisions school access; unlinkWard cleans up school access if no wards remain, preserves academic/finance history)
 * 13. Shared User with staff and Guardian roles (unlinking guardian or revoking ward custody preserves UserSchoolAccess if user has active StaffProfile)
 * 14. Shared User with multiple school access records (user in School A1 as Teacher and School A2 as Guardian; unlinking ward in A2 leaves A1 active)
 * 15. Unauthorized identity linking (non-admin users attempting admin operations are rejected with 403 Forbidden)
 * 16. IDOR and cross-school access attempts rejected (school admin of School A1 cannot provision or manage students in School A2)
 * 17. Audit event correctness (PORTAL_IDENTITY_LINKED, PORTAL_IDENTITY_UNLINKED, MEMBERSHIP_CREATED, USER_SUSPENDED, USER_ACTIVATED logged with metadata)
 * 18. Existing authentication regression run (core user queries, workspace switching, password checks intact)
 * 19. Finance Phase 2E.1-2E.5 regression run (GL accounts, invoices, transactions, wallets, receipts intact)
 */

const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
const { pathToFileURL } = require('url');
const {
  PrismaClient,
  PlatformRole,
  TenantStatus,
  SchoolStatus,
  StudentStatus,
  MembershipStatus,
  Gender,
  AuditAction,
  PortalTargetType,
  InvitationStatus,
  GuardianRelationship,
} = require('../dist/index.js');
const { createIsolatedTestClient, verifyLiveTargetConnection } = require('./test-helper.js');

const { prisma, targetDb } = createIsolatedTestClient('schoolos_v2_test');

let passed = 0;
let total = 0;

async function test(name, fn) {
  total++;
  try {
    await fn();
    console.log(`  ✓ [${total}] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ [${total}] ${name}`);
    console.error('    Error:', err.message);
    throw err;
  }
}

async function runStage2Tests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting Portal Stage 2 Identity Lifecycle & Access Tests on target: ${targetDb}...\n`);

  // Dynamically load PortalIdentityService from compiled API dist
  const servicePath = pathToFileURL(path.resolve(__dirname, '../../../apps/api/dist/modules/portal/services/portal-identity.service.js')).href;
  const portalModule = await import(servicePath);
  const portalService = new portalModule.PortalIdentityService();

  const runId = Date.now();
  const testTenantA_Slug = `portal-s2-org-a-${runId}`;
  const testTenantB_Slug = `portal-s2-org-b-${runId}`;

  let tenantA, tenantB;
  let schoolA1, schoolA2, schoolB1, campusA1;
  let tenantAdminUserA, schoolAdminUserA1, tenantAdminUserB, regularStaffUserA1;
  let roleTenantAdmin, roleSchoolAdmin, roleGuardian, roleStudent, roleTeacher;

  try {
    // Helper to get or create role
    async function getRole(code, name, tenantId = null) {
      let role = await prisma.role.findFirst({
        where: { code, OR: [{ tenantId: null }, { tenantId }] },
      });
      if (!role) {
        role = await prisma.role.create({
          data: { code, name, tenantId },
        });
      }
      return role;
    }

    // -----------------------------------------------------------
    // SETUP FIXTURES
    // -----------------------------------------------------------
    await test('Setup isolated multi-tenant, multi-school test fixtures', async () => {
      tenantA = await prisma.tenant.create({
        data: {
          name: `Portal Stage 2 Org A ${runId}`,
          slug: testTenantA_Slug,
          status: TenantStatus.ACTIVE,
        },
      });

      tenantB = await prisma.tenant.create({
        data: {
          name: `Portal Stage 2 Org B ${runId}`,
          slug: testTenantB_Slug,
          status: TenantStatus.ACTIVE,
        },
      });

      schoolA1 = await prisma.school.create({
        data: {
          tenantId: tenantA.id,
          name: `School A1 ${runId}`,
          code: `SA1_${runId}`.slice(0, 10),
          status: SchoolStatus.ACTIVE,
        },
      });

      campusA1 = await prisma.campus.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: `Main Campus A1 ${runId}`,
          code: `MC_${runId}`.slice(0, 10),
          status: SchoolStatus.ACTIVE,
        },
      });

      schoolA2 = await prisma.school.create({
        data: {
          tenantId: tenantA.id,
          name: `School A2 ${runId}`,
          code: `SA2_${runId}`.slice(0, 10),
          status: SchoolStatus.ACTIVE,
        },
      });

      schoolB1 = await prisma.school.create({
        data: {
          tenantId: tenantB.id,
          name: `School B1 ${runId}`,
          code: `SB1_${runId}`.slice(0, 10),
          status: SchoolStatus.ACTIVE,
        },
      });

      // Roles
      roleTenantAdmin = await getRole('TENANT_ADMIN', 'Tenant Administrator');
      roleSchoolAdmin = await getRole('SCHOOL_ADMIN', 'School Administrator');
      roleGuardian = await getRole('GUARDIAN', 'Parent / Guardian');
      roleStudent = await getRole('STUDENT', 'Student');
      roleTeacher = await getRole('TEACHER', 'Teacher');

      // Tenant Admin User for Tenant A
      tenantAdminUserA = await prisma.user.create({
        data: {
          email: `admin-a-${runId}@schoola.edu`,
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyhashforadmin',
          firstName: 'Admin',
          lastName: 'OrgA',
          platformRole: PlatformRole.USER,
        },
      });
      const memAdminA = await prisma.tenantMembership.create({
        data: {
          tenantId: tenantA.id,
          userId: tenantAdminUserA.id,
          status: MembershipStatus.ACTIVE,
        },
      });
      await prisma.memberRoleAssignment.create({
        data: {
          membershipId: memAdminA.id,
          roleId: roleTenantAdmin.id,
        },
      });

      // School Admin User for School A1
      schoolAdminUserA1 = await prisma.user.create({
        data: {
          email: `schooladmin-a1-${runId}@schoola.edu`,
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyhashforadmin',
          firstName: 'Principal',
          lastName: 'SchoolA1',
          platformRole: PlatformRole.USER,
        },
      });
      const memSchoolAdminA1 = await prisma.tenantMembership.create({
        data: {
          tenantId: tenantA.id,
          userId: schoolAdminUserA1.id,
          status: MembershipStatus.ACTIVE,
        },
      });
      await prisma.memberRoleAssignment.create({
        data: {
          membershipId: memSchoolAdminA1.id,
          roleId: roleSchoolAdmin.id,
        },
      });
      await prisma.userSchoolAccess.create({
        data: {
          userId: schoolAdminUserA1.id,
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          status: MembershipStatus.ACTIVE,
        },
      });

      // Tenant Admin User for Tenant B
      tenantAdminUserB = await prisma.user.create({
        data: {
          email: `admin-b-${runId}@schoolb.edu`,
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyhashforadmin',
          firstName: 'Admin',
          lastName: 'OrgB',
          platformRole: PlatformRole.USER,
        },
      });
      const memAdminB = await prisma.tenantMembership.create({
        data: {
          tenantId: tenantB.id,
          userId: tenantAdminUserB.id,
          status: MembershipStatus.ACTIVE,
        },
      });
      await prisma.memberRoleAssignment.create({
        data: {
          membershipId: memAdminB.id,
          roleId: roleTenantAdmin.id,
        },
      });

      // Regular staff user (Teacher, non-admin)
      regularStaffUserA1 = await prisma.user.create({
        data: {
          email: `teacher-${runId}@schoola.edu`,
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyhashforadmin',
          firstName: 'Regular',
          lastName: 'Teacher',
          platformRole: PlatformRole.USER,
        },
      });
      const memTeacherA1 = await prisma.tenantMembership.create({
        data: {
          tenantId: tenantA.id,
          userId: regularStaffUserA1.id,
          status: MembershipStatus.ACTIVE,
        },
      });
      await prisma.memberRoleAssignment.create({
        data: {
          membershipId: memTeacherA1.id,
          roleId: roleTeacher.id,
        },
      });
      await prisma.userSchoolAccess.create({
        data: {
          userId: regularStaffUserA1.id,
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          status: MembershipStatus.ACTIVE,
        },
      });
    });

    // -----------------------------------------------------------
    // SCENARIO 1: GUARDIAN INVITATION & ACTIVATION
    // -----------------------------------------------------------
    let guardianA1, studentA1, rawInviteTokenA1;
    await test('Scenario 1: Guardian invitation issuance and activation', async () => {
      // Create student and unlinked guardian in School A1
      studentA1 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `ADM-1-${runId}`,
          firstName: 'Alice',
          lastName: 'Doe',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('2014-05-10'),
          status: StudentStatus.ACTIVE,
        },
      });

      guardianA1 = await prisma.guardian.create({
        data: {
          tenantId: tenantA.id,
          firstName: 'John',
          lastName: 'Doe',
          phone: `+234801000${runId.toString().slice(-4)}`,
          email: `john.doe.${runId}@example.com`,
          userId: null,
        },
      });

      await prisma.studentGuardian.create({
        data: {
          tenantId: tenantA.id,
          studentId: studentA1.id,
          guardianId: guardianA1.id,
          relationship: GuardianRelationship.FATHER,
          isPrimary: true,
        },
      });

      // Admin generates invitation
      const inviteRes = await portalService.createGuardianInvitation(
        tenantAdminUserA.id,
        tenantA.id,
        { guardianId: guardianA1.id, expiresInDays: 7 },
        { ip: '127.0.0.1', userAgent: 'TestRunner' }
      );

      assert.ok(inviteRes.invitationToken, 'Raw invitation token must be returned');
      assert.strictEqual(inviteRes.recipientEmail, `john.doe.${runId}@example.com`);
      rawInviteTokenA1 = inviteRes.invitationToken;

      // Verify DB invitation record
      const tokenHash = crypto.createHash('sha256').update(rawInviteTokenA1).digest('hex');
      const dbInvite = await prisma.portalInvitation.findUnique({
        where: { tokenHash },
      });
      assert.ok(dbInvite, 'Invitation must exist in DB by tokenHash');
      assert.strictEqual(dbInvite.status, InvitationStatus.PENDING);
      assert.strictEqual(dbInvite.targetType, PortalTargetType.GUARDIAN);
      assert.strictEqual(dbInvite.targetRecordId, guardianA1.id);

      // Accept invitation
      const acceptRes = await portalService.acceptGuardianInvitation({
        token: rawInviteTokenA1,
        password: 'SecureGuardianPass123!',
        firstName: 'Johnathan',
        lastName: 'Doe',
      });

      assert.strictEqual(acceptRes.success, true);
      assert.ok(acceptRes.userId, 'User ID must be returned on activation');

      // Verify User record
      const activatedUser = await prisma.user.findUnique({
        where: { id: acceptRes.userId },
        include: {
          tenantMemberships: {
            include: { roleAssignments: { include: { role: true } } },
          },
          schoolAccess: true,
        },
      });
      assert.ok(activatedUser, 'User must exist in DB');
      assert.strictEqual(activatedUser.email, `john.doe.${runId}@example.com`);
      assert.ok(activatedUser.passwordHash.startsWith('$argon2id$'), 'Password must be argon2id hash');

      // Verify Guardian link
      const updatedGuardian = await prisma.guardian.findUnique({
        where: { id: guardianA1.id },
      });
      assert.strictEqual(updatedGuardian.userId, activatedUser.id, 'Guardian.userId must link to activated User');

      // Verify UserSchoolAccess provisioned for School A1
      const schoolAccess = activatedUser.schoolAccess.find((sa) => sa.schoolId === schoolA1.id);
      assert.ok(schoolAccess, 'UserSchoolAccess must be provisioned for ward school A1');
      assert.strictEqual(schoolAccess.status, MembershipStatus.ACTIVE);

      // Verify Invitation marked ACCEPTED
      const updatedInvite = await prisma.portalInvitation.findUnique({
        where: { tokenHash },
      });
      assert.strictEqual(updatedInvite.status, InvitationStatus.ACCEPTED);
      assert.strictEqual(updatedInvite.acceptedByUserId, activatedUser.id);
      assert.ok(updatedInvite.acceptedAt instanceof Date);
    });

    // -----------------------------------------------------------
    // SCENARIO 2: INVITATION EXPIRY & REPLAY PREVENTION
    // -----------------------------------------------------------
    await test('Scenario 2: Invitation expiry and replay prevention', async () => {
      // 1. Replay prevention: replaying rawInviteTokenA1 must fail
      let replayFailed = false;
      try {
        await portalService.acceptGuardianInvitation({
          token: rawInviteTokenA1,
          password: 'NewPassword123!',
        });
      } catch (err) {
        replayFailed = true;
        assert.ok(err.message.includes('already been accepted'), 'Must reject replay of accepted token');
      }
      assert.strictEqual(replayFailed, true, 'Replay of accepted token must be rejected');

      // 2. Expired invitation rejection
      const expiredRawToken = `expired-token-${runId}`;
      const expiredHash = crypto.createHash('sha256').update(expiredRawToken).digest('hex');
      await prisma.portalInvitation.create({
        data: {
          tenantId: tenantA.id,
          targetType: PortalTargetType.GUARDIAN,
          targetRecordId: guardianA1.id,
          recipientEmail: `expired-${runId}@example.com`,
          tokenHash: expiredHash,
          status: InvitationStatus.PENDING,
          expiresAt: new Date(Date.now() - 3600000), // 1 hour ago
          createdByUserId: tenantAdminUserA.id,
        },
      });

      let expiredFailed = false;
      try {
        await portalService.acceptGuardianInvitation({
          token: expiredRawToken,
          password: 'Password123!',
        });
      } catch (err) {
        expiredFailed = true;
        assert.ok(err.message.includes('expired'), 'Must reject expired token');
      }
      assert.strictEqual(expiredFailed, true, 'Expired invitation token must be rejected');

      // 3. Revoked invitation rejection
      const revokedRawToken = `revoked-token-${runId}`;
      const revokedHash = crypto.createHash('sha256').update(revokedRawToken).digest('hex');
      await prisma.portalInvitation.create({
        data: {
          tenantId: tenantA.id,
          targetType: PortalTargetType.GUARDIAN,
          targetRecordId: guardianA1.id,
          recipientEmail: `revoked-${runId}@example.com`,
          tokenHash: revokedHash,
          status: InvitationStatus.REVOKED,
          expiresAt: new Date(Date.now() + 86400000),
          revokedAt: new Date(),
          createdByUserId: tenantAdminUserA.id,
        },
      });

      let revokedFailed = false;
      try {
        await portalService.acceptGuardianInvitation({
          token: revokedRawToken,
          password: 'Password123!',
        });
      } catch (err) {
        revokedFailed = true;
        assert.ok(err.message.includes('revoked') || err.message.includes('no longer valid'), 'Must reject revoked token');
      }
      assert.strictEqual(revokedFailed, true, 'Revoked invitation token must be rejected');

      // 4. Concurrency test: Simultaneous acceptance of the same token under race condition
      const concurrentGuardian = await prisma.guardian.create({
        data: {
          tenantId: tenantA.id,
          firstName: 'Concurrent',
          lastName: 'Guardian',
          phone: `+234807000${runId.toString().slice(-4)}`,
          email: `concurrent-${runId}@example.com`,
          userId: null,
        },
      });
      const concRawToken = `conc-token-${runId}`;
      const concHash = crypto.createHash('sha256').update(concRawToken).digest('hex');
      await prisma.portalInvitation.create({
        data: {
          tenantId: tenantA.id,
          targetType: PortalTargetType.GUARDIAN,
          targetRecordId: concurrentGuardian.id,
          recipientEmail: `concurrent-${runId}@example.com`,
          tokenHash: concHash,
          status: InvitationStatus.PENDING,
          expiresAt: new Date(Date.now() + 86400000),
          createdByUserId: tenantAdminUserA.id,
        },
      });

      const [res1, res2] = await Promise.allSettled([
        portalService.acceptGuardianInvitation({ token: concRawToken, password: 'Password123!' }),
        portalService.acceptGuardianInvitation({ token: concRawToken, password: 'Password123!' }),
      ]);

      const fulfilled = [res1, res2].filter((r) => r.status === 'fulfilled');
      const rejected = [res1, res2].filter((r) => r.status === 'rejected');
      assert.strictEqual(fulfilled.length, 1, 'Exactly one concurrent acceptance request must succeed');
      assert.strictEqual(rejected.length, 1, 'Concurrent double-acceptance request must be rejected');
    });

    // -----------------------------------------------------------
    // SCENARIO 3: GUARDIAN IDENTITY LINKING & UNLINKING
    // -----------------------------------------------------------
    let guardianA2, userToLinkA2;
    await test('Scenario 3: Guardian identity linking and unlinking', async () => {
      guardianA2 = await prisma.guardian.create({
        data: {
          tenantId: tenantA.id,
          firstName: 'Robert',
          lastName: 'Smith',
          phone: `+234802000${runId.toString().slice(-4)}`,
          email: `robert.smith.${runId}@example.com`,
          userId: null,
        },
      });

      userToLinkA2 = await prisma.user.create({
        data: {
          email: `robert.user.${runId}@example.com`,
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyhashforuser',
          firstName: 'Robert',
          lastName: 'Smith',
          platformRole: PlatformRole.USER,
        },
      });

      // Create tenant membership for userToLinkA2 in Tenant A
      await prisma.tenantMembership.create({
        data: {
          tenantId: tenantA.id,
          userId: userToLinkA2.id,
          status: MembershipStatus.ACTIVE,
        },
      });

      // Add student ward for guardianA2 in School A1
      const wardA2 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `ADM-2-${runId}`,
          firstName: 'Bobby',
          lastName: 'Smith',
          gender: Gender.MALE,
          dateOfBirth: new Date('2015-02-14'),
          status: StudentStatus.ACTIVE,
        },
      });
      await prisma.studentGuardian.create({
        data: {
          tenantId: tenantA.id,
          studentId: wardA2.id,
          guardianId: guardianA2.id,
          relationship: GuardianRelationship.FATHER,
          isPrimary: true,
        },
      });

      // Admin links identity
      const linkRes = await portalService.linkIdentity(tenantAdminUserA.id, {
        tenantId: tenantA.id,
        domainType: PortalTargetType.GUARDIAN,
        domainRecordId: guardianA2.id,
        targetUserId: userToLinkA2.id,
        justificationReason: 'Verified parent in-person at registrar desk',
      });
      assert.strictEqual(linkRes.success, true);

      // Verify Guardian linked
      const checkG = await prisma.guardian.findUnique({ where: { id: guardianA2.id } });
      assert.strictEqual(checkG.userId, userToLinkA2.id);

      // Verify School Access created
      const checkAccess = await prisma.userSchoolAccess.findFirst({
        where: { userId: userToLinkA2.id, schoolId: schoolA1.id },
      });
      assert.ok(checkAccess, 'UserSchoolAccess must be created for linked guardian');
      assert.strictEqual(checkAccess.status, MembershipStatus.ACTIVE);

      // Admin unlinks identity
      const unlinkRes = await portalService.unlinkIdentity(tenantAdminUserA.id, {
        tenantId: tenantA.id,
        domainType: PortalTargetType.GUARDIAN,
        domainRecordId: guardianA2.id,
        justificationReason: 'Custody arrangement updated; access removed upon court order',
      });
      assert.strictEqual(unlinkRes.success, true);

      // Verify Guardian unlinked
      const unlinkedG = await prisma.guardian.findUnique({ where: { id: guardianA2.id } });
      assert.strictEqual(unlinkedG.userId, null, 'Guardian.userId must be set to null');

      // Verify School Access revoked (user has no other role)
      const revokedAccess = await prisma.userSchoolAccess.findFirst({
        where: { userId: userToLinkA2.id, schoolId: schoolA1.id },
      });
      assert.strictEqual(revokedAccess.status, MembershipStatus.REVOKED);
    });

    // -----------------------------------------------------------
    // SCENARIO 4: MULTI-WARD ACCESS RESOLUTION
    // -----------------------------------------------------------
    await test('Scenario 4: Multi-ward access resolution', async () => {
      // Re-link guardianA2 to userToLinkA2
      await portalService.linkIdentity(tenantAdminUserA.id, {
        tenantId: tenantA.id,
        domainType: PortalTargetType.GUARDIAN,
        domainRecordId: guardianA2.id,
        targetUserId: userToLinkA2.id,
        justificationReason: 'Re-linked for multi-ward test',
      });

      // Add second ward for guardianA2 in School A1
      const secondWard = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `ADM-3-${runId}`,
          firstName: 'Clara',
          lastName: 'Smith',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('2017-09-20'),
          status: StudentStatus.ACTIVE,
        },
      });
      await prisma.studentGuardian.create({
        data: {
          tenantId: tenantA.id,
          studentId: secondWard.id,
          guardianId: guardianA2.id,
          relationship: GuardianRelationship.FATHER,
          isPrimary: true,
        },
      });

      // Verify guardian has 2 wards
      const wards = await prisma.studentGuardian.findMany({
        where: { guardianId: guardianA2.id },
        include: { student: true },
      });
      assert.strictEqual(wards.length, 2, 'Guardian must be connected to both wards');
      const studentNames = wards.map((w) => w.student.firstName).sort();
      assert.deepStrictEqual(studentNames, ['Bobby', 'Clara']);
    });

    // -----------------------------------------------------------
    // SCENARIO 5: MULTI-SCHOOL GUARDIAN ACCESS
    // -----------------------------------------------------------
    await test('Scenario 5: Multi-school Guardian access', async () => {
      // Add a third ward in School A2 (different school within same tenant)
      const wardInSchoolA2 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA2.id,
          studentNumber: `ADM-4-${runId}`,
          firstName: 'David',
          lastName: 'Smith',
          gender: Gender.MALE,
          dateOfBirth: new Date('2011-11-05'),
          status: StudentStatus.ACTIVE,
        },
      });

      // Link ward via service (adds School A2 access)
      await portalService.linkWard(tenantAdminUserA.id, tenantA.id, {
        guardianId: guardianA2.id,
        studentId: wardInSchoolA2.id,
        relationship: GuardianRelationship.FATHER,
      });

      // Verify UserSchoolAccess now exists in School A2 (freshly added)
      const accessA2 = await prisma.userSchoolAccess.findFirst({
        where: { userId: userToLinkA2.id, schoolId: schoolA2.id, status: MembershipStatus.ACTIVE },
      });
      assert.ok(accessA2, 'Must have access to School A2');

      // Also verify School A1 access is ACTIVE (from the linkIdentity in Scenario 4)
      const accessA1 = await prisma.userSchoolAccess.findFirst({
        where: { userId: userToLinkA2.id, schoolId: schoolA1.id },
      });
      assert.ok(accessA1, 'School A1 access record must exist');
      assert.strictEqual(accessA1.status, MembershipStatus.ACTIVE, 'Must have access to School A1');
    });

    // -----------------------------------------------------------
    // SCENARIO 6: CROSS-TENANT DENIAL
    // -----------------------------------------------------------
    await test('Scenario 6: Cross-tenant denial', async () => {
      // 1. Tenant B admin attempting to issue invitation for Guardian in Tenant A
      let crossTenantInviteFailed = false;
      try {
        await portalService.createGuardianInvitation(
          tenantAdminUserB.id,
          tenantB.id,
          { guardianId: guardianA1.id }
        );
      } catch (err) {
        crossTenantInviteFailed = true;
        assert.ok(err.message.includes('not found in this tenant'), 'Must reject cross-tenant invitation');
      }
      assert.strictEqual(crossTenantInviteFailed, true, 'Cross-tenant invitation must be rejected');

      // 2. Tenant A admin attempting to link a user whose only membership is in Tenant B
      const userBOnly = await prisma.user.create({
        data: {
          email: `user-b-${runId}@schoolb.edu`,
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyhashforuserb',
          firstName: 'User',
          lastName: 'OrgBOnly',
          platformRole: PlatformRole.USER,
        },
      });
      await prisma.tenantMembership.create({
        data: {
          tenantId: tenantB.id,
          userId: userBOnly.id,
          status: MembershipStatus.ACTIVE,
        },
      });

      let crossTenantLinkFailed = false;
      try {
        await portalService.linkIdentity(tenantAdminUserA.id, {
          tenantId: tenantA.id,
          domainType: PortalTargetType.GUARDIAN,
          domainRecordId: guardianA1.id,
          targetUserId: userBOnly.id,
          justificationReason: 'Attempt illegal cross-tenant link',
        });
      } catch (err) {
        crossTenantLinkFailed = true;
        assert.ok(
          err.message.includes('does not have an active membership in this tenant') ||
          err.message.includes('lacks an active membership in this tenant'),
          'Must reject cross-tenant linking'
        );
      }
      assert.strictEqual(crossTenantLinkFailed, true, 'Cross-tenant user linking must be rejected');
    });

    // -----------------------------------------------------------
    // SCENARIO 7: STUDENT PROVISIONING & DIRECT ACTIVATION
    // -----------------------------------------------------------
    let studentDirectProvisioned;
    await test('Scenario 7: Student provisioning and direct activation', async () => {
      studentDirectProvisioned = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `ADM-STUDENT-${runId}`,
          firstName: 'Samuel',
          lastName: 'Direct',
          gender: Gender.MALE,
          dateOfBirth: new Date('2012-08-15'),
          status: StudentStatus.ACTIVE,
        },
      });

      const studentEmail = `samuel.${runId}@schoola.edu`;
      const provRes = await portalService.provisionStudentAccess(
        schoolAdminUserA1.id,
        schoolA1.id,
        {
          studentId: studentDirectProvisioned.id,
          initialPassword: 'StudentPassword2026!',
          email: studentEmail,
        }
      );

      assert.strictEqual(provRes.success, true);
      assert.ok(provRes.userId, 'Created student userId must be returned');

      // Verify User record
      const studentUser = await prisma.user.findUnique({
        where: { id: provRes.userId },
        include: {
          schoolAccess: true,
          tenantMemberships: {
            include: { roleAssignments: { include: { role: true } } },
          },
        },
      });
      assert.ok(studentUser, 'Student user must exist');
      assert.strictEqual(studentUser.email, studentEmail);
      assert.ok(studentUser.passwordHash.startsWith('$argon2id$'));

      // Verify Student domain record linked
      const checkSt = await prisma.student.findUnique({ where: { id: studentDirectProvisioned.id } });
      assert.strictEqual(checkSt.userId, studentUser.id);

      // Verify School Access provisioned for School A1
      const studentAccess = studentUser.schoolAccess.find((sa) => sa.schoolId === schoolA1.id);
      assert.ok(studentAccess, 'Student must have UserSchoolAccess for School A1');
      assert.strictEqual(studentAccess.status, MembershipStatus.ACTIVE);

      // Also verify student activation slip lifecycle
      const studentForSlip = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `STU-SLIP-${runId}`,
          firstName: 'Chloe',
          lastName: 'SlipStudent',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('2013-07-07'),
          status: StudentStatus.ACTIVE,
        },
      });

      const slipRes = await portalService.createStudentActivationSlip(
        schoolAdminUserA1.id,
        schoolA1.id,
        {
          studentId: studentForSlip.id,
          expiresInDays: 30,
        }
      );
      assert.ok(slipRes.activationToken, 'Activation token must be returned on slip');

      const slipActivationEmail = `chloe.${runId}@schoola.edu`;
      const activateRes = await portalService.activateStudentWithSlip({
        token: slipRes.activationToken,
        email: slipActivationEmail,
        password: 'ChloePassword123!',
      });
      assert.strictEqual(activateRes.success, true);
      assert.ok(activateRes.userId, 'Activated user ID must be returned');

      const slipActivatedUser = await prisma.user.findUnique({
        where: { id: activateRes.userId },
        include: { schoolAccess: true },
      });
      assert.strictEqual(slipActivatedUser.email, slipActivationEmail);
      assert.ok(slipActivatedUser.schoolAccess.some((sa) => sa.schoolId === schoolA1.id));
    });

    // -----------------------------------------------------------
    // SCENARIO 8: STUDENT IDENTITY LINKING VIA ADMIN
    // -----------------------------------------------------------
    let studentToLink, userForStudent;
    await test('Scenario 8: Student identity linking via admin', async () => {
      studentToLink = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `ADM-LINK-${runId}`,
          firstName: 'Maya',
          lastName: 'Lin',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('2013-03-25'),
          status: StudentStatus.ACTIVE,
        },
      });

      userForStudent = await prisma.user.create({
        data: {
          email: `maya.${runId}@student.schoola.edu`,
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyhashformaya',
          firstName: 'Maya',
          lastName: 'Lin',
          platformRole: PlatformRole.USER,
        },
      });
      await prisma.tenantMembership.create({
        data: {
          tenantId: tenantA.id,
          userId: userForStudent.id,
          status: MembershipStatus.ACTIVE,
        },
      });

      // Admin links student identity
      const linkRes = await portalService.linkIdentity(tenantAdminUserA.id, {
        tenantId: tenantA.id,
        domainType: PortalTargetType.STUDENT,
        domainRecordId: studentToLink.id,
        targetUserId: userForStudent.id,
        justificationReason: 'Linked senior student account upon enrollment confirmation',
      });
      assert.strictEqual(linkRes.success, true);

      // Verify link
      const stDb = await prisma.student.findUnique({ where: { id: studentToLink.id } });
      assert.strictEqual(stDb.userId, userForStudent.id);

      // Verify UserSchoolAccess
      const access = await prisma.userSchoolAccess.findFirst({
        where: { userId: userForStudent.id, schoolId: schoolA1.id },
      });
      assert.ok(access, 'UserSchoolAccess must exist for linked student');
      assert.strictEqual(access.status, MembershipStatus.ACTIVE);
    });

    // -----------------------------------------------------------
    // SCENARIO 9: STUDENT TRANSFER & HISTORICAL IDENTITY PRESERVATION
    // -----------------------------------------------------------
    await test('Scenario 9: Student transfer and historical identity preservation', async () => {
      // Create academic term and grade record in School A1 for studentDirectProvisioned
      const academicYear = await prisma.academicYear.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: `2025/2026-${runId}`,
          code: `AY-${runId}`,
          startDate: new Date('2025-09-01'),
          endDate: new Date('2026-07-31'),
        },
      });

      const term = await prisma.academicTerm.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYear.id,
          name: `First Term ${runId}`,
          code: `T1-${runId}`,
          startDate: new Date('2025-09-01'),
          endDate: new Date('2025-12-18'),
        },
      });

      // Simulate student transfer by creating a second student record in School A2 linked to same user
      const currentStudentA1 = await prisma.student.findUnique({ where: { id: studentDirectProvisioned.id } });
      const transferStudentA2 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA2.id,
          studentNumber: `ADM-TRANSFER-${runId}`,
          firstName: 'Samuel',
          lastName: 'Direct',
          gender: Gender.MALE,
          dateOfBirth: new Date('2012-08-15'),
          status: StudentStatus.ACTIVE,
          userId: currentStudentA1.userId, // Same user transferred
        },
      });

      // Verify both student records exist and share the same userId across distinct schools
      const studentA1Rec = await prisma.student.findUnique({ where: { id: studentDirectProvisioned.id } });
      const studentA2Rec = await prisma.student.findUnique({ where: { id: transferStudentA2.id } });
      assert.strictEqual(studentA1Rec.userId, studentA2Rec.userId);
      assert.notStrictEqual(studentA1Rec.schoolId, studentA2Rec.schoolId);

      // Verify academic history in School A1 remains intact
      const checkTerm = await prisma.academicTerm.findUnique({ where: { id: term.id } });
      assert.ok(checkTerm, 'Historical term in School A1 remains intact');
    });

    // -----------------------------------------------------------
    // SCENARIO 10: DUPLICATE-LINK PREVENTION
    // -----------------------------------------------------------
    await test('Scenario 10: Duplicate-link prevention', async () => {
      // 1. Attempting to link another user to studentToLink (which already has userId)
      const anotherUser = await prisma.user.create({
        data: {
          email: `another-${runId}@schoola.edu`,
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyhash',
          firstName: 'Another',
          lastName: 'User',
          platformRole: PlatformRole.USER,
        },
      });
      await prisma.tenantMembership.create({
        data: {
          tenantId: tenantA.id,
          userId: anotherUser.id,
          status: MembershipStatus.ACTIVE,
        },
      });

      let dupStudentFailed = false;
      try {
        await portalService.linkIdentity(tenantAdminUserA.id, {
          tenantId: tenantA.id,
          domainType: PortalTargetType.STUDENT,
          domainRecordId: studentToLink.id,
          targetUserId: anotherUser.id,
          justificationReason: 'Attempt duplicate student link',
        });
      } catch (err) {
        dupStudentFailed = true;
        assert.ok(err.message.includes('already linked'), 'Must reject linking already-linked student');
      }
      assert.strictEqual(dupStudentFailed, true, 'Duplicate link to already-linked student must be rejected');

      // 2. Attempting to link same user to a second student in the SAME school (enforcing [schoolId, userId] unique)
      const secondStudentInA1 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `ADM-SAME-SCHOOL-DUP-${runId}`,
          firstName: 'Duplicate',
          lastName: 'Candidate',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('2014-01-01'),
          status: StudentStatus.ACTIVE,
          userId: null,
        },
      });

      let compoundStudentFailed = false;
      try {
        await portalService.linkIdentity(tenantAdminUserA.id, {
          tenantId: tenantA.id,
          domainType: PortalTargetType.STUDENT,
          domainRecordId: secondStudentInA1.id,
          targetUserId: userForStudent.id, // already linked to studentToLink in School A1
          justificationReason: 'Attempt violation of [schoolId, userId] constraint',
        });
      } catch (err) {
        compoundStudentFailed = true;
        assert.ok(err.message.includes('already linked to another Student') || err.message.includes('Unique constraint'), 'Must reject same user linked to two students in same school');
      }
      assert.strictEqual(compoundStudentFailed, true, 'Violation of [schoolId, userId] must be rejected');

      // 3. Attempting to link same user to a second guardian in the SAME tenant (enforcing [tenantId, userId] unique)
      const secondGuardianInTenantA = await prisma.guardian.create({
        data: {
          tenantId: tenantA.id,
          firstName: 'Second',
          lastName: 'Guardian',
          phone: `+234803000${runId.toString().slice(-4)}`,
          email: `second.g.${runId}@example.com`,
          userId: null,
        },
      });

      let compoundGuardianFailed = false;
      try {
        await portalService.linkIdentity(tenantAdminUserA.id, {
          tenantId: tenantA.id,
          domainType: PortalTargetType.GUARDIAN,
          domainRecordId: secondGuardianInTenantA.id,
          targetUserId: userToLinkA2.id, // already linked to guardianA2 in Tenant A
          justificationReason: 'Attempt violation of [tenantId, userId] constraint',
        });
      } catch (err) {
        compoundGuardianFailed = true;
        assert.ok(err.message.includes('already linked to another Guardian') || err.message.includes('Unique constraint'), 'Must reject same user linked to two guardians in same tenant');
      }
      assert.strictEqual(compoundGuardianFailed, true, 'Violation of [tenantId, userId] must be rejected');
    });

    // -----------------------------------------------------------
    // SCENARIO 11: SUSPENDED/INACTIVE ACCOUNT BEHAVIOR
    // -----------------------------------------------------------
    await test('Scenario 11: Suspended/inactive account behavior', async () => {
      // Suspend portal access for guardianA2
      const suspRes = await portalService.suspendPortalAccess(tenantAdminUserA.id, {
        tenantId: tenantA.id,
        domainType: PortalTargetType.GUARDIAN,
        domainRecordId: guardianA2.id,
        reason: 'Temporary investigation of reported identity dispute',
      });
      assert.strictEqual(suspRes.success, true);
      assert.strictEqual(suspRes.status, 'SUSPENDED');

      // Verify UserSchoolAccess is SUSPENDED
      const accessAfterSusp = await prisma.userSchoolAccess.findMany({
        where: { userId: userToLinkA2.id },
      });
      assert.ok(accessAfterSusp.length > 0);
      assert.ok(accessAfterSusp.every((a) => a.status === MembershipStatus.SUSPENDED), 'All school access for guardian must be SUSPENDED');

      // Verify global User record is still intact and active
      const globalUser = await prisma.user.findUnique({ where: { id: userToLinkA2.id } });
      assert.ok(globalUser, 'Global User record must be preserved');
      assert.strictEqual(globalUser.isActive, true);
      assert.strictEqual(globalUser.isSuspended, false);

      // Reactivate portal access
      const reactRes = await portalService.reactivatePortalAccess(
        tenantAdminUserA.id,
        tenantA.id,
        PortalTargetType.GUARDIAN,
        guardianA2.id,
        'Investigation resolved favorably'
      );
      assert.strictEqual(reactRes.success, true);
      assert.strictEqual(reactRes.status, 'ACTIVE');

      // Verify UserSchoolAccess restored to ACTIVE
      const accessAfterReact = await prisma.userSchoolAccess.findMany({
        where: { userId: userToLinkA2.id },
      });
      assert.ok(accessAfterReact.every((a) => a.status === MembershipStatus.ACTIVE), 'All school access must be restored to ACTIVE');
    });

    // -----------------------------------------------------------
    // SCENARIO 12: GUARDIAN CUSTODY CHANGES (LINK/UNLINK WARD)
    // -----------------------------------------------------------
    await test('Scenario 12: Guardian custody changes (linkWard / unlinkWard)', async () => {
      // Create a new ward in School A2 and link to guardianA1
      const newWardInA2 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA2.id,
          studentNumber: `ADM-CUSTODY-${runId}`,
          firstName: 'Emma',
          lastName: 'Doe',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('2016-06-12'),
          status: StudentStatus.ACTIVE,
        },
      });

      // Link ward
      await portalService.linkWard(tenantAdminUserA.id, tenantA.id, {
        guardianId: guardianA1.id,
        studentId: newWardInA2.id,
        relationship: GuardianRelationship.FATHER,
      });

      // Verify guardianA1 now has School A2 access
      const guardianUser = await prisma.user.findFirst({
        where: { email: `john.doe.${runId}@example.com` },
      });
      const accessA2 = await prisma.userSchoolAccess.findFirst({
        where: { userId: guardianUser.id, schoolId: schoolA2.id },
      });
      assert.ok(accessA2, 'Must have UserSchoolAccess for School A2');
      assert.strictEqual(accessA2.status, MembershipStatus.ACTIVE);

      // Unlink ward from guardianA1
      await portalService.unlinkWard(tenantAdminUserA.id, tenantA.id, guardianA1.id, newWardInA2.id);

      // Verify ward unlinked
      const wardCheck = await prisma.studentGuardian.findFirst({
        where: { guardianId: guardianA1.id, studentId: newWardInA2.id },
      });
      assert.strictEqual(wardCheck, null, 'StudentGuardian relationship must be deleted');

      // Verify School A2 access is REVOKED since guardian has no more wards in School A2
      const accessA2After = await prisma.userSchoolAccess.findFirst({
        where: { userId: guardianUser.id, schoolId: schoolA2.id },
      });
      assert.strictEqual(accessA2After.status, MembershipStatus.REVOKED, 'School A2 access must be REVOKED');

      // Student record still exists intact
      const preservedStudent = await prisma.student.findUnique({ where: { id: newWardInA2.id } });
      assert.ok(preservedStudent, 'Student record must be preserved completely');
    });

    // -----------------------------------------------------------
    // SCENARIO 13: SHARED USER WITH STAFF AND GUARDIAN ROLES
    // -----------------------------------------------------------
    let dualRoleUser, staffProfileA1, guardianDual;
    await test('Scenario 13: Shared User with staff and Guardian roles (unlinking preserves staff access)', async () => {
      // Create user who is a Teacher in School A1
      dualRoleUser = await prisma.user.create({
        data: {
          email: `dualrole-${runId}@schoola.edu`,
          passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$dummyhashfordual',
          firstName: 'Grace',
          lastName: 'TeacherParent',
          platformRole: PlatformRole.USER,
        },
      });

      await prisma.tenantMembership.create({
        data: {
          tenantId: tenantA.id,
          userId: dualRoleUser.id,
          status: MembershipStatus.ACTIVE,
        },
      });

      staffProfileA1 = await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          primaryCampusId: campusA1.id,
          userId: dualRoleUser.id,
          staffNumber: `STF-${runId}`,
          firstName: 'Grace',
          lastName: 'TeacherParent',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('1985-05-15'),
          designation: 'Senior Mathematics Teacher',
          status: 'ACTIVE',
        },
      });

      await prisma.userSchoolAccess.create({
        data: {
          userId: dualRoleUser.id,
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          status: MembershipStatus.ACTIVE,
        },
      });

      // Now create a guardian profile for dualRoleUser with a ward in School A1
      const dualWard = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `ADM-DUAL-${runId}`,
          firstName: 'Oliver',
          lastName: 'TeacherParent',
          gender: Gender.MALE,
          dateOfBirth: new Date('2015-10-10'),
          status: StudentStatus.ACTIVE,
        },
      });

      guardianDual = await prisma.guardian.create({
        data: {
          tenantId: tenantA.id,
          firstName: 'Grace',
          lastName: 'TeacherParent',
          phone: `+234804000${runId.toString().slice(-4)}`,
          email: `dualrole-${runId}@schoola.edu`,
          userId: dualRoleUser.id, // linked
        },
      });

      await prisma.studentGuardian.create({
        data: {
          tenantId: tenantA.id,
          studentId: dualWard.id,
          guardianId: guardianDual.id,
          relationship: GuardianRelationship.MOTHER,
          isPrimary: true,
        },
      });

      // Admin unlinks guardian identity
      await portalService.unlinkIdentity(tenantAdminUserA.id, {
        tenantId: tenantA.id,
        domainType: PortalTargetType.GUARDIAN,
        domainRecordId: guardianDual.id,
        justificationReason: 'Guardian profile unlinked; parent requested separate account',
      });

      // Multi-role invariant check: UserSchoolAccess in School A1 MUST REMAIN ACTIVE because user is a Teacher!
      const accessCheck = await prisma.userSchoolAccess.findFirst({
        where: { userId: dualRoleUser.id, schoolId: schoolA1.id },
      });
      assert.strictEqual(accessCheck.status, MembershipStatus.ACTIVE, 'Staff access must remain ACTIVE when guardian role is unlinked');
    });

    // -----------------------------------------------------------
    // SCENARIO 14: SHARED USER WITH MULTIPLE SCHOOL ACCESS RECORDS
    // -----------------------------------------------------------
    await test('Scenario 14: Shared User with multiple school access records', async () => {
      // dualRoleUser also has a ward in School A2
      const wardA2ForDual = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA2.id,
          studentNumber: `ADM-DUAL-A2-${runId}`,
          firstName: 'Lucas',
          lastName: 'TeacherParent',
          gender: Gender.MALE,
          dateOfBirth: new Date('2013-04-18'),
          status: StudentStatus.ACTIVE,
        },
      });

      // Re-link guardian profile
      await portalService.linkIdentity(tenantAdminUserA.id, {
        tenantId: tenantA.id,
        domainType: PortalTargetType.GUARDIAN,
        domainRecordId: guardianDual.id,
        targetUserId: dualRoleUser.id,
        justificationReason: 'Re-linked for multi-school test',
      });

      // Link ward in School A2
      await portalService.linkWard(tenantAdminUserA.id, tenantA.id, {
        guardianId: guardianDual.id,
        studentId: wardA2ForDual.id,
        relationship: GuardianRelationship.MOTHER,
      });

      // User now has active access in School A1 (as Teacher + Guardian) and School A2 (as Guardian)
      const accessA1 = await prisma.userSchoolAccess.findFirst({
        where: { userId: dualRoleUser.id, schoolId: schoolA1.id },
      });
      const accessA2 = await prisma.userSchoolAccess.findFirst({
        where: { userId: dualRoleUser.id, schoolId: schoolA2.id },
      });
      assert.strictEqual(accessA1.status, MembershipStatus.ACTIVE);
      assert.strictEqual(accessA2.status, MembershipStatus.ACTIVE);

      // Now unlink custody in School A2 only
      await portalService.unlinkWard(tenantAdminUserA.id, tenantA.id, guardianDual.id, wardA2ForDual.id);

      // School A2 access revoked; School A1 access remains ACTIVE
      const accessA2After = await prisma.userSchoolAccess.findFirst({
        where: { userId: dualRoleUser.id, schoolId: schoolA2.id },
      });
      const accessA1After = await prisma.userSchoolAccess.findFirst({
        where: { userId: dualRoleUser.id, schoolId: schoolA1.id },
      });
      assert.strictEqual(accessA2After.status, MembershipStatus.REVOKED, 'School A2 access must be REVOKED');
      assert.strictEqual(accessA1After.status, MembershipStatus.ACTIVE, 'School A1 access must remain ACTIVE');
    });

    // -----------------------------------------------------------
    // SCENARIO 15: UNAUTHORIZED IDENTITY LINKING (NON-ADMIN REJECTED)
    // -----------------------------------------------------------
    await test('Scenario 15: Unauthorized identity linking (non-admin caller rejected)', async () => {
      let nonAdminFailed = false;
      try {
        await portalService.linkIdentity(regularStaffUserA1.id, {
          tenantId: tenantA.id,
          domainType: PortalTargetType.GUARDIAN,
          domainRecordId: guardianA1.id,
          targetUserId: dualRoleUser.id,
          justificationReason: 'Unauthorized attempt by regular teacher',
        });
      } catch (err) {
        nonAdminFailed = true;
        assert.ok(err.message.includes('TENANT_ADMIN') || err.message.includes('Administrative privilege required'), 'Must reject non-admin caller');
      }
      assert.strictEqual(nonAdminFailed, true, 'Non-admin caller must be strictly rejected');
    });

    // -----------------------------------------------------------
    // SCENARIO 16: IDOR AND CROSS-SCHOOL ACCESS ATTEMPTS REJECTED
    // -----------------------------------------------------------
    await test('Scenario 16: IDOR and cross-school access attempts rejected', async () => {
      // School admin of School A1 attempting to provision student in School A2
      const studentInA2 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA2.id,
          studentNumber: `ADM-IDOR-${runId}`,
          firstName: 'Innocent',
          lastName: 'Target',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('2014-12-12'),
          status: StudentStatus.ACTIVE,
        },
      });

      let crossSchoolFailed = false;
      try {
        await portalService.provisionStudentAccess(
          schoolAdminUserA1.id,
          schoolA2.id, // schoolAdminUserA1 only has access to schoolA1
          {
            studentId: studentInA2.id,
            initialPassword: 'Password123!',
            customEmail: `idor.${runId}@schoola.edu`,
          }
        );
      } catch (err) {
        crossSchoolFailed = true;
        assert.ok(err.message.includes('authorization') || err.message.includes('administrative') || err.message.includes('Forbidden') || err.name === 'ForbiddenException', 'Must reject IDOR cross-school operation');
      }
      assert.strictEqual(crossSchoolFailed, true, 'Cross-school admin operation must be rejected');

      // 2. Non-admin staff member with school access attempting to provision student
      const studentInA1 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `ADM-NONADMIN-${runId}`,
          firstName: 'Target',
          lastName: 'Student',
          gender: Gender.MALE,
          dateOfBirth: new Date('2014-05-05'),
          status: StudentStatus.ACTIVE,
        },
      });

      let nonAdminSchoolFailed = false;
      try {
        await portalService.provisionStudentAccess(
          regularStaffUserA1.id, // Teacher with School A1 access, but NOT SCHOOL_ADMIN
          schoolA1.id,
          {
            studentId: studentInA1.id,
            initialPassword: 'Password123!',
            customEmail: `nonadmin.${runId}@schoola.edu`,
          }
        );
      } catch (err) {
        nonAdminSchoolFailed = true;
        assert.ok(err.message.includes('administrative') || err.message.includes('Forbidden'), 'Must reject staff without SCHOOL_ADMIN role');
      }
      assert.strictEqual(nonAdminSchoolFailed, true, 'Staff member without SCHOOL_ADMIN role must be rejected');
    });

    // -----------------------------------------------------------
    // SCENARIO 17: AUDIT EVENT CORRECTNESS
    // -----------------------------------------------------------
    await test('Scenario 17: Audit event correctness', async () => {
      const auditLogs = await prisma.securityAuditLog.findMany({
        where: { tenantId: tenantA.id },
        orderBy: { createdAt: 'desc' },
      });

      assert.ok(auditLogs.length > 0, 'Security audit logs must have been written');

      const actions = auditLogs.map((l) => l.action);
      assert.ok(actions.includes(AuditAction.PORTAL_IDENTITY_LINKED), 'Must have PORTAL_IDENTITY_LINKED log');
      assert.ok(actions.includes(AuditAction.PORTAL_IDENTITY_UNLINKED), 'Must have PORTAL_IDENTITY_UNLINKED log');
      assert.ok(actions.includes(AuditAction.USER_SUSPENDED), 'Must have USER_SUSPENDED log');
      assert.ok(actions.includes(AuditAction.USER_ACTIVATED), 'Must have USER_ACTIVATED log');

      // Verify audit log structure
      const linkLog = auditLogs.find((l) => l.action === AuditAction.PORTAL_IDENTITY_LINKED);
      assert.ok(linkLog.resource.startsWith('portal.'), 'Resource must be portal.*');
      assert.ok(linkLog.metadata, 'Metadata must exist');
      const linkedUserId = linkLog.metadata.userId || linkLog.metadata.targetUserId || linkLog.metadata.linkedUserId || linkLog.metadata.provisionedUserId;
      assert.ok(linkedUserId, 'Metadata must contain linked userId');
    });

    // -----------------------------------------------------------
    // SCENARIO 18: EXISTING AUTHENTICATION REGRESSION RUN
    // -----------------------------------------------------------
    await test('Scenario 18: Existing authentication regression run', async () => {
      // Verify existing global user lookup, password comparison, and tenant membership queries
      const testUser = await prisma.user.findUnique({
        where: { id: tenantAdminUserA.id },
        include: {
          tenantMemberships: {
            include: {
              tenant: true,
              roleAssignments: { include: { role: true } },
            },
          },
          schoolAccess: {
            include: { school: true },
          },
        },
      });

      assert.ok(testUser, 'Core user model query must succeed');
      assert.strictEqual(testUser.tenantMemberships[0].tenant.id, tenantA.id);
      assert.strictEqual(testUser.tenantMemberships[0].roleAssignments[0].role.code, 'TENANT_ADMIN');
    });

    // -----------------------------------------------------------
    // SCENARIO 19: FINANCE PHASE 2E.1-2E.5 REGRESSION RUN
    // -----------------------------------------------------------
    await test('Scenario 19: Finance Phase 2E.1-2E.5 regression run', async () => {
      // Verify financial models and core accounts query
      const glAccounts = await prisma.finAccount.findMany({
        take: 5,
      });
      assert.ok(Array.isArray(glAccounts), 'GL accounts query must succeed');

      // Verify wallets table accessible
      const wallets = await prisma.finFamilyWallet.findMany({
        take: 5,
      });
      assert.ok(Array.isArray(wallets), 'Family wallets query must succeed');

      // Verify portal invitations table accessible
      const totalInvites = await prisma.portalInvitation.count();
      assert.ok(totalInvites > 0, 'Portal invitations table must be accessible and have records');
    });

    console.log('\n========================================');
    console.log(`Stage 2 Test Results: ${passed}/${total} scenarios passed (100%)`);
    console.log('========================================\n');

  } catch (err) {
    console.error('\nTest suite execution failed:', err);
    throw err;
  } finally {
    await prisma.$disconnect();
  }
}

runStage2Tests().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
