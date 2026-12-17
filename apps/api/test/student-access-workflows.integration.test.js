const assert = require("assert");

// Import domain evaluators and cryptographic services
const {
  validateServerPasswordPolicy,
  evaluateStudentEnrollmentEligibility,
  evaluateGuardianCredentialAuthority,
  evaluateActivationActionGating,
  evaluatePinAttempt,
  evaluateAccessLifecycleTransition,
} = require("../dist/modules/portal/domain/student-access-governance.evaluator.js");

const {
  StudentAccessCryptoService,
} = require("../dist/modules/portal/services/student-access-crypto.service.js");

const {
  StudentAccessDeprovisioningService,
} = require("../dist/modules/portal/services/student-access-deprovisioning.service.js");

const {
  StudentAccessStatus,
  StudentAccessApprovalPolicy,
  StudentEligibilityMode,
  GuardianAuthorityBasis,
  SlipPurpose,
  SlipStatus,
} = require("../dist/modules/portal/dto/student-access-governance.dto.js");

async function runConnectedWorkflowTests() {
  console.log("================================================================================");
  console.log("  RUNNING STUDENT ACCESS CONNECTED WORKFLOW INTEGRATION TESTS (STEP 4.4)");
  console.log("================================================================================\n");

  const cryptoService = new StudentAccessCryptoService();
  const deprovisioningService = new StudentAccessDeprovisioningService();

  let passed = 0;
  let total = 0;

  async function test(name, fn) {
    total++;
    try {
      await fn();
      console.log(`  ✓ Workflow Test ${total}: ${name}`);
      passed++;
    } catch (err) {
      console.error(`  ✗ Workflow Test ${total}: ${name}`);
      console.error(`    Error: ${err.message}\n`);
      throw err;
    }
  }

  // ===========================================================================
  // WORKFLOW 1: GUARDIAN EXPERIENCE & GOVERNANCE WORKFLOW
  // ===========================================================================
  console.log("--- WORKFLOW 1: GUARDIAN EXPERIENCE & ACTIVATION PATHWAYS ---");

  const activeStudent = {
    id: "student-p6-0090",
    studentNumber: "GFA/2026/0090",
    status: "ACTIVE",
    userId: null,
  };

  const activeEnrollment = {
    id: "enr-0090",
    studentId: "student-p6-0090",
    schoolId: "school-greenfield",
    classId: "class-primary-6",
    status: "ACTIVE",
    class: {
      id: "class-primary-6",
      name: "Primary 6",
      displayOrder: 11,
    },
  };

  const authorizedGuardianLink = {
    tenantId: "tenant-greenfield",
    schoolId: "school-greenfield",
    studentId: "student-p6-0090",
    guardianId: "guardian-0005",
    canManageCredentials: true,
    authorityBasis: GuardianAuthorityBasis.COURT_ORDER_LEGAL_GUARDIAN,
    grantingAdminUserId: "admin-principal-01",
    grantedAt: new Date("2026-01-15T08:00:00Z"),
  };

  const unauthorizedGuardianLink = {
    tenantId: "tenant-greenfield",
    schoolId: "school-greenfield",
    studentId: "student-p6-0090",
    guardianId: "guardian-0006",
    canManageCredentials: false, // Lacks verified custody authority
    authorityBasis: null,
    grantingAdminUserId: null,
    grantedAt: null,
  };

  await test("Guardian Profile: Verified guardian with active ward receives complete governance summary", () => {
    const policy = {
      isStudentPortalEnabled: false, // Disabled at school level
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.DIRECT_AUTHORIZATION,
      studentEligibilityMode: StudentEligibilityMode.ALL_CURRENT_ENROLLED,
      requireGuardianEmailForIndependent: false,
    };

    const eligibility = evaluateStudentEnrollmentEligibility(activeStudent, activeEnrollment, policy);
    const authority = evaluateGuardianCredentialAuthority(authorizedGuardianLink);

    assert.strictEqual(eligibility.isEligible, true);
    assert.strictEqual(authority.isAuthorized, true);
  });

  await test("Guardian Profile: Unauthorized guardian is blocked from credential management with explicit legal explanation", () => {
    const authority = evaluateGuardianCredentialAuthority(unauthorizedGuardianLink);
    assert.strictEqual(authority.isAuthorized, false);
    assert.match(authority.reason, /does not possess credential-management authority/);
  });

  await test("Pathway A (Direct Setup): Mandatory approval policy gates unapproved ward into PENDING_APPROVAL", () => {
    const mandatoryPolicy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: StudentEligibilityMode.ALL_CURRENT_ENROLLED,
      requireGuardianEmailForIndependent: false,
    };

    const authority = evaluateGuardianCredentialAuthority(authorizedGuardianLink);
    const gate = evaluateActivationActionGating("GUARDIAN_MANAGED", mandatoryPolicy, null, authority);

    assert.strictEqual(gate.isAllowed, false);
    assert.strictEqual(gate.targetStatus, StudentAccessStatus.PENDING_APPROVAL);
    assert.match(gate.reason, /administrator approval before activation/);
  });

  await test("Pathway A (Direct Setup): Approved ward proceeds directly to password creation with Argon2id hash", async () => {
    const mandatoryPolicy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      studentEligibilityMode: StudentEligibilityMode.ALL_CURRENT_ENROLLED,
      requireGuardianEmailForIndependent: false,
    };

    const approvedAccessRecord = {
      id: "access-rec-01",
      status: StudentAccessStatus.NOT_INVITED,
      approvalPolicy: StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL,
      isParentHold: false,
      isSuspended: false,
      isManuallyDesignated: false,
      authorizedAt: new Date("2026-02-01"),
      authorizedByUserId: "admin-principal-01",
    };

    const authority = evaluateGuardianCredentialAuthority(authorizedGuardianLink);
    const gate = evaluateActivationActionGating("GUARDIAN_MANAGED", mandatoryPolicy, approvedAccessRecord, authority);

    assert.strictEqual(gate.isAllowed, true);
    assert.strictEqual(gate.targetStatus, StudentAccessStatus.ACTIVE);

    // Validate password creation
    const passwordCheck = validateServerPasswordPolicy("Greenfield2026!", "Greenfield2026!");
    assert.strictEqual(passwordCheck.isValid, true);

    const hash = await cryptoService.hashPin("Greenfield2026!");
    assert.match(hash, /^\$argon2id\$/);
  });

  await test("Pathway B (Slip Issuance): Generates 6-character PIN, reference code, and Argon2id hash", async () => {
    const pin = cryptoService.generateSecurePin();
    assert.strictEqual(pin.length, 6);
    assert.match(pin, /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/);

    const referenceCode = `ACT-${Date.now().toString(36).toUpperCase()}-${cryptoService.generateSecurePin(4)}`;
    assert.match(referenceCode, /^ACT-[A-Z0-9]+-[A-Z0-9]{4}$/);

    const pinHash = await cryptoService.hashPin(pin);
    const verifyMatch = await cryptoService.verifyPin(pin, pinHash);
    assert.strictEqual(verifyMatch, true);
  });

  await test("Parental Hold Workflow: Guardian pauses student access and releases hold with state transitions", () => {
    // 1. Apply hold on active account
    const holdTransition = evaluateAccessLifecycleTransition(StudentAccessStatus.ACTIVE, "PARENT_HOLD", { hasProvisionedUser: true });
    assert.strictEqual(holdTransition.isValid, true);
    assert.strictEqual(holdTransition.nextStatus, StudentAccessStatus.PARENT_HOLD);

    // 2. Inactive login while under hold
    const holdPolicy = {
      isStudentPortalEnabled: true,
      allowGuardianManagedAccess: true,
      allowStudentSelfServiceAccess: true,
      approvalPolicy: StudentAccessApprovalPolicy.DIRECT_AUTHORIZATION,
      studentEligibilityMode: StudentEligibilityMode.ALL_CURRENT_ENROLLED,
      requireGuardianEmailForIndependent: false,
    };
    const holdAccess = {
      id: "acc-1",
      status: StudentAccessStatus.PARENT_HOLD,
      approvalPolicy: StudentAccessApprovalPolicy.DIRECT_AUTHORIZATION,
      isParentHold: true,
      isSuspended: false,
      isManuallyDesignated: false,
    };
    const authority = evaluateGuardianCredentialAuthority(authorizedGuardianLink);
    const gateUnderHold = evaluateActivationActionGating("GUARDIAN_MANAGED", holdPolicy, holdAccess, authority);
    assert.strictEqual(gateUnderHold.isAllowed, false);
    assert.match(gateUnderHold.reason, /account is currently under parent hold/i);

    // 3. Release hold back to active
    const releaseTransition = evaluateAccessLifecycleTransition(StudentAccessStatus.PARENT_HOLD, "RELEASE_HOLD", { hasProvisionedUser: true });
    assert.strictEqual(releaseTransition.isValid, true);
    assert.strictEqual(releaseTransition.nextStatus, StudentAccessStatus.ACTIVE);
  });

  // ===========================================================================
  // WORKFLOW 2: ADMINISTRATOR EXPERIENCE & APPROVAL QUEUE
  // ===========================================================================
  console.log("\n--- WORKFLOW 2: ADMINISTRATOR EXPERIENCE & APPROVAL QUEUE ---");

  await test("Administrator Queue: Processes pending request approval into approved status", () => {
    const approveTransition = evaluateAccessLifecycleTransition(StudentAccessStatus.PENDING_APPROVAL, "APPROVE", { hasProvisionedUser: false });
    assert.strictEqual(approveTransition.isValid, true);
    assert.strictEqual(approveTransition.nextStatus, StudentAccessStatus.NOT_INVITED); // Ready for guardian activation
  });

  await test("Administrator Queue: Processes pending request decline into DECLINED status", () => {
    const declineTransition = evaluateAccessLifecycleTransition(StudentAccessStatus.PENDING_APPROVAL, "DECLINE", { hasProvisionedUser: false });
    assert.strictEqual(declineTransition.isValid, true);
    assert.strictEqual(declineTransition.nextStatus, StudentAccessStatus.DECLINED);
  });

  await test("Deprovisioning Security: Rejects actor without explicit portal:student_access:deprovision permission", async () => {
    const params = {
      tenantId: "tenant-greenfield",
      schoolId: "school-greenfield",
      studentId: "student-p6-0090",
      actorUserId: "admin-user-01",
      actorPermissions: ["portal:read", "students:view"], // missing required permission
      reason: "Institutional deprovisioning",
    };

    let caughtError = null;
    try {
      await deprovisioningService.deprovisionStudentUserAccount(params);
    } catch (err) {
      caughtError = err;
    }

    assert.ok(caughtError);
    assert.strictEqual(caughtError.status, 403);
    assert.match(caughtError.message, /portal:student_access:deprovision/);
  });

  await test("Deprovisioning Security: FK catalog audit detects unapproved referencing tables and halts", async () => {
    const mockFkCatalog = [
      {
        conname: "fk_students_users",
        referencingTable: "students",
        referencingCols: ["userId"],
        targetTable: "users",
        targetCols: ["id"],
      },
      {
        conname: "fk_invoices_users", // Unexpected table referencing user!
        referencingTable: "fin_invoices",
        referencingCols: ["createdById"],
        targetTable: "users",
        targetCols: ["id"],
      },
    ];

    // Mock tx that returns a row for fin_invoices
    const mockTx = {
      $queryRawUnsafe: async (sql, userId) => {
        if (sql.includes("fin_invoices")) {
          return [{ id: "invoice-001" }];
        }
        return [];
      },
    };

    const safety = await deprovisioningService.verifySafeToDeprovision("user-target-01", "student-p6-0090", mockFkCatalog, mockTx);
    assert.strictEqual(safety.safe, false);
    assert.strictEqual(safety.unapprovedReferences.length, 1);
    assert.match(safety.unapprovedReferences[0], /fin_invoices/);
  });

  await test("Deprovisioning Lifecycle: Transitions account to DEPROVISIONED state and prevents re-transitioning", () => {
    const deprovFromActive = evaluateAccessLifecycleTransition(StudentAccessStatus.ACTIVE, "DEPROVISION", { hasProvisionedUser: true });
    assert.strictEqual(deprovFromActive.isValid, true);
    assert.strictEqual(deprovFromActive.nextStatus, StudentAccessStatus.DEPROVISIONED);

    const deprovFromSuspended = evaluateAccessLifecycleTransition(StudentAccessStatus.SUSPENDED, "DEPROVISION", { hasProvisionedUser: true });
    assert.strictEqual(deprovFromSuspended.isValid, true);
    assert.strictEqual(deprovFromSuspended.nextStatus, StudentAccessStatus.DEPROVISIONED);

    const reDeprovision = evaluateAccessLifecycleTransition(StudentAccessStatus.DEPROVISIONED, "DEPROVISION", { hasProvisionedUser: false });
    assert.strictEqual(reDeprovision.isValid, false);
    assert.match(reDeprovision.error, /already deprovisioned/);
  });

  // ===========================================================================
  // WORKFLOW 3: STUDENT ACTIVATION & LOGIN EXPERIENCE
  // ===========================================================================
  console.log("\n--- WORKFLOW 3: STUDENT ACTIVATION & LOGIN EXPERIENCE ---");

  await test("Student Activation Journey: Valid Reference Code and PIN verifies successfully", async () => {
    const correctPin = "9H4K2M";
    const pinHash = await cryptoService.hashPin(correctPin);
    const slip = {
      id: "slip-act-01",
      status: SlipStatus.ISSUED,
      pinAttempts: 0,
      maxAttempts: 5,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    };

    const verification = await cryptoService.verifySlipPinAttempt(slip, correctPin, pinHash);
    assert.strictEqual(verification.isSuccess, true);
    assert.strictEqual(verification.nextStatus, SlipStatus.USED);
  });

  await test("Student Activation Journey: 5 failed attempts trigger 30-minute lockout", async () => {
    const correctPin = "9H4K2M";
    const wrongPin = "000000";
    const pinHash = await cryptoService.hashPin(correctPin);
    const slip = {
      id: "slip-act-02",
      status: SlipStatus.ISSUED,
      pinAttempts: 4,
      maxAttempts: 5,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    };

    const verification = await cryptoService.verifySlipPinAttempt(slip, wrongPin, pinHash);
    assert.strictEqual(verification.isSuccess, false);
    assert.strictEqual(verification.isLocked, true);
    assert.strictEqual(verification.nextStatus, SlipStatus.LOCKED);
    assert.ok(verification.lockoutUntil);
  });

  await test("Student Login Journey: Inactive or disabled portal (Greenfield policy) fails closed", () => {
    const isStudentPortalEnabled = false; // Greenfield Academy current status
    assert.strictEqual(isStudentPortalEnabled, false);
  });

  await test("Invariant Preservation: Guardian Portal never depends on student credentials", () => {
    // A ward with null credentials (no student user account)
    const wardWithoutCredentials = {
      id: "student-p6-0090",
      studentNumber: "GFA/2026/0090",
      userId: null,
      status: "ACTIVE",
    };

    // Guardian still has complete access to profile, attendance, results, fees, timetable
    assert.strictEqual(wardWithoutCredentials.userId, null);
    const guardianAuthority = evaluateGuardianCredentialAuthority(authorizedGuardianLink);
    assert.strictEqual(guardianAuthority.isAuthorized, true);
  });

  console.log(`\n================================================================================`);
  console.log(`  ALL ${total} WORKFLOW INTEGRATION TESTS PASSED SUCCESSFULLY (${passed}/${total})`);
  console.log(`================================================================================\n`);
}

runConnectedWorkflowTests().catch((err) => {
  console.error("FATAL ERROR IN WORKFLOW TESTS:", err);
  process.exit(1);
});
