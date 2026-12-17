import { Injectable } from "@nestjs/common";
import {
  db,
  Prisma,
  TimetableScheduleStatus,
  PeriodSlotType,
  VenueStatus,
  VenueType,
  DayOfWeek,
  PlatformRole,
} from "@schoolos/database";

@Injectable()
export class TimetableRepository {
  get client() {
    return db;
  }

  // ---------------------------------------------------------------------------
  // AUTH & TENANCY HELPERS
  // ---------------------------------------------------------------------------
  async findUserWithRoles(userId: string) {
    return db.user.findUnique({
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
  }

  async findStaffProfile(userId: string, tenantId: string, schoolId: string) {
    return db.staffProfile.findFirst({
      where: {
        userId,
        tenantId,
        schoolId,
        status: "ACTIVE",
      },
    });
  }

  // ---------------------------------------------------------------------------
  // CLASSROOM VENUES
  // ---------------------------------------------------------------------------
  async createVenue(
    tenantId: string,
    schoolId: string,
    data: {
      name: string;
      code?: string;
      type?: VenueType;
      capacity?: number;
      status?: VenueStatus;
      campusId: string;
    }
  ) {
    return db.classroomVenue.create({
      data: {
        tenantId,
        schoolId,
        campusId: data.campusId,
        name: data.name,
        code: data.code,
        type: data.type || VenueType.CLASSROOM,
        capacity: data.capacity,
        status: data.status || VenueStatus.AVAILABLE,
      },
    });
  }

  async findVenues(
    tenantId: string,
    schoolId: string,
    filter: {
      campusId?: string;
      type?: VenueType;
      status?: VenueStatus;
    }
  ) {
    const where: Prisma.ClassroomVenueWhereInput = {
      tenantId,
      schoolId,
    };
    if (filter.campusId) where.campusId = filter.campusId;
    if (filter.type) where.type = filter.type;
    if (filter.status) where.status = filter.status;

    return db.classroomVenue.findMany({
      where,
      include: {
        campus: { select: { id: true, name: true, code: true } },
      },
      orderBy: { name: "asc" },
    });
  }

  async findVenueById(tenantId: string, schoolId: string, id: string) {
    return db.classroomVenue.findFirst({
      where: { id, tenantId, schoolId },
      include: {
        campus: true,
      },
    });
  }

  async updateVenue(
    tenantId: string,
    schoolId: string,
    id: string,
    data: {
      name?: string;
      code?: string;
      type?: VenueType;
      capacity?: number;
      status?: VenueStatus;
    }
  ) {
    return db.classroomVenue.updateMany({
      where: { id, tenantId, schoolId },
      data,
    });
  }

  async deleteVenue(tenantId: string, schoolId: string, id: string) {
    return db.classroomVenue.deleteMany({
      where: { id, tenantId, schoolId },
    });
  }

  // ---------------------------------------------------------------------------
  // SCHOOL TIMETABLE ACTIVITY TYPES
  // ---------------------------------------------------------------------------
  async createActivityType(
    tenantId: string,
    schoolId: string,
    data: { name: string; baseSlotType: PeriodSlotType }
  ) {
    return db.timetableActivityType.create({
      data: {
        tenantId,
        schoolId,
        name: data.name,
        baseSlotType: data.baseSlotType,
        isActive: true,
      },
    });
  }

  async findActivityTypes(
    tenantId: string,
    schoolId: string,
    includeInactive = false
  ) {
    return db.timetableActivityType.findMany({
      where: {
        tenantId,
        schoolId,
        ...(includeInactive ? {} : { isActive: true }),
      },
      orderBy: [{ name: "asc" }],
    });
  }

  async findActivityTypesByIds(
    tenantId: string,
    schoolId: string,
    ids: string[]
  ) {
    if (ids.length === 0) return [];
    return db.timetableActivityType.findMany({
      where: {
        tenantId,
        schoolId,
        id: { in: ids },
      },
    });
  }

  async findActivityTypeByName(
    tenantId: string,
    schoolId: string,
    name: string
  ) {
    return db.timetableActivityType.findFirst({
      where: {
        tenantId,
        schoolId,
        name: { equals: name, mode: "insensitive" },
      },
    });
  }

  async reactivateActivityType(
    tenantId: string,
    schoolId: string,
    id: string,
    data: { name: string; baseSlotType: PeriodSlotType }
  ) {
    return db.timetableActivityType.update({
      where: {
        tenantId_schoolId_id: { tenantId, schoolId, id },
      },
      data: {
        name: data.name,
        baseSlotType: data.baseSlotType,
        isActive: true,
      },
    });
  }

  async deactivateActivityType(
    tenantId: string,
    schoolId: string,
    id: string
  ) {
    return db.timetableActivityType.updateMany({
      where: { tenantId, schoolId, id },
      data: { isActive: false },
    });
  }

  // ---------------------------------------------------------------------------
  // BELL SCHEDULES & SLOTS
  // ---------------------------------------------------------------------------
  async createBellSchedule(
    tenantId: string,
    schoolId: string,
    data: {
      academicYearId: string;
      campusId?: string;
      name: string;
      description?: string;
      isDefault?: boolean;
      slots: Array<{
        name: string;
        periodOrder: number;
        slotType?: PeriodSlotType;
        activityTypeId?: string | null;
        dayOfWeek?: DayOfWeek;
        startTime: string;
        endTime: string;
        startMinute: number;
        endMinute: number;
      }>;
    }
  ) {
    return db.$transaction(async (tx) => {
      if (data.isDefault) {
        await tx.bellSchedule.updateMany({
          where: {
            tenantId,
            schoolId,
            academicYearId: data.academicYearId,
            campusId: data.campusId || null,
          },
          data: { isDefault: false },
        });
      }

      const bell = await tx.bellSchedule.create({
        data: {
          tenantId,
          schoolId,
          academicYearId: data.academicYearId,
          campusId: data.campusId,
          name: data.name,
          description: data.description,
          isDefault: Boolean(data.isDefault),
        },
      });

      if (data.slots && data.slots.length > 0) {
        await tx.timetablePeriodSlot.createMany({
          data: data.slots.map((s) => ({
            tenantId,
            schoolId,
            bellScheduleId: bell.id,
            name: s.name,
            periodOrder: s.periodOrder,
            slotType: s.slotType || PeriodSlotType.LESSON,
            activityTypeId: s.activityTypeId ?? null,
            dayOfWeek: s.dayOfWeek,
            startTime: s.startTime,
            endTime: s.endTime,
            startMinute: s.startMinute,
            endMinute: s.endMinute,
          })),
        });
      }

      return tx.bellSchedule.findUnique({
        where: { id: bell.id },
        include: {
          periodSlots: {
          include: {
            activityType: {
              select: { id: true, name: true, baseSlotType: true, isActive: true },
            },
          },
          orderBy: [{ dayOfWeek: "asc" }, { periodOrder: "asc" }],
        },
          campus: true,
          academicYear: true,
        },
      });
    });
  }

  async findBellSchedules(
    tenantId: string,
    schoolId: string,
    filter: { academicYearId?: string; campusId?: string }
  ) {
    const where: Prisma.BellScheduleWhereInput = { tenantId, schoolId };
    if (filter.academicYearId) where.academicYearId = filter.academicYearId;
    if (filter.campusId) where.campusId = filter.campusId;

    return db.bellSchedule.findMany({
      where,
      include: {
        campus: { select: { id: true, name: true } },
        periodSlots: {
          include: {
            activityType: {
              select: { id: true, name: true, baseSlotType: true, isActive: true },
            },
          },
          orderBy: [{ dayOfWeek: "asc" }, { periodOrder: "asc" }],
        },
        _count: { select: { schedules: true } },
      },
      orderBy: { name: "asc" },
    });
  }

  async findBellScheduleById(tenantId: string, schoolId: string, id: string) {
    return db.bellSchedule.findFirst({
      where: { id, tenantId, schoolId },
      include: {
        academicYear: true,
        campus: true,
        periodSlots: {
          include: {
            activityType: {
              select: { id: true, name: true, baseSlotType: true, isActive: true },
            },
          },
          orderBy: [{ dayOfWeek: "asc" }, { periodOrder: "asc" }],
        },
        _count: { select: { schedules: true } },
      },
    });
  }

  async updateBellSchedule(
    tenantId: string,
    schoolId: string,
    id: string,
    data: {
      name?: string;
      description?: string;
      isDefault?: boolean;
      slots?: Array<{
        name: string;
        periodOrder: number;
        slotType?: PeriodSlotType;
        activityTypeId?: string | null;
        dayOfWeek?: DayOfWeek;
        startTime: string;
        endTime: string;
        startMinute: number;
        endMinute: number;
      }>;
    }
  ) {
    return db.$transaction(async (tx) => {
      if (data.isDefault) {
        const current = await tx.bellSchedule.findFirst({
          where: { id, tenantId, schoolId },
        });
        if (current) {
          await tx.bellSchedule.updateMany({
            where: {
              tenantId,
              schoolId,
              academicYearId: current.academicYearId,
              campusId: current.campusId || null,
            },
            data: { isDefault: false },
          });
        }
      }

      await tx.bellSchedule.updateMany({
        where: { id, tenantId, schoolId },
        data: {
          name: data.name,
          description: data.description,
          isDefault: data.isDefault,
        },
      });

      if (data.slots) {
        await tx.timetablePeriodSlot.deleteMany({
          where: { bellScheduleId: id, tenantId, schoolId },
        });
        await tx.timetablePeriodSlot.createMany({
          data: data.slots.map((s) => ({
            tenantId,
            schoolId,
            bellScheduleId: id,
            name: s.name,
            periodOrder: s.periodOrder,
            slotType: s.slotType || PeriodSlotType.LESSON,
            activityTypeId: s.activityTypeId ?? null,
            dayOfWeek: s.dayOfWeek,
            startTime: s.startTime,
            endTime: s.endTime,
            startMinute: s.startMinute,
            endMinute: s.endMinute,
          })),
        });
      }

      return tx.bellSchedule.findFirst({
        where: { id, tenantId, schoolId },
        include: {
          periodSlots: {
          include: {
            activityType: {
              select: { id: true, name: true, baseSlotType: true, isActive: true },
            },
          },
          orderBy: [{ dayOfWeek: "asc" }, { periodOrder: "asc" }],
        },
          campus: true,
        },
      });
    });
  }

  async countEntriesByBellSchedule(tenantId: string, schoolId: string, bellScheduleId: string) {
    return db.timetableAllocationEntry.count({
      where: {
        tenantId,
        schoolId,
        periodSlot: { bellScheduleId },
      },
    });
  }

  async deleteBellSchedule(tenantId: string, schoolId: string, id: string) {
    return db.bellSchedule.deleteMany({
      where: { id, tenantId, schoolId },
    });
  }

  // ---------------------------------------------------------------------------
  // TIMETABLE SCHEDULES (MASTER HEADER)
  // ---------------------------------------------------------------------------
  async createSchedule(
    tenantId: string,
    schoolId: string,
    data: {
      academicYearId: string;
      academicTermId: string;
      campusId?: string;
      bellScheduleId: string;
      name: string;
      description?: string;
    }
  ) {
    return db.timetableSchedule.create({
      data: {
        tenantId,
        schoolId,
        academicYearId: data.academicYearId,
        academicTermId: data.academicTermId,
        campusId: data.campusId,
        bellScheduleId: data.bellScheduleId,
        name: data.name,
        description: data.description,
        status: TimetableScheduleStatus.DRAFT,
      },
      include: {
        academicYear: true,
        academicTerm: true,
        campus: true,
        bellSchedule: true,
      },
    });
  }

  async findSchedules(
    tenantId: string,
    schoolId: string,
    filter: {
      academicYearId?: string;
      academicTermId?: string;
      campusId?: string;
      status?: TimetableScheduleStatus;
    }
  ) {
    const where: Prisma.TimetableScheduleWhereInput = { tenantId, schoolId };
    if (filter.academicYearId) where.academicYearId = filter.academicYearId;
    if (filter.academicTermId) where.academicTermId = filter.academicTermId;
    if (filter.campusId) where.campusId = filter.campusId;
    if (filter.status) where.status = filter.status;

    return db.timetableSchedule.findMany({
      where,
      include: {
        academicYear: { select: { id: true, name: true } },
        academicTerm: { select: { id: true, name: true } },
        campus: { select: { id: true, name: true, code: true } },
        bellSchedule: {
          include: {
            periodSlots: {
          include: {
            activityType: {
              select: { id: true, name: true, baseSlotType: true, isActive: true },
            },
          },
          orderBy: [{ dayOfWeek: "asc" }, { periodOrder: "asc" }],
        },
          },
        },
        _count: { select: { entries: true } },
      },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    });
  }

  async findScheduleById(tenantId: string, schoolId: string, id: string) {
    return db.timetableSchedule.findFirst({
      where: { id, tenantId, schoolId },
      include: {
        academicYear: true,
        academicTerm: true,
        campus: true,
        bellSchedule: {
          include: {
            periodSlots: {
          include: {
            activityType: {
              select: { id: true, name: true, baseSlotType: true, isActive: true },
            },
          },
          orderBy: [{ dayOfWeek: "asc" }, { periodOrder: "asc" }],
        },
          },
        },
        _count: { select: { entries: true } },
      },
    });
  }

  async updateSchedule(
    tenantId: string,
    schoolId: string,
    id: string,
    data: {
      name?: string;
      description?: string;
      bellScheduleId?: string;
    }
  ) {
    return db.timetableSchedule.updateMany({
      where: { id, tenantId, schoolId, status: TimetableScheduleStatus.DRAFT },
      data,
    });
  }

  async deleteSchedule(
    tenantId: string,
    schoolId: string,
    id: string,
    dbClient: typeof db = db
  ) {
    try {
      await dbClient.$queryRawUnsafe(
        `SELECT public.fn_delete_draft_timetable_schedule($1, $2, $3)::text AS res`,
        tenantId,
        schoolId,
        id
      );
      return { count: 1, blockedByCascade: false };
    } catch (procErr: any) {
      const msg = procErr?.message || "";
      // Fall back to direct delete if the stored procedure is not yet installed
      if (msg.includes("42883") || msg.includes("does not exist")) {
        try {
          const res = await dbClient.timetableSchedule.deleteMany({
            where: { id, tenantId, schoolId, status: TimetableScheduleStatus.DRAFT },
          });
          return { ...res, blockedByCascade: false };
        } catch (err: any) {
          if (err?.message?.includes("P0002") || err?.message?.includes("Parent timetable schedule")) {
            return { count: 0, blockedByCascade: true };
          }
          throw err;
        }
      }
      throw procErr;
    }
  }

  // ---------------------------------------------------------------------------
  // ALLOCATION GRID ENTRIES
  // ---------------------------------------------------------------------------
  async createEntry(
    tenantId: string,
    schoolId: string,
    data: {
      scheduleId: string;
      academicYearId: string;
      academicTermId: string;
      classId: string;
      classArmId?: string;
      subjectId: string;
      staffProfileId?: string;
      venueId?: string;
      periodSlotId: string;
      dayOfWeek: DayOfWeek;
      startTime: string;
      endTime: string;
      startMinute: number;
      endMinute: number;
    }
  ) {
    return db.timetableAllocationEntry.create({
      data: {
        tenantId,
        schoolId,
        scheduleId: data.scheduleId,
        academicYearId: data.academicYearId,
        academicTermId: data.academicTermId,
        classId: data.classId,
        classArmId: data.classArmId,
        subjectId: data.subjectId,
        staffProfileId: data.staffProfileId,
        venueId: data.venueId,
        periodSlotId: data.periodSlotId,
        dayOfWeek: data.dayOfWeek,
        startTime: data.startTime,
        endTime: data.endTime,
        startMinute: data.startMinute,
        endMinute: data.endMinute,
      },
      include: {
        class: { select: { id: true, name: true } },
        classArm: { select: { id: true, name: true } },
        subject: { select: { id: true, name: true, code: true } },
        teacher: { select: { id: true, firstName: true, lastName: true } },
        venue: { select: { id: true, name: true } },
        periodSlot: {
          select: {
            id: true,
            name: true,
            periodOrder: true,
            slotType: true,
            activityTypeId: true,
            activityType: { select: { id: true, name: true, baseSlotType: true } },
          },
        },
      },
    });
  }

  async createManyEntries(
    tenantId: string,
    schoolId: string,
    entries: Array<{
      scheduleId: string;
      academicYearId: string;
      academicTermId: string;
      classId: string;
      classArmId?: string;
      subjectId: string;
      staffProfileId?: string;
      venueId?: string;
      periodSlotId: string;
      dayOfWeek: DayOfWeek;
      startTime: string;
      endTime: string;
      startMinute: number;
      endMinute: number;
    }>
  ) {
    return db.timetableAllocationEntry.createMany({
      data: entries.map((e) => ({
        tenantId,
        schoolId,
        scheduleId: e.scheduleId,
        academicYearId: e.academicYearId,
        academicTermId: e.academicTermId,
        classId: e.classId,
        classArmId: e.classArmId,
        subjectId: e.subjectId,
        staffProfileId: e.staffProfileId,
        venueId: e.venueId,
        periodSlotId: e.periodSlotId,
        dayOfWeek: e.dayOfWeek,
        startTime: e.startTime,
        endTime: e.endTime,
        startMinute: e.startMinute,
        endMinute: e.endMinute,
      })),
    });
  }

  async findEntries(
    tenantId: string,
    schoolId: string,
    scheduleId: string,
    filter: {
      classId?: string;
      classArmId?: string;
      subjectId?: string;
      staffProfileId?: string;
      venueId?: string;
      dayOfWeek?: DayOfWeek;
    }
  ) {
    const where: Prisma.TimetableAllocationEntryWhereInput = {
      tenantId,
      schoolId,
      scheduleId,
    };
    if (filter.classId) where.classId = filter.classId;
    if (filter.classArmId !== undefined) where.classArmId = filter.classArmId;
    if (filter.subjectId) where.subjectId = filter.subjectId;
    if (filter.staffProfileId) where.staffProfileId = filter.staffProfileId;
    if (filter.venueId) where.venueId = filter.venueId;
    if (filter.dayOfWeek) where.dayOfWeek = filter.dayOfWeek;

    return db.timetableAllocationEntry.findMany({
      where,
      include: {
        class: { select: { id: true, name: true, code: true } },
        classArm: { select: { id: true, name: true } },
        subject: { select: { id: true, name: true, code: true } },
        teacher: { select: { id: true, firstName: true, lastName: true, staffNumber: true } },
        venue: { select: { id: true, name: true, code: true, capacity: true } },
        periodSlot: {
          select: {
            id: true,
            name: true,
            periodOrder: true,
            slotType: true,
            activityTypeId: true,
            activityType: { select: { id: true, name: true, baseSlotType: true } },
          },
        },
      },
      orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
    });
  }

  async findEntryById(tenantId: string, schoolId: string, id: string) {
    return db.timetableAllocationEntry.findFirst({
      where: { id, tenantId, schoolId },
      include: {
        schedule: true,
        class: true,
        classArm: true,
        subject: true,
        teacher: true,
        venue: true,
        periodSlot: true,
      },
    });
  }

  async updateEntry(
    tenantId: string,
    schoolId: string,
    id: string,
    data: Prisma.TimetableAllocationEntryUpdateInput
  ) {
    return db.timetableAllocationEntry.update({
      where: { id },
      data,
      include: {
        class: true,
        classArm: true,
        subject: true,
        teacher: true,
        venue: true,
        periodSlot: true,
      },
    });
  }

  async deleteEntry(tenantId: string, schoolId: string, id: string) {
    try {
      const res = await db.timetableAllocationEntry.deleteMany({
        where: { id, tenantId, schoolId },
      });
      return { ...res, blockedByPermission: false };
    } catch (err: any) {
      if (err.message?.includes('42501') || err.message?.includes('permission denied')) {
        return { count: 0, blockedByPermission: true };
      }
      throw err;
    }
  }

  async deleteEntriesBySchedule(tenantId: string, schoolId: string, scheduleId: string) {
    try {
      const res = await db.timetableAllocationEntry.deleteMany({
        where: { scheduleId, tenantId, schoolId },
      });
      return { ...res, blockedByPermission: false };
    } catch (err: any) {
      if (err.message?.includes('42501') || err.message?.includes('permission denied')) {
        return { count: 0, blockedByPermission: true };
      }
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // CURRICULUM & TEACHER LOOKUPS FOR GENERATION
  // ---------------------------------------------------------------------------
  async findClassesWithCurriculum(
    tenantId: string,
    schoolId: string,
    academicYearId: string,
    classIds?: string[]
  ) {
    const where: Prisma.ClassWhereInput = {
      tenantId,
      schoolId,
      status: "ACTIVE",
    };
    if (classIds && classIds.length > 0) {
      where.id = { in: classIds };
    }

    return db.class.findMany({
      where,
      include: {
        arms: { where: { status: "ACTIVE" }, orderBy: { name: "asc" } },
        subjectOfferings: {
          where: {
            academicYearId,
            status: "ACTIVE",
          },
          include: {
            subject: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });
  }

  async findTeacherAssignments(
    tenantId: string,
    schoolId: string,
    academicYearId: string
  ) {
    return db.teacherSubjectAssignment.findMany({
      where: {
        tenantId,
        schoolId,
        academicYearId,
        status: "ACTIVE",
      },
      include: {
        staffProfile: true,
      },
    });
  }

  // ---------------------------------------------------------------------------
  // STORED PROCEDURES (LIFECYCLE TRANSACTIONS)
  // ---------------------------------------------------------------------------
  async publishScheduleViaProcedure(
    tenantId: string,
    schoolId: string,
    academicTermId: string,
    scheduleId: string,
    userId: string,
    expectedPredecessorId?: string | null
  ) {
    await db.$executeRaw`
      CALL public.sp_publish_timetable_schedule(
        ${tenantId}::text,
        ${schoolId}::text,
        ${academicTermId}::text,
        ${scheduleId}::text,
        ${userId}::text,
        ${expectedPredecessorId || null}::text
      );
    `;
    return db.timetableSchedule.findFirst({
      where: { id: scheduleId, tenantId, schoolId },
      include: {
        academicYear: true,
        academicTerm: true,
        campus: true,
      },
    });
  }

  async archiveScheduleViaProcedure(
    tenantId: string,
    schoolId: string,
    scheduleId: string,
    userId: string
  ) {
    await db.$executeRaw`
      CALL public.sp_archive_timetable_schedule(
        ${tenantId}::text,
        ${schoolId}::text,
        ${scheduleId}::text,
        ${userId}::text
      );
    `;
    return db.timetableSchedule.findFirst({
      where: { id: scheduleId, tenantId, schoolId },
    });
  }

  // ---------------------------------------------------------------------------
  // PUBLISHED TIMETABLE VIEW QUERIES
  // ---------------------------------------------------------------------------
  async findPublishedEntriesByClass(
    tenantId: string,
    schoolId: string,
    academicTermId: string,
    classId: string,
    classArmId?: string
  ) {
    const where: Prisma.TimetableAllocationEntryWhereInput = {
      tenantId,
      schoolId,
      academicTermId,
      classId,
      schedule: { status: TimetableScheduleStatus.PUBLISHED },
    };
    if (classArmId) {
      where.OR = [{ classArmId }, { classArmId: null }];
    }

    return db.timetableAllocationEntry.findMany({
      where,
      include: {
        class: true,
        classArm: true,
        subject: true,
        teacher: true,
        venue: true,
        periodSlot: true,
      },
      orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
    });
  }

  async findPublishedEntriesByTeacher(
    tenantId: string,
    schoolId: string,
    academicTermId: string,
    staffProfileId: string
  ) {
    return db.timetableAllocationEntry.findMany({
      where: {
        tenantId,
        schoolId,
        academicTermId,
        staffProfileId,
        schedule: { status: TimetableScheduleStatus.PUBLISHED },
      },
      include: {
        class: true,
        classArm: true,
        subject: true,
        venue: true,
        periodSlot: true,
      },
      orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
    });
  }

  async findPublishedEntriesByVenue(
    tenantId: string,
    schoolId: string,
    academicTermId: string,
    venueId: string
  ) {
    return db.timetableAllocationEntry.findMany({
      where: {
        tenantId,
        schoolId,
        academicTermId,
        venueId,
        schedule: { status: TimetableScheduleStatus.PUBLISHED },
      },
      include: {
        class: true,
        classArm: true,
        subject: true,
        teacher: true,
        periodSlot: true,
      },
      orderBy: [{ dayOfWeek: "asc" }, { startMinute: "asc" }],
    });
  }
}
