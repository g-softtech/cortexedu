import { IsNotEmpty, IsOptional, IsString, IsUUID, IsEnum, ValidateIf } from "class-validator";
import { WorkflowStatus } from "@schoolos/database";

export class WorkflowActionDto {
  @IsNotEmpty({ message: "schoolId is required." })
  @IsUUID()
  schoolId!: string;
}

export class RejectGradebookDto {
  @IsNotEmpty({ message: "schoolId is required." })
  @IsUUID()
  schoolId!: string;

  @IsNotEmpty({ message: "Rejection reason is required." })
  @IsString()
  rejectionReason!: string;
}

export class ReopenGradebookDto {
  @IsNotEmpty({ message: "schoolId is required." })
  @IsUUID()
  schoolId!: string;

  @IsNotEmpty({ message: "Reopen reason is required." })
  @IsString()
  reopenReason!: string;
}

export class QuerySubmissionsDto {
  @IsNotEmpty()
  @IsUUID()
  schoolId!: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== "" && v !== undefined && v !== null)
  @IsUUID()
  academicYearId?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== "" && v !== undefined && v !== null)
  @IsUUID()
  termId?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== "" && v !== undefined && v !== null)
  @IsUUID()
  classId?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== "" && v !== undefined && v !== null)
  @IsUUID()
  classArmId?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== "" && v !== undefined && v !== null)
  @IsUUID()
  subjectId?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== "" && v !== undefined && v !== null)
  @IsEnum(WorkflowStatus)
  status?: WorkflowStatus;
}
