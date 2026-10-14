import { IsEmail, IsNotEmpty, IsOptional, IsString, MinLength } from "class-validator";

export class LoginDto {
  @IsEmail({}, { message: "Please provide a valid email address" })
  @IsNotEmpty({ message: "Email is required" })
  email!: string;

  @IsString({ message: "Password must be a string" })
  @IsNotEmpty({ message: "Password is required" })
  @MinLength(6, { message: "Password must be at least 6 characters" })
  password!: string;
}

export class SelectWorkspaceDto {
  @IsString({ message: "tenantId must be a string" })
  @IsNotEmpty({ message: "tenantId is required" })
  tenantId!: string;

  @IsString({ message: "schoolId must be a string" })
  @IsOptional()
  schoolId?: string;

  @IsString({ message: "campusId must be a string" })
  @IsOptional()
  campusId?: string;
}

export interface ApiResponseDto<T> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
}
