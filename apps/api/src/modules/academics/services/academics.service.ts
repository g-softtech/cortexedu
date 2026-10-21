import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
} from "@nestjs/common";
import { PlatformRole, db } from "@schoolos/database";
import { UserRepository } from "../../identity/repositories/user.repository.js";
import { TenantRepository } from "../../identity/repositories/tenant.repository.js";
import { AcademicsRepository } from "../repositories/academics.repository.js";
import {
  CreateAcademicYearDto,
  CreateAcademicTermDto,
  CreateClassDto,
  CreateClassArmDto,
  CreateCampusDto,
} from "../dto/academics.dto.js";

@Injectable()
export class AcademicsService {
  constructor(
    private readonly academicsRepo: AcademicsRepository,
    private readonly userRepo: UserRepository,
    private readonly tenantRepo: TenantRepository,
  ) {}

  /**
   * Authorizes that a user has permission to access and manage the specified school within its tenant.
   */
  private async authorizeSchoolAccess(userId: string, schoolId: string) {
    const user = await this.userRepo.findById(userId);
    if (!user || !user.isActive || user.isSuspended) {
      throw new UnauthorizedException("Session invalid or suspended");
    }

    const school = await this.tenantRepo.getSchool(schoolId);
    if (!school) {
      throw new NotFoundException("School not found");
    }

    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      return { user, school, tenantId: school.tenantId };
    }

    // Check tenant membership
    const memberships = await this.tenantRepo.getUserMemberships(user.id);
    const membership = memberships.find(m => m.tenantId === school.tenantId);

    if (!membership) {
      throw new ForbiddenException("Unauthorized: You do not belong to the organization owning this school");
    }

    const roles = membership.roleAssignments.map(ra => ra.role.code);
    const isTenantAdmin = roles.includes("TENANT_ADMIN");

    if (!isTenantAdmin) {
      // Check user school access
      const schoolAccesses = await this.tenantRepo.getUserSchoolAccess(user.id, school.tenantId);
      const hasAccess = schoolAccesses.some(sa => sa.schoolId === schoolId);

      if (!hasAccess) {
        throw new ForbiddenException("Unauthorized: You do not have authorization to access this school");
      }
    }

