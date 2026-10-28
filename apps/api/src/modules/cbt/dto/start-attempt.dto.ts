import { IsString, IsNotEmpty, IsOptional } from "class-validator";

export class StartAttemptDto {
  @IsString()
  @IsNotEmpty()
  schoolId!: string;

  @IsString()
  @IsNotEmpty()
  examId!: string;

  @IsString()
  @IsOptional()
  studentId?: string;
}
