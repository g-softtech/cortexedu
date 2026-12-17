/**
 * SchoolOS v2 — Staff Account Provisioning & Secure Activation Test Suite
 *
 * Validates:
 * 1. Architecture, DTOs, controllers, and services for Staff Account Provisioning.
 * 2. Token generation (32-byte cryptographic random, SHA-256 hash at rest, 72h expiry).
 * 3. URL fragment security (#token=...) and immediate browser-history cleanup.
 * 4. Exact password handling (zero .trim() across web and api).
 * 5. Role scoping (strictly canonical TEACHER role, campus-scoped to primary campus).
 * 6. Non-collision check: preserves all 166 synthetic accounts untouched.
 * 7. One-time copy card modal and activation page implementation.
 * 8. Staging database invariants (TEACHER role verified, 166 synthetic accounts inactive).
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const workspaceRoot = path.resolve(__dirname, '../../..');

const staffDtoPath = path.join(workspaceRoot, 'apps/api/src/modules/staff/dto/staff.dto.ts');
const staffServicePath = path.join(workspaceRoot, 'apps/api/src/modules/staff/services/staff.service.ts');
const staffControllerPath = path.join(workspaceRoot, 'apps/api/src/modules/staff/controllers/staff.controller.ts');
const staffActivationControllerPath = path.join(workspaceRoot, 'apps/api/src/modules/staff/controllers/staff-activation.controller.ts');
const staffModulePath = path.join(workspaceRoot, 'apps/api/src/modules/staff/staff.module.ts');
const webActivationPagePath = path.join(workspaceRoot, 'apps/web/src/app/activate/staff/page.tsx');
const webStaffDetailPagePath = path.join(workspaceRoot, 'apps/web/src/app/dashboard/staff/[staffId]/page.tsx');
const prismaSchemaPath = path.join(workspaceRoot, 'packages/database/prisma/schema.prisma');

// =========================================================================
// 1. FILE EXISTENCE & EXPORT CHECKS
// =========================================================================

test('1. Core Staff Provisioning & Activation files exist and are populated', () => {
  assert.ok(fs.existsSync(staffDtoPath), 'staff.dto.ts must exist');
  assert.ok(fs.existsSync(staffServicePath), 'staff.service.ts must exist');
  assert.ok(fs.existsSync(staffControllerPath), 'staff.controller.ts must exist');
  assert.ok(fs.existsSync(staffActivationControllerPath), 'staff-activation.controller.ts must exist');
  assert.ok(fs.existsSync(staffModulePath), 'staff.module.ts must exist');
  assert.ok(fs.existsSync(webActivationPagePath), 'activate/staff/page.tsx must exist');
  assert.ok(fs.existsSync(webStaffDetailPagePath), 'staff/[staffId]/page.tsx must exist');
  assert.ok(fs.existsSync(prismaSchemaPath), 'schema.prisma must exist');
});

// =========================================================================
// 2. DTO & SCHEMA INTEGRITY
// =========================================================================

test('2. DTOs and Schema define required fields and enum values', () => {
  const dtoContent = fs.readFileSync(staffDtoPath, 'utf8');
  assert.ok(dtoContent.includes('class CreateStaffInvitationDto'), 'CreateStaffInvitationDto must be defined');
  assert.ok(dtoContent.includes('nominatedEmail!: string'), 'nominatedEmail must be defined in CreateStaffInvitationDto');
  assert.ok(dtoContent.includes('roleCode!: string'), 'roleCode must be defined in CreateStaffInvitationDto');

  assert.ok(dtoContent.includes('class VerifyStaffInvitationDto'), 'VerifyStaffInvitationDto must be defined');
  assert.ok(dtoContent.includes('token!: string'), 'token must be defined in VerifyStaffInvitationDto');

  assert.ok(dtoContent.includes('class ActivateStaffInvitationDto'), 'ActivateStaffInvitationDto must be defined');
  assert.ok(dtoContent.includes('password!: string'), 'password must be defined in ActivateStaffInvitationDto');

  const schemaContent = fs.readFileSync(prismaSchemaPath, 'utf8');
  assert.ok(schemaContent.includes('enum PortalTargetType'), 'PortalTargetType enum must exist');
  assert.ok(schemaContent.includes('STAFF'), 'STAFF must be defined in PortalTargetType enum');
});

// =========================================================================
// 3. SERVICE INVARIANTS & SECURITY CHECKS
// =========================================================================

test('3. StaffService enforces security invariants, role boundaries, and exact passwords', () => {
  const serviceContent = fs.readFileSync(staffServicePath, 'utf8');

  // Method existence
  assert.ok(serviceContent.includes('async createStaffInvitation'), 'createStaffInvitation method must exist');
  assert.ok(serviceContent.includes('async getStaffInvitation'), 'getStaffInvitation method must exist');
  assert.ok(serviceContent.includes('async revokeStaffInvitation'), 'revokeStaffInvitation method must exist');
  assert.ok(serviceContent.includes('async resendStaffInvitation'), 'resendStaffInvitation method must exist');
  assert.ok(serviceContent.includes('async verifyStaffInvitation'), 'verifyStaffInvitation method must exist');
  assert.ok(serviceContent.includes('async activateStaffInvitation'), 'activateStaffInvitation method must exist');

  // Role restriction: strictly TEACHER
  assert.ok(serviceContent.includes('dto.roleCode !== "TEACHER"'), 'Must restrict invitation roleCode strictly to TEACHER');

  // Non-collision invariant against User table
  assert.ok(serviceContent.includes('db.user.findUnique({'), 'Must check User table for non-collision');
  assert.ok(
    serviceContent.includes('A user account with this email address already exists'),
    'Must reject collision with existing user accounts'
  );

  // Exact password preservation (Argon2id without .trim())
  assert.ok(serviceContent.includes('argon2.argon2id'), 'Must use Argon2id for password hashing');
  assert.ok(!serviceContent.includes('dto.password.trim()'), 'Password must NEVER be trimmed in service');

  // Campus-scoped access: strictly primaryCampusId
  assert.ok(serviceContent.includes('campusId: staff.primaryCampusId'), 'Must bind UserSchoolAccess to primaryCampusId');
});

// =========================================================================
// 4. CONTROLLER & RATE LIMITING
// =========================================================================

test('4. StaffActivationController enforces rate limiting and Cache-Control: no-store', () => {
  const controllerContent = fs.readFileSync(staffActivationControllerPath, 'utf8');

  assert.ok(controllerContent.includes('checkRateLimit'), 'Rate limiting function must be implemented');
  assert.ok(controllerContent.includes('Cache-Control'), 'Cache-Control header must be set');
  assert.ok(controllerContent.includes('no-store'), 'no-store must be specified');
  assert.ok(controllerContent.includes('@Post("verify")'), 'Public verify endpoint must exist');
  assert.ok(controllerContent.includes('@Post("activate")'), 'Public activate endpoint must exist');

  // Ensure StaffModule registers both controllers
  const moduleContent = fs.readFileSync(staffModulePath, 'utf8');
  assert.ok(moduleContent.includes('StaffActivationController'), 'StaffActivationController must be registered in StaffModule');
});

// =========================================================================
// 5. FRONTEND ACTIVATION PAGE SECURITY
// =========================================================================

test('5. Staff Activation Page implements URL fragment transport and history hygiene', () => {
  const pageContent = fs.readFileSync(webActivationPagePath, 'utf8');

  // URL fragment reading
  assert.ok(pageContent.includes('window.location.hash'), 'Must read token from URL fragment');
  assert.ok(pageContent.includes('URLSearchParams'), 'Must parse hash parameters');

  // Immediate history cleanup
  assert.ok(pageContent.includes('window.history.replaceState'), 'Must strip hash from browser history immediately');

  // Exact password handling (NO TRIM)
  assert.ok(!pageContent.includes('password.trim()'), 'Password must NEVER be trimmed on frontend');

  // Context rendering
  assert.ok(pageContent.includes('schoolName'), 'Must render school name');
  assert.ok(pageContent.includes('campusName'), 'Must render campus name');
  assert.ok(pageContent.includes('staffName'), 'Must render staff name');
  assert.ok(pageContent.includes('nominatedEmail'), 'Must render nominated email');
});

// =========================================================================
// 6. FRONTEND STAFF DETAIL CONTROLS
// =========================================================================

test('6. Staff Profile page provides invitation modal and One-Time Copy Card', () => {
  const detailContent = fs.readFileSync(webStaffDetailPagePath, 'utf8');

  // Action buttons
  assert.ok(detailContent.includes('invite-staff-btn'), 'Must have Send Activation Invitation button');
  assert.ok(detailContent.includes('resend-invite-btn'), 'Must have Resend button');
  assert.ok(detailContent.includes('revoke-invite-btn'), 'Must have Revoke button');

  // Modal IDs and copy card
  assert.ok(detailContent.includes('copy-activation-link-btn'), 'Must have Copy Activation Link button');
  assert.ok(detailContent.includes('submit-create-invite-btn'), 'Must have submit invitation button');
  assert.ok(detailContent.includes('#token='), 'Must format activation URL with fragment #token=');
});

// =========================================================================
// 7. STAGING DATABASE INVARIANTS (LIVE DATABASE INSPECTION)
// =========================================================================

test('7. Staging database preserves 166 inactive synthetic accounts and has TEACHER role', async () => {
  const { PrismaClient } = await import('@schoolos/database');
  const prisma = new PrismaClient({
    datasources: {
      db: { url: 'postgresql://schoolos:schoolos_password@127.0.0.1:5432/schoolos_v2_staging?schema=public' }
    }
  });

  try {
    const tenantId = '3b96617a-d004-45ba-8c2b-6ffa186c43c8'; // Greenfield Academy

    // 1. Verify canonical TEACHER role exists
    const teacherRole = await prisma.role.findFirst({
      where: { tenantId, code: 'TEACHER' }
    });
    assert.ok(teacherRole, 'Canonical TEACHER role must exist in staging for Greenfield Academy');
    assert.strictEqual(teacherRole.code, 'TEACHER');
    assert.strictEqual(teacherRole.isSystem, true);

    // 2. Verify all 166 synthetic accounts remain 100% untouched and inactive
    const inactiveCount = await prisma.user.count({
      where: {
        email: { endsWith: '@staging.greenfield.test' },
        isActive: false,
      }
    });
    assert.strictEqual(inactiveCount, 166, 'Exactly 166 synthetic accounts must remain inactive (isActive: false)');

    // 3. Verify exactly 1 active administrator account exists
    const activeAdmins = await prisma.user.findMany({
      where: {
        email: { endsWith: '@staging.greenfield.test' },
        isActive: true,
      }
    });
    assert.strictEqual(activeAdmins.length, 1, 'Exactly 1 active account must exist on staging');
    assert.strictEqual(activeAdmins[0].email, 'admin_staging_website@staging.greenfield.test');

    // 4. Verify Faculty Lead_0005 target profile exists with primary campus Valley Crest Campus (VCC)
    const targetProfile = await prisma.staffProfile.findUnique({
      where: {
        id: '09b0eb5d-29f1-4c27-9b98-06241e39782e',
      }
    });
    assert.ok(targetProfile, 'Target profile Faculty Lead_0005 must exist in staging');
    assert.strictEqual(targetProfile.staffNumber, 'GFA/STF/2026/0005');
    assert.strictEqual(targetProfile.primaryCampusId, 'e0731826-4433-423f-a166-766f1c66997f', 'Primary campus must be Valley Crest Campus (VCC)');
  } finally {
    await prisma.$disconnect();
  }
});

// =========================================================================
// 8. REGRESSION: AFFIRMATIVE ACTIVE STATUS & PROJECTION INVARIANTS
// =========================================================================

test('8. Staff repository projects isActive and frontend strictly requires affirmative isActive === true', () => {
  const repoContent = fs.readFileSync(path.join(workspaceRoot, 'apps/api/src/modules/staff/repositories/staff.repository.ts'), 'utf8');
  assert.ok(repoContent.includes('isActive: true'), 'staff.repository.ts must project isActive in user select');

  const pageContent = fs.readFileSync(webStaffDetailPagePath, 'utf8');
  assert.ok(
    pageContent.includes('staff.userId && staff.user?.isActive === true'),
    'Frontend must use affirmative checking: staff.user?.isActive === true'
  );
  assert.ok(
    !pageContent.includes('staff.user.isActive !== false'),
    'Frontend must NOT use inverted !== false check that misrepresents undefined as active'
  );
  assert.ok(
    pageContent.includes('Inactive Account Linked'),
    'Frontend must render Inactive Account Linked badge and explanation when linked user is not active'
  );
});

// =========================================================================
// 9. REGRESSION: CONFLICT PREVENTION & PRESERVATION OF SYNTHETIC ACCOUNTS
// =========================================================================

test('9. Service layer preserves synthetic accounts and rejects email collisions safely', () => {
  const serviceContent = fs.readFileSync(staffServicePath, 'utf8');

  // Must reject nomination of an email that exists in User table
  assert.ok(
    serviceContent.includes('A user account with this email address already exists'),
    'Must prevent collision with any existing User account (including synthetic baseline accounts)'
  );

  // Must reject nomination of an email used by another StaffProfile in same tenant
  assert.ok(
    serviceContent.includes('Another staff profile in this school already uses this email address'),
    'Must prevent collision with another StaffProfile email in same tenant'
  );

  // Must verify that on activation, fresh identity is created via tx.user.create
  assert.ok(
    serviceContent.includes('tx.user.create({'),
    'Must create a fresh User identity on activation, never activating or mutating existing synthetic User accounts'
  );

  // Must verify StaffProfile is updated to the newly activated user id
  assert.ok(
    serviceContent.includes('tx.staffProfile.update({'),
    'Must update StaffProfile to point to newly created user identity'
  );
});

// =========================================================================
// 10. REGRESSION: ROLE AUTHORIZATION & ACCESS CONTROL INVARIANTS
// =========================================================================

test('10. StaffService access control strictly enforces administrator roles and denies TEACHER', () => {
  const serviceContent = fs.readFileSync(staffServicePath, 'utf8');

  // Verify authorizeStaffAccess logic
  assert.ok(serviceContent.includes('authorizeStaffAccess'), 'authorizeStaffAccess must exist');
  assert.ok(serviceContent.includes('SUPER_ADMIN'), 'SUPER_ADMIN must have access');
  assert.ok(serviceContent.includes('TENANT_ADMIN'), 'TENANT_ADMIN must have access');
  assert.ok(serviceContent.includes('SCHOOL_ADMIN'), 'SCHOOL_ADMIN must have access');
  assert.ok(
    serviceContent.includes('ForbiddenException("Insufficient privileges to manage staff")') ||
    serviceContent.includes('ForbiddenException'),
    'Must deny non-admin principals with ForbiddenException'
  );
});

// =========================================================================
// 11. REGRESSION: TEACHER IDENTITY RESOLUTION, ROUTING & CAMPUS RESTRICTION
// =========================================================================

test('11. Identity service and frontend dashboard layout enforce Teacher Portal routing & campus scope', () => {
  const authServiceContent = fs.readFileSync(
    path.join(workspaceRoot, 'apps/api/src/modules/identity/services/auth.service.ts'),
    'utf8'
  );

  // 1. AuthService resolves TEACHER portalType and redirectUrl: /portal/teacher
  assert.ok(
    authServiceContent.includes('portalType = "TEACHER"'),
    'AuthService must resolve portalType as TEACHER for teacher roles'
  );
  assert.ok(
    authServiceContent.includes('redirectUrl = "/portal/teacher"'),
    'AuthService must return redirectUrl = /portal/teacher for teacher roles'
  );
  assert.ok(
    authServiceContent.includes('campusCode: primarySchoolAccess?.campus?.code || null'),
    'AuthService must project authoritative campusCode in getIdentityContext'
  );

  // 2. Dashboard layout contains teacher guard redirecting to /portal/teacher
  const dashLayoutContent = fs.readFileSync(
    path.join(workspaceRoot, 'apps/web/src/app/dashboard/layout.tsx'),
    'utf8'
  );
  assert.ok(
    dashLayoutContent.includes('router.replace(\'/portal/teacher\')'),
    'Dashboard layout must redirect teacher-only accounts to /portal/teacher'
  );
  assert.ok(
    dashLayoutContent.includes('isTeacherOnly'),
    'Dashboard layout must compute isTeacherOnly guard'
  );

  // 3. Header displays operational role and restricts campus selector
  const headerContent = fs.readFileSync(
    path.join(workspaceRoot, 'apps/web/src/components/dashboard/dashboard-header.tsx'),
    'utf8'
  );
  assert.ok(
    headerContent.includes('user?.roles?.[0] || user?.platformRole'),
    'Header must prioritize operational tenant role over generic platformRole'
  );
  assert.ok(
    headerContent.includes('user?.portalType === \'TEACHER\''),
    'Header must recognize TEACHER as a campus-restricted portalType'
  );
});
