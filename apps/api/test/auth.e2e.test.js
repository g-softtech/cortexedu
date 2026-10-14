const path = require('path');
const http = require('http');
const assert = require('assert');
const { spawn } = require('child_process');

const root = 'C:/Users/gbemi/OneDrive/Desktop/schoolOS-v2';
const apiScript = path.join(root, 'apps/api/dist/main.js');

let serverProcess;
const PORT = 3005;

function makeRequest(method, reqPath, body = null, token = null) {
  return new Promise((resolve, reject) => {
    const postData = body ? JSON.stringify(body) : null;
    const headers = {
      'Content-Type': 'application/json',
    };
    if (postData) {
      headers['Content-Length'] = Buffer.byteLength(postData);
    }
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const req = http.request({
      hostname: 'localhost',
      port: PORT,
      path: reqPath,
      method,
      headers,
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch(e) {}
        resolve({ status: res.statusCode, headers: res.headers, data: json, raw: data });
      });
    });

    req.on('error', reject);
    if (postData) req.write(postData);
    req.end();
  });
}

async function runTests() {
  console.log('===============================================================');
  console.log('SCHOOL OS V2 — AUTHENTICATION & IDENTITY E2E INTEGRATION SUITE');
  console.log('Target API: http://localhost:' + PORT);
  console.log('===============================================================\n');

  // 1. Start API Server
  console.log('[SETUP] Starting NestJS API server on port ' + PORT + '...');
  serverProcess = spawn('node', [apiScript], {
    cwd: path.join(root, 'apps/api'),
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'pipe',
  });

  serverProcess.stderr.on('data', (d) => {
    const s = d.toString();
    if (!s.includes('ExperimentalWarning')) console.error('[API-ERR]', s.trim());
  });

  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Server start timed out')), 15000);
    serverProcess.stdout.on('data', (d) => {
      const msg = d.toString();
      if (msg.includes('Listening on http://localhost:3005') || msg.includes('Nest application successfully started')) {
        clearTimeout(timeout);
        console.log('[SETUP] API Server is ready!\n');
        resolve();
      }
    });
  });

  let passed = 0;
  let total = 0;

  async function test(name, fn) {
    total++;
    try {
      await fn();
      console.log(`  ✓ [${total}] PASS: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ✗ [${total}] FAIL: ${name}`);
      console.error('    Error:', err.message);
      throw err;
    }
  }

  try {
    let superAdminToken = '';
    let tenantAdminToken = '';

    // -------------------------------------------------------------------------
    // TEST 1: Super Admin Login (Business Login)
    // -------------------------------------------------------------------------
    await test('Valid Super Admin Login returns JWT & User metadata', async () => {
      const res = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'admin@schoolos.test',
        password: 'Password123!'
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.ok(res.data.data.accessToken);
      assert.strictEqual(res.data.data.user.email, 'admin@schoolos.test');
      assert.strictEqual(res.data.data.user.platformRole, 'SUPER_ADMIN');
      superAdminToken = res.data.data.accessToken;
    });

    // -------------------------------------------------------------------------
    // TEST 2: Super Admin /me Context & Routing
    // -------------------------------------------------------------------------
    await test('Super Admin GET /me returns SUPER_ADMIN portal routing', async () => {
      const res = await makeRequest('GET', '/api/v1/auth/me', null, superAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.platformRole, 'SUPER_ADMIN');
      assert.strictEqual(res.data.data.portalType, 'SUPER_ADMIN');
      assert.strictEqual(res.data.data.redirectUrl, '/dashboard');
    });

    // -------------------------------------------------------------------------
    // TEST 3: Super Admin Workspaces Discovery
    // -------------------------------------------------------------------------
    await test('Super Admin GET /workspaces discovers platform administration root', async () => {
      const res = await makeRequest('GET', '/api/v1/auth/workspaces', null, superAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      const workspaces = res.data.data;
      assert.ok(Array.isArray(workspaces));
      assert.ok(workspaces.some(w => w.type === 'PLATFORM' && w.role === 'SUPER_ADMIN'));
    });

    // -------------------------------------------------------------------------
    // TEST 4: Tenant Admin Login
    // -------------------------------------------------------------------------
    await test('Valid Tenant Admin Login returns JWT & User metadata', async () => {
      const res = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'tenant.admin@schoolos.test',
        password: 'Password123!'
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.ok(res.data.data.accessToken);
      assert.strictEqual(res.data.data.user.email, 'tenant.admin@schoolos.test');
      assert.strictEqual(res.data.data.user.platformRole, 'USER');
      tenantAdminToken = res.data.data.accessToken;
    });

    // -------------------------------------------------------------------------
    // TEST 5: Tenant Admin /me Context & Scoping
    // -------------------------------------------------------------------------
    await test('Tenant Admin GET /me returns TENANT_ADMIN portal & school info', async () => {
      const res = await makeRequest('GET', '/api/v1/auth/me', null, tenantAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      assert.strictEqual(res.data.data.portalType, 'TENANT_ADMIN');
      assert.strictEqual(res.data.data.tenantName, 'SchoolOS Demo Academy');
      assert.strictEqual(res.data.data.schoolName, 'Demo Academy Main Campus');
      assert.ok(res.data.data.roles.includes('TENANT_ADMIN'));
    });

    // -------------------------------------------------------------------------
    // TEST 6: Tenant Admin Workspaces Discovery
    // -------------------------------------------------------------------------
    await test('Tenant Admin GET /workspaces discovers scoped tenant schools (not platform root)', async () => {
      const res = await makeRequest('GET', '/api/v1/auth/workspaces', null, tenantAdminToken);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
      const workspaces = res.data.data;
      assert.ok(!workspaces.some(w => w.type === 'PLATFORM'), 'Tenant admin must NOT have PLATFORM workspace');
      const tenantWorkspace = workspaces.find(w => w.slug === 'demo-academy');
      assert.ok(tenantWorkspace, 'Must have demo-academy tenant workspace');
      assert.strictEqual(tenantWorkspace.schools.length, 1);
      assert.strictEqual(tenantWorkspace.schools[0].code, 'DEMO-MAIN');
    });

    // -------------------------------------------------------------------------
    // TEST 7: Invalid Credentials Rejection
    // -------------------------------------------------------------------------
    await test('Invalid password returns HTTP 401 Unauthorized', async () => {
      const res = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'admin@schoolos.test',
        password: 'WrongPassword999!'
      });
      assert.strictEqual(res.status, 401);
      assert.strictEqual(res.data.message, 'Invalid email or password');
    });

    // -------------------------------------------------------------------------
    // TEST 8: Suspended User Rejection
    // -------------------------------------------------------------------------
    await test('Suspended account login is rejected with HTTP 401', async () => {
      const res = await makeRequest('POST', '/api/v1/auth/login', {
        email: 'suspended@schoolos.test',
        password: 'Password123!'
      });
      assert.strictEqual(res.status, 401);
      assert.ok(res.data.message.includes('suspended'));
    });

    // -------------------------------------------------------------------------
    // TEST 9: Unauthenticated Protected Route Access
    // -------------------------------------------------------------------------
    await test('GET /me without Bearer token returns HTTP 401', async () => {
      const res = await makeRequest('GET', '/api/v1/auth/me');
      assert.strictEqual(res.status, 401);
    });

    // -------------------------------------------------------------------------
    // TEST 10: Secure Logout
    // -------------------------------------------------------------------------
    await test('POST /logout returns HTTP 200 success', async () => {
      const res = await makeRequest('POST', '/api/v1/auth/logout');
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.success, true);
    });

    console.log(`\n===============================================================`);
    console.log(`ALL ${passed}/${total} AUTH & IDENTITY E2E TESTS PASSED!`);
    console.log(`===============================================================\n`);

  } finally {
    if (serverProcess) {
      serverProcess.kill();
    }
  }
}

runTests().then(() => process.exit(0)).catch((err) => {
  if (serverProcess) serverProcess.kill();
  console.error('\nE2E SUITE FAILED:', err);
  process.exit(1);
});
