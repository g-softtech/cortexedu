/**
 * Focused Regression Test Suite:
 * Authoritative Staff Status Aggregates & Pagination Resilience
 *
 * Requirements:
 * 1. Calculate Total Staff, Active, and On Leave using authoritative database-level aggregates,
 *    not currently displayed paginated records.
 * 2. Apply the same tenant, school, campus, department, and search restrictions as directory results.
 * 3. Ensure status aggregates represent the full filtered population, rather than being limited to the current page.
 * 4. Preserve existing pagination, sorting, filters, permissions, and API compatibility.
 * 5. Verify All Campuses, Campus 1 (VCC equivalent), Campus 2 (HVC equivalent), pagination slices, and status filters.
 */

const assert = require("assert");
const path = require("path");
const {
  PrismaClient,
  StaffStatus,
  StaffType,
  PlatformRole,
  Gender,
} = require(path.resolve(__dirname, "../../../packages/database/dist/index.js"));

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test";

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
});

// Import compiled service and repository
const { StaffRepository } = require(path.resolve(__dirname, "../dist/modules/staff/repositories/staff.repository.js"));
const { StaffService } = require(path.resolve(__dirname, "../dist/modules/staff/services/staff.service.js"));

const staffRepo = new StaffRepository();
const staffService = new StaffService(staffRepo);

