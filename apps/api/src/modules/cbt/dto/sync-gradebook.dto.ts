import {
  IsString,
  IsUUID,
  IsOptional,
  IsBoolean,
} from "class-validator";

export class SyncGradebookDto {
  @IsOptional()
  @IsUUID()
  schoolId?: string;

  @IsOptional()
  @IsBoolean()
  overwriteManualOverrides?: boolean;

  @IsOptional()
  @IsString()
  overrideReason?: string;

  @IsOptional()
  @IsUUID()
  classArmId?: string;
}

