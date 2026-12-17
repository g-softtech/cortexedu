import {
  StudentAccessStatus,
  StudentAccessApprovalPolicy,
  StudentEligibilityMode,
  StudentAuthorizationSource,
  GuardianAuthorityBasis,
  SlipPurpose,
  SlipStatus,
} from "../dto/student-access-governance.dto.js";

// =========================================================================
// INTERFACES FOR DOMAIN EVALUATOR
// =========================================================================

export interface StudentEnrollmentSnapshot {
  id: string;
  studentId: string;
  schoolId: string;
  classId: string;
  status: "ACTIVE" | "COMPLETED" | "TRANSFERRED" | "PROMOTED" | "REPEATING" | "WITHDRAWN";
  class: {
    id: string;
    name: string;
    displayOrder: number;
  };
}

export interface StudentGeneralIdentitySnapshot {
  id: string;
  studentNumber: string;
  status: "APPLIED" | "ACTIVE" | "INACTIVE" | "SUSPENDED" | "EXPELLED" | "GRADUATED" | "WITHDRAWN";
  userId?: string | null;
}

export interface GuardianLinkSnapshot {
  tenantId: string;
  schoolId: string;
  studentId: string;
  guardianId: string;
  canManageCredentials: boolean;
  authorityBasis?: GuardianAuthorityBasis | string | null;
  grantingAdminUserId?: string | null;
  grantedAt?: Date | string | null;
  revokingAdminUserId?: string | null;
  revokedAt?: Date | string | null;
  revocationReason?: string | null;
}

export interface SchoolPortalPolicySnapshot {
  isStudentPortalEnabled: boolean;
  allowGuardianManagedAccess: boolean;
  allowStudentSelfServiceAccess: boolean;
  approvalPolicy: StudentAccessApprovalPolicy;
  studentEligibilityMode: StudentEligibilityMode;
  minimumClassDisplayOrder?: number | null;
  requireGuardianEmailForIndependent: boolean;
  eligibleClassIds?: string[];
}

export interface AccessSlipSnapshot {
  id: string;
  status: SlipStatus;
  pinAttempts: number;
  maxAttempts: number;
  expiresAt: Date;
  lockoutUntil?: Date | null;
}

export interface StudentPortalAccessSnapshot {
  id: string;
  status: StudentAccessStatus;
  approvalPolicy: StudentAccessApprovalPolicy;
  isParentHold: boolean;
  isSuspended: boolean;
  isManuallyDesignated: boolean;
  provisionedUserId?: string | null;
  authorizedAt?: Date | null;
  authorizedByUserId?: string | null;
  deprovisionedAt?: Date | null;
}

// =========================================================================
// EVALUATOR FUNCTIONS
// =========================================================================

/**
 * Validates password strength and confirmation match.
 */
export function validateServerPasswordPolicy(
  password: string | null | undefined,
  confirmPassword: string | null | undefined
): { isValid: boolean; error?: string } {
  if (!password || typeof password !== "string") {
    return { isValid: false, error: "Password is required" };
  }
  if (password.length < 8) {
    return { isValid: false, error: "Password must be at least 8 characters long" };
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return { isValid: false, error: "Password must contain at least one letter and one number" };
  }
  if (password !== confirmPassword) {
    return { isValid: false, error: "Passwords do not match" };
  }
  return { isValid: true };
}

/**
 * Evaluates student eligibility based strictly on authoritative current active enrollment
 * and school governance mode.
 */
