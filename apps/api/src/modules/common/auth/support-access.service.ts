import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  db,
  PlatformRole,
  SchoolStatus,
  SupportAccessAuditEventType,
  SupportAccessMode,
  SupportAccessStatus,
  TenantStatus,
} from "@schoolos/database";

const SUPPORT_SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes

@Injectable()
export class SupportAccessService {
  private async assertDbSuperAdmin(userId: string) {
    if (!userId || !userId.trim()) {
      throw new ForbiddenException("Authenticated Super Admin user ID is required.");
    }
    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        platformRole: true,
        isActive: true,
        isSuspended: true,
      },
    });
    if (!user || !user.isActive || user.isSuspended || user.platformRole !== PlatformRole.SUPER_ADMIN) {
      throw new ForbiddenException("Active, unsuspended SUPER_ADMIN account required.");
    }
    return user;
  }

  async startSession(params: {
    operatorUserId: string;
    schoolId: string;
    reason: string;
    ipAddress?: string;
    userAgent?: string;
  }) {
    const operator = await this.assertDbSuperAdmin(params.operatorUserId);
    const schoolId = (params.schoolId || "").trim();
    if (!schoolId) {
      throw new BadRequestException("schoolId is required.");
    }
    const reason = (params.reason || "").trim();
    if (reason.length < 10 || reason.length > 500) {
      throw new BadRequestException("reason must be between 10 and 500 characters.");
    }

    const school = await db.school.findUnique({
      where: { id: schoolId },
      include: { tenant: { select: { id: true, name: true, status: true } } },
    });
    if (!school) {
      throw new NotFoundException("Target school not found.");
    }
    if (school.status !== SchoolStatus.ACTIVE || school.tenant.status !== TenantStatus.ACTIVE) {
      throw new ForbiddenException("Support access can only be started for an ACTIVE school and tenant.");
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + SUPPORT_SESSION_TTL_MS);
    const operatorName = `${operator.firstName || ""} ${operator.lastName || ""}`.trim() || operator.email;

    return db.$transaction(async (tx) => {
      // Serialize concurrent start requests for the same operator
      await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(hashtext($1))`, operator.id);

      const existingActive = await tx.supportAccessSession.findFirst({
        where: { operatorUserId: operator.id, status: SupportAccessStatus.ACTIVE },
      });

      if (existingActive) {
        await tx.supportAccessSession.update({
          where: { id: existingActive.id },
          data: { status: SupportAccessStatus.SUPERSEDED, endedAt: now },
        });
        await tx.supportAccessAuditLog.create({
          data: {
            sessionId: existingActive.id,
            operatorUserId: operator.id,
            tenantId: existingActive.tenantId,
            schoolId: existingActive.schoolId,
            eventType: SupportAccessAuditEventType.SUPPORT_ACCESS_SUPERSEDED,
            resource: "support-access/start",
            httpMethod: "POST",
            reasonSnapshot: existingActive.reason,
            operatorEmailSnapshot: operator.email,
            schoolNameSnapshot: existingActive.schoolNameSnapshot,
            schoolCodeSnapshot: existingActive.schoolCodeSnapshot,
            ipAddress: params.ipAddress || null,
            userAgent: params.userAgent || null,
          },
        });
      }

      const session = await tx.supportAccessSession.create({
        data: {
          operatorUserId: operator.id,
          tenantId: school.tenantId,
          schoolId: school.id,
          operatorEmailSnapshot: operator.email,
          operatorNameSnapshot: operatorName,
          tenantNameSnapshot: school.tenant.name,
          schoolNameSnapshot: school.name,
          schoolCodeSnapshot: school.code,
          reason,
          accessMode: SupportAccessMode.READ_ONLY,
          status: SupportAccessStatus.ACTIVE,
          startedAt: now,
          expiresAt,
          ipAddress: params.ipAddress || null,
          userAgent: params.userAgent || null,
        },
      });

      await tx.supportAccessAuditLog.create({
        data: {
          sessionId: session.id,
          operatorUserId: operator.id,
          tenantId: school.tenantId,
          schoolId: school.id,
          eventType: SupportAccessAuditEventType.SUPPORT_ACCESS_STARTED,
          resource: "support-access/start",
          httpMethod: "POST",
          reasonSnapshot: reason,
          operatorEmailSnapshot: operator.email,
          schoolNameSnapshot: school.name,
          schoolCodeSnapshot: school.code,
          ipAddress: params.ipAddress || null,
          userAgent: params.userAgent || null,
        },
      });

      return session;
    });
  }

  async getCurrentSession(operatorUserId: string) {
    await this.assertDbSuperAdmin(operatorUserId);
    const session = await db.supportAccessSession.findFirst({
      where: { operatorUserId, status: SupportAccessStatus.ACTIVE },
      include: {
        school: { select: { status: true } },
        tenant: { select: { status: true } },
      },
    });
    if (!session) return null;

    const now = new Date();
    if (session.expiresAt <= now) {
      await db.$transaction(async (tx) => {
        await tx.supportAccessSession.update({
          where: { id: session.id },
          data: { status: SupportAccessStatus.EXPIRED, endedAt: now },
        });
        await tx.supportAccessAuditLog.create({
          data: {
            sessionId: session.id,
            operatorUserId: session.operatorUserId,
            tenantId: session.tenantId,
            schoolId: session.schoolId,
            eventType: SupportAccessAuditEventType.SUPPORT_ACCESS_EXPIRED,
            resource: "support-access/current",
            httpMethod: "GET",
            reasonSnapshot: session.reason,
            operatorEmailSnapshot: session.operatorEmailSnapshot,
            schoolNameSnapshot: session.schoolNameSnapshot,
            schoolCodeSnapshot: session.schoolCodeSnapshot,
          },
        });
      });
      return null;
    }

    if (
      !session.school ||
      !session.tenant ||
      session.school.status !== SchoolStatus.ACTIVE ||
      session.tenant.status !== TenantStatus.ACTIVE
    ) {
      await db.$transaction(async (tx) => {
        await tx.supportAccessSession.update({
          where: { id: session.id },
          data: { status: SupportAccessStatus.REVOKED, revokedAt: now },
        });
        await tx.supportAccessAuditLog.create({
          data: {
            sessionId: session.id,
            operatorUserId: session.operatorUserId,
            tenantId: session.tenantId,
            schoolId: session.schoolId,
            eventType: SupportAccessAuditEventType.SUPPORT_ACCESS_REVOKED,
            resource: "support-access/current",
            httpMethod: "GET",
            reasonSnapshot: "School or tenant no longer active",
            operatorEmailSnapshot: session.operatorEmailSnapshot,
            schoolNameSnapshot: session.schoolNameSnapshot,
            schoolCodeSnapshot: session.schoolCodeSnapshot,
          },
        });
      });
      return null;
    }

    return {
      id: session.id,
      schoolId: session.schoolId,
      tenantId: session.tenantId,
      schoolName: session.schoolNameSnapshot,
      schoolCode: session.schoolCodeSnapshot,
      tenantName: session.tenantNameSnapshot,
      reason: session.reason,
      accessMode: session.accessMode,
      status: session.status,
      startedAt: session.startedAt,
      expiresAt: session.expiresAt,
    };
  }

  async endSession(operatorUserId: string, ipAddress?: string, userAgent?: string) {
    const active = await db.supportAccessSession.findFirst({
      where: { operatorUserId, status: SupportAccessStatus.ACTIVE },
    });
    if (!active) return { ended: false };

    const now = new Date();
    await db.$transaction(async (tx) => {
      await tx.supportAccessSession.update({
        where: { id: active.id },
        data: { status: SupportAccessStatus.ENDED, endedAt: now },
      });
      await tx.supportAccessAuditLog.create({
        data: {
          sessionId: active.id,
          operatorUserId: active.operatorUserId,
          tenantId: active.tenantId,
          schoolId: active.schoolId,
          eventType: SupportAccessAuditEventType.SUPPORT_ACCESS_ENDED,
          resource: "support-access/end",
          httpMethod: "POST",
          reasonSnapshot: active.reason,
          operatorEmailSnapshot: active.operatorEmailSnapshot,
          schoolNameSnapshot: active.schoolNameSnapshot,
          schoolCodeSnapshot: active.schoolCodeSnapshot,
          ipAddress: ipAddress || null,
          userAgent: userAgent || null,
        },
      });
    });

    return { ended: true, sessionId: active.id };
  }

  async revokeSession(sessionId: string, revokerUserId: string, ipAddress?: string, userAgent?: string) {
    const revoker = await this.assertDbSuperAdmin(revokerUserId);
    const session = await db.supportAccessSession.findUnique({ where: { id: sessionId } });
    if (!session) {
      throw new NotFoundException("Support access session not found.");
    }
    if (session.status !== SupportAccessStatus.ACTIVE) {
      return { revoked: false, status: session.status };
    }

    const now = new Date();
    await db.$transaction(async (tx) => {
      await tx.supportAccessSession.update({
        where: { id: session.id },
        data: {
          status: SupportAccessStatus.REVOKED,
          revokedAt: now,
          revokedByUserId: revoker.id,
          revokedByEmailSnapshot: revoker.email,
        },
      });
      await tx.supportAccessAuditLog.create({
        data: {
          sessionId: session.id,
          operatorUserId: session.operatorUserId,
          tenantId: session.tenantId,
          schoolId: session.schoolId,
          eventType: SupportAccessAuditEventType.SUPPORT_ACCESS_REVOKED,
          resource: `support-access/${session.id}/revoke`,
          httpMethod: "POST",
          reasonSnapshot: session.reason,
          operatorEmailSnapshot: session.operatorEmailSnapshot,
          schoolNameSnapshot: session.schoolNameSnapshot,
          schoolCodeSnapshot: session.schoolCodeSnapshot,
          ipAddress: ipAddress || null,
          userAgent: userAgent || null,
          metadata: { revokedByEmail: revoker.email },
        },
      });
    });

    return { revoked: true, sessionId: session.id };
  }

  async assertSupportReadAccess(
    operatorUserId: string,
    targetSchoolId: string,
    options?: {
      resource?: string;
      httpMethod?: string;
      sensitive?: boolean;
      ipAddress?: string;
      userAgent?: string;
    },
  ) {
    const operator = await this.assertDbSuperAdmin(operatorUserId);
    const session = await db.supportAccessSession.findFirst({
      where: { operatorUserId: operator.id, status: SupportAccessStatus.ACTIVE },
      include: {
        school: { select: { status: true } },
        tenant: { select: { status: true } },
      },
    });

    if (!session) {
      throw new ForbiddenException("Active Support Access session is required to access school data.");
    }

    const now = new Date();
    if (session.expiresAt <= now) {
      await db.$transaction(async (tx) => {
        await tx.supportAccessSession.update({
          where: { id: session.id },
          data: { status: SupportAccessStatus.EXPIRED, endedAt: now },
        });
        await tx.supportAccessAuditLog.create({
          data: {
            sessionId: session.id,
            operatorUserId: operator.id,
            tenantId: session.tenantId,
            schoolId: session.schoolId,
            eventType: SupportAccessAuditEventType.SUPPORT_ACCESS_EXPIRED,
            resource: options?.resource || "unknown",
            httpMethod: options?.httpMethod || "GET",
            reasonSnapshot: session.reason,
            operatorEmailSnapshot: operator.email,
            schoolNameSnapshot: session.schoolNameSnapshot,
            schoolCodeSnapshot: session.schoolCodeSnapshot,
          },
        });
      });
      throw new ForbiddenException("Support Access session has expired.");
    }

    if (
      !session.school ||
      !session.tenant ||
      session.school.status !== SchoolStatus.ACTIVE ||
      session.tenant.status !== TenantStatus.ACTIVE
    ) {
      throw new ForbiddenException("Target school or tenant is no longer active.");
    }

    if (session.schoolId !== targetSchoolId) {
      throw new ForbiddenException("Support Access session is scoped to a different school.");
    }

    if (options?.sensitive) {
      try {
        await db.supportAccessAuditLog.create({
          data: {
            sessionId: session.id,
            operatorUserId: operator.id,
            tenantId: session.tenantId,
            schoolId: session.schoolId,
            eventType: SupportAccessAuditEventType.SUPPORT_ACCESS_SENSITIVE_READ,
            resource: options.resource || "sensitive-read",
            httpMethod: options.httpMethod || "GET",
            reasonSnapshot: session.reason,
            operatorEmailSnapshot: operator.email,
            schoolNameSnapshot: session.schoolNameSnapshot,
            schoolCodeSnapshot: session.schoolCodeSnapshot,
            ipAddress: options.ipAddress || null,
            userAgent: options.userAgent || null,
          },
        });
      } catch {
        // Fail-closed: never return sensitive data if audit persistence fails
        throw new ServiceUnavailableException("Sensitive-read audit persistence failed; access denied.");
      }
    }

    return session;
  }

  async recordBlockedWrite(params: {
    operatorUserId: string;
    schoolId?: string;
    resource: string;
    httpMethod: string;
    ipAddress?: string;
    userAgent?: string;
  }) {
    try {
      const session = await db.supportAccessSession.findFirst({
        where: { operatorUserId: params.operatorUserId, status: SupportAccessStatus.ACTIVE },
      });
      await db.supportAccessAuditLog.create({
        data: {
          sessionId: session?.id || null,
          operatorUserId: params.operatorUserId,
          tenantId: session?.tenantId || null,
          schoolId: params.schoolId || session?.schoolId || null,
          eventType: SupportAccessAuditEventType.SUPPORT_ACCESS_WRITE_BLOCKED,
          resource: params.resource,
          httpMethod: params.httpMethod,
          reasonSnapshot: session?.reason || "No active support session",
          operatorEmailSnapshot: session?.operatorEmailSnapshot || null,
          schoolNameSnapshot: session?.schoolNameSnapshot || null,
          schoolCodeSnapshot: session?.schoolCodeSnapshot || null,
          ipAddress: params.ipAddress || null,
          userAgent: params.userAgent || null,
        },
      });
    } catch {
      // Never permit write even if audit logging fails
    }
  }

  async listAudits(operatorUserId: string, limit = 50) {
    await this.assertDbSuperAdmin(operatorUserId);
    return db.supportAccessAuditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: Math.min(Math.max(limit, 1), 200),
    });
  }
}
