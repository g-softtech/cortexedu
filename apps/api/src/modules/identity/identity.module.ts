import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthController } from "./controllers/auth.controller.js";
import { RolesController } from "./controllers/roles.controller.js";
import { AuthService } from "./services/auth.service.js";
import { RoleProvisioningService } from "./services/role-provisioning.service.js";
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
  controllers: [AuthController, RolesController],
  providers: [
    AuthService,
    RoleProvisioningService,
    UserRepository,
    TenantRepository,
    AuditRepository,
    JwtAuthGuard,
  ],
  exports: [
    AuthService,
    RoleProvisioningService,
    JwtAuthGuard,
    UserRepository,
    TenantRepository,
    AuditRepository,
    JwtModule,
  ],
})
export class IdentityModule {}
