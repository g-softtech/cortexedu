import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import { db } from "@schoolos/database";
import { GradebookConfigRepository } from "../repositories/gradebook-config.repository.js";
import { GradebookAuthService } from "./gradebook-auth.service.js";
import {
  CreateAssessmentComponentDto,
  UpdateAssessmentComponentDto,
  BatchAssessmentComponentsDto,
  QueryAssessmentComponentsDto,
} from "../dto/assessment-component.dto.js";

export interface ResolvedComponent {
  id: string;
  assessmentTypeId: string;
  assessmentTypeCode: string;
  assessmentTypeName: string;
  title: string;
  maxScore: number;
  weight: number;
  sequenceOrder: number;
  classArmId: string | null;
  isArmOverride: boolean;
}

@Injectable()
export class AssessmentComponentService {
  private readonly WEIGHT_TOLERANCE = 0.0101; // 0.01 ± IEEE-754 float tolerance

  constructor(
    private readonly repo: GradebookConfigRepository,
    private readonly authService: GradebookAuthService
  ) {}

  /**
   * Validates that all academic scope identifiers exist, belong to this school,
   * and form a valid hierarchy.
   */
  private async validateAcademicScope(
    tenantId: string,
    schoolId: string,
    scope: {
      academicYearId: string;
      termId: string;
      classId: string;
      classArmId?: string | null;
      subjectId: string;
    }
  ) {
    const [year, term, cls, subject] = await Promise.all([
      db.academicYear.findFirst({
        where: { id: scope.academicYearId, tenantId, schoolId },
      }),
      db.academicTerm.findFirst({
        where: { id: scope.termId, tenantId, schoolId, academicYearId: scope.academicYearId },
      }),
      db.class.findFirst({
        where: { id: scope.classId, tenantId, schoolId },
      }),
      db.subject.findFirst({
        where: { id: scope.subjectId, tenantId, schoolId },
      }),
    ]);

    if (!year) throw new BadRequestException("Academic year not found in this school.");
    if (!term) throw new BadRequestException("Academic term not found or does not belong to specified year.");
    if (!cls) throw new BadRequestException("Class grade level not found in this school.");
    if (!subject) throw new BadRequestException("Subject not found in this school.");

    if (scope.classArmId) {
      const arm = await db.classArm.findFirst({
        where: { id: scope.classArmId, tenantId, schoolId, classId: scope.classId },
      });
      if (!arm) {
        throw new BadRequestException("Class arm not found or does not belong to the specified class.");
      }
    }
  }

  // -------------------------------------------------------------
  // RESOLVE APPLICABLE COMPONENTS (Arm Override Rule)
  // -------------------------------------------------------------

  /**
   * Resolves the authoritative set of components for a given cohort.
   * If classArmId is specified, arm-specific components override class-wide
   * components of the same assessmentTypeId without double-counting.
   */
  async getApplicableComponents(
    userId: string,
    schoolId: string,
    query: QueryAssessmentComponentsDto
  ): Promise<{ components: ResolvedComponent[]; totalWeight: number; isValidWeightSum: boolean }> {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);
    await this.validateAcademicScope(tenantId, schoolId, query);

    // Fetch class-wide components (classArmId = null)
    const classWideComponents = await this.repo.getComponents({
      tenantId,
      schoolId,
      academicYearId: query.academicYearId,
      termId: query.termId,
      classId: query.classId,
      subjectId: query.subjectId,
      classArmId: null,
    });

    if (!query.classArmId) {
      // Return class-wide components directly
      const components: ResolvedComponent[] = classWideComponents.map((c) => ({
        id: c.id,
        assessmentTypeId: c.assessmentTypeId,
        assessmentTypeCode: c.assessmentType.code,
        assessmentTypeName: c.assessmentType.name,
        title: c.title,
        maxScore: Number(c.maxScore),
        weight: Number(c.weight),
        sequenceOrder: c.sequenceOrder,
        classArmId: null,
        isArmOverride: false,
      }));

      const totalWeight = Number(components.reduce((acc, c) => acc + c.weight, 0).toFixed(2));
      const isValidWeightSum = Math.abs(totalWeight - 100.0) <= this.WEIGHT_TOLERANCE;

      return { components, totalWeight, isValidWeightSum };
    }

    // Fetch arm-specific components
    const armComponents = await this.repo.getComponents({
      tenantId,
      schoolId,
      academicYearId: query.academicYearId,
      termId: query.termId,
      classId: query.classId,
      subjectId: query.subjectId,
      classArmId: query.classArmId,
    });

