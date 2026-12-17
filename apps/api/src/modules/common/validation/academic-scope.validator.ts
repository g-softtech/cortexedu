import { BadRequestException } from "@nestjs/common";
import { AcademicStatus, db } from "@schoolos/database";

/**
 * Validates that a Class (and optional ClassArm) belongs to the specified
 * tenant and school and is currently ACTIVE for new operational use.
 */
export async function assertActiveClassAndArmScope(params: {
  tenantId: string;
  schoolId: string;
  classId: string;
  classArmId?: string | null;
  tx?: any;
}) {
  const client = params.tx || db;
  const cls = await client.class.findFirst({
    where: {
      id: params.classId,
      tenantId: params.tenantId,
      schoolId: params.schoolId,
    },
    select: { id: true, name: true, status: true },
  });

  if (!cls) {
    throw new BadRequestException("Referenced class does not belong to this school.");
  }
  if (cls.status !== AcademicStatus.ACTIVE) {
    throw new BadRequestException(
      `Class '${cls.name}' is ${cls.status} and cannot be used for new operational records.`
    );
  }

  let arm: { id: string; name: string; status: AcademicStatus; campusId: string | null } | null = null;
  if (params.classArmId) {
    arm = await client.classArm.findFirst({
      where: {
        id: params.classArmId,
        classId: params.classId,
        tenantId: params.tenantId,
        schoolId: params.schoolId,
      },
      select: { id: true, name: true, status: true, campusId: true },
    });
    if (!arm) {
      throw new BadRequestException("Referenced class arm does not belong to this class or school.");
    }
    if (arm.status !== AcademicStatus.ACTIVE) {
      throw new BadRequestException(
        `Class arm '${arm.name}' is ${arm.status} and cannot be used for new operational records.`
      );
    }
  }

  return { cls, arm };
}
