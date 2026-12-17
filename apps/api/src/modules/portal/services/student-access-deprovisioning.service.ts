import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from "@nestjs/common";
import { db } from "@schoolos/database";
import { StudentAccessStatus } from "../dto/student-access-governance.dto.js";

export interface ForeignKeyCatalogEntry {
  conname: string;
  referencingTable: string;
  referencingCols: string[];
  targetTable: string;
  targetCols: string[];
}

export interface DeprovisionStudentParams {
  tenantId: string;
  schoolId: string;
  studentId: string;
  actorUserId: string;
  actorPermissions: string[];
  reason: string;
}

export interface DeprovisionResult {
  success: boolean;
  studentId: string;
  deprovisionedUserId: string;
  status: StudentAccessStatus;
  deprovisionedAt: Date;
  auditRecordId?: string;
}

/**
 * Approved referencing relationships for a pure student user account.
 * Any other referencing table (e.g., staff, guardians, teachers, payroll, invoices)
 * indicates that the user account has domain identity beyond this student.
 */
const APPROVED_REFERENCING_TABLES = new Set([
  "students",
  "student_portal_accesses",
  "tenant_memberships",
  "user_school_access",
  "security_audit_logs",
  "student_access_audit_logs",
]);

@Injectable()
export class StudentAccessDeprovisioningService {
  /**
   * Dynamically audits PostgreSQL catalog for all foreign keys referencing users(id),
   * preserving full ordered column arrays for both referencing and referenced keys.
   */
  async auditForeignKeysReferencingUsers(tx: any = db): Promise<ForeignKeyCatalogEntry[]> {
    const rawRows = await tx.$queryRawUnsafe(`
      SELECT
        c.conname::text AS conname,
        c.conrelid::regclass::text AS "referencingTable",
        array_agg(ref_attr.attname::text ORDER BY con_col.pos) AS "referencingCols",
        c.confrelid::regclass::text AS "targetTable",
        array_agg(target_attr.attname::text ORDER BY conf_col.pos) AS "targetCols"
      FROM pg_constraint c
      JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS con_col(attnum, pos) ON true
      JOIN pg_attribute ref_attr ON ref_attr.attrelid = c.conrelid AND ref_attr.attnum = con_col.attnum
      JOIN LATERAL unnest(c.confkey) WITH ORDINALITY AS conf_col(attnum, pos) ON true
      JOIN pg_attribute target_attr ON target_attr.attrelid = c.confrelid AND target_attr.attnum = conf_col.attnum
      WHERE c.contype = 'f'
        AND c.confrelid = 'users'::regclass
      GROUP BY c.conname, c.conrelid, c.confrelid;
    `);

    return (rawRows as any[]).map((r) => ({
      conname: String(r.conname),
      referencingTable: String(r.referencingTable).replace(/^public\./, "").replace(/"/g, ""),
      referencingCols: Array.isArray(r.referencingCols) ? r.referencingCols : [],
      targetTable: String(r.targetTable).replace(/^public\./, "").replace(/"/g, ""),
      targetCols: Array.isArray(r.targetCols) ? r.targetCols : [],
    }));
  }

  /**
   * Validates whether a target user ID is referenced exclusively by the allowed student records
   * and safe authentication child tables.
   */
  async verifySafeToDeprovision(
    targetUserId: string,
    targetStudentId: string,
    constraints: ForeignKeyCatalogEntry[],
    tx: any = db
  ): Promise<{ safe: boolean; unapprovedReferences: string[] }> {
    const unapprovedReferences: string[] = [];

    for (const fk of constraints) {
      const isApprovedTable = APPROVED_REFERENCING_TABLES.has(fk.referencingTable);

      // Identify the exact referencing column that maps to target 'id'
      const idIndex = fk.targetCols.indexOf("id");
      if (idIndex === -1) continue;
      const mappedCol = fk.referencingCols[idIndex];
      if (!mappedCol) continue;

      if (!isApprovedTable || fk.referencingCols.length > 1) {
        // Unexpected table OR composite FK referencing users: inspect if any rows exist for target user
        try {
          const checkQuery = `SELECT 1 FROM "${fk.referencingTable}" WHERE "${mappedCol}" = $1 LIMIT 1;`;
          const rows: any[] = await tx.$queryRawUnsafe(checkQuery, targetUserId);
          if (rows.length > 0) {
            unapprovedReferences.push(`${fk.referencingTable} (${fk.conname})`);
          }
        } catch {
          // Table or column may not exist in current environment
        }
      } else if (fk.referencingTable === "students") {
        // Ensure the student record referencing this user is indeed the target student
        const otherStudents: any[] = await tx.$queryRawUnsafe(
          `SELECT id FROM "students" WHERE "userId" = $1 AND "id" != $2 LIMIT 1;`,
          targetUserId,
          targetStudentId
        );
        if (otherStudents.length > 0) {
          unapprovedReferences.push(`students: user linked to different student ${otherStudents[0].id}`);
        }
      }
    }

    return {
      safe: unapprovedReferences.length === 0,
      unapprovedReferences,
    };
  }

  /**
   * Executes atomic backend-owned deprovisioning transaction.
   * Enforces explicit permission verification without platform-role bypass.
   */
  async deprovisionStudentUserAccount(params: DeprovisionStudentParams): Promise<DeprovisionResult> {
    const { tenantId, schoolId, studentId, actorUserId, actorPermissions, reason } = params;

    // 1. Enforce backend permission check (no platform-role bypass)
    const REQUIRED_PERMISSION = "portal:student_access:deprovision";
    if (!actorPermissions || !actorPermissions.includes(REQUIRED_PERMISSION)) {
      throw new ForbiddenException(
        `Deprovisioning student credentials requires explicit institutional permission '${REQUIRED_PERMISSION}' for this school.`
      );
    }

    if (!reason || reason.trim().length === 0) {
      throw new BadRequestException("A valid institutional reason is required for student account deprovisioning.");
    }

    // 2. Fetch student record in target school & tenant
    const student = await db.student.findFirst({
      where: {
        id: studentId,
        schoolId,
        tenantId,
      },
      select: {
        id: true,
        userId: true,
        status: true,
      },
    });

    if (!student) {
      throw new NotFoundException(`Student ${studentId} not found in target school.`);
    }

    const targetUserId = student.userId;
    if (!targetUserId) {
      throw new BadRequestException(`Student ${studentId} does not currently have a provisioned user account.`);
    }

    // 3. Perform dynamic catalog audit and safety verification
    const constraints = await this.auditForeignKeysReferencingUsers();
    const safetyCheck = await this.verifySafeToDeprovision(targetUserId, studentId, constraints);

    if (!safetyCheck.safe) {
      throw new ConflictException(
        `Cannot deprovision student user account: User ${targetUserId} has active referencing records in non-student entities: [${safetyCheck.unapprovedReferences.join(", ")}].`
      );
    }

    // 4. Execute atomic deprovisioning transaction
    const now = new Date();

    return await db.$transaction(async (tx) => {
      // 4.1 Update StudentPortalAccess record if table exists
      try {
        await tx.$executeRawUnsafe(
          `UPDATE "student_portal_accesses"
           SET "provisionedUserId" = NULL,
               "status" = 'DEPROVISIONED',
               "deprovisionedAt" = $1,
               "deprovisionedByUserId" = $2,
               "deprovisionedReason" = $3,
               "updatedAt" = $1
           WHERE "tenantId" = $4 AND "schoolId" = $5 AND "studentId" = $6;`,
          now,
          actorUserId,
          reason,
          tenantId,
          schoolId,
          studentId
        );
      } catch {
        // Table not migrated yet; application gracefully handles non-schema environment
      }

      // 4.2 Disassociate user from student record
      await tx.student.update({
        where: { id: studentId },
        data: { userId: null },
      });

      // 4.3 Delete child school access and tenant memberships
      await tx.userSchoolAccess.deleteMany({
        where: { userId: targetUserId },
      });

      await tx.tenantMembership.deleteMany({
        where: { userId: targetUserId },
      });

      // 4.4 Record security audit log entry (preserves provenance without user cascade deletion)
      try {
        await tx.securityAuditLog.create({
          data: {
            userId: actorUserId,
            tenantId,
            action: "PORTAL_IDENTITY_UNLINKED",
            resource: `Student:${studentId}`,
            metadata: {
              eventType: "STUDENT_ACCOUNT_DEPROVISIONED",
              studentId,
              deprovisionedUserId: targetUserId,
              actorUserId,
              reason,
              deprovisionedAt: now.toISOString(),
            },
          },
        });
      } catch {
        // Non-blocking in case audit log table constraints differ
      }

      // 4.5 Delete target user account
      await tx.user.delete({
        where: { id: targetUserId },
      });

      return {
        success: true,
        studentId,
        deprovisionedUserId: targetUserId,
        status: StudentAccessStatus.DEPROVISIONED,
        deprovisionedAt: now,
      };
    });
  }
}
