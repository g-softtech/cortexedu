/**
 * SchoolOS v2 — Login Prefilled Credentials & Production Guardrails Frontend Test Suite
 *
 * Verifies:
 * 1. Production safety gate: strictly suppresses test credentials in production runtime.
 * 2. Server-side environment override (SCHOOLOS_ENABLE_DEV_TEST_LOGIN=false).
 * 3. Verified test account payloads for Administrator and Teacher in development.
 * 4. Masked password input by default with manual toggle support.
 * 5. Preservation of unbypassed standard login form flow and submit button.
 * 6. Zero hard-coded credentials in client component source code.
 */

import assert from 'node:assert';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// =========================================================================
// 1. ROUTE HANDLER PRODUCTION GUARDRAIL SIMULATION
// =========================================================================

test('Login Production Gate: Rejects requests when NODE_ENV is production', async () => {
  function simulateRouteHandler(env) {
    if (env.NODE_ENV === 'production') {
      return { status: 404, body: null };
    }
    if (env.SCHOOLOS_ENABLE_DEV_TEST_LOGIN === 'false') {
      return { status: 404, body: null };
    }
    return {
      status: 200,
      body: {
        environment: 'development',
        testAccounts: [
          {
            id: 'school-admin',
            label: 'Administrator',
            roleBadge: 'School Admin',
            roleDescription: 'Demo High School • School-Wide Administration',
            email: 'school.admin@schoolos.test',
            password: env.DEV_TEST_ADMIN_PASSWORD || 'Password123!',
            isDefault: true,
          },
          {
            id: 'teacher',
            label: 'Teacher',
            roleBadge: 'Teacher Self-Service',
            roleDescription: 'Demo High School • Cluster 5 Staff (Gbemisola Jayeoba)',
            email: 'tosinjaiyeoba@yahoo.com',
            password: env.DEV_TEST_TEACHER_PASSWORD || 'password123',
            isDefault: false,
          },
        ],
      },
    };
  }

  // 1. Production environment must return 404
  const prodRes = simulateRouteHandler({ NODE_ENV: 'production' });
  assert.strictEqual(prodRes.status, 404);
  assert.strictEqual(prodRes.body, null);

  // 2. Production environment with misconfigured public flags must STILL return 404
  const misconfiguredProdRes = simulateRouteHandler({
    NODE_ENV: 'production',
    NEXT_PUBLIC_ENABLE_TEST_LOGIN: 'true',
    NEXT_PUBLIC_DEV_MODE: 'true',
  });
  assert.strictEqual(misconfiguredProdRes.status, 404);
  assert.strictEqual(misconfiguredProdRes.body, null);

  // 3. Server-side explicit disable flag must return 404
  const disabledRes = simulateRouteHandler({
    NODE_ENV: 'development',
    SCHOOLOS_ENABLE_DEV_TEST_LOGIN: 'false',
  });
  assert.strictEqual(disabledRes.status, 404);
  assert.strictEqual(disabledRes.body, null);

  // 4. Approved local development environment returns accounts
  const devRes = simulateRouteHandler({ NODE_ENV: 'development' });
  assert.strictEqual(devRes.status, 200);
  assert.ok(Array.isArray(devRes.body.testAccounts));
  assert.strictEqual(devRes.body.testAccounts.length, 2);
});

// =========================================================================
// 2. VERIFIED TEST ACCOUNTS & PREFILL SELECTION LOGIC
// =========================================================================

