import {
  IsString,
  IsUUID,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsDateString,
  Min,
  IsNotEmpty,
  ValidateIf,
} from "class-validator";

export class UpdateExamDto {
  @IsUUID()
  schoolId!: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  title?: string;

  @IsOptional()
  @IsString()
  instructions?: string;

  @IsOptional()
  @ValidateIf((_obj, val) => val !== null && val !== undefined)
  @IsUUID()
  classId?: string | null;

  @IsOptional()
  @ValidateIf((_obj, val) => val !== null && val !== undefined)
  @IsUUID()
  classArmId?: string | null;

  @IsOptional()
  @ValidateIf((_obj, val) => val !== null && val !== undefined)
  @IsUUID()
  assessmentComponentId?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(1)
  durationMinutes?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  totalMarks?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  passMarks?: number;

  @IsOptional()
  @IsDateString()
  startDateTime?: string;

  @IsOptional()
  @IsDateString()
  endDateTime?: string;

  @IsOptional()
  @IsBoolean()
  randomizeQuestions?: boolean;

  @IsOptional()
  @IsBoolean()
  randomizeOptions?: boolean;

  @IsOptional()
  @IsBoolean()
  allowReview?: boolean;

  @IsOptional()
  @IsBoolean()
  showScoreImmediate?: boolean;

  @IsOptional()
  @ValidateIf((_obj, val) => val !== null && val !== undefined)
  @IsBoolean()
  requireInvigilatorVerification?: boolean | null;
}
