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
  EnrollmentStatus,
  ReportCardCommentStatus,
  ResultStatus,
} from "@schoolos/database";
import {
  GenerateReportCardCommentsDto,
  UpdateReportCardCommentDto,
  QueryReportCardCommentsDto,
  CreateReportCardCommentDto,
} from "../dto/report-card-comment.dto.js";
import { extractRolesForSchool } from "../../common/auth/role-resolution.helper.js";

export interface EvaluatedStudentProfile {
  studentId: string;
  studentName: string;
  studentNumber: string;
  totalOffered: number;
  totalEvaluated: number;
  termAverage: number | null;
  highestSubject: { name: string; score: number } | null;
  topSubjects: Array<{ name: string; score: number; letterGrade: string | null }>;
  weakSubjects: Array<{ name: string; score: number; letterGrade: string | null }>;
  distinctionCount: number;
  creditCount: number;
  failCount: number;
  incompleteCount: number;
  masteryBand: "EXCELLENCE" | "COMMENDABLE" | "SATISFACTORY" | "NEEDS_IMPROVEMENT" | "URGENT_INTERVENTION";
}

@Injectable()
export class IndividualizedCommentsService {
  /**
   * Authorize caller access to academic comments workspace.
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

    // Verify school access
    const access = user.schoolAccess.find((a) => a.schoolId === schoolId);
    if (!access) {
      throw new ForbiddenException("User lacks authorization for this school");
    }

    if (roles.includes("SCHOOL_ADMIN")) {
      return { tenantId: school.tenantId, schoolId: school.id, role: "ADMIN", user };
    }

    if (roles.includes("TEACHER")) {
      let teacherRole = "PRIMARY";
      if (cohortScope?.studentId) {
        const studentEnrollment = await db.studentEnrollment.findFirst({
          where: {
            tenantId: school.tenantId,
            schoolId: school.id,
            studentId: cohortScope.studentId,
            status: "ACTIVE",
          },
        });
        if (!studentEnrollment) {
          throw new ForbiddenException("Student enrollment not found in this school");
        }
        const assignments = await db.teacherSubjectAssignment.findMany({
          where: {
            tenantId: school.tenantId,
            schoolId: school.id,
            staffProfile: { userId },
            classId: studentEnrollment.classId,
            OR: [
              { classArmId: studentEnrollment.classArmId },
              { classArmId: null },
            ],
            status: "ACTIVE",
          },
        });
        if (assignments.length === 0) {
          throw new ForbiddenException({
            code: "TEACHER_NOT_ASSIGNED",
            message: "You are not authorized to manage comments for this student.",
          });
        }
        const hasPrimary = assignments.some((a) => a.role === "PRIMARY");
        teacherRole = hasPrimary ? "PRIMARY" : assignments[0].role;
      } else if (cohortScope?.classId) {
        const assignments = await db.teacherSubjectAssignment.findMany({
          where: {
            tenantId: school.tenantId,
            schoolId: school.id,
            staffProfile: { userId },
            classId: cohortScope.classId,
            ...(cohortScope.classArmId ? { classArmId: cohortScope.classArmId } : {}),
            status: "ACTIVE",
          },
        });

        if (assignments.length === 0) {
          throw new ForbiddenException({
            code: "TEACHER_NOT_ASSIGNED",
            message: "You are not authorized to manage comments for this class cohort.",
          });
        }
        const hasPrimary = assignments.some((a) => a.role === "PRIMARY");
        teacherRole = hasPrimary ? "PRIMARY" : assignments[0].role;
      }

      return { tenantId: school.tenantId, schoolId: school.id, role: "TEACHER", teacherRole, user };
    }

    if (roles.includes("STUDENT")) {
      const studentIdToView = cohortScope?.studentId;
      if (callerStudentId && studentIdToView && callerStudentId !== studentIdToView) {
        throw new ForbiddenException({
          code: "STUDENT_ID_MISMATCH",
          message: "You are not authorized to view another student's comments.",
        });
      }

      return { tenantId: school.tenantId, schoolId: school.id, role: "STUDENT", studentId: callerStudentId || studentIdToView, user };
    }

    if (roles.includes("GUARDIAN")) {
      if (!cohortScope?.studentId) {
        throw new ForbiddenException("Student must be specified for guardian access");
      }

      const guardian = await db.guardian.findFirst({
        where: { tenantId: school.tenantId, email: user.email },
      });
      if (!guardian) {
        throw new ForbiddenException("Guardian profile not found");
      }

      const link = await db.studentGuardian.findFirst({
        where: { guardianId: guardian.id, studentId: cohortScope.studentId },
      });
      if (!link) {
        throw new ForbiddenException("You are not authorized as a guardian for this student");
      }

      return { tenantId: school.tenantId, schoolId: school.id, role: "GUARDIAN", studentId: cohortScope.studentId, user };
    }

    throw new ForbiddenException("User lacks authorization for academic report card comments");
  }

  /**
   * Deterministic evaluation of student performance profile derived strictly from the school's configured grading scale.
   */
  evaluatePerformanceProfile(
    studentName: string,
    studentNumber: string,
    studentId: string,
    subjectResults: any[],
    boundaries: any[] = []
  ): EvaluatedStudentProfile {
    const totalOffered = subjectResults.length;
    const evaluatedResults = subjectResults.filter(
      (sr) => sr.totalScore !== null && !sr.isIncomplete
    );
    const incompleteResults = subjectResults.filter(
      (sr) => sr.isIncomplete || sr.totalScore === null
    );

    // Sort boundaries descending by minScore
    const sortedBoundaries = [...boundaries].sort(
      (a, b) => Number(b.minScore) - Number(a.minScore)
    );

    // Canonical SchoolOS WAEC fallback boundaries if none configured
    const effectiveBoundaries =
      sortedBoundaries.length > 0
        ? sortedBoundaries
        : [
            { minScore: 75, maxScore: 100, letterGrade: "A1", gradePoint: 4.0, remark: "Distinction" },
            { minScore: 70, maxScore: 74, letterGrade: "B2", gradePoint: 3.5, remark: "Very Good" },
            { minScore: 65, maxScore: 69, letterGrade: "B3", gradePoint: 3.0, remark: "Good" },
            { minScore: 60, maxScore: 64, letterGrade: "C4", gradePoint: 2.5, remark: "Credit" },
            { minScore: 50, maxScore: 59, letterGrade: "C6", gradePoint: 2.0, remark: "Credit" },
            { minScore: 45, maxScore: 49, letterGrade: "D7", gradePoint: 1.5, remark: "Pass" },
            { minScore: 40, maxScore: 44, letterGrade: "E8", gradePoint: 1.0, remark: "Pass" },
            { minScore: 0, maxScore: 39, letterGrade: "F9", gradePoint: 0.0, remark: "Fail" },
          ];

    if (evaluatedResults.length === 0) {
      return {
        studentId,
        studentName,
        studentNumber,
        totalOffered,
        totalEvaluated: 0,
        termAverage: null,
        highestSubject: null,
        topSubjects: [],
        weakSubjects: [],
        distinctionCount: 0,
        creditCount: 0,
        failCount: 0,
        incompleteCount: incompleteResults.length,
        masteryBand: "NEEDS_IMPROVEMENT",
      };
    }

    const totalScoreSum = evaluatedResults.reduce(
      (sum, sr) => sum + Number(sr.totalScore),
      0
    );
    const termAverage = Math.round((totalScoreSum / evaluatedResults.length) * 100) / 100;

    // Sort descending by score
    const sorted = [...evaluatedResults].sort(
      (a, b) => Number(b.totalScore) - Number(a.totalScore)
    );

    const highestSubject = {
      name: sorted[0].subject.name,
      score: Number(sorted[0].totalScore),
    };

    const topSubjects = sorted.slice(0, Math.min(2, sorted.length)).map((sr) => ({
      name: sr.subject.name,
      score: Number(sr.totalScore),
      letterGrade: sr.letterGrade,
    }));

    // Weakest subjects (lowest 1-2 subjects)
    const reversed = [...sorted].reverse();
    const weakSubjects = reversed.slice(0, Math.min(2, reversed.length)).map((sr) => ({
      name: sr.subject.name,
      score: Number(sr.totalScore),
      letterGrade: sr.letterGrade,
    }));

    // Derive category thresholds dynamically from the authoritative school configuration
    const distinctionBoundary =
      effectiveBoundaries.find(
        (b) =>
          b.remark &&
          (b.remark.toLowerCase().includes("distinction") ||
            b.remark.toLowerCase().includes("excellent"))
      ) || effectiveBoundaries[0];
    const distinctionMin = Number(distinctionBoundary.minScore);

    const creditBoundary =
      effectiveBoundaries.find(
        (b) =>
          b.remark &&
          (b.remark.toLowerCase().includes("credit") ||
            b.remark.toLowerCase().includes("good") ||
            b.remark.toLowerCase().includes("very good"))
      ) ||
      effectiveBoundaries.find((b) => Number(b.gradePoint) >= 2.0) ||
      effectiveBoundaries[Math.min(effectiveBoundaries.length - 2, 2)];
    const creditMin = Number(creditBoundary.minScore);

    const passBoundary =
      effectiveBoundaries.find(
        (b) => b.remark && b.remark.toLowerCase().includes("pass")
      ) ||
      effectiveBoundaries.find((b) => Number(b.gradePoint) > 0) ||
      creditBoundary;
    const passMin = Number(passBoundary.minScore);

    let distinctionCount = 0;
    let creditCount = 0;
    let failCount = 0;

    for (const sr of evaluatedResults) {
      const score = Number(sr.totalScore);
      const rem = (sr.remark || "").toLowerCase();
      if (
        rem.includes("distinction") ||
        rem.includes("excellent") ||
        score >= distinctionMin
      ) {
        distinctionCount++;
      } else if (
        rem.includes("credit") ||
        rem.includes("good") ||
        rem.includes("very good") ||
        score >= creditMin
      ) {
        creditCount++;
      } else if (rem.includes("pass") || score >= passMin) {
        // Pass counted
      } else {
        failCount++;
      }
    }

    // Map term average against the school's configured boundaries
    const matchedAvgBoundary =
      effectiveBoundaries.find((b) => termAverage >= Number(b.minScore)) ||
      effectiveBoundaries[effectiveBoundaries.length - 1];

    const avgRemark = (matchedAvgBoundary.remark || "").toLowerCase();
    let masteryBand: "EXCELLENCE" | "COMMENDABLE" | "SATISFACTORY" | "NEEDS_IMPROVEMENT" | "URGENT_INTERVENTION" =
      "SATISFACTORY";

    if (
      avgRemark.includes("distinction") ||
      avgRemark.includes("excellent") ||
      termAverage >= distinctionMin
    ) {
      masteryBand = failCount === 0 ? "EXCELLENCE" : "COMMENDABLE";
    } else if (
      avgRemark.includes("very good") ||
      avgRemark.includes("good")
    ) {
      masteryBand = failCount === 0 ? "COMMENDABLE" : "SATISFACTORY";
    } else if (
      avgRemark.includes("credit") ||
      termAverage >= creditMin
    ) {
      masteryBand = failCount === 0 ? "SATISFACTORY" : "NEEDS_IMPROVEMENT";
    } else if (avgRemark.includes("pass") || termAverage >= passMin) {
      masteryBand = "NEEDS_IMPROVEMENT";
    } else {
      masteryBand = "URGENT_INTERVENTION";
    }

    return {
      studentId,
      studentName,
      studentNumber,
      totalOffered,
      totalEvaluated: evaluatedResults.length,
      termAverage,
      highestSubject,
      topSubjects,
      weakSubjects,
      distinctionCount,
      creditCount,
      failCount,
      incompleteCount: incompleteResults.length,
      masteryBand,
    };
  }

