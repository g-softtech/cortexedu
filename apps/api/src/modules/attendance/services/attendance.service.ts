import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  db,
  Prisma,
  PlatformRole,
  AttendanceStatus,
  AttendanceRegisterStatus,
  AttendanceAuditAction,
} from "@schoolos/database";
import { AttendanceRepository } from "../repositories/attendance.repository.js";
import { assertActiveClassAndArmScope } from "../../common/validation/academic-scope.validator.js";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import { AttendanceRosterService } from "./attendance-roster.service.js";
import { AttendanceAnalyticsService } from "./attendance-analytics.service.js";
import { SupportAccessService } from "../../common/auth/support-access.service.js";
import {
  QueryAttendanceRegistersDto,
  GetEligibleStudentsQueryDto,
  BulkCreateAttendanceRegisterDto,
  ReopenAttendanceRegisterDto,
  StudentAttendanceHistoryQueryDto,
  GetStudentAttendanceSummaryQueryDto,
  GetCohortAttendanceSummaryQueryDto,
  GetSchoolAttendanceSummaryQueryDto,
} from "../dto/attendance.dto.js";

export interface AttendanceAuthContext {
  tenantId: string;
  schoolId: string;
  userId: string;
  role: string;
  isAdmin: boolean;
  isTeacher: boolean;
  isPrimaryTeacher?: boolean;
  isGuardian: boolean;
  isStudent: boolean;
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly repo: AttendanceRepository,
    private readonly rosterService: AttendanceRosterService,
    private readonly analyticsService: AttendanceAnalyticsService,
    private readonly supportAccessService: SupportAccessService,
  ) {}

  /**
   * Authorize caller against tenant, school, and optional cohort context.
   */
  async authorizeCohortAccess(
    userId: string,
    schoolId: string,
    cohort?: { academicYearId?: string; classId?: string; classArmId?: string | null }
  ): Promise<AttendanceAuthContext> {
    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        tenantMemberships: {
          include: {
            roleAssignments: {
              include: { role: true },
            },
          },
        },
        schoolAccess: true,
      },
    });

    if (!user || user.isSuspended || !user.isActive) {
      throw new ForbiddenException("Authenticated identity not found or suspended.");
    }

    const school = await db.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw new NotFoundException("School not found.");
    }

    // 1. Platform Super Admin (requires active Support Access session)
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      await this.supportAccessService.assertSupportReadAccess(userId, schoolId, {
        resource: "attendance",
        sensitive: true,
      });
      return {
        tenantId: school.tenantId,
        schoolId,
        userId,
        role: "SUPER_ADMIN",
        isAdmin: true,
        isTeacher: false,
        isGuardian: false,
        isStudent: false,
      };
    }

    // 2. Tenant / School Membership
    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to this organization.");
    }

    const roleCodes = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);

    if (roleCodes.includes("TENANT_ADMIN")) {
      return {
        tenantId: school.tenantId,
        schoolId,
        userId,
        role: "ADMIN",
        isAdmin: true,
        isTeacher: false,
        isGuardian: false,
        isStudent: false,
      };
    }

    const hasSchoolAccess = user.schoolAccess.some((sa) => sa.schoolId === schoolId);
    if (!hasSchoolAccess) {
      throw new ForbiddenException("User lacks active authorization for this school.");
    }

    if (roleCodes.includes("SCHOOL_ADMIN")) {
      return {
        tenantId: school.tenantId,
        schoolId,
        userId,
        role: "ADMIN",
        isAdmin: true,
        isTeacher: false,
        isGuardian: false,
        isStudent: false,
      };
    }

    // 3. Teacher Role & Assignment Gate
    if (roleCodes.includes("TEACHER")) {
      if (!cohort?.classId) {
        // Teacher listing registers or accessing general query
        return {
          tenantId: school.tenantId,
          schoolId,
          userId,
          role: "TEACHER",
          isAdmin: false,
          isTeacher: true,
          isGuardian: false,
          isStudent: false,
        };
      }

      // Check TeacherSubjectAssignment for the target class/arm
      const staffProfile = await db.staffProfile.findFirst({
        where: {
          tenantId: school.tenantId,
          schoolId,
          userId,
          status: "ACTIVE",
        },
      });

      if (!staffProfile) {
        throw new ForbiddenException("Active staff profile not found for teacher.");
      }

      const assignments = await db.teacherSubjectAssignment.findMany({
        where: {
          tenantId: school.tenantId,
          schoolId,
          staffProfileId: staffProfile.id,
          classId: cohort.classId,
          ...(cohort.classArmId !== undefined && cohort.classArmId !== null
            ? {
                OR: [
                  { classArmId: cohort.classArmId },
                  { classArmId: null },
                ],
              }
            : {}),
          status: "ACTIVE",
          ...(cohort.academicYearId ? { academicYearId: cohort.academicYearId } : {}),
        },
      });

      if (!assignments || assignments.length === 0) {
        throw new ForbiddenException({
          code: "UNAUTHORIZED_COHORT_ACCESS",
          message: "You are not assigned to take or manage attendance for this class/arm.",
        });
      }

      const isPrimaryTeacher = assignments.some((a) => a.role === "PRIMARY");

      return {
        tenantId: school.tenantId,
        schoolId,
        userId,
        role: "TEACHER",
        isAdmin: false,
        isTeacher: true,
        isPrimaryTeacher,
        isGuardian: false,
        isStudent: false,
      };
    }

    throw new ForbiddenException("Insufficient permissions to access attendance module.");
  }

  /**
   * Authorize caller to view student attendance history.
   */
  async authorizeStudentHistoryAccess(
    userId: string,
    schoolId: string,
    studentId: string
  ): Promise<AttendanceAuthContext> {
    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        tenantMemberships: {
          include: {
            roleAssignments: {
              include: { role: true },
            },
          },
        },
        schoolAccess: true,
      },
    });

    if (!user || user.isSuspended || !user.isActive) {
      throw new ForbiddenException("Authenticated identity not found or suspended.");
    }

    const school = await db.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw new NotFoundException("School not found.");
    }

    const targetStudent = await db.student.findFirst({
      where: {
        id: studentId,
        tenantId: school.tenantId,
        schoolId,
      },
    });

    if (!targetStudent) {
      throw new NotFoundException("Student record not found in this school.");
    }

    // Super Admin
    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      return {
        tenantId: school.tenantId,
        schoolId,
        userId,
        role: "SUPER_ADMIN",
        isAdmin: true,
        isTeacher: false,
        isGuardian: false,
        isStudent: false,
      };
    }

    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to this organization.");
    }

    const roleCodes = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);

    // Admin
    if (roleCodes.includes("TENANT_ADMIN") || roleCodes.includes("SCHOOL_ADMIN")) {
      return {
        tenantId: school.tenantId,
        schoolId,
        userId,
        role: "ADMIN",
        isAdmin: true,
        isTeacher: false,
        isGuardian: false,
        isStudent: false,
      };
    }

    // Guardian
    if (roleCodes.includes("GUARDIAN")) {
      const guardian = await db.guardian.findFirst({
        where: {
          tenantId: school.tenantId,
          email: user.email,
        },
      });

      if (!guardian) {
        throw new ForbiddenException("Guardian profile not found.");
      }

      const link = await db.studentGuardian.findFirst({
        where: {
          guardianId: guardian.id,
          studentId,
        },
      });

      if (!link) {
        throw new ForbiddenException("You are not authorized as a guardian for this student.");
      }

      return {
        tenantId: school.tenantId,
        schoolId,
        userId,
        role: "GUARDIAN",
        isAdmin: false,
        isTeacher: false,
        isGuardian: true,
        isStudent: false,
      };
    }

    // Student (Self)
    if (roleCodes.includes("STUDENT")) {
      // Find student record linked by user credentials or student number
      const studentSelf = await db.student.findFirst({
        where: {
          tenantId: school.tenantId,
          schoolId,
          id: studentId,
          OR: [
            { studentNumber: user.email.split("@")[0].toUpperCase() },
            {
              firstName: { equals: user.firstName, mode: "insensitive" },
              lastName: { equals: user.lastName, mode: "insensitive" },
            },
          ],
        },
      });

      if (!studentSelf) {
        throw new ForbiddenException("Students may only access their own attendance history.");
      }

      return {
        tenantId: school.tenantId,
        schoolId,
        userId,
        role: "STUDENT",
        isAdmin: false,
        isTeacher: false,
        isGuardian: false,
        isStudent: true,
      };
    }

    // Teacher
    if (roleCodes.includes("TEACHER")) {
      return {
        tenantId: school.tenantId,
        schoolId,
        userId,
        role: "TEACHER",
        isAdmin: false,
        isTeacher: true,
        isGuardian: false,
        isStudent: false,
      };
    }

    throw new ForbiddenException("User lacks authorization to access student attendance history.");
  }

  /**
   * List registers with filters, scoped by user roles.
   */
  async getRegisters(userId: string, query: QueryAttendanceRegistersDto) {
    const auth = await this.authorizeCohortAccess(userId, query.schoolId, {
      academicYearId: query.academicYearId,
      classId: query.classId,
      classArmId: query.classArmId,
    });

    let allowedClassIds: string[] | undefined = undefined;

    // If teacher, restrict to their assigned classes
    if (auth.isTeacher && !auth.isAdmin) {
      const staffProfile = await db.staffProfile.findFirst({
        where: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          userId,
          status: "ACTIVE",
        },
      });

      if (!staffProfile) {
        return { total: 0, skip: query.skip, take: query.take, items: [] };
      }

      const assignments = await db.teacherSubjectAssignment.findMany({
        where: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          staffProfileId: staffProfile.id,
          status: "ACTIVE",
        },
        select: { classId: true },
      });

      allowedClassIds = Array.from(new Set(assignments.map((a) => a.classId)));
      if (allowedClassIds.length === 0) {
        return { total: 0, skip: query.skip, take: query.take, items: [] };
      }
    }

    const rawStartDate = query.date || query.startDate;
    const rawEndDate = query.date || query.endDate;
    const startDate = rawStartDate ? this.rosterService.normalizeDate(rawStartDate) : undefined;
    const endDate = rawEndDate ? this.rosterService.normalizeDate(rawEndDate) : undefined;

    return this.repo.listRegisters({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      academicYearId: query.academicYearId,
      termId: query.termId,
      classId: query.classId,
      classArmId: query.classArmId,
      campusId: query.campusId,
      status: query.status,
      startDate,
      endDate,
      allowedClassIds,
      skip: query.skip,
      take: query.take,
    });
  }

  /**
   * Fetch single register by ID.
   */
  async getRegisterById(userId: string, schoolId: string, registerId: string) {
    const register = await this.repo.findRegisterById("", schoolId, registerId);
    if (!register) {
      throw new NotFoundException("Attendance register not found.");
    }

    // Authorize caller against this register's cohort
    await this.authorizeCohortAccess(userId, schoolId, {
      academicYearId: register.academicYearId,
      classId: register.classId,
      classArmId: register.classArmId,
    });

    return register;
  }

  /**
   * Fetch eligible students for a cohort on an attendance date.
   */
  async getEligibleStudents(userId: string, query: GetEligibleStudentsQueryDto) {
    const auth = await this.authorizeCohortAccess(userId, query.schoolId, {
      academicYearId: query.academicYearId,
      classId: query.classId,
      classArmId: query.classArmId,
    });

    const targetDate = this.rosterService.normalizeDate(query.date);

    return this.rosterService.getEligibleStudents({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      academicYearId: query.academicYearId,
      classId: query.classId,
      classArmId: query.classArmId,
      campusId: query.campusId,
      date: targetDate,
    });
  }

  /**
   * Bulk create or update attendance register and records.
   */
  async bulkSaveRegister(userId: string, dto: BulkCreateAttendanceRegisterDto) {
    const auth = await this.authorizeCohortAccess(userId, dto.schoolId, {
      academicYearId: dto.academicYearId,
      classId: dto.classId,
      classArmId: dto.classArmId,
    });

    const targetDate = this.rosterService.normalizeDate(dto.date);

    // Validate excuse reasons before entering transaction
    if (dto.records && dto.records.length > 0) {
      for (const rec of dto.records) {
        if (rec.status === AttendanceStatus.EXCUSED) {
          if (!rec.excuseReason || rec.excuseReason.trim().length < 3) {
            throw new BadRequestException({
              code: "EXCUSE_REASON_REQUIRED",
              message: `Student ${rec.studentId}: An excuse reason of at least 3 characters is mandatory when status is EXCUSED.`,
            });
          }
        } else {
          if (rec.excuseReason && rec.excuseReason.trim().length > 0) {
            throw new BadRequestException({
              code: "EXCUSE_REASON_NOT_ALLOWED",
              message: `Student ${rec.studentId}: Excuse reason is not allowed when status is ${rec.status}.`,
            });
          }
        }
      }
    }

    // Resolve campusId: if not explicitly supplied but classArmId is given, inherit from arm
    let resolvedCampusId = dto.campusId ?? null;
    if (!resolvedCampusId && dto.classArmId) {
      const arm = await db.classArm.findUnique({
        where: { id: dto.classArmId },
        select: { campusId: true },
      });
      if (arm?.campusId) {
        resolvedCampusId = arm.campusId;
      }
    }

    // Execute atomic register creation/save in transaction
    try {
      return await db.$transaction(async (tx) => {
        // 1. Check if register exists
        let register = await tx.attendanceRegister.findFirst({
          where: {
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            classId: dto.classId,
            classArmId: dto.classArmId ?? null,
            campusId: resolvedCampusId,
            date: targetDate,
          },
        });

        let isNewRegister = false;

        if (register) {
          // Lock register row FOR UPDATE
          const locked = await this.repo.lockRegister(tx, auth.tenantId, auth.schoolId, register.id);
          if (!locked) {
            throw new NotFoundException("Attendance register could not be locked.");
          }

          if (locked.isFinalized) {
            throw new ConflictException({
              code: "REGISTER_LOCKED",
              message: "Cannot modify a finalized attendance register. It must be reopened by an administrator first.",
            });
          }
        } else {
          await assertActiveClassAndArmScope({
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            classId: dto.classId,
            classArmId: dto.classArmId,
            tx,
          });
          isNewRegister = true;
          // Create new register (triggers Stage 1 check_attendance_register_overlap trigger and advisory lock)
          register = await tx.attendanceRegister.create({
            data: {
              tenantId: auth.tenantId,
              schoolId: auth.schoolId,
              campusId: resolvedCampusId,
              academicYearId: dto.academicYearId,
              termId: dto.termId,
              classId: dto.classId,
              classArmId: dto.classArmId ?? null,
              date: targetDate,
              status: AttendanceRegisterStatus.DRAFT,
              isFinalized: false,
              createdByUserId: auth.userId,
            },
          });

          // Insert audit log
          await tx.attendanceAuditLog.create({
            data: {
              tenantId: auth.tenantId,
              schoolId: auth.schoolId,
              registerId: register.id,
              actorUserId: auth.userId,
              actorRole: auth.role,
              action: AttendanceAuditAction.REGISTER_CREATED,
              newStatus: AttendanceRegisterStatus.DRAFT,
            },
          });
        }

        // 2. Upsert student attendance records
        if (dto.records && dto.records.length > 0) {
          for (const input of dto.records) {
            const existing = await tx.attendanceRecord.findFirst({
              where: {
                registerId: register.id,
                studentId: input.studentId,
              },
            });

            const excuseReason = input.status === AttendanceStatus.EXCUSED ? input.excuseReason?.trim() : null;

            if (!existing) {
              const createdRecord = await tx.attendanceRecord.create({
                data: {
                  tenantId: auth.tenantId,
                  schoolId: auth.schoolId,
                  registerId: register.id,
                  studentId: input.studentId,
                  enrollmentId: input.enrollmentId,
                  status: input.status,
                  excuseReason,
                  markedByUserId: auth.userId,
                  markedAt: new Date(),
                },
              });

              await tx.attendanceAuditLog.create({
                data: {
                  tenantId: auth.tenantId,
                  schoolId: auth.schoolId,
                  registerId: register.id,
                  targetRecordId: createdRecord.id,
                  actorUserId: auth.userId,
                  actorRole: auth.role,
                  action: AttendanceAuditAction.RECORD_MARKED,
                  metadata: {
                    studentId: input.studentId,
                    status: input.status,
                  },
                },
              });
            } else {
              // Check if status or reason changed
              const statusChanged = existing.status !== input.status;
              const reasonChanged = (existing.excuseReason || null) !== excuseReason;

              if (statusChanged || reasonChanged) {
                const updatedRecord = await tx.attendanceRecord.update({
                  where: { id: existing.id },
                  data: {
                    status: input.status,
                    excuseReason,
                    markedByUserId: auth.userId,
                    markedAt: new Date(),
                  },
                });

                await tx.attendanceAuditLog.create({
                  data: {
                    tenantId: auth.tenantId,
                    schoolId: auth.schoolId,
                    registerId: register.id,
                    targetRecordId: updatedRecord.id,
                    actorUserId: auth.userId,
                    actorRole: auth.role,
                    action: AttendanceAuditAction.RECORD_UPDATED,
                    metadata: {
                      studentId: input.studentId,
                      oldStatus: existing.status,
                      newStatus: input.status,
                    },
                  },
                });
              }
            }
          }
        }

        // Return the register with populated records
        return tx.attendanceRegister.findUnique({
          where: { id: register.id },
          include: {
            records: {
              include: {
                student: true,
              },
            },
          },
        });
      });
    } catch (err: any) {
      const msg = err.message || "";
      if (msg.includes("ACTIVE_ARMS_EXIST_USE_ARM_REGISTER")) {
        throw new BadRequestException({
          code: "ACTIVE_ARMS_EXIST_USE_ARM_REGISTER",
          message: "Class has active arms for this campus scope; registers must be created at arm level.",
        });
      }
      if (msg.includes("NO_ACTIVE_ARMS_USE_CLASS_REGISTER")) {
        throw new BadRequestException({
          code: "NO_ACTIVE_ARMS_USE_CLASS_REGISTER",
          message: "Class has no active arms for this campus scope; registers must be created at class level.",
        });
      }
      if (msg.includes("ARM_CLASS_MISMATCH")) {
        throw new BadRequestException({
          code: "ARM_CLASS_MISMATCH",
          message: "Class arm does not belong to specified class.",
        });
      }
      if (msg.includes("ARM_INACTIVE")) {
        throw new BadRequestException({
          code: "ARM_INACTIVE",
          message: "Cannot create register for inactive or archived class arm.",
        });
      }
      if (msg.includes("ARM_CAMPUS_MISMATCH")) {
        throw new BadRequestException({
          code: "ARM_CAMPUS_MISMATCH",
          message: "Class arm campus does not match register campus.",
        });
      }
      if (msg.includes("CAMPUS_ARM_IN_SCHOOLWIDE_REGISTER_PROHIBITED")) {
        throw new BadRequestException({
          code: "CAMPUS_ARM_IN_SCHOOLWIDE_REGISTER_PROHIBITED",
          message: "School-wide register cannot reference a campus-specific arm.",
        });
      }
      if (msg.includes("CROSS_GRANULARITY_REGISTER_EXISTS")) {
        throw new ConflictException({
          code: "CROSS_GRANULARITY_REGISTER_EXISTS",
          message: "A conflicting register of different granularity already exists for this date and cohort.",
        });
      }
      throw err;
    }
  }

  /**
   * Finalize an attendance register.
   * Enforces completeness validation (0 unmarked, all eligible students accounted for, excuse reason valid).
   */
  async finalizeRegister(userId: string, schoolId: string, registerId: string) {
    return db.$transaction(async (tx) => {
      // 1. Lock register row FOR UPDATE
      const register = await tx.attendanceRegister.findFirst({
        where: { id: registerId, schoolId },
      });

      if (!register) {
        throw new NotFoundException("Attendance register not found.");
      }

      const auth = await this.authorizeCohortAccess(userId, schoolId, {
        academicYearId: register.academicYearId,
        classId: register.classId,
        classArmId: register.classArmId,
      });

      // Primary Teacher Gate for Attendance Finalization
      if (auth.isTeacher && !auth.isAdmin && !auth.isPrimaryTeacher) {
        throw new ForbiddenException({
          code: "PRIMARY_TEACHER_REQUIRED",
          message: "Only the designated primary teacher or an administrator may finalize the attendance register. Co-teachers and assistants may only record draft attendance.",
        });
      }

      const locked = await this.repo.lockRegister(tx, auth.tenantId, auth.schoolId, register.id);
      if (!locked) {
        throw new NotFoundException("Could not acquire lock on register.");
      }

      if (locked.isFinalized) {
        throw new ConflictException({
          code: "ALREADY_FINALIZED",
          message: "This attendance register is already finalized.",
        });
      }

      // 2. Fetch eligible students for this register's cohort and date
      const eligible = await this.rosterService.getEligibleStudents({
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: register.academicYearId,
        classId: register.classId,
        classArmId: register.classArmId,
        campusId: register.campusId,
        date: register.date,
      });

      // 3. Fetch all current records for this register
      const records = await tx.attendanceRecord.findMany({
        where: { registerId: register.id },
        include: {
          student: true,
        },
      });

      const recordMap = new Map<string, typeof records[0]>();
      for (const rec of records) {
        recordMap.set(rec.studentId, rec);
      }

      const missingStudents: Array<{ id: string; name: string }> = [];
      const unmarkedStudents: Array<{ id: string; name: string }> = [];

      for (const student of eligible) {
        const record = recordMap.get(student.studentId);
        if (!record) {
          missingStudents.push({
            id: student.studentId,
            name: `${student.lastName} ${student.firstName}`,
          });
        } else if (record.status === AttendanceStatus.UNMARKED) {
          unmarkedStudents.push({
            id: student.studentId,
            name: `${student.lastName} ${student.firstName}`,
          });
        }
      }

      if (missingStudents.length > 0 || unmarkedStudents.length > 0) {
        throw new BadRequestException({
          code: "INCOMPLETE_REGISTER",
          message: "All eligible students must have an evaluated attendance status before finalization.",
          unmarkedCount: unmarkedStudents.length,
          missingCount: missingStudents.length,
          unmarkedStudents,
          missingStudents,
        });
      }

      // 4. Update register status to FINALIZED
      const finalized = await tx.attendanceRegister.update({
        where: { id: register.id },
        data: {
          isFinalized: true,
          status: AttendanceRegisterStatus.FINALIZED,
          finalizedAt: new Date(),
          finalizedByUserId: auth.userId,
        },
      });

      // 5. Append immutable audit log
      await tx.attendanceAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          registerId: register.id,
          actorUserId: auth.userId,
          actorRole: auth.role,
          action: AttendanceAuditAction.REGISTER_FINALIZED,
          previousStatus: register.status,
          newStatus: AttendanceRegisterStatus.FINALIZED,
        },
      });

      return finalized;
    });
  }

  /**
   * Reopen a finalized attendance register with mandatory justification reason.
   * Gated to administrators only (SUPER_ADMIN, TENANT_ADMIN, SCHOOL_ADMIN).
   */
  async reopenRegister(userId: string, schoolId: string, registerId: string, dto: ReopenAttendanceRegisterDto) {
    const auth = await this.authorizeCohortAccess(userId, schoolId);

    if (!auth.isAdmin) {
      throw new ForbiddenException({
        code: "ADMINISTRATIVE_AUTHORITY_REQUIRED",
        message: "Only administrators can reopen a finalized attendance register.",
      });
    }

    const finalReason = (dto.reopenReason || dto.reason || "").trim();
    if (finalReason.length < 5) {
      throw new BadRequestException("A valid reopen reason of at least 5 characters is required.");
    }

    return db.$transaction(async (tx) => {
      const register = await tx.attendanceRegister.findFirst({
        where: { id: registerId, schoolId },
      });

      if (!register) {
        throw new NotFoundException("Attendance register not found.");
      }

      const locked = await this.repo.lockRegister(tx, auth.tenantId, auth.schoolId, register.id);
      if (!locked) {
        throw new NotFoundException("Could not acquire lock on register.");
      }

      if (!locked.isFinalized) {
        throw new BadRequestException({
          code: "REGISTER_NOT_FINALIZED",
          message: "Register is not currently finalized and does not require reopening.",
        });
      }

      const reopened = await tx.attendanceRegister.update({
        where: { id: register.id },
        data: {
          isFinalized: false,
          status: AttendanceRegisterStatus.REOPENED,
          finalizedAt: null,
          finalizedByUserId: null,
          reopenedAt: new Date(),
          reopenedByUserId: auth.userId,
          reopenReason: finalReason,
        },
      });

      await tx.attendanceAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          registerId: register.id,
          actorUserId: auth.userId,
          actorRole: auth.role,
          action: AttendanceAuditAction.REGISTER_REOPENED,
          previousStatus: AttendanceRegisterStatus.FINALIZED,
          newStatus: AttendanceRegisterStatus.REOPENED,
          reason: finalReason,
        },
      });

      return reopened;
    });
  }

  /**
   * Get student attendance history.
   */
  async getStudentAttendanceHistory(
    userId: string,
    schoolId: string,
    studentId: string,
    query: StudentAttendanceHistoryQueryDto
  ) {
    const auth = await this.authorizeStudentHistoryAccess(userId, schoolId, studentId);

    const rawStartDate = query.date || query.startDate;
    const rawEndDate = query.date || query.endDate;
    const startDate = rawStartDate ? this.rosterService.normalizeDate(rawStartDate) : undefined;
    const endDate = rawEndDate ? this.rosterService.normalizeDate(rawEndDate) : undefined;

    // Students and Guardians only see finalized registers
    const onlyFinalized = auth.isStudent || auth.isGuardian;

    return this.repo.findStudentAttendanceHistory({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      studentId,
      academicYearId: query.academicYearId,
      termId: query.termId,
      startDate,
      endDate,
      onlyFinalized,
      skip: query.skip,
      take: query.take,
    });
  }

  /**
   * Get authoritative term attendance summary for an individual student.
   */
  async getStudentAttendanceSummary(
    userId: string,
    schoolId: string,
    studentId: string,
    query: GetStudentAttendanceSummaryQueryDto
  ) {
    const auth = await this.authorizeStudentHistoryAccess(userId, schoolId, studentId);

    return this.analyticsService.calculateStudentTermAttendance({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      studentId,
      academicYearId: query.academicYearId,
      termId: query.termId,
    });
  }

  /**
   * Get cohort attendance summary (class or arm level).
   */
  async getCohortAttendanceSummary(
    userId: string,
    schoolId: string,
    query: GetCohortAttendanceSummaryQueryDto
  ) {
    const auth = await this.authorizeCohortAccess(userId, schoolId, {
      academicYearId: query.academicYearId,
      classId: query.classId,
      classArmId: query.classArmId,
    });

    const result = await this.analyticsService.calculateCohortAttendanceSummary({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      academicYearId: query.academicYearId,
      termId: query.termId,
      classId: query.classId,
      classArmId: query.classArmId,
      campusId: query.campusId,
    });

    return {
      ...result,
      policy: result.policyApplied,
      cohortSummary: {
        cohortAttendanceRate: result.cohortAttendancePercentage,
        cohortAttendanceRateDisplay:
          result.cohortAttendancePercentage !== null ? `${result.cohortAttendancePercentage}%` : "N/A",
        totalFinalizedRegisters: result.totalFinalizedRegisters,
        totalEligibleStudents: result.totalEnrolledStudents,
        rawCounts: result.totals,
      },
      studentBreakdown: result.students.map((s) => ({
        studentId: s.studentId,
        studentNumber: s.studentNumber,
        firstName: s.firstName,
        lastName: s.lastName,
        attendanceRate: s.summary.attendancePercentage,
        attendanceRateDisplay:
          s.summary.attendancePercentage !== null ? `${s.summary.attendancePercentage}%` : "N/A",
        rawCounts: {
          present: s.summary.daysPresent,
          late: s.summary.daysLate,
          absent: s.summary.daysAbsent,
          excused: s.summary.daysExcused,
        },
        evaluatedDays: s.summary.totalEvaluatedSessions,
      })),
    };
  }

  /**
   * Get school or campus level attendance summary.
   * Gated to administrators.
   */
  async getSchoolAttendanceSummary(
    userId: string,
    schoolId: string,
    query: GetSchoolAttendanceSummaryQueryDto
  ) {
    const auth = await this.authorizeCohortAccess(userId, schoolId);

    if (!auth.isAdmin) {
      throw new ForbiddenException({
        code: "ADMINISTRATIVE_AUTHORITY_REQUIRED",
        message: "Only administrators can view school-level attendance analytics.",
      });
    }

    const result = await this.analyticsService.calculateSchoolAttendanceSummary({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      academicYearId: query.academicYearId,
      termId: query.termId,
      campusId: query.campusId,
    });

    return {
      ...result,
      schoolAttendanceRate: result.overallAttendancePercentage,
      classBreakdown: result.classBreakdowns,
    };
  }
}
