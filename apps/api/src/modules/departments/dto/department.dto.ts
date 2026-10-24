import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsInt,
  IsUUID,
  Min,
  Max,
} from "class-validator";
import { Type } from "class-transformer";
import { DepartmentStatus } from "@schoolos/database";

export class CreateDepartmentDto {
  @IsString()
  @IsNotEmpty({ message: "Department name is required" })
  name!: string;

  @IsString()
  @IsOptional()
  code?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsUUID(undefined, { message: "campusId must be a valid UUID" })
  @IsOptional()
  campusId?: string | null;
}

export class UpdateDepartmentDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  code?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsUUID(undefined, { message: "campusId must be a valid UUID" })
  @IsOptional()
  campusId?: string | null;
}

export class DepartmentQueryDto {
  @IsString()
  @IsOptional()
  schoolId?: string;

  @IsUUID(undefined, { message: "campusId must be a valid UUID" })
  @IsOptional()
  campusId?: string;

  @IsString()
  @IsOptional()
  scope?: string;

  @IsEnum(DepartmentStatus, { message: "Invalid department status" })
  @IsOptional()
  status?: DepartmentStatus;

  @IsString()
  @IsOptional()
  q?: string;

  @IsString()
  @IsOptional()
  search?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number = 50;
}