  /**
   * Deterministic narrative synthesis producing distinct, explainable comments without AI.
   * Recommendations are explicitly distinguishable from factual statements.
   */
  synthesizeNarrative(profile: EvaluatedStudentProfile): {
    academicSummary: string;
    strengthsNarrative: string;
    areasForGrowth: string;
    recommendation: string;
    commentText: string;
  } {
    const {
      studentName,
      termAverage,
      masteryBand,
      topSubjects,
      weakSubjects,
      incompleteCount,
      totalEvaluated,
    } = profile;

    if (totalEvaluated === 0) {
      const summary = `${studentName} does not have finalized academic evaluations for this term.`;
      const strengths = `Assessment data is pending recording.`;
      const growth = `Incomplete assessment records must be resolved with the subject teacher. Outstanding curriculum assessments remain pending.`;
      const rec = `Consulting with academic administration regarding incomplete subject assessments is recommended.`;
      return {
        academicSummary: summary,
        strengthsNarrative: strengths,
        areasForGrowth: growth,
        recommendation: rec,
        commentText: `${summary} ${strengths} ${growth} ${rec}`,
      };
    }

    // 1. Academic Summary
    let academicSummary = "";
    if (masteryBand === "EXCELLENCE") {
      academicSummary = `${studentName} has demonstrated exceptional academic mastery this term, achieving an overall average of ${termAverage}% with consistent distinction across coursework.`;
    } else if (masteryBand === "COMMENDABLE") {
      academicSummary = `${studentName} delivered a commendable academic performance this term with an overall average of ${termAverage}%, showing solid competence in foundational and specialized subjects.`;
    } else if (masteryBand === "SATISFACTORY") {
      academicSummary = `${studentName} achieved a satisfactory academic standing this term with an average of ${termAverage}%, meeting essential curriculum benchmarks.`;
    } else if (masteryBand === "NEEDS_IMPROVEMENT") {
      academicSummary = `${studentName} concluded the term with an overall average of ${termAverage}%. Academic outcomes indicate targeted reinforcement is necessary to attain curriculum standards.`;
    } else {
      academicSummary = `${studentName} finished the term with an average of ${termAverage}%. Academic results reveal significant conceptual challenges requiring immediate structured intervention.`;
    }

    // 2. Strengths Narrative
    let strengthsNarrative = "";
    if (topSubjects.length > 0) {
      const topList = topSubjects.map((s) => `${s.name} (${s.score}%)`).join(" and ");
      if (topSubjects[0].score >= 75) {
        strengthsNarrative = `Academic strengths are prominently exhibited in ${topList}, demonstrating exemplary grasp of subject concepts and strong examination technique.`;
      } else if (topSubjects[0].score >= 60) {
        strengthsNarrative = `Performance was strongest in ${topList}, representing a dependable academic baseline.`;
      } else {
        strengthsNarrative = `Relative academic capability was best shown in ${topList}.`;
      }
    } else {
      strengthsNarrative = `Academic outcomes across curriculum areas were uniform without prominent outliers.`;
    }

    // 3. Areas for Growth
    let areasForGrowth = "";
    if (weakSubjects.length > 0 && weakSubjects[0].score < 50) {
      const weakList = weakSubjects
        .filter((s) => s.score < 50)
        .map((s) => `${s.name} (${s.score}%)`)
        .join(" and ");
      areasForGrowth = `Specific academic concern is identified in ${weakList}, where scores fell below the credit threshold and require targeted remedial focus.`;
    } else if (weakSubjects.length > 0 && weakSubjects[0].score < 65) {
      const weakList = weakSubjects.map((s) => `${s.name} (${s.score}%)`).join(" and ");
      areasForGrowth = `Opportunity for significant advancement exists in ${weakList}, where consistent topic revision can elevate mastery to distinction.`;
    } else {
      areasForGrowth = `No material academic deficits were recorded; sustaining broad curiosity and high performance standards across all disciplines is encouraged.`;
    }

    if (incompleteCount > 0) {
      areasForGrowth += ` Incomplete assessment records must be resolved with the subject teacher.`;
    }

    // 4. Recommendation (Distinctly forward-looking faculty guidance, distinguishable from factual statements)
    let recommendation = "";
    if (masteryBand === "EXCELLENCE") {
      recommendation = `The student is encouraged to maintain rigorous study discipline, pursue advanced supplementary reading, and sustain this standard of excellence in the upcoming academic session.`;
    } else if (masteryBand === "COMMENDABLE") {
      recommendation = `The student is advised to dedicate structured revision to quantitative and analytical subjects, participate actively in class discussions, and strive to convert solid credits into top distinctions.`;
    } else if (masteryBand === "SATISFACTORY") {
      recommendation = `Establishing a structured daily home-study schedule, reviewing classroom notes consistently, and seeking prompt clarification on challenging topics is recommended.`;
    } else if (masteryBand === "NEEDS_IMPROVEMENT") {
      recommendation = `Participating in after-school remedial sessions, prioritizing intensive practice in identified weak subjects, and working closely with teachers to close knowledge gaps is recommended.`;
    } else {
      recommendation = `An urgent parent-teacher consultation and supervised remediation are strongly advised to address foundational difficulties and build academic confidence.`;
    }

    const commentText = `${academicSummary} ${strengthsNarrative} ${areasForGrowth} ${recommendation}`;

    return {
      academicSummary,
      strengthsNarrative,
      areasForGrowth,
      recommendation,
      commentText,
    };
  }

