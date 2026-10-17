import { Module } from "@nestjs/common";
import { IdentityModule } from "./modules/identity/identity.module.js";
import { AcademicsModule } from "./modules/academics/academics.module.js";
import { StudentsModule } from "./modules/students/students.module.js";
import { StaffModule } from "./modules/staff/staff.module.js";
import { HealthController } from "./health.controller.js";

@Module({
  imports: [IdentityModule, AcademicsModule, StudentsModule, StaffModule],
  controllers: [HealthController],
})
export class AppModule {}

