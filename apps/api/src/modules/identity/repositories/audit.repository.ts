import { Injectable } from "@nestjs/common";
import { db, AuditAction } from "@schoolos/database";

@Injectable()
export class AuditRepository {
  async log(data: {
    userId?: string;
    tenantId?: string;
    action: AuditAction;
    resource: string;
    ipAddress?: string;
    userAgent?: string;
    metadata?: any;
  }) {
    try {
      await db.securityAuditLog.create({
        data: {
          userId: data.userId || null,
          tenantId: data.tenantId || null,
          action: data.action,
          resource: data.resource,
          ipAddress: data.ipAddress || null,
          userAgent: data.userAgent || null,
          metadata: data.metadata || undefined,
        },
      });
    } catch (err) {
      // Non-blocking for primary transaction flow
      console.error("[AUDIT LOG ERROR]", err);
    }
  }
}
