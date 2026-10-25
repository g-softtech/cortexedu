import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsArray,
  ValidateNested,
  Min,
  Max,
} from "class-validator";
import { Type } from "class-transformer";

export class CreateAssessmentComponentDto {
  @IsString()
  @IsNotEmpty()
  academicYearId!: string;

  @IsString()
  @IsNotEmpty()
  termId!: string;

  @IsString()
  @IsNotEmpty()
  classId!: string;

  @IsOptional()
  @IsString()
  classArmId?: string | null;

  @IsString()
  @IsNotEmpty()
  subjectId!: string;

  @IsString()
  @IsNotEmpty()
  assessmentTypeId!: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsNumber()
  @Min(0.01)
  @Max(1000)
  maxScore!: number;

  @IsNumber()
  @Min(0.01)
  @Max(100)
  weight!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  sequenceOrder?: number;
}

export class UpdateAssessmentComponentDto {
  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  @Max(1000)
  maxScore?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  @Max(100)
  weight?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  sequenceOrder?: number;
}

export class ComponentItemDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  @IsNotEmpty()
  assessmentTypeId!: string;

  @IsOptional()
  @IsString()
  title?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsNumber()
  @Min(0.01)
  @Max(1000)
  maxScore!: number;

  @IsNumber()
  @Min(0.01)
  @Max(100)
  weight!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  sequenceOrder?: number;
}

export class BatchAssessmentComponentsDto {
  @IsString()
  @IsNotEmpty()
  academicYearId!: string;

  @IsString()
  @IsNotEmpty()
  termId!: string;

  @IsString()
  @IsNotEmpty()
  classId!: string;

  @IsOptional()
  @IsString()
  classArmId?: string | null;

  @IsString()
  @IsNotEmpty()
  subjectId!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ComponentItemDto)
  components!: ComponentItemDto[];
}

export class QueryAssessmentComponentsDto {
  @IsString()
  @IsNotEmpty()
  academicYearId!: string;

  @IsString()
  @IsNotEmpty()
  termId!: string;

  @IsString()
  @IsNotEmpty()
  classId!: string;

  @IsOptional()
  @IsString()
  classArmId?: string;

  @IsString()
  @IsNotEmpty()
  subjectId!: string;
}
