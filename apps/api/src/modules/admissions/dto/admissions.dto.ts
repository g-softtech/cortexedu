import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";

export enum AdmissionStageTypeDto {
  DOCUMENT_CHECK = "DOCUMENT_CHECK",
  INTERVIEW = "INTERVIEW",
  EXAM = "EXAM",
  CUSTOM = "CUSTOM",
}

export class WorkflowStageDto {
  @IsString()
  @Matches(/^[A-Z0-9_]+$/, { message: "Stage key must be uppercase alphanumeric with underscores." })
  key!: string;

  @IsString()
  @IsNotEmpty()
  label!: string;

  @IsEnum(AdmissionStageTypeDto)
  type!: AdmissionStageTypeDto;

  @IsOptional()
  @IsBoolean()
  required?: boolean;
}

export class FormFieldSchemaDto {
  @IsString()
  @Matches(/^[a-zA-Z0-9_]+$/)
  key!: string;

  @IsString()
  @IsNotEmpty()
  label!: string;

  @IsString()
  type!: "TEXT" | "TEXTAREA" | "NUMBER" | "DATE" | "SELECT" | "BOOLEAN";

  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  options?: string[];
}

export class CreateAdmissionCycleDto {
  @IsUUID()
  schoolId!: string;

  @IsUUID()
  academicYearId!: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsOptional()
  @IsEnum(["DRAFT", "OPEN", "CLOSED", "ARCHIVED"])
  status?: "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED";

  @IsOptional()
  @IsDateString()
  opensAt?: string;

  @IsOptional()
  @IsDateString()
  closesAt?: string;
}

export class UpdateAdmissionCycleStatusDto {
  @IsUUID()
  schoolId!: string;

  @IsEnum(["DRAFT", "OPEN", "CLOSED", "ARCHIVED"])
  status!: "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED";
}

export class UpdateAdmissionCycleDto {
  @IsUUID()
  schoolId!: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  name?: string;

  @IsOptional()
  @IsEnum(["DRAFT", "OPEN", "CLOSED", "ARCHIVED"])
  status?: "DRAFT" | "OPEN" | "CLOSED" | "ARCHIVED";

  @IsOptional()
  @IsDateString()
  opensAt?: string;

  @IsOptional()
  @IsDateString()
  closesAt?: string;
}

export class RequiredDocumentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  key!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  label!: string;

  @IsBoolean()
  required!: boolean;

  @IsArray()
  @IsString({ each: true })
  allowedTypes!: string[];

  @IsInt()
  @Min(1)
  maxSizeBytes!: number;
}

export class PublishAdmissionFormDto {
  @IsUUID()
  schoolId!: string;

  @IsUUID()
  cycleId!: string;

  @IsUUID()
  targetClassId!: string;

  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FormFieldSchemaDto)
  fieldsSchema!: FormFieldSchemaDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => WorkflowStageDto)
  workflowStages!: WorkflowStageDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RequiredDocumentDto)
  requiredDocuments?: RequiredDocumentDto[];
}

export class UpdatePublishedAdmissionFormDto {
  @IsUUID()
  schoolId!: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsUUID()
  targetClassId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FormFieldSchemaDto)
  fieldsSchema?: FormFieldSchemaDto[];

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => WorkflowStageDto)
  workflowStages?: WorkflowStageDto[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RequiredDocumentDto)
  requiredDocuments?: RequiredDocumentDto[];
}

export class SubmitPublicApplicationDto {
  @IsString()
  @IsNotEmpty()
  firstName!: string;

  @IsString()
  @IsNotEmpty()
  lastName!: string;

  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @IsOptional()
  @IsString()
  gender?: string;

  @IsString()
  @IsNotEmpty()
  guardianName!: string;

  @IsEmail()
  guardianEmail!: string;

  @IsString()
  @IsNotEmpty()
  guardianPhone!: string;

  @IsOptional()
  @IsUUID()
  intendedSubjectGroupId?: string;

  @IsObject()
  formData!: Record<string, any>;
}

export class SubmitAdmissionReviewDto {
  @IsUUID()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  stageKey!: string;

  @IsEnum(["STAGE_PASS", "STAGE_FAIL", "WAITLIST"])
  decision!: "STAGE_PASS" | "STAGE_FAIL" | "WAITLIST";

  @IsOptional()
  @IsString()
  comments?: string;
}

export class CreateDocumentUploadIntentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  documentKey!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  originalFilename!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  mimeType!: string;

  @IsInt()
  @Min(1)
  sizeBytes!: number;
}

export class ConfirmDocumentUploadDto {
  @IsString()
  @IsNotEmpty()
  intentToken!: string;
}

export class ReviewAdmissionDocumentDto {
  @IsUUID()
  schoolId!: string;

  @IsIn(["APPROVED", "REJECTED", "RESUBMISSION_REQUIRED"])
  decision!: "APPROVED" | "REJECTED" | "RESUBMISSION_REQUIRED";

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  remarks?: string;
}
