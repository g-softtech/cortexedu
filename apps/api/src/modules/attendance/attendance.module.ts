import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { AttendanceController } from "./controllers/attendance.controller.js";
import { AttendanceService } from "./services/attendance.service.js";
import { AttendancePolicyService } from "./services/attendance-policy.service.js";
import { AttendanceRosterService } from "./services/attendance-roster.service.js";
import { AttendanceRepository } from "./repositories/attendance.repository.js";

@Module({
  imports: [IdentityModule],
  controllers: [AttendanceController],
  providers: [
    AttendanceRepository,
    AttendanceRosterService,
    AttendancePolicyService,
    AttendanceService,
  ],
  exports: [
    AttendanceRepository,
    AttendanceRosterService,
    AttendancePolicyService,
    AttendanceService,
  ],
})
export class AttendanceModule {}

