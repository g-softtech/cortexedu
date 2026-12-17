import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeBalanceSheetResponse,
  normalizeIncomeStatementResponse,
  formatNairaAmount,
} from '../src/components/finance/finance-types.ts';

test('1. Normalizes canonical Balance Sheet API response accurately', () => {
  const { data, error } = normalizeBalanceSheetResponse({
    asOfDate: '2026-12-03',
    periodId: 'period-1',
    assets: [
      { id: 'a1', code: '1010', name: 'Bank', category: 'ASSET', balance: 15000 },
      { id: 'a2', code: '1015', name: 'Gateway Clearing', category: 'ASSET', balance: 150000 },
      { id: 'a3', code: '1020', name: 'Cash Till', category: 'ASSET', balance: 90000 },
      { id: 'a4', code: '1200', name: 'Accounts Receivable', category: 'ASSET', balance: 120000 },
    ],
    liabilities: [
      { id: 'l1', code: '2030', name: 'Deferred Revenue', category: 'LIABILITY', balance: 300000 },
      { id: 'l2', code: '2050', name: 'Family Wallet Liability', category: 'LIABILITY', balance: 60000 },
    ],
    equity: [
      { id: 'e1', code: '3020', name: 'Accumulated Operating Surplus', category: 'EQUITY', balance: 15000 },
    ],
    totalAssets: 375000,
    totalLiabilities: 360000,
    totalEquity: 15000,
    totalLiabilitiesAndEquity: 375000,
    isBalanced: true,
  });

  assert.equal(error, null);
  assert.equal(data.assets.length, 4);
  assert.equal(data.liabilities.length, 2);
  assert.equal(data.equity.length, 1);
  assert.equal(data.totalAssets, 375000);
  assert.equal(data.totalLiabilities, 360000);
  assert.equal(data.totalEquity, 15000);
  assert.equal(data.totalLiabilitiesAndEquity, 375000);
  assert.equal(data.isBalanced, true);
  assert.equal(formatNairaAmount(data.totalAssets), '₦375,000.00');
});

test('2. Supports legacy Balance Sheet aliases while preferring canonical API fields', () => {
  const legacy = normalizeBalanceSheetResponse({
    assets: { total: 50000, accounts: [{ code: '1010', name: 'Bank', amount: 50000 }] },
    liabilities: { total: 20000, accounts: [{ code: '2050', name: 'Wallet', amount: 20000 }] },
    equity: { total: 30000, accounts: [{ code: '3020', name: 'Surplus', amount: 30000 }] },
    totalLiabilitiesAndEquity: 50000,
    isBalanced: true,
  });
  assert.equal(legacy.error, null);
  assert.equal(legacy.data.totalAssets, 50000);
  assert.equal(legacy.data.assets[0].amount, 50000);

  const canonicalPreferred = normalizeBalanceSheetResponse({
    assets: [{ code: '1010', name: 'Bank', balance: 90000, amount: 1 }],
    liabilities: [{ code: '2050', name: 'Wallet', balance: 60000, amount: 2 }],
    equity: [{ code: '3020', name: 'Surplus', balance: 30000, amount: 3 }],
    totalAssets: 90000,
    totalLiabilities: 60000,
    totalEquity: 30000,
    totalLiabilitiesAndEquity: 90000,
    isBalanced: false,
  });
  assert.equal(canonicalPreferred.error, null);
  assert.equal(canonicalPreferred.data.assets[0].amount, 90000);
  assert.equal(canonicalPreferred.data.isBalanced, false);
});

test('3. Normalizes canonical Income Statement API response and legacy aliases', () => {
  const { data, error } = normalizeIncomeStatementResponse({
    startDate: null,
    endDate: null,
    periodId: null,
    revenues: [{ id: 'r1', code: '4020', name: 'Earned Levies', category: 'REVENUE', amount: 15000 }],
    expenses: [],
    totalRevenue: 15000,
    totalExpenses: 0,
    netOperatingSurplus: 15000,
  });

  assert.equal(error, null);
  assert.equal(data.revenues.length, 1);
  assert.equal(data.totalRevenue, 15000);
  assert.equal(data.totalExpenses, 0);
  assert.equal(data.netOperatingSurplus, 15000);
  assert.equal(formatNairaAmount(data.netOperatingSurplus), '₦15,000.00');

  const legacyIncome = normalizeIncomeStatementResponse({
    revenue: { total: 25000, accounts: [{ code: '4010', name: 'Tuition', amount: 25000 }] },
    expenses: { total: 5000, accounts: [{ code: '5010', name: 'Power', amount: 5000 }] },
    contraRevenue: { total: 1000 },
    netOperatingSurplus: 19000,
  });
  assert.equal(legacyIncome.error, null);
  assert.equal(legacyIncome.data.totalRevenue, 25000);
  assert.equal(legacyIncome.data.totalExpenses, 5000);
  assert.equal(legacyIncome.data.contraRevenueTotal, 1000);
  assert.equal(legacyIncome.data.netOperatingSurplus, 19000);
});

test('4. Rejects malformed or incomplete Balance Sheet and Income Statement responses without defaulting to zero', () => {
  const missingTotalsBs = normalizeBalanceSheetResponse({
    assets: [],
    liabilities: [],
    equity: [],
  });
  assert.equal(missingTotalsBs.data, null);
  assert.match(missingTotalsBs.error, /missing or malformed/i);

  const missingBalancedFlag = normalizeBalanceSheetResponse({
    assets: [],
    liabilities: [],
    equity: [],
    totalAssets: 0,
    totalLiabilities: 0,
    totalEquity: 0,
    totalLiabilitiesAndEquity: 0,
  });
  assert.equal(missingBalancedFlag.data, null);
  assert.match(missingBalancedFlag.error, /equilibrium status/i);

  const malformedIncome = normalizeIncomeStatementResponse({
    revenues: [{ code: '4020', name: 'Bad', amount: 'not-a-number' }],
    expenses: [],
    totalRevenue: 0,
    totalExpenses: 0,
    netOperatingSurplus: 0,
  });
  assert.equal(malformedIncome.data, null);
  assert.match(malformedIncome.error, /malformed amounts/i);
});
