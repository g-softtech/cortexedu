import { Injectable } from "@nestjs/common";
import { db, AcademicStatus } from "@schoolos/database";
import {
  CreateAcademicYearDto,
  CreateAcademicTermDto,
  CreateClassDto,
  CreateClassArmDto,
  CreateCampusDto,
} from "../dto/academics.dto.js";

@Injectable()
export class AcademicsRepository {
  // -------------------------------------------------------------
  // ACADEMIC YEARS
  // -------------------------------------------------------------

  async getAcademicYears(tenantId: string, schoolId: string) {
    return db.academicYear.findMany({
      where: { tenantId, schoolId },
      include: {
        terms: {
          orderBy: { startDate: "asc" },
        },
      },
      orderBy: { startDate: "desc" },
    });
  }

  async getAcademicYearById(id: string) {
    return db.academicYear.findUnique({
      where: { id },
      include: {
        terms: true,
      },
    });
  }

  async createAcademicYear(tenantId: string, schoolId: string, dto: CreateAcademicYearDto) {
    if (dto.isCurrent) {
      // If setting this as current, deactivate other current years in this school
      await db.academicYear.updateMany({
        where: { tenantId, schoolId, isCurrent: true },
        data: { isCurrent: false },
      });
    }

    return db.academicYear.create({
      data: {
        tenantId,
        schoolId,
        name: dto.name,
        code: dto.code,
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
        isCurrent: dto.isCurrent ?? false,
        status: AcademicStatus.ACTIVE,
      },
      include: { terms: true },
    });
  }

  async setCurrentAcademicYear(tenantId: string, schoolId: string, yearId: string) {
    // Reset any other current year in this school
    await db.academicYear.updateMany({
      where: { tenantId, schoolId, isCurrent: true },
      data: { isCurrent: false },
    });

    return db.academicYear.update({
      where: { id: yearId },
      data: { isCurrent: true },
    });
  }

  // -------------------------------------------------------------
  // ACADEMIC TERMS
  // -------------------------------------------------------------

  async getTerms(tenantId: string, schoolId: string, academicYearId?: string) {
    return db.academicTerm.findMany({
      where: {
        tenantId,
        schoolId,
        ...(academicYearId ? { academicYearId } : {}),
      },
      include: {
        academicYear: true,
      },
      orderBy: { startDate: "asc" },
    });
  }

  async createTerm(tenantId: string, schoolId: string, dto: CreateAcademicTermDto) {
    if (dto.isCurrent) {
      // If setting this as current term, deactivate other current terms in this school
      await db.academicTerm.updateMany({
        where: { tenantId, schoolId, isCurrent: true },
        data: { isCurrent: false },
      });
    }

    return db.academicTerm.create({
      data: {
        tenantId,
        schoolId,
        academicYearId: dto.academicYearId,
        name: dto.name,
        code: dto.code,
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
        isCurrent: dto.isCurrent ?? false,
        status: AcademicStatus.ACTIVE,
      },
      include: { academicYear: true },
    });
  }

  async setCurrentTerm(tenantId: string, schoolId: string, termId: string) {
    await db.academicTerm.updateMany({
      where: { tenantId, schoolId, isCurrent: true },
      data: { isCurrent: false },
    });

    return db.academicTerm.update({
      where: { id: termId },
      data: { isCurrent: true },
    });
  }

  // -------------------------------------------------------------
  // CLASSES
  // -------------------------------------------------------------

  async getClasses(tenantId: string, schoolId: string) {
    return db.class.findMany({
      where: { tenantId, schoolId },
      include: {
        arms: {
          include: { campus: true },
          orderBy: { name: "asc" },
        },
      },
      orderBy: { displayOrder: "asc" },
    });
  }

  async getClassById(id: string) {
    return db.class.findUnique({
      where: { id },
      include: {
        arms: {
          include: { campus: true },
        },
      },
    });
  }

  async createClass(tenantId: string, schoolId: string, dto: CreateClassDto) {
    return db.class.create({
      data: {
        tenantId,
        schoolId,
        name: dto.name,
        code: dto.code,
        displayOrder: dto.displayOrder ?? 0,
        status: AcademicStatus.ACTIVE,
      },
      include: { arms: true },
    });
  }

  // -------------------------------------------------------------
  // CLASS ARMS
  // -------------------------------------------------------------

  async getArms(tenantId: string, schoolId: string, classId?: string) {
    return db.classArm.findMany({
      where: {
        tenantId,
        schoolId,
        ...(classId ? { classId } : {}),
      },
      include: {
        class: true,
        campus: true,
      },
      orderBy: { name: "asc" },
    });
  }

  async createArm(tenantId: string, schoolId: string, classId: string, dto: CreateClassArmDto, tx?: any) {
    const client = tx || db;
    return client.classArm.create({
      data: {
        tenantId,
        schoolId,
        classId,
        campusId: dto.campusId || null,
        name: dto.name,
        code: dto.code,
        capacity: dto.capacity || null,
        status: AcademicStatus.ACTIVE,
      },
      include: {
        class: true,
        campus: true,
      },
    });
  }

  // -------------------------------------------------------------
  // CAMPUSES
  // -------------------------------------------------------------

  async getCampuses(tenantId: string, schoolId: string) {
    return db.campus.findMany({
      where: { tenantId, schoolId },
      include: {
        _count: {
          select: { classArms: true, userSchoolAccess: true },
        },
      },
      orderBy: { name: "asc" },
    });
  }

  async createCampus(tenantId: string, schoolId: string, dto: CreateCampusDto) {
    return db.campus.create({
      data: {
        tenantId,
        schoolId,
        name: dto.name,
        code: dto.code,
      },
    });
  }

  // -------------------------------------------------------------
  // CLASS ROSTER (Step 5B)
  // -------------------------------------------------------------

  async getClassRoster(filter: {
    tenantId: string;
    schoolId: string;
    classId: string;
    academicYearId: string;
    classArmId?: string;
    campusId?: string;
    search?: string;
    skip: number;
    take: number;
  }) {
    const where: any = {
      tenantId: filter.tenantId,
      schoolId: filter.schoolId,
      classId: filter.classId,
      academicYearId: filter.academicYearId,
      status: "ACTIVE",
    };

    if (filter.classArmId) {
      where.classArmId = filter.classArmId;
    }

    if (filter.campusId) {
      where.campusId = filter.campusId;
    }

    if (filter.search && filter.search.trim()) {
      const q = filter.search.trim();
      where.student = {
        OR: [
          { firstName: { contains: q, mode: "insensitive" } },
          { lastName: { contains: q, mode: "insensitive" } },
          { studentNumber: { contains: q, mode: "insensitive" } },
        ],
      };
    }

    const [items, total] = await Promise.all([
      db.studentEnrollment.findMany({
        where,
        skip: filter.skip,
        take: filter.take,
        include: {
          student: true,
          class: true,
          classArm: true,
          campus: true,
          academicYear: true,
        },
        orderBy: [
          { student: { lastName: "asc" } },
          { student: { firstName: "asc" } },
          { id: "asc" },
        ],
      }),
      db.studentEnrollment.count({ where }),
    ]);

    return { items, total };
  }
}

