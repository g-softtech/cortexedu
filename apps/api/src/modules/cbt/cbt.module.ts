import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { CBTExamController } from "./controllers/cbt-exam.controller.js";
import { CBTRepository } from "./repositories/cbt.repository.js";
import { CBTExamService } from "./services/cbt-exam.service.js";
import { CBTQuestionService } from "./services/cbt-question.service.js";
import { CBTPublicationService } from "./services/cbt-publication.service.js";

@Module({
  imports: [IdentityModule],
  controllers: [CBTExamController],
  providers: [
    CBTRepository,
    CBTExamService,
    CBTQuestionService,
    CBTPublicationService,
  ],
  exports: [
    CBTRepository,
    CBTExamService,
    CBTQuestionService,
    CBTPublicationService,
  ],
})
export class CBTModule {}
