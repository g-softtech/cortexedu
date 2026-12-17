const assert = require("assert");

// Import domain evaluator functions from compiled output
const {
  validateServerPasswordPolicy,
  evaluateStudentEnrollmentEligibility,
  evaluateGuardianCredentialAuthority,
  evaluateActivationActionGating,
  evaluatePinAttempt,
  evaluateAccessLifecycleTransition,
} = require("../dist/modules/portal/domain/student-access-governance.evaluator.js");

const {
  StudentAccessStatus,
  StudentAccessApprovalPolicy,
  StudentEligibilityMode,
  GuardianAuthorityBasis,
  SlipStatus,
} = require("../dist/modules/portal/dto/student-access-governance.dto.js");

function runAllUnitTests() {
  console.log("================================================================================");
  console.log("  RUNNING STUDENT ACCESS GOVERNANCE & ELIGIBILITY UNIT TESTS (STEP 4.4)");
  console.log("================================================================================\n");

  let passed = 0;
  let total = 0;

  function test(name, fn) {
    total++;
    try {
      fn();
      console.log(`  ✓ Test ${total}: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ✗ Test ${total}: ${name}`);
      console.error(`    Error: ${err.message}\n`);
      throw err;
    }
  }

  // ===========================================================================
  // SECTION 1: SERVER-SIDE PASSWORD VALIDATION & CONFIRMATION
  // ===========================================================================
  console.log("--- SECTION 1: SERVER-SIDE PASSWORD POLICY TESTS ---");

  test("Rejects empty or null password", () => {
    const res = validateServerPasswordPolicy(null, null);
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.error, "Password is required");
  });

  test("Rejects password shorter than 8 characters", () => {
    const res = validateServerPasswordPolicy("Pass1", "Pass1");
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.error, "Password must be at least 8 characters long");
  });

  test("Rejects password without any numbers", () => {
    const res = validateServerPasswordPolicy("PasswordOnly", "PasswordOnly");
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.error, "Password must contain at least one letter and one number");
  });

  test("Rejects password without any letters", () => {
    const res = validateServerPasswordPolicy("1234567890", "1234567890");
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.error, "Password must contain at least one letter and one number");
  });

  test("Rejects mismatched password confirmation", () => {
    const res = validateServerPasswordPolicy("SecurePass123", "DifferentPass123");
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.error, "Passwords do not match");
  });

  test("Accepts compliant password and matching confirmation", () => {
    const res = validateServerPasswordPolicy("Greenfield2026", "Greenfield2026");
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.error, undefined);
  });

  // ===========================================================================
  // SECTION 2: AUTHORITATIVE ENROLLMENT ELIGIBILITY
  // ===========================================================================
  console.log("\n--- SECTION 2: AUTHORITATIVE ENROLLMENT ELIGIBILITY TESTS ---");

  const mockActiveStudent = {
    id: "student-0090",
    studentNumber: "GFA/2026/0090",
    status: "ACTIVE",
    userId: null,
  };

  const mockGraduatedStudent = {
    id: "student-0174",
    studentNumber: "GFA/2025/0174",
    status: "GRADUATED",
    userId: null,
  };

  const mockPrimary6Enrollment = {
    id: "enrollment-p6",
    studentId: "student-0090",
    schoolId: "school-gfa",
    classId: "class-p6",
    status: "ACTIVE",
    class: {
      id: "class-p6",
      name: "Primary 6",
      displayOrder: 11,
    },
  };

  const mockNursery1Enrollment = {
    id: "enrollment-n1",
    studentId: "student-0005",
    schoolId: "school-gfa",
    classId: "class-n1",
    status: "ACTIVE",
    class: {
      id: "class-n1",
      name: "Nursery 1",
      displayOrder: 1,
    },
  };

  const mockCompletedEnrollment = {
    id: "enrollment-completed",
    studentId: "student-0174",
    schoolId: "school-gfa",
    classId: "class-p6",
    status: "COMPLETED",
    class: {
      id: "class-p6",
      name: "Primary 6",
      displayOrder: 11,
    },
  };

  test("Rejects student with non-ACTIVE status (e.g. GRADUATED)", () => {
    const policy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: StudentEligibilityMode.ALL_CURRENT_ENROLLED,
      requireGuardianEmailForIndependent: false,
    };
    const res = evaluateStudentEnrollmentEligibility(mockGraduatedStudent, mockPrimary6Enrollment, policy);
    assert.strictEqual(res.isEligible, false);
    assert.match(res.reason, /only ACTIVE students/);
  });

  test("Rejects student with null enrollment", () => {
    const policy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: StudentEligibilityMode.ALL_CURRENT_ENROLLED,
      requireGuardianEmailForIndependent: false,
    };
    const res = evaluateStudentEnrollmentEligibility(mockActiveStudent, null, policy);
    assert.strictEqual(res.isEligible, false);
    assert.match(res.reason, /lacks active enrollment/);
  });

  test("Rejects student with non-ACTIVE enrollment status (e.g. COMPLETED)", () => {
    const policy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: StudentEligibilityMode.ALL_CURRENT_ENROLLED,
      requireGuardianEmailForIndependent: false,
    };
    const res = evaluateStudentEnrollmentEligibility(mockActiveStudent, mockCompletedEnrollment, policy);
    assert.strictEqual(res.isEligible, false);
    assert.match(res.reason, /lacks active enrollment/);
  });

  test("Permits active student when policy mode is ALL_CURRENT_ENROLLED", () => {
    const policy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: StudentEligibilityMode.ALL_CURRENT_ENROLLED,
      requireGuardianEmailForIndependent: false,
    };
    const res = evaluateStudentEnrollmentEligibility(mockActiveStudent, mockPrimary6Enrollment, policy);
    assert.strictEqual(res.isEligible, true);
    assert.match(res.reason, /ALL_CURRENT_ENROLLED/);
  });

  test("STAGE_GRADE_FILTER permits class when classId is in eligibleClassIds", () => {
    const policy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: StudentEligibilityMode.STAGE_GRADE_FILTER,
      requireGuardianEmailForIndependent: false,
      eligibleClassIds: ["class-p6", "class-jss1"],
    };
    const res = evaluateStudentEnrollmentEligibility(mockActiveStudent, mockPrimary6Enrollment, policy);
    assert.strictEqual(res.isEligible, true);
    assert.match(res.reason, /approved under STAGE_GRADE_FILTER/);
  });

  test("STAGE_GRADE_FILTER rejects class when classId is NOT in eligibleClassIds", () => {
    const policy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: StudentEligibilityMode.STAGE_GRADE_FILTER,
      requireGuardianEmailForIndependent: false,
      eligibleClassIds: ["class-jss1", "class-sss1"],
    };
    const res = evaluateStudentEnrollmentEligibility(mockActiveStudent, mockPrimary6Enrollment, policy);
    assert.strictEqual(res.isEligible, false);
    assert.match(res.reason, /not in configured eligible classes/);
  });

  test("STAGE_GRADE_FILTER fails closed when unconfigured (no classes and null threshold)", () => {
    const policy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: StudentEligibilityMode.STAGE_GRADE_FILTER,
      minimumClassDisplayOrder: null,
      requireGuardianEmailForIndependent: false,
      eligibleClassIds: [],
    };
    const res = evaluateStudentEnrollmentEligibility(mockActiveStudent, mockPrimary6Enrollment, policy);
    assert.strictEqual(res.isEligible, false);
    assert.match(res.reason, /fail closed/i);
  });

  test("STAGE_GRADE_FILTER evaluates minimumClassDisplayOrder threshold correctly", () => {
    const policy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: StudentEligibilityMode.STAGE_GRADE_FILTER,
      minimumClassDisplayOrder: 10, // Primary 6 is 11, Nursery 1 is 1
      requireGuardianEmailForIndependent: false,
      eligibleClassIds: [],
    };
    const resP6 = evaluateStudentEnrollmentEligibility(mockActiveStudent, mockPrimary6Enrollment, policy);
    assert.strictEqual(resP6.isEligible, true);
    assert.match(resP6.reason, /meets the minimum display order threshold/);

    const resN1 = evaluateStudentEnrollmentEligibility(mockActiveStudent, mockNursery1Enrollment, policy);
    assert.strictEqual(resN1.isEligible, false);
  });

  test("MANUAL_ADMIN_DESIGNATION permits student with isManuallyDesignated = true", () => {
    const policy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: StudentEligibilityMode.MANUAL_ADMIN_DESIGNATION,
      requireGuardianEmailForIndependent: false,
    };
    const res = evaluateStudentEnrollmentEligibility(mockActiveStudent, mockPrimary6Enrollment, policy, true);
    assert.strictEqual(res.isEligible, true);
    assert.match(res.reason, /active administrator manual designation/);
  });

  test("MANUAL_ADMIN_DESIGNATION rejects student with isManuallyDesignated = false", () => {
    const policy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: StudentEligibilityMode.MANUAL_ADMIN_DESIGNATION,
      requireGuardianEmailForIndependent: false,
    };
    const res = evaluateStudentEnrollmentEligibility(mockActiveStudent, mockPrimary6Enrollment, policy, false);
    assert.strictEqual(res.isEligible, false);
    assert.match(res.reason, /not been designated/);
  });

  // ===========================================================================
  // SECTION 3: GUARDIAN CREDENTIAL AUTHORITY ENFORCEMENT
  // ===========================================================================
  console.log("\n--- SECTION 3: GUARDIAN CREDENTIAL AUTHORITY TESTS ---");

  test("Rejects null guardian link", () => {
    const res = evaluateGuardianCredentialAuthority(null);
    assert.strictEqual(res.isAuthorized, false);
    assert.match(res.reason, /No guardian relationship on file/);
  });

  test("Rejects guardian link when revokedAt is set", () => {
    const link = {
      tenantId: "tenant-1",
      schoolId: "school-1",
      studentId: "student-1",
      guardianId: "guardian-1",
      canManageCredentials: true,
      authorityBasis: GuardianAuthorityBasis.COURT_ORDER_LEGAL_GUARDIAN,
      grantingAdminUserId: "admin-1",
      grantedAt: new Date(),
      revokingAdminUserId: "admin-2",
      revokedAt: new Date(),
      revocationReason: "Court custody order superseded",
    };
    const res = evaluateGuardianCredentialAuthority(link);
    assert.strictEqual(res.isAuthorized, false);
    assert.match(res.reason, /formally revoked/);
  });

  test("Rejects guardian with canManageCredentials = false", () => {
    const link = {
      tenantId: "tenant-1",
      schoolId: "school-1",
      studentId: "student-1",
      guardianId: "guardian-1",
      canManageCredentials: false,
      authorityBasis: GuardianAuthorityBasis.ENROLLMENT_AUTHORIZED_PARENT,
      grantingAdminUserId: "admin-1",
      grantedAt: new Date(),
    };
    const res = evaluateGuardianCredentialAuthority(link);
    assert.strictEqual(res.isAuthorized, false);
    assert.match(res.reason, /does not possess credential-management authority/);
  });

  test("Rejects guardian with missing authority basis or provenance", () => {
    const link = {
      tenantId: "tenant-1",
      schoolId: "school-1",
      studentId: "student-1",
      guardianId: "guardian-1",
      canManageCredentials: true,
      authorityBasis: null,
      grantingAdminUserId: null,
      grantedAt: null,
    };
    const res = evaluateGuardianCredentialAuthority(link);
    assert.strictEqual(res.isAuthorized, false);
    assert.match(res.reason, /lacks valid administrative grant provenance/);
  });

  test("Permits guardian with verified custody authority and legal basis", () => {
    const link = {
      tenantId: "tenant-1",
      schoolId: "school-1",
      studentId: "student-1",
      guardianId: "guardian-1",
      canManageCredentials: true,
      authorityBasis: GuardianAuthorityBasis.COURT_ORDER_LEGAL_GUARDIAN,
      grantingAdminUserId: "admin-1",
      grantedAt: new Date("2026-01-10"),
    };
    const res = evaluateGuardianCredentialAuthority(link);
    assert.strictEqual(res.isAuthorized, true);
    assert.match(res.reason, /Authorized under legal authority basis/);
  });

  // ===========================================================================
  // SECTION 4: ACTIVATION ACTION GATING & APPROVAL POLICY
  // ===========================================================================
  console.log("\n--- SECTION 4: ACTIVATION ACTION GATING & APPROVAL POLICY TESTS ---");

  const basePolicy = {
    isStudentPortalEnabled: true,
    allowGuardianManagedAccess: true,
    allowStudentSelfServiceAccess: true,
    approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
    studentEligibilityMode: StudentEligibilityMode.ALL_CURRENT_ENROLLED,
    requireGuardianEmailForIndependent: false,
  };

  test("Rejects GUARDIAN_MANAGED pathway if disabled by school policy", () => {
    const policy = { ...basePolicy, allowGuardianManagedAccess: false };
    const res = evaluateActivationActionGating("GUARDIAN_MANAGED", policy, null, { isAuthorized: true });
    assert.strictEqual(res.isAllowed, false);
    assert.match(res.reason, /Guardian-managed access is disabled/);
  });

  test("Rejects STUDENT_SELF_SERVICE pathway if disabled by school policy", () => {
    const policy = { ...basePolicy, allowStudentSelfServiceAccess: false };
    const res = evaluateActivationActionGating("STUDENT_SELF_SERVICE", policy, null, { isAuthorized: true });
    assert.strictEqual(res.isAllowed, false);
    assert.match(res.reason, /Student self-service access is disabled/);
  });

  test("Rejects action if guardian authority is not verified", () => {
    const res = evaluateActivationActionGating("GUARDIAN_MANAGED", basePolicy, null, { isAuthorized: false });
    assert.strictEqual(res.isAllowed, false);
    assert.match(res.reason, /Action requires verified guardian credential authority/);
  });

  test("Rejects action if account is under PARENT_HOLD", () => {
    const access = {
      id: "acc-1",
      status: StudentAccessStatus.PARENT_HOLD,
      approvalPolicy: StudentAccessApprovalPolicy.DIRECT_AUTHORIZATION,
      isParentHold: true,
      isSuspended: false,
      isManuallyDesignated: false,
    };
    const res = evaluateActivationActionGating("GUARDIAN_MANAGED", basePolicy, access, { isAuthorized: true });
    assert.strictEqual(res.isAllowed, false);
    assert.strictEqual(res.targetStatus, StudentAccessStatus.PARENT_HOLD);
    assert.match(res.reason, /parent hold/);
  });

  test("Rejects action if account is SUSPENDED", () => {
    const access = {
      id: "acc-1",
      status: StudentAccessStatus.SUSPENDED,
      approvalPolicy: StudentAccessApprovalPolicy.DIRECT_AUTHORIZATION,
      isParentHold: false,
      isSuspended: true,
      isManuallyDesignated: false,
    };
    const res = evaluateActivationActionGating("GUARDIAN_MANAGED", basePolicy, access, { isAuthorized: true });
    assert.strictEqual(res.isAllowed, false);
    assert.strictEqual(res.targetStatus, StudentAccessStatus.SUSPENDED);
    assert.match(res.reason, /administratively suspended/);
  });

  test("Rejects action if account is DEPROVISIONED", () => {
    const access = {
      id: "acc-1",
      status: StudentAccessStatus.DEPROVISIONED,
      approvalPolicy: StudentAccessApprovalPolicy.DIRECT_AUTHORIZATION,
      isParentHold: false,
      isSuspended: false,
      isManuallyDesignated: false,
    };
    const res = evaluateActivationActionGating("GUARDIAN_MANAGED", basePolicy, access, { isAuthorized: true });
    assert.strictEqual(res.isAllowed, false);
    assert.strictEqual(res.targetStatus, StudentAccessStatus.DEPROVISIONED);
    assert.match(res.reason, /permanently deprovisioned/);
  });

  test("MANDATORY_ADMIN_APPROVAL gates unapproved request into PENDING_APPROVAL", () => {
    const policy = { ...basePolicy, approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL };
    const res = evaluateActivationActionGating("GUARDIAN_MANAGED", policy, null, { isAuthorized: true });
    assert.strictEqual(res.isAllowed, false);
    assert.strictEqual(res.targetStatus, StudentAccessStatus.PENDING_APPROVAL);
    assert.match(res.reason, /administrator approval before activation/);
  });

  test("MANDATORY_ADMIN_APPROVAL permits activation once approved by administrator", () => {
    const policy = { ...basePolicy, approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL };
    const access = {
      id: "acc-1",
      status: StudentAccessStatus.NOT_INVITED,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      isParentHold: false,
      isSuspended: false,
      isManuallyDesignated: false,
      authorizedAt: new Date("2026-02-01"),
      authorizedByUserId: "admin-principal",
    };
    const res = evaluateActivationActionGating("GUARDIAN_MANAGED", policy, access, { isAuthorized: true });
    assert.strictEqual(res.isAllowed, true);
    assert.strictEqual(res.targetStatus, StudentAccessStatus.ACTIVE);
  });

  test("DIRECT_AUTHORIZATION permits activation immediately without admin approval", () => {
    const policy = { ...basePolicy, approvalPolicy: StudentAccessApprovalPolicy.DIRECT_AUTHORIZATION };
    const res = evaluateActivationActionGating("GUARDIAN_MANAGED", policy, null, { isAuthorized: true });
    assert.strictEqual(res.isAllowed, true);
    assert.strictEqual(res.targetStatus, StudentAccessStatus.ACTIVE);
  });

  // ===========================================================================
  // SECTION 5: ACCESS LIFECYCLE TRANSITIONS & DEPROVISIONING STATE
  // ===========================================================================
  console.log("\n--- SECTION 5: ACCESS LIFECYCLE TRANSITION TESTS ---");

  test("APPROVE transitions PENDING_APPROVAL to NOT_INVITED (ready for activation)", () => {
    const res = evaluateAccessLifecycleTransition(StudentAccessStatus.PENDING_APPROVAL, "APPROVE", { hasProvisionedUser: false });
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.nextStatus, StudentAccessStatus.NOT_INVITED);
  });

  test("DECLINE transitions PENDING_APPROVAL to DECLINED", () => {
    const res = evaluateAccessLifecycleTransition(StudentAccessStatus.PENDING_APPROVAL, "DECLINE", { hasProvisionedUser: false });
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.nextStatus, StudentAccessStatus.DECLINED);
  });

  test("PARENT_HOLD transitions ACTIVE to PARENT_HOLD", () => {
    const res = evaluateAccessLifecycleTransition(StudentAccessStatus.ACTIVE, "PARENT_HOLD", { hasProvisionedUser: true });
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.nextStatus, StudentAccessStatus.PARENT_HOLD);
  });

  test("RELEASE_HOLD transitions PARENT_HOLD back to ACTIVE", () => {
    const res = evaluateAccessLifecycleTransition(StudentAccessStatus.PARENT_HOLD, "RELEASE_HOLD", { hasProvisionedUser: true });
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.nextStatus, StudentAccessStatus.ACTIVE);
  });

  test("SUSPEND transitions ACTIVE to SUSPENDED", () => {
    const res = evaluateAccessLifecycleTransition(StudentAccessStatus.ACTIVE, "SUSPEND", { hasProvisionedUser: true });
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.nextStatus, StudentAccessStatus.SUSPENDED);
  });

  test("REINSTATE transitions SUSPENDED back to ACTIVE", () => {
    const res = evaluateAccessLifecycleTransition(StudentAccessStatus.SUSPENDED, "REINSTATE", { hasProvisionedUser: true });
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.nextStatus, StudentAccessStatus.ACTIVE);
  });

  test("DEPROVISION transitions ACTIVE to DEPROVISIONED", () => {
    const res = evaluateAccessLifecycleTransition(StudentAccessStatus.ACTIVE, "DEPROVISION", { hasProvisionedUser: true });
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.nextStatus, StudentAccessStatus.DEPROVISIONED);
  });

  test("DEPROVISION transitions SUSPENDED to DEPROVISIONED", () => {
    const res = evaluateAccessLifecycleTransition(StudentAccessStatus.SUSPENDED, "DEPROVISION", { hasProvisionedUser: true });
    assert.strictEqual(res.isValid, true);
    assert.strictEqual(res.nextStatus, StudentAccessStatus.DEPROVISIONED);
  });

  test("DEPROVISION on already DEPROVISIONED account returns error", () => {
    const res = evaluateAccessLifecycleTransition(StudentAccessStatus.DEPROVISIONED, "DEPROVISION", { hasProvisionedUser: false });
    assert.strictEqual(res.isValid, false);
    assert.strictEqual(res.nextStatus, StudentAccessStatus.DEPROVISIONED);
    assert.match(res.error, /already deprovisioned/);
  });

  console.log(`\n================================================================================`);
  console.log(`  ALL ${total} GOVERNANCE UNIT TESTS PASSED SUCCESSFULLY (${passed}/${total})`);
  console.log(`================================================================================\n`);
}

runAllUnitTests();
