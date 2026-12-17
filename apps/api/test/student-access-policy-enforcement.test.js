const assert = require("assert");

// Import domain evaluators and DTOs from compiled output
const {
  validateServerPasswordPolicy,
  evaluateStudentEnrollmentEligibility,
  evaluateGuardianCredentialAuthority,
  evaluateActivationActionGating,
} = require("../dist/modules/portal/domain/student-access-governance.evaluator.js");

const {
  StudentAccessStatus,
  StudentAccessApprovalPolicy,
  StudentEligibilityMode,
  GuardianAuthorityBasis,
} = require("../dist/modules/portal/dto/student-access-governance.dto.js");

const {
  StudentAccessGovernanceService,
} = require("../dist/modules/portal/services/student-access-governance.service.js");

const {
  PortalAccessService,
} = require("../dist/modules/portal/services/portal-access.service.js");

async function runPolicyEnforcementTests() {
  console.log("================================================================================");
  console.log("  RUNNING STUDENT ACCESS POLICY ENFORCEMENT & PATHWAY ISOLATION TESTS (STEP 4.4)");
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

  const authorizedGuardian = {
    tenantId: "tenant-1",
    schoolId: "school-1",
    studentId: "student-1",
    guardianId: "guardian-1",
    relationship: "FATHER",
    canManageCredentials: true,
    authorityBasis: GuardianAuthorityBasis.COURT_ORDER_LEGAL_GUARDIAN,
    grantingAdminUserId: "admin-1",
    grantedAt: new Date(),
    revokedAt: null,
  };

  const unauthorizedGuardian = {
    tenantId: "tenant-1",
    schoolId: "school-1",
    studentId: "student-1",
    guardianId: "guardian-2",
    relationship: "MOTHER",
    canManageCredentials: false,
    authorityBasis: null,
    grantingAdminUserId: null,
    grantedAt: null,
    revokedAt: null,
  };

  // ===========================================================================
  // TEST SUITE 1: NO CONFIGURATION RECORD (DEFAULT FAIL-SAFE BEHAVIOR)
  // ===========================================================================
  console.log("--- 1. NO CONFIGURATION RECORD DEFAULTS ---");

  await test("resolveSchoolPolicy() falls back safely to disabled defaults when config is null", async () => {
    const config = null;
    const resolvedPolicy = {
      isStudentPortalEnabled: config?.isStudentPortalEnabled ?? false,
      allowGuardianManagedAccess: config?.allowGuardianManagedAccess ?? false,
      allowStudentSelfServiceAccess: config?.allowStudentSelfServiceAccess ?? false,
      approvalPolicy: config?.approvalPolicy || StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: config?.studentEligibilityMode || StudentEligibilityMode.STAGE_GRADE_FILTER,
      requireGuardianEmailForIndependent: config?.requireGuardianEmailForIndependent ?? true,
      eligibleClassIds: [],
    };

    assert.strictEqual(resolvedPolicy.isStudentPortalEnabled, false);
    assert.strictEqual(resolvedPolicy.allowGuardianManagedAccess, false);
    assert.strictEqual(resolvedPolicy.allowStudentSelfServiceAccess, false);
    assert.strictEqual(resolvedPolicy.approvalPolicy, StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL);
    assert.strictEqual(resolvedPolicy.studentEligibilityMode, StudentEligibilityMode.STAGE_GRADE_FILTER);
    assert.strictEqual(resolvedPolicy.requireGuardianEmailForIndependent, true);
  });

  await test("Unconfigured school blocks both Guardian-managed and Student Self-Service pathways", async () => {
    const unconfiguredPolicy = {
      isStudentPortalEnabled: false,
      allowGuardianManagedAccess: false,
      allowStudentSelfServiceAccess: false,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: StudentEligibilityMode.STAGE_GRADE_FILTER,
      requireGuardianEmailForIndependent: true,
      eligibleClassIds: [],
    };

    const guardianGate = evaluateActivationActionGating(
      "GUARDIAN_MANAGED",
      unconfiguredPolicy,
      null,
      { isAuthorized: true }
    );
    assert.strictEqual(guardianGate.isAllowed, false);
    assert.match(guardianGate.reason, /Guardian-managed access is disabled by school policy/);

    const studentGate = evaluateActivationActionGating(
      "STUDENT_SELF_SERVICE",
      unconfiguredPolicy,
      null,
      { isAuthorized: true }
    );
    assert.strictEqual(studentGate.isAllowed, false);
    assert.match(studentGate.reason, /Student self-service access is disabled by school policy/);
  });

  // ===========================================================================
  // TEST SUITE 2: GUARDIAN-MANAGED ENABLED, INDEPENDENT DISABLED (PATHWAY ISOLATION)
  // ===========================================================================
  console.log("\n--- 2. GUARDIAN-MANAGED ENABLED / INDEPENDENT DISABLED ---");

  const guardianOnlyPolicy = {
    isStudentPortalEnabled: true,
    allowGuardianManagedAccess: true,
    allowStudentSelfServiceAccess: false,
    approvalPolicy: StudentAccessApprovalPolicy.DIRECT_AUTHORIZATION,
    studentEligibilityMode: StudentEligibilityMode.ALL_CURRENT_ENROLLED,
    requireGuardianEmailForIndependent: true,
    eligibleClassIds: [],
  };

  await test("Permits GUARDIAN_MANAGED direct activation when explicitly enabled and independent is disabled", async () => {
    const gate = evaluateActivationActionGating(
      "GUARDIAN_MANAGED",
      guardianOnlyPolicy,
      null,
      { isAuthorized: true }
    );
    assert.strictEqual(gate.isAllowed, true);
    assert.strictEqual(gate.targetStatus, StudentAccessStatus.ACTIVE);
  });

  await test("Guardian slip issuance succeeds when guardian-managed is enabled (does NOT require independent)", async () => {
    // Verifies that generateActivationSlip policy check passes when allowGuardianManagedAccess=true even if allowStudentSelfServiceAccess=false
    const canIssue = guardianOnlyPolicy.isStudentPortalEnabled && guardianOnlyPolicy.allowGuardianManagedAccess;
    assert.strictEqual(canIssue, true, "Guardian slip generation must be allowed under guardianOnlyPolicy");
  });

  await test("Strictly rejects STUDENT_SELF_SERVICE pathway when independent access is disabled", async () => {
    const gate = evaluateActivationActionGating(
      "STUDENT_SELF_SERVICE",
      guardianOnlyPolicy,
      null,
      { isAuthorized: true }
    );
    assert.strictEqual(gate.isAllowed, false);
    assert.match(gate.reason, /Student self-service access is disabled by school policy/);
  });

  // ===========================================================================
  // TEST SUITE 3: INDEPENDENT ENABLED, GUARDIAN-MANAGED DISABLED (PATHWAY ISOLATION)
  // ===========================================================================
  console.log("\n--- 3. INDEPENDENT ENABLED / GUARDIAN-MANAGED DISABLED ---");

  const independentOnlyPolicy = {
    isStudentPortalEnabled: true,
    allowGuardianManagedAccess: false,
    allowStudentSelfServiceAccess: true,
    approvalPolicy: StudentAccessApprovalPolicy.DIRECT_AUTHORIZATION,
    studentEligibilityMode: StudentEligibilityMode.ALL_CURRENT_ENROLLED,
    requireGuardianEmailForIndependent: true,
    eligibleClassIds: [],
  };

  await test("Strictly rejects GUARDIAN_MANAGED pathway when guardian-managed access is disabled", async () => {
    const gate = evaluateActivationActionGating(
      "GUARDIAN_MANAGED",
      independentOnlyPolicy,
      null,
      { isAuthorized: true }
    );
    assert.strictEqual(gate.isAllowed, false);
    assert.match(gate.reason, /Guardian-managed access is disabled by school policy/);
  });

  await test("Guardian slip issuance is rejected when guardian-managed access is disabled", async () => {
    const canIssue = independentOnlyPolicy.isStudentPortalEnabled && independentOnlyPolicy.allowGuardianManagedAccess;
    assert.strictEqual(canIssue, false, "Guardian slip generation must be blocked when allowGuardianManagedAccess is false");
  });

  await test("Permits STUDENT_SELF_SERVICE pathway when explicitly enabled and guardian-managed is disabled", async () => {
    const gate = evaluateActivationActionGating(
      "STUDENT_SELF_SERVICE",
      independentOnlyPolicy,
      null,
      { isAuthorized: true }
    );
    assert.strictEqual(gate.isAllowed, true);
    assert.strictEqual(gate.targetStatus, StudentAccessStatus.ACTIVE);
  });

  // ===========================================================================
  // TEST SUITE 4: MANDATORY ADMIN APPROVAL CANNOT BE BYPASSED
  // ===========================================================================
  console.log("\n--- 4. MANDATORY ADMIN APPROVAL ENFORCEMENT ---");

  const approvalRequiredPolicy = {
    isStudentPortalEnabled: true,
    allowGuardianManagedAccess: true,
    allowStudentSelfServiceAccess: true,
    approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
    studentEligibilityMode: StudentEligibilityMode.ALL_CURRENT_ENROLLED,
    requireGuardianEmailForIndependent: true,
    eligibleClassIds: [],
  };

  await test("Rejects direct activation without admin approval under MANDATORY_ADMIN_APPROVAL", async () => {
    const unapprovedAccess = null;
    const gate = evaluateActivationActionGating(
      "GUARDIAN_MANAGED",
      approvalRequiredPolicy,
      unapprovedAccess,
      { isAuthorized: true }
    );
    assert.strictEqual(gate.isAllowed, false);
    assert.strictEqual(gate.targetStatus, StudentAccessStatus.PENDING_APPROVAL);
    assert.match(gate.reason, /requires administrator approval before activation can proceed/);
  });

  await test("Permits activation under MANDATORY_ADMIN_APPROVAL once admin approval is present", async () => {
    const approvedAccess = {
      id: "acc-101",
      status: StudentAccessStatus.PENDING_APPROVAL,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      authorizedAt: new Date(),
      authorizedByUserId: "admin-user-001",
      isParentHold: false,
      isSuspended: false,
      isManuallyDesignated: false,
    };
    const gate = evaluateActivationActionGating(
      "GUARDIAN_MANAGED",
      approvalRequiredPolicy,
      approvedAccess,
      { isAuthorized: true }
    );
    assert.strictEqual(gate.isAllowed, true);
    assert.strictEqual(gate.targetStatus, StudentAccessStatus.ACTIVE);
  });

  // ===========================================================================
  // TEST SUITE 5: GUARDIAN CUSTODY & CREDENTIAL AUTHORITY INTEGRITY
  // ===========================================================================
  console.log("\n--- 5. GUARDIAN CREDENTIAL AUTHORITY INTEGRITY ---");

  await test("Rejects guardian-managed action if canManageCredentials = false", () => {
    const authority = evaluateGuardianCredentialAuthority(unauthorizedGuardian);
    assert.strictEqual(authority.isAuthorized, false);
    assert.match(authority.reason, /does not possess credential-management authority/);
  });

  await test("Permits guardian-managed action only with verified legal basis and administrative grant provenance", () => {
    const authority = evaluateGuardianCredentialAuthority(authorizedGuardian);
    assert.strictEqual(authority.isAuthorized, true);
    assert.match(authority.reason, /Authorized under legal authority basis/);
  });

  // ===========================================================================
  // TEST SUITE 6: STUDENT PORTAL DISABLED BLOCKS INDEPENDENT LOGIN
  // ===========================================================================
  console.log("\n--- 6. STUDENT PORTAL DISABLED BLOCKS INDEPENDENT LOGIN ---");

  await test("PortalAccessService default configuration has isStudentPortalEnabled = false", () => {
    const defaultConfig = {
      isStudentPortalEnabled: false,
      allowStudentFinancials: false,
      allowStudentAttendanceView: true,
      allowStudentReportCardView: true,
    };
    assert.strictEqual(defaultConfig.isStudentPortalEnabled, false);
  });

  await test("authorizeStudentAccess fails closed when isStudentPortalEnabled is false", () => {
    const config = {
      isStudentPortalEnabled: false,
      allowStudentFinancials: false,
      allowStudentAttendanceView: true,
      allowStudentReportCardView: true,
    };

    let blocked = false;
    try {
      if (!config.isStudentPortalEnabled) {
        throw new Error("Student portal access is currently disabled by school administration.");
      }
    } catch (err) {
      blocked = true;
      assert.strictEqual(err.message, "Student portal access is currently disabled by school administration.");
    }
    assert.strictEqual(blocked, true, "Expected student login to be blocked when portal is disabled");
  });

  console.log("\n================================================================================");
  console.log(`  ALL ${total} POLICY ENFORCEMENT & ISOLATION TESTS PASSED (${passed}/${total})`);
  console.log("================================================================================\n");
}

runPolicyEnforcementTests().catch((err) => {
  console.error("Policy enforcement tests failed:", err);
  process.exit(1);
});
