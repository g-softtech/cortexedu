import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  Optional,
} from "@nestjs/common";
import {
  db,
  PlatformRole,
  EnrollmentStatus,
  ResultStatus,
  WorkflowStatus,
  ReportCardCommentStatus,
  Prisma,
} from "@schoolos/database";
import { SchoolBrandingService, ResolvedSchoolBranding } from "../../gradebook-config/services/school-branding.service.js";
import { AttendanceAnalyticsService } from "../../attendance/services/attendance-analytics.service.js";
import { GetStudentReportCardDto, GetCohortReportCardsDto, RepublishReportCardDto } from "../dto/report-card.dto.js";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";

export interface ReportCardAssessmentItem {
  componentId: string;
  componentTitle: string;
  category: string | null;
  categoryDisplayName: string;
  deliveryMethod: "MANUAL" | "CBT";
  score: number | null;
  maxScore: number;
  weight: number;
  isAbsent: boolean;
  isExempt: boolean;
  provenance: string;
}

export interface ReportCardSubjectRow {
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  teacherName: string | null;
  components: ReportCardAssessmentItem[];
  totalScore: number | null;
  letterGrade: string | null;
  remark: string | null;
  armRank: number | null;
  classRank: number | null;
  isIncomplete: boolean;
  status: ResultStatus;
}

export interface StudentReportCardCommentSummary {
  id: string;
  commentText: string;
  academicSummary: string | null;
  strengthsNarrative: string | null;
  areasForGrowth: string | null;
  recommendation: string | null;
  status: ReportCardCommentStatus;
  isEdited: boolean;
  isStale: boolean;
  staleReason: string | null;
  authorTeacherName: string | null;
  approverAdminName: string | null;
  approvedAt: string | null;
}

export interface StudentReportCard {
  reportCardId: string;
  branding: ResolvedSchoolBranding;
  student: {
    id: string;
    studentNumber: string;
    firstName: string;
    lastName: string;
    middleName: string | null;
    fullName: string;
    dateOfBirth: string | null;
    gender: string;
    photoUrl: string | null;
  };
  academicContext: {
    academicYearId: string;
    academicYearName: string;
    termId: string;
    termName: string;
    classId: string;
    className: string;
    classArmId: string | null;
    classArmName: string | null;
    campusId: string;
    campusName: string;
  };
  gradingScale: {
    scaleName: string | null;
    boundaries: Array<{
      minScore: number;
      maxScore: number;
      letterGrade: string;
      gradePoint: number;
      remark: string;
    }>;
  };
  subjects: ReportCardSubjectRow[];
  aggregate: {
    totalSubjectsOffered: number;
    totalSubjectsEvaluated: number;
    totalMarksObtained: number;
    totalMarksObtainable: number;
    termAverage: number | null;
    overallGrade: string | null;
    overallRemark: string | null;
    overallClassPosition: number | null;
    overallArmPosition: number | null;
  };
  comment: StudentReportCardCommentSummary | null;
  attendance: {
    isRecorded: boolean;
    daysPresent: number | null;
    daysAbsent: number | null;
    daysLate?: number | null;
    daysExcused?: number | null;
    daysUnmarked?: number | null;
    totalDays: number | null;
    totalRecordedDays?: number | null;
    totalEligibleSessions?: number | null;
    attendancePercentage?: number | null;
    policyApplied?: string | null;
    calculationBasis?: string | null;
    display: string;
  };
  publication: {
    status: "PUBLISHED" | "PREVIEW";
    publishedAt: string | null;
    isFullyPublished: boolean;
  };
  meta: {
    generatedAt: string;
    isPreview: boolean;
    watermarkText: string | null;
  };
}

@Injectable()
export class ReportCardService {
  constructor(
    private readonly brandingService: SchoolBrandingService,
    @Optional() private readonly attendanceAnalytics?: AttendanceAnalyticsService,
  ) {}

