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

module.exports = {
  createIsolatedTestClient,
  verifyLiveTargetConnection
};