export function evaluateStudentEnrollmentEligibility(
  student: StudentGeneralIdentitySnapshot,
  enrollment: StudentEnrollmentSnapshot | null | undefined,
  policy: SchoolPortalPolicySnapshot,
  isManuallyDesignated = false,
  eligibleClassIds: string[] = []
): { isEligible: boolean; reason: string } {
  // 1. Enrollment Baseline Invariant:
  // Non-enrolled, graduated, withdrawn, expelled, suspended, or inactive students are strictly ineligible
  if (student.status !== "ACTIVE") {
    return { isEligible: false, reason: `Student status is ${student.status}; only ACTIVE students may be eligible.` };
  }

  if (!enrollment || enrollment.status !== "ACTIVE") {
    const statusText = enrollment ? enrollment.status : "NO_CURRENT_ENROLLMENT";
    return { isEligible: false, reason: `Student lacks active enrollment (status: ${statusText}). Inactive enrollment is ineligible.` };
  }

  // 2. Mode Evaluation
  switch (policy.studentEligibilityMode) {
    case StudentEligibilityMode.ALL_CURRENT_ENROLLED:
      return { isEligible: true, reason: "Eligible under ALL_CURRENT_ENROLLED policy with authoritative active enrollment." };

    case StudentEligibilityMode.STAGE_GRADE_FILTER: {
      const activeClassIds = eligibleClassIds.length > 0 ? eligibleClassIds : (policy.eligibleClassIds || []);
      const hasExplicitClasses = activeClassIds.length > 0;
      const hasThreshold = policy.minimumClassDisplayOrder !== null && policy.minimumClassDisplayOrder !== undefined;

      // Fail-closed invariant: if neither explicit classes nor threshold is configured, fail closed
      if (!hasExplicitClasses && !hasThreshold) {
        return {
          isEligible: false,
          reason: `School has not configured stage/grade eligibility (no eligible classes or minimum order threshold set). Access is strictly restricted (fail closed).`,
        };
      }

      // Check explicit class list
      if (hasExplicitClasses && activeClassIds.includes(enrollment.classId)) {
        return { isEligible: true, reason: `Class ${enrollment.class.name} (${enrollment.classId}) is approved under STAGE_GRADE_FILTER.` };
      }

      // Check displayOrder threshold
      if (hasThreshold && enrollment.class.displayOrder >= policy.minimumClassDisplayOrder!) {
        return { isEligible: true, reason: `Class ${enrollment.class.name} meets the minimum display order threshold (${enrollment.class.displayOrder} >= ${policy.minimumClassDisplayOrder}).` };
      }

      return { isEligible: false, reason: `Class ${enrollment.class.name} (${enrollment.classId}) is not in configured eligible classes or stages.` };
    }

    case StudentEligibilityMode.MANUAL_ADMIN_DESIGNATION:
      if (isManuallyDesignated) {
        return { isEligible: true, reason: "Eligible via active administrator manual designation with active enrollment." };
      }
      return { isEligible: false, reason: "Ineligible: student has not been designated by school administration." };

    default:
      return { isEligible: false, reason: `Unknown eligibility mode: ${policy.studentEligibilityMode}` };
  }
}

/**
 * Validates that an authorized Guardian has explicitly verified credential authority.
 * Relationship alone (father, mother, emergency contact) does not suffice.
 */
export function evaluateGuardianCredentialAuthority(
  link: GuardianLinkSnapshot | null | undefined
): { isAuthorized: boolean; reason: string } {
  if (!link) {
    return { isAuthorized: false, reason: "No guardian relationship on file for this student." };
  }

  if (link.revokedAt) {
    return { isAuthorized: false, reason: `Guardian credential authority was formally revoked: ${link.revocationReason || "No reason given"}.` };
  }

  if (!link.canManageCredentials) {
    return { isAuthorized: false, reason: "Guardian does not possess credential-management authority for this student." };
  }

  if (!link.authorityBasis || !link.grantingAdminUserId || !link.grantedAt) {
    return { isAuthorized: false, reason: "Guardian credential authority lacks valid administrative grant provenance on file." };
  }

  return { isAuthorized: true, reason: `Authorized under legal authority basis: ${link.authorityBasis}.` };
}

/**
 * Evaluates whether an activation action is permitted under the school's approval policy
 * and permitted pathways.
 */
