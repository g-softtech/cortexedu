/**
 * Student Access Governance & Activation TypeScript Contracts (SchoolOS v2 - Phase 2, Step 4.4)
 */

export type StudentAccessStatus =
  | 'NOT_INVITED'
  | 'PENDING_APPROVAL'
  | 'DECLINED'
  | 'ACTIVE'
  | 'PARENT_HOLD'
  | 'SUSPENDED'
  | 'DEPROVISIONED';

export type StudentAccessApprovalPolicy =
  | 'DIRECT_AUTHORIZATION'
  | 'MANDATORY_ADMIN_APPROVAL';

export type StudentEligibilityMode =
  | 'ALL_CURRENT_ENROLLED'
  | 'STAGE_GRADE_FILTER'
  | 'MANUAL_ADMIN_DESIGNATION';

export type StudentAuthorizationSource =
  | 'DIRECT_PARENT_AUTHORIZED'
  | 'SLIP_ACTIVATION'
  | 'ADMIN_DIRECT';

export type GuardianAuthorityBasis =
  | 'COURT_ORDER_LEGAL_GUARDIAN'
  | 'ENROLLMENT_AUTHORIZED_PARENT'
  | 'ADMINISTRATIVE_EXPLICIT_DELEGATION'
  | 'POWER_OF_ATTORNEY_ON_FILE';

export type SlipPurpose = 'INITIAL_ACTIVATION' | 'PASSWORD_RECOVERY';
export type SlipStatus = 'ISSUED' | 'USED' | 'EXPIRED' | 'REVOKED' | 'LOCKED';

export interface WardAccessGovernanceSummary {
  wardId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  classPlacement: {
    className: string;
    displayOrder: number;
    enrollmentStatus: string;
  };
  eligibility: {
    isEligible: boolean;
    reason: string;
    eligibilityMode: StudentEligibilityMode;
  };
  custodyAuthority: {
    canManageCredentials: boolean;
    reason: string;
    authorityBasis?: GuardianAuthorityBasis | string | null;
  };
  access: {
    status: StudentAccessStatus;
    approvalPolicy: StudentAccessApprovalPolicy;
    authorizationSource?: StudentAuthorizationSource | null;
    isParentHold: boolean;
    parentHoldReason?: string | null;
    isSuspended: boolean;
    suspendedReason?: string | null;
    isManuallyDesignated: boolean;
    approvalRequestedAt?: string | null;
    authorizedAt?: string | null;
    activatedAt?: string | null;
    deprovisionedAt?: string | null;
    activeSlip?: {
      id: string;
      expiresAt: string;
      pinAttempts: number;
      maxAttempts: number;
      status: SlipStatus;
    } | null;
  };
  schoolPolicy: {
    isStudentPortalEnabled: boolean;
    allowGuardianManagedAccess: boolean;
    allowStudentSelfServiceAccess: boolean;
    approvalPolicy: StudentAccessApprovalPolicy;
    studentEligibilityMode: StudentEligibilityMode;
    requireGuardianEmailForIndependent: boolean;
  };
}

export interface DirectActivationPayload {
  wardId: string;
  password: string;
  confirmPassword: string;
}

export interface ActivationSlipData {
  id: string;
  referenceCode: string;
  pin: string;
  expiresAt: string;
  studentNumber: string;
  studentName: string;
  schoolName: string;
  purpose: SlipPurpose;
}