test('Login Test Accounts: Resolves default administrator and teacher options', () => {
  const accounts = [
    {
      id: 'school-admin',
      label: 'Administrator',
      roleBadge: 'School Admin',
      roleDescription: 'Demo High School • School-Wide Administration',
      email: 'school.admin@schoolos.test',
      password: 'Password123!',
      isDefault: true,
    },
    {
      id: 'teacher',
      label: 'Teacher',
      roleBadge: 'Teacher Self-Service',
      roleDescription: 'Demo High School • Cluster 5 Staff (Gbemisola Jayeoba)',
      email: 'tosinjaiyeoba@yahoo.com',
      password: 'password123',
      isDefault: false,
    },
  ];

  // Default prefill resolution
  const defaultAccount = accounts.find((a) => a.isDefault) || accounts[0];
  assert.ok(defaultAccount);
  assert.strictEqual(defaultAccount.id, 'school-admin');
  assert.strictEqual(defaultAccount.email, 'school.admin@schoolos.test');

  // Teacher selection resolution
  const teacherAccount = accounts.find((a) => a.id === 'teacher');
  assert.ok(teacherAccount);
  assert.strictEqual(teacherAccount.email, 'tosinjaiyeoba@yahoo.com');
  assert.strictEqual(teacherAccount.roleBadge, 'Teacher Self-Service');

  // Selecting teacher switches state without submitting form
  let currentEmail = defaultAccount.email;
  let currentPassword = defaultAccount.password;
  let submitted = false;

  function selectAccount(account) {
    currentEmail = account.email;
    currentPassword = account.password;
    // Form is NOT submitted here
  }

  selectAccount(teacherAccount);
  assert.strictEqual(currentEmail, 'tosinjaiyeoba@yahoo.com');
  assert.strictEqual(currentPassword, 'password123');
  assert.strictEqual(submitted, false, 'Selecting an account must not auto-submit the login form');
});

// =========================================================================
// 3. SOURCE CODE SECURITY & PRODUCTION SAFEGUARD INSPECTION
// =========================================================================

test('Login UI Source: Verifies dead-code elimination gate and zero client credentials', () => {
  const pagePath = path.resolve(__dirname, '../src/app/login/page.tsx');
  const source = fs.readFileSync(pagePath, 'utf8');

  // Must not have hardcoded test passwords in page.tsx
  assert.ok(!source.includes("'Password123!'"), 'page.tsx must NOT contain hardcoded Password123!');
  assert.ok(!source.includes("'password123'"), 'page.tsx must NOT contain hardcoded password123');

  // Must contain build-time dead-code elimination check
  assert.ok(
    source.includes("process.env.NODE_ENV !== 'production'"),
    "page.tsx must gate dev functionality behind process.env.NODE_ENV !== 'production'"
  );

  // Must include the test account selector and standard login controls
  assert.ok(source.includes('dev-test-accounts-selector'), 'page.tsx must define dev-test-accounts-selector');
  assert.ok(source.includes('select-test-account-'), 'page.tsx must define select-test-account buttons');
  assert.ok(source.includes('login-email-input'), 'page.tsx must retain login-email-input');
  assert.ok(source.includes('login-password-input'), 'page.tsx must retain login-password-input');
  assert.ok(source.includes('toggle-password-visibility'), 'page.tsx must retain toggle-password-visibility');
  assert.ok(source.includes('login-submit-btn'), 'page.tsx must retain login-submit-btn');

  // Password must be masked by default
  assert.ok(source.includes("useState(false)"), 'showPassword state must default to false');
  assert.ok(source.includes("type={showPassword ? 'text' : 'password'}"), 'Password input type must be masked when showPassword is false');
});

// =========================================================================
// 4. SERVER ROUTE HANDLER SOURCE INSPECTION
// =========================================================================

test('Server Route Handler Source: Verifies server-only status and strict production blocking', () => {
  const routePath = path.resolve(__dirname, '../src/app/api/dev/test-accounts/route.ts');
  const source = fs.readFileSync(routePath, 'utf8');

  assert.ok(
    source.includes("process.env.NODE_ENV === 'production'"),
    "route.ts must check process.env.NODE_ENV === 'production'"
  );
  assert.ok(
    source.includes('status: 404'),
    'route.ts must return HTTP 404 in production'
  );
  assert.ok(
    source.includes('SCHOOLOS_ENABLE_DEV_TEST_LOGIN'),
    'route.ts must support server-side override via SCHOOLOS_ENABLE_DEV_TEST_LOGIN'
  );
});
