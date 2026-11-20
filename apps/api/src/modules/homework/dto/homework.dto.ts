import {
  IsString,
  IsUUID,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsEnum,
  IsDateString,
  Min,
  Max,
  MinLength,
  MaxLength,
  IsNotEmpty,
} from "class-validator";
import { Type } from "class-transformer";
import { HomeworkPublishingPolicy } from "@schoolos/database";

export class CreateHomeworkDto {
  @IsUUID()
  academicYearId!: string;

  @IsUUID()
  termId!: string;

  @IsUUID()
  subjectId!: string;

  @IsUUID()
  classId!: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;

  @IsOptional()
  @IsUUID()
  assessmentComponentId?: string;

  @IsNotEmpty()
  @IsString()
  @MinLength(3)
  title!: string;

  @IsNotEmpty()
  @IsString()
  description!: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1000.0)
  totalMarks!: number;

  @IsDateString()
  dueDate!: string;

  @IsOptional()
  @IsBoolean()
  allowLateSubmission?: boolean;
}

export class UpdateHomeworkDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  title?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1000.0)
  totalMarks?: number;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsBoolean()
  allowLateSubmission?: boolean;

  @IsOptional()
  @IsUUID()
  assessmentComponentId?: string;
}

export class ReturnHomeworkDto {
  @IsNotEmpty({ message: "A return reason is mandatory." })
  @IsString()
  @MinLength(5, { message: "Return reason must be at least 5 characters long." })
  reason!: string;
}

export class CreateSubmissionDto {
  @IsOptional()
  @IsString()
  textSubmission?: string;
}

export class GradeSubmissionDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.0)
  score!: number;

  @IsOptional()
  @IsString()
  feedback?: string;

  @IsOptional()
  @IsBoolean()
  syncGradebook?: boolean;

  @IsOptional()
  @IsBoolean()
  forceGradebookOverride?: boolean;
}

export class RequestResubmissionDto {
  @IsNotEmpty({ message: "Feedback is required when requesting resubmission." })
  @IsString()
  feedback!: string;
}

export class UpdateSchoolPolicyDto {
  @IsEnum(HomeworkPublishingPolicy)
  publishingPolicy!: HomeworkPublishingPolicy;
}

export class QueryHomeworkDto {
  @IsOptional()
  @IsUUID()
  schoolId?: string;

  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @IsOptional()
  @IsUUID()
  termId?: string;

  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @IsOptional()
  @IsUUID()
  classId?: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;

  @IsOptional()
  @IsString()
  status?: string;
}

export class UploadAttachmentDto {
  @IsNotEmpty()
  @IsString()
  fileName!: string;

  @IsNotEmpty()
  @IsString()
  fileUrl!: string;

  @IsNotEmpty()
  @IsString()
  mimeType!: string;

  @IsNumber()
  @Min(1)
  fileSize!: number;

  @IsNotEmpty()
  @IsString()
  storageKey!: string;
}

export class UploadAttachmentBinaryDto {
  @IsNotEmpty()
  @IsString()
  fileName!: string;

  @IsNotEmpty()
  @IsString()
  mimeType!: string;

  @IsNotEmpty()
  @IsString()
  @MaxLength(21 * 1024 * 1024, { message: "Base64 payload exceeds 15MB binary equivalent limit." })
  contentBase64!: string;

  @IsOptional()
  @IsString()
  contextType?: string;

  @IsOptional()
  @IsUUID()
  submissionId?: string;
}
