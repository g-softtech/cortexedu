export interface EligibilityEnrollmentContext {
  id: string;
  classId: string;
  classArmId?: string | null;
  subjectGroupId?: string | null;
}

export interface EligibilityOfferingContext {
  id: string;
  classId: string;
  classArmId?: string | null;
  subjectGroupId?: string | null;
  offeringType: string;
}

/**
 * Canonical student-to-offering eligibility check shared across Portal, Timetable, and Gradebook.
 */
export function isStudentEligibleForOffering(
  enrollment: EligibilityEnrollmentContext,
  offering: EligibilityOfferingContext,
  activeSelectionOfferingIds: ReadonlySet<string>
): boolean {
  if (offering.classId !== enrollment.classId) {
    return false;
  }
  if (offering.classArmId !== null && offering.classArmId !== undefined && offering.classArmId !== enrollment.classArmId) {
    return false;
  }
  if (offering.subjectGroupId !== null && offering.subjectGroupId !== undefined) {
    if (enrollment.subjectGroupId !== offering.subjectGroupId) {
      return false;
    }
  }
  if (offering.offeringType === "ELECTIVE" || offering.offeringType === "REMEDIAL") {
    return activeSelectionOfferingIds.has(offering.id);
  }
  return true;
}

/**
 * Determines whether two timetable allocations in the same (classId, classArmId, periodSlotId, dayOfWeek)
 * conflict for students. Disjoint non-null pathways do not conflict.
 */
export function doTimetableOfferingsConflict(
  subjectGroupIdA?: string | null,
  subjectGroupIdB?: string | null
): boolean {
  if (!subjectGroupIdA || !subjectGroupIdB) {
    return true;
  }
  return subjectGroupIdA === subjectGroupIdB;
}
