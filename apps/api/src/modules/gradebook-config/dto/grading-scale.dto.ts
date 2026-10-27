import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsBoolean,
  IsNumber,
  IsArray,
  ValidateNested,
  Min,
  Max,
} from "class-validator";
import { Type } from "class-transformer";

export class CreateGradeBoundaryDto {
  @IsNumber()
  @Min(0)
  @Max(100)
  minScore!: number;

  @IsNumber()
  @Min(0)
  @Max(100)
  maxScore!: number;

  @IsString()
  @IsNotEmpty()
  letterGrade!: string;

  @IsNumber()
  @Min(0)
  gradePoint!: number;

  @IsString()
  @IsNotEmpty()
  remark!: string;

  @IsOptional()
  @IsNumber()
  sequenceOrder?: number;
}

export class CreateGradingScaleDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @IsNotEmpty()
  code!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateGradeBoundaryDto)
  boundaries!: CreateGradeBoundaryDto[];
}

export class UpdateGradingScaleDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateGradeBoundaryDto)
  boundaries?: CreateGradeBoundaryDto[];
}

export class BindAcademicGradingConfigDto {
  @IsOptional()
  @IsString()
  schoolId?: string;

  @IsString()
  @IsNotEmpty()
  academicYearId!: string;

  @IsString()
  @IsNotEmpty()
  termId!: string;

  @IsString()
  @IsNotEmpty()
  gradingScaleId!: string;
}

