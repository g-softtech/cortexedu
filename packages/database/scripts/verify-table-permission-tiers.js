/**
 * SchoolOS v2 - Database Permission-Tier Enforcement Verification
 * 
 * Verifies that all PostgreSQL application tables in schema 'public'
 * strictly conform to their authoritative classification in table-permission-tiers.json.
 * 
 * Requirements:
 * 1. Inventories all application tables in schema 'public'.
 * 2. Asserts every table has an authoritative tier classification (Tier 0, 1, 2, or 3).
 * 3. Fails if any migration introduces an unclassified table.
 * 4. Checks actual PostgreSQL privileges for role 'schoolos' against its declared tier:
 *    - Tier 0: NONE (quarantined migration metadata)
 *    - Tier 1: SELECT, INSERT only (immutable ledgers/audit logs; UPDATE/DELETE denied)
 *    - Tier 2: SELECT, INSERT, UPDATE only (domain entities; hard DELETE denied)
 *    - Tier 3: SELECT, INSERT, UPDATE, DELETE (relational junctions/configs)
 * 5. Fails on excessive or insufficient runtime privileges.
 * 6. Asserts zero unexpected runtime privileges (TRUNCATE, REFERENCES, TRIGGER = false).
 * 7. Asserts zero PUBLIC role privilege leakage (all PUBLIC privileges = false).
 * 8. Fails closed if connection or required configuration is missing.
 */

const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('../dist/index.js');

// 1. Connection configuration and safety check
const rawUrl = process.env.DATABASE_URL;
if (!rawUrl || typeof rawUrl !== 'string' || rawUrl.trim() === '') {
  console.error('\n[CRITICAL SAFETY GATE] Missing DATABASE_URL environment variable.');
  console.error('Permission-tier verification requires an explicit DATABASE_URL pointing to the verified test database.\n');
  process.exit(1);
}

let parsedUrl;
try {
  parsedUrl = new URL(rawUrl);
} catch (err) {
  console.error('\n[CRITICAL SAFETY GATE] Malformed DATABASE_URL:', err.message);
  process.exit(1);
}

