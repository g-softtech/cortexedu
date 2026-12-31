import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { AdmissionsController } from "./controllers/admissions.controller.js";
import { PublicAdmissionsController } from "./controllers/public-admissions.controller.js";
import { AdmissionsService } from "./services/admissions.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [AdmissionsController, PublicAdmissionsController],
  providers: [AdmissionsService],
  exports: [AdmissionsService],
})
export class AdmissionsModule {}
