import {
  Injectable,
  CanActivate,
  ExecutionContext,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";

/**
 * Auth guard for CBT candidate sitting endpoints (/api/v1/cbt/student/*).
 * Accepts short-lived, exam-scoped CBT_CANDIDATE tokens issued by /api/v1/cbt/access/login
 * as well as standard user tokens for backward-compatible integration flows.
 */
@Injectable()
export class CBTCandidateAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new UnauthorizedException("Missing or malformed Authorization header");
    }

    const token = authHeader.split(" ")[1];
    try {
      const payload = await this.jwtService.verifyAsync(token);
      if (payload?.tokenType === "CBT_CANDIDATE") {
        if (!payload.examId || !payload.studentId || !payload.schoolId || !payload.tenantId) {
          throw new UnauthorizedException("Malformed CBT candidate session token");
        }
      }
      request.user = payload;
      return true;
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      throw new UnauthorizedException("Invalid or expired CBT session token");
    }
  }
}
