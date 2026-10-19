import { Module } from "@nestjs/common";
import { DepartmentController } from "./controllers/department.controller.js";
import { DepartmentService } from "./services/department.service.js";
import { DepartmentRepository } from "./repositories/department.repository.js";
import { IdentityModule } from "../identity/identity.module.js";

@Module({
  imports: [IdentityModule],
  controllers: [DepartmentController],
  providers: [DepartmentService, DepartmentRepository],
  exports: [DepartmentService, DepartmentRepository],
})
export class DepartmentModule {}
