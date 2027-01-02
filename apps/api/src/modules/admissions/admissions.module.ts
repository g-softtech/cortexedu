import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { EmailAdapter } from "../finance/notifications/adapters/email.adapter.js";
import { AdmissionsController } from "./controllers/admissions.controller.js";
import { PublicAdmissionsController } from "./controllers/public-admissions.controller.js";
import { InternalAdmissionsNotificationsController } from "./controllers/internal-admissions-notifications.controller.js";
import { AdmissionsService } from "./services/admissions.service.js";
import { AdmissionsNotificationsService } from "./services/admissions-notifications.service.js";
import { AdmissionsNotificationSchedulerService } from "./services/admissions-notification-scheduler.service.js";
import { AdmissionsDocumentsService } from "./services/admissions-documents.service.js";
import { STORAGE_PROVIDER_TOKEN } from "../website/constants/website.constants.js";
import { R2StorageProvider } from "../website/providers/r2-storage.provider.js";
import { createStorageProvider } from "../website/providers/storage.provider.factory.js";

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
    AdmissionsDocumentsService,
    {
      provide: STORAGE_PROVIDER_TOKEN,
      useFactory: () => {
        const env = process.env.NODE_ENV?.toLowerCase() || "development";
        if (env === "production" || env === "staging") {
          const bucketName = process.env.ADMISSIONS_R2_BUCKET_NAME?.trim();
          if (!bucketName) {
            throw new Error(
              `ADMISSIONS_R2_BUCKET_NAME is required in ${env} environment for private Admissions document storage.`
            );
          }
          return new R2StorageProvider({ bucketName });
        }
        return createStorageProvider();
      },
    },
  ],
  exports: [AdmissionsService, AdmissionsNotificationsService, AdmissionsDocumentsService],
})
export class AdmissionsModule {}
