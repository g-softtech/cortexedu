import { Module } from "@nestjs/common";
import { PortalIdentityController } from "./controllers/portal-identity.controller.js";
import { PortalIdentityService } from "./services/portal-identity.service.js";

@Module({
  controllers: [PortalIdentityController],
  providers: [PortalIdentityService],
  exports: [PortalIdentityService],
})
export class PortalModule {}

