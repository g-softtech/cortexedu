import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  ConflictException,
  MethodNotAllowedException,
} from "@nestjs/common";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import {
  PlatformRole,
  OfferingType,
  OfferingStatus,
  SubjectStatus,
  SubjectGroupStatus,
  AcademicStatus,
} from "@schoolos/database";
import {
  ClassCurriculumRepository,
  ClassOfferingFilter,
} from "../repositories/class-curriculum.repository.js";
import {
  CreateClassSubjectOfferingDto,
  UpdateClassSubjectOfferingDto,
  ClassSubjectOfferingQueryDto,
  ReconciliationReportQueryDto,
} from "../dto/class-curriculum.dto.js";

export interface ResolvedCurriculumContext {
  tenantId: string;
  school: any;
  isCampusRestricted: boolean;
  authorizedCampusId: string | null;
  role: string;
  userId: string;
}

@Injectable()
export class ClassCurriculumService {
  constructor(private readonly repo: ClassCurriculumRepository) {}

  async resolveContext(
    userId: string,
    schoolId: string,
    requireAdmin: boolean = true
  ): Promise<ResolvedCurriculumContext> {
    const user = await this.repo.client.user.findUnique({
      where: { id: userId },
      include: {
        tenantMemberships: {
          where: { status: "ACTIVE" },
          include: {
            roleAssignments: {
              include: {
                role: true,
              },
            },
          },
        },
        schoolAccess: {
          where: { status: "ACTIVE" },
          include: { school: true, campus: true },
        },
      },
    });

    if (!user || user.isSuspended || !user.isActive) {
      throw new ForbiddenException("Authenticated identity not found or suspended");
    }

    const school = await this.repo.client.school.findUnique({
      where: { id: schoolId },
      include: { campuses: true },
    });
    if (!school) {
      throw new NotFoundException("School not found");
    }

    // Platform Super Admin
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      return {
        tenantId: school.tenantId,
        school,
        isCampusRestricted: false,
        authorizedCampusId: null,
        role: "SUPER_ADMIN",
        userId,
      };
    }

