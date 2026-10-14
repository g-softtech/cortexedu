import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthController } from "./controllers/auth.controller.js";
import { AuthService } from "./services/auth.service.js";
import { UserRepository } from "./repositories/user.repository.js";
import { TenantRepository } from "./repositories/tenant.repository.js";
import { AuditRepository } from "./repositories/audit.repository.js";
import { JwtAuthGuard } from "./guards/jwt-auth.guard.js";

@Module({
  imports: [
    JwtModule.register({
      secret: process.env.JWT_SECRET || "schoolos-v2-local-dev-secret-key-32charsmin!",
      signOptions: { expiresIn: "15m" },
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    UserRepository,
    TenantRepository,
    AuditRepository,
    JwtAuthGuard,
  ],
  exports: [AuthService, JwtAuthGuard, UserRepository, TenantRepository, AuditRepository, JwtModule],
})
export class IdentityModule {}
