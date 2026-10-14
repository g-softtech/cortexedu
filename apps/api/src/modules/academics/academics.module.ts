import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { AcademicsController } from "./controllers/academics.controller.js";
import { AcademicsService } from "./services/academics.service.js";
import { AcademicsRepository } from "./repositories/academics.repository.js";

@Module({
  imports: [IdentityModule],
  controllers: [AcademicsController],
  providers: [AcademicsService, AcademicsRepository],
  exports: [AcademicsService, AcademicsRepository],
})
export class AcademicsModule {}
