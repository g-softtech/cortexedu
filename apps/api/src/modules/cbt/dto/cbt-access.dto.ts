import {
  IsArray,
  IsDateString,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
} from "class-validator";

export class IssueCredentialsDto {
  @IsUUID()
  schoolId!: string;

  @IsOptional()
  @IsArray()
  @IsUUID("4", { each: true })
  studentIds?: string[];

  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}

export class RevokeCredentialDto {
  @IsUUID()
  schoolId!: string;

  @IsOptional()
  @IsString()
  reason?: string;
}

export class VerifyCandidateDto {
  @IsUUID()
  schoolId!: string;

  @IsUUID()
  studentId!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CandidateAccessLoginDto {
  @IsOptional()
  @IsUUID()
  schoolId?: string;

  @IsUUID()
  examId!: string;

  @IsString()
  @IsNotEmpty()
  accessUsername!: string;

  @IsString()
  @IsNotEmpty()
  pin!: string;
}
