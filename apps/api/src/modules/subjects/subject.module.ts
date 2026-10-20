import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { SubjectController } from "./controllers/subject.controller.js";
import { SubjectService } from "./services/subject.service.js";
import { SubjectRepository } from "./repositories/subject.repository.js";

@Module({
  imports: [IdentityModule],
  controllers: [SubjectController],
  providers: [SubjectService, SubjectRepository],
  exports: [SubjectService, SubjectRepository],
})
export class SubjectModule {}
