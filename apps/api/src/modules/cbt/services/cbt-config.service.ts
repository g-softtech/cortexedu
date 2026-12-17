import {
  Injectable,
  ForbiddenException,
  BadRequestException,
  Logger,
} from "@nestjs/common";
import { CBTPublishingPolicy } from "@schoolos/database";
import { CBTRepository } from "../repositories/cbt.repository.js";
import { CBTExamService } from "./cbt-exam.service.js";
import { UpdateCBTPolicyDto, CBTPolicyResponseDto } from "../dto/cbt-policy.dto.js";

@Injectable()
export class CBTConfigService {
  private readonly logger = new Logger(CBTConfigService.name);

  constructor(
    private readonly repo: CBTRepository,
    private readonly examService: CBTExamService
  ) {}

  /**
   * Resolve active CBT publishing policy for the specified school.
   * Accessible to all authorized school staff (Super Admins, Tenant Admins, School Admins, Teachers).
   * Resolves dynamically to DIRECT_PUBLISH if no row exists (does NOT insert a row).
   */
  async getSchoolPolicy(userId: string, schoolId: string): Promise<CBTPolicyResponseDto> {
    const auth = await this.examService.authorizeUser(userId, schoolId);

    const config = await this.repo.findSchoolConfig(auth.tenantId, schoolId);
    if (!config) {
      return {
        schoolId,
        tenantId: auth.tenantId,
        publishingPolicy: CBTPublishingPolicy.DIRECT_PUBLISH,
        policy: CBTPublishingPolicy.DIRECT_PUBLISH,
        requireInvigilatorVerification: false,
        isDefault: true,
        updatedAt: null,
        updatedByUserId: null,
      };
    }

    return {
      schoolId,
      tenantId: auth.tenantId,
      publishingPolicy: config.publishingPolicy,
      policy: config.publishingPolicy,
      requireInvigilatorVerification: config.requireInvigilatorVerification,
      isDefault: false,
      updatedAt: config.updatedAt,
      updatedByUserId: config.updatedByUserId,
    };
  }

  /**
   * Update school CBT publishing policy.
   * Gated strictly to SUPER_ADMIN, TENANT_ADMIN, and SCHOOL_ADMIN with actual authority over the school.
   * Non-admins receive 403 Forbidden (ADMINISTRATIVE_AUTHORITY_REQUIRED).
   * Emits CBTAuditLog inside an atomic database transaction.
   * Avoids duplicate audit log if policy is unchanged.
   */
  async updateSchoolPolicy(
    userId: string,
    schoolId: string,
    dto: UpdateCBTPolicyDto
  ): Promise<CBTPolicyResponseDto> {
    const auth = await this.examService.authorizeUser(userId, schoolId);

    if (!auth.isAdmin) {
      throw new ForbiddenException({
        code: "ADMINISTRATIVE_AUTHORITY_REQUIRED",
        message:
          "Administrative authority (SUPER_ADMIN, TENANT_ADMIN, or SCHOOL_ADMIN) is required to configure school CBT publishing policy.",
      });
    }

    const currentConfig = await this.repo.findSchoolConfig(auth.tenantId, schoolId);
    const currentPolicy = currentConfig?.publishingPolicy ?? CBTPublishingPolicy.DIRECT_PUBLISH;
    const currentVerification = currentConfig?.requireInvigilatorVerification ?? false;

    const targetPolicy = dto.policy || dto.publishingPolicy || currentPolicy;
    if (
      targetPolicy !== CBTPublishingPolicy.DIRECT_PUBLISH &&
      targetPolicy !== CBTPublishingPolicy.REQUIRE_APPROVAL
    ) {
      throw new BadRequestException({
        code: "INVALID_PUBLISHING_POLICY",
        message: "Invalid publishing policy. Must be DIRECT_PUBLISH or REQUIRE_APPROVAL.",
      });
    }

    const targetVerification =
      typeof dto.requireInvigilatorVerification === "boolean"
        ? dto.requireInvigilatorVerification
        : currentVerification;

    // Avoid duplicate change events if already explicitly configured to the same settings
    if (
      currentConfig !== null &&
      currentPolicy === targetPolicy &&
      currentVerification === targetVerification
    ) {
      this.logger.log(
        `[CBT POLICY] Policy unchanged for school ${schoolId} (${targetPolicy}, verification=${targetVerification}); skipping redundant audit event.`
      );
      return {
        schoolId,
        tenantId: auth.tenantId,
        publishingPolicy: currentConfig.publishingPolicy,
        policy: currentConfig.publishingPolicy,
        requireInvigilatorVerification: currentConfig.requireInvigilatorVerification,
        isDefault: false,
        updatedAt: currentConfig.updatedAt,
        updatedByUserId: currentConfig.updatedByUserId,
        message: "Publishing policy is unchanged.",
      };
    }

    const actorRole = auth.role || "SCHOOL_ADMIN";

    const { config: updatedConfig } = await this.repo.upsertSchoolPolicyWithAudit({
      tenantId: auth.tenantId,
      schoolId,
      policy: targetPolicy,
      requireInvigilatorVerification: targetVerification,
      actorUserId: userId,
      actorRole,
      previousPolicy: currentPolicy,
      previousRequireInvigilatorVerification: currentVerification,
    });

    this.logger.log(
      `[CBT POLICY] School ${schoolId} policy updated: ${currentPolicy}->${targetPolicy}, verification=${currentVerification}->${targetVerification} by user ${userId} (${actorRole})`
    );

    return {
      schoolId,
      tenantId: auth.tenantId,
      publishingPolicy: updatedConfig.publishingPolicy,
      policy: updatedConfig.publishingPolicy,
      requireInvigilatorVerification: updatedConfig.requireInvigilatorVerification,
      isDefault: false,
      updatedAt: updatedConfig.updatedAt,
      updatedByUserId: updatedConfig.updatedByUserId,
    };
  }
}
