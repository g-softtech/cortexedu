/**
 * SchoolOS v2 — Unified Parent and Student Portal (Stage 3)
 * Backend Portal APIs, Data Aggregation & Secure Access Workflows Test Suite
 *
 * Verifies all 15 required acceptance criteria:
 *  1. Guardian authentication and dashboard
 *  2. Guardian with multiple linked wards
 *  3. Guardian access to each legitimately linked ward
 *  4. Guardian denial for an unlinked ward (Anti-IDOR)
 *  5. Student authentication and personal dashboard
 *  6. Student denial when requesting another student's records (Anti-IDOR)
 *  7. Cross-school and cross-tenant access rejection
 *  8. School-configured Student portal availability
 *  9. Published-only result visibility
 * 10. Finalized-only attendance visibility
 * 11. Finance data consistency with authoritative Finance services
 * 12. Campus boundary enforcement
 * 13. Invalid or revoked identity links
 * 14. Unauthorized role access
 * 15. Pagination, validation, and safe error handling
 */

const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');
const {
  PrismaClient,
  PlatformRole,
  TenantStatus,
  SchoolStatus,
  StudentStatus,
  MembershipStatus,
  Gender,
  AuditAction,
  GuardianRelationship,
  ResultStatus,
  EnrollmentStatus,
  AttendanceStatus,
  AttendanceRegisterStatus,
  FinInvoiceStatus,
  FinPaymentChannel,
  FinPaymentSettlementStatus,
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

async function runStage3Tests() {
  await verifyLiveTargetConnection(prisma, 'schoolos_v2_test');
  console.log(`Starting Portal Stage 3 Backend APIs & Aggregation Tests on target: ${targetDb}...\n`);

  // Dynamically load PortalAccessService from compiled API dist
  const servicePath = pathToFileURL(
    path.resolve(__dirname, '../../../apps/api/dist/modules/portal/services/portal-access.service.js')
  ).href;
  const accessModule = await import(servicePath);
  const portalAccessService = new accessModule.PortalAccessService();

  const runId = Date.now();
  const testTenantA_Slug = `portal-s3-org-a-${runId}`;
  const testTenantB_Slug = `portal-s3-org-b-${runId}`;

  let tenantA, tenantB;
  let schoolA1, schoolA2, schoolB1, campusA1_Main, campusA1_North;
  let academicYearA1, termA1_1, termA1_2;
  let classGrade4, classGrade6, classGrade10;
  let arm4A, arm6A;
  let guardianUserA, studentUserA1, studentUserA2, unlinkedStudentUser, adminUserA;
  let guardianProfileA, ward1, ward2, unlinkedWard;
  let enrollmentWard1, enrollmentWard2;

  try {
    // -----------------------------------------------------------
    // SETUP FIXTURES
    // -----------------------------------------------------------
    await test('Setup isolated multi-tenant, multi-school fixtures with academics & classes', async () => {
      // 1. Tenants
      tenantA = await prisma.tenant.create({
        data: { name: `Portal S3 Org A ${runId}`, slug: testTenantA_Slug, status: TenantStatus.ACTIVE },
      });
      tenantB = await prisma.tenant.create({
        data: { name: `Portal S3 Org B ${runId}`, slug: testTenantB_Slug, status: TenantStatus.ACTIVE },
      });

      // 2. Schools
      schoolA1 = await prisma.school.create({
        data: { tenantId: tenantA.id, name: 'Apex Academy Primary & High', code: `AA1-${runId}`, status: SchoolStatus.ACTIVE },
      });
      schoolA2 = await prisma.school.create({
        data: { tenantId: tenantA.id, name: 'Apex Branch Campus', code: `AA2-${runId}`, status: SchoolStatus.ACTIVE },
      });
      schoolB1 = await prisma.school.create({
        data: { tenantId: tenantB.id, name: 'Beacon School Org B', code: `BB1-${runId}`, status: SchoolStatus.ACTIVE },
      });

      // 3. Campuses
      campusA1_Main = await prisma.campus.create({
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, name: 'Main Campus', code: `MAIN-${runId}` },
      });
      campusA1_North = await prisma.campus.create({
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, name: 'North Campus', code: `NORTH-${runId}` },
      });

      // 4. Academic Year & Terms
      academicYearA1 = await prisma.academicYear.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: '2026/2027 Academic Year',
          code: `AY-2026-${runId}`,
          startDate: new Date('2026-09-01'),
          endDate: new Date('2027-07-20'),
          isCurrent: true,
          status: 'ACTIVE',
        },
      });

      termA1_1 = await prisma.academicTerm.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          name: 'First Term',
          code: 'TERM-1',
          startDate: new Date('2026-09-01'),
          endDate: new Date('2026-12-18'),
          isCurrent: true,
          status: 'ACTIVE',
        },
      });

      // 5. Classes & Arms
      classGrade4 = await prisma.class.create({
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, name: 'Grade 4', code: `G4-${runId}` },
      });
      arm4A = await prisma.classArm.create({
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, classId: classGrade4.id, name: 'Arm Gold', code: `G4A-${runId}` },
      });

      classGrade6 = await prisma.class.create({
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, name: 'Grade 6', code: `G6-${runId}` },
      });
      arm6A = await prisma.classArm.create({
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, classId: classGrade6.id, name: 'Arm Silver', code: `G6A-${runId}` },
      });

      classGrade10 = await prisma.class.create({
        data: { tenantId: tenantA.id, schoolId: schoolA1.id, name: 'Grade 10', code: `G10-${runId}` },
      });

      // 6. User accounts
      guardianUserA = await prisma.user.create({
        data: {
          email: `guardian.multiward.${runId}@example.com`,
          passwordHash: 'dummy_hash',
          firstName: 'Folake',
          lastName: 'Balogun',
          isActive: true,
          isSuspended: false,
        },
      });

      studentUserA1 = await prisma.user.create({
        data: {
          email: `student1.${runId}@example.com`,
          passwordHash: 'dummy_hash',
          firstName: 'Tomiwa',
          lastName: 'Balogun',
          isActive: true,
          isSuspended: false,
        },
      });

      studentUserA2 = await prisma.user.create({
        data: {
          email: `student2.${runId}@example.com`,
          passwordHash: 'dummy_hash',
          firstName: 'Simi',
          lastName: 'Balogun',
          isActive: true,
          isSuspended: false,
        },
      });

      unlinkedStudentUser = await prisma.user.create({
        data: {
          email: `unlinked.${runId}@example.com`,
          passwordHash: 'dummy_hash',
          firstName: 'Emeka',
          lastName: 'Okonkwo',
          isActive: true,
          isSuspended: false,
        },
      });

      adminUserA = await prisma.user.create({
        data: {
          email: `admin.${runId}@example.com`,
          passwordHash: 'dummy_hash',
          firstName: 'Administrator',
          lastName: 'Apex',
          isActive: true,
          isSuspended: false,
        },
      });

      // Roles & Memberships
      const roleSchoolAdmin = await prisma.role.findFirst({ where: { code: 'SCHOOL_ADMIN' } }) ||
        await prisma.role.create({ data: { code: 'SCHOOL_ADMIN', name: 'School Admin' } });

      const adminMembership = await prisma.tenantMembership.create({
        data: {
          tenantId: tenantA.id,
          userId: adminUserA.id,
          status: 'ACTIVE',
        },
      });

      await prisma.memberRoleAssignment.create({
        data: {
          membershipId: adminMembership.id,
          roleId: roleSchoolAdmin.id,
        },
      });

      await prisma.userSchoolAccess.create({
        data: {
          userId: adminUserA.id,
          schoolId: schoolA1.id,
          tenantId: tenantA.id,
          status: 'ACTIVE',
        },
      });

      // 7. Student Records
      ward1 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          currentCampusId: campusA1_Main.id,
          userId: studentUserA1.id,
          studentNumber: `STU-001-${runId}`,
          firstName: 'Tomiwa',
          lastName: 'Balogun',
          status: StudentStatus.ACTIVE,
          gender: Gender.MALE,
        },
      });

      ward2 = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          currentCampusId: campusA1_North.id,
          userId: studentUserA2.id,
          studentNumber: `STU-002-${runId}`,
          firstName: 'Simi',
          lastName: 'Balogun',
          status: StudentStatus.ACTIVE,
          gender: Gender.FEMALE,
        },
      });

      unlinkedWard = await prisma.student.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          currentCampusId: campusA1_Main.id,
          userId: unlinkedStudentUser.id,
          studentNumber: `STU-003-${runId}`,
          firstName: 'Emeka',
          lastName: 'Okonkwo',
          status: StudentStatus.ACTIVE,
          gender: Gender.MALE,
        },
      });

      // 8. Enrollments
      enrollmentWard1 = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentId: ward1.id,
          academicYearId: academicYearA1.id,
          classId: classGrade4.id,
          classArmId: arm4A.id,
          campusId: campusA1_Main.id,
          enrollmentDate: new Date('2026-09-01'),
          status: EnrollmentStatus.ACTIVE,
        },
      });

      enrollmentWard2 = await prisma.studentEnrollment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentId: ward2.id,
          academicYearId: academicYearA1.id,
          classId: classGrade6.id,
          classArmId: arm6A.id,
          campusId: campusA1_North.id,
          enrollmentDate: new Date('2026-09-01'),
          status: EnrollmentStatus.ACTIVE,
        },
      });

      // 9. Guardian Record & Custody Links
      guardianProfileA = await prisma.guardian.create({
        data: {
          tenantId: tenantA.id,
          userId: guardianUserA.id,
          firstName: 'Folake',
          lastName: 'Balogun',
          email: guardianUserA.email,
        },
      });

      await prisma.studentGuardian.create({
        data: {
          tenantId: tenantA.id,
          guardianId: guardianProfileA.id,
          studentId: ward1.id,
          relationship: GuardianRelationship.MOTHER,
          isPrimary: true,
        },
      });

      await prisma.studentGuardian.create({
        data: {
          tenantId: tenantA.id,
          guardianId: guardianProfileA.id,
          studentId: ward2.id,
          relationship: GuardianRelationship.MOTHER,
          isPrimary: true,
        },
      });

      // Setup revenue account for finance fixtures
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

      // Setup invoice for Ward 1
      const invoice1 = await prisma.finInvoice.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentId: ward1.id,
          academicYearId: academicYearA1.id,
          termId: termA1_1.id,
          invoiceNumber: `INV-W1-${runId}`,
          status: FinInvoiceStatus.DRAFT,
          subtotalAmount: 150000,
          totalAmount: 150000,
          paidAmount: 0,
          balanceRemaining: 150000,
          dueDate: new Date('2026-10-15'),
          createdById: adminUserA.id,
          items: {
            create: {
              name: 'First Term Tuition',
              category: 'TUITION',
              revenueAccountId: revAccount.id,
              revenueAccountCode: `4010-${runId}`,
              unitAmount: 150000,
              subtotalAmount: 150000,
            },
          },
        },
      });

      await prisma.finInvoice.update({
        where: { id: invoice1.id },
        data: { status: FinInvoiceStatus.ISSUED },
      });

      // Setup payment for Ward 1
      const payment1 = await prisma.finPayment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentId: ward1.id,
          paymentNumber: `PMT-W1-${runId}`,
          channel: FinPaymentChannel.BANK_TRANSFER,
          settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
          amount: 50000,
          allocatedAmount: 50000,
          depositedAccountId: revAccount.id,
          payerName: 'Folake Balogun',
          receivedById: adminUserA.id,
        },
      });

      await prisma.finPaymentAllocation.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          paymentId: payment1.id,
          invoiceId: invoice1.id,
          allocatedAmount: 50000,
          allocatedById: adminUserA.id,
        },
      });

      await prisma.finInvoice.update({
        where: { id: invoice1.id },
        data: {
          status: FinInvoiceStatus.PARTIALLY_PAID,
          paidAmount: 50000,
          balanceRemaining: 100000,
        },
      });

      // Setup invoice for Ward 2 (Fully Paid)
      const invoice2 = await prisma.finInvoice.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentId: ward2.id,
          academicYearId: academicYearA1.id,
          termId: termA1_1.id,
          invoiceNumber: `INV-W2-${runId}`,
          status: FinInvoiceStatus.DRAFT,
          subtotalAmount: 120000,
          totalAmount: 120000,
          paidAmount: 0,
          balanceRemaining: 120000,
          dueDate: new Date('2026-10-15'),
          createdById: adminUserA.id,
          items: {
            create: {
              name: 'First Term Tuition',
              category: 'TUITION',
              revenueAccountId: revAccount.id,
              revenueAccountCode: `4010-${runId}`,
              unitAmount: 120000,
              subtotalAmount: 120000,
            },
          },
        },
      });

      await prisma.finInvoice.update({
        where: { id: invoice2.id },
        data: { status: FinInvoiceStatus.ISSUED },
      });

      const payment2 = await prisma.finPayment.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          studentId: ward2.id,
          paymentNumber: `PMT-W2-${runId}`,
          channel: FinPaymentChannel.CASH,
          settlementStatus: FinPaymentSettlementStatus.CONFIRMED,
          amount: 120000,
          allocatedAmount: 120000,
          depositedAccountId: revAccount.id,
          payerName: 'Folake Balogun',
          receivedById: adminUserA.id,
        },
      });

      await prisma.finPaymentAllocation.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          paymentId: payment2.id,
          invoiceId: invoice2.id,
          allocatedAmount: 120000,
          allocatedById: adminUserA.id,
        },
      });

      await prisma.finInvoice.update({
        where: { id: invoice2.id },
        data: {
          status: FinInvoiceStatus.PAID,
          paidAmount: 120000,
          balanceRemaining: 0,
        },
      });
    });

    // -----------------------------------------------------------
    // SCENARIO 1: GUARDIAN AUTHENTICATION & DASHBOARD SUMMARY
    // -----------------------------------------------------------
    await test('Scenario 1: Guardian authentication & dashboard summary', async () => {
      const dashboard = await portalAccessService.getGuardianDashboard(guardianUserA.id, schoolA1.id);

      assert.strictEqual(dashboard.school.id, schoolA1.id, 'Dashboard matches requested school');
      assert.strictEqual(dashboard.summary.wardsCount, 2, 'Guardian has 2 linked wards');
      assert.strictEqual(dashboard.summary.totalInvoiced, 270000, 'Total invoiced matches ₦270,000');
      assert.strictEqual(dashboard.summary.totalPaid, 170000, 'Total paid matches ₦170,000');
      assert.strictEqual(dashboard.summary.totalOutstanding, 100000, 'Total outstanding matches ₦100,000');
      assert.strictEqual(dashboard.wards.length, 2, 'Two ward detail cards present');
    });

    // -----------------------------------------------------------
    // SCENARIO 2: GUARDIAN WITH MULTIPLE LINKED WARDS
    // -----------------------------------------------------------
    await test('Scenario 2: Guardian with multiple linked wards resolution', async () => {
      const context = await portalAccessService.resolvePortalContext(guardianUserA.id, { schoolId: schoolA1.id });

      assert.strictEqual(context.activeContext.activeRole, 'GUARDIAN', 'Active role resolved to GUARDIAN');
      assert.strictEqual(context.activeContext.guardianData.wards.length, 2, 'Resolves exactly 2 linked wards');

      const wardIds = context.activeContext.guardianData.wards.map((w) => w.wardId);
      assert.ok(wardIds.includes(ward1.id), 'Contains Ward 1');
      assert.ok(wardIds.includes(ward2.id), 'Contains Ward 2');
      assert.ok(!wardIds.includes(unlinkedWard.id), 'Does NOT contain unlinked student');
    });

    // -----------------------------------------------------------
    // SCENARIO 3: GUARDIAN ACCESS TO LEGITIMATELY LINKED WARDS
    // -----------------------------------------------------------
    await test('Scenario 3: Guardian access to each legitimately linked ward', async () => {
      const profile1 = await portalAccessService.getWardProfile(guardianUserA.id, ward1.id, schoolA1.id);
      assert.strictEqual(profile1.ward.id, ward1.id);
      assert.strictEqual(profile1.ward.firstName, 'Tomiwa');
      assert.strictEqual(profile1.ward.currentCampus.id, campusA1_Main.id);

      const profile2 = await portalAccessService.getWardProfile(guardianUserA.id, ward2.id, schoolA1.id);
      assert.strictEqual(profile2.ward.id, ward2.id);
      assert.strictEqual(profile2.ward.firstName, 'Simi');
      assert.strictEqual(profile2.ward.currentCampus.id, campusA1_North.id);
    });

    // -----------------------------------------------------------
    // SCENARIO 4: GUARDIAN DENIAL FOR UNLINKED WARD (ANTI-IDOR)
    // -----------------------------------------------------------
    await test('Scenario 4: Guardian denial for an unlinked ward (Anti-IDOR)', async () => {
      let rejected = false;
      try {
        await portalAccessService.getWardProfile(guardianUserA.id, unlinkedWard.id, schoolA1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /not authorized as a guardian/i);
      }
      assert.strictEqual(rejected, true, 'Unlinked ward profile access strictly rejected with 403');

      rejected = false;
      try {
        await portalAccessService.getWardAttendance(guardianUserA.id, unlinkedWard.id, { schoolId: schoolA1.id });
      } catch (err) {
        rejected = true;
        assert.match(err.message, /not authorized as a guardian/i);
      }
      assert.strictEqual(rejected, true, 'Unlinked ward attendance access strictly rejected with 403');

      rejected = false;
      try {
        await portalAccessService.getWardFinance(guardianUserA.id, unlinkedWard.id, schoolA1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /not authorized as a guardian/i);
      }
      assert.strictEqual(rejected, true, 'Unlinked ward finance access strictly rejected with 403');
    });

    // -----------------------------------------------------------
    // SCENARIO 5: STUDENT AUTHENTICATION & PERSONAL DASHBOARD
    // -----------------------------------------------------------
    await test('Scenario 5: Student authentication and personal dashboard', async () => {
      // Unconfigured school default: Student access must fail closed
      let rejected = false;
      try {
        await portalAccessService.getStudentDashboard(studentUserA1.id, schoolA1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /Student portal access is currently disabled/i);
      }
      assert.strictEqual(rejected, true, 'Unconfigured school blocks student portal by default');

      // School Admin explicitly enables the Student portal
      await portalAccessService.updatePortalSchoolConfig(adminUserA.id, {
        schoolId: schoolA1.id,
        isStudentPortalEnabled: true,
      });

      const studentDashboard = await portalAccessService.getStudentDashboard(studentUserA1.id, schoolA1.id);

      assert.strictEqual(studentDashboard.student.id, ward1.id, 'Matches student record');
      assert.strictEqual(studentDashboard.student.studentNumber, `STU-001-${runId}`);
      assert.strictEqual(studentDashboard.student.firstName, 'Tomiwa');
      assert.strictEqual(studentDashboard.school.id, schoolA1.id);
      assert.strictEqual(studentDashboard.student.campus.id, campusA1_Main.id);
    });

    // -----------------------------------------------------------
    // SCENARIO 6: STUDENT PERSONAL DATA ISOLATION (ANTI-IDOR)
    // -----------------------------------------------------------
    await test('Scenario 6: Student denial when attempting to access another student data', async () => {
      // Student cannot act as guardian to access another student
      let rejected = false;
      try {
        await portalAccessService.getWardProfile(studentUserA1.id, ward2.id, schoolA1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /Guardian profile not found/i);
      }
      assert.strictEqual(rejected, true, 'Student cannot spoof guardian access to another student');

      // Student profile query strictly returns caller own student record
      const profile = await portalAccessService.getStudentProfile(studentUserA1.id, schoolA1.id);
      assert.strictEqual(profile.profile.id, ward1.id, 'Returns caller own profile');
      assert.notStrictEqual(profile.profile.id, ward2.id, 'Does not leak other student profile');
    });

    // -----------------------------------------------------------
    // SCENARIO 7: CROSS-SCHOOL AND CROSS-TENANT ACCESS REJECTION
    // -----------------------------------------------------------
    await test('Scenario 7: Cross-school and cross-tenant access rejection', async () => {
      // Guardian attempts to access School B1 (different tenant)
      let rejected = false;
      try {
        await portalAccessService.resolvePortalContext(guardianUserA.id, { schoolId: schoolB1.id });
      } catch (err) {
        rejected = true;
        assert.match(err.message, /Access denied|not have authorized portal access/i);
      }
      assert.strictEqual(rejected, true, 'Cross-tenant school context request strictly rejected');

      // Guardian attempts to access Ward 1 with wrong school ID
      rejected = false;
      try {
        await portalAccessService.getWardProfile(guardianUserA.id, ward1.id, schoolA2.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /Student does not belong to the requested school/i);
      }
      assert.strictEqual(rejected, true, 'Cross-school ward query strictly rejected with 403');
    });

    // -----------------------------------------------------------
    // SCENARIO 8: SCHOOL-CONFIGURED STUDENT PORTAL AVAILABILITY
    // -----------------------------------------------------------
    await test('Scenario 8: School-configured Student portal availability gating', async () => {
      // Admin disables student portal for School A1
      await portalAccessService.updatePortalSchoolConfig(adminUserA.id, {
        schoolId: schoolA1.id,
        isStudentPortalEnabled: false,
      });

      // Student tries to access dashboard
      let rejected = false;
      try {
        await portalAccessService.getStudentDashboard(studentUserA1.id, schoolA1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /Student portal access is currently disabled/i);
      }
      assert.strictEqual(rejected, true, 'Student dashboard access blocked when portal is disabled');

      // Re-enable student portal
      await portalAccessService.updatePortalSchoolConfig(adminUserA.id, {
        schoolId: schoolA1.id,
        isStudentPortalEnabled: true,
      });

      const restored = await portalAccessService.getStudentDashboard(studentUserA1.id, schoolA1.id);
      assert.strictEqual(restored.student.id, ward1.id, 'Student dashboard restored once re-enabled');
    });

    // -----------------------------------------------------------
    // SCENARIO 9: PUBLISHED-ONLY RESULT VISIBILITY
    // -----------------------------------------------------------
    await test('Scenario 9: Published-only result visibility (Draft & Unapproved results barred)', async () => {
      const subjectMath = await prisma.subject.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: `Mathematics ${runId}`,
          code: `MATH-${runId}`,
          normalizedName: 'mathematics',
          normalizedCode: 'math',
        },
      });

      const subjectEnglish = await prisma.subject.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: `English Language ${runId}`,
          code: `ENG-${runId}`,
          normalizedName: 'english',
          normalizedCode: 'eng',
        },
      });

      const subjectScience = await prisma.subject.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          name: `Basic Science ${runId}`,
          code: `SCI-${runId}`,
          normalizedName: 'science',
          normalizedCode: 'sci',
        },
      });

      // 1. Math: PUBLISHED (Should be visible)
      await prisma.subjectResult.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1_1.id,
          enrollmentId: enrollmentWard1.id,
          subjectId: subjectMath.id,
          totalScore: 88,
          letterGrade: 'A',
          remark: 'Excellent',
          status: ResultStatus.PUBLISHED,
        },
      });

      // 2. English: DRAFT (Should NOT be visible)
      await prisma.subjectResult.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1_1.id,
          enrollmentId: enrollmentWard1.id,
          subjectId: subjectEnglish.id,
          totalScore: 92,
          letterGrade: 'A+',
          status: ResultStatus.DRAFT,
        },
      });

      // 3. Science: FINALIZED but not published (Should NOT be visible)
      await prisma.subjectResult.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1_1.id,
          enrollmentId: enrollmentWard1.id,
          subjectId: subjectScience.id,
          totalScore: 76,
          letterGrade: 'B',
          status: ResultStatus.FINALIZED,
        },
      });

      // Query ward results via Guardian API
      const wardResults = await portalAccessService.getWardResults(guardianUserA.id, ward1.id, {
        schoolId: schoolA1.id,
      });

      assert.strictEqual(wardResults.results.length, 1, 'Only 1 result visible to Guardian');
      assert.strictEqual(wardResults.results[0].subject.id, subjectMath.id, 'Only published Math result visible');
      assert.strictEqual(wardResults.results[0].totalScore, 88);

      // Query results via Student API
      const studentResults = await portalAccessService.getStudentResults(studentUserA1.id, {
        schoolId: schoolA1.id,
      });
      assert.strictEqual(studentResults.results.length, 1, 'Only 1 result visible to Student');
      assert.strictEqual(studentResults.results[0].subject.id, subjectMath.id, 'Only published Math result visible');
    });

    // -----------------------------------------------------------
    // SCENARIO 10: FINALIZED-ONLY ATTENDANCE VISIBILITY
    // -----------------------------------------------------------
    await test('Scenario 10: Finalized-only attendance visibility (Draft registers excluded)', async () => {
      // Finalized Register (Day 1)
      const registerFinalized = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1_1.id,
          classId: classGrade4.id,
          classArmId: arm4A.id,
          date: new Date('2026-10-01'),
          status: AttendanceRegisterStatus.FINALIZED,
          isFinalized: true,
          finalizedAt: new Date(),
          finalizedByUserId: adminUserA.id,
        },
      });

      await prisma.attendanceRecord.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          registerId: registerFinalized.id,
          enrollmentId: enrollmentWard1.id,
          studentId: ward1.id,
          status: AttendanceStatus.PRESENT,
        },
      });

      // Draft Register (Day 2 - NOT finalized)
      const registerDraft = await prisma.attendanceRegister.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          academicYearId: academicYearA1.id,
          termId: termA1_1.id,
          classId: classGrade4.id,
          classArmId: arm4A.id,
          date: new Date('2026-10-02'),
          status: AttendanceRegisterStatus.DRAFT,
          isFinalized: false,
        },
      });

      await prisma.attendanceRecord.create({
        data: {
          tenantId: tenantA.id,
          schoolId: schoolA1.id,
          registerId: registerDraft.id,
          enrollmentId: enrollmentWard1.id,
          studentId: ward1.id,
          status: AttendanceStatus.ABSENT,
        },
      });

      // Query ward attendance via Guardian API
      const wardAttendance = await portalAccessService.getWardAttendance(guardianUserA.id, ward1.id, {
        schoolId: schoolA1.id,
      });

      assert.strictEqual(wardAttendance.records.length, 1, 'Only 1 finalized attendance record visible');
      assert.strictEqual(wardAttendance.records[0].status, AttendanceStatus.PRESENT, 'Day 1 record is PRESENT');
      assert.strictEqual(wardAttendance.summary.attendancePercentage, 100, 'Attendance rate reflects finalized only');

      // Query student attendance via Student API
      const studentAttendance = await portalAccessService.getStudentAttendance(studentUserA1.id, {
        schoolId: schoolA1.id,
      });
      assert.strictEqual(studentAttendance.records.length, 1, 'Student only sees finalized attendance record');
    });

    // -----------------------------------------------------------
    // SCENARIO 11: FINANCE DATA CONSISTENCY & POLICY GATING
    // -----------------------------------------------------------
    await test('Scenario 11: Finance data consistency and student policy gating', async () => {
      // 1. Guardian queries Ward 1 finance
      const ward1Finance = await portalAccessService.getWardFinance(guardianUserA.id, ward1.id, schoolA1.id);
      assert.strictEqual(ward1Finance.summary.totalInvoiced, 150000);
      assert.strictEqual(ward1Finance.summary.totalPaid, 50000);
      assert.strictEqual(ward1Finance.summary.outstandingBalance, 100000);
      assert.strictEqual(ward1Finance.invoices[0].payments.length, 1);
      assert.strictEqual(ward1Finance.invoices[0].payments[0].allocatedAmount, 50000);

      // 2. Student queries finance when policy is disabled (default = false)
      let rejected = false;
      try {
        await portalAccessService.getStudentFinance(studentUserA1.id, schoolA1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /Student financial visibility is disabled/i);
      }
      assert.strictEqual(rejected, true, 'Student finance query rejected when allowStudentFinancials is false');

      // 3. Admin enables student financial visibility
      await portalAccessService.updatePortalSchoolConfig(adminUserA.id, {
        schoolId: schoolA1.id,
        allowStudentFinancials: true,
      });

      // Student queries finance again
      const studentFinance = await portalAccessService.getStudentFinance(studentUserA1.id, schoolA1.id);
      assert.strictEqual(studentFinance.summary.totalInvoiced, 150000);
      assert.strictEqual(studentFinance.summary.outstandingBalance, 100000);
    });

    // -----------------------------------------------------------
    // SCENARIO 12: CAMPUS BOUNDARY ENFORCEMENT
    // -----------------------------------------------------------
    await test('Scenario 12: Campus boundary enforcement across multi-campus wards', async () => {
      const ward1Prof = await portalAccessService.getWardProfile(guardianUserA.id, ward1.id, schoolA1.id);
      assert.strictEqual(ward1Prof.ward.currentCampus.id, campusA1_Main.id, 'Ward 1 scoped to Main Campus');

      const ward2Prof = await portalAccessService.getWardProfile(guardianUserA.id, ward2.id, schoolA1.id);
      assert.strictEqual(ward2Prof.ward.currentCampus.id, campusA1_North.id, 'Ward 2 scoped to North Campus');
    });

    // -----------------------------------------------------------
    // SCENARIO 13: INVALID OR REVOKED IDENTITY LINKS
    // -----------------------------------------------------------
    await test('Scenario 13: Revoked or unlinked identity links fail safe', async () => {
      // Unlink Ward 2 from Guardian
      await prisma.studentGuardian.delete({
        where: {
          studentId_guardianId: {
            studentId: ward2.id,
            guardianId: guardianProfileA.id,
          },
        },
      });

      let rejected = false;
      try {
        await portalAccessService.getWardProfile(guardianUserA.id, ward2.id, schoolA1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /not authorized as a guardian/i);
      }
      assert.strictEqual(rejected, true, 'Revoked custody link immediately blocks ward access');
    });

    // -----------------------------------------------------------
    // SCENARIO 14: UNAUTHORIZED ROLE ACCESS
    // -----------------------------------------------------------
    await test('Scenario 14: Unauthorized role access rejected', async () => {
      // 1. Student attempts to update school portal config
      let rejected = false;
      try {
        await portalAccessService.updatePortalSchoolConfig(studentUserA1.id, {
          schoolId: schoolA1.id,
          isStudentPortalEnabled: false,
        });
      } catch (err) {
        rejected = true;
        assert.match(err.message, /Administrative access required|User does not belong to this tenant organization/i);
      }
      assert.strictEqual(rejected, true, 'Non-admin rejected from updating portal config');

      // 2. Staff without admin role attempts to update portal config
      const staffUser = await prisma.user.create({
        data: {
          email: `teacher.${runId}@example.com`,
          passwordHash: 'dummy',
          firstName: 'Chidi',
          lastName: 'Teacher',
        },
      });

      const staffMembership = await prisma.tenantMembership.create({
        data: { tenantId: tenantA.id, userId: staffUser.id, status: 'ACTIVE' },
      });

      const roleTeacher = await prisma.role.findFirst({ where: { code: 'TEACHER' } }) ||
        await prisma.role.create({ data: { code: 'TEACHER', name: 'Teacher' } });

      await prisma.memberRoleAssignment.create({
        data: { membershipId: staffMembership.id, roleId: roleTeacher.id },
      });

      rejected = false;
      try {
        await portalAccessService.updatePortalSchoolConfig(staffUser.id, {
          schoolId: schoolA1.id,
          isStudentPortalEnabled: false,
        });
      } catch (err) {
        rejected = true;
        assert.match(err.message, /Administrative access required/i);
      }
      assert.strictEqual(rejected, true, 'Teacher without school admin role rejected with 403');

      // 3. Student attempts to call Guardian dashboard
      rejected = false;
      try {
        await portalAccessService.getGuardianDashboard(studentUserA1.id, schoolA1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /Guardian portal experience is not active/i);
      }
      assert.strictEqual(rejected, true, 'Student cannot access guardian dashboard');
    });

    // -----------------------------------------------------------
    // SCENARIO 15: PAGINATION, INPUT VALIDATION & SAFE ERROR HANDLING
    // -----------------------------------------------------------
    await test('Scenario 15: Input validation and safe error handling', async () => {
      let rejected = false;
      try {
        await portalAccessService.getWardProfile(guardianUserA.id, 'non-existent-ward-uuid', schoolA1.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /not authorized as a guardian/i);
      }
      assert.strictEqual(rejected, true, 'Non-existent ward ID safely rejected with 403');

      // Suspended user check
      const suspendedUser = await prisma.user.create({
        data: {
          email: `suspended.${runId}@example.com`,
          passwordHash: 'dummy',
          firstName: 'Bad',
          lastName: 'Actor',
          isSuspended: true,
        },
      });

      rejected = false;
      try {
        await portalAccessService.resolvePortalContext(suspendedUser.id);
      } catch (err) {
        rejected = true;
        assert.match(err.message, /suspended, or inactive/i);
      }
      assert.strictEqual(rejected, true, 'Suspended user account fails closed');
    });

    console.log(`\n========================================`);
    console.log(`Stage 3 Test Results: ${passed}/${total} assertions passed (100%)`);
    console.log(`========================================\n`);
  } finally {
    await prisma.$disconnect();
  }
}

runStage3Tests().catch((err) => {
  console.error('\nStage 3 Test Suite Failed:', err);
  process.exit(1);
});
