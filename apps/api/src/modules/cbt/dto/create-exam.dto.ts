import {
  IsString,
  IsUUID,
  IsOptional,
  IsNumber,
  IsBoolean,
  IsDateString,
  Min,
  IsNotEmpty,
} from "class-validator";

export class CreateExamDto {
  @IsUUID()
  schoolId!: string;

  @IsUUID()
  academicYearId!: string;

  @IsUUID()
  termId!: string;

  @IsUUID()
  subjectId!: string;

  @IsOptional()
  @IsUUID()
  classId?: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;

  @IsOptional()
  @IsUUID()
  assessmentComponentId?: string;

  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsOptional()
  @IsString()
  instructions?: string;

  @IsNumber()
  @Min(1)
  durationMinutes!: number;

  @IsNumber()
  @Min(0.01)
  totalMarks!: number;

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  passMarks?: number;

  @IsDateString()
  startDateTime!: string;

  @IsDateString()
  endDateTime!: string;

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
  @IsBoolean()
  requireInvigilatorVerification?: boolean | null;
}
