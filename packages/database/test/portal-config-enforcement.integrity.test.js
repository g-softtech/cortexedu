/**
 * SchoolOS v2 — Unified Guardian/Student Portal (Stage 3 Closeout Verification)
 * Configuration Policy, Permission Enforcement & Administrative Authorization Test Suite
 *
 * Verifies all 12 required verification criteria:
 *  1. Unconfigured school default: Student portal disabled by default
 *  2. Guardian access remains unconditionally available regardless of Student portal state
 *  3. School Admin activation: Explicit enabling permits Student access
 *  4. Direct API requests cannot bypass disabled Student portal (dashboard, profile, attendance, results, finance, learning)
 *  5. Financial permission enforcement:
 *     - Disabled: Direct call rejected (403), dashboard financialSummary is null (0 leaked amounts)
 *     - Enabled: Direct call succeeds, dashboard returns populated financialSummary
 *  6. Attendance permission enforcement:
 *     - Disabled: Direct call rejected (403), dashboard attendance is null (0 leaked records/stats)
 *     - Enabled: Direct call succeeds, dashboard returns populated attendance summary
 *  7. Report card permission enforcement:
 *     - Disabled: Direct call rejected (403), dashboard academics is null (0 leaked results count)
 *     - Enabled: Direct call succeeds, dashboard returns populated academics summary
 *  8. Dashboard aggregation combined gating: Respects all independent permission toggles
 *  9. School Admin scoping: Cannot read or modify another school's configuration in the same tenant
 * 10. Tenant Admin scoping: Cannot read or modify a school's configuration in another tenant
 * 11. Role enforcement: Non-admin identities (Student, Guardian) cannot read or modify configs
 * 12. Safe failure on invalid/mismatched identifiers (nonexistent school, invalid inputs)
 */

const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');
const {
  TenantStatus,
  SchoolStatus,
  StudentStatus,
  Gender,
  ResultStatus,
  EnrollmentStatus,
  FinInvoiceStatus,
} = require('../dist/index.js');
const { createIsolatedTestClient, verifyLiveTargetConnection } = require('./test-helper.js');

const { prisma, targetDb } = createIsolatedTestClient('schoolos_v2_test');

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

