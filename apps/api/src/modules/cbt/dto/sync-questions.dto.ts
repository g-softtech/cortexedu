import {
  IsString,
  IsUUID,
  IsOptional,
  IsNumber,
  IsBoolean,
  Min,
  IsNotEmpty,
  IsArray,
  ValidateNested,
  ArrayMinSize,
} from "class-validator";
import { Type } from "class-transformer";

export class SyncOptionDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  @IsNotEmpty()
  content!: string;

  @IsBoolean()
  isCorrect!: boolean;

  @IsOptional()
  @IsNumber()
  orderIndex?: number;
}

export class SyncQuestionDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  @IsNotEmpty()
  questionType!: string;

  @IsString()
  @IsNotEmpty()
  questionText!: string;

  @IsOptional()
  @IsString()
  explanation?: string;

  @IsNumber()
  @Min(0.01)
  points!: number;

  @IsOptional()
  @IsNumber()
  orderIndex?: number;

  @IsArray()
  @ArrayMinSize(2, { message: "Each question must have at least 2 options" })
  @ValidateNested({ each: true })
  @Type(() => SyncOptionDto)
  options!: SyncOptionDto[];
}

export class SyncQuestionsDto {
  @IsUUID()
  schoolId!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SyncQuestionDto)
  questions!: SyncQuestionDto[];
}
