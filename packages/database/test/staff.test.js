/**
 * SchoolOS Staff Profiles, Campus Allocations & Employment Cycles Integrity Test Suite (Step 5C)
 * Targets dedicated disposable test database: schoolos_v2_test
 */

const assert = require('assert');
const { 
  Gender, 
  StaffStatus, 
  StaffType, 
  TenantStatus, 
  SchoolStatus, 
  AuditAction 
} = require('../dist/index.js');
const { createIsolatedTestClient, createTestMaintenanceClient, verifyLiveTargetConnection } = require('./test-helper.js');

const { prisma, targetDb } = createIsolatedTestClient('schoolos_v2_test');
const { maintPrisma } = createTestMaintenanceClient('schoolos_v2_test');

let passed = 0;
let total = 0;

async function test(name, fn) {
  total++;
  try {
    await fn();
    console.log(`  ✓ [${total}] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗ [${total}] ${name}`);
    console.error('    Error:', err.message);
    throw err;
  }
}

async function runStaffTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting SchoolOS Staff & Allocations Integrity Tests on verified target: ${targetDb}...\n`);

  // Shared test fixture tracking for clean leaf-to-root teardown
  const tracked = {
    tenantIds: [],
    schoolIds: [],
    campusIds: [],
    staffProfileIds: [],
    allocationIds: [],
    historyIds: [],
    userIds: [],
  };

  try {
    // -------------------------------------------------------------------------
    // Shared Base Fixture Setup: Tenant A with 2 Schools & Campuses; Tenant B
    // -------------------------------------------------------------------------
    const tenantA = await prisma.tenant.upsert({
      where: { slug: 'staff-test-org' },
      update: {},
      create: {
        name: 'Staff Test Trust',
        slug: 'staff-test-org',
        status: TenantStatus.ACTIVE,
      }
    });
    tracked.tenantIds.push(tenantA.id);

    const tenantB = await prisma.tenant.upsert({
      where: { slug: 'other-staff-org' },
      update: {},
      create: {
        name: 'Other Staff Trust',
        slug: 'other-staff-org',
        status: TenantStatus.ACTIVE,
      }
    });
    tracked.tenantIds.push(tenantB.id);

    const schoolA = await prisma.school.upsert({
      where: { tenantId_code: { tenantId: tenantA.id, code: 'STF-SCH-A' } },
      update: {},
      create: {
        tenantId: tenantA.id,
        name: 'Staff High School A',
        code: 'STF-SCH-A',
        status: SchoolStatus.ACTIVE,
      }
    });
    tracked.schoolIds.push(schoolA.id);

    const schoolB = await prisma.school.upsert({
      where: { tenantId_code: { tenantId: tenantA.id, code: 'STF-SCH-B' } },
      update: {},
      create: {
        tenantId: tenantA.id,
        name: 'Staff High School B',
        code: 'STF-SCH-B',
        status: SchoolStatus.ACTIVE,
      }
    });
    tracked.schoolIds.push(schoolB.id);

    const campusA1 = await prisma.campus.upsert({
      where: { schoolId_code: { schoolId: schoolA.id, code: 'CAMP-A1' } },
      update: {},
      create: {
        tenantId: tenantA.id,
        schoolId: schoolA.id,
        name: 'Campus A1 Main',
        code: 'CAMP-A1',
        status: SchoolStatus.ACTIVE,
      }
    });
    tracked.campusIds.push(campusA1.id);

    const campusB1 = await prisma.campus.upsert({
      where: { schoolId_code: { schoolId: schoolB.id, code: 'CAMP-B1' } },
      update: {},
      create: {
        tenantId: tenantA.id,
        schoolId: schoolB.id,
        name: 'Campus B1 Annex',
        code: 'CAMP-B1',
        status: SchoolStatus.ACTIVE,
      }
    });
    tracked.campusIds.push(campusB1.id);

    // -------------------------------------------------------------------------
    // TEST 1: StaffProfile & Primary Campus Creation via Composite FK
    // -------------------------------------------------------------------------
    let staff1;
    await test('StaffProfile & Primary Campus Creation with Composite FK and default cycle', async () => {
      staff1 = await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          primaryCampusId: campusA1.id,
          staffNumber: 'STF-SCH-A/2026/0001',
          firstName: 'Chinedu',
          lastName: 'Eze',
          gender: Gender.MALE,
          dateOfBirth: new Date('1988-05-14T00:00:00.000Z'),
          joiningDate: new Date('2026-09-01T00:00:00.000Z'),
          phone: '+2348039991111',
          email: 'chinedu.eze@staff-test.test',
          staffType: StaffType.TEACHING,
          status: StaffStatus.ACTIVE,
        }
      });
      tracked.staffProfileIds.push(staff1.id);

      assert.ok(staff1.id, 'StaffProfile ID must be generated');
      assert.strictEqual(staff1.currentCycle, 1, 'Default employment cycle must be 1');
      assert.strictEqual(staff1.status, StaffStatus.ACTIVE);
      assert.strictEqual(staff1.primaryCampusId, campusA1.id);
      assert.strictEqual(staff1.staffNumber, 'STF-SCH-A/2026/0001');
    });

    // -------------------------------------------------------------------------
    // TEST 2: Cross-Tenant StaffProfile Rejection via Composite FK
    // -------------------------------------------------------------------------
    await test('Composite FK rejects StaffProfile with mismatched Tenant and School', async () => {
      let threw = false;
      try {
        await prisma.staffProfile.create({
          data: {
            tenantId: tenantB.id, // Mismatched tenant!
            schoolId: schoolA.id, // School belongs to Tenant A
            primaryCampusId: campusA1.id,
            staffNumber: 'STF-SCH-A/2026/9991',
            firstName: 'Mismatched',
            lastName: 'TenantStaff',
            gender: Gender.FEMALE,
            dateOfBirth: new Date('1990-01-01T00:00:00.000Z'),
            joiningDate: new Date('2026-09-01T00:00:00.000Z'),
            status: StaffStatus.ACTIVE,
          }
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.message.includes('Foreign key constraint failed') || 
          err.message.includes('staff_profiles_tenantId_schoolId_fkey') || 
          err.code === 'P2003',
          'Must fail foreign key constraint'
        );
      }
      assert.ok(threw, 'Must reject cross-tenant staff profile creation');
    });

    // -------------------------------------------------------------------------
    // TEST 3: Cross-School Primary Campus Allocation Rejection via Composite FK
    // -------------------------------------------------------------------------
    await test('Composite FK rejects StaffProfile with primary campus from another school', async () => {
      let threw = false;
      try {
        await prisma.staffProfile.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id, // School A
            primaryCampusId: campusB1.id, // Belongs to School B!
            staffNumber: 'STF-SCH-A/2026/9992',
            firstName: 'Cross',
            lastName: 'CampusStaff',
            gender: Gender.FEMALE,
            dateOfBirth: new Date('1992-03-20T00:00:00.000Z'),
            status: StaffStatus.ACTIVE,
          }
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.message.includes('Foreign key constraint failed') || 
          err.message.includes('staff_profiles_tenantId_schoolId_primaryCampusId_fkey') || 
          err.code === 'P2003',
          'Must fail composite campus foreign key constraint'
        );
      }
      assert.ok(threw, 'Must reject primary campus from another school');
    });

    // -------------------------------------------------------------------------
    // TEST 4: Cross-School Multi-Campus Secondary Allocation Rejection via Composite FK
    // -------------------------------------------------------------------------
    await test('Composite FK rejects secondary StaffCampusAllocation from another school', async () => {
      let threw = false;
      try {
        await prisma.staffCampusAllocation.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id, // Staff is in School A
            staffProfileId: staff1.id,
            campusId: campusB1.id, // Belongs to School B!
            roleTitle: 'Visiting Subject Teacher',
            isPrimary: false,
          }
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.message.includes('Foreign key constraint failed') || 
          err.message.includes('staff_campus_allocations_tenantId_schoolId_campusId_fkey') || 
          err.code === 'P2003'
        );
      }
      assert.ok(threw, 'Must reject secondary campus allocation across schools');
    });

    // -------------------------------------------------------------------------
    // TEST 5: Cross-Tenant/School Status History Composite FK Rejection
    // -------------------------------------------------------------------------
    await test('Composite FK rejects StaffStatusHistory with mismatched School', async () => {
      let threw = false;
      try {
        await prisma.staffStatusHistory.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolB.id, // Mismatched school for staff1!
            staffProfileId: staff1.id,
            newStatus: StaffStatus.ON_LEAVE,
            cycle: 1,
            reason: 'Annual study leave',
          }
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.message.includes('Foreign key constraint failed') || 
          err.message.includes('staff_status_histories_tenantId_schoolId_staffProfileId_fkey') || 
          err.code === 'P2003'
        );
      }
      assert.ok(threw, 'Must reject status history with mismatched school');
    });

    // -------------------------------------------------------------------------
    // TEST 6: SchoolSequence Atomic Concurrency for Staff (5 Concurrent Calls)
    // -------------------------------------------------------------------------
    await test('SchoolSequence atomic upsert allocates 5 distinct monotonic staff numbers concurrently', async () => {
      const prefix = 'STF';
      const year = 2026;

      // 5 concurrent calls using raw SQL atomic upsert
      const results = await Promise.all([1, 2, 3, 4, 5].map(() =>
        prisma.$queryRawUnsafe(`
          INSERT INTO "school_sequences" ("id", "tenantId", "schoolId", "prefix", "year", "currentValue", "createdAt", "updatedAt")
          VALUES (gen_random_uuid(), '${tenantA.id}', '${schoolA.id}', '${prefix}', ${year}, 1, NOW(), NOW())
          ON CONFLICT ("schoolId", "prefix", "year")
          DO UPDATE SET "currentValue" = "school_sequences"."currentValue" + 1, "updatedAt" = NOW()
          RETURNING "currentValue";
        `)
      ));

      const values = results.map(r => Number(r[0].currentValue)).sort((a, b) => a - b);
      assert.deepStrictEqual(values, [1, 2, 3, 4, 5], 'Must produce strictly consecutive monotonic values 1..5');

      const staffNumbers = values.map(v => `STF-SCH-A/${year}/${String(v).padStart(4, '0')}`);
      const uniqueNumbers = new Set(staffNumbers);
      assert.strictEqual(uniqueNumbers.size, 5, 'All 5 allocated staff numbers must be distinct');
    });

    // -------------------------------------------------------------------------
    // TEST 7: Partial Unique Exit Index: Rejection of Second Exit in Same Cycle
    // -------------------------------------------------------------------------
    let exitHistory1;
    await test('Partial unique exit index rejects multiple exits in the same employment cycle', async () => {
      // Exit 1 in Cycle 1
      exitHistory1 = await prisma.staffStatusHistory.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          staffProfileId: staff1.id,
          previousStatus: StaffStatus.ACTIVE,
          newStatus: StaffStatus.TERMINATED,
          cycle: 1,
          exitDate: new Date('2026-11-01T00:00:00.000Z'),
          reason: 'Statutory contract termination',
          metadata: { exitReason: 'Statutory contract termination', actorId: 'admin-1' }
        }
      });
      tracked.historyIds.push(exitHistory1.id);
      assert.ok(exitHistory1.id, 'First exit in cycle 1 must succeed');

      // Attempt Exit 2 in Cycle 1 (must be rejected by partial unique index)
      let threw = false;
      try {
        await prisma.staffStatusHistory.create({
          data: {
            tenantId: tenantA.id,
            schoolId: schoolA.id,
            staffProfileId: staff1.id,
            previousStatus: StaffStatus.TERMINATED,
            newStatus: StaffStatus.RESIGNED, // Second exit in same cycle
            cycle: 1,
            exitDate: new Date('2026-11-05T00:00:00.000Z'),
            reason: 'Conflicting second exit',
          }
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.message.includes('Unique constraint failed') || 
          err.message.includes('staff_status_histories_exit_cycle_idx') || 
          err.code === 'P2002',
          'Must fail partial unique index on (staffProfileId, cycle)'
        );
      }
      assert.ok(threw, 'Must reject second exit in cycle 1');
    });

    // -------------------------------------------------------------------------
    // TEST 8: Partial Unique Exit Index: Permitted Exit Across Successive Cycles
    // -------------------------------------------------------------------------
    await test('Partial unique exit index permits new exit record in cycle 2 after reinstatement', async () => {
      // Reinstatement: Update staff profile to cycle 2
      await prisma.staffProfile.update({
        where: { id: staff1.id },
        data: {
          status: StaffStatus.ACTIVE,
          currentCycle: 2,
          exitDate: null,
        }
      });

      // Exit in Cycle 2
      const exitHistoryCycle2 = await prisma.staffStatusHistory.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          staffProfileId: staff1.id,
          previousStatus: StaffStatus.ACTIVE,
          newStatus: StaffStatus.RESIGNED,
          cycle: 2, // Distinct cycle!
          exitDate: new Date('2027-06-30T00:00:00.000Z'),
          reason: 'Personal relocation',
          metadata: { exitReason: 'Personal relocation', actorId: 'admin-1' }
        }
      });
      tracked.historyIds.push(exitHistoryCycle2.id);

      assert.ok(exitHistoryCycle2.id, 'Exit in cycle 2 must succeed');
      assert.strictEqual(exitHistoryCycle2.cycle, 2);
    });

    // -------------------------------------------------------------------------
    // TEST 9: Partial Unique Exit Index: Multiple Non-Exit Rows Unrestricted
    // -------------------------------------------------------------------------
    await test('Partial unique exit index allows multiple non-exit status history records in same cycle', async () => {
      // Insert non-exit 1 (ON_LEAVE) in cycle 2
      const nonExit1 = await prisma.staffStatusHistory.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          staffProfileId: staff1.id,
          previousStatus: StaffStatus.ACTIVE,
          newStatus: StaffStatus.ON_LEAVE,
          cycle: 2,
          reason: 'Maternity leave',
        }
      });
      tracked.historyIds.push(nonExit1.id);

      // Insert non-exit 2 (SUSPENDED) in cycle 2
      const nonExit2 = await prisma.staffStatusHistory.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          staffProfileId: staff1.id,
          previousStatus: StaffStatus.ON_LEAVE,
          newStatus: StaffStatus.SUSPENDED,
          cycle: 2,
          reason: 'Administrative inquiry',
        }
      });
      tracked.historyIds.push(nonExit2.id);

      assert.ok(nonExit1.id && nonExit2.id, 'Both non-exit rows must succeed in same cycle');
    });

    // -------------------------------------------------------------------------
    // TEST 10: Transactional Lifecycle Complete Rollback Proof (Atomicity)
    // -------------------------------------------------------------------------
    await test('Atomic lifecycle transaction rolls back profile update, history row, and audit log together on error', async () => {
      // Create dedicated profile for rollback test
      const rollbackStaff = await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          primaryCampusId: campusA1.id,
          staffNumber: 'STF-SCH-A/2026/0009',
          firstName: 'Rollback',
          lastName: 'Candidate',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('1994-07-10T00:00:00.000Z'),
          status: StaffStatus.ACTIVE,
        }
      });
      tracked.staffProfileIds.push(rollbackStaff.id);

      let txThrew = false;
      try {
        await prisma.$transaction(async (tx) => {
          // 1. Update Profile
          await tx.staffProfile.update({
            where: { id: rollbackStaff.id },
            data: { status: StaffStatus.TERMINATED, exitDate: new Date() }
          });

          // 2. Insert Status History
          await tx.staffStatusHistory.create({
            data: {
              tenantId: tenantA.id,
              schoolId: schoolA.id,
              staffProfileId: rollbackStaff.id,
              previousStatus: StaffStatus.ACTIVE,
              newStatus: StaffStatus.TERMINATED,
              cycle: 1,
              reason: 'Simulated atomic rollback test',
            }
          });

          // 3. Insert Audit Log
          await tx.securityAuditLog.create({
            data: {
              tenantId: tenantA.id,
              action: AuditAction.STAFF_STATUS_CHANGED,
              resource: `staff_profiles/${rollbackStaff.id}`,
              metadata: { test: 'rollback' }
            }
          });

          // 4. Force intentional failure
          throw new Error('INTENTIONAL_ATOMIC_FAILURE');
        });
      } catch (err) {
        if (err.message === 'INTENTIONAL_ATOMIC_FAILURE') {
          txThrew = true;
        } else {
          throw err;
        }
      }
      assert.ok(txThrew, 'Transaction must abort on error');

      // Verify Profile State: Unchanged (ACTIVE, null exitDate)
      const profileAfter = await prisma.staffProfile.findUnique({ where: { id: rollbackStaff.id } });
      assert.strictEqual(profileAfter.status, StaffStatus.ACTIVE, 'Profile status must remain ACTIVE after rollback');
      assert.strictEqual(profileAfter.exitDate, null, 'Exit date must remain null after rollback');

      // Verify History State: 0 rows
      const historyCount = await prisma.staffStatusHistory.count({ where: { staffProfileId: rollbackStaff.id } });
      assert.strictEqual(historyCount, 0, 'No history rows must persist after rollback');

      // Verify Audit Log State: 0 rows for this resource
      const auditCount = await prisma.securityAuditLog.count({
        where: { resource: `staff_profiles/${rollbackStaff.id}` }
      });
      assert.strictEqual(auditCount, 0, 'No audit logs must persist after rollback');
    });

    // -------------------------------------------------------------------------
    // TEST 11: Direct Campus Deletion Rejection Under Statutory Retention (RESTRICT)
    // -------------------------------------------------------------------------
    await test('Direct Campus deletion is REJECTED when StaffProfile references it as primaryCampus', async () => {
      // campusA1 has staff1 referencing it as primaryCampusId
      // Use maintenance client to verify DB-level FK RESTRICT check rather than failing at role permission boundary
      const deleteClient = maintPrisma || prisma;
      let threw = false;
      try {
        await deleteClient.campus.delete({
          where: { id: campusA1.id }
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.message.includes('Foreign key constraint failed') || 
          err.message.includes('staff_profiles_tenantId_schoolId_primaryCampusId_fkey') || 
          err.code === 'P2003',
          'Must fail on primaryCampusId RESTRICT constraint'
        );
      }
      assert.ok(threw, 'Direct Campus deletion MUST be rejected under statutory retention');

      // Verify Campus still exists
      const campusCheck = await prisma.campus.findUnique({ where: { id: campusA1.id } });
      assert.ok(campusCheck, 'Campus must remain intact in database');
    });

    // -------------------------------------------------------------------------
    // TEST 12: School Deletion Rejection Under Explicit Retention (School -> StaffProfile RESTRICT)
    // -------------------------------------------------------------------------
    await test('School deletion is REJECTED by explicit School -> StaffProfile ON DELETE RESTRICT constraint', async () => {
      // schoolA has staff1 allocated to it
      // Use maintenance client to verify DB-level FK RESTRICT check rather than failing at role permission boundary
      const deleteClient = maintPrisma || prisma;
      let threw = false;
      try {
        await deleteClient.school.delete({
          where: { id: schoolA.id }
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.message.includes('Foreign key constraint failed') || 
          err.message.includes('staff_profiles_tenantId_schoolId_fkey') || 
          err.code === 'P2003',
          'Must fail on explicit School -> StaffProfile ON DELETE RESTRICT constraint'
        );
      }
      assert.ok(threw, 'School deletion with active staff MUST be rejected by RESTRICT constraint');

      // Verify School, Campus, and Staff still exist
      const schoolCheck = await prisma.school.findUnique({ where: { id: schoolA.id } });
      const staffCheck = await prisma.staffProfile.findUnique({ where: { id: staff1.id } });
      assert.ok(schoolCheck, 'School must remain intact in database');
      assert.ok(staffCheck, 'StaffProfile must remain intact in database');
    });

    // -------------------------------------------------------------------------
    // TEST 13: Root-Level Multi-Tenant Deletion & Isolation Path
    // -------------------------------------------------------------------------
    await test('Root-Level Tenant deletion cascades cleanly on disposable fixture without staff, preserving other tenants', async () => {
      // Create dedicated ephemeral tenant fixture with school and campus (NO staff profiles)
      const ephemeralTenant = await prisma.tenant.create({
        data: {
          name: 'Ephemeral Disposable Org',
          slug: 'ephemeral-tenant-del-test',
          status: TenantStatus.ACTIVE,
        }
      });

      const ephemeralSchool = await prisma.school.create({
        data: {
          tenantId: ephemeralTenant.id,
          name: 'Ephemeral School',
          code: 'EPH-SCH',
          status: SchoolStatus.ACTIVE,
        }
      });

      const ephemeralCampus = await prisma.campus.create({
        data: {
          tenantId: ephemeralTenant.id,
          schoolId: ephemeralSchool.id,
          name: 'Ephemeral Campus',
          code: 'EPH-CMP',
          status: SchoolStatus.ACTIVE,
        }
      });

      // Execute Root-Level Tenant Deletion using maintenance client to verify DB-level cascade behavior
      const deleteClient = maintPrisma || prisma;
      await deleteClient.tenant.delete({
        where: { id: ephemeralTenant.id }
      });

      // Verify Target Tree is Completely Deleted
      const tenantCheck = await prisma.tenant.findUnique({ where: { id: ephemeralTenant.id } });
      const schoolCheck = await prisma.school.findUnique({ where: { id: ephemeralSchool.id } });
      const campusCheck = await prisma.campus.findUnique({ where: { id: ephemeralCampus.id } });
      assert.strictEqual(tenantCheck, null, 'Ephemeral tenant must be deleted');
      assert.strictEqual(schoolCheck, null, 'Ephemeral school must be cascaded');
      assert.strictEqual(campusCheck, null, 'Ephemeral campus must be cascaded');

      // Verify Unrelated Tenants are 100% UNTOUCHED
      const tenantACheck = await prisma.tenant.findUnique({ where: { id: tenantA.id } });
      const demoTenantCheck = await prisma.tenant.findFirst({ where: { slug: 'demo-academy' } });
      assert.ok(tenantACheck, 'Tenant A must remain untouched');
      assert.ok(demoTenantCheck, 'Demo Academy seed tenant must remain untouched');
    });

    // -------------------------------------------------------------------------
    // TEST 14: Tenant Hard-Delete Rejection Under Statutory Retention (Tenant -> StaffProfile RESTRICT)
    // -------------------------------------------------------------------------
    await test('Tenant hard-deletion is REJECTED when StaffProfile exists under statutory retention (Tenant -> StaffProfile RESTRICT)', async () => {
      // 0. Clean any prior retention test fixtures using maintenance client
      const cleanupClient = maintPrisma || prisma;
      const priorRetention = await prisma.tenant.findUnique({ where: { slug: 'staff-retention-test-org' } });
      if (priorRetention) {
        await cleanupClient.staffProfile.deleteMany({ where: { tenantId: priorRetention.id } });
        await cleanupClient.campus.deleteMany({ where: { tenantId: priorRetention.id } });
        await cleanupClient.school.deleteMany({ where: { tenantId: priorRetention.id } });
        await cleanupClient.tenant.delete({ where: { id: priorRetention.id } });
      }

      // 1. Create dedicated disposable tenant, school, campus, and staff profile
      const retentionTenant = await prisma.tenant.create({
        data: {
          name: 'Staff Retention Guarded Tenant',
          slug: 'staff-retention-test-org',
          status: TenantStatus.ACTIVE,
        }
      });

      const retentionSchool = await prisma.school.create({
        data: {
          tenantId: retentionTenant.id,
          name: 'Guarded School',
          code: 'GRD-SCH',
          status: SchoolStatus.ACTIVE,
        }
      });

      const retentionCampus = await prisma.campus.create({
        data: {
          tenantId: retentionTenant.id,
          schoolId: retentionSchool.id,
          name: 'Guarded Campus',
          code: 'GRD-CMP',
          status: SchoolStatus.ACTIVE,
        }
      });

      const retentionStaff = await prisma.staffProfile.create({
        data: {
          tenantId: retentionTenant.id,
          schoolId: retentionSchool.id,
          primaryCampusId: retentionCampus.id,
          staffNumber: 'GRD-SCH/2026/0001',
          firstName: 'Retention',
          lastName: 'GuardedStaff',
          gender: Gender.FEMALE,
          dateOfBirth: new Date('1991-04-12T00:00:00.000Z'),
          joiningDate: new Date('2026-09-01T00:00:00.000Z'),
          staffType: StaffType.MANAGEMENT,
          status: StaffStatus.ACTIVE,
        }
      });

      // 2. Attempt to hard-delete the tenant (must fail on Tenant -> StaffProfile ON DELETE RESTRICT)
      // Use maintenance client to verify DB-level FK RESTRICT check rather than failing at role permission boundary
      const deleteClient = maintPrisma || prisma;
      let threw = false;
      try {
        await deleteClient.tenant.delete({
          where: { id: retentionTenant.id }
        });
      } catch (err) {
        threw = true;
        assert.ok(
          err.message.includes('Foreign key constraint failed') ||
          err.message.includes('staff_profiles_tenantId_fkey') ||
          err.code === 'P2003',
          'Must fail on Tenant -> StaffProfile RESTRICT constraint'
        );
      }
      assert.ok(threw, 'Tenant deletion with active staff profiles MUST be rejected by database RESTRICT constraint');

      // 3. Verify tenant, school, campus, and staff profile remain 100% intact
      const tenantCheck = await prisma.tenant.findUnique({ where: { id: retentionTenant.id } });
      const schoolCheck = await prisma.school.findUnique({ where: { id: retentionSchool.id } });
      const campusCheck = await prisma.campus.findUnique({ where: { id: retentionCampus.id } });
      const staffCheck = await prisma.staffProfile.findUnique({ where: { id: retentionStaff.id } });
      assert.ok(tenantCheck, 'Tenant must remain intact in database');
      assert.ok(schoolCheck, 'School must remain intact in database');
      assert.ok(campusCheck, 'Campus must remain intact in database');
      assert.ok(staffCheck, 'StaffProfile must remain intact in database');

      // 4. Safe test-fixture leaf-to-root teardown
      await cleanupClient.staffProfile.delete({ where: { id: retentionStaff.id } });
      await cleanupClient.campus.delete({ where: { id: retentionCampus.id } });
      await cleanupClient.school.delete({ where: { id: retentionSchool.id } });
      await cleanupClient.tenant.delete({ where: { id: retentionTenant.id } });

      const finalCheck = await prisma.tenant.findUnique({ where: { id: retentionTenant.id } });
      assert.strictEqual(finalCheck, null, 'Tenant must be deleted after staff profile teardown');
    });

    // -------------------------------------------------------------------------
    // TEST 15: Approved StaffType Contract & Approved 7-Action AuditAction Verification
    // -------------------------------------------------------------------------
    await test('Approved StaffType contract (4 values, no SUPPORT) and 7 approved Staff AuditActions verified', async () => {
      // 1. Verify StaffType Enum: Exactly TEACHING, NON_TEACHING, ADMINISTRATIVE, MANAGEMENT
      assert.strictEqual(StaffType.TEACHING, 'TEACHING');
      assert.strictEqual(StaffType.NON_TEACHING, 'NON_TEACHING');
      assert.strictEqual(StaffType.ADMINISTRATIVE, 'ADMINISTRATIVE');
      assert.strictEqual(StaffType.MANAGEMENT, 'MANAGEMENT');
      assert.strictEqual(StaffType.SUPPORT, undefined, 'StaffType.SUPPORT must NOT exist in the contract');

      // Verify DB accepts StaffType.MANAGEMENT
      const managementStaff = await prisma.staffProfile.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA.id,
          primaryCampusId: campusA1.id,
          staffNumber: 'STF-SCH-A/2026/0077',
          firstName: 'Principal',
          lastName: 'Okonkwo',
          gender: Gender.MALE,
          dateOfBirth: new Date('1975-08-20T00:00:00.000Z'),
          staffType: StaffType.MANAGEMENT,
          status: StaffStatus.ACTIVE,
        }
      });
      tracked.staffProfileIds.push(managementStaff.id);
      assert.strictEqual(managementStaff.staffType, 'MANAGEMENT', 'StaffType.MANAGEMENT must persist in PostgreSQL');

      // 2. Verify AuditAction Enum: Exactly exposes approved 7 staff actions
      const approvedStaffAuditActions = [
        'STAFF_REGISTERED',
        'STAFF_PROFILE_UPDATED',
        'STAFF_CAMPUS_REASSIGNED',
        'STAFF_STATUS_CHANGED',
        'STAFF_REACTIVATED',
        'STAFF_ACCOUNT_LINKED',
        'STAFF_ACCOUNT_UNLINKED',
      ];

      for (const actionName of approvedStaffAuditActions) {
        assert.ok(AuditAction[actionName], `AuditAction.${actionName} must be exposed in client`);
        assert.strictEqual(AuditAction[actionName], actionName);

        // Verify live database insertion of each approved staff audit action
        const auditLog = await prisma.securityAuditLog.create({
          data: {
            tenantId: tenantA.id,
            action: AuditAction[actionName],
            resource: `staff_profiles/${managementStaff.id}`,
            metadata: { verifiedAction: actionName },
          }
        });
        assert.strictEqual(auditLog.action, actionName, `${actionName} must persist to security_audit_logs`);
        // Clean up test audit log using maintenance client for privileged ledger cleanup
        const cleanupClient = maintPrisma || prisma;
        await cleanupClient.securityAuditLog.delete({ where: { id: auditLog.id } });
      }

      // 3. Verify divergent names are NOT in the enum contract
      assert.strictEqual(AuditAction.STAFF_PROFILE_CREATED, undefined, 'STAFF_PROFILE_CREATED must not exist');
      assert.strictEqual(AuditAction.STAFF_STATUS_UPDATED, undefined, 'STAFF_STATUS_UPDATED must not exist');
      assert.strictEqual(AuditAction.STAFF_CAMPUS_ALLOCATED, undefined, 'STAFF_CAMPUS_ALLOCATED must not exist');
      assert.strictEqual(AuditAction.STAFF_CAMPUS_REMOVED, undefined, 'STAFF_CAMPUS_REMOVED must not exist');
      assert.strictEqual(AuditAction.STAFF_USER_LINKED, undefined, 'STAFF_USER_LINKED must not exist');
      assert.strictEqual(AuditAction.STAFF_USER_UNLINKED, undefined, 'STAFF_USER_UNLINKED must not exist');
    });

    console.log(`\n===============================================================`);
    console.log(`ALL ${passed}/${total} STAFF & ALLOCATION INTEGRITY TESTS PASSED!`);
    console.log(`===============================================================\n`);

  } finally {
    // -------------------------------------------------------------------------
    // Safe Leaf-to-Root Teardown of Tracked Fixtures
    // -------------------------------------------------------------------------
    try {
      const cleanupClient = maintPrisma || prisma;
      if (tracked.historyIds.length > 0) {
        await cleanupClient.staffStatusHistory.deleteMany({ where: { id: { in: tracked.historyIds } } });
      }
      if (tracked.allocationIds.length > 0) {
        await cleanupClient.staffCampusAllocation.deleteMany({ where: { id: { in: tracked.allocationIds } } });
      }
      if (tracked.staffProfileIds.length > 0) {
        // Also clear any untracked histories for these profiles
        await cleanupClient.staffStatusHistory.deleteMany({ where: { staffProfileId: { in: tracked.staffProfileIds } } });
        await cleanupClient.staffCampusAllocation.deleteMany({ where: { staffProfileId: { in: tracked.staffProfileIds } } });
        await cleanupClient.staffProfile.deleteMany({ where: { id: { in: tracked.staffProfileIds } } });
      }
      if (tracked.campusIds.length > 0) {
        await cleanupClient.campus.deleteMany({ where: { id: { in: tracked.campusIds } } });
      }
      if (tracked.schoolIds.length > 0) {
        await cleanupClient.schoolSequence.deleteMany({ where: { schoolId: { in: tracked.schoolIds } } });
        await cleanupClient.school.deleteMany({ where: { id: { in: tracked.schoolIds } } });
      }
      if (tracked.tenantIds.length > 0) {
        await cleanupClient.tenant.deleteMany({ where: { id: { in: tracked.tenantIds } } });
      }
    } catch (teardownErr) {
      console.warn('Warning during test teardown:', teardownErr.message);
    } finally {
      if (maintPrisma) {
        await maintPrisma.$disconnect();
      }
      await prisma.$disconnect();
    }
  }
}

runStaffTests().catch(err => {
  console.error('\nSTAFF INTEGRITY TEST RUN FAILED:', err);
  process.exit(1);
});
