import { Injectable } from "@nestjs/common";
import { db, AcademicStatus } from "@schoolos/database";
import { ValidatedBoundary } from "../services/grading-scale-validation.service.js";
import { CreateAssessmentTypeDto, UpdateAssessmentTypeDto } from "../dto/assessment-type.dto.js";

@Injectable()
export class GradebookConfigRepository {
  // -------------------------------------------------------------
  // GRADING SCALES & BOUNDARIES
  // -------------------------------------------------------------

  async getGradingScales(tenantId: string, schoolId: string) {
    return db.gradingScale.findMany({
      where: { tenantId, schoolId },
      include: {
        boundaries: {
          orderBy: { minScore: "desc" },
        },
      },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
    });
  }

  async getGradingScaleById(tenantId: string, schoolId: string, id: string) {
    return db.gradingScale.findFirst({
      where: { id, tenantId, schoolId },
      include: {
        boundaries: {
          orderBy: { minScore: "desc" },
        },
      },
    });
  }

  async getGradingScaleByCode(tenantId: string, schoolId: string, code: string) {
    return db.gradingScale.findFirst({
      where: { tenantId, schoolId, code },
    });
  }

  async createGradingScaleWithBoundaries(
    tenantId: string,
    schoolId: string,
    data: { name: string; code: string; description?: string; isDefault?: boolean },
    boundaries: ValidatedBoundary[]
  ) {
    return db.$transaction(async (tx) => {
      if (data.isDefault) {
        // Clear isDefault on other scales in this school
        await tx.gradingScale.updateMany({
          where: { tenantId, schoolId, isDefault: true },
          data: { isDefault: false },
        });
      }

      const scale = await tx.gradingScale.create({
        data: {
          tenantId,
          schoolId,
          name: data.name,
          code: data.code,
          description: data.description || null,
          isDefault: data.isDefault ?? false,
          status: AcademicStatus.ACTIVE,
        },
      });

      if (boundaries.length > 0) {
        await tx.gradeBoundary.createMany({
          data: boundaries.map((b) => ({
            tenantId,
            schoolId,
            gradingScaleId: scale.id,
            minScore: b.minScore,
            maxScore: b.maxScore,
            letterGrade: b.letterGrade,
            gradePoint: b.gradePoint,
            remark: b.remark,
            sequenceOrder: b.sequenceOrder,
          })),
        });
      }

      return tx.gradingScale.findUnique({
        where: { id: scale.id },
        include: {
          boundaries: {
            orderBy: { minScore: "desc" },
          },
        },
      });
    });
  }

  async updateGradingScaleWithBoundaries(
    tenantId: string,
    schoolId: string,
    id: string,
    data: { name?: string; description?: string; isDefault?: boolean },
    boundaries?: ValidatedBoundary[]
  ) {
    return db.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.gradingScale.updateMany({
          where: { tenantId, schoolId, isDefault: true, id: { not: id } },
          data: { isDefault: false },
        });
      }

      await tx.gradingScale.update({
        where: { id },
        data: {
          ...(data.name ? { name: data.name } : {}),
          ...(data.description !== undefined ? { description: data.description } : {}),
          ...(data.isDefault !== undefined ? { isDefault: data.isDefault } : {}),
        },
      });

      if (boundaries) {
        // Delete existing boundaries and re-insert validated set
        await tx.gradeBoundary.deleteMany({
          where: { tenantId, schoolId, gradingScaleId: id },
        });

        await tx.gradeBoundary.createMany({
          data: boundaries.map((b) => ({
            tenantId,
            schoolId,
            gradingScaleId: id,
            minScore: b.minScore,
            maxScore: b.maxScore,
            letterGrade: b.letterGrade,
            gradePoint: b.gradePoint,
            remark: b.remark,
            sequenceOrder: b.sequenceOrder,
          })),
        });
      }

