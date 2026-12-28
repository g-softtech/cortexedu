import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { TimetableController } from "./controllers/timetable.controller.js";
import { TimetableService } from "./services/timetable.service.js";
import { TimetableRepository } from "./repositories/timetable.repository.js";
import { ConflictDetectorService } from "./services/conflict-detector.service.js";
import { TimetableGeneratorService } from "./services/timetable-generator.service.js";
import { TimetablePathwayService } from "./services/timetable-pathway.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [TimetableController],
  providers: [
    TimetableService,
    TimetableRepository,
    ConflictDetectorService,
    TimetableGeneratorService,
    TimetablePathwayService,
  ],
  exports: [
    TimetableService,
    TimetableRepository,
    ConflictDetectorService,
    TimetableGeneratorService,
    TimetablePathwayService,
  ],
})
export class TimetableModule {}
