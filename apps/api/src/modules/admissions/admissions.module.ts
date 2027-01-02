import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { EmailAdapter } from "../finance/notifications/adapters/email.adapter.js";
import { AdmissionsController } from "./controllers/admissions.controller.js";
import { PublicAdmissionsController } from "./controllers/public-admissions.controller.js";
import { InternalAdmissionsNotificationsController } from "./controllers/internal-admissions-notifications.controller.js";
import { AdmissionsService } from "./services/admissions.service.js";
import { AdmissionsNotificationsService } from "./services/admissions-notifications.service.js";
import { AdmissionsNotificationSchedulerService } from "./services/admissions-notification-scheduler.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [
    AdmissionsController,
    PublicAdmissionsController,
    InternalAdmissionsNotificationsController,
  ],
  providers: [
    AdmissionsService,
    EmailAdapter,
    AdmissionsNotificationsService,
    AdmissionsNotificationSchedulerService,
  ],
  exports: [AdmissionsService, AdmissionsNotificationsService],
})
export class AdmissionsModule {}