    const armTypeIds = new Set(armComponents.map((c) => c.assessmentTypeId));

    // Combine: arm-specific + class-wide (excluding overridden types)
    const combined: ResolvedComponent[] = [];

    // 1. Arm-specific (these take precedence)
    for (const ac of armComponents) {
      combined.push({
        id: ac.id,
        assessmentTypeId: ac.assessmentTypeId,
        assessmentTypeCode: ac.assessmentType.code,
        assessmentTypeName: ac.assessmentType.name,
        title: ac.title,
        maxScore: Number(ac.maxScore),
        weight: Number(ac.weight),
        sequenceOrder: ac.sequenceOrder,
        classArmId: ac.classArmId,
        isArmOverride: true,
      });
    }

    // 2. Class-wide non-overridden
    for (const cc of classWideComponents) {
      if (!armTypeIds.has(cc.assessmentTypeId)) {
        combined.push({
          id: cc.id,
          assessmentTypeId: cc.assessmentTypeId,
          assessmentTypeCode: cc.assessmentType.code,
          assessmentTypeName: cc.assessmentType.name,
          title: cc.title,
          maxScore: Number(cc.maxScore),
          weight: Number(cc.weight),
          sequenceOrder: cc.sequenceOrder,
          classArmId: null,
          isArmOverride: false,
        });
      }
    }

    // Sort by sequenceOrder, then title
    combined.sort((a, b) => a.sequenceOrder - b.sequenceOrder || a.title.localeCompare(b.title));

    const totalWeight = Number(combined.reduce((acc, c) => acc + c.weight, 0).toFixed(2));
    const isValidWeightSum = Math.abs(totalWeight - 100.0) <= this.WEIGHT_TOLERANCE;

