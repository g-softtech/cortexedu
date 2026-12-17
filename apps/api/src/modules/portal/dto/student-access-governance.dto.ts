import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsEnum,
  MinLength,
  IsInt,
  Min,
  Max,
  IsArray,
  Matches,
} from "class-validator";

// =========================================================================
// ENUMS FOR STUDENT ACCESS GOVERNANCE CONTRACTS
// =========================================================================

export enum StudentAccessStatus {
  NOT_INVITED = "NOT_INVITED",
  PENDING_APPROVAL = "PENDING_APPROVAL",
  DECLINED = "DECLINED",
  ACTIVE = "ACTIVE",
  PARENT_HOLD = "PARENT_HOLD",
  SUSPENDED = "SUSPENDED",
  DEPROVISIONED = "DEPROVISIONED",
}

export enum StudentAccessApprovalPolicy {
  DIRECT_AUTHORIZATION = "DIRECT_AUTHORIZATION",
  MANDATORY_ADMIN_APPROVAL = "MANDATORY_ADMIN_APPROVAL",
}

export enum StudentEligibilityMode {
  ALL_CURRENT_ENROLLED = "ALL_CURRENT_ENROLLED",
  STAGE_GRADE_FILTER = "STAGE_GRADE_FILTER",
  MANUAL_ADMIN_DESIGNATION = "MANUAL_ADMIN_DESIGNATION",
}

export enum StudentAuthorizationSource {
  DIRECT_PARENT_AUTHORIZED = "DIRECT_PARENT_AUTHORIZED",
  SLIP_ACTIVATION = "SLIP_ACTIVATION",
  ADMIN_DIRECT = "ADMIN_DIRECT",
}

export enum GuardianAuthorityBasis {
  COURT_ORDER_LEGAL_GUARDIAN = "COURT_ORDER_LEGAL_GUARDIAN",
  ENROLLMENT_AUTHORIZED_PARENT = "ENROLLMENT_AUTHORIZED_PARENT",
  ADMINISTRATIVE_EXPLICIT_DELEGATION = "ADMINISTRATIVE_EXPLICIT_DELEGATION",
  POWER_OF_ATTORNEY_ON_FILE = "POWER_OF_ATTORNEY_ON_FILE",
}

export enum SlipPurpose {
  INITIAL_ACTIVATION = "INITIAL_ACTIVATION",
  PASSWORD_RECOVERY = "PASSWORD_RECOVERY",
}

export enum SlipStatus {
  ISSUED = "ISSUED",
  USED = "USED",
  EXPIRED = "EXPIRED",
  REVOKED = "REVOKED",
  LOCKED = "LOCKED",
}

export enum StudentAccessAction {
  ELIGIBILITY_EVALUATED = "ELIGIBILITY_EVALUATED",
  APPROVAL_REQUESTED = "APPROVAL_REQUESTED",
  APPROVAL_GRANTED = "APPROVAL_GRANTED",
  APPROVAL_DECLINED = "APPROVAL_DECLINED",
  PARENT_DIRECT_ACTIVATION = "PARENT_DIRECT_ACTIVATION",
  SLIP_ISSUED = "SLIP_ISSUED",
  SLIP_PIN_VERIFIED = "SLIP_PIN_VERIFIED",
  SLIP_PIN_FAILED = "SLIP_PIN_FAILED",
  SLIP_LOCKED = "SLIP_LOCKED",
  SLIP_EXPIRED = "SLIP_EXPIRED",
  SLIP_REVOKED = "SLIP_REVOKED",
  PARENT_HOLD_PLACED = "PARENT_HOLD_PLACED",
  PARENT_HOLD_RELEASED = "PARENT_HOLD_RELEASED",
  ADMIN_SUSPENDED = "ADMIN_SUSPENDED",
  ADMIN_REINSTATED = "ADMIN_REINSTATED",
  PASSWORD_RESET_SLIP_ISSUED = "PASSWORD_RESET_SLIP_ISSUED",
  ACCOUNT_DEPROVISIONED = "ACCOUNT_DEPROVISIONED",
}

export enum StudentAccessActorType {
  GUARDIAN = "GUARDIAN",
  ADMINISTRATOR = "ADMINISTRATOR",
  STUDENT = "STUDENT",
  SYSTEM = "SYSTEM",
}

// =========================================================================
// REQUEST & RESPONSE DTOs
// =========================================================================

export class DirectParentActivationDto {
  @IsString()
  @IsNotEmpty()
  wardId!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  @MinLength(8)
  confirmPassword!: string;
}

export { DirectParentActivationDto as DirectGuardianActivationDto };

export class GenerateActivationSlipDto {
  @IsString()
  @IsNotEmpty()
  wardId!: string;

  @IsEnum(SlipPurpose)
  @IsOptional()
  purpose?: SlipPurpose = SlipPurpose.INITIAL_ACTIVATION;
}

export class StudentPinActivationDto {
  @IsString()
  @IsNotEmpty()
  studentNumber!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^[A-Z0-9]{6}$/, { message: "PIN must be a 6-character alphanumeric code" })
  pin!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  @MinLength(8)
  confirmPassword!: string;
}

export class VerifyStudentSlipDto {
  @IsString()
  @IsNotEmpty()
  referenceCode!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^[A-Z0-9]{6}$/, { message: "PIN must be a 6-character alphanumeric code" })
  pin!: string;
}

export class CompleteStudentSlipActivationDto {
  @IsString()
  @IsNotEmpty()
  referenceCode!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^[A-Z0-9]{6}$/, { message: "PIN must be a 6-character alphanumeric code" })
  pin!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  @MinLength(8)
  confirmPassword!: string;
}

export class ParentHoldToggleDto {
  @IsString()
  @IsNotEmpty()
  wardId!: string;

  @IsBoolean()
  hold!: boolean;

  @IsString()
  @IsOptional()
  reason?: string;
}

export class AdminAccessDecisionDto {
  @IsEnum(["APPROVE", "DECLINE"])
  decision!: "APPROVE" | "DECLINE";

  @IsString()
  @IsOptional()
  notes?: string;
}

export class ManualDesignationDto {
  @IsString()
  @IsNotEmpty()
  studentId!: string;

  @IsBoolean()
  designate!: boolean;

  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class UpdateEligibleClassesDto {
  @IsArray()
  @IsString({ each: true })
  classIds!: string[];
}

export class DeprovisionStudentAccountDto {
  @IsString()
  @IsNotEmpty()
  studentId!: string;

  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class UpdateStudentPortalPolicyDto {
  @IsBoolean()
  @IsOptional()
  allowGuardianManagedAccess?: boolean;

  @IsBoolean()
  @IsOptional()
  allowStudentSelfServiceAccess?: boolean;

  @IsEnum(StudentAccessApprovalPolicy)
  @IsOptional()
  approvalPolicy?: StudentAccessApprovalPolicy;

  @IsEnum(StudentEligibilityMode)
  @IsOptional()
  studentEligibilityMode?: StudentEligibilityMode;

  @IsInt()
  @IsOptional()
  minimumClassDisplayOrder?: number | null;

  @IsBoolean()
  @IsOptional()
  requireGuardianEmailForIndependent?: boolean;
}
