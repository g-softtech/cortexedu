import { Injectable } from "@nestjs/common";
import { db, StudentStatus, Gender, GuardianRelationship } from "@schoolos/database";

@Injectable()
export class StudentsRepository {
  /**
   * Concurrency-safe atomic student number generator using school_sequences
   */
  async generateStudentNumber(
    tenantId: string,
    schoolId: string,
    schoolCode: string,
    year: number,
  ): Promise<string> {
    const prefix = "STUDENT";
    const result: any = await db.$queryRaw`
      INSERT INTO "school_sequences" ("id", "tenantId", "schoolId", "prefix", "year", "currentValue", "createdAt", "updatedAt")
      VALUES (gen_random_uuid(), ${tenantId}, ${schoolId}, ${prefix}, ${year}, 1, NOW(), NOW())
      ON CONFLICT ("schoolId", "prefix", "year")
      DO UPDATE SET "currentValue" = "school_sequences"."currentValue" + 1, "updatedAt" = NOW()
      RETURNING "currentValue";
    `;

    const seqVal = result[0].currentValue;
    return `${schoolCode}/${year}/${String(seqVal).padStart(4, "0")}`;
  }

  async createStudent(tenantId: string, schoolId: string, studentNumber: string, data: any) {
    return db.student.create({
      data: {
        tenantId,
        schoolId,
        studentNumber,
        firstName: data.firstName,
        lastName: data.lastName,
        middleName: data.middleName || null,
        gender: data.gender || Gender.MALE,
        dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : null,
        admissionDate: data.admissionDate ? new Date(data.admissionDate) : new Date(),
        nationality: data.nationality || null,
        currentCampusId: data.currentCampusId || null,
        status: StudentStatus.ACTIVE,
      },
      include: {
        currentCampus: true,
      },
    });
  }

  async findStudents(filter: {
    tenantId: string;
    schoolId: string;
    campusId?: string;
    status?: StudentStatus;
    search?: string;
    skip: number;
    take: number;
  }) {
    const where: any = {
      tenantId: filter.tenantId,
      schoolId: filter.schoolId,
    };

    if (filter.campusId) {
      where.currentCampusId = filter.campusId;
    }

    if (filter.status) {
      where.status = filter.status;
    }

    if (filter.search && filter.search.trim()) {
      const q = filter.search.trim();
      where.OR = [
        { firstName: { contains: q, mode: "insensitive" } },
        { lastName: { contains: q, mode: "insensitive" } },
        { middleName: { contains: q, mode: "insensitive" } },
        { studentNumber: { contains: q, mode: "insensitive" } },
      ];
    }

    const [total, items] = await Promise.all([
      db.student.count({ where }),
      db.student.findMany({
        where,
        skip: filter.skip,
        take: filter.take,
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
        include: {
          currentCampus: true,
          guardians: {
            include: {
              guardian: true,
            },
          },
        },
      }),
    ]);

    return { total, items };
  }

  async findStudentById(studentId: string, schoolId: string) {
    return db.student.findFirst({
      where: {
        id: studentId,
        schoolId,
      },
      include: {
        currentCampus: true,
        guardians: {
          include: {
            guardian: true,
          },
          orderBy: { isPrimary: "desc" },
        },
      },
    });
  }

  async updateStudent(studentId: string, schoolId: string, data: any) {
    const updateData: any = {};
    if (data.firstName !== undefined) updateData.firstName = data.firstName;
    if (data.lastName !== undefined) updateData.lastName = data.lastName;
    if (data.middleName !== undefined) updateData.middleName = data.middleName;
    if (data.gender !== undefined) updateData.gender = data.gender;
    if (data.dateOfBirth !== undefined) updateData.dateOfBirth = data.dateOfBirth ? new Date(data.dateOfBirth) : null;
    if (data.admissionDate !== undefined) updateData.admissionDate = new Date(data.admissionDate);
    if (data.nationality !== undefined) updateData.nationality = data.nationality;
    if (data.status !== undefined) updateData.status = data.status;
    if (data.currentCampusId !== undefined) updateData.currentCampusId = data.currentCampusId || null;

    return db.student.update({
      where: { id: studentId },
      data: updateData,
      include: {
        currentCampus: true,
      },
    });
  }

  // GUARDIAN REPOSITORY METHODS
  async findGuardians(tenantId: string, search?: string, skip = 0, take = 50) {
    const where: any = { tenantId };
    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { firstName: { contains: q, mode: "insensitive" } },
        { lastName: { contains: q, mode: "insensitive" } },
        { phone: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
      ];
    }

    const [total, items] = await Promise.all([
      db.guardian.count({ where }),
      db.guardian.findMany({
        where,
        skip,
        take,
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
        include: {
          students: {
            include: {
              student: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  studentNumber: true,
                  schoolId: true,
                },
              },
            },
          },
        },
      }),
    ]);

    return { total, items };
  }

  async findGuardianDuplicate(tenantId: string, firstName: string, lastName: string, phone?: string, email?: string) {
    const conditions: any[] = [];
    if (phone && phone.trim()) {
      conditions.push({
        firstName: { equals: firstName.trim(), mode: "insensitive" },
        lastName: { equals: lastName.trim(), mode: "insensitive" },
        phone: { equals: phone.trim(), mode: "insensitive" },
      });
    }
    if (email && email.trim()) {
      conditions.push({
        firstName: { equals: firstName.trim(), mode: "insensitive" },
        lastName: { equals: lastName.trim(), mode: "insensitive" },
        email: { equals: email.trim(), mode: "insensitive" },
      });
    }

    if (conditions.length === 0) return null;

    return db.guardian.findFirst({
      where: {
        tenantId,
        OR: conditions,
      },
    });
  }

  async createGuardian(tenantId: string, data: any) {
    return db.guardian.create({
      data: {
        tenantId,
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        email: data.email ? data.email.trim() : null,
        phone: data.phone ? data.phone.trim() : null,
        address: data.address ? data.address.trim() : null,
        occupation: data.occupation ? data.occupation.trim() : null,
      },
    });
  }

  async linkGuardian(
    tenantId: string,
    studentId: string,
    guardianId: string,
    data: { relationship: GuardianRelationship; isPrimary?: boolean; isEmergencyContact?: boolean },
  ) {
    return db.$transaction(async (tx) => {
      // If marking as primary, clear any existing primary designation for this student
      if (data.isPrimary) {
        await tx.studentGuardian.updateMany({
          where: { studentId, isPrimary: true },
          data: { isPrimary: false },
        });
      }

      // Upsert link
      return tx.studentGuardian.upsert({
        where: {
          studentId_guardianId: {
            studentId,
            guardianId,
          },
        },
        update: {
          relationship: data.relationship,
          isPrimary: data.isPrimary || false,
          isEmergencyContact: data.isEmergencyContact || false,
        },
        create: {
          tenantId,
          studentId,
          guardianId,
          relationship: data.relationship,
          isPrimary: data.isPrimary || false,
          isEmergencyContact: data.isEmergencyContact || false,
        },
        include: {
          guardian: true,
        },
      });
    });
  }

  async unlinkGuardian(studentId: string, guardianId: string) {
    return db.studentGuardian.delete({
      where: {
        studentId_guardianId: {
          studentId,
          guardianId,
        },
      },
    });
  }
}
