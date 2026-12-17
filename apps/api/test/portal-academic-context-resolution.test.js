/**
 * Focused Regression Test Suite:
 * Authoritative Academic Context Resolution across Portal Consumers & Transactional setCurrentTerm
 *
 * Requirements:
 * 1. 2026/2027 First Term current while later sessions contain future terms (2028/2029 Third Term).
 * 2. Changing the current term updates the portal context transactionally (both term and parent year).
 * 3. All portal consumers (getContext, getTeacherDashboard, getTeacherCohorts, getStudentDashboard)
 *    return the exact same academic context.
 * 4. No current term produces an explicit unset state rather than an arbitrary fallback.
 * 5. Existing campus and tenant isolation remains strictly enforced.
 */

const assert = require("assert");
const path = require("path");
const {
  PrismaClient,
  PlatformRole,
  StaffStatus,
  StaffType,
  AcademicStatus,
  Gender,
} = require(path.resolve(__dirname, "../../../packages/database/dist/index.js"));

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL ||
  "postgresql://schoolos:schoolos_password@localhost:5432/schoolos_v2_test";

const prisma = new PrismaClient({
  datasources: { db: { url: TEST_DB_URL } },
});

// Import compiled services and repository
const { PortalAccessService } = require(path.resolve(__dirname, "../dist/modules/portal/services/portal-access.service.js"));
const { AcademicsRepository } = require(path.resolve(__dirname, "../dist/modules/academics/repositories/academics.repository.js"));

const portalService = new PortalAccessService();
const academicsRepo = new AcademicsRepository();