export function evaluateActivationActionGating(
  pathway: "GUARDIAN_MANAGED" | "STUDENT_SELF_SERVICE",
  policy: SchoolPortalPolicySnapshot,
  accessRecord: StudentPortalAccessSnapshot | null | undefined,
  guardianAuthority: { isAuthorized: boolean }
): { isAllowed: boolean; targetStatus: StudentAccessStatus; reason: string } {
  // Pathway check
  if (pathway === "GUARDIAN_MANAGED" && !policy.allowGuardianManagedAccess) {
    return { isAllowed: false, targetStatus: StudentAccessStatus.NOT_INVITED, reason: "Guardian-managed access is disabled by school policy." };
  }
  if (pathway === "STUDENT_SELF_SERVICE" && !policy.allowStudentSelfServiceAccess) {
    return { isAllowed: false, targetStatus: StudentAccessStatus.NOT_INVITED, reason: "Student self-service access is disabled by school policy." };
  }

  // Guardian authority check
  if (!guardianAuthority.isAuthorized) {
    return { isAllowed: false, targetStatus: StudentAccessStatus.NOT_INVITED, reason: "Action requires verified guardian credential authority." };
  }

  // Account hold or deprovisioned state check
  if (accessRecord?.status === StudentAccessStatus.PARENT_HOLD) {
    return { isAllowed: false, targetStatus: StudentAccessStatus.PARENT_HOLD, reason: "Account is currently under parent hold. Release hold first." };
  }
  if (accessRecord?.status === StudentAccessStatus.SUSPENDED) {
    return { isAllowed: false, targetStatus: StudentAccessStatus.SUSPENDED, reason: "Account is administratively suspended." };
  }
  if (accessRecord?.status === StudentAccessStatus.DEPROVISIONED) {
    return { isAllowed: false, targetStatus: StudentAccessStatus.DEPROVISIONED, reason: "Account has been permanently deprovisioned." };
  }

  // Policy Gating: MANDATORY_ADMIN_APPROVAL gates both pathways
  if (policy.approvalPolicy === StudentAccessApprovalPolicy.MANDATORY_ADMIN_APPROVAL) {
    const isApproved = accessRecord?.authorizedAt && accessRecord?.authorizedByUserId;
    if (!isApproved) {
      return {
        isAllowed: false,
        targetStatus: StudentAccessStatus.PENDING_APPROVAL,
        reason: "School policy requires administrator approval before activation can proceed. Request submitted for administrative review.",
      };
    }
  }

  // DIRECT_AUTHORIZATION or already admin-approved
  return {
    isAllowed: true,
    targetStatus: StudentAccessStatus.ACTIVE,
    reason: "Activation permitted under current school authorization governance.",
  };
}

/**
 * Pure evaluator for PIN verification attempt and lockout state transitions.
 */
export function evaluatePinAttempt(
  slip: AccessSlipSnapshot,
  isValidPin: boolean,
  currentTime: Date = new Date()
): {
  isSuccess: boolean;
  isLocked: boolean;
  isExpired: boolean;
  nextStatus: SlipStatus;
  newAttemptsCount: number;
  lockoutUntil?: Date | null;
  error?: string;
} {
  // 1. Expiry check
  if (currentTime > slip.expiresAt || slip.status === SlipStatus.EXPIRED) {
    return {
      isSuccess: false,
      isLocked: false,
      isExpired: true,
      nextStatus: SlipStatus.EXPIRED,
      newAttemptsCount: slip.pinAttempts,
      error: "Activation slip has expired. Please request a new activation slip.",
    };
  }

  // 2. Lockout check
  if (slip.status === SlipStatus.LOCKED || (slip.lockoutUntil && currentTime < slip.lockoutUntil)) {
    return {
      isSuccess: false,
      isLocked: true,
      isExpired: false,
      nextStatus: SlipStatus.LOCKED,
      newAttemptsCount: slip.pinAttempts,
      lockoutUntil: slip.lockoutUntil,
      error: "Activation slip is temporarily locked due to excessive failed attempts.",
    };
  }

  // 3. Status validity
  if (slip.status !== SlipStatus.ISSUED) {
    return {
      isSuccess: false,
      isLocked: false,
      isExpired: false,
      nextStatus: slip.status,
      newAttemptsCount: slip.pinAttempts,
      error: `Activation slip is no longer valid (status: ${slip.status}).`,
    };
  }

  // 4. Pin Match check
  if (isValidPin) {
    return {
      isSuccess: true,
      isLocked: false,
      isExpired: false,
      nextStatus: SlipStatus.USED,
      newAttemptsCount: slip.pinAttempts,
    };
  }

  // 5. Failed Attempt Counter increment
  const newAttempts = slip.pinAttempts + 1;
  if (newAttempts >= slip.maxAttempts) {
    const lockoutUntil = new Date(currentTime.getTime() + 30 * 60 * 1000); // 30 min lockout
    return {
      isSuccess: false,
      isLocked: true,
      isExpired: false,
      nextStatus: SlipStatus.LOCKED,
      newAttemptsCount: newAttempts,
      lockoutUntil,
      error: "Maximum PIN verification attempts exceeded. Slip is locked for 30 minutes.",
    };
  }

  return {
    isSuccess: false,
    isLocked: false,
    isExpired: false,
    nextStatus: SlipStatus.ISSUED,
    newAttemptsCount: newAttempts,
    error: `Invalid PIN. ${slip.maxAttempts - newAttempts} attempt(s) remaining.`,
  };
}