  /**
   * Generate or re-evaluate individualized performance comments for a cohort or individual student.
   */
  async generateComments(authUser: any, dto: GenerateReportCardCommentsDto) {
    const auth = await this.authorizeCaller(authUser, dto.schoolId, {
      classId: dto.classId,
      classArmId: dto.classArmId,
      studentId: dto.studentId,
    });

    if (auth.role === "STUDENT" || auth.role === "GUARDIAN") {
      throw new ForbiddenException("Students and guardians cannot trigger comment generation");
    }

    // 1. Fetch active enrollments in target context
    const enrollments = await db.studentEnrollment.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: dto.academicYearId,
        classId: dto.classId,
        ...(dto.classArmId ? { classArmId: dto.classArmId } : {}),
        ...(dto.studentId ? { studentId: dto.studentId } : {}),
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

    if (enrollments.length === 0) {
      throw new NotFoundException("No active student enrollments found for the specified cohort");
    }

    // Resolve authoritative school-specific grading scale configuration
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

    let boundaries: any[] = gradingConfig?.gradingScale?.boundaries || [];

    if (boundaries.length === 0) {
      const defaultScale = await db.gradingScale.findFirst({
        where: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          isDefault: true,
        },
        include: {
          boundaries: {
            orderBy: { minScore: "desc" },
          },
        },
      });
      if (defaultScale) {
        boundaries = defaultScale.boundaries;
      }
    }

