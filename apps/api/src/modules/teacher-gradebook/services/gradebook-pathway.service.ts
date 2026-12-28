import { ForbiddenException, Injectable } from "@nestjs/common";
import { db } from "@schoolos/database";
import {
  EligibilityEnrollmentContext,
  EligibilityOfferingContext,
  isStudentEligibleForOffering,
} from "../../common/auth/pathway-eligibility.helper.js";

@Injectable()
export class GradebookPathwayService {
  filterEligibleRoster<T extends EligibilityEnrollmentContext>(
    enrollments: T[],
    offering: EligibilityOfferingContext,
    activeSelectionByEnrollmentId: ReadonlyMap<string, ReadonlySet<string>>
  ): T[] {
    return enrollments.filter((enrollment) => {
      const selections = activeSelectionByEnrollmentId.get(enrollment.id) ?? new Set<string>();
      return isStudentEligibleForOffering(enrollment, offering, selections);
    });
  }

  async resolveScoreEntryPathwaySnapshot(params: {
    tenantId: string;
    schoolId: string;
    enrollment: EligibilityEnrollmentContext;
    offering: EligibilityOfferingContext;
    activeSelectionOfferingIds: ReadonlySet<string>;
    overrideSubjectGroupId?: string | null;
    actorUserId: string;
  }): Promise<{ subjectGroupIdSnapshot: string | null; usedOverride: boolean }> {
    const eligible = isStudentEligibleForOffering(
      params.enrollment,
      params.offering,
      params.activeSelectionOfferingIds
    );
    if (eligible) {
      return {
        subjectGroupIdSnapshot: params.enrollment.subjectGroupId ?? null,
        usedOverride: false,
      };
    }

    if (params.overrideSubjectGroupId) {
      const priorHistory = await (db as any).studentPathwayHistory.findFirst({
        where: {
          tenantId: params.tenantId,
          schoolId: params.schoolId,
          enrollmentId: params.enrollment.id,
          subjectGroupId: params.overrideSubjectGroupId,
        },
        select: { id: true },
      });

      if (priorHistory) {
        await db.securityAuditLog.create({
          data: {
            tenantId: params.tenantId,
            userId: params.actorUserId,
            action: "GRADEBOOK_LATE_PATHWAY_OVERRIDE" as any,
            resource: `student.enrollment.${params.enrollment.id}.offering.${params.offering.id}`,
            metadata: {
              schoolId: params.schoolId,
              enrollmentId: params.enrollment.id,
              offeringId: params.offering.id,
              overrideSubjectGroupId: params.overrideSubjectGroupId,
            },
          },
        });
        return {
          subjectGroupIdSnapshot: params.overrideSubjectGroupId,
          usedOverride: true,
        };
      }
    }

    throw new ForbiddenException("Student is not eligible for this subject offering.");
  }
}
