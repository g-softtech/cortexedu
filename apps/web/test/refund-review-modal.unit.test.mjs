import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveRefundStudent,
  resolveRefundInvoiceLabel,
  canUserActAsRefundChecker,
} from '../src/components/finance/finance-types.ts';

test('1. Resolves actual student from refund.student or refund.payment.student instead of "Account Holder"', () => {
  const fromPayment = resolveRefundStudent({
    student: null,
    payment: {
      student: {
        firstName: 'Amina',
        lastName: 'Mohammed',
        studentNumber: 'SOAT/2026/0004',
      },
    },
  });
  assert.deepEqual(fromPayment, {
    firstName: 'Amina',
    lastName: 'Mohammed',
    studentNumber: 'SOAT/2026/0004',
  });

  const fromDirect = resolveRefundStudent({
    student: {
      firstName: 'Greatness',
      lastName: 'Itam',
      studentNumber: 'SOAT/2026/0003',
    },
    payment: {
      student: {
        firstName: 'Other',
        lastName: 'Student',
        studentNumber: 'SOAT/2026/9999',
      },
    },
  });
  assert.equal(fromDirect?.firstName, 'Greatness');
  assert.equal(resolveRefundStudent({ student: null, payment: null }), null);
});

test('2. Displays invoice number (INV-...) instead of raw invoice UUID', () => {
  const label = resolveRefundInvoiceLabel({
    invoiceId: 'fbb4bf52-f352-4632-bffd-9012ff83b012',
    invoice: { invoiceNumber: 'INV-2026-000004' },
  });
  assert.equal(label, 'INV-2026-000004');
  assert.equal(label.includes('fbb4bf52'), false);

  assert.equal(
    resolveRefundInvoiceLabel({
      invoiceId: 'fbb4bf52-f352-4632-bffd-9012ff83b012',
      invoice: null,
    }),
    'Linked Invoice'
  );

  assert.equal(
    resolveRefundInvoiceLabel({ invoiceId: null, invoice: null }),
    'Unallocated Account Balance'
  );
});

test('3. Hides/disables checker actions for initiating user and shows governance notice', () => {
  const result = canUserActAsRefundChecker(
    { requestedById: 'usr-admin-1' },
    { userId: 'usr-admin-1', roles: ['SCHOOL_ADMIN'] }
  );
  assert.equal(result.allowed, false);
  assert.equal(result.notice, 'Awaiting review by another authorized administrator.');
});

test('4. Hides/disables checker actions for BURSAR and ACCOUNTANT roles', () => {
  for (const role of ['BURSAR', 'ACCOUNTANT']) {
    const result = canUserActAsRefundChecker(
      { requestedById: 'usr-maker-1' },
      { userId: 'usr-checker-2', roles: [role] }
    );
    assert.equal(result.allowed, false);
    assert.equal(result.notice, 'Awaiting review by another authorized administrator.');
  }
});

test('5. Allows distinct authorized administrator (SCHOOL_ADMIN, TENANT_ADMIN, SUPER_ADMIN)', () => {
  assert.equal(
    canUserActAsRefundChecker(
      { requestedById: 'usr-bursar-1' },
      { userId: 'usr-admin-2', roles: ['SCHOOL_ADMIN'] }
    ).allowed,
    true
  );
  assert.equal(
    canUserActAsRefundChecker(
      { requestedById: 'usr-admin-1' },
      { userId: 'usr-tenant-1', roles: ['TENANT_ADMIN'] }
    ).allowed,
    true
  );
  assert.equal(
    canUserActAsRefundChecker(
      { requestedById: 'usr-admin-1' },
      { userId: 'usr-super-1', platformRole: 'SUPER_ADMIN', roles: [] }
    ).allowed,
    true
  );
});