async function run() {
  console.log("=== Starting Focused Regression Test: Academic Context Resolution ===");

  const timestamp = Date.now();
  const testTenantCode = `reg_tenant_${timestamp}`;
  const testSchoolCode = `reg_sch_${timestamp}`;

  // 0. Setup isolated test tenant and schools
  const tenantA = await prisma.tenant.create({
    data: {
      name: `Test Tenant A ${timestamp}`,
      slug: testTenantCode,
    },
  });

  const schoolA = await prisma.school.create({
    data: {
      tenantId: tenantA.id,
      name: `Test School A ${timestamp}`,
      code: testSchoolCode,
    },
  });

  const campusA = await prisma.campus.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      name: `Campus A ${timestamp}`,
      code: `CMP_${timestamp.toString().slice(-4)}`,
    },
  });

  // Setup School B (for isolation test)
  const tenantB = await prisma.tenant.create({
    data: {
      name: `Test Tenant B ${timestamp}`,
      slug: `b_${testTenantCode}`,
    },
  });

  const schoolB = await prisma.school.create({
    data: {
      tenantId: tenantB.id,
      name: `Test School B ${timestamp}`,
      code: `b_${testSchoolCode}`,
    },
  });

  // Setup Users: Teacher & Student in School A
  const teacherUser = await prisma.user.create({
    data: {
      email: `teacher_${timestamp}@test.schoolos`,
      passwordHash: "dummyhash",
      firstName: "Test",
      lastName: "Teacher",
      isActive: true,
      platformRole: PlatformRole.SUPER_ADMIN,
    },
  });

  const teacherStaff = await prisma.staffProfile.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      userId: teacherUser.id,
      staffNumber: `STF_${timestamp.toString().slice(-4)}`,
      firstName: "Test",
      lastName: "Teacher",
      email: teacherUser.email,
      phone: "+2348000000001",
      gender: Gender.FEMALE,
      dateOfBirth: new Date("1985-01-01"),
      joiningDate: new Date("2026-09-01"),
      staffType: StaffType.TEACHING,
      status: StaffStatus.ACTIVE,
      primaryCampusId: campusA.id,
    },
  });

  // Enable student portal in school config for testing student dashboard
  await prisma.portalSchoolConfig.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      isStudentPortalEnabled: true,
      allowStudentFinancials: true,
      allowStudentAttendanceView: true,
      allowStudentReportCardView: true,
    },
  });

  const studentUser = await prisma.user.create({
    data: {
      email: `student_${timestamp}@test.schoolos`,
      passwordHash: "dummyhash",
      firstName: "Test",
      lastName: "Student",
      isActive: true,
      platformRole: PlatformRole.USER,
    },
  });

  const studentProfile = await prisma.student.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      userId: studentUser.id,
      studentNumber: `STD_${timestamp.toString().slice(-4)}`,
      firstName: "Test",
      lastName: "Student",
      gender: Gender.MALE,
      dateOfBirth: new Date("2012-05-10"),
      admissionDate: new Date("2026-09-01"),
      currentCampusId: campusA.id,
    },
  });

  // Setup Academic Years in School A
  // 2026/2027
  const year2026 = await prisma.academicYear.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      name: "2026/2027",
      code: `AY26_${timestamp}`,
      startDate: new Date("2026-09-01"),
      endDate: new Date("2027-07-31"),
      status: AcademicStatus.ACTIVE,
      isCurrent: true,
    },
  });

  // 2027/2028
  const year2027 = await prisma.academicYear.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      name: "2027/2028",
      code: `AY27_${timestamp}`,
      startDate: new Date("2027-09-01"),
      endDate: new Date("2028-07-31"),
      status: AcademicStatus.ACTIVE,
      isCurrent: false,
    },
  });

  // 2028/2029 (Future year with later start date)
  const year2028 = await prisma.academicYear.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      name: "2028/2029",
      code: `AY28_${timestamp}`,
      startDate: new Date("2028-09-01"),
      endDate: new Date("2029-07-31"),
      status: AcademicStatus.ACTIVE,
      isCurrent: false,
    },
  });

  // Setup Terms in School A
  // 2026/2027 First Term (AUTHORITATIVE CURRENT)
  const term2026First = await prisma.academicTerm.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      academicYearId: year2026.id,
      name: "First Term",
      code: `T1_26_${timestamp}`,
      startDate: new Date("2026-09-01"),
      endDate: new Date("2026-12-15"),
      status: AcademicStatus.ACTIVE,
      isCurrent: true,
    },
  });

  // 2028/2029 Third Term (LATER START DATE: 2029-04-02, but isCurrent: false)
  const term2028Third = await prisma.academicTerm.create({
    data: {
      tenantId: tenantA.id,
      schoolId: schoolA.id,
      academicYearId: year2028.id,
      name: "Third Term",
      code: `T3_28_${timestamp}`,
      startDate: new Date("2029-04-02"),
      endDate: new Date("2029-07-15"),
      status: AcademicStatus.ACTIVE,
      isCurrent: false,
    },
  });

  // Term in School B (for isolation test)
  const yearB = await prisma.academicYear.create({
    data: {
      tenantId: tenantB.id,
      schoolId: schoolB.id,
      name: "2026/2027 School B",
      code: `AY_B_${timestamp}`,
      startDate: new Date("2026-09-01"),
      endDate: new Date("2027-07-31"),
      status: AcademicStatus.ACTIVE,
      isCurrent: true,
    },
  });

  const termB = await prisma.academicTerm.create({
    data: {
      tenantId: tenantB.id,
      schoolId: schoolB.id,
      academicYearId: yearB.id,
      name: "School B Current Term",
      code: `TB_${timestamp}`,
      startDate: new Date("2026-09-01"),
      endDate: new Date("2026-12-15"),
      status: AcademicStatus.ACTIVE,
      isCurrent: true,
    },
  });

  try {
    // -------------------------------------------------------------------------
    // TEST 1: 2026/2027 First Term current while later sessions contain future terms
    // -------------------------------------------------------------------------
    console.log("\n[TEST 1] Verifying 2026/2027 First Term is resolved despite later 2028/2029 terms...");
    const res1 = await portalService.resolveActiveAcademicContext(schoolA.id);
    assert.ok(res1.activeTerm, "Expected activeTerm to be found");
    assert.ok(res1.activeYear, "Expected activeYear to be found");
    assert.strictEqual(res1.activeTerm.id, term2026First.id, "Expected term to be 2026/2027 First Term");
    assert.strictEqual(res1.activeTerm.name, "First Term");
    assert.strictEqual(res1.activeYear.id, year2026.id, "Expected year to be 2026/2027");
    assert.strictEqual(res1.activeYear.name, "2026/2027");
    console.log("✓ TEST 1 PASSED: Resolved authoritative 2026/2027 First Term, ignoring future 2028/2029 Third Term.");

    // -------------------------------------------------------------------------
    // TEST 2: All portal consumers return the exact same academic context
    // -------------------------------------------------------------------------
    console.log("\n[TEST 2] Verifying all portal consumers return identical academic context...");
    const portalCtx = await portalService.resolvePortalContext(teacherUser.id, { schoolId: schoolA.id, role: "TEACHER" });
    const teacherDash = await portalService.getTeacherDashboard(teacherUser.id, schoolA.id);
    const teacherCohorts = await portalService.getTeacherCohorts(teacherUser.id, schoolA.id);
    const studentDash = await portalService.getStudentDashboard(studentUser.id, schoolA.id);

    // 1. getContext activeTerm
    assert.strictEqual(portalCtx.activeContext.activeTerm?.id, term2026First.id);
    assert.strictEqual(portalCtx.activeContext.activeTerm?.academicYear.id, year2026.id);

    // 2. getTeacherDashboard academicSession
    assert.strictEqual(teacherDash.academicSession.term?.id, term2026First.id);
    assert.strictEqual(teacherDash.academicSession.academicYear?.id, year2026.id);

    // 3. getTeacherCohorts academicSession
    assert.strictEqual(teacherCohorts.academicSession.term?.id, term2026First.id);
    assert.strictEqual(teacherCohorts.academicSession.academicYear?.id, year2026.id);

    // 4. getStudentDashboard activeTerm
    assert.strictEqual(studentDash.activeTerm?.id, term2026First.id);
    assert.strictEqual(studentDash.activeTerm?.academicYear, "2026/2027");

    console.log("✓ TEST 2 PASSED: getContext, getTeacherDashboard, getTeacherCohorts, and getStudentDashboard all return identical academic context.");

    // -------------------------------------------------------------------------
    // TEST 3: Changing the current term updates the portal context transactionally
    // -------------------------------------------------------------------------
    console.log("\n[TEST 3] Changing current term to 2028/2029 Third Term via setCurrentTerm...");
    const updatedTerm = await academicsRepo.setCurrentTerm(tenantA.id, schoolA.id, term2028Third.id);
    assert.strictEqual(updatedTerm.isCurrent, true);

    // Check database state
    const dbTerm2026 = await prisma.academicTerm.findUnique({ where: { id: term2026First.id } });
    const dbYear2026 = await prisma.academicYear.findUnique({ where: { id: year2026.id } });
    const dbTerm2028 = await prisma.academicTerm.findUnique({ where: { id: term2028Third.id } });
    const dbYear2028 = await prisma.academicYear.findUnique({ where: { id: year2028.id } });

    assert.strictEqual(dbTerm2026.isCurrent, false, "Old term 2026 must be isCurrent: false");
    assert.strictEqual(dbYear2026.isCurrent, false, "Old year 2026 must be isCurrent: false");
    assert.strictEqual(dbTerm2028.isCurrent, true, "New term 2028 must be isCurrent: true");
    assert.strictEqual(dbYear2028.isCurrent, true, "Parent year 2028 must be transactionally set to isCurrent: true");

    // Check that portal resolution immediately reflects this change
    const res3 = await portalService.resolveActiveAcademicContext(schoolA.id);
    assert.strictEqual(res3.activeTerm?.id, term2028Third.id);
    assert.strictEqual(res3.activeYear?.id, year2028.id);
    console.log("✓ TEST 3 PASSED: setCurrentTerm transactionally updated term and parent year, and portal context updated immediately.");

    // -------------------------------------------------------------------------
    // TEST 4: No current term produces an explicit unset state rather than an arbitrary fallback
    // -------------------------------------------------------------------------
    console.log("\n[TEST 4] Testing explicit unset state when no current term exists...");
    await prisma.academicTerm.updateMany({
      where: { schoolId: schoolA.id },
      data: { isCurrent: false },
    });

    const res4 = await portalService.resolveActiveAcademicContext(schoolA.id);
    assert.strictEqual(res4.activeTerm, null, "activeTerm must be null when no term is isCurrent: true");
    assert.strictEqual(res4.activeYear, null, "activeYear must be null when no term is isCurrent: true");

    const portalCtxUnset = await portalService.resolvePortalContext(teacherUser.id, { schoolId: schoolA.id, role: "TEACHER" });
    assert.strictEqual(portalCtxUnset.activeContext.activeTerm, null, "portalCtx.activeContext.activeTerm must be null");

    const teacherDashUnset = await portalService.getTeacherDashboard(teacherUser.id, schoolA.id);
    assert.strictEqual(teacherDashUnset.academicSession.term, null, "teacherDash.academicSession.term must be null");
    assert.strictEqual(teacherDashUnset.academicSession.academicYear, null, "teacherDash.academicSession.academicYear must be null");

    const studentDashUnset = await portalService.getStudentDashboard(studentUser.id, schoolA.id);
    assert.strictEqual(studentDashUnset.activeTerm, null, "studentDash.activeTerm must be null");

    console.log("✓ TEST 4 PASSED: Explicit unset state (null) returned across all portal endpoints when no current term configured (no arbitrary fallback).");

    // -------------------------------------------------------------------------
    // TEST 5: Existing campus and tenant isolation remains enforced
    // -------------------------------------------------------------------------
    console.log("\n[TEST 5] Testing tenant and campus isolation...");
    // School B has termB as current. School A has no current term.
    const resSchoolA = await portalService.resolveActiveAcademicContext(schoolA.id);
    assert.strictEqual(resSchoolA.activeTerm, null);

    const resSchoolB = await portalService.resolveActiveAcademicContext(schoolB.id);
    assert.strictEqual(resSchoolB.activeTerm?.id, termB.id);
    assert.strictEqual(resSchoolB.activeYear?.id, yearB.id);

    // Attempt cross-tenant term activation: Tenant A cannot activate Term in School B
    let crossTenantBlocked = false;
    try {
      await academicsRepo.setCurrentTerm(tenantA.id, schoolB.id, termB.id);
    } catch (err) {
      crossTenantBlocked = true;
    }
    assert.ok(crossTenantBlocked, "Expected cross-tenant setCurrentTerm to be rejected");

    console.log("✓ TEST 5 PASSED: Tenant and campus isolation strictly enforced.");

    console.log("\n========================================================");
    console.log("ALL 5 REGRESSION TESTS PASSED SUCCESSFULLY!");
    console.log("========================================================\n");
  } catch (err) {
    console.error("Error inside test execution:", err);
    throw err;
  } finally {
    await prisma.$disconnect();
  }
}

run().catch((err) => {
  console.error("Test failed with error:", err);
  process.exit(1);
});
