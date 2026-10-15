import { Module } from "@nestjs/common";
import { StudentsController } from "./controllers/students.controller.js";
import { StudentsService } from "./services/students.service.js";
import { StudentsRepository } from "./repositories/students.repository.js";
import { IdentityModule } from "../identity/identity.module.js";

@Module({
  imports: [IdentityModule],
  controllers: [StudentsController],
  providers: [StudentsService, StudentsRepository],
  exports: [StudentsService, StudentsRepository],
})
export class StudentsModule {}
