import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { db, AcademicStatus, SchoolStatus } from "@schoolos/database";
import { extractRolesForSchool, assignMemberRole } from "../../common/auth/role-resolution.helper.js";
import {
  CreateAcademicYearDto,
  CreateAcademicTermDto,
  CreateClassDto,
  CreateClassArmDto,
  CreateCampusDto,
  UpdateCampusDto,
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
    return db.$transaction(async (tx) => {
      if (dto.isCurrent) {
        // If setting this as current, deactivate other current years in this school
        await tx.academicYear.updateMany({
          where: { tenantId, schoolId, isCurrent: true },
          data: { isCurrent: false },
        });
      }

      return tx.academicYear.create({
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
    });
  }

  async setCurrentAcademicYear(tenantId: string, schoolId: string, yearId: string) {
    return db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string; status: string }[]>`
        SELECT "id", "status"::text AS status
        FROM "academic_years"
        WHERE "id" = ${yearId} AND "tenantId" = ${tenantId} AND "schoolId" = ${schoolId}
        FOR UPDATE
      `;
      if (!locked[0]) {
        throw new NotFoundException("Academic Year not found for this school");
      }
      if (locked[0].status !== AcademicStatus.ACTIVE) {
        throw new BadRequestException("Archived or inactive academic year cannot be set as current. Reactivate it first.");
      }

      // Reset any other current year in this school
      await tx.academicYear.updateMany({
        where: { tenantId, schoolId, isCurrent: true },
        data: { isCurrent: false },
      });

      return tx.academicYear.update({
        where: { id: yearId },
        data: { isCurrent: true },
      });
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
    return db.$transaction(async (tx) => {
      if (dto.isCurrent) {
        // If setting this as current term, deactivate other current terms in this school
        await tx.academicTerm.updateMany({
          where: { tenantId, schoolId, isCurrent: true },
          data: { isCurrent: false },
        });
      }

      return tx.academicTerm.create({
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
    });
  }

  async setCurrentTerm(tenantId: string, schoolId: string, termId: string) {
    return db.$transaction(async (tx) => {
      const lockedTerm = await tx.$queryRaw<{ id: string; status: string; academicYearId: string }[]>`
        SELECT "id", "status"::text AS status, "academicYearId"
        FROM "academic_terms"
        WHERE "id" = ${termId} AND "tenantId" = ${tenantId} AND "schoolId" = ${schoolId}
        FOR UPDATE
      `;
      const term = lockedTerm[0];
      if (!term) {
        throw new NotFoundException("Academic term not found for this tenant and school");
      }
      if (term.status !== AcademicStatus.ACTIVE) {
        throw new BadRequestException("Archived or inactive academic term cannot be activated. Reactivate it first.");
      }

      const lockedYear = await tx.$queryRaw<{ id: string; status: string }[]>`
        SELECT "id", "status"::text AS status
        FROM "academic_years"
        WHERE "id" = ${term.academicYearId} AND "tenantId" = ${tenantId} AND "schoolId" = ${schoolId}
        FOR UPDATE
      `;
      if (!lockedYear[0]) {
        throw new NotFoundException("Parent Academic Year not found for this school");
      }
      if (lockedYear[0].status !== AcademicStatus.ACTIVE) {
        throw new BadRequestException("Cannot activate a term belonging to an archived or inactive academic year.");
      }

      // Clear current flag from all terms in this school
      await tx.academicTerm.updateMany({
        where: { tenantId, schoolId, isCurrent: true },
        data: { isCurrent: false },
      });

      // Clear current flag from all other academic years in this school
      await tx.academicYear.updateMany({
        where: {
          tenantId,
          schoolId,
          isCurrent: true,
          id: { not: term.academicYearId },
        },
        data: { isCurrent: false },
      });

      // Ensure the parent academic year is set as current
      await tx.academicYear.update({
        where: { id: term.academicYearId },
        data: { isCurrent: true },
      });

      // Set the target term as current
      return tx.academicTerm.update({
        where: { id: term.id },
        data: { isCurrent: true },
        include: { academicYear: true },
      });
    });
  }

  // -------------------------------------------------------------
  // CLASSES
  // -------------------------------------------------------------

  async getClasses(tenantId: string, schoolId: string, status?: AcademicStatus) {
    return db.class.findMany({
      where: {
        tenantId,
        schoolId,
        ...(status ? { status } : {}),
      },
      include: {
        arms: {
          ...(status ? { where: { status } } : {}),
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

  async getArms(tenantId: string, schoolId: string, classId?: string, status?: AcademicStatus) {
    return db.classArm.findMany({
      where: {
        tenantId,
        schoolId,
        ...(classId ? { classId } : {}),
        ...(status ? { status } : {}),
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
    const campuses = await db.campus.findMany({
      where: { tenantId, schoolId },
      include: {
        _count: {
          select: {
            classArms: true,
            userSchoolAccess: {
              where: { status: "ACTIVE" },
            },
            enrollments: {
              where: { status: "ACTIVE" },
            },
            primaryStaffProfiles: {
              where: { status: "ACTIVE" },
            },
            classroomVenues: true,
          },
        },
        userSchoolAccess: {
          where: { status: "ACTIVE" },
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                tenantMemberships: {
                  where: { tenantId, status: "ACTIVE" },
                  include: {
                    roleAssignments: {
                      include: { role: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { name: "asc" },
    });

    return campuses.map((c: any) => {
      const adminAccess = c.userSchoolAccess?.find((access: any) => {
        const roles = access.user.tenantMemberships.flatMap((m: any) =>
          extractRolesForSchool(m.roleAssignments, c.schoolId, tenantId)
        );
        return roles.includes("CAMPUS_ADMIN") || roles.includes("SCHOOL_ADMIN");
      });

      const campusAdmin = adminAccess
        ? {
          id: adminAccess.user.id,
          name: `${adminAccess.user.firstName} ${adminAccess.user.lastName}`,
          email: adminAccess.user.email,
        }
        : null;

      const { userSchoolAccess, ...rest } = c;
      return {
        ...rest,
        campusAdministrator: campusAdmin,
      };
    });
  }

  async getCampusById(tenantId: string, schoolId: string, id: string) {
    const campus: any = await db.campus.findFirst({
      where: { tenantId, schoolId, id },
      include: {
        _count: {
          select: {
            classArms: true,
            userSchoolAccess: {
              where: { status: "ACTIVE" },
            },
            enrollments: {
              where: { status: "ACTIVE" },
            },
            primaryStaffProfiles: {
              where: { status: "ACTIVE" },
            },
            classroomVenues: true,
          },
        },
        classArms: {
          include: {
            class: true,
          },
          orderBy: { name: "asc" },
        },
        userSchoolAccess: {
          where: { status: "ACTIVE" },
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                platformRole: true,
                tenantMemberships: {
                  where: { tenantId, status: "ACTIVE" },
                  include: {
                    roleAssignments: {
                      include: { role: true },
                    },
                  },
                },
              },
            },
          },
        },
        classroomVenues: {
          orderBy: { name: "asc" },
          take: 20,
        },
      },
    });

    if (!campus) return null;

    const adminAccess = campus.userSchoolAccess?.find((access: any) => {
      const roles = access.user.tenantMemberships.flatMap((m: any) =>
        extractRolesForSchool(m.roleAssignments, schoolId, tenantId)
      );
      return roles.includes("CAMPUS_ADMIN") || roles.includes("SCHOOL_ADMIN");
    });

    const campusAdmin = adminAccess
      ? {
        id: adminAccess.user.id,
        name: `${adminAccess.user.firstName} ${adminAccess.user.lastName}`,
        email: adminAccess.user.email,
        roles: adminAccess.user.tenantMemberships.flatMap((m: any) => {
          const validCodes = new Set(extractRolesForSchool(m.roleAssignments, schoolId, tenantId));
          return m.roleAssignments
            .filter((ra: any) => validCodes.has(ra.role.code))
            .map((ra: any) => ra.role.name);
        }),
      }
      : null;

    return {
      ...campus,
      campusAdministrator: campusAdmin,
    };
  }

  async createCampus(tenantId: string, schoolId: string, dto: CreateCampusDto) {
    return db.campus.create({
      data: {
        tenantId,
        schoolId,
        name: dto.name.trim(),
        code: dto.code.trim().toUpperCase(),
        status: dto.status || SchoolStatus.ACTIVE,
      },
    });
  }

  async updateCampus(tenantId: string, schoolId: string, id: string, dto: UpdateCampusDto) {
    const data: any = {};
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.code !== undefined) data.code = dto.code.trim().toUpperCase();
    if (dto.status !== undefined) data.status = dto.status;

    return db.campus.update({
      where: { id },
      data,
    });
  }

  async assignCampusUser(
    tenantId: string,
    schoolId: string,
    campusId: string,
    targetUserId: string,
    roleCode: string = "CAMPUS_ADMIN"
  ) {
    // 1. Ensure target user's active tenant membership exists
    const membership = await db.tenantMembership.findFirst({
      where: { tenantId, userId: targetUserId, status: "ACTIVE" },
      include: {
        user: {
          select: { platformRole: true },
        },
        roleAssignments: {
          include: { role: true },
        },
      },
    });

    if (!membership) {
      throw new Error("Target user is not an active member of this organization");
    }

    // 2. Protect existing central administrators:
    // Existing SCHOOL_ADMIN and TENANT_ADMIN accounts must never be downgraded or assigned as campus administrators.
    const targetRoles = extractRolesForSchool(membership.roleAssignments, schoolId, tenantId);
    const existingSchoolWide = await db.userSchoolAccess.findFirst({
      where: { tenantId, schoolId, userId: targetUserId, campusId: null, status: "ACTIVE" },
    });

    const isCentralAdmin =
      membership.user.platformRole === "SUPER_ADMIN" ||
      targetRoles.includes("TENANT_ADMIN") ||
      targetRoles.includes("SCHOOL_ADMIN") ||
      !!existingSchoolWide;

    if (isCentralAdmin) {
      throw new Error(
        "Ineligible target: This user is already an active central administrator with school-wide authority. Central administrators retain unrestricted access across all campuses and cannot be restricted to an individual campus."
      );
    }

    // 3. If assigning as CAMPUS_ADMIN, ensure CAMPUS_ADMIN role exists in the tenant and assign to membership
    if (roleCode === "CAMPUS_ADMIN") {
      let campusAdminRole = await db.role.findFirst({
        where: {
          code: "CAMPUS_ADMIN",
          OR: [{ tenantId }, { tenantId: null }],
        },
      });

      if (!campusAdminRole) {
        campusAdminRole = await db.role.create({
          data: {
            tenantId,
            name: "Campus Administrator",
            code: "CAMPUS_ADMIN",
            description: "Delegated administrative role for managing operations within a specific campus.",
            isSystem: false,
          },
        });
      }

      await assignMemberRole({
        membershipId: membership.id,
        roleId: campusAdminRole.id,
        roleCode: "CAMPUS_ADMIN",
        schoolId,
      });
    }

    // 4. Check if user already has an access record for this specific campus
    const existingCampusAccess = await db.userSchoolAccess.findFirst({
      where: { tenantId, schoolId, userId: targetUserId, campusId },
    });

    let assignedAccess;
    if (existingCampusAccess) {
      assignedAccess = await db.userSchoolAccess.update({
        where: { id: existingCampusAccess.id },
        data: {
          status: "ACTIVE",
        },
        include: {
          user: {
            select: { id: true, firstName: true, lastName: true, email: true, platformRole: true },
          },
        },
      });
    } else {
      assignedAccess = await db.userSchoolAccess.create({
        data: {
          tenantId,
          schoolId,
          userId: targetUserId,
          campusId,
          status: "ACTIVE",
        },
        include: {
          user: {
            select: { id: true, firstName: true, lastName: true, email: true, platformRole: true },
          },
        },
      });
    }

    return assignedAccess;
  }

  async revokeCampusUser(tenantId: string, schoolId: string, campusId: string, targetUserId: string) {
    const existing = await db.userSchoolAccess.findFirst({
      where: { tenantId, schoolId, userId: targetUserId, campusId, status: "ACTIVE" },
    });

    if (!existing) {
      return null;
    }

    // 1. Least-privilege revocation semantics:
    // Revoking access to this campus marks this campus access record as REVOKED.
    // Crucially, this DOES NOT set campusId: null and DOES NOT grant school-wide access.
    const revoked = await db.userSchoolAccess.update({
      where: { id: existing.id },
      data: {
        status: "REVOKED",
      },
    });

    // 2. Check if the user has any other active campus assignments in this tenant/school
    const otherActiveAccess = await db.userSchoolAccess.findFirst({
      where: {
        tenantId,
        userId: targetUserId,
        campusId: { not: null },
        status: "ACTIVE",
      },
    });

    // If the user no longer has any active campus access, clean up CAMPUS_ADMIN role assignment
    if (!otherActiveAccess) {
      const membership = await db.tenantMembership.findFirst({
        where: { tenantId, userId: targetUserId },
        include: {
          roleAssignments: {
            include: { role: true },
          },
        },
      });

      if (membership) {
        const campusAdminAssignment = membership.roleAssignments.find(
          (ra) => ra.role.code === "CAMPUS_ADMIN" && ra.schoolId === schoolId
        );
        if (campusAdminAssignment) {
          await db.memberRoleAssignment.delete({
            where: { id: campusAdminAssignment.id },
          });
        }
      }
    }

    return revoked;
  }

  async getEligibleCampusUsers(tenantId: string, schoolId: string, campusId: string) {
    const members = await db.tenantMembership.findMany({
      where: { tenantId, status: "ACTIVE" },
      include: {
        user: {
          select: { id: true, firstName: true, lastName: true, email: true, platformRole: true },
        },
        roleAssignments: {
          include: { role: true },
        },
      },
    });

    const currentAccess = await db.userSchoolAccess.findMany({
      where: { tenantId, schoolId, status: "ACTIVE" },
    });

    // Group active accesses by userId
    const userAccessMap = new Map<string, typeof currentAccess>();
    for (const a of currentAccess) {
      const list = userAccessMap.get(a.userId) || [];
      list.push(a);
      userAccessMap.set(a.userId, list);
    }

    return members.map((m) => {
      const accesses = userAccessMap.get(m.userId) || [];
      const isAssignedToThisCampus = accesses.some((a) => a.campusId === campusId);
      const isSchoolWide = accesses.some((a) => a.campusId === null);
      const otherCampusAccess = accesses.find((a) => a.campusId !== null && a.campusId !== campusId);
      const scopedRoleCodes = extractRolesForSchool(m.roleAssignments, schoolId, tenantId);
      const scopedRoleSet = new Set(scopedRoleCodes);
      const hasCampusAdminRole = scopedRoleCodes.includes("CAMPUS_ADMIN");
      const isCampusAdmin = isAssignedToThisCampus && hasCampusAdminRole;

      const isCentralAdmin =
        m.user.platformRole === "SUPER_ADMIN" ||
        scopedRoleCodes.includes("SCHOOL_ADMIN") ||
        scopedRoleCodes.includes("TENANT_ADMIN") ||
        scopedRoleCodes.includes("SUPER_ADMIN") ||
        isSchoolWide;

      return {
        userId: m.userId,
        name: `${m.user.firstName} ${m.user.lastName}`,
        email: m.user.email,
        platformRole: m.user.platformRole,
        roles: m.roleAssignments
          .filter((ra) => scopedRoleSet.has(ra.role.code) && (ra.schoolId === schoolId || (ra.role.code === "TENANT_ADMIN" && ra.schoolId === null)))
          .map((ra) => ra.role.name),
        roleCodes: scopedRoleCodes,
        isAssignedToThisCampus,
        isCampusAdmin,
        isSchoolWide,
        isCentralAdmin,
        otherCampusId: otherCampusAccess?.campusId || null,
      };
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

