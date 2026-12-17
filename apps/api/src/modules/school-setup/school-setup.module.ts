import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { SchoolSetupController } from "./controllers/school-setup.controller.js";
import { SchoolSetupService } from "./services/school-setup.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [SchoolSetupController],
  providers: [SchoolSetupService],
  exports: [SchoolSetupService],
})
export class SchoolSetupModule {}
