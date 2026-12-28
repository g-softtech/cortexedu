import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { db, PlatformRole, EnrollmentStatus, AuditAction, AcademicStatus } from "@schoolos/database";
import { StudentsRepository } from "../repositories/students.repository.js";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";
import {
  CreateStudentDto,
  UpdateStudentDto,
  CreateGuardianDto,
  UpdateGuardianDto,
  LinkGuardianDto,
  UpdateGuardianAuthorityDto,
  CreateEnrollmentDto,
  TransferEnrollmentDto,
  WithdrawEnrollmentDto,
} from "../dto/students.dto.js";

import { SupportAccessService } from "../../common/auth/support-access.service";

@Injectable()
export class StudentsService {
  constructor(
    private readonly studentsRepo: StudentsRepository,
    private readonly supportAccessService: SupportAccessService,
  ) {}

  /**
   * Authorize caller access to target school and derive tenant context
   */
  private async authorizeSchoolAccess(userId: string, schoolId: string) {
    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        tenantMemberships: {
          include: {
            roleAssignments: {
              include: {
                role: true,
              },
            },
          },
        },
        schoolAccess: {
          include: { school: true, campus: true },
        },
      },
    });

    if (!user) {
      throw new ForbiddenException("Authenticated identity not found");
    }

    if (!schoolId) {
      throw new BadRequestException("schoolId query parameter is required");
    }

    const school = await db.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw new NotFoundException("School not found");
    }

    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      await this.supportAccessService.assertSupportReadAccess(userId, schoolId, {
        resource: "students",
        sensitive: true,
      });
      return {
        tenantId: school.tenantId,
        school,
        isCampusRestricted: false,
        authorizedCampusId: null,
      };
    }

    // Check membership in the school's tenant
    const membership = user.tenantMemberships.find(
      (m) => m.tenantId === school.tenantId && m.status === "ACTIVE",
    );
    if (!membership) {
      throw new ForbiddenException("User does not belong to this organization");
    }

    // Check if user is a Tenant Admin
    const roles = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);
    const isTenantAdmin = roles.includes("TENANT_ADMIN");

    if (isTenantAdmin) {
      return {
        tenantId: school.tenantId,
        school,
        isCampusRestricted: false,
        authorizedCampusId: null,
      };
    }

    // Check school access
    const access = user.schoolAccess.find((a) => a.schoolId === schoolId && a.status === "ACTIVE");
    if (!access) {
      throw new ForbiddenException("User lacks authorization for this school");
    }

    return {
      tenantId: access.tenantId,
      school: access.school,
      isCampusRestricted: access.campusId !== null,
      authorizedCampusId: access.campusId,
    };
  }

  async getStudents(
    userId: string,
    schoolId: string,
    filter: { campusId?: string; status?: any; search?: string; page?: number; limit?: number },
  ) {
    const auth = await this.authorizeSchoolAccess(userId, schoolId);

    // If caller is campus restricted, enforce their campus
    let targetCampusId = filter.campusId;
    if (auth.isCampusRestricted) {
      targetCampusId = auth.authorizedCampusId!;
    }

    const page = Math.max(1, filter.page || 1);
    const limit = Math.min(100, Math.max(1, filter.limit || 50));
    const skip = (page - 1) * limit;

    return this.studentsRepo.findStudents({
      tenantId: auth.tenantId,
      schoolId,
      campusId: targetCampusId,
      status: filter.status,
      search: filter.search,
      skip,
      take: limit,
    });
  }

  async getStudentById(userId: string, schoolId: string, studentId: string) {
    const auth = await this.authorizeSchoolAccess(userId, schoolId);
    const student = await this.studentsRepo.findStudentById(studentId, schoolId);
    if (!student) {
      throw new NotFoundException("Student record not found in this school");
    }

    if (auth.isCampusRestricted && student.currentCampusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Access to student from another campus is forbidden");
    }

    return student;
  }

  async createStudent(userId: string, schoolId: string, dto: CreateStudentDto) {
    const auth = await this.authorizeSchoolAccess(userId, schoolId);

    if (auth.isCampusRestricted) {
      if (dto.currentCampusId && dto.currentCampusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot register student into a different campus");
      }
      dto.currentCampusId = auth.authorizedCampusId!;
    }

    // Validate DOB < admissionDate
    if (dto.dateOfBirth && dto.admissionDate) {
      const dob = new Date(dto.dateOfBirth);
      const adm = new Date(dto.admissionDate);
      if (dob >= adm) {
        throw new BadRequestException("Date of birth must be prior to admission date");
      }
    }

    // Validate currentCampusId belongs to this school if provided
    if (dto.currentCampusId) {
      const campus = await db.campus.findFirst({
        where: { id: dto.currentCampusId, schoolId, tenantId: auth.tenantId },
      });
      if (!campus) {
        throw new BadRequestException("Specified campus does not belong to this school");
      }
    }

    // Concurrency-safe sequential student number generation
    const year = dto.admissionDate
      ? new Date(dto.admissionDate).getFullYear()
      : new Date().getFullYear();

    let studentNumber: string;
    if (dto.customStudentNumber && dto.customStudentNumber.trim()) {
      const customNum = dto.customStudentNumber.trim();
      const existing = await db.student.findUnique({
        where: { schoolId_studentNumber: { schoolId, studentNumber: customNum } },
      });
      if (existing) {
        throw new BadRequestException(`Student number "${customNum}" is already in use at this school`);
      }
      studentNumber = customNum;
    } else {
      studentNumber = await this.studentsRepo.generateStudentNumber(
        auth.tenantId,
        schoolId,
        auth.school.code,
        year,
      );
    }

    let student: any;
    try {
      student = await this.studentsRepo.createStudent(auth.tenantId, schoolId, studentNumber, dto);
    } catch (err: any) {
      if (err.code === "P2002" || err.message?.includes("Unique constraint")) {
        throw new BadRequestException(`Student number "${studentNumber}" already exists in this school`);
      }
      throw err;
    }

    // Optional initial enrollment if class and academic year are provided
    if (dto.enrollmentClassId && dto.enrollmentAcademicYearId) {
      try {
        await this.createEnrollment(userId, schoolId, student.id, {
          academicYearId: dto.enrollmentAcademicYearId,
          classId: dto.enrollmentClassId,
          classArmId: dto.enrollmentClassArmId,
          campusId: student.currentCampusId || auth.authorizedCampusId || (await db.campus.findFirst({ where: { schoolId } }))?.id || "",
          enrollmentDate: dto.admissionDate,
          notes: "Initial admission placement",
        });
      } catch (e) {
        console.warn("[createStudent] Initial optional enrollment skipped:", e);
      }
    }

    return student;
  }

  async updateStudent(userId: string, schoolId: string, studentId: string, dto: UpdateStudentDto) {
    const auth = await this.authorizeSchoolAccess(userId, schoolId);
    const existing = await this.studentsRepo.findStudentById(studentId, schoolId);
    if (!existing) {
      throw new NotFoundException("Student record not found in this school");
    }

    if (auth.isCampusRestricted && existing.currentCampusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Cannot modify student from another campus");
    }

    if (dto.dateOfBirth && dto.admissionDate) {
      if (new Date(dto.dateOfBirth) >= new Date(dto.admissionDate)) {
        throw new BadRequestException("Date of birth must be prior to admission date");
      }
    }

    if (dto.currentCampusId) {
      const campus = await db.campus.findFirst({
        where: { id: dto.currentCampusId, schoolId, tenantId: auth.tenantId },
      });
      if (!campus) {
        throw new BadRequestException("Specified campus does not belong to this school");
      }
    }

    return this.studentsRepo.updateStudent(studentId, schoolId, dto);
  }

  // GUARDIAN SERVICES
  async searchGuardians(userId: string, schoolId: string, search?: string, page = 1, limit = 50) {
    const auth = await this.authorizeSchoolAccess(userId, schoolId);
    const skip = (Math.max(1, page) - 1) * limit;
    return this.studentsRepo.findGuardians(auth.tenantId, schoolId, search, skip, limit);
  }

  async getGuardianById(userId: string, schoolId: string, guardianId: string) {
    const auth = await this.authorizeSchoolAccess(userId, schoolId);
    const guardian = await this.studentsRepo.findGuardianById(auth.tenantId, guardianId);
    if (!guardian) {
      throw new NotFoundException("Guardian not found in this tenant.");
    }
    return guardian;
  }

  async createGuardian(userId: string, schoolId: string, dto: CreateGuardianDto) {
    const auth = await this.authorizeSchoolAccess(userId, schoolId);

    // Duplicate detection warning
    const duplicate = await this.studentsRepo.findGuardianDuplicate(
      auth.tenantId,
      dto.firstName,
      dto.lastName,
      dto.phone,
      dto.email,
    );

    const guardian = await this.studentsRepo.createGuardian(auth.tenantId, dto);

    return {
      guardian,
      duplicateWarning: duplicate
        ? {
            message: "A guardian with matching name and contact details already exists in this tenant.",
            existingGuardianId: duplicate.id,
          }
        : null,
    };
  }

  async updateGuardian(userId: string, schoolId: string, guardianId: string, dto: UpdateGuardianDto) {
    const auth = await this.authorizeSchoolAccess(userId, schoolId);

    // Enforce role authorization: Only SCHOOL_ADMIN, TENANT_ADMIN, or SUPER_ADMIN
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
      },
    });

    if (!user) {
      throw new ForbiddenException("Authenticated user not found.");
    }

    const membership = user.tenantMemberships.find(
      (m) => m.tenantId === auth.tenantId && m.status === "ACTIVE",
    );
    const roles = extractRolesForSchool(membership?.roleAssignments, auth.school.id, auth.tenantId);
    const isSchoolAdmin = roles.includes("SCHOOL_ADMIN");
    const isTenantAdmin = roles.includes("TENANT_ADMIN");
    const isSuperAdmin = user.platformRole === PlatformRole.SUPER_ADMIN;

    if (!isSuperAdmin && !isTenantAdmin && !isSchoolAdmin) {
      throw new ForbiddenException(
        "Administrative privilege required: SCHOOL_ADMIN, TENANT_ADMIN, or SUPER_ADMIN required to edit guardian profiles.",
      );
    }

    const existingGuardian = await this.studentsRepo.findGuardianById(auth.tenantId, guardianId);
    if (!existingGuardian) {
      throw new NotFoundException("Guardian not found in this organization.");
    }

    // Validate email change if provided
    let normalizedEmail: string | undefined = undefined;
    if (dto.email !== undefined) {
      if (dto.email && dto.email.trim().length > 0) {
        normalizedEmail = dto.email.toLowerCase().trim();
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(normalizedEmail)) {
          throw new BadRequestException("Invalid email address format.");
        }

        // Check if another guardian in the tenant has this email
        const duplicateGuardian = await db.guardian.findFirst({
          where: {
            tenantId: auth.tenantId,
            email: normalizedEmail,
            id: { not: guardianId },
          },
        });
        if (duplicateGuardian) {
          throw new BadRequestException("A guardian with this email address already exists in this organization.");
        }

        // If guardian is linked to user account, check if another user has this email
        if (existingGuardian.userId) {
          const duplicateUser = await db.user.findFirst({
            where: {
              email: normalizedEmail,
              id: { not: existingGuardian.userId },
            },
          });
          if (duplicateUser) {
            throw new BadRequestException("A user account with this email address already exists.");
          }
        }
      } else {
        // Clearing email: allowed only if no active linked user
        if (existingGuardian.userId) {
          throw new BadRequestException("Cannot clear email address for a guardian with a linked portal account.");
        }
        normalizedEmail = null as any;
      }
    }

    // Construct update data for permitted fields ONLY
    const updateData: any = {};
    if (dto.firstName !== undefined) {
      if (!dto.firstName.trim()) throw new BadRequestException("First name cannot be empty.");
      updateData.firstName = dto.firstName.trim();
    }
    if (dto.lastName !== undefined) {
      if (!dto.lastName.trim()) throw new BadRequestException("Last name cannot be empty.");
      updateData.lastName = dto.lastName.trim();
    }
    if (normalizedEmail !== undefined) {
      updateData.email = normalizedEmail;
    }
    if (dto.phone !== undefined) {
      updateData.phone = dto.phone ? dto.phone.trim() : null;
    }
    if (dto.address !== undefined) {
      updateData.address = dto.address ? dto.address.trim() : null;
    }
    if (dto.occupation !== undefined) {
      updateData.occupation = dto.occupation ? dto.occupation.trim() : null;
    }

    // Atomic transaction: update Guardian, sync User if applicable, create security audit log
    const result = await db.$transaction(async (tx) => {
      const updated = await tx.guardian.update({
        where: { id: guardianId },
        data: updateData,
        include: {
          user: {
            select: {
              id: true,
              email: true,
              isActive: true,
              lastLoginAt: true,
            },
          },
          students: {
            include: {
              student: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  studentNumber: true,
                  schoolId: true,
                  status: true,
                  enrollments: {
                    where: { status: "ACTIVE" },
                    take: 1,
                    include: {
                      class: { select: { id: true, name: true } },
                      classArm: { select: { id: true, name: true } },
                      campus: { select: { id: true, name: true } },
                    },
                  },
                },
              },
            },
          },
        },
      });

      // Synchronize User names when guardian names are corrected/updated
      if (existingGuardian.userId && (updateData.firstName || updateData.lastName)) {
        const userUpdateData: any = {};
        if (updateData.firstName) userUpdateData.firstName = updateData.firstName;
        if (updateData.lastName) userUpdateData.lastName = updateData.lastName;
        await tx.user.update({
          where: { id: existingGuardian.userId },
          data: userUpdateData,
        });
      }

      // Note on Portal Login Identity Security:
      // In accordance with security standards, an active portal login account email (User.email)
      // is NOT automatically or immediately modified when an administrator edits contact details.
      // Modifying Guardian.email updates the contact and institutional records.
      // Full login identifier changes require an independent ownership verification workflow.
      const hasActiveUser = Boolean(existingGuardian.userId && existingGuardian.user?.isActive);

      await tx.securityAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          userId,
          action: AuditAction.PORTAL_IDENTITY_LINKED,
          resource: "guardian.profile.update",
          metadata: {
            guardianId,
            adminUserId: userId,
            schoolId,
            updatedFields: Object.keys(updateData),
            contactEmailChanged: normalizedEmail !== undefined && normalizedEmail !== existingGuardian.email,
            previousContactEmail: existingGuardian.email,
            newContactEmail: normalizedEmail,
            hasActivePortalUser: hasActiveUser,
            confirmedLoginEmail: existingGuardian.user?.email || null,
            loginIdentityPreserved: true,
          },
        },
      });

      return updated;
    });

    return result;
  }

  async linkGuardian(userId: string, schoolId: string, studentId: string, dto: LinkGuardianDto) {
    const auth = await this.authorizeSchoolAccess(userId, schoolId);
    const student = await this.studentsRepo.findStudentById(studentId, schoolId);
    if (!student) {
      throw new NotFoundException("Student record not found in this school");
    }

    if (auth.isCampusRestricted && student.currentCampusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Cannot link guardian to student from another campus");
    }

    const guardian = await db.guardian.findFirst({
      where: { id: dto.guardianId, tenantId: auth.tenantId },
    });
    if (!guardian) {
      throw new NotFoundException("Guardian not found in this tenant organization");
    }

    return this.studentsRepo.linkGuardian(auth.tenantId, studentId, dto.guardianId, {
      relationship: dto.relationship,
      isPrimary: dto.isPrimary,
      isEmergencyContact: dto.isEmergencyContact,
    });
  }

  async unlinkGuardian(userId: string, schoolId: string, studentId: string, guardianId: string) {
    const auth = await this.authorizeSchoolAccess(userId, schoolId);
    const student = await this.studentsRepo.findStudentById(studentId, schoolId);
    if (!student) {
      throw new NotFoundException("Student record not found in this school");
    }

    if (auth.isCampusRestricted && student.currentCampusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Cannot modify student from another campus");
    }

    const link = await db.studentGuardian.findUnique({
      where: {
        studentId_guardianId: {
          studentId,
          guardianId,
        },
      },
    });
    if (!link) {
      throw new NotFoundException("Guardian link not found for this student");
    }

    return this.studentsRepo.unlinkGuardian(studentId, guardianId);
  }

  async updateGuardianAuthority(
    userId: string,
    schoolId: string,
    studentId: string,
    guardianId: string,
    dto: UpdateGuardianAuthorityDto
  ) {
    const auth = await this.authorizeSchoolAccess(userId, schoolId);

    // Verify authorized administrator identity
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
      },
    });

    if (!user) {
      throw new ForbiddenException("Authenticated administrator identity not found.");
    }

    const isSuperAdmin = (user as any).platformRole === PlatformRole.SUPER_ADMIN;
    const membership = user.tenantMemberships.find((m) => m.tenantId === auth.tenantId);
    const roleCodes = extractRolesForSchool(membership?.roleAssignments, auth.school.id, auth.tenantId);
    const isTenantAdmin = roleCodes.includes("TENANT_ADMIN");
    const isSchoolAdmin = roleCodes.includes("SCHOOL_ADMIN");

    if (!isSuperAdmin && !isTenantAdmin && !isSchoolAdmin) {
      throw new ForbiddenException(
        "Only authorized school administrators may grant or revoke credential management authority."
      );
    }

    const student = await this.studentsRepo.findStudentById(studentId, schoolId);
    if (!student) {
      throw new NotFoundException("Student record not found in this school");
    }

    if (auth.isCampusRestricted && student.currentCampusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Cannot modify student from another campus");
    }

    // Require an existing valid StudentGuardian relationship strictly scoped to tenant, school, student, and guardian
    const link = await db.studentGuardian.findFirst({
      where: {
        tenantId: auth.tenantId,
        schoolId,
        studentId,
        guardianId,
      },
      include: {
        guardian: true,
      },
    });

    if (!link) {
      throw new NotFoundException("Valid Student-Guardian relationship not found in this school.");
    }

    const now = new Date();

    if (dto.grant) {
      if (!dto.authorityBasis) {
        throw new BadRequestException("An explicit authority basis is required to grant credential management authority.");
      }

      const updated = await db.studentGuardian.update({
        where: { id: link.id },
        data: {
          canManageCredentials: true,
          authorityBasis: dto.authorityBasis,
          grantingAdminUserId: userId,
          grantedAt: now,
          revokingAdminUserId: null,
          revokedAt: null,
          revocationReason: null,
        },
        include: {
          guardian: true,
          grantingAdmin: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
          revokingAdmin: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
      });

      return updated;
    } else {
      const updated = await db.studentGuardian.update({
        where: { id: link.id },
        data: {
          canManageCredentials: false,
          revokingAdminUserId: userId,
          revokedAt: now,
          revocationReason: dto.revocationReason?.trim() || "Revoked by school administrator",
        },
        include: {
          guardian: true,
          grantingAdmin: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
          revokingAdmin: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
      });

      return updated;
    }
  }

  // -------------------------------------------------------------
  // ENROLLMENTS & PLACEMENTS (Step 5B)
  // -------------------------------------------------------------

  async getStudentEnrollments(userId: string, schoolId: string, studentId: string) {
    const auth = await this.authorizeSchoolAccess(userId, schoolId);
    const student = await this.studentsRepo.findStudentById(studentId, schoolId);
    if (!student) {
      throw new NotFoundException("Student record not found in this school");
    }

    if (auth.isCampusRestricted && student.currentCampusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Cannot view enrollments for student from another campus");
    }

    return this.studentsRepo.findStudentEnrollments(studentId, schoolId);
  }

  async createEnrollment(userId: string, schoolId: string, studentId: string, dto: CreateEnrollmentDto) {
    const auth = await this.authorizeSchoolAccess(userId, schoolId);
    const student = await this.studentsRepo.findStudentById(studentId, schoolId);
    if (!student) {
      throw new NotFoundException("Student record not found in this school");
    }

    if (auth.isCampusRestricted) {
      if (student.currentCampusId && student.currentCampusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot enroll student stationed at another campus");
      }
      if (dto.campusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot enroll student into unauthorized campus");
      }
    }

    // 1. Validate Academic Year
    const year = await db.academicYear.findFirst({
      where: { id: dto.academicYearId, schoolId, tenantId: auth.tenantId },
    });
    if (!year) {
      throw new BadRequestException("Specified academic session does not belong to this school");
    }

    // 2. Validate Class
    const cls = await db.class.findFirst({
      where: { id: dto.classId, schoolId, tenantId: auth.tenantId },
    });
    if (!cls) {
      throw new BadRequestException("Specified class grade does not belong to this school");
    }
    if (cls.status !== AcademicStatus.ACTIVE) {
      throw new BadRequestException(`Class '${cls.name}' is ${cls.status} and cannot accept new enrollments.`);
    }

    // 3. Validate Campus
    const campus = await db.campus.findFirst({
      where: { id: dto.campusId, schoolId, tenantId: auth.tenantId },
    });
    if (!campus) {
      throw new BadRequestException("Specified campus does not belong to this school");
    }

    // 4. Validate Class Arm if specified
    if (dto.classArmId) {
      const arm = await db.classArm.findFirst({
        where: { id: dto.classArmId, classId: dto.classId, schoolId, tenantId: auth.tenantId },
      });
      if (!arm) {
        throw new BadRequestException("Specified class arm does not belong to this class or school");
      }
      if (arm.status !== AcademicStatus.ACTIVE) {
        throw new BadRequestException(`Class arm '${arm.name}' is ${arm.status} and cannot accept new enrollments.`);
      }
      if (arm.campusId && arm.campusId !== dto.campusId) {
        throw new BadRequestException("Specified class arm is assigned to a different campus");
      }
    }

    // 5. Enforce single ACTIVE enrollment per student per academic session
    const existingActive = await this.studentsRepo.findActiveEnrollment(studentId, dto.academicYearId);
    if (existingActive) {
      throw new BadRequestException(
        "Student already has an active enrollment in this academic session. Use transfer to change classes or campuses."
      );
    }

    await this.validatePathwayForEnrollment(
      auth.tenantId,
      schoolId,
      dto.academicYearId,
      dto.classId,
      dto.subjectGroupId ?? null
    );

    const created = await this.studentsRepo.createEnrollment(auth.tenantId, schoolId, studentId, dto);
    if (dto.subjectGroupId) {
      await db.$transaction(async (tx: any) => {
        await tx.studentEnrollment.update({
          where: { id: created.id },
          data: { subjectGroupId: dto.subjectGroupId },
        });
        await tx.studentPathwayHistory.create({
          data: {
            tenantId: auth.tenantId,
            schoolId,
            studentId,
            enrollmentId: created.id,
            subjectGroupId: dto.subjectGroupId,
            previousSubjectGroupId: null,
            reason: "Initial enrollment pathway assignment",
            assignedByUserId: userId,
          },
        });
      });
    }
    return created;
  }

  private async validatePathwayForEnrollment(
    tenantId: string,
    schoolId: string,
    academicYearId: string,
    classId: string,
    subjectGroupId: string | null
  ) {
    const config = await (db as any).classPathwayConfig.findUnique({
      where: {
        tenantId_schoolId_academicYearId_classId: {
          tenantId,
          schoolId,
          academicYearId,
          classId,
        },
      },
      select: { requiresPathway: true },
    });
    if (config?.requiresPathway && !subjectGroupId) {
      throw new BadRequestException("Academic pathway is required for this class and academic session.");
    }
    if (subjectGroupId) {
      const group = await db.subjectGroup.findFirst({
        where: { id: subjectGroupId, tenantId, schoolId },
        select: { id: true, status: true },
      });
      if (!group) {
        throw new BadRequestException("Specified academic pathway does not belong to this school.");
      }
      if (group.status !== "ACTIVE") {
        throw new BadRequestException("Specified academic pathway is not active.");
      }
    }
  }

  async transferEnrollment(userId: string, schoolId: string, studentId: string, dto: TransferEnrollmentDto) {
    const auth = await this.authorizeSchoolAccess(userId, schoolId);
    const student = await this.studentsRepo.findStudentById(studentId, schoolId);
    if (!student) {
      throw new NotFoundException("Student record not found in this school");
    }

    // Check active enrollment
    const active = await this.studentsRepo.findCurrentActiveEnrollmentForStudent(studentId, schoolId);
    if (!active) {
      throw new BadRequestException("Student has no active enrollment to transfer from");
    }

    if (auth.isCampusRestricted) {
      if (active.campusId !== auth.authorizedCampusId || dto.destinationCampusId !== auth.authorizedCampusId) {
        throw new ForbiddenException("Cannot transfer student outside your authorized campus");
      }
    }

    // Validate destination academic year session if specified (or default to current active session)
    const targetYearId = dto.destinationAcademicYearId || active.academicYearId;
    const destYear = await db.academicYear.findFirst({
      where: { id: targetYearId, schoolId, tenantId: auth.tenantId },
    });
    if (!destYear) {
      throw new BadRequestException("Destination academic session does not belong to this school");
    }

    // If transferring to a different academic year, ensure no active enrollment exists there already
    if (targetYearId !== active.academicYearId) {
      const existingInTargetYear = await db.studentEnrollment.findFirst({
        where: { studentId, academicYearId: targetYearId, status: EnrollmentStatus.ACTIVE },
      });
      if (existingInTargetYear) {
        throw new BadRequestException("Student already has an active enrollment in the destination academic session");
      }
    }

    // Validate destination class
    const destClass = await db.class.findFirst({
      where: { id: dto.destinationClassId, schoolId, tenantId: auth.tenantId },
    });
    if (!destClass) {
      throw new BadRequestException("Destination class does not belong to this school");
    }
    if (destClass.status !== AcademicStatus.ACTIVE) {
      throw new BadRequestException(`Destination class '${destClass.name}' is ${destClass.status} and cannot accept transfers.`);
    }

    // Validate destination campus
    const destCampus = await db.campus.findFirst({
      where: { id: dto.destinationCampusId, schoolId, tenantId: auth.tenantId },
    });
    if (!destCampus) {
      throw new BadRequestException("Destination campus does not belong to this school");
    }

    // Validate destination class arm if specified
    if (dto.destinationClassArmId) {
      const destArm = await db.classArm.findFirst({
        where: { id: dto.destinationClassArmId, classId: dto.destinationClassId, schoolId, tenantId: auth.tenantId },
      });
      if (!destArm) {
        throw new BadRequestException("Destination class arm does not belong to the selected class");
      }
      if (destArm.status !== AcademicStatus.ACTIVE) {
        throw new BadRequestException(`Destination class arm '${destArm.name}' is ${destArm.status} and cannot accept transfers.`);
      }
      if (destArm.campusId && destArm.campusId !== dto.destinationCampusId) {
        throw new BadRequestException("Destination class arm is assigned to a different campus");
      }
    }

    // Reject no-op transfer
    if (
      targetYearId === active.academicYearId &&
      active.classId === dto.destinationClassId &&
      (active.classArmId || null) === (dto.destinationClassArmId || null) &&
      active.campusId === dto.destinationCampusId
    ) {
      throw new BadRequestException("Cannot transfer student to identical class, arm, and campus");
    }

    await this.validatePathwayForEnrollment(
      auth.tenantId,
      schoolId,
      targetYearId,
      dto.destinationClassId,
      dto.subjectGroupId ?? null
    );

    const transferred = await this.studentsRepo.transferEnrollment(auth.tenantId, schoolId, studentId, active.id, {
      academicYearId: targetYearId,
      destinationClassId: dto.destinationClassId,
      destinationClassArmId: dto.destinationClassArmId,
      destinationCampusId: dto.destinationCampusId,
      transferDate: dto.transferDate,
      reason: dto.reason,
    });

    const newEnrollmentId = (transferred as any)?.newEnrollment?.id ?? (transferred as any)?.id;
    if (dto.subjectGroupId && newEnrollmentId) {
      await db.$transaction(async (tx: any) => {
        await tx.studentEnrollment.update({
          where: { id: newEnrollmentId },
          data: { subjectGroupId: dto.subjectGroupId },
        });
        await tx.studentPathwayHistory.create({
          data: {
            tenantId: auth.tenantId,
            schoolId,
            studentId,
            enrollmentId: newEnrollmentId,
            subjectGroupId: dto.subjectGroupId,
            previousSubjectGroupId: (active as any).subjectGroupId ?? null,
            reason: dto.reason?.trim() || "Class transfer pathway assignment",
            assignedByUserId: userId,
          },
        });
      });
    }

    return transferred;
  }

  async withdrawEnrollment(userId: string, schoolId: string, studentId: string, dto: WithdrawEnrollmentDto) {
    const auth = await this.authorizeSchoolAccess(userId, schoolId);
    const student = await this.studentsRepo.findStudentById(studentId, schoolId);
    if (!student) {
      throw new NotFoundException("Student record not found in this school");
    }

    const active = await this.studentsRepo.findCurrentActiveEnrollmentForStudent(studentId, schoolId);
    if (!active) {
      throw new BadRequestException("Student has no active enrollment to withdraw");
    }

    if (auth.isCampusRestricted && active.campusId !== auth.authorizedCampusId) {
      throw new ForbiddenException("Cannot withdraw student from another campus");
    }

    if (!dto.reason || !dto.reason.trim()) {
      throw new BadRequestException("Withdrawal reason is required");
    }

    return this.studentsRepo.withdrawEnrollment(studentId, active.id, dto);
  }
}
