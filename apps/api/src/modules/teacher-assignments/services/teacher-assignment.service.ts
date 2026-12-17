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
  PrismaClient,
  PlatformRole,
  AssignmentRole,
  AssignmentStatus,
  StaffStatus,
  StaffType,
  SubjectStatus,
  AcademicStatus,
} from "@schoolos/database";
import { TeacherAssignmentRepository } from "../repositories/teacher-assignment.repository.js";
import {
  CreateTeacherAssignmentDto,
  UpdateTeacherAssignmentDto,
  TeacherAssignmentQueryDto,
} from "../dto/teacher-assignment.dto.js";

export interface ResolvedContext {
  tenantId: string;
  school: any;
  isCampusRestricted: boolean;
  authorizedCampusId: string | null;
  role: string;
}

@Injectable()
export class TeacherAssignmentService {
  constructor(private readonly repo: TeacherAssignmentRepository) {}

  /**
   * Authoritative Context Resolution for Teacher Assignments:
   * SUPER_ADMIN: Unrestricted platform-wide authority.
   * TENANT_ADMIN: Unrestricted organization-wide authority.
   * SCHOOL_ADMIN: School-wide administrative authority.
   *               If userSchoolAccess has campusId !== null, administrator is campus-restricted.
   * TEACHER: Authorized ONLY for teacher self-service (my-assignments) and viewing their own assignment.
   *          Denied from administrative management.
   */
  async resolveContext(
    userId: string,
    schoolId: string,
    requireAdmin: boolean = true
  ): Promise<ResolvedContext> {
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

    const school = await this.repo.client.school.findUnique({ where: { id: schoolId } });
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
      };
    }

    // School Access check
    const access = user.schoolAccess.find((a) => a.schoolId === schoolId);
    if (!access) {
      throw new ForbiddenException("User lacks authorization for this school");
    }

    if (requireAdmin) {
      if (roles.includes("TEACHER") && !roles.includes("SCHOOL_ADMIN")) {
        throw new ForbiddenException("Teachers lack administrative authority for teacher assignment management");
      }
      if (!roles.includes("SCHOOL_ADMIN")) {
        throw new ForbiddenException("User lacks required administrative authority for teacher assignment management");
      }
    }

    return {
      tenantId: school.tenantId,
      school,
      isCampusRestricted: access.campusId !== null,
      authorizedCampusId: access.campusId,
      role: roles.includes("SCHOOL_ADMIN") ? "SCHOOL_ADMIN" : "TEACHER",
    };
  }

  /**
   * Evaluates whether an assignment has a campus allocation mismatch.
   * Used for non-destructive retention and warning badge rendering.
   */
  private checkCampusAllocationMismatch(assignment: any, activeCampusesCount: number, singleCampusId: string | null): boolean {
    const staff = assignment.staffProfile;
    if (!staff) return false;

    // Determine arm campus
    let armCampusId = assignment.classArm?.campusId || null;
    if (!armCampusId && activeCampusesCount === 1) {
      armCampusId = singleCampusId;
    }

    if (!armCampusId) {
      return false;
    }

    const matchesPrimary = staff.primaryCampusId === armCampusId;
    const matchesSecondary = Array.isArray(staff.campusAllocations) && staff.campusAllocations.some((ca: any) => ca.campusId === armCampusId);

    return !(matchesPrimary || matchesSecondary);
  }

  async getAssignments(userId: string, schoolId: string, query: TeacherAssignmentQueryDto) {
    const auth = await this.resolveContext(userId, schoolId, true);

    const activeCampuses = await this.repo.client.campus.findMany({
      where: { tenantId: auth.tenantId, schoolId, status: "ACTIVE" },
    });
    const singleCampusId = activeCampuses.length === 1 ? activeCampuses[0].id : null;

    let effectiveCampusId: string | undefined = undefined;
    if (query.campusId) {
      if (auth.isCampusRestricted && query.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot access assignments for a campus outside your authorized jurisdiction");
      }
      const campusExists = await this.repo.client.campus.findFirst({
        where: { id: query.campusId, tenantId: auth.tenantId, schoolId },
      });
      if (!campusExists) {
        throw new BadRequestException("Campus does not belong to the target school");
      }
      effectiveCampusId = query.campusId;
    } else if (auth.isCampusRestricted) {
      effectiveCampusId = auth.authorizedCampusId || undefined;
    }

    // Handle classArmId filter: 'null' or 'CLASS_WIDE' -> null (class-wide)
    let parsedClassArmId: string | null | undefined = undefined;
    if (query.classArmId !== undefined) {
      if (query.classArmId === "null" || query.classArmId === "CLASS_WIDE" || query.classArmId === "") {
        parsedClassArmId = null;
      } else {
        parsedClassArmId = query.classArmId;
      }
    }

    // Default status to ACTIVE unless explicitly requested as INACTIVE or ALL
    let parsedStatus: AssignmentStatus | undefined = AssignmentStatus.ACTIVE;
    if (query.status === "ALL") {
      parsedStatus = undefined;
    } else if (query.status === "INACTIVE") {
      parsedStatus = AssignmentStatus.INACTIVE;
    }

    const result = await this.repo.findMany(
      {
        tenantId: auth.tenantId,
        schoolId,
        academicYearId: query.academicYearId,
        subjectId: query.subjectId,
        classId: query.classId,
        classArmId: parsedClassArmId,
        staffProfileId: query.staffProfileId,
        role: query.role,
        status: parsedStatus,
        campusId: effectiveCampusId,
      },
      query.page || 1,
      query.limit || 10
    );

    // Decorate items with campusAllocationMismatch flag
    const decoratedItems = result.items.map((item) => ({
      ...item,
      campusAllocationMismatch: this.checkCampusAllocationMismatch(item, activeCampuses.length, singleCampusId),
    }));

    return {
      ...result,
      items: decoratedItems,
    };
  }

  async getMyAssignments(userId: string, schoolId: string, academicYearId?: string) {
    // Allows TEACHER
    const auth = await this.resolveContext(userId, schoolId, false);

    const activeCampuses = await this.repo.client.campus.findMany({
      where: { tenantId: auth.tenantId, schoolId, status: "ACTIVE" },
    });
    const singleCampusId = activeCampuses.length === 1 ? activeCampuses[0].id : null;

    const result = await this.repo.findByTeacherUserId(userId, schoolId, academicYearId, auth.tenantId);

    const decoratedItems = result.items.map((item) => ({
      ...item,
      campusAllocationMismatch: this.checkCampusAllocationMismatch(item, activeCampuses.length, singleCampusId),
    }));

    return {
      ...result,
      items: decoratedItems,
    };
  }

  async getAssignmentById(userId: string, schoolId: string, id: string) {
    const auth = await this.resolveContext(userId, schoolId, false);

    const assignment = await this.repo.findById(auth.tenantId, schoolId, id);
    if (!assignment) {
      throw new NotFoundException("Teacher subject assignment not found");
    }

    // If caller is TEACHER, enforce self-service isolation
    if (auth.role === "TEACHER") {
      if (assignment.staffProfile?.userId !== userId) {
        throw new ForbiddenException("Cannot view teaching assignments belonging to other staff");
      }
    }

    // If campus-restricted admin, verify campus match
    if (auth.isCampusRestricted) {
      if (assignment.classArm && assignment.classArm.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot access teaching assignments outside your authorized campus");
      }
      if (!assignment.classArm) {
        throw new ForbiddenException("Campus-restricted administrators cannot access class-wide assignments");
      }
    }

    const activeCampuses = await this.repo.client.campus.findMany({
      where: { tenantId: auth.tenantId, schoolId, status: "ACTIVE" },
    });
    const singleCampusId = activeCampuses.length === 1 ? activeCampuses[0].id : null;

    return {
      ...assignment,
      campusAllocationMismatch: this.checkCampusAllocationMismatch(assignment, activeCampuses.length, singleCampusId),
    };
  }

  /**
   * Concurrency-Safe Assignment Creation
   * Enforces Parent Class Mutex Lock inside an interactive transaction.
   */
  async createAssignment(userId: string, schoolId: string, dto: CreateTeacherAssignmentDto) {
    const auth = await this.resolveContext(userId, schoolId, true);

    // 1. Validate Academic Year (Mandatory explicit parameter)
    if (!dto.academicYearId) {
      throw new BadRequestException("academicYearId is a mandatory explicit parameter");
    }
    const academicYear = await this.repo.client.academicYear.findFirst({
      where: { id: dto.academicYearId, tenantId: auth.tenantId, schoolId },
    });
    if (!academicYear) {
      throw new NotFoundException("Academic year not found for this school");
    }
    if (academicYear.status !== AcademicStatus.ACTIVE) {
      throw new BadRequestException("Cannot create assignments in an inactive academic year");
    }

    // 2. Validate Subject
    const subject = await this.repo.client.subject.findFirst({
      where: { id: dto.subjectId, tenantId: auth.tenantId, schoolId },
    });
    if (!subject) {
      throw new NotFoundException("Subject not found for this school");
    }
    if (subject.status !== SubjectStatus.ACTIVE) {
      throw new BadRequestException("Cannot assign teacher to an archived subject. Restore subject first.");
    }

    // 3. Validate Staff Profile
    const teacher = await this.repo.client.staffProfile.findFirst({
      where: { id: dto.staffProfileId, tenantId: auth.tenantId, schoolId },
      include: { campusAllocations: true },
    });
    if (!teacher) {
      throw new NotFoundException("Staff profile not found for this school");
    }
    if (teacher.status !== StaffStatus.ACTIVE) {
      throw new BadRequestException(`Cannot assign staff member with status '${teacher.status}'. Staff must be ACTIVE.`);
    }
    if (teacher.staffType !== StaffType.TEACHING) {
      throw new BadRequestException(`Cannot assign non-teaching staff member ('${teacher.staffType}') to academic subjects.`);
    }

    // 4. Validate Class
    const classEntity = await this.repo.client.class.findFirst({
      where: { id: dto.classId, tenantId: auth.tenantId, schoolId },
      include: { arms: true },
    });
    if (!classEntity) {
      throw new NotFoundException("Class not found for this school");
    }
    if (classEntity.status !== AcademicStatus.ACTIVE) {
      throw new BadRequestException("Cannot create assignments in an inactive class");
    }

    // 5. Fetch Active Campuses for School
    const activeCampuses = await this.repo.client.campus.findMany({
      where: { tenantId: auth.tenantId, schoolId, status: "ACTIVE" },
    });
    const isSingleCampus = activeCampuses.length === 1;
    const singleCampus = isSingleCampus ? activeCampuses[0] : null;

    // 6. Validate Arm & Campus Semantics
    let classArm: any = null;
    if (dto.classArmId) {
      classArm = classEntity.arms.find((a) => a.id === dto.classArmId);
      if (!classArm) {
        throw new NotFoundException("Class arm not found or does not belong to the specified class");
      }
      if (classArm.status !== AcademicStatus.ACTIVE) {
        throw new BadRequestException("Cannot create assignments for an inactive class arm");
      }

      // Campus-restricted admin check
      if (auth.isCampusRestricted) {
        if (classArm.campusId !== auth.authorizedCampusId) {
          throw new ForbiddenException("Cannot manage teaching assignments outside your authorized campus.");
        }
      }

      // Determine arm campus location
      let targetCampusId: string | null = classArm.campusId;
      if (!targetCampusId) {
        if (isSingleCampus && singleCampus) {
          targetCampusId = singleCampus.id;
        } else {
          // Multi-campus school: fail-closed!
          throw new BadRequestException("Class arm lacks campus assignment in a multi-campus school. Configure campus on class arm before assigning teacher.");
        }
      }

      // Verify teacher campus allocation (Decision C)
      const hasAllocation =
        teacher.primaryCampusId === targetCampusId ||
        teacher.campusAllocations.some((ca) => ca.campusId === targetCampusId);

      if (!hasAllocation) {
        throw new BadRequestException("Assigned teacher is not allocated to the campus where this class arm is located.");
      }
    } else {
      // Class-Wide Assignment Requested
      if (auth.isCampusRestricted) {
        throw new ForbiddenException("Campus-restricted administrators cannot create class-wide assignments.");
      }

      if (classEntity.arms.length === 0) {
        if (!isSingleCampus) {
          throw new BadRequestException("Cannot assign teacher to unpartitioned class in multi-campus school. Define class arms with campuses first.");
        }
        // Single campus school with no arms: teacher must be allocated to single campus
        if (teacher.primaryCampusId !== singleCampus!.id && !teacher.campusAllocations.some(ca => ca.campusId === singleCampus!.id)) {
          throw new BadRequestException("Assigned teacher is not allocated to the school campus.");
        }
      } else {
        // Class has arms
        if (!isSingleCampus) {
          // Check for incomplete coverage
          const armsWithoutCampus = classEntity.arms.filter((a) => !a.campusId);
          if (armsWithoutCampus.length > 0) {
            throw new BadRequestException("Class arm campus coverage is incomplete.");
          }

          // Check distinct campus IDs across arms (Decision B)
          const distinctCampusIds = Array.from(new Set(classEntity.arms.map((a) => a.campusId)));
          if (distinctCampusIds.length > 1) {
            throw new BadRequestException("Class has arms stationed across multiple campuses. Assignments must be arm-specific rather than class-wide.");
          }

          // All arms on single campus in multi-campus school
          const classCampusId = distinctCampusIds[0];
          const hasAllocation =
            teacher.primaryCampusId === classCampusId ||
            teacher.campusAllocations.some((ca) => ca.campusId === classCampusId);
          if (!hasAllocation) {
            throw new BadRequestException("Assigned teacher is not allocated to the campus where this class is located.");
          }
        } else {
          // Single campus school: teacher must be allocated to single campus
          const hasAllocation =
            teacher.primaryCampusId === singleCampus!.id ||
            teacher.campusAllocations.some((ca) => ca.campusId === singleCampus!.id);
          if (!hasAllocation) {
            throw new BadRequestException("Assigned teacher is not allocated to the school campus.");
          }
        }
      }
    }

    // 7. Interactive Transaction with Parent Class Row Mutex
    try {
      const created = await this.repo.client.$transaction(async (tx) => {
        // Step 7.1: Acquire exclusive mutex lock on Class row
        const locked = await this.repo.lockClassRow(tx, auth.tenantId, schoolId, dto.classId);
        if (!locked) {
          throw new NotFoundException("Target class not found");
        }

        // Step 7.2: Post-Lock Bidirectional Conflict Re-check
        if (!dto.classArmId) {
          // Class-wide requested: re-check that NO active arm-specific assignments exist
          const armConflictCount = await tx.teacherSubjectAssignment.count({
            where: {
              tenantId: auth.tenantId,
              schoolId,
              academicYearId: dto.academicYearId,
              subjectId: dto.subjectId,
              classId: dto.classId,
              classArmId: { not: null },
              status: AssignmentStatus.ACTIVE,
            },
          });
          if (armConflictCount > 0) {
            throw new ConflictException("Cannot create class-wide assignment: active arm-specific assignments already exist for this subject.");
          }
        } else {
          // Arm-specific requested: re-check that NO active class-wide assignment exists
          const classWideConflictCount = await tx.teacherSubjectAssignment.count({
            where: {
              tenantId: auth.tenantId,
              schoolId,
              academicYearId: dto.academicYearId,
              subjectId: dto.subjectId,
              classId: dto.classId,
              classArmId: null,
              status: AssignmentStatus.ACTIVE,
            },
          });
          if (classWideConflictCount > 0) {
            throw new ConflictException("Cannot create arm-specific assignment: an active class-wide assignment already covers this subject.");
          }
        }

        // Step 7.3: Single Active PRIMARY Teacher Check
        const role = dto.role || AssignmentRole.PRIMARY;
        if (role === AssignmentRole.PRIMARY) {
          const primaryConflictCount = await tx.teacherSubjectAssignment.count({
            where: {
              tenantId: auth.tenantId,
              schoolId,
              academicYearId: dto.academicYearId,
              subjectId: dto.subjectId,
              classId: dto.classId,
              classArmId: dto.classArmId || null,
              role: AssignmentRole.PRIMARY,
              status: AssignmentStatus.ACTIVE,
            },
          });
          if (primaryConflictCount > 0) {
            throw new ConflictException("An active primary teacher is already assigned to this cohort.");
          }
        }

        // Step 7.4: Duplicate Teacher Check
        const dupCount = await tx.teacherSubjectAssignment.count({
          where: {
            tenantId: auth.tenantId,
            schoolId,
            academicYearId: dto.academicYearId,
            staffProfileId: dto.staffProfileId,
            subjectId: dto.subjectId,
            classId: dto.classId,
            classArmId: dto.classArmId || null,
            status: AssignmentStatus.ACTIVE,
          },
        });
        if (dupCount > 0) {
          throw new ConflictException("This teacher already holds an active assignment for this cohort.");
        }

        // Step 7.5: Insert new assignment
        return tx.teacherSubjectAssignment.create({
          data: {
            tenantId: auth.tenantId,
            schoolId,
            academicYearId: dto.academicYearId,
            staffProfileId: dto.staffProfileId,
            subjectId: dto.subjectId,
            classId: dto.classId,
            classArmId: dto.classArmId || null,
            role,
            status: AssignmentStatus.ACTIVE,
            notes: dto.notes || null,
          },
          include: {
            staffProfile: {
              include: {
                primaryCampus: true,
                campusAllocations: { include: { campus: true } },
              },
            },
            subject: true,
            class: true,
            classArm: { include: { campus: true } },
            academicYear: true,
          },
        });
      });

      return {
        ...created,
        campusAllocationMismatch: false,
      };
    } catch (err: any) {
      if (err.code === "P2002") {
        throw new ConflictException("A conflicting active teaching assignment already exists for this cohort.");
      }
      throw err;
    }
  }

  /**
   * Concurrency-Safe Role / Notes Update
   * Re-checks single PRIMARY teacher invariant under Parent Class Row Lock.
   */
  async updateAssignment(
    userId: string,
    schoolId: string,
    id: string,
    dto: UpdateTeacherAssignmentDto
  ) {
    const auth = await this.resolveContext(userId, schoolId, true);

    const assignment = await this.repo.findById(auth.tenantId, schoolId, id);
    if (!assignment) {
      throw new NotFoundException("Teacher subject assignment not found");
    }

    if (auth.isCampusRestricted) {
      if (assignment.classArm && assignment.classArm.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot manage teaching assignments outside your authorized campus");
      }
      if (!assignment.classArm) {
        throw new ForbiddenException("Campus-restricted administrators cannot modify class-wide assignments");
      }
    }

    try {
      const updated = await this.repo.client.$transaction(async (tx) => {
        // Lock parent class
        await this.repo.lockClassRow(tx, auth.tenantId, schoolId, assignment.classId);

        // If promoting to PRIMARY, ensure no other active primary teacher exists
        if (dto.role === AssignmentRole.PRIMARY && assignment.role !== AssignmentRole.PRIMARY) {
          const primaryConflict = await tx.teacherSubjectAssignment.count({
            where: {
              tenantId: auth.tenantId,
              schoolId,
              academicYearId: assignment.academicYearId,
              subjectId: assignment.subjectId,
              classId: assignment.classId,
              classArmId: assignment.classArmId,
              role: AssignmentRole.PRIMARY,
              status: AssignmentStatus.ACTIVE,
              id: { not: id },
            },
          });
          if (primaryConflict > 0) {
            throw new ConflictException("An active primary teacher is already assigned to this cohort.");
          }
        }

        const updateData: any = {};
        if (dto.role) updateData.role = dto.role;
        if (dto.notes !== undefined) updateData.notes = dto.notes;

        return tx.teacherSubjectAssignment.update({
          where: { id },
          data: updateData,
          include: {
            staffProfile: {
              include: {
                primaryCampus: true,
                campusAllocations: { include: { campus: true } },
              },
            },
            subject: true,
            class: true,
            classArm: { include: { campus: true } },
            academicYear: true,
          },
        });
      });

      const activeCampuses = await this.repo.client.campus.findMany({
        where: { tenantId: auth.tenantId, schoolId, status: "ACTIVE" },
      });
      const singleCampusId = activeCampuses.length === 1 ? activeCampuses[0].id : null;

      return {
        ...updated,
        campusAllocationMismatch: this.checkCampusAllocationMismatch(updated, activeCampuses.length, singleCampusId),
      };
    } catch (err: any) {
      if (err.code === "P2002") {
        throw new ConflictException("A conflicting active teaching assignment already exists for this cohort.");
      }
      throw err;
    }
  }

  /**
   * Concurrency-Safe Soft Deactivation
   */
  async deactivateAssignment(userId: string, schoolId: string, id: string) {
    const auth = await this.resolveContext(userId, schoolId, true);

    const assignment = await this.repo.findById(auth.tenantId, schoolId, id);
    if (!assignment) {
      throw new NotFoundException("Teacher subject assignment not found");
    }

    if (auth.isCampusRestricted) {
      if (assignment.classArm && assignment.classArm.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot manage teaching assignments outside your authorized campus");
      }
      if (!assignment.classArm) {
        throw new ForbiddenException("Campus-restricted administrators cannot modify class-wide assignments");
      }
    }

    const updated = await this.repo.client.$transaction(async (tx) => {
      await this.repo.lockClassRow(tx, auth.tenantId, schoolId, assignment.classId);

      return tx.teacherSubjectAssignment.update({
        where: { id },
        data: { status: AssignmentStatus.INACTIVE },
        include: {
          staffProfile: {
            include: {
              primaryCampus: true,
              campusAllocations: { include: { campus: true } },
            },
          },
          subject: true,
          class: true,
          classArm: { include: { campus: true } },
          academicYear: true,
        },
      });
    });

    const activeCampuses = await this.repo.client.campus.findMany({
      where: { tenantId: auth.tenantId, schoolId, status: "ACTIVE" },
    });
    const singleCampusId = activeCampuses.length === 1 ? activeCampuses[0].id : null;

    return {
      ...updated,
      campusAllocationMismatch: this.checkCampusAllocationMismatch(updated, activeCampuses.length, singleCampusId),
    };
  }

  /**
   * Concurrency-Safe Reactivation with Full Collision Re-checks
   */
  async reactivateAssignment(userId: string, schoolId: string, id: string) {
    const auth = await this.resolveContext(userId, schoolId, true);

    const assignment = await this.repo.findById(auth.tenantId, schoolId, id);
    if (!assignment) {
      throw new NotFoundException("Teacher subject assignment not found");
    }

    if (assignment.status === AssignmentStatus.ACTIVE) {
      throw new BadRequestException("Assignment is already active.");
    }

    if (auth.isCampusRestricted) {
      if (assignment.classArm && assignment.classArm.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot manage teaching assignments outside your authorized campus");
      }
      if (!assignment.classArm) {
        throw new ForbiddenException("Campus-restricted administrators cannot modify class-wide assignments");
      }
    }

    try {
      const reactivated = await this.repo.client.$transaction(async (tx) => {
        // Step 1: Lock parent Class row
        await this.repo.lockClassRow(tx, auth.tenantId, schoolId, assignment.classId);

        // Step 2: Bidirectional conflict check
        if (!assignment.classArmId) {
          // Class-wide: verify no active arm assignments exist
          const armConflictCount = await tx.teacherSubjectAssignment.count({
            where: {
              tenantId: auth.tenantId,
              schoolId,
              academicYearId: assignment.academicYearId,
              subjectId: assignment.subjectId,
              classId: assignment.classId,
              classArmId: { not: null },
              status: AssignmentStatus.ACTIVE,
            },
          });
          if (armConflictCount > 0) {
            throw new ConflictException("Cannot reactivate class-wide assignment: active arm-specific assignments currently exist for this subject.");
          }
        } else {
          // Arm-specific: verify no active class-wide assignment exists
          const classWideConflictCount = await tx.teacherSubjectAssignment.count({
            where: {
              tenantId: auth.tenantId,
              schoolId,
              academicYearId: assignment.academicYearId,
              subjectId: assignment.subjectId,
              classId: assignment.classId,
              classArmId: null,
              status: AssignmentStatus.ACTIVE,
            },
          });
          if (classWideConflictCount > 0) {
            throw new ConflictException("Cannot reactivate arm-specific assignment: an active class-wide assignment currently covers this subject.");
          }
        }

        // Step 3: Single active PRIMARY teacher check
        if (assignment.role === AssignmentRole.PRIMARY) {
          const primaryConflictCount = await tx.teacherSubjectAssignment.count({
            where: {
              tenantId: auth.tenantId,
              schoolId,
              academicYearId: assignment.academicYearId,
              subjectId: assignment.subjectId,
              classId: assignment.classId,
              classArmId: assignment.classArmId,
              role: AssignmentRole.PRIMARY,
              status: AssignmentStatus.ACTIVE,
              id: { not: id },
            },
          });
          if (primaryConflictCount > 0) {
            throw new ConflictException("Cannot reactivate: an active primary teacher is already assigned to this cohort.");
          }
        }

        // Step 4: Duplicate teacher check
        const dupCount = await tx.teacherSubjectAssignment.count({
          where: {
            tenantId: auth.tenantId,
            schoolId,
            academicYearId: assignment.academicYearId,
            staffProfileId: assignment.staffProfileId,
            subjectId: assignment.subjectId,
            classId: assignment.classId,
            classArmId: assignment.classArmId,
            status: AssignmentStatus.ACTIVE,
            id: { not: id },
          },
        });
        if (dupCount > 0) {
          throw new ConflictException("Cannot reactivate: this teacher already holds an active assignment for this cohort.");
        }

        return tx.teacherSubjectAssignment.update({
          where: { id },
          data: { status: AssignmentStatus.ACTIVE },
          include: {
            staffProfile: {
              include: {
                primaryCampus: true,
                campusAllocations: { include: { campus: true } },
              },
            },
            subject: true,
            class: true,
            classArm: { include: { campus: true } },
            academicYear: true,
          },
        });
      });

      const activeCampuses = await this.repo.client.campus.findMany({
        where: { tenantId: auth.tenantId, schoolId, status: "ACTIVE" },
      });
      const singleCampusId = activeCampuses.length === 1 ? activeCampuses[0].id : null;

      return {
        ...reactivated,
        campusAllocationMismatch: this.checkCampusAllocationMismatch(reactivated, activeCampuses.length, singleCampusId),
      };
    } catch (err: any) {
      if (err.code === "P2002") {
        throw new ConflictException("A conflicting active teaching assignment already exists for this cohort.");
      }
      throw err;
    }
  }

  /**
   * Absolute Prohibition of Physical Deletion (Step 5D.2 Design Contract)
   */
  async deleteAssignment(userId: string, schoolId: string, id: string): Promise<void> {
    throw new MethodNotAllowedException(
      "Physical deletion of teacher subject assignments is strictly prohibited. Use deactivation instead."
    );
  }
}
