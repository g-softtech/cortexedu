import { IsBoolean, IsDateString, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, Min } from "class-validator";
import { AcademicStatus, SchoolStatus } from "@schoolos/database";

export class CreateAcademicYearDto {
  @IsString()
  @IsNotEmpty({ message: "Academic Year name is required" })
  name!: string;

  @IsString()
  @IsNotEmpty({ message: "Academic Year code is required" })
  code!: string;

  @IsDateString()
  @IsNotEmpty({ message: "Start date is required" })
  startDate!: string;

  @IsDateString()
  @IsNotEmpty({ message: "End date is required" })
  endDate!: string;

  @IsBoolean()
  @IsOptional()
  isCurrent?: boolean;
}

export class UpdateAcademicYearDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  code?: string;

  @IsDateString()
  @IsOptional()
  startDate?: string;

  @IsDateString()
  @IsOptional()
  endDate?: string;

  @IsEnum(AcademicStatus, { message: "Status must be ACTIVE, INACTIVE, or ARCHIVED" })
  @IsOptional()
  status?: AcademicStatus;
}

export class CreateAcademicTermDto {
  @IsString()
  @IsNotEmpty({ message: "Academic Year ID is required" })
  academicYearId!: string;

  @IsString()
  @IsNotEmpty({ message: "Term name is required" })
  name!: string;

  @IsString()
  @IsNotEmpty({ message: "Term code is required" })
  code!: string;

  @IsDateString()
  @IsNotEmpty({ message: "Start date is required" })
  startDate!: string;

  @IsDateString()
  @IsNotEmpty({ message: "End date is required" })
  endDate!: string;

  @IsBoolean()
  @IsOptional()
  isCurrent?: boolean;
}

export class UpdateAcademicTermDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  code?: string;

  @IsDateString()
  @IsOptional()
  startDate?: string;

  @IsDateString()
  @IsOptional()
  endDate?: string;

  @IsEnum(AcademicStatus, { message: "Status must be ACTIVE, INACTIVE, or ARCHIVED" })
  @IsOptional()
  status?: AcademicStatus;
}

export class CreateClassDto {
  @IsString()
  @IsNotEmpty({ message: "Class name is required" })
  name!: string;

  @IsString()
  @IsNotEmpty({ message: "Class code is required" })
  code!: string;

  @IsInt()
  @IsOptional()
  @Min(0)
  displayOrder?: number;
}

export class CreateClassArmDto {
  @IsString()
  @IsNotEmpty({ message: "Arm name is required" })
  name!: string;

  @IsString()
  @IsNotEmpty({ message: "Arm code is required" })
  code!: string;

  @IsInt()
  @IsOptional()
  @Min(1)
  capacity?: number;

  @IsString()
  @IsOptional()
  campusId?: string;
}

export class UpdateClassDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  code?: string;

  @IsInt()
  @IsOptional()
  @Min(0)
  displayOrder?: number;

  @IsEnum(AcademicStatus, { message: "Status must be ACTIVE, INACTIVE, or ARCHIVED" })
  @IsOptional()
  status?: AcademicStatus;
}

export class UpdateClassArmDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  code?: string;

  @IsInt()
  @IsOptional()
  @Min(1)
  capacity?: number | null;

  @IsString()
  @IsOptional()
  campusId?: string | null;

  @IsEnum(AcademicStatus, { message: "Status must be ACTIVE, INACTIVE, or ARCHIVED" })
  @IsOptional()
  status?: AcademicStatus;
}

export class CreateCampusDto {
  @IsString()
  @IsNotEmpty({ message: "Campus name is required" })
  name!: string;

  @IsString()
  @IsNotEmpty({ message: "Campus code is required" })
  code!: string;

  @IsEnum(SchoolStatus, { message: "Status must be ACTIVE, INACTIVE, or ARCHIVED" })
  @IsOptional()
  status?: SchoolStatus;
}

export class UpdateCampusDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  code?: string;

  @IsEnum(SchoolStatus, { message: "Status must be ACTIVE, INACTIVE, or ARCHIVED" })
  @IsOptional()
  status?: SchoolStatus;
}

export class AssignCampusUserDto {
  @IsString()
  @IsNotEmpty({ message: "User ID is required" })
  userId!: string;

  @IsString()
  @IsOptional()
  roleCode?: string;
}
