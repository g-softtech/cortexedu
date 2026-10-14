import { Injectable } from "@nestjs/common";
import { db } from "@schoolos/database";

@Injectable()
export class TenantRepository {
  async getUserMemberships(userId: string) {
    return db.tenantMembership.findMany({
      where: { userId, status: "ACTIVE" },
      include: {
        tenant: true,
        roleAssignments: {
          include: { role: true },
        },
      },
    });
  }

  async getUserSchoolAccess(userId: string, tenantId?: string) {
    return db.userSchoolAccess.findMany({
      where: {
        userId,
        status: "ACTIVE",
        ...(tenantId ? { tenantId } : {}),
      },
      include: {
        school: true,
        tenant: true,
      },
    });
  }
}