    if (boundaries.length === 0) {
      const anyScale = await db.gradingScale.findFirst({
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
      if (anyScale) {
        boundaries = anyScale.boundaries;
      }
    }

    const results: any[] = [];

    for (const enr of enrollments) {
      // 2. Fetch authoritative SubjectResults for this student in this term
      const subjectResults = await db.subjectResult.findMany({
        where: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          academicYearId: dto.academicYearId,
          termId: dto.termId,
          enrollmentId: enr.id,
        },
        include: {
          subject: true,
        },
        orderBy: {
          subject: { name: "asc" },
        },
      });

      const studentName = `${enr.student.firstName} ${enr.student.lastName}`;
      const profile = this.evaluatePerformanceProfile(
        studentName,
        enr.student.studentNumber,
        enr.student.id,
        subjectResults,
        boundaries
      );

      const narrative = this.synthesizeNarrative(profile);

      // 3. Find existing comment
      const existing = await db.studentReportCardComment.findUnique({
        where: {
          tenantId_schoolId_academicYearId_termId_studentId: {
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            academicYearId: dto.academicYearId,
            termId: dto.termId,
            studentId: enr.student.id,
          },
        },
      });

      let saved;
      if (existing) {
        // If human edited and not stale, preserve existing custom text unless re-generation requested
        saved = await db.studentReportCardComment.update({
          where: { id: existing.id },
          data: {
            commentText: existing.isEdited ? existing.commentText : narrative.commentText,
            academicSummary: narrative.academicSummary,
            strengthsNarrative: narrative.strengthsNarrative,
            areasForGrowth: narrative.areasForGrowth,
            recommendation: existing.isEdited ? existing.recommendation : narrative.recommendation,
            isStale: false,
            staleReason: null,
            authorUserId: auth.user.id,
            status: existing.status === ReportCardCommentStatus.APPROVED && existing.isStale
              ? ReportCardCommentStatus.NEEDS_REVISION
              : existing.status,
          },
        });
      } else {
        saved = await db.studentReportCardComment.create({
          data: {
            tenantId: auth.tenantId,
            schoolId: auth.schoolId,
            academicYearId: dto.academicYearId,
            termId: dto.termId,
            studentId: enr.student.id,
            classId: dto.classId,
            classArmId: enr.classArmId || null,
            commentText: narrative.commentText,
            academicSummary: narrative.academicSummary,
            strengthsNarrative: narrative.strengthsNarrative,
            areasForGrowth: narrative.areasForGrowth,
            recommendation: narrative.recommendation,
            status: ReportCardCommentStatus.DRAFT,
            isEdited: false,
            isStale: false,
            authorUserId: auth.user.id,
          },
        });
      }

      results.push({
        ...saved,
        student: {
          id: enr.student.id,
          studentNumber: enr.student.studentNumber,
          fullName: studentName,
        },
        profile,
      });
    }

    return results;
  }

