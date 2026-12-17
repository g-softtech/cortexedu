import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import { db, Prisma } from "@schoolos/database";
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
  category?: string | null;
  categoryDisplayName?: string;
  deliveryMethod?: 'CBT' | 'MANUAL';
  deliveryMode?: 'CBT' | 'MANUAL';
  title: string;
  maxScore: number;
  weight: number;
  sequenceOrder: number;
  classArmId: string | null;
  isArmOverride: boolean;
}

@Injectable()
export class AssessmentComponentService {
  // Canonical decimal tolerance: exactly 100.00% ± 0.01%
  private readonly TARGET_WEIGHT = new Prisma.Decimal("100.00");
  private readonly MAX_WEIGHT_DIFF = new Prisma.Decimal("0.01");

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
    if (cls.status !== "ACTIVE") {
      throw new BadRequestException(`Class '${cls.name}' is ${cls.status} and cannot be used for new assessment components.`);
    }
    if (!subject) throw new BadRequestException("Subject not found in this school.");

    if (scope.classArmId) {
      const arm = await db.classArm.findFirst({
        where: { id: scope.classArmId, tenantId, schoolId, classId: scope.classId },
      });
      if (!arm) {
        throw new BadRequestException("Class arm not found or does not belong to the specified class.");
      }
      if (arm.status !== "ACTIVE") {
        throw new BadRequestException(`Class arm '${arm.name}' is ${arm.status} and cannot be used for new assessment components.`);
      }
    }
  }

  /**
   * Helper to validate cohort weight sum within a transaction after an edit.
   */
  private async validateCohortWeightSumTx(
    tx: any,
    tenantId: string,
    schoolId: string,
    scope: {
      academicYearId: string;
      termId: string;
      classId: string;
      classArmId: string | null;
      subjectId: string;
    }
  ) {
    if (!scope.classArmId) {
      const components = await tx.assessmentComponent.findMany({
        where: {
          tenantId,
          schoolId,
          academicYearId: scope.academicYearId,
          termId: scope.termId,
          classId: scope.classId,
          subjectId: scope.subjectId,
          classArmId: null,
        },
      });
      const totalDecimal = components.reduce(
        (acc: any, c: any) => acc.plus(new Prisma.Decimal(c.weight.toString())),
        new Prisma.Decimal(0)
      );
      const diff = totalDecimal.minus(this.TARGET_WEIGHT).abs();
      if (diff.greaterThan(this.MAX_WEIGHT_DIFF)) {
        throw new ConflictException({
          code: "INVALID_COMPONENT_WEIGHT_SUM",
          message: `Assessment components weight total must equal 100% (within ±0.01 tolerance). Received ${totalDecimal.toFixed(2)}%.`,
        });
      }
    } else {
      // Arm-specific: combine with non-overridden class components
      const [armComps, classComps] = await Promise.all([
        tx.assessmentComponent.findMany({
          where: {
            tenantId,
            schoolId,
            academicYearId: scope.academicYearId,
            termId: scope.termId,
            classId: scope.classId,
            subjectId: scope.subjectId,
            classArmId: scope.classArmId,
          },
        }),
        tx.assessmentComponent.findMany({
          where: {
            tenantId,
            schoolId,
            academicYearId: scope.academicYearId,
            termId: scope.termId,
            classId: scope.classId,
            subjectId: scope.subjectId,
            classArmId: null,
          },
        }),
      ]);

      const armTypeIds = new Set(armComps.map((a: any) => a.assessmentTypeId));
      let totalDecimal = armComps.reduce(
        (acc: any, c: any) => acc.plus(new Prisma.Decimal(c.weight.toString())),
        new Prisma.Decimal(0)
      );
      for (const cw of classComps) {
        if (!armTypeIds.has(cw.assessmentTypeId)) {
          totalDecimal = totalDecimal.plus(new Prisma.Decimal(cw.weight.toString()));
        }
      }
      const diff = totalDecimal.minus(this.TARGET_WEIGHT).abs();
      if (diff.greaterThan(this.MAX_WEIGHT_DIFF)) {
        throw new ConflictException({
          code: "INVALID_COMPONENT_WEIGHT_SUM",
          message: `Arm-specific components combined with non-overridden class components must total 100% (within ±0.01 tolerance). Received ${totalDecimal.toFixed(2)}%.`,
        });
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
    const { tenantId } = await this.authService.authorizeReadAccess(userId, schoolId);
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

    const resolveDelivery = (c: any): 'CBT' | 'MANUAL' => (c.cbtExam ? 'CBT' : 'MANUAL');
    const resolveCatName = (cat?: string | null): string => {
      if (!cat) return 'Unclassified';
      if (cat === 'CONTINUOUS_ASSESSMENT' || cat === 'CA') return 'Continuous Assessment';
      if (cat === 'PAPER_EXAMINATION' || cat === 'EXAM') return 'Paper Examination';
      return cat;
    };

    if (!query.classArmId) {
      // Return class-wide components directly
      const components: ResolvedComponent[] = classWideComponents.map((c: any) => ({
        id: c.id,
        assessmentTypeId: c.assessmentTypeId,
        assessmentTypeCode: c.assessmentType.code,
        assessmentTypeName: c.assessmentType.name,
        category: c.assessmentType.category || null,
        categoryDisplayName: resolveCatName(c.assessmentType.category),
        deliveryMethod: resolveDelivery(c),
        deliveryMode: resolveDelivery(c),
        title: c.title,
        maxScore: Number(c.maxScore),
        weight: Number(c.weight),
        sequenceOrder: c.sequenceOrder,
        classArmId: null,
        isArmOverride: false,
      }));

      const totalWeightDecimal = classWideComponents.reduce(
        (sum, c) => sum.plus(new Prisma.Decimal(c.weight.toString())),
        new Prisma.Decimal(0)
      );
      const diff = totalWeightDecimal.minus(this.TARGET_WEIGHT).abs();
      const isValidWeightSum = diff.lte(this.MAX_WEIGHT_DIFF);

      return {
        components,
        totalWeight: Number(totalWeightDecimal.toFixed(2)),
        isValidWeightSum,
      };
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
    for (const ac of armComponents as any[]) {
      combined.push({
        id: ac.id,
        assessmentTypeId: ac.assessmentTypeId,
        assessmentTypeCode: ac.assessmentType.code,
        assessmentTypeName: ac.assessmentType.name,
        category: ac.assessmentType.category || null,
        categoryDisplayName: resolveCatName(ac.assessmentType.category),
        deliveryMethod: resolveDelivery(ac),
        deliveryMode: resolveDelivery(ac),
        title: ac.title,
        maxScore: Number(ac.maxScore),
        weight: Number(ac.weight),
        sequenceOrder: ac.sequenceOrder,
        classArmId: ac.classArmId,
        isArmOverride: true,
      });
    }

    // 2. Class-wide non-overridden
    for (const cc of classWideComponents as any[]) {
      if (!armTypeIds.has(cc.assessmentTypeId)) {
        combined.push({
          id: cc.id,
          assessmentTypeId: cc.assessmentTypeId,
          assessmentTypeCode: cc.assessmentType.code,
          assessmentTypeName: cc.assessmentType.name,
          category: cc.assessmentType.category || null,
          categoryDisplayName: resolveCatName(cc.assessmentType.category),
          deliveryMethod: resolveDelivery(cc),
          deliveryMode: resolveDelivery(cc),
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

    const totalWeightDecimal = combined.reduce(
      (sum, c) => sum.plus(new Prisma.Decimal(c.weight.toFixed(2))),
      new Prisma.Decimal(0)
    );
    const diff = totalWeightDecimal.minus(this.TARGET_WEIGHT).abs();
    const isValidWeightSum = diff.lte(this.MAX_WEIGHT_DIFF);

    return {
      components: combined,
      totalWeight: Number(totalWeightDecimal.toFixed(2)),
      isValidWeightSum,
    };
  }

  // -------------------------------------------------------------
  // BATCH CONCURRENT-SAFE COMPONENT SAVE
  // -------------------------------------------------------------

  /**
   * Concurrency-safe batch configuration of assessment components.
   * Acquires a row lock on the parent class row to prevent concurrent configuration race conditions,
   * enforces 100% ±0.01 aggregate weight sum using exact Decimal arithmetic, and verifies active locking rules.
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

      // 2. Check Active Submissions Locking: ANY existing gradebook submission referencing this cohort locks configuration
      const activeSubmissions = await tx.gradebookSubmission.count({
        where: {
          tenantId,
          schoolId,
          academicYearId: dto.academicYearId,
          termId: dto.termId,
          classId: dto.classId,
          subjectId: dto.subjectId,
          status: { in: ["DRAFT", "SUBMITTED", "APPROVED", "PUBLISHED"] },
          ...(targetArmId ? { classArmId: targetArmId } : {}),
        },
      });

      if (activeSubmissions > 0) {
        throw new ConflictException({
          code: "CONFIGURATION_LOCKED_ACTIVE_SUBMISSIONS",
          message: `Cannot modify assessment components: There are active gradebook submissions referencing this cohort (status: DRAFT, SUBMITTED, APPROVED, or PUBLISHED).`,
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
          const ecWeight = new Prisma.Decimal(ec.weight.toString());
          const inWeight = new Prisma.Decimal(incoming.weight.toFixed(2));
          const ecMax = new Prisma.Decimal(ec.maxScore.toString());
          const inMax = new Prisma.Decimal(incoming.maxScore.toFixed(2));

          if (!ecWeight.equals(inWeight) || !ecMax.equals(inMax)) {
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

      // 5. Enforce 100% ±0.01 Weight Sum Rule using exact Decimal arithmetic
      if (!targetArmId) {
        // Class-wide: Sum of provided components must equal 100% ±0.01
        let totalDecimal = new Prisma.Decimal(0);
        for (const c of dto.components) {
          totalDecimal = totalDecimal.plus(new Prisma.Decimal(Number(c.weight).toFixed(2)));
        }
        const diff = totalDecimal.minus(this.TARGET_WEIGHT).abs();
        if (diff.greaterThan(this.MAX_WEIGHT_DIFF)) {
          throw new ConflictException({
            code: "INVALID_COMPONENT_WEIGHT_SUM",
            message: `Assessment components weight total must equal 100% (within ±0.01 tolerance). Received ${totalDecimal.toFixed(2)}%.`,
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

        let armTotalDecimal = new Prisma.Decimal(0);
        for (const c of dto.components) {
          armTotalDecimal = armTotalDecimal.plus(new Prisma.Decimal(Number(c.weight).toFixed(2)));
        }
        for (const cw of classWide) {
          if (!incomingTypeIds.has(cw.assessmentTypeId)) {
            armTotalDecimal = armTotalDecimal.plus(new Prisma.Decimal(cw.weight.toString()));
          }
        }

        const diff = armTotalDecimal.minus(this.TARGET_WEIGHT).abs();
        if (diff.greaterThan(this.MAX_WEIGHT_DIFF)) {
          throw new ConflictException({
            code: "INVALID_COMPONENT_WEIGHT_SUM",
            message: `Arm-specific components combined with non-overridden class components must total 100% (within ±0.01 tolerance). Received ${armTotalDecimal.toFixed(2)}%.`,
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
  // SINGLE COMPONENT CRUD OPERATIONS (Concurrency & Integrity Protected)
  // -------------------------------------------------------------

  async createComponent(
    userId: string,
    schoolId: string,
    dto: CreateAssessmentComponentDto
  ) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);
    await this.validateAcademicScope(tenantId, schoolId, dto);

    const targetArmId = dto.classArmId ? dto.classArmId : null;

    return this.repo.executeInTransaction(async (tx) => {
      // Acquire parent class row mutex lock
      await tx.$executeRawUnsafe(`SELECT id FROM classes WHERE id = $1 FOR UPDATE`, dto.classId);

      // Verify active submissions
      const activeSubmissions = await tx.gradebookSubmission.count({
        where: {
          tenantId,
          schoolId,
          academicYearId: dto.academicYearId,
          termId: dto.termId,
          classId: dto.classId,
          subjectId: dto.subjectId,
          status: { in: ["DRAFT", "SUBMITTED", "APPROVED", "PUBLISHED"] },
          ...(targetArmId ? { classArmId: targetArmId } : {}),
        },
      });
      if (activeSubmissions > 0) {
        throw new ConflictException({
          code: "CONFIGURATION_LOCKED_ACTIVE_SUBMISSIONS",
          message: `Cannot add assessment component: There are active gradebook submissions referencing this cohort.`,
        });
      }

      // Verify assessment type exists
      const at = await tx.assessmentType.findFirst({
        where: { id: dto.assessmentTypeId, tenantId, schoolId, isActive: true },
      });
      if (!at) {
        throw new BadRequestException("Assessment type not found or inactive.");
      }

      // Check duplicate component of same type in same scope
      const existing = await tx.assessmentComponent.findFirst({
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

      const created = await tx.assessmentComponent.create({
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

      // Validate that adding this component maintains the 100% ±0.01 rule
      await this.validateCohortWeightSumTx(tx, tenantId, schoolId, {
        academicYearId: dto.academicYearId,
        termId: dto.termId,
        classId: dto.classId,
        classArmId: targetArmId,
        subjectId: dto.subjectId,
      });

      return created;
    });
  }

  async updateComponent(
    userId: string,
    schoolId: string,
    id: string,
    dto: UpdateAssessmentComponentDto
  ) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);

    return this.repo.executeInTransaction(async (tx) => {
      const component = await tx.assessmentComponent.findFirst({
        where: { id, tenantId, schoolId },
      });
      if (!component) {
        throw new NotFoundException(`Assessment component with ID '${id}' not found`);
      }

      // Acquire parent class row mutex lock
      await tx.$executeRawUnsafe(`SELECT id FROM classes WHERE id = $1 FOR UPDATE`, component.classId);

      // Check active submissions if altering weight or maxScore
      if (dto.weight !== undefined || dto.maxScore !== undefined) {
        const activeSubmissions = await tx.gradebookSubmission.count({
          where: {
            tenantId,
            schoolId,
            academicYearId: component.academicYearId,
            termId: component.termId,
            classId: component.classId,
            subjectId: component.subjectId,
            status: { in: ["DRAFT", "SUBMITTED", "APPROVED", "PUBLISHED"] },
            ...(component.classArmId ? { classArmId: component.classArmId } : {}),
          },
        });
        if (activeSubmissions > 0) {
          throw new ConflictException({
            code: "CONFIGURATION_LOCKED_ACTIVE_SUBMISSIONS",
            message: `Cannot modify weight or maxScore of component '${component.title}': There are active gradebook submissions referencing this cohort.`,
          });
        }

        // Check active scores
        const scoreCount = await tx.assessmentScore.count({
          where: { tenantId, schoolId, assessmentComponentId: id },
        });
        if (scoreCount > 0) {
          throw new ConflictException({
            code: "CONFIGURATION_LOCKED_ACTIVE_SCORES",
            message: `Cannot modify weight or maxScore of component '${component.title}': It has ${scoreCount} recorded student scores.`,
          });
        }
      }

      const title = dto.title || dto.name;

      const updated = await tx.assessmentComponent.update({
        where: { id },
        data: {
          ...(title ? { title: title.trim() } : {}),
          ...(dto.maxScore !== undefined ? { maxScore: dto.maxScore } : {}),
          ...(dto.weight !== undefined ? { weight: dto.weight } : {}),
          ...(dto.sequenceOrder !== undefined ? { sequenceOrder: dto.sequenceOrder } : {}),
        },
        include: { assessmentType: true, class: true, arm: true, subject: true },
      });

      if (dto.weight !== undefined) {
        await this.validateCohortWeightSumTx(tx, tenantId, schoolId, {
          academicYearId: component.academicYearId,
          termId: component.termId,
          classId: component.classId,
          classArmId: component.classArmId,
          subjectId: component.subjectId,
        });
      }

      return updated;
    });
  }

  async deleteComponent(userId: string, schoolId: string, id: string) {
    const { tenantId } = await this.authService.authorizeAdminAccess(userId, schoolId);

    return this.repo.executeInTransaction(async (tx) => {
      const component = await tx.assessmentComponent.findFirst({
        where: { id, tenantId, schoolId },
      });
      if (!component) {
        throw new NotFoundException(`Assessment component with ID '${id}' not found`);
      }

      // Acquire parent class row mutex lock
      await tx.$executeRawUnsafe(`SELECT id FROM classes WHERE id = $1 FOR UPDATE`, component.classId);

      const activeSubmissions = await tx.gradebookSubmission.count({
        where: {
          tenantId,
          schoolId,
          academicYearId: component.academicYearId,
          termId: component.termId,
          classId: component.classId,
          subjectId: component.subjectId,
          status: { in: ["DRAFT", "SUBMITTED", "APPROVED", "PUBLISHED"] },
          ...(component.classArmId ? { classArmId: component.classArmId } : {}),
        },
      });
      if (activeSubmissions > 0) {
        throw new ConflictException({
          code: "CONFIGURATION_LOCKED_ACTIVE_SUBMISSIONS",
          message: `Cannot delete assessment component '${component.title}': There are active gradebook submissions referencing this cohort.`,
        });
      }

      const scoreCount = await tx.assessmentScore.count({
        where: { tenantId, schoolId, assessmentComponentId: id },
      });
      if (scoreCount > 0) {
        throw new ConflictException({
          code: "CONFIGURATION_LOCKED_ACTIVE_SCORES",
          message: `Cannot delete assessment component '${component.title}': It has ${scoreCount} recorded student scores.`,
        });
      }

      await tx.assessmentComponent.delete({ where: { id } });

      await this.validateCohortWeightSumTx(tx, tenantId, schoolId, {
        academicYearId: component.academicYearId,
        termId: component.termId,
        classId: component.classId,
        classArmId: component.classArmId,
        subjectId: component.subjectId,
      });

      return { success: true, message: `Assessment component '${component.title}' deleted successfully.` };
    });
  }
}
