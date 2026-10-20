import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { TeacherAssignmentController } from "./controllers/teacher-assignment.controller.js";
import { TeacherAssignmentService } from "./services/teacher-assignment.service.js";
import { TeacherAssignmentRepository } from "./repositories/teacher-assignment.repository.js";

@Module({
  imports: [IdentityModule],
  controllers: [TeacherAssignmentController],
  providers: [TeacherAssignmentService, TeacherAssignmentRepository],
  exports: [TeacherAssignmentService, TeacherAssignmentRepository],
})
export class TeacherAssignmentModule {}
