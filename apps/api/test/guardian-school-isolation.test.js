/**
 * Guardian Cross-School Isolation & Repository Scoping Regression Suite (Step 4.4)
 * Verifies that guardian queries are strictly scoped to the authorized school
 * and never leak guardians across schools in the same tenant.
 */

const assert = require('assert');
const path = require('path');
const { db } = require('@schoolos/database');

const { StudentsRepository } = require('../dist/modules/students/repositories/students.repository.js');

async function runGuardianIsolationTests() {
  console.log('================================================================================');
  console.log('  RUNNING GUARDIAN CROSS-SCHOOL ISOLATION & SCOPING REGRESSION TESTS (STEP 4.4)');
  console.log('================================================================================\n');

  let passed = 0;
  let total = 0;

  async function test(name, fn) {
    total++;
    try {
      await fn();
      console.log(`  ✓ Test ${total}: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ✗ Test ${total}: ${name}`);
      console.error(`    Error: ${err.message}\n`);
      throw err;
    }
  }

  const repo = new StudentsRepository();

  const GREENFIELD_SCHOOL_ID = '757ce8b2-a80a-4078-86df-6472c39fdabd';
  const SOAT_SCHOOL_ID = '5f4e4ba5-ca03-4206-88f2-940b17b83b25';

  const gfaSchool = await db.school.findUnique({ where: { id: GREENFIELD_SCHOOL_ID } });
  const soatSchool = await db.school.findUnique({ where: { id: SOAT_SCHOOL_ID } });

  assert(gfaSchool, 'Greenfield school record must exist');
  assert(soatSchool, 'SOAT school record must exist');
  assert.strictEqual(gfaSchool.tenantId, soatSchool.tenantId, 'Both schools must share the same staging tenant');
  const TENANT_ID = gfaSchool.tenantId;

  // ---------------------------------------------------------------------------
  // TEST 1: SOAT GUARDIAN SCOPING (SHOWS USER-REGISTERED GUARDIANS, ZERO GREENFIELD LEAKAGE)
  // ---------------------------------------------------------------------------
  await test('SOAT returns user-registered guardians without leaking Greenfield guardians', async () => {
    const res = await repo.findGuardians(TENANT_ID, SOAT_SCHOOL_ID, undefined, 0, 50);
    assert.strictEqual(typeof res.total, 'number');
    // SOAT currently has the 2 user-registered guardians (Ibrahim Bello, Omolara Awoyemi)
    assert(res.total >= 2, 'SOAT total must include the user-registered guardians');
    assert.strictEqual(Array.isArray(res.items), true);
    for (const g of res.items) {
      // Must not belong to greenfield.test
      assert(!g.email || !g.email.toLowerCase().includes('greenfield.test'), `Guardian ${g.id} has greenfield.test email`);
      // Must not be linked to any other school
      for (const sg of g.students) {
        assert.strictEqual(sg.schoolId, SOAT_SCHOOL_ID, 'Linked student must belong to SOAT');
      }
    }
  });

  // ---------------------------------------------------------------------------
  // TEST 2: GREENFIELD RETAINS ITS CORRECTLY SCOPED GUARDIAN COUNT
  // ---------------------------------------------------------------------------
  await test('Greenfield retains its 145 guardians without data loss', async () => {
    const res = await repo.findGuardians(TENANT_ID, GREENFIELD_SCHOOL_ID, undefined, 0, 50);
    assert.strictEqual(res.total, 145, `Greenfield total must equal expected count (145)`);
    assert.strictEqual(res.items.length, 50, 'Page 1 items length must match pageSize');
  });

  // ---------------------------------------------------------------------------
  // TEST 3: CROSS-SCHOOL ISOLATION ON RETURNED RECORDS AND RELATIONS
  // ---------------------------------------------------------------------------
  await test('Every linked guardian returned in Greenfield is linked only to Greenfield students', async () => {
    const res = await repo.findGuardians(TENANT_ID, GREENFIELD_SCHOOL_ID, undefined, 0, 50);
    for (const g of res.items) {
      for (const sg of g.students) {
        assert.strictEqual(sg.schoolId, GREENFIELD_SCHOOL_ID, 'StudentGuardian schoolId must match Greenfield');
        assert.strictEqual(sg.student.schoolId, GREENFIELD_SCHOOL_ID, 'Student schoolId must match Greenfield');
      }
    }
  });

  // ---------------------------------------------------------------------------
  // TEST 4: SIBLING / MULTI-STUDENT UNIQUENESS (NO DUPLICATE GUARDIAN ROWS)
  // ---------------------------------------------------------------------------
  await test('Guardians linked to multiple students are deduplicated in count and items', async () => {
    const res = await repo.findGuardians(TENANT_ID, GREENFIELD_SCHOOL_ID, undefined, 0, 100);
    const seenIds = new Set();
    for (const g of res.items) {
      assert(!seenIds.has(g.id), `Guardian ${g.id} appears multiple times in items list`);
      seenIds.add(g.id);
    }
    const totalStudentGuardians = await db.studentGuardian.count({
      where: { schoolId: GREENFIELD_SCHOOL_ID },
    });
    assert(res.total < totalStudentGuardians, `Unique guardians (${res.total}) must be less than total links (${totalStudentGuardians})`);
  });

  // ---------------------------------------------------------------------------
  // TEST 5: SEARCH FILTERING IS PROPERLY SCOPED TO TARGET SCHOOL
  // ---------------------------------------------------------------------------
  await test('Search query filters within school scope (matches in Greenfield, matches user guardian in SOAT)', async () => {
    const greenfieldSearch = await repo.findGuardians(TENANT_ID, GREENFIELD_SCHOOL_ID, 'Parent', 0, 10);
    assert(greenfieldSearch.total > 0, 'Search for common name in Greenfield should return positive matches');

    const soatSearchBello = await repo.findGuardians(TENANT_ID, SOAT_SCHOOL_ID, 'Bello', 0, 10);
    assert.strictEqual(soatSearchBello.total, 1, 'Search for Bello in SOAT must return 1 match');
    assert.strictEqual(soatSearchBello.items[0].lastName, 'Bello');

    const soatSearchGfa = await repo.findGuardians(TENANT_ID, SOAT_SCHOOL_ID, 'unlinked_test', 0, 10);
    assert.strictEqual(soatSearchGfa.total, 0, 'Greenfield mock search in SOAT must return 0');
  });

  // ---------------------------------------------------------------------------
  // TEST 6: REQUIRED schoolId SIGNATURE ENFORCEMENT
  // ---------------------------------------------------------------------------
  await test('findGuardians requires schoolId as second argument', async () => {
    assert.strictEqual(repo.findGuardians.length >= 2, true, 'findGuardians must accept at least 2 required arguments');
  });

  console.log(`\nAll ${passed}/${total} Guardian Cross-School Isolation tests passed successfully!`);
}

runGuardianIsolationTests()
  .catch((err) => {
    console.error('\nTests failed:', err);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
