import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { PortalIdentityController } from "./controllers/portal-identity.controller.js";
import { PortalIdentityService } from "./services/portal-identity.service.js";
import { PortalAccessController } from "./controllers/portal-access.controller.js";
import { PortalAccessService } from "./services/portal-access.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [PortalIdentityController, PortalAccessController],
  providers: [PortalIdentityService, PortalAccessService],
  exports: [PortalIdentityService, PortalAccessService],
})
export class PortalModule {}
