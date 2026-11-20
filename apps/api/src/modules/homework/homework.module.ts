import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { GradebookConfigModule } from "../gradebook-config/gradebook-config.module.js";
import { HomeworkController } from "./controllers/homework.controller.js";
import { HomeworkService } from "./services/homework.service.js";
import { HomeworkRepository } from "./repositories/homework.repository.js";

@Module({
  imports: [IdentityModule, GradebookConfigModule],
  controllers: [HomeworkController],
  providers: [HomeworkService, HomeworkRepository],
  exports: [HomeworkService, HomeworkRepository],
})
export class HomeworkModule {}
