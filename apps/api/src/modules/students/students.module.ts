import { Module } from "@nestjs/common";
import { StudentsController } from "./controllers/students.controller.js";
import { StudentPathwaysController } from "./controllers/student-pathways.controller.js";
import { StudentsService } from "./services/students.service.js";
import { StudentPathwaysService } from "./services/student-pathways.service.js";
import { StudentsRepository } from "./repositories/students.repository.js";
import { IdentityModule } from "../identity/identity.module.js";

@Module({
  imports: [IdentityModule],
  controllers: [StudentsController, StudentPathwaysController],
  providers: [StudentsService, StudentPathwaysService, StudentsRepository],
  exports: [StudentsService, StudentPathwaysService, StudentsRepository],
})
export class StudentsModule {}
