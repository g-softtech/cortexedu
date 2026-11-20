import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { GradebookConfigModule } from "../gradebook-config/gradebook-config.module.js";
import { HomeworkController } from "./controllers/homework.controller.js";
import { HomeworkService } from "./services/homework.service.js";
import { HomeworkRepository } from "./repositories/homework.repository.js";
import { StorageService } from "./services/storage.service.js";

@Module({
  imports: [IdentityModule, GradebookConfigModule],
  controllers: [HomeworkController],
  providers: [HomeworkService, HomeworkRepository, StorageService],
  exports: [HomeworkService, HomeworkRepository, StorageService],
})
export class HomeworkModule {}
