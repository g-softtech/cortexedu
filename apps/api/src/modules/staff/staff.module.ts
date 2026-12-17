import { Module } from "@nestjs/common";
import { StaffController } from "./controllers/staff.controller.js";
import { StaffActivationController } from "./controllers/staff-activation.controller.js";
import { StaffService } from "./services/staff.service.js";
import { StaffRepository } from "./repositories/staff.repository.js";
import { IdentityModule } from "../identity/identity.module.js";

@Module({
  imports: [IdentityModule],
  controllers: [StaffController, StaffActivationController],
  providers: [StaffService, StaffRepository],
  exports: [StaffService, StaffRepository],
})
export class StaffModule {}
