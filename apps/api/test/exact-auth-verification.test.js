const assert = require('node:assert');
const test = require('node:test');
const argon2 = require('argon2');

test('Exact Password Verification without automatic trimming', async () => {
  const secret = 'ExactPassTest_2026!#$';
  const hash = await argon2.hash(secret, { type: argon2.argon2id });

  // 1. Exact password matches
  const exactMatch = await argon2.verify(hash, secret);
  assert.strictEqual(exactMatch, true, 'Exact password must verify as valid');

  // 2. Trailing space must fail
  const trailingSpace = await argon2.verify(hash, secret + ' ');
  assert.strictEqual(trailingSpace, false, 'Password with trailing space must fail exact verification');

  // 3. Leading space must fail
  const leadingSpace = await argon2.verify(hash, ' ' + secret);
  assert.strictEqual(leadingSpace, false, 'Password with leading space must fail exact verification');

  // 4. Case sensitivity preserved
  const wrongCase = await argon2.verify(hash, secret.toLowerCase());
  assert.strictEqual(wrongCase, false, 'Password with wrong case must fail verification');
});

test('Email normalization preserves trimming and lowercase', () => {
  const rawEmail = '  Admin_User@Domain.Test  ';
  const normalized = rawEmail.toLowerCase().trim();
  assert.strictEqual(normalized, 'admin_user@domain.test');
});