    return { components: combined, totalWeight, isValidWeightSum };
  }

  // -------------------------------------------------------------
  // BATCH CONCURRENT-SAFE COMPONENT SAVE
  // -------------------------------------------------------------

  /**
   * Concurrency-safe batch configuration of assessment components.
   * Acquires a row lock on the class row to prevent concurrent configuration race conditions,
   * enforces 100% ±0.01 aggregate weight sum, and verifies configuration locking rules.
   */
  async batchSaveComponents(
    userId: string,
    schoolId: string,
    dto: BatchAssessmentComponentsDto
  ) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);
    await this.validateAcademicScope(tenantId, schoolId, dto);

    const targetArmId = dto.classArmId ? dto.classArmId : null;

    return this.repo.executeInTransaction(async (tx) => {
      // 1. Acquire row lock on parent Class to prevent concurrent writes from bypassing weight sum validation
      await tx.$executeRawUnsafe(
        `SELECT id FROM classes WHERE id = $1 FOR UPDATE`,
        dto.classId
      );

      // 2. Check Active Submissions Locking
      const activeSubmissions = await tx.gradebookSubmission.count({
        where: {
          tenantId,
          schoolId,
          academicYearId: dto.academicYearId,
          termId: dto.termId,
          classId: dto.classId,
          subjectId: dto.subjectId,
          status: { in: ["SUBMITTED", "APPROVED", "PUBLISHED"] },
          ...(targetArmId ? { classArmId: targetArmId } : {}),
        },
      });

      if (activeSubmissions > 0) {
        throw new ConflictException({
          code: "CONFIGURATION_LOCKED_ACTIVE_SUBMISSIONS",
          message: `Cannot modify assessment components: There are ${activeSubmissions} active gradebook submissions in SUBMITTED, APPROVED, or PUBLISHED status for this cohort.`,
        });
      }

      // 3. Check Active Scores Locking: If scores exist for components being removed or altered in weight/maxScore
      const existingComponents = await tx.assessmentComponent.findMany({
        where: {
          tenantId,
          schoolId,
          academicYearId: dto.academicYearId,
          termId: dto.termId,
          classId: dto.classId,
          subjectId: dto.subjectId,
          classArmId: targetArmId,
        },
        include: {
          scores: { select: { id: true }, take: 1 },
        },
      });

      const incomingTypeIds = new Set(dto.components.map((c) => c.assessmentTypeId));

      for (const ec of existingComponents) {
        if (ec.scores.length > 0) {
          // Has existing scores
          const incoming = dto.components.find((c) => c.assessmentTypeId === ec.assessmentTypeId);
          if (!incoming) {
            throw new ConflictException({
              code: "CONFIGURATION_LOCKED_ACTIVE_SCORES",
              message: `Cannot delete assessment component '${ec.title}': It has recorded student scores.`,
            });
          }
          if (
            Math.abs(Number(ec.weight) - incoming.weight) > 0.001 ||
            Math.abs(Number(ec.maxScore) - incoming.maxScore) > 0.001
          ) {
            throw new ConflictException({
              code: "CONFIGURATION_LOCKED_ACTIVE_SCORES",
              message: `Cannot modify weight or maxScore of component '${ec.title}': It has recorded student scores that depend on these values.`,
            });
          }
        }
      }

      // 4. Validate Duplicate Assessment Types in the batch
      const seenTypes = new Set<string>();
      for (const c of dto.components) {
        if (seenTypes.has(c.assessmentTypeId)) {
          throw new BadRequestException({
            code: "DUPLICATE_ASSESSMENT_TYPE_IN_BATCH",
            message: `Duplicate assessment type ID '${c.assessmentTypeId}' specified in batch configuration.`,
          });
        }
        seenTypes.add(c.assessmentTypeId);

        // Verify Assessment Type exists
        const at = await tx.assessmentType.findFirst({
          where: { id: c.assessmentTypeId, tenantId, schoolId, isActive: true },
        });
        if (!at) {
          throw new BadRequestException(`Assessment type '${c.assessmentTypeId}' not found or inactive.`);
        }
      }

      // 5. Enforce 100% ±0.01 Weight Sum Rule
      if (!targetArmId) {
        // Class-wide: Sum of provided components must equal 100% ±0.01
        const total = dto.components.reduce((sum, c) => sum + c.weight, 0);
        if (Math.abs(total - 100.0) > this.WEIGHT_TOLERANCE) {
          throw new ConflictException({
            code: "INVALID_COMPONENT_WEIGHT_SUM",
            message: `Assessment components weight total must equal 100% (within ±0.01 tolerance). Received ${total.toFixed(2)}%.`,
          });
        }
      } else {
        // Arm-specific: Resolve against non-overridden class-wide components
        const classWide = await tx.assessmentComponent.findMany({
          where: {
            tenantId,
            schoolId,
            academicYearId: dto.academicYearId,
            termId: dto.termId,
            classId: dto.classId,
            subjectId: dto.subjectId,
            classArmId: null,
          },
        });

        let armTotal = dto.components.reduce((sum, c) => sum + c.weight, 0);
        for (const cw of classWide) {
          if (!incomingTypeIds.has(cw.assessmentTypeId)) {
            armTotal += Number(cw.weight);
          }
        }

        if (Math.abs(armTotal - 100.0) > this.WEIGHT_TOLERANCE) {
          throw new ConflictException({
            code: "INVALID_COMPONENT_WEIGHT_SUM",
            message: `Arm-specific components combined with non-overridden class components must total 100% (within ±0.01 tolerance). Received ${armTotal.toFixed(2)}%.`,
          });
        }
      }

      // 6. Delete components in this scope that are not in incoming batch (and don't have scores)
      const incomingIds = dto.components.filter((c) => c.id).map((c) => c.id!);
      await tx.assessmentComponent.deleteMany({
        where: {
          tenantId,
          schoolId,
          academicYearId: dto.academicYearId,
          termId: dto.termId,
          classId: dto.classId,
          subjectId: dto.subjectId,
          classArmId: targetArmId,
          id: { notIn: incomingIds },
        },
      });

      // 7. Upsert incoming components
      for (let i = 0; i < dto.components.length; i++) {
        const item = dto.components[i];
        const title = (item.title || item.name || `Component ${i + 1}`).trim();
        const seq = item.sequenceOrder ?? i + 1;

        if (item.id) {
          await tx.assessmentComponent.update({
            where: { id: item.id },
            data: {
              title,
              maxScore: item.maxScore,
              weight: item.weight,
              sequenceOrder: seq,
            },
          });
        } else {
          await tx.assessmentComponent.create({
            data: {
              tenantId,
              schoolId,
              academicYearId: dto.academicYearId,
              termId: dto.termId,
              classId: dto.classId,
              classArmId: targetArmId,
              subjectId: dto.subjectId,
              assessmentTypeId: item.assessmentTypeId,
              title,
              maxScore: item.maxScore,
              weight: item.weight,
              sequenceOrder: seq,
            },
          });
        }
      }

      // 8. Return saved components
      return tx.assessmentComponent.findMany({
        where: {
          tenantId,
          schoolId,
          academicYearId: dto.academicYearId,
          termId: dto.termId,
          classId: dto.classId,
          subjectId: dto.subjectId,
          classArmId: targetArmId,
        },
        include: { assessmentType: true },
        orderBy: [{ sequenceOrder: "asc" }, { createdAt: "asc" }],
      });
    });
  }

  // -------------------------------------------------------------
  // SINGLE COMPONENT CRUD OPERATIONS
  // -------------------------------------------------------------

  async createComponent(
    userId: string,
    schoolId: string,
    dto: CreateAssessmentComponentDto
  ) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);
    await this.validateAcademicScope(tenantId, schoolId, dto);

    const targetArmId = dto.classArmId ? dto.classArmId : null;

    // Verify assessment type exists
    const at = await db.assessmentType.findFirst({
      where: { id: dto.assessmentTypeId, tenantId, schoolId, isActive: true },
    });
    if (!at) {
      throw new BadRequestException("Assessment type not found or inactive.");
    }

    // Check duplicate component of same type in same scope
    const existing = await db.assessmentComponent.findFirst({
      where: {
        tenantId,
        schoolId,
        academicYearId: dto.academicYearId,
        termId: dto.termId,
        classId: dto.classId,
        classArmId: targetArmId,
        subjectId: dto.subjectId,
        assessmentTypeId: dto.assessmentTypeId,
      },
    });

    if (existing) {
      throw new ConflictException({
        code: "DUPLICATE_ASSESSMENT_COMPONENT_SCOPE",
        message: `An assessment component for type '${at.name}' already exists in this scope.`,
      });
    }

    const title = (dto.title || dto.name || at.name).trim();

    return db.assessmentComponent.create({
      data: {
        tenantId,
        schoolId,
        academicYearId: dto.academicYearId,
        termId: dto.termId,
        classId: dto.classId,
        classArmId: targetArmId,
        subjectId: dto.subjectId,
        assessmentTypeId: dto.assessmentTypeId,
        title,
        maxScore: dto.maxScore,
        weight: dto.weight,
        sequenceOrder: dto.sequenceOrder ?? 0,
      },
      include: { assessmentType: true, class: true, arm: true, subject: true },
    });
  }

  async updateComponent(
    userId: string,
    schoolId: string,
    id: string,
    dto: UpdateAssessmentComponentDto
  ) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);

    const component = await this.repo.getComponentById(tenantId, schoolId, id);
    if (!component) {
      throw new NotFoundException(`Assessment component with ID '${id}' not found`);
    }

    // Check locking if weight or maxScore is modified
    if (dto.weight !== undefined || dto.maxScore !== undefined) {
      const scoreCount = await this.repo.countComponentScores(tenantId, schoolId, id);
      if (scoreCount > 0) {
        throw new ConflictException({
          code: "CONFIGURATION_LOCKED_ACTIVE_SCORES",
          message: `Cannot modify weight or maxScore of component '${component.title}': It has ${scoreCount} recorded student scores.`,
        });
      }
    }

    const title = dto.title || dto.name;

    return db.assessmentComponent.update({
      where: { id },
      data: {
        ...(title ? { title: title.trim() } : {}),
        ...(dto.maxScore !== undefined ? { maxScore: dto.maxScore } : {}),
        ...(dto.weight !== undefined ? { weight: dto.weight } : {}),
        ...(dto.sequenceOrder !== undefined ? { sequenceOrder: dto.sequenceOrder } : {}),
      },
      include: { assessmentType: true, class: true, arm: true, subject: true },
    });
  }

  async deleteComponent(userId: string, schoolId: string, id: string) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);

    const component = await this.repo.getComponentById(tenantId, schoolId, id);
    if (!component) {
      throw new NotFoundException(`Assessment component with ID '${id}' not found`);
    }

    const scoreCount = await this.repo.countComponentScores(tenantId, schoolId, id);
    if (scoreCount > 0) {
      throw new ConflictException({
        code: "CONFIGURATION_LOCKED_ACTIVE_SCORES",
        message: `Cannot delete assessment component '${component.title}': It has ${scoreCount} recorded student scores.`,
      });
    }

    await db.assessmentComponent.delete({ where: { id } });
    return { success: true, message: `Assessment component '${component.title}' deleted successfully.` };
  }
}
