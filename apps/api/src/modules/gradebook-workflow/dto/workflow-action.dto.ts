import { IsNotEmpty, IsOptional, IsString, IsUUID, IsEnum } from "class-validator";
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
  @IsUUID()
  academicYearId?: string;

  @IsOptional()
  @IsUUID()
  termId?: string;

  @IsOptional()
  @IsUUID()
  classId?: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;

  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @IsOptional()
  @IsEnum(WorkflowStatus)
  status?: WorkflowStatus;
}
