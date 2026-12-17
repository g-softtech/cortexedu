import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInvoicePdfEndpoint,
  fetchAuthenticatedPdfBlob,
} from '../src/lib/api-client.ts';

test('1. buildInvoicePdfEndpoint appends required schoolId and validates inputs', () => {
  const endpoint = buildInvoicePdfEndpoint('inv-123', 'sch-456');
  assert.equal(endpoint, 'api/v1/finance/invoices/inv-123/pdf?schoolId=sch-456');

  assert.throws(
    () => buildInvoicePdfEndpoint('inv-123', ''),
    /School context is required/
  );
  assert.throws(
    () => buildInvoicePdfEndpoint('', 'sch-456'),
    /Invoice ID is required/
  );
});

test('2. fetchAuthenticatedPdfBlob sends Bearer token and returns Blob on 200', async () => {
  let capturedUrl = '';
  let capturedAuth = '';
  const fakeBlob = new Blob(['%PDF-1.4'], { type: 'application/pdf' });

  const result = await fetchAuthenticatedPdfBlob(
    'api/v1/finance/invoices/inv-123/pdf?schoolId=sch-456',
    {
      apiBaseUrl: 'http://localhost:3005',
      getToken: () => 'valid-jwt-token',
      fetchImpl: async (url, init) => {
        capturedUrl = String(url);
        capturedAuth = init?.headers?.Authorization || '';
        return new Response(fakeBlob, { status: 200 });
      },
    }
  );

  assert.equal(
    capturedUrl,
    'http://localhost:3005/api/v1/finance/invoices/inv-123/pdf?schoolId=sch-456'
  );
  assert.equal(capturedAuth, 'Bearer valid-jwt-token');
  assert.equal(await result.text(), '%PDF-1.4');
});

test('3. fetchAuthenticatedPdfBlob rejects missing session token without leaking secrets', async () => {
  await assert.rejects(
    () =>
      fetchAuthenticatedPdfBlob('api/v1/finance/receipts/rec-1/pdf', {
        getToken: () => null,
      }),
    /Authentication session not found/
  );
});

test('4. fetchAuthenticatedPdfBlob surfaces safe API error message on non-2xx response', async () => {
  await assert.rejects(
    () =>
      fetchAuthenticatedPdfBlob('api/v1/finance/credit-notes/cn-1/pdf', {
        apiBaseUrl: 'http://localhost:3005',
        getToken: () => 'secret-jwt-should-not-appear',
        fetchImpl: async () =>
          new Response(
            JSON.stringify({ message: 'Invoice not found for this school.' }),
            { status: 404, headers: { 'Content-Type': 'application/json' } }
          ),
      }),
    (err) => {
      assert.equal(err.message, 'Invoice not found for this school.');
      assert.ok(!err.message.includes('secret-jwt-should-not-appear'));
      return true;
    }
  );

  await assert.rejects(
    () =>
      fetchAuthenticatedPdfBlob('api/v1/finance/receipts/rec-1/pdf', {
        apiBaseUrl: 'http://localhost:3005',
        getToken: () => 'valid-jwt',
        fetchImpl: async () => new Response('Internal error', { status: 500 }),
      }),
    /Failed to generate PDF \(HTTP 500\)\./
  );
});