  /**
   * Authorize caller access to report cards.
   * Role gating:
   * - Super Admin / Tenant Admin / School Admin: Full preview/published access.
   * - Teacher: Allowed for their assigned class/subject cohorts.
   * - Student / Guardian: Strictly limited to their own student and ONLY published results.
   */
  private async authorizeCaller(
    authUser: any,
    schoolId: string,
    cohortScope?: { classId?: string; classArmId?: string; studentId?: string }
  ) {
    const userId = typeof authUser === "string" ? authUser : authUser?.sub || authUser?.id;
    const callerStudentId = typeof authUser === "object" ? authUser?.studentId : null;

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

    if (user.platformRole === PlatformRole.SUPER_ADMIN) {
      return { tenantId: school.tenantId, schoolId: school.id, role: "SUPER_ADMIN", user };
    }

    const membership = user.tenantMemberships.find((m) => m.tenantId === school.tenantId);
    if (!membership) {
      throw new ForbiddenException("User does not belong to the organization owning this school");
    }

    const roles = extractRolesForSchool(membership.roleAssignments, school.id, school.tenantId);

    if (roles.includes("TENANT_ADMIN")) {
      return { tenantId: school.tenantId, schoolId: school.id, role: "ADMIN", user };
    }

    // Verify user has active access to this specific school (unless SUPER_ADMIN or TENANT_ADMIN)
    const access = user.schoolAccess.find((a) => a.schoolId === schoolId);
    if (!access) {
      throw new ForbiddenException("User lacks authorization for this school");
    }

    if (roles.includes("SCHOOL_ADMIN")) {
      return { tenantId: school.tenantId, schoolId: school.id, role: "ADMIN", user };
    }

    // Teacher authorization check
    if (roles.includes("TEACHER")) {
      if (cohortScope?.studentId) {
        const studentEnrollment = await db.studentEnrollment.findFirst({
          where: {
            tenantId: school.tenantId,
            schoolId: school.id,
            studentId: cohortScope.studentId,
            status: "ACTIVE",
          },
        });

        if (studentEnrollment) {
          const assignment = await db.teacherSubjectAssignment.findFirst({
            where: {
              tenantId: school.tenantId,
              schoolId: school.id,
              staffProfile: { userId },
              classId: studentEnrollment.classId,
              ...(studentEnrollment.classArmId ? { classArmId: studentEnrollment.classArmId } : {}),
              status: "ACTIVE",
            },
          });

          if (!assignment) {
            throw new ForbiddenException({
              code: "TEACHER_NOT_ASSIGNED",
              message: "You are not authorized to view report cards for students outside your assigned classes.",
            });
          }
        }
      }

      if (cohortScope?.classId) {
        const assignment = await db.teacherSubjectAssignment.findFirst({
          where: {
            tenantId: school.tenantId,
            schoolId: school.id,
            staffProfile: { userId },
            classId: cohortScope.classId,
            ...(cohortScope.classArmId ? { classArmId: cohortScope.classArmId } : {}),
            status: "ACTIVE",
          },
        });

        if (!assignment) {
          throw new ForbiddenException({
            code: "TEACHER_NOT_ASSIGNED",
            message: "You are not authorized to view report cards for this class cohort.",
          });
        }
      }

      return { tenantId: school.tenantId, schoolId: school.id, role: "TEACHER", user };
    }

    // Student authorization check
    if (roles.includes("STUDENT")) {
      const studentIdToView = cohortScope?.studentId;
      if (callerStudentId && studentIdToView && callerStudentId !== studentIdToView) {
        throw new ForbiddenException({
          code: "STUDENT_ID_MISMATCH",
          message: "You are not authorized to view another student's report card.",
        });
      }

      const student = await db.student.findFirst({
        where: {
          tenantId: school.tenantId,
          schoolId: school.id,
          id: callerStudentId || studentIdToView,
        },
      });

      if (!student) {
        throw new ForbiddenException("Student profile not authorized or not found");
      }

      return { tenantId: school.tenantId, schoolId: school.id, role: "STUDENT", studentId: student.id, user };
    }

    // Guardian authorization check
    if (roles.includes("GUARDIAN")) {
      const guardian = await db.guardian.findFirst({
        where: {
          tenantId: school.tenantId,
          email: user.email,
        },
      });

      if (!guardian || !cohortScope?.studentId) {
        throw new ForbiddenException("Guardian profile not authorized or student not specified");
      }

      const link = await db.studentGuardian.findFirst({
        where: {
          guardianId: guardian.id,
          studentId: cohortScope.studentId,
        },
      });

      if (!link) {
        throw new ForbiddenException("You are not authorized as a guardian for this student");
      }

      return { tenantId: school.tenantId, schoolId: school.id, role: "GUARDIAN", studentId: cohortScope.studentId, user };
    }

    throw new ForbiddenException("User lacks authorization to access academic report cards");
  }