/**
 * Evaluates lifecycle transitions on StudentPortalAccess records.
 */
export function evaluateAccessLifecycleTransition(
  currentStatus: StudentAccessStatus,
  action: "APPROVE" | "DECLINE" | "PARENT_HOLD" | "RELEASE_HOLD" | "SUSPEND" | "REINSTATE" | "DEPROVISION",
  context: { hasProvisionedUser: boolean }
): { isValid: boolean; nextStatus: StudentAccessStatus; error?: string } {
  switch (action) {
    case "APPROVE":
      if (currentStatus === StudentAccessStatus.PENDING_APPROVAL) {
        return { isValid: true, nextStatus: StudentAccessStatus.NOT_INVITED };
      }
      return { isValid: false, nextStatus: currentStatus, error: "Only PENDING_APPROVAL records can be approved." };

    case "DECLINE":
      if (currentStatus === StudentAccessStatus.PENDING_APPROVAL) {
        return { isValid: true, nextStatus: StudentAccessStatus.DECLINED };
      }
      return { isValid: false, nextStatus: currentStatus, error: "Only PENDING_APPROVAL records can be declined." };

    case "PARENT_HOLD":
      if (currentStatus === StudentAccessStatus.ACTIVE) {
        return { isValid: true, nextStatus: StudentAccessStatus.PARENT_HOLD };
      }
      return { isValid: false, nextStatus: currentStatus, error: "Parent hold can only be placed on ACTIVE accounts." };

    case "RELEASE_HOLD":
      if (currentStatus === StudentAccessStatus.PARENT_HOLD) {
        return { isValid: true, nextStatus: StudentAccessStatus.ACTIVE };
      }
      return { isValid: false, nextStatus: currentStatus, error: "Only accounts under PARENT_HOLD can have hold released." };

    case "SUSPEND":
      if (currentStatus === StudentAccessStatus.ACTIVE || currentStatus === StudentAccessStatus.PARENT_HOLD) {
        return { isValid: true, nextStatus: StudentAccessStatus.SUSPENDED };
      }
      return { isValid: false, nextStatus: currentStatus, error: "Suspension requires an active provisioned account." };

    case "REINSTATE":
      if (currentStatus === StudentAccessStatus.SUSPENDED) {
        return { isValid: true, nextStatus: StudentAccessStatus.ACTIVE };
      }
      return { isValid: false, nextStatus: currentStatus, error: "Only SUSPENDED accounts can be reinstated." };

    case "DEPROVISION":
      if (currentStatus === StudentAccessStatus.DEPROVISIONED) {
        return { isValid: false, nextStatus: currentStatus, error: "Account is already deprovisioned." };
      }
      return { isValid: true, nextStatus: StudentAccessStatus.DEPROVISIONED };

    default:
      return { isValid: false, nextStatus: currentStatus, error: "Unknown action" };
  }
}
