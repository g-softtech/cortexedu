import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OPERATIONAL_STAFF_ACCESS_ROLES,
  PRIVILEGED_ADMIN_ROLES,
  recommendOperationalRoleForStaff,
  validateStaffInviteForm,
} from '../src/components/staff/staff-activation-roles.ts';

test('1. Designation-to-role recommendation maps Bursar -> BURSAR, Accountant -> ACCOUNTANT, Teacher -> TEACHER', () => {
  const bursar = recommendOperationalRoleForStaff({
    staffType: 'ADMINISTRATIVE',
    designation: 'Bursar',
  });
  assert.equal(bursar.recommendedRole, 'BURSAR');
  assert.equal(bursar.hasDedicatedRole, true);

  const accountant = recommendOperationalRoleForStaff({
    staffType: 'ADMINISTRATIVE',
    designation: 'Senior Accountant',
  });
  assert.equal(accountant.recommendedRole, 'ACCOUNTANT');
  assert.equal(accountant.hasDedicatedRole, true);

  const teacher = recommendOperationalRoleForStaff({
    staffType: 'TEACHING',
    designation: 'Physics Teacher',
  });
  assert.equal(teacher.recommendedRole, 'TEACHER');
  assert.equal(teacher.hasDedicatedRole, true);
});

test('2. Unmapped designations never silently fall back to TEACHER', () => {
  for (const designation of [
    'Librarian',
    'ICT Officer',
    'School Nurse',
    'Receptionist',
    'Security Officer',
    'Laboratory Technician',
    'Counsellor',
    'Transport Officer',
    'Cleaner',
  ]) {
    const rec = recommendOperationalRoleForStaff({
      staffType: 'NON_TEACHING',
      designation,
    });
    assert.equal(rec.recommendedRole, null);
    assert.equal(rec.hasDedicatedRole, false);
  }
});

test('3. Requires explicit administrator confirmation before submitting invitation', () => {
  const unconfirmed = validateStaffInviteForm({
    nominatedEmail: 'bursar@soat.test',
    selectedRole: 'BURSAR',
    roleConfirmed: false,
  });
  assert.equal(unconfirmed.valid, false);

  const confirmed = validateStaffInviteForm({
    nominatedEmail: 'bursar@soat.test',
    selectedRole: 'BURSAR',
    roleConfirmed: true,
  });
  assert.equal(confirmed.valid, true);
  assert.equal(confirmed.roleCode, 'BURSAR');
});

test('4. Excludes SCHOOL_ADMIN, TENANT_ADMIN, and SUPER_ADMIN from ordinary staff activation', () => {
  const exposedCodes = OPERATIONAL_STAFF_ACCESS_ROLES.map((r) => r.code);
  for (const adminRole of PRIVILEGED_ADMIN_ROLES) {
    assert.equal(exposedCodes.includes(adminRole), false);
    const result = validateStaffInviteForm({
      nominatedEmail: 'admin@soat.test',
      selectedRole: adminRole,
      roleConfirmed: true,
    });
    assert.equal(result.valid, false);
  }
});
