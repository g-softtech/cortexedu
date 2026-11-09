import { Injectable, NotFoundException } from "@nestjs/common";
import {
  db,
  AttendanceStatus,
  AttendanceRegisterStatus,
  AttendanceExcusedPolicy,
  EnrollmentStatus,
} from "@schoolos/database";
import { AttendanceRepository } from "../repositories/attendance.repository.js";
import { AttendanceRosterService } from "./attendance-roster.service.js";

export interface StudentAttendanceSummary {
  isRecorded: boolean;
  daysPresent: number;
  daysAbsent: number;
  daysLate: number;
  daysExcused: number;
  daysUnmarked: number;
  totalEligibleSessions: number;
  totalRecordedDays: number;
  attendancePercentage: number | null;
  policyApplied: AttendanceExcusedPolicy;
  calculationBasis: string;
  display: string;
}

export interface CohortAttendanceSummary {
  schoolId: string;
  academicYearId: string;
  termId: string;
  classId: string;
  classArmId: string | null;
  campusId: string | null;
  totalFinalizedRegisters: number;
  totalEnrolledStudents: number;
  evaluatedStudentsCount: number;
  cohortAttendancePercentage: number | null;
  policyApplied: AttendanceExcusedPolicy;
  totals: {
    present: number;
    absent: number;
    late: number;
    excused: number;
  };
  students: Array<{
    studentId: string;
    studentNumber: string;
    firstName: string;
    lastName: string;
    summary: StudentAttendanceSummary;
  }>;
}

export interface SchoolAttendanceSummary {
  schoolId: string;
  academicYearId: string;
  termId: string;
  campusId: string | null;
  totalFinalizedRegisters: number;
  totalClassesEvaluated: number;
  overallAttendancePercentage: number | null;
  policyApplied: AttendanceExcusedPolicy;
  totals: {
    present: number;
    absent: number;
    late: number;
    excused: number;
  };
  classBreakdowns: Array<{
    classId: string;
    className: string;
    classArmId: string | null;
    classArmName: string | null;
    finalizedRegistersCount: number;
    attendancePercentage: number | null;
    totals: {
      present: number;
      absent: number;
      late: number;
      excused: number;
    };
  }>;
}

@Injectable()
export class AttendanceAnalyticsService {
  constructor(
    private readonly repo: AttendanceRepository,
    private readonly rosterService: AttendanceRosterService,
  ) {}

