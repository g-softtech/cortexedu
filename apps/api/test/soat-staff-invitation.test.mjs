/**
 * Focused verification for SOAT Staff Portal Invitation & Activation enablement.
 * Pure unit/source-contract tests (zero database mutations).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

const staffServiceSrc = fs.readFileSync(
  path.join(repoRoot, 'apps/api/src/modules/staff/services/staff.service.ts'),
  'utf8'
);
const staffDirPageSrc = fs.readFileSync(
  path.join(repoRoot, 'apps/web/src/app/dashboard/staff/page.tsx'),
  'utf8'
);
const staffProfilePageSrc = fs.readFileSync(
  path.join(repoRoot, 'apps/web/src/app/dashboard/staff/[staffId]/page.tsx'),
  'utf8'
);

test('1. Staff Directory exposes Invite action (?invite=true) for unlinked staff', () => {
  assert.ok(
    staffDirPageSrc.includes('invite-staff-${st.id}'),
    'Desktop table must expose invite-staff button'
  );
  assert.ok(
    staffDirPageSrc.includes('mobile-invite-staff-${st.id}'),
    'Mobile card must expose mobile-invite-staff button'
  );
  assert.ok(
    staffDirPageSrc.includes('?schoolId=${selectedSchoolId}&invite=true'),
    'Invite link must preserve schoolId and pass invite=true'
  );
});

test('2. Staff Profile supports ?invite=true and pre-fills real staff emails', () => {
  assert.ok(
    staffProfilePageSrc.includes("searchParams.get('invite')"),
    'Staff profile must read invite query param'
  );
  assert.ok(
    staffProfilePageSrc.includes('Boolean(staff.userId) && staff.user?.isActive !== true'),
    'Unlinked staff with userId=null must not be treated as synthetic inactive users'
  );
  assert.ok(
    staffProfilePageSrc.includes('Boolean(staff?.userId) && staff?.user?.isActive !== true'),
    'handleOpenInviteModal must pre-fill real email when userId is null'
  );
});

test('3. StaffService invitation creation enforces school/campus scope, role, and duplicate revocation', () => {
  assert.ok(
    staffServiceSrc.includes('async authorizeStaffAccess(userId: string, schoolId: string)'),
    'authorizeStaffAccess must exist'
  );
  assert.ok(
    staffServiceSrc.includes('if (auth.isCampusRestricted)'),
    'Campus-restricted admins must be prevented from inviting out-of-campus staff'
  );
  assert.ok(
    staffServiceSrc.includes('if (roles.includes("TEACHER") && !roles.includes("SCHOOL_ADMIN"))'),
    'TEACHER role without SCHOOL_ADMIN must be denied staff invitation authority'
  );
  assert.ok(
    staffServiceSrc.includes('status: InvitationStatus.REVOKED'),
    'Duplicate/pending invitations must be safely revoked before issuing a new token'
  );
});

test('4. StaffService verification & activation preserve SOAT school/campus scope and Argon2id hashing', () => {
  assert.ok(
    !staffServiceSrc.includes('staff.school?.name || "Greenfield Academy"'),
    'verifyStaffInvitation must not fall back to hardcoded Greenfield Academy name'
  );
  assert.ok(
    staffServiceSrc.includes('argon2.hash(dto.password'),
    'activateStaffInvitation must hash password with Argon2id'
  );
  assert.ok(
    staffServiceSrc.includes('campusId: staff.primaryCampusId'),
    'UserSchoolAccess must be strictly scoped to staff.primaryCampusId'
  );
  assert.ok(
    staffServiceSrc.includes('where: { tenantId: staff.tenantId, code: "TEACHER" }'),
    'TEACHER role assignment must be scoped to staff.tenantId'
  );
  assert.ok(
    staffServiceSrc.includes('action: AuditAction.USER_ACTIVATED'),
    'Activation must record USER_ACTIVATED audit entry'
  );
});
