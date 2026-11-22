/**
 * SchoolOS Database Test Safety Interlock & Client Factory
 * Enforces strict fail-closed isolation targeting ONLY schoolos_v2_test
 */

const assert = require('assert');
const { PrismaClient } = require('../dist/index.js');

function createIsolatedTestClient(expectedDbName = 'schoolos_v2_test') {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.trim() === '') {
    console.error('\n[CRITICAL SAFETY GATE] Missing DATABASE_URL environment variable.');
    console.error('Database tests require an explicit DATABASE_URL pointing to the disposable test database.\n');
    process.exit(1);
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (err) {
    console.error('\n[CRITICAL SAFETY GATE] Malformed DATABASE_URL:', err.message);
    process.exit(1);
  }

  const targetDb = parsed.pathname.replace(/^\//, '');
  if (targetDb !== expectedDbName) {
    console.error(`\n[CRITICAL SAFETY GATE] Refusing to execute tests against database '${targetDb}'.`);
    console.error(`Tests are strictly restricted to disposable target '${expectedDbName}'.\n`);
    process.exit(1);
  }

  const prisma = new PrismaClient({
    datasources: {
      db: {
        url: rawUrl
      }
    }
  });

  return { prisma, targetDb, hostname: parsed.hostname, port: parsed.port || '5432' };
}

function createTestMaintenanceClient(optionsOrExpectedDb = 'schoolos_v2_test') {
  let expectedDbName = 'schoolos_v2_test';
  let explicitHost = null;
  let explicitPort = null;
  let required = false;

  if (typeof optionsOrExpectedDb === 'string') {
    expectedDbName = optionsOrExpectedDb;
  } else if (typeof optionsOrExpectedDb === 'object' && optionsOrExpectedDb !== null) {
    if (optionsOrExpectedDb.expectedDbName) expectedDbName = optionsOrExpectedDb.expectedDbName;
    if (optionsOrExpectedDb.expectedHost) explicitHost = optionsOrExpectedDb.expectedHost;
    if (optionsOrExpectedDb.expectedPort) explicitPort = String(optionsOrExpectedDb.expectedPort);
    if (optionsOrExpectedDb.required !== undefined) required = optionsOrExpectedDb.required;
  }

  // Derive expected host from explicit option, TEST_DB_HOST, or DATABASE_URL
  let expectedHost = explicitHost || process.env.TEST_DB_HOST;
  if (!expectedHost && process.env.DATABASE_URL) {
    try {
      expectedHost = new URL(process.env.DATABASE_URL).hostname;
    } catch (_) {}
  }
  if (!expectedHost) {
    expectedHost = '127.0.0.1'; // Only loopback fallback allowed
  }

  // Derive expected port from explicit option, TEST_DB_PORT, or DATABASE_URL
  let expectedPort = explicitPort || process.env.TEST_DB_PORT;
  if (!expectedPort && process.env.DATABASE_URL) {
    try {
      const dbUrl = new URL(process.env.DATABASE_URL);
      if (dbUrl.port) {
        expectedPort = dbUrl.port;
      }
    } catch (_) {}
  }

  // Support environment-level required enforcement
  if (process.env.TEST_MAINTENANCE_REQUIRED === 'true' || process.env.TEST_MAINTENANCE_REQUIRED === '1') {
    required = true;
  }

  const rawUrl = process.env.TEST_MAINTENANCE_URL;
  if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.trim() === '') {
    if (required) {
      console.error('\n[CRITICAL SAFETY GATE] Missing TEST_MAINTENANCE_URL environment variable.');
      console.error('Privileged fixture cleanup requires an explicit TEST_MAINTENANCE_URL in hardened database mode.\n');
      process.exit(1);
    }
    return { maintPrisma: null, targetDb: null, hostname: null, port: null };
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch (err) {
    console.error('\n[CRITICAL SAFETY GATE] Malformed TEST_MAINTENANCE_URL:', err.message);
    process.exit(1);
  }

  // FAIL CLOSED on missing expected port: Never silently assume 5432!
  if (!expectedPort) {
    console.error('\n[CRITICAL SAFETY GATE] Missing expected test port configuration.');
    console.error('Neither options.expectedPort, TEST_DB_PORT, nor DATABASE_URL specified an expected target port.');
    console.error('Refusing to connect maintenance client without unambiguous port verification.\n');
    process.exit(1);
  }

  // 1. Strict Protocol Validation
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    console.error(`\n[CRITICAL SAFETY GATE] Invalid protocol '${parsed.protocol}' in TEST_MAINTENANCE_URL. Expected 'postgresql:' or 'postgres:'.\n`);
    process.exit(1);
  }

  // 2. Strict Database Name Validation
  const targetDb = parsed.pathname.replace(/^\//, '');
  const forbiddenPatterns = ['prod', 'production', 'schoolos_v2_dev', 'schoolos_dev', 'schoolos_v2'];
  if (targetDb !== expectedDbName || forbiddenPatterns.includes(targetDb.toLowerCase())) {
    console.error(`\n[CRITICAL SAFETY GATE] Refusing maintenance connection to database '${targetDb}'.`);
    console.error(`Maintenance connection is strictly restricted to disposable target '${expectedDbName}'.\n`);
    process.exit(1);
  }

  // 3. Strict Host Validation (Local Test Boundaries Only)
  const actualHost = parsed.hostname.toLowerCase();
  const ALLOWED_TEST_HOSTS = ['localhost', '127.0.0.1', '::1'];
  if (!ALLOWED_TEST_HOSTS.includes(actualHost)) {
    console.error(`\n[CRITICAL SAFETY GATE] Refusing maintenance connection to non-local host '${parsed.hostname}'.`);
    console.error(`Maintenance connection is strictly restricted to local test hosts ('localhost', '127.0.0.1', '::1').\n`);
    process.exit(1);
  }

  const normalizeHost = (h) => (h === 'localhost' || h === '127.0.0.1' || h === '::1' ? 'loopback' : h);
  const normalizedActualHost = normalizeHost(actualHost);
  const normalizedExpectedHost = normalizeHost(expectedHost.toLowerCase());

  if (normalizedActualHost !== normalizedExpectedHost) {
    console.error(`\n[CRITICAL SAFETY GATE] Refusing maintenance connection to unexpected host '${parsed.hostname}'.`);
    console.error(`Expected test database host '${expectedHost}'.\n`);
    process.exit(1);
  }

  // 4. Strict Port Validation
  const actualPort = parsed.port || '5432';
  if (String(actualPort) !== String(expectedPort)) {
    console.error(`\n[CRITICAL SAFETY GATE] Refusing maintenance connection on unexpected port '${actualPort}'.`);
    console.error(`Expected test database port '${expectedPort}'.\n`);
    process.exit(1);
  }

  const maintPrisma = new PrismaClient({
    datasources: {
      db: {
        url: rawUrl
      }
    }
  });

  return { maintPrisma, targetDb, hostname: parsed.hostname, port: actualPort };
}

async function verifyLiveTargetConnection(prisma, expectedDbName = 'schoolos_v2_test') {
  try {
    const result = await prisma.$queryRawUnsafe('SELECT current_database();');
    const liveDb = result && result[0] ? result[0].current_database : null;
    if (liveDb !== expectedDbName) {
      console.error(`\n[CRITICAL SAFETY GATE] Live database is '${liveDb}', expected '${expectedDbName}'. Aborting.\n`);
      await prisma.$disconnect();
      process.exit(1);
    }
    return liveDb;
  } catch (err) {
    console.error('\n[CRITICAL SAFETY GATE] Failed to verify live database identity:', err.message);
    await prisma.$disconnect();
    process.exit(1);
  }
}

async function assertMaintenanceOrOwner(prisma, maintPrisma, sampleTable = 'tenants') {
  if (maintPrisma) return;
  try {
    const res = await prisma.$queryRawUnsafe(`
      SELECT (pg_catalog.pg_get_userbyid(relowner) = current_user) as is_owner
      FROM pg_class
      WHERE relname = '${sampleTable}'
      LIMIT 1;
    `);
    if (!res || !res[0] || !res[0].is_owner) {
      throw new Error(`[CRITICAL SAFETY GATE] Missing TEST_MAINTENANCE_URL: Privileged fixture cleanup requires maintenance credentials under hardened least-privilege database mode.`);
    }
  } catch (err) {
    if (err.message.includes('CRITICAL SAFETY GATE')) throw err;
    throw new Error(`[CRITICAL SAFETY GATE] Missing TEST_MAINTENANCE_URL: Privileged fixture cleanup requires maintenance credentials under hardened least-privilege database mode (${err.message}).`);
  }
}

module.exports = {
  createIsolatedTestClient,
  createTestMaintenanceClient,
  verifyLiveTargetConnection,
  assertMaintenanceOrOwner
};
