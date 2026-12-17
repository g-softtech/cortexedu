import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const staffDetailPagePath = path.resolve(__dirname, '../src/app/dashboard/staff/[staffId]/page.tsx');

test('Staff detail Linked User Account card renders local StaffProfile identity and generic status without global User details', () => {
  const source = fs.readFileSync(staffDetailPagePath, 'utf8');

  // Must display local staff identity and generic linked status
  assert.match(source, /Portal Login Linked • Active Account/);
  assert.match(source, /<strong>\{staff\.firstName\} \{staff\.lastName\}<\/strong>/);
  assert.match(source, /hasLinkedAccount/);

  // Must preserve Unlink Account trigger and confirmation modal
  assert.match(source, /id="unlink-user-btn"/);
  assert.match(source, /id="confirm-unlink-btn"/);

  // Must NOT expose global User name, email, platformRole, or raw User ID
  assert.doesNotMatch(source, /staff\.user\.firstName/);
  assert.doesNotMatch(source, /staff\.user\.lastName/);
  assert.doesNotMatch(source, /staff\.user\.email/);
  assert.doesNotMatch(source, /staff\.user\.platformRole/);
  assert.doesNotMatch(source, /User ID:\s*\{staff\.userId\}/);
  assert.doesNotMatch(source, /Linked Placeholder User ID:/);
});
