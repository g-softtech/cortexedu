import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { AcademicStatus, MembershipStatus, PlatformRole, db } from "@schoolos/database";
import { UserRepository } from "../../identity/repositories/user.repository.js";
import { TenantRepository } from "../../identity/repositories/tenant.repository.js";
import { AcademicsRepository } from "../repositories/academics.repository.js";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import {
  CreateAcademicYearDto,
  UpdateAcademicYearDto,
  CreateAcademicTermDto,
  UpdateAcademicTermDto,
  CreateClassDto,
  UpdateClassDto,
  CreateClassArmDto,
  UpdateClassArmDto,
  CreateCampusDto,
  UpdateCampusDto,
} from "../dto/academics.dto.js";
import { SupportAccessService } from "../../common/auth/support-access.service.js";

@Injectable()
export class AcademicsService {
  constructor(
    private readonly academicsRepo: AcademicsRepository,
    private readonly supportAccessService: SupportAccessService,
    private readonly userRepo: UserRepository,
    private readonly tenantRepo: TenantRepository,
  ) { }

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
      await this.supportAccessService.assertSupportReadAccess(user.id, schoolId, {
        resource: "academics",
        sensitive: false,
      });
      return { user, school, tenantId: school.tenantId };
    }

    // Check tenant membership
    const memberships = await this.tenantRepo.getUserMemberships(user.id);
    const membership = memberships.find(m => m.tenantId === school.tenantId);

    if (!membership) {
      throw new ForbiddenException("Unauthorized: You do not belong to the organization owning this school");
    }

    const roles = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);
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

  /**
   * Strict school-level administrative mutation gate for Class and ClassArm updates/deletes.
   * Requires active, unsuspended user with SUPER_ADMIN, TENANT_ADMIN, or SCHOOL_ADMIN + active UserSchoolAccess.
   */
  private async authorizeClassAdminMutation(userId: string, schoolId: string) {
    const normalizedSchoolId = (schoolId || "").trim();
    if (!normalizedSchoolId) {
      throw new BadRequestException("schoolId query parameter is required.");
    }

    const user = await db.user.findUnique({
      where: { id: userId },
      select: { id: true, isActive: true, isSuspended: true, platformRole: true },
    });
    if (!user || !user.isActive || user.isSuspended) {
      throw new ForbiddenException("Account is inactive or suspended.");
    }

    const school = await db.school.findUnique({
      where: { id: normalizedSchoolId },
      select: { id: true, tenantId: true, name: true, code: true },
    });
    if (!school) {
      throw new NotFoundException("School not found.");
    }

    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      await this.supportAccessService.assertSupportReadAccess(user.id, schoolId, {
        resource: "academics",
        sensitive: false,
      });
      return { user, school, tenantId: school.tenantId };
    }

    const membership = await db.tenantMembership.findUnique({
      where: { tenantId_userId: { tenantId: school.tenantId, userId: user.id } },
      select: {
        id: true,
        status: true,
        roleAssignments: { select: { schoolId: true, role: { select: { code: true } } } },
      },
    });

    const roleCodes = extractRolesForSchool(membership?.roleAssignments, school.id, school.tenantId);
    const isTenantAdmin =
      membership?.status === MembershipStatus.ACTIVE && roleCodes.includes("TENANT_ADMIN");
    const isSchoolAdmin =
      membership?.status === MembershipStatus.ACTIVE && roleCodes.includes("SCHOOL_ADMIN");

    if (!isTenantAdmin && !isSchoolAdmin) {
      throw new ForbiddenException(
        "Active School Administrator or Tenant Administrator authority is required."
      );
    }

    if (!isTenantAdmin) {
      const access = await db.userSchoolAccess.findFirst({
        where: {
          tenantId: school.tenantId,
          userId: user.id,
          schoolId: school.id,
          status: MembershipStatus.ACTIVE,
        },
        select: { id: true },
      });
      if (!access) {
        throw new ForbiddenException(
          "Unauthorized: Active school-level access to this school is required."
        );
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
    const { tenantId } = await this.authorizeClassAdminMutation(userId, schoolId);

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
    const { tenantId } = await this.authorizeClassAdminMutation(userId, schoolId);
    const year = await this.academicsRepo.getAcademicYearById(yearId);
    if (!year || year.schoolId !== schoolId || year.tenantId !== tenantId) {
      throw new NotFoundException("Academic Year not found for this school");
    }
    return this.academicsRepo.setCurrentAcademicYear(tenantId, schoolId, yearId);
  }

  private validateDateRange(start: Date, end: Date) {
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || start >= end) {
      throw new BadRequestException("Start date must be before end date");
    }
  }

  private handleSafeDeleteFunctionResult(
    entityLabel: string,
    entityName: string,
    res: string | undefined,
  ) {
    if (res === "NOT_FOUND") {
      throw new NotFoundException(`${entityLabel} not found for this school`);
    }
    if (res === "CURRENT_ACTIVE") {
      throw new ConflictException(
        `Cannot delete the current ${entityLabel.toLowerCase()}. Switch to another active ${entityLabel.toLowerCase()} first.`
      );
    }
    if (res?.startsWith("CONFLICT:")) {
      const detail = res.slice("CONFLICT:".length).trim();
      throw new ConflictException(
        `Cannot delete ${entityLabel.toLowerCase()} '${entityName}' because it is referenced by: ${detail}. Archive or deactivate it instead.`
      );
    }
    if (res !== "DELETED") {
      throw new ConflictException(
        `Cannot delete ${entityLabel.toLowerCase()} '${entityName}' because it is still referenced. Archive or deactivate it instead.`
      );
    }
  }

  async updateAcademicYear(userId: string, schoolId: string, yearId: string, dto: UpdateAcademicYearDto) {
    const { tenantId } = await this.authorizeClassAdminMutation(userId, schoolId);

    const data: Record<string, any> = {};
    if (dto.name !== undefined) {
      const trimmed = dto.name.trim();
      if (!trimmed) throw new BadRequestException("Academic Year name cannot be empty");
      data.name = trimmed;
    }
    if (dto.code !== undefined) {
      const trimmed = dto.code.trim();
      if (!trimmed) throw new BadRequestException("Academic Year code cannot be empty");
      data.code = trimmed;
    }
    if (dto.startDate !== undefined) data.startDate = new Date(dto.startDate);
    if (dto.endDate !== undefined) data.endDate = new Date(dto.endDate);
    if (dto.status !== undefined) data.status = dto.status;

    if (Object.keys(data).length === 0) {
      throw new BadRequestException("At least one field must be provided for update");
    }

    try {
      return await db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT "id" FROM "academic_years" WHERE "id" = ${yearId} AND "schoolId" = ${schoolId} AND "tenantId" = ${tenantId} FOR UPDATE`;

        const existing = await tx.academicYear.findFirst({
          where: { id: yearId, tenantId, schoolId },
        });
        if (!existing) {
          throw new NotFoundException("Academic Year not found for this school");
        }

        if (existing.isCurrent && dto.status !== undefined && dto.status !== AcademicStatus.ACTIVE) {
          throw new ConflictException(
            "Cannot archive or deactivate the current academic year. Switch to another active session first."
          );
        }

        const nextStart = data.startDate ?? existing.startDate;
        const nextEnd = data.endDate ?? existing.endDate;
        this.validateDateRange(nextStart, nextEnd);

        return await tx.academicYear.update({
          where: { id: existing.id },
          data,
          include: { terms: { orderBy: { startDate: "asc" } } },
        });
      });
    } catch (err: any) {
      if (err?.code === "P2002") {
        throw new ConflictException(
          `Academic Year with code '${data.code ?? ""}' already exists for this school.`
        );
      }
      throw err;
    }
  }

  async deleteAcademicYear(userId: string, schoolId: string, yearId: string) {
    const { tenantId } = await this.authorizeClassAdminMutation(userId, schoolId);

    return await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT "id" FROM "academic_years" WHERE "id" = ${yearId} AND "schoolId" = ${schoolId} AND "tenantId" = ${tenantId} FOR UPDATE`;

      const existing = await tx.academicYear.findFirst({
        where: { id: yearId, tenantId, schoolId },
        select: { id: true, name: true, isCurrent: true },
      });
      if (!existing) {
        throw new NotFoundException("Academic Year not found for this school");
      }
      if (existing.isCurrent) {
        throw new ConflictException(
          "Cannot delete the current academic year. Switch to another active session first."
        );
      }

      let rows: { res: string }[];
      try {
        rows = await tx.$queryRawUnsafe<{ res: string }[]>(
          "SELECT public.fn_delete_unused_academic_year($1, $2, $3)::text AS res",
          tenantId,
          schoolId,
          yearId
        );
      } catch (err: any) {
        if (err?.code === "23503" || (err?.code === "P2010" && err?.meta?.code === "23503")) {
          throw new ConflictException(
            `Cannot delete academic year '${existing.name}' because it is referenced by existing records. Archive or deactivate it instead.`
          );
        }
        throw err;
      }

      this.handleSafeDeleteFunctionResult("Academic Year", existing.name, rows[0]?.res);
      return { deleted: true, id: yearId };
    });
  }

  // -------------------------------------------------------------
  // ACADEMIC TERMS
  // -------------------------------------------------------------

  async getTerms(userId: string, schoolId: string, academicYearId?: string) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);
    return this.academicsRepo.getTerms(tenantId, schoolId, academicYearId);
  }

  async createTerm(userId: string, schoolId: string, dto: CreateAcademicTermDto) {
    const { tenantId } = await this.authorizeClassAdminMutation(userId, schoolId);

    // Validate that academic year belongs to this school and tenant
    const year = await this.academicsRepo.getAcademicYearById(dto.academicYearId);
    if (!year || year.schoolId !== schoolId || year.tenantId !== tenantId) {
      throw new BadRequestException("Academic Year does not belong to this school or organization");
    }
    if (year.status !== AcademicStatus.ACTIVE) {
      throw new BadRequestException("Cannot create a term under an archived or inactive academic year");
    }

    const start = new Date(dto.startDate);
    const end = new Date(dto.endDate);
    this.validateDateRange(start, end);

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
    const { tenantId } = await this.authorizeClassAdminMutation(userId, schoolId);
    const term = await db.academicTerm.findUnique({ where: { id: termId } });
    if (!term || term.schoolId !== schoolId || term.tenantId !== tenantId) {
      throw new NotFoundException("Term not found for this school");
    }
    return this.academicsRepo.setCurrentTerm(tenantId, schoolId, termId);
  }

  async updateTerm(userId: string, schoolId: string, termId: string, dto: UpdateAcademicTermDto) {
    const { tenantId } = await this.authorizeClassAdminMutation(userId, schoolId);

    const data: Record<string, any> = {};
    if (dto.name !== undefined) {
      const trimmed = dto.name.trim();
      if (!trimmed) throw new BadRequestException("Term name cannot be empty");
      data.name = trimmed;
    }
    if (dto.code !== undefined) {
      const trimmed = dto.code.trim();
      if (!trimmed) throw new BadRequestException("Term code cannot be empty");
      data.code = trimmed;
    }
    if (dto.startDate !== undefined) data.startDate = new Date(dto.startDate);
    if (dto.endDate !== undefined) data.endDate = new Date(dto.endDate);
    if (dto.status !== undefined) data.status = dto.status;

    if (Object.keys(data).length === 0) {
      throw new BadRequestException("At least one field must be provided for update");
    }

    try {
      return await db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT "id" FROM "academic_terms" WHERE "id" = ${termId} AND "schoolId" = ${schoolId} AND "tenantId" = ${tenantId} FOR UPDATE`;

        const existing = await tx.academicTerm.findFirst({
          where: { id: termId, tenantId, schoolId },
          include: { academicYear: { select: { id: true, status: true } } },
        });
        if (!existing) {
          throw new NotFoundException("Term not found for this school");
        }

        if (existing.isCurrent && dto.status !== undefined && dto.status !== AcademicStatus.ACTIVE) {
          throw new ConflictException(
            "Cannot archive or deactivate the current academic term. Activate another term first."
          );
        }

        if (dto.status === AcademicStatus.ACTIVE && existing.academicYear.status !== AcademicStatus.ACTIVE) {
          throw new BadRequestException(
            "Cannot reactivate a term while its parent academic year is archived or inactive."
          );
        }

        const nextStart = data.startDate ?? existing.startDate;
        const nextEnd = data.endDate ?? existing.endDate;
        this.validateDateRange(nextStart, nextEnd);

        return await tx.academicTerm.update({
          where: { id: existing.id },
          data,
          include: { academicYear: true },
        });
      });
    } catch (err: any) {
      if (err?.code === "P2002") {
        throw new ConflictException(
          `Term with code '${data.code ?? ""}' already exists in this Academic Year.`
        );
      }
      throw err;
    }
  }

  async deleteTerm(userId: string, schoolId: string, termId: string) {
    const { tenantId } = await this.authorizeClassAdminMutation(userId, schoolId);

    return await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT "id" FROM "academic_terms" WHERE "id" = ${termId} AND "schoolId" = ${schoolId} AND "tenantId" = ${tenantId} FOR UPDATE`;

      const existing = await tx.academicTerm.findFirst({
        where: { id: termId, tenantId, schoolId },
        select: { id: true, name: true, isCurrent: true },
      });
      if (!existing) {
        throw new NotFoundException("Term not found for this school");
      }
      if (existing.isCurrent) {
        throw new ConflictException(
          "Cannot delete the current academic term. Activate another term first."
        );
      }

      let rows: { res: string }[];
      try {
        rows = await tx.$queryRawUnsafe<{ res: string }[]>(
          "SELECT public.fn_delete_unused_academic_term($1, $2, $3)::text AS res",
          tenantId,
          schoolId,
          termId
        );
      } catch (err: any) {
        if (err?.code === "23503" || (err?.code === "P2010" && err?.meta?.code === "23503")) {
          throw new ConflictException(
            `Cannot delete academic term '${existing.name}' because it is referenced by existing records. Archive or deactivate it instead.`
          );
        }
        throw err;
      }

      this.handleSafeDeleteFunctionResult("Academic Term", existing.name, rows[0]?.res);
      return { deleted: true, id: termId };
    });
  }

  // -------------------------------------------------------------
  // CLASSES & ARMS
  // -------------------------------------------------------------

  async getClasses(userId: string, schoolId: string, status?: string) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);
    let parsedStatus: AcademicStatus | undefined;
    if (status) {
      if (!Object.values(AcademicStatus).includes(status as AcademicStatus)) {
        throw new BadRequestException("Invalid status filter. Must be ACTIVE, INACTIVE, or ARCHIVED.");
      }
      parsedStatus = status as AcademicStatus;
    }
    return this.academicsRepo.getClasses(tenantId, schoolId, parsedStatus);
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

  async getArms(userId: string, schoolId: string, classId?: string, status?: string) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);
    let parsedStatus: AcademicStatus | undefined;
    if (status) {
      if (!Object.values(AcademicStatus).includes(status as AcademicStatus)) {
        throw new BadRequestException("Invalid status filter. Must be ACTIVE, INACTIVE, or ARCHIVED.");
      }
      parsedStatus = status as AcademicStatus;
    }
    return this.academicsRepo.getArms(tenantId, schoolId, classId, parsedStatus);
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
      if (freshClass.status !== AcademicStatus.ACTIVE) {
        throw new BadRequestException(
          `Class '${freshClass.name}' is ${freshClass.status} and cannot accept new arms.`
        );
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

  async updateClass(userId: string, schoolId: string, classId: string, dto: UpdateClassDto) {
    const { tenantId } = await this.authorizeClassAdminMutation(userId, schoolId);

    const existing = await db.class.findFirst({
      where: { id: classId, tenantId, schoolId },
    });
    if (!existing) {
      throw new NotFoundException("Class not found for this school.");
    }

    const data: Record<string, any> = {};
    if (dto.name !== undefined) {
      const trimmed = dto.name.trim();
      if (!trimmed) throw new BadRequestException("Class name cannot be empty.");
      data.name = trimmed;
    }
    if (dto.code !== undefined) {
      const trimmed = dto.code.trim();
      if (!trimmed) throw new BadRequestException("Class code cannot be empty.");
      data.code = trimmed;
    }
    if (dto.displayOrder !== undefined) {
      data.displayOrder = dto.displayOrder;
    }
    if (dto.status !== undefined) {
      data.status = dto.status;
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException("No valid class fields provided for update.");
    }

    try {
      return await db.class.update({
        where: { id: classId },
        data,
        include: {
          arms: {
            include: { campus: true },
            orderBy: { name: "asc" },
          },
        },
      });
    } catch (err: any) {
      if (err?.code === "P2002") {
        throw new ConflictException(`Class with code '${data.code || existing.code}' already exists for this school.`);
      }
      throw err;
    }
  }

  async deleteClass(userId: string, schoolId: string, classId: string) {
    const { tenantId } = await this.authorizeClassAdminMutation(userId, schoolId);

    return await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT "id" FROM "classes" WHERE "id" = ${classId} AND "schoolId" = ${schoolId} AND "tenantId" = ${tenantId} FOR UPDATE`;

      const existing = await tx.class.findFirst({
        where: { id: classId, tenantId, schoolId },
        select: { id: true, name: true, code: true },
      });
      if (!existing) {
        throw new NotFoundException("Class not found for this school.");
      }

      const [
        arms,
        portalEligibility,
        enrollments,
        teacherAssignments,
        offerings,
        assessments,
        gradebookSubmissions,
        cbtExams,
        reportCardComments,
        attendanceRegisters,
        feeStructures,
        homeworkAssignments,
        timetableEntries,
        marketProducts,
      ] = await Promise.all([
        tx.classArm.count({ where: { tenantId, schoolId, classId } }),
        tx.portalEligibleClass.count({ where: { tenantId, schoolId, classId } }),
        tx.studentEnrollment.count({ where: { tenantId, schoolId, classId } }),
        tx.teacherSubjectAssignment.count({ where: { tenantId, schoolId, classId } }),
        tx.classSubjectOffering.count({ where: { tenantId, schoolId, classId } }),
        tx.assessmentComponent.count({ where: { tenantId, schoolId, classId } }),
        tx.gradebookSubmission.count({ where: { tenantId, schoolId, classId } }),
        tx.cBTExam.count({ where: { tenantId, schoolId, classId } }),
        tx.studentReportCardComment.count({ where: { tenantId, schoolId, classId } }),
        tx.attendanceRegister.count({ where: { tenantId, schoolId, classId } }),
        tx.finFeeStructure.count({ where: { tenantId, schoolId, classId } }),
        tx.homeworkAssignment.count({ where: { tenantId, schoolId, classId } }),
        tx.timetableAllocationEntry.count({ where: { tenantId, schoolId, classId } }),
        tx.marketProduct.count({ where: { tenantId, schoolId, targetClassId: classId } }),
      ]);

      const blockers: string[] = [];
      if (arms > 0) blockers.push(`class arms (${arms})`);
      if (enrollments > 0) blockers.push(`student enrollments (${enrollments})`);
      if (portalEligibility > 0) blockers.push(`portal eligible classes (${portalEligibility})`);
      if (teacherAssignments > 0) blockers.push(`teacher assignments (${teacherAssignments})`);
      if (offerings > 0) blockers.push(`curriculum offerings (${offerings})`);
      if (assessments > 0) blockers.push(`assessment components (${assessments})`);
      if (gradebookSubmissions > 0) blockers.push(`gradebook submissions (${gradebookSubmissions})`);
      if (cbtExams > 0) blockers.push(`CBT exams (${cbtExams})`);
      if (reportCardComments > 0) blockers.push(`report card comments (${reportCardComments})`);
      if (attendanceRegisters > 0) blockers.push(`attendance registers (${attendanceRegisters})`);
      if (feeStructures > 0) blockers.push(`fee structures (${feeStructures})`);
      if (homeworkAssignments > 0) blockers.push(`homework assignments (${homeworkAssignments})`);
      if (timetableEntries > 0) blockers.push(`timetable entries (${timetableEntries})`);
      if (marketProducts > 0) blockers.push(`marketplace products (${marketProducts})`);

      if (blockers.length > 0) {
        throw new ConflictException(
          `Cannot delete class '${existing.name}' because it is referenced by: ${blockers.join(", ")}. Archive or deactivate it instead.`
        );
      }

      let rows: { res: string }[];
      try {
        rows = await tx.$queryRawUnsafe<{ res: string }[]>(
          'SELECT public.fn_delete_unused_class($1, $2, $3)::text AS res',
          tenantId,
          schoolId,
          classId
        );
      } catch (err: any) {
        if (err?.code === "23503" || (err?.code === "P2010" && err?.meta?.code === "23503")) {
          throw new ConflictException(
            `Cannot delete class '${existing.name}' because it is referenced by existing records. Archive or deactivate it instead.`
          );
        }
        throw err;
      }

      const res = rows[0]?.res;
      if (res === "NOT_FOUND") {
        throw new NotFoundException("Class not found for this school");
      }
      if (res?.startsWith("CONFLICT:")) {
        const detail = res.slice("CONFLICT:".length).trim();
        throw new ConflictException(
          `Cannot delete class '${existing.name}' because it is referenced by: ${detail}. Archive or deactivate it instead.`
        );
      }
      if (res !== "DELETED") {
        throw new ConflictException(
          `Cannot delete class '${existing.name}' because it is still referenced. Archive or deactivate it instead.`
        );
      }

      return { deleted: true, id: classId };
    });
  }

  async updateArm(userId: string, schoolId: string, armId: string, dto: UpdateClassArmDto) {
    const { tenantId } = await this.authorizeClassAdminMutation(userId, schoolId);

    const existing = await db.classArm.findFirst({
      where: { id: armId, tenantId, schoolId },
    });
    if (!existing) {
      throw new NotFoundException("Class arm not found for this school.");
    }

    const data: Record<string, any> = {};
    if (dto.name !== undefined) {
      const trimmed = dto.name.trim();
      if (!trimmed) throw new BadRequestException("Arm name cannot be empty.");
      data.name = trimmed;
    }
    if (dto.code !== undefined) {
      const trimmed = dto.code.trim();
      if (!trimmed) throw new BadRequestException("Arm code cannot be empty.");
      data.code = trimmed;
    }
    if (dto.capacity !== undefined) {
      data.capacity = dto.capacity;
    }
    if (dto.campusId !== undefined) {
      if (dto.campusId) {
        const campus = await db.campus.findFirst({
          where: { id: dto.campusId, tenantId, schoolId },
          select: { id: true },
        });
        if (!campus) {
          throw new BadRequestException("Campus does not belong to this school or organization.");
        }
        data.campusId = campus.id;
      } else {
        data.campusId = null;
      }
    }
    if (dto.status !== undefined) {
      data.status = dto.status;
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException("No valid class arm fields provided for update.");
    }

    try {
      return await db.classArm.update({
        where: { id: armId },
        data,
        include: { class: true, campus: true },
      });
    } catch (err: any) {
      if (err?.code === "P2002") {
        throw new ConflictException(`Class arm with code '${data.code || existing.code}' already exists in this class.`);
      }
      throw err;
    }
  }

  async deleteArm(userId: string, schoolId: string, armId: string) {
    const { tenantId } = await this.authorizeClassAdminMutation(userId, schoolId);

    return await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT "id" FROM "class_arms" WHERE "id" = ${armId} AND "schoolId" = ${schoolId} AND "tenantId" = ${tenantId} FOR UPDATE`;

      const existing = await tx.classArm.findFirst({
        where: { id: armId, tenantId, schoolId },
        select: { id: true, name: true, code: true },
      });
      if (!existing) {
        throw new NotFoundException("Class arm not found for this school.");
      }

      const [
        enrollments,
        teacherAssignments,
        offerings,
        assessments,
        gradebookSubmissions,
        cbtExams,
        reportCardComments,
        attendanceRegisters,
        feeStructures,
        homeworkAssignments,
        timetableEntries,
      ] = await Promise.all([
        tx.studentEnrollment.count({ where: { tenantId, schoolId, classArmId: armId } }),
        tx.teacherSubjectAssignment.count({ where: { tenantId, schoolId, classArmId: armId } }),
        tx.classSubjectOffering.count({ where: { tenantId, schoolId, classArmId: armId } }),
        tx.assessmentComponent.count({ where: { tenantId, schoolId, classArmId: armId } }),
        tx.gradebookSubmission.count({ where: { tenantId, schoolId, classArmId: armId } }),
        tx.cBTExam.count({ where: { tenantId, schoolId, classArmId: armId } }),
        tx.studentReportCardComment.count({ where: { tenantId, schoolId, classArmId: armId } }),
        tx.attendanceRegister.count({ where: { tenantId, schoolId, classArmId: armId } }),
        tx.finFeeStructure.count({ where: { tenantId, schoolId, classArmId: armId } }),
        tx.homeworkAssignment.count({ where: { tenantId, schoolId, classArmId: armId } }),
        tx.timetableAllocationEntry.count({ where: { tenantId, schoolId, classArmId: armId } }),
      ]);

      const blockers: string[] = [];
      if (enrollments > 0) blockers.push(`student enrollments (${enrollments})`);
      if (teacherAssignments > 0) blockers.push(`teacher assignments (${teacherAssignments})`);
      if (offerings > 0) blockers.push(`curriculum offerings (${offerings})`);
      if (assessments > 0) blockers.push(`assessment components (${assessments})`);
      if (gradebookSubmissions > 0) blockers.push(`gradebook submissions (${gradebookSubmissions})`);
      if (cbtExams > 0) blockers.push(`CBT exams (${cbtExams})`);
      if (reportCardComments > 0) blockers.push(`report card comments (${reportCardComments})`);
      if (attendanceRegisters > 0) blockers.push(`attendance registers (${attendanceRegisters})`);
      if (feeStructures > 0) blockers.push(`fee structures (${feeStructures})`);
      if (homeworkAssignments > 0) blockers.push(`homework assignments (${homeworkAssignments})`);
      if (timetableEntries > 0) blockers.push(`timetable entries (${timetableEntries})`);

      if (blockers.length > 0) {
        throw new ConflictException(
          `Cannot delete arm '${existing.name}' because it is referenced by: ${blockers.join(", ")}. Archive or deactivate it instead.`
        );
      }

      let rows: { res: string }[];
      try {
        rows = await tx.$queryRawUnsafe<{ res: string }[]>(
          'SELECT public.fn_delete_unused_class_arm($1, $2, $3)::text AS res',
          tenantId,
          schoolId,
          armId
        );
      } catch (err: any) {
        if (err?.code === "23503" || (err?.code === "P2010" && err?.meta?.code === "23503")) {
          throw new ConflictException(
            `Cannot delete arm '${existing.name}' because it is referenced by existing records. Archive or deactivate it instead.`
          );
        }
        throw err;
      }

      const res = rows[0]?.res;
      if (res === "NOT_FOUND") {
        throw new NotFoundException("Class arm not found for this school");
      }
      if (res?.startsWith("CONFLICT:")) {
        const detail = res.slice("CONFLICT:".length).trim();
        throw new ConflictException(
          `Cannot delete arm '${existing.name}' because it is referenced by: ${detail}. Archive or deactivate it instead.`
        );
      }
      if (res !== "DELETED") {
        throw new ConflictException(
          `Cannot delete arm '${existing.name}' because it is still referenced. Archive or deactivate it instead.`
        );
      }

      return { deleted: true, id: armId };
    });
  }

  // -------------------------------------------------------------
  // CAMPUSES
  // -------------------------------------------------------------

  async getCampuses(userId: string, schoolId: string) {
    const { tenantId } = await this.authorizeSchoolAccess(userId, schoolId);
    return this.academicsRepo.getCampuses(tenantId, schoolId);
  }

  async getCampusById(userId: string, schoolId: string, campusId: string) {
    const { tenantId, user } = await this.authorizeSchoolAccess(userId, schoolId);

    // Enforce campus isolation for campus-restricted staff
    if (user.platformRole !== PlatformRole.SUPER_ADMIN) {
      const hasSchoolWide = await db.userSchoolAccess.findFirst({
        where: { userId: user.id, schoolId, campusId: null, status: "ACTIVE" },
      });
      if (!hasSchoolWide) {
        const hasThisCampus = await db.userSchoolAccess.findFirst({
          where: { userId: user.id, schoolId, campusId, status: "ACTIVE" },
        });
        if (!hasThisCampus) {
          throw new ForbiddenException("Unauthorized: You do not have authorization to view this campus");
        }
      }
    }

    const campus = await this.academicsRepo.getCampusById(tenantId, schoolId, campusId);
    if (!campus) {
      throw new NotFoundException("Campus not found for this school");
    }

    // Retrieve school-level branding to provide clear institutional contact distinction
    const schoolBranding = await db.schoolBranding.findFirst({
      where: { schoolId, tenantId },
      select: {
        address: true,
        city: true,
        state: true,
        country: true,
        phone: true,
        email: true,
        website: true,
        motto: true,
      },
    });

    return {
      ...campus,
      institutionalContact: schoolBranding || null,
    };
  }

  async createCampus(userId: string, schoolId: string, dto: CreateCampusDto) {
    const { tenantId, user } = await this.authorizeSchoolAccess(userId, schoolId);

    if (user.platformRole !== PlatformRole.SUPER_ADMIN) {
      const hasSchoolWide = await db.userSchoolAccess.findFirst({
        where: { userId: user.id, schoolId, campusId: null, status: "ACTIVE" },
      });
      if (!hasSchoolWide) {
        throw new ForbiddenException("Unauthorized: Only central administrators with school-wide authority can create campuses");
      }
    }

    try {
      return await this.academicsRepo.createCampus(tenantId, schoolId, dto);
    } catch (err: any) {
      if (err.code === "P2002") {
        throw new BadRequestException(`Campus with code '${dto.code}' already exists for this school`);
      }
      throw err;
    }
  }

  async updateCampus(userId: string, schoolId: string, campusId: string, dto: UpdateCampusDto) {
    const { tenantId, user } = await this.authorizeSchoolAccess(userId, schoolId);

    // Only school/tenant-wide administrators can modify campus configuration
    if (user.platformRole !== PlatformRole.SUPER_ADMIN) {
      const hasSchoolWide = await db.userSchoolAccess.findFirst({
        where: { userId: user.id, schoolId, campusId: null, status: "ACTIVE" },
      });
      if (!hasSchoolWide) {
        throw new ForbiddenException("Unauthorized: Campus-restricted administrators cannot modify campus configuration or boundaries");
      }
    }

    const existing = await db.campus.findFirst({
      where: { id: campusId, schoolId, tenantId },
    });
    if (!existing) {
      throw new NotFoundException("Campus not found for this school");
    }

    if (dto.code && dto.code.trim().toUpperCase() !== existing.code) {
      const duplicate = await db.campus.findFirst({
        where: { schoolId, code: dto.code.trim().toUpperCase(), id: { not: campusId } },
      });
      if (duplicate) {
        throw new BadRequestException(`Campus with code '${dto.code}' already exists for this school`);
      }
    }

    return this.academicsRepo.updateCampus(tenantId, schoolId, campusId, dto);
  }

  async getCampusUsers(userId: string, schoolId: string, campusId: string) {
    const { tenantId, user } = await this.authorizeSchoolAccess(userId, schoolId);

    if (user.platformRole !== PlatformRole.SUPER_ADMIN) {
      const hasSchoolWide = await db.userSchoolAccess.findFirst({
        where: { userId: user.id, schoolId, campusId: null, status: "ACTIVE" },
      });
      if (!hasSchoolWide) {
        const hasThisCampus = await db.userSchoolAccess.findFirst({
          where: { userId: user.id, schoolId, campusId, status: "ACTIVE" },
        });
        if (!hasThisCampus) {
          throw new ForbiddenException("Unauthorized: You do not have authorization to view this campus");
        }
      }
    }

    const campus = await db.campus.findFirst({
      where: { id: campusId, schoolId, tenantId },
    });
    if (!campus) {
      throw new NotFoundException("Campus not found for this school");
    }

    return this.academicsRepo.getEligibleCampusUsers(tenantId, schoolId, campusId);
  }

  async assignCampusUser(
    userId: string,
    schoolId: string,
    campusId: string,
    targetUserId: string,
    roleCode?: string
  ) {
    const { tenantId, user } = await this.authorizeSchoolAccess(userId, schoolId);

    // Only central administrators with school-wide authority can appoint campus administrators
    if (user.platformRole !== PlatformRole.SUPER_ADMIN) {
      const hasSchoolWide = await db.userSchoolAccess.findFirst({
        where: { userId: user.id, schoolId, campusId: null, status: "ACTIVE" },
      });
      if (!hasSchoolWide) {
        throw new ForbiddenException("Unauthorized: Only central administrators with school-wide authority can appoint or manage campus access");
      }
    }

    const campus = await db.campus.findFirst({
      where: { id: campusId, schoolId, tenantId },
    });
    if (!campus) {
      throw new NotFoundException("Campus not found for this school");
    }

    // Verify target user is active member of this organization
    const membership = await db.tenantMembership.findFirst({
      where: { tenantId, userId: targetUserId, status: "ACTIVE" },
      include: {
        user: true,
        roleAssignments: {
          include: { role: true },
        },
      },
    });
    if (!membership) {
      throw new BadRequestException("Target user is not an active member of this organization");
    }

    // Protect existing central administrators from silent downgrade
    const targetRoles = extractRolesForSchool(membership.roleAssignments, schoolId, tenantId);
    const existingSchoolWide = await db.userSchoolAccess.findFirst({
      where: { tenantId, schoolId, userId: targetUserId, campusId: null, status: "ACTIVE" },
    });

    const isCentralAdmin =
      membership.user.platformRole === PlatformRole.SUPER_ADMIN ||
      targetRoles.includes("TENANT_ADMIN") ||
      targetRoles.includes("SCHOOL_ADMIN") ||
      targetRoles.includes("SUPER_ADMIN") ||
      !!existingSchoolWide;

    if (isCentralAdmin) {
      throw new BadRequestException(
        "Ineligible target: This user is already a central administrator with school-wide authority. Central administrators retain unrestricted access across all campuses and cannot be restricted to an individual campus."
      );
    }

    return this.academicsRepo.assignCampusUser(tenantId, schoolId, campusId, targetUserId, roleCode);
  }

  async revokeCampusUser(userId: string, schoolId: string, campusId: string, targetUserId: string) {
    const { tenantId, user } = await this.authorizeSchoolAccess(userId, schoolId);

    // Only central administrators with school-wide authority can revoke campus appointments
    if (user.platformRole !== PlatformRole.SUPER_ADMIN) {
      const hasSchoolWide = await db.userSchoolAccess.findFirst({
        where: { userId: user.id, schoolId, campusId: null, status: "ACTIVE" },
      });
      if (!hasSchoolWide) {
        throw new ForbiddenException("Unauthorized: Only central administrators with school-wide authority can revoke campus access");
      }
    }

    const campus = await db.campus.findFirst({
      where: { id: campusId, schoolId, tenantId },
    });
    if (!campus) {
      throw new NotFoundException("Campus not found for this school");
    }

    return this.academicsRepo.revokeCampusUser(tenantId, schoolId, campusId, targetUserId);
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

