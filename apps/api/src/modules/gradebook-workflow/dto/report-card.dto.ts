import { IsNotEmpty, IsOptional, IsUUID } from "class-validator";

export class GetStudentReportCardDto {
  @IsNotEmpty({ message: "schoolId is required." })
  @IsUUID()
  schoolId!: string;

  @IsNotEmpty({ message: "academicYearId is required." })
  @IsUUID()
  academicYearId!: string;

  @IsNotEmpty({ message: "termId is required." })
  @IsUUID()
  termId!: string;
}

export class GetCohortReportCardsDto {
  @IsNotEmpty({ message: "schoolId is required." })
  @IsUUID()
  schoolId!: string;

  @IsNotEmpty({ message: "academicYearId is required." })
  @IsUUID()
  academicYearId!: string;

  @IsNotEmpty({ message: "termId is required." })
  @IsUUID()
  termId!: string;

  @IsNotEmpty({ message: "classId is required." })
  @IsUUID()
  classId!: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;
}

export class RepublishReportCardDto {
  @IsNotEmpty({ message: "schoolId is required." })
  @IsUUID()
  schoolId!: string;

  @IsNotEmpty({ message: "academicYearId is required." })
  @IsUUID()
  academicYearId!: string;

  @IsNotEmpty({ message: "termId is required." })
  @IsUUID()
  termId!: string;

  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsUUID()
  classId?: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;

  @IsNotEmpty({ message: "reason is required." })
  reason!: string;
}

