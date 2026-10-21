import {
  IsNotEmpty,
  IsString,
  IsOptional,
  MaxLength,
} from "class-validator";

export class CreateSubjectGroupDto {
  @IsNotEmpty({ message: "Subject group name is required" })
  @IsString()
  @MaxLength(100, { message: "Subject group name cannot exceed 100 characters" })
  name!: string;

  @IsNotEmpty({ message: "Subject group code is required" })
  @IsString()
  @MaxLength(20, { message: "Subject group code cannot exceed 20 characters" })
  code!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500, { message: "Description cannot exceed 500 characters" })
  description?: string;
}

export class UpdateSubjectGroupDto {
  @IsOptional()
  @IsString()
  @MaxLength(100, { message: "Subject group name cannot exceed 100 characters" })
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20, { message: "Subject group code cannot exceed 20 characters" })
  code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500, { message: "Description cannot exceed 500 characters" })
  description?: string;
}

export class SubjectGroupQueryDto {
  @IsOptional()
  @IsString()
  schoolId?: string;

  @IsOptional()
  @IsString()
  status?: string; // 'ACTIVE', 'ARCHIVED', or 'ALL'

  @IsOptional()
  @IsString()
  search?: string;
}