// 1.1 Database name validation (Exact allowlist: strictly permit ONLY schoolos_v2_test or schoolos_v2_staging)
const targetDb = parsedUrl.pathname.replace(/^\//, '');
const allowedDbs = ['schoolos_v2_test', 'schoolos_v2_staging'];
const expectedDb = process.env.EXPECTED_DB_NAME || 'schoolos_v2_test';
if (!allowedDbs.includes(targetDb) || targetDb !== expectedDb) {
  console.error(`\n[CRITICAL SAFETY GATE] Refusing to verify permissions against database '${targetDb}'.`);
  console.error('Verification is strictly allowlisted to target databases "schoolos_v2_test" and "schoolos_v2_staging".');
  console.error('Frozen development database and all other databases are non-verifiable.\n');
  process.exit(1);
}

// 1.2 Explicit expected port validation
// The database-name check alone is insufficient because schoolos_v2_test also exists on protected port 5432!
const expectedPort = process.env.EXPECTED_DB_PORT || process.env.TEST_DB_PORT;
if (!expectedPort || typeof expectedPort !== 'string' || expectedPort.trim() === '') {
  console.error('\n[CRITICAL SAFETY GATE] Missing explicit expected port configuration (EXPECTED_DB_PORT or TEST_DB_PORT).');
  console.error('Refusing to connect without unambiguous expected port specification.');
  console.error('The database name alone is insufficient because schoolos_v2_test also exists on protected port 5432.\n');
  process.exit(1);
}

// 1.3 Actual port validation against expected port
const actualPort = parsedUrl.port || '5432';
if (actualPort !== expectedPort.trim()) {
  console.error(`\n[CRITICAL SAFETY GATE] Connection port mismatch.`);
  console.error(`DATABASE_URL targets port '${actualPort}', but expected port is '${expectedPort}'.`);
  console.error('Refusing to connect to unexpected port.\n');
  process.exit(1);
}

// 1.4 Controlled port 5432 safety boundary (rejected by default)
const allowPort5432 = process.env.ALLOW_PORT_5432_VERIFICATION === 'true';
if (actualPort === '5432' || expectedPort.trim() === '5432') {
  if (!allowPort5432) {
    console.error(`\n[CRITICAL SAFETY GATE] Refusing to connect to protected cluster port 5432 by default.`);
    console.error('Port 5432 is protected against accidental execution and verification.');
    console.error('To verify schoolos_v2_test on port 5432, you must set ALLOW_PORT_5432_VERIFICATION=true');
    console.error('together with explicit EXPECTED_DB_PORT=5432 and EXPECTED_DB_NAME=schoolos_v2_test.\n');
    process.exit(1);
  }
}

// 1.5 Localhost loopback validation
const targetHost = parsedUrl.hostname;
if (targetHost !== '127.0.0.1' && targetHost !== 'localhost') {
  console.error(`\n[CRITICAL SAFETY GATE] Refusing to connect to external host '${targetHost}'.`);
  console.error('Verification is strictly restricted to local loopback test instances.\n');
  process.exit(1);
}

// 2. Load authoritative tier classification
const tiersConfigPath = path.resolve(__dirname, '../table-permission-tiers.json');
if (!fs.existsSync(tiersConfigPath)) {
  console.error(`\n[FATAL] Authoritative tier classification file not found at: ${tiersConfigPath}\n`);
  process.exit(1);
}

let authoritativeConfig;
try {
  authoritativeConfig = JSON.parse(fs.readFileSync(tiersConfigPath, 'utf8'));
} catch (err) {
  console.error('\n[FATAL] Failed to parse table-permission-tiers.json:', err.message);
  process.exit(1);
}

const tierRegistry = authoritativeConfig.tables || {};

async function runVerification() {
  console.log('========================================================================');
  console.log(`  SCHOOLOS v2 DATABASE PERMISSION-TIER VERIFICATION`);
  console.log(`  Target Database: ${targetDb} on ${parsedUrl.hostname}:${parsedUrl.port || '5432'}`);
  console.log('========================================================================\n');

  const prisma = new PrismaClient({
    datasources: {
      db: {
        url: rawUrl
      }
    }
  });

  try {
    // 3. Query PostgreSQL catalog for all tables and their actual privileges
    const rows = await prisma.$queryRawUnsafe(`
      SELECT
        c.relname,
        has_table_privilege('schoolos', c.oid, 'SELECT') AS can_select,
        has_table_privilege('schoolos', c.oid, 'INSERT') AS can_insert,
        has_table_privilege('schoolos', c.oid, 'UPDATE') AS can_update,
        has_table_privilege('schoolos', c.oid, 'DELETE') AS can_delete,
        has_table_privilege('schoolos', c.oid, 'TRUNCATE') AS can_truncate,
        has_table_privilege('schoolos', c.oid, 'REFERENCES') AS can_references,
        has_table_privilege('schoolos', c.oid, 'TRIGGER') AS can_trigger,
        has_table_privilege('public', c.oid, 'SELECT') AS public_select,
        has_table_privilege('public', c.oid, 'INSERT') AS public_insert,
        has_table_privilege('public', c.oid, 'UPDATE') AS public_update,
        has_table_privilege('public', c.oid, 'DELETE') AS public_delete,
        has_table_privilege('public', c.oid, 'TRUNCATE') AS public_truncate,
        has_table_privilege('public', c.oid, 'REFERENCES') AS public_references,
        has_table_privilege('public', c.oid, 'TRIGGER') AS public_trigger
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
      ORDER BY c.relname;
    `);

    if (!rows || rows.length === 0) {
      console.error('\n[FATAL] No application tables found in schema "public". Verification cannot validate an empty schema.\n');
      process.exit(1);
    }

    const unclassified = [];
    const privilegeViolations = [];
    const publicLeakages = [];
    const unintendedPrivileges = [];

    const auditedTableNames = new Set();
    let tier0Count = 0;
    let tier1Count = 0;
    let tier2Count = 0;
    let tier3Count = 0;

    for (const r of rows) {
      const tableName = r.relname;
      auditedTableNames.add(tableName);

      // Check 1: Authoritative classification check
      if (!(tableName in tierRegistry)) {
        unclassified.push(tableName);
        continue;
      }

      const entry = tierRegistry[tableName];
      const tier = entry.tier;

      if (tier === 0) tier0Count++;
      else if (tier === 1) tier1Count++;
      else if (tier === 2) tier2Count++;
      else if (tier === 3) tier3Count++;

      // Check 2: Actual vs Expected runtime privileges
      const actual = {
        SELECT: Boolean(r.can_select),
        INSERT: Boolean(r.can_insert),
        UPDATE: Boolean(r.can_update),
        DELETE: Boolean(r.can_delete)
      };

      const expected = {
        SELECT: tier >= 1,
        INSERT: tier >= 1,
        UPDATE: tier >= 2,
        DELETE: tier === 3
      };

      const mismatches = [];
      for (const priv of ['SELECT', 'INSERT', 'UPDATE', 'DELETE']) {
        if (actual[priv] !== expected[priv]) {
          const type = actual[priv] && !expected[priv] ? 'EXCESSIVE (Forbidden)' : 'INSUFFICIENT (Missing)';
          mismatches.push(`${priv}: ${type}`);
        }
      }

      if (mismatches.length > 0) {
        privilegeViolations.push({
          table: tableName,
          tier: `Tier ${tier}`,
          expected: Object.keys(expected).filter(k => expected[k]).join(', ') || 'NONE',
          actual: Object.keys(actual).filter(k => actual[k]).join(', ') || 'NONE',
          details: mismatches.join('; ')
        });
      }

      // Check 3: Unexpected runtime privileges
      const unexpected = [];
      if (r.can_truncate) unexpected.push('TRUNCATE');
      if (r.can_references) unexpected.push('REFERENCES');
      if (r.can_trigger) unexpected.push('TRIGGER');
      if (unexpected.length > 0) {
        unintendedPrivileges.push({
          table: tableName,
          tier: `Tier ${tier}`,
          unintended: unexpected.join(', ')
        });
      }

      // Check 4: Public role leakage check
      const pubPrivs = [];
      if (r.public_select) pubPrivs.push('SELECT');
      if (r.public_insert) pubPrivs.push('INSERT');
      if (r.public_update) pubPrivs.push('UPDATE');
      if (r.public_delete) pubPrivs.push('DELETE');
      if (r.public_truncate) pubPrivs.push('TRUNCATE');
      if (r.public_references) pubPrivs.push('REFERENCES');
      if (r.public_trigger) pubPrivs.push('TRIGGER');
      if (pubPrivs.length > 0) {
        publicLeakages.push({
          table: tableName,
          leakedToPublic: pubPrivs.join(', ')
        });
      }
    }

    // Check 5: Tables in registry missing from database
    const missingFromDb = Object.keys(tierRegistry).filter(t => !auditedTableNames.has(t));

    // Summary Report
    console.log(`Audited ${rows.length} application tables in schema public:`);
    console.log(`  - Tier 0 (Quarantined Metadata): ${tier0Count} tables`);
    console.log(`  - Tier 1 (Append-Only Ledgers):   ${tier1Count} tables`);
    console.log(`  - Tier 2 (Domain Read-Write):     ${tier2Count} tables`);
    console.log(`  - Tier 3 (Full DML Join/Config):  ${tier3Count} tables\n`);

    let failed = false;

    if (unclassified.length > 0) {
      failed = true;
      console.error(`[VIOLATION 1] UNCLASSIFIED APPLICATION TABLES DETECTED (${unclassified.length}):`);
      console.error('Every table must be explicitly registered in table-permission-tiers.json with an assigned tier.');
      unclassified.forEach(t => console.error(`  ✗ "${t}" is not registered in table-permission-tiers.json`));
      console.error('');
    }

    if (privilegeViolations.length > 0) {
      failed = true;
      console.error(`[VIOLATION 2] RUNTIME PERMISSION TIER MISMATCHES DETECTED (${privilegeViolations.length}):`);
      console.table(privilegeViolations);
      console.error('');
    }

    if (unintendedPrivileges.length > 0) {
      failed = true;
      console.error(`[VIOLATION 3] UNINTENDED PRIVILEGES GRANTED TO RUNTIME ROLE (${unintendedPrivileges.length}):`);
      console.table(unintendedPrivileges);
      console.error('');
    }

    if (publicLeakages.length > 0) {
      failed = true;
      console.error(`[VIOLATION 4] PRIVILEGE LEAKAGE TO PSEUDO-ROLE PUBLIC DETECTED (${publicLeakages.length}):`);
      console.table(publicLeakages);
      console.error('');
    }

    if (missingFromDb.length > 0) {
      console.warn(`[WARNING] ${missingFromDb.length} tables registered in table-permission-tiers.json not found in database:`);
      missingFromDb.forEach(t => console.warn(`  ! "${t}"`));
      console.warn('');
    }

    if (failed) {
      console.error('========================================================================');
      console.error('  VERIFICATION RESULT: FAILED (Permission-tier violations detected)');
      console.error('========================================================================\n');
      process.exit(1);
    } else {
      console.log('========================================================================');
      console.log('  VERIFICATION RESULT: PASSED (100% of tables match authoritative tiers)');
      console.log('========================================================================\n');
      process.exit(0);
    }

  } finally {
    await prisma.$disconnect();
  }
}

runVerification().catch(err => {
  console.error('\n[FATAL] Verification execution error:', err.message);
  process.exit(1);
});