async function run() {
  console.log("=== Starting Focused Regression Test: Staff Status Aggregates ===");

  const timestamp = Date.now();
  const testTenantSlug = `staff_agg_t_${timestamp}`;
  const testSchoolCode = `STF_${timestamp.toString().slice(-4)}`;

  let tenant;
  let school;
  let campus1;
  let campus2;
  let adminUser;

  try {
    // 1. Setup isolated test tenant and school
    tenant = await prisma.tenant.create({
      data: {
        name: `Staff Aggregates Tenant ${timestamp}`,
        slug: testTenantSlug,
      },
    });

    school = await prisma.school.create({
      data: {
        tenantId: tenant.id,
        name: `Staff Aggregates School ${timestamp}`,
        code: testSchoolCode,
      },
    });

    campus1 = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Valley Crest Equivalent ${timestamp}`,
        code: `VCC_${timestamp.toString().slice(-4)}`,
      },
    });

    campus2 = await prisma.campus.create({
      data: {
        tenantId: tenant.id,
        schoolId: school.id,
        name: `Hillview Equivalent ${timestamp}`,
        code: `HVC_${timestamp.toString().slice(-4)}`,
      },
    });

    // Setup an authorized admin user
    adminUser = await prisma.user.create({
      data: {
        email: `admin_${timestamp}@test.schoolos.io`,
        passwordHash: "hash",
        firstName: "Staff",
        lastName: "Admin",
        platformRole: PlatformRole.SUPER_ADMIN,
      },
    });

    // 2. Populate Staff Profiles
    // Campus 1: 4 staff (3 ACTIVE, 1 ON_LEAVE)
    // Campus 2: 3 staff (2 ACTIVE, 1 SUSPENDED)
    // Total: 7 staff (5 ACTIVE, 1 ON_LEAVE, 1 SUSPENDED)

    const staffData = [
      // Campus 1
      { fn: "Alice", ln: "Adams", campusId: campus1.id, status: StaffStatus.ACTIVE, num: `${testSchoolCode}/STF/0001` },
      { fn: "Bob", ln: "Brown", campusId: campus1.id, status: StaffStatus.ACTIVE, num: `${testSchoolCode}/STF/0002` },
      { fn: "Charlie", ln: "Clark", campusId: campus1.id, status: StaffStatus.ACTIVE, num: `${testSchoolCode}/STF/0003` },
      { fn: "Diana", ln: "Davis", campusId: campus1.id, status: StaffStatus.ON_LEAVE, num: `${testSchoolCode}/STF/0004` },
      // Campus 2
      { fn: "Evan", ln: "Evans", campusId: campus2.id, status: StaffStatus.ACTIVE, num: `${testSchoolCode}/STF/0005` },
      { fn: "Fiona", ln: "Fisher", campusId: campus2.id, status: StaffStatus.ACTIVE, num: `${testSchoolCode}/STF/0006` },
      { fn: "George", ln: "Green", campusId: campus2.id, status: StaffStatus.SUSPENDED, num: `${testSchoolCode}/STF/0007` },
    ];

    for (const s of staffData) {
      await prisma.staffProfile.create({
        data: {
          tenantId: tenant.id,
          schoolId: school.id,
          primaryCampusId: s.campusId,
          staffNumber: s.num,
          firstName: s.fn,
          lastName: s.ln,
          status: s.status,
          gender: Gender.FEMALE,
          dateOfBirth: new Date("1990-01-01"),
          staffType: StaffType.TEACHING,
          joiningDate: new Date(),
        },
      });
    }

    // -------------------------------------------------------------
    // Test 1: All Campuses - Full Population Status Aggregates
    // -------------------------------------------------------------
    console.log("Test 1: All Campuses Status Aggregates");
    const allResult = await staffService.getStaffDirectory(adminUser.id, school.id, {
      page: 1,
      limit: 10,
    });

    assert.strictEqual(allResult.total, 7, "Total staff should be 7 across all campuses");
    assert.strictEqual(allResult.activeCount, 5, "Authoritative activeCount should be 5");
    assert.strictEqual(allResult.onLeaveCount, 1, "Authoritative onLeaveCount should be 1");
    assert.strictEqual(allResult.items.length, 7, "Returned items on page 1 should be 7");
    console.log("  ✓ Test 1 Passed: total=7, activeCount=5, onLeaveCount=1");

    // -------------------------------------------------------------
    // Test 2: Pagination Resilience - Small Page Slice must NOT Collapse Aggregates
    // -------------------------------------------------------------
    console.log("Test 2: Pagination Slice Resilience (limit = 2)");
    const page1Result = await staffService.getStaffDirectory(adminUser.id, school.id, {
      page: 1,
      limit: 2,
    });

    assert.strictEqual(page1Result.items.length, 2, "Page 1 items should be limited to 2");
    assert.strictEqual(page1Result.total, 7, "Page 1 total must remain 7");
    assert.strictEqual(page1Result.activeCount, 5, "Page 1 activeCount must remain 5 (not 2 or slice size)");
    assert.strictEqual(page1Result.onLeaveCount, 1, "Page 1 onLeaveCount must remain 1");
    assert.strictEqual(page1Result.totalPages, 4, "Total pages should be 4 (ceil(7/2))");

    const page2Result = await staffService.getStaffDirectory(adminUser.id, school.id, {
      page: 2,
      limit: 2,
    });
    assert.strictEqual(page2Result.items.length, 2, "Page 2 items should be limited to 2");
    assert.strictEqual(page2Result.total, 7, "Page 2 total must remain 7");
    assert.strictEqual(page2Result.activeCount, 5, "Page 2 activeCount must remain 5");
    assert.strictEqual(page2Result.onLeaveCount, 1, "Page 2 onLeaveCount must remain 1");
    console.log("  ✓ Test 2 Passed: Paginated slices preserve full population aggregates (active=5, onLeave=1, total=7)");

    // -------------------------------------------------------------
    // Test 3: Campus 1 (Valley Crest Equivalent) Scoped Aggregates
    // -------------------------------------------------------------
    console.log("Test 3: Campus 1 Filtering");
    const campus1Result = await staffService.getStaffDirectory(adminUser.id, school.id, {
      campusId: campus1.id,
      page: 1,
      limit: 2, // With limit 2 to also test pagination under campus filter
    });

    assert.strictEqual(campus1Result.total, 4, "Campus 1 total should be 4");
    assert.strictEqual(campus1Result.activeCount, 3, "Campus 1 activeCount should be 3");
    assert.strictEqual(campus1Result.onLeaveCount, 1, "Campus 1 onLeaveCount should be 1");
    assert.strictEqual(campus1Result.items.length, 2, "Campus 1 page 1 items slice is 2");
    console.log("  ✓ Test 3 Passed: Campus 1 scoped aggregates: total=4, active=3, onLeave=1");

    // -------------------------------------------------------------
    // Test 4: Campus 2 (Hillview Equivalent) Scoped Aggregates
    // -------------------------------------------------------------
    console.log("Test 4: Campus 2 Filtering");
    const campus2Result = await staffService.getStaffDirectory(adminUser.id, school.id, {
      campusId: campus2.id,
      page: 1,
      limit: 10,
    });

    assert.strictEqual(campus2Result.total, 3, "Campus 2 total should be 3");
    assert.strictEqual(campus2Result.activeCount, 2, "Campus 2 activeCount should be 2");
    assert.strictEqual(campus2Result.onLeaveCount, 0, "Campus 2 onLeaveCount should be 0");
    assert.strictEqual(campus2Result.items.length, 3, "Campus 2 items length is 3");
    console.log("  ✓ Test 4 Passed: Campus 2 scoped aggregates: total=3, active=2, onLeave=0");

    // -------------------------------------------------------------
    // Test 5: Search Filtering Aggregates
    // -------------------------------------------------------------
    console.log("Test 5: Search Query Scoped Aggregates");
    // Search for "Alice" (Active in Campus 1)
    const searchResult = await staffService.getStaffDirectory(adminUser.id, school.id, {
      search: "Alice",
      page: 1,
      limit: 10,
    });

    assert.strictEqual(searchResult.total, 1, "Search total should be 1");
    assert.strictEqual(searchResult.activeCount, 1, "Search activeCount should be 1");
    assert.strictEqual(searchResult.onLeaveCount, 0, "Search onLeaveCount should be 0");
    assert.strictEqual(searchResult.items[0].firstName, "Alice");
    console.log("  ✓ Test 5 Passed: Search query scoped aggregates correctly isolate matching records");

    // -------------------------------------------------------------
    // Test 6: Status Filter Applied
    // -------------------------------------------------------------
    console.log("Test 6: Status Filter Applied");
    // Filter specifically by status = ON_LEAVE
    const onLeaveFiltered = await staffService.getStaffDirectory(adminUser.id, school.id, {
      status: StaffStatus.ON_LEAVE,
      page: 1,
      limit: 10,
    });

    assert.strictEqual(onLeaveFiltered.total, 1, "Filtered total for ON_LEAVE should be 1");
    assert.strictEqual(onLeaveFiltered.items.length, 1, "Returned items should only be ON_LEAVE record");
    assert.strictEqual(onLeaveFiltered.items[0].firstName, "Diana");
    // Status aggregates still authoritatively reflect the base population matching school/campus/dept/search
    assert.strictEqual(onLeaveFiltered.activeCount, 5, "Base activeCount reflects 5 active staff");
    assert.strictEqual(onLeaveFiltered.onLeaveCount, 1, "Base onLeaveCount reflects 1 on leave staff");
    console.log("  ✓ Test 6 Passed: Status filtering preserves base scope aggregate indicators");

    console.log("\n=== ALL 6 REGRESSION TESTS PASSED SUCCESSFULLY ===");
  } finally {
    // Cleanup isolated test data
    console.log("Cleaning up test data in schoolos_v2_test...");
    if (school) {
      await prisma.staffProfile.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
      await prisma.campus.deleteMany({ where: { schoolId: school.id } }).catch(() => {});
      if (adminUser) {
        await prisma.user.delete({ where: { id: adminUser.id } }).catch(() => {});
      }
      await prisma.school.delete({ where: { id: school.id } }).catch(() => {});
    }
    if (tenant) {
      await prisma.tenant.delete({ where: { id: tenant.id } }).catch(() => {});
    }
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error("Test failed with error:", err);
  process.exit(1);
});