    // Tenant Membership check
    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to this organization");
    }

    const roles = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);

    // Tenant Admin
    if (roles.includes("TENANT_ADMIN")) {
      return {
        tenantId: school.tenantId,
        school,
        isCampusRestricted: false,
        authorizedCampusId: null,
        role: "TENANT_ADMIN",
        userId,
      };
    }

    // School Access check
    const access = user.schoolAccess.find((sa) => sa.schoolId === schoolId);
    if (!access) {
      throw new ForbiddenException("User does not have access to this school");
    }

    const isSchoolAdmin = roles.includes("SCHOOL_ADMIN");
    const isTeacher = roles.includes("TEACHER");

    if (requireAdmin) {
      if (!isSchoolAdmin) {
        throw new ForbiddenException("Administrative privileges required for this action");
      }
    } else {
      if (!isSchoolAdmin && !isTeacher) {
        throw new ForbiddenException("Insufficient privileges to view curriculum offerings");
      }
    }

    const isCampusRestricted = access.campusId !== null;

    return {
      tenantId: school.tenantId,
      school,
      isCampusRestricted,
      authorizedCampusId: access.campusId,
      role: isSchoolAdmin ? "SCHOOL_ADMIN" : isTeacher ? "TEACHER" : roles[0] || "USER",
      userId,
    };
  }

  async getOfferings(userId: string, schoolId: string, query: ClassSubjectOfferingQueryDto) {
    const auth = await this.resolveContext(userId, schoolId, false);

    // If user is teacher, filter to their classes
    if (auth.role === "TEACHER") {
      return this.getTeacherOfferings(auth, schoolId, query);
    }

    let targetCampusId: string | undefined = undefined;
    if (query.campusId) {
      if (auth.isCampusRestricted && query.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot access offerings for a campus outside your authorized jurisdiction");
      }
      const campusExists = await this.repo.client.campus.findFirst({
        where: { id: query.campusId, tenantId: auth.tenantId, schoolId },
      });
      if (!campusExists) {
        throw new BadRequestException("Campus does not belong to the target school");
      }
      targetCampusId = query.campusId;
    } else if (auth.isCampusRestricted) {
      targetCampusId = auth.authorizedCampusId!;
    }

    const filter: ClassOfferingFilter = {
      tenantId: auth.tenantId,
      schoolId,
      academicYearId: query.academicYearId,
      classId: query.classId,
      classArmId: query.classArmId,
      subjectId: query.subjectId,
      subjectGroupId: query.subjectGroupId,
      offeringType: query.offeringType as OfferingType,
      status: query.status as OfferingStatus,
      campusId: targetCampusId,
      page: query.page,
      limit: query.limit,
    };

    const result = await this.repo.findMany(filter);

    // Compute cohort summary and advisory workload
    const workloadAdvisory = this.computeWorkloadAdvisory(result.items);

    return {
      ...result,
      summary: workloadAdvisory,
    };
  }

  async getOfferingById(userId: string, schoolId: string, id: string) {
    const auth = await this.resolveContext(userId, schoolId, false);
    const offering = await this.repo.findById(auth.tenantId, schoolId, id);
    if (!offering) {
      throw new NotFoundException("Class subject offering not found");
    }

    // Campus-restricted admin check
    if (auth.isCampusRestricted) {
      if (offering.classArmId && offering.classArm?.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Offering belongs to a campus outside your authorized jurisdiction");
      }
      if (!offering.classArmId) {
        const armCampuses = offering.class.arms.map((a: any) => a.campusId);
        if (!armCampuses.includes(auth.authorizedCampusId)) {
          throw new ForbiddenException("Class-wide offering does not cover your authorized campus");
        }
      }
    }

    // Teacher check: teachers can only view ACTIVE offerings for cohorts they are assigned to instruct
    if (auth.role === "TEACHER") {
      if (offering.status !== OfferingStatus.ACTIVE) {
        throw new NotFoundException("Class subject offering not found");
      }
      const staff = await this.repo.client.staffProfile.findFirst({
        where: {
          userId: auth.userId,
          tenantId: auth.tenantId,
          schoolId,
          status: "ACTIVE",
        },
      });
      if (!staff) {
        throw new ForbiddenException("Teachers may only view offerings for classes they are assigned to instruct");
      }
      const hasAssignment = await this.repo.client.teacherSubjectAssignment.findFirst({
        where: {
          tenantId: auth.tenantId,
          schoolId,
          staffProfileId: staff.id,
          classId: offering.classId,
          status: "ACTIVE",
          OR: [
            { classArmId: null },
            ...(offering.classArmId ? [{ classArmId: offering.classArmId }] : []),
          ],
        },
      });
      if (!hasAssignment) {
        throw new ForbiddenException("Teachers may only view offerings for classes they are assigned to instruct");
      }
    }

    return offering;
  }

  async getMyOfferings(userId: string, schoolId: string, academicYearId?: string) {
    const auth = await this.resolveContext(userId, schoolId, false);
    return this.getTeacherOfferings(auth, schoolId, { academicYearId });
  }

  private async getTeacherOfferings(auth: ResolvedCurriculumContext, schoolId: string, query: ClassSubjectOfferingQueryDto) {
    // Find teacher's staff profile
    const staff = await this.repo.client.staffProfile.findFirst({
      where: {
        userId: auth.userId,
        tenantId: auth.tenantId,
        schoolId,
        status: "ACTIVE",
      },
    });

    if (!staff) {
      return {
        items: [],
        total: 0,
        page: 1,
        limit: 50,
        totalPages: 1,
        summary: { totalCompulsoryPeriods: 0, exceedsGuideline: false },
      };
    }

    // Find classes and arms where teacher holds active assignments
    const assignments = await this.repo.client.teacherSubjectAssignment.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId,
        staffProfileId: staff.id,
        status: "ACTIVE",
        ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
      },
      select: {
        classId: true,
        classArmId: true,
        subjectId: true,
      },
    });

    if (assignments.length === 0) {
      return {
        items: [],
        total: 0,
        page: 1,
        limit: 50,
        totalPages: 1,
        summary: { totalCompulsoryPeriods: 0, exceedsGuideline: false },
      };
    }

    const assignedClassIds = Array.from(new Set(assignments.map((a) => a.classId)));
    const assignedArmIds = Array.from(new Set(assignments.filter((a) => a.classArmId).map((a) => a.classArmId!)));

    const where: any = {
      tenantId: auth.tenantId,
      schoolId,
      status: OfferingStatus.ACTIVE,
      classId: { in: assignedClassIds },
      OR: [
        { classArmId: null }, // Class-wide offerings for assigned classes
        { classArmId: { in: assignedArmIds } }, // Arm-specific offerings
      ],
    };

    if (query.academicYearId) {
      where.academicYearId = query.academicYearId;
    }

    const items = await this.repo.client.classSubjectOffering.findMany({
      where,
      orderBy: [{ classId: "asc" }, { subjectId: "asc" }],
      include: {
        academicYear: true,
        class: {
          include: {
            arms: {
              include: { campus: true },
            },
          },
        },
        classArm: {
          include: { campus: true },
        },
        subject: true,
        subjectGroup: true,
      },
    });

    return {
      items,
      total: items.length,
      page: 1,
      limit: items.length || 50,
      totalPages: 1,
      summary: this.computeWorkloadAdvisory(items),
    };
  }

  async createOffering(userId: string, schoolId: string, dto: CreateClassSubjectOfferingDto) {
    const auth = await this.resolveContext(userId, schoolId, true);

    // 1. Validate periodsPerWeek is positive integer within bounds
    if (!Number.isInteger(dto.periodsPerWeek) || dto.periodsPerWeek < 1) {
      throw new BadRequestException("periodsPerWeek must be a positive integer of at least 1");
    }
    if (dto.periodsPerWeek > 2147483647) {
      throw new BadRequestException("periodsPerWeek exceeds integer storage capacity");
    }

    // 2. Pre-transaction entity validation
    const [academicYear, classEntity, subject] = await Promise.all([
      this.repo.client.academicYear.findFirst({
        where: { id: dto.academicYearId, tenantId: auth.tenantId, schoolId },
      }),
      this.repo.client.class.findFirst({
        where: { id: dto.classId, tenantId: auth.tenantId, schoolId },
        include: {
          arms: {
            include: { campus: true },
          },
        },
      }),
      this.repo.client.subject.findFirst({
        where: { id: dto.subjectId, tenantId: auth.tenantId, schoolId },
      }),
    ]);

    if (!academicYear) {
      throw new BadRequestException("Referenced AcademicYear not found in this school");
    }
    if (academicYear.status !== AcademicStatus.ACTIVE) {
      throw new BadRequestException("Referenced AcademicYear is not active");
    }

    if (!classEntity) {
      throw new BadRequestException("Referenced Class not found in this school");
    }
    if (classEntity.status !== AcademicStatus.ACTIVE) {
      throw new BadRequestException("Referenced Class is not active");
    }

    if (!subject) {
      throw new BadRequestException("Referenced Subject not found in this school");
    }
    if (subject.status !== SubjectStatus.ACTIVE) {
      throw new BadRequestException("Referenced Subject is archived");
    }

    // SubjectGroup check if provided
    if (dto.subjectGroupId) {
      const group = await this.repo.client.subjectGroup.findFirst({
        where: { id: dto.subjectGroupId, tenantId: auth.tenantId, schoolId },
      });
      if (!group) {
        throw new BadRequestException("Referenced SubjectGroup not found in this school");
      }
      if (group.status !== SubjectGroupStatus.ACTIVE) {
        throw new BadRequestException("Referenced SubjectGroup is archived");
      }
    }

    // Topology & Arm validation
    const isSingleCampus = auth.school.campuses.length <= 1;

    let targetArm: any = null;
    if (dto.classArmId) {
      targetArm = classEntity.arms.find((a: any) => a.id === dto.classArmId);
      if (!targetArm) {
        throw new BadRequestException("Referenced ClassArm does not belong to the specified class");
      }
      if (targetArm.status !== AcademicStatus.ACTIVE) {
        throw new BadRequestException("Referenced ClassArm is not active");
      }

      // Campus-restricted admin check
      if (auth.isCampusRestricted && targetArm.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot create offering for an arm stationed on a different campus");
      }

      if (!isSingleCampus && !targetArm.campusId) {
        throw new BadRequestException("Class arm must have an assigned campus station in a multi-campus school");
      }
    } else {
      // Class-wide requested
      if (auth.isCampusRestricted) {
        throw new ForbiddenException("Campus-restricted administrators cannot create class-wide offerings");
      }

      if (!isSingleCampus) {
        // Multi-campus school
        if (classEntity.arms.length === 0) {
          throw new BadRequestException(
            "In a multi-campus school, class arms with assigned campuses must be configured before curriculum offerings can be established."
          );
        }

        const armsWithoutCampus = classEntity.arms.filter((a: any) => !a.campusId);
        if (armsWithoutCampus.length > 0) {
          throw new BadRequestException("Class arm campus coverage is incomplete in a multi-campus school");
        }

        const distinctCampusIds = Array.from(new Set(classEntity.arms.map((a: any) => a.campusId)));
        if (distinctCampusIds.length > 1) {
          throw new BadRequestException("Class arms span multiple campuses; offerings must be arm-specific");
        }
      }
    }

    // 3. Interactive Transaction with Parent Class Row Mutex
    try {
      return await this.repo.client.$transaction(async (tx) => {
        // Acquire row lock on parent Class
        const locked = await this.repo.lockClassRow(tx, auth.tenantId, schoolId, dto.classId);
        if (!locked) {
          throw new NotFoundException("Target class not found for locking");
        }

        // Post-Lock Mutual Exclusion Re-check
        if (!dto.classArmId) {
          // In a multi-campus school, verify arms have not changed concurrently to span multiple campuses
          if (!isSingleCampus) {
            const freshArms = await tx.classArm.findMany({
              where: {
                tenantId: auth.tenantId,
                schoolId,
                classId: dto.classId,
                status: AcademicStatus.ACTIVE,
              },
            });
            if (freshArms.length === 0) {
              throw new BadRequestException(
                "In a multi-campus school, class arms with assigned campuses must be configured before curriculum offerings can be established."
              );
            }
            const distinctCampuses = Array.from(new Set(freshArms.filter((a: any) => a.campusId).map((a: any) => a.campusId)));
            if (distinctCampuses.length > 1) {
              throw new BadRequestException("Class arms span multiple campuses; offerings must be arm-specific");
            }
          }

          // Class-wide requested: re-check that ZERO active arm-specific offerings exist
          const armConflictCount = await tx.classSubjectOffering.count({
            where: {
              tenantId: auth.tenantId,
              schoolId,
              academicYearId: dto.academicYearId,
              classId: dto.classId,
              subjectId: dto.subjectId,
              classArmId: { not: null },
              status: OfferingStatus.ACTIVE,
            },
          });

          if (armConflictCount > 0) {
            throw new ConflictException(
              "Active arm-specific offerings already exist for this subject. Class-wide and arm-specific offerings are mutually exclusive."
            );
          }

          // Check if active class-wide duplicate already exists
          const existingCw = await tx.classSubjectOffering.findFirst({
            where: {
              tenantId: auth.tenantId,
              schoolId,
              academicYearId: dto.academicYearId,
              classId: dto.classId,
              subjectId: dto.subjectId,
              classArmId: null,
              status: OfferingStatus.ACTIVE,
            },
          });
          if (existingCw) {
            throw new ConflictException("An active class-wide offering already covers this subject for this class.");
          }
        } else {
          // Arm-specific requested: re-check that ZERO active class-wide offerings exist
          const cwConflictCount = await tx.classSubjectOffering.count({
            where: {
              tenantId: auth.tenantId,
              schoolId,
              academicYearId: dto.academicYearId,
              classId: dto.classId,
              subjectId: dto.subjectId,
              classArmId: null,
              status: OfferingStatus.ACTIVE,
            },
          });

          if (cwConflictCount > 0) {
            throw new ConflictException(
              "An active class-wide offering already covers this subject for this class. Class-wide and arm-specific offerings are mutually exclusive."
            );
          }

          // Check if active arm duplicate already exists
          const existingArm = await tx.classSubjectOffering.findFirst({
            where: {
              tenantId: auth.tenantId,
              schoolId,
              academicYearId: dto.academicYearId,
              classId: dto.classId,
              classArmId: dto.classArmId,
              subjectId: dto.subjectId,
              status: OfferingStatus.ACTIVE,
            },
          });
          if (existingArm) {
            throw new ConflictException("An active offering for this subject already exists for this arm.");
          }
        }

        // Insert new offering
        return await this.repo.create(tx, {
          tenantId: auth.tenantId,
          schoolId,
          academicYearId: dto.academicYearId,
          classId: dto.classId,
          classArmId: dto.classArmId || null,
          subjectId: dto.subjectId,
          subjectGroupId: dto.subjectGroupId || null,
          offeringType: dto.offeringType || OfferingType.COMPULSORY,
          periodsPerWeek: dto.periodsPerWeek,
          notes: dto.notes?.trim(),
        });
      });
    } catch (err: any) {
      if (err.code === "P2002" || err.code === "23505") {
        throw new ConflictException("An active offering for this subject already exists in this scope.");
      }
      throw err;
    }
  }

  async updateOffering(userId: string, schoolId: string, id: string, dto: UpdateClassSubjectOfferingDto) {
    const auth = await this.resolveContext(userId, schoolId, true);

    const existing = await this.repo.findById(auth.tenantId, schoolId, id);
    if (!existing) {
      throw new NotFoundException("Class subject offering not found");
    }

    // Campus-restricted admin check
    if (auth.isCampusRestricted) {
      if (existing.classArmId && existing.classArm?.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot update an offering on a different campus");
      }
      if (!existing.classArmId) {
        throw new ForbiddenException("Campus-restricted administrators cannot update class-wide offerings");
      }
    }

    if (dto.periodsPerWeek !== undefined) {
      if (!Number.isInteger(dto.periodsPerWeek) || dto.periodsPerWeek < 1) {
        throw new BadRequestException("periodsPerWeek must be a positive integer of at least 1");
      }
      if (dto.periodsPerWeek > 2147483647) {
        throw new BadRequestException("periodsPerWeek exceeds integer storage capacity");
      }
    }

    // SubjectGroup check if changing
    if (dto.subjectGroupId !== undefined && dto.subjectGroupId !== null) {
      const group = await this.repo.client.subjectGroup.findFirst({
        where: { id: dto.subjectGroupId, tenantId: auth.tenantId, schoolId },
      });
      if (!group) {
        throw new BadRequestException("Referenced SubjectGroup not found in this school");
      }
      if (group.status !== SubjectGroupStatus.ACTIVE) {
        throw new BadRequestException("Referenced SubjectGroup is archived");
      }
    }

    const data: any = {};
    if (dto.subjectGroupId !== undefined) {
      data.subjectGroupId = dto.subjectGroupId;
    }
    if (dto.offeringType !== undefined) {
      data.offeringType = dto.offeringType;
    }
    if (dto.periodsPerWeek !== undefined) {
      data.periodsPerWeek = dto.periodsPerWeek;
    }
    if (dto.notes !== undefined) {
      data.notes = dto.notes?.trim() || null;
    }

    // Mutex locking inside transaction to ensure concurrency safety
    return await this.repo.client.$transaction(async (tx) => {
      await this.repo.lockClassRow(tx, auth.tenantId, schoolId, existing.classId);
      return await this.repo.update(tx, id, data);
    });
  }

  async deactivateOffering(userId: string, schoolId: string, id: string) {
    const auth = await this.resolveContext(userId, schoolId, true);

    const existing = await this.repo.findById(auth.tenantId, schoolId, id);
    if (!existing) {
      throw new NotFoundException("Class subject offering not found");
    }

    // Campus-restricted admin check
    if (auth.isCampusRestricted) {
      if (existing.classArmId && existing.classArm?.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot deactivate an offering on a different campus");
      }
      if (!existing.classArmId) {
        throw new ForbiddenException("Campus-restricted administrators cannot deactivate class-wide offerings");
      }
    }

    if (existing.status === OfferingStatus.INACTIVE) {
      return existing;
    }

    return await this.repo.client.$transaction(async (tx) => {
      await this.repo.lockClassRow(tx, auth.tenantId, schoolId, existing.classId);
      return await this.repo.update(tx, id, { status: OfferingStatus.INACTIVE });
    });
  }

  async reactivateOffering(userId: string, schoolId: string, id: string) {
    const auth = await this.resolveContext(userId, schoolId, true);

    const existing = await this.repo.findById(auth.tenantId, schoolId, id);
    if (!existing) {
      throw new NotFoundException("Class subject offering not found");
    }

    if (existing.status === OfferingStatus.ACTIVE) {
      return existing;
    }

    // Campus-restricted admin check
    if (auth.isCampusRestricted) {
      if (existing.classArmId && existing.classArm?.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot reactivate an offering on a different campus");
      }
      if (!existing.classArmId) {
        throw new ForbiddenException("Campus-restricted administrators cannot reactivate class-wide offerings");
      }
    }

    // 1. Structural revalidation
    if (existing.subject.status !== SubjectStatus.ACTIVE) {
      throw new BadRequestException("Cannot reactivate offering: referenced Subject is archived");
    }
    if (existing.academicYear.status !== AcademicStatus.ACTIVE) {
      throw new BadRequestException("Cannot reactivate offering: referenced AcademicYear is not active");
    }
    if (existing.class.status !== AcademicStatus.ACTIVE) {
      throw new BadRequestException("Cannot reactivate offering: referenced Class is not active");
    }

    if (existing.classArmId) {
      if (!existing.classArm || existing.classArm.status !== AcademicStatus.ACTIVE) {
        throw new BadRequestException("Cannot reactivate offering: referenced ClassArm is not active");
      }
    }

    if (existing.subjectGroupId && existing.subjectGroup) {
      if (existing.subjectGroup.status !== SubjectGroupStatus.ACTIVE) {
        throw new BadRequestException("Cannot reactivate offering: referenced SubjectGroup is archived");
      }
    }

    // 2. Campus topology check
    const isSingleCampus = auth.school.campuses.length <= 1;
    if (!isSingleCampus) {
      if (!existing.classArmId) {
        // Class-wide: arms must not span multiple campuses
        const arms = existing.class.arms || [];
        if (arms.length === 0) {
          throw new BadRequestException(
            "In a multi-campus school, class arms with assigned campuses must be configured before curriculum offerings can be established."
          );
        }
        const distinctCampuses = Array.from(new Set(arms.map((a: any) => a.campusId)));
        if (distinctCampuses.length > 1) {
          throw new BadRequestException("Class arms span multiple campuses; offerings must be arm-specific");
        }
      } else {
        if (!existing.classArm?.campusId) {
          throw new BadRequestException("Class arm must have an assigned campus station in a multi-campus school");
        }
      }
    }

    // 3. Mutex locking & mutual exclusion conflict recheck
    try {
      return await this.repo.client.$transaction(async (tx) => {
        await this.repo.lockClassRow(tx, auth.tenantId, schoolId, existing.classId);

        if (!existing.classArmId) {
          // Reactivating class-wide: assert zero active arm-specific offerings
          const armConflictCount = await tx.classSubjectOffering.count({
            where: {
              tenantId: auth.tenantId,
              schoolId,
              academicYearId: existing.academicYearId,
              classId: existing.classId,
              subjectId: existing.subjectId,
              classArmId: { not: null },
              status: OfferingStatus.ACTIVE,
            },
          });
          if (armConflictCount > 0) {
            throw new ConflictException(
              "Active arm-specific offerings already exist for this subject. Class-wide and arm-specific offerings are mutually exclusive."
            );
          }

          // Check intra-scope duplicate
          const existingCw = await tx.classSubjectOffering.findFirst({
            where: {
              tenantId: auth.tenantId,
              schoolId,
              academicYearId: existing.academicYearId,
              classId: existing.classId,
              subjectId: existing.subjectId,
              classArmId: null,
              status: OfferingStatus.ACTIVE,
              id: { not: id },
            },
          });
          if (existingCw) {
            throw new ConflictException("An active class-wide offering already covers this subject for this class.");
          }
        } else {
          // Reactivating arm-specific: assert zero active class-wide offerings
          const cwConflictCount = await tx.classSubjectOffering.count({
            where: {
              tenantId: auth.tenantId,
              schoolId,
              academicYearId: existing.academicYearId,
              classId: existing.classId,
              subjectId: existing.subjectId,
              classArmId: null,
              status: OfferingStatus.ACTIVE,
            },
          });
          if (cwConflictCount > 0) {
            throw new ConflictException(
              "An active class-wide offering already covers this subject for this class. Class-wide and arm-specific offerings are mutually exclusive."
            );
          }

          // Check intra-scope duplicate
          const existingArm = await tx.classSubjectOffering.findFirst({
            where: {
              tenantId: auth.tenantId,
              schoolId,
              academicYearId: existing.academicYearId,
              classId: existing.classId,
              classArmId: existing.classArmId,
              subjectId: existing.subjectId,
              status: OfferingStatus.ACTIVE,
              id: { not: id },
            },
          });
          if (existingArm) {
            throw new ConflictException("An active offering for this subject already exists for this arm.");
          }
        }

        return await this.repo.update(tx, id, { status: OfferingStatus.ACTIVE });
      });
    } catch (err: any) {
      if (err.code === "P2002" || err.code === "23505") {
        throw new ConflictException("An active offering for this subject already exists in this scope.");
      }
      throw err;
    }
  }

  async deleteOffering(userId: string, schoolId: string, id: string) {
    throw new MethodNotAllowedException("Physical deletion of class subject offerings is prohibited. Use deactivate instead.");
  }

  /**
   * Generates the Curriculum Reconciliation Report cross-referencing demand and staffing
   */
  async getReconciliationReport(userId: string, schoolId: string, query: ReconciliationReportQueryDto) {
    const auth = await this.resolveContext(userId, schoolId, true);

    const { offerings, assignments, school } = await this.repo.getReconciliationDataset(
      auth.tenantId,
      schoolId,
      query.academicYearId,
      query.classId
    );

    const isSingleCampus = (school?.campuses?.length ?? auth.school.campuses.length) <= 1;

    // Filter by campus if campus-restricted admin
    let filteredOfferings = offerings;
    let filteredAssignments = assignments;

    if (auth.isCampusRestricted) {
      filteredOfferings = offerings.filter((o: any) => {
        if (o.classArmId) {
          return o.classArm?.campusId === auth.authorizedCampusId;
        }
        return o.class.arms.some((a: any) => a.campusId === auth.authorizedCampusId);
      });
      filteredAssignments = assignments.filter((a: any) => {
        if (a.classArmId) {
          return a.classArm?.campusId === auth.authorizedCampusId;
        }
        return a.class.arms.some((arm: any) => arm.campusId === auth.authorizedCampusId);
      });
    }

    const findings: any[] = [];

    // Helper map for fast lookup
    // Key: `${academicYearId}:${classId}:${subjectId}`
    const offeringMap = new Map<string, any[]>();
    for (const off of filteredOfferings) {
      const key = `${off.academicYearId}:${off.classId}:${off.subjectId}`;
      if (!offeringMap.has(key)) {
        offeringMap.set(key, []);
      }
      offeringMap.get(key)!.push(off);
    }

    const assignmentMap = new Map<string, any[]>();
    for (const asgn of filteredAssignments) {
      const key = `${asgn.academicYearId}:${asgn.classId}:${asgn.subjectId}`;
      if (!assignmentMap.has(key)) {
        assignmentMap.set(key, []);
      }
      assignmentMap.get(key)!.push(asgn);
    }

    // 1. Process all unique (academicYearId, classId, subjectId) cohorts
    const allCohortKeys = new Set([...offeringMap.keys(), ...assignmentMap.keys()]);

    for (const cohortKey of allCohortKeys) {
      const cohortOfferings = offeringMap.get(cohortKey) || [];
      const cohortAssignments = assignmentMap.get(cohortKey) || [];

      // A. Active offerings in this cohort
      for (const off of cohortOfferings) {
        // Matching assignments
        let matchingAssignments: any[] = [];
        if (!off.classArmId) {
          // Class-wide offering: matches any assignment in class for this subject
          matchingAssignments = cohortAssignments;
        } else {
          // Arm-specific offering: matches only assignments for this exact arm
          matchingAssignments = cohortAssignments.filter((a: any) => a.classArmId === off.classArmId);
        }

        const demandFinding = matchingAssignments.length > 0 ? "MATCHED" : "UNASSIGNED_OFFERING";
        const coTeachingFinding = matchingAssignments.length > 1 ? "LEGITIMATE_CO_TEACHING" : "SINGLE_INSTRUCTOR";

        // Staffing & Campus eligibility evaluation
        let staffingFinding = "STAFF_CAMPUS_ELIGIBLE";
        if (matchingAssignments.length > 0 && !isSingleCampus) {
          for (const asgn of matchingAssignments) {
            const armCampusId = asgn.classArm?.campusId || (off.classArm ? off.classArm.campusId : null);
            if (armCampusId) {
              const staff = asgn.staffProfile;
              const isAllocated =
                staff.primaryCampusId === armCampusId ||
                staff.campusAllocations.some((ca: any) => ca.campusId === armCampusId && ca.status === "ACTIVE");
              if (!isAllocated) {
                staffingFinding = "STAFF_CAMPUS_MISMATCH";
                break;
              }
            }
          }
        }

        // Structural check
        let structureFinding = "STRUCTURE_VALID";
        if (off.subject.status !== SubjectStatus.ACTIVE || off.class.status !== AcademicStatus.ACTIVE) {
          structureFinding = "INACTIVE_STRUCTURE";
        }

        findings.push({
          id: `offering-${off.id}`,
          offeringId: off.id,
          academicYearId: off.academicYearId,
          academicYearName: off.academicYear.name,
          classId: off.classId,
          className: off.class.name,
          classArmId: off.classArmId,
          armName: off.classArm ? off.classArm.name : "All Arms (Class-Wide)",
          subjectId: off.subjectId,
          subjectName: off.subject.name,
          subjectCode: off.subject.code,
          periodsPerWeek: off.periodsPerWeek,
          offeringType: off.offeringType,
          assignedTeachers: matchingAssignments.map((a: any) => ({
            id: a.id,
            staffProfileId: a.staffProfileId,
            teacherName: `${a.staffProfile.firstName} ${a.staffProfile.lastName}`,
            role: a.role,
          })),
          findings: {
            curriculum: demandFinding,
            staffing: staffingFinding,
            structure: structureFinding,
            coTeaching: matchingAssignments.length > 1 ? coTeachingFinding : null,
          },
        });
      }

      // B. Assignments without matching offerings
      for (const asgn of cohortAssignments) {
        let hasMatch = false;
        if (!asgn.classArmId) {
          // Class-wide assignment matches class-wide offering
          hasMatch = cohortOfferings.some((o: any) => !o.classArmId);
        } else {
          // Arm assignment matches arm offering OR class-wide offering
          hasMatch = cohortOfferings.some((o: any) => !o.classArmId || o.classArmId === asgn.classArmId);
        }

        if (!hasMatch) {
          findings.push({
            id: `assignment-${asgn.id}`,
            assignmentId: asgn.id,
            academicYearId: asgn.academicYearId,
            academicYearName: asgn.academicYear.name,
            classId: asgn.classId,
            className: asgn.class.name,
            classArmId: asgn.classArmId,
            armName: asgn.classArm ? asgn.classArm.name : "All Arms (Class-Wide)",
            subjectId: asgn.subjectId,
            subjectName: asgn.subject.name,
            subjectCode: asgn.subject.code,
            periodsPerWeek: null,
            offeringType: null,
            assignedTeachers: [
              {
                id: asgn.id,
                staffProfileId: asgn.staffProfileId,
                teacherName: `${asgn.staffProfile.firstName} ${asgn.staffProfile.lastName}`,
                role: asgn.role,
              },
            ],
            findings: {
              curriculum: "UNCONFIGURED_ASSIGNMENT",
              staffing: "STAFF_CAMPUS_ELIGIBLE",
              structure: "STRUCTURE_VALID",
              coTeaching: null,
            },
          });
        }
      }
    }

    // Filter by findingType if requested
    let filteredFindings = findings;
    if (query.findingType && query.findingType !== "ALL") {
      filteredFindings = findings.filter(
        (f) =>
          f.findings.curriculum === query.findingType ||
          f.findings.staffing === query.findingType ||
          f.findings.structure === query.findingType ||
          f.findings.coTeaching === query.findingType
      );
    }

    // Metrics aggregation
    const metrics = {
      totalOfferings: filteredOfferings.length,
      totalAssignments: filteredAssignments.length,
      matchedCount: findings.filter((f) => f.findings.curriculum === "MATCHED").length,
      unassignedOfferingsCount: findings.filter((f) => f.findings.curriculum === "UNASSIGNED_OFFERING").length,
      unconfiguredAssignmentsCount: findings.filter((f) => f.findings.curriculum === "UNCONFIGURED_ASSIGNMENT").length,
      staffMismatchCount: findings.filter((f) => f.findings.staffing === "STAFF_CAMPUS_MISMATCH").length,
      coTeachingCount: findings.filter((f) => f.findings.coTeaching === "LEGITIMATE_CO_TEACHING").length,
    };

    const page = query.page || 1;
    const limit = query.limit || 50;
    const skip = (page - 1) * limit;
    const paginatedItems = filteredFindings.slice(skip, skip + limit);

    return {
      metrics,
      items: paginatedItems,
      total: filteredFindings.length,
      page,
      limit,
      totalPages: Math.ceil(filteredFindings.length / limit) || 1,
    };
  }

  private computeWorkloadAdvisory(offerings: any[]) {
    const compulsoryOfferings = offerings.filter(
      (o: any) => o.status === OfferingStatus.ACTIVE && o.offeringType === OfferingType.COMPULSORY
    );

    const totalCompulsoryPeriods = compulsoryOfferings.reduce((sum: number, o: any) => sum + o.periodsPerWeek, 0);

    return {
      totalCompulsoryPeriods,
      exceedsGuideline: totalCompulsoryPeriods > 40,
      guidelineThreshold: 40,
      advisoryNotice:
        totalCompulsoryPeriods > 40
          ? `Total compulsory workload (${totalCompulsoryPeriods} periods) exceeds typical 40-period schedule guidelines. Ensure your timetable schedule supports this volume.`
          : null,
    };
  }
}
