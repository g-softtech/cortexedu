import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { SubjectGroupController } from "./controllers/subject-group.controller.js";
import { SubjectGroupService } from "./services/subject-group.service.js";
import { SubjectGroupRepository } from "./repositories/subject-group.repository.js";
import { ClassCurriculumController } from "./controllers/class-curriculum.controller.js";
import { ClassCurriculumService } from "./services/class-curriculum.service.js";
import { ClassCurriculumRepository } from "./repositories/class-curriculum.repository.js";

@Module({
  imports: [IdentityModule],
  controllers: [
    SubjectGroupController,
    ClassCurriculumController,
  ],
  providers: [
    SubjectGroupService,
    SubjectGroupRepository,
    ClassCurriculumService,
    ClassCurriculumRepository,
  ],
  exports: [
    SubjectGroupService,
    ClassCurriculumService,
  ],
})
export class ClassCurriculumModule {}
