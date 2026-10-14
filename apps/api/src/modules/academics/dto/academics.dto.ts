import { IsBoolean, IsDateString, IsInt, IsNotEmpty, IsOptional, IsString, Min } from "class-validator";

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

export class CreateCampusDto {
  @IsString()
  @IsNotEmpty({ message: "Campus name is required" })
  name!: string;

  @IsString()
  @IsNotEmpty({ message: "Campus code is required" })
  code!: string;
}
