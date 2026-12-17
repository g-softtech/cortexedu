import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterRefundEligiblePayments,
  formatRefundPaymentLabel,
  getRefundAllocationOptions,
  computeRefundSummary,
  validateRefundAmount,
} from '../src/components/finance/finance-types.ts';

const SAMPLE_PAYMENTS = [
  {
    id: 'uuid-pmt-1',
    paymentNumber: 'PMT-2026-000001',
    paymentDate: '2026-12-03T09:35:00.000Z',
    channel: 'CASH',
    transactionReference: 'TILL-001',
    settlementStatus: 'CONFIRMED',
    amount: 90000,
    allocatedAmount: 90000,
    unallocatedAmount: 0,
    refundedAmount: 0,
    student: {
      id: 'stu-3',
      firstName: 'Greatness',
      lastName: 'Itam',
      studentNumber: 'SOAT/2026/0003',
    },
    allocations: [
      {
        id: 'alloc-1',
        invoiceId: 'uuid-inv-3',
        allocatedAmount: 90000,
        invoice: { id: 'uuid-inv-3', invoiceNumber: 'INV-2026-000003' },
      },
    ],
  },
  {
    id: 'uuid-pmt-2',
    paymentNumber: 'PMT-2026-000002',
    paymentDate: '2026-12-03T10:00:00.000Z',
    channel: 'BANK_TRANSFER',
    transactionReference: 'TRF-002',
    settlementStatus: 'CONFIRMED',
    amount: 50000,
    allocatedAmount: 30000,
    unallocatedAmount: 20000,
    refundedAmount: 10000,
    student: {
      id: 'stu-2',
      firstName: 'Racheal',
      lastName: 'Itam',
      studentNumber: 'SOAT/2026/0002',
    },
    allocations: [
      {
        id: 'alloc-2',
        invoiceId: 'uuid-inv-2',
        allocatedAmount: 30000,
        invoice: { id: 'uuid-inv-2', invoiceNumber: 'INV-2026-000002' },
      },
    ],
  },
  {
    id: 'uuid-pmt-pending',
    paymentNumber: 'PMT-2026-000099',
    paymentDate: '2026-12-03T10:00:00.000Z',
    channel: 'BANK_TRANSFER',
    settlementStatus: 'PENDING_CLEARANCE',
    amount: 25000,
    refundedAmount: 0,
    student: {
      id: 'stu-1',
      firstName: 'Amina',
      lastName: 'Bello',
      studentNumber: 'SOAT/2026/0001',
    },
    allocations: [],
  },
  {
    id: 'uuid-pmt-exhausted',
    paymentNumber: 'PMT-2026-000098',
    paymentDate: '2026-12-03T10:00:00.000Z',
    channel: 'CASH',
    settlementStatus: 'CONFIRMED',
    amount: 20000,
    refundedAmount: 20000,
    student: {
      id: 'stu-1',
      firstName: 'Amina',
      lastName: 'Bello',
      studentNumber: 'SOAT/2026/0001',
    },
    allocations: [],
  },
];

test('1. Filters only eligible confirmed payments and supports search by student name, reg number, and payment number', () => {
  const allEligible = filterRefundEligiblePayments(SAMPLE_PAYMENTS, '');
  assert.equal(allEligible.length, 2);
  assert.deepEqual(
    allEligible.map((p) => p.id),
    ['uuid-pmt-1', 'uuid-pmt-2']
  );

  assert.equal(filterRefundEligiblePayments(SAMPLE_PAYMENTS, 'Greatness').length, 1);
  assert.equal(filterRefundEligiblePayments(SAMPLE_PAYMENTS, 'SOAT/2026/0002')[0].id, 'uuid-pmt-2');
  assert.equal(filterRefundEligiblePayments(SAMPLE_PAYMENTS, 'PMT-2026-000001')[0].id, 'uuid-pmt-1');
  assert.equal(filterRefundEligiblePayments(SAMPLE_PAYMENTS, 'PENDING_CLEARANCE').length, 0);
});

test('2. Formats human-readable payment option labels without exposing raw UUIDs', () => {
  const label = formatRefundPaymentLabel(SAMPLE_PAYMENTS[0]);
  assert.match(label, /PMT-2026-000001/);
  assert.match(label, /Greatness Itam \(SOAT\/2026\/0003\)/);
  assert.match(label, /₦90,000\.00/);
  assert.match(label, /CONFIRMED/);
  assert.match(label, /Ref: TILL-001/);
  assert.ok(!label.includes('uuid-pmt-1'));
});

test('3. Populates target invoice options only from invoices allocated to the selected payment', () => {
  const options = getRefundAllocationOptions(SAMPLE_PAYMENTS[0]);
  assert.equal(options.length, 1);
  assert.equal(options[0].invoiceId, 'uuid-inv-3');
  assert.equal(options[0].invoiceNumber, 'INV-2026-000003');
  assert.equal(options[0].allocatedAmount, 90000);
  assert.equal(options[0].studentName, 'Greatness Itam');

  // Unrelated invoice cannot be selected or contribute to refundable balance
  const unrelatedSummary = computeRefundSummary(SAMPLE_PAYMENTS[0], 'uuid-inv-unrelated');
  assert.equal(unrelatedSummary.maxRefundable, 0);
});

test('4. Computes accurate refund balance for allocated invoice vs unallocated credit', () => {
  // Payment 2: amount 50,000, refunded 10,000 (40,000 overall remaining), allocated 30,000, unallocated 20,000
  const invSummary = computeRefundSummary(SAMPLE_PAYMENTS[1], 'uuid-inv-2');
  assert.equal(invSummary.originalAmount, 50000);
  assert.equal(invSummary.previouslyRefunded, 10000);
  assert.equal(invSummary.maxRefundable, 30000);

  const unallocSummary = computeRefundSummary(SAMPLE_PAYMENTS[1], '');
  assert.equal(unallocSummary.unallocatedAvailable, 20000);
  assert.equal(unallocSummary.maxRefundable, 20000);
});

test('5. Validates refund amount against zero/negative and maximum refundable balance', () => {
  assert.match(validateRefundAmount('0', 30000) || '', /greater than 0/i);
  assert.match(validateRefundAmount('-500', 30000) || '', /greater than 0/i);
  assert.match(validateRefundAmount('35000', 30000) || '', /cannot exceed maximum refundable balance/i);
  assert.equal(validateRefundAmount('30000', 30000), null);
  assert.equal(validateRefundAmount('15000.50', 30000), null);
});
