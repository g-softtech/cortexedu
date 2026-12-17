import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from "@nestjs/common";
import {
  db,
  Prisma,
  WorkflowStatus,
  ResultStatus,
  PlatformRole,
  EnrollmentStatus,
  ReportCardCommentStatus,
} from "@schoolos/database";
import {
  RejectGradebookDto,
  ReopenGradebookDto,
  QuerySubmissionsDto,
} from "../dto/workflow-action.dto";
import { AttendanceAnalyticsService } from "../../attendance/services/attendance-analytics.service.js";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";

@Injectable()
export class GradebookWorkflowService {
  constructor(
    @Optional() private readonly attendanceAnalytics?: AttendanceAnalyticsService,
  ) {}

  /**
   * Authorize administrative access.
   * SUPER_ADMIN, TENANT_ADMIN, and SCHOOL_ADMIN hold administrative authority.
   */
  async authorizeAdmin(userId: string, schoolId: string) {
    const user = await db.user.findUnique({
      where: { id: userId },
      include: {
        tenantMemberships: {
          where: { status: "ACTIVE" },
          include: {
            roleAssignments: {
              include: { role: true },
            },
          },
        },
        schoolAccess: {
          where: { status: "ACTIVE" },
        },
      },
    });

    if (!user || user.isSuspended || !user.isActive) {
      throw new ForbiddenException("Authenticated identity not found or suspended.");
    }

    const school = await db.school.findUnique({ where: { id: schoolId } });
    if (!school) {
      throw new NotFoundException("School not found.");
    }

    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      return { tenantId: school.tenantId, schoolId, userId, role: "SUPER_ADMIN" };
    }

    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to this organization.");
    }

    const roleCodes = extractRolesForSchool(membership.roleAssignments, schoolId, school.tenantId);
    if (roleCodes.includes("TENANT_ADMIN")) {
      return { tenantId: school.tenantId, schoolId, userId, role: "ADMIN" };
    }

    if (roleCodes.includes("SCHOOL_ADMIN")) {
      const hasAccess = user.schoolAccess.some((a) => a.schoolId === schoolId);
      if (!hasAccess) {
        throw new ForbiddenException("User lacks active school access for this school.");
      }
      return { tenantId: school.tenantId, schoolId, userId, role: "ADMIN" };
    }

    throw new ForbiddenException({
      code: "ADMINISTRATIVE_AUTHORITY_REQUIRED",
      message: "Only administrators can perform Gradebook workflow review and publication actions.",
    });
  }

  /**
   * Acquire a row-level mutex on the parent Class record to serialize workflow mutations.
   */
  private async lockParentClass(tx: Prisma.TransactionClient, classId: string) {
    await tx.$executeRawUnsafe(`SELECT id FROM classes WHERE id = $1 FOR UPDATE`, classId);
  }

  /**
   * List Gradebook Submissions awaiting review or filtered by academic context.
   */
  async getSubmissions(userId: string, query: QuerySubmissionsDto) {
    const auth = await this.authorizeAdmin(userId, query.schoolId);

    if (query.academicYearId) {
      const year = await db.academicYear.findFirst({
        where: { id: query.academicYearId, tenantId: auth.tenantId, schoolId: auth.schoolId },
      });
      if (!year) {
        throw new BadRequestException("Academic year not found in this school.");
      }
    }

    if (query.termId) {
      const term = await db.academicTerm.findFirst({
        where: {
          id: query.termId,
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
        },
      });
      if (!term) {
        throw new BadRequestException("Academic term not found or does not belong to specified year.");
      }
    }

    if (query.classId) {
      const cls = await db.class.findFirst({
        where: { id: query.classId, tenantId: auth.tenantId, schoolId: auth.schoolId },
      });
      if (!cls) {
        throw new BadRequestException("Class grade level not found in this school.");
      }
    }

    const submissions = await db.gradebookSubmission.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        ...(query.academicYearId ? { academicYearId: query.academicYearId } : {}),
        ...(query.termId ? { termId: query.termId } : {}),
        ...(query.classId ? { classId: query.classId } : {}),
        ...(query.classArmId !== undefined ? { classArmId: query.classArmId || null } : {}),
        ...(query.subjectId ? { subjectId: query.subjectId } : {}),
        ...(query.status ? { status: query.status } : {}),
      },
      include: {
        class: true,
        arm: true,
        subject: true,
        academicYear: true,
        term: true,
      },
      orderBy: [{ updatedAt: "desc" }],
    });

    // Enrich with student & completion statistics
    const enriched = await Promise.all(
      submissions.map(async (sub) => {
        const enrollments = await db.studentEnrollment.findMany({
          where: {
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            academicYearId: sub.academicYearId,
            classId: sub.classId,
            ...(sub.classArmId ? { classArmId: sub.classArmId } : {}),
            status: EnrollmentStatus.ACTIVE,
          },
          select: { id: true },
        });

        const enrollmentIds = enrollments.map((e) => e.id);
        const totalStudents = enrollmentIds.length;

        let completedResults = 0;
        let incompleteResults = 0;

        if (totalStudents > 0) {
          const results = await db.subjectResult.findMany({
            where: {
              tenantId: auth.tenantId,
              schoolId: auth.schoolId,
              academicYearId: sub.academicYearId,
              termId: sub.termId,
              subjectId: sub.subjectId,
              enrollmentId: { in: enrollmentIds },
            },
            select: { isIncomplete: true, totalScore: true },
          });

          for (const r of results) {
            if (r.isIncomplete || r.totalScore === null) {
              incompleteResults++;
            } else {
              completedResults++;
            }
          }
          // Any missing results count as incomplete
          incompleteResults += totalStudents - results.length;
        }

        return {
          ...sub,
          totalStudents,
          completedResults,
          incompleteResults,
        };
      })
    );

    return enriched;
  }

  /**
   * Retrieve full details of a single Gradebook Submission.
   */
  async getSubmissionById(userId: string, schoolId: string, submissionId: string) {
    const auth = await this.authorizeAdmin(userId, schoolId);

    const submission = await db.gradebookSubmission.findUnique({
      where: {
        tenantId_schoolId_id: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          id: submissionId,
        },
      },
      include: {
        class: true,
        arm: true,
        subject: true,
        academicYear: true,
        term: true,
        auditLogs: {
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!submission) {
      throw new NotFoundException({
        code: "SUBMISSION_NOT_FOUND",
        message: "Gradebook submission not found.",
      });
    }

    // Fetch components
    const components = await db.assessmentComponent.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: submission.academicYearId,
        termId: submission.termId,
        classId: submission.classId,
        subjectId: submission.subjectId,
        OR: [
          { classArmId: null },
          { classArmId: submission.classArmId || undefined },
        ],
      },
      orderBy: { sequenceOrder: "asc" },
    });

    // Fetch enrolled students and their results
    const enrollments = await db.studentEnrollment.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: submission.academicYearId,
        classId: submission.classId,
        ...(submission.classArmId ? { classArmId: submission.classArmId } : {}),
        status: EnrollmentStatus.ACTIVE,
      },
      include: {
        student: true,
        classArm: true,
      },
      orderBy: [
        { student: { lastName: "asc" } },
        { student: { firstName: "asc" } },
      ],
    });

    const enrollmentIds = enrollments.map((e) => e.id);
    const results = await db.subjectResult.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: submission.academicYearId,
        termId: submission.termId,
        subjectId: submission.subjectId,
        enrollmentId: { in: enrollmentIds },
      },
      include: {
        scores: true,
      },
    });

    const resultMap = new Map(results.map((r) => [r.enrollmentId, r]));

    const studentRows = enrollments.map((enr) => {
      const res = resultMap.get(enr.id);
      return {
        studentId: enr.student.id,
        studentNumber: enr.student.studentNumber,
        firstName: enr.student.firstName,
        lastName: enr.student.lastName,
        armName: enr.classArm?.name || null,
        totalScore: res?.totalScore !== null && res?.totalScore !== undefined ? Number(res.totalScore) : null,
        letterGrade: res?.letterGrade || null,
        remark: res?.remark || null,
        classRank: res?.classRank || null,
        armRank: res?.armRank || null,
        isIncomplete: res ? res.isIncomplete : true,
        scores: (res?.scores || []).map((sc) => ({
          assessmentComponentId: sc.assessmentComponentId,
          score: sc.score !== null ? Number(sc.score) : null,
          isAbsent: sc.isAbsent,
          isExempt: sc.isExempt,
        })),
      };
    });

    return {
      submission,
      components: components.map((c) => ({
        id: c.id,
        title: c.title,
        maxScore: Number(c.maxScore),
        weight: Number(c.weight),
        sequenceOrder: c.sequenceOrder,
        classArmId: c.classArmId,
      })),
      students: studentRows,
      studentRows,
    };
  }

  /**
   * Transition: SUBMITTED -> APPROVED
   */
  async approveSubmission(userId: string, schoolId: string, submissionId: string) {
    const auth = await this.authorizeAdmin(userId, schoolId);

    return db.$transaction(async (tx) => {
      const submission = await tx.gradebookSubmission.findUnique({
        where: {
          tenantId_schoolId_id: {
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            id: submissionId,
          },
        },
      });

      if (!submission) {
        throw new NotFoundException({
          code: "SUBMISSION_NOT_FOUND",
          message: "Gradebook submission not found.",
        });
      }

      await this.lockParentClass(tx, submission.classId);

      if (submission.status !== WorkflowStatus.SUBMITTED) {
        throw new ConflictException({
          code: "INVALID_WORKFLOW_STATE",
          message: `Cannot approve gradebook in '${submission.status}' status. Submission must be in 'SUBMITTED' status.`,
        });
      }

      const updated = await tx.gradebookSubmission.update({
        where: { id: submission.id },
        data: {
          status: WorkflowStatus.APPROVED,
          approvedBy: userId,
          approvedAt: new Date(),
          version: { increment: 1 },
        },
      });

      await tx.workflowAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          gradebookSubmissionId: submission.id,
          actorUserId: userId,
          actorRole: auth.role,
          fromStatus: WorkflowStatus.SUBMITTED,
          toStatus: WorkflowStatus.APPROVED,
          reason: "Administrative approval",
        },
      });

      return {
        success: true,
        submissionId: updated.id,
        status: updated.status,
        approvedAt: updated.approvedAt,
      };
    });
  }

  /**
   * Transition: SUBMITTED -> REJECTED (Reason mandatory)
   */
  async rejectSubmission(
    userId: string,
    schoolId: string,
    submissionId: string,
    dto: RejectGradebookDto
  ) {
    const auth = await this.authorizeAdmin(userId, schoolId);

    if (!dto.rejectionReason || dto.rejectionReason.trim().length === 0) {
      throw new BadRequestException({
        code: "REJECTION_REASON_REQUIRED",
        message: "A non-empty rejection reason must be provided when rejecting a gradebook.",
      });
    }

    return db.$transaction(async (tx) => {
      const submission = await tx.gradebookSubmission.findUnique({
        where: {
          tenantId_schoolId_id: {
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            id: submissionId,
          },
        },
      });

      if (!submission) {
        throw new NotFoundException({
          code: "SUBMISSION_NOT_FOUND",
          message: "Gradebook submission not found.",
        });
      }

      await this.lockParentClass(tx, submission.classId);

      if (submission.status !== WorkflowStatus.SUBMITTED) {
        throw new ConflictException({
          code: "INVALID_WORKFLOW_STATE",
          message: `Cannot reject gradebook in '${submission.status}' status. Submission must be in 'SUBMITTED' status.`,
        });
      }

      const updated = await tx.gradebookSubmission.update({
        where: { id: submission.id },
        data: {
          status: WorkflowStatus.REJECTED,
          rejectedBy: userId,
          rejectedAt: new Date(),
          rejectionReason: dto.rejectionReason.trim(),
          version: { increment: 1 },
        },
      });

      await tx.workflowAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          gradebookSubmissionId: submission.id,
          actorUserId: userId,
          actorRole: auth.role,
          fromStatus: WorkflowStatus.SUBMITTED,
          toStatus: WorkflowStatus.REJECTED,
          reason: dto.rejectionReason.trim(),
        },
      });

      return {
        success: true,
        submissionId: updated.id,
        status: updated.status,
        rejectedAt: updated.rejectedAt,
        rejectionReason: updated.rejectionReason,
      };
    });
  }

  /**
   * Transition: APPROVED -> PUBLISHED
   * Computes student ranks, seals SubjectResults with ResultStatus.PUBLISHED, and locks historical records.
   */
  async publishSubmission(userId: string, schoolId: string, submissionId: string) {
    const auth = await this.authorizeAdmin(userId, schoolId);

    return db.$transaction(async (tx) => {
      const submission = await tx.gradebookSubmission.findUnique({
        where: {
          tenantId_schoolId_id: {
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            id: submissionId,
          },
        },
      });

      if (!submission) {
        throw new NotFoundException({
          code: "SUBMISSION_NOT_FOUND",
          message: "Gradebook submission not found.",
        });
      }

      await this.lockParentClass(tx, submission.classId);

      if (submission.status !== WorkflowStatus.APPROVED) {
        throw new ConflictException({
          code: "INVALID_WORKFLOW_STATE",
          message: `Cannot publish gradebook in '${submission.status}' status. Submission must be in 'APPROVED' status.`,
        });
      }

      // 1. Fetch all enrollments in scope
      const enrollments = await tx.studentEnrollment.findMany({
        where: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          academicYearId: submission.academicYearId,
          classId: submission.classId,
          ...(submission.classArmId ? { classArmId: submission.classArmId } : {}),
          status: EnrollmentStatus.ACTIVE,
        },
      });

      const enrollmentIds = enrollments.map((e) => e.id);
      const enrArmMap = new Map(enrollments.map((e) => [e.id, e.classArmId]));

      // 2. Fetch all SubjectResults
      const subjectResults = await tx.subjectResult.findMany({
        where: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          academicYearId: submission.academicYearId,
          termId: submission.termId,
          subjectId: submission.subjectId,
          enrollmentId: { in: enrollmentIds },
        },
      });

      // 3. Compute Class and Arm Rankings
      // Standard competition ranking (1224) for eligible completed results
      const eligibleForRank = subjectResults.filter(
        (r) => !r.isIncomplete && r.totalScore !== null
      );

      // Class-wide ranking
      eligibleForRank.sort((a, b) => Number(b.totalScore!) - Number(a.totalScore!));
      const classRankMap = new Map<string, number>();
      let currentRank = 1;
      for (let i = 0; i < eligibleForRank.length; i++) {
        if (i > 0 && Number(eligibleForRank[i].totalScore!) < Number(eligibleForRank[i - 1].totalScore!)) {
          currentRank = i + 1;
        }
        classRankMap.set(eligibleForRank[i].id, currentRank);
      }

      // Arm-specific ranking
      const armRankMap = new Map<string, number>();
      const resultsByArm = new Map<string, typeof eligibleForRank>();
      for (const r of eligibleForRank) {
        const armId = enrArmMap.get(r.enrollmentId) || "no-arm";
        if (!resultsByArm.has(armId)) resultsByArm.set(armId, []);
        resultsByArm.get(armId)!.push(r);
      }

      for (const [_, armResults] of resultsByArm.entries()) {
        armResults.sort((a, b) => Number(b.totalScore!) - Number(a.totalScore!));
        let armCurRank = 1;
        for (let i = 0; i < armResults.length; i++) {
          if (i > 0 && Number(armResults[i].totalScore!) < Number(armResults[i - 1].totalScore!)) {
            armCurRank = i + 1;
          }
          armRankMap.set(armResults[i].id, armCurRank);
        }
      }

      // 4. Update SubjectResult records to PUBLISHED with ranks and publishedAt
      const now = new Date();
      for (const sr of subjectResults) {
        const cRank = classRankMap.get(sr.id) || null;
        const aRank = armRankMap.get(sr.id) || null;

        await tx.subjectResult.update({
          where: { id: sr.id },
          data: {
            status: ResultStatus.PUBLISHED,
            publishedAt: now,
            classRank: cRank,
            armRank: aRank,
            version: { increment: 1 },
          },
        });
      }

      // 5. Update GradebookSubmission to PUBLISHED
      const updated = await tx.gradebookSubmission.update({
        where: { id: submission.id },
        data: {
          status: WorkflowStatus.PUBLISHED,
          version: { increment: 1 },
        },
      });

      // 6. Record WorkflowAuditLog
      await tx.workflowAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          gradebookSubmissionId: submission.id,
          actorUserId: userId,
          actorRole: auth.role,
          fromStatus: WorkflowStatus.APPROVED,
          toStatus: WorkflowStatus.PUBLISHED,
          reason: "Administrative publication",
        },
      });

      // 7. Authoritatively seal attendance snapshots for all students in scope at publication time
      if (this.attendanceAnalytics) {
        await this.attendanceAnalytics.sealAttendanceSnapshotsTransactional(tx, {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          academicYearId: submission.academicYearId,
          termId: submission.termId,
          classId: submission.classId,
          classArmId: submission.classArmId,
          enrollments,
          publishedAt: now,
          publishedByUserId: userId,
        });
      }

      return {
        success: true,
        submissionId: updated.id,
        status: updated.status,
        publishedCount: subjectResults.length,
      };
    });
  }

  /**
   * Transition: PUBLISHED -> DRAFT (Reason mandatory)
   * Controlled administrative reopening reverting SubjectResults to DRAFT.
   */
  async reopenSubmission(
    userId: string,
    schoolId: string,
    submissionId: string,
    dto: ReopenGradebookDto
  ) {
    const auth = await this.authorizeAdmin(userId, schoolId);

    if (!dto.reopenReason || dto.reopenReason.trim().length < 5) {
      throw new BadRequestException({
        code: "REOPEN_REASON_REQUIRED",
        message: "A detailed reopen reason (at least 5 characters) must be provided when reopening a gradebook.",
      });
    }

    return db.$transaction(async (tx) => {
      const submission = await tx.gradebookSubmission.findUnique({
        where: {
          tenantId_schoolId_id: {
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            id: submissionId,
          },
        },
      });

      if (!submission) {
        throw new NotFoundException({
          code: "SUBMISSION_NOT_FOUND",
          message: "Gradebook submission not found.",
        });
      }

      await this.lockParentClass(tx, submission.classId);

      if (submission.status !== WorkflowStatus.PUBLISHED && submission.status !== WorkflowStatus.APPROVED) {
        throw new ConflictException({
          code: "INVALID_WORKFLOW_STATE",
          message: `Cannot reopen gradebook in '${submission.status}' status. Submission must be in 'APPROVED' or 'PUBLISHED' status.`,
        });
      }

      // 1. Fetch all enrollments in scope
      const enrollments = await tx.studentEnrollment.findMany({
        where: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          academicYearId: submission.academicYearId,
          classId: submission.classId,
          ...(submission.classArmId ? { classArmId: submission.classArmId } : {}),
          status: EnrollmentStatus.ACTIVE,
        },
      });

      const enrollmentIds = enrollments.map((e) => e.id);

      // 2. Revert SubjectResults to DRAFT
      await tx.subjectResult.updateMany({
        where: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          academicYearId: submission.academicYearId,
          termId: submission.termId,
          subjectId: submission.subjectId,
          enrollmentId: { in: enrollmentIds },
        },
        data: {
          status: ResultStatus.DRAFT,
        },
      });

      // 3. Update GradebookSubmission to DRAFT
      const updated = await tx.gradebookSubmission.update({
        where: { id: submission.id },
        data: {
          status: WorkflowStatus.DRAFT,
          reopenedBy: userId,
          reopenedAt: new Date(),
          reopenReason: dto.reopenReason.trim(),
          version: { increment: 1 },
        },
      });

      // 4. Record WorkflowAuditLog
      await tx.workflowAuditLog.create({
        data: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          gradebookSubmissionId: submission.id,
          actorUserId: userId,
          actorRole: auth.role,
          fromStatus: submission.status,
          toStatus: WorkflowStatus.DRAFT,
          reason: dto.reopenReason.trim(),
        },
      });

      // 5. Invalidate student report card comments for this cohort since results are reverted to DRAFT
      const unsealedEnrollments = await tx.studentEnrollment.findMany({
        where: { id: { in: enrollmentIds } },
        select: { studentId: true },
      });
      const unsealedStudentIds = unsealedEnrollments.map((e) => e.studentId);

      if (unsealedStudentIds.length > 0) {
        await tx.studentReportCardComment.updateMany({
          where: {
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            academicYearId: submission.academicYearId,
            termId: submission.termId,
            studentId: { in: unsealedStudentIds },
          },
          data: {
            isStale: true,
            status: ReportCardCommentStatus.NEEDS_REVISION,
            staleReason: `Gradebook unsealed and reverted to DRAFT: ${dto.reopenReason.trim()}`,
          },
        });
      }

      return {
        success: true,
        submissionId: updated.id,
        status: updated.status,
        reopenedAt: updated.reopenedAt,
        reopenReason: updated.reopenReason,
      };
    });
  }

  /**
   * Student/Guardian result visibility: Only PUBLISHED results are exposed.
   */
  async getStudentPublishedResults(params: {
    tenantId: string;
    schoolId: string;
    studentId: string;
    academicYearId?: string;
    termId?: string;
  }) {
    const { tenantId, schoolId, studentId, academicYearId, termId } = params;

    const enrollments = await db.studentEnrollment.findMany({
      where: {
        tenantId,
        schoolId,
        studentId,
        ...(academicYearId ? { academicYearId } : {}),
      },
    });

    if (enrollments.length === 0) {
      return [];
    }

    const enrollmentIds = enrollments.map((e) => e.id);

    // Strictly enforce status: PUBLISHED
    const publishedResults = await db.subjectResult.findMany({
      where: {
        tenantId,
        schoolId,
        enrollmentId: { in: enrollmentIds },
        status: ResultStatus.PUBLISHED,
        ...(termId ? { termId } : {}),
      },
      include: {
        subject: true,
        academicYear: true,
        term: true,
        scores: {
          include: {
            assessmentComponent: true,
          },
        },
      },
      orderBy: [{ subject: { name: "asc" } }],
    });

    return publishedResults.map((r) => ({
      id: r.id,
      subjectName: r.subject.name,
      academicYearName: r.academicYear.name,
      termName: r.term.name,
      totalScore: r.totalScore !== null ? Number(r.totalScore) : null,
      letterGrade: r.letterGrade,
      remark: r.remark,
      classRank: r.classRank,
      armRank: r.armRank,
      publishedAt: r.publishedAt,
      components: r.scores.map((s) => ({
        title: s.assessmentComponent.title,
        maxScore: Number(s.assessmentComponent.maxScore),
        weight: Number(s.assessmentComponent.weight),
        score: s.score !== null ? Number(s.score) : null,
        isAbsent: s.isAbsent,
        isExempt: s.isExempt,
      })),
    }));
  }
}
