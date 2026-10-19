import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import {
  db,
  PlatformRole,
  StaffStatus,
  StaffType,
  DepartmentStatus,
  MembershipStatus,
  AuditAction,
} from "@schoolos/database";
import { StaffRepository } from "../repositories/staff.repository.js";
import {
  CreateStaffDto,
  UpdateStaffProfileDto,
  ReassignPrimaryCampusDto,
  AllocateCampusDto,
  UpdateStaffStatusDto,
  ReactivateStaffDto,
  LinkStaffUserDto,
} from "../dto/staff.dto.js";

@Injectable()
export class StaffService {
  constructor(private readonly staffRepo: StaffRepository) {}

  /**
   * Authorize caller access to target school and derive tenant context.
   * Enforces SUPER_ADMIN, TENANT_ADMIN, and SCHOOL_ADMIN.
   * Strictly denies TEACHER and unauthorized principals (403 Forbidden).
   */
  async authorizeStaffAccess(userId: string, schoolId: string) {
    if (!schoolId) {
      throw new BadRequestException("schoolId query parameter is required");
    }

    const user = await db.user.findUnique({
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

    const school = await db.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw new NotFoundException("School not found");
    }

    // Platform Super Admin has unrestricted platform-wide access
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      return {
        tenantId: school.tenantId,
        school,
        isCampusRestricted: false,
        authorizedCampusId: null,
        role: "SUPER_ADMIN",
      };
    }

    // Check active tenant membership
    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to this organization");
    }

    const roles = membership.roleAssignments.map((ra) => ra.role.code);

    // Tenant Admin has organization-wide access
    if (roles.includes("TENANT_ADMIN")) {
      return {
        tenantId: school.tenantId,
        school,
        isCampusRestricted: false,
        authorizedCampusId: null,
        role: "TENANT_ADMIN",
      };
    }

    // Check active school access record
    const access = user.schoolAccess.find((a) => a.schoolId === schoolId);
    if (!access) {
      throw new ForbiddenException("User lacks authorization for this school");
    }

    // Deny teachers and any non-admin roles
    if (roles.includes("TEACHER") && !roles.includes("SCHOOL_ADMIN")) {
      throw new ForbiddenException("Teachers lack administrative authority for staff management");
    }

    if (!roles.includes("SCHOOL_ADMIN")) {
      throw new ForbiddenException("User lacks required administrative authority for staff management");
    }

