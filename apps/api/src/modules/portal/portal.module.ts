import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { PortalIdentityController } from "./controllers/portal-identity.controller.js";
import { PortalIdentityService } from "./services/portal-identity.service.js";
import { PortalAccessController } from "./controllers/portal-access.controller.js";
import { PortalAccessService } from "./services/portal-access.service.js";
import { StudentAccessCryptoService } from "./services/student-access-crypto.service.js";
import { StudentAccessDeprovisioningService } from "./services/student-access-deprovisioning.service.js";
import { StudentAccessGovernanceService } from "./services/student-access-governance.service.js";
import { StudentAccessGovernanceController } from "./controllers/student-access-governance.controller.js";

@Module({
  imports: [IdentityModule],
  controllers: [
    PortalIdentityController,
    PortalAccessController,
    StudentAccessGovernanceController,
  ],
  providers: [
    PortalIdentityService,
    PortalAccessService,
    StudentAccessCryptoService,
    StudentAccessDeprovisioningService,
    StudentAccessGovernanceService,
  ],
  exports: [
    PortalIdentityService,
    PortalAccessService,
    StudentAccessCryptoService,
    StudentAccessDeprovisioningService,
    StudentAccessGovernanceService,
  ],
})
export class PortalModule {}
