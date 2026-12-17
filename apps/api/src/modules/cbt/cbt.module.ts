import { Module } from "@nestjs/common";
import { IdentityModule } from "../identity/identity.module.js";
import { GradebookConfigModule } from "../gradebook-config/gradebook-config.module.js";
import { CBTExamController } from "./controllers/cbt-exam.controller.js";
import { CBTStudentController } from "./controllers/cbt-student.controller.js";
import { CBTConfigController } from "./controllers/cbt-config.controller.js";
import { CBTAccessController } from "./controllers/cbt-access.controller.js";
import { CBTCandidateAuthGuard } from "./guards/cbt-candidate-auth.guard.js";
import { CBTRepository } from "./repositories/cbt.repository.js";
import { CBTExamService } from "./services/cbt-exam.service.js";
import { CBTQuestionService } from "./services/cbt-question.service.js";
import { CBTPublicationService } from "./services/cbt-publication.service.js";
import { CBTAttemptService } from "./services/cbt-attempt.service.js";
import { CBTRandomizerService } from "./services/cbt-randomizer.service.js";
import { CBTConfigService } from "./services/cbt-config.service.js";
import { CBTApprovalService } from "./services/cbt-approval.service.js";
import { CBTGradebookIntegrationService } from "./services/cbt-gradebook-integration.service.js";
import { CBTAccessService } from "./services/cbt-access.service.js";

@Module({
  imports: [IdentityModule, GradebookConfigModule],
  controllers: [
    CBTExamController,
    CBTStudentController,
    CBTConfigController,
    CBTAccessController,
  ],
  providers: [
    CBTRepository,
    CBTExamService,
    CBTQuestionService,
    CBTPublicationService,
    CBTAttemptService,
    CBTRandomizerService,
    CBTConfigService,
    CBTApprovalService,
    CBTGradebookIntegrationService,
    CBTAccessService,
    CBTCandidateAuthGuard,
  ],
  exports: [
    CBTRepository,
    CBTExamService,
    CBTQuestionService,
    CBTPublicationService,
    CBTAttemptService,
    CBTRandomizerService,
    CBTConfigService,
    CBTApprovalService,
    CBTGradebookIntegrationService,
    CBTAccessService,
  ],
})
export class CBTModule {}
