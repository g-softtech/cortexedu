import {
  Injectable,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { GradebookConfigRepository } from "../repositories/gradebook-config.repository.js";
import { GradebookAuthService } from "./gradebook-auth.service.js";
import {
  CreateAssessmentTypeDto,
  UpdateAssessmentTypeDto,
} from "../dto/assessment-type.dto.js";

@Injectable()
export class AssessmentTypeService {
  constructor(
    private readonly repo: GradebookConfigRepository,
    private readonly authService: GradebookAuthService
  ) {}

  async getAssessmentTypes(userId: string, schoolId: string) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);
    return this.repo.getAssessmentTypes(tenantId, schoolId);
  }

  async getAssessmentTypeById(userId: string, schoolId: string, id: string) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);
    const type = await this.repo.getAssessmentTypeById(tenantId, schoolId, id);
    if (!type) {
      throw new NotFoundException(`Assessment type with ID '${id}' not found`);
    }
    return type;
  }

  async createAssessmentType(
    userId: string,
    schoolId: string,
    dto: CreateAssessmentTypeDto
  ) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);

    const code = dto.code.trim().toUpperCase();
    const existing = await this.repo.getAssessmentTypeByCode(tenantId, schoolId, code);
    if (existing) {
      throw new ConflictException({
        code: "ASSESSMENT_TYPE_CODE_EXISTS",
        message: `An assessment type with code '${code}' already exists in this school.`,
      });
    }

    return this.repo.createAssessmentType(tenantId, schoolId, dto);
  }

  async updateAssessmentType(
    userId: string,
    schoolId: string,
    id: string,
    dto: UpdateAssessmentTypeDto
  ) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);

    const type = await this.repo.getAssessmentTypeById(tenantId, schoolId, id);
    if (!type) {
      throw new NotFoundException(`Assessment type with ID '${id}' not found`);
    }

    return this.repo.updateAssessmentType(tenantId, schoolId, id, dto);
  }

  async deleteAssessmentType(userId: string, schoolId: string, id: string) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);

    const type = await this.repo.getAssessmentTypeById(tenantId, schoolId, id);
    if (!type) {
      throw new NotFoundException(`Assessment type with ID '${id}' not found`);
    }

    const refCount = await this.repo.countAssessmentTypeReferences(tenantId, schoolId, id);
    if (refCount > 0) {
      throw new ConflictException({
        code: "CONFIGURATION_LOCKED_ACTIVE_REFERENCES",
        message: `Cannot delete assessment type '${type.name}': referenced by ${refCount} existing assessment components.`,
      });
    }

    await this.repo.deleteAssessmentType(tenantId, schoolId, id);
    return { success: true, message: `Assessment type '${type.name}' deleted successfully.` };
  }

  async seedDefaultAssessmentTypes(userId: string, schoolId: string) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);

    const defaults = [
      {
        name: "Continuous Assessment",
        code: "CA",
        category: "CONTINUOUS_ASSESSMENT",
        description: "Standard continuous assessment (tests, quizzes, assignments)",
      },
      {
        name: "Paper Examination",
        code: "EXAM",
        category: "PAPER_EXAMINATION",
        description: "End of term paper examination",
      },
    ];

    const results = [];
    for (const item of defaults) {
      const existing = await this.repo.getAssessmentTypeByCode(tenantId, schoolId, item.code);
      if (!existing) {
        const created = await this.repo.createAssessmentType(tenantId, schoolId, item);
        results.push(created);
      } else {
        results.push(existing);
      }
    }
    return results;
  }
}