  /**
   * Retrieve comment for a specific student with role authorization.
   */
  async getStudentComment(
    authUser: any,
    schoolId: string,
    studentId: string,
    academicYearId: string,
    termId: string
  ) {
    const auth = await this.authorizeCaller(authUser, schoolId, { studentId });

    const comment = await db.studentReportCardComment.findUnique({
      where: {
        tenantId_schoolId_academicYearId_termId_studentId: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          academicYearId,
          termId,
          studentId,
        },
      },
      include: {
        student: {
          select: { id: true, studentNumber: true, firstName: true, lastName: true },
        },
      },
    });

    if (!comment) {
      return null;
    }

    // Role gating: Students and Guardians can ONLY view APPROVED comments
    if (auth.role === "STUDENT" || auth.role === "GUARDIAN") {
      if (comment.status !== ReportCardCommentStatus.APPROVED || comment.isStale) {
        throw new ForbiddenException({
          code: "RESULTS_NOT_PUBLISHED",
          message: "Official performance comments have not yet been approved or published for this term.",
        });
      }
    }

    return comment;
  }

  /**
   * Query comments for a cohort for teacher/admin review.
   */
  async getCohortComments(authUser: any, dto: QueryReportCardCommentsDto) {
    const auth = await this.authorizeCaller(authUser, dto.schoolId, {
      classId: dto.classId,
      classArmId: dto.classArmId,
    });

    if (auth.role === "STUDENT" || auth.role === "GUARDIAN") {
      throw new ForbiddenException("Students and guardians cannot view cohort comments");
    }

    return db.studentReportCardComment.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: dto.academicYearId,
        termId: dto.termId,
        classId: dto.classId,
        ...(dto.classArmId ? { classArmId: dto.classArmId } : {}),
        ...(dto.status ? { status: dto.status } : {}),
      },
      include: {
        student: {
          select: { id: true, studentNumber: true, firstName: true, lastName: true },
        },
      },
      orderBy: [
        { student: { lastName: "asc" } },
        { student: { firstName: "asc" } },
      ],
    });
  }

  /**
   * Create or upsert manual comment for a student.
   */
  async createOrUpsertComment(authUser: any, dto: CreateReportCardCommentDto) {
    const auth = await this.authorizeCaller(authUser, dto.schoolId, {
      classId: dto.classId,
      classArmId: dto.classArmId,
      studentId: dto.studentId,
    });

    if (auth.role === "STUDENT" || auth.role === "GUARDIAN") {
      throw new ForbiddenException("Students and guardians cannot create comments");
    }

    const existing = await db.studentReportCardComment.findUnique({
      where: {
        tenantId_schoolId_academicYearId_termId_studentId: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          academicYearId: dto.academicYearId,
          termId: dto.termId,
          studentId: dto.studentId,
        },
      },
    });

    if (existing && existing.status === ReportCardCommentStatus.APPROVED && auth.role === "TEACHER") {
      throw new ConflictException({
        code: "COMMENT_LOCKED",
        message: "Cannot modify approved report card comments. Approved remarks are locked.",
      });
    }

    if (dto.status === ReportCardCommentStatus.SUBMITTED && auth.role === "TEACHER" && auth.teacherRole !== "PRIMARY") {
      throw new ForbiddenException({
        code: "PRIMARY_TEACHER_REQUIRED",
        message: "Only primary assigned teachers can submit remarks for review/approval.",
      });
    }

    const comment = await db.studentReportCardComment.upsert({
      where: {
        tenantId_schoolId_academicYearId_termId_studentId: {
          tenantId: auth.tenantId,
          schoolId: auth.schoolId,
          academicYearId: dto.academicYearId,
          termId: dto.termId,
          studentId: dto.studentId,
        },
      },
      create: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: dto.academicYearId,
        termId: dto.termId,
        classId: dto.classId,
        classArmId: dto.classArmId || null,
        studentId: dto.studentId,
        commentText: dto.commentText,
        recommendation: dto.recommendation || null,
        status: dto.status || ReportCardCommentStatus.DRAFT,
        isEdited: true,
        authorUserId: auth.user.id,
      },
      update: {
        classId: dto.classId,
        classArmId: dto.classArmId !== undefined ? dto.classArmId : existing?.classArmId,
        commentText: dto.commentText,
        recommendation: dto.recommendation !== undefined ? dto.recommendation : existing?.recommendation,
        status: dto.status || existing?.status || ReportCardCommentStatus.DRAFT,
        isEdited: true,
        authorUserId: auth.user.id,
      },
    });

    return comment;
  }

  /**
   * Submit all comments for a cohort for administrative approval.
   */
  async submitCohortComments(authUser: any, dto: QueryReportCardCommentsDto) {
    const auth = await this.authorizeCaller(authUser, dto.schoolId, {
      classId: dto.classId,
      classArmId: dto.classArmId,
    });

    if (auth.role === "STUDENT" || auth.role === "GUARDIAN") {
      throw new ForbiddenException("Students and guardians cannot submit comments");
    }

    if (auth.role === "TEACHER" && auth.teacherRole !== "PRIMARY") {
      throw new ForbiddenException({
        code: "PRIMARY_TEACHER_REQUIRED",
        message: "Only primary assigned teachers can submit cohort remarks for review/approval.",
      });
    }

    const commentsToUpdate = await db.studentReportCardComment.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: dto.academicYearId,
        termId: dto.termId,
        classId: dto.classId,
        ...(dto.classArmId ? { classArmId: dto.classArmId } : {}),
        status: { in: [ReportCardCommentStatus.DRAFT, ReportCardCommentStatus.NEEDS_REVISION] },
      },
      select: { id: true },
    });

    if (commentsToUpdate.length === 0) {
      return {
        count: 0,
        message: "No draft or revision-pending comments found to submit.",
      };
    }

    const updateResult = await db.studentReportCardComment.updateMany({
      where: {
        id: { in: commentsToUpdate.map((c) => c.id) },
      },
      data: {
        status: ReportCardCommentStatus.SUBMITTED,
      },
    });

    return {
      count: updateResult.count,
      message: `Successfully submitted ${updateResult.count} report card comment(s) for administrative approval.`,
    };
  }

  /**
   * Edit comment narrative (Teacher or Admin review workflow).
   */
  async updateComment(
    authUser: any,
    commentId: string,
    schoolId: string,
    dto: UpdateReportCardCommentDto
  ) {
    const comment = await db.studentReportCardComment.findUnique({
      where: { id: commentId },
    });
    if (!comment || comment.schoolId !== schoolId) {
      throw new NotFoundException("Report card comment not found");
    }

    const auth = await this.authorizeCaller(authUser, schoolId, {
      classId: comment.classId,
      classArmId: comment.classArmId || undefined,
      studentId: comment.studentId,
    });

    if (auth.role === "STUDENT" || auth.role === "GUARDIAN") {
      throw new ForbiddenException("Students and guardians cannot modify comments");
    }

    if (comment.status === ReportCardCommentStatus.APPROVED && auth.role === "TEACHER") {
      throw new ConflictException({
        code: "COMMENT_LOCKED",
        message: "Cannot modify approved report card comments. Approved remarks are locked.",
      });
    }

    if (dto.status === ReportCardCommentStatus.SUBMITTED && auth.role === "TEACHER" && auth.teacherRole !== "PRIMARY") {
      throw new ForbiddenException({
        code: "PRIMARY_TEACHER_REQUIRED",
        message: "Only primary assigned teachers can submit remarks for review/approval.",
      });
    }

    const updated = await db.studentReportCardComment.update({
      where: { id: commentId },
      data: {
        commentText: dto.commentText,
        recommendation: dto.recommendation !== undefined ? dto.recommendation : comment.recommendation,
        status: dto.status || comment.status,
        isEdited: true,
        authorUserId: auth.user.id,
      },
    });

    return updated;
  }

  /**
   * Formally approve comment (School Admin or authorized authority).
   */
  async approveComment(authUser: any, commentId: string, schoolId: string) {
    const comment = await db.studentReportCardComment.findUnique({
      where: { id: commentId },
    });
    if (!comment || comment.schoolId !== schoolId) {
      throw new NotFoundException("Report card comment not found");
    }

    const auth = await this.authorizeCaller(authUser, schoolId, {
      classId: comment.classId,
      classArmId: comment.classArmId || undefined,
      studentId: comment.studentId,
    });

    if (auth.role !== "ADMIN" && auth.role !== "SUPER_ADMIN") {
      throw new ForbiddenException({
        code: "ADMINISTRATIVE_AUTHORITY_REQUIRED",
        message: "Only administrators can formally approve report card performance comments.",
      });
    }

    // 1. Guard against approving a stale comment
    if (comment.isStale) {
      throw new BadRequestException({
        code: "COMMENT_IS_STALE",
        message: "Cannot approve a stale comment. Re-evaluate or regenerate the comment against current results before approval.",
      });
    }

    // 2. Guard against approving comments for students with incomplete or unpublished results
    const enrollment = await db.studentEnrollment.findFirst({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: comment.academicYearId,
        studentId: comment.studentId,
        classId: comment.classId,
      },
    });

    if (!enrollment) {
      throw new BadRequestException({
        code: "ENROLLMENT_NOT_FOUND",
        message: "Cannot approve comment: Student enrollment record not found.",
      });
    }

    const subjectResults = await db.subjectResult.findMany({
      where: {
        tenantId: auth.tenantId,
        schoolId: auth.schoolId,
        academicYearId: comment.academicYearId,
        termId: comment.termId,
        enrollmentId: enrollment.id,
      },
    });

    if (subjectResults.length === 0) {
      throw new BadRequestException({
        code: "NO_ACADEMIC_RESULTS",
        message: "Cannot approve performance comments when no academic results exist for this student.",
      });
    }

    const hasIncomplete = subjectResults.some((sr) => sr.isIncomplete || sr.totalScore === null);
    if (hasIncomplete) {
      throw new BadRequestException({
        code: "INCOMPLETE_RESULTS",
        message: "Cannot formally approve performance comments while academic results for this student remain incomplete.",
      });
    }

    const hasUnpublished = subjectResults.some((sr) => sr.status !== ResultStatus.PUBLISHED);
    if (hasUnpublished) {
      throw new BadRequestException({
        code: "UNPUBLISHED_RESULTS",
        message: "Cannot formally approve performance comments while academic results for this student remain unpublished.",
      });
    }

    const approved = await db.studentReportCardComment.update({
      where: { id: commentId },
      data: {
        status: ReportCardCommentStatus.APPROVED,
        approverUserId: auth.user.id,
        approvedAt: new Date(),
        isStale: false,
        staleReason: null,
      },
    });

    return approved;
  }

  /**
   * Hook for TeacherGradebookService / Historical Correction to invalidate comments when scores change post-generation.
   */
  async invalidateCommentsForScoreChange(
    tx: any,
    params: {
      tenantId: string;
      schoolId: string;
      academicYearId: string;
      termId: string;
      studentId: string;
      subjectName: string;
      oldScore: number;
      newScore: number;
    }
  ) {
    const { tenantId, schoolId, academicYearId, termId, studentId, subjectName, oldScore, newScore } = params;

    const existing = await tx.studentReportCardComment.findUnique({
      where: {
        tenantId_schoolId_academicYearId_termId_studentId: {
          tenantId,
          schoolId,
          academicYearId,
          termId,
          studentId,
        },
      },
    });

    if (existing) {
      await tx.studentReportCardComment.update({
        where: { id: existing.id },
        data: {
          isStale: true,
          status: ReportCardCommentStatus.NEEDS_REVISION,
          staleReason: `Historical score correction in ${subjectName} (${oldScore} -> ${newScore}) requires comment re-evaluation.`,
        },
      });
    }
  }
}

