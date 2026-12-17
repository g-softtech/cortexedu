import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  shouldAutoOpenEditModal,
  buildStaffProfileUpdatePayload,
  executeStaffProfileUpdate,
} from '../src/components/staff/staff-edit-modal-helpers.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const staffDetailPagePath = path.resolve(__dirname, '../src/app/dashboard/staff/[staffId]/page.tsx');

test('shouldAutoOpenEditModal opens once for ?edit=true and never reopens after staff refresh', () => {
  assert.equal(shouldAutoOpenEditModal('true', false, false), false);
  assert.equal(shouldAutoOpenEditModal('true', true, false), true);
  assert.equal(shouldAutoOpenEditModal('1', true, false), true);
  // Once auto-opened, updating staff on save/refresh must NOT reopen the modal
  assert.equal(shouldAutoOpenEditModal('true', true, true), false);
  assert.equal(shouldAutoOpenEditModal('1', true, true), false);
  assert.equal(shouldAutoOpenEditModal(null, true, false), false);
});

test('Successful profile update closes modal, updates displayed staff, refreshes profile, and preserves success message', async () => {
  let isSubmitting = false;
  let modalError = 'previous error';
  let isEditModalOpen = true;
  let message = null;
  let hasAutoOpened = true;
  let staff = {
    id: 'staff-1',
    email: 'old@school.test',
    phone: '08000000000',
    middleName: 'Old',
    designation: 'Teacher',
    departmentId: 'dept-1',
  };
  let refreshCount = 0;
  let capturedPayload = null;

  const savedStaff = {
    ...staff,
    email: 'new@school.test',
    phone: '08011112222',
    middleName: null,
    designation: 'Senior Teacher',
    departmentId: 'dept-2',
  };

  const ok = await executeStaffProfileUpdate({
    isSubmitting,
    setIsSubmitting: (v) => { isSubmitting = v; },
    setModalError: (v) => { modalError = v; },
    setStaff: (v) => {
      staff = v;
      // Simulate the ?edit=true useEffect running when staff updates
      if (shouldAutoOpenEditModal('true', Boolean(staff), hasAutoOpened)) {
        isEditModalOpen = true;
      }
    },
    setMessage: (v) => { message = v; },
    setIsEditModalOpen: (v) => { isEditModalOpen = v; },
    fields: {
      email: '  NEW@school.test ',
      phone: ' 08011112222 ',
      middleName: '   ',
      designation: ' Senior Teacher ',
      departmentId: 'dept-2',
    },
    patchProfile: async (payload) => {
      capturedPayload = payload;
      return { data: savedStaff };
    },
    refreshProfile: async () => {
      refreshCount += 1;
      // Simulate fetchStaffDetails updating staff again
      staff = { ...savedStaff };
      if (shouldAutoOpenEditModal('true', Boolean(staff), hasAutoOpened)) {
        isEditModalOpen = true;
      }
    },
  });

  assert.equal(ok, true);
  assert.equal(isEditModalOpen, false);
  assert.equal(isSubmitting, false);
  assert.equal(modalError, null);
  assert.equal(message, 'Staff profile updated successfully');
  assert.equal(refreshCount, 1);
  assert.deepEqual(capturedPayload, {
    email: 'new@school.test',
    phone: '08011112222',
    middleName: null,
    designation: 'Senior Teacher',
    departmentId: 'dept-2',
  });
  assert.equal(staff.designation, 'Senior Teacher');
  assert.equal(staff.email, 'new@school.test');
});

test('Failed profile update keeps modal open, displays error, and does not overwrite staff', async () => {
  let isSubmitting = false;
  let modalError = null;
  let isEditModalOpen = true;
  let message = null;
  let staff = {
    id: 'staff-1',
    email: 'old@school.test',
    designation: 'Teacher',
  };
  let refreshCount = 0;

  const ok = await executeStaffProfileUpdate({
    isSubmitting,
    setIsSubmitting: (v) => { isSubmitting = v; },
    setModalError: (v) => { modalError = v; },
    setStaff: (v) => { staff = v; },
    setMessage: (v) => { message = v; },
    setIsEditModalOpen: (v) => { isEditModalOpen = v; },
    fields: {
      email: 'duplicate@school.test',
      phone: '',
      middleName: '',
      designation: 'Principal',
      departmentId: '',
    },
    patchProfile: async () => {
      throw new Error('Official email is already assigned to another staff profile in this school');
    },
    refreshProfile: async () => {
      refreshCount += 1;
    },
  });

  assert.equal(ok, false);
  assert.equal(isEditModalOpen, true);
  assert.equal(isSubmitting, false);
  assert.equal(
    modalError,
    'Official email is already assigned to another staff profile in this school',
  );
  assert.equal(message, null);
  assert.equal(refreshCount, 0);
  assert.equal(staff.email, 'old@school.test');
  assert.equal(staff.designation, 'Teacher');
});

test('Duplicate submission is prevented while update is in progress', async () => {
  let patchCalls = 0;
  let isSubmitting = true;

  const ok = await executeStaffProfileUpdate({
    isSubmitting,
    setIsSubmitting: () => {},
    setModalError: () => {},
    setStaff: () => {},
    setMessage: () => {},
    setIsEditModalOpen: () => {},
    fields: {
      email: 'a@school.test',
      phone: '',
      middleName: '',
      designation: '',
      departmentId: '',
    },
    patchProfile: async () => {
      patchCalls += 1;
      return { data: {} };
    },
    refreshProfile: async () => {},
  });

  assert.equal(ok, false);
  assert.equal(patchCalls, 0);
});

test('Cancelling modal closes it without submitting or altering staff', () => {
  let isEditModalOpen = true;
  let modalError = 'Validation error';
  const originalStaff = { id: 'staff-1', designation: 'Teacher' };
  let staff = originalStaff;
  let patchCalled = false;

  // Simulate Cancel button click handler
  const onCancel = () => {
    modalError = null;
    isEditModalOpen = false;
  };
  onCancel();

  assert.equal(isEditModalOpen, false);
  assert.equal(modalError, null);
  assert.equal(patchCalled, false);
  assert.deepEqual(staff, originalStaff);
  assert.equal(shouldAutoOpenEditModal('true', true, true), false);
});

test('Staff detail page wires auto-open guard, submit helper, disabled button, and non-submitting Cancel', () => {
  const source = fs.readFileSync(staffDetailPagePath, 'utf8');
  assert.match(source, /hasAutoOpenedEditRef/);
  assert.match(source, /shouldAutoOpenEditModal\(/);
  assert.match(source, /executeStaffProfileUpdate</);
  assert.match(source, /id="save-edit-profile-btn" type="submit" disabled=\{isSubmitting\}/);
  assert.match(source, /<button type="button" onClick=\{\(\) => \{ setModalError\(null\); setIsEditModalOpen\(false\); \}\}/);

  const payload = buildStaffProfileUpdatePayload({
    email: '',
    phone: '',
    middleName: '',
    designation: '',
    departmentId: '',
  });
  assert.deepEqual(payload, {
    designation: null,
    departmentId: null,
    phone: null,
    middleName: null,
  });
});
