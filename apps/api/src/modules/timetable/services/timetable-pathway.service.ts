import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { db } from "@schoolos/database";
import {
  doTimetableOfferingsConflict,
  EligibilityEnrollmentContext,
  isStudentEligibleForOffering,
} from "../../common/auth/pathway-eligibility.helper.js";

@Injectable()
export class TimetablePathwayService {
  async validateOfferingForAllocation(params: {
    tenantId: string;
    schoolId: string;
    academicYearId: string;
    classId: string;
    classArmId?: string | null;
    subjectId: string;
    classSubjectOfferingId?: string | null;
  }) {
    if (!params.classSubjectOfferingId) {
      throw new BadRequestException("classSubjectOfferingId is required for new timetable allocations.");
    }

    const offering = await db.classSubjectOffering.findFirst({
      where: {
        id: params.classSubjectOfferingId,
        tenantId: params.tenantId,
        schoolId: params.schoolId,
      },
      select: {
        id: true,
        academicYearId: true,
        classId: true,
        classArmId: true,
        subjectId: true,
        subjectGroupId: true,
        offeringType: true,
        status: true,
      },
    });

    if (!offering) {
      throw new NotFoundException("Class subject offering not found in this school.");
    }
    if (offering.academicYearId !== params.academicYearId) {
      throw new BadRequestException("Offering academic year does not match timetable allocation.");
    }
    if (offering.classId !== params.classId) {
      throw new BadRequestException("Offering class does not match timetable allocation.");
    }
    if (offering.subjectId !== params.subjectId) {
      throw new BadRequestException("Offering subject does not match timetable allocation.");
    }
    if (offering.classArmId !== null && offering.classArmId !== (params.classArmId ?? null)) {
      throw new BadRequestException("Offering class arm is incompatible with timetable allocation.");
    }

    return offering;
  }

  hasSlotConflict(
    existingEntries: Array<{
      classId: string;
      classArmId?: string | null;
      dayOfWeek: string;
      periodSlotId: string;
      staffProfileId?: string | null;
      venueId?: string | null;
      classSubjectOffering?: { subjectGroupId?: string | null } | null;
    }>,
    candidate: {
      classId: string;
      classArmId?: string | null;
      dayOfWeek: string;
      periodSlotId: string;
      staffProfileId?: string | null;
      venueId?: string | null;
      subjectGroupId?: string | null;
    }
  ): { conflict: boolean; reason?: string } {
    for (const existing of existingEntries) {
      if (existing.dayOfWeek !== candidate.dayOfWeek || existing.periodSlotId !== candidate.periodSlotId) {
        continue;
      }
      if (candidate.staffProfileId && existing.staffProfileId === candidate.staffProfileId) {
        return { conflict: true, reason: "TEACHER_CONFLICT" };
      }
      if (candidate.venueId && existing.venueId === candidate.venueId) {
        return { conflict: true, reason: "VENUE_CONFLICT" };
      }
      const sameCohort =
        existing.classId === candidate.classId &&
        (existing.classArmId === null ||
          candidate.classArmId === null ||
          existing.classArmId === candidate.classArmId);
      if (sameCohort) {
        const existingGroup = existing.classSubjectOffering?.subjectGroupId ?? null;
        if (doTimetableOfferingsConflict(existingGroup, candidate.subjectGroupId ?? null)) {
          return { conflict: true, reason: "CLASS_PATHWAY_CONFLICT" };
        }
      }
    }
    return { conflict: false };
  }

  filterStudentTimetableEntries<
    T extends {
      classSubjectOfferingId?: string | null;
      classSubjectOffering?: {
        id: string;
        classId: string;
        classArmId?: string | null;
        subjectGroupId?: string | null;
        offeringType: string;
      } | null;
    },
  >(
    enrollment: EligibilityEnrollmentContext,
    entries: T[],
    activeSelectionOfferingIds: ReadonlySet<string>
  ): T[] {
    return entries.filter((entry) => {
      // Preserve legacy entries with null classSubjectOfferingId
      if (!entry.classSubjectOfferingId || !entry.classSubjectOffering) {
        return true;
      }
      return isStudentEligibleForOffering(enrollment, entry.classSubjectOffering, activeSelectionOfferingIds);
    });
  }
}