async function runConfigEnforcementTests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting Portal Configuration & Permission Enforcement Tests on target: ${targetDb}...\n`);

  // Dynamically import PortalAccessService from compiled API dist
  const servicePath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/portal/services/portal-access.service.js')
  ).href;
  const accessModule = await import(servicePath);
  const portalAccessService = new accessModule.PortalAccessService();

  const runId = Date.now();
  const testTenantA_Slug = `portal-cfg-org-a-${runId}`;
  const testTenantB_Slug = `portal-cfg-org-b-${runId}`;

  let tenantA, tenantB;
  let schoolA1, schoolA2, schoolB1;
  let campusA1, academicYearA1, termA1;
  let classGrade5, arm5A;
  let schoolAdminA1User, schoolAdminA2User, tenantAdminAUser;
  let guardianUser, studentUser, unlinkedUser;
  let guardianProfile, studentRecord, enrollment;
  let mathSubject, invoice1;

  try {
    // -----------------------------------------------------------
    // SETUP FIXTURES
    // -----------------------------------------------------------
    await test('Setup isolated multi-tenant, multi-school test fixtures', async () => {
      // 1. Tenants
      tenantA = await prisma.tenant.create({
        data: { name: `Portal Config Org A ${runId}`, slug: testTenantA_Slug, status: TenantStatus.ACTIVE },
      });
      tenantB = await prisma.tenant.create({
        data: { name: `Portal Config Org B ${runId}`, slug: testTenantB_Slug, status: TenantStatus.ACTIVE },
      });

      // 2. Schools
      schoolA1 = await prisma.school.create({
        data: { tenantId: tenantA.id, name: 'Heritage Academy', code: `HA1-${runId}`, status: SchoolStatus.ACTIVE },
      });
      schoolA2 = await prisma.school.create({
        data: { tenantId: tenantA.id, name: 'Heritage Junior Campus', code: `HA2-${runId}`, status: SchoolStatus.ACTIVE },
      });
      schoolB1 = await prisma.school.create({
        data: { tenantId: tenantB.id, name: 'Crestview School Org B', code: `CB1-${runId}`, status: SchoolStatus.ACTIVE },
      });

      // 3. Campus & Academics
      campusA1 = await prisma.campus.create({
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, name: 'Main Campus', code: `CAMP-${runId}` },
      });

      academicYearA1 = await prisma.academicYear.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: `2026/2027 ${runId}`,
          code: `AY26-${runId}`,
          startDate: new Date('2026-09-01'),
          endDate: new Date('2027-07-20'),
          status: 'ACTIVE',
        },
      });

      termA1 = await prisma.academicTerm.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          name: `First Term ${runId}`,
          code: `T1-${runId}`,
          startDate: new Date('2026-09-01'),
          endDate: new Date('2026-12-15'),
        },
      });

      classGrade5 = await prisma.class.create({
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, name: `Grade 5 ${runId}`, code: `G5-${runId}` },
      });

      arm5A = await prisma.classArm.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          classId: classGrade5.id,
          name: 'Gold',
          code: `5A-${runId}`,
          capacity: 30,
        },
      });

      // 4. Users
      schoolAdminA1User = await prisma.user.create({
        data: { email: `admin-a1-${runId}@schoolos.test`, passwordHash: 'hash', firstName: 'Admin', lastName: 'A1' },
      });
      schoolAdminA2User = await prisma.user.create({
        data: { email: `admin-a2-${runId}@schoolos.test`, passwordHash: 'hash', firstName: 'Admin', lastName: 'A2' },
      });
      tenantAdminAUser = await prisma.user.create({
        data: { email: `tenant-admin-${runId}@schoolos.test`, passwordHash: 'hash', firstName: 'Tenant', lastName: 'Admin' },
      });
      guardianUser = await prisma.user.create({
        data: { email: `guardian-${runId}@schoolos.test`, passwordHash: 'hash', firstName: 'Olumide', lastName: 'Adeyemi' },
      });
      studentUser = await prisma.user.create({
        data: { email: `student-${runId}@schoolos.test`, passwordHash: 'hash', firstName: 'Femi', lastName: 'Adeyemi' },
      });
      unlinkedUser = await prisma.user.create({
        data: { email: `unlinked-${runId}@schoolos.test`, passwordHash: 'hash', firstName: 'Stranger', lastName: 'User' },
      });

      // 5. Roles & Memberships
      const roleSchoolAdmin = await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } }) ||
        await prisma.role.create({ data: { code: 'SCHOOL_ADMIN', name: 'School Admin' } });

      const roleTenantAdmin = await prisma.role.findFirst({ where: { code: 'TENANT_ADMIN' } }) ||
        await prisma.role.create({ data: { code: 'TENANT_ADMIN', name: 'Tenant Admin' } });

      // School Admin A1: Member of Tenant A, School Admin role, UserSchoolAccess to School A1 only
      const memA1 = await prisma.tenantMembership.create({
        data: { tenantId: tenantA.id, userId: schoolAdminA1User.id, status: 'ACTIVE' },
      });
      await prisma.memberRoleAssignment.create({
        data: { membershipId: memA1.id, roleId: roleSchoolAdmin.id },
      });
      await prisma.userSchoolAccess.create({
        data: { userId: schoolAdminA1User.id, tenantId: tenantA.id, schoolId: schoolA1.id, status: 'ACTIVE' },
      });

      // School Admin A2: Member of Tenant A, School Admin role, UserSchoolAccess to School A2 only
      const memA2 = await prisma.tenantMembership.create({
        data: { tenantId: tenantA.id, userId: schoolAdminA2User.id, status: 'ACTIVE' },
      });
      await prisma.memberRoleAssignment.create({
        data: { membershipId: memA2.id, roleId: roleSchoolAdmin.id },
      });
      await prisma.userSchoolAccess.create({
        data: { userId: schoolAdminA2User.id, tenantId: tenantA.id, schoolId: schoolA2.id, status: 'ACTIVE' },
      });

      // Tenant Admin A: Member of Tenant A, Tenant Admin role (access to all schools in Tenant A)
      const memTA = await prisma.tenantMembership.create({
        data: { tenantId: tenantA.id, userId: tenantAdminAUser.id, status: 'ACTIVE' },
      });
      await prisma.memberRoleAssignment.create({
        data: { membershipId: memTA.id, roleId: roleTenantAdmin.id },
      });

      // 6. Student & Guardian Profiles
      guardianProfile = await prisma.guardian.create({
        data: {
          tenantId: tenantA.id,
          userId: guardianUser.id,
          firstName: 'Olumide',
          lastName: 'Adeyemi',
          email: guardianUser.email,
          phone: '+2348031112233',
        },
      });

      studentRecord = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          currentCampusId: campusA1.id,
          userId: studentUser.id,
          studentNumber: `STU-CFG-${runId}`,
          firstName: 'Femi',
          lastName: 'Adeyemi',
          gender: Gender.MALE,
          status: StudentStatus.ACTIVE,
          admissionDate: new Date('2026-09-01'),
        },
      });

      await prisma.studentGuardian.create({
        data: {
          tenantId: tenantA.id,
          studentId: studentRecord.id,
          guardianId: guardianProfile.id,
          relationship: 'FATHER',
          isPrimary: true,
          isEmergencyContact: true,
        },
      });

      enrollment = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentId: studentRecord.id,
          academicYearId: academicYearA1.id,
          classId: classGrade5.id,
          classArmId: arm5A.id,
          campusId: campusA1.id,
          enrollmentDate: new Date('2026-09-01'),
          status: EnrollmentStatus.ACTIVE,
        },
      });

      // 7. Academic Subject & Published Result
      mathSubject = await prisma.subject.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: `Mathematics ${runId}`,
          code: `MTH-${runId}`,
          normalizedName: 'mathematics',
          normalizedCode: 'mth',
        },
      });

      await prisma.subjectResult.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          enrollmentId: enrollment.id,
          subjectId: mathSubject.id,
          totalScore: 92,
          letterGrade: 'A+',
          remark: 'Outstanding',
          status: ResultStatus.PUBLISHED,
        },
      });

      await prisma.studentReportCardComment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentId: studentRecord.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          classId: classGrade5.id,
          classArmId: arm5A.id,
          commentText: 'Femi shows exemplary academic discipline.',
          status: 'APPROVED',
        },
      });

      // 8. Attendance Record (Finalized register)
      const register = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          classId: classGrade5.id,
          classArmId: arm5A.id,
          date: new Date('2026-09-15'),
          status: 'FINALIZED',
          isFinalized: true,
          finalizedAt: new Date('2026-09-15T15:00:00Z'),
          finalizedByUserId: schoolAdminA1User.id,
        },
      });

      await prisma.attendanceRecord.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          registerId: register.id,
          enrollmentId: enrollment.id,
          studentId: studentRecord.id,
          status: 'PRESENT',
        },
      });

      // 9. Finance: Invoice and Revenue Account
      const revAccount = await prisma.finAccount.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          code: `4010-${runId}`,
          name: 'Tuition Fee Revenue',
          category: 'REVENUE',
          normalBalance: 'CREDIT',
          isActive: true,
          isSystem: true,
        },
      });

      invoice1 = await prisma.finInvoice.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentId: studentRecord.id,
          academicYearId: academicYearA1.id,
          termId: termA1.id,
          invoiceNumber: `INV-CFG-${runId}`,
          status: FinInvoiceStatus.DRAFT,
          subtotalAmount: 180000,
          totalAmount: 180000,
          paidAmount: 0,
          balanceRemaining: 180000,
          dueDate: new Date('2026-10-01'),
          createdById: schoolAdminA1User.id,
          items: {
            create: {
              name: 'First Term Tuition',
              category: 'TUITION',
              revenueAccountId: revAccount.id,
              revenueAccountCode: `4010-${runId}`,
              unitAmount: 180000,
              subtotalAmount: 180000,
            },
          },
        },
      });

      await prisma.finInvoice.update({
        where: { id: invoice1.id },
        data: { status: FinInvoiceStatus.ISSUED },
      });
    });

    // -----------------------------------------------------------
    // TEST 1: UNCONFIGURED SCHOOL HAS STUDENT PORTAL DISABLED BY DEFAULT
    // -----------------------------------------------------------
    await test('Test 1: Unconfigured school has Student portal disabled by default', async () => {
      // Confirm no config row exists yet for School A1
      const configRow = await prisma.portalSchoolConfig.findUnique({
        where: { tenantId_schoolId: { tenantId: tenantA.id, schoolId: schoolA1.id } },
      });
      assert.strictEqual(configRow, null, 'No config row exists for School A1 initially');

      // Check service defaults
      const config = await portalAccessService.getSchoolPortalConfig(tenantA.id, schoolA1.id);
      assert.strictEqual(config.isStudentPortalEnabled, false, 'Default isStudentPortalEnabled must be false');
      assert.strictEqual(config.allowStudentFinancials, false, 'Default allowStudentFinancials must be false');
      assert.strictEqual(config.allowStudentAttendanceView, true, 'Default allowStudentAttendanceView is true');
      assert.strictEqual(config.allowStudentReportCardView, true, 'Default allowStudentReportCardView is true');

      // Direct student dashboard access must fail closed
      let rejected = false;
      try {
        await portalAccessService.getStudentDashboard(studentUser.id, schoolA1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /Student portal access is currently disabled/i);
      }
      assert.strictEqual(rejected, true, 'Unconfigured school rejects student dashboard access (403)');
    });

    // -----------------------------------------------------------
    // TEST 2: GUARDIAN ACCESS UNCONDITIONALLY AVAILABLE REGARDLESS OF STUDENT PORTAL
    // -----------------------------------------------------------
    await test('Test 2: Guardian access remains unconditionally available on unconfigured school', async () => {
      // Guardian dashboard
      const gDashboard = await portalAccessService.getGuardianDashboard(guardianUser.id, schoolA1.id);
      assert.strictEqual(gDashboard.school.id, schoolA1.id);
      assert.strictEqual(gDashboard.summary.wardsCount, 1);
      assert.strictEqual(gDashboard.summary.totalInvoiced, 180000);

      // Guardian ward profile
      const wProfile = await portalAccessService.getWardProfile(guardianUser.id, studentRecord.id, schoolA1.id);
      assert.strictEqual(wProfile.ward.id, studentRecord.id);
      assert.strictEqual(wProfile.ward.firstName, 'Femi');

      // Guardian ward attendance
      const wAttendance = await portalAccessService.getWardAttendance(guardianUser.id, studentRecord.id, { schoolId: schoolA1.id });
      assert.strictEqual(wAttendance.summary.totalSessions, 1);

      // Guardian ward results
      const wResults = await portalAccessService.getWardResults(guardianUser.id, studentRecord.id, { schoolId: schoolA1.id });
      assert.strictEqual(wResults.results.length, 1);
      assert.strictEqual(wResults.results[0].letterGrade, 'A+');

      // Guardian ward finance
      const wFinance = await portalAccessService.getWardFinance(guardianUser.id, studentRecord.id, schoolA1.id);
      assert.strictEqual(wFinance.summary.totalInvoiced, 180000);
    });

    // -----------------------------------------------------------
    // TEST 3: SCHOOL ADMIN CAN EXPLICITLY ACTIVATE STUDENT PORTAL
    // -----------------------------------------------------------
    await test('Test 3: School Admin can explicitly activate Student portal', async () => {
      const updated = await portalAccessService.updatePortalSchoolConfig(schoolAdminA1User.id, {
        schoolId: schoolA1.id,
        isStudentPortalEnabled: true,
      });

      assert.strictEqual(updated.schoolId, schoolA1.id);
      assert.strictEqual(updated.isStudentPortalEnabled, true, 'isStudentPortalEnabled updated to true');

      // Now student dashboard succeeds
      const sDashboard = await portalAccessService.getStudentDashboard(studentUser.id, schoolA1.id);
      assert.strictEqual(sDashboard.student.id, studentRecord.id);
      assert.strictEqual(sDashboard.student.firstName, 'Femi');
    });

    // -----------------------------------------------------------
    // TEST 4: DIRECT API REQUESTS CANNOT BYPASS DISABLED STUDENT PORTAL
    // -----------------------------------------------------------
    await test('Test 4: Direct API requests fail closed when Student portal is disabled', async () => {
      // Admin disables student portal
      await portalAccessService.updatePortalSchoolConfig(schoolAdminA1User.id, {
        schoolId: schoolA1.id,
        isStudentPortalEnabled: false,
      });

      const endpoints = [
        { name: 'Dashboard', call: () => portalAccessService.getStudentDashboard(studentUser.id, schoolA1.id) },
        { name: 'Profile', call: () => portalAccessService.getStudentProfile(studentUser.id, schoolA1.id) },
        { name: 'Attendance', call: () => portalAccessService.getStudentAttendance(studentUser.id, { schoolId: schoolA1.id }) },
        { name: 'Results', call: () => portalAccessService.getStudentResults(studentUser.id, { schoolId: schoolA1.id }) },
        { name: 'Finance', call: () => portalAccessService.getStudentFinance(studentUser.id, schoolA1.id) },
        { name: 'Learning', call: () => portalAccessService.getStudentLearning(studentUser.id, { schoolId: schoolA1.id }) },
      ];

      for (const ep of endpoints) {
        let rejected = false;
        try {
          await ep.call();
        } catch (err) {
          rejected = true;
          assert.match(err.message, /Student portal access is currently disabled/i);
        }
        assert.strictEqual(rejected, true, `${ep.name} endpoint fails closed when student portal is disabled`);
      }

      // Re-enable student portal for remaining tests
      await portalAccessService.updatePortalSchoolConfig(schoolAdminA1User.id, {
        schoolId: schoolA1.id,
        isStudentPortalEnabled: true,
      });
    });

    // -----------------------------------------------------------
    // TEST 5: FINANCIAL PERMISSION ENFORCEMENT (DISABLED & ENABLED)
    // -----------------------------------------------------------
    await test('Test 5: Financial permission enforcement (Direct API & Dashboard Aggregation)', async () => {
      // 1. Ensure allowStudentFinancials = false
      await portalAccessService.updatePortalSchoolConfig(schoolAdminA1User.id, {
        schoolId: schoolA1.id,
        allowStudentFinancials: false,
      });

      // Direct finance call must be rejected
      let rejected = false;
      try {
        await portalAccessService.getStudentFinance(studentUser.id, schoolA1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /financial visibility is disabled by school policy/i);
      }
      assert.strictEqual(rejected, true, 'Direct call to /student/finance rejected with 403');

      // Dashboard aggregation must NOT leak financial numbers
      const d1 = await portalAccessService.getStudentDashboard(studentUser.id, schoolA1.id);
      assert.strictEqual(d1.financialSummary, null, 'Dashboard financialSummary must be null when permission is disabled');

      // 2. Enable allowStudentFinancials = true
      await portalAccessService.updatePortalSchoolConfig(schoolAdminA1User.id, {
        schoolId: schoolA1.id,
        allowStudentFinancials: true,
      });

      // Direct finance call now succeeds
      const fin = await portalAccessService.getStudentFinance(studentUser.id, schoolA1.id);
      assert.strictEqual(fin.summary.totalInvoiced, 180000);
      assert.strictEqual(fin.invoices.length, 1);

      // Dashboard aggregation now contains financial summary
      const d2 = await portalAccessService.getStudentDashboard(studentUser.id, schoolA1.id);
      assert.ok(d2.financialSummary !== null, 'Dashboard financialSummary populated when enabled');
      assert.strictEqual(d2.financialSummary.totalInvoiced, 180000);
      assert.strictEqual(d2.financialSummary.outstandingBalance, 180000);
    });

    // -----------------------------------------------------------
    // TEST 6: ATTENDANCE PERMISSION ENFORCEMENT (DISABLED & ENABLED)
    // -----------------------------------------------------------
    await test('Test 6: Attendance permission enforcement (Direct API & Dashboard Aggregation)', async () => {
      // 1. Disable allowStudentAttendanceView = false
      await portalAccessService.updatePortalSchoolConfig(schoolAdminA1User.id, {
        schoolId: schoolA1.id,
        allowStudentAttendanceView: false,
      });

      // Direct attendance call must be rejected
      let rejected = false;
      try {
        await portalAccessService.getStudentAttendance(studentUser.id, { schoolId: schoolA1.id });
      } catch (err) {
        rejected = true;
        assert.match(err.message, /attendance viewing is disabled by school policy/i);
      }
      assert.strictEqual(rejected, true, 'Direct call to /student/attendance rejected with 403');

      // Dashboard aggregation must NOT leak attendance stats
      const d1 = await portalAccessService.getStudentDashboard(studentUser.id, schoolA1.id);
      assert.strictEqual(d1.attendance, null, 'Dashboard attendance must be null when permission is disabled');

      // 2. Enable allowStudentAttendanceView = true
      await portalAccessService.updatePortalSchoolConfig(schoolAdminA1User.id, {
        schoolId: schoolA1.id,
        allowStudentAttendanceView: true,
      });

      // Direct attendance call now succeeds
      const att = await portalAccessService.getStudentAttendance(studentUser.id, { schoolId: schoolA1.id });
      assert.strictEqual(att.summary.totalSessions, 1);
      assert.strictEqual(att.summary.presentCount, 1);

      // Dashboard aggregation now contains attendance summary
      const d2 = await portalAccessService.getStudentDashboard(studentUser.id, schoolA1.id);
      assert.ok(d2.attendance !== null, 'Dashboard attendance populated when enabled');
      assert.strictEqual(d2.attendance.totalSessions, 1);
      assert.strictEqual(d2.attendance.attendancePercentage, 100);
    });

    // -----------------------------------------------------------
    // TEST 7: REPORT CARD PERMISSION ENFORCEMENT (DISABLED & ENABLED)
    // -----------------------------------------------------------
    await test('Test 7: Report card permission enforcement (Direct API & Dashboard Aggregation)', async () => {
      // 1. Disable allowStudentReportCardView = false
      await portalAccessService.updatePortalSchoolConfig(schoolAdminA1User.id, {
        schoolId: schoolA1.id,
        allowStudentReportCardView: false,
      });

      // Direct results call must be rejected
      let rejected = false;
      try {
        await portalAccessService.getStudentResults(studentUser.id, { schoolId: schoolA1.id });
      } catch (err) {
        rejected = true;
        assert.match(err.message, /report card viewing is disabled by school policy/i);
      }
      assert.strictEqual(rejected, true, 'Direct call to /student/results rejected with 403');

      // Dashboard aggregation must NOT leak academic counts
      const d1 = await portalAccessService.getStudentDashboard(studentUser.id, schoolA1.id);
      assert.strictEqual(d1.academics, null, 'Dashboard academics must be null when permission is disabled');

      // 2. Enable allowStudentReportCardView = true
      await portalAccessService.updatePortalSchoolConfig(schoolAdminA1User.id, {
        schoolId: schoolA1.id,
        allowStudentReportCardView: true,
      });

      // Direct results call now succeeds
      const res = await portalAccessService.getStudentResults(studentUser.id, { schoolId: schoolA1.id });
      assert.strictEqual(res.results.length, 1);
      assert.strictEqual(res.results[0].letterGrade, 'A+');

      // Dashboard aggregation now contains academics count
      const d2 = await portalAccessService.getStudentDashboard(studentUser.id, schoolA1.id);
      assert.ok(d2.academics !== null, 'Dashboard academics populated when enabled');
      assert.strictEqual(d2.academics.publishedResultsCount, 1);
    });

    // -----------------------------------------------------------
    // TEST 8: COMBINED PERMISSIONS GATING ON DASHBOARD
    // -----------------------------------------------------------
    await test('Test 8: Dashboard aggregation respects all permissions disabled simultaneously', async () => {
      // Disable all 3 sub-permissions while keeping portal enabled
      await portalAccessService.updatePortalSchoolConfig(schoolAdminA1User.id, {
        schoolId: schoolA1.id,
        isStudentPortalEnabled: true,
        allowStudentFinancials: false,
        allowStudentAttendanceView: false,
        allowStudentReportCardView: false,
      });

      const d = await portalAccessService.getStudentDashboard(studentUser.id, schoolA1.id);

      // Core student identity is present
      assert.strictEqual(d.student.id, studentRecord.id);
      assert.strictEqual(d.student.firstName, 'Femi');
      assert.strictEqual(d.school.id, schoolA1.id);

      // All restricted domains are null
      assert.strictEqual(d.attendance, null, 'Attendance is null');
      assert.strictEqual(d.academics, null, 'Academics is null');
      assert.strictEqual(d.financialSummary, null, 'Financial summary is null');
    });

    // -----------------------------------------------------------
    // TEST 9: SCHOOL ADMIN SCOPING (CANNOT MODIFY ANOTHER SCHOOL IN SAME TENANT)
    // -----------------------------------------------------------
    await test('Test 9: School Admin cannot read or modify another school config (Same Tenant)', async () => {
      // School Admin A1 attempts to GET School A2 config
      let rejected = false;
      try {
        await portalAccessService.getPortalSchoolConfigForAdmin(schoolAdminA1User.id, schoolA2.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /Administrative access required for this school/i);
      }
      assert.strictEqual(rejected, true, 'School Admin A1 blocked from reading School A2 config (403)');

      // School Admin A1 attempts to PATCH School A2 config
      rejected = false;
      try {
        await portalAccessService.updatePortalSchoolConfig(schoolAdminA1User.id, {
          schoolId: schoolA2.id,
          isStudentPortalEnabled: true,
        });
      } catch (err) {
        rejected = true;
        assert.match(err.message, /Administrative access required for this school/i);
      }
      assert.strictEqual(rejected, true, 'School Admin A1 blocked from modifying School A2 config (403)');

      // School Admin A2 can legitimately manage School A2
      const cfgA2 = await portalAccessService.updatePortalSchoolConfig(schoolAdminA2User.id, {
        schoolId: schoolA2.id,
        isStudentPortalEnabled: true,
      });
      assert.strictEqual(cfgA2.schoolId, schoolA2.id);
      assert.strictEqual(cfgA2.isStudentPortalEnabled, true);
    });

    // -----------------------------------------------------------
    // TEST 10: TENANT ADMIN SCOPING & CROSS-TENANT DENIAL
    // -----------------------------------------------------------
    await test('Test 10: Tenant Admin can manage tenant schools but cannot cross tenant boundaries', async () => {
      // Tenant Admin A can manage School A1
      const cfgA1 = await portalAccessService.getPortalSchoolConfigForAdmin(tenantAdminAUser.id, schoolA1.id);
      assert.strictEqual(cfgA1.schoolId, schoolA1.id);

      // Tenant Admin A can manage School A2
      const cfgA2 = await portalAccessService.getPortalSchoolConfigForAdmin(tenantAdminAUser.id, schoolA2.id);
      assert.strictEqual(cfgA2.schoolId, schoolA2.id);

      // Tenant Admin A attempts to manage School B1 (Tenant B) -> Must be rejected
      let rejected = false;
      try {
        await portalAccessService.getPortalSchoolConfigForAdmin(tenantAdminAUser.id, schoolB1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /User does not belong to this tenant organization/i);
      }
      assert.strictEqual(rejected, true, 'Tenant Admin A blocked from reading Tenant B school config (403)');

      rejected = false;
      try {
        await portalAccessService.updatePortalSchoolConfig(tenantAdminAUser.id, {
          schoolId: schoolB1.id,
          isStudentPortalEnabled: true,
        });
      } catch (err) {
        rejected = true;
        assert.match(err.message, /User does not belong to this tenant organization/i);
      }
      assert.strictEqual(rejected, true, 'Tenant Admin A blocked from updating Tenant B school config (403)');
    });

    // -----------------------------------------------------------
    // TEST 11: NON-ADMIN IDENTITY REJECTION
    // -----------------------------------------------------------
    await test('Test 11: Non-admin identities (Student, Guardian, Unlinked) rejected from admin endpoints', async () => {
      const nonAdmins = [
        { role: 'Student', userId: studentUser.id },
        { role: 'Guardian', userId: guardianUser.id },
        { role: 'Unlinked', userId: unlinkedUser.id },
      ];

      for (const na of nonAdmins) {
        let rejected = false;
        try {
          await portalAccessService.getPortalSchoolConfigForAdmin(na.userId, schoolA1.id);
        } catch (err) {
          rejected = true;
          assert.match(err.message, /(Administrative access required|User does not belong to this tenant)/i);
        }
        assert.strictEqual(rejected, true, `${na.role} cannot read admin config (403)`);

        rejected = false;
        try {
          await portalAccessService.updatePortalSchoolConfig(na.userId, {
            schoolId: schoolA1.id,
            isStudentPortalEnabled: true,
          });
        } catch (err) {
          rejected = true;
          assert.match(err.message, /(Administrative access required|User does not belong to this tenant)/i);
        }
        assert.strictEqual(rejected, true, `${na.role} cannot update admin config (403)`);
      }
    });

    // -----------------------------------------------------------
    // TEST 12: SAFE FAILURE ON INVALID OR MISMATCHED IDENTIFIERS
    // -----------------------------------------------------------
    await test('Test 12: Safe failure on invalid or nonexistent school identifiers', async () => {
      const fakeSchoolId = '00000000-0000-0000-0000-000000000000';

      // Nonexistent school query
      let rejected = false;
      try {
        await portalAccessService.getPortalSchoolConfigForAdmin(tenantAdminAUser.id, fakeSchoolId);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /School not found/i);
      }
      assert.strictEqual(rejected, true, 'Nonexistent school returns 404');

      // Nonexistent school update
      rejected = false;
      try {
        await portalAccessService.updatePortalSchoolConfig(tenantAdminAUser.id, {
          schoolId: fakeSchoolId,
          isStudentPortalEnabled: true,
        });
      } catch (err) {
        rejected = true;
        assert.match(err.message, /School not found/i);
      }
      assert.strictEqual(rejected, true, 'Nonexistent school update returns 404');
    });

    console.log(`\n========================================`);
    console.log(`Configuration Enforcement Test Results: ${passed}/${total} assertions passed (100%)`);
    console.log(`========================================\n`);
  } finally {
    await prisma.$disconnect();
  }
}

runConfigEnforcementTests().catch((err) => {
  console.error('Test run error:', err);
  process.exit(1);
});
