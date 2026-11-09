import { Injectable } from "@nestjs/common";
import { db, EnrollmentStatus } from "@schoolos/database";

export interface EligibleStudentItem {
  studentId: string;
  enrollmentId: string;
  admissionNumber: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  gender: string;
  classArmId?: string | null;
  campusId: string;
  enrollmentStatus: EnrollmentStatus;
  enrollmentDate: Date;
  exitDate?: Date | null;
}

@Injectable()
export class AttendanceRosterService {
  readonly client = db;

  /**
   * Normalize any date or date-string to UTC midnight Date.
   */
  normalizeDate(dateInput: string | Date): Date {
    if (typeof dateInput === "string") {
      const match = dateInput.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!match) {
        throw new Error(`Invalid calendar date string format: ${dateInput}. Expected YYYY-MM-DD.`);
      }
      return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    }
    return new Date(Date.UTC(dateInput.getUTCFullYear(), dateInput.getUTCMonth(), dateInput.getUTCDate()));
  }

  /**
   * Resolves the authoritative list of eligible students from StudentEnrollment
   * for the given cohort on the specified attendance date.
   */
  async getEligibleStudents(params: {
    tenantId: string;
    schoolId: string;
    academicYearId: string;
    classId: string;
    classArmId?: string | null;
    campusId?: string | null;
    date: Date;
  }): Promise<EligibleStudentItem[]> {
    const targetDate = this.normalizeDate(params.date);
    const endOfTargetDay = new Date(targetDate.getTime() + 86400000 - 1);

    // Query enrollments matching the academic and cohort scope
    const enrollments = await this.client.studentEnrollment.findMany({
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
        // Enrollment must have commenced on or before the end of the attendance day
        enrollmentDate: { lte: endOfTargetDay },
      },
      include: {
        student: {
          select: {
            id: true,
            studentNumber: true,
            firstName: true,
            lastName: true,
            middleName: true,
            gender: true,
          },
        },
      },
      orderBy: [
        { student: { lastName: "asc" } },
        { student: { firstName: "asc" } },
      ],
    });

    // Evaluate exit date filter
    const eligible: EligibleStudentItem[] = [];
    for (const enrollment of enrollments) {
      if (enrollment.exitDate) {
        const exitDay = this.normalizeDate(enrollment.exitDate);
        // If the student exited prior to the target calendar day, they are not eligible on targetDate
        if (targetDate > exitDay) {
          continue;
        }
      }

      eligible.push({
        studentId: enrollment.student.id,
        enrollmentId: enrollment.id,
        admissionNumber: enrollment.student.studentNumber,
        firstName: enrollment.student.firstName,
        lastName: enrollment.student.lastName,
        middleName: enrollment.student.middleName,
        gender: enrollment.student.gender,
        classArmId: enrollment.classArmId,
        campusId: enrollment.campusId,
        enrollmentStatus: enrollment.status,
        enrollmentDate: enrollment.enrollmentDate,
        exitDate: enrollment.exitDate,
      });
    }

    return eligible;
  }
}