  /**
   * Calculates official attendance metrics for an individual student in an academic term.
   * CRITICAL RULE: Only FINALIZED attendance registers contribute to official metrics.
   */
  async calculateStudentTermAttendance(params: {
    tenantId: string;
    schoolId: string;
    studentId: string;
    academicYearId: string;
    termId: string;
    enrollmentId?: string;
    campusId?: string;
    classId?: string;
    classArmId?: string | null;
  }): Promise<StudentAttendanceSummary> {
    // 1. Resolve school attendance policy (defaults to EXCLUDE_FROM_DENOMINATOR)
    const policyRecord = await this.repo.findSchoolPolicy(params.tenantId, params.schoolId);
    const policy = policyRecord?.excusedPolicy || AttendanceExcusedPolicy.EXCLUDE_FROM_DENOMINATOR;

    // 2. Resolve student enrollment context
    const enrollments = await db.studentEnrollment.findMany({
      where: {
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        studentId: params.studentId,
        academicYearId: params.academicYearId,
        ...(params.enrollmentId ? { id: params.enrollmentId } : {}),
      },
      orderBy: [{ createdAt: "desc" }],
    });

    const enrollment =
      enrollments.find((e) => e.status === EnrollmentStatus.ACTIVE) || enrollments[0];

    if (!enrollment) {
      return {
        isRecorded: false,
        daysPresent: 0,
        daysAbsent: 0,
        daysLate: 0,
        daysExcused: 0,
        daysUnmarked: 0,
        totalEligibleSessions: 0,
        totalRecordedDays: 0,
        attendancePercentage: null,
        policyApplied: policy,
        calculationBasis: "No enrollment found for student in specified academic session.",
        display: "N/A — Not Recorded",
      };
    }

    const enrollmentDate = this.rosterService.normalizeDate(enrollment.enrollmentDate);
    const exitDate = enrollment.exitDate ? this.rosterService.normalizeDate(enrollment.exitDate) : null;

    // 3. Find finalized registers for this academic term and cohort
    const registers = await db.attendanceRegister.findMany({
      where: {
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        academicYearId: params.academicYearId,
        termId: params.termId,
        isFinalized: true,
        status: AttendanceRegisterStatus.FINALIZED,
        classId: params.classId || enrollment.classId,
        ...(params.classArmId !== undefined
          ? { classArmId: params.classArmId }
          : enrollment.classArmId
          ? { classArmId: enrollment.classArmId }
          : {}),
        ...(params.campusId
          ? { campusId: params.campusId }
          : enrollment.campusId
          ? { campusId: enrollment.campusId }
          : {}),
      },
      select: {
        id: true,
        date: true,
      },
    });

    // Filter registers within the student's temporal eligibility window
    const eligibleRegisterIds: string[] = [];
    for (const reg of registers) {
      const regDate = this.rosterService.normalizeDate(reg.date);
      if (regDate < enrollmentDate) continue;
      if (exitDate && regDate > exitDate) continue;
      eligibleRegisterIds.push(reg.id);
    }

    if (eligibleRegisterIds.length === 0) {
      return {
        isRecorded: false,
        daysPresent: 0,
        daysAbsent: 0,
        daysLate: 0,
        daysExcused: 0,
        daysUnmarked: 0,
        totalEligibleSessions: 0,
        totalRecordedDays: 0,
        attendancePercentage: null,
        policyApplied: policy,
        calculationBasis: "No finalized attendance registers exist during the student's enrollment period.",
        display: "N/A — Not Recorded",
      };
    }

    // 4. Fetch attendance records for this student across eligible finalized registers
    const records = await db.attendanceRecord.findMany({
      where: {
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        studentId: params.studentId,
        registerId: { in: eligibleRegisterIds },
      },
      select: {
        status: true,
      },
    });

    let daysPresent = 0;
    let daysAbsent = 0;
    let daysLate = 0;
    let daysExcused = 0;
    let daysUnmarked = 0;

    for (const rec of records) {
      if (rec.status === AttendanceStatus.PRESENT) daysPresent++;
      else if (rec.status === AttendanceStatus.ABSENT) daysAbsent++;
      else if (rec.status === AttendanceStatus.LATE) daysLate++;
      else if (rec.status === AttendanceStatus.EXCUSED) daysExcused++;
      else if (rec.status === AttendanceStatus.UNMARKED) daysUnmarked++;
    }

    const totalEvaluatedDays = daysPresent + daysLate + daysAbsent + daysExcused;
    const totalRecordedDays = totalEvaluatedDays + daysUnmarked;

    if (totalEvaluatedDays === 0) {
      return {
        isRecorded: false,
        daysPresent: 0,
        daysAbsent: 0,
        daysLate: 0,
        daysExcused: 0,
        daysUnmarked,
        totalEligibleSessions: eligibleRegisterIds.length,
        totalRecordedDays: 0,
        attendancePercentage: null,
        policyApplied: policy,
        calculationBasis: "No evaluated attendance entries recorded for this student.",
        display: "N/A — Not Recorded",
      };
    }

    // 5. Compute attendance rate and display string based on policy
    let percentage: number;
    let calculationBasis: string;
    let display: string;

    switch (policy) {
      case AttendanceExcusedPolicy.EXCLUDE_FROM_DENOMINATOR: {
        const netAttended = daysPresent + daysLate;
        const denominator = daysPresent + daysLate + daysAbsent;
        if (denominator === 0) {
          percentage = daysExcused > 0 ? 100.0 : 0.0;
        } else {
          percentage = Math.round((netAttended / denominator) * 10000) / 100;
        }
        calculationBasis =
          "Excludes excused absences from denominator: (Present + Late) / (Present + Late + Absent) * 100";
        display = `${netAttended} / ${denominator} Net Days (${percentage.toFixed(1)}%)`;
        break;
      }

      case AttendanceExcusedPolicy.COUNT_AS_PRESENT: {
        const attended = daysPresent + daysLate + daysExcused;
        const denominator = daysPresent + daysLate + daysAbsent + daysExcused;
        if (denominator === 0) {
          percentage = 0.0;
        } else {
          percentage = Math.round((attended / denominator) * 10000) / 100;
        }
        calculationBasis =
          "Counts excused absences as attended: (Present + Late + Excused) / Total Evaluated * 100";
        display = `${attended} / ${denominator} Days (${percentage.toFixed(1)}%)`;
        break;
      }

      case AttendanceExcusedPolicy.COUNT_AS_ABSENT: {
        const attended = daysPresent + daysLate;
        const denominator = daysPresent + daysLate + daysAbsent + daysExcused;
        if (denominator === 0) {
          percentage = 0.0;
        } else {
          percentage = Math.round((attended / denominator) * 10000) / 100;
        }
        calculationBasis =
          "Counts excused absences as absent: (Present + Late) / Total Evaluated * 100";
        display = `${attended} / ${denominator} Days (${percentage.toFixed(1)}%)`;
        break;
      }
    }

    return {
      isRecorded: true,
      daysPresent,
      daysAbsent,
      daysLate,
      daysExcused,
      daysUnmarked,
      totalEligibleSessions: eligibleRegisterIds.length,
      totalRecordedDays,
      attendancePercentage: percentage,
      policyApplied: policy,
      calculationBasis,
      display,
    };
  }