      return tx.gradingScale.findUnique({
        where: { id },
        include: {
          boundaries: {
            orderBy: { minScore: "desc" },
          },
        },
      });
    });
  }

  async deleteGradingScale(tenantId: string, schoolId: string, id: string) {
    return db.gradingScale.delete({
      where: { id },
    });
  }

  async countScaleReferences(tenantId: string, schoolId: string, gradingScaleId: string) {
    const [configsCount, resultsCount] = await Promise.all([
      db.academicGradingConfig.count({
        where: { tenantId, schoolId, gradingScaleId },
      }),
      db.subjectResult.count({
        where: { tenantId, schoolId, gradingScaleId },
      }),
    ]);
    return { configsCount, resultsCount, total: configsCount + resultsCount };
  }

  // -------------------------------------------------------------
  // ACADEMIC GRADING CONFIGURATIONS
  // -------------------------------------------------------------

  async getAcademicGradingConfigs(
    tenantId: string,
    schoolId: string,
    filter?: { academicYearId?: string; termId?: string }
  ) {
    return db.academicGradingConfig.findMany({
      where: {
        tenantId,
        schoolId,
        ...(filter?.academicYearId ? { academicYearId: filter.academicYearId } : {}),
        ...(filter?.termId ? { termId: filter.termId } : {}),
      },
      include: {
        academicYear: true,
        term: true,
        gradingScale: {
          include: {
            boundaries: {
              orderBy: { minScore: "desc" },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async bindAcademicGradingConfig(
    tenantId: string,
    schoolId: string,
    academicYearId: string,
    termId: string,
    gradingScaleId: string
  ) {
    return db.academicGradingConfig.upsert({
      where: {
        tenantId_schoolId_academicYearId_termId: {
          tenantId,
          schoolId,
          academicYearId,
          termId,
        },
      },
      create: {
        tenantId,
        schoolId,
        academicYearId,
        termId,
        gradingScaleId,
      },
      update: {
        gradingScaleId,
      },
      include: {
        academicYear: true,
        term: true,
        gradingScale: {
          include: {
            boundaries: {
              orderBy: { minScore: "desc" },
            },
          },
        },
      },
    });
  }

  // -------------------------------------------------------------
  // ASSESSMENT TYPES CATALOG
  // -------------------------------------------------------------

  async getAssessmentTypes(tenantId: string, schoolId: string) {
    return db.assessmentType.findMany({
      where: { tenantId, schoolId },
      orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
    });
  }

  async getAssessmentTypeById(tenantId: string, schoolId: string, id: string) {
    return db.assessmentType.findFirst({
      where: { id, tenantId, schoolId },
    });
  }

  async getAssessmentTypeByCode(tenantId: string, schoolId: string, code: string) {
    return db.assessmentType.findFirst({
      where: { tenantId, schoolId, code },
    });
  }

  async createAssessmentType(
    tenantId: string,
    schoolId: string,
    dto: CreateAssessmentTypeDto
  ) {
    return db.assessmentType.create({
      data: {
        tenantId,
        schoolId,
        name: dto.name,
        code: dto.code.trim().toUpperCase(),
        category: dto.category ? dto.category.trim() : null,
        description: dto.description || null,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateAssessmentType(
    tenantId: string,
    schoolId: string,
    id: string,
    dto: UpdateAssessmentTypeDto
  ) {
    return db.assessmentType.update({
      where: { id },
      data: {
        ...(dto.name ? { name: dto.name } : {}),
        ...(dto.category !== undefined ? { category: dto.category ? dto.category.trim() : null } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async deleteAssessmentType(tenantId: string, schoolId: string, id: string) {
    return db.assessmentType.delete({
      where: { id },
    });
  }

  async countAssessmentTypeReferences(tenantId: string, schoolId: string, assessmentTypeId: string) {
    return db.assessmentComponent.count({
      where: { tenantId, schoolId, assessmentTypeId },
    });
  }

  // -------------------------------------------------------------
  // ASSESSMENT COMPONENTS
  // -------------------------------------------------------------

  async getComponents(filter: {
    tenantId: string;
    schoolId: string;
    academicYearId: string;
    termId: string;
    classId: string;
    subjectId: string;
    classArmId?: string | null;
  }) {
    const where: any = {
      tenantId: filter.tenantId,
      schoolId: filter.schoolId,
      academicYearId: filter.academicYearId,
      termId: filter.termId,
      classId: filter.classId,
      subjectId: filter.subjectId,
    };

    if (filter.classArmId !== undefined) {
      where.classArmId = filter.classArmId;
    }

    return db.assessmentComponent.findMany({
      where,
      include: {
        assessmentType: true,
        class: true,
        arm: true,
        subject: true,
        academicYear: true,
        term: true,
        cbtExam: {
          select: { id: true, title: true, status: true },
        },
      },
      orderBy: [{ sequenceOrder: "asc" }, { createdAt: "asc" }],
    });
  }

  async getAllCohortComponents(filter: {
    tenantId: string;
    schoolId: string;
    academicYearId: string;
    termId: string;
    classId: string;
    subjectId: string;
  }) {
    return db.assessmentComponent.findMany({
      where: {
        tenantId: filter.tenantId,
        schoolId: filter.schoolId,
        academicYearId: filter.academicYearId,
        termId: filter.termId,
        classId: filter.classId,
        subjectId: filter.subjectId,
      },
      include: {
        assessmentType: true,
      },
      orderBy: [{ sequenceOrder: "asc" }, { createdAt: "asc" }],
    });
  }

  async getComponentById(tenantId: string, schoolId: string, id: string) {
    return db.assessmentComponent.findFirst({
      where: { id, tenantId, schoolId },
      include: {
        assessmentType: true,
        class: true,
        arm: true,
        subject: true,
      },
    });
  }

  async countComponentScores(tenantId: string, schoolId: string, componentId: string) {
    return db.assessmentScore.count({
      where: { tenantId, schoolId, assessmentComponentId: componentId },
    });
  }

  async countCohortScores(
    tenantId: string,
    schoolId: string,
    academicYearId: string,
    termId: string,
    classId: string,
    subjectId: string,
    classArmId?: string | null
  ) {
    const where: any = {
      tenantId,
      schoolId,
      assessmentComponent: {
        academicYearId,
        termId,
        classId,
        subjectId,
        ...(classArmId !== undefined ? { classArmId } : {}),
      },
    };

    return db.assessmentScore.count({ where });
  }

  async countCohortActiveSubmissions(
    tenantId: string,
    schoolId: string,
    academicYearId: string,
    termId: string,
    classId: string,
    subjectId: string,
    classArmId?: string | null
  ) {
    const where: any = {
      tenantId,
      schoolId,
      academicYearId,
      termId,
      classId,
      subjectId,
      status: { in: ["SUBMITTED", "APPROVED", "PUBLISHED"] },
      ...(classArmId !== undefined ? { classArmId } : {}),
    };

    return db.gradebookSubmission.count({ where });
  }

  async executeInTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    return db.$transaction(fn);
  }
}
