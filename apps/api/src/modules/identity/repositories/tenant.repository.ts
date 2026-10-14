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
        campus: true,
        tenant: true,
      },
    });
  }

  async getTenantWithHierarchy(tenantId: string) {
    return db.tenant.findUnique({
      where: { id: tenantId },
      include: {
        schools: {
          where: { status: "ACTIVE" },
          include: {
            campuses: {
              where: { status: "ACTIVE" },
            },
          },
        },
      },
    });
  }

  async getAllTenantsWithHierarchy() {
    return db.tenant.findMany({
      where: { status: "ACTIVE" },
      include: {
        schools: {
          where: { status: "ACTIVE" },
          include: {
            campuses: {
              where: { status: "ACTIVE" },
            },
          },
        },
      },
    });
  }

  async getSchool(schoolId: string) {
    return db.school.findUnique({
      where: { id: schoolId },
      include: {
        campuses: true,
      },
    });
  }

  async getCampus(campusId: string) {
    return db.campus.findUnique({
      where: { id: campusId },
    });
  }
}
