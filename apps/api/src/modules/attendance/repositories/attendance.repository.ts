import { Injectable } from "@nestjs/common";
import {
  db,
  Prisma,
  AttendanceRegisterStatus,
  AttendanceStatus,
  AttendanceAuditAction,
  AttendanceExcusedPolicy,
} from "@schoolos/database";

@Injectable()
export class AttendanceRepository {
  readonly client = db;

  /**
   * Find a single register by ID within tenant and school boundary.
   */
  async findRegisterById(tenantId: string, schoolId: string, registerId: string) {
    const whereClause: any = {
      id: registerId,
      schoolId,
    };
    if (tenantId) {
      whereClause.tenantId = tenantId;
    }
    return this.client.attendanceRegister.findFirst({
      where: whereClause,
      include: {
        academicYear: true,
        term: true,
        class: true,
        classArm: true,
        campus: true,
        records: {
          include: {
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                middleName: true,
                studentNumber: true,
                gender: true,
              },
            },
            enrollment: {
              select: {
                id: true,
                status: true,
                enrollmentDate: true,
                exitDate: true,
                classArmId: true,
                campusId: true,
              },
            },
          },
          orderBy: [
            { student: { lastName: "asc" } },
            { student: { firstName: "asc" } },
          ],
        },
        auditLogs: {
          orderBy: { createdAt: "desc" },
          take: 50,
        },
      },
    });
  }

  /**
   * Find a register by cohort parameters and calendar date.
   */
  async findRegisterByCohortDate(params: {
    tenantId: string;
    schoolId: string;
    classId: string;
    classArmId?: string | null;
    campusId?: string | null;
    date: Date;
  }) {
    return this.client.attendanceRegister.findFirst({
      where: {
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        classId: params.classId,
        classArmId: params.classArmId ?? null,
        campusId: params.campusId ?? null,
        date: params.date,
      },
      include: {
        records: true,
      },
    });
  }

  /**
   * Acquire a row-level exclusive lock on an AttendanceRegister row.
   */
  async lockRegister(tx: Prisma.TransactionClient, tenantId: string, schoolId: string, registerId: string) {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        tenantId: string;
        schoolId: string;
        campusId: string | null;
        academicYearId: string;
        termId: string;
        classId: string;
        classArmId: string | null;
        date: Date;
        status: AttendanceRegisterStatus;
        isFinalized: boolean;
      }>
    >`
      SELECT "id", "tenantId", "schoolId", "campusId", "academicYearId", "termId", "classId", "classArmId", "date", "status", "isFinalized"
      FROM "att_registers"
      WHERE "tenantId" = ${tenantId}
        AND "schoolId" = ${schoolId}
        AND "id" = ${registerId}
      FOR UPDATE
    `;
    return rows[0] || null;
  }

  /**
   * List registers with filters and pagination.
   */
  async listRegisters(params: {
    tenantId: string;
    schoolId: string;
    academicYearId?: string;
    termId?: string;
    classId?: string;
    classArmId?: string;
    campusId?: string;
    status?: AttendanceRegisterStatus;
    startDate?: Date;
    endDate?: Date;
    allowedClassIds?: string[];
    skip: number;
    take: number;
  }) {
    const where: Prisma.AttendanceRegisterWhereInput = {
      tenantId: params.tenantId,
      schoolId: params.schoolId,
      ...(params.academicYearId ? { academicYearId: params.academicYearId } : {}),
      ...(params.termId ? { termId: params.termId } : {}),
      ...(params.classId ? { classId: params.classId } : {}),
      ...(params.classArmId ? { classArmId: params.classArmId } : {}),
      ...(params.campusId ? { campusId: params.campusId } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.allowedClassIds ? { classId: { in: params.allowedClassIds } } : {}),
      ...(params.startDate || params.endDate
        ? {
            date: {
              ...(params.startDate ? { gte: params.startDate } : {}),
              ...(params.endDate ? { lte: params.endDate } : {}),
            },
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      this.client.attendanceRegister.count({ where }),
      this.client.attendanceRegister.findMany({
        where,
        include: {
          class: true,
          classArm: true,
          campus: true,
          academicYear: true,
          term: true,
          records: {
            select: {
              status: true,
            },
          },
        },
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        skip: params.skip,
        take: params.take,
      }),
    ]);

    // Aggregate summary counts for each register
    const formatted = items.map((reg) => {
      let presentCount = 0;
      let absentCount = 0;
      let lateCount = 0;
      let excusedCount = 0;
      let unmarkedCount = 0;

      for (const rec of reg.records) {
        if (rec.status === AttendanceStatus.PRESENT) presentCount++;
        else if (rec.status === AttendanceStatus.ABSENT) absentCount++;
        else if (rec.status === AttendanceStatus.LATE) lateCount++;
        else if (rec.status === AttendanceStatus.EXCUSED) excusedCount++;
        else if (rec.status === AttendanceStatus.UNMARKED) unmarkedCount++;
      }

      const totalStudents = reg.records.length;
      const { records, ...rest } = reg;
      return {
        ...rest,
        totalStudents,
        presentCount,
        absentCount,
        lateCount,
        excusedCount,
        unmarkedCount,
      };
    });

    return { total, skip: params.skip, take: params.take, items: formatted };
  }

  /**
   * Find school attendance policy.
   */
  async findSchoolPolicy(tenantId: string, schoolId: string, client?: Prisma.TransactionClient | typeof db) {
    return (client || this.client).attendanceSchoolPolicy.findFirst({
      where: { tenantId, schoolId },
    });
  }

  /**
   * Upsert school attendance policy.
   */
  async upsertSchoolPolicy(params: {
    tenantId: string;
    schoolId: string;
    excusedPolicy: AttendanceExcusedPolicy;
    updatedByUserId?: string;
  }) {
    return this.client.attendanceSchoolPolicy.upsert({
      where: {
        tenantId_schoolId: {
          tenantId: params.tenantId,
          schoolId: params.schoolId,
        },
      },
      create: {
        tenantId: params.tenantId,
        schoolId: params.schoolId,
        excusedPolicy: params.excusedPolicy,
        updatedByUserId: params.updatedByUserId,
      },
      update: {
        excusedPolicy: params.excusedPolicy,
        updatedByUserId: params.updatedByUserId,
      },
    });
  }

  /**
   * Query student attendance history across registers.
   */
  async findStudentAttendanceHistory(params: {
    tenantId: string;
    schoolId: string;
    studentId: string;
    academicYearId?: string;
    termId?: string;
    startDate?: Date;
    endDate?: Date;
    onlyFinalized?: boolean;
    skip: number;
    take: number;
  }) {
    const where: Prisma.AttendanceRecordWhereInput = {
      tenantId: params.tenantId,
      schoolId: params.schoolId,
      studentId: params.studentId,
      register: {
        ...(params.onlyFinalized ? { isFinalized: true } : {}),
        ...(params.academicYearId ? { academicYearId: params.academicYearId } : {}),
        ...(params.termId ? { termId: params.termId } : {}),
        ...(params.startDate || params.endDate
          ? {
              date: {
                ...(params.startDate ? { gte: params.startDate } : {}),
                ...(params.endDate ? { lte: params.endDate } : {}),
              },
            }
          : {}),
      },
    };

    const [total, records] = await Promise.all([
      this.client.attendanceRecord.count({ where }),
      this.client.attendanceRecord.findMany({
        where,
        include: {
          register: {
            select: {
              id: true,
              date: true,
              status: true,
              isFinalized: true,
              class: { select: { id: true, name: true } },
              classArm: { select: { id: true, name: true } },
              campus: { select: { id: true, name: true } },
              academicYear: { select: { id: true, name: true } },
              term: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: [{ register: { date: "desc" } }, { createdAt: "desc" }],
        skip: params.skip,
        take: params.take,
      }),
    ]);

    return { total, skip: params.skip, take: params.take, records };
  }
}