    return {
      tenantId: school.tenantId,
      school,
      isCampusRestricted: access.campusId !== null,
      authorizedCampusId: access.campusId,
      role: "SCHOOL_ADMIN",
    };
  }

  /**
   * 3.1 Paginated, searchable, filterable staff directory
   */
  async getStaffDirectory(
    userId: string,
    schoolId: string,
    query: {
      campusId?: string;
      departmentId?: string;
      staffType?: StaffType;
      status?: StaffStatus;
      search?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const auth = await this.authorizeStaffAccess(userId, schoolId);

    let effectiveCampusId = query.campusId;
    if (auth.isCampusRestricted) {
      if (query.campusId && query.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Campus-restricted administrators cannot access staff in other campuses");
      }
      effectiveCampusId = auth.authorizedCampusId || undefined;
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 50));
    const skip = (page - 1) * limit;

    const { total, items } = await this.staffRepo.findStaff({
      tenantId: auth.tenantId,
      schoolId,
      campusId: effectiveCampusId,
      departmentId: query.departmentId,
      staffType: query.staffType,
      status: query.status,
      search: query.search,
      skip,
      take: limit,
    });

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  /**
   * 3.3 Staff Profile by ID
   */
  async getStaffById(userId: string, schoolId: string, staffId: string) {
    const auth = await this.authorizeStaffAccess(userId, schoolId);

    const staff = await this.staffRepo.findById(schoolId, staffId);
    if (!staff) {
      throw new NotFoundException("Staff profile not found");
    }

    if (auth.isCampusRestricted) {
      const isAllocated =
        staff.primaryCampusId === auth.authorizedCampusId ||
        staff.campusAllocations.some((a) => a.campusId === auth.authorizedCampusId);
      if (!isAllocated) {
        throw new ForbiddenException("Staff member is not allocated to your authorized campus");
      }
    }

    return staff;
  }

  /**
   * 3.2 Register Staff
   */
  async registerStaff(userId: string, schoolId: string, dto: CreateStaffDto) {
    const auth = await this.authorizeStaffAccess(userId, schoolId);

    if (auth.isCampusRestricted && dto.primaryCampusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Campus-restricted administrators can only register staff for their assigned campus");
    }

    // Statutory Calendar Age and Date Validation
    const dob = new Date(dto.dateOfBirth);
    const joining = new Date(dto.joiningDate);
    if (isNaN(dob.getTime()) || isNaN(joining.getTime())) {
      throw new BadRequestException("Invalid dateOfBirth or joiningDate format");
    }

    const now = new Date();
    if (dob > now) {
      throw new BadRequestException("dateOfBirth cannot be in the future");
    }
    if (dob > joining) {
      throw new BadRequestException("dateOfBirth cannot be after joiningDate");
    }

    // Calendar age calculation
    let age = joining.getFullYear() - dob.getFullYear();
    const m = joining.getMonth() - dob.getMonth();
    if (m < 0 || (m === 0 && joining.getDate() < dob.getDate())) {
      age--;
    }
    if (age < 18) {
      throw new BadRequestException("Staff must be at least 18 years old on the joining date");
    }

    // Verify primary campus belongs to school and tenant
    const campus = await db.campus.findFirst({
      where: {
        id: dto.primaryCampusId,
        tenantId: auth.tenantId,
        schoolId,
      },
    });
    if (!campus) {
      throw new BadRequestException("Selected primary campus does not belong to this school");
    }

    // Unique email validation within tenant if provided
    if (dto.email) {
      const normalizedEmail = dto.email.trim().toLowerCase();
      const existingEmail = await this.staffRepo.findByEmailInTenant(auth.tenantId, normalizedEmail);
      if (existingEmail) {
        throw new BadRequestException("A staff member with this email address already exists in this organization");
      }
    }

    // Verify department belongs to authorized school and is active
    if (dto.departmentId) {
      const department = await db.department.findFirst({
        where: {
          id: dto.departmentId,
          tenantId: auth.tenantId,
          schoolId,
        },
      });
      if (!department) {
        throw new BadRequestException("Selected department does not exist or does not belong to this school");
      }
      if (department.status === DepartmentStatus.ARCHIVED) {
        throw new BadRequestException("Cannot assign staff to an archived department");
      }
    }

    // Atomic Transaction: Sequence + Profile + Allocation + Genesis History + Audit Log
    return this.staffRepo.transaction(async (tx) => {
      const year = joining.getFullYear();
      const staffNumber = await this.staffRepo.generateStaffNumber(
        auth.tenantId,
        schoolId,
        auth.school.code,
        year,
        tx,
      );

      const staffType = dto.staffType || StaffType.TEACHING;

      const profile = await tx.staffProfile.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          primaryCampusId: dto.primaryCampusId,
          staffNumber,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          middleName: dto.middleName ? dto.middleName.trim() : null,
          gender: dto.gender,
          dateOfBirth: dob,
          joiningDate: joining,
          phone: dto.phone ? dto.phone.trim() : null,
          email: dto.email ? dto.email.trim().toLowerCase() : null,
          staffType,
          designation: dto.designation ? dto.designation.trim() : null,
          departmentId: dto.departmentId || null,
          status: StaffStatus.ACTIVE,
          currentCycle: 1,
        },
      });

      await tx.staffCampusAllocation.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          staffProfileId: profile.id,
          campusId: dto.primaryCampusId,
          isPrimary: true,
          roleTitle: `${staffType} STAFF`,
        },
      });

      await tx.staffStatusHistory.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          staffProfileId: profile.id,
          previousStatus: null,
          newStatus: StaffStatus.ACTIVE,
          cycle: 1,
          reason: "Initial staff registration",
          metadata: {
            genre: "GENESIS",
            note: "Initial staff registration",
            joiningDate: joining.toISOString(),
          },
          changedByUserId: userId,
          effectiveDate: joining,
        },
      });

      await tx.securityAuditLog.create({
        data: {
          userId,
          tenantId: auth.tenantId,
          action: AuditAction.STAFF_REGISTERED,
          resource: profile.id,
          metadata: {
            staffNumber,
            schoolId,
            primaryCampusId: dto.primaryCampusId,
            staffType,
          },
        },
      });

      return tx.staffProfile.findUnique({
        where: { id: profile.id },
        include: {
          primaryCampus: true,
          department: true,
          campusAllocations: {
            include: {
              campus: true,
            },
          },
        },
      });
    });
  }

  /**
   * 3.3 Update Staff Profile
   */
  async updateStaffProfile(
    userId: string,
    schoolId: string,
    staffId: string,
    dto: UpdateStaffProfileDto,
  ) {
    const auth = await this.authorizeStaffAccess(userId, schoolId);

    const staff = await this.staffRepo.findById(schoolId, staffId);
    if (!staff) {
      throw new NotFoundException("Staff profile not found");
    }

    if (auth.isCampusRestricted) {
      const isAllocated =
        staff.primaryCampusId === auth.authorizedCampusId ||
        staff.campusAllocations.some((a) => a.campusId === auth.authorizedCampusId);
      if (!isAllocated) {
        throw new ForbiddenException("Staff member is not allocated to your authorized campus");
      }
    }

    if (dto.email) {
      const normalizedEmail = dto.email.trim().toLowerCase();
      if (normalizedEmail !== staff.email) {
        const existingEmail = await this.staffRepo.findByEmailInTenant(auth.tenantId, normalizedEmail);
        if (existingEmail && existingEmail.id !== staff.id) {
          throw new BadRequestException("A staff member with this email address already exists in this organization");
        }
      }
    }

    // Verify department belongs to authorized school and is active if updating department
    if (dto.departmentId !== undefined && dto.departmentId !== null) {
      const trimmedDeptId = dto.departmentId.trim();
      if (trimmedDeptId !== "") {
        const department = await db.department.findFirst({
          where: {
            id: trimmedDeptId,
            tenantId: auth.tenantId,
            schoolId,
          },
        });
        if (!department) {
          throw new BadRequestException("Selected department does not exist or does not belong to this school");
        }
        if (department.status === DepartmentStatus.ARCHIVED) {
          throw new BadRequestException("Cannot assign staff to an archived department");
        }
      }
    }

    return this.staffRepo.transaction(async (tx) => {
      const updated = await tx.staffProfile.update({
        where: { id: staff.id },
        data: {
          ...(dto.firstName !== undefined && { firstName: dto.firstName.trim() }),
          ...(dto.lastName !== undefined && { lastName: dto.lastName.trim() }),
          ...(dto.middleName !== undefined && { middleName: dto.middleName ? dto.middleName.trim() : null }),
          ...(dto.gender !== undefined && { gender: dto.gender }),
          ...(dto.phone !== undefined && { phone: dto.phone ? dto.phone.trim() : null }),
          ...(dto.email !== undefined && { email: dto.email ? dto.email.trim().toLowerCase() : null }),
          ...(dto.staffType !== undefined && { staffType: dto.staffType }),
          ...(dto.designation !== undefined && { designation: dto.designation ? dto.designation.trim() : null }),
          ...(dto.departmentId !== undefined && {
            departmentId: (dto.departmentId && dto.departmentId.trim() !== "") ? dto.departmentId.trim() : null,
          }),
        },
        include: {
          primaryCampus: true,
          department: true,
          campusAllocations: {
            include: {
              campus: true,
            },
          },
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
            },
          },
        },
      });

      await tx.securityAuditLog.create({
        data: {
          userId,
          tenantId: auth.tenantId,
          action: AuditAction.STAFF_PROFILE_UPDATED,
          resource: staff.id,
          metadata: {
            schoolId,
            updatedFields: Object.keys(dto),
          },
        },
      });

      return updated;
    });
  }

  /**
   * 3.3 Staff Lifecycle History
   */
  async getStaffHistory(userId: string, schoolId: string, staffId: string) {
    const auth = await this.authorizeStaffAccess(userId, schoolId);

    const staff = await this.staffRepo.findById(schoolId, staffId);
    if (!staff) {
      throw new NotFoundException("Staff profile not found");
    }

    if (auth.isCampusRestricted) {
      const isAllocated =
        staff.primaryCampusId === auth.authorizedCampusId ||
        staff.campusAllocations.some((a) => a.campusId === auth.authorizedCampusId);
      if (!isAllocated) {
        throw new ForbiddenException("Staff member is not allocated to your authorized campus");
      }
    }

    return this.staffRepo.findHistory(schoolId, staffId);
  }

  /**
   * 4. Reassign Primary Campus
   * PATCH /api/v1/staff/:id/campus
   */
  async reassignPrimaryCampus(
    userId: string,
    schoolId: string,
    staffId: string,
    dto: ReassignPrimaryCampusDto,
  ) {
    const auth = await this.authorizeStaffAccess(userId, schoolId);

    if (auth.isCampusRestricted) {
      throw new ForbiddenException("Campus-restricted administrators cannot reassign primary campus");
    }

    const staff = await this.staffRepo.findById(schoolId, staffId);
    if (!staff) {
      throw new NotFoundException("Staff profile not found");
    }

    if (staff.primaryCampusId === dto.primaryCampusId) {
      throw new BadRequestException("Target campus is already the staff member's primary campus");
    }

    // Verify target campus belongs to school
    const targetCampus = await db.campus.findFirst({
      where: {
        id: dto.primaryCampusId,
        tenantId: auth.tenantId,
        schoolId,
      },
    });
    if (!targetCampus) {
      throw new BadRequestException("Target campus does not belong to this school");
    }

    const previousPrimaryCampusId = staff.primaryCampusId;

    return this.staffRepo.transaction(async (tx) => {
      // 1. Update StaffProfile primaryCampusId
      await tx.staffProfile.update({
        where: { id: staff.id },
        data: {
          primaryCampusId: dto.primaryCampusId,
        },
      });

      // 2. Demote previous primary campus allocation to isPrimary = false
      await tx.staffCampusAllocation.updateMany({
        where: {
          staffProfileId: staff.id,
          campusId: previousPrimaryCampusId,
        },
        data: {
          isPrimary: false,
        },
      });

      // 3. Upsert target campus allocation with isPrimary = true
      await tx.staffCampusAllocation.upsert({
        where: {
          staffProfileId_campusId: {
            staffProfileId: staff.id,
            campusId: dto.primaryCampusId,
          },
        },
        update: {
          isPrimary: true,
          ...(dto.roleTitle ? { roleTitle: dto.roleTitle } : {}),
        },
        create: {
          tenantId: auth.tenantId,
          schoolId,
          staffProfileId: staff.id,
          campusId: dto.primaryCampusId,
          isPrimary: true,
          roleTitle: dto.roleTitle || null,
        },
      });

      // 4. Audit Log
      await tx.securityAuditLog.create({
        data: {
          userId,
          tenantId: auth.tenantId,
          action: AuditAction.STAFF_CAMPUS_REASSIGNED,
          resource: staff.id,
          metadata: {
            previousPrimaryCampusId,
            newPrimaryCampusId: dto.primaryCampusId,
            roleTitle: dto.roleTitle || null,
          },
        },
      });

      return tx.staffProfile.findUnique({
        where: { id: staff.id },
        include: {
          primaryCampus: true,
          campusAllocations: {
            include: {
              campus: true,
            },
          },
        },
      });
    });
  }

  /**
   * 4. Allocate Secondary Campus
   * POST /api/v1/staff/:id/campuses
   */
  async allocateCampus(
    userId: string,
    schoolId: string,
    staffId: string,
    dto: AllocateCampusDto,
  ) {
    const auth = await this.authorizeStaffAccess(userId, schoolId);

    if (auth.isCampusRestricted && dto.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Campus-restricted administrators cannot allocate staff to other campuses");
    }

    const staff = await this.staffRepo.findById(schoolId, staffId);
    if (!staff) {
      throw new NotFoundException("Staff profile not found");
    }

    // Verify target campus belongs to school
    const campus = await db.campus.findFirst({
      where: {
        id: dto.campusId,
        tenantId: auth.tenantId,
        schoolId,
      },
    });
    if (!campus) {
      throw new BadRequestException("Target campus does not belong to this school");
    }

    const existingAllocation = await db.staffCampusAllocation.findUnique({
      where: {
        staffProfileId_campusId: {
          staffProfileId: staff.id,
          campusId: dto.campusId,
        },
      },
    });
    if (existingAllocation) {
      throw new BadRequestException("Staff member is already allocated to this campus");
    }

    const isPrimary = staff.primaryCampusId === dto.campusId;

    return db.staffCampusAllocation.create({
      data: {
        tenantId: auth.tenantId,
        schoolId,
        staffProfileId: staff.id,
        campusId: dto.campusId,
        isPrimary,
        roleTitle: dto.roleTitle || null,
      },
      include: {
        campus: true,
      },
    });
  }

  /**
   * 4. Remove Secondary Campus Allocation
   * DELETE /api/v1/staff/:id/campuses/:campusId
   */
  async removeCampusAllocation(
    userId: string,
    schoolId: string,
    staffId: string,
    campusId: string,
  ) {
    const auth = await this.authorizeStaffAccess(userId, schoolId);

    if (auth.isCampusRestricted) {
      throw new ForbiddenException("Campus-restricted administrators cannot remove campus allocations");
    }

    const staff = await this.staffRepo.findById(schoolId, staffId);
    if (!staff) {
      throw new NotFoundException("Staff profile not found");
    }

    if (staff.primaryCampusId === campusId) {
      throw new BadRequestException("Cannot remove primary campus allocation. Reassign primary campus first.");
    }

    const allocation = await db.staffCampusAllocation.findUnique({
      where: {
        staffProfileId_campusId: {
          staffProfileId: staff.id,
          campusId,
        },
      },
    });

    if (!allocation) {
      throw new NotFoundException("Staff allocation for this campus not found");
    }

    if (allocation.isPrimary) {
      throw new BadRequestException("Cannot remove primary campus allocation. Reassign primary campus first.");
    }

    await db.staffCampusAllocation.delete({
      where: { id: allocation.id },
    });

    return { success: true };
  }

  /**
   * 5. Employment Lifecycle State Machine
   * PATCH /api/v1/staff/:id/status
   *
   * Supports optional Optimistic Concurrency Control (OCC) via `dto.expectedStatus`.
   * - When `expectedStatus` is provided: If the profile status differs from `expectedStatus`,
   *   returns HTTP 409 Conflict.
   * - When `expectedStatus` is omitted: In-flight transactional race conditions are atomically protected
   *   via database updateMany predicates (HTTP 409 Conflict), while sequential requests with invalid
   *   state transitions return HTTP 400 Bad Request per the lifecycle state machine.
   */
  async updateStaffStatus(
    userId: string,
    schoolId: string,
    staffId: string,
    dto: UpdateStaffStatusDto,
  ) {
    const auth = await this.authorizeStaffAccess(userId, schoolId);

    if (auth.isCampusRestricted) {
      throw new ForbiddenException("Campus-restricted administrators cannot modify staff employment status");
    }

    const staff = await this.staffRepo.findById(schoolId, staffId);
    if (!staff) {
      throw new NotFoundException("Staff profile not found");
    }

    const current = staff.status;
    const next = dto.status;

    if (dto.expectedStatus && current !== dto.expectedStatus) {
      throw new ConflictException(
        `Concurrent status mutation detected; profile status is ${current}, expected ${dto.expectedStatus}`,
      );
    }

    if (current === next) {
      throw new BadRequestException("Status transition requires a different status");
    }

    if (current === StaffStatus.TERMINATED || current === StaffStatus.RESIGNED) {
      throw new BadRequestException("Staff member is in an exited status. Use the reactivation endpoint to reinstate.");
    }

    // Permitted Transition Matrix
    // ACTIVE -> ON_LEAVE, SUSPENDED, RESIGNED, TERMINATED
    // ON_LEAVE -> ACTIVE, RESIGNED, TERMINATED
    // SUSPENDED -> ACTIVE, TERMINATED, RESIGNED
    const isValidTransition =
      (current === StaffStatus.ACTIVE &&
        (next === StaffStatus.ON_LEAVE ||
          next === StaffStatus.SUSPENDED ||
          next === StaffStatus.RESIGNED ||
          next === StaffStatus.TERMINATED)) ||
      (current === StaffStatus.ON_LEAVE &&
        (next === StaffStatus.ACTIVE ||
          next === StaffStatus.RESIGNED ||
          next === StaffStatus.TERMINATED)) ||
      (current === StaffStatus.SUSPENDED &&
        (next === StaffStatus.ACTIVE ||
          next === StaffStatus.TERMINATED ||
          next === StaffStatus.RESIGNED));

    if (!isValidTransition) {
      throw new BadRequestException(`Invalid status transition from ${current} to ${next}`);
    }

    // Reason length checks
    const reasonRequired =
      next === StaffStatus.SUSPENDED ||
      (current === StaffStatus.SUSPENDED && next === StaffStatus.ACTIVE) ||
      next === StaffStatus.TERMINATED;

    if (reasonRequired) {
      if (!dto.reason || dto.reason.trim().length < 5) {
        throw new BadRequestException("A reason of at least 5 characters is required for this status transition");
      }
    }

    const isExit = next === StaffStatus.RESIGNED || next === StaffStatus.TERMINATED;
    let exitDateTime: Date | null = null;

    if (isExit) {
      if (!dto.exitDate) {
        throw new BadRequestException("exitDate is mandatory for exit transitions");
      }
      exitDateTime = new Date(dto.exitDate);
      if (isNaN(exitDateTime.getTime())) {
        throw new BadRequestException("Invalid exitDate format");
      }
      if (exitDateTime < new Date(staff.joiningDate)) {
        throw new BadRequestException("Exit date cannot be before joining date");
      }
    }

    const effectiveDate = dto.effectiveDate ? new Date(dto.effectiveDate) : (exitDateTime || new Date());
    if (isNaN(effectiveDate.getTime())) {
      throw new BadRequestException("Invalid effectiveDate format");
    }

    const genre = isExit ? "EXIT" : "TRANSITION";

    return this.staffRepo.transaction(async (tx) => {
      const updateResult = await tx.staffProfile.updateMany({
        where: {
          id: staff.id,
          status: dto.expectedStatus || current,
        },
        data: {
          status: next,
          exitDate: isExit ? exitDateTime : null,
        },
      });

      if (updateResult.count === 0) {
        throw new ConflictException("Concurrent status mutation detected; profile status has changed");
      }

      const updated = await tx.staffProfile.findUniqueOrThrow({
        where: { id: staff.id },
        include: {
          primaryCampus: true,
          campusAllocations: {
            include: {
              campus: true,
            },
          },
        },
      });

      await tx.staffStatusHistory.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          staffProfileId: staff.id,
          previousStatus: current,
          newStatus: next,
          cycle: staff.currentCycle,
          exitDate: isExit ? exitDateTime : null,
          reason: dto.reason ? dto.reason.trim() : null,
          metadata: {
            genre,
            reason: dto.reason ? dto.reason.trim() : null,
            ...(dto.metadata || {}),
          },
          changedByUserId: userId,
          effectiveDate,
        },
      });

      await tx.securityAuditLog.create({
        data: {
          userId,
          tenantId: auth.tenantId,
          action: AuditAction.STAFF_STATUS_CHANGED,
          resource: staff.id,
          metadata: {
            previousStatus: current,
            newStatus: next,
            cycle: staff.currentCycle,
            reason: dto.reason ? dto.reason.trim() : null,
            exitDate: exitDateTime ? exitDateTime.toISOString() : null,
          },
        },
      });

      return updated;
    });
  }

  /**
   * 6. Staff Reactivation
   * POST /api/v1/staff/:id/reactivate
   *
   * Supports optional Optimistic Concurrency Control (OCC) via `dto.expectedCycle`.
   * - When `expectedCycle` is provided: Evaluates stale-cycle and concurrency conflicts before
   *   generic status validation. If the cycle is stale or the staff member is already active,
   *   returns HTTP 409 Conflict.
   * - When `expectedCycle` is omitted: Stale or invalid reactivation requests return HTTP 400 Bad Request.
   *   In-flight transactional race conditions are atomically protected via updateMany row-versioning (409 Conflict).
   */
  async reactivateStaff(
    userId: string,
    schoolId: string,
    staffId: string,
    dto: ReactivateStaffDto,
  ) {
    const auth = await this.authorizeStaffAccess(userId, schoolId);

    if (auth.isCampusRestricted) {
      throw new ForbiddenException("Campus-restricted administrators cannot reactivate staff");
    }

    const staff = await this.staffRepo.findById(schoolId, staffId);
    if (!staff) {
      throw new NotFoundException("Staff profile not found");
    }

    if (dto.expectedCycle !== undefined) {
      if (staff.currentCycle !== dto.expectedCycle) {
        throw new ConflictException(
          `Concurrent reactivation mutation detected; employment cycle is ${staff.currentCycle}, expected ${dto.expectedCycle}`,
        );
      }
      if (staff.status !== StaffStatus.TERMINATED && staff.status !== StaffStatus.RESIGNED) {
        throw new ConflictException(
          `Concurrent reactivation mutation detected; staff member is already in status ${staff.status}`,
        );
      }
    }

    if (staff.status !== StaffStatus.TERMINATED && staff.status !== StaffStatus.RESIGNED) {
      throw new BadRequestException("Staff member is not in an exited status (TERMINATED or RESIGNED)");
    }

    if (!dto.reason || dto.reason.trim().length < 10) {
      throw new BadRequestException("Reactivation reason must be at least 10 characters long");
    }
    const trimmedReason = dto.reason.trim();

    const newCycle = staff.currentCycle + 1;
    const effectiveDate = dto.effectiveDate ? new Date(dto.effectiveDate) : new Date();
    if (isNaN(effectiveDate.getTime())) {
      throw new BadRequestException("Invalid effectiveDate format");
    }

    return this.staffRepo.transaction(async (tx) => {
      // Authoritative exit history validation for the current employment cycle
      const exitRecords = await tx.staffStatusHistory.findMany({
        where: {
          staffProfileId: staff.id,
          cycle: staff.currentCycle,
          newStatus: { in: [StaffStatus.TERMINATED, StaffStatus.RESIGNED] },
        },
        orderBy: { effectiveDate: "desc" },
      });

      if (exitRecords.length !== 1) {
        throw new BadRequestException(
          `Reactivation requires exactly one authoritative exit history record for cycle ${staff.currentCycle}; found ${exitRecords.length}`,
        );
      }

      const exitRecord = exitRecords[0];

      if (exitRecord.newStatus !== staff.status) {
        throw new BadRequestException(
          `Exit history status (${exitRecord.newStatus}) does not match current profile status (${staff.status})`,
        );
      }

      const meta = exitRecord.metadata as Record<string, any> | null;
      if (!meta || meta.genre !== "EXIT") {
        throw new BadRequestException("Exit history record metadata is malformed or missing EXIT genre");
      }

      if (!staff.exitDate || !exitRecord.exitDate) {
        throw new BadRequestException("Staff profile or exit history record is missing exitDate");
      }

      const staffExitUtc = new Date(staff.exitDate).toISOString().slice(0, 10);
      const historyExitUtc = new Date(exitRecord.exitDate).toISOString().slice(0, 10);
      if (staffExitUtc !== historyExitUtc) {
        throw new BadRequestException(
          `Exit date calendar day mismatch: profile=${staffExitUtc}, history=${historyExitUtc}`,
        );
      }

      const updateResult = await tx.staffProfile.updateMany({
        where: {
          id: staff.id,
          status: staff.status,
          currentCycle: dto.expectedCycle || staff.currentCycle,
        },
        data: {
          status: StaffStatus.ACTIVE,
          exitDate: null,
          currentCycle: newCycle,
        },
      });

      if (updateResult.count === 0) {
        throw new ConflictException(
          "Concurrent reactivation mutation detected; employment cycle or status has changed",
        );
      }

      const updated = await tx.staffProfile.findUniqueOrThrow({
        where: { id: staff.id },
        include: {
          primaryCampus: true,
          campusAllocations: {
            include: {
              campus: true,
            },
          },
        },
      });

      await tx.staffStatusHistory.create({
        data: {
          tenantId: auth.tenantId,
          schoolId,
          staffProfileId: staff.id,
          previousStatus: staff.status,
          newStatus: StaffStatus.ACTIVE,
          cycle: newCycle,
          exitDate: null,
          reason: trimmedReason,
          metadata: {
            genre: "REINSTATEMENT",
            note: trimmedReason,
            previousCycle: staff.currentCycle,
            newCycle,
            ...(dto.metadata || {}),
          },
          changedByUserId: userId,
          effectiveDate,
        },
      });

      await tx.securityAuditLog.create({
        data: {
          userId,
          tenantId: auth.tenantId,
          action: AuditAction.STAFF_REACTIVATED,
          resource: staff.id,
          metadata: {
            previousStatus: staff.status,
            newStatus: StaffStatus.ACTIVE,
            previousCycle: staff.currentCycle,
            newCycle,
            reason: trimmedReason,
          },
        },
      });

      return updated;
    });
  }

  /**
   * 7. Link User Account
   * POST /api/v1/staff/:id/link-user
   */
  async linkUserAccount(
    userId: string,
    schoolId: string,
    staffId: string,
    dto: LinkStaffUserDto,
  ) {
    const auth = await this.authorizeStaffAccess(userId, schoolId);

    if (auth.isCampusRestricted) {
      throw new ForbiddenException("Campus-restricted administrators cannot link user accounts");
    }

    const staff = await this.staffRepo.findById(schoolId, staffId);
    if (!staff) {
      throw new NotFoundException("Staff profile not found");
    }

    if (staff.userId) {
      throw new BadRequestException("Staff profile is already linked to a user account");
    }

    const targetUser = await db.user.findUnique({
      where: { id: dto.userId },
      include: {
        tenantMemberships: {
          where: { tenantId: auth.tenantId, status: MembershipStatus.ACTIVE },
        },
        schoolAccess: {
          where: { tenantId: auth.tenantId, schoolId, status: MembershipStatus.ACTIVE },
        },
      },
    });
    if (!targetUser) {
      throw new NotFoundException("Target user account not found");
    }

    if (!targetUser.isActive) {
      throw new BadRequestException("Cannot link an inactive user account");
    }

    if (targetUser.isSuspended) {
      throw new BadRequestException("Cannot link a suspended user account");
    }

    if (targetUser.lockoutUntil && new Date(targetUser.lockoutUntil) > new Date()) {
      throw new BadRequestException("Cannot link a user account with an active security lockout");
    }

    if (!targetUser.tenantMemberships || targetUser.tenantMemberships.length === 0) {
      throw new BadRequestException("Target user does not have an active membership in this tenant");
    }

    if (!targetUser.schoolAccess || targetUser.schoolAccess.length === 0) {
      throw new BadRequestException("Target user does not have active access to this school");
    }

    const existingLink = await db.staffProfile.findFirst({
      where: {
        userId: dto.userId,
      },
    });
    if (existingLink) {
      throw new BadRequestException("User account is already linked to another staff profile");
    }

    return this.staffRepo.transaction(async (tx) => {
      // Re-verify uniqueness inside transaction to prevent concurrent race conditions
      const conflict = await tx.staffProfile.findFirst({
        where: { userId: dto.userId },
      });
      if (conflict) {
        throw new ConflictException("User account was linked concurrently to another staff profile");
      }

      const updateResult = await tx.staffProfile.updateMany({
        where: { id: staff.id, userId: null },
        data: {
          userId: dto.userId,
        },
      });

      if (updateResult.count === 0) {
        throw new ConflictException("Staff profile was concurrently linked to an account");
      }

      const updated = await tx.staffProfile.findUniqueOrThrow({
        where: { id: staff.id },
        include: {
          primaryCampus: true,
          campusAllocations: {
            include: {
              campus: true,
            },
          },
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
            },
          },
        },
      });

      await tx.securityAuditLog.create({
        data: {
          userId,
          tenantId: auth.tenantId,
          action: AuditAction.STAFF_ACCOUNT_LINKED,
          resource: staff.id,
          metadata: {
            linkedUserId: dto.userId,
          },
        },
      });

      return updated;
    });
  }

  /**
   * 7. Unlink User Account
   * DELETE /api/v1/staff/:id/link-user
   */
  async unlinkUserAccount(userId: string, schoolId: string, staffId: string) {
    const auth = await this.authorizeStaffAccess(userId, schoolId);

    if (auth.isCampusRestricted) {
      throw new ForbiddenException("Campus-restricted administrators cannot unlink user accounts");
    }

    const staff = await this.staffRepo.findById(schoolId, staffId);
    if (!staff) {
      throw new NotFoundException("Staff profile not found");
    }

    if (!staff.userId) {
      throw new BadRequestException("Staff profile is not linked to any user account");
    }

    const unlinkedUserId = staff.userId;

    return this.staffRepo.transaction(async (tx) => {
      const updateResult = await tx.staffProfile.updateMany({
        where: { id: staff.id, userId: unlinkedUserId },
        data: {
          userId: null,
        },
      });

      if (updateResult.count === 0) {
        throw new ConflictException("Staff profile account link was concurrently modified");
      }

      const updated = await tx.staffProfile.findUniqueOrThrow({
        where: { id: staff.id },
        include: {
          primaryCampus: true,
          campusAllocations: {
            include: {
              campus: true,
            },
          },
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
            },
          },
        },
      });

      await tx.securityAuditLog.create({
        data: {
          userId,
          tenantId: auth.tenantId,
          action: AuditAction.STAFF_ACCOUNT_UNLINKED,
          resource: staff.id,
          metadata: {
            unlinkedUserId,
          },
        },
      });

      return updated;
    });
  }
}
