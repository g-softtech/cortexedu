import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import {
  db,
  FinFeeStructureStatus,
  FinFeeCategory,
} from "@schoolos/database";
import { FinanceRepository } from "../repositories/finance.repository.js";
import { GeneralLedgerService } from "./general-ledger.service.js";
import {
  CreateFeeStructureDto,
  UpdateFeeStructureDto,
  CloneFeeStructuresDto,
  QueryFeeStructuresDto,
} from "../dto/finance.dto.js";

@Injectable()
export class FeeStructureService {
  constructor(
    private readonly repo: FinanceRepository,
    private readonly glService: GeneralLedgerService
  ) {}

  // -----------------------------------------------------------
  // FEE STRUCTURE CATALOG OPERATIONS
  // -----------------------------------------------------------

  async getFeeStructures(userId: string, query: QueryFeeStructuresDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, query.schoolId);
    if (auth.isCampusRestricted && query.campusId && query.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException(
        "Access denied: You are not authorized to view fee structures for another campus."
      );
    }
    return this.repo.findFeeStructures(auth.tenantId, auth.schoolId, {
      academicYearId: query.academicYearId,
      termId: query.termId,
      classId: query.classId,
      campusId: query.campusId,
      allowedCampusIds: auth.isCampusRestricted ? [null, auth.authorizedCampusId] : undefined,
      status: query.status,
    });
  }

  async getFeeStructureById(userId: string, schoolId: string, id: string) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);
    const structure = await this.repo.findFeeStructureById(auth.tenantId, auth.schoolId, id);
    if (!structure) {
      throw new NotFoundException("Fee structure not found.");
    }
    if (auth.isCampusRestricted && structure.campusId && structure.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException(
        "Access denied: You are not authorized to view fee structures for another campus."
      );
    }
    return structure;
  }

  async createFeeStructure(userId: string, dto: CreateFeeStructureDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    if (auth.isCampusRestricted && dto.campusId && dto.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException(
        "Access denied: You are not authorized to create fee structures for another campus."
      );
    }

    // 1. Verify Scope Entities
    const academicYear = await db.academicYear.findFirst({
      where: { tenantId: auth.tenantId, schoolId: auth.schoolId, id: dto.academicYearId },
    });
    if (!academicYear) throw new NotFoundException("Academic year not found.");

    const term = await db.academicTerm.findFirst({
      where: { tenantId: auth.tenantId, schoolId: auth.schoolId, id: dto.termId },
    });
    if (!term) throw new NotFoundException("Academic term not found.");

    const cls = await db.class.findFirst({
      where: { tenantId: auth.tenantId, schoolId: auth.schoolId, id: dto.classId },
    });
    if (!cls) throw new NotFoundException("Class not found.");
    if (cls.status !== "ACTIVE") {
      throw new BadRequestException(`Class '${cls.name}' is ${cls.status} and cannot be used for new fee structures.`);
    }

    if (dto.campusId) {
      const campus = await db.campus.findFirst({
        where: { tenantId: auth.tenantId, schoolId: auth.schoolId, id: dto.campusId },
      });
      if (!campus) throw new NotFoundException("Campus not found.");
    }

    if (dto.classArmId) {
      const arm = await db.classArm.findFirst({
        where: { tenantId: auth.tenantId, schoolId: auth.schoolId, id: dto.classArmId },
      });
      if (!arm) throw new NotFoundException("Class arm not found.");
      if (arm.classId !== dto.classId) {
        throw new BadRequestException("Class arm does not belong to the specified class.");
      }
      if (arm.status !== "ACTIVE") {
        throw new BadRequestException(`Class arm '${arm.name}' is ${arm.status} and cannot be used for new fee structures.`);
      }
      if (dto.campusId && arm.campusId && arm.campusId !== dto.campusId) {
        throw new BadRequestException("Class arm does not belong to the specified campus.");
      }
    }

    // 2. Duplicate Scope Check (Guaranteed by Partial Unique Indexes)
    const existing = await this.repo.findFeeStructureByScope(
      auth.tenantId,
      auth.schoolId,
      dto.academicYearId,
      dto.termId,
      dto.classId,
      dto.campusId || null,
      dto.classArmId || null
    );

    if (existing) {
      throw new ConflictException(
        "A fee structure already exists for this exact academic scope (year, term, class, campus/arm)."
      );
    }

    // 3. Calculate Item Sums and Validate Target Accounts
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException("A fee structure must contain at least one fee item.");
    }

    let mandatoryTotal = 0;
    let optionalTotal = 0;

    for (const item of dto.items) {
      const amount = Number(item.amount) || 0;
      if (amount <= 0) {
        throw new BadRequestException(`Fee item '${item.name}' amount must be greater than zero.`);
      }

      if (item.targetAccountId) {
        const acc = await this.repo.findAccountById(auth.tenantId, auth.schoolId, item.targetAccountId);
        if (!acc) {
          throw new NotFoundException(`Target revenue account '${item.targetAccountId}' not found.`);
        }
      }

      if (item.isMandatory) {
        mandatoryTotal += amount;
      } else {
        optionalTotal += amount;
      }
    }

    const roundedMandatory = Math.round(mandatoryTotal * 100) / 100;
    const roundedOptional = Math.round(optionalTotal * 100) / 100;
    const grandTotal = Math.round((roundedMandatory + roundedOptional) * 100) / 100;

    return this.repo.createFeeStructure(
      {
        tenant: { connect: { id: auth.tenantId } },
        school: { connect: { tenantId_id: { tenantId: auth.tenantId, id: auth.schoolId } } },
        academicYear: { connect: { id: dto.academicYearId } },
        term: { connect: { id: dto.termId } },
        class: { connect: { id: dto.classId } },
        ...(dto.campusId ? { campus: { connect: { id: dto.campusId } } } : {}),
        ...(dto.classArmId ? { classArm: { connect: { id: dto.classArmId } } } : {}),
        name: dto.name,
        description: dto.description || null,
        totalAmount: grandTotal,
        mandatoryAmount: roundedMandatory,
        optionalAmount: roundedOptional,
        createdByUserId: auth.userId,
        status: dto.status || FinFeeStructureStatus.DRAFT,
      },
      dto.items.map((item, idx) => ({
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        name: item.name,
        category: item.category,
        amount: item.amount,
        isMandatory: item.isMandatory,
        targetAccountId: item.targetAccountId || null,
        orderIndex: item.orderIndex ?? idx,
      }))
    );
  }

  async updateFeeStructure(userId: string, schoolId: string, id: string, dto: UpdateFeeStructureDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, schoolId);

    const existing = await this.repo.findFeeStructureById(auth.tenantId, auth.schoolId, id);
    if (!existing) {
      throw new NotFoundException("Fee structure not found.");
    }

    if (auth.isCampusRestricted && existing.campusId && existing.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException(
        "Access denied: You are not authorized to modify fee structures for another campus."
      );
    }

    const hasContentEdits =
      dto.name !== undefined || dto.description !== undefined || dto.items !== undefined;

    if (hasContentEdits && existing.status !== "DRAFT") {
      throw new ConflictException({
        code: "FEE_STRUCTURE_IMMUTABLE",
        message: `Cannot edit fee structure content while in '${existing.status}' status. Only DRAFT fee structures may be edited.`,
      });
    }

    if (hasContentEdits && dto.status !== undefined && dto.status !== existing.status) {
      throw new BadRequestException({
        code: "STATUS_AND_CONTENT_EDIT_CONFLICT",
        message:
          "Cannot combine content edits with a status transition in the same request. Save draft edits first, then publish separately.",
      });
    }

    if (dto.status !== undefined && dto.status !== existing.status) {
      const allowedTransitions: Record<string, string[]> = {
        DRAFT: ["PUBLISHED", "ARCHIVED"],
        PUBLISHED: ["ARCHIVED"],
        ARCHIVED: [],
      };
      const allowed = allowedTransitions[existing.status] || [];
      if (!allowed.includes(dto.status)) {
        throw new BadRequestException({
          code: "INVALID_STATUS_TRANSITION",
          message: `Invalid fee structure status transition from '${existing.status}' to '${dto.status}'.`,
        });
      }
    }

    let updatedTotals: { totalAmount?: number; mandatoryAmount?: number; optionalAmount?: number } = {};

    if (dto.items) {
      if (dto.items.length === 0) {
        throw new BadRequestException("Fee structure cannot have zero items.");
      }

      let mandatoryTotal = 0;
      let optionalTotal = 0;

      for (const item of dto.items) {
        const amount = Number(item.amount) || 0;
        if (amount <= 0) {
          throw new BadRequestException(`Fee item '${item.name}' amount must be greater than zero.`);
        }
        if (item.targetAccountId) {
          const acc = await this.repo.findAccountById(auth.tenantId, auth.schoolId, item.targetAccountId);
          if (!acc) throw new NotFoundException(`Target account '${item.targetAccountId}' not found.`);
        }
        if (item.isMandatory) mandatoryTotal += amount;
        else optionalTotal += amount;
      }

      const roundedMandatory = Math.round(mandatoryTotal * 100) / 100;
      const roundedOptional = Math.round(optionalTotal * 100) / 100;
      updatedTotals = {
        mandatoryAmount: roundedMandatory,
        optionalAmount: roundedOptional,
        totalAmount: Math.round((roundedMandatory + roundedOptional) * 100) / 100,
      };
    }

    return this.repo.updateFeeStructure(
      id,
      {
        ...(dto.name ? { name: dto.name } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.status ? { status: dto.status } : {}),
        ...updatedTotals,
      },
      dto.items?.map((item, idx) => ({
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        name: item.name,
        category: item.category,
        amount: item.amount,
        isMandatory: item.isMandatory,
        targetAccountId: item.targetAccountId || null,
        orderIndex: item.orderIndex ?? idx,
      }))
    );
  }

  async cloneFeeStructures(userId: string, dto: CloneFeeStructuresDto) {
    const auth = await this.glService.authorizeFinanceAccess(userId, dto.schoolId);

    if (auth.isCampusRestricted && dto.campusId && dto.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException(
        "Access denied: You are not authorized to clone fee structures for another campus."
      );
    }

    if (dto.sourceTermId === dto.targetTermId) {
      throw new BadRequestException("Source and target terms cannot be the same.");
    }

    // Verify terms
    const sourceTerm = await db.academicTerm.findFirst({
      where: { tenantId: auth.tenantId, schoolId: auth.schoolId, id: dto.sourceTermId },
    });
    if (!sourceTerm) throw new NotFoundException("Source term not found.");

    const targetTerm = await db.academicTerm.findFirst({
      where: { tenantId: auth.tenantId, schoolId: auth.schoolId, id: dto.targetTermId },
    });
    if (!targetTerm) throw new NotFoundException("Target term not found.");

    // Fetch existing structures from source term (filtered to school-wide and authorized campus if restricted)
    const sourceStructures = await this.repo.findFeeStructures(auth.tenantId, auth.schoolId, {
      termId: dto.sourceTermId,
      campusId: dto.campusId,
      allowedCampusIds: auth.isCampusRestricted ? [null, auth.authorizedCampusId] : undefined,
    });

    if (sourceStructures.length === 0) {
      return {
        clonedCount: 0,
        skippedCount: 0,
        message: "No fee structures found in the source term to clone.",
      };
    }

    let clonedCount = 0;
    let skippedCount = 0;

    for (const src of sourceStructures) {
      // Skip structures targeting INACTIVE or ARCHIVED classes or arms
      const srcClass = await db.class.findFirst({
        where: { id: src.classId, tenantId: auth.tenantId, schoolId: auth.schoolId },
        select: { status: true },
      });
      if (!srcClass || srcClass.status !== "ACTIVE") {
        skippedCount++;
        continue;
      }
      if (src.classArmId) {
        const srcArm = await db.classArm.findFirst({
          where: { id: src.classArmId, classId: src.classId, tenantId: auth.tenantId, schoolId: auth.schoolId },
          select: { status: true },
        });
        if (!srcArm || srcArm.status !== "ACTIVE") {
          skippedCount++;
          continue;
        }
      }

      // Check if target structure already exists
      const existing = await this.repo.findFeeStructureByScope(
        auth.tenantId,
        auth.schoolId,
        dto.academicYearId,
        dto.targetTermId,
        src.classId,
        src.campusId,
        src.classArmId
      );

      if (existing) {
        skippedCount++;
        continue;
      }

      await this.repo.createFeeStructure(
        {
          tenant: { connect: { id: auth.tenantId } },
          school: { connect: { tenantId_id: { tenantId: auth.tenantId, id: auth.schoolId } } },
          academicYear: { connect: { id: dto.academicYearId } },
          term: { connect: { id: dto.targetTermId } },
          class: { connect: { id: src.classId } },
          ...(src.campusId ? { campus: { connect: { id: src.campusId } } } : {}),
          ...(src.classArmId ? { classArm: { connect: { id: src.classArmId } } } : {}),
          name: src.name,
          description: src.description,
          totalAmount: Number(src.totalAmount),
          mandatoryAmount: Number(src.mandatoryAmount),
          optionalAmount: Number(src.optionalAmount),
          createdByUserId: auth.userId,
          status: FinFeeStructureStatus.DRAFT,
        },
        src.items.map((it) => ({
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          name: it.name,
          category: it.category,
          amount: Number(it.amount),
          isMandatory: it.isMandatory,
          targetAccountId: it.targetAccountId,
          orderIndex: it.orderIndex,
        }))
      );

      clonedCount++;
    }

    return {
      clonedCount,
      skippedCount,
      message: `Successfully cloned ${clonedCount} fee structure(s) to ${targetTerm.name} (${skippedCount} skipped as already present).`,
    };
  }
}

