import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isWalletTransactionCredit,
  formatWalletTransactionDescription,
} from '../src/components/finance/finance-types.ts';

test('1. CREDIT_TOPUP with direction CREDIT resolves as positive/credit', () => {
  assert.equal(
    isWalletTransactionCredit({ direction: 'CREDIT', type: 'CREDIT_TOPUP' }),
    true
  );
});

test('2. DEBIT_INVOICE_PAYMENT with direction DEBIT resolves as negative/debit', () => {
  assert.equal(
    isWalletTransactionCredit({ direction: 'DEBIT', type: 'DEBIT_INVOICE_PAYMENT' }),
    false
  );
});

test('3. Description falls back to notes when description is absent, and prefers explicit description', () => {
  assert.equal(
    formatWalletTransactionDescription({
      description: null,
      notes: 'Invoice settlement for INV-2026-000003 (Greatness Itam)',
      type: 'DEBIT_INVOICE_PAYMENT',
    }),
    'Invoice settlement for INV-2026-000003 (Greatness Itam)'
  );
  assert.equal(
    formatWalletTransactionDescription({
      description: 'Custom description',
      notes: 'Fallback notes',
      type: 'CREDIT_TOPUP',
    }),
    'Custom description'
  );
});

test('4. Missing notes and description falls back to readable transaction-specific label with channel/reference', () => {
  assert.equal(
    formatWalletTransactionDescription({
      type: 'CREDIT_TOPUP',
      channel: 'ONLINE_GATEWAY',
      reference: 'PST-2026-000001',
    }),
    'Wallet Top-Up (Online Gateway • PST-2026-000001)'
  );
  assert.equal(
    formatWalletTransactionDescription({
      type: 'DEBIT_INVOICE_PAYMENT',
    }),
    'Invoice Payment'
  );
});

test('5. Conflicting direction/type prefers API direction; absent direction uses type prefix; unknown is safe', () => {
  // API direction wins over conflicting type
  assert.equal(
    isWalletTransactionCredit({ direction: 'DEBIT', type: 'CREDIT_TOPUP' }),
    false
  );
  assert.equal(
    isWalletTransactionCredit({ direction: 'CREDIT', type: 'DEBIT_INVOICE_PAYMENT' }),
    true
  );

  // Absent direction falls back to CREDIT_ / DEBIT_ prefix
  assert.equal(isWalletTransactionCredit({ type: 'CREDIT_REFUND' }), true);
  assert.equal(isWalletTransactionCredit({ type: 'DEBIT_ADJUSTMENT' }), false);

  // Unknown direction & type defaults safely
  assert.equal(isWalletTransactionCredit({ direction: null, type: 'UNKNOWN_OP' }), false);
  assert.equal(
    formatWalletTransactionDescription({ type: 'UNKNOWN_OP' }),
    'Wallet Transaction'
  );
});
