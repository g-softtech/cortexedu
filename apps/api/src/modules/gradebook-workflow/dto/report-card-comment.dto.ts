import {
  IsString,
  IsUUID,
  IsOptional,
  IsEnum,
  MinLength,
  MaxLength,
} from "class-validator";
import { ReportCardCommentStatus } from "@schoolos/database";

export class CreateReportCardCommentDto {
  @IsUUID()
  schoolId!: string;

  @IsUUID()
  academicYearId!: string;

  @IsUUID()
  termId!: string;

  @IsUUID()
  classId!: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;

  @IsUUID()
  studentId!: string;

  @IsString()
  @MinLength(10, { message: "Comment text must be at least 10 characters long" })
  @MaxLength(2500, { message: "Comment text must not exceed 2500 characters" })
  commentText!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  recommendation?: string;

  @IsOptional()
  @IsEnum(ReportCardCommentStatus)
  status?: ReportCardCommentStatus;
}

export class GenerateReportCardCommentsDto {
  @IsUUID()
  schoolId!: string;

  @IsUUID()
  academicYearId!: string;

  @IsUUID()
  termId!: string;

  @IsUUID()
  classId!: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;

  @IsOptional()
  @IsUUID()
  studentId?: string;
}

export class UpdateReportCardCommentDto {
  @IsString()
  @MinLength(10, { message: "Comment text must be at least 10 characters long" })
  @MaxLength(2500, { message: "Comment text must not exceed 2500 characters" })
  commentText!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  recommendation?: string;

  @IsOptional()
  @IsEnum(ReportCardCommentStatus)
  status?: ReportCardCommentStatus;
}

export class QueryReportCardCommentsDto {
  @IsUUID()
  schoolId!: string;

  @IsUUID()
  academicYearId!: string;

  @IsUUID()
  termId!: string;

  @IsUUID()
  classId!: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;

  @IsOptional()
  @IsEnum(ReportCardCommentStatus)
  status?: ReportCardCommentStatus;
}