    return { user, school, tenantId: school.tenantId };
  }

  // -------------------------------------------------------------
  // ACADEMIC YEARS
  // -------------------------------------------------------------

  async getAcademicYears(userId: string, schoolId: string) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);
    return this.academicsRepo.getAcademicYears(tenantId, schoolId);
  }

  async createAcademicYear(userId: string, schoolId: string, dto: CreateAcademicYearDto) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);

    // Validate dates
    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start >= end) {
      throw new BadRequestException("Start date must be before end date");
    }

    try {
      return await this.academicsRepo.createAcademicYear(tenantId, schoolId, dto);
    } catch (err: any) {
      if (err.code === "P2002") {
        throw new BadRequestException(`Academic Year with code '${dto.code}' already exists for this school`);
      }
      throw err;
    }
  }

  async setCurrentAcademicYear(userId: string, schoolId: string, yearId: string) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);
    const year = await this.academicsRepo.getAcademicYearById(yearId);
    if (!year || year.schoolId !== schoolId || year.tenantId !== tenantId) {
      throw new NotFoundException("Academic Year not found for this school");
    }
    return this.academicsRepo.setCurrentAcademicYear(tenantId, schoolId, yearId);
  }

  // -------------------------------------------------------------
  // ACADEMIC TERMS
  // -------------------------------------------------------------

  async getTerms(userId: string, schoolId: string, academicYearId?: string) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);
    return this.academicsRepo.getTerms(tenantId, schoolId, academicYearId);
  }

  async createTerm(userId: string, schoolId: string, dto: CreateAcademicTermDto) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);

    // Validate that academic year belongs to this school and tenant
    const year = await this.academicsRepo.getAcademicYearById(dto.academicYearId);
    if (!year || year.schoolId !== schoolId || year.tenantId !== tenantId) {
      throw new BadRequestException("Academic Year does not belong to this school or organization");
    }

    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start >= end) {
      throw new BadRequestException("Start date must be before end date");
    }

    try {
      return await this.academicsRepo.createTerm(tenantId, schoolId, dto);
    } catch (err: any) {
      if (err.code === "P2002") {
        throw new BadRequestException(`Term with code '${dto.code}' already exists in this Academic Year`);
      }
      throw err;
    }
  }

  async setCurrentTerm(userId: string, schoolId: string, termId: string) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);
    const term = await db.academicTerm.findUnique({ where: { id: termId } });
    if (!term || term.schoolId !== schoolId || term.tenantId !== tenantId) {
      throw new NotFoundException("Term not found for this school");
    }
    return this.academicsRepo.setCurrentTerm(tenantId, schoolId, termId);
  }

  // -------------------------------------------------------------
  // CLASSES & ARMS
  // -------------------------------------------------------------

  async getClasses(userId: string, schoolId: string) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);
    return this.academicsRepo.getClasses(tenantId, schoolId);
  }

  async createClass(userId: string, schoolId: string, dto: CreateClassDto) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);

    try {
      return await this.academicsRepo.createClass(tenantId, schoolId, dto);
    } catch (err: any) {
      if (err.code === "P2002") {
        throw new BadRequestException(`Class with code '${dto.code}' already exists for this school`);
      }
      throw err;
    }
  }

  async getArms(userId: string, schoolId: string, classId?: string) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);
    return this.academicsRepo.getArms(tenantId, schoolId, classId);
  }

  async createArm(userId: string, schoolId: string, classId: string, dto: CreateClassArmDto) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);

    // Validate class belongs to this school and tenant
    const targetClass = await this.academicsRepo.getClassById(classId);
    if (!targetClass || targetClass.schoolId !== schoolId || targetClass.tenantId !== tenantId) {
      throw new BadRequestException("Class does not belong to this school or organization");
    }

    // Validate campus if provided
    if (dto.campusId) {
      const campus = await this.tenantRepo.getCampus(dto.campusId);
      if (!campus || campus.schoolId !== schoolId || campus.tenantId !== tenantId) {
        throw new BadRequestException("Campus does not belong to this school or organization");
      }
    }

    // Step 5D.3 Concurrency & Topology Mutex: Lock parent Class row to serialize with offering mutations
    return await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT "id" FROM "classes" WHERE "id" = ${classId} AND "schoolId" = ${schoolId} AND "tenantId" = ${tenantId} FOR UPDATE`;

      const freshClass = await tx.class.findFirst({
        where: { id: classId, schoolId, tenantId },
        include: { arms: true },
      });
      if (!freshClass) {
        throw new BadRequestException("Class does not belong to this school or organization");
      }

      // Step 5D.3 Invariant: If class has active class-wide offerings, adding an arm must not cause the class to span multiple campuses
      const activeClassWideOfferings = await tx.classSubjectOffering.count({
        where: {
          tenantId,
          schoolId,
          classId,
          classArmId: null,
          status: "ACTIVE",
        },
      });

      if (activeClassWideOfferings > 0) {
        const existingArms = freshClass.arms || [];
        const existingCampusIds = Array.from(
          new Set(existingArms.filter((a: any) => a.campusId).map((a: any) => a.campusId))
        );

        // If adding this arm would cause the class to span multiple campuses
        if (dto.campusId && existingCampusIds.length > 0 && !existingCampusIds.includes(dto.campusId)) {
          throw new BadRequestException(
            "Cannot add arm on a different campus to a class with active class-wide offerings. The class-wide offerings must first be reconciled or converted to arm-specific offerings."
          );
        }
      }

      try {
        return await this.academicsRepo.createArm(tenantId, schoolId, classId, dto, tx);
      } catch (err: any) {
        if (err.code === "P2002") {
          throw new BadRequestException(`Class Arm with code '${dto.code}' already exists in this class`);
        }
        throw err;
      }
    });
  }

  // -------------------------------------------------------------
  // CAMPUSES
  // -------------------------------------------------------------

  async getCampuses(userId: string, schoolId: string) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);
    return this.academicsRepo.getCampuses(tenantId, schoolId);
  }

  async createCampus(userId: string, schoolId: string, dto: CreateCampusDto) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);

    try {
      return await this.academicsRepo.createCampus(tenantId, schoolId, dto);
    } catch (err: any) {
      if (err.code === "P2002") {
        throw new BadRequestException(`Campus with code '${dto.code}' already exists for this school`);
      }
      throw err;
    }
  }

  // -------------------------------------------------------------
  // CLASS ROSTER (Step 5B)
  // -------------------------------------------------------------

  async getClassRoster(
    userId: string,
    schoolId: string,
    classId: string,
    query: {
      academicYearId?: string;
      classArmId?: string;
      campusId?: string;
      search?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const { tenantId, user } = await this.authorizeSchoolAccess(userId, schoolId);

    // Verify class belongs to this school
    const cls = await db.class.findFirst({
      where: { id: classId, schoolId, tenantId },
    });
    if (!cls) {
      throw new NotFoundException("Class not found in this school");
    }

    // Resolve academic session
    let targetYearId = query.academicYearId;
    if (!targetYearId) {
      const currentYear = await db.academicYear.findFirst({
        where: { schoolId, tenantId, isCurrent: true },
      });
      if (currentYear) {
        targetYearId = currentYear.id;
      } else {
        const latestYear = await db.academicYear.findFirst({
          where: { schoolId, tenantId },
          orderBy: { startDate: "desc" },
        });
        if (latestYear) {
          targetYearId = latestYear.id;
        } else {
          throw new BadRequestException("No academic session found for this school");
        }
      }
    }

    // Campus restriction enforcement
    let targetCampusId = query.campusId;
    const userAccess = await db.userSchoolAccess.findFirst({
      where: { userId: user.id, schoolId, status: "ACTIVE" },
    });
    if (userAccess && userAccess.campusId) {
      targetCampusId = userAccess.campusId;
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 50));
    const skip = (page - 1) * limit;

    return this.academicsRepo.getClassRoster({
      tenantId,
      schoolId,
      classId,
      academicYearId: targetYearId,
      classArmId: query.classArmId,
      campusId: targetCampusId,
      search: query.search,
      skip,
      take: limit,
    });
  }
}