  /**
   * Calculates cohort-level attendance summaries across all enrolled students in a class or arm.
   */
  async calculateCohortAttendanceSummary(params: {
    tenantId: string;
    schoolId: string;
    academicYearId: string;
    termId: string;
    classId: string;
    classArmId?: string | null;
    campusId?: string | null;
  }): Promise<CohortAttendanceSummary> {
    const policyRecord = await this.repo.findSchoolPolicy(params.tenantId, params.schoolId);
    const policy = policyRecord?.excusedPolicy || AttendanceExcusedPolicy.EXCLUDE_FROM_DENOMINATOR;

    // 1. Fetch finalized registers count
    const finalizedRegisters = await db.attendanceRegister.findMany({
      where: {
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        academicYearId: params.academicYearId,
        termId: params.termId,
        classId: params.classId,
        ...(params.classArmId !== undefined && params.classArmId !== null
          ? { classArmId: params.classArmId }
          : {}),
        ...(params.campusId !== undefined && params.campusId !== null
          ? { campusId: params.campusId }
          : {}),
        isFinalized: true,
        status: AttendanceRegisterStatus.FINALIZED,
      },
      select: { id: true },
    });

    // 2. Fetch all enrolled students in this cohort
    const enrollments = await db.studentEnrollment.findMany({
      where: {
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        academicYearId: params.academicYearId,
        classId: params.classId,
        ...(params.classArmId !== undefined && params.classArmId !== null
          ? { classArmId: params.classArmId }
          : {}),
        ...(params.campusId !== undefined && params.campusId !== null
          ? { campusId: params.campusId }
          : {}),
        status: {
          in: [
            EnrollmentStatus.ACTIVE,
            EnrollmentStatus.TRANSFERRED,
            EnrollmentStatus.COMPLETED,
            EnrollmentStatus.PROMOTED,
            EnrollmentStatus.WITHDRAWN,
          ],
        },
      },
      include: {
        student: {
          select: {
            id: true,
            studentNumber: true,
            firstName: true,
            lastName: true,
          },
        },
      },
      orderBy: [
        { student: { lastName: "asc" } },
        { student: { firstName: "asc" } },
      ],
    });

    let totalPresent = 0;
    let totalAbsent = 0;
    let totalLate = 0;
    let totalExcused = 0;
    let evaluatedStudentsCount = 0;
    let percentageSum = 0;

    const studentSummaries: Array<{
      studentId: string;
      studentNumber: string;
      firstName: string;
      lastName: string;
      summary: StudentAttendanceSummary;
    }> = [];

    for (const enrollment of enrollments) {
      const summary = await this.calculateStudentTermAttendance({
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        studentId: enrollment.student.id,
        academicYearId: params.academicYearId,
        termId: params.termId,
        enrollmentId: enrollment.id,
        campusId: enrollment.campusId,
        classId: enrollment.classId,
        classArmId: enrollment.classArmId,
      });

      if (summary.isRecorded && summary.attendancePercentage !== null) {
        evaluatedStudentsCount++;
        percentageSum += summary.attendancePercentage;
        totalPresent += summary.daysPresent;
        totalAbsent += summary.daysAbsent;
        totalLate += summary.daysLate;
        totalExcused += summary.daysExcused;
      }

      studentSummaries.push({
        studentId: enrollment.student.id,
        studentNumber: enrollment.student.studentNumber,
        firstName: enrollment.student.firstName,
        lastName: enrollment.student.lastName,
        summary,
      });
    }

    const cohortAttendancePercentage =
      evaluatedStudentsCount > 0
        ? Math.round((percentageSum / evaluatedStudentsCount) * 100) / 100
        : null;

    return {
      schoolId: params.schoolId,
      academicYearId: params.academicYearId,
      termId: params.termId,
      classId: params.classId,
      classArmId: params.classArmId ?? null,
      campusId: params.campusId ?? null,
      totalFinalizedRegisters: finalizedRegisters.length,
      totalEnrolledStudents: enrollments.length,
      evaluatedStudentsCount,
      cohortAttendancePercentage,
      policyApplied: policy,
      totals: {
        present: totalPresent,
        absent: totalAbsent,
        late: totalLate,
        excused: totalExcused,
      },
      students: studentSummaries,
    };
  }

