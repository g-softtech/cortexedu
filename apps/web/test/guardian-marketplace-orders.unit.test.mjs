import test from 'node:test';
import assert from 'node:assert/strict';
import { getOrderItemsSummary } from '../src/components/marketplace/marketplace-order-helpers.ts';

test('1. Returns items when order.items is populated', () => {
  const res = getOrderItemsSummary({
    items: [{ quantity: 2, productTitle: 'uniform', status: 'PAID' }],
  });
  assert.equal(res.items.length, 1);
  assert.equal(res.fallbackLabel, null);
});

test('2. Handles empty items array safely without crashing', () => {
  const withCount = getOrderItemsSummary({ items: [], _count: { items: 2 } });
  assert.deepEqual(withCount.items, []);
  assert.equal(withCount.fallbackLabel, '2 item(s) — open receipt for details');

  const withoutCount = getOrderItemsSummary({ items: [] });
  assert.deepEqual(withoutCount.items, []);
  assert.equal(withoutCount.fallbackLabel, 'Open receipt to view item details');
});

test('3. Handles missing or null order.items safely without inventing item data', () => {
  const missing = getOrderItemsSummary({});
  assert.deepEqual(missing.items, []);
  assert.equal(missing.fallbackLabel, 'Open receipt to view item details');

  const nullItems = getOrderItemsSummary({ items: null, _count: { items: 1 } });
  assert.deepEqual(nullItems.items, []);
  assert.equal(nullItems.fallbackLabel, '1 item(s) — open receipt for details');
});
