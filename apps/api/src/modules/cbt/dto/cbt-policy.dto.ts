import { IsBoolean, IsEnum, IsOptional } from "class-validator";
import { CBTPublishingPolicy } from "@schoolos/database";

export class UpdateCBTPolicyDto {
  @IsOptional()
  @IsEnum(CBTPublishingPolicy, {
    message: "Invalid publishing policy. Must be DIRECT_PUBLISH or REQUIRE_APPROVAL.",
  })
  policy?: CBTPublishingPolicy;

  @IsOptional()
  @IsEnum(CBTPublishingPolicy, {
    message: "Invalid publishing policy. Must be DIRECT_PUBLISH or REQUIRE_APPROVAL.",
  })
  publishingPolicy?: CBTPublishingPolicy;

  @IsOptional()
  @IsBoolean()
  requireInvigilatorVerification?: boolean;
}

export interface CBTPolicyResponseDto {
  schoolId: string;
  tenantId: string;
  publishingPolicy: CBTPublishingPolicy;
  policy: CBTPublishingPolicy;
  requireInvigilatorVerification: boolean;
  isDefault: boolean;
  updatedAt: Date | string | null;
  updatedByUserId: string | null;
  message?: string;
}
