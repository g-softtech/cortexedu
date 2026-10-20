import {
  IsNotEmpty,
  IsString,
  IsOptional,
  IsUUID,
  IsInt,
  Min,
  Max,
} from "class-validator";
import { Type } from "class-transformer";

export class CreateSubjectDto {
  @IsNotEmpty({ message: "Subject name is required" })
  @IsString()
  name!: string;

  @IsNotEmpty({ message: "Subject code is required" })
  @IsString()
  code!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsUUID("4", { message: "departmentId must be a valid UUID" })
  departmentId?: string;
}

export class UpdateSubjectDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  departmentId?: string | null;
}

export class SubjectQueryDto {
  @IsOptional()
  @IsString()
  schoolId?: string;

  @IsOptional()
  @IsString()
  status?: string; // 'ACTIVE', 'ARCHIVED', or 'ALL'

  @IsOptional()
  @IsUUID("4")
  departmentId?: string;

  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 50;
}
