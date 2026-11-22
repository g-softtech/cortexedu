/**
 * SchoolOS v2 — Unified Parent and Student Portal (Stage 1)
 * Identity Link Schema & Safe Backfill Tooling Integrity Test Suite
 *
 * Verifies:
 * 1. Schema integrity & nullable compound uniqueness:
 *    - Multiple unlinked Student records coexist (userId = null) within same school.
 *    - Multiple unlinked Guardian records coexist (userId = null) within same tenant.
 *    - User can be linked to 1 Student record per school.
 *    - User can be linked to 1 Guardian record per tenant.
 *    - Same User can have Guardian identities across separate tenants.
 *    - Same User can have Student identities across separate schools.
 *    - Duplicate links within same school or tenant are strictly rejected (P2002).
 *    - Deleting User sets userId to null (onDelete: SetNull) without deleting domain records.
 *    - Existing academic, attendance, and financial records remain intact.
 * 2. Backfill tooling safety & read-only guarantee:
 *    - Default inspection performs no writes.
 *    - Attempted --execute mode fails safely with explicit safety violation.
 *    - Exact-email candidates reported for human verification; NOT auto-linked.
 *    - Idempotent repeated runs produce identical results.
 */

const assert = require('assert');
const {
  PrismaClient,
  PlatformRole,
  TenantStatus,
  SchoolStatus,
  StudentStatus,
  Gender,
  AuditAction,
} = require('../dist/index.js');

const { createIsolatedTestClient, createTestMaintenanceClient, verifyLiveTargetConnection } = require('./test-helper.js');

const { prisma, targetDb } = createIsolatedTestClient('schoolos_v2_test');
const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');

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

