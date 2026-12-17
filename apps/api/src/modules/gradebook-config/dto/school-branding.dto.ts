import {
  IsOptional,
  IsString,
  IsBoolean,
  Matches,
  MaxLength,
  IsEmail,
  IsIn,
} from "class-validator";

const HEX_COLOR_REGEX = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;

export class UpdateSchoolBrandingDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  schoolName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  logoUrl?: string | null;

  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR_REGEX, {
    message: "primaryColor must be a valid hex color code (e.g. #0A192E)",
  })
  primaryColor?: string | null;

  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR_REGEX, {
    message: "secondaryColor must be a valid hex color code (e.g. #D2AD36)",
  })
  secondaryColor?: string | null;

  @IsOptional()
  @IsString()
  @Matches(HEX_COLOR_REGEX, {
    message: "accentColor must be a valid hex color code (e.g. #039771)",
  })
  accentColor?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  motto?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  address?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  city?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  state?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  country?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  postalCode?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  website?: string | null;

  @IsOptional()
  @IsString()
  @IsIn(["STANDARD", "COMPACT", "MODERN"], {
    message: "reportHeaderLayout must be STANDARD, COMPACT, or MODERN",
  })
  reportHeaderLayout?: string | null;

  @IsOptional()
  @IsBoolean()
  watermarkEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  showRank?: boolean;

  @IsOptional()
  @IsBoolean()
  showAttendance?: boolean;

  @IsOptional()
  @IsBoolean()
  showGradeScale?: boolean;
}

