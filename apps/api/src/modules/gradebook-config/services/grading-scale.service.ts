import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import { db } from "@schoolos/database";
import { GradebookConfigRepository } from "../repositories/gradebook-config.repository.js";
import { GradingScaleValidationService } from "./grading-scale-validation.service.js";
import { GradebookAuthService } from "./gradebook-auth.service.js";
import {
  CreateGradingScaleDto,
  UpdateGradingScaleDto,
  BindAcademicGradingConfigDto,
} from "../dto/grading-scale.dto.js";

@Injectable()
export class GradingScaleService {
  constructor(
    private readonly repo: GradebookConfigRepository,
    private readonly validationService: GradingScaleValidationService,
    private readonly authService: GradebookAuthService
  ) {}

  // -------------------------------------------------------------
  // GRADING SCALES
  // -------------------------------------------------------------

  async getGradingScales(userId: string, schoolId: string) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);
    return this.repo.getGradingScales(tenantId, schoolId);
  }

  async getGradingScaleById(userId: string, schoolId: string, id: string) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);
    const scale = await this.repo.getGradingScaleById(tenantId, schoolId, id);
    if (!scale) {
      throw new NotFoundException(`Grading scale with ID '${id}' not found`);
    }
    return scale;
  }

  async createGradingScale(userId: string, schoolId: string, dto: CreateGradingScaleDto) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);

    const code = dto.code.trim().toUpperCase();
    const existing = await this.repo.getGradingScaleByCode(tenantId, schoolId, code);
    if (existing) {
      throw new ConflictException({
        code: "GRADING_SCALE_CODE_EXISTS",
        message: `A grading scale with code '${code}' already exists in this school.`,
      });
    }

    // Validate boundaries partition [0, 100] deterministically
    const validatedBoundaries = this.validationService.validateBoundaries(dto.boundaries);

    return this.repo.createGradingScaleWithBoundaries(
      tenantId,
      schoolId,
      {
        name: dto.name.trim(),
        code,
        description: dto.description?.trim(),
        isDefault: dto.isDefault,
      },
      validatedBoundaries
    );
  }

  async updateGradingScale(
    userId: string,
    schoolId: string,
    id: string,
    dto: UpdateGradingScaleDto
  ) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);

    const scale = await this.repo.getGradingScaleById(tenantId, schoolId, id);
    if (!scale) {
      throw new NotFoundException(`Grading scale with ID '${id}' not found`);
    }

    let validatedBoundaries: any = undefined;

    if (dto.boundaries !== undefined) {
      // Check active configuration locking
      const { resultsCount } = await this.repo.countScaleReferences(tenantId, schoolId, id);
      if (resultsCount > 0) {
        throw new ConflictException({
          code: "CONFIGURATION_LOCKED_ACTIVE_RESULTS",
          message: `Grading scale boundaries cannot be modified because ${resultsCount} active subject results reference this scale. Modifications would alter existing academic results.`,
        });
      }

      validatedBoundaries = this.validationService.validateBoundaries(dto.boundaries);
    }

    return this.repo.updateGradingScaleWithBoundaries(
      tenantId,
      schoolId,
      id,
      {
        name: dto.name?.trim(),
        description: dto.description?.trim(),
        isDefault: dto.isDefault,
      },
      validatedBoundaries
    );
  }

  async deleteGradingScale(userId: string, schoolId: string, id: string) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);

    const scale = await this.repo.getGradingScaleById(tenantId, schoolId, id);
    if (!scale) {
      throw new NotFoundException(`Grading scale with ID '${id}' not found`);
    }

    const { configsCount, resultsCount } = await this.repo.countScaleReferences(tenantId, schoolId, id);
    if (resultsCount > 0) {
      throw new ConflictException({
        code: "CONFIGURATION_LOCKED_ACTIVE_RESULTS",
        message: `Cannot delete grading scale '${scale.name}': referenced by ${resultsCount} existing subject results.`,
      });
    }

    if (configsCount > 0) {
      throw new ConflictException({
        code: "CONFIGURATION_LOCKED_ACTIVE_CONFIGS",
        message: `Cannot delete grading scale '${scale.name}': currently bound to ${configsCount} academic term grading configurations.`,
      });
    }

    await this.repo.deleteGradingScale(tenantId, schoolId, id);
    return { success: true, message: `Grading scale '${scale.name}' deleted successfully.` };
  }

  // -------------------------------------------------------------
  // ACADEMIC GRADING CONFIGURATIONS
  // -------------------------------------------------------------

  async getAcademicGradingConfigs(
    userId: string,
    schoolId: string,
    filter?: { academicYearId?: string; termId?: string }
  ) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);
    return this.repo.getAcademicGradingConfigs(tenantId, schoolId, filter);
  }

  async bindAcademicGradingConfig(
    userId: string,
    schoolId: string,
    dto: BindAcademicGradingConfigDto
  ) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);

    // Validate Academic Year belongs to this school
    const year = await db.academicYear.findFirst({
      where: { id: dto.academicYearId, tenantId, schoolId },
    });
    if (!year) {
      throw new BadRequestException("Academic year not found in this school.");
    }

    // Validate Academic Term belongs to this year
    const term = await db.academicTerm.findFirst({
      where: { id: dto.termId, tenantId, schoolId, academicYearId: dto.academicYearId },
    });
    if (!term) {
      throw new BadRequestException("Academic term not found or does not belong to the specified academic year.");
    }

    // Validate Grading Scale exists in this school
    const scale = await this.repo.getGradingScaleById(tenantId, schoolId, dto.gradingScaleId);
    if (!scale) {
      throw new BadRequestException("Grading scale not found in this school.");
    }

    return this.repo.bindAcademicGradingConfig(
      tenantId,
      schoolId,
      dto.academicYearId,
      dto.termId,
      dto.gradingScaleId
    );
  }
}
