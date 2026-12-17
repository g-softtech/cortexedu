import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeTrialBalanceResponse,
  formatNairaAmount,
} from '../src/components/finance/finance-types.ts';

test('1. Normalizes canonical Trial Balance API response (rows, category, totalDebit, totalCredit, grandDebit, grandCredit)', () => {
  const { data, error } = normalizeTrialBalanceResponse({
    periodId: 'period-1',
    rows: [
      {
        id: 'acc-1',
        code: '1200',
        name: 'Accounts Receivable',
        category: 'ASSET',
        totalDebit: 315000,
        totalCredit: 195000,
      },
      {
        id: 'acc-2',
        code: '2050',
        name: 'Family Wallet Liability',
        category: 'LIABILITY',
        totalDebit: 90000,
        totalCredit: 150000,
      },
    ],
    grandDebit: 660000,
    grandCredit: 660000,
    isBalanced: true,
  });

  assert.equal(error, null);
  assert.equal(data.rows.length, 2);
  assert.equal(data.rows[0].code, '1200');
  assert.equal(data.rows[0].category, 'ASSET');
  assert.equal(data.rows[0].totalDebit, 315000);
  assert.equal(data.rows[0].totalCredit, 195000);
  assert.equal(data.grandDebit, 660000);
  assert.equal(data.grandCredit, 660000);
  assert.equal(data.isBalanced, true);
});

test('2. Canonical API fields take precedence over legacy fallback aliases', () => {
  const { data, error } = normalizeTrialBalanceResponse({
    rows: [
      {
        id: 'acc-1',
        code: '1020',
        name: 'Cash in Till',
        category: 'ASSET',
        type: 'LEGACY_TYPE',
        totalDebit: 90000,
        debit: 1,
        totalCredit: 0,
        credit: 2,
      },
    ],
    accounts: [],
    grandDebit: 90000,
    totalDebit: 1,
    grandCredit: 90000,
    totalCredit: 2,
  });

  assert.equal(error, null);
  assert.equal(data.rows.length, 1);
  assert.equal(data.rows[0].category, 'ASSET');
  assert.equal(data.rows[0].totalDebit, 90000);
  assert.equal(data.rows[0].totalCredit, 0);
  assert.equal(data.grandDebit, 90000);
  assert.equal(data.grandCredit, 90000);
});

test('3. Empty rows array is preserved cleanly while malformed/missing responses return explicit errors', () => {
  const emptyRes = normalizeTrialBalanceResponse({
    rows: [],
    grandDebit: 0,
    grandCredit: 0,
    isBalanced: true,
  });
  assert.equal(emptyRes.error, null);
  assert.equal(emptyRes.data.rows.length, 0);

  const nullRes = normalizeTrialBalanceResponse(null);
  assert.equal(nullRes.data, null);
  assert.ok(nullRes.error);

  const missingRowsRes = normalizeTrialBalanceResponse({ grandDebit: 0, grandCredit: 0 });
  assert.equal(missingRowsRes.data, null);
  assert.match(missingRowsRes.error, /missing account rows/i);

  const malformedTotalsRes = normalizeTrialBalanceResponse({ rows: [], grandDebit: 'bad' });
  assert.equal(malformedTotalsRes.data, null);
  assert.match(malformedTotalsRes.error, /missing or malformed/i);
});

test('4. Formats Nigerian Naira amounts consistently with ₦ symbol and 2 decimal places', () => {
  assert.equal(formatNairaAmount(660000), '₦660,000.00');
  assert.equal(formatNairaAmount(0), '₦0.00');
  assert.equal(formatNairaAmount(15000.5), '₦15,000.50');
});
