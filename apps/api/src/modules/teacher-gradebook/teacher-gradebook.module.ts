import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { GradebookConfigModule } from "../gradebook-config/gradebook-config.module.js";
import { TeacherGradebookController } from "./controllers/teacher-gradebook.controller.js";
import { TeacherGradebookService } from "./services/teacher-gradebook.service.js";
import { TeacherGradebookRepository } from "./repositories/teacher-gradebook.repository.js";

@Module({
  imports: [IdentityModule, GradebookConfigModule],
  controllers: [TeacherGradebookController],
  providers: [TeacherGradebookService, TeacherGradebookRepository],
  exports: [TeacherGradebookService],
})
export class TeacherGradebookModule {}