  /**
   * Calculates school and campus-wide attendance summaries across classes.
   */
  async calculateSchoolAttendanceSummary(params: {
    tenantId: string;
    schoolId: string;
    academicYearId: string;
    termId: string;
    campusId?: string;
  }): Promise<SchoolAttendanceSummary> {
    const policyRecord = await this.repo.findSchoolPolicy(params.tenantId, params.schoolId);
    const policy = policyRecord?.excusedPolicy || AttendanceExcusedPolicy.EXCLUDE_FROM_DENOMINATOR;

    // 1. Fetch all classes in this school (and campus if specified)
    const classes = await db.class.findMany({
      where: {
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        status: "ACTIVE",
      },
      include: {
        arms: {
          where: {
            status: "ACTIVE",
            ...(params.campusId ? { campusId: params.campusId } : {}),
          },
        },
      },
      orderBy: { displayOrder: "asc" },
    });

    const classBreakdowns: SchoolAttendanceSummary["classBreakdowns"] = [];

    let overallPresent = 0;
    let overallAbsent = 0;
    let overallLate = 0;
    let overallExcused = 0;
    let totalRegistersCount = 0;
    let classesWithEvaluatedCount = 0;
    let totalPercentageSum = 0;

    for (const cls of classes) {
      if (cls.arms.length > 0) {
        for (const arm of cls.arms) {
          const cohortSummary = await this.calculateCohortAttendanceSummary({
            tenantId: params.tenantId,
            schoolId: params.schoolId,
            academicYearId: params.academicYearId,
            termId: params.termId,
            classId: cls.id,
            classArmId: arm.id,
            campusId: arm.campusId,
          });

          totalRegistersCount += cohortSummary.totalFinalizedRegisters;
          overallPresent += cohortSummary.totals.present;
          overallAbsent += cohortSummary.totals.absent;
          overallLate += cohortSummary.totals.late;
          overallExcused += cohortSummary.totals.excused;

          if (cohortSummary.cohortAttendancePercentage !== null) {
            classesWithEvaluatedCount++;
            totalPercentageSum += cohortSummary.cohortAttendancePercentage;
          }

          classBreakdowns.push({
            classId: cls.id,
            className: cls.name,
            classArmId: arm.id,
            classArmName: arm.name,
            finalizedRegistersCount: cohortSummary.totalFinalizedRegisters,
            attendancePercentage: cohortSummary.cohortAttendancePercentage,
            totals: cohortSummary.totals,
          });
        }
      } else {
        const cohortSummary = await this.calculateCohortAttendanceSummary({
          tenantId: params.tenantId,
          schoolId: params.schoolId,
          academicYearId: params.academicYearId,
          termId: params.termId,
          classId: cls.id,
          classArmId: null,
          campusId: params.campusId || null,
        });

        totalRegistersCount += cohortSummary.totalFinalizedRegisters;
        overallPresent += cohortSummary.totals.present;
        overallAbsent += cohortSummary.totals.absent;
        overallLate += cohortSummary.totals.late;
        overallExcused += cohortSummary.totals.excused;

        if (cohortSummary.cohortAttendancePercentage !== null) {
          classesWithEvaluatedCount++;
          totalPercentageSum += cohortSummary.cohortAttendancePercentage;
        }

        classBreakdowns.push({
          classId: cls.id,
          className: cls.name,
          classArmId: null,
          classArmName: null,
          finalizedRegistersCount: cohortSummary.totalFinalizedRegisters,
          attendancePercentage: cohortSummary.cohortAttendancePercentage,
          totals: cohortSummary.totals,
        });
      }
    }

    const overallAttendancePercentage =
      classesWithEvaluatedCount > 0
        ? Math.round((totalPercentageSum / classesWithEvaluatedCount) * 100) / 100
        : null;

    return {
      schoolId: params.schoolId,
      academicYearId: params.academicYearId,
      termId: params.termId,
      campusId: params.campusId || null,
      totalFinalizedRegisters: totalRegistersCount,
      totalClassesEvaluated: classesWithEvaluatedCount,
      overallAttendancePercentage,
      policyApplied: policy,
      totals: {
        present: overallPresent,
        absent: overallAbsent,
        late: overallLate,
        excused: overallExcused,
      },
      classBreakdowns,
    };
  }
}
