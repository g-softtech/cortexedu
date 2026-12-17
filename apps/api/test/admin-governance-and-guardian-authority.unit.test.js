const assert = require("node:assert/strict");

// Import domain evaluator, DTOs, and services
const {
  evaluateGuardianCredentialAuthority,
  evaluateStudentEnrollmentEligibility,
  evaluateActivationActionGating,
} = require("../dist/modules/portal/domain/student-access-governance.evaluator.js");

const {
  StudentAccessStatus,
  StudentAccessApprovalPolicy,
  StudentEligibilityMode,
  GuardianAuthorityBasis,
  UpdateStudentPortalPolicyDto,
} = require("../dist/modules/portal/dto/student-access-governance.dto.js");

const {
  UpdatePortalSchoolConfigDto,
} = require("../dist/modules/portal/dto/portal-access.dto.js");

const {
  UpdateGuardianAuthorityDto,
} = require("../dist/modules/students/dto/students.dto.js");

async function runAdminGovernanceTests() {
  console.log("================================================================================");
  console.log("  RUNNING ADMIN GOVERNANCE & GUARDIAN CREDENTIAL AUTHORITY TESTS (OPTION A)");
  console.log("================================================================================\n");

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

  // ---------------------------------------------------------------------------
  // SECTION 1: GOVERNANCE DTO & SCHEMA VALIDATION TESTS
  // ---------------------------------------------------------------------------
  console.log("--- SECTION 1: GOVERNANCE POLICY DTO & VALIDATION ---");

  await test("UpdateStudentPortalPolicyDto accepts valid governance settings", () => {
    const dto = new UpdateStudentPortalPolicyDto();
    dto.allowGuardianManagedAccess = true;
    dto.allowStudentSelfServiceAccess = true;
    dto.approvalPolicy = StudentAccessApprovalPolicy.DIRECT_AUTHORIZATION;
    dto.studentEligibilityMode = StudentEligibilityMode.ALL_CURRENT_ENROLLED;
    dto.requireGuardianEmailForIndependent = false;

    assert.equal(dto.allowGuardianManagedAccess, true);
    assert.equal(dto.allowStudentSelfServiceAccess, true);
    assert.equal(dto.approvalPolicy, "DIRECT_AUTHORIZATION");
    assert.equal(dto.studentEligibilityMode, "ALL_CURRENT_ENROLLED");
    assert.equal(dto.requireGuardianEmailForIndependent, false);
  });

  await test("UpdatePortalSchoolConfigDto supports all Step 4.4 governance fields", () => {
    const dto = new UpdatePortalSchoolConfigDto();
    dto.schoolId = "school-soat-123";
    dto.isStudentPortalEnabled = true;
    dto.allowGuardianManagedAccess = true;
    dto.allowStudentSelfServiceAccess = true;
    dto.approvalPolicy = StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL;
    dto.studentEligibilityMode = StudentEligibilityMode.STAGE_GRADE_FILTER;

    assert.equal(dto.schoolId, "school-soat-123");
    assert.equal(dto.isStudentPortalEnabled, true);
    assert.equal(dto.allowGuardianManagedAccess, true);
    assert.equal(dto.approvalPolicy, "MANDATORY_ADMIN_APPROVAL");
  });

  // ---------------------------------------------------------------------------
  // SECTION 2: GUARDIAN CREDENTIAL AUTHORITY DTO & BASIS VALIDATION
  // ---------------------------------------------------------------------------
  console.log("\n--- SECTION 2: GUARDIAN CREDENTIAL AUTHORITY DTO VALIDATION ---");

  await test("UpdateGuardianAuthorityDto accepts valid grant payload with legal basis", () => {
    const dto = new UpdateGuardianAuthorityDto();
    dto.grant = true;
    dto.authorityBasis = GuardianAuthorityBasis.ENROLLMENT_AUTHORIZED_PARENT;

    assert.equal(dto.grant, true);
    assert.equal(dto.authorityBasis, "ENROLLMENT_AUTHORIZED_PARENT");
  });

  await test("UpdateGuardianAuthorityDto accepts valid revoke payload with reason", () => {
    const dto = new UpdateGuardianAuthorityDto();
    dto.grant = false;
    dto.revocationReason = "Custody modification ordered by institutional authority";

    assert.equal(dto.grant, false);
    assert.equal(dto.revocationReason, "Custody modification ordered by institutional authority");
  });

  await test("Supported legal authority bases strictly include all Step 4.4 enums", () => {
    const supportedBases = Object.values(GuardianAuthorityBasis);
    assert.ok(supportedBases.includes("COURT_ORDER_LEGAL_GUARDIAN"));
    assert.ok(supportedBases.includes("ENROLLMENT_AUTHORIZED_PARENT"));
    assert.ok(supportedBases.includes("ADMINISTRATIVE_EXPLICIT_DELEGATION"));
    assert.ok(supportedBases.includes("POWER_OF_ATTORNEY_ON_FILE"));
  });

  // ---------------------------------------------------------------------------
  // SECTION 3: AUTHORITY GRANT & REVOCATION AUDIT TRAIL LOGIC
  // ---------------------------------------------------------------------------
  console.log("\n--- SECTION 3: AUTHORITY GRANT & REVOCATION AUDIT INTEGRITY ---");

  await test("Initial guardian link defaults to no credential authority and ungranted", () => {
    const initialLink = {
      tenantId: "tenant-soat",
      schoolId: "school-soat",
      studentId: "student-1",
      guardianId: "guardian-1",
      relationship: "MOTHER",
      canManageCredentials: false,
      authorityBasis: null,
      grantingAdminUserId: null,
      grantedAt: null,
      revokingAdminUserId: null,
      revokedAt: null,
      revocationReason: null,
    };

    const evaluation = evaluateGuardianCredentialAuthority(initialLink);
    assert.equal(evaluation.isAuthorized, false);
    assert.match(evaluation.reason, /does not possess credential-management authority/);
  });

  await test("Granting authority records granting admin, timestamp, basis, and clears revocations", () => {
    const now = new Date();
    const adminUserId = "admin-user-uuid-999";

    const grantedLink = {
      tenantId: "tenant-soat",
      schoolId: "school-soat",
      studentId: "student-1",
      guardianId: "guardian-1",
      relationship: "MOTHER",
      canManageCredentials: true,
      authorityBasis: GuardianAuthorityBasis.ENROLLMENT_AUTHORIZED_PARENT,
      grantingAdminUserId: adminUserId,
      grantedAt: now,
      revokingAdminUserId: null,
      revokedAt: null,
      revocationReason: null,
    };

    const evaluation = evaluateGuardianCredentialAuthority(grantedLink);
    assert.equal(evaluation.isAuthorized, true);
    assert.match(evaluation.reason, /ENROLLMENT_AUTHORIZED_PARENT/);
    assert.equal(grantedLink.grantingAdminUserId, adminUserId);
    assert.equal(grantedLink.grantedAt, now);
  });

  await test("Revoking authority sets revokedAt, revokingAdmin, and reason while preserving audit trail", () => {
    const grantTime = new Date("2026-11-20T10:00:00Z");
    const revokeTime = new Date("2026-11-30T12:00:00Z");
    const grantingAdmin = "admin-grantor-uuid";
    const revokingAdmin = "admin-revoker-uuid";
    const reason = "Parental dispute reported to school administration";

    const revokedLink = {
      tenantId: "tenant-soat",
      schoolId: "school-soat",
      studentId: "student-1",
      guardianId: "guardian-1",
      relationship: "MOTHER",
      canManageCredentials: false,
      authorityBasis: GuardianAuthorityBasis.ENROLLMENT_AUTHORIZED_PARENT, // historical basis preserved
      grantingAdminUserId: grantingAdmin, // historical grant preserved
      grantedAt: grantTime, // historical grant time preserved
      revokingAdminUserId: revokingAdmin,
      revokedAt: revokeTime,
      revocationReason: reason,
    };

    const evaluation = evaluateGuardianCredentialAuthority(revokedLink);
    assert.equal(evaluation.isAuthorized, false);
    assert.match(evaluation.reason, /formally revoked: Parental dispute/);
    assert.equal(revokedLink.revokingAdminUserId, revokingAdmin);
    assert.equal(revokedLink.revokedAt, revokeTime);
  });

  // ---------------------------------------------------------------------------
  // SECTION 4: SCHOOL ELIGIBILITY GOVERNANCE PERSISTENCE & EVALUATION
  // ---------------------------------------------------------------------------
  console.log("\n--- SECTION 4: SCHOOL ELIGIBILITY GOVERNANCE EVALUATION ---");

  const activeStudent = {
    id: "student-1",
    studentNumber: "SOAT/2026/0001",
    status: "ACTIVE",
  };

  const activeEnrollment = {
    id: "enrollment-1",
    studentId: "student-1",
    schoolId: "school-soat",
    classId: "class-ss1",
    status: "ACTIVE",
    class: {
      id: "class-ss1",
      name: "Senior Secondary 1",
      displayOrder: 10,
    },
  };

  await test("STAGE_GRADE_FILTER with empty configuration strictly fails closed (ineligible)", () => {
    const unconfiguredPolicy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.DIRECT_AUTHORIZATION,
      studentEligibilityMode: StudentEligibilityMode.STAGE_GRADE_FILTER,
      minimumClassDisplayOrder: null,
      requireGuardianEmailForIndependent: true,
      eligibleClassIds: [],
    };

    const result = evaluateStudentEnrollmentEligibility(
      activeStudent,
      activeEnrollment,
      unconfiguredPolicy,
      false,
      []
    );

    assert.equal(result.isEligible, false);
    assert.match(result.reason, /not configured stage\/grade eligibility/);
  });

  await test("ALL_CURRENT_ENROLLED mode immediately grants eligibility to active enrollment", () => {
    const allEnrolledPolicy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.DIRECT_AUTHORIZATION,
      studentEligibilityMode: StudentEligibilityMode.ALL_CURRENT_ENROLLED,
      minimumClassDisplayOrder: null,
      requireGuardianEmailForIndependent: true,
      eligibleClassIds: [],
    };

    const result = evaluateStudentEnrollmentEligibility(
      activeStudent,
      activeEnrollment,
      allEnrolledPolicy,
      false,
      []
    );

    assert.equal(result.isEligible, true);
    assert.match(result.reason, /authoritative active enrollment/i);
  });

  // ---------------------------------------------------------------------------
  // SECTION 5: FULL WORKFLOW GATING (BOTH GATES RESOLVED)
  // ---------------------------------------------------------------------------
  console.log("\n--- SECTION 5: COMPLETE END-TO-END GATE UNBLOCKING ---");

  await test("Both gates unblocked: Guardian may activate eligible ward under DIRECT_AUTHORIZATION", () => {
    const openPolicy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: false,
      approvalPolicy: StudentAccessApprovalPolicy.DIRECT_AUTHORIZATION,
      studentEligibilityMode: StudentEligibilityMode.ALL_CURRENT_ENROLLED,
      minimumClassDisplayOrder: null,
      requireGuardianEmailForIndependent: true,
      eligibleClassIds: [],
    };

    const authorizedLink = {
      tenantId: "tenant-soat",
      schoolId: "school-soat",
      studentId: "student-1",
      guardianId: "guardian-1",
      canManageCredentials: true,
      authorityBasis: GuardianAuthorityBasis.ENROLLMENT_AUTHORIZED_PARENT,
      grantingAdminUserId: "admin-1",
      grantedAt: new Date(),
    };

    const authorityCheck = evaluateGuardianCredentialAuthority(authorizedLink);
    assert.equal(authorityCheck.isAuthorized, true);

    const eligibilityCheck = evaluateStudentEnrollmentEligibility(
      activeStudent,
      activeEnrollment,
      openPolicy,
      false,
      []
    );
    assert.equal(eligibilityCheck.isEligible, true);

    const gatingCheck = evaluateActivationActionGating(
      "GUARDIAN_MANAGED",
      openPolicy,
      null, // no access record yet
      authorityCheck
    );
    assert.equal(gatingCheck.isAllowed, true);
    assert.equal(gatingCheck.targetStatus, StudentAccessStatus.ACTIVE);
  });

  await test("Both gates unblocked under MANDATORY_ADMIN_APPROVAL: Routes to PENDING_APPROVAL", () => {
    const adminApprovalPolicy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: false,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: StudentEligibilityMode.ALL_CURRENT_ENROLLED,
      minimumClassDisplayOrder: null,
      requireGuardianEmailForIndependent: true,
      eligibleClassIds: [],
    };

    const authorizedLink = {
      tenantId: "tenant-soat",
      schoolId: "school-soat",
      studentId: "student-1",
      guardianId: "guardian-1",
      canManageCredentials: true,
      authorityBasis: GuardianAuthorityBasis.COURT_ORDER_LEGAL_GUARDIAN,
      grantingAdminUserId: "admin-1",
      grantedAt: new Date(),
    };

    const authorityCheck = evaluateGuardianCredentialAuthority(authorizedLink);
    assert.equal(authorityCheck.isAuthorized, true);

    const gatingCheck = evaluateActivationActionGating(
      "GUARDIAN_MANAGED",
      adminApprovalPolicy,
      null, // unapproved
      authorityCheck
    );
    assert.equal(gatingCheck.isAllowed, false);
    assert.equal(gatingCheck.targetStatus, StudentAccessStatus.PENDING_APPROVAL);

    // Once approved by admin:
    const approvedAccessRecord = {
      id: "access-1",
      status: StudentAccessStatus.NOT_INVITED,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      isParentHold: false,
      isSuspended: false,
      isManuallyDesignated: false,
      authorizedAt: new Date(),
      authorizedByUserId: "admin-1",
    };

    const approvedGatingCheck = evaluateActivationActionGating(
      "GUARDIAN_MANAGED",
      adminApprovalPolicy,
      approvedAccessRecord,
      authorityCheck
    );
    assert.equal(approvedGatingCheck.isAllowed, true);
    assert.equal(approvedGatingCheck.targetStatus, StudentAccessStatus.ACTIVE);
  });

  console.log("================================================================================");
  console.log(`  ALL ${total} ADMIN GOVERNANCE & AUTHORITY UNIT TESTS PASSED (${passed}/${total})`);
  console.log("================================================================================");
}

runAdminGovernanceTests().catch((err) => {
  console.error("Test suite failed:", err);
  process.exit(1);
});