  /**
   * Helper to resolve Category Display Name cleanly without text inference.
   */
  private resolveCategoryDisplayName(category: string | null): string {
    if (!category) return "Unclassified";
    if (category === "CONTINUOUS_ASSESSMENT") return "Continuous Assessment";
    if (category === "PAPER_EXAMINATION") return "Paper Examination";
    return category;
  }

  /**
   * Generate an individual student's report card.
   */
  async getStudentReportCard(
    authUser: any,
    studentId: string,
    dto: GetStudentReportCardDto
  ): Promise<StudentReportCard> {
    const auth = await this.authorizeCaller(authUser, dto.schoolId, { studentId });

    // 1. Fetch Student and Enrollment for target academic year (prioritize active, permit historical)
    const enrollments = await db.studentEnrollment.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        studentId,
        academicYearId: dto.academicYearId,
      },
      include: {
        student: true,
        academicYear: true,
        class: true,
        classArm: true,
        campus: true,
      },
      orderBy: [{ createdAt: "desc" }],
    });

    const enrollment =
      enrollments.find((e) => e.status === EnrollmentStatus.ACTIVE) || enrollments[0];

    if (!enrollment) {
      throw new NotFoundException({
        code: "ENROLLMENT_NOT_FOUND",
        message: "No enrollment record found for this student in the specified academic year.",
      });
    }

    const term = await db.academicTerm.findFirst({
      where: {
        id: dto.termId,
        academicYearId: dto.academicYearId,
      },
    });

    if (!term) {
      throw new NotFoundException("Academic term not found for this academic year.");
    }

    // 2. Resolve School Branding
    const branding = await this.brandingService.getBrandingForSchool(auth.tenantId, auth.schoolId);

    // 3. Fetch Active Grading Scale & Boundaries
    const gradingConfig = await db.academicGradingConfig.findFirst({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: dto.academicYearId,
        termId: dto.termId,
      },
      include: {
        gradingScale: {
          include: {
            boundaries: {
              orderBy: { minScore: "desc" },
            },
          },
        },
      },
    });

    // Fallback: general school-wide scale if cohort config not explicitly set
    let boundaries = gradingConfig?.gradingScale?.boundaries || [];
    let scaleName = gradingConfig?.gradingScale?.name || null;

    if (boundaries.length === 0) {
      const fallbackScale = await db.gradingScale.findFirst({
        where: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
        },
        include: {
          boundaries: {
            orderBy: { minScore: "desc" },
          },
        },
      });
      if (fallbackScale) {
        boundaries = fallbackScale.boundaries;
        scaleName = fallbackScale.name;
      }
    }

    // 4. Fetch Authoritative SubjectResults for this student enrollment & term
    const subjectResults = await db.subjectResult.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: dto.academicYearId,
        termId: dto.termId,
        enrollmentId: enrollment.id,
      },
      include: {
        subject: true,
        scores: {
          include: {
            assessmentComponent: {
              include: {
                assessmentType: true,
                cbtExam: {
                  select: { id: true, title: true, status: true },
                },
              },
            },
          },
          orderBy: {
            assessmentComponent: {
              sequenceOrder: "asc",
            },
          },
        },
      },
      orderBy: {
        subject: {
          name: "asc",
        },
      },
    });

    // Gating for Students and Guardians: must only view PUBLISHED results!
    const isStudentOrGuardian = auth.role === "STUDENT" || auth.role === "GUARDIAN";
    const visibleResults = isStudentOrGuardian
      ? subjectResults.filter((sr) => sr.status === ResultStatus.PUBLISHED)
      : subjectResults;

    if (isStudentOrGuardian && visibleResults.length === 0) {
      throw new ForbiddenException({
        code: "RESULTS_NOT_PUBLISHED",
        message: "Academic results for this term have not yet been published by the administration.",
      });
    }

    // 5. Fetch teacher names for each subject
    const subjectIds = visibleResults.map((sr) => sr.subjectId);
    const teacherAssignments = await db.teacherSubjectAssignment.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: dto.academicYearId,
        classId: enrollment.classId,
        ...(enrollment.classArmId ? { classArmId: enrollment.classArmId } : {}),
        subjectId: { in: subjectIds },
        status: "ACTIVE",
      },
      include: {
        staffProfile: {
          select: { firstName: true, lastName: true },
        },
      },
    });
    const teacherMap = new Map(
      teacherAssignments.map((ta) => [ta.subjectId, `${ta.staffProfile.firstName} ${ta.staffProfile.lastName}`])
    );

    // 6. Map Subject Rows
    const subjectRows: ReportCardSubjectRow[] = visibleResults.map((sr) => {
      const components: ReportCardAssessmentItem[] = sr.scores.map((sc) => {
        const comp = sc.assessmentComponent;
        const category = comp.assessmentType?.category || null;
        const deliveryMethod = comp.cbtExam ? "CBT" : "MANUAL";

        return {
          componentId: comp.id,
          componentTitle: comp.title,
          category,
          categoryDisplayName: this.resolveCategoryDisplayName(category),
          deliveryMethod,
          score: sc.score !== null ? Number(sc.score) : null,
          maxScore: Number(sc.maxScore),
          weight: Number(sc.weight),
          isAbsent: sc.isAbsent,
          isExempt: sc.isExempt,
          provenance: sc.provenance,
        };
      });

      return {
        subjectId: sr.subjectId,
        subjectName: sr.subject.name,
        subjectCode: sr.subject.code,
        teacherName: teacherMap.get(sr.subjectId) || null,
        components,
        totalScore: sr.totalScore !== null ? Number(sr.totalScore) : null,
        letterGrade: sr.letterGrade,
        remark: sr.remark,
        armRank: sr.armRank,
        classRank: sr.classRank,
        isIncomplete: sr.isIncomplete,
        status: sr.status,
      };
    });

    // 7. Aggregate Metrics Calculation (Strictly Authoritative)
    const evaluatedSubjects = subjectRows.filter((s) => s.totalScore !== null && !s.isIncomplete);
    const totalMarksObtained = evaluatedSubjects.reduce((sum, s) => sum + (s.totalScore || 0), 0);
    const totalMarksObtainable = evaluatedSubjects.length * 100;
    const termAverage =
      evaluatedSubjects.length > 0
        ? Math.round((totalMarksObtained / evaluatedSubjects.length) * 100) / 100
        : null;

    // Determine overall grade from termAverage
    let overallGrade: string | null = null;
    let overallRemark: string | null = null;
    if (termAverage !== null && boundaries.length > 0) {
      for (const b of boundaries) {
        if (termAverage >= Number(b.minScore) && termAverage <= Number(b.maxScore)) {
          overallGrade = b.letterGrade;
          overallRemark = b.remark;
          break;
        }
      }
    }

    // Check publication status
    const allPublished = visibleResults.length > 0 && visibleResults.every((sr) => sr.status === ResultStatus.PUBLISHED);
    const publicationStatus: "PUBLISHED" | "PREVIEW" = allPublished ? "PUBLISHED" : "PREVIEW";

    // 7. Fetch Student Performance Comment
    const commentRecord = await db.studentReportCardComment.findUnique({
      where: {
        tenantId_schoolId_academicYearId_termId_studentId: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          academicYearId: dto.academicYearId,
          termId: dto.termId,
          studentId: enrollment.student.id,
        },
      },
    });

    let commentPayload: StudentReportCardCommentSummary | null = null;
    if (commentRecord) {
      if (isStudentOrGuardian) {
        if (commentRecord.status === ReportCardCommentStatus.APPROVED && !commentRecord.isStale) {
          commentPayload = {
            id: commentRecord.id,
            commentText: commentRecord.commentText,
            academicSummary: commentRecord.academicSummary,
            strengthsNarrative: commentRecord.strengthsNarrative,
            areasForGrowth: commentRecord.areasForGrowth,
            recommendation: commentRecord.recommendation,
            status: commentRecord.status,
            isEdited: commentRecord.isEdited,
            isStale: commentRecord.isStale,
            staleReason: null,
            authorTeacherName: null,
            approverAdminName: null,
            approvedAt: commentRecord.approvedAt ? commentRecord.approvedAt.toISOString() : null,
          };
        }
      } else {
        commentPayload = {
          id: commentRecord.id,
          commentText: commentRecord.commentText,
          academicSummary: commentRecord.academicSummary,
          strengthsNarrative: commentRecord.strengthsNarrative,
          areasForGrowth: commentRecord.areasForGrowth,
          recommendation: commentRecord.recommendation,
          status: commentRecord.status,
          isEdited: commentRecord.isEdited,
          isStale: commentRecord.isStale,
          staleReason: commentRecord.staleReason,
          authorTeacherName: null,
          approverAdminName: null,
          approvedAt: commentRecord.approvedAt ? commentRecord.approvedAt.toISOString() : null,
        };
      }

      if (commentPayload) {
        if (commentRecord.authorUserId) {
          const author = await db.user.findUnique({
            where: { id: commentRecord.authorUserId },
            select: { firstName: true, lastName: true },
          });
          if (author) {
            commentPayload.authorTeacherName = `${author.firstName} ${author.lastName}`;
          }
        }
        if (commentRecord.approverUserId) {
          const approver = await db.user.findUnique({
            where: { id: commentRecord.approverUserId },
            select: { firstName: true, lastName: true },
          });
          if (approver) {
            commentPayload.approverAdminName = `${approver.firstName} ${approver.lastName}`;
          }
        }
      }
    }

    // 6. Calculate Authoritative Term Attendance via AttendanceAnalyticsService
    let attendanceData = {
      isRecorded: false,
      daysPresent: null as number | null,
      daysAbsent: null as number | null,
      daysLate: null as number | null,
      daysExcused: null as number | null,
      daysUnmarked: null as number | null,
      totalDays: null as number | null,
      totalRecordedDays: null as number | null,
      totalEligibleSessions: null as number | null,
      attendancePercentage: null as number | null,
      policyApplied: null as string | null,
      calculationBasis: "No finalized attendance recorded for this term.",
      display: "N/A — Not Recorded",
    };

    if (this.attendanceAnalytics) {
      try {
        const attSummary = await this.attendanceAnalytics.getOrSealReportCardAttendance({
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          studentId: enrollment.student.id,
          academicYearId: dto.academicYearId,
          termId: dto.termId,
          enrollmentId: enrollment.id,
          campusId: enrollment.campusId,
          classId: enrollment.classId,
          classArmId: enrollment.classArmId,
          isPublished: publicationStatus === "PUBLISHED",
          publishedAt: visibleResults[0]?.publishedAt || null,
          actorUserId: auth.user.id,
        });

        if (attSummary.isRecorded) {
          attendanceData = {
            isRecorded: true,
            daysPresent: attSummary.daysPresent,
            daysAbsent: attSummary.daysAbsent,
            daysLate: attSummary.daysLate,
            daysExcused: attSummary.daysExcused,
            daysUnmarked: attSummary.daysUnmarked,
            totalDays: attSummary.totalRecordedDays,
            totalRecordedDays: attSummary.totalRecordedDays,
            totalEligibleSessions: attSummary.totalEligibleSessions,
            attendancePercentage: attSummary.attendancePercentage,
            policyApplied: attSummary.policyApplied,
            calculationBasis: attSummary.calculationBasis,
            display: attSummary.display,
          };
        }
      } catch (e) {
        console.error("[ReportCardService] Error calculating attendance metrics:", e);
      }
    }

    return {
      reportCardId: `${enrollment.id}-${dto.termId}`,
      branding,
      student: {
        id: enrollment.student.id,
        studentNumber: enrollment.student.studentNumber,
        firstName: enrollment.student.firstName,
        lastName: enrollment.student.lastName,
        middleName: enrollment.student.middleName,
        fullName: `${enrollment.student.firstName} ${enrollment.student.lastName}`,
        dateOfBirth: enrollment.student.dateOfBirth ? enrollment.student.dateOfBirth.toISOString().split("T")[0] : null,
        gender: enrollment.student.gender,
        photoUrl: enrollment.student.photoUrl,
      },
      academicContext: {
        academicYearId: enrollment.academicYear.id,
        academicYearName: enrollment.academicYear.name,
        termId: term.id,
        termName: term.name,
        classId: enrollment.class.id,
        className: enrollment.class.name,
        classArmId: enrollment.classArm ? enrollment.classArm.id : null,
        classArmName: enrollment.classArm ? enrollment.classArm.name : null,
        campusId: enrollment.campus.id,
        campusName: enrollment.campus.name,
      },
      gradingScale: {
        scaleName,
        boundaries: boundaries.map((b: any) => ({
          minScore: Number(b.minScore),
          maxScore: Number(b.maxScore),
          letterGrade: b.letterGrade,
          gradePoint: Number(b.gradePoint),
          remark: b.remark,
        })),
      },
      subjects: subjectRows,
      aggregate: {
        totalSubjectsOffered: visibleResults.length,
        totalSubjectsEvaluated: evaluatedSubjects.length,
        totalMarksObtained: Math.round(totalMarksObtained * 100) / 100,
        totalMarksObtainable,
        termAverage,
        overallGrade,
        overallRemark,
        overallClassPosition: evaluatedSubjects.length > 0 ? (subjectRows[0]?.classRank ?? null) : null,
        overallArmPosition: evaluatedSubjects.length > 0 ? (subjectRows[0]?.armRank ?? null) : null,
      },
      comment: commentPayload,
      attendance: attendanceData,
      publication: {
        status: publicationStatus,
        publishedAt: allPublished && visibleResults[0]?.publishedAt ? visibleResults[0].publishedAt.toISOString() : null,
        isFullyPublished: allPublished,
      },
      meta: {
        generatedAt: new Date().toISOString(),
        isPreview: !allPublished,
        watermarkText: allPublished ? null : "OFFICIAL PREVIEW — NOT FINAL",
      },
    };
  }

  /**
   * Generate batch report cards for all enrolled students in a cohort (class or class arm).
   * For administrative bulk review and cohort print generation.
   */
  async getCohortReportCards(
    authUser: any,
    dto: GetCohortReportCardsDto
  ): Promise<StudentReportCard[]> {
    const auth = await this.authorizeCaller(authUser, dto.schoolId, {
      classId: dto.classId,
      classArmId: dto.classArmId,
    });

    // 1. Fetch active enrollments in this cohort
    const enrollments = await db.studentEnrollment.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: dto.academicYearId,
        classId: dto.classId,
        ...(dto.classArmId ? { classArmId: dto.classArmId } : {}),
        status: EnrollmentStatus.ACTIVE,
      },
      include: {
        student: true,
      },
      orderBy: [
        { student: { lastName: "asc" } },
        { student: { firstName: "asc" } },
      ],
    });

    const reportCards: StudentReportCard[] = [];
    for (const enr of enrollments) {
      try {
        const rc = await this.getStudentReportCard(authUser, enr.studentId, {
          schoolId: dto.schoolId,
          academicYearId: dto.academicYearId,
          termId: dto.termId,
        });
        reportCards.push(rc);
      } catch (err: any) {
        // Skip students without enrollment/results in batch mode
        continue;
      }
    }

    return reportCards;
  }

  /**
   * Resolve authorized students for the current user.
   * If caller is GUARDIAN, returns their linked wards.
   * If caller is STUDENT, returns the student's own record.
   * If caller is STAFF (Admin / Teacher), returns empty array indicating general class roster lookup.
   */
  async getAuthorizedStudents(authUser: any, schoolId: string) {
    const normalizedSchoolId = (schoolId || "").trim();
    if (!normalizedSchoolId) {
      throw new BadRequestException("schoolId query parameter is required");
    }

    const targetSchool = await db.school.findUnique({ where: { id: normalizedSchoolId } });
    if (!targetSchool) {
      throw new NotFoundException("School not found");
    }

    const userId = typeof authUser === "string" ? authUser : authUser?.sub || authUser?.id;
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
        },
      },
    });

    if (!user || user.isSuspended || !user.isActive) {
      throw new ForbiddenException("Authenticated identity not found or suspended");
    }

    const isSuperAdmin = user.platformRole === PlatformRole.SUPER_ADMIN;
    const membership = user.tenantMemberships.find((m) => m.tenantId === targetSchool.tenantId);
    if (!isSuperAdmin && !membership) {
      throw new ForbiddenException("Unauthorized school access");
    }

    const roles = membership
      ? extractRolesForSchool(membership.roleAssignments, targetSchool.id, targetSchool.tenantId)
      : [];
    const hasAccess =
      isSuperAdmin ||
      roles.includes("TENANT_ADMIN") ||
      user.schoolAccess.some(
        (sa) => sa.schoolId === targetSchool.id && sa.tenantId === targetSchool.tenantId
      );
    if (!hasAccess) {
      throw new ForbiddenException("User lacks authorization for this school");
    }

    if (roles.includes("GUARDIAN")) {
      const guardian = await db.guardian.findFirst({
        where: {
          tenantId: targetSchool.tenantId,
          email: user.email,
        },
        include: {
          students: {
            include: {
              student: {
                include: {
                  enrollments: {
                    where: {
                      schoolId: targetSchool.id,
                    },
                    orderBy: [
                      { academicYear: { startDate: "desc" } },
                      { createdAt: "desc" },
                    ],
                    include: {
                      class: true,
                      classArm: true,
                      academicYear: true,
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (!guardian) return [];

      return guardian.students
        .filter((sg) => {
          return (
            sg.student.schoolId === targetSchool.id ||
            sg.student.enrollments.some((e) => e.schoolId === targetSchool.id)
          );
        })
        .map((sg) => {
          // Prefer active enrollment if one exists, otherwise most recent historical enrollment
          const activeEnrollment = sg.student.enrollments.find((e) => e.status === EnrollmentStatus.ACTIVE);
          const primaryEnrollment = activeEnrollment || sg.student.enrollments[0];
          return {
            id: sg.student.id,
            studentNumber: sg.student.studentNumber,
            firstName: sg.student.firstName,
            lastName: sg.student.lastName,
            classId: primaryEnrollment?.classId || null,
            className: primaryEnrollment?.class?.name || null,
            classArmId: primaryEnrollment?.classArmId || null,
            classArmName: primaryEnrollment?.classArm?.name || null,
            academicYearId: primaryEnrollment?.academicYearId || null,
            academicYearName: primaryEnrollment?.academicYear?.name || null,
            enrollmentStatus: primaryEnrollment?.status || null,
            isWard: true,
          };
        });
    }

    if (roles.includes("STUDENT")) {
      const student = await db.student.findFirst({
        where: {
          tenantId: targetSchool.tenantId,
          schoolId: targetSchool.id,
          OR: [
            { studentNumber: user.email.split("@")[0].toUpperCase() },
            {
              firstName: { equals: user.firstName, mode: "insensitive" },
              lastName: { equals: user.lastName, mode: "insensitive" },
            },
          ],
        },
        include: {
          enrollments: {
            where: {
              schoolId: targetSchool.id,
            },
            orderBy: [
              { academicYear: { startDate: "desc" } },
              { createdAt: "desc" },
            ],
            include: {
              class: true,
              classArm: true,
              academicYear: true,
            },
          },
        },
      });

      if (!student) return [];
      const activeEnrollment = student.enrollments.find((e) => e.status === EnrollmentStatus.ACTIVE);
      const primaryEnrollment = activeEnrollment || student.enrollments[0];
      return [
        {
          id: student.id,
          studentNumber: student.studentNumber,
          firstName: student.firstName,
          lastName: student.lastName,
          classId: primaryEnrollment?.classId || null,
          className: primaryEnrollment?.class?.name || null,
          classArmId: primaryEnrollment?.classArmId || null,
          classArmName: primaryEnrollment?.classArm?.name || null,
          academicYearId: primaryEnrollment?.academicYearId || null,
          academicYearName: primaryEnrollment?.academicYear?.name || null,
          enrollmentStatus: primaryEnrollment?.status || null,
          isWard: false,
        },
      ];
    }

    return [];
  }

  /**
   * Explicit administrative republication of report card attendance metrics.
   * Recalculates and updates the sealed snapshot with documented audit evidence.
   */
  async republishReportCard(authUser: any, dto: RepublishReportCardDto) {
    const auth = await this.authorizeCaller(authUser, dto.schoolId);
    if (!this.attendanceAnalytics) {
      throw new Error("Attendance analytics service not available.");
    }
    return this.attendanceAnalytics.republishReportCardAttendance({
      tenantId: auth.tenantId,
      schoolId: auth.schoolId,
      academicYearId: dto.academicYearId,
      termId: dto.termId,
      studentId: dto.studentId,
      classId: dto.classId,
      classArmId: dto.classArmId,
      actorUserId: auth.user.id,
      actorRole: auth.role,
      reason: dto.reason,
    });
  }
}
