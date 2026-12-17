import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { PlatformSchoolsController } from "./controllers/platform-schools.controller.js";
import { SupportAccessController } from "./controllers/support-access.controller.js";
import {
  PlatformSchoolApplicationsController,
  PublicSchoolApplicationsController,
} from "./controllers/school-applications.controller.js";
import { PlatformSchoolsService } from "./services/platform-schools.service.js";
import { SchoolApplicationsService } from "./services/school-applications.service.js";
import { SchoolApplicationRetentionService } from "./services/school-application-retention.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [
    PlatformSchoolsController,
    SupportAccessController,
    PublicSchoolApplicationsController,
    PlatformSchoolApplicationsController,
  ],
  providers: [
    PlatformSchoolsService,
    SchoolApplicationsService,
    SchoolApplicationRetentionService,
  ],
  exports: [
    PlatformSchoolsService,
    SchoolApplicationsService,
    SchoolApplicationRetentionService,
  ],
})
export class PlatformSchoolsModule {}
