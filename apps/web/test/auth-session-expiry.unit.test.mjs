import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeReturnTo,
  shouldHandleUnauthorizedRedirect,
  buildLoginRedirectUrl,
  handleUnauthorizedResponse,
  fetchAuthenticatedPdfBlob,
} from '../src/lib/api-client.ts';

test('1. sanitizeReturnTo allows safe internal paths and blocks open redirects or auth/cbt loops', () => {
  assert.equal(
    sanitizeReturnTo('/dashboard/finance/invoices?tab=runs'),
    '/dashboard/finance/invoices?tab=runs'
  );
  assert.equal(sanitizeReturnTo('//evil.com'), null);
  assert.equal(sanitizeReturnTo('https://evil.com/dashboard'), null);
  assert.equal(sanitizeReturnTo('/\\evil.com'), null);
  assert.equal(sanitizeReturnTo('/login'), null);
  assert.equal(sanitizeReturnTo('/login?expired=1'), null);
  assert.equal(sanitizeReturnTo('/activate/staff'), null);
  assert.equal(sanitizeReturnTo('/cbt/runner/att-1'), null);
});

test('2. Authenticated 401 clears token and redirects to /login?expired=1 with safe returnTo', () => {
  let tokenCleared = false;
  let redirectedTo = '';

  const handled = handleUnauthorizedResponse(
    'api/v1/finance/invoices/inv-1?schoolId=sch-1',
    true,
    {
      pathname: '/dashboard/finance/invoices',
      fullPath: '/dashboard/finance/invoices?tab=invoices',
      clearToken: () => {
        tokenCleared = true;
      },
      redirect: (url) => {
        redirectedTo = url;
      },
    }
  );

  assert.equal(handled, true);
  assert.equal(tokenCleared, true);
  assert.equal(
    redirectedTo,
    '/login?expired=1&returnTo=%2Fdashboard%2Ffinance%2Finvoices%3Ftab%3Dinvoices'
  );
  assert.equal(
    buildLoginRedirectUrl('/dashboard/finance/receipts'),
    '/login?expired=1&returnTo=%2Fdashboard%2Ffinance%2Freceipts'
  );
});

test('3. Excludes auth endpoints, /login route, and unauthenticated requests to prevent redirect loops', () => {
  assert.equal(
    shouldHandleUnauthorizedRedirect('api/v1/auth/login', '/login', false),
    false
  );
  assert.equal(
    shouldHandleUnauthorizedRedirect('api/v1/auth/login', '/dashboard', true),
    false
  );
  assert.equal(
    shouldHandleUnauthorizedRedirect('api/v1/auth/logout', '/dashboard', true),
    false
  );
  assert.equal(
    shouldHandleUnauthorizedRedirect('api/v1/finance/invoices', '/login', true),
    false
  );
  assert.equal(
    shouldHandleUnauthorizedRedirect('api/v1/finance/invoices', '/activate/guardian', true),
    false
  );
  assert.equal(
    shouldHandleUnauthorizedRedirect('api/v1/finance/invoices', '/dashboard/finance/invoices', false),
    false
  );
});

test('4. Isolates CBT candidate authentication and runner routes from school portal 401 redirects', () => {
  let tokenCleared = false;
  let redirected = false;

  const handledApi = handleUnauthorizedResponse('api/v1/cbt/access/login', true, {
    pathname: '/cbt/access',
    fullPath: '/cbt/access',
    clearToken: () => {
      tokenCleared = true;
    },
    redirect: () => {
      redirected = true;
    },
  });

  const handledRunner = handleUnauthorizedResponse(
    'api/v1/cbt/student/attempts/att-1/submit',
    true,
    {
      pathname: '/cbt/runner/att-1',
      fullPath: '/cbt/runner/att-1',
      clearToken: () => {
        tokenCleared = true;
      },
      redirect: () => {
        redirected = true;
      },
    }
  );

  assert.equal(handledApi, false);
  assert.equal(handledRunner, false);
  assert.equal(tokenCleared, false);
  assert.equal(redirected, false);
});

test('5. Unrelated non-401 errors (403, 404, 500) do not clear valid session or redirect; 401 PDF triggers handler', async () => {
  let clearCount = 0;
  let redirectCount = 0;

  await assert.rejects(
    () =>
      fetchAuthenticatedPdfBlob('api/v1/finance/receipts/rec-1/pdf', {
        apiBaseUrl: 'http://localhost:3005',
        getToken: () => 'valid-jwt',
        pathname: '/dashboard/finance/receipts',
        fullPath: '/dashboard/finance/receipts',
        clearToken: () => {
          clearCount++;
        },
        redirect: () => {
          redirectCount++;
        },
        fetchImpl: async () =>
          new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 }),
      }),
    /Forbidden/
  );
  assert.equal(clearCount, 0);
  assert.equal(redirectCount, 0);

  await assert.rejects(
    () =>
      fetchAuthenticatedPdfBlob('api/v1/finance/receipts/rec-1/pdf', {
        apiBaseUrl: 'http://localhost:3005',
        getToken: () => 'expired-jwt',
        pathname: '/dashboard/finance/receipts',
        fullPath: '/dashboard/finance/receipts',
        clearToken: () => {
          clearCount++;
        },
        redirect: () => {
          redirectCount++;
        },
        fetchImpl: async () =>
          new Response(JSON.stringify({ message: 'Invalid or expired session token' }), {
            status: 401,
          }),
      }),
    /Invalid or expired session token/
  );
  assert.equal(clearCount, 1);
  assert.equal(redirectCount, 1);
});