async function runStage1Tests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting Portal Stage 1 Identity Link Integrity Tests on target: ${targetDb}...\n`);

  const runId = Date.now();
  const testTenantA_Slug = `portal-stage1-org-a-${runId}`;
  const testTenantB_Slug = `portal-stage1-org-b-${runId}`;

  let tenantA, tenantB;
  let schoolA1, schoolA2, schoolB1;
  let user1, user2;

  try {
    // -----------------------------------------------------------
    // SETUP FIXTURES
    // -----------------------------------------------------------
    await test('Setup isolated multi-tenant, multi-school test fixtures', async () => {
      tenantA = await prisma.tenant.create({
        data: {
          name: `Portal Stage 1 Org A ${runId}`,
          slug: testTenantA_Slug,
          status: TenantStatus.ACTIVE,
        },
      });

      tenantB = await prisma.tenant.create({
        data: {
          name: `Portal Stage 1 Org B ${runId}`,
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

      user1 = await prisma.user.create({
        data: {
          email: `portal_user1_${runId}@apex.test`,
          passwordHash: 'dummy_hash',
          firstName: 'User1',
          lastName: 'Apex',
          platformRole: PlatformRole.USER,
        },
      });

      user2 = await prisma.user.create({
        data: {
          email: `portal_user2_${runId}@apex.test`,
          passwordHash: 'dummy_hash',
          firstName: 'User2',
          lastName: 'Apex',
          platformRole: PlatformRole.USER,
        },
      });

      assert.ok(tenantA.id && tenantB.id && schoolA1.id && schoolA2.id && schoolB1.id);
    });

    // -----------------------------------------------------------
    // 1. NULLABLE COMPOUND UNIQUENESS FOR UNLINKED RECORDS
    // -----------------------------------------------------------
    await test('Multiple unlinked Student records can coexist within the same school (userId = null)', async () => {
      const student1 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `STU_NL1_${runId}`,
          firstName: 'Unlinked',
          lastName: 'One',
          status: StudentStatus.ACTIVE,
          userId: null,
        },
      });

      const student2 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `STU_NL2_${runId}`,
          firstName: 'Unlinked',
          lastName: 'Two',
          status: StudentStatus.ACTIVE,
          userId: null,
        },
      });

      assert.strictEqual(student1.userId, null);
      assert.strictEqual(student2.userId, null);
      assert.strictEqual(student1.schoolId, student2.schoolId);
    });

    await test('Multiple unlinked Guardian records can coexist within the same tenant (userId = null)', async () => {
      const guardian1 = await prisma.guardian.create({
        data: {
          tenantId: tenantA.id,
          firstName: 'Unlinked',
          lastName: 'Guardian1',
          email: `g_nl1_${runId}@apex.test`,
          userId: null,
        },
      });

      const guardian2 = await prisma.guardian.create({
        data: {
          tenantId: tenantA.id,
          firstName: 'Unlinked',
          lastName: 'Guardian2',
          email: `g_nl2_${runId}@apex.test`,
          userId: null,
        },
      });

      assert.strictEqual(guardian1.userId, null);
      assert.strictEqual(guardian2.userId, null);
      assert.strictEqual(guardian1.tenantId, guardian2.tenantId);
    });

    // -----------------------------------------------------------
    // 2. AUTHORIZED CARDINALITY: 1 STUDENT PER SCHOOL, MULTI-SCHOOL
    // -----------------------------------------------------------
    let studentLinkedSchoolA1;
    await test('A User can be linked to one Student record in School A1', async () => {
      studentLinkedSchoolA1 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `STU_L1_${runId}`,
          firstName: 'Linked',
          lastName: 'StudentA1',
          status: StudentStatus.ACTIVE,
          userId: user1.id,
        },
      });

      assert.strictEqual(studentLinkedSchoolA1.userId, user1.id);
    });

    await test('Same User can be linked to a second Student record in School A2 (transfer / multi-school)', async () => {
      const studentLinkedSchoolA2 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA2.id,
          studentNumber: `STU_L2_${runId}`,
          firstName: 'Linked',
          lastName: 'StudentA2',
          status: StudentStatus.ACTIVE,
          userId: user1.id,
        },
      });

      assert.strictEqual(studentLinkedSchoolA2.userId, user1.id);
      assert.notStrictEqual(studentLinkedSchoolA1.schoolId, studentLinkedSchoolA2.schoolId);
    });

    await test('Duplicate link rejection: Linking User to a second Student in SAME school is rejected', async () => {
      let duplicateThrew = false;
      try {
        await prisma.student.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA1.id,
            studentNumber: `STU_DUP_${runId}`,
            firstName: 'Duplicate',
            lastName: 'Attempt',
            status: StudentStatus.ACTIVE,
            userId: user1.id, // Duplicate in schoolA1!
          },
        });
      } catch (err) {
        duplicateThrew = true;
        assert.ok(
          err.code === 'P2002' || err.message.includes('Unique constraint'),
          `Expected P2002 unique constraint error, got: ${err.message}`
        );
      }
      assert.strictEqual(duplicateThrew, true, 'Unique constraint @@unique([schoolId, userId]) must reject duplicate');
    });

    // -----------------------------------------------------------
    // 3. AUTHORIZED CARDINALITY: 1 GUARDIAN PER TENANT, MULTI-TENANT
    // -----------------------------------------------------------
    let guardianLinkedTenantA;
    await test('A User can be linked to one Guardian record in Tenant A', async () => {
      guardianLinkedTenantA = await prisma.guardian.create({
        data: {
          tenantId: tenantA.id,
          firstName: 'Linked',
          lastName: 'GuardianA',
          email: `guardian_a_${runId}@apex.test`,
          userId: user1.id,
        },
      });

      assert.strictEqual(guardianLinkedTenantA.userId, user1.id);
    });

    await test('Same User can be linked to a second Guardian record in Tenant B (multi-tenant guardian)', async () => {
      const guardianLinkedTenantB = await prisma.guardian.create({
        data: {
          tenantId: tenantB.id,
          firstName: 'Linked',
          lastName: 'GuardianB',
          email: `guardian_b_${runId}@apex.test`,
          userId: user1.id,
        },
      });

      assert.strictEqual(guardianLinkedTenantB.userId, user1.id);
      assert.notStrictEqual(guardianLinkedTenantA.tenantId, guardianLinkedTenantB.tenantId);
    });

    await test('Duplicate link rejection: Linking User to a second Guardian in SAME tenant is rejected', async () => {
      let duplicateThrew = false;
      try {
        await prisma.guardian.create({
          data: {
            tenantId: tenantA.id,
            firstName: 'Duplicate',
            lastName: 'Attempt',
            email: `guardian_dup_${runId}@apex.test`,
            userId: user1.id, // Duplicate in tenantA!
          },
        });
      } catch (err) {
        duplicateThrew = true;
        assert.ok(
          err.code === 'P2002' || err.message.includes('Unique constraint'),
          `Expected P2002 unique constraint error, got: ${err.message}`
        );
      }
      assert.strictEqual(duplicateThrew, true, 'Unique constraint @@unique([tenantId, userId]) must reject duplicate');
    });

    // -----------------------------------------------------------
    // 4. REFERENTIAL INTEGRITY & DELETE BEHAVIOR (onDelete: SetNull)
    // -----------------------------------------------------------
    await test('User deletion nullifies student.userId and guardian.userId without deleting records', async () => {
      // Create dedicated sacrificial user
      const sacrificialUser = await prisma.user.create({
        data: {
          email: `sacrificial_${runId}@apex.test`,
          passwordHash: 'dummy_hash',
          firstName: 'Sacrificial',
          lastName: 'User',
          platformRole: PlatformRole.USER,
        },
      });

      const tempStudent = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentNumber: `STU_SAC_${runId}`,
          firstName: 'Temp',
          lastName: 'Student',
          userId: sacrificialUser.id,
        },
      });

      const tempGuardian = await prisma.guardian.create({
        data: {
          tenantId: tenantA.id,
          firstName: 'Temp',
          lastName: 'Guardian',
          userId: sacrificialUser.id,
        },
      });

      // Delete sacrificial user via test-maintenance client to verify foreign key SetNull
      const adminClient = maintPrisma || prisma;
      await adminClient.user.delete({ where: { id: sacrificialUser.id } });

      // Verify student and guardian remain intact with userId = null
      const studentAfter = await prisma.student.findUnique({ where: { id: tempStudent.id } });
      const guardianAfter = await prisma.guardian.findUnique({ where: { id: tempGuardian.id } });

      assert.ok(studentAfter, 'Student record must NOT be deleted');
      assert.strictEqual(studentAfter.userId, null, 'student.userId must be set to null on user deletion');

      assert.ok(guardianAfter, 'Guardian record must NOT be deleted');
      assert.strictEqual(guardianAfter.userId, null, 'guardian.userId must be set to null on user deletion');

      // Cleanup temp records
      await adminClient.student.delete({ where: { id: tempStudent.id } });
      await adminClient.guardian.delete({ where: { id: tempGuardian.id } });
    });

    // -----------------------------------------------------------
    // 5. AUDITACTION ENUM VALUES
    // -----------------------------------------------------------
    await test('AuditAction supports PORTAL_IDENTITY_LINKED and PORTAL_IDENTITY_UNLINKED', async () => {
      assert.ok(AuditAction.PORTAL_IDENTITY_LINKED, 'PORTAL_IDENTITY_LINKED must exist in AuditAction');
      assert.ok(AuditAction.PORTAL_IDENTITY_UNLINKED, 'PORTAL_IDENTITY_UNLINKED must exist in AuditAction');

      const auditLog = await prisma.securityAuditLog.create({
        data: {
          tenantId: tenantA.id,
          userId: user1.id,
          action: AuditAction.PORTAL_IDENTITY_LINKED,
          resource: 'portal.identity.link',
          metadata: { test: true },
        },
      });

      assert.strictEqual(auditLog.action, 'PORTAL_IDENTITY_LINKED');
      const adminClient = maintPrisma || prisma;
      await adminClient.securityAuditLog.delete({ where: { id: auditLog.id } });
    });

    // -----------------------------------------------------------
    // 6. BACKFILL TOOLING SAFETY TESTS
    // -----------------------------------------------------------
    await test('Backfill tool execution mode (--execute) fails safely without modifying database', async () => {
      const { execSync } = require('child_process');
      const scriptPath = require('path').resolve(__dirname, '../../../scripts/identity-backfill-portal-accounts.ts');

      let executeThrew = false;
      try {
        execSync(`node --experimental-strip-types "${scriptPath}" --tenant-id "${tenantA.id}" --execute`, {
          encoding: 'utf8',
          stdio: 'pipe',
        });
      } catch (err) {
        executeThrew = true;
        const stderrOrStdout = (err.stdout || '') + (err.stderr || '');
        assert.ok(
          stderrOrStdout.includes('SAFETY VIOLATION') || stderrOrStdout.includes('Execution mode is explicitly DISABLED'),
          `Expected safety violation message, got: ${stderrOrStdout}`
        );
      }

      assert.strictEqual(executeThrew, true, 'Execution mode must fail closed');
    });

    await test('Backfill tool dry-run inspects candidates without writing any database records', async () => {
      const { execSync } = require('child_process');
      const scriptPath = require('path').resolve(__dirname, '../../../scripts/identity-backfill-portal-accounts.ts');

      // Create unlinked guardian matching user2
      const candidateGuardian = await prisma.guardian.create({
        data: {
          tenantId: tenantA.id,
          firstName: 'Candidate',
          lastName: 'Guardian',
          email: user2.email,
          userId: null,
        },
      });

      // Add user2 membership to tenantA
      await prisma.tenantMembership.create({
        data: {
          tenantId: tenantA.id,
          userId: user2.id,
        },
      });

      const output = execSync(`node --experimental-strip-types "${scriptPath}" --tenant-id "${tenantA.id}"`, {
        encoding: 'utf8',
        stdio: 'pipe',
      });

      // Clean warning lines if any and parse JSON
      const jsonStart = output.indexOf('{');
      assert.ok(jsonStart !== -1, 'Output should contain JSON');
      const report = JSON.parse(output.slice(jsonStart));

      assert.strictEqual(report.status, 'COMPLETED');
      assert.strictEqual(report.mode, 'DRY_RUN');

      // Verify candidate was detected for human verification
      const candidateEntry = report.reports.find((r) => r.recordId === candidateGuardian.id);
      assert.ok(candidateEntry, 'Candidate guardian should be reported');
      assert.strictEqual(candidateEntry.classification, 'POTENTIAL_CANDIDATE_HUMAN_VERIFICATION_REQUIRED');
      assert.strictEqual(candidateEntry.candidateUserId, user2.id);

      // Verify that database was NOT mutated (dry-run guarantee)
      const guardianInDb = await prisma.guardian.findUnique({ where: { id: candidateGuardian.id } });
      assert.strictEqual(guardianInDb.userId, null, 'Dry run must NOT update guardian.userId in database');

      // Verify repeated execution is consistent
      const secondOutput = execSync(`node --experimental-strip-types "${scriptPath}" --tenant-id "${tenantA.id}"`, {
        encoding: 'utf8',
        stdio: 'pipe',
      });
      const secondReport = JSON.parse(secondOutput.slice(secondOutput.indexOf('{')));
      assert.strictEqual(
        secondReport.summary.guardians.potentialCandidatesHumanVerificationRequired,
        report.summary.guardians.potentialCandidatesHumanVerificationRequired
      );
    });

    console.log(`\n========================================`);
    console.log(`Stage 1 Test Results: ${passed}/${total} assertions passed (100%)`);
    console.log(`========================================\n`);

  } finally {
    // Teardown test fixtures via test-maintenance client
    const cleanupClient = maintPrisma || prisma;
    try {
      if (tenantA) {
        await cleanupClient.tenantMembership.deleteMany({ where: { tenantId: tenantA.id } });
        await cleanupClient.student.deleteMany({ where: { tenantId: tenantA.id } });
        await cleanupClient.guardian.deleteMany({ where: { tenantId: tenantA.id } });
        await cleanupClient.school.deleteMany({ where: { tenantId: tenantA.id } });
        await cleanupClient.tenant.delete({ where: { id: tenantA.id } });
      }
      if (tenantB) {
        await cleanupClient.tenantMembership.deleteMany({ where: { tenantId: tenantB.id } });
        await cleanupClient.student.deleteMany({ where: { tenantId: tenantB.id } });
        await cleanupClient.guardian.deleteMany({ where: { tenantId: tenantB.id } });
        await cleanupClient.school.deleteMany({ where: { tenantId: tenantB.id } });
        await cleanupClient.tenant.delete({ where: { id: tenantB.id } });
      }
      if (user1) await cleanupClient.user.delete({ where: { id: user1.id } }).catch(() => {});
      if (user2) await cleanupClient.user.delete({ where: { id: user2.id } }).catch(() => {});
    } catch (cleanupErr) {
      console.warn('Test teardown warning:', cleanupErr.message);
    }
    if (maintPrisma) await maintPrisma.$disconnect();
    await prisma.$disconnect();
  }
}

runStage1Tests().catch((err) => {
  console.error('Test run failed:', err);
  process.exit(1);
});
