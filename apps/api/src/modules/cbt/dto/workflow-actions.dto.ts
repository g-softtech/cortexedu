import {
  IsString,
  IsUUID,
  IsOptional,
  IsInt,
  MinLength,
  IsNotEmpty,
} from "class-validator";

export class SubmitExamDto {
  @IsOptional()
  @IsUUID()
  schoolId?: string;

  @IsOptional()
  @IsString()
  comments?: string;

  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

export class ApproveExamDto {
  @IsOptional()
  @IsUUID()
  schoolId?: string;

  @IsOptional()
  @IsString()
  comments?: string;

  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

export class ReturnExamDto {
  @IsOptional()
  @IsUUID()
  schoolId?: string;

  @IsNotEmpty({ message: "A return reason is mandatory." })
  @IsString({ message: "Return reason must be a string." })
  @MinLength(5, { message: "Return reason must be at least 5 characters long." })
  reason!: string;

  @IsOptional()
  @IsInt()
  expectedVersion?: number;
}

export class QueryApprovalQueueDto {
  @IsUUID()
  schoolId!: string;

  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @IsOptional()
  @IsUUID()
  classId?: string;
}
