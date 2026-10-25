import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { TeacherGradebookController } from "./controllers/teacher-gradebook.controller.js";
import { TeacherGradebookService } from "./services/teacher-gradebook.service.js";
import { TeacherGradebookRepository } from "./repositories/teacher-gradebook.repository.js";

@Module({
  imports: [IdentityModule],
  controllers: [TeacherGradebookController],
  providers: [TeacherGradebookService, TeacherGradebookRepository],
  exports: [TeacherGradebookService],
})
export class TeacherGradebookModule {}
