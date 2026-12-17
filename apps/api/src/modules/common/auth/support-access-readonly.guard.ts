import { CallHandler, ExecutionContext, ForbiddenException, Injectable, NestInterceptor } from "@nestjs/common";
import { PlatformRole } from "@schoolos/database";
import { SupportAccessService } from "./support-access.service";

const PLATFORM_OR_AUTH_PREFIXES = [
  "/api/v1/platform/",
  "/api/v1/auth/",
  "/api/v1/public/",
  "/api/v1/health",
  "/api/v1/finance/platform-billing/platform/",
  "/api/v1/finance/commercial/policy/",
];

@Injectable()
export class SupportAccessReadOnlyInterceptor implements NestInterceptor {
  constructor(private readonly supportAccessService: SupportAccessService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<any> {
    const req = context.switchToHttp().getRequest();
    const user = req?.user;
    if (!user || user.platformRole !== PlatformRole.SUPER_ADMIN) {
      return next.handle();
    }

    const url: string = req.originalUrl || req.url || "";
    const pathOnly = url.split("?")[0];
    if (PLATFORM_OR_AUTH_PREFIXES.some((prefix) => pathOnly.startsWith(prefix))) {
      return next.handle();
    }

    const method = (req.method || "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      await this.supportAccessService.recordBlockedWrite({
        operatorUserId: user.userId || user.id || user.sub,
        schoolId: req.query?.schoolId || req.body?.schoolId || req.params?.schoolId,
        resource: pathOnly,
        httpMethod: method,
        ipAddress: req.ip,
        userAgent: req.headers?.["user-agent"],
      });
      throw new ForbiddenException("Support Access Mode is read-only; write operations are prohibited.");
    }

    return next.handle();
  }
}
